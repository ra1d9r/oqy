import {
  Answer,
  AnswerLogEntry,
  Course,
  CourseSubmitResponse,
  answerMatchesTask,
  blockPack,
  checkClosedAnswer,
  courseProgress,
  isClosedTask,
  type CheckResult,
  type CourseBlock,
  type Review,
  type Task,
} from '@orleu/core';
import { apiBaseUrl, applySyncResponse, deviceTzOffset, SYNC_TIMEOUT_MS, type SyncOptions } from '../api/sync';
import { uuidv4 } from '../ids';
import type { AppStore } from '../storage/appStore';
import type { CourseFile, CourseFileStore } from '../storage/courseFile';

export type CourseOutcome = { status: 'ok' } | { status: 'offline' } | { status: 'error'; reason: string };

async function postJson(path: string, body: unknown, opts: SyncOptions): Promise<{ ok: true; json: unknown } | CourseOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? SYNC_TIMEOUT_MS);
  try {
    const res = await (opts.fetch ?? fetch)(`${(opts.baseUrl ?? apiBaseUrl()).replace(/\/+$/, '')}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return { status: 'error', reason: `http ${res.status}` };
    return { ok: true, json: JSON.parse(await res.text()) as unknown };
  } catch {
    return { status: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Downloads today's course while there is network. An open course is kept
 * (its answers too); a handed-in or sent one is replaced by the new one.
 */
export async function downloadCourse(store: AppStore, files: CourseFileStore, opts: SyncOptions = {}): Promise<CourseOutcome> {
  const user = await store.loadUser();
  if (!user) return { status: 'error', reason: 'no_user' };
  const current = await files.load();
  if (current?.status === 'queued') return { status: 'error', reason: 'queued' };
  const reply = await postJson('/course', { studentId: user.studentId, lang: user.lang, tzOffsetMinutes: deviceTzOffset() }, opts);
  if (!('ok' in reply)) return reply;
  const course = Course.safeParse(reply.json);
  if (!course.success || course.data.studentId !== user.studentId) return { status: 'error', reason: 'invalid_response' };
  if (current?.status === 'open' && current.course.id === course.data.id) return { status: 'ok' };
  await files.save({ course: course.data, entries: [], status: 'open' });
  return { status: 'ok' };
}

/** One answer of the course, checked on the device (closed tasks) and written to the course file only. */
export async function answerCourse(
  files: CourseFileStore,
  block: CourseBlock,
  task: Task,
  answer: Answer,
  now: Date = new Date(),
): Promise<{ entry: AnswerLogEntry; result: CheckResult | null }> {
  const file = await files.load();
  if (!file || file.status !== 'open') throw new Error('No open course');
  const parsed = Answer.parse(answer);
  if (!block.tasks.some((t) => t.id === task.id) || !answerMatchesTask(task, parsed)) throw new Error('Answer does not fit the course');
  if (file.entries.some((e) => e.packId === block.packId && e.taskId === task.id)) throw new Error('Already answered');
  const result = isClosedTask(task) ? checkClosedAnswer(task, parsed) : null;
  const entry = AnswerLogEntry.parse({
    id: uuidv4(),
    taskId: task.id,
    packId: block.packId,
    answer: parsed,
    answeredAt: now.toISOString(),
    mode: 'offline',
    localScore: result ? result.score : null,
    status: result ? 'checked' : 'pending',
  });
  await files.save({ ...file, entries: [...file.entries, entry] });
  return { entry, result };
}

/** «Сдать»: the file is closed and waits for the network. */
export async function handInCourse(files: CourseFileStore, now: Date = new Date()): Promise<void> {
  const file = await files.load();
  if (!file || file.status !== 'open') return;
  await files.save({ ...file, status: 'queued', submittedAt: now.toISOString() });
}

/**
 * Sends a handed-in file once. On success its answers go into the log (as
 * already sent) with the profile, reviews and plan the server returned.
 */
export async function sendCourse(store: AppStore, files: CourseFileStore, opts: SyncOptions = {}): Promise<CourseOutcome | null> {
  const file = await files.load();
  if (!file || file.status !== 'queued') return null;
  const user = await store.loadUser();
  if (!user) return { status: 'error', reason: 'no_user' };
  const profile = await store.loadProfile();
  const reply = await postJson(
    '/course/submit',
    {
      courseId: file.course.id,
      studentId: user.studentId,
      profileVersion: profile?.version ?? 0,
      submittedAt: file.submittedAt ?? new Date().toISOString(),
      entries: file.entries,
      lang: file.course.lang,
      tzOffsetMinutes: deviceTzOffset(),
    },
    opts,
  );
  if (!('ok' in reply)) return reply;
  const parsed = CourseSubmitResponse.safeParse(reply.json);
  if (!parsed.success || parsed.data.sync.profile.studentId !== user.studentId) return { status: 'error', reason: 'invalid_response' };
  const known = new Set((await store.readLog()).map((e) => e.id));
  for (const e of file.entries) if (!known.has(e.id)) await store.appendLog(e);
  await applySyncResponse(store, { log: file.entries }, parsed.data.sync);
  await files.save({ ...file, status: 'sent', sentAt: new Date().toISOString(), rejected: parsed.data.rejected });
  return { status: 'ok' };
}

/** What the course screen shows: progress, and for a sent file how many open answers the AI has checked. */
export function courseView(file: CourseFile, reviews: readonly Review[]) {
  const progress = courseProgress(file.course, file.entries);
  const open = file.entries.filter((e) => e.localScore === null);
  const checked = open.filter((e) => reviews.some((r) => r.entryId === e.id && r.status === 'checked')).length;
  const correct = file.entries.filter((e) => (e.localScore ?? 0) > 0).length;
  return { ...progress, open: open.length, checked, correct };
}

export { blockPack };
