import { describe, expect, it } from 'vitest';
import {
  MemoryLocalStore,
  PLAN_SIZE,
  SyncResponse,
  answerOffline,
  buildSyncRequest,
  correctAnswerOf,
  isClosedTask,
  resolveFixedPack,
  reviewPack,
  reviewTasks,
  type Answer,
  type Pack,
  type SyncRequest,
  type Task,
} from '@orleu/core';
import { MockAiClient, type ChatMessage } from '../src/ai/client';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';
import type { SyncAiDeps } from '../src/sync';

const { tasks: all, skills, fixedPacks, routes } = loadContent();
const NOW = new Date('2026-11-25T08:00:00.000Z'); // 13:00 in Astana
const DAY = Math.floor(Date.UTC(2026, 10, 25) / 86_400_000);
const STUDENT = 'stu-plan';

/** A wrong answer of the right type (or the first option). */
function wrong(task: Task): Answer {
  if (task.format === 'numeric') return { type: 'number', value: task.answer + 1 + task.tolerance * 2 };
  if (task.format === 'error_hunt') return { type: 'error_set', locations: [] };
  if (task.format === 'find_error' || task.format === 'math_find_error') return { type: 'error_ref', location: task.options.find((o) => o.id !== task.errorLocation)!.id };
  if ('answerKey' in task) return { type: 'choice', optionId: task.options.find((o) => o.id !== task.answerKey)!.id };
  throw new Error(`no wrong answer for ${task.format}`);
}

type Candidate = { id: string; kind: string; subject: string };
/** An AI reply built from the candidates the prompt offered. */
const planReply = (pick: (c: Candidate[]) => string[], rationale = 'Сегодня повторим слабые темы и сделаем шаг по маршруту.') => (messages: readonly ChatMessage[]) =>
  JSON.stringify({ itemIds: pick((JSON.parse(messages[1]!.content) as { candidates: Candidate[] }).candidates), rationale });
const isPlanPrompt = (call: readonly ChatMessage[]) => call[0]!.content.includes('план занятий на день');

function setup(ai?: Omit<SyncAiDeps, 'onPlanFailed'>) {
  const storage = new MemoryStorage();
  const planFailures: string[] = [];
  const app = createApp({
    storage,
    pool: all,
    skills,
    fixedPacks,
    routes,
    now: () => NOW,
    ...(ai ? { ai: { choosePack: false, ...ai, onPlanFailed: (r: string) => planFailures.push(r) } } : {}),
  });
  const device = new MemoryLocalStore();
  const diagnostic = resolveFixedPack(fixedPacks.find((p) => p.id === 'diagnostic-ru-v1')!, all, STUDENT);
  const library = resolveFixedPack(fixedPacks.find((p) => p.id === 'zhumbaktar-ru-v2')!, all, STUDENT);
  let minute = 0;
  const right = (t: Task): Answer =>
    isClosedTask(t) ? correctAnswerOf(t) : t.format === 'investigation' ? { type: 'verdict', suspectId: t.culprit, text: 'Он был в классе.' } : { type: 'free_text', text: 'Ответ.' };
  const answer = async (pack: Pack, task: Task, answerOf: (t: Task) => Answer = right) =>
    answerOffline(device, pack, task.id, answerOf(task), { now: new Date(NOW.getTime() - 3_600_000 + ++minute * 60_000) });
  const sync = async (extra: Partial<SyncRequest> = {}) => {
    const res = await app.request('/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(await buildSyncRequest(device, STUDENT)), lang: 'ru', tzOffsetMinutes: 300, ...extra }),
    });
    expect(res.status).toBe(200);
    return SyncResponse.parse(await res.json());
  };
  return { storage, device, diagnostic, library, answer, sync, planFailures };
}

