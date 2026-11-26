import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, bookById, useLoad } from '../../../../src/data/api';
import { useStore } from '../../../../src/data/store';
import { colors, radius, screenPadding, spacing, stroke } from '../../../../src/theme';
import { Button } from '../../../../src/ui/Button';
import { Chip } from '../../../../src/ui/Chip';
import { ProgressBar } from '../../../../src/ui/ProgressBar';
import { StateView } from '../../../../src/ui/StateView';
import { Tappable } from '../../../../src/ui/Tappable';
import { TopBar } from '../../../../src/ui/TopBar';
import { Txt } from '../../../../src/ui/Txt';
import { useT } from '../../../../src/ui/useT';

const SIZES = [
  { title: 'Аа', scale: 0.9 },
  { title: 'Аа+', scale: 1 },
  { title: 'Аа++', scale: 1.2 },
];
const WORDS_PER_MINUTE = 120;

/** Book reader (not in Figma): text, «Аа» size, progress, bookmark. Downloaded books open offline. */
export default function Reader() {
  const router = useRouter();
  const p = useLocalSearchParams<{ id: string; chapter?: string }>();
  const store = useStore();
  const t = useT();
  const downloaded = store.downloads.includes(p.id);
  const book = useLoad(() => api.book(p.id, { online: store.online, downloaded, lang: t.lang }), [p.id, store.online, downloaded, t.lang]);
  const saved = store.progress[p.id];
  const [chapterId, setChapterId] = useState(p.chapter ?? saved?.chapter_id);
  const [sizesOpen, setSizesOpen] = useState(false);
  const [percent, setPercent] = useState(saved?.chapter_id === chapterId ? (saved?.percent ?? 0) : 0);
  const lastSaved = useRef(percent);
  const title = bookById(p.id)?.title ?? t('ui.reader.book');

  const topBar = <TopBar left="back" title={title} />;

  if (book.status !== 'ready') {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bgSurfaceWarm }}>
        {topBar}
        <View style={{ padding: screenPadding }}>
          {book.status === 'loading' ? (
            <StateView kind="loading" />
          ) : book.offline ? (
            <StateView
              kind="offline"
              text={t('ui.reader.offlineText')}
              action={{ title: t('ui.reader.downloadedBooks'), onPress: () => router.replace('/library/downloads') }}
            />
          ) : (
            <StateView kind="error" title={t('ui.reader.error')} action={{ title: t('ui.common.retry'), onPress: book.retry }} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const chapters = book.data.chapters;
  const index = Math.max(0, chapters.findIndex((c) => c.id === chapterId));
  const chapter = chapters[index]!;
  const words = chapter.paragraphs.join(' ').split(/\s+/).length;
  const minutesLeft = Math.max(1, Math.ceil(((100 - percent) / 100) * (words / WORDS_PER_MINUTE)));
  const marked = saved?.chapter_id === chapter.id && saved.bookmark_paragraph !== null;
  const scale = store.profile.font_scale;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const max = Math.max(1, contentSize.height - layoutMeasurement.height);
    const next = Math.min(100, Math.round((contentOffset.y / max) * 100));
    if (next > percent) setPercent(next);
    if (next - lastSaved.current >= 10 || next === 100) {
      lastSaved.current = next;
      store.setProgress(p.id, { chapter_id: chapter.id, percent: next, minutes_left: minutesLeft });
    }
  };

  const openChapter = (id: string) => {
    setChapterId(id);
    setPercent(0);
    lastSaved.current = 0;
    store.setProgress(p.id, { chapter_id: id, percent: 0 });
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bgSurfaceWarm }}>
      {topBar}
      <View style={{ paddingHorizontal: screenPadding, gap: spacing.sm, paddingBottom: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Txt variant="caption" style={{ flex: 1 }}>
            {t('ui.library.readLeft', { p: percent, m: minutesLeft })}
          </Txt>
          <Tappable label={t(marked ? 'ui.reader.bookmarkRemove' : 'ui.reader.bookmarkAdd')} onPress={() => store.setProgress(p.id, { chapter_id: chapter.id, bookmark_paragraph: marked ? null : 0 })} style={pill(marked)}>
            <Txt variant="labelM">{`${marked ? '★' : '☆'} ${t('ui.reader.bookmark')}`}</Txt>
          </Tappable>
          <Tappable label={t('ui.task.textSize')} accessibilityState={{ expanded: sizesOpen }} onPress={() => setSizesOpen((o) => !o)} style={pill(sizesOpen)}>
            <Txt variant="labelL">Аа</Txt>
          </Tappable>
        </View>
        {sizesOpen ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {SIZES.map((s) => (
              <Chip key={s.title} title={s.title} selected={scale === s.scale} onPress={() => store.updateProfile({ font_scale: s.scale })} />
            ))}
          </View>
        ) : null}
        <ProgressBar percent={percent} height={10} fill={colors.lilac} track={colors.bgSunken} label={t('ui.library.readA11y', { p: percent })} />
      </View>

      <ScrollView onScroll={onScroll} scrollEventThrottle={100} contentContainerStyle={{ padding: screenPadding, paddingTop: spacing.md, gap: spacing.lg }}>
        <Txt variant="kicker">
          {t('ui.reader.chapter', { i: index + 1, n: chapters.length })}
        </Txt>
        <Txt variant="displayL" accessibilityRole="header">
          {chapter.title}
        </Txt>
        {chapter.paragraphs.map((text, i) => (
          <Txt key={i} variant="bodyReading" scale={scale}>
            {text}
          </Txt>
        ))}
        {chapters[index + 1] ? (
          <Button title={t('ui.reader.nextChapter', { title: chapters[index + 1]!.title })} onPress={() => openChapter(chapters[index + 1]!.id)} />
        ) : (
          <Button title={t('ui.reader.finished')} variant="sun" onPress={() => router.navigate('/library')} />
        )}
        {downloaded ? null : (
          <Txt variant="caption" color={colors.textSecondary} align="center">
            {t('ui.reader.downloadHint')}
          </Txt>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const pill = (on: boolean) => ({
  paddingHorizontal: spacing.md,
  justifyContent: 'center' as const,
  alignItems: 'center' as const,
  borderRadius: radius.full,
  borderWidth: stroke,
  borderColor: colors.borderStrong,
  backgroundColor: on ? colors.lavender : colors.bgSurface,
});
