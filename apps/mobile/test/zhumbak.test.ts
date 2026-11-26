import { describe, expect, it } from 'vitest';
import { isLibrary, remainingInPack, type Review, type Task } from '@orleu/core';
import { createApp } from '../../../server/src/app';
import { loadContent } from '../../../server/src/content';
import { MemoryStorage } from '../../../server/src/storage';
import { syncNow } from '../src/api/sync';
import { SKILLS, ZHUMBAKTAR, zhumbakPack } from '../src/content/bundled';
import { answerFor, packProgress, registerStudent, remainingTasks, submitAnswer } from '../src/logic/session';
import { byStatus, zhumbakCases } from '../src/logic/zhumbak';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';

const content = loadContent();
const T0 = new Date('2026-11-25T08:00:00.000Z');

async function student() {
  const store = new AppStore(new MemoryKeyValueStore());
  const user = await registerStudent(store, { name: 'Мадина', grade: 9, lang: 'ru' }, SKILLS, T0);
  return { store, user, library: zhumbakPack(user.studentId, 'ru') };
}
const text = (task: Task) => answerFor(task, { kind: 'text', text: 'Слова Армана не сходятся с фактами.' })!;
const checked = (entryId: string, taskId: string, score: number): Review => ({
  entryId,
  taskId,
  status: 'checked',
  grade: { score, errorType: 'none', feedback: 'Верно.' },
});

describe('the zhumbak library on the device', () => {
  it('is the same as the one the server knows', () => {
    const server = content.fixedPacks.find((p) => isLibrary(p) && p.lang === 'ru')!;
    expect(ZHUMBAKTAR.ru).toEqual(server);
    const byId = new Map(content.tasks.map((t) => [t.id, t]));
    for (const t of zhumbakPack('s', 'ru').tasks) expect(t).toEqual(byId.get(t.id));
  });

  it('goes new -> waiting for the AI -> graded, with the answer and the review', async () => {
    const { store, library } = await student();
    const task = library.tasks[2]!;
    const of = async () => zhumbakCases(library.tasks, await store.readLog(), await store.loadReviews()).find((c) => c.task.id === task.id)!;
    expect(await of()).toMatchObject({ status: 'new', number: 3, answer: null, review: null });

    const { outcome } = await submitAnswer(store, library, task, text(task), T0);
    expect(await of()).toMatchObject({ status: 'pending', answer: 'Слова Армана не сходятся с фактами.', review: null });

    await store.saveReviews([checked(outcome.entry.id, task.id, 8)]);
    expect(await of()).toMatchObject({ status: 'graded', review: { score: 8 } });
  });

  it('shows a case solved in a lesson as solved and does not let it be answered again', async () => {
    const { store, library } = await student();
    const task = library.tasks[0]!;
    const lesson = { ...library, id: 'issued-pack', tasks: [task] };
    const { outcome } = await submitAnswer(store, lesson, task, text(task), T0);
    await store.saveReviews([checked(outcome.entry.id, task.id, 9)]);
    const view = zhumbakCases(library.tasks, await store.readLog(), await store.loadReviews())[0]!;
    expect(view).toMatchObject({ status: 'graded', review: { score: 9 } });
    await expect(submitAnswer(store, library, task, text(task), T0)).rejects.toThrow(/already answered/);
    expect(await store.readLog()).toHaveLength(1);
  });

  it('takes a case solved in the library out of the lesson, before and after the sync', async () => {
    const { store, library } = await student();
    const task = library.tasks[0]!;
    const lesson = { ...library, id: 'issued-pack', tasks: [content.tasks[0]!, task] };
    const { outcome } = await submitAnswer(store, library, task, text(task), T0);
    const log = await store.readLog();
    for (const synced of [new Set<string>(), new Set([outcome.entry.id]), undefined]) {
      expect(remainingInPack(lesson, log, synced).map((t) => t.id)).toEqual([content.tasks[0]!.id]);
      expect(packProgress(lesson, log, synced)).toEqual({ answered: 1, total: 2 });
    }
    await expect(submitAnswer(store, lesson, task, text(task), T0)).rejects.toThrow(/already answered/);
  });

  it('puts new cases first, then waiting ones, then solved ones', async () => {
    const { store, library } = await student();
    const [a, b] = library.tasks;
    const first = await submitAnswer(store, library, a!, text(a!), T0);
    await submitAnswer(store, library, b!, text(b!), T0);
    await store.saveReviews([checked(first.outcome.entry.id, a!.id, 5)]);
    const sorted = zhumbakCases(library.tasks, await store.readLog(), await store.loadReviews()).sort(byStatus);
    expect(sorted.map((c) => c.number)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 2, 1]);
  });

  it('syncs a library answer and leaves the lesson pack in place', async () => {
    const { store, user, library } = await student();
    const app = createApp({ storage: new MemoryStorage(), pool: content.tasks, skills: content.skills, fixedPacks: content.fixedPacks });
    const opts = { baseUrl: 'http://test', fetch: (async (u: string, i?: RequestInit) => app.request(String(u).replace('http://test', ''), i)) as typeof fetch };
    await store.saveUser({ ...user, diagnostic: 'skipped' });
    const lesson = (await store.loadPack())!;
    const task = library.tasks[0]!;
    const { outcome } = await submitAnswer(store, library, task, text(task));
    expect((await store.loadPack())!.id).toBe(lesson.id);

    const out = await syncNow(store, opts);
    expect(out.status === 'ok' && out.reviews).toEqual([{ entryId: outcome.entry.id, taskId: task.id, status: 'pending', grade: null }]);
    // The skipped diagnostic is still the lesson, under an issued id.
    const next = (await store.loadPack())!;
    expect(remainingTasks(next, await store.readLog(), await store.loadSyncedIds()).map((t) => t.id)).toEqual(lesson.tasks.map((t) => t.id));
  });
});
