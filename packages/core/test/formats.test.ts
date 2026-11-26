import { describe, expect, it } from 'vitest';
import { checkClosedAnswer, correctAnswerOf, errorsFound, maxScoreOf } from '../src/check';
import { Answer, Task, isClosedTask } from '../src/contracts';
import { packScoreOf } from '../src/offline';
import { validTasks } from './fixtures';

const num = validTasks.numeric;
const hunt = validTasks.error_hunt;
const set = (...locations: string[]): Answer => ({ type: 'error_set', locations });

describe('numeric', () => {
  it('accepts the exact number and nothing else without a tolerance', () => {
    expect(checkClosedAnswer(num, { type: 'number', value: 21600 }).correct).toBe(true);
    expect(checkClosedAnswer(num, { type: 'number', value: 21601 }).correct).toBe(false);
  });

  it('accepts within the tolerance, absorbs float noise', () => {
    const t = Task.parse({ ...num, answer: 0.3, tolerance: 0.01 });
    expect(checkClosedAnswer(t, { type: 'number', value: 0.1 + 0.2 }).correct).toBe(true);
    expect(checkClosedAnswer(t, { type: 'number', value: 0.32 }).correct).toBe(false);
  });

  it('rejects a non-finite number at the schema', () => {
    expect(Answer.safeParse({ type: 'number', value: Infinity }).success).toBe(false);
  });
});

describe('error hunt', () => {
  it('scores one point per error found', () => {
    expect(checkClosedAnswer(hunt, set('s2', 's3'))).toEqual({ correct: true, score: 2, maxScore: 2 });
    expect(checkClosedAnswer(hunt, set('s2'))).toEqual({ correct: false, score: 1, maxScore: 2 });
  });

  it('takes a point off for each right sentence marked wrong, never below zero', () => {
    expect(checkClosedAnswer(hunt, set('s1', 's2'))).toEqual({ correct: false, score: 0, maxScore: 2 });
    expect(checkClosedAnswer(hunt, set('s1', 's2', 's3')).score).toBe(1);
    expect(checkClosedAnswer(hunt, set()).score).toBe(0);
  });

  it('rejects duplicate marks and errors that point nowhere', () => {
    expect(Answer.safeParse(set('s2', 's2')).success).toBe(false);
    expect(Task.safeParse({ ...hunt, errors: [{ id: 'zz', kind: 'fact' }] }).success).toBe(false);
    expect(Task.safeParse({ ...hunt, errors: ['s1', 's2', 's3'].map((id) => ({ id, kind: 'fact' })) }).success).toBe(false);
  });

  it('counts its full weight in the pack score', () => {
    const pack = { id: 'p', studentId: 's', createdAt: '2026-11-26T10:00:00.000Z', profileVersion: 0, tasks: [hunt, num] };
    const log = [
      { id: '00000000-0000-4000-8000-000000000001', taskId: hunt.id, packId: 'p', answer: set('s2'), answeredAt: '2026-11-26T10:01:00.000Z', mode: 'offline' as const, localScore: 1, status: 'checked' as const },
      { id: '00000000-0000-4000-8000-000000000002', taskId: num.id, packId: 'p', answer: { type: 'number' as const, value: 1 }, answeredAt: '2026-11-26T10:02:00.000Z', mode: 'offline' as const, localScore: 0, status: 'checked' as const },
    ];
    expect(packScoreOf(log, pack)).toEqual({ score: 1, maxScore: 3 });
  });
});

describe('riddle and investigation', () => {
  it('checks a riddle like a choice', () => {
    expect(checkClosedAnswer(validTasks.riddle, { type: 'choice', optionId: 'b' }).correct).toBe(true);
    expect(checkClosedAnswer(validTasks.riddle, { type: 'choice', optionId: 'a' }).correct).toBe(false);
  });

  it('keeps an investigation open: the AI grades the proof', () => {
    expect(isClosedTask(validTasks.investigation)).toBe(false);
    expect(Task.safeParse({ ...validTasks.investigation, culprit: 'nobody' }).success).toBe(false);
  });
});

describe('correctAnswerOf', () => {
  it('gives a full score on every closed format', () => {
    for (const task of Object.values(validTasks).filter(isClosedTask)) {
      const res = checkClosedAnswer(task, correctAnswerOf(task));
      expect(res, task.format).toEqual({ correct: true, score: maxScoreOf(task), maxScore: maxScoreOf(task) });
    }
  });
});

describe('errorsFound', () => {
  it('counts the real errors marked, apart from the score that subtracts wrong marks', () => {
    // One error found and one right sentence marked: the score is 0, but one error was found.
    expect(checkClosedAnswer(hunt, set('s1', 's2')).score).toBe(0);
    expect(errorsFound(hunt, set('s1', 's2'))).toBe(1);
    expect(errorsFound(hunt, set('s2', 's3'))).toBe(2);
    expect(errorsFound(hunt, set('s1'))).toBe(0);
    expect(errorsFound(hunt, set('s2', 's2'))).toBe(1);
    expect(errorsFound(hunt, null)).toBe(0);
    expect(errorsFound(validTasks.numeric, { type: 'number', value: 1 })).toBe(0);
  });
});
