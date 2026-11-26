import type { AiClient } from './client';

/** AI calls in flight at once across all students; the rest wait their turn. */
export const AI_CONCURRENCY = 4;

/**
 * Puts every call of a client through one queue with at most `concurrency`
 * calls running. A call waiting in the queue keeps its own timeout: if its
 * signal aborts first, it leaves the queue without ever reaching the AI, and
 * the caller falls back as on any AI failure.
 */
export function queueClient(client: AiClient, concurrency: number = AI_CONCURRENCY): AiClient & { readonly running: number; readonly waiting: number } {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('concurrency must be a positive integer');
  let running = 0;
  const waiting: (() => void)[] = [];

  const release = () => {
    running -= 1;
    const next = waiting.shift();
    if (next) next();
  };

  const acquire = (signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) return reject(new Error('aborted while waiting for the AI queue'));
      if (running < concurrency) {
        running += 1;
        return resolve();
      }
      const turn = () => {
        signal.removeEventListener('abort', onAbort);
        running += 1;
        resolve();
      };
      const onAbort = () => {
        const i = waiting.indexOf(turn);
        if (i >= 0) waiting.splice(i, 1);
        reject(new Error('aborted while waiting for the AI queue'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      waiting.push(turn);
    });

  return {
    get running() {
      return running;
    },
    get waiting() {
      return waiting.length;
    },
    complete: async (messages, opts) => {
      await acquire(opts.signal);
      try {
        return await client.complete(messages, opts);
      } finally {
        release();
      }
    },
  };
}
