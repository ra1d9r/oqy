import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MessageKey } from '../i18n';
import { useApp } from '../state/AppState';
import { Icon } from './Icon';
import { Txt } from './kit';
import { COLUMN_WIDTH, colors, pressShadow, space } from './theme';

const SHOW_MS = 8_000;
const PAGES = { graded: '/profile', newPack: '/practice', achievement: '/profile', dayCounted: '/streak' } as const;
const ICONS = { graded: 'check', newPack: 'practice', achievement: 'bolt', dayCounted: 'bolt' } as const;

/** News from automatic syncs, one at a time. A tap opens where the news is, if the student is not in a session. */
export function Toast() {
  const { notices, dismissNotice, t, lang, inSession } = useApp();
  const insets = useSafeAreaInsets();
  const notice = notices[0];

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => dismissNotice(notice.id), SHOW_MS);
    return () => clearTimeout(timer);
  }, [notice, dismissNotice]);

  if (!notice) return null;
  const { event } = notice;
  const text =
    event.kind === 'graded'
      ? t('toast.graded', { count: event.count, score: event.average.toLocaleString(lang) })
      : event.kind === 'newPack'
        ? t('toast.newPack', { count: event.count })
        : event.kind === 'dayCounted'
          ? t('toast.dayCounted', { n: event.days })
          : t('toast.achievement', { name: t(`ach.${event.id}` as MessageKey) });
  const open = () => {
    dismissNotice(notice.id);
    if (!inSession) router.navigate(PAGES[event.kind]);
  };

  return (
    <View style={[styles.layer, { top: insets.top + space.sm }]} pointerEvents="box-none">
      <Pressable onPress={open} accessibilityRole="alert" accessibilityLabel={text} style={StyleSheet.flatten([styles.toast, pressShadow])}>
        <Icon name={ICONS[event.kind]} color={colors.ink} />
        <Txt v="label" style={{ flex: 1 }}>
          {text}
        </Txt>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, paddingHorizontal: space.lg, alignItems: 'center', zIndex: 10 },
  toast: {
    width: '100%',
    maxWidth: COLUMN_WIDTH - 2 * space.lg,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.sunSoft,
  },
});
