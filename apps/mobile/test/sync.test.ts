import { describe, expect, it } from 'vitest';
import { SyncRequest } from '@orleu/core';
import { createApp } from '../../../server/src/app';
import { loadContent } from '../../../server/src/content';
import { MockAiClient } from '../../../server/src/ai/client';
import { MemoryStorage } from '../../../server/src/storage';
import { replyWithScore } from '../../../server/test/grade-reply';
import { syncNow } from '../src/api/sync';
import { SKILLS } from '../src/content/bundled';
import { answerFor, registerStudent, remainingTasks, submitAnswer } from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';

const content = loadContent();
const T0 = new Date('2026-11-25T08:00:00.000Z');

/** A fetch that goes straight into the real Hono app, no sockets. */
function serverFetch() {
  const app = createApp({
    storage: new MemoryStorage(),
    pool: content.tasks,
    skills: content.skills,
    fixedPacks: content.fixedPacks,
    now: () => new Date('2026-11-25T12:00:00.000Z'),
  });
  let calls = 0;
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls++;
    return app.request(String(url).replace('http://test', ''), init);
  }) as typeof fetch;
  return { fetchFn, calls: () => calls };
}

async function studentWithDiagnostic() {
  const store = new AppStore(new MemoryKeyValueStore());
  const user = await registerStudent(store, { name: 'Ерлан', grade: 7, lang: 'ru' }, SKILLS, T0);
  const pack = (await store.loadPack())!;
  for (const [i, task] of remainingTasks(pack, await store.readLog()).entries()) {
    const id = 'options' in task ? task.options[0]!.id : '';
    await submitAnswer(store, pack, task, answerFor(task, { kind: 'option', id })!, new Date(T0.getTime() + (i + 1) * 60_000));
  }
  return { store, user, pack };
}

