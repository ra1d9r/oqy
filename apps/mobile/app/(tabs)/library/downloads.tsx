import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, useLoad } from '../../../src/data/api';
import type { Book } from '../../../src/data/schema';
import { useStore } from '../../../src/data/store';
import { colors, spacing } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Card } from '../../../src/ui/Card';
import { Detective, Reading } from '../../../src/ui/illustrations';
import { Screen } from '../../../src/ui/Screen';
import { Sheet } from '../../../src/ui/Sheet';
import { StateView } from '../../../src/ui/StateView';
import { Tappable } from '../../../src/ui/Tappable';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';
import { formatSize, useT } from '../../../src/ui/useT';

/** Downloads manager (not in Figma): what is saved, its size, remove. */
export default function Downloads() {
  const router = useRouter();
  const { downloads, removeDownload, download, online } = useStore();
  const t = useT();
  const books = useLoad(() => api.books(t.lang), [t.lang]);
  const [toRemove, setToRemove] = useState<Book | null>(null);

  const saved = books.status === 'ready' ? books.data.filter((b) => downloads.includes(b.id)) : [];
  const others = books.status === 'ready' ? books.data.filter((b) => !downloads.includes(b.id)) : [];
  const size = Math.round(saved.reduce((s, b) => s + b.size_mb, 0) * 10) / 10;

  return (
    <Screen topBar={<TopBar left="back" title={t('ui.downloads.kicker')} />}>
      <View style={{ gap: spacing.xs }}>
        <Txt variant="displayL" accessibilityRole="header">
          {t('ui.library.offlineTitle')}
        </Txt>
        <Txt variant="bodyM">{t('ui.downloads.count', { n: saved.length, size: formatSize(t, size) })}</Txt>
      </View>

      {online ? null : (
        <Card tone="sky" corner="md" raised={false} padding={spacing.md}>
          <Txt variant="labelM">{t('ui.downloads.offline')}</Txt>
        </Card>
      )}

      {books.status === 'loading' ? <StateView kind="loading" /> : null}
      {books.status === 'error' ? <StateView kind="error" action={{ title: t('ui.common.retry'), onPress: books.retry }} /> : null}
      {books.status === 'ready' && saved.length === 0 ? (
        <StateView kind="empty" title={t('ui.library.emptyDownloaded')} text={t('ui.downloads.emptyText')} />
      ) : null}

      {saved.map((book) => (
        <Card key={book.id} tone={book.tone} padding={spacing.md} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          {book.cover === 'reading' ? <Reading width={52} /> : <Detective width={52} />}
          <Tappable
            label={t('ui.downloads.open', { title: book.title })}
            onPress={() => router.navigate({ pathname: '/library/book/[id]', params: { id: book.id } })}
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <Txt variant="labelL">{book.title}</Txt>
            <Txt variant="caption">{`${book.meta} · ${formatSize(t, book.size_mb)}`}</Txt>
          </Tappable>
          <Tappable
            label={t('ui.downloads.removeA11y', { title: book.title })}
            onPress={() => setToRemove(book)}
            style={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm }}
          >
            <Txt variant="labelM" color={colors.danger}>
              {t('ui.downloads.remove')}
            </Txt>
          </Tappable>
        </Card>
      ))}

      {others.length > 0 ? (
        <>
          <Txt variant="displayM" accessibilityRole="header">
            {t('ui.downloads.available')}
          </Txt>
          {others.map((book) => (
            <Card key={book.id} padding={spacing.md} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Txt variant="labelL">{book.title}</Txt>
                <Txt variant="caption">{`${book.meta} · ${formatSize(t, book.size_mb)}`}</Txt>
              </View>
              <Button title={online ? t('ui.downloads.download') : t('ui.common.needNetwork')} disabled={!online} onPress={() => download(book.id)} variant="secondary" label={t('ui.downloads.downloadA11y', { title: book.title })} style={{ alignSelf: 'center', height: 44 }} />
            </Card>
          ))}
        </>
      ) : null}

      <Sheet visible={!!toRemove} onClose={() => setToRemove(null)} closeTitle={t('ui.downloads.keep')}>
        {toRemove ? (
          <>
            <Txt variant="displayL">{t('ui.downloads.confirmTitle', { title: toRemove.title })}</Txt>
            <Txt variant="bodyM">
              {t('ui.downloads.confirmText', { size: formatSize(t, toRemove.size_mb) })}
            </Txt>
            <Button
              title={t('ui.downloads.confirm')}
              variant="secondary"
              onPress={() => {
                removeDownload(toRemove.id);
                setToRemove(null);
              }}
            />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
