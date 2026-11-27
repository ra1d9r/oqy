import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { isClosedTask, type ModuleName, type StepState, MASTERY_PCT } from '@orleu/core';
import { SKILLS, lessonFor, taskById, textbookFor } from '../../src/content/bundled';
import { ChoiceDecks } from '../../src/ui/ChoiceDecks';
import { subjectLevels } from '../../src/logic/plan';
import { routeView } from '../../src/logic/routes';
import { useApp } from '../../src/state/AppState';
import { Appear } from '../../src/ui/anim';
import { CenterDialog } from '../../src/ui/CenterDialog';
import { FigmaSvg } from '../../src/ui/FigmaSvg';
import type { FigmaSvgName } from '../../src/ui/figmaSvgs';
import { Icon } from '../../src/ui/Icon';
import { Button, Gap, Notice, Panel, ProgressBar, Row, Seg, Txt, colors, space } from '../../src/ui/kit';
import { fonts, routeColors } from '../../src/ui/theme';

const GAP_Y = 84;
const DOODLES: Record<ModuleName, FigmaSvgName[]> = {
  reading: ['rmReading', 'rmSpiral', 'rmFlyingPage', 'rmReading'],
  math: ['mathRuler', 'mathGraph', 'mathDice', 'mathRuler'],
};

/**
 * «Маршруты» leads to two things (stage 10): the route — topics in order with
 * their tasks — and the textbook — the same topics as theory only, every one
 * open. Routes: chapters of steps on a dotted path. Steps open in order; a step is
 * passed only when an attempt reaches MASTERY_PCT (80 %) of its points; below
 * that a new attempt opens. A repeat of a passed step never moves the route.
 */
