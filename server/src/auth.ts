import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import {
  AuthResponse,
  CLASS_CODE_ALPHABET,
  EMAIL_PAUSE,
  IP_PAUSE,
  RECOVERY_CODE_LENGTH,
  RestoreResponse,
  formatRecoveryCode,
  isRecoveryCode,
  mergeAnswerLogs,
  normalizeRecoveryCode,
  replayProfile,
  type AccountInfo,
  type AccountSettings,
  type AuthError,
  type LoginRequest,
  type RefreshRequest,
  type RecoveryResponse,
  type RegisterRequest,
  type ResetPasswordRequest,
  type Skill,
  type Task,
} from '@orleu/core';
import { AI_MAX_SCORE } from './ai/grade';
import type { LoginGuard } from './limit';
import type { Account, AuthSession, Storage } from './storage';
import { withStudentLock } from './sync';

/** Short: a stolen access token is useful for minutes. */
export const ACCESS_TTL_MS = 15 * 60_000;
export const REFRESH_TTL_MS = 30 * 86_400_000;
/** A refresh repeated this soon (a lost reply, a retry) gets the same new tokens. */
export const REFRESH_GRACE_MS = 30_000;

// ---------------------------------------------------------------------------
// Passwords and tokens
// ---------------------------------------------------------------------------

const SCRYPT = { N: 16_384, r: 8, p: 1, keylen: 64 } as const;
const MAXMEM = 64 * 1024 * 1024;

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password.normalize('NFKC'), salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))));
}

/** `scrypt$N$r$p$salt$hash` with a random salt per password. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: MAXMEM });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const key = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: MAXMEM });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** An unknown email costs the same scrypt as a known one, so timing does not tell which emails exist. */
let dummyHash: Promise<string> | null = null;
const dummy = () => (dummyHash ??= hashPassword(randomBytes(16).toString('hex')));

/** A recovery code: 16 random characters (80 bits) written in groups of four. */
const newRecoveryCode = () => formatRecoveryCode(Array.from({ length: RECOVERY_CODE_LENGTH }, () => CLASS_CODE_ALPHABET[randomInt(CLASS_CODE_ALPHABET.length)]).join(''));
/** The code is long and random, so a plain SHA-256 of its normal form is enough to store. */
const recoveryHashOf = (code: string) => createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));

