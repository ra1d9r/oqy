import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { AccountSettings, AnswerLogEntry, ClassAssignment, Course, DailyPlan, IsoDateTime, Pack, Profile, Review } from '@orleu/core';

/**
 * A log entry the server has already handled. Stored under the entry UUID:
 * that is what makes /sync idempotent.
 */
export const ProcessedEntry = z.strictObject({
  studentId: z.string(),
  entry: AnswerLogEntry,
  kind: z.enum(['closed', 'open']),
  /** Server-side score for closed tasks (the client's localScore is not trusted). */
  score: z.number().nullable(),
  /** Review state for open tasks; null for closed ones. */
  review: Review.nullable(),
  processedAt: z.string(),
  /** When the daily-plan analysis took this entry into account; each entry is analysed once. */
  analyzedAt: z.string().optional(),
});
export type ProcessedEntry = z.infer<typeof ProcessedEntry>;

/** Today's plan of a student and the key of the analysis that made it: day, language and the entry ids analysed. */
export const StoredPlan = z.strictObject({ plan: DailyPlan, key: z.string() });
export type StoredPlan = z.infer<typeof StoredPlan>;

/** An offline course as issued, and when its answers were handed in (once; later files change nothing). */
export const StoredCourse = z.strictObject({ course: Course, submittedAt: z.string().optional(), entryIds: z.array(z.string()).optional() });
export type StoredCourse = z.infer<typeof StoredCourse>;

/** An account: an email and a password hash bound to one student id. */
export const Account = z.strictObject({
  id: z.string(),
  email: z.string(),
  /** scrypt$N$r$p$salt$hash; the password itself is never stored. */
  passwordHash: z.string(),
  studentId: z.string(),
  settings: AccountSettings,
  createdAt: IsoDateTime,
  /** SHA-256 of the recovery code; an account made before codes has none until it asks for one. */
  recoveryHash: z.string().optional(),
});
export type Account = z.infer<typeof Account>;

/** A teacher's class: a code for the students, a hash of the teacher's secret key, and who joined. */
export const ClassRecord = z.strictObject({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  /** SHA-256 of the teacher's key; the key itself is shown once and never stored. */
  keyHash: z.string(),
  createdAt: IsoDateTime,
  members: z.array(z.strictObject({ studentId: z.string(), name: z.string().nullable(), joinedAt: IsoDateTime })),
  /** Topics the teacher set for the whole class; a class saved before them has none. */
  assignments: z.array(ClassAssignment).default([]),
});
export type ClassRecord = z.infer<typeof ClassRecord>;

/**
 * One login on one device. Tokens are kept as SHA-256 hashes only. A refresh
 * makes a new session in the same family and marks this one rotated; a
 * rotated refresh token used again means it leaked, and the family is revoked.
 */
export const AuthSession = z.strictObject({
  id: z.string(),
  accountId: z.string(),
  familyId: z.string(),
  accessHash: z.string(),
  accessExpiresAt: IsoDateTime,
  refreshHash: z.string(),
  refreshExpiresAt: IsoDateTime,
  createdAt: IsoDateTime,
  rotatedAt: IsoDateTime.optional(),
  revokedAt: IsoDateTime.optional(),
});
export type AuthSession = z.infer<typeof AuthSession>;

/** A guest's answers join an account: entries, packs and courses change owner, the dropped duplicates go. */
export interface StudentMerge {
  from: string;
  to: string;
  dropEntryIds: readonly string[];
  /** The account's profile replayed over the joined answers. */
  profile: Profile;
}

export interface SyncCommit {
  profile: Profile;
  entries: ProcessedEntry[];
  /** New pack to issue, or null to keep the current one. */
  pack: Pack | null;
}

/**
 * Everything the server persists. The Supabase adapter (later) must make
 * `commitSync` a single transaction.
 */
