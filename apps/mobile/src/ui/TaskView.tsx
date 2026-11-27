import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { MAX_FREE_TEXT, errorsFound, hintsOf, isClosedTask, recallVerdict, rightAnswerText, type Answer, type ClosedTask, type Task } from '@orleu/core';
import type { MessageKey, Params } from '../i18n';
import { parseTyped, type Selection } from '../logic/session';
import { ErrorHuntView, InvestigationView, NumericInput, RiddleView } from './formats';
import { ClozeView, MatchView, OrderView, startOrder } from './newFormats';
import { Appear, Confetti, PopIn, useAnswerMotion } from './anim';
import { Icon } from './Icon';
import { Box, Button, Choice, Gap, Panel, Row, Txt, colors, space } from './kit';
import { haptic } from './motion';
import { SourceCard } from './SourceCard';
import { stripNumbering } from './taskText';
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
 * Strategy hints (methods M7) and riddle hints: one button «Подсказка 0/3»,
 * each press opens the next hint as a card under it. Only as many as the
 * topic allows; nothing is shown when it allows none. The rules of points
 * for hints are the caller's and do not change here.
 */
function HintBox({ hints, opened, revealed, onOpen, t }: { hints: readonly string[]; opened: number; revealed: boolean; onOpen: () => void; t: T }) {
  if (hints.length === 0) return null;
  const all = opened >= hints.length;
  return (
    <View style={{ marginTop: space.md }}>
      <View style={{ alignSelf: 'flex-start' }}>
        <Button
          small
          kind="secondary"
          icon="question"
          title={t('v2.hint.button', { n: opened, total: hints.length })}
          onPress={onOpen}
          disabled={revealed || all}
        />
      </View>
      {hints.slice(0, opened).map((h, i) => (
        <Appear key={i} style={{ marginTop: space.sm }}>
          <Box tint="sun" style={{ padding: 12 }}>
            <Txt v="caption" color={colors.ink2} style={{ fontFamily: fonts.extra }}>
              {t('v2.hint.n', { n: i + 1 })}
            </Txt>
            <Txt v="small" color={colors.ink}>
              {h}
            </Txt>
          </Box>
        </Appear>
      ))}
    </View>
  );
}

/** One line on top: what to do in this format. Other formats keep their name as a kicker. */
const INSTRUCTION: Partial<Record<Task['format'], MessageKey>> = {
  find_error: 'v2.task.do.find_error',
  math_find_error: 'v2.task.do.math_find_error',
  error_hunt: 'v2.task.do.error_hunt',
  riddle: 'v2.task.do.riddle',
};

export function TaskHead({ task, t }: { task: Task; t: T }) {
  const key = INSTRUCTION[task.format];
  return key ? (
    <Txt v="label" color={colors.ink} style={{ fontSize: 15.5, lineHeight: 21 }}>
      {t(key)}
    </Txt>
  ) : (
    <Txt v="kicker">{t(`format.${task.format}` as MessageKey)}</Txt>
  );
}

/** The source card with this app's labels. */
export function Source({ body, t, fallback, children, highlight, highlightTag, collapsible }: { body: string; t: T; fallback?: string; children?: ReactNode; highlight?: string; highlightTag?: string; collapsible?: boolean }) {
  return (
    <SourceCard
      body={body}
      fallbackLabel={fallback ?? t('v2.source.text')}
      collapseLabel={t('v2.source.collapse')}
      expandLabel={t('v2.source.expand')}
      highlight={highlight}
      highlightTag={highlightTag}
      collapsible={collapsible}
    >
      {children}
    </SourceCard>
  );
}

