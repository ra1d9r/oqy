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

/** Achievements and streak (not in Figma). */
export default function Achievements() {
  const { profile } = useStore();
  const list = useLoad(api.achievements, []);

  return (
    <Screen topBar={<TopBar left="back" title="Достижения и серия" />}>
      <Card tone="peach" style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Fire width={64} />
          <View style={{ flex: 1 }}>
            <Txt variant="kicker">Дней подряд</Txt>
            <Txt variant="displayNumber">{profile.streak_days}</Txt>
          </View>
        </View>
        <View style={{ gap: spacing.sm }}>
          <Txt variant="labelM">Последние 2 недели</Txt>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
            accessible
            accessibilityLabel={`Активных дней за 2 недели: ${activityDays.filter(Boolean).length} из ${activityDays.length}`}
          >
            {activityDays.map((on, i) => (
              <View
                key={i}
                style={{ width: 30, height: 30, borderRadius: radius.sm, borderWidth: stroke, borderColor: colors.borderStrong, backgroundColor: on ? colors.brandPrimary : colors.bgSurface }}
              />
            ))}
          </View>
          <Txt variant="caption">Пропустить день не страшно. Главное — вернуться.</Txt>
        </View>
      </Card>

      <Txt variant="displayM" accessibilityRole="header">
        Мои награды
      </Txt>
      {list.status === 'loading' ? <StateView kind="loading" /> : null}
      {list.status === 'error' ? <StateView kind="error" action={{ title: 'Повторить', onPress: list.retry }} /> : null}
      {list.status === 'ready' && list.data.length === 0 ? <StateView kind="empty" title="Наград пока нет" text="Первая появится после первого текста." /> : null}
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
                <View accessible accessibilityLabel={`${a.title}. ${a.description}. ${earned ? 'Получено' : `${a.progress} из ${a.goal}`}`} style={{ gap: spacing.xs, flex: 1 }}>
                  <Txt variant="displayM" style={{ opacity: earned ? 1 : 0.85 }}>
                    {earned ? '★' : '☆'}
                  </Txt>
                  <Txt variant="labelL">{a.title}</Txt>
                  <Txt variant="caption">{a.description}</Txt>
                  <View style={{ marginTop: 'auto', gap: 4 }}>
                    {earned ? (
                      <Txt variant="labelM" color={colors.success}>
                        Получено
                      </Txt>
                    ) : (
                      <>
                        <Txt variant="caption">
                          {a.progress} из {a.goal}
                        </Txt>
                        <ProgressBar percent={(a.progress / a.goal) * 100} height={8} fill={colors.accentSun} track={colors.bgSurfaceWarm} label={`${a.progress} из ${a.goal}`} />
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
