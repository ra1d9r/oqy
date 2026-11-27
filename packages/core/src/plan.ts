import { isClosedTask, type AnswerLogEntry, type DailyPlan, type Lang, type ModuleName, type PlanItem, type Review, type Skill, type Task, MAX_PLAN_SIZE } from './contracts';
import { KNOWLEDGE, MODULES, knowledgeOf, type Knowledge } from './knowledge';
import { maxOfPool, routeProgress, type Route } from './routes';
import { reviewPack, reviewPackId, reviewTasks, spacedReviewOf, type SpacedReview } from './spaced';
import { localDay, type DayNumber, type DayOf } from './stats';
import { bktOf, type TopicBkt } from './methods';

/**
 * The plan of the day (stage 4): four items picked from candidates code
 * computes. The AI chooses among them on the server; code checks every id
 * and falls back to its own choice. The same code runs on the device, so a
 * plan exists offline too.
 *
 * Candidates:
 * - every topic with tasks left today, priority (100 − rate) × (1 + overdue),
 *   where overdue = 0 if the SM-2 date has not come, else days past it + 1;
 *   a due topic is a «review», the rest «topic» practice;
 * - the current step of each route, priority 100 − subject rate;
 * - up to two new zhumbaks per subject, nearest to the subject level.
 *
 * Code plan: the top topic, the step of the weaker subject, one zhumbak,
 * then the rest by priority; never more than one zhumbak.
 *
 * Rebuilt on new data, but items done or started today stay: only the
 * free slots are chosen again, so progress «N из 4» never goes back and a
 * review half done does not vanish because its first answer moved its date.
 */
export const PLAN_SIZE = 4;
/** Daily goals of the first version (items in the plan): still valid in saved settings. */
export const DAILY_GOALS = [2, 4, 6] as const;
/** Items in the plan of the day: 1 to MAX_PLAN_SIZE (see contracts). */
export type DailyGoal = number;

/** Minutes a day the student chooses at the first start (12.10); the plan and the course are cut to them. */
export const DAILY_MINUTES = [5, 10, 15, 30, 45, 60] as const;
export type DailyMinutes = (typeof DAILY_MINUTES)[number];
/** About how long one item of the plan takes: a step or a topic of 3–4 tasks. */
export const MINUTES_PER_ITEM = 5;

/** Items in the plan of the day for a time budget: one per 5 minutes, at most MAX_PLAN_SIZE. */
export function goalForMinutes(minutes: number): DailyGoal {
  return Math.max(1, Math.min(MAX_PLAN_SIZE, Math.round(minutes / MINUTES_PER_ITEM)));
}
/** The size a plan was built for: plans made before the goal had PLAN_SIZE. */
export const planSizeOf = (plan: Pick<DailyPlan, 'size'>) => plan.size ?? PLAN_SIZE;
export const MAX_ZHUMBAK_IN_PLAN = 1;
/** Kazakhstan, one zone since 2024: the server's day when the client does not send its offset. */
export const DEFAULT_TZ_OFFSET_MINUTES = 300;

/** Local day of a fixed UTC offset in minutes (the device's, sent with the sync). */
export const dayAtOffset =
  (minutes: number): DayOf =>
  (at) =>
    Math.floor((at.getTime() + minutes * 60_000) / 86_400_000);

// ---------------------------------------------------------------------------
// Levels
// ---------------------------------------------------------------------------

export type SubjectLevel = 'base' | 'mid' | 'high';
export const LEVELS: readonly SubjectLevel[] = ['base', 'mid', 'high'];
/**
 * A subject level follows its rate: at or above UP_PCT one level up, at or
 * below DOWN_PCT one down, but only after MIN_STEPS answers in the subject
 * since the last change. The first rate sets the start the same way.
 */
export const LEVEL_RULES = { UP_PCT: 80, DOWN_PCT: 40, MIN_STEPS: 5 } as const;

export interface SubjectLevelState {
  level: SubjectLevel;
  /** False until the subject has a rate: the level is the starting «base». */
  measured: boolean;
  /** Answers in the subject since the level was last set. */
  stepsSinceChange: number;
}

