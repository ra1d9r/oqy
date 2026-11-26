import { describe, expect, it } from 'vitest';
import { SyncRequest } from '@orleu/core';
import { createApp } from '../../../server/src/app';
import { loadContent } from '../../../server/src/content';
import { MemoryStorage } from '../../../server/src/storage';
import { syncNow } from '../src/api/sync';
import { DIAGNOSTICS, SKILLS, ZHUMBAKTAR, diagnosticPack, zhumbakPack } from '../src/content/bundled';
import { answerFor, registerStudent, remainingTasks, submitAnswer, switchLanguage } from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';

const content = loadContent();

async function student(lang: 'ru' | 'kk') {
  const store = new AppStore(new MemoryKeyValueStore());
  const user = await registerStudent(store, { name: 'Әсел', grade: 7, lang }, SKILLS, new Date('2026-11-25T08:00:00.000Z'));
  const requests: SyncRequest[] = [];
  const app = createApp({ storage: new MemoryStorage(), pool: content.tasks, skills: content.skills, fixedPacks: content.fixedPacks });
  const fetchFn = (async (u: string, init?: RequestInit) => {
    requests.push(SyncRequest.parse(JSON.parse(String(init?.body))));
    return app.request(String(u).replace('http://test', ''), init);
  }) as typeof fetch;
  return { store, user, requests, opts: { baseUrl: 'http://test', fetch: fetchFn } };
}
const langsOf = (tasks: readonly { lang: string }[]) => [...new Set(tasks.map((t) => t.lang))];
async function answerFirst(store: AppStore) {
  const pack = (await store.loadPack())!;
  const task = remainingTasks(pack, await store.readLog()).find((t) => 'options' in t)!;
  const id = 'options' in task ? task.options[0]!.id : '';
  return submitAnswer(store, pack, task, answerFor(task, { kind: 'option', id })!);
}

describe('the language of the tasks', () => {
  it('bundles the diagnostics and libraries the server knows, for both languages', () => {
    for (const lang of ['ru', 'kk'] as const) {
      const server = (id: string) => content.fixedPacks.find((p) => p.id === id);
      expect(DIAGNOSTICS[lang]).toEqual(server(`diagnostic-${lang}-v1`));
      expect(ZHUMBAKTAR[lang]).toEqual(server(`zhumbaktar-${lang}-v1`));
      expect(langsOf(diagnosticPack('s', lang).tasks)).toEqual([lang]);
      expect(langsOf(zhumbakPack('s', lang).tasks)).toEqual([lang]);
      const byId = new Map(content.tasks.map((t) => [t.id, t]));
      for (const t of [...diagnosticPack('s', lang).tasks, ...zhumbakPack('s', lang).tasks]) expect(t).toEqual(byId.get(t.id));
    }
  });

  it('a student registered in Kazakh starts with the Kazakh diagnostic and syncs in Kazakh', async () => {
    const { store, requests, opts } = await student('kk');
    expect((await store.loadPack())!.id).toBe('diagnostic-kk-v1');
    await answerFirst(store);
    const out = await syncNow(store, opts);
    expect(requests[0]!.lang).toBe('kk');
    expect(out.status === 'ok' && langsOf(out.pack.tasks)).toEqual(['kk']);
  });

  it('before the first answer the diagnostic changes with the language, without a network', async () => {
    const { store } = await student('ru');
    await switchLanguage(store, 'kk');
    expect((await store.loadUser())!.lang).toBe('kk');
    expect((await store.loadPack())!.id).toBe('diagnostic-kk-v1');
    await switchLanguage(store, 'ru');
    expect((await store.loadPack())!.id).toBe('diagnostic-ru-v1');
  });

  it('a started diagnostic is not swapped: its answers would not fit', async () => {
    const { store } = await student('ru');
    await answerFirst(store);
    await switchLanguage(store, 'kk');
    expect((await store.loadPack())!.id).toBe('diagnostic-ru-v1');
  });

  it('an issued pack stays until the sync, then tasks come in the new language', async () => {
    const { store, opts } = await student('ru');
    await answerFirst(store);
    await syncNow(store, opts);
    const issued = (await store.loadPack())!;
    await switchLanguage(store, 'kk');
    expect((await store.loadPack())!.id).toBe(issued.id);
    const out = await syncNow(store, opts);
    expect(out.status === 'ok' && langsOf(out.pack.tasks)).toEqual(['kk']);
    // The answers given before are still there.
    expect(await store.readLog()).toHaveLength(1);
  });

  it('switching to the same language changes nothing', async () => {
    const { store } = await student('ru');
    const before = await store.loadUser();
    await switchLanguage(store, 'ru');
    expect(await store.loadUser()).toEqual(before);
  });
});
