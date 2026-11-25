import Svg, { Path } from 'react-native-svg';
import { ICONS, type IconProps } from './icons';

/** Decorative: the text next to it carries the meaning. The web uses Icon.web.tsx (plain <svg>). */
export function Icon({ name, size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Path d={ICONS[name]} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
