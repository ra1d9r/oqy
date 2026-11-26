import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, useLoad } from '../../../src/data/api';
import type { Book } from '../../../src/data/schema';
import { useStore } from '../../../src/data/store';
import { colors, spacing } from '../../../src/theme';
import { BookCard, formatMb } from '../../../src/ui/BookCard';
import { Card } from '../../../src/ui/Card';
import { Chip } from '../../../src/ui/Chip';
import { ProgressBar } from '../../../src/ui/ProgressBar';
import { Screen } from '../../../src/ui/Screen';
import { StateView } from '../../../src/ui/StateView';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

type Filter = 'all' | 'reading' | 'downloaded';
const FILTERS: { id: Filter; title: string }[] = [
  { id: 'all', title: 'Все книги' },
  { id: 'reading', title: 'Читаю' },
  { id: 'downloaded', title: 'Скачано' },
];

/** Figma 07 · Библиотека (24:18536). */
export default function Library() {
  const router = useRouter();
  const { downloads, progress, online, download } = useStore();
  const books = useLoad(api.books, []);
  const [filter, setFilter] = useState<Filter>('all');

  const current = progress['book-city'];
  const shown = (list: Book[]) =>
    list.filter((b) => (filter === 'downloaded' ? downloads.includes(b.id) : filter === 'reading' ? (progress[b.id]?.percent ?? 0) > 0 : true));
  const downloadedSize = books.status === 'ready' ? books.data.filter((b) => downloads.includes(b.id)).reduce((s, b) => s + b.size_mb, 0) : 0;

  return (
    <Screen
      background={colors.bgSurface}
      topBar={<TopBar title="Книжная полка" right={{ kind: 'icon', icon: 'iconDownload', label: 'Управлять загрузками', href: '/library/downloads' }} />}
    >
      <View style={{ gap: spacing.xs }}>
        <Txt variant="displayL" accessibilityRole="header">
          Ещё одну главу?
        </Txt>
        <Txt variant="bodyM">Истории, после которых смотришь иначе.</Txt>
      </View>

      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        {FILTERS.map((f) => (
          <Chip key={f.id} title={f.title} selected={filter === f.id} onPress={() => setFilter(f.id)} />
        ))}
      </View>

      <Txt variant="displayM" accessibilityRole="header">
        На твоей полке
      </Txt>

      {current && filter !== 'downloaded' ? (
        <Card
          tone="lilac"
          onPress={() => router.navigate('/library/roadmap')}
          label={`Продолжить чтение: Сад на крыше, ${current.percent}% прочитано, осталось ${current.minutes_left} минуты`}
          style={{ minHeight: 108, justifyContent: 'center' }}
        >
          <View style={{ gap: spacing.xs, maxWidth: 260 }}>
            <Txt variant="kicker">Продолжить чтение</Txt>
            <Txt variant="displayM">Сад на крыше</Txt>
            <ProgressBar percent={current.percent} height={10} fill={colors.lilac} track={colors.bgSunken} label={`Прочитано ${current.percent}%`} />
            <Txt variant="caption">{`${current.percent}% прочитано  ·  осталось ${current.minutes_left} мин`}</Txt>
          </View>
        </Card>
      ) : null}

      {books.status === 'loading' ? <StateView kind="loading" /> : null}
      {books.status === 'error' ? <StateView kind={books.offline ? 'offline' : 'error'} action={{ title: 'Повторить', onPress: books.retry }} /> : null}
      {books.status === 'ready' && shown(books.data).length === 0 ? (
        <StateView
          kind="empty"
          title={filter === 'downloaded' ? 'Пока ничего не скачано' : 'Ты ещё ничего не читаешь'}
          text={filter === 'downloaded' ? 'Скачай книгу, чтобы читать без сети.' : 'Открой любую книгу — она появится здесь.'}
          action={{ title: 'Все книги', onPress: () => setFilter('all') }}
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
        label={`С собой, даже без сети. Скачано материалов: ${downloads.length}. Управлять загрузками`}
      >
        <Txt variant="labelL">С собой, даже без сети</Txt>
        <Txt variant="bodyM">{`${downloads.length} ${plural(downloads.length)} скачаны · ${formatMb(Math.round(downloadedSize * 10) / 10)}`}</Txt>
        <Txt variant="labelM">Управлять загрузками  →</Txt>
      </Card>
    </Screen>
  );
}

function plural(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'материал';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'материала';
  return 'материалов';
}
