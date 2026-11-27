import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { Platform, StyleSheet, TextInput } from 'react-native';
import { encodeResultCard, isClassCode, localDay, resultCardOf } from '@orleu/core';
import { apiBaseUrl } from '../src/api/http';
import { joinClass, leaveClass, loadClassTasks, type ClassOutcome } from '../src/api/classroom';
import { studentClassRow } from '../src/logic/stats';
import { useApp } from '../src/state/AppState';
import { deviceStore } from '../src/storage/device';
import type { StoredClass } from '../src/storage/appStore';
import { ClassTasks } from '../src/ui/ClassTasks';
import { QrCode } from '../src/ui/QrCode';
import { Box, Button, Gap, Header, Loading, Notice, Screen, Txt, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';
import { fonts } from '../src/ui/theme';

const ERRORS = {
  invalid: 'v2.class.errInvalid',
  not_found: 'v2.class.errNotFound',
  offline: 'v2.class.errOffline',
  busy: 'v2.class.errBusy',
  denied: 'v2.class.errOther',
  error: 'v2.class.errOther',
} as const;

/**
 * The student's side of the teacher's class: type the code from the teacher
 * to join, or leave. The teacher then sees levels, activity and weak topics
 * (the class view on the server), never the answers.
 */
export default function SchoolClass() {
  const { ready, user, pack, log, reviews, t } = useApp();
  const [qr, setQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mine, setMine] = useState<StoredClass | null | undefined>(undefined);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<keyof typeof ERRORS | null>(null);
  const [left, setLeft] = useState(false);

  useEffect(() => {
    void (async () => {
      const local = await deviceStore.loadClass();
      setMine(local);
      if (local) return;
      // This device never joined, but the student may be in a class (another phone, a new login): ask the server.
      const out = await loadClassTasks(deviceStore);
      if (out.status === 'ok' && out.value.code) {
        const found = { code: out.value.code, name: out.value.name };
        await deviceStore.saveClass(found);
        setMine(found);
      }
    })();
  }, []);

  if (!ready || mine === undefined) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;

  const run = async <T,>(job: () => Promise<ClassOutcome<T>>, done: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    const out = await job();
    if (out.status === 'ok') await done();
    else setProblem(out.status);
    setBusy(false);
  };

  /** The link the teacher's camera opens: the card is after «#», which a browser never sends to a server. */
  const cardLink = (classCode: string) => {
    const row = studentClassRow(log, reviews, pack, user.name ?? null);
    const base = Platform.OS === 'web' && typeof location !== 'undefined' ? location.origin : apiBaseUrl();
    return `${base.replace(/\/+$/, '')}/teacher#r=${encodeResultCard(resultCardOf(row, classCode, localDay(new Date())))}`;
  };

  return (
    <Screen header={<Header title={t('v2.class.title')} onBack={goBack} />}>
      {mine ? (
        <>
          <Box tint="sky">
            <Txt v="label">{t('v2.class.joined', { name: mine.name })}</Txt>
            <Txt v="small" style={{ marginTop: 4 }}>
              {t('v2.class.joinedNote')}
            </Txt>
          </Box>
          <Gap size={space.lg} />
          <ClassTasks />
          <Gap size={space.lg} />
          {qr ? (
            <>
              <Txt v="kicker">{t('v2.class.qrTitle')}</Txt>
              <Gap size={space.sm} />
              <QrCode text={cardLink(mine.code)} label={t('v2.class.qrLabel')} size={300} />
              <Txt v="small" style={{ marginTop: space.sm }}>
                {t('v2.class.qrNote')}
              </Txt>
              <Gap size={space.sm} />
              <Button
                small
                kind="secondary"
                title={copied ? t('v2.class.qrCopied') : t('v2.class.qrCopy')}
                onPress={async () => {
                  try {
                    await navigator.clipboard.writeText(cardLink(mine.code));
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              />
              <Gap size={space.sm} />
              <Button kind="ghost" title={t('v2.class.qrHide')} onPress={() => setQr(false)} />
            </>
          ) : (
            <Button title={t('v2.class.qrShow')} onPress={() => setQr(true)} />
          )}
          <Gap size={space.lg} />
          <Button
            kind="secondary"
            title={t('v2.class.leave')}
            disabled={busy}
            onPress={() =>
              run(
                () => leaveClass(deviceStore),
                async () => {
                  setMine(null);
                  setLeft(true);
                },
              )
            }
          />
        </>
      ) : (
        <>
          {left && (
            <>
              <Notice tone="good" text={t('v2.class.left')} />
              <Gap size={space.lg} />
            </>
          )}
          <Txt>{t('v2.class.lead')}</Txt>
          <Gap size={space.lg} />
          <Txt v="kicker">{t('v2.class.codeLabel')}</Txt>
          <Gap size={space.sm} />
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={(x) => setCode(x.toUpperCase())}
            maxLength={12}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder={t('v2.class.codePlaceholder')}
            placeholderTextColor={colors.ink3}
            accessibilityLabel={t('v2.class.codeLabel')}
          />
          <Gap size={space.md} />
          {problem && (
            <>
              <Notice tone="warn" text={t(ERRORS[problem])} />
              <Gap size={space.md} />
            </>
          )}
          <Button
            title={t('v2.class.join')}
            disabled={busy || !isClassCode(code)}
            onPress={() =>
              run(
                () => joinClass(deviceStore, code),
                async () => {
                  setMine(await deviceStore.loadClass());
                  setLeft(false);
                },
              )
            }
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { height: 58, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.extra, fontSize: 22, letterSpacing: 3, color: colors.ink },
});
