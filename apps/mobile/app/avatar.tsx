import { useState, type ReactNode } from 'react';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { DEFAULT_LOOK, FLAME_COLORS, FLAME_SHAPES, TILE_BGS, flamePhase, isUnlocked, resolveLook, type Look, type Unlock } from '@orleu/core';
import type { MessageKey } from '../src/i18n';
import { lookProgress, studentStats } from '../src/logic/stats';
import { useApp } from '../src/state/AppState';
import type { StudentUser } from '../src/storage/appStore';
import { Flame } from '../src/ui/Flame';
import { Icon } from '../src/ui/Icon';
import { AVATAR_COLORS, AVATAR_PATTERNS, Avatar, Box, Button, Gap, Header, Loading, Notice, Row, Screen, Txt, colors, space } from '../src/ui/kit';
import { fonts } from '../src/ui/theme';

/**
 * Look editor (stages 1 and 8): the avatar (the name gives the letter, colour
 * and pattern from a fixed set, no photos) and the streak flame with its tile.
 * Some flame and tile presets open with the best streak or an achievement.
 * With an account the choice goes to the server and shows on every device.
 */
export default function AvatarEditor() {
  const { ready, user } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  // Mounted only once the user is read, so the fields start from the saved values.
  return <Editor user={user} />;
}

function Editor({ user }: { user: StudentUser }) {
  const { t, updateUser, log, reviews, pack } = useApp();
  const stats = studentStats(log, reviews, pack);
  const progress = lookProgress(stats);
  const [name, setName] = useState(user.name ?? '');
  const [color, setColor] = useState<string>(user.avatar?.color ?? AVATAR_COLORS[0]);
  const [pattern, setPattern] = useState(user.avatar?.pattern ?? 0);
  const [look, setLook] = useState<Look>({ ...DEFAULT_LOOK, ...user.look });
  const [hint, setHint] = useState<string | null>(null);
  const shown = resolveLook(look, progress);

  const unlockText = (u: Unlock) =>
    u.kind === 'streak' ? t('v2.look.unlockStreak', { days: u.days }) : u.kind === 'achievement' ? t('v2.look.unlockAch', { name: t(`ach.${u.id}` as MessageKey) }) : '';
  const choose = (patch: Partial<Look>, unlock: Unlock) => {
    if (!isUnlocked(unlock, progress)) return setHint(unlockText(unlock));
    setHint(null);
    setLook({ ...look, ...patch });
  };
  const save = async () => {
    await updateUser({ name: name.trim() || user.name, avatar: { color, pattern }, look });
    router.back();
  };

  return (
    <Screen header={<Header title={t('v2.avatar.title')} onBack={() => router.back()} />} footer={<Button title={t('v2.common.save')} onPress={save} />}>
      <Row gap={space.lg} style={{ marginTop: space.sm, alignItems: 'center', justifyContent: 'center' }}>
        <Avatar name={name.trim() || null} color={color} pattern={pattern} size={112} />
        <Box tint="sun" style={{ padding: 14, width: 128, backgroundColor: shown.tile.color }}>
          <Txt v="kicker">{t('v2.home.streak')}</Txt>
          <Row gap={6} style={{ marginTop: space.sm }}>
            <Flame color={shown.color} shape={shown.shape} phase={flamePhase(stats.streak.current)} width={30} />
            <Txt v="num" style={{ fontSize: 34, lineHeight: 38 }}>
              {stats.streak.current}
            </Txt>
          </Row>
        </Box>
      </Row>
      <Gap size={space.sm} />
      <Txt v="caption" center>
        {t('v2.look.phase')}
      </Txt>

      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.account.name')}</Txt>
      <Gap size={space.sm} />
      <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={60} accessibilityLabel={t('v2.account.name')} placeholder={t('v2.account.namePlaceholder')} placeholderTextColor={colors.ink3} />
      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.avatar.color')}</Txt>
      <Gap size={space.sm} />
      <Row gap={12} style={{ flexWrap: 'wrap' }}>
        {AVATAR_COLORS.map((c) => (
          <Pressable
            key={c}
            onPress={() => setColor(c)}
            accessibilityRole="radio"
            aria-checked={c === color}
            accessibilityLabel={c}
            style={[styles.swatch, { backgroundColor: c }, c === color && styles.swatchOn]}
          />
        ))}
      </Row>
      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.avatar.pattern')}</Txt>
      <Gap size={space.sm} />
      <Row gap={12}>
        {Array.from({ length: AVATAR_PATTERNS }, (_, p) => (
          <Pressable key={p} onPress={() => setPattern(p)} accessibilityRole="radio" aria-checked={p === pattern} style={[styles.patBtn, p === pattern && { borderColor: colors.ink }]}>
            <Avatar name={name.trim() || 'A'} color={color} pattern={p} size={54} />
          </Pressable>
        ))}
      </Row>

      <Gap size={space.xxl} />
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
        {FLAME_SHAPES.map((s) => {
          const open = isUnlocked(s.unlock, progress);
          return (
            <Choice key={s.id} on={shown.shape.id === s.id} open={open} label={t(`v2.look.shape.${s.id}` as MessageKey)} onPress={() => choose({ flameShape: s.id }, s.unlock)}>
              <Flame color={shown.color} shape={s} phase={open ? 2 : 0} width={24} />
            </Choice>
          );
        })}
      </Row>
      <Gap size={space.lg} />
      <Txt v="kicker">{t('v2.look.tile')}</Txt>
      <Gap size={space.sm} />
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {TILE_BGS.map((b) => {
          const open = isUnlocked(b.unlock, progress);
          return (
            <Choice key={b.id} on={shown.tile.id === b.id} open={open} label={t(`v2.look.tile.${b.id}` as MessageKey)} onPress={() => choose({ tile: b.id }, b.unlock)}>
              <View style={[styles.tileSwatch, { backgroundColor: b.color }]} />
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
      <Gap size={space.sm} />
      <Txt v="caption">{t('v2.look.note')}</Txt>
    </Screen>
  );
}

/** One preset: chosen, open or locked (a locked one says what opens it). */
function Choice({ on, open, label, onPress, children }: { on: boolean; open: boolean; label: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" aria-checked={on} aria-disabled={!open} accessibilityLabel={label} style={[styles.choice, on && styles.choiceOn]}>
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
  input: { height: 54, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.semi, fontSize: 16, color: colors.ink },
  swatch: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: colors.ink },
  swatchOn: { borderWidth: 4, borderColor: colors.bg, outlineWidth: 2, outlineColor: colors.ink, outlineStyle: 'solid' },
  patBtn: { borderRadius: 40, padding: 3, borderWidth: 2, borderColor: 'transparent' },
  choice: { width: 58, height: 58, borderRadius: 14, borderWidth: 2, borderColor: colors.line2, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  choiceOn: { borderColor: colors.ink, borderWidth: 3 },
  lock: { position: 'absolute', right: -5, top: -5, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  tileSwatch: { width: 34, height: 34, borderRadius: 9, borderWidth: 2, borderColor: colors.ink },
});
