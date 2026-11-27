import { useContext, useRef, useState, type ReactNode } from 'react';
import {
  Image,
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import Animated from 'react-native-reanimated';
import type { AvatarPicture } from '@orleu/core';
import { PopIn, ProgressFill, useAnswerMotion, usePressMotion } from './anim';
import { haptic } from './motion';
import { AVATAR_PICTURE_SVG } from './avatarPictures';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { DisplaySwapped, KazakhScript, kazakhDisplayFont } from './script';
import { colors, fonts, pressShadow, pressedShadow, radius, space, stroke, tints, type, type Tint, type TypeName } from './theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * The design kit. One rule runs through it: what can be pressed has an ink
 * outline and a hard shadow (Tile, Button, Chip); what only informs is a
 * tinted block without outline (Box) or a white panel with a thin line.
 */
export { colors, space };

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** «10 %», «8 000 ₸», «5 мин»: the number and its unit never part at a line break (a no-break space). */
export const keepUnits = (text: string) => text.replace(/(\d) (%|₸|(?:мин|км|м|с|ч)(?![а-яёА-ЯЁa-z]))/g, '$1\u00a0$2');

export function Txt({
  v = 'body',
  color,
  center,
  style,
  numberOfLines,
  children,
  header,
}: {
  v?: TypeName;
  color?: string;
  center?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  header?: boolean;
  children: ReactNode;
}) {
  const kazakh = useContext(KazakhScript);
  const inside = useContext(DisplaySwapped);
  const flat = StyleSheet.flatten([type[v], color ? { color } : null, center ? { textAlign: 'center' } : null, style]);
  const swap = kazakhDisplayFont(kazakh, flat?.fontFamily, children, inside);
  const text = (
    <Text
      style={swap ? [flat, { fontFamily: swap }] : flat}
      numberOfLines={numberOfLines}
      accessibilityRole={header ? 'header' : undefined}
    >
      {typeof children === 'string' ? keepUnits(children) : Array.isArray(children) ? children.map((c) => (typeof c === 'string' ? keepUnits(c) : c)) : children}
    </Text>
  );
  // A switched heading: its nested parts switch too, the heading stays in one font.
  return swap && !inside ? <DisplaySwapped.Provider value>{text}</DisplaySwapped.Provider> : text;
}

export const Title = ({ children }: { children: ReactNode }) => <Txt v="d1" header>{children}</Txt>;
export const Heading = ({ children }: { children: ReactNode }) => <Txt v="d2" header>{children}</Txt>;
export const Kicker = ({ children, color }: { children: ReactNode; color?: string }) => <Txt v="kicker" color={color}>{children}</Txt>;
export const Body = ({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: StyleProp<TextStyle> }) => (
  <Txt v="body" color={muted ? colors.ink2 : colors.ink} style={style}>
    {children}
  </Txt>
);
export const Label = ({ children }: { children: ReactNode }) => <Txt v="label">{children}</Txt>;

export const Gap = ({ size = space.lg }: { size?: number }) => <View style={{ height: size }} />;
export const Row = ({ children, gap = space.sm, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
);

// ---------------------------------------------------------------------------
// Screen frame
// ---------------------------------------------------------------------------

export function Screen({
  children,
  footer,
  header,
  bg = colors.bg,
  padTop = space.sm,
  overlay,
}: {
  children: ReactNode;
  footer?: ReactNode;
  header?: ReactNode;
  bg?: string;
  padTop?: number;
  /** A CenterDialog: drawn over this screen only, outside the scroll. */
  overlay?: ReactNode;
}) {
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: bg }]} edges={['top', 'left', 'right']}>
      {header}
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: padTop }]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer ? <View style={[styles.footer, { backgroundColor: bg }]}>{footer}</View> : null}
      {overlay}
    </SafeAreaView>
  );
}

