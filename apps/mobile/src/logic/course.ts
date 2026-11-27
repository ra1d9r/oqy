import {
  Answer,
  AnswerLogEntry,
  MAX_FREE_TEXT,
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
  courseBlocksForMinutes,
  COURSE_DAYS_AHEAD,
  dayAtOffset,
} from '@orleu/core';
import { parseJson, studentCall } from '../api/http';
import { applySyncResponse, deviceTzOffset, SYNC_TIMEOUT_MS, type SyncOptions } from '../api/sync';
import { uuidv4 } from '../ids';
import type { AppStore } from '../storage/appStore';
import type { CourseFile, CourseFileStore } from '../storage/courseFile';

export type CourseOutcome = { status: 'ok' } | { status: 'offline' } | { status: 'error'; reason: string };

async function postJson(store: AppStore, path: string, body: unknown, opts: SyncOptions): Promise<{ ok: true; json: unknown } | CourseOutcome> {
  const reply = await studentCall(store, path, body, { ...opts, timeoutMs: opts.timeoutMs ?? SYNC_TIMEOUT_MS });
  if (reply.kind === 'offline') return { status: 'offline' };
  if (reply.status === 401) return { status: 'error', reason: 'auth' };
  if (reply.status < 200 || reply.status >= 300) return { status: 'error', reason: `http ${reply.status}` };
  return { ok: true, json: parseJson(reply.text) };
}

/**
 * The day of the next course to download: today when nothing waits on the
 * phone, else the day after the last course not yet sent (scenario 23); null
 * when the phone already holds courses up to COURSE_DAYS_AHEAD days ahead.
 */
export function nextCourseAhead(files: readonly CourseFile[], today: number): number | null {
  const waiting = files.filter((f) => f.status !== 'sent');
  if (!waiting.length) return 0;
  const ahead = Math.max(0, Math.max(...waiting.map((f) => f.course.day)) + 1 - today);
  return ahead > COURSE_DAYS_AHEAD ? null : ahead;
}

/** The device's day, as the server counts it from the offset the phone sends. */
export const deviceDay = (now: Date = new Date()) => dayAtOffset(deviceTzOffset(now))(now);

/**
 * Downloads a course while there is network: today's, or, when courses
 * already wait on the phone (solved or not), the next day's — with other
 * tasks than theirs, so a few days without network each have their own
 * course (scenario 23). A course already on the phone is kept with its answers.
 */
export async function downloadCourse(store: AppStore, files: CourseFileStore, opts: SyncOptions = {}): Promise<CourseOutcome> {
  const user = await store.loadUser();
  if (!user) return { status: 'error', reason: 'no_user' };
  const all = await files.loadAll();
  const ahead = nextCourseAhead(all, deviceDay(opts.now?.()));
  if (ahead === null) return { status: 'error', reason: 'enough' };
  const exclude = all.filter((f) => f.status !== 'sent').flatMap((f) => f.course.blocks.flatMap((b) => b.tasks.map((t) => t.id)));
  // The course is cut to the student's minutes a day; without them, the full course.
  const reply = await postJson(
    store,
    '/course',
    {
      studentId: user.studentId,
      lang: user.lang,
      tzOffsetMinutes: deviceTzOffset(),
      ...(user.dailyMinutes ? { blocks: courseBlocksForMinutes(user.dailyMinutes) } : {}),
      ...(ahead > 0 ? { ahead } : {}),
      ...(exclude.length ? { exclude: [...new Set(exclude)].slice(0, 300) } : {}),
    },
    opts,
  );
  if (!('ok' in reply)) return reply;
  const course = Course.safeParse(reply.json);
  if (!course.success || course.data.studentId !== user.studentId) return { status: 'error', reason: 'invalid_response' };
  if (all.some((f) => f.course.id === course.data.id)) return { status: 'ok' };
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
 * «Почему?» to a right answer of the course: written into the course file
 * next to the answer and handed in with it (methods M2). Nothing goes to the
 * log until the file is sent, as with the answers themselves.
 */
export async function explainCourseAnswer(files: CourseFileStore, original: AnswerLogEntry, text: string, now: Date = new Date()): Promise<AnswerLogEntry> {
  const file = await files.load();
  if (!file || file.status !== 'open' || !file.entries.some((e) => e.id === original.id)) throw new Error('No open course with this answer');
  if (file.entries.some((e) => e.answer.type === 'explanation' && e.answer.entryId === original.id)) throw new Error('Already explained');
  const entry = AnswerLogEntry.parse({
    id: uuidv4(),
    taskId: original.taskId,
    packId: original.packId,
    answer: { type: 'explanation', entryId: original.id, text: text.trim().slice(0, MAX_FREE_TEXT) },
    answeredAt: now.toISOString(),
    mode: 'offline',
    localScore: null,
    status: 'pending',
  });
  await files.save({ ...file, entries: [...file.entries, entry] });
  return entry;
}

/**
 * Sends every handed-in course, one after another by day, each once; stops at
 * the first that does not go (no network), so the order holds (scenario 23).
 * On success a course's answers go into the log (as already sent) with the
 * profile, reviews and plan the server returned.
 */
export async function sendCourse(store: AppStore, files: CourseFileStore, opts: SyncOptions = {}): Promise<CourseOutcome | null> {
  let last: CourseOutcome | null = null;
  for (const file of (await files.loadAll()).filter((f) => f.status === 'queued')) {
    last = await sendOne(store, files, file, opts);
    if (last.status !== 'ok') break;
  }
  return last;
}

async function sendOne(store: AppStore, files: CourseFileStore, file: CourseFile, opts: SyncOptions): Promise<CourseOutcome> {
  const user = await store.loadUser();
  if (!user) return { status: 'error', reason: 'no_user' };
  const profile = await store.loadProfile();
  const reply = await postJson(
    store,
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
  // Open answers to check; a «почему?» is not a task of the course.
  const open = file.entries.filter((e) => e.localScore === null && e.answer.type !== 'explanation');
  const checked = open.filter((e) => reviews.some((r) => r.entryId === e.id && r.status === 'checked')).length;
  const correct = file.entries.filter((e) => (e.localScore ?? 0) > 0).length;
  return { ...progress, open: open.length, checked, correct };
}

export { blockPack };
