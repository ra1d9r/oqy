import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Task } from '@orleu/core';
import { DEFAULT_CONTENT_DIR, loadContent } from '../src/content';
import {
  TASK_FILES,
  appendToTaskFile,
  blindVerdict,
  buildBlindPrompt,
  buildVariantPrompt,
  clampToBand,
  formatTaskFile,
  idPrefix,
  nextId,
  parseDrafts,
  parseTranslation,
  qualityProblems,
  taskFileOf,
} from '../src/content-tools';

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
    const max = Math.max(...[...taken].filter((id) => id.startsWith('ru.read.crit.')).map((id) => Number(id.slice(-3))));
    expect(nextId('ru.read.crit', taken)).toBe(`ru.read.crit.${String(max + 1).padStart(3, '0')}`);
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

describe('the whole base: maths, zhumbaktar formats, Kazakh', () => {
  const math = all.find((t) => t.id === 'ru.math.pct.001')!;
  const mfe = all.find((t) => t.id === 'ru.math.mfe.001')!;
  const inv = all.find((t) => t.id === 'ru.read.inv.001')!;

  it('names ids and files for every subject, format and language', () => {
    expect(idPrefix(math)).toBe('ru.math.pct');
    expect(idPrefix(mfe)).toBe('ru.math.mfe');
    expect(idPrefix(inv)).toBe('ru.read.inv');
    expect(idPrefix({ ...math, lang: 'kk' })).toBe('kk.math.pct');
    expect(taskFileOf(math)).toBe('math.ru.json');
    expect(taskFileOf({ ...inv, lang: 'kk' })).toBe('reading.zhumbaktar.kk.json');
    expect(taskFileOf(base)).toBe('reading.mcq_text.ru.json');
  });

  it('keeps difficulty inside the level on the 0.05 grid', () => {
    expect(clampToBand(0.62, 'base')).toBe(0.35);
    expect(clampToBand(0.52, 'mid')).toBe(0.5);
    expect(clampToBand(0.99, 'high')).toBe(0.95);
  });

  it('rejects numeric answers a student cannot type exactly', () => {
    const bad = (o: Record<string, unknown>) => qualityProblems(Task.parse({ ...math, ...o }), new Set()).join();
    expect(bad({ answer: 1411.7647, tolerance: 1 })).toMatch(/тремя знаками/);
    expect(bad({ answer: 1412, tolerance: 14 })).toMatch(/допуск у целого/);
    expect(bad({ answer: 0 })).toMatch(/ноль/);
    expect(bad({})).toBe('');
  });
});

describe('blind check: the model answers without the key', () => {
  const math = all.find((t) => t.id === 'ru.math.pct.001')!;
  const reply = (o: Record<string, unknown>) => JSON.stringify({ reasoning: '…', unique: true, issue: '', ...o });

  it('shows the student view only: no key, no explanation', () => {
    const user = JSON.parse(buildBlindPrompt(base)[1]!.content);
    expect(user).not.toHaveProperty('answerKey');
    expect(user).not.toHaveProperty('explanation');
    expect(user.options).toHaveLength(4);
  });

  it('passes the same answer and fails another, an ambiguous task or a broken reply', () => {
    expect(blindVerdict(base, reply({ answer: (base as { answerKey: string }).answerKey })).ok).toBe(true);
    expect(blindVerdict(base, reply({ answer: 'zz' })).ok).toBe(false);
    expect(blindVerdict(base, reply({ answer: (base as { answerKey: string }).answerKey, unique: false, issue: 'два ответа' })).reason).toMatch(/неоднозначно/);
    expect(blindVerdict(base, 'не json').ok).toBe(false);
    expect(blindVerdict(math, reply({ answer: '10' })).ok).toBe(true);
    expect(blindVerdict(math, reply({ answer: 11 })).ok).toBe(false);
  });

  it('with a judge, fails a task off the skill or two levels off', () => {
    const key = (base as { answerKey: string }).answerKey;
    const judge = { skill: 'Критическое чтение', band: 'base' as const };
    expect(blindVerdict(base, reply({ answer: key, skillFit: true, level: 'mid' }), judge).ok).toBe(true);
    expect(blindVerdict(base, reply({ answer: key, skillFit: false, level: 'base' }), judge).reason).toMatch(/навык/);
    expect(blindVerdict(base, reply({ answer: key, skillFit: true, level: 'high' }), judge).reason).toMatch(/уровень/);
  });
});

