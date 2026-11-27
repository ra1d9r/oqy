import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  CLASS_CODE_ALPHABET,
  CLASS_CODE_LENGTH,
  DEFAULT_TZ_OFFSET_MINUTES,
  ASSIGN_DUE_DAYS,
  MAX_ASSIGNMENTS,
  assignmentProgress,
  classOverview,
  dayAtOffset,
  isClassCode,
  normalizeClassCode,
  type ClassAssignRequest,
  type ClassAssignment,
  type ClassCreated,
  type ClassJoined,
  type ClassOverview,
  type ClassTasks,
} from '@orleu/core';
import type { SyncDeps } from './sync';

export type ClassFailure = { ok: false; status: 400 | 401 | 404; error: string };
export type ClassResult<T> = { ok: true; body: T } | ClassFailure;
const fail = (status: ClassFailure['status'], error: string): ClassFailure => ({ ok: false, status, error });

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');
const KEY_PREFIX = 'tk_';
/** The teacher's key: 120 random bits, shown once. */
const newKey = () => KEY_PREFIX + randomBytes(15).toString('hex');
const newCode = () => Array.from({ length: CLASS_CODE_LENGTH }, () => CLASS_CODE_ALPHABET[randomInt(CLASS_CODE_ALPHABET.length)]).join('');

/**
 * Teacher's classes without a teacher account: the key is the teacher.
 * The overview carries levels, activity and weak topics only: never an answer.
 */
export class ClassService {
  constructor(private readonly deps: SyncDeps) {}

  async create(name: string): Promise<ClassResult<ClassCreated>> {
    const now = (this.deps.now ?? (() => new Date()))();
    const teacherKey = newKey();
    // A clash of two random codes is rare; a few tries are plenty.
    for (let i = 0; i < 8; i++) {
      const code = newCode();
      const out = await this.deps.storage.createClass({ id: randomUUID(), code, name, keyHash: hashKey(teacherKey), createdAt: now.toISOString(), members: [], assignments: [] });
      if (out === 'ok') return { ok: true, body: { code, teacherKey, name } };
    }
    return fail(400, 'try_again');
  }

  async join(input: { code: string; studentId: string; name: string | null }): Promise<ClassResult<ClassJoined>> {
    if (!isClassCode(input.code)) return fail(400, 'invalid_code');
    const cls = await this.deps.storage.getClassByCode(normalizeClassCode(input.code));
    if (!cls) return fail(404, 'class_not_found');
    const now = (this.deps.now ?? (() => new Date()))();
    await this.deps.storage.joinClass(cls.id, { studentId: input.studentId, name: input.name, joinedAt: now.toISOString() });
    return { ok: true, body: { code: cls.code, name: cls.name } };
  }

  async leave(studentId: string): Promise<boolean> {
    return this.deps.storage.leaveClass(studentId);
  }

  async overview(teacherKey: string | undefined): Promise<ClassResult<ClassOverview>> {
    if (!teacherKey || !teacherKey.startsWith(KEY_PREFIX)) return fail(401, 'key_invalid');
    const cls = await this.deps.storage.getClassByKeyHash(hashKey(teacherKey));
    if (!cls) return fail(401, 'key_invalid');
    const now = (this.deps.now ?? (() => new Date()))();
    const byId = new Map(this.deps.pool.map((t) => [t.id, t]));
    const students = await Promise.all(
      cls.members.map(async (m) => {
        const entries = await this.deps.storage.getLog(m.studentId);
        return {
          studentId: m.studentId,
          name: m.name,
          log: entries.map((p) => ({ ...p.entry, localScore: p.kind === 'closed' ? p.score : null })),
          reviews: entries.flatMap((p) => (p.review ? [p.review] : [])),
        };
      }),
    );
    const dayOf = dayAtOffset(DEFAULT_TZ_OFFSET_MINUTES);
    const today = dayOf(now);
    // The level check counts as it does everywhere else (the student's profile, their QR card): the same numbers for the teacher.
    const isDiagnostic = (packId: string) => this.deps.fixedPacks?.some((d) => d.id === packId && (d.kind ?? 'closed') === 'closed') ?? false;
    const out = classOverview({ students, skills: this.deps.skills, taskOf: (id) => byId.get(id), isDiagnostic, today, dayOf });
    const assignments = (cls.assignments ?? []).map((a) => ({
      ...a,
      completed: students.filter((s) => assignmentProgress(s.log, a, (id) => byId.get(id)) >= a.count).length,
      of: students.length,
    }));
    // The teacher sees the name the student gave, never the internal id.
    return { ok: true, body: { name: cls.name, code: cls.code, assignments, students: out.students.map((s, i) => ({ ...s, studentId: `s${i + 1}` })), summary: out.summary } };
  }

  /** The teacher sets a topic for the class: N tasks, with or without a deadline. */
  async assign(teacherKey: string | undefined, input: ClassAssignRequest): Promise<ClassResult<ClassAssignment>> {
    const cls = await this.classOfKey(teacherKey);
    if (!cls) return fail(401, 'key_invalid');
    if (!this.deps.skills.some((s) => s.id === input.skillId)) return fail(400, 'unknown_skill');
    if ((cls.assignments ?? []).length >= MAX_ASSIGNMENTS) return fail(400, 'too_many');
    const now = (this.deps.now ?? (() => new Date()))();
    // Due at the end of that day (the Kazakhstan day, as the rest of the server counts days), not at the hour it was set.
    const endOfDay = (day: number) => new Date((day + 1) * 86_400_000 - DEFAULT_TZ_OFFSET_MINUTES * 60_000 - 1).toISOString();
    const due = input.dueDays !== null && (ASSIGN_DUE_DAYS as readonly number[]).includes(input.dueDays) ? endOfDay(dayAtOffset(DEFAULT_TZ_OFFSET_MINUTES)(now) + input.dueDays) : null;
    const assignment: ClassAssignment = { id: randomUUID(), skillId: input.skillId, count: input.count, createdAt: now.toISOString(), dueAt: due };
    await this.deps.storage.addAssignment(cls.id, assignment);
    return { ok: true, body: assignment };
  }

  async unassign(teacherKey: string | undefined, id: string): Promise<ClassResult<{ removed: boolean }>> {
    const cls = await this.classOfKey(teacherKey);
    if (!cls) return fail(401, 'key_invalid');
    return { ok: true, body: { removed: await this.deps.storage.removeAssignment(cls.id, id) } };
  }

  /** What a student in a class has to do: the open assignments (past their deadline they drop off). */
  async tasksFor(studentId: string): Promise<ClassResult<ClassTasks>> {
    const cls = await this.deps.storage.getClassOfStudent(studentId);
    if (!cls) return fail(404, 'not_in_class');
    const now = (this.deps.now ?? (() => new Date()))().getTime();
    return { ok: true, body: { name: cls.name, code: cls.code, assignments: (cls.assignments ?? []).filter((a) => a.dueAt === null || Date.parse(a.dueAt) >= now) } };
  }

  private async classOfKey(teacherKey: string | undefined) {
    if (!teacherKey || !teacherKey.startsWith(KEY_PREFIX)) return null;
    return this.deps.storage.getClassByKeyHash(hashKey(teacherKey));
  }
}
