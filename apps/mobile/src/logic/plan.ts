import {
  PLAN_SIZE,
  weeklySummary,
  type WeeklySummary,
  devicePlan,
  localDay,
  planProgress,
  subjectLevelsOf,
  type AnswerLogEntry,
  type DailyPlan,
  type Lang,
  type ModuleName,
  type PlanInput,
  type PlanItem,
  type Review,
  type SubjectLevelState,
} from '@orleu/core';
import { BUNDLED_TASKS, DIAGNOSTICS, SKILLS, routeFor, taskById, zhumbaktarPack } from '../content/bundled';
import { studentKnowledge } from './stats';

const DIAGNOSTIC_PACK_IDS = new Set(Object.values(DIAGNOSTICS).map((d) => d.id));

/** The same input the server builds, from the content shipped in the app. */
export function planInputOf(log: readonly AnswerLogEntry[], reviews: readonly Review[], lang: Lang, now: Date = new Date()): PlanInput {
  return {
    lang,
    log,
    reviews,
    skills: SKILLS,
    pool: BUNDLED_TASKS,
    routes: { reading: routeFor('reading', lang), math: routeFor('math', lang) },
    library: zhumbaktarPack('', lang).tasks,
    isDiagnostic: (id) => DIAGNOSTIC_PACK_IDS.has(id),
    today: localDay(now),
  };
}

export interface TodayPlan {
  plan: DailyPlan;
  items: { item: PlanItem; done: boolean }[];
  done: number;
  total: number;
}

/**
 * The plan of the day on the device: the server's (AI) plan if it is for
 * today and the student's language, else the code plan from the answers
 * before today. Done marks come from the log, so they work offline.
 */
export function todayPlan(log: readonly AnswerLogEntry[], reviews: readonly Review[], stored: DailyPlan | null, lang: Lang, now: Date = new Date(), goal: number = PLAN_SIZE): TodayPlan {
  const input = planInputOf(log, reviews, lang, now);
  // The server's plan if it was built for this goal, else the device's own of that size.
  const plan = devicePlan(input, stored, goal);
  return { plan, ...planProgress(plan, { log, pool: BUNDLED_TASKS, routes: input.routes }) };
}

/** Where a plan item opens. */
export function planItemHref(item: PlanItem) {
  switch (item.kind) {
    case 'review':
    case 'topic':
      return { pathname: '/session' as const, params: { mode: 'review', skill: item.skillId ?? '' } };
    case 'step':
      return { pathname: '/session' as const, params: { mode: 'step', route: item.module, step: item.stepId ?? '' } };
    case 'zhumbak':
      return { pathname: '/session' as const, params: { mode: 'zh', id: item.taskId ?? '' } };
  }
}

/** Base, middle or advanced in each subject, from the rates (stage 4 rules). */
export function subjectLevels(log: readonly AnswerLogEntry[], reviews: readonly Review[], now: Date = new Date()): Record<ModuleName, SubjectLevelState> {
  return subjectLevelsOf(studentKnowledge(log, reviews, null, now), log, taskById, localDay(now));
}

/** The last seven days in short (Profile, and Home on Mondays and Tuesdays); null without answers this week. */
export function studentWeek(log: readonly AnswerLogEntry[], reviews: readonly Review[], lang: Lang, now: Date = new Date()): WeeklySummary | null {
  const input = planInputOf(log, reviews, lang, now);
  return weeklySummary({ log, reviews, skills: SKILLS, pool: BUNDLED_TASKS, routes: input.routes, isDiagnostic: input.isDiagnostic!, today: input.today });
}
