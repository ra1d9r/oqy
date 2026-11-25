import { AppState, Platform } from 'react-native';

/** Foreground/background and network events of the device. Returns the unsubscribe function. */
export function watchDevice(on: { wake: () => void; sleep: () => void; network: () => void }): () => void {
  if (Platform.OS === 'web') {
    const visibility = () => (document.visibilityState === 'visible' ? on.wake() : on.sleep());
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', on.network);
    window.addEventListener('offline', on.network);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', on.network);
      window.removeEventListener('offline', on.network);
    };
  }
  const sub = AppState.addEventListener('change', (state) => (state === 'active' ? on.wake() : on.sleep()));
  return () => sub.remove();
}

export const inForeground = () => (Platform.OS === 'web' ? document.visibilityState === 'visible' : AppState.currentState === 'active');
