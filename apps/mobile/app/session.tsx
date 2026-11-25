import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { packScoreOf, type Task } from '@orleu/core';
import { answerFor, checkPractice, remainingTasks, shuffled, type Selection } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Body, Button, Card, Gap, Screen, Title, colors, space } from '../src/ui/kit';
import { ResultView, TaskView, type ShownResult } from '../src/ui/TaskView';

type Mode = 'lesson' | 'diagnostic' | 'practice';

/**
 * Solving tasks one by one. Lesson and diagnostic answers are checked on the
 * device and logged; practice (second pass in random order) is only checked,
 * never logged, so it cannot change the profile.
 */
export default function Session() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: Mode = params.mode === 'diagnostic' || params.mode === 'practice' ? params.mode : 'lesson';
  const { ready, user, pack, log, t, lang, submit, updateUser } = useApp();

  // The queue is fixed when the session starts, so it does not shift under the student.
  const [queue, setQueue] = useState<Task[] | null>(null);
  const [index, setIndex] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [shown, setShown] = useState<ShownResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [practiceScore, setPracticeScore] = useState({ score: 0, max: 0 });

  useEffect(() => {
    if (!ready || queue || !pack) return;
    setQueue(mode === 'practice' ? shuffled(pack.tasks) : remainingTasks(pack, log));
  }, [ready, queue, pack, log, mode]);

  if (ready && !user) return <Redirect href="/onboarding" />;
  if (ready && !pack) return <Redirect href="/today" />;
  if (!queue || !pack) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }
  if (queue.length === 0) return <Redirect href="/done" />;

  const task = queue[index];
  const finished = !task;
  const answer = task && selection ? answerFor(task, selection) : null;

  const onSubmit = async () => {
    if (!task || !answer || busy) return;
    setBusy(true);
    try {
      if (mode === 'practice') {
        const res = checkPractice(task, answer);
        if (res) {
          const next = { score: practiceScore.score + res.score, max: practiceScore.max + res.maxScore };
          setPracticeScore(next);
          setShown({ kind: 'closed', correct: res.correct, taskScore: { score: res.score, max: res.maxScore }, packScore: next, practice: true });
        } else {
          setShown({ kind: 'open', practice: true });
        }
      } else {
        const outcome = await submit(pack, task, answer);
        setShown(
          outcome.result
            ? {
                kind: 'closed',
                correct: outcome.result.correct,
                taskScore: { score: outcome.result.score, max: outcome.result.maxScore },
                packScore: { score: outcome.packScore.score, max: outcome.packScore.maxScore },
                practice: false,
              }
            : { kind: 'open', practice: false },
        );
      }
    } catch {
      // Already answered on another screen: just move on.
      setShown(null);
      setIndex((i) => i + 1);
    } finally {
      setBusy(false);
    }
  };

  const onNext = async () => {
    setSelection(null);
    setShown(null);
    const nextIndex = index + 1;
    setIndex(nextIndex);
    if (nextIndex >= queue.length && mode === 'diagnostic' && user?.diagnostic === 'pending') {
      await updateUser({ diagnostic: 'done' });
    }
  };

  if (finished) {
    const total = mode === 'practice' ? practiceScore : (() => {
      const s = packScoreOf(log, pack);
      return { score: s.score, max: s.maxScore };
    })();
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
        <Text style={styles.counter}>{t('task.counter', { n: index + 1, total: queue.length })}</Text>
      </View>
      <Gap size={space.md} />
      <TaskView key={`${task.id}-${index}`} task={task} t={t} lang={lang} selection={selection} onSelect={setSelection} revealed={!!shown} />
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
