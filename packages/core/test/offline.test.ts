import { describe, expect, it } from 'vitest';
import { MemoryLocalStore, answerOffline, buildSyncRequest, createProfile, nextTaskInPack, remainingInPack, type Pack, type Task } from '../src';
import { validTasks } from './fixtures';

const pack: Pack = {
  id: 'pack-1',
  studentId: 'stu-1',
  createdAt: '2026-11-25T10:00:00.000Z',
  profileVersion: 0,
  tasks: [validTasks.mcq_text, validTasks.find_error, validTasks.zhumbak],
};

describe('answerOffline', () => {
  it('checks closed tasks locally and keeps a running score', async () => {
    const store = new MemoryLocalStore();
    const r1 = await answerOffline(store, pack, 't-mcq', { type: 'choice', optionId: 'a' });
    expect(r1.result).toEqual({ correct: true, score: 1, maxScore: 1 });
    expect(r1.entry.status).toBe('checked');
    expect(r1.entry.localScore).toBe(1);
    expect(r1.entry.mode).toBe('offline');

    const r2 = await answerOffline(store, pack, 't-fe', { type: 'error_ref', location: 's1' });
    expect(r2.result?.correct).toBe(false);
    expect(r2.packScore).toEqual({ score: 1, maxScore: 2 });
  });

  it('logs open tasks as pending without a score', async () => {
    const store = new MemoryLocalStore();
    const r = await answerOffline(store, pack, 't-zh', { type: 'free_text', text: 'Это Арман.' });
    expect(r.result).toBeNull();
    expect(r.entry).toMatchObject({ status: 'pending', localScore: null });
    expect(r.packScore).toEqual({ score: 0, maxScore: 0 });
  });

  it('only appends: one entry per answer, UUID ids', async () => {
    const store = new MemoryLocalStore();
    await answerOffline(store, pack, 't-mcq', { type: 'choice', optionId: 'b' });
    await answerOffline(store, pack, 't-zh', { type: 'free_text', text: 'ответ' });
    const log = await store.readLog();
    expect(log.map((e) => e.taskId)).toEqual(['t-mcq', 't-zh']);
    expect(log[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rejects unknown tasks, wrong answer types and repeated answers', async () => {
    const store = new MemoryLocalStore();
    await expect(answerOffline(store, pack, 'nope', { type: 'choice', optionId: 'a' })).rejects.toThrow();
    await expect(answerOffline(store, pack, 't-mcq', { type: 'free_text', text: 'a' })).rejects.toThrow();
    await answerOffline(store, pack, 't-mcq', { type: 'choice', optionId: 'a' });
    await expect(answerOffline(store, pack, 't-mcq', { type: 'choice', optionId: 'b' })).rejects.toThrow();
    expect(await store.readLog()).toHaveLength(1);
  });

  it('builds a sync request from the whole log', async () => {
    const store = new MemoryLocalStore();
    await answerOffline(store, pack, 't-mcq', { type: 'choice', optionId: 'a' });
    const req = await buildSyncRequest(store, 'stu-1');
    expect(req).toMatchObject({ studentId: 'stu-1', profileVersion: 0 });
    expect(req.log).toHaveLength(1);
  });

  it('reports the pack on the device so the server can keep its unanswered tasks', async () => {
    const store = new MemoryLocalStore();
    expect((await buildSyncRequest(store, 'stu-1')).currentPackId).toBeUndefined();
    await store.savePack(pack);
    expect((await buildSyncRequest(store, 'stu-1')).currentPackId).toBe('pack-1');
  });
});

describe('device engine: the pack is a pool', () => {
  const NOW = new Date('2026-11-25T10:00:00.000Z');
  const mk = (id: string, skill: string, difficulty: number): Task => ({ ...validTasks.mcq_text, id, skillIds: [skill], difficulty });
  const pool: Pack = {
    ...pack,
    tasks: [mk('a-easy', 'A', 0.2), mk('a-hard', 'A', 0.9), mk('b-mid', 'B', 0.3), mk('b-hard', 'B', 0.8)],
  };
  const base = createProfile('stu-1', ['A', 'B'], NOW);
  const weakB = { ...base, skills: base.skills.map((s) => (s.skillId === 'B' ? { ...s, mastery: 0.35 } : { ...s, mastery: 0.9 })) };

  it('picks the weakest skill first with a fitting difficulty, not the pack order', () => {
    expect(nextTaskInPack(weakB, pool, [], undefined, { now: NOW })!.id).toBe('b-mid');
  });

  it('skips tasks done in this session and answered ones; falls back to pack order without a profile', async () => {
    expect(nextTaskInPack(weakB, pool, [], undefined, { now: NOW, skip: new Set(['b-mid']) })!.id).toBe('b-hard');
    const store = new MemoryLocalStore();
    await answerOffline(store, pool, 'b-mid', { type: 'choice', optionId: 'a' });
    expect(nextTaskInPack(weakB, pool, await store.readLog(), undefined, { now: NOW })!.id).toBe('b-hard');
    expect(nextTaskInPack(null, pool, [])!.id).toBe('a-easy');
    expect(nextTaskInPack(weakB, { ...pool, tasks: [] }, [])).toBeUndefined();
  });

  it('treats a task answered in another pack as done only while that answer is not synced', async () => {
    const store = new MemoryLocalStore();
    const old: Pack = { ...pool, id: 'pack-old' };
    const { entry } = await answerOffline(store, old, 'a-easy', { type: 'choice', optionId: 'a' });
    const log = await store.readLog();
    // A new pack carried a-easy because the server had not seen the answer yet.
    const fresh: Pack = { ...pool, id: 'pack-new' };
    expect(remainingInPack(fresh, log, new Set()).map((t) => t.id)).not.toContain('a-easy');
    // Once synced, a re-issued task is answerable again.
    expect(remainingInPack(fresh, log, new Set([entry.id])).map((t) => t.id)).toContain('a-easy');
    // Without the synced set only this pack's answers count (old behaviour).
    expect(remainingInPack(fresh, log).map((t) => t.id)).toContain('a-easy');
  });
});
