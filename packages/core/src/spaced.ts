import { isClosedTask, type AnswerLogEntry, type Lang, type ModuleName, type Pack, type Review, type Skill, type Task } from './contracts';
import { maxScoreOf } from './check';
import { AGAIN, EASY, GOOD, fsrsInitial, fsrsInterval, fsrsReview, retrievability, type FsrsState, type Rating } from './fsrs';
import { QUALITY_OF_RATING, recallGrade } from './recall';
import { SM2, sm2 } from './schedule';

import { localDay, type DayNumber, type DayOf } from './stats';

/**
 * Which scheduler the topics follow (methods v2):
 * - 'sm2' — SM-2 for every topic (the rollback in one line);
 * - 'fsrs' — FSRS for every topic;
 * - 'fsrs-mid-high' — a topic moves to FSRS on the first day its answers
 *   average a hidden difficulty of FSRS_FROM_DIFFICULTY or more (middle and
 *   high level tasks) and stays there; easier topics keep SM-2.
 */
export type SchedulerPolicy = 'sm2' | 'fsrs' | 'fsrs-mid-high';
export const SCHEDULER_POLICY: SchedulerPolicy = 'fsrs-mid-high';
export const FSRS_FROM_DIFFICULTY = 0.4;
/** A «почему?» graded this well lifts a Good review of the answer to Easy. */
export const WHY_EASY_SCORE = 6;

/**
 * Spaced review of topics (SM-2 and FSRS), replayed from the log and the AI reviews by
 * the student's local days, so a review falls due at their local midnight
 * and works offline. Nothing is stored: it can never disagree with the log.
 *
 * - Each answer gives a quality q (qualityOf). A topic's answers of one day
 *   are one review with q = round(mean).
 * - A topic answered for the first time, or on/after its due day, takes an
 *   SM-2 step: due = day + interval (1, then 6, then interval · ease).
 * - Before the due day only a lapse (q < 3) counts: the topic is forgotten,
 *   so it starts over and is due tomorrow. A good early answer changes nothing.
 * - An open answer counts on the day it was written once its grade arrives.
 */
export interface TopicReview {
  skillId: string;
  module: ModuleName;
  repetitions: number;
  intervalDays: number;
  ease: number;
  /** SM-2 reviews taken. */
  reviews: number;
  lastDay: DayNumber | null;
  /** Null for a topic never answered: it is not due, it is new. */
  dueDay: DayNumber | null;
  /** Whole days past the due day; 0 when due today or not due. */
  overdueDays: number;
  scheduler: 'sm2' | 'fsrs';
  /** FSRS memory: days until recall falls to 90 %, and difficulty 1..10; null under SM-2. */
  stability: number | null;
  difficulty: number | null;
  /**
   * Chance to recall today, 0..1 (FSRS formula); null for a topic never
   * answered. Under SM-2 the interval stands in for the stability.
   */
  retrievability: number | null;
}

export interface ReviewEvent {
  day: DayNumber;
  skillId: string;
  scheduler: 'sm2' | 'fsrs';
  /** The day's rating (recallGrade, 1..4) and its SM-2 quality. */
  rating: Rating;
  quality: number;
  /** A lapse before the due day. */
  early: boolean;
  intervalDays: number;
  dueDay: DayNumber;
}

export interface SpacedReview {
  topics: TopicReview[];
  /** Topics due today or earlier, most overdue first (ties by catalog order). */
  due: TopicReview[];
  events: ReviewEvent[];
}

export interface SpacedReviewInput {
  log: readonly AnswerLogEntry[];
  reviews: readonly Review[];
  skills: readonly Skill[];
  taskOf: (taskId: string) => Task | undefined;
  today: DayNumber;
  dayOf?: DayOf;
  policy?: SchedulerPolicy;
}

interface DayTopic {
  ratings: Rating[];
  difficulties: number[];
}

