import { describe, expect, it } from 'vitest';
import { caseIsNew, caseOfDay, tipIndex } from '../src/logic/caseOfDay';
import type { ZhItem } from '../src/logic/library';

const item = (id: string, type: ZhItem['type'], status: ZhItem['status']) =>
  ({ task: { id } as ZhItem['task'], type, status, level: 1, score: null, href: { pathname: '/case', params: { id } } }) as ZhItem;

describe('the case of the day', () => {
  it('is the first new investigation, then one waiting for the AI', () => {
    expect(caseOfDay([item('r1', 'riddle', 'new'), item('c1', 'case', 'done'), item('c2', 'case', 'new'), item('c3', 'case', 'new')])?.task.id).toBe('c2');
    expect(caseOfDay([item('c1', 'case', 'pending'), item('c2', 'case', 'done')])?.task.id).toBe('c1');
    expect(caseOfDay([item('c1', 'case', 'done'), item('h1', 'hunt', 'new')])).toBeUndefined();
  });

  it('is «new» until opened today', () => {
    const c = item('c2', 'case', 'new');
    expect(caseIsNew(c, null, 20419)).toBe(true);
    expect(caseIsNew(c, { day: 20419, id: 'c2' }, 20419)).toBe(false);
    expect(caseIsNew(c, { day: 20418, id: 'c2' }, 20419)).toBe(true);
    expect(caseIsNew(item('c1', 'case', 'pending'), null, 20419)).toBe(false);
    expect(caseIsNew(undefined, null, 20419)).toBe(false);
  });
});

describe('the tip of the day', () => {
  it('stays the same all day and moves on the next one', () => {
    expect(tipIndex(20419, 10)).toBe(tipIndex(20419, 10));
    expect(tipIndex(20420, 10)).toBe((tipIndex(20419, 10) + 1) % 10);
    const seen = new Set(Array.from({ length: 10 }, (_, i) => tipIndex(20430 + i, 10)));
    expect(seen.size).toBe(10);
  });
});
