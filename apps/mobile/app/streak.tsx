import { useState, type ReactNode } from 'react';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { DEFAULT_LOOK, FLAME_COLORS, FLAME_SHAPES, TILE_BGS, TILE_PATTERNS, flamePhase, isUnlocked, localDay, resolveLook, streakRow, streakSummary, type Look, type Unlock, FREEZE } from '@orleu/core';
import type { MessageKey } from '../src/i18n';
import { dateOfDay, lookProgress, studentStats } from '../src/logic/stats';
import { useApp } from '../src/state/AppState';
import { AnimatedFlame } from '../src/ui/AnimatedFlame';
import { formatDate } from '../src/ui/dates';
import { Flame } from '../src/ui/Flame';
import { Icon } from '../src/ui/Icon';
import { TilePattern } from '../src/ui/TilePattern';
import { Box, Button, Gap, Header, Loading, Notice, Row, Screen, Txt, colors, space } from '../src/ui/kit';

/** Days of a streak at which the flame grows (flamePhase). */
const PHASE_DAYS = [1, 3, 7, 30] as const;

/**
 * The streak, opened from its tile on Home: the flame as it is now and,
 * right under it, its colour and shape and the tile's colour and pattern
 * (presets that open with the streak or achievements, like the avatar's;
 * saved with «Сохранить»), then the record, the month and what comes next.
 * The card on top is the tile as Home will show it. Counted from the log.
 * Separate from the profile's avatar editor.
 */
