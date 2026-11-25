import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerOffline } from '../src/pwa/offlineReady';
import { AppStateProvider } from '../src/state/AppState';
import { deviceStore } from '../src/storage/device';
import { colors } from '../src/ui/theme';
import { Toast } from '../src/ui/Toast';

/**
 * expo-router: file-based routes that work the same on Android and in the
 * web export (each screen also gets a URL for the jury link).
 */
export default function RootLayout() {
  useEffect(() => {
    void registerOffline();
  }, []);

  return (
    <SafeAreaProvider>
      <AppStateProvider store={deviceStore}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.bg } }} />
        <Toast />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
