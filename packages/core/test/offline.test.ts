import { describe, expect, it } from 'vitest';
import { MemoryLocalStore, answerOffline, buildSyncRequest, type Pack } from '../src';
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
});
