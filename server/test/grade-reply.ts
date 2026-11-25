import type { AiGradeReply, Verdict } from '@orleu/core';

/** Half points that give this score for four criteria (as in the sample zhumbaks). */
const HALVES: Record<number, number> = { 0: 0, 1: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 6, 9: 7, 10: 8 };

export function verdictsFor(score: number): Verdict[] {
  let halves = HALVES[score];
  if (halves === undefined) throw new Error(`Four criteria cannot give ${score}`);
  return Array.from({ length: 4 }, () => {
    const take = Math.min(2, halves!);
    halves! -= take;
    return take === 2 ? 'met' : take === 1 ? 'partial' : 'missing';
  });
}

export function reply(verdicts: readonly Verdict[], patch: Partial<AiGradeReply> = {}): AiGradeReply {
  return {
    onTopic: true,
    criteria: verdicts.map((verdict, i) => ({ index: i + 1, verdict, note: `Пояснение ${i + 1}` })),
    errorType: 'none',
    feedback: 'Ты нашёл противоречие в словах Армана.',
    nextStep: 'Назови слова текста, на которые опираешься.',
    ...patch,
  };
}

/** A model reply that the code turns into this score. */
export const replyWithScore = (score: number, patch: Partial<AiGradeReply> = {}) => JSON.stringify(reply(verdictsFor(score), patch));
