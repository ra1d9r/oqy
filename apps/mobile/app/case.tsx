import { useEffect, useState } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { zhumbakPack } from '../src/content/bundled';
import { answerFor, type Selection } from '../src/logic/session';
import { zhumbakCases } from '../src/logic/zhumbak';
import { useApp } from '../src/state/AppState';
import { ReviewItem } from '../src/ui/cards';
import { Body, Button, Card, CardHeader, Gap, Label, Loading, Notice, Screen, Title } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';
import { TaskView } from '../src/ui/TaskView';

/** Unsent texts by case, so leaving the screen does not lose a long answer. Kept while the app is open. */
const drafts = new Map<string, string>();

/** One zhumbak of the library: the story and the answer, then the AI review when it arrives. */
export default function Case() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { ready, user, log, reviews, t, lang, submit, setActivity } = useApp();
  const [text, setText] = useState(() => drafts.get(id ?? '') ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setActivity('case');
    return () => setActivity(null);
  }, [setActivity]);

  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/onboarding" />;
  // The case keeps its own language, whatever the interface is switched to.
  const pack = zhumbakPack(user.studentId, id?.startsWith('kk.') ? 'kk' : 'ru');
  const view = zhumbakCases(pack.tasks, log, reviews).find((c) => c.task.id === id);
  if (!view) return <Redirect href="/zhumbak" />;

  const { task, status } = view;
  const selection: Selection = { kind: 'text', text: view.answer ?? text };
  const answer = status === 'new' ? answerFor(task, selection) : null;

  const onSubmit = async () => {
    if (!answer || busy) return;
    setBusy(true);
    try {
      await submit(pack, task, answer);
      drafts.delete(task.id);
    } catch {
      // Already answered in another tab: the saved answer is shown instead.
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      footer={
        <>
          {status === 'new' && <Button title={t('task.submit')} onPress={() => void onSubmit()} disabled={!answer || busy} />}
          <Button kind="ghost" title={t('common.back')} onPress={goBack} />
        </>
      }
    >
      <Title>{t('zhumbak.number', { n: view.number })}</Title>
      <Gap size={8} />
      <TaskView
        task={task}
        t={t}
        lang={lang}
        selection={selection}
        onSelect={(s) => {
          if (s.kind !== 'text') return;
          setText(s.text);
          drafts.set(task.id, s.text);
        }}
        revealed={status !== 'new'}
      />
      {status === 'pending' && (
        <Card style={{ marginTop: 16 }}>
          <CardHeader icon="sync" title={t('result.openSaved')} />
          <Body>{t('zhumbak.pendingBody')}</Body>
        </Card>
      )}
      {status === 'graded' && view.review && (
        <>
          <Card style={{ marginTop: 16 }}>
            <CardHeader icon="sparkles" title={t('today.reviewsTitle')} />
            <ReviewItem review={view.review} expanded />
          </Card>
          <Card>
            <Label>{t('zhumbak.solution')}</Label>
            <Body>{task.explanation}</Body>
          </Card>
        </>
      )}
      {status === 'new' && <Notice text={t('zhumbak.once')} />}
    </Screen>
  );
}
