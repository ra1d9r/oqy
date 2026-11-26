import { describe, expect, it } from 'vitest';
import { Task, type AnswerLogEntry } from '@orleu/core';
import { MockAiClient } from '../src/ai/client';
import { gradeOpenAnswer } from '../src/ai/grade';

const task = Task.parse({
  id: 'ru.inv.test',
  lang: 'ru',
  module: 'reading',
  skillIds: ['read.critical'],
  difficulty: 0.8,
  format: 'investigation',
  version: 1,
  title: 'Пропавшая рукопись',
  body: 'В 16:30 рукописи не оказалось на столе.',
  question: 'Кто взял рукопись?',
  explanation: 'Ерасыл говорит, что не возвращался, но Дана видела его в 16:05.',
  suspects: [
    { id: 'erasyl', name: 'Ерасыл', role: 'помощник редактора', testimony: ['Я ушёл в 15:00 и не возвращался.'] },
    { id: 'dana', name: 'Дана', role: 'корректор', testimony: ['В 16:05 я видела Ерасыла у кабинета.'] },
  ],
  culprit: 'erasyl',
  rubric: { criteria: ['Назван виновный', 'Названо противоречие', 'Есть опора на время', 'Вывод следует из улик'] },
});

const entry = (suspectId: string, text = 'Ерасыл говорит, что ушёл, а Дана видела его в 16:05.'): AnswerLogEntry => ({
  id: '00000000-0000-4000-8000-000000000001',
  taskId: task.id,
  packId: 'p',
  answer: { type: 'verdict', suspectId, text },
  answeredAt: '2026-11-26T10:00:00.000Z',
  mode: 'offline',
  localScore: null,
  status: 'pending',
});

describe('investigation grading', () => {
  it('gives zero for a wrong suspect without asking the AI', async () => {
    const ai = new MockAiClient();
    const out = await gradeOpenAnswer(entry('dana'), task, ai);
    expect(out).toMatchObject({ ok: true, attempts: 0, grade: { score: 0, errorType: 'wrong_suspect' } });
    expect(ai.calls).toHaveLength(0);
  });

  it('shows the AI every testimony and the named suspect, the student text as data', async () => {
    const ai = new MockAiClient();
    const out = await gradeOpenAnswer(entry('erasyl'), task, ai);
    expect(out.ok).toBe(true);
    const [system, user] = ai.calls[0]!;
    expect(system!.content).toContain('В 16:05 я видела Ерасыла у кабинета.');
    expect(system!.content).toContain('Я ушёл в 15:00');
    expect(JSON.parse(user!.content)).toEqual({ student_answer: 'Виновный: Ерасыл. Ерасыл говорит, что ушёл, а Дана видела его в 16:05.' });
  });

  it('refuses a plain text answer to an investigation', async () => {
    const plain = { ...entry('erasyl'), answer: { type: 'free_text' as const, text: 'Ерасыл' } };
    expect(await gradeOpenAnswer(plain, task, new MockAiClient())).toMatchObject({ ok: false, reason: 'invalid_input' });
  });
});
