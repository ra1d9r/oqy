import { describe, expect, it } from 'vitest';
import {
  MemoryLocalStore,
  SyncResponse,
  answerOffline,
  buildSyncRequest,
  createProfile,
  type OpenTask,
  type Pack,
  type Task,
} from '@orleu/core';
import { MockAiClient } from '../src/ai/client';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';
import type { SyncAiDeps } from '../src/sync';
import { replyWithScore } from './grade-reply';

const { tasks: all, skills } = loadContent();
const tasks = all.filter((t) => t.lang === 'ru');
const T0 = new Date('2026-11-25T08:00:00.000Z');
const SYNC_AT = new Date('2026-11-25T14:00:00.000Z');
const STUDENT = 'stu-ai';
const ZHUMBAK = tasks.find((t): t is OpenTask => t.format === 'zhumbak')!;

const grade = (score: number, errorType = 'none') => replyWithScore(score, { errorType });

/** Open tasks with distinct ids, so one pack can hold several of them. */
function openTasks(n: number): Task[] {
  return Array.from({ length: n }, (_, i) => ({ ...ZHUMBAK, id: `${ZHUMBAK.id}.copy${i}` }));
}

async function setup(ai: SyncAiDeps | undefined, packTasks: Task[] = [ZHUMBAK]) {
  const storage = new MemoryStorage();
  const failed: string[] = [];
  const app = createApp({
    storage,
    pool: all,
    skills,
    now: () => SYNC_AT,
    // These tests are about grading; the AI pack choice has its own tests (sync.choice.test.ts).
    // Grading only: the pack choice and the daily plan have their own tests.
    ai: ai && { choosePack: false, planDay: false, ...ai, onFailed: (_id, reason) => failed.push(reason) },
  });
  const profile = createProfile(
    STUDENT,
    skills.map((s) => s.id),
    T0,
  );
  const pack: Pack = { id: 'pack-open', studentId: STUDENT, createdAt: T0.toISOString(), profileVersion: 0, tasks: packTasks };
  await storage.saveProfile(profile);
  await storage.savePack(pack);

  const device = new MemoryLocalStore();
  await device.saveProfile(profile);
  await device.savePack(pack);

  const answer = async (task: Task, minute: number, text = 'Слова Армана: в среду физкультуры не было.') =>
    (await answerOffline(device, pack, task.id, { type: 'free_text', text }, { now: new Date(T0.getTime() + minute * 60_000) }))
      .entry;
  const sync = async () => {
    const res = await app.request('/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(await buildSyncRequest(device, STUDENT)),
    });
    expect(res.status).toBe(200);
    return SyncResponse.parse(await res.json());
  };
  return { storage, profile, pack, answer, sync, failed };
}

const mastery = (res: SyncResponse, skillId: string) => res.profile.skills.find((s) => s.skillId === skillId)!.mastery;

