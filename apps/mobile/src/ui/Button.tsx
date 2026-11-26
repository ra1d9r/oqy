import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, spacing, stroke } from '../theme';
import { Tappable } from './Tappable';
import { Txt } from './Txt';

const fills = {
  /** «Кнопка / Основная» (Figma #d7dded). */
  primary: colors.lavender,
  /** Same shape on white. */
  secondary: colors.bgSurface,
  /** «Продолжить чтение» on the Roadmap. */
  sun: colors.sunButton,
} as const;

type Props = {
  title: string;
  onPress: () => void;
  variant?: keyof typeof fills;
  disabled?: boolean;
  loading?: boolean;
  /** Read out instead of the title when the title alone is unclear. */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/** 54 pt high, 2.5 outline, radius 16, hard shadow, Label/L. */
export function Button({ title, onPress, variant = 'primary', disabled, loading, label, style }: Props) {
  return (
    <Tappable
      label={label ?? title}
      onPress={onPress}
      disabled={disabled || loading}
      tactile={!disabled}
      style={[
        {
          height: 54,
          alignSelf: 'stretch',
          backgroundColor: fills[variant],
          borderWidth: stroke,
          borderColor: colors.borderStrong,
          borderRadius: radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: spacing.lg,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        {loading ? <ActivityIndicator color={colors.textPrimary} /> : null}
        <Txt variant="labelL">{title}</Txt>
      </View>
    </Tappable>
  );
}
