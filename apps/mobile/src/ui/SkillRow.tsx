import { StyleSheet, Text, View } from 'react-native';
import type { Lang, Skill, SkillState } from '@orleu/core';
import { skillTitle } from '../i18n';
import { masteryPercent } from '../logic/session';
import { ProgressBar, colors, space } from './kit';

/** Skill name and how much of it is mastered. Only the percentage is shown, no levels. */
export function SkillRow({ skill, state, lang }: { skill: Skill; state: SkillState; lang: Lang }) {
  const pct = masteryPercent(state.mastery);
  return (
    <View style={styles.row}>
      <View style={styles.top}>
        <Text style={styles.name}>{skillTitle(lang, skill.id, skill.title)}</Text>
        <Text style={styles.pct}>{pct}%</Text>
      </View>
      <ProgressBar value={pct} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginBottom: space.md },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  name: { fontSize: 17, color: colors.text, flexShrink: 1 },
  pct: { fontSize: 17, fontWeight: '700', color: colors.primary, marginLeft: space.sm },
});
