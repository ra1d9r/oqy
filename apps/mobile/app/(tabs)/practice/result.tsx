import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { taskItems } from '../../../src/data/api';
import { tasks, zhumbakCase } from '../../../src/data/mock';
import { useStore } from '../../../src/data/store';
import { colors, spacing } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Card } from '../../../src/ui/Card';
import { Confetti, Fire, Mascot } from '../../../src/ui/illustrations';
import { Screen } from '../../../src/ui/Screen';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

const POINTS_PER_ANSWER = 10;

/** Session result (not in Figma): confetti or streak flame, points, «Дальше». */
export default function Result() {
  const router = useRouter();
  const p = useLocalSearchParams<{ task?: string; s?: string; case?: string; correct?: string }>();
  const { attempts, profile, online } = useStore();

  const isCase = !!p.case;
  let right = 0;
  let total = 0;
  if (isCase) {
    right = p.correct === '1' ? 1 : 0;
    total = 1;
  } else {
    const ids = new Set(taskItems(p.task ?? '').map((i) => i.id));
    const since = Number(p.s ?? 0);
    const session = attempts.filter((a) => ids.has(a.task_item_id) && Date.parse(a.created_at) >= since);
    total = ids.size;
    right = session.filter((a) => a.is_correct).length;
  }
  const good = right / Math.max(total, 1) >= 0.6;
  const points = isCase ? right * 50 : right * POINTS_PER_ANSWER;
  const task = tasks.find((t) => t.id === p.task);

  const title = isCase ? (right ? 'Дело раскрыто!' : 'Почти раскрыто') : good ? 'Занятие пройдено!' : 'Хорошая попытка!';
  const text = isCase
    ? right
      ? zhumbakCase.verdict_right
      : zhumbakCase.verdict_wrong
    : good
      ? 'Ты держишь ритм. Ещё одно занятие — и серия станет длиннее.'
      : 'Ошибки — это тоже тренировка. Листик разберёт их с тобой.';

  return (
    <Screen
      topBar={<TopBar left="back" title={isCase ? `Дело № ${zhumbakCase.number}` : (task?.title ?? 'Итог')} onBack={() => router.replace('/practice')} />}
      footer={
        <View style={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, paddingTop: spacing.sm, gap: spacing.md }}>
          <Button title="Дальше" onPress={() => router.replace('/practice')} />
          {isCase && !right ? (
            <Button title="Посмотреть улики ещё раз" variant="secondary" onPress={() => router.replace('/practice/zhumbak')} />
          ) : (
            <Button title="Мой разбор" variant="secondary" onPress={() => router.navigate('/home/chat')} />
          )}
        </View>
      }
    >
      <View style={{ alignItems: 'center', gap: spacing.md }}>
        {good || right ? <Confetti width={300} /> : <Mascot mood="thinking" width={90} />}
        <Txt variant="displayXL" align="center" accessibilityRole="header">
          {title}
        </Txt>
        <Txt variant="bodyL" align="center">
          {text}
        </Txt>
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Card tone="sun" style={{ flex: 1, gap: spacing.xs }}>
          <Txt variant="displayL">+{points}</Txt>
          <Txt variant="caption">баллов</Txt>
        </Card>
        <Card tone="mint" style={{ flex: 1, gap: spacing.xs }}>
          <Txt variant="displayL">
            {right} / {total}
          </Txt>
          <Txt variant="caption">{isCase ? 'версия' : 'верных ответов'}</Txt>
        </Card>
      </View>

      <Card tone="peach" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Fire width={56} />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Txt variant="kicker">Дней подряд</Txt>
          <Txt variant="displayL">{profile.streak_days}</Txt>
        </View>
      </Card>

      {online ? null : (
        <Txt variant="caption" color={colors.textSecondary}>
          Ответы сохранены на телефоне и отправятся, когда появится сеть.
        </Txt>
      )}
    </Screen>
  );
}
