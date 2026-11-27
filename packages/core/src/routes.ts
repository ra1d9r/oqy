import { z } from 'zod';
import { Id, Lang, ModuleName, isClosedTask, type AnswerLogEntry, type Task } from './contracts';
import { maxScoreOf } from './check';
import type { FixedPackDefinition } from './packs';

/**
 * A route: chapters of steps, the same for every student of a subject and a
 * language. Each step is a fixed pack of the kind `step`, so its answers are
 * logged with the step's pack id and the server accepts them like the
 * diagnostic, without handing the pack out.
 */
export const RouteStep = z.strictObject({ id: Id, title: z.string().min(1).max(80), taskIds: z.array(Id).min(1).max(8) });
export const RouteChapter = z.strictObject({ id: Id, title: z.string().min(1).max(80), steps: z.array(RouteStep).min(1) });
export const Route = z
  .strictObject({ id: Id, module: ModuleName, lang: Lang, chapters: z.array(RouteChapter).min(1) })
  .refine((r) => new Set(r.chapters.flatMap((c) => c.steps.map((s) => s.id))).size === r.chapters.flatMap((c) => c.steps).length, {
    message: 'step ids must be unique in a route',
  });
export type RouteStep = z.infer<typeof RouteStep>;
export type RouteChapter = z.infer<typeof RouteChapter>;
export type Route = z.infer<typeof Route>;

export const stepPackId = (route: Pick<Route, 'id'>, step: Pick<RouteStep, 'id'>) => `step.${route.id}.${step.id}`;

/** One fixed pack per step. */
export function routeStepPacks(route: Route): FixedPackDefinition[] {
  return route.chapters.flatMap((c) => c.steps.map((s) => ({ id: stepPackId(route, s), lang: route.lang, kind: 'step' as const, taskIds: s.taskIds })));
}

export type StepStatus = 'done' | 'current' | 'locked';

/**
 * Mastery learning (Bloom): a step is passed only when an attempt reaches
 * this share of the points of its closed tasks. Below it the step stays
 * current and the next attempt opens in a pack of its own.
 */
export const MASTERY_PCT = 80;

/** Attempt 1 is the step's own pack (as before); later ones get «.t2», «.t3»… */
export const stepAttemptPackId = (route: Pick<Route, 'id'>, step: Pick<RouteStep, 'id'>, attempt: number) =>
  attempt <= 1 ? stepPackId(route, step) : `${stepPackId(route, step)}.t${attempt}`;

export interface StepState {
  step: RouteStep;
  chapter: RouteChapter;
  chapterIndex: number;
  /** Place in the whole route, from 0. */
  index: number;
  /** The pack of the current attempt. */
  packId: string;
  status: StepStatus;
  /** Answered in the current attempt. */
  answered: number;
  total: number;
  /** 1 for the first try; grows after each finished attempt below MASTERY_PCT. */
  attempt: number;
  /** Share 0..100 of the last finished attempt, null before the first. */
  lastPct: number | null;
  /** Tasks of the current attempt: the step's own on the first, fresh ones of the same topic and level after (methods M5). */
  taskIds: string[];
}

/** Level band of a hidden difficulty: base, middle, high (the same bands as the content tools). */
const bandOf = (d: number) => (d < 0.4 ? 0 : d < 0.7 ? 1 : 2);

const attemptHash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/**
 * The tasks of an attempt of a step (mastery learning v2). The first attempt
 * is the step itself. From the second on, every closed task is swapped for
 * one the student has not met in the route: same first topic, language and
 * level band, chosen by a hash of step, attempt and task, so the server and
 * the phone pick the same ones from the same content. Without a match the
 * task stays; open tasks always stay (they are answered once).
 */
export function stepAttemptTasks(route: Route, step: RouteStep, attempt: number, pool: readonly Task[]): string[] {
  if (attempt <= 1 || pool.length === 0) return [...step.taskIds];
  const byId = new Map(pool.map((t) => [t.id, t]));
  const inRoute = new Set(route.chapters.flatMap((c) => c.steps.flatMap((s) => s.taskIds)));
  const used = new Set<string>();
  return step.taskIds.map((id) => {
    const task = byId.get(id);
    if (!task || !isClosedTask(task)) return id;
    const candidates = pool
      .filter((t) => isClosedTask(t) && !inRoute.has(t.id) && !used.has(t.id) && t.lang === task.lang && t.skillIds[0] === task.skillIds[0] && bandOf(t.difficulty) === bandOf(task.difficulty))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    if (candidates.length === 0) return id;
    const pick = candidates[attemptHash(`${step.id}:${attempt}:${id}`) % candidates.length]!;
    used.add(pick.id);
    return pick.id;
  });
}

/** Mastery: at least MASTERY_PCT % of the points, or in a step of 5+ closed tasks at most one wrong. */
export const MASTERY_SLIP_FROM = 5;

/** Points of a closed answer as a share: the task's max score from `maxOf` (1 by default). */
export type MaxScoreOf = (taskId: string) => number;

/** The max score of each task of a pool (an error hunt is worth one point per error). */
export function maxOfPool(pool: readonly Task[]): MaxScoreOf {
  const byId = new Map(pool.map((t) => [t.id, t]));
  return (id) => {
    const t = byId.get(id);
    return t ? maxScoreOf(t) : 1;
  };
}

