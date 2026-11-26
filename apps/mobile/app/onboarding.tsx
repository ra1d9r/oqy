import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { colors, radius, spacing, stroke, type Tone } from '../src/theme';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { CaseFiles, Mascot, Reading } from '../src/ui/illustrations';
import { Screen } from '../src/ui/Screen';
import { Tappable } from '../src/ui/Tappable';
import { Txt } from '../src/ui/Txt';

type Slide = { kicker: string; title: string; text: string; tone: Tone; art: ReactNode };

const SLIDES: Slide[] = [
  {
    kicker: 'Что такое oqy!',
    title: 'Читай между строк',
    text: 'Короткие тексты, детективы и споры источников. Учимся понимать главное, замечать детали и делать выводы.',
    tone: 'sky',
    art: <Reading big width={150} />,
  },
  {
    kicker: 'Знакомься',
    title: 'Это Листик',
    text: 'Твой ИИ-напарник. Он разбирает ответы, подсказывает и никогда не ругает за ошибки.',
    tone: 'mint',
    art: <Mascot width={130} />,
  },
  {
    kicker: 'Без сети',
    title: 'Скачал — и читай',
    text: 'Книги и задания работают офлайн. Ответы сохранятся на телефоне и отправятся, когда появится интернет.',
    tone: 'sun',
    art: <CaseFiles size={170} />,
  },
];

/** Onboarding (not in Figma): 3 slides, then the language choice. */
export default function Onboarding() {
  const router = useRouter();
  const [i, setI] = useState(0);
  const slide = SLIDES[i]!;
  const last = i === SLIDES.length - 1;
  const next = () => (last ? router.replace('/language') : setI(i + 1));

  return (
    <Screen standalone scroll={false} gap={spacing.lg}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Txt variant="wordmark" style={{ flex: 1 }}>
          oqy!
        </Txt>
        {last ? null : (
          <Tappable label="Пропустить" onPress={() => router.replace('/language')} style={{ justifyContent: 'center', paddingHorizontal: spacing.sm }}>
            <Txt variant="labelM">Пропустить</Txt>
          </Tappable>
        )}
      </View>

      <Card tone={slide.tone} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl }}>
        {slide.art}
        <View style={{ gap: spacing.sm, alignItems: 'center' }} accessibilityLiveRegion="polite">
          <Txt variant="kicker">{slide.kicker}</Txt>
          <Txt variant="displayXL" align="center" accessibilityRole="header">
            {slide.title}
          </Txt>
          <Txt variant="bodyL" align="center">
            {slide.text}
          </Txt>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.sm }} accessible accessibilityLabel={`Слайд ${i + 1} из ${SLIDES.length}`}>
        {SLIDES.map((_, k) => (
          <View
            key={k}
            style={{ width: k === i ? 28 : 12, height: 12, borderRadius: radius.full, borderWidth: stroke, borderColor: colors.borderStrong, backgroundColor: k === i ? colors.brandPrimary : colors.bgSurface }}
          />
        ))}
      </View>

      <Button title={last ? 'Начать' : 'Дальше'} onPress={next} />
    </Screen>
  );
}
