import { Suspense, lazy, useState } from 'react';
import {
  BarChart3,
  Cloud,
  FileSpreadsheet,
  HardDrive,
  Lock,
  QrCode,
  ScanLine,
  Unlock,
} from 'lucide-react';
import { envConfig } from '../config/env';
import { getTodayIsoDate } from '../domain/schemas';
import { casinoRepository } from '../repositories/supabaseRepository';
import { useCasinoSnapshot } from '../shared/hooks/useCasinoSnapshot';

const QuotasAdminView = lazy(() =>
  import('../features/quotas/components/QuotasAdminView').then((m) => ({
    default: m.QuotasAdminView,
  })),
);
const CasinoScannerView = lazy(() =>
  import('../features/scanner/components/CasinoScannerView').then((m) => ({
    default: m.CasinoScannerView,
  })),
);
const PassManagerView = lazy(() =>
  import('../features/passes/components/PassManagerView').then((m) => ({
    default: m.PassManagerView,
  })),
);
const ReportsDashboardView = lazy(() =>
  import('../features/reports/components/ReportsDashboardView').then((m) => ({
    default: m.ReportsDashboardView,
  })),
);

type ActiveTab = 'quotas' | 'scanner' | 'passes' | 'reports';

function getInitialTab(): { tab: ActiveTab; guardLocked: boolean } {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'scanner') {
      return { tab: 'scanner', guardLocked: true };
    }
  }
  return { tab: 'quotas', guardLocked: false };
}

export function App() {
  const initial = getInitialTab();
  const [activeTab, setActiveTab] = useState<ActiveTab>(initial.tab);
  const [guardLocked, setGuardLocked] = useState<boolean>(initial.guardLocked);
  const [pinInput, setPinInput] = useState('');
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pinError, setPinError] = useState(false);
  const [quotaDate, setQuotaDate] = useState<string>(getTodayIsoDate());

  const { data: snapshot, isLoading } = useCasinoSnapshot(quotaDate);

  const categories = snapshot?.categories ?? [];
  const areas = snapshot?.areas ?? [];
  const passes = snapshot?.passes ?? [];
  const quotas = snapshot?.quotas ?? [];
  const logs = snapshot?.logs ?? [];

  function handleUnlockAdmin() {
    if (pinInput.trim() === envConfig.adminPin) {
      setGuardLocked(false);
      setShowPinPrompt(false);
      setPinInput('');
      setPinError(false);
    } else {
      setPinError(true);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      {/* Barra Superior */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-xs">
              <ScanLine className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-tight text-slate-900">
                  CeroVales Casino
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    casinoRepository.mode === 'supabase'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                  title={
                    casinoRepository.mode === 'supabase'
                      ? 'Sincronizado en la nube con Supabase Realtime'
                      : 'Modo Local Sincronizado entre pestañas (Configura .env para nube)'
                  }
                >
                  {casinoRepository.mode === 'supabase' ? (
                    <>
                      <Cloud className="h-3 w-3" /> Cloud Realtime
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-3 w-3" /> Local Sync
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Control digital sin papel · Oficina y Portería QR
              </p>
            </div>
          </div>

          {/* Botón bloqueo Modo Portero Celular */}
          <div>
            {guardLocked ? (
              <button
                type="button"
                onClick={() => setShowPinPrompt((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700"
              >
                <Lock className="h-3.5 w-3.5" />
                Modo Portero
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('scanner');
                  setGuardLocked(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                title="Bloquear interfaz en modo exclusivo para el celular de la entrada del casino"
              >
                <Unlock className="h-3.5 w-3.5" />
                Bloquear Celular Portería
              </button>
            )}
          </div>
        </div>

        {/* Desbloqueo con PIN Admin */}
        {showPinPrompt && guardLocked && (
          <div className="border-t border-slate-200 bg-slate-900 px-4 py-3 text-white">
            <div className="mx-auto flex max-w-md items-center gap-2">
              <input
                type="password"
                placeholder="PIN Admin (por defecto 1234)"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(false);
                }}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleUnlockAdmin}
                className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950"
              >
                Desbloquear
              </button>
            </div>
            {pinError && (
              <p className="mt-1 text-center text-xs font-bold text-rose-400">
                PIN incorrecto
              </p>
            )}
          </div>
        )}

        {/* Navegación Principal (oculta si el celular está bloqueado en Modo Portería) */}
        {!guardLocked && (
          <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('quotas')}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'quotas'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              1. Excel Secretaria y Cupos
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('scanner')}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'scanner'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ScanLine className="h-4 w-4" />
              2. Escáner Puerta Casino (Celular)
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('passes')}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'passes'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <QrCode className="h-4 w-4" />
              3. Pases QR Permanentes
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'reports'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="h-4 w-4" />
              4. Cuadratura y Facturación
            </button>
          </nav>
        )}
      </header>

      {/* Contenido Principal */}
      <main className="mx-auto max-w-6xl px-4 pt-6">
        {isLoading ? (
          <div className="flex h-64 items-center justify-center text-sm font-bold text-slate-500">
            Cargando datos en tiempo real...
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="flex h-48 items-center justify-center text-sm font-bold text-slate-500">
                Cargando módulo...
              </div>
            }
          >
            {activeTab === 'quotas' && !guardLocked && (
              <QuotasAdminView
                quotaDate={quotaDate}
                onDateChange={setQuotaDate}
                categories={categories}
                areas={areas}
                quotas={quotas}
              />
            )}

            {(activeTab === 'scanner' || guardLocked) && (
              <CasinoScannerView
                quotaDate={quotaDate}
                categories={categories}
                areas={areas}
                passes={passes}
                quotas={quotas}
                recentLogs={logs}
              />
            )}

            {activeTab === 'passes' && !guardLocked && (
              <PassManagerView
                categories={categories}
                areas={areas}
                passes={passes}
              />
            )}

            {activeTab === 'reports' && !guardLocked && <ReportsDashboardView />}
          </Suspense>
        )}
      </main>
    </div>
  );
}
