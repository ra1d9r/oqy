import {
  achievementsOf,
  answersByDay,
  knowledgeOf,
  spacedReviewOf,
  localDay,
  periodStats,
  streakOf,
  type Achievement,
  type AnswerLogEntry,
  type Knowledge,
  type SpacedReview,
  type TopicKnowledge,
  type Pack,
  type PeriodStats,
  type Review,
  type Streak,
} from '@orleu/core';
import { BUNDLED_TASKS, DIAGNOSTICS, SKILLS } from '../content/bundled';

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

const DIAGNOSTIC_PACK_IDS = new Set(Object.values(DIAGNOSTICS).map((d) => d.id));

/**
 * Rates by topic, subject and overall with the understanding score (stage 2),
 * replayed from the log and the reviews on the device. Needs no network.
 */
export function studentKnowledge(log: readonly AnswerLogEntry[], reviews: readonly Review[], pack: Pack | null, now: Date = new Date()): Knowledge {
  const tasks = new Map([...BUNDLED_TASKS, ...(pack?.tasks ?? [])].map((t) => [t.id, t]));
  return knowledgeOf({
    log,
    reviews,
    skills: SKILLS,
    taskOf: (id) => tasks.get(id),
    isDiagnostic: (id) => DIAGNOSTIC_PACK_IDS.has(id),
    today: localDay(now),
  });
}

/** Below this much evidence (two closed answers, or one open) a topic shows «мало данных». */
export const LITTLE_EVIDENCE_WEIGHT = 0.5;
export const hasLittleEvidence = (topic: TopicKnowledge | undefined) => !topic || topic.rate === null || topic.weight < LITTLE_EVIDENCE_WEIGHT;

/** SM-2 review dates of the topics (stage 3), by the local calendar of the device. */
export function studentReview(log: readonly AnswerLogEntry[], reviews: readonly Review[], pack: Pack | null, now: Date = new Date()): SpacedReview {
  const tasks = new Map([...BUNDLED_TASKS, ...(pack?.tasks ?? [])].map((t) => [t.id, t]));
  return spacedReviewOf({ log, reviews, skills: SKILLS, taskOf: (id) => tasks.get(id), today: localDay(now) });
}
