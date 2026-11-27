import { z } from 'zod';
import { answersByDay, localDay, streakOf, type DayNumber, type DayOf } from './stats';
import { knowledgeOf } from './knowledge';
import type { AnswerLogEntry, Review, Skill, Task } from './contracts';

/**
 * The teacher's class (no teacher account, no email): a teacher makes a class
 * and gets a short code for the students and a secret key for themselves.
 * A student types the code; the teacher opens the class with the key and sees
 * a summary per student and for the class: levels, activity, weak topics.
 * Never the answers themselves.
 */

/** Letters and digits without the look-alikes (0/O, 1/I/L): the code is read aloud and typed. */
export const CLASS_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CLASS_CODE_LENGTH = 6;
export const normalizeClassCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const isClassCode = (raw: string) => {
  const code = normalizeClassCode(raw);
  return code.length === CLASS_CODE_LENGTH && [...code].every((ch) => CLASS_CODE_ALPHABET.includes(ch));
};

export const ClassCreateRequest = z.strictObject({ name: z.string().trim().min(1).max(60) });
export type ClassCreateRequest = z.infer<typeof ClassCreateRequest>;

export const ClassCreated = z.strictObject({ code: z.string(), teacherKey: z.string(), name: z.string() });
export type ClassCreated = z.infer<typeof ClassCreated>;

export const ClassJoinRequest = z.strictObject({
  code: z.string().trim().min(1).max(16),
  studentId: z.string().min(1).max(64),
  /** What the teacher sees; the student chooses to send it. */
  name: z.string().trim().min(1).max(40).nullable(),
});
export type ClassJoinRequest = z.infer<typeof ClassJoinRequest>;

export const ClassJoined = z.strictObject({ code: z.string(), name: z.string() });
export type ClassJoined = z.infer<typeof ClassJoined>;

export const ClassLeaveRequest = z.strictObject({ studentId: z.string().min(1).max(64) });
export type ClassLeaveRequest = z.infer<typeof ClassLeaveRequest>;

/** A topic below this rate (with enough evidence) is «над чем поработать». */
export const CLASS_WEAK_BELOW = 60;
/** Evidence a topic needs to count (the same bar the profile uses for «мало данных»). */
export const CLASS_MIN_WEIGHT = 0.5;
/** No answer for this many days: the student has gone quiet. */
export const CLASS_IDLE_DAYS = 5;
/** Below this subject rate the student needs help. */
export const CLASS_LOW_RATE = 50;

export const ClassAttention = z.enum(['low', 'idle', 'new', 'ok']);
export type ClassAttention = z.infer<typeof ClassAttention>;

export const ClassStudentRow = z.strictObject({
  studentId: z.string(),
  name: z.string().nullable(),
  answers: z.number().int().nonnegative(),
  answers7: z.number().int().nonnegative(),
  activeDays7: z.number().int().min(0).max(7),
  /** Days since the last answer, null before the first. */
  daysSince: z.number().int().nonnegative().nullable(),
  streak: z.number().int().nonnegative(),
  reading: z.number().nullable(),
  math: z.number().nullable(),
  weak: z.array(z.string()),
  attention: ClassAttention,
});
export type ClassStudentRow = z.infer<typeof ClassStudentRow>;

export const ClassWeakTopic = z.strictObject({ skillId: z.string(), avgRate: z.number(), below: z.number().int(), of: z.number().int() });
export type ClassWeakTopic = z.infer<typeof ClassWeakTopic>;

/** A topic the teacher set for the whole class: «сделай N заданий по теме». */
export const ASSIGN_COUNTS = [5, 10, 15] as const;
export const ASSIGN_DUE_DAYS = [3, 7] as const;
/** More open assignments than this are not a plan, they are noise. */
export const MAX_ASSIGNMENTS = 10;

export const ClassAssignment = z.strictObject({
  id: z.string(),
  skillId: z.string().min(1).max(100),
  /** How many different tasks of the topic count as done. */
  count: z.number().int().min(1).max(30),
  createdAt: z.string(),
  /** End of the day by which it is due; null: no deadline. */
  dueAt: z.string().nullable(),
});
export type ClassAssignment = z.infer<typeof ClassAssignment>;

export const ClassAssignRequest = z.strictObject({
  skillId: z.string().min(1).max(100),
  count: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  dueDays: z.union([z.literal(3), z.literal(7)]).nullable(),
});
export type ClassAssignRequest = z.infer<typeof ClassAssignRequest>;

export const ClassUnassignRequest = z.strictObject({ id: z.string().min(1).max(64) });
export type ClassUnassignRequest = z.infer<typeof ClassUnassignRequest>;

/** What the teacher sees of an assignment: how many students have done it. */
export const ClassAssignmentRow = ClassAssignment.extend({ completed: z.number().int().nonnegative(), of: z.number().int().nonnegative() });
export type ClassAssignmentRow = z.infer<typeof ClassAssignmentRow>;

/** What a student asks: the open assignments of their class. */
export const ClassTasksRequest = z.strictObject({ studentId: z.string().min(1).max(64) });
export type ClassTasksRequest = z.infer<typeof ClassTasksRequest>;
/** `code`: the class this student is in, so a device that did not join it (another phone, after a new login) shows it too. */
export const ClassTasks = z.strictObject({ name: z.string(), code: z.string().optional(), assignments: z.array(ClassAssignment) });
export type ClassTasks = z.infer<typeof ClassTasks>;

