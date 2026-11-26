import { Redirect, usePathname } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../src/data/store';
import { colors, spacing } from '../../src/theme';
import { NavItem, navStyles, TABS } from '../../src/ui/BottomNav';

/** Bottom navigation around four stacks: Главная, Практика, Библиотека, Профиль. */
export default function TabsLayout() {
  const { ready, onboarded } = useStore();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  if (ready && !onboarded) return <Redirect href="/onboarding" />;
  const warm = pathname.startsWith('/library');

  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      {/* asChild merges styles as plain objects: a style array here crashes the web build. */}
      <TabList asChild>
        <View
          accessibilityRole="tablist"
          style={StyleSheet.flatten([
            navStyles.bar,
            { backgroundColor: warm ? colors.bgSurfaceWarm : colors.bgSurface, paddingBottom: Math.max(insets.bottom, spacing.md) },
          ])}
        >
          {TABS.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild resetOnFocus>
              <NavItem icon={tab.icon} label={tab.label} />
            </TabTrigger>
          ))}
        </View>
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  slot: { flex: 1 },
});
