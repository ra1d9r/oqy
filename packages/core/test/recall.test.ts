import { describe, expect, it } from 'vitest';
import { qualityOf } from '../src/schedule';
import { recallGrade, recallVerdict, recallWords } from '../src/recall';
import type { ClosedTask, Task } from '../src/contracts';
import { validTasks } from './fixtures';

const mcq = (right: string, lang: 'ru' | 'kk' = 'ru'): ClosedTask => ({ ...validTasks.mcq_text, lang, options: [{ id: 'a', text: right }, { id: 'b', text: 'Другое' }], answerKey: 'a' }) as ClosedTask;
const numeric = { ...validTasks.numeric, answer: 12.5, tolerance: 0.1 } as ClosedTask;
const ok = { score: 1, maxScore: 1 };

describe('recall verdict', () => {
  it('matches the right answer in other words and forms (ru)', () => {
    expect(recallVerdict(mcq('Младший брат Асели покормил кур'), 'кур покормил её младший братишка')).toBe('match');
    expect(recallVerdict(mcq('Младший брат Асели покормил кур'), 'кто-то из братьев')).toBe('near');
    expect(recallVerdict(mcq('Младший брат Асели покормил кур'), 'мама')).toBe('miss');
    expect(recallVerdict(mcq('Младший брат Асели покормил кур'), '   ')).toBe('skipped');
  });

  it('works for Kazakh endings', () => {
    expect(recallVerdict(mcq('Айгерім кітапханаға барды', 'kk'), 'айгерім кітапханада болды')).toBe('match');
    expect(recallVerdict(mcq('Айгерім кітапханаға барды', 'kk'), 'Тимур үйде қалды')).toBe('miss');
  });

  it('compares numbers by value and tolerance, with a comma or a dot', () => {
    expect(recallVerdict(numeric, 'получится 12,5 км')).toBe('match');
    expect(recallVerdict(numeric, '12.55')).toBe('match');
    expect(recallVerdict(numeric, 'около 13')).toBe('miss');
  });

  it('drops short and stop words, and cuts to a stem', () => {
    expect([...recallWords('Это был он, и всё — Тимуру!')]).toEqual(['тиму']);
  });
});

describe('recallGrade', () => {
  const task = mcq('Младший брат Асели');
  it('turns own words into the review rating', () => {
    expect(recallGrade(task, { type: 'choice', optionId: 'a', recall: 'младший брат' }, ok)).toBe(4);
    expect(recallGrade(task, { type: 'choice', optionId: 'a', recall: 'брат кажется' }, ok)).toBe(3);
    expect(recallGrade(task, { type: 'choice', optionId: 'a', recall: 'не помню' }, ok)).toBe(2);
    expect(recallGrade(task, { type: 'choice', optionId: 'a', recall: '' }, ok)).toBe(2);
    expect(recallGrade(task, { type: 'choice', optionId: 'a' }, ok)).toBe(3);
    expect(recallGrade(task, { type: 'choice', optionId: 'b', recall: 'младший брат' }, { score: 0, maxScore: 1 })).toBe(1);
  });

  it('a hint or «угадываю» makes a right answer Hard', () => {
    expect(recallGrade(task, { type: 'choice', optionId: 'a', recall: 'младший брат', hintsUsed: 1 }, ok)).toBe(2);
    expect(recallGrade(task, { type: 'choice', optionId: 'a', confidence: 'guess' }, ok)).toBe(2);
    expect(recallGrade(task, { type: 'choice', optionId: 'a', confidence: 'sure' }, ok)).toBe(3);
  });

  it('gives SM-2 the same quality as before when there is no recall', () => {
    expect(qualityOf(task, { type: 'choice', optionId: 'a' }, ok)).toBe(4);
    expect(qualityOf(task, { type: 'choice', optionId: 'a', hintsUsed: 2 }, ok)).toBe(3);
    expect(qualityOf(task, { type: 'choice', optionId: 'b' }, { score: 0, maxScore: 1 })).toBe(1);
    expect(qualityOf(task, { type: 'choice', optionId: 'a', recall: 'младший брат' }, ok)).toBe(5);
    const open = validTasks.zhumbak as Task;
    expect([10, 9, 7, 3].map((s) => qualityOf(open, { type: 'free_text', text: 'x' }, { score: s, maxScore: 10 }))).toEqual([5, 4, 3, 1]);
  });
});

describe('BKT with recall', () => {
  it('trusts a right answer recalled in own words more than a plain pick, and a «угадываю» less', async () => {
    const { bktOf } = await import('../src/methods');
    const task = { ...mcq('Младший брат Асели'), skillIds: ['read.comprehension'] } as Task;
    const skills = [{ id: 'read.comprehension', module: 'reading' as const, title: 'x', topic: 'x' }];
    const run = (answer: object) =>
      bktOf({
        log: [{ id: '00000000-0000-4000-8000-000000000001', taskId: task.id, packId: 'p', answer: answer as never, answeredAt: '2026-11-20T10:00:00.000Z', mode: 'offline', localScore: 1, status: 'checked' }],
        reviews: [],
        skills,
        taskOf: () => task,
        today: 30_000,
      })[0]!.pKnown;
    const plain = run({ type: 'choice', optionId: 'a' });
    expect(run({ type: 'choice', optionId: 'a', recall: 'младший брат' })).toBeGreaterThan(plain);
    expect(run({ type: 'choice', optionId: 'a', confidence: 'guess' })).toBeLessThan(plain);
  });
});
