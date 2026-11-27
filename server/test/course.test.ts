import { describe, expect, it } from 'vitest';
import {
  COURSE_BLOCKS,
  Course,
  CourseSubmitResponse,
  MemoryLocalStore,
  answerOffline,
  blockPack,
  buildSyncRequest,
  correctAnswerOf,
  isClosedTask,
  resolveFixedPack,
  type Answer,
  type Task,
} from '@orleu/core';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';

const { tasks: all, skills, fixedPacks, routes } = loadContent();
const NOW = new Date('2026-11-25T08:00:00.000Z');
const STUDENT = 'stu-course';

const answerOf = (t: Task): Answer =>
  isClosedTask(t) ? correctAnswerOf(t) : t.format === 'investigation' ? { type: 'verdict', suspectId: t.culprit, text: 'Он был в классе.' } : { type: 'free_text', text: 'Ответ.' };

async function setup() {
  const storage = new MemoryStorage();
  const app = createApp({ storage, pool: all, skills, fixedPacks, routes, now: () => NOW });
  const post = async (path: string, body: unknown) => {
    const res = await app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, json: (await res.json()) as unknown };
  };
  // A student who took the level check yesterday and synced it.
  const device = new MemoryLocalStore();
  const diagnostic = resolveFixedPack(fixedPacks.find((p) => p.id === 'diagnostic-ru-v1')!, all, STUDENT);
  for (const [i, task] of diagnostic.tasks.entries()) {
    await answerOffline(device, diagnostic, task.id, answerOf(task), { now: new Date(NOW.getTime() - 86_400_000 + i * 60_000) });
  }
  expect((await post('/sync', { ...(await buildSyncRequest(device, STUDENT)), lang: 'ru', tzOffsetMinutes: 300 })).status).toBe(200);
  const download = async (studentId = STUDENT) => post('/course', { studentId, lang: 'ru', tzOffsetMinutes: 300 });
  return { storage, post, device, download };
}

