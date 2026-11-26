import {
  SyncResponse,
  answerMatchesTask,
  applyAnswerToProfile,
  resolveReviewPack,
  buildPack,
  checkClosedAnswer,
  mergePackChoice,
  packCandidates,
  hasFreshOwn,
  withTranslations,
  createProfile,
  isClosedTask,
  isSideline,
  newId as defaultNewId,
  resolveFixedPack,
  type FixedPackDefinition,
  type AnswerLogEntry,
  type Lang,
  type Pack,
  type Review,
  type Skill,
  type SyncRequest,
  type Task,
} from '@orleu/core';
import type { AiClient } from './ai/client';
import { AI_CHOICE_TIMEOUT_MS, RECENT_ANSWERS, chooseTasks, safeRationale } from './ai/choose';
import { AI_MAX_SCORE, gradeOpenAnswer } from './ai/grade';
import type { ProcessedEntry, Storage } from './storage';

export const DEFAULT_PACK_SIZE = 5;

/**
 * AI grading inside /sync is synchronous and bounded, so a sync over a weak
 * connection still fits the client timeout (40 s): at most AI_MAX_PER_SYNC
 * answers per request, graded in parallel, AI_SYNC_TIMEOUT_MS each with the
 * retry included. Whatever is not graded stays `pending` and is retried
 * on the next sync.
 */
export const AI_MAX_PER_SYNC = 4;
export const AI_SYNC_TIMEOUT_MS = 18_000;

export interface SyncAiDeps {
  client: AiClient;
  maxPerSync?: number;
  timeoutMs?: number;
  retries?: number;
  /** Called when the AI could not grade an entry (it stays pending). */
  onFailed?: (entryId: string, reason: string) => void;
  /** Let the AI choose the new tasks of a pack (default true). */
  choosePack?: boolean;
  choiceTimeoutMs?: number;
  /** Called when the AI choice failed or was unusable; the code pack is used. */
  onChoiceFailed?: (reason: string) => void;
}

