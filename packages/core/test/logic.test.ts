import { describe, expect, it } from 'vitest';
import {
  MODEL,
  SM2,
  applyAnswerToProfile,
  buildPack,
  mergePackChoice,
  packCandidates,
  checkClosedAnswer,
  createProfile,
  expectedSuccess,
  qualityOf,
  schedule,
  selectNextTasks,
  sm2,
  type Profile,
  type Task,
} from '../src';
import { validTasks } from './fixtures';

const NOW = new Date('2026-11-25T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

describe('checkClosedAnswer', () => {
  it('scores mcq and who_said_what by option id', () => {
    expect(checkClosedAnswer(validTasks.mcq_text, { type: 'choice', optionId: 'a' })).toEqual({
      correct: true,
      score: 1,
      maxScore: 1,
    });
    expect(checkClosedAnswer(validTasks.who_said_what, { type: 'choice', optionId: 'aigerim' }).correct).toBe(false);
  });

  it('scores find_error formats by fragment id', () => {
    expect(checkClosedAnswer(validTasks.find_error, { type: 'error_ref', location: 's2' }).correct).toBe(true);
    expect(checkClosedAnswer(validTasks.math_find_error, { type: 'error_ref', location: 'step1' }).score).toBe(0);
  });

  it('refuses open tasks and mismatched answer types', () => {
    expect(() => checkClosedAnswer(validTasks.zhumbak, { type: 'free_text', text: 'x' })).toThrow();
    expect(() => checkClosedAnswer(validTasks.mcq_text, { type: 'error_ref', location: 'a' })).toThrow();
  });
});

describe('sm2 / schedule', () => {
  const fresh = { repetitions: 0, intervalDays: 0, ease: SM2.INITIAL_EASE };

  it('goes 1 day, 6 days, then multiplies by ease', () => {
    const r1 = sm2(fresh, 5);
    expect(r1.intervalDays).toBe(1);
    const r2 = sm2(r1, 5);
    expect(r2.intervalDays).toBe(6);
    const r3 = sm2(r2, 5);
    expect(r3.intervalDays).toBe(Math.round(6 * r2.ease));
  });

  it('resets on a lapse and keeps ease >= 1.3', () => {
    let state = { repetitions: 4, intervalDays: 30, ease: 1.4 };
    state = sm2(state, 0);
    expect(state.repetitions).toBe(0);
    expect(state.intervalDays).toBe(1);
    expect(state.ease).toBe(SM2.MIN_EASE);
  });

  it('takes quality from the answer: closed 4 / 3 with a hint / 1, open by the AI score', () => {
    const mcq = validTasks.mcq_text;
    const riddle = validTasks.riddle;
    const hunt = validTasks.error_hunt;
    const open = validTasks.zhumbak;
    expect(qualityOf(mcq, { type: 'choice', optionId: 'a' }, { score: 1, maxScore: 1 })).toBe(4);
    expect(qualityOf(mcq, { type: 'choice', optionId: 'b' }, { score: 0, maxScore: 1 })).toBe(1);
    expect(qualityOf(riddle, { type: 'choice', optionId: 'b' }, { score: 1, maxScore: 1 })).toBe(4);
    expect(qualityOf(riddle, { type: 'choice', optionId: 'b', hintsUsed: 2 }, { score: 1, maxScore: 1 })).toBe(3);
    expect(qualityOf(riddle, { type: 'choice', optionId: 'a', hintsUsed: 1 }, { score: 0, maxScore: 1 })).toBe(1);
    expect([2, 1, 0].map((score) => qualityOf(hunt, null, { score, maxScore: 2 }))).toEqual([4, 3, 1]);
    expect([10, 9, 8, 7, 6, 5, 0].map((score) => qualityOf(open, null, { score, maxScore: 10 }))).toEqual([5, 4, 4, 3, 3, 1, 1]);
  });

  it('a riddle solved with hints schedules a shorter step than one solved alone', () => {
    const task = { ...validTasks.riddle, skillIds: ['k'] };
    const p = createProfile('s', ['k'], NOW);
    const twice = (hintsUsed?: number) => {
      const answer = { type: 'choice' as const, optionId: 'b', ...(hintsUsed ? { hintsUsed } : {}) };
      const first = applyAnswerToProfile(p, task, { score: 1, maxScore: 1 }, NOW, answer);
      return first.skills[0]!.ease;
    };
    expect(twice(1)).toBeLessThan(twice());
  });

  it('sets nextReviewAt from the interval', () => {
    const p = createProfile('s', ['k'], NOW);
    const next = schedule(p.skills[0]!, 5, NOW);
    expect(Date.parse(next.nextReviewAt) - NOW.getTime()).toBe(DAY);
  });
});

describe('applyAnswerToProfile', () => {
  const task: Task = { ...validTasks.mcq_text, difficulty: 0.5 };
  const profile = createProfile('s', ['read.comprehension', 'read.locate'], NOW);

  it('raises mastery on success and lowers it on failure, within 0..1', () => {
    const up = applyAnswerToProfile(profile, task, { score: 1, maxScore: 1 }, NOW);
    const down = applyAnswerToProfile(profile, task, { score: 0, maxScore: 1 }, NOW);
    expect(up.skills[0]!.mastery).toBeGreaterThan(0.5);
    expect(down.skills[0]!.mastery).toBeLessThan(0.5);

    let p: Profile = profile;
    for (let i = 0; i < 50; i++) p = applyAnswerToProfile(p, { ...task, difficulty: 1 }, { score: 1, maxScore: 1 }, NOW);
    expect(p.skills[0]!.mastery).toBeLessThanOrEqual(1);
  });

  it('moves more for surprising results', () => {
    const hardSolved = applyAnswerToProfile(profile, { ...task, difficulty: 0.9 }, { score: 1, maxScore: 1 }, NOW);
    const easySolved = applyAnswerToProfile(profile, { ...task, difficulty: 0.1 }, { score: 1, maxScore: 1 }, NOW);
    expect(hardSolved.skills[0]!.mastery - 0.5).toBeGreaterThan(easySolved.skills[0]!.mastery - 0.5);
    expect(expectedSuccess(0.5, 0.5)).toBeCloseTo(0.5);
  });

  it('reduces uncertainty, touches only the task skills and does not mutate input', () => {
    const next = applyAnswerToProfile(profile, task, { score: 1, maxScore: 1 }, NOW);
    expect(next.skills[0]!.uncertainty).toBeLessThan(MODEL.INITIAL_UNCERTAINTY);
    expect(next.skills[1]).toEqual(profile.skills[1]);
    expect(profile.skills[0]!.mastery).toBe(0.5);
    expect(next.version).toBe(profile.version);
  });

  it('schedules a due skill once, not again on the same day', () => {
    const once = applyAnswerToProfile(profile, task, { score: 1, maxScore: 1 }, NOW);
    const twice = applyAnswerToProfile(once, task, { score: 1, maxScore: 1 }, NOW);
    expect(once.skills[0]!.repetitions).toBe(1);
    expect(twice.skills[0]!.repetitions).toBe(1);
    expect(twice.skills[0]!.nextReviewAt).toBe(once.skills[0]!.nextReviewAt);
  });

  it('adds a skill the profile did not have yet', () => {
    const next = applyAnswerToProfile(createProfile('s', [], NOW), task, { score: 1, maxScore: 1 }, NOW);
    expect(next.skills.map((s) => s.skillId)).toEqual(['read.comprehension']);
  });
});

describe('selectNextTasks / buildPack', () => {
  const mk = (id: string, skill: string, difficulty: number): Task => ({
    ...validTasks.mcq_text,
    id,
    skillIds: [skill],
    difficulty,
  });
  const pool = [
    mk('a-easy', 'A', 0.1),
    mk('a-mid', 'A', 0.4),
    mk('a-hard', 'A', 0.9),
    mk('b-easy', 'B', 0.1),
    mk('b-mid', 'B', 0.5),
    mk('c-mid', 'C', 0.4),
  ];

  it('prefers the weakest skill and a fitting difficulty', () => {
    const base = createProfile('s', ['A', 'B', 'C'], NOW);
    const profile: Profile = {
      ...base,
      skills: base.skills.map((s) => (s.skillId === 'B' ? { ...s, mastery: 0.2 } : s)),
    };
    const [first] = selectNextTasks(profile, pool, 1, { now: NOW });
    expect(first!.id).toBe('b-easy');
  });

  it('puts due skills before weak ones', () => {
    const base = createProfile('s', ['A', 'B'], NOW);
    const later = new Date(NOW.getTime() + DAY).toISOString();
    const profile: Profile = {
      ...base,
      skills: base.skills.map((s) => (s.skillId === 'B' ? { ...s, mastery: 0.1, nextReviewAt: later } : s)),
    };
    const [first] = selectNextTasks(profile, pool, 1, { now: NOW });
    expect(first!.skillIds).toEqual(['A']);
  });

  it('returns distinct tasks, skips excluded ones while fresh tasks remain', () => {
    const profile = createProfile('s', ['A', 'B', 'C'], NOW);
    const picked = selectNextTasks(profile, pool, 4, { now: NOW, exclude: new Set(['a-mid']) });
    const ids = picked.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('a-mid');
    const all = selectNextTasks(profile, pool, 10, { now: NOW, exclude: new Set(['a-mid']) });
    expect(all).toHaveLength(pool.length);
  });

  it('builds a pack bound to the profile version', () => {
    const profile = { ...createProfile('stu-9', ['A'], NOW), version: 3 };
    const pack = buildPack(profile, pool, 2, { now: NOW, id: 'pack-x' });
    expect(pack).toMatchObject({ id: 'pack-x', studentId: 'stu-9', profileVersion: 3 });
    expect(pack.tasks).toHaveLength(2);
  });
});

describe('buildPack: kept tasks and the open-task slot', () => {
  const mk = (id: string, skill: string, difficulty: number): Task => ({
    ...validTasks.mcq_text,
    id,
    skillIds: [skill],
    difficulty,
  });
  const open = (id: string, difficulty: number): Task => ({ ...validTasks.zhumbak, id, skillIds: ['A'], difficulty });
  const closed = [mk('a1', 'A', 0.3), mk('a2', 'A', 0.4), mk('a3', 'A', 0.5), mk('a4', 'A', 0.6), mk('a5', 'A', 0.45)];
  const profile = createProfile('s', ['A'], NOW);
  const isOpen = (t: Task) => t.format === 'zhumbak' || t.format === 'retelling';

  it('reserves the last slot for the open task closest to the target', () => {
    const pool = [...closed, open('z-hard', 0.9), open('z-fit', 0.45)];
    const pack = buildPack(profile, pool, 4, { now: NOW });
    expect(pack.tasks).toHaveLength(4);
    expect(pack.tasks.filter(isOpen).map((t) => t.id)).toEqual(['z-fit']);
    expect(pack.tasks.at(-1)!.id).toBe('z-fit');
  });

  it('never repeats an answered open task and can be switched off', () => {
    const pool = [...closed, open('z1', 0.4)];
    expect(buildPack(profile, pool, 4, { now: NOW, exclude: new Set(['z1']) }).tasks.some(isOpen)).toBe(false);
    expect(buildPack(profile, pool, 4, { now: NOW, ensureOpen: false }).tasks.some(isOpen)).toBe(false);
  });

  it('puts kept tasks first, does not duplicate them and fills the rest', () => {
    const keep = [closed[3]!, closed[0]!];
    const pack = buildPack(profile, [...closed, open('z1', 0.4)], 4, { now: NOW, keep });
    const ids = pack.tasks.map((t) => t.id);
    expect(ids.slice(0, 2)).toEqual(['a4', 'a1']);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    expect(ids.at(-1)).toBe('z1');
  });

  it('keeps every unanswered task even when they are more than the pack size', () => {
    const pack = buildPack(profile, [...closed, open('z1', 0.4)], 2, { now: NOW, keep: closed.slice(0, 3) });
    expect(pack.tasks.map((t) => t.id)).toEqual(['a1', 'a2', 'a3']);
  });

  it('does not add a second open task when a kept one is open', () => {
    const pack = buildPack(profile, [...closed, open('z1', 0.4), open('z2', 0.5)], 4, { now: NOW, keep: [open('z1', 0.4)] });
    expect(pack.tasks.filter(isOpen).map((t) => t.id)).toEqual(['z1']);
  });
});

describe('randomness and the AI choice of a pack', () => {
  const mk = (id: string, skill: string, difficulty: number): Task => ({
    ...validTasks.mcq_text,
    id,
    skillIds: [skill],
    difficulty,
  });
  const open = (id: string, difficulty: number): Task => ({ ...validTasks.zhumbak, id, skillIds: ['A'], difficulty });
  const closed = [mk('a1', 'A', 0.38), mk('a2', 'A', 0.4), mk('a3', 'A', 0.45), mk('a4', 'A', 0.9), mk('b1', 'B', 0.4), mk('b2', 'B', 0.42)];
  const profile = createProfile('s', ['A', 'B'], NOW);
  const seq = (...values: number[]) => {
    let i = 0;
    return () => values[i++ % values.length]!;
  };

  it('picks among near-equal tasks at random, never far ones', () => {
    const seen = new Set<string>();
    for (const r of [0, 0.34, 0.67, 0.99]) {
      const [first] = selectNextTasks(profile, closed.filter((t) => t.skillIds[0] === 'A'), 1, { now: NOW, random: () => r });
      seen.add(first!.id);
    }
    expect(seen).toEqual(new Set(['a1', 'a2', 'a3']));
    expect(selectNextTasks(profile, closed, 1, { now: NOW })[0]!.id).toBe('a2'); // deterministic without random
  });

  it('mixes formats among near-equal tasks instead of taking only tests', () => {
    const who: Task = { ...validTasks.who_said_what, id: 'who-a', skillIds: ['A'], difficulty: 0.42 };
    const fe: Task = { ...validTasks.find_error, id: 'fe-a', skillIds: ['A'], difficulty: 0.44 };
    const far: Task = { ...validTasks.find_error, id: 'fe-far', skillIds: ['A'], difficulty: 0.9 };
    const pool = [mk('a1', 'A', 0.4), mk('a2', 'A', 0.41), who, fe, far];
    const picked = selectNextTasks(profile, pool, 3, { now: NOW });
    expect(new Set(picked.map((t) => t.format))).toEqual(new Set(['mcq_text', 'who_said_what', 'find_error']));
    expect(picked.map((t) => t.id)).not.toContain('fe-far');
  });

  it('offers fresh candidates per skill plus open tasks, never kept or answered ones', () => {
    const pool = [...closed, open('z1', 0.4), open('z2', 0.9)];
    const c = packCandidates(profile, pool, { now: NOW, exclude: new Set(['a2']), keep: [closed[0]!], perSkill: 2, openCount: 1 });
    const ids = c.map((t) => t.id).sort();
    expect(ids).toEqual(['a3', 'a4', 'b1', 'b2', 'z1']);
    const shuffled = packCandidates(profile, pool, { now: NOW, random: seq(0.1, 0.9, 0.5) }).map((t) => t.id);
    expect(new Set(shuffled)).toEqual(new Set(packCandidates(profile, pool, { now: NOW }).map((t) => t.id)));
  });

  const pool = [...closed, open('z1', 0.4), open('z2', 0.5)];
  const keep = [closed[0]!];
  const fallback = buildPack(profile, pool, 4, { now: NOW, id: 'p', keep });
  const candidates = packCandidates(profile, pool, { now: NOW, keep });
  const ids = (r: { tasks: Task[] }) => r.tasks.map((t) => t.id);

  it('keeps kept tasks first and uses valid AI ids in the AI order', () => {
    const r = mergePackChoice({ fallback, keep, candidates, chosenIds: ['b2', 'z2', 'a3'], n: 4 });
    expect(ids(r)).toEqual(['a1', 'b2', 'z2', 'a3']);
    expect(r.accepted).toEqual(['b2', 'z2', 'a3']);
    expect(r.rejected).toEqual([]);
  });

  it('drops ids that are not candidates, repeats, kept tasks and a second open task', () => {
    const r = mergePackChoice({ fallback, keep, candidates, chosenIds: ['nope', 'a1', 'b1', 'b1', 'z1', 'z2'], n: 4 });
    expect(r.rejected).toEqual(['nope', 'a1', 'b1', 'z2']);
    expect(ids(r).slice(0, 3)).toEqual(['a1', 'b1', 'z1']); // AI order kept, the fill goes after
    expect(ids(r)).toHaveLength(4);
    expect(r.tasks.filter((t) => t.format === 'zhumbak')).toHaveLength(1);
    expect(new Set(ids(r)).size).toBe(4);
  });

  it('fills from the code pack when the AI picks too few, and adds an open task if none', () => {
    const r = mergePackChoice({ fallback, keep, candidates, chosenIds: ['b2'], n: 4 });
    expect(ids(r)).toHaveLength(4);
    expect(ids(r).slice(0, 2)).toEqual(['a1', 'b2']);
    expect(r.tasks.at(-1)!.format).toBe('zhumbak');
  });

  it('falls back to the code pack entirely on an empty or useless choice', () => {
    expect(ids(mergePackChoice({ fallback, keep, candidates, chosenIds: [], n: 4 }))).toEqual(ids(fallback));
    expect(ids(mergePackChoice({ fallback, keep, candidates, chosenIds: ['x', 'y'], n: 4 }))).toEqual(ids(fallback));
  });

  it('cuts the AI list at the free slots', () => {
    const r = mergePackChoice({ fallback, keep, candidates, chosenIds: ['b1', 'b2', 'a3', 'a4', 'z1'], n: 3 });
    expect(ids(r)).toHaveLength(3);
    expect(r.tasks.filter((t) => t.format === 'zhumbak')).toHaveLength(1);
  });
});
