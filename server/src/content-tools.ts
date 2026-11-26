/**
 * Content pipeline (development time only, never at runtime):
 * the AI makes variants of base tasks -> code checks them -> the AI solves
 * every closed one blind (without the key) -> only tasks it solves to the
 * same key go into the base -> a person reviews a sample. Kazakh tasks are
 * translations of Russian ones with the same number, checked the same way.
 *
 * Pure functions here; the scripts in server/scripts do the I/O.
 */
import { z } from 'zod';
import { Task, checkClosedAnswer, isClosedTask, type Answer, type Skill, type TaskFormat } from '@orleu/core';
import type { ChatMessage } from './ai/client';

export const GENERATABLE_FORMATS = [
  'mcq_text',
  'find_error',
  'who_said_what',
  'zhumbak',
  'numeric',
  'math_find_error',
  'riddle',
  'error_hunt',
  'investigation',
] as const;
export type GeneratableFormat = (typeof GENERATABLE_FORMATS)[number];

/** Same limits the content tests enforce on the base. */
export const MAX_BODY_CHARS = 700;
export const MIN_EXPLANATION_CHARS = 30;

/** The Russian reading files the first version of the tools wrote to (kept for the formatting test). */
export const TASK_FILES = {
  mcq_text: 'reading.mcq_text.ru.json',
  find_error: 'reading.find_error.ru.json',
  who_said_what: 'reading.who_said_what.ru.json',
  zhumbak: 'reading.zhumbak.ru.json',
} as const;

/** The content file a task belongs to, by language, subject and format. */
export function taskFileOf(task: Pick<Task, 'lang' | 'module' | 'format'>): string {
  if (task.module === 'math') return `math.${task.lang}.json`;
  switch (task.format) {
    case 'riddle':
    case 'error_hunt':
    case 'investigation':
      return `reading.zhumbaktar.${task.lang}.json`;
    default:
      return `reading.${task.format}.${task.lang}.json`;
  }
}

const SKILL_SHORT: Record<string, string> = {
  'read.comprehension': 'comp',
  'read.locate': 'loc',
  'read.critical': 'crit',
  'math.percent': 'pct',
  'math.equations': 'eq',
  'math.functions': 'fn',
  'math.data': 'dat',
};

/** Prefix of a task id by the naming scheme, e.g. "ru.read.loc", "kk.math.mfe". */
export function idPrefix(task: Pick<Task, 'format' | 'skillIds' | 'lang' | 'module'>): string {
  const subj = task.module === 'math' ? 'math' : 'read';
  switch (task.format) {
    case 'mcq_text':
    case 'numeric': {
      const short = SKILL_SHORT[task.skillIds[0] ?? ''];
      if (!short) throw new Error(`no id prefix for skill ${task.skillIds[0]}`);
      return `${task.lang}.${subj}.${short}`;
    }
    case 'find_error':
      return `${task.lang}.read.fe`;
    case 'who_said_what':
      return `${task.lang}.read.who`;
    case 'zhumbak':
      return `${task.lang}.read.zhumbak`;
    case 'math_find_error':
      return `${task.lang}.math.mfe`;
    case 'riddle':
      return `${task.lang}.${subj}.riddle`;
    case 'error_hunt':
      return `${task.lang}.read.hunt`;
    case 'investigation':
      return `${task.lang}.read.inv`;
    default:
      throw new Error(`format ${task.format} is not generated`);
  }
}

/** Next free id for the prefix: ru.read.loc.011 after ru.read.loc.010. */
export function nextId(prefix: string, taken: ReadonlySet<string>): string {
  let max = 0;
  for (const id of taken) {
    const m = id.startsWith(`${prefix}.`) ? /^(\d{3})$/.exec(id.slice(prefix.length + 1)) : null;
    if (m) max = Math.max(max, Number(m[1]));
  }
  for (let n = max + 1; ; n++) {
    const id = `${prefix}.${String(n).padStart(3, '0')}`;
    if (!taken.has(id)) return id;
  }
}

