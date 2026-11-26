import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { roadmapSteps } from '../../../src/data/mock';
import type { RoadmapStep as Step } from '../../../src/data/schema';
import { useStore } from '../../../src/data/store';
import { colors, radius, spacing } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { FigmaSvg } from '../../../src/ui/FigmaSvg';
import { Fire, Reading } from '../../../src/ui/illustrations';
import { ProgressBar } from '../../../src/ui/ProgressBar';
import { RoadmapStep } from '../../../src/ui/RoadmapStep';
import { ScaledBox } from '../../../src/ui/ScaledBox';
import { Screen } from '../../../src/ui/Screen';
import { Sheet } from '../../../src/ui/Sheet';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

/** Step coins from Figma («Маршрут · 7 шагов»), moved to the 372-wide content box. */
const STEP_POS = [
  { left: 46, top: 0 },
  { left: 70, top: 64 },
  { left: 98, top: 128 },
  { left: 116, top: 193 },
  { left: 98, top: 256 },
  { left: 70, top: 320 },
  { left: 46, top: 384 },
];

const statusTitle = { done: 'пройден', current: 'сейчас', locked: 'закрыт' } as const;

/** Figma 08 · Roadmap «Путь читателя» (48:314). */
export default function Roadmap() {
  const router = useRouter();
  const { downloads, online, profile } = useStore();
  const [picked, setPicked] = useState<Step | null>(null);
  const done = roadmapSteps.filter((s) => s.status === 'done').length;
  const total = roadmapSteps.length;
  const percent = Math.round((done / total) * 100);
  const current = roadmapSteps.find((s) => s.status === 'current');
  const currentIndex = current ? current.position : 0;

  const read = (step: Step) => router.navigate({ pathname: '/library/book/[id]', params: { id: step.book_id, chapter: step.chapter_id } });
  const readable = (step: Step) => step.status !== 'locked' && (online || downloads.includes(step.book_id));

  return (
    <Screen
      background={colors.accentSkySoft}
      gap={0}
      contentStyle={{ paddingHorizontal: 24, paddingTop: 20 }}
      topBar={<TopBar title="Книжная полка" divider right={{ kind: 'avatar' }} />}
      footer={
        <View style={{ backgroundColor: colors.bgSurface, paddingHorizontal: 24, paddingTop: spacing.sm, paddingBottom: 14, gap: 10, borderBottomWidth: 1, borderBottomColor: colors.borderSoft }}>
          <Txt variant="caption" color={colors.textSecondary}>
            Следующий шаг — новая глава
          </Txt>
          <Button title="Продолжить чтение" variant="sun" onPress={() => current && read(current)} label={current ? `Продолжить чтение: шаг ${current.position}` : 'Продолжить чтение'} />
        </View>
      }
    >
      <View
        style={{ minHeight: 76, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, backgroundColor: colors.bgSurface, justifyContent: 'center', paddingLeft: 75, paddingRight: spacing.lg }}
        accessible
        accessibilityLabel={`Глава за главой. Читай понемногу каждый день. Дней подряд: ${profile.streak_days}`}
      >
        <Fire width={87} number={profile.streak_days} style={{ position: 'absolute', left: -6, top: -4 }} />
        <Txt variant="labelL">Глава за главой</Txt>
        <Txt variant="caption" color={colors.textSecondary} style={{ marginTop: 5 }}>
          Читай понемногу каждый день
        </Txt>
      </View>

      <Txt variant="kicker" color={colors.textSecondary} style={{ marginTop: 19 }}>
        Твоя книжная история
      </Txt>
      <Txt variant="displayL" accessibilityRole="header">
        Путь читателя
      </Txt>
      <View style={{ flexDirection: 'row', marginTop: spacing.sm, marginBottom: 2 }}>
        <Txt variant="bodyM" color={colors.textSecondary} style={{ flex: 1 }}>
          {done} из {total} шагов пройдено
        </Txt>
        <Txt variant="labelM">{percent}%</Txt>
      </View>
      <ProgressBar percent={percent} fill={colors.textPrimary} track={colors.bgSurface} label={`Пройдено ${done} из ${total} шагов`} />

      <View style={{ marginTop: 28, marginBottom: spacing.xl }}>
        <ScaledBox baseWidth={372} baseHeight={440}>
          <FigmaSvg name="rmRoute" style={{ position: 'absolute', left: 73.3, top: 21.5 }} />
          <Reading big width={90.87} style={{ position: 'absolute', left: 235, top: 30.7, transform: [{ rotate: '18.15deg' }] }} />
          <FigmaSvg name="rmSpiral" style={{ position: 'absolute', left: 243.4, top: 177.7, transform: [{ rotate: '-6deg' }] }} />
          <FigmaSvg name="rmFlyingPage" style={{ position: 'absolute', left: 203.4, top: 346, transform: [{ rotate: '-25.37deg' }] }} />
          <FigmaSvg name="detectivePencil" style={{ position: 'absolute', left: 216.2, top: 353.2, transform: [{ rotate: '-81.38deg' }] }} />
          {roadmapSteps.map((step, i) => (
            <View key={step.id} style={{ position: 'absolute', ...STEP_POS[i] }}>
              <RoadmapStep position={step.position} title={step.title} status={step.status} onPress={() => setPicked(step)} />
            </View>
          ))}
        </ScaledBox>
      </View>

      <Sheet visible={!!picked} onClose={() => setPicked(null)} closeTitle="Закрыть">
        {picked ? (
          <>
            {/* «Сейчас Шаг» callout (Figma 48:432). */}
            <Txt variant="kicker">
              {picked.status === 'current' ? `Сейчас · шаг ${picked.position}` : `Шаг ${picked.position} · ${statusTitle[picked.status]}`}
            </Txt>
            <Txt variant="displayL">{picked.title}</Txt>
            <Txt variant="bodyM" color={colors.textSecondary}>
              {picked.status === 'locked'
                ? `Откроется после шага ${currentIndex}.`
                : readable(picked)
                  ? picked.status === 'done'
                    ? 'Уже прочитано. Можно перечитать.'
                    : 'Новая глава ждёт тебя.'
                  : 'Эта книга не скачана, а сети сейчас нет.'}
            </Txt>
            {readable(picked) ? (
              <Button
                title={picked.status === 'done' ? 'Перечитать' : 'Читать'}
                variant="sun"
                onPress={() => {
                  setPicked(null);
                  read(picked);
                }}
              />
            ) : null}
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
