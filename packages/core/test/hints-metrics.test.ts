import { describe, expect, it } from 'vitest';
import type { AnswerLogEntry, ClosedTask, Task } from '../src/contracts';
import { hintBudget, hintsOf } from '../src/hints';
import { methodsMetrics } from '../src/methods';
import { recallGrade, recallVerdict } from '../src/recall';
import { validTasks } from './fixtures';

const num = { ...validTasks.numeric, skillIds: ['math.percent'] } as Task;

describe('strategy hints (M7)', () => {
  it('come from the task, else from its topic, and only for maths and find-the-error', () => {
    expect(hintsOf(num)).toHaveLength(2);
    expect(hintsOf({ ...num, hints: ['Своя подсказка.'] } as Task)).toEqual(['Своя подсказка.']);
    expect(hintsOf(validTasks.mcq_text as Task)).toEqual([]);
    expect(hintsOf({ ...num, lang: 'kk' } as Task)[0]).toMatch(/[әғқңөұүһі]/);
  });

  it('are very limited: none on a known topic, one in the middle or when unknown, two only when weak', () => {
    expect([hintBudget(null), hintBudget(30), hintBudget(50), hintBudget(65), hintBudget(30, 0.97)]).toEqual([1, 2, 1, 0, 0]);
  });

  it('make a right answer a Hard review', () => {
    const t = { ...validTasks.numeric } as ClosedTask;
    expect(recallGrade(t, { type: 'number', value: 21600 }, { score: 1, maxScore: 1 })).toBe(3);
    expect(recallGrade(t, { type: 'number', value: 21600, hintsUsed: 1 }, { score: 1, maxScore: 1 })).toBe(2);
  });
});

describe('methods metrics (M8)', () => {
  let n = 0;
  const e = (patch: Partial<AnswerLogEntry>): AnswerLogEntry => ({
    id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    taskId: 't-mcq',
    packId: 'p',
    answer: { type: 'choice', optionId: 'a' },
    answeredAt: '2026-11-20T10:00:00.000Z',
    mode: 'offline',
    localScore: 1,
    status: 'checked',
    ...patch,
  });
  const tasks = new Map(Object.values(validTasks).map((t) => [t.id, t as Task]));
  const skills = [{ id: 'read.comprehension', module: 'reading' as const, title: 'x', topic: 'x' }];

  it('counts «почему?», attempts per step, recall matches, traps and hints, with no names', () => {
    const right = e({});
    const why = e({ answer: { type: 'explanation', entryId: right.id, text: 'Потому что.' }, localScore: null, status: 'pending' });
    const log = [
      right,
      why,
      e({ answer: { type: 'choice', optionId: 'b', confidence: 'sure' }, localScore: 0 }),
      e({ answer: { type: 'choice', optionId: 'a', recall: 'Первый' } }),
      e({ taskId: 't-fe', answer: { type: 'error_ref', location: 's2', hintsUsed: 1 } }),
      e({ packId: 'step.r.s1' }),
      e({ packId: 'step.r.s1.t2' }),
      e({ packId: 'step.r.s2' }),
    ];
    const m = methodsMetrics([{ log, reviews: [{ entryId: why.id, taskId: 't-mcq', status: 'checked', grade: { score: 8, errorType: 'none', feedback: 'ок' } }] }], skills, (id) => tasks.get(id), 30_000, (t, text) => recallVerdict(t, text) === 'match');
    expect(m).toMatchObject({ students: 1, answers: 7, whyScore: 8, stepAttempts: 1.5, recallMatchShare: 1, trapShare: 1, hintShare: 1 });
    expect(m.whyShare).toBeCloseTo(1 / 6, 2);
  });
});