export const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// Levels: the same bands the plan uses for zhumbaks (zhumbakLevel in core).
// ---------------------------------------------------------------------------

export const BANDS = { base: [0.1, 0.35], mid: [0.4, 0.65], high: [0.7, 0.95] } as const;
export type Band = keyof typeof BANDS;
export const BAND_NAMES = Object.keys(BANDS) as Band[];
export const bandOf = (difficulty: number): Band => (difficulty < 0.4 ? 'base' : difficulty < 0.7 ? 'mid' : 'high');

/** Difficulty kept inside the band, on the 0.05 grid the base uses. */
export function clampToBand(difficulty: number, band: Band): number {
  const [lo, hi] = BANDS[band];
  const d = Math.round(Math.min(hi, Math.max(lo, difficulty)) * 20) / 20;
  return Number(d.toFixed(2));
}

const READING_ONLY: readonly TaskFormat[] = ['find_error', 'who_said_what', 'zhumbak', 'retelling', 'error_hunt', 'investigation'];
const MATH_ONLY: readonly TaskFormat[] = ['numeric', 'math_find_error'];

/**
 * Checks one task against the base rules. Returns problems in Russian
 * (they are printed for the person reviewing); empty means fine.
 */
export function qualityProblems(task: Task, existingBodies: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  const subj = task.module === 'math' ? 'math.' : 'read.';
  if (!task.skillIds.every((s) => s.startsWith(subj))) problems.push('навыки не из предмета задания');
  if (task.module === 'math' && READING_ONLY.includes(task.format)) problems.push('формат только для чтения');
  if (task.module === 'reading' && MATH_ONLY.includes(task.format)) problems.push('формат только для математики');
  if (task.body.length > MAX_BODY_CHARS) problems.push(`текст длиннее ${MAX_BODY_CHARS} знаков`);
  if (task.explanation.length < MIN_EXPLANATION_CHARS) problems.push('слишком короткий разбор');
  if (existingBodies.has(norm(task.body))) problems.push('такой текст уже есть в базе');
  if ('options' in task) {
    const texts = task.options.map((o) => norm(o.text));
    if (new Set(texts).size !== texts.length) problems.push('варианты повторяются');
    if (task.format === 'mcq_text' && task.options.length !== 4) problems.push('в тесте должно быть 4 варианта');
  }
  if ((task.format === 'zhumbak' || task.format === 'investigation') && task.rubric.criteria.length < 3) problems.push('в рубрике меньше трёх критериев');
  if (task.format === 'numeric') {
    if (Math.abs(task.answer) >= 10_000_000) problems.push('ответ слишком большой для ввода');
    if (task.tolerance >= Math.max(1, Math.abs(task.answer)) * 0.05) problems.push('слишком большой допуск');
    // A student types the answer: whole numbers or at most three decimals (0,625), and a whole answer is exact.
    if (Math.abs(task.answer * 1000 - Math.round(task.answer * 1000)) > 1e-6) problems.push('ответ с больше чем тремя знаками после запятой');
    if (Number.isInteger(task.answer) && task.tolerance > 0) problems.push('допуск у целого ответа');
    if (task.answer === 0) problems.push('ответ ноль');
  }
  if (task.format === 'riddle' && task.facts.length < 2) problems.push('в загадке меньше двух фактов');
  if (task.format === 'error_hunt' && task.options.length < 4) problems.push('в тексте меньше четырёх предложений');
  if (task.format === 'investigation' && task.suspects.length < 3) problems.push('меньше трёх подозреваемых');
  if (task.lang === 'kk') problems.push(...kazakhProblems(task));
  return problems;
}

/** Every human-readable string of a task (what a translation must cover). */
export function textsOf(task: Task): string[] {
  const out = [task.body, task.question, task.explanation];
  if ('options' in task) out.push(...task.options.map((o) => o.text));
  if ('rubric' in task) out.push(...task.rubric.criteria);
  if (task.format === 'riddle') out.push(...task.facts, ...task.hints);
  if (task.format === 'investigation') out.push(task.title, ...task.suspects.flatMap((s) => [s.role, ...s.testimony]));
  if (task.format === 'numeric' && task.unit) out.push(task.unit);
  return out;
}

