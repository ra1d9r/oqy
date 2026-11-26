import type { TaskKind } from '../data/schema';

/** Where each practice format lives. */
export const taskRoute: Record<TaskKind, '/practice/reading' | '/practice/find-error' | '/practice/compare' | '/practice/zhumbak'> = {
  reading: '/practice/reading',
  find_error: '/practice/find-error',
  compare: '/practice/compare',
  zhumbak: '/practice/zhumbak',
};
