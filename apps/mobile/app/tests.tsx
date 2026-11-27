import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { isClosedTask, type ModuleName } from '@orleu/core';
import { taskById } from '../src/content/bundled';
import { routeView } from '../src/logic/routes';
import { useApp } from '../src/state/AppState';
import { Appear } from '../src/ui/anim';
import { Icon } from '../src/ui/Icon';
import { Gap, Header, Loading, ProgressBar, Row, Screen, Tile, Txt, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';

/**
 * Tests by topic: the chapters of a route as drills. A drill mixes the
 * closed tasks of a chapter, is checked on the device and never moves the
 * route; accuracy comes from answers already logged on the route.
 */
export default function Tests() {
  const params = useLocalSearchParams<{ subject?: string }>();
  const module: ModuleName = params.subject === 'math' ? 'math' : 'reading';
  const { ready, user, log, t, lang } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const view = routeView(module, lang, log);
  const color = module === 'math' ? colors.blue : colors.sunInk;

  return (
    <Screen header={<Header title={`${t('v2.practice.tests')} · ${t(module === 'math' ? 'v2.subject.math' : 'v2.subject.read')}`} onBack={goBack} />} padTop={0}>
      <Txt v="small">{t('v2.tests.body')}</Txt>
      <Gap size={space.lg} />
      {view.route.chapters.map((chapter, i) => {
        const ids = chapter.steps.flatMap((s) => s.taskIds).filter((id) => {
          const task = taskById(id);
          return !!task && isClosedTask(task);
        });
        const scored = log.filter((e) => ids.includes(e.taskId) && e.localScore !== null);
        const pct = scored.length ? Math.round((100 * scored.filter((e) => (e.localScore ?? 0) > 0).length) / scored.length) : null;
        return (
          <Appear key={chapter.id} index={i} style={{ marginBottom: space.md }}>
            <Tile
              tint="white"
              onPress={() => router.push({ pathname: '/session', params: { mode: 'drill', route: module, chapter: chapter.id } })}
              label={chapter.title}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt v="label" style={{ fontSize: 16, flex: 1 }}>
                  {chapter.title}
                </Txt>
                <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.button, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="chev" size={16} strokeWidth={2.4} color={colors.ink} />
                </View>
              </Row>
              <Txt v="caption" style={{ marginTop: 4 }}>
                {t('v2.tests.meta', { count: ids.length })} · {pct === null ? t('v2.tests.noData') : t('v2.tests.accuracy', { pct })}
              </Txt>
              {pct !== null && (
                <View style={{ marginTop: space.sm }}>
                  <ProgressBar value={pct} color={color} />
                </View>
              )}
            </Tile>
          </Appear>
        );
      })}
    </Screen>
  );
}
