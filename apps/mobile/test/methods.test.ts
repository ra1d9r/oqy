import { describe, expect, it } from 'vitest';
import { correctAnswerOf, isClosedTask, shouldAskWhy, type ClosedTask } from '@orleu/core';
import { createApp } from '../../../server/src/app';
import { MockAiClient } from '../../../server/src/ai/client';
import { loadContent } from '../../../server/src/content';
import { MemoryStorage } from '../../../server/src/storage';
import { reply } from '../../../server/test/grade-reply';
import { syncNow } from '../src/api/sync';
import { SKILLS } from '../src/content/bundled';
import { routeView, stepSource } from '../src/logic/routes';
import { explainAnswer, registerStudent, remainingTasks, submitAnswer } from '../src/logic/session';
import { studentBkt } from '../src/logic/stats';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';
import { anyAnswer } from './answers';

const content = loadContent();
const T0 = new Date('2026-11-25T06:00:00.000Z');

function wrongOf(task: ClosedTask) {
  const right = correctAnswerOf(task);
  if (right.type === 'choice' && 'options' in task) return { type: 'choice' as const, optionId: task.options.find((o) => o.id !== right.optionId)!.id };
  if (right.type === 'error_ref' && 'options' in task) return { type: 'error_ref' as const, location: task.options.find((o) => o.id !== right.location)!.id };
  if (right.type === 'number') return { type: 'number' as const, value: right.value + 1000 };
  return { type: 'error_set' as const, locations: [] };
}

async function student() {
  const store = new AppStore(new MemoryKeyValueStore());
  const user = await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, T0);
  const diagnostic = (await store.loadPack())!;
  for (const task of remainingTasks(diagnostic, await store.readLog())) await submitAnswer(store, diagnostic, task, anyAnswer(task), T0);
  return { store, user };
}

describe('learning methods on the device', () => {
  it('a «почему?» goes with the sync, the AI grades it, and BKT counts the answer as known', async () => {
    const ai = new MockAiClient(Array.from({ length: 8 }, () => JSON.stringify(reply(['met', 'met', 'met']))));
    const app = createApp({ storage: new MemoryStorage(), pool: content.tasks, skills: content.skills, fixedPacks: content.fixedPacks, routes: content.routes, now: () => new Date('2026-11-25T08:00:00.000Z'), ai: { client: ai, choosePack: false, planDay: false } });
    const opts = { baseUrl: 'http://test', fetch: ((url: string, init?: RequestInit) => app.request(String(url).replace('http://test', ''), init)) as typeof fetch };
    const { store, user } = await student();
    const step = stepSource(user.studentId, 'reading', 'ru', routeView('reading', 'ru', await store.readLog()).current!.step.id, await store.readLog())!;
    const task = step.queue.find(isClosedTask)! as ClosedTask;
    const { outcome } = await submitAnswer(store, step.pack, task, correctAnswerOf(task), new Date('2026-11-25T07:00:00.000Z'));
    expect(typeof shouldAskWhy(outcome.entry.id, task, true)).toBe('boolean');
    const before = studentBkt(await store.readLog(), await store.loadReviews(), null).find((b) => b.skillId === task.skillIds[0])!;

    const why = await explainAnswer(store, outcome.entry, 'Потому что в тексте прямо сказано именно это.');
    expect((await syncNow(store, opts)).status).toBe('ok');
    const reviews = await store.loadReviews();
    expect(reviews.find((r) => r.entryId === why.id)).toMatchObject({ status: 'checked', grade: { score: 10 } });
    const after = studentBkt(await store.readLog(), reviews, null).find((b) => b.skillId === task.skillIds[0])!;
    expect(after.pKnown).toBeGreaterThan(before.pKnown);
    expect(after.observations).toBe(before.observations);
  });

  it('a step finished below 80 % opens a second attempt that the route then counts', async () => {
    const { store, user } = await student();
    const id = routeView('reading', 'ru', await store.readLog()).current!.step.id;
    const first = stepSource(user.studentId, 'reading', 'ru', id, await store.readLog())!;
    for (const t of first.queue) await submitAnswer(store, first.pack, t, isClosedTask(t) ? wrongOf(t) : { type: 'free_text', text: 'Ответ.' }, T0);
    const view = routeView('reading', 'ru', await store.readLog());
    expect(view.current).toMatchObject({ step: { id }, attempt: 2, answered: 0, lastPct: 0 });
    const second = stepSource(user.studentId, 'reading', 'ru', id, await store.readLog())!;
    expect(second.pack.id).toBe(`${first.pack.id}.t2`);
    expect(second.logged).toBe(true);
    for (const t of second.queue) await submitAnswer(store, second.pack, t, isClosedTask(t) ? correctAnswerOf(t) : { type: 'free_text', text: 'Ответ.' }, T0);
    expect(routeView('reading', 'ru', await store.readLog()).states.find((s) => s.step.id === id)!.status).toBe('done');
  });
});
