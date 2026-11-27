import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { AccountSettings, NewRecoveryRequest, ResetPasswordRequest, ClassAssignRequest, ClassTasksRequest, ClassUnassignRequest, ClassCreateRequest, ClassJoinRequest, ClassLeaveRequest, DEFAULT_TZ_OFFSET_MINUTES, methodsMetrics, recallVerdict, CourseRequest, CourseSubmission, LoginRequest, RefreshRequest, RegisterRequest, SyncRequest } from '@orleu/core';
import { AuthService, authBody, bearerToken, type AuthFailure, type AuthResult } from './auth';
import { ClassService } from './classes';
import { issueCourse, submitCourse } from './course';
import { LoginGuard, quotaClient, type DailyQuota, type RateLimiter } from './limit';
import { processSync, type SyncDeps } from './sync';

const MAX_BODY_BYTES = 1024 * 1024;
/** An email and a password: anything bigger is not a login. */
const MAX_AUTH_BODY_BYTES = 16 * 1024;
/** Settings may carry the avatar photo (AVATAR_IMAGE_MAX characters) besides the rest. */
const MAX_SETTINGS_BODY_BYTES = 64 * 1024;

export interface AppOptions {
  /** /sync and the course, per student. */
  syncLimiter?: RateLimiter;
  /** Register, login, refresh and logout, per IP. */
  authLimiter?: RateLimiter;
  /** AI calls per student per day. */
  aiQuota?: DailyQuota;
  loginGuard?: LoginGuard;
  /** Tests pass one to control the clock and look inside. */
  auth?: AuthService;
  /** Bearer token for GET /stats/methods; without one the route does not exist. */
  statsToken?: string;
}

type Schema<T> = { safeParse: (x: unknown) => { success: true; data: T } | { success: false; error: z.ZodError } };

async function parseBody<T>(c: Context, schema: Schema<T>): Promise<{ data: T } | { error: string; details?: unknown }> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return { error: 'invalid JSON' };
  }
  const parsed = schema.safeParse(body);
  return parsed.success ? { data: parsed.data } : { error: 'invalid request', details: z.flattenError(parsed.error) };
}

/**
 * The address the request came from: the first X-Forwarded-For entry behind
 * Render's proxy, else the socket. Only the login pause and the auth rate
 * use it; a forged header can dodge the IP part, never the per-email pause.
 */
function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded.slice(0, 64);
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

const failure = (c: Context, f: AuthFailure) =>
  c.json({ error: f.error, ...(f.retryAfterSec ? { retryAfterSec: f.retryAfterSec } : {}) }, f.status, f.retryAfterSec ? { 'Retry-After': String(f.retryAfterSec) } : {});

