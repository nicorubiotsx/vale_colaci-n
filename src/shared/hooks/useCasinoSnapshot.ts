import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { casinoRepository } from '../../repositories/supabaseRepository';

export const CASINO_QUERY_KEYS = {
  snapshot: (quotaDate: string) => ['casino-snapshot', quotaDate] as const,
  reports: (startDate: string, endDate: string) =>
    ['casino-reports', startDate, endDate] as const,
};

export function useCasinoSnapshot(quotaDate: string, enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const unsubscribe = casinoRepository.subscribeToChanges(() => {
      void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
      void queryClient.invalidateQueries({ queryKey: ['casino-reports'] });
    });
    return unsubscribe;
  }, [queryClient, enabled]);

  return useQuery({
    queryKey: CASINO_QUERY_KEYS.snapshot(quotaDate),
    queryFn: () => casinoRepository.getSnapshot(quotaDate),
    enabled,
    staleTime: 10_000,
  });
}
