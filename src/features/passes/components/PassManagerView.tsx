import { useEffect, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  Download,
  FolderPlus,
  Layers,
  Printer,
  QrCode,
  UserPlus,
} from 'lucide-react';
import type { Area, Category, PassType, QrPass } from '../../../domain/schemas';
import { usePassMutations } from '../hooks/usePassMutations';
import {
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
  onToggle,
}: {
  readonly pass: QrPass;
  readonly category: Category;
  readonly area: Area;
  readonly onToggle: (passId: string, active: boolean) => void;
}) {
  const [qrSrc, setQrSrc] = useState<string>('');

  useEffect(() => {
    let active = true;
    void generateQrDataUrl(pass.qrToken).then((url) => {
      if (active) setQrSrc(url);
    });
    return () => {
      active = false;
    };
  }, [pass.qrToken]);

  return (
    <div
      className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-2xs transition print:break-inside-avoid print:border-slate-400 ${
        pass.active ? 'border-slate-200' : 'border-slate-200 opacity-50'
      }`}
    >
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

      <div className="mt-3 flex items-center gap-2 print:hidden">
        <button
          type="button"
          onClick={() => void downloadWhatsappPassCardPng(pass, category, area)}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-2.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
        >
          <Download className="h-3.5 w-3.5" />
          PNG WhatsApp
        </button>
        <button
          type="button"
          onClick={() => onToggle(pass.id, !pass.active)}
          className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
        >
          {pass.active ? 'Pausar' : 'Activar'}
        </button>
      </div>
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

  const visiblePasses = passes.filter((p) =>
    filterCat === 'ALL' ? true : p.categoryId === filterCat,
  );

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

      {/* Filtro por categoría */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button
          type="button"
          onClick={() => setFilterCat('ALL')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
            filterCat === 'ALL'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200'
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
              onClick={() => setFilterCat(cat.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                filterCat === cat.id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white text-slate-700 border border-slate-200'
              }`}
            >
              {cat.name} ({count})
            </button>
          );
        })}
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
              onToggle={(passId, active) => toggleActive.mutate({ passId, active })}
            />
          );
        })}
      </div>
    </div>
  );
}
