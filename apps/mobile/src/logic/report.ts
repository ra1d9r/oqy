import type { Knowledge, ModuleName, Streak, WeeklySummary } from '@orleu/core';
import { hasLittleEvidence } from './stats';

export type ReportLevel = 'strong' | 'good' | 'gaps' | 'help';

export interface ParentReport {
  /** Nothing answered yet: the screen shows an empty hint instead. */
  empty: boolean;
  week: { activeDays: number; answers: number; stepsPassed: number };
  subjects: Record<ModuleName, { rate: number | null; level: ReportLevel | null; start: { score: number; max: number } | null }>;
  /** Topics with enough evidence, best first / weakest first, at most three each. */
  good: string[];
  work: string[];
  streak: { current: number; best: number };
}

/** A rate in plain words for a parent: 80+ sure, 60+ good, 40+ gaps, below — needs help. */
export function levelOf(rate: number | null): ReportLevel | null {
  if (rate === null) return null;
  if (rate >= 80) return 'strong';
  if (rate >= 60) return 'good';
  if (rate >= 40) return 'gaps';
  return 'help';
}

/**
 * The report for a parent (one mode, no teacher view yet): the last seven
 * days, the level in each subject against the level check, what goes well and
 * what to work on. Everything is replayed on the phone; nothing is sent.
 */
export function parentReport(input: {
  answers: number;
  knowledge: Knowledge;
  week: WeeklySummary | null;
  streak: Pick<Streak, 'current' | 'best'>;
  start: Record<ModuleName, { score: number; max: number }>;
}): ParentReport {
  const { knowledge, week, streak, start } = input;
  const known = knowledge.topics.filter((x) => !hasLittleEvidence(x) && x.rate !== null);
  const byRate = [...known].sort((a, b) => b.rate! - a.rate! || a.skillId.localeCompare(b.skillId));
  const subject = (m: ModuleName) => {
    const rate = knowledge.subjects[m].rate === null ? null : Math.round(knowledge.subjects[m].rate!);
    return { rate, level: levelOf(rate), start: start[m].max > 0 ? start[m] : null };
  };
  return {
    empty: input.answers === 0,
    week: { activeDays: week?.activeDays ?? 0, answers: week?.answers ?? 0, stepsPassed: week?.stepsPassed ?? 0 },
    subjects: { reading: subject('reading'), math: subject('math') },
    good: byRate.filter((x) => x.rate! >= 60).slice(0, 3).map((x) => x.skillId),
    work: byRate.filter((x) => x.rate! < 60).reverse().slice(0, 3).map((x) => x.skillId),
    streak: { current: streak.current, best: streak.best },
  };
}
