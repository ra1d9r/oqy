import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { zhumbakCase as kase } from '../../../src/data/mock';
import type { Clue } from '../../../src/data/schema';
import { useStore } from '../../../src/data/store';
import { colors, fonts, radius, spacing, stroke } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Card } from '../../../src/ui/Card';
import { FigmaSvg } from '../../../src/ui/FigmaSvg';
import { Mascot } from '../../../src/ui/illustrations';
import { ScaledBox } from '../../../src/ui/ScaledBox';
import { Screen } from '../../../src/ui/Screen';
import { Sheet } from '../../../src/ui/Sheet';
import { Tappable } from '../../../src/ui/Tappable';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

/**
 * Card boxes in Figma coordinates (04 · Жұмбақ, group 50:715), moved so the
 * composition starts at the left content edge. Width 372, height 150.
 */
const CARD_LAYOUT = [
  { left: 13, top: 2, w: 96.23, h: 123.52, rotate: '-12.14deg', bg: colors.brandPrimarySoft },
  { left: 131.4, top: 2, w: 99.45, h: 129.52, rotate: '-1.23deg', bg: colors.bgSunken },
  { left: 242.8, top: 13.3, w: 96.23, h: 123.52, rotate: '7.27deg', bg: colors.bgCanvas },
];

/** The tape text leans ~6° off its strip in Figma (absolute angles 5.8–13.1° vs the strips). */
const TAPE_TEXT_TILT = '6deg';

/** Tape strips over each locked card, relative to the card box (Figma 53:518 … 53:531). */
const TAPES = [
  [
    { svg: 'tape1', left: -4, top: 56, rotate: '0deg' },
    { svg: 'tape2', left: -8, top: 52, rotate: '-36.42deg' },
  ],
  [
    { svg: 'tape3', left: -2, top: 52, rotate: '7.3deg' },
    { svg: 'tape4', left: -6, top: 52, rotate: '-29.11deg' },
  ],
] as const;

