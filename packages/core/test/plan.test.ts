import { describe, expect, it } from 'vitest';
import {
  LEVEL_RULES,
  PLAN_SIZE,
  codePlan,
  dayAtOffset,
  devicePlan,
  keptItems,
  mergePlanChoice,
  planItemDone,
  planProgress,
  planState,
  reviewPackId,
  subjectLevelsOf,
  type AnswerLogEntry,
  type DailyPlan,
  type DayOf,
  type Knowledge,
  type PlanCandidate,
  type PlanInput,
  type Route,
  type Skill,
  type Task,
} from '../src';
import { validTasks } from './fixtures';

const astana: DayOf = dayAtOffset(300);
const TODAY = astana(new Date('2026-11-25T12:00:00+05:00'));
const at = (daysAgo: number, time = '12:00:00') => {
  const day = new Date((TODAY - daysAgo) * 86_400_000).toISOString().slice(0, 10);
  return new Date(`${day}T${time}+05:00`).toISOString();
};

const SKILLS: Skill[] = [
  { id: 'read.a', module: 'reading', title: 'Тема А', topic: 'Чтение' },
  { id: 'read.b', module: 'reading', title: 'Тема Б', topic: 'Чтение' },
  { id: 'math.a', module: 'math', title: 'Тема М', topic: 'Математика' },
];
const mcq = (id: string, skillId: string, extra: Partial<Task> = {}): Task =>
  ({ ...validTasks.mcq_text, id, skillIds: [skillId], module: skillId.startsWith('math') ? 'math' : 'reading', ...extra }) as Task;
const riddle = (id: string, module: 'reading' | 'math', difficulty: number): Task => ({ ...validTasks.riddle, id, module, skillIds: [module === 'math' ? 'math.a' : 'read.a'], difficulty });
const LIBRARY: Task[] = [riddle('zh.easy', 'reading', 0.2), riddle('zh.mid', 'reading', 0.5), riddle('zh.hard', 'reading', 0.8), riddle('zh.math', 'math', 0.3)];
const POOL: Task[] = [
  mcq('ra1', 'read.a'),
  mcq('ra2', 'read.a'),
  mcq('ra3', 'read.a'),
  mcq('rb1', 'read.b'),
  mcq('ma1', 'math.a'),
  mcq('ma2', 'math.a'),
  mcq('kk1', 'read.b', { lang: 'kk' }),
  ...LIBRARY,
];
const ROUTES: Record<'reading' | 'math', Route> = {
  reading: { id: 'read-ru', module: 'reading', lang: 'ru', chapters: [{ id: 'c1', title: 'Глава', steps: [{ id: 's1', title: 'Шаг 1', taskIds: ['ra1'] }, { id: 's2', title: 'Шаг 2', taskIds: ['rb1'] }] }] },
  math: { id: 'math-ru', module: 'math', lang: 'ru', chapters: [{ id: 'm1', title: 'Глава', steps: [{ id: 'ms1', title: 'Шаг М', taskIds: ['ma1'] }] }] },
};

let n = 0;
const entry = (taskId: string, answeredAt: string, localScore: number, packId = 'p'): AnswerLogEntry => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  taskId,
  packId,
  answer: { type: 'choice', optionId: 'a' },
  answeredAt,
  mode: 'offline',
  localScore,
  status: 'checked',
});

const input = (log: AnswerLogEntry[], patch: Partial<PlanInput> = {}): PlanInput => ({
  lang: 'ru',
  log,
  reviews: [],
  skills: SKILLS,
  pool: POOL,
  routes: ROUTES,
  library: LIBRARY,
  today: TODAY,
  dayOf: astana,
  ...patch,
});
const ctx = (log: AnswerLogEntry[]) => ({ log, pool: POOL, routes: ROUTES });

describe('dayAtOffset', () => {
  it('counts days by the student\'s clock', () => {
    expect(astana(new Date('2026-11-25T00:30:00+05:00'))).toBe(TODAY);
    expect(dayAtOffset(0)(new Date('2026-11-25T00:30:00+05:00'))).toBe(TODAY - 1);
  });
});

