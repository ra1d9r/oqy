import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { useApp } from '../src/state/AppState';
import { FigmaSvg } from '../src/ui/FigmaSvg';
import { Box, Button, Gap, Header, Loading, Notice, Row, Screen, Txt, colors, space } from '../src/ui/kit';

/** Why the level check, and what happens without it. Shown only while it has no answers. */
export default function Diagnostic() {
  const { ready, user, pack, log, t, updateUser } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  if (user.diagnostic !== 'pending' || log.length > 0) return <Redirect href="/" />;
  const count = pack?.tasks.length ?? 0;

  const skip = async () => {
    await updateUser({ diagnostic: 'skipped' });
    router.replace('/account');
  };

  return (
    <Screen
      header={<Header title={t('v2.setup.step2')} />}
      footer={
        <>
          <Button title={t('diagnostic.start')} onPress={() => router.push('/session?mode=diagnostic')} />
          <Button kind="secondary" title={t('v2.diag.skip')} onPress={skip} />
        </>
      }
    >
      <Txt v="d2" header>
        {t('v2.diag.title')}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{t('v2.diag.body', { count })}</Txt>
      <Gap size={space.xl} />
      <Row gap={space.md} style={{ alignItems: 'stretch' }}>
        <Box tint="sun" style={{ flex: 1 }}>
          <FigmaSvg name="rmReading" width={70} />
          <Gap size={space.sm} />
          <Txt v="label">{t('v2.subject.read')}</Txt>
          <Txt v="small">{t('v2.diag.read')}</Txt>
        </Box>
        <Box tint="sky" style={{ flex: 1 }}>
          <View style={{ height: 62 }}>
            <FigmaSvg name="mathGraph" width={70} />
          </View>
          <Gap size={space.sm} />
          <Txt v="label">{t('v2.subject.math')}</Txt>
          <Txt v="small">{t('v2.diag.math')}</Txt>
        </Box>
      </Row>
      <Gap size={space.lg} />
      <Notice tone="sun" text={t('v2.diag.notExam')} />
      <Gap size={space.sm} />
      <Txt v="caption" color={colors.ink3}>
        {t('diagnostic.skipNote')}
      </Txt>
    </Screen>
  );
}
