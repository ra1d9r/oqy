import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, useLoad } from '../../../src/data/api';
import type { Book } from '../../../src/data/schema';
import { useStore } from '../../../src/data/store';
import { colors, spacing } from '../../../src/theme';
import { BookCard } from '../../../src/ui/BookCard';
import { Card } from '../../../src/ui/Card';
import { Chip } from '../../../src/ui/Chip';
import { ProgressBar } from '../../../src/ui/ProgressBar';
import { Screen } from '../../../src/ui/Screen';
import { StateView } from '../../../src/ui/StateView';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';
import { formatSize, useT } from '../../../src/ui/useT';

type Filter = 'all' | 'reading' | 'downloaded';
const FILTERS = [
  { id: 'all', title: 'ui.library.all' },
  { id: 'reading', title: 'ui.library.reading' },
  { id: 'downloaded', title: 'ui.library.downloaded' },
] as const satisfies readonly { id: Filter; title: string }[];

/** Figma 07 · Библиотека (24:18536). */
export default function Library() {
  const router = useRouter();
  const { downloads, progress, online, download } = useStore();
  const t = useT();
  const books = useLoad(() => api.books(t.lang), [t.lang]);
  const [filter, setFilter] = useState<Filter>('all');

  const current = progress['book-city'];
  const shown = (list: Book[]) =>
    list.filter((b) => (filter === 'downloaded' ? downloads.includes(b.id) : filter === 'reading' ? (progress[b.id]?.percent ?? 0) > 0 : true));
  const downloadedSize = books.status === 'ready' ? books.data.filter((b) => downloads.includes(b.id)).reduce((s, b) => s + b.size_mb, 0) : 0;

  return (
    <Screen
      background={colors.bgSurface}
      topBar={<TopBar title={t('ui.library.kicker')} right={{ kind: 'icon', icon: 'iconDownload', label: t('ui.a11y.manageDownloads'), href: '/library/downloads' }} />}
    >
      <View style={{ gap: spacing.xs }}>
        <Txt variant="displayL" accessibilityRole="header">
          {t('ui.library.title')}
        </Txt>
        <Txt variant="bodyM">{t('ui.library.subtitle')}</Txt>
      </View>

      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        {FILTERS.map((f) => (
          <Chip key={f.id} title={t(f.title)} selected={filter === f.id} onPress={() => setFilter(f.id)} />
        ))}
      </View>

      <Txt variant="displayM" accessibilityRole="header">
        {t('ui.library.onShelf')}
      </Txt>

      {current && filter !== 'downloaded' ? (
        <Card
          tone="lilac"
          onPress={() => router.navigate('/library/roadmap')}
          label={t('ui.library.continueA11y', { title: 'Сад на крыше', p: current.percent, m: current.minutes_left })}
          style={{ minHeight: 108, justifyContent: 'center' }}
        >
          <View style={{ gap: spacing.xs, maxWidth: 260 }}>
            <Txt variant="kicker">{t('ui.library.continue')}</Txt>
            <Txt variant="displayM">Сад на крыше</Txt>
            <ProgressBar percent={current.percent} height={10} fill={colors.lilac} track={colors.bgSunken} label={t('ui.library.readA11y', { p: current.percent })} />
            <Txt variant="caption">{t('ui.library.readLeft', { p: current.percent, m: current.minutes_left })}</Txt>
          </View>
        </Card>
      ) : null}

      {books.status === 'loading' ? <StateView kind="loading" /> : null}
      {books.status === 'error' ? <StateView kind={books.offline ? 'offline' : 'error'} action={{ title: t('ui.common.retry'), onPress: books.retry }} /> : null}
      {books.status === 'ready' && shown(books.data).length === 0 ? (
        <StateView
          kind="empty"
          title={t(filter === 'downloaded' ? 'ui.library.emptyDownloaded' : 'ui.library.emptyReading')}
          text={t(filter === 'downloaded' ? 'ui.library.emptyDownloadedText' : 'ui.library.emptyReadingText')}
          action={{ title: t('ui.library.all'), onPress: () => setFilter('all') }}
        />
      ) : null}
      {books.status === 'ready' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg }}>
          {shown(books.data).map((book) => (
            <View key={book.id} style={{ flexBasis: '45%', flexGrow: 1 }}>
              <BookCard
                book={book}
                downloaded={downloads.includes(book.id)}
                online={online}
                onOpen={() => router.navigate({ pathname: '/library/book/[id]', params: { id: book.id } })}
                onDownload={() => download(book.id)}
              />
            </View>
          ))}
        </View>
      ) : null}

      <Card
        tone="sky"
        corner="md"
        raised={false}
        padding={spacing.md}
        style={{ gap: spacing.xs }}
        onPress={() => router.navigate('/library/downloads')}
        role="link"
        label={t('ui.library.offlineA11y', { n: downloads.length })}
      >
        <Txt variant="labelL">{t('ui.library.offlineTitle')}</Txt>
        <Txt variant="bodyM">{t.plural('ui.library.offlineCount', downloads.length, { size: formatSize(t, downloadedSize) })}</Txt>
        <Txt variant="labelM">{t('ui.library.manage')}</Txt>
      </Card>
    </Screen>
  );
}

