import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { MAX_FREE_TEXT, errorsFound, isClosedTask, type Answer, type Task } from '@orleu/core';
import type { MessageKey, Params } from '../i18n';
import { parseTyped, type Selection } from '../logic/session';
import { ErrorHuntView, InvestigationView, NumericInput, RiddleView } from './formats';
import { Box, Choice, Gap, Panel, Row, Txt, colors, space } from './kit';
import { fonts } from './theme';

type T = (key: MessageKey, params?: Params) => string;

/** Id of the right option / fragment, for single-choice closed tasks. */
export function correctOptionId(task: Task): string | null {
  if (!isClosedTask(task)) return null;
  if ('answerKey' in task) return task.answerKey;
  if ('errorLocation' in task) return task.errorLocation;
  return null;
}

const LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'];

/** The empty selection each format starts from. */
export function blankSelection(task: Task): Selection | null {
  if (task.format === 'numeric') return { kind: 'number', raw: '' };
  if (task.format === 'error_hunt') return { kind: 'set', ids: [] };
  if (task.format === 'investigation') return { kind: 'verdict', suspectId: null, text: '' };
  return null;
}

/**
 * One task, rendered by format. Never shows the difficulty. After the answer
 * (`revealed`) the inputs lock and the right answer is highlighted.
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
  const [hints, setHints] = useState(0);
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  const rightId = revealed ? correctOptionId(task) : null;
  const selectedId = selection?.kind === 'option' ? selection.id : null;
  const tone = (id: string) => (rightId === id ? 'good' : revealed && selectedId === id ? 'bad' : undefined);

  if (task.format === 'investigation') {
    return (
      <InvestigationView
        task={task}
        t={t}
        selection={selection?.kind === 'verdict' ? selection : { kind: 'verdict', suspectId: null, text: '' }}
        onSelect={onSelect}
        revealed={revealed}
        read={read}
        onRead={(id) => setRead((r) => new Set([...r, id]))}
      />
    );
  }

  if (task.format === 'error_hunt') {
    const marked = selection?.kind === 'set' ? selection.ids : [];
    return (
      <View>
        <Txt v="kicker">{t('format.error_hunt' as MessageKey)}</Txt>
        <Gap size={space.md} />
        <ErrorHuntView task={task} t={t} marked={marked} revealed={revealed} onToggle={(id) => onSelect({ kind: 'set', ids: marked.includes(id) ? marked.filter((x) => x !== id) : [...marked, id] })} />
      </View>
    );
  }

  if (task.format === 'riddle') {
    return (
      <View>
        <RiddleView
          task={task}
          t={t}
          hintsOpen={hints}
          onHint={() => {
            const opened = Math.min(task.hints.length, hints + 1);
            setHints(opened);
            // A hint opened after picking still counts: the answer is sent with it.
            if (!revealed && selectedId) onSelect({ kind: 'option', id: selectedId, hints: opened });
          }}
        />
        <Gap size={space.md} />
        <View style={styles.grid}>
          {task.options.map((o, i) => (
            <View key={o.id} style={styles.cell}>
              <Choice marker={LETTERS[i] ?? String(i + 1)} text={o.text} selected={selectedId === o.id} tone={tone(o.id)} disabled={revealed} onPress={() => onSelect(hints ? { kind: 'option', id: o.id, hints } : { kind: 'option', id: o.id })} />
            </View>
          ))}
        </View>
      </View>
    );
  }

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
          <Choice key={o.id} marker={LETTERS[i] ?? String(i + 1)} text={o.text} selected={selectedId === o.id} tone={tone(o.id)} disabled={revealed} onPress={() => onSelect({ kind: 'option', id: o.id })} />
        ))}

      {(task.format === 'find_error' || task.format === 'math_find_error') && (
        <>
          <Txt v="small">{t('task.findErrorHint')}</Txt>
          <Gap size={space.sm} />
          {task.options.map((o, i) => (
            <Choice key={o.id} marker={String(i + 1)} text={o.text} selected={selectedId === o.id} tone={tone(o.id)} disabled={revealed} onPress={() => onSelect({ kind: 'option', id: o.id })} />
          ))}
        </>
      )}

      {task.format === 'numeric' && (
        <NumericInput
          task={task}
          raw={selection?.kind === 'number' ? selection.raw : ''}
          onChange={(raw) => onSelect({ kind: 'number', raw })}
          revealed={revealed}
          right={revealed && selection?.kind === 'number' ? Math.abs((parseTyped(selection.raw) ?? NaN) - task.answer) <= task.tolerance + 1e-9 : undefined}
        />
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
  /** Investigation: the named suspect, checked by code at once. */
  suspectRight?: boolean;
}

/** Result block: verdict and explanation for closed tasks; "saved, the AI will check it" for open ones. */
export function ResultView({ task, result, t, answer }: { task: Task; result: ShownResult; t: T; answer?: Answer | null }) {
  if (result.kind === 'open') {
    return (
      <View style={styles.result}>
        {result.suspectRight !== undefined && (
          <View style={[styles.feedback, { backgroundColor: result.suspectRight ? colors.okSoft : colors.badSoft, marginBottom: space.md }]}>
            <Txt v="label" color={result.suspectRight ? colors.ok : colors.bad} style={{ fontFamily: fonts.black }}>
              {t(result.suspectRight ? 'v2.inv.right' : 'v2.inv.wrong')}
            </Txt>
          </View>
        )}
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
  const rightText =
    task.format === 'numeric'
      ? `${String(task.answer).replace('.', ',')}${task.unit ? ` ${task.unit}` : ''}`
      : 'options' in task && rightId
        ? task.options.find((o) => o.id === rightId)?.text
        : undefined;
  return (
    <View style={[styles.result, styles.feedback, { backgroundColor: result.correct ? colors.okSoft : colors.badSoft }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt v="label" color={result.correct ? colors.ok : colors.bad} style={{ fontFamily: fonts.black }}>
          {result.correct ? t('result.correct') : t('result.wrong')}
        </Txt>
        {task.format === 'error_hunt' && result.taskScore ? (
          <Txt v="label">{t('v2.hunt.found', { n: errorsFound(task, answer), total: result.taskScore.max })}</Txt>
        ) : null}
      </Row>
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  cell: { width: '48.5%' },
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
