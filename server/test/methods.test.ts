import { describe, expect, it } from 'vitest';
import {
  MemoryLocalStore,
  SyncResponse,
  answerOffline,
  buildSyncRequest,
  correctAnswerOf,
  isClosedTask,
  resolveFixedPack,
  routeProgress,
  maxOfPool,
  stepAttemptPack,
  stepAttemptPackId,
  type AnswerLogEntry,
  type ClosedTask,
  type Pack,
} from '@orleu/core';
import { MockAiClient } from '../src/ai/client';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';
import { reply } from './grade-reply';

const { tasks: all, skills, fixedPacks, routes } = loadContent();
const NOW = new Date('2026-11-25T08:00:00.000Z');
const STUDENT = 'stu-methods';
const route = routes.find((r) => r.module === 'reading' && r.lang === 'ru')!;
const isOpen = (id: string) => !isClosedTask(all.find((t) => t.id === id)!);

function wrongOf(task: ClosedTask) {
  const right = correctAnswerOf(task);
  if (right.type === 'choice' && 'options' in task) return { type: 'choice' as const, optionId: task.options.find((o) => o.id !== right.optionId)!.id };
  if (right.type === 'error_ref' && 'options' in task) return { type: 'error_ref' as const, location: task.options.find((o) => o.id !== right.location)!.id };
  if (right.type === 'number') return { type: 'number' as const, value: right.value + 1000 };
  return { type: 'error_set' as const, locations: [] };
}

