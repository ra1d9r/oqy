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
