import { useCallback, useEffect, useState } from 'react';
import { Platform, Share, StyleSheet, TextInput, View } from 'react-native';
import { ASSIGN_COUNTS, decodeResultCard, type ASSIGN_DUE_DAYS, type ClassAttention, type ClassCreated, type ClassOverview, type ClassResultCard, type ClassStudentRow } from '@orleu/core';
import { assignTopic, createClass, loadOverview, unassignTopic, type ClassOutcome } from '../src/api/classroom';
import { SKILLS } from '../src/content/bundled';
import { skillTitle, type MessageKey } from '../src/i18n';
import { classReportHtml } from '../src/logic/classReport';
import { dateOfDay } from '../src/logic/stats';
import { useApp } from '../src/state/AppState';
import type { ReceivedCard, TeacherClass } from '../src/storage/appStore';
import { deviceStore } from '../src/storage/device';
import { formatDate } from '../src/ui/dates';
import { Box, Button, Chip, Gap, Header, Loading, Notice, Panel, Row, Screen, Txt, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';
import { canPrint, printHtml } from '../src/ui/print';
import { fonts } from '../src/ui/theme';

const ERRORS = {
  invalid: 'v2.class.errOther',
  not_found: 'v2.teacher.errDenied',
  offline: 'v2.class.errOffline',
  busy: 'v2.class.errBusy',
  denied: 'v2.teacher.errDenied',
  error: 'v2.class.errOther',
} as const;
type Problem = keyof typeof ERRORS;
type T = (k: MessageKey, p?: Record<string, string | number>) => string;
type Lang = 'ru' | 'kk';

const ATTENTION_TINT: Record<ClassAttention, string> = { low: colors.sunSoft, idle: colors.line, new: colors.sky, ok: colors.surface };

/**
 * The teacher's cabinet, without an account: a class has a code for the
 * students and a secret key for the teacher. One device can hold several
 * classes, each with its own key. With a key the class opens on any device: a
 * summary of the class (levels, activity, topics to work on), the topics set
 * for it, and a row per student, those who need attention first. Levels and
 * activity only: never an answer.
 */
export default function Teacher() {
  const { ready, t, lang } = useApp();
  const [classes, setClasses] = useState<TeacherClass[] | undefined>(undefined);
  const [active, setActive] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<ClassCreated | null>(null);
  const [cards, setCards] = useState<ReceivedCard[]>([]);
  const [imported, setImported] = useState<{ kind: 'ok'; card: ClassResultCard } | { kind: 'bad' } | null>(null);

  const reload = useCallback(async () => {
    const list = await deviceStore.loadTeacherClasses();
    setClasses(list);
    setCards(await deviceStore.loadReceivedCards());
    return list;
  }, []);
  useEffect(() => {
    void reload().then((list) => setActive(list[0]?.key ?? null));
  }, [reload]);

  // A student's QR code opens this page with the card after «#»: read it, keep it, take it off the address.
  // It is read when the page opens and again if the address changes under an open page.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof location === 'undefined') return;
    const take = () => {
      const m = /^#r=(.+)$/.exec(location.hash);
      if (!m) return;
      history.replaceState(null, '', location.pathname);
      const card = decodeResultCard(m[1]!);
      if (!card) {
        setImported({ kind: 'bad' });
        return;
      }
      void deviceStore.saveReceivedCard({ card, receivedAt: new Date().toISOString() }).then(async () => {
        setImported({ kind: 'ok', card });
        setCards(await deviceStore.loadReceivedCards());
      });
    };
    take();
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
  }, []);

  if (!ready || classes === undefined) return <Loading />;

  const add = async (entry: TeacherClass) => {
    await deviceStore.saveTeacherClass(entry);
    await reload();
    setActive(entry.key.trim());
    setAdding(false);
    setCreated(null);
  };
  const remove = async (key: string) => {
    await deviceStore.removeTeacherClass(key);
    const list = await reload();
    setActive(list[0]?.key ?? null);
  };
  const current = classes.find((c) => c.key === active) ?? classes[0];

  return (
    <Screen header={<Header title={t('v2.teacher.title')} onBack={goBack} />}>
      {imported && (
        <>
          <Notice
            tone={imported.kind === 'ok' ? 'good' : 'warn'}
            text={
              imported.kind === 'bad'
                ? t('v2.teacher.qrBad')
                : classes.some((c) => c.code === imported.card.k)
                  ? t('v2.teacher.qrGot', { name: imported.card.n ?? t('v2.teacher.noName', { n: 1 }) })
                  : t('v2.teacher.qrOther', { code: imported.card.k })
            }
          />
          <Gap size={space.md} />
        </>
      )}
      {created ? (
        <Created made={created} t={t} onContinue={() => add({ key: created.teacherKey, code: created.code, name: created.name })} />
      ) : !current || adding ? (
        <Start
          t={t}
          onCreated={async (made) => {
            // The key exists only in this answer: keep it on the device at once, before anything else can be pressed.
            await deviceStore.saveTeacherClass({ key: made.teacherKey, code: made.code, name: made.name });
            setCreated(made);
          }}
          onKey={(key, o) => add({ key, code: o.code, name: o.name })}
          onCancel={current ? () => setAdding(false) : undefined}
        />
      ) : (
        <>
          {classes.length > 1 && (
            <>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {classes.map((c) => (
                  <Chip key={c.key} label={c.name || c.code} on={c.key === current.key} onPress={() => setActive(c.key)} />
                ))}
              </Row>
              <Gap size={space.lg} />
            </>
          )}
          <Cabinet
            key={current.key}
            teacherKey={current.key}
            code={current.code}
            cards={cards.filter((c) => c.card.k === current.code)}
            onClearCards={() => deviceStore.clearReceivedCards(current.code).then(reload)}
            t={t}
            lang={lang}
            onSeen={(o) => (o.name !== current.name || o.code !== current.code ? deviceStore.saveTeacherClass({ ...current, name: o.name, code: o.code }).then(reload) : undefined)}
            onAdd={() => setAdding(true)}
            onRemove={() => remove(current.key)}
            className={current.name || current.code}
          />
        </>
      )}
      <Gap size={space.lg} />
      <Txt v="caption" color={colors.ink3}>
        {t('v2.teacher.privacy')}
      </Txt>
    </Screen>
  );
}

