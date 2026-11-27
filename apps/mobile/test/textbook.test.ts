import { describe, expect, it } from 'vitest';
import { lessonFor, routeFor, textbookFor } from '../src/content/bundled';

describe('the textbook (stage 10)', () => {
  it('has a lesson for every step of every route, in both languages', () => {
    for (const module of ['reading', 'math'] as const) {
      for (const lang of ['ru', 'kk'] as const) {
        const book = textbookFor(module, lang);
        expect(book.module).toBe(module);
        expect(book.lang).toBe(lang);
        const steps = routeFor(module, lang).chapters.flatMap((c) => c.steps.map((s) => s.id));
        for (const id of steps) expect(lessonFor(module, lang, id), `${module}.${lang}.${id}`).toBeDefined();
        expect(book.lessons.map((l) => l.stepId).sort()).toEqual([...steps].sort());
      }
    }
  });

  it('is really translated: a Kazakh lesson differs from the Russian one', () => {
    for (const module of ['reading', 'math'] as const) {
      for (const l of textbookFor(module, 'ru').lessons) expect(lessonFor(module, 'kk', l.stepId)!.rule).not.toBe(l.rule);
    }
  });
});
