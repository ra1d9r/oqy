import { isClosedTask, type AnswerLogEntry, type Lang, type ModuleName, type Review, type Task } from '@orleu/core';
import { zhumbakPack, zhumbaktarPack } from '../content/bundled';
import { openAnswerText } from './session';
import { zhumbakCases } from './zhumbak';

export type ZhType = 'case' | 'riddle' | 'hunt';
export type ZhStatus = 'new' | 'pending' | 'done' | 'locked';

export interface ZhItem {
  task: Task;
  type: ZhType;
  level: 1 | 2 | 3;
  status: ZhStatus;
  /** Where it opens: the old text case screen or a session with one task. */
  href: { pathname: '/case' | '/session'; params: Record<string, string> };
  score: number | null;
}

/** Hard investigations open after this many solved items of the subject. */
export const HARD_UNLOCK = 2;

export const levelOf = (difficulty: number): 1 | 2 | 3 => (difficulty < 0.4 ? 1 : difficulty < 0.7 ? 2 : 3);

const typeOf = (task: Task): ZhType =>
  task.format === 'riddle' ? 'riddle' : task.format === 'error_hunt' || task.format === 'math_find_error' ? 'hunt' : 'case';

/**
 * Жұмбақтар of a subject: investigations (the old text cases and the new
 * ones with testimonies), riddles and error hunts. Status from the log; a
 * hard investigation opens after HARD_UNLOCK solved items, so the first one
 * a student meets is not the hardest.
 */
export function zhumbaktar(studentId: string, lang: Lang, module: ModuleName, log: readonly AnswerLogEntry[], reviews: readonly Review[]): ZhItem[] {
  const library = zhumbaktarPack(studentId, lang);
  const graded = new Map(reviews.filter((r) => r.status === 'checked' && r.grade).map((r) => [r.entryId, r.grade!.score]));
  const items: ZhItem[] = library.tasks
    .filter((t) => t.module === module)
    .map((task) => {
      const entries = log.filter((e) => e.taskId === task.id && (isClosedTask(task) ? e.packId === library.id : openAnswerText(e.answer) !== null));
      const entry = entries[0];
      const score = entry ? (isClosedTask(task) ? entry.localScore : (graded.get(entry.id) ?? null)) : null;
      const status: ZhStatus = !entry ? 'new' : !isClosedTask(task) && score === null ? 'pending' : 'done';
      return { task, type: typeOf(task), level: levelOf(task.difficulty), status, score, href: { pathname: '/session', params: { mode: 'zh', id: task.id } } };
    });
  if (module === 'reading') {
    const old = zhumbakCases(zhumbakPack(studentId, lang).tasks, log, reviews);
    for (const c of old) {
      items.push({
        task: c.task,
        type: 'case',
        level: levelOf(c.task.difficulty),
        status: c.status === 'new' ? 'new' : c.status === 'pending' ? 'pending' : 'done',
        score: c.review?.score ?? null,
        href: { pathname: '/case', params: { id: c.task.id } },
      });
    }
  }
  const solved = items.filter((i) => i.status !== 'new').length;
  return items
    .map((i) => (i.task.format === 'investigation' && i.level === 3 && i.status === 'new' && solved < HARD_UNLOCK ? { ...i, status: 'locked' as const } : i))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.level - b.level);
}

const ORDER: Record<ZhStatus, number> = { new: 0, pending: 1, done: 2, locked: 3 };
