import { describe, expect, it } from 'vitest';
import { checkClosedAnswer, correctAnswerOf, maxScoreOf } from '../src/check';
import { ClozeTask, MatchTask, OrderTask, Task, type ClosedTask } from '../src/contracts';
import { fillBlanks, guessOf, rightAnswerText } from '../src/methods';
import { recallGrade } from '../src/recall';
import { validTasks } from './fixtures';

const order = validTasks.order as ClosedTask;
const match = validTasks.match as ClosedTask;
const cloze = validTasks.cloze as ClosedTask;

describe('order, match, cloze: contracts', () => {
  it('accept the fixtures and refuse broken keys', () => {
    for (const t of [order, match, cloze]) expect(Task.safeParse(t).success).toBe(true);
    expect(OrderTask.safeParse({ ...validTasks.order, answerOrder: ['i1', 'i1', 'i3', 'i4'] }).success).toBe(false);
    expect(OrderTask.safeParse({ ...validTasks.order, items: validTasks.order.format === 'order' ? validTasks.order.items.slice(0, 2) : [], answerOrder: ['i1', 'i2'] }).success).toBe(false);
    expect(MatchTask.safeParse({ ...validTasks.match, pairs: [{ left: 'l1', right: 'fact' }, { left: 'l2', right: 'fact' }] }).success).toBe(false);
    expect(ClozeTask.safeParse({ ...validTasks.cloze, body: 'Без пропусков.' }).success).toBe(false);
    expect(ClozeTask.safeParse({ ...validTasks.cloze, blanks: [{ id: 'b1', options: ['a', 'b'], answer: 'c' }, { id: 'b2', options: ['1800', '1990'], answer: '1800' }] }).success).toBe(false);
  });
});

describe('order, match, cloze: checks by code with part points', () => {
  it('order: a point per right neighbour pair', () => {
    expect(maxScoreOf(order)).toBe(3);
    expect(checkClosedAnswer(order, correctAnswerOf(order))).toEqual({ correct: true, score: 3, maxScore: 3 });
    expect(checkClosedAnswer(order, { type: 'sequence', ids: ['i2', 'i1', 'i3', 'i4'] })).toEqual({ correct: false, score: 1, maxScore: 3 });
    expect(checkClosedAnswer(order, { type: 'sequence', ids: ['i1', 'i2', 'i3'] }).score).toBe(0);
    expect(checkClosedAnswer(order, { type: 'sequence', ids: ['i1', 'i1', 'i2', 'i3'] }).score).toBe(0);
  });

  it('match: a point per right pair; one right option used twice earns nothing', () => {
    expect(checkClosedAnswer(match, correctAnswerOf(match))).toEqual({ correct: true, score: 2, maxScore: 2 });
    expect(checkClosedAnswer(match, { type: 'pairs', pairs: [{ left: 'l1', right: 'fact' }, { left: 'l2', right: 'fact' }] }).score).toBe(0);
    expect(checkClosedAnswer(match, { type: 'pairs', pairs: [{ left: 'l1', right: 'fact' }] })).toEqual({ correct: false, score: 1, maxScore: 2 });
  });

  it('cloze: a point per right blank', () => {
    expect(checkClosedAnswer(cloze, correctAnswerOf(cloze))).toEqual({ correct: true, score: 2, maxScore: 2 });
    expect(checkClosedAnswer(cloze, { type: 'fill', values: { b1: '200', b2: '1990' } })).toEqual({ correct: false, score: 1, maxScore: 2 });
  });

  it('say the right answer in words, for the review and «почему?»', () => {
    expect(rightAnswerText(order)).toBe('Сложить числа. → Разделить сумму на их количество. → Записать ответ. → Проверить, что ответ между наименьшим и наибольшим.');
    expect(rightAnswerText(match)).toBe('В Астане 1 млн жителей. — Факт; Астана — самый красивый город. — Мнение');
    expect(rightAnswerText(cloze)).toBe('Цена 2000 ₸, скидка 10 %. Скидка — 200 ₸, новая цена — 1800 ₸.');
    expect(fillBlanks('a {{x}} b {{y}}', { x: '1' })).toBe('a 1 b ___');
  });

  it('are hard to guess, and a partly right answer is a Hard review, not a lapse', () => {
    expect(guessOf(order)).toBeLessThan(0.1);
    expect(guessOf(cloze)).toBeCloseTo(1 / 9, 6);
    expect(recallGrade(order, { type: 'sequence', ids: ['i2', 'i1', 'i3', 'i4'] }, { score: 1, maxScore: 3 })).toBe(1);
    expect(recallGrade(cloze, { type: 'fill', values: { b1: '200', b2: '1990' } }, { score: 1, maxScore: 2 })).toBe(2);
    expect(recallGrade(match, correctAnswerOf(match), { score: 2, maxScore: 2 })).toBe(3);
  });
});

describe('match with repeated labels', () => {
  it('takes either «Факт» card for a fact', () => {
    const t = { ...validTasks.match, left: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], right: [{ id: 'r1', text: 'Факт' }, { id: 'r2', text: 'Факт' }], pairs: [{ left: 'a', right: 'r1' }, { left: 'b', right: 'r2' }] } as ClosedTask;
    expect(checkClosedAnswer(t, { type: 'pairs', pairs: [{ left: 'a', right: 'r2' }, { left: 'b', right: 'r1' }] }).correct).toBe(true);
  });
});
