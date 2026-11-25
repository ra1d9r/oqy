import type { Pack, Profile, SkillState, Task } from './contracts';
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

export interface BuildPackOptions extends SelectOptions {
  id?: string;
}

export function buildPack(profile: Profile, pool: readonly Task[], n: number, opts: BuildPackOptions = {}): Pack {
  const now = opts.now ?? new Date();
  return {
    id: opts.id ?? newId(),
    studentId: profile.studentId,
    createdAt: now.toISOString(),
    profileVersion: profile.version,
    tasks: selectNextTasks(profile, pool, n, { ...opts, now }),
  };
}
