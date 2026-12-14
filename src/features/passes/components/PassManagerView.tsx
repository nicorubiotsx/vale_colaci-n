import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BadgeCheck,
  Check,
  Download,
  FileArchive,
  FileSpreadsheet,
  FolderPlus,
  Layers,
  Pencil,
  Printer,
  QrCode,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { Area, Category, PassType, QrPass } from '../../../domain/schemas';
import type { UpdatePassInput } from '../../../repositories/casinoRepository';
import { usePassMutations } from '../hooks/usePassMutations';
import {
  downloadSampleWorkersExcel,
  parseWorkersExcelFile,
  type ParsedWorkerExcelResult,
} from '../utils/passExcelUtils';
import {
  downloadPassesZip,
  downloadWhatsappPassCardPng,
  generateQrDataUrl,
} from '../utils/qrBadgeCanvas';

interface PassManagerViewProps {
  readonly categories: Category[];
  readonly areas: Area[];
  readonly passes: QrPass[];
}

function QrPassCardItem({
  pass,
  category,
  area,
  categories,
  areas,
  onToggle,
  onUpdate,
}: {
  readonly pass: QrPass;
  readonly category: Category;
  readonly area: Area;
  readonly categories: Category[];
  readonly areas: Area[];
  readonly onToggle: (passId: string, active: boolean) => void;
  readonly onUpdate: (input: UpdatePassInput) => Promise<QrPass>;
}) {
  const [qrSrc, setQrSrc] = useState<string>('');
  const [isEditing, setIsEditing] = useState(false);
  const [editLabel, setEditLabel] = useState(pass.label);
  const [editRut, setEditRut] = useState(pass.rut ?? '');
  const [editCatId, setEditCatId] = useState(pass.categoryId);
  const [editAreaId, setEditAreaId] = useState(pass.areaId);
  const [editType, setEditType] = useState<PassType>(pass.passType);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void generateQrDataUrl(pass.qrToken).then((url) => {
      if (active) setQrSrc(url);
    });
    return () => {
      active = false;
    };
  }, [pass.qrToken]);

  function openEdit() {
    setEditLabel(pass.label);
    setEditRut(pass.rut ?? '');
    setEditCatId(pass.categoryId);
    setEditAreaId(pass.areaId);
    setEditType(pass.passType);
    setIsEditing(true);
  }

  function handleEditCategoryChange(nextCatId: string) {
    setEditCatId(nextCatId);
    const firstArea = areas.find((a) => a.categoryId === nextCatId);
    if (firstArea) {
      setEditAreaId(firstArea.id);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editLabel.trim() || !editCatId || !editAreaId) return;
    setIsSaving(true);
    try {
      await onUpdate({
        passId: pass.id,
        categoryId: editCatId,
        areaId: editAreaId,
        label: editLabel.trim(),
        rut: editRut.trim() || null,
        passType: editType,
        defaultMeal: pass.defaultMeal,
      });
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  }

  const editAreas = areas.filter((a) => a.categoryId === editCatId);

  return (
    <div
      className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-2xs transition print:break-inside-avoid print:border-slate-400 ${
        pass.active ? 'border-slate-200' : 'border-slate-200 opacity-50'
      }`}
    >
      {isEditing ? (
        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-2.5 print:hidden">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold text-emerald-700">
              Editando {pass.qrToken}
            </span>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase">
              Nombre / Etiqueta
            </label>
            <input
              type="text"
              required
              value={editLabel}
              onChange={(e) => setEditLabel(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase">RUT</label>
            <input
              type="text"
              placeholder="Ej: 17.456.123-K"
              value={editRut}
              onChange={(e) => setEditRut(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase">
                Categoría
              </label>
              <select
                value={editCatId}
                onChange={(e) => handleEditCategoryChange(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase">
                Área
              </label>
              <select
                value={editAreaId}
                onChange={(e) => setEditAreaId(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                {editAreas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase">Tipo</label>
            <select
              value={editType}
              onChange={(e) => setEditType(e.target.value as PassType)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
            >
              <option value="personal">Nominal + Cédula</option>
              <option value="numbered">Contratista Reutilizable</option>
              <option value="supervisor">QR Capataz Cuadrilla</option>
            </select>
          </div>

          <div className="flex gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="flex-1 rounded-lg border border-slate-200 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" />
              Guardar
            </button>
          </div>
        </form>
      ) : (
        <>
          <div>
            <div
              className="mb-3 flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-extrabold text-white"
              style={{ backgroundColor: category.color }}
            >
              <span className="truncate">{category.name}</span>
              <span>{area.name}</span>
            </div>

            <div className="flex flex-col items-center text-center">
              {qrSrc ? (
                <img
                  src={qrSrc}
                  alt={`QR ${pass.label}`}
                  className="h-36 w-36 rounded-xl border border-slate-200 p-1"
                />
              ) : (
                <div className="h-36 w-36 animate-pulse rounded-xl bg-slate-100" />
              )}
              <p className="mt-2 text-sm font-extrabold text-slate-900">{pass.label}</p>
              <p className="font-mono text-[11px] font-semibold text-slate-500">
                {pass.qrToken}
                {pass.rut ? ` · RUT ${pass.rut}` : ''}
              </p>
              <span className="mt-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 uppercase">
                {pass.passType === 'personal'
                  ? 'Nominal + Cédula'
                  : pass.passType === 'numbered'
                    ? 'Contratista Reutilizable'
                    : 'QR Capataz Cuadrilla'}
              </span>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5 print:hidden">
            <button
              type="button"
              onClick={() => void downloadWhatsappPassCardPng(pass, category, area)}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-50 px-2 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              title="Descargar Tarjeta PNG WhatsApp"
            >
              <Download className="h-3.5 w-3.5" />
              PNG
            </button>
            <button
              type="button"
              onClick={openEdit}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              title="Editar datos del pase"
            >
              <Pencil className="h-3.5 w-3.5" />
              Editar
            </button>
            <button
              type="button"
              onClick={() => onToggle(pass.id, !pass.active)}
              className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              {pass.active ? 'Pausar' : 'Activar'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function PassManagerView({
  categories,
  areas,
  passes,
}: PassManagerViewProps) {
  const {
    createPass,
    updatePass,
    bulkCreatePasses,
    bulkCreateNumbered,
    toggleActive,
    createCategory,
    createArea,
  } = usePassMutations();

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    categories[0]?.id ?? '',
  );
  const filteredAreas = areas.filter((a) => a.categoryId === selectedCategoryId);
  const [selectedAreaId, setSelectedAreaId] = useState<string>(
    filteredAreas[0]?.id ?? areas[0]?.id ?? '',
  );

  const [label, setLabel] = useState('');
  const [rut, setRut] = useState('');
  const [passType, setPassType] = useState<PassType>('personal');
  const [batchCount, setBatchCount] = useState<number>(10);
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [filterArea, setFilterArea] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isZipping, setIsZipping] = useState(false);

  // Carga masiva desde Excel RR.HH.
  const [excelPreview, setExcelPreview] = useState<ParsedWorkerExcelResult | null>(null);
  const [excelImportMessage, setExcelImportMessage] = useState<string | null>(null);

  // Formularios rápidos para nuevas Categorías o Áreas
  const [showOrgSetup, setShowOrgSetup] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatCode, setNewCatCode] = useState('');
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaCode, setNewAreaCode] = useState('');

  function handleCategorySelect(catId: string) {
    setSelectedCategoryId(catId);
    const firstArea = areas.find((a) => a.categoryId === catId);
    if (firstArea) {
      setSelectedAreaId(firstArea.id);
    }
  }

  async function handleCreateSinglePass(e: FormEvent) {
    e.preventDefault();
    if (!label.trim() || !selectedAreaId || !selectedCategoryId) return;

    await createPass.mutateAsync({
      categoryId: selectedCategoryId,
      areaId: selectedAreaId,
      label: label.trim(),
      rut: rut.trim() || null,
      passType,
      defaultMeal: null,
    });
    setLabel('');
    setRut('');
  }

  async function handleCreateBatch() {
    const area = areas.find((a) => a.id === selectedAreaId);
    if (!area || batchCount < 1) return;
    await bulkCreateNumbered.mutateAsync({
      categoryId: area.categoryId,
      areaId: area.id,
      areaCode: area.code,
      count: batchCount,
      defaultMeal: null,
    });
  }

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault();
    if (!newCatName.trim() || !newCatCode.trim()) return;
    await createCategory.mutateAsync({
      name: newCatName.trim(),
      code: newCatCode.trim(),
      color: '#0f766e',
    });
    setNewCatName('');
    setNewCatCode('');
  }

  async function handleAddArea(e: FormEvent) {
    e.preventDefault();
    if (!newAreaName.trim() || !newAreaCode.trim() || !selectedCategoryId) return;
    await createArea.mutateAsync({
      categoryId: selectedCategoryId,
      name: newAreaName.trim(),
      code: newAreaCode.trim(),
    });
    setNewAreaName('');
    setNewAreaCode('');
  }

  async function handleWorkersExcelSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExcelImportMessage(null);
    const parsed = await parseWorkersExcelFile(file, categories, areas, passes);
    setExcelPreview(parsed);
  }

  async function handleConfirmExcelImport() {
    if (!excelPreview || excelPreview.validRows.length === 0) return;
    const created = await bulkCreatePasses.mutateAsync(
      excelPreview.validRows.map((row) => ({
        categoryId: row.categoryId,
        areaId: row.areaId,
        label: row.label,
        rut: row.rut,
        passType: row.passType,
        defaultMeal: null,
      })),
    );
    setExcelPreview(null);
    setExcelImportMessage(
      `Se generaron ${created.length} pases QR nuevos desde la nómina Excel.`,
    );
  }

  function handleSelectFilterCategory(catId: string) {
    setFilterCat(catId);
    if (catId !== 'ALL') {
      const currentArea = areas.find((a) => a.id === filterArea);
      if (currentArea && currentArea.categoryId !== catId) {
        setFilterArea('ALL');
      }
    }
  }

  const areasForFilterSelect =
    filterCat === 'ALL' ? areas : areas.filter((a) => a.categoryId === filterCat);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const normalizedRutQuery = normalizedQuery.replace(/[^0-9k]/g, '');

  const visiblePasses = passes.filter((p) => {
    if (filterCat !== 'ALL' && p.categoryId !== filterCat) return false;
    if (filterArea !== 'ALL' && p.areaId !== filterArea) return false;
    if (!normalizedQuery) return true;
    const matchLabel = p.label.toLowerCase().includes(normalizedQuery);
    const matchToken = p.qrToken.toLowerCase().includes(normalizedQuery);
    const matchRut = p.rut
      ? p.rut.toLowerCase().includes(normalizedQuery) ||
        (normalizedRutQuery.length >= 2 &&
          p.rut.toLowerCase().replace(/[^0-9k]/g, '').includes(normalizedRutQuery))
      : false;
    return matchLabel || matchToken || matchRut;
  });

  async function handleDownloadZip() {
    const entries: Array<{ pass: QrPass; category: Category; area: Area }> = [];
    for (const pass of visiblePasses) {
      const category = categories.find((c) => c.id === pass.categoryId);
      const area = areas.find((a) => a.id === pass.areaId);
      if (category && area) {
        entries.push({ pass, category, area });
      }
    }
    if (entries.length === 0) return;
    setIsZipping(true);
    try {
      await downloadPassesZip(entries);
    } finally {
      setIsZipping(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center print:hidden">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Pases QR Permanentes (Se generan 1 sola vez)
          </h2>
          <p className="text-sm text-slate-600">
            Descarga la tarjeta PNG para enviarla por WhatsApp al trabajador o imprime credenciales
            plastificadas reutilizables para contratistas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowOrgSetup((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
          >
            <FolderPlus className="h-4 w-4" />
            Categorías y Áreas
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            Imprimir Credenciales (1 vez)
          </button>
        </div>
      </div>

      {/* Configuración opcional de nuevas Categorías (~6 hojas) o Áreas */}
      {showOrgSetup && (
        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 md:grid-cols-2 print:hidden">
          <form onSubmit={(e) => void handleAddCategory(e)} className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-slate-900">
              Agregar Nueva Categoría / Empresa
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Ej: Contratista Fruta Sur"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Código (CFS)"
                value={newCatCode}
                onChange={(e) => setNewCatCode(e.target.value)}
                className="w-28 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm uppercase"
              />
              <button
                type="submit"
                className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
              >
                Crear
              </button>
            </div>
          </form>

          <form onSubmit={(e) => void handleAddArea(e)} className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-slate-900">
              Agregar Nueva Área a{' '}
              {categories.find((c) => c.id === selectedCategoryId)?.name ?? 'Categoría'}
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Ej: Taller Eléctrico"
                value={newAreaName}
                onChange={(e) => setNewAreaName(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Cód (OVP-TEL)"
                value={newAreaCode}
                onChange={(e) => setNewAreaCode(e.target.value)}
                className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm uppercase"
              />
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
              >
                Agregar Área
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Creadores de Pases: Individual con RUT o Lote Numerado Contratistas */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 print:hidden">
        <form
          onSubmit={(e) => void handleCreateSinglePass(e)}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-emerald-700" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Nuevo Pase Individual (Planta / Oficina / Capataz)
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-slate-600">Categoría</label>
              <select
                value={selectedCategoryId}
                onChange={(e) => handleCategorySelect(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600">Área</label>
              <select
                value={selectedAreaId}
                onChange={(e) => setSelectedAreaId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                {filteredAreas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-slate-600">
                Nombre Trabajador
              </label>
              <input
                type="text"
                required
                placeholder="Ej: Daniela Morales"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600">
                RUT (Opcional — habilita Carnet)
              </label>
              <input
                type="text"
                placeholder="Ej: 17.456.123-K"
                value={rut}
                onChange={(e) => setRut(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <select
              value={passType}
              onChange={(e) => setPassType(e.target.value as PassType)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
            >
              <option value="personal">Trabajador Individual (1 uso/día)</option>
              <option value="supervisor">Capataz / Supervisor (Valida Cuadrilla)</option>
            </select>

            <button
              type="submit"
              disabled={createPass.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <QrCode className="h-4 w-4" />
              Generar Pase QR
            </button>
          </div>
        </form>

        {/* Generador Masivo para Contratistas sin Nómina */}
        <div className="flex flex-col justify-between rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-xs">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-amber-700" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Lote de QRs Numerados para Contratistas (Sin Nombres)
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              Ideal cuando la cuadrilla rota personal a diario. Crea tarjetas permanentes{' '}
              <strong>Pase #01, #02...</strong> reutilizables toda la temporada. Cada tarjeta solo
              puede pasar <strong>1 vez al día</strong> y se bloquean automáticamente al cumplirse
              el cupo que envió la secretaria hoy.
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-bold text-slate-700">
                Área / Contratista destino
              </label>
              <select
                value={selectedAreaId}
                onChange={(e) => setSelectedAreaId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold"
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

            <div className="w-24">
              <label className="block text-xs font-bold text-slate-700">Cantidad</label>
              <input
                type="number"
                min={1}
                max={100}
                value={batchCount}
                onChange={(e) => setBatchCount(Math.max(1, Number(e.target.value)))}
                className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-bold"
              />
            </div>

            <button
              type="button"
              disabled={bulkCreateNumbered.isPending}
              onClick={() => void handleCreateBatch()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-amber-700"
            >
              <BadgeCheck className="h-4 w-4" />
              Crear {batchCount} Pases
            </button>
          </div>
        </div>
      </div>

      {/* Carga Masiva Nómina RR.HH. desde Excel */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-xs print:hidden">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-indigo-700" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Importación Masiva desde Excel RR.HH. (Nómina con o sin RUT)
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Carga decenas de trabajadores de una sola vez. Columnas: Categoría, Área, Nombre,
              RUT (opcional) y Tipo (Personal / Capataz).
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void downloadSampleWorkersExcel(categories, areas)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-50"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar Plantilla .xlsx
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-800">
              <Upload className="h-3.5 w-3.5" />
              Subir Excel Nómina
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => void handleWorkersExcelSelected(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {excelImportMessage && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900">
            <span>{excelImportMessage}</span>
            <button
              type="button"
              onClick={() => setExcelImportMessage(null)}
              className="text-emerald-700 underline"
            >
              Cerrar
            </button>
          </div>
        )}

        {excelPreview && (
          <div className="mt-4 space-y-3 rounded-xl border border-indigo-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-slate-800">
                Vista previa: {excelPreview.validRows.length} válidos ·{' '}
                {excelPreview.errors.length} observaciones
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setExcelPreview(null)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  disabled={excelPreview.validRows.length === 0 || bulkCreatePasses.isPending}
                  onClick={() => void handleConfirmExcelImport()}
                  className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {bulkCreatePasses.isPending
                    ? 'Generando...'
                    : `Importar ${excelPreview.validRows.length} Trabajadores`}
                </button>
              </div>
            </div>

            {excelPreview.errors.length > 0 && (
              <div className="max-h-28 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                {excelPreview.errors.map((err) => (
                  <p key={`${err.rowNumber}-${err.rawLabel}`}>
                    <strong>Fila {err.rowNumber}</strong> ({err.rawLabel}): {err.reason}
                  </p>
                ))}
              </div>
            )}

            {excelPreview.validRows.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                    <tr>
                      <th className="px-3 py-1.5">Trabajador</th>
                      <th className="px-3 py-1.5">RUT</th>
                      <th className="px-3 py-1.5">Categoría / Área</th>
                      <th className="px-3 py-1.5">Tipo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {excelPreview.validRows.map((r) => (
                      <tr key={`${r.rowNumber}-${r.label}`}>
                        <td className="px-3 py-1.5 font-semibold text-slate-900">{r.label}</td>
                        <td className="px-3 py-1.5 font-mono text-slate-600">
                          {r.rut ?? 'Sin RUT'}
                        </td>
                        <td className="px-3 py-1.5 text-slate-700">
                          {r.categoryName} · {r.areaName}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">{r.passType}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Buscador, Filtro por Categoría/Área y Descarga ZIP masiva */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs print:hidden">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              placeholder="Buscar por nombre, RUT o código QR (ej: 17.456, Juan, OVP-001)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-3 pl-9 text-xs font-medium text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-hidden"
            />
          </div>

          <select
            value={filterArea}
            onChange={(e) => setFilterArea(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700"
          >
            <option value="ALL">Todas las Áreas ({areasForFilterSelect.length})</option>
            {areasForFilterSelect.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={visiblePasses.length === 0 || isZipping}
            onClick={() => void handleDownloadZip()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <FileArchive className="h-4 w-4" />
            {isZipping
              ? 'Empaquetando ZIP...'
              : `Descargar ZIP WhatsApp (${visiblePasses.length})`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSelectFilterCategory('ALL')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
              filterCat === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            Todas ({passes.length})
          </button>
          {categories.map((cat) => {
            const count = passes.filter((p) => p.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectFilterCategory(cat.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                  filterCat === cat.id
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-200 bg-white text-slate-700'
                }`}
              >
                {cat.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Grilla de Tarjetas QR */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 print:grid-cols-3">
        {visiblePasses.map((pass) => {
          const category = categories.find((c) => c.id === pass.categoryId);
          const area = areas.find((a) => a.id === pass.areaId);
          if (!category || !area) return null;
          return (
            <QrPassCardItem
              key={pass.id}
              pass={pass}
              category={category}
              area={area}
              categories={categories}
              areas={areas}
              onToggle={(passId, active) => toggleActive.mutate({ passId, active })}
              onUpdate={(input) => updatePass.mutateAsync(input)}
            />
          );
        })}
      </div>
    </div>
  );
}