/** Top bar of a pushed screen: back (or close), a small title, an optional action. */
export function Header({ title, onBack, close, right }: { title?: string; onBack?: () => void; close?: boolean; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      {onBack ? <IconButton icon={close ? 'close' : 'back'} label={close ? 'Закрыть' : 'Назад'} onPress={onBack} /> : <View style={styles.iconBtn} />}
      <Txt v="kicker" center style={{ flex: 1 }} numberOfLines={1}>
        {title ?? ''}
      </Txt>
      {right ?? <View style={styles.iconBtn} />}
    </View>
  );
}

/** Without `onPress` the button is shown dimmed and does nothing. */
export function IconButton({ icon, label, onPress, framed }: { icon: IconName; label: string; onPress?: () => void; framed?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={!onPress}
      style={({ pressed }) => [styles.iconBtn, framed && styles.iconFramed, pressed && { backgroundColor: colors.line }, !onPress && { opacity: 0.35 }]}
    >
      <Icon name={icon} color={colors.ink} />
    </Pressable>
  );
}

/** Shown until device storage is read: redirecting earlier would send a registered student to registration. */
export function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.ink} size="large" />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Pressables
// ---------------------------------------------------------------------------

/**
 * Runs `onPress` once until it settles. A second tap while the first one is
 * still running does nothing: no double answers, no double submits.
 */
function useGuardedPress(onPress?: () => unknown) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const run = () => {
    if (!onPress || busy.current) return;
    const out = onPress();
    if (out instanceof Promise) {
      busy.current = true;
      setPending(true);
      void out.finally(() => {
        busy.current = false;
        setPending(false);
      });
    }
  };
  return { run, pending };
}

