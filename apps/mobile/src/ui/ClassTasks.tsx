import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { assignmentProgress, type ClassAssignment } from '@orleu/core';
import { loadClassTasks } from '../api/classroom';
import { BUNDLED_TASKS, SKILLS } from '../content/bundled';
import { skillTitle } from '../i18n';
import { useApp } from '../state/AppState';
import { deviceStore } from '../storage/device';
import { ProgressBar } from './kit';
import { Box, Button, Gap, Row, Txt, colors, space } from './kit';
import { Icon } from './Icon';

const TASKS = new Map(BUNDLED_TASKS.map((t) => [t.id, t]));

/**
 * What the teacher set for the student's class: a topic and how many tasks.
 * The list comes from the server; how far the student is comes from their own
 * log, so it is right the moment they answer, with or without a network.
 * Shows nothing for a student in no class, offline, or with nothing open.
 */
export function ClassTasks({ compact = false }: { compact?: boolean }) {
  const { user, log, t, lang } = useApp();
  const [list, setList] = useState<ClassAssignment[] | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (!user) return;
      // Asked even when this device never joined: the class is the student's, not the phone's (another device, a new login).
      const out = await loadClassTasks(deviceStore);
      if (!live) return;
      if (out.status === 'ok') {
        setList(out.value.assignments);
        const mine = await deviceStore.loadClass();
        if (out.value.code && (mine?.code !== out.value.code || mine?.name !== out.value.name)) await deviceStore.saveClass({ code: out.value.code, name: out.value.name });
      }
      // The class is gone on the server: forget it here too.
      else if (out.status === 'not_found') await deviceStore.clearClass();
    })();
    return () => {
      live = false;
    };
  }, [user]);

  const open = (list ?? []).map((a) => ({ a, done: assignmentProgress(log, a, (id) => TASKS.get(id)) })).filter((x) => !compact || x.done < x.a.count);
  if (!open.length) return null;
  const topic = (id: string) => skillTitle(lang, id, SKILLS.find((s) => s.id === id)?.title ?? id);

  return (
    <>
    <Box tint="sky" style={{ gap: space.md }}>
      <Row gap={space.sm}>
        <Icon name="bolt" size={20} color={colors.ink} />
        <Txt v="kicker">{t('v2.class.taskTitle')}</Txt>
      </Row>
      {open.map(({ a, done }) => (
        <View key={a.id} style={{ gap: 6 }}>
          <Txt v="label">{done >= a.count ? t('v2.class.taskDone', { topic: topic(a.skillId) }) : t('v2.class.taskProgress', { topic: topic(a.skillId), done, count: a.count })}</Txt>
          <ProgressBar value={(100 * done) / a.count} color={colors.blue} track="rgba(29,27,58,0.12)" />
          {done < a.count && (
            <Button small title={t('v2.class.taskStart')} onPress={() => router.push({ pathname: '/session', params: { mode: 'review', skill: a.skillId, n: String(a.count - done) } })} />
          )}
        </View>
      ))}
    </Box>
    {compact && <Gap size={space.md} />}
    </>
  );
}
