import { View } from 'react-native';
import { api, useLoad } from '../../../src/data/api';
import { activityDays } from '../../../src/data/mock';
import { useStore } from '../../../src/data/store';
import { colors, radius, spacing, stroke } from '../../../src/theme';
import { Card } from '../../../src/ui/Card';
import { Fire } from '../../../src/ui/illustrations';
import { ProgressBar } from '../../../src/ui/ProgressBar';
import { Screen } from '../../../src/ui/Screen';
import { StateView } from '../../../src/ui/StateView';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';
import { useT } from '../../../src/ui/useT';

/** Achievements and streak (not in Figma). */
export default function Achievements() {
  const { profile } = useStore();
  const t = useT();
  const list = useLoad(() => api.achievements(t.lang), [t.lang]);

  return (
    <Screen topBar={<TopBar left="back" title={t('ui.ach.kicker')} />}>
      <Card tone="peach" style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Fire width={64} />
          <View style={{ flex: 1 }}>
            <Txt variant="kicker">{t('ui.home.streak')}</Txt>
            <Txt variant="displayNumber">{profile.streak_days}</Txt>
          </View>
        </View>
        <View style={{ gap: spacing.sm }}>
          <Txt variant="labelM">{t('ui.ach.twoWeeks')}</Txt>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
            accessible
            accessibilityLabel={t('ui.ach.twoWeeksA11y', { a: activityDays.filter(Boolean).length, t: activityDays.length })}
          >
            {activityDays.map((on, i) => (
              <View
                key={i}
                style={{ width: 30, height: 30, borderRadius: radius.sm, borderWidth: stroke, borderColor: colors.borderStrong, backgroundColor: on ? colors.brandPrimary : colors.bgSurface }}
              />
            ))}
          </View>
          <Txt variant="caption">{t('ui.ach.skipOk')}</Txt>
        </View>
      </Card>

      <Txt variant="displayM" accessibilityRole="header">
        {t('ui.ach.rewards')}
      </Txt>
      {list.status === 'loading' ? <StateView kind="loading" /> : null}
      {list.status === 'error' ? <StateView kind="error" action={{ title: t('ui.common.retry'), onPress: list.retry }} /> : null}
      {list.status === 'ready' && list.data.length === 0 ? <StateView kind="empty" title={t('ui.ach.emptyTitle')} text={t('ui.ach.emptyText')} /> : null}
      {list.status === 'ready' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {list.data.map((a) => {
            const earned = a.earned_at !== null;
            return (
              <Card
                key={a.id}
                tone={earned ? a.tone : 'white'}
                padding={spacing.md}
                style={{ flexBasis: '45%', flexGrow: 1, gap: spacing.xs, minHeight: 132 }}
              >
                <View accessible accessibilityLabel={`${a.title}. ${a.description}. ${earned ? t('ui.ach.earned') : t('ui.ach.progress', { p: a.progress, g: a.goal })}`} style={{ gap: spacing.xs, flex: 1 }}>
                  <Txt variant="displayM" style={{ opacity: earned ? 1 : 0.85 }}>
                    {earned ? '★' : '☆'}
                  </Txt>
                  <Txt variant="labelL">{a.title}</Txt>
                  <Txt variant="caption">{a.description}</Txt>
                  <View style={{ marginTop: 'auto', gap: 4 }}>
                    {earned ? (
                      <Txt variant="labelM" color={colors.success}>
                        {t('ui.ach.earned')}
                      </Txt>
                    ) : (
                      <>
                        <Txt variant="caption">
                          {t('ui.ach.progress', { p: a.progress, g: a.goal })}
                        </Txt>
                        <ProgressBar percent={(a.progress / a.goal) * 100} height={8} fill={colors.accentSun} track={colors.bgSurfaceWarm} label={t('ui.ach.progress', { p: a.progress, g: a.goal })} />
                      </>
                    )}
                  </View>
                </View>
              </Card>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}
