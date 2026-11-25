import { StyleSheet, Text, View } from 'react-native';
import type { Lang, Skill, SkillState } from '@orleu/core';
import { skillTitle, translate } from '../i18n';
import { hasLittleData, isMeasured, masteryPercent } from '../logic/session';
import { ProgressBar } from './kit';
import { colors, space } from './theme';

/** Skill name and how much of it is mastered. Only the percentage is shown, no levels; no number before the first answer. */
export function SkillRow({ skill, state, lang }: { skill: Skill; state: SkillState; lang: Lang }) {
  const measured = isMeasured(state);
  const pct = masteryPercent(state.mastery);
  return (
    <View style={styles.row}>
      <View style={styles.top}>
        <Text style={styles.name}>{skillTitle(lang, skill.id, skill.title)}</Text>
        {measured && hasLittleData(state) && <Text style={styles.hint}>{translate(lang, 'progress.lowData')}</Text>}
        {measured ? <Text style={styles.pct}>{pct}%</Text> : <Text style={styles.hint}>{translate(lang, 'progress.noData')}</Text>}
      </View>
      <ProgressBar value={measured ? pct : 0} tone="teal" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginBottom: space.lg },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginBottom: 6 },
  name: { flex: 1, fontSize: 17, color: colors.text },
  hint: { fontSize: 14, color: colors.muted },
  pct: { fontSize: 17, fontWeight: '700', color: colors.navy },
});
