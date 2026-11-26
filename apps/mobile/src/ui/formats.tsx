import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MAX_FREE_TEXT, type ErrorHuntTaskT, type InvestigationTaskT, type NumericTaskT, type Task } from '@orleu/core';
import type { MessageKey, Params } from '../i18n';
import type { Selection } from '../logic/session';
import { FigmaSvg } from './FigmaSvg';
import { Icon } from './Icon';
import { Box, Button, Gap, Header, Row, Txt, colors, space } from './kit';
import { fonts, pressShadow } from './theme';

type T = (key: MessageKey, params?: Params) => string;
const fmt = (raw: string) => raw.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// ---------------------------------------------------------------------------
// Numeric: an answer box and our own keypad (no system keyboard jumping up).
// ---------------------------------------------------------------------------

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'] as const;
export const MAX_TYPED = 12;

export function typeKey(raw: string, key: string): string {
  if (key === '⌫') return raw.slice(0, -1);
  if (key === ',') return raw.includes(',') || raw === '' || raw === '-' ? raw : raw + ',';
  if (key === '-') return raw.startsWith('-') ? raw.slice(1) : '-' + raw;
  if (raw.replace(/[-,]/g, '').length >= MAX_TYPED) return raw;
  return raw === '0' ? key : raw + key;
}

