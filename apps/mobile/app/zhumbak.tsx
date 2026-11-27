import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import type { ModuleName } from '@orleu/core';
import type { MessageKey } from '../src/i18n';
import { HARD_UNLOCK, zhumbaktar, type ZhItem, type ZhType } from '../src/logic/library';
import { taskTitle } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Appear } from '../src/ui/anim';
import { FigmaSvg } from '../src/ui/FigmaSvg';
import { Icon } from '../src/ui/Icon';
import type { IconName } from '../src/ui/icons';
import { DiffBars, Gap, Header, Loading, Notice, Row, Screen, Tag, Tile, Txt, TypeTag, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';
import { Section } from '../src/ui/Section';

const TYPE: Record<ZhType, { label: MessageKey; icon: IconName; tint: 'sky' | 'sun' | 'white' }> = {
  case: { label: 'v2.zh.investigation', icon: 'lens', tint: 'sky' },
  riddle: { label: 'v2.zh.riddle', icon: 'question', tint: 'sun' },
  hunt: { label: 'v2.zh.hunt', icon: 'bug', tint: 'white' },
};
const STATUS_BG = { new: colors.surface, pending: colors.sun, done: colors.okSoft, locked: colors.locked } as const;

/** Жұмбақтар of one subject in folding parts by type: investigations, riddles, error hunts (a filter hid what was there). The first part is open, the rest show their headers and counts. */
export default function Zhumbaktar() {
  const params = useLocalSearchParams<{ subject?: string }>();
  const module: ModuleName = params.subject === 'math' ? 'math' : 'reading';
  const { ready, user, log, reviews, t, lang } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const items = zhumbaktar(user.studentId, lang, module, log, reviews);
  const types = (['case', 'riddle', 'hunt'] as const).filter((ty) => items.some((i) => i.type === ty));

  return (
    <Screen header={<Header title={`${t('v2.zh.title')} · ${t(module === 'math' ? 'v2.subject.math' : 'v2.subject.read')}`} onBack={goBack} />} padTop={0}>
      <Gap size={space.sm} />
      {types.map((ty, ti) => {
        const of = items.filter((i) => i.type === ty);
        return (
          <Appear key={ty} index={ti}>
            <Section defaultOpen={ti === 0} title={t(`v2.zh.filter.${ty}` as MessageKey)} icon={TYPE[ty].icon} count={t('v2.section.done', { done: of.filter((i) => i.status === 'done').length, total: of.length })}>
              {of.map((item) => (
                <View key={item.task.id} style={{ marginBottom: space.md }}>
                  <ItemTile item={item} />
                </View>
              ))}
            </Section>
          </Appear>
        );
      })}
      <Gap size={space.sm} />
      <Notice text={t('v2.zh.levels', { n: HARD_UNLOCK })} />
    </Screen>
  );
}

function ItemTile({ item }: { item: ZhItem }) {
  const { t } = useApp();
  const ty = TYPE[item.type];
  const locked = item.status === 'locked';
  const title = item.task.format === 'investigation' ? item.task.title : item.task.format === 'riddle' || item.task.format === 'error_hunt' ? taskTitle({ body: item.task.question }) : taskTitle(item.task);
  const statusText =
    item.status === 'done' && item.score !== null && item.task.format !== 'riddle'
      ? t(item.type === 'hunt' && item.task.format === 'error_hunt' ? 'v2.zh.found' : 'v2.zh.score', { score: item.score, max: item.task.format === 'error_hunt' ? item.task.errors.length : item.task.format === 'math_find_error' ? 1 : 10 })
      : t(`v2.zh.status.${item.status}` as MessageKey);
  return (
    <Tile tint={locked ? 'white' : ty.tint} flat={locked} style={locked ? { opacity: 0.75 } : undefined} onPress={locked ? undefined : () => router.push(item.href)} label={title}>
      {/* The type is the section's title; the card keeps only its status. */}
      <Row style={{ justifyContent: 'flex-end' }}>
        {locked ? <Icon name="lock" size={18} color={colors.ink} /> : <Tag label={statusText} bg={STATUS_BG[item.status]} framed />}
      </Row>
      <Row gap={space.md} style={{ marginTop: space.md, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Txt v="label" style={{ fontSize: 16 }} numberOfLines={2}>
            {title}
          </Txt>
          <Row gap={6} style={{ marginTop: space.sm }}>
            <DiffBars level={item.level} />
            <Txt v="caption" color={colors.ink2}>
              {t(`v2.zh.level.${item.level}` as MessageKey)}
              {item.task.format === 'investigation' ? ` · ${t('v2.zh.testimonies', { n: item.task.suspects.length })}` : ''}
            </Txt>
          </Row>
          {locked && (
            <Txt v="caption" style={{ marginTop: 4 }}>
              {t('v2.zh.lockedNote', { n: HARD_UNLOCK })}
            </Txt>
          )}
        </View>
        {item.type === 'case' && <FigmaSvg name="lensQ" width={44} />}
        {item.type === 'riddle' && <FigmaSvg name="qmarks" width={40} />}
      </Row>
    </Tile>
  );
}