function Start({ t, onCreated, onKey, onCancel }: { t: T; onCreated: (c: ClassCreated) => unknown; onKey: (key: string, overview: ClassOverview) => void; onCancel: (() => void) | undefined }) {
  const [name, setName] = useState('');
  const [teacherKey, setTeacherKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const create = async () => {
    setBusy(true);
    setProblem(null);
    const out = await createClass(name);
    if (out.status === 'ok') await onCreated(out.value);
    else setProblem(out.status);
    setBusy(false);
  };
  const open = async () => {
    setBusy(true);
    setProblem(null);
    const out = await loadOverview(teacherKey);
    if (out.status === 'ok') onKey(teacherKey.trim(), out.value);
    else setProblem(out.status);
    setBusy(false);
  };

  return (
    <>
      <Txt v="d3" header>
        {t('v2.teacher.createTitle')}
      </Txt>
      <Txt v="small" style={{ marginTop: 4 }}>
        {t('v2.teacher.createLead')}
      </Txt>
      <Gap size={space.md} />
      <Txt v="kicker">{t('v2.teacher.nameLabel')}</Txt>
      <Gap size={space.sm} />
      <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={60} placeholder={t('v2.teacher.namePlaceholder')} placeholderTextColor={colors.ink3} accessibilityLabel={t('v2.teacher.nameLabel')} />
      <Gap size={space.md} />
      <Button title={t('v2.teacher.create')} disabled={busy || !name.trim()} onPress={create} />

      <Gap size={space.xl} />
      <Txt v="d3" header>
        {t('v2.teacher.haveKey')}
      </Txt>
      <Gap size={space.sm} />
      <TextInput
        style={styles.input}
        value={teacherKey}
        onChangeText={setTeacherKey}
        maxLength={200}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={t('v2.teacher.keyLabel')}
        placeholderTextColor={colors.ink3}
        accessibilityLabel={t('v2.teacher.keyLabel')}
      />
      <Gap size={space.md} />
      {problem && (
        <>
          <Notice tone="warn" text={t(ERRORS[problem])} />
          <Gap size={space.md} />
        </>
      )}
      <Button kind="secondary" title={t('v2.teacher.open')} disabled={busy || teacherKey.trim().length < 10} onPress={open} />
      {onCancel && (
        <>
          <Gap size={space.sm} />
          <Button kind="ghost" title={t('v2.teacher.back')} onPress={onCancel} />
        </>
      )}
    </>
  );
}

function Created({ made, t, onContinue }: { made: ClassCreated; t: T; onContinue: () => void }) {
  return (
    <>
      <Notice tone="good" text={t('v2.teacher.created')} />
      <Gap size={space.lg} />
      <Txt v="kicker">{t('v2.teacher.codeForStudents')}</Txt>
      <Gap size={space.sm} />
      <Box tint="sun" style={{ alignItems: 'center' }}>
        <Txt v="d1" style={{ letterSpacing: 6 }}>
          {made.code}
        </Txt>
      </Box>
      <CopyButton text={made.code} t={t} kind="ghost" />
      <Txt v="caption" style={{ marginTop: 6 }}>
        {t('v2.teacher.codeNote')}
      </Txt>
      <Gap size={space.lg} />
      <Txt v="kicker">{t('v2.teacher.keyTitle')}</Txt>
      <Gap size={space.sm} />
      <Box tint="sky">
        <Txt v="label" style={{ fontFamily: fonts.semi, fontSize: 15 }}>
          {made.teacherKey}
        </Txt>
        <CopyButton text={made.teacherKey} t={t} />
      </Box>
      <Txt v="small" style={{ marginTop: 8 }}>
        {t('v2.teacher.keyWarn')}
      </Txt>
      <Gap size={space.lg} />
      <Button title={t('v2.teacher.open')} onPress={onContinue} />
    </>
  );
}

function CopyButton({ text, t, kind = 'secondary', label }: { text: string; t: T; kind?: 'secondary' | 'ghost'; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <View style={{ marginTop: space.sm }}>
      <Button
        small
        kind={kind}
        title={done ? t('v2.teacher.copied') : (label ?? t('v2.teacher.copy'))}
        onPress={async () => {
          const ok = await copyText(text);
          setDone(ok);
        }}
      />
    </View>
  );
}

/** The clipboard on the web; on the phone the share sheet is the way to put text somewhere. */
async function copyText(text: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  try {
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}

function Cabinet({ teacherKey, code, cards, onClearCards, t, lang, onSeen, onAdd, onRemove, className }: { teacherKey: string; code: string; cards: ReceivedCard[]; onClearCards: () => unknown; t: T; lang: Lang; onSeen: (o: ClassOverview) => unknown; onAdd: () => void; onRemove: () => void; className: string }) {
  const [data, setData] = useState<ClassOverview | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const out: ClassOutcome<ClassOverview> = await loadOverview(teacherKey);
    if (out.status === 'ok') {
      setData(out.value);
      setProblem(null);
      void onSeen(out.value);
    } else setProblem(out.status);
    setLoading(false);
    // onSeen changes with the class list; the class itself is what reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherKey]);
  useEffect(() => {
    void load();
  }, [load]);

  const topic = (id: string) => skillTitle(lang, id, SKILLS.find((s) => s.id === id)?.title ?? id);
  const nameOf = (s: ClassStudentRow, i: number) => s.name ?? t('v2.teacher.noName', { n: i + 1 });

  if (!data) {
    return (
      <>
        {loading ? <Txt v="small">{t('v2.teacher.loading')}</Txt> : null}
        {problem && <Notice tone="warn" text={t(ERRORS[problem])} />}
        <Gap size={space.md} />
        <Button kind="secondary" title={t('v2.teacher.refresh')} disabled={loading} onPress={load} />
        <Gap size={space.xl} />
        <Received code={code} cards={cards} t={t} lang={lang} topic={topic} onClear={onClearCards} />
        <Gap size={space.md} />
        <RemoveClass teacherKey={teacherKey} name={className} t={t} onRemove={onRemove} />
      </>
    );
  }

  const { summary, students } = data;
  const date = formatDate(new Date(), lang, { day: true, month: true });
  const report = [
    t('v2.teacher.summaryHead', { name: data.name, date }),
    t('v2.teacher.summaryLine', { n: summary.students, active: summary.active7, need: summary.needAttention }),
    `${t('v2.subject.read')}: ${summary.avgReading ?? '—'} %, ${t('v2.subject.math')}: ${summary.avgMath ?? '—'} %.`,
    ...summary.weakTopics.map((w) => t('v2.teacher.weakRow', { topic: topic(w.skillId), rate: w.avgRate, below: w.below, of: w.of })),
    ...data.assignments.map((a) => `${topic(a.skillId)}: ${t('v2.teacher.taskProgress', { count: a.count, done: a.completed, of: a.of })}`),
    // The number of an unnamed student is their place in the whole list, as on the screen and in print.
    ...students.flatMap((s, i) => (s.attention === 'low' || s.attention === 'idle' ? [`${nameOf(s, i)}: ${t(`v2.teacher.att.${s.attention}`)}`] : [])),
  ].join('\n');

  return (
    <>
      <Txt v="d2" header>
        {data.name}
      </Txt>
      <Txt v="small" style={{ marginTop: 4 }}>
        {t('v2.teacher.code', { code: data.code })}
      </Txt>
      <Gap size={space.md} />
      {problem && (
        <>
          <Notice tone="warn" text={t(ERRORS[problem])} />
          <Gap size={space.md} />
        </>
      )}

      <Row gap={10} style={{ alignItems: 'stretch' }}>
        <Kpi tint="white" value={summary.students} label={t('v2.teacher.kpiStudents')} />
        <Kpi tint="sky" value={summary.active7} label={t('v2.teacher.kpiActive')} />
        <Kpi tint="sun" value={summary.needAttention} label={t('v2.teacher.kpiAttention')} />
      </Row>

      <Gap size={space.xl} />
      <Txt v="d3" header>
        {t('v2.teacher.avg')}
      </Txt>
      <Gap size={space.sm} />
      <Row gap={10} style={{ alignItems: 'stretch' }}>
        <Box tint="sun" style={styles.kpi}>
          <Txt v="caption" color={colors.ink2}>
            {t('v2.subject.read')}
          </Txt>
          <Txt v="num">{summary.avgReading === null ? '—' : `${summary.avgReading} %`}</Txt>
        </Box>
        <Box tint="sky" style={styles.kpi}>
          <Txt v="caption" color={colors.ink2}>
            {t('v2.subject.math')}
          </Txt>
          <Txt v="num">{summary.avgMath === null ? '—' : `${summary.avgMath} %`}</Txt>
        </Box>
      </Row>

      <Gap size={space.xl} />
      <Txt v="d3" header>
        {t('v2.teacher.weakTitle')}
      </Txt>
      <Gap size={space.sm} />
      <Panel style={{ paddingVertical: 14, gap: space.sm }}>
        {summary.weakTopics.length === 0 ? (
          <Txt v="small">{t('v2.teacher.weakNone')}</Txt>
        ) : (
          summary.weakTopics.map((w) => (
            <Txt key={w.skillId} v="small" color={colors.ink}>
              • {t('v2.teacher.weakRow', { topic: topic(w.skillId), rate: w.avgRate, below: w.below, of: w.of })}
            </Txt>
          ))
        )}
      </Panel>

      <Gap size={space.xl} />
      <Assignments teacherKey={teacherKey} overview={data} t={t} lang={lang} topic={topic} onChanged={load} />

      <Gap size={space.xl} />
      <Txt v="d3" header>
        {t('v2.teacher.studentsTitle')}
      </Txt>
      <Gap size={space.sm} />
      {students.length === 0 ? (
        <Panel style={{ paddingVertical: 14 }}>
          <Txt v="small">{t('v2.teacher.noStudents', { code: data.code })}</Txt>
        </Panel>
      ) : (
        <View style={{ gap: space.sm }}>
          {students.map((s, i) => (
            <StudentCard key={s.studentId} s={s} name={nameOf(s, i)} t={t} topic={topic} />
          ))}
        </View>
      )}

      <Gap size={space.xl} />
      <Received code={code} cards={cards} t={t} lang={lang} topic={topic} onClear={onClearCards} />

      <Gap size={space.xl} />
      <Button title={t('v2.teacher.refresh')} disabled={loading} onPress={load} />
      <CopyButton text={report} t={t} kind="secondary" label={t('v2.teacher.share')} />
      {canPrint && (
        <View style={{ marginTop: space.sm }}>
          <Button small kind="secondary" title={t('v2.teacher.print')} onPress={() => printHtml(classReportHtml({ overview: data, t, topic, date, lang }))} />
        </View>
      )}
      <Gap size={space.md} />
      <Button kind="secondary" title={t('v2.teacher.addClass')} onPress={onAdd} />
      <Gap size={space.sm} />
      <RemoveClass teacherKey={teacherKey} name={data.name} t={t} onRemove={onRemove} />
      <Txt v="caption" style={{ marginTop: 4 }}>
        {t('v2.teacher.removeNote')}
      </Txt>
    </>
  );
}

/**
 * Taking a class off this device asks first and shows the key once more: without
 * it written down somewhere, the class cannot be opened again.
 */
function RemoveClass({ teacherKey, name, t, onRemove }: { teacherKey: string; name: string; t: T; onRemove: () => void }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <Button kind="ghost" title={t('v2.teacher.removeClass')} onPress={() => setSure(true)} />;
  return (
    <Box tint="sun" style={{ gap: space.sm }}>
      <Txt v="small" color={colors.ink}>
        {t('v2.teacher.removeAsk', { name })}
      </Txt>
      <Txt v="label" style={{ fontFamily: fonts.semi }}>
        {teacherKey}
      </Txt>
      <CopyButton text={teacherKey} t={t} />
      <Button small title={t('v2.teacher.removeSure')} onPress={onRemove} />
      <Button small kind="ghost" title={t('v2.common.cancel')} onPress={() => setSure(false)} />
    </Box>
  );
}

/**
 * Summaries students showed by QR code, kept apart from what the server knows:
 * a card can be made by anyone, so it carries its date. Works with no network.
 */
function Received({ code, cards, t, lang, topic, onClear }: { code: string; cards: ReceivedCard[]; t: T; lang: Lang; topic: (id: string) => string; onClear: () => unknown }) {
  return (
    <>
      <Txt v="d3" header>
        {t('v2.teacher.qrTitle')}
      </Txt>
      <Txt v="small" style={{ marginTop: 4 }}>
        {t('v2.teacher.qrLead')}
      </Txt>
      <Gap size={space.sm} />
      {cards.length === 0 ? (
        <Panel style={{ paddingVertical: 14 }}>
          <Txt v="small">{t('v2.teacher.qrNone')}</Txt>
        </Panel>
      ) : (
        <View style={{ gap: space.sm }}>
          {cards.map(({ card, receivedAt }, i) => (
            <Panel key={`${code}:${card.n ?? `#${i}`}:${receivedAt}`} style={{ paddingVertical: 12 }}>
              <Txt v="label">{card.n ?? t('v2.teacher.noName', { n: 1 })}</Txt>
              <Txt v="small" color={colors.ink} style={{ marginTop: 2 }}>
                {t('v2.teacher.qrRow', { r: card.r === null ? '—' : `${card.r} %`, m: card.m === null ? '—' : `${card.m} %`, a: card.a })}
              </Txt>
              <Txt v="caption" color={colors.ink2} style={{ marginTop: 2 }}>
                {t('v2.teacher.qrDate', { date: formatDate(dateOfDay(card.t), lang, { day: true, month: true }) })}
                {card.w.length ? ` · ${t('v2.teacher.weakOf', { topics: card.w.map(topic).join(', ') })}` : ''}
              </Txt>
            </Panel>
          ))}
          <Button small kind="ghost" title={t('v2.teacher.qrClear')} onPress={onClear} />
        </View>
      )}
      <Txt v="caption" style={{ marginTop: 6 }}>
        {t('v2.teacher.qrNote')}
      </Txt>
    </>
  );
}

/** Topics set for the class: who has done them, and a form to set a new one. */
function Assignments({ teacherKey, overview, t, lang, topic, onChanged }: { teacherKey: string; overview: ClassOverview; t: T; lang: Lang; topic: (id: string) => string; onChanged: () => unknown }) {
  const [open, setOpen] = useState(false);
  const [skillId, setSkillId] = useState<string | null>(null);
  const [count, setCount] = useState<(typeof ASSIGN_COUNTS)[number]>(5);
  const [dueDays, setDueDays] = useState<(typeof ASSIGN_DUE_DAYS)[number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async () => {
    if (!skillId) return;
    setBusy(true);
    setFailed(false);
    const out = await assignTopic(teacherKey, { skillId, count, dueDays });
    if (out.status === 'ok') {
      setOpen(false);
      setSkillId(null);
      await onChanged();
    } else setFailed(true);
    setBusy(false);
  };
  const take = async (id: string) => {
    setBusy(true);
    setFailed(false);
    const out = await unassignTopic(teacherKey, id);
    if (out.status === 'ok') await onChanged();
    else setFailed(true);
    setBusy(false);
  };

  return (
    <>
      <Txt v="d3" header>
        {t('v2.teacher.tasksTitle')}
      </Txt>
      <Txt v="small" style={{ marginTop: 4 }}>
        {t('v2.teacher.tasksLead')}
      </Txt>
      <Gap size={space.sm} />
      {overview.assignments.length === 0 ? (
        <Panel style={{ paddingVertical: 14 }}>
          <Txt v="small">{t('v2.teacher.taskNone')}</Txt>
        </Panel>
      ) : (
        <View style={{ gap: space.sm }}>
          {overview.assignments.map((a) => (
            <Panel key={a.id} style={{ paddingVertical: 12 }}>
              <Txt v="label">{topic(a.skillId)}</Txt>
              <Txt v="small" color={colors.ink} style={{ marginTop: 2 }}>
                {t('v2.teacher.taskProgress', { count: a.count, done: a.completed, of: a.of })}
              </Txt>
              <Txt v="caption" color={colors.ink2} style={{ marginTop: 2 }}>
                {a.dueAt ? t('v2.teacher.taskDue', { date: formatDate(new Date(a.dueAt), lang, { day: true, month: true }) }) : t('v2.teacher.taskNoDue')}
              </Txt>
              <View style={{ marginTop: space.sm }}>
                <Button small kind="ghost" title={t('v2.teacher.taskRemove')} disabled={busy} onPress={() => take(a.id)} />
              </View>
            </Panel>
          ))}
        </View>
      )}
      <Gap size={space.md} />
      {failed && (
        <>
          <Notice tone="warn" text={t('v2.teacher.taskErr')} />
          <Gap size={space.md} />
        </>
      )}
      {!open ? (
        <Button kind="secondary" title={t('v2.teacher.taskAdd')} onPress={() => setOpen(true)} />
      ) : (
        <Panel style={{ paddingVertical: 14, gap: space.sm }}>
          <Txt v="kicker">{t('v2.teacher.taskPick')}</Txt>
          {(['reading', 'math'] as const).map((module) => (
            <View key={module}>
              <Txt v="caption" color={colors.ink2} style={{ marginBottom: 6 }}>
                {t(module === 'math' ? 'v2.subject.math' : 'v2.subject.read')}
              </Txt>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {SKILLS.filter((s) => s.module === module).map((s) => (
                  <Chip key={s.id} label={topic(s.id)} on={skillId === s.id} onPress={() => setSkillId(s.id)} />
                ))}
              </Row>
            </View>
          ))}
          <Txt v="kicker" style={{ marginTop: space.sm }}>
            {t('v2.teacher.taskCount')}
          </Txt>
          <Row gap={8}>
            {ASSIGN_COUNTS.map((n) => (
              <Chip key={n} label={String(n)} on={count === n} onPress={() => setCount(n)} />
            ))}
          </Row>
          <Txt v="kicker" style={{ marginTop: space.sm }}>
            {t('v2.teacher.taskDueLabel')}
          </Txt>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Chip label={t('v2.teacher.taskNoDue')} on={dueDays === null} onPress={() => setDueDays(null)} />
            <Chip label={t('v2.teacher.taskDue3')} on={dueDays === 3} onPress={() => setDueDays(3)} />
            <Chip label={t('v2.teacher.taskDue7')} on={dueDays === 7} onPress={() => setDueDays(7)} />
          </Row>
          <Gap size={space.sm} />
          <Button title={t('v2.teacher.taskSend')} disabled={busy || !skillId} onPress={send} />
          <Button kind="ghost" title={t('v2.teacher.taskCancel')} onPress={() => setOpen(false)} />
        </Panel>
      )}
    </>
  );
}

function StudentCard({ s, name, t, topic }: { s: ClassStudentRow; name: string; t: T; topic: (id: string) => string }) {
  const last = s.daysSince === null ? t('v2.teacher.noAnswers') : s.daysSince === 0 ? t('v2.teacher.today') : t('v2.teacher.daysAgo', { n: s.daysSince });
  return (
    <View style={[styles.student, { backgroundColor: ATTENTION_TINT[s.attention] }]}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={8}>
        <Txt v="label" style={{ flex: 1 }} numberOfLines={2}>
          {name}
        </Txt>
        <View style={styles.badge}>
          <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.extra }}>
            {t(`v2.teacher.att.${s.attention}`)}
          </Txt>
        </View>
      </Row>
      <Txt v="small" color={colors.ink} style={{ marginTop: 6 }}>
        {t('v2.subject.read')}: {s.reading === null ? '—' : `${s.reading} %`} · {t('v2.subject.math')}: {s.math === null ? '—' : `${s.math} %`}
      </Txt>
      <Txt v="caption" color={colors.ink2} style={{ marginTop: 2 }}>
        {t('v2.teacher.studentMeta', { answers: s.answers7, days: s.activeDays7 })} · {last}
      </Txt>
      {s.weak.length > 0 && (
        <Txt v="caption" color={colors.ink} style={{ marginTop: 4 }}>
          {t('v2.teacher.weakOf', { topics: s.weak.map(topic).join(', ') })}
        </Txt>
      )}
    </View>
  );
}

function Kpi({ tint, value, label }: { tint: 'white' | 'sky' | 'sun'; value: number; label: string }) {
  return (
    <Box tint={tint} style={styles.kpiThin}>
      <Txt v="num">{value}</Txt>
      <Txt v="caption" color={colors.ink2}>
        {label}
      </Txt>
    </Box>
  );
}

const styles = StyleSheet.create({
  input: { height: 54, borderRadius: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.semi, fontSize: 16, color: colors.ink },
  kpi: { flex: 1, padding: 14 },
  // Three in a row: on a 320 px phone a word like «внимание» must fit its card.
  kpiThin: { flex: 1, paddingVertical: 14, paddingHorizontal: 9 },
  student: { borderWidth: 2, borderColor: colors.ink, borderRadius: 16, padding: 14 },
  badge: { borderWidth: 2, borderColor: colors.ink, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: colors.surface },
});
