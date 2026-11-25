/**
 * Manual smoke test of the real AI client (not part of `npm test`).
 * Grades a canned answer to the sample zhumbak. Uses DeepSeek only when
 * DEEPSEEK_API_KEY is set in .env; otherwise the mock answers.
 */
import { randomUUID } from 'node:crypto';
import type { AnswerLogEntry } from '@orleu/core';
import { createAiClientFromEnv } from '../src/ai/deepseek';
import { gradeOpenAnswer } from '../src/ai/grade';
import { loadContent } from '../src/content';
import { loadDotEnv } from '../src/env';

loadDotEnv();
const task = loadContent().tasks.find((t) => t.format === 'zhumbak');
if (!task) throw new Error('no zhumbak in content');

const answer = process.argv[2] ?? 'Сомнение вызывают слова Армана, потому что в среду урока физкультуры не было — спортзал был закрыт.';
const entry: AnswerLogEntry = {
  id: randomUUID(),
  taskId: task.id,
  packId: 'ai-check',
  answer: { type: 'free_text', text: answer },
  answeredAt: new Date().toISOString(),
  mode: 'online',
  localScore: null,
  status: 'pending',
};

const { client, real } = createAiClientFromEnv();
console.log(real ? 'Клиент: DeepSeek' : 'Клиент: мок (DEEPSEEK_API_KEY не задан)');
const started = Date.now();
const outcome = await gradeOpenAnswer(entry, task, client);
console.log(JSON.stringify(outcome, null, 2));
console.log(`${Date.now() - started} мс`);
if (!outcome.ok) process.exitCode = 1;
