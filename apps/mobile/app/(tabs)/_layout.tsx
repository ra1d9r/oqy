import { useEffect, useState } from 'react';
import { Redirect, usePathname } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../src/state/AppState';
import { Pulse } from '../../src/ui/anim';
import { useCaseOfDay } from '../../src/ui/CaseOfDay';
import { closeTopDialog, useDialogOpen } from '../../src/ui/dialogDim';
import { Icon } from '../../src/ui/Icon';
import type { IconName } from '../../src/ui/icons';
import { Loading, Txt } from '../../src/ui/kit';
import { duration, spring, useReducedMotion } from '../../src/ui/motion';
import { colors, fonts, lavender, space } from '../../src/ui/theme';

const TABS = [
  { name: 'index', href: '/', icon: 'home', label: 'v2.tab.home' },
  { name: 'practice', href: '/practice', icon: 'practice', label: 'v2.tab.practice' },
  { name: 'cases', href: '/cases', icon: 'lens', label: 'v2.tab.case' },
  { name: 'paths', href: '/paths', icon: 'route', label: 'v2.tab.paths' },
  { name: 'profile', href: '/profile', icon: 'user', label: 'v2.tab.profile' },
] as const;
const CENTER = 2;
const PLATE_W = 48;
const PLATE_H = 30;
/** Every tab's icon sits in a slot as tall as the round «Дело» button, so icons, labels and the plate line up. */
const ICON_SLOT = 40;
const BAR_PAD_TOP = 6;

/** Which tab a path belongs to. */
const tabOf = (path: string) => {
  const i = TABS.findIndex((tab) => tab.href !== '/' && path.startsWith(tab.href));
  return i >= 0 ? i : 0;
};

/**
 * Bottom tabs: Главная · Практика · Дело (in the middle, a little larger) ·
 * Маршруты · Профиль. A lavender plate slides to the active tab, its icon
 * hops; the dot on «Дело» beats softly while the case of the day is new.
 * Also the entry: a student without registration goes to the welcome screen;
 * the level check is offered only until the first answer.
 */
export default function TabsLayout() {
  const { ready, user, log, t } = useApp();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { isNew } = useCaseOfDay();
  const reduce = useReducedMotion();
  const active = tabOf(pathname);
  const [centers, setCenters] = useState<number[]>([]);
  const x = useSharedValue(-1);
  const plateOpacity = useSharedValue(0);
  const dialogOpen = useDialogOpen();
  const barDim = useSharedValue(0);
  useEffect(() => {
    barDim.value = withTiming(dialogOpen ? 1 : 0, { duration: reduce ? duration.fast : duration.base });
  }, [dialogOpen, reduce, barDim]);
  const barDimStyle = useAnimatedStyle(() => ({ opacity: barDim.value }));

  useEffect(() => {
    const c = centers[active];
    if (c === undefined) return;
    const to = c - PLATE_W / 2;
    // The first placement and reduced motion: no slide.
    if (x.value < 0 || reduce) x.value = to;
    else x.value = withSpring(to, spring.press);
    // The middle tab has its own round plate.
    plateOpacity.value = withTiming(active === CENTER ? 0 : 1, { duration: duration.fast });
  }, [active, centers, reduce, x, plateOpacity]);
  const plate = useAnimatedStyle(() => ({ opacity: x.value < 0 ? 0 : plateOpacity.value, transform: [{ translateX: x.value }] }));

  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  if (user.diagnostic === 'pending' && log.length === 0) return <Redirect href="/diagnostic" />;

  const onItemLayout = (i: number) => (e: LayoutChangeEvent) => {
    const { x: left, width } = e.nativeEvent.layout;
    setCenters((prev) => {
      const next = [...prev];
      next[i] = left + width / 2;
      return next;
    });
  };

  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      {/* asChild merges styles as plain objects: a style array here crashes the web build. */}
      <TabList asChild>
        <View style={StyleSheet.flatten([styles.bar, { paddingBottom: Math.max(insets.bottom, space.md) }])} accessibilityRole="tablist">
          <Animated.View style={[styles.plate, plate]} pointerEvents="none" />
          {/* Triggers stay direct children of the list: expo-router finds the tabs there. */}
          {TABS.map((tab, i) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
              <TabButton icon={tab.icon} label={t(tab.label)} center={i === CENTER} badge={i === CENTER && isNew} badgeLabel={t('v2.tab.caseNew')} onMeasure={onItemLayout(i)} />
            </TabTrigger>
          ))}
          {/* Dims with an open dialog, like the screen above; a tap here closes it. */}
          <Animated.View style={[styles.barDim, barDimStyle]} pointerEvents={dialogOpen ? 'auto' : 'none'}>
            {dialogOpen && <Pressable style={StyleSheet.absoluteFill} onPress={closeTopDialog} accessibilityRole="button" accessibilityLabel={t('v2.dialog.close')} />}
          </Animated.View>
        </View>
      </TabList>
    </Tabs>
  );
}