export interface SyncDeps {
  storage: Storage;
  pool: readonly Task[];
  skills: readonly Skill[];
  /** Content-defined packs (same for everyone), accepted without being issued. */
  fixedPacks?: readonly FixedPackDefinition[];
  packSize?: number;
  now?: () => Date;
  newId?: () => string;
  /** Called for entries that were dropped (unknown pack, foreign task, wrong answer type). */
  onRejected?: (entry: AnswerLogEntry, reason: string) => void;
  /**
   * AI grader for open answers. Without it open answers stay `pending`.
   * Never pass a mock here in production: a missing key must mean "pending",
   * not a fake grade.
   */
  ai?: SyncAiDeps;
  /** Randomness for task selection, in [0, 1). Omit for deterministic packs (tests). */
  random?: () => number;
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
 *    a second answer to the same task of the same pack, and a second answer
 *    to the same open task in any pack.
 * 3. Closed entries: re-check with the key from the server's copy of the pack
 *    (an issued pack from storage, or a fixed pack such as the diagnostic),
 *    update the profile. Open entries: store as `pending` for the AI.
 * 4. AI step (if configured): grade pending open answers of this student,
 *    new ones and those left from earlier syncs, oldest first, within the
 *    per-sync limit. A valid AiGrade marks the review `checked` and is
 *    applied to the profile as score/10; anything else leaves it `pending`.
 * 5. If new entries were accepted: bump the profile version once and build a
 *    new pack: unanswered tasks of the current pack first, then the free
 *    slots chosen by the AI from candidates code narrowed down (mergePackChoice
 *    checks every id), or by code alone if the AI is off or fails. If only old answers got graded: bump the version and keep the
 *    current pack (the student may be in the middle of it). Otherwise return
 *    everything unchanged.
 */
export function processSync(request: SyncRequest, deps: SyncDeps): Promise<SyncResponse> {
  return withStudentLock(request.studentId, () => processSyncUnlocked(request, deps));
}

async function processSyncUnlocked(request: SyncRequest, deps: SyncDeps): Promise<SyncResponse> {
  const { storage, pool, skills } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const newId = deps.newId ?? defaultNewId;
  const { studentId } = request;

  const uniqueEntries = [...new Map(request.log.map((e) => [e.id, e])).values()];
  const processed = await storage.getProcessed(uniqueEntries.map((e) => e.id));
  const fresh = uniqueEntries
    .filter((e) => !processed.has(e.id))
    .sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt));

  // A student seen for the first time gets a profile dated at their first
  // answer (not at sync time), so offline answers count as SM-2 reviews and
  // the result matches the provisional profile the device computed.
  const firstAnswerAt = fresh[0] ? Math.min(Date.parse(fresh[0].answeredAt), now.getTime()) : now.getTime();
  let profile =
    (await storage.getProfile(studentId)) ??
    createProfile(
      studentId,
      skills.map((s) => s.id),
      new Date(firstAnswerAt),
    );

  const packCache = new Map<string, Pack | null>();
  const getPack = async (id: string) => {
    if (!packCache.has(id)) {
      const fixed = deps.fixedPacks?.find((d) => d.id === id);
      packCache.set(id, fixed ? resolveFixedPack(fixed, pool, studentId) : (resolveReviewPack(id, pool, studentId) ?? (await storage.getPack(id))));
    }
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
    // The same zhumbak may be in a lesson pack and in the library: it counts once.
    if (!isClosedTask(task) && answeredTaskIds.has(task.id)) {
      deps.onRejected?.(entry, 'open task already answered');
      continue;
    }
    answeredInPack.add(key);
    answeredTaskIds.add(task.id);
    // Client clock is not trusted to be in the future.
    const answeredAt = new Date(Math.min(Date.parse(entry.answeredAt), now.getTime()));

    const base = { studentId, entry, processedAt: now.toISOString() };
    if (isClosedTask(task)) {
      const result = checkClosedAnswer(task, entry.answer);
      profile = applyAnswerToProfile(profile, task, result, answeredAt, entry.answer);
      newlyProcessed.push({ ...base, kind: 'closed', score: result.score, review: null });
    } else {
      const review: Review = { entryId: entry.id, taskId: task.id, status: 'pending', grade: null };
      newlyProcessed.push({ ...base, kind: 'open', score: null, review });
    }
  }

  // AI step: newly accepted open answers plus those left pending earlier.
  const regraded: ProcessedEntry[] = [];
  if (deps.ai) {
    const fromEarlier = await storage.getPendingOpen(studentId);
    const fromNow = newlyProcessed.filter((p) => p.kind === 'open');
    const queue = [...fromEarlier, ...fromNow]
      .sort((a, b) => Date.parse(a.entry.answeredAt) - Date.parse(b.entry.answeredAt))
      .slice(0, deps.ai.maxPerSync ?? AI_MAX_PER_SYNC);

    const ai = deps.ai;
    const outcomes = await Promise.all(
      queue.map(async (item) => {
        const task = (await getPack(item.entry.packId))?.tasks.find((t) => t.id === item.entry.taskId);
        if (!task) return { item, task: null, outcome: null };
        const outcome = await gradeOpenAnswer(item.entry, task, ai.client, {
          timeoutMs: ai.timeoutMs ?? AI_SYNC_TIMEOUT_MS,
          // A reply in a wrong shape is usually fine on the second try; both fit the same time.
          budgetMs: ai.timeoutMs ?? AI_SYNC_TIMEOUT_MS,
          retries: ai.retries ?? 1,
        });
        return { item, task, outcome };
      }),
    );

    // Applied in answer order, so the profile does not depend on which call returned first.
    for (const { item, task, outcome } of outcomes) {
      if (!task || !outcome?.ok) {
        ai.onFailed?.(item.entry.id, task ? (outcome?.ok === false ? outcome.reason : 'error') : 'task not found');
        continue;
      }
      const answeredAt = new Date(Math.min(Date.parse(item.entry.answeredAt), now.getTime()));
      profile = applyAnswerToProfile(profile, task, { score: outcome.grade.score, maxScore: AI_MAX_SCORE }, answeredAt);
      const review: Review = { entryId: item.entry.id, taskId: task.id, status: 'checked', grade: outcome.grade };
      const updated: ProcessedEntry = { ...item, review };
      const i = newlyProcessed.findIndex((p) => p.entry.id === item.entry.id);
      if (i >= 0) newlyProcessed[i] = updated;
      else regraded.push(updated);
    }
  }

  // The student's language decides what is selected; fixed packs resolve from the whole pool.
  const lang: Lang = request.lang ?? 'ru';
  const own = pool.filter((t) => t.lang === lang);
  const other = pool.filter((t) => t.lang !== lang);
  // A solved task is solved in both languages.
  const done = withTranslations(answeredTaskIds);

  // Work in progress is never taken away: the unanswered tasks of the pack on
  // the device (as the client reports it, else the latest issued one) go first
  // into any new pack. A pack id of another student is ignored, and so is a
  // library: it is not work in progress.
  const library = deps.fixedPacks?.some((d) => d.id === request.currentPackId && isSideline(d)) ?? false;
  const reported = request.currentPackId && !library ? await getPack(request.currentPackId) : null;
  const current = reported?.studentId === studentId ? reported : await storage.getLatestPack(studentId);
  // Tasks in the other language give way after the student has switched, as long as there is something new in the chosen one.
  const freshOwn = hasFreshOwn(own, done, current);
  const keep = current ? current.tasks.filter((t) => !answeredTaskIds.has(t.id) && (t.lang === lang || !freshOwn)) : [];
  const nextPack = async (): Promise<Pack> => {
    const n = deps.packSize ?? DEFAULT_PACK_SIZE;
    const selection = { now, exclude: done, keep, ...(deps.random ? { random: deps.random } : {}) };
    // New tasks in the own language, then new ones in the other, and only then repeats.
    const fresh = (tasks: readonly Task[], except: ReadonlySet<string>) => tasks.filter((t) => !done.has(t.id) && !except.has(t.id));
    const ownPack = buildPack(profile, fresh(own, new Set()), n, { ...selection, id: newId() });
    const fill = (tasks: readonly Task[], have: readonly Task[]) =>
      n > have.length
        ? buildPack(profile, tasks, n - have.length, { ...selection, keep: [], ensureOpen: have.every(isClosedTask) }).tasks
        : [];
    const others = fill(fresh(other, withTranslations(ownPack.tasks.map((t) => t.id))), ownPack.tasks);
    const unique = [...ownPack.tasks, ...others];
    const repeats = fill(own.filter((t) => isClosedTask(t) && !unique.some((u) => u.id === t.id)), unique);
    const fallback: Pack = { ...ownPack, tasks: [...unique, ...repeats], selectedBy: 'code' };
    const ai = deps.ai;
    const free = n - keep.length;
    if (!ai || ai.choosePack === false || free <= 0) return fallback;

    // The AI chooses within the own language; code has already added the other one if it was needed.
    const candidates = packCandidates(profile, own, selection);
    if (candidates.length === 0) return fallback;
    // Latest answers including this sync's ones (not stored yet), newest first.
    const byEntry = new Map((await storage.getRecent(studentId, RECENT_ANSWERS)).map((p) => [p.entry.id, p]));
    for (const p of [...newlyProcessed, ...regraded]) byEntry.set(p.entry.id, p);
    const recent = [...byEntry.values()]
      .sort((a, b) => Date.parse(b.entry.answeredAt) - Date.parse(a.entry.answeredAt))
      .slice(0, RECENT_ANSWERS);

    const outcome = await chooseTasks(
      { lang, freeSlots: free, profile, skills, recent, kept: keep, candidates, pool, suggested: fallback.tasks.slice(keep.length), now },
      ai.client,
      { timeoutMs: ai.choiceTimeoutMs ?? AI_CHOICE_TIMEOUT_MS },
    );
    if (!outcome.ok) {
      ai.onChoiceFailed?.(outcome.reason);
      return fallback;
    }
    const merged = mergePackChoice({ fallback, keep, candidates, chosenIds: outcome.choice.taskIds, n });
    if (merged.accepted.length === 0) {
      ai.onChoiceFailed?.('no valid ids');
      return fallback;
    }
    const rationale = safeRationale(outcome.choice.rationale);
    return { ...fallback, tasks: merged.tasks, selectedBy: 'ai', ...(rationale ? { rationale } : {}) };
  };

  let pack: Pack | null;
  if (newlyProcessed.length > 0) {
    profile = { ...profile, version: profile.version + 1, updatedAt: now.toISOString() };
    pack = await nextPack();
    await storage.commitSync({ profile, entries: [...newlyProcessed, ...regraded], pack });
  } else if (regraded.length > 0) {
    profile = { ...profile, version: profile.version + 1, updatedAt: now.toISOString() };
    await storage.commitSync({ profile, entries: regraded, pack: null });
    pack = await storage.getLatestPack(studentId);
    if (!pack) {
      pack = await nextPack();
      await storage.commitSync({ profile, entries: [], pack });
    }
  } else {
    pack = await storage.getLatestPack(studentId);
    // After a switch of the language the pack changes without any new answers.
    const switched = pack?.tasks.some((t) => t.lang !== lang && !answeredTaskIds.has(t.id)) && hasFreshOwn(own, done, pack);
    if (!pack || switched) {
      pack = await nextPack();
      await storage.commitSync({ profile, entries: [], pack });
    }
  }

  const reviewsById = new Map<string, Review>();
  for (const p of [...processed.values(), ...newlyProcessed, ...regraded]) {
    if (p.review && p.studentId === studentId) reviewsById.set(p.entry.id, p.review);
  }
  // Reviews for the entries in this request, plus any graded now even if the
  // client did not resend them (the client merges reviews by entry id).
  const requested = new Set(uniqueEntries.map((e) => e.id));
  const reviews = [
    ...uniqueEntries.flatMap((e) => reviewsById.get(e.id) ?? []),
    ...regraded.filter((p) => !requested.has(p.entry.id)).flatMap((p) => (p.review ? [p.review] : [])),
  ];

  return SyncResponse.parse({ profile, reviews, pack });
}
