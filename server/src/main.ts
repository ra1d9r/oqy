import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createAiClientFromEnv } from './ai/deepseek';
import { createApp } from './app';
import { loadContent } from './content';
import { loadDotEnv } from './env';
import { JsonFileStorage } from './storage';

loadDotEnv();

const content = loadContent();
const storage = new JsonFileStorage(fileURLToPath(new URL('../data/db.json', import.meta.url)));

// Without a key open answers stay pending. The mock client is for tests only:
// it must never grade real students.
const aiClient = createAiClientFromEnv();
const ai = aiClient.real
  ? {
      client: aiClient.client,
      onFailed: (id: string, reason: string) => console.warn(`AI could not grade ${id}: ${reason}`),
      onChoiceFailed: (reason: string) => console.warn(`AI pack choice not used (${reason}), code pack instead`),
    }
  : undefined;
const app = createApp({
  storage,
  pool: content.tasks,
  skills: content.skills,
  fixedPacks: content.fixedPacks,
  onRejected: (entry, reason) => console.warn(`rejected entry ${entry.id}: ${reason}`),
  ai,
  random: Math.random,
});

const port = Number(process.env.PORT) || 8787;
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server on http://localhost:${info.port} (${content.tasks.length} tasks, ${content.skills.length} skills)`);
  console.log(ai ? 'AI: DeepSeek grades open answers and chooses pack tasks' : 'AI: off (no DEEPSEEK_API_KEY): open answers stay pending, packs are chosen by code');
});
