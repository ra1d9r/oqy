import { useEffect, useState } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { zhumbakPack } from '../src/content/bundled';
import { answerFor, type Selection } from '../src/logic/session';
import { zhumbakCases } from '../src/logic/zhumbak';
import { useApp } from '../src/state/AppState';
import { Box, Button, Gap, Header, Loading, Notice, Panel, Screen, Txt, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';
import { markCaseSeen } from '../src/ui/CaseOfDay';
import { Review } from '../src/ui/Review';
import { TaskView } from '../src/ui/TaskView';

/** Unsent texts by case, so leaving the screen does not lose a long answer. Kept while the app is open. */
const drafts = new Map<string, string>();

/** One case of the library: the story and the answer, then the AI review when it arrives. */
export default function Case() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { ready, user, log, reviews, t, submit, setActivity } = useApp();
  const [text, setText] = useState(() => drafts.get(id ?? '') ?? '');

  useEffect(() => {
    setActivity('case');
    return () => setActivity(null);
  }, [setActivity]);
  // Opened: the «новое» dot of the case of the day goes out.
  useEffect(() => {
    if (id) markCaseSeen(id);
  }, [id]);

  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  // The case keeps its own language, whatever the interface is switched to.
  const pack = zhumbakPack(user.studentId, id?.startsWith('kk.') ? 'kk' : 'ru');
  const view = zhumbakCases(pack.tasks, log, reviews).find((c) => c.task.id === id);
  if (!view) return <Redirect href="/zhumbak" />;

  const { task, status } = view;
  const selection: Selection = { kind: 'text', text: view.answer ?? text };
  const answer = status === 'new' ? answerFor(task, selection) : null;

  const onSubmit = async () => {
    if (!answer) return;
    try {
      await submit(pack, task, answer);
      drafts.delete(task.id);
    } catch {
      // Already answered in another tab: the saved answer is shown instead.
    }
  };

  return (
    <Screen
      header={<Header title={t('v2.zh.caseNo', { n: view.number })} onBack={goBack} />}
      footer={status === 'new' ? <Button title={t('v2.zh.send')} onPress={onSubmit} disabled={!answer} /> : undefined}
    >
      <TaskView
        task={task}
        t={t}
        selection={selection}
        onSelect={(s) => {
          if (s.kind !== 'text') return;
          setText(s.text);
          drafts.set(task.id, s.text);
        }}
        revealed={status !== 'new'}
      />
      <Gap size={space.lg} />
      {status === 'new' && <Notice tone="sun" text={t('zhumbak.once')} />}
      {status === 'pending' && (
        <Box tint="sky">
          <Txt v="label">{t('result.openSaved')}</Txt>
          <Txt v="small" color={colors.ink} style={{ marginTop: 4 }}>
            {t('zhumbak.pendingBody')}
          </Txt>
        </Box>
      )}
      {status === 'graded' && view.review && (
        <>
          <Review review={view.review} t={t} />
          <Gap size={space.lg} />
          <Panel style={{ paddingVertical: 14 }}>
            <Txt v="kicker">{t('zhumbak.solution')}</Txt>
            <Txt v="small" color={colors.ink} style={{ marginTop: 6 }}>
              {task.explanation}
            </Txt>
          </Panel>
        </>
      )}
    </Screen>
  );
}
