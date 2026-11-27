import { isClosedTask, type AnswerLogEntry, type ClosedTask, type ModuleName, type OpenTask, type Review, type Skill, type Task } from './contracts';
import { correctAnswerOf, maxScoreOf } from './check';
import { recallTextOf, recallVerdict } from './recall';
import { localDay, type DayNumber, type DayOf } from './stats';

/**
 * Learning methods on top of the models (stage «методики»):
 *
 * - BKT (Bayesian Knowledge Tracing): the chance a topic is known, with the
 *   chance to guess and to slip. Next to the rate (knowledge.ts), not instead.
 * - Self-explanation: after a right closed answer, sometimes «почему?»; the AI
 *   checks the reasoning, and BKT uses it to tell knowing from guessing.
 * - Scaffolding and fading: riddle hints shrink as the topic rate grows.
 * - Worked examples: a solved task before the first task of a new topic.
 */

export const isExplanation = (e: Pick<AnswerLogEntry, 'answer'>) => e.answer.type === 'explanation';

// ---------------------------------------------------------------------------
// BKT
// ---------------------------------------------------------------------------

/**
 * Classic BKT (Corbett & Anderson). Per topic P(L) = the student knows it.
 * For each answer, with guess G and slip S:
 *   right: P = P(1−S) / (P(1−S) + (1−P)G)
 *   wrong: P = P·S / (P·S + (1−P)(1−G))
 * then learning: P = P + (1−P)·T.
 * G is the task's own chance to guess (1 / options for a choice, almost 0
 * for a number). A right answer whose «почему?» the AI accepted is not a
 * guess (G → GUESS_CONFIRMED); a weak explanation makes it doubtful
 * (G → at least GUESS_DOUBTFUL).
 */
export const BKT = {
  P_INIT: 0.25,
  P_TRANSIT: 0.1,
  SLIP: 0.1,
  MASTERED: 0.95,
  GUESS_CONFIRMED: 0.02,
  GUESS_DOUBTFUL: 0.6,
  /** AI score out of 10 from which an explanation (or an open answer) counts as right. */
  GOOD_SCORE: 6,
  WEAK_SCORE: 4,
  /**
   * Start from the level check: P(L) = 0,25 + 0,6 · share right, within
   * 0,1..0,85. A level check all right lands in «almost known» (≥ 0,8), not
   * yet mastered: a dozen tasks are not proof.
   */
  DIAG_BASE: 0.25,
  DIAG_SPAN: 0.6,
  DIAG_MIN: 0.1,
  DIAG_MAX: 0.85,
  /** From here a topic is «almost known»: the lesson trains it after the ones not known yet. */
  ALMOST: 0.8,
  /** «Not sure yet» zone: the reasoning tells the most here, so «почему?» is asked more often. */
  UNSURE_FROM: 0.4,
  UNSURE_TO: 0.8,
} as const;

/** Order of topics in the lesson: 0 — not known yet (or unknown), 1 — almost known, 2 — mastered. */
export function bktRank(pKnown: number | undefined): 0 | 1 | 2 {
  if (pKnown === undefined || pKnown < BKT.ALMOST) return 0;
  return pKnown >= BKT.MASTERED ? 2 : 1;
}

const unsure = (pKnown: number | undefined) => pKnown !== undefined && pKnown >= BKT.UNSURE_FROM && pKnown <= BKT.UNSURE_TO;

/** The chance to get a task right without knowing: by its format and number of options. */
export function guessOf(task: Task): number {
  switch (task.format) {
    case 'mcq_text':
    case 'who_said_what':
    case 'riddle':
    case 'find_error':
    case 'math_find_error':
      return Math.min(0.5, 1 / Math.max(2, task.options.length));
    case 'numeric':
      return 0.02;
    case 'error_hunt':
      return 0.05;
    case 'order':
    case 'match': {
      // Guessing a whole order or every pair at once: 1 / n!.
      const n = task.format === 'order' ? task.items.length : task.pairs.length;
      let f = 1;
      for (let i = 2; i <= n; i++) f *= i;
      return Math.max(0.02, 1 / f);
    }
    case 'cloze':
      return Math.max(0.02, task.blanks.reduce((p, b) => p / b.options.length, 1));
    default:
      return 0.05;
  }
}

