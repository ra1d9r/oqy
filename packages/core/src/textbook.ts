import { z } from 'zod';
import { Id, Lang, ModuleName } from './contracts';

/**
 * The textbook (stage 10): theory for every step of a route, no tasks. A
 * lesson is short on purpose: the rule, how to act (2–4 moves), one worked
 * example with its answer, and the usual trap. Keyed by the route step, so
 * the textbook follows the same chapters as the route.
 */
export const TextbookLesson = z.strictObject({
  stepId: Id,
  rule: z.string().min(1).max(400),
  how: z.array(z.string().min(1).max(200)).min(2).max(4),
  example: z.strictObject({ question: z.string().min(1).max(300), answer: z.string().min(1).max(300) }),
  trap: z.string().min(1).max(300),
});
export type TextbookLesson = z.infer<typeof TextbookLesson>;

export const Textbook = z
  .strictObject({ module: ModuleName, lang: Lang, lessons: z.array(TextbookLesson).min(1) })
  .refine((b) => new Set(b.lessons.map((l) => l.stepId)).size === b.lessons.length, { message: 'one lesson per step', path: ['lessons'] });
export type Textbook = z.infer<typeof Textbook>;
