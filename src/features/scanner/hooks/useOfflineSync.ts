import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { casinoRepository } from '../../../repositories/supabaseRepository';

export function useOfflineSync() {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingCount, setPendingCount] = useState<number>(() =>
    casinoRepository.getOfflinePendingCount(),
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncInfo, setLastSyncInfo] = useState<string | null>(null);

  const refreshPendingCount = useCallback(() => {
    setPendingCount(casinoRepository.getOfflinePendingCount());
  }, []);

  const syncNow = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      refreshPendingCount();
      return;
    }

    const currentPending = casinoRepository.getOfflinePendingCount();
    if (currentPending === 0) {
      setPendingCount(0);
      return;
    }

    setIsSyncing(true);
    try {
      const { synced, failed } = await casinoRepository.flushOfflineQueue();
      refreshPendingCount();
      if (synced > 0) {
        setLastSyncInfo(
          failed > 0
            ? `${synced} sincronizado(s), ${failed} rechazado(s) por regla/duplicado.`
            : `${synced} ingreso(s) sincronizado(s) con la nube.`,
        );
        void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
      } else if (failed > 0) {
        setLastSyncInfo(`${failed} registro(s) offline no pudieron aplicarse al servidor.`);
        void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
      }
    } finally {
      setIsSyncing(false);
    }
  }, [queryClient, refreshPendingCount]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
      refreshPendingCount();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const interval = window.setInterval(() => {
      refreshPendingCount();
      if (navigator.onLine && casinoRepository.getOfflinePendingCount() > 0) {
        void syncNow();
      }
    }, 15_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(interval);
    };
  }, [refreshPendingCount, syncNow]);

  return {
    isOnline,
    pendingCount,
    isSyncing,
    lastSyncInfo,
    clearSyncInfo: () => setLastSyncInfo(null),
    refreshPendingCount,
    syncNow,
  };
}
