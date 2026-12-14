import { z } from 'zod';

export const MealTypeSchema = z.enum(['almuerzo', 'colacion']);
export type MealType = z.infer<typeof MealTypeSchema>;

export const PassTypeSchema = z.enum(['personal', 'numbered', 'supervisor']);
export type PassType = z.infer<typeof PassTypeSchema>;

export const CategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1, 'El nombre de la categoría es obligatorio'),
  code: z.string().min(2).max(10),
  color: z.string().min(4),
  sortOrder: z.number().int(),
});
export type Category = z.infer<typeof CategorySchema>;

export const AreaSchema = z.object({
  id: z.string().min(1),
  categoryId: z.string().min(1),
  name: z.string().min(1, 'El nombre del área es obligatorio'),
  code: z.string().min(2).max(12),
  active: z.boolean(),
});
export type Area = z.infer<typeof AreaSchema>;

export const QrPassSchema = z.object({
  id: z.string().min(1),
  qrToken: z.string().min(3),
  categoryId: z.string().min(1),
  areaId: z.string().min(1),
  label: z.string().min(1),
  rut: z.string().nullable(),
  passType: PassTypeSchema,
  defaultMeal: MealTypeSchema.nullable(),
  active: z.boolean(),
});
export type QrPass = z.infer<typeof QrPassSchema>;

export const DailyQuotaSchema = z.object({
  id: z.string().min(1),
  quotaDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  areaId: z.string().min(1),
  almuerzoLimit: z.number().int().nonnegative(),
  colacionLimit: z.number().int().nonnegative(),
  almuerzoUsed: z.number().int().nonnegative(),
  colacionUsed: z.number().int().nonnegative(),
  updatedAt: z.string(),
});
export type DailyQuota = z.infer<typeof DailyQuotaSchema>;

export const MealLogSchema = z.object({
  id: z.string().min(1),
  quotaDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scannedAt: z.string(),
  areaId: z.string().min(1),
  passId: z.string().nullable(),
  passLabel: z.string().min(1),
  mealType: MealTypeSchema,
  quantity: z.number().int().min(1),
  notes: z.string().nullable(),
});
export type MealLog = z.infer<typeof MealLogSchema>;

export const ExcelRowImportSchema = z.object({
  rawCategory: z.string(),
  rawArea: z.string().min(1),
  matchedAreaId: z.string().nullable(),
  matchedCategoryId: z.string().nullable(),
  almuerzos: z.number().int().nonnegative(),
  colaciones: z.number().int().nonnegative(),
});
export type ExcelRowImport = z.infer<typeof ExcelRowImportSchema>;

export interface AreaWithQuotaView {
  readonly area: Area;
  readonly category: Category;
  readonly quota: DailyQuota;
}

export type ScanRejectionReason =
  | 'PASS_NOT_FOUND'
  | 'PASS_INACTIVE'
  | 'ALREADY_USED'
  | 'NO_QUOTA_FOR_AREA'
  | 'QUOTA_EXHAUSTED';

export type ScanEvaluationResult =
  | {
      readonly status: 'APPROVED';
      readonly mealType: MealType;
      readonly passLabel: string;
      readonly areaName: string;
      readonly categoryName: string;
      readonly categoryColor: string;
      readonly remainingInArea: number;
      readonly log: MealLog;
      readonly offlineQueued?: boolean;
    }
  | {
      readonly status: 'NEEDS_MEAL_CHOICE';
      readonly pass: QrPass;
      readonly area: Area;
      readonly category: Category;
      readonly almuerzoRemaining: number;
      readonly colacionRemaining: number;
    }
  | {
      readonly status: 'NEEDS_CREW_QUANTITY';
      readonly pass: QrPass;
      readonly area: Area;
      readonly category: Category;
      readonly almuerzoRemaining: number;
      readonly colacionRemaining: number;
    }
  | {
      readonly status: 'REJECTED';
      readonly reason: ScanRejectionReason;
      readonly title: string;
      readonly detail: string;
      readonly passLabel?: string;
      readonly areaName?: string;
    };

export type UndoMealResult =
  | {
      readonly ok: true;
      readonly mealType: MealType;
      readonly quantity: number;
      readonly passLabel: string;
    }
  | {
      readonly ok: false;
      readonly code: 'FORBIDDEN' | 'NOT_FOUND' | 'WINDOW_EXPIRED' | 'ERROR';
      readonly message: string;
    };

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
