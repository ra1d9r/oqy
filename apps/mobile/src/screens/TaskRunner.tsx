import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { taskItems } from '../data/api';
import { localTasks } from '../data/l10n';
import type { TaskItem, TaskKind } from '../data/schema';
import { useStore } from '../data/store';
import { colors, spacing } from '../theme';
import { AnswerOption } from '../ui/AnswerOption';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ProgressBar } from '../ui/ProgressBar';
import { Screen } from '../ui/Screen';
import { StateView } from '../ui/StateView';
import { Tappable } from '../ui/Tappable';
import { TopBar } from '../ui/TopBar';
import { Txt } from '../ui/Txt';
import { useT, type T } from '../ui/useT';

const FONT_STEPS = [1, 1.15, 1.3];

/**
 * One frame for the closed formats (Figma 03 · Чтение): progress, text card,
 * question, answers А/Б/В, «Проверить». find_error and compare reuse it with
 * their own text card.
 */
export function TaskRunner({ kind }: { kind: Exclude<TaskKind, 'zhumbak'> }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ i?: string; s?: string }>();
  const { addAttempt, profile, online } = useStore();
  const t = useT();
  const task = localTasks(t.lang).find((x) => x.kind === kind);
  const items = task ? taskItems(task.id) : [];
  const index = Math.min(Number(params.i ?? 0) || 0, Math.max(items.length - 1, 0));
  const [session] = useState(() => params.s ?? String(Date.now()));
  const item = items[index];
  const [choice, setChoice] = useState<string | null>(null);
  const [fontStep, setFontStep] = useState(0);
  const scale = (FONT_STEPS[fontStep] ?? 1) * profile.font_scale;

  if (!task || !item) {
    return (
      <Screen topBar={<TopBar left="back" title={t('ui.nav.practice')} />}>
        <StateView kind="empty" title={t('ui.practice.emptyTitle')} text={t('ui.task.emptyText')} />
      </Screen>
    );
  }

  const check = () => {
    if (!choice) return;
    addAttempt({
      id: `${session}-${item.id}`,
      user_id: profile.id,
      task_item_id: item.id,
      option_id: choice,
      is_correct: choice === item.correct_option_id,
      created_at: new Date().toISOString(),
      pending_sync: !online,
    });
    router.replace({ pathname: '/practice/review', params: { item: item.id, option: choice, i: String(index), s: session } });
  };

  return (
    <Screen
      gap={spacing.md}
      topBar={
        <TopBar left="back" title={t('ui.task.counter', { task: task.title, pos: item.position, total: item.total })} right={{ kind: 'icon', icon: 'iconStar', label: t('ui.a11y.achievements'), href: '/profile/achievements' }} />
      }
    >
      <View style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row' }}>
          <Txt variant="labelM" style={{ flex: 1 }}>
            {item.progress_label}
          </Txt>
          <Txt variant="labelM">
            {item.position} / {item.total}
          </Txt>
        </View>
        <ProgressBar percent={(item.position / item.total) * 100} label={t('ui.task.progressA11y', { pos: item.position, total: item.total })} />
      </View>

      {item.sources ? (
        <Sources item={item} scale={scale} t={t} />
      ) : (
        <TextCard item={item} scale={scale} onFont={() => setFontStep((s) => (s + 1) % FONT_STEPS.length)} tall={kind === 'reading'} t={t} />
      )}

      <View style={{ gap: spacing.xs }}>
        <Txt variant="displayM" accessibilityRole="header">
          {item.question}
        </Txt>
        <Txt variant="bodyM" color={colors.textSecondary}>
          {item.hint}
        </Txt>
      </View>

      <View accessibilityRole="radiogroup" style={{ gap: spacing.md }}>
        {item.options.map((o) => (
          <AnswerOption key={o.id} letter={o.label} text={o.text} state={choice === o.id ? 'selected' : 'idle'} onPress={() => setChoice(o.id)} />
        ))}
      </View>

      <Button title={t('ui.task.check')} onPress={check} disabled={!choice} label={choice ? t('ui.task.checkA11y') : t('ui.task.checkDisabledA11y')} />
      <Txt variant="caption" color={colors.textSecondary}>
        {t('ui.task.backToText')}
      </Txt>
    </Screen>
  );
}

function TextCard({ item, scale, onFont, tall, t }: { item: TaskItem; scale: number; onFont: () => void; tall: boolean; t: T }) {
  return (
    <Card style={{ gap: spacing.sm, minHeight: tall ? 277 : undefined }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 20 }}>
        <Txt variant="kicker" style={{ flex: 1 }}>
          {item.kicker}
        </Txt>
        <Tappable label={t('ui.task.textSize')} onPress={onFont} style={{ alignItems: 'flex-end', justifyContent: 'center', marginVertical: -12, marginRight: -8, paddingRight: 8 }}>
          <Txt variant="labelL">Аа</Txt>
        </Tappable>
      </View>
      <Txt variant="displayL" accessibilityRole="header">
        {item.text_title}
      </Txt>
      <Txt variant="bodyReading" scale={scale}>
        {item.text_body.join('\n')}
      </Txt>
    </Card>
  );
}

/** compare: two sources side by side in one stack, each with its own label. */
function Sources({ item, scale, t }: { item: TaskItem; scale: number; t: T }) {
  return (
    <View style={{ gap: spacing.md }}>
      <Txt variant="displayL" accessibilityRole="header">
        {item.text_title}
      </Txt>
      {(item.sources ?? []).map((s, i) => (
        <Card key={s.id} tone={i === 0 ? 'sun' : 'sky'} style={{ gap: spacing.xs }}>
          <Txt variant="kicker">{t('ui.task.source', { label: s.label })}</Txt>
          <Txt variant="labelL">{s.title}</Txt>
          <Txt variant="bodyM" scale={scale}>
            {s.body}
          </Txt>
        </Card>
      ))}
    </View>
  );
}
