import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Animated, Easing, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ModuleName } from '@orleu/core';
import { textbookFor } from '../../src/content/bundled';
import { routeView } from '../../src/logic/routes';
import { studentKnowledge } from '../../src/logic/stats';
import { useApp } from '../../src/state/AppState';
import { ChoiceDecks, type Coin } from '../../src/ui/ChoiceDecks';
import { Icon } from '../../src/ui/Icon';
import { Box, Button, Gap, Row, Tile, Txt, colors, space } from '../../src/ui/kit';
import { useReducedMotion } from '../../src/ui/motion';
import { routeColors } from '../../src/ui/theme';

const NATIVE = Platform.OS !== 'web';
type Choice = 'route' | 'book';

/**
 * «Обучение»: the fork between practice and theory (stage 10). Two decks —
 * the route with tasks on the left, the textbook on the right. The first press
 * chooses a deck and shows its summary right below (the overall score and the
 * steps passed, or the topics read in each subject); a second press on the
 * chosen deck, or «Открыть», goes in.
 */
export default function Paths() {
  const { log, reviews, pack, lang, t, lessonsRead } = useApp();
  const [chosen, setChosen] = useState<Choice | null>(null);
  const reduce = useReducedMotion();
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!chosen) return;
    appear.setValue(reduce ? 1 : 0);
    if (!reduce) Animated.timing(appear, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [chosen, appear, reduce]);

  const views = { reading: routeView('reading', lang, log), math: routeView('math', lang, log) };
  const stepsDone = views.reading.done + views.math.done;
  const stepsTotal = views.reading.states.length + views.math.states.length;
  // The coins on the deck: the chapter the student is in (reading first, then maths).
  const at = views.reading.current ?? views.math.current;
  const atView = views.reading.current ? views.reading : views.math;
  const coins: Coin[] = (at ? atView.states.filter((s) => s.chapterIndex === at.chapterIndex) : atView.states.slice(-3)).map((s) => (s.status === 'done' ? 'done' : s.status === 'current' ? 'current' : 'locked'));
  const score = studentKnowledge(log, reviews, pack).overall.rate;
  const read = (module: ModuleName) => ({ n: textbookFor(module, lang).lessons.filter((l) => lessonsRead.includes(`${module}:${l.stepId}`)).length, total: textbookFor(module, lang).lessons.length });
  // «Continue»: the same step Home offers — a started attempt first, else reading, else maths.
  const next = [{ module: 'reading' as const, view: views.reading }, { module: 'math' as const, view: views.math }];
  const pick = next.find((v) => (v.view.current?.answered ?? 0) > 0) ?? next.find((v) => v.view.current);
  const lessons = textbookFor('reading', lang).lessons.length + textbookFor('math', lang).lessons.length;

  const open = (c: Choice) => router.push({ pathname: '/routes', params: { view: c } });
  const press = (c: Choice) => (chosen === c ? open(c) : setChosen(c));

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Txt v="d1" header>
          {t('v2.tab.paths')}
        </Txt>
        <Txt v="caption" style={{ marginTop: 4 }}>
          {t('v2.choice.lead')}
        </Txt>
        <ChoiceDecks value={chosen} onChange={press} t={t} route={{ done: stepsDone, total: stepsTotal, coins, color: routeColors.read.color }} lessons={lessons} />
        <Txt v="caption" center style={{ marginTop: space.md }}>
          {t(chosen ? 'v2.choice.again' : 'v2.choice.pick')}
        </Txt>

        {chosen && (
          <Animated.View style={{ marginTop: space.md, opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
            {chosen === 'route' ? (
              <Row gap={10} style={{ alignItems: 'stretch' }}>
                <Stat tint="sun" label={t('v2.choice.score')} value={score === null ? '—' : `${Math.round(score)} %`} note={score === null ? t('v2.choice.scoreNone') : undefined} />
                <Stat tint="sun" label={t('v2.choice.steps')} value={`${stepsDone}/${stepsTotal}`} note={t('v2.choice.stepsNote', { r: views.reading.done, m: views.math.done })} />
              </Row>
            ) : (
              <Row gap={10} style={{ alignItems: 'stretch' }}>
                <Stat tint="sky" label={t('v2.subject.read')} value={`${read('reading').n}/${read('reading').total}`} note={t('v2.choice.topicsRead')} />
                <Stat tint="sky" label={t('v2.subject.math')} value={`${read('math').n}/${read('math').total}`} note={t('v2.choice.topicsRead')} />
              </Row>
            )}
            <Gap size={space.md} />
            <Button title={t(chosen === 'route' ? 'v2.choice.openRoute' : 'v2.choice.openBook')} onPress={() => open(chosen)} />
          </Animated.View>
        )}
        {pick?.view.current && (
          <Tile
            tint="white"
            style={styles.next}
            label={t('v2.choice.continue', { step: pick.view.current.step.title })}
            onPress={() => router.push({ pathname: '/session', params: { mode: 'step', route: pick.module, step: pick.view.current!.step.id } })}
          >
            <Row gap={space.md}>
              <View style={[styles.nextIcon, { backgroundColor: pick.module === 'math' ? colors.sky : colors.sunSoft }]}>
                <Icon name={pick.module === 'math' ? 'sigma' : 'book'} size={20} color={colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt v="caption" color={colors.ink2}>
                  {t('v2.home.continueWhere', { chapter: pick.view.current.chapterIndex + 1, step: pick.view.current.index + 1 })}
                </Txt>
                <Txt v="label" numberOfLines={3}>
                  {t('v2.choice.continue', { step: pick.view.current.step.title })}
                </Txt>
              </View>
              <Icon name="chev" size={20} color={colors.ink} />
            </Row>
          </Tile>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ tint, label, value, note }: { tint: 'sun' | 'sky'; label: string; value: string; note?: string }) {
  return (
    <Box tint={tint} style={styles.stat}>
      <Txt v="caption" color={colors.ink2}>
        {label}
      </Txt>
      <Txt v="num" style={{ fontSize: 28, lineHeight: 32, marginTop: 2 }} numberOfLines={1}>
        {value}
      </Txt>
      {note ? (
        <Txt v="caption" color={colors.ink2} style={{ marginTop: 2 }}>
          {note}
        </Txt>
      ) : null}
    </Box>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl },
  stat: { flex: 1, padding: 14 },
  next: { marginTop: space.xl, paddingVertical: 12 },
  nextIcon: { width: 40, height: 40, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
});
