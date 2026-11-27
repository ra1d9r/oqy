import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { MAX_FREE_TEXT, errorsFound, hintsOf, isClosedTask, recallVerdict, rightAnswerText, type Answer, type ClosedTask, type Task } from '@orleu/core';
import type { MessageKey, Params } from '../i18n';
import { parseTyped, type Selection } from '../logic/session';
import { ErrorHuntView, InvestigationView, NumericInput, RiddleView } from './formats';
import { ClozeView, MatchView, OrderView, startOrder } from './newFormats';
import { Box, Button, Choice, Gap, Panel, Row, Txt, colors, space } from './kit';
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
  if (task.format === 'order') return { kind: 'sequence', ids: startOrder(task) };
  if (task.format === 'match') return { kind: 'pairs', pairs: {} };
  if (task.format === 'cloze') return { kind: 'fill', values: {} };
  return null;
}

/**
 * Retrieval practice: before the options, the answer in the student's own
 * words. Once the task is answered the words are compared with the right
 * answer (recallVerdict, the same function the server uses for the review
 * rating), and the student sees what that means for the next review.
 */
function RecallGate({ task, t, active, revealed, wrong, onRecall, children }: { task: Task; t: T; active: boolean; revealed: boolean; wrong: boolean; onRecall?: (text: string) => void; children: ReactNode }) {
  const [open, setOpen] = useState(!active);
  const [text, setText] = useState('');
  if (!active || !isClosedTask(task)) return <>{children}</>;
  if (!open && !revealed) {
    return (
      <View style={styles.recall}>
        <Txt v="kicker">{t('v2.recall.title')}</Txt>
        <Txt v="small" style={{ marginTop: 4 }}>
          {t('v2.recall.body')}
        </Txt>
        <TextInput
          style={[styles.input, { minHeight: 70, marginTop: space.sm }]}
          multiline
          maxLength={300}
          placeholder={t('v2.recall.placeholder')}
          placeholderTextColor={colors.ink3}
          value={text}
          onChangeText={setText}
          textAlignVertical="top"
          accessibilityLabel={t('v2.recall.placeholder')}
        />
        <Gap size={space.sm} />
        <Button
          small
          kind="secondary"
          title={t('v2.recall.show')}
          onPress={() => {
            setOpen(true);
            onRecall?.(text.trim());
          }}
        />
      </View>
    );
  }
  const verdict = revealed ? recallVerdict(task, text) : null;
  const tone = verdict === 'match' ? colors.ok : verdict === 'near' ? colors.blue : colors.ink2;
  return (
    <>
      {!revealed && text.trim() !== '' && (
        <Txt v="caption" style={{ marginBottom: space.sm }}>
          {t('v2.recall.yours', { text: text.trim() })}
        </Txt>
      )}
      {children}
      {verdict && (
        <Box tint="white" style={{ marginTop: space.sm, borderColor: tone }}>
          <Txt v="label" color={tone} style={{ fontSize: 14 }}>
            {t(`v2.recall.verdict.${verdict}` as MessageKey)}
          </Txt>
          {/* A wrong pick brings the topic back tomorrow anyway: the words change nothing then. */}
          {!wrong && (
            <Txt v="caption" style={{ marginTop: 2 }}>
              {t(`v2.recall.next.${verdict}` as MessageKey)}
            </Txt>
          )}
        </Box>
      )}
    </>
  );
}

/**
 * Strategy hints (methods M7): opened one by one, only as many as the topic
 * allows; nothing is shown when it allows none. An opened hint is sent with
 * the answer and makes a right answer count as helped.
 */