export const ClassOverview = z.strictObject({
  name: z.string(),
  code: z.string(),
  assignments: z.array(ClassAssignmentRow).default([]),
  students: z.array(ClassStudentRow),
  summary: z.strictObject({
    students: z.number().int(),
    active7: z.number().int(),
    avgReading: z.number().nullable(),
    avgMath: z.number().nullable(),
    needAttention: z.number().int(),
    weakTopics: z.array(ClassWeakTopic),
  }),
});
export type ClassOverview = z.infer<typeof ClassOverview>;

export interface ClassStudentInput {
  studentId: string;
  name: string | null;
  log: readonly AnswerLogEntry[];
  reviews: readonly Review[];
}

export interface ClassInput {
  students: readonly ClassStudentInput[];
  skills: readonly Skill[];
  taskOf: (taskId: string) => Task | undefined;
  isDiagnostic?: (packId: string) => boolean;
  today: DayNumber;
  dayOf?: DayOf;
}

const round = (x: number) => Math.round(x);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const ORDER: Record<ClassAttention, number> = { low: 0, idle: 1, new: 2, ok: 3 };

/**
 * One row per student and the class summary, from the answer logs alone.
 * Rows come in the order a teacher needs: who needs attention first.
 */
export function classOverview(input: ClassInput): Pick<ClassOverview, 'students' | 'summary'> {
  const { skills, taskOf, isDiagnostic, today } = input;
  const dayOf = input.dayOf ?? localDay;
  const rows: ClassStudentRow[] = [];
  const topicRates = new Map<string, number[]>();

  for (const s of input.students) {
    const days = answersByDay(s.log, today, dayOf);
    const week = [...days].filter(([d]) => d > today - 7);
    const lastDay = days.size ? Math.max(...days.keys()) : null;
    const k = knowledgeOf({ log: s.log, reviews: s.reviews, skills, taskOf, ...(isDiagnostic ? { isDiagnostic } : {}), today, dayOf });
    const known = k.topics.filter((t) => t.rate !== null && t.weight >= CLASS_MIN_WEIGHT);
    for (const t of known) topicRates.set(t.skillId, [...(topicRates.get(t.skillId) ?? []), t.rate!]);
    const reading = k.subjects.reading.rate === null ? null : round(k.subjects.reading.rate);
    const math = k.subjects.math.rate === null ? null : round(k.subjects.math.rate);
    const answers = [...days.values()].reduce((a, b) => a + b, 0);
    const daysSince = lastDay === null ? null : today - lastDay;
    const lowest = Math.min(...[reading, math].filter((x): x is number => x !== null));
    const attention: ClassAttention = answers === 0 ? 'new' : daysSince !== null && daysSince >= CLASS_IDLE_DAYS ? 'idle' : Number.isFinite(lowest) && lowest < CLASS_LOW_RATE ? 'low' : 'ok';
    rows.push({
      studentId: s.studentId,
      name: s.name,
      answers,
      answers7: week.reduce((a, [, n]) => a + n, 0),
      activeDays7: week.length,
      daysSince,
      streak: streakOf(days, today).current,
      reading,
      math,
      weak: known
        .filter((t) => t.rate! < CLASS_WEAK_BELOW)
        .sort((a, b) => a.rate! - b.rate! || a.skillId.localeCompare(b.skillId))
        .slice(0, 3)
        .map((t) => t.skillId),
      attention,
    });
  }

  rows.sort((a, b) => ORDER[a.attention] - ORDER[b.attention] || (a.name ?? '').localeCompare(b.name ?? '') || a.studentId.localeCompare(b.studentId));

  const weakTopics: ClassWeakTopic[] = [...topicRates]
    .map(([skillId, rates]) => ({ skillId, avgRate: round(mean(rates)!), below: rates.filter((r) => r < CLASS_WEAK_BELOW).length, of: rates.length }))
    .filter((t) => t.avgRate < CLASS_WEAK_BELOW)
    .sort((a, b) => a.avgRate - b.avgRate || b.below - a.below || a.skillId.localeCompare(b.skillId))
    .slice(0, 3);
  const avg = (key: 'reading' | 'math') => {
    const m = mean(rows.flatMap((r) => (r[key] === null ? [] : [r[key]!])));
    return m === null ? null : round(m);
  };

  return {
    students: rows,
    summary: {
      students: rows.length,
      active7: rows.filter((r) => r.answers7 > 0).length,
      avgReading: avg('reading'),
      avgMath: avg('math'),
      needAttention: rows.filter((r) => r.attention === 'low' || r.attention === 'idle').length,
      weakTopics,
    },
  };
}

/**
 * How many different tasks of the assignment's topic the student has answered
 * since it was set (a «почему?» is not a task), up to what it asks for.
 */
export function assignmentProgress(log: readonly AnswerLogEntry[], assignment: Pick<ClassAssignment, 'skillId' | 'count' | 'createdAt'>, taskOf: (taskId: string) => Task | undefined): number {
  const since = Date.parse(assignment.createdAt);
  const done = new Set<string>();
  for (const e of log) {
    if (e.answer.type === 'explanation' || Date.parse(e.answeredAt) < since) continue;
    if (taskOf(e.taskId)?.skillIds.includes(assignment.skillId)) done.add(e.taskId);
  }
  return Math.min(done.size, assignment.count);
}
