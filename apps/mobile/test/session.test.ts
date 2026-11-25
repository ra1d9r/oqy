import { describe, expect, it } from 'vitest';
import { isClosedTask, type Pack, type Task } from '@orleu/core';
import { loadContent } from '../../../server/src/content';
import { SKILLS, diagnosticPack } from '../src/content/bundled';
import {
  ANSWER_PREVIEW_CHARS,
  aiReviews,
  answerFor,
  awaitingAiCount,
  checkPractice,
  masteryPercent,
  packProgress,
  registerStudent,
  remainingTasks,
  shuffled,
  submitAnswer,
  unsyncedCount,
  weakestSkills,
} from '../src/logic/session';
import { AppStore } from '../src/storage/appStore';
import { MemoryKeyValueStore } from '../src/storage/kv';

const { tasks } = loadContent();
const byFormat = (f: Task['format']) => tasks.find((t) => t.format === f)!;
const T0 = new Date('2026-11-25T08:00:00.000Z');

describe('answerFor', () => {
  it('maps a tap to the answer type of each closed format', () => {
    const mcq = byFormat('mcq_text');
    const who = byFormat('who_said_what');
    const fe = byFormat('find_error');
    expect(answerFor(mcq, { kind: 'option', id: 'a' })).toEqual({ type: 'choice', optionId: 'a' });
    expect(answerFor(who, { kind: 'option', id: 'timur' })).toEqual({ type: 'choice', optionId: 'timur' });
    expect(answerFor(fe, { kind: 'option', id: 's2' })).toEqual({ type: 'error_ref', location: 's2' });
  });

  it('turns zhumbak text into trimmed free_text and refuses empty text', () => {
    const zh = byFormat('zhumbak');
    expect(answerFor(zh, { kind: 'text', text: '  Это Арман.  ' })).toEqual({ type: 'free_text', text: 'Это Арман.' });
    expect(answerFor(zh, { kind: 'text', text: '   ' })).toBeNull();
    expect(answerFor(zh, { kind: 'option', id: 'a' })).toBeNull();
  });

  it('refuses unknown options and text for closed tasks', () => {
    const mcq = byFormat('mcq_text');
    expect(answerFor(mcq, { kind: 'option', id: 'zzz' })).toBeNull();
    expect(answerFor(mcq, { kind: 'text', text: 'a' })).toBeNull();
  });
});

