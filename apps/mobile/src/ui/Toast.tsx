import { useEffect, useRef } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MessageKey } from '../i18n';
import { useApp } from '../state/AppState';
import { Icon } from './Icon';
import { Txt } from './kit';
import { useReducedMotion } from './motion';
import { COLUMN_WIDTH, colors, pressShadow, space } from './theme';

const SHOW_MS = 8_000;
const PAGES = { graded: '/profile', newPack: '/practice', achievement: '/profile', dayCounted: '/streak' } as const;
const ICONS = { graded: 'check', newPack: 'practice', achievement: 'bolt', dayCounted: 'bolt' } as const;
const NATIVE = Platform.OS !== 'web';
/** Dragged up this far, or flicked up, it goes away; less, it comes back. */
const DISMISS_DY = -36;
const DISMISS_VY = -0.5;
/** Dragged down it only gives a little, like a banner on a phone. */
const PULL_DOWN = 0.2;

/**
 * News from automatic syncs, one at a time, like a banner on a phone: it
 * slides in from the top, follows the finger, and a swipe up removes it
 * (less than a swipe and it springs back). A tap opens where the news is, if
 * the student is not in a session. It hides by itself after a while, but not
 * while held.
 */
export function Toast() {
  const { notices, dismissNotice, t, lang, inSession } = useApp();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const notice = notices[0];
  const y = useRef(new Animated.Value(-120)).current;
  const held = useRef(false);
  // The latest values for the gesture handlers, which are made once.
  const current = useRef({ notice, dismissNotice, reduce });
  current.current = { notice, dismissNotice, reduce };

  const leave = (then?: () => void) => {
    const n = current.current.notice;
    Animated.timing(y, { toValue: -160, duration: current.current.reduce ? 0 : 180, easing: Easing.in(Easing.cubic), useNativeDriver: NATIVE }).start(() => {
      if (n) current.current.dismissNotice(n.id);
      then?.();
    });
  };

  // In from the top for every new notice.
  useEffect(() => {
    if (!notice) return;
    if (reduce) y.setValue(0);
    else {
      y.setValue(-120);
      Animated.spring(y, { toValue: 0, useNativeDriver: NATIVE, bounciness: 6, speed: 14 }).start();
    }
    const timer = setInterval(() => {
      if (!held.current) {
        clearInterval(timer);
        leave();
      }
    }, SHOW_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice?.id]);

  const pan = useRef(
    PanResponder.create({
      // A tap stays a tap: the drag takes over only once the finger moves.
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => {
        held.current = true;
      },
      onPanResponderMove: (_e, g) => y.setValue(g.dy < 0 ? g.dy : g.dy * PULL_DOWN),
      onPanResponderRelease: (_e, g) => {
        held.current = false;
        if (g.dy < DISMISS_DY || g.vy < DISMISS_VY) leave();
        else Animated.spring(y, { toValue: 0, useNativeDriver: NATIVE, bounciness: 8 }).start();
      },
      onPanResponderTerminate: () => {
        held.current = false;
        Animated.spring(y, { toValue: 0, useNativeDriver: NATIVE }).start();
      },
    }),
  ).current;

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
  const opacity = y.interpolate({ inputRange: [-120, -40, 0], outputRange: [0, 0.6, 1], extrapolate: 'clamp' });

  return (
    <Animated.View style={[styles.layer, { top: insets.top + space.sm, opacity, transform: [{ translateY: y }] }]} pointerEvents="box-none">
      <Animated.View style={styles.wrap} {...pan.panHandlers}>
        <Pressable
          onPress={open}
          accessibilityRole="alert"
          accessibilityLabel={text}
          accessibilityHint={t('toast.swipeHint')}
          accessibilityActions={[{ name: 'dismiss', label: t('toast.dismiss') }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'dismiss' && leave()}
          style={StyleSheet.flatten([styles.toast, pressShadow])}
        >
          <Icon name={ICONS[event.kind]} color={colors.ink} />
          <Txt v="label" style={{ flex: 1 }}>
            {text}
          </Txt>
        </Pressable>
        {/* The grabber says it can be swiped away. */}
        <Animated.View style={styles.grabber} pointerEvents="none" />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, paddingHorizontal: space.lg, alignItems: 'center', zIndex: 10 },
  wrap: { width: '100%', maxWidth: COLUMN_WIDTH - 2 * space.lg, alignItems: 'center', ...(Platform.OS === 'web' ? { touchAction: 'none', userSelect: 'none' } : {}) } as object,
  toast: {
    width: '100%',
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    paddingBottom: space.md + 6,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.sunSoft,
  },
  grabber: { position: 'absolute', bottom: 6, width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(29,27,58,0.25)' },
});
