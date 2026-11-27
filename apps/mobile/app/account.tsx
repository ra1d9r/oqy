import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, TextInput, type TextInputProps } from 'react-native';
import { PASSWORD_MIN } from '@orleu/core';
import type { MessageKey } from '../src/i18n';
import type { AccountOutcome } from '../src/logic/account';
import { useApp } from '../src/state/AppState';
import { Box, Button, Gap, Header, Loading, Notice, Screen, Txt, colors, space } from '../src/ui/kit';
import { RecoveryCode } from '../src/ui/RecoveryCode';
import { fonts } from '../src/ui/theme';

/**
 * Account (stage 6): create one from the guest on this device, or log in.
 * Creating keeps the same student, so the progress and the queue stay; a
 * login brings the account's progress and takes the guest's answers along.
 * Both need the network; learning without an account works as before.
 */
export default function Account() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { ready } = useApp();
  if (!ready) return <Loading />;
  // Mounted only once storage is read, so the fields start from the saved values.
  return mode === 'login' ? <LoginForm /> : mode === 'reset' ? <ResetForm /> : <RegisterForm />;
}

const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

function useErrorText() {
  const { t } = useApp();
  return (out: AccountOutcome | null): string | null => {
    if (!out || out.status === 'ok') return null;
    if (out.status === 'offline') return t('v2.account.err.offline');
    if (out.error === 'too_many_attempts') return t('v2.account.err.too_many_attempts', { sec: out.retryAfterSec ?? 30 });
    const key = `v2.account.err.${out.error}` as MessageKey;
    return ['email_taken', 'student_taken', 'wrong_credentials', 'invalid_request'].includes(out.error) ? t(key) : t('v2.account.err.other');
  };
}

function Field({ label, hint, ...input }: TextInputProps & { label: string; hint?: string }) {
  return (
    <>
      <Gap size={space.lg} />
      <Txt v="kicker">{label}</Txt>
      <Gap size={space.sm} />
      <TextInput style={styles.input} placeholderTextColor={colors.ink3} accessibilityLabel={label} {...input} />
      {hint ? (
        <Txt v="caption" style={{ marginTop: 4 }}>
          {hint}
        </Txt>
      ) : null}
    </>
  );
}

