import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { SyncRequest } from '@orleu/core';
import type { RateLimiter } from './limit';
import { processSync, type SyncDeps } from './sync';

const MAX_BODY_BYTES = 1024 * 1024;

/** Thin HTTP layer: parse, validate, delegate to pure-ish services. */
export function createApp(deps: SyncDeps, opts: { syncLimiter?: RateLimiter } = {}) {
  const app = new Hono();

  // The web build is served from another origin. No cookies are used, so any origin is fine.
  app.use('*', cors({ origin: '*', allowMethods: ['GET', 'POST'], allowHeaders: ['Content-Type'] }));

  app.get('/health', (c) => c.json({ ok: true }));

  app.post(
    '/sync',
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'payload too large' }, 413) }),
    async (c) => {
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        return c.json({ error: 'invalid JSON' }, 400);
      }
      const parsed = SyncRequest.safeParse(body);
      if (!parsed.success) {
        return c.json({ error: 'invalid SyncRequest', details: z.flattenError(parsed.error) }, 400);
      }
      if (opts.syncLimiter && !opts.syncLimiter.allow(parsed.data.studentId)) {
        return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
      }
      return c.json(await processSync(parsed.data, deps));
    },
  );

  return app;
}
