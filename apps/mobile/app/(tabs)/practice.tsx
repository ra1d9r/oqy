import { useState } from 'react';
import { router, type Href } from 'expo-router';
import { View } from 'react-native';
import { localDay, type ModuleName } from '@orleu/core';
import { SKILLS } from '../../src/content/bundled';
import { skillTitle, type MessageKey } from '../../src/i18n';
import { zhumbaktar } from '../../src/logic/library';
import { reviewSource, routeView } from '../../src/logic/routes';
import { remainingTasks } from '../../src/logic/session';
import { studentReview, todayProgress } from '../../src/logic/stats';
import { useApp } from '../../src/state/AppState';
import { FigmaSvg } from '../../src/ui/FigmaSvg';
import { Icon } from '../../src/ui/Icon';
import { Gap, Row, Screen, Seg, Tile, Txt, TypeTag, colors, space } from '../../src/ui/kit';
import type { Tint } from '../../src/ui/theme';

type Section = 'today' | ModuleName;

interface TodayItem {
  key: string;
  subject: ModuleName;
  format: string;
  title: string;
  meta: string;
  href: Href;
  done: boolean;
}

/**
 * Practice: today's tasks (reading and maths mixed), or free training in a
 * subject, where the student first picks the format: жұмбақтар or tests.
 */
export default function Practice() {
  const { user, pack, log, synced, reviews, t, lang } = useApp();
  const [section, setSection] = useState<Section>('today');
  const left = pack ? remainingTasks(pack, log, synced).length : 0;
  const today = user ? todayItems(user.studentId, lang, pack ? left : 0, log, reviews, t, studentReview(log, reviews, pack)) : [];
  // The same «N из 4» as on Home; the list below is what to do next, not the count.
  const progress = todayProgress(log);

  return (
    <Screen padTop={space.md}>
      <Txt v="d1" header>
        {t('v2.tab.practice')}
      </Txt>
      <Gap size={space.lg} />
      <Seg
        items={[
          { key: 'today', label: t('v2.practice.today') },
          { key: 'reading', label: t('v2.subject.read') },
          { key: 'math', label: t('v2.subject.math') },
        ]}
        value={section}
        onChange={setSection}
      />

      {section === 'today' ? (
        <>
          <Gap size={space.xl} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt v="d3" header>
              {t('v2.practice.todayTitle')}
            </Txt>
            <Txt v="caption">{t('v2.practice.doneOf', { n: progress.done, total: progress.goal })}</Txt>
          </Row>
          <Txt v="small" style={{ marginTop: 4 }}>
            {t('v2.practice.todayBody')}
          </Txt>
          <Gap size={space.md} />
          {today.map((x) => (
            <TaskTile key={x.key} item={x} t={t} />
          ))}
        </>
      ) : (
        <Formats module={section} />
      )}
    </Screen>
  );
}

/** Today: the lesson of the day, topics due for review, the current step of each route, one new zhumbak. */
function todayItems(
  studentId: string,
  lang: 'ru' | 'kk',
  left: number,
  log: Parameters<typeof routeView>[2],
  reviews: Parameters<typeof zhumbaktar>[4],
  t: (k: MessageKey, p?: Record<string, string | number>) => string,
  spaced: ReturnType<typeof studentReview>,
): TodayItem[] {
  const items: TodayItem[] = [
    {
      key: 'lesson',
      subject: 'reading',
      format: t('v2.practice.lesson'),
      title: left > 0 ? t('v2.practice.lessonTitle') : t('v2.home.allDone'),
      meta: left > 0 ? t('v2.home.left', { count: left }) : t('v2.home.allDoneBody'),
      href: '/session',
      done: left === 0,
    },
  ];
  // Spaced review (SM-2): due topics that still have tasks to ask today, the most overdue first.
  const day = localDay(new Date());
  for (const topic of spaced.due) {
    if (items.filter((i) => i.key.startsWith('review-')).length >= MAX_REVIEWS) break;
    if (!reviewSource(studentId, lang, topic.skillId, log, day)) continue;
    const skill = SKILLS.find((s) => s.id === topic.skillId);
    items.push({
      key: `review-${topic.skillId}`,
      subject: topic.module,
      format: t('v2.practice.review'),
      title: skillTitle(lang, topic.skillId, skill?.title ?? topic.skillId),
      meta: topic.overdueDays > 0 ? t('v2.practice.reviewOverdue', { n: topic.overdueDays }) : t('v2.practice.reviewDue'),
      href: { pathname: '/session', params: { mode: 'review', skill: topic.skillId } },
      done: false,
    });
  }
  for (const module of ['reading', 'math'] as const) {
    const { current } = routeView(module, lang, log);
    if (!current) continue;
    items.push({
      key: `step-${module}`,
      subject: module,
      format: t('v2.paths.stepN', { n: current.index + 1 }),
      title: current.step.title,
      meta: t('v2.practice.stepMeta', { n: current.answered, total: current.total }),
      href: { pathname: '/session', params: { mode: 'step', route: module, step: current.step.id } },
      done: false,
    });
  }
  const zh = [...zhumbaktar(studentId, lang, 'reading', log, reviews), ...zhumbaktar(studentId, lang, 'math', log, reviews)].find((i) => i.status === 'new');
  if (zh) {
    items.push({
      key: 'zh',
      subject: zh.task.module,
      format: t(zh.type === 'case' ? 'v2.zh.investigation' : zh.type === 'riddle' ? 'v2.zh.riddle' : 'v2.zh.hunt'),
      title: zh.task.format === 'investigation' ? zh.task.title : zh.task.question.split(/[.?]/)[0] ?? '',
      meta: t(`v2.zh.level.${zh.level}` as MessageKey),
      href: zh.href,
      done: false,
    });
  }
  return items;
}

