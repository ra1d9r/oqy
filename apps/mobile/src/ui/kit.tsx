import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from './Icon';
import type { IconName } from './icons';
import { COLUMN_WIDTH, colors, space } from './theme';

/** Small UI kit: large touch targets (>= 48 px), no animations, so it stays smooth on cheap phones. */
export { colors, space };

export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>{children}</View>
      </ScrollView>
      {footer ? (
        <View style={styles.footer}>
          <View style={styles.column}>{footer}</View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/** Shown until the device storage is read: redirecting earlier would send a registered student to registration. */
export function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <Text style={styles.title} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <Text style={styles.heading} accessibilityRole="header">
      {children}
    </Text>
  );
}

/** Card title with its icon. */
export function CardHeader({ icon, title }: { icon: IconName; title: string }) {
  return (
    <View style={styles.cardHeader}>
      <Icon name={icon} color={colors.navy} />
      <Text style={[styles.heading, styles.cardHeaderText]} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

/** Small caption above or beside a value. */
export function Kicker({ children }: { children: ReactNode }) {
  return <Text style={styles.kicker}>{children}</Text>;
}

export function Body({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[styles.body, muted && styles.muted, style]}>{children}</Text>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

type ButtonKind = 'primary' | 'secondary' | 'ghost';

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      aria-disabled={!!disabled}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' && { backgroundColor: pressed ? colors.primaryPressed : colors.primary },
        kind === 'secondary' && [styles.buttonSecondary, pressed && { backgroundColor: colors.primarySoft }],
        kind === 'ghost' && [styles.buttonGhost, pressed && { backgroundColor: colors.track }],
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text style={[styles.buttonText, kind !== 'primary' && { color: colors.primary }]}>{title}</Text>
    </Pressable>
  );
}

/** Selectable row for options and fragments. `marker` is a letter or a number. */
export function Choice({
  marker,
  text,
  selected,
  onPress,
  tone,
  disabled,
}: {
  marker: string;
  text: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: 'good' | 'warn';
  disabled?: boolean;
}) {
  const toneStyle = tone === 'good' ? styles.choiceGood : tone === 'warn' ? styles.choiceWarn : null;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      accessibilityRole="radio"
      aria-checked={!!selected}
      aria-disabled={!!disabled}
      style={[styles.choice, selected && styles.choiceSelected, toneStyle]}
    >
      <View style={[styles.marker, selected && styles.markerSelected]}>
        <Text style={[styles.markerText, selected && { color: colors.onPrimary }]}>{marker}</Text>
      </View>
      <Text style={styles.choiceText}>{text}</Text>
    </Pressable>
  );
}

export function Pill({ text, onPress, selected }: { text: string; onPress: () => void; selected: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      aria-checked={selected}
      style={[styles.pill, selected && styles.pillSelected]}
    >
      <Text style={[styles.pillText, selected && { color: colors.onPrimary }]}>{text}</Text>
    </Pressable>
  );
}

export function ProgressBar({ value, tone = 'primary' }: { value: number; tone?: 'primary' | 'teal' }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: colors[tone] }]} />
    </View>
  );
}

export function Notice({ text, tone = 'info' }: { text: string; tone?: 'info' | 'good' | 'warn' }) {
  const bg = tone === 'good' ? colors.goodSoft : tone === 'warn' ? colors.warnSoft : colors.infoSoft;
  const fg = tone === 'good' ? colors.good : tone === 'warn' ? colors.warn : colors.info;
  return (
    <View style={[styles.notice, { backgroundColor: bg }]} accessibilityLiveRegion="polite">
      <Text style={[styles.noticeText, { color: fg }]}>{text}</Text>
    </View>
  );
}

const AVATAR_COLORS = ['#274779', '#0057D9', '#2F6F75', '#5B4B7A', '#A33E00', '#3B4A6B'];

/** Initials on a colour picked from the student id: no photos, no network. */
export function Avatar({ name, seed, size = 56 }: { name: string; seed: string; size?: number }) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || '?';
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const bg = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.38 }]}>{initials}</Text>
    </View>
  );
}

export const Gap = ({ size = space.lg }: { size?: number }) => <View style={{ height: size }} />;

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  scroll: { paddingHorizontal: space.lg + 4, paddingVertical: space.xl },
  column: { width: '100%', maxWidth: COLUMN_WIDTH, alignSelf: 'center' },
  footer: {
    paddingHorizontal: space.lg + 4,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: colors.text, marginBottom: space.sm },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: '700', color: colors.text, marginBottom: space.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  cardHeaderText: { flex: 1, marginBottom: 0 },
  kicker: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.muted },
  body: { fontSize: 17, lineHeight: 25, color: colors.text },
  muted: { color: colors.muted },
  label: { fontSize: 15, fontWeight: '600', color: colors.muted, marginBottom: space.sm, letterSpacing: 0.2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: space.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: space.lg,
  },
  button: {
    minHeight: 54,
    borderRadius: 8,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: space.xs,
  },
  buttonSecondary: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.surface },
  buttonGhost: { backgroundColor: 'transparent' },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { fontSize: 17, fontWeight: '700', color: colors.onPrimary, textAlign: 'center' },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: space.sm,
  },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  choiceGood: { borderColor: colors.good, backgroundColor: colors.goodSoft },
  choiceWarn: { borderColor: colors.warn, backgroundColor: colors.warnSoft },
  choiceText: { flex: 1, fontSize: 17, lineHeight: 24, color: colors.text },
  marker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  markerText: { fontSize: 15, fontWeight: '700', color: colors.muted },
  pill: {
    minHeight: 48,
    minWidth: 64,
    paddingHorizontal: space.lg,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: 17, fontWeight: '600', color: colors.text },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  notice: { borderRadius: 8, padding: space.md, marginVertical: space.sm },
  noticeText: { fontSize: 16, lineHeight: 23 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700' },
});
