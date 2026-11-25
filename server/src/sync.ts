import {
  SyncResponse,
  answerMatchesTask,
  applyAnswerToProfile,
  buildPack,
  checkClosedAnswer,
  createProfile,
  isClosedTask,
  newId as defaultNewId,
  type AnswerLogEntry,
  type Pack,
  type Review,
  type Skill,
  type SyncRequest,
  type Task,
} from '@orleu/core';
import type { ProcessedEntry, Storage } from './storage';

export const DEFAULT_PACK_SIZE = 5;

export interface SyncDeps {
  storage: Storage;
  pool: readonly Task[];
  skills: readonly Skill[];
  packSize?: number;
  now?: () => Date;
  newId?: () => string;
  /** Called for entries that were dropped (unknown pack, foreign task, wrong answer type). */
  onRejected?: (entry: AnswerLogEntry, reason: string) => void;
}

/** One sync at a time per student, so two parallel requests cannot double-apply. */
const locks = new Map<string, Promise<unknown>>();
async function withStudentLock<T>(studentId: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(studentId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  locks.set(studentId, run);
  try {
    return await run;
  } finally {
    if (locks.get(studentId) === run) locks.delete(studentId);
  }
}

/**
 * Applies a validated SyncRequest.
 *
 * 1. Load (or create) the profile. The server copy is the truth;
 *    request.profileVersion is accepted as information only for now.
 * 2. Drop entries already processed (by UUID), duplicates inside the request,
 *    and a second answer to the same task of the same pack.
 * 3. Closed entries: re-check with the key from the server's copy of the pack,
 *    update the profile. Open entries: store as `pending` for the AI.
 * 4. If anything new was applied: bump the profile version once and build a
 *    new pack. Otherwise return the latest pack unchanged.
 */
export function processSync(request: SyncRequest, deps: SyncDeps): Promise<SyncResponse> {
  return withStudentLock(request.studentId, () => processSyncUnlocked(request, deps));
}

async function processSyncUnlocked(request: SyncRequest, deps: SyncDeps): Promise<SyncResponse> {
  const { storage, pool, skills } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const newId = deps.newId ?? defaultNewId;
  const { studentId } = request;

  let profile =
    (await storage.getProfile(studentId)) ??
    createProfile(
      studentId,
      skills.map((s) => s.id),
      now,
    );

  const uniqueEntries = [...new Map(request.log.map((e) => [e.id, e])).values()];
  const processed = await storage.getProcessed(uniqueEntries.map((e) => e.id));
  const fresh = uniqueEntries
    .filter((e) => !processed.has(e.id))
    .sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt));

  const packCache = new Map<string, Pack | null>();
  const getPack = async (id: string) => {
    if (!packCache.has(id)) packCache.set(id, await storage.getPack(id));
    return packCache.get(id) ?? null;
  };

  const answered = await storage.getAnswered(studentId);
  const answeredInPack = new Set(answered.map((a) => `${a.packId}:${a.taskId}`));
  const answeredTaskIds = new Set(answered.map((a) => a.taskId));

  const newlyProcessed: ProcessedEntry[] = [];
  for (const entry of fresh) {
    const pack = await getPack(entry.packId);
    if (!pack || pack.studentId !== studentId) {
      deps.onRejected?.(entry, 'unknown pack');
      continue;
    }
    const task = pack.tasks.find((t) => t.id === entry.taskId);
    if (!task) {
      deps.onRejected?.(entry, 'task is not in pack');
      continue;
    }
    if (!answerMatchesTask(task, entry.answer)) {
      deps.onRejected?.(entry, 'answer type does not fit task');
      continue;
    }
    const key = `${pack.id}:${task.id}`;
    if (answeredInPack.has(key)) {
      deps.onRejected?.(entry, 'task already answered in this pack');
      continue;
    }
    answeredInPack.add(key);
    answeredTaskIds.add(task.id);
    // Client clock is not trusted to be in the future.
    const answeredAt = new Date(Math.min(Date.parse(entry.answeredAt), now.getTime()));

    const base = { studentId, entry, processedAt: now.toISOString() };
    if (isClosedTask(task)) {
      const result = checkClosedAnswer(task, entry.answer);
      profile = applyAnswerToProfile(profile, task, result, answeredAt);
      newlyProcessed.push({ ...base, kind: 'closed', score: result.score, review: null });
    } else {
      const review: Review = { entryId: entry.id, taskId: task.id, status: 'pending', grade: null };
      newlyProcessed.push({ ...base, kind: 'open', score: null, review });
    }
  }

  let pack: Pack | null;
  if (newlyProcessed.length > 0) {
    profile = { ...profile, version: profile.version + 1, updatedAt: now.toISOString() };
    pack = buildPack(profile, pool, deps.packSize ?? DEFAULT_PACK_SIZE, {
      now,
      id: newId(),
      exclude: answeredTaskIds,
    });
    await storage.commitSync({ profile, entries: newlyProcessed, pack });
  } else {
    pack = await storage.getLatestPack(studentId);
    if (!pack) {
      pack = buildPack(profile, pool, deps.packSize ?? DEFAULT_PACK_SIZE, { now, id: newId() });
      await storage.commitSync({ profile, entries: [], pack });
    }
  }

  const reviewsById = new Map<string, Review>();
  for (const p of [...processed.values(), ...newlyProcessed]) {
    if (p.review && p.studentId === studentId) reviewsById.set(p.entry.id, p.review);
  }
  const reviews = uniqueEntries.flatMap((e) => reviewsById.get(e.id) ?? []);

  return SyncResponse.parse({ profile, reviews, pack });
}
