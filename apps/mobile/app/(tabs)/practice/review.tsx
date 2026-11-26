import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { reviewFor, taskItem } from '../../../src/data/api';
import { tasks } from '../../../src/data/mock';
import { useStore } from '../../../src/data/store';
import { spacing } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Card } from '../../../src/ui/Card';
import { Mascot } from '../../../src/ui/illustrations';
import { taskRoute } from '../../../src/ui/routes';
import { Screen } from '../../../src/ui/Screen';
import { StateView } from '../../../src/ui/StateView';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

/** Figma 05 · Разбор ответа (24:18454). */
export default function Review() {
  const router = useRouter();
  const { online } = useStore();
  const p = useLocalSearchParams<{ item?: string; option?: string; i?: string; s?: string }>();
  const item = p.item ? taskItem(p.item) : undefined;
  const task = item ? tasks.find((t) => t.id === item.task_id) : undefined;
  const topBar = <TopBar left="back" title="Твой разбор" right={{ kind: 'icon', icon: 'iconStar', label: 'Достижения', href: '/profile/achievements' }} />;

  if (!item || !task) {
    return (
      <Screen topBar={topBar}>
        <StateView kind="empty" title="Разбора пока нет" text="Ответь на вопрос — и Листик разберёт ответ." action={{ title: 'К практике', onPress: () => router.replace('/practice') }} />
      </Screen>
    );
  }

  const correct = p.option === item.correct_option_id;
  const review = reviewFor(item, correct);
  const index = Number(p.i ?? 0) || 0;
  const last = item.position >= item.total;

  const next = () =>
    last
      ? router.replace({ pathname: '/practice/result', params: { task: task.id, s: p.s ?? '' } })
      : router.replace({ pathname: taskRoute[task.kind], params: { i: String(index + 1), s: p.s ?? '' } });

  return (
    <Screen
      gap={spacing.md}
      topBar={topBar}
      footer={
        <View style={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, paddingTop: spacing.sm }}>
          <Button title="Тренироваться дальше" onPress={next} />
        </View>
      }
    >
      <Txt variant="displayL" accessibilityRole="header">
        {review.title}
      </Txt>

      <Card style={{ minHeight: 134, flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Txt variant="kicker">Твой ИИ-напарник</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center' }} accessible accessibilityLabel={`${review.score} из ${review.max_score}`}>
            <Txt variant="displayNumber">{review.score}</Txt>
            <Txt variant="displayL"> / {review.max_score}</Txt>
          </View>
          <Txt variant="labelM">{review.for_what}</Txt>
        </View>
        <Mascot mood={correct ? 'happy' : 'thinking'} width={66} />
      </Card>

      <Card tone="mint" style={{ gap: spacing.xs }}>
        <Txt variant="labelL">✓  Сильная сторона</Txt>
        <Txt variant="bodyL">{review.strength.join('\n')}</Txt>
      </Card>

      <Card tone="peach" style={{ gap: spacing.xs }}>
        <Txt variant="labelL">!  Чего не хватило</Txt>
        <Txt variant="bodyL">{review.gap.join('\n')}</Txt>
      </Card>

      <Card style={{ gap: spacing.xs }}>
        <Txt variant="displayM">{review.advice_title}</Txt>
        <Txt variant="bodyM">{review.advice.join('\n')}</Txt>
      </Card>

      {online ? null : <Txt variant="bodyL">Ответ сохранён. ИИ проверит его после подключения</Txt>}
    </Screen>
  );
}