type TopicState = {
  scheduler: 'sm2' | 'fsrs';
  repetitions: number;
  intervalDays: number;
  ease: number;
  memory: FsrsState | null;
  reviews: number;
  lastDay: DayNumber;
  dueDay: DayNumber;
};

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function spacedReviewOf(input: SpacedReviewInput): SpacedReview {
  const { log, reviews, skills, taskOf, today, dayOf = localDay, policy = SCHEDULER_POLICY } = input;
  const known = new Set(skills.map((s) => s.id));
  const scores = new Map(reviews.flatMap((r) => (r.status === 'checked' && r.grade ? [[r.entryId, r.grade.score] as const] : [])));
  // AI score of the «почему?» given to an answer, by that answer's id.
  const explained = new Map<string, number>();
  for (const e of log) {
    if (e.answer.type !== 'explanation') continue;
    const score = scores.get(e.id);
    if (score !== undefined) explained.set(e.answer.entryId, score);
  }

  const days = new Map<DayNumber, Map<string, DayTopic>>();
  for (const e of log) {
    const day = dayOf(new Date(e.answeredAt));
    const task = taskOf(e.taskId);
    if (day > today || !task || e.answer.type === 'explanation') continue;
    let rating: Rating;
    if (e.localScore !== null) {
      rating = recallGrade(task, e.answer, { score: e.localScore, maxScore: maxScoreOf(task) });
      // A good explanation of a right answer shows it was known, not guessed.
      if (rating === GOOD && (explained.get(e.id) ?? 0) >= WHY_EASY_SCORE) rating = EASY;
    } else {
      const score = scores.get(e.id);
      if (score === undefined) continue;
      rating = recallGrade(task, e.answer, { score, maxScore: 10 });
    }
    for (const skillId of new Set(task.skillIds)) {
      if (!known.has(skillId)) continue;
      const topics = days.get(day) ?? new Map<string, DayTopic>();
      days.set(day, topics);
      const t = topics.get(skillId) ?? { ratings: [], difficulties: [] };
      topics.set(skillId, t);
      t.ratings.push(rating);
      t.difficulties.push(task.difficulty);
    }
  }

  const state = new Map<string, TopicState>();
  const events: ReviewEvent[] = [];
  for (const day of [...days.keys()].sort((a, b) => a - b)) {
    const topics = [...days.get(day)!].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [skillId, t] of topics) {
      // SM-2 keeps its own rule: the mean of the qualities, rounded.
      const quality = Math.round(mean(t.ratings.map((r) => QUALITY_OF_RATING[r])));
      const rating = Math.max(AGAIN, Math.min(EASY, Math.round(mean(t.ratings)))) as Rating;
      const current = state.get(skillId);
      const due = !current || day >= current.dueDay;
      if (!due && quality >= SM2.PASS_QUALITY) continue;
      const fsrs = policy === 'fsrs' || (policy === 'fsrs-mid-high' && (current?.scheduler === 'fsrs' || mean(t.difficulties) >= FSRS_FROM_DIFFICULTY));
      let next: TopicState;
      if (fsrs) {
        let memory: FsrsState;
        if (!current) memory = fsrsInitial(rating);
        else {
          // A topic coming from SM-2 starts with its interval as the stability and a middle difficulty.
          const from = current.memory ?? { stability: Math.max(1, current.intervalDays), difficulty: 5 };
          memory = fsrsReview(from, day - current.lastDay, rating);
        }
        const interval = fsrsInterval(memory.stability);
        next = {
          scheduler: 'fsrs',
          repetitions: rating === AGAIN ? 0 : (current?.repetitions ?? 0) + 1,
          intervalDays: interval,
          ease: current?.ease ?? SM2.INITIAL_EASE,
          memory,
          reviews: (current?.reviews ?? 0) + 1,
          lastDay: day,
          dueDay: day + interval,
        };
      } else {
        const step = sm2(current ?? { repetitions: 0, intervalDays: 0, ease: SM2.INITIAL_EASE }, quality);
        next = { scheduler: 'sm2', ...step, memory: null, reviews: (current?.reviews ?? 0) + 1, lastDay: day, dueDay: day + step.intervalDays };
      }
      state.set(skillId, next);
      events.push({ day, skillId, scheduler: next.scheduler, rating, quality, early: !due, intervalDays: next.intervalDays, dueDay: next.dueDay });
    }
  }

  const topics: TopicReview[] = skills.map((s) => {
    const st = state.get(s.id);
    return {
      skillId: s.id,
      module: s.module,
      repetitions: st?.repetitions ?? 0,
      intervalDays: st?.intervalDays ?? 0,
      ease: st?.ease ?? SM2.INITIAL_EASE,
      reviews: st?.reviews ?? 0,
      lastDay: st?.lastDay ?? null,
      dueDay: st?.dueDay ?? null,
      overdueDays: st ? Math.max(0, today - st.dueDay) : 0,
      scheduler: st?.scheduler ?? (policy === 'fsrs' ? 'fsrs' : 'sm2'),
      stability: st?.memory?.stability ?? null,
      difficulty: st?.memory?.difficulty ?? null,
      retrievability: st ? retrievability(today - st.lastDay, st.memory?.stability ?? Math.max(1, st.intervalDays)) : null,
    };
  });
  const due = topics
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.dueDay !== null && t.dueDay <= today)
    .sort((a, b) => b.t.overdueDays - a.t.overdueDays || a.i - b.i)
    .map(({ t }) => t);
  return { topics, due, events };
}

