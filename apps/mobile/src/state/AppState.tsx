import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AchievementId, Answer, AnswerLogEntry, CheckResult, CourseBlock, DailyPlan, Lang, OfflineAnswerResult, Pack, Profile, Review, Task } from '@orleu/core';
import { localDay } from '@orleu/core';
import { syncNow, type SyncOutcome } from '../api/sync';
import { answerCourse as answerCourseFile, downloadCourse as downloadCourseFile, explainCourseAnswer, handInCourse as handInCourseFile, sendCourse, type CourseOutcome } from '../logic/course';
import { KvCourseFileStore, activeCourse, type CourseFile, type CourseFileStore } from '../storage/courseFile';
import { MemoryKeyValueStore } from '../storage/kv';
import { SKILLS } from '../content/bundled';
import { translate, type MessageKey, type Params } from '../i18n';
import { uuidv4 } from '../ids';
import { pushSettings, resetPassword as resetPasswordAccount, signIn as signInAccount, signOut as signOutAccount, signUp as signUpAccount, type AccountOutcome } from '../logic/account';
import { awaitingAiCount, explainAnswer, pendingWork, registerStudent, submitAnswer, switchLanguage, unsyncedCount } from '../logic/session';
import { dayJustCounted, studentStats } from '../logic/stats';
import type { AppStore, StoredAccount, StudentUser } from '../storage/appStore';
import { AutoSync } from '../sync/autoSync';
import { probe, type Connection } from '../sync/connectivity';
import { inForeground, watchDevice } from '../sync/device';
import { syncEvents, type SyncEvent } from '../sync/events';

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
  /** The server's plan of the day as last received; screens use todayPlan(), which falls back to the device's own. */
  plan: DailyPlan | null;
  /** The offline course of the day and its answers (stage 5). */
  courseFile: CourseFile | null;
  /** Every course on the device by day: the one on screen and those downloaded ahead or waiting to be sent. */
  courseFiles: CourseFile[];
  /** The login on this device; null for a guest. */
  account: StoredAccount | null;
  /** Topics whose worked example was read (methods M8). */
  examplesSeen: readonly string[];
  /** Textbook lessons opened on this device, «module:stepId». */
  lessonsRead: readonly string[];
}

interface AppState extends Snapshot {
  ready: boolean;
  lang: Lang;
  t: (key: MessageKey, params?: Params) => string;
  syncing: boolean;
  lastSync: SyncOutcome['status'] | null;
  register: (input: Pick<StudentUser, 'name' | 'grade' | 'lang' | 'dailyMinutes' | 'dailyGoal'>) => Promise<void>;
  updateUser: (patch: Partial<Pick<StudentUser, 'lang' | 'diagnostic' | 'name' | 'grade' | 'avatar' | 'look' | 'dailyGoal' | 'dailyMinutes'>>) => Promise<void>;
  submit: (pack: Pack, task: Task, answer: Answer) => Promise<OfflineAnswerResult>;
  /** Manual sync, the fallback for the automatic one. */
  sync: () => Promise<SyncOutcome>;
  connection: Connection;
  /** What automatic syncs brought, oldest first. */
  notices: readonly AppNotice[];
  dismissNotice: (id: string) => void;
  /** What the student is doing right now; null outside a session. */
  setActivity: (activity: Activity) => void;
  inSession: boolean;
  /** When today was just counted (ms), for the flame's one-time flash; null otherwise. */
  dayCountedAt: number | null;
  /** Downloads today's course (needs the network). */
  downloadCourse: () => Promise<CourseOutcome>;
  /** Answers a course task into the course file. */
  answerCourse: (block: CourseBlock, task: Task, answer: Answer) => Promise<{ entry: AnswerLogEntry; result: CheckResult | null }>;
  /** «Сдать»: closes the file; it goes to the server when there is network. */
  handInCourse: () => Promise<void>;
  /** «Почему?»: saves the explanation of a right answer; the AI checks it at the next sync. */
  explain: (original: AnswerLogEntry, text: string) => Promise<void>;
  /** The worked example of a topic was read: it is not shown again (methods M8). */
  markExampleSeen: (skillId: string) => Promise<void>;
  markLessonRead: (key: string) => Promise<void>;
  /** «Почему?» to an answer of the offline course: into the course file, handed in with it. */
  explainCourse: (original: AnswerLogEntry, text: string) => Promise<void>;
  /** The guest becomes an account; everything stays. */
  signUp: (input: { email: string; password: string; name: string | null }) => Promise<AccountOutcome>;
  /** Logs this device into an account and brings its progress. */
  signIn: (input: { email: string; password: string }) => Promise<AccountOutcome>;
  /** A forgotten password, by the recovery code from sign-up; logs this device in after it. */
  resetPassword: (input: { email: string; recoveryCode: string; newPassword: string }) => Promise<AccountOutcome>;
  /**
   * Logs out and clears the device. With unsent answers it first tries to
   * send them; if some are still unsent it stops and says how many, unless
   * `force`.
   */
  signOut: (force?: boolean) => Promise<{ status: 'ok' } | { status: 'unsent'; count: number }>;
}

