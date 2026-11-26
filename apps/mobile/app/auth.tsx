import { useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { useStore } from '../src/data/store';
import { colors, fonts, radius, spacing, stroke } from '../src/theme';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { Chip } from '../src/ui/Chip';
import { Mascot } from '../src/ui/illustrations';
import { Screen } from '../src/ui/Screen';
import { Txt } from '../src/ui/Txt';
import { useT } from '../src/ui/useT';

const CODE_LENGTH = 6;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sign in / sign up (not in Figma). A stub of Supabase Auth email OTP:
 *   send code  → supabase.auth.signInWithOtp({ email, options: { data: { display_name } } })
 *   check code → supabase.auth.verifyOtp({ email, token, type: 'email' })
 * The mock accepts any 6 digits.
 */
export default function Auth() {
  const router = useRouter();
  const { signIn, continueAsGuest, online } = useStore();
  const t = useT();
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = () => {
    if (mode === 'signup' && !name.trim()) return setError(t('ui.auth.errName'));
    if (!EMAIL.test(email.trim())) return setError(t('ui.auth.errEmail'));
    if (!online) return setError(t('ui.auth.errOffline'));
    setError(null);
    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      setStep('code');
    }, 500);
  };

  const verify = () => {
    if (code.length !== CODE_LENGTH) return setError(t('ui.auth.errCode', { n: CODE_LENGTH }));
    setError(null);
    signIn(name, email.trim());
    router.replace('/home');
  };

  return (
    <Screen standalone gap={spacing.lg}>
      <View style={{ alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg }}>
        <Mascot width={80} />
        <Txt variant="displayL" align="center" accessibilityRole="header">
          {t(step === 'code' ? 'ui.auth.checkMail' : mode === 'signup' ? 'ui.auth.signUpTitle' : 'ui.auth.signInTitle')}
        </Txt>
        <Txt variant="bodyM" align="center">
          {step === 'code' ? t('ui.auth.codeSent', { email: email.trim() }) : t('ui.auth.why')}
        </Txt>
      </View>

      {step === 'form' ? (
        <>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' }}>
            <Chip title={t('ui.auth.signUp')} selected={mode === 'signup'} onPress={() => setMode('signup')} />
            <Chip title={t('ui.auth.signIn')} selected={mode === 'signin'} onPress={() => setMode('signin')} />
          </View>
          <Card style={{ gap: spacing.md }}>
            {mode === 'signup' ? <Field label={t('ui.auth.name')} value={name} onChangeText={setName} autoComplete="given-name" placeholder={t('ui.auth.namePlaceholder')} /> : null}
            <Field label={t('ui.auth.email')} value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address" autoCapitalize="none" placeholder="name@mail.kz" />
          </Card>
          <Button title={t('ui.auth.getCode')} onPress={sendCode} loading={busy} />
        </>
      ) : (
        <>
          <Card style={{ gap: spacing.md }}>
            <Field
              label={t('ui.auth.code')}
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, CODE_LENGTH))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              placeholder="000000"
              big
            />
          </Card>
          <Button title={t('ui.auth.enter')} onPress={verify} />
          <Button title={t('ui.auth.changeEmail')} variant="secondary" onPress={() => setStep('form')} />
        </>
      )}

      {error ? (
        <Card tone="peach" corner="md" raised={false} padding={spacing.md}>
          <Txt variant="labelM" accessibilityRole="alert" accessibilityLiveRegion="assertive">
            {error}
          </Txt>
        </Card>
      ) : null}

      <Button
        title={t('ui.auth.guest')}
        variant="secondary"
        onPress={() => {
          continueAsGuest();
          router.replace('/home');
        }}
      />
      <Txt variant="caption" color={colors.textSecondary} align="center">
        {t('ui.auth.guestNote')}
      </Txt>
    </Screen>
  );
}

function Field({ label, big, ...input }: TextInputProps & { label: string; big?: boolean }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <Txt variant="labelM">{label}</Txt>
      <TextInput
        {...input}
        accessibilityLabel={label}
        placeholderTextColor={colors.textSecondary}
        style={{
          minHeight: 48,
          borderWidth: stroke,
          borderColor: colors.borderStrong,
          borderRadius: radius.md,
          paddingHorizontal: spacing.md,
          backgroundColor: colors.bgSurfaceWarm,
          color: colors.textPrimary,
          fontFamily: big ? fonts.unboundedBold : fonts.nunitoSemiBold,
          fontSize: big ? 22 : 16,
          letterSpacing: big ? 6 : 0,
        }}
      />
    </View>
  );
}
