import { Children, type ReactNode } from 'react';
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { colors, fonts, type TypeVariant, type as typeScale } from '../theme';

type Props = TextProps & {
  variant?: TypeVariant;
  color?: string;
  align?: TextStyle['textAlign'];
  /** Multiplies size and line height (reader «Аа», settings font size). */
  scale?: number;
};

/** All text goes through here: one place for the Figma text styles. */
export function Txt({ variant = 'bodyM', color = colors.textPrimary, align, scale = 1, style, children, ...rest }: Props) {
  const base = typeScale[variant];
  const sized =
    scale === 1 ? base : { ...base, fontSize: Math.round(base.fontSize * scale), lineHeight: Math.round(base.lineHeight * scale) };
  return (
    <Text {...rest} style={[sized, { color }, align ? { textAlign: align } : null, style, kazakhFace(style, base.fontFamily, children)]}>
      {children}
    </Text>
  );
}

/** Letters of the Kazakh alphabet that Unbounded lacks (і is there). */
const KAZAKH = /[әғқңөұүһӘҒҚҢӨҰҮҺ]/;

/**
 * The Unbounded build in @expo-google-fonts has no Kazakh letters, so «Жұмбақ»
 * came out in two fonts. A heading with such a letter is set whole in
 * Nunito Black, which has them: one face per line, on Android and on the web.
 */
function kazakhFace(style: TextProps['style'], baseFamily: string, children: ReactNode): TextStyle | null {
  const family = (StyleSheet.flatten(style)?.fontFamily as string | undefined) ?? baseFamily;
  if (!family.startsWith('Unbounded')) return null;
  const text = Children.toArray(children)
    .filter((c) => typeof c === 'string' || typeof c === 'number')
    .join('');
  return KAZAKH.test(text) ? { fontFamily: fonts.nunitoBlack } : null;
}
