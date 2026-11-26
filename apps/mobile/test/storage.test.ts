import { describe, expect, it } from 'vitest';
import { createProfile, type AnswerLogEntry } from '@orleu/core';
import { AppStore, type StudentUser } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';
import { diagnosticPack } from '../src/content/bundled';

const user: StudentUser = {
  studentId: '6a1f4c2e-3b5d-4e7f-9a1b-2c3d4e5f6a7b',
  name: 'Аружан',
  grade: 8,
  lang: 'kk',
  createdAt: '2026-11-25T08:00:00.000Z',
  diagnostic: 'pending',
};

const entry = (id: string, taskId = 'ru.read.loc.001'): AnswerLogEntry => ({
  id,
  taskId,
  packId: 'diagnostic-ru-v1',
  answer: { type: 'choice', optionId: 'b' },
  answeredAt: '2026-11-25T08:05:00.000Z',
  mode: 'offline',
  localScore: 1,
  status: 'checked',
});
const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

describe('AppStore', () => {
  it('starts empty', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    expect(await store.loadUser()).toBeNull();
    expect(await store.loadProfile()).toBeNull();
    expect(await store.loadPack()).toBeNull();
    expect(await store.readLog()).toEqual([]);
    expect(await store.loadSyncedIds()).toEqual(new Set());
    expect(await store.loadReviews()).toEqual([]);
  });

  it('round-trips user, profile and pack, and survives a restart', async () => {
    const kv = new MemoryKeyValueStore();
    const store = new AppStore(kv);
    const profile = createProfile(user.studentId, ['read.locate'], new Date(user.createdAt));
    const pack = diagnosticPack(user.studentId, 'ru');
    await store.saveUser(user);
    await store.saveProfile(profile);
    await store.savePack(pack);

    const reopened = new AppStore(kv);
    expect(await reopened.loadUser()).toEqual(user);
    expect(await reopened.loadProfile()).toEqual(profile);
    expect(await reopened.loadPack()).toEqual(pack);
  });

  it('keeps studentId immutable', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    await store.saveUser(user);
    await store.saveUser({ ...user, diagnostic: 'done' });
    expect((await store.loadUser())?.diagnostic).toBe('done');
    await expect(store.saveUser({ ...user, studentId: ID1 })).rejects.toThrow('immutable');
  });

  it('keeps a guest without a name and a chosen avatar, rejects a bad colour', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    await store.saveUser({ ...user, name: null });
    expect((await store.loadUser())?.name).toBeNull();
    await store.saveUser({ ...user, name: 'Аружан', avatar: { color: '#2f6fd0', pattern: 2 } });
    expect((await store.loadUser())?.avatar).toEqual({ color: '#2f6fd0', pattern: 2 });
    await expect(store.saveUser({ ...user, avatar: { color: 'red', pattern: 0 } })).rejects.toThrow();
    await expect(store.saveUser({ ...user, avatar: { color: '#2f6fd0', pattern: 9 } })).rejects.toThrow();
  });

  it('appends to the log in order, even when appends race', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    await Promise.all([store.appendLog(entry(ID1)), store.appendLog(entry(ID2, 'ru.read.comp.001'))]);
    expect((await store.readLog()).map((e) => e.id)).toEqual([ID1, ID2]);
    await expect(store.appendLog(entry(ID1))).rejects.toThrow();
    expect(await store.readLog()).toHaveLength(2);
  });

  it('rejects invalid entries and tolerates corrupted storage', async () => {
    const kv = new MemoryKeyValueStore();
    const store = new AppStore(kv);
    await expect(store.appendLog({ ...entry(ID1), id: 'not-a-uuid' })).rejects.toThrow();

    kv.data.set('orleu:log', JSON.stringify([entry(ID1), { broken: true }]));
    kv.data.set('orleu:profile', '{not json');
    expect((await store.readLog()).map((e) => e.id)).toEqual([ID1]);
    expect(await store.loadProfile()).toBeNull();
  });

  it('tracks synced ids separately and merges reviews by entry', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    await store.appendLog(entry(ID1));
    const before = JSON.stringify(await store.readLog());
    await store.markSynced([ID1]);
    await store.markSynced([ID1, ID2]);
    expect(await store.loadSyncedIds()).toEqual(new Set([ID1, ID2]));
    expect(JSON.stringify(await store.readLog())).toBe(before);

    await store.saveReviews([{ entryId: ID1, taskId: 't', status: 'pending', grade: null }]);
    const grade = { score: 7, errorType: 'none', feedback: 'Хорошо.' };
    await store.saveReviews([{ entryId: ID1, taskId: 't', status: 'checked', grade }]);
    expect(await store.loadReviews()).toEqual([{ entryId: ID1, taskId: 't', status: 'checked', grade }]);
  });
});
