import {
  decodeScannedQrString,
  normalizeChileanRut,
} from '../domain/qrPayload';
import type {
  Area,
  Category,
  DailyQuota,
  MealLog,
  MealType,
  QrPass,
  ScanEvaluationResult,
  UndoMealResult,
} from '../domain/schemas';
import {
  INITIAL_AREAS,
  INITIAL_CATEGORIES,
  INITIAL_PASSES,
  buildInitialQuotasForToday,
} from '../domain/seedData';
import type {
  BulkCreatePassRow,
  CasinoRepository,
  CasinoSnapshot,
  CreateAreaInput,
  CreateCategoryInput,
  CreatePassInput,
  EvaluateScanParams,
  ManualCrewConsumeParams,
  UpdatePassInput,
  UpsertQuotaInput,
} from './casinoRepository';

const STORAGE_KEY = 'cerovales_casino_db_v1';
const CHANNEL_NAME = 'cerovales_realtime_channel_v1';

interface PersistedDbState {
  categories: Category[];
  areas: Area[];
  passes: QrPass[];
  quotas: DailyQuota[];
  logs: MealLog[];
}

function loadState(): PersistedDbState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as PersistedDbState;
    }
  } catch {
    // Si está corrupto o bloqueado, inicializar semilla limpia
  }

  const seeded: PersistedDbState = {
    categories: INITIAL_CATEGORIES,
    areas: INITIAL_AREAS,
    passes: INITIAL_PASSES,
    quotas: buildInitialQuotasForToday(),
    logs: [],
  };
  saveState(seeded, false);
  return seeded;
}

const localListeners = new Set<() => void>();
const broadcastChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

if (broadcastChannel) {
  broadcastChannel.onmessage = () => {
    localListeners.forEach((listener) => listener());
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      localListeners.forEach((listener) => listener());
    }
  });
}

function saveState(state: PersistedDbState, notify = true): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (notify) {
    localListeners.forEach((listener) => listener());
    broadcastChannel?.postMessage({ ts: Date.now() });
  }
}

function createId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

