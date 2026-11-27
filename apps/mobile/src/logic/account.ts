import { AuthResponse, RecoveryResponse, RestoreResponse, type AccountSettings, type AuthError } from '@orleu/core';
import { callApi, parseJson, studentCall, type ApiOptions, type ApiReply } from '../api/http';
import type { AppStore, StudentUser } from '../storage/appStore';
import type { CourseFileStore } from '../storage/courseFile';

export type AccountOutcome =
  /** `recoveryCode`: a new one the person must be shown (after sign-up or a reset). `loggedIn: false`: the password changed but this device is not in yet. */
  | { status: 'ok'; merged: number; recoveryCode?: string; loggedIn?: boolean }
  /** Accounts need the network; learning does not. */
  | { status: 'offline' }
  | { status: 'error'; error: AuthError | 'other'; retryAfterSec?: number };

function failed(reply: Extract<ApiReply, { kind: 'reply' }>): AccountOutcome {
  const body = parseJson(reply.text) as { error?: string; retryAfterSec?: number } | null;
  const known: readonly string[] = ['invalid_request', 'email_taken', 'student_taken', 'wrong_credentials', 'too_many_attempts'];
  const error = (body?.error && known.includes(body.error) ? body.error : 'other') as AuthError | 'other';
  const retryAfterSec = body?.retryAfterSec ?? reply.retryAfterSec;
  return { status: 'error', error, ...(retryAfterSec ? { retryAfterSec } : {}) };
}

/**
 * The guest on this device becomes an account with the same student id:
 * the log, the progress and the queue stay exactly as they are.
 */
export async function signUp(store: AppStore, input: { email: string; password: string; name: string | null }, opts: ApiOptions = {}): Promise<AccountOutcome> {
  const user = await store.loadUser();
  if (!user) return { status: 'error', error: 'other' };
  const reply = await callApi(
    '/auth/register',
    { method: 'POST', body: { email: input.email, password: input.password, studentId: user.studentId, settings: settingsOf({ ...user, name: input.name }) } },
    opts,
  );
  if (reply.kind === 'offline') return { status: 'offline' };
  const parsed = AuthResponse.safeParse(parseJson(reply.text));
  if (reply.status >= 300 || !parsed.success) return failed(reply);
  if (parsed.data.account.studentId !== user.studentId) return { status: 'error', error: 'other' };
  await store.saveUser({ ...user, name: input.name });
  await store.saveAccount({ email: parsed.data.account.email, tokens: parsed.data.tokens, expired: false });
  return { status: 'ok', merged: 0, ...(parsed.data.recoveryCode ? { recoveryCode: parsed.data.recoveryCode } : {}) };
}

/**
 * Logs this device into an account. A guest with answers brings them along:
 * the server joins what it has of the guest, and answers it has not seen
 * yet stay here, unsent, and go with the next sync. The account's log comes
 * from the server; profile, pack and plan come with the sync that follows.
 */
export async function signIn(store: AppStore, input: { email: string; password: string }, opts: ApiOptions = {}): Promise<AccountOutcome> {
  const local = await store.loadUser();
  const localAccount = await store.loadAccount();
  const log = await store.readLog();
  const synced = await store.loadSyncedIds();
  const guest = local && !localAccount && log.length > 0 ? local.studentId : undefined;

  const reply = await callApi('/auth/login', { method: 'POST', body: { email: input.email, password: input.password, ...(guest ? { guestStudentId: guest } : {}) } }, opts);
  if (reply.kind === 'offline') return { status: 'offline' };
  const auth = AuthResponse.safeParse(parseJson(reply.text));
  if (reply.status !== 200 || !auth.success) return failed(reply);
  const { account, tokens } = auth.data;

  const restored = await callApi('/account/restore', { method: 'GET', token: tokens.accessToken }, opts);
  if (restored.kind === 'offline') return { status: 'offline' };
  const data = RestoreResponse.safeParse(parseJson(restored.text));
  if (restored.status !== 200 || !data.success) return { status: 'error', error: 'other' };

  // Unsent answers stay only if they belong to this student: the guest that joined, or the same account logging in again.
  const same = local?.studentId === account.studentId || local?.studentId === guest;
  const keep = same ? log.filter((e) => !synced.has(e.id)) : [];
  const user: StudentUser = {
    studentId: account.studentId,
    name: account.settings.name,
    grade: account.settings.grade,
    lang: account.settings.lang,
    createdAt: account.createdAt,
    // Somebody with answers has been through the level check (or skipped it) already.
    diagnostic: data.data.log.length + keep.length > 0 ? 'done' : 'skipped',
    // The account's look wins; a device without one keeps its own.
    ...(account.settings.avatar ?? local?.avatar ? { avatar: account.settings.avatar ?? local?.avatar } : {}),
    ...(account.settings.look ?? local?.look ? { look: account.settings.look ?? local?.look } : {}),
    ...(account.settings.dailyGoal ?? local?.dailyGoal ? { dailyGoal: account.settings.dailyGoal ?? local?.dailyGoal } : {}),
    ...(account.settings.dailyMinutes ?? local?.dailyMinutes ? { dailyMinutes: account.settings.dailyMinutes ?? local?.dailyMinutes } : {}),
  };
  await store.adoptAccount({ user, account: { email: account.email, tokens, expired: false }, log: data.data.log, reviews: data.data.reviews, keep });
  return { status: 'ok', merged: auth.data.merged ?? 0 };
}

