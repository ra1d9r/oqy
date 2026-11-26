import { Image, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { colors, stroke } from '../theme';
import { FigmaSvg } from './FigmaSvg';
import { Txt } from './Txt';

/* Assets are required once at module load: a require() inside render overflowed the stack of the dev server render. */
const FIRE_PNG = require('../../assets/figma/fire.png');
const FIRE_BADGE_PNG = require('../../assets/figma/rm-fire.png');
const CASE_FILES_PNG = require('../../assets/figma/docs-magnifier.png');

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** «Иллюстрация / Avatar» from Figma: portrait clipped to a circle plus its ring. */
export function Avatar({ size = 44, style }: { size?: 44 | 98; style?: StyleProp<ViewStyle> }) {
  const big = size === 98;
  const ringWidth = big ? 100.602 : 45.1681;
  const inset = (ringWidth - size) / 2;
  return (
    <View style={[{ width: size, height: size }, style]} {...hidden}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
        <FigmaSvg name={big ? 'avatarPortrait98' : 'avatarPortrait'} />
      </View>
      <FigmaSvg name={big ? 'avatarRing98' : 'avatarRing44'} style={{ position: 'absolute', left: -inset, top: -inset }} />
    </View>
  );
}

/**
 * «Иллюстрация / Detective» from Figma: notebook, pencil and magnifier.
 * Layer boxes are the Figma insets of the 74 × 70.5 component.
 */
export function Detective({ width = 74, style }: { width?: number; style?: StyleProp<ViewStyle> }) {
  const k = width / 74;
  return (
    <View style={[{ width, height: 70.537 * k }, style]} {...hidden}>
      <FigmaSvg name="spiralNotebook" width={60 * k} style={{ position: 'absolute', left: 0, top: 0 }} />
      <FigmaSvg name="detectivePencil" width={21.64 * k} style={{ position: 'absolute', left: 52.36 * k, top: 0.93 * k }} />
      <FigmaSvg name="detectiveLens" width={51.4 * k} style={{ position: 'absolute', left: 19.6 * k, top: 7 * k }} />
    </View>
  );
}

/** «Иллюстрация / Reading» from Figma (open book). */
export function Reading({ width = 74, big, style }: { width?: number; big?: boolean; style?: StyleProp<ViewStyle> }) {
  return <FigmaSvg name={big ? 'rmReading' : 'reading'} width={width} style={style} />;
}

/** Flame from Figma («Минималистичная иконка огненного пламени»). */
export function Fire({ width = 64, number, style }: { width?: number; number?: number; style?: StyleProp<ImageStyle & ViewStyle> }) {
  if (number === undefined) {
    return <Image source={FIRE_PNG} style={[{ width, height: (width * 90) / 98 }, style]} {...hidden} />;
  }
  // Roadmap badge: the number sits inside the flame (Figma 48:444).
  const k = width / 87;
  return (
    <View style={[{ width, height: 80 * k }, style]} {...hidden}>
      <Image source={FIRE_BADGE_PNG} style={{ width, height: 80 * k }} />
      <Txt variant="displayL" style={{ position: 'absolute', left: 0, right: 0, top: 38 * k, fontSize: 15 * k, lineHeight: 28 * k }} align="center">
        {number}
      </Txt>
    </View>
  );
}

/** Home «Жұмбақ» card art (Figma 34:469, documents with a magnifier). */
export function CaseFiles({ size = 150, style }: { size?: number; style?: StyleProp<ImageStyle> }) {
  return <Image source={CASE_FILES_PNG} style={[{ width: size, height: size }, style]} {...hidden} />;
}

/**
 * Листик, the mascot. The Figma components «Mascot happy» and
 * «Mascot thinking» are empty, so this is a stand-in in the same style:
 * mint leaf, 2.5 dark outline, flat fills.
 */
export function Mascot({ mood = 'happy', width = 74, style }: { mood?: 'happy' | 'thinking'; width?: number; style?: StyleProp<ViewStyle> }) {
  const thinking = mood === 'thinking';
  const look = thinking ? { dx: 1.6, dy: -1.8 } : { dx: 0, dy: 0.5 };
  return (
    <View style={[{ width, height: (width * 84) / 74 }, style]} {...hidden}>
      <Svg width="100%" height="100%" viewBox="0 0 74 84">
        <Path d="M37 9 C37 5 39 2 44 1" stroke={colors.borderStrong} strokeWidth={stroke} strokeLinecap="round" fill="none" />
        <Path
          d="M37 9 C57 16 69 35 65 56 C62 72 50 80 37 80 C24 80 12 72 9 56 C5 35 17 16 37 9 Z"
          fill={colors.accentMint}
          stroke={colors.borderStrong}
          strokeWidth={stroke}
          strokeLinejoin="round"
        />
        <Path d="M37 16 C31 22 28 28 27 34" stroke={colors.accentMintSoft} strokeWidth={3} strokeLinecap="round" fill="none" />
        <Ellipse cx={28} cy={43} rx={6} ry={6.5} fill={colors.bgSurface} stroke={colors.borderStrong} strokeWidth={2} />
        <Ellipse cx={46} cy={43} rx={6} ry={6.5} fill={colors.bgSurface} stroke={colors.borderStrong} strokeWidth={2} />
        <Circle cx={28 + look.dx} cy={43 + look.dy} r={2.8} fill={colors.borderStrong} />
        <Circle cx={46 + look.dx} cy={43 + look.dy} r={2.8} fill={colors.borderStrong} />
        {thinking ? (
          <>
            <Path d="M31 58 L42 56" stroke={colors.borderStrong} strokeWidth={stroke} strokeLinecap="round" />
            <Path d="M50 66 C46 63 42 64 41 61" stroke={colors.borderStrong} strokeWidth={stroke} strokeLinecap="round" fill="none" />
            <Circle cx={62} cy={12} r={9} fill={colors.bgSurface} stroke={colors.borderStrong} strokeWidth={2} />
            <Path d="M59 9.5 C59 6.5 65 6.5 65 9.5 C65 11.5 62 11.8 62 14" stroke={colors.borderStrong} strokeWidth={2} strokeLinecap="round" fill="none" />
            <Circle cx={62} cy={16.6} r={1.2} fill={colors.borderStrong} />
          </>
        ) : (
          <>
            <Path d="M29 54 Q37 62 45 54" stroke={colors.borderStrong} strokeWidth={stroke} strokeLinecap="round" fill="none" />
            <Circle cx={20.5} cy={52} r={3.5} fill={colors.brandPrimary} opacity={0.35} />
            <Circle cx={53.5} cy={52} r={3.5} fill={colors.brandPrimary} opacity={0.35} />
            <Path d="M9 50 C4 46 3 41 5 38" stroke={colors.borderStrong} strokeWidth={stroke} strokeLinecap="round" fill="none" />
            <Path d="M65 50 C70 46 71 41 69 38" stroke={colors.borderStrong} strokeWidth={stroke} strokeLinecap="round" fill="none" />
          </>
        )}
        <Path d="M30 80 L29 83 M44 80 L45 83" stroke={colors.borderStrong} strokeWidth={stroke} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

const confettiColors = [colors.brandPrimary, colors.accentSun, colors.accentMint, colors.accentSky, colors.lilac];

/** Result screen confetti (not in Figma). Fixed layout, so it looks the same each time. */
export function Confetti({ width = 320, style }: { width?: number; style?: StyleProp<ViewStyle> }) {
  const pieces = Array.from({ length: 22 }, (_, i) => ({
    x: (i * 53) % 300 + 6,
    y: (i * 37) % 110 + 4,
    r: (i * 47) % 90,
    c: confettiColors[i % confettiColors.length] ?? colors.accentSun,
  }));
  return (
    <View style={[{ width, height: (width * 120) / 320 }, style]} {...hidden}>
      <Svg width="100%" height="100%" viewBox="0 0 320 120">
        {pieces.map((p, i) => (
          <Rect
            key={i}
            x={p.x}
            y={p.y}
            width={i % 3 === 0 ? 7 : 10}
            height={i % 3 === 0 ? 7 : 5}
            rx={1.5}
            fill={p.c}
            stroke={colors.borderStrong}
            strokeWidth={1.5}
            transform={`rotate(${p.r} ${p.x} ${p.y})`}
          />
        ))}
      </Svg>
    </View>
  );
}
