import { Suspense, lazy, useState } from 'react';
import {
  BarChart3,
  Cloud,
  FileSpreadsheet,
  HardDrive,
  LogOut,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldAlert,
} from 'lucide-react';
import { getTodayIsoDate } from '../domain/schemas';
import { LoginView } from '../features/auth/components/LoginView';
import { type AppRole, useAuth } from '../features/auth/hooks/useAuth';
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

const ROLE_LABELS: Record<AppRole, { text: string; badgeClass: string }> = {
  admin: {
    text: 'Administración',
    badgeClass: 'bg-emerald-100 text-emerald-900',
  },
  portero: {
    text: 'Portería Casino',
    badgeClass: 'bg-slate-900 text-white',
  },
  casino: {
    text: 'Casino · Solo Lectura',
    badgeClass: 'bg-amber-100 text-amber-900',
  },
};

function getInitialAdminTab(): ActiveTab {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'scanner') {
      return 'scanner';
    }
  }
  return 'quotas';
}

export function App() {
  const {
    user,
    loading: authLoading,
    isCloud,
    authError,
    signInWithPassword,
    signInLocalDemo,
    signOut,
    refreshProfile,
  } = useAuth();

  const [adminTab, setAdminTab] = useState<ActiveTab>(getInitialAdminTab);
  const [quotaDate, setQuotaDate] = useState<string>(getTodayIsoDate());

  const hasValidRole = Boolean(user?.role);
  const { data: snapshot, isLoading } = useCasinoSnapshot(quotaDate, hasValidRole);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm font-bold text-emerald-300">
        Verificando sesión...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        isCloud={isCloud}
        authError={authError}
        onSignInCloud={signInWithPassword}
        onSignInLocal={signInLocalDemo}
      />
    );
  }

  if (!user.role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-white p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-lg font-extrabold text-slate-900">
            Cuenta sin rol asignado
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Iniciaste sesión como <strong>{user.email}</strong>, pero un administrador debe
            asignarte el rol <code className="rounded bg-slate-100 px-1">admin</code>,{' '}
            <code className="rounded bg-slate-100 px-1">portero</code> o{' '}
            <code className="rounded bg-slate-100 px-1">casino</code> en Supabase.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Verificar nuevamente
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  const role = user.role;
  const roleBadge = ROLE_LABELS[role];
  const effectiveTab: ActiveTab =
    role === 'portero' ? 'scanner' : role === 'casino' ? 'reports' : adminTab;

  const categories = snapshot?.categories ?? [];
  const areas = snapshot?.areas ?? [];
  const passes = snapshot?.passes ?? [];
  const quotas = snapshot?.quotas ?? [];
  const logs = snapshot?.logs ?? [];

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      {/* Barra Superior */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-xs">
              <ScanLine className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="text-base font-black tracking-tight text-slate-900">
                  CeroVales Casino
                </h1>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${roleBadge.badgeClass}`}
                >
                  {roleBadge.text}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    casinoRepository.mode === 'supabase'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-900'
                  }`}
                >
                  {casinoRepository.mode === 'supabase' ? (
                    <>
                      <Cloud className="h-3 w-3" /> Cloud
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-3 w-3" /> Local
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {user.fullName ?? user.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cerrar sesión</span>
          </button>
        </div>

        {/* Navegación completa solo para rol admin */}
        {role === 'admin' && (
          <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2.5">
            <button
              type="button"
              onClick={() => setAdminTab('quotas')}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                adminTab === 'quotas'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              1. Excel Secretaria y Cupos
            </button>

            <button
              type="button"
              onClick={() => setAdminTab('scanner')}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                adminTab === 'scanner'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ScanLine className="h-4 w-4" />
              2. Escáner Puerta Casino (Celular)
            </button>

            <button
              type="button"
              onClick={() => setAdminTab('passes')}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                adminTab === 'passes'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <QrCode className="h-4 w-4" />
              3. Pases QR Permanentes
            </button>

            <button
              type="button"
              onClick={() => setAdminTab('reports')}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                adminTab === 'reports'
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

      {/* Contenido Principal filtrado por Rol */}
      <main className="mx-auto max-w-6xl px-4 pt-6">
        {isLoading && effectiveTab !== 'reports' ? (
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
            {effectiveTab === 'quotas' && role === 'admin' && (
              <QuotasAdminView
                quotaDate={quotaDate}
                onDateChange={setQuotaDate}
                categories={categories}
                areas={areas}
                quotas={quotas}
              />
            )}

            {effectiveTab === 'scanner' && (role === 'admin' || role === 'portero') && (
              <CasinoScannerView
                quotaDate={quotaDate}
                userRole={role}
                categories={categories}
                areas={areas}
                passes={passes}
                quotas={quotas}
                recentLogs={logs}
              />
            )}

            {effectiveTab === 'passes' && role === 'admin' && (
              <PassManagerView
                categories={categories}
                areas={areas}
                passes={passes}
              />
            )}

            {effectiveTab === 'reports' && (role === 'admin' || role === 'casino') && (
              <ReportsDashboardView />
            )}
          </Suspense>
        )}
      </main>
    </div>
  );
}
