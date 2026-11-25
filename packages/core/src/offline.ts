import {
  Answer,
  AnswerLogEntry,
  isClosedTask,
  type Pack,
  type Profile,
  type SyncRequest,
} from './contracts';
import { answerMatchesTask, checkClosedAnswer, type CheckResult, type ScoreResult } from './check';
import { newId } from './ids';

/**
 * Device storage, kept abstract so the logic runs the same on a phone
 * (AsyncStorage/SQLite, later) and in tests (memory). The log is
 * append-only: there is no method to edit or delete an entry.
 */
export interface LocalStore {
  loadPack(): Promise<Pack | null>;
  savePack(pack: Pack): Promise<void>;
  loadProfile(): Promise<Profile | null>;
  saveProfile(profile: Profile): Promise<void>;
  appendLog(entry: AnswerLogEntry): Promise<void>;
  readLog(): Promise<readonly AnswerLogEntry[]>;
}

/** Deep copy so callers cannot mutate stored data. Data is plain JSON. */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class MemoryLocalStore implements LocalStore {
  private pack: Pack | null = null;
  private profile: Profile | null = null;
  private readonly log: AnswerLogEntry[] = [];

  async loadPack() {
    return this.pack && clone(this.pack);
  }
  async savePack(pack: Pack) {
    this.pack = clone(pack);
  }
  async loadProfile() {
    return this.profile && clone(this.profile);
  }
  async saveProfile(profile: Profile) {
    this.profile = clone(profile);
  }
  async appendLog(entry: AnswerLogEntry) {
    this.log.push(clone(entry));
  }
  async readLog() {
    return this.log.map((e) => clone(e));
  }
}

export interface OfflineAnswerResult {
  entry: AnswerLogEntry;
  /** Result of this task; null for open tasks (graded by AI at sync). */
  result: CheckResult | null;
  /** Running "x of y" over the closed tasks of this pack answered so far. */
  packScore: ScoreResult;
}

export interface AnswerOfflineOptions {
  now?: Date;
  newId?: () => string;
  mode?: AnswerLogEntry['mode'];
}

/**
 * Records one answer on the device.
 * Closed task: checked here against the key in the pack, logged as `checked`.
 * Open task: logged as `pending` with no score.
 * Each task of a pack can be answered once.
 */
export async function answerOffline(
  store: LocalStore,
  pack: Pack,
  taskId: string,
  answer: Answer,
  opts: AnswerOfflineOptions = {},
): Promise<OfflineAnswerResult> {
  const parsedAnswer = Answer.parse(answer);
  const task = pack.tasks.find((t) => t.id === taskId);
  if (!task) throw new Error(`Task ${taskId} is not in pack ${pack.id}`);
  if (!answerMatchesTask(task, parsedAnswer)) {
    throw new Error(`Answer type ${parsedAnswer.type} does not fit task format ${task.format}`);
  }

  const log = await store.readLog();
  if (log.some((e) => e.packId === pack.id && e.taskId === taskId)) {
    throw new Error(`Task ${taskId} in pack ${pack.id} is already answered`);
  }

  const result = isClosedTask(task) ? checkClosedAnswer(task, parsedAnswer) : null;
  const entry = AnswerLogEntry.parse({
    id: (opts.newId ?? newId)(),
    taskId,
    packId: pack.id,
    answer: parsedAnswer,
    answeredAt: (opts.now ?? new Date()).toISOString(),
    mode: opts.mode ?? 'offline',
    localScore: result ? result.score : null,
    status: result ? 'checked' : 'pending',
  });
  await store.appendLog(entry);

  return { entry, result, packScore: packScoreOf([...log, entry], pack) };
}

/** Sums the local scores of closed tasks of this pack that are in the log. */
export function packScoreOf(log: readonly AnswerLogEntry[], pack: Pack): ScoreResult {
  let score = 0;
  let maxScore = 0;
  for (const e of log) {
    if (e.packId !== pack.id || e.localScore === null) continue;
    score += e.localScore;
    maxScore += 1;
  }
  return { score, maxScore };
}

/**
 * The full log goes to the server every time. That is safe because the
 * server ignores entries it has already processed (idempotent by entry id).
 */
export async function buildSyncRequest(store: LocalStore, studentId: string): Promise<SyncRequest> {
  const profile = await store.loadProfile();
  const pack = await store.loadPack();
  return {
    studentId,
    profileVersion: profile?.version ?? 0,
    log: [...(await store.readLog())],
    ...(pack ? { currentPackId: pack.id } : {}),
  };
}
