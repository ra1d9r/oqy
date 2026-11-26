import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { answersByDay, localDay } from '@orleu/core';
import { zhumbakPack } from '../../src/content/bundled';
import { remainingTasks, unsyncedCount } from '../../src/logic/session';
import { studentStats } from '../../src/logic/stats';
import { byStatus, zhumbakCases } from '../../src/logic/zhumbak';
import type { MessageKey } from '../../src/i18n';
import { useApp } from '../../src/state/AppState';
import { FigmaSvg } from '../../src/ui/FigmaSvg';
import { Icon } from '../../src/ui/Icon';
import { Box, Gap, ProgressBar, Row, Screen, Tile, Txt, TypeTag, colors, space } from '../../src/ui/kit';
import { fonts } from '../../src/ui/theme';

/** Tasks a day counts toward «На сегодня» until the daily plan (stage 4) replaces it. */
export const DAILY_GOAL = 4;
const WEEK = 7;

/** Home: the day at a glance. Every tile leads to its own place. */
export default function Home() {
  const { user, pack, log, synced, reviews, connection, syncing, t, lang } = useApp();
  const now = new Date();
  const today = localDay(now);
  const byDay = answersByDay(log, today);
  const { streak } = studentStats(log, reviews, pack, now);
  const doneToday = Math.min(DAILY_GOAL, byDay.get(today) ?? 0);
  const left = pack ? remainingTasks(pack, log, synced).length : 0;
  const unsent = unsyncedCount(log, synced);
  const cases = user ? [...zhumbakCases(zhumbakPack(user.studentId, lang).tasks, log, reviews)].sort(byStatus) : [];
  const nextCase = cases.find((c) => c.status === 'new') ?? cases[0];
  const weekDays = Array.from({ length: WEEK }, (_, i) => today - (WEEK - 1 - i));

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
      <Txt v="d1" header>
        {user?.name ? t('v2.home.hello', { name: user.name }) : t('v2.home.helloGuest')}
      </Txt>
      <Gap size={space.lg} />

      <Row gap={space.md} style={{ alignItems: 'stretch' }}>
        <Box tint="sun" style={{ flex: 1, padding: 14 }}>
          <Txt v="kicker">{t('v2.home.streak')}</Txt>
          <Row gap={6} style={{ marginTop: space.sm }}>
            <FigmaSvg name="flame" width={32} />
            <Txt v="num" style={{ fontSize: 40, lineHeight: 44 }}>
              {streak.current}
            </Txt>
          </Row>
          <Txt v="caption" color={colors.ink2}>
            {streak.todayDone ? t('v2.home.dayCounted') : t('v2.home.daysInRow')}
          </Txt>
          <Row gap={3} style={{ marginTop: space.sm }}>
            {weekDays.map((d) => {
              const on = (byDay.get(d) ?? 0) > 0;
              const isToday = d === today;
              return (
                <View key={d} style={[styles.dot, on && styles.dotOn, isToday && !on && styles.dotToday]}>
                  {on ? <Icon name="check" size={10} strokeWidth={3} color={colors.surface} /> : null}
                </View>
              );
            })}
          </Row>
        </Box>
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
            <ProgressBar value={(doneToday / DAILY_GOAL) * 100} color={colors.blue} track="rgba(29,27,58,0.12)" />
          </View>
          <Row gap={2} style={{ marginTop: space.sm }}>
            <Txt v="label" style={{ fontSize: 13 }}>
              {t('v2.home.toTasks')}
            </Txt>
            <Icon name="chev" size={14} strokeWidth={2.4} color={colors.ink} />
          </Row>
        </Tile>
      </Row>

      <Gap size={space.md} />
      <Tile tint="white" onPress={() => router.push(left > 0 ? '/session' : '/practice')} label={t('v2.home.continue')}>
        <Row style={{ justifyContent: 'space-between' }}>
          <TypeTag label={t('v2.subject.read')} icon="book" tint="sun" />
          <Icon name="chev" size={18} strokeWidth={2.2} color={colors.ink} />
        </Row>
        <Txt v="label" style={{ fontSize: 16, marginTop: space.md }}>
          {left > 0 ? t('v2.home.continue') : t('v2.home.allDone')}
        </Txt>
        <Txt v="small">{left > 0 ? t('v2.home.left', { count: left }) : t('v2.home.allDoneBody')}</Txt>
      </Tile>

      {nextCase && (
        <>
          <Gap size={space.md} />
          <Tile tint="white" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }} onPress={() => router.push(`/case?id=${nextCase.task.id}`)}>
            <View style={{ flex: 1 }}>
              <TypeTag label={t('v2.zh.investigation')} icon="lens" />
              <Txt v="label" style={{ marginTop: space.sm }} numberOfLines={2}>
                {t('v2.zh.caseNo', { n: nextCase.number })}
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
  offline: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.ink },
  dot: { width: 17, height: 17, borderRadius: 9, borderWidth: 2, borderColor: 'rgba(29,27,58,0.25)', alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dotToday: { borderStyle: 'dashed', borderColor: colors.ink },
});
