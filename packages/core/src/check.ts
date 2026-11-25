import { ANSWER_TYPE_BY_FORMAT, isClosedTask, type Answer, type Task } from './contracts';

export interface ScoreResult {
  score: number;
  maxScore: number;
}

export interface CheckResult extends ScoreResult {
  correct: boolean;
}

/** Closed tasks are worth one point: right or wrong. */
export const CLOSED_MAX_SCORE = 1;

export function answerMatchesTask(task: Task, answer: Answer): boolean {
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
      correct = answer.type === 'choice' && answer.optionId === task.answerKey;
      break;
    case 'find_error':
    case 'math_find_error':
      correct = answer.type === 'error_ref' && answer.location === task.errorLocation;
      break;
  }
  return { correct, score: correct ? CLOSED_MAX_SCORE : 0, maxScore: CLOSED_MAX_SCORE };
}
