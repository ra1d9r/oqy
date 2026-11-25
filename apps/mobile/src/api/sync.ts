import {
  SyncResponse,
  answerMatchesTask,
  applyAnswerToProfile,
  buildSyncRequest,
  checkClosedAnswer,
  isClosedTask,
  type AnswerLogEntry,
  type Pack,
  type Profile,
  type Review,
  type Task,
} from '@orleu/core';
import { diagnosticPack } from '../content/bundled';
import type { AppStore } from '../storage/appStore';

/**
 * The server may grade up to 4 open answers with the AI inside one sync
 * (10 s per call, in parallel), so leave room for that over a slow network.
 * The Today screen explains the wait after SLOW_SYNC_HINT_MS.
 */
export const SYNC_TIMEOUT_MS = 25_000;
export const SLOW_SYNC_HINT_MS = 3_000;
export const DEFAULT_API_URL = 'http://localhost:8787';

export type SyncOutcome =
  | { status: 'ok'; profile: Profile; pack: Pack; reviews: Review[]; sent: number }
  /** No network, server unreachable or timed out. Normal state, not an error. */
  | { status: 'offline' }
  /** The server answered but something is wrong; nothing was applied. */
  | { status: 'error'; reason: 'no_user' | 'http' | 'invalid_response' };

export interface SyncOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
}

/** EXPO_PUBLIC_* variables are inlined by Expo at build time. */
export function apiBaseUrl(): string {
  return process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_URL;
}

/**
 * Sends the whole local log to POST /sync and applies the answer.
 *
 * Safe to call any number of times: the server ignores entries it has seen
 * (by UUID), and here nothing is applied unless the response passes the
 * SyncResponse schema. On success: the server profile replaces the
 * provisional one, the new pack replaces the current one, reviews are
 * merged, and the sent entries are marked as synced.
 */
export async function syncNow(store: AppStore, opts: SyncOptions = {}): Promise<SyncOutcome> {
  const user = await store.loadUser();
  if (!user) return { status: 'error', reason: 'no_user' };

  const request = await buildSyncRequest(store, user.studentId);
  const doFetch = opts.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? SYNC_TIMEOUT_MS);

  let res: Response;
  try {
    res = await doFetch(`${(opts.baseUrl ?? apiBaseUrl()).replace(/\/+$/, '')}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
  } catch {
    return { status: 'offline' };
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) return { status: 'error', reason: 'http' };

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { status: 'error', reason: 'invalid_response' };
  }
  const parsed = SyncResponse.safeParse(body);
  if (!parsed.success || parsed.data.profile.studentId !== user.studentId) {
    return { status: 'error', reason: 'invalid_response' };
  }

  const { pack, reviews } = parsed.data;
  // Answers given while this sync was in flight are not in the server profile
  // yet; apply them on top so the screen does not step back. The next sync
  // sends them and the server profile catches up.
  const sent = new Set(request.log.map((e) => e.id));
  const late = (await store.readLog()).filter((e) => !sent.has(e.id));
  const known = [...((await store.loadPack())?.tasks ?? []), ...pack.tasks, ...diagnosticPack(user.studentId).tasks];
  const profile = applyLateAnswers(parsed.data.profile, late, known);
  await store.saveProfile(profile);
  await store.savePack(pack);
  await store.saveReviews(reviews);
  await store.markSynced(request.log.map((e) => e.id));
  await store.saveLastSyncAt((opts.now ?? (() => new Date()))());
  return { status: 'ok', profile, pack, reviews, sent: request.log.length };
}

/** Re-applies closed answers the server has not seen to its profile (same core functions as the server). */
export function applyLateAnswers(profile: Profile, late: readonly AnswerLogEntry[], tasks: readonly Task[]): Profile {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let out = profile;
  for (const entry of [...late].sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt))) {
    const task = byId.get(entry.taskId);
    if (!task || !isClosedTask(task) || !answerMatchesTask(task, entry.answer)) continue;
    out = applyAnswerToProfile(out, task, checkClosedAnswer(task, entry.answer), new Date(entry.answeredAt));
  }
  return out;
}
