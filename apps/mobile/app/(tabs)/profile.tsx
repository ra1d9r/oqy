import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { answersByDay, localDay, resolveAvatar } from '@orleu/core';
import { SKILLS } from '../../src/content/bundled';
import { skillTitle, type MessageKey } from '../../src/i18n';
import { hasLittleEvidence, lookProgress, studentBkt, studentKnowledge, studentReview, studentStats } from '../../src/logic/stats';
import { studentWeek } from '../../src/logic/plan';
import { useApp } from '../../src/state/AppState';
import { Appear } from '../../src/ui/anim';
import { WeekCard } from '../../src/ui/WeekCard';
import { Icon } from '../../src/ui/Icon';
import { formatDate } from '../../src/ui/dates';
import { Avatar, Box, Button, EmptyHint, Gap, IconButton, Panel, ProgressBar, Row, Screen, Tile, Txt, colors, space } from '../../src/ui/kit';
import { pressShadow } from '../../src/ui/theme';

const SHAPES = ['sq', 'ci', 'di', 'sq', 'ci', 'di', 'sq', 'ci'] as const;
const EMBLEM_BG = [colors.sun, colors.sunSoft, colors.sky, colors.sky, colors.sunSoft, colors.sunSoft, colors.sky, colors.sky];

/** Who I am and how I grow. The only way into the settings. */
export default function Profile() {
  const { user, account, pack, log, reviews, t, lang } = useApp();
  const now = new Date();
  const today = localDay(now);
  const { streak, period, achievements } = studentStats(log, reviews, pack, now);
  const knowledge = studentKnowledge(log, reviews, pack, now);
  const week = studentWeek(log, reviews, lang, now);
  const bkt = studentBkt(log, reviews, pack, now);
  const spaced = studentReview(log, reviews, pack, now);
  const rates = [
    { key: 'overall', label: t('v2.profile.overall'), tint: 'sun' as const, k: knowledge.overall },
    { key: 'reading', label: t('v2.subject.read'), tint: 'white' as const, k: knowledge.subjects.reading },
    { key: 'math', label: t('v2.subject.math'), tint: 'sky' as const, k: knowledge.subjects.math },
  ];
  const byDay = answersByDay(log, today);
  // The calendar goes back to the month the student started in, and not past this one.
  const [shift, setShift] = useState(0);
  const started = new Date(Math.min(Date.parse(user?.createdAt ?? now.toISOString()), ...log.map((e) => Date.parse(e.answeredAt))));
  const oldest = (started.getFullYear() - now.getFullYear()) * 12 + started.getMonth() - now.getMonth();
  const first = new Date(now.getFullYear(), now.getMonth() + shift, 1);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const monthStart = localDay(first);

  return (
    <Screen padTop={space.md}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt v="d1" header>
          {t('v2.tab.profile')}
        </Txt>
        <IconButton icon="sliders" label={t('v2.settings.title')} framed onPress={() => router.push('/settings')} />
      </Row>
      <Gap size={space.lg} />
      <Appear index={0}>
        <Row gap={space.lg}>
          <Pressable onPress={() => router.push('/avatar')} accessibilityRole="button" accessibilityLabel={t('v2.avatar.title')}>
            <Avatar name={user?.name ?? null} color={user?.avatar?.color} pattern={user?.avatar?.pattern} picture={resolveAvatar(user?.avatar, lookProgress(studentStats(log, reviews, pack)))?.picture} image={user?.avatar?.image} size={84} />
            <View style={styles.pencil}>
              <Icon name="pencil" size={13} strokeWidth={2.2} color={colors.ink} />
            </View>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Txt v="d2">{user?.name ?? t('v2.profile.guest')}</Txt>
            <Txt v="small" style={{ marginTop: 4 }}>
              {t('v2.profile.gradeLang', { grade: user?.grade ?? 8, lang: t(`lang.${lang}`) })}
            </Txt>
          </View>
        </Row>
      </Appear>
      {!account && (
        <>
          <Gap size={space.lg} />
          <Box tint="sun" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Txt v="small" color={colors.ink} style={{ flex: 1 }}>
              {t('v2.profile.guestNote')}
            </Txt>
            <Button small title={t('v2.settings.createAccount')} onPress={() => router.push('/account')} />
          </Box>
        </>
      )}

      <Gap size={space.lg} />
      <Appear index={1}>
        <Row gap={10} style={{ alignItems: 'stretch' }}>
          <Box tint="sun" style={styles.stat}>
            <Txt v="num">{streak.current}</Txt>
            <Txt v="caption" color={colors.ink2}>
              {t('v2.home.daysInRow')}
            </Txt>
          </Box>
          <Box tint="sky" style={styles.stat}>
            <Txt v="num">{log.length}</Txt>
            <Txt v="caption" color={colors.ink2}>
              {t('v2.profile.answers')}
            </Txt>
          </Box>
          <Box tint="white" style={styles.stat}>
            <Txt v="num">{period.graded}</Txt>
            <Txt v="caption" color={colors.ink2}>
              {t('v2.profile.graded')}
            </Txt>
          </Box>
        </Row>
      </Appear>

      <Gap size={space.lg} />
      <Tile tint="white" style={{ paddingVertical: 12 }} label={t('v2.report.title')} onPress={() => router.push('/report')}>
        <Row gap={space.md}>
          <View style={styles.reportIcon}>
            <Icon name="doc" size={20} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="label">{t('v2.report.title')}</Txt>
            <Txt v="caption" color={colors.ink2}>
              {t('v2.report.openNote')}
            </Txt>
          </View>
          <Icon name="chev" size={20} color={colors.ink} />
        </Row>
      </Tile>

      <Gap size={space.md} />
      <Tile tint="white" style={{ paddingVertical: 12 }} label={t('v2.class.title')} onPress={() => router.push('/class')}>
        <Row gap={space.md}>
          <View style={[styles.reportIcon, { backgroundColor: colors.sky }]}>
            <Icon name="user" size={20} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="label">{t('v2.class.title')}</Txt>
            <Txt v="caption" color={colors.ink2}>
              {t('v2.class.tileNote')}
            </Txt>
          </View>
          <Icon name="chev" size={20} color={colors.ink} />
        </Row>
      </Tile>

      {week && (
        <>
          <Gap size={space.lg} />
          <WeekCard week={week} t={t} lang={lang} />
        </>
      )}

      <Gap size={space.xxl} />
      <Appear index={2}>
        <Txt v="d3" header>
          {t('v2.profile.literacy')}
        </Txt>
        <Gap size={space.md} />
        {knowledge.overall.rate === null ? (
          // A new student: one clear next step instead of three «мало данных».
          <EmptyHint
            icon="bolt"
            text={t(user?.diagnostic === 'pending' ? 'v2.empty.literacyCheck' : 'v2.empty.literacyTasks')}
            action={t(user?.diagnostic === 'pending' ? 'v2.empty.checkStart' : 'v2.empty.toTasks')}
            onAction={() => router.push(user?.diagnostic === 'pending' ? '/diagnostic' : '/practice')}
          />
        ) : (
        <>
        <Row gap={10} style={{ alignItems: 'stretch' }}>
          {rates.map(({ key, label, tint, k }) => (
            <Box key={key} tint={tint} style={styles.stat}>
              <Txt v="caption" color={colors.ink2}>
                {label}
              </Txt>
              <Txt v="num" numberOfLines={1}>
                {k.rate === null ? '—' : Math.round(k.rate)}
                {k.rate !== null && <Txt v="label">%</Txt>}
              </Txt>
              <Txt v="caption" color={colors.ink2}>
                {k.understanding === null ? t('v2.profile.littleData') : t('v2.profile.understanding', { score: k.understanding })}
              </Txt>
            </Box>
          ))}
        </Row>
        <Txt v="caption" style={{ marginTop: space.sm }}>
          {t('v2.profile.knowledgeNote')}
        </Txt>
        </>
        )}
      </Appear>

      <Gap size={space.xxl} />
      <Appear index={3}>
        <Txt v="d3" header>
          {t('v2.profile.skills')}
        </Txt>
        <Gap size={space.md} />
        {knowledge.topics.every((x) => hasLittleEvidence(x)) && <EmptyHint icon="book" text={t('v2.empty.skills')} />}
        {!knowledge.topics.every((x) => hasLittleEvidence(x)) && (['reading', 'math'] as const).map((module) => {
          const math = module === 'math';
          return (
            <Panel key={module} style={{ paddingVertical: 14, marginBottom: space.md }}>
              <Row gap={6}>
                <Icon name={math ? 'sigma' : 'book'} size={18} color={math ? colors.blue : colors.sunInk} />
                <Txt v="label">{t(math ? 'v2.subject.math' : 'v2.subject.read')}</Txt>
              </Row>
              {SKILLS.filter((k) => k.module === module).map((k) => {
                const topic = knowledge.topics.find((x) => x.skillId === k.id);
                const little = hasLittleEvidence(topic);
                const pct = Math.round(topic?.rate ?? 0);
                const review = spaced.topics.find((x) => x.skillId === k.id);
                const due = review?.dueDay ?? null;
                // FSRS topics also say how likely the student is to recall them today.
                const recallPct = review?.scheduler === 'fsrs' && review.retrievability !== null ? Math.round(100 * review.retrievability) : null;
                // BKT: known for sure, guessing taken into account.
                const mastered = bkt.find((x) => x.skillId === k.id)?.mastered ?? false;
                return (
                  <View key={k.id} style={{ marginTop: space.md }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Txt v="small" color={colors.ink} style={{ fontFamily: 'Nunito_700Bold' }}>
                        {skillTitle(lang, k.id, k.title)}
                      </Txt>
                      <Txt v="caption">{little ? t('v2.profile.littleData') : mastered ? `${pct}% · ✓ ${t('v2.profile.mastered')}` : `${pct}%`}</Txt>
                    </Row>
                    <View style={{ marginTop: 6 }}>
                      <ProgressBar value={little ? 0 : pct} color={math ? colors.blue : colors.sunInk} />
                    </View>
                    {due !== null && (
                      <Txt v="caption" color={due <= today ? colors.ink : colors.ink3} style={{ marginTop: 4, fontSize: 11 }}>
                        {due <= today ? t('v2.profile.reviewToday') : t('v2.profile.reviewIn', { n: due - today })}
                        {recallPct !== null ? ` · ${t('v2.profile.recallChance', { pct: recallPct })}` : ''}
                      </Txt>
                    )}
                  </View>
                );
              })}
            </Panel>
          );
        })}
      </Appear>

      <Gap size={space.xxl} />
      <Appear index={4}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt v="d3" header>
            {capitalize(formatDate(first, lang, shift === 0 ? { month: true } : { month: true, year: true }))}
          </Txt>
          <Row gap={space.sm}>
            <IconButton icon="back" label={t('v2.day.prevMonth')} framed onPress={shift > oldest ? () => setShift(shift - 1) : undefined} />
            <View style={{ transform: [{ scaleX: -1 }] }}>
              <IconButton icon="back" label={t('v2.day.nextMonth')} framed onPress={shift < 0 ? () => setShift(shift + 1) : undefined} />
            </View>
          </Row>
        </Row>
        <Gap size={space.md} />
        <Panel style={{ paddingVertical: 14 }}>
          <View style={styles.month}>
            {Array.from({ length: lead }, (_, i) => (
              <View key={`e${i}`} style={styles.dayCell} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = monthStart + i;
              const n = byDay.get(day) ?? 0;
              // A day a streak freeze covered is blue.
              const bg = n === 0 ? (streak.frozenDays.includes(day) ? colors.sky : colors.line) : n < 3 ? '#ffe7a6' : n < 6 ? colors.sun : '#e0a300';
              const future = day > today;
              return (
                <View key={day} style={styles.dayCell}>
                  <Pressable
                    disabled={future}
                    onPress={() => router.push({ pathname: '/day', params: { d: String(day) } })}
                    accessibilityRole={future ? undefined : 'button'}
                    accessibilityLabel={t('v2.day.open', { n: i + 1 })}
                    style={({ pressed }) => [styles.day, { backgroundColor: future ? 'transparent' : bg }, day === today && styles.today, pressed && { opacity: 0.6 }]}
                  >
                    <Txt v="caption" color={n >= 6 ? colors.surface : future ? colors.ink3 : colors.ink2} style={{ fontSize: 11 }}>
                      {i + 1}
                    </Txt>
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Txt v="caption" style={{ marginTop: space.md }}>
            {t(log.length === 0 ? 'v2.empty.calendar' : 'v2.profile.calendarNote')}
          </Txt>
        </Panel>
      </Appear>

      <Gap size={space.xxl} />
      <Appear index={5}>
        <Txt v="d3" header>
          {t('v2.profile.achievements', { done: achievements.filter((a) => a.done).length, total: achievements.length })}
        </Txt>
        <Gap size={space.md} />
        {achievements.every((a) => !a.done) && (
          <>
            <EmptyHint icon="highlight" text={t('v2.empty.achievements')} action={t('v2.empty.toZhumbak')} onAction={() => router.push({ pathname: '/zhumbak', params: { subject: 'reading' } })} />
            <Gap size={space.md} />
          </>
        )}
        <View style={styles.achGrid}>
          {achievements.map((a, i) => {
            const shape = SHAPES[i];
            return (
              <View key={a.id} style={styles.ach}>
                <View
                  style={[
                    styles.emblem,
                    { backgroundColor: a.done ? EMBLEM_BG[i] : '#f3f0ea', borderColor: a.done ? colors.ink : colors.line2 },
                    shape === 'ci' && { borderRadius: 30 },
                    shape === 'di' && { transform: [{ rotate: '45deg' }], borderRadius: 10, width: 46, height: 46, margin: 6 },
                  ]}
                >
                  <Txt v="label" color={a.done ? colors.ink : colors.ink3} style={[{ fontSize: 12 }, shape === 'di' && { transform: [{ rotate: '-45deg' }] }]}>
                    {a.done ? '✓' : `${a.value}/${a.target}`}
                  </Txt>
                </View>
                <Txt v="caption" center color={a.done ? colors.ink : colors.ink3} style={{ fontSize: 11 }} numberOfLines={2}>
                  {t(`ach.${a.id}` as MessageKey)}
                </Txt>
              </View>
            );
          })}
        </View>
      </Appear>
    </Screen>
  );
}

const styles = StyleSheet.create({
  reportIcon: { width: 40, height: 40, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.sunSoft, alignItems: 'center', justifyContent: 'center' },
  pencil: { position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.button, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', ...pressShadow },
  stat: { flex: 1, padding: 12 },
  month: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: `${100 / 7}%`, padding: 2.5 },
  day: { aspectRatio: 1, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 2, borderColor: colors.ink },
  achGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  ach: { width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  emblem: { width: 58, height: 58, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});

/** «ноябрь» → «Ноябрь»: a month on its own is a heading. */
const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
