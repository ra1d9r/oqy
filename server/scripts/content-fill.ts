/**
 * Fills the Russian task base up to a target (development time only):
 *
 *   npm run content:fill -w @orleu/server -- --module math --target 11 --dry
 *   npm run content:fill -w @orleu/server -- --module all --target 11 --lib 2
 *
 * For every skill and level (base / mid / high, the plan's bands) it counts
 * the closed tasks a topic block can draw on and asks DeepSeek for variants
 * of existing tasks until the target is met. Every draft passes the schema
 * and quality rules, then DeepSeek solves it blind (without the key): a
 * different answer or «ambiguous» means it is dropped. The rest get ids and
 * are appended to the content files; rejects go to content/drafts/ (git
 * ignored). `--lib N`: also N zhumbaktar tasks (investigation, riddle, error
 * hunt, maths find-the-error) per format and level, added to the library pack.
 *
 * Options: --module reading|math|all, --target (closed tasks per skill and
 * level, default 11), --lib (default 0), --per (tasks per request, default 4),
 * --concurrency (default 6), --max-calls (default 150), --dry (plan only).
 * Rerunning continues from what is already in the base.
 */
import { parseArgs } from 'node:util';
import { Task, isClosedTask, type ModuleName, type TaskFormat } from '@orleu/core';
import { loadContent } from '../src/content';
import {
  BANDS,
  BAND_NAMES,
  bandOf,
  buildVariantPrompt,
  clampToBand,
  idPrefix,
  nextId,
  norm,
  parseDrafts,
  qualityProblems,
  SKILL_FOCUS,
  type Band,
} from '../src/content-tools';
import { addToPack, appendTasks, ask, blindCheck, mapLimit, realClient, writeReport } from './content-lib';

const { values } = parseArgs({
  options: {
    module: { type: 'string', default: 'all' },
    target: { type: 'string', default: '11' },
    lib: { type: 'string', default: '0' },
    per: { type: 'string', default: '4' },
    concurrency: { type: 'string', default: '6' },
    'max-calls': { type: 'string', default: '150' },
    dry: { type: 'boolean', default: false },
  },
});
const modules: ModuleName[] = values.module === 'all' ? ['reading', 'math'] : [values.module as ModuleName];
if (!modules.every((m) => m === 'reading' || m === 'math')) {
  console.error('--module: reading, math или all');
  process.exit(2);
}
const target = Number(values.target);
const libTarget = Number(values.lib);
const per = Math.max(1, Math.min(6, Number(values.per)));
const concurrency = Math.max(1, Number(values.concurrency));
const maxCalls = Number(values['max-calls']);

/** Formats a topic block draws on, with weights: most of the base stays plain tests. */
const CLOSED_MIX: Record<ModuleName, [TaskFormat, number][]> = {
  reading: [
    ['mcq_text', 3],
    ['find_error', 1],
    ['who_said_what', 1],
  ],
  math: [
    ['numeric', 3],
    ['mcq_text', 2],
    ['math_find_error', 1],
  ],
};
const LIBRARY: Record<ModuleName, TaskFormat[]> = {
  reading: ['investigation', 'riddle', 'error_hunt'],
  math: ['riddle', 'math_find_error'],
};
const SETTINGS = [
  'аул и хозяйство',
  'школа и кружки',
  'магазин и рынок',
  'поездки и расписания',
  'спорт и соревнования',
  'семья и праздники',
  'объявления и инструкции',
  'погода и природа',
  'библиотека и книги',
  'здоровье и питание',
  'коммунальные платежи и счета',
  'урожай и ферма',
];

const { tasks: all, skills } = loadContent();
const ru = all.filter((t) => t.lang === 'ru');
const mid = (b: Band) => (BANDS[b][0] + BANDS[b][1]) / 2;

interface Job {
  kind: 'closed' | 'library';
  base: Task;
  band: Band;
  n: number;
  label: string;
}

const jobs: Job[] = [];
let rotation = 0;
function pickBase(pool: readonly Task[], band: Band): Task | null {
  if (!pool.length) return null;
  const sorted = [...pool].sort((a, b) => Math.abs(a.difficulty - mid(band)) - Math.abs(b.difficulty - mid(band)) || (a.id < b.id ? -1 : 1));
  const near = sorted.slice(0, Math.min(3, sorted.length));
  return near[rotation++ % near.length]!;
}

