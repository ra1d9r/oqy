import { describe, expect, it } from 'vitest';
import { newRecoveryCode, resetPassword, signUp } from '../src/logic/account';
import { SKILLS } from '../src/content/bundled';
import { registerStudent } from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';

const CODE = 'ABCD-EFGH-JKMN-PQRS';
const NEW_CODE = 'WXYZ-2345-6789-ABCD';

const authBody = (studentId: string, recoveryCode?: string) => ({
  account: { email: 'aru@mail.kz', studentId, settings: { name: 'Ерлан', grade: 7, lang: 'ru' }, createdAt: '2026-11-01T00:00:00.000Z' },
  tokens: {
    accessToken: 'at_' + 'a'.repeat(40),
    accessExpiresAt: '2099-01-01T00:00:00.000Z',
    refreshToken: 'rt_' + 'r'.repeat(40),
    refreshExpiresAt: '2099-01-01T00:00:00.000Z',
  },
  ...(recoveryCode ? { recoveryCode } : {}),
});

type Reply = { status: number; body?: unknown } | 'down';
/** A fake server by path; records what it was asked. */
function server(routes: Record<string, Reply>) {
  const calls: { path: string; method: string; auth: string | null; body: unknown }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ path, method: String(init.method), auth: new Headers(init.headers).get('authorization'), body: init.body ? JSON.parse(String(init.body)) : undefined });
    const reply = routes[path];
    if (!reply || reply === 'down') throw new TypeError('network down');
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status });
  }) as unknown as typeof fetch;
  return { fetchFn, calls, opts: { baseUrl: 'http://test', fetch: fetchFn } };
}

async function guest() {
  const store = new AppStore(new MemoryKeyValueStore());
  const user = await registerStudent(store, { name: 'Ерлан', grade: 7, lang: 'ru' }, SKILLS);
  return { store, user };
}

describe('sign-up gives the recovery code once', () => {
  it('returns the code the server told, and keeps the login', async () => {
    const { store, user } = await guest();
    const s = server({ '/auth/register': { status: 201, body: authBody(user.studentId, CODE) } });
    const out = await signUp(store, { email: 'aru@mail.kz', password: 'secret-pass', name: 'Ерлан' }, s.opts);
    expect(out).toEqual({ status: 'ok', merged: 0, recoveryCode: CODE });
    expect((await store.loadAccount())?.email).toBe('aru@mail.kz');
  });

  it('has no code to show when the server did not give one (a repeated request)', async () => {
    const { store, user } = await guest();
    const s = server({ '/auth/register': { status: 200, body: authBody(user.studentId) } });
    expect(await signUp(store, { email: 'aru@mail.kz', password: 'secret-pass', name: null }, s.opts)).toEqual({ status: 'ok', merged: 0 });
  });
});

describe('reset the password', () => {
  const email = 'aru@mail.kz';
  const input = { email, recoveryCode: CODE, newPassword: 'brand-new-pass' };

  it('resets, then logs this device in with the new password, and returns the new code', async () => {
    const { store, user } = await guest();
    const s = server({
      '/auth/reset': { status: 200, body: { recoveryCode: NEW_CODE } },
      '/auth/login': { status: 200, body: authBody(user.studentId) },
      '/account/restore': { status: 200, body: { log: [], reviews: [] } },
    });
    const out = await resetPassword(store, input, s.opts);
    expect(out).toEqual({ status: 'ok', merged: 0, recoveryCode: NEW_CODE, loggedIn: true });
    expect(s.calls.map((c) => c.path)).toEqual(['/auth/reset', '/auth/login', '/account/restore']);
    expect(s.calls[0]!.body).toEqual({ email, recoveryCode: CODE, newPassword: 'brand-new-pass' });
    expect(s.calls[1]!.body).toMatchObject({ email, password: 'brand-new-pass' });
    expect((await store.loadAccount())?.email).toBe(email);
  });

  it('shows the new code even when the login after it fails: the old one is already spent', async () => {
    const { store } = await guest();
    const s = server({ '/auth/reset': { status: 200, body: { recoveryCode: NEW_CODE } }, '/auth/login': 'down' });
    expect(await resetPassword(store, input, s.opts)).toEqual({ status: 'ok', merged: 0, recoveryCode: NEW_CODE, loggedIn: false });
    expect(await store.loadAccount()).toBeNull();
  });

  it('tells a wrong code from a bad request and a pause, and does not log in', async () => {
    const { store } = await guest();
    const wrong = server({ '/auth/reset': { status: 401, body: { error: 'wrong_credentials' } } });
    expect(await resetPassword(store, input, wrong.opts)).toEqual({ status: 'error', error: 'wrong_credentials' });
    expect(wrong.calls.map((c) => c.path)).toEqual(['/auth/reset']);

    const bad = server({ '/auth/reset': { status: 400, body: { error: 'invalid_request' } } });
    expect(await resetPassword(store, input, bad.opts)).toEqual({ status: 'error', error: 'invalid_request' });

    const paused = server({ '/auth/reset': { status: 429, body: { error: 'too_many_attempts', retryAfterSec: 12 } } });
    expect(await resetPassword(store, input, paused.opts)).toEqual({ status: 'error', error: 'too_many_attempts', retryAfterSec: 12 });
  });

  it('is offline without a network, and a reply of another shape is an error', async () => {
    const { store } = await guest();
    expect(await resetPassword(store, input, server({ '/auth/reset': 'down' }).opts)).toEqual({ status: 'offline' });
    expect((await resetPassword(store, input, server({ '/auth/reset': { status: 200, body: { nope: 1 } } }).opts)).status).toBe('error');
  });
});

describe('a new recovery code for a signed-in account', () => {
  it('is asked with the account\'s token and comes back as text', async () => {
    const { store } = await guest();
    await store.saveAccount({ email: 'aru@mail.kz', tokens: authBody('x').tokens, expired: false });
    const s = server({ '/auth/recovery': { status: 200, body: { recoveryCode: NEW_CODE } } });
    expect(await newRecoveryCode(store, 'secret-pass', s.opts)).toEqual({ status: 'ok', recoveryCode: NEW_CODE });
    expect(s.calls[0]!.auth).toBe('Bearer ' + authBody('x').tokens.accessToken);
    // The password goes with it: a token alone does not replace the code.
    expect(s.calls[0]!.body).toEqual({ password: 'secret-pass' });
  });

  it('says so when it fails or there is no network', async () => {
    const { store } = await guest();
    await store.saveAccount({ email: 'aru@mail.kz', tokens: authBody('x').tokens, expired: false });
    expect(await newRecoveryCode(store, 'p', server({ '/auth/recovery': 'down' }).opts)).toEqual({ status: 'offline' });
    expect(await newRecoveryCode(store, 'p', server({ '/auth/recovery': { status: 500 } }).opts)).toEqual({ status: 'error' });
    expect(await newRecoveryCode(store, 'p', server({ '/auth/recovery': { status: 200, body: { recoveryCode: 5 } } }).opts)).toEqual({ status: 'error' });
    expect(await newRecoveryCode(store, 'p', server({ '/auth/recovery': { status: 403, body: { error: 'wrong_credentials' } } }).opts)).toEqual({ status: 'wrong' });
  });
});
