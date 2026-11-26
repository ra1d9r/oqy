import { View } from 'react-native';
import type { Book } from '../data/schema';
import { colors, spacing } from '../theme';
import { Card } from './Card';
import { Detective, Reading } from './illustrations';
import { Tappable } from './Tappable';
import { Txt } from './Txt';

type Props = {
  book: Book;
  downloaded: boolean;
  online: boolean;
  onOpen: () => void;
  onDownload: () => void;
};

const formatMb = (mb: number) => `${mb.toString().replace('.', ',')} МБ`;

/** «Книга · …» (Figma 07): cover card 176 pt, meta caption, download status. */
export function BookCard({ book, downloaded, online, onOpen, onDownload }: Props) {
  const available = downloaded || online;
  return (
    <View style={{ flex: 1, gap: spacing.sm }}>
      <Card
        tone={book.tone}
        padding={spacing.md}
        style={{ height: 176, gap: spacing.xs }}
        onPress={onOpen}
        label={`${book.title}. ${book.meta}. ${downloaded ? 'Скачано' : available ? 'Открыть онлайн' : 'Нужна сеть'}`}
      >
        <Txt variant="kicker">{book.kicker}</Txt>
        <Txt variant="displayM" numberOfLines={2}>
          {book.title}
        </Txt>
        <View style={{ marginTop: 'auto' }}>
          {book.cover === 'reading' ? (
            <Reading width={74} style={{ transform: [{ rotate: '6deg' }], marginLeft: 8 }} />
          ) : (
            <Detective width={74} style={{ transform: [{ rotate: '-6deg' }] }} />
          )}
        </View>
      </Card>
      <Txt variant="caption">{book.meta}</Txt>
      {downloaded ? (
        <Txt variant="labelM" color={colors.success}>
          ↓  Скачано
        </Txt>
      ) : online ? (
        <Tappable label={`Скачать «${book.title}», ${formatMb(book.size_mb)}`} onPress={onDownload} style={{ minHeight: 18, justifyContent: 'center' }} hitSlop={12}>
          <Txt variant="labelM">↓  Скачать · {formatMb(book.size_mb)}</Txt>
        </Tappable>
      ) : (
        <Txt variant="labelM" color={colors.textSecondary}>
          Нужна сеть
        </Txt>
      )}
    </View>
  );
}

export { formatMb };
