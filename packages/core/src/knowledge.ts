import type { AnswerLogEntry, ModuleName, Review, Skill, Task } from './contracts';
import { maxScoreOf } from './check';
import { localDay, type DayNumber, type DayOf } from './stats';

/**
 * Knowledge model: how well a student knows each topic, each subject and
 * functional literacy as a whole. Shown to the student; the skill profile
 * (profile.ts) stays the engine that picks tasks.
 *
 * Replayed from the append-only log and the AI reviews, day by day, so it is
 * pure, offline and never disagrees with them. An open answer counts from the
 * day it was written as soon as its grade arrives.
 *
 * Per topic (a skill of the catalog), per local day:
 *
 *   observed = 100 · earned / possible        what the day showed, 0..100
 *   weight   = clamp(possible / 4, 0, 1)      more points → more trust
 *   delta    = clamp((observed − rate) · 0.5 · weight, ±25)
 *
 * - The first diagnostic answers on a topic set its start instead:
 *   observed · weight + 50 · (1 − weight), so 2 questions out of 4 only
 *   move it half way from 50.
 * - Without a diagnostic a topic starts at 50.
 * - All positive deltas of a day together grow by at most 60 points; above
 *   that each is scaled down by the same factor. Drops are not limited.
 *
 * A closed task is worth its points (1, an error hunt one per error), an open
 * task OPEN_POINTS scaled by its AI score out of 10.
 *
 * Subject rate = mean of its topics weighted by accumulated weight.
 * Overall rate = mean of the subjects that have data.
 *
 * Understanding, 1..10, is a separate number: the mean of the latest AI
 * scores of open answers, held by code within masteryToTen(rate) ± 1.
 * Without AI scores it is masteryToTen(rate). The AI proposes, code decides.
 */
export const KNOWLEDGE = {
  NEUTRAL_PCT: 50,
  CONVERGENCE_K: 0.5,
  DELTA_LIMIT_PCT: 25,
  FULL_EVIDENCE_POINTS: 4,
  DAILY_GROWTH_CAP_PCT: 60,
  OPEN_POINTS: 2,
  RECENT_GRADES: 5,
  UNDERSTANDING_SPREAD: 1,
} as const;

export const MODULES: readonly ModuleName[] = ['reading', 'math'];

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Rate 0..100 → score 1..10. */
export function masteryToTen(pct: number): number {
  return clamp(Math.round(pct / 10), 1, 10);
}

/** An AI proposal for understanding, held within masteryToTen(rate) ± spread (1..10). */
export function clampUnderstanding(proposed: number, ratePct: number): number {
  const base = masteryToTen(ratePct);
  const lo = Math.max(1, base - KNOWLEDGE.UNDERSTANDING_SPREAD);
  const hi = Math.min(10, base + KNOWLEDGE.UNDERSTANDING_SPREAD);
  return clamp(Math.round(proposed), lo, hi);
}

export interface TopicKnowledge {
  skillId: string;
  module: ModuleName;
  /** 0..100, null until the first evidence. */
  rate: number | null;
  /** Accumulated evidence weight. */
  weight: number;
}

export interface SubjectKnowledge {
  /** 0..100, null without any evidence. */
  rate: number | null;
  /** 1..10, null while the rate is null. */
  understanding: number | null;
  /** AI scores the understanding was proposed from. */
  aiScores: number;
}

/** One change of a topic rate. */
export interface KnowledgeEvent {
  day: DayNumber;
  skillId: string;
  kind: 'baseline' | 'delta';
  before: number | null;
  after: number;
  observed: number;
  weight: number;
}

/** State at the end of a day that had evidence. */
export interface KnowledgeSnapshot {
  day: DayNumber;
  topics: Record<string, number>;
  subjects: Record<ModuleName, number | null>;
  overall: number | null;
}

export interface Knowledge {
  topics: TopicKnowledge[];
  subjects: Record<ModuleName, SubjectKnowledge>;
  overall: SubjectKnowledge;
  events: KnowledgeEvent[];
  snapshots: KnowledgeSnapshot[];
}

export interface KnowledgeInput {
  log: readonly AnswerLogEntry[];
  reviews: readonly Review[];
  skills: readonly Skill[];
  taskOf: (taskId: string) => Task | undefined;
  /** Answers from these packs set the starting rate of a topic. */
  isDiagnostic?: (packId: string) => boolean;
  today: DayNumber;
  dayOf?: DayOf;
}

interface Points {
  earned: number;
  possible: number;
}
interface DayEvidence {
  diagnostic: Points;
  regular: Points;
}
interface TopicState {
  rate: number;
  weight: number;
}

const add = (p: Points, earned: number, possible: number) => {
  p.earned += earned;
  p.possible += possible;
};

