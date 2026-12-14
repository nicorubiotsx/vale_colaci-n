import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { envConfig } from '../config/env';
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
} from '../domain/schemas';
import type {
  CasinoRepository,
  CasinoSnapshot,
  CreateAreaInput,
  CreateCategoryInput,
  CreatePassInput,
  EvaluateScanParams,
  ManualCrewConsumeParams,
  UpsertQuotaInput,
} from './casinoRepository';
import { createLocalSyncRepository } from './localSyncRepository';

interface DbCategoryRow {
  id: string;
  name: string;
  code: string;
  color: string;
  sort_order: number;
}

interface DbAreaRow {
  id: string;
  category_id: string;
  name: string;
  code: string;
  active: boolean;
}

interface DbPassRow {
  id: string;
  qr_token: string;
  category_id: string;
  area_id: string;
  label: string;
  rut: string | null;
  pass_type: 'personal' | 'numbered' | 'supervisor';
  default_meal: 'almuerzo' | 'colacion' | null;
  active: boolean;
}

interface DbQuotaRow {
  id: string;
  quota_date: string;
  area_id: string;
  almuerzo_limit: number;
  colacion_limit: number;
  almuerzo_used: number;
  colacion_used: number;
  updated_at: string;
}

interface DbLogRow {
  id: string;
  quota_date: string;
  scanned_at: string;
  area_id: string;
  pass_id: string | null;
  pass_label: string;
  meal_type: 'almuerzo' | 'colacion';
  quantity: number;
  notes: string | null;
}

function mapCategory(r: DbCategoryRow): Category {
  return {
    id: r.id,
    name: r.name,
    code: r.code,
    color: r.color,
    sortOrder: r.sort_order,
  };
}

function mapArea(r: DbAreaRow): Area {
  return {
    id: r.id,
    categoryId: r.category_id,
    name: r.name,
    code: r.code,
    active: r.active,
  };
}

function mapPass(r: DbPassRow): QrPass {
  return {
    id: r.id,
    qrToken: r.qr_token,
    categoryId: r.category_id,
    areaId: r.area_id,
    label: r.label,
    rut: r.rut,
    passType: r.pass_type,
    defaultMeal: r.default_meal,
    active: r.active,
  };
}

function mapQuota(r: DbQuotaRow): DailyQuota {
  return {
    id: r.id,
    quotaDate: r.quota_date,
    areaId: r.area_id,
    almuerzoLimit: r.almuerzo_limit,
    colacionLimit: r.colacion_limit,
    almuerzoUsed: r.almuerzo_used,
    colacionUsed: r.colacion_used,
    updatedAt: r.updated_at,
  };
}

function mapLog(r: DbLogRow): MealLog {
  return {
    id: r.id,
    quotaDate: r.quota_date,
    scannedAt: r.scanned_at,
    areaId: r.area_id,
    passId: r.pass_id,
    passLabel: r.pass_label,
    mealType: r.meal_type,
    quantity: r.quantity,
    notes: r.notes,
  };
}