export type Activity = 'lesson' | 'diagnostic' | 'practice' | 'case' | null;
export interface AppNotice {
  id: string;
  event: SyncEvent | { kind: 'achievement'; id: AchievementId } | { kind: 'dayCounted'; days: number };
}

const empty: Snapshot = { user: null, profile: null, pack: null, log: [], synced: new Set(), reviews: [], lastSyncAt: null, plan: null, courseFile: null, courseFiles: [], account: null, examplesSeen: [], lessonsRead: [] };
const Context = createContext<AppState | null>(null);

export function AppStateProvider({ store, courseFiles, children }: { store: AppStore; courseFiles?: CourseFileStore; children: ReactNode }) {
  const [files] = useState<CourseFileStore>(() => courseFiles ?? new KvCourseFileStore(new MemoryKeyValueStore()));
  const [snapshot, setSnapshot] = useState<Snapshot>(empty);
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<SyncOutcome['status'] | null>(null);
  // The AI grades a few answers per sync: while grades keep coming, the rest is asked for at once.
  const moreGrades = useRef(false);
  const langChanged = useRef(false);
  // A new daily goal: the server rebuilds the plan of the day at the next sync, asked for at once.
  const goalChanged = useRef(false);
  const autoRef = useRef<AutoSync | null>(null);
  const runSyncRef = useRef<() => Promise<SyncOutcome>>(async () => ({ status: 'offline' }));

  // A submit and a sync may reload at the same time; only the latest started one is shown.
  const reloadSeq = useRef(0);
  const reload = useCallback(async () => {
    const seq = ++reloadSeq.current;
    const [user, profile, pack, log, synced, reviews, lastSyncAt, plan, courseFiles, account, examplesSeen, lessonsRead] = await Promise.all([
      store.loadUser(),
      store.loadProfile(),
      store.loadPack(),
      store.readLog(),
      store.loadSyncedIds(),
      store.loadReviews(),
      store.loadLastSyncAt(),
      store.loadPlan(),
      files.loadAll(),
      store.loadAccount(),
      store.loadExamplesSeen(),
      store.loadLessonsRead(),
    ]);
    if (seq === reloadSeq.current) setSnapshot({ user, profile, pack, log, synced, reviews, lastSyncAt, plan, courseFile: activeCourse(courseFiles), courseFiles, account, examplesSeen, lessonsRead });
  }, [store, files]);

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
      const { lang, ...rest } = patch;
      if (lang) await switchLanguage(store, lang);
      const user = await store.loadUser();
      if (!user) return;
      if (Object.keys(rest).length) await store.saveUser({ ...user, ...rest });
      // With an account the change goes to the server too, now or when there is a network.
      const shared = ['name', 'grade', 'avatar', 'look', 'dailyGoal', 'dailyMinutes'].some((k) => k in rest) || !!lang;
      if (shared && (await store.loadAccount())) {
        await store.setSettingsDirty(true);
        void autoRef.current?.poke();
      }
      await reload();
      if ('dailyGoal' in rest) {
        goalChanged.current = true;
        void autoRef.current?.poke();
      }
      if (lang) {
        // Tasks in the new language come at once, or as soon as there is a network.
        langChanged.current = true;
        void autoRef.current?.poke();
      }
    },
    [store, reload],
  );

  const [connection, setConnection] = useState<Connection>('unknown');
  const connectionRef = useRef<Connection>('unknown');
  const [notices, setNotices] = useState<readonly AppNotice[]>([]);
  const activityRef = useRef<Activity>(null);
  const [inSession, setInSession] = useState(false);
  const inFlight = useRef<Promise<SyncOutcome> | null>(null);

  /** One sync at a time: a second caller gets the result of the one in flight. */
  const runSync = useCallback((): Promise<SyncOutcome> => {
    inFlight.current ??= (async (): Promise<SyncOutcome> => {
      setSyncing(true);
      try {
        const before = { pack: await store.loadPack(), reviews: await store.loadReviews() };
        // A handed-in course goes first: it is one file, sent once.
        await sendCourse(store, files);
        await pushSettings(store);
        const out = await syncNow(store);
        await reload();
        if (out.status === 'ok') {
          langChanged.current = false;
          goalChanged.current = false;
          const reviews = await store.loadReviews();
          const events = syncEvents(before, { pack: out.pack, reviews });
          moreGrades.current = events.some((e) => e.kind === 'graded') && awaitingAiCount(await store.readLog(), reviews) > 0;
          if (moreGrades.current) void autoRef.current?.poke();
          // In an online lesson every answer brings a task; that is not news.
          const news = events.filter((e) => e.kind !== 'newPack' || activityRef.current === null);
          setNotices((old) => [...old, ...news.map((event) => ({ id: uuidv4(), event }))]);
        }
        return out;
      } catch {
        // Never surface a crash for sync: treat anything unexpected as "still offline".
        return { status: 'offline' };
      } finally {
        inFlight.current = null;
        setSyncing(false);
      }
    })();
    return inFlight.current;
  }, [store, files, reload]);

  const [auto] = useState(
    () =>
      new AutoSync({
        probe: () => probe(),
        work: async () => {
          if ((await files.loadAll()).some((f) => f.status === 'queued')) return 'now';
          if (goalChanged.current) return 'now';
          if ((await store.loadSettingsDirty()) && (await store.loadAccount())) return 'now';
          const work = await pendingWork(store);
          if (langChanged.current && (await store.loadUser())?.diagnostic !== 'pending') return 'now';
          return work === 'later' && moreGrades.current ? 'now' : work;
        },
        sync: async () => (await runSyncRef.current()).status,
        onConnection: (c) => {
          connectionRef.current = c;
          setConnection(c);
        },
      }),
  );
  runSyncRef.current = runSync;
  autoRef.current = auto;

  useEffect(() => {
    if (!ready) return;
    const unwatch = watchDevice({
      wake: () => void auto.start(),
      sleep: () => auto.stop(),
      network: () => void auto.networkChanged(),
    });
    if (inForeground()) void auto.start();
    return () => {
      unwatch();
      auto.stop();
    };
  }, [ready, auto]);

  // Achievements are counted, not stored: a new one is the difference with the last look.
  const earnedRef = useRef<ReadonlySet<AchievementId> | null>(null);
  // Same for «day counted»: the moment today turned done, for the flame's flash and a notice.
  const dayRef = useRef<{ day: number; todayDone: boolean } | null>(null);
  const [dayCountedAt, setDayCountedAt] = useState<number | null>(null);
  useEffect(() => {
    if (!ready) return;
    const stats = studentStats(snapshot.log, snapshot.reviews, snapshot.pack);
    const now = { day: localDay(new Date()), todayDone: stats.streak.todayDone };
    if (dayJustCounted(dayRef.current, now)) {
      setDayCountedAt(Date.now());
      setNotices((old) => [...old, { id: uuidv4(), event: { kind: 'dayCounted' as const, days: stats.streak.current } }]);
    }
    dayRef.current = now;
    const earned = new Set(stats.achievements.filter((a) => a.done).map((a) => a.id));
    const before = earnedRef.current;
    earnedRef.current = earned;
    const fresh = before ? [...earned].filter((id) => !before.has(id)) : [];
    if (fresh.length) setNotices((old) => [...old, ...fresh.map((id) => ({ id: uuidv4(), event: { kind: 'achievement' as const, id } }))]);
  }, [ready, snapshot]);

  const sync = useCallback<AppState['sync']>(async () => {
    const out = await runSync();
    setLastSync(out.status);
    auto.report(out.status);
    return out;
  }, [runSync, auto]);

  const submit = useCallback<AppState['submit']>(
    async (pack, task, answer) => {
      const mode = connectionRef.current === 'online' ? 'online' : 'offline';
      const { outcome } = await submitAnswer(store, pack, task, answer, new Date(), mode);
      await reload();
      // Online the answer reaches the server at once and shapes the next choice; offline it waits for the network.
      void auto.poke();
      return outcome;
    },
    [store, reload, auto],
  );

  const setActivity = useCallback<AppState['setActivity']>(
    (activity) => {
      activityRef.current = activity;
      setInSession(activity !== null);
      // The diagnostic has a fixed pack: a sync would replace it midway.
      auto.pause(activity === 'diagnostic');
    },
    [auto],
  );

  const dismissNotice = useCallback((id: string) => setNotices((old) => old.filter((n) => n.id !== id)), []);

  const lang: Lang = snapshot.user?.lang ?? 'ru';
  const t = useCallback((key: MessageKey, params?: Params) => translate(lang, key, params), [lang]);

  const downloadCourse = useCallback(async () => {
    const out = await downloadCourseFile(store, files);
    await reload();
    return out;
  }, [store, files, reload]);
  const answerCourse = useCallback<AppState['answerCourse']>(
    async (block, task, answer) => {
      const out = await answerCourseFile(files, block, task, answer);
      await reload();
      return out;
    },
    [files, reload],
  );
  const explain = useCallback<AppState['explain']>(
    async (original, text) => {
      await explainAnswer(store, original, text);
      await reload();
      void autoRef.current?.poke();
    },
    [store, reload],
  );
  const markExampleSeen = useCallback<AppState['markExampleSeen']>(
    async (skillId) => {
      await store.markExampleSeen(skillId);
      await reload();
    },
    [store, reload],
  );
  const markLessonRead = useCallback<AppState['markLessonRead']>(
    async (key) => {
      await store.markLessonRead(key);
      await reload();
    },
    [store, reload],
  );
  const explainCourse = useCallback<AppState['explainCourse']>(
    async (original, text) => {
      await explainCourseAnswer(files, original, text);
      await reload();
    },
    [files, reload],
  );
  const handInCourse = useCallback(async () => {
    await handInCourseFile(files);
    await reload();
    void autoRef.current?.poke();
  }, [files, reload]);

  const signUp = useCallback<AppState['signUp']>(
    async (input) => {
      const out = await signUpAccount(store, input);
      await reload();
      // The queue goes with the account's token from now on.
      if (out.status === 'ok') void autoRef.current?.poke();
      return out;
    },
    [store, reload],
  );

  const signIn = useCallback<AppState['signIn']>(
    async (input) => {
      // No sync may run between reading the device's log and replacing it.
      await inFlight.current;
      auto.pause(true);
      try {
        const out = await signInAccount(store, input);
        await reload();
        if (out.status === 'ok') {
          earnedRef.current = null;
          await runSyncRef.current();
        }
        return out;
      } finally {
        auto.pause(false);
      }
    },
    [store, reload, auto],
  );

  const resetPassword = useCallback<AppState['resetPassword']>(
    async (input) => {
      // The same care as a login: no sync between reading the device's log and replacing it.
      await inFlight.current;
      auto.pause(true);
      try {
        const out = await resetPasswordAccount(store, input);
        await reload();
        if (out.status === 'ok' && out.loggedIn) {
          earnedRef.current = null;
          await runSyncRef.current();
        }
        return out;
      } finally {
        auto.pause(false);
      }
    },
    [store, reload, auto],
  );

  const signOut = useCallback<AppState['signOut']>(
    async (force = false) => {
      if (!force) {
        if (unsyncedCount(await store.readLog(), await store.loadSyncedIds()) > 0) await runSyncRef.current();
        const left = unsyncedCount(await store.readLog(), await store.loadSyncedIds());
        if (left > 0) return { status: 'unsent', count: left };
      }
      await inFlight.current;
      auto.pause(true);
      try {
        await signOutAccount(store, files);
        earnedRef.current = null;
        setNotices([]);
        await reload();
      } finally {
        auto.pause(false);
      }
      return { status: 'ok' };
    },
    [store, files, reload, auto],
  );

  const value = useMemo<AppState>(
    () => ({ ...snapshot, dayCountedAt, ready, lang, t, syncing, lastSync, register, updateUser, submit, sync, connection, notices, dismissNotice, setActivity, inSession, downloadCourse, answerCourse, handInCourse, explain, explainCourse, markExampleSeen, markLessonRead, signUp, signIn, resetPassword, signOut }),
    [snapshot, dayCountedAt, ready, lang, t, syncing, lastSync, register, updateUser, submit, sync, connection, notices, dismissNotice, setActivity, inSession, downloadCourse, answerCourse, handInCourse, explain, explainCourse, markExampleSeen, markLessonRead, signUp, signIn, resetPassword, signOut],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useApp must be used inside AppStateProvider');
  return ctx;
}
