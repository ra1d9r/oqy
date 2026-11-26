import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { localSkills } from '../../../src/data/l10n';
import { skillProgress } from '../../../src/data/mock';
import { useStore } from '../../../src/data/store';
import { colors, spacing, type Tone } from '../../../src/theme';
import { Card } from '../../../src/ui/Card';
import { Avatar } from '../../../src/ui/illustrations';
import { ProgressBar } from '../../../src/ui/ProgressBar';
import { Screen } from '../../../src/ui/Screen';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';
import { useT } from '../../../src/ui/useT';

/** Figma 06 · Профиль (24:18484). */
export default function Profile() {
  const router = useRouter();
  const { profile } = useStore();
  const t = useT();
  // «с ноября» / «қарашадан бері»: the month form each language needs.
  const month = t('ui.profile.months').split(',')[new Date(profile.joined_at).getMonth()] ?? '';

  const stats: { value: string; label: string; tone: Tone; streak?: boolean }[] = [
    { value: String(profile.texts_read), label: t.plural('ui.profile.texts', profile.texts_read), tone: 'sun' },
    { value: `${profile.comprehension_percent}%`, label: t('ui.profile.understanding'), tone: 'mint' },
    { value: String(profile.streak_days), label: t.plural('ui.profile.days', profile.streak_days), tone: 'peach', streak: true },
  ];

  return (
    <Screen topBar={<TopBar title={t('ui.profile.kicker')} right={{ kind: 'avatar', href: '/profile/settings', label: t('ui.a11y.profileSettings') }} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xl, minHeight: 110 }}>
        <Avatar size={98} />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Txt variant="displayXL" accessibilityRole="header">
            {profile.display_name}
          </Txt>
          <Txt variant="bodyL">{profile.motto}</Txt>
          <Txt variant="caption" color={colors.textSecondary}>
            {t.plural('ui.profile.rhythm', profile.streak_days, { month })}
          </Txt>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        {stats.map((s) => (
          <Card
            key={s.label}
            tone={s.tone}
            padding={spacing.md}
            style={{ flex: 1, height: 86, gap: spacing.xs }}
            onPress={() => router.navigate(s.streak ? '/profile/achievements' : '/home/skills')}
            label={`${s.value} ${s.label}`}
          >
            <Txt variant="displayL">{s.value}</Txt>
            <Txt variant="caption">{s.label}</Txt>
          </Card>
        ))}
      </View>

      <Card style={{ gap: spacing.md }}>
        <Txt variant="displayM" accessibilityRole="header">
          {t('ui.profile.superpowers')}
        </Txt>
        {localSkills(t.lang).map((skill) => {
          const percent = skillProgress.find((p) => p.skill_id === skill.id)?.percent ?? 0;
          return (
            <View key={skill.id} style={{ gap: spacing.xs }}>
              <View style={{ flexDirection: 'row' }}>
                <Txt variant="labelM" style={{ flex: 1 }}>
                  {skill.title}
                </Txt>
                <Txt variant="labelM">{percent}%</Txt>
              </View>
              <ProgressBar percent={percent} height={10} fill={colors[skill.color]} track={colors.bgSurfaceWarm} label={`${skill.title}: ${percent}%`} />
            </View>
          );
        })}
      </Card>

      <Card
        tone="sky"
        onPress={() => router.navigate('/practice/zhumbak')}
        label={`${t('ui.profile.nextTitle')}. ${t('ui.profile.nextText')} ${t('ui.profile.nextLink')}`}
        style={{ gap: spacing.xs }}
      >
        <Txt variant="displayM">{t('ui.profile.nextTitle')}</Txt>
        <Txt variant="bodyL">{t('ui.profile.nextText')}</Txt>
        <Txt variant="labelM">{t('ui.profile.nextLink')}</Txt>
      </Card>

      <Txt variant="caption" color={colors.textSecondary}>
        {t('ui.profile.pace')}
      </Txt>
    </Screen>
  );
}
