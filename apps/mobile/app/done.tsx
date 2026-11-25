import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { remainingTasks } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Body, Button, Card, Gap, Loading, Notice, Screen, Title } from '../src/ui/kit';
import { goHome } from '../src/ui/nav';

/** The pack on the phone is fully answered and there is no network yet. */
export default function Done() {
  const { ready, user, pack, log, synced, t } = useApp();
  const [waiting, setWaiting] = useState(false);
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/onboarding" />;

  return (
    <Screen footer={<Button kind="ghost" title={t('common.toToday')} onPress={goHome} />}>
      <Title>{t('done.title')}</Title>
      {pack && remainingTasks(pack, log, synced).length > 0 && (
        <Card>
          <Notice tone="good" text={t('done.arrived')} />
          <Button title={t('today.start')} onPress={() => router.replace('/session?mode=lesson')} />
        </Card>
      )}
      <Body muted>{t('done.body')}</Body>
      <Gap />
      <Card>
        <Button title={t('done.replay')} onPress={() => router.push('/session?mode=practice')} disabled={!pack} />
        <Body muted>{t('done.replayNote')}</Body>
      </Card>
      <Card>
        <Button kind="secondary" title={t('done.materials')} onPress={() => router.dismissTo('/learning')} />
      </Card>
      <Card>
        <Button kind="secondary" title={t('done.wait')} onPress={() => setWaiting(true)} />
        {waiting && <Notice text={t('done.waitNote')} />}
      </Card>
    </Screen>
  );
}
