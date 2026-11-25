import { router } from 'expo-router';
import { answeredTaskIds } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Body, Button, Card, Gap, Label, Screen, Title } from '../src/ui/kit';

/** Reading material available offline: texts and explanations of tasks already answered. */
export default function Materials() {
  const { pack, log, t } = useApp();
  const answered = pack ? answeredTaskIds(pack, log) : new Set<string>();
  const tasks = pack ? pack.tasks.filter((task) => answered.has(task.id)) : [];

  return (
    <Screen footer={<Button kind="ghost" title={t('common.back')} onPress={() => router.back()} />}>
      <Title>{t('materials.title')}</Title>
      <Body muted>{tasks.length ? t('materials.body') : t('materials.empty')}</Body>
      <Gap />
      {tasks.map((task) => (
        <Card key={task.id}>
          <Body>{task.body}</Body>
          <Gap size={12} />
          <Label>{t('result.explanation')}</Label>
          <Body muted>{task.explanation}</Body>
        </Card>
      ))}
    </Screen>
  );
}
