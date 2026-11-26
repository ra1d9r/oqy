import { View } from 'react-native';
import { colors, radius } from '../theme';

type Props = {
  /** 0–100. */
  percent: number;
  fill?: string;
  track?: string;
  height?: number;
  label: string;
};

/** Rounded track with a filled part. Figma: 8 pt (reading), 10 pt (skills, shelf). */
export function ProgressBar({ percent, fill = colors.accentSky, track = colors.bgNight, height = 8, label }: Props) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: value }}
      style={{ height, borderRadius: radius.full, backgroundColor: track, overflow: 'hidden', alignSelf: 'stretch' }}
    >
      <View style={{ width: `${value}%`, height, borderRadius: 8, backgroundColor: fill }} />
    </View>
  );
}
