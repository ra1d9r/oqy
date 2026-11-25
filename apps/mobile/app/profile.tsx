import { StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import type { Lang } from '@orleu/core';
import { translate } from '../src/i18n';
import { useApp } from '../src/state/AppState';
import { Avatar, Body, Button, Card, Gap, Label, Loading, Pill, Screen, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';

const LANGS: Lang[] = ['ru', 'kk'];

/** Who is learning, and the interface language. */
export default function Profile() {
  const { ready, user, t, lang, updateUser } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/onboarding" />;

  return (
    <Screen footer={<Button kind="ghost" title={t('common.back')} onPress={goBack} />}>
      <View style={styles.header}>
        <Avatar name={user.name} seed={user.studentId} size={72} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{user.name}</Text>
          <Body muted>{t('profile.grade', { grade: user.grade })}</Body>
        </View>
      </View>
      <Gap size={space.xl} />

      <Card>
        <Label>{t('profile.lang')}</Label>
        <View style={styles.row}>
          {LANGS.map((l) => (
            <Pill key={l} text={translate(l, `lang.${l}`)} selected={lang === l} onPress={() => void updateUser({ lang: l })} />
          ))}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  name: { fontSize: 24, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', gap: space.sm },
});
