import { describe, expect, it } from 'vitest';
import {
  KNOWLEDGE,
  clampUnderstanding,
  knowledgeOf,
  masteryToTen,
  type AnswerLogEntry,
  type DayOf,
  type KnowledgeInput,
  type Review,
  type Skill,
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
  { id: 'read.c', module: 'reading', title: 'C', topic: 'Чтение' },
  { id: 'math.a', module: 'math', title: 'M', topic: 'Математика' },
];

const closed = (id: string, skillId: string): Task => ({
  ...validTasks.mcq_text,
  id,
  skillIds: [skillId],
  module: skillId.startsWith('math') ? 'math' : 'reading',
});
const TASKS: Task[] = [
  closed('ra', 'read.a'),
  closed('rb', 'read.b'),
  closed('rc', 'read.c'),
  closed('ma', 'math.a'),
  { ...validTasks.error_hunt, id: 'hunt', skillIds: ['read.a'] },
  { ...validTasks.zhumbak, id: 'zh', skillIds: ['read.a'] },
  { ...validTasks.zhumbak, id: 'zh2', skillIds: ['read.b', 'read.c', 'unknown.skill'] },
];
const taskOf = (id: string) => TASKS.find((t) => t.id === id);

let n = 0;
const entry = (taskId: string, answeredAt: string, localScore: number | null, packId = 'p'): AnswerLogEntry => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  taskId,
  packId,
  answer: localScore === null ? { type: 'free_text', text: 'ответ' } : { type: 'choice', optionId: 'a' },
  answeredAt,
  mode: 'offline',
  localScore,
  status: localScore === null ? 'pending' : 'checked',
});
const right = (taskId: string, daysAgo = 0, packId?: string) => entry(taskId, at(daysAgo), 1, packId);
const wrong = (taskId: string, daysAgo = 0, packId?: string) => entry(taskId, at(daysAgo), 0, packId);
const graded = (e: AnswerLogEntry, score: number): Review => ({
  entryId: e.id,
  taskId: e.taskId,
  status: 'checked',
  grade: { score, errorType: 'none', feedback: 'Хорошо.' },
});

const run = (log: AnswerLogEntry[], reviews: Review[] = [], patch: Partial<KnowledgeInput> = {}) =>
  knowledgeOf({ log, reviews, skills: SKILLS, taskOf, isDiagnostic: (id) => id === 'diag', today: TODAY, dayOf: astana, ...patch });
const rate = (k: ReturnType<typeof run>, skillId: string) => k.topics.find((t) => t.skillId === skillId)!.rate;

describe('masteryToTen and clampUnderstanding', () => {
  it('maps 0..100 to 1..10', () => {
    expect([0, 4, 5, 56, 94, 95, 100].map(masteryToTen)).toEqual([1, 1, 1, 6, 9, 10, 10]);
  });

  it('holds an AI proposal within masteryToTen(rate) ± 1 and 1..10', () => {
    expect(clampUnderstanding(10, 30)).toBe(4);
    expect(clampUnderstanding(0, 70)).toBe(6);
    expect(clampUnderstanding(7.4, 70)).toBe(7);
    expect(clampUnderstanding(0, 3)).toBe(1);
    expect(clampUnderstanding(10, 100)).toBe(10);
  });
});