// ---------------------------------------------------------------------------
// Review packs
// ---------------------------------------------------------------------------

/** Tasks one review session offers. */
export const REVIEW_TASKS = 3;

/**
 * A review pack is all closed tasks of one topic in one language, under an
 * id with the day. Both sides build it from content, so the server accepts
 * its answers like a fixed pack; a new day is a new pack, so tasks may come
 * back in later reviews.
 */
export const reviewPackId = (lang: Lang, skillId: string, day: DayNumber) => `review.${lang}.${skillId}.${day}`;

export function parseReviewPackId(id: string): { lang: Lang; skillId: string; day: DayNumber } | null {
  const m = /^review\.(ru|kk)\.(.+)\.(\d{1,7})$/.exec(id);
  return m ? { lang: m[1] as Lang, skillId: m[2]!, day: Number(m[3]) } : null;
}

export function reviewPack(pool: readonly Task[], studentId: string, lang: Lang, skillId: string, day: DayNumber): Pack | null {
  const tasks = pool
    .filter((t) => t.lang === lang && isClosedTask(t) && t.skillIds.includes(skillId))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!tasks.length) return null;
  return { id: reviewPackId(lang, skillId, day), studentId, createdAt: new Date(day * 86_400_000).toISOString(), profileVersion: 0, tasks };
}

/** The pack resolved from its id, or null when the id is not a review pack or names nothing. */
export function resolveReviewPack(id: string, pool: readonly Task[], studentId: string): Pack | null {
  const parsed = parseReviewPackId(id);
  return parsed ? reviewPack(pool, studentId, parsed.lang, parsed.skillId, parsed.day) : null;
}

/**
 * What a review session asks: tasks not yet answered in this pack, the ones
 * never seen first, then the longest unseen; at most REVIEW_TASKS.
 */
export function reviewTasks(pack: Pack, log: readonly AnswerLogEntry[], n: number = REVIEW_TASKS): Task[] {
  const inPack = new Set(log.filter((e) => e.packId === pack.id).map((e) => e.taskId));
  const lastSeen = new Map<string, number>();
  for (const e of log) lastSeen.set(e.taskId, Math.max(lastSeen.get(e.taskId) ?? -Infinity, Date.parse(e.answeredAt)));
  const left = pack.tasks.filter((t) => !inPack.has(t.id));
  const answeredToday = pack.tasks.length - left.length;
  return left
    .map((t, i) => ({ t, i, seen: lastSeen.get(t.id) ?? -Infinity }))
    .sort((a, b) => a.seen - b.seen || a.i - b.i)
    .slice(0, Math.max(0, n - answeredToday))
    .map(({ t }) => t);
}