export default function Paths() {
  const { log, reviews, lang, t } = useApp();
  const params = useLocalSearchParams<{ view?: string }>();
  const [mode, setMode] = useState<'route' | 'book'>(params.view === 'book' ? 'book' : 'route');
  const [module, setModule] = useState<ModuleName>('reading');
  const [sheet, setSheet] = useState<StepState | null>(null);
  // The dialog keeps its last step while it fades out.
  const [shownStep, setShownStep] = useState<StepState | null>(null);
  const openStep = (s: StepState) => {
    setShownStep(s);
    setSheet(s);
  };
  const [width, setWidth] = useState(335);
  const scroll = useRef<ScrollViewInstance>(null);
  const currentY = useRef<number | null>(null);
  const view = routeView(module, lang, log);
  const c = routeColors[module === 'math' ? 'math' : 'read'];
  // From the subject rate: ≥ 80 % up, ≤ 40 % down, at most once per 5 answers.
  const level = subjectLevels(log, reviews)[module].level;

  // Scroll to «Ты здесь» when the route or the subject changes.
  useEffect(() => {
    currentY.current = null;
  }, [module]);
  const onCurrent = (y: number) => {
    if (currentY.current !== null) return;
    currentY.current = y;
    scroll.current?.scrollTo({ y: Math.max(0, y - 240), animated: false });
  };

  let blockTop = 0;
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView ref={scroll} contentContainerStyle={styles.scroll}>
        <Txt v="d1" header>
          {t('v2.tab.paths')}
        </Txt>
        <Gap size={space.lg} />
        <Txt v="caption" style={{ marginTop: 2 }}>
          {t('v2.choice.lead')}
        </Txt>
        {/* The fork: practice (the route with tasks) on the left, theory (the textbook) on the right. */}
        <ChoiceDecks
          value={mode}
          onChange={setMode}
          t={t}
          route={{
            step: Math.min(view.states.length, view.done + 1),
            total: view.states.length,
            color: c.color,
            coins: (view.current ? view.states.filter((s) => s.chapterIndex === view.current!.chapterIndex) : view.states.slice(-3)).map((s) => (s.status === 'done' ? 'done' : s.status === 'current' ? 'current' : 'locked')),
          }}
          lessons={textbookFor(module, lang).lessons.length}
        />
        <Txt v="caption" style={{ marginTop: space.md }}>
          {t(mode === 'book' ? 'v2.book.note' : 'v2.book.routesNote')}
        </Txt>
        <Gap size={space.md} />
        <Seg
          items={[
            { key: 'reading', label: t('v2.subject.read'), icon: 'book' },
            { key: 'math', label: t('v2.subject.math'), icon: 'sigma' },
          ]}
          value={module}
          onChange={setModule}
        />
        <Gap size={space.md} />
        {mode === 'book' ? (
          <BookList module={module} />
        ) : (
        <>
        <Appear index={0}>
          <Panel style={{ paddingVertical: 14 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt v="label">{t('v2.paths.progress', { n: view.done, total: view.states.length })}</Txt>
              <View style={[styles.tag, { backgroundColor: c.soft }]}>
                <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.extra }}>
                  {t(`v2.paths.level.${level}`)}
                </Txt>
              </View>
            </Row>
            <View style={{ marginTop: space.sm }}>
              <ProgressBar value={(view.done / view.states.length) * 100} color={c.color} />
            </View>
            <Txt v="caption" style={{ marginTop: space.sm }}>
              {t(`v2.paths.levelNote.${module === 'math' ? 'math' : 'read'}.${level}`)}
            </Txt>
          </Panel>
        </Appear>
        {lang === 'kk' && view.route.lang !== 'kk' && (
          <>
            <Gap size={space.md} />
            <Notice text={t('v2.paths.kkSoon')} />
          </>
        )}

        <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
          {view.route.chapters.map((chapter, ci) => {
            const states = view.states.filter((s) => s.chapterIndex === ci);
            const done = states.filter((s) => s.status === 'done').length;
            const isCurrentChapter = states.some((s) => s.status === 'current');
            const xs = (ci % 2 === 0 ? [0.263, 0.491, 0.263] : [0.491, 0.263, 0.491]).map((r) => Math.round(r * width));
            const pts = states.map((_, k) => ({ x: xs[k] ?? xs[0]!, y: 30 + k * GAP_Y }));
            const H = states.length * GAP_Y + 26;
            const dRow = ci % 2 === 0 ? 1 : 0;
            const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y + 26}`).join(' ');
            const doodle = DOODLES[module][ci] ?? DOODLES[module][0]!;
            const top = blockTop;
            blockTop += 70 + H;
            return (
              <Appear key={chapter.id} index={ci + 1} style={{ marginTop: 10 }}>
                <View style={styles.unitHead}>
                  <View style={[styles.unitNo, { backgroundColor: done === states.length ? c.done : isCurrentChapter ? c.soft : colors.locked }]}>
                    {done === states.length ? <Icon name="check" size={16} strokeWidth={2.4} color={colors.ink} /> : <Txt v="d3">{ci + 1}</Txt>}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt v="caption">{t('v2.paths.chapter', { n: ci + 1 })}</Txt>
                    <Txt v="label">{chapter.title}</Txt>
                  </View>
                  <Txt v="caption">
                    {done}/{states.length}
                  </Txt>
                </View>
                <View style={{ height: H }}>
                  <SvgXml
                    xml={`<svg width="${width}" height="${H}" xmlns="http://www.w3.org/2000/svg"><path d="${path}" stroke="#252032" stroke-opacity="0.35" stroke-width="2.5" stroke-dasharray="1 8" stroke-linecap="round" fill="none"/></svg>`}
                    width={width}
                    height={H}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={{ position: 'absolute', left: 4, top: (pts[dRow]?.y ?? 0) - 14 }} pointerEvents="none">
                    {/* Sized to the column: on a narrow phone a full-size doodle runs into the coins. */}
                    <FigmaSvg name={doodle} width={Math.round(Math.min(module === 'math' ? 78 : ci === 2 ? 64 : 80, width * 0.2))} />
                  </View>
                  {states.map((s, k) => {
                    const p = pts[k]!;
                    return (
                      <Coin
                        key={s.step.id}
                        state={s}
                        x={p.x}
                        y={p.y}
                        labelWidth={width - p.x - 40}
                        colors={c}
                        here={t('v2.paths.here')}
                        onPress={() => openStep(s)}
                        onCurrent={s.status === 'current' ? () => onCurrent(top + 70 + p.y) : undefined}
                      />
                    );
                  })}
                </View>
              </Appear>
            );
          })}
        </View>
        </>
        )}
      </ScrollView>

      {/* Over this screen only: the tab bar stays visible and lit. */}
      <CenterDialog visible={!!sheet} onClose={() => setSheet(null)} label={shownStep?.step.title ?? ''} closeLabel={t('v2.dialog.close')}>
        {shownStep && <StepSheet state={shownStep} module={module} onClose={() => setSheet(null)} prev={view.states.find((x) => x.index === shownStep.index - 1)} />}
      </CenterDialog>
    </SafeAreaView>
  );
}

function Coin({
  state,
  x,
  y,
  labelWidth,
  colors: c,
  here,
  onPress,
  onCurrent,
}: {
  state: StepState;
  x: number;
  y: number;
  labelWidth: number;
  colors: (typeof routeColors)['read' | 'math'];
  here: string;
  onPress: () => void;
  onCurrent?: () => void;
}) {
  useEffect(() => {
    onCurrent?.();
  }, [onCurrent]);
  const s = state.status;
  const [fill, rim] = s === 'done' ? [c.done, c.doneRim] : s === 'current' ? [c.coin, c.rim] : [routeColors.lockCoin, routeColors.lockRim];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${state.index + 1}. ${state.step.title}`} style={[styles.coin, { left: x - 30, top: y }]}>
      {s === 'current' && (
        // A wide invisible strip centred on the coin; the pill inside takes the width of its text.
        <View style={styles.hereRow} pointerEvents="none">
          <View style={styles.here}>
            <Txt v="kicker" color={colors.surface} numberOfLines={1} style={{ fontSize: 10.5 }}>
              {here}
            </Txt>
          </View>
          <View style={styles.hereTip} />
        </View>
      )}
      <View style={[styles.rim, { backgroundColor: rim }]} />
      <View style={[styles.face, { backgroundColor: fill }]}>
        {s === 'done' ? <Icon name="check" size={26} strokeWidth={2.6} color={c.check} /> : <Txt v="d3" color={s === 'locked' ? '#9d9a92' : colors.ink} style={{ fontSize: 17 }}>{state.index + 1}</Txt>}
      </View>
      <View style={[styles.label, { width: Math.max(80, labelWidth) }]}>
        <Txt v="label" color={s === 'locked' ? colors.ink3 : colors.ink} style={{ fontSize: 13.5, lineHeight: 17 }}>
          {state.step.title}
        </Txt>
      </View>
    </Pressable>
  );
}

/**
 * The textbook of a subject: chapters with their topics, every one open (theory
 * has no order to keep). A topic already passed on the route has a check.
 */
function BookList({ module }: { module: ModuleName }) {
  const { lang, log, t } = useApp();
  const view = routeView(module, lang, log);
  const c = routeColors[module === 'math' ? 'math' : 'read'];
  return (
    <View style={{ gap: space.lg }}>
      {view.route.chapters.map((chapter, ci) => (
        <Appear key={chapter.id} index={ci}>
          <Txt v="caption">{t('v2.paths.chapter', { n: ci + 1 })}</Txt>
          <Txt v="d3" header style={{ marginBottom: space.sm }}>
            {chapter.title}
          </Txt>
          <View style={{ gap: space.sm }}>
            {view.states
              .filter((s) => s.chapterIndex === ci)
              .map((s) => {
                const lesson = lessonFor(module, lang, s.step.id);
                if (!lesson) return null;
                return (
                  <Pressable
                    key={s.step.id}
                    onPress={() => router.push({ pathname: '/lesson', params: { route: module, step: s.step.id } })}
                    accessibilityRole="button"
                    accessibilityLabel={s.step.title}
                    style={({ pressed }) => [styles.bookRow, pressed && { opacity: 0.8 }]}
                  >
                    <View style={[styles.bookNo, { backgroundColor: s.status === 'done' ? c.done : c.soft }]}>
                      {s.status === 'done' ? <Icon name="check" size={14} strokeWidth={2.6} color={colors.ink} /> : <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.black }}>{s.index + 1}</Txt>}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Txt v="label">{s.step.title}</Txt>
                      <Txt v="caption" numberOfLines={2}>
                        {lesson.rule}
                      </Txt>
                    </View>
                    <Icon name="chev" size={16} strokeWidth={2.4} color={colors.ink2} />
                  </Pressable>
                );
              })}
          </View>
        </Appear>
      ))}
    </View>
  );
}

