import { describe, expect, it } from 'vitest';
import { AGAIN, EASY, FSRS, GOOD, HARD, fsrsInitial, fsrsInterval, fsrsReview, nextDifficulty, retrievability, type FsrsState, type Rating } from '../src/fsrs';

describe('FSRS', () => {
  it('starts at full recall and forgets with time; R(S) is the desired 90 %', () => {
    expect(retrievability(0, 5)).toBe(1);
    expect(retrievability(3, 5)).toBeGreaterThan(retrievability(10, 5));
    expect(retrievability(5, 5)).toBeCloseTo(0.9, 6);
    expect(fsrsInterval(10)).toBe(10);
  });

  it('grows the interval with Good reviews made on time', () => {
    let s: FsrsState = fsrsInitial(GOOD);
    const intervals = [fsrsInterval(s.stability)];
    for (let i = 0; i < 4; i++) {
      s = fsrsReview(s, intervals.at(-1)!, GOOD);
      intervals.push(fsrsInterval(s.stability));
    }
    for (let i = 1; i < intervals.length; i++) expect(intervals[i]!).toBeGreaterThan(intervals[i - 1]!);
  });

  it('drops the stability after Again and brings the topic back the next day', () => {
    const s = fsrsReview(fsrsInitial(GOOD), 4, GOOD);
    const lapsed = fsrsReview(s, 10, AGAIN);
    expect(lapsed.stability).toBeLessThan(s.stability);
    expect(fsrsInterval(fsrsReview(fsrsInitial(AGAIN), 1, AGAIN).stability)).toBe(1);
  });

  it('gives Easy a longer interval than Good, and Good than Hard', () => {
    const s = fsrsInitial(GOOD);
    const after = (r: Rating) => fsrsInterval(fsrsReview(s, 4, r).stability);
    expect(after(EASY)).toBeGreaterThan(after(GOOD));
    expect(after(GOOD)).toBeGreaterThan(after(HARD));
    expect(fsrsInterval(fsrsInitial(EASY).stability)).toBeGreaterThan(fsrsInterval(fsrsInitial(GOOD).stability));
  });

  it('keeps the difficulty within 1..10 whatever comes', () => {
    let d = fsrsInitial(AGAIN).difficulty;
    for (let i = 0; i < 50; i++) d = nextDifficulty(d, AGAIN);
    expect(d).toBeLessThanOrEqual(FSRS.MAX_D);
    for (let i = 0; i < 50; i++) d = nextDifficulty(d, EASY);
    expect(d).toBeGreaterThanOrEqual(FSRS.MIN_D);
  });

  it('caps the interval at a year', () => {
    expect(fsrsInterval(10_000)).toBe(FSRS.MAX_INTERVAL_DAYS);
  });
});
