import type { AnswerLogEntry, Review, Task } from '@orleu/core';
import { aiReviews, openAnswerText, type AiReviewView } from './session';

export type CaseStatus = 'new' | 'pending' | 'graded';

export interface CaseView {
  task: Task;
  /** Place in the library, from 1. */
  number: number;
  status: CaseStatus;
  /** The student's answer, from the library or from a lesson. */
  answer: string | null;
  review: AiReviewView | null;
}

/** The library with the state of every case. A case solved in a lesson is solved here too. */
export function zhumbakCases(tasks: readonly Task[], log: readonly AnswerLogEntry[], reviews: readonly Review[]): CaseView[] {
  const graded = new Map(aiReviews(log, reviews, Infinity, ['open']).map((r) => [r.entryId, r]));
  return tasks.map((task, i) => {
    const entries = log.filter((e) => e.taskId === task.id && openAnswerText(e.answer) !== null);
    const entry = entries.find((e) => graded.has(e.id)) ?? entries[0];
    const review = entry ? graded.get(entry.id) ?? null : null;
    return {
      task,
      number: i + 1,
      status: review ? 'graded' : entry ? 'pending' : 'new',
      answer: entry ? openAnswerText(entry.answer) : null,
      review,
    };
  });
}

const ORDER: Record<CaseStatus, number> = { new: 0, pending: 1, graded: 2 };

/** What to do first: new cases, then those waiting for the AI, then the solved ones. */
export const byStatus = (a: CaseView, b: CaseView) => ORDER[a.status] - ORDER[b.status] || a.number - b.number;
