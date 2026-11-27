import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { answersByDay, flamePhase, localDay, resolveLook, streakRow, resolveAvatar } from '@orleu/core';
import { zhumbaktar } from '../../src/logic/library';
import { routeView } from '../../src/logic/routes';
import { unsyncedCount } from '../../src/logic/session';
import { studentWeek, todayPlan } from '../../src/logic/plan';
import { lookProgress, studentStats } from '../../src/logic/stats';
import type { MessageKey } from '../../src/i18n';
import { useApp } from '../../src/state/AppState';
import { FigmaSvg } from '../../src/ui/FigmaSvg';
import { AnimatedFlame } from '../../src/ui/AnimatedFlame';
import { Icon } from '../../src/ui/Icon';
import { WeekCard } from '../../src/ui/WeekCard';
import { Avatar, Box, Button, Gap, ProgressBar, Row, Screen, Tile, Txt, TypeTag, colors, space } from '../../src/ui/kit';
import { fonts } from '../../src/ui/theme';

const WEEK = 7;

/** Home: the day at a glance. Every tile leads to its own place. */
export default function Home() {
  const { user, account, pack, log, synced, reviews, plan, connection, syncing, t, lang, dayCountedAt } = useApp();
  const now = new Date();
  const today = localDay(now);
  const byDay = answersByDay(log, today);
  const stats = studentStats(log, reviews, pack, now);
  const { streak } = stats;
  const look = resolveLook(user?.look, lookProgress(stats));
  // The plan of the day: the server's (AI) plan for today, or the device's own offline.
  const { done: doneToday, total: DAILY_GOAL } = todayPlan(log, reviews, plan, lang, now, user?.dailyGoal);
  const unsent = unsyncedCount(log, synced);
  const week = studentWeek(log, reviews, lang, now);
  const routes = (['reading', 'math'] as const).map((module) => ({ module, view: routeView(module, lang, log) }));
  const cases = user ? zhumbaktar(user.studentId, lang, 'reading', log, reviews).filter((i) => i.type === 'case') : [];
  const nextCase = cases.find((c) => c.status === 'new' || c.status === 'pending');
  // Left to right from the start of the streak; days ahead stay empty on the right.
  const weekDays = streakRow(streak, today, WEEK);

  return (
    <Screen padTop={space.md}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt v="d2" style={{ fontFamily: fonts.displayBlack }}>
          oqy<Txt v="d2" color={colors.blue} style={{ fontFamily: fonts.displayBlack }}>!</Txt>
        </Txt>
        {connection === 'offline' && (
          <View style={styles.offline}>
            <Icon name="wifiOff" size={14} strokeWidth={2} color={colors.surface} />
            <Txt v="caption" color={colors.surface} style={{ fontFamily: fonts.extra }}>
              {t('v2.home.offline')}
            </Txt>
          </View>
        )}
      </Row>
      <Gap size={space.lg} />
      {/* The avatar next to the greeting: who is learning, one tap to the profile. */}
      <Pressable onPress={() => router.navigate('/profile')} accessibilityRole="button" accessibilityLabel={t('v2.tab.profile')}>
        <Row gap={space.md}>
          <Avatar name={user?.name ?? null} color={user?.avatar?.color} pattern={user?.avatar?.pattern} picture={resolveAvatar(user?.avatar, lookProgress(studentStats(log, reviews, pack)))?.picture} image={user?.avatar?.image} size={52} />
          <Txt v="d1" header style={{ flex: 1 }} numberOfLines={2}>
            {user?.name ? t('v2.home.hello', { name: user.name }) : t('v2.home.helloGuest')}
          </Txt>
        </Row>
      </Pressable>
      {account?.expired && (
        <>
          <Gap size={space.md} />
          <Box tint="sun" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Txt v="small" color={colors.ink} style={{ flex: 1 }}>
              {t('v2.home.relogin')}
            </Txt>
            <Button small title={t('v2.settings.relogin')} onPress={() => router.push('/account?mode=login')} />
          </Box>
        </>
      )}
      <Gap size={space.lg} />

      {/* At the start of the week, last week in short; the whole of it is in the profile. */}
      {week && (now.getDay() === 1 || now.getDay() === 2) && (
        <>
          <Pressable onPress={() => router.navigate('/profile')} accessibilityRole="button" accessibilityLabel={t('v2.week.title')}>
            <WeekCard week={week} t={t} lang={lang} short />
          </Pressable>
          <Gap size={space.md} />
        </>
      )}
      <Row gap={space.md} style={{ alignItems: 'stretch' }}>
        {/* The streak tile is always the classic yellow; it opens the streak screen with the record and the flame. */}
        <Tile tint="sun" style={{ flex: 1, padding: 14 }} onPress={() => router.push('/streak')} label={t('v2.streak.title')}>
          {/* The flame is set up on the streak screen this tile opens. */}
          <View style={styles.flameEdit} accessibilityElementsHidden importantForAccessibility="no">
            <Icon name="pencil" size={11} strokeWidth={2.4} color={colors.ink} />
          </View>
          <Txt v="kicker">{t('v2.home.streak')}</Txt>
          <Row gap={6} style={{ marginTop: space.sm }}>
            <AnimatedFlame color={look.color} shape={look.shape} phase={flamePhase(streak.current)} width={30} flash={dayCountedAt} />
            <Txt v="num" style={{ fontSize: 40, lineHeight: 44 }}>
              {streak.current}
            </Txt>
          </Row>
          <Txt v="caption" color={colors.ink2}>
            {streak.todayDone ? t('v2.home.dayCounted') : t('v2.home.daysInRow')}
          </Txt>
          <Row gap={3} style={{ marginTop: space.sm }}>
            {weekDays.map((d) => {
              const on = d <= today && (byDay.get(d) ?? 0) > 0;
              const isToday = d === today;
              const frozen = !on && streak.frozenDays.includes(d);
              return (
                <View key={d} style={[styles.dot, on && styles.dotOn, frozen && styles.dotFrozen, isToday && !on && !frozen && styles.dotToday, d > today && styles.dotAhead]}>
                  {on ? <Icon name="check" size={10} strokeWidth={3} color={colors.surface} /> : frozen ? <Txt v="caption" color={colors.ink} style={{ fontSize: 9, lineHeight: 11 }}>❄</Txt> : null}
                </View>
              );
            })}
          </Row>
        </Tile>
        <Tile tint="sky" style={{ flex: 1, padding: 14 }} onPress={() => router.navigate('/practice')} label={t('v2.home.today')}>
          <Txt v="kicker">{t('v2.home.today')}</Txt>
          <Txt v="num" style={{ fontSize: 40, lineHeight: 44, marginTop: space.sm }}>
            {doneToday}
            <Txt v="label" color={colors.ink2}>
              /{DAILY_GOAL}
            </Txt>
          </Txt>
          <Txt v="caption" color={colors.ink2}>
            {t('v2.home.todayDone')}
          </Txt>
          <View style={{ marginTop: space.md }}>
            <ProgressBar value={DAILY_GOAL ? (doneToday / DAILY_GOAL) * 100 : 0} color={colors.blue} track="rgba(29,27,58,0.12)" />
          </View>
          <Row gap={2} style={{ marginTop: space.sm }}>
            <Txt v="label" style={{ fontSize: 13 }}>
              {t('v2.home.toTasks')}
            </Txt>
            <Icon name="chev" size={14} strokeWidth={2.4} color={colors.ink} />
          </Row>
        </Tile>
      </Row>

      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.tab.paths')}</Txt>
      <Gap size={space.sm} />
      <Row gap={space.md} style={{ alignItems: 'stretch' }}>
        {routes.map(({ module, view }) => {
          const cur = view.current;
          const math = module === 'math';
          return (
            <Tile
              key={module}
              tint={math ? 'sky' : 'sun'}
              style={{ flex: 1, padding: 14 }}
              onPress={() => (cur ? router.push({ pathname: '/session', params: { mode: 'step', route: module, step: cur.step.id } }) : router.navigate('/paths'))}
              label={t(math ? 'v2.subject.math' : 'v2.subject.read')}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt v="label" style={{ fontSize: 14 }}>
                  {t(math ? 'v2.subject.math' : 'v2.subject.read')}
                </Txt>
                <Icon name={math ? 'sigma' : 'book'} size={18} color={colors.ink} />
              </Row>
              <Txt v="caption" color={colors.ink2} style={{ marginTop: space.md }}>
                {cur ? t('v2.home.stepOf', { n: cur.index + 1, total: view.states.length }) : t('v2.session.routeDone')}
              </Txt>
              <Txt v="label" style={{ fontSize: 14.5, lineHeight: 18, minHeight: 36 }} numberOfLines={2}>
                {cur?.step.title ?? ''}
              </Txt>
              <View style={{ marginTop: space.sm }}>
                <ProgressBar value={(view.done / view.states.length) * 100} color={math ? colors.blue : colors.sunInk} track="rgba(29,27,58,0.12)" />
              </View>
            </Tile>
          );
        })}
      </Row>

      {nextCase && (
        <>
          <Gap size={space.md} />
          <Tile tint="white" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }} onPress={() => router.push(nextCase.href)}>
            <View style={{ flex: 1 }}>
              <TypeTag label={t('v2.zh.investigation')} icon="lens" />
              <Txt v="label" style={{ marginTop: space.sm }} numberOfLines={2}>
                {nextCase.task.format === 'investigation' ? nextCase.task.title : t('v2.zh.caseOf', { text: nextCase.task.question.split('?')[0] ?? '' })}
              </Txt>
              <Txt v="small">{t(`v2.zh.status.${nextCase.status}` as MessageKey)}</Txt>
            </View>
            <FigmaSvg name="lensQ" width={54} />
          </Tile>
        </>
      )}

      <Gap size={space.lg} />
      <Row gap={6} style={{ justifyContent: 'center' }}>
        <Icon name={unsent ? 'cloud' : 'check'} size={16} color={colors.ink3} />
        <Txt v="caption">{syncing ? t('v2.home.syncing') : unsent ? t('v2.home.unsent', { count: unsent }) : t('v2.home.saved')}</Txt>
      </Row>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flameEdit: { position: 'absolute', right: 10, top: 10, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.ink },
  dot: { width: 17, height: 17, borderRadius: 9, borderWidth: 2, borderColor: 'rgba(29,27,58,0.25)', alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dotFrozen: { backgroundColor: colors.sky, borderColor: colors.blue },
  dotToday: { borderStyle: 'dashed', borderColor: colors.ink },
  dotAhead: { borderColor: 'rgba(29,27,58,0.15)' },
});