export default function StreakScreen() {
  const { ready, user, log, reviews, pack, t, lang, updateUser, dayCountedAt } = useApp();
  const [look, setLook] = useState<Look | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  // A tap on a preset or on the flame: the big flame pops with sparks (the moment of the tap).
  const [pulse, setPulse] = useState<number | null>(null);
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;

  const now = new Date();
  const today = localDay(now);
  const s = streakSummary(log, today);
  const stats = studentStats(log, reviews, pack, now);
  const progress = lookProgress(stats);
  const current: Look = look ?? { ...DEFAULT_LOOK, ...user.look };
  const shown = resolveLook(current, progress);
  const phase = flamePhase(s.current);
  const nextPhase = PHASE_DAYS.find((d) => d > s.current);
  // The next preset the streak opens, by the best streak (what is open stays open).
  const nextUnlock = [
    ...FLAME_COLORS.map((c) => ({ kind: 'color' as const, id: c.id, unlock: c.unlock })),
    ...FLAME_SHAPES.map((x) => ({ kind: 'shape' as const, id: x.id, unlock: x.unlock })),
    ...TILE_BGS.map((b) => ({ kind: 'tile' as const, id: b.id, unlock: b.unlock })),
    ...TILE_PATTERNS.map((x) => ({ kind: 'pattern' as const, id: x.id, unlock: x.unlock })),
  ]
    .flatMap((p) => (p.unlock.kind === 'streak' && p.unlock.days > s.best ? [{ ...p, days: p.unlock.days }] : []))
    .sort((a, b) => a.days - b.days)[0];
  const row = streakRow(s, today);
  const byDay = new Set(log.filter((e) => e.answer.type !== 'explanation').map((e) => localDay(new Date(e.answeredAt))));
  const changed = look !== null && JSON.stringify(look) !== JSON.stringify({ ...DEFAULT_LOOK, ...user.look });

  const unlockText = (u: Unlock) =>
    u.kind === 'streak' ? t('v2.look.unlockStreak', { days: u.days }) : u.kind === 'achievement' ? t('v2.look.unlockAch', { name: t(`ach.${u.id}` as MessageKey) }) : '';
  const choose = (patch: Partial<Look>, unlock: Unlock) => {
    if (!isUnlocked(unlock, progress)) return setHint(unlockText(unlock));
    setHint(null);
    setPulse(Date.now());
    setLook({ ...current, ...patch });
  };

  return (
    <Screen
      header={<Header title={t('v2.streak.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
      footer={changed ? <Button title={t('v2.streak.save')} onPress={async () => { await updateUser({ look: current }); setLook(null); }} /> : undefined}
    >
      <Box tint="sun" style={{ padding: 18, alignItems: 'center', backgroundColor: shown.tile.color, overflow: 'hidden' }}>
        <TilePattern id={shown.pattern.id} />
        {/* While choosing, the big flame shows the choice lit, even before a streak (a grey flame would hide it). A tap makes it pop. */}
        <Pressable onPress={() => setPulse(Date.now())} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AnimatedFlame color={shown.color} shape={shown.shape} phase={changed ? (Math.max(phase, 2) as 2 | 3 | 4) : phase} width={64} flash={pulse ?? dayCountedAt} />
        </Pressable>
        <Txt v="num" style={{ fontSize: 56, lineHeight: 60, marginTop: space.sm }}>
          {s.current}
        </Txt>
        <Txt v="label">{t('v2.streak.days', { n: s.current })}</Txt>
        <Txt v="small" center style={{ marginTop: space.sm }}>
          {s.todayDone ? t('v2.streak.todayDone', { n: s.answersToday }) : s.current > 0 ? t('v2.streak.keep') : t('v2.streak.start')}
        </Txt>
        <Row gap={4} style={{ marginTop: space.md }}>
          {row.map((d) => {
            const on = d <= today && byDay.has(d);
            const frozen = !on && s.frozenDays.includes(d);
            return (
              <View key={d} style={[styles.dot, on && styles.dotOn, frozen && styles.dotFrozen, d === today && !on && !frozen && styles.dotToday, d > today && styles.dotAhead]}>
                {on ? <Icon name="check" size={11} strokeWidth={3} color={colors.surface} /> : frozen ? <Txt v="caption" color={colors.ink} style={{ fontSize: 10, lineHeight: 12 }}>❄</Txt> : null}
              </View>
            );
          })}
        </Row>
        {s.startedDay !== null && (
          <Txt v="caption" style={{ marginTop: space.sm }}>
            {t('v2.streak.since', { date: formatDate(dateOfDay(s.startedDay), lang, { day: true, month: true }) })}
          </Txt>
        )}
      </Box>

      <Gap size={space.xl} />
      <Txt v="d3" header>
        {t('v2.look.flame')}
      </Txt>
      <Gap size={space.md} />
      <Txt v="kicker">{t('v2.avatar.color')}</Txt>
      <Gap size={space.sm} />
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {FLAME_COLORS.map((c) => {
          const open = isUnlocked(c.unlock, progress);
          return (
            <Choice key={c.id} on={shown.color.id === c.id} open={open} label={t(`v2.look.color.${c.id}` as MessageKey)} onPress={() => choose({ flameColor: c.id }, c.unlock)}>
              <Flame color={c} shape={shown.shape} phase={open ? 2 : 0} width={24} />
            </Choice>
          );
        })}
      </Row>
      <Gap size={space.lg} />
      <Txt v="kicker">{t('v2.look.shape')}</Txt>
      <Gap size={space.sm} />
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {FLAME_SHAPES.map((x) => {
          const open = isUnlocked(x.unlock, progress);
          return (
            <Choice key={x.id} on={shown.shape.id === x.id} open={open} label={t(`v2.look.shape.${x.id}` as MessageKey)} onPress={() => choose({ flameShape: x.id }, x.unlock)}>
              <Flame color={shown.color} shape={x} phase={open ? 2 : 0} width={24} />
            </Choice>
          );
        })}
      </Row>
      <Gap size={space.sm} />
      <Txt v="caption">{t('v2.look.phase')}</Txt>

      <Gap size={space.xl} />
      <Txt v="d3" header>
        {t('v2.look.tile')}
      </Txt>
      <Gap size={space.md} />
      <Txt v="kicker">{t('v2.look.tileColor')}</Txt>
      <Gap size={space.sm} />
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {TILE_BGS.map((b) => {
          const open = isUnlocked(b.unlock, progress);
          return (
            <Choice key={b.id} on={shown.tile.id === b.id} open={open} label={t(`v2.look.tile.${b.id}` as MessageKey)} onPress={() => choose({ tile: b.id }, b.unlock)} bg={b.color} pattern={shown.pattern.id}>
              <Flame color={shown.color} shape={shown.shape} phase={open ? 2 : 0} width={20} />
            </Choice>
          );
        })}
      </Row>
      <Gap size={space.lg} />
      <Txt v="kicker">{t('v2.look.pattern')}</Txt>
      <Gap size={space.sm} />
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {TILE_PATTERNS.map((x) => {
          const open = isUnlocked(x.unlock, progress);
          return (
            <Choice key={x.id} on={shown.pattern.id === x.id} open={open} label={t(`v2.look.pattern.${x.id}` as MessageKey)} onPress={() => choose({ tilePattern: x.id }, x.unlock)} bg={shown.tile.color} pattern={x.id}>
              <Flame color={shown.color} shape={shown.shape} phase={open ? 2 : 0} width={20} />
            </Choice>
          );
        })}
      </Row>
      {hint && (
        <>
          <Gap size={space.md} />
          <Notice text={hint} icon="lock" />
        </>
      )}
      <Gap size={space.lg} />
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        <Stat n={s.best} label={t('v2.streak.best')} />
        <Stat n={`${s.activeDays30}/30`} label={t('v2.streak.month')} />
        <Stat n={s.activeDaysTotal} label={t('v2.streak.total')} />
        <Stat n={String(s.answersPerDay).replace('.', ',')} label={t('v2.streak.perDay')} />
        <Stat n={`❄ ${s.freezes}/${FREEZE.MAX}`} label={t('v2.streak.freezes')} />
      </Row>
      <Txt v="caption" style={{ marginTop: space.sm }}>
        {t('v2.streak.freezeNote', { every: FREEZE.EARN_EVERY, max: FREEZE.MAX })}
      </Txt>

      <Gap size={space.lg} />
      {nextPhase !== undefined && <Notice icon="bolt" text={t('v2.streak.nextPhase', { n: nextPhase - s.current })} />}
      {nextUnlock && (
        <>
          <Gap size={space.sm} />
          <Notice icon="lock" text={t('v2.streak.nextUnlock', { n: nextUnlock.days - s.best, name: t(`v2.look.${nextUnlock.kind}.${nextUnlock.id}` as MessageKey) })} />
        </>
      )}

    </Screen>
  );
}

function Stat({ n, label }: { n: number | string; label: string }) {
  return (
    <Box tint="white" style={{ padding: 12, flexBasis: '47%', flexGrow: 1 }}>
      <Txt v="num" style={{ fontSize: 24, lineHeight: 28 }}>
        {n}
      </Txt>
      <Txt v="caption" color={colors.ink2}>
        {label}
      </Txt>
    </Box>
  );
}

/** A preset: the flame on white, or (with `bg`) on a tile's colour and pattern, as Home will show it. */
function Choice({ on, open, label, onPress, children, bg, pattern }: { on: boolean; open: boolean; label: string; onPress: () => void; children: ReactNode; bg?: string; pattern?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" aria-checked={on} aria-disabled={!open} accessibilityLabel={label} style={[styles.choice, bg !== undefined && { backgroundColor: bg }, on && styles.choiceOn]}>
      {/* The pattern is cut by its own rounded box, so the lock badge on the corner stays whole. */}
      {pattern && (
        <View style={[StyleSheet.absoluteFill, styles.clip]}>
          <TilePattern id={pattern} />
        </View>
      )}
      {children}
      {!open && (
        <View style={styles.lock}>
          <Icon name="lock" size={11} strokeWidth={2.4} color={colors.surface} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  clip: { borderRadius: 12, overflow: 'hidden' },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: 'rgba(29,27,58,0.25)', alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dotFrozen: { backgroundColor: colors.sky, borderColor: colors.blue },
  dotToday: { borderStyle: 'dashed', borderColor: colors.ink },
  dotAhead: { borderColor: 'rgba(29,27,58,0.15)' },
  choice: { width: 58, height: 58, borderRadius: 14, borderWidth: 2, borderColor: colors.line2, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  choiceOn: { borderColor: colors.ink, borderWidth: 3 },
  lock: { position: 'absolute', right: -5, top: -5, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
});
