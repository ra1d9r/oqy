import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Achievement, AchievementId, PeriodStats, Streak } from '@orleu/core';
import type { MessageKey } from '../i18n';
import { useApp } from '../state/AppState';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { Body, Card, CardHeader, Gap, Kicker, ProgressBar } from './kit';
import { colors, space } from './theme';

/** Flame with the days in a row and what to do today. Opens the profile with the calendar. */
export function StreakBar({ streak }: { streak: Streak }) {
  const { t } = useApp();
  const lit = streak.todayDone;
  const hint = lit ? 'streak.done' : streak.current > 0 ? 'streak.keep' : 'streak.start';
  return (
    <Pressable
      onPress={() => router.push('/profile')}
      accessibilityRole="button"
      style={({ pressed }) => [styles.bar, { backgroundColor: lit ? colors.orangeSoft : colors.panel }, pressed && { opacity: 0.8 }]}
    >
      <Icon name="flame" size={26} color={lit ? colors.orange : colors.muted} />
      <View style={styles.grow}>
        <Text style={[styles.barTitle, { color: lit ? colors.orange : colors.text }]}>{t('streak.days', { n: streak.current })}</Text>
        <Text style={styles.barHint}>{t(hint)}</Text>
      </View>
      <Icon name="chevronRight" size={20} color={colors.muted} />
    </Pressable>
  );
}

/** Colour of a day by the number of answers. */
const shade = (answers: number) => (answers === 0 ? colors.track : answers < 5 ? colors.calendar : colors.teal);

/** Last 30 days as weeks from Monday; today has a border. */
export function CalendarCard({ streak, stats }: { streak: Streak; stats: PeriodStats }) {
  const { t, lang } = useApp();
  // Day 0 (1970-01-01) was a Thursday; Monday is 0 here.
  const offset = (stats.days[0]!.day + 3) % 7;
  const cells = [...Array.from({ length: offset }, () => null), ...stats.days];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => Array.from({ length: 7 }, (_, d) => cells[w * 7 + d] ?? null));
  const today = stats.days.at(-1)!.day;
  const average = stats.averageScore === null ? '—' : stats.averageScore.toLocaleString(lang);

  return (
    <Card>
      <CardHeader icon="flame" title={t('streak.title')} />
      <View style={styles.numbers}>
        <Stat label={t('streak.current')} value={String(streak.current)} />
        <Stat label={t('streak.best')} value={String(streak.best)} />
        <Stat label={t('streak.activeDays')} value={`${stats.activeDays}/${stats.days.length}`} />
      </View>
      <Gap size={space.md} />
      <View accessible accessibilityLabel={t('streak.calendar', { n: stats.activeDays, total: stats.days.length })}>
        <View style={styles.week}>
          {t('streak.weekdays')
            .split(',')
            .map((d) => (
              <Text key={d} style={styles.weekday}>
                {d}
              </Text>
            ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} style={styles.week}>
            {week.map((cell, d) => (
              <View key={d} style={[styles.day, cell && { backgroundColor: shade(cell.answers) }, cell?.day === today && styles.today]} />
            ))}
          </View>
        ))}
      </View>
      <Gap size={space.lg} />
      <Kicker>{t('streak.period')}</Kicker>
      <Gap size={space.sm} />
      <View style={styles.numbers}>
        <Stat label={t('streak.answers')} value={String(stats.answers)} />
        <Stat label={t('streak.correct')} value={`${stats.closedCorrect}/${stats.closedAnswers}`} />
        <Stat label={t('streak.average')} value={average} />
      </View>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.number}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

export const ACHIEVEMENT_ICONS: Record<AchievementId, IconName> = {
  firstZhumbak: 'search',
  streak3: 'flame',
  streak7: 'flame',
  streak30: 'flame',
  answers50: 'tasks',
  allFormats: 'panel',
  offlineHero: 'cloudOff',
  sleuth: 'sparkles',
};

export function AchievementsCard({ list }: { list: readonly Achievement[] }) {
  const { t } = useApp();
  const done = list.filter((a) => a.done).length;
  return (
    <Card>
      <CardHeader icon="medal" title={t('ach.title')} />
      <Body muted>{t('ach.progress', { done, total: list.length })}</Body>
      <Gap size={space.sm} />
      {[...list].sort((a, b) => +b.done - +a.done).map((a) => (
        <View key={a.id} style={styles.achievement}>
          <View style={[styles.medal, { backgroundColor: a.done ? colors.orangeSoft : colors.panel }]}>
            <Icon name={ACHIEVEMENT_ICONS[a.id]} size={24} color={a.done ? colors.orange : colors.faint} />
          </View>
          <View style={styles.grow}>
            <Text style={[styles.achTitle, !a.done && { color: colors.muted }]}>{t(`ach.${a.id}` as MessageKey)}</Text>
            <Text style={styles.label}>{t(`ach.${a.id}.how` as MessageKey)}</Text>
            {!a.done && a.target > 1 && (
              <View style={styles.achProgress}>
                <View style={styles.grow}>
                  <ProgressBar value={(100 * a.value) / a.target} tone="teal" />
                </View>
                <Text style={styles.label}>{`${a.value}/${a.target}`}</Text>
              </View>
            )}
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  bar: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 8, marginBottom: space.lg },
  barTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  barHint: { fontSize: 15, lineHeight: 21, color: colors.muted },
  numbers: { flexDirection: 'row', gap: space.sm },
  number: { flex: 1 },
  value: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: colors.navy, fontVariant: ['tabular-nums'] },
  label: { fontSize: 14, lineHeight: 19, color: colors.muted },
  week: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 13, lineHeight: 18, color: colors.muted },
  day: { flex: 1, height: 28, borderRadius: 5 },
  today: { borderWidth: 2, borderColor: colors.navy },
  achievement: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line },
  medal: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  achTitle: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.text },
  achProgress: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
});