type ButtonKind = 'primary' | 'secondary' | 'ghost';

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  small,
  icon,
}: {
  title: string;
  onPress: () => unknown;
  kind?: ButtonKind;
  disabled?: boolean;
  small?: boolean;
  icon?: IconName;
}) {
  const { run, pending } = useGuardedPress(onPress);
  const off = !!disabled || pending;
  const press = usePressMotion();
  return (
    <AnimatedPressable
      onPress={() => {
        if (kind === 'primary') haptic.tap();
        run();
      }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={title}
      aria-disabled={off}
      style={[
        StyleSheet.flatten([
          styles.button,
          small && styles.buttonSmall,
          kind === 'primary' && { backgroundColor: colors.button },
          kind === 'secondary' && { backgroundColor: colors.surface },
          kind === 'ghost' && styles.buttonGhost,
          kind !== 'ghost' && !off && (press.pressed ? pressedShadow : pressShadow),
          press.pressed && kind === 'ghost' && { backgroundColor: colors.line },
          off && styles.off,
        ]),
        press.style,
      ]}
    >
      {pending ? <ActivityIndicator color={colors.ink} /> : icon ? <Icon name={icon} size={18} color={colors.ink} /> : null}
      {!pending && <Txt v="button" style={small ? { fontSize: 14 } : null}>{title}</Txt>}
    </AnimatedPressable>
  );
}

/** A clickable card: ink outline, hard shadow, a tint. */
export function Tile({
  children,
  onPress,
  tint = 'white',
  style,
  label,
  flat,
}: {
  children: ReactNode;
  onPress?: () => unknown;
  tint?: Tint;
  style?: StyleProp<ViewStyle>;
  label?: string;
  /** Done or locked: keeps the frame, drops the shadow. */
  flat?: boolean;
}) {
  const { run } = useGuardedPress(onPress);
  const press = usePressMotion();
  return (
    <AnimatedPressable
      onPress={onPress ? run : undefined}
      onPressIn={onPress ? press.onPressIn : undefined}
      onPressOut={onPress ? press.onPressOut : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      style={[
        StyleSheet.flatten([styles.tile, { backgroundColor: tints[tint] }, flat ? styles.tileFlat : press.pressed ? pressedShadow : pressShadow, style]),
        press.style,
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** A passive tinted block: information, not an action. */
export function Box({ children, tint = 'sun', style }: { children: ReactNode; tint?: Tint; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.box, { backgroundColor: tints[tint] }, style]}>{children}</View>;
}

/**
 * In place of an empty screen part: what will appear here and the next step,
 * with an optional button. Never a bare «мало данных».
 */
export function EmptyHint({ icon, text, action, onAction, title }: { icon: IconName; text: string; action?: string; onAction?: () => void; title?: string }) {
  return (
    <Box tint="sky" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: 14 }}>
      <Icon name={icon} size={22} strokeWidth={2} color={colors.ink} />
      <View style={{ flex: 1, gap: space.sm }}>
        {title ? <Txt v="kicker">{title}</Txt> : null}
        <Txt v="small" color={colors.ink}>
          {text}
        </Txt>
        {action && onAction && <Button small title={action} onPress={onAction} />}
      </View>
    </Box>
  );
}

/** White panel with a thin line: lists and settings. */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}
/** Kept for older screens. */
export const Card = Panel;

export function Chip({
  label,
  on,
  onPress,
  role = 'radio',
  a11yLabel,
  icon,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  role?: 'radio' | 'button';
  a11yLabel?: string;
  icon?: IconName;
}) {
  const press = usePressMotion();
  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole={role}
      accessibilityLabel={a11yLabel}
      aria-checked={role === 'radio' ? !!on : undefined}
      style={[StyleSheet.flatten([styles.chip, on && styles.chipOn, press.pressed && !on && { backgroundColor: colors.locked }]), press.style]}
    >
      <Txt v="label" color={on ? colors.surface : colors.ink} style={{ fontSize: 13.5 }}>
        {label}
      </Txt>
      {icon ? <Icon name={icon} size={14} strokeWidth={2.2} color={on ? colors.surface : colors.ink} /> : null}
    </AnimatedPressable>
  );
}
export const Pill = ({ text, onPress, selected }: { text: string; onPress: () => void; selected: boolean }) => (
  <Chip label={text} on={selected} onPress={onPress} />
);

/** Segmented switch: Чтение / Математика, Сегодня / Чтение / Математика. */
export function Seg<K extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly { key: K; label: string; icon?: IconName }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <View style={styles.seg} accessibilityRole="tablist">
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} accessibilityRole="tab" aria-selected={on} style={({ pressed }) => [styles.segItem, pressed && !on && { backgroundColor: colors.locked }, on && styles.segOn]}>
            {it.icon ? <Icon name={it.icon} size={17} color={on ? colors.surface : colors.ink} /> : null}
            <Txt v="label" color={on ? colors.surface : colors.ink} style={{ fontSize: 14 }}>
              {it.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Small parts
// ---------------------------------------------------------------------------

/** Uppercase label in a frame: subject or format of a task. */
export function TypeTag({ label, icon, tint = 'white' }: { label: string; icon?: IconName; tint?: Tint }) {
  return (
    <View style={[styles.typeTag, { backgroundColor: tints[tint] }]}>
      {icon ? <Icon name={icon} size={13} strokeWidth={2.2} color={colors.ink} /> : null}
      <Txt v="kicker" color={colors.ink} style={{ fontSize: 10.5 }}>
        {label}
      </Txt>
    </View>
  );
}

/** Status pill: «Новое», «В работе», «Раскрыто». */
export function Tag({ label, bg = colors.surface, framed }: { label: string; bg?: string; framed?: boolean }) {
  return (
    <View style={[styles.tag, { backgroundColor: bg }, framed && { borderWidth: 1.5, borderColor: colors.ink }]}>
      <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.extra }}>
        {label}
      </Txt>
    </View>
  );
}

/** Three rising bars: difficulty 1–3. */
export function DiffBars({ level }: { level: 1 | 2 | 3 }) {
  return (
    <View style={styles.diff} accessibilityLabel={`Сложность ${level} из 3`}>
      {[7, 10, 13].map((h, i) => (
        <View key={h} style={[styles.diffBar, { height: h, backgroundColor: i < level ? colors.ink : 'rgba(29,27,58,0.2)' }]} />
      ))}
    </View>
  );
}

