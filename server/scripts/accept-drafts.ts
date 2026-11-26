/**
 * Moves reviewed drafts into the task base:
 *
 *   npm run content:accept -w @orleu/server -- content/drafts/mcq_text-<time>.json
 *
 * Every draft is checked again (schema and quality rules), gets the next id
 * by the naming scheme and is appended to its content file in that file's
 * formatting. Nothing is written if any draft fails. Then run `npm test`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { Task } from '@orleu/core';
import { loadContent } from '../src/content';
import { idPrefix, isGeneratable, nextId, qualityProblems } from '../src/content-tools';
import { appendTasks } from './content-lib';

const path = process.argv[2];
if (!path) {
  console.error('Укажите файл с черновиками: npm run content:accept -w @orleu/server -- <файл>');
  process.exit(2);
}

const drafts = z.array(Task).parse(JSON.parse(readFileSync(resolve(process.cwd(), path), 'utf8')));
const { tasks } = loadContent();
const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();
const bodies = new Set(tasks.map((t) => norm(t.body)));
const taken = new Set(tasks.map((t) => t.id));

const accepted: Task[] = [];
let failed = false;
for (const draft of drafts) {
  const problems = qualityProblems(draft, bodies);
  if (!isGeneratable(draft.format)) problems.push(`формат ${draft.format} не поддерживается`);
  if (problems.length > 0) {
    console.error(`${draft.id}: ${problems.join('; ')}`);
    failed = true;
    continue;
  }
  const id = nextId(idPrefix(draft), taken);
  taken.add(id);
  bodies.add(norm(draft.body));
  accepted.push(Task.parse({ ...draft, id, version: 1 }));
}
if (failed) {
  console.error('Ничего не записано: исправьте или удалите черновики с ошибками.');
  process.exit(1);
}

for (const [file, ids] of appendTasks(accepted)) console.log(`${file}: +${ids.length} (${ids.join(', ')})`);
console.log('Готово. Запустите npm test: тесты контента проверят базу целиком.');