/** Review cards in «Сегодня»; the rest wait for the next day or the plan (stage 4). */
const MAX_REVIEWS = 2;

const SUBJECT_TINT: Record<ModuleName, Tint> = { reading: 'sun', math: 'sky' };

function TaskTile({ item, t }: { item: TodayItem; t: (k: MessageKey) => string }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Tile
        tint={item.done ? 'white' : SUBJECT_TINT[item.subject]}
        flat={item.done}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 14 }}
        onPress={() => router.push(item.href)}
        label={item.title}
      >
        <View style={{ flex: 1 }}>
          <Row gap={6}>
            <TypeTag label={t(item.subject === 'math' ? 'v2.subject.math' : 'v2.subject.read')} />
            <Txt v="kicker" color={colors.ink} numberOfLines={1} style={{ flexShrink: 1 }}>
              {item.format}
            </Txt>
          </Row>
          <Txt v="label" style={{ marginTop: space.sm }} numberOfLines={2}>
            {item.title}
          </Txt>
          <Txt v="small">{item.meta}</Txt>
        </View>
        <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, backgroundColor: item.done ? colors.okSoft : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={item.done ? 'check' : 'chev'} size={16} strokeWidth={2.4} color={colors.ink} />
        </View>
      </Tile>
    </View>
  );
}

/** A subject: pick the format first. */
function Formats({ module }: { module: ModuleName }) {
  const { t } = useApp();
  const math = module === 'math';
  return (
    <>
      <Gap size={space.lg} />
      <Txt v="small">{t('v2.practice.freeNote')}</Txt>
      <Gap size={space.md} />
      <Tile tint="sun" style={{ minHeight: 150 }} onPress={() => router.push({ pathname: '/zhumbak', params: { subject: module } })} label={t('v2.zh.title')}>
        <FigmaSvg name="lensQ" width={62} style={{ position: 'absolute', right: 12, top: 12 }} />
        <View style={{ marginTop: 56 }}>
          <TypeTag label={t('v2.zh.title')} icon="lens" />
        </View>
        <Txt v="d3" style={{ marginTop: space.sm }}>
          {t(math ? 'v2.practice.zhTitleMath' : 'v2.practice.zhTitle')}
        </Txt>
        <Txt v="small" color={colors.ink} style={{ marginTop: 4 }}>
          {t(math ? 'v2.practice.zhMath' : 'v2.practice.zhRead')}
        </Txt>
      </Tile>
      <Gap size={space.md} />
      <Tile tint="sky" style={{ minHeight: 150 }} onPress={() => router.push({ pathname: '/tests', params: { subject: module } })} label={t('v2.practice.testsTitle')}>
        <FigmaSvg name={math ? 'mathGraph' : 'rmReading'} width={math ? 74 : 82} style={{ position: 'absolute', right: 12, top: 12 }} />
        <View style={{ marginTop: 56 }}>
          <TypeTag label={t('v2.practice.tests')} icon="practice" />
        </View>
        <Txt v="d3" style={{ marginTop: space.sm }}>
          {t('v2.practice.testsTitle')}
        </Txt>
        <Txt v="small" color={colors.ink} style={{ marginTop: 4 }}>
          {t(math ? 'v2.practice.testsMath' : 'v2.practice.testsRead')}
        </Txt>
      </Tile>
    </>
  );
}