/**
 * Logout: the server forgets the login (best effort: offline the tokens
 * simply expire), and the device forgets the student. Unsent answers are
 * the caller's to check first: they would be lost.
 */
export async function signOut(store: AppStore, files: CourseFileStore, opts: ApiOptions = {}): Promise<void> {
  const account = await store.loadAccount();
  if (account && !account.expired) await callApi('/auth/logout', { method: 'POST', body: { refreshToken: account.tokens.refreshToken } }, opts);
  // A guest's student id is gone with this device's data: leave the class (best effort), or the teacher keeps a student who never comes back.
  // An account stays in its class: it comes back with the next login.
  const user = await store.loadUser();
  if (!account && user && (await store.loadClass())) await callApi('/class/leave', { method: 'POST', body: { studentId: user.studentId } }, opts);
  await store.clearAll();
  await files.clear();
}

/** What the account remembers of the student. */
export function settingsOf(user: Pick<StudentUser, 'name' | 'grade' | 'lang' | 'avatar' | 'look' | 'dailyGoal' | 'dailyMinutes'>): AccountSettings {
  return {
    name: user.name,
    grade: user.grade,
    lang: user.lang,
    ...(user.avatar ? { avatar: user.avatar } : {}),
    ...(user.look ? { look: user.look } : {}),
    ...(user.dailyGoal ? { dailyGoal: user.dailyGoal } : {}),
    ...(user.dailyMinutes ? { dailyMinutes: user.dailyMinutes } : {}),
  };
}

/**
 * Sends settings changed on this device (name, grade, language, avatar,
 * flame) to the account; the latest change wins. Offline the mark stays and
 * the next sync tries again. A guest has nothing to send.
 */
export async function pushSettings(store: AppStore, opts: ApiOptions = {}): Promise<'sent' | 'none' | 'later'> {
  if (!(await store.loadSettingsDirty())) return 'none';
  const account = await store.loadAccount();
  const user = await store.loadUser();
  if (!account || account.expired || !user) return 'later';
  const reply = await studentCall(store, '/account/settings', settingsOf(user), opts);
  if (reply.kind !== 'reply' || reply.status !== 200) return 'later';
  await store.setSettingsDirty(false);
  return 'sent';
}

/**
 * A forgotten password: the email and the recovery code set a new password
 * (no email is sent). The server then gives a new recovery code, which the
 * person has to see even if the login that follows fails, so it is returned
 * either way; the login after it brings the guest's answers along as usual.
 */
export async function resetPassword(store: AppStore, input: { email: string; recoveryCode: string; newPassword: string }, opts: ApiOptions = {}): Promise<AccountOutcome> {
  const reply = await callApi('/auth/reset', { method: 'POST', body: { email: input.email, recoveryCode: input.recoveryCode, newPassword: input.newPassword } }, opts);
  if (reply.kind === 'offline') return { status: 'offline' };
  const parsed = RecoveryResponse.safeParse(parseJson(reply.text));
  if (reply.status !== 200 || !parsed.success) return failed(reply);
  const entered = await signIn(store, { email: input.email, password: input.newPassword }, opts);
  return { status: 'ok', merged: entered.status === 'ok' ? entered.merged : 0, recoveryCode: parsed.data.recoveryCode, loggedIn: entered.status === 'ok' };
}

/** A signed-in account asks for a new recovery code with its password; the old one stops working. */
export async function newRecoveryCode(store: AppStore, password: string, opts: ApiOptions = {}): Promise<{ status: 'ok'; recoveryCode: string } | { status: 'offline' } | { status: 'wrong' } | { status: 'error' }> {
  const reply = await studentCall(store, '/auth/recovery', { password }, opts);
  if (reply.kind === 'offline') return { status: 'offline' };
  // 403, not 401: a 401 would read as an expired login.
  if (reply.status === 403 && (parseJson(reply.text) as { error?: string } | null)?.error === 'wrong_credentials') return { status: 'wrong' };
  const parsed = RecoveryResponse.safeParse(parseJson(reply.text));
  return reply.status === 200 && parsed.success ? { status: 'ok', recoveryCode: parsed.data.recoveryCode } : { status: 'error' };
}
