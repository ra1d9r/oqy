import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../src/data/store';
import { colors, spacing } from '../src/theme';
import { Mascot } from '../src/ui/illustrations';
import { Txt } from '../src/ui/Txt';
import { useT } from '../src/ui/useT';

const SPLASH_MS = 900;

/** Splash (not in Figma): wordmark, kicker, Листик. Then onboarding, sign-in or Home. */
export default function Splash() {
  const { ready, onboarded, signedIn } = useStore();
  const router = useRouter();
  const t = useT();

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => router.replace(!onboarded ? '/onboarding' : !signedIn ? '/auth' : '/home'), SPLASH_MS);
    return () => clearTimeout(timer);
  }, [ready, onboarded, signedIn, router]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.accentSkySoft, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', gap: spacing.lg }}>
        <Mascot width={110} />
        <Txt variant="displayNumber" accessibilityRole="header">
          oqy!
        </Txt>
        <Txt variant="kicker">{t('ui.home.kicker')}</Txt>
      </View>
    </SafeAreaView>
  );
}
