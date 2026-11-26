import { describe, expect, it } from 'vitest';
import {
  REVIEW_TASKS,
  SM2,
  parseReviewPackId,
  resolveReviewPack,
  reviewPack,
  reviewPackId,
  reviewTasks,
  spacedReviewOf,
  type AnswerLogEntry,
  type DayOf,
  type Review,
  type Skill,
  type SpacedReviewInput,
  type Task,
} from '../src';
import { validTasks } from './fixtures';

/** Astana: UTC+5, no clock changes. */
const astana: DayOf = (at) => Math.floor((at.getTime() + 5 * 3_600_000) / 86_400_000);
const TODAY = astana(new Date('2026-11-25T12:00:00+05:00'));
const at = (daysAgo: number, time = '12:00:00') => {
  const day = new Date((TODAY - daysAgo) * 86_400_000).toISOString().slice(0, 10);
  return new Date(`${day}T${time}+05:00`).toISOString();
};

const SKILLS: Skill[] = [
  { id: 'read.a', module: 'reading', title: 'A', topic: 'Чтение' },
  { id: 'read.b', module: 'reading', title: 'B', topic: 'Чтение' },
  { id: 'math.a', module: 'math', title: 'M', topic: 'Математика' },
];
const TASKS: Task[] = [
  { ...validTasks.mcq_text, id: 'ra', skillIds: ['read.a'] },
  { ...validTasks.mcq_text, id: 'rb', skillIds: ['read.b'] },
  { ...validTasks.mcq_text, id: 'ma', module: 'math', skillIds: ['math.a'] },
  { ...validTasks.riddle, id: 'rid', skillIds: ['read.a'] },
  { ...validTasks.zhumbak, id: 'zh', skillIds: ['read.b'] },
];
const taskOf = (id: string) => TASKS.find((t) => t.id === id);

let n = 0;
const entry = (taskId: string, answeredAt: string, localScore: number | null, patch: Partial<AnswerLogEntry> = {}): AnswerLogEntry => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  taskId,
  packId: 'p',
  answer: localScore === null ? { type: 'free_text', text: 'ответ' } : { type: 'choice', optionId: 'a' },
  answeredAt,
  mode: 'offline',
  localScore,
  status: localScore === null ? 'pending' : 'checked',
  ...patch,
});
const right = (taskId: string, daysAgo: number) => entry(taskId, at(daysAgo), 1);
const wrong = (taskId: string, daysAgo: number) => entry(taskId, at(daysAgo), 0);
const graded = (e: AnswerLogEntry, score: number): Review => ({ entryId: e.id, taskId: e.taskId, status: 'checked', grade: { score, errorType: 'none', feedback: 'ок' } });

const run = (log: AnswerLogEntry[], reviews: Review[] = [], patch: Partial<SpacedReviewInput> = {}) =>
  // These are the SM-2 rules; FSRS has its own tests below.
  spacedReviewOf({ log, reviews, skills: SKILLS, taskOf, today: TODAY, dayOf: astana, policy: 'sm2', ...patch });
const topic = (r: ReturnType<typeof run>, id: string) => r.topics.find((t) => t.skillId === id)!;

