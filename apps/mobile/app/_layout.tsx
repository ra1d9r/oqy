import { Nunito_500Medium, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';
import { Unbounded_700Bold, Unbounded_800ExtraBold, Unbounded_900Black } from '@expo-google-fonts/unbounded';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerOffline } from '../src/pwa/offlineReady';
import { AppStateProvider, useApp } from '../src/state/AppState';
import { useReducedMotion } from '../src/ui/motion';
import { KazakhScript } from '../src/ui/script';
import { deviceCourseFiles, deviceStore } from '../src/storage/device';
import { Loading } from '../src/ui/kit';
import { COLUMN_WIDTH, colors } from '../src/ui/theme';
import { Toast } from '../src/ui/Toast';

/**
 * expo-router: file-based routes that work the same on Android and in the
 * web export. All screens read the device store through AppState; nothing
 * here is mock data.
 */
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Unbounded_700Bold,
    Unbounded_800ExtraBold,
    Unbounded_900Black,
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_900Black,
  });

  useEffect(() => {
    void registerOffline();
  }, []);
  // On a phone screens come in with a short slide (a plain fade with reduced motion); the web keeps instant pages.
  const reduce = useReducedMotion();
  const animation = Platform.OS === 'web' ? 'none' : reduce ? 'fade' : 'fade_from_bottom';

  // A font that fails to load must not lock the app: system fonts are a fallback.
  if (!fontsLoaded && !fontError) return <Loading />;

  return (
    <SafeAreaProvider>
      <AppStateProvider store={deviceStore} courseFiles={deviceCourseFiles}>
        <ScriptOfLanguage>
          <StatusBar style="dark" />
          {/* On a desktop browser the app keeps its phone column. */}
          <View style={{ flex: 1, backgroundColor: '#efeae0' }}>
            <View style={{ flex: 1, width: '100%', maxWidth: COLUMN_WIDTH, alignSelf: 'center', backgroundColor: colors.bg }}>
              <Stack screenOptions={{ headerShown: false, animation, animationDuration: reduce ? 120 : 200, contentStyle: { backgroundColor: colors.bg } }} />
              <Toast />
            </View>
          </View>
        </ScriptOfLanguage>
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

/** Kazakh text needs a display font that has its letters: see src/ui/script.ts. */
function ScriptOfLanguage({ children }: { children: ReactNode }) {
  const { lang } = useApp();
  return <KazakhScript.Provider value={lang === 'kk'}>{children}</KazakhScript.Provider>;
}
