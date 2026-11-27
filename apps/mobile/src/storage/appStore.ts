import { z } from 'zod';
import {
  AnswerLogEntry,
  AuthTokens,
  AvatarStyle,
  ClassResultCard,
  Look,
  DailyPlan,
  IsoDateTime,
  Lang,
  Pack,
  Profile,
  Review,
  type LocalStore,
  MAX_PLAN_SIZE,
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
  avatar: AvatarStyle.optional(),
  /** The flame and its tile (stage 8). */
  look: Look.optional(),
  /** Daily goal: items in the plan of the day (1–10, from the minutes); 4 without it. Synced with the account. */
  dailyGoal: z.number().int().min(1).max(MAX_PLAN_SIZE).optional(),
  /** Minutes a day chosen at the first start (12.10); the goal and the offline course follow from them. */
  dailyMinutes: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(30), z.literal(45), z.literal(60)]).optional(),
});
export type StudentUser = z.infer<typeof StudentUser>;

/** The login on this device. `expired`: the server refused to renew it; the student logs in again. */
export const StoredAccount = z.strictObject({
  email: z.string(),
  tokens: AuthTokens,
  expired: z.boolean().default(false),
});
export type StoredAccount = z.infer<typeof StoredAccount>;

const KEYS = {
  user: 'user',
  profile: 'profile',
  pack: 'pack',
  log: 'log',
  synced: 'syncedIds',
  reviews: 'reviews',
  lastSync: 'lastSyncAt',
  plan: 'plan',
  account: 'account',
  settingsDirty: 'settingsDirty',
  examplesSeen: 'examplesSeen',
  lessonsRead: 'lessonsRead',
  schoolClass: 'schoolClass',
} as const;

/** A summary a student showed by QR code, and when the teacher got it. */
export const ReceivedCard = z.strictObject({ card: ClassResultCard, receivedAt: z.string() });
export type ReceivedCard = z.infer<typeof ReceivedCard>;
const RECEIVED_CARDS = 'receivedCards';
/** A teacher's list is not an archive. */
const MAX_RECEIVED_CARDS = 300;

/** The teacher's classes live apart from the student's keys: signing a student out must not lock a teacher out. */
const TEACHER_CLASSES = 'teacherClasses';

/** A class this device's teacher opens: the secret key and what to call it before the server answers. */
export const TeacherClass = z.strictObject({ key: z.string().min(10).max(200), code: z.string().max(16), name: z.string().max(80) });
export type TeacherClass = z.infer<typeof TeacherClass>;

