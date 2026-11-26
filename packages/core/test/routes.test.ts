import { describe, expect, it } from 'vitest';
import type { AnswerLogEntry, Task } from '../src/contracts';
import { validTasks } from './fixtures';
import { MASTERY_PCT, Route, routeProgress, routeStepPacks, stepAttemptPack, stepAttemptPackId, stepAttemptTasks, stepPackId, stepTasksLeft } from '../src/routes';

const route = Route.parse({
  id: 'read-ru',
  module: 'reading',
  lang: 'ru',
  chapters: [
    { id: 'c1', title: 'Глава 1', steps: [{ id: 's1', title: 'Шаг 1', taskIds: ['a', 'b'] }, { id: 's2', title: 'Шаг 2', taskIds: ['c', 'open'] }] },
    { id: 'c2', title: 'Глава 2', steps: [{ id: 's3', title: 'Шаг 3', taskIds: ['d'] }] },
  ],
});
const isOpen = (id: string) => id === 'open';
let n = 0;
const entry = (taskId: string, packId: string): AnswerLogEntry => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  taskId,
  packId,
  answer: { type: 'choice', optionId: 'a' },
  answeredAt: '2026-11-26T10:00:00.000Z',
  mode: 'offline',
  localScore: 1,
  status: 'checked',
});
const p = (step: string) => stepPackId(route, { id: step });
const statuses = (log: AnswerLogEntry[]) => routeProgress(route, log, isOpen).map((s) => s.status);

describe('routes', () => {
  it('makes one step pack per step', () => {
    expect(routeStepPacks(route).map((d) => [d.id, d.kind, d.taskIds])).toEqual([
      ['step.read-ru.s1', 'step', ['a', 'b']],
      ['step.read-ru.s2', 'step', ['c', 'open']],
      ['step.read-ru.s3', 'step', ['d']],
    ]);
  });

  it('starts at the first step, the rest locked', () => {
    expect(statuses([])).toEqual(['current', 'locked', 'locked']);
  });

  it('passes a step only when every task is answered in its pack', () => {
    expect(statuses([entry('a', p('s1'))])).toEqual(['current', 'locked', 'locked']);
    expect(statuses([entry('a', p('s1')), entry('b', p('s1'))])).toEqual(['done', 'current', 'locked']);
  });

  it('does not count a closed task answered in another pack: the lesson does not pass a step', () => {
    expect(statuses([entry('a', 'lesson'), entry('b', 'lesson')])).toEqual(['current', 'locked', 'locked']);
  });

  it('counts an open task answered anywhere, because it is answered once', () => {
    const log = [entry('a', p('s1')), entry('b', p('s1')), entry('c', p('s2')), entry('open', 'library')];
    expect(statuses(log)).toEqual(['done', 'done', 'current']);
  });

  it('never skips: answers of a later step do not pass it while an earlier one is open', () => {
    expect(statuses([entry('d', p('s3'))])).toEqual(['current', 'locked', 'locked']);
  });

  it('lists the tasks left in a step, so a session resumes where it stopped', () => {
    const state = routeProgress(route, [entry('c', p('s2'))], isOpen)[1]!;
    expect(stepTasksLeft(state, [entry('c', p('s2'))], isOpen)).toEqual(['open']);
  });

  it('rejects a route with a repeated step id', () => {
    expect(Route.safeParse({ ...route, chapters: [route.chapters[0], { id: 'c2', title: 'x', steps: [{ id: 's1', title: 'y', taskIds: ['z'] }] }] }).success).toBe(false);
  });
});

describe('mastery learning on a route', () => {
  const scored = (taskId: string, packId: string, localScore: number): AnswerLogEntry => ({ ...entry(taskId, packId), localScore });

  it('a finished attempt below 80 % keeps the step current and opens the next attempt in its own pack', () => {
    const tried = [scored('a', p('s1'), 1), scored('b', p('s1'), 0)];
    const [s1, s2] = routeProgress(route, tried, isOpen);
    expect(s1).toMatchObject({ status: 'current', attempt: 2, lastPct: 50, answered: 0, packId: stepAttemptPackId(route, { id: 's1' }, 2) });
    expect(s1!.packId).toBe('step.read-ru.s1.t2');
    expect(s2!.status).toBe('locked');
    // The second attempt at 100 % passes the step.
    const again = [...tried, scored('a', s1!.packId, 1), scored('b', s1!.packId, 1)];
    expect(routeProgress(route, again, isOpen).map((s) => s.status)).toEqual(['done', 'current', 'locked']);
    expect(routeProgress(route, again, isOpen)[0]).toMatchObject({ attempt: 2, lastPct: 100 });
  });

  it('weighs points by the task max (an error hunt worth 2) and counts open tasks wherever answered', () => {
    const maxOf = (id: string) => (id === 'b' ? 4 : 1);
    // a: 1/1, b: 3/4 → 4/5 = 80 %: passed.
    expect(routeProgress(route, [scored('a', p('s1'), 1), scored('b', p('s1'), 3)], isOpen, maxOf)[0]!.status).toBe('done');
    // Step 2 = c (closed) + open: the open one answered once anywhere, c right in attempt 2.
    const log = [scored('a', p('s1'), 1), scored('b', p('s1'), 1), scored('open', 'lib', 0), scored('c', p('s2'), 0)];
    const s2 = routeProgress(route, log, isOpen)[1]!;
    expect(s2).toMatchObject({ status: 'current', attempt: 2 });
    expect(stepTasksLeft(s2, log, isOpen)).toEqual(['c']);
    expect(routeProgress(route, [...log, scored('c', s2.packId, 1)], isOpen)[1]!.status).toBe('done');
  });

  it('builds a later attempt pack from the step, and nothing else', () => {
    // Every closed task of the pool is in the route: no fresh one to swap in, so the step's own tasks stay.
    const pool = ['a', 'b', 'c', 'open', 'd'].map((id) => (id === 'open' ? { ...validTasks.zhumbak, id } : { ...validTasks.mcq_text, id })) as Task[];
    expect(stepAttemptPack('step.read-ru.s1.t3', [route], pool, 'stu')?.tasks.map((t) => t.id)).toEqual(['a', 'b']);
    for (const bad of ['step.read-ru.s1', 'step.read-ru.s1.t1', 'step.read-ru.nope.t2', 'review.ru.x.1']) expect(stepAttemptPack(bad, [route], pool, 'stu')).toBeNull();
    expect(MASTERY_PCT).toBe(80);
  });
});

