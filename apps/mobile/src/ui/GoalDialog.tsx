import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { DAILY_GOALS, PLAN_SIZE, type DailyGoal } from '@orleu/core';
import type { MessageKey } from '../i18n';
import { useApp } from '../state/AppState';
import { usePressMotion } from './anim';
import { CenterDialog } from './CenterDialog';
import { Icon } from './Icon';
import { Txt } from './kit';
import { haptic } from './motion';
import { colors, fonts, pressShadow, pressedShadow, space, stroke } from './theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * «Сколько заданий в день?»: the daily goal, opened from Practice (the goal
 * chip) and from Home (the pencil on the streak card). One source of truth:
 * the student's `dailyGoal`; items done today stay when it changes.
 */
export function GoalDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { user, t, updateUser } = useApp();
  const goal = user?.dailyGoal ?? PLAN_SIZE;
  const pick = async (g: DailyGoal) => {
    onClose();
    if (g !== goal) await updateUser({ dailyGoal: g });
  };
  return (
    <CenterDialog visible={visible} onClose={onClose} label={t('v2.goal.title')} closeLabel={t('v2.dialog.close')}>
      <Txt v="d3" header style={{ paddingRight: 36, fontSize: 18, lineHeight: 23 }}>
        {t('v2.goal.title')}
      </Txt>
      <View style={{ marginTop: space.lg, gap: 10 }} accessibilityRole="radiogroup">
        {DAILY_GOALS.map((g) => (
          <GoalOption key={g} text={t(`v2.goal.${g}` as MessageKey)} on={g === goal} onPress={() => void pick(g)} />
        ))}
      </View>
      <Txt v="caption" style={{ marginTop: space.md }}>
        {t('v2.goal.note')}
      </Txt>
    </CenterDialog>
  );
}

function GoalOption({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  const press = usePressMotion();
  const [num, word] = text.split(' · ');
  return (
    <AnimatedPressable
      onPress={() => {
        haptic.select();
        onPress();
      }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="radio"
      accessibilityLabel={text}
      aria-checked={on}
      style={[StyleSheet.flatten([styles.option, on && styles.on, press.pressed ? pressedShadow : pressShadow]), press.style]}
    >
      <Txt v="num" style={{ fontSize: 26, lineHeight: 30, minWidth: 28 }}>
        {num}
      </Txt>
      <Txt v="label" style={{ flex: 1, fontFamily: fonts.extra }}>
        {word ?? ''}
      </Txt>
      <View style={[styles.mark, on && styles.markOn]}>{on ? <Icon name="check" size={16} strokeWidth={3} color={colors.surface} /> : null}</View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  option: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    borderRadius: 16,
    borderWidth: stroke,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  on: { backgroundColor: colors.sunSoft },
  mark: { width: 28, height: 28, borderRadius: 14, borderWidth: stroke, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  markOn: { backgroundColor: colors.ink },
});
