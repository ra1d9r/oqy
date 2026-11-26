import { describe, expect, it } from 'vitest';
import type { AnswerLogEntry } from '../src/contracts';
import { MASTERY_PCT, Route, routeProgress, routeStepPacks, stepAttemptPack, stepAttemptPackId, stepPackId, stepTasksLeft } from '../src/routes';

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
    const pool = ['a', 'b', 'c', 'open', 'd'].map((id) => ({ id }));
    expect(stepAttemptPack('step.read-ru.s1.t3', [route], pool, 'stu')?.tasks.map((t) => t.id)).toEqual(['a', 'b']);
    for (const bad of ['step.read-ru.s1', 'step.read-ru.s1.t1', 'step.read-ru.nope.t2', 'review.ru.x.1']) expect(stepAttemptPack(bad, [route], pool, 'stu')).toBeNull();
    expect(MASTERY_PCT).toBe(80);
  });
});
