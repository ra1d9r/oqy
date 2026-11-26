import { AuthResponse } from '@orleu/core';
import type { AppStore } from '../storage/appStore';

export const DEFAULT_API_URL = 'http://localhost:8787';

/** EXPO_PUBLIC_* variables are inlined by Expo at build time. */
export function apiBaseUrl(): string {
  return process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_URL;
}

export interface ApiOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
}

export type ApiReply = { kind: 'reply'; status: number; text: string; retryAfterSec?: number } | { kind: 'offline' };

/** Logins, refreshes and restores are small: they do not need the long AI timeout of a sync. */
export const AUTH_TIMEOUT_MS = 20_000;

/**
 * One HTTP call within a timeout. The body is read inside the timeout too:
 * on a weak network it can stall after the headers. No network, a timeout
 * or an unreachable server is `offline`, a normal state.
 */
export async function callApi(path: string, init: { method: 'GET' | 'POST'; body?: unknown; token?: string | null }, opts: ApiOptions): Promise<ApiReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? AUTH_TIMEOUT_MS);
  try {
    const res = await (opts.fetch ?? fetch)(`${(opts.baseUrl ?? apiBaseUrl()).replace(/\/+$/, '')}${path}`, {
      method: init.method,
      headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      signal: controller.signal,
    });
    const text = await res.text();
    const retry = Number(res.headers.get('retry-after'));
    return { kind: 'reply', status: res.status, text, ...(retry > 0 ? { retryAfterSec: retry } : {}) };
  } catch {
    return { kind: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

export const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

/** A token about to expire is renewed before it is sent, not after a refusal. */
const RENEW_BEFORE_MS = 60_000;
const refreshing = new WeakMap<AppStore, Promise<'ok' | 'expired' | 'offline'>>();

/**
 * Renews the login's tokens; one renewal at a time per device, so two calls
 * that both find the token old do not both spend the same refresh token.
 * A refused refresh marks the login expired.
 */
export function refreshTokens(store: AppStore, opts: ApiOptions = {}): Promise<'ok' | 'expired' | 'offline'> {
  let run = refreshing.get(store);
  if (!run) {
    run = (async () => {
      const account = await store.loadAccount();
      if (!account || account.expired) return 'expired' as const;
      const reply = await callApi('/auth/refresh', { method: 'POST', body: { refreshToken: account.tokens.refreshToken } }, opts);
      if (reply.kind === 'offline') return 'offline' as const;
      const parsed = AuthResponse.safeParse(parseJson(reply.text));
      if (reply.status === 200 && parsed.success) {
        await store.saveAccount({ ...account, tokens: parsed.data.tokens, expired: false });
        return 'ok' as const;
      }
      if (reply.status === 401) {
        await store.markAccountExpired();
        return 'expired' as const;
      }
      // A server error or a rate limit: the old tokens stay, the next call tries again.
      return 'offline' as const;
    })().finally(() => refreshing.delete(store));
    refreshing.set(store, run);
  }
  return run;
}

async function accessToken(store: AppStore, opts: ApiOptions): Promise<string | null> {
  const account = await store.loadAccount();
  if (!account || account.expired) return null;
  const now = (opts.now ?? (() => new Date()))().getTime();
  if (Date.parse(account.tokens.accessExpiresAt) - now < RENEW_BEFORE_MS && (await refreshTokens(store, opts)) === 'ok') {
    return (await store.loadAccount())?.tokens.accessToken ?? null;
  }
  return account.tokens.accessToken;
}

/**
 * A call on behalf of the student: a guest sends no token, an account its
 * access token. A refusal gets one renewal and one retry; if the login
 * cannot be renewed it is marked expired and the reply (401) goes back.
 */
export async function studentCall(store: AppStore, path: string, body: unknown, opts: ApiOptions): Promise<ApiReply> {
  const reply = await callApi(path, { method: 'POST', body, token: await accessToken(store, opts) }, opts);
  if (reply.kind !== 'reply' || reply.status !== 401) return reply;
  const account = await store.loadAccount();
  if (!account || account.expired) return reply;
  const renewed = await refreshTokens(store, opts);
  if (renewed === 'offline') return { kind: 'offline' };
  if (renewed === 'expired') return reply;
  return callApi(path, { method: 'POST', body, token: (await store.loadAccount())?.tokens.accessToken ?? null }, opts);
}
