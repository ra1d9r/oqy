import { Redirect } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../src/state/AppState';
import { Icon } from '../../src/ui/Icon';
import type { IconName } from '../../src/ui/icons';
import { Loading } from '../../src/ui/kit';
import { COLUMN_WIDTH, colors, space } from '../../src/ui/theme';

const TABS = [
  { name: 'index', href: '/', icon: 'panel', label: 'tabs.panel' },
  { name: 'learning', href: '/learning', icon: 'book', label: 'tabs.learning' },
  { name: 'zhumbak', href: '/zhumbak', icon: 'search', label: 'tabs.zhumbak' },
  { name: 'progress', href: '/progress', icon: 'chart', label: 'tabs.progress' },
] as const;

/**
 * Bottom tabs. Also the entry: a student without registration goes to it.
 * The diagnostic is offered only until the first answer, so leaving it
 * midway lands on the tabs, where its tasks go on as a normal lesson.
 */
export default function TabsLayout() {
  const { ready, user, log, t } = useApp();
  const insets = useSafeAreaInsets();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/onboarding" />;
  if (user.diagnostic === 'pending' && log.length === 0) return <Redirect href="/diagnostic" />;

  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      {/* asChild merges styles as plain objects: a style array here crashes the web build. */}
      <TabList asChild>
        <View style={StyleSheet.flatten([styles.bar, { paddingBottom: Math.max(insets.bottom, space.sm) }])} accessibilityRole="tablist">
          {TABS.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
              <TabButton icon={tab.icon} label={t(tab.label)} />
            </TabTrigger>
          ))}
        </View>
      </TabList>
    </Tabs>
  );
}

/** Gets its press handlers from TabTrigger. */
function TabButton({ icon, label, isFocused, href: _href, ref: _ref, ...props }: TabTriggerSlotProps & { icon: IconName; label: string }) {
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      aria-selected={!!isFocused}
      style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}
    >
      <View style={[styles.plate, isFocused && styles.plateActive]}>
        <Icon name={icon} color={isFocused ? colors.onPrimary : colors.muted} />
      </View>
      <Text style={[styles.label, isFocused && styles.labelActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  slot: { flex: 1 },
  bar: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingTop: space.sm,
    paddingHorizontal: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  item: { flex: 1, maxWidth: COLUMN_WIDTH / TABS.length, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
  plate: { minWidth: 56, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  plateActive: { backgroundColor: colors.navy },
  label: { fontSize: 13, lineHeight: 17, fontWeight: '500', color: colors.muted },
  labelActive: { fontWeight: '700', color: colors.navy },
});
