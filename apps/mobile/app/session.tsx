import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { MASTERY_PCT, blockPack, hintBudget, hintsAllowed, isClosedTask, localDay, nextTaskInPack, shouldAskWhy, workedExample, type AnswerLogEntry, type Confidence, packScoreOf, type ModuleName, type Pack, type Task } from '@orleu/core';
import { answerFor, checkPractice, remainingTasks, type Selection } from '../src/logic/session';
import { currentPackSource, drillSource, reviewSource, routeView, stepSource, zhumbakSource, type SessionSource } from '../src/logic/routes';
import type { MessageKey } from '../src/i18n';
import { useApp } from '../src/state/AppState';
import { Box, Button, Gap, IconButton, Loading, Notice, ProgressBar, Screen, Seg, Txt, colors, space } from '../src/ui/kit';
import { useCountUp } from '../src/ui/anim';
import { goHome } from '../src/ui/nav';
import { markCaseSeen } from '../src/ui/CaseOfDay';
import { ExampleSteps } from '../src/ui/ExampleSteps';
import { ResultView, TaskView, WhyBox, blankSelection, type ShownResult } from '../src/ui/TaskView';
import { StepReview, type Answered } from '../src/ui/StepReview';
import { BUNDLED_TASKS } from '../src/content/bundled';
import { studentBkt, studentKnowledge } from '../src/logic/stats';

type Mode = 'lesson' | 'diagnostic' | 'practice' | 'step' | 'zh' | 'drill' | 'review' | 'course';
const MODES: readonly Mode[] = ['diagnostic', 'practice', 'step', 'zh', 'drill', 'review', 'course'];
const asModule = (m?: string): ModuleName => (m === 'math' ? 'math' : 'reading');

/**
 * Solving tasks one by one.
 *
 * Lesson: the current pack is a pool; before each task the device engine
 * (nextTaskInPack) picks the next one by weak skills. After each answer a
 * background sync may bring new tasks, the next pick already uses them.
 *
 * Fixed modes keep a queue decided at the start: the level check, a route
 * step (`step`, logged in the step's pack), one zhumbak of the practice
 * library (`zh`), a chapter drill and a repeat (`drill`, `practice`: checked
 * on the device, never logged, so they cannot move the route or the profile),
 * a spaced review of a due topic (`review`, logged in the day's review pack),
 * a block of the offline course (`course`: answers go to the course file,
 * handed in later as one file).
 */