describe('subjectLevelsOf', () => {
  const snap = (daysAgo: number, reading: number | null): Knowledge['snapshots'][number] => ({ day: TODAY - daysAgo, topics: {}, subjects: { reading, math: null }, overall: reading });
  const knowledge = (snapshots: Knowledge['snapshots']) => ({ snapshots }) as Knowledge;
  const answers = (daysAgo: number, count: number) => Array.from({ length: count }, () => entry('ra1', at(daysAgo), 1));
  const taskOf = (id: string) => POOL.find((t) => t.id === id);
  const levels = (snaps: Knowledge['snapshots'], log: AnswerLogEntry[]) => subjectLevelsOf(knowledge(snaps), log, taskOf, TODAY, astana);

  it('starts at base, unmeasured, without a rate', () => {
    expect(levels([], [])).toEqual({ reading: { level: 'base', measured: false, stepsSinceChange: 0 }, math: { level: 'base', measured: false, stepsSinceChange: 0 } });
  });

  it('the first rate sets the start: ≥ 80 high, ≤ 40 base, else mid', () => {
    expect(levels([snap(3, 85)], answers(3, 2)).reading.level).toBe('high');
    expect(levels([snap(3, 40)], answers(3, 2)).reading.level).toBe('base');
    expect(levels([snap(3, 60)], answers(3, 2)).reading).toEqual({ level: 'mid', measured: true, stepsSinceChange: 0 });
  });

  it('moves one level only after MIN_STEPS answers since the last change', () => {
    expect(LEVEL_RULES.MIN_STEPS).toBe(5);
    const log = [...answers(5, 2), ...answers(4, 3), ...answers(3, 2)];
    // Day −4: 3 answers since the start, rate 85: too early. Day −3: 5 answers → up.
    const r = levels([snap(5, 60), snap(4, 85), snap(3, 85)], log);
    expect(r.reading).toEqual({ level: 'high', measured: true, stepsSinceChange: 0 });
    // Down needs ≤ 40 and again 5 answers.
    const down = levels([snap(5, 60), snap(3, 85), snap(2, 30), snap(1, 30)], [...log, ...answers(2, 3), ...answers(1, 2), ...answers(0, 1)]);
    expect(down.reading).toEqual({ level: 'mid', measured: true, stepsSinceChange: 1 });
  });
});

describe('planState candidates', () => {
  it('topics by (100 − rate) × (1 + overdue), the current steps, new zhumbaks near the level', () => {
    // read.a: four wrong 3 days ago → rate 25, due 2 days ago → overdue 2 + 1; math.a right today (not due).
    const log = [...[1, 2, 3, 4].map(() => entry('ra2', at(3), 0)), entry('ma2', at(0), 1)];
    const s = planState(input(log));
    const c = (id: string) => s.candidates.find((x) => x.id === id);
    const rateA = s.knowledge.topics.find((t) => t.skillId === 'read.a')!.rate!;
    expect(c('review:read.a')).toMatchObject({ kind: 'review', skillId: 'read.a', overdueDays: 2, priority: (100 - rateA) * (1 + 2 + 1) });
    expect(c('topic:read.b')).toMatchObject({ kind: 'topic', priority: 50, rate: null });
    expect(c('topic:math.a')?.kind).toBe('topic');
    expect(c('step:read-ru:s1')).toMatchObject({ kind: 'step', routeId: 'read-ru', stepId: 's1', title: 'Шаг 1' });
    expect(c('step:math-ru:ms1')).toBeDefined();
    // Reading rate 25 → level base → the easy riddle first; at most 2 per subject.
    expect(s.candidates.filter((x) => x.kind === 'zhumbak' && x.module === 'reading').map((x) => x.taskId)).toEqual(['zh.easy', 'zh.mid']);
    expect(s.levels.reading.level).toBe('base');
  });

  it('leaves out topics with nothing left today, answered zhumbaks and finished routes', () => {
    const today = reviewPackId('ru', 'read.b', TODAY);
    const log = [entry('rb1', at(0), 1, today), entry('zh.easy', at(1), 1), entry('ra1', at(1), 1, 'step.read-ru.s1'), entry('rb1', at(1), 1, 'step.read-ru.s2')];
    const s = planState(input(log));
    expect(s.candidates.some((c) => c.skillId === 'read.b')).toBe(false); // its only task answered in today's pack
    expect(s.candidates.some((c) => c.taskId === 'zh.easy')).toBe(false);
    expect(s.candidates.some((c) => c.id.startsWith('step:read-ru'))).toBe(false);
  });
});

