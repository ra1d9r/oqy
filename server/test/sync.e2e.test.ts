import { describe, expect, it } from 'vitest';
import {
  MemoryLocalStore,
  SyncResponse,
  answerOffline,
  buildPack,
  buildSyncRequest,
  createProfile,
  correctAnswerOf,
  isClosedTask,
  maxScoreOf,
  applyAnswerToProfile,
  checkClosedAnswer,
  resolveFixedPack,
  REVIEW_TASKS,
  reviewPack,
  reviewPackId,
  type Answer,
  type Pack,
  type SyncRequest,
  type Task,
} from '@orleu/core';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';

const { tasks: all, skills, fixedPacks } = loadContent();
const tasks = all.filter((t) => t.lang === 'ru');
const T0 = new Date('2026-11-25T08:00:00.000Z');
const SYNC_AT = new Date('2026-11-25T14:00:00.000Z');
const STUDENT = 'stu-e2e';

function correctAnswer(task: Task): Answer {
  if (isClosedTask(task)) return correctAnswerOf(task);
  const text = 'Слова Армана: в среду физкультуры не было.';
  return task.format === 'investigation' ? { type: 'verdict', suspectId: task.culprit, text } : { type: 'free_text', text };
}

/** A wrong answer of the right type, for every closed format. */
function wrongAnswer(task: Task): Answer {
  switch (task.format) {
    case 'mcq_text':
    case 'who_said_what':
    case 'riddle':
      return { type: 'choice', optionId: task.options.find((o) => o.id !== task.answerKey)!.id };
    case 'find_error':
    case 'math_find_error':
      return { type: 'error_ref', location: task.options.find((o) => o.id !== task.errorLocation)!.id };
    case 'numeric':
      return { type: 'number', value: task.answer + 1 + task.tolerance * 2 };
    case 'error_hunt':
      return { type: 'error_set', locations: [] };
    case 'order':
      return { type: 'sequence', ids: [...task.answerOrder].reverse() };
    case 'match':
      // Every left card on the same right card: a card used twice earns nothing.
      return { type: 'pairs', pairs: task.left.map((l) => ({ left: l.id, right: task.right[0]!.id })) };
    case 'cloze':
      return { type: 'fill', values: Object.fromEntries(task.blanks.map((b) => [b.id, b.options.find((o) => o !== b.answer)!])) };
    default:
      return correctAnswer(task);
  }
}