describe('spacedReviewOf', () => {
  it('a topic never answered is new, not due', () => {
    const r = run([]);
    expect(r.topics.map((t) => t.dueDay)).toEqual([null, null, null]);
    expect(r.due).toEqual([]);
  });

  it('walks SM-2: 1 day, 6 days, then interval · ease', () => {
    const r = run([right('ra', 10), right('ra', 9), right('ra', 3)]);
    const t = topic(r, 'read.a');
    expect(r.events.map((e) => [TODAY - e.day, e.quality, e.intervalDays])).toEqual([
      [10, 4, 1],
      [9, 4, 6],
      [3, 4, 15], // q = 4 keeps ease at 2.5: round(6 · 2.5)
    ]);
    expect(t).toMatchObject({ repetitions: 3, intervalDays: 15, ease: SM2.INITIAL_EASE, reviews: 3, lastDay: TODAY - 3, dueDay: TODAY + 12, overdueDays: 0 });
    expect(r.due).toEqual([]);
  });

  it('answers of one day are one review with the mean quality', () => {
    // 4 and 1 → round(2.5) = 3: passed, but the ease drops.
    const r = run([right('ra', 2), wrong('ra', 2)]);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ quality: 3, intervalDays: 1 });
    expect(topic(r, 'read.a').ease).toBeCloseTo(SM2.INITIAL_EASE - 0.14);
  });

  it('a good answer before the due day changes nothing; a lapse starts over and is due tomorrow', () => {
    const base = [right('ra', 10), right('ra', 9)]; // due 3 days ago + 6 → TODAY − 3
    const good = run([...base, right('ra', 5)]);
    expect(good.events).toHaveLength(2);
    expect(topic(good, 'read.a').dueDay).toBe(TODAY - 3);

    const lapse = run([...base, wrong('ra', 5)]);
    expect(lapse.events.at(-1)).toMatchObject({ day: TODAY - 5, quality: 1, early: true, intervalDays: 1, dueDay: TODAY - 4 });
    expect(topic(lapse, 'read.a')).toMatchObject({ repetitions: 0, overdueDays: 4 });
  });

  it('a wrong first answer is due the next day', () => {
    const r = run([wrong('rb', 0)]);
    expect(topic(r, 'read.b')).toMatchObject({ repetitions: 0, intervalDays: 1, dueDay: TODAY + 1 });
    expect(run([wrong('rb', 1)]).due.map((t) => t.skillId)).toEqual(['read.b']);
  });

  it('falls due at the student\'s local midnight', () => {
    // 00:30 in Astana is still the previous day in UTC.
    const e = entry('ra', new Date('2026-11-24T00:30:00+05:00').toISOString(), 1);
    const day = astana(new Date(e.answeredAt));
    expect(day).toBe(TODAY - 1);
    const r = run([e], [], { today: day });
    expect(topic(r, 'read.a').dueDay).toBe(TODAY);
    expect(r.due).toEqual([]);
    expect(run([e]).due.map((t) => t.skillId)).toEqual(['read.a']);
  });

  it('a riddle solved with hints counts as 3, an open answer by its AI grade once graded', () => {
    const riddle = entry('rid', at(3), 1, { answer: { type: 'choice', optionId: 'b', hintsUsed: 2 } });
    expect(run([riddle]).events[0]?.quality).toBe(3);

    const open = entry('zh', at(3), null);
    expect(topic(run([open]), 'read.b').dueDay).toBeNull();
    expect(run([open], [graded(open, 10)]).events[0]).toMatchObject({ quality: 5, intervalDays: 1 });
    expect(run([open], [graded(open, 5)]).events[0]).toMatchObject({ quality: 1 });
  });

  it('lists due topics most overdue first; skips future answers and unknown tasks', () => {
    const r = run([right('ra', 4), right('rb', 9), right('ma', 2), right('ra', -1), entry('missing', at(1), 1)]);
    expect(r.due.map((t) => [t.skillId, t.overdueDays])).toEqual([
      ['read.b', 8],
      ['read.a', 3],
      ['math.a', 1],
    ]);
    expect(run([...r.events.map(() => right('ra', 4))]).events).toHaveLength(1);
  });

  it('does not depend on log order', () => {
    const open = entry('zh', at(2), null);
    const log = [right('ra', 10), wrong('ra', 9), open, right('rb', 1), right('ra', 0)];
    expect(run([...log].reverse(), [graded(open, 8)])).toEqual(run(log, [graded(open, 8)]));
  });
});

describe('review packs', () => {
  const POOL: Task[] = [
    { ...validTasks.mcq_text, id: 'r3', skillIds: ['read.a'] },
    { ...validTasks.find_error, id: 'r1', skillIds: ['read.a', 'read.b'] },
    { ...validTasks.mcq_text, id: 'r2', skillIds: ['read.a'] },
    { ...validTasks.mcq_text, id: 'r4', skillIds: ['read.a'] },
    { ...validTasks.mcq_text, id: 'kk1', lang: 'kk', skillIds: ['read.a'] },
    { ...validTasks.zhumbak, id: 'open', skillIds: ['read.a'] },
    { ...validTasks.mcq_text, id: 'other', skillIds: ['read.b'] },
  ];

  it('round-trips the id and rejects others', () => {
    const id = reviewPackId('ru', 'read.a', TODAY);
    expect(id).toBe(`review.ru.read.a.${TODAY}`);
    expect(parseReviewPackId(id)).toEqual({ lang: 'ru', skillId: 'read.a', day: TODAY });
    for (const bad of ['review.en.read.a.1', 'review.ru.read.a', 'step.read.ru.s1', `review.ru.read.a.${TODAY}x`]) expect(parseReviewPackId(bad)).toBeNull();
  });

  it('holds every closed task of the topic in the language, in a fixed order', () => {
    const pack = reviewPack(POOL, 'stu', 'ru', 'read.a', TODAY)!;
    expect(pack.tasks.map((t) => t.id)).toEqual(['r1', 'r2', 'r3', 'r4']);
    expect(resolveReviewPack(pack.id, POOL, 'stu')).toEqual(pack);
    expect(reviewPack(POOL, 'stu', 'kk', 'math.a', TODAY)).toBeNull();
    expect(resolveReviewPack('diagnostic-ru-v1', POOL, 'stu')).toBeNull();
  });

  it('asks unseen tasks first, then the longest unseen, and stops at REVIEW_TASKS a day', () => {
    const pack = reviewPack(POOL, 'stu', 'ru', 'read.a', TODAY)!;
    const log = [entry('r1', at(5), 1), entry('r2', at(30), 1)];
    expect(reviewTasks(pack, log).map((t) => t.id)).toEqual(['r3', 'r4', 'r2']);
    expect(REVIEW_TASKS).toBe(3);
    const half = [...log, entry('r3', at(0), 1, { packId: pack.id })];
    expect(reviewTasks(pack, half).map((t) => t.id)).toEqual(['r4', 'r2']);
    const all = [...half, entry('r4', at(0), 1, { packId: pack.id }), entry('r2', at(0), 1, { packId: pack.id })];
    expect(reviewTasks(pack, all)).toEqual([]);
  });
});

