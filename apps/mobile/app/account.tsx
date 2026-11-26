import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, TextInput } from 'react-native';
import { useApp } from '../src/state/AppState';
import { Box, Button, Gap, Header, Loading, Notice, Screen, Txt, colors, space } from '../src/ui/kit';
import { fonts } from '../src/ui/theme';

/**
 * Account or guest. Until accounts reach the server (stage 6) the name is
 * kept on the device only; a guest has no name and is shown as «Гость».
 */
export default function Account() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { ready } = useApp();
  if (!ready) return <Loading />;
  // Mounted only once storage is read, so the name field starts from the saved name.
  return <AccountForm login={mode === 'login'} />;
}

function AccountForm({ login }: { login: boolean }) {
  const { user, t, updateUser } = useApp();
  const [name, setName] = useState(user?.name ?? '');

  const finish = () => router.replace('/');
  const save = async () => {
    const clean = name.trim();
    if (!clean) return;
    await updateUser({ name: clean });
    finish();
  };
  const guest = async () => {
    await updateUser({ name: null });
    finish();
  };

  if (login) {
    return (
      <Screen
        header={<Header title={t('v2.account.loginTitle')} onBack={() => router.back()} />}
        footer={<Button title={t('v2.welcome.start')} onPress={() => router.replace('/setup')} />}
      >
        <Txt v="d2" header>
          {t('v2.account.loginTitle')}
        </Txt>
        <Gap size={space.lg} />
        <Notice text={t('v2.account.loginSoon')} />
      </Screen>
    );
  }

  return (
    <Screen
      header={<Header title={t('v2.account.title')} onBack={user?.diagnostic === 'pending' ? undefined : () => router.back()} />}
      footer={
        <>
          <Button title={t('v2.account.save')} disabled={!name.trim()} onPress={save} />
          {!user?.name && <Button kind="secondary" title={t('v2.account.guest')} onPress={guest} />}
        </>
      }
    >
      <Txt v="d2" header>
        {t('v2.account.title')}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{t('v2.account.body')}</Txt>
      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.account.name')}</Txt>
      <Gap size={space.sm} />
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        maxLength={60}
        autoComplete="given-name"
        placeholder={t('onboarding.namePlaceholder')}
        placeholderTextColor={colors.ink3}
        accessibilityLabel={t('v2.account.name')}
      />
      {!user?.name && (
        <>
          <Gap size={space.xl} />
          <Box tint="sky">
            <Txt v="label">{t('v2.account.guestTitle')}</Txt>
            <Txt v="small" color={colors.ink} style={{ marginTop: 4 }}>
              {t('v2.account.guestBody')}
            </Txt>
          </Box>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { height: 54, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.semi, fontSize: 16, color: colors.ink },
});