const newToken = (prefix: 'at' | 'rt') => `${prefix}_${randomBytes(32).toString('base64url')}`;
/** Tokens are 256 random bits, so a plain SHA-256 is enough to store them. */
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export function bearerToken(header: string | undefined): string | null {
  const m = /^Bearer\s+(\S{20,200})$/i.exec(header?.trim() ?? '');
  return m ? m[1]! : null;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export type AuthFailure = { ok: false; status: 400 | 401 | 403 | 409 | 429; error: AuthError; retryAfterSec?: number };
export type AuthResult<T> = { ok: true; status: 200 | 201; body: T } | AuthFailure;

const fail = (status: AuthFailure['status'], error: AuthError, retryAfterSec?: number): AuthFailure => ({
  ok: false,
  status,
  error,
  ...(retryAfterSec ? { retryAfterSec } : {}),
});
const ok = <T>(body: T, status: 200 | 201 = 200): AuthResult<T> => ({ ok: true, status, body });
const info = (a: Account): AccountInfo => ({ email: a.email, studentId: a.studentId, settings: a.settings, createdAt: a.createdAt });

export interface AuthDeps {
  storage: Storage;
  skills: readonly Skill[];
  pool: readonly Task[];
  guard: LoginGuard;
  now?: () => Date;
}

/**
 * Accounts and logins (stage 6).
 *
 * - An account is an email and an scrypt hash, bound to one student id. A
 *   guest registers with its own id, so its log and progress stay as they are.
 * - A login is a session: a short access token and a refresh token, both
 *   stored as hashes. Every refresh replaces the pair; a replaced refresh
 *   token used again revokes the whole chain. Logout revokes it too.
 * - Logins pause after failures, per email and per IP (LoginGuard).
 * - Logging in on a device with a guest's answers joins them to the account
 *   by the rules of /sync, and the profile is replayed over all answers.
 */
export class AuthService {
  private readonly taskById: Map<string, Task>;
  /** New tokens given for a refresh token just now, by its hash. In memory: a restart only loses the grace. */
  private readonly recent = new Map<string, { result: AuthResult<AuthResponse>; until: number }>();
  private readonly refreshing = new Map<string, Promise<AuthResult<AuthResponse>>>();

  constructor(private readonly deps: AuthDeps) {
    this.taskById = new Map(deps.pool.map((t) => [t.id, t]));
  }

  private now(): Date {
    return (this.deps.now ?? (() => new Date()))();
  }

  private async issue(account: Account, familyId: string = randomUUID()): Promise<AuthResponse> {
    const now = this.now();
    const accessToken = newToken('at');
    const refreshToken = newToken('rt');
    const accessExpiresAt = new Date(now.getTime() + ACCESS_TTL_MS).toISOString();
    const refreshExpiresAt = new Date(now.getTime() + REFRESH_TTL_MS).toISOString();
    const session: AuthSession = {
      id: randomUUID(),
      accountId: account.id,
      familyId,
      accessHash: tokenHash(accessToken),
      accessExpiresAt,
      refreshHash: tokenHash(refreshToken),
      refreshExpiresAt,
      createdAt: now.toISOString(),
    };
    await this.deps.storage.saveSession(session, now);
    return { account: info(account), tokens: { accessToken, accessExpiresAt, refreshToken, refreshExpiresAt } };
  }

  /** The same request again (a double tap, a lost reply) logs into the account it made. */
  private async sameRequest(account: Account | null, req: RegisterRequest): Promise<boolean> {
    return !!account && account.studentId === req.studentId && (await verifyPassword(req.password, account.passwordHash));
  }

  async register(req: RegisterRequest): Promise<AuthResult<AuthResponse>> {
    const { storage } = this.deps;
    const existing = await storage.getAccountByEmail(req.email);
    if (existing) return (await this.sameRequest(existing, req)) ? ok(await this.reissueWithCode(existing)) : fail(409, 'email_taken');
    if (await storage.getAccountByStudent(req.studentId)) return fail(409, 'student_taken');
    const recoveryCode = newRecoveryCode();
    const account: Account = {
      id: randomUUID(),
      email: req.email,
      passwordHash: await hashPassword(req.password),
      studentId: req.studentId,
      settings: req.settings,
      createdAt: this.now().toISOString(),
      recoveryHash: recoveryHashOf(recoveryCode),
    };
    const created = await storage.createAccount(account);
    // The code is in this answer and nowhere else: only its hash is kept.
    if (created === 'ok') return ok({ ...(await this.issue(account)), recoveryCode }, 201);
    // A parallel copy of this request was first.
    const winner = await storage.getAccountByEmail(req.email);
    return created === 'email_taken' && (await this.sameRequest(winner, req)) ? ok(await this.reissueWithCode(winner!)) : fail(409, created);
  }

  async login(req: LoginRequest, ip: string): Promise<AuthResult<AuthResponse>> {
    const emailKey = `email:${req.email}`;
    const ipKey = `ip:${ip}`;
    const { guard, storage } = this.deps;
    const started = guard.begin([
      [emailKey, EMAIL_PAUSE],
      [ipKey, IP_PAUSE],
    ]);
    if (!started.ok) return fail(429, 'too_many_attempts', Math.ceil(started.waitMs / 1000));
    const account = await storage.getAccountByEmail(req.email);
    const right = await verifyPassword(req.password, account?.passwordHash ?? (await dummy()));
    if (!account || !right) return fail(401, 'wrong_credentials', Math.ceil(guard.waitMs(emailKey, EMAIL_PAUSE) / 1000));
    guard.succeeded(emailKey, ipKey);
    const merged = req.guestStudentId && req.guestStudentId !== account.studentId ? await this.mergeGuest(req.guestStudentId, account) : 0;
    const body = await this.issue(account);
    return ok(merged > 0 ? { ...body, merged } : body);
  }

  /**
   * A repeated sign-up (the reply to the first was lost, same email and
   * password): the code of the first answer was never seen, so a new one
   * replaces it and comes back with the login.
   */
  private async reissueWithCode(account: Account) {
    const recoveryCode = newRecoveryCode();
    await this.deps.storage.saveAccountSecrets(account.id, { recoveryHash: recoveryHashOf(recoveryCode) });
    return { ...(await this.issue(account)), recoveryCode };
  }

  /**
   * A forgotten password: the email and the recovery code set a new password,
   * every login on every device ends, and a new recovery code replaces the
   * spent one. A wrong email and a wrong code look the same, and attempts
   * pause like logins do, per email and per address.
   */
  async resetPassword(req: ResetPasswordRequest, ip: string): Promise<AuthResult<RecoveryResponse>> {
    const emailKey = `reset-email:${req.email}`;
    const ipKey = `reset-ip:${ip}`;
    const { guard, storage } = this.deps;
    const started = guard.begin([
      [emailKey, EMAIL_PAUSE],
      [ipKey, IP_PAUSE],
    ]);
    if (!started.ok) return fail(429, 'too_many_attempts', Math.ceil(started.waitMs / 1000));
    const account = await storage.getAccountByEmail(req.email);
    const right = !!account?.recoveryHash && isRecoveryCode(req.recoveryCode) && sameHash(account.recoveryHash, recoveryHashOf(req.recoveryCode));
    if (!account || !right) return fail(401, 'wrong_credentials', Math.ceil(guard.waitMs(emailKey, EMAIL_PAUSE) / 1000));
    const recoveryCode = newRecoveryCode();
    await storage.saveAccountSecrets(account.id, { passwordHash: await hashPassword(req.newPassword), recoveryHash: recoveryHashOf(recoveryCode) });
    await storage.revokeAccountSessions(account.id, this.now());
    guard.succeeded(emailKey, ipKey);
    return ok({ recoveryCode });
  }

  /**
   * A signed-in account asks for a new recovery code (the first one, or after
   * losing it); the old one stops working. The password is checked like a
   * login (same pauses), so a stolen login token cannot take the account over.
   */
  async newRecovery(authorization: string | undefined, password: string, ip: string): Promise<AuthResult<RecoveryResponse>> {
    const who = await this.accountOf(authorization);
    if (!who.ok) return who;
    const { guard } = this.deps;
    const emailKey = `recovery-email:${who.account.email}`;
    const ipKey = `recovery-ip:${ip}`;
    const started = guard.begin([
      [emailKey, EMAIL_PAUSE],
      [ipKey, IP_PAUSE],
    ]);
    if (!started.ok) return fail(429, 'too_many_attempts', Math.ceil(started.waitMs / 1000));
    if (!(await verifyPassword(password, who.account.passwordHash))) return fail(403, 'wrong_credentials', Math.ceil(guard.waitMs(emailKey, EMAIL_PAUSE) / 1000));
    guard.succeeded(emailKey, ipKey);
    const recoveryCode = newRecoveryCode();
    await this.deps.storage.saveAccountSecrets(who.account.id, { recoveryHash: recoveryHashOf(recoveryCode) });
    return ok({ recoveryCode });
  }

  /** Joins a guest's stored answers to the account; returns how many joined. A student id of another account is never taken. */
  private async mergeGuest(guestId: string, account: Account): Promise<number> {
    const { storage, skills } = this.deps;
    if (await storage.getAccountByStudent(guestId)) return 0;
    return withStudentLock(guestId, () =>
      withStudentLock(account.studentId, async () => {
        const guestLog = await storage.getLog(guestId);
        if (guestLog.length === 0) return 0;
        const { keep, drop } = mergeAnswerLogs(await storage.getLog(account.studentId), guestLog);
        const versions = await Promise.all([storage.getProfile(account.studentId), storage.getProfile(guestId)]);
        const profile = replayProfile(account.studentId, skills.map((s) => s.id), keep, (id) => this.taskById.get(id), {
          aiMaxScore: AI_MAX_SCORE,
          version: Math.max(0, ...versions.map((p) => p?.version ?? 0)) + 1,
          now: this.now(),
        });
        await storage.mergeStudent({ from: guestId, to: account.studentId, dropEntryIds: drop.map((d) => d.entry.id), profile });
        return guestLog.length - drop.length;
      }),
    );
  }

  /** One refresh per token at a time; a repeat within the grace gets the same answer. */
  refresh(req: RefreshRequest): Promise<AuthResult<AuthResponse>> {
    const hash = tokenHash(req.refreshToken);
    const now = this.now().getTime();
    for (const [k, v] of this.recent) if (v.until <= now) this.recent.delete(k);
    const cached = this.recent.get(hash);
    if (cached) return Promise.resolve(cached.result);
    const running = this.refreshing.get(hash);
    if (running) return running;
    const run = this.rotate(hash).finally(() => this.refreshing.delete(hash));
    this.refreshing.set(hash, run);
    return run;
  }

  private async rotate(hash: string): Promise<AuthResult<AuthResponse>> {
    const { storage } = this.deps;
    const now = this.now();
    const session = await storage.findSessionByRefresh(hash);
    if (!session || session.revokedAt) return fail(401, 'token_invalid');
    if (session.rotatedAt) {
      // A replaced token came back after the grace: someone else has a copy. Nobody keeps the login.
      await storage.revokeFamily(session.familyId, now);
      return fail(401, 'token_invalid');
    }
    if (Date.parse(session.refreshExpiresAt) <= now.getTime()) return fail(401, 'token_expired');
    const account = await storage.getAccount(session.accountId);
    if (!account) return fail(401, 'token_invalid');
    await storage.saveSession({ ...session, rotatedAt: now.toISOString() }, now);
    const result = ok(await this.issue(account, session.familyId));
    this.recent.set(hash, { result, until: now.getTime() + REFRESH_GRACE_MS });
    return result;
  }

  /** Always succeeds: an unknown or revoked token is simply logged out already. */
  async logout(req: RefreshRequest): Promise<AuthResult<{ ok: true }>> {
    const session = await this.deps.storage.findSessionByRefresh(tokenHash(req.refreshToken));
    if (session && !session.revokedAt) await this.deps.storage.revokeFamily(session.familyId, this.now());
    return ok({ ok: true });
  }

  private async accountOf(authorization: string | undefined): Promise<{ ok: true; account: Account } | AuthFailure> {
    const token = bearerToken(authorization);
    if (!token) return fail(401, 'auth_required');
    const session = await this.deps.storage.findSessionByAccess(tokenHash(token));
    if (!session || session.revokedAt) return fail(401, 'token_invalid');
    if (Date.parse(session.accessExpiresAt) <= this.now().getTime()) return fail(401, 'token_expired');
    const account = await this.deps.storage.getAccount(session.accountId);
    return account ? { ok: true, account } : fail(401, 'token_invalid');
  }

  /** Anyone may act for a guest (its id is a random secret of the device); for an account, only its live access token. */
  async authorizeStudent(authorization: string | undefined, studentId: string): Promise<{ ok: true } | AuthFailure> {
    const owner = await this.deps.storage.getAccountByStudent(studentId);
    if (!owner) return { ok: true };
    const who = await this.accountOf(authorization);
    if (!who.ok) return who;
    return who.account.id === owner.id ? { ok: true } : fail(403, 'forbidden');
  }

  /** The device changed name, grade, language, avatar or flame: the account keeps the latest. */
  async updateSettings(authorization: string | undefined, settings: AccountSettings): Promise<AuthResult<AccountInfo>> {
    const who = await this.accountOf(authorization);
    if (!who.ok) return who;
    const saved = await this.deps.storage.saveAccountSettings(who.account.id, settings);
    return saved ? ok(info(saved)) : fail(401, 'token_invalid');
  }

  /** The account's whole log with the server's scores, for a device that logs in. */
  async restore(authorization: string | undefined): Promise<AuthResult<RestoreResponse>> {
    const who = await this.accountOf(authorization);
    if (!who.ok) return who;
    const entries = await this.deps.storage.getLog(who.account.studentId);
    return ok(
      RestoreResponse.parse({
        log: entries.map((p) => ({
          ...p.entry,
          localScore: p.kind === 'closed' ? p.score : null,
          status: p.kind === 'closed' ? 'checked' : (p.review?.status ?? 'pending'),
        })),
        reviews: entries.flatMap((p) => (p.review ? [p.review] : [])),
      }),
    );
  }
}

/** Checked against the contract so a bug here cannot hand out a malformed reply. */
export const authBody = (body: AuthResponse) => AuthResponse.parse(body);
