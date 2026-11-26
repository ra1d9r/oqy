import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { zhumbakPack } from '../src/content/bundled';
import { taskTitle } from '../src/logic/session';
import { byStatus, zhumbakCases } from '../src/logic/zhumbak';
import type { MessageKey } from '../src/i18n';
import { useApp } from '../src/state/AppState';
import { FigmaSvg } from '../src/ui/FigmaSvg';
import { Gap, Header, Loading, Notice, Row, Screen, Tag, Tile, Txt, TypeTag, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';

const STATUS_BG = { new: colors.surface, pending: colors.sun, graded: colors.okSoft } as const;

/** Жұмбақтар of a subject: all the cases are on the device. */
export default function Zhumbaktar() {
  const { ready, user, log, reviews, t, lang } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const cases = [...zhumbakCases(zhumbakPack(user.studentId, lang).tasks, log, reviews)].sort(byStatus);

  return (
    <Screen header={<Header title={t('v2.zh.title')} onBack={goBack} />}>
      {cases.map((c) => (
        <View key={c.task.id} style={{ marginBottom: space.md }}>
          <Tile tint="sky" onPress={() => router.push({ pathname: '/case', params: { id: c.task.id } })} label={t('v2.zh.caseNo', { n: c.number })}>
            <Row style={{ justifyContent: 'space-between' }}>
              <TypeTag label={t('v2.zh.investigation')} icon="lens" />
              <Tag label={c.status === 'graded' && c.review ? t('today.reviewScore', { score: c.review.score }) : t(`v2.zh.status.${c.status}` as MessageKey)} bg={STATUS_BG[c.status]} framed />
            </Row>
            <Row gap={space.md} style={{ marginTop: space.md, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Txt v="label" style={{ fontSize: 16 }}>
                  {t('v2.zh.caseNo', { n: c.number })}
                </Txt>
                <Txt v="small" numberOfLines={2}>
                  {taskTitle(c.task)}
                </Txt>
              </View>
              <FigmaSvg name="lensQ" width={44} />
            </Row>
          </Tile>
        </View>
      ))}
      <Gap size={space.sm} />
      <Notice text={t('v2.zh.moreSoon')} />
    </Screen>
  );
}
