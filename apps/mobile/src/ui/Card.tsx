import { View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing, stroke, tones, type Tone } from '../theme';
import { Tappable } from './Tappable';

type Props = {
  tone?: Tone;
  /** lg = 24 (most cards), md = 16 (status plaque, downloads). */
  corner?: 'md' | 'lg';
  /** Hard bottom shadow. Off for flat plaques (offline status, downloads). */
  raised?: boolean;
  padding?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  /** Makes the whole card a button. */
  onPress?: () => void;
  label?: string;
  role?: 'button' | 'link';
};

/** Cartoon card: thick dark outline, flat pastel fill, hard bottom shadow. */
export function Card({ tone = 'white', corner = 'lg', raised = true, padding = spacing.lg, style, children, onPress, label, role = 'button' }: Props) {
  const box: ViewStyle = {
    backgroundColor: tones[tone],
    borderWidth: stroke,
    borderColor: colors.borderStrong,
    borderRadius: radius[corner],
    padding,
    overflow: 'hidden',
  };
  if (onPress) {
    return (
      <Tappable label={label ?? ''} role={role} onPress={onPress} tactile={raised} style={[box, style]}>
        {children}
      </Tappable>
    );
  }
  return <View style={[box, raised ? shadows.tactile : null, style]}>{children}</View>;
}
