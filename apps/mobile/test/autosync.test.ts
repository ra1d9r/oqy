import { describe, expect, it } from 'vitest';
import type { Pack, Review } from '@orleu/core';
import { loadContent } from '../../../server/src/content';
import type { SyncOutcome } from '../src/api/sync';
import { SKILLS } from '../src/content/bundled';
import { answerFor, pendingWork, registerStudent, submitAnswer } from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';
import { AutoSync, TIMING } from '../src/sync/autoSync';
import { probe, type Connection } from '../src/sync/connectivity';
import { syncEvents } from '../src/sync/events';

type Net = Exclude<Connection, 'unknown'>;

/** AutoSync on a fake clock with scripted network, work and sync results. */
function rig() {
  let time = 0;
  let timer: { fn: () => void; at: number } | null = null;
  const state = {
    net: 'online' as Net,
    work: 'none' as 'now' | 'later' | 'none',
    result: 'ok' as SyncOutcome['status'],
    syncs: [] as number[],
    probes: 0,
    seen: [] as Connection[],
    parallel: 0,
    maxParallel: 0,
    onSync: null as null | (() => void | Promise<void>),
  };
  const auto = new AutoSync({
    probe: async () => {
      state.probes++;
      return state.net;
    },
    work: async () => state.work,
    sync: async () => {
      state.parallel++;
      state.maxParallel = Math.max(state.maxParallel, state.parallel);
      state.syncs.push(time);
      await state.onSync?.();
      await Promise.resolve();
      state.parallel--;
      if (state.result === 'ok') state.work = 'none';
      return state.result;
    },
    onConnection: (c) => state.seen.push(c),
    now: () => time,
    setTimer: (fn, ms) => (timer = { fn, at: time + ms }),
    clearTimer: () => (timer = null),
  });
  const settle = () => new Promise<void>((r) => setTimeout(r, 0));
  /** Moves the clock, firing the timer whenever it is due. */
  const advance = async (ms: number) => {
    const end = time + ms;
    for (;;) {
      await settle();
      if (!timer || timer.at > end) break;
      const due: { fn: () => void; at: number } = timer;
      timer = null;
      time = Math.max(time, due.at);
      due.fn();
    }
    time = end;
    await settle();
  };
  return { auto, state, advance, settle, hasTimer: () => timer !== null };
}

