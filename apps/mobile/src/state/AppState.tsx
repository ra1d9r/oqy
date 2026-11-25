import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Answer, AnswerLogEntry, Lang, OfflineAnswerResult, Pack, Profile, Review, Task } from '@orleu/core';
import { syncNow, type SyncOutcome } from '../api/sync';
import { SKILLS } from '../content/bundled';
import { translate, type MessageKey, type Params } from '../i18n';
import { registerStudent, submitAnswer } from '../logic/session';
import type { AppStore, StudentUser } from '../storage/appStore';

/**
 * App-wide state: a plain React context over the AppStore. Storage is the
 * source of truth; after every change the context reloads from it, so the
 * screens always show what is actually saved.
 */
interface Snapshot {
  user: StudentUser | null;
  profile: Profile | null;
  pack: Pack | null;
  log: readonly AnswerLogEntry[];
  synced: ReadonlySet<string>;
  reviews: readonly Review[];
  lastSyncAt: string | null;
}

interface AppState extends Snapshot {
  ready: boolean;
  lang: Lang;
  t: (key: MessageKey, params?: Params) => string;
  syncing: boolean;
  lastSync: SyncOutcome['status'] | null;
  register: (input: Pick<StudentUser, 'name' | 'grade' | 'lang'>) => Promise<void>;
  updateUser: (patch: Partial<Pick<StudentUser, 'lang' | 'diagnostic'>>) => Promise<void>;
  submit: (pack: Pack, task: Task, answer: Answer) => Promise<OfflineAnswerResult>;
  sync: () => Promise<SyncOutcome>;
}

const empty: Snapshot = { user: null, profile: null, pack: null, log: [], synced: new Set(), reviews: [], lastSyncAt: null };
const Context = createContext<AppState | null>(null);

export function AppStateProvider({ store, children }: { store: AppStore; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot>(empty);
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<SyncOutcome['status'] | null>(null);
  const syncingRef = useRef(false);

  const reload = useCallback(async () => {
    const [user, profile, pack, log, synced, reviews, lastSyncAt] = await Promise.all([
      store.loadUser(),
      store.loadProfile(),
      store.loadPack(),
      store.readLog(),
      store.loadSyncedIds(),
      store.loadReviews(),
      store.loadLastSyncAt(),
    ]);
    setSnapshot({ user, profile, pack, log, synced, reviews, lastSyncAt });
  }, [store]);

  useEffect(() => {
    reload().finally(() => setReady(true));
  }, [reload]);

  const register = useCallback<AppState['register']>(
    async (input) => {
      await registerStudent(store, input, SKILLS);
      await reload();
    },
    [store, reload],
  );

  const updateUser = useCallback<AppState['updateUser']>(
    async (patch) => {
      const user = await store.loadUser();
      if (!user) return;
      await store.saveUser({ ...user, ...patch });
      await reload();
    },
    [store, reload],
  );

  const submit = useCallback<AppState['submit']>(
    async (pack, task, answer) => {
      const { outcome } = await submitAnswer(store, pack, task, answer);
      await reload();
      return outcome;
    },
    [store, reload],
  );

  const sync = useCallback<AppState['sync']>(async () => {
    // One sync at a time; the screen also disables the button meanwhile.
    if (syncingRef.current) return { status: 'offline' };
    syncingRef.current = true;
    setSyncing(true);
    try {
      const out = await syncNow(store);
      setLastSync(out.status);
      await reload();
      return out;
    } catch {
      // Never surface a crash for sync: treat anything unexpected as "still offline".
      setLastSync('offline');
      return { status: 'offline' };
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [store, reload]);

  const lang: Lang = snapshot.user?.lang ?? 'ru';
  const t = useCallback((key: MessageKey, params?: Params) => translate(lang, key, params), [lang]);

  const value = useMemo<AppState>(
    () => ({ ...snapshot, ready, lang, t, syncing, lastSync, register, updateUser, submit, sync }),
    [snapshot, ready, lang, t, syncing, lastSync, register, updateUser, submit, sync],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useApp must be used inside AppStateProvider');
  return ctx;
}
