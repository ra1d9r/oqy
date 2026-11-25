import { describe, expect, it } from 'vitest';
import {
  MODEL,
  SM2,
  applyAnswerToProfile,
  buildPack,
  checkClosedAnswer,
  createProfile,
  expectedSuccess,
  qualityFromScore,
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

  it('maps scores to quality', () => {
    expect(qualityFromScore(0)).toBe(2);
    expect(qualityFromScore(1)).toBe(5);
    expect(qualityFromScore(0.5)).toBe(4);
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