function HintBox({ hints, opened, revealed, onOpen, t }: { hints: readonly string[]; opened: number; revealed: boolean; onOpen: () => void; t: T }) {
  if (hints.length === 0) return null;
  return (
    <View style={{ marginBottom: space.md }}>
      {hints.slice(0, opened).map((h, i) => (
        <Box key={i} tint="sun" style={{ marginBottom: 6, padding: 12 }}>
          <Txt v="caption" color={colors.ink2}>
            {t('v2.hint.n', { n: i + 1 })}
          </Txt>
          <Txt v="small" color={colors.ink}>
            {h}
          </Txt>
        </Box>
      ))}
      {!revealed && opened < hints.length && (
        <Button small kind="ghost" title={t('v2.hint.open', { left: hints.length - opened })} onPress={onOpen} />
      )}
    </View>
  );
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
  maxHints,
  recallFirst,
  onRecall,
  hintBudget = 0,
}: {
  task: Task;
  t: T;
  selection: Selection | null;
  onSelect: (s: Selection) => void;
  revealed: boolean;
  /** Scaffolding and fading: riddle hints offered for this topic rate (all when undefined). */
  maxHints?: number;
  /** Retrieval practice: answer in your own words first, then the options appear. */
  recallFirst?: boolean;
  /** The words written before the options (maybe empty), once the options are opened. */
  onRecall?: (text: string) => void;
  /** Maths and find-the-error: how many strategy hints this topic allows (methods M7); none when 0 or absent. */
  hintBudget?: number;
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

  if (task.format === 'order' || task.format === 'match' || task.format === 'cloze') {
    return (
      <View>
        <Txt v="kicker">{t(`format.${task.format}` as MessageKey)}</Txt>
        <Gap size={space.md} />
        {task.format !== 'cloze' && (
          <>
            <View style={styles.doc}>
              <Txt v="reading" style={{ fontSize: 16, lineHeight: 26 }}>
                {task.body}
              </Txt>
            </View>
            <Gap size={space.lg} />
          </>
        )}
        <Txt v="label" style={styles.question}>
          {task.question}
        </Txt>
        <Gap size={space.md} />
        {task.format === 'order' && (
          <OrderView task={task} ids={selection?.kind === 'sequence' ? selection.ids : startOrder(task)} onChange={(ids) => onSelect({ kind: 'sequence', ids })} revealed={revealed} t={t} />
        )}
        {task.format === 'match' && <MatchView task={task} pairs={selection?.kind === 'pairs' ? selection.pairs : {}} onChange={(pairs) => onSelect({ kind: 'pairs', pairs })} revealed={revealed} t={t} />}
        {task.format === 'cloze' && <ClozeView task={task} values={selection?.kind === 'fill' ? selection.values : {}} onChange={(values) => onSelect({ kind: 'fill', values })} revealed={revealed} t={t} />}
      </View>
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
          task={maxHints === undefined ? task : { ...task, hints: task.hints.slice(0, maxHints) }}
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
        <RecallGate task={task} t={t} active={!!recallFirst} revealed={revealed} wrong={revealed && selectedId !== rightId} onRecall={onRecall}>
        <View style={styles.grid}>
          {task.options.map((o, i) => (
            <View key={o.id} style={styles.cell}>
              <Choice marker={LETTERS[i] ?? String(i + 1)} text={o.text} selected={selectedId === o.id} tone={tone(o.id)} disabled={revealed} onPress={() => onSelect(hints ? { kind: 'option', id: o.id, hints } : { kind: 'option', id: o.id })} />
            </View>
          ))}
        </View>
        </RecallGate>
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

      {(task.format === 'mcq_text' || task.format === 'who_said_what') && (
        <RecallGate task={task} t={t} active={!!recallFirst} revealed={revealed} wrong={revealed && selectedId !== rightId} onRecall={onRecall}>
          {task.options.map((o, i) => (
            <Choice key={o.id} marker={LETTERS[i] ?? String(i + 1)} text={o.text} selected={selectedId === o.id} tone={tone(o.id)} disabled={revealed} onPress={() => onSelect({ kind: 'option', id: o.id })} />
          ))}
        </RecallGate>
      )}

      {(task.format === 'find_error' || task.format === 'math_find_error' || task.format === 'numeric') && (
        <HintBox
          hints={hintsOf(task).slice(0, hintBudget)}
          opened={hints}
          revealed={revealed}
          t={t}
          onOpen={() => {
            const opened = hints + 1;
            setHints(opened);
            // A hint opened after the answer was typed or picked still counts: the answer is sent with it.
            if (selection?.kind === 'number') onSelect({ ...selection, hints: opened });
            if (selection?.kind === 'option') onSelect({ ...selection, hints: opened });
          }}
        />
      )}

      {/* No recall gate here: the sentences or solution lines are the material the error is found in. */}
      {(task.format === 'find_error' || task.format === 'math_find_error') && (
        <>
          <Txt v="small">{t('task.findErrorHint')}</Txt>
          <Gap size={space.sm} />
          {task.options.map((o, i) => (
            <Choice key={o.id} marker={String(i + 1)} text={o.text} selected={selectedId === o.id} tone={tone(o.id)} disabled={revealed} onPress={() => onSelect(hints ? { kind: 'option', id: o.id, hints } : { kind: 'option', id: o.id })} />
          ))}
        </>
      )}

      {task.format === 'numeric' && (
        <NumericInput
          task={task}
          raw={selection?.kind === 'number' ? selection.raw : ''}
          onChange={(raw) => onSelect(hints ? { kind: 'number', raw, hints } : { kind: 'number', raw })}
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
        {(task.format === 'order' || task.format === 'match' || task.format === 'cloze') && result.taskScore ? (
          <Txt v="label">{t('v2.parts.score', { n: result.taskScore.score, total: result.taskScore.max })}</Txt>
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

/**
 * Self-explanation: after a right closed answer, now and then, «почему?».
 * Optional; the AI checks the reasoning when the phone is online.
 */
export function WhyBox({ t, status, onSend, onSkip }: { t: T; status: 'ask' | 'sent' | 'skipped'; onSend: (text: string) => void; onSkip: () => void }) {
  const [text, setText] = useState('');
  if (status === 'skipped') return null;
  return (
    <View style={[styles.recall, { marginTop: space.md }]}>
      <Txt v="kicker">{t('v2.why.title')}</Txt>
      {status === 'sent' ? (
        <Txt v="small" style={{ marginTop: 4 }}>
          {t('v2.why.sent')}
        </Txt>
      ) : (
        <>
          <Txt v="small" style={{ marginTop: 4 }}>
            {t('v2.why.body')}
          </Txt>
          <TextInput
            style={[styles.input, { minHeight: 80, marginTop: space.sm }]}
            multiline
            maxLength={MAX_FREE_TEXT}
            placeholder={t('v2.why.placeholder')}
            placeholderTextColor={colors.ink3}
            value={text}
            onChangeText={setText}
            textAlignVertical="top"
            accessibilityLabel={t('v2.why.placeholder')}
          />
          <Gap size={space.sm} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button small title={t('v2.why.send')} onPress={() => onSend(text.trim())} disabled={text.trim().length < 3} />
            </View>
            <View style={{ flex: 1 }}>
              <Button small kind="secondary" title={t('v2.why.skip')} onPress={onSkip} />
            </View>
          </View>
        </>
      )}
    </View>
  );
}

/** Worked example: a solved task of a new topic, read before the first task of it. */
export function ExampleView({ example, t }: { example: ClosedTask; t: T }) {
  const body = example.format === 'riddle' ? [example.body, ...example.facts.map((f, i) => `${i + 1}. ${f}`)].join('\n') : example.body;
  const lines = example.format === 'math_find_error' ? example.options : null;
  const wrongLine = example.format === 'math_find_error' ? example.errorLocation : null;
  return (
    <View>
      <Txt v="kicker" color={colors.blue}>
        {t('v2.example.title').toUpperCase()}
      </Txt>
      <Txt v="small" style={{ marginTop: 4 }}>
        {t(lines ? 'v2.example.bodyError' : 'v2.example.body')}
      </Txt>
      <Gap size={space.md} />
      <View style={styles.doc}>
        <Txt v="reading" style={{ fontSize: 15, lineHeight: 24 }}>
          {body}
        </Txt>
      </View>
      <Gap size={space.md} />
      <Txt v="label">{example.question}</Txt>
      {lines && (
        <View style={{ marginTop: space.sm }}>
          {lines.map((o, i) => (
            <Txt key={o.id} v="small" color={o.id === wrongLine ? colors.bad : colors.ink} style={{ marginTop: 4, fontFamily: o.id === wrongLine ? fonts.bold : undefined }}>
              {`${i + 1}. ${o.text}${o.id === wrongLine ? `  ← ${t('v2.example.errorHere')}` : ''}`}
            </Txt>
          ))}
        </View>
      )}
      <Gap size={space.md} />
      <Box tint="sky" style={{ padding: 14 }}>
        <Txt v="label">
          {/* In «find the error» the answer is the line with the error, not its text (which is wrong). */}
          {example.format === 'math_find_error' || example.format === 'find_error'
            ? t('v2.example.errorLine', { n: example.options.findIndex((o) => o.id === example.errorLocation) + 1 })
            : t('v2.example.answer', { answer: rightAnswerText(example) })}
        </Txt>
        <Txt v="small" style={{ marginTop: 6 }}>
          {example.explanation}
        </Txt>
      </Box>
    </View>
  );
}

const styles = StyleSheet.create({
  recall: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink, borderRadius: 14, padding: 14, marginBottom: space.md },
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
