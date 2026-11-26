import { describe, expect, it } from 'vitest';
import { BKT, bktOf, bktRank, shouldAskWhy } from '../src/methods';
import { createProfile } from '../src/profile';
import { selectNextTasks } from '../src/select';
import type { AnswerLogEntry, Skill, Task } from '../src/contracts';
import { validTasks } from './fixtures';

const SKILLS: Skill[] = [
  { id: 'read.a', module: 'reading', title: 'A', topic: 'x' },
  { id: 'read.b', module: 'reading', title: 'B', topic: 'x' },
  { id: 'read.c', module: 'reading', title: 'C', topic: 'x' },
];
const task = (id: string, skill: string): Task => ({ ...validTasks.mcq_text, id, skillIds: [skill] }) as Task;
const TASKS = [task('a1', 'read.a'), task('a2', 'read.a'), task('b1', 'read.b'), task('c1', 'read.c')];
let n = 0;
const entry = (taskId: string, packId: string, right: boolean): AnswerLogEntry => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  taskId,
  packId,
  answer: { type: 'choice', optionId: right ? 'a' : 'b' },
  answeredAt: new Date(Date.UTC(2026, 10, 20, 9, n)).toISOString(),
  mode: 'offline',
  localScore: right ? 1 : 0,
  status: 'checked',
});
const run = (log: AnswerLogEntry[], diag = true) =>
  bktOf({ log, reviews: [], skills: SKILLS, taskOf: (id) => TASKS.find((t) => t.id === id), today: 30_000, ...(diag ? { isDiagnostic: (p: string) => p === 'diag' } : {}) });
const pOf = (r: ReturnType<typeof run>, id: string) => r.find((b) => b.skillId === id)!.pKnown;

describe('BKT starts from the level check (M3)', () => {
  it('a full diagnostic of a topic starts it at «almost known», a failed one low, within bounds', () => {
    const all = run([entry('a1', 'diag', true), entry('a2', 'diag', true), entry('b1', 'diag', false)]);
    expect(pOf(all, 'read.a')).toBeCloseTo(BKT.DIAG_MAX, 6);
    expect(bktRank(pOf(all, 'read.a'))).toBe(1);
    expect(pOf(all, 'read.b')).toBeCloseTo(BKT.DIAG_BASE, 6);
    expect(pOf(all, 'read.c')).toBe(BKT.P_INIT);
    expect(all.find((b) => b.skillId === 'read.a')!.observations).toBe(0);
  });

  it('then updates from regular answers as before', () => {
    const start = pOf(run([entry('a1', 'diag', true)]), 'read.a');
    expect(pOf(run([entry('a1', 'diag', true), entry('a2', 'lesson', true)]), 'read.a')).toBeGreaterThan(start);
  });

  it('without the diagnostic flag every answer is an update, as before', () => {
    const log = [entry('a1', 'diag', true)];
    expect(pOf(run(log, false), 'read.a')).not.toBeCloseTo(pOf(run(log), 'read.a'), 3);
  });
});

describe('BKT in the lesson pick (M3)', () => {
  const profile = createProfile('s', SKILLS.map((s) => s.id), new Date('2026-11-01T00:00:00.000Z'));
  // Nothing is due: the order falls to BKT, then to mastery (all equal here).
  const now = new Date('2026-11-01T00:00:00.000Z');
  const pool = [task('a', 'read.a'), task('b', 'read.b'), task('c', 'read.c')];

  it('trains topics not known yet first, almost known next and mastered last, at equal Elo', () => {
    const bkt = new Map([
      ['read.a', 0.97],
      ['read.b', 0.85],
      ['read.c', 0.3],
    ]);
    const ids = selectNextTasks(profile, pool, 3, { now, bkt }).map((t) => t.skillIds[0]);
    expect(ids).toEqual(['read.c', 'read.b', 'read.a']);
    expect(selectNextTasks(profile, pool, 3, { now }).map((t) => t.skillIds[0])).toEqual(['read.a', 'read.b', 'read.c']);
  });

  it('ranks topics: not known 0, almost known 1, mastered 2', () => {
    expect([undefined, 0.1, 0.4, 0.79, 0.8, 0.9, 0.95].map(bktRank)).toEqual([0, 0, 0, 0, 1, 1, 2]);
  });
});

describe('«почему?» chance by BKT (M3)', () => {
  const t = validTasks.mcq_text as Task;
  const ids = Array.from({ length: 2000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  const share = (p?: number) => ids.filter((id) => shouldAskWhy(id, t, true, p)).length / ids.length;

  it('asks more on an unsure topic, less on a mastered one, never above the cap', () => {
    const base = share();
    expect(share(0.6)).toBeGreaterThan(base);
    expect(share(0.97)).toBeLessThan(base);
    expect(share(0.6)).toBeLessThanOrEqual(0.5);
    expect(base).toBeCloseTo(0.3, 1);
  });
});
