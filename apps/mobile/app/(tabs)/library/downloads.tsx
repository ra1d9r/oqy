import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, useLoad } from '../../../src/data/api';
import type { Book } from '../../../src/data/schema';
import { useStore } from '../../../src/data/store';
import { colors, spacing } from '../../../src/theme';
import { formatMb } from '../../../src/ui/BookCard';
import { Button } from '../../../src/ui/Button';
import { Card } from '../../../src/ui/Card';
import { Detective, Reading } from '../../../src/ui/illustrations';
import { Screen } from '../../../src/ui/Screen';
import { Sheet } from '../../../src/ui/Sheet';
import { StateView } from '../../../src/ui/StateView';
import { Tappable } from '../../../src/ui/Tappable';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

/** Downloads manager (not in Figma): what is saved, its size, remove. */
export default function Downloads() {
  const router = useRouter();
  const { downloads, removeDownload, download, online } = useStore();
  const books = useLoad(api.books, []);
  const [toRemove, setToRemove] = useState<Book | null>(null);

  const saved = books.status === 'ready' ? books.data.filter((b) => downloads.includes(b.id)) : [];
  const others = books.status === 'ready' ? books.data.filter((b) => !downloads.includes(b.id)) : [];
  const size = Math.round(saved.reduce((s, b) => s + b.size_mb, 0) * 10) / 10;

  return (
    <Screen topBar={<TopBar left="back" title="Загрузки" />}>
      <View style={{ gap: spacing.xs }}>
        <Txt variant="displayL" accessibilityRole="header">
          С собой, даже без сети
        </Txt>
        <Txt variant="bodyM">{`Скачано: ${saved.length} · ${formatMb(size)}`}</Txt>
      </View>

      {online ? null : (
        <Card tone="sky" corner="md" raised={false} padding={spacing.md}>
          <Txt variant="labelM">↓  Ты офлайн. Скачанное открывается, новое скачаем, когда появится сеть.</Txt>
        </Card>
      )}

      {books.status === 'loading' ? <StateView kind="loading" /> : null}
      {books.status === 'error' ? <StateView kind="error" action={{ title: 'Повторить', onPress: books.retry }} /> : null}
      {books.status === 'ready' && saved.length === 0 ? (
        <StateView kind="empty" title="Пока ничего не скачано" text="Скачай книгу, и она откроется без интернета." />
      ) : null}

      {saved.map((book) => (
        <Card key={book.id} tone={book.tone} padding={spacing.md} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          {book.cover === 'reading' ? <Reading width={52} /> : <Detective width={52} />}
          <Tappable
            label={`Открыть «${book.title}»`}
            onPress={() => router.navigate({ pathname: '/library/book/[id]', params: { id: book.id } })}
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <Txt variant="labelL">{book.title}</Txt>
            <Txt variant="caption">{`${book.meta} · ${formatMb(book.size_mb)}`}</Txt>
          </Tappable>
          <Tappable
            label={`Удалить «${book.title}» с телефона`}
            onPress={() => setToRemove(book)}
            style={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm }}
          >
            <Txt variant="labelM" color={colors.danger}>
              Удалить
            </Txt>
          </Tappable>
        </Card>
      ))}

      {others.length > 0 ? (
        <>
          <Txt variant="displayM" accessibilityRole="header">
            Можно скачать
          </Txt>
          {others.map((book) => (
            <Card key={book.id} padding={spacing.md} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Txt variant="labelL">{book.title}</Txt>
                <Txt variant="caption">{`${book.meta} · ${formatMb(book.size_mb)}`}</Txt>
              </View>
              <Button title={online ? 'Скачать' : 'Нужна сеть'} disabled={!online} onPress={() => download(book.id)} variant="secondary" label={`Скачать «${book.title}»`} style={{ alignSelf: 'center', height: 44 }} />
            </Card>
          ))}
        </>
      ) : null}

      <Sheet visible={!!toRemove} onClose={() => setToRemove(null)} closeTitle="Оставить">
        {toRemove ? (
          <>
            <Txt variant="displayL">Удалить «{toRemove.title}»?</Txt>
            <Txt variant="bodyM">
              {`Освободится ${formatMb(toRemove.size_mb)}. Прогресс чтения сохранится, а книгу можно скачать снова, когда будет сеть.`}
            </Txt>
            <Button
              title="Удалить с телефона"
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
