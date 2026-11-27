import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { answersByDay, flamePhase, localDay, resolveLook, streakRow, resolveAvatar, type ModuleName } from '@orleu/core';
import { routeView } from '../../src/logic/routes';
import { unsyncedCount } from '../../src/logic/session';
import { studentWeek, todayPlan } from '../../src/logic/plan';
import { lookProgress, studentStats } from '../../src/logic/stats';
import { tipIndex } from '../../src/logic/caseOfDay';
import type { MessageKey } from '../../src/i18n';
import { useApp } from '../../src/state/AppState';
import { Appear, useCountUp } from '../../src/ui/anim';
import { AnimatedFlame } from '../../src/ui/AnimatedFlame';
import { TilePattern } from '../../src/ui/TilePattern';
import { CaseOfDayCard, useCaseOfDay } from '../../src/ui/CaseOfDay';
import { GoalDialog } from '../../src/ui/GoalDialog';
import { Icon } from '../../src/ui/Icon';
import { WeekCard } from '../../src/ui/WeekCard';
import { ClassTasks } from '../../src/ui/ClassTasks';
import { Avatar, Box, Button, EmptyHint, Gap, IconButton, ProgressBar, Row, Screen, Tile, Txt, TypeTag, colors, space } from '../../src/ui/kit';
import { fonts, routeColors } from '../../src/ui/theme';

const WEEK = 7;
const TIPS = 10;

/**
 * Home, built around one main action: «Продолжить» the route step on top;
 * then the streak and the goal of the day side by side, the case of the day
 * and a tip of the day. The sync state is an icon in the header.
 */
