import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from './Icon';
import { Txt } from './kit';
import { sourceOf, splitEvidence } from './taskText';
import { colors, fonts, space } from './theme';

/**
 * The text a task is about: a label of its kind («ОБЪЯВЛЕНИЕ», «СПРАВКА»,
 * else «ТЕКСТ»), then the text in the reading face (Nunito 18/29, as in
 * Reading), never the display font. The header folds it away to leave room
 * for the options; the toggle is a sibling of the text, not its parent.
 * `highlight` puts a yellow marker on a phrase (the worked example).
 */
export function SourceCard({
  body,
  fallbackLabel,
  collapseLabel,
  expandLabel,
  highlight,
  highlightTag,
  children,
  collapsible = true,
}: {
  body: string;
  fallbackLabel: string;
  collapseLabel: string;
  expandLabel: string;
  highlight?: string;
  /** A small tag right after the marked phrase: «Ответ здесь». */
  highlightTag?: string;
  /** Under the text, inside the card: the facts of a riddle. */
  children?: ReactNode;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(true);
  const { label, text } = sourceOf(body);
  const parts = splitEvidence(text, highlight);
  const head = (
    <>
      <Icon name="doc" size={16} strokeWidth={2} color={colors.ink2} />
      <Txt v="kicker" style={{ flex: 1 }} numberOfLines={1}>
        {label ?? fallbackLabel}
      </Txt>
      {collapsible ? (
        <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
          <Icon name="chev" size={18} strokeWidth={2.2} color={colors.ink2} />
        </View>
      ) : null}
    </>
  );
  return (
    <View style={styles.card}>
      {collapsible ? (
        <Pressable
          onPress={() => setOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityLabel={open ? collapseLabel : expandLabel}
          aria-expanded={open}
          style={({ pressed }) => [styles.head, pressed && { backgroundColor: colors.locked }]}
        >
          {head}
        </Pressable>
      ) : (
        <View style={styles.head}>{head}</View>
      )}
      {open && (
        <View style={styles.body}>
          <Txt v="reading" style={styles.text}>
            {parts ? (
              <>
                {parts[0]}
                <Txt v="reading" style={[styles.text, styles.mark]}>
                  {parts[1]}
                </Txt>
                {parts[2]}
              </>
            ) : (
              text
            )}
          </Txt>
          {parts && highlightTag ? (
            <View style={styles.tag}>
              <Icon name="highlight" size={14} strokeWidth={2.2} color={colors.ink} />
              <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.extra }}>
                {highlightTag}
              </Txt>
            </View>
          ) : null}
          {children}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#fffdf6', borderWidth: 1.5, borderColor: colors.line2, borderRadius: 16, overflow: 'hidden' },
  head: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: space.lg, paddingTop: 4 },
  body: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  text: { fontSize: 18, lineHeight: 29, color: colors.ink },
  mark: { backgroundColor: colors.sun, borderRadius: 4 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: space.sm, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.sunSoft, borderWidth: 1.5, borderColor: colors.ink },
});
