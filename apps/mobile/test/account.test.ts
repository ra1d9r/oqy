import { describe, expect, it } from 'vitest';
import { AVATAR_IMAGE_MAX } from '@orleu/core';
import { createApp } from '../../../server/src/app';
import { AuthService, ACCESS_TTL_MS } from '../../../server/src/auth';
import { loadContent } from '../../../server/src/content';
import { LoginGuard } from '../../../server/src/limit';
import { MemoryStorage } from '../../../server/src/storage';
import { syncNow } from '../src/api/sync';
import { refreshTokens } from '../src/api/http';
import { SKILLS } from '../src/content/bundled';
import { pushSettings, signIn, signOut, signUp } from '../src/logic/account';
import { joinClass } from '../src/api/classroom';
import { registerStudent, remainingTasks, submitAnswer, unsyncedCount } from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { KvCourseFileStore } from '../src/storage/courseFile';
import { MemoryKeyValueStore } from '../src/storage/kv';
import { anyAnswer } from './answers';

const content = loadContent();
const T0 = new Date('2026-11-25T08:00:00.000Z');

/** One server for every device of the test; its clock can move. */
function server() {
  let clock = new Date('2026-11-25T12:00:00.000Z').getTime();
  const now = () => new Date(clock);
  const storage = new MemoryStorage();
  const deps = { storage, pool: content.tasks, skills: content.skills, fixedPacks: content.fixedPacks, routes: content.routes, now };
  const app = createApp(deps, { auth: new AuthService({ storage, skills: content.skills, pool: content.tasks, guard: new LoginGuard(() => clock), now }) });
  let online = true;
  const paths: string[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch');
    const path = String(url).replace('http://test', '');
    paths.push(path);
    return app.request(path, init);
  }) as typeof fetch;
  return { storage, opts: { baseUrl: 'http://test', fetch: fetchFn, now }, paths, setOnline: (v: boolean) => (online = v), tick: (ms: number) => (clock += ms) };
}

async function device(answers: number, s: ReturnType<typeof server>) {
  const store = new AppStore(new MemoryKeyValueStore());
  await registerStudent(store, { name: 'Ерлан', grade: 7, lang: 'ru' }, SKILLS, T0);
  const pack = (await store.loadPack())!;
  for (const [i, task] of remainingTasks(pack, await store.readLog()).slice(0, answers).entries()) {
    await submitAnswer(store, pack, task, anyAnswer(task), new Date(T0.getTime() + (i + 1) * 60_000));
  }
  return { store, files: new KvCourseFileStore(new MemoryKeyValueStore()), sync: () => syncNow(store, s.opts) };
}

const unsent = async (store: AppStore) => unsyncedCount(await store.readLog(), await store.loadSyncedIds());

