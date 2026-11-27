import { describe, expect, it } from 'vitest';
import { workedExample } from '@orleu/core';
import { BUNDLED_TASKS } from '../src/content/bundled';

describe('worked examples have a phrase to mark', () => {
  it('every evidence is a phrase of its own text', () => {
    const withEvidence = BUNDLED_TASKS.filter((t) => t.evidence !== undefined);
    expect(withEvidence.length).toBeGreaterThanOrEqual(28);
    for (const t of withEvidence) expect(t.body, t.id).toContain(t.evidence);
  });

  it('every task a new student can get as an example has evidence', () => {
    // A student with no answers: each bundled task alone, as in a lesson or a review.
    const examples = new Set(BUNDLED_TASKS.flatMap((t) => workedExample(t, BUNDLED_TASKS, [], new Set([t.id])) ?? []));
    expect(examples.size).toBeGreaterThan(0);
    for (const ex of examples) expect(ex.evidence, ex.id).toBeTruthy();
  });
});