export interface TopicBkt {
  skillId: string;
  module: ModuleName;
  /** P(L), 0..1. */
  pKnown: number;
  mastered: boolean;
  observations: number;
}

export interface BktInput {
  log: readonly AnswerLogEntry[];
  reviews: readonly Review[];
  skills: readonly Skill[];
  taskOf: (taskId: string) => Task | undefined;
  today: DayNumber;
  dayOf?: DayOf;
  /** Answers from these packs set the starting P(L) of a topic instead of updating it. */
  isDiagnostic?: (packId: string) => boolean;
}

export function bktOf(input: BktInput): TopicBkt[] {
  const { log, reviews, skills, taskOf, today, dayOf = localDay } = input;
  const scores = new Map(reviews.flatMap((r) => (r.status === 'checked' && r.grade ? [[r.entryId, r.grade.score] as const] : [])));
  // AI score of the «почему?» given to an answer, by that answer's id.
  const explained = new Map<string, number>();
  for (const e of log) {
    if (e.answer.type !== 'explanation') continue;
    const score = scores.get(e.id);
    if (score !== undefined) explained.set(e.answer.entryId, score);
  }
  const p = new Map(skills.map((s) => [s.id, { pKnown: BKT.P_INIT as number, observations: 0 }]));
  const ordered = [...log].sort((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt) || (a.id < b.id ? -1 : 1));
  // The level check sets where each topic starts: a share right moves the prior, it is not a series of guesses.
  const diag = new Map<string, { right: number; total: number }>();
  for (const e of ordered) {
    if (!input.isDiagnostic?.(e.packId) || isExplanation(e) || e.localScore === null || dayOf(new Date(e.answeredAt)) > today) continue;
    const task = taskOf(e.taskId);
    if (!task) continue;
    const right = e.localScore / Math.max(1, maxScoreOf(task)) >= (task.format === 'error_hunt' ? 0.5 : 1);
    for (const skillId of new Set(task.skillIds)) {
      const d = diag.get(skillId) ?? { right: 0, total: 0 };
      diag.set(skillId, { right: d.right + (right ? 1 : 0), total: d.total + 1 });
    }
  }
  for (const [skillId, d] of diag) {
    const state = p.get(skillId);
    if (state) state.pKnown = Math.min(BKT.DIAG_MAX, Math.max(BKT.DIAG_MIN, BKT.DIAG_BASE + BKT.DIAG_SPAN * (d.right / d.total)));
  }
  for (const e of ordered) {
    if (isExplanation(e) || dayOf(new Date(e.answeredAt)) > today || input.isDiagnostic?.(e.packId)) continue;
    const task = taskOf(e.taskId);
    if (!task) continue;
    let right: boolean;
    let guess = guessOf(task);
    if (e.localScore !== null) {
      const share = e.localScore / Math.max(1, maxScoreOf(task));
      right = task.format === 'error_hunt' ? share >= 0.5 : share >= 1;
      const why = explained.get(e.id);
      if (right && why !== undefined) guess = why >= BKT.GOOD_SCORE ? BKT.GUESS_CONFIRMED : why < BKT.WEAK_SCORE ? Math.max(guess, BKT.GUESS_DOUBTFUL) : guess;
      // Recalled in own words before the options: not a guess. «Угадываю»: barely evidence.
      if (right && isClosedTask(task) && recallVerdict(task, recallTextOf(e.answer)) === 'match') guess = BKT.GUESS_CONFIRMED;
      if (right && 'confidence' in e.answer && e.answer.confidence === 'guess') guess = Math.max(guess, BKT.GUESS_DOUBTFUL);
      // A strategy hint helped (methods M7): weaker evidence that the topic is known.
      if (right && (e.answer.type === 'number' || e.answer.type === 'error_ref') && e.answer.hintsUsed) guess = Math.max(guess, 0.3);
    } else {
      const score = scores.get(e.id);
      if (score === undefined) continue;
      right = score >= BKT.GOOD_SCORE;
    }
    for (const skillId of new Set(task.skillIds)) {
      const state = p.get(skillId);
      if (!state) continue;
      const k = state.pKnown;
      const s = BKT.SLIP;
      const posterior = right ? (k * (1 - s)) / (k * (1 - s) + (1 - k) * guess) : (k * s) / (k * s + (1 - k) * (1 - guess));
      state.pKnown = posterior + (1 - posterior) * BKT.P_TRANSIT;
      state.observations += 1;
    }
  }
  return skills.map((s) => {
    const state = p.get(s.id)!;
    return { skillId: s.id, module: s.module, pKnown: state.pKnown, mastered: state.pKnown >= BKT.MASTERED, observations: state.observations };
  });
}

