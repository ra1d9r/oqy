import { View } from 'react-native';
import type { Lang, WeeklySummary } from '@orleu/core';
import { SKILLS } from '../content/bundled';
import { skillTitle, type MessageKey, type Params } from '../i18n';
import { Icon } from './Icon';
import { Box, Row, Txt, colors, space } from './kit';

/**
 * «Твоя неделя»: days and answers of the last seven days, the topic that grew
 * most, topics known for sure now, route steps passed. `short` keeps the first
 * two lines (Home).
 */
export function WeekCard({ week, t, lang, short }: { week: WeeklySummary; t: (k: MessageKey, p?: Params) => string; lang: Lang; short?: boolean }) {
  const title = (id: string) => skillTitle(lang, id, SKILLS.find((s) => s.id === id)?.title ?? id);
  const lines = [
    t('v2.week.days', { days: week.activeDays, answers: week.answers }),
    ...(week.grown ? [t('v2.week.grown', { topic: title(week.grown.skillId), delta: week.grown.delta })] : []),
    ...(!short && week.mastered.length ? [t('v2.week.mastered', { topics: week.mastered.map(title).join(', ') })] : []),
    ...(!short && week.stepsPassed ? [t('v2.week.steps', { n: week.stepsPassed })] : []),
  ];
  return (
    <Box tint="white" style={{ padding: 14, borderWidth: 2, borderColor: colors.ink }}>
      <Row gap={6}>
        <Icon name="bolt" size={16} strokeWidth={2.2} color={colors.ink} />
        <Txt v="kicker">{t('v2.week.title')}</Txt>
      </Row>
      <View style={{ marginTop: space.sm, gap: 4 }}>
        {lines.map((line) => (
          <Txt key={line} v="small" color={colors.ink}>
            {line}
          </Txt>
        ))}
      </View>
    </Box>
  );
}
