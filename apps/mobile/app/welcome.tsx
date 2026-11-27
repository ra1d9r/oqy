import { Redirect, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useApp } from '../src/state/AppState';
import { FigmaSvg } from '../src/ui/FigmaSvg';
import { Button, Gap, Loading, Screen, Txt, colors, space } from '../src/ui/kit';
import { tints } from '../src/ui/theme';

/** First screen: hand-drawn card, the wordmark, one line about the app. No slogans. */
export default function Welcome() {
  const { ready, user, t } = useApp();
  if (!ready) return <Loading />;
  if (user) return <Redirect href="/" />;

  return (
    <Screen
      padTop={space.lg}
      footer={
        <>
          <Button title={t('v2.welcome.start')} onPress={() => router.push('/setup')} />
          <Button kind="secondary" title={t('v2.welcome.login')} onPress={() => router.push('/account?mode=login')} />
          <Button kind="ghost" title={t('v2.teacher.entry')} onPress={() => router.push('/teacher')} />
        </>
      }
    >
      <View style={styles.card}>
        <View style={styles.art}>
          <FigmaSvg name="rmReading" width={120} style={{ position: 'absolute', left: 6, top: 20 }} />
          <FigmaSvg name="mathGraph" width={84} style={{ position: 'absolute', right: 4, top: 4 }} />
          <FigmaSvg name="lens" width={68} style={{ position: 'absolute', right: 46, bottom: 0 }} />
          <FigmaSvg name="rmFlyingPage" width={58} style={{ position: 'absolute', left: 120, top: 118, transform: [{ rotate: '-12deg' }] }} />
        </View>
        <Txt v="d1" center style={styles.wordmark}>
          oqy<Txt v="d1" color={colors.blue} style={styles.wordmark}>!</Txt>
        </Txt>
        <Gap size={space.sm} />
        <Txt v="body" color={colors.ink} center>
          {t('v2.welcome.about')}
        </Txt>
      </View>
      <Gap size={36} />
      <Txt v="d2" center>
        {t('v2.welcome.ready')}
      </Txt>
      <Gap size={space.sm} />
      <Txt v="small" center>
        {t('v2.welcome.readyBody')}
      </Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: tints.sky, borderWidth: 2, borderColor: colors.ink, borderRadius: 20, paddingTop: 26, paddingBottom: 22, paddingHorizontal: 18 },
  art: { height: 190 },
  wordmark: { fontFamily: 'Unbounded_900Black', fontSize: 44, lineHeight: 52, marginTop: 12 },
});