describe('AutoSync', () => {
  it('syncs at the start when there is something to send, and not when there is nothing', async () => {
    const a = rig();
    a.state.work = 'now';
    await a.auto.start();
    expect(a.state.syncs).toEqual([0]);
    expect(a.state.seen).toEqual(['online']);

    const b = rig();
    await b.auto.start();
    await b.advance(10 * TIMING.online);
    expect(b.state.syncs).toEqual([]);
    expect(b.state.probes).toBeGreaterThan(5);
  });

  it('syncs by itself when the network comes back, without any button', async () => {
    const r = rig();
    r.state.net = 'offline';
    r.state.work = 'now';
    await r.auto.start();
    await r.advance(5 * TIMING.offline);
    expect(r.state.syncs).toEqual([]);
    r.state.net = 'online';
    await r.advance(TIMING.offline);
    expect(r.state.syncs).toHaveLength(1);
    expect(r.state.seen).toEqual(['offline', 'online']);
  });

  it('a sleeping server is "slow", not "offline", and is asked again soon', async () => {
    const r = rig();
    r.state.net = 'slow';
    r.state.work = 'now';
    await r.auto.start();
    expect(r.state.seen).toEqual(['slow']);
    r.state.net = 'online';
    await r.advance(TIMING.slow);
    expect(r.state.syncs).toHaveLength(1);
  });

  it('reacts to a network event at once', async () => {
    const r = rig();
    r.state.net = 'offline';
    r.state.work = 'now';
    await r.auto.start();
    r.state.net = 'online';
    await r.auto.networkChanged();
    expect(r.state.syncs).toHaveLength(1);
  });

  it('never runs two syncs at once and sends an answer given in flight right after', async () => {
    const r = rig();
    r.state.work = 'now';
    r.state.onSync = async () => {
      if (r.state.syncs.length > 1) return;
      void r.auto.poke();
      void r.auto.poke();
      // The fake sync clears the work when it ends; the in-flight answer brings it back.
      void Promise.resolve().then(() => new Promise((res) => setTimeout(res, 0))).then(() => (r.state.work = 'now'));
    };
    const slowWork = r.auto as unknown as { deps: { work: () => Promise<string> } };
    const work = slowWork.deps.work;
    slowWork.deps.work = async () => {
      await new Promise((res) => setTimeout(res, 2));
      return work();
    };
    await r.auto.start();
    expect(r.state.syncs).toHaveLength(2);
    expect(r.state.maxParallel).toBe(1);
  });

  it('waits longer after each failure and starts over after a success', async () => {
    const r = rig();
    r.state.work = 'now';
    r.state.result = 'error';
    await r.auto.start();
    await r.advance(TIMING.backoff.slice(0, 3).reduce((a, b) => a + b, 0) + TIMING.backoff[3] * 2);
    const gaps = r.state.syncs.slice(1).map((t, i) => t - r.state.syncs[i]!);
    expect(gaps.slice(0, 3)).toEqual([...TIMING.backoff.slice(0, 3)]);
    expect(gaps[3]).toBeGreaterThanOrEqual(TIMING.backoff[3]);

    r.state.result = 'ok';
    await r.advance(TIMING.backoff[3] + TIMING.online);
    r.state.result = 'error';
    r.state.work = 'now';
    const from = r.state.syncs.length;
    await r.advance(TIMING.online + TIMING.backoff[0]);
    expect(r.state.syncs[from + 1]! - r.state.syncs[from]!).toBe(TIMING.backoff[0]);
  });

  it('an answer does not hammer a failing server', async () => {
    const r = rig();
    r.state.work = 'now';
    r.state.result = 'error';
    await r.auto.start();
    for (let i = 0; i < 5; i++) await r.auto.poke();
    expect(r.state.syncs).toHaveLength(1);
  });

  it('a sync that fails with no reply is checked with the probe: busy server or no network', async () => {
    const busy = rig();
    busy.state.work = 'now';
    busy.state.result = 'offline';
    await busy.auto.start();
    expect(busy.auto.connection).toBe('online');
    await busy.advance(TIMING.backoff[0] - 1_000);
    expect(busy.state.syncs).toHaveLength(1);

    const gone = rig();
    gone.state.work = 'now';
    gone.state.result = 'offline';
    gone.state.onSync = () => void (gone.state.net = 'offline');
    await gone.auto.start();
    expect(gone.auto.connection).toBe('offline');
  });

  it('forgets earlier failures when the network comes back, by itself or by a system event', async () => {
    const polled = rig();
    polled.state.work = 'now';
    polled.state.result = 'offline';
    polled.state.onSync = () => void (polled.state.net = 'offline');
    await polled.auto.start();
    for (let i = 0; i < 3; i++) {
      polled.state.net = 'online';
      await polled.advance(TIMING.offline);
    }
    // Each return of the network tries at once: the pause has not grown.
    expect(polled.state.syncs).toHaveLength(4);

    const event = rig();
    event.state.work = 'now';
    event.state.result = 'error';
    await event.auto.start();
    await event.auto.networkChanged();
    expect(event.state.syncs).toHaveLength(2);
  });

  it('going to the background during a sync leaves no timer and starts nothing more', async () => {
    const r = rig();
    r.state.work = 'now';
    r.state.onSync = () => {
      void r.auto.poke();
      r.auto.stop();
      void r.auto.poke();
    };
    await r.auto.start();
    await r.settle();
    expect(r.hasTimer()).toBe(false);
    expect(r.state.syncs).toHaveLength(1);
    // Back again while the old sync is still running: one cycle follows it.
    r.state.work = 'now';
    r.state.onSync = () => {
      if (r.state.syncs.length > 2) return;
      r.auto.stop();
      void r.auto.start();
    };
    await r.auto.start();
    expect(r.state.maxParallel).toBe(1);
    expect(r.hasTimer()).toBe(true);
  });

  it('asks for missing grades rarely', async () => {
    const r = rig();
    r.state.work = 'later';
    r.state.onSync = () => undefined;
    await r.auto.start();
    expect(r.state.syncs).toHaveLength(1);
    r.state.work = 'later';
    await r.advance(TIMING.later - TIMING.online);
    expect(r.state.syncs).toHaveLength(1);
    await r.advance(2 * TIMING.online);
    expect(r.state.syncs).toHaveLength(2);
  });

  it('does not sync while paused, and catches up when resumed', async () => {
    const r = rig();
    r.auto.pause(true);
    r.state.work = 'now';
    await r.auto.start();
    await r.advance(5 * TIMING.online);
    expect(r.state.syncs).toEqual([]);
    r.auto.pause(false);
    await r.settle();
    expect(r.state.syncs).toHaveLength(1);
  });

  it('does nothing in the background and resumes in the foreground', async () => {
    const r = rig();
    await r.auto.start();
    r.auto.stop();
    r.state.work = 'now';
    expect(r.hasTimer()).toBe(false);
    await r.auto.poke();
    await r.advance(5 * TIMING.online);
    expect(r.state.syncs).toEqual([]);
    await r.auto.start();
    expect(r.state.syncs).toHaveLength(1);
  });

  it('does not probe before every answer of a lesson', async () => {
    const r = rig();
    await r.auto.start();
    for (let i = 0; i < 3; i++) {
      r.state.work = 'now';
      await r.auto.poke();
    }
    expect(r.state.syncs).toHaveLength(3);
    expect(r.state.probes).toBe(1);
  });

  it('does not flood the network when the app is switched back and forth or answers come without a connection', async () => {
    const online = rig();
    for (let i = 0; i < 10; i++) {
      await online.auto.start();
      online.auto.stop();
      await online.advance(1_000);
    }
    expect(online.state.probes).toBe(1);

    const offline = rig();
    offline.state.net = 'offline';
    await offline.auto.start();
    for (let i = 0; i < 10; i++) {
      await offline.auto.poke();
      await offline.advance(1_000);
    }
    expect(offline.state.probes).toBe(2);
  });

  it('survives an unexpected error', async () => {
    const r = rig();
    r.state.work = 'now';
    r.state.onSync = () => {
      throw new Error('storage is full');
    };
    await r.auto.start();
    expect(r.hasTimer()).toBe(true);
    r.state.onSync = null;
    await r.advance(TIMING.backoff[0]);
    expect(r.state.syncs).toHaveLength(2);
  });
});

