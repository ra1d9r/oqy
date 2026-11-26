import { describe, expect, it } from 'vitest';
import type { AiClient } from '../src/ai/client';
import { queueClient } from '../src/ai/queue';

/** A client whose calls finish only when the test says so. */
function gatedClient() {
  const started: string[] = [];
  const gates = new Map<string, () => void>();
  let maxRunning = 0;
  let running = 0;
  const client: AiClient = {
    complete: async (messages) => {
      const id = messages[0]!.content;
      started.push(id);
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise<void>((resolve) => gates.set(id, resolve));
      running -= 1;
      return `done ${id}`;
    },
  };
  return { client, started, finish: (id: string) => gates.get(id)?.(), maxRunning: () => maxRunning };
}

const call = (q: AiClient, id: string, signal = new AbortController().signal) => q.complete([{ role: 'user', content: id }], { signal });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('queueClient', () => {
  it('runs at most `concurrency` calls, the rest in order as slots free up', async () => {
    const g = gatedClient();
    const q = queueClient(g.client, 2);
    const results = ['a', 'b', 'c', 'd'].map((id) => call(q, id));
    await tick();
    expect(g.started).toEqual(['a', 'b']);
    expect([q.running, q.waiting]).toEqual([2, 2]);
    g.finish('b');
    await tick();
    await tick();
    expect(g.started).toEqual(['a', 'b', 'c']);
    for (const id of ['a', 'c', 'd']) {
      g.finish(id);
      await tick();
      await tick();
    }
    expect(await Promise.all(results)).toEqual(['done a', 'done b', 'done c', 'done d']);
    expect(g.maxRunning()).toBe(2);
    expect([q.running, q.waiting]).toEqual([0, 0]);
  });

  it('a call whose timeout fires while waiting leaves the queue and never reaches the AI', async () => {
    const g = gatedClient();
    const q = queueClient(g.client, 1);
    const first = call(q, 'first');
    const abort = new AbortController();
    const waiting = call(q, 'late', abort.signal);
    const third = call(q, 'third');
    await tick();
    abort.abort();
    await expect(waiting).rejects.toThrow('aborted');
    expect(q.waiting).toBe(1);
    g.finish('first');
    await tick();
    await tick();
    g.finish('third');
    expect(await first).toBe('done first');
    expect(await third).toBe('done third');
    expect(g.started).toEqual(['first', 'third']);
  });

  it('frees the slot when a call fails', async () => {
    let n = 0;
    const q = queueClient({ complete: async () => (++n === 1 ? Promise.reject(new Error('boom')) : 'ok') }, 1);
    await expect(call(q, 'x')).rejects.toThrow('boom');
    expect(await call(q, 'y')).toBe('ok');
    expect(() => queueClient({ complete: async () => '' }, 0)).toThrow();
  });
});