export default function Session() {
  const params = useLocalSearchParams<{ mode?: string; route?: string; step?: string; id?: string; chapter?: string; skill?: string; block?: string; n?: string }>();
  const mode: Mode = MODES.includes(params.mode as Mode) ? (params.mode as Mode) : 'lesson';
  const { ready, user, pack, profile, log, synced, reviews, t, lang, submit, updateUser, setActivity, courseFile, answerCourse, explain, explainCourse, examplesSeen, markExampleSeen } = useApp();
  const courseBlock = mode === 'course' ? courseFile?.course.blocks.find((b) => b.id === params.block) : undefined;

  useEffect(() => {
    setActivity(mode === 'diagnostic' ? 'diagnostic' : mode === 'lesson' ? 'lesson' : 'practice');
    return () => setActivity(null);
  }, [mode, setActivity]);
  // An investigation of the library opened: the «новое» dot of the case of the day goes out.
  useEffect(() => {
    if (mode === 'zh' && params.id) markCaseSeen(params.id);
  }, [mode, params.id]);

  const [source, setSource] = useState<SessionSource | null | undefined>(undefined);
  const [index, setIndex] = useState(0);
  // Lesson: the current task and the pack it was taken from; tasks done in this session.
  const [current, setCurrent] = useState<{ task: Task; pack: Pack } | null>(null);
  const [lessonOver, setLessonOver] = useState(false);
  const [lessonLength, setLessonLength] = useState<number | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [extras, setExtras] = useState<{ key: string; recall?: string; confidence?: Confidence }>({ key: '' });
  const [shown, setShown] = useState<ShownResult | null>(null);
  const [sessionScore, setSessionScore] = useState({ score: 0, max: 0 });
  // Every answer of this session, for the review at the end (where it went wrong and why).
  const [answered, setAnswered] = useState<Answered[]>([]);
  // Self-explanation of the last right answer, when the app asks «почему?».
  const [why, setWhy] = useState<{ entry: AnswerLogEntry; status: 'ask' | 'sent' | 'skipped' } | null>(null);
  const knowledge = useMemo(() => studentKnowledge(log, reviews, pack), [log, reviews, pack]);
  // BKT per topic: the lesson trains unsure topics first and asks «почему?» more often there (methods M3).
  const bktMap = useMemo(() => new Map(studentBkt(log, reviews, pack).map((b) => [b.skillId, b.pKnown])), [log, reviews, pack]);

  // Fixed modes: the queue is decided once, when storage is read.
  useEffect(() => {
    if (!ready || !user || mode === 'lesson' || source !== undefined) return;
    const module = asModule(params.route);
    if (mode === 'step') setSource(stepSource(user.studentId, module, lang, params.step ?? '', log));
    else if (mode === 'zh') setSource(zhumbakSource(user.studentId, lang, params.id ?? '', log));
    else if (mode === 'drill') setSource(drillSource(user.studentId, module, lang, params.chapter ?? ''));
    else if (mode === 'review') setSource(reviewSource(user.studentId, lang, params.skill ?? '', log, localDay(new Date()), Math.min(30, Math.max(0, Math.floor(Number(params.n))) || 0) || undefined));
    else if (mode === 'course') {
      const file = courseFile;
      const queue = courseBlock && file?.status === 'open' ? courseBlock.tasks.filter((x) => !file.entries.some((e) => e.packId === courseBlock.packId && e.taskId === x.id)) : [];
      setSource(courseBlock && file && queue.length ? { pack: blockPack(file.course, courseBlock), queue, logged: true } : null);
    }
    else setSource(pack ? currentPackSource(pack, log, mode === 'practice') : null);
  }, [ready, user, mode, source, params.route, params.step, params.id, params.chapter, params.skill, lang, log, pack, courseFile, courseBlock]);

  // Lesson: pick the next task whenever there is none on screen.
  useEffect(() => {
    if (!ready || mode !== 'lesson' || current || lessonOver || !pack) return;
    const length = lessonLength ?? remainingTasks(pack, log, synced).length;
    if (lessonLength === null) setLessonLength(length);
    const next = done.length < length ? nextTaskInPack(profile, pack, log, synced, { skip: new Set(done), bkt: bktMap }) : undefined;
    if (next) setCurrent({ task: next, pack });
    else setLessonOver(true);
  }, [ready, mode, current, lessonOver, lessonLength, pack, profile, log, synced, done, bktMap]);

  // The counter: the fixed length, or fewer if the pack runs out first.
  const lessonTotal = useMemo(() => {
    if (mode !== 'lesson' || !pack || lessonLength === null) return 0;
    const skip = new Set(done);
    const left = remainingTasks(pack, log, synced).filter((x) => !skip.has(x.id) && x.id !== current?.task.id).length;
    const inProgress = current && !done.includes(current.task.id) ? 1 : 0;
    return Math.min(lessonLength, done.length + inProgress + left);
  }, [mode, pack, log, synced, done, current, lessonLength]);

  if (ready && !user) return <Redirect href="/welcome" />;
  if (ready && mode === 'lesson' && !pack) return <Redirect href="/" />;
  if (mode === 'lesson' ? !current && !lessonOver : source === undefined) return <Loading />;
  if (mode !== 'lesson' && source === null) return <Redirect href={mode === 'step' ? '/routes' : mode === 'course' ? '/course' : '/practice'} />;
  if (mode === 'lesson' ? lessonOver && done.length === 0 : source!.queue.length === 0) return <Redirect href="/" />;

  const logged = mode === 'lesson' || source!.logged;
  const task = mode === 'lesson' ? current?.task : source!.queue[index];
  const taskPack = mode === 'lesson' ? (current?.pack ?? pack!) : source!.pack;
  // Own words and confidence belong to the task on screen; a new task starts without them.
  const taskKey = task ? `${task.id}-${mode === 'lesson' ? done.length : index}` : '';
  const ex = extras.key === taskKey ? extras : { key: taskKey };
  // A format that starts with a ready answer (an order to keep as is) counts it before the first touch.
  const shownSelection = selection ?? (task ? blankSelection(task) : null);
  const answer = task && shownSelection ? answerFor(task, shownSelection, { recall: ex.recall, confidence: ex.confidence }) : null;

  const onSubmit = async () => {
    if (!task || !answer || shown) return;
    const suspectRight = task.format === 'investigation' && answer.type === 'verdict' ? answer.suspectId === task.culprit : undefined;
    try {
      if (!logged) {
        const res = checkPractice(task, answer);
        setAnswered((a) => [...a, { task, answer, correct: res ? res.correct : null }]);
        if (res) {
          const next = { score: sessionScore.score + res.score, max: sessionScore.max + res.maxScore };
          setSessionScore(next);
          setShown({ kind: 'closed', correct: res.correct, taskScore: { score: res.score, max: res.maxScore }, packScore: next, practice: true });
        } else {
          setShown({ kind: 'open', practice: true, suspectRight });
        }
        return;
      }
      const outcome = mode === 'course' && courseBlock ? await answerCourse(courseBlock, task, answer) : await submit(taskPack, task, answer);
      // Now and then, after a right closed answer: «почему?» (not in the level check; in the course it goes into the course file).
      if (mode !== 'diagnostic' && outcome.result?.correct && shouldAskWhy(outcome.entry.id, task, true, bktMap.get(task.skillIds[0] ?? ''))) setWhy({ entry: outcome.entry, status: 'ask' });
      setAnswered((a) => [...a, { task, answer, correct: outcome.result ? outcome.result.correct : null }]);
      const running = outcome.result ? { score: sessionScore.score + outcome.result.score, max: sessionScore.max + outcome.result.maxScore } : sessionScore;
      setSessionScore(running);
      if (mode === 'lesson') setDone((d) => [...d, task.id]);
      setShown(
        outcome.result
          ? { kind: 'closed', correct: outcome.result.correct, taskScore: { score: outcome.result.score, max: outcome.result.maxScore }, packScore: running, practice: false }
          : { kind: 'open', practice: false, suspectRight },
      );
    } catch {
      // Already answered on another screen: just move on.
      setShown(null);
      if (mode === 'lesson') {
        setDone((d) => [...d, task.id]);
        setCurrent(null);
      } else {
        setIndex((i) => i + 1);
      }
    }
  };

  const onNext = async () => {
    setSelection(null);
    setShown(null);
    setWhy(null);
    if (mode === 'lesson') {
      setCurrent(null); // the effect picks the next task from the freshest pack
      return;
    }
    const nextIndex = index + 1;
    setIndex(nextIndex);
    if (nextIndex >= source!.queue.length && mode === 'diagnostic' && user?.diagnostic === 'pending') {
      await updateUser({ diagnostic: 'done' });
      router.replace('/level');
    }
  };

  if (!task) return <Finish mode={mode} source={source ?? null} score={mode === 'diagnostic' && pack ? toScore(packScoreOf(log, pack)) : sessionScore} answered={answered} />;

  // Worked example: before the first task of a topic never answered (lessons, steps, reviews, the course).
  const guided = mode === 'lesson' || mode === 'step' || mode === 'review' || mode === 'course';
  const skill = task.skillIds[0] ?? '';
  const queueIds = new Set((mode === 'lesson' ? taskPack.tasks : source!.queue).map((x) => x.id));
  const example = guided && !shown && !examplesSeen.includes(skill) ? workedExample(task, BUNDLED_TASKS, log, queueIds) : null;
  if (example) {
    return <ExampleSteps key={example.id} example={example} t={t} onClose={() => (router.canGoBack() ? router.back() : goHome())} onDone={() => markExampleSeen(skill)} />;
  }
  // Scaffolding and fading: fewer riddle hints as the topic rate grows.
  const rate = knowledge.topics.find((x) => x.skillId === skill)?.rate ?? null;
  const maxHints = task.format === 'riddle' ? hintsAllowed(task.hints.length, rate) : undefined;
  // Maths and find-the-error: a few strategy hints only where the topic is weak (methods M7).
  const hintsHere = logged && mode !== 'diagnostic' ? hintBudget(rate, bktMap.get(skill)) : 0;
  // Retrieval practice: in reviews and harder tasks, recall first, then choose.
  // Retrieval practice: own words first where the answer is a pick among phrasings (not where the options are the material).
  const recallFirst = logged && mode !== 'diagnostic' && ['mcq_text', 'who_said_what', 'riddle'].includes(task.format) && (mode === 'review' || task.difficulty >= 0.5);
  // Confidence before answering: where the answer is a pick and the review rating depends on it.
  const askConfidence = logged && mode !== 'diagnostic' && isClosedTask(task) && (mode === 'review' || task.difficulty >= 0.4);

  const modeTitle = t(TITLES[mode]);
  const n = mode === 'lesson' ? done.length + (shown ? 0 : 1) : index + 1;
  const of = mode === 'lesson' ? lessonTotal : source!.queue.length;
  return (
    <Screen
      header={
        <View style={styles.top}>
          <IconButton icon="close" label={t('common.toToday')} onPress={() => (router.canGoBack() ? router.back() : goHome())} />
          {/* One task alone needs no progress: «Задание 1 из 1» says nothing. */}
          {of > 1 && (
            <>
              <View style={{ flex: 1 }}>
                <ProgressBar value={(n / of) * 100} color={colors.blue} />
              </View>
              <Txt v="caption" color={colors.ink2}>
                {t('task.counter', { n, total: of })}
              </Txt>
            </>
          )}
        </View>
      }
      footer={shown ? <Button title={t('common.next')} onPress={onNext} /> : <Button title={t(task.format === 'investigation' ? 'v2.zh.send' : 'task.submit')} onPress={onSubmit} disabled={!answer} />}
    >
      <Txt v="caption" color={colors.blue}>
        {modeTitle.toUpperCase()}
        {!logged && mode !== 'practice' && mode !== 'drill' ? ` · ${t('v2.session.repeat').toUpperCase()}` : ''}
      </Txt>
      <Gap size={space.sm} />
      <TaskView
        key={taskKey}
        task={task}
        t={t}
        selection={selection}
        onSelect={setSelection}
        revealed={!!shown}
        maxHints={maxHints}
        hintBudget={hintsHere}
        recallFirst={recallFirst}
        onRecall={(text) => setExtras({ ...ex, recall: text })}
      />
      {askConfidence && !shown && <ConfidenceRow t={t} value={ex.confidence} onChange={(c) => setExtras({ ...ex, confidence: c })} />}
      {shown?.kind === 'closed' && ex.confidence === 'sure' && !shown.correct && <Notice tone="warn" text={t('v2.conf.trap')} />}
      {shown?.kind === 'closed' && ex.confidence === 'guess' && shown.correct && <Notice text={t('v2.conf.lucky')} />}
      {shown && <ResultView task={task} result={shown} t={t} answer={answer} />}
      {shown && why && (
        <WhyBox
          key={why.entry.id}
          t={t}
          status={why.status}
          onSend={(text) => {
            void (mode === 'course' ? explainCourse : explain)(why.entry, text).then(() => setWhy({ ...why, status: 'sent' }));
          }}
          onSkip={() => setWhy({ ...why, status: 'skipped' })}
        />
      )}
    </Screen>
  );
}

