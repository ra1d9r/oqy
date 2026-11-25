/**
 * Content pipeline (development time only, never at runtime):
 * the AI makes variants of base tasks -> code checks them -> drafts ->
 * a person reviews a sample -> accept assigns ids and adds them to the base.
 *
 * Pure functions here; the scripts in server/scripts do the I/O.
 */
import { z } from 'zod';
import { Task, isClosedTask, type Skill, type TaskFormat } from '@orleu/core';
import type { ChatMessage } from './ai/client';

export const GENERATABLE_FORMATS = ['mcq_text', 'find_error', 'who_said_what', 'zhumbak'] as const;
export type GeneratableFormat = (typeof GENERATABLE_FORMATS)[number];

/** Same limits the content tests enforce on the base. */
export const MAX_BODY_CHARS = 700;
export const MIN_EXPLANATION_CHARS = 30;

/** Content files by format: one array of tasks per file. */
export const TASK_FILES: Record<GeneratableFormat, string> = {
  mcq_text: 'reading.mcq_text.ru.json',
  find_error: 'reading.find_error.ru.json',
  who_said_what: 'reading.who_said_what.ru.json',
  zhumbak: 'reading.zhumbak.ru.json',
};

const SKILL_SHORT: Record<string, string> = {
  'read.comprehension': 'comp',
  'read.locate': 'loc',
  'read.critical': 'crit',
};

/** Prefix of a task id by the naming scheme, e.g. "ru.read.loc", "ru.read.fe". */
export function idPrefix(task: Pick<Task, 'format' | 'skillIds' | 'lang'>): string {
  switch (task.format) {
    case 'mcq_text': {
      const short = SKILL_SHORT[task.skillIds[0] ?? ''];
      if (!short) throw new Error(`no id prefix for skill ${task.skillIds[0]}`);
      return `${task.lang}.read.${short}`;
    }
    case 'find_error':
      return `${task.lang}.read.fe`;
    case 'who_said_what':
      return `${task.lang}.read.who`;
    case 'zhumbak':
      return `${task.lang}.read.zhumbak`;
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

const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Checks one task against the base rules. Returns problems in Russian
 * (they are printed for the person reviewing); empty means fine.
 */
export function qualityProblems(task: Task, existingBodies: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  if (task.lang !== 'ru') problems.push('язык не ru');
  if (task.module !== 'reading') problems.push('модуль не reading');
  if (task.body.length > MAX_BODY_CHARS) problems.push(`текст длиннее ${MAX_BODY_CHARS} знаков`);
  if (task.explanation.length < MIN_EXPLANATION_CHARS) problems.push('слишком короткий разбор');
  if (existingBodies.has(norm(task.body))) problems.push('такой текст уже есть в базе');
  if ('options' in task) {
    const texts = task.options.map((o) => norm(o.text));
    if (new Set(texts).size !== texts.length) problems.push('варианты повторяются');
    if (task.format === 'mcq_text' && task.options.length !== 4) problems.push('в тесте должно быть 4 варианта');
  }
  if (!isClosedTask(task) && task.rubric.criteria.length < 3) problems.push('в рубрике меньше трёх критериев');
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

/** Prompt for variants of one base task. Only content goes in, no student data exists here. */
export function buildVariantPrompt(base: Task, skills: readonly Skill[], count: number): ChatMessage[] {
  const { id: _id, version: _version, ...example } = base;
  const skillTitles = base.skillIds.map((id) => skills.find((s) => s.id === id)?.title ?? id).join(', ');
  const system = [
    'Ты методист по функциональной грамотности (чтение) для учеников 7–9 классов Казахстана, в первую очередь сельских школ.',
    `Сделай ${count} новых заданий по образцу. Это варианты, а не копии: новая жизненная ситуация (аул, школа, семья, ферма, объявления, расписания, письма, таблицы, реклама), новые имена (казахские и русские), тот же формат и тот же навык (${skillTitles}).`,
    'Требования:',
    `- Поля и их смысл — как в образце. Не добавляй других полей. Поля id и version не пиши.`,
    `- Текст (body) не длиннее ${MAX_BODY_CHARS} знаков, простыми предложениями, без сложных слов: задание проверяет чтение, а не словарный запас.`,
    '- Ровно один верный ответ, и он однозначно следует из текста. Неверные варианты правдоподобны, но опровергаются текстом.',
    '- Верный вариант стоит на разных позициях, не всегда на одной.',
    '- explanation объясняет, почему верный ответ верен, со ссылкой на слова текста.',
    '- Сложность (difficulty, 0..1) — близко к образцу, можно чуть легче или чуть сложнее.',
    '- Никаких реальных брендов, политики, насилия, тем не для школьников. Не переписывай учебники и опубликованные задания PISA.',
    'Верни только JSON: {"tasks": [ ... ]}. Никакого текста вне JSON.',
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify({ example }) },
  ];
}

/** Field order used in the content files (zod output has its own order). */
const FIELD_ORDER = ['id', 'lang', 'module', 'format', 'skillIds', 'difficulty', 'body', 'question', 'options', 'answerKey', 'errorLocation', 'rubric', 'explanation', 'version'];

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

export function isGeneratable(format: TaskFormat): format is GeneratableFormat {
  return (GENERATABLE_FORMATS as readonly string[]).includes(format);
}
