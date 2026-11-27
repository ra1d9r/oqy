import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { Txt } from './kit';
import { useReducedMotion } from './motion';
import { colors, space } from './theme';

const NATIVE = Platform.OS !== 'web';

/**
 * A titled part of a list that folds: the header (icon, title, «N из M»,
 * a chevron) toggles it. Open by default. Used where one long mixed list was
 * hard to read: today's tasks by subject, жұмбақтар by type.
 */
export function Section({ title, icon, count, children, defaultOpen = true }: { title: string; icon?: IconName; count?: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const reduce = useReducedMotion();
  const turn = useRef(new Animated.Value(defaultOpen ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: reduce ? 0 : 160, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [open, reduce, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });

  return (
    <View style={{ marginBottom: space.md }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={count ? `${title}, ${count}` : title}
        style={({ pressed }) => [styles.head, pressed && { opacity: 0.7 }]}
      >
        {icon ? (
          <View style={styles.icon}>
            <Icon name={icon} size={16} strokeWidth={2.2} color={colors.ink} />
          </View>
        ) : null}
        <Txt v="d3" header style={{ flex: 1, fontSize: 18 }} numberOfLines={1}>
          {title}
        </Txt>
        {count ? (
          <Txt v="caption" color={colors.ink2} numberOfLines={1} style={{ flexShrink: 0 }}>
            {count}
          </Txt>
        ) : null}
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Icon name="chev" size={18} strokeWidth={2.4} color={colors.ink} />
        </Animated.View>
      </Pressable>
      {open ? <View style={{ marginTop: space.sm }}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  icon: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
