import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { packScoreOf } from '@orleu/core';
import { masteryPercent } from '../src/logic/session';
import { SKILLS } from '../src/content/bundled';
import { skillTitle } from '../src/i18n';
import { useApp } from '../src/state/AppState';
import { Box, Button, Gap, Header, Loading, ProgressBar, Row, Screen, Txt, colors, space } from '../src/ui/kit';

/** After the level check: the score and how each skill came out. */
export default function Level() {
  const { ready, user, pack, profile, log, t, lang } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const score = pack ? packScoreOf(log, pack) : { score: 0, maxScore: 0 };

  return (
    <Screen header={<Header title={t('v2.setup.step3')} />} footer={<Button title={t('v2.common.continue')} onPress={() => router.replace('/account')} />}>
      <Txt v="d2" header>
        {t('v2.level.title')}
      </Txt>
      <Gap size={space.sm} />
      <Txt>{t('v2.level.body')}</Txt>
      <Gap size={space.xl} />
      <Box tint="sun" style={{ padding: 18 }}>
        <Txt v="kicker">{t('v2.subject.read')}</Txt>
        <Gap size={space.sm} />
        <Txt v="num" style={{ fontSize: 30, lineHeight: 34 }}>
          {score.score}
          <Txt v="label" color={colors.ink2}>
            {' '}
            / {score.maxScore}
          </Txt>
        </Txt>
        <Gap size={space.md} />
        {(profile?.skills ?? []).map((s) => (
          <Row key={s.skillId} style={{ marginTop: space.sm }}>
            <Txt v="small" color={colors.ink} style={{ flex: 1 }}>
              {skillTitle(lang, s.skillId, SKILLS.find((k) => k.id === s.skillId)?.title ?? s.skillId)}
            </Txt>
            <Txt v="caption" color={colors.ink2}>
              {masteryPercent(s.mastery)}%
            </Txt>
            <View style={{ width: 90 }}>
              <ProgressBar value={masteryPercent(s.mastery)} color={colors.sunInk} track="rgba(29,27,58,0.12)" />
            </View>
          </Row>
        ))}
      </Box>
    </Screen>
  );
}