for (const module of modules) {
  // The library first: maths find-the-error tasks also count as closed tasks of their skill.
  if (libTarget > 0) {
    for (const format of LIBRARY[module]) {
      const pool = ru.filter((t) => t.module === module && t.format === format);
      for (const band of BAND_NAMES) {
        let need = libTarget - pool.filter((t) => bandOf(t.difficulty) === band).length;
        while (need > 0) {
          const base = pickBase(pool, band);
          if (!base) break;
          const n = Math.min(per, need);
          jobs.push({ kind: 'library', base, band, n, label: `${module} ${format} ${band}` });
          need -= n;
        }
      }
    }
  }
  const mix = CLOSED_MIX[module];
  // Interleaved by weight (a, b, a, c, a, b), turning over the whole skill so every level gets every format.
  const weighted: TaskFormat[] = [];
  for (let round = 0; weighted.length < mix.reduce((a, [, w]) => a + w, 0); round++) {
    for (const [f, w] of mix) if (round < w) weighted.push(f);
  }
  for (const skill of skills.filter((s) => s.module === module)) {
    const own = ru.filter((t) => isClosedTask(t) && t.skillIds.includes(skill.id));
    let turn = skill.id.length;
    for (const band of BAND_NAMES) {
      let need = target - own.filter((t) => bandOf(t.difficulty) === band).length;
      while (need > 0) {
        const format = weighted[turn++ % weighted.length]!;
        const pool =
          [
            ru.filter((t) => t.format === format && t.skillIds[0] === skill.id),
            ru.filter((t) => t.format === format && t.skillIds.includes(skill.id)),
            ru.filter((t) => t.format === mix[0]![0] && t.skillIds[0] === skill.id),
          ].find((p) => p.length > 0) ?? [];
        const base = pickBase(pool, band);
        if (!base) break;
        const n = Math.min(format === mix[0]![0] ? per : Math.ceil(per / 2), need);
        jobs.push({ kind: 'closed', base, band, n, label: `${skill.id} ${band} ${base.format}` });
        need -= n;
      }
    }
  }
}

const planned = jobs.reduce((a, j) => a + j.n, 0);
console.log(`Запросов: ${jobs.length}, заданий запрошено: ${planned}`);
for (const j of jobs) console.log(`  ${j.label}: ${j.n} по образцу ${j.base.id}`);
if (values.dry) process.exit(0);
if (jobs.length > maxCalls) {
  console.error(`Больше ${maxCalls} запросов: поднимите --max-calls или уменьшите --target.`);
  process.exit(2);
}

const client = realClient();
const bodies = new Set(all.map((t) => norm(t.body)));
const rejected: { job: string; base: string; problems: string[] }[] = [];
let done = 0;

const results = await mapLimit(jobs, concurrency, async (job, i) => {
  const passed: Task[] = [];
  const sameSkill = ru.filter((t) => t.skillIds[0] === job.base.skillIds[0]).map((t) => t.body.slice(0, 50));
  const avoid = sameSkill.slice(-10);
  const setting = `${SETTINGS[i % SETTINGS.length]}, ${SETTINGS[(i * 5 + 3) % SETTINGS.length]}`;
  const prompt = buildVariantPrompt(job.base, skills, job.n, { band: job.band, avoid });
  prompt[0]!.content += `\nСитуации в этом наборе — в первую очередь: ${setting}. Это подсказка для тебя: не пиши эти слова в тексте задания.`;
  try {
    const raw = await ask(client, prompt, 8_000, 180_000);
    const r = parseDrafts(raw, job.base, bodies, `draft.${i}`);
    for (const x of r.rejected) rejected.push({ job: job.label, base: job.base.id, problems: x.problems });
    for (const draft of r.accepted) {
      const t = Task.parse({ ...draft, difficulty: clampToBand(draft.difficulty, job.band) });
      const skill = `${skills.find((s) => s.id === t.skillIds[0])?.title ?? t.skillIds[0]} — ${SKILL_FOCUS[t.skillIds[0]!] ?? ''}`;
      const verdict = await blindCheck(client, t, { skill, band: job.band });
      if (verdict.ok) passed.push(t);
      else rejected.push({ job: job.label, base: job.base.id, problems: [verdict.reason, t.body.slice(0, 80)] });
    }
  } catch (err) {
    rejected.push({ job: job.label, base: job.base.id, problems: [`ошибка: ${(err as Error).message}`] });
  }
  done++;
  console.log(`[${done}/${jobs.length}] ${job.label}: принято ${passed.length} из ${job.n}`);
  return { job, passed };
});

// Ids and the final duplicate check run in one place, in order.
const taken = new Set(all.map((t) => t.id));
const accepted: Task[] = [];
const library: string[] = [];
for (const { job, passed } of results) {
  for (const draft of passed) {
    const problems = qualityProblems(draft, bodies);
    if (problems.length) {
      rejected.push({ job: job.label, base: job.base.id, problems });
      continue;
    }
    const id = nextId(idPrefix(draft), taken);
    taken.add(id);
    bodies.add(norm(draft.body));
    accepted.push(Task.parse({ ...draft, id, version: 1 }));
    if (job.kind === 'library') library.push(id);
  }
}

if (accepted.length) {
  for (const [file, ids] of appendTasks(accepted)) console.log(`${file}: +${ids.length}`);
  if (library.length) addToPack('zhumbaktar.ru.v2.json', { id: 'zhumbaktar-ru-v2', lang: 'ru', kind: 'step' }, library);
}
const report = writeReport('fill-rejected', rejected);
console.log(`\nПринято ${accepted.length} из ${planned}. Отклонено ${rejected.length}: ${report}`);
console.log('Дальше: npm test, затем просмотр новых заданий глазами.');
