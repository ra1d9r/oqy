import { useState } from 'react';
import { router, type Href } from 'expo-router';
import { View } from 'react-native';
import { zhumbakLevel, type ModuleName, type PlanItem, PLAN_SIZE } from '@orleu/core';
import { SKILLS, taskById } from '../../src/content/bundled';
import { skillTitle, type MessageKey } from '../../src/i18n';
import { planItemHref, todayPlan, type TodayPlan } from '../../src/logic/plan';
import { routeView } from '../../src/logic/routes';
import { aiReviews, remainingTasks } from '../../src/logic/session';
import { Review } from '../../src/ui/Review';
import { studentReview } from '../../src/logic/stats';
import { useApp } from '../../src/state/AppState';
import { Appear } from '../../src/ui/anim';
import { FigmaSvg } from '../../src/ui/FigmaSvg';
import { GoalDialog } from '../../src/ui/GoalDialog';
import { Icon } from '../../src/ui/Icon';
import { Section } from '../../src/ui/Section';
import { Gap, Row, Screen, Tile, Txt, TypeTag, colors, space, EmptyHint, Chip } from '../../src/ui/kit';
import type { Tint } from '../../src/ui/theme';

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
 * Practice: today's tasks in two folding parts, «Чтение» and «Математика»
 * (one mixed list read as a jumble), then what belongs to both — the lesson
 * of the day and the offline course. The routes are on their own tab and the
 * жұмбақтар library on «Дело»; free tests by chapter stay at the bottom.
 */
export default function Practice() {
  const { user, pack, log, synced, reviews, plan, courseFile, t, lang } = useApp();
  const [goalOpen, setGoalOpen] = useState(false);
  const left = pack ? remainingTasks(pack, log, synced).length : 0;
  // AI reviews of the latest «почему?» answers (methods): the student sees what the AI thought of the reasoning.
  const whys = aiReviews(log, reviews, 2, ['explanation']);
  // The same «N из 4» as on Home: the items of the plan done today.
  const progress = todayPlan(log, reviews, plan, lang, new Date(), user?.dailyGoal);
  const today = user ? todayItems(lang, pack ? left : 0, log, progress, studentReview(log, reviews, pack), t) : [];
  // The offline course of the day, beside the plan (stage 5).
  if (user) {
    const answered = courseFile ? courseFile.entries.length : 0;
    const total = courseFile ? courseFile.course.blocks.reduce((a, b) => a + b.tasks.length, 0) : 0;
    today.push({
      key: 'course',
      subject: 'math',
      format: t('v2.course.kicker'),
      title: t('v2.course.title'),
      meta: !courseFile
        ? t('v2.course.metaNone')
        : courseFile.status === 'open'
          ? t('v2.course.metaOpen', { n: answered, total })
          : courseFile.status === 'queued'
            ? t('v2.course.queued')
            : t('v2.course.sent'),
      href: '/course',
      done: courseFile?.status === 'sent',
    });
  }

  const goal = user?.dailyGoal ?? PLAN_SIZE;
  return (
    <Screen padTop={space.md} overlay={<GoalDialog visible={goalOpen} onClose={() => setGoalOpen(false)} />}>
      <Txt v="d1" header>
        {t('v2.tab.practice')}
      </Txt>
      <Gap size={space.xl} />
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Txt v="d3" header>
            {t('v2.practice.todayTitle')}
          </Txt>
          <Txt v="caption" color={colors.ink2} style={{ marginTop: 2 }}>
            {t('v2.practice.doneOf', { n: progress.done, total: progress.total })}
          </Txt>
        </View>
        {/* The daily goal: how many items the plan of the day has. Done items stay when it changes. */}
        {user && <Chip role="button" label={user.dailyMinutes ? t('v2.minutes.chip', { m: user.dailyMinutes }) : t('v2.goal.chip', { n: goal })} icon="pencil" a11yLabel={t('v2.goal.edit', { n: goal })} onPress={() => setGoalOpen(true)} />}
      </Row>
      <Txt v="small" style={{ marginTop: space.sm }}>
        {progress.plan.rationale ?? t('v2.practice.todayBody')}
      </Txt>
      <Gap size={space.md} />
      {progress.total > 0 && progress.done === progress.total && (
        <>
          <EmptyHint icon="check" text={t('v2.empty.allDone')} />
          <Gap size={space.md} />
        </>
      )}
      {(['reading', 'math'] as const).map((subject, si) => {
        const items = today.filter((x) => x.subject === subject && !EXTRA.has(x.key));
        if (items.length === 0) return null;
        return (
          <Appear key={subject} index={si}>
            <Section
              title={t(subject === 'math' ? 'v2.subject.math' : 'v2.subject.read')}
              icon={subject === 'math' ? 'sigma' : 'book'}
              count={t('v2.section.done', { done: items.filter((x) => x.done).length, total: items.length })}
            >
              {items.map((x) => (
                <TaskTile key={x.key} item={x} t={t} />
              ))}
            </Section>
          </Appear>
        );
      })}
      {today.some((x) => EXTRA.has(x.key)) && (
        <Appear index={2}>
          <Section title={t('v2.practice.more')} icon="bolt">
            {today
              .filter((x) => EXTRA.has(x.key))
              .map((x) => (
                <TaskTile key={x.key} item={x} t={t} />
              ))}
          </Section>
        </Appear>
      )}
      {whys.length > 0 && (
        <>
          <Gap size={space.xl} />
          <Txt v="d3" header>
            {t('v2.why.recent')}
          </Txt>
          <Txt v="small" style={{ marginTop: 4 }}>
            {t('v2.why.recentBody')}
          </Txt>
          {whys.map((r) => {
            const task = taskById(r.taskId);
            return (
              <View key={r.entryId} style={{ marginTop: space.lg }}>
                <Review review={r} t={t} task={task ? (task.format === 'investigation' ? task.title : task.question) : undefined} />
              </View>
            );
          })}
        </>
      )}
      <FreeTests />
    </Screen>
  );
}

