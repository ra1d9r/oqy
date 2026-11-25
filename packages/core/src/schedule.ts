import type { SkillState } from './contracts';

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
 * Maps a normalised score s in 0..1 to SM-2 quality: q = round(2 + 3s).
 * Wrong (0) -> 2 (lapse), right (1) -> 5, half (0.5) -> 4.
 * Simple first choice; to be tuned together with the profile model.
 */
export function qualityFromScore(normalisedScore: number): number {
  const s = Math.max(0, Math.min(1, normalisedScore));
  return Math.round(2 + 3 * s);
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