describe('syncNow', () => {
  it('sends the log, applies profile, pack and marks entries synced', async () => {
    const { store, pack } = await studentWithDiagnostic();
    const local = (await store.loadProfile())!;
    const server = serverFetch();

    const out = await syncNow(store, { baseUrl: 'http://test', fetch: server.fetchFn });
    expect(out.status).toBe('ok');
    if (out.status !== 'ok') return;
    expect(out.sent).toBe(pack.tasks.length);
    expect(out.profile.version).toBe(1);
    expect(out.profile.skills.map((s) => s.mastery)).toEqual(local.skills.map((s) => s.mastery));
    expect(out.pack.id).not.toBe(pack.id);

    expect(await store.loadProfile()).toEqual(out.profile);
    expect((await store.loadPack())?.id).toBe(out.pack.id);
    const synced = await store.loadSyncedIds();
    for (const e of await store.readLog()) expect(synced.has(e.id)).toBe(true);
  });

  it('keeps an answer given while the sync was in flight: in the profile and out of the queue', async () => {
    const { store } = await studentWithDiagnostic();
    const server = serverFetch();
    expect((await syncNow(store, { baseUrl: 'http://test', fetch: server.fetchFn })).status).toBe('ok');
    const lesson = (await store.loadPack())!;
    const [first, second] = remainingTasks(lesson, await store.readLog()).filter((t) => 'options' in t);
    const optionOf = (t: typeof first) => (t && 'options' in t ? t.options[0]!.id : '');
    await submitAnswer(store, lesson, first!, answerFor(first!, { kind: 'option', id: optionOf(first) })!, new Date(T0.getTime() + 20 * 60_000));

    // The request leaves with one answer; the student answers the second task before the reply arrives.
    let lateProfile = null as Awaited<ReturnType<typeof store.loadProfile>>;
    const slowFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const res = await server.fetchFn(url, init);
      await submitAnswer(store, lesson, second!, answerFor(second!, { kind: 'option', id: optionOf(second) })!, new Date(T0.getTime() + 21 * 60_000));
      lateProfile = await store.loadProfile();
      return res;
    }) as typeof fetch;

    const out = await syncNow(store, { baseUrl: 'http://test', fetch: slowFetch });
    expect(out.status).toBe('ok');
    if (out.status !== 'ok') return;
    // The server did not see the late answer, so it kept that task in the new pack...
    expect(out.pack.tasks.map((t) => t.id)).toContain(second!.id);
    // ...but the device does not offer it again,
    const log = await store.readLog();
    const synced = await store.loadSyncedIds();
    expect(remainingTasks(out.pack, log, synced).map((t) => t.id)).not.toContain(second!.id);
    // and the profile on screen still includes it (the server's stored one does not yet).
    const shown = (await store.loadProfile())!;
    expect(shown).toEqual(out.profile);
    const res = await server.fetchFn('http://test/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: shown.studentId, profileVersion: shown.version, log: [] }),
    });
    const stored = ((await res.json()) as { profile: typeof shown }).profile;
    expect(shown.version).toBe(stored.version);
    const skill = second!.skillIds[0]!;
    const masteryOf = (p: typeof shown) => p.skills.find((x) => x.skillId === skill)!.mastery;
    expect(masteryOf(shown)).not.toBe(masteryOf(stored));
    expect(lateProfile).not.toBeNull();

    // The next sync sends it and the server catches up.
    const again = await syncNow(store, { baseUrl: 'http://test', fetch: server.fetchFn });
    expect(again.status === 'ok' && again.pack.tasks.map((t) => t.id)).not.toContain(second!.id);
  });

  it('is safe to repeat: the second sync changes nothing', async () => {
    const { store } = await studentWithDiagnostic();
    const server = serverFetch();
    const first = await syncNow(store, { baseUrl: 'http://test', fetch: server.fetchFn });
    const second = await syncNow(store, { baseUrl: 'http://test', fetch: server.fetchFn });
    expect(first.status).toBe('ok');
    expect(second).toEqual({ ...first, sent: 0 });
    expect(server.calls()).toBe(2);
  });

  it('stays offline quietly when there is no network', async () => {
    const { store } = await studentWithDiagnostic();
    const before = { profile: await store.loadProfile(), pack: await store.loadPack() };
    const noNetwork = (async () => {
      throw new TypeError('Network request failed');
    }) as typeof fetch;

    expect(await syncNow(store, { baseUrl: 'http://test', fetch: noNetwork })).toEqual({ status: 'offline' });
    expect(await store.loadProfile()).toEqual(before.profile);
    expect(await store.loadPack()).toEqual(before.pack);
    expect((await store.loadSyncedIds()).size).toBe(0);
  });

  it('treats a hanging server as offline after the timeout', async () => {
    const { store } = await studentWithDiagnostic();
    const hang = ((_u: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as typeof fetch;
    expect(await syncNow(store, { baseUrl: 'http://test', fetch: hang, timeoutMs: 20 })).toEqual({ status: 'offline' });
  });

  it('applies nothing on a bad server answer', async () => {
    const { store } = await studentWithDiagnostic();
    const before = await store.loadProfile();
    const bad = (async () => new Response(JSON.stringify({ profile: { hacked: true } }), { status: 200 })) as typeof fetch;
    const http500 = (async () => new Response('oops', { status: 500 })) as typeof fetch;
    expect(await syncNow(store, { baseUrl: 'http://test', fetch: bad })).toEqual({ status: 'error', reason: 'invalid_response' });
    expect(await syncNow(store, { baseUrl: 'http://test', fetch: http500 })).toEqual({ status: 'error', reason: 'http' });
    expect(await store.loadProfile()).toEqual(before);
  });

  it('needs a registered student', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    expect(await syncNow(store, { baseUrl: 'http://test', fetch: serverFetch().fetchFn })).toEqual({
      status: 'error',
      reason: 'no_user',
    });
  });
});

