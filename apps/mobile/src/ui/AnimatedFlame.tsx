import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { FLAME_SCALE, type FlameColor, type FlameShape } from '@orleu/core';
import { Flame } from './Flame';
import { useReducedMotion } from './motion';

const NATIVE = Platform.OS !== 'web';
const BREATH_MS = 1_200;
/** A sleeping flame (no streak yet) breathes twice as slowly and only a little. */
const SLEEP_MS = 2_400;
const BURST_MS = 900;
const SPARKS = 6;
/** Flashes already played, by their moment: a screen shown again does not replay one. */
const played = new Set<number>();

/**
 * The streak flame, alive: it breathes slowly (stretches up a little and
 * sways) while there is a streak, and flashes once with sparks when the day
 * has just been counted (`flash`, the moment it happened). With no streak
 * it sleeps: a muted flame with a «z» that breathes very slowly. Still when
 * the system asks for reduced motion.
 */
export function AnimatedFlame({ color, shape, phase, width = 32, flash }: { color: FlameColor; shape: FlameShape; phase: 0 | 1 | 2 | 3 | 4; width?: number; flash?: number | null }) {
  const breath = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) {
      breath.setValue(0);
      return;
    }
    const ms = phase === 0 ? SLEEP_MS : BREATH_MS;
    const half = (to: number) => Animated.timing(breath, { toValue: to, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE });
    const loop = Animated.loop(Animated.sequence([half(1), half(0)]));
    loop.start();
    return () => loop.stop();
  }, [reduce, phase, breath]);

  useEffect(() => {
    if (flash == null || reduce || played.has(flash)) return;
    played.add(flash);
    burst.setValue(0);
    Animated.timing(burst, { toValue: 1, duration: BURST_MS, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [flash, reduce, burst]);

  const box = width * FLAME_SCALE[4];
  const height = (52 / 46) * box;
  const asleep = phase === 0;
  const scaleY = breath.interpolate({ inputRange: [0, 1], outputRange: [1, asleep ? 1.03 : 1.06] });
  const rotate = breath.interpolate({ inputRange: [0, 1], outputRange: asleep ? ['0deg', '0deg'] : ['-2deg', '2deg'] });
  const pop = burst.interpolate({ inputRange: [0, 0.3, 1], outputRange: [1, 1.35, 1] });
  const sparkOpacity = burst.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] });

  return (
    <View style={{ width: box, height }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={{ transformOrigin: 'bottom', transform: [{ scale: pop }, { scaleY }, { rotate }] }}>
        <Flame color={color} shape={shape} phase={phase} width={width} asleep />
      </Animated.View>
      {Array.from({ length: SPARKS }, (_, i) => {
        const angle = (Math.PI * 2 * i) / SPARKS - Math.PI / 2;
        const reach = box * 0.85;
        const dx = burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * reach] });
        const dy = burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * reach] });
        const size = Math.max(4, box * 0.14);
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: box / 2 - size / 2,
              top: height * 0.55 - size / 2,
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: i % 2 ? color.inner : color.outer,
              borderWidth: 1,
              borderColor: '#252032',
              opacity: sparkOpacity,
              transform: [{ translateX: dx }, { translateY: dy }],
            }}
          />
        );
      })}
    </View>
  );
}