describe('/sync grades open answers with the AI', () => {
  it('marks the review checked, applies score/10 to the profile and is idempotent', async () => {
    const client = new MockAiClient([grade(9)]);
    const { profile, answer, sync } = await setup({ client });
    const entry = await answer(ZHUMBAK, 1);

    const res = await sync();
    expect(res.reviews).toEqual([
      {
        entryId: entry.id,
        taskId: ZHUMBAK.id,
        status: 'checked',
        grade: {
          score: 9,
          errorType: 'none',
          feedback: expect.any(String),
          nextStep: expect.any(String),
          criteria: ZHUMBAK.rubric.criteria.map((text, i) => ({ text, verdict: i < 3 ? 'met' : 'partial', note: expect.any(String) })),
        },
      },
    ]);
    expect(res.profile.version).toBe(profile.version + 1);
    for (const skillId of ZHUMBAK.skillIds) {
      expect(mastery(res, skillId)).toBeGreaterThan(0.5);
    }
    // Skills the task does not train are untouched.
    const untouched = res.profile.skills.filter((s) => !ZHUMBAK.skillIds.includes(s.skillId));
    expect(untouched).toEqual(profile.skills.filter((s) => !ZHUMBAK.skillIds.includes(s.skillId)));

    // Privacy: the prompt has neither the student id nor the entry/pack ids.
    const prompt = JSON.stringify(client.calls[0]);
    for (const secret of [STUDENT, entry.id, entry.packId]) expect(prompt).not.toContain(secret);

    // Same log again: no second AI call, nothing applied twice.
    const again = await sync();
    expect(client.calls).toHaveLength(1);
    expect(again.profile).toEqual(res.profile);
    expect(again.reviews).toEqual(res.reviews);
  });

  it('a low grade lowers mastery', async () => {
    const { answer, sync } = await setup({ client: new MockAiClient([grade(1, 'missing_evidence')]) });
    await answer(ZHUMBAK, 1, 'не знаю');
    const res = await sync();
    expect(res.reviews[0]?.grade?.score).toBe(1);
    for (const skillId of ZHUMBAK.skillIds) expect(mastery(res, skillId)).toBeLessThan(0.5);
  });

  it('keeps the answer pending on a bad AI reply and grades it on the next sync', async () => {
    const client = new MockAiClient(['это не JSON', 'это не JSON', grade(8)]);
    const { profile, answer, sync, failed } = await setup({ client });
    const entry = await answer(ZHUMBAK, 1);

    const first = await sync();
    expect(first.reviews).toEqual([{ entryId: entry.id, taskId: ZHUMBAK.id, status: 'pending', grade: null }]);
    expect(failed).toEqual(['invalid_json']);
    // The entry was accepted, so the version moves, but the open answer changed no skill.
    expect(first.profile.skills).toEqual(profile.skills);

    // No new answers, only the retry: version moves, the pack stays the same.
    const second = await sync();
    expect(second.reviews[0]).toMatchObject({ entryId: entry.id, status: 'checked', grade: { score: 8 } });
    expect(second.profile.version).toBe(first.profile.version + 1);
    expect(second.pack.id).toBe(first.pack.id);
    expect(second.profile.skills).not.toEqual(first.profile.skills);
  });

  it('does not hang the sync when the AI times out', async () => {
    const never = () => new Promise<string>(() => undefined);
    const { answer, sync, failed } = await setup({ client: new MockAiClient([never]), timeoutMs: 30 });
    await answer(ZHUMBAK, 1);
    const res = await sync();
    expect(res.reviews[0]?.status).toBe('pending');
    expect(failed).toEqual(['timeout']);
  });

  it('grades at most maxPerSync answers per request, oldest first', async () => {
    const open = openTasks(5);
    const client = new MockAiClient([grade(8), grade(8), grade(8), grade(8), grade(8)]);
    const { answer, sync } = await setup({ client, maxPerSync: 2 }, open);
    const entries = [];
    for (const [i, t] of open.entries()) entries.push(await answer(t, 10 - i)); // later tasks answered earlier

    const checkedIds = (res: SyncResponse) => res.reviews.filter((r) => r.status === 'checked').map((r) => r.entryId);
    const oldestFirst = [...entries].sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt)).map((e) => e.id);

    const r1 = await sync();
    expect(checkedIds(r1)).toHaveLength(2);
    expect(new Set(checkedIds(r1))).toEqual(new Set(oldestFirst.slice(0, 2)));
    const r2 = await sync();
    expect(checkedIds(r2)).toHaveLength(4);
    const r3 = await sync();
    expect(checkedIds(r3)).toHaveLength(5);
    expect(client.calls).toHaveLength(5);
    expect(r3.profile.version).toBe(3);
  });

  it('two syncs at the same time grade an answer once', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = async () => {
      await gate;
      return grade(8);
    };
    const client = new MockAiClient([slow, grade(3)]);
    const { answer, sync } = await setup({ client });
    await answer(ZHUMBAK, 1);

    const a = sync();
    const b = sync();
    await new Promise((r) => setTimeout(r, 20));
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(client.calls).toHaveLength(1);
    expect(ra.reviews[0]).toMatchObject({ status: 'checked', grade: { score: 8 } });
    expect(rb.reviews).toEqual(ra.reviews);
    expect(rb.profile).toEqual(ra.profile);
  });

  it('returns a review graded now even if the client did not resend that entry', async () => {
    const client = new MockAiClient(['сломанный ответ', 'сломанный ответ', grade(6)]);
    const { storage, answer, sync } = await setup({ client });
    const entry = await answer(ZHUMBAK, 1);
    await sync(); // accepted, AI failed -> pending

    // A request with an empty log (for example, a reinstalled app) still triggers the retry.
    const res = await (async () => {
      const app = createApp({ storage, pool: all, skills, now: () => SYNC_AT, ai: { client, choosePack: false, planDay: false } });
      const r = await app.request('/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: STUDENT, profileVersion: 1, log: [] }),
      });
      return SyncResponse.parse(await r.json());
    })();
    expect(res.reviews).toEqual([{ entryId: entry.id, taskId: ZHUMBAK.id, status: 'checked', grade: expect.objectContaining({ score: 6 }) }]);
  });

  it('without an AI client open answers stay pending (no fake grades)', async () => {
    const { answer, sync } = await setup(undefined);
    await answer(ZHUMBAK, 1);
    const res = await sync();
    expect(res.reviews[0]).toMatchObject({ status: 'pending', grade: null });
  });
});