const RUSSIAN_WORDS = /(^|[\s«(])(что|это|как|его|она|они|или|если|потому|был|была|на)([\s,.»)]|$)/i;

/** The same checks the Kazakh content test makes: Kazakh letters, no Russian words left. */
export function kazakhProblems(task: Task): string[] {
  const text = textsOf(task).join(' ');
  const problems: string[] = [];
  if (!/[әғқңөұүһі]/i.test(text)) problems.push('нет казахских букв');
  const m = RUSSIAN_WORDS.exec(text);
  if (m) problems.push(`осталось русское слово «${m[2]}»`);
  return problems;
}

/** What the model must return: tasks without id and version (code assigns them). */
const DraftShape = z.object({ tasks: z.array(z.record(z.string(), z.unknown())).min(1).max(10) });

export interface DraftResult {
  accepted: Task[];
  rejected: { index: number; problems: string[] }[];
}

/**
 * Parses the model's reply into draft tasks. Each draft gets a temporary id
 * and version 1, is validated by the shared Task schema (strict: unknown
 * fields fail), must keep the base's format, skills and language, and must
 * pass the quality rules. Nothing is trusted from the model as is.
 */
export function parseDrafts(raw: string, base: Task, existingBodies: ReadonlySet<string>, draftPrefix: string): DraftResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { accepted: [], rejected: [{ index: -1, problems: ['ответ не JSON'] }] };
  }
  const shape = DraftShape.safeParse(data);
  if (!shape.success) return { accepted: [], rejected: [{ index: -1, problems: ['нет массива tasks'] }] };

  const accepted: Task[] = [];
  const rejected: DraftResult['rejected'] = [];
  const bodies = new Set(existingBodies);
  shape.data.tasks.forEach((candidate, index) => {
    const { id: _id, version: _version, ...rest } = candidate;
    const parsed = Task.safeParse({ ...rest, id: `${draftPrefix}.${index + 1}`, version: 1 });
    if (!parsed.success) {
      rejected.push({ index, problems: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join('.') || '(задание)'}: ${i.message}`) });
      return;
    }
    const task = parsed.data;
    const problems = qualityProblems(task, bodies);
    if (task.format !== base.format) problems.push(`формат ${task.format}, а нужен ${base.format}`);
    if (task.lang !== base.lang) problems.push('язык не совпадает с исходным заданием');
    if (task.module !== base.module) problems.push('предмет не совпадает с исходным заданием');
    if (task.skillIds.join() !== base.skillIds.join()) problems.push('навыки не совпадают с исходным заданием');
    if (problems.length > 0) {
      rejected.push({ index, problems });
      return;
    }
    bodies.add(norm(task.body));
    accepted.push(task);
  });
  return { accepted, rejected };
}

/** What a skill trains: tasks must need exactly this, not plain arithmetic or another skill. */
export const SKILL_FOCUS: Record<string, string> = {
  'read.comprehension': 'понять смысл: главная мысль, причина и следствие, вывод из прочитанного, смысл слова по контексту',
  'read.locate': 'найти нужные сведения в тексте, объявлении, таблице или расписании и сопоставить их',
  'read.critical': 'оценить текст: факт или мнение, достоверность, чего не хватает для вывода, цель автора, реклама',
  'math.percent': 'проценты и доли: процент от числа, число по проценту, изменение в процентах, скидки, части целого',
  'math.equations': 'составить и решить уравнение по ситуации (неизвестное обозначают буквой); не просто арифметика в одно действие',
  'math.functions': 'зависимость величин: формула, таблица значений, график, скорость изменения, тарифы с порогом, прогноз по закономерности',
  'math.data': 'данные и вероятность: таблицы и диаграммы, среднее, медиана, мода, размах, вероятность события',
};

const BAND_TEXT: Record<Band, string> = {
  base: 'базовый: один шаг, нужное прямо в тексте, без ловушек',
  mid: 'средний: два шага, нужно сопоставить две части текста или данных',
  high: 'продвинутый: несколько шагов, скрытый вывод, есть лишние или отвлекающие данные',
};

const FORMAT_RULES: Partial<Record<TaskFormat, string>> = {
  mcq_text: 'Ровно 4 варианта (id a, b, c, d). Неверные варианты правдоподобны (типичные ошибки ученика), но опровергаются текстом или расчётом.',
  who_said_what: 'В тексте говорят несколько людей; вопрос — кто сказал или думает определённое. Варианты — имена.',
  find_error: 'body — исходный текст. options — предложения пересказа (id s1, s2, …), ровно одно противоречит тексту; errorLocation — его id.',
  numeric: 'Ответ — одно число (answer), без единиц; unit — короткая единица («₸», «км», «%», «чел.»). tolerance 0, если ответ целый; иначе не больше 1 % от ответа. Перепроверь расчёт дважды.',
  math_find_error: 'body — условие. options — строки решения ученика (id s1, s2, …), ровно одна строка ошибочна (типичная ошибка), остальные верны с учётом предыдущих; errorLocation — id ошибочной строки.',
  riddle: 'facts — 2–4 пронумерованных факта (можно один лишний), hints — ровно 3 подсказки от общей к почти ответу, options — 4 варианта, один верный; ответ однозначно выводится из фактов.',
  error_hunt: 'body — справка (верные сведения). options — 5–7 предложений текста ученика (id s1, …). errors — неверные предложения с типом: fact (противоречит справке) или logic (ошибка рассуждения). Часть предложений верна.',
  investigation: 'title — название дела. body — что случилось и проверенные факты. suspects — 3 подозреваемых (id a, b, c) с именем, ролью и показаниями (2–5 предложений). Ровно один (culprit) противоречит проверенным фактам или сам себе. rubric — 4 критерия оценки обоснования.',
  zhumbak: 'Открытое задание: ученик пишет ответ своими словами. rubric — 3–4 критерия, по которым можно оценить ответ.',
};

/** Prompt for variants of one base task. Only content goes in, no student data exists here. */
export function buildVariantPrompt(
  base: Task,
  skills: readonly Skill[],
  count: number,
  opts: { band?: Band; avoid?: readonly string[] } = {},
): ChatMessage[] {
  const { id: _id, version: _version, ...example } = base;
  const skillTitles = base.skillIds.map((id) => skills.find((s) => s.id === id)?.title ?? id).join(', ');
  const math = base.module === 'math';
  const lines = [
    math
      ? 'Ты методист по математической грамотности для учеников 7–9 классов Казахстана, в первую очередь сельских школ.'
      : 'Ты методист по функциональной грамотности (чтение) для учеников 7–9 классов Казахстана, в первую очередь сельских школ.',
    `Сделай ${count} новых заданий по образцу. Это варианты, а не копии: каждое — новая жизненная ситуация (аул, школа, семья, ферма, магазин, объявления, расписания, письма, таблицы, поездки, спорт), новые имена (казахские и русские), тот же формат и тот же навык (${skillTitles}). Ситуации в разных заданиях не повторяются.`,
    'Требования:',
    '- Поля и их смысл — как в образце. Не добавляй других полей. Поля id и version не пиши. lang, module, format и skillIds — как в образце.',
    `- Текст (body) не длиннее ${MAX_BODY_CHARS - 100} знаков, простыми предложениями: задание проверяет ${math ? 'математику, а не чтение длинных текстов' : 'чтение, а не словарный запас'}.`,
    '- Ровно один верный ответ, и он однозначно следует из текста. Если сомневаешься в однозначности — переделай задание.',
    '- Верный вариант стоит на разных позициях в разных заданиях.',
    `- explanation (не короче ${MIN_EXPLANATION_CHARS} знаков) объясняет, почему ответ верен${math ? ', с расчётом по шагам' : ', со ссылкой на слова текста'}.`,
  ];
  const focus = base.skillIds.map((id) => SKILL_FOCUS[id]).filter(Boolean);
  if (focus.length) lines.push(`- Задание должно требовать именно этого навыка: ${focus.join('; ')}. Задание на простой счёт или на другой навык не подходит.`);
  if (math) lines.push('- Числа удобные: ответ целый или с одним-двумя знаками после запятой, без округлений в условии и ответе. Ответ не ноль. Проверь каждое действие расчёта.');
  const rule = FORMAT_RULES[base.format];
  if (rule) lines.push(`- Формат ${base.format}: ${rule}`);
  if (opts.band) {
    const [lo, hi] = BANDS[opts.band];
    lines.push(`- Уровень ${BAND_TEXT[opts.band]}. difficulty (0..1) от ${lo} до ${hi}, у разных заданий разная.`);
  } else {
    lines.push('- Сложность (difficulty, 0..1) — близко к образцу, можно чуть легче или чуть сложнее.');
  }
  lines.push('- Никаких реальных брендов, политики, насилия, тем не для школьников. Не переписывай учебники и опубликованные задания PISA.');
  if (opts.avoid?.length) lines.push(`- Эти ситуации уже есть в базе, не повторяй их: ${opts.avoid.map((a) => `«${a}»`).join('; ')}.`);
  lines.push('Верни только JSON: {"tasks": [ ... ]}. Никакого текста вне JSON.');
  return [
    { role: 'system', content: lines.join('\n') },
    { role: 'user', content: JSON.stringify({ example }) },
  ];
}

// ---------------------------------------------------------------------------
// Blind solving: the model answers without the key; a different answer, or
// the model calling the task ambiguous, means the task does not go in.
// ---------------------------------------------------------------------------

/** What the student sees: everything but the key and the explanation. */
export function studentView(task: Task): Record<string, unknown> {
  const view: Record<string, unknown> = { format: task.format, body: task.body, question: task.question };
  if ('options' in task) view.options = task.options;
  if (task.format === 'riddle') Object.assign(view, { facts: task.facts, hints: task.hints });
  if (task.format === 'numeric' && task.unit) view.unit = task.unit;
  if (task.format === 'investigation') Object.assign(view, { title: task.title, suspects: task.suspects });
  return view;
}

const ANSWER_SHAPE: Partial<Record<TaskFormat, string>> = {
  mcq_text: '"answer": id выбранного варианта (строка)',
  who_said_what: '"answer": id выбранного варианта (строка)',
  riddle: '"answer": id выбранного варианта (строка)',
  find_error: '"answer": id предложения с ошибкой (строка)',
  math_find_error: '"answer": id строки решения с ошибкой (строка)',
  numeric: '"answer": число (без единиц)',
  error_hunt: '"answer": массив id всех неверных предложений',
  investigation: '"answer": id виновного подозреваемого (строка)',
};

/** True when the blind check applies: closed tasks and the culprit of an investigation. */
export const isBlindCheckable = (task: Task) => isClosedTask(task) || task.format === 'investigation';

/** For new tasks: also judge whether the task trains the skill and sits at the level asked for. */
export interface BlindJudge {
  skill: string;
  band: Band;
}

export function buildBlindPrompt(task: Task, judge?: BlindJudge): ChatMessage[] {
  const shape = ANSWER_SHAPE[task.format];
  if (!shape) throw new Error(`format ${task.format} has no blind check`);
  const lines = [
    'Ты — сильный ученик 9 класса. Реши задание сам, внимательно, только по данным задания.',
    'Потом честно оцени задание: однозначен ли верный ответ? Если подходят два ответа, ни один не подходит, данных не хватает или в условии ошибка — unique: false.',
  ];
  let extra = '';
  if (judge) {
    lines.push(
      `Ещё оцени как методист: требует ли задание навыка «${judge.skill}» (skillFit: false, если это простой счёт или другой навык), и его уровень: base — один шаг, mid — два шага, high — несколько шагов или скрытый вывод.`,
    );
    extra = ', "skillFit": true или false, "level": "base" | "mid" | "high"';
  }
  lines.push(`Верни только JSON: {"reasoning": "кратко, 1–4 предложения", ${shape}, "unique": true или false, "issue": "что не так, если unique false, иначе пустая строка"${extra}}.`);
  const system = lines.join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify(studentView(task)) },
  ];
}

const BlindReply = z.object({
  answer: z.union([z.string(), z.number(), z.array(z.string())]),
  unique: z.boolean(),
  issue: z.string().optional(),
  reasoning: z.string().optional(),
  skillFit: z.boolean().optional(),
  level: z.enum(['base', 'mid', 'high']).optional(),
});

export interface BlindVerdict {
  ok: boolean;
  reason: string;
}

/**
 * Compares the model's blind answer with the key. With a judge, a task that
 * does not train the skill, or is two levels off (base asked, high judged),
 * fails too.
 */
export function blindVerdict(task: Task, raw: string, judge?: BlindJudge): BlindVerdict {
  const verdict = blindAnswerVerdict(task, raw);
  if (!verdict.ok || !judge) return verdict;
  const reply = BlindReply.parse(JSON.parse(raw));
  if (reply.skillFit === false) return { ok: false, reason: `не тренирует навык «${judge.skill}»` };
  if (reply.level && Math.abs(BAND_NAMES.indexOf(reply.level) - BAND_NAMES.indexOf(judge.band)) > 1) {
    return { ok: false, reason: `уровень ${reply.level}, а нужен ${judge.band}` };
  }
  return verdict;
}

function blindAnswerVerdict(task: Task, raw: string): BlindVerdict {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'слепое решение: ответ не JSON' };
  }
  const reply = BlindReply.safeParse(data);
  if (!reply.success) return { ok: false, reason: 'слепое решение: неверная форма ответа' };
  const { answer, unique, issue } = reply.data;
  if (!unique) return { ok: false, reason: `неоднозначно: ${issue || 'без пояснения'}` };

  if (task.format === 'investigation') {
    return answer === task.culprit ? { ok: true, reason: '' } : { ok: false, reason: `слепо выбран ${String(answer)}, а виновен ${task.culprit}` };
  }
  if (!isClosedTask(task)) return { ok: true, reason: '' };
  let given: Answer | null = null;
  switch (task.format) {
    case 'mcq_text':
    case 'who_said_what':
    case 'riddle':
      if (typeof answer === 'string') given = { type: 'choice', optionId: answer };
      break;
    case 'find_error':
    case 'math_find_error':
      if (typeof answer === 'string') given = { type: 'error_ref', location: answer };
      break;
    case 'numeric': {
      const value = typeof answer === 'number' ? answer : Number(String(answer).replace(',', '.').replace(/\s/g, ''));
      if (Number.isFinite(value)) given = { type: 'number', value };
      break;
    }
    case 'error_hunt':
      if (Array.isArray(answer)) given = { type: 'error_set', locations: [...new Set(answer)] };
      break;
  }
  if (!given) return { ok: false, reason: 'слепое решение: ответ не той формы' };
  const result = checkClosedAnswer(task, given);
  if (result.score === result.maxScore && (given.type !== 'error_set' || given.locations.length === result.maxScore)) return { ok: true, reason: '' };
  return { ok: false, reason: `слепое решение ${JSON.stringify(answer)} не совпало с ключом` };
}

// ---------------------------------------------------------------------------
// Translation to Kazakh: the model translates the text, code keeps the
// structure (ids, key, numbers, difficulty) from the Russian original.
// ---------------------------------------------------------------------------

/** The Kazakh twin id: ru.read.comp.012 -> kk.read.comp.012. */
export const kkIdOf = (ruId: string) => ruId.replace(/^ru\./, 'kk.');

export function buildTranslatePrompt(task: Task): ChatMessage[] {
  const { id: _id, version: _version, ...rest } = task;
  const system = [
    'Ты переводчик и методист. Переведи школьное задание с русского на казахский язык (литературный, понятный ученику 7–9 класса сельской школы).',
    'Правила:',
    '- Верни тот же JSON с теми же полями и тем же порядком элементов массивов. Переводи только текст для ученика: body, question, explanation, тексты вариантов, facts, hints, критерии rubric, title, role и testimony подозреваемых, unit.',
    '- Не меняй: format, module, skillIds, difficulty, все id (вариантов, подозреваемых, ошибок), answerKey, errorLocation, errors, culprit, answer, tolerance. Числа и расчёты оставь теми же.',
    '- lang поставь "kk". Имена людей оставь (казахские имена пиши по-казахски). Единицы: «₸», «км», «%», «адам» вместо «чел.».',
    '- Смысл, факты и подсказки — ровно как в оригинале: верный ответ должен остаться верным, неверные — неверными. Ни одного русского слова в тексте.',
    'Верни только JSON: {"task": { ... }}.',
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify({ task: rest }) },
  ];
}

const numbersOf = (texts: readonly string[]) =>
  texts
    .join(' ')
    .replace(/(\d)[\s ](?=\d{3}\b)/g, '$1')
    .match(/\d+(?:[.,]\d+)?/g)
    ?.map((n) => n.replace(',', '.'))
    .sort() ?? [];

/**
 * The translation has no number the original lacks, and keeps every number
 * above 10. Small ones may become words («бес рет», «алтыншы»): Kazakh
 * writes them so, and the blind check still verifies the answer.
 */
export function sameNumbers(original: readonly string[], translated: readonly string[]): boolean {
  const left = [...original];
  for (const n of translated) {
    const i = left.indexOf(n);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return left.every((n) => Number(n) <= 10);
}

/** Structural facts a translation must keep (what the Kazakh content test compares, and more). */
export function structureOf(task: Task): unknown {
  return {
    format: task.format,
    module: task.module,
    skillIds: task.skillIds,
    difficulty: task.difficulty,
    options: 'options' in task ? task.options.map((o) => o.id) : null,
    key: 'answerKey' in task ? task.answerKey : 'errorLocation' in task ? task.errorLocation : null,
    criteria: 'rubric' in task ? task.rubric.criteria.length : null,
    answer: task.format === 'numeric' ? [task.answer, task.tolerance] : null,
    facts: task.format === 'riddle' ? [task.facts.length, task.hints.length] : null,
    errors: task.format === 'error_hunt' ? task.errors : null,
    suspects: task.format === 'investigation' ? [task.culprit, ...task.suspects.map((s) => `${s.id}:${s.testimony.length}`)] : null,
  };
}

/** Parses a translation; the structure comes from the original, only the text from the model. */
export function parseTranslation(raw: string, original: Task): { task: Task | null; problems: string[] } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { task: null, problems: ['ответ не JSON'] };
  }
  const shape = z.object({ task: z.record(z.string(), z.unknown()) }).safeParse(data);
  if (!shape.success) return { task: null, problems: ['нет объекта task'] };
  const t = shape.data.task;
  const keep: Record<string, unknown> = {
    id: kkIdOf(original.id),
    lang: 'kk',
    module: original.module,
    format: original.format,
    skillIds: original.skillIds,
    difficulty: original.difficulty,
    version: 1,
  };
  for (const k of ['answerKey', 'errorLocation', 'errors', 'culprit', 'answer', 'tolerance'] as const) {
    if (k in original) keep[k] = (original as Record<string, unknown>)[k];
  }
  const parsed = Task.safeParse({ ...t, ...keep });
  if (!parsed.success) return { task: null, problems: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join('.') || '(задание)'}: ${i.message}`) };
  const task = parsed.data;
  const problems: string[] = [];
  if (JSON.stringify(structureOf(task)) !== JSON.stringify(structureOf(original))) problems.push('структура не совпадает с оригиналом');
  if (!sameNumbers(numbersOf(textsOf(original)), numbersOf(textsOf(task)))) problems.push('числа в тексте не совпадают с оригиналом');
  problems.push(...qualityProblems(task, new Set()));
  return { task: problems.length ? null : task, problems };
}

// ---------------------------------------------------------------------------
// Writing content files
// ---------------------------------------------------------------------------

/** Field order used in the content files (zod output has its own order). */
const FIELD_ORDER = [
  'id',
  'lang',
  'module',
  'format',
  'skillIds',
  'difficulty',
  'title',
  'body',
  'question',
  'facts',
  'hints',
  'options',
  'answerKey',
  'errorLocation',
  'errors',
  'suspects',
  'culprit',
  'answer',
  'tolerance',
  'unit',
  'rubric',
  'explanation',
  'version',
];

export function orderFields(task: Task): Record<string, unknown> {
  const src = task as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of FIELD_ORDER) if (key in src) out[key] = src[key];
  for (const key of Object.keys(src)) if (!(key in out)) out[key] = src[key];
  return out;
}

