import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import type { ModuleName } from '@orleu/core';
import { SKILLS, taskById } from '../src/content/bundled';
import { skillTitle } from '../src/i18n';
import { hasLittleData, masteryPercent } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Box, Button, Gap, Header, Loading, ProgressBar, Row, Screen, Txt, colors, space } from '../src/ui/kit';

/** After the level check: the score in each subject and how each skill came out. */
export default function Level() {
  const { ready, user, pack, profile, log, t, lang } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const scoreOf = (module: ModuleName) => {
    const entries = log.filter((e) => e.packId === pack?.id && e.localScore !== null && taskById(e.taskId)?.module === module);
    return { score: entries.reduce((s, e) => s + (e.localScore ?? 0), 0), max: entries.length };
  };

  return (
    <Screen header={<Header title={t('v2.setup.step3')} />} footer={<Button title={t('v2.common.continue')} onPress={() => router.replace('/account')} />}>
      <Txt v="d2" header>
        {t('v2.level.title')}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{t('v2.level.body')}</Txt>
      {(['reading', 'math'] as const).map((module) => {
        const { score, max } = scoreOf(module);
        const math = module === 'math';
        return (
          <View key={module}>
            <Gap size={space.lg} />
            <Box tint={math ? 'sky' : 'sun'} style={{ padding: 18 }}>
              <Txt v="kicker">{t(math ? 'v2.subject.math' : 'v2.subject.read')}</Txt>
              <Gap size={space.sm} />
              <Txt v="num" style={{ fontSize: 30, lineHeight: 34 }}>
                {score}
                <Txt v="label" color={colors.ink2}>
                  {' '}
                  / {max}
                </Txt>
              </Txt>
              <Gap size={space.sm} />
              {SKILLS.filter((s) => s.module === module).map((s) => {
                const state = profile?.skills.find((x) => x.skillId === s.id);
                const pct = state && !hasLittleData(state) ? masteryPercent(state.mastery) : null;
                return (
                  <Row key={s.id} style={{ marginTop: space.sm }}>
                    <Txt v="small" color={colors.ink} style={{ flex: 1 }}>
                      {skillTitle(lang, s.id, s.title)}
                    </Txt>
                    <Txt v="caption" color={colors.ink2}>
                      {pct === null ? t('v2.profile.littleData') : `${pct}%`}
                    </Txt>
                    <View style={{ width: 80 }}>
                      <ProgressBar value={pct ?? 0} color={math ? colors.blue : colors.sunInk} track="rgba(29,27,58,0.12)" />
                    </View>
                  </Row>
                );
              })}
            </Box>
          </View>
        );
      })}
    </Screen>
  );
}
