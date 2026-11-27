import type { ScoreResult } from './check';
import { isClosedTask, type Answer, type ClosedTask, type Task } from './contracts';
import { AGAIN, EASY, GOOD, HARD, type Rating } from './fsrs';
import { rightAnswerText } from './methods';

/**
 * Retrieval practice that counts (methods v2).
 *
 * Before the options appear the student writes the answer in their own
 * words. The words are compared with the right answer here, on the phone and
 * again on the server with the same function (the client's verdict is never
 * sent). Free recall is stronger evidence of memory than picking an option,
 * so the verdict decides the review rating that both schedulers take:
 *
 * | own words        | option          | rating      | SM-2 q |
 * |------------------|-----------------|-------------|--------|
 * | match            | right, no help  | Easy (4)    | 5      |
 * | near             | right           | Good (3)    | 4      |
 * | miss / empty     | right           | Hard (2)    | 3      |
 * | not asked        | right           | Good (3)    | 4      |
 * | any              | right with a hint or «угадываю» | Hard (2) | 3 |
 * | any              | wrong           | Again (1)   | 1      |
 *
 * Open answers by the AI score: 10 → Easy, 8–9 → Good, 6–7 → Hard, lower → Again.
 * Without recall or confidence this is exactly the old SM-2 quality.
 */

export type RecallVerdict = 'match' | 'near' | 'miss' | 'skipped';

export const RECALL = {
  /** Share of the right answer's words found in the student's own. */
  MATCH: 0.5,
  NEAR: 0.2,
  /** Letters a word is cut to: Russian and Kazakh endings and suffixes vary, the start stays. */
  STEM: 4,
  MAX_TEXT: 500,
} as const;

const STOP = new Set([
  // ru
  'это', 'что', 'как', 'так', 'там', 'тут', 'был', 'была', 'было', 'были', 'его', 'она', 'они', 'оно', 'для', 'при', 'про', 'над', 'под', 'или', 'ещё', 'еще', 'уже', 'все', 'всё', 'тоже', 'потому', 'чтобы', 'который', 'которая', 'которые', 'если', 'когда', 'только', 'нет',
  // kk
  'бұл', 'сол', 'мен', 'пен', 'бен', 'және', 'үшін', 'деп', 'еді', 'болды', 'бар', 'жоқ', 'оның', 'олар', 'бірақ', 'себебі',
]);

/** Significant words of a text: lowercase, letters and digits only, no short and stop words, cut to a stem. */
export function recallWords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/(\d),(\d)/g, '$1.$2')
    .split(/[^\p{L}\p{N}.]+/u)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length >= 3 || /^\d/.test(w))
    .filter((w) => !STOP.has(w));
  return new Set(words.map((w) => (/^\d/.test(w) ? w : w.slice(0, RECALL.STEM))));
}

const numbersIn = (text: string) => [...text.replace(/(\d),(\d)/g, '$1.$2').matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

/** How close the student's own words are to the right answer of a closed task. */
export function recallVerdict(task: ClosedTask, text: string | undefined): RecallVerdict {
  const own = (text ?? '').trim();
  if (!own) return 'skipped';
  if (task.format === 'numeric') {
    return numbersIn(own).some((n) => Math.abs(n - task.answer) <= task.tolerance + 1e-9) ? 'match' : 'miss';
  }
  const target = recallWords(rightAnswerText(task));
  if (target.size === 0) return 'skipped';
  const mine = recallWords(own);
  const hit = [...target].filter((w) => mine.has(w)).length / target.size;
  return hit >= RECALL.MATCH ? 'match' : hit >= RECALL.NEAR ? 'near' : 'miss';
}

/** The words the student wrote before the options, if this answer has them. */
export function recallTextOf(answer: Answer | null | undefined): string | undefined {
  return answer && (answer.type === 'choice' || answer.type === 'error_ref') ? answer.recall : undefined;
}

/** «Угадываю» said before answering. */
const guessed = (answer: Answer | null | undefined) => !!answer && 'confidence' in answer && answer.confidence === 'guess';

/** The review rating of one answer (see the table above). */
export function recallGrade(task: Task, answer: Answer | null | undefined, result: ScoreResult): Rating {
  const share = result.maxScore > 0 ? Math.max(0, Math.min(1, result.score / result.maxScore)) : 0;
  if (!isClosedTask(task)) {
    const score = Math.round(share * 10);
    return score >= 10 ? EASY : score >= 8 ? GOOD : score >= 6 ? HARD : AGAIN;
  }
  if (share < 1) return share >= 0.5 ? HARD : AGAIN;
  if ((answer && 'hintsUsed' in answer && answer.hintsUsed) || guessed(answer)) return HARD;
  const recall = recallTextOf(answer);
  if (recall === undefined) return GOOD;
  const verdict = recallVerdict(task, recall);
  return verdict === 'match' ? EASY : verdict === 'near' ? GOOD : HARD;
}

/** SM-2 quality of a rating: Again 1, Hard 3, Good 4, Easy 5. */
export const QUALITY_OF_RATING: Record<Rating, number> = { 1: 1, 2: 3, 3: 4, 4: 5 };
