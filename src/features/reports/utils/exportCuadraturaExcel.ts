import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type { Area, Category, DailyQuota, MealLog } from '../../../domain/schemas';

export async function exportCuadraturaExcel(params: {
  startDate: string;
  endDate: string;
  categories: Category[];
  areas: Area[];
  quotas: DailyQuota[];
  logs: MealLog[];
}): Promise<void> {
  const { startDate, endDate, categories, areas, quotas, logs } = params;

  const summaryHeader: Row = [
    {
      value: 'Categoría / Centro Costo',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Área',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Almuerzos Pedidos (Excel)',
      fontWeight: 'bold',
      backgroundColor: '#065f46',
      textColor: '#ffffff',
    },
    {
      value: 'Almuerzos Servidos (QR)',
      fontWeight: 'bold',
      backgroundColor: '#065f46',
      textColor: '#ffffff',
    },
    {
      value: 'No Retirados Alm.',
      fontWeight: 'bold',
      backgroundColor: '#065f46',
      textColor: '#ffffff',
    },
    {
      value: 'Colaciones Pedidas (Excel)',
      fontWeight: 'bold',
      backgroundColor: '#b45309',
      textColor: '#ffffff',
    },
    {
      value: 'Colaciones Servidas (QR)',
      fontWeight: 'bold',
      backgroundColor: '#b45309',
      textColor: '#ffffff',
    },
    {
      value: 'No Retiradas Col.',
      fontWeight: 'bold',
      backgroundColor: '#b45309',
      textColor: '#ffffff',
    },
  ];

  const summaryRows: Row[] = [summaryHeader];

  for (const cat of categories) {
    const catAreas = areas.filter((a) => a.categoryId === cat.id);
    for (const area of catAreas) {
      const areaQuotas = quotas.filter((q) => q.areaId === area.id);
      const almLim = areaQuotas.reduce((s, q) => s + q.almuerzoLimit, 0);
      const almUsd = areaQuotas.reduce((s, q) => s + q.almuerzoUsed, 0);
      const colLim = areaQuotas.reduce((s, q) => s + q.colacionLimit, 0);
      const colUsd = areaQuotas.reduce((s, q) => s + q.colacionUsed, 0);

      if (almLim === 0 && colLim === 0 && almUsd === 0 && colUsd === 0) continue;

      summaryRows.push([
        { type: String, value: cat.name },
        { type: String, value: area.name },
        { type: Number, value: almLim },
        { type: Number, value: almUsd, fontWeight: 'bold' },
        { type: Number, value: Math.max(0, almLim - almUsd) },
        { type: Number, value: colLim },
        { type: Number, value: colUsd, fontWeight: 'bold' },
        { type: Number, value: Math.max(0, colLim - colUsd) },
      ]);
    }
  }

  const detailHeader: Row = [
    {
      value: 'Fecha',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Hora Escaneo',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Categoría',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Área',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Trabajador / Pase QR',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Tipo Ración',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Cantidad',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
    {
      value: 'Observaciones',
      fontWeight: 'bold',
      backgroundColor: '#0f172a',
      textColor: '#ffffff',
    },
  ];

  const detailRows: Row[] = [detailHeader];
  for (const log of logs) {
    const area = areas.find((a) => a.id === log.areaId);
    const cat = area ? categories.find((c) => c.id === area.categoryId) : undefined;
    const timeStr = new Date(log.scannedAt).toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    detailRows.push([
      { type: String, value: log.quotaDate },
      { type: String, value: timeStr },
      { type: String, value: cat?.name ?? '-' },
      { type: String, value: area?.name ?? '-' },
      { type: String, value: log.passLabel },
      {
        type: String,
        value: log.mealType === 'almuerzo' ? 'Almuerzo' : 'Colación Mejorada',
      },
      { type: Number, value: log.quantity },
      { type: String, value: log.notes ?? '' },
    ]);
  }

  await writeXlsxFile([
    {
      sheet: 'Resumen Cuadratura',
      data: summaryRows,
      stickyRowsCount: 1,
      columns: [
        { width: 26 },
        { width: 24 },
        { width: 22 },
        { width: 22 },
        { width: 18 },
        { width: 24 },
        { width: 24 },
        { width: 18 },
      ],
    },
    {
      sheet: 'Detalle Escaneos QR',
      data: detailRows,
      stickyRowsCount: 1,
      columns: [
        { width: 14 },
        { width: 15 },
        { width: 25 },
        { width: 24 },
        { width: 28 },
        { width: 20 },
        { width: 12 },
        { width: 28 },
      ],
    },
  ]).toFile(`Cuadratura_Casino_${startDate}_a_${endDate}.xlsx`);
}
