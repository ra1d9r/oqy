import { z } from 'zod';
import { AnswerLogEntry, Id, IsoDateTime, Lang, ModuleName, PlanItemKind, SyncResponse, Task, type Pack } from './contracts';
import { codePlan, planState, type PlanInput } from './plan';
import { maxOfPool, routeProgress, stepTasksLeft } from './routes';
import { reviewPack, reviewPackId, reviewTasks } from './spaced';
import { isClosedTask } from './contracts';

/**
 * The offline course of the day (stage 5): about an hour of work downloaded
 * while there is network, solved without it, handed in as one file.
 *
 * Each block is answered in a pack the server already accepts, so nothing new
 * has to be trusted: a topic in that day's review pack, a route step in the
 * step's pack, a zhumbak in the library. The tasks travel inside the course,
 * texts included. The blocks come from the plan candidates (stage 4) by the
 * same code rules, only more of them.
 */
export const COURSE_BLOCKS = 6;
export const COURSE_TASKS_PER_BLOCK = 4;

export const CourseBlock = z.strictObject({
  id: Id,
  kind: PlanItemKind,
  module: ModuleName,
  title: z.string().min(1).max(160),
  skillId: Id.optional(),
  /** The pack its answers are logged in. */
  packId: Id,
  tasks: z.array(Task).min(1).max(8),
});
export type CourseBlock = z.infer<typeof CourseBlock>;

export const Course = z.strictObject({
  id: Id,
  studentId: Id,
  /** The student's local day it was built for. */
  day: z.number().int().nonnegative(),
  lang: Lang,
  createdAt: IsoDateTime,
  blocks: z.array(CourseBlock).min(1).max(COURSE_BLOCKS),
});
export type Course = z.infer<typeof Course>;

export const CourseRequest = z.strictObject({
  studentId: Id,
  lang: Lang.optional(),
  tzOffsetMinutes: z.number().int().min(-840).max(840).optional(),
  /** How many blocks, from the student's minutes a day (12.10); COURSE_BLOCKS when not sent. */
  blocks: z.number().int().min(1).max(COURSE_BLOCKS).optional(),
  /** A course for a later day (scenario 23: several days without network), at most COURSE_DAYS_AHEAD. */
  ahead: z.number().int().min(0).max(2).optional(),
  /** Tasks already in courses on the phone that the server has not seen yet: the new course takes others. */
  exclude: z.array(Id).max(300).optional(),
});

/** How many days ahead a course can be downloaded: today's and the next two. */
export const COURSE_DAYS_AHEAD = 2;

/** Blocks of the course for a time budget: a block is up to 4 tasks, about 5 minutes; 2 to COURSE_BLOCKS. */
export function courseBlocksForMinutes(minutes: number | undefined): number {
  if (minutes === undefined) return COURSE_BLOCKS;
  return Math.max(2, Math.min(COURSE_BLOCKS, Math.round(minutes / 5)));
}
export type CourseRequest = z.infer<typeof CourseRequest>;

/** The file of answers, sent once. The server keys it by the course id. */
export const CourseSubmission = z.strictObject({
  courseId: Id,
  studentId: Id,
  profileVersion: z.number().int().nonnegative(),
  submittedAt: IsoDateTime,
  entries: z.array(AnswerLogEntry).max(200),
  lang: Lang.optional(),
  tzOffsetMinutes: z.number().int().min(-840).max(840).optional(),
});
export type CourseSubmission = z.infer<typeof CourseSubmission>;

export const CourseSubmitResponse = z.strictObject({
  /** accepted: first time; already: this course was handed in before, nothing was counted twice. */
  status: z.enum(['accepted', 'already']),
  /** Answers that fit no block of the course; they are not counted. */
  rejected: z.number().int().nonnegative(),
  sync: SyncResponse,
});
export type CourseSubmitResponse = z.infer<typeof CourseSubmitResponse>;

/** The pack of one block, for checking answers on the device and logging them. */
export function blockPack(course: Course, block: CourseBlock): Pack {
  return { id: block.packId, studentId: course.studentId, createdAt: course.createdAt, profileVersion: 0, tasks: block.tasks };
}

/**
 * Builds the course from the plan candidates: the top topic, the weaker
 * subject's step, one zhumbak, then the rest by priority, up to
 * COURSE_BLOCKS blocks of up to COURSE_TASKS_PER_BLOCK tasks. Unseen tasks
 * first in a topic; a step brings the tasks it still lacks.
 */
