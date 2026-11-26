import { describe, expect, it } from 'vitest';
import {
  MemoryLocalStore,
  SyncResponse,
  answerOffline,
  buildPack,
  buildSyncRequest,
  createProfile,
  isClosedTask,
  type Answer,
  type Pack,
  type Task,
} from '@orleu/core';
import { MockAiClient, type ChatMessage } from '../src/ai/client';
import { safeRationale } from '../src/ai/choose';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';
import type { SyncAiDeps } from '../src/sync';
import { replyWithScore } from './grade-reply';

const { tasks: all, skills } = loadContent();
const tasks = all.filter((t) => t.lang === 'ru');
const T0 = new Date('2026-11-25T08:00:00.000Z');
const SYNC_AT = new Date('2026-11-25T14:00:00.000Z');
const STUDENT = 'stu-choice';
const NAME = 'Айгерим Сапарова';

interface ChoiceData {
  free_slots: number;
  candidates: { id: string; format: string }[];
  kept_tasks: { id: string }[];
  recent_answers: { task_id: string; format: string | null; result_pct: number | null }[];
}
const choiceData = (messages: readonly ChatMessage[]) => JSON.parse(messages[1]!.content) as ChoiceData;
const isChoice = (messages: readonly ChatMessage[]) => messages[0]!.content.includes('candidates');

const grade = replyWithScore;

function correct(task: Task): Answer {
  if (task.format === 'mcq_text' || task.format === 'who_said_what') return { type: 'choice', optionId: task.answerKey };
  if (task.format === 'find_error' || task.format === 'math_find_error') return { type: 'error_ref', location: task.errorLocation };
  return { type: 'free_text', text: 'Слова Армана расходятся с фактами: в среду физкультуры не было.' };
}

async function setup(ai: Omit<SyncAiDeps, 'onChoiceFailed'>) {
  const storage = new MemoryStorage();
  const failures: string[] = [];
  const app = createApp({
    storage,
    pool: all,
    skills,
    now: () => SYNC_AT,
    ai: { ...ai, onChoiceFailed: (reason) => failures.push(reason) },
  });
  const profile = createProfile(STUDENT, skills.map((s) => s.id), T0);
  const pack: Pack = buildPack(profile, tasks, 5, { now: T0, id: 'pack-1' });
  await storage.saveProfile(profile);
  await storage.savePack(pack);
  const device = new MemoryLocalStore();
  await device.saveProfile(profile);
  await device.savePack(pack);

  const answer = (task: Task, minute: number) =>
    answerOffline(device, pack, task.id, correct(task), { now: new Date(T0.getTime() + minute * 60_000) });
  const sync = async () => {
    const res = await app.request('/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(await buildSyncRequest(device, STUDENT)),
    });
    expect(res.status).toBe(200);
    return SyncResponse.parse(await res.json());
  };
  return { storage, pack, answer, sync, failures };
}

/** Plays the AI: grades open answers, and for the pack choice runs `pick` on what code offered. */
function scriptedAi(pick: (d: ChoiceData) => { taskIds: string[]; rationale: string } | string) {
  const calls: ChatMessage[][] = [];
  const reply = (messages: readonly ChatMessage[]) => {
    calls.push([...messages]);
    if (!isChoice(messages)) return grade(8);
    const out = pick(choiceData(messages));
    return typeof out === 'string' ? out : JSON.stringify(out);
  };
  return { client: new MockAiClient(Array.from({ length: 20 }, () => reply)), calls };
}

