import { AiPlanChoice, MODULES, planTarget, type Lang, type PlanCandidate, type PlanItem, type PlanState, type Skill, type Task } from '@orleu/core';
import type { AiClient, ChatMessage } from './client';
import { TimeoutError, withTimeout } from './grade';
import type { ProcessedEntry } from '../storage';

export const AI_PLAN_TIMEOUT_MS = 8_000;
/** How many of the latest answers the AI sees for the plan. */
export const PLAN_RECENT_ANSWERS = 12;

/**
 * What the AI sees to plan the day: rates and levels by subject, topics with
 * their review dates, the latest answers, what is already done today and the
 * candidates code computed. No student id, name, entry or pack id.
 */
export interface PlanContext {
  lang: Lang;
  slots: number;
  state: PlanState;
  skills: readonly Skill[];
  kept: readonly PlanItem[];
  /** Newest first. */
  recent: readonly ProcessedEntry[];
  pool: readonly Task[];
  suggested: readonly PlanItem[];
}

export type PlanOutcome = { ok: true; choice: AiPlanChoice } | { ok: false; reason: 'invalid_json' | 'invalid_schema' | 'timeout' | 'error' };

const pct = (x: number | null) => (x === null ? null : Math.round(Math.max(0, Math.min(100, x))));

function resultPct(p: ProcessedEntry): number | null {
  if (p.kind === 'closed') return p.score === null ? null : Math.round(Math.max(0, Math.min(1, p.score)) * 100);
  return p.review?.grade ? p.review.grade.score * 10 : null;
}

function describeCandidate(c: PlanCandidate) {
  return {
    id: c.id,
    kind: c.kind,
    subject: c.module,
    title: c.title,
    rate_pct: pct(c.rate),
    ...(c.kind === 'review' ? { overdue_days: c.overdueDays } : {}),
    ...(c.level ? { zhumbak_level: c.level } : {}),
  };
}

export function buildPlanPrompt(ctx: PlanContext): ChatMessage[] {
  const { state } = ctx;
  const tasks = new Map(ctx.pool.map((t) => [t.id, t]));
  const titleOf = new Map(ctx.skills.map((s) => [s.id, s.title]));
  // A topic, step or zhumbak already in the plan is not offered again, under any id.
  const inPlan = new Set(ctx.kept.map(planTarget));
  const offered = state.candidates.filter((c) => !inPlan.has(planTarget(c)));
  const data = {
    slots: ctx.slots,
    subjects: Object.fromEntries(
      MODULES.map((m) => [m, { rate_pct: pct(state.knowledge.subjects[m].rate), understanding: state.knowledge.subjects[m].understanding, level: state.levels[m].level }]),
    ),
    topics: state.spaced.topics.map((t) => ({
      id: t.skillId,
      title: titleOf.get(t.skillId) ?? t.skillId,
      subject: t.module,
      rate_pct: pct(state.knowledge.topics.find((k) => k.skillId === t.skillId)?.rate ?? null),
      due_for_review: t.dueDay !== null && state.spaced.due.some((d) => d.skillId === t.skillId),
      overdue_days: t.overdueDays,
      // FSRS: the chance to recall the topic today (0..1); under SM-2 estimated from the interval.
      recall_today: t.retrievability === null ? null : Math.round(100 * t.retrievability) / 100,
      // BKT: the chance the topic is really known, guessing taken into account.
      p_known: Math.round(100 * (state.bkt.find((b) => b.skillId === t.skillId)?.pKnown ?? 0)) / 100,
    })),
    recent_answers: ctx.recent.map((p) => {
      const task = tasks.get(p.entry.taskId);
      return { format: task?.format ?? null, subject: task?.module ?? null, topics: task?.skillIds ?? [], result_pct: resultPct(p) };
    }),
    kept_today: ctx.kept.map((i) => ({ kind: i.kind, subject: i.module })),
    candidates: offered.map(describeCandidate),
    code_suggestion: ctx.suggested.filter((i) => !ctx.kept.some((k) => k.id === i.id)).map((i) => i.id),
  };
  const lang = ctx.lang === 'kk' ? 'казахском' : 'русском';
  const system = [
    'Ты составляешь план занятий на день по функциональной грамотности (чтение и математика) для ученика 7–9 класса из сельской школы.',
    'Пункты плана уже подготовлены: ты НЕ придумываешь задания, а выбираешь id только из списка candidates.',
    'Виды пунктов: review — повторение темы, срок которого наступил; topic — тренировка слабой темы; step — следующий шаг маршрута по предмету; zhumbak — загадка, охота за ошибками или расследование.',
    'Выбери ровно slots пунктов. Порядок в ответе — порядок в плане.',
    'Правила:',
    '1. Только id из candidates, без повторов.',
    '2. Повторения (review) с наибольшим overdue_days, темы с низким recall_today (риск забыть) и с низким rate_pct важнее остальных.',
    '3. Не больше одного zhumbak за день.',
    '4. Если есть оба предмета, включи хотя бы по одному пункту из каждого.',
    '5. Шаг маршрута (step) держит ученика в движении: включай его, если ученик не застрял на слабых темах.',
    '6. Смотри на recent_answers: после серии ошибок — повторение и тренировка, после серии верных ответов — шаг маршрута и жумбак.',
    '7. p_known — вероятность, что тема действительно освоена (с поправкой на угадывание). Тему с p_known ≥ 0.95 не тренируй, если её повторение не наступило.',
    'kept_today — пункты, которые ученик уже сделал или начал сегодня; они остаются в плане, выбери только остальные. code_suggestion — что выбрал бы алгоритм; можешь согласиться или улучшить.',
    `rationale — одно-два коротких доброжелательных предложения ученику на ${lang} языке: что сегодня в плане и почему.`,
    'В rationale нельзя упоминать уровни, проценты, баллы и любые числа: ученик их не видит.',
    'Верни только JSON-объект ровно с двумя полями: {"itemIds": [id, ...], "rationale": "..."}. Никакого текста вне JSON.',
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify(data) },
  ];
}

export function parsePlanChoice(raw: string): { ok: true; choice: AiPlanChoice } | { ok: false; reason: 'invalid_json' | 'invalid_schema' } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  const parsed = AiPlanChoice.safeParse(data);
  return parsed.success ? { ok: true, choice: parsed.data } : { ok: false, reason: 'invalid_schema' };
}

/** Asks the AI for the day's items. Never writes anything; the caller checks every id (mergePlanChoice). */
export async function choosePlan(ctx: PlanContext, client: AiClient, opts: { timeoutMs?: number } = {}): Promise<PlanOutcome> {
  if (ctx.slots <= 0 || ctx.state.candidates.length === 0) return { ok: false, reason: 'error' };
  try {
    const raw = await withTimeout(opts.timeoutMs ?? AI_PLAN_TIMEOUT_MS, (signal) => client.complete(buildPlanPrompt(ctx), { signal }));
    return parsePlanChoice(raw);
  } catch (err) {
    return { ok: false, reason: err instanceof TimeoutError ? 'timeout' : 'error' };
  }
}
