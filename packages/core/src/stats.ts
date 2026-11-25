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
