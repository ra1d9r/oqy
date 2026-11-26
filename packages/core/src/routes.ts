import { z } from 'zod';
import { Id, Lang, ModuleName, type AnswerLogEntry } from './contracts';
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

export interface StepState {
  step: RouteStep;
  chapter: RouteChapter;
  chapterIndex: number;
  /** Place in the whole route, from 0. */
  index: number;
  packId: string;
  status: StepStatus;
  answered: number;
  total: number;
}

/**
 * Where the student is on a route, from the log alone. A step is done when
 * every one of its tasks is answered in the step's own pack; an open task
 * counts wherever it was answered, because it is answered once in any pack.
 * The current step is the first one not done: answering a done step again
 * (a repeat) never moves the route, and nothing can skip a step.
 */
export function routeProgress(route: Route, log: readonly AnswerLogEntry[], isOpen: (taskId: string) => boolean): StepState[] {
  const inPack = new Set(log.map((e) => `${e.packId}:${e.taskId}`));
  const anywhere = new Set(log.map((e) => e.taskId));
  let index = 0;
  let currentFound = false;
  const states: StepState[] = [];
  route.chapters.forEach((chapter, chapterIndex) => {
    for (const step of chapter.steps) {
      const packId = stepPackId(route, step);
      const answered = step.taskIds.filter((id) => inPack.has(`${packId}:${id}`) || (isOpen(id) && anywhere.has(id))).length;
      const complete = answered === step.taskIds.length;
      const status: StepStatus = complete && !currentFound ? 'done' : currentFound ? 'locked' : 'current';
      if (status === 'current') currentFound = true;
      states.push({ step, chapter, chapterIndex, index: index++, packId, status, answered, total: step.taskIds.length });
    }
  });
  return states;
}

/** Tasks of a step still to answer, in the step's order. */
export function stepTasksLeft(state: StepState, log: readonly AnswerLogEntry[], isOpen: (taskId: string) => boolean): string[] {
  return state.step.taskIds.filter((id) => !log.some((e) => e.taskId === id && (e.packId === state.packId || isOpen(id))));
}
