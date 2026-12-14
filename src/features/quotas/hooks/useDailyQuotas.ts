import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { MealType } from '../../../domain/schemas';
import type { UpsertQuotaInput } from '../../../repositories/casinoRepository';
import { casinoRepository } from '../../../repositories/supabaseRepository';

export function useQuotaMutations() {
  const queryClient = useQueryClient();

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
    void queryClient.invalidateQueries({ queryKey: ['casino-reports'] });
  };

  const bulkPublishQuotas = useMutation({
    mutationFn: (inputs: UpsertQuotaInput[]) => casinoRepository.bulkUpsertQuotas(inputs),
    onSuccess: invalidateAll,
  });

  const adjustQuotaDelta = useMutation({
    mutationFn: (params: {
      quotaDate: string;
      areaId: string;
      mealType: MealType;
      delta: number;
    }) =>
      casinoRepository.adjustAreaQuotaDelta(
        params.quotaDate,
        params.areaId,
        params.mealType,
        params.delta,
      ),
    onSuccess: invalidateAll,
  });

  return {
    bulkPublishQuotas,
    adjustQuotaDelta,
  };
}