/** True when the file's text is exactly what JSON.stringify(indent 2) gives. */
function isPlainIndent(raw: string): boolean {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2) + '\n' === raw;
  } catch {
    return false;
  }
}

/** The compact style used by some content files: short arrays and options on one line. */
function compactTask(task: Task): string {
  return JSON.stringify(orderFields(task), null, 2)
    .replace(/"skillIds": \[\n\s+([^\]]*?)\n\s+\]/g, (_m, inner: string) => `"skillIds": [${inner.replace(/,\n\s+/g, ', ')}]`)
    .replace(/\{\n\s+"id": ("[^"]*"),\n\s+"text": ("(?:[^"\\]|\\.)*")\n\s+\}/g, '{ "id": $1, "text": $2 }');
}

/**
 * Serialises a content file in the style it already has and with the usual
 * field order, so a diff shows only the added tasks.
 */
export function formatTaskFile(existingRaw: string, tasks: readonly Task[]): string {
  if (isPlainIndent(existingRaw)) return JSON.stringify(tasks.map(orderFields), null, 2) + '\n';
  const body = tasks.map((t) => '  ' + compactTask(t).replace(/\n/g, '\n  ')).join(',\n');
  return `[\n${body}\n]\n`;
}

/**
 * Appends tasks to a content file without touching the text of the tasks
 * already there (files differ in style). `existingRaw` null: a new file.
 */
