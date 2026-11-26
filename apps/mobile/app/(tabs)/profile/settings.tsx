import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useStore } from '../../../src/data/store';
import { colors, spacing } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Card } from '../../../src/ui/Card';
import { Chip } from '../../../src/ui/Chip';
import { Screen } from '../../../src/ui/Screen';
import { Sheet } from '../../../src/ui/Sheet';
import { Toggle } from '../../../src/ui/Toggle';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

const SIZES = [
  { title: 'Мельче', scale: 0.9 },
  { title: 'Обычный', scale: 1 },
  { title: 'Крупнее', scale: 1.2 },
];

/** Profile settings (not in Figma): language, notifications, font size, sign out. */
export default function Settings() {
  const router = useRouter();
  const s = useStore();
  const [confirmExit, setConfirmExit] = useState(false);

  return (
    <Screen topBar={<TopBar left="back" title="Настройки" />}>
      <Txt variant="displayL" accessibilityRole="header">
        Под себя
      </Txt>

      <Card style={{ gap: spacing.md }}>
        <Txt variant="displayM">Язык</Txt>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Chip title="Русский" selected={s.profile.language === 'ru'} onPress={() => s.setLanguage('ru')} />
          <Chip title="Қазақша" selected={s.profile.language === 'kk'} onPress={() => s.setLanguage('kk')} />
        </View>
        {s.profile.language === 'kk' ? (
          <Txt variant="caption" color={colors.textSecondary}>
            Қазақша нұсқасы дайындалуда. Әзірге мәтіндер орыс тілінде.
          </Txt>
        ) : null}
      </Card>

      <Card style={{ gap: spacing.md }}>
        <Txt variant="displayM">Размер текста</Txt>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          {SIZES.map((z) => (
            <Chip key={z.title} title={z.title} selected={s.profile.font_scale === z.scale} onPress={() => s.updateProfile({ font_scale: z.scale })} />
          ))}
        </View>
        <Txt variant="bodyReading" scale={s.profile.font_scale}>
          Так будут выглядеть тексты в чтении.
        </Txt>
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <Toggle
          title="Напоминания"
          hint="Одно доброе напоминание вечером, если день без текста"
          value={s.profile.notifications_enabled}
          onChange={(v) => s.updateProfile({ notifications_enabled: v })}
        />
        <Toggle title="Только загруженное" hint="Работать как без сети: проверка офлайн-режима" value={s.forceOffline} onChange={s.setForceOffline} />
      </Card>

      <Card tone="sky" corner="md" raised={false} padding={spacing.md} onPress={() => router.navigate('/states')} role="link" label="Состояния экранов: пусто, загрузка, ошибка, нет сети">
        <Txt variant="labelL">Состояния экранов  →</Txt>
        <Txt variant="caption">Пусто, загрузка, ошибка, нет сети</Txt>
      </Card>

      <Button title={s.profile.is_guest ? 'Войти или создать аккаунт' : 'Выйти'} variant="secondary" onPress={() => (s.profile.is_guest ? router.navigate('/auth') : setConfirmExit(true))} />
      <Txt variant="caption" color={colors.textSecondary} align="center">
        {s.profile.email ? `Аккаунт: ${s.profile.email}` : s.profile.is_guest ? 'Ты без аккаунта: прогресс хранится только на этом телефоне.' : 'Аккаунт без почты'}
      </Txt>

      <Sheet visible={confirmExit} onClose={() => setConfirmExit(false)} closeTitle="Остаться">
        <Txt variant="displayL">Выйти из аккаунта?</Txt>
        <Txt variant="bodyM">Скачанные книги останутся на телефоне. Войти можно снова в любой момент.</Txt>
        <Button
          title="Выйти"
          variant="secondary"
          onPress={() => {
            setConfirmExit(false);
            s.signOut();
            router.replace('/');
          }}
        />
      </Sheet>
    </Screen>
  );
}