async function setup(ai?: MockAiClient, maxPerSync?: number) {
  const storage = new MemoryStorage();
  const rejected: string[] = [];
  const app = createApp({
    storage,
    pool: all,
    skills,
    fixedPacks,
    routes,
    now: () => NOW,
    onRejected: (_e, reason) => rejected.push(reason),
    ...(ai ? { ai: { client: ai, choosePack: false, planDay: false, ...(maxPerSync ? { maxPerSync } : {}) } } : {}),
  });
  const device = new MemoryLocalStore();
  let minute = 0;
  const at = () => ({ now: new Date(NOW.getTime() - 3_600_000 + ++minute * 60_000) });
  const sync = async () => {
    const res = await app.request('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(await buildSyncRequest(device, STUDENT)), lang: 'ru' }) });
    expect(res.status).toBe(200);
    return SyncResponse.parse(await res.json());
  };
  const explain = async (original: AnswerLogEntry, text = 'Потому что в тексте прямо сказано, что брат покормил кур.') => {
    const e: AnswerLogEntry = { ...original, id: crypto.randomUUID(), answer: { type: 'explanation', entryId: original.id, text }, localScore: null, status: 'pending', answeredAt: at().now.toISOString() };
    await device.appendLog(e);
    return e;
  };
  return { storage, device, at, sync, explain, rejected };
}

describe('self-explanation on the server', () => {
  it('grades a «почему?» to a right answer with the AI, without moving the skill rate; one per answer', async () => {
    const client = new MockAiClient([JSON.stringify(reply(['met', 'met', 'partial']))]);
    const { device, at, sync, explain, rejected } = await setup(client);
    const step = resolveFixedPack(fixedPacks.find((d) => d.id === stepAttemptPackId(route, route.chapters[0]!.steps[0]!, 1))!, all, STUDENT);
    const task = step.tasks.find(isClosedTask)! as ClosedTask;
    const { entry } = await answerOffline(device, step, task.id, correctAnswerOf(task), at());
    const first = await sync();
    const why = await explain(entry);
    const res = await sync();
    expect(res.reviews.find((r) => r.entryId === why.id)).toMatchObject({ status: 'checked', grade: { score: 8 } });
    // The rubric is the explanation one (3 criteria) and the right answer is named.
    expect(client.calls[0]![0]!.content).toContain('Верный ответ');
    expect(res.profile.skills).toEqual(first.profile.skills);
    // A second «почему?» to the same answer is refused.
    await explain(entry, 'Ещё раз объясняю.');
    await sync();
    expect(rejected).toEqual(['explanation without a right answer']);
  });

  it('refuses a «почему?» to a wrong answer or to an answer that does not exist', async () => {
    const { device, at, sync, explain, rejected } = await setup();
    const step = resolveFixedPack(fixedPacks.find((d) => d.id === stepAttemptPackId(route, route.chapters[0]!.steps[0]!, 1))!, all, STUDENT);
    const task = step.tasks.find(isClosedTask)! as ClosedTask;
    const { entry } = await answerOffline(device, step, task.id, wrongOf(task), at());
    await explain(entry);
    await explain({ ...entry, id: '00000000-0000-4000-8000-0000000000ab' });
    await sync();
    expect(rejected).toEqual(['explanation without a right answer', 'explanation without a right answer']);
  });
});

describe('the AI queue: open answers before «почему?» (M2)', () => {
  it('spends the per-sync limit on open answers first, even when explanations are older', async () => {
    const client = new MockAiClient();
    // Two AI grades per sync: the two zhumbaks take them, the three older explanations wait.
    const { device, at, sync, explain } = await setup(client, 2);
    const step = resolveFixedPack(fixedPacks.find((d) => d.id === stepAttemptPackId(route, route.chapters[0]!.steps[0]!, 1))!, all, STUDENT);
    for (const task of step.tasks.filter(isClosedTask) as ClosedTask[]) {
      const { entry } = await answerOffline(device, step, task.id, correctAnswerOf(task), at());
      await explain(entry);
    }
    const library = resolveFixedPack(fixedPacks.find((d) => d.id === 'zhumbaktar-ru-v2')!, all, STUDENT);
    const open = library.tasks.filter((t) => !isClosedTask(t)).slice(0, 2);
    expect(open).toHaveLength(2);
    for (const task of open) {
      const answer = task.format === 'investigation' ? { type: 'verdict' as const, suspectId: task.culprit, text: 'Он был в классе.' } : { type: 'free_text' as const, text: 'Мой ответ на жумбак.' };
      await answerOffline(device, library, task.id, answer, at());
    }
    await sync();
    expect(client.calls.length).toBeGreaterThan(0);
    // The explanation rubric names the right answer; none of the graded items this sync is an explanation.
    expect(client.calls.some((c) => c[0]!.content.includes('Верный ответ'))).toBe(false);
  });
});

describe('mastery learning on the server', () => {
  it('accepts the answers of a second attempt of a step in its own pack', async () => {
    const { device, at, sync, rejected } = await setup();
    const s1 = route.chapters[0]!.steps[0]!;
    const first = resolveFixedPack(fixedPacks.find((d) => d.id === stepAttemptPackId(route, s1, 1))!, all, STUDENT);
    for (const t of first.tasks) await answerOffline(device, first, t.id, isClosedTask(t) ? wrongOf(t) : { type: 'free_text', text: 'Ответ.' }, at());
    const state = routeProgress(route, await device.readLog(), isOpen, maxOfPool(all), all)[0]!;
    expect(state).toMatchObject({ status: 'current', attempt: 2 });
    // The retry brings fresh tasks of the same topics (M5): the server builds the same pack from the same content.
    const second = stepAttemptPack(state.packId, routes, all, STUDENT)! as Pack;
    expect(second.tasks.map((t) => t.id)).toEqual(state.taskIds);
    expect(second.tasks.filter(isClosedTask).some((t) => !first.tasks.some((f) => f.id === t.id))).toBe(true);
    for (const t of second.tasks.filter(isClosedTask)) await answerOffline(device, second, t.id, correctAnswerOf(t), at());
    await sync();
    expect(rejected).toEqual([]);
    expect(routeProgress(route, await device.readLog(), isOpen, maxOfPool(all), all)[0]!.status).toBe('done');
  });
});
