import { ICONS, type IconProps } from './icons';

/** Web twin of Icon.tsx: no react-native-svg in the web bundle. */
export function Icon({ name, size = 22, color }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d={ICONS[name]} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
