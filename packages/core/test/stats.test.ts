import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  dayStats,
  streakRow,
  FREEZE,
  streakSummary,
  PERIOD_DAYS,
  READING_FORMATS,
  achievementsOf,
  answersByDay,
  localDay,
  periodStats,
  streakOf,
  type AchievementId,
  type AnswerLogEntry,
  type DayOf,
  type Review,
  type TaskFormat,
} from '../src';

/** Astana: UTC+5, no clock changes. */
const astana: DayOf = (at) => Math.floor((at.getTime() + 5 * 3_600_000) / 86_400_000);
const TODAY = astana(new Date('2026-11-25T12:00:00+05:00'));
const at = (daysAgo: number, time = '12:00:00') => {
  const day = new Date((TODAY - daysAgo) * 86_400_000).toISOString().slice(0, 10);
  return new Date(`${day}T${time}+05:00`).toISOString();
};

let n = 0;
const entry = (answeredAt: string, patch: Partial<AnswerLogEntry> = {}): AnswerLogEntry => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  taskId: 'mcq',
  packId: 'p',
  answer: { type: 'choice', optionId: 'a' },
  answeredAt,
  mode: 'online',
  localScore: 1,
  status: 'checked',
  ...patch,
});
const zhumbak = (answeredAt: string) =>
  entry(answeredAt, { taskId: 'zhumbak', answer: { type: 'free_text', text: 'ответ' }, localScore: null, status: 'pending' });
const graded = (e: AnswerLogEntry, score: number): Review => ({
  entryId: e.id,
  taskId: e.taskId,
  status: 'checked',
  grade: { score, errorType: 'none', feedback: 'ок' },
});
const streak = (log: AnswerLogEntry[], today = TODAY) => streakOf(answersByDay(log, today, astana), today);

describe('streak', () => {
  it('counts days in a row, several answers a day once', () => {
    expect(streak([entry(at(2)), entry(at(1)), entry(at(1, '18:00:00')), entry(at(0))])).toMatchObject({ current: 3, best: 3, todayDone: true });
  });

  it('stays alive today until the day ends, without counting today', () => {
    expect(streak([entry(at(2)), entry(at(1))])).toMatchObject({ current: 2, best: 2, todayDone: false });
  });

  it('is lost after a missed day, the best one stays', () => {
    const log = [entry(at(6)), entry(at(5)), entry(at(4)), entry(at(2))];
    expect(streak(log)).toMatchObject({ current: 0, best: 3, todayDone: false });
    expect(streak([...log, entry(at(0))])).toMatchObject({ current: 1, best: 3, todayDone: true });
  });

  it('follows the local midnight, not UTC', () => {
    // 23:59 on the 24th and 00:01 on the 25th in Astana are both the 24th in UTC.
    const log = [entry(at(1, '23:59:00')), entry(at(0, '00:01:00'))];
    expect(streak(log)).toMatchObject({ current: 2, best: 2, todayDone: true });
    expect(streak([entry(at(0, '00:01:00'))]).todayDone).toBe(true);
  });

  it('goes over the end of a month and of a year', () => {
    const newYear = astana(new Date('2027-01-01T12:00:00+05:00'));
    const log = ['2026-12-30', '2026-12-31', '2027-01-01'].map((d) => entry(`${d}T07:00:00.000Z`));
    expect(streak(log, newYear).current).toBe(3);
    const march = astana(new Date('2028-03-01T12:00:00+05:00'));
    expect(streak(['2028-02-28', '2028-02-29', '2028-03-01'].map((d) => entry(`${d}T07:00:00.000Z`)), march).current).toBe(3);
  });

  it('ignores answers from the future and an empty log', () => {
    expect(streak([entry(at(-1)), entry(at(-2))])).toMatchObject({ current: 0, best: 0, todayDone: false });
    expect(streak([])).toMatchObject({ current: 0, best: 0, todayDone: false });
  });

  it('does not depend on the order of the log', () => {
    expect(streak([entry(at(0)), entry(at(2)), entry(at(1))]).current).toBe(3);
  });
});

