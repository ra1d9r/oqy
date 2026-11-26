import { Redirect, router } from 'expo-router';
import { DIAGNOSTICS } from '../src/content/bundled';
import { useApp } from '../src/state/AppState';
import { Body, Button, Card, Gap, Loading, Screen, Title } from '../src/ui/kit';

/**
 * Starting diagnostic: the bundled fixed pack. Its answers set the initial
 * profile (locally now, on the server at the first sync). Skipping keeps
 * the same pack as the first lesson.
 */
export default function Diagnostic() {
  const { ready, user, lang, t, updateUser } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/onboarding" />;
  if (user.diagnostic !== 'pending') return <Redirect href="/" />;

  // The redirect above takes the student on.
  const skip = () => updateUser({ diagnostic: 'skipped' });

  return (
    <Screen
      footer={
        <>
          <Button title={t('diagnostic.start')} onPress={() => router.push('/session?mode=diagnostic')} />
          <Button title={t('diagnostic.skip')} kind="ghost" onPress={() => void skip()} />
        </>
      }
    >
      <Title>{t('diagnostic.title')}</Title>
      <Gap />
      <Card>
        <Body>{t('diagnostic.body', { count: DIAGNOSTICS[lang].taskIds.length })}</Body>
      </Card>
      <Body muted>{t('diagnostic.skipNote')}</Body>
    </Screen>
  );
}
