import { ANSWER_TYPE_BY_FORMAT, isClosedTask, type Answer, type ClosedTask, type Task } from './contracts';

export interface ScoreResult {
  score: number;
  maxScore: number;
}

export interface CheckResult extends ScoreResult {
  correct: boolean;
}

/** Closed tasks are worth one point (right or wrong); an error hunt one per error; order, match and cloze one per part. */
export const CLOSED_MAX_SCORE = 1;

export function maxScoreOf(task: Task): number {
  switch (task.format) {
    case 'error_hunt':
      return task.errors.length;
    case 'order':
      return task.items.length - 1;
    case 'match':
      return task.pairs.length;
    case 'cloze':
      return task.blanks.length;
    default:
      return CLOSED_MAX_SCORE;
  }
}

/** Formats scored by parts: a partly right answer earns part of the points. */
export const PARTIAL_FORMATS = ['error_hunt', 'order', 'match', 'cloze'] as const;

/** A numeric answer within the tolerance; a tiny margin absorbs float noise (0.1 + 0.2). */
export function numberMatches(value: number, answer: number, tolerance: number): boolean {
  return Math.abs(value - answer) <= tolerance + 1e-9;
}

/** The right answer of a closed task: for demos, tests and the "show answer" of practice. */
export function correctAnswerOf(task: ClosedTask): Answer {
  switch (task.format) {
    case 'mcq_text':
    case 'who_said_what':
    case 'riddle':
      return { type: 'choice', optionId: task.answerKey };
    case 'find_error':
    case 'math_find_error':
      return { type: 'error_ref', location: task.errorLocation };
    case 'numeric':
      return { type: 'number', value: task.answer };
    case 'error_hunt':
      return { type: 'error_set', locations: task.errors.map((e) => e.id) };
    case 'order':
      return { type: 'sequence', ids: [...task.answerOrder] };
    case 'match':
      return { type: 'pairs', pairs: task.pairs.map((p) => ({ ...p })) };
    case 'cloze':
      return { type: 'fill', values: Object.fromEntries(task.blanks.map((b) => [b.id, b.answer])) };
  }
}

/**
 * Errors of a hunt the student actually found: marked and real. The score is
 * this minus the wrong marks, so «found» is shown separately from the score.
 */
export function errorsFound(task: Task, answer: Answer | null | undefined): number {
  if (task.format !== 'error_hunt' || answer?.type !== 'error_set') return 0;
  const errors = new Set(task.errors.map((e) => e.id));
  return new Set(answer.locations.filter((id) => errors.has(id))).size;
}

export function answerMatchesTask(task: Task, answer: Answer): boolean {
  // An explanation («почему?») belongs to a closed task.
  if (answer.type === 'explanation') return isClosedTask(task);
  return ANSWER_TYPE_BY_FORMAT[task.format] === answer.type;
}

/**
 * Checks a closed-task answer against the key stored in the task.
 * Throws on open tasks or on an answer of the wrong type: both are
 * programming errors that callers must rule out first.
 */
export function checkClosedAnswer(task: Task, answer: Answer): CheckResult {
  if (!isClosedTask(task)) {
    throw new Error(`Task ${task.id} (${task.format}) is open and cannot be checked by code`);
  }
  if (!answerMatchesTask(task, answer)) {
    throw new Error(`Answer type ${answer.type} does not fit task format ${task.format}`);
  }

  let correct: boolean;
  switch (task.format) {
    case 'mcq_text':
    case 'who_said_what':
    case 'riddle':
      correct = answer.type === 'choice' && answer.optionId === task.answerKey;
      break;
    case 'find_error':
    case 'math_find_error':
      correct = answer.type === 'error_ref' && answer.location === task.errorLocation;
      break;
    case 'numeric':
      correct = answer.type === 'number' && numberMatches(answer.value, task.answer, task.tolerance);
      break;
    case 'error_hunt': {
      // One point per error found, minus one per right sentence marked wrong: marking everything scores nothing.
      const marked = new Set(answer.type === 'error_set' ? answer.locations : []);
      const errors = new Set(task.errors.map((e) => e.id));
      const hits = [...marked].filter((id) => errors.has(id)).length;
      const misses = marked.size - hits;
      return { correct: hits === errors.size && misses === 0, score: Math.max(0, hits - misses), maxScore: errors.size };
    }
    case 'order': {
      // A point per neighbour pair in the right order: one swap of two items loses two points, not all.
      const ids = answer.type === 'sequence' ? answer.ids : [];
      const next = new Map(task.answerOrder.slice(0, -1).map((id, i) => [id, task.answerOrder[i + 1]!]));
      const valid = ids.length === task.items.length && new Set(ids).size === ids.length && ids.every((id) => next.has(id) || id === task.answerOrder.at(-1));
      const score = valid ? ids.slice(0, -1).filter((id, i) => next.get(id) === ids[i + 1]).length : 0;
      const max = task.items.length - 1;
      return { correct: score === max, score, maxScore: max };
    }
    case 'match': {
      const given = new Map((answer.type === 'pairs' ? answer.pairs : []).map((p) => [p.left, p.right]));
      // A right option used twice cannot earn both points.
      const used = new Map<string, number>();
      for (const r of given.values()) used.set(r, (used.get(r) ?? 0) + 1);
      // Cards with the same text («Факт», «Факт») are interchangeable: a pair is right by the text it shows.
      const textOf = (id: string | undefined) => task.right.find((r) => r.id === id)?.text;
      const score = task.pairs.filter((p) => {
        const g = given.get(p.left);
        return g !== undefined && textOf(g) === textOf(p.right) && used.get(g) === 1;
      }).length;
      return { correct: score === task.pairs.length, score, maxScore: task.pairs.length };
    }
    case 'cloze': {
      const values = answer.type === 'fill' ? answer.values : {};
      const score = task.blanks.filter((b) => values[b.id] === b.answer).length;
      return { correct: score === task.blanks.length, score, maxScore: task.blanks.length };
    }
  }
  return { correct, score: correct ? CLOSED_MAX_SCORE : 0, maxScore: CLOSED_MAX_SCORE };
}
