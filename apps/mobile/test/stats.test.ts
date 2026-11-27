import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, REVIEW_TASKS, clampUnderstanding, correctAnswerOf, isClosedTask, localDay, masteryToTen } from '@orleu/core';
import ru from '../i18n/ru.json';
import kk from '../i18n/kk.json';
import { SKILLS, zhumbakPack } from '../src/content/bundled';
import { answerFor, registerStudent, submitAnswer } from '../src/logic/session';
import { dateOfDay, hasLittleEvidence, studentDay, studentKnowledge, studentReview, studentStats, dayJustCounted } from '../src/logic/stats';
import { reviewSource } from '../src/logic/routes';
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
    expect(stats.streak).toMatchObject({ current: 2, best: 2, todayDone: true, freezes: 0 });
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

describe('studentKnowledge', () => {
  it('starts topics from the level check and holds the AI understanding near the rate', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    const day1 = new Date(2026, 10, 24, 12);
    const day2 = new Date(2026, 10, 25, 12);
    const user = await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, day1);
    const empty = studentKnowledge([], [], null, day1);
    expect(empty.overall).toEqual({ rate: null, understanding: null, aiScores: 0 });
    expect(empty.topics.every(hasLittleEvidence)).toBe(true);

    const diagnostic = (await store.loadPack())!;
    for (const task of diagnostic.tasks) {
      // Reading right, math wrong.
      const answer = isClosedTask(task) && task.module === 'reading' ? correctAnswerOf(task) : anyAnswer(task);
      await submitAnswer(store, diagnostic, task, answer, day1);
    }
    const afterCheck = studentKnowledge(await store.readLog(), [], diagnostic, day1);
    expect(afterCheck.events.every((e) => e.kind === 'baseline')).toBe(true);
    expect(afterCheck.subjects.reading.rate!).toBeGreaterThan(50);
    expect(afterCheck.subjects.math.rate!).toBeLessThan(afterCheck.subjects.reading.rate!);
    expect(afterCheck.subjects.reading.understanding).toBe(masteryToTen(afterCheck.subjects.reading.rate!));

    const library = zhumbakPack(user.studentId, 'ru');
    const open = library.tasks[0]!;
    const { outcome } = await submitAnswer(store, library, open, answerFor(open, { kind: 'text', text: 'Ответ.' })!, day2);
    const pending = studentKnowledge(await store.readLog(), [], diagnostic, day2);
    expect(pending.subjects.reading).toEqual(afterCheck.subjects.reading);
    const reviews = [{ entryId: outcome.entry.id, taskId: open.id, status: 'checked' as const, grade: { score: 1, errorType: 'none', feedback: 'ок' } }];
    const graded = studentKnowledge(await store.readLog(), reviews, diagnostic, day2);
    const rate = graded.subjects.reading.rate!;
    expect(rate).toBeLessThan(afterCheck.subjects.reading.rate!);
    expect(graded.subjects.reading).toMatchObject({ understanding: clampUnderstanding(1, rate), aiScores: 1 });
    expect(graded.subjects.reading.understanding).toBe(Math.max(1, masteryToTen(rate) - 1));
    expect(graded.snapshots).toHaveLength(2);
  });
});