/** Figma 04 · Жұмбақ (24:18424): clue cards, case file, «Кто виноват?», suspects. */
export default function Zhumbak() {
  const router = useRouter();
  const { solveCase } = useStore();
  const lockedTotal = kase.clues.filter((c) => c.locked).length;
  const [opened, setOpened] = useState<string[]>([]);
  const [shown, setShown] = useState<Clue | null>(null);
  const [suspect, setSuspect] = useState<string | null>(null);
  const [showFile, setShowFile] = useState(false);

  const isOpen = (c: Clue) => !c.locked || opened.includes(c.id);
  const openClue = (c: Clue) => {
    if (!opened.includes(c.id)) setOpened((o) => [...o, c.id]);
    setShown(c);
  };
  const openNext = () => {
    const next = kase.clues.find((c) => c.locked && !opened.includes(c.id));
    if (next) openClue(next);
  };
  const chosen = kase.suspects.find((s) => s.id === suspect);
  const fileIndex = chosen ? kase.suspects.indexOf(chosen) + 1 : 1;

  const submit = () => {
    if (!chosen) return;
    const right = chosen.id === kase.culprit_id;
    if (right) solveCase(kase.id);
    router.replace({ pathname: '/practice/result', params: { case: kase.id, correct: right ? '1' : '0' } });
  };

  return (
    <Screen
      gap={spacing.lg}
      topBar={<TopBar left="back" title={`Дело № ${kase.number}`} right={{ kind: 'icon', icon: 'iconPractice', label: 'Материалы дела', onPress: () => setShowFile(true) }} />}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ gap: spacing.xs, flex: 1 }}>
          <Txt variant="displayXL" accessibilityRole="header">
            {kase.title}
          </Txt>
          <Txt variant="labelL">{kase.question}</Txt>
        </View>
        <Mascot mood="thinking" width={62} />
      </View>

      <ScaledBox baseWidth={352} baseHeight={138}>
        {kase.clues.map((clue, i) => {
          const box = CARD_LAYOUT[i]!;
          const open = isOpen(clue);
          return (
            <Tappable
              key={clue.id}
              label={open ? `Улика ${clue.n}: ${clue.title}` : `Улика ${clue.n}, закрыта. Открыть`}
              onPress={() => openClue(clue)}
              style={{ position: 'absolute', left: box.left, top: box.top, width: box.w, height: box.h, transform: [{ rotate: box.rotate }] }}
            >
              <View
                style={{
                  flex: 1,
                  backgroundColor: box.bg,
                  borderWidth: stroke,
                  borderColor: colors.borderStrong,
                  borderRadius: radius.sm,
                  boxShadow: `0px 2px 0px 0px ${colors.borderStrong}`,
                  overflow: 'hidden',
                }}
              >
                <Txt style={{ fontFamily: fonts.unboundedBold, fontSize: 32, lineHeight: 36, position: 'absolute', left: 16, top: 6 }} color={colors.black}>
                  {clue.n}
                </Txt>
                {open && i === 2 ? (
                  <>
                    <FigmaSvg name="scribbleB" style={{ position: 'absolute', left: 50, top: 12, transform: [{ rotate: '-14.54deg' }] }} />
                    <FigmaSvg name="scribbleA" style={{ position: 'absolute', left: 8, top: 62, transform: [{ rotate: '-14.54deg' }] }} />
                  </>
                ) : null}
                {open && i < 2 ? (
                  <Txt variant="caption" style={{ position: 'absolute', left: 12, right: 10, top: 48 }}>
                    {clue.text}
                  </Txt>
                ) : null}
                <FigmaSvg name="clueRefresh" style={{ position: 'absolute', right: 10, bottom: 8 }} />
              </View>
              {!open
                ? TAPES[i]?.map((t) => (
                    <View key={t.svg} style={{ position: 'absolute', left: t.left, top: t.top, transform: [{ rotate: t.rotate }] }} pointerEvents="none">
                      <FigmaSvg name={t.svg} width={104} />
                      <Txt
                        style={{ position: 'absolute', left: 8, top: 4, fontFamily: fonts.nunitoExtraBold, fontSize: 6, lineHeight: 12, transform: [{ rotate: TAPE_TEXT_TILT }] }}
                        color={colors.black}
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      >
                        CRIME SCENE - DO NOT CROSS
                      </Txt>
                    </View>
                  ))
                : null}
            </Tappable>
          );
        })}
      </ScaledBox>

      <Tappable
        label={`Открыть улику, открыто ${opened.length} из ${lockedTotal}`}
        onPress={openNext}
        disabled={opened.length >= lockedTotal}
        style={{
          alignSelf: 'flex-start',
          paddingHorizontal: 11,
          justifyContent: 'center',
          borderWidth: stroke,
          borderColor: colors.borderStrong,
          borderRadius: radius.md,
          backgroundColor: colors.bgSurface,
        }}
      >
        <Txt variant="caption">
          Открыть улику {opened.length}/{lockedTotal}
        </Txt>
      </Tappable>

      <View style={{ flexDirection: 'row', gap: spacing.lg, height: 216 }}>
        <CaseFile index={fileIndex} name={chosen?.name} sex={chosen?.sex} citizenship={chosen?.citizenship} testimony={chosen?.testimony} />
        <View
          accessible
          accessibilityLabel={chosen ? `Твоя версия: ${chosen.name}` : 'Кто виноват? Выбери подозреваемого ниже'}
          style={{ flex: 1, backgroundColor: colors.accentSun, borderWidth: 1, borderColor: colors.black, borderRadius: 20, alignItems: 'center', justifyContent: 'center', padding: spacing.md }}
        >
          <Txt style={{ fontFamily: fonts.nunitoBold, fontSize: 20, lineHeight: 30 }} color={colors.black} align="center">
            {chosen ? `Думаю, это\n${chosen.name}` : 'Кто виноват?'}
          </Txt>
        </View>
      </View>

      <Card corner="md" raised={false} padding={spacing.md} style={{ gap: spacing.sm }}>
        <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
          {kase.suspects.map((s, i) => {
            const on = s.id === suspect;
            return (
              <Tappable
                key={s.id}
                role="radio"
                label={`${i + 1}. ${s.name}`}
                accessibilityState={{ checked: on }}
                onPress={() => setSuspect(s.id)}
                style={{
                  minHeight: 34,
                  borderRadius: 40,
                  backgroundColor: on ? colors.accentSkySoft : colors.pill,
                  borderWidth: on ? stroke : 0,
                  borderColor: colors.borderStrong,
                  justifyContent: 'center',
                  paddingLeft: 30,
                }}
              >
                <Txt style={{ fontFamily: fonts.nunitoBold, fontSize: 24, lineHeight: 30 }}>
                  {i + 1}. {s.name}
                </Txt>
              </Tappable>
            );
          })}
        </View>
      </Card>

      <Button title="Отправить вывод" onPress={submit} disabled={!chosen} label={chosen ? `Отправить вывод: ${chosen.name}` : 'Отправить вывод. Сначала выбери подозреваемого'} />

      <Sheet visible={!!shown} onClose={() => setShown(null)}>
        {shown ? (
          <>
            <Txt variant="kicker">Улика {String(shown.n).padStart(2, '0')}</Txt>
            <Txt variant="displayL">{shown.title}</Txt>
            <Txt variant="bodyL">{shown.text}</Txt>
          </>
        ) : null}
      </Sheet>

      <Sheet visible={showFile} onClose={() => setShowFile(false)}>
        <Txt variant="kicker">Материалы дела № {kase.number}</Txt>
        {kase.clues.map((c) => (
          <Txt key={c.id} variant="bodyL">
            {String(c.n).padStart(2, '0')}  {isOpen(c) ? `${c.title}: ${c.text}` : 'Улика ещё закрыта'}
          </Txt>
        ))}
        <Txt variant="labelL" style={{ marginTop: spacing.sm }}>
          Показания
        </Txt>
        {kase.suspects.map((s) => (
          <Txt key={s.id} variant="bodyM">
            {s.name}: {s.testimony}
          </Txt>
        ))}
      </Sheet>
    </Screen>
  );
}

