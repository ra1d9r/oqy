import { isClosedTask, type Lang, type Pack, type Profile, type SkillState, type Task } from './contracts';
import { bktRank } from './methods';
import { getSkillState } from './profile';
import { isDue } from './schedule';
import { newId } from './ids';

/**
 * Target difficulty for a skill: a little below current mastery, so the
 * expected success rate is about 65% (see expectedSuccess in profile.ts).
 */
export const TARGET_OFFSET = 0.1;

/**
 * With a random source, a skill picks at random among the tasks whose
 * difficulty is within JITTER of the best fit, so students with the same
 * profile do not all get the same set. Without one, the pick is deterministic.
 */
export const JITTER = 0.1;

const targetFor = (skill: SkillState) => Math.max(0, Math.min(1, skill.mastery - TARGET_OFFSET));

export interface SelectOptions {
  now?: Date;
  /** Task ids the student already answered. Used only if the pool runs out. */
  exclude?: ReadonlySet<string>;
  /** Returns a number in [0, 1). Omit for deterministic picks (tests, demo). */
  random?: () => number;
  /**
   * BKT P(L) per topic (methods M3). Topics not known yet (< 0,8) come
   * first, almost known next, mastered ones (≥ 0,95) last; within a group the
   * weakest Elo mastery first, and Elo still picks the difficulty.
   */
  bkt?: ReadonlyMap<string, number>;
}

/**
 * Picks up to n distinct tasks.
 *
 * 1. Skills are ordered: due for review first, then by BKT (not known yet →
 *    almost known → mastered) when given, then weakest mastery first, then by id.
 * 2. Round-robin over that order: each skill takes the unused task that
 *    trains it with difficulty closest to its target. Among tasks within
 *    JITTER of that closest one, a format not yet in the selection wins
 *    (variety); with `random` the pick among them is random.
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
        bktRank(opts.bkt?.get(a.skillId)) - bktRank(opts.bkt?.get(b.skillId)) ||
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
        const target = targetFor(skill);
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
          // Near-equal fits (within JITTER): prefer a format the pack does not have yet,
          // so a pack mixes tests, find-the-error and who-said-what; then pick at random if allowed.
          const bestGap = Math.abs(best.difficulty - target);
          const near = pool
            .filter(
              (t) =>
                !used.has(t.id) &&
                allowed(t) &&
                t.skillIds.includes(skill.skillId) &&
                Math.abs(t.difficulty - target) <= bestGap + JITTER,
            )
            .sort((a, b) => Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target) || (a.id < b.id ? -1 : 1));
          const formats = new Set(chosen.map((t) => t.format));
          const newFormat = near.filter((t) => !formats.has(t.format));
          const pickFrom = newFormat.length > 0 ? newFormat : near;
          best = opts.random
            ? pickFrom[Math.min(pickFrom.length - 1, Math.floor(opts.random() * pickFrom.length))] ?? best
            : pickFrom[0] ?? best;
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

// ---------------------------------------------------------------------------
// AI choice of the next pack (the AI picks ids, code checks and applies)
// ---------------------------------------------------------------------------

export interface CandidateOptions extends SelectOptions {
  /** Tasks that stay in the pack anyway; never offered as candidates. */
  keep?: readonly Task[];
  /** Closed candidates per skill, closest to its target first. */
  perSkill?: number;
  /** Open candidates in total. */
  openCount?: number;
}

/**
 * Narrows the pool to what the AI may choose from: for each skill the
 * fresh closed tasks closest to its target, plus the fresh open tasks closest
 * to the student's level. Answered tasks are not offered. With `random` the
 * list is shuffled, so the AI does not just take the first ids.
 */
