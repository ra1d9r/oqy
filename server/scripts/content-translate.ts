/**
 * Translates Russian tasks that have no Kazakh twin yet (development time only):
 *
 *   npm run content:translate -w @orleu/server -- --module all --dry
 *   npm run content:translate -w @orleu/server -- --module math --limit 40
 *
 * The twin keeps the number: ru.math.pct.012 -> kk.math.pct.012. Code takes
 * the structure (ids, key, numbers, difficulty, skills) from the original
 * and only the text from the model; the numbers in the text must match, the
 * text must be Kazakh, and DeepSeek must solve the Kazakh task blind to the
 * same key. Then: the Kazakh library packs follow the Russian ones, the
 * Kazakh diagnostic gets its maths part, and a Kazakh route is written once
 * every task of the Russian route has a twin (titles translated too).
 *
 * Options: --module reading|math|all, --limit, --concurrency (default 6), --dry.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { FixedPackDefinition, Route, type ModuleName, type Task } from '@orleu/core';
import { DEFAULT_CONTENT_DIR, loadContent } from '../src/content';
import { buildTranslatePrompt, kkIdOf, parseTranslation } from '../src/content-tools';
import { addToPack, appendTasks, ask, blindCheck, mapLimit, realClient, writeReport } from './content-lib';

const { values } = parseArgs({
  options: {
    module: { type: 'string', default: 'all' },
    limit: { type: 'string', default: '1000' },
    concurrency: { type: 'string', default: '6' },
    dry: { type: 'boolean', default: false },
  },
});
const modules: ModuleName[] = values.module === 'all' ? ['reading', 'math'] : [values.module as ModuleName];
const { tasks: all } = loadContent();
const ids = new Set(all.map((t) => t.id));
const todo = all
  .filter((t) => t.lang === 'ru' && modules.includes(t.module) && t.format !== 'retelling' && !ids.has(kkIdOf(t.id)))
  .slice(0, Number(values.limit));

console.log(`Без казахской пары: ${todo.length}`);
if (values.dry) {
  const by = new Map<string, number>();
  for (const t of todo) by.set(`${t.module} ${t.format}`, (by.get(`${t.module} ${t.format}`) ?? 0) + 1);
  for (const [k, v] of by) console.log(`  ${k}: ${v}`);
  process.exit(0);
}

const client = realClient();
const rejected: { id: string; problems: string[] }[] = [];
let done = 0;
const results = await mapLimit(todo, Number(values.concurrency), async (ru): Promise<Task | null> => {
  let out: Task | null = null;
  try {
    // The model now and then breaks the JSON: up to three tries before giving up.
    let result = parseTranslation(await ask(client, buildTranslatePrompt(ru), 6_000, 180_000), ru);
    for (let i = 0; i < 2 && result.problems.includes('ответ не JSON'); i++) {
      result = parseTranslation(await ask(client, buildTranslatePrompt(ru), 6_000, 180_000), ru);
    }
    const { task, problems } = result;
    if (!task) rejected.push({ id: ru.id, problems });
    else {
      const verdict = await blindCheck(client, task);
      if (verdict.ok) out = task;
      else rejected.push({ id: ru.id, problems: [verdict.reason] });
    }
  } catch (err) {
    rejected.push({ id: ru.id, problems: [`ошибка: ${(err as Error).message}`] });
  }
  done++;
  if (done % 10 === 0 || done === todo.length) console.log(`[${done}/${todo.length}] переведено ${done - rejected.length}`);
  return out;
});

const translated = results.filter((t): t is Task => t !== null);
if (translated.length) for (const [file, added] of appendTasks(translated)) console.log(`${file}: +${added.length}`);

// Packs and routes follow from what now exists in Kazakh.
const content = loadContent();
const kk = new Set(content.tasks.filter((t) => t.lang === 'kk').map((t) => t.id));
const packsDir = join(DEFAULT_CONTENT_DIR, 'packs');
const readPack = (file: string) => FixedPackDefinition.parse(JSON.parse(readFileSync(join(packsDir, file), 'utf8')));

const ruLibrary = readPack('zhumbaktar.ru.v2.json');
const kkLibrary = ruLibrary.taskIds.map(kkIdOf).filter((id) => kk.has(id));
if (kkLibrary.length) addToPack('zhumbaktar.kk.v2.json', { id: 'zhumbaktar-kk-v2', lang: 'kk', kind: 'step' }, kkLibrary);
const kkZhumbaks = content.tasks.filter((t) => t.lang === 'kk' && t.format === 'zhumbak').map((t) => t.id);
addToPack('zhumbaktar.kk.json', { id: 'zhumbaktar-kk-v1', lang: 'kk', kind: 'library' }, kkZhumbaks);

const ruDiag = readPack('diagnostic.ru.json');
const kkDiag = ruDiag.taskIds.map(kkIdOf);
if (kkDiag.every((id) => kk.has(id))) {
  const file = join(packsDir, 'diagnostic.kk.json');
  const current = readPack('diagnostic.kk.json');
  writeFileSync(file, JSON.stringify({ ...current, taskIds: kkDiag }, null, 2) + '\n');
  console.log('Казахская диагностика: 12 заданий, с математикой.');
}

const routesDir = join(DEFAULT_CONTENT_DIR, 'routes');
for (const route of content.routes.filter((r) => r.lang === 'ru')) {
  const file = join(routesDir, `${route.module === 'math' ? 'math' : 'read'}.kk.json`);
  if (existsSync(file)) continue;
  const taskIds = route.chapters.flatMap((c) => c.steps.flatMap((s) => s.taskIds));
  const missing = taskIds.filter((id) => !kk.has(kkIdOf(id)));
  if (missing.length) {
    console.log(`Маршрут ${route.id}: нет казахских пар для ${missing.length} заданий, маршрут не записан.`);
    continue;
  }
  const titles = route.chapters.flatMap((c) => [c.title, ...c.steps.map((s) => s.title)]);
  const raw = await ask(
    client,
    [
      {
        role: 'system',
        content:
          'Переведи названия глав и шагов учебного маршрута для 7–9 класса с русского на казахский. Коротко, как названия. Верни только JSON {"titles": [...]} в том же порядке и того же количества.',
      },
      { role: 'user', content: JSON.stringify({ titles }) },
    ],
    2_000,
  );
  const parsed = z.object({ titles: z.array(z.string().min(1)) }).safeParse(JSON.parse(raw));
  if (!parsed.success || parsed.data.titles.length !== titles.length) {
    console.log(`Маршрут ${route.id}: перевод названий не подошёл, маршрут не записан.`);
    continue;
  }
  const t = [...parsed.data.titles];
  const kkRoute = Route.parse({
    ...route,
    id: route.id.replace(/-ru$/, '-kk'),
    lang: 'kk',
    chapters: route.chapters.map((c) => ({
      ...c,
      title: t.shift()!,
      steps: c.steps.map((s) => ({ ...s, title: t.shift()!, taskIds: s.taskIds.map(kkIdOf) })),
    })),
  });
  const bad = kkRoute.chapters.flatMap((c) => [c.title, ...c.steps.map((s) => s.title)]).filter((x) => !/[әғқңөұүһі]/i.test(x));
  if (bad.length > 2) console.log(`Маршрут ${kkRoute.id}: проверьте названия без казахских букв: ${bad.join('; ')}`);
  writeFileSync(file, JSON.stringify(kkRoute, null, 2) + '\n');
  console.log(`Маршрут ${kkRoute.id} записан.`);
}

const report = writeReport('translate-rejected', rejected);
console.log(`\nПереведено ${translated.length} из ${todo.length}. Отклонено ${rejected.length}: ${report}`);