export function NumericInput({ task, raw, onChange, revealed, right }: { task: NumericTaskT; raw: string; onChange: (raw: string) => void; revealed: boolean; right?: boolean }) {
  const [int, frac] = raw.split(',');
  const shown = raw ? fmt(int ?? '') + (frac !== undefined ? ',' + frac : '') : '';
  return (
    <View>
      <View
        style={[styles.answerBox, revealed && { borderColor: right ? colors.ok : colors.bad, backgroundColor: right ? colors.okSoft : colors.badSoft }]}
        accessibilityLabel={raw || '0'}
        accessibilityLiveRegion="polite"
      >
        <Txt v="num" style={{ fontSize: 26, lineHeight: 30 }} color={raw ? colors.ink : colors.ink3}>
          {shown || '0'}
        </Txt>
        {!revealed && <View style={styles.caret} />}
        {task.unit ? (
          <Txt v="label" color={colors.ink3} style={{ fontSize: 18 }}>
            {task.unit}
          </Txt>
        ) : null}
      </View>
      {!revealed && (
        <View style={styles.keypad}>
          {KEYS.map((k) => (
            <Pressable key={k} onPress={() => onChange(typeKey(raw, k))} accessibilityRole="button" accessibilityLabel={k === '⌫' ? 'Стереть' : k} style={({ pressed }) => [styles.key, pressed && { backgroundColor: colors.line }]}>
              <Txt v="d3" style={{ fontSize: 18 }}>
                {k}
              </Txt>
            </Pressable>
          ))}
          <Pressable onPress={() => onChange(typeKey(raw, '-'))} accessibilityRole="button" accessibilityLabel="Минус" style={[styles.key, styles.keyWide]}>
            <Txt v="d3" style={{ fontSize: 18 }}>
              ±
            </Txt>
          </Pressable>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Riddle: numbered facts, hint notes opened one by one, options in a grid.
// ---------------------------------------------------------------------------

export function RiddleView({ task, t, hintsOpen, onHint }: { task: Extract<Task, { format: 'riddle' }>; t: T; hintsOpen: number; onHint: () => void }) {
  return (
    <View>
      <Box tint="sun" style={{ padding: 18, borderWidth: 2, borderColor: colors.ink, overflow: 'hidden' }}>
        <FigmaSvg name="qmarks" width={70} style={{ position: 'absolute', right: -8, top: -10, transform: [{ rotate: '14deg' }] }} />
        <Txt v="d2" style={{ maxWidth: 250 }}>
          {task.body}
        </Txt>
        <Gap size={space.md} />
        {task.facts.map((f, i) => (
          <Row key={i} gap={8} style={{ alignItems: 'flex-start', marginTop: 6 }}>
            <View style={styles.factNo}>
              <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.black }}>
                {i + 1}
              </Txt>
            </View>
            <Txt v="label" style={{ flex: 1, fontSize: 14.5, lineHeight: 20 }}>
              {f}
            </Txt>
          </Row>
        ))}
      </Box>
      <Gap size={space.xl} />
      {task.hints.length === 0 ? (
        <Txt v="caption">{t('v2.riddle.noHints')}</Txt>
      ) : (
      <>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt v="kicker">{t('v2.riddle.hints')}</Txt>
        <Txt v="caption">{t('v2.riddle.opened', { n: hintsOpen, total: task.hints.length })}</Txt>
      </Row>
      <Gap size={space.sm} />
      <View style={styles.notes}>
        {task.hints.map((h, i) => {
          const open = i < hintsOpen;
          const next = i === hintsOpen;
          const tilt = [-2, 1.5, -1][i] ?? 0;
          return open ? (
            <View key={i} style={[styles.note, { backgroundColor: colors.paper, transform: [{ rotate: `${tilt}deg` }] }]}>
              <Txt v="small" color={colors.ink} style={{ fontSize: 12.5, lineHeight: 17, fontFamily: fonts.bold }}>
                {h}
              </Txt>
            </View>
          ) : (
            <Pressable
              key={i}
              disabled={!next}
              onPress={onHint}
              accessibilityRole="button"
              accessibilityLabel={t('v2.riddle.openHint')}
              style={[styles.note, styles.noteClosed, { transform: [{ rotate: `${tilt}deg` }], backgroundColor: next ? colors.sky : colors.locked }, !next && { opacity: 0.6, boxShadow: 'none' }]}
            >
              {next ? <Txt v="d1">?</Txt> : <Icon name="lock" size={20} color={colors.ink2} />}
            </Pressable>
          );
        })}
      </View>
      </>
      )}
      <Gap size={space.lg} />
      <Txt v="label" style={{ fontSize: 17, lineHeight: 23 }}>
        {task.question}
      </Txt>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Error hunt: the reference, then the text to check, several marks.
// ---------------------------------------------------------------------------

export function ErrorHuntView({ task, t, marked, onToggle, revealed }: { task: ErrorHuntTaskT; t: T; marked: readonly string[]; onToggle: (id: string) => void; revealed: boolean }) {
  const kind = new Map(task.errors.map((e) => [e.id, e.kind]));
  return (
    <View>
      <Box tint="sky">
        <Txt v="kicker">{t('v2.hunt.reference')}</Txt>
        <Txt v="small" color={colors.ink} style={{ marginTop: 6, lineHeight: 20 }}>
          {task.body}
        </Txt>
      </Box>
      <Gap size={space.lg} />
      <Txt v="label" style={{ fontSize: 17, lineHeight: 23 }}>
        {task.question}
      </Txt>
      <Gap size={space.md} />
      <View style={styles.paper}>
        {task.options.map((o) => {
          const on = marked.includes(o.id);
          const err = kind.get(o.id);
          const tone = !revealed ? (on ? 'sel' : null) : err && on ? 'ok' : err ? 'miss' : on ? 'bad' : null;
          return (
            <Pressable
              key={o.id}
              onPress={() => onToggle(o.id)}
              disabled={revealed}
              accessibilityRole="checkbox"
              aria-checked={on}
              style={StyleSheet.flatten([styles.sentence, tone === 'sel' && [styles.sentenceSel, pressShadow], tone === 'ok' && styles.sentenceOk, tone === 'bad' && styles.sentenceBad, tone === 'miss' && styles.sentenceMiss])}
            >
              <Txt v="label" style={{ fontFamily: fonts.semi, lineHeight: 22 }}>
                {o.text}
              </Txt>
              {revealed && err ? (
                <View style={styles.kindTag}>
                  <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.extra }}>
                    {t(err === 'fact' ? 'v2.hunt.fact' : 'v2.hunt.logic')}
                  </Txt>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {!revealed && (
        <Txt v="caption" style={{ marginTop: space.sm }}>
          {t('v2.hunt.marked', { n: marked.length, total: task.errors.length })}
        </Txt>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Investigation: the old case board, finished. One card per suspect; a read
// card is taped over and keeps a «read again» button.
// ---------------------------------------------------------------------------

const TILT = [-5, 2, -2];
const TAPE = 'НЕ ПЕРЕСЕКАТЬ · НЕ ПЕРЕСЕКАТЬ · НЕ ПЕРЕСЕКАТЬ';

export function InvestigationView({
  task,
  t,
  selection,
  onSelect,
  revealed,
  read,
  onRead,
}: {
  task: InvestigationTaskT;
  t: T;
  selection: Extract<Selection, { kind: 'verdict' }>;
  onSelect: (s: Selection) => void;
  revealed: boolean;
  read: ReadonlySet<string>;
  onRead: (suspectId: string) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [brief, setBrief] = useState(false);
  const picked = task.suspects.find((s) => s.id === selection.suspectId) ?? null;
  const allRead = task.suspects.every((s) => read.has(s.id));
  const setPick = (suspectId: string) => onSelect({ ...selection, suspectId });

  return (
    <View>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt v="d1" header>
            {task.title}
          </Txt>
          <Txt v="label" style={{ marginTop: space.sm }}>
            {task.question.split('?')[0]}?
          </Txt>
        </View>
        <Pressable onPress={() => setBrief((b) => !b)} accessibilityRole="button" accessibilityLabel={t('v2.inv.brief')}>
          <FigmaSvg name="lensQ" width={58} />
        </Pressable>
      </Row>
      <Gap size={space.md} />
      <Pressable onPress={() => setBrief((b) => !b)} style={styles.brief} accessibilityRole="button">
        <Txt v="kicker">{t('v2.inv.brief')}</Txt>
        {brief && (
          <Txt v="small" color={colors.ink} style={{ marginTop: 4 }}>
            {task.body}
          </Txt>
        )}
        {!brief && <Txt v="caption">{t('v2.inv.briefTap')}</Txt>}
      </Pressable>

      <View style={styles.cards}>
        {task.suspects.map((s, i) => {
          const done = read.has(s.id);
          return (
            <Pressable
              key={s.id}
              onPress={() => setOpen(i)}
              accessibilityRole="button"
              accessibilityLabel={t('v2.inv.testimonyOf', { name: s.name })}
              style={StyleSheet.flatten([styles.card, pressShadow, { transform: [{ rotate: `${TILT[i] ?? 0}deg` }], backgroundColor: done ? '#f4ebdc' : colors.paper }])}
            >
              <Txt v="d1" style={{ fontFamily: fonts.displayBlack, fontSize: 30, lineHeight: 32 }}>
                {i + 1}
              </Txt>
              <FigmaSvg name="scribbleCard" width={44} style={{ position: 'absolute', right: 8, top: 12 }} />
              {done && (
                <>
                  <View style={[styles.tape, { top: '34%', transform: [{ rotate: `${[-24, 16, -14][i] ?? -20}deg` }] }]}>
                    <Txt v="caption" color={colors.ink} style={styles.tapeText} numberOfLines={1}>
                      {TAPE}
                    </Txt>
                  </View>
                  <View style={[styles.tape, { top: '50%', transform: [{ rotate: `${[14, -20, 22][i] ?? 18}deg` }] }]}>
                    <Txt v="caption" color={colors.ink} style={styles.tapeText} numberOfLines={1}>
                      {TAPE}
                    </Txt>
                  </View>
                  <View style={styles.reread}>
                    <Icon name="refresh" size={15} strokeWidth={2.4} color={colors.ink} />
                  </View>
                </>
              )}
              <View style={styles.who}>
                <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.black, fontSize: 11.5 }} numberOfLines={1}>
                  {s.name}
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.readPill}>
        <Icon name="doc" size={16} strokeWidth={2} color={colors.ink} />
        <Txt v="label" style={{ fontSize: 13.5 }}>
          {t('v2.inv.read', { n: read.size, total: task.suspects.length })}
        </Txt>
      </View>

      <Row gap={space.md} style={{ alignItems: 'stretch', marginTop: space.lg }}>
        <View style={styles.dossier}>
          <Txt v="label" center style={{ fontSize: 13 }}>
            {picked ? t('v2.inv.dossierNo', { n: task.suspects.indexOf(picked) + 1 }) : t('v2.inv.dossier')}
          </Txt>
          <Row gap={8} style={{ alignItems: 'flex-start', marginTop: space.sm }}>
            <View style={styles.photo}>
              <Txt v="d2">{picked ? picked.name[0] : '?'}</Txt>
            </View>
            <View style={{ flex: 1, gap: 5 }}>
              <DossierLine label={t('v2.inv.name')} value={picked?.name} />
              <DossierLine label={t('v2.inv.role')} value={picked?.role} />
            </View>
          </Row>
          <View style={{ marginTop: space.sm, gap: 6 }}>
            {picked ? (
              <>
                <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.extra }}>
                  {t('v2.inv.says')}
                </Txt>
                <Txt v="caption" color={colors.ink2} style={{ lineHeight: 15 }} numberOfLines={5}>
                  {read.has(picked.id) ? `«${picked.testimony[0]}»` : t('v2.inv.notRead')}
                </Txt>
              </>
            ) : (
              [0, 1, 2, 3, 4].map((i) => <View key={i} style={styles.line} />)
            )}
          </View>
        </View>
        <View style={styles.guilty}>
          <FigmaSvg name="qmarks" width={70} style={{ position: 'absolute', left: -6, top: -6, transform: [{ rotate: '-14deg' }] }} />
          <FigmaSvg name="fingerprint" width={38} style={{ position: 'absolute', right: 4, bottom: 2, transform: [{ rotate: '12deg' }] }} />
          <FigmaSvg name="lens" width={34} style={{ position: 'absolute', right: 8, top: 8, transform: [{ rotate: '20deg' }] }} />
          {picked ? (
            <View style={{ alignItems: 'center' }}>
              <Txt v="kicker" color={colors.ink}>
                {t('v2.inv.version')}
              </Txt>
              <Txt v="d2" center style={{ marginTop: space.sm }}>
                {picked.name}
              </Txt>
            </View>
          ) : (
            <Txt v="d2" center>
              {t('v2.inv.who')}
            </Txt>
          )}
        </View>
      </Row>

      <View style={styles.susList}>
        {task.suspects.map((s, i) => {
          const on = selection.suspectId === s.id;
          return (
            <Pressable key={s.id} disabled={revealed} onPress={() => setPick(s.id)} accessibilityRole="radio" aria-checked={on} style={[styles.susPill, on && { backgroundColor: colors.ink }]}>
              <Txt v="d3" color={on ? colors.surface : colors.ink}>
                {i + 1}. {s.name}
              </Txt>
              {on ? <Icon name="check" size={18} strokeWidth={2.6} color={colors.surface} /> : null}
            </Pressable>
          );
        })}
      </View>

      {(allRead || revealed) && (
        <>
          <Gap size={space.lg} />
          <Txt v="label" style={{ fontSize: 16 }}>
            {t('v2.inv.prove')}
          </Txt>
          <Gap size={space.sm} />
          <TextInput
            style={styles.input}
            multiline
            editable={!revealed}
            maxLength={MAX_FREE_TEXT}
            value={selection.text}
            onChangeText={(text) => onSelect({ ...selection, text })}
            placeholder={t('v2.inv.provePlaceholder')}
            placeholderTextColor={colors.ink3}
            textAlignVertical="top"
            accessibilityLabel={t('v2.inv.prove')}
          />
        </>
      )}
      {!allRead && !revealed && (
        <Txt v="caption" style={{ marginTop: space.md }}>
          {t('v2.inv.readFirst')}
        </Txt>
      )}

      <Modal visible={open !== null} animationType="slide" onRequestClose={() => setOpen(null)}>
        {open !== null && task.suspects[open] && (
          <Testimony
            t={t}
            n={open + 1}
            total={task.suspects.length}
            suspect={task.suspects[open]}
            onClose={() => {
              onRead(task.suspects[open]!.id);
              setOpen(null);
            }}
          />
        )}
      </Modal>
    </View>
  );
}

function DossierLine({ label, value }: { label: string; value?: string }) {
  return (
    <View style={styles.dline}>
      <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.extra, fontSize: 11 }} numberOfLines={2}>
        {label}: <Txt v="caption" color={colors.ink2} style={{ fontSize: 11 }}>{value ?? ''}</Txt>
      </Txt>
    </View>
  );
}

/** A testimony on paper, full screen, large text. Closing it marks the card read. */
function Testimony({ t, n, total, suspect, onClose }: { t: T; n: number; total: number; suspect: InvestigationTaskT['suspects'][number]; onClose: () => void }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#efe9dc' }}>
      <Header title={t('v2.inv.testimonyN', { n, total })} onBack={onClose} close />
      <ScrollView contentContainerStyle={{ padding: space.xl }}>
        <View style={styles.doc}>
          <View style={styles.stamp}>
            <Txt v="caption" color={colors.bad} style={{ fontFamily: fonts.black, letterSpacing: 1 }}>
              {t('v2.inv.stamp')}
            </Txt>
          </View>
          <Txt v="kicker" color={colors.ink3}>
            {t('v2.inv.testimony')}
          </Txt>
          <Txt v="d2" style={{ marginTop: space.sm }}>
            {suspect.name}
          </Txt>
          <Txt v="caption">{suspect.role}</Txt>
          <Gap size={space.lg} />
          <Txt v="reading" style={{ fontSize: 18, lineHeight: 31 }}>
            {suspect.testimony.join(' ')}
          </Txt>
        </View>
      </ScrollView>
      <View style={{ padding: space.xl, paddingTop: space.md }}>
        <Button title={t('v2.inv.closeRead')} onPress={onClose} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  answerBox: { height: 64, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 18, gap: 8 },
  caret: { width: 2, height: 28, backgroundColor: colors.ink },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.lg },
  key: { width: '31.5%', height: 50, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  keyWide: { width: '100%', height: 42 },
  factNo: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  notes: { flexDirection: 'row', gap: 10 },
  note: { flex: 1, aspectRatio: 1, borderWidth: 2, borderColor: colors.ink, borderRadius: 6, padding: 8, ...pressShadow },
  noteClosed: { alignItems: 'center', justifyContent: 'center' },
  paper: { backgroundColor: '#fffdf6', borderWidth: 1, borderColor: colors.line2, borderRadius: 6, padding: 12, gap: 8 },
  sentence: { padding: 12, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.line2, backgroundColor: colors.surface },
  sentenceSel: { borderStyle: 'solid', borderColor: colors.ink },
  sentenceOk: { borderStyle: 'solid', borderColor: colors.ok, backgroundColor: colors.okSoft },
  sentenceBad: { borderStyle: 'solid', borderColor: colors.bad, backgroundColor: colors.badSoft },
  sentenceMiss: { borderStyle: 'solid', borderColor: colors.sun, backgroundColor: colors.sunSoft },
  kindTag: { alignSelf: 'flex-start', marginTop: 6, height: 22, paddingHorizontal: 8, borderRadius: 11, backgroundColor: colors.surface, justifyContent: 'center' },
  brief: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.ink2, borderRadius: 14, padding: 12, backgroundColor: colors.surface },
  cards: { flexDirection: 'row', gap: 14, paddingTop: space.lg, paddingHorizontal: 4 },
  card: { flex: 1, aspectRatio: 3 / 4.1, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, padding: 10, overflow: 'hidden' },
  tape: { position: 'absolute', left: '-30%', width: '160%', height: 20, backgroundColor: colors.tape, borderTopWidth: 2, borderBottomWidth: 2, borderColor: colors.ink, justifyContent: 'center', zIndex: 2 },
  tapeText: { fontSize: 7.5, lineHeight: 10, fontFamily: fonts.black, letterSpacing: 0.8 },
  reread: { position: 'absolute', right: 7, bottom: 7, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', zIndex: 4 },
  who: { position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(255,251,243,0.92)', paddingHorizontal: 4, borderRadius: 4, zIndex: 3, maxWidth: '70%' },
  readPill: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, marginTop: space.lg },
  dossier: { flex: 1, backgroundColor: '#ebeadf', borderWidth: 1.5, borderColor: colors.ink, borderRadius: 4, padding: 12, boxShadow: `4px 4px 0px -1px #ebeadf, 4px 4px 0px 0px ${colors.ink}` },
  photo: { width: 44, height: 54, backgroundColor: '#f8e3c3', borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  dline: { borderBottomWidth: 1.5, borderBottomColor: colors.ink, paddingBottom: 1 },
  line: { borderBottomWidth: 1.5, borderBottomColor: colors.ink, height: 12 },
  guilty: { flex: 1, minHeight: 196, backgroundColor: colors.sun, borderWidth: 2, borderColor: colors.ink, borderRadius: 20, alignItems: 'center', justifyContent: 'center', padding: 14, overflow: 'hidden', ...pressShadow },
  susList: { borderWidth: 2, borderColor: colors.ink, borderRadius: 20, padding: 10, gap: 8, backgroundColor: colors.surface, marginTop: space.lg },
  susPill: { height: 44, borderRadius: 22, backgroundColor: '#f1ebea', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: { minHeight: 140, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, padding: 14, fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.ink },
  doc: { backgroundColor: '#fffdf6', borderWidth: 1, borderColor: colors.line2, borderRadius: 6, padding: 22 },
  stamp: { position: 'absolute', right: 14, top: 14, transform: [{ rotate: '8deg' }], borderWidth: 2, borderColor: colors.bad, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3, opacity: 0.75 },
});
