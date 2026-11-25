import type { AiGrade, AiGradeReply, Rubric, Verdict } from './contracts';

const POINTS: Record<Verdict, number> = { met: 1, partial: 0.5, missing: 0 };

export const NOTE_CHARS = 240;

/** Full marks only when every criterion is met: with one partial, rounding must not reach 10. */
export function scoreFromVerdicts(verdicts: readonly Verdict[]): number {
  if (verdicts.length === 0) return 0;
  const sum = verdicts.reduce((acc, v) => acc + POINTS[v], 0);
  const score = Math.round((10 * sum) / verdicts.length);
  return verdicts.every((v) => v === 'met') ? 10 : Math.min(9, score);
}

const clip = (text: string) => (text.length > NOTE_CHARS ? `${text.slice(0, NOTE_CHARS - 1).trimEnd()}…` : text);

/**
 * Turns the model's verdicts into a grade. Code keeps the truth: exactly one
 * verdict per rubric criterion, the score is counted here, and an answer that
 * is not about the task gets 0 whatever the verdicts say. Returns null when
 * the reply does not match the rubric; it must not be applied then.
 */
export function gradeFromReply(reply: AiGradeReply, rubric: Rubric): AiGrade | null {
  const byIndex = new Map(reply.criteria.map((c) => [c.index, c]));
  // The same count and every index found: no repeats, no extras.
  if (reply.criteria.length !== rubric.criteria.length) return null;

  const criteria: NonNullable<AiGrade['criteria']> = [];
  for (const [i, text] of rubric.criteria.entries()) {
    const found = byIndex.get(i + 1);
    if (!found) return null;
    criteria.push({ text, verdict: reply.onTopic ? found.verdict : 'missing', note: clip(found.note) });
  }
  return {
    score: scoreFromVerdicts(criteria.map((c) => c.verdict)),
    errorType: reply.onTopic ? reply.errorType : 'off_topic',
    feedback: reply.feedback,
    criteria,
    ...(reply.nextStep ? { nextStep: clip(reply.nextStep) } : {}),
  };
}