describe('knowledgeOf', () => {
  it('has no rates without answers', () => {
    const k = run([]);
    expect(k.topics.map((t) => t.rate)).toEqual([null, null, null, null]);
    expect(k.subjects.reading).toEqual({ rate: null, understanding: null, aiScores: 0 });
    expect(k.overall.rate).toBeNull();
    expect(k.events).toEqual([]);
    expect(k.snapshots).toEqual([]);
  });

  it('starts a topic at 50 and moves it by (observed − rate) · 0.5 · weight', () => {
    const k = run([right('ra')]);
    // observed 100, weight 1/4 → 50 + 50 · 0.5 · 0.25
    expect(rate(k, 'read.a')).toBe(56.25);
    expect(k.subjects.reading).toEqual({ rate: 56.25, understanding: 6, aiScores: 0 });
    expect(k.subjects.math.rate).toBeNull();
    expect(k.overall.rate).toBe(56.25);
    expect(k.events).toEqual([{ day: TODAY, skillId: 'read.a', kind: 'delta', before: null, after: 56.25, observed: 100, weight: 0.25 }]);
  });

  it('aggregates a day: more points give more weight', () => {
    const k = run([right('ra'), right('ra'), wrong('ra'), right('ra')]);
    // observed 75, weight 1 → 50 + 25 · 0.5
    expect(rate(k, 'read.a')).toBe(62.5);
    // An error hunt is worth one point per error: 1 of 2 → observed 50, weight 0.5.
    expect(rate(run([entry('hunt', at(0), 1)]), 'read.a')).toBe(50);
  });

  it('a diagnostic sets the start, pulled to 50 when there are few questions', () => {
    const k = run([right('ra', 1, 'diag'), right('ra', 1, 'diag'), wrong('rb', 1, 'diag'), wrong('rb', 1, 'diag'), wrong('rb', 1, 'diag'), wrong('rb', 1, 'diag')]);
    expect(rate(k, 'read.a')).toBe(75); // 100 · 0.5 + 50 · 0.5
    expect(rate(k, 'read.b')).toBe(0); // 4 questions: full trust
    expect(k.events.map((e) => e.kind)).toEqual(['baseline', 'baseline']);
    // Subject rate weights topics by trust: (75 · 0.5 + 0 · 1) / 1.5
    expect(k.subjects.reading.rate).toBe(25);
  });

  it('regular answers on the diagnostic day move the topic after the start', () => {
    const k = run([wrong('rb', 0, 'diag'), wrong('rb', 0, 'diag'), wrong('rb', 0, 'diag'), wrong('rb', 0, 'diag'), right('rb')]);
    expect(rate(k, 'read.b')).toBe(12.5); // 0 + 100 · 0.5 · 0.25
    expect(k.events.map((e) => [e.kind, e.before, e.after])).toEqual([
      ['baseline', null, 0],
      ['delta', 0, 12.5],
    ]);
    // A later diagnostic answer on a known topic is ordinary evidence.
    expect(rate(run([right('ra', 1), wrong('ra', 0, 'diag')]), 'read.a')).toBe(56.25 - 56.25 * 0.5 * 0.25);
  });

  it('limits a single delta to ±25', () => {
    const start = [0, 1, 2, 3].map(() => wrong('rb', 1, 'diag'));
    const k = run([...start, ...[0, 1, 2, 3].map(() => right('rb'))]);
    // (100 − 0) · 0.5 · 1 = 50 → 25
    expect(rate(k, 'read.b')).toBe(25);
    const down = run([...[0, 1, 2, 3].map(() => right('rb', 1, 'diag')), ...[0, 1, 2, 3].map(() => wrong('rb'))]);
    expect(rate(down, 'read.b')).toBe(75);
  });

  it('caps the growth of a day at 60 points, scaling every gain alike; drops are not capped', () => {
    const four = (task: string, daysAgo = 0) => [0, 1, 2, 3].map(() => right(task, daysAgo));
    const k = run([...four('ra'), ...four('rb'), ...four('rc'), ...[0, 1, 2, 3].map(() => wrong('ma'))]);
    // Three gains of 25 = 75 > 60 → each × 0.8 = 20.
    expect([rate(k, 'read.a'), rate(k, 'read.b'), rate(k, 'read.c')]).toEqual([70, 70, 70]);
    expect(rate(k, 'math.a')).toBe(25);
    const growth = k.events.reduce((sum, e) => sum + Math.max(0, e.after - (e.before ?? KNOWLEDGE.NEUTRAL_PCT)), 0);
    expect(growth).toBeCloseTo(KNOWLEDGE.DAILY_GROWTH_CAP_PCT);
    // Next day it can grow again.
    const next = run([...four('ra', 1), ...four('rb', 1), ...four('rc', 1), ...four('ra')]);
    expect(rate(next, 'read.a')).toBe(70 + 15); // (100 − 70) · 0.5 · 1
  });

  it('counts an open answer only once graded, on the day it was written', () => {
    const open = entry('zh', at(2), null);
    expect(rate(run([open]), 'read.a')).toBeNull();
    const k = run([open, right('ra', 0)], [graded(open, 10)]);
    // Day −2: observed 100, OPEN_POINTS 2 → weight 0.5 → 62.5; today: + (100 − 62.5) · 0.125
    expect(k.snapshots.map((s) => s.day)).toEqual([TODAY - 2, TODAY]);
    expect(k.snapshots[0]!.topics['read.a']).toBe(62.5);
    expect(rate(k, 'read.a')).toBeCloseTo(62.5 + 37.5 * 0.125);
    // A pending review does not count.
    expect(rate(run([open], [{ ...graded(open, 10), status: 'pending', grade: null }]), 'read.a')).toBeNull();
  });

  it('understanding: the AI proposes from its latest scores, code holds it at masteryToTen(rate) ± 1', () => {
    const answers = [10, 10, 10, 10, 10, 10].map((_, i) => entry('zh', at(10 - i), null));
    const low = answers.map((e) => graded(e, 2));
    const k = run([...answers, ...[0, 1, 2, 3].map(() => wrong('ra'))], low);
    const r = k.subjects.reading.rate!;
    expect(k.subjects.reading.understanding).toBe(clampUnderstanding(2, r));
    expect(k.subjects.reading.aiScores).toBe(KNOWLEDGE.RECENT_GRADES);
    // High AI scores with a low rate are held down to masteryToTen + 1.
    const lowRate = run([...[0, 1, 2, 3].map(() => wrong('ra', 1, 'diag')), entry('zh', at(0), null)]);
    expect(lowRate.subjects.reading.understanding).toBe(1);
    const open = entry('zh', at(0), null);
    const held = run([...[0, 1, 2, 3].map(() => wrong('ra', 1, 'diag')), open], [graded(open, 10)]);
    expect(held.subjects.reading.understanding).toBe(masteryToTen(held.subjects.reading.rate!) + 1);
    // Only the latest RECENT_GRADES scores count: the first one (0) is dropped.
    const six = [0, 9, 9, 9, 9, 9].map((s, i) => ({ e: entry('zh', at(6 - i), null), s }));
    const recent = run(six.map((x) => x.e), six.map((x) => graded(x.e, x.s)));
    expect(recent.subjects.reading.understanding).toBe(clampUnderstanding(9, recent.subjects.reading.rate!));
  });

  it('overall is the mean of the subjects with data', () => {
    const k = run([right('ra'), wrong('ma')]);
    expect(k.subjects.reading.rate).toBe(56.25);
    expect(k.subjects.math.rate).toBe(43.75);
    expect(k.overall.rate).toBe(50);
    expect(k.overall.understanding).toBe(5);
    expect(k.snapshots).toEqual([
      { day: TODAY, topics: { 'read.a': 56.25, 'math.a': 43.75 }, subjects: { reading: 56.25, math: 43.75 }, overall: 50 },
    ]);
  });

  it('skips future answers, unknown tasks and skills outside the catalog; does not depend on log order', () => {
    const open = entry('zh2', at(1), null);
    const log = [right('ra', 3), wrong('rb', 2), open, right('ra', -1), entry('missing', at(0), 1)];
    const k = run(log, [graded(open, 8)]);
    expect(k.snapshots.map((s) => s.day)).toEqual([TODAY - 3, TODAY - 2, TODAY - 1]);
    expect(Object.keys(k.snapshots.at(-1)!.topics).sort()).toEqual(['read.a', 'read.b', 'read.c']);
    expect(run([...log].reverse(), [graded(open, 8)])).toEqual(k);
  });
});
