import {
  getSystemDocs,
  saveSystemDoc,
  getAreaFromLokasi,
  normalizeLokasi,
  registerDynamicAreaAndLocationRules,
  getRegisteredAreaRule,
  supabaseFetch,
} from './supabase';
import {
  cleanProductName,
  inferCategoryFromProductName,
  lookupCategoryByName,
  resolveProductName,
  resolveProductDisplaySize,
} from '../utils/sortUtils';
import {
  getSkuSlowMovingRank,
  isSkuSlowMoving,
  normalizeSlowMovingWindowDays,
  type SlowMovingWindowDays,
  type SkuVelocityInfo,
} from './skuVelocityService';
import type { ProductItem, StockRealtimeItem } from '../types';
import { recordActivity } from './activityLogService';

export type { SlowMovingWindowDays, SkuVelocityInfo };
export type StorageCategoryGroup =
  | 'AKSESORIS'
  | 'SALE_SPECIAL'
  | 'SLOW_MOVING'
  | 'DRESS_SET_JUMPSUIT'
  | 'BOTTOM'
  | 'TOP';

export const RACK_CAPACITY_DOC_ID = 'rack_capacity_config_v1';
const LOCAL_STORAGE_KEY = 'wms_rack_capacity_config_v1';
const WATERMARK_STORAGE_KEY = 'wms_rack_capacity_updated_at_v1';
const RACK_CONFIG_SWR_MS = 60_000;

let lastRackConfigFetchedAt = 0;
let inflightRackConfigPromise: Promise<RackCapacityConfig> | null = null;

export type RackZoneColor = 'rose' | 'blue' | 'emerald' | 'amber' | 'purple' | 'cyan' | 'slate';

export type PickingPriorityLevel = 1 | 2 | 3 | 4 | 6;

export interface CustomAreaDefinition {
  id: string;
  name: string;
  shortLabel?: string;
  color: RackZoneColor;
  /** 1=Utama, 2=Kolian, 3=Blok F/Live, 4=OnProgress, 6=DO NOT PICK (Perbaikan/Arsip) */
  pickingPriority: PickingPriorityLevel;
  /** Apakah lokasi pada area ini ikut muncul sebagai saran lokasi di Pengecekan SJ */
  eligibleForPengecekanSJ: boolean;
  /** Jika true, rak pada area ini tidak dibatasi kapasitas maksimal (seperti OnProgress) */
  isUnlimitedCapacity?: boolean;
  isBuiltIn?: boolean;
  description?: string;
}

export interface DealposComparisonGroup {
  id: string;
  label: string;
  color: RackZoneColor;
  /** Nama Area WMS (mis. Warehouse, Kolian, Blok F, Gudang 3) yang digabung fisiknya ke kelompok ini */
  wmsAreas: string[];
  /** Daftar kode channel DealPOS (mis. MAP, LIVE, STUDIO, PERMAK, DEFECT, QC, WH, SHP, LMP) yang dijumlahkan sebagai angka DP */
  dealposChannels: string[];
  /** Opsional: jika hasil penjumlahan dealposChannels = 0, ambil dari channel cadangan ini */
  fallbackChannels?: string[];
  /** Area placeholder saat angka DealPOS > 0 namun fisik di rak masih 0 */
  fallbackAreaOnDpOnly?: string;
  isDefault?: boolean;
}

export const DEFAULT_CUSTOM_AREAS: CustomAreaDefinition[] = [
  {
    id: 'area_warehouse',
    name: 'Warehouse',
    shortLabel: 'Warehouse',
    color: 'blue',
    pickingPriority: 1,
    eligibleForPengecekanSJ: true,
    isUnlimitedCapacity: false,
    isBuiltIn: true,
    description: 'Rak penyimpanan utama siap ambil (A–E dan prefix gudang utama)',
  },
  {
    id: 'area_kolian',
    name: 'Kolian',
    shortLabel: 'Koli',
    color: 'amber',
    pickingPriority: 2,
    eligibleForPengecekanSJ: true,
    isUnlimitedCapacity: false,
    isBuiltIn: true,
    description: 'Penyimpanan stok cadangan/kolian (R, V, Z)',
  },
  {
    id: 'area_blok_f',
    name: 'Blok F',
    shortLabel: 'Blok F',
    color: 'purple',
    pickingPriority: 3,
    eligibleForPengecekanSJ: false,
    isUnlimitedCapacity: false,
    isBuiltIn: true,
    description: 'Area Live & Studio (SHOPEE, TIKTOK, IGLIVE, STUDIO)',
  },
  {
    id: 'area_transit',
    name: 'Transit',
    shortLabel: 'Transit',
    color: 'emerald',
    pickingPriority: 1,
    eligibleForPengecekanSJ: true,
    isUnlimitedCapacity: false,
    isBuiltIn: true,
    description: 'Area transit penerimaan/bongkar (X001–X100)',
  },
  {
    id: 'area_aksesoris',
    name: 'Aksesoris',
    shortLabel: 'Aksesoris',
    color: 'purple',
    pickingPriority: 1,
    eligibleForPengecekanSJ: true,
    isUnlimitedCapacity: false,
    isBuiltIn: true,
    description: 'Aksesoris pendukung (BELT, CARD, GIFT, BOX)',
  },
  {
    id: 'area_onprogress',
    name: 'OnProgress',
    shortLabel: 'OnProgress',
    color: 'cyan',
    pickingPriority: 4,
    eligibleForPengecekanSJ: true,
    isUnlimitedCapacity: true,
    isBuiltIn: true,
    description: 'Penanda virtual stok sedang proses (NEW### / BIS###, kapasitas tanpa batas)',
  },
  {
    id: 'area_perbaikan',
    name: 'Perbaikan',
    shortLabel: 'Perbaikan',
    color: 'rose',
    pickingPriority: 6,
    eligibleForPengecekanSJ: false,
    isUnlimitedCapacity: false,
    isBuiltIn: true,
    description: 'Cuci (CC), Permak (PMK), Defect (DF), Sortir — dikecualikan dari picking otomatis',
  },
  {
    id: 'area_staging',
    name: 'Staging',
    shortLabel: 'Staging',
    color: 'slate',
    pickingPriority: 6,
    eligibleForPengecekanSJ: false,
    isUnlimitedCapacity: true,
    isBuiltIn: true,
    description: 'Lokasi meja packing Online & cek SJ Offline (DO NOT PICK, tetap masuk komparasi DealPOS)',
  },
];

export const DEFAULT_DEALPOS_COMPARISON_GROUPS: DealposComparisonGroup[] = [
  {
    id: 'comp_commercial',
    label: 'Siap Jual (Gudang Utama)',
    color: 'blue',
    wmsAreas: ['Warehouse', 'Kolian', 'Koli', 'Blok F', 'Transit', 'Aksesoris', 'OnProgress', 'Staging'],
    dealposChannels: ['MAP', 'LIVE', 'STUDIO'],
    fallbackChannels: ['WH'],
    fallbackAreaOnDpOnly: 'Warehouse',
    isDefault: true,
  },
  {
    id: 'comp_perbaikan',
    label: 'Area Perbaikan',
    color: 'rose',
    wmsAreas: ['Perbaikan', 'Sortir'],
    dealposChannels: ['PERMAK', 'DEFECT', 'QC'],
    fallbackChannels: [],
    fallbackAreaOnDpOnly: 'Perbaikan',
    isDefault: true,
  },
];

export interface WarehouseBuilding {
  id: string;
  name: string;
  shortName: string;
  rukoCount: number;
  widthMultiplier: number; // 1 = 4m (1 ruko), 2 = 8m (2 ruko gandeng)
  floorsCount: number;
  floorLabels: string[];
  description?: string;
  docKey: string;
  storageKey: string;
}

export const DEFAULT_WAREHOUSE_BUILDINGS: WarehouseBuilding[] = [
  {
    id: 'gudang_1',
    name: 'Gudang 1 — Ruko Warehouse',
    shortName: 'Gudang 1 (Warehouse)',
    rukoCount: 1,
    widthMultiplier: 1,
    floorsCount: 4,
    floorLabels: [
      'Lt.1 Studio & Jahit',
      'Lt.2 Rak C & D',
      'Lt.3 Rak A & B',
      'Lt.4 Kolian (R/V/Z)',
    ],
    description: 'Ruko utama penyimpanan rak A–E & kolian R/V',
    docKey: 'warehouse_3d_layout_v1',
    storageKey: 'wms3d',
  },
  {
    id: 'gudang_2_blok_f',
    name: 'Gudang 2 — Ruko Blok F (Office)',
    shortName: 'Gudang 2 (Blok F)',
    rukoCount: 2,
    widthMultiplier: 2,
    floorsCount: 4,
    floorLabels: [
      'Lt.1 Blok F (Studio, Shopee, TikTok)',
      'Lt.2 Office & Operasional',
      'Lt.3 Ruang Kerja & Meeting',
      'Lt.4 Arsip & Penyimpanan',
    ],
    description: '2× Ruko Blok F untuk Studio, Live Shopee/TikTok & Office',
    docKey: 'warehouse_3d_layout_blok_f',
    storageKey: 'wms3d_gudang_2_blok_f',
  },
  {
    id: 'gudang_3_wh_new',
    name: 'Gudang 3 — Ruko Warehouse NEW',
    shortName: 'Gudang 3 (WH NEW)',
    rukoCount: 1,
    widthMultiplier: 1,
    floorsCount: 4,
    floorLabels: [
      'Lt.1 Penerimaan & Operasional',
      'Lt.2 Rak Lantai 2',
      'Lt.3 Rak Lantai 3',
      'Lt.4 Kolian / Cadangan',
    ],
    description: 'Ruko Warehouse NEW (4 lantai, prefix diatur via Setup)',
    docKey: 'warehouse_3d_layout_wh_new',
    storageKey: 'wms3d_gudang_3_wh_new',
  },
];

export type StorageContainerType = 'RACK' | 'KOLI_BOX';
export type StorageRoleTag = 'AUTO' | 'MAIN_RACK' | 'ACTIVE_KOLI' | 'OVERHEAD_KOLI' | 'REPAIR_KOLI';

export interface RackUnitConfig {
  id: string;
  zoneId: string;
  unitIndex: number;
  label: string;
  columns: 3 | 4;
  tierLocations: string[];          // Ordered top-to-bottom e.g. ['F001','F002','F003','F004']
  overheadKoliLocations: string[];  // Ordered left-to-right e.g. ['KF001','KF002','KF003','KF004']
}

export interface RackZoneRule {
  id: string;
  area: string;         // e.g. 'Warehouse', 'Koli', 'Blok F', 'Aksesoris', 'Transit', 'Perbaikan'
  zoneName: string;     // e.g. 'Rak A', 'Rak B', 'Rak C', 'Rak D'
  prefix: string;       // e.g. 'A', 'B', 'C', 'D', 'R', 'BELT', 'SORTIR'
  startNum: number;     // e.g. 1
  endNum: number;       // e.g. 100
  padLength: number;    // e.g. 3 -> A001..A100 (0 means exact/static list or no padding)
  staticLocations?: string[]; // Optional explicit list like ['TIKTOK', 'SHOPEE', 'STUDIO']
  category: string;     // e.g. 'Dress', 'Bottom', 'Top', 'Sale'
  defaultMaxCapacity: number; // e.g. 25, 40, 35, 50 (0 jika isUnlimitedCapacity)
  isUnlimitedCapacity?: boolean;
  color: RackZoneColor;
  warehouseId?: string; // Target building ID (e.g. 'gudang_1', 'gudang_2_blok_f', 'gudang_3_wh_new')
  storageType?: StorageContainerType;
  /** Optional explicit role tag: MAIN_RACK (A-E, F-J), ACTIVE_KOLI (R/V/Z/X), OVERHEAD_KOLI (KA..KJ), REPAIR_KOLI (CC/DF/PMK/TRANSIT) */
  storageRole?: StorageRoleTag;
  /** Explicit tag indicating this zone is a Rak Utama target for replenish & picking */
  isMainRack?: boolean;
  /** When false, entire zone is Non-Aktif (hidden when empty, excluded from capacity totals & replenish) */
  isActive?: boolean;
  /** Optional partial inactive ranges/codes inside this zone, e.g. "F025-F048, 50" */
  inactiveRanges?: string;
  levelsPerUnit?: number;
  defaultColumnsPerUnit?: 3 | 4;
  tierOrder?: 'TOP_TO_BOTTOM' | 'BOTTOM_TO_TOP';
  overheadKoliPrefix?: string;
  overheadKoliDefaultCapacity?: number;
}

export function getDefaultWarehouseIdForZone(
  zone: Pick<RackZoneRule, 'area' | 'prefix' | 'staticLocations' | 'id'>
): string {
  const areaLower = String(zone.area || '').trim().toLowerCase();
  const idLower = String(zone.id || '').trim().toLowerCase();
  if (areaLower === 'blok f' || idLower.startsWith('zone_blok_f')) {
    return 'gudang_2_blok_f';
  }
  if (
    areaLower === 'warehouse 2' ||
    areaLower === 'wh 2' ||
    areaLower === 'wh2' ||
    idLower.includes('wh2') ||
    idLower.includes('wh_2') ||
    idLower.includes('warehouse_2')
  ) {
    return 'gudang_3_wh_new';
  }
  return 'gudang_1';
}

export interface RackLocationOverride {
  lokasi: string;
  maxCapacity: number;
  category?: string;
  area?: string;
  warehouseId?: string;
  notes?: string;
  isCustomLocation?: boolean;
  /** When false, location is Non-Aktif (hidden when empty, excluded from capacity totals & replenish) */
  isActive?: boolean;
  /** Optional explicit Rak Utama tag override */
  isMainRack?: boolean;
}

export interface AbcdToKoliRuleConfig {
  minStockThreshold: number;      // e.g. 25: Hanya evaluasi SKU jika stok di rak ABCD >= 25 pcs
  mandatoryPickingBuffer: number; // e.g. 10: Minimal 10 pcs WAJIB tertinggal di rak ABCD untuk picker
  evacuatePercent: number;        // e.g. 60: Persentase kuantitas yang dipindahkan ke kolian
}

export const DEFAULT_ABCD_TO_KOLI_RULE: AbcdToKoliRuleConfig = {
  minStockThreshold: 25,
  mandatoryPickingBuffer: 10,
  evacuatePercent: 60,
};

export type PickingChannelId = 'online' | 'sj_store' | 'peminjaman' | 'manual_retur';
export type PickingSourceStepType = 'BUILDING' | 'STORE' | 'REPAIR';
export type PickingRackSortOrder = 'RACK_ASC' | 'QTY_DESC' | 'QTY_ASC';

export interface PickingSourceStep {
  id: string;
  type: PickingSourceStepType;
  buildingId?: string;
  label?: string;
  enabled: boolean;
}

export interface PickingChannelStrategy {
  channelId: PickingChannelId;
  label: string;
  steps: PickingSourceStep[];
  includeOnProgressAsP1: boolean;
  splitPickingByBuilding: boolean;
  splitBlokF: boolean;
  rackSortOrder: PickingRackSortOrder;
}

export const DEFAULT_PICKING_CHANNEL_PRIORITY_ORDER: PickingChannelId[] = [
  'online',
  'manual_retur',
  'peminjaman',
  'sj_store',
];

export function getDefaultPickingStrategies(
  buildings: WarehouseBuilding[] = DEFAULT_WAREHOUSE_BUILDINGS
): Record<PickingChannelId, PickingChannelStrategy> {
  const bList = buildings.length > 0 ? buildings : DEFAULT_WAREHOUSE_BUILDINGS;
  const wh1 = bList.find((b) => b.id === 'gudang_1') || bList[0];
  const blokF = bList.find((b) => b.id === 'gudang_2_blok_f');
  const wh2 = bList.find((b) => b.id === 'gudang_3_wh_new');
  const extraBuildings = bList.filter(
    (b) => b.id !== wh1?.id && b.id !== blokF?.id && b.id !== wh2?.id
  );

  const makeSteps = (
    primaryOrder: Array<{ id: string; type: PickingSourceStepType; buildingId?: string; label: string; enabled: boolean }>
  ): PickingSourceStep[] => {
    const steps: PickingSourceStep[] = [...primaryOrder];
    for (const ex of extraBuildings) {
      steps.push({
        id: `step_bld_${ex.id}`,
        type: 'BUILDING',
        buildingId: ex.id,
        label: ex.shortName || ex.name,
        enabled: true,
      });
    }
    return steps;
  };

  const b1 = wh1 ? { id: 'step_bld_gudang_1', type: 'BUILDING' as const, buildingId: wh1.id, label: wh1.shortName || wh1.name } : null;
  const b2 = wh2 ? { id: 'step_bld_gudang_3_wh_new', type: 'BUILDING' as const, buildingId: wh2.id, label: wh2.shortName || wh2.name } : null;
  const bHo = blokF ? { id: 'step_bld_gudang_2_blok_f', type: 'BUILDING' as const, buildingId: blokF.id, label: blokF.shortName || blokF.name } : null;

  return {
    online: {
      channelId: 'online',
      label: 'Online / Marketplace',
      steps: makeSteps([
        ...(b1 ? [{ ...b1, enabled: true }] : []),
        ...(b2 ? [{ ...b2, enabled: true }] : []),
        ...(bHo ? [{ ...bHo, enabled: true }] : []),
        { id: 'step_store', type: 'STORE', label: 'Tarik Stok Store', enabled: true },
        { id: 'step_repair', type: 'REPAIR', label: 'Alternatif Perbaikan (Wajib QC)', enabled: true },
      ]),
      includeOnProgressAsP1: true,
      splitPickingByBuilding: false,
      splitBlokF: true,
      rackSortOrder: 'RACK_ASC',
    },
    sj_store: {
      channelId: 'sj_store',
      label: 'Surat Jalan Store',
      steps: makeSteps([
        ...(b2 ? [{ ...b2, enabled: true }] : []),
        ...(b1 ? [{ ...b1, enabled: true }] : []),
        ...(bHo ? [{ ...bHo, enabled: false }] : []),
        { id: 'step_store', type: 'STORE', label: 'Tarik Stok Store', enabled: false },
        { id: 'step_repair', type: 'REPAIR', label: 'Alternatif Perbaikan (Wajib QC)', enabled: false },
      ]),
      includeOnProgressAsP1: true,
      splitPickingByBuilding: false,
      splitBlokF: false,
      rackSortOrder: 'RACK_ASC',
    },
    peminjaman: {
      channelId: 'peminjaman',
      label: 'Peminjaman (LIVE / Studio)',
      steps: makeSteps([
        ...(b2 ? [{ ...b2, enabled: true }] : []),
        ...(b1 ? [{ ...b1, enabled: true }] : []),
        ...(bHo ? [{ ...bHo, enabled: true }] : []),
        { id: 'step_store', type: 'STORE', label: 'Tarik Stok Store', enabled: true },
        { id: 'step_repair', type: 'REPAIR', label: 'Alternatif Perbaikan (Wajib QC)', enabled: true },
      ]),
      includeOnProgressAsP1: true,
      splitPickingByBuilding: false,
      splitBlokF: true,
      rackSortOrder: 'RACK_ASC',
    },
    manual_retur: {
      channelId: 'manual_retur',
      label: 'Manual Shipment / Retur',
      steps: makeSteps([
        ...(b1 ? [{ ...b1, enabled: true }] : []),
        ...(b2 ? [{ ...b2, enabled: true }] : []),
        ...(bHo ? [{ ...bHo, enabled: true }] : []),
        { id: 'step_store', type: 'STORE', label: 'Tarik Stok Store', enabled: true },
        { id: 'step_repair', type: 'REPAIR', label: 'Alternatif Perbaikan (Wajib QC)', enabled: true },
      ]),
      includeOnProgressAsP1: true,
      splitPickingByBuilding: false,
      splitBlokF: true,
      rackSortOrder: 'RACK_ASC',
    },
  };
}

export interface RackCapacityConfig {
  version: number;
  updatedAt: string;
  updatedBy?: string;
  buildings?: WarehouseBuilding[];
  customAreas?: CustomAreaDefinition[];
  dealposComparisonGroups?: DealposComparisonGroup[];
  zones: RackZoneRule[];
  rackUnits?: RackUnitConfig[];
  overrides: Record<string, RackLocationOverride>;
  evacuationRule?: AbcdToKoliRuleConfig;
  refillMaxPerSkuAbcd?: number;
  refillTriggerThreshold?: number;          // Default 3 pcs (Refill ditrigger jika total stok SKU di ABCD <= threshold, tidak perlu tunggu 0)
  safeOccupancyCapPercent?: number;         // Default 75% (Kapasitas maksimum aman rak tujuan agar tidak sesak)
  consolidationDistanceThreshold?: number;  // Default 3 nomor rak (Toleransi jarak penyatuan SKU terpencar)
  /** Ambang hari tanpa penjualan (Online + Store, ytd>0) untuk klasifikasi Slow Moving ke Rak E (WH 1) / I (WH 2). Default 60. */
  slowMovingWindowDays?: SlowMovingWindowDays;
  pickingStrategies?: Record<PickingChannelId, PickingChannelStrategy>;
  pickingChannelPriorityOrder?: PickingChannelId[];
  reservationTtlHours?: number;
  enableAutoStagingTransfer?: boolean;
}

export interface RackSkuItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  updated_at?: string;
}

export type RackStatusLevel = 'EMPTY' | 'SAFE' | 'WARNING' | 'FULL' | 'OVERLOAD';

export interface ComputedRackSlot {
  lokasi: string;
  area: string;
  warehouseId?: string;
  zoneId: string;
  zoneName: string;
  category: string;
  color: RackZoneColor;
  currentQty: number;
  simulatedQty: number;
  maxCapacity: number;
  fillPercent: number;          // Real fill % (can exceed 100%)
  simulatedPercent: number;     // Simulated fill %
  availableSpace: number;       // max(0, maxCapacity - currentQty)
  overCapacityQty: number;      // max(0, currentQty - maxCapacity)
  skuCount: number;
  items: RackSkuItem[];
  status: RackStatusLevel;
  simulatedStatus: RackStatusLevel;
  isOverridden: boolean;
  isUnlimitedCapacity?: boolean;
  isInactive?: boolean;
  isMainRack?: boolean;
  storageRole?: Exclude<StorageRoleTag, 'AUTO'> | 'OTHER';
  storageType?: StorageContainerType;
  notes?: string;
}

export function isSemanticKoliCode(lokasi: string): boolean {
  const l = String(lokasi || '').trim().toUpperCase();
  return /^K[A-Z]-?\d{1,4}$/i.test(l);
}

/**
 * Parses partial inactive location ranges inside a zone.
 * Accepts: "F025-F048", "F025..048", "25-48" (auto-prefixed with zone.prefix), "F025, F026, 30".
 */
export function parseInactiveLocationsSet(
  zone: Pick<RackZoneRule, 'prefix' | 'inactiveRanges' | 'padLength'>
): Set<string> {
  const result = new Set<string>();
  const raw = String(zone.inactiveRanges || '').trim();
  if (!raw) return result;
  const zonePref = String(zone.prefix || '').trim().toUpperCase();
  const zonePad = Math.max(0, Number(zone.padLength ?? 3));

  const formatNum = (pref: string, n: number, padLen: number) =>
    `${pref}${padLen > 0 ? String(n).padStart(padLen, '0') : String(n)}`;

  const tokens = raw
    .toUpperCase()
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const tok of tokens) {
    // 1. Numeric-only range: 25-48 or 25..48
    const numRange = tok.match(/^(\d+)(?:-|\.\.)(\d+)$/);
    if (numRange && zonePref) {
      const lo = Math.min(parseInt(numRange[1], 10), parseInt(numRange[2], 10));
      const hi = Math.max(parseInt(numRange[1], 10), parseInt(numRange[2], 10));
      if (hi - lo <= 1500) {
        const padLen = Math.max(zonePad, numRange[1].length, numRange[2].length);
        for (let n = lo; n <= hi; n++) {
          result.add(formatNum(zonePref, n, padLen));
          if (zonePad > 0 && zonePad !== padLen) result.add(formatNum(zonePref, n, zonePad));
        }
      }
      continue;
    }

    // 2. Prefix range: F025-F048 or F025-048 or F025..F048
    const prefRange = tok.match(/^([A-Z]+)(\d+)(?:-|\.\.)([A-Z]*)(\d+)$/);
    if (prefRange) {
      const [, p1, sStr, p2, eStr] = prefRange;
      if (!p2 || p2 === p1) {
        const lo = Math.min(parseInt(sStr, 10), parseInt(eStr, 10));
        const hi = Math.max(parseInt(sStr, 10), parseInt(eStr, 10));
        if (hi - lo <= 1500) {
          const padLen = Math.max(sStr.length, eStr.length, p1 === zonePref ? zonePad : 0);
          for (let n = lo; n <= hi; n++) {
            result.add(formatNum(p1, n, padLen));
          }
        }
        continue;
      }
    }

    // 3. Single numeric token: 25 -> F025
    if (/^\d+$/.test(tok) && zonePref) {
      const n = parseInt(tok, 10);
      result.add(formatNum(zonePref, n, zonePad));
      continue;
    }

    result.add(tok);
  }
  return result;
}

/**
 * Classifies the operational storage role of a zone matching WMS rules:
 * - MAIN_RACK: Active picking display racks (WH 1: A-E, WH 2: F-J, or explicit isMainRack tag)
 * - ACTIVE_KOLI: Active buffer Koli stock (R, V, Z, X)
 * - OVERHEAD_KOLI: Semantic overhead Koli above main racks (K + rack prefix, e.g. KA, KF, KI)
 * - REPAIR_KOLI: Repair/non-sellable stock (CC, DF, PMK, SORTIR, literal TRANSIT)
 */
export function resolveZoneStorageRole(
  zone: Pick<RackZoneRule, 'area' | 'prefix' | 'staticLocations' | 'isMainRack' | 'storageRole'>
): Exclude<StorageRoleTag, 'AUTO'> | 'OTHER' {
  if (zone.storageRole && zone.storageRole !== 'AUTO') {
    return zone.storageRole;
  }
  if (zone.isMainRack === true) {
    return 'MAIN_RACK';
  }
  const areaUp = String(zone.area || '').trim().toUpperCase();
  const prefUp = String(zone.prefix || '').trim().toUpperCase();
  const statics = (zone.staticLocations || []).map((s) => String(s || '').trim().toUpperCase());

  if (
    areaUp === 'PERBAIKAN' ||
    areaUp === 'SORTIR' ||
    statics.includes('TRANSIT') ||
    prefUp === 'TRANSIT' ||
    prefUp === 'SORTIR' ||
    ['CC', 'DF', 'PMK'].includes(prefUp)
  ) {
    return 'REPAIR_KOLI';
  }
  if (isSemanticKoliCode(`${prefUp}001`) || /^K[A-Z]$/.test(prefUp)) {
    return 'OVERHEAD_KOLI';
  }
  if (
    areaUp === 'KOLIAN' ||
    areaUp === 'KOLI' ||
    ['R', 'V', 'Z', 'X'].includes(prefUp)
  ) {
    return 'ACTIVE_KOLI';
  }
  if (
    areaUp === 'BLOK F' ||
    areaUp === 'ONPROGRESS' ||
    areaUp === 'STAGING' ||
    areaUp === 'AKSESORIS'
  ) {
    return 'OTHER';
  }
  if (
    areaUp === 'WAREHOUSE' ||
    areaUp === 'WAREHOUSE 2' ||
    /^[A-J]$/.test(prefUp)
  ) {
    return 'MAIN_RACK';
  }
  return 'OTHER';
}

export function resolveZoneIsMainRack(
  zone: Pick<RackZoneRule, 'area' | 'prefix' | 'staticLocations' | 'isMainRack' | 'storageRole'>
): boolean {
  if (typeof zone.isMainRack === 'boolean') return zone.isMainRack;
  return resolveZoneStorageRole(zone) === 'MAIN_RACK';
}

