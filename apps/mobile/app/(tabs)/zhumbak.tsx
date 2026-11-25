import { router } from 'expo-router';
import { awaitingAiCount, remainingTasks } from '../../src/logic/session';
import { useApp } from '../../src/state/AppState';
import { Body, Button, Card, CardHeader, Gap, Title } from '../../src/ui/kit';
import { TabScreen } from '../../src/ui/TabScreen';

/** Zhumbaktar: what they are and where the next one is. The library itself is the next stage. */
export default function Zhumbaktar() {
  const { pack, log, synced, reviews, t } = useApp();
  const inPack = !!pack && remainingTasks(pack, log, synced).some((task) => task.format === 'zhumbak');
  const pending = awaitingAiCount(log, reviews);

  return (
    <TabScreen>
      <Title>{t('tabs.zhumbak')}</Title>
      <Gap size={8} />
      <Card>
        <CardHeader icon="search" title={t('zhumbak.introTitle')} />
        <Body>{t('zhumbak.intro')}</Body>
      </Card>
      <Card>
        <Body>{inPack ? t('zhumbak.inPack') : t('zhumbak.none')}</Body>
        {pending > 0 && <Body muted>{t('today.awaitingAi', { count: pending })}</Body>}
        {inPack && (
          <>
            <Gap size={12} />
            <Button title={t('today.start')} onPress={() => router.push('/session?mode=lesson')} />
          </>
        )}
      </Card>
    </TabScreen>
  );
}