/**
 * Where the student is on a route, from the log alone. An attempt is
 * finished when every task of the step is answered in the attempt's pack (an
 * open task counts wherever it was answered, because it is answered once).
 * A finished attempt passes the step at MASTERY_PCT of its closed points;
 * a step of open tasks only passes when they are all answered. The current
 * step is the first one not passed: answering a passed step again (a repeat)
 * never moves the route, and nothing can skip a step.
 */
export function routeProgress(route: Route, log: readonly AnswerLogEntry[], isOpen: (taskId: string) => boolean, maxOf: MaxScoreOf = () => 1, pool: readonly Task[] = []): StepState[] {
  const byPack = new Map<string, Map<string, AnswerLogEntry>>();
  for (const e of log) {
    if (e.answer.type === 'explanation') continue;
    const inPack = byPack.get(e.packId) ?? new Map<string, AnswerLogEntry>();
    if (!inPack.has(e.taskId)) inPack.set(e.taskId, e);
    byPack.set(e.packId, inPack);
  }
  const anywhere = new Set(log.filter((e) => e.answer.type !== 'explanation').map((e) => e.taskId));
  let index = 0;
  let currentFound = false;
  const states: StepState[] = [];
  route.chapters.forEach((chapter, chapterIndex) => {
    for (const step of chapter.steps) {
      let attempt = 1;
      let lastPct: number | null = null;
      let passed = false;
      let answered = 0;
      let ids = step.taskIds;
      for (;;) {
        ids = stepAttemptTasks(route, step, attempt, pool);
        const closed = ids.filter((id) => !isOpen(id));
        const inPack = byPack.get(stepAttemptPackId(route, step, attempt));
        answered = ids.filter((id) => (isOpen(id) ? anywhere.has(id) : inPack?.has(id))).length;
        if (answered < ids.length) break;
        let got = 0;
        let max = 0;
        let wrong = 0;
        for (const id of closed) {
          const m = Math.max(1, maxOf(id));
          const score = Math.min(m, Math.max(0, inPack?.get(id)?.localScore ?? 0));
          got += score;
          max += m;
          if (score < m) wrong += 1;
        }
        lastPct = max ? Math.round((100 * got) / max) : 100;
        if (lastPct >= MASTERY_PCT || (closed.length >= MASTERY_SLIP_FROM && wrong <= 1)) {
          passed = true;
          break;
        }
        attempt += 1;
        if (attempt > 50) break;
      }
      const status: StepStatus = passed && !currentFound ? 'done' : currentFound ? 'locked' : 'current';
      if (status === 'current') currentFound = true;
      const packId = stepAttemptPackId(route, step, attempt);
      states.push({ step, chapter, chapterIndex, index: index++, packId, status, answered: passed ? ids.length : answered, total: ids.length, attempt, lastPct, taskIds: [...ids] });
    }
  });
  return states;
}

/**
 * The pack of a later attempt («step.<route>.<step>.t<n>»): same tasks as the
 * step. The server accepts it like the step's own fixed pack.
 */
export function stepAttemptPack(packId: string, routes: readonly Route[], pool: readonly Task[], studentId: string): { id: string; studentId: string; createdAt: string; profileVersion: number; tasks: Task[] } | null {
  const m = /^(step\..+)\.t(\d{1,2})$/.exec(packId);
  if (!m || Number(m[2]) < 2) return null;
  for (const route of routes) {
    for (const step of route.chapters.flatMap((c) => c.steps)) {
      if (stepPackId(route, step) !== m[1]) continue;
      const byId = new Map(pool.map((t) => [t.id, t]));
      // The attempt's own tasks: fresh ones of the same topic and level (methods M5).
      const tasks = stepAttemptTasks(route, step, Number(m[2]), pool).map((id) => byId.get(id));
      if (tasks.some((t) => !t)) return null;
      return { id: packId, studentId, createdAt: '2026-01-01T00:00:00.000Z', profileVersion: 0, tasks: tasks as Task[] };
    }
  }
  return null;
}

/**
 * A new attempt after a failed one, in the order to answer it: the tasks in
 * the places that went wrong last time come first (each is a fresh task of
 * the same topic and level, see stepAttemptTasks), then the rest. Only the
 * order changes: the set of tasks, and so the pack the server checks, stays.
 */
export function retryOrder(route: Route, step: RouteStep, attempt: number, log: readonly AnswerLogEntry[], pool: readonly Task[], maxOf: MaxScoreOf = () => 1): string[] {
  const now = stepAttemptTasks(route, step, attempt, pool);
  if (attempt <= 1) return now;
  const before = stepAttemptTasks(route, step, attempt - 1, pool);
  const packId = stepAttemptPackId(route, step, attempt - 1);
  const wrong = (id: string) => {
    const e = log.find((x) => x.taskId === id && x.packId === packId && x.answer.type !== 'explanation');
    return !!e && e.localScore !== null && e.localScore < Math.max(1, maxOf(id));
  };
  const first = now.filter((_, i) => before[i] !== undefined && wrong(before[i]!));
  return [...first, ...now.filter((id) => !first.includes(id))];
}

/** Tasks of a step still to answer, in the step's order. */
export function stepTasksLeft(state: StepState, log: readonly AnswerLogEntry[], isOpen: (taskId: string) => boolean): string[] {
  return state.taskIds.filter((id) => !log.some((e) => e.taskId === id && e.answer.type !== 'explanation' && (e.packId === state.packId || isOpen(id))));
}