describe('codePlan and mergePlanChoice', () => {
  const cand = (id: string, kind: PlanCandidate['kind'], priority: number, rate: number | null = 50, module: 'reading' | 'math' = 'reading'): PlanCandidate => ({
    id,
    kind,
    module,
    priority,
    title: id,
    rate,
    overdueDays: 0,
    ...(kind === 'zhumbak' ? { taskId: id } : kind === 'step' ? { routeId: 'r', stepId: id } : { skillId: id }),
  });
  const C = [
    cand('topic:x', 'topic', 40),
    cand('review:y', 'review', 120),
    cand('topic:z', 'topic', 60, 50, 'math'),
    cand('step:read', 'step', 30, 70),
    cand('step:math', 'step', 55, 45, 'math'),
    cand('zh:read', 'zhumbak', 0, 70),
    cand('zh:math', 'zhumbak', 0, 45, 'math'),
  ];

  it('code: top topic, the weaker subject\'s step, one zhumbak, then by priority', () => {
    expect(codePlan(C).map((i) => i.id)).toEqual(['review:y', 'step:math', 'zh:math', 'topic:z']);
    expect(codePlan(C)).toHaveLength(PLAN_SIZE);
    // Extra fields stay out of the plan item.
    expect(codePlan(C)[0]).toEqual({ id: 'review:y', kind: 'review', module: 'reading', skillId: 'review:y' });
  });

  it('puts both subjects in the plan when both have candidates', () => {
    const mathOnly = [cand('t:m1', 'topic', 90, 20, 'math'), cand('t:m2', 'topic', 80, 20, 'math'), cand('s:m', 'step', 70, 20, 'math'), cand('t:m3', 'topic', 60, 20, 'math'), cand('t:r', 'topic', 5, 95)];
    const items = codePlan(mathOnly);
    expect(items.map((i) => i.id)).toEqual(['t:m1', 's:m', 't:m2', 't:r']);
    // Not when the other subject has no candidates.
    expect(codePlan(mathOnly.slice(0, 4)).every((i) => i.module === 'math')).toBe(true);
  });

  it('keeps done items first and fills only the free slots', () => {
    const kept = [{ id: 'topic:done', kind: 'topic' as const, module: 'reading' as const, skillId: 'done' }];
    expect(codePlan(C, kept).map((i) => i.id)).toEqual(['topic:done', 'review:y', 'step:math', 'zh:math']);
  });

  it('accepts only candidate ids, no repeats, one zhumbak, nothing kept; the rest from the code plan', () => {
    const fallback = codePlan(C);
    const kept = [{ id: 'step:read', kind: 'step' as const, module: 'reading' as const, routeId: 'r', stepId: 'step:read' }];
    const r = mergePlanChoice({ candidates: C, chosenIds: ['made-up', 'zh:read', 'zh:math', 'step:read', 'topic:x', 'topic:x'], fallback, kept });
    expect(r.accepted).toBe(2);
    expect(r.items.map((i) => i.id)).toEqual(['step:read', 'zh:read', 'topic:x', 'review:y']);
    expect(mergePlanChoice({ candidates: C, chosenIds: [], fallback }).items).toEqual(fallback);
  });
});