export function knowledgeOf(input: KnowledgeInput): Knowledge {
  const { log, reviews, skills, taskOf, isDiagnostic = () => false, today, dayOf = localDay } = input;
  const K = KNOWLEDGE;
  const moduleOf = new Map(skills.map((s) => [s.id, s.module]));
  const scores = new Map(reviews.flatMap((r) => (r.status === 'checked' && r.grade ? [[r.entryId, r.grade.score] as const] : [])));

  // 1. Evidence per day per topic, plus the AI scores per subject.
  const days = new Map<DayNumber, Map<string, DayEvidence>>();
  const aiScores: { at: string; module: ModuleName; score: number }[] = [];
  for (const e of log) {
    const day = dayOf(new Date(e.answeredAt));
    const task = taskOf(e.taskId);
    if (day > today || !task) continue;
    // A «почему?» is not a second answer: its AI score only feeds understanding.
    if (e.answer.type === 'explanation') {
      const score = scores.get(e.id);
      if (score !== undefined) aiScores.push({ at: e.answeredAt, module: task.module, score });
      continue;
    }
    let earned: number;
    let possible: number;
    if (e.localScore !== null) {
      possible = maxScoreOf(task);
      earned = clamp(e.localScore, 0, possible);
    } else {
      const score = scores.get(e.id);
      if (score === undefined) continue; // open answer not graded yet
      possible = K.OPEN_POINTS;
      earned = (possible * score) / 10;
      aiScores.push({ at: e.answeredAt, module: task.module, score });
    }
    if (possible <= 0) continue;
    const diagnostic = isDiagnostic(e.packId);
    for (const skillId of new Set(task.skillIds)) {
      if (!moduleOf.has(skillId)) continue;
      const topics = days.get(day) ?? new Map<string, DayEvidence>();
      days.set(day, topics);
      const ev = topics.get(skillId) ?? { diagnostic: { earned: 0, possible: 0 }, regular: { earned: 0, possible: 0 } };
      topics.set(skillId, ev);
      add(diagnostic ? ev.diagnostic : ev.regular, earned, possible);
    }
  }

  // 2. Replay the days in order.
  const state = new Map<string, TopicState>();
  const events: KnowledgeEvent[] = [];
  const snapshots: KnowledgeSnapshot[] = [];
  for (const day of [...days.keys()].sort((a, b) => a - b)) {
    const topics = [...days.get(day)!].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const proposals: { skillId: string; before: number | null; from: number; raw: number; observed: number; weight: number }[] = [];
    for (const [skillId, ev] of topics) {
      let points: Points = { earned: ev.diagnostic.earned + ev.regular.earned, possible: ev.diagnostic.possible + ev.regular.possible };
      if (!state.has(skillId) && ev.diagnostic.possible > 0) {
        const observed = (100 * ev.diagnostic.earned) / ev.diagnostic.possible;
        const trust = clamp(ev.diagnostic.possible / K.FULL_EVIDENCE_POINTS, 0, 1);
        const rate = observed * trust + K.NEUTRAL_PCT * (1 - trust);
        state.set(skillId, { rate, weight: trust });
        events.push({ day, skillId, kind: 'baseline', before: null, after: rate, observed, weight: trust });
        points = ev.regular;
      }
      if (points.possible <= 0) continue;
      const current = state.get(skillId);
      const from = current?.rate ?? K.NEUTRAL_PCT;
      const observed = (100 * points.earned) / points.possible;
      const weight = clamp(points.possible / K.FULL_EVIDENCE_POINTS, 0, 1);
      const raw = clamp((observed - from) * K.CONVERGENCE_K * weight, -K.DELTA_LIMIT_PCT, K.DELTA_LIMIT_PCT);
      proposals.push({ skillId, before: current ? current.rate : null, from, raw, observed, weight });
    }
    const growth = proposals.reduce((sum, p) => sum + Math.max(0, p.raw), 0);
    const scale = growth > K.DAILY_GROWTH_CAP_PCT ? K.DAILY_GROWTH_CAP_PCT / growth : 1;
    for (const p of proposals) {
      const after = clamp(p.from + (p.raw > 0 ? p.raw * scale : p.raw), 0, 100);
      state.set(p.skillId, { rate: after, weight: (state.get(p.skillId)?.weight ?? 0) + p.weight });
      events.push({ day, skillId: p.skillId, kind: 'delta', before: p.before, after, observed: p.observed, weight: p.weight });
    }
    const subjects = subjectRates(state, moduleOf);
    snapshots.push({ day, topics: Object.fromEntries([...state].map(([id, s]) => [id, s.rate])), subjects, overall: overallRate(subjects) });
  }

  // 3. Now: topics, subjects, overall with understanding.
  const subjects = subjectRates(state, moduleOf);
  const overall = overallRate(subjects);
  aiScores.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const understanding = (rate: number | null, list: readonly { score: number }[]): SubjectKnowledge => {
    const recent = list.slice(-K.RECENT_GRADES).map((s) => s.score);
    if (rate === null) return { rate, understanding: null, aiScores: 0 };
    if (!recent.length) return { rate, understanding: masteryToTen(rate), aiScores: 0 };
    const proposed = recent.reduce((a, b) => a + b, 0) / recent.length;
    return { rate, understanding: clampUnderstanding(proposed, rate), aiScores: recent.length };
  };

  return {
    topics: skills.map((s) => ({ skillId: s.id, module: s.module, rate: state.get(s.id)?.rate ?? null, weight: state.get(s.id)?.weight ?? 0 })),
    subjects: Object.fromEntries(
      MODULES.map((m) => [m, understanding(subjects[m], aiScores.filter((s) => s.module === m))]),
    ) as Record<ModuleName, SubjectKnowledge>,
    overall: understanding(overall, aiScores),
    events,
    snapshots,
  };
}

function subjectRates(state: ReadonlyMap<string, TopicState>, moduleOf: ReadonlyMap<string, ModuleName>): Record<ModuleName, number | null> {
  const sums = Object.fromEntries(MODULES.map((m) => [m, { rate: 0, weight: 0 }])) as Record<ModuleName, { rate: number; weight: number }>;
  for (const [skillId, s] of state) {
    const sum = sums[moduleOf.get(skillId)!];
    sum.rate += s.rate * s.weight;
    sum.weight += s.weight;
  }
  return Object.fromEntries(MODULES.map((m) => [m, sums[m].weight > 0 ? sums[m].rate / sums[m].weight : null])) as Record<ModuleName, number | null>;
}

function overallRate(subjects: Record<ModuleName, number | null>): number | null {
  const known = MODULES.map((m) => subjects[m]).filter((r): r is number => r !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
}
