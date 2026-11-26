import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { zhumbakPack } from '../../src/content/bundled';
import { remainingTasks } from '../../src/logic/session';
import { byStatus, zhumbakCases } from '../../src/logic/zhumbak';
import { useApp } from '../../src/state/AppState';
import { FigmaSvg } from '../../src/ui/FigmaSvg';
import { Icon } from '../../src/ui/Icon';
import { Gap, Notice, Row, Screen, Seg, Tile, Txt, TypeTag, colors, space } from '../../src/ui/kit';

type Section = 'today' | 'read' | 'math';

/**
 * Practice: what to do today (reading and maths mixed), or free training in a
 * subject, where the student first picks the format.
 */
export default function Practice() {
  const { user, pack, log, synced, reviews, t, lang } = useApp();
  const [section, setSection] = useState<Section>('today');
  const left = pack ? remainingTasks(pack, log, synced).length : 0;
  const cases = user ? [...zhumbakCases(zhumbakPack(user.studentId, lang).tasks, log, reviews)].sort(byStatus) : [];
  const nextCase = cases.find((c) => c.status === 'new');

  return (
    <Screen padTop={space.md}>
      <Txt v="d1" header>
        {t('v2.tab.practice')}
      </Txt>
      <Gap size={space.lg} />
      <Seg
        items={[
          { key: 'today', label: t('v2.practice.today') },
          { key: 'read', label: t('v2.subject.read') },
          { key: 'math', label: t('v2.subject.math') },
        ]}
        value={section}
        onChange={setSection}
      />

      {section === 'today' && (
        <>
          <Gap size={space.xl} />
          <Txt v="d3" header>
            {t('v2.practice.todayTitle')}
          </Txt>
          <Txt v="small" style={{ marginTop: 4 }}>
            {t('v2.practice.todayBody')}
          </Txt>
          <Gap size={space.md} />
          <TaskTile
            subject={t('v2.subject.read')}
            format={t('v2.practice.lesson')}
            title={left > 0 ? t('v2.practice.lessonTitle') : t('v2.home.allDone')}
            meta={left > 0 ? t('v2.home.left', { count: left }) : t('v2.home.allDoneBody')}
            done={left === 0}
            onPress={() => router.push(left > 0 ? '/session' : '/session?mode=practice')}
          />
          {nextCase && (
            <TaskTile
              subject={t('v2.subject.read')}
              format={t('v2.zh.investigation')}
              title={t('v2.zh.caseNo', { n: nextCase.number })}
              meta={t('v2.zh.status.new')}
              onPress={() => router.push(`/case?id=${nextCase.task.id}`)}
            />
          )}
        </>
      )}

      {section === 'read' && (
        <>
          <Gap size={space.lg} />
          <Txt v="small">{t('v2.practice.freeNote')}</Txt>
          <Gap size={space.md} />
          <Tile tint="sun" style={{ minHeight: 150 }} onPress={() => router.push('/zhumbak')} label={t('v2.zh.title')}>
            <FigmaSvg name="lensQ" width={62} style={{ position: 'absolute', right: 12, top: 12 }} />
            <View style={{ marginTop: 56 }}>
              <TypeTag label={t('v2.zh.title')} icon="lens" />
            </View>
            <Txt v="d3" style={{ marginTop: space.sm }}>
              {t('v2.practice.zhTitle')}
            </Txt>
            <Txt v="small" color={colors.ink} style={{ marginTop: 4 }}>
              {t('v2.practice.zhRead')}
            </Txt>
          </Tile>
          <Gap size={space.md} />
          <Tile tint="sky" style={{ minHeight: 150 }} onPress={() => router.push(left > 0 ? '/session' : '/session?mode=practice')} label={t('v2.practice.testsTitle')}>
            <FigmaSvg name="rmReading" width={82} style={{ position: 'absolute', right: 12, top: 12 }} />
            <View style={{ marginTop: 56 }}>
              <TypeTag label={t('v2.practice.tests')} icon="practice" />
            </View>
            <Txt v="d3" style={{ marginTop: space.sm }}>
              {t('v2.practice.testsTitle')}
            </Txt>
            <Txt v="small" color={colors.ink} style={{ marginTop: 4 }}>
              {t('v2.practice.testsRead')}
            </Txt>
          </Tile>
        </>
      )}

      {section === 'math' && (
        <>
          <Gap size={space.lg} />
          <Notice text={t('v2.practice.mathSoon')} />
        </>
      )}
    </Screen>
  );
}

function TaskTile({ subject, format, title, meta, done, onPress }: { subject: string; format: string; title: string; meta: string; done?: boolean; onPress: () => void }) {
  return (
    <View style={{ marginBottom: space.md }}>
      <Tile tint={done ? 'white' : 'sun'} flat={done} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 14 }} onPress={onPress} label={title}>
        <View style={{ flex: 1 }}>
          <Row gap={6}>
            <TypeTag label={subject} />
            <Txt v="kicker" color={colors.ink}>
              {format}
            </Txt>
          </Row>
          <Txt v="label" style={{ marginTop: space.sm }}>
            {title}
          </Txt>
          <Txt v="small">{meta}</Txt>
        </View>
        <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, backgroundColor: done ? colors.okSoft : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={done ? 'check' : 'chev'} size={16} strokeWidth={2.4} color={colors.ink} />
        </View>
      </Tile>
    </View>
  );
}
