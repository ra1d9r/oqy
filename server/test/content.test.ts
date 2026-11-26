import { describe, expect, it } from 'vitest';
import { Task, isClosedTask } from '@orleu/core';
import { loadContent } from '../src/content';

describe('content', () => {
  const { skills: allSkills, tasks: all, fixedPacks, routes } = loadContent();
  const tasks = all.filter((t) => t.lang === 'ru');
  /** The reading base: the rules below were set for it; maths has its own. */
  const skills = allSkills.filter((s) => s.module === 'reading');
  const mathSkills = allSkills.filter((s) => s.module === 'math');

  it('every task passes the Task schema', () => {
    for (const task of all) expect(Task.safeParse(task).success, task.id).toBe(true);
  });

  it('has enough mcq_text tasks per skill, spread over difficulty', () => {
    const mcq = tasks.filter((t) => t.format === 'mcq_text' && t.lang === 'ru');
    expect(mcq.length).toBeGreaterThanOrEqual(30);
    expect(skills.map((s) => s.id).sort()).toEqual(['read.comprehension', 'read.critical', 'read.locate']);
    expect(mathSkills.map((s) => s.id).sort()).toEqual(['math.data', 'math.equations', 'math.functions', 'math.percent']);
    for (const skill of skills) {
      const own = mcq.filter((t) => t.skillIds.includes(skill.id));
      expect(own.length, skill.id).toBeGreaterThanOrEqual(8);
      const d = own.map((t) => t.difficulty);
      expect(Math.min(...d), `${skill.id} has easy tasks`).toBeLessThanOrEqual(0.3);
      expect(Math.max(...d), `${skill.id} has hard tasks`).toBeGreaterThanOrEqual(0.75);
      expect(new Set(d).size, `${skill.id} difficulties`).toBeGreaterThanOrEqual(6);
    }
  });

  it('has every reading format several times and every skill in every closed format family', () => {
    const count = (f: string) => tasks.filter((t) => t.format === f).length;
    expect(count('find_error')).toBeGreaterThanOrEqual(6);
    expect(count('who_said_what')).toBeGreaterThanOrEqual(6);
    expect(count('zhumbak')).toBeGreaterThanOrEqual(5);
    expect(count('riddle')).toBeGreaterThanOrEqual(4);
    expect(count('error_hunt')).toBeGreaterThanOrEqual(2);
    expect(count('investigation')).toBeGreaterThanOrEqual(2);
    expect(count('numeric')).toBeGreaterThanOrEqual(15);
    expect(count('math_find_error')).toBeGreaterThanOrEqual(3);
    for (const s of skills) {
      expect(tasks.some((t) => t.format === 'find_error' && t.skillIds.includes(s.id)), `find_error ${s.id}`).toBe(true);
    }
  });

  it('spreads right answers over positions, so guessing one letter does not work', () => {
    for (const format of ['mcq_text', 'find_error', 'who_said_what'] as const) {
      const closed = tasks.filter((t) => t.format === format);
      const positions = closed.map((t) => {
        if (t.format === 'find_error' || t.format === 'math_find_error') return t.options.findIndex((o) => o.id === t.errorLocation);
        if (t.format === 'mcq_text' || t.format === 'who_said_what') return t.options.findIndex((o) => o.id === t.answerKey);
        return -1;
      });
      expect(new Set(positions).size, format).toBeGreaterThanOrEqual(3);
      const top = Math.max(...[0, 1, 2, 3, 4].map((p) => positions.filter((x) => x === p).length));
      expect(top / closed.length, `${format}: share of the most common position`).toBeLessThanOrEqual(0.45);
    }
  });

  it('keeps tasks readable and well-formed', () => {
    const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();
    const bodies = new Set<string>();
    for (const t of tasks) {
      // Language load: a reading task for grades 7–9 fits on one phone screen.
      expect(t.body.length, `${t.id} body length`).toBeLessThanOrEqual(700);
      expect(t.explanation.length, `${t.id} explanation`).toBeGreaterThanOrEqual(30);
      expect(bodies.has(norm(t.body)), `${t.id} repeats another body`).toBe(false);
      bodies.add(norm(t.body));
      expect(t.lang).toBe('ru');
      if ('options' in t) {
        const texts = t.options.map((o) => norm(o.text));
        expect(new Set(texts).size, `${t.id} options differ`).toBe(texts.length);
        if (t.format === 'mcq_text') expect(t.options, t.id).toHaveLength(4);
      }
    }
  });

  it('keeps ids in the naming scheme', () => {
    const scheme: Record<string, RegExp> = {
      mcq_text: /^ru\.(read\.(comp|loc|crit)|math\.(pct|eq|fn|dat))\.\d{3}$/,
      find_error: /^ru\.read\.fe\.\d{3}$/,
      who_said_what: /^ru\.read\.who\.\d{3}$/,
      zhumbak: /^ru\.read\.zhumbak\.\d{3}$/,
      numeric: /^ru\.math\.(pct|eq|fn|dat)\.\d{3}$/,
      math_find_error: /^ru\.math\.mfe\.\d{3}$/,
      riddle: /^ru\.(read|math)\.riddle\.\d{3}$/,
      error_hunt: /^ru\.read\.hunt\.\d{3}$/,
      investigation: /^ru\.read\.inv\.\d{3}$/,
    };
    const prefix: Record<string, string> = {
      comp: 'read.comprehension',
      loc: 'read.locate',
      crit: 'read.critical',
      pct: 'math.percent',
      eq: 'math.equations',
      fn: 'math.functions',
      dat: 'math.data',
    };
    for (const t of tasks) {
      expect(t.id, t.id).toMatch(scheme[t.format]!);
      if (t.format === 'mcq_text' || t.format === 'numeric') expect(t.skillIds[0], t.id).toBe(prefix[t.id.split('.')[2]!]);
      expect(t.module, t.id).toBe(t.id.startsWith('ru.math.') ? 'math' : 'reading');
    }
  });

  it('has zhumbaks with rubrics at different difficulties, covering every skill', () => {
    const zh = tasks.filter((t) => t.format === 'zhumbak');
    expect(zh.length).toBeGreaterThanOrEqual(6);
    for (const t of zh) expect(t.format === 'zhumbak' && t.rubric.criteria.length, t.id).toBeGreaterThan(0);
    expect(new Set(zh.map((t) => t.difficulty)).size).toBe(zh.length);
    for (const s of skills) expect(zh.some((t) => t.skillIds.includes(s.id)), s.id).toBe(true);
  });

  it('has a closed diagnostic: 8 reading tasks, then 4 maths ones, covering every skill', () => {
    const diag = fixedPacks.find((p) => p.id === 'diagnostic-ru-v1')!;
    expect(diag.taskIds).toHaveLength(12);
    const diagTasks = diag.taskIds.map((id) => tasks.find((t) => t.id === id)!);
    for (const t of diagTasks) expect(isClosedTask(t), t.id).toBe(true);
    for (const s of allSkills) expect(diagTasks.some((t) => t.skillIds.includes(s.id)), s.id).toBe(true);
    expect(diagTasks.slice(0, 8).every((t) => t.module === 'reading')).toBe(true);
    expect(new Set(diagTasks.slice(0, 8).map((t) => t.format))).toEqual(new Set(['mcq_text', 'who_said_what', 'find_error']));
  });

  it('has a reading and a maths route: 4 chapters of 3 steps, tasks of their subject, none from the diagnostic', () => {
    const diag = new Set(fixedPacks.find((p) => p.id === 'diagnostic-ru-v1')!.taskIds);
    const ruRoutes = routes.filter((r) => r.lang === 'ru');
    expect(ruRoutes.map((r) => r.module).sort()).toEqual(['math', 'reading']);
    const seen = new Set<string>();
    for (const route of ruRoutes) {
      expect(route.chapters, route.id).toHaveLength(4);
      for (const chapter of route.chapters) {
        expect(chapter.steps, chapter.id).toHaveLength(3);
        for (const step of chapter.steps) {
          for (const id of step.taskIds) {
            const task = tasks.find((t) => t.id === id);
            expect(task?.module, `${route.id}/${step.id}/${id}`).toBe(route.module);
            expect(diag.has(id), `${id} is in the diagnostic`).toBe(false);
            expect(seen.has(id), `${id} is in two steps`).toBe(false);
            seen.add(id);
          }
        }
      }
      const own = route.module === 'math' ? mathSkills : skills;
      const used = new Set(route.chapters.flatMap((c) => c.steps.flatMap((s) => s.taskIds)).flatMap((id) => tasks.find((t) => t.id === id)!.skillIds));
      for (const s of own) expect(used.has(s.id), `${route.id} trains ${s.id}`).toBe(true);
    }
  });

  it('has maths tasks with a sound key: right answers within the range a student can type', () => {
    for (const t of tasks) {
      if (t.format !== 'numeric') continue;
      expect(Math.abs(t.answer), t.id).toBeLessThan(10_000_000);
      expect(t.tolerance, t.id).toBeLessThan(Math.max(1, Math.abs(t.answer)) * 0.05);
    }
  });
});

