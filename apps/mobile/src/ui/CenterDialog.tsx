import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Icon } from './Icon';
import { duration, spring, useReducedMotion } from './motion';
import { colors, hardShadow, space, strokeThick } from './theme';

/**
 * A dialog in the middle of the screen it belongs to, not a system modal:
 * it covers only that screen, so the tab bar below stays visible and lit.
 * Closes on a tap outside the card, on «✕» and on the system «back» (Escape
 * on the web). The dim layer is a sibling of the card, never its parent: a
 * button inside a button breaks hydration on the web.
 *
 * Put it last inside the screen's root view (Screen takes it as `overlay`).
 */
export function CenterDialog({
  visible,
  onClose,
  label,
  closeLabel,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  /** What the dialog is about, for screen readers. */
  label: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const fade = useSharedValue(0);
  const scale = useSharedValue(0.92);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      fade.value = withTiming(1, { duration: reduce ? duration.fast : duration.base });
      scale.value = reduce ? 1 : withSpring(1, spring.pop);
      return;
    }
    fade.value = withTiming(0, { duration: duration.fast }, (done) => {
      if (done) runOnJS(setMounted)(false);
    });
    if (!reduce) scale.value = withTiming(0.96, { duration: duration.fast });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // System back on Android, Escape on the web.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('keydown', onKey);
    return () => {
      sub.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('keydown', onKey);
    };
  }, [visible, onClose]);

  const dim = useAnimatedStyle(() => ({ opacity: fade.value }));
  const card = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ scale: scale.value }] }));
  if (!mounted) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} />
      </Animated.View>
      <View style={styles.center} pointerEvents="box-none">
        <Animated.View style={[styles.card, card]} accessibilityViewIsModal aria-modal role="dialog" aria-label={label}>
          {children}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            style={({ pressed }) => [styles.close, pressed && { backgroundColor: colors.line }]}
          >
            <Icon name="close" size={20} strokeWidth={2.2} color={colors.ink} />
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(29,27,58,0.45)' },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: space.lg },
  card: {
    width: '80%',
    maxWidth: 360,
    backgroundColor: colors.bg,
    borderWidth: strokeThick,
    borderColor: colors.ink,
    borderRadius: 24,
    padding: space.xl,
    paddingTop: space.xl,
    ...hardShadow,
  },
  close: { position: 'absolute', right: 6, top: 6, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
