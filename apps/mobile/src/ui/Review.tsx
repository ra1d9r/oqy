import { StyleSheet, View } from 'react-native';
import type { MessageKey, Params } from '../i18n';
import type { AiReviewView } from '../logic/session';
import { Gap, Notice, Panel, Txt, colors, space } from './kit';

type T = (key: MessageKey, params?: Params) => string;
const MARK = { met: ['✓', colors.okSoft, colors.ok], partial: ['½', colors.sunSoft, '#8a6400'], missing: ['✗', colors.badSoft, colors.bad] } as const;

/** AI review of an open answer: score, a verdict per criterion, one next step. */
export function Review({ review, t }: { review: AiReviewView; t: T }) {
  return (
    <View>
      <Txt v="kicker">{t('v2.review.title')}</Txt>
      <Gap size={space.sm} />
      <Panel style={{ paddingVertical: 4 }}>
        <View style={styles.row}>
          <Txt v="label" style={{ flex: 1 }}>
            {t('v2.review.score')}
          </Txt>
          <Txt v="num" style={{ fontSize: 20 }}>
            {review.score}/10
          </Txt>
        </View>
        {review.criteria.map((c, i) => {
          const [mark, bg, fg] = MARK[c.verdict];
          return (
            <View key={i} style={styles.row}>
              <View style={[styles.mark, { backgroundColor: bg }]}>
                <Txt v="label" color={fg} style={{ fontSize: 13 }}>
                  {mark}
                </Txt>
              </View>
              <Txt v="small" color={colors.ink} style={{ flex: 1 }}>
                {c.note}
              </Txt>
            </View>
          );
        })}
        {review.criteria.length === 0 && (
          <View style={styles.row}>
            <Txt v="small" color={colors.ink}>
              {review.feedback}
            </Txt>
          </View>
        )}
      </Panel>
      {review.nextStep ? (
        <>
          <Gap size={space.md} />
          <Notice icon="bolt" text={`${t('v2.review.next')} ${review.nextStep}`} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  mark: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
});
