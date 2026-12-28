import * as Notifications from 'expo-notifications';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';

import { useOnline } from '@/hooks/use-online';

/**
 * Calls `load` whenever an order may have moved on: the screen shows, the app comes back to the front, an alert
 * arrives while it is open, or the connection returns after a failure.
 */
export function useOrderRefresh(load: () => unknown, failed: boolean) {
  const online = useOnline();
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useEffect(() => {
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') void load();
    });
    const alert = Notifications.addNotificationReceivedListener(() => void load());
    return () => {
      app.remove();
      alert.remove();
    };
  }, [load]);
  useEffect(() => {
    if (online && failed) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);
}
