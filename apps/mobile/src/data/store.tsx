import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { initialDownloads, initialReadingProgress, profile as mockProfile } from './mock';
import type { Attempt, Language, Profile, ReadingProgress } from './schema';
import { useSystemOnline } from './network';

const STORAGE_KEY = 'oqy:v1';

type Progress = Omit<ReadingProgress, 'user_id' | 'book_id'>;

type Persisted = {
  onboarded: boolean;
  signedIn: boolean;
  profile: Profile;
  downloads: string[];
  progress: Record<string, Progress>;
  attempts: Attempt[];
  /** Simulated offline mode, switched in the settings. */
  forceOffline: boolean;
  solvedCases: string[];
};

const initial: Persisted = {
  onboarded: false,
  signedIn: false,
  profile: mockProfile,
  downloads: initialDownloads,
  progress: { ...initialReadingProgress },
  attempts: [],
  forceOffline: false,
  solvedCases: [],
};

type Store = Persisted & {
  ready: boolean;
  online: boolean;
  setLanguage: (language: Language) => void;
  finishOnboarding: () => void;
  signIn: (name: string, email: string | null) => void;
  continueAsGuest: () => void;
  signOut: () => void;
  updateProfile: (patch: Partial<Profile>) => void;
  setForceOffline: (value: boolean) => void;
  download: (bookId: string) => void;
  removeDownload: (bookId: string) => void;
  setProgress: (bookId: string, patch: Partial<Progress>) => void;
  addAttempt: (attempt: Attempt) => void;
  solveCase: (caseId: string) => void;
  resetAll: () => void;
};

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Persisted>(initial);
  const [ready, setReady] = useState(false);
  const systemOnline = useSystemOnline();
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setState({ ...initial, ...(JSON.parse(raw) as Partial<Persisted>) });
      })
      .catch(() => undefined) // a broken cache must not block the app
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
  }, [state]);

  const patch = useCallback((fn: (s: Persisted) => Partial<Persisted>) => setState((s) => ({ ...s, ...fn(s) })), []);

  const store = useMemo<Store>(
    () => ({
      ...state,
      ready,
      online: systemOnline && !state.forceOffline,
      setLanguage: (language) => patch((s) => ({ profile: { ...s.profile, language } })),
      finishOnboarding: () => patch(() => ({ onboarded: true })),
      // Supabase Auth later: signInWithOtp({ email }) / signUp. The mock only keeps the name.
      signIn: (name, email) =>
        patch((s) => ({ signedIn: true, profile: { ...s.profile, display_name: name.trim() || s.profile.display_name, email, is_guest: false } })),
      continueAsGuest: () => patch((s) => ({ signedIn: true, profile: { ...s.profile, is_guest: true } })),
      signOut: () => patch(() => ({ signedIn: false, onboarded: false })),
      updateProfile: (p) => patch((s) => ({ profile: { ...s.profile, ...p } })),
      setForceOffline: (forceOffline) => patch(() => ({ forceOffline })),
      download: (bookId) => patch((s) => ({ downloads: s.downloads.includes(bookId) ? s.downloads : [...s.downloads, bookId] })),
      removeDownload: (bookId) => patch((s) => ({ downloads: s.downloads.filter((id) => id !== bookId) })),
      setProgress: (bookId, p) =>
        patch((s) => {
          const current = s.progress[bookId] ?? { chapter_id: '', percent: 0, minutes_left: 0, bookmark_paragraph: null };
          return { progress: { ...s.progress, [bookId]: { ...current, ...p } } };
        }),
      addAttempt: (attempt) => patch((s) => ({ attempts: [...s.attempts, attempt] })),
      solveCase: (caseId) => patch((s) => ({ solvedCases: s.solvedCases.includes(caseId) ? s.solvedCases : [...s.solvedCases, caseId] })),
      resetAll: () => setState(initial),
    }),
    [state, ready, systemOnline, patch],
  );

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore outside StoreProvider');
  return store;
}
