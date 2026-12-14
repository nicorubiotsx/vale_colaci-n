import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Clock,
  FileDown,
  TrendingDown,
  Utensils,
  Sandwich,
} from 'lucide-react';
import { getTodayIsoDate } from '../../../domain/schemas';
import { casinoRepository } from '../../../repositories/supabaseRepository';
import { CASINO_QUERY_KEYS } from '../../../shared/hooks/useCasinoSnapshot';
import { exportCuadraturaExcel } from '../utils/exportCuadraturaExcel';

export function ReportsDashboardView() {
  const today = getTodayIsoDate();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  const { data, isLoading } = useQuery({
    queryKey: CASINO_QUERY_KEYS.reports(startDate, endDate),
    queryFn: () => casinoRepository.getLogsByDateRange(startDate, endDate),
  });

  const categories = data?.categories ?? [];
  const areas = data?.areas ?? [];
  const quotas = data?.quotas ?? [];
  const logs = data?.logs ?? [];

  const almLimit = quotas.reduce((s, q) => s + q.almuerzoLimit, 0);
  const almUsed = quotas.reduce((s, q) => s + q.almuerzoUsed, 0);
  const colLimit = quotas.reduce((s, q) => s + q.colacionLimit, 0);
  const colUsed = quotas.reduce((s, q) => s + q.colacionUsed, 0);
  const uncollected = Math.max(0, almLimit - almUsed) + Math.max(0, colLimit - colUsed);

  return (
    <div className="space-y-6">
      {/* Cabecera de rango de fechas + Exportar Excel */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Cuadratura Automática y Facturación Casino (Cero Papel)
          </h2>
          <p className="text-sm text-slate-600">
            Compara raciones pedidas por la secretaria vs. realmente escaneadas en puerta por Centro
            de Costo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <span>Desde</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <span>Hasta</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              void exportCuadraturaExcel({
                startDate,
                endDate,
                categories,
                areas,
                quotas,
                logs,
              })
            }
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800"
          >
            <FileDown className="h-4 w-4" />
            Exportar Cuadratura Excel
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-800 uppercase">
            <span>Almuerzos Servidos (QR)</span>
            <Utensils className="h-4 w-4" />
          </div>
          <p className="mt-2 text-3xl font-black text-slate-900">
            {almUsed}{' '}
            <span className="text-sm font-semibold text-slate-500">
              de {almLimit} pedidos
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-amber-800 uppercase">
            <span>Colaciones Mejoradas (QR)</span>
            <Sandwich className="h-4 w-4" />
          </div>
          <p className="mt-2 text-3xl font-black text-slate-900">
            {colUsed}{' '}
            <span className="text-sm font-semibold text-slate-500">
              de {colLimit} pedidas
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600 uppercase">
            <span>Pendientes / No Retiradas</span>
            <TrendingDown className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-3xl font-black text-rose-700">
            {uncollected}{' '}
            <span className="text-sm font-semibold text-slate-500">
              raciones sin retirar
            </span>
          </p>
        </div>
      </div>

      {/* Tabla Resumen por Categoría (~6 Hojas) y Área */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-emerald-700" />
          <h3 className="text-base font-bold text-slate-900">
            Consolidado por Centro de Costo / Categoría
          </h3>
        </div>

        {isLoading ? (
          <p className="text-sm text-slate-500">Cargando cuadratura...</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-extrabold text-slate-500 uppercase">
                  <th className="py-2.5 pr-3">Categoría</th>
                  <th className="py-2.5 pr-3">Área</th>
                  <th className="py-2.5 pr-3 text-right">Alm. Pedidos</th>
                  <th className="py-2.5 pr-3 text-right text-emerald-800">Alm. Servidos</th>
                  <th className="py-2.5 pr-3 text-right">Col. Pedidas</th>
                  <th className="py-2.5 text-right text-amber-800">Col. Servidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.flatMap((cat) =>
                  areas
                    .filter((a) => a.categoryId === cat.id)
                    .map((area) => {
                      const areaQuotas = quotas.filter((q) => q.areaId === area.id);
                      const aLim = areaQuotas.reduce((s, q) => s + q.almuerzoLimit, 0);
                      const aUsd = areaQuotas.reduce((s, q) => s + q.almuerzoUsed, 0);
                      const cLim = areaQuotas.reduce((s, q) => s + q.colacionLimit, 0);
                      const cUsd = areaQuotas.reduce((s, q) => s + q.colacionUsed, 0);

                      if (aLim === 0 && cLim === 0 && aUsd === 0 && cUsd === 0) {
                        return null;
                      }

                      return (
                        <tr key={area.id} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3">
                            <span
                              className="inline-block rounded-md px-2 py-0.5 text-xs font-bold text-white"
                              style={{ backgroundColor: cat.color }}
                            >
                              {cat.name}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-slate-800">
                            {area.name}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-500">{aLim}</td>
                          <td className="py-2.5 pr-3 text-right font-extrabold text-emerald-800">
                            {aUsd}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-500">{cLim}</td>
                          <td className="py-2.5 text-right font-extrabold text-amber-800">
                            {cUsd}
                          </td>
                        </tr>
                      );
                    }),
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bitácora Auditable de Escaneos */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <Clock className="h-5 w-5 text-slate-600" />
          <h3 className="text-base font-bold text-slate-900">
            Registro Auditable de Escaneos en Puerta ({logs.length})
          </h3>
        </div>

        {logs.length === 0 ? (
          <p className="text-sm text-slate-500">
            No hay consumos registrados en el rango seleccionado.
          </p>
        ) : (
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-bold text-slate-500 uppercase">
                  <th className="py-2 pr-2">Fecha / Hora</th>
                  <th className="py-2 pr-2">Categoría · Área</th>
                  <th className="py-2 pr-2">Trabajador / Pase</th>
                  <th className="py-2 pr-2">Ración</th>
                  <th className="py-2 text-right">Cant.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => {
                  const area = areas.find((a) => a.id === log.areaId);
                  const cat = area
                    ? categories.find((c) => c.id === area.categoryId)
                    : undefined;
                  const time = new Date(log.scannedAt).toLocaleTimeString('es-CL', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });

                  return (
                    <tr key={log.id}>
                      <td className="py-2 pr-2 font-mono text-slate-500">
                        {log.quotaDate} {time}
                      </td>
                      <td className="py-2 pr-2 font-semibold text-slate-700">
                        {cat?.name} · {area?.name}
                      </td>
                      <td className="py-2 pr-2 font-bold text-slate-900">
                        {log.passLabel}
                      </td>
                      <td className="py-2 pr-2">
                        <span
                          className={`rounded-full px-2 py-0.5 font-bold ${
                            log.mealType === 'almuerzo'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {log.mealType === 'almuerzo'
                            ? 'Almuerzo'
                            : 'Colación Mejorada'}
                        </span>
                      </td>
                      <td className="py-2 text-right font-extrabold text-slate-900">
                        {log.quantity}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