describe('spacedReviewOf with FSRS (methods v2)', () => {
  const EASY_TASKS: Task[] = [{ ...validTasks.mcq_text, id: 'base', difficulty: 0.2, skillIds: ['read.a'] }];
  const MID_TASKS: Task[] = [{ ...validTasks.mcq_text, id: 'mid', difficulty: 0.55, skillIds: ['read.b'] }];
  const all = [...EASY_TASKS, ...MID_TASKS];
  const fsrsRun = (log: AnswerLogEntry[], patch: Partial<SpacedReviewInput> = {}) =>
    spacedReviewOf({ log, reviews: [], skills: SKILLS, taskOf: (id) => all.find((t) => t.id === id), today: TODAY, dayOf: astana, ...patch });

  it('keeps base-level topics on SM-2 and moves middle-level ones to FSRS', () => {
    const r = fsrsRun([right('base', 3), right('mid', 3)]);
    expect(topic(r, 'read.a')).toMatchObject({ scheduler: 'sm2', intervalDays: 1, stability: null });
    expect(topic(r, 'read.b')).toMatchObject({ scheduler: 'fsrs', intervalDays: 4 });
    expect(topic(r, 'read.b').difficulty).toBeGreaterThanOrEqual(1);
    expect(topic(r, 'read.b').retrievability).toBeLessThan(1);
  });

  it('rolls back to SM-2 for every topic with one policy', () => {
    const r = fsrsRun([right('mid', 3)], { policy: 'sm2' });
    expect(topic(r, 'read.b')).toMatchObject({ scheduler: 'sm2', intervalDays: 1 });
  });

  it('own words before the options push the next review further than a pick after «не помню»', () => {
    const say = (recall: string) => entry('mid', at(3), 1, { answer: { type: 'choice', optionId: 'a', recall } });
    const recalled = topic(fsrsRun([say('Первый')]), 'read.b').dueDay!;
    const recognised = topic(fsrsRun([say('не помню')]), 'read.b').dueDay!;
    const plain = topic(fsrsRun([right('mid', 3)]), 'read.b').dueDay!;
    expect(recalled).toBeGreaterThan(plain);
    expect(plain).toBeGreaterThan(recognised);
  });

  it('feeds SM-2 too: recalled on its own gives quality 5', () => {
    const say = entry('base', at(3), 1, { answer: { type: 'choice', optionId: 'a', recall: 'первый' } });
    const r = fsrsRun([say]);
    expect(r.events[0]).toMatchObject({ scheduler: 'sm2', rating: 4, quality: 5 });
  });

  it('stays on FSRS once moved, carrying the SM-2 interval over', () => {
    const log = [right('base', 9), right('base', 8), entry('base', at(2), 1)];
    const moved = fsrsRun(log.slice(0, 2));
    expect(topic(moved, 'read.a').scheduler).toBe('sm2');
    const hard = { ...EASY_TASKS[0]!, id: 'base-hard', difficulty: 0.6 };
    const r = spacedReviewOf({ log: [...log.slice(0, 2), right('base-hard', 1), right('base', 0)], reviews: [], skills: SKILLS, taskOf: (id) => [...all, hard].find((t) => t.id === id), today: TODAY, dayOf: astana });
    expect(r.events.map((e) => e.scheduler)).toEqual(['sm2', 'sm2', 'fsrs']);
    expect(topic(r, 'read.a').scheduler).toBe('fsrs');
  });
});
