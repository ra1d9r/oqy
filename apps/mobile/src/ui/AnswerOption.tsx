import { View } from 'react-native';
import { colors, radius, spacing, stroke } from '../theme';
import { Tappable } from './Tappable';
import { Txt } from './Txt';
import { useT } from './useT';

export type AnswerState = 'idle' | 'selected' | 'correct' | 'wrong';

const look: Record<AnswerState, { bg: string; badge: string; badgeInk: string; mark?: string }> = {
  idle: { bg: colors.bgSurface, badge: colors.bgSurfaceWarm, badgeInk: colors.textPrimary },
  selected: { bg: colors.accentSkySoft, badge: colors.accentSky, badgeInk: colors.textOnDark, mark: '✓' },
  correct: { bg: colors.accentMintSoft, badge: colors.success, badgeInk: colors.textOnDark, mark: '✓' },
  wrong: { bg: colors.dangerSoft, badge: colors.danger, badgeInk: colors.textOnDark, mark: '✕' },
};

const stateKey = { selected: 'ui.answer.selected', correct: 'ui.answer.correct', wrong: 'ui.answer.wrong' } as const;

type Props = {
  letter: string;
  text: string;
  state: AnswerState;
  onPress?: () => void;
  disabled?: boolean;
};

/** Answer А/Б/В (Figma 03): letter badge, Body/L, sky when chosen. */
export function AnswerOption({ letter, text, state, onPress, disabled }: Props) {
  const l = look[state];
  const t = useT();
  const stateWord = state === 'idle' ? '' : t(stateKey[state]);
  return (
    <Tappable
      role="radio"
      label={`${letter}: ${text}${stateWord}`}
      accessibilityState={{ checked: state !== 'idle', disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={{
        minHeight: 54,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.md,
        backgroundColor: l.bg,
        borderWidth: stroke,
        borderColor: colors.borderStrong,
        borderRadius: radius.md,
        opacity: 1,
      }}
    >
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: radius.full,
          borderWidth: stroke,
          borderColor: colors.borderStrong,
          backgroundColor: l.badge,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Txt variant="labelM" color={l.badgeInk}>
          {l.mark ?? letter}
        </Txt>
      </View>
      <Txt variant="bodyL" style={{ flex: 1 }}>
        {text}
      </Txt>
    </Tappable>
  );
}
