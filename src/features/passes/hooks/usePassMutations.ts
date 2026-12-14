import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { MealType } from '../../../domain/schemas';
import type {
  CreateAreaInput,
  CreateCategoryInput,
  CreatePassInput,
} from '../../../repositories/casinoRepository';
import { casinoRepository } from '../../../repositories/supabaseRepository';

export function usePassMutations() {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
  };

  const createPass = useMutation({
    mutationFn: (input: CreatePassInput) => casinoRepository.createPass(input),
    onSuccess: invalidate,
  });

  const bulkCreateNumbered = useMutation({
    mutationFn: (params: {
      categoryId: string;
      areaId: string;
      areaCode: string;
      count: number;
      defaultMeal: MealType | null;
    }) =>
      casinoRepository.bulkCreateNumberedPasses(
        params.categoryId,
        params.areaId,
        params.areaCode,
        params.count,
        params.defaultMeal,
      ),
    onSuccess: invalidate,
  });

  const toggleActive = useMutation({
    mutationFn: (params: { passId: string; active: boolean }) =>
      casinoRepository.togglePassActive(params.passId, params.active),
    onSuccess: invalidate,
  });

  const createCategory = useMutation({
    mutationFn: (input: CreateCategoryInput) => casinoRepository.createCategory(input),
    onSuccess: invalidate,
  });

  const createArea = useMutation({
    mutationFn: (input: CreateAreaInput) => casinoRepository.createArea(input),
    onSuccess: invalidate,
  });

  return {
    createPass,
    bulkCreateNumbered,
    toggleActive,
    createCategory,
    createArea,
  };
}
