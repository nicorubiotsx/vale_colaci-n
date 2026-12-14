import { decodeScannedQrString } from '../../../domain/qrPayload';
import type {
  MealLog,
  MealType,
  ScanEvaluationResult,
} from '../../../domain/schemas';
import type {
  CasinoSnapshot,
  EvaluateScanParams,
  ManualCrewConsumeParams,
} from '../../../repositories/casinoRepository';

const OFFLINE_SNAPSHOT_KEY = 'cerovales_offline_snapshot_v1';
const OFFLINE_OUTBOX_KEY = 'cerovales_offline_outbox_v1';

interface CachedSnapshotPayload {
  quotaDate: string;
  cachedAt: string;
  snapshot: CasinoSnapshot;
}

export interface OfflineOutboxItem {
  id: string;
  tempLogId: string;
  createdAt: string;
  quotaDate: string;
  areaId: string;
  passId: string | null;
  passLabel: string;
  mealType: MealType;
  quantity: number;
  notes: string | null;
}

function makeTempId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export function isOfflineLogId(logId: string): boolean {
  return logId.startsWith('offline-');
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  if (!err) return false;
  const message =
    typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : String(err);
  const name =
    typeof err === 'object' && 'name' in err && typeof err.name === 'string' ? err.name : '';

  return (
    name === 'TypeError' ||
    /failed to fetch|networkerror|load failed|network request failed|err_internet_disconnected|timed out|timeout|offline/i.test(
      message,
    )
  );
}

export function saveOfflineSnapshot(quotaDate: string, snapshot: CasinoSnapshot): void {
  try {
    const payload: CachedSnapshotPayload = {
      quotaDate,
      cachedAt: new Date().toISOString(),
      snapshot,
    };
    localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(payload));
  } catch {
    // Ignorar error de cuota de almacenamiento
  }
}

export function loadOfflineSnapshot(quotaDate: string): CasinoSnapshot | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSnapshotPayload;
    if (parsed.quotaDate !== quotaDate) return null;
    return parsed.snapshot;
  } catch {
    return null;
  }
}

