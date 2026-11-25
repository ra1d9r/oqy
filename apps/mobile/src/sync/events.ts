import type { Pack, Review } from '@orleu/core';

/** What a sync brought that is worth telling the student. */
export type SyncEvent = { kind: 'graded'; count: number; average: number } | { kind: 'newPack'; count: number };

export interface SyncedState {
  pack: Pack | null;
  reviews: readonly Review[];
}

export function syncEvents(before: SyncedState, after: SyncedState): SyncEvent[] {
  const events: SyncEvent[] = [];

  const known = new Set(before.reviews.filter((r) => r.status === 'checked').map((r) => r.entryId));
  const scores = after.reviews.flatMap((r) => (r.status === 'checked' && r.grade && !known.has(r.entryId) ? [r.grade.score] : []));
  if (scores.length > 0) {
    const average = Math.round((10 * scores.reduce((a, b) => a + b, 0)) / scores.length) / 10;
    events.push({ kind: 'graded', count: scores.length, average });
  }

  if (after.pack && after.pack.id !== before.pack?.id) {
    const had = new Set(before.pack?.tasks.map((t) => t.id));
    const count = after.pack.tasks.filter((t) => !had.has(t.id)).length;
    if (count > 0) events.push({ kind: 'newPack', count });
  }
  return events;
}
