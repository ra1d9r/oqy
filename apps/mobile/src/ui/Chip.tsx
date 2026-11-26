import { colors, radius, spacing, stroke } from '../theme';
import { Tappable } from './Tappable';
import { Txt } from './Txt';

type Props = { title: string; selected: boolean; onPress: () => void };

/** Filter pill of the shelf: lavender when on, sky when off (Figma 07). */
export function Chip({ title, selected, onPress }: Props) {
  return (
    <Tappable
      label={title}
      role="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        height: 40,
        minHeight: 40,
        paddingHorizontal: spacing.xl,
        borderRadius: radius.full,
        borderWidth: stroke,
        borderColor: colors.borderStrong,
        backgroundColor: selected ? colors.lavender : colors.accentSkySoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Txt variant="labelM">{title}</Txt>
    </Tappable>
  );
}
