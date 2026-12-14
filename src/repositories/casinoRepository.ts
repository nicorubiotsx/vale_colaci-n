import type {
  Area,
  Category,
  DailyQuota,
  MealLog,
  MealType,
  PassType,
  QrPass,
  ScanEvaluationResult,
  UndoMealResult,
} from '../domain/schemas';

export type QueueMode = 'auto' | 'almuerzo' | 'colacion';

export interface UpsertQuotaInput {
  readonly quotaDate: string;
  readonly areaId: string;
  readonly almuerzoLimit: number;
  readonly colacionLimit: number;
}

export interface CreatePassInput {
  readonly categoryId: string;
  readonly areaId: string;
  readonly label: string;
  readonly rut: string | null;
  readonly passType: PassType;
  readonly defaultMeal: MealType | null;
  readonly customToken?: string;
}

export interface UpdatePassInput {
  readonly passId: string;
  readonly categoryId: string;
  readonly areaId: string;
  readonly label: string;
  readonly rut: string | null;
  readonly passType: PassType;
  readonly defaultMeal: MealType | null;
}

export interface BulkCreatePassRow {
  readonly categoryId: string;
  readonly areaId: string;
  readonly label: string;
  readonly rut: string | null;
  readonly passType: PassType;
  readonly defaultMeal: MealType | null;
}

export interface CreateAreaInput {
  readonly categoryId: string;
  readonly name: string;
  readonly code: string;
}

export interface CreateCategoryInput {
  readonly name: string;
  readonly code: string;
  readonly color: string;
}

export interface EvaluateScanParams {
  readonly rawQr: string;
  readonly quotaDate: string;
  readonly queueMode: QueueMode;
  readonly explicitMealChoice?: MealType;
  readonly explicitQuantity?: number;
}

export interface ManualCrewConsumeParams {
  readonly quotaDate: string;
  readonly areaId: string;
  readonly mealType: MealType;
  readonly quantity: number;
  readonly responsibleLabel: string;
  readonly notes?: string;
}

export interface CasinoSnapshot {
  readonly categories: Category[];
  readonly areas: Area[];
  readonly passes: QrPass[];
  readonly quotas: DailyQuota[];
  readonly logs: MealLog[];
}

export interface CasinoRepository {
  readonly mode: 'supabase' | 'local';
  getSnapshot(quotaDate: string): Promise<CasinoSnapshot>;
  getLogsByDateRange(startDate: string, endDate: string): Promise<{
    logs: MealLog[];
    quotas: DailyQuota[];
    categories: Category[];
    areas: Area[];
  }>;
  bulkUpsertQuotas(inputs: UpsertQuotaInput[]): Promise<void>;
  adjustAreaQuotaDelta(
    quotaDate: string,
    areaId: string,
    mealType: MealType,
    delta: number,
  ): Promise<DailyQuota>;
  evaluateAndConsumeQr(params: EvaluateScanParams): Promise<ScanEvaluationResult>;
  consumeCrewBatch(params: ManualCrewConsumeParams): Promise<ScanEvaluationResult>;
  undoMealLog(logId: string): Promise<UndoMealResult>;
  createPass(input: CreatePassInput): Promise<QrPass>;
  updatePass(input: UpdatePassInput): Promise<QrPass>;
  bulkCreatePasses(rows: BulkCreatePassRow[]): Promise<QrPass[]>;
  bulkCreateNumberedPasses(
    categoryId: string,
    areaId: string,
    areaCode: string,
    count: number,
    defaultMeal: MealType | null,
  ): Promise<QrPass[]>;
  togglePassActive(passId: string, active: boolean): Promise<void>;
  createCategory(input: CreateCategoryInput): Promise<Category>;
  createArea(input: CreateAreaInput): Promise<Area>;
  subscribeToChanges(onChange: () => void): () => void;
  getOfflinePendingCount(): number;
  flushOfflineQueue(): Promise<{ synced: number; failed: number }>;
}
