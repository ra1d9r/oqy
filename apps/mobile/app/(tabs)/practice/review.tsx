import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { reviewFor, taskItem } from '../../../src/data/api';
import { localTasks } from '../../../src/data/l10n';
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
import { useT } from '../../../src/ui/useT';

/** Figma 05 · Разбор ответа (24:18454). */
export default function Review() {
  const router = useRouter();
  const { online } = useStore();
  const t = useT();
  const p = useLocalSearchParams<{ item?: string; option?: string; i?: string; s?: string }>();
  const item = p.item ? taskItem(p.item) : undefined;
  const task = item ? localTasks(t.lang).find((x) => x.id === item.task_id) : undefined;
  const topBar = <TopBar left="back" title={t('ui.review.kicker')} right={{ kind: 'icon', icon: 'iconStar', label: t('ui.a11y.achievements'), href: '/profile/achievements' }} />;

  if (!item || !task) {
    return (
      <Screen topBar={topBar}>
        <StateView kind="empty" title={t('ui.review.emptyTitle')} text={t('ui.review.emptyText')} action={{ title: t('ui.review.toPractice'), onPress: () => router.replace('/practice') }} />
      </Screen>
    );
  }

  const correct = p.option === item.correct_option_id;
  const review = reviewFor(item, correct, t.lang);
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
          <Button title={t('ui.review.next')} onPress={next} />
        </View>
      }
    >
      <Txt variant="displayL" accessibilityRole="header">
        {review.title}
      </Txt>

      <Card style={{ minHeight: 134, flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Txt variant="kicker">{t('ui.review.partner')}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center' }} accessible accessibilityLabel={t('ui.review.scoreA11y', { score: review.score, max: review.max_score })}>
            <Txt variant="displayNumber">{review.score}</Txt>
            <Txt variant="displayL"> / {review.max_score}</Txt>
          </View>
          <Txt variant="labelM">{review.for_what}</Txt>
        </View>
        <Mascot mood={correct ? 'happy' : 'thinking'} width={66} />
      </Card>

      <Card tone="mint" style={{ gap: spacing.xs }}>
        <Txt variant="labelL">{t('ui.review.strength')}</Txt>
        <Txt variant="bodyL">{review.strength.join('\n')}</Txt>
      </Card>

      <Card tone="peach" style={{ gap: spacing.xs }}>
        <Txt variant="labelL">{t('ui.review.gap')}</Txt>
        <Txt variant="bodyL">{review.gap.join('\n')}</Txt>
      </Card>

      <Card style={{ gap: spacing.xs }}>
        <Txt variant="displayM">{review.advice_title}</Txt>
        <Txt variant="bodyM">{review.advice.join('\n')}</Txt>
      </Card>

      {online ? null : <Txt variant="bodyL">{t('ui.review.savedOffline')}</Txt>}
    </Screen>
  );
}
