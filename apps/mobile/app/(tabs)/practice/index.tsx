import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { api, useLoad } from '../../../src/data/api';
import { colors, spacing, stroke } from '../../../src/theme';
import { Card } from '../../../src/ui/Card';
import { taskRoute } from '../../../src/ui/routes';
import { Screen } from '../../../src/ui/Screen';
import { StateView } from '../../../src/ui/StateView';
import { Tappable } from '../../../src/ui/Tappable';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

/** Figma 02 · Практика (24:18365). */
export default function Practice() {
  const router = useRouter();
  const tasks = useLoad(api.tasks, []);
  const recommended = tasks.status === 'ready' ? tasks.data.find((t) => t.recommended) : undefined;

  return (
    <Screen topBar={<TopBar title="Твоя тренировка" right={{ kind: 'icon', icon: 'iconStar', label: 'Достижения', href: '/profile/achievements' }} />}>
      <View style={{ gap: spacing.xs, maxWidth: 260, marginBottom: 15 }}>
        <Txt variant="displayL" accessibilityRole="header">
          {'Прокачай\nсвой взгляд'}
        </Txt>
        <Txt variant="bodyM">Каждый текст — новый поворот.</Txt>
      </View>

      {recommended ? (
        <Tappable
          label={`Рекомендуем: начни с «${recommended.title}»`}
          tactile
          onPress={() => router.navigate(taskRoute[recommended.kind])}
          style={{
            backgroundColor: colors.lavender,
            borderWidth: stroke,
            borderColor: colors.borderStrong,
            // Figma uses 5 here, unlike the other cards.
            borderRadius: 5,
            padding: spacing.lg,
            gap: spacing.sm,
          }}
        >
          <Txt variant="kicker" color={colors.lavenderInk}>
            Рекомендуем
          </Txt>
          <Txt variant="labelL" color={colors.lavenderInk}>
            Начни с «{recommended.title}»
          </Txt>
        </Tappable>
      ) : null}

      <Txt variant="displayM" accessibilityRole="header">
        Выбери, что исследуем
      </Txt>

      {tasks.status === 'loading' ? <StateView kind="loading" /> : null}
      {tasks.status === 'error' ? <StateView kind={tasks.offline ? 'offline' : 'error'} action={{ title: 'Повторить', onPress: tasks.retry }} /> : null}
      {tasks.status === 'ready' && tasks.data.length === 0 ? <StateView kind="empty" title="Заданий пока нет" text="Скоро здесь появятся новые тексты." /> : null}
      {tasks.status === 'ready'
        ? tasks.data.map((task) => (
            <Card
              key={task.id}
              onPress={() => router.navigate(taskRoute[task.kind])}
              label={`${task.title}. ${task.subtitle}. ${task.meta}`}
              style={{ minHeight: 100, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
            >
              <View style={{ flex: 1, gap: spacing.xs }}>
                {/* As in Figma: a title too long for one line of Unbounded is set in Label/L. */}
                <Txt variant={task.title.length > 14 ? 'labelL' : 'displayM'}>{task.title}</Txt>
                <Txt variant="caption">{task.subtitle}</Txt>
                <Txt variant="kicker">{task.meta}</Txt>
              </View>
              <Txt variant="labelL" style={{ marginRight: 74 }}>
                →
              </Txt>
            </Card>
          ))
        : null}
    </Screen>
  );
}