export function getSuggestedOverheadKoliPrefix(prefix: string): string {
  const clean = String(prefix || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return '';
  return clean.startsWith('K') ? clean : `K${clean}`;
}

export function resolveZoneStorageType(
  zoneOrArea: Pick<RackZoneRule, 'area' | 'storageType'> | string
): StorageContainerType {
  if (typeof zoneOrArea === 'object' && zoneOrArea) {
    if (zoneOrArea.storageType === 'RACK' || zoneOrArea.storageType === 'KOLI_BOX') {
      return zoneOrArea.storageType;
    }
    const a = String(zoneOrArea.area || '').trim().toUpperCase();
    if (a === 'KOLIAN' || a === 'KOLI' || a === 'PERBAIKAN' || a === 'TRANSIT') {
      return 'KOLI_BOX';
    }
    return 'RACK';
  }
  const a = String(zoneOrArea || '').trim().toUpperCase();
  if (a === 'KOLIAN' || a === 'KOLI' || a === 'PERBAIKAN' || a === 'TRANSIT') {
    return 'KOLI_BOX';
  }
  return 'RACK';
}

export function isUnlimitedCapacityArea(area: string, lokasi?: string): boolean {
  const a = (area || '').trim().toUpperCase();
  const l = (lokasi || '').trim().toUpperCase();
  if (a === 'ONPROGRESS' || a === 'STAGING' || l === 'ONLINE' || l === 'OFFLINE' || /^(NEW|BIS)\d{3}$/.test(l)) {
    return true;
  }
  const dyn = getRegisteredAreaRule(a);
  if (dyn?.isUnlimitedCapacity) return true;
  return false;
}

export type RecommendationMoveType =
  | 'REFILL_KOLI'
  | 'RELOKASI_OVERLOAD'
  | 'EVAKUASI_KOLI'
  | 'KONSOLIDASI_SKU'
  | 'REPLENISH_WH1'
  | 'TARIK_WH2'
  | 'MANUAL';

export interface SimulationMove {
  id: string;
  fromLokasi: string;
  toLokasi: string;
  sku: string;
  nama_produk: string;
  size?: string;
  category?: string;
  moveType?: RecommendationMoveType;
  qty: number;
  createdAt: string;
}

export interface EnrichedCatalogEntry {
  sku: string;
  nama_produk: string;
  size: string;
  kategori: string;
}

const enrichedCatalogCache = new WeakMap<ProductItem[], Map<string, EnrichedCatalogEntry>>();

export function buildEnrichedCatalogMap(productCatalog: ProductItem[] = []): Map<string, EnrichedCatalogEntry> {
  if (Array.isArray(productCatalog)) {
    const cached = enrichedCatalogCache.get(productCatalog);
    if (cached) return cached;
  }

  const map = new Map<string, EnrichedCatalogEntry>();
  if (!Array.isArray(productCatalog) || productCatalog.length === 0) {
    return map;
  }

  const nameToCat = new Map<string, string>();
  for (let i = 0; i < productCatalog.length; i++) {
    const item = productCatalog[i];
    if (!item) continue;
    const rawCat = String(
      (item as Record<string, unknown>).kategori ||
        item.category ||
        item.c ||
        (item as Record<string, unknown>).jenis ||
        ''
    ).trim();
    if (rawCat && rawCat !== '-' && rawCat.toUpperCase() !== 'PHYSICAL STOCK') {
      const rawName = String(
        item.n || item.p || (item as Record<string, unknown>).nama_produk || ''
      ).trim().toLowerCase();
      if (rawName && !nameToCat.has(rawName)) {
        nameToCat.set(rawName, rawCat);
      }
    }
  }

  for (let i = 0; i < productCatalog.length; i++) {
    const item = productCatalog[i];
    if (!item) continue;
    const sku = String(item.k || (item as Record<string, unknown>).sku || '')
      .trim()
      .toUpperCase();
    if (!sku) continue;
    const rawName = String(
      item.n || item.p || (item as Record<string, unknown>).nama_produk || sku
    ).trim();
    const nama_produk =
      resolveProductName(sku, rawName, item as any) || cleanProductName(rawName) || rawName || sku;
    const rawMasterSize = String(item.s || (item as Record<string, unknown>).size || '');
    const size = resolveProductDisplaySize(sku, rawMasterSize, rawMasterSize) || '-';
    const rawCat = String(
      (item as Record<string, unknown>).kategori ||
        item.category ||
        item.c ||
        (item as Record<string, unknown>).jenis ||
        ''
    ).trim();
    const lowerName = nama_produk.trim().toLowerCase();
    const kategori =
      rawCat && rawCat !== '-' && rawCat.toUpperCase() !== 'PHYSICAL STOCK'
        ? rawCat
        : nameToCat.get(lowerName) ||
          lookupCategoryByName(nama_produk) ||
          inferCategoryFromProductName(nama_produk) ||
          'CLOTHING';
    map.set(sku, { sku, nama_produk, size, kategori });
  }

  enrichedCatalogCache.set(productCatalog, map);
  return map;
}

export const DEFAULT_RACK_ZONES: RackZoneRule[] = [
  {
    id: 'zone_wh_a',
    area: 'Warehouse',
    zoneName: 'Lokasi A',
    prefix: 'A',
    startNum: 1,
    endNum: 48,
    padLength: 3,
    category: 'Dress, Set, Jumpsuit',
    defaultMaxCapacity: 75,
    color: 'rose',
  },
  {
    id: 'zone_wh_b',
    area: 'Warehouse',
    zoneName: 'Lokasi B',
    prefix: 'B',
    startNum: 1,
    endNum: 43,
    padLength: 3,
    category: 'Bottom',
    defaultMaxCapacity: 75,
    color: 'blue',
  },
  {
    id: 'zone_wh_c',
    area: 'Warehouse',
    zoneName: 'Lokasi C',
    prefix: 'C',
    startNum: 1,
    endNum: 95,
    padLength: 3,
    category: 'Top',
    defaultMaxCapacity: 80,
    color: 'emerald',
  },
  {
    id: 'zone_wh_d',
    area: 'Warehouse',
    zoneName: 'Lokasi D',
    prefix: 'D',
    startNum: 1,
    endNum: 15,
    padLength: 3,
    category: 'Sale / Special Conditions',
    defaultMaxCapacity: 75,
    color: 'amber',
  },
  {
    id: 'zone_wh_e',
    area: 'Warehouse',
    zoneName: 'Lokasi E',
    prefix: 'E',
    startNum: 1,
    endNum: 50,
    padLength: 3,
    category: 'Slow Moving',
    defaultMaxCapacity: 75,
    color: 'purple',
  },
  {
    id: 'zone_transit',
    area: 'Transit',
    zoneName: 'Area Transit X',
    prefix: 'X',
    startNum: 1,
    endNum: 30,
    padLength: 3,
    category: 'Transit',
    defaultMaxCapacity: 40,
    color: 'cyan',
  },
  {
    id: 'zone_aksesoris',
    area: 'Aksesoris',
    zoneName: 'Area Aksesoris',
    prefix: 'BELT',
    startNum: 0,
    endNum: 0,
    padLength: 0,
    staticLocations: ['BELT', 'CARD', 'GIFT', 'BOX'],
    category: 'Aksesoris',
    defaultMaxCapacity: 80,
    color: 'purple',
  },
  {
    id: 'zone_koli_r',
    area: 'Kolian',
    zoneName: 'Lokasi Koli R',
    prefix: 'R',
    startNum: 1,
    endNum: 100,
    padLength: 3,
    category: 'Koli R',
    defaultMaxCapacity: 40,
    color: 'amber',
  },
  {
    id: 'zone_koli_v',
    area: 'Kolian',
    zoneName: 'Lokasi Koli V',
    prefix: 'V',
    startNum: 1,
    endNum: 30,
    padLength: 3,
    category: 'Koli V',
    defaultMaxCapacity: 40,
    color: 'purple',
  },
  {
    id: 'zone_koli_z',
    area: 'Kolian',
    zoneName: 'Lokasi Koli Z',
    prefix: 'Z',
    startNum: 1,
    endNum: 68,
    padLength: 3,
    category: 'Koli Z',
    defaultMaxCapacity: 40,
    color: 'emerald',
  },
  {
    id: 'zone_blok_f_shopee',
    area: 'Blok F',
    zoneName: 'SHOPEE',
    prefix: 'SHOPEE',
    startNum: 0,
    endNum: 0,
    padLength: 0,
    staticLocations: ['SHOPEE'],
    category: 'Live Shopee',
    defaultMaxCapacity: 400,
    color: 'amber',
  },
  {
    id: 'zone_blok_f_tiktok',
    area: 'Blok F',
    zoneName: 'TIKTOK',
    prefix: 'TIKTOK',
    startNum: 0,
    endNum: 0,
    padLength: 0,
    staticLocations: ['TIKTOK'],
    category: 'Live TikTok',
    defaultMaxCapacity: 250,
    color: 'purple',
  },
  {
    id: 'zone_blok_f_iglive',
    area: 'Blok F',
    zoneName: 'IGLIVE',
    prefix: 'IGLIVE',
    startNum: 0,
    endNum: 0,
    padLength: 0,
    staticLocations: ['IGLIVE'],
    category: 'Instagram Live',
    defaultMaxCapacity: 250,
    color: 'rose',
  },
  {
    id: 'zone_blok_f_studio',
    area: 'Blok F',
    zoneName: 'STUDIO',
    prefix: 'STUDIO',
    startNum: 0,
    endNum: 0,
    padLength: 0,
    staticLocations: ['STUDIO'],
    category: 'Display Studio',
    defaultMaxCapacity: 500,
    color: 'cyan',
  },
  {
    id: 'zone_perbaikan_cc',
    area: 'Perbaikan',
    zoneName: 'Area Perbaikan Noda',
    prefix: 'CC',
    startNum: 1,
    endNum: 10,
    padLength: 3,
    category: 'Cuci (CC)',
    defaultMaxCapacity: 50,
    color: 'cyan',
  },
  {
    id: 'zone_perbaikan_pmk',
    area: 'Perbaikan',
    zoneName: 'Area Perbaikan Permak',
    prefix: 'PMK',
    startNum: 1,
    endNum: 15,
    padLength: 3,
    category: 'Permak (PMK)',
    defaultMaxCapacity: 50,
    color: 'amber',
  },
  {
    id: 'zone_perbaikan_df',
    area: 'Perbaikan',
    zoneName: 'Area Perbaikan Defect',
    prefix: 'DF',
    startNum: 1,
    endNum: 50,
    padLength: 3,
    category: 'Defect (DF)',
    defaultMaxCapacity: 50,
    color: 'rose',
  },
  {
    id: 'zone_perbaikan_sortir',
    area: 'Perbaikan',
    zoneName: 'SORTIR',
    prefix: 'SORTIR',
    startNum: 0,
    endNum: 0,
    padLength: 0,
    staticLocations: ['SORTIR'],
    category: 'Sortir (Perbaikan)',
    defaultMaxCapacity: 100,
    color: 'emerald',
  },
  {
    id: 'zone_onprogress_new',
    area: 'OnProgress',
    zoneName: 'OnProgress — NEW (Virtual)',
    prefix: 'NEW',
    startNum: 0,
    endNum: 0,
    padLength: 3,
    category: 'Stok Virtual NEW',
    defaultMaxCapacity: 0,
    isUnlimitedCapacity: true,
    color: 'cyan',
  },
  {
    id: 'zone_onprogress_bis',
    area: 'OnProgress',
    zoneName: 'OnProgress — BIS (Virtual)',
    prefix: 'BIS',
    startNum: 0,
    endNum: 0,
    padLength: 3,
    category: 'Stok Virtual BIS',
    defaultMaxCapacity: 0,
    isUnlimitedCapacity: true,
    color: 'purple',
  },
  {
    id: 'zone_staging',
    area: 'Staging',
    zoneName: 'Area Staging (Meja Packing & Cek SJ)',
    prefix: 'STG',
    startNum: 0,
    endNum: 0,
    padLength: 0,
    staticLocations: ['ONLINE', 'OFFLINE'],
    category: 'Staging',
    defaultMaxCapacity: 0,
    isUnlimitedCapacity: true,
    color: 'slate',
    warehouseId: 'gudang_1',
    storageType: 'KOLI_BOX',
  },
];

const DEFAULT_ZONE_AREA_BY_ID = new Map<string, string>(
  DEFAULT_RACK_ZONES.map((z) => [z.id, z.area])
);

function syncDynamicRulesFromConfig(
  zones: RackZoneRule[],
  overrides: Record<string, RackLocationOverride> = {},
  customAreas: CustomAreaDefinition[] = DEFAULT_CUSTOM_AREAS
): void {
  const zonePatterns = zones.map((z) => {
    const defaultArea = DEFAULT_ZONE_AREA_BY_ID.get(z.id);
    // Zona baru (bukan ID default) atau zona bawaan yang Area-nya diubah user dievaluasi sebelum regex bawaan
    const isCustomOverride = !defaultArea || defaultArea.toLowerCase() !== String(z.area || '').trim().toLowerCase();
    return {
      area: z.area,
      prefix: z.prefix,
      startNum: z.startNum,
      endNum: z.endNum,
      staticLocations: z.staticLocations,
      isCustomOverride,
    };
  });

  const overridePatterns = Object.entries(overrides || {})
    .filter(([, ov]) => Boolean(ov && String(ov.area || '').trim()))
    .map(([lokasi, ov]) => ({
      lokasi,
      area: String(ov.area || '').trim(),
    }));

  const areaRules = (customAreas || []).map((a) => ({
    name: a.name,
    pickingPriority: a.pickingPriority,
    eligibleForPengecekanSJ: a.eligibleForPengecekanSJ,
    isUnlimitedCapacity: Boolean(a.isUnlimitedCapacity),
    color: a.color,
  }));

  registerDynamicAreaAndLocationRules({
    zones: zonePatterns,
    overrides: overridePatterns,
    areas: areaRules,
  });
}

export function getDefaultRackCapacityConfig(): RackCapacityConfig {
  const defaultZones = DEFAULT_RACK_ZONES.map((z) => ({
    ...z,
    warehouseId: z.warehouseId || getDefaultWarehouseIdForZone(z),
  }));
  const defaultAreas = DEFAULT_CUSTOM_AREAS.map((a) => ({ ...a }));
  const defaultComparison = DEFAULT_DEALPOS_COMPARISON_GROUPS.map((g) => ({
    ...g,
    wmsAreas: [...g.wmsAreas],
    dealposChannels: [...g.dealposChannels],
    fallbackChannels: g.fallbackChannels ? [...g.fallbackChannels] : [],
  }));
  syncDynamicRulesFromConfig(defaultZones, {}, defaultAreas);
  const defaultBuildings = DEFAULT_WAREHOUSE_BUILDINGS.map((b) => ({
    ...b,
    floorLabels: [...b.floorLabels],
  }));
  return {
    version: 13,
    updatedAt: new Date().toISOString(),
    buildings: defaultBuildings,
    customAreas: defaultAreas,
    dealposComparisonGroups: defaultComparison,
    zones: defaultZones,
    rackUnits: [],
    overrides: {},
    evacuationRule: { ...DEFAULT_ABCD_TO_KOLI_RULE },
    refillMaxPerSkuAbcd: 12,
    refillTriggerThreshold: 3,
    safeOccupancyCapPercent: 75,
    consolidationDistanceThreshold: 3,
    slowMovingWindowDays: 60,
    pickingStrategies: getDefaultPickingStrategies(defaultBuildings),
    pickingChannelPriorityOrder: [...DEFAULT_PICKING_CHANNEL_PRIORITY_ORDER],
    reservationTtlHours: 24,
    enableAutoStagingTransfer: true,
  };
}

/**
 * Ensures any previously saved v1/v2/v3/v4/v6 config automatically upgrades:
 * 1. Area Transit ('zone_transit') from static ['X', 'TRANSIT'] to variable range X (X001 - X100)
 * 2. Missing Koli / Kolian zones (prefix R, V, Z: R001-R100, V001-V100, Z001-Z100)
 * 3. Splits combined 'zone_blok_f' (['TIKTOK', 'SHOPEE', 'STUDIO']) into 3 independent zones
 *    so SHOPEE, TIKTOK, and STUDIO each have their own independent maxCapacity.
 * 4. Adds Area Perbaikan zones ('zone_perbaikan_cc', 'zone_perbaikan_pmk', 'zone_perbaikan_df', 'zone_perbaikan_sortir')
 *    so Cuci (CC), Permak (PMK), Defect (DF), and Sortir (SORTIR) each have their own setup row & capacity.
 * 5. Migrates evacuationRule & refillMaxPerSkuAbcd for customizable picker buffer configuration.
 */
export function normalizeAndMigrateRackConfig(raw: RackCapacityConfig): RackCapacityConfig {
  const incomingZones = Array.isArray(raw?.zones) ? raw.zones : [];
  if (incomingZones.length === 0 || incomingZones.some((z) => z.id === 'zone_a')) {
    return getDefaultRackCapacityConfig();
  }

  const upgradedZones: RackZoneRule[] = [];

  for (const z of incomingZones) {
    // 1. Upgrade zone_transit if saved as staticLocations in v1
    if (
      z.id === 'zone_transit' &&
      ((z.staticLocations && z.staticLocations.length > 0) ||
        z.prefix === 'TRANSIT' ||
        z.startNum === 0)
    ) {
      upgradedZones.push({
        ...z,
        area: 'Transit',
        zoneName:
          z.zoneName === 'Area Transit' ? 'Area Transit X (X001 - X100)' : z.zoneName,
        prefix: 'X',
        startNum: z.startNum > 0 ? z.startNum : 1,
        endNum: z.endNum > 0 ? z.endNum : 100,
        padLength: z.padLength > 0 ? z.padLength : 3,
        staticLocations: undefined,
        category: z.category || 'Transit',
        defaultMaxCapacity: z.defaultMaxCapacity || 100,
        color: z.color || 'cyan',
      });
      continue;
    }

    // 2. Split legacy combined zone_blok_f into separate zones (SHOPEE, TIKTOK, IGLIVE, STUDIO)
    if (
      z.id === 'zone_blok_f' ||
      (z.area === 'Blok F' && Array.isArray(z.staticLocations) && z.staticLocations.length > 1)
    ) {
      const legacyCap = z.defaultMaxCapacity || 80;
      const blokFDefaults = DEFAULT_RACK_ZONES.filter((dz) =>
        ['zone_blok_f_shopee', 'zone_blok_f_tiktok', 'zone_blok_f_iglive', 'zone_blok_f_studio'].includes(dz.id)
      );
      for (const bf of blokFDefaults) {
        if (!upgradedZones.some((uz) => uz.id === bf.id)) {
          upgradedZones.push({
            ...bf,
            defaultMaxCapacity:
              bf.id === 'zone_blok_f_studio' && legacyCap === 80 ? 150 : legacyCap,
          });
        }
      }
      continue;
    }

    // 3. Migrate legacy zone_sortir_st / Sortir range to static location SORTIR under Area Perbaikan
    if (
      z.id === 'zone_sortir_st' ||
      z.id === 'zone_perbaikan_sortir' ||
      z.area === 'Sortir' ||
      z.prefix?.toUpperCase() === 'ST' ||
      z.prefix?.toUpperCase() === 'SORTIR'
    ) {
      if (!upgradedZones.some((uz) => uz.id === 'zone_perbaikan_sortir')) {
        upgradedZones.push({
          id: 'zone_perbaikan_sortir',
          area: 'Perbaikan',
          zoneName:
            z.zoneName && z.zoneName !== 'Area Sortir ST' ? z.zoneName : 'SORTIR',
          prefix: 'SORTIR',
          startNum: 0,
          endNum: 0,
          padLength: 0,
          staticLocations: ['SORTIR'],
          category:
            z.category && z.category !== 'Sortir Staging'
              ? z.category
              : 'Sortir (Perbaikan)',
          defaultMaxCapacity: z.defaultMaxCapacity || 100,
          color: z.color || 'emerald',
        });
      }
      continue;
    }

    if (z.area === 'Koli') {
      upgradedZones.push({ ...z, area: 'Kolian' });
      continue;
    }

    upgradedZones.push(z);
  }

  // Ensure Warehouse E, Koli R, V, Z, Transit X, Aksesoris, separate Blok F (SHOPEE, TIKTOK, IGLIVE, STUDIO), and Perbaikan (CC, PMK, DF, SORTIR) exist
  const requiredZones = DEFAULT_RACK_ZONES.filter((dz) =>
    [
      'zone_wh_e',
      'zone_transit',
      'zone_aksesoris',
      'zone_koli_r',
      'zone_koli_v',
      'zone_koli_z',
      'zone_blok_f_shopee',
      'zone_blok_f_tiktok',
      'zone_blok_f_iglive',
      'zone_blok_f_studio',
      'zone_perbaikan_cc',
      'zone_perbaikan_pmk',
      'zone_perbaikan_df',
      'zone_perbaikan_sortir',
      'zone_onprogress_new',
      'zone_onprogress_bis',
      'zone_staging',
    ].includes(dz.id)
  );

  for (const req of requiredZones) {
    const exists = upgradedZones.some(
      (z) =>
        z.id === req.id ||
        (req.id === 'zone_aksesoris' && (z.area || '').trim().toUpperCase() === 'AKSESORIS') ||
        (req.staticLocations?.length === 1 &&
          z.staticLocations?.length === 1 &&
          z.staticLocations[0].toUpperCase() === req.staticLocations[0].toUpperCase()) ||
        (!req.staticLocations && z.prefix && z.prefix.toUpperCase() === req.prefix)
    );
    if (!exists) {
      if (req.id === 'zone_wh_e') {
        const dIdx = upgradedZones.findIndex((z) => z.id === 'zone_wh_d');
        if (dIdx !== -1) {
          upgradedZones.splice(dIdx + 1, 0, { ...req });
          continue;
        }
      }
      if (req.id === 'zone_blok_f_iglive') {
        const ttIdx = upgradedZones.findIndex((z) => z.id === 'zone_blok_f_tiktok');
        if (ttIdx !== -1) {
          upgradedZones.splice(ttIdx + 1, 0, { ...req });
          continue;
        }
      }
      upgradedZones.push({ ...req });
    }
  }

  const rawEvac = raw.evacuationRule;
  const migratedEvac: AbcdToKoliRuleConfig = rawEvac
    ? {
        minStockThreshold: Math.max(
          5,
          Number(rawEvac.minStockThreshold) || DEFAULT_ABCD_TO_KOLI_RULE.minStockThreshold
        ),
        mandatoryPickingBuffer: Math.max(
          1,
          Number(rawEvac.mandatoryPickingBuffer) || DEFAULT_ABCD_TO_KOLI_RULE.mandatoryPickingBuffer
        ),
        evacuatePercent: Math.max(
          10,
          Math.min(95, Number(rawEvac.evacuatePercent) || DEFAULT_ABCD_TO_KOLI_RULE.evacuatePercent)
        ),
      }
    : { ...DEFAULT_ABCD_TO_KOLI_RULE };

  const incomingBuildings = Array.isArray(raw.buildings) ? raw.buildings : [];
  const mergedBuildings: WarehouseBuilding[] = [];
  const seenBuildingIds = new Set<string>();

  for (const b of incomingBuildings) {
    if (!b || !b.id) continue;
    const defMatch = DEFAULT_WAREHOUSE_BUILDINGS.find((db) => db.id === b.id);
    const floorsCount = Math.max(1, Math.min(8, Number(b.floorsCount) || defMatch?.floorsCount || 4));
    const fallbackLabels = defMatch?.floorLabels || [];
    const incomingLabels = Array.isArray(b.floorLabels) ? b.floorLabels : [];
    const normalizedLabels: string[] = [];
    for (let i = 0; i < floorsCount; i++) {
      normalizedLabels.push(String(incomingLabels[i] || fallbackLabels[i] || `Lantai ${i + 1}`).trim());
    }
    mergedBuildings.push({
      id: String(b.id).trim(),
      name: String(b.name || defMatch?.name || b.id).trim(),
      shortName: String(b.shortName || defMatch?.shortName || b.name || b.id).trim(),
      rukoCount: Math.max(1, Number(b.rukoCount) || defMatch?.rukoCount || 1),
      widthMultiplier: Math.max(1, Math.min(4, Number(b.widthMultiplier) || defMatch?.widthMultiplier || 1)),
      floorsCount,
      floorLabels: normalizedLabels,
      description: b.description !== undefined ? b.description : defMatch?.description,
      docKey: String(b.docKey || defMatch?.docKey || `warehouse_3d_layout_${b.id}`).trim(),
      storageKey: String(b.storageKey || defMatch?.storageKey || `wms3d_${b.id}`).trim(),
    });
    seenBuildingIds.add(String(b.id).trim());
  }

  for (const defB of DEFAULT_WAREHOUSE_BUILDINGS) {
    if (!seenBuildingIds.has(defB.id)) {
      mergedBuildings.push({
        ...defB,
        floorLabels: [...defB.floorLabels],
      });
      seenBuildingIds.add(defB.id);
    }
  }

  const finalZones = upgradedZones.map((z) => {
    const wh = z.warehouseId && seenBuildingIds.has(z.warehouseId)
      ? z.warehouseId
      : getDefaultWarehouseIdForZone(z);
    return {
      ...z,
      warehouseId: wh,
    };
  });

  // Merge Custom Areas (preserve user edits + custom added areas, seed missing built-in defaults)
  const incomingAreas = Array.isArray(raw.customAreas) ? raw.customAreas : [];
  const mergedAreas: CustomAreaDefinition[] = [];
  const seenAreaNames = new Set<string>();

  for (const a of incomingAreas) {
    if (!a || !String(a.name || '').trim()) continue;
    const rawName = String(a.name).trim();
    const normName = rawName.toLowerCase() === 'koli' ? 'Kolian' : rawName;
    const key = normName.toUpperCase();
    if (seenAreaNames.has(key)) continue;
    const defMatch = DEFAULT_CUSTOM_AREAS.find((da) => da.name.toUpperCase() === key);
    const prioRaw = Number(a.pickingPriority);
    const validPrio: PickingPriorityLevel =
      prioRaw === 1 || prioRaw === 2 || prioRaw === 3 || prioRaw === 4 || prioRaw === 6
        ? prioRaw
        : defMatch?.pickingPriority ?? 1;
    mergedAreas.push({
      id: String(a.id || defMatch?.id || `area_${key.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`),
      name: normName,
      shortLabel: String(a.shortLabel || defMatch?.shortLabel || normName).trim(),
      color: (a.color || defMatch?.color || 'blue') as RackZoneColor,
      pickingPriority: validPrio,
      eligibleForPengecekanSJ:
        typeof a.eligibleForPengecekanSJ === 'boolean'
          ? a.eligibleForPengecekanSJ
          : defMatch?.eligibleForPengecekanSJ ?? validPrio <= 2,
      isUnlimitedCapacity:
        typeof a.isUnlimitedCapacity === 'boolean'
          ? a.isUnlimitedCapacity
          : defMatch?.isUnlimitedCapacity ?? false,
      isBuiltIn: Boolean(defMatch || a.isBuiltIn),
      description: a.description !== undefined ? a.description : defMatch?.description,
    });
    seenAreaNames.add(key);
  }

  for (const defA of DEFAULT_CUSTOM_AREAS) {
    if (!seenAreaNames.has(defA.name.toUpperCase())) {
      mergedAreas.push({ ...defA });
      seenAreaNames.add(defA.name.toUpperCase());
    }
  }

  // Ensure any custom area name referenced inside zones or overrides is also represented in customAreas
  const ensureReferencedArea = (areaName?: string) => {
    const clean = String(areaName || '').trim();
    if (!clean) return;
    const norm = clean.toLowerCase() === 'koli' ? 'Kolian' : clean;
    const key = norm.toUpperCase();
    if (key === 'ANOMALI' || key === 'SORTIR' || seenAreaNames.has(key)) return;
    mergedAreas.push({
      id: `area_${key.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: norm,
      shortLabel: norm,
      color: 'cyan',
      pickingPriority: 1,
      eligibleForPengecekanSJ: true,
      isUnlimitedCapacity: false,
      isBuiltIn: false,
      description: 'Area kustom hasil pengaturan pengguna',
    });
    seenAreaNames.add(key);
  };
  for (const z of finalZones) ensureReferencedArea(z.area);
  for (const ov of Object.values(raw.overrides || {})) ensureReferencedArea(ov?.area);

  // Merge DealPOS Comparison Groups
  const incomingComp = Array.isArray(raw.dealposComparisonGroups) ? raw.dealposComparisonGroups : [];
  const mergedComparison: DealposComparisonGroup[] =
    incomingComp.length > 0
      ? incomingComp
          .filter((g) => g && String(g.label || '').trim())
          .map((g, idx) => {
            const groupId = String(g.id || `comp_custom_${idx + 1}`).trim();
            const wmsAreas = Array.isArray(g.wmsAreas)
              ? Array.from(new Set(g.wmsAreas.map((a) => String(a || '').trim()).filter(Boolean)))
              : [];
            if (groupId === 'comp_commercial' && !wmsAreas.some((a) => a.toUpperCase() === 'STAGING')) {
              wmsAreas.push('Staging');
            }
            return {
              id: groupId,
              label: String(g.label).trim(),
              color: (g.color || 'blue') as RackZoneColor,
              wmsAreas,
              dealposChannels: Array.isArray(g.dealposChannels)
                ? Array.from(new Set(g.dealposChannels.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)))
                : [],
              fallbackChannels: Array.isArray(g.fallbackChannels)
                ? Array.from(new Set(g.fallbackChannels.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)))
                : [],
              fallbackAreaOnDpOnly: g.fallbackAreaOnDpOnly ? String(g.fallbackAreaOnDpOnly).trim() : undefined,
              isDefault: Boolean(g.isDefault),
            };
          })
      : DEFAULT_DEALPOS_COMPARISON_GROUPS.map((g) => ({
          ...g,
          wmsAreas: [...g.wmsAreas],
          dealposChannels: [...g.dealposChannels],
          fallbackChannels: g.fallbackChannels ? [...g.fallbackChannels] : [],
        }));

  const normalizedOverrides = raw.overrides || {};
  syncDynamicRulesFromConfig(finalZones, normalizedOverrides, mergedAreas);

  // Merge Multi-Building Picking Strategies & ATP Config (v13)
  const defaultStrategies = getDefaultPickingStrategies(mergedBuildings);
  const incomingStrategies = raw.pickingStrategies || ({} as Partial<Record<PickingChannelId, PickingChannelStrategy>>);
  const normalizedStrategies = {} as Record<PickingChannelId, PickingChannelStrategy>;
  const buildingMap = new Map(mergedBuildings.map((b) => [b.id, b]));

  for (const chId of DEFAULT_PICKING_CHANNEL_PRIORITY_ORDER) {
    const defStrat = defaultStrategies[chId];
    const incStrat = incomingStrategies[chId];
    if (!incStrat || !Array.isArray(incStrat.steps) || incStrat.steps.length === 0) {
      normalizedStrategies[chId] = defStrat;
      continue;
    }
    const cleanSteps: PickingSourceStep[] = [];
    const seenStepKeys = new Set<string>();
    for (const st of incStrat.steps) {
      if (!st || !st.type) continue;
      if (st.type === 'BUILDING') {
        const bId = String(st.buildingId || '').trim();
        if (!bId || !buildingMap.has(bId) || seenStepKeys.has(`B:${bId}`)) continue;
        seenStepKeys.add(`B:${bId}`);
        const b = buildingMap.get(bId)!;
        cleanSteps.push({
          id: st.id || `step_bld_${bId}`,
          type: 'BUILDING',
          buildingId: bId,
          label: b.shortName || b.name,
          enabled: typeof st.enabled === 'boolean' ? st.enabled : true,
        });
      } else if (st.type === 'STORE' && !seenStepKeys.has('STORE')) {
        seenStepKeys.add('STORE');
        cleanSteps.push({
          id: 'step_store',
          type: 'STORE',
          label: st.label || 'Tarik Stok Store',
          enabled: typeof st.enabled === 'boolean' ? st.enabled : defStrat.steps.find((s) => s.type === 'STORE')?.enabled ?? true,
        });
      } else if (st.type === 'REPAIR' && !seenStepKeys.has('REPAIR')) {
        seenStepKeys.add('REPAIR');
        cleanSteps.push({
          id: 'step_repair',
          type: 'REPAIR',
          label: st.label || 'Alternatif Perbaikan (Wajib QC)',
          enabled: typeof st.enabled === 'boolean' ? st.enabled : defStrat.steps.find((s) => s.type === 'REPAIR')?.enabled ?? true,
        });
      }
    }
    // Append any newly added custom buildings or missing STORE/REPAIR steps
    for (const defStep of defStrat.steps) {
      const k = defStep.type === 'BUILDING' ? `B:${defStep.buildingId}` : defStep.type;
      if (!seenStepKeys.has(k)) {
        seenStepKeys.add(k);
        cleanSteps.push({ ...defStep });
      }
    }
    normalizedStrategies[chId] = {
      channelId: chId,
      label: defStrat.label,
      steps: cleanSteps,
      includeOnProgressAsP1:
        typeof incStrat.includeOnProgressAsP1 === 'boolean'
          ? incStrat.includeOnProgressAsP1
          : defStrat.includeOnProgressAsP1,
      splitPickingByBuilding:
        typeof incStrat.splitPickingByBuilding === 'boolean'
          ? incStrat.splitPickingByBuilding
          : defStrat.splitPickingByBuilding,
      splitBlokF:
        typeof incStrat.splitBlokF === 'boolean'
          ? incStrat.splitBlokF
          : defStrat.splitBlokF,
      rackSortOrder:
        incStrat.rackSortOrder === 'QTY_DESC' || incStrat.rackSortOrder === 'QTY_ASC' || incStrat.rackSortOrder === 'RACK_ASC'
          ? incStrat.rackSortOrder
          : defStrat.rackSortOrder,
    };
  }

  const rawPriorityOrder = Array.isArray(raw.pickingChannelPriorityOrder)
    ? raw.pickingChannelPriorityOrder.filter((id): id is PickingChannelId =>
        DEFAULT_PICKING_CHANNEL_PRIORITY_ORDER.includes(id as PickingChannelId)
      )
    : [];
  const normalizedChannelPriorityOrder: PickingChannelId[] = Array.from(
    new Set([...rawPriorityOrder, ...DEFAULT_PICKING_CHANNEL_PRIORITY_ORDER])
  );
  const ttlRaw = Number(raw.reservationTtlHours);
  const normalizedTtlHours = Number.isFinite(ttlRaw) && ttlRaw >= 1 && ttlRaw <= 168 ? Math.round(ttlRaw) : 24;
  const normalizedAutoStaging =
    typeof raw.enableAutoStagingTransfer === 'boolean' ? raw.enableAutoStagingTransfer : true;

  const normalizedUnits: RackUnitConfig[] = Array.isArray(raw.rackUnits)
    ? raw.rackUnits
        .filter((u) => u && String(u.zoneId || '').trim() && Array.isArray(u.tierLocations) && u.tierLocations.length > 0)
        .map((u, idx) => {
          const cols: 3 | 4 = Number(u.columns) === 3 ? 3 : 4;
          const tiers = u.tierLocations
            .map((l) => String(l || '').trim().toUpperCase())
            .filter(Boolean);
          const koliLocs = Array.isArray(u.overheadKoliLocations)
            ? u.overheadKoliLocations
                .map((l) => String(l || '').trim().toUpperCase())
                .filter(Boolean)
                .slice(0, cols)
            : [];
          return {
            id: String(u.id || `unit_${u.zoneId}_${idx + 1}`).trim(),
            zoneId: String(u.zoneId).trim(),
            unitIndex: Math.max(1, Number(u.unitIndex) || idx + 1),
            label: String(u.label || `Unit ${idx + 1}`).trim(),
            columns: cols,
            tierLocations: tiers,
            overheadKoliLocations: koliLocs,
          };
        })
    : [];

  return {
    version: Math.max(13, raw.version || 13),
    updatedAt: raw.updatedAt || new Date().toISOString(),
    updatedBy: raw.updatedBy,
    buildings: mergedBuildings,
    customAreas: mergedAreas,
    dealposComparisonGroups: mergedComparison,
    zones: finalZones,
    rackUnits: normalizedUnits,
    overrides: normalizedOverrides,
    evacuationRule: migratedEvac,
    refillMaxPerSkuAbcd: Math.max(1, Number(raw.refillMaxPerSkuAbcd) || 12),
    refillTriggerThreshold: Math.max(1, Number(raw.refillTriggerThreshold) || 3),
    safeOccupancyCapPercent: Math.max(50, Math.min(95, Number(raw.safeOccupancyCapPercent) || 75)),
    consolidationDistanceThreshold: Math.max(1, Number(raw.consolidationDistanceThreshold) || 3),
    slowMovingWindowDays: normalizeSlowMovingWindowDays(raw.slowMovingWindowDays),
    pickingStrategies: normalizedStrategies,
    pickingChannelPriorityOrder: normalizedChannelPriorityOrder,
    reservationTtlHours: normalizedTtlHours,
    enableAutoStagingTransfer: normalizedAutoStaging,
  };
}

/**
 * Resolve exact warehouse/building ID for any rack location using:
 * 1. Exact RackLocationOverride (`overrides[loc].warehouseId`)
 * 2. Matching RackZoneRule (staticLocations -> prefix+numeric range -> longest prefix fallback)
 * 3. Area default (`gudang_2_blok_f` for Blok F, otherwise `gudang_1`)
 */
export function resolveWarehouseIdForLocation(
  lokasi: string,
  config?: RackCapacityConfig
): string {
  const rawLoc = String(lokasi || '').trim().toUpperCase();
  const loc = normalizeLokasi(rawLoc) || rawLoc;
  const cfg = config || loadLocalRackCapacityConfig();
  if (!loc) return 'gudang_1';

  const ov = cfg.overrides?.[loc];
  if (ov?.warehouseId) return ov.warehouseId;

  const zones = cfg.zones || [];
  // 2a. Static locations
  for (const z of zones) {
    if (Array.isArray(z.staticLocations) && z.staticLocations.some((s) => String(s || '').trim().toUpperCase() === loc)) {
      return z.warehouseId || getDefaultWarehouseIdForZone(z);
    }
  }
  // 2b. Prefix + numeric range
  const zonesSorted = [...zones].sort((a, b) => (b.prefix || '').length - (a.prefix || '').length);
  for (const z of zonesSorted) {
    const pref = String(z.prefix || '').trim().toUpperCase();
    if (!pref || !loc.startsWith(pref)) continue;
    const rest = loc.slice(pref.length);
    const numMatch = rest.match(/^-?(\d+)$/);
    if (!numMatch) continue;
    const n = parseInt(numMatch[1], 10);
    if ((z.startNum === 0 && z.endNum === 0) || (n >= z.startNum && n <= z.endNum)) {
      return z.warehouseId || getDefaultWarehouseIdForZone(z);
    }
  }
  // 2c. Open prefix fallback (e.g. CC012 outside CC001-010)
  for (const z of zonesSorted) {
    const pref = String(z.prefix || '').trim().toUpperCase();
    if (!pref || !loc.startsWith(pref)) continue;
    const rest = loc.slice(pref.length);
    if (/^-?\d*$/.test(rest)) {
      return z.warehouseId || getDefaultWarehouseIdForZone(z);
    }
  }

  const area = getAreaFromLokasi(loc);
  return getDefaultWarehouseIdForZone({ area, prefix: '', staticLocations: [], id: '' });
}

export function loadLocalRackCapacityConfig(): RackCapacityConfig {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RackCapacityConfig;
      if (parsed && Array.isArray(parsed.zones) && parsed.zones.length > 0) {
        return normalizeAndMigrateRackConfig(parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return getDefaultRackCapacityConfig();
}

export function saveLocalRackCapacityConfig(config: RackCapacityConfig, serverWatermark?: string): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(config));
    if (serverWatermark) {
      localStorage.setItem(WATERMARK_STORAGE_KEY, serverWatermark);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Watermark-Gated (~150B) + SWR 60s + In-Flight Dedup fetcher for `rack_capacity_config_v1`.
 * Only pulls the full JSON document when cloud `updated_at` differs from local watermark or `forceRefresh` is true.
 */
export async function fetchRackCapacityConfig(forceRefresh = false): Promise<RackCapacityConfig> {
  const local = loadLocalRackCapacityConfig();
  const now = Date.now();

  if (!forceRefresh && lastRackConfigFetchedAt > 0 && now - lastRackConfigFetchedAt < RACK_CONFIG_SWR_MS) {
    return local;
  }

  if (!forceRefresh && inflightRackConfigPromise) {
    return inflightRackConfigPromise;
  }

  const run = async (): Promise<RackCapacityConfig> => {
    try {
      // 1. Watermark Gate (~150B) before pulling full JSON config
      let localWm = '';
      try {
        localWm = localStorage.getItem(WATERMARK_STORAGE_KEY) || '';
      } catch {
        localWm = '';
      }

      if (!forceRefresh && localWm) {
        const probe = await supabaseFetch<Array<{ updated_at?: string }>>(
          'wms_system_docs',
          'GET',
          null,
          `section_id=eq.${encodeURIComponent(RACK_CAPACITY_DOC_ID)}&select=updated_at&limit=1`
        );
        const cloudWm = Array.isArray(probe) && probe[0]?.updated_at ? String(probe[0].updated_at) : '';
        if (cloudWm && cloudWm === localWm) {
          lastRackConfigFetchedAt = Date.now();
          return local;
        }
      }

      const docs = await getSystemDocs(RACK_CAPACITY_DOC_ID);
      const target = docs.find((d) => d.section_id === RACK_CAPACITY_DOC_ID);
      lastRackConfigFetchedAt = Date.now();
      if (target && target.content) {
        const remote = JSON.parse(target.content) as RackCapacityConfig;
        if (remote && Array.isArray(remote.zones) && remote.zones.length > 0) {
          const merged = normalizeAndMigrateRackConfig({
            version: remote.version || 13,
            updatedAt: remote.updatedAt || target.updated_at || new Date().toISOString(),
            updatedBy: remote.updatedBy || target.updated_by,
            buildings: remote.buildings,
            customAreas: remote.customAreas,
            dealposComparisonGroups: remote.dealposComparisonGroups,
            zones: remote.zones,
            rackUnits: remote.rackUnits,
            overrides: remote.overrides || {},
            evacuationRule: remote.evacuationRule,
            refillMaxPerSkuAbcd: remote.refillMaxPerSkuAbcd,
            refillTriggerThreshold: remote.refillTriggerThreshold,
            safeOccupancyCapPercent: remote.safeOccupancyCapPercent,
            consolidationDistanceThreshold: remote.consolidationDistanceThreshold,
            slowMovingWindowDays: remote.slowMovingWindowDays,
            pickingStrategies: remote.pickingStrategies,
            pickingChannelPriorityOrder: remote.pickingChannelPriorityOrder,
            reservationTtlHours: remote.reservationTtlHours,
            enableAutoStagingTransfer: remote.enableAutoStagingTransfer,
          });
          saveLocalRackCapacityConfig(merged, target.updated_at || merged.updatedAt);
          return merged;
        }
      }
    } catch {
      // fallback to local config if offline
    }
    return local;
  };

  const promise = run().finally(() => {
    if (inflightRackConfigPromise === promise) {
      inflightRackConfigPromise = null;
    }
  });
  if (!forceRefresh) {
    inflightRackConfigPromise = promise;
  }
  return promise;
}

/**
 * Instant 0-egress local preview sync for draft config changes (e.g., Komparasi DealPOS chip toggles).
 * Normalizes rules, updates localStorage cache WITHOUT overwriting server watermark, and notifies listeners
 * so InventoryView reflects changes immediately while debounced Supabase persistence runs in the background.
 */
export function previewLocalRackCapacityConfig(config: RackCapacityConfig): RackCapacityConfig {
  const normalized = normalizeAndMigrateRackConfig(config);
  saveLocalRackCapacityConfig(normalized);
  try {
    window.dispatchEvent(new CustomEvent('wms_rack_capacity_config_updated', { detail: normalized }));
  } catch {
    // ignore dispatch errors outside browser
  }
  return normalized;
}

export async function persistRackCapacityConfig(
  config: RackCapacityConfig,
  updatedBy = 'Admin'
): Promise<RackCapacityConfig> {
  const nowIso = new Date().toISOString();
  const normalized = normalizeAndMigrateRackConfig({
    ...config,
    version: Math.max(14, config.version || 14),
    updatedAt: nowIso,
    updatedBy,
  });
  saveLocalRackCapacityConfig(normalized, nowIso);
  lastRackConfigFetchedAt = Date.now();
  await saveSystemDoc({
    section_id: RACK_CAPACITY_DOC_ID,
    content: JSON.stringify(normalized),
    updated_by: updatedBy,
    updated_at: nowIso,
  });
  recordActivity({
    module: 'inventory',
    subModule: 'setup_area_lokasi',
    action: 'update',
    severity: 'warning',
    entityType: 'rack_capacity_config',
    entityId: RACK_CAPACITY_DOC_ID,
    summary: `Perbarui pengaturan Area, Prefix, Lokasi & Prioritas Picking (v${normalized.version || '-'})`,
    actorOverride: updatedBy ? { username: updatedBy, name: updatedBy } : undefined,
  });
  // Refresh exact server updated_at watermark (~150B) so next check hits watermark gate cleanly
  try {
    const probe = await supabaseFetch<Array<{ updated_at?: string }>>(
      'wms_system_docs',
      'GET',
      null,
      `section_id=eq.${encodeURIComponent(RACK_CAPACITY_DOC_ID)}&select=updated_at&limit=1`
    );
    const cloudWm = Array.isArray(probe) && probe[0]?.updated_at ? String(probe[0].updated_at) : '';
    if (cloudWm) {
      localStorage.setItem(WATERMARK_STORAGE_KEY, cloudWm);
    }
  } catch {
    // ignore watermark probe failure
  }
  try {
    window.dispatchEvent(new CustomEvent('wms_rack_capacity_config_updated', { detail: normalized }));
  } catch {
    // ignore dispatch errors outside browser
  }
  return normalized;
}

// Immediately register local custom Areas / Prefixes / Overrides at module boot (0 byte egress)
if (typeof window !== 'undefined') {
  try {
    loadLocalRackCapacityConfig();
  } catch {
    // ignore boot storage errors
  }
}

export function getRackStatusLevel(currentQty: number, maxCapacity: number, isUnlimited = false): RackStatusLevel {
  if (currentQty <= 0) return 'EMPTY';
  if (isUnlimited) return 'SAFE';
  if (maxCapacity <= 0) return 'OVERLOAD';
  const pct = (currentQty / maxCapacity) * 100;
  if (currentQty > maxCapacity) return 'OVERLOAD';
  if (pct >= 100) return 'FULL';
  if (pct >= 75) return 'WARNING';
  return 'SAFE';
}

export function expandZoneLocations(zone: RackZoneRule): string[] {
  if (zone.staticLocations && zone.staticLocations.length > 0) {
    return zone.staticLocations.map((l) => l.trim().toUpperCase()).filter(Boolean);
  }
  if (!zone.startNum || !zone.endNum || zone.endNum < zone.startNum) {
    return [];
  }
  const out: string[] = [];
  const start = Math.max(1, Math.min(zone.startNum, 2000));
  const end = Math.max(start, Math.min(zone.endNum, 2000));
  const prefix = (zone.prefix || '').trim().toUpperCase();
  if (!prefix) return out;
  for (let n = start; n <= end; n++) {
    const numStr = zone.padLength > 0 ? String(n).padStart(zone.padLength, '0') : String(n);
    out.push(`${prefix}${numStr}`);
  }
  return out;
}

function inferZoneForUnmappedLocation(lokasi: string): {
  area: string;
  zoneId: string;
  zoneName: string;
  category: string;
  defaultMaxCapacity: number;
  isUnlimitedCapacity?: boolean;
  color: RackZoneColor;
} {
  const loc = lokasi.trim().toUpperCase();
  const area = getAreaFromLokasi(loc);

  if (area === 'OnProgress' || /^(NEW|BIS)\d{3}$/.test(loc)) {
    if (loc.startsWith('BIS')) {
      return {
        area: 'OnProgress',
        zoneId: 'zone_onprogress_bis',
        zoneName: 'OnProgress — BIS (Virtual)',
        category: 'Stok Virtual BIS',
        defaultMaxCapacity: 0,
        isUnlimitedCapacity: true,
        color: 'purple',
      };
    }
    return {
      area: 'OnProgress',
      zoneId: 'zone_onprogress_new',
      zoneName: 'OnProgress — NEW (Virtual)',
      category: 'Stok Virtual NEW',
      defaultMaxCapacity: 0,
      isUnlimitedCapacity: true,
      color: 'cyan',
    };
  }

  if (area === 'Kolian' || area === 'Koli') {
    if (loc.startsWith('R')) {
      return {
        area: 'Kolian',
        zoneId: 'zone_koli_r',
        zoneName: 'Lokasi Koli R (R001 - R100)',
        category: 'Koli R',
        defaultMaxCapacity: 100,
        color: 'amber',
      };
    }
    if (loc.startsWith('V')) {
      return {
        area: 'Kolian',
        zoneId: 'zone_koli_v',
        zoneName: 'Lokasi Koli V (V001 - V100)',
        category: 'Koli V',
        defaultMaxCapacity: 100,
        color: 'purple',
      };
    }
    if (loc.startsWith('Z')) {
      return {
        area: 'Kolian',
        zoneId: 'zone_koli_z',
        zoneName: 'Lokasi Koli Z (Z001 - Z100)',
        category: 'Koli Z',
        defaultMaxCapacity: 100,
        color: 'emerald',
      };
    }
    if (isSemanticKoliCode(loc)) {
      return {
        area: 'Kolian',
        zoneId: `zone_koli_${loc.slice(0, 2)}`,
        zoneName: `Lokasi Koli ${loc.slice(0, 2)}`,
        category: `Koli ${loc.slice(0, 2)}`,
        defaultMaxCapacity: 50,
        color: 'amber',
      };
    }
    return {
      area: 'Kolian',
      zoneId: 'zone_auto_koli',
      zoneName: 'Area Kolian (R / V / Z)',
      category: 'Kolian',
      defaultMaxCapacity: 100,
      color: 'amber',
    };
  }
  if (area === 'Aksesoris') {
    return {
      area: 'Aksesoris',
      zoneId: 'zone_auto_aksesoris',
      zoneName: 'Area Aksesoris (Belt / Box / Gift)',
      category: 'Aksesoris',
      defaultMaxCapacity: 60,
      color: 'purple',
    };
  }
  if (area === 'Perbaikan') {
    if (loc.startsWith('CC') || loc.includes('CUCI')) {
      return {
        area: 'Perbaikan',
        zoneId: 'zone_perbaikan_cc',
        zoneName: 'Area Perbaikan — Cuci (CC001 - CC020)',
        category: 'Cuci (CC)',
        defaultMaxCapacity: 50,
        color: 'cyan',
      };
    }
    if (loc.startsWith('PMK') || loc.includes('PERMAK')) {
      return {
        area: 'Perbaikan',
        zoneId: 'zone_perbaikan_pmk',
        zoneName: 'Area Perbaikan — Permak (PMK001 - PMK020)',
        category: 'Permak (PMK)',
        defaultMaxCapacity: 50,
        color: 'amber',
      };
    }
    if (loc.startsWith('DF') || loc.includes('DEFECT')) {
      return {
        area: 'Perbaikan',
        zoneId: 'zone_perbaikan_df',
        zoneName: 'Area Perbaikan — Defect (DF001 - DF050)',
        category: 'Defect (DF)',
        defaultMaxCapacity: 50,
        color: 'rose',
      };
    }
    if (loc === 'SORTIR' || loc.includes('SORTIR') || loc.startsWith('ST')) {
      return {
        area: 'Perbaikan',
        zoneId: 'zone_perbaikan_sortir',
        zoneName: 'SORTIR',
        category: 'Sortir (Perbaikan)',
        defaultMaxCapacity: 100,
        color: 'emerald',
      };
    }
    return {
      area: 'Perbaikan',
      zoneId: 'zone_auto_perbaikan',
      zoneName: 'Area Perbaikan (CC / PMK / DF / SORTIR)',
      category: 'Perbaikan',
      defaultMaxCapacity: 50,
      color: 'slate',
    };
  }
  if (area === 'Blok F') {
    if (loc === 'SHOPEE') {
      return {
        area: 'Blok F',
        zoneId: 'zone_blok_f_shopee',
        zoneName: 'Area Blok F — SHOPEE',
        category: 'Live Shopee',
        defaultMaxCapacity: 80,
        color: 'amber',
      };
    }
    if (loc === 'TIKTOK') {
      return {
        area: 'Blok F',
        zoneId: 'zone_blok_f_tiktok',
        zoneName: 'Area Blok F — TIKTOK',
        category: 'Live TikTok',
        defaultMaxCapacity: 80,
        color: 'purple',
      };
    }
    if (loc === 'IGLIVE' || loc === 'IG LIVE') {
      return {
        area: 'Blok F',
        zoneId: 'zone_blok_f_iglive',
        zoneName: 'Area Blok F — IGLIVE',
        category: 'Instagram Live',
        defaultMaxCapacity: 80,
        color: 'rose',
      };
    }
    if (loc === 'STUDIO') {
      return {
        area: 'Blok F',
        zoneId: 'zone_blok_f_studio',
        zoneName: 'Area Blok F — STUDIO',
        category: 'Display Studio',
        defaultMaxCapacity: 150,
        color: 'cyan',
      };
    }
    return {
      area: 'Blok F',
      zoneId: 'zone_blok_f_other',
      zoneName: `Area Blok F (${loc})`,
      category: 'Live & Display',
      defaultMaxCapacity: 80,
      color: 'purple',
    };
  }
  if (area === 'Transit') {
    return {
      area: 'Transit',
      zoneId: 'zone_transit',
      zoneName: 'Area Transit X (X001 - X100)',
      category: 'Transit',
      defaultMaxCapacity: 100,
      color: 'cyan',
    };
  }

  if (area === 'Warehouse' && loc.startsWith('E')) {
    return {
      area: 'Warehouse',
      zoneId: 'zone_wh_e',
      zoneName: 'Lokasi E',
      category: 'Umum',
      defaultMaxCapacity: 75,
      color: 'purple',
    };
  }

  return {
    area: area || 'Warehouse',
    zoneId: 'zone_auto_other',
    zoneName: `Lokasi Lainnya (${area || 'Gudang'})`,
    category: 'Umum',
    defaultMaxCapacity: 35,
    color: 'slate',
  };
}

/**
 * Checks whether a location/area is excluded from standard Warehouse ABCD / Koli / X relocation & refill.
 * Blok F (STUDIO, SHOPEE, TIKTOK), Perbaikan (CC, PMK, DF), and Anomali have distinct operational roles.
 */
export function isExcludedFromWarehouseRelocation(area: string, lokasi: string): boolean {
  const a = (area || '').trim().toUpperCase();
  const l = (lokasi || '').trim().toUpperCase();
  if (
    a === 'BLOK F' ||
    a === 'PERBAIKAN' ||
    a === 'ANOMALI' ||
    a === 'ONPROGRESS' ||
    a === 'STAGING' ||
    a === 'SORTIR'
  ) {
    return true;
  }
  if (
    l === 'SHOPEE' ||
    l === 'TIKTOK' ||
    l === 'STUDIO' ||
    l === 'IGLIVE' ||
    l === 'IG LIVE' ||
    l === 'SORTIR' ||
    l === 'ONLINE' ||
    l === 'OFFLINE' ||
    l === 'TRANSIT'
  ) {
    return true;
  }
  if (/^(CC|PMK|DF|ST)\d*/i.test(l)) return true;
  if (/^(NEW|BIS)\d{3}$/i.test(l)) return true;
  return false;
}

/**
 * Computes all rack slots by combining:
 * 1. Configured Zones (e.g. A001..A100, B001..B100, C001..C100, D001..D100)
 * 2. Custom Overrides / Custom Added Locations
 * 3. Active Physical Stock Locations from stok_real_fisik (so no real stock is ever hidden)
 * 4. Optional Pre-Execution Recommendation / Simulation Moves
 * 5. Optional Master Produk Catalog Lookup (so nama_produk & size are always accurate)
 */
export function computeAllRackSlots(
  configOrRows: any,
  stockRowsOrConfig: any,
  simulationMoves: SimulationMove[] = [],
  catalogMap?: Map<string, EnrichedCatalogEntry>
): ComputedRackSlot[] {
  let config: RackCapacityConfig;
  let stockRows: StockRealtimeItem[];

  if (Array.isArray(configOrRows)) {
    stockRows = configOrRows;
    config =
      stockRowsOrConfig && typeof stockRowsOrConfig === 'object' && !Array.isArray(stockRowsOrConfig)
        ? stockRowsOrConfig
        : getDefaultRackCapacityConfig();
  } else {
    config =
      configOrRows && typeof configOrRows === 'object' && !Array.isArray(configOrRows)
        ? configOrRows
        : getDefaultRackCapacityConfig();
    stockRows = Array.isArray(stockRowsOrConfig) ? stockRowsOrConfig : [];
  }

  if (!config || !Array.isArray(config.zones)) {
    config = { ...getDefaultRackCapacityConfig(), ...(config || {}) };
    if (!Array.isArray(config.zones)) {
      config.zones = DEFAULT_RACK_ZONES;
    }
  }
  if (!config.overrides || typeof config.overrides !== 'object') {
    config.overrides = {};
  }

  // 1. Group real physical stock by uppercased lokasi
  const stockByLoc = new Map<string, Map<string, RackSkuItem>>();
  for (let i = 0; i < stockRows.length; i++) {
    const row = stockRows[i];
    const qty = Number(row.sisa_stok) || 0;
    if (qty <= 0) continue; // Only positive physical stock occupies rack capacity
    const loc = String(row.lokasi || '').trim().toUpperCase();
    if (!loc || loc === '-' || loc === 'TANPA LOKASI') continue;

    const sku = String(row.sku || '').trim().toUpperCase();
    if (!sku) continue;

    let skuMap = stockByLoc.get(loc);
    if (!skuMap) {
      skuMap = new Map<string, RackSkuItem>();
      stockByLoc.set(loc, skuMap);
    }

    const catInfo = catalogMap?.get(sku);
    const rawCandidateName =
      (catInfo?.nama_produk && catInfo.nama_produk !== sku ? catInfo.nama_produk : '') ||
      (row.nama_produk && row.nama_produk !== sku ? row.nama_produk : '') ||
      catInfo?.nama_produk ||
      row.nama_produk ||
      sku;
    const resolvedName = resolveProductName(sku, rawCandidateName) || rawCandidateName;
    const resolvedSize = resolveProductDisplaySize(
      sku,
      row.size,
      catInfo?.size && catInfo.size !== '-' ? catInfo.size : undefined
    );

    const existing = skuMap.get(sku);
    if (existing) {
      existing.qty += qty;
      if (existing.nama_produk === sku && resolvedName !== sku) {
        existing.nama_produk = resolvedName;
      }
      if ((existing.size === 'ALL' || !existing.size) && resolvedSize !== 'ALL') {
        existing.size = resolvedSize;
      }
      if (row.updated_at && (!existing.updated_at || row.updated_at > existing.updated_at)) {
        existing.updated_at = row.updated_at;
      }
    } else {
      skuMap.set(sku, {
        sku,
        nama_produk: resolvedName,
        size: resolvedSize,
        qty,
        updated_at: row.updated_at,
      });
    }
  }

  // 2. Calculate simulation net deltas per location
  const simDeltaByLoc = new Map<string, number>();
  for (const move of simulationMoves) {
    const from = move.fromLokasi.trim().toUpperCase();
    const to = move.toLokasi.trim().toUpperCase();
    const q = Math.max(0, Number(move.qty) || 0);
    if (!from || !to || from === to || q <= 0) continue;
    simDeltaByLoc.set(from, (simDeltaByLoc.get(from) || 0) - q);
    simDeltaByLoc.set(to, (simDeltaByLoc.get(to) || 0) + q);
  }

  // 3. Build master map of locations from zones
  const slotMetaMap = new Map<
    string,
    {
      lokasi: string;
      area: string;
      warehouseId: string;
      zoneId: string;
      zoneName: string;
      category: string;
      color: RackZoneColor;
      maxCapacity: number;
      isOverridden: boolean;
      isUnlimitedCapacity?: boolean;
      isInactive?: boolean;
      isMainRack?: boolean;
      storageRole?: Exclude<StorageRoleTag, 'AUTO'> | 'OTHER';
      storageType?: StorageContainerType;
      notes?: string;
    }
  >();

  const inactiveSetByZoneId = new Map<string, Set<string>>();

  for (const zone of config.zones) {
    const locs = expandZoneLocations(zone);
    const zoneWhId = zone.warehouseId || getDefaultWarehouseIdForZone(zone);
    const zoneStorage = resolveZoneStorageType(zone);
    const zoneRole = resolveZoneStorageRole(zone);
    const zoneIsMain = resolveZoneIsMainRack(zone);
    const zoneInactive = zone.isActive === false;
    const partialInactive = parseInactiveLocationsSet(zone);
    inactiveSetByZoneId.set(zone.id, partialInactive);

    for (const loc of locs) {
      const locInactive = zoneInactive || partialInactive.has(loc);
      slotMetaMap.set(loc, {
        lokasi: loc,
        area: zone.area,
        warehouseId: zoneWhId,
        zoneId: zone.id,
        zoneName: zone.zoneName,
        category: zone.category,
        color: zone.color,
        maxCapacity: zone.defaultMaxCapacity,
        isOverridden: false,
        isUnlimitedCapacity: Boolean(zone.isUnlimitedCapacity || isUnlimitedCapacityArea(zone.area, loc)),
        isInactive: locInactive,
        isMainRack: zoneIsMain,
        storageRole: zoneRole,
        storageType: zoneStorage,
      });
    }
  }

  // 3B. Register explicitly mapped overhead Koli locations from rackUnits so semantic Koli slots (KF/KG/R/etc.)
  // automatically appear live with stock & capacity without requiring duplicate zone setup.
  const zonesByIdPre = new Map(config.zones.map((z) => [z.id, z]));
  for (const unit of config.rackUnits || []) {
    const parentZone = zonesByIdPre.get(unit.zoneId);
    if (!parentZone) continue;
    const parentWhId = parentZone.warehouseId || getDefaultWarehouseIdForZone(parentZone);
    const overheadCap = Math.max(1, Number(parentZone.overheadKoliDefaultCapacity) || 50);
    const parentInactive = parentZone.isActive === false;
    for (const kLocRaw of unit.overheadKoliLocations || []) {
      const kLoc = String(kLocRaw || '').trim().toUpperCase();
      if (!kLoc || slotMetaMap.has(kLoc)) continue;
      slotMetaMap.set(kLoc, {
        lokasi: kLoc,
        area: 'Kolian',
        warehouseId: parentWhId,
        zoneId: `zone_koli_overhead_${parentZone.id}`,
        zoneName: `Koli Atas ${parentZone.zoneName}`,
        category: `Koli ${parentZone.category || parentZone.zoneName}`,
        color: 'amber',
        maxCapacity: overheadCap,
        isOverridden: false,
        isUnlimitedCapacity: false,
        isInactive: parentInactive,
        isMainRack: false,
        storageRole: 'OVERHEAD_KOLI',
        storageType: 'KOLI_BOX',
      });
    }
  }

  // 4. Apply individual rack overrides & custom locations
  for (const [rawLoc, ov] of Object.entries(config.overrides || {})) {
    const loc = rawLoc.trim().toUpperCase();
    if (!loc) continue;
    const existing = slotMetaMap.get(loc);
    if (existing) {
      const nextArea = ov.area?.trim() ? ov.area.trim() : existing.area;
      const isUnl = Boolean(existing.isUnlimitedCapacity || isUnlimitedCapacityArea(nextArea, loc));
      slotMetaMap.set(loc, {
        ...existing,
        warehouseId: ov.warehouseId?.trim() || existing.warehouseId,
        maxCapacity: isUnl ? 0 : ov.maxCapacity > 0 ? ov.maxCapacity : existing.maxCapacity,
        category: ov.category?.trim() ? ov.category.trim() : existing.category,
        area: nextArea,
        isOverridden: true,
        isUnlimitedCapacity: isUnl,
        isInactive: ov.isActive !== undefined ? ov.isActive === false : existing.isInactive,
        isMainRack: ov.isMainRack !== undefined ? ov.isMainRack : existing.isMainRack,
        notes: ov.notes,
      });
    } else {
      const inferred = inferZoneForUnmappedLocation(loc);
      const nextArea = ov.area?.trim() || inferred.area;
      const customAreaMeta = (config.customAreas || []).find(
        (ca) => ca.name.toUpperCase() === nextArea.toUpperCase()
      );
      const isUnl = Boolean(
        inferred.isUnlimitedCapacity ||
          customAreaMeta?.isUnlimitedCapacity ||
          isUnlimitedCapacityArea(nextArea, loc)
      );
      const role = resolveZoneStorageRole({
        area: nextArea,
        prefix: loc.replace(/\d+$/, ''),
        staticLocations: [loc],
        isMainRack: ov.isMainRack,
      });
      slotMetaMap.set(loc, {
        lokasi: loc,
        area: nextArea,
        warehouseId:
          ov.warehouseId?.trim() ||
          getDefaultWarehouseIdForZone({
            id: inferred.zoneId,
            area: nextArea,
            prefix: loc,
          }),
        zoneId: customAreaMeta ? `zone_custom_${customAreaMeta.id}` : inferred.zoneId,
        zoneName: customAreaMeta ? `${customAreaMeta.name} (Lokasi Khusus)` : inferred.zoneName,
        category: ov.category?.trim() || inferred.category,
        color: customAreaMeta?.color || inferred.color,
        maxCapacity: isUnl ? 0 : ov.maxCapacity > 0 ? ov.maxCapacity : inferred.defaultMaxCapacity,
        isOverridden: true,
        isUnlimitedCapacity: isUnl,
        isInactive: ov.isActive === false,
        isMainRack: ov.isMainRack !== undefined ? ov.isMainRack : role === 'MAIN_RACK',
        storageRole: role,
        notes: ov.notes,
      });
    }
  }

  // 5. Ensure all locations currently holding physical stock are also included
  const zonesById = new Map(config.zones.map((z) => [z.id, z]));
  const zonesSortedByPrefixLen = [...config.zones].sort(
    (a, b) => (b.prefix || '').trim().length - (a.prefix || '').trim().length
  );

  stockByLoc.forEach((_skuMap, loc) => {
    if (!slotMetaMap.has(loc)) {
      const inferred = inferZoneForUnmappedLocation(loc);

      // Cocokkan ke zona resmi user terlebih dahulu agar lokasi di luar rentang nomor
      // (mis. CC011-CC022 di luar CC 1-10, atau BELT002/BOX di Aksesoris) mewarisi penempatan gedung & nama zona resmi
      let matchedZone = zonesById.get(inferred.zoneId);
      if (!matchedZone) {
        matchedZone = zonesSortedByPrefixLen.find((z) => {
          const pref = String(z.prefix || '').trim().toUpperCase();
          if (!pref || !loc.startsWith(pref)) return false;
          const rest = loc.slice(pref.length);
          return /^[-]?\d*$/.test(rest);
        });
      }
      if (!matchedZone && inferred.area !== 'Anomali') {
        const inferredAreaUp = inferred.area.toUpperCase();
        const sameAreaZones = config.zones.filter(
          (z) => String(z.area || '').trim().toUpperCase() === inferredAreaUp
        );
        if (sameAreaZones.length === 1) {
          matchedZone = sameAreaZones[0];
        }
      }

      if (matchedZone) {
        const isUnl = Boolean(
          matchedZone.isUnlimitedCapacity || isUnlimitedCapacityArea(matchedZone.area, loc)
        );
        const partialInactive = inactiveSetByZoneId.get(matchedZone.id);
        const locInactive = Boolean(matchedZone.isActive === false || partialInactive?.has(loc));
        slotMetaMap.set(loc, {
          lokasi: loc,
          area: matchedZone.area,
          warehouseId: matchedZone.warehouseId || getDefaultWarehouseIdForZone(matchedZone),
          zoneId: matchedZone.id,
          zoneName: matchedZone.zoneName,
          category: matchedZone.category,
          color: matchedZone.color,
          maxCapacity: isUnl ? 0 : matchedZone.defaultMaxCapacity,
          isOverridden: false,
          isUnlimitedCapacity: isUnl,
          isInactive: locInactive,
          isMainRack: resolveZoneIsMainRack(matchedZone),
          storageRole: resolveZoneStorageRole(matchedZone),
        });
      } else {
        const infRole = resolveZoneStorageRole({
          area: inferred.area,
          prefix: loc.replace(/\d+$/, ''),
          staticLocations: [loc],
        });
        slotMetaMap.set(loc, {
          lokasi: loc,
          area: inferred.area,
          warehouseId: getDefaultWarehouseIdForZone({
            id: inferred.zoneId,
            area: inferred.area,
            prefix: loc,
          }),
          zoneId: inferred.zoneId,
          zoneName: inferred.zoneName,
          category: inferred.category,
          color: inferred.color,
          maxCapacity: inferred.isUnlimitedCapacity ? 0 : inferred.defaultMaxCapacity,
          isOverridden: false,
          isUnlimitedCapacity: Boolean(inferred.isUnlimitedCapacity || isUnlimitedCapacityArea(inferred.area, loc)),
          isInactive: false,
          isMainRack: infRole === 'MAIN_RACK',
          storageRole: infRole,
        });
      }
    }
  });

  // 6. Compose final ComputedRackSlot list
  //    Invarian: Lokasi Non-Aktif yang KOSONG (0 pcs) disembunyikan total dari kapasitas, grid, tabel & replenish.
  //    Jika masih ada stok fisik aktual (> 0 pcs), tetap ditampilkan dengan flag `isInactive: true` (Anti-Stok-Tersembunyi).
  const result: ComputedRackSlot[] = [];
  slotMetaMap.forEach((meta, loc) => {
    const skuMap = stockByLoc.get(loc);
    const items = skuMap
      ? Array.from(skuMap.values()).sort((a, b) => b.qty - a.qty || a.sku.localeCompare(b.sku))
      : [];
    let currentQty = 0;
    for (let i = 0; i < items.length; i++) currentQty += items[i].qty;

    if (meta.isInactive && currentQty <= 0) {
      return;
    }

    const simDelta = simDeltaByLoc.get(loc) || 0;
    const simulatedQty = Math.max(0, currentQty + simDelta);
    const isUnlimited = Boolean(meta.isUnlimitedCapacity || isUnlimitedCapacityArea(meta.area, loc));
    const maxCap = isUnlimited ? 0 : Math.max(1, meta.maxCapacity || 25);

    const fillPercent = isUnlimited ? 0 : Math.round((currentQty / maxCap) * 100);
    const simulatedPercent = isUnlimited ? 0 : Math.round((simulatedQty / maxCap) * 100);

    const effectiveRole =
      meta.storageRole ||
      resolveZoneStorageRole({
        area: meta.area,
        prefix: loc.replace(/\d+$/, ''),
        staticLocations: [loc],
        isMainRack: meta.isMainRack,
      });

    result.push({
      lokasi: loc,
      area: meta.area,
      warehouseId: meta.warehouseId,
      zoneId: meta.zoneId,
      zoneName: meta.zoneName,
      category: meta.category,
      color: meta.color,
      currentQty,
      simulatedQty,
      maxCapacity: maxCap,
      fillPercent,
      simulatedPercent,
      availableSpace: isUnlimited ? 0 : Math.max(0, maxCap - currentQty),
      overCapacityQty: isUnlimited ? 0 : Math.max(0, currentQty - maxCap),
      skuCount: items.length,
      items,
      status: getRackStatusLevel(currentQty, maxCap, isUnlimited),
      simulatedStatus: getRackStatusLevel(simulatedQty, maxCap, isUnlimited),
      isOverridden: meta.isOverridden,
      isUnlimitedCapacity: isUnlimited,
      isInactive: Boolean(meta.isInactive),
      isMainRack: meta.isMainRack !== undefined ? meta.isMainRack : effectiveRole === 'MAIN_RACK',
      storageRole: effectiveRole,
      storageType: meta.storageType || resolveZoneStorageType(meta.area),
      notes: meta.notes,
    });
  });

  return result.sort((a, b) => a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true }));
}

export function getDefaultOverheadKoliPrefix(zone: Pick<RackZoneRule, 'prefix' | 'overheadKoliPrefix'>): string {
  if (zone.overheadKoliPrefix && zone.overheadKoliPrefix.trim()) {
    return zone.overheadKoliPrefix.trim().toUpperCase();
  }
  const cleanPref = String(zone.prefix || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleanPref) return 'KR';
  return cleanPref.startsWith('K') ? cleanPref : `K${cleanPref}`;
}

export function buildAutoRackUnitsForZone(
  zone: RackZoneRule,
  existingUnits: RackUnitConfig[] = [],
  options?: {
    levelsPerUnit?: number;
    defaultColumns?: 3 | 4;
    tierOrder?: 'TOP_TO_BOTTOM' | 'BOTTOM_TO_TOP';
    overheadKoliPrefix?: string;
  }
): RackUnitConfig[] {
  const expanded = expandZoneLocations(zone);
  if (expanded.length === 0) return [];

  const levels = Math.max(1, Math.min(8, Number(options?.levelsPerUnit ?? zone.levelsPerUnit) || 4));
  const defCols: 3 | 4 =
    Number(options?.defaultColumns ?? zone.defaultColumnsPerUnit) === 3 ? 3 : 4;
  const order = options?.tierOrder ?? zone.tierOrder ?? 'TOP_TO_BOTTOM';
  const koliPrefix = (
    options?.overheadKoliPrefix || getDefaultOverheadKoliPrefix(zone)
  )
    .trim()
    .toUpperCase();

  const existingByIndex = new Map<number, RackUnitConfig>();
  for (const u of existingUnits) {
    if (u.zoneId === zone.id) {
      existingByIndex.set(u.unitIndex, u);
    }
  }

  const units: RackUnitConfig[] = [];
  let koliCounter = 1;

  for (let i = 0; i < expanded.length; i += levels) {
    const unitIndex = Math.floor(i / levels) + 1;
    const chunk = expanded.slice(i, i + levels);
    const tierLocations = order === 'BOTTOM_TO_TOP' ? [...chunk].reverse() : chunk;
    const prevUnit = existingByIndex.get(unitIndex);
    const cols: 3 | 4 = prevUnit ? prevUnit.columns : defCols;

    let overheadKoliLocations: string[] = [];
    if (prevUnit && prevUnit.overheadKoliLocations.length === cols && !options?.overheadKoliPrefix) {
      overheadKoliLocations = [...prevUnit.overheadKoliLocations];
      koliCounter += cols;
    } else {
      for (let k = 0; k < cols; k++) {
        overheadKoliLocations.push(`${koliPrefix}${String(koliCounter++).padStart(3, '0')}`);
      }
    }

    const firstLoc = chunk[0];
    const lastLoc = chunk[chunk.length - 1];
    units.push({
      id: prevUnit?.id || `unit_${zone.id}_${unitIndex}`,
      zoneId: zone.id,
      unitIndex,
      label: firstLoc === lastLoc ? `Unit ${unitIndex} (${firstLoc})` : `Unit ${unitIndex} (${firstLoc}–${lastLoc})`,
      columns: cols,
      tierLocations,
      overheadKoliLocations,
    });
  }

  return units;
}

export function resolveZoneRackUnits(
  zone: RackZoneRule,
  config: RackCapacityConfig
): RackUnitConfig[] {
  const configured = (config.rackUnits || [])
    .filter((u) => u.zoneId === zone.id && u.tierLocations.length > 0)
    .sort((a, b) => a.unitIndex - b.unitIndex);
  if (configured.length > 0) return configured;
  return buildAutoRackUnitsForZone(zone);
}

export function buildRackToOverheadKoliMap(config: RackCapacityConfig): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const zone of config.zones || []) {
    if (resolveZoneStorageType(zone) !== 'RACK') continue;
    const units = resolveZoneRackUnits(zone, config);
    for (const unit of units) {
      const koliList = (unit.overheadKoliLocations || [])
        .map((k) => String(k || '').trim().toUpperCase())
        .filter(Boolean);
      if (koliList.length === 0) continue;
      for (const tierLoc of unit.tierLocations || []) {
        const key = String(tierLoc || '').trim().toUpperCase();
        if (!key) continue;
        map.set(key, koliList);
      }
    }
  }
  return map;
}

export const RACK_SAFE_TARGET_PERCENT = 75; // Maksimal keterisian 75% untuk rak tujuan agar barang tidak sesak dan picker leluasa

export function getSafeTargetCapacity(maxCapacity: number, targetPercent = RACK_SAFE_TARGET_PERCENT): number {
  return Math.max(1, Math.floor(maxCapacity * (targetPercent / 100)));
}

function extractNumericSuffix(lokasi: string): { prefix: string; num: number | null } {
  const m = lokasi.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!m) return { prefix: lokasi, num: null };
  return { prefix: m[1], num: parseInt(m[2], 10) };
}

/**
 * Recommends nearest empty or low-occupancy racks in the SAME operational area & category/zone.
 * Strictly excludes Blok F (SHOPEE, TIKTOK, STUDIO), Perbaikan (CC, PMK, DF), and Anomali.
 * Strictly respects RACK_SAFE_TARGET_PERCENT (max 75%) so target racks NEVER become choked/full.
 */
export function getRecommendedNearbyRacks(
  sourceSlot: ComputedRackSlot,
  allSlots: ComputedRackSlot[],
  limit = 6
): ComputedRackSlot[] {
  if (isExcludedFromWarehouseRelocation(sourceSlot.area, sourceSlot.lokasi)) {
    return [];
  }

  const srcParsed = extractNumericSuffix(sourceSlot.lokasi);

  const candidates = allSlots.filter((s) => {
    if (s.lokasi === sourceSlot.lokasi) return false;
    if (isExcludedFromWarehouseRelocation(s.area, s.lokasi)) return false;
    if (s.area.toUpperCase() !== sourceSlot.area.toUpperCase()) return false;
    if (s.category.toLowerCase() !== sourceSlot.category.toLowerCase()) return false;
    const safeCap = getSafeTargetCapacity(s.maxCapacity);
    const safeRem = safeCap - s.simulatedQty;
    // Strictly exclude racks that are already full or near capacity (>70%) or have < 5 pcs safe room
    return s.simulatedPercent <= 70 && safeRem >= 5;
  });

  candidates.sort((a, b) => {
    const aParsed = extractNumericSuffix(a.lokasi);
    const bParsed = extractNumericSuffix(b.lokasi);

    // Prefer same prefix (e.g. A -> A)
    const aSamePrefix = aParsed.prefix === srcParsed.prefix ? 0 : 1;
    const bSamePrefix = bParsed.prefix === srcParsed.prefix ? 0 : 1;
    if (aSamePrefix !== bSamePrefix) return aSamePrefix - bSamePrefix;

    // Prefer empty racks (0 pcs) or racks with plenty of space (<= 30% occupancy)
    const aEmpty = a.simulatedQty === 0 ? 0 : a.simulatedPercent <= 30 ? 1 : 2;
    const bEmpty = b.simulatedQty === 0 ? 0 : b.simulatedPercent <= 30 ? 1 : 2;
    if (aEmpty !== bEmpty) return aEmpty - bEmpty;

    // Prefer close rack numbers within reasonable proximity tiers
    if (srcParsed.num !== null && aParsed.num !== null && bParsed.num !== null) {
      const distA = Math.abs(aParsed.num - srcParsed.num);
      const distB = Math.abs(bParsed.num - srcParsed.num);
      const tierA = Math.floor(distA / 10);
      const tierB = Math.floor(distB / 10);
      if (tierA !== tierB) return tierA - tierB;
    }

    return a.simulatedPercent - b.simulatedPercent;
  });

  return candidates.slice(0, limit);
}

/**
 * Single source of truth storage category classification aligned with WH 1 & WH 2 layout:
 * - AKSESORIS          -> Area Aksesoris (BELT/CARD/GIFT/BOX)
 * - SALE_SPECIAL       -> D (WH 1) -> overflow E -> I (if active) -> Koli WH 2; from WH 2 straight to Koli WH 2
 * - SLOW_MOVING        -> E (WH 1) / I (WH 2 when active), strictly excluding ytd=0 new arrivals
 * - DRESS_SET_JUMPSUIT -> A (WH 1) / H (WH 2) — checked BEFORE Bottom so ONE SET/SKIRT stays in A/H!
 * - BOTTOM             -> B (WH 1) / G (WH 2)
 * - TOP                -> C (WH 1) / F (WH 2) (includes Outer/Blazer/Cardigan/Jacket/Knit)
 */
export function inferGarmentCategoryGroup(
  namaProduk: string,
  kategori?: string
): Exclude<StorageCategoryGroup, 'SLOW_MOVING'> {
  const combined = `${kategori || ''} ${namaProduk || ''}`.toUpperCase();
  if (
    /\b(ACCESSOR|ACCESSORIES|AKSESORIS|BELT|IKAT PINGGANG|GESPER|CARD|KARTU|GIFT|KADO|BOX|KOTAK|BAG|TAS|SCARF|HIJAB|PASHMINA|BROOCH|BROS|EARRING|NECKLACE|BRACELET|PIN|POUCH|TOTEBAG|PAPERBAG)\b/.test(
      combined
    )
  ) {
    return 'AKSESORIS';
  }
  if (
    /\b(SALE|CLEARANCE|PROMO|DISKON|SPECIAL\s*CONDITIONS?|DEFECT\s*SALE|SAMPLE\s*SALE)\b/.test(
      combined
    )
  ) {
    return 'SALE_SPECIAL';
  }
  // ONE SET / SET / SUIT / DRESS / JUMPSUIT MUST precede Bottom so "CLOTHING/ONE SET/SKIRT" maps to A / H!
  if (
    /\b(DRESS|GAMIS|MIDI|MAXI|MINI\s*DRESS|TUNIK|TUNIC|JUMPSUIT|ROMPER|OVERALL|GAUN|ABAYA|ONE\s*SET|ONESET|SET|SUIT)\b/.test(
      combined
    )
  ) {
    return 'DRESS_SET_JUMPSUIT';
  }
  if (
    /\b(BOTTOM|PANTS|CELANA|SKIRT|ROK|CULOTTE|KULOT|JEANS|DENIM|TROUSER|SHORTS?|SKORT|LEGGING)\b/.test(
      combined
    )
  ) {
    return 'BOTTOM';
  }
  return 'TOP';
}

export function inferStorageCategoryGroup(
  namaProduk: string,
  kategori?: string,
  options?: {
    sku?: string;
    velocityMap?: Map<string, SkuVelocityInfo> | null;
    slowMovingWindowDays?: SlowMovingWindowDays;
  }
): StorageCategoryGroup {
  const base = inferGarmentCategoryGroup(namaProduk, kategori);
  if (base === 'AKSESORIS' || base === 'SALE_SPECIAL') return base;
  if (
    options?.sku &&
    options?.velocityMap &&
    isSkuSlowMoving(options.sku, options.velocityMap, options.slowMovingWindowDays ?? 60)
  ) {
    return 'SLOW_MOVING';
  }
  return base;
}

export function getRackCategoryGroupForSlot(
  slot: Pick<ComputedRackSlot, 'area' | 'lokasi' | 'category'>
): StorageCategoryGroup | 'UMUM' | 'KOLI' {
  const areaUp = String(slot.area || '').trim().toUpperCase();
  const catUp = String(slot.category || '').trim().toUpperCase();
  const locUp = String(slot.lokasi || '').trim().toUpperCase();

  if (
    areaUp === 'KOLIAN' ||
    areaUp === 'KOLI' ||
    /^[RVZX]-?\d+$/i.test(locUp) ||
    isSemanticKoliCode(locUp)
  ) {
    return 'KOLI';
  }
  if (
    areaUp === 'AKSESORIS' ||
    /\b(AKSESORIS|ACCESSOR|BELT|CARD|GIFT|BOX)\b/.test(catUp)
  ) {
    return 'AKSESORIS';
  }
  if (
    /\b(SALE|PROMO|CLEARANCE|DISKON|SPECIAL\s*CONDITIONS?)\b/.test(catUp) ||
    /^D\d+$/i.test(locUp)
  ) {
    return 'SALE_SPECIAL';
  }
  if (/\b(SLOW\s*MOV|SLOW)\b/.test(catUp)) {
    return 'SLOW_MOVING';
  }
  if (/\b(DRESS|GAMIS|TUNIK|JUMPSUIT|ONE\s*SET|ONESET|SET|ROMPER)\b/.test(catUp)) {
    return 'DRESS_SET_JUMPSUIT';
  }
  if (/\b(BOTTOM|ROK|CELANA|PANTS|SKIRT|SHORTS?|SKORT)\b/.test(catUp)) {
    return 'BOTTOM';
  }
  if (/\b(TOP|BLOUSE|SHIRT|KEMEJA|OUTER|KNIT|CARDIGAN|VEST)\b/.test(catUp)) {
    return 'TOP';
  }
  return 'UMUM';
}

/**
 * Maps a product's category, name (and optional live velocity) to the primary WH 1 zone prefix:
 * - A: Dress, One Set, Jumpsuit, Romper, Tunik (WH 2 mirror: H)
 * - B: Bottom / Skirt / Pants / Short / Skort (WH 2 mirror: G)
 * - C: Top / Blouse / Shirt / Outer / Knit (WH 2 mirror: F)
 * - D: Sale / Special Conditions / Clearance / Promo
 * - E: Slow Moving (ytd > 0 & 0 sold within windowDays; WH 2 mirror: I)
 */
export function inferTargetAbcdPrefixForProduct(
  namaProduk: string,
  kategori?: string,
  options?: {
    sku?: string;
    velocityMap?: Map<string, SkuVelocityInfo> | null;
    slowMovingWindowDays?: SlowMovingWindowDays;
  }
): {
  prefix: 'A' | 'B' | 'C' | 'D' | 'E';
  wh2Prefix: 'F' | 'G' | 'H' | 'I' | null;
  categoryLabel: string;
  categoryGroup: StorageCategoryGroup;
  baseCategoryGroup: Exclude<StorageCategoryGroup, 'SLOW_MOVING'>;
} {
  const baseGroup = inferGarmentCategoryGroup(namaProduk, kategori);
  const group = inferStorageCategoryGroup(namaProduk, kategori, options);

  if (group === 'SALE_SPECIAL') {
    return {
      prefix: 'D',
      wh2Prefix: null,
      categoryLabel: 'Sale / Special',
      categoryGroup: group,
      baseCategoryGroup: baseGroup,
    };
  }
  if (group === 'SLOW_MOVING') {
    return {
      prefix: 'E',
      wh2Prefix: 'I',
      categoryLabel: 'Slow Moving',
      categoryGroup: group,
      baseCategoryGroup: baseGroup,
    };
  }
  if (group === 'DRESS_SET_JUMPSUIT') {
    return {
      prefix: 'A',
      wh2Prefix: 'H',
      categoryLabel: 'Dress / Set / Jumpsuit',
      categoryGroup: group,
      baseCategoryGroup: baseGroup,
    };
  }
  if (group === 'BOTTOM') {
    return {
      prefix: 'B',
      wh2Prefix: 'G',
      categoryLabel: 'Bottom',
      categoryGroup: group,
      baseCategoryGroup: baseGroup,
    };
  }
  return {
    prefix: 'C',
    wh2Prefix: 'F',
    categoryLabel: 'Top',
    categoryGroup: group,
    baseCategoryGroup: baseGroup,
  };
}

/**
 * Checks whether a rack/location is an eligible source for Tugas Putaway:
 * ONLY Transit (X, X001..X100, TRANSIT) and Kolian (R/V/Z).
 */
export function isPutawayEligibleSource(area: string, lokasi: string): boolean {
  const a = (area || '').trim().toUpperCase();
  const l = (lokasi || '').trim().toUpperCase();
  if (!l || l === '-' || l === 'TANPA LOKASI' || l === 'TRANSIT' || l === 'ONLINE' || l === 'OFFLINE') return false;
  if (a === 'BLOK F' || a === 'PERBAIKAN' || a === 'ANOMALI' || a === 'WAREHOUSE' || a === 'WAREHOUSE 2' || a === 'AKSESORIS' || a === 'ONPROGRESS' || a === 'STAGING' || /^(NEW|BIS)\d{3}$/.test(l)) {
    return false;
  }
  if (a === 'TRANSIT' || l === 'X' || /^X-?\d+$/.test(l)) {
    return true;
  }
  if (a === 'KOLIAN' || a === 'KOLI' || /^[RVZ]-?\d+$/.test(l) || isSemanticKoliCode(l)) {
    return true;
  }
  return false;
}

/**
 * Resolves target storage zone for Tugas Putaway & Replenish (WH 1 A-E, WH 2 F-I, Aksesoris).
 */
export function inferTargetZoneForPutaway(
  namaProduk: string,
  kategori?: string,
  options?: {
    sku?: string;
    velocityMap?: Map<string, SkuVelocityInfo> | null;
    slowMovingWindowDays?: SlowMovingWindowDays;
  }
): {
  area: 'Warehouse' | 'Aksesoris';
  prefix: 'A' | 'B' | 'C' | 'D' | 'E' | 'AKSESORIS';
  wh2Prefix: 'F' | 'G' | 'H' | 'I' | null;
  preferredAksPrefix?: 'BELT' | 'CARD' | 'GIFT' | 'BOX' | '';
  categoryLabel: string;
  categoryGroup: StorageCategoryGroup;
  baseCategoryGroup: Exclude<StorageCategoryGroup, 'SLOW_MOVING'>;
} {
  const combined = `${kategori || ''} ${namaProduk || ''}`.toUpperCase();
  const baseGroup = inferGarmentCategoryGroup(namaProduk, kategori);
  if (baseGroup === 'AKSESORIS') {
    let preferredAksPrefix: 'BELT' | 'CARD' | 'GIFT' | 'BOX' | '' = '';
    if (/\b(BELT|IKAT PINGGANG|GESPER)\b/.test(combined)) preferredAksPrefix = 'BELT';
    else if (/\b(CARD|KARTU)\b/.test(combined)) preferredAksPrefix = 'CARD';
    else if (/\b(GIFT|KADO)\b/.test(combined)) preferredAksPrefix = 'GIFT';
    else if (/\b(BOX|KOTAK|PAPERBAG)\b/.test(combined)) preferredAksPrefix = 'BOX';
    return {
      area: 'Aksesoris',
      prefix: 'AKSESORIS',
      wh2Prefix: null,
      preferredAksPrefix,
      categoryLabel: 'Aksesoris',
      categoryGroup: 'AKSESORIS',
      baseCategoryGroup: 'AKSESORIS',
    };
  }
  const abcd = inferTargetAbcdPrefixForProduct(namaProduk, kategori, options);
  return {
    area: 'Warehouse',
    prefix: abcd.prefix,
    wh2Prefix: abcd.wh2Prefix,
    categoryLabel: abcd.categoryLabel,
    categoryGroup: abcd.categoryGroup,
    baseCategoryGroup: abcd.baseCategoryGroup,
  };
}

/**
 * Normalizes product name by removing trailing size tokens so sibling sizes (e.g. Dress Cream S & Dress Cream M)
 * group together in Putaway Tier 2 placement matching.
 */
export function normalizeBaseProductNameForGrouping(namaProduk: string): string {
  const cleaned = cleanProductName(String(namaProduk || '')).trim();
  if (!cleaned) return '';
  return cleaned
    .replace(/(?:\s*[-/|()]\s*|\s+)(?:ALL\s*SIZE|FREE\s*SIZE|ONE\s*SIZE|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|4XL|S\/M|M\/L|L\/XL)\s*\)?$/i, '')
    .trim()
    .toLowerCase();
}

export interface KoliRefillCandidateSummary {
  totalRefillableSkus: number;
  totalRefillablePcs: number;
  sourceKoliRacksCount: number;
}

/**
 * Counts how many SKUs qualify for refill from Rak Koli ('Kolian': R, V, Z) -> Rak Utama ABCD ('Warehouse').
 * Rule: Triggers if total physical stock of that SKU in ABCD is <= triggerThreshold (default 3 pcs),
 * without waiting for the rack to become completely 0 pcs!
 */
export function getKoliToAbcdRefillSummary(
  allSlots: ComputedRackSlot[],
  existingMoves: SimulationMove[] = [],
  triggerThreshold = 3
): KoliRefillCandidateSummary {
  // 1. Calculate current total qty per SKU in ABCD Warehouse (including simulated incoming moves)
  const skuAbcdQty = new Map<string, number>();
  for (const s of allSlots) {
    if (s.area.toUpperCase() === 'WAREHOUSE' && /^[ABCDE]\d+$/i.test(s.lokasi)) {
      for (const it of s.items) {
        if (it.qty > 0) {
          const skuUp = it.sku.toUpperCase();
          skuAbcdQty.set(skuUp, (skuAbcdQty.get(skuUp) || 0) + it.qty);
        }
      }
    }
  }
  for (const m of existingMoves) {
    if (m.sku && /^[ABCDE]\d+$/i.test(m.toLokasi)) {
      const skuUp = m.sku.toUpperCase();
      skuAbcdQty.set(skuUp, (skuAbcdQty.get(skuUp) || 0) + m.qty);
    }
  }

  // 2. Find SKUs in Koli (R, V, Z) where current ABCD quantity <= triggerThreshold
  const refillSkus = new Set<string>();
  const sourceKoliRacks = new Set<string>();
  let totalPcs = 0;

  for (const s of allSlots) {
    const isKoli =
      (s.area.toUpperCase() === 'KOLIAN' || s.area.toUpperCase() === 'KOLI') &&
      (/^[RVZ]-?\d+$/i.test(s.lokasi) || isSemanticKoliCode(s.lokasi));
    if (!isKoli || s.currentQty <= 0) continue;

    for (const it of s.items) {
      const skuUp = it.sku.toUpperCase();
      const currentAbcd = skuAbcdQty.get(skuUp) || 0;
      if (it.qty > 0 && currentAbcd <= triggerThreshold) {
        refillSkus.add(skuUp);
        sourceKoliRacks.add(s.lokasi);
        totalPcs += it.qty;
      }
    }
  }

  return {
    totalRefillableSkus: refillSkus.size,
    totalRefillablePcs: totalPcs,
    sourceKoliRacksCount: sourceKoliRacks.size,
  };
}

/**
 * Generates Consolidated Refill Recommendations from Rak Koli (R, V, Z) -> Rak Utama (ABCD).
 *
 * REFILL & PLACEMENT LOGIC:
 * 1. TRIGGER THRESHOLD: SKU in ABCD with total physical quantity <= triggerThreshold (e.g. 2-3 pcs).
 * 2. PRIMARY TARGET (Existing Rack): If SKU already exists in a rack (e.g., A001), refill there IF A001 has safe space.
 * 3. FALLBACK TARGET (Empty/Available Category Rack): If A001 is already full or safe cap reached,
 *    refill into another available/empty rack in the same category zone (A=Dress, B=Bottom, C=Top, D=Sale).
 * 4. SAFE CAP: Target racks are never packed past `safeOccupancyPercent` (default 75%).
 * 5. ANTI-FRAGMENTATION: Prioritizes Koli boxes with the most refillable SKUs.
 */
export function generateConsolidatedKoliRefillMoves(
  allSlots: ComputedRackSlot[],
  catalogMap?: Map<string, EnrichedCatalogEntry>,
  existingMoves: SimulationMove[] = [],
  maxSkusToRecommend = 20,
  triggerThreshold = 3,
  safeOccupancyPercent = 75,
  maxPerSku = 12,
  velocityMap?: Map<string, SkuVelocityInfo> | null,
  slowMovingWindowDays: SlowMovingWindowDays = 60
): SimulationMove[] {
  // 1. Calculate current total qty and track existing rack locations per SKU across active main racks (WH 1 & WH 2)
  const isRefillMainSlot = (s: ComputedRackSlot) =>
    !s.isInactive &&
    !s.isUnlimitedCapacity &&
    !isExcludedFromWarehouseRelocation(s.area, s.lokasi) &&
    !isKoliSlotArea(s.area, s.lokasi) &&
    !isTransitSlotArea(s.area, s.lokasi) &&
    s.storageRole !== 'REPAIR_KOLI' &&
    s.isMainRack !== false &&
    s.area.toUpperCase() !== 'AKSESORIS';

  const skuAbcdQty = new Map<string, number>();
  const skuExistingRacks = new Map<string, string[]>();

  for (const s of allSlots) {
    if (isRefillMainSlot(s)) {
      for (const it of s.items) {
        if (it.qty > 0) {
          const skuUp = it.sku.toUpperCase();
          skuAbcdQty.set(skuUp, (skuAbcdQty.get(skuUp) || 0) + it.qty);
          const list = skuExistingRacks.get(skuUp) || [];
          if (!list.includes(s.lokasi)) list.push(s.lokasi);
          skuExistingRacks.set(skuUp, list);
        }
      }
    }
  }
  const slotAreaLookup = new Map<string, ComputedRackSlot>();
  for (const s of allSlots) slotAreaLookup.set(s.lokasi.toUpperCase(), s);
  for (const m of existingMoves) {
    if (!m.sku || !m.toLokasi) continue;
    const dst = slotAreaLookup.get(m.toLokasi.toUpperCase());
    if ((dst && isRefillMainSlot(dst)) || /^[ABCDE]\d+$/i.test(m.toLokasi)) {
      const skuUp = m.sku.toUpperCase();
      skuAbcdQty.set(skuUp, (skuAbcdQty.get(skuUp) || 0) + m.qty);
      const list = skuExistingRacks.get(skuUp) || [];
      if (!list.includes(m.toLokasi)) list.push(m.toLokasi);
      skuExistingRacks.set(skuUp, list);
    }
  }

  // 2. Collect refillable items per Koli rack (R, V, Z, K+Prefix)
  interface RefillCandidateItem {
    fromLokasi: string;
    sku: string;
    nama_produk: string;
    size: string;
    availableQtyInKoli: number;
    currentAbcdQty: number;
    targetPrefix: 'A' | 'B' | 'C' | 'D' | 'E';
    wh2Prefix: 'F' | 'G' | 'H' | 'I' | null;
    categoryGroup: StorageCategoryGroup;
    categoryLabel: string;
    slowRank: number;
  }

  const candidatesByKoliRack = new Map<string, RefillCandidateItem[]>();

  for (const s of allSlots) {
    const isKoli =
      !s.isInactive &&
      s.storageRole !== 'REPAIR_KOLI' &&
      (s.area.toUpperCase() === 'KOLIAN' || s.area.toUpperCase() === 'KOLI') &&
      (/^[RVZ]-?\d+$/i.test(s.lokasi) || isSemanticKoliCode(s.lokasi));
    if (!isKoli || s.currentQty <= 0) continue;

    const list: RefillCandidateItem[] = [];
    for (const it of s.items) {
      const skuUp = it.sku.toUpperCase();
      const currentAbcd = skuAbcdQty.get(skuUp) || 0;
      if (it.qty <= 0 || currentAbcd > triggerThreshold) continue;

      const catInfo = catalogMap?.get(skuUp);
      const nama =
        (catInfo?.nama_produk && catInfo.nama_produk !== skuUp ? catInfo.nama_produk : '') ||
        it.nama_produk ||
        skuUp;
      const size =
        (catInfo?.size && catInfo.size !== '-' ? catInfo.size : '') || it.size || '-';
      const inferred = inferTargetAbcdPrefixForProduct(nama, catInfo?.kategori, {
        sku: skuUp,
        velocityMap,
        slowMovingWindowDays,
      });

      list.push({
        fromLokasi: s.lokasi,
        sku: skuUp,
        nama_produk: nama,
        size,
        availableQtyInKoli: it.qty,
        currentAbcdQty: currentAbcd,
        targetPrefix: inferred.prefix,
        wh2Prefix: inferred.wh2Prefix,
        categoryGroup: inferred.categoryGroup,
        categoryLabel: inferred.categoryLabel,
        slowRank: getSkuSlowMovingRank(skuUp, velocityMap),
      });
    }

    if (list.length > 0) {
      candidatesByKoliRack.set(s.lokasi, list);
    }
  }

  if (candidatesByKoliRack.size === 0) return [];

  // Sort source Koli racks by number of refillable SKUs descending
  const sortedKoliEntries = Array.from(candidatesByKoliRack.entries()).sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], undefined, { numeric: true })
  );

  // Pick up to maxSkusToRecommend unique SKUs (non-slow first, longest-idle first for slow-moving pool)
  const pickedSkus = new Set<string>();
  const selectedItems: RefillCandidateItem[] = [];

  for (const [, items] of sortedKoliEntries) {
    items.sort((a, b) => {
      const aSlow = a.categoryGroup === 'SLOW_MOVING' ? 1 : 0;
      const bSlow = b.categoryGroup === 'SLOW_MOVING' ? 1 : 0;
      if (aSlow !== bSlow) return aSlow - bSlow;
      return a.slowRank - b.slowRank;
    });
    for (const item of items) {
      if (pickedSkus.size >= maxSkusToRecommend) break;
      if (pickedSkus.has(item.sku)) continue;
      pickedSkus.add(item.sku);
      selectedItems.push(item);
    }
    if (pickedSkus.size >= maxSkusToRecommend) break;
  }

  // 3. Prepare mutable safe remaining space tracker for WH 1 (A–E) and active WH 2 (F–I) main racks
  interface TargetBinTracker {
    lokasi: string;
    prefix: string;
    catGroup: StorageCategoryGroup | 'UMUM' | 'KOLI';
    remainingSpace: number;
    maxCapacity: number;
    currentSimulated: number;
  }

  const abcdTargetBinsMap = new Map<string, TargetBinTracker>();
  const racksByGroup = new Map<StorageCategoryGroup, TargetBinTracker[]>();

  for (const s of allSlots) {
    if (!isRefillMainSlot(s)) continue;
    const m = s.lokasi.match(/^([A-Z]+)(\d+)$/i);
    if (!m) continue;
    const p = m[1].toUpperCase();
    const safeCap = getSafeTargetCapacity(s.maxCapacity, safeOccupancyPercent);
    const rem = Math.max(0, safeCap - s.simulatedQty);
    const bin: TargetBinTracker = {
      lokasi: s.lokasi,
      prefix: p,
      catGroup: getRackCategoryGroupForSlot(s),
      remainingSpace: rem,
      maxCapacity: s.maxCapacity,
      currentSimulated: s.simulatedQty,
    };
    abcdTargetBinsMap.set(s.lokasi, bin);

    if (rem >= 5 && (s.simulatedQty / (s.maxCapacity || 80)) * 100 < safeOccupancyPercent) {
      if (bin.catGroup !== 'UMUM' && bin.catGroup !== 'KOLI') {
        const arr = racksByGroup.get(bin.catGroup) || [];
        arr.push(bin);
        racksByGroup.set(bin.catGroup, arr);
      }
    }
  }

  // Sort each group: WH 1 primary prefix first, then empty racks, then natural order
  const sortPool = (pool: TargetBinTracker[], primaryPrefix: string) => {
    pool.sort((a, b) => {
      const aPrim = a.prefix === primaryPrefix ? 0 : 1;
      const bPrim = b.prefix === primaryPrefix ? 0 : 1;
      if (aPrim !== bPrim) return aPrim - bPrim;
      const aEmpty = a.currentSimulated === 0 ? 0 : 1;
      const bEmpty = b.currentSimulated === 0 ? 0 : 1;
      if (aEmpty !== bEmpty) return aEmpty - bEmpty;
      return a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true });
    });
  };
  racksByGroup.forEach((pool, grp) => {
    const primary =
      grp === 'DRESS_SET_JUMPSUIT'
        ? 'A'
        : grp === 'BOTTOM'
        ? 'B'
        : grp === 'TOP'
        ? 'C'
        : grp === 'SALE_SPECIAL'
        ? 'D'
        : grp === 'SLOW_MOVING'
        ? 'E'
        : '';
    sortPool(pool, primary);
  });

  // 4. Generate Refill Moves
  const generatedMoves: SimulationMove[] = [];
  const nowIso = new Date().toISOString();
  let seq = 1;

  for (const item of selectedItems) {
    let targetBin: TargetBinTracker | null = null;
    const existingRackLocs = skuExistingRacks.get(item.sku) || [];

    for (const loc of existingRackLocs) {
      const b = abcdTargetBinsMap.get(loc);
      if (!b || b.remainingSpace < 3) continue;
      if (item.categoryGroup === 'SALE_SPECIAL' && b.catGroup !== 'SALE_SPECIAL' && b.catGroup !== 'SLOW_MOVING') {
        continue;
      }
      targetBin = b;
      break;
    }

    // Fallback:
    // - SALE_SPECIAL: D -> E (WH 1 Slow) -> I (WH 2 Slow if active) -> otherwise leave in Koli WH 2!
    // - Others: matching category group across WH 1 then WH 2 (e.g. A -> H, B -> G, C -> F, E -> I)
    if (!targetBin) {
      const primaryPool = racksByGroup.get(item.categoryGroup) || [];
      for (const b of primaryPool) {
        if (b.remainingSpace >= 3) {
          targetBin = b;
          break;
        }
      }
    }
    if (!targetBin && item.categoryGroup === 'SALE_SPECIAL') {
      const slowPool = racksByGroup.get('SLOW_MOVING') || [];
      for (const b of slowPool) {
        if (b.remainingSpace >= 3) {
          targetBin = b;
          break;
        }
      }
    }

    if (!targetBin) continue;

    const desiredRefill = Math.min(
      item.availableQtyInKoli,
      Math.max(1, maxPerSku - item.currentAbcdQty),
      targetBin.remainingSpace
    );
    if (desiredRefill <= 0) continue;

    targetBin.remainingSpace -= desiredRefill;
    targetBin.currentSimulated += desiredRefill;
    skuAbcdQty.set(item.sku, (skuAbcdQty.get(item.sku) || 0) + desiredRefill);

    generatedMoves.push({
      id: `refill_${Date.now()}_${seq++}`,
      fromLokasi: item.fromLokasi,
      toLokasi: targetBin.lokasi,
      sku: item.sku,
      nama_produk: item.nama_produk,
      size: item.size,
      category: item.categoryLabel,
      moveType: 'REFILL_KOLI',
      qty: desiredRefill,
      createdAt: nowIso,
    });
  }

  return generatedMoves;
}

export function isReplenishTargetSlot(slot: ComputedRackSlot): boolean {
  if (!slot || slot.isInactive || slot.isUnlimitedCapacity || slot.maxCapacity <= 0) return false;
  if (slot.storageRole === 'REPAIR_KOLI') return false;
  if (isExcludedFromWarehouseRelocation(slot.area, slot.lokasi)) return false;
  if (isPutawayEligibleSource(slot.area, slot.lokasi)) return false;
  return true;
}

export interface TargetedReplenishItem {
  id: string;
  key: string; // `${fromLokasi}::${toLokasi}::${sku}`
  fromLokasi: string;
  fromArea: string;
  toLokasi: string;
  toArea: string;
  toCategory: string;
  sku: string;
  nama_produk: string;
  size: string;
  baseModel: string;
  categoryLabel: string;
  currentMainRackQty: number;
  existingMainRacks: string[];
  availableInKoliQty: number;
  recommendedQty: number;
  urgency: 'KOSONG' | 'TIPIS';
  reasonLabel: string;
  isOverheadOfTarget?: boolean;
}

export interface TargetedReplenishRackSummary {
  lokasi: string;
  area: string;
  category: string;
  maxCapacity: number;
  safeCap: number;
  currentQty: number;
  reservedDestQty: number;
  beforeFreeSpace: number;
  recommendedQty: number;
  projectedQty: number;
  projectedPercent: number;
  items: TargetedReplenishItem[];
  unfilledReason?: string;
}

export interface TargetedRackReplenishOptions {
  targetLocations: string[];
  allSlots: ComputedRackSlot[];
  catalogMap?: Map<string, EnrichedCatalogEntry>;
  existingMoves?: SimulationMove[];
  reservedSourceQtyMap?: Map<string, number>;
  reservedDestQtyMap?: Map<string, number>;
  triggerThreshold?: number;
  safeOccupancyPercent?: number;
  maxPerSku?: number;
  sourceMode?: 'KOLI_ONLY' | 'KOLI_AND_TRANSIT';
  categoryMode?: 'STRICT' | 'ALL';
  includeZeroOnly?: boolean;
  overheadKoliByTargetRack?: Map<string, string[]>;
  velocityMap?: Map<string, SkuVelocityInfo> | null;
  slowMovingWindowDays?: SlowMovingWindowDays;
}

export interface TargetedRackReplenishPlan {
  targetRacks: TargetedReplenishRackSummary[];
  items: TargetedReplenishItem[];
  totalRecommendedPcs: number;
  totalRecommendedSkus: number;
  totalSourceKoliRacks: number;
  totalQualifyingPoolSkus: number;
  totalQualifyingPoolPcs: number;
  zeroStockSkusCount: number;
  thinStockSkusCount: number;
  unmatchedCategories: string[];
}

const REPLENISH_SIZE_RANK: Record<string, number> = {
  XS: 1,
  S: 2,
  M: 3,
  L: 4,
  XL: 5,
  XXL: 6,
  '2XL': 6,
  '3XL': 7,
  XXXL: 7,
  '4XL': 8,
  'ALL SIZE': 9,
  'FREE SIZE': 9,
  'ONE SIZE': 9,
};

function getReplenishSizeRank(size: string): number {
  const s = String(size || '').trim().toUpperCase();
  return REPLENISH_SIZE_RANK[s] ?? 50;
}

function isReplenishSourceLocation(
  area: string,
  lokasi: string,
  sourceMode: 'KOLI_ONLY' | 'KOLI_AND_TRANSIT'
): boolean {
  const a = (area || '').trim().toUpperCase();
  const l = (lokasi || '').trim().toUpperCase();
  if (l === 'TRANSIT' || a === 'PERBAIKAN' || a === 'SORTIR') return false;
  const isKoli =
    a === 'KOLIAN' || a === 'KOLI' || /^[RVZX]-?\d+$/i.test(l) || l === 'X' || isSemanticKoliCode(l);
  if (isKoli) return true;
  if (sourceMode === 'KOLI_AND_TRANSIT') {
    if (l === 'X' || /^X-?\d+$/i.test(l)) return true;
  }
  return false;
}

function doesSkuMatchTargetRack(
  inferred: ReturnType<typeof inferTargetZoneForPutaway>,
  targetSlot: ComputedRackSlot,
  namaProduk: string,
  rawKategori?: string
): boolean {
  const targetCatUp = String(targetSlot.category || '').trim().toUpperCase();
  const targetAreaUp = String(targetSlot.area || '').trim().toUpperCase();
  const targetLocUp = String(targetSlot.lokasi || '').trim().toUpperCase();

  if (
    !targetCatUp ||
    targetCatUp === 'UMUM' ||
    targetCatUp === 'CAMPURAN' ||
    targetCatUp === 'ALL' ||
    targetCatUp === 'SEMUA'
  ) {
    return true;
  }

  const slotGroup = getRackCategoryGroupForSlot(targetSlot);
  if (
    targetAreaUp === 'AKSESORIS' ||
    slotGroup === 'AKSESORIS'
  ) {
    if (inferred.area !== 'Aksesoris') return false;
    if (/\bBELT\b/.test(targetCatUp) || /^BELT/i.test(targetLocUp)) {
      return !inferred.preferredAksPrefix || inferred.preferredAksPrefix === 'BELT';
    }
    if (/\bCARD\b/.test(targetCatUp) || /^CARD/i.test(targetLocUp)) {
      return !inferred.preferredAksPrefix || inferred.preferredAksPrefix === 'CARD';
    }
    if (/\bGIFT\b/.test(targetCatUp) || /^GIFT/i.test(targetLocUp)) {
      return !inferred.preferredAksPrefix || inferred.preferredAksPrefix === 'GIFT';
    }
    if (/\bBOX\b/.test(targetCatUp) || /^BOX/i.test(targetLocUp)) {
      return !inferred.preferredAksPrefix || inferred.preferredAksPrefix === 'BOX';
    }
    return true;
  }

  // SALE/SPECIAL CONDITIONS: priority D, fallback E / I (Slow Moving) when D is full!
  if (slotGroup === 'SALE_SPECIAL') {
    return inferred.categoryGroup === 'SALE_SPECIAL';
  }
  if (slotGroup === 'SLOW_MOVING') {
    return inferred.categoryGroup === 'SLOW_MOVING' || inferred.categoryGroup === 'SALE_SPECIAL';
  }
  if (slotGroup === 'DRESS_SET_JUMPSUIT') {
    return inferred.categoryGroup === 'DRESS_SET_JUMPSUIT';
  }
  if (slotGroup === 'BOTTOM') {
    return inferred.categoryGroup === 'BOTTOM';
  }
  if (slotGroup === 'TOP') {
    return inferred.categoryGroup === 'TOP';
  }

  const tokens = targetCatUp
    .split(/[^A-Z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return true;
  const hay = `${rawKategori || ''} ${namaProduk || ''}`.toUpperCase();
  return tokens.some((tok) => hay.includes(tok));
}

/**
 * Generates a prioritized replenish plan from Koli (and optionally Transit) ONLY into
 * the user-selected empty/loose target picking racks, prioritizing empty (0 pcs) then thin SKUs
 * and grouping sibling sizes of the same product model together. Runs 100% in memory (0 byte egress).
 */
export function generateTargetedRackReplenishPlan(
  options: TargetedRackReplenishOptions
): TargetedRackReplenishPlan {
  const {
    targetLocations,
    allSlots,
    catalogMap,
    existingMoves = [],
    reservedSourceQtyMap,
    reservedDestQtyMap,
    triggerThreshold = 3,
    safeOccupancyPercent = 75,
    maxPerSku = 12,
    sourceMode = 'KOLI_ONLY',
    categoryMode = 'STRICT',
    includeZeroOnly = false,
    overheadKoliByTargetRack,
    velocityMap,
    slowMovingWindowDays = 60,
  } = options;

  const slotByLoc = new Map<string, ComputedRackSlot>();
  for (const s of allSlots) {
    slotByLoc.set(s.lokasi.toUpperCase(), s);
  }

  // Dedupe and normalize target racks in natural numeric order
  const uniqueTargetLocs = Array.from(
    new Set(targetLocations.map((l) => String(l || '').trim().toUpperCase()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  interface TargetRackBin {
    slot: ComputedRackSlot;
    safeCap: number;
    reservedDestQty: number;
    beforeFreeSpace: number;
    remainingSpace: number;
    existingBaseModels: Set<string>;
    items: TargetedReplenishItem[];
    recommendedQty: number;
  }

  const targetBins: TargetRackBin[] = [];
  const targetWarehouseIds = new Set<string>();

  for (const loc of uniqueTargetLocs) {
    const slot = slotByLoc.get(loc);
    if (!slot || !isReplenishTargetSlot(slot)) continue;
    const safeCap = getSafeTargetCapacity(slot.maxCapacity, safeOccupancyPercent);
    const reservedDest = Math.max(0, reservedDestQtyMap?.get(loc) || 0);
    const beforeFreeSpace = Math.max(0, safeCap - (slot.simulatedQty + reservedDest));
    const existingModels = new Set<string>();
    for (const it of slot.items || []) {
      if (it.qty <= 0) continue;
      const catInfo = catalogMap?.get(it.sku.toUpperCase());
      const resolvedName =
        (catInfo?.nama_produk && catInfo.nama_produk !== it.sku ? catInfo.nama_produk : '') ||
        it.nama_produk ||
        it.sku;
      const base = normalizeBaseProductNameForGrouping(resolvedName);
      if (base) existingModels.add(base);
    }
    if (slot.warehouseId) targetWarehouseIds.add(slot.warehouseId);
    targetBins.push({
      slot,
      safeCap,
      reservedDestQty: reservedDest,
      beforeFreeSpace,
      remainingSpace: beforeFreeSpace,
      existingBaseModels: existingModels,
      items: [],
      recommendedQty: 0,
    });
  }

  if (targetBins.length === 0) {
    return {
      targetRacks: [],
      items: [],
      totalRecommendedPcs: 0,
      totalRecommendedSkus: 0,
      totalSourceKoliRacks: 0,
      totalQualifyingPoolSkus: 0,
      totalQualifyingPoolPcs: 0,
      zeroStockSkusCount: 0,
      thinStockSkusCount: 0,
      unmatchedCategories: [],
    };
  }

  // 1. Compute live total qty and existing picking racks per SKU across all eligible main picking slots
  const skuMainQty = new Map<string, number>();
  const skuMainRacks = new Map<string, string[]>();

  for (const s of allSlots) {
    if (!isReplenishTargetSlot(s)) continue;
    for (const it of s.items || []) {
      if (it.qty <= 0) continue;
      const skuUp = it.sku.toUpperCase();
      skuMainQty.set(skuUp, (skuMainQty.get(skuUp) || 0) + it.qty);
      const list = skuMainRacks.get(skuUp) || [];
      if (!list.includes(s.lokasi)) list.push(s.lokasi);
      skuMainRacks.set(skuUp, list);
    }
  }

  // Track queued outgoing & incoming simulation moves so we neither double-spend Koli nor undercount main stock
  const queuedOutgoingByLocSku = new Map<string, number>();
  for (const m of existingMoves) {
    const qty = Math.max(0, Number(m.qty) || 0);
    if (!m.sku || qty <= 0) continue;
    const skuUp = m.sku.toUpperCase();
    const fromLoc = String(m.fromLokasi || '').trim().toUpperCase();
    const toLoc = String(m.toLokasi || '').trim().toUpperCase();

    if (fromLoc) {
      const k = `${fromLoc}__${skuUp}`;
      queuedOutgoingByLocSku.set(k, (queuedOutgoingByLocSku.get(k) || 0) + qty);
    }

    const toSlot = slotByLoc.get(toLoc);
    if (toSlot && isReplenishTargetSlot(toSlot)) {
      skuMainQty.set(skuUp, (skuMainQty.get(skuUp) || 0) + qty);
      const list = skuMainRacks.get(skuUp) || [];
      if (!list.includes(toSlot.lokasi)) list.push(toSlot.lokasi);
      skuMainRacks.set(skuUp, list);
    }
  }

  // 2. Collect qualifying source entries from Koli (and optionally Transit)
  interface SourcePoolEntry {
    fromLokasi: string;
    fromArea: string;
    fromWarehouseId?: string;
    sku: string;
    nama_produk: string;
    size: string;
    rawKategori: string;
    baseModel: string;
    inferred: ReturnType<typeof inferTargetZoneForPutaway>;
    availableQty: number;
    currentMainRackQty: number;
    existingMainRacks: string[];
    isOverheadOfTarget: boolean;
  }

  const targetOverheadKoliSet = new Set<string>();
  if (overheadKoliByTargetRack && overheadKoliByTargetRack.size > 0) {
    for (const bin of targetBins) {
      const koliList = overheadKoliByTargetRack.get(bin.slot.lokasi.toUpperCase()) || [];
      for (const kl of koliList) {
        targetOverheadKoliSet.add(kl.toUpperCase());
      }
    }
  }

  const rawPool: SourcePoolEntry[] = [];
  const effectiveThreshold = includeZeroOnly ? 0 : Math.max(0, triggerThreshold);

  for (const s of allSlots) {
    if (!isReplenishSourceLocation(s.area, s.lokasi, sourceMode) || s.currentQty <= 0) continue;
    const fromLocUp = s.lokasi.toUpperCase();

    for (const it of s.items || []) {
      if (it.qty <= 0) continue;
      const skuUp = it.sku.toUpperCase();
      const reservedQty =
        (reservedSourceQtyMap?.get(`${fromLocUp}__${skuUp}`) ??
          reservedSourceQtyMap?.get(`${fromLocUp}::${skuUp}`) ??
          0) + (queuedOutgoingByLocSku.get(`${fromLocUp}__${skuUp}`) || 0);
      const availQty = Math.max(0, it.qty - reservedQty);
      if (availQty <= 0) continue;

      const currentMain = skuMainQty.get(skuUp) || 0;
      if (currentMain > effectiveThreshold) continue;

      const catInfo = catalogMap?.get(skuUp);
      const nama =
        (catInfo?.nama_produk && catInfo.nama_produk !== skuUp ? catInfo.nama_produk : '') ||
        it.nama_produk ||
        skuUp;
      const size =
        (catInfo?.size && catInfo.size !== '-' ? catInfo.size : '') || it.size || '-';
      const rawKategori = catInfo?.kategori || '';
      const inferred = inferTargetZoneForPutaway(nama, rawKategori, {
        sku: skuUp,
        velocityMap,
        slowMovingWindowDays,
      });
      const baseModel = normalizeBaseProductNameForGrouping(nama) || skuUp.toLowerCase();

      rawPool.push({
        fromLokasi: s.lokasi,
        fromArea: s.area,
        fromWarehouseId: s.warehouseId,
        sku: skuUp,
        nama_produk: nama,
        size,
        rawKategori,
        baseModel,
        inferred,
        availableQty: availQty,
        currentMainRackQty: currentMain,
        existingMainRacks: skuMainRacks.get(skuUp) || [],
        isOverheadOfTarget: targetOverheadKoliSet.has(fromLocUp),
      });
    }
  }

  // Filter pool to entries matching at least one selected target rack (if categoryMode === 'STRICT')
  const matchingPool = rawPool.filter((entry) =>
    targetBins.some(
      (bin) =>
        categoryMode === 'ALL' ||
        doesSkuMatchTargetRack(entry.inferred, bin.slot, entry.nama_produk, entry.rawKategori)
    )
  );

  const qualifyingSkuSet = new Set<string>();
  let totalQualifyingPoolPcs = 0;
  for (const e of matchingPool) {
    qualifyingSkuSet.add(e.sku);
    totalQualifyingPoolPcs += e.availableQty;
  }

  // 3. Group matching pool by baseModel for serian cohesion and rank by urgency & impact
  interface ModelGroup {
    baseModel: string;
    hasZeroStock: boolean;
    hasOverheadKoli: boolean;
    minMainRackQty: number;
    totalKoliQty: number;
    sameBuilding: boolean;
    distinctKoliRacks: number;
    entries: SourcePoolEntry[];
  }

  const groupMap = new Map<string, SourcePoolEntry[]>();
  for (const entry of matchingPool) {
    const arr = groupMap.get(entry.baseModel) || [];
    arr.push(entry);
    groupMap.set(entry.baseModel, arr);
  }

  const modelGroups: ModelGroup[] = [];
  groupMap.forEach((entries, baseModel) => {
    let hasZero = false;
    let hasOverhead = false;
    let minMain = Number.MAX_SAFE_INTEGER;
    let totalKoli = 0;
    let sameBldg = false;
    const koliLocs = new Set<string>();

    for (const e of entries) {
      if (e.currentMainRackQty === 0) hasZero = true;
      if (e.isOverheadOfTarget) hasOverhead = true;
      if (e.currentMainRackQty < minMain) minMain = e.currentMainRackQty;
      totalKoli += e.availableQty;
      koliLocs.add(e.fromLokasi);
      if (e.fromWarehouseId && targetWarehouseIds.has(e.fromWarehouseId)) {
        sameBldg = true;
      }
    }

    entries.sort((a, b) => {
      if (a.currentMainRackQty !== b.currentMainRackQty) {
        return a.currentMainRackQty - b.currentMainRackQty;
      }
      if (a.isOverheadOfTarget !== b.isOverheadOfTarget) {
        return a.isOverheadOfTarget ? -1 : 1;
      }
      const rankA = getReplenishSizeRank(a.size);
      const rankB = getReplenishSizeRank(b.size);
      if (rankA !== rankB) return rankA - rankB;
      if (b.availableQty !== a.availableQty) return b.availableQty - a.availableQty;
      return a.fromLokasi.localeCompare(b.fromLokasi, undefined, { numeric: true });
    });

    modelGroups.push({
      baseModel,
      hasZeroStock: hasZero,
      hasOverheadKoli: hasOverhead,
      minMainRackQty: minMain,
      totalKoliQty: totalKoli,
      sameBuilding: sameBldg,
      distinctKoliRacks: koliLocs.size,
      entries,
    });
  });

  modelGroups.sort((a, b) => {
    if (a.hasZeroStock !== b.hasZeroStock) return a.hasZeroStock ? -1 : 1;
    if (a.hasOverheadKoli !== b.hasOverheadKoli) return a.hasOverheadKoli ? -1 : 1;
    if (a.minMainRackQty !== b.minMainRackQty) return a.minMainRackQty - b.minMainRackQty;
    if (b.totalKoliQty !== a.totalKoliQty) return b.totalKoliQty - a.totalKoliQty;
    if (a.sameBuilding !== b.sameBuilding) return a.sameBuilding ? -1 : 1;
    if (a.distinctKoliRacks !== b.distinctKoliRacks) return a.distinctKoliRacks - b.distinctKoliRacks;
    return a.baseModel.localeCompare(b.baseModel);
  });

  // 4. Allocate into selected target racks ONLY
  const allocatedPerSku = new Map<string, number>();
  const allItems: TargetedReplenishItem[] = [];
  const sourceKoliSet = new Set<string>();
  const recSkuSet = new Set<string>();
  const zeroRecSkus = new Set<string>();
  const thinRecSkus = new Set<string>();
  let totalRecommendedPcs = 0;

  for (const group of modelGroups) {
    // Stop early if every selected target rack is already full
    if (!targetBins.some((b) => b.remainingSpace >= 1)) break;

    for (const entry of group.entries) {
      const alreadyAllocatedForSku = allocatedPerSku.get(entry.sku) || 0;
      const skuNeedCap =
        maxPerSku > 0
          ? Math.max(0, maxPerSku - entry.currentMainRackQty - alreadyAllocatedForSku)
          : entry.availableQty;
      if (skuNeedCap <= 0) continue;

      const eligibleBins = targetBins.filter(
        (bin) =>
          bin.remainingSpace >= 1 &&
          (categoryMode === 'ALL' ||
            doesSkuMatchTargetRack(entry.inferred, bin.slot, entry.nama_produk, entry.rawKategori))
      );
      if (eligibleBins.length === 0) continue;

      let chosenBin: TargetRackBin | undefined;
      const fromLocUp = entry.fromLokasi.toUpperCase();
      // 0) Prefer selected target rack that sits directly underneath this overhead Koli box
      if (overheadKoliByTargetRack) {
        chosenBin = eligibleBins.find((b) =>
          (overheadKoliByTargetRack.get(b.slot.lokasi.toUpperCase()) || []).includes(fromLocUp)
        );
      }
      // 1) Prefer selected rack already receiving/containing the same base product model
      if (!chosenBin) {
        chosenBin = eligibleBins.find((b) => b.existingBaseModels.has(entry.baseModel));
      }
      // 2) Else prefer earliest selected rack that can fit this item cleanly
      if (!chosenBin) {
        const wanted = Math.min(entry.availableQty, skuNeedCap);
        chosenBin = eligibleBins.find((b) => b.remainingSpace >= wanted);
      }
      // 3) Else pick selected rack with the largest remaining space
      if (!chosenBin) {
        chosenBin = [...eligibleBins].sort((a, b) => b.remainingSpace - a.remainingSpace)[0];
      }
      if (!chosenBin) continue;

      const take = Math.min(entry.availableQty, skuNeedCap, chosenBin.remainingSpace);
      if (take <= 0) continue;

      chosenBin.remainingSpace -= take;
      chosenBin.recommendedQty += take;
      chosenBin.existingBaseModels.add(entry.baseModel);
      allocatedPerSku.set(entry.sku, alreadyAllocatedForSku + take);

      const urgency: 'KOSONG' | 'TIPIS' = entry.currentMainRackQty === 0 ? 'KOSONG' : 'TIPIS';
      const existingRacksHint =
        entry.existingMainRacks.length > 0
          ? ` di ${entry.existingMainRacks.slice(0, 2).join(', ')}`
          : '';
      const overheadPrefix = entry.isOverheadOfTarget ? 'Koli di atas rak · ' : '';
      const reasonLabel =
        urgency === 'KOSONG'
          ? `${overheadPrefix}Kosong di rak · Koli ada ${entry.availableQty} pcs`
          : `${overheadPrefix}Stok tipis (${entry.currentMainRackQty} pcs${existingRacksHint}) · Koli ada ${entry.availableQty} pcs`;

      const recItem: TargetedReplenishItem = {
        id: `tr_${entry.fromLokasi}_${chosenBin.slot.lokasi}_${entry.sku}`,
        key: `${entry.fromLokasi.toUpperCase()}::${chosenBin.slot.lokasi.toUpperCase()}::${entry.sku}`,
        fromLokasi: entry.fromLokasi,
        fromArea: entry.fromArea,
        toLokasi: chosenBin.slot.lokasi,
        toArea: chosenBin.slot.area,
        toCategory: chosenBin.slot.category,
        sku: entry.sku,
        nama_produk: entry.nama_produk,
        size: entry.size,
        baseModel: entry.baseModel,
        categoryLabel: entry.inferred.categoryLabel,
        currentMainRackQty: entry.currentMainRackQty,
        existingMainRacks: entry.existingMainRacks,
        availableInKoliQty: entry.availableQty,
        recommendedQty: take,
        urgency,
        reasonLabel,
        isOverheadOfTarget: entry.isOverheadOfTarget,
      };

      chosenBin.items.push(recItem);
      allItems.push(recItem);
      sourceKoliSet.add(entry.fromLokasi.toUpperCase());
      recSkuSet.add(entry.sku);
      if (urgency === 'KOSONG') zeroRecSkus.add(entry.sku);
      else thinRecSkus.add(entry.sku);
      totalRecommendedPcs += take;
    }
  }

  const unmatchedCategorySet = new Set<string>();
  const targetRacks: TargetedReplenishRackSummary[] = targetBins.map((bin) => {
    const projectedQty = bin.slot.simulatedQty + bin.reservedDestQty + bin.recommendedQty;
    const projectedPercent =
      bin.slot.maxCapacity > 0 ? Math.round((projectedQty / bin.slot.maxCapacity) * 100) : 0;

    let unfilledReason: string | undefined;
    if (bin.items.length === 0) {
      if (bin.beforeFreeSpace <= 0) {
        unfilledReason = `Rak sudah mencapai plafon aman ${safeOccupancyPercent}% (${bin.safeCap} pcs).`;
      } else {
        unfilledReason =
          categoryMode === 'STRICT'
            ? `Belum ada produk ${bin.slot.category} di Koli yang stok rak utamanya ≤ ${effectiveThreshold} pcs.`
            : `Belum ada stok di sumber terpilih dengan sisa rak utama ≤ ${effectiveThreshold} pcs.`;
        if (bin.slot.category) unmatchedCategorySet.add(bin.slot.category);
      }
    }

    return {
      lokasi: bin.slot.lokasi,
      area: bin.slot.area,
      category: bin.slot.category,
      maxCapacity: bin.slot.maxCapacity,
      safeCap: bin.safeCap,
      currentQty: bin.slot.currentQty,
      reservedDestQty: bin.reservedDestQty,
      beforeFreeSpace: bin.beforeFreeSpace,
      recommendedQty: bin.recommendedQty,
      projectedQty,
      projectedPercent,
      items: bin.items,
      unfilledReason,
    };
  });

  return {
    targetRacks,
    items: allItems,
    totalRecommendedPcs,
    totalRecommendedSkus: recSkuSet.size,
    totalSourceKoliRacks: sourceKoliSet.size,
    totalQualifyingPoolSkus: qualifyingSkuSet.size,
    totalQualifyingPoolPcs,
    zeroStockSkusCount: zeroRecSkus.size,
    thinStockSkusCount: thinRecSkus.size,
    unmatchedCategories: Array.from(unmatchedCategorySet),
  };
}

export interface ScatteredSkuSummary {
  totalScatteredSkus: number;
  totalMoveablePcs: number;
  affectedRacksCount: number;
}

/**
 * Counts how many SKUs in ABCD Warehouse are scattered across distant racks
 * (distance > distanceThreshold, default 3 racks).
 */
export function getScatteredSkuSummary(
  allSlots: ComputedRackSlot[],
  existingMoves: SimulationMove[] = [],
  distanceThreshold = 3
): ScatteredSkuSummary {
  const existingPairKeys = new Set(
    existingMoves.map((m) => `${m.fromLokasi}__${m.sku}`.toUpperCase())
  );

  // Group SKU occurrences in active main racks (WH 1 A–E & WH 2 F–I)
  const skuLocations = new Map<
    string,
    Array<{ lokasi: string; qty: number; prefix: string; num: number | null }>
  >();

  for (const s of allSlots) {
    if (
      s.isInactive ||
      s.isUnlimitedCapacity ||
      isExcludedFromWarehouseRelocation(s.area, s.lokasi) ||
      isKoliSlotArea(s.area, s.lokasi) ||
      isTransitSlotArea(s.area, s.lokasi) ||
      s.storageRole === 'REPAIR_KOLI' ||
      s.isMainRack === false ||
      s.area.toUpperCase() === 'AKSESORIS'
    ) {
      continue;
    }
    const parsed = extractNumericSuffix(s.lokasi);
    for (const it of s.items) {
      if (it.qty <= 0) continue;
      const skuUp = it.sku.toUpperCase();
      const list = skuLocations.get(skuUp) || [];
      list.push({
        lokasi: s.lokasi,
        qty: it.qty,
        prefix: parsed.prefix,
        num: parsed.num,
      });
      skuLocations.set(skuUp, list);
    }
  }

  const scatteredSkus = new Set<string>();
  const affectedRacks = new Set<string>();
  let moveablePcs = 0;

  for (const [sku, locs] of skuLocations.entries()) {
    if (locs.length < 2) continue;

    // Check if any pairs are distant (> distanceThreshold)
    let isScattered = false;
    for (let i = 0; i < locs.length; i++) {
      for (let j = i + 1; j < locs.length; j++) {
        const a = locs[i];
        const b = locs[j];
        if (a.prefix !== b.prefix) {
          isScattered = true;
          break;
        }
        if (a.num !== null && b.num !== null && Math.abs(a.num - b.num) > distanceThreshold) {
          isScattered = true;
          break;
        }
      }
      if (isScattered) break;
    }

    if (isScattered) {
      scatteredSkus.add(sku);
      // Sort by qty ascending (minority is moveable)
      const sorted = [...locs].sort((a, b) => a.qty - b.qty);
      for (let i = 0; i < sorted.length - 1; i++) {
        const key = `${sorted[i].lokasi}__${sku}`.toUpperCase();
        if (!existingPairKeys.has(key)) {
          moveablePcs += sorted[i].qty;
          affectedRacks.add(sorted[i].lokasi);
        }
      }
      affectedRacks.add(sorted[sorted.length - 1].lokasi);
    }
  }

  return {
    totalScatteredSkus: scatteredSkus.size,
    totalMoveablePcs: moveablePcs,
    affectedRacksCount: affectedRacks.size,
  };
}

/**
 * Generates Consolidation Recommendations for SKUs scattered across distant ABCD Warehouse racks.
 *
 * SKU CONSOLIDATION RULES:
 * 1. DISTANCE THRESHOLD: If SKU is in A001 (7 pcs) and A002 (2 pcs), leave as is (distance <= 3).
 *    If SKU is in A001 (7 pcs) and A016 (2 pcs), distance is 15 (> 3) -> consolidate!
 * 2. DIRECTION: Consolidates the minority quantity (2 pcs) into the majority rack (A001)
 *    provided A001 does not exceed safe target capacity (75%).
 * 3. CAPACITY SAFETY: If majority rack is full, checks if minority rack has room for majority,
 *    or consolidates into a clean/empty nearby rack in the same zone.
 */
export function generateConsolidatedSkuScatteredMoves(
  allSlots: ComputedRackSlot[],
  catalogMap?: Map<string, EnrichedCatalogEntry>,
  existingMoves: SimulationMove[] = [],
  distanceThreshold = 3,
  safeOccupancyPercent = 75,
  maxMovesToGenerate = 25
): SimulationMove[] {
  const existingPairKeys = new Set(
    existingMoves.map((m) => `${m.fromLokasi}__${m.sku}`.toUpperCase())
  );

  // Group active main rack slots across WH 1 (A–E) and WH 2 (F–I) for fast lookup
  const isMainConsolidationSlot = (s: ComputedRackSlot) =>
    !s.isInactive &&
    !s.isUnlimitedCapacity &&
    !isExcludedFromWarehouseRelocation(s.area, s.lokasi) &&
    !isKoliSlotArea(s.area, s.lokasi) &&
    !isTransitSlotArea(s.area, s.lokasi) &&
    s.storageRole !== 'REPAIR_KOLI' &&
    s.isMainRack !== false &&
    s.area.toUpperCase() !== 'AKSESORIS';

  const slotMap = new Map<string, ComputedRackSlot>();
  for (const s of allSlots) {
    if (isMainConsolidationSlot(s)) {
      slotMap.set(s.lokasi, s);
    }
  }

  // Group SKU occurrences in main racks
  interface SkuRackOccurrence {
    lokasi: string;
    qty: number;
    prefix: string;
    num: number | null;
    maxCapacity: number;
    currentSimulated: number;
    safeCapacity: number;
    nama_produk: string;
    size: string;
    category: string;
  }

  const skuOccurrences = new Map<string, SkuRackOccurrence[]>();

  for (const s of allSlots) {
    if (!isMainConsolidationSlot(s)) {
      continue;
    }
    const parsed = extractNumericSuffix(s.lokasi);
    const safeCap = getSafeTargetCapacity(s.maxCapacity, safeOccupancyPercent);

    for (const it of s.items) {
      if (it.qty <= 0) continue;
      const skuUp = it.sku.toUpperCase();
      const catInfo = catalogMap?.get(skuUp);
      const nama =
        (catInfo?.nama_produk && catInfo.nama_produk !== skuUp ? catInfo.nama_produk : '') ||
        it.nama_produk ||
        skuUp;
      const size =
        (catInfo?.size && catInfo.size !== '-' ? catInfo.size : '') || it.size || '-';

      const list = skuOccurrences.get(skuUp) || [];
      list.push({
        lokasi: s.lokasi,
        qty: it.qty,
        prefix: parsed.prefix,
        num: parsed.num,
        maxCapacity: s.maxCapacity,
        currentSimulated: s.simulatedQty,
        safeCapacity: safeCap,
        nama_produk: nama,
        size,
        category: s.category,
      });
      skuOccurrences.set(skuUp, list);
    }
  }

  const generated: SimulationMove[] = [];
  const nowIso = new Date().toISOString();
  let seq = 1;

  for (const [sku, locs] of skuOccurrences.entries()) {
    if (locs.length < 2 || generated.length >= maxMovesToGenerate) continue;

    // Check if there is any distant pair (> distanceThreshold)
    let isDistant = false;
    for (let i = 0; i < locs.length; i++) {
      for (let j = i + 1; j < locs.length; j++) {
        if (locs[i].prefix !== locs[j].prefix) {
          isDistant = true;
          break;
        }
        if (
          locs[i].num !== null &&
          locs[j].num !== null &&
          Math.abs(locs[i].num! - locs[j].num!) > distanceThreshold
        ) {
          isDistant = true;
          break;
        }
      }
      if (isDistant) break;
    }

    if (!isDistant) continue;

    // Sort locations by qty descending (highest qty is primary destination)
    const sorted = [...locs].sort((a, b) => b.qty - a.qty);
    const majority = sorted[0];

    // Try consolidating each minority rack into majority
    for (let i = 1; i < sorted.length; i++) {
      if (generated.length >= maxMovesToGenerate) break;
      const minority = sorted[i];
      const pairKey = `${minority.lokasi}__${sku}`.toUpperCase();
      if (existingPairKeys.has(pairKey)) continue;

      const remInMajority = Math.max(0, majority.safeCapacity - majority.currentSimulated);

      if (remInMajority >= minority.qty) {
        // Option 1: Move minority completely into majority!
        generated.push({
          id: `cns_${Date.now()}_${seq++}`,
          fromLokasi: minority.lokasi,
          toLokasi: majority.lokasi,
          sku,
          nama_produk: minority.nama_produk,
          size: minority.size,
          category: majority.category,
          moveType: 'KONSOLIDASI_SKU',
          qty: minority.qty,
          createdAt: nowIso,
        });
        majority.currentSimulated += minority.qty;
        existingPairKeys.add(pairKey);
      } else {
        // Option 2: Check if minority rack has room to take majority
        const remInMinority = Math.max(0, minority.safeCapacity - minority.currentSimulated);
        if (remInMinority >= majority.qty) {
          const revKey = `${majority.lokasi}__${sku}`.toUpperCase();
          if (!existingPairKeys.has(revKey)) {
            generated.push({
              id: `cns_${Date.now()}_${seq++}`,
              fromLokasi: majority.lokasi,
              toLokasi: minority.lokasi,
              sku,
              nama_produk: majority.nama_produk,
              size: majority.size,
              category: minority.category,
              moveType: 'KONSOLIDASI_SKU',
              qty: majority.qty,
              createdAt: nowIso,
            });
            minority.currentSimulated += majority.qty;
            existingPairKeys.add(revKey);
          }
        } else if (remInMajority > 0) {
          // Partial consolidation if at least partial fits
          generated.push({
            id: `cns_${Date.now()}_${seq++}`,
            fromLokasi: minority.lokasi,
            toLokasi: majority.lokasi,
            sku,
            nama_produk: minority.nama_produk,
            size: minority.size,
            category: majority.category,
            moveType: 'KONSOLIDASI_SKU',
            qty: remInMajority,
            createdAt: nowIso,
          });
          majority.currentSimulated += remInMajority;
          existingPairKeys.add(pairKey);
        }
      }
    }
  }

  return generated;
}

/**
 * Generates Consolidated Overload Relocation Recommendations for ABCD Warehouse Racks (>100% capacity).
 * Packs excess quantities into the nearest available ABCD rack of the same category,
 * STRICTLY CAPPED at safe target capacity (default 75%) so destination racks NEVER turn red or 100% full!
 */
export function generateConsolidatedOverloadMoves(
  allSlots: ComputedRackSlot[],
  catalogMap?: Map<string, EnrichedCatalogEntry>,
  existingMoves: SimulationMove[] = [],
  safeOccupancyPercent = 75,
  velocityMap?: Map<string, SkuVelocityInfo> | null,
  slowMovingWindowDays: SlowMovingWindowDays = 60
): SimulationMove[] {
  const isMainOverloadSlot = (s: ComputedRackSlot) =>
    !s.isInactive &&
    !s.isUnlimitedCapacity &&
    !isExcludedFromWarehouseRelocation(s.area, s.lokasi) &&
    !isKoliSlotArea(s.area, s.lokasi) &&
    !isTransitSlotArea(s.area, s.lokasi) &&
    s.storageRole !== 'REPAIR_KOLI' &&
    s.isMainRack !== false &&
    s.area.toUpperCase() !== 'AKSESORIS';

  const overloadedRacks = allSlots.filter(
    (s) => isMainOverloadSlot(s) && s.simulatedQty > s.maxCapacity && s.items.length > 0
  );

  if (overloadedRacks.length === 0) return [];

  // Track available target bins across WH 1/2 main racks AND active Koli WH 2 (for SALE/Slow overflow)
  const targetBins = allSlots
    .filter((s) => {
      if (s.isInactive || s.isUnlimitedCapacity) return false;
      if (s.storageRole === 'REPAIR_KOLI') return false;
      if (isExcludedFromWarehouseRelocation(s.area, s.lokasi)) return false;
      if (isTransitSlotArea(s.area, s.lokasi)) return false;
      if (s.area.toUpperCase() === 'AKSESORIS') return false;
      if (!isMainOverloadSlot(s) && !isKoliSlot(s)) return false;
      const safeCap = getSafeTargetCapacity(s.maxCapacity, safeOccupancyPercent);
      const safeRem = safeCap - s.simulatedQty;
      const pct = (s.simulatedQty / (s.maxCapacity || 80)) * 100;
      return safeRem >= 5 && pct < safeOccupancyPercent;
    })
    .map((s) => {
      const safeCap = getSafeTargetCapacity(s.maxCapacity, safeOccupancyPercent);
      return {
        lokasi: s.lokasi,
        area: s.area,
        warehouseId: s.warehouseId || 'gudang_1',
        category: s.category,
        catGroup: getRackCategoryGroupForSlot(s),
        isKoli: isKoliSlot(s),
        prefix: extractNumericSuffix(s.lokasi).prefix,
        num: extractNumericSuffix(s.lokasi).num,
        remainingSpace: Math.max(0, safeCap - s.simulatedQty),
        currentSimulated: s.simulatedQty,
        existingSkus: new Set(s.items.map((it) => it.sku.toUpperCase())),
      };
    });

  const existingPairKeys = new Set(
    existingMoves.map((m) => `${m.fromLokasi}__${m.sku}`.toUpperCase())
  );

  const generated: SimulationMove[] = [];
  const nowIso = new Date().toISOString();
  let seq = 1;

  for (const src of overloadedRacks) {
    let excessToMove = src.simulatedQty - src.maxCapacity;
    if (excessToMove <= 0) continue;

    const srcParsed = extractNumericSuffix(src.lokasi);
    const srcWh = src.warehouseId || 'gudang_1';
    const isSrcWh2 = srcWh !== 'gudang_1';

    // Prioritize moving SALE/SPECIAL & longest-idle Slow Moving SKUs off overloaded main racks first
    const sortedSrcItems = [...src.items].sort((a, b) => {
      const ca = catalogMap?.get(a.sku.toUpperCase());
      const cb = catalogMap?.get(b.sku.toUpperCase());
      const ga = inferStorageCategoryGroup(ca?.nama_produk || a.nama_produk || a.sku, ca?.kategori, {
        sku: a.sku,
        velocityMap,
        slowMovingWindowDays,
      });
      const gb = inferStorageCategoryGroup(cb?.nama_produk || b.nama_produk || b.sku, cb?.kategori, {
        sku: b.sku,
        velocityMap,
        slowMovingWindowDays,
      });
      const pRank = (g: StorageCategoryGroup) =>
        g === 'SALE_SPECIAL' ? 0 : g === 'SLOW_MOVING' ? 1 : 2;
      if (pRank(ga) !== pRank(gb)) return pRank(ga) - pRank(gb);
      return getSkuSlowMovingRank(a.sku, velocityMap) - getSkuSlowMovingRank(b.sku, velocityMap);
    });

    for (const item of sortedSrcItems) {
      if (excessToMove <= 0) break;
      const pairKey = `${src.lokasi}__${item.sku}`.toUpperCase();
      if (existingPairKeys.has(pairKey)) continue;

      const skuUp = item.sku.toUpperCase();
      const catInfo = catalogMap?.get(skuUp);
      const nama =
        (catInfo?.nama_produk && catInfo.nama_produk !== item.sku ? catInfo.nama_produk : '') ||
        item.nama_produk ||
        item.sku;
      const size =
        (catInfo?.size && catInfo.size !== '-' ? catInfo.size : '') || item.size || '-';
      const itemGroup = inferStorageCategoryGroup(nama, catInfo?.kategori, {
        sku: skuUp,
        velocityMap,
        slowMovingWindowDays,
      });

      const matchingBins = targetBins
        .filter((b) => {
          if (b.lokasi === src.lokasi || b.remainingSpace <= 0) return false;
          if (itemGroup === 'SALE_SPECIAL') {
            if (isSrcWh2) return b.isKoli; // Rule #3: SALE from WH 2 -> Koli WH 2
            return b.catGroup === 'SALE_SPECIAL' || b.catGroup === 'SLOW_MOVING' || b.isKoli; // Rule #2: D -> E -> I -> Koli
          }
          if (itemGroup === 'SLOW_MOVING') {
            return b.catGroup === 'SLOW_MOVING' || b.isKoli;
          }
          return !b.isKoli && (b.catGroup === itemGroup || b.prefix === srcParsed.prefix);
        })
        .sort((a, b) => {
          if (itemGroup === 'SALE_SPECIAL') {
            const rank = (x: typeof a) =>
              x.catGroup === 'SALE_SPECIAL' ? 0 : x.catGroup === 'SLOW_MOVING' ? (x.prefix === 'E' ? 1 : 2) : 3;
            if (!isSrcWh2 && rank(a) !== rank(b)) return rank(a) - rank(b);
          }
          if (itemGroup === 'SLOW_MOVING') {
            const rank = (x: typeof a) =>
              x.catGroup === 'SLOW_MOVING' ? (x.warehouseId === srcWh ? 0 : 1) : 2;
            if (rank(a) !== rank(b)) return rank(a) - rank(b);
          }
          const aSameWh = a.warehouseId === srcWh ? 0 : 1;
          const bSameWh = b.warehouseId === srcWh ? 0 : 1;
          if (aSameWh !== bSameWh) return aSameWh - bSameWh;

          const aHasSku = a.existingSkus.has(skuUp) ? 0 : 1;
          const bHasSku = b.existingSkus.has(skuUp) ? 0 : 1;
          if (aHasSku !== bHasSku) return aHasSku - bHasSku;

          const aEmpty = a.currentSimulated === 0 ? 0 : 1;
          const bEmpty = b.currentSimulated === 0 ? 0 : 1;
          if (aEmpty !== bEmpty) return aEmpty - bEmpty;

          if (srcParsed.num !== null && a.num !== null && b.num !== null && a.prefix === b.prefix) {
            const distA = Math.abs(a.num - srcParsed.num);
            const distB = Math.abs(b.num - srcParsed.num);
            if (distA !== distB) return distA - distB;
          }
          return b.remainingSpace - a.remainingSpace;
        });

      if (matchingBins.length === 0) continue;

      const targetBin = matchingBins[0];
      const moveQty = Math.min(item.qty, excessToMove, targetBin.remainingSpace);
      if (moveQty <= 0) continue;

      targetBin.remainingSpace -= moveQty;
      targetBin.currentSimulated += moveQty;
      targetBin.existingSkus.add(skuUp);
      excessToMove -= moveQty;
      existingPairKeys.add(pairKey);

      generated.push({
        id: `ovl_${Date.now()}_${seq++}`,
        fromLokasi: src.lokasi,
        toLokasi: targetBin.lokasi,
        sku: item.sku,
        nama_produk: nama,
        size,
        category: itemGroup === 'SLOW_MOVING' ? 'Slow Moving' : itemGroup === 'SALE_SPECIAL' ? 'Sale / Special' : src.category,
        moveType: 'RELOKASI_OVERLOAD',
        qty: moveQty,
        createdAt: nowIso,
      });
    }
  }

  return generated;
}

export interface AbcdToKoliCandidateSummary {
  candidateRacksCount: number;
  candidateSkusCount: number;
  totalExcessPcs: number;
}

/**
 * Returns a summary of items in ABCD Warehouse racks that qualify for evacuation/storage into Koli
 * based on user-defined threshold, mandatory picking buffer, and percentage:
 * 1. SKU in ABCD must meet minStockThreshold (e.g. >= 25 pcs) or be in an Overloaded rack.
 * 2. Leaves at least mandatoryPickingBuffer (e.g. >= 10 pcs) in ABCD for picker operations.
 * 3. Moves evacuatePercent (e.g. 60%) of eligible stock to Koli.
 */
export function getAbcdToKoliEvacuationSummary(
  allSlots: ComputedRackSlot[],
  existingMoves: SimulationMove[] = [],
  rule: AbcdToKoliRuleConfig = DEFAULT_ABCD_TO_KOLI_RULE
): AbcdToKoliCandidateSummary {
  const existingPairs = new Set(
    existingMoves.map((m) => `${m.fromLokasi}__${m.sku}`.toUpperCase())
  );

  const candidateRacks = new Set<string>();
  const candidateSkus = new Set<string>();
  let totalExcessPcs = 0;

  for (const s of allSlots) {
    if (
      isExcludedFromWarehouseRelocation(s.area, s.lokasi) ||
      s.area.toUpperCase() !== 'WAREHOUSE' ||
      !/^[ABCDE]\d+$/i.test(s.lokasi)
    ) {
      continue;
    }

    const isOverload = s.simulatedQty > s.maxCapacity;

    for (const it of s.items) {
      if (it.qty <= 0) continue;
      const pairKey = `${s.lokasi}__${it.sku}`.toUpperCase();
      if (existingPairs.has(pairKey)) continue;

      // Syarat 1: Hanya evaluasi jika stok >= minStockThreshold atau rak sedang overload
      if (it.qty < rule.minStockThreshold && !isOverload) continue;

      // Syarat 2: Wajib menyisakan buffer picking di rak ABCD
      const targetKeep = Math.max(
        rule.mandatoryPickingBuffer,
        Math.round(it.qty * (1 - rule.evacuatePercent / 100))
      );
      const eligibleToEvacuate = Math.max(0, it.qty - targetKeep);

      if (eligibleToEvacuate > 0) {
        candidateRacks.add(s.lokasi);
        candidateSkus.add(it.sku.toUpperCase());
        totalExcessPcs += eligibleToEvacuate;
      }
    }
  }

  return {
    candidateRacksCount: candidateRacks.size,
    candidateSkusCount: candidateSkus.size,
    totalExcessPcs,
  };
}

/**
 * Generates Consolidated Evacuation / Bulk Storage Recommendations from Rak ABCD -> Rak Koli (R, V, Z).
 *
 * WMS REVERSE REPLENISHMENT & PICKER PROTECTION RULES:
 * 1. MANDATORY PICKING BUFFER: Never strip a picking rack empty! Leaves at least `rule.mandatoryPickingBuffer`
 *    (e.g., 10 pcs) in ABCD so pickers can always fulfill daily customer orders directly from ABCD.
 * 2. MINIMUM THRESHOLD: Only items with quantity >= `rule.minStockThreshold` (e.g., >= 25 pcs) or on overloaded
 *    racks are eligible.
 * 3. PERCENTAGE SPLIT: Moves `rule.evacuatePercent` (e.g., 60%) of eligible stock into Koli reserve.
 * 4. TARGET CONSOLIDATION (Priority 1): If a Koli rack already holds this exact SKU, directs the excess
 *    there so all units of that SKU are unified in the same Koli box.
 * 5. CONSOLIDATED BIN-PACKING (Priority 2): If no Koli holds that SKU, packs items into the Koli rack
 *    with the highest remaining space to avoid scattering across many Koli bins.
 */
export function generateConsolidatedAbcdToKoliMoves(
  allSlots: ComputedRackSlot[],
  catalogMap?: Map<string, EnrichedCatalogEntry>,
  existingMoves: SimulationMove[] = [],
  rule: AbcdToKoliRuleConfig = DEFAULT_ABCD_TO_KOLI_RULE,
  maxMovesToGenerate = 30
): SimulationMove[] {
  // 1. Gather all available Koli slots
  const koliSlots = allSlots
    .filter(
      (s) =>
        !isExcludedFromWarehouseRelocation(s.area, s.lokasi) &&
        (s.area.toUpperCase() === 'KOLIAN' || s.area.toUpperCase() === 'KOLI') &&
        /^[RVZ]\d+$/i.test(s.lokasi)
    )
    .map((s) => ({
      lokasi: s.lokasi,
      maxCapacity: s.maxCapacity,
      currentSimulated: s.simulatedQty,
      remainingSpace: Math.max(0, s.maxCapacity - s.simulatedQty),
      existingSkus: new Set(s.items.map((it) => it.sku.toUpperCase())),
    }));

  if (koliSlots.length === 0) return [];

  // 2. Identify candidate source items in ABCD
  interface AbcdCandidate {
    srcLokasi: string;
    sku: string;
    nama_produk: string;
    size: string;
    category: string;
    moveQty: number;
    initialQty: number;
    remainingInAbcd: number;
    priorityScore: number;
  }

  const existingPairs = new Set(
    existingMoves.map((m) => `${m.fromLokasi}__${m.sku}`.toUpperCase())
  );
  const candidates: AbcdCandidate[] = [];

  for (const s of allSlots) {
    if (
      isExcludedFromWarehouseRelocation(s.area, s.lokasi) ||
      s.area.toUpperCase() !== 'WAREHOUSE' ||
      !/^[ABCDE]\d+$/i.test(s.lokasi)
    ) {
      continue;
    }

    const isOverload = s.simulatedQty > s.maxCapacity;

    for (const it of s.items) {
      if (it.qty <= 0) continue;
      const pairKey = `${s.lokasi}__${it.sku}`.toUpperCase();
      if (existingPairs.has(pairKey)) continue;

      // Filter: Syarat minimal stok untuk layak dievakuasi ke Koli
      if (it.qty < rule.minStockThreshold && !isOverload) continue;

      // Hitung buffer wajib tinggal di rak ABCD untuk picker
      const targetKeep = Math.max(
        rule.mandatoryPickingBuffer,
        Math.round(it.qty * (1 - rule.evacuatePercent / 100))
      );
      const moveQty = Math.max(0, it.qty - targetKeep);

      if (moveQty > 0) {
        const catInfo = catalogMap?.get(it.sku.toUpperCase());
        const nama =
          (catInfo?.nama_produk && catInfo.nama_produk !== it.sku ? catInfo.nama_produk : '') ||
          it.nama_produk ||
          it.sku;
        const size =
          (catInfo?.size && catInfo.size !== '-' ? catInfo.size : '') || it.size || '-';

        const priorityScore = isOverload
          ? 100 + (s.simulatedQty - s.maxCapacity)
          : 50 + moveQty;

        candidates.push({
          srcLokasi: s.lokasi,
          sku: it.sku.toUpperCase(),
          nama_produk: nama,
          size,
          category: s.category || catInfo?.kategori || 'Umum',
          moveQty,
          initialQty: it.qty,
          remainingInAbcd: it.qty - moveQty,
          priorityScore,
        });
      }
    }
  }

  if (candidates.length === 0) return [];

  // Sort candidates by priorityScore descending
  candidates.sort((a, b) => b.priorityScore - a.priorityScore);

  // 3. Bin-pack candidates into target Koli racks
  const generated: SimulationMove[] = [];
  const nowIso = new Date().toISOString();
  let seq = 1;

  for (const item of candidates) {
    if (generated.length >= maxMovesToGenerate) break;

    // Check Priority 1: Koli rack that already contains this SKU and has room
    let targetKoli = koliSlots.find(
      (k) => k.existingSkus.has(item.sku) && k.remainingSpace >= Math.min(item.moveQty, 5)
    );

    // If none, Priority 2: Koli rack with most remaining space
    if (!targetKoli) {
      const availableKolis = koliSlots
        .filter((k) => k.remainingSpace > 0)
        .sort(
          (a, b) =>
            b.remainingSpace - a.remainingSpace ||
            a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true })
        );
      targetKoli = availableKolis[0];
    }

    if (!targetKoli || targetKoli.remainingSpace <= 0) continue;

    const actualQty = Math.min(item.moveQty, targetKoli.remainingSpace);
    if (actualQty <= 0) continue;

    targetKoli.remainingSpace -= actualQty;
    targetKoli.currentSimulated += actualQty;
    targetKoli.existingSkus.add(item.sku);

    generated.push({
      id: `evac_${Date.now()}_${seq++}`,
      fromLokasi: item.srcLokasi,
      toLokasi: targetKoli.lokasi,
      sku: item.sku,
      nama_produk: item.nama_produk,
      size: item.size,
      category: item.category,
      moveType: 'EVAKUASI_KOLI',
      qty: actualQty,
      createdAt: nowIso,
    });
  }

  return generated;
}

// ============================================================================
// INTER-WAREHOUSE BI-DIRECTIONAL REPLENISH & TARIK ENGINE (WH 1 <-> WH 2)
// 100% in-memory calculation (0 byte Supabase egress)
// ============================================================================

export type InterWarehouseDirection =
  | 'REPLENISH_TO_MAIN'
  | 'REPLENISH_KOLI_TO_WH2'
  | 'PULL_FROM_MAIN'
  | 'PULL_WH2_TO_KOLI';
export type InterWarehouseReplenishSourceMode = 'ALL_SUPPORT' | 'KOLI_ONLY' | 'MAIN_RACKS_ONLY';
export type InterWarehousePullTargetMode = 'AUTO_BALANCED' | 'PREFER_KOLI' | 'PREFER_RACKS';
export type InterWarehousePullSupportFilter = 'PRIORITIZE_LOW' | 'ONLY_LOW' | 'ALL_ABUNDANT';

export interface InterWarehouseTransferItem {
  id: string;
  key: string; // `${fromLokasi}::${toLokasi}::${sku}`
  direction: InterWarehouseDirection;
  fromWarehouseId: string;
  toWarehouseId: string;
  fromLokasi: string;
  fromArea: string;
  toLokasi: string;
  toArea: string;
  toCategory: string;
  sku: string;
  nama_produk: string;
  size: string;
  baseModel: string;
  categoryLabel: string;
  sourceWhTotalQty: number;
  targetWhTotalQty: number;
  sourceLocAvailableQty: number;
  sourceLocMaxCap: number;
  recommendedQty: number;
  urgency: 'KRITIS_KOSONG' | 'TIPIS' | 'OVERLOAD_SUMBER' | 'BERLEBIH';
  reasonLabel: string;
  isOverheadOfTarget?: boolean;
  matchedExistingTargetRack?: boolean;
}

export interface InterWarehouseTransferOptions {
  direction: InterWarehouseDirection;
  mainBuildingId: string;
  supportBuildingId: string;
  allSlots: ComputedRackSlot[];
  catalogMap?: Map<string, EnrichedCatalogEntry>;
  existingMoves?: SimulationMove[];
  reservedSourceQtyMap?: Map<string, number>;
  reservedDestQtyMap?: Map<string, number>;
  overheadKoliByTargetRack?: Map<string, string[]>;
  // Shared
  safeOccupancyPercent?: number;
  /** 0 = tanpa batas (tampilkan semua); default 80–120 */
  maxItems?: number;
  /** Jika true (default), jangan memotong 1 model di tengah serian size (mis. S/M masuk tapi L/XL terpotong) */
  keepCompleteSizeRuns?: boolean;
  // Replenish (Support WH 2 -> Main WH 1)
  mainLowThreshold?: number;
  onlyZeroInMain?: boolean;
  supportAbundantThreshold?: number;
  replenishMaxPerSku?: number; // 0 = ambil semua yang memenuhi
  replenishSourceMode?: InterWarehouseReplenishSourceMode;
  includeTransitInSupport?: boolean;
  keepSupportRackBuffer?: number;
  // Pull / Tarik (Main WH 1 -> Support WH 2)
  mainExcessThreshold?: number;
  mainKeepBuffer?: number;
  supportLowThreshold?: number;
  pullSupportFilter?: InterWarehousePullSupportFilter;
  includeOverloadRacks?: boolean;
  pullEvacuatePercent?: number;
  pullTargetMode?: InterWarehousePullTargetMode;
  velocityMap?: Map<string, SkuVelocityInfo> | null;
  slowMovingWindowDays?: SlowMovingWindowDays;
}

export interface InterWarehouseTransferPlan {
  direction: InterWarehouseDirection;
  mainBuildingId: string;
  supportBuildingId: string;
  items: InterWarehouseTransferItem[];
  totalRecommendedPcs: number;
  totalRecommendedSkus: number;
  totalSourceRacks: number;
  totalTargetRacks: number;
  criticalEmptyCount: number;
  thinCount: number;
  overloadSourceCount: number;
  excessCount: number;
  candidateSkusEvaluated: number;
  availableTargetRacks: Array<{
    lokasi: string;
    area: string;
    category: string;
    freeSpace: number;
    maxCapacity: number;
    currentQty: number;
  }>;
}

export function detectPrimaryAndSupportBuildings(
  buildings: WarehouseBuilding[] = DEFAULT_WAREHOUSE_BUILDINGS
): { mainBuildingId: string; supportBuildingId: string } {
  const list = buildings.length > 0 ? buildings : DEFAULT_WAREHOUSE_BUILDINGS;
  const nonOffice = list.filter((b) => {
    const label = `${b.id} ${b.name} ${b.shortName}`.toLowerCase();
    return !label.includes('head office') && !label.includes('blok f') && b.id !== 'gudang_2_blok_f';
  });
  const pool = nonOffice.length >= 2 ? nonOffice : list;

  const findMatch = (patterns: RegExp[]): WarehouseBuilding | undefined =>
    pool.find((b) => patterns.some((p) => p.test(`${b.shortName} ${b.name} ${b.id}`)));

  const main =
    findMatch([/\bwarehouse\s*1\b/i, /\bwh\s*1\b/i, /^gudang_1$/i]) || pool[0] || list[0];
  const support =
    findMatch([/\bwarehouse\s*2\b/i, /\bwh\s*2\b/i, /\bwh_new\b/i]) ||
    pool.find((b) => b.id !== main?.id) ||
    list.find((b) => b.id !== main?.id) ||
    main;

  return {
    mainBuildingId: main?.id || 'gudang_1',
    supportBuildingId: support?.id || 'gudang_3_wh_new',
  };
}

function isKoliSlot(slot: ComputedRackSlot): boolean {
  if (slot.storageRole === 'REPAIR_KOLI') return false;
  if (slot.storageRole === 'ACTIVE_KOLI' || slot.storageRole === 'OVERHEAD_KOLI') return true;
  return isKoliSlotArea(slot.area, slot.lokasi);
}

function isKoliSlotArea(area: string, lokasi: string): boolean {
  const a = (area || '').trim().toUpperCase();
  const l = (lokasi || '').trim().toUpperCase();
  if (l === 'TRANSIT' || a === 'PERBAIKAN' || a === 'SORTIR') return false;
  return (
    a === 'KOLIAN' ||
    a === 'KOLI' ||
    /^[RVZX]-?\d+$/i.test(l) ||
    l === 'X' ||
    isSemanticKoliCode(l)
  );
}

function isTransitSlotArea(area: string, lokasi: string): boolean {
  const l = (lokasi || '').trim().toUpperCase();
  return l === 'TRANSIT';
}

function isOperationalStorageSlot(slot: ComputedRackSlot): boolean {
  if (!slot || slot.isUnlimitedCapacity) return false;
  if (slot.storageRole === 'REPAIR_KOLI') return false;
  if (isExcludedFromWarehouseRelocation(slot.area, slot.lokasi)) return false;
  return true;
}

function getCategoryAffinityScore(
  targetSlot: ComputedRackSlot,
  inferred: ReturnType<typeof inferTargetZoneForPutaway>,
  namaProduk: string,
  rawKategori?: string
): number {
  const tCat = String(targetSlot.category || '').trim().toUpperCase();
  const tArea = String(targetSlot.area || '').trim().toUpperCase();
  const tLoc = String(targetSlot.lokasi || '').trim().toUpperCase();

  if (isKoliSlotArea(tArea, tLoc)) {
    if (inferred.categoryGroup === 'SALE_SPECIAL') return 9;
    if (inferred.categoryGroup === 'SLOW_MOVING') return 4;
    return 2;
  }

  const slotGroup = getRackCategoryGroupForSlot(targetSlot);
  if (slotGroup === 'UMUM') {
    return 1;
  }

  if (slotGroup === 'AKSESORIS') {
    if (inferred.area !== 'Aksesoris') return -2;
    if (/\bBELT\b/.test(tCat) || /^BELT/i.test(tLoc)) {
      return !inferred.preferredAksPrefix || inferred.preferredAksPrefix === 'BELT' ? 10 : 5;
    }
    if (/\bCARD\b/.test(tCat) || /^CARD/i.test(tLoc)) {
      return !inferred.preferredAksPrefix || inferred.preferredAksPrefix === 'CARD' ? 10 : 5;
    }
    if (/\bGIFT\b/.test(tCat) || /^GIFT/i.test(tLoc)) {
      return !inferred.preferredAksPrefix || inferred.preferredAksPrefix === 'GIFT' ? 10 : 5;
    }
    if (/\bBOX\b/.test(tCat) || /^BOX/i.test(tLoc)) {
      return !inferred.preferredAksPrefix || inferred.preferredAksPrefix === 'BOX' ? 10 : 5;
    }
    return 8;
  }

  if (inferred.categoryGroup === 'SALE_SPECIAL') {
    if (slotGroup === 'SALE_SPECIAL') return 14;
    if (slotGroup === 'SLOW_MOVING') return 7; // Fallback D -> E / I
    return -6;
  }
  if (inferred.categoryGroup === 'SLOW_MOVING') {
    if (slotGroup === 'SLOW_MOVING') return 14;
    return -4;
  }
  if (slotGroup === inferred.categoryGroup) return 12;
  if (slotGroup === 'DRESS_SET_JUMPSUIT' || slotGroup === 'BOTTOM' || slotGroup === 'TOP' || slotGroup === 'SALE_SPECIAL' || slotGroup === 'SLOW_MOVING') {
    return -2;
  }

  const tokens = tCat
    .split(/[^A-Z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  const hay = `${rawKategori || ''} ${namaProduk || ''}`.toUpperCase();
  if (tokens.length > 0 && tokens.some((tok) => hay.includes(tok))) return 9;
  return 0;
}

/**
 * Generates bi-directional inter-warehouse replenishment (WH 2 -> WH 1)
 * and excess pull-back (WH 1 -> WH 2) recommendations in memory (0 byte egress).
 */
export function generateInterWarehouseTransferPlan(
  options: InterWarehouseTransferOptions
): InterWarehouseTransferPlan {
  const {
    direction,
    mainBuildingId,
    supportBuildingId,
    allSlots,
    catalogMap,
    existingMoves = [],
    reservedSourceQtyMap,
    reservedDestQtyMap,
    overheadKoliByTargetRack,
    safeOccupancyPercent = 85,
    maxItems = 60,
    keepCompleteSizeRuns = true,
    mainLowThreshold = 3,
    onlyZeroInMain = false,
    supportAbundantThreshold = 6,
    replenishMaxPerSku = 12,
    replenishSourceMode = 'ALL_SUPPORT',
    includeTransitInSupport = false,
    keepSupportRackBuffer = 2,
    mainExcessThreshold = 15,
    mainKeepBuffer = 6,
    supportLowThreshold = 3,
    pullSupportFilter = 'PRIORITIZE_LOW',
    includeOverloadRacks = true,
    pullEvacuatePercent = 60,
    pullTargetMode = 'AUTO_BALANCED',
    velocityMap,
    slowMovingWindowDays = 60,
  } = options;

  const emptyPlan: InterWarehouseTransferPlan = {
    direction,
    mainBuildingId,
    supportBuildingId,
    items: [],
    totalRecommendedPcs: 0,
    totalRecommendedSkus: 0,
    totalSourceRacks: 0,
    totalTargetRacks: 0,
    criticalEmptyCount: 0,
    thinCount: 0,
    overloadSourceCount: 0,
    excessCount: 0,
    candidateSkusEvaluated: 0,
    availableTargetRacks: [],
  };

  const isSameWhKoliFlow =
    direction === 'REPLENISH_KOLI_TO_WH2' || direction === 'PULL_WH2_TO_KOLI';
  if (!isSameWhKoliFlow && (!mainBuildingId || !supportBuildingId || mainBuildingId === supportBuildingId)) {
    return emptyPlan;
  }

  const queuedOutByLocSku = new Map<string, number>();
  const queuedInByLoc = new Map<string, number>();
  const queuedInByLocSku = new Map<string, number>();
  for (const m of existingMoves) {
    const qty = Math.max(0, Number(m.qty) || 0);
    const skuUp = String(m.sku || '').trim().toUpperCase();
    const fromLoc = String(m.fromLokasi || '').trim().toUpperCase();
    const toLoc = String(m.toLokasi || '').trim().toUpperCase();
    if (!skuUp || qty <= 0) continue;
    if (fromLoc) {
      const k = `${fromLoc}__${skuUp}`;
      queuedOutByLocSku.set(k, (queuedOutByLocSku.get(k) || 0) + qty);
    }
    if (toLoc) {
      queuedInByLoc.set(toLoc, (queuedInByLoc.get(toLoc) || 0) + qty);
      const tk = `${toLoc}__${skuUp}`;
      queuedInByLocSku.set(tk, (queuedInByLocSku.get(tk) || 0) + qty);
    }
  }

  const getSkuMeta = (skuUp: string, fallbackName?: string, fallbackSize?: string) => {
    const cat = catalogMap?.get(skuUp);
    const nama_produk =
      (cat?.nama_produk && cat.nama_produk !== skuUp ? cat.nama_produk : '') ||
      fallbackName ||
      skuUp;
    const size =
      cat?.size && cat.size !== '-' ? cat.size : fallbackSize && fallbackSize !== '-' ? fallbackSize : '-';
    const kategori = cat?.kategori || '';
    const inferred = inferTargetZoneForPutaway(nama_produk, kategori, {
      sku: skuUp,
      velocityMap,
      slowMovingWindowDays,
    });
    const baseModel = normalizeBaseProductNameForGrouping(nama_produk);
    return {
      nama_produk,
      size,
      kategori,
      inferred,
      categoryLabel: inferred.categoryLabel,
      baseModel,
    };
  };

  interface BinState {
    slot: ComputedRackSlot;
    isKoli: boolean;
    isTransit: boolean;
    safeCap: number;
    remainingSpace: number;
    existingSkus: Set<string>;
    existingBaseModels: Set<string>;
  }

  const mainSlots: ComputedRackSlot[] = [];
  const supportSlots: ComputedRackSlot[] = [];
  const allActiveKoliSlots: ComputedRackSlot[] = [];
  for (const s of allSlots) {
    if (!isOperationalStorageSlot(s)) continue;
    const wh = s.warehouseId || 'gudang_1';
    if (isKoliSlot(s) && !s.isInactive) {
      allActiveKoliSlots.push(s);
    }
    if (wh === mainBuildingId) mainSlots.push(s);
    else if (wh === supportBuildingId) supportSlots.push(s);
  }

  // Strictly enforce active main racks vs active Koli based on user's tags (never target inactive racks)
  const isMainTargetSlot = (s: ComputedRackSlot) =>
    !s.isInactive && !isKoliSlot(s) && !isTransitSlotArea(s.area, s.lokasi) && s.isMainRack !== false;

  const isReplenishMode =
    direction === 'REPLENISH_TO_MAIN' || direction === 'REPLENISH_KOLI_TO_WH2';
  const effectiveDestLabel = direction === 'REPLENISH_KOLI_TO_WH2' ? 'WH 2' : 'WH 1';
  const effectiveSrcLabel = direction === 'REPLENISH_KOLI_TO_WH2' ? 'Koli' : 'WH 2';
  const destPoolSlots =
    direction === 'REPLENISH_KOLI_TO_WH2' ? supportSlots : mainSlots;
  const sourcePoolSlots =
    direction === 'REPLENISH_KOLI_TO_WH2' ? allActiveKoliSlots : supportSlots;

  const buildTotalBySku = (slots: ComputedRackSlot[], filterFn?: (s: ComputedRackSlot) => boolean) => {
    const total = new Map<string, number>();
    const byLoc = new Map<string, Array<{ slot: ComputedRackSlot; qty: number; available: number }>>();
    for (const s of slots) {
      if (filterFn && !filterFn(s)) continue;
      const locUp = s.lokasi.toUpperCase();
      for (const it of s.items || []) {
        const rawQty = Math.max(0, Number(it.qty) || 0);
        if (rawQty <= 0) continue;
        const skuUp = it.sku.toUpperCase();
        const key = `${locUp}__${skuUp}`;
        const reserved = Math.max(0, reservedSourceQtyMap?.get(key) || 0);
        const queuedOut = Math.max(0, queuedOutByLocSku.get(key) || 0);
        const avail = Math.max(0, rawQty - reserved - queuedOut);
        total.set(skuUp, (total.get(skuUp) || 0) + rawQty);
        let list = byLoc.get(skuUp);
        if (!list) {
          list = [];
          byLoc.set(skuUp, list);
        }
        list.push({ slot: s, qty: rawQty, available: avail });
      }
    }
    return { total, byLoc };
  };

  const buildTargetBins = (
    slots: ComputedRackSlot[],
    includeSlotFn: (s: ComputedRackSlot) => boolean
  ): BinState[] => {
    const bins: BinState[] = [];
    for (const s of slots) {
      if (!includeSlotFn(s) || s.maxCapacity <= 0) continue;
      const locUp = s.lokasi.toUpperCase();
      const safeCap = getSafeTargetCapacity(s.maxCapacity, safeOccupancyPercent);
      const resDest = Math.max(0, reservedDestQtyMap?.get(locUp) || 0);
      const qIn = Math.max(0, queuedInByLoc.get(locUp) || 0);
      const remainingSpace = Math.max(0, safeCap - (s.currentQty + resDest + qIn));
      const existingSkus = new Set<string>();
      const existingBaseModels = new Set<string>();
      for (const it of s.items || []) {
        if ((Number(it.qty) || 0) <= 0) continue;
        const skuUp = it.sku.toUpperCase();
        existingSkus.add(skuUp);
        const meta = getSkuMeta(skuUp, it.nama_produk, it.size);
        if (meta.baseModel) existingBaseModels.add(meta.baseModel);
      }
      bins.push({
        slot: s,
        isKoli: isKoliSlot(s),
        isTransit: isTransitSlotArea(s.area, s.lokasi),
        safeCap,
        remainingSpace,
        existingSkus,
        existingBaseModels,
      });
    }
    return bins;
  };

  const mainStockAll = buildTotalBySku(mainSlots, (s) => !s.isInactive);
  const supportStockAll = buildTotalBySku(
    supportSlots,
    (s) => !s.isInactive && (!isTransitSlotArea(s.area, s.lokasi) || includeTransitInSupport)
  );
  const destMainStock = buildTotalBySku(destPoolSlots, isMainTargetSlot);

  // BRANCH A: REPLENISH RAK UTAMA (WH 2 -> WH 1  OR  KOLI -> WH 2)
  if (isReplenishMode) {
    const sourceFilter = (s: ComputedRackSlot) => {
      if (s.isInactive) return false;
      const isKoli = isKoliSlot(s);
      const isTransit = isTransitSlotArea(s.area, s.lokasi);
      if (isTransit) return includeTransitInSupport;
      if (direction === 'REPLENISH_KOLI_TO_WH2') return isKoli;
      if (replenishSourceMode === 'KOLI_ONLY') return isKoli;
      if (replenishSourceMode === 'MAIN_RACKS_ONLY') return !isKoli && !isTransit;
      return true;
    };
    const filteredSupportStock = buildTotalBySku(sourcePoolSlots, sourceFilter);

    const targetBins = buildTargetBins(destPoolSlots, isMainTargetSlot);
    const availableTargetRacks = targetBins
      .filter((b) => b.remainingSpace > 0)
      .map((b) => ({
        lokasi: b.slot.lokasi,
        area: b.slot.area,
        category: b.slot.category,
        freeSpace: b.remainingSpace,
        maxCapacity: b.slot.maxCapacity,
        currentQty: b.slot.currentQty,
      }))
      .sort((a, b) => a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true }));

    const effectiveMainThreshold = onlyZeroInMain ? 0 : Math.max(0, mainLowThreshold);
    const minSupportAbundant = Math.max(1, supportAbundantThreshold);

    interface ReplenishCandidate {
      sku: string;
      mainQty: number;
      supportTotalQty: number;
      supportAvailTotal: number;
      neededQty: number;
      sources: Array<{ slot: ComputedRackSlot; takeable: number; isKoli: boolean; isTransit: boolean }>;
      meta: ReturnType<typeof getSkuMeta>;
      priorityScore: number;
    }

    const candidates: ReplenishCandidate[] = [];
    let evaluated = 0;

    filteredSupportStock.byLoc.forEach((srcEntries, skuUp) => {
      const supportTotalQty = filteredSupportStock.total.get(skuUp) || 0;
      const mainQty =
        direction === 'REPLENISH_KOLI_TO_WH2'
          ? destMainStock.total.get(skuUp) || 0
          : mainStockAll.total.get(skuUp) || 0;
      let alreadyQueuedToMain = 0;
      for (const b of targetBins) {
        alreadyQueuedToMain += queuedInByLocSku.get(`${b.slot.lokasi.toUpperCase()}__${skuUp}`) || 0;
      }
      const effectiveMainQty = mainQty + alreadyQueuedToMain;

      if (effectiveMainQty > effectiveMainThreshold) return;
      if (supportTotalQty < minSupportAbundant) return;
      evaluated++;

      const sortedSources = srcEntries
        .map((e) => {
          const isKoli = isKoliSlot(e.slot);
          const isTransit = isTransitSlotArea(e.slot.area, e.slot.lokasi);
          const keepBuf = !isKoli && !isTransit ? Math.max(0, keepSupportRackBuffer) : 0;
          const takeable = Math.max(0, e.available - keepBuf);
          return { slot: e.slot, takeable, isKoli, isTransit };
        })
        .filter((e) => e.takeable > 0)
        .sort((a, b) => {
          const rankA = a.isKoli ? 0 : a.isTransit ? 2 : 1;
          const rankB = b.isKoli ? 0 : b.isTransit ? 2 : 1;
          if (rankA !== rankB) return rankA - rankB;
          if (b.takeable !== a.takeable) return b.takeable - a.takeable;
          return a.slot.lokasi.localeCompare(b.slot.lokasi, undefined, { numeric: true });
        });

      const supportAvailTotal = sortedSources.reduce((sum, x) => sum + x.takeable, 0);
      if (supportAvailTotal <= 0) return;

      const capNeed =
        replenishMaxPerSku > 0
          ? Math.max(0, replenishMaxPerSku - effectiveMainQty)
          : supportAvailTotal;
      const neededQty = Math.min(supportAvailTotal, capNeed > 0 ? capNeed : supportAvailTotal);
      if (neededQty <= 0) return;

      const firstItem = srcEntries[0].slot.items.find((i) => i.sku.toUpperCase() === skuUp);
      const meta = getSkuMeta(skuUp, firstItem?.nama_produk, firstItem?.size);
      // Rule #3: In WH 2, SALE/SPECIAL CONDITIONS stays in active Koli WH 2 (never placed onto F/G/H/I!)
      if (direction === 'REPLENISH_KOLI_TO_WH2' && meta.inferred.categoryGroup === 'SALE_SPECIAL') {
        return;
      }
      // If replenishing SLOW_MOVING to WH 2 when no active Slow Moving rack (I) exists, keep it in Koli!
      if (
        direction === 'REPLENISH_KOLI_TO_WH2' &&
        meta.inferred.categoryGroup === 'SLOW_MOVING' &&
        !targetBins.some((b) => getRackCategoryGroupForSlot(b.slot) === 'SLOW_MOVING')
      ) {
        return;
      }
      const emptyBonus = effectiveMainQty === 0 ? 10000 : (effectiveMainThreshold - effectiveMainQty + 1) * 500;
      const slowBonus = meta.inferred.categoryGroup === 'SLOW_MOVING' ? -getSkuSlowMovingRank(skuUp, velocityMap) * 50 : 0;
      candidates.push({
        sku: skuUp,
        mainQty: effectiveMainQty,
        supportTotalQty,
        supportAvailTotal,
        neededQty,
        sources: sortedSources,
        meta,
        priorityScore: emptyBonus + supportTotalQty * 10 + slowBonus,
      });
    });

    const effectiveMaxItems = maxItems <= 0 ? Number.MAX_SAFE_INTEGER : maxItems;

    // Group by baseModel when keepCompleteSizeRuns is enabled so S/M/L/XL always stay together!
    const orderedCandidates: ReplenishCandidate[] = [];
    const modelEndIndices = new Set<number>();

    if (keepCompleteSizeRuns) {
      const byModel = new Map<string, ReplenishCandidate[]>();
      for (const c of candidates) {
        const key = (c.meta.baseModel || c.sku).trim().toLowerCase();
        const arr = byModel.get(key) || [];
        arr.push(c);
        byModel.set(key, arr);
      }

      const modelGroups = Array.from(byModel.entries()).map(([modelKey, list]) => {
        list.sort(
          (a, b) =>
            getReplenishSizeRank(a.meta.size) - getReplenishSizeRank(b.meta.size) ||
            a.sku.localeCompare(b.sku)
        );
        let bestScore = -Infinity;
        let totalSupportQty = 0;
        let hasEmpty = false;
        for (const c of list) {
          if (c.priorityScore > bestScore) bestScore = c.priorityScore;
          totalSupportQty += c.supportTotalQty;
          if (c.mainQty === 0) hasEmpty = true;
        }
        return { modelKey, list, bestScore, totalSupportQty, hasEmpty };
      });

      modelGroups.sort(
        (a, b) =>
          (a.hasEmpty !== b.hasEmpty ? (a.hasEmpty ? -1 : 1) : 0) ||
          b.bestScore - a.bestScore ||
          b.totalSupportQty - a.totalSupportQty ||
          a.modelKey.localeCompare(b.modelKey)
      );

      for (const grp of modelGroups) {
        for (const c of grp.list) {
          orderedCandidates.push(c);
        }
        modelEndIndices.add(orderedCandidates.length - 1);
      }
    } else {
      candidates.sort(
        (a, b) =>
          b.priorityScore - a.priorityScore ||
          a.meta.baseModel.localeCompare(b.meta.baseModel) ||
          getReplenishSizeRank(a.meta.size) - getReplenishSizeRank(b.meta.size)
      );
      orderedCandidates.push(...candidates);
    }

    const items: InterWarehouseTransferItem[] = [];
    const nowTs = Date.now();
    let seq = 1;

    const pickBestMainTargetBin = (
      cand: ReplenishCandidate,
      preferredFromLoc: string
    ): { bin: BinState | null; matchedExisting: boolean; isOverhead: boolean } => {
      const candidatesBins = targetBins.filter((b) => b.remainingSpace > 0);
      if (candidatesBins.length === 0) return { bin: null, matchedExisting: false, isOverhead: false };

      let best: BinState | null = null;
      let bestScore = -99999;
      let bestMatched = false;
      let bestOverhead = false;

      for (const b of candidatesBins) {
        const aff = getCategoryAffinityScore(b.slot, cand.meta.inferred, cand.meta.nama_produk, cand.meta.kategori);
        const hasSku = b.existingSkus.has(cand.sku);
        const hasModel = Boolean(cand.meta.baseModel && b.existingBaseModels.has(cand.meta.baseModel));
        const overheadSet = overheadKoliByTargetRack?.get(b.slot.lokasi.toUpperCase()) || [];
        const isOverhead = overheadSet.includes(preferredFromLoc.toUpperCase());

        let score = aff * 20;
        if (hasSku) score += 500;
        if (hasModel) score += 160;
        if (isOverhead) score += 120;
        if (b.slot.currentQty === 0) score += 25;
        score += Math.min(b.remainingSpace, 30);

        if (score > bestScore) {
          bestScore = score;
          best = b;
          bestMatched = hasSku;
          bestOverhead = isOverhead;
        }
      }
      return { bin: best, matchedExisting: bestMatched, isOverhead: bestOverhead };
    };

    for (let cIdx = 0; cIdx < orderedCandidates.length; cIdx++) {
      const cand = orderedCandidates[cIdx];
      if (!keepCompleteSizeRuns && items.length >= effectiveMaxItems) break;
      let remNeed = cand.neededQty;

      for (const src of cand.sources) {
        if (remNeed <= 0) break;
        if (!keepCompleteSizeRuns && items.length >= effectiveMaxItems) break;
        const { bin, matchedExisting, isOverhead } = pickBestMainTargetBin(cand, src.slot.lokasi);
        if (!bin) break;

        const take = Math.min(remNeed, src.takeable, bin.remainingSpace);
        if (take <= 0) continue;

        bin.remainingSpace -= take;
        bin.existingSkus.add(cand.sku);
        if (cand.meta.baseModel) bin.existingBaseModels.add(cand.meta.baseModel);
        remNeed -= take;

        const isEmpty = cand.mainQty === 0;
        const reasonParts: string[] = [];
        if (isOverhead) reasonParts.push('Koli di atas rak');
        if (matchedExisting) reasonParts.push('Satukan rak yang sama');
        reasonParts.push(
          isEmpty
            ? `${effectiveDestLabel} kosong · ${effectiveSrcLabel} ada ${cand.supportTotalQty} pcs`
            : `${effectiveDestLabel} sisa ${cand.mainQty} · ${effectiveSrcLabel} ada ${cand.supportTotalQty} pcs`
        );

        items.push({
          id: `${direction === 'REPLENISH_KOLI_TO_WH2' ? 'rp2' : 'rpl'}_${nowTs}_${seq++}`,
          key: `${src.slot.lokasi.toUpperCase()}::${bin.slot.lokasi.toUpperCase()}::${cand.sku}`,
          direction,
          fromWarehouseId: src.slot.warehouseId || supportBuildingId,
          toWarehouseId: bin.slot.warehouseId || (direction === 'REPLENISH_KOLI_TO_WH2' ? supportBuildingId : mainBuildingId),
          fromLokasi: src.slot.lokasi,
          fromArea: src.slot.area,
          toLokasi: bin.slot.lokasi,
          toArea: bin.slot.area,
          toCategory: bin.slot.category,
          sku: cand.sku,
          nama_produk: cand.meta.nama_produk,
          size: cand.meta.size,
          baseModel: cand.meta.baseModel,
          categoryLabel: cand.meta.categoryLabel,
          sourceWhTotalQty: cand.supportTotalQty,
          targetWhTotalQty: cand.mainQty,
          sourceLocAvailableQty: src.takeable,
          sourceLocMaxCap: src.slot.maxCapacity,
          recommendedQty: take,
          urgency: isEmpty ? 'KRITIS_KOSONG' : 'TIPIS',
          reasonLabel: reasonParts.join(' · '),
          isOverheadOfTarget: isOverhead,
          matchedExistingTargetRack: matchedExisting,
        });
      }

      if (keepCompleteSizeRuns && modelEndIndices.has(cIdx) && items.length >= effectiveMaxItems) {
        break;
      }
    }

    const skuSet = new Set(items.map((i) => i.sku));
    const fromSet = new Set(items.map((i) => i.fromLokasi));
    const toSet = new Set(items.map((i) => i.toLokasi));

    return {
      direction,
      mainBuildingId,
      supportBuildingId,
      items,
      totalRecommendedPcs: items.reduce((s, i) => s + i.recommendedQty, 0),
      totalRecommendedSkus: skuSet.size,
      totalSourceRacks: fromSet.size,
      totalTargetRacks: toSet.size,
      criticalEmptyCount: items.filter((i) => i.urgency === 'KRITIS_KOSONG').length,
      thinCount: items.filter((i) => i.urgency === 'TIPIS').length,
      overloadSourceCount: 0,
      excessCount: 0,
      candidateSkusEvaluated: evaluated,
      availableTargetRacks,
    };
  }

  // BRANCH B: TARIK DARI RAK UTAMA (WH 1 -> WH 2  OR  WH 2 -> KOLI)
  const isPullWh2ToKoli = direction === 'PULL_WH2_TO_KOLI';
  const pullSourcePool = isPullWh2ToKoli ? supportSlots : mainSlots;
  const pullTargetPool = isPullWh2ToKoli ? allActiveKoliSlots : supportSlots;
  const pullTargetFilter = (s: ComputedRackSlot) => {
    if (s.isInactive || isTransitSlotArea(s.area, s.lokasi)) return false;
    if (isPullWh2ToKoli) return isKoliSlot(s);
    return true;
  };
  const supportTargetBins = buildTargetBins(pullTargetPool, pullTargetFilter);

  const availableTargetRacks = supportTargetBins
    .filter((b) => b.remainingSpace > 0)
    .map((b) => ({
      lokasi: b.slot.lokasi,
      area: b.slot.area,
      category: b.slot.category,
      freeSpace: b.remainingSpace,
      maxCapacity: b.slot.maxCapacity,
      currentQty: b.slot.currentQty,
    }))
    .sort((a, b) => a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true }));

  const keepBuf = Math.max(0, mainKeepBuffer);
  const excessMin = Math.max(keepBuf + 1, mainExcessThreshold);
  const pct = Math.max(10, Math.min(100, pullEvacuatePercent)) / 100;

  interface PullCandidate {
    sku: string;
    srcSlot: ComputedRackSlot;
    srcQty: number;
    srcAvail: number;
    mainTotalQty: number;
    supportTotalQty: number;
    isOverloadRack: boolean;
    isInactiveSource: boolean;
    moveQty: number;
    meta: ReturnType<typeof getSkuMeta>;
    priorityScore: number;
  }

  const pullCandidates: PullCandidate[] = [];
  const evaluatedSkuSet = new Set<string>();
  const koliTotalBySku = buildTotalBySku(allActiveKoliSlots, (s) => !s.isInactive).total;
  const wh2MainStockAll = buildTotalBySku(supportSlots, (s) => !isKoliSlot(s) && !isTransitSlotArea(s.area, s.lokasi)).total;

  for (const s of pullSourcePool) {
    if (isKoliSlot(s) || isTransitSlotArea(s.area, s.lokasi)) continue;
    // Allow inactive racks with stock > 0 to be pulled out cleanly in PULL_WH2_TO_KOLI mode!
    if (s.isInactive && !isPullWh2ToKoli) continue;
    const isInactiveSource = Boolean(s.isInactive);
    const isOverloadRack = !isInactiveSource && s.maxCapacity > 0 && s.currentQty > s.maxCapacity;
    const locUp = s.lokasi.toUpperCase();

    for (const it of s.items || []) {
      const srcQty = Math.max(0, Number(it.qty) || 0);
      if (srcQty <= 0) continue;
      const skuUp = it.sku.toUpperCase();
      const key = `${locUp}__${skuUp}`;
      const reserved = Math.max(0, reservedSourceQtyMap?.get(key) || 0);
      const queuedOut = Math.max(0, queuedOutByLocSku.get(key) || 0);
      const srcAvail = Math.max(0, srcQty - reserved - queuedOut);
      if (srcAvail <= 0) continue;

      const mainTotalQty = isPullWh2ToKoli
        ? wh2MainStockAll.get(skuUp) || 0
        : mainStockAll.total.get(skuUp) || 0;
      const supportTotalQty = isPullWh2ToKoli
        ? koliTotalBySku.get(skuUp) || 0
        : supportStockAll.total.get(skuUp) || 0;
      const isSupportLow = supportTotalQty <= supportLowThreshold;

      const qualifiesByExcess = mainTotalQty >= excessMin || srcQty >= excessMin;
      const qualifiesByOverload = includeOverloadRacks && isOverloadRack && srcQty > keepBuf;
      if (!isInactiveSource && !qualifiesByExcess && !qualifiesByOverload) continue;
      if (!isInactiveSource && pullSupportFilter === 'ONLY_LOW' && !isSupportLow) continue;

      evaluatedSkuSet.add(skuUp);

      const effectiveKeep = isInactiveSource ? 0 : keepBuf;
      const maxPullKeepingBuffer = Math.max(0, Math.min(srcAvail, srcQty - effectiveKeep));
      if (maxPullKeepingBuffer <= 0) continue;
      const desiredByPct = isInactiveSource ? maxPullKeepingBuffer : Math.round(srcQty * pct);
      const moveQty = Math.max(1, Math.min(maxPullKeepingBuffer, Math.max(1, desiredByPct)));

      const meta = getSkuMeta(skuUp, it.nama_produk, it.size);
      const isSaleSpecial = meta.inferred.categoryGroup === 'SALE_SPECIAL';
      const isSlowMov = meta.inferred.categoryGroup === 'SLOW_MOVING';

      let score = 0;
      if (isInactiveSource) score += 20000;
      // Rule #3 & #1: prioritize pulling SALE/SPECIAL out of WH 2 F/G/H and Slow Moving out of overloaded main racks
      if (isPullWh2ToKoli && isSaleSpecial) score += 14000;
      if (isSlowMov) score += 3500 - getSkuSlowMovingRank(skuUp, velocityMap) * 400;
      if (pullSupportFilter === 'PRIORITIZE_LOW' && isSupportLow) {
        score += supportTotalQty === 0 ? 12000 : 8000;
      }
      if (isOverloadRack) score += 5000;
      score += mainTotalQty * 15 + srcQty * 10 - supportTotalQty * 5;

      pullCandidates.push({
        sku: skuUp,
        srcSlot: s,
        srcQty,
        srcAvail,
        mainTotalQty,
        supportTotalQty,
        isOverloadRack,
        isInactiveSource,
        moveQty,
        meta,
        priorityScore: score,
      });
    }
  }

  pullCandidates.sort((a, b) => b.priorityScore - a.priorityScore);

  const pickBestSupportTargetBin = (
    cand: PullCandidate
  ): { bin: BinState | null; matchedExisting: boolean } => {
    const openBins = supportTargetBins.filter((b) => b.remainingSpace > 0);
    if (openBins.length === 0) return { bin: null, matchedExisting: false };

    let best: BinState | null = null;
    let bestScore = -99999;
    let bestMatched = false;

    for (const b of openBins) {
      const aff = getCategoryAffinityScore(b.slot, cand.meta.inferred, cand.meta.nama_produk, cand.meta.kategori);
      const hasSku = b.existingSkus.has(cand.sku);
      const hasModel = Boolean(cand.meta.baseModel && b.existingBaseModels.has(cand.meta.baseModel));

      let modeBoost = 0;
      if (cand.meta.inferred.categoryGroup === 'SALE_SPECIAL' && !isPullWh2ToKoli) {
        // Rule #3: SALE/SPECIAL going to WH 2 MUST go straight to active Koli WH 2!
        modeBoost = b.isKoli ? 400 : -400;
      } else if (cand.meta.inferred.categoryGroup === 'SLOW_MOVING' && !isPullWh2ToKoli) {
        const bGroup = getRackCategoryGroupForSlot(b.slot);
        modeBoost = bGroup === 'SLOW_MOVING' ? 350 : b.isKoli ? 220 : -200;
      } else if (pullTargetMode === 'PREFER_KOLI') {
        modeBoost = b.isKoli ? 260 : -120;
      } else if (pullTargetMode === 'PREFER_RACKS') {
        modeBoost = !b.isKoli ? 260 : -120;
      } else {
        if (cand.moveQty >= 12 && b.isKoli) modeBoost = 90;
        else if (!b.isKoli && aff >= 8) modeBoost = 110;
        else if (b.isKoli) modeBoost = 35;
      }

      let score = aff * 18 + modeBoost;
      if (hasSku) score += 450;
      if (hasModel) score += 120;
      score += Math.min(b.remainingSpace, 35);

      if (score > bestScore) {
        bestScore = score;
        best = b;
        bestMatched = hasSku;
      }
    }
    return { bin: best, matchedExisting: bestMatched };
  };

  const items: InterWarehouseTransferItem[] = [];
  const nowTs = Date.now();
  let seq = 1;

  for (const cand of pullCandidates) {
    if (items.length >= maxItems) break;
    const { bin, matchedExisting } = pickBestSupportTargetBin(cand);
    if (!bin) continue;

    const actualQty = Math.min(cand.moveQty, bin.remainingSpace);
    if (actualQty <= 0) continue;

    bin.remainingSpace -= actualQty;
    bin.existingSkus.add(cand.sku);
    if (cand.meta.baseModel) bin.existingBaseModels.add(cand.meta.baseModel);

    const reasonParts: string[] = [];
    if (cand.isInactiveSource) {
      reasonParts.push(`Rak ${cand.srcSlot.lokasi} non-aktif (kosongkan stok)`);
    } else if (cand.isOverloadRack) {
      reasonParts.push(`Rak ${cand.srcSlot.lokasi} overload (${cand.srcSlot.currentQty}/${cand.srcSlot.maxCapacity})`);
    }
    if (matchedExisting) reasonParts.push(isPullWh2ToKoli ? 'Satukan stok di Koli' : 'Satukan stok di WH 2');
    reasonParts.push(
      isPullWh2ToKoli
        ? `WH 2 ${cand.mainTotalQty} pcs · Koli ${cand.supportTotalQty} pcs · sisa ${cand.srcQty - actualQty} pcs`
        : cand.supportTotalQty === 0
        ? `WH 1 berlebih (${cand.mainTotalQty} pcs) · WH 2 kosong`
        : `WH 1 ${cand.mainTotalQty} pcs · WH 2 ${cand.supportTotalQty} pcs · sisa ${cand.srcQty - actualQty} pcs`
    );

    items.push({
      id: `${isPullWh2ToKoli ? 'tk2' : 'trk'}_${nowTs}_${seq++}`,
      key: `${cand.srcSlot.lokasi.toUpperCase()}::${bin.slot.lokasi.toUpperCase()}::${cand.sku}`,
      direction,
      fromWarehouseId: cand.srcSlot.warehouseId || (isPullWh2ToKoli ? supportBuildingId : mainBuildingId),
      toWarehouseId: bin.slot.warehouseId || supportBuildingId,
      fromLokasi: cand.srcSlot.lokasi,
      fromArea: cand.srcSlot.area,
      toLokasi: bin.slot.lokasi,
      toArea: bin.slot.area,
      toCategory: bin.slot.category,
      sku: cand.sku,
      nama_produk: cand.meta.nama_produk,
      size: cand.meta.size,
      baseModel: cand.meta.baseModel,
      categoryLabel: cand.meta.categoryLabel,
      sourceWhTotalQty: cand.mainTotalQty,
      targetWhTotalQty: cand.supportTotalQty,
      sourceLocAvailableQty: Math.max(0, Math.min(cand.srcAvail, cand.isInactiveSource ? cand.srcQty : cand.srcQty - keepBuf)),
      sourceLocMaxCap: cand.srcSlot.maxCapacity,
      recommendedQty: actualQty,
      urgency: cand.isOverloadRack || cand.isInactiveSource ? 'OVERLOAD_SUMBER' : 'BERLEBIH',
      reasonLabel: reasonParts.join(' · '),
      matchedExistingTargetRack: matchedExisting,
    });
  }

  const skuSet = new Set(items.map((i) => i.sku));
  const fromSet = new Set(items.map((i) => i.fromLokasi));
  const toSet = new Set(items.map((i) => i.toLokasi));

  return {
    direction,
    mainBuildingId,
    supportBuildingId,
    items,
    totalRecommendedPcs: items.reduce((s, i) => s + i.recommendedQty, 0),
    totalRecommendedSkus: skuSet.size,
    totalSourceRacks: fromSet.size,
    totalTargetRacks: toSet.size,
    criticalEmptyCount: 0,
    thinCount: 0,
    overloadSourceCount: items.filter((i) => i.urgency === 'OVERLOAD_SUMBER').length,
    excessCount: items.filter((i) => i.urgency === 'BERLEBIH').length,
    candidateSkusEvaluated: evaluatedSkuSet.size,
    availableTargetRacks,
  };
}

interface BuildingLookupCache {
  buildingNameById: Map<string, string>;
  overrideWhByLoc: Map<string, string>;
  staticZoneWhByLoc: Map<string, string>;
  prefixZones: Array<{
    prefix: string;
    startNum: number;
    endNum: number;
    warehouseId: string;
  }>;
  wh1ShortLabel: string;
  wh2ShortLabel: string;
  blokFShortLabel: string;
}

const buildingLookupWeakCache = new WeakMap<RackCapacityConfig, BuildingLookupCache>();

function buildBuildingLookupCache(cfg: RackCapacityConfig): BuildingLookupCache {
  const existing = buildingLookupWeakCache.get(cfg);
  if (existing) return existing;

  const buildingNameById = new Map<string, string>();
  const buildings = Array.isArray(cfg.buildings) ? cfg.buildings : [];
  for (const b of buildings) {
    if (!b?.id) continue;
    const label = String(b.shortName || b.name || b.id).trim();
    if (label) buildingNameById.set(String(b.id).trim(), label);
  }

  const overrideWhByLoc = new Map<string, string>();
  if (cfg.overrides && typeof cfg.overrides === 'object') {
    for (const [rawKey, ov] of Object.entries(cfg.overrides)) {
      if (!ov?.warehouseId) continue;
      const locUp = String(ov.lokasi || rawKey || '').trim().toUpperCase();
      if (locUp) overrideWhByLoc.set(locUp, String(ov.warehouseId).trim());
    }
  }

  const staticZoneWhByLoc = new Map<string, string>();
  const prefixZones: BuildingLookupCache['prefixZones'] = [];
  for (const z of Array.isArray(cfg.zones) ? cfg.zones : []) {
    const whId = String(z.warehouseId || getDefaultWarehouseIdForZone(z)).trim();
    if (!whId) continue;
    for (const st of Array.isArray(z.staticLocations) ? z.staticLocations : []) {
      const stUp = String(st || '').trim().toUpperCase();
      if (stUp) staticZoneWhByLoc.set(stUp, whId);
    }
    const pref = String(z.prefix || '').trim().toUpperCase();
    if (pref && typeof z.startNum === 'number' && typeof z.endNum === 'number') {
      prefixZones.push({
        prefix: pref,
        startNum: Math.min(z.startNum, z.endNum),
        endNum: Math.max(z.startNum, z.endNum),
        warehouseId: whId,
      });
    }
  }
  prefixZones.sort((a, b) => b.prefix.length - a.prefix.length);

  const wh1ShortLabel =
    buildingNameById.get('gudang_1') ||
    (buildings[0]?.shortName || buildings[0]?.name) ||
    'WH 1';
  const wh2ShortLabel =
    buildingNameById.get('gudang_3_wh_new') ||
    buildings.find((b) => /2/.test(String(b.shortName || b.name || '')))?.shortName ||
    'WH 2';
  const blokFShortLabel =
    buildingNameById.get('gudang_2_blok_f') || 'Blok F';

  const built: BuildingLookupCache = {
    buildingNameById,
    overrideWhByLoc,
    staticZoneWhByLoc,
    prefixZones,
    wh1ShortLabel,
    wh2ShortLabel,
    blokFShortLabel,
  };
  buildingLookupWeakCache.set(cfg, built);
  return built;
}

/**
 * Resolves the short building label (e.g. `WH 1`, `WH 2`, `Blok F`) for a rack location.
 * Uses a WeakMap cache per `RackCapacityConfig` instance so rendering 28k+ rows stays O(1) and lag-free.
 */
export function resolveBuildingShortLabelForLocation(
  lokasi: string,
  area?: string,
  config?: RackCapacityConfig
): string {
  const cfg = config || loadLocalRackCapacityConfig();
  const cache = buildBuildingLookupCache(cfg);
  const normLoc = String(lokasi || '').trim().toUpperCase();
  const areaUp = String(area || '').trim().toUpperCase();

  if (normLoc && normLoc !== '-') {
    const ovWhId = cache.overrideWhByLoc.get(normLoc);
    if (ovWhId) {
      return cache.buildingNameById.get(ovWhId) || ovWhId;
    }

    const staticWhId = cache.staticZoneWhByLoc.get(normLoc);
    if (staticWhId) {
      return cache.buildingNameById.get(staticWhId) || staticWhId;
    }

    for (let i = 0; i < cache.prefixZones.length; i++) {
      const z = cache.prefixZones[i];
      if (!normLoc.startsWith(z.prefix)) continue;
      const tail = normLoc.slice(z.prefix.length);
      if (/^\d+$/.test(tail)) {
        const num = parseInt(tail, 10);
        if (num >= z.startNum && num <= z.endNum) {
          return cache.buildingNameById.get(z.warehouseId) || z.warehouseId;
        }
      }
    }
  }

  if (areaUp === 'WAREHOUSE 2' || areaUp === 'WH 2' || areaUp === 'WH2') {
    return cache.wh2ShortLabel;
  }
  if (areaUp === 'BLOK F' || areaUp === 'BLOKF') {
    return cache.blokFShortLabel;
  }
  if (
    areaUp === 'WAREHOUSE' ||
    areaUp === 'WAREHOUSE 1' ||
    areaUp === 'WH 1' ||
    areaUp === 'WH1' ||
    areaUp === 'KOLIAN' ||
    areaUp === 'KOLI' ||
    areaUp === 'AKSESORIS' ||
    areaUp === 'TRANSIT'
  ) {
    return cache.wh1ShortLabel;
  }
  return '-';
}



