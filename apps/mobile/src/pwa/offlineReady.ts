import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** Production web build in a browser with service workers (HTTPS or localhost). */
const supported = () =>
  Platform.OS === 'web' && process.env.NODE_ENV === 'production' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

/** Puts the app on the device and asks the browser not to evict the answers. Never throws. */
export async function registerOffline(): Promise<void> {
  if (!supported()) return;
  try {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.storage?.persist?.();
  } catch (err) {
    console.warn('Offline mode is not available:', err);
  }
}

/** True when the app opens without a network: always in the APK, after the first download on the web. */
export function useOfflineReady(): boolean {
  const [ready, setReady] = useState(Platform.OS !== 'web');
  useEffect(() => {
    if (!supported()) return;
    let alive = true;
    void navigator.serviceWorker.ready.then(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}
