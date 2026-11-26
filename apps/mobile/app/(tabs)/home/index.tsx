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
import { useT } from '../../../src/ui/useT';

/** Figma 01 · Главная (24:18313). */
export default function Home() {
  const router = useRouter();
  const { profile } = useStore();
  const t = useT();
  const understanding = t('ui.home.understanding', { p: profile.comprehension_percent });
  const texts = t.plural('ui.home.texts', profile.texts_read);

  return (
    <Screen topBar={<TopBar title={t('ui.home.kicker')} right={{ kind: 'avatar' }} />}>
      <Txt
        accessibilityRole="header"
        color={colors.greeting}
        style={{ fontFamily: fonts.nunitoMedium, fontSize: 40, lineHeight: 48, marginTop: spacing.md, marginBottom: spacing.xl }}
      >
        {t('ui.home.greeting', { name: profile.display_name })}
      </Txt>

      <View style={{ flexDirection: 'row', gap: spacing.lg }}>
        <Card
          tone="peach"
          style={{ flex: 1, aspectRatio: 1, gap: spacing.sm }}
          onPress={() => router.navigate('/profile/achievements')}
          label={t('ui.home.streakA11y', { n: profile.streak_days })}
        >
          <Txt variant="kicker">{t('ui.home.streak')}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 }}>
            <Fire width={64} />
            <Txt variant="displayNumber">{profile.streak_days}</Txt>
          </View>
        </Card>
        <Card
          tone="mint"
          style={{ flex: 1, aspectRatio: 1 }}
          onPress={() => router.navigate('/library/roadmap')}
          label={`${t('ui.home.progressTitle')}: ${understanding}, ${texts}. ${t('ui.home.progressA11y')}`}
        >
          {/* Figma page «Design System», 46:576: the Page 1 frame only has a note here. */}
          <Txt style={{ fontFamily: fonts.nunitoExtraBold, fontSize: 15, lineHeight: 23 }} color={colors.black}>
            {`${t('ui.home.progressTitle')}\n${understanding}\n${texts}`}
          </Txt>
        </Card>
      </View>

      <Card onPress={() => router.navigate('/home/chat')} label={`${t('ui.home.tipTitle')} ${t('ui.home.tipText')} ${t('ui.home.myReview')}`}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Mascot width={74} />
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Txt variant="displayM">{t('ui.home.tipTitle')}</Txt>
            <Txt variant="bodyM">{t('ui.home.tipText')}</Txt>
            <Txt variant="labelM">{t('ui.home.myReview')}</Txt>
          </View>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing.lg }}>
        <Card tone="sky" style={{ flex: 1, height: 166, justifyContent: 'space-between' }} onPress={() => router.navigate('/home/skills')} label={`${t('ui.home.skills')}. ${t('ui.home.seeGrowth')}`}>
          <Txt variant="labelL">{t('ui.home.skills')}</Txt>
          <Txt variant="labelM">{t('ui.home.seeGrowth')}</Txt>
        </Card>
        <Card tone="sky" style={{ flex: 1, height: 166 }} onPress={() => router.navigate('/practice/zhumbak')} label={`Жұмбақ. ${t('ui.home.zhumbakMeta')}`}>
          <CaseFiles size={150} style={{ position: 'absolute', left: 8, top: -2 }} />
          <Txt variant="displayM">Жұмбақ</Txt>
          <Txt variant="caption" style={{ marginTop: 'auto' }}>
            {t('ui.home.zhumbakMeta')}
          </Txt>
        </Card>
      </View>

      <OfflineBanner />
    </Screen>
  );
}
