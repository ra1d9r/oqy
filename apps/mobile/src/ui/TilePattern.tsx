import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

/** The pattern's box: drawn once, cut to the tile (slice), so it looks the same on a small and a big tile. */
const SIZE = 240;
const STEP = 24;
const INK = '#252032';

const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Shapes are drawn out one by one (no <pattern>: its ids clash on the web, where every svg shares one document). */
function shapes(id: string): string {
  switch (id) {
    case 'dots':
      return range(0, SIZE, STEP)
        .flatMap((y, r) => range(r % 2 ? STEP / 2 : 0, SIZE, STEP).map((x) => `<circle cx="${x}" cy="${y}" r="2.6"/>`))
        .join('');
    case 'stripes':
      return range(-SIZE, SIZE, 18)
        .map((x) => `<path d="M${x} ${SIZE} L${x + SIZE} 0" fill="none" stroke-width="3"/>`)
        .join('');
    case 'waves':
      return range(8, SIZE, 20)
        .map((y) => `<path d="M0 ${y} ${range(0, SIZE - STEP, STEP).map((x) => `Q${x + 6} ${y - 6} ${x + 12} ${y} T${x + 24} ${y}`).join(' ')}" fill="none" stroke-width="2.4"/>`)
        .join('');
    case 'stars':
      return range(12, SIZE, 40)
        .flatMap((y, r) => range(r % 2 ? 32 : 12, SIZE, 40).map((x) => star(x, y, 6)))
        .join('');
    case 'zigzag':
      return range(10, SIZE, 22)
        .map((y) => `<path d="M0 ${y} ${range(0, SIZE - 12, 12).map((x, i) => `L${x + 12} ${i % 2 ? y : y - 8}`).join(' ')}" fill="none" stroke-width="2.4" stroke-linejoin="round"/>`)
        .join('');
    case 'ornament':
      // A rhomb with curls, after the ram's horn of Kazakh ornament: drawn by us, simplified.
      return range(20, SIZE, 48)
        .flatMap((y, r) => range(r % 2 ? 44 : 20, SIZE, 48).map((x) => horn(x, y)))
        .join('');
    default:
      return '';
  }
}

function star(cx: number, cy: number, r: number): string {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const d = i % 2 ? r * 0.45 : r;
    return `${(cx + Math.cos(a) * d).toFixed(1)},${(cy + Math.sin(a) * d).toFixed(1)}`;
  });
  return `<polygon points="${points.join(' ')}" stroke-linejoin="round"/>`;
}

function horn(x: number, y: number): string {
  return (
    `<path d="M${x} ${y - 9} L${x + 9} ${y} L${x} ${y + 9} L${x - 9} ${y} Z" fill="none" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<path d="M${x - 9} ${y} c-6 0 -9 -6 -5 -9 c3 -2 6 1 4 3" fill="none" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M${x + 9} ${y} c6 0 9 6 5 9 c-3 2 -6 -1 -4 -3" fill="none" stroke-width="2.2" stroke-linecap="round"/>`
  );
}

const cache = new Map<string, string>();
function xmlOf(id: string): string {
  let xml = cache.get(id);
  if (xml === undefined) {
    const body = shapes(id);
    xml = body
      ? `<svg width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice"><g fill="${INK}" stroke="${INK}" opacity="0.13">${body}</g></svg>`
      : '';
    cache.set(id, xml);
  }
  return xml;
}

/**
 * The tile's pattern (a preset from TILE_PATTERNS) under the tile's content:
 * faint ink over the tile's colour. Fills its parent, which should cut it
 * (`overflow: 'hidden'`) and keep its own rounded corners. Decorative.
 */
export function TilePattern({ id }: { id: string | undefined }) {
  const xml = id ? xmlOf(id) : '';
  if (!xml) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgXml xml={xml} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
    </View>
  );
}
