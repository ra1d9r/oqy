import { describe, expect, it } from 'vitest';
import {
  BKT,
  bktOf,
  explanationTask,
  guessOf,
  hintsAllowed,
  rightAnswerText,
  shouldAskWhy,
  unitHash,
  workedExample,
  type AnswerLogEntry,
  type ClosedTask,
  type Review,
  type Skill,
  type Task,
} from '../src';
import { validTasks } from './fixtures';

const SKILLS: Skill[] = [{ id: 'read.comprehension', module: 'reading', title: 'A', topic: 'Чтение' }];
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const entry = (task: Task, localScore: number | null, patch: Partial<AnswerLogEntry> = {}): AnswerLogEntry => ({
  id: id(),
  taskId: task.id,
  packId: 'p',
  answer: { type: 'choice', optionId: 'a' },
  answeredAt: `2026-11-25T10:${String(n % 60).padStart(2, '0')}:00.000Z`,
  mode: 'offline',
  localScore,
  status: 'checked',
  ...patch,
});
const graded = (e: AnswerLogEntry, score: number): Review => ({ entryId: e.id, taskId: e.taskId, status: 'checked', grade: { score, errorType: 'none', feedback: 'ок' } });
const TASKS: Task[] = Object.values(validTasks);
const taskOf = (tid: string) => TASKS.find((t) => t.id === tid);
const run = (log: AnswerLogEntry[], reviews: Review[] = []) => bktOf({ log, reviews, skills: SKILLS, taskOf, today: 99_999 })[0]!;

describe('BKT', () => {
  it('guess depends on the format: half for two options, almost none for a number', () => {
    expect(guessOf(validTasks.mcq_text)).toBe(0.5);
    expect(guessOf(validTasks.numeric)).toBe(0.02);
    expect(guessOf(validTasks.error_hunt)).toBe(0.05);
  });

  it('right answers raise P(known) to «mastered», wrong ones lower it; a right number says more than a right choice', () => {
    const mcq = validTasks.mcq_text;
    expect(run([]).pKnown).toBe(BKT.P_INIT);
    const fiveRight = run([1, 2, 3, 4, 5].map(() => entry(mcq, 1)));
    expect(fiveRight.pKnown).toBeGreaterThan(BKT.P_INIT);
    const wrong = run([entry(mcq, 0)]);
    expect(wrong.pKnown).toBeLessThan(BKT.P_INIT + BKT.P_TRANSIT);
    const num = { ...validTasks.numeric, skillIds: ['read.comprehension'] } as Task;
    const numericRight = bktOf({ log: [entry(num, 1)], reviews: [], skills: SKILLS, taskOf: () => num, today: 99_999 })[0]!;
    expect(numericRight.pKnown).toBeGreaterThan(run([entry(mcq, 1)]).pKnown);
    const many = run(Array.from({ length: 12 }, () => entry(validTasks.find_error, 1)));
    expect(many.mastered).toBe(true);
  });

  it('a right choice confirmed by a good «почему?» counts as known, a weak one as a likely guess', () => {
    const mcq = validTasks.mcq_text;
    const right = entry(mcq, 1);
    const why = entry(mcq, null, { answer: { type: 'explanation', entryId: right.id, text: 'Потому что в тексте сказано…' }, status: 'pending' });
    const plain = run([right]).pKnown;
    expect(run([right, why], [graded(why, 9)]).pKnown).toBeGreaterThan(plain);
    expect(run([right, why], [graded(why, 2)]).pKnown).toBeLessThan(plain);
    // The explanation itself is not an observation.
    expect(run([right, why], [graded(why, 9)]).observations).toBe(1);
  });

  it('open answers count by their AI grade, pending ones not at all', () => {
    const open = entry(validTasks.zhumbak, null, { answer: { type: 'free_text', text: 'ответ' } });
    expect(run([open]).observations).toBe(0);
    expect(run([open], [graded(open, 8)]).pKnown).toBeGreaterThan(BKT.P_INIT);
  });
});

describe('self-explanation', () => {
  it('asks now and then, only after a right closed answer, the same way for the same answer', () => {
    const ids = Array.from({ length: 400 }, id);
    const asked = ids.filter((x) => shouldAskWhy(x, validTasks.mcq_text, true)).length / ids.length;
    expect(asked).toBeGreaterThan(0.2);
    expect(asked).toBeLessThan(0.4);
    const numeric = ids.filter((x) => shouldAskWhy(x, validTasks.numeric, true)).length / ids.length;
    expect(numeric).toBeLessThan(asked);
    expect(ids.some((x) => shouldAskWhy(x, validTasks.mcq_text, false))).toBe(false);
    expect(ids.some((x) => shouldAskWhy(x, validTasks.zhumbak, true))).toBe(false);
    expect(shouldAskWhy(ids[0]!, validTasks.mcq_text, true)).toBe(shouldAskWhy(ids[0]!, validTasks.mcq_text, true));
    expect(unitHash('x')).toBeGreaterThanOrEqual(0);
  });

  it('turns the closed task into an open one with a rubric for the grader, with the right answer named', () => {
    const t = explanationTask(validTasks.mcq_text as ClosedTask);
    expect(t.format).toBe('zhumbak');
    expect(t.question).toContain(`«${rightAnswerText(validTasks.mcq_text as ClosedTask)}»`);
    if (t.format !== 'investigation') expect(t.rubric.criteria).toHaveLength(3);
    expect(rightAnswerText(validTasks.numeric as ClosedTask)).toBe('21600 ₸');
    expect(rightAnswerText(validTasks.error_hunt as ClosedTask)).toBe('Ошибка в факте. / Ошибка в логике.');
  });
});

describe('scaffolding and worked examples', () => {
  it('fewer riddle hints as the topic rate grows', () => {
    expect([null, 30, 50, 75, 90].map((r) => hintsAllowed(3, r))).toEqual([3, 3, 2, 1, 0]);
    expect(hintsAllowed(1, 50)).toBe(1);
  });

  it('shows a solved task of a new topic first, never one of the session, and none once the topic is known', () => {
    const base = validTasks.mcq_text;
    const pool: Task[] = [base, { ...base, id: 'easy', difficulty: 0.1 }, { ...base, id: 'easy2', difficulty: 0.2 }, { ...base, id: 'hard', difficulty: 0.9 }, { ...base, id: 'kk', lang: 'kk', difficulty: 0 }];
    // The easiest band, and in it the task reviews would ask last (the highest id).
    expect(workedExample(base, pool, [])?.id).toBe('easy2');
    expect(workedExample(base, pool, [], new Set(['easy2']))?.id).toBe('easy');
    expect(workedExample(base, pool, [], new Set(['easy', 'easy2']))?.id).toBe('hard');
    expect(workedExample(base, pool, [entry(pool[2]!, 1)])).toBeNull();
    const math: Task[] = [validTasks.numeric, { ...validTasks.math_find_error, skillIds: validTasks.numeric.skillIds, difficulty: 0.9 }, { ...validTasks.numeric, id: 'n2', difficulty: 0.1 }];
    expect(workedExample(math[0]!, math, [])?.format).toBe('math_find_error');
  });
});