// ---------------------------------------------------------------------------
// Self-explanation («почему?»)
// ---------------------------------------------------------------------------

/**
 * Asked now and then, not after every answer, so it does not tire: more often
 * where a guess is easy (a choice of few options). Decided from the answer's
 * id, so the same answer always gets the same decision, on any device.
 */
export const WHY = { CHANCE_GUESSABLE: 0.3, CHANCE_OTHER: 0.15, GUESSABLE_FROM: 0.2, CHANCE_MAX: 0.45 } as const;

/** 0..1 from a string (FNV-1a, then the MurmurHash3 finalizer so similar ids spread evenly), stable across devices. */
export function unitHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 0x1_0000_0000;
}

export function shouldAskWhy(entryId: string, task: Task, right: boolean, pKnown?: number): boolean {
  if (!right || !isClosedTask(task)) return false;
  const base = guessOf(task) >= WHY.GUESSABLE_FROM ? WHY.CHANCE_GUESSABLE : WHY.CHANCE_OTHER;
  // Where BKT is not sure yet, the reasoning tells the most: ask more; on a mastered topic, less.
  const chance = unsure(pKnown) ? Math.min(WHY.CHANCE_MAX, base * 1.5) : bktRank(pKnown) === 2 ? base * 0.5 : base;
  return unitHash(`why:${entryId}`) < chance;
}

/** The right answer of a closed task in words (for the explanation prompt and the worked example). */
export function rightAnswerText(task: ClosedTask): string {
  const answer = correctAnswerOf(task);
  switch (answer.type) {
    case 'choice':
    case 'error_ref': {
      const id = answer.type === 'choice' ? answer.optionId : answer.location;
      return 'options' in task ? (task.options.find((o) => o.id === id)?.text ?? id) : id;
    }
    case 'number':
      return `${String(answer.value).replace('.', ',')}${task.format === 'numeric' && task.unit ? ` ${task.unit}` : ''}`;
    case 'error_set':
      return 'options' in task ? answer.locations.map((id) => task.options.find((o) => o.id === id)?.text ?? id).join(' / ') : '';
    case 'sequence':
      return task.format === 'order' ? answer.ids.map((id) => task.items.find((i) => i.id === id)?.text ?? id).join(' → ') : '';
    case 'pairs':
      return task.format === 'match'
        ? answer.pairs.map((p) => `${task.left.find((l) => l.id === p.left)?.text ?? p.left} — ${task.right.find((r) => r.id === p.right)?.text ?? p.right}`).join('; ')
        : '';
    case 'fill':
      return task.format === 'cloze' ? fillBlanks(task.body, answer.values) : '';
    default:
      return '';
  }
}

/**
 * The closed task seen as an open one, so the usual AI grader checks the
 * explanation with its own rubric: agrees with the right answer, rests on the
 * text or the data, said in the student's own words.
 */
