import { ANSWER_TYPE_BY_FORMAT, isClosedTask, type Answer, type ClosedTask, type Task } from './contracts';

export interface ScoreResult {
  score: number;
  maxScore: number;
}

export interface CheckResult extends ScoreResult {
  correct: boolean;
}

/** Closed tasks are worth one point (right or wrong); an error hunt one per error. */
export const CLOSED_MAX_SCORE = 1;

export function maxScoreOf(task: Task): number {
  return task.format === 'error_hunt' ? task.errors.length : CLOSED_MAX_SCORE;
}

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
  }
  return { correct, score: correct ? CLOSED_MAX_SCORE : 0, maxScore: CLOSED_MAX_SCORE };
}