/** What a step holds and how long it takes; for a locked one, what opens it. */
function StepSheet({ state, module, onClose, prev }: { state: StepState; module: ModuleName; onClose: () => void; prev?: StepState }) {
  const { t } = useApp();
  const c = routeColors[module === 'math' ? 'math' : 'read'];
  const tasks = state.taskIds.flatMap((id) => taskById(id) ?? []);
  const closed = tasks.filter(isClosedTask).length;
  const open = tasks.length - closed;
  const minutes = closed * 3 + open * 8;
  const start = () => {
    onClose();
    router.push({ pathname: '/session', params: { mode: 'step', route: module, step: state.step.id } });
  };
  return (
    <View>
      <Txt v="caption" color={c.text} style={{ fontFamily: fonts.extra, paddingRight: 36 }}>
        {t(module === 'math' ? 'v2.subject.math' : 'v2.subject.read').toUpperCase()} · {t('v2.paths.chapter', { n: state.chapterIndex + 1 }).toUpperCase()} · {t('v2.paths.stepN', { n: state.index + 1 }).toUpperCase()}
      </Txt>
      <Txt v="d2" header style={{ marginTop: space.sm }}>
        {state.step.title}
      </Txt>
      {state.status === 'locked' ? (
        <View style={{ marginTop: space.lg }}>
          <Notice tone="sun" icon="lock" text={t('v2.paths.locked', { n: state.index, title: prev?.step.title ?? '' })} />
        </View>
      ) : (
        <>
          <View style={{ marginTop: space.lg, gap: 10 }}>
            <Row gap={10}>
              <Icon name="check" size={20} color={colors.ink2} />
              <Txt v="small" color={colors.ink} style={{ fontFamily: fonts.bold }}>
                {t('v2.paths.closedTasks', { count: closed })}
              </Txt>
            </Row>
            {open > 0 && (
              <Row gap={10}>
                <Icon name="pencil" size={20} color={colors.ink2} />
                <Txt v="small" color={colors.ink} style={{ fontFamily: fonts.bold }}>
                  {t('v2.paths.openTasks', { count: open })}
                </Txt>
              </Row>
            )}
            <Row gap={10}>
              <Icon name="download" size={20} color={colors.ink2} />
              <Txt v="caption">{t('v2.paths.offline')}</Txt>
            </Row>
          </View>
          {state.status === 'done' && (
            <View style={{ marginTop: space.md }}>
              <Notice text={t('v2.paths.repeatNote')} />
            </View>
          )}
          {state.status === 'current' && state.attempt > 1 && (
            <View style={{ marginTop: space.md }}>
              <Notice tone="sun" text={`${t('v2.paths.retry', { n: state.attempt, need: MASTERY_PCT })}. ${t('v2.session.stepRetry', { need: MASTERY_PCT, pct: state.lastPct ?? 0 })}`} />
            </View>
          )}
          {state.status === 'current' && state.answered > 0 && (
            <Txt v="caption" style={{ marginTop: space.md }}>
              {t('v2.paths.partly', { n: state.answered, total: state.total })}
            </Txt>
          )}
          <View style={{ marginTop: space.lg, gap: space.sm }}>
            <Button title={state.status === 'done' ? t('v2.paths.repeat') : t('v2.paths.start', { min: minutes })} onPress={start} />
            <Button kind="secondary" icon="doc" title={t('v2.book.theory')} onPress={() => { onClose(); router.push({ pathname: '/lesson', params: { route: module, step: state.step.id } }); }} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bookRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface },
  bookNo: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl },
  tag: { height: 24, paddingHorizontal: 9, borderRadius: 12, justifyContent: 'center' },
  unitHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  unitNo: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  coin: { position: 'absolute', width: 60, height: 56 },
  rim: { position: 'absolute', left: 0, top: 0, width: 60, height: 56, borderRadius: 30 },
  face: { position: 'absolute', left: 1, top: 0, width: 58, height: 48, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  hereRow: { position: 'absolute', top: -31, left: -70, right: -70, alignItems: 'center' },
  here: { backgroundColor: colors.ink, borderRadius: 8, paddingVertical: 4, paddingHorizontal: 9 },
  hereTip: { width: 8, height: 8, marginTop: -4, backgroundColor: colors.ink, transform: [{ rotate: '45deg' }] },
  label: { position: 'absolute', left: 66, top: 12 },
});