describe('syncNow sends only what is needed', () => {
  /** The real server plus a record of every request; `drop` loses the next replies after the server has handled them. */
  function recording(ai?: MockAiClient) {
    let storage = new MemoryStorage();
    let app = make();
    function make() {
      return createApp({
        storage,
        pool: content.tasks,
        skills: content.skills,
        fixedPacks: content.fixedPacks,
        now: () => new Date('2026-11-25T12:00:00.000Z'),
        ...(ai ? { ai: { client: ai, choosePack: false } } : {}),
      });
    }
    const requests: SyncRequest[] = [];
    const ctl = { drop: 0, failFrom: Infinity };
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      if (requests.length >= ctl.failFrom) throw new TypeError('Network request failed');
      requests.push(SyncRequest.parse(JSON.parse(String(init?.body))));
      const res = await app.request(String(url).replace('http://test', ''), init);
      if (ctl.drop-- > 0) throw new TypeError('connection lost');
      return res;
    }) as typeof fetch;
    const wipe = () => {
      storage = new MemoryStorage();
      app = make();
    };
    return { opts: { baseUrl: 'http://test', fetch: fetchFn }, requests, ctl, wipe, stored: (id: string) => storage.getProfile(id) };
  }

  async function answerNext(store: AppStore, minutes: number) {
    const pack = (await store.loadPack())!;
    const task = remainingTasks(pack, await store.readLog(), await store.loadSyncedIds()).find((t) => 'options' in t)!;
    const id = 'options' in task ? task.options[0]!.id : '';
    return submitAnswer(store, pack, task, answerFor(task, { kind: 'option', id })!, new Date(T0.getTime() + minutes * 60_000));
  }

  it('sends each answer once; the profile on the device equals the one on the server every time', async () => {
    const { store, user } = await studentWithDiagnostic();
    const server = recording();
    await syncNow(store, server.opts);
    for (let i = 0; i < 4; i++) {
      await answerNext(store, 20 + i);
      expect((await syncNow(store, server.opts)).status).toBe('ok');
      // Earlier answers must not be applied on top of the server profile again.
      expect(await store.loadProfile()).toEqual(await server.stored(user.studentId));
    }
    expect(server.requests.map((r) => r.log.length)).toEqual([8, 1, 1, 1, 1]);
  });

  it('a lost reply loses nothing: the answers are sent again and counted once', async () => {
    const { store, user } = await studentWithDiagnostic();
    const server = recording();
    server.ctl.drop = 1;
    expect((await syncNow(store, server.opts)).status).toBe('offline');
    expect((await store.loadSyncedIds()).size).toBe(0);
    expect((await syncNow(store, server.opts)).status).toBe('ok');
    expect((await server.stored(user.studentId))!.version).toBe(1);
    expect(await store.loadProfile()).toEqual(await server.stored(user.studentId));
  });

  it('a grade whose reply was lost arrives with the next sync', async () => {
    const { store } = await studentWithDiagnostic();
    const ai = new MockAiClient([new Error('busy'), new Error('busy'), replyWithScore(8)]);
    const server = recording(ai);
    await syncNow(store, server.opts);
    const pack = (await store.loadPack())!;
    const open = pack.tasks.find((t) => t.format === 'zhumbak')!;
    const { outcome } = await submitAnswer(store, pack, open, answerFor(open, { kind: 'text', text: 'Слова не сходятся.' })!, new Date(T0.getTime() + 60 * 60_000));

    await syncNow(store, server.opts); // sent, the AI failed
    expect((await store.loadReviews()).find((r) => r.entryId === outcome.entry.id)?.status).toBe('pending');
    server.ctl.drop = 1;
    await syncNow(store, server.opts); // graded on the server, the reply is lost
    await syncNow(store, server.opts);
    expect((await store.loadReviews()).find((r) => r.entryId === outcome.entry.id)?.grade?.score).toBe(8);
    // Graded: not sent any more.
    await syncNow(store, server.opts);
    expect(server.requests.at(-1)!.log).toEqual([]);
    expect(ai.calls).toHaveLength(3);
  });

  it('after a server reset the whole log goes once, and the diagnostic survives', async () => {
    const { store, user } = await studentWithDiagnostic();
    const server = recording();
    await syncNow(store, server.opts);
    await answerNext(store, 20);
    await syncNow(store, server.opts);
    expect((await store.loadProfile())!.version).toBe(2);
    server.wipe();
    const before = server.requests.length;
    await answerNext(store, 30);
    const out = await syncNow(store, server.opts);
    expect(out.status).toBe('ok');
    expect(server.requests.slice(before).map((r) => r.log.length)).toEqual([1, 10]);
    // Issued packs are gone with the server; the diagnostic is known to it, so its answers count.
    expect((await server.stored(user.studentId))!.skills.every((s) => s.uncertainty < 1)).toBe(true);
    // Not again on the next sync.
    const after = server.requests.length;
    await syncNow(store, server.opts);
    expect(server.requests.slice(after).map((r) => r.log.length)).toEqual([0]);
  });

  it('more answers than one request may carry: all get through, also after an interruption', async () => {
    const { store, user } = await studentWithDiagnostic();
    const log = await store.readLog();
    const base = log[0]!;
    for (let i = 0; i < 1_100; i++) {
      await store.appendLog({ ...base, id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, packId: 'old-pack' });
    }
    const server = recording();
    server.ctl.failFrom = 2;
    expect((await syncNow(store, server.opts)).status).toBe('offline');
    const firstPart = (await store.loadSyncedIds()).size;
    expect(firstPart).toBeGreaterThan(0);
    expect(await store.loadProfile()).not.toBeNull();
    server.ctl.failFrom = Infinity;
    const out = await syncNow(store, server.opts);
    expect(out.status === 'ok' && out.sent).toBe(1_108 - firstPart);
    expect((await store.loadSyncedIds()).size).toBe(1_108);
    expect(await store.loadProfile()).toEqual(await server.stored(user.studentId));
  });

  it('a reply that stalls after its headers is a timeout, not a hang', async () => {
    const { store } = await studentWithDiagnostic();
    const stall = (async (_u: unknown, init?: RequestInit) =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode('{"profile":'));
            init?.signal?.addEventListener('abort', () => c.error(new Error('aborted')));
          },
        }),
      )) as typeof fetch;
    expect(await syncNow(store, { baseUrl: 'http://test', fetch: stall, timeoutMs: 20 })).toEqual({ status: 'offline' });
  });
});