export function packCandidates(profile: Profile, pool: readonly Task[], opts: CandidateOptions = {}): Task[] {
  const now = opts.now ?? new Date();
  const exclude = opts.exclude ?? new Set<string>();
  const kept = new Set((opts.keep ?? []).map((t) => t.id));
  const fresh = pool.filter((t) => !exclude.has(t.id) && !kept.has(t.id));
  const skillIds = new Set<string>(profile.skills.map((s) => s.skillId));
  for (const t of fresh) for (const id of t.skillIds) skillIds.add(id);

  const byGap = (target: number) => (a: Task, b: Task) =>
    Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target) || (a.id < b.id ? -1 : 1);

  const out = new Map<string, Task>();
  for (const skillId of [...skillIds].sort()) {
    const target = targetFor(getSkillState(profile, skillId, now));
    fresh
      .filter((t) => isClosedTask(t) && t.skillIds.includes(skillId))
      .sort(byGap(target))
      .slice(0, opts.perSkill ?? 4)
      .forEach((t) => out.set(t.id, t));
  }
  const openTarget = (t: Task) =>
    t.skillIds.reduce((sum, id) => sum + targetFor(getSkillState(profile, id, now)), 0) / t.skillIds.length;
  fresh
    .filter((t) => !isClosedTask(t))
    .sort((a, b) => Math.abs(a.difficulty - openTarget(a)) - Math.abs(b.difficulty - openTarget(b)) || (a.id < b.id ? -1 : 1))
    .slice(0, opts.openCount ?? 3)
    .forEach((t) => out.set(t.id, t));

  const list = [...out.values()];
  if (opts.random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(opts.random() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
  }
  return list;
}

export interface PackChoiceInput {
  /** The pack code built on its own (kept tasks first). Used to fill gaps. */
  fallback: Pack;
  keep: readonly Task[];
  candidates: readonly Task[];
  /** Ids the AI returned, in its order. */
  chosenIds: readonly string[];
  n: number;
  ensureOpen?: boolean;
}

export interface PackChoiceResult {
  tasks: Task[];
  /** Ids from the AI that were used. */
  accepted: string[];
  /** Ids from the AI that were dropped: not a candidate, a repeat, a second open task, or over the limit. */
  rejected: string[];
}

/**
 * Applies the AI's choice under code rules:
 * kept tasks first; then the AI's ids that are candidates, without repeats,
 * at most one open task in the whole pack, up to the free slots; if the pack
 * still has no open task and the fallback has one, it takes the last slot;
 * free slots left are filled from the fallback, after the AI's picks (the
 * AI's order is kept). The AI can only pick and order candidates, never add
 * a task that code did not offer.
 */
export function mergePackChoice(input: PackChoiceInput): PackChoiceResult {
  const free = Math.max(0, input.n - input.keep.length);
  const byId = new Map(input.candidates.map((t) => [t.id, t]));
  const taken = new Set(input.keep.map((t) => t.id));
  let openCount = input.keep.filter((t) => !isClosedTask(t)).length;
  const picked: Task[] = [];
  const accepted: string[] = [];
  const rejected: string[] = [];

  for (const id of input.chosenIds) {
    const task = byId.get(id);
    const isOpen = task ? !isClosedTask(task) : false;
    if (!task || taken.has(id) || picked.length >= free || (isOpen && openCount >= 1)) {
      rejected.push(id);
      continue;
    }
    taken.add(id);
    picked.push(task);
    accepted.push(id);
    if (isOpen) openCount++;
  }

  const fallbackFree = input.fallback.tasks.filter((t) => !input.keep.some((k) => k.id === t.id));
  const fallbackOpen = fallbackFree.find((t) => !isClosedTask(t) && !taken.has(t.id));
  const addOpen = (input.ensureOpen ?? true) && openCount === 0 && fallbackOpen !== undefined;
  // Closed tasks from the code pack fill the gaps; the open one, if needed, takes the last slot.
  for (const t of fallbackFree) {
    if (picked.length >= free - (addOpen ? 1 : 0)) break;
    if (taken.has(t.id) || !isClosedTask(t)) continue;
    picked.push(t);
    taken.add(t.id);
  }
  if (addOpen && free > 0) {
    if (picked.length >= free) picked.pop();
    picked.push(fallbackOpen);
  }

  return { tasks: [...input.keep, ...picked], accepted, rejected };
}

const LANGS: readonly Lang[] = ['ru', 'kk'];

/** A task and its translation share the id after the language: ru.read.loc.001 and kk.read.loc.001. */
export function withTranslations(ids: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    out.add(id);
    const dot = id.indexOf('.');
    if (dot > 0 && (LANGS as readonly string[]).includes(id.slice(0, dot))) for (const l of LANGS) out.add(l + id.slice(dot));
  }
  return out;
}

/**
 * Is there a closed task in the student's language that is neither answered
 * (in any language) nor in the pack? Only then does a pack give up its tasks
 * in the other language. Open tasks do not count: a pack takes one at a time.
 */
export function hasFreshOwn(own: readonly Task[], done: ReadonlySet<string>, pack: Pack | null): boolean {
  const inPack = new Set(pack?.tasks.map((t) => t.id));
  return own.some((t) => isClosedTask(t) && !done.has(t.id) && !inPack.has(t.id));
}