describe('/sync returns the plan of the day', () => {
  it('without the AI: a code plan of four items for the student\'s local day', async () => {
    const { diagnostic, answer, sync } = await setup();
    for (const [i, task] of diagnostic.tasks.entries()) await answer(diagnostic, task, i % 2 ? wrong : correctAnswerOf as (t: Task) => Answer);
    const res = await sync();
    expect(res.plan).toMatchObject({ day: DAY, lang: 'ru', selectedBy: 'code' });
    expect(res.plan!.items).toHaveLength(PLAN_SIZE);
    expect(res.plan!.items.filter((i) => i.kind === 'zhumbak').length).toBeLessThanOrEqual(1);
    expect(new Set(res.plan!.items.map((i) => i.module))).toEqual(new Set(['reading', 'math']));
  });

  it('builds the plan for the student\'s daily goal and rebuilds it when the goal changes', async () => {
    const { diagnostic, answer, sync } = await setup();
    for (const [i, task] of diagnostic.tasks.entries()) await answer(diagnostic, task, i % 2 ? wrong : (correctAnswerOf as (t: Task) => Answer));
    const six = await sync({ planSize: 6 });
    expect(six.plan).toMatchObject({ size: 6 });
    expect(six.plan!.items).toHaveLength(6);
    const two = await sync({ planSize: 2 });
    expect(two.plan).toMatchObject({ size: 2 });
    expect(two.plan!.items).toHaveLength(2);
    const def = await sync({ planSize: undefined });
    expect(def.plan!.items).toHaveLength(PLAN_SIZE);
    // Minutes a day (12.10): 5 minutes and 45 minutes give 1 and 9 items, as many as there are candidates.
    const one = await sync({ planSize: 1 });
    expect(one.plan).toMatchObject({ size: 1 });
    expect(one.plan!.items).toHaveLength(1);
    const nine = await sync({ planSize: 9 });
    expect(nine.plan).toMatchObject({ size: 9 });
    expect(nine.plan!.items.length).toBeGreaterThan(6);
    expect(nine.plan!.items.length).toBeLessThanOrEqual(9);
    expect(nine.plan!.items.filter((i) => i.kind === 'zhumbak').length).toBeLessThanOrEqual(1);
  });

  it('counts the day by the device clock', async () => {
    const late = new Date('2026-11-25T20:00:00.000Z'); // 01:00 on the 26th in Astana
    const storage = new MemoryStorage();
    const app = createApp({ storage, pool: all, skills, fixedPacks, routes, now: () => late });
    const post = async (tz?: number) => {
      const res = await app.request('/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: `${STUDENT}-${tz}`, profileVersion: 0, log: [], lang: 'ru', ...(tz === undefined ? {} : { tzOffsetMinutes: tz }) }),
      });
      return SyncResponse.parse(await res.json()).plan!.day;
    };
    expect(await post(300)).toBe(DAY + 1);
    expect(await post(0)).toBe(DAY);
    expect(await post()).toBe(DAY + 1); // Kazakhstan time by default
  });

  it('the AI chooses among candidates once per set of new answers; resending changes nothing', async () => {
    const client = new MockAiClient([planReply((c) => [c.find((x) => x.kind === 'zhumbak')!.id, ...c.filter((x) => x.kind !== 'zhumbak').map((x) => x.id)])]);
    const { storage, diagnostic, answer, sync } = await setup({ client });
    for (const task of diagnostic.tasks) await answer(diagnostic, task);

    const first = await sync();
    expect(client.calls.filter(isPlanPrompt)).toHaveLength(1);
    expect(first.plan).toMatchObject({ day: DAY, selectedBy: 'ai', rationale: 'Сегодня повторим слабые темы и сделаем шаг по маршруту.' });
    expect(first.plan!.items[0]!.kind).toBe('zhumbak');
    expect(first.plan!.items).toHaveLength(PLAN_SIZE);
    // Every answer is marked analysed.
    expect((await storage.getLog(STUDENT)).every((p) => p.analyzedAt)).toBe(true);

    // Privacy: no student, entry or pack id in the prompt.
    const prompt = JSON.stringify(client.calls.find(isPlanPrompt));
    for (const secret of [STUDENT, diagnostic.id, ...(await storage.getLog(STUDENT)).map((p) => p.entry.id)]) expect(prompt).not.toContain(secret);

    const again = await sync();
    expect(client.calls.filter(isPlanPrompt)).toHaveLength(1);
    expect(again.plan).toEqual(first.plan);
  });

  it('new answers rebuild the plan, but items done today stay', async () => {
    // A closed zhumbak (riddle or error hunt): it is done the moment it is answered, no AI grade needed.
    const closedZhumbak = (c: Candidate[]) => c.find((x) => x.kind === 'zhumbak' && !x.id.includes('.inv.'))!.id;
    const zhumbakFirst = planReply((c) => [closedZhumbak(c), ...c.filter((x) => x.kind !== 'zhumbak').map((x) => x.id)]);
    const topicsOnly = planReply((c) => c.filter((x) => x.kind === 'topic' || x.kind === 'review').map((x) => x.id).reverse());
    const client = new MockAiClient([zhumbakFirst, topicsOnly]);
    const { diagnostic, library, answer, sync } = await setup({ client });
    for (const task of diagnostic.tasks) await answer(diagnostic, task);
    const first = await sync();
    const zh = first.plan!.items[0]!;

    await answer(library, library.tasks.find((t) => t.id === zh.taskId)!);
    const second = await sync();
    expect(client.calls.filter(isPlanPrompt)).toHaveLength(2);
    expect(second.plan!.items[0]).toEqual(zh);
    expect(second.plan!.items.slice(1).every((i) => i.kind === 'topic' || i.kind === 'review')).toBe(true);
    // The kept item is told to the AI as done, not offered again.
    const prompt = JSON.parse(client.calls.filter(isPlanPrompt)[1]![1]!.content) as { kept_today: unknown[]; candidates: Candidate[] };
    expect(prompt.kept_today).toEqual([{ kind: 'zhumbak', subject: zh.module }]);
    expect(prompt.candidates.some((c) => c.id === zh.id)).toBe(false);
  });

  it('a review started in one sync stays in the plan until it is done (a sync after every answer)', async () => {
    const { device, diagnostic, sync } = await setup();
    // The level check two days ago, all wrong: every topic is due today.
    for (const [i, task] of diagnostic.tasks.entries()) {
      await answerOffline(device, diagnostic, task.id, wrong(task), { now: new Date(NOW.getTime() - 2 * 86_400_000 + i * 60_000) });
    }
    const first = await sync();
    const review = first.plan!.items.find((i) => i.kind === 'review')!;
    expect(review).toBeDefined();
    const pack = reviewPack(all, STUDENT, 'ru', review.skillId!, DAY)!;
    const queue = reviewTasks(pack, await device.readLog());
    expect(queue.length).toBeGreaterThan(1);
    for (const [i, task] of queue.entries()) {
      await answerOffline(device, pack, task.id, correctAnswerOf(task as never), { now: new Date(NOW.getTime() + (i + 1) * 60_000) });
      const res = await sync();
      expect(res.plan!.items.map((x) => x.id), `after answer ${i + 1}`).toContain(review.id);
      expect(res.plan!.items.filter((x) => x.skillId === review.skillId)).toHaveLength(1);
    }
  });

  it('a bad AI reply gives the code plan and the answers are analysed again next time', async () => {
    const client = new MockAiClient(['не JSON', planReply((c) => ['made-up', ...c.map((x) => x.id)], 'Реши 4 задания на 80%')]);
    const { storage, diagnostic, answer, sync, planFailures } = await setup({ client });
    for (const task of diagnostic.tasks) await answer(diagnostic, task);
    const first = await sync();
    expect(first.plan).toMatchObject({ selectedBy: 'code' });
    expect(planFailures).toEqual(['invalid_json']);
    expect((await storage.getLog(STUDENT)).some((p) => p.analyzedAt)).toBe(false);

    const second = await sync();
    expect(second.plan!.selectedBy).toBe('ai');
    // Foreign ids are dropped; a note with numbers is not shown.
    expect(second.plan!.items.some((i) => i.id === 'made-up')).toBe(false);
    expect(second.plan!.rationale).toBeUndefined();
    expect((await storage.getLog(STUDENT)).every((p) => p.analyzedAt)).toBe(true);
  });

  it('an open answer waiting for its grade is not new data yet', async () => {
    const { storage, diagnostic, library, answer, sync } = await setup();
    await answer(diagnostic, diagnostic.tasks[0]!);
    const first = await sync();
    const open = all.find((t) => t.format === 'investigation' && t.lang === 'ru' && library.tasks.some((l) => l.id === t.id))!;
    await answer(library, open, (t) => (t.format === 'investigation' ? { type: 'verdict', suspectId: t.culprit, text: 'Он был в классе.' } : wrong(t)));
    const second = await sync();
    expect(second.plan).toEqual(first.plan);
    const pending = (await storage.getLog(STUDENT)).find((p) => p.entry.taskId === open.id)!;
    expect(pending.review?.status).toBe('pending');
    expect(pending.analyzedAt).toBeUndefined();
  });
});
