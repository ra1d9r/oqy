import type { Lang } from '@orleu/core';

/**
 * Dates in the student's language. Russian goes through Intl as before. For
 * Kazakh the names are written here: Intl's Kazakh data is missing in some
 * browsers and on some Android builds, where it prints «M11» for a month.
 */
const KK_MONTHS = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'] as const;
const KK_WEEKDAYS = ['жексенбі', 'дүйсенбі', 'сейсенбі', 'сәрсенбі', 'бейсенбі', 'жұма', 'сенбі'] as const;

export interface DateParts {
  day?: boolean;
  weekday?: boolean;
  /** Month name; with `year`, the year follows it. */
  month?: boolean;
  year?: boolean;
}

/** «20 қараша, жұма», «қараша 2026», «қараша». */
export function formatDate(date: Date, lang: Lang, parts: DateParts): string {
  if (lang !== 'kk') {
    return date.toLocaleDateString('ru-RU', {
      ...(parts.day ? { day: 'numeric' as const } : {}),
      ...(parts.month ? { month: 'long' as const } : {}),
      ...(parts.year ? { year: 'numeric' as const } : {}),
      ...(parts.weekday ? { weekday: 'long' as const } : {}),
    });
  }
  const month = parts.month ? KK_MONTHS[date.getMonth()]! : '';
  const head = parts.day ? `${date.getDate()} ${month}`.trim() : parts.year ? `${month} ${date.getFullYear()}`.trim() : month;
  return parts.weekday ? `${head}, ${KK_WEEKDAYS[date.getDay()]}`.replace(/^, /, '') : head;
}
