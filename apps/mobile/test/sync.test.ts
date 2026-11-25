import { describe, expect, it } from 'vitest';
import { createApp } from '../../../server/src/app';
import { loadContent } from '../../../server/src/content';
import { MemoryStorage } from '../../../server/src/storage';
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
    expect(second).toEqual(first);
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
