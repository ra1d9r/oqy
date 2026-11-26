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
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = () => {
    if (mode === 'signup' && !name.trim()) return setError('Напиши, как тебя зовут.');
    if (!EMAIL.test(email.trim())) return setError('Проверь почту: похоже, в адресе опечатка.');
    if (!online) return setError('Чтобы получить код, нужна сеть. Можно продолжить без аккаунта.');
    setError(null);
    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      setStep('code');
    }, 500);
  };

  const verify = () => {
    if (code.length !== CODE_LENGTH) return setError(`В коде ${CODE_LENGTH} цифр.`);
    setError(null);
    signIn(name, email.trim());
    router.replace('/home');
  };

  return (
    <Screen standalone gap={spacing.lg}>
      <View style={{ alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg }}>
        <Mascot width={80} />
        <Txt variant="displayL" align="center" accessibilityRole="header">
          {step === 'code' ? 'Проверь почту' : mode === 'signup' ? 'Давай познакомимся' : 'С возвращением!'}
        </Txt>
        <Txt variant="bodyM" align="center">
          {step === 'code' ? `Мы отправили код на ${email.trim()}` : 'Аккаунт сохранит прогресс, даже если сменишь телефон.'}
        </Txt>
      </View>

      {step === 'form' ? (
        <>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' }}>
            <Chip title="Регистрация" selected={mode === 'signup'} onPress={() => setMode('signup')} />
            <Chip title="Вход" selected={mode === 'signin'} onPress={() => setMode('signin')} />
          </View>
          <Card style={{ gap: spacing.md }}>
            {mode === 'signup' ? <Field label="Имя" value={name} onChangeText={setName} autoComplete="given-name" placeholder="Например, Амина" /> : null}
            <Field label="E-mail" value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address" autoCapitalize="none" placeholder="name@mail.kz" />
          </Card>
          <Button title="Получить код" onPress={sendCode} loading={busy} />
        </>
      ) : (
        <>
          <Card style={{ gap: spacing.md }}>
            <Field
              label="Код из письма"
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, CODE_LENGTH))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              placeholder="000000"
              big
            />
          </Card>
          <Button title="Войти" onPress={verify} />
          <Button title="Изменить почту" variant="secondary" onPress={() => setStep('form')} />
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
        title="Продолжить без аккаунта"
        variant="secondary"
        onPress={() => {
          continueAsGuest();
          router.replace('/home');
        }}
      />
      <Txt variant="caption" color={colors.textSecondary} align="center">
        Без аккаунта прогресс хранится только на этом телефоне.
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