/** Thin HTTP layer: parse, validate, delegate to pure-ish services. */
export function createApp(deps: SyncDeps, opts: AppOptions = {}) {
  const app = new Hono();
  const auth = opts.auth ?? new AuthService({ storage: deps.storage, skills: deps.skills, pool: deps.pool, guard: opts.loginGuard ?? new LoginGuard() });

  // The web build is served from another origin. Tokens travel in a header, not in cookies, so any origin is fine.
  app.use('*', cors({ origin: '*', allowMethods: ['GET', 'POST'], allowHeaders: ['Content-Type', 'Authorization'] }));

  app.get('/health', (c) => c.json({ ok: true }));

  const limit = (max: number) => bodyLimit({ maxSize: max, onError: (c) => c.json({ error: 'payload too large' }, 413) });

  /** The AI as this student sees it: within their daily quota. */
  const depsFor = (studentId: string): SyncDeps =>
    deps.ai && opts.aiQuota ? { ...deps, ai: { ...deps.ai, client: quotaClient(deps.ai.client, opts.aiQuota, studentId) } } : deps;

  /** Rate and account check for a request that acts for a student; null when it may go on. */
  const guardStudent = async (c: Context, studentId: string) => {
    if (opts.syncLimiter && !opts.syncLimiter.allow(studentId)) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const allowed = await auth.authorizeStudent(c.req.header('authorization'), studentId);
    return allowed.ok ? null : failure(c, allowed);
  };

  app.post('/sync', limit(MAX_BODY_BYTES), async (c) => {
    const parsed = await parseBody(c, SyncRequest);
    if (!('data' in parsed)) return c.json(parsed.error === 'invalid JSON' ? parsed : { ...parsed, error: 'invalid SyncRequest' }, 400);
    const refused = await guardStudent(c, parsed.data.studentId);
    if (refused) return refused;
    return c.json(await processSync(parsed.data, depsFor(parsed.data.studentId)));
  });

  // The offline course of the day: download it while there is network.
  app.post('/course', limit(MAX_BODY_BYTES), async (c) => {
    const parsed = await parseBody(c, CourseRequest);
    if (!('data' in parsed)) return c.json(parsed, 400);
    const refused = await guardStudent(c, parsed.data.studentId);
    if (refused) return refused;
    const course = await issueCourse(parsed.data, depsFor(parsed.data.studentId));
    return course ? c.json(course) : c.json({ error: 'nothing to study' }, 404);
  });

  // Its answers, handed in once as one file.
  app.post('/course/submit', limit(MAX_BODY_BYTES), async (c) => {
    const parsed = await parseBody(c, CourseSubmission);
    if (!('data' in parsed)) return c.json(parsed, 400);
    const refused = await guardStudent(c, parsed.data.studentId);
    if (refused) return refused;
    const result = await submitCourse(parsed.data, depsFor(parsed.data.studentId));
    return result ? c.json(result) : c.json({ error: 'unknown course' }, 404);
  });

  // --- Accounts ------------------------------------------------------------

  const authRoute = <T>(path: string, schema: Schema<T>, run: (data: T, c: Context) => Promise<AuthResult<unknown>>) =>
    app.post(path, limit(MAX_AUTH_BODY_BYTES), async (c) => {
      if (opts.authLimiter && !opts.authLimiter.allow(clientIp(c))) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
      const parsed = await parseBody(c, schema);
      if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
      const out = await run(parsed.data, c);
      return out.ok ? c.json(out.body, out.status) : failure(c, out);
    });

  const withBody = async (p: Promise<AuthResult<Parameters<typeof authBody>[0]>>) => {
    const out = await p;
    return out.ok ? { ...out, body: authBody(out.body) } : out;
  };
  authRoute('/auth/register', RegisterRequest, (data) => withBody(auth.register(data)));
  authRoute('/auth/login', LoginRequest, (data, c) => withBody(auth.login(data, clientIp(c))));
  authRoute('/auth/refresh', RefreshRequest, (data) => withBody(auth.refresh(data)));
  authRoute('/auth/logout', RefreshRequest, (data) => auth.logout(data));
  // Forgotten password: the recovery code given at sign-up sets a new one. No email is involved.
  authRoute('/auth/reset', ResetPasswordRequest, (data, c) => auth.resetPassword(data, clientIp(c)));
  // A signed-in account gets a new recovery code (its first, or a replacement), with its password.
  app.post('/auth/recovery', limit(MAX_AUTH_BODY_BYTES), async (c) => {
    if (opts.authLimiter && !opts.authLimiter.allow(clientIp(c))) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const parsed = await parseBody(c, NewRecoveryRequest);
    if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
    const out = await auth.newRecovery(c.req.header('authorization'), parsed.data.password, clientIp(c));
    return out.ok ? c.json(out.body, 200, { 'Cache-Control': 'no-store' }) : failure(c, out);
  });

  // Name, grade, language, avatar and flame, from the device that changed them.
  app.post('/account/settings', limit(MAX_SETTINGS_BODY_BYTES), async (c) => {
    const parsed = await parseBody(c, AccountSettings);
    if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
    const out = await auth.updateSettings(c.req.header('authorization'), parsed.data);
    return out.ok ? c.json(out.body) : failure(c, out);
  });

  // Anonymous metrics of the learning methods (M8), for the team only.
  app.get('/stats/methods', async (c) => {
    if (!opts.statsToken || bearerToken(c.req.header('authorization')) !== opts.statsToken) return c.json({ error: 'not found' }, 404);
    const now = (deps.now ?? (() => new Date()))();
    const byId = new Map(deps.pool.map((t) => [t.id, t]));
    const students = await Promise.all(
      (await deps.storage.listStudents()).map(async (id) => {
        const entries = await deps.storage.getLog(id);
        return {
          log: entries.map((p) => ({ ...p.entry, localScore: p.kind === 'closed' ? p.score : null })),
          reviews: entries.flatMap((p) => (p.review ? [p.review] : [])),
        };
      }),
    );
    const today = Math.floor((now.getTime() + DEFAULT_TZ_OFFSET_MINUTES * 60_000) / 86_400_000);
    return c.json(methodsMetrics(students, deps.skills, (id) => byId.get(id), today, (task, text) => recallVerdict(task, text) === 'match'));
  });

  // --- The teacher's class ---------------------------------------------------
  // No teacher account: a class has a code for the students and a secret key for the teacher.

  const classes = new ClassService(deps);
  const classFailure = (c: Context, f: { status: 400 | 401 | 404; error: string }) => c.json({ error: f.error }, f.status);
  const ipAllowed = (c: Context) => !opts.authLimiter || opts.authLimiter.allow(clientIp(c));

  app.post('/class/create', limit(MAX_AUTH_BODY_BYTES), async (c) => {
    if (!ipAllowed(c)) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const parsed = await parseBody(c, ClassCreateRequest);
    if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
    const out = await classes.create(parsed.data.name);
    return out.ok ? c.json(out.body, 201) : classFailure(c, out);
  });

  // A student joins with the code; the name is what the student chose to show.
  app.post('/class/join', limit(MAX_AUTH_BODY_BYTES), async (c) => {
    if (!ipAllowed(c)) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const parsed = await parseBody(c, ClassJoinRequest);
    if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
    const refused = await guardStudent(c, parsed.data.studentId);
    if (refused) return refused;
    const out = await classes.join(parsed.data);
    return out.ok ? c.json(out.body) : classFailure(c, out);
  });

  app.post('/class/leave', limit(MAX_AUTH_BODY_BYTES), async (c) => {
    const parsed = await parseBody(c, ClassLeaveRequest);
    if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
    const refused = await guardStudent(c, parsed.data.studentId);
    if (refused) return refused;
    return c.json({ left: await classes.leave(parsed.data.studentId) });
  });

  // The teacher's key in the Authorization header, read only: levels, activity, weak topics.
  app.get('/class/overview', async (c) => {
    if (!ipAllowed(c)) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const out = await classes.overview(bearerToken(c.req.header('authorization')) ?? undefined);
    return out.ok ? c.json(out.body, 200, { 'Cache-Control': 'no-store' }) : classFailure(c, out);
  });

  // The teacher sets a topic for the class; the key is in the Authorization header.
  app.post('/class/assign', limit(MAX_AUTH_BODY_BYTES), async (c) => {
    if (!ipAllowed(c)) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const parsed = await parseBody(c, ClassAssignRequest);
    if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
    const out = await classes.assign(bearerToken(c.req.header('authorization')) ?? undefined, parsed.data);
    return out.ok ? c.json(out.body, 201) : classFailure(c, out);
  });

  app.post('/class/unassign', limit(MAX_AUTH_BODY_BYTES), async (c) => {
    if (!ipAllowed(c)) return c.json({ error: 'too many requests' }, 429, { 'Retry-After': '30' });
    const parsed = await parseBody(c, ClassUnassignRequest);
    if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
    const out = await classes.unassign(bearerToken(c.req.header('authorization')) ?? undefined, parsed.data.id);
    return out.ok ? c.json(out.body) : classFailure(c, out);
  });

  // A student asks what their class has set; the same access as /sync.
  app.post('/class/tasks', limit(MAX_AUTH_BODY_BYTES), async (c) => {
    const parsed = await parseBody(c, ClassTasksRequest);
    if (!('data' in parsed)) return c.json({ error: 'invalid_request', details: parsed.details }, 400);
    const refused = await guardStudent(c, parsed.data.studentId);
    if (refused) return refused;
    const out = await classes.tasksFor(parsed.data.studentId);
    return out.ok ? c.json(out.body, 200, { 'Cache-Control': 'no-store' }) : classFailure(c, out);
  });

  // A device that logs in rebuilds the student's log from here.
  app.get('/account/restore', async (c) => {
    const out = await auth.restore(c.req.header('authorization'));
    return out.ok ? c.json(out.body) : failure(c, out);
  });

  return app;
}
