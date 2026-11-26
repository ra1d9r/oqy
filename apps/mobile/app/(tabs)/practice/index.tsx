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
import { useT } from '../../../src/ui/useT';

/** Figma 02 · Практика (24:18365). */
export default function Practice() {
  const router = useRouter();
  const t = useT();
  const tasks = useLoad(() => api.tasks(t.lang), [t.lang]);
  const recommended = tasks.status === 'ready' ? tasks.data.find((x) => x.recommended) : undefined;

  return (
    <Screen topBar={<TopBar title={t('ui.practice.kicker')} right={{ kind: 'icon', icon: 'iconStar', label: t('ui.a11y.achievements'), href: '/profile/achievements' }} />}>
      <View style={{ gap: spacing.xs, maxWidth: 260, marginBottom: 15 }}>
        <Txt variant="displayL" accessibilityRole="header">
          {t('ui.practice.title')}
        </Txt>
        <Txt variant="bodyM">{t('ui.practice.subtitle')}</Txt>
      </View>

      {recommended ? (
        <Tappable
          label={`${t('ui.practice.recommend')}: ${t('ui.practice.startWith', { title: recommended.title })}`}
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
            {t('ui.practice.recommend')}
          </Txt>
          <Txt variant="labelL" color={colors.lavenderInk}>
            {t('ui.practice.startWith', { title: recommended.title })}
          </Txt>
        </Tappable>
      ) : null}

      <Txt variant="displayM" accessibilityRole="header">
        {t('ui.practice.choose')}
      </Txt>

      {tasks.status === 'loading' ? <StateView kind="loading" /> : null}
      {tasks.status === 'error' ? <StateView kind={tasks.offline ? 'offline' : 'error'} action={{ title: t('ui.common.retry'), onPress: tasks.retry }} /> : null}
      {tasks.status === 'ready' && tasks.data.length === 0 ? <StateView kind="empty" title={t('ui.practice.emptyTitle')} text={t('ui.practice.emptyText')} /> : null}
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