describe('solving a pack offline', () => {
  async function fresh() {
    const store = new AppStore(new MemoryKeyValueStore());
    await registerStudent(store, { name: 'Мадина', grade: 9, lang: 'ru' }, SKILLS, T0);
    return { store, pack: (await store.loadPack())! };
  }

  it('registration gives an immutable id, a profile and the diagnostic pack', async () => {
    const { store, pack } = await fresh();
    const user = (await store.loadUser())!;
    expect(user.studentId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(pack.id).toBe('diagnostic-ru-v1');
    expect(pack.tasks.length).toBeGreaterThanOrEqual(6);
    expect(pack.tasks.length).toBeLessThanOrEqual(8);
    const again = await registerStudent(store, { name: 'Другое', grade: 7, lang: 'kk' }, SKILLS, T0);
    expect(again.studentId).toBe(user.studentId);
  });

  it('shows "x of y" right away and updates the local profile', async () => {
    const { store, pack } = await fresh();
    const [first, second] = pack.tasks;
    if (!first || !second || !isClosedTask(first) || !isClosedTask(second)) throw new Error('fixture');
    const right = answerFor(first, { kind: 'option', id: 'answerKey' in first ? first.answerKey : first.errorLocation })!;
    const r1 = await submitAnswer(store, pack, first, right, T0);
    expect(r1.outcome.result?.correct).toBe(true);
    expect(r1.outcome.packScore).toEqual({ score: 1, maxScore: 1 });
    expect(r1.profile!.skills.find((s) => s.skillId === first.skillIds[0])!.mastery).toBeGreaterThan(0.5);

    const wrongId = second.options.find((o) => o.id !== ('answerKey' in second ? second.answerKey : second.errorLocation))!.id;
    const r2 = await submitAnswer(store, pack, second, answerFor(second, { kind: 'option', id: wrongId })!, T0);
    expect(r2.outcome.packScore).toEqual({ score: 1, maxScore: 2 });

    const log = await store.readLog();
    expect(packProgress(pack, log)).toEqual({ answered: 2, total: pack.tasks.length });
    expect(remainingTasks(pack, log).map((t) => t.id)).not.toContain(first.id);
    expect(unsyncedCount(log, new Set())).toBe(2);
  });

  it('saves a zhumbak answer as pending, without a score or profile change', async () => {
    const { store } = await fresh();
    const zh = byFormat('zhumbak');
    const pack: Pack = { id: 'p-open', studentId: 's', createdAt: T0.toISOString(), profileVersion: 0, tasks: [zh] };
    const before = await store.loadProfile();
    const { outcome, profile } = await submitAnswer(store, pack, zh, answerFor(zh, { kind: 'text', text: 'Арман' })!, T0);
    expect(outcome.result).toBeNull();
    expect(outcome.entry).toMatchObject({ status: 'pending', localScore: null, answer: { type: 'free_text' } });
    expect(profile).toEqual(before);
    expect(awaitingAiCount(await store.readLog(), [])).toBe(1);
    expect(awaitingAiCount(await store.readLog(), [{ entryId: outcome.entry.id, taskId: zh.id, status: 'checked', grade: null }])).toBe(0);
  });

  it('practice re-checks without logging or touching the profile', async () => {
    const { store, pack } = await fresh();
    const task = pack.tasks[0]!;
    const profile = await store.loadProfile();
    const result = checkPractice(task, answerFor(task, { kind: 'option', id: 'b' })!);
    expect(result).not.toBeNull();
    expect(await store.readLog()).toHaveLength(0);
    expect(await store.loadProfile()).toEqual(profile);
    expect(checkPractice(byFormat('zhumbak'), { type: 'free_text', text: 'x' })).toBeNull();
  });
});

describe('helpers', () => {
  it('shuffles without losing items', () => {
    const items = [1, 2, 3, 4, 5];
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = shuffled(items, random);
    expect([...out].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5]);
  });

  it('sorts skills weakest first and shows whole percents', () => {
    const profile = {
      studentId: 's',
      version: 0,
      updatedAt: T0.toISOString(),
      skills: SKILLS.map((s, i) => ({
        skillId: s.id,
        mastery: [0.8, 0.2, 0.55][i]!,
        uncertainty: 1,
        nextReviewAt: T0.toISOString(),
        ease: 2.5,
        repetitions: 0,
        intervalDays: 0,
      })),
    };
    expect(weakestSkills(profile, SKILLS, 2).map((w) => w.state.mastery)).toEqual([0.2, 0.55]);
    expect(masteryPercent(0.555)).toBe(56);
    expect(masteryPercent(1.3)).toBe(100);
  });

  it('bundled diagnostic matches the server copy', () => {
    const server = loadContent();
    expect(diagnosticPack('x').tasks.map((t) => t.id)).toEqual(server.fixedPacks[0]!.taskIds);
  });
});

describe('aiReviews', () => {
  const entry = (id: string, minute: number, text: string) => ({
    id,
    taskId: 'zh',
    packId: 'p',
    answer: { type: 'free_text' as const, text },
    answeredAt: new Date(T0.getTime() + minute * 60_000).toISOString(),
    mode: 'offline' as const,
    localScore: null,
    status: 'pending' as const,
  });
  const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
  const grade = (score: number) => ({ score, errorType: 'none', feedback: `Оценка ${score}` });

  it('shows only checked grades, newest first, with a short answer preview', () => {
    const long = 'Арман   сказал\nнеправду. '.repeat(20);
    const log = [entry(ids[0]!, 1, 'Первый ответ'), entry(ids[1]!, 2, long), entry(ids[2]!, 3, 'Без оценки')];
    const reviews = [
      { entryId: ids[0]!, taskId: 'zh', status: 'checked' as const, grade: grade(6) },
      { entryId: ids[1]!, taskId: 'zh', status: 'checked' as const, grade: grade(9) },
      { entryId: ids[2]!, taskId: 'zh', status: 'pending' as const, grade: null },
      { entryId: '44444444-4444-4444-8444-444444444444', taskId: 'zh', status: 'checked' as const, grade: grade(3) },
    ];
    const view = aiReviews(log, reviews);
    expect(view.map((v) => v.score)).toEqual([9, 6]);
    expect(view[0]!.answerPreview).toHaveLength(ANSWER_PREVIEW_CHARS);
    expect(view[0]!.answerPreview.endsWith('…')).toBe(true);
    expect(view[0]!.answerPreview).not.toMatch(/\s{2}|\n/);
    expect(view[1]).toMatchObject({ answerPreview: 'Первый ответ', feedback: 'Оценка 6' });
  });

  it('respects the limit', () => {
    const log = ids.map((id, i) => entry(id, i, `ответ ${i}`));
    const reviews = ids.map((id) => ({ entryId: id, taskId: 'zh', status: 'checked' as const, grade: grade(5) }));
    expect(aiReviews(log, reviews, 2)).toHaveLength(2);
  });
});