describe('translation keeps the structure of the original', () => {
  const ru = all.find((t) => t.id === 'ru.math.pct.001')!;
  const kkText = {
    body: '8 «А» сыныбында 25 оқушы бар. Олардың 40 %-ы робототехника үйірмесіне барады.',
    question: 'Үйірмеге неше оқушы барады?',
    explanation: '40 % — бүтіннің 0,4 бөлігі. 25 × 0,4 = 10 оқушы.',
    unit: 'адам',
  };

  it('takes ids, key and numbers from the original and only the text from the model', () => {
    const { task, problems } = parseTranslation(JSON.stringify({ task: { ...kkText, answer: 999, lang: 'ru', id: 'x' } }), ru);
    expect(problems).toEqual([]);
    expect(task).toMatchObject({ id: 'kk.math.pct.001', lang: 'kk', answer: 10, skillIds: ru.skillIds, difficulty: ru.difficulty });
  });

  it('rejects changed numbers and Russian left in the text', () => {
    expect(parseTranslation(JSON.stringify({ task: { ...kkText, body: kkText.body.replace('25', '30') } }), ru).problems.join()).toMatch(/числа/);
    expect(parseTranslation(JSON.stringify({ task: { ...kkText, question: 'Сколько учеников ходят на кружок?' } }), ru).problems.join()).toMatch(/казахских|русское/);
  });
});

describe('appendToTaskFile', () => {
  it('adds tasks at the end without touching the text already there', () => {
    const raw = readFileSync(join(DEFAULT_CONTENT_DIR, 'tasks', TASK_FILES.find_error), 'utf8');
    const added = { ...base, id: 'ru.read.crit.999' } as Task;
    const next = appendToTaskFile(raw, [added]);
    expect(next.startsWith(raw.slice(0, raw.lastIndexOf(']')).trimEnd())).toBe(true);
    expect(z.array(Task).parse(JSON.parse(next)).at(-1)!.id).toBe('ru.read.crit.999');
    expect(JSON.parse(appendToTaskFile(null, [added]))).toHaveLength(1);
  });
});

describe('removeFromTaskFile', () => {
  it('removes a task in the middle, at the end and in compact files, keeping the rest byte for byte', async () => {
    const { removeFromTaskFile } = await import('../src/content-tools');
    for (const file of ['reading.find_error.ru.json', 'reading.zhumbaktar.ru.json']) {
      const raw = readFileSync(join(DEFAULT_CONTENT_DIR, 'tasks', file), 'utf8');
      const list = z.array(Task).parse(JSON.parse(raw));
      for (const victim of [list[1]!, list.at(-1)!]) {
        const next = removeFromTaskFile(raw, victim.id)!;
        expect(JSON.parse(next).map((t: Task) => t.id)).toEqual(list.filter((t) => t.id !== victim.id).map((t) => t.id));
        expect(appendToTaskFile(next, [victim]).length).toBeGreaterThan(next.length);
      }
      expect(removeFromTaskFile(raw, 'no.such.id')).toBeNull();
    }
  });
});

describe('sameNumbers', () => {
  it('lets small numbers become words, nothing else', async () => {
    const { sameNumbers } = await import('../src/content-tools');
    expect(sameNumbers(['5', '6', '64'], ['64'])).toBe(true);
    expect(sameNumbers(['25', '40'], ['40'])).toBe(false);
    expect(sameNumbers(['25'], ['25', '30'])).toBe(false);
    expect(sameNumbers(['25', '25'], ['25', '25'])).toBe(true);
  });
});