export function explanationTask(task: ClosedTask): OpenTask {
  const kk = task.lang === 'kk';
  const right = rightAnswerText(task);
  const body = task.format === 'riddle' ? [task.body, ...task.facts.map((f, i) => `${i + 1}. ${f}`)].join('\n') : task.body;
  return {
    id: task.id,
    lang: task.lang,
    module: task.module,
    skillIds: task.skillIds,
    difficulty: task.difficulty,
    version: task.version,
    format: 'zhumbak',
    body,
    question: kk
      ? `${task.question} Дұрыс жауап: «${right}». Неліктен дәл осы жауап дұрыс? Мәтіннен немесе деректерден дәлел келтір.`
      : `${task.question} Верный ответ: «${right}». Почему верен именно он? Объясни с опорой на текст или данные.`,
    explanation: task.explanation,
    rubric: {
      criteria: kk
        ? ['Түсіндірме дұрыс жауаппен сәйкес келеді', 'Мәтіннен немесе деректерден нақты дәлел бар', 'Өз сөзімен, жауапты қайталамай түсіндірілген']
        : ['Объяснение согласуется с верным ответом', 'Есть конкретная опора на текст или данные задачи', 'Объяснено своими словами, а не повтором ответа'],
    },
  } as OpenTask;
}

// ---------------------------------------------------------------------------
// Scaffolding and fading
// ---------------------------------------------------------------------------

/**
 * Hints a riddle offers, by the topic rate: all of them while the topic is
 * new or weak, then fewer, none once it is strong. The rate is the one of
 * the knowledge model (0..100), null before any answer.
 */
export function hintsAllowed(totalHints: number, ratePct: number | null): number {
  if (ratePct === null || ratePct < 40) return totalHints;
  if (ratePct < 70) return Math.min(totalHints, 2);
  if (ratePct < 85) return Math.min(totalHints, 1);
  return 0;
}

// ---------------------------------------------------------------------------
// Worked examples
// ---------------------------------------------------------------------------

/**
 * Before the first task of a topic the student has never answered: a solved
 * task of the same topic and language to read first (not one of `skip`). In
 * maths a «find the error in the solution» comes first (an erroneous
 * example), else a task of the easiest band; within it the one reviews
 * would ask last, so the example is not soon given back as a task.
 */
export function workedExample(task: Task, pool: readonly Task[], log: readonly AnswerLogEntry[], skip: ReadonlySet<string> = new Set()): ClosedTask | null {
  const skill = task.skillIds[0];
  if (!skill) return null;
  const byId = new Map(pool.map((t) => [t.id, t]));
  const known = log.some((e) => !isExplanation(e) && byId.get(e.taskId)?.skillIds.includes(skill));
  if (known) return null;
  const answered = new Set(log.map((e) => e.taskId));
  const candidates = pool.filter(
    (t): t is ClosedTask => isClosedTask(t) && t.lang === task.lang && t.skillIds.includes(skill) && t.id !== task.id && !skip.has(t.id) && !answered.has(t.id),
  );
  const rank = (t: ClosedTask) => (task.module === 'math' && t.format === 'math_find_error' ? -1 : 0);
  const band = (t: ClosedTask) => (t.difficulty < 0.4 ? 1 : t.difficulty < 0.7 ? 2 : 3);
  // Inside the easiest band, the one that comes last in the unseen-first order of reviews (pack
  // order is by id), so a solved example is not handed back as a task soon after.
  return [...candidates].sort((a, b) => rank(a) - rank(b) || band(a) - band(b) || (a.id < b.id ? 1 : -1))[0] ?? null;
}

/** The cloze text with its blanks filled (the student's words, or the right ones). */
export function fillBlanks(body: string, values: Readonly<Record<string, string>>): string {
  return body.replace(/\{\{([^}]+)\}\}/g, (_, id: string) => values[id] ?? '___');
}