/** Gets its press handlers from TabTrigger. */
function TabButton({
  icon,
  label,
  center,
  badge,
  badgeLabel,
  onMeasure,
  isFocused,
  href: _href,
  ref: _ref,
  ...props
}: TabTriggerSlotProps & { icon: IconName; label: string; center?: boolean; badge?: boolean; badgeLabel: string; onMeasure: (e: LayoutChangeEvent) => void }) {
  const reduce = useReducedMotion();
  const hop = useSharedValue(1);
  useEffect(() => {
    if (!isFocused || reduce) return;
    hop.value = withSequence(withTiming(1.18, { duration: 110 }), withSpring(1, spring.pop));
  }, [isFocused, reduce, hop]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: hop.value }] }));
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={badge ? badgeLabel : label}
      aria-selected={!!isFocused}
      onLayout={onMeasure}
      style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}
    >
      {center ? (
        <Animated.View style={[styles.round, isFocused && styles.roundOn, iconStyle]}>
          <Icon name={icon} size={21} strokeWidth={2.2} color={colors.ink} />
          {badge ? (
            <Pulse style={styles.dot}>
              <View style={styles.dotInner} />
            </Pulse>
          ) : null}
        </Animated.View>
      ) : (
        <View style={styles.slot40}>
          <Animated.View style={[styles.iconBox, iconStyle]}>
            <Icon name={icon} size={20} strokeWidth={isFocused ? 2.2 : 1.8} color={isFocused ? colors.ink : colors.ink2} />
          </Animated.View>
        </View>
      )}
      <Txt v="caption" color={isFocused ? colors.ink : colors.ink2} style={{ fontFamily: isFocused ? fonts.black : fonts.extra, fontSize: 11.5 }} numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  slot: { flex: 1 },
  bar: {
    flexDirection: 'row',
    paddingTop: BAR_PAD_TOP,
    paddingHorizontal: space.xs,
    borderTopWidth: 1.5,
    borderTopColor: colors.ink,
    backgroundColor: colors.surface,
  },
  // The same dim as CenterDialog's, up over the bar's top line.
  barDim: { position: 'absolute', left: 0, right: 0, top: -2, bottom: 0, backgroundColor: 'rgba(29,27,58,0.45)' },
  plate: { position: 'absolute', left: 0, top: BAR_PAD_TOP + (ICON_SLOT - PLATE_H) / 2, width: PLATE_W, height: PLATE_H, borderRadius: PLATE_H / 2, backgroundColor: lavender },
  item: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  slot40: { height: ICON_SLOT, justifyContent: 'center' },
  iconBox: { width: PLATE_W, height: PLATE_H, alignItems: 'center', justifyContent: 'center' },
  // Inside the bar, on the same line as the other tabs: raised over the top line it crossed the border.
  round: {
    width: ICON_SLOT,
    height: ICON_SLOT,
    borderRadius: ICON_SLOT / 2,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: `0px 2px 0px 0px ${colors.ink}`,
  },
  roundOn: { backgroundColor: lavender },
  // Inside the circle's corner, ringed with its own colour: it no longer sticks out of the button.
  dot: { position: 'absolute', right: 1, top: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.button, alignItems: 'center', justifyContent: 'center' },
  dotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.bad },
});
