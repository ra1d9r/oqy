import { describe, expect, it } from 'vitest';
import { PLAN_SIZE, isClosedTask, localDay, type DailyPlan } from '@orleu/core';
import { deviceTzOffset } from '../src/api/sync';
import { SKILLS, zhumbaktarPack } from '../src/content/bundled';
import { planItemHref, studentWeek, subjectLevels, todayPlan } from '../src/logic/plan';
import { registerStudent, submitAnswer } from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';
import { anyAnswer } from './answers';

const day1 = new Date(2026, 10, 24, 12);
const day2 = new Date(2026, 10, 25, 9);

async function afterLevelCheck() {
  const store = new AppStore(new MemoryKeyValueStore());
  const user = await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, day1);
  const diagnostic = (await store.loadPack())!;
  for (const task of diagnostic.tasks) await submitAnswer(store, diagnostic, task, anyAnswer(task), day1);
  return { store, user };
}

describe('the plan of the day on the device', () => {
  it('without the server: four items from yesterday\'s answers, filled with «done» as the day goes', async () => {
    const { store, user } = await afterLevelCheck();
    const morning = todayPlan(await store.readLog(), [], null, 'ru', day2);
    expect(morning.plan).toMatchObject({ day: localDay(day2), lang: 'ru', selectedBy: 'code' });
    expect(morning.total).toBe(PLAN_SIZE);
    expect(morning.done).toBe(0);

    // Solve the plan's zhumbak (a closed one, if the plan has it) or any item's first task.
    const zh = morning.plan.items.find((i) => i.kind === 'zhumbak');
    expect(zh).toBeDefined();
    const library = zhumbaktarPack(user.studentId, 'ru');
    const task = library.tasks.find((t) => t.id === zh!.taskId)!;
    expect(planItemHref(zh!)).toEqual({ pathname: '/session', params: { mode: 'zh', id: task.id } });
    await submitAnswer(store, library, task, isClosedTask(task) ? anyAnswer(task) : { type: 'verdict', suspectId: 'x', text: 'Ответ.' }, new Date(2026, 10, 25, 10));

    const later = todayPlan(await store.readLog(), [], null, 'ru', new Date(2026, 10, 25, 11));
    expect(later.plan).toEqual(morning.plan);
    expect(later.done).toBe(1);
  });

  it('uses the server plan for today in the same language, not an old or foreign one', async () => {
    const { store } = await afterLevelCheck();
    const log = await store.readLog();
    const server: DailyPlan = {
      day: localDay(day2),
      lang: 'ru',
      selectedBy: 'ai',
      rationale: 'Сегодня повторим поиск информации.',
      items: [{ id: 'topic:read.locate', kind: 'topic', module: 'reading', skillId: 'read.locate' }],
    };
    expect(todayPlan(log, [], server, 'ru', day2).plan).toBe(server);
    expect(todayPlan(log, [], { ...server, day: server.day - 1 }, 'ru', day2).plan.selectedBy).toBe('code');
    expect(todayPlan(log, [], server, 'kk', day2).plan.lang).toBe('kk');
  });

  it('levels come from the rates; a fresh student starts at base', async () => {
    expect(subjectLevels([], [], day2).reading).toEqual({ level: 'base', measured: false, stepsSinceChange: 0 });
    const { store } = await afterLevelCheck();
    const levels = subjectLevels(await store.readLog(), [], day2);
    expect(levels.reading.measured).toBe(true);
    expect(['base', 'mid', 'high']).toContain(levels.math.level);
  });

  it('sends the device offset in minutes east of UTC', () => {
    expect(deviceTzOffset({ getTimezoneOffset: () => -300 } as Date)).toBe(300);
    expect(deviceTzOffset({ getTimezoneOffset: () => 60 } as Date)).toBe(-60);
  });
});

describe('the week in short', () => {
  it('sums up the last seven days on the device, and is empty before the first answer', async () => {
    expect(studentWeek([], [], 'ru', day2)).toBeNull();
    const { store } = await afterLevelCheck();
    const week = studentWeek(await store.readLog(), [], 'ru', day2)!;
    expect(week).toMatchObject({ activeDays: 1, to: localDay(day2) });
    expect(week.answers).toBeGreaterThan(0);
  });
});
