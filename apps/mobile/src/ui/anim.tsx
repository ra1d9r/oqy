import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { duration, spring, stagger, useReducedMotion } from './motion';

/**
 * Small motion parts shared by the kit and the screens. Each one checks the
 * reduced-motion setting itself.
 */

// ---------------------------------------------------------------------------
// Press: scale 0.96 and a 2 px push into the shadow, a spring back on release
// ---------------------------------------------------------------------------

export function usePressMotion() {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  const [pressed, setPressed] = useState(false);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: p.value * 2 }, { scale: 1 - p.value * 0.04 }],
  }));
  return {
    pressed,
    style,
    onPressIn: () => {
      setPressed(true);
      if (!reduce) p.value = withTiming(1, { duration: 70 });
    },
    onPressOut: () => {
      setPressed(false);
      if (reduce) p.value = 0;
      else p.value = withSpring(0, spring.press);
    },
  };
}

// ---------------------------------------------------------------------------
// Appear: cards come in one after another, once, when the screen is opened
// ---------------------------------------------------------------------------

export function Appear({ index = 0, children, style }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const o = useSharedValue(0);
  const y = useSharedValue(reduce ? 0 : stagger.shift);
  useEffect(() => {
    if (reduce) {
      y.value = 0;
      o.value = withTiming(1, { duration: duration.fast });
      return;
    }
    const delay = Math.min(index, stagger.maxItems - 1) * stagger.step;
    o.value = withDelay(delay, withTiming(1, { duration: duration.slow, easing: Easing.out(Easing.cubic) }));
    y.value = withDelay(delay, withTiming(0, { duration: duration.slow, easing: Easing.out(Easing.cubic) }));
    // Once per mount: later renders do not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const anim = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

// ---------------------------------------------------------------------------
// Numbers that run up to their value
// ---------------------------------------------------------------------------

export function useCountUp(value: number, ms: number = duration.count): number {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(reduce ? value : 0);
  useEffect(() => {
    if (reduce || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = from.current;
    const t0 = Date.now();
    let frame = 0;
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = Math.round(start + (value - start) * eased);
      setShown(v);
      from.current = v;
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, ms, reduce]);
  return shown;
}

// ---------------------------------------------------------------------------
// Progress: a full-width fill slid in from the left (transform only)
// ---------------------------------------------------------------------------

export function ProgressFill({ pct, color, height = 8, radius = 4 }: { pct: number; color: string; height?: number; radius?: number }) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const k = useSharedValue(reduce ? pct : 0);
  useEffect(() => {
    if (reduce) k.value = pct;
    else k.value = withTiming(pct, { duration: duration.progress, easing: Easing.out(Easing.cubic) });
  }, [pct, reduce, k]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateX: -w * (1 - k.value / 100) }] }));
  return (
    <View style={{ height, borderRadius: radius, overflow: 'hidden' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Animated.View style={[{ height, borderRadius: radius, width: '100%', backgroundColor: color, opacity: w ? 1 : 0 }, anim]} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Answer feedback: a hop for a right answer, a shake for a wrong one
// ---------------------------------------------------------------------------

export function useAnswerMotion(kind: 'right' | 'wrong' | null) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  const x = useSharedValue(0);
  useEffect(() => {
    if (!kind || reduce) return;
    if (kind === 'right') s.value = withSequence(withTiming(1.04, { duration: 110 }), withSpring(1, spring.pop));
    else x.value = withSequence(...[-6, 6, -4, 4, 0].map((v) => withTiming(v, { duration: 48 })));
  }, [kind, reduce, s, x]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { scale: s.value }] }));
}

/** A check mark that pops in. */
export function PopIn({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(reduce ? 1 : 0.3);
  const o = useSharedValue(0);
  useEffect(() => {
    o.value = withTiming(1, { duration: reduce ? duration.fast : 140 });
    if (!reduce) s.value = withSpring(1, spring.pop);
  }, [reduce, s, o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

// ---------------------------------------------------------------------------
// Confetti: a short burst of flat pieces, decorative
// ---------------------------------------------------------------------------

const PIECES = ['#ffc93d', '#2f6fd0', '#0f7f5b', '#e2552a', '#b9a6ff', '#ffc93d', '#2f6fd0', '#e2552a', '#0f7f5b', '#b9a6ff', '#ffd45e', '#178a66'];

export function Confetti({ run }: { run: boolean }) {
  const reduce = useReducedMotion();
  if (!run || reduce) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {PIECES.map((c, i) => (
        <Piece key={i} color={c} i={i} />
      ))}
    </View>
  );
}

function Piece({ color, i }: { color: string; i: number }) {
  const k = useSharedValue(0);
  const angle = -Math.PI / 2 + ((i / (PIECES.length - 1)) - 0.5) * Math.PI * 1.1;
  const reach = 70 + (i % 3) * 22;
  useEffect(() => {
    k.value = withTiming(1, { duration: 750, easing: Easing.out(Easing.quad) });
  }, [k]);
  const anim = useAnimatedStyle(() => ({
    opacity: k.value < 0.75 ? 1 : (1 - k.value) * 4,
    transform: [
      { translateX: Math.cos(angle) * reach * k.value },
      { translateY: Math.sin(angle) * reach * k.value + 60 * k.value * k.value },
      { rotate: `${k.value * (i % 2 ? 260 : -220)}deg` },
    ],
  }));
  return <Animated.View style={[{ position: 'absolute', width: 8, height: 12, borderRadius: 2, backgroundColor: color, borderWidth: 1, borderColor: '#1d1b3a' }, anim]} />;
}

// ---------------------------------------------------------------------------
// Pulse: a soft endless beat (the «new» dot)
// ---------------------------------------------------------------------------

export function Pulse({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    if (reduce) {
      cancelAnimation(s);
      s.value = 1;
      return;
    }
    s.value = withRepeat(withSequence(withTiming(1.3, { duration: 700 }), withTiming(1, { duration: 700 })), -1);
    return () => cancelAnimation(s);
  }, [reduce, s]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: 2.2 - s.value }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}
