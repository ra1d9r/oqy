import { StyleSheet, Text, TextInput, View } from 'react-native';
import { MAX_FREE_TEXT, isClosedTask, type Task } from '@orleu/core';
import { SKILLS } from '../content/bundled';
import { skillTitle, type MessageKey, type Params } from '../i18n';
import type { Selection } from '../logic/session';
import { Body, Card, Choice, Label, Notice, colors, space } from './kit';

type T = (key: MessageKey, params?: Params) => string;

/** Id of the right option / fragment, for closed tasks. */
export function correctOptionId(task: Task): string | null {
  if (!isClosedTask(task)) return null;
  return 'answerKey' in task ? task.answerKey : task.errorLocation;
}

const LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'];

/**
 * One task, rendered by format. Shows the format and the skills it trains,
 * never the difficulty. After the answer (`revealed`) the inputs lock and the
 * right option is highlighted.
 */
export function TaskView({
  task,
  t,
  lang,
  selection,
  onSelect,
  revealed,
}: {
  task: Task;
  t: T;
  lang: 'ru' | 'kk';
  selection: Selection | null;
  onSelect: (s: Selection) => void;
  revealed: boolean;
}) {
  const skills = task.skillIds
    .map((id) => skillTitle(lang, id, SKILLS.find((s) => s.id === id)?.title ?? id))
    .join(', ');
  const rightId = revealed ? correctOptionId(task) : null;
  const selectedId = selection?.kind === 'option' ? selection.id : null;

  return (
    <View>
      <View style={styles.meta}>
        <Text style={styles.format}>{t(`format.${task.format}` as MessageKey)}</Text>
        <Text style={styles.skills}>{t('task.skills', { skills })}</Text>
      </View>

      <Card>
        <Body>{task.body}</Body>
      </Card>

      <Text style={styles.question}>{task.question}</Text>

      {(task.format === 'mcq_text' || task.format === 'who_said_what') &&
        task.options.map((o, i) => (
          <Choice
            key={o.id}
            marker={LETTERS[i] ?? String(i + 1)}
            text={o.text}
            selected={selectedId === o.id}
            tone={rightId === o.id ? 'good' : revealed && selectedId === o.id ? 'warn' : undefined}
            disabled={revealed}
            onPress={() => onSelect({ kind: 'option', id: o.id })}
          />
        ))}

      {(task.format === 'find_error' || task.format === 'math_find_error') && (
        <>
          <Label>{t('task.findErrorHint')}</Label>
          {task.options.map((o, i) => (
            <Choice
              key={o.id}
              marker={String(i + 1)}
              text={o.text}
              selected={selectedId === o.id}
              tone={rightId === o.id ? 'good' : revealed && selectedId === o.id ? 'warn' : undefined}
              disabled={revealed}
              onPress={() => onSelect({ kind: 'option', id: o.id })}
            />
          ))}
        </>
      )}

      {(task.format === 'zhumbak' || task.format === 'retelling') && (
        <TextInput
          style={styles.input}
          multiline
          editable={!revealed}
          maxLength={MAX_FREE_TEXT}
          placeholder={t('task.textPlaceholder')}
          placeholderTextColor={colors.muted}
          value={selection?.kind === 'text' ? selection.text : ''}
          onChangeText={(text) => onSelect({ kind: 'text', text })}
          textAlignVertical="top"
          accessibilityLabel={t('task.textPlaceholder')}
        />
      )}
    </View>
  );
}

export interface ShownResult {
  kind: 'closed' | 'open';
  correct?: boolean;
  taskScore?: { score: number; max: number };
  packScore?: { score: number; max: number } | null;
  practice: boolean;
}

/** Result block: "x of y" and the explanation for closed tasks; "saved" for open ones. */
export function ResultView({ task, result, t }: { task: Task; result: ShownResult; t: T }) {
  if (result.kind === 'open') {
    return (
      <View style={styles.result}>
        {result.practice ? (
          <>
            <Notice text={t('result.practiceOpen')} />
            <Card>
              <Label>{t('result.explanation')}</Label>
              <Body>{task.explanation}</Body>
            </Card>
          </>
        ) : (
          <Card style={styles.savedCard}>
            <Text style={styles.verdictNeutral}>{t('result.openSaved')}</Text>
            <Body>{t('result.openBody')}</Body>
          </Card>
        )}
      </View>
    );
  }

  const rightId = correctOptionId(task);
  const rightText = 'options' in task ? task.options.find((o) => o.id === rightId)?.text : undefined;
  return (
    <View style={styles.result}>
      <Card style={result.correct ? styles.goodCard : styles.warnCard}>
        <Text style={[styles.verdict, { color: result.correct ? colors.good : colors.warn }]}>
          {result.correct ? t('result.correct') : t('result.wrong')}
        </Text>
        {result.taskScore && (
          <Text style={styles.score}>{t('result.taskScore', { score: result.taskScore.score, max: result.taskScore.max })}</Text>
        )}
        {result.packScore && (
          <Body muted>{t('result.packScore', { score: result.packScore.score, max: result.packScore.max })}</Body>
        )}
        {!result.correct && rightText && <Body style={styles.rightAnswer}>{t('result.rightAnswer', { answer: rightText })}</Body>}
      </Card>
      <Card>
        <Label>{t('result.explanation')}</Label>
        <Body>{task.explanation}</Body>
      </Card>
      {result.practice && <Notice text={t('result.practiceNote')} />}
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { marginBottom: space.md },
  format: { fontSize: 15, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.6 },
  skills: { fontSize: 15, color: colors.muted, marginTop: 2 },
  question: { fontSize: 19, lineHeight: 26, fontWeight: '700', color: colors.text, marginBottom: space.md },
  input: {
    minHeight: 160,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: space.md,
    fontSize: 17,
    lineHeight: 24,
    color: colors.text,
  },
  result: { marginTop: space.lg },
  verdict: { fontSize: 22, fontWeight: '700', marginBottom: space.xs },
  verdictNeutral: { fontSize: 20, fontWeight: '700', color: colors.info, marginBottom: space.sm },
  score: { fontSize: 18, fontWeight: '600', color: colors.text, marginBottom: 2 },
  rightAnswer: { marginTop: space.sm },
  goodCard: { backgroundColor: colors.goodSoft, borderColor: colors.good },
  warnCard: { backgroundColor: colors.warnSoft, borderColor: colors.warn },
  savedCard: { backgroundColor: colors.infoSoft, borderColor: colors.info },
});
