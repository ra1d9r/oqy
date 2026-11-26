import type { Lang } from '@orleu/core';
import ru from '../i18n/ru.json';
import kk from '../i18n/kk.json';

/** ru.json is the reference: every key the UI uses must be there. */
export type MessageKey = keyof typeof ru;
export type Params = Record<string, string | number>;

const dictionaries: Record<Lang, Partial<Record<string, string>>> = { ru, kk };

/**
 * Looks up a string. Kazakh may be incomplete: an empty or missing kk value
 * falls back to Russian. `{name}` placeholders are filled from params.
 */
export function translate(lang: Lang, key: MessageKey, params?: Params): string {
  const template = dictionaries[lang][key] || ru[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/** Skill and format labels come from i18n when present, else from content. */
export function skillTitle(lang: Lang, skillId: string, fallback: string): string {
  const key = `skill.${skillId}` as MessageKey;
  return key in ru ? translate(lang, key) : fallback;
}

/** Russian plural form; Kazakh nouns after a number do not change, its three forms are equal. */
export function pluralForm(n: number): 'one' | 'few' | 'many' {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'one';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'few';
  return 'many';
}
