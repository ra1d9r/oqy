import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { AnswerLogEntry, Course, DailyPlan, Pack, Profile, Review } from '@orleu/core';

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
});
export type Snapshot = z.infer<typeof Snapshot>;

export const emptySnapshot = (): Snapshot => ({ profiles: {}, packs: {}, latestPack: {}, processed: {}, plans: {}, courses: {} });
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class MemoryStorage implements Storage {
  protected data: Snapshot;

  constructor(initial: Snapshot = emptySnapshot()) {
    this.data = { ...clone(initial), plans: clone(initial.plans ?? {}), courses: clone(initial.courses ?? {}) };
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
