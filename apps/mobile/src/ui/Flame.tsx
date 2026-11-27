import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { FLAME_SCALE, type FlameColor, type FlameShape } from '@orleu/core';

/** Outer and inner flame per shape, on a 46×52 box (the classic one is the approved design's). */
const SHAPES: Record<string, [string, string]> = {
  classic: [
    'M23 50C11 50 4 42 4 32c0-9 6-14 9-22 1 5 4 8 7 9 0-8 4-14 10-17-1 8 2 12 6 17 3 4 6 8 6 13 0 11-8 18-19 18z',
    'M23 46c-5 0-8-3-8-8 0-4 3-6 4-10 2 3 4 4 6 4 0 3 2 5 3 7 1 1 2 3 2 4 0 2-3 3-7 3z',
  ],
  round: [
    'M23 50C12 50 5 43 5 33c0-10 8-16 11-25 2 5 4 7 7 8 1-6 4-10 8-13 0 7 3 11 6 16 3 4 4 8 4 12 0 11-7 19-18 19z',
    'M23 46c-6 0-9-4-9-9 0-4 3-7 5-10 1 3 3 4 5 4 1 3 3 4 5 6 1 1 2 3 2 5 0 2-3 4-8 4z',
  ],
  tall: [
    'M23 50C14 50 9 44 9 35c0-9 5-14 7-24 2 4 3 6 5 7 0-7 2-13 6-17 0 7 2 11 5 16 3 5 5 10 5 15 0 11-6 18-14 18z',
    'M23 46c-4 0-7-3-7-8 0-4 2-6 3-10 2 3 3 4 5 4 0 3 1 5 2 7 1 2 2 3 2 4 0 2-2 3-5 3z',
  ],
  twin: [
    'M23 50C11 50 4 42 4 32c0-8 4-13 7-20 1 5 3 7 6 8-1-7 1-13 5-18 1 6 3 9 5 12 2-4 5-6 8-8-1 7 1 11 4 16 2 4 3 7 3 10 0 11-8 18-19 18z',
    'M23 46c-5 0-8-3-8-8 0-4 3-6 4-10 2 3 4 4 6 4 0 3 2 5 3 7 1 1 2 3 2 4 0 2-3 3-7 3z',
  ],
};
const GREY = { outer: '#cfc9bd', inner: '#ece8df' };
/** A streak of 0 is asleep, not broken: warm but muted, with a small «z». */
const ASLEEP = { outer: '#f3c7a0', inner: '#fbe5cc' };
const ZZ = '<text x="33" y="15" font-family="Nunito_900Black, Nunito, sans-serif" font-weight="900" font-size="11" fill="#8a7f9a">z</text><text x="40" y="8" font-family="Nunito_900Black, Nunito, sans-serif" font-weight="900" font-size="8" fill="#8a7f9a" fill-opacity="0.7">z</text>';

/**
 * The streak flame: colour and shape from the student's presets, size by
 * phase (flamePhase). Phase 0 — no streak yet — is a sleeping flame when it
 * is the student's own (`asleep`), grey on a locked preset. Decorative.
 */
export function Flame({ color, shape, phase, width = 32, asleep }: { color: FlameColor; shape: FlameShape; phase: 0 | 1 | 2 | 3 | 4; width?: number; asleep?: boolean }) {
  const [outer, inner] = SHAPES[shape.id] ?? SHAPES.classic!;
  const sleeping = phase === 0 && !!asleep;
  const fill = phase === 0 ? (sleeping ? ASLEEP : GREY) : color;
  const w = width * FLAME_SCALE[phase];
  const h = (52 / 46) * w;
  const xml = `<svg width="46" height="52" viewBox="0 0 46 52" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="${outer}" fill="${fill.outer}" stroke="#252032" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="${inner}" fill="${fill.inner}" stroke="#252032" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${sleeping ? ZZ : ''}</svg>`;
  return (
    // The box keeps the largest size, so the text next to the flame does not jump between phases.
    <View style={{ width: width * FLAME_SCALE[4], height: (52 / 46) * width * FLAME_SCALE[4], alignItems: 'center', justifyContent: 'flex-end' }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgXml xml={xml} width={w} height={h} />
    </View>
  );
}
