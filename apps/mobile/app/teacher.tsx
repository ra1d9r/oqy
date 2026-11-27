import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Platform, Share, StyleSheet, TextInput, View } from 'react-native';
import type { ClassAttention, ClassCreated, ClassOverview, ClassStudentRow } from '@orleu/core';
import { createClass, loadOverview, type ClassOutcome } from '../src/api/classroom';
import { SKILLS } from '../src/content/bundled';
import { skillTitle, type MessageKey } from '../src/i18n';
import { useApp } from '../src/state/AppState';
import { deviceStore } from '../src/storage/device';
import { formatDate } from '../src/ui/dates';
import { Box, Button, Gap, Header, Loading, Notice, Panel, Row, Screen, Txt, colors, space } from '../src/ui/kit';
import { goBack } from '../src/ui/nav';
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

const ATTENTION_TINT: Record<ClassAttention, string> = { low: colors.sunSoft, idle: colors.line, new: colors.sky, ok: colors.surface };

/**
 * The teacher's cabinet, without an account: a class has a code for the
 * students and a secret key for the teacher. With the key the class opens on
 * any device: a summary of the class (levels, activity, topics to work on) and
 * a row per student who needs attention first. Levels and activity only:
 * never an answer.
 */
export default function Teacher() {
  const { ready, t, lang } = useApp();
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [created, setCreated] = useState<ClassCreated | null>(null);

  useEffect(() => {
    void deviceStore.loadTeacherKey().then(setKey);
  }, []);

  if (!ready || key === undefined) return <Loading />;

  const enter = async (teacherKey: string) => {
    await deviceStore.saveTeacherKey(teacherKey);
    setKey(teacherKey.trim());
  };
  const leave = async () => {
    await deviceStore.clearTeacherKey();
    setCreated(null);
    setKey(null);
  };

  return (
    <Screen header={<Header title={t('v2.teacher.title')} onBack={goBack} />}>
      {created ? (
        <Created made={created} t={t} onContinue={() => enter(created.teacherKey).then(() => setCreated(null))} />
      ) : key ? (
        <Cabinet teacherKey={key} t={t} lang={lang} onSignOut={leave} />
      ) : (
        <Start t={t} onCreated={setCreated} onKey={enter} />
      )}
      <Gap size={space.lg} />
      <Txt v="caption" color={colors.ink3}>
        {t('v2.teacher.privacy')}
      </Txt>
    </Screen>
  );
}

type T = (k: MessageKey, p?: Record<string, string | number>) => string;

function Start({ t, onCreated, onKey }: { t: T; onCreated: (c: ClassCreated) => void; onKey: (key: string) => void }) {
  const [name, setName] = useState('');
  const [teacherKey, setTeacherKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const create = async () => {
    setBusy(true);
    setProblem(null);
    const out = await createClass(name);
    if (out.status === 'ok') onCreated(out.value);
    else setProblem(out.status);
    setBusy(false);
  };
  const open = async () => {
    setBusy(true);
    setProblem(null);
    const out = await loadOverview(teacherKey);
    if (out.status === 'ok') onKey(teacherKey);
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

function Cabinet({ teacherKey, t, lang, onSignOut }: { teacherKey: string; t: T; lang: 'ru' | 'kk'; onSignOut: () => void }) {
  const [data, setData] = useState<ClassOverview | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const out: ClassOutcome<ClassOverview> = await loadOverview(teacherKey);
    if (out.status === 'ok') {
      setData(out.value);
      setProblem(null);
    } else setProblem(out.status);
    setLoading(false);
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
        {problem === 'denied' && (
          <>
            <Gap size={space.sm} />
            <Button kind="ghost" title={t('v2.teacher.signOut')} onPress={onSignOut} />
          </>
        )}
      </>
    );
  }

  const { summary, students } = data;
  const report = [
    t('v2.teacher.summaryHead', { name: data.name, date: formatDate(new Date(), lang, { day: true, month: true }) }),
    t('v2.teacher.summaryLine', { n: summary.students, active: summary.active7, need: summary.needAttention }),
    `${t('v2.subject.read')}: ${summary.avgReading ?? '—'} %, ${t('v2.subject.math')}: ${summary.avgMath ?? '—'} %.`,
    ...summary.weakTopics.map((w) => t('v2.teacher.weakRow', { topic: topic(w.skillId), rate: w.avgRate, below: w.below, of: w.of })),
    ...students.filter((s) => s.attention === 'low' || s.attention === 'idle').map((s, i) => `${nameOf(s, i)}: ${t(`v2.teacher.att.${s.attention}`)}`),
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
      <Button title={t('v2.teacher.refresh')} disabled={loading} onPress={load} />
      <CopyButton text={report} t={t} kind="secondary" label={t('v2.teacher.share')} />
      <Gap size={space.sm} />
      <Button kind="ghost" title={t('v2.teacher.signOut')} onPress={onSignOut} />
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
