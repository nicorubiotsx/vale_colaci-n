import {
  type Area,
  type Category,
  type DailyQuota,
  type QrPass,
  getTodayIsoDate,
} from './schemas';

export const INITIAL_CATEGORIES: Category[] = [
  { id: 'cat-ovp', name: 'Oro Verde Packing', code: 'OVP', color: '#059669', sortOrder: 1 },
  { id: 'cat-ovf', name: 'Oro Verde Fundo', code: 'OVF', color: '#16a34a', sortOrder: 2 },
  { id: 'cat-con1', name: 'Contratista Cosecha', code: 'CCOS', color: '#d97706', sortOrder: 3 },
  { id: 'cat-con2', name: 'Contratista Packing', code: 'CPAC', color: '#ea580c', sortOrder: 4 },
  { id: 'cat-adm', name: 'Administración Central', code: 'ADM', color: '#2563eb', sortOrder: 5 },
  { id: 'cat-ext', name: 'Transporte y Externos', code: 'EXT', color: '#7c3aed', sortOrder: 6 },
];

export const INITIAL_AREAS: Area[] = [
  // Oro Verde Packing
  { id: 'area-ovp-man', categoryId: 'cat-ovp', name: 'Mantención', code: 'OVP-MAN', active: true },
  { id: 'area-ovp-ofi', categoryId: 'cat-ovp', name: 'Oficina Packing', code: 'OVP-OFI', active: true },
  { id: 'area-ovp-lin', categoryId: 'cat-ovp', name: 'Línea Proceso', code: 'OVP-LIN', active: true },
  { id: 'area-ovp-fri', categoryId: 'cat-ovp', name: 'Frigorífico y Despacho', code: 'OVP-FRI', active: true },
  { id: 'area-ovp-cal', categoryId: 'cat-ovp', name: 'Control de Calidad', code: 'OVP-CAL', active: true },

  // Oro Verde Fundo
  { id: 'area-ovf-rie', categoryId: 'cat-ovf', name: 'Riego', code: 'OVF-RIE', active: true },
  { id: 'area-ovf-maq', categoryId: 'cat-ovf', name: 'Maquinaria Agrícola', code: 'OVF-MAQ', active: true },
  { id: 'area-ovf-man', categoryId: 'cat-ovf', name: 'Mantención Fundo', code: 'OVF-MAN', active: true },
  { id: 'area-ovf-bod', categoryId: 'cat-ovf', name: 'Bodega Agroquímicos', code: 'OVF-BOD', active: true },

  // Contratistas
  { id: 'area-con1-c1', categoryId: 'cat-con1', name: 'Cuadrilla Cosecha 1', code: 'CCOS-C1', active: true },
  { id: 'area-con1-c2', categoryId: 'cat-con1', name: 'Cuadrilla Cosecha 2', code: 'CCOS-C2', active: true },
  { id: 'area-con2-emb', categoryId: 'cat-con2', name: 'Contratista Embalaje', code: 'CPAC-EMB', active: true },

  // Administración Central
  { id: 'area-adm-ofi', categoryId: 'cat-adm', name: 'Oficina', code: 'ADM-OFI', active: true },
  { id: 'area-adm-rrhh', categoryId: 'cat-adm', name: 'RRHH y Prevención', code: 'ADM-RRH', active: true },

  // Transporte y Externos
  { id: 'area-ext-cho', categoryId: 'cat-ext', name: 'Choferes y Visitas', code: 'EXT-CHO', active: true },
];

