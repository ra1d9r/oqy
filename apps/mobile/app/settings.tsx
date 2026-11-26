import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { unsyncedCount } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Icon } from '../src/ui/Icon';
import type { IconName } from '../src/ui/icons';
import { Button, Gap, Header, Loading, Panel, Screen, Seg, Txt, colors, space } from '../src/ui/kit';

/** Account, grade, language and the state of the offline queue. */
export default function Settings() {
  const { ready, user, log, synced, lastSyncAt, connection, t, updateUser, sync } = useApp();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const unsent = unsyncedCount(log, synced);

  return (
    <Screen header={<Header title={t('v2.settings.title')} onBack={() => router.back()} />}>
      <Txt v="kicker">{t('v2.settings.account')}</Txt>
      <Gap size={space.sm} />
      <Panel>
        <SettingRow
          icon="user"
          title={user.name ?? t('v2.profile.guest')}
          sub={user.name ? t('v2.settings.localName') : t('v2.profile.guestNote')}
          action={user.name ? undefined : t('v2.account.saveShort')}
          onPress={() => router.push(user.name ? '/avatar' : '/account')}
        />
      </Panel>

      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.settings.study')}</Txt>
      <Gap size={space.sm} />
      <Panel style={{ paddingVertical: 14 }}>
        <Txt v="label" style={{ fontSize: 14 }}>
          {t('v2.setup.grade')}
        </Txt>
        <Gap size={space.sm} />
        <Seg items={[7, 8, 9].map((g) => ({ key: String(g), label: String(g) }))} value={String(user.grade)} onChange={(g) => void updateUser({ grade: Number(g) as 7 | 8 | 9 })} />
        <Gap size={space.lg} />
        <Txt v="label" style={{ fontSize: 14 }}>
          {t('v2.setup.lang')}
        </Txt>
        <Gap size={space.sm} />
        <Seg
          items={[
            { key: 'ru', label: t('lang.ru') },
            { key: 'kk', label: t('lang.kk') },
          ]}
          value={user.lang}
          onChange={(lang) => void updateUser({ lang })}
        />
      </Panel>

      <Gap size={space.xl} />
      <Txt v="kicker">{t('v2.settings.offline')}</Txt>
      <Gap size={space.sm} />
      <Panel>
        <SettingRow
          icon="cloud"
          title={t('v2.settings.sync')}
          sub={
            connection === 'offline'
              ? t('v2.settings.noNet', { count: unsent })
              : unsent
                ? t('v2.home.unsent', { count: unsent })
                : lastSyncAt
                  ? t('v2.settings.lastSync', { at: new Date(lastSyncAt).toLocaleString() })
                  : t('v2.home.saved')
          }
        />
      </Panel>
      <Gap size={space.md} />
      <Button kind="secondary" icon="refresh" title={t('v2.settings.syncNow')} disabled={connection === 'offline'} onPress={() => sync()} />
    </Screen>
  );
}

function SettingRow({ icon, title, sub, action, onPress }: { icon: IconName; title: string; sub?: string; action?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={styles.row}>
      <View style={styles.ico}>
        <Icon name={icon} size={20} color={colors.ink} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt v="label">{title}</Txt>
        {sub ? <Txt v="caption">{sub}</Txt> : null}
      </View>
      {action ? <Txt v="label" style={{ fontSize: 14 }}>{action}</Txt> : null}
      {onPress ? <Icon name="chev" size={18} color={colors.ink} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  ico: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.locked, alignItems: 'center', justifyContent: 'center' },
});