export interface Storage {
  getProfile(studentId: string): Promise<Profile | null>;
  saveProfile(profile: Profile): Promise<void>;
  getPack(packId: string): Promise<Pack | null>;
  getLatestPack(studentId: string): Promise<Pack | null>;
  savePack(pack: Pack): Promise<void>;
  getProcessed(entryIds: readonly string[]): Promise<Map<string, ProcessedEntry>>;
  /** (packId, taskId) of every processed answer of this student. */
  getAnswered(studentId: string): Promise<{ packId: string; taskId: string }[]>;
  /** Open answers of this student still waiting for an AI grade, oldest first. */
  getPendingOpen(studentId: string): Promise<ProcessedEntry[]>;
  /** The student's latest processed answers, newest first (for the AI pack choice). */
  getRecent(studentId: string, limit: number): Promise<ProcessedEntry[]>;
  /** Saves the commit. Entries are keyed by UUID, so re-saving an entry updates its review. */
  commitSync(commit: SyncCommit): Promise<void>;
  /** Every processed answer of this student, oldest first (the daily plan replays them). */
  getLog(studentId: string): Promise<ProcessedEntry[]>;
  getPlan(studentId: string): Promise<StoredPlan | null>;
  /** Saves the plan and marks these entries analysed, together. */
  savePlan(studentId: string, stored: StoredPlan, analyzedEntryIds: readonly string[], at: Date): Promise<void>;
  getCourse(courseId: string): Promise<StoredCourse | null>;
  /** The student's course for this day and language that is not handed in yet. */
  findOpenCourse(studentId: string, day: number, lang: string): Promise<StoredCourse | null>;
  saveCourse(stored: StoredCourse): Promise<void>;

  /** Every student with stored answers (for anonymous metrics). */
  listStudents(): Promise<string[]>;
  getAccount(accountId: string): Promise<Account | null>;
  getAccountByEmail(email: string): Promise<Account | null>;
  getAccountByStudent(studentId: string): Promise<Account | null>;
  /** Changes the password hash and/or the recovery hash of an account; false when there is no such account. */
  saveAccountSecrets(accountId: string, patch: { passwordHash?: string; recoveryHash?: string }): Promise<boolean>;
  /** Ends every login of the account (all devices). */
  revokeAccountSessions(accountId: string, at: Date): Promise<void>;
  /** Replaces the account's settings (name, grade, language, avatar, flame). */
  saveAccountSettings(accountId: string, settings: Account['settings']): Promise<Account | null>;
  /** Unique email and unique student id, checked and written in one step. */
  createAccount(account: Account): Promise<'ok' | 'email_taken' | 'student_taken'>;
  findSessionByRefresh(hash: string): Promise<AuthSession | null>;
  findSessionByAccess(hash: string): Promise<AuthSession | null>;
  /** Saves the session; sessions whose refresh token has expired are dropped on the way. */
  saveSession(session: AuthSession, now: Date): Promise<void>;
  revokeFamily(familyId: string, at: Date): Promise<void>;
  mergeStudent(merge: StudentMerge): Promise<void>;

  /** A new class; the code must be unique. */
  createClass(record: ClassRecord): Promise<'ok' | 'code_taken'>;
  getClassByCode(code: string): Promise<ClassRecord | null>;
  getClassByKeyHash(keyHash: string): Promise<ClassRecord | null>;
  /** The student joins this class; they are in one class at a time, so any other membership ends. */
  joinClass(classId: string, member: ClassRecord['members'][number]): Promise<void>;
  /** The student leaves their class; false when they were in none. */
  leaveClass(studentId: string): Promise<boolean>;
  /** The class a student is in, if any. */
  getClassOfStudent(studentId: string): Promise<ClassRecord | null>;
  addAssignment(classId: string, assignment: ClassAssignment): Promise<void>;
  /** Removes an assignment; false when the class had no such one. */
  removeAssignment(classId: string, assignmentId: string): Promise<boolean>;
}

