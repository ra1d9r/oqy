import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useStore } from '../../../src/data/store';
import { colors, fonts, spacing } from '../../../src/theme';
import { Card } from '../../../src/ui/Card';
import { CaseFiles, Fire, Mascot } from '../../../src/ui/illustrations';
import { OfflineBanner } from '../../../src/ui/OfflineBanner';
import { Screen } from '../../../src/ui/Screen';
import { TopBar } from '../../../src/ui/TopBar';
import { Txt } from '../../../src/ui/Txt';

/** Figma 01 · Главная (24:18313). */
export default function Home() {
  const router = useRouter();
  const { profile } = useStore();

  return (
    <Screen topBar={<TopBar title="Читай между строк" right={{ kind: 'avatar' }} />}>
      <Txt
        accessibilityRole="header"
        color={colors.greeting}
        style={{ fontFamily: fonts.nunitoMedium, fontSize: 40, lineHeight: 48, marginTop: spacing.md, marginBottom: spacing.xl }}
      >
        Привет, {profile.display_name}!
      </Txt>

      <View style={{ flexDirection: 'row', gap: spacing.lg }}>
        <Card
          tone="peach"
          style={{ flex: 1, aspectRatio: 1, gap: spacing.sm }}
          onPress={() => router.navigate('/profile/achievements')}
          label={`Дней подряд: ${profile.streak_days}. Серия и достижения`}
        >
          <Txt variant="kicker">Дней подряд</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 }}>
            <Fire width={64} />
            <Txt variant="displayNumber">{profile.streak_days}</Txt>
          </View>
        </Card>
        <Card
          tone="mint"
          style={{ flex: 1, aspectRatio: 1 }}
          onPress={() => router.navigate('/library/roadmap')}
          label={`Твой прогресс: ${profile.comprehension_percent}% понимания, ${profile.texts_read} текстов прочитано. Открыть путь читателя`}
        >
          {/* Figma page «Design System», 46:576: the Page 1 frame only has a note here. */}
          <Txt style={{ fontFamily: fonts.nunitoExtraBold, fontSize: 15, lineHeight: 23 }} color={colors.black}>
            {`Твой прогресс\n${profile.comprehension_percent}% понимания\n${profile.texts_read} текстов прочитано`}
          </Txt>
        </Card>
      </View>

      <Card onPress={() => router.navigate('/home/chat')} label="Совет Листика: Ты ловишь суть! Теперь подкрепим вывод деталями из текста. Мой разбор">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Mascot width={74} />
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Txt variant="displayM">Ты ловишь суть!</Txt>
            <Txt variant="bodyM">Теперь подкрепим вывод деталями из текста.</Txt>
            <Txt variant="labelM">Мой разбор  →</Txt>
          </View>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing.lg }}>
        <Card tone="sky" style={{ flex: 1, height: 166, justifyContent: 'space-between' }} onPress={() => router.navigate('/home/skills')} label="Мои навыки. Смотреть рост">
          <Txt variant="labelL">Мои навыки</Txt>
          <Txt variant="labelM">Смотреть рост  →</Txt>
        </Card>
        <Card tone="sky" style={{ flex: 1, height: 166 }} onPress={() => router.navigate('/practice/zhumbak')} label="Жұмбақ. Легкая игра о грамматике, 5 минут">
          <CaseFiles size={150} style={{ position: 'absolute', left: 8, top: -2 }} />
          <Txt variant="displayM">Жұмбақ</Txt>
          <Txt variant="caption" style={{ marginTop: 'auto' }}>
            Легкая игра о грамматике · 5 мин
          </Txt>
        </Card>
      </View>

      <OfflineBanner />
    </Screen>
  );
}
