import readXlsxFile from 'read-excel-file/browser';
import writeXlsxFile from 'write-excel-file/browser';
import { normalizeChileanRut } from '../../../domain/qrPayload';
import type { Area, Category, PassType, QrPass } from '../../../domain/schemas';

export interface ParsedWorkerRow {
  readonly rowNumber: number;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly areaId: string;
  readonly areaName: string;
  readonly label: string;
  readonly rut: string | null;
  readonly passType: PassType;
}

export interface ParsedWorkerError {
  readonly rowNumber: number;
  readonly rawLabel: string;
  readonly reason: string;
}

export interface ParsedWorkerExcelResult {
  readonly validRows: ParsedWorkerRow[];
  readonly errors: ParsedWorkerError[];
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parsePassType(raw: unknown): PassType {
  const norm = normalizeHeader(raw);
  if (norm.includes('capataz') || norm.includes('supervisor') || norm.includes('cuadrilla')) {
    return 'supervisor';
  }
  if (norm.includes('numer') || norm.includes('tarjeta')) {
    return 'numbered';
  }
  return 'personal';
}

export async function downloadSampleWorkersExcel(
  categories: Category[],
  areas: Area[],
): Promise<void> {
  const headerRow = [
    { value: 'Categoría', fontWeight: 'bold' as const, backgroundColor: '#065f46', textColor: '#ffffff' },
    { value: 'Área', fontWeight: 'bold' as const, backgroundColor: '#065f46', textColor: '#ffffff' },
    { value: 'Nombre Trabajador', fontWeight: 'bold' as const, backgroundColor: '#065f46', textColor: '#ffffff' },
    { value: 'RUT (Opcional)', fontWeight: 'bold' as const, backgroundColor: '#065f46', textColor: '#ffffff' },
    { value: 'Tipo (Personal / Capataz)', fontWeight: 'bold' as const, backgroundColor: '#065f46', textColor: '#ffffff' },
  ];

  const firstArea = areas[0];
  const firstCat = firstArea
    ? categories.find((c) => c.id === firstArea.categoryId)
    : categories[0];
  const secondArea = areas[1] ?? firstArea;
  const secondCat = secondArea
    ? categories.find((c) => c.id === secondArea.categoryId)
    : firstCat;

  const sampleRows = [
    [
      { value: firstCat?.name ?? 'Oro Verde Packing' },
      { value: firstArea?.name ?? 'Oficina' },
      { value: 'Camila González Rojas' },
      { value: '18.234.567-8' },
      { value: 'Personal' },
    ],
    [
      { value: secondCat?.name ?? 'Oro Verde Fundo' },
      { value: secondArea?.name ?? 'Mantención' },
      { value: 'Roberto Fuentes (Capataz)' },
      { value: '14.900.123-K' },
      { value: 'Capataz' },
    ],
  ];

  await writeXlsxFile([headerRow, ...sampleRows], {
    sheet: 'Nómina QR',
    stickyRowsCount: 1,
    columns: [
      { width: 24 },
      { width: 22 },
      { width: 28 },
      { width: 16 },
      { width: 22 },
    ],
  }).toFile('Plantilla_Nomina_Trabajadores_QR.xlsx');
}

export async function parseWorkersExcelFile(
  file: File,
  categories: Category[],
  areas: Area[],
  existingPasses: QrPass[],
): Promise<ParsedWorkerExcelResult> {
  const sheets = await readXlsxFile(file);
  const firstNonEmpty = sheets.find((s) => s.data.length > 0);
  const rows = firstNonEmpty?.data ?? [];

  if (rows.length < 2) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 1,
          rawLabel: file.name,
          reason: 'El archivo Excel no contiene filas de trabajadores.',
        },
      ],
    };
  }

  const headerCells = (rows[0] ?? []).map((cell) => normalizeHeader(cell));
  const findCol = (keywords: string[], fallbackIdx: number): number => {
    const idx = headerCells.findIndex((h) => keywords.some((kw) => h.includes(kw)));
    return idx !== -1 ? idx : fallbackIdx;
  };

  const catCol = findCol(['categ', 'empresa', 'hoja'], 0);
  const areaCol = findCol(['area', 'secc', 'depto', 'cuadrilla'], 1);
  const nameCol = findCol(['nombre', 'trabajador', 'persona', 'label'], 2);
  const rutCol = findCol(['rut', 'run', 'cedula', 'dni'], 3);
  const typeCol = findCol(['tipo', 'rol', 'pase'], 4);

  const existingRuts = new Set(
    existingPasses
      .map((p) => p.rut)
      .filter((r): r is string => Boolean(r)),
  );
  const seenRutsInFile = new Set<string>();

  const validRows: ParsedWorkerRow[] = [];
  const errors: ParsedWorkerError[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const rawCat = String(row[catCol] ?? '').trim();
    const rawArea = String(row[areaCol] ?? '').trim();
    const rawName = String(row[nameCol] ?? '').trim();
    const rawRut = String(row[rutCol] ?? '').trim();
    const rawType = row[typeCol];

    if (!rawCat && !rawArea && !rawName && !rawRut) {
      continue;
    }

    const rowNumber = i + 1;
    if (!rawName) {
      errors.push({
        rowNumber,
        rawLabel: rawArea || `Fila ${rowNumber}`,
        reason: 'Falta el nombre del trabajador.',
      });
      continue;
    }

    const catNorm = normalizeHeader(rawCat);
    const matchedCat = catNorm
      ? categories.find(
          (c) =>
            normalizeHeader(c.name) === catNorm ||
            normalizeHeader(c.code) === catNorm,
        )
      : undefined;

    const areaNorm = normalizeHeader(rawArea);
    const candidateAreas = matchedCat
      ? areas.filter((a) => a.categoryId === matchedCat.id)
      : areas;

    const matchedArea = areaNorm
      ? candidateAreas.find(
          (a) =>
            normalizeHeader(a.name) === areaNorm ||
            normalizeHeader(a.code) === areaNorm,
        )
      : undefined;

    if (!matchedArea) {
      errors.push({
        rowNumber,
        rawLabel: rawName,
        reason: matchedCat
          ? `Área "${rawArea || '-'}" no encontrada en "${matchedCat.name}".`
          : `No se encontró el área "${rawArea || '-'}" (Categoría: "${rawCat || '-'}").`,
      });
      continue;
    }

    const finalCat =
      matchedCat ?? categories.find((c) => c.id === matchedArea.categoryId);
    if (!finalCat) {
      errors.push({
        rowNumber,
        rawLabel: rawName,
        reason: 'El área seleccionada no tiene categoría válida.',
      });
      continue;
    }

    let cleanRut: string | null = null;
    if (rawRut) {
      const normalized = normalizeChileanRut(rawRut);
      if (normalized.length < 8) {
        errors.push({
          rowNumber,
          rawLabel: rawName,
          reason: `RUT inválido: "${rawRut}".`,
        });
        continue;
      }
      if (existingRuts.has(normalized) || seenRutsInFile.has(normalized)) {
        errors.push({
          rowNumber,
          rawLabel: rawName,
          reason: `El RUT ${normalized} ya tiene un pase registrado.`,
        });
        continue;
      }
      seenRutsInFile.add(normalized);
      cleanRut = normalized;
    }

    validRows.push({
      rowNumber,
      categoryId: finalCat.id,
      categoryName: finalCat.name,
      areaId: matchedArea.id,
      areaName: matchedArea.name,
      label: rawName,
      rut: cleanRut,
      passType: parsePassType(rawType),
    });
  }

  return { validRows, errors };
}
