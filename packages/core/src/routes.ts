import { z } from 'zod';
import { Id, Lang, ModuleName, type AnswerLogEntry, type Task } from './contracts';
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
}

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
export function routeProgress(route: Route, log: readonly AnswerLogEntry[], isOpen: (taskId: string) => boolean, maxOf: MaxScoreOf = () => 1): StepState[] {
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
      const closed = step.taskIds.filter((id) => !isOpen(id));
      let attempt = 1;
      let lastPct: number | null = null;
      let passed = false;
      let answered = 0;
      for (;;) {
        const inPack = byPack.get(stepAttemptPackId(route, step, attempt));
        answered = step.taskIds.filter((id) => (isOpen(id) ? anywhere.has(id) : inPack?.has(id))).length;
        if (answered < step.taskIds.length) break;
        let got = 0;
        let max = 0;
        for (const id of closed) {
          const m = Math.max(1, maxOf(id));
          got += Math.min(m, Math.max(0, inPack?.get(id)?.localScore ?? 0));
          max += m;
        }
        lastPct = max ? Math.round((100 * got) / max) : 100;
        if (lastPct >= MASTERY_PCT) {
          passed = true;
          break;
        }
        attempt += 1;
        if (attempt > 50) break;
      }
      const status: StepStatus = passed && !currentFound ? 'done' : currentFound ? 'locked' : 'current';
      if (status === 'current') currentFound = true;
      const packId = stepAttemptPackId(route, step, attempt);
      states.push({ step, chapter, chapterIndex, index: index++, packId, status, answered: passed ? step.taskIds.length : answered, total: step.taskIds.length, attempt, lastPct });
    }
  });
  return states;
}

/**
 * The pack of a later attempt («step.<route>.<step>.t<n>»): same tasks as the
 * step. The server accepts it like the step's own fixed pack.
 */
export function stepAttemptPack<T extends { id: string }>(packId: string, routes: readonly Route[], pool: readonly T[], studentId: string): { id: string; studentId: string; createdAt: string; profileVersion: number; tasks: T[] } | null {
  const m = /^(step\..+)\.t(\d{1,2})$/.exec(packId);
  if (!m || Number(m[2]) < 2) return null;
  for (const route of routes) {
    for (const step of route.chapters.flatMap((c) => c.steps)) {
      if (stepPackId(route, step) !== m[1]) continue;
      const byId = new Map(pool.map((t) => [t.id, t]));
      const tasks = step.taskIds.map((id) => byId.get(id));
      if (tasks.some((t) => !t)) return null;
      return { id: packId, studentId, createdAt: '2026-01-01T00:00:00.000Z', profileVersion: 0, tasks: tasks as T[] };
    }
  }
  return null;
}

/** Tasks of a step still to answer, in the step's order. */
export function stepTasksLeft(state: StepState, log: readonly AnswerLogEntry[], isOpen: (taskId: string) => boolean): string[] {
  return state.step.taskIds.filter((id) => !log.some((e) => e.taskId === id && e.answer.type !== 'explanation' && (e.packId === state.packId || isOpen(id))));
}
