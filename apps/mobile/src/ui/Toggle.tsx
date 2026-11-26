import { View } from 'react-native';
import { colors, radius, spacing, stroke } from '../theme';
import { Tappable } from './Tappable';
import { Txt } from './Txt';

type Props = { title: string; hint?: string; value: boolean; onChange: (v: boolean) => void };

/** Settings row with an on/off switch in the cartoon style. */
export function Toggle({ title, hint, value, onChange }: Props) {
  return (
    <Tappable
      role="switch"
      label={title}
      accessibilityHint={hint}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="labelL">{title}</Txt>
        {hint ? (
          <Txt variant="caption" color={colors.textSecondary}>
            {hint}
          </Txt>
        ) : null}
      </View>
      <View
        style={{
          width: 52,
          height: 30,
          borderRadius: radius.full,
          borderWidth: stroke,
          borderColor: colors.borderStrong,
          backgroundColor: value ? colors.accentMint : colors.bgSurfaceWarm,
          justifyContent: 'center',
          paddingHorizontal: 2,
        }}
      >
        <View
          style={{
            width: 21,
            height: 21,
            borderRadius: radius.full,
            borderWidth: stroke,
            borderColor: colors.borderStrong,
            backgroundColor: colors.bgSurface,
            alignSelf: value ? 'flex-end' : 'flex-start',
          }}
        />
      </View>
    </Tappable>
  );
}
