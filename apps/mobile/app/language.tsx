import { useRouter } from 'expo-router';
import { View } from 'react-native';
import type { Language } from '../src/data/schema';
import { useStore } from '../src/data/store';
import { colors, spacing } from '../src/theme';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { Mascot } from '../src/ui/illustrations';
import { Screen } from '../src/ui/Screen';
import { Txt } from '../src/ui/Txt';
import { useT } from '../src/ui/useT';

const LANGS: { id: Language; title: string; hint: string }[] = [
  { id: 'ru', title: 'Русский', hint: 'Тексты и подсказки на русском' },
  { id: 'kk', title: 'Қазақша', hint: 'Мәтіндер мен кеңестер қазақша' },
];

/** Language choice (not in Figma). */
export default function LanguageScreen() {
  const router = useRouter();
  const { profile, setLanguage, finishOnboarding } = useStore();
  const t = useT();

  return (
    <Screen standalone gap={spacing.lg}>
      <View style={{ alignItems: 'center', gap: spacing.md, marginTop: spacing.xl }}>
        <Mascot mood="thinking" width={90} />
        <Txt variant="displayL" align="center" accessibilityRole="header">
          {'На каком языке читаем?\nҚай тілде оқимыз?'}
        </Txt>
      </View>
      <View accessibilityRole="radiogroup" style={{ gap: spacing.md }}>
        {LANGS.map((l) => {
          const on = profile.language === l.id;
          return (
            <Card key={l.id} tone={on ? 'lavender' : 'white'} onPress={() => setLanguage(l.id)} label={`${l.title}${on ? t('ui.answer.selected') : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <View style={{ flex: 1, gap: spacing.xs }}>
                <Txt variant="displayM">{l.title}</Txt>
                <Txt variant="caption" color={colors.textSecondary}>
                  {l.hint}
                </Txt>
              </View>
              <Txt variant="displayM">{on ? '✓' : ''}</Txt>
            </Card>
          );
        })}
      </View>
      <Txt variant="caption" color={colors.textSecondary} align="center">
        {t('ui.lang.hint')}
      </Txt>
      <Button
        title={t('ui.common.continue')}
        onPress={() => {
          finishOnboarding();
          router.replace('/auth');
        }}
      />
    </Screen>
  );
}
