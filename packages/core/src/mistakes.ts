import { checkClosedAnswer } from './check';
import { isClosedTask, type Answer, type Task } from './contracts';

/**
 * One place where a closed answer went wrong, for the review at the end of a
 * step: what the student gave and what was right, in the task's own words.
 * `label` names the part (the left card of a pair, the blank's number); a
 * missing `given` means the part was left empty.
 */
export type Mistake =
  | { kind: 'choice' | 'number' | 'line'; given?: string; right: string }
  | { kind: 'missed'; right: string }
  | { kind: 'extra'; given: string }
  | { kind: 'order'; given: string[]; right: string[] }
  | { kind: 'pair' | 'blank'; label: string; given?: string; right: string };

const textOf = (options: readonly { id: string; text: string }[], id: string | undefined) => options.find((o) => o.id === id)?.text;
const num = (n: number) => String(n).replace('.', ',');

/**
 * Where a closed answer went wrong: nothing for a right answer or an open
 * task (the AI checks those). Pure, so the phone shows it offline.
 */
export function mistakesOf(task: Task, answer: Answer): Mistake[] {
  if (!isClosedTask(task) || answer.type === 'explanation') return [];
  let result;
  try {
    result = checkClosedAnswer(task, answer);
  } catch {
    return [];
  }
  if (result.correct) return [];
  switch (task.format) {
    case 'mcq_text':
    case 'who_said_what':
    case 'riddle':
      return [{ kind: 'choice', given: answer.type === 'choice' ? textOf(task.options, answer.optionId) : undefined, right: textOf(task.options, task.answerKey) ?? '' }];
    case 'find_error':
    case 'math_find_error':
      return [{ kind: 'line', given: answer.type === 'error_ref' ? textOf(task.options, answer.location) : undefined, right: textOf(task.options, task.errorLocation) ?? '' }];
    case 'numeric':
      return [{ kind: 'number', given: answer.type === 'number' ? `${num(answer.value)}${task.unit ? ` ${task.unit}` : ''}` : undefined, right: `${num(task.answer)}${task.unit ? ` ${task.unit}` : ''}` }];
    case 'error_hunt': {
      const marked = new Set(answer.type === 'error_set' ? answer.locations : []);
      const errors = new Set(task.errors.map((e) => e.id));
      return [
        ...task.errors.filter((e) => !marked.has(e.id)).map((e): Mistake => ({ kind: 'missed', right: textOf(task.options, e.id) ?? '' })),
        ...[...marked].filter((id) => !errors.has(id)).map((id): Mistake => ({ kind: 'extra', given: textOf(task.options, id) ?? '' })),
      ];
    }
    case 'order':
      return [{ kind: 'order', given: (answer.type === 'sequence' ? answer.ids : []).map((id) => textOf(task.items, id) ?? ''), right: task.answerOrder.map((id) => textOf(task.items, id) ?? '') }];
    case 'match': {
      const given = new Map((answer.type === 'pairs' ? answer.pairs : []).map((p) => [p.left, p.right]));
      // As in the check: a right card used for two pairs earns neither.
      const used = new Map<string, number>();
      for (const r of given.values()) used.set(r, (used.get(r) ?? 0) + 1);
      return task.pairs.flatMap((p): Mistake[] => {
        const id = given.get(p.left);
        const g = textOf(task.right, id);
        const right = textOf(task.right, p.right) ?? '';
        return g === right && used.get(id!) === 1 ? [] : [{ kind: 'pair', label: textOf(task.left, p.left) ?? '', given: g, right }];
      });
    }
    case 'cloze': {
      const values = answer.type === 'fill' ? answer.values : {};
      return task.blanks.flatMap((b, i): Mistake[] => (values[b.id] === b.answer ? [] : [{ kind: 'blank', label: String(i + 1), given: values[b.id] || undefined, right: b.answer }]));
    }
  }
}
