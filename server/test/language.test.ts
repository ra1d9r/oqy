import { describe, expect, it } from 'vitest';
import {
  MemoryLocalStore,
  SyncResponse,
  answerOffline,
  correctAnswerOf,
  buildSyncRequest,
  createProfile,
  isClosedTask,
  resolveFixedPack,
  withTranslations,
  type Lang,
  type Pack,
  type Task,
} from '@orleu/core';
import { MockAiClient, type ChatMessage } from '../src/ai/client';
import { createApp } from '../src/app';
import { loadContent } from '../src/content';
import { MemoryStorage } from '../src/storage';
import type { SyncAiDeps } from '../src/sync';

const { tasks, skills, fixedPacks } = loadContent();
const T0 = new Date('2026-11-25T08:00:00.000Z');
const STUDENT = 'stu-lang';
const langs = (pack: Pack) => [...new Set(pack.tasks.map((t) => t.lang))];
const closedOf = (lang: Lang) => tasks.filter((t) => t.lang === lang && isClosedTask(t));

function setup(ai?: SyncAiDeps) {
  let minute = 0;
  const app = createApp({ storage: new MemoryStorage(), pool: tasks, skills, fixedPacks, now: () => new Date('2026-11-26T14:00:00.000Z'), ...(ai ? { ai: { planDay: false, ...ai } } : {}) });
  const device = new MemoryLocalStore();
  const sync = async (lang?: Lang) => {
    const body = { ...(await buildSyncRequest(device, STUDENT)), ...(lang ? { lang } : {}) };
    const res = await app.request('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect(res.status).toBe(200);
    const parsed = SyncResponse.parse(await res.json());
    await device.savePack(parsed.pack);
    await device.saveProfile(parsed.profile);
    return parsed.pack;
  };
  const answer = async (pack: Pack, task: Task) => {
    const now = new Date(T0.getTime() + ++minute * 60_000);
    if (task.format === 'investigation') return answerOffline(device, pack, task.id, { type: 'verdict', suspectId: task.culprit, text: 'Жауап.' }, { now });
    if (!isClosedTask(task)) return answerOffline(device, pack, task.id, { type: 'free_text', text: 'Жауап.' }, { now });
    return answerOffline(device, pack, task.id, correctAnswerOf(task), { now });
  };
  const start = async (lang: Lang) => {
    await device.saveProfile(createProfile(STUDENT, skills.map((s) => s.id), T0));
    const diagnostic = resolveFixedPack(fixedPacks.find((p) => p.id === `diagnostic-${lang}-v1`)!, tasks, STUDENT);
    await device.savePack(diagnostic);
    return diagnostic;
  };
  const solveAll = async (pack: Pack, filter: (t: Task) => boolean = () => true) => {
    for (const t of pack.tasks.filter(filter)) await answer(pack, t);
  };
  return { device, sync, answer, start, solveAll };
}

describe('packs in the language of the student', () => {
  it('a Kazakh student gets Kazakh tasks after the Kazakh diagnostic, a Russian one Russian tasks', async () => {
    for (const lang of ['kk', 'ru'] as const) {
      const s = setup();
      await s.solveAll(await s.start(lang));
      const pack = await s.sync(lang);
      expect(langs(pack)).toEqual([lang]);
      expect(pack.tasks).toHaveLength(5);
      expect(pack.tasks.filter((t) => !isClosedTask(t))).toHaveLength(1);
    }
  });

  it('an older client without a language stays Russian', async () => {
    const s = setup();
    await s.solveAll(await s.start('ru'));
    expect(langs(await s.sync())).toEqual(['ru']);
  });

  it('after a switch the pack changes at once, without new answers, and only once', async () => {
    const s = setup();
    await s.solveAll(await s.start('ru'));
    const ru = await s.sync('ru');
    const kk = await s.sync('kk');
    expect(langs(kk)).toEqual(['kk']);
    expect((await s.sync('kk')).id).toBe(kk.id);
    const back = await s.sync('ru');
    expect(langs(back)).toEqual(['ru']);
    expect(back.id).not.toBe(ru.id);
  });

  it('a skipped diagnostic in the other language gives way too', async () => {
    const s = setup();
    await s.start('ru');
    expect(langs(await s.sync('kk'))).toEqual(['kk']);
  });

  it('unanswered tasks in the chosen language still go first', async () => {
    const s = setup();
    await s.solveAll(await s.start('kk'));
    const pack = await s.sync('kk');
    await s.answer(pack, pack.tasks[0]!);
    const next = await s.sync('kk');
    expect(next.tasks.slice(0, 4).map((t) => t.id)).toEqual(pack.tasks.slice(1).map((t) => t.id));
  });

  it('a task solved in one language does not come back in the other', async () => {
    const s = setup();
    const diagnostic = await s.start('ru');
    await s.solveAll(diagnostic);
    await s.sync('ru');
    const seen: string[] = [];
    let pack = await s.sync('kk');
    for (let i = 0; i < 4; i++) {
      seen.push(...pack.tasks.map((t) => t.id));
      await s.solveAll(pack);
      pack = await s.sync('kk');
    }
    const solved = withTranslations(diagnostic.tasks.map((t) => t.id));
    for (const id of seen) expect(solved.has(id), id).toBe(false);
    expect(new Set(seen.map((id) => id.slice(2))).size).toBe(seen.length);
  });

  it('when Kazakh tasks run out, the rest of the pack is Russian and stays put', async () => {
    const s = setup();
    await s.solveAll(await s.start('kk'));
    let pack = await s.sync('kk');
    // Enough rounds to go through the whole Kazakh base, whatever its size.
    for (let i = 0; i < Math.ceil(tasks.filter((t) => t.lang === 'kk').length / 3) + 10 && langs(pack).length === 1; i++) {
      await s.solveAll(pack);
      pack = await s.sync('kk');
    }
    expect(langs(pack).sort()).toContain('ru');
    expect(pack.tasks).toHaveLength(5);
    const answeredKk = (await s.device.readLog()).filter((e) => e.taskId.startsWith('kk.')).length;
    expect(answeredKk).toBeGreaterThanOrEqual(closedOf('kk').length - 4);
    // No new answers: the same pack every time, not a new mix on every sync.
    expect((await s.sync('kk')).id).toBe(pack.id);
    expect((await s.sync('kk')).id).toBe(pack.id);
    // An answer keeps the other unanswered tasks, the Russian ones too.
    const first = pack.tasks.find(isClosedTask)!;
    await s.answer(pack, first);
    const rest = pack.tasks.filter((t) => t.id !== first.id).map((t) => t.id);
    expect((await s.sync('kk')).tasks.slice(0, rest.length).map((t) => t.id)).toEqual(rest);
  });

  it('Kazakh zhumbaks left over do not make the pack change on every sync', async () => {
    const s = setup();
    const kkClosed = closedOf('kk');
    const all: Pack = { id: 'all-kk', studentId: STUDENT, createdAt: T0.toISOString(), profileVersion: 0, tasks: kkClosed };
    await s.start('kk');
    // Every closed Kazakh task is solved; only open ones (zhumbaks, investigations) are left.
    const storage = new MemoryStorage();
    await storage.savePack(all);
    const app = createApp({ storage, pool: tasks, skills, fixedPacks, now: () => new Date('2026-11-26T14:00:00.000Z') });
    for (const t of kkClosed) await s.answer(all, t);
    const post = async () => {
      const body = { ...(await buildSyncRequest(s.device, STUDENT)), lang: 'kk' };
      const res = await app.request('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const parsed = SyncResponse.parse(await res.json());
      await s.device.savePack(parsed.pack);
      return parsed.pack;
    };
    const pack = await post();
    // At most one open task in a pack, as always; the rest are repeats or Russian.
    expect(pack.tasks.filter((t) => !isClosedTask(t)).length).toBeLessThanOrEqual(1);
    expect(pack.tasks).toHaveLength(5);
    expect((await post()).id).toBe(pack.id);
    expect((await post()).id).toBe(pack.id);
  });

  it('the AI is offered only the own language and asked for a note in it', async () => {
    let prompt = '';
    let picked = '';
    const client = new MockAiClient([
      (messages: readonly ChatMessage[]) => {
        prompt = messages.map((m) => m.content).join('\n');
        // The model picks a Kazakh task it was offered, and tries to sneak in a Russian one.
        picked = [...prompt.matchAll(/"id":"(kk\.[a-z.]+\d{3})"/g)].map((m) => m[1]!).at(-1)!;
        return JSON.stringify({ taskIds: ['ru.read.loc.002', picked], rationale: 'Мәтіннен ақпарат табуды жаттығамыз.' });
      },
    ]);
    const s = setup({ client });
    await s.solveAll(await s.start('kk'));
    const pack = await s.sync('kk');
    expect(prompt).toContain('казахском');
    expect(prompt).not.toMatch(/"id":"ru\.read/);
    expect(picked).toMatch(/^kk\./);
    expect(pack.tasks.map((t) => t.id)).toContain(picked);
    expect(langs(pack)).toEqual(['kk']);
    expect(pack.rationale).toBe('Мәтіннен ақпарат табуды жаттығамыз.');
  });
});

describe('a nearly empty base', () => {
  const byId = (id: string) => tasks.find((t) => t.id === id)!;
  const tail = (t: Task) => t.id.slice(3);
  /** Two Kazakh closed tasks and a zhumbak; their translations; a few more Russian ones. */
  const small = [
    ...['read.loc.001', 'read.comp.001', 'read.zhumbak.002'].flatMap((x) => [byId(`kk.${x}`), byId(`ru.${x}`)]),
    ...['ru.read.crit.002', 'ru.read.crit.004', 'ru.read.zhumbak.001'].map(byId),
  ];

  function tiny(pool: Task[]) {
    const app = createApp({ storage: new MemoryStorage(), pool, skills, now: () => new Date('2026-11-26T14:00:00.000Z') });
    const log: unknown[] = [];
    let n = 0;
    const sync = async () => {
      const body = { studentId: STUDENT, profileVersion: 0, log, lang: 'kk' };
      const res = await app.request('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      expect(res.status).toBe(200);
      return SyncResponse.parse(await res.json()).pack;
    };
    const solve = (pack: Pack) => {
      for (const t of pack.tasks.filter(isClosedTask)) {
        log.push({
          id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
          taskId: t.id,
          packId: pack.id,
          answer: correctAnswerOf(t),
          answeredAt: T0.toISOString(),
          mode: 'online',
          localScore: 1,
          status: 'checked',
        });
      }
    };
    return { sync, solve };
  }

  it('fills up with Russian tasks: no translation next to its original, one zhumbak, and the pack stays', async () => {
    const { sync } = tiny(small);
    const pack = await sync();
    expect(pack.tasks.filter((t) => t.lang === 'kk').map((t) => t.id).sort()).toEqual(['kk.read.comp.001', 'kk.read.loc.001', 'kk.read.zhumbak.002']);
    expect(pack.tasks.filter((t) => t.lang === 'ru').map((t) => t.id).sort()).toEqual(['ru.read.crit.002', 'ru.read.crit.004']);
    expect(new Set(pack.tasks.map(tail)).size).toBe(5);
    expect((await sync()).id).toBe(pack.id);
  });

  it('repeats in the own language come last, so a pack is never empty', async () => {
    const { sync, solve } = tiny([byId('kk.read.loc.001'), byId('kk.read.comp.001'), byId('ru.read.loc.001')]);
    const first = await sync();
    expect(first.tasks.map((t) => t.id).sort()).toEqual(['kk.read.comp.001', 'kk.read.loc.001']);
    solve(first);
    const second = await sync();
    expect(second.id).not.toBe(first.id);
    expect(second.tasks.map((t) => t.id).sort()).toEqual(['kk.read.comp.001', 'kk.read.loc.001']);
  });
});

describe('withTranslations', () => {
  it('adds the same task in the other language and leaves other ids alone', () => {
    expect([...withTranslations(['ru.read.loc.001', 'kk.read.who.002', 'draft.1', 't-mcq'])].sort()).toEqual(
      ['ru.read.loc.001', 'kk.read.loc.001', 'kk.read.who.002', 'ru.read.who.002', 'draft.1', 't-mcq'].sort(),
    );
  });
});

describe('fixed packs', () => {
  it('do not mix languages', () => {
    expect(() => resolveFixedPack({ id: 'x', lang: 'kk', taskIds: ['ru.read.loc.001'] }, tasks, 's')).toThrow(/another language/);
  });
});