export function subjectLevelsOf(
  knowledge: Knowledge,
  log: readonly AnswerLogEntry[],
  taskOf: (taskId: string) => Task | undefined,
  today: DayNumber,
  dayOf: DayOf = localDay,
): Record<ModuleName, SubjectLevelState> {
  const counts = new Map<DayNumber, Record<ModuleName, number>>();
  for (const e of log) {
    const day = dayOf(new Date(e.answeredAt));
    const task = taskOf(e.taskId);
    if (!task || day > today) continue;
    const c = counts.get(day) ?? { reading: 0, math: 0 };
    c[task.module] += 1;
    counts.set(day, c);
  }
  const days = [...counts.keys()].sort((a, b) => a - b);
  const out = {} as Record<ModuleName, SubjectLevelState>;
  for (const m of MODULES) {
    let level: SubjectLevel | null = null;
    let since = 0;
    let i = 0;
    const countUpTo = (day: number) => {
      while (i < days.length && days[i]! <= day) since += counts.get(days[i++]!)![m];
    };
    for (const snap of knowledge.snapshots) {
      countUpTo(snap.day);
      const rate = snap.subjects[m];
      if (rate === null) continue;
      if (level === null) {
        level = rate >= LEVEL_RULES.UP_PCT ? 'high' : rate <= LEVEL_RULES.DOWN_PCT ? 'base' : 'mid';
        since = 0;
        continue;
      }
      if (since < LEVEL_RULES.MIN_STEPS) continue;
      const at = LEVELS.indexOf(level);
      if (rate >= LEVEL_RULES.UP_PCT && at < LEVELS.length - 1) {
        level = LEVELS[at + 1]!;
        since = 0;
      } else if (rate <= LEVEL_RULES.DOWN_PCT && at > 0) {
        level = LEVELS[at - 1]!;
        since = 0;
      }
    }
    countUpTo(Infinity);
    out[m] = { level: level ?? 'base', measured: level !== null, stepsSinceChange: since };
  }
  return out;
}

/** Zhumbak difficulty band: 1 easy, 2 medium, 3 hard. */
export const zhumbakLevel = (difficulty: number): 1 | 2 | 3 => (difficulty < 0.4 ? 1 : difficulty < 0.7 ? 2 : 3);
const TARGET_LEVEL: Record<SubjectLevel, 1 | 2 | 3> = { base: 1, mid: 2, high: 3 };

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------

export interface PlanCandidate extends PlanItem {
  priority: number;
  /** Topic title, step title or the zhumbak's question, for the AI and the screen. */
  title: string;
  /** Topic rate for topics and reviews, subject rate otherwise. */
  rate: number | null;
  overdueDays: number;
  /** Zhumbak band. */
  level?: 1 | 2 | 3;
}

export interface PlanInput {
  lang: Lang;
  log: readonly AnswerLogEntry[];
  reviews: readonly Review[];
  skills: readonly Skill[];
  /** All tasks: to look answers up and to build review packs. */
  pool: readonly Task[];
  /** The student's route per subject. */
  routes: Partial<Record<ModuleName, Route>>;
  /** Tasks of the zhumbak library the student opens. */
  library: readonly Task[];
  isDiagnostic?: (packId: string) => boolean;
  today: DayNumber;
  dayOf?: DayOf;
}

export interface PlanState {
  knowledge: Knowledge;
  /** BKT per topic: a topic known for sure (P ≥ 0.95) is not offered as practice until its review is due. */
  bkt: TopicBkt[];
  spaced: SpacedReview;
  levels: Record<ModuleName, SubjectLevelState>;
  candidates: PlanCandidate[];
}

const short = (text: string, max = 80) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function planState(input: PlanInput): PlanState {
  const { lang, log, reviews, skills, pool, routes, library, today } = input;
  const dayOf = input.dayOf ?? localDay;
  const tasks = new Map(pool.map((t) => [t.id, t]));
  const taskOf = (id: string) => tasks.get(id);
  const isOpen = (id: string) => {
    const t = tasks.get(id);
    return !!t && !isClosedTask(t);
  };
  const base = { log, reviews, skills, taskOf, today, dayOf };
  const knowledge = knowledgeOf({ ...base, ...(input.isDiagnostic ? { isDiagnostic: input.isDiagnostic } : {}) });
  const spaced = spacedReviewOf(base);
  const bkt = bktOf({ ...base, ...(input.isDiagnostic ? { isDiagnostic: input.isDiagnostic } : {}) });
  const levels = subjectLevelsOf(knowledge, log, taskOf, today, dayOf);
  const candidates: PlanCandidate[] = [];

  for (const topic of spaced.topics) {
    const pack = reviewPack(pool, '', lang, topic.skillId, today);
    if (!pack || reviewTasks(pack, log).length === 0) continue;
    const rate = knowledge.topics.find((t) => t.skillId === topic.skillId)?.rate ?? null;
    const due = topic.dueDay !== null && topic.dueDay <= today;
    if (!due && bkt.find((b) => b.skillId === topic.skillId)?.mastered) continue;
    const overdue = due ? topic.overdueDays + 1 : 0;
    candidates.push({
      id: `${due ? 'review' : 'topic'}:${topic.skillId}`,
      kind: due ? 'review' : 'topic',
      module: topic.module,
      skillId: topic.skillId,
      priority: (100 - (rate ?? KNOWLEDGE.NEUTRAL_PCT)) * (1 + overdue),
      title: skills.find((s) => s.id === topic.skillId)?.title ?? topic.skillId,
      rate,
      overdueDays: due ? topic.overdueDays : 0,
    });
  }

  for (const module of MODULES) {
    const route = routes[module];
    if (!route) continue;
    const current = routeProgress(route, log, isOpen, maxOfPool(pool), pool).find((s) => s.status === 'current');
    if (!current) continue;
    const rate = knowledge.subjects[module].rate;
    candidates.push({
      id: `step:${route.id}:${current.step.id}`,
      kind: 'step',
      module,
      routeId: route.id,
      stepId: current.step.id,
      priority: 100 - (rate ?? KNOWLEDGE.NEUTRAL_PCT),
      title: current.step.title,
      rate,
      overdueDays: 0,
    });
  }

  const answered = new Set(log.map((e) => e.taskId));
  for (const module of MODULES) {
    const target = TARGET_LEVEL[levels[module].level];
    const fresh = library
      .filter((t) => t.module === module && !answered.has(t.id))
      .map((t) => ({ t, level: zhumbakLevel(t.difficulty) }))
      .sort((a, b) => Math.abs(a.level - target) - Math.abs(b.level - target) || byId(a.t, b.t))
      .slice(0, 2);
    for (const { t, level } of fresh) {
      candidates.push({
        id: `zhumbak:${t.id}`,
        kind: 'zhumbak',
        module,
        taskId: t.id,
        priority: 0,
        title: short(t.format === 'investigation' ? t.title : t.question),
        rate: knowledge.subjects[module].rate,
        overdueDays: 0,
        level,
      });
    }
  }
  return { knowledge, bkt, spaced, levels, candidates };
}

