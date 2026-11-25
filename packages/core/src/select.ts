import { isClosedTask, type Pack, type Profile, type SkillState, type Task } from './contracts';
import { getSkillState } from './profile';
import { isDue } from './schedule';
import { newId } from './ids';

/**
 * Target difficulty for a skill: a little below current mastery, so the
 * expected success rate is about 65% (see expectedSuccess in profile.ts).
 */
export const TARGET_OFFSET = 0.1;

export interface SelectOptions {
  now?: Date;
  /** Task ids the student already answered. Used only if the pool runs out. */
  exclude?: ReadonlySet<string>;
}

/**
 * Picks up to n distinct tasks.
 *
 * 1. Skills are ordered: due for review first, then weakest mastery first,
 *    then by id (deterministic).
 * 2. Round-robin over that order: each skill takes the unused task that
 *    trains it with difficulty closest to its target.
 * 3. Tasks in `exclude` are used only when fresh tasks run out.
 */
export function selectNextTasks(
  profile: Profile,
  pool: readonly Task[],
  n: number,
  opts: SelectOptions = {},
): Task[] {
  const now = opts.now ?? new Date();
  const exclude = opts.exclude ?? new Set<string>();

  const skillIds = new Set<string>(profile.skills.map((s) => s.skillId));
  for (const task of pool) for (const id of task.skillIds) skillIds.add(id);

  const skills: SkillState[] = [...skillIds]
    .map((id) => getSkillState(profile, id, now))
    .sort(
      (a, b) =>
        Number(isDue(b, now)) - Number(isDue(a, now)) ||
        a.mastery - b.mastery ||
        a.skillId.localeCompare(b.skillId),
    );

  const chosen: Task[] = [];
  const used = new Set<string>();

  const fill = (allowed: (t: Task) => boolean) => {
    let progress = true;
    while (chosen.length < n && progress) {
      progress = false;
      for (const skill of skills) {
        if (chosen.length >= n) break;
        const target = Math.max(0, Math.min(1, skill.mastery - TARGET_OFFSET));
        let best: Task | undefined;
        for (const task of pool) {
          if (used.has(task.id) || !allowed(task) || !task.skillIds.includes(skill.skillId)) continue;
          if (
            !best ||
            Math.abs(task.difficulty - target) < Math.abs(best.difficulty - target) ||
            (Math.abs(task.difficulty - target) === Math.abs(best.difficulty - target) && task.id < best.id)
          ) {
            best = task;
          }
        }
        if (best) {
          chosen.push(best);
          used.add(best.id);
          progress = true;
        }
      }
    }
  };

  fill((t) => !exclude.has(t.id));
  if (chosen.length < n) fill(() => true);
  return chosen;
}

/**
 * The fresh open task (zhumbak, retelling) whose difficulty is closest to
 * the student's target on its skills (mean of mastery - TARGET_OFFSET).
 * Open tasks already answered (in `exclude`) are never repeated: the AI
 * grade would otherwise count twice.
 */
export function pickOpenTask(
  profile: Profile,
  pool: readonly Task[],
  opts: SelectOptions = {},
): Task | undefined {
  const now = opts.now ?? new Date();
  const exclude = opts.exclude ?? new Set<string>();
  let best: { task: Task; gap: number } | undefined;
  for (const task of pool) {
    if (isClosedTask(task) || exclude.has(task.id)) continue;
    const target =
      task.skillIds.reduce((sum, id) => sum + Math.max(0, getSkillState(profile, id, now).mastery - TARGET_OFFSET), 0) /
      task.skillIds.length;
    const gap = Math.abs(task.difficulty - target);
    if (!best || gap < best.gap || (gap === best.gap && task.id < best.task.id)) best = { task, gap };
  }
  return best?.task;
}

export interface BuildPackOptions extends SelectOptions {
  id?: string;
  /**
   * Tasks to keep at the start of the pack, in order: the unanswered rest of
   * the student's current pack, so a sync never takes away work in progress.
   * They count towards n; if there are more than n, the pack is just them.
   */
  keep?: readonly Task[];
  /**
   * Reserve one slot for a fresh open task (zhumbak) if the pack would have
   * none. Open tasks are the ones the AI grades, so every pack trains the
   * full read -> reason -> explain loop. Default true.
   */
  ensureOpen?: boolean;
}

/**
 * Builds the next pack: kept tasks first, then adaptive picks of closed tasks
 * for the free slots (selectNextTasks), with the last free slot given to one
 * fresh open task when the pack has none. Open tasks enter only through that
 * slot: at most one per pack (they take the longest and cost an AI call), and
 * an answered one is never repeated.
 */
export function buildPack(profile: Profile, pool: readonly Task[], n: number, opts: BuildPackOptions = {}): Pack {
  const now = opts.now ?? new Date();
  const keep = opts.keep ?? [];
  const keptIds = new Set(keep.map((t) => t.id));
  const candidates = pool.filter((t) => !keptIds.has(t.id));
  const free = Math.max(0, n - keep.length);

  let picked = selectNextTasks(profile, candidates.filter(isClosedTask), free, { ...opts, now });
  const hasOpen = [...keep, ...picked].some((t) => !isClosedTask(t));
  if ((opts.ensureOpen ?? true) && free > 0 && !hasOpen) {
    const open = pickOpenTask(profile, candidates, { ...opts, now });
    if (open) picked = [...picked.slice(0, free - 1), open];
  }

  return {
    id: opts.id ?? newId(),
    studentId: profile.studentId,
    createdAt: now.toISOString(),
    profileVersion: profile.version,
    tasks: [...keep, ...picked],
  };
}
