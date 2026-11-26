import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { minTouch, shadows } from '../theme';

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** The card has the tactile shadow: when pressed it sinks onto it. */
  tactile?: boolean;
  label: string;
  role?: 'button' | 'link' | 'tab' | 'radio' | 'checkbox' | 'switch' | 'none';
};

/**
 * Every pressable thing: accessible name and role, 44 pt minimum target,
 * a visible pressed state (sink for tactile cards, dim otherwise).
 */
export function Tappable({ style, tactile, label, role = 'button', disabled, children, ...rest }: Props) {
  return (
    <Pressable
      accessibilityRole={role === 'none' ? undefined : role}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={4}
      style={({ pressed }) => [
        { minHeight: minTouch, minWidth: minTouch },
        style,
        tactile ? (pressed ? shadows.pressed : shadows.tactile) : null,
        !tactile && pressed ? { opacity: 0.7 } : null,
        disabled ? { opacity: 0.5 } : null,
      ]}
      {...rest}
    >
      {children}
    </Pressable>
  );
}
