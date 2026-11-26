import { Stack } from 'expo-router';
import { colors } from '../../../src/theme';

export default function TabStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bgSurface } }} />;
}
