/**
 * Removes tasks from the base by id after a review (development time only):
 *
 *   npm run content:drop -w @orleu/server -- ru.read.crit.015 ru.math.dat.008
 *
 * Only the removed tasks' text leaves the files; the rest keeps its style.
 * Refuses tasks used by a fixed pack or a route (change those first), and
 * also drops the id from library packs it is listed in.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { FixedPackDefinition, Task } from '@orleu/core';
import { DEFAULT_CONTENT_DIR, loadContent } from '../src/content';
import { removeFromTaskFile } from '../src/content-tools';

const ids = process.argv.slice(2);
if (!ids.length) {
  console.error('Укажите id заданий.');
  process.exit(2);
}
const { routes } = loadContent();
const inRoutes = new Set(routes.flatMap((r) => r.chapters.flatMap((c) => c.steps.flatMap((s) => s.taskIds))));
const packsDir = join(DEFAULT_CONTENT_DIR, 'packs');
const packs = readdirSync(packsDir).map((file) => ({ file, def: FixedPackDefinition.parse(JSON.parse(readFileSync(join(packsDir, file), 'utf8'))) }));
const blocked = ids.filter((id) => inRoutes.has(id) || packs.some((p) => p.def.kind !== 'step' && p.def.taskIds.includes(id)));
if (blocked.length) {
  console.error(`Задания в маршруте или диагностике, сначала уберите их оттуда: ${blocked.join(', ')}`);
  process.exit(1);
}

const tasksDir = join(DEFAULT_CONTENT_DIR, 'tasks');
let left = new Set(ids);
for (const file of readdirSync(tasksDir).filter((f) => f.endsWith('.json'))) {
  let raw = readFileSync(join(tasksDir, file), 'utf8');
  const before = raw;
  for (const id of left) {
    const next = removeFromTaskFile(raw, id);
    if (next !== null) {
      raw = next;
      left.delete(id);
      console.log(`${file}: −${id}`);
    }
  }
  if (raw !== before) {
    z.array(Task).parse(JSON.parse(raw));
    writeFileSync(join(tasksDir, file), raw);
  }
}
for (const { file, def } of packs) {
  if (!def.taskIds.some((id) => ids.includes(id))) continue;
  writeFileSync(join(packsDir, file), JSON.stringify({ ...def, taskIds: def.taskIds.filter((id) => !ids.includes(id)) }, null, 2) + '\n');
  console.log(`${file}: убраны из пакета`);
}
if (left.size) console.log(`Не найдены: ${[...left].join(', ')}`);
left = new Set();
