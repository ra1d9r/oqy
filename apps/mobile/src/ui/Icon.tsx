import { SvgXml } from 'react-native-svg';
import { iconXml, type IconProps } from './icons';

/** Decorative: the text next to it carries the meaning. The web uses Icon.web.tsx (plain <svg>). */
export function Icon(props: IconProps) {
  const size = props.size ?? 22;
  return <SvgXml xml={iconXml(props)} width={size} height={size} accessible={false} />;
}
