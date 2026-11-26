import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Task } from '@orleu/core';
import { DEFAULT_CONTENT_DIR, loadContent } from '../src/content';
import { TASK_FILES, buildVariantPrompt, formatTaskFile, idPrefix, nextId, parseDrafts, qualityProblems } from '../src/content-tools';

// The tools write drafts into the Russian base.
const { tasks: all, skills } = loadContent();
// Generated variants are reading tasks: the quality rules are checked on the reading base.
const tasks = all.filter((t) => t.lang === 'ru' && t.module === 'reading');
const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();
const bodies = new Set(tasks.map((t) => norm(t.body)));
const base = tasks.find((t) => t.id === 'ru.read.crit.006')!;

/** A valid variant of the base, as the model would send it (no id, no version). */
function variant(overrides: Record<string, unknown> = {}) {
  return {
    lang: 'ru',
    module: 'reading',
    format: 'mcq_text',
    skillIds: ['read.critical'],
    difficulty: 0.45,
    body: 'Объявление магазина: «Наш мёд выбирают 8 из 10 покупателей! С нашим мёдом вы не будете болеть всю зиму!»',
    question: 'Чего не хватает, чтобы поверить словам «8 из 10 покупателей»?',
    options: [
      { id: 'a', text: 'Не сказано, сколько стоит мёд.' },
      { id: 'b', text: 'Неизвестно, кого и сколько людей спрашивали.' },
      { id: 'c', text: 'Не указан цвет мёда.' },
      { id: 'd', text: 'Неизвестно, где стоит магазин.' },
    ],
    answerKey: 'b',
    explanation: 'Без сведений о том, кого и сколько человек опросили, число «8 из 10» ничего не доказывает.',
    ...overrides,
  };
}

describe('ids by the naming scheme', () => {
  it('gives the prefix by format and skill', () => {
    expect(idPrefix(base)).toBe('ru.read.crit');
    expect(idPrefix(tasks.find((t) => t.format === 'find_error')!)).toBe('ru.read.fe');
    expect(idPrefix(tasks.find((t) => t.format === 'who_said_what')!)).toBe('ru.read.who');
    expect(idPrefix(tasks.find((t) => t.format === 'zhumbak')!)).toBe('ru.read.zhumbak');
  });

  it('takes the next free number after the largest one', () => {
    const taken = new Set(tasks.map((t) => t.id));
    expect(nextId('ru.read.crit', taken)).toBe('ru.read.crit.011');
    expect(nextId('ru.read.new', new Set())).toBe('ru.read.new.001');
    expect(nextId('ru.read.x', new Set(['ru.read.x.001', 'ru.read.x.009', 'ru.read.xy.050']))).toBe('ru.read.x.010');
  });
});

describe('parseDrafts: nothing from the model is trusted as is', () => {
  it('accepts a valid variant and gives it a draft id and version 1', () => {
    const r = parseDrafts(JSON.stringify({ tasks: [variant({ id: 'evil.id', version: 99 })] }), base, bodies, 'draft.t');
    expect(r.rejected).toEqual([]);
    expect(r.accepted[0]).toMatchObject({ id: 'draft.t.1', version: 1, answerKey: 'b' });
  });

  it('rejects broken JSON, unknown fields, keys that are not options, another format or skill, and repeats', () => {
    expect(parseDrafts('не json', base, bodies, 'd').rejected[0]!.problems).toEqual(['ответ не JSON']);
    expect(parseDrafts('{"items": []}', base, bodies, 'd').rejected[0]!.problems).toEqual(['нет массива tasks']);
    const r = parseDrafts(
      JSON.stringify({
        tasks: [
          variant({ hint: 'лишнее поле' }),
          variant({ answerKey: 'z' }),
          variant({ skillIds: ['read.locate'] }),
          variant({ body: base.body }),
          variant({ options: [{ id: 'a', text: 'Да' }, { id: 'b', text: 'да' }, { id: 'c', text: 'Нет' }, { id: 'd', text: 'Не знаю' }], answerKey: 'c' }),
          variant({ body: 'А'.repeat(800) }),
        ],
      }),
      base,
      bodies,
      'd',
    );
    expect(r.accepted).toEqual([]);
    expect(r.rejected.map((x) => x.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(r.rejected[2]!.problems.join()).toMatch(/навыки/);
    expect(r.rejected[3]!.problems.join()).toMatch(/уже есть/);
    expect(r.rejected[4]!.problems.join()).toMatch(/повторяются/);
    expect(r.rejected[5]!.problems.join()).toMatch(/длиннее/);
  });

  it('does not accept the same new text twice in one reply', () => {
    const r = parseDrafts(JSON.stringify({ tasks: [variant(), variant()] }), base, bodies, 'd');
    expect(r.accepted).toHaveLength(1);
    expect(r.rejected[0]!.problems.join()).toMatch(/уже есть/);
  });
});

describe('quality rules match the base', () => {
  it('every task in the base passes them', () => {
    for (const t of tasks) {
      const others = new Set(tasks.filter((x) => x.id !== t.id).map((x) => norm(x.body)));
      expect(qualityProblems(t, others), t.id).toEqual([]);
    }
  });
});

describe('formatTaskFile keeps each file in its own style', () => {
  it('rewrites every content file byte for byte', () => {
    for (const file of Object.values(TASK_FILES)) {
      const raw = readFileSync(join(DEFAULT_CONTENT_DIR, 'tasks', file), 'utf8');
      expect(formatTaskFile(raw, z.array(Task).parse(JSON.parse(raw))), file).toBe(raw);
    }
  });
});

describe('buildVariantPrompt', () => {
  it('sends the example without its id and version and asks for the same skill', () => {
    const [system, user] = buildVariantPrompt(base, skills, 3);
    expect(user!.content).not.toContain(base.id);
    expect(JSON.parse(user!.content).example).not.toHaveProperty('version');
    expect(system!.content).toContain('Критическое чтение');
    expect(system!.content).toContain('3 новых заданий');
  });
});
