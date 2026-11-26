import { StyleSheet, TextInput, View } from 'react-native';
import { MAX_FREE_TEXT, isClosedTask, type Task } from '@orleu/core';
import type { MessageKey, Params } from '../i18n';
import type { Selection } from '../logic/session';
import { Box, Choice, Gap, Panel, Txt, colors, space } from './kit';
import { fonts } from './theme';

type T = (key: MessageKey, params?: Params) => string;

/** Id of the right option / fragment, for closed tasks. */
export function correctOptionId(task: Task): string | null {
  if (!isClosedTask(task)) return null;
  return 'answerKey' in task ? task.answerKey : task.errorLocation;
}

const LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'];

/**
 * One task, rendered by format. Never shows the difficulty. After the answer
 * (`revealed`) the inputs lock and the right option is highlighted.
 */
export function TaskView({
  task,
  t,
  selection,
  onSelect,
  revealed,
}: {
  task: Task;
  t: T;
  selection: Selection | null;
  onSelect: (s: Selection) => void;
  revealed: boolean;
}) {
  const rightId = revealed ? correctOptionId(task) : null;
  const selectedId = selection?.kind === 'option' ? selection.id : null;
  const tone = (id: string) => (rightId === id ? 'good' : revealed && selectedId === id ? 'bad' : undefined);

  return (
    <View>
      <Txt v="kicker">{t(`format.${task.format}` as MessageKey)}</Txt>
      <Gap size={space.md} />
      <View style={styles.doc}>
        <Txt v="reading" style={{ fontSize: 16, lineHeight: 26 }}>
          {task.body}
        </Txt>
      </View>
      <Gap size={space.lg} />
      <Txt v="label" style={styles.question}>
        {task.question}
      </Txt>
      <Gap size={space.md} />

      {(task.format === 'mcq_text' || task.format === 'who_said_what') &&
        task.options.map((o, i) => (
          <Choice
            key={o.id}
            marker={LETTERS[i] ?? String(i + 1)}
            text={o.text}
            selected={selectedId === o.id}
            tone={tone(o.id)}
            disabled={revealed}
            onPress={() => onSelect({ kind: 'option', id: o.id })}
          />
        ))}

      {(task.format === 'find_error' || task.format === 'math_find_error') && (
        <>
          <Txt v="small">{t('task.findErrorHint')}</Txt>
          <Gap size={space.sm} />
          {task.options.map((o, i) => (
            <Choice
              key={o.id}
              marker={String(i + 1)}
              text={o.text}
              selected={selectedId === o.id}
              tone={tone(o.id)}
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
          placeholderTextColor={colors.ink3}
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

/** Result block: verdict and explanation for closed tasks; "saved, the AI will check it" for open ones. */
export function ResultView({ task, result, t }: { task: Task; result: ShownResult; t: T }) {
  if (result.kind === 'open') {
    return (
      <View style={styles.result}>
        <Box tint="sky">
          <Txt v="label">{result.practice ? t('result.practiceOpen') : t('result.openSaved')}</Txt>
          {!result.practice && (
            <Txt v="small" color={colors.ink} style={{ marginTop: 4 }}>
              {t('result.openBody')}
            </Txt>
          )}
        </Box>
        {result.practice && (
          <Panel style={{ paddingVertical: 14, marginTop: space.md }}>
            <Txt v="kicker">{t('result.explanation')}</Txt>
            <Txt v="small" color={colors.ink} style={{ marginTop: 6 }}>
              {task.explanation}
            </Txt>
          </Panel>
        )}
      </View>
    );
  }

  const rightId = correctOptionId(task);
  const rightText = 'options' in task ? task.options.find((o) => o.id === rightId)?.text : undefined;
  return (
    <View style={[styles.result, styles.feedback, { backgroundColor: result.correct ? colors.okSoft : colors.badSoft }]}>
      <Txt v="label" color={result.correct ? colors.ok : colors.bad} style={{ fontFamily: fonts.black }}>
        {result.correct ? t('result.correct') : t('result.wrong')}
      </Txt>
      {!result.correct && rightText ? (
        <Txt v="small" color={colors.ink}>
          {t('result.rightAnswer', { answer: rightText })}
        </Txt>
      ) : null}
      <Txt v="small" color={colors.ink}>
        {task.explanation}
      </Txt>
      {result.practice && (
        <Txt v="caption" style={{ marginTop: 2 }}>
          {t('result.practiceNote')}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  doc: { backgroundColor: '#fffdf6', borderWidth: 1, borderColor: colors.line2, borderRadius: 6, paddingVertical: 16, paddingHorizontal: 18 },
  question: { fontSize: 18, lineHeight: 24 },
  input: {
    minHeight: 160,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    padding: 14,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 24,
    color: colors.ink,
  },
  result: { marginTop: space.lg },
  feedback: { borderRadius: 16, paddingVertical: 14, paddingHorizontal: space.lg, gap: 6 },
});
