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
