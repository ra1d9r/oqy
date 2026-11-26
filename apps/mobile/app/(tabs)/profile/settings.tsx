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
import { useT } from '../../../src/ui/useT';

const SIZES = [
  { title: 'ui.settings.smaller', scale: 0.9 },
  { title: 'ui.settings.normal', scale: 1 },
  { title: 'ui.settings.bigger', scale: 1.2 },
] as const;

/** Profile settings (not in Figma): language, notifications, font size, sign out. */
export default function Settings() {
  const router = useRouter();
  const s = useStore();
  const t = useT();
  const [confirmExit, setConfirmExit] = useState(false);

  return (
    <Screen topBar={<TopBar left="back" title={t('ui.settings.kicker')} />}>
      <Txt variant="displayL" accessibilityRole="header">
        {t('ui.settings.title')}
      </Txt>

      <Card style={{ gap: spacing.md }}>
        <Txt variant="displayM">{t('ui.settings.language')}</Txt>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Chip title="Русский" selected={s.profile.language === 'ru'} onPress={() => s.setLanguage('ru')} />
          <Chip title="Қазақша" selected={s.profile.language === 'kk'} onPress={() => s.setLanguage('kk')} />
        </View>
        {s.profile.language === 'kk' ? (
          <Txt variant="caption" color={colors.textSecondary}>
            {t('ui.settings.contentNote')}
          </Txt>
        ) : null}
      </Card>

      <Card style={{ gap: spacing.md }}>
        <Txt variant="displayM">{t('ui.settings.textSize')}</Txt>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          {SIZES.map((z) => (
            <Chip key={z.title} title={t(z.title)} selected={s.profile.font_scale === z.scale} onPress={() => s.updateProfile({ font_scale: z.scale })} />
          ))}
        </View>
        <Txt variant="bodyReading" scale={s.profile.font_scale}>
          {t('ui.settings.preview')}
        </Txt>
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <Toggle
          title={t('ui.settings.reminders')}
          hint={t('ui.settings.remindersHint')}
          value={s.profile.notifications_enabled}
          onChange={(v) => s.updateProfile({ notifications_enabled: v })}
        />
        <Toggle title={t('ui.settings.offlineOnly')} hint={t('ui.settings.offlineOnlyHint')} value={s.forceOffline} onChange={s.setForceOffline} />
      </Card>

      <Card tone="sky" corner="md" raised={false} padding={spacing.md} onPress={() => router.navigate('/states')} role="link" label={`${t('ui.states.kicker')}: ${t('ui.settings.statesHint')}`}>
        <Txt variant="labelL">{t('ui.settings.states')}</Txt>
        <Txt variant="caption">{t('ui.settings.statesHint')}</Txt>
      </Card>

      <Button title={t(s.profile.is_guest ? 'ui.settings.signIn' : 'ui.settings.signOut')} variant="secondary" onPress={() => (s.profile.is_guest ? router.navigate('/auth') : setConfirmExit(true))} />
      <Txt variant="caption" color={colors.textSecondary} align="center">
        {s.profile.email ? t('ui.settings.account', { email: s.profile.email }) : t(s.profile.is_guest ? 'ui.settings.guest' : 'ui.settings.noEmail')}
      </Txt>

      <Sheet visible={confirmExit} onClose={() => setConfirmExit(false)} closeTitle={t('ui.settings.stay')}>
        <Txt variant="displayL">{t('ui.settings.confirmTitle')}</Txt>
        <Txt variant="bodyM">{t('ui.settings.confirmText')}</Txt>
        <Button
          title={t('ui.settings.signOut')}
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
