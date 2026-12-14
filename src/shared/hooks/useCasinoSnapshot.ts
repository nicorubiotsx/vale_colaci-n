import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { casinoRepository } from '../../repositories/supabaseRepository';

export const CASINO_QUERY_KEYS = {
  snapshot: (quotaDate: string) => ['casino-snapshot', quotaDate] as const,
  reports: (startDate: string, endDate: string) =>
    ['casino-reports', startDate, endDate] as const,
};

export function useCasinoSnapshot(quotaDate: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const unsubscribe = casinoRepository.subscribeToChanges(() => {
      void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
      void queryClient.invalidateQueries({ queryKey: ['casino-reports'] });
    });
    return unsubscribe;
  }, [queryClient]);

  return useQuery({
    queryKey: CASINO_QUERY_KEYS.snapshot(quotaDate),
    queryFn: () => casinoRepository.getSnapshot(quotaDate),
    staleTime: 10_000,
  });
}
