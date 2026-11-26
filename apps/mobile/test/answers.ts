import type { Answer, Task } from '@orleu/core';

/** The first option (or 0, or one mark) of a closed task: right or wrong, it does not matter here. */
export function anyAnswer(task: Task): Answer {
  if (task.format === 'numeric') return { type: 'number', value: 0 };
  if (task.format === 'error_hunt') return { type: 'error_set', locations: [task.options[0]!.id] };
  if (task.format === 'mcq_text' || task.format === 'who_said_what' || task.format === 'riddle') return { type: 'choice', optionId: task.options[0]!.id };
  if (task.format === 'find_error' || task.format === 'math_find_error') return { type: 'error_ref', location: task.options[0]!.id };
  if (task.format === 'order') return { type: 'sequence', ids: task.items.map((i) => i.id) };
  if (task.format === 'match') return { type: 'pairs', pairs: task.left.map((l, i) => ({ left: l.id, right: task.right[i]!.id })) };
  if (task.format === 'cloze') return { type: 'fill', values: Object.fromEntries(task.blanks.map((b) => [b.id, b.options[0]!])) };
  throw new Error(`${task.format} is open`);
}
