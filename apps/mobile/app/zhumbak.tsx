import { useState } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import type { ModuleName } from '@orleu/core';
import type { MessageKey } from '../src/i18n';
import { HARD_UNLOCK, zhumbaktar, type ZhItem, type ZhType } from '../src/logic/library';
import { taskTitle } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Appear } from '../src/ui/anim';
import { FigmaSvg } from '../src/ui/FigmaSvg';
import { Icon } from '../src/ui/Icon';
import type { IconName } from '../src/ui/icons';
import { Chip, DiffBars, Gap, Header, Loading, Notice, Row, Screen, Tag, Tile, Txt, TypeTag, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';

const TYPE: Record<ZhType, { label: MessageKey; icon: IconName; tint: 'sky' | 'sun' | 'white' }> = {
  case: { label: 'v2.zh.investigation', icon: 'lens', tint: 'sky' },
  riddle: { label: 'v2.zh.riddle', icon: 'question', tint: 'sun' },
  hunt: { label: 'v2.zh.hunt', icon: 'bug', tint: 'white' },
};
const STATUS_BG = { new: colors.surface, pending: colors.sun, done: colors.okSoft, locked: colors.locked } as const;

/** Жұмбақтар of one subject: investigations, riddles and error hunts, with a type filter. */
export default function Zhumbaktar() {
  const params = useLocalSearchParams<{ subject?: string }>();
  const module: ModuleName = params.subject === 'math' ? 'math' : 'reading';
  const { ready, user, log, reviews, t, lang } = useApp();
  const [filter, setFilter] = useState<ZhType | 'all'>('all');
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const items = zhumbaktar(user.studentId, lang, module, log, reviews);
  const types = (['case', 'riddle', 'hunt'] as const).filter((ty) => items.some((i) => i.type === ty));
  const shown = items.filter((i) => filter === 'all' || i.type === filter);

  return (
    <Screen header={<Header title={`${t('v2.zh.title')} · ${t(module === 'math' ? 'v2.subject.math' : 'v2.subject.read')}`} onBack={goBack} />} padTop={0}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
        <Chip label={t('v2.zh.all')} on={filter === 'all'} onPress={() => setFilter('all')} />
        {types.map((ty) => (
          <Chip key={ty} label={t(`v2.zh.filter.${ty}` as MessageKey)} on={filter === ty} onPress={() => setFilter(ty)} />
        ))}
      </ScrollView>
      <Gap size={space.lg} />
      {shown.map((item, i) => (
        <Appear key={item.task.id} index={i} style={{ marginBottom: space.md }}>
          <ItemTile item={item} />
        </Appear>
      ))}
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
      <Row style={{ justifyContent: 'space-between' }}>
        <TypeTag label={t(ty.label)} icon={ty.icon} />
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
