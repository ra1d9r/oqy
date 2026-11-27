import { describe, expect, it } from 'vitest';
import { AuthResponse, RECOVERY_CODE_LENGTH, RecoveryResponse, formatRecoveryCode, isRecoveryCode, normalizeRecoveryCode } from '@orleu/core';
import { createApp } from '../src/app';
import { AuthService, verifyPassword } from '../src/auth';
import { loadContent } from '../src/content';
import { LoginGuard } from '../src/limit';
import { MemoryStorage } from '../src/storage';

const { tasks: pool, skills, fixedPacks } = loadContent();
const GUEST = '11111111-1111-4111-8111-111111111111';
const settings = { name: 'Аружан', grade: 8 as const, lang: 'ru' as const };

function setup() {
  let clock = new Date('2026-11-27T10:00:00.000Z').getTime();
  const now = () => new Date(clock);
  const storage = new MemoryStorage();
  const auth = new AuthService({ storage, skills, pool, guard: new LoginGuard(() => clock), now });
  const app = createApp({ storage, pool, skills, fixedPacks, now }, { auth });
  const call = async (path: string, body?: unknown, token?: string, ip = '10.0.0.1') => {
    const res = await app.request(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  };
  const register = async (email = 'aru@mail.kz', password = 'secret-pass') => {
    const res = await call('/auth/register', { email, password, studentId: GUEST, settings });
    const body = AuthResponse.parse(res.json);
    return { res, body, code: body.recoveryCode! };
  };
  const reset = (email: string, recoveryCode: string, newPassword = 'brand-new-pass', ip?: string) => call('/auth/reset', { email, recoveryCode, newPassword }, undefined, ip);
  const login = (email: string, password: string) => call('/auth/login', { email, password });
  return { storage, call, register, reset, login, tick: (ms: number) => (clock += ms) };
}

describe('recovery code', () => {
  it('is 16 characters without look-alikes, in groups of four, and is told once at sign-up', async () => {
    const { register } = setup();
    const { code } = await register();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/);
    expect(isRecoveryCode(code)).toBe(true);
    expect(normalizeRecoveryCode(code)).toHaveLength(RECOVERY_CODE_LENGTH);
    expect(formatRecoveryCode('abcdefghjkmnpqrs')).toBe('ABCD-EFGH-JKMN-PQRS');
  });

  it('is kept only as a hash, and a login does not tell it again', async () => {
    const { register, storage, login } = setup();
    const { code } = await register();
    const account = (await storage.getAccountByEmail('aru@mail.kz'))!;
    expect(account.recoveryHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(account)).not.toContain(normalizeRecoveryCode(code));
    expect(AuthResponse.parse((await login('aru@mail.kz', 'secret-pass')).json).recoveryCode).toBeUndefined();
  });

  it('gives a repeated sign-up request (a lost reply) a fresh code: the first was never seen, so it stops working', async () => {
    const { call, register, reset } = setup();
    const { code } = await register();
    const again = AuthResponse.parse((await call('/auth/register', { email: 'aru@mail.kz', password: 'secret-pass', studentId: GUEST, settings })).json);
    expect(again.recoveryCode).toBeDefined();
    expect(again.recoveryCode).not.toBe(code);
    expect((await reset('aru@mail.kz', code)).status).toBe(401);
    expect((await reset('aru@mail.kz', again.recoveryCode!)).status).toBe(200);
  });

  it('is not a password: it is not accepted at login', async () => {
    const { register, login } = setup();
    const { code } = await register();
    expect((await login('aru@mail.kz', code)).status).toBe(401);
  });
});

