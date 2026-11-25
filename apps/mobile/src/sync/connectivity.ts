import { apiBaseUrl } from '../api/sync';

/**
 * online: our server answers. offline: no network. slow: the request hangs or
 * the server is not ready. A free Render service sleeps and wakes up to a
 * minute, so `slow` must not be shown as "no network".
 */
export type Connection = 'unknown' | 'online' | 'slow' | 'offline';

export const PROBE_TIMEOUT_MS = 5_000;

/** Asks our server, not the system: a network without internet (or with a login page) is not a connection. */
export async function probe(opts: { baseUrl?: string; fetch?: typeof fetch; timeoutMs?: number; systemOnline?: () => boolean | undefined } = {}): Promise<
  Exclude<Connection, 'unknown'>
> {
  const systemOnline = opts.systemOnline ?? (() => (typeof navigator === 'undefined' ? undefined : navigator.onLine));
  if (systemOnline() === false) return 'offline';

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? PROBE_TIMEOUT_MS);
  try {
    const res = await (opts.fetch ?? fetch)(`${(opts.baseUrl ?? apiBaseUrl()).replace(/\/+$/, '')}/health`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return 'slow';
    const body = (await res.json()) as { ok?: unknown } | null;
    return body?.ok === true ? 'online' : 'offline';
  } catch {
    return timedOut ? 'slow' : 'offline';
  } finally {
    clearTimeout(timer);
  }
}
