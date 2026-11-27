import {
  classOverview,
  achievementsOf,
  dayStats,
  answersByDay,
  bktOf,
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
  type Progress,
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

/**
 * One calendar day (stage 7): its answers and hours, and the rates and
 * understanding at the end of that day and of the day before, replayed from
 * the log. Needs no network.
 */
export function studentDay(log: readonly AnswerLogEntry[], reviews: readonly Review[], pack: Pack | null, day: number) {
  const tasks = new Map([...BUNDLED_TASKS, ...(pack?.tasks ?? [])].map((t) => [t.id, t]));
  const at = (today: number) =>
    knowledgeOf({ log, reviews, skills: SKILLS, taskOf: (id) => tasks.get(id), isDiagnostic: (id) => DIAGNOSTIC_PACK_IDS.has(id), today });
  return { stats: dayStats(log, reviews, day), knowledge: at(day), before: at(day - 1), taskOf: (id: string) => tasks.get(id) };
}

/** A day number as a Date at local midnight, for formatting. */
export const dateOfDay = (day: number) => {
  const utc = new Date(day * 86_400_000);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
};

/** What the presets of the flame and the tile open by (stage 8): the best streak and the achievements, from the log. */
export function lookProgress(stats: StudentStats): Progress {
  return { bestStreak: stats.streak.best, achievements: new Set(stats.achievements.filter((a) => a.done).map((a) => a.id)) };
}

/** BKT per topic (the chance the topic is really known, guessing taken into account), from the log on the device. */
export function studentBkt(log: readonly AnswerLogEntry[], reviews: readonly Review[], pack: Pack | null, now: Date = new Date()) {
  const tasks = new Map([...BUNDLED_TASKS, ...(pack?.tasks ?? [])].map((t) => [t.id, t]));
  return bktOf({ log, reviews, skills: SKILLS, taskOf: (id) => tasks.get(id), today: localDay(now), isDiagnostic: (id) => DIAGNOSTIC_PACK_IDS.has(id) });
}

/**
 * The day has just been counted: the same local day, and today turned from
 * «no answer yet» to «done». The first look after starting the app never
 * counts (`before` is null), so reopening the app does not celebrate again.
 */
export function dayJustCounted(before: { day: number; todayDone: boolean } | null, after: { day: number; todayDone: boolean }): boolean {
  return !!before && before.day === after.day && !before.todayDone && after.todayDone;
}

/**
 * The student as their teacher's cabinet would show them (levels, a week of
 * activity, weak topics), computed from the log on the phone. It goes into the
 * QR code for the teacher, so it needs no network.
 */
export function studentClassRow(log: readonly AnswerLogEntry[], reviews: readonly Review[], pack: Pack | null, name: string | null, now: Date = new Date()) {
  const tasks = new Map([...BUNDLED_TASKS, ...(pack?.tasks ?? [])].map((t) => [t.id, t]));
  return classOverview({
    students: [{ studentId: 'me', name, log, reviews }],
    skills: SKILLS,
    taskOf: (id) => tasks.get(id),
    isDiagnostic: (id) => DIAGNOSTIC_PACK_IDS.has(id),
    today: localDay(now),
  }).students[0]!;
}
