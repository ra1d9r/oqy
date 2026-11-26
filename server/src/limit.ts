import { loginPauseMs, type PausePolicy } from '@orleu/core';
import type { AiClient } from './ai/client';

/** A lesson sends one sync per answer; this leaves room for fast answers and retries. */
export const SYNCS_PER_MINUTE = 30;
/** Across all students: the AI is paid for, and a burst must not exhaust the key. */
export const AI_CALLS_PER_MINUTE = 60;

/** Token bucket per key, in memory. Refills evenly over a minute. */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    private readonly perMinute: number,
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 10_000,
  ) {}

  allow(key: string): boolean {
    const at = this.now();
    const bucket = this.buckets.get(key) ?? { tokens: this.perMinute, at };
    const tokens = Math.min(this.perMinute, bucket.tokens + ((at - bucket.at) / 60_000) * this.perMinute);
    const allowed = tokens >= 1;
    // Re-inserted last, so the first key is always the one idle for longest.
    this.buckets.delete(key);
    this.buckets.set(key, { tokens: allowed ? tokens - 1 : tokens, at });
    if (this.buckets.size > this.maxKeys) this.buckets.delete(this.buckets.keys().next().value!);
    return allowed;
  }
}

/** Over the limit the call fails like any AI failure: answers stay pending, packs are chosen by code. */
export function limitClient(client: AiClient, limiter: RateLimiter): AiClient {
  return {
    complete: async (messages, opts) => {
      if (!limiter.allow('ai')) throw new Error('AI call limit reached');
      return client.complete(messages, opts);
    },
  };
}

/** Per student per day: AI grading, pack choice and plan together. Over it the student works on, by code. */
export const AI_CALLS_PER_STUDENT_PER_DAY = 150;
/** Register, login and refresh per IP: a whole class may log in at once from one school address. */
export const AUTH_CALLS_PER_MINUTE = 60;

/** Counts per key for the current UTC day, in memory; a new day starts from zero. */
export class DailyQuota {
  private counts = new Map<string, number>();
  private day = -1;

  constructor(
    private readonly limit: number,
    private readonly now: () => number = Date.now,
  ) {}

  allow(key: string): boolean {
    const day = Math.floor(this.now() / 86_400_000);
    if (day !== this.day) {
      this.day = day;
      this.counts.clear();
    }
    const used = this.counts.get(key) ?? 0;
    if (used >= this.limit) return false;
    this.counts.set(key, used + 1);
    return true;
  }
}

/** The AI client as one student sees it: over the daily quota a call fails like any AI failure. */
export function quotaClient(client: AiClient, quota: DailyQuota, studentId: string): AiClient {
  return {
    complete: async (messages, opts) => {
      if (!quota.allow(studentId)) throw new Error('AI daily quota reached');
      return client.complete(messages, opts);
    },
  };
}

/**
 * Failed logins in a row per key (an email, an IP), with a growing pause.
 * An attempt counts as a failure from the moment it starts, so a burst of
 * parallel guesses meets the pause as well; a success takes it back.
 * A key with no attempt for an hour starts again from zero.
 */
export class LoginGuard {
  private readonly keys = new Map<string, { failures: number; lastAt: number }>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 50_000,
  ) {}

  private state(key: string) {
    const s = this.keys.get(key);
    return s && this.now() - s.lastAt < 3_600_000 ? s : { failures: 0, lastAt: 0 };
  }

  /** Milliseconds this key must still wait; 0 when it may try now. */
  waitMs(key: string, policy: PausePolicy): number {
    const s = this.state(key);
    return Math.max(0, s.lastAt + loginPauseMs(s.failures, policy) - this.now());
  }

  /**
   * Starts an attempt for all keys at once, or refuses it with the longest
   * wait among them. Nothing is counted when it is refused.
   */
  begin(keys: readonly (readonly [string, PausePolicy])[]): { ok: true } | { ok: false; waitMs: number } {
    const waitMs = Math.max(0, ...keys.map(([k, p]) => this.waitMs(k, p)));
    if (waitMs > 0) return { ok: false, waitMs };
    for (const [key] of keys) {
      const s = this.state(key);
      this.keys.delete(key);
      this.keys.set(key, { failures: s.failures + 1, lastAt: this.now() });
    }
    if (this.keys.size > this.maxKeys) this.keys.delete(this.keys.keys().next().value!);
    return { ok: true };
  }

  /** The password was right: the email starts clean, the IP gets back the one attempt. */
  succeeded(emailKey: string, ipKey: string): void {
    this.keys.delete(emailKey);
    const s = this.keys.get(ipKey);
    if (s) this.keys.set(ipKey, { ...s, failures: Math.max(0, s.failures - 1) });
  }
}
