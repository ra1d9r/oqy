import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { localDay, type DayAnswer, type SubjectKnowledge } from '@orleu/core';
import type { MessageKey } from '../src/i18n';
import { aiReviews } from '../src/logic/session';
import { dateOfDay, studentDay } from '../src/logic/stats';
import { formatDate } from '../src/ui/dates';
import { Review } from '../src/ui/Review';
import { useApp } from '../src/state/AppState';
import { Box, Gap, Header, Loading, Panel, Row, Screen, Txt, colors, space } from '../src/ui/kit';

/**
 * One day of the calendar (stage 7): the tasks done that day and how they
 * came out, activity by hour, and the rates and understanding at the end of
 * the day with the change from the day before. Replayed from the log.
 */
export default function Day() {
  const { d } = useLocalSearchParams<{ d?: string }>();
  const { ready, user, pack, log, reviews, t, lang } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const day = Number(d);
  const today = localDay(new Date());
  // Future days are not open; a broken link goes back to the profile.
  if (!Number.isInteger(day) || day > today) return <Redirect href="/profile" />;

  const { stats, knowledge, before, taskOf } = studentDay(log, reviews, pack, day);
  const whyReviews = new Map(aiReviews(log, reviews, Infinity, ['explanation']).map((r) => [r.forEntryId!, r]));
  const whyAsked = new Set(log.flatMap((e) => (e.answer.type === 'explanation' ? [e.answer.entryId] : [])));
  const locale = lang === 'kk' ? 'kk-KZ' : 'ru-RU';
  const title = formatDate(dateOfDay(day), lang, { day: true, month: true, weekday: true });
  const empty = stats.answers.length === 0;
  const maxHour = Math.max(1, ...stats.hours);
  const firstHour = empty ? 8 : Math.min(8, stats.hours.findIndex((n) => n > 0));
  const lastHour = empty ? 22 : Math.max(22, 23 - [...stats.hours].reverse().findIndex((n) => n > 0));
  const hours = stats.hours.slice(firstHour, lastHour + 1);

  const rates: { key: string; label: string; now: SubjectKnowledge; was: SubjectKnowledge; tint: 'sun' | 'white' | 'sky' }[] = [
    { key: 'overall', label: t('v2.profile.overall'), now: knowledge.overall, was: before.overall, tint: 'sun' },
    { key: 'reading', label: t('v2.subject.read'), now: knowledge.subjects.reading, was: before.subjects.reading, tint: 'white' },
    { key: 'math', label: t('v2.subject.math'), now: knowledge.subjects.math, was: before.subjects.math, tint: 'sky' },
  ];

  return (
    <Screen header={<Header title={t('v2.day.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />}>
      <Txt v="d2" header>
        {title.charAt(0).toUpperCase() + title.slice(1)}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{empty ? (day === today ? t('v2.day.emptyToday') : t('v2.day.empty')) : t('v2.day.summary', { count: stats.answers.length, right: stats.closedCorrect, closed: stats.closed })}</Txt>

      {!empty && (
        <>
          <Gap size={space.xl} />
          <Txt v="kicker">{t('v2.day.hours')}</Txt>
          <Gap size={space.sm} />
          <Panel style={{ paddingVertical: 14 }}>
            <View style={styles.chart} accessibilityLabel={t('v2.day.hours')}>
              {hours.map((n, i) => (
                <View key={firstHour + i} style={styles.barCol}>
                  <View style={[styles.bar, { height: `${(n / maxHour) * 100}%`, backgroundColor: n ? colors.sun : 'transparent' }]} />
                </View>
              ))}
            </View>
            <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
              <Txt v="caption">{`${firstHour}:00`}</Txt>
              <Txt v="caption">{`${lastHour}:00`}</Txt>
            </Row>
          </Panel>
        </>
      )}

      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.day.level')}</Txt>
      <Gap size={space.sm} />
      <Row gap={10} style={{ alignItems: 'stretch' }}>
        {rates.map((r) => {
          const delta = r.now.rate !== null && r.was.rate !== null ? Math.round(r.now.rate - r.was.rate) : null;
          return (
            <Box key={r.key} tint={r.tint} style={{ flex: 1, padding: 12 }}>
              <Txt v="caption" color={colors.ink2}>
                {r.label}
              </Txt>
              <Txt v="num" style={{ fontSize: 26, lineHeight: 30 }}>
                {r.now.rate === null ? '—' : Math.round(r.now.rate)}
              </Txt>
              <Txt v="caption" color={delta ? (delta > 0 ? colors.ok : colors.bad) : colors.ink2}>
                {r.now.rate === null ? t('v2.profile.littleData') : r.was.rate === null ? t('v2.day.first') : delta ? `${delta > 0 ? '+' : ''}${delta}` : t('v2.day.noChange')}
              </Txt>
              {r.now.understanding !== null && (
                <Txt v="caption" color={colors.ink2}>
                  {t('v2.day.understanding', { n: r.now.understanding })}
                </Txt>
              )}
            </Box>
          );
        })}
      </Row>
      <Txt v="caption" style={{ marginTop: space.sm }}>
        {t('v2.day.levelNote')}
      </Txt>

      {!empty && (
        <>
          <Gap size={space.xl} />
          <Txt v="kicker">{t('v2.day.tasks')}</Txt>
          <Gap size={space.sm} />
          <Panel>
            {stats.answers.map((a, i) => (
              <AnswerRow key={a.entry.id} answer={a} first={i === 0} task={taskOf(a.entry.taskId)} locale={locale} />
            ))}
          </Panel>
          {/* «Почему так?» of the day's answers: the AI review once it came, or that it is still waiting. */}
          {stats.answers.map((a) => {
            const review = whyReviews.get(a.entry.id);
            const asked = whyAsked.has(a.entry.id);
            if (!review && !asked) return null;
            const task = taskOf(a.entry.taskId);
            const title = task ? (task.format === 'investigation' ? task.title : task.question) : '';
            return (
              <View key={`why-${a.entry.id}`} style={{ marginTop: space.lg }}>
                {review ? <Review review={review} t={t} task={title} /> : <Txt v="caption">{t('v2.why.pending')}</Txt>}
              </View>
            );
          })}
        </>
      )}
    </Screen>
  );
}

function AnswerRow({ answer, first, task, locale }: { answer: DayAnswer; first: boolean; task: ReturnType<ReturnType<typeof studentDay>['taskOf']>; locale: string }) {
  const { t } = useApp();
  const time = new Date(answer.entry.answeredAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const text = task ? (task.format === 'investigation' ? task.title : task.question) : t('v2.day.unknownTask');
  const tone = { right: colors.ok, wrong: colors.bad, graded: colors.blue, pending: colors.ink3 }[answer.result];
  const result = answer.result === 'graded' ? t('v2.day.score', { score: answer.score ?? 0 }) : t(`v2.day.result.${answer.result}` as MessageKey);
  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <Txt v="caption" style={{ width: 44 }}>
        {time}
      </Txt>
      <View style={{ flex: 1 }}>
        <Txt v="small" color={colors.ink} numberOfLines={2}>
          {text}
        </Txt>
        {task && <Txt v="caption">{t(`format.${task.format}` as MessageKey)}</Txt>}
      </View>
      <Txt v="label" color={tone} style={{ fontSize: 13 }}>
        {result}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { height: 90, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end', borderBottomWidth: 2, borderColor: colors.line2 },
  bar: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4, minHeight: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderColor: colors.line },
});
