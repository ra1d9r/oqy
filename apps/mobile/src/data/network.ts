import { useEffect, useState } from 'react';

/**
 * What the system says about the network. On the web: navigator.onLine and its
 * events. In Expo Go there is no network API without a new native module
 * (@react-native-community/netinfo), so native reports "online" and offline
 * mode is checked with the switch in the settings.
 */
export function useSystemOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' && 'onLine' in navigator ? navigator.onLine : true));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return online;
}
