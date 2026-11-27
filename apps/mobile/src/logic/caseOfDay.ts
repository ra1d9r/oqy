import type { DayNumber } from '@orleu/core';
import type { ZhItem } from './library';

/**
 * «Дело дня»: the first investigation still to solve, in library order (new
 * ones first, easier first); else the one waiting for the AI. Undefined when
 * every case is solved.
 */
export function caseOfDay(items: readonly ZhItem[]): ZhItem | undefined {
  const cases = items.filter((i) => i.type === 'case');
  return cases.find((c) => c.status === 'new') ?? cases.find((c) => c.status === 'pending');
}

/** What the student opened last: the case and the day (localDay). */
export interface CaseSeen {
  day: DayNumber;
  id: string;
}

/** The «новое» dot: a new case of the day not opened today. */
export const caseIsNew = (item: ZhItem | undefined, seen: CaseSeen | null, today: DayNumber): boolean =>
  !!item && item.status === 'new' && !(seen && seen.day === today && seen.id === item.task.id);

/** The tip of the day: one of `count`, the same all day, the next one tomorrow. */
export const tipIndex = (day: DayNumber, count: number): number => ((day % count) + count) % count;
