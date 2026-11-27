import { useEffect, useState } from 'react';
import { View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { localDay } from '@orleu/core';
import type { MessageKey } from '../i18n';
import { caseIsNew, caseOfDay, type CaseSeen } from '../logic/caseOfDay';
import { zhumbaktar, type ZhItem } from '../logic/library';
import { useApp } from '../state/AppState';
import { FigmaSvg } from './FigmaSvg';
import { Row, Tag, Tile, Txt, TypeTag, colors, space } from './kit';
import { fonts } from './theme';

/**
 * Which case of the day the student opened, and when: only for the «новое»
 * dot. A local UI note, never synced.
 */
const KEY = 'oqy:caseSeen';
let seen: CaseSeen | null = null;
let loaded = false;
const listeners = new Set<(s: CaseSeen | null) => void>();

function load() {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY)
    .then((raw) => {
      seen = raw ? (JSON.parse(raw) as CaseSeen) : null;
      listeners.forEach((l) => l(seen));
    })
    .catch(() => undefined);
}

export function markCaseSeen(id: string) {
  seen = { day: localDay(new Date()), id };
  listeners.forEach((l) => l(seen));
  void AsyncStorage.setItem(KEY, JSON.stringify(seen)).catch(() => undefined);
}

/** The case of the day and whether it is still «новое». */
export function useCaseOfDay(): { item: ZhItem | undefined; isNew: boolean } {
  const { user, lang, log, reviews } = useApp();
  const [s, setS] = useState(seen);
  useEffect(() => {
    load();
    listeners.add(setS);
    setS(seen);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  const item = user ? caseOfDay(zhumbaktar(user.studentId, lang, 'reading', log, reviews)) : undefined;
  return { item, isNew: caseIsNew(item, s, localDay(new Date())) };
}

export const caseTitle = (item: ZhItem, t: (k: MessageKey, p?: Record<string, string | number>) => string) =>
  item.task.format === 'investigation' ? item.task.title : t('v2.zh.caseOf', { text: item.task.question.split('?')[0] ?? '' });

/** The big «Дело дня» card: Home and the case tab. The whole card is the button. */
export function CaseOfDayCard({ item, isNew }: { item: ZhItem; isNew: boolean }) {
  const { t } = useApp();
  const title = caseTitle(item, t);
  return (
    <Tile
      tint="sky"
      style={{ padding: 18, minHeight: 150 }}
      onPress={() => {
        markCaseSeen(item.task.id);
        router.push(item.href);
      }}
      label={`${t('v2.cases.today')}: ${title}`}
    >
      <FigmaSvg name="lensQ" width={64} style={{ position: 'absolute', right: 14, top: 14 }} />
      <Row gap={6}>
        <TypeTag label={t('v2.cases.today')} icon="lens" tint="white" />
        {isNew && <Tag label={t('v2.cases.new')} bg={colors.button} framed />}
      </Row>
      <Txt v="d3" style={{ marginTop: space.md, fontSize: 19, lineHeight: 24, paddingRight: 70 }} numberOfLines={3}>
        {title}
      </Txt>
      <View style={{ marginTop: space.sm }}>
        <Txt v="small" color={colors.ink}>
          {t(`v2.zh.status.${item.status}` as MessageKey)}
        </Txt>
      </View>
      <Row gap={4} style={{ marginTop: space.md }}>
        <Txt v="label" style={{ fontFamily: fonts.black }}>
          {t('v2.cases.open')} →
        </Txt>
      </Row>
    </Tile>
  );
}
