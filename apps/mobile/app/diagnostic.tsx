import { Redirect, router } from 'expo-router';
import { DIAGNOSTIC } from '../src/content/bundled';
import { useApp } from '../src/state/AppState';
import { Body, Button, Card, Gap, Screen, Title } from '../src/ui/kit';

/**
 * Starting diagnostic: the bundled fixed pack. Its answers set the initial
 * profile (locally now, on the server at the first sync). Skipping keeps
 * the same pack as the first lesson.
 */
export default function Diagnostic() {
  const { user, t, updateUser } = useApp();
  if (!user) return <Redirect href="/onboarding" />;

  const skip = async () => {
    await updateUser({ diagnostic: 'skipped' });
    router.replace('/today');
  };

  return (
    <Screen
      footer={
        <>
          <Button title={t('diagnostic.start')} onPress={() => router.push('/session?mode=diagnostic')} />
          <Button title={t('diagnostic.skip')} kind="ghost" onPress={skip} />
        </>
      }
    >
      <Title>{t('diagnostic.title')}</Title>
      <Gap />
      <Card>
        <Body>{t('diagnostic.body', { count: DIAGNOSTIC.taskIds.length })}</Body>
      </Card>
      <Body muted>{t('diagnostic.skipNote')}</Body>
    </Screen>
  );
}
