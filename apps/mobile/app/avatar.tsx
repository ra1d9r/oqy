import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useApp } from '../src/state/AppState';
import type { StudentUser } from '../src/storage/appStore';
import { AVATAR_COLORS, AVATAR_PATTERNS, Avatar, Button, Gap, Header, Loading, Row, Screen, Txt, colors, space } from '../src/ui/kit';
import { fonts } from '../src/ui/theme';

/** Avatar editor: the name gives the letter; colour and pattern from a fixed set. No photos. */
export default function AvatarEditor() {
  const { ready, user } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  // Mounted only once the user is read, so the fields start from the saved values.
  return <Editor user={user} />;
}

function Editor({ user }: { user: StudentUser }) {
  const { t, updateUser } = useApp();
  const [name, setName] = useState(user.name ?? '');
  const [color, setColor] = useState<string>(user.avatar?.color ?? AVATAR_COLORS[0]);
  const [pattern, setPattern] = useState(user.avatar?.pattern ?? 0);

  const save = async () => {
    await updateUser({ name: name.trim() || user.name, avatar: { color, pattern } });
    router.back();
  };

  return (
    <Screen header={<Header title={t('v2.avatar.title')} onBack={() => router.back()} />} footer={<Button title={t('v2.common.save')} disabled={!name.trim()} onPress={save} />}>
      <View style={{ alignItems: 'center', marginTop: space.sm }}>
        <Avatar name={name.trim() || null} color={color} pattern={pattern} size={132} />
      </View>
      <Gap size={space.xxl} />
      <Txt v="kicker">{t('v2.account.name')}</Txt>
      <Gap size={space.sm} />
      <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={60} accessibilityLabel={t('v2.account.name')} />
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { height: 54, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.semi, fontSize: 16, color: colors.ink },
  swatch: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: colors.ink },
  swatchOn: { borderWidth: 4, borderColor: colors.bg, outlineWidth: 2, outlineColor: colors.ink, outlineStyle: 'solid' },
  patBtn: { borderRadius: 40, padding: 3, borderWidth: 2, borderColor: 'transparent' },
});