// ---------------------------------------------------------------------------
// Choosing
// ---------------------------------------------------------------------------

export function toPlanItem(c: PlanItem): PlanItem {
  const { id, kind, module, skillId, routeId, stepId, taskId } = c;
  return {
    id,
    kind,
    module,
    ...(skillId ? { skillId } : {}),
    ...(routeId ? { routeId } : {}),
    ...(stepId ? { stepId } : {}),
    ...(taskId ? { taskId } : {}),
  };
}

const byPriority = (a: PlanCandidate, b: PlanCandidate) => b.priority - a.priority || byId(a, b);

/** What an item works on: a topic (as review or practice alike), a route step or a task. */
export const planTarget = (i: PlanItem) => (i.skillId ? `skill:${i.skillId}` : i.stepId ? `step:${i.routeId}:${i.stepId}` : `task:${i.taskId ?? i.id}`);

/** Adds items in order while they fit: one item per topic, step or task, at most MAX_ZHUMBAK_IN_PLAN zhumbaks, at most n in all. */
function filler(kept: readonly PlanItem[], n: number) {
  const items: PlanItem[] = [...kept];
  const has = new Set(kept.map(planTarget));
  const add = (c: PlanItem | undefined): boolean => {
    if (!c || items.length >= n || has.has(planTarget(c))) return false;
    if (c.kind === 'zhumbak' && items.filter((i) => i.kind === 'zhumbak').length >= MAX_ZHUMBAK_IN_PLAN) return false;
    items.push(toPlanItem(c));
    has.add(planTarget(c));
    return true;
  };
  return { items, add };
}

/** The code's own plan: kept items first, then the top topic, the weaker subject's step, a zhumbak, the rest by priority. */
export function codePlan(candidates: readonly PlanCandidate[], kept: readonly PlanItem[] = [], n: number = PLAN_SIZE): PlanItem[] {
  const topics = candidates.filter((c) => c.kind === 'review' || c.kind === 'topic').sort(byPriority);
  const steps = candidates.filter((c) => c.kind === 'step').sort(byPriority);
  const rateOf = (c: PlanCandidate) => c.rate ?? KNOWLEDGE.NEUTRAL_PCT;
  // Weaker subject first; inside a subject, the order planState gave (nearest level first).
  const zhumbaks = candidates
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.kind === 'zhumbak')
    .sort((a, b) => rateOf(a.c) - rateOf(b.c) || a.i - b.i)
    .map(({ c }) => c);
  const { items, add } = filler(kept, n);
  add(topics[0]);
  add(steps[0]);
  add(zhumbaks[0]);
  for (const c of [...topics.slice(1), ...steps.slice(1)].sort(byPriority)) add(c);
  return balanced(items, kept.length, candidates);
}

/**
 * Both subjects in the plan when both have candidates: the best candidate of
 * a missing subject takes the place of the last chosen item whose subject
 * keeps another item. Kept items never move.
 */