describe('mastery learning v2 (M5)', () => {
  const scored = (taskId: string, packId: string, localScore: number): AnswerLogEntry => ({ ...entry(taskId, packId), localScore });
  const T = (id: string, skill: string, difficulty: number, lang: 'ru' | 'kk' = 'ru') => ({ ...validTasks.mcq_text, id, skillIds: [skill], difficulty, lang }) as Task;
  const r = Route.parse({ id: 'r', module: 'reading', lang: 'ru', chapters: [{ id: 'c', title: 'Глава', steps: [{ id: 's', title: 'Шаг', taskIds: ['a', 'b'] }] }] });
  const pool = [T('a', 'x', 0.3), T('b', 'y', 0.5), T('a2', 'x', 0.2), T('a3', 'x', 0.35), T('a-hard', 'x', 0.8), T('a-kk', 'x', 0.3, 'kk'), T('b2', 'y', 0.6), T('z', 'z', 0.3)];
  const step = r.chapters[0]!.steps[0]!;

  it('swaps each task of a retry for a fresh one of the same topic, language and level band', () => {
    expect(stepAttemptTasks(r, step, 1, pool)).toEqual(['a', 'b']);
    const t2 = stepAttemptTasks(r, step, 2, pool);
    expect(['a2', 'a3']).toContain(t2[0]);
    expect(t2[1]).toBe('b2');
    // The same everywhere: server and phone pick alike.
    expect(stepAttemptTasks(r, step, 2, [...pool].reverse())).toEqual(t2);
  });

  it('keeps a task with no fresh match', () => {
    expect(stepAttemptTasks(r, step, 2, pool.filter((t) => t.id !== 'b2'))[1]).toBe('b');
  });

  it('scores a retry by its own tasks and passes the step on them', () => {
    const isOpenId = () => false;
    const at = (taskId: string, packId: string, localScore: number) => ({ ...scored(taskId, packId, localScore) });
    const first = [at('a', 'step.r.s', 1), at('b', 'step.r.s', 0)];
    const s1 = routeProgress(r, first, isOpenId, undefined, pool)[0]!;
    expect(s1).toMatchObject({ status: 'current', attempt: 2, packId: 'step.r.s.t2' });
    expect(s1.taskIds).toEqual(stepAttemptTasks(r, step, 2, pool));
    const second = [...first, ...s1.taskIds.map((id) => at(id, s1.packId, 1))];
    expect(routeProgress(r, second, isOpenId, undefined, pool)[0]!.status).toBe('done');
    expect(stepAttemptPack('step.r.s.t2', [r], pool, 'stu')!.tasks.map((t) => t.id)).toEqual(s1.taskIds);
  });

  it('passes a step of five or more closed tasks with one slip', () => {
    const big = Route.parse({ id: 'big', module: 'reading', lang: 'ru', chapters: [{ id: 'c', title: 'Глава', steps: [{ id: 's', title: 'Шаг', taskIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] }] }] });
    // Part-scored tasks: 2 points each; one task half right is 92 %, two tasks half right fail the slip rule but pass by share.
    const maxOf = () => 2;
    const log = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id, i) => scored(id, 'step.big.s', i < 2 ? 0 : 2));
    expect(routeProgress(big, log, () => false, maxOf)[0]!).toMatchObject({ status: 'current', lastPct: 67 });
    const oneSlip = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id, i) => scored(id, 'step.big.s', i < 1 ? 0 : 2));
    expect(routeProgress(big, oneSlip, () => false, maxOf)[0]!.status).toBe('done');
  });
});
