import { describe, expect, it } from 'vitest';
import { formatDate } from '../src/ui/dates';

// 8 and 20 November 2026 (local time, as dateOfDay gives).
const SUN = new Date(2026, 10, 8);
const FRI = new Date(2026, 10, 20);

describe('dates in Kazakh do not depend on the browser having Kazakh data', () => {
  it('names the month and the weekday', () => {
    expect(formatDate(FRI, 'kk', { day: true, month: true, weekday: true })).toBe('20 қараша, жұма');
    expect(formatDate(SUN, 'kk', { day: true, month: true })).toBe('8 қараша');
    expect(formatDate(FRI, 'kk', { month: true })).toBe('қараша');
    expect(formatDate(FRI, 'kk', { month: true, year: true })).toBe('қараша 2026');
  });

  it('knows all twelve months and seven weekdays', () => {
    const months = Array.from({ length: 12 }, (_, m) => formatDate(new Date(2026, m, 1), 'kk', { month: true }));
    expect(new Set(months).size).toBe(12);
    const days = Array.from({ length: 7 }, (_, d) => formatDate(new Date(2026, 10, 1 + d), 'kk', { weekday: true }));
    expect(new Set(days).size).toBe(7);
    expect(days.every((d) => /[а-яәғқңөұүһі]+/.test(d))).toBe(true);
  });

  it('keeps Russian as it was', () => {
    expect(formatDate(FRI, 'ru', { month: true })).toBe('ноябрь');
    expect(formatDate(FRI, 'ru', { day: true, month: true })).toContain('20');
  });
});