describe('spaced review on the device', () => {
  it('a topic answered wrong is due the next day; its review asks 3 tasks and moves the date', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    const day1 = new Date(2026, 10, 24, 12);
    const day2 = new Date(2026, 10, 25, 12);
    const user = await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, day1);
    const diagnostic = (await store.loadPack())!;
    const task = diagnostic.tasks.find((t) => t.skillIds.includes('read.locate') && isClosedTask(t))!;
    await submitAnswer(store, diagnostic, task, anyAnswer(task), day1);
    const wrong = !(await store.readLog())[0]!.localScore;

    const before = studentReview(await store.readLog(), [], diagnostic, day1);
    const topic = before.topics.find((t) => t.skillId === 'read.locate')!;
    expect(topic.dueDay).toBe(localDay(day1) + 1);
    expect(before.due).toEqual([]);

    const next = studentReview(await store.readLog(), [], diagnostic, day2);
    expect(next.due.map((t) => t.skillId)).toEqual(['read.locate']);
    expect(wrong || topic.repetitions === 1).toBe(true);

    const source = reviewSource(user.studentId, 'ru', 'read.locate', await store.readLog(), localDay(day2))!;
    expect(source.logged).toBe(true);
    expect(source.queue).toHaveLength(REVIEW_TASKS);
    expect(source.queue.map((t) => t.id)).not.toContain(task.id); // unseen tasks first
    for (const t of source.queue) await submitAnswer(store, source.pack, t, isClosedTask(t) ? correctAnswerOf(t) : anyAnswer(t), day2);

    const after = studentReview(await store.readLog(), [], diagnostic, day2);
    expect(after.due).toEqual([]);
    expect(after.topics.find((t) => t.skillId === 'read.locate')!.dueDay).toBeGreaterThan(localDay(day2));
    expect(reviewSource(user.studentId, 'ru', 'read.locate', await store.readLog(), localDay(day2))).toBeNull();
  });
});

describe('studentDay', () => {
  it('shows a day with its tasks and hours, and the rate at its end against the day before', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    const d1 = new Date(2026, 10, 24, 10);
    const d2 = new Date(2026, 10, 25, 17);
    await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, d1);
    const pack = (await store.loadPack())!;
    const closed = pack.tasks.filter(isClosedTask);
    for (const [i, task] of closed.entries()) await submitAnswer(store, pack, task, i < 4 ? correctAnswerOf(task) : anyAnswer(task), i < 4 ? d1 : d2);
    const log = await store.readLog();

    const first = studentDay(log, [], pack, localDay(d1));
    expect(first.stats.answers).toHaveLength(4);
    expect(first.stats.answers.every((a) => a.result === 'right')).toBe(true);
    expect(first.stats.hours[10]).toBe(4);
    expect(first.before.overall.rate).toBeNull();
    expect(first.knowledge.overall.rate).not.toBeNull();
    expect(first.taskOf(first.stats.answers[0]!.entry.taskId)).toBeDefined();

    const second = studentDay(log, [], pack, localDay(d2));
    expect(second.stats.answers).toHaveLength(closed.length - 4);
    expect(second.before.overall.rate).toBe(first.knowledge.overall.rate);

    const empty = studentDay(log, [], pack, localDay(d1) - 3);
    expect(empty.stats.answers).toEqual([]);
    expect(empty.knowledge.overall.rate).toBeNull();
  });

  it('turns a day number back into its local date', () => {
    expect(dateOfDay(localDay(new Date(2026, 10, 25, 23, 30))).getDate()).toBe(25);
  });
});

describe('day just counted (the flame flash)', () => {
  it('only when today turns done on the same day, never on the first look', () => {
    expect(dayJustCounted({ day: 10, todayDone: false }, { day: 10, todayDone: true })).toBe(true);
    expect(dayJustCounted(null, { day: 10, todayDone: true })).toBe(false);
    expect(dayJustCounted({ day: 10, todayDone: true }, { day: 10, todayDone: true })).toBe(false);
    expect(dayJustCounted({ day: 9, todayDone: false }, { day: 10, todayDone: true })).toBe(false);
  });
});

describe('a class assignment asks for what is left', () => {
  it('gives n more tasks even after some were answered in today\'s pack', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    const day = new Date(2026, 10, 25, 12);
    const user = await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, day);
    const first = reviewSource(user.studentId, 'ru', 'read.locate', await store.readLog(), localDay(day), 6)!;
    expect(first.queue).toHaveLength(6);
    // Four answered today in the same pack; four more asked: four, not zero.
    for (const t of first.queue.slice(0, 4)) await submitAnswer(store, first.pack, t, isClosedTask(t) ? correctAnswerOf(t) : anyAnswer(t), day);
    const next = reviewSource(user.studentId, 'ru', 'read.locate', await store.readLog(), localDay(day), 4)!;
    expect(next.queue).toHaveLength(4);
    expect(next.queue.map((t) => t.id)).not.toContain(first.queue[0]!.id);
  });
});
