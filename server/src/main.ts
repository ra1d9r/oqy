import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { loadContent } from './content';
import { loadDotEnv } from './env';
import { JsonFileStorage } from './storage';

loadDotEnv();

const content = loadContent();
const storage = new JsonFileStorage(fileURLToPath(new URL('../data/db.json', import.meta.url)));
const app = createApp({
  storage,
  pool: content.tasks,
  skills: content.skills,
  fixedPacks: content.fixedPacks,
  onRejected: (entry, reason) => console.warn(`rejected entry ${entry.id}: ${reason}`),
});

const port = Number(process.env.PORT) || 8787;
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server on http://localhost:${info.port} (${content.tasks.length} tasks, ${content.skills.length} skills)`);
});
