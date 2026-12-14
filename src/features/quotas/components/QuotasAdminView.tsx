import { useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Minus,
  Plus,
  Sparkles,
  Upload,
  Utensils,
  Sandwich,
} from 'lucide-react';
import type { Area, Category, DailyQuota, ExcelRowImport } from '../../../domain/schemas';
import { useQuotaMutations } from '../hooks/useDailyQuotas';
import {
  downloadSampleSecretaryExcel,
  parseSecretaryExcelFile,
} from '../utils/excelParser';

interface QuotasAdminViewProps {
  readonly quotaDate: string;
  readonly onDateChange: (date: string) => void;
  readonly categories: Category[];
  readonly areas: Area[];
  readonly quotas: DailyQuota[];
}

export function QuotasAdminView({
  quotaDate,
  onDateChange,
  categories,
  areas,
  quotas,
}: QuotasAdminViewProps) {
  const { bulkPublishQuotas, adjustQuotaDelta } = useQuotaMutations();
  const [isDragging, setIsDragging] = useState(false);
  const [previewRows, setPreviewRows] = useState<ExcelRowImport[] | null>(null);
  const [importedFileName, setImportedFileName] = useState<string>('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const totalAlmLimit = quotas.reduce((acc, q) => acc + q.almuerzoLimit, 0);
  const totalAlmUsed = quotas.reduce((acc, q) => acc + q.almuerzoUsed, 0);
  const totalColLimit = quotas.reduce((acc, q) => acc + q.colacionLimit, 0);
  const totalColUsed = quotas.reduce((acc, q) => acc + q.colacionUsed, 0);

  async function processExcelFile(file: File) {
    setParseError(null);
    setStatusBanner(null);
    try {
      const rows = await parseSecretaryExcelFile(file, categories, areas);
      if (rows.length === 0) {
        setParseError(
          'No se encontraron filas con cantidades de Almuerzos o Colaciones en el archivo.',
        );
        return;
      }
      setImportedFileName(file.name);
      setPreviewRows(rows);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Error al leer el Excel: ${err.message}`
          : 'No se pudo procesar el archivo Excel. Verifica que sea formato .xlsx.',
      );
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      void processExcelFile(file);
    }
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void processExcelFile(file);
    }
    e.target.value = '';
  }

  function handleRemapRowArea(rowIndex: number, newAreaId: string) {
    if (!previewRows) return;
    const areaObj = areas.find((a) => a.id === newAreaId) ?? null;
    setPreviewRows(
      previewRows.map((row, idx) =>
        idx === rowIndex
          ? {
              ...row,
              matchedAreaId: areaObj?.id ?? null,
              matchedCategoryId: areaObj?.categoryId ?? null,
            }
          : row,
      ),
    );
  }

  async function confirmPublishPreview() {
    if (!previewRows) return;
    const validInputs = previewRows
      .filter((r): r is ExcelRowImport & { matchedAreaId: string } => r.matchedAreaId !== null)
      .map((r) => ({
        quotaDate,
        areaId: r.matchedAreaId,
        almuerzoLimit: r.almuerzos,
        colacionLimit: r.colaciones,
      }));

    if (validInputs.length === 0) return;

    await bulkPublishQuotas.mutateAsync(validInputs);
    setPreviewRows(null);
    setStatusBanner(
      `Cupos publicados en tiempo real (${validInputs.length} áreas activas en la puerta del casino).`,
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabecera de fecha + descarga plantilla */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Carga Diaria de Cupos (Excel de Secretaria)
          </h2>
          <p className="text-sm text-slate-600">
            Sube la planilla del día o ajusta cantidades en vivo. El celular de la puerta del casino
            recibe los cambios al instante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={quotaDate}
            onChange={(e) => onDateChange(e.target.value)}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-800 focus:border-emerald-600 focus:outline-hidden"
          />
          <button
            type="button"
            onClick={() => void downloadSampleSecretaryExcel(categories, areas, quotaDate)}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
          >
            <Download className="h-4 w-4" />
            Plantilla Excel Ejemplo
          </button>
        </div>
      </div>

      {/* Tarjetas Resumen del Día */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-emerald-800 uppercase">
              Almuerzos Hoy
            </span>
            <Utensils className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-emerald-950">
              {totalAlmLimit - totalAlmUsed}
            </span>
            <span className="text-sm font-medium text-emerald-800">
              disponibles ({totalAlmUsed} / {totalAlmLimit} servidos)
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-amber-800 uppercase">
              Colaciones Mejoradas Hoy
            </span>
            <Sandwich className="h-5 w-5 text-amber-700" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-amber-950">
              {totalColLimit - totalColUsed}
            </span>
            <span className="text-sm font-medium text-amber-800">
              disponibles ({totalColUsed} / {totalColLimit} entregadas)
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Total Raciones Día
            </span>
            <Sparkles className="h-5 w-5 text-slate-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {totalAlmLimit + totalColLimit}
            </span>
            <span className="text-sm font-medium text-slate-600">
              ({totalAlmUsed + totalColUsed} validadas por QR)
            </span>
          </div>
        </div>
      </div>

      {/* Dropzone de Excel */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative rounded-2xl border-2 border-dashed p-6 text-center transition ${
          isDragging
            ? 'border-emerald-500 bg-emerald-50'
            : 'border-slate-300 bg-white hover:border-emerald-400'
        }`}
      >
        <div className="mx-auto flex max-w-xl flex-col items-center gap-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <FileSpreadsheet className="h-6 w-6" />
          </div>
          <p className="text-base font-bold text-slate-900">
            Arrastra aquí el Excel de la secretaria (.xlsx)
          </p>
          <p className="text-xs text-slate-500">
            Reconoce automáticamente las ~6 categorías (Oro Verde Packing, Fundo, Contratistas, etc.)
            tanto en 1 hoja como en múltiples pestañas.
          </p>
          <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-800">
            <Upload className="h-4 w-4" />
            Seleccionar Archivo Excel
            <input
              type="file"
              accept=".xlsx"
              onChange={handleFileInput}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {parseError && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
          <span>{parseError}</span>
        </div>
      )}

      {statusBanner && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* Vista previa del Excel antes de publicar */}
      {previewRows && (
        <div className="rounded-2xl border-2 border-emerald-500 bg-white p-5 shadow-md">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Vista Previa de Importación: {importedFileName}
              </h3>
              <p className="text-xs text-slate-600">
                Revisa las cantidades detectadas antes de activar los cupos en la entrada del casino.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewRows(null)}
                className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={bulkPublishQuotas.isPending}
                onClick={() => void confirmPublishPreview()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {bulkPublishQuotas.isPending ? 'Publicando...' : 'Activar Cupos en Casino'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                  <th className="py-2 pr-3">Texto en Excel</th>
                  <th className="py-2 pr-3">Área Asignada en Sistema</th>
                  <th className="py-2 pr-3 text-right">Almuerzos</th>
                  <th className="py-2 text-right">Colaciones Mej.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewRows.map((row, idx) => (
                  <tr key={`${row.rawCategory}-${row.rawArea}-${idx}`}>
                    <td className="py-2.5 pr-3 font-medium text-slate-800">
                      <span className="text-xs text-slate-500">{row.rawCategory} · </span>
                      {row.rawArea}
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={row.matchedAreaId ?? ''}
                        onChange={(e) => handleRemapRowArea(idx, e.target.value)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          row.matchedAreaId
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-red-400 bg-red-50 text-red-900'
                        }`}
                      >
                        <option value="">-- Seleccionar área --</option>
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
                    </td>
                    <td className="py-2.5 pr-3 text-right font-bold text-emerald-800">
                      {row.almuerzos}
                    </td>
                    <td className="py-2.5 text-right font-bold text-amber-700">
                      {row.colaciones}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tablero en Vivo por Categoría (~6 Hojas) con ajuste +1/-1 para atrasados */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Cupos Activos por Categoría y Área (Ajuste rápido de atrasados en vivo)
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {categories.map((category) => {
            const catAreas = areas.filter((a) => a.categoryId === category.id);
            if (catAreas.length === 0) return null;

            return (
              <div
                key={category.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                <div
                  className="flex items-center justify-between px-4 py-3 text-white"
                  style={{ backgroundColor: category.color }}
                >
                  <span className="font-bold tracking-tight">{category.name}</span>
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold">
                    {category.code}
                  </span>
                </div>

                <div className="divide-y divide-slate-100 p-3">
                  {catAreas.map((area) => {
                    const q = quotas.find((item) => item.areaId === area.id);
                    const almLimit = q?.almuerzoLimit ?? 0;
                    const almUsed = q?.almuerzoUsed ?? 0;
                    const colLimit = q?.colacionLimit ?? 0;
                    const colUsed = q?.colacionUsed ?? 0;

                    return (
                      <div
                        key={area.id}
                        className="flex flex-col gap-2.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-800">{area.name}</p>
                          <p className="text-xs text-slate-500">
                            Servidos hoy: {almUsed} Alm · {colUsed} Col
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          {/* Control Almuerzos */}
                          <div className="flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/60 px-2 py-1">
                            <span className="mr-1 text-[11px] font-bold text-emerald-800">
                              ALM
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                adjustQuotaDelta.mutate({
                                  quotaDate,
                                  areaId: area.id,
                                  mealType: 'almuerzo',
                                  delta: -1,
                                })
                              }
                              className="rounded-md p-1 text-emerald-800 hover:bg-emerald-200/70"
                              title="Restar 1 almuerzo"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-8 text-center text-sm font-extrabold text-emerald-950">
                              {almUsed}/{almLimit}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                adjustQuotaDelta.mutate({
                                  quotaDate,
                                  areaId: area.id,
                                  mealType: 'almuerzo',
                                  delta: 1,
                                })
                              }
                              className="rounded-md p-1 text-emerald-800 hover:bg-emerald-200/70"
                              title="Agregar 1 almuerzo atrasado"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Control Colaciones Mejoradas */}
                          <div className="flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/60 px-2 py-1">
                            <span className="mr-1 text-[11px] font-bold text-amber-800">
                              COL
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                adjustQuotaDelta.mutate({
                                  quotaDate,
                                  areaId: area.id,
                                  mealType: 'colacion',
                                  delta: -1,
                                })
                              }
                              className="rounded-md p-1 text-amber-800 hover:bg-amber-200/70"
                              title="Restar 1 colación mejorada"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-8 text-center text-sm font-extrabold text-amber-950">
                              {colUsed}/{colLimit}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                adjustQuotaDelta.mutate({
                                  quotaDate,
                                  areaId: area.id,
                                  mealType: 'colacion',
                                  delta: 1,
                                })
                              }
                              className="rounded-md p-1 text-amber-800 hover:bg-amber-200/70"
                              title="Agregar 1 colación mejorada atrasada"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