describe('localDay', () => {
  it('grows by one a day in the time zone of the device', () => {
    const noon = (d: number) => new Date(2026, 9, d, 12);
    for (let d = 1; d < 60; d++) expect(localDay(noon(d + 1)) - localDay(noon(d))).toBe(1);
    expect(localDay(new Date(2026, 10, 25, 0, 0, 0))).toBe(localDay(new Date(2026, 10, 25, 23, 59, 59)));
    expect(localDay(new Date(2026, 10, 26, 0, 0, 0))).toBe(localDay(new Date(2026, 10, 25, 23, 59, 59)) + 1);
  });
});

describe('periodStats', () => {
  it('counts the last 30 days with today, and nothing older or later', () => {
    const z = zhumbak(at(3));
    const old = zhumbak(at(30));
    const log = [entry(at(0)), entry(at(0), { localScore: 0 }), entry(at(29)), z, old, entry(at(31)), entry(at(-1))];
    const stats = periodStats(log, [graded(z, 8), graded(old, 2)], TODAY, astana);
    expect(stats).toMatchObject({ activeDays: 3, answers: 4, closedAnswers: 3, closedCorrect: 2, graded: 1, averageScore: 8 });
    expect(stats.days).toHaveLength(PERIOD_DAYS);
    expect(stats.days[0]).toEqual({ day: TODAY - 29, answers: 1 });
    expect(stats.days.at(-1)).toEqual({ day: TODAY, answers: 2 });
  });

  it('averages to one decimal and has no average without grades', () => {
    const [a, b, c] = [zhumbak(at(1)), zhumbak(at(1)), zhumbak(at(1))];
    expect(periodStats([a, b, c], [graded(a, 7), graded(b, 8), graded(c, 8)], TODAY, astana).averageScore).toBe(7.7);
    const pending: Review = { entryId: a.id, taskId: a.taskId, status: 'pending', grade: null };
    expect(periodStats([a], [pending], TODAY, astana)).toMatchObject({ graded: 0, averageScore: null });
  });
});

