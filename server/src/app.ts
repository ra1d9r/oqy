import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { SyncRequest } from '@orleu/core';
import { processSync, type SyncDeps } from './sync';

const MAX_BODY_BYTES = 1024 * 1024;

/** Thin HTTP layer: parse, validate, delegate to pure-ish services. */
export function createApp(deps: SyncDeps) {
  const app = new Hono();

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
      return c.json(await processSync(parsed.data, deps));
    },
  );

  return app;
}
