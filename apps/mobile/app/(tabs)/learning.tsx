import { router } from 'expo-router';
import { BUNDLED_TASKS } from '../../src/content/bundled';
import { readingTasks } from '../../src/logic/session';
import { useApp } from '../../src/state/AppState';
import { LessonCard, ReadingItem } from '../../src/ui/cards';
import { Body, Button, Card, CardHeader, Gap, Title } from '../../src/ui/kit';
import { TabScreen } from '../../src/ui/TabScreen';

/** Learning: the lesson, a second pass over the pack, texts already solved. */
export default function Learning() {
  const { pack, log, t } = useApp();
  const texts = readingTasks(log, [...(pack?.tasks ?? []), ...BUNDLED_TASKS]);
  const started = !!pack && log.some((e) => e.packId === pack.id);

  return (
    <TabScreen>
      <Title>{t('tabs.learning')}</Title>
      <Gap size={8} />
      <LessonCard />

      {started && (
        <Card>
          <CardHeader icon="replay" title={t('session.practice')} />
          <Body muted>{t('done.replayNote')}</Body>
          <Gap size={12} />
          <Button kind="secondary" title={t('done.replay')} onPress={() => router.push('/session?mode=practice')} />
        </Card>
      )}

      <Card>
        <CardHeader icon="book" title={t('materials.title')} />
        <Body muted>{texts.length ? t('materials.body') : t('materials.empty')}</Body>
        {texts.length > 0 && <Gap size={12} />}
        {texts.map((task) => (
          <ReadingItem key={task.id} task={task} />
        ))}
      </Card>
    </TabScreen>
  );
}
