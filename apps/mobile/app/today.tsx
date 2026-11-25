import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { SLOW_SYNC_HINT_MS } from '../src/api/sync';
import { SKILLS } from '../src/content/bundled';
import { aiReviews, awaitingAiCount, packProgress, unsyncedCount, weakestSkills } from '../src/logic/session';
import { useOfflineReady } from '../src/pwa/offlineReady';
import { useApp } from '../src/state/AppState';
import { Avatar, Body, Button, Card, Gap, Heading, Notice, Screen, colors, space } from '../src/ui/kit';
import { SkillRow } from '../src/ui/SkillRow';

function formatTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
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

/** "Today": weak skills, the pack on the phone, and sync. */
export default function Today() {
  const app = useApp();
  const { user, profile, pack, log, synced, reviews, lastSyncAt, t, lang, syncing, lastSync } = app;
  const offlineReady = useOfflineReady();
  const slowSync = useSlowFlag(syncing, SLOW_SYNC_HINT_MS);
  if (!user) return <Redirect href="/onboarding" />;

  const weak = profile ? weakestSkills(profile, SKILLS, 3) : [];
  const progress = pack ? packProgress(pack, log, synced) : null;
  const hasRemaining = !!progress && progress.answered < progress.total;
  const unsynced = unsyncedCount(log, synced);
  const awaitingAi = awaitingAiCount(log, reviews);
  const graded = aiReviews(log, reviews);

  const start = () => router.push(hasRemaining ? '/session?mode=lesson' : '/done');

  return (
    <Screen>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>{t('today.greeting', { name: user.name })}</Text>
          <Body muted>{t('app.title')}</Body>
        </View>
        <Pressable onPress={() => router.push('/profile')} accessibilityRole="button" accessibilityLabel={t('today.profile')}>
          <Avatar name={user.name} seed={user.studentId} size={52} />
        </Pressable>
      </View>
      <Gap size={space.xl} />

      {weak.length > 0 && (
        <Card>
          <Heading>{t('today.weakTitle')}</Heading>
          {weak.map(({ skill, state }) => (
            <SkillRow key={skill.id} skill={skill} state={state} lang={lang} />
          ))}
        </Card>
      )}

      <Card>
        <Heading>{t('today.packTitle')}</Heading>
        {progress ? (
          <Body muted>
            {hasRemaining ? t('today.packStatus', { answered: progress.answered, total: progress.total }) : t('today.packDone')}
          </Body>
        ) : (
          <Body muted>{t('today.noPack')}</Body>
        )}
        {pack?.selectedBy === 'ai' && pack.rationale && <Body muted>{t('today.packWhy', { text: pack.rationale })}</Body>}
        <Gap size={space.md} />
        <Button
          title={progress && progress.answered > 0 && hasRemaining ? t('today.continue') : t('today.start')}
          onPress={start}
          disabled={!pack}
        />
      </Card>

      {graded.length > 0 && (
        <Card>
          <Heading>{t('today.reviewsTitle')}</Heading>
          {graded.map((r) => (
            <View key={r.entryId} style={styles.review}>
              <View style={styles.reviewHead}>
                <Body muted style={{ flex: 1 }}>
                  {formatTime(r.answeredAt)}
                </Body>
                <Text style={styles.score}>{t('today.reviewScore', { score: r.score })}</Text>
              </View>
              <Body muted>{t('today.reviewAnswer', { text: r.answerPreview })}</Body>
              <Body>{r.feedback}</Body>
            </View>
          ))}
        </Card>
      )}

      <Card>
        <Heading>{t('today.syncTitle')}</Heading>
        <Body muted>{unsynced > 0 ? t('today.unsynced', { count: unsynced }) : t('today.allSynced')}</Body>
        {awaitingAi > 0 && <Body muted>{t('today.awaitingAi', { count: awaitingAi })}</Body>}
        <Body muted>{lastSyncAt ? t('today.lastSync', { time: formatTime(lastSyncAt) }) : t('today.neverSynced')}</Body>
        {offlineReady && <Body muted>{t('today.offlineReady')}</Body>}
        {slowSync && <Notice text={t('sync.slow')} />}
        {lastSync === 'ok' && <Notice tone="good" text={t('sync.ok')} />}
        {lastSync === 'offline' && <Notice text={t('sync.offline')} />}
        {lastSync === 'error' && <Notice tone="warn" text={t('sync.error')} />}
        <Gap size={space.sm} />
        <Button
          kind="secondary"
          title={syncing ? t('sync.running') : t('sync.button')}
          onPress={() => void app.sync()}
          disabled={syncing}
        />
      </Card>

      <Button kind="ghost" title={t('today.profile')} onPress={() => router.push('/profile')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  greeting: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: colors.text },
  review: { gap: space.xs, paddingTop: space.md },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  score: { fontSize: 16, fontWeight: '700', color: colors.text },
});
