import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { rightAnswerText, type ClosedTask } from '@orleu/core';
import type { MessageKey, Params } from '../i18n';
import { Appear, PopIn } from './anim';
import { Icon } from './Icon';
import { Button, Gap, IconButton, Row, Screen, Txt, colors, space } from './kit';
import { firstSentence, splitEvidence, sourceOf, stripNumbering } from './taskText';
import { Source } from './TaskView';
import { fonts } from './theme';

type T = (key: MessageKey, params?: Params) => string;
type Step = 'question' | 'find' | 'answer';
const STEP_NAME: Record<Step, MessageKey> = { question: 'v2.example.step.question', find: 'v2.example.step.find', answer: 'v2.example.step.answer' };

/**
 * «Разберём пример»: a solved task of a new topic, before the first task of
 * it, in three short steps. The question; where the answer lies in the text
 * (the task's `evidence` in a yellow marker, skipped when the task has
 * none); the answer with one line of why. «✕» leaves, the last step goes on
 * to the task.
 */
export function ExampleSteps({ example, t, onClose, onDone }: { example: ClosedTask; t: T; onClose: () => void; onDone: () => void }) {
  // Maths looks for the answer in a solution, not in a text.
  const stepName = (s: Step): MessageKey => (s === 'find' && (example.module === 'math' || example.format === 'math_find_error') ? 'v2.example.step.findSolution' : STEP_NAME[s]);
  const canFind = !!splitEvidence(sourceOf(example.body).text, example.evidence);
  const steps: Step[] = canFind ? ['question', 'find', 'answer'] : ['question', 'answer'];
  const [at, setAt] = useState(0);
  const step = steps[at]!;
  const last = at === steps.length - 1;
  const findError = example.format === 'find_error' || example.format === 'math_find_error';
  const lines = findError ? example.options : null;
  const wrongLine = findError ? example.errorLocation : null;
  const answer = findError ? t('v2.example.errorLine', { n: example.options.findIndex((o) => o.id === example.errorLocation) + 1 }) : rightAnswerText(example);

  return (
    <Screen
      header={
        <View style={styles.top}>
          <IconButton icon="close" label={t('common.toToday')} onPress={onClose} />
          <StepBar steps={steps} at={at} t={t} stepName={stepName} />
        </View>
      }
      footer={<Button title={last ? t('v2.example.toTask') : t('v2.example.next')} onPress={() => (last ? onDone() : setAt(at + 1))} />}
    >
      <Txt v="kicker" color={colors.blue}>
        {t('v2.example.title').toUpperCase()}
      </Txt>
      <Txt v="small" style={{ marginTop: 2 }}>
        {t('v2.example.lead')}
      </Txt>
      <Gap size={space.md} />
      {/* Keyed by step: each step comes in with its own small entrance. */}
      <Appear key={step}>
        {step === 'question' && (
          <>
            <Source body={example.format === 'cloze' ? example.body.replace(/\{\{[^}]+\}\}/g, '___') : example.body} t={t} collapsible={false}>
              {example.format === 'riddle' ? <Facts facts={example.facts} /> : null}
            </Source>
            <Gap size={space.lg} />
            <Txt v="label" style={{ fontSize: 18, lineHeight: 24 }}>
              {example.question}
            </Txt>
            {lines && <Lines lines={lines} />}
          </>
        )}
        {step === 'find' && (
          <>
            <Txt v="label">{t('v2.example.findLead')}</Txt>
            <Gap size={space.sm} />
            <Source body={example.body} t={t} highlight={example.evidence} highlightTag={t('v2.example.here')} collapsible={false} />
          </>
        )}
        {step === 'answer' && (
          <>
            <Txt v="label" style={{ fontSize: 17, lineHeight: 23 }}>
              {example.question}
            </Txt>
            {lines && <Lines lines={lines} wrong={wrongLine} t={t} />}
            <Gap size={space.md} />
            <View style={styles.answer}>
              <Row gap={10} style={{ alignItems: 'flex-start' }}>
                <PopIn style={styles.check}>
                  <Icon name="check" size={18} strokeWidth={3} color={colors.surface} />
                </PopIn>
                <Txt v="label" style={{ flex: 1, fontSize: 17, lineHeight: 23 }}>
                  {answer}
                </Txt>
              </Row>
              <Txt v="small" color={colors.ink} style={{ marginTop: space.sm }}>
                <Txt v="small" color={colors.ink} style={{ fontFamily: fonts.extra }}>
                  {t('v2.example.why')}:{' '}
                </Txt>
                {firstSentence(example.explanation)}
              </Txt>
            </View>
          </>
        )}
      </Appear>
    </Screen>
  );
}

/** Which step this is: a segment per step, the names under them. */
function StepBar({ steps, at, t, stepName }: { steps: Step[]; at: number; t: T; stepName: (s: Step) => MessageKey }) {
  return (
    <View style={{ flex: 1 }} accessibilityRole="progressbar" accessibilityLabel={t('v2.example.stepOf', { n: at + 1, total: steps.length, name: t(stepName(steps[at]!)) })}>
      <Row gap={6}>
        {steps.map((s, i) => (
          <View key={s} style={[styles.seg, i <= at && styles.segOn]} />
        ))}
      </Row>
      <Row gap={6} style={{ marginTop: 4 }}>
        {steps.map((s, i) => (
          <Txt key={s} v="caption" color={i === at ? colors.ink : colors.ink2} style={{ flex: 1, fontSize: 11, fontFamily: i === at ? fonts.extra : fonts.bold }} numberOfLines={1}>
            {t(stepName(s))}
          </Txt>
        ))}
      </Row>
    </View>
  );
}

function Facts({ facts }: { facts: readonly string[] }) {
  return (
    <View style={{ marginTop: space.md, gap: 6 }}>
      {facts.map((f, i) => (
        <Txt key={i} v="body" color={colors.ink} style={{ fontSize: 16, lineHeight: 24 }}>
          {`${i + 1}. ${stripNumbering(f)}`}
        </Txt>
      ))}
    </View>
  );
}

/** The lines of a solution or a retelling; after the answer the wrong one is marked. */
function Lines({ lines, wrong, t }: { lines: readonly { id: string; text: string }[]; wrong?: string | null; t?: T }) {
  return (
    <View style={{ marginTop: space.md, gap: 6 }}>
      {lines.map((o, i) => {
        const bad = !!wrong && o.id === wrong;
        return (
          <View key={o.id} style={[styles.line, bad && styles.lineBad]}>
            <Txt v="small" color={colors.ink} style={{ fontFamily: bad ? fonts.extra : fonts.semi }}>
              {`${i + 1}. ${stripNumbering(o.text)}`}
            </Txt>
            {bad && t ? (
              <Txt v="caption" color={colors.bad} style={{ fontFamily: fonts.extra, marginTop: 2 }}>
                {t('v2.example.errorHere')}
              </Txt>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: space.sm, paddingRight: space.lg, minHeight: 56 },
  seg: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.line },
  segOn: { backgroundColor: colors.ink },
  answer: { backgroundColor: colors.okSoft, borderWidth: 2, borderColor: colors.ok, borderRadius: 18, padding: space.lg },
  check: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.ok, alignItems: 'center', justifyContent: 'center' },
  line: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  lineBad: { borderColor: colors.bad, backgroundColor: colors.badSoft },
});
