/**
 * FSRS (Free Spaced Repetition Scheduler), version 4.5, written from the
 * published formulas (Ye, «A Stochastic Shortest Path Algorithm for
 * Optimizing Spaced Repetition Scheduling», and the FSRS algorithm notes).
 * Not ported from any library.
 *
 * Memory of a topic has two numbers:
 * - stability S — days until the chance to recall falls to 90 %;
 * - difficulty D — 1..10, how hard the topic is for this student.
 * Retrievability R — the chance to recall after t days: R = (1 + F·t/S)^C.
 *
 * A review gets a rating 1..4 (Again, Hard, Good, Easy), which in oqy! comes
 * from the answer itself (recallGrade), never from buttons.
 */

export type Rating = 1 | 2 | 3 | 4;
export const AGAIN: Rating = 1;
export const HARD: Rating = 2;
export const GOOD: Rating = 3;
export const EASY: Rating = 4;

/** Default FSRS-4.5 weights w0..w16 (fitted on public review data). */
export const FSRS_W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755] as const;

export const FSRS = {
  DECAY: -0.5,
  /** 19/81: so that R(S) = 0.9 exactly. */
  FACTOR: 19 / 81,
  /** The chance to recall a review is planned for. */
  DESIRED_RETENTION: 0.9,
  MIN_D: 1,
  MAX_D: 10,
  MAX_INTERVAL_DAYS: 365,
} as const;

export interface FsrsState {
  stability: number;
  difficulty: number;
}

const w = FSRS_W;
const clampD = (d: number) => Math.min(FSRS.MAX_D, Math.max(FSRS.MIN_D, d));

/** Chance to recall after `elapsedDays` with stability S. */
export function retrievability(elapsedDays: number, stability: number): number {
  if (stability <= 0) return 0;
  return Math.pow(1 + (FSRS.FACTOR * Math.max(0, elapsedDays)) / stability, FSRS.DECAY);
}

/** Days until R falls to the desired retention; at least 1, at most a year. */
export function fsrsInterval(stability: number, retention: number = FSRS.DESIRED_RETENTION): number {
  const days = (stability / FSRS.FACTOR) * (Math.pow(retention, 1 / FSRS.DECAY) - 1);
  return Math.min(FSRS.MAX_INTERVAL_DAYS, Math.max(1, Math.round(days)));
}

const initialDifficulty = (rating: Rating) => w[4] - (rating - 3) * w[5];

/** The state after the very first review. */
export function fsrsInitial(rating: Rating): FsrsState {
  return { stability: w[rating - 1]!, difficulty: clampD(initialDifficulty(rating)) };
}

/** D after a review: up after Again/Hard, down after Easy, pulled a little back to the mean. */
export function nextDifficulty(difficulty: number, rating: Rating): number {
  const moved = difficulty - w[6] * (rating - 3);
  return clampD(w[7] * initialDifficulty(GOOD) + (1 - w[7]) * moved);
}

/** S after a successful review (Hard, Good, Easy) at retrievability R. */
export function stabilityAfterSuccess(state: FsrsState, r: number, rating: Exclude<Rating, 1>): number {
  const hard = rating === HARD ? w[15] : 1;
  const easy = rating === EASY ? w[16] : 1;
  const growth = Math.exp(w[8]) * (11 - state.difficulty) * Math.pow(state.stability, -w[9]) * (Math.exp(w[10] * (1 - r)) - 1) * hard * easy;
  return state.stability * (growth + 1);
}

/** S after a lapse (Again) at retrievability R: never above the old one. */
export function stabilityAfterLapse(state: FsrsState, r: number): number {
  const s = w[11] * Math.pow(state.difficulty, -w[12]) * (Math.pow(state.stability + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r));
  return Math.min(state.stability, s);
}

/** One review `elapsedDays` after the previous one. */
export function fsrsReview(state: FsrsState, elapsedDays: number, rating: Rating): FsrsState {
  const r = retrievability(elapsedDays, state.stability);
  const stability = rating === AGAIN ? stabilityAfterLapse(state, r) : stabilityAfterSuccess(state, r, rating as Exclude<Rating, 1>);
  return { stability: Math.max(0.1, stability), difficulty: nextDifficulty(state.difficulty, rating) };
}
