import {
  Answer,
  AnswerLogEntry,
  isClosedTask,
  type Pack,
  type Profile,
  type Review,
  type SyncRequest,
  type Task,
} from './contracts';
import { answerMatchesTask, checkClosedAnswer, maxScoreOf, type CheckResult, type ScoreResult } from './check';
import { newId } from './ids';
import { selectNextTasks } from './select';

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
 * Each task of a pack can be answered once; an open task once in any pack
 * (the same zhumbak may be in a lesson and in the library).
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
  if (log.some((e) => e.taskId === taskId && (e.packId === pack.id || !isClosedTask(task)))) {
    throw new Error(`Task ${taskId} is already answered`);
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
  const byId = new Map(pack.tasks.map((t) => [t.id, t]));
  let score = 0;
  let maxScore = 0;
  for (const e of log) {
    if (e.packId !== pack.id || e.localScore === null) continue;
    const task = byId.get(e.taskId);
    score += e.localScore;
    maxScore += task ? maxScoreOf(task) : 1;
  }
  return { score, maxScore };
}

/** One sync request carries at most this much, so a long offline period fits the server limits. */
export const SYNC_BATCH = { entries: 200, chars: 120_000 } as const;

/**
 * What the server still has to see: answers never sent, oldest first, then
 * open answers without a grade on the device (the reply that carried the
 * grade may have been lost). Resending is safe: the server ignores entries
 * it has already processed (idempotent by entry id).
 */
export function entriesToSend(log: readonly AnswerLogEntry[], synced: ReadonlySet<string>, reviews: readonly Review[]): AnswerLogEntry[] {
  const graded = new Set(reviews.filter((r) => r.status === 'checked').map((r) => r.entryId));
  const unsent = log.filter((e) => !synced.has(e.id));
  const awaiting = log.filter((e) => synced.has(e.id) && e.status === 'pending' && !graded.has(e.id));
  return [...unsent, ...awaiting];
}

/** Splits entries into requests within SYNC_BATCH. Nothing to send is one empty request: it still brings the pack. */
export function syncBatches(entries: readonly AnswerLogEntry[], limit: { entries: number; chars: number } = SYNC_BATCH): AnswerLogEntry[][] {
  const batches: AnswerLogEntry[][] = [[]];
  let chars = 0;
  for (const entry of entries) {
    const size = JSON.stringify(entry).length;
    const current = batches[batches.length - 1]!;
    if (current.length > 0 && (current.length >= limit.entries || chars + size > limit.chars)) {
      batches.push([entry]);
      chars = size;
    } else {
      current.push(entry);
      chars += size;
    }
  }
  return batches;
}

/** Without `log` the whole local log is sent. */
export async function buildSyncRequest(store: LocalStore, studentId: string, log?: readonly AnswerLogEntry[]): Promise<SyncRequest> {
  const profile = await store.loadProfile();
  const pack = await store.loadPack();
  return {
    studentId,
    profileVersion: profile?.version ?? 0,
    log: [...(log ?? (await store.readLog()))],
    ...(pack ? { currentPackId: pack.id } : {}),
  };
}

/**
 * Tasks of the pack still to do: not answered in this pack, and not answered
 * in any pack by an entry the server has not seen yet (a sync that was in
 * flight may have carried such a task into a new pack). An open task answered
 * anywhere is done for good.
 */
export function remainingInPack(pack: Pack, log: readonly AnswerLogEntry[], synced?: ReadonlySet<string>): Task[] {
  // Without `synced` only answers in this pack count (a re-issued task stays answerable).
  const done = new Set(log.filter((e) => e.packId === pack.id || (synced && !synced.has(e.id))).map((e) => e.taskId));
  const answered = new Set(log.map((e) => e.taskId));
  return pack.tasks.filter((t) => !done.has(t.id) && (isClosedTask(t) || !answered.has(t.id)));
}

/**
 * The device engine between syncs: the pack is a pool, not a fixed order.
 * The next task is the one selectNextTasks would pick from what is left:
 * due and weak skills first, difficulty close to the target. `skip` holds
 * tasks already done in this session.
 */
export function nextTaskInPack(
  profile: Profile | null,
  pack: Pack,
  log: readonly AnswerLogEntry[],
  synced?: ReadonlySet<string>,
  opts: { now?: Date; skip?: ReadonlySet<string>; bkt?: ReadonlyMap<string, number> } = {},
): Task | undefined {
  const left = remainingInPack(pack, log, synced).filter((t) => !opts.skip?.has(t.id));
  if (!profile || left.length === 0) return left[0];
  return selectNextTasks(profile, left, 1, { now: opts.now ?? new Date(), ...(opts.bkt ? { bkt: opts.bkt } : {}) })[0] ?? left[0];
}
