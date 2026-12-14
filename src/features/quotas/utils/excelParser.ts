import readXlsxFile, { type CellValue } from 'read-excel-file/browser';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type { Area, Category, ExcelRowImport } from '../../../domain/schemas';

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cellToString(val: CellValue | null | undefined): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return '';
}

function cellToInt(val: CellValue | null | undefined): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
  }
  const raw = cellToString(val).replace(/[^\d-]/g, '');
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function matchAreaAndCategory(
  rawCategory: string,
  rawArea: string,
  categories: Category[],
  areas: Area[],
): { matchedAreaId: string | null; matchedCategoryId: string | null } {
  const normCat = normalizeText(rawCategory);
  const normArea = normalizeText(rawArea);

  const matchedCat =
    categories.find((c) => {
      const nc = normalizeText(c.name);
      return (
        normCat.length > 0 &&
        (nc === normCat || nc.includes(normCat) || normCat.includes(nc))
      );
    }) ?? null;

  const candidateAreas = matchedCat
    ? areas.filter((a) => a.categoryId === matchedCat.id)
    : areas;

  const exactArea =
    candidateAreas.find((a) => normalizeText(a.name) === normArea) ??
    candidateAreas.find((a) => {
      const na = normalizeText(a.name);
      return na.includes(normArea) || normArea.includes(na);
    }) ??
    areas.find((a) => normalizeText(a.name) === normArea) ??
    null;

  return {
    matchedAreaId: exactArea?.id ?? null,
    matchedCategoryId: exactArea?.categoryId ?? matchedCat?.id ?? null,
  };
}

/**
 * Lee el archivo .xlsx enviado por la secretaria.
 * Soporta tanto 1 hoja consolidada (Categoría | Área | Almuerzos | Colaciones Mejoradas)
 * como múltiples pestañas donde cada hoja representa una Categoría (~6 hojas).
 */
export async function parseSecretaryExcelFile(
  file: File,
  categories: Category[],
  areas: Area[],
): Promise<ExcelRowImport[]> {
  const sheets = await readXlsxFile(file);
  const importedRows: ExcelRowImport[] = [];

  for (const sheetObj of sheets) {
    const rows = sheetObj.data;
    if (rows.length === 0) continue;

    let headerRowIndex = -1;
    let colCategory = -1;
    let colArea = -1;
    let colAlmuerzo = -1;
    let colColacion = -1;

    for (let r = 0; r < Math.min(15, rows.length); r++) {
      const row = rows[r];
      if (!row) continue;

      let foundCat = -1;
      let foundArea = -1;
      let foundAlm = -1;
      let foundCol = -1;

      row.forEach((cellVal, colIdx) => {
        const text = normalizeText(cellToString(cellVal));
        if (!text) return;
        if (
          foundCat === -1 &&
          (text.includes('categoria') ||
            text.includes('empresa') ||
            text.includes('centro'))
        ) {
          foundCat = colIdx;
        } else if (
          foundArea === -1 &&
          (text.includes('area') ||
            text.includes('seccion') ||
            text.includes('departamento') ||
            text.includes('cuadrilla'))
        ) {
          foundArea = colIdx;
        } else if (foundAlm === -1 && text.includes('almuerzo')) {
          foundAlm = colIdx;
        } else if (
          foundCol === -1 &&
          (text.includes('colacion') ||
            text.includes('sandwich') ||
            text.includes('mejorada'))
        ) {
          foundCol = colIdx;
        }
      });

      if (foundArea !== -1 && (foundAlm !== -1 || foundCol !== -1)) {
        headerRowIndex = r;
        colCategory = foundCat;
        colArea = foundArea;
        colAlmuerzo = foundAlm;
        colColacion = foundCol;
        break;
      }
    }

    if (headerRowIndex === -1) {
      headerRowIndex = -1;
      colArea = 0;
      colAlmuerzo = 1;
      colColacion = 2;
    }

    for (let r = headerRowIndex + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;

      const rawArea = colArea >= 0 ? cellToString(row[colArea] ?? null) : '';
      if (!rawArea) continue;

      const normAreaCheck = normalizeText(rawArea);
      if (
        normAreaCheck === 'total' ||
        normAreaCheck === 'totales' ||
        normAreaCheck.startsWith('subtotal') ||
        normAreaCheck === 'area'
      ) {
        continue;
      }

      const rawCategory =
        colCategory >= 0
          ? cellToString(row[colCategory] ?? null)
          : sheetObj.sheet.trim();

      const almuerzos = colAlmuerzo >= 0 ? cellToInt(row[colAlmuerzo] ?? null) : 0;
      const colaciones = colColacion >= 0 ? cellToInt(row[colColacion] ?? null) : 0;

      if (almuerzos === 0 && colaciones === 0) continue;

      const { matchedAreaId, matchedCategoryId } = matchAreaAndCategory(
        rawCategory,
        rawArea,
        categories,
        areas,
      );

      importedRows.push({
        rawCategory: rawCategory || sheetObj.sheet,
        rawArea,
        matchedAreaId,
        matchedCategoryId,
        almuerzos,
        colaciones,
      });
    }
  }

  return importedRows;
}

export async function downloadSampleSecretaryExcel(
  categories: Category[],
  areas: Area[],
  quotaDate: string,
): Promise<void> {
  const sampleQuantities: Record<string, { alm: number; col: number }> = {
    Oficina: { alm: 10, col: 12 },
    Mantención: { alm: 14, col: 3 },
    'Oficina Packing': { alm: 8, col: 6 },
    'Línea Proceso': { alm: 35, col: 15 },
    'Frigorífico y Despacho': { alm: 12, col: 4 },
    Riego: { alm: 15, col: 2 },
    'Maquinaria Agrícola': { alm: 9, col: 0 },
    'Cuadrilla Cosecha 1': { alm: 28, col: 0 },
    'Cuadrilla Cosecha 2': { alm: 22, col: 0 },
    'Contratista Embalaje': { alm: 18, col: 5 },
  };

  const headerRow: Row = [
    {
      value: 'Categoría / Empresa',
      fontWeight: 'bold',
      backgroundColor: '#065f46',
      textColor: '#ffffff',
    },
    {
      value: 'Área',
      fontWeight: 'bold',
      backgroundColor: '#065f46',
      textColor: '#ffffff',
    },
    {
      value: 'Almuerzos',
      fontWeight: 'bold',
      backgroundColor: '#065f46',
      textColor: '#ffffff',
    },
    {
      value: 'Colaciones Mejoradas',
      fontWeight: 'bold',
      backgroundColor: '#065f46',
      textColor: '#ffffff',
    },
  ];

  const dataRows: Row[] = [headerRow];

  for (const cat of categories) {
    const catAreas = areas.filter((a) => a.categoryId === cat.id && a.active);
    for (const area of catAreas) {
      const sample = sampleQuantities[area.name] ?? { alm: 10, col: 0 };
      dataRows.push([
        { type: String, value: cat.name },
        { type: String, value: area.name },
        { type: Number, value: sample.alm },
        { type: Number, value: sample.col },
      ]);
    }
  }

  await writeXlsxFile(dataRows, {
    sheet: 'Pedido Casino Diario',
    stickyRowsCount: 1,
    columns: [{ width: 28 }, { width: 28 }, { width: 16 }, { width: 24 }],
  }).toFile(`Planilla_Secretaria_Casino_${quotaDate}.xlsx`);
}