export const INITIAL_PASSES: QrPass[] = [
  {
    id: 'pass-1',
    qrToken: 'ADM-OFI-001',
    categoryId: 'cat-adm',
    areaId: 'area-adm-ofi',
    label: 'Camila Soto (Oficina)',
    rut: '18456789-2',
    passType: 'personal',
    defaultMeal: null,
    active: true,
  },
  {
    id: 'pass-2',
    qrToken: 'ADM-OFI-002',
    categoryId: 'cat-adm',
    areaId: 'area-adm-ofi',
    label: 'Rodrigo Muñoz (Oficina)',
    rut: '16234890-K',
    passType: 'personal',
    defaultMeal: null,
    active: true,
  },
  {
    id: 'pass-3',
    qrToken: 'OVP-MAN-001',
    categoryId: 'cat-ovp',
    areaId: 'area-ovp-man',
    label: 'Juan Pérez (Mantención)',
    rut: '14789123-5',
    passType: 'personal',
    defaultMeal: 'almuerzo',
    active: true,
  },
  {
    id: 'pass-4',
    qrToken: 'OVP-MAN-002',
    categoryId: 'cat-ovp',
    areaId: 'area-ovp-man',
    label: 'Pedro Rojas (Mantención)',
    rut: '17555432-1',
    passType: 'personal',
    defaultMeal: null,
    active: true,
  },
  {
    id: 'pass-5',
    qrToken: 'OVF-RIE-001',
    categoryId: 'cat-ovf',
    areaId: 'area-ovf-rie',
    label: 'Luis Contreras (Riego)',
    rut: '13998877-4',
    passType: 'personal',
    defaultMeal: 'almuerzo',
    active: true,
  },
  {
    id: 'pass-6',
    qrToken: 'CCOS-C1-001',
    categoryId: 'cat-con1',
    areaId: 'area-con1-c1',
    label: 'Pase Contratista #01',
    rut: null,
    passType: 'numbered',
    defaultMeal: 'almuerzo',
    active: true,
  },
  {
    id: 'pass-7',
    qrToken: 'CCOS-C1-002',
    categoryId: 'cat-con1',
    areaId: 'area-con1-c1',
    label: 'Pase Contratista #02',
    rut: null,
    passType: 'numbered',
    defaultMeal: 'almuerzo',
    active: true,
  },
  {
    id: 'pass-8',
    qrToken: 'CCOS-C1-SUP',
    categoryId: 'cat-con1',
    areaId: 'area-con1-c1',
    label: 'Capataz Cuadrilla Cosecha 1',
    rut: '12345678-9',
    passType: 'supervisor',
    defaultMeal: 'almuerzo',
    active: true,
  },
];

export function buildInitialQuotasForToday(): DailyQuota[] {
  const today = getTodayIsoDate();
  const nowIso = new Date().toISOString();

  return [
    {
      id: `q-${today}-ofi`,
      quotaDate: today,
      areaId: 'area-adm-ofi',
      almuerzoLimit: 10,
      colacionLimit: 12,
      almuerzoUsed: 0,
      colacionUsed: 0,
      updatedAt: nowIso,
    },
    {
      id: `q-${today}-ovp-man`,
      quotaDate: today,
      areaId: 'area-ovp-man',
      almuerzoLimit: 14,
      colacionLimit: 0,
      almuerzoUsed: 0,
      colacionUsed: 0,
      updatedAt: nowIso,
    },
    {
      id: `q-${today}-ovp-lin`,
      quotaDate: today,
      areaId: 'area-ovp-lin',
      almuerzoLimit: 35,
      colacionLimit: 15,
      almuerzoUsed: 0,
      colacionUsed: 0,
      updatedAt: nowIso,
    },
    {
      id: `q-${today}-ovf-rie`,
      quotaDate: today,
      areaId: 'area-ovf-rie',
      almuerzoLimit: 12,
      colacionLimit: 4,
      almuerzoUsed: 0,
      colacionUsed: 0,
      updatedAt: nowIso,
    },
    {
      id: `q-${today}-con1`,
      quotaDate: today,
      areaId: 'area-con1-c1',
      almuerzoLimit: 25,
      colacionLimit: 0,
      almuerzoUsed: 0,
      colacionUsed: 0,
      updatedAt: nowIso,
    },
  ];
}
