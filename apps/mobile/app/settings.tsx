import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { newRecoveryCode } from '../src/logic/account';
import { unsyncedCount } from '../src/logic/session';
import { useApp } from '../src/state/AppState';
import { Icon } from '../src/ui/Icon';
import type { IconName } from '../src/ui/icons';
import { GoalDialog } from '../src/ui/GoalDialog';
import { RecoveryCode } from '../src/ui/RecoveryCode';
import { deviceStore } from '../src/storage/device';
import { Box, Button, Gap, Header, Loading, Panel, Screen, Seg, Txt, colors, space } from '../src/ui/kit';
import { PLAN_SIZE } from '@orleu/core';

/** Account, grade, language and the state of the offline queue. */
export default function Settings() {
  const { ready, user, account, log, synced, lastSyncAt, connection, t, updateUser, sync, signOut } = useApp();
  const [goalOpen, setGoalOpen] = useState(false);
  const [unsentOnLogout, setUnsentOnLogout] = useState<number | null>(null);
  const [recovery, setRecovery] = useState<string | null>(null);
  // A new code replaces the written-down one: first ask (with the password), then show it until «я сохранил».
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [recoveryFailed, setRecoveryFailed] = useState<'wrong' | 'other' | null>(null);
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/welcome" />;
  const unsent = unsyncedCount(log, synced);

  return (
    <Screen header={<Header title={t('v2.settings.title')} onBack={() => router.back()} />} overlay={<GoalDialog visible={goalOpen} onClose={() => setGoalOpen(false)} />}>
      <Txt v="kicker">{t('v2.settings.account')}</Txt>
      <Gap size={space.sm} />
      <Panel>
        <SettingRow
          icon="user"
          title={account ? account.email : (user.name ?? t('v2.profile.guest'))}
          sub={account ? (account.expired ? t('v2.settings.expired') : t('v2.settings.signedIn')) : t('v2.settings.guestOnly')}
          onPress={() => router.push('/avatar')}
        />
      </Panel>
      <Gap size={space.md} />
      {account && (
        <>
          <Panel style={{ paddingVertical: 14 }}>
            <Txt v="label">{t('v2.recovery.row')}</Txt>
            <Txt v="caption" style={{ marginTop: 2 }}>
              {t('v2.recovery.rowNote')}
            </Txt>
            <Gap size={space.sm} />
            {recovery ? (
              <RecoveryCode code={recovery} t={t} onDone={() => setRecovery(null)} />
            ) : asking ? (
              <>
                <Txt v="small" color={colors.ink}>
                  {t('v2.recovery.confirm')}
                </Txt>
                <Gap size={space.sm} />
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="current-password"
                  maxLength={128}
                  placeholder={t('v2.recovery.password')}
                  placeholderTextColor={colors.ink3}
                  accessibilityLabel={t('v2.recovery.password')}
                />
                <Gap size={space.sm} />
                <Button
                  small
                  title={t('v2.recovery.makeSure')}
                  disabled={!password}
                  onPress={async () => {
                    setRecoveryFailed(null);
                    const out = await newRecoveryCode(deviceStore, password);
                    if (out.status === 'ok') {
                      setRecovery(out.recoveryCode);
                      setAsking(false);
                      setPassword('');
                    } else setRecoveryFailed(out.status === 'wrong' ? 'wrong' : 'other');
                  }}
                />
                <Button small kind="ghost" title={t('v2.common.cancel')} onPress={() => { setAsking(false); setPassword(''); setRecoveryFailed(null); }} />
              </>
            ) : (
              <>
                <Button small kind="secondary" title={t('v2.recovery.make')} onPress={() => setAsking(true)} />
                <Txt v="caption" style={{ marginTop: 4 }}>
                  {t('v2.recovery.makeNote')}
                </Txt>
              </>
            )}
            {recoveryFailed && (
              <Txt v="caption" color={colors.ink} style={{ marginTop: 4 }}>
                {t(recoveryFailed === 'wrong' ? 'v2.recovery.errWrong' : 'v2.recovery.err')}
              </Txt>
            )}
          </Panel>
          <Gap size={space.md} />
        </>
      )}
      {!account && (
        <>
          <Button title={t('v2.settings.createAccount')} onPress={() => router.push('/account')} />
          <Gap size={space.sm} />
          <Button kind="secondary" title={t('v2.settings.login')} onPress={() => router.push('/account?mode=login')} />
        </>
      )}
      {account?.expired && (
        <>
          <Button title={t('v2.settings.relogin')} onPress={() => router.push('/account?mode=login')} />
          <Gap size={space.sm} />
        </>
      )}
      {account && unsentOnLogout === null && (
        <Button
          kind="secondary"
          title={t('v2.settings.logout')}
          onPress={async () => {
            const out = await signOut();
            if (out.status === 'unsent') setUnsentOnLogout(out.count);
            else router.replace('/welcome');
          }}
        />
      )}
      {account && unsentOnLogout !== null && (
        <Box tint="sun">
          <Txt v="small" color={colors.ink}>
            {t('v2.settings.logoutUnsent', { count: unsentOnLogout })}
          </Txt>
          <Gap size={space.md} />
          <Button
            kind="secondary"
            title={t('v2.settings.logoutAnyway')}
            onPress={async () => {
              await signOut(true);
              router.replace('/welcome');
            }}
          />
          <Gap size={space.sm} />
          <Button kind="ghost" title={t('v2.settings.cancel')} onPress={() => setUnsentOnLogout(null)} />
        </Box>
      )}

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
        {/* Minutes a day (12.10): changed here only; Home and Tasks send you to this screen. */}
        <Gap size={space.lg} />
        <Txt v="label" style={{ fontSize: 14 }}>
          {t('v2.setup.minutes')}
        </Txt>
        <Gap size={space.sm} />
        <Button
          kind="secondary"
          icon="clock"
          title={user.dailyMinutes ? t('v2.minutes.chip', { m: user.dailyMinutes }) : t('v2.goal.chip', { n: user.dailyGoal ?? PLAN_SIZE })}
          onPress={() => setGoalOpen(true)}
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
  input: { height: 48, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 12, fontSize: 16, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  ico: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.locked, alignItems: 'center', justifyContent: 'center' },
});
