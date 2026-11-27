import { isClosedTask, type AnswerLogEntry, type ModuleName, type Review, type Skill, type Task } from './contracts';
import { knowledgeOf } from './knowledge';
import { bktOf } from './methods';
import { maxOfPool, routeProgress, type Route } from './routes';
import { localDay, type DayNumber, type DayOf } from './stats';

/** The week of the summary: today and the six days before it. */
export const WEEK_DAYS = 7;
/** A topic «grew» from this many points of its rate; less is noise. */
export const WEEK_GROWTH_MIN = 1;

export interface WeeklySummary {
  /** First and last day of the week (today). */
  from: DayNumber;
  to: DayNumber;
  /** Days of the week with an answer. */
  activeDays: number;
  /** Answers given in the week («почему?» not counted). */
  answers: number;
  /** The topic whose rate grew most in the week, in rate points; null if none grew. */
  grown: { skillId: string; delta: number } | null;
  /** Topics that became known for sure (BKT) during the week, catalog order. */
  mastered: string[];
  /** Route steps passed during the week, all subjects. */
  stepsPassed: number;
}

export interface WeeklySummaryInput {
  log: readonly AnswerLogEntry[];
  reviews: readonly Review[];
  skills: readonly Skill[];
  pool: readonly Task[];
  routes: Partial<Record<ModuleName, Route>>;
  isDiagnostic?: (packId: string) => boolean;
  today: DayNumber;
  dayOf?: DayOf;
}

/**
 * What the last seven days brought, from the log alone, so it is the same on
 * every device and offline: days and answers, the topic that grew most (its
 * rate now against the rate at the end of the day before the week; a topic
 * with no rate then is left out, so a first measure is not shown as growth),
 * topics that became known for sure by BKT, and route steps passed. Null for
 * a week without answers: nothing to sum up, nothing to show.
 */
export function weeklySummary(input: WeeklySummaryInput): WeeklySummary | null {
  const { log, reviews, skills, pool, routes, today } = input;
  const dayOf = input.dayOf ?? localDay;
  const from = today - WEEK_DAYS + 1;
  const answers = log.filter((e) => e.answer.type !== 'explanation' && dayOf(new Date(e.answeredAt)) >= from && dayOf(new Date(e.answeredAt)) <= today);
  if (answers.length === 0) return null;
  const activeDays = new Set(answers.map((e) => dayOf(new Date(e.answeredAt)))).size;

  const tasks = new Map(pool.map((t) => [t.id, t]));
  const taskOf = (id: string) => tasks.get(id);
  const base = { log, reviews, skills, taskOf, dayOf, ...(input.isDiagnostic ? { isDiagnostic: input.isDiagnostic } : {}) };

  // Growth: rate now against the last snapshot before the week.
  const knowledge = knowledgeOf({ ...base, today });
  const before = [...knowledge.snapshots].reverse().find((s) => s.day < from);
  let grown: WeeklySummary['grown'] = null;
  for (const topic of knowledge.topics) {
    const was = before?.topics[topic.skillId];
    if (topic.rate === null || was === undefined) continue;
    const delta = Math.round(topic.rate - was);
    if (delta >= WEEK_GROWTH_MIN && (!grown || delta > grown.delta)) grown = { skillId: topic.skillId, delta };
  }

  // Known for sure now, not at the start of the week.
  const bktNow = bktOf({ ...base, today });
  const bktBefore = new Map(bktOf({ ...base, today: from - 1 }).map((b) => [b.skillId, b.mastered]));
  const mastered = bktNow.filter((b) => b.mastered && !bktBefore.get(b.skillId)).map((b) => b.skillId);

  // Steps passed: done now minus done with the answers before the week.
  const isOpen = (id: string) => {
    const t = tasks.get(id);
    return !!t && !isClosedTask(t);
  };
  const logBefore = log.filter((e) => dayOf(new Date(e.answeredAt)) < from);
  const upToToday = log.filter((e) => dayOf(new Date(e.answeredAt)) <= today);
  const maxOf = maxOfPool(pool);
  let stepsPassed = 0;
  for (const route of Object.values(routes)) {
    if (!route) continue;
    const done = (l: readonly AnswerLogEntry[]) => routeProgress(route, l, isOpen, maxOf).filter((s) => s.status === 'done').length;
    stepsPassed += Math.max(0, done(upToToday) - done(logBefore));
  }

  return { from, to: today, activeDays, answers: answers.length, grown, mastered, stepsPassed };
}
