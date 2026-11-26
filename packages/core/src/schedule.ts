import type { Answer, SkillState, Task } from './contracts';
import { QUALITY_OF_RATING, recallGrade } from './recall';
import type { ScoreResult } from './check';

/**
 * SM-2 spaced repetition, applied to skills (not to individual tasks).
 *
 * - quality q in 0..5; q < 3 is a lapse.
 * - lapse: repetitions = 0, interval = 1 day.
 * - success: interval = 1 day, then 6 days, then round(previous interval * ease).
 *   The interval uses the ease *before* this review's update.
 * - ease' = ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)), never below 1.3.
 */
export const SM2 = {
  INITIAL_EASE: 2.5,
  MIN_EASE: 1.3,
  FIRST_INTERVAL_DAYS: 1,
  SECOND_INTERVAL_DAYS: 6,
  PASS_QUALITY: 3,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Sm2State {
  repetitions: number;
  intervalDays: number;
  ease: number;
}

export function sm2(state: Sm2State, quality: number): Sm2State {
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  let repetitions: number;
  let intervalDays: number;

  if (q < SM2.PASS_QUALITY) {
    repetitions = 0;
    intervalDays = SM2.FIRST_INTERVAL_DAYS;
  } else {
    if (state.repetitions === 0) intervalDays = SM2.FIRST_INTERVAL_DAYS;
    else if (state.repetitions === 1) intervalDays = SM2.SECOND_INTERVAL_DAYS;
    else intervalDays = Math.max(1, Math.round(state.intervalDays * state.ease));
    repetitions = state.repetitions + 1;
  }

  const ease = Math.max(SM2.MIN_EASE, state.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  return { repetitions, intervalDays, ease };
}

/**
 * SM-2 quality q (0..5) from the answer itself, not from buttons: the review
 * rating of recallGrade (shared with FSRS) as q — Again 1, Hard 3, Good 4,
 * Easy 5. Without retrieval practice or confidence this is the old rule:
 * closed right → 4, right after a hint or an error hunt with half the points
 * → 3, wrong → 1; open by the AI score: 10 → 5, 8–9 → 4, 6–7 → 3, lower → 1.
 * So q < 3 (a lapse) is exactly a wrong closed answer or an open one below 6.
 */
export const QUALITY = { PERFECT: 5, RIGHT: 4, HELPED: 3, WRONG: 1 } as const;

export function qualityOf(task: Task, answer: Answer | null | undefined, result: ScoreResult): number {
  return QUALITY_OF_RATING[recallGrade(task, answer, result)];
}

export function isDue(skill: SkillState, now: Date): boolean {
  return Date.parse(skill.nextReviewAt) <= now.getTime();
}

/** Applies one SM-2 review to a skill and sets its next review date. */
export function schedule(skill: SkillState, quality: number, now: Date): SkillState {
  const next = sm2(skill, quality);
  return {
    ...skill,
    ...next,
    nextReviewAt: new Date(now.getTime() + next.intervalDays * DAY_MS).toISOString(),
  };
}
