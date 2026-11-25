import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { MockAiClient } from '../src/ai/client';
import { loadContent } from '../src/content';
import { RateLimiter, limitClient } from '../src/limit';
import { MemoryStorage } from '../src/storage';

describe('RateLimiter', () => {
  it('allows a burst up to the limit, then refills evenly, per key', () => {
    let now = 0;
    const limiter = new RateLimiter(3, () => now);
    expect([1, 2, 3, 4].map(() => limiter.allow('a'))).toEqual([true, true, true, false]);
    expect(limiter.allow('b')).toBe(true);
    now = 19_000;
    expect(limiter.allow('a')).toBe(false);
    now = 40_000;
    expect([limiter.allow('a'), limiter.allow('a')]).toEqual([true, false]);
    now = 10 * 60_000;
    expect([1, 2, 3, 4].map(() => limiter.allow('a'))).toEqual([true, true, true, false]);
  });

  it('refusals do not push the refill further away', () => {
    let now = 0;
    const limiter = new RateLimiter(1, () => now);
    limiter.allow('a');
    for (now = 1_000; now < 60_000; now += 1_000) limiter.allow('a');
    expect(limiter.allow('a')).toBe(true);
  });

  it('does not grow without bound', () => {
    const limiter = new RateLimiter(1, () => 0, 100);
    for (let i = 0; i < 1_000; i++) limiter.allow(`k${i}`);
    expect((limiter as unknown as { buckets: Map<string, unknown> }).buckets.size).toBe(100);
  });
});

describe('limits in the server', () => {
  const content = loadContent();
  const post = (app: ReturnType<typeof createApp>, studentId: string) =>
    app.request('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ studentId, profileVersion: 0, log: [] }) });

  it('refuses too many syncs of one student with 429, others are not affected', async () => {
    const app = createApp(
      { storage: new MemoryStorage(), pool: content.tasks, skills: content.skills, fixedPacks: content.fixedPacks },
      { syncLimiter: new RateLimiter(2, () => 0) },
    );
    expect([(await post(app, 's1')).status, (await post(app, 's1')).status, (await post(app, 's1')).status]).toEqual([200, 200, 429]);
    expect((await post(app, 's1')).headers.get('Retry-After')).toBe('30');
    expect((await post(app, 's2')).status).toBe(200);
  });

  it('over the AI limit the sync still works: the pack is chosen by code', async () => {
    const mock = new MockAiClient([JSON.stringify({ taskIds: [], rationale: 'ок' })]);
    const app = createApp({
      storage: new MemoryStorage(),
      pool: content.tasks,
      skills: content.skills,
      fixedPacks: content.fixedPacks,
      ai: { client: limitClient(mock, new RateLimiter(1, () => 0)) },
    });
    await post(app, 's1');
    const res = await post(app, 's2');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { pack: { selectedBy: string } }).pack.selectedBy).toBe('code');
    expect(mock.calls).toHaveLength(1);
  });
});
