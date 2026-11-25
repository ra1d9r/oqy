import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useApp } from '../src/state/AppState';
import { colors } from '../src/ui/kit';

/** Entry: decides where a student lands based on what is saved on the device. */
export default function Index() {
  const { ready, user } = useApp();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }
  if (!user) return <Redirect href="/onboarding" />;
  if (user.diagnostic === 'pending') return <Redirect href="/diagnostic" />;
  return <Redirect href="/today" />;
}