describe('probe', () => {
  const ask = (reply: () => Promise<Response>, systemOnline: boolean | undefined = true) =>
    probe({ baseUrl: 'http://test/', fetch: reply as unknown as typeof fetch, timeoutMs: 20, systemOnline: () => systemOnline });
  const json = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

  it('is online only when our server says so', async () => {
    expect(await ask(json({ ok: true }))).toBe('online');
    expect(await ask(json({ ok: true }), undefined)).toBe('online');
    // A network with a login page answers everything with its own HTML.
    expect(await ask(async () => new Response('<html>login</html>'))).toBe('offline');
    expect(await ask(json({ portal: 1 }))).toBe('offline');
  });

  it('tells no network from a hanging or starting server', async () => {
    expect(
      await ask(async () => {
        throw new TypeError('Failed to fetch');
      }),
    ).toBe('offline');
    expect(await ask(json({ ok: true }), false)).toBe('offline');
    expect(await ask(json({}, 502))).toBe('slow');
    const hang = ((_u: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as typeof fetch;
    expect(await probe({ baseUrl: 'http://test', fetch: hang, timeoutMs: 20, systemOnline: () => true })).toBe('slow');
  });
});

describe('syncEvents', () => {
  const { tasks } = loadContent();
  const pack = (id: string, ids: number[]): Pack => ({ id, studentId: 's', createdAt: '2026-11-25T08:00:00.000Z', profileVersion: 1, tasks: ids.map((i) => tasks[i]!) });
  const review = (entryId: string, score: number | null): Review => ({
    entryId,
    taskId: 't',
    status: score === null ? 'pending' : 'checked',
    grade: score === null ? null : { score, errorType: 'none', feedback: 'ок' },
  });

  it('counts only newly graded answers and averages them', () => {
    const before = { pack: pack('p', [0]), reviews: [review('a', 2), review('b', null)] };
    const after = { pack: pack('p', [0]), reviews: [review('a', 2), review('b', 7), review('c', 8), review('d', null)] };
    expect(syncEvents(before, after)).toEqual([{ kind: 'graded', count: 2, average: 7.5 }]);
    expect(syncEvents(after, after)).toEqual([]);
  });

  it('counts only tasks that were not on the device', () => {
    expect(syncEvents({ pack: pack('p', [0, 1]), reviews: [] }, { pack: pack('q', [1, 2, 3]), reviews: [] })).toEqual([{ kind: 'newPack', count: 2 }]);
    expect(syncEvents({ pack: null, reviews: [] }, { pack: pack('q', [1]), reviews: [] })).toEqual([{ kind: 'newPack', count: 1 }]);
    // Only the rest of the old pack under a new id is not news.
    expect(syncEvents({ pack: pack('p', [0, 1]), reviews: [] }, { pack: pack('q', [1]), reviews: [] })).toEqual([]);
  });
});

describe('pendingWork', () => {
  async function registered() {
    const store = new AppStore(new MemoryKeyValueStore());
    await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS);
    return store;
  }

  it('leaves a new student alone until the diagnostic is started or skipped', async () => {
    expect(await pendingWork(new AppStore(new MemoryKeyValueStore()))).toBe('none');
    const store = await registered();
    expect(await pendingWork(store)).toBe('none');
    await store.saveUser({ ...(await store.loadUser())!, diagnostic: 'skipped' });
    expect(await pendingWork(store)).toBe('none');
  });

  it('asks to send unsent answers now and missing grades later', async () => {
    const store = await registered();
    const pack = (await store.loadPack())!;
    const zhumbak = loadContent().tasks.find((t) => t.format === 'zhumbak')!;
    const withOpen: Pack = { ...pack, tasks: [...pack.tasks, zhumbak] };
    const { outcome } = await submitAnswer(store, withOpen, zhumbak, answerFor(zhumbak, { kind: 'text', text: 'Это Арман.' })!);
    expect(await pendingWork(store)).toBe('now');
    await store.markSynced([outcome.entry.id]);
    expect(await pendingWork(store)).toBe('later');
    await store.saveReviews([{ entryId: outcome.entry.id, taskId: zhumbak.id, status: 'checked', grade: { score: 9, errorType: 'none', feedback: 'ок' } }]);
    expect(await pendingWork(store)).toBe('none');
  });

  it('logs the real mode of an answer', async () => {
    const store = await registered();
    const pack = (await store.loadPack())!;
    const [a, b] = pack.tasks;
    const pick = (t: typeof a) => answerFor(t!, { kind: 'option', id: t && 'options' in t ? t.options[0]!.id : '' })!;
    expect((await submitAnswer(store, pack, a!, pick(a), new Date(), 'online')).outcome.entry.mode).toBe('online');
    expect((await submitAnswer(store, pack, b!, pick(b))).outcome.entry.mode).toBe('offline');
  });
});
