import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import type { MessageKey } from '../i18n';
import { Box, Button, Gap, Txt, space } from './kit';
import { fonts } from './theme';

type T = (k: MessageKey, p?: Record<string, string | number>) => string;

/** The clipboard on the web; on the phone the share sheet is the way to put text somewhere. */
async function copyText(text: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  try {
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}

/**
 * A recovery code, shown once: big enough to write down, a copy button, and a
 * plain word about why it matters (no email is ever sent). `onDone` is the
 * person saying they have it; the screen does not go on before that.
 */
export function RecoveryCode({ code, t, intro, onDone, doneLabel }: { code: string; t: T; intro?: string; onDone?: () => void; doneLabel?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View>
      <Txt v="kicker">{t('v2.recovery.title')}</Txt>
      {intro ? (
        <Txt v="small" style={{ marginTop: 4 }}>
          {intro}
        </Txt>
      ) : null}
      <Gap size={space.sm} />
      <Box tint="sun" style={{ alignItems: 'center' }}>
        <Txt v="d3" style={{ letterSpacing: 2, textAlign: 'center', fontFamily: fonts.extra }}>
          {code}
        </Txt>
      </Box>
      <Txt v="small" style={{ marginTop: space.sm }}>
        {t('v2.recovery.warn')}
      </Txt>
      <Gap size={space.sm} />
      <Button small kind="secondary" title={copied ? t('v2.recovery.copied') : t('v2.recovery.copy')} onPress={async () => setCopied(await copyText(code))} />
      {onDone && (
        <>
          <Gap size={space.md} />
          <Button title={doneLabel ?? t('v2.recovery.saved')} onPress={onDone} />
        </>
      )}
    </View>
  );
}

