import { describe, expect, it } from 'vitest';
import type { AnswerLogEntry } from '../src/contracts';
import { Route, routeProgress, routeStepPacks, stepPackId, stepTasksLeft } from '../src/routes';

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
