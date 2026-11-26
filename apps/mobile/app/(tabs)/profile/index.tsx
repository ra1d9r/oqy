import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { skillProgress, skills } from '../../../src/data/mock';
import { useStore } from '../../../src/data/store';
import { colors, spacing, type Tone } from '../../../src/theme';
import { Card } from '../../../src/ui/Card';
import { Avatar } from '../../../src/ui/illustrations';
import { ProgressBar } from '../../../src/ui/ProgressBar';
import { Screen } from '../../../src/ui/Screen';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

/** «с ноября»: month in the genitive. */
const SINCE = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** Figma 06 · Профиль (24:18484). */
export default function Profile() {
  const router = useRouter();
  const { profile } = useStore();
  const since = SINCE[new Date(profile.joined_at).getMonth()] ?? '';

  const stats: { value: string; label: string; tone: Tone }[] = [
    { value: String(profile.texts_read), label: 'текстов', tone: 'sun' },
    { value: `${profile.comprehension_percent}%`, label: 'понимание', tone: 'mint' },
    { value: String(profile.streak_days), label: 'дней подряд', tone: 'peach' },
  ];

  return (
    <Screen topBar={<TopBar title="Мой профиль" right={{ kind: 'avatar', href: '/profile/settings', label: 'Настройки профиля' }} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xl, minHeight: 110 }}>
        <Avatar size={98} />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Txt variant="displayXL" accessibilityRole="header">
            {profile.display_name}
          </Txt>
          <Txt variant="bodyL">{profile.motto}</Txt>
          <Txt variant="caption" color={colors.textSecondary}>
            {`${profile.streak_days} дней в ритме  ·  с ${since}`}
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
            onPress={() => router.navigate(s.label === 'дней подряд' ? '/profile/achievements' : '/home/skills')}
            label={`${s.value} ${s.label}`}
          >
            <Txt variant="displayL">{s.value}</Txt>
            <Txt variant="caption">{s.label}</Txt>
          </Card>
        ))}
      </View>

      <Card style={{ gap: spacing.md }}>
        <Txt variant="displayM" accessibilityRole="header">
          Мои суперсилы
        </Txt>
        {skills.map((skill) => {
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

      <Card tone="sky" onPress={() => router.navigate('/practice/zhumbak')} label="Детали решают. Ищи две улики для каждого вывода. У тебя получится! В Жұмбақ" style={{ gap: spacing.xs }}>
        <Txt variant="displayM">Детали решают</Txt>
        <Txt variant="bodyL">{'Ищи две улики для каждого\nвывода. У тебя получится!'}</Txt>
        <Txt variant="labelM">В «Жұмбақ»  →</Txt>
      </Card>

      <Txt variant="caption" color={colors.textSecondary}>
        Твой темп важнее чужих рекордов.
      </Txt>
    </Screen>
  );
}
