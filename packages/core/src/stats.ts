import type { AnswerLogEntry, Review, TaskFormat } from './contracts';

/**
 * Streak, month totals and achievements, counted from the answer log. Pure
 * and offline: nothing is stored, so they can never disagree with the log.
 *
 * A day is a whole number (days since 1970-01-01) of the student's local
 * calendar, so adding and comparing days does not depend on clock changes.
 */
export type DayNumber = number;
export type DayOf = (at: Date) => DayNumber;

/** Local calendar day of the device. */
export const localDay: DayOf = (at) => Math.floor(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / 86_400_000);

/** How many answers make a day count. */
export const ANSWERS_PER_DAY = 1;

/** Answers per day. Entries from the future (a wrong clock) are left out. */
export function answersByDay(log: readonly AnswerLogEntry[], today: DayNumber, dayOf: DayOf = localDay): Map<DayNumber, number> {
  const days = new Map<DayNumber, number>();
  for (const e of log) {
    // A «почему?» belongs to an answer already counted.
    if (e.answer.type === 'explanation') continue;
    const day = dayOf(new Date(e.answeredAt));
    if (day <= today) days.set(day, (days.get(day) ?? 0) + 1);
  }
  return days;
}

export interface Streak {
  /** Days in a row up to today, or up to yesterday while today has no answer yet. */
  current: number;
  best: number;
  todayDone: boolean;
}

export function streakOf(days: ReadonlyMap<DayNumber, number>, today: DayNumber): Streak {
  const active = [...days].filter(([, n]) => n >= ANSWERS_PER_DAY).map(([day]) => day).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let previous = NaN;
  for (const day of active) {
    run = day === previous + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  const todayDone = previous === today;
  return { current: todayDone || previous === today - 1 ? run : 0, best, todayDone };
}

export const PERIOD_DAYS = 30;

export interface PeriodStats {
  /** The last PERIOD_DAYS days, oldest first. */
  days: { day: DayNumber; answers: number }[];
  activeDays: number;
  answers: number;
  closedAnswers: number;
  closedCorrect: number;
  /** Open answers graded by the AI, and their average score out of 10 (null without any). */
  graded: number;
  averageScore: number | null;
}

export function periodStats(log: readonly AnswerLogEntry[], reviews: readonly Review[], today: DayNumber, dayOf: DayOf = localDay): PeriodStats {
  const from = today - PERIOD_DAYS + 1;
  const inPeriod = log.filter((e) => {
    const day = dayOf(new Date(e.answeredAt));
    return day >= from && day <= today;
  });
  const byDay = answersByDay(inPeriod, today, dayOf);
  const days = Array.from({ length: PERIOD_DAYS }, (_, i) => ({ day: from + i, answers: byDay.get(from + i) ?? 0 }));

  const closed = inPeriod.filter((e) => e.localScore !== null);
  const ids = new Set(inPeriod.map((e) => e.id));
  const scores = reviews.flatMap((r) => (r.status === 'checked' && r.grade && ids.has(r.entryId) ? [r.grade.score] : []));
  return {
    days,
    activeDays: days.filter((d) => d.answers >= ANSWERS_PER_DAY).length,
    answers: inPeriod.length,
    closedAnswers: closed.length,
    closedCorrect: closed.filter((e) => e.localScore! > 0).length,
    graded: scores.length,
    averageScore: scores.length ? Math.round((10 * scores.reduce((a, b) => a + b, 0)) / scores.length) / 10 : null,
  };
}

export const ACHIEVEMENTS = [
  { id: 'firstZhumbak', target: 1 },
  { id: 'streak3', target: 3 },
  { id: 'offlineHero', target: 10 },
  { id: 'allFormats', target: 4 },
  { id: 'sleuth', target: 1 },
  { id: 'streak7', target: 7 },
  { id: 'answers50', target: 50 },
  { id: 'streak30', target: 30 },
] as const;
export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

/** Formats a student meets in the reading module. */
export const READING_FORMATS: readonly TaskFormat[] = ['mcq_text', 'find_error', 'who_said_what', 'zhumbak'];
/** An AI score from which a zhumbak is solved like a sleuth. */
export const SLEUTH_SCORE = 9;

export interface Achievement {
  id: AchievementId;
  value: number;
  target: number;
  done: boolean;
}

/**
 * All achievements with the progress towards each. They only ever grow: the
 * log is append-only, streaks are counted by the best one.
 */
export function achievementsOf(
  log: readonly AnswerLogEntry[],
  reviews: readonly Review[],
  formatOf: (taskId: string) => TaskFormat | undefined,
  today: DayNumber,
  dayOf: DayOf = localDay,
): Achievement[] {
  const entries = new Map(log.map((e) => [e.id, e]));
  const zhumbakScores = reviews.flatMap((r) => {
    const entry = entries.get(r.entryId);
    return r.status === 'checked' && r.grade && entry && formatOf(entry.taskId) === 'zhumbak' ? [r.grade.score] : [];
  });
  const formats = new Set(log.map((e) => formatOf(e.taskId)));
  const best = streakOf(answersByDay(log, today, dayOf), today).best;

  const values: Record<AchievementId, number> = {
    firstZhumbak: log.filter((e) => formatOf(e.taskId) === 'zhumbak').length,
    streak3: best,
    streak7: best,
    streak30: best,
    answers50: log.length,
    allFormats: READING_FORMATS.filter((f) => formats.has(f)).length,
    offlineHero: log.filter((e) => e.mode === 'offline').length,
    sleuth: zhumbakScores.filter((s) => s >= SLEUTH_SCORE).length,
  };
  return ACHIEVEMENTS.map(({ id, target }) => ({ id, target, value: Math.min(values[id], target), done: values[id] >= target }));
}

/** How one answer of the day came out. */
export type DayResult = 'right' | 'wrong' | 'pending' | 'graded';

export interface DayAnswer {
  entry: AnswerLogEntry;
  result: DayResult;
  /** AI score out of 10 for a graded open answer, else null. */
  score: number | null;
}

/** One day of the calendar (stage 7): what was done, when, and how it came out. */
export interface DayStats {
  day: DayNumber;
  /** The day's answers by time. */
  answers: DayAnswer[];
  /** Answers per local hour, 24 values. */
  hours: number[];
  closed: number;
  closedCorrect: number;
  graded: number;
  averageScore: number | null;
}

export function dayStats(
  log: readonly AnswerLogEntry[],
  reviews: readonly Review[],
  day: DayNumber,
  opts: { dayOf?: DayOf; hourOf?: (at: Date) => number } = {},
): DayStats {
  const dayOf = opts.dayOf ?? localDay;
  const hourOf = opts.hourOf ?? ((at: Date) => at.getHours());
  const byEntry = new Map(reviews.map((r) => [r.entryId, r]));
  // A «почему?» is not a task of the day: the day screen shows it under its answer.
  const answers: DayAnswer[] = log
    .filter((e) => e.answer.type !== 'explanation' && dayOf(new Date(e.answeredAt)) === day)
    .sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt))
    .map((entry) => {
      if (entry.localScore !== null) return { entry, result: entry.localScore > 0 ? 'right' : 'wrong', score: null };
      const r = byEntry.get(entry.id);
      return r?.status === 'checked' && r.grade ? { entry, result: 'graded', score: r.grade.score } : { entry, result: 'pending', score: null };
    });
  const hours = Array.from({ length: 24 }, () => 0);
  for (const a of answers) {
    const h = hourOf(new Date(a.entry.answeredAt));
    if (h >= 0 && h < 24) hours[h]!++;
  }
  const closed = answers.filter((a) => a.entry.localScore !== null);
  const scores = answers.flatMap((a) => (a.score === null ? [] : [a.score]));
  return {
    day,
    answers,
    hours,
    closed: closed.length,
    closedCorrect: closed.filter((a) => a.result === 'right').length,
    graded: scores.length,
    averageScore: scores.length ? Math.round((10 * scores.reduce((s, x) => s + x, 0)) / scores.length) / 10 : null,
  };
}

