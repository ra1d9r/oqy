import { z } from 'zod';
import {
  AnswerLogEntry,
  DailyPlan,
  IsoDateTime,
  Lang,
  Pack,
  Profile,
  Review,
  type LocalStore,
} from '@orleu/core';
import type { KeyValueStore } from './kv';

/**
 * What the student entered at registration. Stays on the device: only
 * `studentId` is ever sent to the server, never the name.
 */
export const StudentUser = z.strictObject({
  studentId: z.uuid(),
  /** null: a guest, the profile shows «Гость». */
  name: z.string().trim().min(1).max(60).nullable(),
  grade: z.union([z.literal(7), z.literal(8), z.literal(9)]),
  lang: Lang,
  createdAt: IsoDateTime,
  diagnostic: z.enum(['pending', 'done', 'skipped']),
  avatar: z.strictObject({ color: z.string().regex(/^#[0-9a-f]{6}$/i), pattern: z.number().int().min(0).max(3) }).optional(),
});
export type StudentUser = z.infer<typeof StudentUser>;

const KEYS = {
  user: 'user',
  profile: 'profile',
  pack: 'pack',
  log: 'log',
  synced: 'syncedIds',
  reviews: 'reviews',
  lastSync: 'lastSyncAt',
  plan: 'plan',
} as const;

/**
 * LocalStore from core on top of a key-value store (AsyncStorage on the
 * phone, localStorage on the web, a Map in tests), plus app data.
 *
 * - The answer log is append-only: there is no method to change or delete an
 *   entry. "Sent to the server" is tracked in a separate id set, so the log
 *   itself is never rewritten with new content.
 * - Every value is validated on read. A corrupted value reads as empty
 *   instead of crashing the app; a corrupted log entry is skipped.
 * - Writes go through one queue, so two quick answers cannot overwrite each
 *   other's log append.
 */
export class AppStore implements LocalStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly kv: KeyValueStore,
    private readonly prefix = 'orleu:',
  ) {}

  private key(name: string) {
    return this.prefix + name;
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async readJson(name: string): Promise<unknown> {
    const raw = await this.kv.getItem(this.key(name));
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }

  private async read<T>(name: string, schema: z.ZodType<T>): Promise<T | null> {
    const parsed = schema.safeParse(await this.readJson(name));
    return parsed.success ? parsed.data : null;
  }

  private write(name: string, value: unknown) {
    return this.kv.setItem(this.key(name), JSON.stringify(value));
  }

  // --- LocalStore ----------------------------------------------------------

  loadPack() {
    return this.read(KEYS.pack, Pack);
  }

  savePack(pack: Pack) {
    return this.serial(async () => this.write(KEYS.pack, Pack.parse(pack)));
  }

  loadProfile() {
    return this.read(KEYS.profile, Profile);
  }

  saveProfile(profile: Profile) {
    return this.serial(async () => this.write(KEYS.profile, Profile.parse(profile)));
  }

  appendLog(entry: AnswerLogEntry) {
    return this.serial(async () => {
      const valid = AnswerLogEntry.parse(entry);
      const log = await this.readLogUnsafe();
      if (log.some((e) => e.id === valid.id)) throw new Error(`Log entry ${valid.id} already exists`);
      await this.write(KEYS.log, [...log, valid]);
    });
  }

  async readLog(): Promise<readonly AnswerLogEntry[]> {
    await this.queue;
    return this.readLogUnsafe();
  }

  private async readLogUnsafe(): Promise<AnswerLogEntry[]> {
    const raw = await this.readJson(KEYS.log);
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item) => {
      const parsed = AnswerLogEntry.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
  }

  // --- App data ------------------------------------------------------------

  loadUser() {
    return this.read(KEYS.user, StudentUser);
  }

  /** The studentId is fixed at registration and cannot be changed later. */
  saveUser(user: StudentUser) {
    return this.serial(async () => {
      const valid = StudentUser.parse(user);
      const existing = await this.read(KEYS.user, StudentUser);
      if (existing && existing.studentId !== valid.studentId) {
        throw new Error('studentId is immutable');
      }
      await this.write(KEYS.user, valid);
    });
  }

  async loadSyncedIds(): Promise<Set<string>> {
    await this.queue;
    return new Set((await this.read(KEYS.synced, z.array(z.string()))) ?? []);
  }

  markSynced(entryIds: readonly string[]) {
    return this.serial(async () => {
      const ids = new Set((await this.read(KEYS.synced, z.array(z.string()))) ?? []);
      for (const id of entryIds) ids.add(id);
      await this.write(KEYS.synced, [...ids]);
    });
  }

  async loadReviews(): Promise<Review[]> {
    return (await this.read(KEYS.reviews, z.array(Review))) ?? [];
  }

  /** Merges reviews by entry id; a newer review of the same entry replaces the old one. */
  saveReviews(reviews: readonly Review[]) {
    return this.serial(async () => {
      const byId = new Map(((await this.read(KEYS.reviews, z.array(Review))) ?? []).map((r) => [r.entryId, r]));
      for (const r of reviews) byId.set(r.entryId, Review.parse(r));
      await this.write(KEYS.reviews, [...byId.values()]);
    });
  }

  /** Today's plan as the server sent it (the device builds its own when this one is not for today). */
  loadPlan() {
    return this.read(KEYS.plan, DailyPlan);
  }

  savePlan(plan: DailyPlan) {
    return this.serial(async () => this.write(KEYS.plan, DailyPlan.parse(plan)));
  }

  loadLastSyncAt() {
    return this.read(KEYS.lastSync, IsoDateTime);
  }

  saveLastSyncAt(at: Date) {
    return this.serial(() => this.write(KEYS.lastSync, at.toISOString()));
  }
}
