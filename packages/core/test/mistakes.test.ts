import { describe, expect, it } from 'vitest';
import type { AnswerLogEntry, Task } from '../src/contracts';
import { correctAnswerOf } from '../src/check';
import { mistakesOf } from '../src/mistakes';
import { Route, retryOrder, stepAttemptPackId, stepAttemptTasks } from '../src/routes';
import { validTasks } from './fixtures';

const v = validTasks;

describe('where a closed answer went wrong (12.9)', () => {
  it('says nothing for a right answer or an open task', () => {
    for (const task of [v.mcq_text, v.numeric, v.error_hunt, v.order, v.match, v.cloze]) expect(mistakesOf(task, correctAnswerOf(task as never))).toEqual([]);
    expect(mistakesOf(v.investigation, { type: 'verdict', suspectId: 'b', text: 'Так.' })).toEqual([]);
  });

  it('names the chosen and the right option, line or number', () => {
    expect(mistakesOf(v.mcq_text, { type: 'choice', optionId: 'b' })).toEqual([{ kind: 'choice', given: 'Второй', right: 'Первый' }]);
    expect(mistakesOf(v.numeric, { type: 'number', value: 2160 })).toEqual([{ kind: 'number', given: '2160 ₸', right: '21600 ₸' }]);
    const fe = v.math_find_error as Extract<Task, { format: 'math_find_error' }>;
    const wrongLine = fe.options.find((o) => o.id !== fe.errorLocation)!;
    expect(mistakesOf(fe, { type: 'error_ref', location: wrongLine.id })).toEqual([{ kind: 'line', given: wrongLine.text, right: fe.options.find((o) => o.id === fe.errorLocation)!.text }]);
  });

  it('lists missed errors and right sentences marked as wrong', () => {
    expect(mistakesOf(v.error_hunt, { type: 'error_set', locations: ['s1', 's2'] })).toEqual([
      { kind: 'missed', right: 'Ошибка в логике.' },
      { kind: 'extra', given: 'Верно.' },
    ]);
  });

  it('shows the order given against the right one, and each wrong pair or blank', () => {
    expect(mistakesOf(v.order, { type: 'sequence', ids: ['i2', 'i1', 'i3', 'i4'] })).toEqual([
      { kind: 'order', given: ['Разделить сумму на их количество.', 'Сложить числа.', 'Записать ответ.', 'Проверить, что ответ между наименьшим и наибольшим.'], right: ['Сложить числа.', 'Разделить сумму на их количество.', 'Записать ответ.', 'Проверить, что ответ между наименьшим и наибольшим.'] },
    ]);
    expect(mistakesOf(v.match, { type: 'pairs', pairs: [{ left: 'l1', right: 'fact' }, { left: 'l2', right: 'fact' }] })).toEqual([
      { kind: 'pair', label: 'В Астане 1 млн жителей.', given: 'Факт', right: 'Факт' },
      { kind: 'pair', label: 'Астана — самый красивый город.', given: 'Факт', right: 'Мнение' },
    ]);
    expect(mistakesOf(v.cloze, { type: 'fill', values: { b1: '200', b2: '2200' } })).toEqual([{ kind: 'blank', label: '2', given: '2200', right: '1800' }]);
    expect(mistakesOf(v.cloze, { type: 'fill', values: { b1: '200' } })).toEqual([{ kind: 'blank', label: '2', given: undefined, right: '1800' }]);
  });
});

describe('a retry starts with the places that went wrong', () => {
  const T = (id: string, skill: string) => ({ ...v.mcq_text, id, skillIds: [skill], difficulty: 0.3 }) as Task;
  const r = Route.parse({ id: 'r', module: 'reading', lang: 'ru', chapters: [{ id: 'c', title: 'Глава', steps: [{ id: 's', title: 'Шаг', taskIds: ['a', 'b', 'c'] }] }] });
  const step = r.chapters[0]!.steps[0]!;
  const pool = [T('a', 'x'), T('b', 'y'), T('c', 'z'), T('a2', 'x'), T('b2', 'y'), T('c2', 'z')];
  let n = 0;
  const at = (taskId: string, localScore: number): AnswerLogEntry => ({
    id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    taskId,
    packId: stepAttemptPackId(r, step, 1),
    answer: { type: 'choice', optionId: 'a' },
    answeredAt: '2026-11-27T10:00:00.000Z',
    mode: 'offline',
    localScore,
    status: 'checked',
  });

  it('puts the fresh tasks of the wrong places first and keeps the set', () => {
    const log = [at('a', 1), at('b', 1), at('c', 0)];
    const now = stepAttemptTasks(r, step, 2, pool);
    expect(now).toEqual(['a2', 'b2', 'c2']);
    expect(retryOrder(r, step, 2, log, pool)).toEqual(['c2', 'a2', 'b2']);
    expect(new Set(retryOrder(r, step, 2, log, pool))).toEqual(new Set(now));
    // The first attempt has nothing before it.
    expect(retryOrder(r, step, 1, log, pool)).toEqual(['a', 'b', 'c']);
  });
});
