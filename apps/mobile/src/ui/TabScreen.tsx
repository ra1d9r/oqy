import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../state/AppState';
import { Icon } from './Icon';
import { Avatar } from './kit';
import { COLUMN_WIDTH, colors, space } from './theme';

/** A tab: the header with the profile button, and a scrolling column. The bottom inset belongs to the tab bar. */
export function TabScreen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <AppHeader />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

function AppHeader() {
  const { user, connection, t } = useApp();
  return (
    <View style={styles.header}>
      <View style={[styles.column, styles.headerRow]}>
        <View style={styles.brand}>
          <Icon name="book" size={24} color={colors.primary} />
          <Text style={styles.brandText}>{t('app.title')}</Text>
        </View>
        {connection === 'offline' && (
          <View style={styles.offline}>
            <Text style={styles.offlineText}>{t('net.pill')}</Text>
          </View>
        )}
        {user && (
          <Pressable
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel={t('today.profile')}
            style={({ pressed }) => [styles.avatar, pressed && { opacity: 0.7 }]}
          >
            <Avatar name={user.name} seed={user.studentId} size={36} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: space.lg, borderBottomWidth: 1, borderBottomColor: colors.line },
  headerRow: { height: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
  brandText: { fontSize: 20, fontWeight: '700', color: colors.primary, flexShrink: 1 },
  offline: { paddingHorizontal: space.md, paddingVertical: 5, borderRadius: 14, backgroundColor: colors.orangeSoft, marginLeft: 'auto', marginRight: space.sm },
  offlineText: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: colors.orange },
  avatar: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xl },
  column: { width: '100%', maxWidth: COLUMN_WIDTH, alignSelf: 'center' },
});