describe('Kazakh content', () => {
  const { skills: allSkills, tasks: all, fixedPacks, routes } = loadContent();
  const skills = allSkills.filter((s) => s.module === 'reading');
  const kk = all.filter((t) => t.lang === 'kk');
  const ru = new Map(all.filter((t) => t.lang === 'ru').map((t) => [t.id, t]));
  const original = (id: string) => ru.get(id.replace(/^kk\./, 'ru.'));
  const keyOf = (t: (typeof all)[number]) => ('answerKey' in t ? t.answerKey : 'errorLocation' in t ? t.errorLocation : null);

  it('is a translation: same skills, difficulty, options and key as the Russian task with the same number', () => {
    expect(kk.length).toBeGreaterThanOrEqual(24);
    for (const t of kk) {
      const o = original(t.id);
      expect(o, t.id).toBeDefined();
      const facts = (x: (typeof all)[number]) => ({
        format: x.format,
        skillIds: x.skillIds,
        difficulty: x.difficulty,
        options: 'options' in x ? x.options.map((y) => y.id) : null,
        key: keyOf(x),
        criteria: 'rubric' in x ? x.rubric.criteria.length : null,
      });
      expect(facts(t), t.id).toEqual(facts(o!));
    }
  });

  it('is in Kazakh, with no Russian text left over', () => {
    for (const t of kk) {
      const text = [t.body, t.question, t.explanation, ...('options' in t ? t.options.map((o) => o.text) : 'rubric' in t ? t.rubric.criteria : [])].join(' ');
      expect(text, t.id).toMatch(/[әғқңөұүһі]/i);
      expect(text, t.id).not.toMatch(/(^|[\s«(])(что|это|как|его|она|они|или|если|потому|был|была|на)([\s,.»)]|$)/i);
      expect(t.body.length, t.id).toBeLessThanOrEqual(700);
    }
  });

  it('has every format and skill, and right answers in different places', () => {
    const formats = new Set(kk.map((t) => t.format));
    for (const f of ['mcq_text', 'find_error', 'who_said_what', 'zhumbak']) expect(formats.has(f as (typeof all)[number]['format']), f).toBe(true);
    for (const s of skills) expect(kk.filter((t) => t.skillIds.includes(s.id)).length, s.id).toBeGreaterThanOrEqual(5);
    for (const format of ['mcq_text', 'find_error', 'who_said_what']) {
      const places = kk.filter((t) => t.format === format).map((t) => ('options' in t ? t.options.findIndex((o) => o.id === keyOf(t)) : -1));
      expect(new Set(places).size, format).toBeGreaterThanOrEqual(3);
      expect(Math.max(...[0, 1, 2, 3].map((p) => places.filter((x) => x === p).length)) / places.length, format).toBeLessThanOrEqual(0.5);
    }
  });

  it('has its own diagnostic and library', () => {
    const of = (id: string) => fixedPacks.find((p) => p.id === id)!;
    // The reading part always matches; the maths part once the maths tasks are translated.
    const kkDiag = of('diagnostic-kk-v1').taskIds;
    expect([8, 12]).toContain(kkDiag.length);
    expect(kkDiag).toEqual(of('diagnostic-ru-v1').taskIds.slice(0, kkDiag.length).map((id) => id.replace(/^ru\./, 'kk.')));
    expect([...of('zhumbaktar-kk-v1').taskIds].sort()).toEqual(kk.filter((t) => t.format === 'zhumbak').map((t) => t.id).sort());
  });

  it('has a zhumbaktar library made of twins of the Russian one, when there is one', () => {
    const kkLib = fixedPacks.find((p) => p.id === 'zhumbaktar-kk-v2');
    if (!kkLib) return;
    const ruLib = new Set(fixedPacks.find((p) => p.id === 'zhumbaktar-ru-v2')!.taskIds);
    for (const id of kkLib.taskIds) expect(ruLib.has(id.replace(/^kk\./, 'ru.')), id).toBe(true);
  });

  it('has Kazakh routes that follow the Russian ones step by step', () => {
    for (const route of routes.filter((r) => r.lang === 'kk')) {
      const twin = routes.find((r) => r.lang === 'ru' && r.module === route.module)!;
      const ids = (r: typeof route) => r.chapters.map((c) => c.steps.map((s) => s.taskIds));
      expect(ids(route), route.id).toEqual(ids(twin).map((c) => c.map((s) => s.map((id) => id.replace(/^ru\./, 'kk.')))));
      for (const id of route.chapters.flatMap((c) => c.steps.flatMap((s) => s.taskIds))) expect(all.some((t) => t.id === id), id).toBe(true);
    }
  });
});
