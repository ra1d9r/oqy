import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { nextTaskInPack, packScoreOf, type Pack, type Task } from '@orleu/core';
import { answerFor, checkPractice, remainingTasks, shuffled, type Selection } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Body, Button, Card, Gap, Screen, Title, colors, space } from '../src/ui/kit';
import { ResultView, TaskView, type ShownResult } from '../src/ui/TaskView';

type Mode = 'lesson' | 'diagnostic' | 'practice';

/**
 * Solving tasks one by one. Lesson and diagnostic answers are checked on the
 * device and logged; practice (second pass in random order) is only checked,
 * never logged, so it cannot change the profile.
 *
 * Lesson: the pack is a pool. Before each task the device engine
 * (nextTaskInPack) picks the next one by weak skills and fitting difficulty.
 * After each answer a background sync starts: when the phone is online the
 * server re-grades, the AI chooses new tasks for the pack, and the next pick
 * already uses them; offline nothing changes and the lesson goes on.
 * The lesson length is fixed at the start (tasks left then), so an online
 * lesson, where every answer brings a new task, still ends.
 * Diagnostic and practice keep a fixed queue.
 */
export default function Session() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: Mode = params.mode === 'diagnostic' || params.mode === 'practice' ? params.mode : 'lesson';
  const { ready, user, pack, profile, log, synced, t, lang, submit, updateUser, sync } = useApp();

  // Diagnostic and practice: the queue is fixed when the session starts.
  const [queue, setQueue] = useState<Task[] | null>(null);
  const [index, setIndex] = useState(0);
  // Lesson: the current task and the pack it was taken from; tasks done in this session.
  const [current, setCurrent] = useState<{ task: Task; pack: Pack } | null>(null);
  const [lessonOver, setLessonOver] = useState(false);
  const [lessonLength, setLessonLength] = useState<number | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [shown, setShown] = useState<ShownResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [sessionScore, setSessionScore] = useState({ score: 0, max: 0 });

  useEffect(() => {
    if (!ready || mode === 'lesson' || queue || !pack) return;
    setQueue(mode === 'practice' ? shuffled(pack.tasks) : remainingTasks(pack, log));
  }, [ready, queue, pack, log, mode]);

  // Lesson: pick the next task whenever there is none on screen.
  useEffect(() => {
    if (!ready || mode !== 'lesson' || current || lessonOver || !pack) return;
    const length = lessonLength ?? remainingTasks(pack, log, synced).length;
    if (lessonLength === null) setLessonLength(length);
    const next = done.length < length ? nextTaskInPack(profile, pack, log, synced, { skip: new Set(done) }) : undefined;
    if (next) setCurrent({ task: next, pack });
    else setLessonOver(true);
  }, [ready, mode, current, lessonOver, lessonLength, pack, profile, log, synced, done]);

  // The counter: the fixed length, or fewer if the pack runs out first.
  const lessonTotal = useMemo(() => {
    if (mode !== 'lesson' || !pack || lessonLength === null) return 0;
    const skip = new Set(done);
    const left = remainingTasks(pack, log, synced).filter((t) => !skip.has(t.id) && t.id !== current?.task.id).length;
    const inProgress = current && !done.includes(current.task.id) ? 1 : 0;
    return Math.min(lessonLength, done.length + inProgress + left);
  }, [mode, pack, log, synced, done, current, lessonLength]);

  if (ready && !user) return <Redirect href="/onboarding" />;
  if (ready && !pack) return <Redirect href="/today" />;
  const loading = mode === 'lesson' ? !current && !lessonOver : !queue;
  if (loading || !pack) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }
  if (mode === 'lesson' ? lessonOver && done.length === 0 : queue!.length === 0) return <Redirect href="/done" />;

  const task = mode === 'lesson' ? current?.task : queue![index];
  const taskPack = mode === 'lesson' ? current?.pack ?? pack : pack;
  const finished = !task;
  const answer = task && selection ? answerFor(task, selection) : null;

  const onSubmit = async () => {
    if (!task || !answer || busy) return;
    setBusy(true);
    try {
      if (mode === 'practice') {
        const res = checkPractice(task, answer);
        if (res) {
          const next = { score: sessionScore.score + res.score, max: sessionScore.max + res.maxScore };
          setSessionScore(next);
          setShown({ kind: 'closed', correct: res.correct, taskScore: { score: res.score, max: res.maxScore }, packScore: next, practice: true });
        } else {
          setShown({ kind: 'open', practice: true });
        }
      } else {
        const outcome = await submit(taskPack, task, answer);
        // The lesson can span packs (a background sync may bring a new one), so its score is the session's.
        const running = outcome.result
          ? { score: sessionScore.score + outcome.result.score, max: sessionScore.max + outcome.result.maxScore }
          : sessionScore;
        setSessionScore(running);
        if (mode === 'lesson') setDone((d) => [...d, task.id]);
        setShown(
          outcome.result
            ? {
                kind: 'closed',
                correct: outcome.result.correct,
                taskScore: { score: outcome.result.score, max: outcome.result.maxScore },
                packScore:
                  mode === 'lesson'
                    ? { score: running.score, max: running.max }
                    : { score: outcome.packScore.score, max: outcome.packScore.maxScore },
                practice: false,
              }
            : { kind: 'open', practice: false },
        );
        // Online, every answer reaches the server at once and shapes the next choice; offline this just fails quietly.
        if (mode === 'lesson') void sync();
      }
    } catch {
      // Already answered on another screen: just move on.
      setShown(null);
      if (mode === 'lesson') {
        setDone((d) => [...d, task.id]);
        setCurrent(null);
      } else {
        setIndex((i) => i + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const onNext = async () => {
    setSelection(null);
    setShown(null);
    if (mode === 'lesson') {
      setCurrent(null); // the effect picks the next task from the freshest pack
      return;
    }
    const nextIndex = index + 1;
    setIndex(nextIndex);
    if (nextIndex >= queue!.length && mode === 'diagnostic' && user?.diagnostic === 'pending') {
      await updateUser({ diagnostic: 'done' });
    }
  };

  if (finished) {
    const total = mode === 'diagnostic' ? (() => {
      const s = packScoreOf(log, pack);
      return { score: s.score, max: s.maxScore };
    })() : sessionScore;
    const title =
      mode === 'diagnostic' ? t('diagnostic.doneTitle') : mode === 'practice' ? t('session.practiceFinished') : t('session.finished');
    return (
      <Screen footer={<Button title={t('common.toToday')} onPress={() => router.replace('/today')} />}>
        <Title>{title}</Title>
        <Gap />
        <Card>
          <Text style={styles.total}>{t('session.finishedScore', { score: total.score, max: total.max })}</Text>
          {mode === 'diagnostic' && <Body muted>{t('diagnostic.doneBody')}</Body>}
          {mode === 'practice' && <Body muted>{t('result.practiceNote')}</Body>}
        </Card>
      </Screen>
    );
  }

  const modeTitle = mode === 'diagnostic' ? t('session.diagnostic') : mode === 'practice' ? t('session.practice') : t('session.lesson');
  return (
    <Screen
      footer={
        shown ? (
          <Button title={t('common.next')} onPress={() => void onNext()} />
        ) : (
          <Button title={t('task.submit')} onPress={() => void onSubmit()} disabled={!answer || busy} />
        )
      }
    >
      <View style={styles.top}>
        <Text style={styles.mode}>{modeTitle}</Text>
        <Text style={styles.counter}>
          {mode === 'lesson'
            ? t('task.counter', { n: done.length + (shown ? 0 : 1), total: lessonTotal })
            : t('task.counter', { n: index + 1, total: queue!.length })}
        </Text>
      </View>
      <Gap size={space.md} />
      <TaskView key={`${task.id}-${mode === 'lesson' ? done.length : index}`} task={task} t={t} lang={lang} selection={selection} onSelect={setSelection} revealed={!!shown} />
      {shown && <ResultView task={task} result={shown} t={t} />}
      <Gap size={space.lg} />
      {!shown && <Button kind="ghost" title={t('common.toToday')} onPress={() => router.replace('/today')} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mode: { fontSize: 20, fontWeight: '700', color: colors.text },
  counter: { fontSize: 16, color: colors.muted },
  total: { fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: space.sm },
});
