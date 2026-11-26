import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { localSkills, localTasks } from '../../../src/data/l10n';
import { skillProgress } from '../../../src/data/mock';
import { colors, radius, spacing } from '../../../src/theme';
import { Card } from '../../../src/ui/Card';
import { ProgressBar } from '../../../src/ui/ProgressBar';
import { taskRoute } from '../../../src/ui/routes';
import { Screen } from '../../../src/ui/Screen';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';
import { useT } from '../../../src/ui/useT';

const BAR_MAX = 52;

/** «Смотреть рост →» (not in Figma): four skills, percent and weekly bars. */
export default function Skills() {
  const router = useRouter();
  const t = useT();
  const skills = localSkills(t.lang);
  const weakest = [...skillProgress].sort((a, b) => a.percent - b.percent)[0];
  const practice = localTasks(t.lang).find((x) => x.skill_id === weakest?.skill_id);
  const weakestTitle = skills.find((s) => s.id === weakest?.skill_id)?.title ?? '';

  return (
    <Screen topBar={<TopBar left="back" title={t('ui.skills.kicker')} />}>
      <View style={{ gap: spacing.xs }}>
        <Txt variant="displayL" accessibilityRole="header">
          {t('ui.skills.title')}
        </Txt>
        <Txt variant="bodyM">{t('ui.skills.subtitle')}</Txt>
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
                accessibilityLabel={t('ui.skills.weeksA11y', { list: p.weekly.join(', ') })}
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
                {gain > 0 ? t('ui.skills.gain', { g: gain }) : t('ui.skills.steady')}
              </Txt>
            </View>
            <ProgressBar percent={p.percent} height={10} fill={colors[skill.color]} track={colors.bgSurfaceWarm} label={`${skill.title}: ${p.percent}%`} />
          </Card>
        );
      })}

      {practice ? (
        <Card tone="sky" onPress={() => router.navigate(taskRoute[practice.kind])} label={t('ui.skills.tipA11y', { task: practice.title })} style={{ gap: spacing.xs }}>
          <Txt variant="kicker">{t('ui.skills.tipKicker')}</Txt>
          <Txt variant="displayM">{t('ui.skills.tipTitle', { skill: weakestTitle })}</Txt>
          <Txt variant="labelM">{practice.title}  →</Txt>
        </Card>
      ) : null}
    </Screen>
  );
}