function RegisterForm() {
  const { user, account, t, updateUser, signUp } = useApp();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [result, setResult] = useState<AccountOutcome | null>(null);
  // The recovery code of the new account: shown once, and the screen waits for «я сохранил».
  const [recovery, setRecovery] = useState<string | null>(null);
  const errorText = useErrorText();
  const onboarding = user?.diagnostic === 'pending' || !user;
  const canCreate = looksLikeEmail(email) && password.length >= PASSWORD_MIN && !!user && !account;

  const create = async () => {
    const out = await signUp({ email: email.trim(), password, name: name.trim() || null });
    setResult(out);
    if (out.status === 'ok') {
      if (out.recoveryCode) setRecovery(out.recoveryCode);
      else router.replace('/');
    }
  };
  const guest = async () => {
    await updateUser({ name: name.trim() || null });
    router.replace('/');
  };

  if (recovery) {
    return (
      <Screen header={<Header title={t('v2.recovery.title')} />}>
        <RecoveryCode code={recovery} t={t} onDone={() => router.replace('/')} />
      </Screen>
    );
  }

  return (
    <Screen
      header={<Header title={t('v2.account.title')} onBack={onboarding ? undefined : () => router.back()} />}
      footer={
        <>
          <Button title={t('v2.account.create')} disabled={!canCreate} onPress={create} />
          {!account && <Button kind="secondary" title={t('v2.account.guest')} onPress={guest} />}
        </>
      }
    >
      <Txt v="d2" header>
        {t('v2.account.title')}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{t('v2.account.body')}</Txt>
      <Field label={t('v2.account.name')} value={name} onChangeText={setName} maxLength={60} autoComplete="given-name" placeholder={t('v2.account.namePlaceholder')} />
      <Field
        label={t('v2.account.email')}
        value={email}
        onChangeText={setEmail}
        maxLength={254}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        inputMode="email"
        placeholder="aru@mail.kz"
      />
      <Field
        label={t('v2.account.password')}
        hint={t('v2.account.passwordHint')}
        value={password}
        onChangeText={setPassword}
        maxLength={128}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
      />
      {errorText(result) && (
        <>
          <Gap size={space.lg} />
          <Notice tone="warn" text={errorText(result)!} />
        </>
      )}
      <Gap size={space.lg} />
      <Button kind="ghost" title={t('v2.account.haveAccount')} onPress={() => router.replace('/account?mode=login')} />
      {!account && (
        <>
          <Gap size={space.md} />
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

function LoginForm() {
  const { user, account, log, t, signIn } = useApp();
  const [email, setEmail] = useState(account?.email ?? '');
  const [password, setPassword] = useState('');
  const [result, setResult] = useState<AccountOutcome | null>(null);
  const errorText = useErrorText();
  const guestWithAnswers = !!user && !account && log.length > 0;

  const login = async () => {
    const out = await signIn({ email: email.trim(), password });
    setResult(out);
    if (out.status === 'ok') router.replace('/');
  };

  return (
    <Screen
      header={<Header title={t('v2.account.loginTitle')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} />}
      footer={<Button title={t('v2.account.login')} disabled={!looksLikeEmail(email) || !password} onPress={login} />}
    >
      <Txt v="d2" header>
        {t('v2.account.loginTitle')}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{t('v2.account.loginBody')}</Txt>
      {guestWithAnswers && (
        <>
          <Gap size={space.md} />
          <Notice text={t('v2.account.loginGuest')} />
        </>
      )}
      <Field
        label={t('v2.account.email')}
        value={email}
        onChangeText={setEmail}
        maxLength={254}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        inputMode="email"
        placeholder="aru@mail.kz"
      />
      <Field label={t('v2.account.password')} value={password} onChangeText={setPassword} maxLength={128} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" />
      {errorText(result) && (
        <>
          <Gap size={space.lg} />
          <Notice tone="warn" text={errorText(result)!} />
        </>
      )}
      <Gap size={space.lg} />
      <Button kind="ghost" title={t('v2.reset.link')} onPress={() => router.replace('/account?mode=reset')} />
      {!account && <Button kind="ghost" title={t('v2.account.noAccount')} onPress={() => router.replace(user ? '/account' : '/setup')} />}
    </Screen>
  );
}

/**
 * A forgotten password: the email, the recovery code from sign-up and a new
 * password. No email is sent. After it the person sees the new recovery code
 * (the old one is spent) and this device is logged in.
 */
function ResetForm() {
  const { account, t, resetPassword } = useApp();
  const [email, setEmail] = useState(account?.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [result, setResult] = useState<AccountOutcome | null>(null);
  const [fresh, setFresh] = useState<{ code: string; loggedIn: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const problem = (out: AccountOutcome | null): string | null => {
    if (!out || out.status === 'ok') return null;
    if (out.status === 'offline') return t('v2.account.err.offline');
    if (out.error === 'too_many_attempts') return t('v2.account.err.too_many_attempts', { sec: out.retryAfterSec ?? 30 });
    if (out.error === 'invalid_request') return t('v2.reset.err.invalid');
    return out.error === 'wrong_credentials' ? t('v2.reset.err.wrong') : t('v2.account.err.other');
  };
  const submit = async () => {
    setBusy(true);
    const out = await resetPassword({ email: email.trim(), recoveryCode: code, newPassword: password });
    setResult(out);
    if (out.status === 'ok' && out.recoveryCode) setFresh({ code: out.recoveryCode, loggedIn: out.loggedIn === true });
    setBusy(false);
  };

  if (fresh) {
    return (
      <Screen header={<Header title={t('v2.reset.title')} />}>
        <RecoveryCode code={fresh.code} t={t} intro={t('v2.reset.done')} onDone={() => router.replace(fresh.loggedIn ? '/' : '/account?mode=login')} />
      </Screen>
    );
  }
  const ready = looksLikeEmail(email) && code.replace(/[^A-Za-z0-9]/g, '').length >= 16 && password.length >= PASSWORD_MIN;

  return (
    <Screen
      header={<Header title={t('v2.reset.title')} onBack={() => router.replace('/account?mode=login')} />}
      footer={<Button title={t('v2.reset.submit')} disabled={!ready || busy} onPress={submit} />}
    >
      <Txt v="d2" header>
        {t('v2.reset.title')}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{t('v2.reset.body')}</Txt>
      <Field
        label={t('v2.account.email')}
        value={email}
        onChangeText={setEmail}
        maxLength={254}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        inputMode="email"
        placeholder="aru@mail.kz"
      />
      <Field label={t('v2.reset.code')} hint={t('v2.reset.codeHint')} value={code} onChangeText={(x) => setCode(x.toUpperCase())} maxLength={40} autoCapitalize="characters" autoCorrect={false} />
      <Field
        label={t('v2.reset.newPassword')}
        hint={t('v2.account.passwordHint')}
        value={password}
        onChangeText={setPassword}
        maxLength={128}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
      />
      {problem(result) && (
        <>
          <Gap size={space.lg} />
          <Notice tone="warn" text={problem(result)!} />
        </>
      )}
      <Gap size={space.lg} />
      <Txt v="caption">{t('v2.reset.noCode')}</Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { height: 54, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.semi, fontSize: 16, color: colors.ink },
});