/** The class this student joined: what to show on the screen of the class. */
export const StoredClass = z.strictObject({ code: z.string(), name: z.string() });
export type StoredClass = z.infer<typeof StoredClass>;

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

  // --- Account -------------------------------------------------------------

  loadAccount() {
    return this.read(KEYS.account, StoredAccount);
  }

  saveAccount(account: StoredAccount) {
    return this.serial(async () => this.write(KEYS.account, StoredAccount.parse(account)));
  }

  /** The refresh token was refused: keep the email for the login form, never send the tokens again. */
  markAccountExpired() {
    return this.serial(async () => {
      const account = await this.read(KEYS.account, StoredAccount);
      if (account) await this.write(KEYS.account, { ...account, expired: true });
    });
  }

  /** Topics whose worked example the student has already read (methods M8): it is not shown again. */
  async loadExamplesSeen(): Promise<string[]> {
    return (await this.read(KEYS.examplesSeen, z.array(z.string()))) ?? [];
  }

  markExampleSeen(skillId: string) {
    return this.serial(async () => {
      const seen = new Set((await this.read(KEYS.examplesSeen, z.array(z.string()))) ?? []);
      seen.add(skillId);
      await this.write(KEYS.examplesSeen, [...seen]);
    });
  }

  /** Textbook lessons the student has opened (stage 10), as «module:stepId»: counted on the «Обучение» fork. */
  async loadLessonsRead(): Promise<string[]> {
    return (await this.read(KEYS.lessonsRead, z.array(z.string()))) ?? [];
  }

  markLessonRead(key: string) {
    return this.serial(async () => {
      const read = new Set((await this.read(KEYS.lessonsRead, z.array(z.string()))) ?? []);
      if (read.has(key)) return;
      read.add(key);
      await this.write(KEYS.lessonsRead, [...read]);
    });
  }

  /** The class this student joined with a teacher's code, if any. */
  async loadClass(): Promise<StoredClass | null> {
    return this.read(KEYS.schoolClass, StoredClass);
  }

  saveClass(value: StoredClass) {
    return this.serial(async () => this.write(KEYS.schoolClass, StoredClass.parse(value)));
  }

  clearClass() {
    return this.serial(async () => this.kv.removeItem(this.key(KEYS.schoolClass)));
  }

  /** The classes this device's teacher opens, oldest first. The keys stay on the device and go only to the server's class view. */
  async loadTeacherClasses(): Promise<TeacherClass[]> {
    return (await this.read(TEACHER_CLASSES, z.array(TeacherClass))) ?? [];
  }

  /** Adds a class, or updates its name and code when the key is already there. */
  saveTeacherClass(entry: TeacherClass) {
    return this.serial(async () => {
      const list = (await this.read(TEACHER_CLASSES, z.array(TeacherClass))) ?? [];
      const clean = TeacherClass.parse({ ...entry, key: entry.key.trim() });
      const at = list.findIndex((c) => c.key === clean.key);
      await this.write(TEACHER_CLASSES, at >= 0 ? list.map((c, i) => (i === at ? clean : c)) : [...list, clean]);
    });
  }

  /** Cards received by QR code, newest first. */
  async loadReceivedCards(): Promise<ReceivedCard[]> {
    return (await this.read(RECEIVED_CARDS, z.array(ReceivedCard))) ?? [];
  }

  /**
   * Keeps a card; a newer card of the same student (same class and name) replaces the older one.
   * A card with no name cannot be told apart from another student's, so it is never merged:
   * only the very same card scanned twice is kept once.
   */
  saveReceivedCard(entry: ReceivedCard) {
    return this.serial(async () => {
      const list = (await this.read(RECEIVED_CARDS, z.array(ReceivedCard))) ?? [];
      const same = (c: ReceivedCard) =>
        c.card.k === entry.card.k && (entry.card.n !== null ? c.card.n === entry.card.n : JSON.stringify(c.card) === JSON.stringify(entry.card));
      const older = list.find(same);
      // An older card than the one already here changes nothing.
      if (older && older.card.t > entry.card.t) return;
      await this.write(RECEIVED_CARDS, [ReceivedCard.parse(entry), ...list.filter((c) => !same(c))].slice(0, MAX_RECEIVED_CARDS));
    });
  }

  /** Clears the cards of one class code. */
  clearReceivedCards(classCode: string) {
    return this.serial(async () => {
      const list = (await this.read(RECEIVED_CARDS, z.array(ReceivedCard))) ?? [];
      const rest = list.filter((c) => c.card.k !== classCode);
      if (rest.length) await this.write(RECEIVED_CARDS, rest);
      else await this.kv.removeItem(this.key(RECEIVED_CARDS));
    });
  }

  /** Takes a class off this device; the class itself stays and opens again with its key. */
  removeTeacherClass(key: string) {
    return this.serial(async () => {
      const list = (await this.read(TEACHER_CLASSES, z.array(TeacherClass))) ?? [];
      const rest = list.filter((c) => c.key !== key.trim());
      if (rest.length) await this.write(TEACHER_CLASSES, rest);
      else await this.kv.removeItem(this.key(TEACHER_CLASSES));
    });
  }

  /** Settings changed on this device and not yet on the account. */
  async loadSettingsDirty(): Promise<boolean> {
    return (await this.read(KEYS.settingsDirty, z.boolean())) ?? false;
  }

  setSettingsDirty(dirty: boolean) {
    return this.serial(async () => (dirty ? this.write(KEYS.settingsDirty, true) : this.kv.removeItem(this.key(KEYS.settingsDirty))));
  }

  /** Logout: everything of this student leaves the device, so the next one sees none of it. */
  clearAll() {
    return this.serial(async () => {
      for (const name of Object.values(KEYS)) await this.kv.removeItem(this.key(name));
    });
  }

  /**
   * Login: this device becomes the account's. The one exception to the
   * append-only log: the account's log from the server replaces it, joined
   * with `keep` (answers of this device the server has not seen yet, which
   * stay unsent). Profile, pack and plan go; the next sync brings the
   * account's.
   */
  adoptAccount(input: { user: StudentUser; account: StoredAccount; log: readonly AnswerLogEntry[]; reviews: readonly Review[]; keep: readonly AnswerLogEntry[] }) {
    return this.serial(async () => {
      const server = new Set(input.log.map((e) => e.id));
      const log = [...input.log, ...input.keep.filter((e) => !server.has(e.id))]
        .map((e) => AnswerLogEntry.parse(e))
        .sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt));
      for (const name of [KEYS.profile, KEYS.pack, KEYS.plan, KEYS.lastSync]) await this.kv.removeItem(this.key(name));
      await this.write(KEYS.user, StudentUser.parse(input.user));
      await this.write(KEYS.log, log);
      await this.write(KEYS.synced, [...server]);
      await this.write(KEYS.reviews, input.reviews.map((r) => Review.parse(r)));
      await this.write(KEYS.account, StoredAccount.parse(input.account));
    });
  }

  loadLastSyncAt() {
    return this.read(KEYS.lastSync, IsoDateTime);
  }

  saveLastSyncAt(at: Date) {
    return this.serial(() => this.write(KEYS.lastSync, at.toISOString()));
  }
}
