import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

/** Reported offline only after OFFLINE_DELAY_MS: a short drop (Wi-Fi → 4G) changes nothing. */
const OFFLINE_DELAY_MS = 2000;

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = NetInfo.addEventListener((state) => {
      // isInternetReachable is null while unknown: treat as online.
      const connected = state.isConnected !== false && state.isInternetReachable !== false;
      clearTimeout(timer);
      if (connected) setOnline(true);
      else timer = setTimeout(() => setOnline(false), OFFLINE_DELAY_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);
  return online;
}
