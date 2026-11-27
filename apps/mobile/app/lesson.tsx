import { useEffect, useState } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import type { ModuleName } from '@orleu/core';
import { lessonFor } from '../src/content/bundled';
import { routeView } from '../src/logic/routes';
import { useApp } from '../src/state/AppState';
import { Icon } from '../src/ui/Icon';
import { Box, Button, Gap, Header, Loading, Notice, Panel, Row, Screen, Txt, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';
import { fonts, routeColors } from '../src/ui/theme';

/**
 * A lesson of the textbook (stage 10): the theory of one route step, no
 * tasks. The rule, how to act, a worked example whose answer opens on a tap
 * (think first, then check), and the usual trap. At the bottom: the step's
 * tasks on the route (when open) and the next lesson.
 */
export default function Lesson() {
  const params = useLocalSearchParams<{ route?: string; step?: string }>();
  const module: ModuleName = params.route === 'math' ? 'math' : 'reading';
  const { ready, user, lang, log, t, lessonsRead, markLessonRead } = useApp();
  const [shown, setShown] = useState<string | null>(null);
  // Opening a lesson counts it as read (the fork on «Маршруты» shows how many per subject).
  const readKey = params.step ? `${module}:${params.step}` : null;
  useEffect(() => {
    if (ready && user && readKey && !lessonsRead.includes(readKey)) void markLessonRead(readKey);
  }, [ready, user, readKey, lessonsRead, markLessonRead]);
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;

  const view = routeView(module, lang, log);
  const states = view.states;
  const state = states.find((s) => s.step.id === params.step);
  const lesson = state ? lessonFor(module, lang, state.step.id) : undefined;
  if (!state || !lesson) return <Redirect href="/routes?view=book" />;
  const next = states[state.index + 1];
  const c = routeColors[module === 'math' ? 'math' : 'read'];
  const open = shown === lesson.stepId;
  const subject = t(module === 'math' ? 'v2.subject.math' : 'v2.subject.read');

  return (
    <Screen
      header={<Header title={t('v2.book.title')} onBack={goBack} />}
      footer={
        <>
          {state.status !== 'locked' && (
            <Button
              title={t(state.status === 'done' ? 'v2.book.repeatTasks' : 'v2.book.toTasks')}
              onPress={() => router.push({ pathname: '/session', params: { mode: 'step', route: module, step: state.step.id } })}
            />
          )}
          {next && (
            <Button
              kind={state.status === 'locked' ? 'primary' : 'secondary'}
              title={t('v2.book.next', { title: next.step.title })}
              onPress={() => router.replace({ pathname: '/lesson', params: { route: module, step: next.step.id } })}
            />
          )}
        </>
      }
      padTop={0}
    >
      <Txt v="caption" color={c.text} style={{ fontFamily: fonts.extra }}>
        {subject.toUpperCase()} · {t('v2.paths.chapter', { n: state.chapterIndex + 1 }).toUpperCase()} · {state.chapter.title.toUpperCase()}
      </Txt>
      <Txt v="d2" header style={{ marginTop: space.sm }}>
        {state.step.title}
      </Txt>

      <Gap size={space.lg} />
      <Box tint={module === 'math' ? 'sky' : 'sun'} style={{ padding: 16 }}>
        <Row gap={8}>
          <Icon name="book" size={18} color={colors.ink} />
          <Txt v="kicker">{t('v2.book.rule')}</Txt>
        </Row>
        <Txt v="body" color={colors.ink} style={{ marginTop: space.sm }}>
          {lesson.rule}
        </Txt>
      </Box>

      <Gap size={space.lg} />
      <Txt v="kicker">{t('v2.book.how')}</Txt>
      <View style={{ marginTop: space.sm, gap: space.sm }}>
        {lesson.how.map((h, i) => (
          <Row key={i} gap={10} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
              <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.black, fontSize: 12, lineHeight: 14 }}>
                {i + 1}
              </Txt>
            </View>
            <Txt v="body" color={colors.ink} style={{ flex: 1 }}>
              {h}
            </Txt>
          </Row>
        ))}
      </View>

      <Gap size={space.lg} />
      <Panel style={{ paddingVertical: 14 }}>
        <Txt v="kicker">{t('v2.book.example')}</Txt>
        <Txt v="body" color={colors.ink} style={{ marginTop: space.sm }}>
          {lesson.example.question}
        </Txt>
        <Gap size={space.md} />
        {open ? (
          <Box tint="white" style={{ padding: 12, borderWidth: 2, borderColor: colors.ok }}>
            <Txt v="small" color={colors.ink}>
              {lesson.example.answer}
            </Txt>
          </Box>
        ) : (
          <Button small kind="secondary" title={t('v2.book.showAnswer')} onPress={() => setShown(lesson.stepId)} />
        )}
      </Panel>

      <Gap size={space.lg} />
      <Notice tone="sun" icon="info" text={`${t('v2.book.trap')}: ${lesson.trap}`} />
      {state.status === 'locked' && (
        <>
          <Gap size={space.md} />
          <Txt v="caption">{t('v2.book.lockedNote')}</Txt>
        </>
      )}
    </Screen>
  );
}
