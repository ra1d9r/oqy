import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Task } from '@orleu/core';
import { SLOW_SYNC_HINT_MS } from '../api/sync';
import { awaitingAiCount, packProgress, remainingTasks, taskTitle, unsyncedCount, type AiReviewView } from '../logic/session';
import { useOfflineReady } from '../pwa/offlineReady';
import { useApp } from '../state/AppState';
import { Icon } from './Icon';
import { Body, Button, Card, CardHeader, Gap, Kicker, Label, Notice, ProgressBar } from './kit';
import { colors, space } from './theme';

export function formatTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** The pack on the phone and the way into the lesson. */
export function LessonCard() {
  const { pack, log, synced, t, lang } = useApp();
  const progress = pack ? packProgress(pack, log, synced) : null;
  const hasRemaining = !!progress && progress.answered < progress.total;
  // The own language has run out: say so instead of surprising the student.
  const otherLang = !!pack && remainingTasks(pack, log, synced).some((task) => task.lang !== lang);

  return (
    <Card>
      <CardHeader icon="tasks" title={t('today.packTitle')} />
      {progress ? (
        <>
          <Body muted style={styles.status}>
            {hasRemaining ? t('today.packStatus', { answered: progress.answered, total: progress.total }) : t('today.packDone')}
          </Body>
          <ProgressBar value={(100 * progress.answered) / Math.max(1, progress.total)} />
        </>
      ) : (
        <Body muted>{t('today.noPack')}</Body>
      )}
      {otherLang && <Notice text={t('today.otherLang')} />}
      {pack?.selectedBy === 'ai' && pack.rationale && (
        <View style={styles.why}>
          <Icon name="sparkles" size={18} color={colors.navy} />
          <Text style={styles.whyText}>{t('today.packWhy', { text: pack.rationale })}</Text>
        </View>
      )}
      <Gap size={space.lg} />
      <Button
        title={t(progress && !hasRemaining ? 'today.whatNext' : progress && progress.answered > 0 ? 'today.continue' : 'today.start')}
        onPress={() => router.push(hasRemaining ? '/session?mode=lesson' : '/done')}
        disabled={!pack}
      />
    </Card>
  );
}

/** True once `active` has stayed true for `afterMs`; resets when it turns false. */
function useSlowFlag(active: boolean, afterMs: number): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), afterMs);
    return () => clearTimeout(timer);
  }, [active, afterMs]);
  return slow;
}

export function SyncCard() {
  const { log, synced, reviews, lastSyncAt, lastSync, syncing, sync, connection, t } = useApp();
  const offlineReady = useOfflineReady();
  const slowSync = useSlowFlag(syncing, SLOW_SYNC_HINT_MS);
  const unsynced = unsyncedCount(log, synced);
  const awaitingAi = awaitingAiCount(log, reviews);

  return (
    <Card>
      <CardHeader icon="sync" title={t('today.syncTitle')} />
      <View style={styles.net} accessibilityLiveRegion="polite">
        <View style={[styles.dot, { backgroundColor: connection === 'online' ? colors.good : connection === 'unknown' ? colors.border : colors.orange }]} />
        <Body style={styles.grow}>{t(`net.${connection}`)}</Body>
      </View>
      <Body muted>{unsynced > 0 ? t('today.unsynced', { count: unsynced }) : t('today.allSynced')}</Body>
      {awaitingAi > 0 && <Body muted>{t('today.awaitingAi', { count: awaitingAi })}</Body>}
      <Body muted>{lastSyncAt ? t('today.lastSync', { time: formatTime(lastSyncAt) }) : t('today.neverSynced')}</Body>
      {offlineReady && <Body muted>{t('today.offlineReady')}</Body>}
      {slowSync && <Notice text={t('sync.slow')} />}
      {lastSync === 'ok' && <Notice tone="good" text={t('sync.ok')} />}
      {lastSync === 'offline' && <Notice text={t('sync.offline')} />}
      {lastSync === 'error' && <Notice tone="warn" text={t('sync.error')} />}
      <Gap size={space.sm} />
      <Button kind="secondary" title={syncing ? t('sync.running') : t('sync.button')} onPress={() => void sync()} disabled={syncing} />
    </Card>
  );
}