describe('plan progress', () => {
  const plan: DailyPlan = {
    day: TODAY,
    lang: 'ru',
    selectedBy: 'code',
    items: [
      { id: 'review:read.a', kind: 'review', module: 'reading', skillId: 'read.a' },
      { id: 'step:read-ru:s1', kind: 'step', module: 'reading', routeId: 'read-ru', stepId: 's1' },
      { id: 'zhumbak:zh.mid', kind: 'zhumbak', module: 'reading', taskId: 'zh.mid' },
      { id: 'topic:math.a', kind: 'topic', module: 'math', skillId: 'math.a' },
    ],
  };

  it('marks review packs with nothing left, passed steps and answered zhumbaks as done', () => {
    const pack = reviewPackId('ru', 'read.a', TODAY);
    const partial = [entry('ra1', at(0), 1, pack), entry('ra2', at(0), 0, pack)];
    expect(planProgress(plan, ctx(partial)).done).toBe(0);
    const log = [...partial, entry('ra3', at(0), 1, pack), entry('ra1', at(0), 1, 'step.read-ru.s1'), entry('zh.mid', at(0), 1)];
    const p = planProgress(plan, ctx(log));
    expect(p.items.map((i) => i.done)).toEqual([true, true, true, false]);
    expect(p).toMatchObject({ done: 3, total: 4 });
    // Yesterday's review pack does not count for today's plan.
    const yesterday = reviewPackId('ru', 'math.a', TODAY - 1);
    expect(planItemDone(plan.items[3]!, plan, ctx([entry('ma1', at(1), 1, yesterday), entry('ma2', at(1), 1, yesterday)]))).toBe(false);
  });

  it('keeps items started today too, so a half-done review does not vanish on a rebuild', () => {
    const one = [entry('ra1', at(0), 1, reviewPackId('ru', 'read.a', TODAY))];
    expect(keptItems(plan, TODAY, 'ru', ctx(one)).map((i) => i.id)).toEqual(['review:read.a']);
    // A step with answers is started.
    expect(keptItems(plan, TODAY, 'ru', ctx([entry('ra1', at(2), 1, 'step.read-ru.s1')])).map((i) => i.id)).toEqual(['step:read-ru:s1']);
    // One item per topic: a kept review is not joined by a practice of the same topic.
    const kept = keptItems(plan, TODAY, 'ru', ctx(one));
    const topicA: PlanCandidate = { id: 'topic:read.a', kind: 'topic', module: 'reading', skillId: 'read.a', priority: 999, title: 'A', rate: 10, overdueDays: 0 };
    const topicB: PlanCandidate = { ...topicA, id: 'topic:read.b', skillId: 'read.b', priority: 1 };
    expect(codePlan([topicA, topicB], kept).map((i) => i.id)).toEqual(['review:read.a', 'topic:read.b']);
  });

  it('keeps done items of today\'s plan in the same language only', () => {
    const log = [entry('zh.mid', at(0), 1)];
    expect(keptItems(plan, TODAY, 'ru', ctx(log)).map((i) => i.id)).toEqual(['zhumbak:zh.mid']);
    expect(keptItems(plan, TODAY + 1, 'ru', ctx(log))).toEqual([]);
    expect(keptItems(plan, TODAY, 'kk', ctx(log))).toEqual([]);
    expect(keptItems(null, TODAY, 'ru', ctx(log))).toEqual([]);
  });
});

describe('daily goal', () => {
  it('the code plan has as many items as the goal, and the server plan of another goal is not used', () => {
    const log = [entry('ra2', at(3), 0)];
    for (const n of [2, 4, 6]) {
      const p = devicePlan(input(log), null, n);
      expect(p.size).toBe(n);
      expect(p.items.length).toBeLessThanOrEqual(n);
    }
    expect(devicePlan(input(log), null, 2).items).toHaveLength(2);
    const server: DailyPlan = { day: TODAY, lang: 'ru', selectedBy: 'ai', items: [{ id: 'topic:read.b', kind: 'topic', module: 'reading', skillId: 'read.b' }] };
    // A plan without size was built for 4.
    expect(devicePlan(input(log), server, 4)).toBe(server);
    expect(devicePlan(input(log), server, 2)).not.toBe(server);
    expect(devicePlan(input(log), { ...server, size: 2 }, 2).selectedBy).toBe('ai');
  });
});

describe('devicePlan', () => {
  it('uses the server plan for today, else a code plan from the answers before today that does not move during the day', () => {
    const server: DailyPlan = { day: TODAY, lang: 'ru', selectedBy: 'ai', rationale: 'Начнём с повторения.', items: [{ id: 'topic:read.b', kind: 'topic', module: 'reading', skillId: 'read.b' }] };
    expect(devicePlan(input([]), server)).toBe(server);
    const stale = { ...server, day: TODAY - 1 };
    const morning = devicePlan(input([entry('ra2', at(3), 0)]), stale);
    expect(morning).toMatchObject({ day: TODAY, lang: 'ru', selectedBy: 'code' });
    expect(morning.items).toHaveLength(PLAN_SIZE);
    const evening = devicePlan(input([entry('ra2', at(3), 0), entry('ra1', at(0), 1, reviewPackId('ru', 'read.a', TODAY)), entry('zh.easy', at(0), 1)]), stale);
    expect(evening).toEqual(morning);
  });
});