export function ProgressBar({ value, color = colors.ink, track = colors.line }: { value: number; color?: string; track?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View style={[styles.track, { backgroundColor: track }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
      <ProgressFill pct={pct} color={color} />
    </View>
  );
}

type NoticeTone = 'info' | 'sun' | 'good' | 'warn' | 'bad';
const NOTICE_BG: Record<NoticeTone, string> = { info: colors.info, sun: colors.sunSoft, good: colors.okSoft, warn: colors.sunSoft, bad: colors.badSoft };

export function Notice({ text, tone = 'info', icon }: { text: string; tone?: NoticeTone; icon?: IconName }) {
  return (
    <View style={[styles.notice, { backgroundColor: NOTICE_BG[tone] }]} accessibilityLiveRegion="polite">
      <Icon name={icon ?? (tone === 'good' ? 'check' : 'info')} size={20} color={colors.ink} />
      <Txt v="small" color={colors.ink} style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

/** Option or fragment row in tasks. `marker` is a letter or a number. */
export function Choice({
  marker,
  text,
  selected,
  onPress,
  tone,
  disabled,
  multi,
  extra,
}: {
  marker: string;
  text: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: 'good' | 'bad' | 'warn';
  disabled?: boolean;
  /** Several can be marked: a checkbox, not a radio. */
  multi?: boolean;
  /** Under the text: a tag shown after the answer. */
  extra?: ReactNode;
}) {
  const press = usePressMotion();
  // A right pick hops, a wrong one shakes; the right option the student missed just lights up.
  const motion = useAnswerMotion(tone === 'good' && selected ? 'right' : tone === 'bad' ? 'wrong' : null);
  const toneStyle = tone === 'good' ? styles.choiceGood : tone === 'bad' ? styles.choiceBad : tone === 'warn' ? styles.choiceWarn : null;
  const markBg = tone === 'good' ? colors.ok : tone === 'bad' ? colors.bad : selected ? colors.ink : 'transparent';
  const off = disabled || !onPress;
  return (
    <Animated.View style={[{ marginBottom: space.sm }, motion]}>
      <AnimatedPressable
        onPress={() => {
          haptic.select();
          onPress?.();
        }}
        onPressIn={off ? undefined : press.onPressIn}
        onPressOut={off ? undefined : press.onPressOut}
        disabled={off}
        accessibilityRole={multi ? 'checkbox' : 'radio'}
        accessibilityLabel={`${marker}. ${text}`}
        aria-checked={!!selected}
        aria-disabled={!!disabled}
        style={[
          StyleSheet.flatten([styles.choice, press.pressed && !selected && { borderColor: colors.ink2 }, selected && !tone && [styles.choiceSel, pressShadow], toneStyle]),
          press.style,
        ]}
      >
        <View style={[styles.marker, { backgroundColor: markBg, borderColor: tone === 'good' ? colors.ok : tone === 'bad' ? colors.bad : colors.ink }]}>
          {tone === 'good' ? (
            <PopIn>
              <Icon name="check" size={16} strokeWidth={3} color={colors.surface} />
            </PopIn>
          ) : tone === 'bad' ? (
            <Icon name="close" size={14} strokeWidth={3} color={colors.surface} />
          ) : (
            <Txt v="label" color={markBg === 'transparent' ? colors.ink : colors.surface} style={{ fontSize: 13 }}>
              {marker}
            </Txt>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Txt v="label" style={{ fontFamily: fonts.semi, lineHeight: 21 }}>
            {text}
          </Txt>
          {extra}
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Avatar
// ---------------------------------------------------------------------------

export const AVATAR_COLORS = ['#2f6fd0', '#e2552a', '#178a66', '#8b5cf6', '#c2410c', '#0e7490', '#be185d', '#1d1b3a'] as const;
export const AVATAR_PATTERNS = 4;

/** A letter on a colour with a simple pattern. No photos, no generated portraits. Guests get an outline. */
/**
 * The student's avatar on its colour: the own photo if there is one, else a
 * picture of the set, else the first letter of the name with a pattern.
 */
export function Avatar({
  name,
  color = AVATAR_COLORS[0],
  pattern = 0,
  size = 56,
  picture,
  image,
}: {
  name: string | null;
  color?: string;
  pattern?: number;
  size?: number;
  picture?: AvatarPicture;
  image?: string;
}) {
  if (image) {
    return (
      <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
        <Image source={{ uri: image }} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      </View>
    );
  }
  if (picture && AVATAR_PICTURE_SVG[picture]) {
    return (
      <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
        <SvgXml xml={AVATAR_PICTURE_SVG[picture]} width={size * 0.92} height={size * 0.92} />
      </View>
    );
  }
  if (!name) {
    return (
      <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: '#ece8df', borderColor: colors.ink2 }]}>
        <Icon name="user" size={size * 0.5} strokeWidth={1.6} color={colors.ink2} />
      </View>
    );
  }
  const letter = name.trim().slice(0, 1).toUpperCase() || '?';
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
      {pattern === 1 && <View style={[styles.patStripe, { width: size * 0.5, height: size * 2, left: size * 0.45, top: -size * 0.5 }]} />}
      {pattern === 2 && <View style={[styles.patDot, { width: size * 1.1, height: size * 1.1, borderRadius: size, right: -size * 0.55, bottom: -size * 0.55 }]} />}
      {pattern === 3 && <View style={[styles.patBand, { height: size * 0.4 }]} />}
      <Txt v="d1" color={colors.surface} style={{ fontSize: size * 0.42, lineHeight: size * 0.5 }}>
        {letter}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  scroll: { paddingHorizontal: space.xl, paddingBottom: space.xxl },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.md + 2, borderTopWidth: 1, borderTopColor: colors.line, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 52, paddingLeft: space.sm, paddingRight: space.md },
  iconBtn: { width: 44, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  iconFramed: { borderWidth: stroke, borderColor: colors.ink, backgroundColor: colors.surface, ...pressShadow },
  button: {
    minHeight: 54,
    borderRadius: radius.md,
    borderWidth: stroke,
    borderColor: colors.ink,
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  buttonSmall: { minHeight: 44, borderRadius: radius.sm, paddingHorizontal: 14, alignSelf: 'flex-start' },
  buttonGhost: { borderWidth: 0, backgroundColor: 'transparent' },
  off: { opacity: 0.45 },
  tile: { borderWidth: stroke, borderColor: colors.ink, borderRadius: radius.lg, padding: space.lg, overflow: 'hidden' },
  tileFlat: { borderColor: colors.line2 },
  box: { borderRadius: 18, borderWidth: stroke, borderColor: colors.ink, paddingVertical: 14, paddingHorizontal: space.lg },
  panel: { backgroundColor: colors.surface, borderWidth: stroke, borderColor: colors.ink, borderRadius: 18, paddingHorizontal: space.lg },
  chip: { height: 44, flexDirection: 'row', gap: 6, paddingHorizontal: 16, borderRadius: 18, borderWidth: stroke, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink },
  seg: { flexDirection: 'row', backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 14, padding: 3, gap: 3 },
  segItem: { flex: 1, height: 44, borderRadius: 10, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.ink },
  typeTag: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 24, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1.5, borderColor: colors.ink, alignSelf: 'flex-start' },
  tag: { height: 24, paddingHorizontal: 9, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  diff: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  diffBar: { width: 5, borderRadius: 2 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, borderWidth: stroke, borderColor: colors.ink },
  choice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    padding: 14,
    borderRadius: 14,
    borderWidth: stroke,
    borderColor: colors.line2,
    backgroundColor: colors.surface,
  },
  choiceSel: { borderColor: colors.ink },
  choiceGood: { borderColor: colors.ok, backgroundColor: colors.okSoft },
  choiceBad: { borderColor: colors.bad, backgroundColor: colors.badSoft },
  choiceWarn: { borderColor: colors.sun, backgroundColor: colors.sunSoft },
  marker: { width: 28, height: 28, borderRadius: 8, borderWidth: stroke, alignItems: 'center', justifyContent: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: stroke, borderColor: colors.ink },
  patStripe: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.22)', transform: [{ rotate: '45deg' }] },
  patDot: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.2)' },
  patBand: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.18)' },
});
