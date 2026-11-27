import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Motion tokens. Only `transform` and `opacity` move; everything else
 * switches at once. With reduced motion (system setting) shifts, scales,
 * cascades, confetti and shakes are off: a fade of at most `duration.fast`
 * stays, progress jumps to its value.
 */
export const duration = { fast: 120, base: 200, slow: 320, progress: 400, count: 600 } as const;

export const spring = {
  /** Press and release of buttons, cards, chips and tabs. */
  press: { damping: 18, stiffness: 420, mass: 0.6 },
  /** Dialogs, a right answer, the active tab icon. */
  pop: { damping: 12, stiffness: 260, mass: 0.7 },
} as const;

/** Cards on a screen appear one after another, this far apart, at most `maxItems` of them. */
export const stagger = { step: 60, maxItems: 8, shift: 12 } as const;

// ---------------------------------------------------------------------------
// Reduced motion
// ---------------------------------------------------------------------------

let reduced = false;
const listeners = new Set<(v: boolean) => void>();
let started = false;

/** On the web `?motion=reduce` forces the reduced mode: a way to check it without changing the system. */
const forced = () => Platform.OS === 'web' && typeof window !== 'undefined' && /[?&]motion=reduce\b/.test(window.location?.search ?? '');

function start() {
  if (started) return;
  started = true;
  const set = (v: boolean) => {
    reduced = v || forced();
    listeners.forEach((l) => l(reduced));
  };
  set(false);
  AccessibilityInfo.isReduceMotionEnabled()
    .then(set)
    .catch(() => undefined);
  AccessibilityInfo.addEventListener('reduceMotionChanged', set);
}

/** The latest known value, for code outside components. */
export const isReducedMotion = () => {
  start();
  return reduced;
};

/** True when the system asks for less motion. One listener for the whole app. */
export function useReducedMotion(): boolean {
  start();
  const [value, setValue] = useState(reduced);
  useEffect(() => {
    listeners.add(setValue);
    setValue(reduced);
    return () => {
      listeners.delete(setValue);
    };
  }, []);
  return value;
}

// ---------------------------------------------------------------------------
// Haptics: phones only, never an error when the device has no motor
// ---------------------------------------------------------------------------

const NATIVE = Platform.OS === 'ios' || Platform.OS === 'android';

export const haptic = {
  /** Main buttons. */
  tap: () => NATIVE && void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined),
  /** Picking an answer option. */
  select: () => NATIVE && void Haptics.selectionAsync().catch(() => undefined),
  right: () => NATIVE && void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined),
  wrong: () => NATIVE && void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined),
};
