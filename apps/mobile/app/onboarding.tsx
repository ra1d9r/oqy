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
import { useT } from '../src/ui/useT';
import type { MessageKey } from '../src/i18n';

type Slide = { id: 1 | 2 | 3; tone: Tone; art: ReactNode };

const SLIDES: Slide[] = [
  {
    id: 1,
    tone: 'sky',
    art: <Reading big width={150} />,
  },
  {
    id: 2,
    tone: 'mint',
    art: <Mascot width={130} />,
  },
  {
    id: 3,
    tone: 'sun',
    art: <CaseFiles size={170} />,
  },
];

/** Onboarding (not in Figma): 3 slides, then the language choice. */
export default function Onboarding() {
  const router = useRouter();
  const t = useT();
  const [i, setI] = useState(0);
  const slide = SLIDES[i]!;
  const last = i === SLIDES.length - 1;
  const text = (part: 'kicker' | 'title' | 'text') => t(`ui.onb.s${slide.id}.${part}` as MessageKey);
  const next = () => (last ? router.replace('/language') : setI(i + 1));

  return (
    <Screen standalone scroll={false} gap={spacing.lg}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Txt variant="wordmark" style={{ flex: 1 }}>
          oqy!
        </Txt>
        {last ? null : (
          <Tappable label={t('ui.onb.skip')} onPress={() => router.replace('/language')} style={{ justifyContent: 'center', paddingHorizontal: spacing.sm }}>
            <Txt variant="labelM">{t('ui.onb.skip')}</Txt>
          </Tappable>
        )}
      </View>

      <Card tone={slide.tone} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl }}>
        {slide.art}
        <View style={{ gap: spacing.sm, alignItems: 'center' }} accessibilityLiveRegion="polite">
          <Txt variant="kicker">{text('kicker')}</Txt>
          <Txt variant="displayXL" align="center" accessibilityRole="header">
            {text('title')}
          </Txt>
          <Txt variant="bodyL" align="center">
            {text('text')}
          </Txt>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.sm }} accessible accessibilityLabel={t('ui.onb.dotsA11y', { i: i + 1, n: SLIDES.length })}>
        {SLIDES.map((_, k) => (
          <View
            key={k}
            style={{ width: k === i ? 28 : 12, height: 12, borderRadius: radius.full, borderWidth: stroke, borderColor: colors.borderStrong, backgroundColor: k === i ? colors.brandPrimary : colors.bgSurface }}
          />
        ))}
      </View>

      <Button title={t(last ? 'ui.onb.start' : 'ui.common.next')} onPress={next} />
    </Screen>
  );
}
