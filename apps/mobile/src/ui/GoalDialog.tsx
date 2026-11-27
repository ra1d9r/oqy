import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { DAILY_MINUTES, PLAN_SIZE, goalForMinutes, type DailyMinutes } from '@orleu/core';
import { useApp } from '../state/AppState';
import { usePressMotion } from './anim';
import { CenterDialog } from './CenterDialog';
import { Icon } from './Icon';
import { Txt } from './kit';
import { haptic } from './motion';
import { colors, fonts, pressShadow, pressedShadow, space, stroke } from './theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * «Сколько времени в день?»: the minutes a day, opened from Practice (the
 * goal chip) and from Home (the pencil on the streak card). The goal — items
 * in the plan of the day — follows from them (goalForMinutes) and stays the
 * one source for the plan; items done today stay when it changes.
 */
export function GoalDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { user, t, updateUser } = useApp();
  const goal = user?.dailyGoal ?? PLAN_SIZE;
  // Before minutes existed the goal was 2, 4 or 6 items: shown as the nearest minutes.
  const minutes = user?.dailyMinutes ?? DAILY_MINUTES.reduce((best, m) => (Math.abs(goalForMinutes(m) - goal) < Math.abs(goalForMinutes(best) - goal) ? m : best));
  const pick = async (m: DailyMinutes) => {
    onClose();
    if (m !== user?.dailyMinutes) await updateUser({ dailyMinutes: m, dailyGoal: goalForMinutes(m) });
  };
  return (
    <CenterDialog visible={visible} onClose={onClose} label={t('v2.goal.title')} closeLabel={t('v2.dialog.close')}>
      <Txt v="d3" header style={{ paddingRight: 36, fontSize: 18, lineHeight: 23 }}>
        {t('v2.goal.title')}
      </Txt>
      <View style={{ marginTop: space.lg, gap: 10 }} accessibilityRole="radiogroup">
        {DAILY_MINUTES.map((m) => (
          <GoalOption key={m} text={`${m} · ${t('v2.minutes.option', { n: goalForMinutes(m) })}`} on={m === minutes} onPress={() => void pick(m)} />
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
