import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ClozeTaskT, MatchTaskT, OrderTaskT } from '@orleu/core';
import type { MessageKey, Params } from '../i18n';
import { Icon } from './Icon';
import { Choice, Gap, Row, Txt, colors, space } from './kit';
import { fonts } from './theme';

type T = (key: MessageKey, params?: Params) => string;

/** A start order that is never the right one: the items rotated by one step from a fixed shuffle. */
export function startOrder(task: OrderTaskT): string[] {
  const ids = [...task.items].sort((a, b) => (hash(task.id + a.id) - hash(task.id + b.id))).map((i) => i.id);
  const same = ids.every((id, i) => id === task.answerOrder[i]);
  return same ? [...ids.slice(1), ids[0]!] : ids;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/**
 * Put in order: arrows move a step up or down. After the answer every item
 * shows whether it stands where it should, and the right place.
 */
export function OrderView({ task, ids, onChange, revealed, t }: { task: OrderTaskT; ids: readonly string[]; onChange: (ids: string[]) => void; revealed: boolean; t: T }) {
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    const next = [...ids];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <View>
      <Txt v="small">{t('v2.order.hint')}</Txt>
      <Gap size={space.sm} />
      {ids.map((id, i) => {
        const item = task.items.find((x) => x.id === id);
        const right = task.answerOrder.indexOf(id);
        const ok = revealed ? right === i : undefined;
        return (
          <View key={id} style={[styles.row, ok === true && styles.good, ok === false && styles.bad]}>
            <View style={[styles.num, ok === true && { backgroundColor: colors.ok }, ok === false && { backgroundColor: colors.bad }]}>
              <Txt v="label" color={colors.surface} style={{ fontSize: 13 }}>
                {i + 1}
              </Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt v="small" color={colors.ink}>
                {item?.text}
              </Txt>
              {ok === false && <Txt v="caption">{t('v2.order.rightPlace', { n: right + 1 })}</Txt>}
            </View>
            {!revealed && (
              <View style={{ gap: 4 }}>
                <Pressable onPress={() => move(i, -1)} disabled={i === 0} accessibilityRole="button" accessibilityLabel={t('v2.order.up')} style={[styles.arrow, i === 0 && styles.off]}>
                  <View style={{ transform: [{ rotate: '90deg' }] }}>
                    <Icon name="back" size={16} color={colors.ink} />
                  </View>
                </Pressable>
                <Pressable onPress={() => move(i, 1)} disabled={i === ids.length - 1} accessibilityRole="button" accessibilityLabel={t('v2.order.down')} style={[styles.arrow, i === ids.length - 1 && styles.off]}>
                  <View style={{ transform: [{ rotate: '-90deg' }] }}>
                    <Icon name="back" size={16} color={colors.ink} />
                  </View>
                </Pressable>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/**
 * Match pairs: tap a left card, then the right one it goes with. A pair is
 * undone by tapping its left card again. After the answer right and wrong
 * pairs are marked and a wrong one shows its partner.
 */
export function MatchView({ task, pairs, onChange, revealed, t }: { task: MatchTaskT; pairs: Readonly<Record<string, string>>; onChange: (pairs: Record<string, string>) => void; revealed: boolean; t: T }) {
  const [active, setActive] = useState<string | null>(task.left[0]?.id ?? null);
  const usedRight = new Set(Object.values(pairs));
  const label = (id: string) => String(task.left.findIndex((l) => l.id === id) + 1);
  const rightOf = (leftId: string) => task.pairs.find((p) => p.left === leftId)?.right;
  return (
    <View>
      <Txt v="small">{t('v2.match.hint')}</Txt>
      <Gap size={space.sm} />
      {task.left.map((l, i) => {
        const chosen = pairs[l.id];
        const textOf = (id: string | undefined) => task.right.find((r) => r.id === id)?.text;
        const ok = revealed ? chosen !== undefined && textOf(chosen) === textOf(rightOf(l.id)) : undefined;
        const chosenText = chosen ? task.right.find((r) => r.id === chosen)?.text : null;
        return (
          <Pressable
            key={l.id}
            disabled={revealed}
            onPress={() => {
              if (chosen) {
                const { [l.id]: _, ...rest } = pairs;
                onChange(rest);
              }
              setActive(l.id);
            }}
            accessibilityRole="button"
            style={[styles.row, active === l.id && !revealed && styles.active, ok === true && styles.good, ok === false && styles.bad]}
          >
            <View style={styles.num}>
              <Txt v="label" color={colors.surface} style={{ fontSize: 13 }}>
                {i + 1}
              </Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt v="small" color={colors.ink}>
                {l.text}
              </Txt>
              <Txt v="caption" color={chosenText ? colors.ink : colors.ink3} style={{ fontFamily: fonts.bold, marginTop: 2 }}>
                → {chosenText ?? t('v2.match.empty')}
              </Txt>
              {ok === false && <Txt v="caption">{t('v2.match.right', { text: task.right.find((r) => r.id === rightOf(l.id))?.text ?? '' })}</Txt>}
            </View>
          </Pressable>
        );
      })}
      {!revealed && (
        <>
          <Gap size={space.md} />
          <Txt v="kicker">{active ? t('v2.match.pickFor', { n: label(active) }) : t('v2.match.pickLeft')}</Txt>
          <Gap size={space.sm} />
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {task.right.map((r) => {
              const taken = usedRight.has(r.id);
              return (
                <Pressable
                  key={r.id}
                  disabled={!active || taken}
                  onPress={() => {
                    if (!active) return;
                    const next = { ...pairs, [active]: r.id };
                    onChange(next);
                    setActive(task.left.find((x) => !next[x.id])?.id ?? null);
                  }}
                  accessibilityRole="button"
                  style={[styles.chip, taken && styles.off]}
                >
                  <Txt v="small" color={colors.ink}>
                    {r.text}
                  </Txt>
                </Pressable>
              );
            })}
          </Row>
        </>
      )}
    </View>
  );
}

/**
 * Fill the gaps: the text with numbered blanks, and under it a row of
 * choices per blank. After the answer a wrong blank shows the right word.
 */
export function ClozeView({ task, values, onChange, revealed, t }: { task: ClozeTaskT; values: Readonly<Record<string, string>>; onChange: (values: Record<string, string>) => void; revealed: boolean; t: T }) {
  const n = (id: string) => task.blanks.findIndex((b) => b.id === id) + 1;
  const parts = task.body.split(/(\{\{[^}]+\}\})/g);
  return (
    <View>
      <View style={styles.doc}>
        <Txt v="reading" style={{ fontSize: 16, lineHeight: 28 }}>
          {parts.map((p, i) => {
            const m = /^\{\{([^}]+)\}\}$/.exec(p);
            if (!m) return p;
            const id = m[1]!;
            const blank = task.blanks.find((b) => b.id === id);
            const v = values[id];
            const ok = revealed ? v === blank?.answer : undefined;
            return (
              <Txt key={i} v="reading" color={ok === false ? colors.bad : ok === true ? colors.ok : colors.blue} style={{ fontFamily: fonts.extra, fontSize: 16 }}>
                {` [${n(id)}: ${v ?? '…'}] `}
              </Txt>
            );
          })}
        </Txt>
      </View>
      <Gap size={space.md} />
      {task.blanks.map((b) => (
        <View key={b.id} style={{ marginBottom: space.md }}>
          <Txt v="kicker">{t('v2.cloze.blank', { n: n(b.id) })}</Txt>
          <Gap size={6} />
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {b.options.map((o, i) => (
              <View key={o} style={{ minWidth: 90, flexGrow: 1 }}>
                <Choice
                  marker={String.fromCharCode(1040 + i)}
                  text={o}
                  selected={values[b.id] === o}
                  disabled={revealed}
                  tone={revealed ? (o === b.answer ? 'good' : values[b.id] === o ? 'bad' : undefined) : undefined}
                  onPress={() => onChange({ ...values, [b.id]: o })}
                />
              </View>
            ))}
          </Row>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 2, borderColor: colors.line2, backgroundColor: colors.surface, marginBottom: 8 },
  active: { borderColor: colors.ink },
  good: { borderColor: colors.ok, backgroundColor: colors.okSoft },
  bad: { borderColor: colors.bad, backgroundColor: colors.badSoft },
  num: { width: 26, height: 26, borderRadius: 8, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  arrow: { width: 34, height: 30, borderRadius: 8, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  off: { opacity: 0.35 },
  chip: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface },
  doc: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 16 },
});
