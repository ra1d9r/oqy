import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { skillProgress, skills, tasks } from '../../../src/data/mock';
import { colors, radius, spacing } from '../../../src/theme';
import { Card } from '../../../src/ui/Card';
import { ProgressBar } from '../../../src/ui/ProgressBar';
import { taskRoute } from '../../../src/ui/routes';
import { Screen } from '../../../src/ui/Screen';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

const BAR_MAX = 52;

/** «Смотреть рост →» (not in Figma): four skills, percent and weekly bars. */
export default function Skills() {
  const router = useRouter();
  const weakest = [...skillProgress].sort((a, b) => a.percent - b.percent)[0];
  const practice = tasks.find((t) => t.skill_id === weakest?.skill_id);

  return (
    <Screen topBar={<TopBar left="back" title="Рост навыков" />}>
      <View style={{ gap: spacing.xs }}>
        <Txt variant="displayL" accessibilityRole="header">
          Смотри, как ты растёшь
        </Txt>
        <Txt variant="bodyM">Последние 5 недель. Каждый столбик — неделя.</Txt>
      </View>

      {skills.map((skill) => {
        const p = skillProgress.find((x) => x.skill_id === skill.id);
        if (!p) return null;
        const gain = p.percent - (p.weekly[0] ?? p.percent);
        return (
          <Card key={skill.id} style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md }}>
              <View style={{ flex: 1, gap: spacing.xs }}>
                <Txt variant="displayM">{skill.title}</Txt>
                <Txt variant="caption" color={colors.textSecondary}>
                  {skill.description}
                </Txt>
              </View>
              <View
                style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: BAR_MAX }}
                accessible
                accessibilityLabel={`По неделям: ${p.weekly.join(', ')} процентов`}
              >
                {p.weekly.map((v, i) => (
                  <View
                    key={i}
                    style={{
                      width: 10,
                      height: Math.max(6, (v / 100) * BAR_MAX),
                      borderRadius: radius.sm / 2,
                      backgroundColor: i === p.weekly.length - 1 ? colors[skill.color] : colors.borderSoft,
                    }}
                  />
                ))}
              </View>
            </View>
            <View style={{ flexDirection: 'row' }}>
              <Txt variant="labelM" style={{ flex: 1 }}>
                {p.percent}%
              </Txt>
              <Txt variant="labelM" color={colors.success}>
                {gain > 0 ? `↗ +${gain} за 5 недель` : 'Держишь уровень'}
              </Txt>
            </View>
            <ProgressBar percent={p.percent} height={10} fill={colors[skill.color]} track={colors.bgSurfaceWarm} label={`${skill.title}: ${p.percent}%`} />
          </Card>
        );
      })}

      {practice ? (
        <Card tone="sky" onPress={() => router.navigate(taskRoute[practice.kind])} label={`Подтянуть навык: ${practice.title}`} style={{ gap: spacing.xs }}>
          <Txt variant="kicker">Листик советует</Txt>
          <Txt variant="displayM">Подтяни «{skills.find((s) => s.id === weakest?.skill_id)?.title}»</Txt>
          <Txt variant="labelM">{practice.title}  →</Txt>
        </Card>
      ) : null}
    </Screen>
  );
}