const TITLES = {
  lesson: 'session.lesson',
  diagnostic: 'session.diagnostic',
  practice: 'session.practice',
  step: 'v2.session.step',
  zh: 'v2.zh.title',
  drill: 'v2.session.drill',
  review: 'v2.session.review',
  course: 'v2.course.title',
} as const;

const toScore = (s: { score: number; maxScore: number }) => ({ score: s.score, max: s.maxScore });

/** The end of a session: the score, and for a route step whether it is passed and what opens next. */
function Finish({ mode, source, score, answered }: { mode: Mode; source: SessionSource | null; score: { score: number; max: number }; answered: readonly Answered[] }) {
  const { t, lang, log } = useApp();
  const shownScore = useCountUp(score.score);
  const step = source?.step;
  const view = step ? routeView(step.module, lang, log) : null;
  const state = step && view ? view.states.find((s) => s.step.id === step.stepId) : undefined;
  const passed = !!source?.logged && state?.status === 'done';
  // Mastery learning: the attempt is finished but below the threshold; a new attempt is open.
  const retry = !!source?.logged && state?.status === 'current' && state.lastPct !== null && state.answered === 0;
  const next = view?.current;
  const title =
    mode === 'diagnostic'
      ? t('diagnostic.doneTitle')
      : passed
        ? t('v2.session.stepPassed')
        : retry && state
          ? t('v2.session.stepRetry', { need: MASTERY_PCT, pct: state.lastPct ?? 0 })
          : mode === 'step'
          ? t('v2.session.repeatDone')
          : mode === 'course'
            ? t('v2.course.blockDone')
            : mode === 'review'
            ? t('v2.session.reviewDone')
            : mode === 'practice' || mode === 'drill'
            ? t('session.practiceFinished')
            : t('session.finished');
  return (
    <Screen
      footer={
        step ? (
          <>
            {passed && next && (
              <Button title={t('v2.session.nextStep', { n: next.index + 1, title: next.step.title })} onPress={() => router.replace({ pathname: '/session', params: { mode: 'step', route: step.module, step: next.step.id } })} />
            )}
            {retry && <Button title={t('v2.session.retryStep')} onPress={() => router.replace({ pathname: '/session', params: { mode: 'step', route: step.module, step: step.stepId } })} />}
            <Button kind={(passed && next) || retry ? 'secondary' : 'primary'} title={t('v2.session.toRoute')} onPress={() => router.navigate('/routes')} />
          </>
        ) : mode === 'course' ? (
          <Button title={t('v2.course.back')} onPress={() => router.replace('/course')} />
        ) : (
          <Button title={t('common.toToday')} onPress={goHome} />
        )
      }
    >
      <Gap size={space.lg} />
      <Box tint={step?.module === 'math' ? 'sky' : 'sun'} style={{ padding: 18 }}>
        {state && (
          <Txt v="kicker">
            {t('v2.paths.stepN', { n: state.index + 1 })} · {state.step.title}
          </Txt>
        )}
        <Txt v="d2" header style={{ marginTop: state ? space.sm : 0 }}>
          {title}
        </Txt>
        <Gap size={space.sm} />
        {score.max > 0 && <Txt v="num">{t('session.finishedScore', { score: shownScore, max: score.max })}</Txt>}
        <Txt v="small" color={colors.ink} style={{ marginTop: space.sm }}>
          {passed ? (next ? t('v2.session.opened', { n: next.index + 1, title: next.step.title }) : t('v2.session.routeDone')) : source && !source.logged ? t('v2.session.notCounted') : ''}
        </Txt>
        {retry && (
          <Txt v="small" color={colors.ink} style={{ marginTop: space.sm }}>
            {t('v2.mistake.retryNote')}
          </Txt>
        )}
      </Box>
      {/* Where it went wrong and why; not after the level check, which only places the student. */}
      {mode !== 'diagnostic' && answered.length > 0 && (
        <>
          <Gap size={space.xl} />
          <StepReview items={answered} t={t} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: space.sm, paddingRight: space.lg, height: 52 },
});

/** «Насколько ты уверен?» — optional; it changes the review rating and tells a trap from a lucky guess. */
function ConfidenceRow({ t, value, onChange }: { t: (k: MessageKey) => string; value: Confidence | undefined; onChange: (c: Confidence) => void }) {
  return (
    <View style={{ marginTop: space.lg }}>
      <Txt v="kicker">{t('v2.conf.title')}</Txt>
      <Gap size={space.sm} />
      <Seg items={(['sure', 'think', 'guess'] as const).map((c) => ({ key: c, label: t(`v2.conf.${c}` as MessageKey) }))} value={value ?? ''} onChange={(c) => onChange(c as Confidence)} />
    </View>
  );
}