export default function Home() {
  const { user, account, pack, log, synced, reviews, plan, connection, syncing, t, lang, dayCountedAt } = useApp();
  const [goalOpen, setGoalOpen] = useState(false);
  const now = new Date();
  const today = localDay(now);
  const byDay = answersByDay(log, today);
  const stats = studentStats(log, reviews, pack, now);
  const { streak } = stats;
  const look = resolveLook(user?.look, lookProgress(stats));
  // The plan of the day: the server's (AI) plan for today, or the device's own offline.
  const { done: doneToday, total: goal } = todayPlan(log, reviews, plan, lang, now, user?.dailyGoal);
  const unsent = unsyncedCount(log, synced);
  const week = studentWeek(log, reviews, lang, now);
  const { item: caseItem, isNew } = useCaseOfDay();
  // Left to right from the start of the streak; days ahead stay empty on the right.
  const weekDays = streakRow(streak, today, WEEK);
  const streakShown = useCountUp(streak.current);
  const syncText = syncing ? t('v2.home.syncing') : unsent ? t('v2.home.unsent', { count: unsent }) : t('v2.home.saved');

  return (
    <Screen padTop={space.md} overlay={<GoalDialog visible={goalOpen} onClose={() => setGoalOpen(false)} />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt v="d2" style={{ fontFamily: fonts.displayBlack }}>
          oqy<Txt v="d2" color={colors.blue} style={{ fontFamily: fonts.displayBlack }}>!</Txt>
        </Txt>
        <Row gap={space.sm}>
          {connection === 'offline' && (
            <View style={styles.offline}>
              <Icon name="wifiOff" size={14} strokeWidth={2} color={colors.surface} />
              <Txt v="caption" color={colors.surface} style={{ fontFamily: fonts.extra }}>
                {t('v2.home.offline')}
              </Txt>
            </View>
          )}
          {/* «Всё сохранено» as an icon: the label is read out, the screen stays clean. */}
          <View style={[styles.sync, unsent > 0 && { backgroundColor: colors.sunSoft }]} accessible accessibilityRole="image" accessibilityLabel={syncText} aria-label={syncText}>
            <Icon name={syncing ? 'refresh' : unsent ? 'cloud' : 'check'} size={16} strokeWidth={2.2} color={colors.ink} />
            {unsent > 0 && !syncing ? (
              <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.black, fontSize: 11 }}>
                {unsent}
              </Txt>
            ) : null}
          </View>
        </Row>
      </Row>
      <Gap size={space.lg} />
      {/* The avatar next to the greeting: who is learning, one tap to the profile. */}
      <Pressable onPress={() => router.navigate('/profile')} accessibilityRole="button" accessibilityLabel={t('v2.tab.profile')} style={({ pressed }) => pressed && { opacity: 0.7 }}>
        <Row gap={space.md}>
          <Avatar name={user?.name ?? null} color={user?.avatar?.color} pattern={user?.avatar?.pattern} picture={resolveAvatar(user?.avatar, lookProgress(stats))?.picture} image={user?.avatar?.image} size={48} />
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

      <Appear index={0}>
        <ContinueCard />
      </Appear>
      <Gap size={space.md} />
      <ClassTasks compact />
      {/* A guest keeps everything in this browser only: once there is something to lose, say so plainly. */}
      {!account && log.length >= 3 && (
        <>
          <Box tint="sun" style={{ gap: space.sm }}>
            <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <Icon name="info" size={20} color={colors.ink} />
              <Txt v="small" color={colors.ink} style={{ flex: 1 }}>
                {t('v2.home.guestRisk', { n: log.length })}
              </Txt>
            </Row>
            <Button small title={t('v2.settings.createAccount')} onPress={() => router.push('/account')} />
          </Box>
          <Gap size={space.md} />
        </>
      )}

      <Appear index={1}>
        <Row gap={space.md} style={{ alignItems: 'stretch' }}>
          {/* The streak: the card opens the streak screen; the pencil, a sibling on top of it, the daily goal. */}
          <View style={{ flex: 1 }}>
            <Tile tint="sun" style={{ flex: 1, padding: 14, backgroundColor: look.tile.color, overflow: 'hidden' }} onPress={() => router.push('/streak')} label={t('v2.streak.title')}>
              <TilePattern id={look.pattern.id} />
              <Txt v="kicker">{t('v2.home.streak')}</Txt>
              <Row gap={6} style={{ marginTop: space.sm }}>
                <AnimatedFlame color={look.color} shape={look.shape} phase={flamePhase(streak.current)} width={30} flash={dayCountedAt} />
                <Txt v="num" style={{ fontSize: 40, lineHeight: 44 }}>
                  {streakShown}
                </Txt>
              </Row>
              <Txt v="caption" color={colors.ink2}>
                {streak.current === 0 ? t('v2.home.streakStart') : streak.todayDone ? t('v2.home.dayCounted') : t('v2.home.daysInRow')}
              </Txt>
              {/* Seven days in one row on any phone: the dots shrink with the card, never wrap. */}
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
            <View style={styles.pencil}>
              <IconButton framed icon="pencil" label={t('v2.home.editGoal')} onPress={() => setGoalOpen(true)} />
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <GoalRing done={doneToday} total={goal} />
          </View>
        </Row>
      </Appear>

      {week && (now.getDay() === 1 || now.getDay() === 2) && (
        <Appear index={2} style={{ marginTop: space.md }}>
          {/* At the start of the week, last week in short; the whole of it is in the profile. */}
          <Pressable onPress={() => router.navigate('/profile')} accessibilityRole="button" accessibilityLabel={t('v2.week.title')}>
            <WeekCard week={week} t={t} lang={lang} short />
          </Pressable>
        </Appear>
      )}

      {caseItem && (
        <Appear index={3} style={{ marginTop: space.md }}>
          <CaseOfDayCard item={caseItem} isNew={isNew} />
        </Appear>
      )}

      <Appear index={4} style={{ marginTop: space.md }}>
        {/* Framed like the cards above, with the same tag as «Дело дня»; flat, because it is read, not pressed. */}
        <Tile tint="white" flat style={{ padding: 16, borderColor: colors.ink }}>
          <Row gap={6}>
            <TypeTag label={t('v2.home.tip')} icon="bolt" tint="sun" />
          </Row>
          <Txt v="body" color={colors.ink} style={{ marginTop: space.sm }}>
            {t(`v2.tip.${tipIndex(today, TIPS)}` as MessageKey)}
          </Txt>
        </Tile>
      </Appear>
    </Screen>
  );
}

/**
 * The one big action: the current step of a route. The route in progress
 * first (a started attempt), else reading, else maths; when both are passed,
 * the routes tab. The card is a panel; only its button is pressed.
 */
