import { useMemo } from 'react';
import type { Language } from '../data/schema';
import { useStore } from '../data/store';
import { pluralForm, translate, type MessageKey, type Params } from '../i18n';

type PluralBase<K extends string> = K extends `${infer B}.one` ? B : never;
/** Keys that come in .one / .few / .many forms. */
export type PluralKey = PluralBase<MessageKey>;

export type T = ((key: MessageKey, params?: Params) => string) & {
  plural: (key: PluralKey, n: number, params?: Params) => string;
  lang: Language;
};

export function makeT(lang: Language): T {
  const t = ((key: MessageKey, params?: Params) => translate(lang, key, params)) as T;
  t.plural = (key, n, params) => translate(lang, `${key}.${pluralForm(n)}` as MessageKey, { n, ...params });
  t.lang = lang;
  return t;
}

/** Interface strings in the language chosen in the profile. */
export function useT(): T {
  const { profile } = useStore();
  return useMemo(() => makeT(profile.language), [profile.language]);
}

/** «8,4 МБ»: decimal comma in both languages. */
export const formatSize = (t: T, mb: number) => t('ui.common.mb', { mb: (Math.round(mb * 10) / 10).toString().replace('.', ',') });
