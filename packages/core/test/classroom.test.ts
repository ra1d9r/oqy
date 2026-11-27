import { describe, expect, it } from 'vitest';
import { assignmentProgress, CLASS_CODE_ALPHABET, CLASS_CODE_LENGTH, ClassOverview, classOverview, isClassCode, normalizeClassCode, type AnswerLogEntry, type DayOf, type Skill, type Task } from '../src';
import { validTasks } from './fixtures';

const astana: DayOf = (at) => Math.floor((at.getTime() + 5 * 3_600_000) / 86_400_000);
const TODAY = astana(new Date('2026-11-25T12:00:00+05:00'));
const at = (daysAgo: number) => new Date((TODAY - daysAgo) * 86_400_000 + 7 * 3_600_000).toISOString();

const SKILLS: Skill[] = [
  { id: 'read.a', module: 'reading', title: 'A', topic: 'Чтение' },
  { id: 'read.b', module: 'reading', title: 'B', topic: 'Чтение' },
  { id: 'math.a', module: 'math', title: 'M', topic: 'Математика' },
];
const num = (id: string, skillId: string, module: 'reading' | 'math' = 'reading'): Task => ({ ...validTasks.numeric, id, module, skillIds: [skillId] }) as Task;
const POOL = new Map<string, Task>(
  [num('a1', 'read.a'), num('a2', 'read.a'), num('a3', 'read.a'), num('b1', 'read.b'), num('b2', 'read.b'), num('m1', 'math.a', 'math'), num('m2', 'math.a', 'math')].map((t) => [t.id, t]),
);

let n = 0;
const entry = (taskId: string, daysAgo: number, localScore: number): AnswerLogEntry => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  taskId,
  packId: 'p',
  answer: { type: 'number', value: 1 },
  answeredAt: at(daysAgo),
  mode: 'offline',
  localScore,
  status: 'checked',
});
const run = (students: Parameters<typeof classOverview>[0]['students']) => classOverview({ students, skills: SKILLS, taskOf: (id) => POOL.get(id), today: TODAY, dayOf: astana });

describe('classOverview', () => {
  it('is empty for a class without students', () => {
    const o = run([]);
    expect(o.students).toEqual([]);
    expect(o.summary).toEqual({ students: 0, active7: 0, avgReading: null, avgMath: null, needAttention: 0, weakTopics: [] });
  });

  it('marks a student with no answers as new and counts nothing for them', () => {
    const [row] = run([{ studentId: 's1', name: 'Айгерим', log: [], reviews: [] }]).students;
    expect(row).toMatchObject({ name: 'Айгерим', answers: 0, answers7: 0, activeDays7: 0, daysSince: null, streak: 0, reading: null, math: null, weak: [], attention: 'new' });
  });

  it('counts the last seven days and the days since the last answer', () => {
    const log = [entry('a1', 0, 1), entry('a2', 1, 1), entry('a3', 1, 1), entry('b1', 9, 1)];
    const [row] = run([{ studentId: 's1', name: null, log, reviews: [] }]).students;
    expect(row).toMatchObject({ answers: 4, answers7: 3, activeDays7: 2, daysSince: 0, streak: 2 });
  });

  it('puts the students who need attention first: low, then idle, then new, then ok', () => {
    const good = [entry('a1', 0, 1), entry('a2', 0, 1), entry('b1', 0, 1), entry('b2', 0, 1)];
    const bad = [entry('a1', 0, 0), entry('a2', 0, 0), entry('b1', 0, 0), entry('b2', 0, 0)];
    const quiet = [entry('a1', 8, 1), entry('a2', 8, 1)];
    const o = run([
      { studentId: 'ok', name: 'Б', log: good, reviews: [] },
      { studentId: 'new', name: 'А', log: [], reviews: [] },
      { studentId: 'idle', name: 'В', log: quiet, reviews: [] },
      { studentId: 'low', name: 'Г', log: bad, reviews: [] },
    ]);
    expect(o.students.map((r) => [r.studentId, r.attention])).toEqual([
      ['low', 'low'],
      ['idle', 'idle'],
      ['new', 'new'],
      ['ok', 'ok'],
    ]);
    expect(o.summary.needAttention).toBe(2);
    expect(o.summary.active7).toBe(2);
  });

  it('finds the topics the class is weak in, weakest first, with how many students are below', () => {
    const weakA = [entry('a1', 0, 0), entry('a2', 0, 0), entry('a3', 0, 0)];
    const strongB = [entry('b1', 0, 1), entry('b2', 0, 1)];
    const o = run([
      { studentId: 's1', name: 'А', log: [...weakA, ...strongB], reviews: [] },
      { studentId: 's2', name: 'Б', log: weakA, reviews: [] },
    ]);
    expect(o.summary.weakTopics).toEqual([{ skillId: 'read.a', avgRate: expect.any(Number), below: 2, of: 2 }]);
    expect(o.summary.weakTopics[0]!.avgRate).toBeLessThan(60);
    expect(o.students.find((r) => r.studentId === 's1')!.weak).toEqual(['read.a']);
  });

  it('gives a result the client accepts (the response contract)', () => {
    const o = run([{ studentId: 's1', name: 'А', log: [entry('a1', 0, 1), entry('m1', 0, 1)], reviews: [] }]);
    expect(ClassOverview.safeParse({ name: '7А', code: 'ABC234', ...o }).success).toBe(true);
    expect(ClassOverview.parse({ name: '7А', code: 'ABC234', ...o }).assignments).toEqual([]);
  });
});

describe('class code', () => {
  it('is typed without look-alikes, any case and with spaces or dashes', () => {
    expect(CLASS_CODE_LENGTH).toBe(6);
    expect(['0', 'O', '1', 'I', 'L'].some((ch) => CLASS_CODE_ALPHABET.includes(ch))).toBe(false);
    expect(normalizeClassCode(' ab-c 234 ')).toBe('ABC234');
    expect(isClassCode('abc 234')).toBe(true);
    expect(isClassCode('ABC23')).toBe(false);
    expect(isClassCode('ABC23O')).toBe(false);
  });
});

describe('assignmentProgress', () => {
  const a = { skillId: 'read.a', count: 3, createdAt: at(2) };
  const progress = (log: AnswerLogEntry[], x = a) => assignmentProgress(log, x, (id) => POOL.get(id));

  it('counts different tasks of the topic answered since the assignment was set', () => {
    expect(progress([])).toBe(0);
    expect(progress([entry('a1', 1, 1), entry('a2', 0, 0)])).toBe(2);
  });

  it('does not count answers from before it, other topics, or the same task twice', () => {
    expect(progress([entry('a1', 5, 1), entry('b1', 0, 1), entry('m1', 0, 1)])).toBe(0);
    expect(progress([entry('a1', 1, 1), entry('a1', 0, 1)])).toBe(1);
  });

  it('stops at what the assignment asks for', () => {
    expect(progress([entry('a1', 1, 1), entry('a2', 1, 1), entry('a3', 0, 1)], { ...a, count: 2 })).toBe(2);
  });

  it('does not count a «почему?» as a task', () => {
    const why = { ...entry('a1', 0, 1), answer: { type: 'explanation' as const, text: 'потому что' } } as AnswerLogEntry;
    expect(progress([why])).toBe(0);
  });
});