export function appendToTaskFile(existingRaw: string | null, added: readonly Task[]): string {
  const items = added.map((t) => '  ' + JSON.stringify(orderFields(t), null, 2).replace(/\n/g, '\n  ')).join(',\n');
  if (existingRaw === null || existingRaw.trim() === '[]') return `[\n${items}\n]\n`;
  // A file in one of the two styles formatTaskFile writes keeps that style for the new tasks too.
  const existing = z.array(Task).parse(JSON.parse(existingRaw));
  if (formatTaskFile(existingRaw, existing) === existingRaw) return formatTaskFile(existingRaw, [...existing, ...added]);
  const end = existingRaw.lastIndexOf(']');
  const head = existingRaw.slice(0, end).replace(/\s*$/, '');
  return `${head},\n${items}\n]\n`;
}

/**
 * Removes one task object from a content file's text, keeping the rest of
 * the text as is. Null when the id is not in the file.
 */
export function removeFromTaskFile(raw: string, id: string): string | null {
  const at = raw.indexOf(`"id": "${id}"`);
  if (at < 0) return null;
  const start = raw.lastIndexOf('{', at);
  // Walk to the matching brace, skipping strings.
  let depth = 0;
  let end = -1;
  for (let i = start, inStr = false; i < raw.length; i++) {
    const c = raw[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      end = i + 1;
      break;
    }
  }
  if (end < 0) return null;
  const lineStart = raw.lastIndexOf('\n', start) + 1;
  const indent = raw.slice(lineStart, start);
  const before = raw.slice(0, lineStart);
  const after = raw.slice(end);
  // Not the last item: drop the comma after it, the next item takes its place.
  const comma = /^\s*,\s*/.exec(after);
  if (comma) return `${before}${indent}${after.slice(comma[0].length)}`;
  // The last item: drop the comma before it.
  return `${before.replace(/,\s*$/, '')}${after}`;
}

export function isGeneratable(format: TaskFormat): format is GeneratableFormat {
  return (GENERATABLE_FORMATS as readonly string[]).includes(format);
}
