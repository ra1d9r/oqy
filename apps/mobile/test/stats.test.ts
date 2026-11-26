import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '@orleu/core';
import ru from '../i18n/ru.json';
import kk from '../i18n/kk.json';
import { SKILLS, zhumbakPack } from '../src/content/bundled';
import { answerFor, registerStudent, submitAnswer } from '../src/logic/session';
import { DAILY_GOAL, studentStats, todayProgress } from '../src/logic/stats';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';
import { anyAnswer } from './answers';

describe('studentStats', () => {
  it('counts what is on the device, with formats of lesson and library tasks', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    const now = new Date(2026, 10, 25, 12);
    const yesterday = new Date(2026, 10, 24, 12);
    const user = await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, yesterday);
    const pack = (await store.loadPack())!;
    const library = zhumbakPack(user.studentId, 'ru');
    for (const [i, task] of pack.tasks.entries()) {
      await submitAnswer(store, pack, task, anyAnswer(task), i < 4 ? yesterday : now);
    }
    const open = library.tasks[0]!;
    const { outcome } = await submitAnswer(store, library, open, answerFor(open, { kind: 'text', text: 'Ответ.' })!, now);
    await store.saveReviews([{ entryId: outcome.entry.id, taskId: open.id, status: 'checked', grade: { score: 9, errorType: 'none', feedback: 'ок' } }]);

    const stats = studentStats(await store.readLog(), await store.loadReviews(), await store.loadPack(), now);
    expect(stats.streak).toEqual({ current: 2, best: 2, todayDone: true });
    expect(stats.period).toMatchObject({ answers: 13, closedAnswers: 12, graded: 1, averageScore: 9, activeDays: 2 });
    expect(stats.achievements.filter((a) => a.done).map((a) => a.id).sort()).toEqual(['allFormats', 'firstZhumbak', 'offlineHero', 'sleuth']);
    expect(stats.achievements.find((a) => a.id === 'offlineHero')).toMatchObject({ value: 10, done: true });
  });

  it('has a name and a condition for every achievement in both languages', () => {
    for (const { id } of ACHIEVEMENTS) {
      for (const dict of [ru, kk] as Record<string, string>[]) {
        expect(dict[`ach.${id}`], id).toBeTruthy();
        expect(dict[`ach.${id}.how`], id).toBeTruthy();
      }
    }
    expect(ru['streak.weekdays'].split(',')).toHaveLength(7);
    expect(new Set(kk['streak.weekdays'].split(',')).size).toBe(7);
  });
});

describe('todayProgress', () => {
  it('counts today\'s answers by the local day and stops at the goal', () => {
    const now = new Date(2026, 10, 26, 18);
    const at = (d: Date) => ({ answeredAt: d.toISOString() }) as never;
    const yesterday = new Date(2026, 10, 25, 23, 30);
    const morning = new Date(2026, 10, 26, 0, 10);
    expect(todayProgress([at(yesterday)], now)).toEqual({ done: 0, goal: DAILY_GOAL });
    expect(todayProgress([at(yesterday), at(morning), at(now)], now)).toEqual({ done: 2, goal: DAILY_GOAL });
    expect(todayProgress(Array.from({ length: 9 }, () => at(now)), now).done).toBe(DAILY_GOAL);
  });
});