/**
 * One task, rendered by format. Never shows the difficulty. After the answer
 * (`revealed`) the inputs lock and the right answer is highlighted.
 *
 * From top to bottom: what to do, the source text (Nunito, foldable), the
 * question, the options with letter badges, the hints. «Ответить» is the
 * sticky footer of the screen.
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
  // The hint allowance is fixed when the task opens: answering moves the topic rate, not this task's hints.
  const [hintCap] = useState(maxHints);
  const [budget] = useState(hintBudget);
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
        <TaskHead task={task} t={t} />
        <Gap size={space.md} />
        {task.format !== 'cloze' && (
          <>
            <Source body={task.body} t={t} />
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
        <TaskHead task={task} t={t} />
        <Gap size={space.md} />
        <ErrorHuntView task={task} t={t} marked={marked} revealed={revealed} onToggle={(id) => onSelect({ kind: 'set', ids: marked.includes(id) ? marked.filter((x) => x !== id) : [...marked, id] })} />
      </View>
    );
  }

  if (task.format === 'riddle') {
    const offered = hintCap === undefined ? task.hints : task.hints.slice(0, hintCap);
    // Short options (numbers, names) fit two in a row; sentences go one under another.
    const grid = task.options.every((o) => o.text.length <= 16);
    return (
      <View>
        <TaskHead task={task} t={t} />
        <Gap size={space.md} />
        <RiddleView task={task} t={t} />
        <Gap size={space.lg} />
        <Txt v="label" style={styles.question}>
          {task.question}
        </Txt>
        <Gap size={space.md} />
        <RecallGate task={task} t={t} active={!!recallFirst} revealed={revealed} wrong={revealed && selectedId !== rightId} onRecall={onRecall}>
          <View style={grid ? styles.grid : null}>
            {task.options.map((o, i) => (
              <View key={o.id} style={grid ? styles.cell : null}>
                <Choice marker={LETTERS[i] ?? String(i + 1)} text={stripNumbering(o.text)} selected={selectedId === o.id} tone={tone(o.id)} disabled={revealed} onPress={() => onSelect(hints ? { kind: 'option', id: o.id, hints } : { kind: 'option', id: o.id })} />
              </View>
            ))}
          </View>
        </RecallGate>
        {offered.length === 0 ? (
          <Txt v="caption" color={colors.ink2} style={{ marginTop: space.sm }}>
            {t('v2.riddle.noHints')}
          </Txt>
        ) : (
          <HintBox
            hints={offered}
            opened={hints}
            revealed={revealed}
            t={t}
            onOpen={() => {
              const opened = Math.min(offered.length, hints + 1);
              setHints(opened);
              // A hint opened after picking still counts: the answer is sent with it.
              if (!revealed && selectedId) onSelect({ kind: 'option', id: selectedId, hints: opened });
            }}
          />
        )}
      </View>
    );
  }

  const findError = task.format === 'find_error' || task.format === 'math_find_error';
  return (
    <View>
      <TaskHead task={task} t={t} />
      <Gap size={space.md} />
      <Source body={task.body} t={t} />
      <Gap size={space.lg} />
      {/* In find-the-error the line on top already says what to do; the question only adds context. */}
      <Txt v={findError ? 'small' : 'label'} color={findError ? colors.ink2 : undefined} style={findError ? null : styles.question}>
        {task.question}
      </Txt>
      <Gap size={space.md} />

      {(task.format === 'mcq_text' || task.format === 'who_said_what') && (
        <RecallGate task={task} t={t} active={!!recallFirst} revealed={revealed} wrong={revealed && selectedId !== rightId} onRecall={onRecall}>
          {task.options.map((o, i) => (
            <Choice key={o.id} marker={LETTERS[i] ?? String(i + 1)} text={stripNumbering(o.text)} selected={selectedId === o.id} tone={tone(o.id)} disabled={revealed} onPress={() => onSelect({ kind: 'option', id: o.id })} />
          ))}
        </RecallGate>
      )}

      {/* No recall gate here: the sentences or solution lines are the material the error is found in. */}
      {findError &&
        task.options.map((o, i) => (
          <Choice
            key={o.id}
            marker={LETTERS[i] ?? String(i + 1)}
            text={stripNumbering(o.text)}
            selected={selectedId === o.id}
            tone={tone(o.id)}
            disabled={revealed}
            onPress={() => onSelect(hints ? { kind: 'option', id: o.id, hints } : { kind: 'option', id: o.id })}
          />
        ))}

      {task.format === 'numeric' && (
        <NumericInput
          task={task}
          raw={selection?.kind === 'number' ? selection.raw : ''}
          onChange={(raw) => onSelect(hints ? { kind: 'number', raw, hints } : { kind: 'number', raw })}
          revealed={revealed}
          right={revealed && selection?.kind === 'number' ? Math.abs((parseTyped(selection.raw) ?? NaN) - task.answer) <= task.tolerance + 1e-9 : undefined}
        />
      )}

      {(findError || task.format === 'numeric') && (
        <HintBox
          hints={hintsOf(task).slice(0, budget)}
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
  const motion = useAnswerMotion(result.correct ? 'right' : 'wrong');
  // Once, when the verdict appears: a short buzz on the phone.
  useEffect(() => {
    if (result.correct) haptic.right();
    else haptic.wrong();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rightText =
    task.format === 'numeric'
      ? `${String(task.answer).replace('.', ',')}${task.unit ? ` ${task.unit}` : ''}`
      : 'options' in task && rightId
        ? task.options.find((o) => o.id === rightId)?.text
        : undefined;
  return (
    <Animated.View style={[styles.result, styles.feedback, { backgroundColor: result.correct ? colors.okSoft : colors.badSoft }, motion]} accessibilityLiveRegion="polite">
      <Confetti run={!!result.correct} />
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}>
          <PopIn style={[styles.verdictMark, { backgroundColor: result.correct ? colors.ok : colors.bad }]}>
            <Icon name={result.correct ? 'check' : 'close'} size={16} strokeWidth={3} color={colors.surface} />
          </PopIn>
          <Txt v="label" color={result.correct ? colors.ok : colors.bad} style={{ fontFamily: fonts.black }}>
            {result.correct ? t('result.correct') : t('result.wrong')}
          </Txt>
        </Row>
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
        <Txt v="caption" color={colors.ink2} style={{ marginTop: 2 }}>
          {t('result.practiceNote')}
        </Txt>
      )}
    </Animated.View>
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
  verdictMark: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