// ---------------------------------------------------------------------------
// Metrics of the methods (M8): how the methods work across students, no names
// ---------------------------------------------------------------------------

export interface MethodsMetrics {
  students: number;
  answers: number;
  /** «Почему?» given per right closed answer, 0..1. */
  whyShare: number;
  /** Mean AI score of graded explanations, out of 10; null without any. */
  whyScore: number | null;
  /** Attempts per route step that was started (1 = passed on the first try). */
  stepAttempts: number | null;
  /** Share of answered topics BKT counts as mastered, 0..1. */
  masteredShare: number;
  /** Of the answers with own words first, the share that matched the right answer. */
  recallMatchShare: number | null;
  /** Of the answers marked «точно знаю», the share that were wrong (traps). */
  trapShare: number | null;
  /** Share of maths and find-the-error answers given with a hint. */
  hintShare: number | null;
}

const round2 = (x: number) => Math.round(x * 100) / 100;
const ratio = (a: number, b: number) => (b > 0 ? round2(a / b) : null);

export function methodsMetrics(
  students: readonly { log: readonly AnswerLogEntry[]; reviews: readonly Review[] }[],
  skills: readonly Skill[],
  taskOf: (taskId: string) => Task | undefined,
  today: DayNumber,
  matches: (task: ClosedTask, text: string | undefined) => boolean,
): MethodsMetrics {
  let answers = 0, rightClosed = 0, whys = 0, whyScores: number[] = [], recalled = 0, matched = 0, sure = 0, traps = 0, hintable = 0, hinted = 0, topics = 0, mastered = 0;
  const attempts: number[] = [];
  for (const { log, reviews } of students) {
    const scores = new Map(reviews.flatMap((r) => (r.status === 'checked' && r.grade ? [[r.entryId, r.grade.score] as const] : [])));
    const steps = new Map<string, number>();
    for (const e of log) {
      if (e.answer.type === 'explanation') {
        whys += 1;
        const sc = scores.get(e.id);
        if (sc !== undefined) whyScores.push(sc);
        continue;
      }
      answers += 1;
      const task = taskOf(e.taskId);
      const right = e.localScore !== null && task && isClosedTask(task) ? e.localScore >= maxScoreOf(task) : false;
      if (right) rightClosed += 1;
      const a = e.answer;
      if ((a.type === 'choice' || a.type === 'error_ref') && a.recall !== undefined && task && isClosedTask(task)) {
        recalled += 1;
        if (matches(task, a.recall)) matched += 1;
      }
      if ('confidence' in a && a.confidence === 'sure' && e.localScore !== null) {
        sure += 1;
        if (!right) traps += 1;
      }
      if (a.type === 'number' || a.type === 'error_ref') {
        hintable += 1;
        if (a.hintsUsed) hinted += 1;
      }
      const m = /^(step\..+?)(?:\.t(\d+))?$/.exec(e.packId);
      if (m && e.packId.startsWith('step.')) steps.set(m[1]!, Math.max(steps.get(m[1]!) ?? 1, Number(m[2] ?? 1)));
    }
    attempts.push(...steps.values());
    for (const b of bktOf({ log, reviews, skills, taskOf, today })) {
      if (b.observations === 0) continue;
      topics += 1;
      if (b.mastered) mastered += 1;
    }
  }
  return {
    students: students.length,
    answers,
    whyShare: ratio(whys, rightClosed) ?? 0,
    whyScore: whyScores.length ? Math.round((10 * whyScores.reduce((x, y) => x + y, 0)) / whyScores.length) / 10 : null,
    stepAttempts: attempts.length ? round2(attempts.reduce((x, y) => x + y, 0) / attempts.length) : null,
    masteredShare: ratio(mastered, topics) ?? 0,
    recallMatchShare: ratio(matched, recalled),
    trapShare: ratio(traps, sure),
    hintShare: ratio(hinted, hintable),
  };
}