function balanced(items: PlanItem[], keptCount: number, candidates: readonly PlanCandidate[]): PlanItem[] {
  const out = [...items];
  const targets = new Set(out.map(planTarget));
  for (const module of MODULES) {
    if (out.some((i) => i.module === module)) continue;
    const best = candidates
      .filter((c) => c.module === module && c.kind !== 'zhumbak' && !targets.has(planTarget(c)))
      .sort(byPriority)[0];
    if (!best) continue;
    for (let i = out.length - 1; i >= keptCount; i--) {
      const m = out[i]!.module;
      if (out.filter((x) => x.module === m).length > 1) {
        out[i] = toPlanItem(best);
        targets.add(planTarget(best));
        break;
      }
    }
  }
  return out;
}

/**
 * The AI's ids checked by code: only candidates, no repeats, nothing kept,
 * at most one zhumbak; the rest of the slots from the code plan.
 */
export function mergePlanChoice(args: {
  candidates: readonly PlanCandidate[];
  chosenIds: readonly string[];
  fallback: readonly PlanItem[];
  kept?: readonly PlanItem[];
  n?: number;
}): { items: PlanItem[]; accepted: number } {
  const { candidates, chosenIds, fallback, kept = [], n = PLAN_SIZE } = args;
  const byCandidate = new Map(candidates.map((c) => [c.id, c]));
  const { items, add } = filler(kept, n);
  let accepted = 0;
  for (const id of chosenIds) if (add(byCandidate.get(id))) accepted += 1;
  for (const item of fallback) add(item);
  return { items, accepted };
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

export interface PlanProgressContext {
  log: readonly AnswerLogEntry[];
  pool: readonly Task[];
  routes: Partial<Record<ModuleName, Route>>;
}

function stepState(item: PlanItem, ctx: PlanProgressContext) {
  const route = ctx.routes[item.module];
  if (!route || route.id !== item.routeId) return undefined;
  const tasks = new Map(ctx.pool.map((t) => [t.id, t]));
  const isOpen = (id: string) => {
    const t = tasks.get(id);
    return !!t && !isClosedTask(t);
  };
  return routeProgress(route, ctx.log, isOpen, maxOfPool(ctx.pool), ctx.pool).find((s) => s.step.id === item.stepId);
}

/** Done: today's review pack has nothing left, the step is passed, the zhumbak is answered. */
export function planItemDone(item: PlanItem, plan: Pick<DailyPlan, 'day' | 'lang'>, ctx: PlanProgressContext): boolean {
  switch (item.kind) {
    case 'review':
    case 'topic': {
      const pack = item.skillId ? reviewPack(ctx.pool, '', plan.lang, item.skillId, plan.day) : null;
      return !pack || reviewTasks(pack, ctx.log).length === 0;
    }
    case 'step':
      return stepState(item, ctx)?.status === 'done';
    case 'zhumbak':
      return ctx.log.some((e) => e.taskId === item.taskId);
  }
}

/** Started: an answer in today's review pack, a step with answers, the zhumbak answered. */
export function planItemStarted(item: PlanItem, plan: Pick<DailyPlan, 'day' | 'lang'>, ctx: PlanProgressContext): boolean {
  switch (item.kind) {
    case 'review':
    case 'topic': {
      const packId = item.skillId ? reviewPackId(plan.lang, item.skillId, plan.day) : null;
      return ctx.log.some((e) => e.packId === packId);
    }
    case 'step':
      return (stepState(item, ctx)?.answered ?? 0) > 0;
    case 'zhumbak':
      return ctx.log.some((e) => e.taskId === item.taskId);
  }
}

export function planProgress(plan: DailyPlan, ctx: PlanProgressContext): { items: { item: PlanItem; done: boolean }[]; done: number; total: number } {
  const items = plan.items.map((item) => ({ item, done: planItemDone(item, plan, ctx) }));
  return { items, done: items.filter((i) => i.done).length, total: items.length };
}

/** Items of an earlier plan of the same day and language that are done or started: a rebuild keeps them. */
export function keptItems(previous: DailyPlan | null | undefined, day: DayNumber, lang: Lang, ctx: PlanProgressContext): PlanItem[] {
  if (!previous || previous.day !== day || previous.lang !== lang) return [];
  return previous.items.filter((item) => planItemDone(item, previous, ctx) || planItemStarted(item, previous, ctx));
}

/**
 * The device's plan for today without the server: the server's plan if it is
 * for today, else the code plan from the answers before today, so it stays
 * the same all day and only fills up with «done».
 */
export function devicePlan(input: PlanInput, fromServer: DailyPlan | null | undefined, n: number = PLAN_SIZE): DailyPlan {
  if (fromServer && fromServer.day === input.today && fromServer.lang === input.lang && planSizeOf(fromServer) === n) return fromServer;
  const dayOf = input.dayOf ?? localDay;
  const before = input.log.filter((e) => dayOf(new Date(e.answeredAt)) < input.today);
  const state = planState({ ...input, log: before });
  return { day: input.today, lang: input.lang, items: codePlan(state.candidates, [], n), selectedBy: 'code', size: n };
}
