import type { KaryawanRecord, RosterShiftRecord } from '../types';

export const DEFAULT_WAREHOUSE_ID = 'gudang_1';
export const ALL_WAREHOUSES_TOKEN = '*';

export interface WorkBuildingOption {
  id: string;
  shortLabel: string;
  label: string;
  badgeClass: string;
}

/**
 * Daftar gedung kerja baku yang selaras 1-to-1 dengan `DEFAULT_WAREHOUSE_BUILDINGS`
 * pada `rackCapacityService.ts` dan sufiks `buildingBuckets` (`''`, `'-WH2'`, `'-BF'`).
 */
export const WORK_BUILDING_OPTIONS: WorkBuildingOption[] = [
  {
    id: 'gudang_1',
    shortLabel: 'WH 1',
    label: 'Gudang 1 — Ruko Warehouse (WH 1)',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  {
    id: 'gudang_3_wh_new',
    shortLabel: 'WH 2',
    label: 'Gudang 3 — Warehouse NEW (WH 2)',
    badgeClass:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  },
  {
    id: 'gudang_2_blok_f',
    shortLabel: 'Blok F',
    label: 'Gudang 2 — Blok F / Head Office',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
];

const BUILDING_BY_ID = new Map<string, WorkBuildingOption>(
  WORK_BUILDING_OPTIONS.map((b) => [b.id, b])
);

export function normalizeWarehouseIds(
  raw: string[] | string | null | undefined,
  fallbackToDefault = true
): string[] {
  if (!raw) {
    return fallbackToDefault ? [DEFAULT_WAREHOUSE_ID] : [];
  }
  const arr = Array.isArray(raw)
    ? raw
    : String(raw)
        .split(',')
        .map((s) => s.trim());

  const cleaned: string[] = [];
  for (const item of arr) {
    const token = String(item || '').trim();
    if (!token) continue;
    if (token === ALL_WAREHOUSES_TOKEN || token.toUpperCase() === 'ALL') {
      return [ALL_WAREHOUSES_TOKEN];
    }
    if (!cleaned.includes(token)) {
      cleaned.push(token);
    }
  }
  if (cleaned.length === 0) {
    return fallbackToDefault ? [DEFAULT_WAREHOUSE_ID] : [];
  }
  return cleaned;
}

export function getBuildingShortLabel(warehouseId?: string | null): string {
  const id = String(warehouseId || '').trim();
  if (!id) return '-';
  if (id === ALL_WAREHOUSES_TOKEN || id.toUpperCase() === 'ALL') return 'Semua Gedung';
  return BUILDING_BY_ID.get(id)?.shortLabel || id;
}

export function getBuildingDisplayName(warehouseId?: string | null): string {
  const id = String(warehouseId || '').trim();
  if (!id) return '-';
  if (id === ALL_WAREHOUSES_TOKEN || id.toUpperCase() === 'ALL') return 'Semua Gedung (Multi-Gedung)';
  return BUILDING_BY_ID.get(id)?.label || id;
}

export function getBuildingBadgeClass(warehouseId?: string | null): string {
  const id = String(warehouseId || '').trim();
  if (id === ALL_WAREHOUSES_TOKEN || id.toUpperCase() === 'ALL') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
  }
  return (
    BUILDING_BY_ID.get(id)?.badgeClass ||
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
  );
}

export function formatWarehouseIdsSummary(ids?: string[] | null): string {
  const norm = normalizeWarehouseIds(ids, true);
  if (norm.includes(ALL_WAREHOUSES_TOKEN)) return 'Semua Gedung';
  return norm.map((id) => getBuildingShortLabel(id)).join(', ');
}

/**
 * Resolusi gedung kerja efektif karyawan pada tanggal tertentu:
 * 1) Override harian di `roster_shift.warehouse_id` (+ `warehouse_ids_extra`) bila terisi
 * 2) Default penempatan di `karyawan.warehouse_ids`
 * 3) Fallback `['gudang_1']`
 */
export function resolveEmployeeWarehousesForDate(
  karyawan?: Pick<KaryawanRecord, 'warehouse_ids'> | null,
  roster?: Pick<RosterShiftRecord, 'warehouse_id' | 'warehouse_ids_extra'> | null
): string[] {
  const overridePrimary = String(roster?.warehouse_id || '').trim();
  const extras = Array.isArray(roster?.warehouse_ids_extra)
    ? roster!.warehouse_ids_extra.map((x) => String(x || '').trim()).filter(Boolean)
    : [];

  if (overridePrimary || extras.length > 0) {
    return normalizeWarehouseIds([overridePrimary, ...extras].filter(Boolean), true);
  }
  return normalizeWarehouseIds(karyawan?.warehouse_ids, true);
}

/**
 * Apakah `effectiveWarehouseIds` mencakup `targetWarehouseId`?
 */
export function isWarehouseCovered(
  effectiveWarehouseIds: string[] | null | undefined,
  targetWarehouseId?: string | null
): boolean {
  const target = String(targetWarehouseId || '').trim();
  if (!target) return true;
  const effective = normalizeWarehouseIds(effectiveWarehouseIds, false);
  if (effective.length === 0) return false;
  if (effective.includes(ALL_WAREHOUSES_TOKEN)) return true;
  return effective.includes(target);
}
