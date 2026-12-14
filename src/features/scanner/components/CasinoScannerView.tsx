import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  CloudOff,
  Flashlight,
  RefreshCw,
  RotateCcw,
  Sandwich,
  ShieldAlert,
  Sparkles,
  Users,
  Utensils,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { AppRole } from '../../auth/hooks/useAuth';
import { encodePassQrPayload } from '../../../domain/qrPayload';
import type {
  Area,
  Category,
  DailyQuota,
  MealLog,
  MealType,
  QrPass,
  ScanEvaluationResult,
} from '../../../domain/schemas';
import type { QueueMode } from '../../../repositories/casinoRepository';
import { casinoRepository } from '../../../repositories/supabaseRepository';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { useQrCameraScanner } from '../hooks/useQrCameraScanner';
import { useScanSound } from '../hooks/useScanSound';
import { isOfflineLogId } from '../utils/offlineQueue';

interface CasinoScannerViewProps {
  readonly quotaDate: string;
  readonly userRole: AppRole;
  readonly categories: Category[];
  readonly areas: Area[];
  readonly passes: QrPass[];
  readonly quotas: DailyQuota[];
  readonly recentLogs: MealLog[];
}

const PORTERO_UNDO_WINDOW_MS = 60_000;

export function CasinoScannerView({
  quotaDate,
  userRole,
  categories,
  areas,
  passes,
  quotas,
  recentLogs,
}: CasinoScannerViewProps) {
  const queryClient = useQueryClient();
  const { feedbackApproved, feedbackChoiceNeeded, feedbackRejected } = useScanSound();
  const {
    isOnline,
    pendingCount,
    isSyncing,
    lastSyncInfo,
    clearSyncInfo,
    refreshPendingCount,
    syncNow,
  } = useOfflineSync();

  const cameraEnabled = true;
  const [queueMode, setQueueMode] = useState<QueueMode>('auto');
  const [lastResult, setLastResult] = useState<ScanEvaluationResult | null>(null);
  const [pendingRawQr, setPendingRawQr] = useState<string | null>(null);
  const [crewCount, setCrewCount] = useState<number>(10);
  const [showCrewModal, setShowCrewModal] = useState(false);
  const [manualAreaId, setManualAreaId] = useState<string>(areas[0]?.id ?? '');
  const [manualMealType, setManualMealType] = useState<MealType>('almuerzo');
  const [manualQuantity, setManualQuantity] = useState<number>(1);
  const [manualResponsible, setManualResponsible] = useState<string>('');
  const [showSimulator, setShowSimulator] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [undoingLogId, setUndoingLogId] = useState<string | null>(null);
  const [undoFeedback, setUndoFeedback] = useState<{ ok: boolean; message: string } | null>(
    null,
  );

  const isBlockingChoice =
    lastResult?.status === 'NEEDS_MEAL_CHOICE' ||
    lastResult?.status === 'NEEDS_CREW_QUANTITY';

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!undoFeedback) return;
    const timer = window.setTimeout(() => {
      setUndoFeedback(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [undoFeedback]);

  // Auto-limpiar banner verde/rojo (3.8s para aprobado con opción Deshacer, 2.4s rechazado)
  useEffect(() => {
    if (!lastResult || isBlockingChoice) return;
    const timeoutMs = lastResult.status === 'APPROVED' ? 3800 : 2400;
    const timer = window.setTimeout(() => {
      setLastResult(null);
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [lastResult, isBlockingChoice]);

  function getUndoSecondsLeft(log: MealLog): number | null {
    if (userRole === 'admin') return null;
    if (userRole !== 'portero') return 0;
    const elapsed = nowMs - new Date(log.scannedAt).getTime();
    return Math.max(0, Math.ceil((PORTERO_UNDO_WINDOW_MS - elapsed) / 1000));
  }

  function canUndoLog(log: MealLog): boolean {
    if (userRole === 'admin') return true;
    if (userRole !== 'portero') return false;
    const secsLeft = getUndoSecondsLeft(log);
    return secsLeft !== null && secsLeft > 0;
  }

  async function handleUndoLog(logId: string) {
    setUndoingLogId(logId);
    try {
      const res = await casinoRepository.undoMealLog(logId);
      refreshPendingCount();
      if (res.ok) {
        if (lastResult?.status === 'APPROVED' && lastResult.log.id === logId) {
          setLastResult(null);
        }
        setUndoFeedback({
          ok: true,
          message: `Anulado: ${res.passLabel} (${res.quantity}x ${
            res.mealType === 'almuerzo' ? 'Almuerzo' : 'Colación'
          })`,
        });
        void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
      } else {
        setUndoFeedback({ ok: false, message: res.message });
      }
    } finally {
      setUndoingLogId(null);
    }
  }

  const handleQrEvaluated = useCallback(
    async (
      rawQr: string,
      explicitMealChoice?: MealType,
      explicitQuantity?: number,
    ) => {
      const evaluation = await casinoRepository.evaluateAndConsumeQr({
        rawQr,
        quotaDate,
        queueMode,
        explicitMealChoice,
        explicitQuantity,
      });

      refreshPendingCount();
      setLastResult(evaluation);

      if (evaluation.status === 'APPROVED') {
        setPendingRawQr(null);
        feedbackApproved(evaluation.mealType);
        void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
      } else if (
        evaluation.status === 'NEEDS_MEAL_CHOICE' ||
        evaluation.status === 'NEEDS_CREW_QUANTITY'
      ) {
        setPendingRawQr(rawQr);
        feedbackChoiceNeeded();
      } else {
        setPendingRawQr(null);
        feedbackRejected();
      }
    },
    [
      quotaDate,
      queueMode,
      refreshPendingCount,
      feedbackApproved,
      feedbackChoiceNeeded,
      feedbackRejected,
      queryClient,
    ],
  );

  const {
    videoRef,
    cameraStatus,
    cameraError,
    torchSupported,
    torchOn,
    toggleTorch,
    retryCamera,
  } = useQrCameraScanner({
    enabled: cameraEnabled,
    paused: isBlockingChoice || showCrewModal,
    onDetect: (rawQr) => {
      void handleQrEvaluated(rawQr);
    },
  });

  const totalLimit = quotas.reduce((s, q) => s + q.almuerzoLimit + q.colacionLimit, 0);
  const totalUsed = quotas.reduce((s, q) => s + q.almuerzoUsed + q.colacionUsed, 0);

  async function submitManualCrew() {
    if (!manualAreaId || manualQuantity < 1) return;
    const res = await casinoRepository.consumeCrewBatch({
      quotaDate,
      areaId: manualAreaId,
      mealType: manualMealType,
      quantity: manualQuantity,
      responsibleLabel: manualResponsible.trim() || 'Ingreso Manual Portería',
    });
    refreshPendingCount();
    setShowCrewModal(false);
    setManualResponsible('');
    setManualQuantity(1);
    setLastResult(res);
    if (res.status === 'APPROVED') {
      feedbackApproved(res.mealType);
      void queryClient.invalidateQueries({ queryKey: ['casino-snapshot'] });
    } else {
      feedbackRejected();
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      {/* Banner de Conectividad / Cola Offline */}
      {(!isOnline || pendingCount > 0 || lastSyncInfo) && (
        <div
          className={`rounded-2xl border p-3 text-xs shadow-xs ${
            !isOnline
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : pendingCount > 0
                ? 'border-sky-300 bg-sky-50 text-sky-950'
                : 'border-emerald-300 bg-emerald-50 text-emerald-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              {!isOnline ? (
                <>
                  <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    Modo Offline Activo — Escaneando contra caché local
                    {pendingCount > 0 ? ` (${pendingCount} pendiente${pendingCount > 1 ? 's' : ''})` : ''}
                  </span>
                </>
              ) : pendingCount > 0 ? (
                <>
                  <CloudOff className="h-4 w-4 shrink-0 text-sky-700" />
                  <span>
                    {pendingCount} ingreso{pendingCount > 1 ? 's' : ''} guardado
                    {pendingCount > 1 ? 's' : ''} sin internet esperando sincronizar
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>{lastSyncInfo}</span>
                </>
              )}
            </div>

            {isOnline && pendingCount > 0 && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => void syncNow()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-sky-800 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
              </button>
            )}

            {isOnline && pendingCount === 0 && lastSyncInfo && (
              <button
                type="button"
                onClick={clearSyncInfo}
                className="rounded-lg px-2 py-0.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
              >
                Cerrar
              </button>
            )}
          </div>
        </div>
      )}

      {/* Aviso de Deshacer */}
      {undoFeedback && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-bold shadow-xs ${
            undoFeedback.ok
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <span>{undoFeedback.message}</span>
          <button
            type="button"
            onClick={() => setUndoFeedback(null)}
            className="ml-2 text-[11px] underline opacity-75"
          >
            OK
          </button>
        </div>
      )}
      {/* Selector rápido de Fila para 0 toques en hora punta */}
      <div className="rounded-2xl bg-slate-900 p-3 text-white shadow-md">
        <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
          <span className="font-bold tracking-wide uppercase">Modo de Fila en Puerta</span>
          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-bold text-emerald-300">
            Hoy: {totalUsed} / {totalLimit} raciones
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setQueueMode('auto')}
            className={`flex flex-col items-center justify-center rounded-xl py-2 text-xs font-bold transition ${
              queueMode === 'auto'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Zap className="mb-0.5 h-4 w-4" />
            Auto / Mixta
          </button>

          <button
            type="button"
            onClick={() => setQueueMode('almuerzo')}
            className={`flex flex-col items-center justify-center rounded-xl py-2 text-xs font-bold transition ${
              queueMode === 'almuerzo'
                ? 'bg-emerald-500 text-slate-950 shadow-xs'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Utensils className="mb-0.5 h-4 w-4" />
            Fila Almuerzo
          </button>

          <button
            type="button"
            onClick={() => setQueueMode('colacion')}
            className={`flex flex-col items-center justify-center rounded-xl py-2 text-xs font-bold transition ${
              queueMode === 'colacion'
                ? 'bg-amber-400 text-slate-950 shadow-xs'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Sandwich className="mb-0.5 h-4 w-4" />
            Fila Colación
          </button>
        </div>
      </div>

      {/* Visor de Cámara Continua */}
      <div className="relative overflow-hidden rounded-3xl border-4 border-slate-900 bg-black shadow-xl">
        <div className="relative aspect-4/3 w-full bg-slate-950">
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="h-full w-full object-cover"
          />

          {/* Marco guía de enfoque QR */}
          {cameraStatus === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-48 w-48 rounded-3xl border-2 border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)]" />
            </div>
          )}

          {cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-6 text-center text-white">
              <CameraOff className="mb-2 h-9 w-9 text-amber-400" />
              <p className="text-sm font-bold">{cameraError}</p>
              <button
                type="button"
                onClick={retryCamera}
                className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-black text-slate-950 active:scale-95"
              >
                <Camera className="h-4 w-4" />
                Reintentar cámara
              </button>
              <p className="mt-2 text-xs text-slate-300">
                Mientras tanto puedes usar Cuadrilla / Olvidó QR.
              </p>
            </div>
          )}

          {/* Controles flotantes cámara y linterna */}
          <div className="absolute top-3 right-3 left-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1 text-xs font-bold text-emerald-300 backdrop-blur-xs">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              {cameraStatus === 'active' ? 'Escáner Ráfaga Activo' : 'Cámara'}
            </span>

            <div className="flex items-center gap-2">
              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  className={`rounded-full p-2.5 backdrop-blur-xs ${
                    torchOn ? 'bg-amber-400 text-slate-950' : 'bg-black/60 text-white'
                  }`}
                  title="Encender linterna"
                >
                  <Flashlight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* PANEL DE RESPUESTA GIGANTE AL ESCANEAR */}
        {lastResult?.status === 'APPROVED' && (
          <div
            className={`p-5 text-white transition-all ${
              lastResult.mealType === 'almuerzo' ? 'bg-emerald-600' : 'bg-amber-600'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-11 w-11 shrink-0 text-white" />
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-extrabold tracking-wider uppercase opacity-90">
                      ACCESO AUTORIZADO · {lastResult.categoryName}
                    </p>
                    {lastResult.offlineQueued && (
                      <span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-black uppercase">
                        Guardado Offline · Pendiente Sync
                      </span>
                    )}
                  </div>
                  <p className="text-2xl font-black tracking-tight">
                    {lastResult.mealType === 'almuerzo'
                      ? '🍽️ ALMUERZO'
                      : '🥪 COLACIÓN MEJORADA'}
                  </p>
                  <p className="text-sm font-bold">
                    {lastResult.passLabel} — Área {lastResult.areaName} (Quedan{' '}
                    {lastResult.remainingInArea})
                  </p>
                </div>
              </div>

              {canUndoLog(lastResult.log) && (
                <button
                  type="button"
                  disabled={undoingLogId === lastResult.log.id}
                  onClick={() => void handleUndoLog(lastResult.log.id)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/20 px-3 py-2 text-xs font-black text-white backdrop-blur-xs hover:bg-white/30 active:scale-95 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {(() => {
                    const secs = getUndoSecondsLeft(lastResult.log);
                    return secs !== null ? `Deshacer (${secs}s)` : 'Deshacer';
                  })()}
                </button>
              )}
            </div>
          </div>
        )}

        {lastResult?.status === 'REJECTED' && (
          <div className="bg-red-600 p-5 text-white">
            <div className="flex items-center gap-3">
              <ShieldAlert className="h-11 w-11 shrink-0 text-white" />
              <div>
                <p className="text-xs font-extrabold tracking-wider uppercase opacity-90">
                  INGRESO BLOQUEADO
                </p>
                <p className="text-xl font-black">{lastResult.title}</p>
                <p className="text-sm font-semibold opacity-95">{lastResult.detail}</p>
              </div>
            </div>
          </div>
        )}

        {/* SELECCIÓN DE 1 TOQUE CUANDO EL ÁREA ES MIXTA (Ej. Oficina: 10 Alm + 12 Col) */}
        {lastResult?.status === 'NEEDS_MEAL_CHOICE' && pendingRawQr && (
          <div className="bg-slate-900 p-5 text-white">
            <p className="text-xs font-bold tracking-wider text-emerald-300 uppercase">
              {lastResult.category.name} · {lastResult.area.name}
            </p>
            <p className="mt-0.5 text-lg font-extrabold">
              {lastResult.pass.label} — ¿Qué retira hoy?
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void handleQrEvaluated(pendingRawQr, 'almuerzo')}
                className="flex flex-col items-center justify-center rounded-2xl bg-emerald-500 px-4 py-4 text-slate-950 shadow-lg active:scale-95"
              >
                <Utensils className="mb-1 h-7 w-7" />
                <span className="text-base font-black">ALMUERZO</span>
                <span className="text-xs font-bold">
                  Quedan {lastResult.almuerzoRemaining}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleQrEvaluated(pendingRawQr, 'colacion')}
                className="flex flex-col items-center justify-center rounded-2xl bg-amber-400 px-4 py-4 text-slate-950 shadow-lg active:scale-95"
              >
                <Sandwich className="mb-1 h-7 w-7" />
                <span className="text-base font-black">COLACIÓN</span>
                <span className="text-xs font-bold">
                  Quedan {lastResult.colacionRemaining}
                </span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setLastResult(null);
                setPendingRawQr(null);
              }}
              className="mt-3 w-full rounded-xl bg-slate-800 py-2 text-xs font-bold text-slate-300"
            >
              Cancelar lectura
            </button>
          </div>
        )}

        {/* PASE DE CAPATAZ / CUADRILLA CONTRATISTA */}
        {lastResult?.status === 'NEEDS_CREW_QUANTITY' && pendingRawQr && (
          <div className="bg-slate-900 p-5 text-white">
            <p className="text-xs font-bold text-amber-300 uppercase">
              QR CAPATAZ · {lastResult.category.name} ({lastResult.area.name})
            </p>
            <p className="text-base font-extrabold">
              {lastResult.pass.label} — ¿Cuántas personas ingresan con él?
            </p>
            <div className="mt-3 flex items-center justify-center gap-3">
              {[5, 10, 15, 20].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCrewCount(preset)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                    crewCount === preset
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={100}
                value={crewCount}
                onChange={(e) => setCrewCount(Math.max(1, Number(e.target.value)))}
                className="w-20 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-center text-base font-black text-white"
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {lastResult.almuerzoRemaining > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void handleQrEvaluated(pendingRawQr, 'almuerzo', crewCount)
                  }
                  className="rounded-xl bg-emerald-500 py-3 text-sm font-black text-slate-950"
                >
                  Descontar {crewCount} Almuerzos (Disp: {lastResult.almuerzoRemaining})
                </button>
              )}
              {lastResult.colacionRemaining > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void handleQrEvaluated(pendingRawQr, 'colacion', crewCount)
                  }
                  className="rounded-xl bg-amber-400 py-3 text-sm font-black text-slate-950"
                >
                  Descontar {crewCount} Colaciones (Disp: {lastResult.colacionRemaining})
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setLastResult(null);
                setPendingRawQr(null);
              }}
              className="mt-2 w-full rounded-xl bg-slate-800 py-2 text-xs font-bold text-slate-300"
            >
              Cancelar
            </button>
          </div>
        )}
      </div>

      {/* Acciones rápidas de Portería: Cuadrilla sin QR y Simulador de Pruebas (solo Admin) */}
      <div className={`grid gap-2.5 ${userRole === 'admin' ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          type="button"
          onClick={() => setShowCrewModal((v) => !v)}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-3 py-3 text-xs font-bold text-slate-800 shadow-xs hover:bg-slate-50"
        >
          <Users className="h-4 w-4 text-emerald-700" />
          Cuadrilla / Olvidó QR
        </button>

        {userRole === 'admin' && (
          <button
            type="button"
            onClick={() => setShowSimulator((v) => !v)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 py-3 text-xs font-bold text-indigo-900 shadow-xs hover:bg-indigo-100"
          >
            <Sparkles className="h-4 w-4 text-indigo-700" />
            Simular Lectura QR
          </button>
        )}
      </div>

      {/* Modal de Descuento Manual / Cuadrilla */}
      {showCrewModal && (
        <div className="rounded-2xl border border-slate-300 bg-white p-4 shadow-lg">
          <h3 className="text-sm font-extrabold text-slate-900">
            Registro por Cuadrilla o Contingencia sin QR
          </h3>
          <div className="mt-3 space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600">Área</label>
              <select
                value={manualAreaId}
                onChange={(e) => setManualAreaId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                {categories.map((cat) => (
                  <optgroup key={cat.id} label={cat.name}>
                    {areas
                      .filter((a) => a.categoryId === cat.id)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {cat.name} — {a.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600">Tipo</label>
                <select
                  value={manualMealType}
                  onChange={(e) => setManualMealType(e.target.value as MealType)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                >
                  <option value="almuerzo">Almuerzo</option>
                  <option value="colacion">Colación Mejorada</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600">Cantidad</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={manualQuantity}
                  onChange={(e) => setManualQuantity(Math.max(1, Number(e.target.value)))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600">
                Nombre Trabajador o Capataz
              </label>
              <input
                type="text"
                placeholder="Ej: Cuadrilla Cosecha / Juan Soto"
                value={manualResponsible}
                onChange={(e) => setManualResponsible(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCrewModal(false)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => void submitManualCrew()}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
              >
                Descontar Cupo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simulador interactivo para probar desde PC los candados antifraude en 1 clic (solo Admin) */}
      {userRole === 'admin' && showSimulator && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <p className="text-xs font-extrabold text-indigo-950 uppercase">
            Simulador de Escaneo en Puerta (Prueba Candado 1 y Candado 2)
          </p>
          <p className="mt-0.5 text-xs text-indigo-800">
            Haz clic en un pase para simular que la cámara leyó su QR (si haces clic 2 veces en el
            mismo trabajador verás el bloqueo rojo antifraude):
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {passes.slice(0, 8).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => void handleQrEvaluated(encodePassQrPayload(p.qrToken))}
                className="rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-left text-xs font-bold text-slate-800 shadow-2xs hover:bg-indigo-100"
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                void handleQrEvaluated(
                  'https://portal.sidiv.registrocivil.cl/docstatus?RUN=14789123-5&type=CEDULA',
                )
              }
              className="rounded-xl border border-emerald-400 bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-emerald-200"
            >
              🪪 Simular QR Carnet Chileno (Juan Pérez)
            </button>
          </div>
        </div>
      )}

      {/* Últimos pases registrados en la fila */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <h3 className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
          Últimos Ingresos en Puerta ({recentLogs.length})
        </h3>
        {recentLogs.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            Aún no hay lecturas registradas en esta fecha.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {recentLogs.slice(0, 6).map((log) => {
              const area = areas.find((a) => a.id === log.areaId);
              const time = new Date(log.scannedAt).toLocaleTimeString('es-CL', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });
              const undoAllowed = canUndoLog(log);
              const secsLeft = getUndoSecondsLeft(log);
              const isOfflinePending = isOfflineLogId(log.id);
              return (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">{log.passLabel}</span>
                    <span className="ml-1.5 text-slate-500">({area?.name ?? 'Área'})</span>
                    {isOfflinePending && (
                      <span className="ml-1.5 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                        Pendiente Sync
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-bold ${
                        log.mealType === 'almuerzo'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {log.mealType === 'almuerzo' ? 'Almuerzo' : 'Colación'}
                    </span>
                    <span className="font-mono text-slate-400">{time}</span>
                    {undoAllowed && (
                      <button
                        type="button"
                        disabled={undoingLogId === log.id}
                        onClick={() => void handleUndoLog(log.id)}
                        title="Deshacer / corregir ingreso"
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {secsLeft !== null ? `${secsLeft}s` : 'Deshacer'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
