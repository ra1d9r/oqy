import { AiPackChoice, type Lang, type Profile, type Skill, type Task } from '@orleu/core';
import type { AiClient, ChatMessage } from './client';
import { TimeoutError, withTimeout } from './grade';
import type { ProcessedEntry } from '../storage';

export const AI_CHOICE_TIMEOUT_MS = 8_000;
/** How many of the student's latest answers the AI sees. */
export const RECENT_ANSWERS = 12;

/**
 * Everything the AI sees to choose the next pack. Built by code from the
 * profile, the latest answers and the candidates code narrowed down.
 * No student id, name, entry id or pack id: none of them is needed.
 */
export interface ChoiceContext {
  lang: Lang;
  freeSlots: number;
  profile: Profile;
  skills: readonly Skill[];
  recent: readonly ProcessedEntry[];
  /** Tasks of the current pack the student has not answered yet; they stay. */
  kept: readonly Task[];
  candidates: readonly Task[];
  /** The whole task base, to describe recent answers. */
  pool: readonly Task[];
  /** What code would pick on its own, as a hint. */
  suggested: readonly Task[];
  now: Date;
}

export type ChoiceOutcome =
  | { ok: true; choice: AiPackChoice }
  | { ok: false; reason: 'invalid_json' | 'invalid_schema' | 'timeout' | 'error' };

const pct = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 100);
const short = (text: string, max = 90) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function describeTask(t: Task) {
  return { id: t.id, format: t.format, skills: t.skillIds, difficulty_pct: pct(t.difficulty), question: short(t.question) };
}

/** Result of one processed answer as a share 0..100, or null if the AI has not graded it yet. */
function resultPct(p: ProcessedEntry): number | null {
  if (p.kind === 'closed') return p.score === null ? null : pct(p.score);
  return p.review?.grade ? p.review.grade.score * 10 : null;
}

export function buildChoicePrompt(ctx: ChoiceContext): ChatMessage[] {
  const formatOf = new Map(ctx.pool.map((t) => [t.id, t.format]));
  const data = {
    free_slots: ctx.freeSlots,
    skills: ctx.skills.map((s) => {
      const state = ctx.profile.skills.find((x) => x.skillId === s.id);
      return {
        id: s.id,
        title: s.title,
        mastery_pct: state ? pct(state.mastery) : 50,
        uncertainty_pct: state ? pct(state.uncertainty) : 100,
        due_for_review: state ? Date.parse(state.nextReviewAt) <= ctx.now.getTime() : true,
      };
    }),
    // Newest first. Open answers (zhumbak, retelling) were graded by the AI out of 10.
    recent_answers: ctx.recent.map((p) => ({
      task_id: p.entry.taskId,
      format: formatOf.get(p.entry.taskId) ?? null,
      kind: p.kind,
      result_pct: resultPct(p),
    })),
    kept_tasks: ctx.kept.map(describeTask),
    candidates: ctx.candidates.map(describeTask),
    code_suggestion: ctx.suggested.map((t) => t.id),
  };
  const lang = ctx.lang === 'kk' ? 'казахском' : 'русском';
  const system = [
    'Ты подбираешь задания по функциональной грамотности (чтение) для ученика 7–9 класса из сельской школы.',
    'Задания уже есть в базе: ты НЕ придумываешь новые, а выбираешь id только из списка candidates.',
    `Выбери ровно free_slots заданий. Порядок в ответе — порядок, в котором ученик их увидит.`,
    'Правила:',
    '1. Только id из candidates, без повторов. Задания из kept_tasks уже в пакете, их не выбирай.',
    '2. Больше внимания навыкам с низким mastery_pct и навыкам с due_for_review = true.',
    '3. Сложность (difficulty_pct) — немного ниже mastery_pct навыка, чтобы ученик справлялся примерно в двух случаях из трёх.',
    '4. Смотри на recent_answers: если подряд ошибки или низкие оценки за жумбаки (format zhumbak), дай задания полегче по этому навыку; если всё верно — чуть сложнее.',
    '5. Во всём пакете (вместе с kept_tasks) не больше одного открытого задания (format zhumbak или retelling).',
    '6. Чередуй форматы, чтобы пакет не был однообразным.',
    'code_suggestion — что выбрал бы алгоритм; можешь согласиться или улучшить.',
    `rationale — одно-два коротких доброжелательных предложения ученику на ${lang} языке: над чем он поработает и почему.`,
    'В rationale нельзя упоминать сложность, уровни, проценты, баллы и любые числа: ученик их не видит.',
    'Верни только JSON-объект ровно с двумя полями: {"taskIds": [id, ...], "rationale": "..."}. Никакого текста вне JSON.',
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify(data) },
  ];
}

/**
 * The note goes straight to the student, so code drops it if it mentions
 * what the student must not see (levels, difficulty, numbers). The choice
 * itself is still used.
 */
const FORBIDDEN_IN_RATIONALE = /\d|%|сложн|уров|балл|процент|mastery|difficulty|деңгей|күрдел|ұпай|пайыз/iu;

export function safeRationale(text: string): string | undefined {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean && !FORBIDDEN_IN_RATIONALE.test(clean) ? clean : undefined;
}

export function parseChoice(raw: string): { ok: true; choice: AiPackChoice } | { ok: false; reason: 'invalid_json' | 'invalid_schema' } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  const parsed = AiPackChoice.safeParse(data);
  return parsed.success ? { ok: true, choice: parsed.data } : { ok: false, reason: 'invalid_schema' };
}

/**
 * Asks the AI to choose the next tasks. Returns the parsed choice or a
 * failure reason; never writes anywhere and never sees ids outside the
 * context. The caller checks every id against the candidates (mergePackChoice).
 */
export async function chooseTasks(
  ctx: ChoiceContext,
  client: AiClient,
  opts: { timeoutMs?: number } = {},
): Promise<ChoiceOutcome> {
  if (ctx.freeSlots <= 0 || ctx.candidates.length === 0) return { ok: false, reason: 'error' };
  try {
    const raw = await withTimeout(opts.timeoutMs ?? AI_CHOICE_TIMEOUT_MS, (signal) =>
      client.complete(buildChoicePrompt(ctx), { signal }),
    );
    return parseChoice(raw);
  } catch (err) {
    return { ok: false, reason: err instanceof TimeoutError ? 'timeout' : 'error' };
  }
}
