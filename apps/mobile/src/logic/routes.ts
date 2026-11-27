import { maxOfPool, retryOrder, reviewPack, reviewTasks, routeProgress, stepTasksLeft, type AnswerLogEntry, type Lang, type ModuleName, type Pack, type Route, type StepState, type Task } from '@orleu/core';
import { BUNDLED_TASKS, isOpenTaskId, routeFor, stepPack, taskById, zhumbaktarPack } from '../content/bundled';
import { remainingTasks, shuffled } from './session';

export const SUBJECTS: readonly ModuleName[] = ['reading', 'math'];

export interface RouteView {
  route: Route;
  states: StepState[];
  /** The first step not done; undefined when the route is finished. */
  current: StepState | undefined;
  done: number;
}

/** A route with the state of every step, from the log alone. */
export function routeView(module: ModuleName, lang: Lang, log: readonly AnswerLogEntry[]): RouteView {
  const route = routeFor(module, lang);
  const states = routeProgress(route, log, isOpenTaskId, maxOfPool(BUNDLED_TASKS), BUNDLED_TASKS);
  return { route, states, current: states.find((s) => s.status === 'current'), done: states.filter((s) => s.status === 'done').length };
}

/** What a fixed session works through, decided once when it starts. */
export interface SessionSource {
  pack: Pack;
  queue: Task[];
  /** false: a repeat or a drill, checked on the device but never logged. */
  logged: boolean;
  /** The route step this session walks, for the finish screen. */
  step?: { module: ModuleName; stepId: string };
}

/**
 * A route step: its unanswered tasks, logged in the step's own pack. A step
 * already done is a repeat: all its tasks, checked but not logged, so the
 * route cannot move. A locked step gives nothing.
 */
export function stepSource(studentId: string, module: ModuleName, lang: Lang, stepId: string, log: readonly AnswerLogEntry[]): SessionSource | null {
  const view = routeView(module, lang, log);
  const state = view.states.find((s) => s.step.id === stepId);
  if (!state || state.status === 'locked') return null;
  const pack = stepPack(studentId, view.route, state);
  const byId = new Map(pack.tasks.map((t) => [t.id, t]));
  if (state.status === 'done') return { pack, queue: pack.tasks.filter((t) => byId.has(t.id)), logged: false, step: { module, stepId } };
  // A new attempt after a failed one: the fresh tasks in the places that went wrong come first.
  const order = retryOrder(view.route, state.step, state.attempt, log, BUNDLED_TASKS, maxOfPool(BUNDLED_TASKS));
  const leftIds = new Set(stepTasksLeft(state, log, isOpenTaskId));
  const left = order.filter((id) => leftIds.has(id)).flatMap((id) => byId.get(id) ?? []);
  return { pack, queue: left, logged: true, step: { module, stepId } };
}

/** One riddle, error hunt or investigation of the practice library. Answered once; after that a closed one repeats unlogged. */
export function zhumbakSource(studentId: string, lang: Lang, taskId: string, log: readonly AnswerLogEntry[]): SessionSource | null {
  const pack = zhumbaktarPack(studentId, lang);
  const task = pack.tasks.find((t) => t.id === taskId);
  if (!task) return null;
  const answered = log.some((e) => e.taskId === taskId && (e.packId === pack.id || isOpenTaskId(taskId)));
  if (answered && isOpenTaskId(taskId)) return null;
  return { pack, queue: [task], logged: !answered };
}

/** A drill over a chapter: closed tasks in random order, checked but not logged. */
export function drillSource(studentId: string, module: ModuleName, lang: Lang, chapterId: string): SessionSource | null {
  const route = routeFor(module, lang);
  const chapter = route.chapters.find((c) => c.id === chapterId);
  if (!chapter) return null;
  const tasks = chapter.steps.flatMap((s) => s.taskIds).flatMap((id) => taskById(id) ?? []).filter((t) => !isOpenTaskId(t.id));
  const pack: Pack = { id: `drill.${route.id}.${chapter.id}`, studentId, createdAt: new Date().toISOString(), profileVersion: 0, tasks };
  return { pack, queue: shuffled(tasks), logged: false };
}

/**
 * A spaced review of one topic: today's review pack, its next tasks (unseen
 * first). Logged, so it moves the SM-2 date and the rates. Null when there is
 * nothing left to ask today.
 */
export function reviewSource(studentId: string, lang: Lang, skillId: string, log: readonly AnswerLogEntry[], day: number, n?: number): SessionSource | null {
  const pack = reviewPack(BUNDLED_TASKS, studentId, lang, skillId, day);
  if (!pack) return null;
  // A teacher's assignment: `n` more tasks now. reviewTasks counts its n for the whole day's pack
  // (it takes off what was answered in it today), so those are added back: n is what is left to do.
  const answeredToday = n ? pack.tasks.filter((t) => log.some((e) => e.packId === pack.id && e.taskId === t.id)).length : 0;
  const queue = n ? reviewTasks(pack, log, n + answeredToday) : reviewTasks(pack, log);
  return queue.length ? { pack, queue, logged: true } : null;
}

export function currentPackSource(pack: Pack, log: readonly AnswerLogEntry[], practice: boolean): SessionSource {
  return practice ? { pack, queue: shuffled(pack.tasks), logged: false } : { pack, queue: remainingTasks(pack, log), logged: true };
}
