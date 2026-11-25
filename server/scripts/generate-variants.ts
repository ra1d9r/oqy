/**
 * Development-time content generation (not part of the app at runtime).
 * Asks DeepSeek for variants of base tasks, checks every one with code and
 * writes the good ones to content/drafts/ for a person to review.
 *
 *   npm run content:generate -w @orleu/server -- --format mcq_text --skill read.critical --per 3 --limit 2
 *
 * Options: --format (mcq_text | find_error | who_said_what | zhumbak, default mcq_text),
 * --skill (optional filter), --per (variants per base task, default 3),
 * --limit (base tasks, default 2). Needs DEEPSEEK_API_KEY in the repo-root .env.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Task } from '@orleu/core';
import { createAiClientFromEnv } from '../src/ai/deepseek';
import { withTimeout } from '../src/ai/grade';
import { DEFAULT_CONTENT_DIR, loadContent } from '../src/content';
import { GENERATABLE_FORMATS, buildVariantPrompt, isGeneratable, parseDrafts } from '../src/content-tools';
import { loadDotEnv } from '../src/env';

const { values } = parseArgs({
  options: {
    format: { type: 'string', default: 'mcq_text' },
    skill: { type: 'string' },
    per: { type: 'string', default: '3' },
    limit: { type: 'string', default: '2' },
  },
});
const format = values.format ?? 'mcq_text';
if (!isGeneratable(format as Task['format'])) {
  console.error(`--format: одно из ${GENERATABLE_FORMATS.join(', ')}`);
  process.exit(2);
}
const per = Math.max(1, Math.min(5, Number(values.per)));
const limit = Math.max(1, Math.min(10, Number(values.limit)));

loadDotEnv();
const { client, real } = createAiClientFromEnv();
if (!real) {
  console.error('Нет DEEPSEEK_API_KEY в .env в корне репозитория. Генерация без ключа не имеет смысла.');
  process.exit(2);
}

const { tasks, skills } = loadContent();
const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();
const bodies = new Set(tasks.map((t) => norm(t.body)));
const bases = tasks.filter((t) => t.format === format && (!values.skill || t.skillIds.includes(values.skill))).slice(0, limit);
if (bases.length === 0) {
  console.error('Под эти фильтры нет исходных заданий.');
  process.exit(2);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const drafts: Task[] = [];
for (const [i, base] of bases.entries()) {
  process.stdout.write(`${base.id}: `);
  try {
    const raw = await withTimeout(90_000, (signal) =>
      client.complete(buildVariantPrompt(base, skills, per), { signal, maxTokens: 4000 }),
    );
    const result = parseDrafts(raw, base, bodies, `draft.${stamp}.${i + 1}`);
    for (const t of result.accepted) bodies.add(norm(t.body));
    drafts.push(...result.accepted);
    console.log(`принято ${result.accepted.length}, отклонено ${result.rejected.length}`);
    for (const r of result.rejected) console.log(`  отклонено #${r.index + 1}: ${r.problems.join('; ')}`);
  } catch (err) {
    console.log(`ошибка: ${(err as Error).message}`);
  }
}

if (drafts.length === 0) {
  console.log('Черновиков нет.');
  process.exit(1);
}
const dir = join(DEFAULT_CONTENT_DIR, 'drafts');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${format}-${stamp}.json`);
writeFileSync(file, JSON.stringify(drafts, null, 2) + '\n');
console.log(`\n${drafts.length} черновиков: ${file}`);
console.log('Проверьте их глазами (верный ответ однозначен, текст понятен), удалите лишние и примите:');
console.log(`  npm run content:accept -w @orleu/server -- ${file}`);