export function loadOutbox(): OfflineOutboxItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineOutboxItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOutbox(items: OfflineOutboxItem[]): void {
  try {
    localStorage.setItem(OFFLINE_OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // Ignorar error de almacenamiento
  }
}

export function getOutboxCount(): number {
  return loadOutbox().length;
}

export function enqueueOutboxItem(item: OfflineOutboxItem): void {
  const items = loadOutbox();
  items.push(item);
  saveOutbox(items);
}

export function removePendingByLogId(logId: string): OfflineOutboxItem | null {
  const items = loadOutbox();
  const idx = items.findIndex((i) => i.tempLogId === logId);
  if (idx === -1) return null;
  const [removed] = items.splice(idx, 1);
  saveOutbox(items);
  return removed ?? null;
}

/**
 * Superpone los consumos pendientes de sincronización sobre el snapshot en memoria
 * para que los cupos restantes y el historial muestren los escaneos offline al instante.
 */
export function applyOutboxToSnapshot(
  snapshot: CasinoSnapshot,
  quotaDate: string,
): CasinoSnapshot {
  const pendingForDate = loadOutbox().filter((i) => i.quotaDate === quotaDate);
  if (pendingForDate.length === 0) return snapshot;

  const quotas = snapshot.quotas.map((q) => ({ ...q }));
  const extraLogs: MealLog[] = [];

  for (const item of pendingForDate) {
    const quota = quotas.find((q) => q.areaId === item.areaId);
    if (quota) {
      if (item.mealType === 'almuerzo') {
        quota.almuerzoUsed += item.quantity;
      } else {
        quota.colacionUsed += item.quantity;
      }
      quota.updatedAt = item.createdAt;
    }

    extraLogs.push({
      id: item.tempLogId,
      quotaDate: item.quotaDate,
      scannedAt: item.createdAt,
      areaId: item.areaId,
      passId: item.passId,
      passLabel: item.passLabel,
      mealType: item.mealType,
      quantity: item.quantity,
      notes: item.notes ?? 'Pendiente de sincronizar (Offline)',
    });
  }

  return {
    ...snapshot,
    quotas,
    logs: [...extraLogs.reverse(), ...snapshot.logs].sort((a, b) =>
      b.scannedAt.localeCompare(a.scannedAt),
    ),
  };
}

export function evaluateQrOffline(params: EvaluateScanParams): ScanEvaluationResult {
  const cached = loadOfflineSnapshot(params.quotaDate);
  if (!cached) {
    return {
      status: 'REJECTED',
      reason: 'NO_QUOTA_FOR_AREA',
      title: 'MODO OFFLINE SIN CACHÉ',
      detail: 'Conéctate brevemente al inicio del turno para descargar los cupos y pases del día.',
    };
  }

  const snapshot = applyOutboxToSnapshot(cached, params.quotaDate);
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
      ? snapshot.passes.find((p) => p.qrToken.toUpperCase() === decoded.token.toUpperCase())
      : snapshot.passes.find((p) => p.rut === decoded.rut);

  if (!pass) {
    return {
      status: 'REJECTED',
      reason: 'PASS_NOT_FOUND',
      title: decoded.kind === 'RUT' ? `RUT ${decoded.rut} NO REGISTRADO` : 'PASE QR NO REGISTRADO',
      detail: 'Este trabajador o tarjeta no figura en la caché local de pases.',
    };
  }

  const area = snapshot.areas.find((a) => a.id === pass.areaId);
  const category = snapshot.categories.find((c) => c.id === pass.categoryId);

  if (!pass.active || !area || !area.active || !category) {
    return {
      status: 'REJECTED',
      reason: 'PASS_INACTIVE',
      title: 'PASE DESHABILITADO',
      detail: `El pase ${pass.label} está inactivo o su área fue deshabilitada.`,
    };
  }

  const quota = snapshot.quotas.find((q) => q.areaId === area.id);
  if (!quota || (quota.almuerzoLimit === 0 && quota.colacionLimit === 0)) {
    return {
      status: 'REJECTED',
      reason: 'NO_QUOTA_FOR_AREA',
      title: 'ÁREA SIN CUPO CARGADO HOY',
      detail: `${category.name} (${area.name}) no tiene cupos asignados para hoy.`,
    };
  }

  const almRemaining = Math.max(0, quota.almuerzoLimit - quota.almuerzoUsed);
  const colRemaining = Math.max(0, quota.colacionLimit - quota.colacionUsed);

  if (pass.passType === 'supervisor' && !params.explicitQuantity) {
    return {
      status: 'NEEDS_CREW_QUANTITY',
      pass,
      area,
      category,
      almuerzoRemaining: almRemaining,
      colacionRemaining: colRemaining,
    };
  }

  if (pass.passType !== 'supervisor') {
    const existingLog = snapshot.logs.find(
      (l) => l.passId === pass.id && l.quantity === 1,
    );
    if (existingLog) {
      const timeStr = new Date(existingLog.scannedAt).toLocaleTimeString('es-CL', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return {
        status: 'REJECTED',
        reason: 'ALREADY_USED',
        title: 'QR YA UTILIZADO HOY',
        detail: `${pass.label} ya registró consumo a las ${timeStr} hrs.`,
        passLabel: pass.label,
        areaName: `${category.name} · ${area.name}`,
      };
    }
  }

  let chosenMeal: MealType | null = params.explicitMealChoice ?? null;
  if (!chosenMeal) {
    if (params.queueMode === 'almuerzo') chosenMeal = 'almuerzo';
    else if (params.queueMode === 'colacion') chosenMeal = 'colacion';
    else if (almRemaining > 0 && colRemaining === 0) chosenMeal = 'almuerzo';
    else if (colRemaining > 0 && almRemaining === 0) chosenMeal = 'colacion';
    else if (almRemaining > 0 && colRemaining > 0) {
      return {
        status: 'NEEDS_MEAL_CHOICE',
        pass,
        area,
        category,
        almuerzoRemaining: almRemaining,
        colacionRemaining: colRemaining,
      };
    } else {
      return {
        status: 'REJECTED',
        reason: 'QUOTA_EXHAUSTED',
        title: 'CUPO DE ÁREA AGOTADO',
        detail: `${area.name} ya utilizó sus cupos del día.`,
        passLabel: pass.label,
        areaName: `${category.name} · ${area.name}`,
      };
    }
  }

  const quantity = params.explicitQuantity ?? 1;
  const available = chosenMeal === 'almuerzo' ? almRemaining : colRemaining;
  if (available < quantity) {
    return {
      status: 'REJECTED',
      reason: 'QUOTA_EXHAUSTED',
      title: 'CUPO AGOTADO',
      detail: `No queda saldo suficiente de ${
        chosenMeal === 'almuerzo' ? 'Almuerzo' : 'Colación Mejorada'
      } en ${area.name}.`,
      passLabel: pass.label,
      areaName: `${category.name} · ${area.name}`,
    };
  }

  const createdAt = new Date().toISOString();
  const tempLogId = makeTempId('offline');
  const passLabel = quantity > 1 ? `${pass.label} (x${quantity})` : pass.label;
  const notes =
    decoded.kind === 'RUT'
      ? 'Validado con QR Cédula [Offline]'
      : 'Escaneo offline · Pendiente sync';

  enqueueOutboxItem({
    id: makeTempId('outbox'),
    tempLogId,
    createdAt,
    quotaDate: params.quotaDate,
    areaId: area.id,
    passId: pass.passType === 'supervisor' ? null : pass.id,
    passLabel,
    mealType: chosenMeal,
    quantity,
    notes,
  });

  const log: MealLog = {
    id: tempLogId,
    quotaDate: params.quotaDate,
    scannedAt: createdAt,
    areaId: area.id,
    passId: pass.id,
    passLabel,
    mealType: chosenMeal,
    quantity,
    notes,
  };

  return {
    status: 'APPROVED',
    mealType: chosenMeal,
    passLabel,
    areaName: area.name,
    categoryName: category.name,
    categoryColor: category.color,
    remainingInArea: available - quantity,
    log,
    offlineQueued: true,
  };
}

export function consumeCrewOffline(params: ManualCrewConsumeParams): ScanEvaluationResult {
  const cached = loadOfflineSnapshot(params.quotaDate);
  if (!cached) {
    return {
      status: 'REJECTED',
      reason: 'NO_QUOTA_FOR_AREA',
      title: 'MODO OFFLINE SIN CACHÉ',
      detail: 'Conéctate brevemente al inicio del turno para descargar los cupos del día.',
    };
  }

  const snapshot = applyOutboxToSnapshot(cached, params.quotaDate);
  const area = snapshot.areas.find((a) => a.id === params.areaId);
  const category = area ? snapshot.categories.find((c) => c.id === area.categoryId) : undefined;
  if (!area || !category) {
    return {
      status: 'REJECTED',
      reason: 'NO_QUOTA_FOR_AREA',
      title: 'ÁREA INVÁLIDA',
      detail: 'No se encontró el área seleccionada.',
    };
  }

  const quota = snapshot.quotas.find((q) => q.areaId === area.id);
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
      detail: `Solo quedan ${available} cupos disponibles en ${area.name}.`,
    };
  }

  const createdAt = new Date().toISOString();
  const tempLogId = makeTempId('offline');
  const passLabel =
    params.quantity > 1
      ? `${params.responsibleLabel} (Cuadrilla x${params.quantity})`
      : params.responsibleLabel;
  const notes = params.notes ?? 'Cuadrilla offline · Pendiente sync';

  enqueueOutboxItem({
    id: makeTempId('outbox'),
    tempLogId,
    createdAt,
    quotaDate: params.quotaDate,
    areaId: area.id,
    passId: null,
    passLabel,
    mealType: params.mealType,
    quantity: params.quantity,
    notes,
  });

  const log: MealLog = {
    id: tempLogId,
    quotaDate: params.quotaDate,
    scannedAt: createdAt,
    areaId: area.id,
    passId: null,
    passLabel,
    mealType: params.mealType,
    quantity: params.quantity,
    notes,
  };

  return {
    status: 'APPROVED',
    mealType: params.mealType,
    passLabel,
    areaName: area.name,
    categoryName: category.name,
    categoryColor: category.color,
    remainingInArea: available - params.quantity,
    log,
    offlineQueued: true,
  };
}