describe('achievements', () => {
  const formatOf = (id: string) => ((READING_FORMATS as readonly string[]).includes(id) ? (id as TaskFormat) : id === 'mcq' ? 'mcq_text' : undefined);
  const list = (log: AnswerLogEntry[], reviews: Review[] = []) => achievementsOf(log, reviews, formatOf, TODAY, astana);
  const get = (id: AchievementId, log: AnswerLogEntry[], reviews: Review[] = []) => list(log, reviews).find((a) => a.id === id)!;
  const many = (count: number, make: (i: number) => AnswerLogEntry) => Array.from({ length: count }, (_, i) => make(i));

  it('starts with none and lists each once', () => {
    expect(list([]).every((a) => !a.done && a.value === 0)).toBe(true);
    expect(new Set(list([]).map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('is earned exactly at the threshold', () => {
    const days = (count: number) => many(count, (i) => entry(at(i)));
    const cases: [AchievementId, AnswerLogEntry[], AnswerLogEntry[]][] = [
      ['firstZhumbak', [entry(at(0))], [zhumbak(at(0))]],
      ['streak3', days(2), days(3)],
      ['streak7', days(6), days(7)],
      ['streak30', days(29), days(30)],
      ['answers50', many(49, () => entry(at(0))), many(50, () => entry(at(0)))],
      ['offlineHero', many(9, () => entry(at(0), { mode: 'offline' })), many(10, () => entry(at(0), { mode: 'offline' }))],
      ['allFormats', READING_FORMATS.slice(1).map((f) => entry(at(0), { taskId: f })), READING_FORMATS.map((f) => entry(at(0), { taskId: f }))],
    ];
    for (const [id, before, after] of cases) {
      expect(get(id, before).done, `${id} before`).toBe(false);
      expect(get(id, after).done, `${id} after`).toBe(true);
    }
  });

  it('online answers do not make an offline hero', () => {
    expect(get('offlineHero', many(20, () => entry(at(0)))).value).toBe(0);
  });

  it('a sleuth needs 9 or 10 for a zhumbak', () => {
    const z = zhumbak(at(0));
    expect(get('sleuth', [z], [graded(z, 8)]).done).toBe(false);
    expect(get('sleuth', [z], [graded(z, 9)]).done).toBe(true);
    const other = entry(at(0), { taskId: 'retelling', localScore: null, status: 'pending' });
    expect(get('sleuth', [other], [graded(other, 10)]).done).toBe(false);
    // A grade without its answer in the log does not count.
    expect(get('sleuth', [], [graded(z, 10)]).done).toBe(false);
  });

  it('streak achievements stay after the streak is lost', () => {
    const log = [entry(at(9)), entry(at(8)), entry(at(7))];
    expect(streak(log).current).toBe(0);
    expect(get('streak3', log)).toMatchObject({ done: true, value: 3 });
  });

  it('shows progress, never above the target', () => {
    expect(get('answers50', many(12, () => entry(at(0))))).toEqual({ id: 'answers50', value: 12, target: 50, done: false });
    expect(get('answers50', many(70, () => entry(at(0))))).toEqual({ id: 'answers50', value: 50, target: 50, done: true });
  });

  it('tasks the device does not know are counted as answers but not as formats', () => {
    const log = many(3, () => entry(at(0), { taskId: 'gone' }));
    expect(get('answers50', log).value).toBe(3);
    expect(get('allFormats', log).value).toBe(0);
  });
});

describe('dayStats', () => {
  const at = (iso: string, id: number, localScore: number | null) => ({
    id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    taskId: `t${id}`,
    packId: 'p',
    answer: { type: 'choice' as const, optionId: 'a' },
    answeredAt: iso,
    mode: 'offline' as const,
    localScore,
    status: 'checked' as const,
  });
  const utc = { dayOf: (d: Date) => Math.floor(d.getTime() / 86_400_000), hourOf: (d: Date) => d.getUTCHours() };
  const day = Math.floor(Date.parse('2026-11-20T00:00:00.000Z') / 86_400_000);

  it('lists the answers of that day only, by time, with how each came out', () => {
    const log = [at('2026-11-20T15:00:00.000Z', 2, 0), at('2026-11-20T09:30:00.000Z', 1, 1), at('2026-11-21T09:00:00.000Z', 3, 1), at('2026-11-20T09:40:00.000Z', 4, null), at('2026-11-20T18:00:00.000Z', 5, null)];
    const reviews = [{ entryId: log[3]!.id, taskId: 't4', status: 'checked' as const, grade: { score: 7, errorType: 'none', feedback: 'Хорошо.' } }];
    const s = dayStats(log, reviews, day, utc);
    expect(s.answers.map((a) => [a.entry.taskId, a.result, a.score])).toEqual([
      ['t1', 'right', null],
      ['t4', 'graded', 7],
      ['t2', 'wrong', null],
      ['t5', 'pending', null],
    ]);
    expect(s.hours[9]).toBe(2);
    expect(s.hours[15]).toBe(1);
    expect(s.hours.reduce((a, b) => a + b, 0)).toBe(4);
    expect(s).toMatchObject({ closed: 2, closedCorrect: 1, graded: 1, averageScore: 7 });
  });

  it('gives an empty day with zero hours', () => {
    const s = dayStats([], [], day, utc);
    expect(s.answers).toEqual([]);
    expect(s.hours).toHaveLength(24);
    expect(s.averageScore).toBeNull();
  });
});

describe('streak freeze', () => {
  const days = (...ago: number[]) => ago.map((d) => entry(at(d)));
  const run = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => entry(at(from - i)));

  it('earns one freeze per 7 days in a row, at most FREEZE.MAX', () => {
    expect(streak(run(6, 0))).toMatchObject({ current: 7, freezes: 1 });
    expect(streak(run(5, 0))).toMatchObject({ current: 6, freezes: 0 });
    expect(streak(run(20, 0))).toMatchObject({ current: 21, freezes: FREEZE.MAX });
  });

  it('one missed day uses a freeze and keeps the streak; the frozen day does not add', () => {
    // 8 days in a row, a gap two days ago, then today.
    const s = streak([...run(10, 3), ...days(1, 0)]);
    expect(s).toMatchObject({ current: 10, freezes: 0, frozenDays: [TODAY - 2], todayDone: true, startDay: TODAY - 10 });
    // Without a freeze the same gap ends the streak.
    expect(streak([...run(5, 3), ...days(1, 0)])).toMatchObject({ current: 2, frozenDays: [] });
  });

  it('two missed days end the streak; the freeze is kept, not taken', () => {
    expect(streak([...run(10, 4), ...days(1, 0)])).toMatchObject({ current: 2, freezes: 1, frozenDays: [] });
  });

  it('covers yesterday while today is still open, so the streak does not drop to zero', () => {
    expect(streak(run(9, 2))).toMatchObject({ current: 8, todayDone: false, freezes: 0, frozenDays: [TODAY - 1] });
    // Not without a freeze.
    expect(streak(run(5, 2))).toMatchObject({ current: 0 });
  });

  it('uses at most one freeze in FREEZE.COOLDOWN days', () => {
    // 14 days earn 2 freezes; two gaps 3 days apart: the second one ends the streak.
    const log = [...run(25, 12), ...days(10, 9, 8), ...days(6, 5, 4, 3, 2, 1, 0)];
    const s = streak(log);
    expect(s.frozenDays).toEqual([]);
    expect(s.current).toBe(7);
    // The row starts at the first calendar day of the streak, frozen days included.
    const kept = streak([...run(10, 3), ...days(1, 0)]);
    expect(streakRow(kept, TODAY)).toEqual([TODAY - 6, TODAY - 5, TODAY - 4, TODAY - 3, TODAY - 2, TODAY - 1, TODAY]);
  });
});

describe('streakRow', () => {
  it('fills from the left: the streak first, today next, the days ahead empty on the right', () => {
    const today = 100;
    expect(streakRow({ current: 1, best: 1, todayDone: false, freezes: 0, frozenDays: [], startDay: 99 }, today)).toEqual([99, 100, 101, 102, 103, 104, 105]);
    expect(streakRow({ current: 2, best: 2, todayDone: true, freezes: 0, frozenDays: [], startDay: 99 }, today)).toEqual([99, 100, 101, 102, 103, 104, 105]);
    expect(streakRow({ current: 0, best: 3, todayDone: false, freezes: 0, frozenDays: [], startDay: null }, today)).toEqual([100, 101, 102, 103, 104, 105, 106]);
  });

  it('shows the last days of a long streak, today on the right', () => {
    expect(streakRow({ current: 12, best: 12, todayDone: true, freezes: 1, frozenDays: [], startDay: 89 }, 100)).toEqual([94, 95, 96, 97, 98, 99, 100]);
  });
});

describe('streakSummary', () => {
  const day = (d: number) => new Date(Date.UTC(2026, 10, d, 10)).toISOString();
  const e = (d: number, n: number) => ({
    id: `00000000-0000-4000-8000-${String(d * 100 + n).padStart(12, '0')}`,
    taskId: `t${n}`,
    packId: 'p',
    answer: { type: 'choice' as const, optionId: 'a' },
    answeredAt: day(d),
    mode: 'offline' as const,
    localScore: 1,
    status: 'checked' as const,
  });
  const utcDay = (at: Date) => Math.floor(at.getTime() / 86_400_000);
  const today = utcDay(new Date(day(26)));

  it('counts the record, the month, answers per day and when the streak began', () => {
    const log = [e(10, 1), e(11, 1), e(12, 1), e(13, 1), e(24, 1), e(24, 2), e(25, 1), e(26, 1), e(26, 2), e(26, 3)];
    const s = streakSummary(log, today, utcDay);
    expect(s).toMatchObject({ current: 3, best: 4, todayDone: true, activeDays30: 7, activeDaysTotal: 7, answersToday: 3, startedDay: today - 2 });
    expect(s.answersPerDay).toBeCloseTo(10 / 7, 1);
  });

  it('has no start without a streak', () => {
    expect(streakSummary([e(10, 1)], today, utcDay)).toMatchObject({ current: 0, startedDay: null, answersToday: 0 });
  });
});