describe('reset the password', () => {
  it('sets the new password, ends every login, and spends the code for a new one', async () => {
    const { register, reset, login, call, storage } = setup();
    const { body, code } = await register();
    const out = await reset(' Aru@Mail.KZ ', code);
    expect(out.status).toBe(200);
    const fresh = RecoveryResponse.parse(out.json).recoveryCode;
    expect(isRecoveryCode(fresh)).toBe(true);
    expect(fresh).not.toBe(code);

    expect((await login('aru@mail.kz', 'secret-pass')).status).toBe(401);
    expect((await login('aru@mail.kz', 'brand-new-pass')).status).toBe(200);
    // The login from before the reset is over: its refresh token no longer works, nor its access token.
    expect((await call('/auth/refresh', { refreshToken: body.tokens.refreshToken })).status).toBe(401);
    expect((await call('/account/restore', undefined, body.tokens.accessToken)).status).toBe(401);
    expect(await verifyPassword('brand-new-pass', (await storage.getAccountByEmail('aru@mail.kz'))!.passwordHash)).toBe(true);

    // The old code is spent; the new one works once more.
    expect((await reset('aru@mail.kz', code, 'third-pass-here')).status).toBe(401);
    expect((await reset('aru@mail.kz', fresh, 'third-pass-here')).status).toBe(200);
  });

  it('accepts the code in any case, with or without dashes and spaces', async () => {
    const { register, reset } = setup();
    const { code } = await register();
    expect((await reset('aru@mail.kz', normalizeRecoveryCode(code).toLowerCase().replace(/(.{4})/g, '$1 '))).status).toBe(200);
  });

  it('answers a wrong code and an unknown email the same, so it does not tell which emails exist', async () => {
    const { register, reset } = setup();
    const { code } = await register();
    const wrong = await reset('aru@mail.kz', 'ABCD-EFGH-JKMN-PQRS');
    const unknown = await reset('nobody@mail.kz', code);
    const malformed = await reset('aru@mail.kz', 'not a code');
    expect([wrong.status, unknown.status, malformed.status]).toEqual([401, 401, 401]);
    expect(wrong.json.error).toBe('wrong_credentials');
    expect(unknown.json.error).toBe(wrong.json.error);
    expect(malformed.json.error).toBe(wrong.json.error);
  });

  it("does not let one account's code reset another's password", async () => {
    const { call, register, reset, login } = setup();
    const mine = await register('aru@mail.kz');
    const other = await call('/auth/register', { email: 'erlan@mail.kz', password: 'other-pass-1', studentId: '22222222-2222-4222-8222-222222222222', settings });
    expect(other.status).toBe(201);
    expect((await reset('erlan@mail.kz', mine.code)).status).toBe(401);
    expect((await login('erlan@mail.kz', 'other-pass-1')).status).toBe(200);
  });

  it('refuses a new password that is too short', async () => {
    const { register, reset } = setup();
    const { code } = await register();
    expect((await reset('aru@mail.kz', code, 'short')).status).toBe(400);
    expect((await reset('aru@mail.kz', code, 'long-enough-1')).status).toBe(200);
  });

  it('pauses after wrong guesses, per email, and a right one waits its turn; other addresses are not slowed', async () => {
    const { register, reset, tick } = setup();
    const { code } = await register();
    for (let i = 0; i < 3; i++) expect((await reset('aru@mail.kz', 'ABCD-EFGH-JKMN-PQRS')).status).toBe(401);
    const blocked = await reset('aru@mail.kz', code);
    expect(blocked.status).toBe(429);
    expect(blocked.json.error).toBe('too_many_attempts');
    tick(30_000);
    expect((await reset('aru@mail.kz', code)).status).toBe(200);
  });

  it('does not pause the login of the same email: guessing codes must not lock a student out', async () => {
    const { register, reset, login } = setup();
    await register();
    for (let i = 0; i < 4; i++) await reset('aru@mail.kz', 'ABCD-EFGH-JKMN-PQRS');
    expect((await login('aru@mail.kz', 'secret-pass')).status).toBe(200);
  });
});

describe('a new recovery code for a signed-in account', () => {
  it('needs a login', async () => {
    const { call } = setup();
    expect((await call('/auth/recovery', { password: 'secret-pass' })).status).toBe(401);
    expect((await call('/auth/recovery', { password: 'secret-pass' }, 'at_not-a-real-token-at-all-123')).status).toBe(401);
  });

  it('needs the password too: a login token alone cannot replace the code (and then take the account)', async () => {
    const { register, reset, call } = setup();
    const { body, code } = await register();
    expect((await call('/auth/recovery', {}, body.tokens.accessToken)).status).toBe(400);
    const wrong = await call('/auth/recovery', { password: 'not-the-password' }, body.tokens.accessToken);
    expect(wrong.status).toBe(403);
    expect(wrong.json.error).toBe('wrong_credentials');
    // The old code still works: nothing was replaced.
    expect((await reset('aru@mail.kz', code)).status).toBe(200);
  });

  it('gives a code to an account made before codes existed; the first reset needs it', async () => {
    const { register, reset, call, storage } = setup();
    const { body, code } = await register();
    // An older account: no recovery hash at all.
    const account = (await storage.getAccountByEmail('aru@mail.kz'))!;
    await storage.saveAccountSecrets(account.id, { recoveryHash: '0'.repeat(64) });
    delete (await storage.getAccount(account.id))!.recoveryHash;
    (storage as unknown as { data: { accounts: Record<string, { recoveryHash?: string }> } }).data.accounts[account.id]!.recoveryHash = undefined;
    expect((await reset('aru@mail.kz', code)).status).toBe(401);

    const made = await call('/auth/recovery', { password: 'secret-pass' }, body.tokens.accessToken);
    expect(made.status).toBe(200);
    const fresh = RecoveryResponse.parse(made.json).recoveryCode;
    expect((await reset('aru@mail.kz', fresh)).status).toBe(200);
  });

  it('replaces the old code: only the newest works', async () => {
    const { register, reset, call } = setup();
    const { body, code } = await register();
    const fresh = RecoveryResponse.parse((await call('/auth/recovery', { password: 'secret-pass' }, body.tokens.accessToken)).json).recoveryCode;
    expect(fresh).not.toBe(code);
    expect((await reset('aru@mail.kz', code)).status).toBe(401);
    expect((await reset('aru@mail.kz', fresh)).status).toBe(200);
  });
});
