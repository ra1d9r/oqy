import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { isClosedTask, type ModuleName, type StepState, MASTERY_PCT } from '@orleu/core';
import { SKILLS, taskById } from '../../src/content/bundled';
import { subjectLevels } from '../../src/logic/plan';
import { routeView } from '../../src/logic/routes';
import { useApp } from '../../src/state/AppState';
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
 * Routes: chapters of steps on a dotted path. Steps open in order; a step is
 * passed only when an attempt reaches MASTERY_PCT (80 %) of its points; below
 * that a new attempt opens. A repeat of a passed step never moves the route.
 */
export default function Paths() {
  const { log, reviews, lang, t } = useApp();
  const [module, setModule] = useState<ModuleName>('reading');
  const [sheet, setSheet] = useState<StepState | null>(null);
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
        <Seg
          items={[
            { key: 'reading', label: t('v2.subject.read'), icon: 'book' },
            { key: 'math', label: t('v2.subject.math'), icon: 'sigma' },
          ]}
          value={module}
          onChange={setModule}
        />
        <Gap size={space.md} />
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
              <View key={chapter.id} style={{ marginTop: 10 }}>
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
                        onPress={() => setSheet(s)}
                        onCurrent={s.status === 'current' ? () => onCurrent(top + 70 + p.y) : undefined}
                      />
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <Pressable style={styles.sheetBg} onPress={() => setSheet(null)} accessibilityLabel={t('common.back')} />
        {sheet && <StepSheet state={sheet} module={module} onClose={() => setSheet(null)} current={view.current} />}
      </Modal>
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

/** What a step holds and how long it takes; for a locked one, what opens it. */
function StepSheet({ state, module, onClose, current }: { state: StepState; module: ModuleName; onClose: () => void; current?: StepState }) {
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
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <Txt v="caption" color={c.color} style={{ fontFamily: fonts.extra }}>
        {t(module === 'math' ? 'v2.subject.math' : 'v2.subject.read').toUpperCase()} · {t('v2.paths.chapter', { n: state.chapterIndex + 1 }).toUpperCase()} · {t('v2.paths.stepN', { n: state.index + 1 }).toUpperCase()}
      </Txt>
      <Txt v="d2" style={{ marginTop: space.sm }}>
        {state.step.title}
      </Txt>
      {state.status === 'locked' ? (
        <View style={{ marginTop: space.lg }}>
          <Notice tone="sun" icon="lock" text={t('v2.paths.locked', { n: (current?.index ?? 0) + 1, title: current?.step.title ?? '' })} />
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
          <View style={{ marginTop: space.lg }}>
            <Button title={state.status === 'done' ? t('v2.paths.repeat') : t('v2.paths.start', { min: minutes })} onPress={start} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
  sheetBg: { flex: 1, backgroundColor: 'rgba(29,27,58,0.45)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1.5, borderColor: colors.ink, padding: space.xl, paddingTop: 10, paddingBottom: 28, width: '100%', maxWidth: 480, alignSelf: 'center' },
  grab: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line2, alignSelf: 'center', marginBottom: 14 },
});