function ContinueCard() {
  const { t, lang, log } = useApp();
  const views = (['reading', 'math'] as const).map((module) => ({ module, view: routeView(module, lang, log) }));
  const pick = views.find((v) => (v.view.current?.answered ?? 0) > 0) ?? views.find((v) => v.view.current);
  if (!pick || !pick.view.current) {
    return <EmptyHint icon="route" text={t('v2.home.routesDone')} action={t('v2.home.toRoutes')} onAction={() => router.navigate('/routes')} />;
  }
  const { module, view } = pick;
  const cur = view.current!;
  const math = module === 'math';
  const c = routeColors[math ? 'math' : 'read'];
  return (
    <View style={[styles.continue, { backgroundColor: math ? colors.sky : colors.sunSoft }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt v="kicker" color={colors.ink}>
          {t('v2.home.continueTitle')} · {t(math ? 'v2.subject.math' : 'v2.subject.read')}
        </Txt>
        <Icon name={math ? 'sigma' : 'book'} size={20} color={colors.ink} />
      </Row>
      <Txt v="label" color={c.text} style={{ marginTop: space.sm, fontFamily: fonts.extra }}>
        {t('v2.home.continueWhere', { chapter: cur.chapterIndex + 1, step: cur.index + 1 })}
      </Txt>
      <Txt v="d2" style={{ marginTop: 2 }} numberOfLines={2}>
        {cur.step.title}
      </Txt>
      <View style={{ marginTop: space.md }}>
        <ProgressBar value={(view.done / view.states.length) * 100} color={math ? colors.blue : colors.sunInk} track="rgba(29,27,58,0.12)" />
        <Txt v="caption" color={colors.ink2} style={{ marginTop: 6 }}>
          {t('v2.home.stepOf', { n: cur.index + 1, total: view.states.length })}
        </Txt>
      </View>
      <View style={{ marginTop: space.md }}>
        <Button title={t('v2.home.continueTitle')} onPress={() => router.push({ pathname: '/session', params: { mode: 'step', route: module as ModuleName, step: cur.step.id } })} />
      </View>
    </View>
  );
}

/** «Цель дня 0/4»: a ring that fills with the plan of the day; opens Practice. */
function GoalRing({ done, total }: { done: number; total: number }) {
  const { t } = useApp();
  const shown = useCountUp(done);
  const size = 76;
  const r = 30;
  const len = 2 * Math.PI * r;
  const part = total ? Math.min(1, done / total) : 0;
  const arc = part > 0 ? `<circle cx="38" cy="38" r="${r}" fill="none" stroke="${colors.blue}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(len * part).toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 38 38)"/>` : '';
  const xml = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg"><circle cx="38" cy="38" r="${r}" fill="none" stroke="rgba(29,27,58,0.12)" stroke-width="9"/>${arc}</svg>`;
  return (
    <Tile tint="sky" style={{ flex: 1, padding: 14, alignItems: 'center' }} onPress={() => router.navigate('/practice')} label={t('v2.home.goalRingLabel', { n: done, total })}>
      <Txt v="kicker" center>
        {t('v2.home.goalRing')}
      </Txt>
      <View style={{ width: size, height: size, marginTop: space.sm, alignItems: 'center', justifyContent: 'center' }}>
        <SvgXml xml={xml} width={size} height={size} style={StyleSheet.absoluteFill} />
        <Txt v="num" style={{ fontSize: 22, lineHeight: 26 }}>
          {shown}
          <Txt v="label" color={colors.ink2}>
            /{total}
          </Txt>
        </Txt>
      </View>
      <Row gap={2} style={{ marginTop: space.sm }}>
        <Txt v="label" style={{ fontSize: 13 }}>
          {t('v2.home.toTasks')}
        </Txt>
        <Icon name="chev" size={14} strokeWidth={2.4} color={colors.ink} />
      </Row>
    </Tile>
  );
}

const styles = StyleSheet.create({
  offline: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.ink },
  sync: { minWidth: 32, height: 32, paddingHorizontal: 8, borderRadius: 16, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.surface, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  continue: { borderWidth: 2, borderColor: colors.ink, borderRadius: 22, padding: 18 },
  pencil: { position: 'absolute', right: 8, top: 8 },
  dot: { flex: 1, maxWidth: 17, aspectRatio: 1, borderRadius: 9, borderWidth: 2, borderColor: 'rgba(29,27,58,0.25)', alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dotFrozen: { backgroundColor: colors.sky, borderColor: colors.blue },
  dotToday: { borderStyle: 'dashed', borderColor: colors.ink },
  dotAhead: { borderColor: 'rgba(29,27,58,0.15)' },
});