async function setup() {
  const storage = new MemoryStorage();
  const rejected: string[] = [];
  const app = createApp({
    storage,
    pool: all,
    skills,
    fixedPacks,
    now: () => SYNC_AT,
    onRejected: (_e, reason) => rejected.push(reason),
  });

  // Server side: profile and the first pack, as if issued at enrolment.
  const profile = createProfile(
    STUDENT,
    skills.map((s) => s.id),
    T0,
  );
  const pack = buildPack(profile, tasks, 5, { now: T0, ensureOpen: false }) // closed-only loop;
  await storage.saveProfile(profile);
  await storage.savePack(pack);

  // Device side: the downloaded pack.
  const device = new MemoryLocalStore();
  await device.saveProfile(profile);
  await device.savePack(pack);

  const sync = async (body: unknown) => {
    const res = await app.request('/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as unknown };
  };
  return { storage, app, profile, pack, device, sync, rejected };
}

describe('pack -> offline answers -> log -> /sync -> profile -> new pack', () => {
  it('runs the whole loop and is idempotent', async () => {
    const { storage, profile, pack, device, sync } = await setup();
    expect(pack.tasks).toHaveLength(5);

    // Offline: 3 right, 2 wrong. "x of y" is shown right away.
    const scores = [];
    for (const [i, task] of pack.tasks.entries()) {
      const answer = i < 3 ? correctAnswer(task) : wrongAnswer(task);
      const at = new Date(T0.getTime() + (i + 1) * 60_000);
      const r = await answerOffline(device, pack, task.id, answer, { now: at });
      scores.push(r.packScore);
    }
    // Three right, two wrong; tasks scored by parts (order, match, cloze, error hunt) bring their own maximum.
    const right = pack.tasks.slice(0, 3).reduce((sum, t) => sum + (isClosedTask(t) ? maxScoreOf(t) : 0), 0);
    expect(scores.at(-1)).toEqual({ score: right, maxScore: pack.tasks.reduce((sum, t) => sum + (isClosedTask(t) ? maxScoreOf(t) : 0), 0) });

    const request = await buildSyncRequest(device, STUDENT);
    expect(request.log).toHaveLength(5);

    // First sync: profile changes, a fresh pack arrives.
    const first = await sync(request);
    expect(first.status).toBe(200);
    const res1 = SyncResponse.parse(first.json);
    expect(res1.profile.version).toBe(profile.version + 1);
    expect(res1.profile.skills).not.toEqual(profile.skills);
    expect(res1.pack.id).not.toBe(pack.id);
    expect(res1.pack.profileVersion).toBe(res1.profile.version);
    expect(res1.pack.tasks.length).toBeGreaterThan(0);
    const answeredIds = new Set(pack.tasks.map((t) => t.id));
    for (const t of res1.pack.tasks) expect(answeredIds.has(t.id), `${t.id} repeated`).toBe(false);
    expect(new Set(res1.pack.tasks.map((t) => t.id)).size).toBe(res1.pack.tasks.length);

    // Same log again: nothing is applied twice.
    const second = await sync(request);
    const res2 = SyncResponse.parse(second.json);
    expect(res2.profile).toEqual(res1.profile);
    expect(res2.pack.id).toBe(res1.pack.id);
    expect(await storage.getProfile(STUDENT)).toEqual(res1.profile);

    // Next round: old + new entries in one log, only the new ones count.
    await device.saveProfile(res1.profile);
    await device.savePack(res1.pack);
    const next = res1.pack.tasks[0]!;
    await answerOffline(device, res1.pack, next.id, correctAnswer(next), { now: SYNC_AT });
    const res3 = SyncResponse.parse((await sync(await buildSyncRequest(device, STUDENT))).json);
    expect(res3.profile.version).toBe(res1.profile.version + 1);
    expect(res3.pack.id).not.toBe(res1.pack.id);
  });

  it('re-checks closed answers on the server and ignores a forged localScore', async () => {
    const { pack, device, sync } = await setup();
    const task = pack.tasks.find(isClosedTask)!;
    const { entry } = await answerOffline(device, pack, task.id, wrongAnswer(task), { now: T0 });
    const forged: SyncRequest = {
      studentId: STUDENT,
      profileVersion: 0,
      log: [{ ...entry, localScore: 1 }],
    };
    const res = SyncResponse.parse((await sync(forged)).json);
    const before = createProfile(STUDENT, [], T0);
    const skill = res.profile.skills.find((s) => s.skillId === task.skillIds[0])!;
    expect(skill.mastery).toBeLessThan(before.skills[0]?.mastery ?? 0.5);
  });

  it('keeps open answers pending for the AI without touching the profile', async () => {
    const { storage, profile, device, sync } = await setup();
    const zhumbak = tasks.find((t) => t.format === 'zhumbak')!;
    const openPack: Pack = { id: 'pack-open', studentId: STUDENT, createdAt: T0.toISOString(), profileVersion: 0, tasks: [zhumbak] };
    await storage.savePack(openPack);

    const { entry } = await answerOffline(device, openPack, zhumbak.id, correctAnswer(zhumbak), { now: T0 });
    expect(entry.status).toBe('pending');
    const res = SyncResponse.parse((await sync(await buildSyncRequest(device, STUDENT))).json);
    expect(res.reviews).toEqual([{ entryId: entry.id, taskId: zhumbak.id, status: 'pending', grade: null }]);
    expect(res.profile.skills).toEqual(profile.skills);

    const again = SyncResponse.parse((await sync(await buildSyncRequest(device, STUDENT))).json);
    expect(again.reviews).toEqual(res.reviews);
  });

  it('drops entries for unknown packs, other students and double answers', async () => {
    const { pack, device, sync, rejected } = await setup();
    const task = pack.tasks[0]!;
    const { entry } = await answerOffline(device, pack, task.id, correctAnswer(task), { now: T0 });
    const log = [
      { ...entry, id: '11111111-1111-4111-8111-111111111111', packId: 'no-such-pack' },
      entry,
      { ...entry, id: '22222222-2222-4222-8222-222222222222' },
    ];
    const res = SyncResponse.parse((await sync({ studentId: STUDENT, profileVersion: 0, log })).json);
    expect(res.profile.version).toBe(1);
    expect(rejected).toEqual(['unknown pack', 'task already answered in this pack']);

    const other = await sync({ studentId: 'someone-else', profileVersion: 0, log: [{ ...entry, id: '33333333-3333-4333-8333-333333333333' }] });
    expect(SyncResponse.parse(other.json).profile.version).toBe(0);
    expect(rejected.at(-1)).toBe('unknown pack');
  });

  it('answers 400 to invalid requests', async () => {
    const { app, sync } = await setup();
    expect((await sync({ studentId: STUDENT })).status).toBe(400);
    expect((await sync({ studentId: STUDENT, profileVersion: 0, log: [{ id: 'x' }] })).status).toBe(400);
    const res = await app.request('/sync', { method: 'POST', body: '{oops', headers: { 'Content-Type': 'application/json' } });
    expect(res.status).toBe(400);
  });

  it('accepts the fixed diagnostic answered offline by a brand-new student', async () => {
    const { storage, sync, rejected } = await setup();
    const newcomer = 'stu-new-offline';
    const registeredAt = new Date('2026-11-25T07:00:00.000Z');
    const diag = resolveFixedPack(fixedPacks.find((p) => p.id === 'diagnostic-ru-v1')!, tasks, newcomer);

    // Device: registration, provisional profile, diagnostic, all without the server.
    const device = new MemoryLocalStore();
    let local = createProfile(newcomer, skills.map((s) => s.id), registeredAt);
    for (const [i, task] of diag.tasks.entries()) {
      const answer = i % 2 === 0 ? correctAnswer(task) : wrongAnswer(task);
      const at = new Date(registeredAt.getTime() + (i + 1) * 60_000);
      await answerOffline(device, diag, task.id, answer, { now: at });
      local = applyAnswerToProfile(local, task, checkClosedAnswer(task, answer), at, answer);
    }

    const res = SyncResponse.parse((await sync(await buildSyncRequest(device, newcomer))).json);
    expect(rejected).toEqual([]);
    expect(res.profile.version).toBe(1);
    const mastery = (p: { skills: { skillId: string; mastery: number }[] }) =>
      Object.fromEntries(p.skills.map((s) => [s.skillId, s.mastery]));
    expect(mastery(res.profile)).toEqual(mastery(local));
    for (const t of res.pack.tasks) expect(diag.tasks.some((d) => d.id === t.id), t.id).toBe(false);
    expect(await storage.getPack(diag.id)).toBeNull();
  });

  it('accepts answers in a review pack the device built, one per task per day', async () => {
    const { sync, rejected } = await setup();
    const student = 'stu-review';
    const day = Math.floor(T0.getTime() / 86_400_000);
    const today = reviewPack(tasks, student, 'ru', 'read.locate', day)!;
    const tomorrow = reviewPack(tasks, student, 'ru', 'read.locate', day + 1)!;
    expect(today.tasks.length).toBeGreaterThanOrEqual(REVIEW_TASKS);
    const [first, second] = today.tasks;

    const device = new MemoryLocalStore();
    await device.saveProfile(createProfile(student, skills.map((s) => s.id), T0));
    const at = (min: number) => ({ now: new Date(T0.getTime() + min * 60_000) });
    await answerOffline(device, today, first!.id, correctAnswer(first!), at(1));
    await answerOffline(device, today, second!.id, wrongAnswer(second!), at(2));
    await answerOffline(device, tomorrow, first!.id, correctAnswer(first!), at(60 * 24));
    // Forged or broken ids are not packs.
    const fake = { ...today, id: reviewPackId('ru', 'no.such.skill', day) };
    await answerOffline(device, fake, first!.id, correctAnswer(first!), at(3));

    const res = SyncResponse.parse((await sync(await buildSyncRequest(device, student))).json);
    expect(rejected).toEqual(['unknown pack']);
    expect(res.profile.version).toBe(1);
  });
});


describe('a sync never takes away unanswered tasks', () => {
  it('carries the unanswered rest of the current pack to the front of the new one', async () => {
    const { pack, device, sync } = await setup();
    for (const [i, task] of pack.tasks.slice(0, 2).entries()) {
      await answerOffline(device, pack, task.id, correctAnswer(task), { now: new Date(T0.getTime() + (i + 1) * 60_000) });
    }
    const request = await buildSyncRequest(device, STUDENT);
    expect(request.currentPackId).toBe(pack.id);

    const res = SyncResponse.parse((await sync(request)).json);
    const rest = pack.tasks.slice(2).map((t) => t.id);
    const ids = res.pack.tasks.map((t) => t.id);
    expect(res.pack.id).not.toBe(pack.id);
    expect(ids.slice(0, rest.length)).toEqual(rest);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of pack.tasks.slice(0, 2)) expect(ids).not.toContain(t.id);
    // The free slot goes to a zhumbak, so every pack has an AI-graded task.
    expect(res.pack.tasks.at(-1)!.format).toBe('zhumbak');
  });

  it('keeps a skipped diagnostic as the first lesson of a new student', async () => {
    const { sync } = await setup();
    const newcomer = 'stu-skipped-diag';
    const diag = resolveFixedPack(fixedPacks.find((p) => p.id === 'diagnostic-ru-v1')!, tasks, newcomer);
    const device = new MemoryLocalStore();
    await device.savePack(diag);

    const res = SyncResponse.parse((await sync(await buildSyncRequest(device, newcomer))).json);
    expect(res.pack.tasks.map((t) => t.id)).toEqual(diag.tasks.map((t) => t.id));
  });

  it('ignores a pack id that belongs to another student', async () => {
    const { storage, pack, device, sync } = await setup();
    const foreign: Pack = { ...pack, id: 'pack-of-someone-else', studentId: 'stu-other' };
    await storage.savePack(foreign);
    await storage.savePack(pack); // the student's own pack stays the latest one
    const task = pack.tasks[0]!;
    await answerOffline(device, pack, task.id, correctAnswer(task), { now: T0 });

    const request = { ...(await buildSyncRequest(device, STUDENT)), currentPackId: foreign.id };
    const res = SyncResponse.parse((await sync(request)).json);
    // Falls back to the student's own latest pack: its unanswered tasks come first.
    expect(res.pack.tasks.slice(0, 4).map((t) => t.id)).toEqual(pack.tasks.slice(1).map((t) => t.id));
  });
});