describe('/sync: the AI chooses the next tasks from the base', () => {
  it('applies a valid choice after the kept tasks, in the AI order, with the note for the student', async () => {
    let offered: ChoiceData | null = null;
    const ai = scriptedAi((d) => {
      offered = d;
      const closed = d.candidates.filter((c) => c.format !== 'zhumbak').map((c) => c.id);
      return { taskIds: closed.slice(0, d.free_slots).reverse(), rationale: 'Сегодня потренируем поиск деталей в тексте.' };
    });
    const { pack, answer, sync, failures } = await setup({ client: ai.client });
    for (const [i, t] of pack.tasks.slice(0, 3).entries()) await answer(t, i + 1);

    const res = await sync();
    expect(failures).toEqual([]);
    expect(res.pack.selectedBy).toBe('ai');
    expect(res.pack.rationale).toBe('Сегодня потренируем поиск деталей в тексте.');
    const kept = pack.tasks.slice(3).map((t) => t.id);
    const ids = res.pack.tasks.map((t) => t.id);
    expect(ids.slice(0, kept.length)).toEqual(kept);
    expect(offered!.kept_tasks.map((k) => k.id)).toEqual(kept);
    // Every new task was offered by code; answered and kept ones were not offered.
    const offeredIds = new Set(offered!.candidates.map((c) => c.id));
    for (const id of ids.slice(kept.length)) expect(offeredIds.has(id), id).toBe(true);
    for (const t of pack.tasks) expect(offeredIds.has(t.id), t.id).toBe(false);
    expect(res.pack.tasks.filter((t) => !isClosedTask(t)).length).toBeLessThanOrEqual(1);
  });

  it('sends no personal data and shows the AI the latest answers, zhumbak grades included', async () => {
    let seen: ChoiceData | null = null;
    const ai = scriptedAi((d) => {
      seen = d;
      return { taskIds: [], rationale: 'x' };
    });
    const { pack, answer, sync } = await setup({ client: ai.client });
    const zhumbak = pack.tasks.find((t) => t.format === 'zhumbak')!;
    const entries = [];
    for (const [i, t] of pack.tasks.entries()) entries.push((await answer(t, i + 1)).entry);
    await sync();

    const prompt = JSON.stringify(ai.calls.filter(isChoice));
    for (const secret of [STUDENT, NAME, 'pack-1', ...entries.map((e) => e.id)]) expect(prompt).not.toContain(secret);
    // Graded in this very sync (8/10) and already visible to the choice.
    expect(seen!.recent_answers.find((r) => r.task_id === zhumbak.id)).toMatchObject({ format: 'zhumbak', result_pct: 80 });
    expect(seen!.recent_answers).toHaveLength(pack.tasks.length);
  });

  it('uses the code pack when the AI reply is not JSON, has foreign ids, or times out', async () => {
    for (const [pick, reason, extra] of [
      [() => 'не json', 'invalid_json', {}],
      [() => ({ taskIds: ['ru.read.nope', 'ru.read.comp.002'], rationale: 'Ок.' }), 'no valid ids', {}],
      [() => '{"taskIds": "a"}', 'invalid_schema', {}],
    ] as const) {
      const ai = scriptedAi(pick as never);
      const { pack, answer, sync, failures } = await setup({ client: ai.client, ...extra });
      await answer(pack.tasks[0]!, 1);
      const res = await sync();
      expect(res.pack.selectedBy, reason).toBe('code');
      expect(res.pack.rationale).toBeUndefined();
      expect(failures).toEqual([reason]);
    }

    const never = new MockAiClient([() => new Promise<string>(() => undefined)]);
    const { pack, answer, sync, failures } = await setup({ client: never, choiceTimeoutMs: 30 });
    await answer(pack.tasks[0]!, 1);
    const res = await sync();
    expect(res.pack.selectedBy).toBe('code');
    expect(failures).toEqual(['timeout']);
  });

  it('keeps the choice but drops a note that shows levels or numbers', async () => {
    const ai = scriptedAi((d) => ({
      taskIds: d.candidates.filter((c) => c.format !== 'zhumbak').slice(0, 1).map((c) => c.id),
      rationale: 'Твой уровень 45%, поэтому задания сложности 0.4.',
    }));
    const { pack, answer, sync } = await setup({ client: ai.client });
    await answer(pack.tasks[0]!, 1);
    const res = await sync();
    expect(res.pack.selectedBy).toBe('ai');
    expect(res.pack.rationale).toBeUndefined();
  });

  it('can be switched off: code chooses, the AI is not asked', async () => {
    const ai = scriptedAi(() => ({ taskIds: [], rationale: 'x' }));
    const { pack, answer, sync } = await setup({ client: ai.client, choosePack: false });
    await answer(pack.tasks[0]!, 1);
    const res = await sync();
    expect(res.pack.selectedBy).toBe('code');
    expect(ai.calls.filter(isChoice)).toHaveLength(0);
  });
});

describe('safeRationale', () => {
  it('passes plain notes and drops levels, numbers and percents in ru and kk', () => {
    expect(safeRationale('  Потренируем   поиск деталей. ')).toBe('Потренируем поиск деталей.');
    for (const bad of ['Уровень растёт', 'Сложность выше', '3 задания', '50%', 'Деңгейің өсті', 'Күрделірек тапсырма']) {
      expect(safeRationale(bad), bad).toBeUndefined();
    }
  });
});