/**
 * The days the streak tile shows, left to right: from the first day of the
 * current streak (today when there is none), so a new streak fills from the
 * left and the days ahead stay empty on the right. A streak longer than the
 * row shows its last days, today last.
 */
export function streakRow(streak: Streak, today: DayNumber, length = 7): DayNumber[] {
  const lastDone = streak.todayDone ? today : today - 1;
  const start = streak.current > 0 ? lastDone - streak.current + 1 : today;
  const from = Math.max(start, today - length + 1);
  return Array.from({ length }, (_, i) => from + i);
}

/** What the streak screen shows (beside streakOf): the record, the month, and what is next. */
export interface StreakSummary extends Streak {
  /** Days with an answer in the last 30 days, today included. */
  activeDays30: number;
  /** Days with an answer ever. */
  activeDaysTotal: number;
  /** Answers per active day, rounded to one decimal; 0 without any. */
  answersPerDay: number;
  /** The first day of the current streak; null without one. */
  startedDay: DayNumber | null;
  /** Answers given today. */
  answersToday: number;
}

export function streakSummary(log: readonly AnswerLogEntry[], today: DayNumber, dayOf: DayOf = localDay): StreakSummary {
  const byDay = answersByDay(log.filter((e) => e.answer.type !== 'explanation'), today, dayOf);
  const streak = streakOf(byDay, today);
  const active = [...byDay].filter(([, n]) => n >= ANSWERS_PER_DAY);
  const answers = active.reduce((s, [, n]) => s + n, 0);
  const lastDone = streak.todayDone ? today : today - 1;
  return {
    ...streak,
    activeDays30: active.filter(([d]) => d > today - 30).length,
    activeDaysTotal: active.length,
    answersPerDay: active.length ? Math.round((10 * answers) / active.length) / 10 : 0,
    startedDay: streak.current > 0 ? lastDone - streak.current + 1 : null,
    answersToday: byDay.get(today) ?? 0,
  };
}
