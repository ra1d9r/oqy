import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Redirect } from 'expo-router';
import type { Lang } from '@orleu/core';
import { translate } from '../src/i18n';
import { useApp } from '../src/state/AppState';
import type { StudentUser } from '../src/storage/appStore';
import { Body, Button, Gap, Label, Pill, Screen, Title, colors, space } from '../src/ui/kit';

const GRADES: StudentUser['grade'][] = [7, 8, 9];
const LANGS: Lang[] = ['ru', 'kk'];

/** Registration + short questionnaire. Works offline; the id is made on the device. */
export default function Onboarding() {
  const { ready, user, register } = useApp();
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<StudentUser['grade'] | null>(null);
  const [lang, setLang] = useState<Lang>('ru');
  const [busy, setBusy] = useState(false);
  // The student picks the language here, so this screen follows the choice live.
  const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate(lang, key, params);

  const canSubmit = name.trim().length > 0 && grade !== null && !busy;

  const submit = async () => {
    if (!canSubmit || grade === null) return;
    setBusy(true);
    try {
      await register({ name: name.trim(), grade, lang });
      // The redirect below takes the new student on.
    } finally {
      setBusy(false);
    }
  };

  if (ready && user) return <Redirect href="/" />;
  return (
    <Screen footer={<Button title={t('onboarding.submit')} onPress={submit} disabled={!canSubmit} />}>
      <Title>{t('onboarding.title')}</Title>
      <Body muted>{t('onboarding.subtitle')}</Body>
      <Gap size={space.xl} />

      <Label>{t('onboarding.lang')}</Label>
      <View style={styles.row}>
        {LANGS.map((l) => (
          <Pill key={l} text={translate(l, `lang.${l}`)} selected={lang === l} onPress={() => setLang(l)} />
        ))}
      </View>
      <Gap size={space.xl} />

      <Label>{t('onboarding.name')}</Label>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder={t('onboarding.namePlaceholder')}
        placeholderTextColor={colors.muted}
        maxLength={60}
        autoCapitalize="words"
        autoComplete="off"
        returnKeyType="done"
        accessibilityLabel={t('onboarding.name')}
      />
      <Gap size={space.xl} />

      <Label>{t('onboarding.grade')}</Label>
      <View style={styles.row}>
        {GRADES.map((g) => (
          <Pill key={g} text={t('onboarding.gradeValue', { grade: g })} selected={grade === g} onPress={() => setGrade(g)} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: {
    minHeight: 54,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    fontSize: 18,
    color: colors.text,
  },
});
