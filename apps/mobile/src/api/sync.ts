import {
  SyncResponse,
  answerMatchesTask,
  applyAnswerToProfile,
  buildSyncRequest,
  checkClosedAnswer,
  entriesToSend,
  isClosedTask,
  syncBatches,
  type AnswerLogEntry,
  type Pack,
  type Profile,
  type Review,
  type SyncRequest,
  type Task,
} from '@orleu/core';
import { BUNDLED_TASKS } from '../content/bundled';
import type { AppStore } from '../storage/appStore';

/**
 * The server may grade up to 4 open answers with the AI inside one sync
 * (18 s per call, in parallel) and then choose tasks (8 s), so leave room for that over a slow network.
 * The Today screen explains the wait after SLOW_SYNC_HINT_MS.
 */
export const SYNC_TIMEOUT_MS = 40_000;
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
 * Sends what the server has not seen to POST /sync and applies the answer.
 *
 * Safe to call any number of times: the server ignores entries it has seen
 * (by UUID), and here nothing is applied unless the response passes the
 * SyncResponse schema. On success: the server profile replaces the
 * provisional one, the new pack replaces the current one, reviews are
 * merged, and the sent entries are marked as synced. A long queue goes in
 * several requests; each is applied before the next one, so an interruption
 * keeps what has already got through.
 *
 * A server profile older than the local one means the server lost its state:
 * then the whole log is sent once more, so it can rebuild what it can.
 */
export async function syncNow(store: AppStore, opts: SyncOptions = {}): Promise<SyncOutcome> {
  const user = await store.loadUser();
  if (!user) return { status: 'error', reason: 'no_user' };

  let sent = 0;
  let batches = syncBatches(entriesToSend(await store.readLog(), await store.loadSyncedIds(), await store.loadReviews()));
  let whole = false;
  for (let i = 0; ; i++) {
    const request: SyncRequest = { ...(await buildSyncRequest(store, user.studentId, batches[i]!)), lang: user.lang, tzOffsetMinutes: deviceTzOffset() };
    const reply = await post(request, opts);
    if ('status' in reply) return reply;
    if (reply.profile.version < request.profileVersion && !whole) {
      whole = true;
      batches = syncBatches(await store.readLog());
      i = -1;
      sent = 0;
      continue;
    }
    const profile = await applySyncResponse(store, request, reply);
    sent += request.log.length;
    if (i + 1 >= batches.length) {
      await store.saveLastSyncAt((opts.now ?? (() => new Date()))());
      return { status: 'ok', profile, pack: reply.pack, reviews: reply.reviews, sent };
    }
  }
}

async function post(request: SyncRequest, opts: SyncOptions): Promise<SyncResponse | Exclude<SyncOutcome, { status: 'ok' }>> {
  const doFetch = opts.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? SYNC_TIMEOUT_MS);
  let text: string;
  try {
    const res = await doFetch(`${(opts.baseUrl ?? apiBaseUrl()).replace(/\/+$/, '')}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (!res.ok) return { status: 'error', reason: 'http' };
    // Inside the timeout: on a weak network the body can stall after the headers.
    text = await res.text();
  } catch {
    return { status: 'offline' };
  } finally {
    clearTimeout(timer);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { status: 'error', reason: 'invalid_response' };
  }
  const parsed = SyncResponse.safeParse(body);
  if (!parsed.success || parsed.data.profile.studentId !== request.studentId) return { status: 'error', reason: 'invalid_response' };
  return parsed.data;
}

/** Minutes to add to UTC for the device's local time (UTC+5 → 300), as the server expects. */
export function deviceTzOffset(at: Date = new Date()): number {
  return Math.max(-840, Math.min(840, Math.round(-at.getTimezoneOffset())));
}

/** Saves what a sync (or a handed-in course) brought: profile, pack, reviews, plan; marks the request entries as sent. */
export async function applySyncResponse(store: AppStore, request: Pick<SyncRequest, 'log'>, { profile: fromServer, pack, reviews, plan }: SyncResponse): Promise<Profile> {
  // Answers the server profile does not include yet: given while this sync was
  // in flight, or waiting in a later batch. They go on top, so the screen does
  // not step back. Entries synced earlier are already in the server profile.
  const seen = new Set([...(await store.loadSyncedIds()), ...request.log.map((e) => e.id)]);
  const late = (await store.readLog()).filter((e) => !seen.has(e.id));
  const known = [...((await store.loadPack())?.tasks ?? []), ...pack.tasks, ...BUNDLED_TASKS];
  const profile = applyLateAnswers(fromServer, late, known);
  await store.saveProfile(profile);
  await store.savePack(pack);
  await store.saveReviews(reviews);
  if (plan) await store.savePlan(plan);
  await store.markSynced(request.log.map((e) => e.id));
  return profile;
}

/** Re-applies closed answers the server has not seen to its profile (same core functions as the server). */
export function applyLateAnswers(profile: Profile, late: readonly AnswerLogEntry[], tasks: readonly Task[]): Profile {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let out = profile;
  for (const entry of [...late].sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt))) {
    const task = byId.get(entry.taskId);
    if (!task || !isClosedTask(task) || !answerMatchesTask(task, entry.answer)) continue;
    out = applyAnswerToProfile(out, task, checkClosedAnswer(task, entry.answer), new Date(entry.answeredAt), entry.answer);
  }
  return out;
}
