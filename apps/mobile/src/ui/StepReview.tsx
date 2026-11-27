import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { isClosedTask, mistakesOf, type Answer, type Mistake, type Task } from '@orleu/core';
import type { MessageKey } from '../i18n';
import { Icon } from './Icon';
import { Txt } from './kit';
import { colors, fonts, space } from './theme';

type T = (k: MessageKey, p?: Record<string, string | number>) => string;

/** One answer of the session, kept for the review at the end. */
export interface Answered {
  task: Task;
  answer: Answer;
  /** null: an open answer, checked later by the AI. */
  correct: boolean | null;
}

/**
 * The review at the end of a step: every task with ✓ or ✗; a wrong one opens
 * to show where it went wrong (the line, the pair, the blank, the order)
 * next to the right answer, and the task's own explanation. Wrong ones come
 * first and start open.
 */
export function StepReview({ items, t }: { items: readonly Answered[]; t: T }) {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => rank(a) - rank(b));
  return (
    <View style={{ gap: space.sm }}>
      <Txt v="d3" header>
        {t('v2.mistake.title')}
      </Txt>
      {sorted.map((x, i) => (
        <Row key={`${x.task.id}-${i}`} item={x} t={t} />
      ))}
    </View>
  );
}

const rank = (x: Answered) => (x.correct === false ? 0 : x.correct === null ? 1 : 2);

function Row({ item, t }: { item: Answered; t: T }) {
  const wrong = item.correct === false;
  const [open, setOpen] = useState(wrong);
  const mistakes = wrong ? mistakesOf(item.task, item.answer) : [];
  const title = item.task.format === 'investigation' ? item.task.title : item.task.question;
  const mark = item.correct === null ? { bg: colors.sky, icon: 'clock' as const } : wrong ? { bg: colors.bad, icon: 'close' as const } : { bg: colors.ok, icon: 'check' as const };
  const canOpen = wrong || isClosedTask(item.task);
  return (
    <View style={[styles.card, wrong && { borderColor: colors.bad }]}>
      <Pressable
        onPress={canOpen ? () => setOpen((o) => !o) : undefined}
        accessibilityRole={canOpen ? 'button' : undefined}
        aria-expanded={canOpen ? open : undefined}
        style={styles.head}
      >
        <View style={[styles.mark, { backgroundColor: mark.bg }]}>
          <Icon name={mark.icon} size={13} strokeWidth={3} color={item.correct === null ? colors.ink : colors.surface} />
        </View>
        <Txt v="label" style={{ flex: 1 }} numberOfLines={open ? undefined : 2}>
          {title}
        </Txt>
        {canOpen && (
          <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
            <Icon name="chev" size={16} strokeWidth={2.4} color={colors.ink2} />
          </View>
        )}
      </Pressable>
      {item.correct === null && (
        <Txt v="caption" color={colors.ink2} style={{ marginTop: 4, marginLeft: 30 }}>
          {t('v2.mistake.open')}
        </Txt>
      )}
      {open && canOpen && (
        <View style={{ marginTop: space.sm, marginLeft: 30, gap: 6 }}>
          {mistakes.map((m, i) => (
            <MistakeLine key={i} m={m} t={t} />
          ))}
          <Txt v="caption" color={colors.ink2} style={{ fontFamily: fonts.extra, marginTop: 2 }}>
            {t('v2.mistake.why')}
          </Txt>
          <Txt v="small" color={colors.ink}>
            {item.task.explanation}
          </Txt>
        </View>
      )}
    </View>
  );
}

function MistakeLine({ m, t }: { m: Mistake; t: T }) {
  const none = t('v2.mistake.none');
  switch (m.kind) {
    case 'choice':
    case 'number':
      return <Pair given={m.given ?? none} right={m.right} t={t} />;
    case 'line':
      return (
        <>
          <Txt v="small" color={colors.bad}>
            {t('v2.mistake.lineGiven', { text: m.given ?? none })}
          </Txt>
          <Txt v="small" color={colors.ok}>
            {t('v2.mistake.lineRight', { text: m.right })}
          </Txt>
        </>
      );
    case 'missed':
      return (
        <Txt v="small" color={colors.bad}>
          {t('v2.mistake.missed', { text: m.right })}
        </Txt>
      );
    case 'extra':
      return (
        <Txt v="small" color={colors.bad}>
          {t('v2.mistake.extra', { text: m.given })}
        </Txt>
      );
    case 'order':
      return (
        <>
          <Txt v="small" color={colors.bad}>
            {t('v2.mistake.orderGiven')}
          </Txt>
          {m.given.map((x, i) => (
            <Txt key={`g${i}`} v="small" color={m.right[i] === x ? colors.ink : colors.bad}>
              {i + 1}. {x}
            </Txt>
          ))}
          <Txt v="small" color={colors.ok} style={{ marginTop: 4 }}>
            {t('v2.mistake.orderRight')}
          </Txt>
          {m.right.map((x, i) => (
            <Txt key={`r${i}`} v="small" color={colors.ink}>
              {i + 1}. {x}
            </Txt>
          ))}
        </>
      );
    case 'pair':
    case 'blank':
      return (
        <Txt v="small" color={colors.ink}>
          {t(m.kind === 'pair' ? 'v2.mistake.pair' : 'v2.mistake.blank', { label: m.label, given: m.given ?? none, right: m.right })}
        </Txt>
      );
  }
}

function Pair({ given, right, t }: { given: string; right: string; t: T }) {
  return (
    <>
      <Txt v="small" color={colors.bad}>
        {t('v2.mistake.given', { text: given })}
      </Txt>
      <Txt v="small" color={colors.ok}>
        {t('v2.mistake.right', { text: right })}
      </Txt>
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, borderColor: colors.line2, borderRadius: 16, backgroundColor: colors.surface, padding: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: 24 },
  mark: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
});
