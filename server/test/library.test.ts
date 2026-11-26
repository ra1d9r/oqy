import { describe, expect, it } from 'vitest';
import {
  MemoryLocalStore,
  SyncResponse,
  answerOffline,
  buildSyncRequest,
  createProfile,
  isLibrary,
  resolveFixedPack,
  type AnswerLogEntry,
  type Pack,
  type Task,
} from '@orleu/core';
import { MockAiClient } from '../src/ai/client';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';
import { replyWithScore } from './grade-reply';

const { tasks: all, skills, fixedPacks } = loadContent();
const tasks = all.filter((t) => t.lang === 'ru');
const libraryDef = fixedPacks.find((p) => isLibrary(p) && p.lang === 'ru')!;
const T0 = new Date('2026-11-25T08:00:00.000Z');
const STUDENT = 'stu-library';
const library = resolveFixedPack(libraryDef, tasks, STUDENT);
const closed = tasks.filter((t) => t.format === 'mcq_text').slice(0, 3);

async function setup(scores: number[], lesson: Task[] = closed) {
  const storage = new MemoryStorage();
  const rejected: string[] = [];
  const app = createApp({
    storage,
    pool: all,
    skills,
    fixedPacks,
    now: () => new Date('2026-11-25T14:00:00.000Z'),
    onRejected: (_entry, reason) => rejected.push(reason),
    ai: { client: new MockAiClient(scores.map((s) => replyWithScore(s))), choosePack: false },
  });
  const profile = createProfile(STUDENT, skills.map((s) => s.id), T0);
  const pack: Pack = { id: 'lesson-1', studentId: STUDENT, createdAt: T0.toISOString(), profileVersion: 0, tasks: lesson };
  await storage.saveProfile(profile);
  await storage.savePack(pack);
  const device = new MemoryLocalStore();
  await device.saveProfile(profile);
  await device.savePack(pack);

  const post = async (body: unknown) => {
    const res = await app.request('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect(res.status).toBe(200);
    return SyncResponse.parse(await res.json());
  };
  const answer = async (from: Pack, taskId: string, minute: number) =>
    (await answerOffline(device, from, taskId, { type: 'free_text', text: 'Слова не сходятся с фактами.' }, { now: new Date(T0.getTime() + minute * 60_000) })).entry;
  return { storage, profile, pack, device, post, answer, rejected, sync: async () => post(await buildSyncRequest(device, STUDENT)) };
}

/** A second answer to the same task that a device would not let through. */
const copyOf = (entry: AnswerLogEntry, packId: string, minute: number): AnswerLogEntry => ({
  ...entry,
  id: `00000000-0000-4000-8000-${String(minute).padStart(12, '0')}`,
  packId,
  answeredAt: new Date(T0.getTime() + minute * 60_000).toISOString(),
});

describe('the zhumbak library', () => {
  it('holds every zhumbak of the base once', () => {
    const all = tasks.filter((t) => t.format === 'zhumbak' && t.lang === 'ru').map((t) => t.id);
    expect([...libraryDef.taskIds].sort()).toEqual([...all].sort());
    expect(new Set(libraryDef.taskIds).size).toBe(libraryDef.taskIds.length);
  });

  it('an answer is graded, moves the profile, and the case does not come in lessons any more', async () => {
    const { answer, sync, profile, rejected, pack } = await setup([9]);
    const solved = library.tasks[0]!;
    const entry = await answer(library, solved.id, 1);
    const res = await sync();
    expect(rejected).toEqual([]);
    expect(res.reviews).toEqual([expect.objectContaining({ entryId: entry.id, status: 'checked', grade: expect.objectContaining({ score: 9 }) })]);
    expect(res.profile.version).toBe(profile.version + 1);
    for (const id of solved.skillIds) {
      const before = profile.skills.find((s) => s.skillId === id)!.mastery;
      expect(res.profile.skills.find((s) => s.skillId === id)!.mastery).toBeGreaterThan(before);
    }
    expect(res.pack.tasks.map((t) => t.id)).not.toContain(solved.id);
    // The lesson in progress goes on: its unanswered tasks are first.
    expect(res.pack.tasks.slice(0, 3).map((t) => t.id)).toEqual(pack.tasks.map((t) => t.id));
  });

  it('takes the case out of the lesson pack it is in', async () => {
    const shared = library.tasks[0]!;
    const { answer, sync } = await setup([8], [...closed, shared]);
    await answer(library, shared.id, 1);
    const res = await sync();
    expect(res.pack.tasks.slice(0, 3).map((t) => t.id)).toEqual(closed.map((t) => t.id));
    expect(res.pack.tasks.map((t) => t.id)).not.toContain(shared.id);
  });

  it.each([
    ['lesson, then library', 'lesson-1', libraryDef.id],
    ['library, then lesson', libraryDef.id, 'lesson-1'],
  ])('counts the same case once: %s', async (_name, firstPack, secondPack) => {
    const shared = library.tasks[0]!;
    const { storage, device, post, answer, sync, rejected } = await setup([9, 9], [...closed, shared]);
    const lesson = (await device.loadPack())!;
    const first = await answer(firstPack === 'lesson-1' ? lesson : library, shared.id, 1);
    const res = await sync();
    const again = await post({ studentId: STUDENT, profileVersion: res.profile.version, log: [copyOf(first, secondPack, 5)] });
    expect(rejected).toEqual(['open task already answered']);
    expect(again.profile).toEqual(res.profile);
    expect(await storage.getPendingOpen(STUDENT)).toEqual([]);
  });

  it('counts the same case once inside one request', async () => {
    const shared = library.tasks[0]!;
    const { post, answer, rejected, device } = await setup([9, 9], [...closed, shared]);
    const first = await answer((await device.loadPack())!, shared.id, 1);
    const res = await post({ studentId: STUDENT, profileVersion: 0, log: [first, copyOf(first, libraryDef.id, 5)] });
    expect(rejected).toEqual(['open task already answered']);
    expect(res.reviews.map((r) => r.entryId)).toEqual([first.id]);
  });

  it('is never the lesson in progress, even if a client says so', async () => {
    const { device, post } = await setup([]);
    const task = closed[0]!;
    await answerOffline(device, (await device.loadPack())!, task.id, { type: 'choice', optionId: 'a' }, { now: T0 });
    const res = await post({ ...(await buildSyncRequest(device, STUDENT)), currentPackId: libraryDef.id });
    expect(res.pack.tasks.slice(0, 2).map((t) => t.id)).toEqual(closed.slice(1).map((t) => t.id));
    expect(res.pack.tasks.filter((t) => t.format === 'zhumbak').length).toBeLessThanOrEqual(1);
  });

  it('a student who solved every case still gets full packs', async () => {
    const { answer, sync, device } = await setup(library.tasks.map(() => 8));
    for (const [i, t] of library.tasks.entries()) await answer(library, t.id, i + 1);
    let res = await sync();
    for (let i = 0; i < 3; i++) res = await sync();
    expect(res.reviews.filter((r) => r.status === 'checked')).toHaveLength(library.tasks.length);
    await device.savePack(res.pack);
    expect(res.pack.tasks).toHaveLength(5);
    expect(res.pack.tasks.some((t) => t.format === 'zhumbak')).toBe(false);
  });

  it('a closed task issued again in another pack still counts: only open ones are limited', async () => {
    const { storage, device, post, pack, rejected } = await setup([]);
    const task = closed[0]!;
    await storage.savePack({ ...pack, id: 'lesson-2' });
    const { entry } = await answerOffline(device, pack, task.id, { type: 'choice', optionId: 'a' }, { now: T0 });
    const res = await post({ studentId: STUDENT, profileVersion: 0, log: [entry] });
    const again = await post({ studentId: STUDENT, profileVersion: 1, log: [copyOf(entry, 'lesson-2', 5)] });
    expect(rejected).toEqual([]);
    expect(again.profile.version).toBe(res.profile.version + 1);
  });

  it('a closed task is not accepted through the library', async () => {
    const { post, rejected } = await setup([]);
    const entry: AnswerLogEntry = {
      id: '00000000-0000-4000-8000-000000000001',
      taskId: closed[0]!.id,
      packId: libraryDef.id,
      answer: { type: 'choice', optionId: 'a' },
      answeredAt: T0.toISOString(),
      mode: 'online',
      localScore: 1,
      status: 'checked',
    };
    await post({ studentId: STUDENT, profileVersion: 0, log: [entry] });
    expect(rejected).toEqual(['task is not in pack']);
  });
});

describe('resolveFixedPack', () => {
  const open = library.tasks[0]!.id;
  it('a library holds only open tasks, any other fixed pack only closed ones', () => {
    expect(() => resolveFixedPack({ id: 'x', lang: 'ru', kind: 'library', taskIds: [open, closed[0]!.id] }, tasks, 's')).toThrow(/must be open/);
    expect(() => resolveFixedPack({ id: 'x', lang: 'ru', taskIds: [closed[0]!.id, open] }, tasks, 's')).toThrow(/must be closed/);
    expect(() => resolveFixedPack({ id: 'x', lang: 'ru', kind: 'library', taskIds: ['nope'] }, tasks, 's')).toThrow(/unknown task/);
  });
});
