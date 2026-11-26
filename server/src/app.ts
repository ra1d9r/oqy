import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { CourseRequest, CourseSubmission, SyncRequest } from '@orleu/core';
import { issueCourse, submitCourse } from './course';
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

  const parseBody = async <T>(c: { req: { json: () => Promise<unknown> } }, schema: { safeParse: (x: unknown) => { success: true; data: T } | { success: false; error: z.ZodError } }) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return { error: 'invalid JSON' as const };
    }
    const parsed = schema.safeParse(body);
    return parsed.success ? { data: parsed.data } : { error: 'invalid request' as const, details: z.flattenError(parsed.error) };
  };

  // The offline course of the day: download it while there is network.
  app.post('/course', bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'payload too large' }, 413) }), async (c) => {
    const parsed = await parseBody(c, CourseRequest);
    if (!('data' in parsed)) return c.json(parsed, 400);
    if (opts.syncLimiter && !opts.syncLimiter.allow(parsed.data!.studentId)) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const course = await issueCourse(parsed.data!, deps);
    return course ? c.json(course) : c.json({ error: 'nothing to study' }, 404);
  });

  // Its answers, handed in once as one file.
  app.post('/course/submit', bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'payload too large' }, 413) }), async (c) => {
    const parsed = await parseBody(c, CourseSubmission);
    if (!('data' in parsed)) return c.json(parsed, 400);
    if (opts.syncLimiter && !opts.syncLimiter.allow(parsed.data!.studentId)) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const result = await submitCourse(parsed.data!, deps);
    return result ? c.json(result) : c.json({ error: 'unknown course' }, 404);
  });

  return app;
}