/** One AI review: the grade, the student's own words, the feedback, and the verdict on every criterion. */
export function ReviewItem({ review, expanded = false }: { review: AiReviewView; expanded?: boolean }) {
  const { t } = useApp();
  const [open, setOpen] = useState(expanded);
  return (
    <View style={styles.item}>
      <View style={styles.reviewHead}>
        <View style={styles.grow}>
          <Kicker>{formatTime(review.answeredAt)}</Kicker>
        </View>
        <Text style={styles.score}>{t('today.reviewScore', { score: review.score })}</Text>
      </View>
      <Body muted>{t('today.reviewAnswer', { text: review.answerPreview })}</Body>
      <Body>{review.feedback}</Body>
      {review.nextStep && (
        <View style={styles.next}>
          <Label>{t('review.nextStep')}</Label>
          <Body>{review.nextStep}</Body>
        </View>
      )}
      {review.criteria.length > 0 && (
        <Pressable
          onPress={() => setOpen((v) => !v)}
          accessibilityRole="button"
          aria-expanded={open}
          style={({ pressed }) => [styles.criteriaHead, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.criteriaTitle}>{t('review.criteria')}</Text>
          <Icon name={open ? 'chevronUp' : 'chevronDown'} size={20} color={colors.primary} />
        </Pressable>
      )}
      {open &&
        review.criteria.map((c, i) => (
          <View key={i} style={styles.criterion}>
            <View style={[styles.mark, { backgroundColor: MARKS[c.verdict].bg }]}>
              <Text style={[styles.markText, { color: MARKS[c.verdict].fg }]} accessibilityLabel={t(`review.${c.verdict}`)}>
                {MARKS[c.verdict].sign}
              </Text>
            </View>
            <View style={styles.grow}>
              <Text style={styles.criterionText}>{c.text}</Text>
              <Text style={styles.criterionNote}>{c.note}</Text>
            </View>
          </View>
        ))}
    </View>
  );
}

const MARKS = {
  met: { sign: '✓', fg: colors.good, bg: colors.goodSoft },
  partial: { sign: '½', fg: colors.warn, bg: colors.warnSoft },
  missing: { sign: '✗', fg: colors.orange, bg: colors.orangeSoft },
} as const;

/** A text the student has already worked with; opens in place. */
export function ReadingItem({ task }: { task: Task }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.reading}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        aria-expanded={open}
        style={({ pressed }) => [styles.readingHead, pressed && { opacity: 0.7 }]}
      >
        <Text style={styles.readingTitle}>{taskTitle(task)}</Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={20} color={colors.muted} />
      </Pressable>
      {open && (
        <View style={styles.readingBody}>
          <Body>{task.body}</Body>
          <Gap size={space.md} />
          <Label>{t('result.explanation')}</Label>
          <Body muted>{task.explanation}</Body>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  net: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  status: { marginBottom: space.sm },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  why: { flexDirection: 'row', gap: space.sm, marginTop: space.md, padding: space.md, borderRadius: 8, backgroundColor: colors.infoSoft },
  whyText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.navy },
  item: { gap: space.xs, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line },
  next: { marginTop: space.sm, padding: space.md, borderRadius: 8, backgroundColor: colors.infoSoft },
  criteriaHead: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  criteriaTitle: { fontSize: 16, fontWeight: '700', color: colors.primary },
  criterion: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  mark: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  markText: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
  criterionText: { fontSize: 16, lineHeight: 22, color: colors.text },
  criterionNote: { fontSize: 15, lineHeight: 21, color: colors.muted, marginTop: 2 },
  score: { fontSize: 16, fontWeight: '700', color: colors.navy },
  reading: { borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.panel, marginBottom: space.sm },
  readingHead: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  readingTitle: { flex: 1, fontSize: 17, lineHeight: 23, color: colors.text },
  readingBody: { paddingHorizontal: space.md, paddingBottom: space.lg },
});