export function createLocalSyncRepository(): CasinoRepository {
  return {
    mode: 'local',

    async getSnapshot(quotaDate: string): Promise<CasinoSnapshot> {
      const db = loadState();
      return {
        categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
        areas: db.areas.filter((a) => a.active),
        passes: db.passes,
        quotas: db.quotas.filter((q) => q.quotaDate === quotaDate),
        logs: db.logs
          .filter((l) => l.quotaDate === quotaDate)
          .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt)),
      };
    },

    async getLogsByDateRange(startDate: string, endDate: string) {
      const db = loadState();
      return {
        categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
        areas: db.areas,
        quotas: db.quotas.filter((q) => q.quotaDate >= startDate && q.quotaDate <= endDate),
        logs: db.logs
          .filter((l) => l.quotaDate >= startDate && l.quotaDate <= endDate)
          .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt)),
      };
    },

    async bulkUpsertQuotas(inputs: UpsertQuotaInput[]): Promise<void> {
      const db = loadState();
      const nowIso = new Date().toISOString();

      for (const item of inputs) {
        const existing = db.quotas.find(
          (q) => q.quotaDate === item.quotaDate && q.areaId === item.areaId,
        );
        if (existing) {
          existing.almuerzoLimit = Math.max(0, item.almuerzoLimit);
          existing.colacionLimit = Math.max(0, item.colacionLimit);
          existing.updatedAt = nowIso;
        } else {
          db.quotas.push({
            id: createId('q'),
            quotaDate: item.quotaDate,
            areaId: item.areaId,
            almuerzoLimit: Math.max(0, item.almuerzoLimit),
            colacionLimit: Math.max(0, item.colacionLimit),
            almuerzoUsed: 0,
            colacionUsed: 0,
            updatedAt: nowIso,
          });
        }
      }

      saveState(db);
    },

    async adjustAreaQuotaDelta(
      quotaDate: string,
      areaId: string,
      mealType: MealType,
      delta: number,
    ): Promise<DailyQuota> {
      const db = loadState();
      const nowIso = new Date().toISOString();
      let quota = db.quotas.find((q) => q.quotaDate === quotaDate && q.areaId === areaId);

      if (!quota) {
        quota = {
          id: createId('q'),
          quotaDate,
          areaId,
          almuerzoLimit: 0,
          colacionLimit: 0,
          almuerzoUsed: 0,
          colacionUsed: 0,
          updatedAt: nowIso,
        };
        db.quotas.push(quota);
      }

      if (mealType === 'almuerzo') {
        quota.almuerzoLimit = Math.max(quota.almuerzoUsed, quota.almuerzoLimit + delta);
      } else {
        quota.colacionLimit = Math.max(quota.colacionUsed, quota.colacionLimit + delta);
      }
      quota.updatedAt = nowIso;

      saveState(db);
      return quota;
    },

    async evaluateAndConsumeQr(params: EvaluateScanParams): Promise<ScanEvaluationResult> {
      const db = loadState();
      const decoded = decodeScannedQrString(params.rawQr);

      if (decoded.kind === 'INVALID') {
        return {
          status: 'REJECTED',
          reason: 'PASS_NOT_FOUND',
          title: 'QR NO RECONOCIDO',
          detail: 'El código escaneado no corresponde a un pase del casino ni a una Cédula válida.',
        };
      }

      const pass =
        decoded.kind === 'TOKEN'
          ? db.passes.find((p) => p.qrToken.toUpperCase() === decoded.token)
          : db.passes.find(
              (p) => p.rut !== null && normalizeChileanRut(p.rut) === decoded.rut,
            );

      if (!pass) {
        return {
          status: 'REJECTED',
          reason: 'PASS_NOT_FOUND',
          title:
            decoded.kind === 'RUT'
              ? `RUT ${decoded.rut} NO REGISTRADO`
              : 'PASE QR NO REGISTRADO',
          detail:
            decoded.kind === 'RUT'
              ? 'Esta cédula aún no está asignada a un área. Agrégala en la pestaña Pases QR.'
              : `No existe el token ${decoded.token} en el padrón activo.`,
        };
      }

      const area = db.areas.find((a) => a.id === pass.areaId);
      const category = db.categories.find((c) => c.id === pass.categoryId);

      if (!pass.active || !area || !category) {
        return {
          status: 'REJECTED',
          reason: 'PASS_INACTIVE',
          title: 'PASE DESHABILITADO',
          detail: `El pase de ${pass.label} se encuentra inactivo.`,
          passLabel: pass.label,
        };
      }

      // Candado 1: Si es pase individual (personal o numerado), verificar que no se haya usado hoy
      if (pass.passType !== 'supervisor') {
        const previousUse = db.logs.find(
          (l) => l.quotaDate === params.quotaDate && l.passId === pass.id,
        );
        if (previousUse) {
          const timeStr = new Date(previousUse.scannedAt).toLocaleTimeString('es-CL', {
            hour: '2-digit',
            minute: '2-digit',
          });
          return {
            status: 'REJECTED',
            reason: 'ALREADY_USED',
            title: 'QR YA UTILIZADO HOY',
            detail: `${pass.label} ya retiró ${
              previousUse.mealType === 'almuerzo' ? 'ALMUERZO' : 'COLACIÓN MEJORADA'
            } a las ${timeStr} hrs.`,
            passLabel: pass.label,
            areaName: `${category.name} · ${area.name}`,
          };
        }
      }

      const quota = db.quotas.find(
        (q) => q.quotaDate === params.quotaDate && q.areaId === area.id,
      );

      if (!quota || (quota.almuerzoLimit === 0 && quota.colacionLimit === 0)) {
        return {
          status: 'REJECTED',
          reason: 'NO_QUOTA_FOR_AREA',
          title: 'ÁREA SIN CUPO CARGADO HOY',
          detail: `${category.name} (${area.name}) no registra raciones en el Excel de hoy.`,
          passLabel: pass.label,
          areaName: `${category.name} · ${area.name}`,
        };
      }

      const almuerzoRem = Math.max(0, quota.almuerzoLimit - quota.almuerzoUsed);
      const colacionRem = Math.max(0, quota.colacionLimit - quota.colacionUsed);

      if (almuerzoRem === 0 && colacionRem === 0) {
        return {
          status: 'REJECTED',
          reason: 'QUOTA_EXHAUSTED',
          title: 'CUPO DE ÁREA AGOTADO',
          detail: `${area.name} ya consumió el 100% de sus cupos hoy (${quota.almuerzoLimit} Alm / ${quota.colacionLimit} Col).`,
          passLabel: pass.label,
          areaName: `${category.name} · ${area.name}`,
        };
      }

      // Si es QR de Capataz/Supervisor y aún no indicó cantidad de cuadrilla:
      if (pass.passType === 'supervisor' && !params.explicitQuantity) {
        return {
          status: 'NEEDS_CREW_QUANTITY',
          pass,
          area,
          category,
          almuerzoRemaining: almuerzoRem,
          colacionRemaining: colacionRem,
        };
      }

      const quantity = params.explicitQuantity ?? 1;

      // Resolver si es Almuerzo o Colación Mejorada:
      let chosenMeal: MealType | null = params.explicitMealChoice ?? null;

      if (!chosenMeal) {
        if (params.queueMode === 'almuerzo') {
          chosenMeal = 'almuerzo';
        } else if (params.queueMode === 'colacion') {
          chosenMeal = 'colacion';
        } else if (almuerzoRem > 0 && colacionRem === 0) {
          chosenMeal = 'almuerzo';
        } else if (colacionRem > 0 && almuerzoRem === 0) {
          chosenMeal = 'colacion';
        } else {
          // El área tiene saldo disponible en AMBOS (ej. Oficina: 10 Almuerzos y 12 Colaciones)
          return {
            status: 'NEEDS_MEAL_CHOICE',
            pass,
            area,
            category,
            almuerzoRemaining: almuerzoRem,
            colacionRemaining: colacionRem,
          };
        }
      }

      // Candado 2: Validar saldo suficiente en el tipo elegido
      if (chosenMeal === 'almuerzo') {
        if (almuerzoRem < quantity) {
          return {
            status: 'REJECTED',
            reason: 'QUOTA_EXHAUSTED',
            title: 'SIN CUPO DE ALMUERZO',
            detail: `${area.name} tiene ${almuerzoRem} almuerzos disponibles (${quota.almuerzoUsed}/${quota.almuerzoLimit} usados).`,
            passLabel: pass.label,
            areaName: `${category.name} · ${area.name}`,
          };
        }
        quota.almuerzoUsed += quantity;
      } else {
        if (colacionRem < quantity) {
          return {
            status: 'REJECTED',
            reason: 'QUOTA_EXHAUSTED',
            title: 'SIN CUPO DE COLACIÓN MEJORADA',
            detail: `${area.name} tiene ${colacionRem} colaciones disponibles (${quota.colacionUsed}/${quota.colacionLimit} usadas).`,
            passLabel: pass.label,
            areaName: `${category.name} · ${area.name}`,
          };
        }
        quota.colacionUsed += quantity;
      }

      const nowIso = new Date().toISOString();
      quota.updatedAt = nowIso;

      const newLog: MealLog = {
        id: createId('log'),
        quotaDate: params.quotaDate,
        scannedAt: nowIso,
        areaId: area.id,
        passId: pass.id,
        passLabel: quantity > 1 ? `${pass.label} (x${quantity})` : pass.label,
        mealType: chosenMeal,
        quantity,
        notes: decoded.kind === 'RUT' ? 'Validado con QR Cédula' : null,
      };

      db.logs.push(newLog);
      saveState(db);

      const remainingAfter =
        chosenMeal === 'almuerzo'
          ? quota.almuerzoLimit - quota.almuerzoUsed
          : quota.colacionLimit - quota.colacionUsed;

      return {
        status: 'APPROVED',
        mealType: chosenMeal,
        passLabel: newLog.passLabel,
        areaName: area.name,
        categoryName: category.name,
        categoryColor: category.color,
        remainingInArea: remainingAfter,
        log: newLog,
      };
    },

    async consumeCrewBatch(params: ManualCrewConsumeParams): Promise<ScanEvaluationResult> {
      const db = loadState();
      const area = db.areas.find((a) => a.id === params.areaId);
      const category = area ? db.categories.find((c) => c.id === area.categoryId) : undefined;

      if (!area || !category) {
        return {
          status: 'REJECTED',
          reason: 'NO_QUOTA_FOR_AREA',
          title: 'ÁREA INVÁLIDA',
          detail: 'No se encontró el área seleccionada.',
        };
      }

      const quota = db.quotas.find(
        (q) => q.quotaDate === params.quotaDate && q.areaId === area.id,
      );

      if (!quota) {
        return {
          status: 'REJECTED',
          reason: 'NO_QUOTA_FOR_AREA',
          title: 'ÁREA SIN CUPO HOY',
          detail: `${area.name} no tiene cupos cargados para hoy.`,
        };
      }

      const available =
        params.mealType === 'almuerzo'
          ? quota.almuerzoLimit - quota.almuerzoUsed
          : quota.colacionLimit - quota.colacionUsed;

      if (available < params.quantity) {
        return {
          status: 'REJECTED',
          reason: 'QUOTA_EXHAUSTED',
          title: 'SALDO INSUFICIENTE EN ÁREA',
          detail: `Solo quedan ${available} cupos disponibles en ${area.name} para ${
            params.mealType === 'almuerzo' ? 'Almuerzo' : 'Colación Mejorada'
          }.`,
        };
      }

      const nowIso = new Date().toISOString();
      if (params.mealType === 'almuerzo') {
        quota.almuerzoUsed += params.quantity;
      } else {
        quota.colacionUsed += params.quantity;
      }
      quota.updatedAt = nowIso;

      const log: MealLog = {
        id: createId('log'),
        quotaDate: params.quotaDate,
        scannedAt: nowIso,
        areaId: area.id,
        passId: null,
        passLabel:
          params.quantity > 1
            ? `${params.responsibleLabel} (Cuadrilla x${params.quantity})`
            : params.responsibleLabel,
        mealType: params.mealType,
        quantity: params.quantity,
        notes: params.notes ?? 'Registro manual / cuadrilla en puerta',
      };

      db.logs.push(log);
      saveState(db);

      return {
        status: 'APPROVED',
        mealType: params.mealType,
        passLabel: log.passLabel,
        areaName: area.name,
        categoryName: category.name,
        categoryColor: category.color,
        remainingInArea: available - params.quantity,
        log,
      };
    },

    async undoMealLog(logId: string): Promise<UndoMealResult> {
      const db = loadState();
      const idx = db.logs.findIndex((l) => l.id === logId);
      if (idx === -1) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          message: 'El registro ya fue eliminado o no existe.',
        };
      }
      const log = db.logs[idx]!;
      const quota = db.quotas.find(
        (q) => q.quotaDate === log.quotaDate && q.areaId === log.areaId,
      );
      if (quota) {
        if (log.mealType === 'almuerzo') {
          quota.almuerzoUsed = Math.max(0, quota.almuerzoUsed - log.quantity);
        } else {
          quota.colacionUsed = Math.max(0, quota.colacionUsed - log.quantity);
        }
        quota.updatedAt = new Date().toISOString();
      }
      db.logs.splice(idx, 1);
      saveState(db);
      return {
        ok: true,
        mealType: log.mealType,
        quantity: log.quantity,
        passLabel: log.passLabel,
      };
    },

    async createPass(input: CreatePassInput): Promise<QrPass> {
      const db = loadState();
      const area = db.areas.find((a) => a.id === input.areaId);
      const areaPrefix = area?.code ?? 'CAS';
      const seq = String(db.passes.filter((p) => p.areaId === input.areaId).length + 1).padStart(
        3,
        '0',
      );
      const qrToken = (input.customToken ?? `${areaPrefix}-${seq}`).toUpperCase();
      const cleanRut = input.rut ? normalizeChileanRut(input.rut) : null;

      const newPass: QrPass = {
        id: createId('pass'),
        qrToken,
        categoryId: input.categoryId,
        areaId: input.areaId,
        label: input.label.trim(),
        rut: cleanRut,
        passType: input.passType,
        defaultMeal: input.defaultMeal,
        active: true,
      };

      db.passes.push(newPass);
      saveState(db);
      return newPass;
    },

    async updatePass(input: UpdatePassInput): Promise<QrPass> {
      const db = loadState();
      const existing = db.passes.find((p) => p.id === input.passId);
      if (!existing) {
        throw new Error('El pase que intentas editar no existe.');
      }
      existing.categoryId = input.categoryId;
      existing.areaId = input.areaId;
      existing.label = input.label.trim();
      existing.rut = input.rut ? normalizeChileanRut(input.rut) : null;
      existing.passType = input.passType;
      existing.defaultMeal = input.defaultMeal;
      saveState(db);
      return { ...existing };
    },

    async bulkCreatePasses(rows: BulkCreatePassRow[]): Promise<QrPass[]> {
      const db = loadState();
      const created: QrPass[] = [];
      for (const row of rows) {
        const area = db.areas.find((a) => a.id === row.areaId);
        const prefix = area?.code ?? 'CAS';
        const seq = String(
          db.passes.filter((p) => p.areaId === row.areaId).length + 1,
        ).padStart(3, '0');
        const pass: QrPass = {
          id: createId('pass'),
          qrToken: `${prefix}-${seq}`.toUpperCase(),
          categoryId: row.categoryId,
          areaId: row.areaId,
          label: row.label.trim(),
          rut: row.rut ? normalizeChileanRut(row.rut) : null,
          passType: row.passType,
          defaultMeal: row.defaultMeal,
          active: true,
        };
        db.passes.push(pass);
        created.push(pass);
      }
      saveState(db);
      return created;
    },

    async bulkCreateNumberedPasses(
      categoryId: string,
      areaId: string,
      areaCode: string,
      count: number,
      defaultMeal: MealType | null,
    ): Promise<QrPass[]> {
      const db = loadState();
      const existingInArea = db.passes.filter(
        (p) => p.areaId === areaId && p.passType === 'numbered',
      ).length;
      const created: QrPass[] = [];

      for (let i = 1; i <= count; i++) {
        const num = existingInArea + i;
        const numStr = String(num).padStart(2, '0');
        const qrToken = `${areaCode.toUpperCase()}-N${numStr}`;
        const pass: QrPass = {
          id: createId('pass'),
          qrToken,
          categoryId,
          areaId,
          label: `Pase #${numStr}`,
          rut: null,
          passType: 'numbered',
          defaultMeal,
          active: true,
        };
        db.passes.push(pass);
        created.push(pass);
      }

      saveState(db);
      return created;
    },

    async togglePassActive(passId: string, active: boolean): Promise<void> {
      const db = loadState();
      const pass = db.passes.find((p) => p.id === passId);
      if (pass) {
        pass.active = active;
        saveState(db);
      }
    },

    async createCategory(input: CreateCategoryInput): Promise<Category> {
      const db = loadState();
      const newCat: Category = {
        id: createId('cat'),
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        color: input.color,
        sortOrder: db.categories.length + 1,
      };
      db.categories.push(newCat);
      saveState(db);
      return newCat;
    },

    async createArea(input: CreateAreaInput): Promise<Area> {
      const db = loadState();
      const newArea: Area = {
        id: createId('area'),
        categoryId: input.categoryId,
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        active: true,
      };
      db.areas.push(newArea);
      saveState(db);
      return newArea;
    },

    subscribeToChanges(onChange: () => void): () => void {
      localListeners.add(onChange);
      return () => {
        localListeners.delete(onChange);
      };
    },

    getOfflinePendingCount(): number {
      return 0;
    },

    async flushOfflineQueue(): Promise<{ synced: number; failed: number }> {
      return { synced: 0, failed: 0 };
    },
  };
}