describe('accounts on the device', () => {
  it('a guest creates an account: progress and the unsent queue stay, and go with the token', async () => {
    const s = server();
    const a = await device(3, s);
    await a.sync();
    const next = remainingTasks((await a.store.loadPack())!, await a.store.readLog())[0]!;
    await submitAnswer(a.store, (await a.store.loadPack())!, next, anyAnswer(next), new Date(T0.getTime() + 3_600_000));
    expect(await unsent(a.store)).toBe(1);
    const before = await a.store.readLog();

    const out = await signUp(a.store, { email: 'erlan@mail.kz', password: 'secret-pass', name: 'Ерлан' }, s.opts);
    expect(out.status).toBe('ok');
    expect(await a.store.readLog()).toEqual(before);
    expect((await a.store.loadAccount())?.email).toBe('erlan@mail.kz');

    expect((await a.sync()).status).toBe('ok');
    expect(await unsent(a.store)).toBe(0);
    expect(await s.storage.getLog((await a.store.loadUser())!.studentId)).toHaveLength(4);
  });

  it('logs in on a second device: the progress comes, nothing is sent twice', async () => {
    const s = server();
    const a = await device(4, s);
    await signUp(a.store, { email: 'erlan@mail.kz', password: 'secret-pass', name: 'Ерлан' }, s.opts);
    await a.sync();

    const b = { store: new AppStore(new MemoryKeyValueStore()) };
    const out = await signIn(b.store, { email: 'Erlan@mail.kz', password: 'secret-pass' }, s.opts);
    expect(out).toEqual({ status: 'ok', merged: 0 });
    const user = (await b.store.loadUser())!;
    expect(user).toMatchObject({ studentId: (await a.store.loadUser())!.studentId, name: 'Ерлан', grade: 7, diagnostic: 'done' });
    expect((await b.store.readLog()).map((e) => e.id).sort()).toEqual((await a.store.readLog()).map((e) => e.id).sort());
    expect(await unsent(b.store)).toBe(0);
    expect((await syncNow(b.store, s.opts)).status).toBe('ok');
    expect(await s.storage.getLog(user.studentId)).toHaveLength(4);
  });

  it('a guest with answers logs in: they join the account, unsent ones go with the next sync', async () => {
    const s = server();
    const a = await device(2, s);
    await signUp(a.store, { email: 'erlan@mail.kz', password: 'secret-pass', name: 'Ерлан' }, s.opts);
    await a.sync();
    const g = await device(5, s);
    // Five answers reached the server as the guest's, one more is still on the phone only.
    await g.sync();
    const extra = remainingTasks((await g.store.loadPack())!, await g.store.readLog())[0]!;
    await submitAnswer(g.store, (await g.store.loadPack())!, extra, anyAnswer(extra), new Date(T0.getTime() + 7_200_000));
    expect(await unsent(g.store)).toBe(1);

    const out = await signIn(g.store, { email: 'erlan@mail.kz', password: 'secret-pass' }, s.opts);
    expect(out.status).toBe('ok');
    const accountId = (await a.store.loadUser())!.studentId;
    expect((await g.store.loadUser())!.studentId).toBe(accountId);
    // The diagnostic's first two tasks were answered on both phones: they count once.
    expect(out.status === 'ok' && out.merged).toBe(3);
    expect(await unsent(g.store)).toBe(1);
    expect((await syncNow(g.store, s.opts)).status).toBe('ok');
    expect(await unsent(g.store)).toBe(0);
    expect(await s.storage.getLog(accountId)).toHaveLength(6);
  });

  it('renews an expired access token by itself; a refused renewal asks to log in again', async () => {
    const s = server();
    const a = await device(1, s);
    await signUp(a.store, { email: 'erlan@mail.kz', password: 'secret-pass', name: null }, s.opts);
    const first = (await a.store.loadAccount())!.tokens;
    s.tick(ACCESS_TTL_MS + 1);
    expect((await a.sync()).status).toBe('ok');
    const second = (await a.store.loadAccount())!.tokens;
    expect(second.refreshToken).not.toBe(first.refreshToken);

    // Two renewals at once spend the refresh token once.
    s.tick(ACCESS_TTL_MS + 1);
    const [x, y] = await Promise.all([refreshTokens(a.store, s.opts), refreshTokens(a.store, s.opts)]);
    expect([x, y]).toEqual(['ok', 'ok']);
    expect(s.paths.filter((p) => p === '/auth/refresh')).toHaveLength(2);

    // The login is revoked elsewhere (logout on the server): the device notices and asks to log in.
    const token = (await a.store.loadAccount())!.tokens.refreshToken;
    await (s.opts.fetch as typeof fetch)('http://test/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: token }) });
    s.tick(ACCESS_TTL_MS + 1);
    expect(await a.sync()).toEqual({ status: 'error', reason: 'auth' });
    expect((await a.store.loadAccount())?.expired).toBe(true);
    // Logging in again keeps the device's unsent answers.
    const extra = remainingTasks((await a.store.loadPack())!, await a.store.readLog())[0]!;
    await submitAnswer(a.store, (await a.store.loadPack())!, extra, anyAnswer(extra), new Date(T0.getTime() + 7_200_000));
    expect((await signIn(a.store, { email: 'erlan@mail.kz', password: 'secret-pass' }, s.opts)).status).toBe('ok');
    expect(await unsent(a.store)).toBe(1);
    expect((await a.sync()).status).toBe('ok');
  });

  it('logs out: nothing of the student stays on the device, and the token is revoked', async () => {
    const s = server();
    const a = await device(2, s);
    await signUp(a.store, { email: 'erlan@mail.kz', password: 'secret-pass', name: 'Ерлан' }, s.opts);
    await a.sync();
    const token = (await a.store.loadAccount())!.tokens.refreshToken;
    await signOut(a.store, a.files, s.opts);
    expect(await a.store.loadUser()).toBeNull();
    expect(await a.store.readLog()).toEqual([]);
    expect(await a.store.loadAccount()).toBeNull();
    const res = await (s.opts.fetch as typeof fetch)('http://test/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: token }) });
    expect(res.status).toBe(401);
    // Back in: everything is there.
    expect((await signIn(a.store, { email: 'erlan@mail.kz', password: 'secret-pass' }, s.opts)).status).toBe('ok');
    expect(await a.store.readLog()).toHaveLength(2);
  });

  it('a guest who logs out leaves the class; an account keeps its place for the next login', async () => {
    const s = server();
    const made = await s.storage.createClass({ id: 'c1', code: 'ABCDEF', name: '7А', keyHash: 'x'.repeat(64), createdAt: T0.toISOString(), members: [], assignments: [] });
    expect(made).toBe('ok');
    const guest = await device(1, s);
    expect((await joinClass(guest.store, 'ABCDEF', s.opts)).status).toBe('ok');
    await signOut(guest.store, guest.files, s.opts);
    expect((await s.storage.getClassByCode('ABCDEF'))!.members).toEqual([]);

    const owner = await device(1, s);
    await signUp(owner.store, { email: 'erlan@mail.kz', password: 'secret-pass', name: 'Ерлан' }, s.opts);
    expect((await joinClass(owner.store, 'ABCDEF', s.opts)).status).toBe('ok');
    await signOut(owner.store, owner.files, s.opts);
    expect((await s.storage.getClassByCode('ABCDEF'))!.members).toHaveLength(1);
  });

  it('explains the errors: taken email, wrong password, no network', async () => {
    const s = server();
    const a = await device(0, s);
    await signUp(a.store, { email: 'erlan@mail.kz', password: 'secret-pass', name: null }, s.opts);
    const b = await device(0, s);
    expect(await signUp(b.store, { email: 'erlan@mail.kz', password: 'other-pass', name: null }, s.opts)).toEqual({ status: 'error', error: 'email_taken' });
    expect(await signIn(b.store, { email: 'erlan@mail.kz', password: 'wrong-pass' }, s.opts)).toEqual({ status: 'error', error: 'wrong_credentials' });
    s.setOnline(false);
    expect(await signIn(b.store, { email: 'erlan@mail.kz', password: 'secret-pass' }, s.opts)).toEqual({ status: 'offline' });
    expect(await b.store.loadAccount()).toBeNull();
  });
});

describe('look and settings on the account (stage 8)', () => {
  it('a change on one device reaches the account and another device that logs in', async () => {
    const s = server();
    const a = await device(1, s);
    await signUp(a.store, { email: 'erlan@mail.kz', password: 'secret-pass', name: 'Ерлан' }, s.opts);
    const user = (await a.store.loadUser())!;
    await a.store.saveUser({ ...user, grade: 9, avatar: { color: '#3b7a57', pattern: 2 }, look: { flameColor: 'sun', flameShape: 'classic', tile: 'sky' }, dailyGoal: 6 });
    await a.store.setSettingsDirty(true);
    s.setOnline(false);
    expect(await pushSettings(a.store, s.opts)).toBe('later');
    expect(await a.store.loadSettingsDirty()).toBe(true);
    s.setOnline(true);
    expect(await pushSettings(a.store, s.opts)).toBe('sent');
    expect(await a.store.loadSettingsDirty()).toBe(false);
    expect(await pushSettings(a.store, s.opts)).toBe('none');

    const b = new AppStore(new MemoryKeyValueStore());
    await signIn(b, { email: 'erlan@mail.kz', password: 'secret-pass' }, s.opts);
    expect(await b.loadUser()).toMatchObject({ grade: 9, avatar: { color: '#3b7a57', pattern: 2 }, look: { flameColor: 'sun', tile: 'sky' }, dailyGoal: 6 });
  });

  it('a picture avatar and an own photo go to the account and come to another device', async () => {
    const s = server();
    const a = await device(0, s);
    await signUp(a.store, { email: 'aru@mail.kz', password: 'secret-pass', name: 'Ару' }, s.opts);
    // A photo as big as the device ever makes it (AVATAR_IMAGE_MAX characters).
    const photo = `data:image/jpeg;base64,${'A'.repeat(AVATAR_IMAGE_MAX - 'data:image/jpeg;base64,'.length)}`;
    const user = (await a.store.loadUser())!;
    await a.store.saveUser({ ...user, avatar: { color: '#be185d', pattern: 0, picture: 'leopard', image: photo } });
    await a.store.setSettingsDirty(true);
    expect(await pushSettings(a.store, s.opts)).toBe('sent');

    const b = new AppStore(new MemoryKeyValueStore());
    await signIn(b, { email: 'aru@mail.kz', password: 'secret-pass' }, s.opts);
    expect((await b.loadUser())?.avatar).toEqual({ color: '#be185d', pattern: 0, picture: 'leopard', image: photo });
  });

  it('a guest keeps the look on the device and sends nothing', async () => {
    const s = server();
    const g = await device(0, s);
    await g.store.setSettingsDirty(true);
    expect(await pushSettings(g.store, s.opts)).toBe('later');
    expect(s.paths.filter((p) => p === '/account/settings')).toHaveLength(0);
  });
});