describe('the offline course of the day', () => {
  it('is built from the plan candidates with the tasks inside, and downloading twice gives the same course', async () => {
    const { download } = await setup();
    const res = await download();
    expect(res.status).toBe(200);
    const course = Course.parse(res.json);
    expect(course.blocks.length).toBeGreaterThanOrEqual(5);
    expect(course.blocks.length).toBeLessThanOrEqual(COURSE_BLOCKS);
    expect(course.blocks.filter((b) => b.kind === 'zhumbak').length).toBeLessThanOrEqual(1);
    for (const b of course.blocks) {
      // Every block is answered in a pack the server already accepts.
      expect(b.packId).toMatch(b.kind === 'step' ? /^step\./ : b.kind === 'zhumbak' ? /^zhumbaktar-/ : /^review\.ru\./);
      expect(b.tasks.length).toBeGreaterThan(0);
    }
    expect(new Set(course.blocks.map((b) => b.module))).toEqual(new Set(['reading', 'math']));
    expect(Course.parse((await download()).json).id).toBe(course.id);
  });

  it('takes the file of answers once: graded, counted, and a resend changes nothing', async () => {
    const { storage, post, download } = await setup();
    const course = Course.parse((await download()).json);
    const file = new MemoryLocalStore();
    let minute = 0;
    for (const block of course.blocks.slice(0, 3)) {
      const pack = blockPack(course, block);
      for (const task of block.tasks) await answerOffline(file, pack, task.id, answerOf(task), { now: new Date(NOW.getTime() + ++minute * 60_000) });
    }
    const entries = await file.readLog();
    const forged = { ...entries[0]!, id: '00000000-0000-4000-8000-00000000ffff', packId: 'diagnostic-ru-v1' };
    const submission = { courseId: course.id, studentId: STUDENT, profileVersion: 1, submittedAt: NOW.toISOString(), entries: [...entries, forged], lang: 'ru', tzOffsetMinutes: 300 };

    const first = CourseSubmitResponse.parse((await post('/course/submit', submission)).json);
    expect(first).toMatchObject({ status: 'accepted', rejected: 1 });
    expect(first.sync.profile.version).toBe(2);
    const stored = await storage.getLog(STUDENT);
    for (const e of entries) expect(stored.some((p) => p.entry.id === e.id)).toBe(true);
    // The plan of the day already counts the course work.
    expect(first.sync.plan).toBeDefined();

    // The same file again (a lost reply), plus a late answer: nothing counted twice, nothing new.
    const late = course.blocks[3]!;
    await answerOffline(file, blockPack(course, late), late.tasks[0]!.id, answerOf(late.tasks[0]!), { now: new Date(NOW.getTime() + 99 * 60_000) });
    const again = CourseSubmitResponse.parse((await post('/course/submit', { ...submission, entries: await file.readLog() })).json);
    expect(again.status).toBe('already');
    expect(again.sync.profile.version).toBe(2);
    expect(again.rejected).toBe(1);
    expect((await storage.getLog(STUDENT)).length).toBe(stored.length);
    // After handing in, a new download is a new course.
    expect(Course.parse((await download()).json).id).not.toBe(course.id);
  });

  it('counts only what was answered: tasks left untouched in a half-done course stay unseen and come again (12.5)', async () => {
    const { storage, post, download } = await setup();
    const course = Course.parse((await download()).json);
    const step = course.blocks.find((b) => b.kind === 'step' && b.tasks.length >= 2)!;
    expect(step).toBeDefined();
    // One answer of the step block, nothing else: the student closed the app half-way.
    const file = new MemoryLocalStore();
    const first = step.tasks[0]!;
    await answerOffline(file, blockPack(course, step), first.id, answerOf(first), { now: new Date(NOW.getTime() + 60_000) });
    const res = CourseSubmitResponse.parse(
      (await post('/course/submit', { courseId: course.id, studentId: STUDENT, profileVersion: 1, submittedAt: NOW.toISOString(), entries: await file.readLog(), lang: 'ru', tzOffsetMinutes: 300 })).json,
    );
    expect(res.status).toBe('accepted');

    const courseTaskIds = new Set(course.blocks.flatMap((b) => b.tasks.map((t) => t.id)));
    const logged = (await storage.getLog(STUDENT)).filter((p) => courseTaskIds.has(p.entry.taskId));
    // Only the one answer is in the log: no entry, score or review for the untouched tasks.
    expect(logged.map((p) => p.entry.taskId)).toEqual([first.id]);

    // The next course still offers the step's untouched tasks: they were never seen.
    const next = Course.parse((await download()).json);
    const nextIds = new Set(next.blocks.flatMap((b) => b.tasks.map((t) => t.id)));
    expect(step.tasks.slice(1).some((t) => nextIds.has(t.id))).toBe(true);
    expect(nextIds.has(first.id)).toBe(false);
  });

  it('cuts the course to the blocks the student asked for (minutes a day, 12.10)', async () => {
    const { post } = await setup();
    const short = Course.parse((await post('/course', { studentId: STUDENT, lang: 'ru', tzOffsetMinutes: 300, blocks: 2 })).json);
    expect(short.blocks.length).toBeLessThanOrEqual(2);
    expect(short.blocks.length).toBeGreaterThan(0);
  });

  it('gives a later day course with other tasks; both are handed in, in order, once each (scenario 23)', async () => {
    const { storage, post, download } = await setup();
    const first = Course.parse((await download()).json);
    const firstIds = first.blocks.flatMap((b) => b.tasks.map((t) => t.id));
    const ask = { studentId: STUDENT, lang: 'ru', tzOffsetMinutes: 300, ahead: 1, exclude: firstIds };
    const second = Course.parse((await post('/course', ask)).json);
    expect(second.id).not.toBe(first.id);
    expect(second.day).toBe(first.day + 1);
    expect(second.blocks.flatMap((b) => b.tasks.map((t) => t.id)).filter((id) => firstIds.includes(id))).toEqual([]);
    // Downloading it again (a lost reply) gives the same course.
    expect(Course.parse((await post('/course', ask)).json).id).toBe(second.id);

    // Both solved without network, handed in later, in order.
    let minute = 0;
    const solve = async (course: Course) => {
      const file = new MemoryLocalStore();
      for (const block of course.blocks) {
        const pack = blockPack(course, block);
        for (const task of block.tasks) await answerOffline(file, pack, task.id, answerOf(task), { now: new Date(NOW.getTime() + ++minute * 60_000) });
      }
      return file.readLog();
    };
    const a = await solve(first);
    const b = await solve(second);
    const hand = (course: Course, entries: unknown[], profileVersion: number) =>
      post('/course/submit', { courseId: course.id, studentId: STUDENT, profileVersion, submittedAt: NOW.toISOString(), entries, lang: 'ru', tzOffsetMinutes: 300 });
    const r1 = CourseSubmitResponse.parse((await hand(first, a, 1)).json);
    expect(r1).toMatchObject({ status: 'accepted', rejected: 0 });
    const r2 = CourseSubmitResponse.parse((await hand(second, b, r1.sync.profile.version)).json);
    expect(r2).toMatchObject({ status: 'accepted', rejected: 0 });
    const stored = await storage.getLog(STUDENT);
    for (const e of [...a, ...b]) expect(stored.some((p) => p.entry.id === e.id)).toBe(true);
    // A resend of the first after the second changes nothing.
    expect(CourseSubmitResponse.parse((await hand(first, a, r2.sync.profile.version)).json).status).toBe('already');
    expect((await storage.getLog(STUDENT)).length).toBe(stored.length);
  });

  it('takes a «почему?» written in the course file next to its answer, once (M2)', async () => {
    const { storage, post, download } = await setup();
    const course = Course.parse((await download()).json);
    const file = new MemoryLocalStore();
    const block = course.blocks.find((b) => b.tasks.some(isClosedTask))!;
    const task = block.tasks.find(isClosedTask)!;
    const { entry } = await answerOffline(file, blockPack(course, block), task.id, answerOf(task), { now: new Date(NOW.getTime() + 60_000) });
    const why = { ...entry, id: '00000000-0000-4000-8000-0000000000e1', answer: { type: 'explanation' as const, entryId: entry.id, text: 'Потому что так сказано в тексте.' }, localScore: null, status: 'pending' as const };
    const twice = { ...why, id: '00000000-0000-4000-8000-0000000000e2' };
    const orphan = { ...why, id: '00000000-0000-4000-8000-0000000000e3', answer: { ...why.answer, entryId: '00000000-0000-4000-8000-0000000000ff' } };
    const submission = { courseId: course.id, studentId: STUDENT, profileVersion: 1, submittedAt: NOW.toISOString(), entries: [entry, why, twice, orphan], lang: 'ru', tzOffsetMinutes: 300 };
    const res = CourseSubmitResponse.parse((await post('/course/submit', submission)).json);
    expect(res).toMatchObject({ status: 'accepted', rejected: 2 });
    expect(res.sync.reviews.find((r) => r.entryId === why.id)).toMatchObject({ status: 'pending' });
    const stored = await storage.getLog(STUDENT);
    expect(stored.filter((p) => p.entry.answer.type === 'explanation').map((p) => p.entry.id)).toEqual([why.id]);
  });

  it('refuses an unknown course and another student\'s course', async () => {
    const { post, download } = await setup();
    const course = Course.parse((await download()).json);
    const base = { profileVersion: 0, submittedAt: NOW.toISOString(), entries: [] };
    expect((await post('/course/submit', { ...base, courseId: 'nope', studentId: STUDENT })).status).toBe(404);
    expect((await post('/course/submit', { ...base, courseId: course.id, studentId: 'someone-else' })).status).toBe(404);
    expect((await post('/course', { lang: 'ru' })).status).toBe(400);
  });
});
