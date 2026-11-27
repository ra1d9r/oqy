import { useState, type ReactNode } from 'react';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AVATAR_PICTURES, AVATAR_PICTURE_UNLOCKS, isUnlocked, type AvatarPicture, type Unlock } from '@orleu/core';
import { lookProgress, studentStats } from '../src/logic/stats';
import { Icon } from '../src/ui/Icon';
import type { MessageKey } from '../src/i18n';
import { useApp } from '../src/state/AppState';
import type { StudentUser } from '../src/storage/appStore';
import { AVATAR_COLORS, AVATAR_PATTERNS, Avatar, Button, Gap, Header, Loading, Notice, Row, Screen, Txt, colors, space } from '../src/ui/kit';
import { canPickPhoto, pickAvatarPhoto } from '../src/ui/pickImage';
import { fonts } from '../src/ui/theme';

/**
 * Avatar editor: the name, the colour, and on it a letter with a pattern, a
 * picture of the set, or the student's own photo (cut to a small square on
 * the device). Saved with the account, so it is the same on every device.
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
  // Pictures open with the best streak or an achievement, like the flame presets.
  const progress = lookProgress(studentStats(log, reviews, pack));
  const [lockHint, setLockHint] = useState<string | null>(null);
  const unlockText = (u: Unlock) =>
    u.kind === 'streak' ? t('v2.look.unlockStreak', { days: u.days }) : u.kind === 'achievement' ? t('v2.look.unlockAch', { name: t(`ach.${u.id}` as MessageKey) }) : '';
  const [name, setName] = useState(user.name ?? '');
  const [color, setColor] = useState<string>(user.avatar?.color ?? AVATAR_COLORS[0]);
  const [pattern, setPattern] = useState(user.avatar?.pattern ?? 0);
  const [picture, setPicture] = useState<AvatarPicture | undefined>(
    user.avatar?.picture && isUnlocked(AVATAR_PICTURE_UNLOCKS[user.avatar.picture], lookProgress(studentStats(log, reviews, pack))) ? user.avatar.picture : undefined,
  );
  const [image, setImage] = useState<string | undefined>(user.avatar?.image);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const shownName = name.trim() || null;

  const save = async () => {
    await updateUser({ name: name.trim() || user.name, avatar: { color, pattern, ...(picture ? { picture } : {}), ...(image ? { image } : {}) } });
    router.back();
  };

  const upload = async () => {
    setPhotoError(null);
    const out = await pickAvatarPhoto();
    if (out.ok) setImage(out.image);
    else if (out.reason === 'too_big') setPhotoError(t('v2.avatar.photoTooBig'));
    else if (out.reason === 'unreadable') setPhotoError(t('v2.avatar.photoError'));
  };

  return (
    <Screen header={<Header title={t('v2.avatar.title')} onBack={() => router.back()} />} footer={<Button title={t('v2.common.save')} onPress={save} />}>
      <View style={{ alignItems: 'center', marginTop: space.sm }}>
        <Avatar name={shownName} color={color} pattern={pattern} picture={picture} image={image} size={132} />
      </View>
      <Gap size={space.xxl} />
      <Txt v="kicker">{t('v2.account.name')}</Txt>
      <Gap size={space.sm} />
      <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={60} accessibilityLabel={t('v2.account.name')} />

      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.avatar.photo')}</Txt>
      <Gap size={space.sm} />
      {canPickPhoto ? (
        <>
          <Row gap={space.sm}>
            <Button small title={t('v2.avatar.upload')} onPress={() => void upload()} />
            {image && <Button small kind="secondary" title={t('v2.avatar.removePhoto')} onPress={() => setImage(undefined)} />}
          </Row>
          <Txt v="caption" style={{ marginTop: space.sm }}>
            {t('v2.avatar.photoNote')}
          </Txt>
          {photoError && (
            <>
              <Gap size={space.sm} />
              <Notice text={photoError} />
            </>
          )}
        </>
      ) : (
        <Txt v="caption">{t('v2.avatar.photoSoon')}</Txt>
      )}

      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.avatar.picture')}</Txt>
      <Gap size={space.sm} />
      <View style={styles.grid}>
        <Choice on={!picture && !image} label={t('v2.avatar.letter')} onPress={() => { setPicture(undefined); setImage(undefined); }}>
          <Avatar name={shownName ?? 'A'} color={color} pattern={pattern} size={56} />
        </Choice>
        {AVATAR_PICTURES.map((p) => {
          const open = isUnlocked(AVATAR_PICTURE_UNLOCKS[p], progress);
          return (
            <Choice
              key={p}
              on={open && !image && picture === p}
              locked={!open}
              label={t(`v2.avatar.pic.${p}` as MessageKey)}
              onPress={() => {
                if (!open) return setLockHint(`${t(`v2.avatar.pic.${p}` as MessageKey)}: ${unlockText(AVATAR_PICTURE_UNLOCKS[p])}`);
                setLockHint(null);
                setPicture(p);
                setImage(undefined);
              }}
            >
              <Avatar name={shownName} color={color} picture={p} size={56} />
            </Choice>
          );
        })}
      </View>
      {lockHint && (
        <>
          <Gap size={space.sm} />
          <Notice icon="lock" text={lockHint} />
        </>
      )}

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

      {!picture && !image && (
        <>
          <Gap size={space.xl} />
          <Txt v="kicker">{t('v2.avatar.pattern')}</Txt>
          <Gap size={space.sm} />
          <Row gap={12}>
            {Array.from({ length: AVATAR_PATTERNS }, (_, p) => (
              <Pressable key={p} onPress={() => setPattern(p)} accessibilityRole="radio" aria-checked={p === pattern} style={[styles.patBtn, p === pattern && { borderColor: colors.ink }]}>
                <Avatar name={shownName ?? 'A'} color={color} pattern={p} size={54} />
              </Pressable>
            ))}
          </Row>
        </>
      )}
    </Screen>
  );
}

function Choice({ on, locked, label, onPress, children }: { on: boolean; locked?: boolean; label: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" aria-checked={on} aria-disabled={locked} accessibilityLabel={label} style={[styles.choice, on && styles.choiceOn]}>
      <View style={locked ? { opacity: 0.45 } : undefined}>{children}</View>
      {locked && (
        <View style={styles.lock}>
          <Icon name="lock" size={11} strokeWidth={2.4} color={colors.surface} />
        </View>
      )}
      <Txt v="caption" center color={on ? colors.ink : colors.ink2} style={{ fontSize: 11, marginTop: 4 }} numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  input: { height: 54, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.semi, fontSize: 16, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choice: { width: 72, alignItems: 'center', paddingVertical: 6, borderRadius: 14, borderWidth: 2, borderColor: 'transparent' },
  choiceOn: { borderColor: colors.ink, backgroundColor: colors.surface },
  lock: { position: 'absolute', right: 6, top: 2, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: colors.ink },
  swatchOn: { borderWidth: 4, borderColor: colors.bg, outlineWidth: 2, outlineColor: colors.ink, outlineStyle: 'solid' },
  patBtn: { borderRadius: 40, padding: 3, borderWidth: 2, borderColor: 'transparent' },
});
