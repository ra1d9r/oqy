import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { colors, fonts, type TypeVariant, type as typeScale } from '../theme';

type Props = TextProps & {
  variant?: TypeVariant;
  color?: string;
  align?: TextStyle['textAlign'];
  /** Multiplies size and line height (reader «Аа», settings font size). */
  scale?: number;
};

/** All text goes through here: one place for the Figma text styles. */
export function Txt({ variant = 'bodyM', color = colors.textPrimary, align, scale = 1, style, ...rest }: Props) {
  const base = typeScale[variant];
  const sized =
    scale === 1 ? base : { ...base, fontSize: Math.round(base.fontSize * scale), lineHeight: Math.round(base.lineHeight * scale) };
  return <Text {...rest} style={[sized, { color }, align ? { textAlign: align } : null, style, webFallback(style, base.fontFamily)]} />;
}

/**
 * The Unbounded build in @expo-google-fonts has no Kazakh letters (ә ғ қ ң ұ ү һ):
 * on the web «Жұмбақ» fell back to a serif. Nunito has them, so it backs
 * Unbounded up per glyph. Android does per-glyph fallback by itself.
 */
function webFallback(style: TextProps['style'], baseFamily: string): TextStyle | null {
  if (Platform.OS !== 'web') return null;
  const family = (StyleSheet.flatten(style)?.fontFamily as string | undefined) ?? baseFamily;
  return family.startsWith('Unbounded') ? { fontFamily: `${family}, ${fonts.nunitoBlack}, sans-serif` } : null;
}
