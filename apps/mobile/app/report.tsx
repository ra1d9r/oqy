import { useState } from 'react';
import { Redirect } from 'expo-router';
import { Platform, Share, StyleSheet, View } from 'react-native';
import type { ModuleName } from '@orleu/core';
import { SKILLS } from '../src/content/bundled';
import { skillTitle } from '../src/i18n';
import { parentReport } from '../src/logic/report';
import { diagnosticScore } from '../src/logic/session';
import { studentKnowledge, studentStats } from '../src/logic/stats';
import { studentWeek } from '../src/logic/plan';
import { useApp } from '../src/state/AppState';
import { formatDate } from '../src/ui/dates';
import { Icon } from '../src/ui/Icon';
import { Box, Button, EmptyHint, Gap, Header, Loading, Notice, Panel, Row, Screen, Txt, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';
import { fonts } from '../src/ui/theme';

/**
 * The report for a parent: the last seven days, the level in each subject
 * against the level check, what goes well and what to work on, and how to
 * help at home. Built on the phone; «Поделиться» sends it as plain text to a
 * messenger (the system share sheet, or a copy where there is none).
 */
export default function Report() {
  const { ready, user, pack, log, reviews, t, lang } = useApp();
  const [copied, setCopied] = useState(false);
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;

  const now = new Date();
  const { streak } = studentStats(log, reviews, pack, now);
  const report = parentReport({
    answers: log.length,
    knowledge: studentKnowledge(log, reviews, pack, now),
    week: studentWeek(log, reviews, lang, now),
    streak,
    start: { reading: diagnosticScore(log, 'reading'), math: diagnosticScore(log, 'math') },
  });
  const name = user.name ?? t('v2.profile.guest');
  const date = formatDate(now, lang, { day: true, month: true });
  const topic = (id: string) => skillTitle(lang, id, SKILLS.find((s) => s.id === id)?.title ?? id);
  const subjectName = (m: ModuleName) => t(m === 'math' ? 'v2.subject.math' : 'v2.subject.read');
  const levelText = (m: ModuleName) => {
    const s = report.subjects[m];
    return s.rate === null || s.level === null ? t('v2.report.noData') : `${s.rate} % — ${t(`v2.report.level.${s.level}`)}`;
  };
  // «Было → стало»: the share of the level check answered right against the subject rate now.
  const growth = (m: ModuleName) => {
    const s = report.subjects[m];
    return s.start && s.rate !== null ? t('v2.report.growth', { start: Math.round((100 * s.start.score) / s.start.max), now: s.rate }) : null;
  };
  const tips = [
    t('v2.report.tipMinutes', { n: user.dailyMinutes ?? 15 }),
    t('v2.report.tipRetell'),
    ...(report.work[0] ? [t('v2.report.tipTopic', { topic: topic(report.work[0]) })] : []),
  ];

  const text = [
    t('v2.report.shareHead', { name, date }),
    `${t('v2.report.week')}: ${t('v2.report.days')} — ${report.week.activeDays}, ${t('v2.report.answers')} — ${report.week.answers}, ${t('v2.report.steps')} — ${report.week.stepsPassed}.`,
    `${subjectName('reading')}: ${levelText('reading')}${growth('reading') ? ` (${growth('reading')})` : ''}. ${subjectName('math')}: ${levelText('math')}${growth('math') ? ` (${growth('math')})` : ''}.`,
    ...(report.good.length ? [`${t('v2.report.good')}: ${report.good.map(topic).join(', ')}.`] : []),
    ...(report.work.length ? [`${t('v2.report.work')}: ${report.work.map(topic).join(', ')}.`] : []),
    t('v2.report.streak', { n: report.streak.current, best: report.streak.best }),
  ].join('\n');

  const share = async () => {
    setCopied(false);
    if (Platform.OS !== 'web') {
      await Share.share({ message: text }).catch(() => undefined);
      return;
    }
    const nav = typeof navigator === 'undefined' ? undefined : navigator;
    if (nav?.share) {
      try {
        await nav.share({ text });
        return;
      } catch (e) {
        // The parent closed the sheet: nothing to do. Any other failure falls back to a copy.
        if (e instanceof Error && e.name === 'AbortError') return;
      }
    }
    await nav?.clipboard?.writeText(text).then(() => setCopied(true), () => undefined);
  };

  return (
    <Screen header={<Header title={t('v2.report.title')} onBack={goBack} />} footer={report.empty ? undefined : <Button title={t('v2.report.share')} onPress={share} />}>
      <Txt v="d2" header>
        {name}
      </Txt>
      <Txt v="small" style={{ marginTop: 4 }}>
        {t('v2.report.forDate', { grade: user.grade, date })}
      </Txt>
      <Gap size={space.lg} />

      {report.empty ? (
        <EmptyHint icon="doc" text={t('v2.report.empty')} />
      ) : (
        <>
          {copied && (
            <>
              <Notice tone="good" text={t('v2.report.copied')} />
              <Gap size={space.md} />
            </>
          )}
          <Txt v="d3" header>
            {t('v2.report.week')}
          </Txt>
          <Gap size={space.sm} />
          <Row gap={10} style={{ alignItems: 'stretch' }}>
            <Stat tint="sun" value={report.week.activeDays} label={t('v2.report.days')} />
            <Stat tint="sky" value={report.week.answers} label={t('v2.report.answers')} />
            <Stat tint="white" value={report.week.stepsPassed} label={t('v2.report.steps')} />
          </Row>

          <Gap size={space.xl} />
          <Txt v="d3" header>
            {t('v2.report.levels')}
          </Txt>
          <Gap size={space.sm} />
          <Row gap={10} style={{ alignItems: 'stretch' }}>
            {(['reading', 'math'] as const).map((m) => {
              const s = report.subjects[m];
              return (
                <Box key={m} tint={m === 'math' ? 'sky' : 'sun'} style={styles.stat}>
                  <Txt v="caption" color={colors.ink2}>
                    {subjectName(m)}
                  </Txt>
                  <Txt v="num" numberOfLines={1}>
                    {s.rate === null ? '—' : `${s.rate} %`}
                  </Txt>
                  <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.extra }}>
                    {s.level === null ? t('v2.report.noData') : t(`v2.report.level.${s.level}`)}
                  </Txt>
                  {s.start && (
                    <Txt v="caption" color={colors.ink2} style={{ marginTop: 4 }}>
                      {growth(m) ?? t('v2.report.start', { score: s.start.score, max: s.start.max })}
                    </Txt>
                  )}
                </Box>
              );
            })}
          </Row>

          <Gap size={space.xl} />
          {report.good.length === 0 && report.work.length === 0 ? (
            <Panel style={{ paddingVertical: 14 }}>
              <Txt v="small">{t('v2.report.topicsLater')}</Txt>
            </Panel>
          ) : (
            <Panel style={{ paddingVertical: 14, gap: space.md }}>
              {report.good.length > 0 && <TopicList icon="check" title={t('v2.report.good')} items={report.good.map(topic)} />}
              {report.work.length > 0 && <TopicList icon="bolt" title={t('v2.report.work')} items={report.work.map(topic)} />}
            </Panel>
          )}
          <Gap size={space.md} />
          <Txt v="small">{t('v2.report.streak', { n: report.streak.current, best: report.streak.best })}</Txt>

          <Gap size={space.xl} />
          <Box tint="sun">
            <Txt v="kicker">{t('v2.report.help')}</Txt>
            {tips.map((tip) => (
              <Row key={tip} gap={8} style={{ alignItems: 'flex-start', marginTop: space.sm }}>
                <Txt v="small" color={colors.ink}>
                  •
                </Txt>
                <Txt v="small" color={colors.ink} style={{ flex: 1 }}>
                  {tip}
                </Txt>
              </Row>
            ))}
          </Box>
        </>
      )}
      <Gap size={space.md} />
      <Txt v="caption" color={colors.ink3}>
        {t('v2.report.privacy')}
      </Txt>
    </Screen>
  );
}

function Stat({ tint, value, label }: { tint: 'sun' | 'sky' | 'white'; value: number; label: string }) {
  return (
    <Box tint={tint} style={styles.stat}>
      <Txt v="num">{value}</Txt>
      <Txt v="caption" color={colors.ink2}>
        {label}
      </Txt>
    </Box>
  );
}

function TopicList({ icon, title, items }: { icon: 'check' | 'bolt'; title: string; items: string[] }) {
  return (
    <View>
      <Row gap={8}>
        <Icon name={icon} size={18} color={colors.ink} />
        <Txt v="label">{title}</Txt>
      </Row>
      {items.map((item) => (
        <Txt key={item} v="small" color={colors.ink} style={{ marginTop: 4, marginLeft: 26 }}>
          {item}
        </Txt>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, padding: 14 },
});
