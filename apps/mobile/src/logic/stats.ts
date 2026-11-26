import {
  achievementsOf,
  answersByDay,
  localDay,
  periodStats,
  streakOf,
  type Achievement,
  type AnswerLogEntry,
  type Pack,
  type PeriodStats,
  type Review,
  type Streak,
} from '@orleu/core';
import { BUNDLED_TASKS } from '../content/bundled';

export interface StudentStats {
  streak: Streak;
  period: PeriodStats;
  achievements: Achievement[];
}

/** Streak, month and achievements by the local calendar of the device. Needs no network. */
export function studentStats(log: readonly AnswerLogEntry[], reviews: readonly Review[], pack: Pack | null, now: Date = new Date()): StudentStats {
  const formats = new Map([...BUNDLED_TASKS, ...(pack?.tasks ?? [])].map((t) => [t.id, t.format]));
  const today = localDay(now);
  return {
    streak: streakOf(answersByDay(log, today), today),
    period: periodStats(log, reviews, today),
    achievements: achievementsOf(log, reviews, (id) => formats.get(id), today),
  };
}

/** Tasks a day counts toward «На сегодня» until the daily plan (stage 4) replaces it. */
export const DAILY_GOAL = 4;

/**
 * «На сегодня N/4»: answers given today by the local calendar, capped at the
 * goal. One number for Home and Practice, so the two screens never disagree.
 */
export function todayProgress(log: readonly AnswerLogEntry[], now: Date = new Date()): { done: number; goal: number } {
  const today = localDay(now);
  return { done: Math.min(DAILY_GOAL, answersByDay(log, today).get(today) ?? 0), goal: DAILY_GOAL };
}
