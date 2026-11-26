import { View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { figmaSvgs, type FigmaSvgName } from './figmaSvgs';

type Props = {
  name: FigmaSvgName;
  /** Width to draw at; height keeps the Figma proportion. Defaults to the Figma size. */
  width?: number;
  style?: StyleProp<ViewStyle>;
};

/** An SVG exported from Figma, drawn at its own proportions. Decorative by default. */
export function FigmaSvg({ name, width, style }: Props) {
  const svg = figmaSvgs[name];
  const w = width ?? svg.width;
  const h = (svg.height / svg.width) * w;
  return (
    <View style={[{ width: w, height: h }, style]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgXml xml={svg.xml} width={w} height={h} />
    </View>
  );
}
