import { describe, expect, it } from 'vitest';
import { applyAnswerToProfile, correctAnswerOf, createProfile, isClosedTask, type Answer, type Pack, type Task } from '@orleu/core';
import { loadContent } from '../../../server/src/content';
import { SKILLS, diagnosticPack } from '../src/content/bundled';
import {
  diagnosticScore,
  ANSWER_PREVIEW_CHARS,
  TITLE_CHARS,
  aiReviews,
  answerFor,
  awaitingAiCount,
  checkPractice,
  hasLittleData,
  isMeasured,
  masteryPercent,
  packProgress,
  readingTasks,
  registerStudent,
  remainingTasks,
  shuffled,
  submitAnswer,
  taskTitle,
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

  it('sends the riddle hints opened before answering, and nothing without them', () => {
    const riddle = byFormat('riddle');
    const id = riddle.format === 'riddle' ? riddle.options[0]!.id : '';
    expect(answerFor(riddle, { kind: 'option', id })).toEqual({ type: 'choice', optionId: id });
    expect(answerFor(riddle, { kind: 'option', id, hints: 2 })).toEqual({ type: 'choice', optionId: id, hintsUsed: 2 });
    expect(answerFor(riddle, { kind: 'option', id, hints: 0 })).toEqual({ type: 'choice', optionId: id });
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
    expect(pack.tasks.length).toBeLessThanOrEqual(12);
    const again = await registerStudent(store, { name: 'Другое', grade: 7, lang: 'kk' }, SKILLS, T0);
    expect(again.studentId).toBe(user.studentId);
  });

  it('shows "x of y" right away and updates the local profile', async () => {
    const { store, pack } = await fresh();
    const [first, second] = pack.tasks;
    if (!first || !second || !isClosedTask(first) || !isClosedTask(second)) throw new Error('fixture');
    const right = correctAnswerOf(first);
    const r1 = await submitAnswer(store, pack, first, right, T0);
    expect(r1.outcome.result?.correct).toBe(true);
    expect(r1.outcome.packScore).toEqual({ score: 1, maxScore: 1 });
    expect(r1.profile!.skills.find((s) => s.skillId === first.skillIds[0])!.mastery).toBeGreaterThan(0.5);

    if (second.format !== 'mcq_text' && second.format !== 'who_said_what' && second.format !== 'find_error') throw new Error('fixture');
    const key = 'answerKey' in second ? second.answerKey : second.errorLocation;
    const wrongId = second.options.find((o) => o.id !== key)!.id;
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
    expect(diagnosticPack('x', 'ru').tasks.map((t) => t.id)).toEqual(server.fixedPacks.find((p) => p.id === 'diagnostic-ru-v1')!.taskIds);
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

  it('passes the criteria and the next step on; grades without them still show', () => {
    const criteria = [{ text: 'Назван Арман', verdict: 'met' as const, note: 'да' }];
    const withCriteria = { ...grade(9), criteria, nextStep: 'Приведи слова текста.' };
    const log = [entry('a', 1, 'Первый'), entry('b', 2, 'Второй')];
    const views = aiReviews(log, [
      { entryId: 'a', taskId: 't', status: 'checked', grade: grade(5) },
      { entryId: 'b', taskId: 't', status: 'checked', grade: withCriteria },
    ]);
    expect(views.map((v) => [v.criteria, v.nextStep])).toEqual([
      [criteria, 'Приведи слова текста.'],
      [[], null],
    ]);
  });

  it('respects the limit', () => {
    const log = ids.map((id, i) => entry(id, i, `ответ ${i}`));
    const reviews = ids.map((id) => ({ entryId: id, taskId: 'zh', status: 'checked' as const, grade: grade(5) }));
    expect(aiReviews(log, reviews, 2)).toHaveLength(2);
  });
});

describe('reading list and titles', () => {
  const entry = (taskId: string, packId: string, answeredAt: string) =>
    ({ id: crypto.randomUUID(), taskId, packId, answer: { type: 'choice', optionId: 'a' }, answeredAt, mode: 'offline', localScore: 1, status: 'checked' }) as const;

  it('keeps texts of earlier packs, latest first, once each, and skips texts that are not on the device', () => {
    const [a, b] = tasks;
    const log = [
      entry(a!.id, 'p1', '2026-11-25T08:00:00.000Z'),
      entry(b!.id, 'p2', '2026-11-25T09:00:00.000Z'),
      entry('gone', 'p2', '2026-11-25T09:30:00.000Z'),
      entry(a!.id, 'p3', '2026-11-25T10:00:00.000Z'),
    ];
    expect(readingTasks(log, tasks).map((t) => t.id)).toEqual([a!.id, b!.id]);
    expect(readingTasks([], tasks)).toEqual([]);
  });

  it('titles a text by its first sentence, one or two lines long', () => {
    expect(taskTitle({ body: 'В пятницу шёл дождь. Занятия отменили.' })).toBe('В пятницу шёл дождь.');
    expect(taskTitle({ body: 'Он сказал: «Приду!» И не пришёл.' })).toBe('Он сказал: «Приду!»');
    expect(taskTitle({ body: 'Цена 3.5 тенге за лист. Дорого.' })).toBe('Цена 3.5 тенге за лист.');
    expect(taskTitle({ body: 'Без точки' })).toBe('Без точки');
    for (const t of tasks) {
      expect(taskTitle(t).length, t.id).toBeGreaterThan(5);
      expect(taskTitle(t).length, t.id).toBeLessThanOrEqual(TITLE_CHARS);
    }
  });

  it('shows no percentage before the first answer and marks it as rough for the first few', () => {
    let profile = createProfile('s', ['read.comprehension'], T0);
    const task = tasks.find((t) => t.skillIds.includes('read.comprehension'))!;
    const flags: string[] = [];
    for (let i = 0; i < 5; i++) {
      const s = profile.skills[0]!;
      flags.push(!isMeasured(s) ? 'none' : hasLittleData(s) ? 'little' : 'ok');
      profile = applyAnswerToProfile(profile, task, { score: 1, maxScore: 1 }, T0);
    }
    expect(flags[0]).toBe('none');
    expect(flags.slice(1, 4)).toEqual(['little', 'little', 'little']);
    expect(flags[4]).toBe('ok');
  });
});

describe('diagnosticScore', () => {
  it('keeps the level-check score when a sync has already replaced the pack', async () => {
    const store = new AppStore(new MemoryKeyValueStore());
    const t0 = new Date('2026-11-25T08:00:00.000Z');
    const user = await registerStudent(store, { name: 'Аян', grade: 8, lang: 'ru' }, SKILLS, t0);
    const diag = (await store.loadPack())!;
    // Right answers to reading, a wrong one to the first math task.
    let mathWrong = false;
    for (const [i, task] of diag.tasks.entries()) {
      if (!isClosedTask(task)) continue;
      const wrong = task.module === 'math' && !mathWrong;
      if (wrong) mathWrong = true;
      const right = correctAnswerOf(task);
      let answer: Answer = right;
      if (wrong && right.type === 'number') answer = { type: 'number', value: right.value + 1 };
      if (wrong && right.type === 'choice' && 'options' in task) answer = { type: 'choice', optionId: task.options.find((o) => o.id !== right.optionId)!.id };
      await submitAnswer(store, diag, task, answer, new Date(t0.getTime() + (i + 1) * 60_000));
    }
    const reading = diag.tasks.filter((t) => t.module === 'reading' && isClosedTask(t)).length;
    const math = diag.tasks.filter((t) => t.module === 'math' && isClosedTask(t)).length;
    const log = await store.readLog();
    expect(diagnosticScore(log, 'reading')).toEqual({ score: reading, max: reading });
    expect(diagnosticScore(log, 'math')).toEqual({ score: math - 1, max: math });

    // A sync brings a new pack: the score of the check must stay.
    const fromServer: Pack = { ...diag, id: 'pack-from-server', tasks: diag.tasks.slice(0, 2) };
    await store.savePack(fromServer);
    expect(diagnosticScore(await store.readLog(), 'reading')).toEqual({ score: reading, max: reading });
    expect(user.studentId).toBeTruthy();
  });
});

describe('answerFor with own words and confidence (methods v2)', () => {
  it('puts the recall on picks and the confidence on closed answers only', async () => {
    const { answerFor } = await import('../src/logic/session');
    const { Answer } = await import('@orleu/core');
    const { BUNDLED_TASKS } = await import('../src/content/bundled');
    const mcq = BUNDLED_TASKS.find((t) => t.format === 'mcq_text')!;
    const num = BUNDLED_TASKS.find((t) => t.format === 'numeric')!;
    const zh = BUNDLED_TASKS.find((t) => t.format === 'zhumbak')!;
    const id = 'options' in mcq ? mcq.options[0]!.id : '';
    const pick = answerFor(mcq, { kind: 'option', id }, { recall: 'своими словами', confidence: 'sure' });
    expect(pick).toEqual({ type: 'choice', optionId: id, recall: 'своими словами', confidence: 'sure' });
    expect(Answer.safeParse(pick).success).toBe(true);
    expect(answerFor(num, { kind: 'number', raw: '12' }, { recall: 'x', confidence: 'guess' })).toEqual({ type: 'number', value: 12, confidence: 'guess' });
    expect(answerFor(zh, { kind: 'text', text: 'Ответ' }, { confidence: 'sure' })).toEqual({ type: 'free_text', text: 'Ответ' });
    expect(answerFor(mcq, { kind: 'option', id })).toEqual({ type: 'choice', optionId: id });
  });
});

describe('aiReviews with explanations (M1)', () => {
  it('returns a checked «почему?» with its text, the answer it explains and kind explanation', async () => {
    const { aiReviews } = await import('../src/logic/session');
    const answerId = '00000000-0000-4000-8000-0000000000a1';
    const whyId = '00000000-0000-4000-8000-0000000000a2';
    const log = [
      { id: answerId, taskId: 't1', packId: 'p', answer: { type: 'choice' as const, optionId: 'a' }, answeredAt: '2026-11-27T09:00:00.000Z', mode: 'online' as const, localScore: 1, status: 'checked' as const },
      { id: whyId, taskId: 't1', packId: 'p', answer: { type: 'explanation' as const, entryId: answerId, text: 'Потому что в тексте сказано про дождь.' }, answeredAt: '2026-11-27T09:01:00.000Z', mode: 'online' as const, localScore: null, status: 'checked' as const },
    ];
    const reviews = [{ entryId: whyId, taskId: 't1', status: 'checked' as const, grade: { score: 8, errorType: 'none', feedback: 'Опора на текст есть.' } }];
    const [r] = aiReviews(log, reviews);
    expect(r).toMatchObject({ kind: 'explanation', entryId: whyId, forEntryId: answerId, taskId: 't1', score: 8, answerPreview: 'Потому что в тексте сказано про дождь.' });
    expect(aiReviews(log, reviews, 3, ['open'])).toEqual([]);
  });
});

describe('hints and examples on the device (M7, M8)', () => {
  it('sends opened hints with a number or a find-the-error answer', async () => {
    const { answerFor } = await import('../src/logic/session');
    const { BUNDLED_TASKS } = await import('../src/content/bundled');
    const num = BUNDLED_TASKS.find((t) => t.format === 'numeric')!;
    const fe = BUNDLED_TASKS.find((t) => t.format === 'math_find_error')!;
    expect(answerFor(num, { kind: 'number', raw: '12', hints: 1 })).toEqual({ type: 'number', value: 12, hintsUsed: 1 });
    const id = 'options' in fe ? fe.options[0]!.id : '';
    expect(answerFor(fe, { kind: 'option', id, hints: 2 })).toEqual({ type: 'error_ref', location: id, hintsUsed: 2 });
  });

  it('remembers the topics whose worked example was read', async () => {
    const { AppStore } = await import('../src/storage/appStore');
    const { MemoryKeyValueStore } = await import('../src/storage/kv');
    const store = new AppStore(new MemoryKeyValueStore());
    await store.markExampleSeen('math.percent');
    await store.markExampleSeen('math.percent');
    expect(await store.loadExamplesSeen()).toEqual(['math.percent']);
    await store.clearAll();
    expect(await store.loadExamplesSeen()).toEqual([]);
  });
});