/** «Личное дело №N» (Figma 58:598): paper sheet with a photo slot and form lines. */
function CaseFile({ index, name, sex, citizenship, testimony }: { index: number; name?: string; sex?: string; citizenship?: string; testimony?: string }) {
  const row = (label: string, value: string | undefined, line: 'dossierLineName' | 'dossierLineSex' | 'dossierLineCitizenship') => (
    <View style={{ height: 15, flexDirection: 'row', alignItems: 'flex-end' }}>
      <Txt style={{ fontFamily: fonts.nunitoSemiBold, fontSize: 10, lineHeight: 14 }} color={colors.black}>
        {label}{' '}
      </Txt>
      <View style={{ flex: 1 }}>
        <Txt style={{ fontFamily: fonts.nunitoBold, fontSize: 10, lineHeight: 12 }} color={colors.black} numberOfLines={1}>
          {value ?? ' '}
        </Txt>
        <FigmaSvg name={line} width={line === 'dossierLineCitizenship' ? 34 : 70} />
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1.07 }} accessible accessibilityLabel={name ? `Личное дело: ${name}. ${testimony ?? ''}` : `Личное дело №${index}, подозреваемый не выбран`}>
      <View style={{ position: 'absolute', left: 5, top: 4, right: -4, bottom: 0, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.black, borderRadius: 3 }} />
      <View style={{ flex: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.black, borderRadius: 3, padding: 11, gap: 6 }}>
        <Txt style={{ fontFamily: fonts.nunitoSemiBold, fontSize: 15, lineHeight: 22 }} color={colors.black} align="center">
          Личное дело №{index}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 7 }}>
          <View style={{ width: 45, height: 52, backgroundColor: colors.bgSunken, borderWidth: 1.5, borderColor: colors.black, borderRadius: 2 }} />
          <View style={{ flex: 1, gap: 1 }}>
            {row('Имя:', name, 'dossierLineName')}
            {row('Пол:', sex, 'dossierLineSex')}
            {row('Гражданство:', citizenship, 'dossierLineCitizenship')}
          </View>
        </View>
        {testimony ? (
          <Txt style={{ fontFamily: fonts.nunitoSemiBold, fontSize: 12, lineHeight: 16, marginTop: spacing.xs }} color={colors.black}>
            {testimony}
          </Txt>
        ) : (
          <FigmaSvg name="dossierLines" width={140} style={{ marginTop: spacing.sm }} />
        )}
      </View>
    </View>
  );
}