export function createSupabaseCasinoRepository(client: SupabaseClient): CasinoRepository {
  return {
    mode: 'supabase',

    async getSnapshot(quotaDate: string): Promise<CasinoSnapshot> {
      const [catsRes, areasRes, passesRes, quotasRes, logsRes] = await Promise.all([
        client.from('categories').select('*').order('sort_order', { ascending: true }),
        client.from('areas').select('*').eq('active', true).order('name', { ascending: true }),
        client.from('qr_passes').select('*').order('created_at', { ascending: true }),
        client.from('daily_quotas').select('*').eq('quota_date', quotaDate),
        client
          .from('meal_logs')
          .select('*')
          .eq('quota_date', quotaDate)
          .order('scanned_at', { ascending: false }),
      ]);

      if (catsRes.error) throw catsRes.error;
      if (areasRes.error) throw areasRes.error;
      if (passesRes.error) throw passesRes.error;
      if (quotasRes.error) throw quotasRes.error;
      if (logsRes.error) throw logsRes.error;

      return {
        categories: (catsRes.data as DbCategoryRow[]).map(mapCategory),
        areas: (areasRes.data as DbAreaRow[]).map(mapArea),
        passes: (passesRes.data as DbPassRow[]).map(mapPass),
        quotas: (quotasRes.data as DbQuotaRow[]).map(mapQuota),
        logs: (logsRes.data as DbLogRow[]).map(mapLog),
      };
    },

    async getLogsByDateRange(startDate: string, endDate: string) {
      const [catsRes, areasRes, quotasRes, logsRes] = await Promise.all([
        client.from('categories').select('*').order('sort_order', { ascending: true }),
        client.from('areas').select('*'),
        client
          .from('daily_quotas')
          .select('*')
          .gte('quota_date', startDate)
          .lte('quota_date', endDate),
        client
          .from('meal_logs')
          .select('*')
          .gte('quota_date', startDate)
          .lte('quota_date', endDate)
          .order('scanned_at', { ascending: false }),
      ]);

      if (catsRes.error) throw catsRes.error;
      if (areasRes.error) throw areasRes.error;
      if (quotasRes.error) throw quotasRes.error;
      if (logsRes.error) throw logsRes.error;

      return {
        categories: (catsRes.data as DbCategoryRow[]).map(mapCategory),
        areas: (areasRes.data as DbAreaRow[]).map(mapArea),
        quotas: (quotasRes.data as DbQuotaRow[]).map(mapQuota),
        logs: (logsRes.data as DbLogRow[]).map(mapLog),
      };
    },

    async bulkUpsertQuotas(inputs: UpsertQuotaInput[]): Promise<void> {
      const rows = inputs.map((item) => ({
        quota_date: item.quotaDate,
        area_id: item.areaId,
        almuerzo_limit: Math.max(0, item.almuerzoLimit),
        colacion_limit: Math.max(0, item.colacionLimit),
        updated_at: new Date().toISOString(),
      }));

      const { error } = await client
        .from('daily_quotas')
        .upsert(rows, { onConflict: 'quota_date,area_id' });
      if (error) throw error;
    },

    async adjustAreaQuotaDelta(
      quotaDate: string,
      areaId: string,
      mealType: MealType,
      delta: number,
    ): Promise<DailyQuota> {
      const { data: existing } = await client
        .from('daily_quotas')
        .select('*')
        .eq('quota_date', quotaDate)
        .eq('area_id', areaId)
        .maybeSingle();

      const row = existing as DbQuotaRow | null;
      const currentAlm = row?.almuerzo_limit ?? 0;
      const currentCol = row?.colacion_limit ?? 0;
      const usedAlm = row?.almuerzo_used ?? 0;
      const usedCol = row?.colacion_used ?? 0;

      const nextAlm =
        mealType === 'almuerzo' ? Math.max(usedAlm, currentAlm + delta) : currentAlm;
      const nextCol =
        mealType === 'colacion' ? Math.max(usedCol, currentCol + delta) : currentCol;

      const { data, error } = await client
        .from('daily_quotas')
        .upsert(
          {
            quota_date: quotaDate,
            area_id: areaId,
            almuerzo_limit: nextAlm,
            colacion_limit: nextCol,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'quota_date,area_id' },
        )
        .select('*')
        .single();

      if (error) throw error;
      return mapQuota(data as DbQuotaRow);
    },

    async evaluateAndConsumeQr(params: EvaluateScanParams): Promise<ScanEvaluationResult> {
      const decoded = decodeScannedQrString(params.rawQr);
      if (decoded.kind === 'INVALID') {
        return {
          status: 'REJECTED',
          reason: 'PASS_NOT_FOUND',
          title: 'QR NO RECONOCIDO',
          detail: 'El código escaneado no es válido.',
        };
      }

      const passQuery =
        decoded.kind === 'TOKEN'
          ? client.from('qr_passes').select('*').eq('qr_token', decoded.token).maybeSingle()
          : client.from('qr_passes').select('*').eq('rut', decoded.rut).maybeSingle();

      const { data: rawPass, error: passErr } = await passQuery;
      if (passErr) throw passErr;

      if (!rawPass) {
        return {
          status: 'REJECTED',
          reason: 'PASS_NOT_FOUND',
          title:
            decoded.kind === 'RUT'
              ? `RUT ${decoded.rut} NO REGISTRADO`
              : 'PASE QR NO REGISTRADO',
          detail: 'Este trabajador o tarjeta no está asociado a un área activa.',
        };
      }

      const pass = mapPass(rawPass as DbPassRow);

      const [{ data: rawArea }, { data: rawCat }, { data: rawQuota }] = await Promise.all([
        client.from('areas').select('*').eq('id', pass.areaId).single(),
        client.from('categories').select('*').eq('id', pass.categoryId).single(),
        client
          .from('daily_quotas')
          .select('*')
          .eq('quota_date', params.quotaDate)
          .eq('area_id', pass.areaId)
          .maybeSingle(),
      ]);

      if (!pass.active || !rawArea || !rawCat) {
        return {
          status: 'REJECTED',
          reason: 'PASS_INACTIVE',
          title: 'PASE DESHABILITADO',
          detail: `El pase ${pass.label} está inactivo.`,
        };
      }

      const area = mapArea(rawArea as DbAreaRow);
      const category = mapCategory(rawCat as DbCategoryRow);
      const quota = rawQuota ? mapQuota(rawQuota as DbQuotaRow) : null;

      if (!quota || (quota.almuerzoLimit === 0 && quota.colacionLimit === 0)) {
        return {
          status: 'REJECTED',
          reason: 'NO_QUOTA_FOR_AREA',
          title: 'ÁREA SIN CUPO CARGADO HOY',
          detail: `${category.name} (${area.name}) no tiene cupos asignados hoy.`,
        };
      }

      const almRem = Math.max(0, quota.almuerzoLimit - quota.almuerzoUsed);
      const colRem = Math.max(0, quota.colacionLimit - quota.colacionUsed);

      if (pass.passType === 'supervisor' && !params.explicitQuantity) {
        return {
          status: 'NEEDS_CREW_QUANTITY',
          pass,
          area,
          category,
          almuerzoRemaining: almRem,
          colacionRemaining: colRem,
        };
      }

      let chosenMeal: MealType | null = params.explicitMealChoice ?? null;
      if (!chosenMeal) {
        if (params.queueMode === 'almuerzo') chosenMeal = 'almuerzo';
        else if (params.queueMode === 'colacion') chosenMeal = 'colacion';
        else if (almRem > 0 && colRem === 0) chosenMeal = 'almuerzo';
        else if (colRem > 0 && almRem === 0) chosenMeal = 'colacion';
        else if (almRem > 0 && colRem > 0) {
          return {
            status: 'NEEDS_MEAL_CHOICE',
            pass,
            area,
            category,
            almuerzoRemaining: almRem,
            colacionRemaining: colRem,
          };
        } else {
          return {
            status: 'REJECTED',
            reason: 'QUOTA_EXHAUSTED',
            title: 'CUPO DE ÁREA AGOTADO',
            detail: `${area.name} ya utilizó todos sus cupos de hoy.`,
          };
        }
      }

      const quantity = params.explicitQuantity ?? 1;
      const labelForLog = quantity > 1 ? `${pass.label} (x${quantity})` : pass.label;

      const { data: rpcData, error: rpcErr } = await client.rpc('consume_meal_atomic', {
        p_quota_date: params.quotaDate,
        p_area_id: area.id,
        p_pass_id: pass.passType === 'supervisor' ? null : pass.id,
        p_pass_label: labelForLog,
        p_meal_type: chosenMeal,
        p_quantity: quantity,
        p_notes: decoded.kind === 'RUT' ? 'Validado con QR Cédula' : null,
      });

      if (rpcErr) throw rpcErr;

      const res = rpcData as {
        ok: boolean;
        code?: string;
        used_at?: string;
        used_meal?: string;
        remaining?: number;
        log_id?: string;
      };

      if (!res.ok) {
        if (res.code === 'ALREADY_USED') {
          const timeStr = res.used_at
            ? new Date(res.used_at).toLocaleTimeString('es-CL', {
                hour: '2-digit',
                minute: '2-digit',
              })
            : '';
          return {
            status: 'REJECTED',
            reason: 'ALREADY_USED',
            title: 'QR YA UTILIZADO HOY',
            detail: `${pass.label} ya registró consumo hoy a las ${timeStr} hrs.`,
            passLabel: pass.label,
            areaName: `${category.name} · ${area.name}`,
          };
        }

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

      return {
        status: 'APPROVED',
        mealType: chosenMeal,
        passLabel: labelForLog,
        areaName: area.name,
        categoryName: category.name,
        categoryColor: category.color,
        remainingInArea: res.remaining ?? 0,
        log: {
          id: res.log_id ?? crypto.randomUUID(),
          quotaDate: params.quotaDate,
          scannedAt: new Date().toISOString(),
          areaId: area.id,
          passId: pass.id,
          passLabel: labelForLog,
          mealType: chosenMeal,
          quantity,
          notes: null,
        },
      };
    },

    async consumeCrewBatch(params: ManualCrewConsumeParams): Promise<ScanEvaluationResult> {
      const [{ data: rawArea }, { data: rpcData, error: rpcErr }] = await Promise.all([
        client.from('areas').select('*, categories(*)').eq('id', params.areaId).single(),
        client.rpc('consume_meal_atomic', {
          p_quota_date: params.quotaDate,
          p_area_id: params.areaId,
          p_pass_id: null,
          p_pass_label:
            params.quantity > 1
              ? `${params.responsibleLabel} (Cuadrilla x${params.quantity})`
              : params.responsibleLabel,
          p_meal_type: params.mealType,
          p_quantity: params.quantity,
          p_notes: params.notes ?? 'Registro manual / cuadrilla en puerta',
        }),
      ]);

      if (rpcErr) throw rpcErr;
      const res = rpcData as { ok: boolean; remaining?: number; log_id?: string };

      const areaRow = rawArea as (DbAreaRow & { categories: DbCategoryRow }) | null;
      const areaName = areaRow?.name ?? 'Área';
      const catName = areaRow?.categories?.name ?? 'Categoría';
      const catColor = areaRow?.categories?.color ?? '#059669';

      if (!res.ok) {
        return {
          status: 'REJECTED',
          reason: 'QUOTA_EXHAUSTED',
          title: 'SALDO INSUFICIENTE EN ÁREA',
          detail: `No quedan ${params.quantity} cupos disponibles en ${areaName}.`,
        };
      }

      const label =
        params.quantity > 1
          ? `${params.responsibleLabel} (Cuadrilla x${params.quantity})`
          : params.responsibleLabel;

      return {
        status: 'APPROVED',
        mealType: params.mealType,
        passLabel: label,
        areaName,
        categoryName: catName,
        categoryColor: catColor,
        remainingInArea: res.remaining ?? 0,
        log: {
          id: res.log_id ?? crypto.randomUUID(),
          quotaDate: params.quotaDate,
          scannedAt: new Date().toISOString(),
          areaId: params.areaId,
          passId: null,
          passLabel: label,
          mealType: params.mealType,
          quantity: params.quantity,
          notes: params.notes ?? null,
        },
      };
    },

    async createPass(input: CreatePassInput): Promise<QrPass> {
      const { data: areaData } = await client
        .from('areas')
        .select('code')
        .eq('id', input.areaId)
        .single();
      const prefix = (areaData as { code: string } | null)?.code ?? 'CAS';
      const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
      const qrToken = (input.customToken ?? `${prefix}-${rand}`).toUpperCase();

      const { data, error } = await client
        .from('qr_passes')
        .insert({
          qr_token: qrToken,
          category_id: input.categoryId,
          area_id: input.areaId,
          label: input.label.trim(),
          rut: input.rut ? normalizeChileanRut(input.rut) : null,
          pass_type: input.passType,
          default_meal: input.defaultMeal,
          active: true,
        })
        .select('*')
        .single();

      if (error) throw error;
      return mapPass(data as DbPassRow);
    },

    async bulkCreateNumberedPasses(
      categoryId: string,
      areaId: string,
      areaCode: string,
      count: number,
      defaultMeal: MealType | null,
    ): Promise<QrPass[]> {
      const { count: existingCount } = await client
        .from('qr_passes')
        .select('*', { count: 'exact', head: true })
        .eq('area_id', areaId)
        .eq('pass_type', 'numbered');

      const start = existingCount ?? 0;
      const rows = Array.from({ length: count }, (_, idx) => {
        const numStr = String(start + idx + 1).padStart(2, '0');
        return {
          qr_token: `${areaCode.toUpperCase()}-N${numStr}`,
          category_id: categoryId,
          area_id: areaId,
          label: `Pase #${numStr}`,
          rut: null,
          pass_type: 'numbered' as const,
          default_meal: defaultMeal,
          active: true,
        };
      });

      const { data, error } = await client.from('qr_passes').insert(rows).select('*');
      if (error) throw error;
      return (data as DbPassRow[]).map(mapPass);
    },

    async togglePassActive(passId: string, active: boolean): Promise<void> {
      const { error } = await client.from('qr_passes').update({ active }).eq('id', passId);
      if (error) throw error;
    },

    async createCategory(input: CreateCategoryInput): Promise<Category> {
      const { data, error } = await client
        .from('categories')
        .insert({
          name: input.name.trim(),
          code: input.code.trim().toUpperCase(),
          color: input.color,
        })
        .select('*')
        .single();
      if (error) throw error;
      return mapCategory(data as DbCategoryRow);
    },

    async createArea(input: CreateAreaInput): Promise<Area> {
      const { data, error } = await client
        .from('areas')
        .insert({
          category_id: input.categoryId,
          name: input.name.trim(),
          code: input.code.trim().toUpperCase(),
          active: true,
        })
        .select('*')
        .single();
      if (error) throw error;
      return mapArea(data as DbAreaRow);
    },

    subscribeToChanges(onChange: () => void): () => void {
      const channel = client
        .channel('casino-realtime-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_quotas' }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_logs' }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'qr_passes' }, onChange)
        .subscribe();

      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

function buildActiveRepository(): CasinoRepository {
  if (envConfig.isCloudEnabled && envConfig.supabaseUrl && envConfig.supabaseAnonKey) {
    const supabaseClient = createClient(envConfig.supabaseUrl, envConfig.supabaseAnonKey);
    return createSupabaseCasinoRepository(supabaseClient);
  }
  return createLocalSyncRepository();
}

export const casinoRepository: CasinoRepository = buildActiveRepository();