export function buildCourse(input: PlanInput, args: { id: string; studentId: string; createdAt: Date; libraryPackId: string; blocks?: number; exclude?: ReadonlySet<string> }): Course | null {
  const { lang, log, pool, routes, today } = input;
  // Tasks of earlier courses still on the phone: answered there or about to be, so not again here.
  const fresh = (t: Task) => !args.exclude?.has(t.id);
  const state = planState(input);
  const byCandidate = new Map(state.candidates.map((c) => [c.id, c]));
  const tasks = new Map(pool.map((t) => [t.id, t]));
  const isOpen = (id: string) => {
    const t = tasks.get(id);
    return !!t && !isClosedTask(t);
  };
  const blocks: CourseBlock[] = [];
  for (const item of codePlan(state.candidates, [], Math.min(COURSE_BLOCKS, args.blocks ?? COURSE_BLOCKS))) {
    const title = byCandidate.get(item.id)?.title ?? item.id;
    if ((item.kind === 'review' || item.kind === 'topic') && item.skillId) {
      const pack = reviewPack(pool, args.studentId, lang, item.skillId, today);
      if (!pack) continue;
      const chosen = reviewTasks(pack, log, pack.tasks.length).filter(fresh).slice(0, COURSE_TASKS_PER_BLOCK);
      if (chosen.length) blocks.push({ id: item.id, kind: item.kind, module: item.module, title, skillId: item.skillId, packId: reviewPackId(lang, item.skillId, today), tasks: chosen });
    } else if (item.kind === 'step') {
      const route = routes[item.module];
      const state = route && routeProgress(route, log, isOpen, maxOfPool(pool), pool).find((s) => s.step.id === item.stepId);
      if (!route || !state) continue;
      const left = stepTasksLeft(state, log, isOpen).flatMap((id) => tasks.get(id) ?? []).filter(fresh);
      // The pack of the current attempt (mastery learning: a step below 80 % is tried again in a new pack).
      if (left.length) blocks.push({ id: item.id, kind: 'step', module: item.module, title, packId: state.packId, tasks: left.slice(0, 8) });
    } else if (item.kind === 'zhumbak' && item.taskId) {
      const task = tasks.get(item.taskId);
      if (task && fresh(task)) blocks.push({ id: item.id, kind: 'zhumbak', module: item.module, title, packId: args.libraryPackId, tasks: [task] });
    }
  }
  if (!blocks.length) return null;
  return Course.parse({ id: args.id, studentId: args.studentId, day: today, lang, createdAt: args.createdAt.toISOString(), blocks });
}

/** Per block: answered of total, from the entries of the course file. */
export function courseProgress(course: Course, entries: readonly AnswerLogEntry[]) {
  const blocks = course.blocks.map((block) => {
    const answered = block.tasks.filter((t) => entries.some((e) => e.packId === block.packId && e.taskId === t.id)).length;
    return { block, answered, total: block.tasks.length, done: answered === block.tasks.length };
  });
  return { blocks, answered: blocks.reduce((a, b) => a + b.answered, 0), total: blocks.reduce((a, b) => a + b.total, 0) };
}

/**
 * Entries that fit a block of the course (its pack and one of its tasks), at
 * most one per task and pack. A «почему?» passes next to them when the answer
 * it explains is a kept entry of the same file, same pack and task, once; the
 * server then checks it is a right closed answer, as in any sync.
 */
export function courseEntries(course: Course, entries: readonly AnswerLogEntry[]): { valid: AnswerLogEntry[]; rejected: number } {
  const valid: AnswerLogEntry[] = [];
  const seen = new Set<string>();
  const kept = new Map<string, AnswerLogEntry>();
  const explained = new Set<string>();
  for (const e of entries) {
    if (e.answer.type === 'explanation') {
      const original = kept.get(e.answer.entryId);
      if (original && original.packId === e.packId && original.taskId === e.taskId && !explained.has(original.id)) {
        explained.add(original.id);
        valid.push(e);
      }
      continue;
    }
    const key = `${e.packId}:${e.taskId}`;
    const fits = course.blocks.some((b) => b.packId === e.packId && b.tasks.some((t) => t.id === e.taskId));
    if (fits && !seen.has(key)) {
      seen.add(key);
      valid.push(e);
      kept.set(e.id, e);
    }
  }
  return { valid, rejected: entries.length - valid.length };
}