/**
 * Today: the four items of the plan (the server's AI plan for today, or the
 * device's own), then the lesson of the day as an extra.
 */
function todayItems(
  lang: 'ru' | 'kk',
  left: number,
  log: Parameters<typeof routeView>[2],
  today: TodayPlan,
  spaced: ReturnType<typeof studentReview>,
  t: (k: MessageKey, p?: Record<string, string | number>) => string,
): TodayItem[] {
  const items = today.items.map(({ item, done }) => planTile(item, done, lang, log, spaced, t));
  items.push({
    key: 'lesson',
    subject: 'reading',
    format: t('v2.practice.lesson'),
    title: left > 0 ? t('v2.practice.lessonTitle') : t('v2.home.allDone'),
    meta: left > 0 ? t('v2.home.left', { count: left }) : t('v2.home.allDoneBody'),
    href: '/session',
    done: left === 0,
  });
  return items;
}

function planTile(
  item: PlanItem,
  done: boolean,
  lang: 'ru' | 'kk',
  log: Parameters<typeof routeView>[2],
  spaced: ReturnType<typeof studentReview>,
  t: (k: MessageKey, p?: Record<string, string | number>) => string,
): TodayItem {
  const base = { key: item.id, subject: item.module, href: planItemHref(item) as Href, done };
  switch (item.kind) {
    case 'review':
    case 'topic': {
      const id = item.skillId ?? '';
      const overdue = spaced.topics.find((x) => x.skillId === id)?.overdueDays ?? 0;
      return {
        ...base,
        format: t(item.kind === 'review' ? 'v2.practice.review' : 'v2.practice.topic'),
        title: skillTitle(lang, id, SKILLS.find((s) => s.id === id)?.title ?? id),
        meta: item.kind === 'topic' ? t('v2.practice.topicMeta') : overdue > 0 ? t('v2.practice.reviewOverdue', { n: overdue }) : t('v2.practice.reviewDue'),
      };
    }
    case 'step': {
      const state = routeView(item.module, lang, log).states.find((s) => s.step.id === item.stepId);
      return {
        ...base,
        format: t('v2.paths.stepN', { n: (state?.index ?? 0) + 1 }),
        title: state?.step.title ?? '',
        meta: t('v2.practice.stepMeta', { n: state?.answered ?? 0, total: state?.total ?? 0 }),
      };
    }
    case 'zhumbak': {
      const task = taskById(item.taskId ?? '');
      const format = task?.format;
      return {
        ...base,
        format: t(format === 'riddle' ? 'v2.zh.riddle' : format === 'error_hunt' || format === 'math_find_error' ? 'v2.zh.hunt' : 'v2.zh.investigation'),
        title: !task ? '' : task.format === 'investigation' ? task.title : (task.question.split(/[.?]/)[0] ?? ''),
        meta: task ? t(`v2.zh.level.${zhumbakLevel(task.difficulty)}` as MessageKey) : '',
      };
    }
  }
}

const SUBJECT_TINT: Record<ModuleName, Tint> = { reading: 'sun', math: 'sky' };
/** Not of one subject: the lesson of the day mixes both, the offline course too. */
const EXTRA = new Set(['lesson', 'course']);

function TaskTile({ item, t }: { item: TodayItem; t: (k: MessageKey) => string }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Tile
        tint={item.done || EXTRA.has(item.key) ? 'white' : SUBJECT_TINT[item.subject]}
        flat={item.done}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 14 }}
        onPress={() => router.push(item.href)}
        label={item.title}
      >
        <View style={{ flex: 1 }}>
          {/* The subject is the section's title now; the tag keeps only the kind of work. */}
          <Row gap={6}>
            <TypeTag label={item.format} />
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

/**
 * Free training: tests by route chapter, checked on the device, never moving
 * the route. Moved here from the old subject switch, so it stays one tap away.
 */
function FreeTests() {
  const { t } = useApp();
  return (
    <>
      <Gap size={space.xl} />
      <Txt v="d3" header>
        {t('v2.practice.free')}
      </Txt>
      <Txt v="small" style={{ marginTop: 4 }}>
        {t('v2.practice.freeBody')}
      </Txt>
      <Gap size={space.md} />
      <Row gap={space.md} style={{ alignItems: 'stretch' }}>
        {(['reading', 'math'] as const).map((module) => {
          const math = module === 'math';
          const subject = t(math ? 'v2.subject.math' : 'v2.subject.read');
          return (
            <Tile
              key={module}
              tint={math ? 'sky' : 'sun'}
              style={{ flex: 1, padding: 14, minHeight: 132 }}
              onPress={() => router.push({ pathname: '/tests', params: { subject: module } })}
              label={`${t('v2.practice.tests')} · ${subject}`}
            >
              <FigmaSvg name={math ? 'mathGraph' : 'rmReading'} width={math ? 50 : 56} style={{ position: 'absolute', right: 8, top: 8 }} />
              <View style={{ marginTop: 44 }}>
                <TypeTag label={t('v2.practice.tests')} icon="practice" />
              </View>
              <Txt v="label" style={{ marginTop: space.sm }}>
                {subject}
              </Txt>
            </Tile>
          );
        })}
      </Row>
    </>
  );
}
