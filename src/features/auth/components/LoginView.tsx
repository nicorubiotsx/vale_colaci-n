import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BarChart3,
  Cloud,
  HardDrive,
  Lock,
  Mail,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import type { AppRole } from '../hooks/useAuth';

interface LoginViewProps {
  readonly isCloud: boolean;
  readonly authError: string | null;
  readonly onSignInCloud: (email: string, password: string) => Promise<void>;
  readonly onSignInLocal: (role: AppRole) => void;
}

export function LoginView({
  isCloud,
  authError,
  onSignInCloud,
  onSignInLocal,
}: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    try {
      await onSignInCloud(email, password);
    } catch {
      // El error queda reflejado en authError
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-800 bg-white shadow-2xl">
        {/* Cabecera */}
        <div className="bg-emerald-800 px-6 py-7 text-center text-white">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-xs">
            <ScanLine className="h-7 w-7 text-emerald-200" />
          </div>
          <h1 className="mt-3 text-xl font-black tracking-tight">
            CeroVales Casino
          </h1>
          <p className="mt-1 text-xs font-medium text-emerald-100">
            Control digital de almuerzos y colaciones por QR
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-[11px] font-bold text-emerald-100">
            {isCloud ? (
              <>
                <Cloud className="h-3.5 w-3.5" /> Conectado a Supabase Cloud
              </>
            ) : (
              <>
                <HardDrive className="h-3.5 w-3.5" /> Modo Local Sync (Sin .env)
              </>
            )}
          </div>
        </div>

        <div className="p-6">
          {isCloud ? (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Correo corporativo
                </label>
                <div className="relative mt-1">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="usuario@empresa.cl"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 py-2.5 pr-3 pl-9 text-sm font-medium text-slate-900 focus:border-emerald-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Contraseña
                </label>
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 py-2.5 pr-3 pl-9 text-sm font-medium text-slate-900 focus:border-emerald-600 focus:outline-hidden"
                  />
                </div>
              </div>

              {authError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-700 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-50"
              >
                {submitting ? 'Ingresando...' : 'Iniciar Sesión'}
              </button>

              <p className="text-center text-[11px] text-slate-500">
                El acceso se habilita según tu rol asignado (Administración, Portería o Casino).
              </p>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-bold">Modo de pruebas local activo</p>
                <p className="mt-0.5 text-amber-800">
                  Aún no hay credenciales de Supabase configuradas. Elige un rol para probar las
                  pantallas y permisos inmediatamente:
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onSignInLocal('admin')}
                  className="flex w-full items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-left transition hover:bg-emerald-100"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">
                      Administración / Secretaria
                    </p>
                    <p className="text-xs text-slate-600">
                      Control total: Excel diario, atrasados, pases QR y reportes
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSignInLocal('portero')}
                  className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:bg-slate-100"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <ScanLine className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">
                      Portero Casino (Celular)
                    </p>
                    <p className="text-xs text-slate-600">
                      Solo escáner QR en puerta y descuento de cuadrillas
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSignInLocal('casino')}
                  className="flex w-full items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-left transition hover:bg-amber-100"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white">
                    <BarChart3 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">
                      Concesionario Casino (Solo Lectura)
                    </p>
                    <p className="text-xs text-slate-600">
                      Ve pedidos vs. servidos en vivo y descarga cuadratura Excel
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
