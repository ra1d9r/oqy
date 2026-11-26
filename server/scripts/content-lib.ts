/**
 * Shared I/O for the content scripts (development time only).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { FixedPackDefinition, Task } from '@orleu/core';
import type { AiClient, ChatMessage } from '../src/ai/client';
import { createAiClientFromEnv } from '../src/ai/deepseek';
import { withTimeout } from '../src/ai/grade';
import { DEFAULT_CONTENT_DIR } from '../src/content';
import { appendToTaskFile, blindVerdict, buildBlindPrompt, isBlindCheckable, taskFileOf, type BlindJudge, type BlindVerdict } from '../src/content-tools';
import { loadDotEnv } from '../src/env';

export function realClient(): AiClient {
  loadDotEnv();
  const { client, real } = createAiClientFromEnv();
  if (!real) {
    console.error('Нет DEEPSEEK_API_KEY в .env в корне репозитория. Без ключа скрипт не имеет смысла.');
    process.exit(2);
  }
  return client;
}

/** One model call with a timeout and one retry. */
export async function ask(client: AiClient, messages: ChatMessage[], maxTokens: number, timeoutMs = 120_000): Promise<string> {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await withTimeout(timeoutMs, (signal) => client.complete(messages, { signal, maxTokens }));
    } catch (err) {
      last = err;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/** Runs `fn` over items with at most `limit` at once, keeping the order of results. */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

/** The blind check of one task; tasks it does not apply to pass. */
export async function blindCheck(client: AiClient, task: Task, judge?: BlindJudge): Promise<BlindVerdict> {
  if (!isBlindCheckable(task)) return { ok: true, reason: '' };
  try {
    return blindVerdict(task, await ask(client, buildBlindPrompt(task, judge), 2_500), judge);
  } catch (err) {
    return { ok: false, reason: `слепое решение: ${(err as Error).message}` };
  }
}

/** Appends tasks to their content files (by language, subject and format). */
export function appendTasks(tasks: readonly Task[]): Map<string, string[]> {
  const byFile = new Map<string, Task[]>();
  for (const t of tasks) byFile.set(taskFileOf(t), [...(byFile.get(taskFileOf(t)) ?? []), t]);
  const written = new Map<string, string[]>();
  for (const [file, added] of byFile) {
    const full = join(DEFAULT_CONTENT_DIR, 'tasks', file);
    const raw = existsSync(full) ? readFileSync(full, 'utf8') : null;
    const next = appendToTaskFile(raw, added);
    z.array(Task).parse(JSON.parse(next));
    writeFileSync(full, next);
    written.set(file, added.map((t) => t.id));
  }
  return written;
}

/** Adds task ids to a fixed pack file, creating it when missing. */
export function addToPack(file: string, def: Omit<FixedPackDefinition, 'taskIds'>, ids: readonly string[]): void {
  const full = join(DEFAULT_CONTENT_DIR, 'packs', file);
  const current: FixedPackDefinition = existsSync(full) ? FixedPackDefinition.parse(JSON.parse(readFileSync(full, 'utf8'))) : { ...def, taskIds: [] };
  const taskIds = [...current.taskIds, ...ids.filter((id) => !current.taskIds.includes(id))];
  writeFileSync(full, JSON.stringify({ ...current, taskIds }, null, 2) + '\n');
}

export function writeReport(name: string, data: unknown): string {
  const dir = join(DEFAULT_CONTENT_DIR, 'drafts');
  const file = join(dir, `${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  return file;
}