export const Snapshot = z.strictObject({
  profiles: z.record(z.string(), Profile),
  packs: z.record(z.string(), Pack),
  latestPack: z.record(z.string(), z.string()),
  processed: z.record(z.string(), ProcessedEntry),
  /** Added with the daily plan; a snapshot saved before it has none. */
  plans: z.record(z.string(), StoredPlan).default({}),
  /** Added with the offline course. */
  courses: z.record(z.string(), StoredCourse).default({}),
  /** Added with accounts. */
  accounts: z.record(z.string(), Account).default({}),
  sessions: z.record(z.string(), AuthSession).default({}),
  /** Added with the teacher's class. */
  classes: z.record(z.string(), ClassRecord).default({}),
});
export type Snapshot = z.infer<typeof Snapshot>;

export const emptySnapshot = (): Snapshot => ({ profiles: {}, packs: {}, latestPack: {}, processed: {}, plans: {}, courses: {}, accounts: {}, sessions: {}, classes: {} });
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class MemoryStorage implements Storage {
  protected data: Snapshot;

  constructor(initial: Snapshot = emptySnapshot()) {
    this.data = {
      ...clone(initial),
      plans: clone(initial.plans ?? {}),
      courses: clone(initial.courses ?? {}),
      accounts: clone(initial.accounts ?? {}),
      sessions: clone(initial.sessions ?? {}),
      classes: clone(initial.classes ?? {}),
    };
  }

  /** Called after every write; the file adapter overrides it. */
  protected persist(): void {}

  async getProfile(studentId: string) {
    const p = this.data.profiles[studentId];
    return p ? clone(p) : null;
  }

  async saveProfile(profile: Profile) {
    this.data.profiles[profile.studentId] = clone(profile);
    this.persist();
  }

  async getPack(packId: string) {
    const p = this.data.packs[packId];
    return p ? clone(p) : null;
  }

  async getLatestPack(studentId: string) {
    const id = this.data.latestPack[studentId];
    return id ? this.getPack(id) : null;
  }

  async savePack(pack: Pack) {
    this.data.packs[pack.id] = clone(pack);
    this.data.latestPack[pack.studentId] = pack.id;
    this.persist();
  }

  async getProcessed(entryIds: readonly string[]) {
    const found = new Map<string, ProcessedEntry>();
    for (const id of entryIds) {
      const p = this.data.processed[id];
      if (p) found.set(id, clone(p));
    }
    return found;
  }

  async getAnswered(studentId: string) {
    return Object.values(this.data.processed)
      .filter((p) => p.studentId === studentId)
      .map((p) => ({ packId: p.entry.packId, taskId: p.entry.taskId }));
  }

  async getPendingOpen(studentId: string) {
    return Object.values(this.data.processed)
      .filter((p) => p.studentId === studentId && p.kind === 'open' && p.review?.status === 'pending')
      .sort((a, b) => Date.parse(a.entry.answeredAt) - Date.parse(b.entry.answeredAt))
      .map(clone);
  }

  async getRecent(studentId: string, limit: number) {
    return Object.values(this.data.processed)
      .filter((p) => p.studentId === studentId)
      .sort((a, b) => Date.parse(b.entry.answeredAt) - Date.parse(a.entry.answeredAt))
      .slice(0, limit)
      .map(clone);
  }

  async getLog(studentId: string) {
    return Object.values(this.data.processed)
      .filter((p) => p.studentId === studentId)
      .sort((a, b) => Date.parse(a.entry.answeredAt) - Date.parse(b.entry.answeredAt))
      .map(clone);
  }

  async getPlan(studentId: string) {
    const p = this.data.plans[studentId];
    return p ? clone(p) : null;
  }

  async savePlan(studentId: string, stored: StoredPlan, analyzedEntryIds: readonly string[], at: Date) {
    this.data.plans[studentId] = clone(stored);
    for (const id of analyzedEntryIds) {
      const p = this.data.processed[id];
      if (p && p.studentId === studentId && !p.analyzedAt) p.analyzedAt = at.toISOString();
    }
    this.persist();
  }

  async getCourse(courseId: string) {
    const c = this.data.courses[courseId];
    return c ? clone(c) : null;
  }

  async findOpenCourse(studentId: string, day: number, lang: string) {
    const c = Object.values(this.data.courses).find((x) => x.course.studentId === studentId && x.course.day === day && x.course.lang === lang && !x.submittedAt);
    return c ? clone(c) : null;
  }

  async saveCourse(stored: StoredCourse) {
    this.data.courses[stored.course.id] = clone(stored);
    this.persist();
  }

  async listStudents() {
    return [...new Set(Object.values(this.data.processed).map((p) => p.studentId))].sort();
  }

  async getAccount(accountId: string) {
    const a = this.data.accounts[accountId];
    return a ? clone(a) : null;
  }

  async getAccountByEmail(email: string) {
    const a = Object.values(this.data.accounts).find((x) => x.email === email);
    return a ? clone(a) : null;
  }

  async getAccountByStudent(studentId: string) {
    const a = Object.values(this.data.accounts).find((x) => x.studentId === studentId);
    return a ? clone(a) : null;
  }

  async saveAccountSecrets(accountId: string, patch: { passwordHash?: string; recoveryHash?: string }) {
    const a = this.data.accounts[accountId];
    if (!a) return false;
    if (patch.passwordHash) a.passwordHash = patch.passwordHash;
    if (patch.recoveryHash) a.recoveryHash = patch.recoveryHash;
    this.persist();
    return true;
  }

  async revokeAccountSessions(accountId: string, at: Date) {
    for (const s of Object.values(this.data.sessions)) {
      if (s.accountId === accountId && !s.revokedAt) s.revokedAt = at.toISOString();
    }
    this.persist();
  }

  async saveAccountSettings(accountId: string, settings: Account['settings']) {
    const a = this.data.accounts[accountId];
    if (!a) return null;
    a.settings = clone(settings);
    this.persist();
    return clone(a);
  }

  // No await between the checks and the write: two parallel registrations cannot both pass.
  async createAccount(account: Account) {
    const all = Object.values(this.data.accounts);
    if (all.some((a) => a.email === account.email)) return 'email_taken' as const;
    if (all.some((a) => a.studentId === account.studentId)) return 'student_taken' as const;
    this.data.accounts[account.id] = clone(account);
    this.persist();
    return 'ok' as const;
  }

  async findSessionByRefresh(hash: string) {
    const s = Object.values(this.data.sessions).find((x) => x.refreshHash === hash);
    return s ? clone(s) : null;
  }

  async findSessionByAccess(hash: string) {
    const s = Object.values(this.data.sessions).find((x) => x.accessHash === hash);
    return s ? clone(s) : null;
  }

  async saveSession(session: AuthSession, now: Date) {
    for (const [id, s] of Object.entries(this.data.sessions)) {
      if (Date.parse(s.refreshExpiresAt) < now.getTime()) delete this.data.sessions[id];
    }
    this.data.sessions[session.id] = clone(session);
    this.persist();
  }

  async revokeFamily(familyId: string, at: Date) {
    for (const s of Object.values(this.data.sessions)) {
      if (s.familyId === familyId && !s.revokedAt) s.revokedAt = at.toISOString();
    }
    this.persist();
  }

  async mergeStudent({ from, to, dropEntryIds, profile }: StudentMerge) {
    const drop = new Set(dropEntryIds);
    for (const [id, p] of Object.entries(this.data.processed)) {
      if (p.studentId !== from) continue;
      if (drop.has(id)) delete this.data.processed[id];
      else p.studentId = to;
    }
    for (const pack of Object.values(this.data.packs)) if (pack.studentId === from) pack.studentId = to;
    const latest = this.data.latestPack[to] ?? this.data.latestPack[from];
    if (latest) this.data.latestPack[to] = latest;
    delete this.data.latestPack[from];
    for (const c of Object.values(this.data.courses)) if (c.course.studentId === from) c.course.studentId = to;
    // Both plans were made from part of the answers; the next sync makes a new one from all of them.
    delete this.data.plans[from];
    delete this.data.plans[to];
    delete this.data.profiles[from];
    this.data.profiles[to] = clone(profile);
    // A guest who joined a class keeps their place when the answers move to an account.
    for (const cls of Object.values(this.data.classes)) {
      for (const m of cls.members) if (m.studentId === from) m.studentId = to;
      cls.members = cls.members.filter((m, i, all) => all.findIndex((x) => x.studentId === m.studentId) === i);
    }
    // One class at a time, as joinClass keeps it: if the guest and the account were in different classes, the latest join stays.
    const memberships = Object.values(this.data.classes).flatMap((cls) => cls.members.filter((m) => m.studentId === to).map((m) => ({ cls, m })));
    if (memberships.length > 1) {
      const keep = memberships.reduce((a, b) => (Date.parse(b.m.joinedAt) > Date.parse(a.m.joinedAt) ? b : a));
      for (const { cls } of memberships) if (cls !== keep.cls) cls.members = cls.members.filter((m) => m.studentId !== to);
    }
    this.persist();
  }

  async createClass(record: ClassRecord) {
    if (Object.values(this.data.classes).some((c) => c.code === record.code)) return 'code_taken' as const;
    this.data.classes[record.id] = clone(record);
    this.persist();
    return 'ok' as const;
  }

  async getClassByCode(code: string) {
    const c = Object.values(this.data.classes).find((x) => x.code === code);
    return c ? clone(c) : null;
  }

  async getClassByKeyHash(keyHash: string) {
    const c = Object.values(this.data.classes).find((x) => x.keyHash === keyHash);
    return c ? clone(c) : null;
  }

  async joinClass(classId: string, member: ClassRecord['members'][number]) {
    const target = this.data.classes[classId];
    if (!target) return;
    for (const c of Object.values(this.data.classes)) c.members = c.members.filter((m) => m.studentId !== member.studentId);
    target.members.push(clone(member));
    this.persist();
  }

  async getClassOfStudent(studentId: string) {
    const c = Object.values(this.data.classes).find((x) => x.members.some((m) => m.studentId === studentId));
    return c ? clone(c) : null;
  }

  async addAssignment(classId: string, assignment: ClassAssignment) {
    const cls = this.data.classes[classId];
    if (!cls) return;
    cls.assignments = [...(cls.assignments ?? []), clone(assignment)];
    this.persist();
  }

  async removeAssignment(classId: string, assignmentId: string) {
    const cls = this.data.classes[classId];
    if (!cls) return false;
    const before = (cls.assignments ?? []).length;
    cls.assignments = (cls.assignments ?? []).filter((a) => a.id !== assignmentId);
    if (cls.assignments.length === before) return false;
    this.persist();
    return true;
  }

  async leaveClass(studentId: string) {
    let left = false;
    for (const c of Object.values(this.data.classes)) {
      const rest = c.members.filter((m) => m.studentId !== studentId);
      if (rest.length !== c.members.length) left = true;
      c.members = rest;
    }
    if (left) this.persist();
    return left;
  }

  async commitSync({ profile, entries, pack }: SyncCommit) {
    this.data.profiles[profile.studentId] = clone(profile);
    for (const e of entries) this.data.processed[e.entry.id] = clone(e);
    if (pack) {
      this.data.packs[pack.id] = clone(pack);
      this.data.latestPack[pack.studentId] = pack.id;
    }
    this.persist();
  }
}

/** Same as MemoryStorage, but the whole state is mirrored into one JSON file. */
export class JsonFileStorage extends MemoryStorage {
  constructor(private readonly path: string) {
    super(existsSync(path) ? Snapshot.parse(JSON.parse(readFileSync(path, 'utf8'))) : emptySnapshot());
  }

  protected override persist(): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    renameSync(tmp, this.path);
  }
}
