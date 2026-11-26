import { Nunito_500Medium, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';
import { Unbounded_700Bold, Unbounded_800ExtraBold, Unbounded_900Black } from '@expo-google-fonts/unbounded';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider } from '../src/data/store';
import { registerOffline } from '../src/pwa/offlineReady';
import { colors, COLUMN_WIDTH } from '../src/theme';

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

  // A font that fails to load must not lock the app: system fonts are a fallback.
  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSkySoft }}>
        <ActivityIndicator color={colors.textPrimary} accessibilityLabel="Загрузка" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="dark" />
        {/* On a desktop browser the app keeps its phone column. */}
        <View style={{ flex: 1, backgroundColor: colors.accentSkySoft }}>
          <View style={{ flex: 1, width: '100%', maxWidth: COLUMN_WIDTH, alignSelf: 'center', backgroundColor: colors.bgSurface }}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bgSurface } }} />
          </View>
        </View>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
