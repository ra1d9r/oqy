import { router } from 'expo-router';
import { View } from 'react-native';
import { zhumbaktar } from '../../src/logic/library';
import { useApp } from '../../src/state/AppState';
import { Appear } from '../../src/ui/anim';
import { CaseOfDayCard, useCaseOfDay } from '../../src/ui/CaseOfDay';
import { FigmaSvg } from '../../src/ui/FigmaSvg';
import { EmptyHint, Gap, Row, Screen, Tile, Txt, TypeTag, colors, space } from '../../src/ui/kit';

/**
 * «Дело»: the case of the day on top, then the library of жұмбақтар by
 * subject (investigations, riddles, error hunts). The library screens are
 * the existing ones; this tab only leads to them.
 */
export default function Cases() {
  const { user, lang, log, reviews, t } = useApp();
  const { item, isNew } = useCaseOfDay();
  const subjects = (['reading', 'math'] as const).map((module) => {
    const items = user ? zhumbaktar(user.studentId, lang, module, log, reviews) : [];
    return { module, fresh: items.filter((i) => i.status === 'new').length, done: items.filter((i) => i.status === 'done').length };
  });

  return (
    <Screen padTop={space.md}>
      <Txt v="d1" header>
        {t('v2.tab.case')}
      </Txt>
      <Gap size={space.lg} />
      <Appear index={0}>{item ? <CaseOfDayCard item={item} isNew={isNew} /> : <EmptyHint icon="check" text={t('v2.cases.allDone')} />}</Appear>
      <Gap size={space.xl} />
      <Txt v="d3" header>
        {t('v2.cases.library')}
      </Txt>
      <Txt v="small" style={{ marginTop: 4 }}>
        {t('v2.cases.libraryBody')}
      </Txt>
      <Gap size={space.md} />
      {subjects.map(({ module, fresh, done }, i) => {
        const math = module === 'math';
        const subject = t(math ? 'v2.subject.math' : 'v2.subject.read');
        return (
          <Appear key={module} index={i + 1} style={{ marginBottom: space.md }}>
            <Tile tint={math ? 'white' : 'sun'} style={{ minHeight: 120 }} onPress={() => router.push({ pathname: '/zhumbak', params: { subject: module } })} label={`${t('v2.zh.title')} · ${subject}`}>
              <FigmaSvg name={math ? 'mathDice' : 'qmarks'} width={52} style={{ position: 'absolute', right: 14, top: 14 }} />
              <TypeTag label={t('v2.zh.title')} icon="lens" />
              <Txt v="d3" style={{ marginTop: space.sm, paddingRight: 64 }}>
                {t(math ? 'v2.practice.zhTitleMath' : 'v2.practice.zhTitle')} · {subject}
              </Txt>
              <Txt v="small" color={colors.ink} style={{ marginTop: 4, paddingRight: 40 }}>
                {t(math ? 'v2.practice.zhMath' : 'v2.practice.zhRead')}
              </Txt>
              <Row style={{ marginTop: space.sm }}>
                <Txt v="caption" color={colors.ink2}>
                  {t('v2.cases.count', { n: fresh, done })}
                </Txt>
              </Row>
            </Tile>
          </Appear>
        );
      })}
      <View style={{ height: space.sm }} />
    </Screen>
  );
}
