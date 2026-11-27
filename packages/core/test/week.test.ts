import { describe, expect, it } from 'vitest';
import { Route, WEEK_DAYS, stepPackId, weeklySummary, type AnswerLogEntry, type DayOf, type Skill, type Task } from '../src';
import { validTasks } from './fixtures';

const astana: DayOf = (at) => Math.floor((at.getTime() + 5 * 3_600_000) / 86_400_000);
const TODAY = astana(new Date('2026-11-25T12:00:00+05:00'));
const at = (daysAgo: number) => new Date((TODAY - daysAgo) * 86_400_000 + 7 * 3_600_000).toISOString();

const SKILLS: Skill[] = [
  { id: 'read.a', module: 'reading', title: 'A', topic: 'Чтение' },
  { id: 'read.b', module: 'reading', title: 'B', topic: 'Чтение' },
];
const num = (id: string, skillId: string): Task => ({ ...validTasks.numeric, id, module: 'reading', skillIds: [skillId] }) as Task;
const POOL: Task[] = [num('a1', 'read.a'), num('a2', 'read.a'), num('b1', 'read.b')];
const ROUTE = Route.parse({ id: 'r', module: 'reading', lang: 'ru', chapters: [{ id: 'c', title: 'Глава', steps: [{ id: 's1', title: 'Шаг', taskIds: ['a1'] }, { id: 's2', title: 'Шаг', taskIds: ['b1'] }] }] });

let n = 0;
const entry = (taskId: string, daysAgo: number, localScore: number, packId = 'p'): AnswerLogEntry => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  taskId,
  packId,
  answer: { type: 'number', value: 1 },
  answeredAt: at(daysAgo),
  mode: 'offline',
  localScore,
  status: 'checked',
});
const run = (log: AnswerLogEntry[]) => weeklySummary({ log, reviews: [], skills: SKILLS, pool: POOL, routes: { reading: ROUTE }, today: TODAY, dayOf: astana });

describe('weeklySummary', () => {
  it('is null for a week without answers, even with older ones', () => {
    expect(run([])).toBeNull();
    expect(run([entry('a1', WEEK_DAYS, 1)])).toBeNull();
  });

  it('counts days and answers of the last seven days, today included', () => {
    const s = run([entry('a1', 6, 1), entry('a2', 6, 1), entry('b1', 0, 0), entry('a1', 7, 1)])!;
    expect(s).toMatchObject({ from: TODAY - 6, to: TODAY, activeDays: 2, answers: 3 });
  });

  it('names the topic that grew most against its rate before the week; a first measure is not growth', () => {
    const before = [entry('a1', 10, 0), entry('b1', 10, 0)];
    const week = [...[1, 2, 3, 4].map(() => entry('a2', 2, 1)), entry('b1', 1, 1)];
    const s = run([...before, ...week])!;
    expect(s.grown?.skillId).toBe('read.a');
    expect(s.grown!.delta).toBeGreaterThan(0);
    // Only this week's answers: no rate before, nothing «grew».
    expect(run(week)!.grown).toBeNull();
  });

  it('lists topics that became known for sure this week, and route steps passed this week', () => {
    const many = Array.from({ length: 12 }, () => entry('a2', 1, 1));
    const s = run([entry('a1', 9, 1, stepPackId(ROUTE, { id: 's1' })), ...many, entry('b1', 0, 1, stepPackId(ROUTE, { id: 's2' }))])!;
    expect(s.mastered).toEqual(['read.a']);
    // s1 was passed before the week, s2 during it.
    expect(s.stepsPassed).toBe(1);
  });
});
