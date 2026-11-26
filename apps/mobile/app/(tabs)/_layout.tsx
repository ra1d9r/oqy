import { Redirect } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../src/state/AppState';
import { Icon } from '../../src/ui/Icon';
import type { IconName } from '../../src/ui/icons';
import { Loading, Txt } from '../../src/ui/kit';
import { colors, space } from '../../src/ui/theme';

const TABS = [
  { name: 'index', href: '/', icon: 'home', label: 'v2.tab.home' },
  { name: 'practice', href: '/practice', icon: 'practice', label: 'v2.tab.practice' },
  { name: 'paths', href: '/paths', icon: 'route', label: 'v2.tab.paths' },
  { name: 'profile', href: '/profile', icon: 'user', label: 'v2.tab.profile' },
] as const;

/**
 * Bottom tabs. Also the entry: a student without registration goes to the
 * welcome screen; the level check is offered only until the first answer.
 */
export default function TabsLayout() {
  const { ready, user, log, t } = useApp();
  const insets = useSafeAreaInsets();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  if (user.diagnostic === 'pending' && log.length === 0) return <Redirect href="/diagnostic" />;

  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      {/* asChild merges styles as plain objects: a style array here crashes the web build. */}
      <TabList asChild>
        <View style={StyleSheet.flatten([styles.bar, { paddingBottom: Math.max(insets.bottom, space.md) }])} accessibilityRole="tablist">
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
    <Pressable {...props} accessibilityRole="tab" aria-selected={!!isFocused} style={styles.item}>
      <View style={[styles.plate, isFocused && styles.plateOn]}>
        <Icon name={icon} size={20} color={isFocused ? colors.surface : colors.ink2} />
      </View>
      <Txt v="caption" color={isFocused ? colors.ink : colors.ink2} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5 }} numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  slot: { flex: 1 },
  bar: {
    flexDirection: 'row',
    paddingTop: 6,
    paddingHorizontal: space.sm,
    borderTopWidth: 1.5,
    borderTopColor: colors.ink,
    backgroundColor: colors.surface,
  },
  item: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3 },
  plate: { width: 46, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  plateOn: { backgroundColor: colors.ink },
});
