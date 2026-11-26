import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SKILLS, zhumbakPack } from '../../src/content/bundled';
import { skillTitle } from '../../src/i18n';
import { taskTitle } from '../../src/logic/session';
import { byStatus, zhumbakCases, type CaseView } from '../../src/logic/zhumbak';
import { useApp } from '../../src/state/AppState';
import { Icon } from '../../src/ui/Icon';
import { Body, Card, CardHeader, Gap, Kicker, ProgressBar, Title } from '../../src/ui/kit';
import { TabScreen } from '../../src/ui/TabScreen';
import { colors, space } from '../../src/ui/theme';

/** Zhumbaktar: the library of mystery cases. All of them are on the device. */
export default function Zhumbaktar() {
  const { user, log, reviews, t, lang } = useApp();
  const cases = user ? zhumbakCases(zhumbakPack(user.studentId, lang).tasks, log, reviews) : [];
  const solved = cases.filter((c) => c.status === 'graded').length;

  return (
    <TabScreen>
      <Title>{t('tabs.zhumbak')}</Title>
      <Gap size={8} />
      <Card>
        <CardHeader icon="search" title={t('zhumbak.introTitle')} />
        <Body>{t('zhumbak.intro')}</Body>
        <Gap size={12} />
        <Body muted style={styles.progress}>
          {t('zhumbak.progress', { done: solved, total: cases.length })}
        </Body>
        <ProgressBar value={(100 * solved) / Math.max(1, cases.length)} tone="teal" />
      </Card>

      {[...cases].sort(byStatus).map((c) => (
        <CaseCard key={c.task.id} view={c} />
      ))}
    </TabScreen>
  );
}

function CaseCard({ view }: { view: CaseView }) {
  const { t, lang } = useApp();
  const { task, status, review } = view;
  const skills = task.skillIds.map((id) => skillTitle(lang, id, SKILLS.find((s) => s.id === id)?.title ?? id)).join(', ');
  const badge = status === 'graded' && review ? t('today.reviewScore', { score: review.score }) : t(status === 'new' ? 'zhumbak.new' : 'zhumbak.pending');

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/case', params: { id: task.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [styles.case, pressed && { backgroundColor: colors.panel }]}
    >
      <View style={styles.grow}>
        <View style={styles.head}>
          <Kicker>{t('zhumbak.number', { n: view.number })}</Kicker>
          <View style={[styles.badge, status === 'new' ? styles.badgeNew : status === 'pending' ? styles.badgePending : styles.badgeGraded]}>
            <Text style={[styles.badgeText, { color: status === 'new' ? colors.primary : status === 'pending' ? colors.warn : colors.good }]}>{badge}</Text>
          </View>
        </View>
        <Text style={styles.title}>{taskTitle(task)}</Text>
        <Text style={styles.skills}>{skills}</Text>
      </View>
      <Icon name="chevronRight" color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  progress: { marginBottom: space.sm },
  case: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginBottom: space.xs },
  title: { fontSize: 18, lineHeight: 25, fontWeight: '600', color: colors.text },
  skills: { fontSize: 15, lineHeight: 21, color: colors.muted, marginTop: space.xs },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeNew: { backgroundColor: colors.primarySoft },
  badgePending: { backgroundColor: colors.warnSoft },
  badgeGraded: { backgroundColor: colors.goodSoft },
  badgeText: { fontSize: 14, lineHeight: 18, fontWeight: '700' },
});
