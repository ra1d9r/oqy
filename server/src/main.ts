import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import pg from 'pg';
import { createAiClientFromEnv } from './ai/deepseek';
import { AI_CONCURRENCY, queueClient } from './ai/queue';
import { createApp } from './app';
import { loadContent } from './content';
import { loadDotEnv } from './env';
import { AI_CALLS_PER_MINUTE, AI_CALLS_PER_STUDENT_PER_DAY, AUTH_CALLS_PER_MINUTE, DailyQuota, RateLimiter, SYNCS_PER_MINUTE, limitClient } from './limit';
import { PgSnapshotStorage, pgSsl } from './pg-storage';
import { serveWebExport } from './static';
import { JsonFileStorage, type Storage } from './storage';

loadDotEnv();

const content = loadContent();

// On Render (free plan) the disk does not survive a restart, so state lives in
// Postgres there (DATABASE_URL). Locally it stays in server/data/db.json.
async function openStorage(): Promise<{ storage: Storage; kind: string }> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    return { storage: new JsonFileStorage(fileURLToPath(new URL('../data/db.json', import.meta.url))), kind: 'server/data/db.json' };
  }
  const pool = new pg.Pool({ connectionString: url, max: 3, ssl: pgSsl(url) });
  return { storage: await PgSnapshotStorage.open((sql, params) => pool.query(sql, params)), kind: 'Postgres' };
}
const { storage, kind: storageKind } = await openStorage();

// Without a key open answers stay pending. The mock client is for tests only:
// it must never grade real students.
const aiClient = createAiClientFromEnv();
const ai = aiClient.real
  ? {
      // At most AI_CONCURRENCY calls at once across all students; over the per-minute limit a call fails like any AI failure.
      client: queueClient(limitClient(aiClient.client, new RateLimiter(AI_CALLS_PER_MINUTE)), AI_CONCURRENCY),
      onFailed: (id: string, reason: string) => console.warn(`AI could not grade ${id}: ${reason}`),
      onChoiceFailed: (reason: string) => console.warn(`AI pack choice not used (${reason}), code pack instead`),
      onPlanFailed: (reason: string) => console.warn(`AI daily plan not used (${reason}), code plan instead`),
    }
  : undefined;
const app = createApp(
  {
    storage,
    pool: content.tasks,
    skills: content.skills,
    fixedPacks: content.fixedPacks,
    routes: content.routes,
    onPlanError: (err: unknown) => console.error('daily plan failed:', err),
    onRejected: (entry, reason) => console.warn(`rejected entry ${entry.id}: ${reason}`),
    ai,
    random: Math.random,
  },
  {
    syncLimiter: new RateLimiter(SYNCS_PER_MINUTE),
    authLimiter: new RateLimiter(AUTH_CALLS_PER_MINUTE),
    aiQuota: new DailyQuota(AI_CALLS_PER_STUDENT_PER_DAY),
    ...(process.env.STATS_TOKEN?.trim() ? { statsToken: process.env.STATS_TOKEN.trim() } : {}),
  },
);

// The web build of the app, if it was built (npm run build:web), on the same address as /sync.
const webDist = fileURLToPath(new URL('../../apps/mobile/dist', import.meta.url));
const hasWeb = existsSync(webDist);
if (hasWeb) app.use('*', serveWebExport(webDist));

const port = Number(process.env.PORT) || 8787;
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server on http://localhost:${info.port} (${content.tasks.length} tasks, ${content.skills.length} skills)`);
  console.log(`Storage: ${storageKind}. Web app: ${hasWeb ? 'served from apps/mobile/dist' : 'not built'}`);
  console.log(ai ? 'AI: DeepSeek grades open answers, chooses pack tasks and the daily plan' : 'AI: off (no DEEPSEEK_API_KEY): open answers stay pending, packs and plans are chosen by code');
});
