import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { WarehousePickingPriorityMode } from '../utils/pickingAllocationEngine';
import { uploadMultipleImagesToGdrive } from './gdriveUpload';
import { getStoredGasEndpoint, getRecountAuditMap, saveRecountAuditRecord } from './settings';
import {
  getAllProductsFromLocalDb,
  getProductsCountFromLocalDb,
  saveProductsToLocalDb,
  saveInventoryStocksToLocalDb,
  getAllInventoryStocksFromLocalDb,
  getLocalDbMeta,
  clearLocalDb,
  patchProductStockLocationsInLocalDb,
  replaceAllProductLocationsInLocalDb,
} from './localDb';
import { fetchWithDeltaSync } from './gasSync';
import { globalRealtimeStore } from './store';
import {
  LogProdukItem,
  StockOpnameQueueItem,
  StockRealtimeItem,
  PenerimaanRecountLogItem,
  PenerimaanRecountLogDetailItem,
  PenerimaanProduksiItem,
  ProduksiQtyNotaRecord,
  PickingListItem,
  PickingSplitAllocation,
  WmsUser,
  ProductItem,
  PeminjamanRecord,
  UserRole,
  UserPermissions,
  AccountType,
  HrScope,
  RoadmapItem,
  SystemDoc,
  KaryawanRecord,
  MasterShiftRecord,
  RosterShiftRecord,
  PresensiRecord,
  LemburRecord,
  PerijinanCutiRecord,
  IzinPulangAwalRecord,
  TukarShiftRecord,
  PerbaikanTicket,
  QcReport,
  SimpanPenerimaanPayload,
  AgendaEvent,
  AgendaCalendarType,
  AgendaDistributionInfo,
  DelegatedTask,
  ProjectItem,
  NoteItem,
  NoteChecklistItem,
} from '../types';
export type { StockRealtimeItem };
import { extractSizeFromSku, formatProductNameWithSize, cleanProductName, isRealSize, inferCategoryFromProductName, lookupCategoryByName, partialSearchMatch, rankProductPartialMatches } from '../utils/sortUtils';
import { setGlobalProductCatalog, lookupProductBySku } from '../utils/productLookup';
import { registerUserNames, getUserPersonName } from '../utils/userResolver';
import { ALL_PERMISSIONS, ROLE_DEFAULT_PERMISSIONS, isNonStoreChocoAccount, isSuperadmin } from './permissions';
import { recordActivity } from './activityLogService';


export const DEFAULT_SUPABASE_URL = 'https://ilhqerecxbywqrhfpbbc.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_tMgdx9b0XBAQei7WcKYvMg_QwJ-lopn';

// Minimalist projection for log_produk to slash egress bandwidth by >80% (omitting bulky raw_payload)
export const LOG_PRODUK_SELECT_COLUMNS = 'id,type,invoice,sku,nama_produk,size,area,lokasi,qty,operator,keterangan,created_at';

// Per-tab client identifier so Realtime broadcast senders can ignore their own echoes
export const WMS_CLIENT_INSTANCE_ID = `wms-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;

// Empty baseline seed - no dummy items
export const DEFAULT_SEED_PRODUCTS: ProductItem[] = [];

/**
 * Filter helper to detect and eliminate any legacy dummy placeholder products
 */
export function isDummyProduct(item: ProductItem | null | undefined): boolean {
  if (!item || !item.k) return true;
  const sku = String(item.k || (item as any).sku || '').toUpperCase().trim();
  const name = String(item.p || item.n || (item as any).nama_produk || '').toLowerCase().trim();
  
  // 1. Filter out location tags, koli barcodes, or tags starting with or containing #
  if (sku.startsWith('#') || sku.includes('#') || name.startsWith('#')) {
    return true;
  }

  // Filter out WhatsApp formatting, order notes, dashes, and broadcast message headers
  if (
    sku.startsWith('-') ||
    sku.startsWith('–') ||
    sku.startsWith('—') ||
    sku.startsWith('_') ||
    sku.startsWith('~') ||
    sku.startsWith('.') ||
    sku.startsWith('*') ||
    sku.startsWith('•') ||
    sku.startsWith('📋') ||
    sku.startsWith('>') ||
    sku.startsWith('📦') ||
    sku.startsWith('🔢') ||
    sku.includes('━') ||
    sku.startsWith('ORDER ') ||
    sku.includes('PRE ORDER') ||
    sku.includes('PRE-ORDER') ||
    sku.startsWith('PO ') ||
    sku.includes('PEMBELIAN PRODUK') ||
    sku.includes('ORDER 14 HARI') ||
    sku.includes('TUGAS PICKING') ||
    sku.includes('DAFTAR BARANG') ||
    sku.includes('NO SJ:') ||
    sku.includes('ASAL:') ||
    sku.includes('TUJUAN:') ||
    name.includes('mohon picker') ||
    name.includes('sent via fonnte') ||
    (sku.length > 35 && (sku.match(/\s/g) || []).length >= 2)
  ) {
    return true;
  }

  // 2. Filter out non-product tags accidentally scanned as SKUs
  if (
    sku === 'KOLI' ||
    sku === 'BOX' ||
    sku.startsWith('LOK ') ||
    sku.startsWith('RAK ') ||
    sku === 'UNDEFINED' ||
    sku === 'NULL' ||
    name === 'sku tidak ditemukan' ||
    name === 'undefined' ||
    name === 'null'
  ) {
    return true;
  }

  // 3. Detect known dummy product patterns
  if (
    sku === 'SKU-001' ||
    sku === 'SKU-002' ||
    sku === 'SKU-003' ||
    sku === 'SKU-004' ||
    sku === 'SKU-005' ||
    sku === 'SKU-006' ||
    sku === 'SKU-007' ||
    sku === 'SKU-008' ||
    sku === 'SKU-009' ||
    sku === 'SKU-010' ||
    sku === 'SKU-011' ||
    sku === 'SKU-012'
  ) {
    if (
      name.includes('t-shirt cotton combed') ||
      name.includes('hoodie oversized') ||
      name.includes('denim jacket') ||
      name.includes('chino pants') ||
      name.includes('sneakers canvas') ||
      name.includes('polo shirt pique') ||
      name.includes('cargo shorts') ||
      name.includes('bucket hat ripstop') ||
      name.includes('cardigan knitwear') ||
      name.includes('dress floral summer')
    ) {
      return true;
    }
  }
  return false;
}

let supabaseInstance: SupabaseClient | null = null;
let currentConfig = {
  url: DEFAULT_SUPABASE_URL,
  key: DEFAULT_SUPABASE_ANON_KEY,
};

export function getStoredSupabaseConfig() {
  const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  const isCustom = isBrowser && localStorage.getItem('wms_supabase_is_custom') === 'true';

  if (isCustom) {
    const customUrl = localStorage.getItem('wms_supabase_url');
    const customKey = localStorage.getItem('wms_supabase_key');
    // If custom URL is valid AND not pointing to dead legacy projects
    if (customUrl && customKey && customUrl.startsWith('http') && !customUrl.includes('filgijcfhgqlirzhvwho') && !customUrl.includes('vxongwtxmhjixhzeoidp') && !customUrl.includes('atdedxyiielpmzjlnriv')) {
      // If custom points to the main project ilhqerecxbywqrhfpbbc, ensure it uses the working publishable key
      if (customUrl.includes('ilhqerecxbywqrhfpbbc')) {
        return { url: DEFAULT_SUPABASE_URL, key: DEFAULT_SUPABASE_ANON_KEY };
      }
      try {
        const parsedUrl = new URL(customUrl).origin;
        return { url: parsedUrl, key: customKey.trim() };
      } catch {}
    } else {
      // Clean up dead/invalid custom config automatically
      if (isBrowser) {
        try {
          localStorage.removeItem('wms_supabase_is_custom');
          localStorage.setItem('wms_supabase_url', DEFAULT_SUPABASE_URL);
          localStorage.setItem('wms_supabase_key', DEFAULT_SUPABASE_ANON_KEY);
        } catch {}
      }
    }
  }

  const envUrl = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_SUPABASE_URL) ? String(import.meta.env.VITE_SUPABASE_URL) : null;
  const envKey = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_SUPABASE_ANON_KEY) ? String(import.meta.env.VITE_SUPABASE_ANON_KEY) : null;

  let url = (isBrowser ? localStorage.getItem('wms_supabase_url') : null) || envUrl || DEFAULT_SUPABASE_URL;
  try {
    url = new URL(url).origin;
  } catch (e) {
    // Ignore invalid URLs here, let client throw
  }
  let key = (isBrowser ? localStorage.getItem('wms_supabase_key') : null) || envKey || DEFAULT_SUPABASE_ANON_KEY;

  // Auto-migrate legacy project ref (filgijcfhgqlirzhvwho, vxongwtxmhjixhzeoidp, or atdedxyiielpmzjlnriv) to the new default ilhqerecxbywqrhfpbbc
  if (!url || !url.startsWith('http') || url.includes('filgijcfhgqlirzhvwho') || url.includes('vxongwtxmhjixhzeoidp') || url.includes('atdedxyiielpmzjlnriv')) {
    url = DEFAULT_SUPABASE_URL;
    key = DEFAULT_SUPABASE_ANON_KEY;
    if (isBrowser) {
      try {
        localStorage.setItem('wms_supabase_url', DEFAULT_SUPABASE_URL);
        localStorage.setItem('wms_supabase_key', DEFAULT_SUPABASE_ANON_KEY);
        localStorage.setItem('wms_supabase_v3_migrated', 'true');
      } catch {}
    }
  }

  return { url, key };
}

export function saveSupabaseConfig(url: string, key: string, markAsCustom: boolean = true) {
  let cleanUrl = url.trim();
  try {
    if (cleanUrl) {
      cleanUrl = new URL(cleanUrl).origin;
    }
  } catch (e) {}
  
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    localStorage.setItem('wms_supabase_url', cleanUrl);
    localStorage.setItem('wms_supabase_key', key.trim());
    if (markAsCustom) {
      localStorage.setItem('wms_supabase_is_custom', 'true');
    }
    localStorage.setItem('wms_supabase_v2_migrated', 'true');
  }
  currentConfig = { url: cleanUrl, key: key.trim() };
  supabaseInstance = null; // reset client
}

export function resetToDefaultSupabaseConfig() {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    localStorage.removeItem('wms_supabase_is_custom');
    localStorage.setItem('wms_supabase_url', DEFAULT_SUPABASE_URL);
    localStorage.setItem('wms_supabase_key', DEFAULT_SUPABASE_ANON_KEY);
  }
  currentConfig = { url: DEFAULT_SUPABASE_URL, key: DEFAULT_SUPABASE_ANON_KEY };
  supabaseInstance = null;
}

export function getSupabaseClient(): SupabaseClient {
  const { url, key } = getStoredSupabaseConfig();
  if (!supabaseInstance || currentConfig.url !== url || currentConfig.key !== key) {
    currentConfig = { url, key };
    supabaseInstance = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return supabaseInstance;
}

export const getSupabase = getSupabaseClient;

export function normalizeLokasi(lokasi: string): string {
  if (!lokasi) return '';
  const trimmed = String(lokasi).trim().toUpperCase();

  // 1. Kasus tertentu: variasi spasi nama area pasti (TIK TOK -> TIKTOK)
  if (trimmed === 'TIK TOK' || trimmed === 'TIK-TOK') {
    return 'TIKTOK';
  }
  if (trimmed === 'IG LIVE' || trimmed === 'IG-LIVE' || trimmed === 'IG_LIVE') {
    return 'IGLIVE';
  }

  // 2. Kasus tertentu: typo pasti huruf 'O' vs angka '0' pada kode rak standar (misal: CO43 -> C043, ROO5 -> R005)
  // Format ketat: 1 huruf prefix rak baku (A-E, R, V, Z, X) diikuti kombinasi huruf O dan angka
  // Kasus ambigu lainnya (kata umum, singkatan acak, tanda baca non-standar) TIDAK dinormalisasi agar tetap Anomali
  if (/^[ABCDERVZX]-?[O0-9]+$/.test(trimmed)) {
    const match = trimmed.match(/^([ABCDERVZX]-?)([O0-9]+)$/);
    if (match) {
      return match[1] + match[2].replace(/O/g, '0');
    }
  }

  // 3. Kode lokasi virtual OnProgress: NEW/BIS diikuti tepat 3 digit (atau typo O/dash -> NEW001 / BIS001)
  if (/^(NEW|BIS)-?[O0-9]{3}$/.test(trimmed)) {
    const match = trimmed.match(/^(NEW|BIS)-?([O0-9]{3})$/);
    if (match) {
      return match[1] + match[2].replace(/O/g, '0');
    }
  }

  // Kasus ambigu tetap apa adanya agar terdeteksi Anomali dan diverifikasi fisik oleh tim gudang
  return trimmed;
}

export interface DynamicRackZonePattern {
  area: string;
  prefix?: string;
  startNum?: number;
  endNum?: number;
  staticLocations?: string[];
  /** Jika true (zona baru/custom atau override area bawaan), dievaluasi sebelum regex bawaan */
  isCustomOverride?: boolean;
}

export interface DynamicAreaRule {
  name: string;
  pickingPriority: number; // 1=Utama, 2=Kolian, 3=Blok F/Live, 4=OnProgress, 6=DO NOT PICK
  eligibleForPengecekanSJ: boolean;
  isUnlimitedCapacity?: boolean;
  color?: string;
}

export interface DynamicLocationOverridePattern {
  lokasi: string;
  area: string;
}

let dynamicRackZonePatterns: DynamicRackZonePattern[] = [];
let dynamicLocationOverrideMap: Map<string, string> = new Map();
let dynamicAreaRuleMap: Map<string, DynamicAreaRule> = new Map();

function matchZonePattern(loc: string, pattern: DynamicRackZonePattern): boolean {
  if (pattern.staticLocations && pattern.staticLocations.includes(loc)) {
    return true;
  }
  if (!pattern.prefix) return false;
  const pref = pattern.prefix;
  if (loc === pref && (!pattern.startNum || pattern.startNum <= 0) && (!pattern.endNum || pattern.endNum <= 0)) {
    return true;
  }
  if (loc.startsWith(pref)) {
    const rest = loc.slice(pref.length);
    const numMatch = rest.match(/^-?(\d{1,4})$/);
    if (numMatch) {
      const n = parseInt(numMatch[1], 10);
      const hasRange =
        typeof pattern.startNum === 'number' &&
        typeof pattern.endNum === 'number' &&
        pattern.startNum > 0 &&
        pattern.endNum >= pattern.startNum;
      if (!hasRange) return true;
      // Terima rentang yang dikonfigurasi (toleransi jika tidak bentrok)
      if (n >= pattern.startNum! && n <= pattern.endNum!) return true;
    }
  }
  return false;
}

export function getRegisteredAreaRule(areaName: string): DynamicAreaRule | null {
  const key = String(areaName || '').trim().toUpperCase();
  if (!key) return null;
  if (key === 'KOLI') {
    return dynamicAreaRuleMap.get('KOLIAN') || dynamicAreaRuleMap.get('KOLI') || null;
  }
  return dynamicAreaRuleMap.get(key) || null;
}

/**
 * Registers custom areas, zone prefixes/ranges, and exact location overrides defined in
 * Inventory Setup / Setup Kapasitas so getAreaFromLokasi, getPickingPriority, and
 * isPickingEligibleForPengecekan recognize them dynamically across ALL WMS modules.
 */
export function registerDynamicAreaAndLocationRules(params: {
  zones?: DynamicRackZonePattern[];
  overrides?: DynamicLocationOverridePattern[];
  areas?: DynamicAreaRule[];
}): void {
  const cleanedZones: DynamicRackZonePattern[] = [];
  if (Array.isArray(params.zones)) {
    for (const z of params.zones) {
      if (!z) continue;
      const area = String(z.area || '').trim() || 'Warehouse';
      const prefix = String(z.prefix || '').trim().toUpperCase();
      const staticLocations = Array.isArray(z.staticLocations)
        ? z.staticLocations.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)
        : undefined;
      if (prefix || (staticLocations && staticLocations.length > 0)) {
        cleanedZones.push({
          area,
          prefix: prefix || undefined,
          startNum: typeof z.startNum === 'number' ? z.startNum : undefined,
          endNum: typeof z.endNum === 'number' ? z.endNum : undefined,
          staticLocations,
          isCustomOverride: Boolean(z.isCustomOverride),
        });
      }
    }
  }
  dynamicRackZonePatterns = cleanedZones;

  const nextOverrides = new Map<string, string>();
  if (Array.isArray(params.overrides)) {
    for (const ov of params.overrides) {
      const loc = String(ov?.lokasi || '').trim().toUpperCase();
      const area = String(ov?.area || '').trim();
      if (loc && area && loc !== 'WAREHOUSE' && loc !== '-') {
        nextOverrides.set(loc, area);
      }
    }
  }
  dynamicLocationOverrideMap = nextOverrides;

  const nextAreas = new Map<string, DynamicAreaRule>();
  if (Array.isArray(params.areas)) {
    for (const a of params.areas) {
      const name = String(a?.name || '').trim();
      if (!name) continue;
      nextAreas.set(name.toUpperCase(), {
        name,
        pickingPriority: typeof a.pickingPriority === 'number' ? a.pickingPriority : 1,
        eligibleForPengecekanSJ: Boolean(a.eligibleForPengecekanSJ),
        isUnlimitedCapacity: Boolean(a.isUnlimitedCapacity),
        color: a.color,
      });
    }
  }
  dynamicAreaRuleMap = nextAreas;
}

/**
 * Registers custom rack zone prefixes/static locations defined in Setup Kapasitas
 * so getAreaFromLokasi recognizes new prefixes dynamically without flagging Anomali.
 */
export function registerDynamicRackZones(zones: DynamicRackZonePattern[] = []): void {
  registerDynamicAreaAndLocationRules({
    zones,
    overrides: Array.from(dynamicLocationOverrideMap.entries()).map(([lokasi, area]) => ({
      lokasi,
      area,
    })),
    areas: Array.from(dynamicAreaRuleMap.values()),
  });
}

export function getAreaFromLokasi(lokasi: string, _area?: string): string {
  const raw = (lokasi || '').trim().toUpperCase();
  if (!raw) return 'Anomali';
  // Compound multi-location strings (e.g. "C093, R070, R071" or "B036, V007, SHOPEE") are NOT valid single racks -> Anomali
  if (/[,;\n|]/.test(raw)) return 'Anomali';
  const l = normalizeLokasi(raw);
  if (!l || /[,;\n|]/.test(l)) return 'Anomali';
  // HARD CONSTRAINT (Rule 7A & 7C): Literal "WAREHOUSE" or "-" is NOT a valid rack code on the floor plan -> MUST be Anomali!
  if (l === 'WAREHOUSE' || l === '-' || l === '--') return 'Anomali';

  // 0A. User-configured Exact Location Overrides (highest precedence, e.g. MEJA-QC, RAK-VIP, or reassigned rack)
  const exactOverrideArea = dynamicLocationOverrideMap.get(l) || dynamicLocationOverrideMap.get(raw);
  if (exactOverrideArea) return exactOverrideArea;

  // 0B. User-configured Custom / Reassigned Zones (evaluated BEFORE built-in rules so custom setup always wins)
  if (dynamicRackZonePatterns.length > 0) {
    for (let i = 0; i < dynamicRackZonePatterns.length; i++) {
      const pattern = dynamicRackZonePatterns[i];
      if (!pattern.isCustomOverride) continue;
      if (matchZonePattern(l, pattern) || (raw !== l && matchZonePattern(raw, pattern))) {
        return pattern.area || 'Warehouse';
      }
    }
  }

  // 0C. Staging Locations (ONLINE / OFFLINE) -> Area 'Staging' (DO NOT PICK, masuk komparasi Siap Jual)
  if (l === 'ONLINE' || l === 'OFFLINE' || raw === 'ONLINE' || raw === 'OFFLINE') return 'Staging';

  // 1. Warehouse: A001-A100, B001-B100, C001-C100, D001-D100, E001-E100 (supports 1-4 digits or dash e.g. A01, A-01, B005, E001)
  if (/^[ABCDE]-?\d{1,4}$/.test(l)) return 'Warehouse';

  // 1B. Warehouse 2 fallback (parity with GAS getArea & Setup Area & Lokasi): F001-I100
  if (/^[FGHI]-?\d{1,4}$/.test(l)) return 'Warehouse 2';

  // 2. Aksesoris: BELT..., CARD..., GIFT..., BOX... (e.g. BELT, BELT001, CARD002, BOX01)
  if (/^(BELT|CARD|GIFT|BOX)(\d*|-?\d+)$/.test(l) || l === 'BELT' || l === 'CARD' || l === 'GIFT' || l === 'BOX') return 'Aksesoris';

  // 3. Transit: X / TRANSIT (e.g. X, X001, X017, TRANSIT)
  if (l === 'X' || /^X-?\d*$/.test(l) || l === 'TRANSIT' || l.startsWith('TRANSIT')) return 'Transit';

  // 4. Kolian: R0..., V0..., Z0..., maupun Koli Semantik (KA001, KF001, KG001...)
  if (/^[RVZ]-?\d+$/.test(l) || /^K[A-Z]-?\d{1,4}$/.test(l) || l.startsWith('KOLI')) return 'Kolian';

  // 5. Blok F: TIKTOK, SHOPEE, STUDIO, IGLIVE
  if (/^(TIKTOK|SHOPEE|STUDIO|IGLIVE)$/.test(l) || l.includes('BLOK F') || l.includes('SHOPEE') || l.includes('TIKTOK') || l.includes('STUDIO') || l.includes('IGLIVE') || l.includes('IG LIVE')) return 'Blok F';

  // 5B. OnProgress (Virtual Stock): NEW001-NEW999, BIS001-BIS999
  if (/^(NEW|BIS)\d{3}$/.test(l)) return 'OnProgress';

  // 6. Perbaikan: CC... (Cuci), PMK... (Permak), DF... (Defect), SORTIR (Sortir)
  if (l === 'SORTIR' || /^(CC|PMK|DF)-?\d*$/.test(l) || /^ST-?\d+$/.test(l) || l.includes('PERBAIKAN') || l.includes('CUCI') || l.includes('PERMAK') || l.includes('DEFECT') || l.includes('SORTIR')) return 'Perbaikan';

  // 6B. Dynamic Zones registered via Setup Area & Kapasitas (prefix + digits or static locations, open range fallback)
  if (dynamicRackZonePatterns.length > 0) {
    for (let i = 0; i < dynamicRackZonePatterns.length; i++) {
      const pattern = dynamicRackZonePatterns[i];
      if (matchZonePattern(l, pattern)) {
        return pattern.area || 'Warehouse';
      }
      if (pattern.prefix && l.startsWith(pattern.prefix)) {
        const rest = l.slice(pattern.prefix.length);
        if (/^-?\d{1,4}$/.test(rest)) {
          return pattern.area || 'Warehouse';
        }
      }
    }
  }

  // 7. Any location string not fitting the above patterns (including literal "Warehouse", "-", etc.) MUST be flagged as an anomaly
  return 'Anomali';
}

/**
 * Clean display suffixes such as "A013 (5 pcs)" -> "A013" before evaluating rack area/priority
 */
function stripLocationQtySuffix(raw: string): string {
  return String(raw || '')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .trim();
}

/**
 * Resolve any raw location string (including compound comma-separated picking strings like "C093, R070, R071")
 * down to a single clean highest-priority rack code so log_produk & stok_real_fisik never receive multi-location anomalies.
 */
export function isNoRackLocationToken(lokasi?: string | null): boolean {
  const clean = stripLocationQtySuffix(String(lokasi || '')).trim().toUpperCase();
  if (!clean) return true;
  return (
    clean === '-' ||
    clean === '--' ||
    clean === 'NONE' ||
    clean === 'DEFAULT' ||
    clean === 'NULL' ||
    clean === 'UNDEFINED' ||
    clean === 'UNKNOWN' ||
    clean === 'BELUM ADA RAK' ||
    clean === 'TANPA LOKASI' ||
    clean === 'KOSONG' ||
    clean === 'WAREHOUSE' ||
    clean === 'A-01'
  );
}

export function resolvePrimarySingleLocation(lokasi: string, area?: string): string {
  const raw = String(lokasi || '').trim();
  if (!raw) return '';

  const tokens = raw
    .split(/[,/;\n|]+/)
    .map((t) => stripLocationQtySuffix(t).trim().toUpperCase())
    .filter((t) => t && !isNoRackLocationToken(t));

  if (tokens.length === 0) return '';
  if (tokens.length === 1) return normalizeLokasi(tokens[0]);

  const sorted = [...tokens].sort((a, b) => {
    const pA = getPickingPriority(a, area);
    const pB = getPickingPriority(b, area);
    return pA - pB;
  });
  return normalizeLokasi(sorted[0]);
}

/**
 * Check if a given location & area belongs to the warehouse area (for picking & fulfillment)
 */
export function getPickingPriority(lokasi: string, area?: string): number {
  const raw = String(lokasi || '').trim();
  if (!raw) return 5;

  if (/[,/;\n|]/.test(raw)) {
    const tokens = raw
      .split(/[,/;\n|]+/)
      .map((t) => stripLocationQtySuffix(t))
      .filter(Boolean);
    if (tokens.length > 0) {
      let best = 6;
      for (const tok of tokens) {
        const p = getPickingPriority(tok, area);
        if (p < best) best = p;
      }
      return best;
    }
  }

  const cleanLok = stripLocationQtySuffix(raw);
  const locArea = getAreaFromLokasi(cleanLok, area);
  if (locArea === 'Anomali') return 5;
  if (locArea === 'Staging') return 6;

  // Dynamic Area Rules configured via Setup Area & Lokasi take precedence
  const dynRule = getRegisteredAreaRule(locArea);
  if (dynRule) {
    return dynRule.pickingPriority;
  }

  if (locArea === 'Warehouse' || locArea === 'Warehouse 2' || locArea === 'Aksesoris' || locArea === 'Transit') return 1;
  if (locArea === 'Kolian' || locArea === 'Koli') return 2;
  if (locArea === 'Blok F') return 3;
  if (locArea === 'OnProgress') return 4;
  if (locArea === 'Sortir') return 5;
  if (locArea === 'Perbaikan') return 6;
  return 5; // Anomali / Unknown
}

/**
 * Check if a given location & area belongs to the warehouse area (for picking & fulfillment)
 */
export function isWarehouseLocation(lokasi: string, area?: string): boolean {
  if (!lokasi) return false;
  const lok = stripLocationQtySuffix(String(lokasi || '')).toUpperCase();
  if (
    !lok ||
    lok === '-' ||
    lok === '--' ||
    lok === 'NONE' ||
    lok === 'DEFAULT' ||
    lok === 'NULL' ||
    lok === 'UNDEFINED' ||
    lok === 'UNKNOWN' ||
    lok === 'BELUM ADA RAK' ||
    lok === 'KOSONG'
  ) {
    return false;
  }

  const locArea = getAreaFromLokasi(lok, area);
  if (locArea === 'Perbaikan' || locArea === 'Anomali' || locArea === 'Sortir' || locArea === 'Staging') {
    return false;
  }
  const priority = getPickingPriority(lok, area);
  // Recommend for picking if Priority is 1..4 (DO NOT PICK areas use priority 6)
  return priority <= 4;
}

/**
 * Narrower picking eligibility for Pengecekan Surat Jalan (DistribusiPickingModal).
 * Prioritizes Warehouse/Aksesoris/Transit (priority 1) and Kolian (priority 2), plus virtual OnProgress markers
 * and any custom area configured with eligibleForPengecekanSJ = true.
 */
export function isPickingEligibleForPengecekan(lokasi: string, area?: string): boolean {
  if (!lokasi) return false;
  const lok = stripLocationQtySuffix(String(lokasi || '')).toUpperCase();
  if (!lok || lok === '-' || lok === '--' || lok === 'NONE' || lok === 'DEFAULT' ||
      lok === 'NULL' || lok === 'UNDEFINED' || lok === 'UNKNOWN' ||
      lok === 'BELUM ADA RAK' || lok === 'KOSONG') {
    return false;
  }
  const locArea = getAreaFromLokasi(lok, area);
  if (locArea === 'Perbaikan' || locArea === 'Anomali' || locArea === 'Sortir' || locArea === 'Staging') return false;

  const dynRule = getRegisteredAreaRule(locArea);
  if (dynRule) {
    return dynRule.eligibleForPengecekanSJ && dynRule.pickingPriority <= 4;
  }

  const priority = getPickingPriority(lok, area);
  // Priority 1 = Warehouse/Aksesoris/Transit, Priority 2 = Kolian, or OnProgress (virtual stock marker)
  return priority <= 2 || locArea === 'OnProgress';
}

/**
 * Helper to fetch with timeout to prevent hanging connections
 */
async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

/**
 * Direct REST fetcher with automatic retry, timeout protection, and failover
 */
export async function supabaseFetch<T = unknown>(
  table: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  payload?: unknown,
  queryParams = '',
  preferRepresentation = false
): Promise<T> {
  let { url, key } = getStoredSupabaseConfig();
  
  const buildRequest = (targetUrl: string, targetKey: string) => {
    const endpoint = `${targetUrl}/rest/v1/${table}${queryParams ? '?' + queryParams : ''}`;
    const headers: Record<string, string> = {
      apikey: targetKey,
      Authorization: `Bearer ${targetKey}`,
      'Content-Type': 'application/json',
    };

    if (method === 'POST' || method === 'PATCH' || method === 'DELETE') {
      if (queryParams && queryParams.includes('on_conflict')) {
        headers['Prefer'] = preferRepresentation
          ? 'return=representation,resolution=merge-duplicates'
          : 'return=minimal,resolution=merge-duplicates';
      } else {
        headers['Prefer'] = preferRepresentation ? 'return=representation' : 'return=minimal';
      }
    }
    return { endpoint, headers };
  };

  let { endpoint, headers } = buildRequest(url, key);
  let response: Response | null = null;
  let lastError: any = null;

  // Try executing the request with timeout & 1 retry on network failure
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await fetchWithTimeout(endpoint, {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined,
      }, 12000);
      break; // Success!
    } catch (err: any) {
      lastError = err;
      // If error is network error ("Failed to fetch") or timeout:
      // If we are currently using a custom or non-default URL, immediately failover to verified default Supabase
      if (url !== DEFAULT_SUPABASE_URL) {
        console.warn(`Supabase fetch failed on custom URL (${url}), failing over to default Supabase...`);
        url = DEFAULT_SUPABASE_URL;
        key = DEFAULT_SUPABASE_ANON_KEY;
        const req = buildRequest(url, key);
        endpoint = req.endpoint;
        headers = req.headers;
        // Clean up invalid custom config
        if (typeof window !== 'undefined' && window.localStorage) {
          try {
            localStorage.removeItem('wms_supabase_is_custom');
            localStorage.setItem('wms_supabase_url', DEFAULT_SUPABASE_URL);
            localStorage.setItem('wms_supabase_key', DEFAULT_SUPABASE_ANON_KEY);
          } catch {}
        }
        continue;
      }
      
      // If GET request, wait briefly (200ms) before 2nd attempt
      if (method === 'GET' && attempt === 0) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      break;
    }
  }

  if (!response) {
    // If it's a GET request and REST fetch failed completely, attempt fallback to Supabase JS Client
    // ONLY when there are no row-filtering predicates in queryParams (otherwise returning unfiltered rows[0] corrupts callers!)
    const hasRowFilter =
      Boolean(queryParams) &&
      (queryParams.includes('=eq.') ||
        queryParams.includes('or=') ||
        queryParams.includes('=in.') ||
        queryParams.includes('=like.') ||
        queryParams.includes('=ilike.'));
    if (method === 'GET' && !hasRowFilter) {
      try {
        const client = getSupabaseClient();
        const { data, error } = await client.from(table).select('*').limit(1000);
        if (!error && data !== null) {
          return data as unknown as T;
        }
      } catch {}
    }
    throw lastError || new Error('Network request to Supabase failed');
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Supabase Error (${response.status}): ${errorText}`);
  }

  if (response.status === 204) {
    return null as T;
  }
  const text = await response.text();
  if (!text || text.trim() === '') {
    return null as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return null as T;
  }
}

/**
 * Fetch ALL rows of a GET query by paging with limit/offset.
 * Supabase/PostgREST caps each response at 1000 rows (max-rows), so a single
 * `limit=2000` request is silently truncated. Query MUST include a stable `order`.
 */
export async function supabaseFetchAllPages<T = unknown>(
  table: string,
  queryParams: string,
  maxRows = 100000,
  pageSize = 1000,
  concurrency = 4
): Promise<T[]> {
  const out: T[] = [];
  let offset = 0;
  let done = false;
  while (!done && offset < maxRows) {
    const offsets: number[] = [];
    for (let i = 0; i < concurrency && offset + i * pageSize < maxRows; i++) {
      offsets.push(offset + i * pageSize);
    }
    const pages = await Promise.all(
      offsets.map((o) =>
        supabaseFetch<T[]>(table, 'GET', null, `${queryParams}&limit=${pageSize}&offset=${o}`)
      )
    );
    for (const page of pages) {
      if (!Array.isArray(page)) { done = true; break; }
      out.push(...page);
      if (page.length < pageSize) { done = true; break; }
    }
    offset += concurrency * pageSize;
  }
  return out;
}

/**
 * Lightweight PostgREST watermark probe (~150 bytes): fetches only the latest row's
 * marker column (`updated_at` or `id`) plus exact row count via `Prefer: count=exact`.
 */
export async function fetchSupabaseWatermark(
  table: string,
  orderCol = 'updated_at',
  extraFilter = ''
): Promise<{ latestMarker: string; totalCount: number } | null> {
  try {
    const { url, key } = getStoredSupabaseConfig();
    const filterPart = extraFilter ? `${extraFilter}&` : '';
    const endpoint = `${url}/rest/v1/${table}?select=${encodeURIComponent(orderCol)}&${filterPart}order=${encodeURIComponent(orderCol)}.desc&limit=1`;
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          Prefer: 'count=exact',
        },
      },
      8000
    );
    if (!res.ok) return null;
    const contentRange = res.headers.get('content-range') || '';
    const totalPart = contentRange.split('/')[1];
    const parsedTotal = Number(totalPart);
    const totalCount = Number.isFinite(parsedTotal) ? parsedTotal : -1;
    const rows = (await res.json().catch(() => [])) as Array<Record<string, unknown>>;
    const rawMarker = Array.isArray(rows) && rows[0] ? rows[0][orderCol] : '';
    const latestMarker = rawMarker !== undefined && rawMarker !== null ? String(rawMarker) : '';
    return { latestMarker, totalCount };
  } catch {
    return null;
  }
}

/**
 * =========================================================================
 * SCHEMA SQL DEFINITIONS & GENERATOR FOR SUPABASE
 * Jika table belum ada di database Supabase user, sistem menyediakan DDL Script
 * =========================================================================
 */
export const SUPABASE_DATABASE_SCHEMA_SQL = `
-- ============================================================
-- WMS CHOCOCHIPS SMART SYSTEM - SUPABASE DATABASE DDL SCHEMA
-- ============================================================

-- 1. TABEL MASTER USERS & ROLE AKSES
CREATE TABLE IF NOT EXISTS public.wms_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE NOT NULL,
  name TEXT,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Operator', -- 'All', 'Produk', 'Fulfillment', 'Peminjaman', 'Operator'
  permissions JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Insert Default Super Admin User jika belum ada
INSERT INTO public.wms_users (username, password, role)
VALUES ('admin', 'admin123', 'All'),
       ('operator', '123456', 'Operator')
ON CONFLICT (username) DO NOTHING;

-- 2. TABEL MASTER PRODUK
CREATE TABLE IF NOT EXISTS public.master_produk (
  sku TEXT PRIMARY KEY,
  nama_produk TEXT NOT NULL,
  kategori TEXT DEFAULT 'Apparel',
  size TEXT DEFAULT 'Default',
  price NUMERIC DEFAULT 0,
  dealpos_channels JSONB DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. TABEL LOG PRODUK (IN / OUT / ADJ_IN / ADJ_OUT)
CREATE TABLE IF NOT EXISTS public.log_produk (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL, -- 'IN', 'OUT', 'ADJ_IN', 'ADJ_OUT'
  invoice TEXT NOT NULL,
  sku TEXT NOT NULL,
  nama_produk TEXT NOT NULL,
  size TEXT DEFAULT '-',
  area TEXT DEFAULT 'Warehouse',
  lokasi TEXT NOT NULL,
  qty NUMERIC DEFAULT 1,
  operator TEXT NOT NULL,
  keterangan TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. TABEL STOCK OPNAME & ADJUSTMENT QUEUE
CREATE TABLE IF NOT EXISTS public.stock_opname_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sesi_id TEXT NOT NULL,
  tanggal TIMESTAMPTZ DEFAULT now(),
  sku TEXT NOT NULL,
  nama_produk TEXT NOT NULL,
  size TEXT DEFAULT '-',
  lokasi TEXT NOT NULL,
  area TEXT DEFAULT 'Warehouse',
  qty_sistem NUMERIC DEFAULT 0,
  qty_fisik NUMERIC DEFAULT 0,
  selisih NUMERIC DEFAULT 0,
  status TEXT DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'REJECTED'
  jenis TEXT DEFAULT 'Opname', -- 'Opname', 'Manual'
  alasan TEXT DEFAULT '',
  operator TEXT NOT NULL,
  invoice TEXT NOT NULL,
  approved_by TEXT,
  tanggal_approve TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. TABEL PENERIMAAN PRODUKSI & KEDATANGAN BARANG
CREATE TABLE IF NOT EXISTS public.penerimaan_produksi (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tanggal_penerimaan DATE NOT NULL DEFAULT CURRENT_DATE,
  kategori TEXT NOT NULL DEFAULT 'Lokal CMT', -- 'Lokal CMT', 'Kargo'
  no_surat_jalan TEXT NOT NULL,
  kode_produksi TEXT NOT NULL,
  warna TEXT DEFAULT '',
  size TEXT DEFAULT 'Default',
  qty NUMERIC DEFAULT 1,
  qty_nota NUMERIC DEFAULT NULL,
  foto_url TEXT DEFAULT '',
  keterangan TEXT DEFAULT '',
  operator TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.penerimaan_produksi ADD COLUMN IF NOT EXISTS qty_nota NUMERIC DEFAULT NULL;

-- 5b. TABEL ANTRIAN HITUNG ULANG PRODUKSI (MULTI-USER CLOUD SYNC)
CREATE TABLE IF NOT EXISTS public.penerimaan_recount_queue (
  kode_produksi TEXT PRIMARY KEY,
  catatan_petunjuk TEXT DEFAULT '',
  added_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 6. TABEL FULFILLMENT PICKING LIST
CREATE TABLE IF NOT EXISTS public.picking_list (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_picking TEXT DEFAULT '',
  no_sj TEXT NOT NULL,
  tanggal TEXT DEFAULT '',
  tujuan TEXT DEFAULT 'Marketplace',
  sku TEXT NOT NULL,
  nama_produk TEXT NOT NULL,
  qty_req NUMERIC DEFAULT 0,
  qty_picked NUMERIC DEFAULT 0,
  lokasi TEXT DEFAULT '-',
  status TEXT DEFAULT 'PENDING', -- 'PENDING', 'TERCETAK', 'SELESAI'
  picker_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 6b. TABEL TUGAS PUTAWAY GUDANG (TRANSIT X & KOLIAN R/V/Z)
CREATE TABLE IF NOT EXISTS public.putaway_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_putaway TEXT UNIQUE NOT NULL,
  source_locations JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_area TEXT DEFAULT 'Transit',
  status TEXT NOT NULL DEFAULT 'AKTIF',
  created_by TEXT NOT NULL,
  active_operators JSONB NOT NULL DEFAULT '[]'::jsonb,
  completed_by TEXT DEFAULT '',
  safe_cap_percent NUMERIC DEFAULT 75,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  catatan TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- 7. TABEL PEMINJAMAN SEMENTARA (SPS)
CREATE TABLE IF NOT EXISTS public.peminjaman (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  no_peminjaman TEXT NOT NULL,
  pic TEXT NOT NULL,
  keperluan TEXT NOT NULL,
  tanggal_pinjam DATE NOT NULL DEFAULT CURRENT_DATE,
  sku TEXT NOT NULL,
  nama_produk TEXT NOT NULL,
  size TEXT DEFAULT '-',
  qty NUMERIC DEFAULT 1,
  lokasi TEXT DEFAULT '-',
  status TEXT DEFAULT 'Dipinjam', -- 'Dipinjam', 'Dikembalikan'
  operator TEXT NOT NULL,
  tanggal_kembali DATE,
  keterangan TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 8. TABEL PENGELOLAAN REJECT, CUCI, PERMAK & DEFECT
CREATE TABLE IF NOT EXISTS public.perbaikan_tickets (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  ticket_no TEXT UNIQUE NOT NULL,
  tanggal TIMESTAMPTZ DEFAULT now(),
  sku TEXT NOT NULL,
  nama_produk TEXT NOT NULL,
  size TEXT DEFAULT '-',
  qty NUMERIC DEFAULT 1,
  lokasi_asal TEXT DEFAULT 'Warehouse',
  lokasi_sekarang TEXT DEFAULT 'PERBAIKAN-01',
  is_already_in_repair BOOLEAN DEFAULT false,
  sumber_barang TEXT DEFAULT 'Gudang',
  kategori_rusak TEXT NOT NULL,
  detail_kerusakan TEXT DEFAULT '',
  foto_urls JSONB DEFAULT '[]'::jsonb,
  foto_sesudah JSONB DEFAULT '[]'::jsonb,
  tahap TEXT DEFAULT 'REJECT',
  status_pengerjaan TEXT DEFAULT 'PENDING',
  qc_pic TEXT,
  qc_tanggal TIMESTAMPTZ,
  qc_catatan TEXT DEFAULT '',
  petugas_reparasi TEXT,
  reparasi_mulai TIMESTAMPTZ,
  reparasi_selesai TIMESTAMPTZ,
  reparasi_catatan TEXT DEFAULT '',
  biaya_reparasi NUMERIC DEFAULT 0,
  acc_harga_defect NUMERIC DEFAULT 0,
  acc_harga_by TEXT,
  acc_harga_tanggal TIMESTAMPTZ,
  acc_harga_catatan TEXT DEFAULT '',
  operator_input TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 9. TABEL LAPORAN QUALITY CONTROL (QC)
CREATE TABLE IF NOT EXISTS public.qc_reports (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  report_no TEXT UNIQUE NOT NULL,
  tanggal TIMESTAMPTZ DEFAULT now(),
  tipe_identifikasi TEXT DEFAULT 'sku',
  sku TEXT NOT NULL,
  nama_produk TEXT NOT NULL,
  kode_produksi TEXT DEFAULT '',
  warna TEXT DEFAULT '',
  size TEXT DEFAULT '-',
  sumber_batch TEXT DEFAULT 'Penerimaan CMT',
  status TEXT NOT NULL DEFAULT 'OKE',
  qty_diperiksa NUMERIC DEFAULT 1,
  qty_oke NUMERIC DEFAULT 1,
  qty_reject NUMERIC DEFAULT 0,
  kategori_rusak TEXT DEFAULT '',
  detail_kerusakan TEXT DEFAULT '',
  lokasi_barang TEXT DEFAULT '',
  target_penanganan TEXT DEFAULT 'REJECT',
  foto_urls JSONB DEFAULT '[]'::jsonb,
  gdrive_link TEXT DEFAULT '',
  catatan TEXT DEFAULT '',
  pic_qc TEXT NOT NULL,
  perbaikan_ticket_no TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes QC
CREATE INDEX IF NOT EXISTS idx_qc_report_no ON public.qc_reports(report_no);
CREATE INDEX IF NOT EXISTS idx_qc_sku ON public.qc_reports(sku);
CREATE INDEX IF NOT EXISTS idx_qc_status ON public.qc_reports(status);
CREATE INDEX IF NOT EXISTS idx_qc_tanggal ON public.qc_reports(tanggal);

-- Pastikan kolom qc_report_no tersedia pada perbaikan_tickets
ALTER TABLE public.perbaikan_tickets ADD COLUMN IF NOT EXISTS qc_report_no TEXT;

-- 10. VIEW REALTIME STOK OTOMATIS (SISA STOK = IN - OUT)
CREATE OR REPLACE VIEW public.stok_real_fisik AS
SELECT 
  lp.sku,
  lp.lokasi,
  lp.area,
  COALESCE(m.nama_produk, MAX(lp.nama_produk)) as nama_produk,
  COALESCE(m.size, MAX(lp.size)) as size,
  SUM(
    CASE 
      WHEN lp.type IN ('IN', 'ADJ_IN') THEN lp.qty
      WHEN lp.type IN ('OUT', 'ADJ_OUT') THEN -lp.qty
      ELSE 0
    END
  ) as sisa_stok,
  MAX(lp.created_at) as updated_at
FROM public.log_produk lp
LEFT JOIN public.master_produk m ON m.sku = lp.sku
GROUP BY lp.sku, lp.lokasi, lp.area, m.nama_produk, m.size
HAVING SUM(
  CASE 
    WHEN lp.type IN ('IN', 'ADJ_IN') THEN lp.qty
    WHEN lp.type IN ('OUT', 'ADJ_OUT') THEN -lp.qty
    ELSE 0
  END
) != 0;

-- RLS Permissions (Open Anon for WMS Applet)
ALTER TABLE public.wms_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_produk ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_produk ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_opname_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penerimaan_produksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.picking_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.putaway_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.peminjaman ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perbaikan_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qc_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penerimaan_recount_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public all access" ON public.wms_users FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.master_produk FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.log_produk FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.stock_opname_queue FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.penerimaan_produksi FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.penerimaan_recount_queue FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.picking_list FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.putaway_tasks FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.peminjaman FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.perbaikan_tickets FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.qc_reports FOR ALL USING (true);

-- Realtime publication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'qc_reports'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.qc_reports;
    EXCEPTION WHEN duplicate_object THEN NULL;
              WHEN OTHERS THEN NULL;
    END;
  END IF;
END $$;

-- 11. TABEL PROYEK WMS (wms_projects)
CREATE TABLE IF NOT EXISTS public.wms_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT DEFAULT 'in_progress',
  priority TEXT DEFAULT 'medium',
  category TEXT DEFAULT 'Infrastruktur',
  pic TEXT DEFAULT '',
  start_date DATE,
  deadline DATE,
  progress INTEGER DEFAULT 0,
  tasks JSONB DEFAULT '[]'::jsonb,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 12. TABEL AGENDA & KALENDER (wms_agenda)
CREATE TABLE IF NOT EXISTS public.wms_agenda (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  start_date DATE NOT NULL,
  end_date DATE,
  is_all_day BOOLEAN DEFAULT false,
  start_time TEXT DEFAULT '',
  end_time TEXT DEFAULT '',
  category TEXT DEFAULT 'umum',
  color TEXT,
  location TEXT DEFAULT '',
  pic TEXT DEFAULT '',
  project_id UUID,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.wms_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wms_agenda ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow public all access" ON public.wms_projects FOR ALL USING (true);
CREATE POLICY "Allow public all access" ON public.wms_agenda FOR ALL USING (true);
`;



export const AGENDA_PROJECT_SUPABASE_DDL_SQL = `
-- TABEL CETAK LABEL / ADDRESS BOOK
CREATE TABLE IF NOT EXISTS public.address_book (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama_penerima TEXT NOT NULL,
  no_telp TEXT,
  alamat TEXT,
  keterangan TEXT,
  jasa_kirim TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- TABEL MANUAL SHIPMENT / PESANAN MANUAL
CREATE TABLE IF NOT EXISTS public.manual_shipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  no_pesanan TEXT UNIQUE NOT NULL,
  no_resi TEXT,
  nama_penerima TEXT NOT NULL,
  no_telp TEXT,
  alamat TEXT,
  keterangan TEXT,
  jasa_kirim TEXT,
  status TEXT DEFAULT 'Pending',
  tanggal_scan TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- TABEL OUTLET CONFIG
CREATE TABLE IF NOT EXISTS public.outlet_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  fulfillment TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.address_book ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manual_shipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outlet_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public all access address_book" ON public.address_book FOR ALL USING (true);
CREATE POLICY "Allow public all access manual_shipment" ON public.manual_shipment FOR ALL USING (true);
CREATE POLICY "Allow public all access outlet_config" ON public.outlet_config FOR ALL USING (true);

-- ============================================================
-- DDL SCRIPT: TABEL AGENDA & PROYEK WMS UNTUK SUPABASE
-- Jalankan skrip ini di menu SQL Editor di dashboard Supabase Anda
-- ============================================================

CREATE TABLE IF NOT EXISTS public.wms_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT DEFAULT 'in_progress' CHECK (status IN ('planned', 'in_progress', 'review', 'completed', 'on_hold')),
  priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  category TEXT DEFAULT 'Infrastruktur',
  pic TEXT DEFAULT '',
  start_date DATE,
  deadline DATE,
  progress INTEGER DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  tasks JSONB DEFAULT '[]'::jsonb,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wms_projects_status ON public.wms_projects(status);
CREATE INDEX IF NOT EXISTS idx_wms_projects_deadline ON public.wms_projects(deadline);

CREATE TABLE IF NOT EXISTS public.wms_agenda (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  start_date DATE NOT NULL,
  end_date DATE,
  is_all_day BOOLEAN DEFAULT false,
  start_time TEXT DEFAULT '',
  end_time TEXT DEFAULT '',
  category TEXT DEFAULT 'umum',
  color TEXT,
  location TEXT DEFAULT '',
  pic TEXT DEFAULT '',
  project_id UUID REFERENCES public.wms_projects(id) ON DELETE SET NULL,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Drop old check constraint if exists
ALTER TABLE public.wms_agenda DROP CONSTRAINT IF EXISTS wms_agenda_category_check;
ALTER TABLE public.wms_agenda ADD COLUMN IF NOT EXISTS color TEXT;

CREATE INDEX IF NOT EXISTS idx_wms_agenda_start_date ON public.wms_agenda(start_date);
CREATE INDEX IF NOT EXISTS idx_wms_agenda_category ON public.wms_agenda(category);

-- 3. TABEL CATATAN & STICKY NOTES (wms_notes)
CREATE TABLE IF NOT EXISTS public.wms_notes (
  id TEXT PRIMARY KEY,
  title TEXT DEFAULT '',
  content TEXT NOT NULL,
  color TEXT DEFAULT 'yellow',
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wms_notes_created_at ON public.wms_notes(created_at DESC);

ALTER TABLE public.wms_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wms_agenda ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wms_notes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'wms_projects' AND policyname = 'Allow public all access wms_projects') THEN
    CREATE POLICY "Allow public all access wms_projects" ON public.wms_projects FOR ALL USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'wms_agenda' AND policyname = 'Allow public all access wms_agenda') THEN
    CREATE POLICY "Allow public all access wms_agenda" ON public.wms_agenda FOR ALL USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'wms_notes' AND policyname = 'Allow public all access wms_notes') THEN
    CREATE POLICY "Allow public all access wms_notes" ON public.wms_notes FOR ALL USING (true);
  END IF;
END $$;
`;

export const QC_REPORTS_SUPABASE_DDL_SQL = `
-- ============================================================
-- DDL SCRIPT: TABEL LAPORAN QUALITY CONTROL (QC) UNTUK SUPABASE
-- Jalankan skrip ini di menu SQL Editor di dashboard Supabase Anda
-- ============================================================

CREATE TABLE IF NOT EXISTS public.qc_reports (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  report_no TEXT UNIQUE NOT NULL,
  tanggal TIMESTAMPTZ DEFAULT now(),
  tipe_identifikasi TEXT DEFAULT 'sku',
  sku TEXT NOT NULL,
  nama_produk TEXT NOT NULL,
  kode_produksi TEXT DEFAULT '',
  warna TEXT DEFAULT '',
  size TEXT DEFAULT '-',
  sumber_batch TEXT DEFAULT 'Penerimaan CMT',
  status TEXT NOT NULL DEFAULT 'OKE',
  qty_diperiksa NUMERIC DEFAULT 1,
  qty_oke NUMERIC DEFAULT 1,
  qty_reject NUMERIC DEFAULT 0,
  kategori_rusak TEXT DEFAULT '',
  detail_kerusakan TEXT DEFAULT '',
  lokasi_barang TEXT DEFAULT '',
  target_penanganan TEXT DEFAULT 'REJECT',
  foto_urls JSONB DEFAULT '[]'::jsonb,
  gdrive_link TEXT DEFAULT '',
  catatan TEXT DEFAULT '',
  pic_qc TEXT NOT NULL,
  perbaikan_ticket_no TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Indeks Pencarian Cepat
CREATE INDEX IF NOT EXISTS idx_qc_report_no ON public.qc_reports(report_no);
CREATE INDEX IF NOT EXISTS idx_qc_sku ON public.qc_reports(sku);
CREATE INDEX IF NOT EXISTS idx_qc_status ON public.qc_reports(status);
CREATE INDEX IF NOT EXISTS idx_qc_tanggal ON public.qc_reports(tanggal);

-- RLS Policy (Izinkan akses seluruh pengguna/role WMS)
ALTER TABLE public.qc_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access" ON public.qc_reports;
CREATE POLICY "Allow public all access" ON public.qc_reports FOR ALL USING (true);

-- Realtime Publication (Aman dieksekusi berulang kali tanpa error 42710)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' 
      AND schemaname = 'public' 
      AND tablename = 'qc_reports'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.qc_reports;
    EXCEPTION 
      WHEN duplicate_object THEN NULL;
      WHEN OTHERS THEN NULL;
    END;
  END IF;
END $$;

-- Dukungan Relasi ke Tabel Perbaikan & Reject
ALTER TABLE public.perbaikan_tickets ADD COLUMN IF NOT EXISTS qc_report_no TEXT;
`;

/**
 * Fetch real-time system stock for locations
 */
export async function fetchStockForLocations(locations: string[]): Promise<StockRealtimeItem[]> {
  if (!locations.length) return [];
  const cleanLocs = Array.from(new Set(locations.map((l) => l.trim().toUpperCase()).filter(Boolean)));
  if (cleanLocs.length === 0) return [];
  const cleanLocSet = new Set(cleanLocs);

  // 1. Check in-memory cache first (0 network egress)
  if (memoryStokFisikCache && memoryStokFisikCache.length > 0) {
    const matched = memoryStokFisikCache.filter(r => cleanLocSet.has((r.lokasi || '').toUpperCase()));
    if (matched.length > 0) return matched;
  }

  // 2. Check local IndexedDB cache (0 network egress)
  try {
    const localStocks = await getAllInventoryStocksFromLocalDb();
    if (localStocks && localStocks.length > 0) {
      if (!memoryStokFisikCache || memoryStokFisikCache.length === 0) {
        memoryStokFisikCache = localStocks;
        memoryStokFisikLastFetch = Date.now();
      }
      const matched = localStocks.filter(r => cleanLocSet.has((r.lokasi || '').toUpperCase()));
      if (matched.length > 0) return matched;
    }
  } catch {}

  // 3. Fallback to Supabase PostgREST for ONLY the requested locations (avoids downloading 50,000 rows!)
  try {
    const locParam = cleanLocs.map(l => `"${encodeURIComponent(l)}"`).join(',');
    const rows = await supabaseFetch<StockRealtimeItem[]>(
      'stok_real_fisik',
      'GET',
      null,
      `lokasi=in.(${locParam})&sisa_stok=neq.0&select=sku,nama_produk,size,lokasi,area,sisa_stok,updated_at`
    );
    if (Array.isArray(rows) && rows.length > 0) return rows;
  } catch (err) {
    console.warn('Error fetching realtime stock from Supabase for locations:', err);
  }

  return [];
}

const STOCK_FOR_SKUS_TTL_MS = 15_000;
const stockForSkusShortCache = new Map<string, { ts: number; rows: StockRealtimeItem[] }>();
const inflightStockForSkusMap = new Map<string, Promise<StockRealtimeItem[]>>();

export function clearStockForSkusCache(): void {
  stockForSkusShortCache.clear();
}

/**
 * Fetch real-time system stock by SKUs across all warehouse locations.
 * Always prioritizes live Supabase `stok_real_fisik` so Picking Lists never show stale/purged racks
 * (e.g. A009 instead of A013) or miss newly stocked Kolian (R, V, Z) racks.
 * Guarded by 15s short-TTL cache + in-flight deduplication + change-gated catalog dispatch
 * to prevent PostgREST egress amplification.
 */
export async function fetchStockForSkus(
  skus: string[],
  options?: { forceRefresh?: boolean; emitStockDelta?: boolean }
): Promise<StockRealtimeItem[]> {
  if (!skus || !skus.length) return [];
  const cleanSkus = Array.from(new Set(skus.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))).sort();
  if (cleanSkus.length === 0) return [];

  const forceRefresh = Boolean(options?.forceRefresh);
  const cacheKey = cleanSkus.join('|');
  if (!forceRefresh) {
    const cached = stockForSkusShortCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < STOCK_FOR_SKUS_TTL_MS) {
      return cached.rows.slice();
    }

    const inflight = inflightStockForSkusMap.get(cacheKey);
    if (inflight) {
      return inflight.then((rows) => rows.slice());
    }
  }

  const task = (async (): Promise<StockRealtimeItem[]> => {
    const cleanSkuSet = new Set(cleanSkus);
    const matchedItems: StockRealtimeItem[] = [];
    const fetchedOnlineSkus = new Set<string>();

    // 1. Authoritative Live Fetch from Supabase PostgREST `stok_real_fisik` in chunks
    const CHUNK_SIZE = 80;
    for (let i = 0; i < cleanSkus.length; i += CHUNK_SIZE) {
      const chunk = cleanSkus.slice(i, i + CHUNK_SIZE);
      const formattedSkus = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
      const queryParams = `sku=in.(${encodeURIComponent(formattedSkus)})&select=sku,nama_produk,size,lokasi,area,sisa_stok,updated_at`;

      try {
        const rows = await supabaseFetch<StockRealtimeItem[]>(
          'stok_real_fisik',
          'GET',
          null,
          queryParams
        );
        if (Array.isArray(rows)) {
          chunk.forEach((s) => fetchedOnlineSkus.add(s));
          rows.forEach((r) => {
            const clean = String(r.sku || '').trim().toUpperCase();
            const lok = String(r.lokasi || '').trim();
            if (cleanSkuSet.has(clean) && lok && lok !== '-' && lok !== 'KOSONG') {
              matchedItems.push({
                ...r,
                sku: clean,
                lokasi: lok,
                area: getAreaFromLokasi(lok, r.area),
                sisa_stok: Number(r.sisa_stok) || 0,
              });
            }
          });
        }
      } catch (err) {
        console.warn('Error fetching live realtime stock chunk by SKUs from Supabase:', err);
      }
    }

    // Update in-memory cache AND self-heal IndexedDB ONLY when locations or physical stock actually changed
    if (fetchedOnlineSkus.size > 0) {
      const activeMatchedItems = matchedItems.filter((r) => (Number(r.sisa_stok) || 0) !== 0);
      const physicalMutatedSkus = patchMemoryStokFisikCacheWithDiff(
        Array.from(fetchedOnlineSkus),
        activeMatchedItems
      );

      const onlineSkuList = Array.from(fetchedOnlineSkus);
      let productMutatedSkus: string[] = [];

      // Update memoryProductCache in-place for fetchedOnlineSkus and detect real diffs
      if (memoryProductCache && memoryProductCache.length > 0) {
        const stockBySku = new Map<string, StockRealtimeItem[]>();
        onlineSkuList.forEach((s) => stockBySku.set(s, []));
        activeMatchedItems.forEach((r) => {
          const clean = String(r.sku || '').trim().toUpperCase();
          if (stockBySku.has(clean)) stockBySku.get(clean)!.push(r);
        });

        const { sortLocationsByChannelStrategy } = await import('../utils/pickingAllocationEngine');
        const mutatedSkus: string[] = [];
        for (const prod of memoryProductCache) {
          const clean = String(prod.k || (prod as any).sku || '').trim().toUpperCase();
          if (!fetchedOnlineSkus.has(clean)) continue;
          const rows = stockBySku.get(clean) || [];
          const locMap = new Map<string, { lokasi: string; qty: number; area: string }>();
          rows.forEach((r) => {
            const loc = String(r.lokasi || '').trim().toUpperCase();
            const qty = Number(r.sisa_stok) || 0;
            const area = getAreaFromLokasi(loc, r.area);
            if (loc && loc !== '-' && loc !== 'KOSONG' && qty > 0 && isWarehouseLocation(loc, area)) {
              const prev = locMap.get(loc);
              if (prev) prev.qty += qty;
              else locMap.set(loc, { lokasi: loc, qty, area });
            }
          });
          const rawLocs = Array.from(locMap.values());
          const sortedPool = sortLocationsByChannelStrategy(rawLocs, 'online');
          const seenSorted = new Set(sortedPool.primaryLocs.map((l) => l.lokasi));
          const sortedLocs = [
            ...sortedPool.primaryLocs.map((l) => ({ lokasi: l.lokasi, qty: l.qty, area: l.area })),
            ...rawLocs
              .filter((l) => !seenSorted.has(l.lokasi))
              .sort((a, b) => {
                const pA = getPickingPriority(a.lokasi, a.area);
                const pB = getPickingPriority(b.lokasi, b.area);
                if (pA !== pB) return pA - pB;
                if (b.qty !== a.qty) return b.qty - a.qty;
                return a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true, sensitivity: 'base' });
              }),
          ];
          const nextLocList = sortedLocs.map((l) => ({ lokasi: l.lokasi, qty: l.qty }));
          const nextLokasi = sortedLocs.map((l) => l.lokasi).join(', ');
          const prevLokasi = String(prod.lokasi || '');
          const prevLocSig = Array.isArray(prod.locList)
            ? prod.locList
                .map((l) => (typeof l === 'string' ? `${l}:0` : `${l.lokasi}:${l.qty ?? 0}`))
                .join('|')
            : '';
          const nextLocSig = nextLocList.map((l) => `${l.lokasi}:${l.qty}`).join('|');

          if (prevLokasi !== nextLokasi || prevLocSig !== nextLocSig) {
            prod.locList = nextLocList;
            prod.lokasi = nextLokasi;
            mutatedSkus.push(clean);
          }
        }
        productMutatedSkus = mutatedSkus;
      }

      const changedSet = new Set<string>([...productMutatedSkus, ...physicalMutatedSkus]);
      if (options?.emitStockDelta) {
        onlineSkuList.forEach((s) => changedSet.add(s));
      }
      const changedSkuList = Array.from(changedSet);

      if (changedSkuList.length > 0) {
        const changedStocks = activeMatchedItems.filter((r) => changedSet.has(String(r.sku || '').trim().toUpperCase()));

        // Self-heal IndexedDB (`products` & `inventory_stocks`) ONLY for changed SKUs
        patchProductStockLocationsInLocalDb(changedSkuList, changedStocks).catch(() => {});

        // Notify App state & Inventory/Capacity store ONLY when at least one SKU actually changed
        if (typeof window !== 'undefined') {
          try {
            window.dispatchEvent(
              new CustomEvent('wms_sku_locations_patched', {
                detail: { skus: changedSkuList, stocks: changedStocks },
              })
            );
          } catch {}
        }
      }

      if (stockForSkusShortCache.size > 40) {
        stockForSkusShortCache.clear();
      }
      stockForSkusShortCache.set(cacheKey, { ts: Date.now(), rows: matchedItems });
    }

    // 2. Offline Fallback ONLY for SKUs whose live Supabase request failed
    if (fetchedOnlineSkus.size < cleanSkuSet.size) {
      const addOfflineFallback = (items: StockRealtimeItem[]) => {
        items.forEach((r) => {
          const clean = String(r.sku || '').trim().toUpperCase();
          const lok = String(r.lokasi || '').trim();
          if (cleanSkuSet.has(clean) && !fetchedOnlineSkus.has(clean) && lok && lok !== '-' && lok !== 'KOSONG') {
            matchedItems.push({
              ...r,
              sku: clean,
              lokasi: lok,
              area: getAreaFromLokasi(lok, r.area),
              sisa_stok: Number(r.sisa_stok) || 0,
            });
          }
        });
      };

      if (memoryStokFisikCache && memoryStokFisikCache.length > 0) {
        addOfflineFallback(memoryStokFisikCache);
      } else {
        try {
          const localStocks = await getAllInventoryStocksFromLocalDb();
          if (localStocks && localStocks.length > 0) {
            addOfflineFallback(localStocks);
          }
        } catch {}
      }
    }

    return matchedItems;
  })();

  inflightStockForSkusMap.set(cacheKey, task);
  try {
    const res = await task;
    return res.slice();
  } finally {
    inflightStockForSkusMap.delete(cacheKey);
  }
}

/**
 * Insert logs into log_produk table (with local fallback if offline or table missing)
 */
export async function insertLogProduk(logs: LogProdukItem[]): Promise<unknown> {
  if (!logs.length) return [];
  const normalizedLogs = logs.map((l) => ({
    ...l,
    area: getAreaFromLokasi(l.lokasi || ''),
  }));
  try {
    return await supabaseFetch('log_produk', 'POST', normalizedLogs);
  } catch (err) {
    console.warn('Direct Supabase insert failed, caching locally:', err);
    try {
      const existing = JSON.parse(localStorage.getItem('wms_offline_logs') || '[]');
      localStorage.setItem('wms_offline_logs', JSON.stringify([...existing, ...normalizedLogs]));
    } catch {}
    return normalizedLogs;
  }
}

export function isValidUUID(str?: string | null): boolean {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Insert stock opname queue records directly into Supabase
 */
export async function insertStockOpnameQueue(items: StockOpnameQueueItem[]): Promise<unknown> {
  if (!items.length) return [];

  // OPTIMIZATION: Hanya masukkan item yang benar-benar ada selisih (selisih !== 0).
  // Item yang sesuai (fisik == sistem) tidak membutuhkan adjustment approval.
  const discrepantItems = items.filter((it) => Number(it.selisih) !== 0);
  if (!discrepantItems.length) return [];

  // Sanitize payload strictly to match Supabase stock_opname_queue columns: id, sesi_id, tanggal, sku, nama_produk, size, lokasi, area, qty_sistem, qty_fisik, selisih, status, jenis, alasan, operator, invoice, approved_by, tanggal_approve
  const sanitized = discrepantItems.map((it) => ({
    id: isValidUUID(it.id) ? it.id : generateUUID(),
    sesi_id: it.sesi_id || `SESI-${Date.now()}`,
    tanggal: it.tanggal || new Date().toISOString(),
    sku: it.sku,
    nama_produk: it.nama_produk || it.sku,
    size: it.size || '-',
    lokasi: it.lokasi || 'Warehouse',
    area: getAreaFromLokasi(it.lokasi || 'Warehouse'),
    qty_sistem: Number(it.qty_sistem) || 0,
    qty_fisik: Number(it.qty_fisik) || 0,
    selisih: Number(it.selisih) || 0,
    status: it.status || 'PENDING',
    jenis: it.jenis || 'Opname',
    alasan: it.alasan || (it.keterangan ? it.keterangan : 'Opname'),
    operator: it.operator || 'Operator',
    invoice: it.invoice || `INV-${Date.now()}`,
    approved_by: it.approved_by || null,
    tanggal_approve: it.tanggal_approve || null,
  }));

  try {
    const res = await supabaseFetch('stock_opname_queue', 'POST', sanitized, 'on_conflict=id');
    return res;
  } catch (err: any) {
    console.error('Error inserting Stock Opname Queue to Supabase:', err);
    throw err;
  }
}

/**
 * Fetch latest log_produk items for real-time history inspection with automatic chunked pagination
 */
export async function fetchRecentLogs(limit = 1000): Promise<LogProdukItem[]> {
  return fetchAllLogs(limit);
}

/**
 * Fetch all log_produk items with chunked pagination to load recent records from Supabase
 */
export async function fetchAllLogs(maxRows = 2000): Promise<LogProdukItem[]> {
  const allLogs: LogProdukItem[] = [];
  const pageSize = 1000;
  let offset = 0;

  try {
    while (offset < maxRows) {
      const batchPromises = [];
      const batchSize = Math.min(2, Math.ceil((maxRows - offset) / pageSize));
      for (let i = 0; i < batchSize && offset < maxRows; i++) {
        const currentLimit = Math.min(pageSize, maxRows - offset);
        batchPromises.push(
          supabaseFetch<LogProdukItem[]>(
            'log_produk',
            'GET',
            null,
            `select=${LOG_PRODUK_SELECT_COLUMNS}&order=created_at.desc&limit=${currentLimit}&offset=${offset}`
          ).catch(() => null)
        );
        offset += currentLimit;
      }
      
      const results = await Promise.all(batchPromises);
      let breakLoop = false;
      
      for (const chunk of results) {
        if (chunk === null) continue;
        if (!Array.isArray(chunk) || chunk.length === 0) {
          breakLoop = true;
          break;
        }
        allLogs.push(...chunk);
        if (chunk.length < pageSize) {
          breakLoop = true;
          break;
        }
      }
      
      if (breakLoop) {
        break;
      }
    }
    return allLogs;
  } catch (err) {
    console.warn('Error fetching all logs from Supabase, returning partial or cached:', err);
    if (allLogs.length > 0) return allLogs;
    try {
      return JSON.parse(localStorage.getItem('wms_offline_logs') || '[]');
    } catch {
      return [];
    }
  }
}

/**
 * Fetch logs for a specific invoice number
 */
export async function fetchLogsByInvoice(invoice: string): Promise<LogProdukItem[]> {
  if (!invoice) return [];
  try {
    const data = await supabaseFetch<LogProdukItem[]>(
      'log_produk',
      'GET',
      null,
      `select=${LOG_PRODUK_SELECT_COLUMNS}&invoice=eq.${encodeURIComponent(invoice)}&order=created_at.asc`
    );
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.error('Error fetching logs by invoice:', err);
    return [];
  }
}

/**
 * Fetch mutation logs for a specific product SKU with limit and descending order by date
 */
export async function fetchLogsBySku(sku: string, limit = 100): Promise<LogProdukItem[]> {
  if (!sku) return [];
  const cleanSku = sku.trim().toUpperCase();
  try {
    const data = await supabaseFetch<LogProdukItem[]>(
      'log_produk',
      'GET',
      null,
      `select=${LOG_PRODUK_SELECT_COLUMNS}&sku=eq.${encodeURIComponent(cleanSku)}&order=created_at.desc&limit=${limit}`
    );
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.warn(`Error fetching logs for SKU ${cleanSku}:`, err);
    return [];
  }
}

export interface LocationPurgePreviewResult {
  locations: string[];
  totalLogs: number;
  uniqueSkus: number;
  totalPhysicalQty: number;
  pendingSoCount: number;
  stockItems: StockRealtimeItem[];
  sampleLogs: LogProdukItem[];
  allLogs: LogProdukItem[];
}

/**
 * Fetches distinct location strings recorded across Supabase (stok_real_fisik, log_produk, localDb)
 */
export async function fetchDistinctDatabaseLocations(): Promise<string[]> {
  const locSet = new Set<string>();

  // 1. Check local DB snapshot
  try {
    const localStocks = await getAllInventoryStocksFromLocalDb();
    if (localStocks && localStocks.length > 0) {
      localStocks.forEach((s) => {
        if (s.lokasi) locSet.add(s.lokasi.trim());
      });
    }
  } catch {}

  // 2. Fetch from stok_real_fisik
  try {
    const client = getSupabaseClient();
    const { data: stockLocs } = await client
      .from('stok_real_fisik')
      .select('lokasi')
      .limit(10000);
    if (stockLocs && stockLocs.length > 0) {
      stockLocs.forEach((r) => {
        if (r.lokasi) locSet.add(r.lokasi.trim());
      });
    }
  } catch (e) {
    console.warn('Error fetching distinct locations from stok_real_fisik:', e);
  }

  // 3. Fetch recent distinct locations from log_produk
  try {
    const client = getSupabaseClient();
    const { data: recentLogs } = await client
      .from('log_produk')
      .select('lokasi')
      .order('id', { ascending: false })
      .limit(1000);
    if (recentLogs && recentLogs.length > 0) {
      recentLogs.forEach((r) => {
        if (r.lokasi) locSet.add(r.lokasi.trim());
      });
    }
  } catch (e) {
    console.warn('Error fetching recent locations from log_produk:', e);
  }

  return Array.from(locSet).filter(Boolean);
}

/**
 * Fetches an impact preview of what will be affected before purging logs for locations
 */
export async function fetchLocationPurgePreview(
  locations: string[]
): Promise<LocationPurgePreviewResult> {
  const expandedLocs = new Set<string>();
  locations.forEach((l) => {
    const raw = (l || '').trim();
    if (!raw) return;
    expandedLocs.add(raw);
    expandedLocs.add(raw.toUpperCase());
    expandedLocs.add(raw.toLowerCase());
    expandedLocs.add(raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase());
  });
  const cleanLocs = Array.from(expandedLocs).filter(Boolean);
  if (cleanLocs.length === 0) {
    return {
      locations: [],
      totalLogs: 0,
      uniqueSkus: 0,
      totalPhysicalQty: 0,
      pendingSoCount: 0,
      stockItems: [],
      sampleLogs: [],
      allLogs: [],
    };
  }

  // Chunk locations if > 40 to avoid URL length issues
  const chunkSize = 40;
  let allLogs: LogProdukItem[] = [];
  let allStockItems: StockRealtimeItem[] = [];
  let pendingSoCount = 0;

  for (let i = 0; i < cleanLocs.length; i += chunkSize) {
    const chunk = cleanLocs.slice(i, i + chunkSize);
    const locParam = chunk.map((l) => `"${encodeURIComponent(l)}"`).join(',');

    // 1. Fetch matching logs
    try {
      const logs = await supabaseFetch<LogProdukItem[]>(
        'log_produk',
        'GET',
        null,
        `lokasi=in.(${locParam})&select=id,type,sku,lokasi,qty,created_at&order=created_at.desc&limit=5000`
      );
      if (Array.isArray(logs)) {
        allLogs = allLogs.concat(logs);
      }
    } catch (err) {
      console.warn('Error fetching logs for purge preview chunk:', err);
    }

    // 2. Fetch live stock from stok_real_fisik
    try {
      const stocks = await supabaseFetch<StockRealtimeItem[]>(
        'stok_real_fisik',
        'GET',
        null,
        `lokasi=in.(${locParam})&select=sku,nama_produk,size,lokasi,area,sisa_stok,updated_at`
      );
      if (Array.isArray(stocks)) {
        allStockItems = allStockItems.concat(stocks);
      }
    } catch (err) {
      console.warn('Error fetching stok_real_fisik for purge preview chunk:', err);
    }

    // 3. Check pending SO queue
    try {
      const queues = await supabaseFetch<any[]>(
        'stock_opname_queue',
        'GET',
        null,
        `lokasi=in.(${locParam})&status=eq.PENDING&select=id`
      );
      if (Array.isArray(queues)) {
        pendingSoCount += queues.length;
      }
    } catch {}
  }

  const skuSet = new Set<string>();
  let totalPhysicalQty = 0;
  allStockItems.forEach((it) => {
    skuSet.add((it.sku || '').toUpperCase());
    totalPhysicalQty += Number(it.sisa_stok) || 0;
  });

  return {
    locations: cleanLocs,
    totalLogs: allLogs.length,
    uniqueSkus: skuSet.size,
    totalPhysicalQty,
    pendingSoCount,
    stockItems: allStockItems,
    sampleLogs: allLogs.slice(0, 50),
    allLogs,
  };
}

export interface PurgeLogsResult {
  success: boolean;
  deletedLogsCount: number;
  deletedSoCount: number;
  locationsPurged: string[];
  backupLogs: LogProdukItem[];
  error?: string;
}

/**
 * Permanently deletes all log_produk records for specified locations (and cleans pending SO queue).
 * Resets physical stock calculation for those locations cleanly to 0.
 * Also retrieves and returns the entire deleted log snapshot so it can be saved / downloaded as backup JSON.
 */
export async function purgeLogsByLocations(
  locations: string[],
  operatorName: string = 'Superadmin',
  deletePendingSo: boolean = true
): Promise<PurgeLogsResult> {
  const expandedLocs = new Set<string>();
  locations.forEach((l) => {
    const raw = (l || '').trim();
    if (!raw) return;
    expandedLocs.add(raw);
    expandedLocs.add(raw.toUpperCase());
    expandedLocs.add(raw.toLowerCase());
    expandedLocs.add(raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase());
  });
  const cleanLocs = Array.from(expandedLocs).filter(Boolean);
  if (cleanLocs.length === 0) {
    return {
      success: false,
      deletedLogsCount: 0,
      deletedSoCount: 0,
      locationsPurged: [],
      backupLogs: [],
      error: 'Tidak ada lokasi yang dipilih untuk di-reset',
    };
  }

  const chunkSize = 35;
  let allBackupLogs: LogProdukItem[] = [];
  let deletedSoCount = 0;

  try {
    // 1. Fetch entire matching logs first to guarantee complete backup before deletion
    for (let i = 0; i < cleanLocs.length; i += chunkSize) {
      const chunk = cleanLocs.slice(i, i + chunkSize);
      const locParam = chunk.map((l) => `"${encodeURIComponent(l)}"`).join(',');
      try {
        const logs = await supabaseFetch<LogProdukItem[]>(
          'log_produk',
          'GET',
          null,
          `lokasi=in.(${locParam})&select=id,type,sku,lokasi,qty,created_at&order=created_at.desc&limit=5000`
        );
        if (Array.isArray(logs)) {
          allBackupLogs = allBackupLogs.concat(logs);
        }
      } catch (e) {
        console.warn('Backup fetch warning:', e);
      }
    }

    // 2. Execute DELETE on log_produk chunk by chunk
    for (let i = 0; i < cleanLocs.length; i += chunkSize) {
      const chunk = cleanLocs.slice(i, i + chunkSize);
      const locParam = chunk.map((l) => `"${encodeURIComponent(l)}"`).join(',');
      await supabaseFetch('log_produk', 'DELETE', null, `lokasi=in.(${locParam})`);
    }

    // 3. Optionally clean pending SO queue
    if (deletePendingSo) {
      for (let i = 0; i < cleanLocs.length; i += chunkSize) {
        const chunk = cleanLocs.slice(i, i + chunkSize);
        const locParam = chunk.map((l) => `"${encodeURIComponent(l)}"`).join(',');
        try {
          await supabaseFetch('stock_opname_queue', 'DELETE', null, `lokasi=in.(${locParam})&status=eq.PENDING`);
          deletedSoCount += chunk.length;
        } catch (e) {
          console.warn('Pending SO queue deletion warning:', e);
        }
      }
    }

    // 4. Invalidate memory & IndexedDB stock cache and broadcast cloud epoch so all admin laptops auto-update
    invalidateStokFisikCache();
    bumpCloudCacheEpoch('STOCK_RESET').catch(() => {});

    // 5. Clean local IndexedDB inventory stocks & product locations for purged locations
    try {
      const localStocks = await getAllInventoryStocksFromLocalDb();
      if (localStocks && localStocks.length > 0) {
        const locSet = new Set(cleanLocs.map((l) => l.toUpperCase()));
        const filtered = localStocks.filter((s) => !locSet.has((s.lokasi || '').toUpperCase()));
        await saveInventoryStocksToLocalDb(filtered).catch(() => {});
        const updatedProducts = await replaceAllProductLocationsInLocalDb(filtered, { skipSaveStocks: true }).catch(() => [] as ProductItem[]);
        if (updatedProducts && updatedProducts.length > 0) {
          memoryProductCache = updatedProducts;
          memoryProductLastFetch = Date.now();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('wms_full_locations_refreshed', { detail: updatedProducts }));
          }
        }
      }
    } catch {}

    // 6. Dispatch global events
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('wms_inventory_updated'));
      window.dispatchEvent(new CustomEvent('wms_stock_updated'));
      window.dispatchEvent(new CustomEvent('wms_mutasi_updated'));
    }

    return {
      success: true,
      deletedLogsCount: allBackupLogs.length,
      deletedSoCount,
      locationsPurged: cleanLocs,
      backupLogs: allBackupLogs,
    };
  } catch (err: any) {
    console.error('Error during purgeLogsByLocations:', err);
    return {
      success: false,
      deletedLogsCount: allBackupLogs.length,
      deletedSoCount,
      locationsPurged: cleanLocs,
      backupLogs: allBackupLogs,
      error: err.message || 'Gagal menghapus log lokasi',
    };
  }
}


/**
 * Update a single log_produk record
 */
export async function updateLogProdukItem(
  id: string | number,
  updates: Partial<LogProdukItem>
): Promise<{ success: boolean; data?: LogProdukItem; error?: string }> {
  try {
    const payload: Record<string, unknown> = {};
    if (updates.type !== undefined) payload.type = updates.type;
    if (updates.sku !== undefined) payload.sku = updates.sku.trim();
    if (updates.nama_produk !== undefined) payload.nama_produk = updates.nama_produk.trim();
    if (updates.size !== undefined) payload.size = updates.size;
    if (updates.lokasi !== undefined) {
      payload.lokasi = updates.lokasi.trim();
      payload.area = getAreaFromLokasi(updates.lokasi.trim());
    }
    if (updates.area !== undefined && !payload.area) payload.area = updates.area;
    if (updates.qty !== undefined) payload.qty = Number(updates.qty) || 1;
    if (updates.operator !== undefined) payload.operator = updates.operator;
    if (updates.keterangan !== undefined) payload.keterangan = updates.keterangan;

    const res = await supabaseFetch<LogProdukItem[]>(
      'log_produk',
      'PATCH',
      payload,
      `id=eq.${encodeURIComponent(String(id))}`
    );
    recordActivity({
      module: 'inventory',
      subModule: 'mutasi_log',
      action: 'update',
      severity: 'warning',
      entityType: 'log_produk',
      entityId: String(id),
      summary: `Edit baris mutasi log ${updates.sku || id} (${updates.type || ''})`,
      after: payload,
    });
    return { success: true, data: Array.isArray(res) ? res[0] : (res as any) };
  } catch (err: any) {
    console.error('Error updating log_produk item:', err);
    return { success: false, error: err.message || 'Gagal mengubah mutasi log' };
  }
}

/**
 * Update all items in an invoice batch
 */
export async function updateLogProdukInvoiceBatch(
  items: Array<{
    id: string | number;
    type: string;
    sku: string;
    nama_produk: string;
    size?: string;
    lokasi: string;
    area?: string;
    qty: number;
    keterangan?: string;
  }>
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!items.length) return { success: true, count: 0 };
  try {
    for (const item of items) {
      const area = getAreaFromLokasi(item.lokasi);
      await supabaseFetch(
        'log_produk',
        'PATCH',
        {
          type: item.type,
          sku: item.sku.trim(),
          nama_produk: item.nama_produk.trim(),
          size: item.size || '-',
          lokasi: item.lokasi.trim(),
          area,
          qty: Number(item.qty) || 1,
          keterangan: item.keterangan || '',
        },
        `id=eq.${encodeURIComponent(String(item.id))}`
      );
    }
    recordActivity({
      module: 'inventory',
      subModule: 'mutasi_log',
      action: 'bulk',
      severity: 'warning',
      entityType: 'log_produk_batch',
      entityId: `${items.length}-baris`,
      summary: `Edit batch invoice mutasi log (${items.length} baris)`,
      itemsSnapshot: items.slice(0, 100).map((it) => ({
        lokasi: it.lokasi,
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size || '-',
        qty_before: it.qty,
        keterangan: it.type,
      })),
      snapshotKind: 'batch_summary',
      snapshotTitle: `Daftar Baris Mutasi yang Diedit`,
    });
    return { success: true, count: items.length };
  } catch (err: any) {
    console.error('Error updating invoice items batch:', err);
    return { success: false, count: 0, error: err.message || 'Gagal menyimpan perubahan invoice' };
  }
}

/**
 * Delete a single log_produk record by ID
 */
export async function deleteLogProdukItem(
  id: string | number
): Promise<{ success: boolean; error?: string }> {
  try {
    await supabaseFetch<any[]>('log_produk', 'DELETE', null, `id=eq.${encodeURIComponent(String(id))}`, true);
    recordActivity({
      module: 'inventory',
      subModule: 'mutasi_log',
      action: 'delete',
      severity: 'critical',
      entityType: 'log_produk',
      entityId: String(id),
      summary: `Hapus 1 baris mutasi log (ID ${id})`,
    });
    return { success: true };
  } catch (err: any) {
    console.error('Error deleting log_produk item:', err);
    return { success: false, error: err.message || 'Gagal menghapus item log' };
  }
}

/**
 * Delete an entire invoice (all log_produk rows matching the invoice number)
 */
export async function deleteLogProdukInvoice(
  invoice: string
): Promise<{ success: boolean; error?: string }> {
  if (!invoice) return { success: false, error: 'Invoice tidak valid' };
  try {
    await supabaseFetch<any[]>('log_produk', 'DELETE', null, `invoice=eq.${encodeURIComponent(invoice)}`, true);
    recordActivity({
      module: 'inventory',
      subModule: 'mutasi_log',
      action: 'delete',
      severity: 'critical',
      entityType: 'log_produk_invoice',
      entityId: invoice,
      summary: `Hapus seluruh invoice mutasi log ${invoice}`,
    });
    return { success: true };
  } catch (err: any) {
    console.error('Error deleting log_produk invoice:', err);
    return { success: false, error: err.message || 'Gagal menghapus seluruh invoice' };
  }
}

/**
 * Delete multiple log_produk records by an array of IDs
 */
export async function deleteLogProdukBatch(
  ids: (string | number)[]
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!ids || ids.length === 0) return { success: true, count: 0 };
  
  try {
    // Supabase REST API limits URI length, chunk the IDs
    const chunkSize = 50;
    let deletedCount = 0;
    
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const inClause = chunk.map(id => encodeURIComponent(String(id))).join(',');
      const res = await supabaseFetch<any[]>('log_produk', 'DELETE', null, `id=in.(${inClause})`, true);
      if (res && Array.isArray(res)) {
        deletedCount += res.length;
      } else {
        deletedCount += chunk.length;
      }
    }
    
    return { success: true, count: deletedCount };
  } catch (err: any) {
    console.error('Error in bulk delete log_produk:', err);
    return { success: false, count: 0, error: err.message || 'Gagal menghapus log terpilih' };
  }
}

/**
 * Delete log_produk records within a specific date range
 */
export async function deleteLogProdukByDateRange(
  startDate: string, // ISO format or YYYY-MM-DD
  endDate: string // ISO format or YYYY-MM-DD
): Promise<{ success: boolean; error?: string }> {
  if (!startDate || !endDate) return { success: false, error: 'Rentang tanggal tidak valid' };
  
  try {
    // Append time if only date is provided to ensure full day coverage
    const startObj = new Date(startDate);
    const endObj = new Date(endDate);
    endObj.setHours(23, 59, 59, 999);
    
    await supabaseFetch<any[]>(
      'log_produk', 
      'DELETE', 
      null, 
      `created_at=gte.${encodeURIComponent(startObj.toISOString())}&created_at=lte.${encodeURIComponent(endObj.toISOString())}`,
      true
    );
    return { success: true };
  } catch (err: any) {
    console.error('Error deleting log_produk by date range:', err);
    return { success: false, error: err.message || 'Gagal menghapus log berdasarkan tanggal' };
  }
}

/**
 * Automatically reconciles and calculates stock_opname_queue from raw log_produk scans (type = 'SO').
 * Offloads all calculation logic from GAS to Supabase / WMS.
 * Aggregates physical scans per (invoice, sku, lokasi), prevents gateway retry duplicates,
 * batch-fetches live system stock from stok_real_fisik, and enqueues discrepant items (selisih !== 0).
 */
// Singleton in-flight lock + 30s throttle for background stock opname reconciliation
let syncPendingSoPromise: Promise<{ success: boolean; processedInvoices: number; newQueueItemsCount: number; error?: string }> | null = null;
let lastSyncPendingSoAt = 0;

/**
 * Automatically reconciles and calculates stock_opname_queue from raw log_produk scans (type = 'SO').
 * Offloads all calculation logic from GAS to Supabase / WMS.
 * Aggregates physical scans per (invoice, sku, lokasi), prevents gateway retry duplicates,
 * batch-fetches live system stock from stok_real_fisik, and enqueues discrepant items (selisih !== 0).
 *
 * FULL LOCATION RECONCILIATION:
 * For every location in the SO session, all items currently in stok_real_fisik are reconciled.
 * Any SKU recorded at that location that is NOT scanned during the SO session is deemed Scan Fisik = 0 (ADJ_OUT).
 */
export async function syncPendingStockOpnameFromLogProduk(
  lookbackDays = 7,
  options?: { forceInvoices?: string[]; force?: boolean }
): Promise<{ success: boolean; processedInvoices: number; newQueueItemsCount: number; error?: string }> {
  if (syncPendingSoPromise && !options?.forceInvoices) {
    return syncPendingSoPromise;
  }
  if (!options?.force && !options?.forceInvoices && Date.now() - lastSyncPendingSoAt < 30_000) {
    return { success: true, processedInvoices: 0, newQueueItemsCount: 0 };
  }

  lastSyncPendingSoAt = Date.now();
  syncPendingSoPromise = (async () => {
    try {
      const sinceDate = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString();

      // 1. Fetch recent SO scan logs
      // NOTE: Supabase caps every response at 1000 rows. A single `limit=5000` request silently
      // truncated the SO scan list, so older invoices were reconciled with PARTIAL scans and
      // unscanned-looking SKUs became bogus "Scan: 0" PENDING rows. Always page through all rows.
      let soLogsQuery = `type=eq.SO&created_at=gte.${encodeURIComponent(sinceDate)}&order=created_at.desc,id.asc`;
      if (options?.forceInvoices && options.forceInvoices.length > 0) {
        const inClause = options.forceInvoices.map((inv) => `"${inv}"`).join(',');
        soLogsQuery = `type=eq.SO&invoice=in.(${encodeURIComponent(inClause)})&order=created_at.desc,id.asc`;
      }

      const soLogs = await supabaseFetchAllPages<LogProdukItem>(
        'log_produk',
        soLogsQuery,
        50000
      );

      if (!soLogs || !soLogs.length) {
        return { success: true, processedInvoices: 0, newQueueItemsCount: 0 };
      }

      // 2. Identify and group invoices
      const invoiceMeta = new Map<string, { operator: string; timestamp: number; count: number; items: LogProdukItem[] }>();
      for (const log of soLogs) {
        if (!log.invoice || !log.sku) continue;
        const inv = log.invoice.trim();
        if (!invoiceMeta.has(inv)) {
          invoiceMeta.set(inv, {
            operator: log.operator || '',
            timestamp: new Date(log.created_at || 0).getTime(),
            count: 0,
            items: [],
          });
        }
        const meta = invoiceMeta.get(inv)!;
        meta.count++;
        meta.items.push(log);
      }

      // Deduplicate invoice retries (unless explicitly targeted in forceInvoices):
      const validInvoices: string[] = [];
      const sortedInvoices = Array.from(invoiceMeta.entries()).sort((a, b) => a[1].timestamp - b[1].timestamp);
      const seenBatches: { operator: string; count: number; time: number }[] = [];

      for (const [inv, meta] of sortedInvoices) {
        if (options?.forceInvoices && options.forceInvoices.includes(inv)) {
          validInvoices.push(inv);
          continue;
        }

        const isRetry = seenBatches.some(
          (b) =>
            b.operator === meta.operator &&
            b.count === meta.count &&
            Math.abs(b.time - meta.timestamp) < 120 * 1000
        );
        if (!isRetry) {
          seenBatches.push({ operator: meta.operator, count: meta.count, time: meta.timestamp });
          validInvoices.push(inv);
        }
      }

      if (!validInvoices.length) {
        return { success: true, processedInvoices: 0, newQueueItemsCount: 0 };
      }

      // 3. Query existing INVOICES in stock_opname_queue FIRST to avoid redundant queries
      let unprocessedInvoices = validInvoices;
      if (!options?.forceInvoices) {
        const existingInvoices = new Set<string>();
        const invChunkSize = 50;
        for (let i = 0; i < validInvoices.length; i += invChunkSize) {
          const chunk = validInvoices.slice(i, i + invChunkSize);
          try {
            const inClause = chunk.map((inv) => `"${inv}"`).join(',');
            const existingRows = await supabaseFetchAllPages<{ invoice: string }>(
              'stock_opname_queue',
              `invoice=in.(${encodeURIComponent(inClause)})&select=invoice`
            );
            if (existingRows && Array.isArray(existingRows)) {
              for (const row of existingRows) {
                if (row.invoice) existingInvoices.add(row.invoice.trim());
              }
            }
          } catch (queryErr) {
            console.warn('Error checking existing SO queue invoices:', queryErr);
          }
        }
        unprocessedInvoices = validInvoices.filter((inv) => !existingInvoices.has(inv));
      }

      if (!unprocessedInvoices.length) {
        return { success: true, processedInvoices: 0, newQueueItemsCount: 0 };
      }

      // 4. Collect distinct locations scanned ONLY for unprocessed invoices and aggregate physical counts
      const invoiceLocationsMap = new Map<string, Set<string>>();
      const scannedPhysicalMap = new Map<string, {
        invoice: string;
        sku: string;
        lokasi: string;
        area: string;
        nama_produk: string;
        size: string;
        qty_fisik: number;
        operator: string;
        tanggal: string;
      }>();

      for (const inv of unprocessedInvoices) {
        const meta = invoiceMeta.get(inv);
        if (!meta) continue;
        if (!invoiceLocationsMap.has(inv)) {
          invoiceLocationsMap.set(inv, new Set());
        }

        for (const log of meta.items) {
          const sku = (log.sku || '').trim().toUpperCase();
          const lokasi = (log.lokasi || 'Warehouse').trim();
          if (!sku) continue;

          invoiceLocationsMap.get(inv)!.add(lokasi);
          const key = `${inv}__${sku}__${lokasi.toUpperCase()}`;

          if (!scannedPhysicalMap.has(key)) {
            scannedPhysicalMap.set(key, {
              invoice: inv,
              sku,
              lokasi,
              area: getAreaFromLokasi(lokasi),
              nama_produk: log.nama_produk || sku,
              size: log.size || '-',
              qty_fisik: 0,
              operator: log.operator || 'Operator WA',
              tanggal: log.created_at || new Date().toISOString(),
            });
          }
          scannedPhysicalMap.get(key)!.qty_fisik += Number(log.qty) || 0;
        }
      }

      // 5. Batch fetch system stock from stok_real_fisik ONLY for locations of unprocessed invoices
      const allDistinctLocations = Array.from(new Set(
        Array.from(invoiceLocationsMap.values()).flatMap((s) => Array.from(s))
      ));

      const locationStockMap = new Map<string, Map<string, StockRealtimeItem>>();
      for (const loc of allDistinctLocations) {
        locationStockMap.set(loc.toUpperCase(), new Map());
      }

      const locChunkSize = 20;
      for (let i = 0; i < allDistinctLocations.length; i += locChunkSize) {
        const chunk = allDistinctLocations.slice(i, i + locChunkSize);
        const inClause = chunk.map((l) => `"${l}"`).join(',');
        const stockRows = await supabaseFetchAllPages<StockRealtimeItem>(
          'stok_real_fisik',
          `lokasi=in.(${encodeURIComponent(inClause)})&select=sku,nama_produk,size,lokasi,area,sisa_stok&order=lokasi.asc,sku.asc`
        );
        if (stockRows && Array.isArray(stockRows)) {
          for (const s of stockRows) {
            const locKey = (s.lokasi || '').trim().toUpperCase();
            const skuKey = (s.sku || '').trim().toUpperCase();
            if (!locationStockMap.has(locKey)) {
              locationStockMap.set(locKey, new Map());
            }
            const existing = locationStockMap.get(locKey)!.get(skuKey);
            const rowStock = Number(s.sisa_stok) || 0;
            if (existing) {
              existing.sisa_stok = (Number(existing.sisa_stok) || 0) + rowStock;
              existing.area = getAreaFromLokasi(locKey);
            } else {
              locationStockMap.get(locKey)!.set(skuKey, {
                ...s,
                sisa_stok: rowStock,
                area: getAreaFromLokasi(locKey),
              });
            }
          }
        }
      }

      // 6. Perform Full Location Reconciliation for each (invoice, location)
      // Any SKU present in database at that location but NOT scanned during this SO session is marked with qty_fisik = 0 (0-scan rule)!
      const unqueuedEntries: {
        invoice: string;
        sku: string;
        lokasi: string;
        area: string;
        nama_produk: string;
        size: string;
        qty_sistem: number;
        qty_fisik: number;
        selisih: number;
        status: string;
        operator: string;
        tanggal: string;
      }[] = [];

      for (const inv of unprocessedInvoices) {
        const meta = invoiceMeta.get(inv);
        if (!meta) continue;
        const locations = invoiceLocationsMap.get(inv) || new Set();

        for (const lokasi of locations) {
          const sysMap = locationStockMap.get(lokasi.toUpperCase()) || new Map<string, StockRealtimeItem>();

          // Get all scanned SKUs for this (inv, lokasi)
          const scannedForLoc = new Map<string, {
            invoice: string;
            sku: string;
            lokasi: string;
            area: string;
            nama_produk: string;
            size: string;
            qty_fisik: number;
            operator: string;
            tanggal: string;
          }>();

          for (const [k, v] of scannedPhysicalMap.entries()) {
            if (v.invoice === inv && v.lokasi.toUpperCase() === lokasi.toUpperCase()) {
              scannedForLoc.set(v.sku, v);
            }
          }

          // Complete Union of SKUs: Scanned SKUs + Database SKUs in this location
          const allSkusForLoc = new Set([
            ...Array.from(scannedForLoc.keys()),
            ...Array.from(sysMap.keys()),
          ]);

          for (const sku of allSkusForLoc) {
            const scannedItem = scannedForLoc.get(sku);
            const sysRow = sysMap.get(sku);

            const qty_fisik = scannedItem ? scannedItem.qty_fisik : 0;
            const qty_sistem = sysRow ? (Number(sysRow.sisa_stok) || 0) : 0;

            const selisih = qty_fisik - qty_sistem;
            const status = selisih === 0 ? 'MATCHED' : 'PENDING';

            unqueuedEntries.push({
              invoice: inv,
              sku,
              lokasi,
              area: getAreaFromLokasi(lokasi),
              nama_produk: sysRow?.nama_produk || scannedItem?.nama_produk || sku,
              size: sysRow?.size || scannedItem?.size || '-',
              qty_sistem,
              qty_fisik,
              selisih,
              status,
              operator: scannedItem?.operator || meta.operator || 'Operator WA',
              tanggal: scannedItem?.tanggal || meta.items[0]?.created_at || new Date().toISOString(),
            });
          }
        }
      }

      if (!unqueuedEntries.length) {
        return { success: true, processedInvoices: unprocessedInvoices.length, newQueueItemsCount: 0 };
      }

      // 7. Batch fetch authoritative product name & size from master_produk for authoritative names
      const distinctSkus = Array.from(new Set(unqueuedEntries.map((e) => e.sku)));
      const masterMap = new Map<string, { nama_produk: string; size: string }>();
      const skuChunkSize = 50;
      for (let i = 0; i < distinctSkus.length; i += skuChunkSize) {
        const chunk = distinctSkus.slice(i, i + skuChunkSize);
        const inClause = chunk.map((s) => `"${s}"`).join(',');
        const masterRows = await supabaseFetch<any[]>(
          'master_produk',
          'GET',
          null,
          `sku=in.(${encodeURIComponent(inClause)})&select=sku,nama_produk,size`
        );
        if (masterRows && Array.isArray(masterRows)) {
          for (const m of masterRows) {
            masterMap.set((m.sku || '').trim().toUpperCase(), {
              nama_produk: m.nama_produk || '',
              size: m.size || '',
            });
          }
        }
      }

      // 8. Assemble final queue items with clear reasons according to blueprint
      const queueMap = new Map<string, any>();
      for (const entry of unqueuedEntries) {
        const master = masterMap.get(entry.sku);
        const namaProduk = master?.nama_produk || entry.nama_produk || entry.sku;
        const size = master?.size || entry.size || '-';
        const dedupKey = `${entry.invoice.trim()}__${entry.sku.toUpperCase()}__${entry.lokasi.toUpperCase()}`;

        if (!queueMap.has(dedupKey)) {
          let alasan = `Selisih Opname (${entry.selisih > 0 ? `+${entry.selisih}` : entry.selisih})`;
          if (entry.status === 'MATCHED') {
            alasan = 'Sistem & Fisik Sesuai';
          } else if (entry.qty_fisik === 0 && entry.qty_sistem !== 0) {
            alasan = `Tidak Ditemukan Saat SO (Scan: 0, Sis: ${entry.qty_sistem})`;
          } else if (entry.qty_sistem === 0 && entry.qty_fisik !== 0) {
            alasan = `Barang Baru di Rak (Scan: ${entry.qty_fisik})`;
          } else if (entry.qty_sistem < 0) {
            alasan = `Koreksi Stok Minus (${entry.selisih > 0 ? `+${entry.selisih}` : entry.selisih})`;
          }

          const jenis = entry.invoice.startsWith('IMP-')
            ? 'Opname Impor'
            : entry.invoice.startsWith('CSV-')
            ? 'Opname CSV'
            : entry.invoice.startsWith('WEB-')
            ? 'Opname Web'
            : 'Opname WA';

          queueMap.set(dedupKey, {
            id: generateUUID(),
            sesi_id: entry.invoice,
            tanggal: entry.tanggal,
            sku: entry.sku,
            nama_produk: namaProduk,
            size,
            lokasi: entry.lokasi,
            area: getAreaFromLokasi(entry.lokasi),
            qty_sistem: entry.qty_sistem,
            qty_fisik: entry.qty_fisik,
            selisih: entry.selisih,
            status: entry.status as any,
            jenis,
            alasan,
            operator: entry.operator,
            invoice: entry.invoice,
          });
        }
      }

      const queueToInsert = Array.from(queueMap.values());

      // 9. Batch insert to stock_opname_queue
      if (queueToInsert.length > 0) {
        const insertChunkSize = 100;
        for (let i = 0; i < queueToInsert.length; i += insertChunkSize) {
          const chunk = queueToInsert.slice(i, i + insertChunkSize);
          await supabaseFetch('stock_opname_queue', 'POST', chunk);
        }
      }

      return {
        success: true,
        processedInvoices: validInvoices.length,
        newQueueItemsCount: queueToInsert.length,
      };
    } catch (err: any) {
      console.error('Error syncing SO from log_produk:', err);
      return { success: false, processedInvoices: 0, newQueueItemsCount: 0, error: err.message };
    } finally {
      syncPendingSoPromise = null;
    }
  })();

  return syncPendingSoPromise;
}

/**
 * Recalculates all pending Stock Opname sessions with Full Location Reconciliation standard.
 * Safely removes existing PENDING items from stock_opname_queue and re-reconciles against
 * raw physical scans in log_produk and current database stock in stok_real_fisik.
 */
export async function recalculatePendingStockOpnameQueue(
  specificInvoices?: string[]
): Promise<{ success: boolean; deletedCount: number; insertedCount: number; error?: string }> {
  try {
    let queryFilter = 'status=eq.PENDING&select=id,invoice,sesi_id&order=id.asc';
    if (specificInvoices && specificInvoices.length > 0) {
      const inClause = specificInvoices.map((inv) => `"${inv}"`).join(',');
      queryFilter += `&invoice=in.(${encodeURIComponent(inClause)})`;
    }

    const pendingRows = await supabaseFetchAllPages<{ id: string; invoice?: string; sesi_id?: string }>(
      'stock_opname_queue',
      queryFilter,
      50000
    );

    let targetInvoices: string[] = [];
    if (pendingRows && pendingRows.length > 0) {
      targetInvoices = Array.from(
        new Set(pendingRows.map((r) => (r.invoice || r.sesi_id || '').trim()).filter(Boolean))
      );

      // Delete existing pending/matched rows for these invoices
      const chunkInv = 25;
      for (let i = 0; i < targetInvoices.length; i += chunkInv) {
        const chunk = targetInvoices.slice(i, i + chunkInv);
        const inClause = chunk.map((inv) => `"${inv}"`).join(',');
        await supabaseFetch(
          'stock_opname_queue',
          'DELETE',
          null,
          `status=in.(PENDING,MATCHED)&invoice=in.(${encodeURIComponent(inClause)})`
        );
      }
    }

    // Run full reconciliation
    const syncRes = await syncPendingStockOpnameFromLogProduk(
      7,
      targetInvoices.length > 0 ? { forceInvoices: targetInvoices } : undefined
    );

    return {
      success: true,
      deletedCount: pendingRows ? pendingRows.length : 0,
      insertedCount: syncRes.newQueueItemsCount,
    };
  } catch (err: any) {
    console.error('Error recalculating pending SO queue:', err);
    return { success: false, deletedCount: 0, insertedCount: 0, error: err.message };
  }
}

/**
 * Processes a CSV/Excel file import specifically for Stock Opname (SO).
 * Logs raw physical counts to log_produk (type: 'SO'), and performs Full Location Reconciliation:
 * Any SKU recorded in stok_real_fisik at the specified locations that is missing from the CSV
 * is assigned Scan Fisik = 0 and queued as ADJ_OUT upon approval.
 */
export async function processStockOpnameCsvImport(
  items: { sku: string; qty: number; lokasi: string; keterangan?: string }[],
  operatorName: string
): Promise<{ success: boolean; invoice: string; queueCount: number; error?: string }> {
  try {
    if (!items || items.length === 0) {
      return { success: false, invoice: '', queueCount: 0, error: 'File tidak memuat data yang valid.' };
    }

    const waktuPesan = new Date();
    const invoice = `CSV-SO-${waktuPesan.getTime()}`;

    // 1. Group physical counts by (lokasi, sku)
    const soFisik: Record<string, Record<string, number>> = {};
    const logsToInsert: Parameters<typeof insertLogProduk>[0] = [];

    for (const item of items) {
      const sku = (item.sku || '').trim().toUpperCase();
      const lokasi = (item.lokasi || 'Warehouse').trim();
      const qty = Number(item.qty) || 0;
      if (!sku) continue;

      if (!soFisik[lokasi]) soFisik[lokasi] = {};
      soFisik[lokasi][sku] = (soFisik[lokasi][sku] || 0) + qty;

      logsToInsert.push({
        type: 'SO',
        invoice,
        sku,
        nama_produk: sku,
        size: '',
        area: getAreaFromLokasi(lokasi),
        lokasi,
        qty,
        operator: operatorName,
        keterangan: item.keterangan || 'Impor SO CSV',
        created_at: waktuPesan.toISOString(),
      });
    }

    // 2. Insert to log_produk for audit trail
    if (logsToInsert.length > 0) {
      await insertLogProduk(logsToInsert);
    }

    // 3. Full Location Reconciliation against database
    const lokasis = Object.keys(soFisik);
    const queueToInsert: Parameters<typeof insertStockOpnameQueue>[0] = [];

    for (const lokasi of lokasis) {
      const physicalCounts = soFisik[lokasi];

      // Fetch all system stock for this location directly from database
      const sysRows = await supabaseFetch<StockRealtimeItem[]>(
        'stok_real_fisik',
        'GET',
        null,
        `lokasi=eq.${encodeURIComponent(lokasi)}&select=sku,nama_produk,size,lokasi,area,sisa_stok`
      );

      const sysMap = new Map<string, StockRealtimeItem>();
      if (Array.isArray(sysRows)) {
        for (const s of sysRows) {
          const skuKey = (s.sku || '').trim().toUpperCase();
          const existing = sysMap.get(skuKey);
          const rowStock = Number(s.sisa_stok) || 0;
          if (existing) {
            existing.sisa_stok = (Number(existing.sisa_stok) || 0) + rowStock;
            existing.area = getAreaFromLokasi(lokasi);
          } else {
            sysMap.set(skuKey, {
              ...s,
              sisa_stok: rowStock,
              area: getAreaFromLokasi(lokasi),
            });
          }
        }
      }

      // Union of all SKUs in this location (Scanned in CSV + Recorded in DB)
      const allSkus = new Set([
        ...Object.keys(physicalCounts),
        ...Array.from(sysMap.keys()),
      ]);

      for (const sku of allSkus) {
        const qty_fisik = physicalCounts[sku] || 0;
        const sysRow = sysMap.get(sku);
        const qty_sistem = sysRow ? (Number(sysRow.sisa_stok) || 0) : 0;
        const selisih = qty_fisik - qty_sistem;

        const status = selisih === 0 ? 'MATCHED' : 'PENDING';

        let reason = `Selisih Opname CSV (${selisih > 0 ? `+${selisih}` : selisih})`;
        if (selisih === 0) {
          reason = 'Sistem & Fisik Sesuai';
        } else if (qty_fisik === 0 && qty_sistem !== 0) {
          reason = `Tidak Ditemukan Saat SO CSV (Scan: 0, Sis: ${qty_sistem})`;
        } else if (qty_sistem === 0 && qty_fisik !== 0) {
          reason = `Barang Baru di Rak CSV (Scan: ${qty_fisik})`;
        } else if (qty_sistem < 0) {
          reason = `Koreksi Stok Minus (${selisih > 0 ? `+${selisih}` : selisih})`;
        }

        queueToInsert.push({
          sesi_id: invoice,
          tanggal: waktuPesan.toISOString(),
          sku,
          nama_produk: sysRow?.nama_produk || sku,
          size: sysRow?.size || '-',
          lokasi,
          area: getAreaFromLokasi(lokasi),
          qty_sistem,
          qty_fisik,
          selisih,
          status: status as any,
          jenis: 'Opname CSV',
          alasan: reason,
          operator: operatorName,
          invoice,
        });
      }
    }

    if (queueToInsert.length > 0) {
      await insertStockOpnameQueue(queueToInsert);
    }

    return {
      success: true,
      invoice,
      queueCount: queueToInsert.length,
    };
  } catch (err: any) {
    console.error('Error processing SO CSV import:', err);
    return { success: false, invoice: '', queueCount: 0, error: err.message };
  }
}

/**
 * Helper to deduplicate StockOpnameQueueItem list by (invoice/sesi_id, sku, lokasi)
 */
function deduplicateQueueItems(items: StockOpnameQueueItem[]): StockOpnameQueueItem[] {
  const map = new Map<string, StockOpnameQueueItem>();
  for (const item of items) {
    const invKey = (item.invoice || item.sesi_id || '').trim();
    const skuKey = (item.sku || '').trim().toUpperCase();
    const lokKey = (item.lokasi || '').trim().toUpperCase();
    const k = `${invKey}__${skuKey}__${lokKey}`;

    if (!map.has(k)) {
      map.set(k, item);
    } else {
      const existing = map.get(k)!;
      // Prefer approved/rejected over pending if duplicate
      if (existing.status === 'PENDING' && item.status !== 'PENDING') {
        map.set(k, item);
      }
    }
  }
  return Array.from(map.values());
}

// Low-egress SWR cache & in-flight deduplication for stock_opname_queue (prevents 8.6 MB full-table storms)
const soQueueCache = new Map<string, { data: StockOpnameQueueItem[]; ts: number }>();
const soQueueInFlight = new Map<string, Promise<StockOpnameQueueItem[]>>();
const SO_QUEUE_CACHE_TTL_MS = 20_000;

export function invalidateStockOpnameQueueCache(): void {
  soQueueCache.clear();
}

/**
 * Fetch stock opname queue items directly from Supabase with status filter, safe default limits & SWR deduplication.
 * Default limits: PENDING = 5000 (all active pending items, tiny payload), APPROVED/REJECTED/ALL = 500 latest rows
 * (instead of 17,000+ historical rows / ~8.6 MB on every page open).
 */
export async function fetchStockOpnameQueue(
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL' = 'PENDING',
  limit?: number,
  options?: { forceRefresh?: boolean; skipAutoSync?: boolean }
): Promise<StockOpnameQueueItem[]> {
  const effectiveLimit = typeof limit === 'number' && limit > 0
    ? limit
    : status === 'PENDING'
      ? 5000
      : 500;
  const cacheKey = `${status}__${effectiveLimit}`;

  if (!options?.forceRefresh) {
    const cached = soQueueCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < SO_QUEUE_CACHE_TTL_MS) {
      return cached.data;
    }
    const pending = soQueueInFlight.get(cacheKey);
    if (pending) return pending;
  }

  const runFetch = (async (): Promise<StockOpnameQueueItem[]> => {
    // Sync raw SO scans from log_produk only when viewing PENDING or ALL (and throttled to 30s)
    if (!options?.skipAutoSync && (status === 'PENDING' || status === 'ALL')) {
      try {
        await syncPendingStockOpnameFromLogProduk();
      } catch (syncErr) {
        console.warn('Auto-sync pending SO warning:', syncErr);
      }
    }

    const selectCols = 'id,sesi_id,tanggal,sku,nama_produk,size,lokasi,area,qty_sistem,qty_fisik,selisih,status,jenis,alasan,operator,invoice,approved_by,tanggal_approve';

    try {
      const statusQuery = status !== 'ALL' ? `status=eq.${encodeURIComponent(status)}&` : '';
      const data = effectiveLimit <= 1000
        ? await supabaseFetch<StockOpnameQueueItem[]>(
            'stock_opname_queue',
            'GET',
            null,
            `select=${selectCols}&${statusQuery}order=tanggal.desc,id.asc&limit=${effectiveLimit}`
          )
        : await supabaseFetchAllPages<StockOpnameQueueItem>(
            'stock_opname_queue',
            `select=${selectCols}&${statusQuery}order=tanggal.desc,id.asc`,
            effectiveLimit
          );
      if (data && Array.isArray(data)) {
        const deduped = deduplicateQueueItems(data);
        soQueueCache.set(cacheKey, { data: deduped, ts: Date.now() });
        if (typeof window !== 'undefined' && window.localStorage) {
          try {
            localStorage.setItem(`wms_so_queue_cache_${status}`, JSON.stringify(deduped.slice(0, 500)));
            if (status === 'ALL' || status === 'PENDING') {
              localStorage.setItem('wms_so_queue_cache_ALL', JSON.stringify(deduped.slice(0, 500)));
            }
          } catch {}
        }
        return deduped;
      }
      return [];
    } catch (err) {
      console.warn('REST fetch SO queue warning, attempting fallback:', err);

      // Fallback 1: Direct Supabase JS Client
      try {
        const client = getSupabaseClient();
        let query = client.from('stock_opname_queue').select(selectCols).order('tanggal', { ascending: false }).limit(effectiveLimit);
        if (status !== 'ALL') {
          query = query.eq('status', status);
        }
        const { data, error } = await query;
        if (!error && data && Array.isArray(data)) {
          const deduped = deduplicateQueueItems(data as StockOpnameQueueItem[]);
          soQueueCache.set(cacheKey, { data: deduped, ts: Date.now() });
          if (typeof window !== 'undefined' && window.localStorage) {
            try {
              localStorage.setItem(`wms_so_queue_cache_${status}`, JSON.stringify(deduped.slice(0, 500)));
            } catch {}
          }
          return deduped;
        }
      } catch (fallbackErr) {
        console.warn('Fallback to Supabase JS Client also failed:', fallbackErr);
      }

      // Fallback 2: Cached data from local storage
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          const cached = localStorage.getItem(`wms_so_queue_cache_${status}`) || localStorage.getItem('wms_so_queue_cache_ALL');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              return deduplicateQueueItems(parsed);
            }
          }
        } catch {}
      }

      return [];
    }
  })();

  soQueueInFlight.set(cacheKey, runFetch);
  try {
    return await runFetch;
  } finally {
    soQueueInFlight.delete(cacheKey);
  }
}

/**
 * Approve Stock Opname Queue item(s) and create adjustment log in log_produk
 * Writes status: 'APPROVED' to stock_opname_queue and logs to log_produk as IN / OUT with keterangan 'Adjusment SO'
 */
export async function approveStockOpnameQueueItems(
  items: StockOpnameQueueItem[],
  approvedBy: string
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!items.length) return { success: true, count: 0 };
  const nowIso = new Date().toISOString();

  try {
    // 0. Deduplicate input items by (invoice/sesi_id, sku, lokasi) so each item is only adjusted ONCE
    const uniqueItemsMap = new Map<string, StockOpnameQueueItem>();
    for (const item of items) {
      const invKey = (item.invoice || item.sesi_id || '').trim();
      const skuKey = (item.sku || '').trim().toUpperCase();
      const lokKey = (item.lokasi || '').trim().toUpperCase();
      const key = `${invKey}__${skuKey}__${lokKey}`;
      if (!uniqueItemsMap.has(key)) {
        uniqueItemsMap.set(key, item);
      }
    }
    const uniqueItems = Array.from(uniqueItemsMap.values());

    // 1. Batch update Supabase queue status to APPROVED (chunks of 100 to minimize HTTP requests)
    const validIds = items.map((it) => it.id).filter(Boolean) as string[];
    const chunkSize = 100;
    for (let i = 0; i < validIds.length; i += chunkSize) {
      const chunk = validIds.slice(i, i + chunkSize);
      const inClause = chunk.map((id) => `"${id}"`).join(',');
      const res = await supabaseFetch<any[]>(
        'stock_opname_queue',
        'PATCH',
        {
          status: 'APPROVED',
          approved_by: approvedBy || 'Admin',
          tanggal_approve: nowIso,
        },
        `id=in.(${encodeURIComponent(inClause)})`,
        true
      );
      if (res && Array.isArray(res) && res.length === 0) {
        throw new Error("Akses ditolak (RLS) atau gagal update.");
      }
    }

    // 2. Fetch existing ADJ logs for these invoices to guarantee NO duplicate adjustment in log_produk
    const distinctInvoices = Array.from(new Set(uniqueItems.map((it) => (it.invoice || '').trim()).filter(Boolean)));
    const existingAdjKeys = new Set<string>();
    if (distinctInvoices.length > 0) {
      for (let i = 0; i < distinctInvoices.length; i += 25) {
        const chunk = distinctInvoices.slice(i, i + 25);
        const inClause = chunk.map((inv) => `"${inv}"`).join(',');
        const existingLogs = await supabaseFetch<LogProdukItem[]>(
          'log_produk',
          'GET',
          null,
          `invoice=in.(${encodeURIComponent(inClause)})&select=invoice,sku,lokasi,type`
        );
        if (existingLogs && Array.isArray(existingLogs)) {
          for (const l of existingLogs) {
            if (l.type === 'ADJ_IN' || l.type === 'ADJ_OUT') {
              const k = `${(l.invoice || '').trim()}__${(l.sku || '').trim().toUpperCase()}__${(l.lokasi || '').trim().toUpperCase()}`;
              existingAdjKeys.add(k);
            }
          }
        }
      }
    }

    // 3. Create ADJ_IN or ADJ_OUT in log_produk ONLY if selisih != 0 and NOT already inserted
    const logsToInsert: LogProdukItem[] = [];
    for (const item of uniqueItems) {
      const diff = Number(item.selisih) || 0;
      // OPTIMIZATION: Jangan pernah catat log adjustment jika selisih = 0!
      if (diff === 0) continue;

      const inv = (item.invoice || `ADJ-SO-${Date.now()}`).trim();
      const sku = (item.sku || '').trim().toUpperCase();
      const loc = (item.lokasi || 'Warehouse').trim();
      const adjKey = `${inv}__${sku}__${loc.toUpperCase()}`;

      // Double-adjustment protection
      if (existingAdjKeys.has(adjKey)) {
        console.warn(`[Adjustment SO] Skipping duplicate ADJ log insertion for ${adjKey}`);
        continue;
      }
      existingAdjKeys.add(adjKey);

      const adjType = diff > 0 ? 'ADJ_IN' : 'ADJ_OUT';
      const ketReason = item.alasan ? ` - ${item.alasan}` : ` (Sesi: ${item.sesi_id || '-'})`;
      logsToInsert.push({
        type: adjType,
        invoice: inv,
        sku: item.sku,
        nama_produk: item.nama_produk || item.sku,
        size: item.size || '-',
        area: getAreaFromLokasi(loc),
        lokasi: loc,
        qty: Math.abs(diff),
        operator: `${approvedBy || 'Admin'} (Adjustment SO)`,
        keterangan: `Adjustment SO${ketReason}`.trim(),
        created_at: nowIso,
      });
    }

    // 4. Insert adjustment logs directly to log_produk
    if (logsToInsert.length > 0) {
      await insertLogProduk(logsToInsert);
    }

    // 5. Refresh changed SKUs in local IndexedDB & broadcast epoch
    const changedSkus = Array.from(new Set(uniqueItems.map((it) => String(it.sku || '').trim().toUpperCase()).filter(Boolean)));
    if (changedSkus.length > 0) {
      fetchStockForSkus(changedSkus).catch(() => {});
    }

    recordActivity({
      module: 'inventory',
      subModule: 'stock_opname',
      action: 'approve',
      severity: logsToInsert.length > 0 ? 'warning' : 'info',
      entityType: 'stock_opname',
      entityId: uniqueItems[0]?.sesi_id || `SO-APP-${uniqueItems.length}`,
      stageFrom: 'Pending',
      stageTo: 'Disetujui',
      summary: `Approve Stock Opname (${uniqueItems.length} SKU, ${logsToInsert.length} penyesuaian ADJ)`,
      itemsSnapshot: uniqueItems.map((it) => ({
        lokasi: it.lokasi || '-',
        sku: it.sku || '-',
        nama_produk: it.nama_produk || '-',
        size: it.size || '-',
        qty_before: Number(it.qty_sistem ?? 0),
        qty_after: Number(it.qty_fisik ?? 0),
        selisih: Number(it.selisih ?? 0),
      })),
      snapshotKind: 'so_adjustment',
      snapshotTitle: `Daftar SKU Hasil Approve Stock Opname`,
      actorOverride: approvedBy ? { username: approvedBy, name: approvedBy } : undefined,
    });

    return { success: true, count: uniqueItems.length };
  } catch (err: any) {
    console.error('Error approving SO Queue items:', err);
    return { success: false, count: 0, error: err.message || 'Gagal approve adjustment' };
  }
}

/**
 * Reject Stock Opname Queue item(s) in Supabase
 */
export async function rejectStockOpnameQueueItems(
  items: StockOpnameQueueItem[],
  rejectedBy: string
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!items.length) return { success: true, count: 0 };
  const nowIso = new Date().toISOString();

  try {
    const validIds = items.map((it) => it.id).filter(Boolean) as string[];
    const chunkSize = 100;
    for (let i = 0; i < validIds.length; i += chunkSize) {
      const chunk = validIds.slice(i, i + chunkSize);
      const inClause = chunk.map((id) => `"${id}"`).join(',');
      const res = await supabaseFetch<any[]>(
        'stock_opname_queue',
        'PATCH',
        {
          status: 'REJECTED',
          approved_by: rejectedBy || 'Admin',
          tanggal_approve: nowIso,
        },
        `id=in.(${encodeURIComponent(inClause)})`,
        true
      );
      if (res && Array.isArray(res) && res.length === 0) {
        throw new Error("Akses ditolak (RLS) atau gagal update.");
      }
    }

    // 2. Rejecting SO queue item means NOT modifying log_produk (no stock adjustment)
    // System stock remains unchanged as the opname adjustment proposal was rejected.

    return { success: true, count: items.length };
  } catch (err: any) {
    console.error('Error rejecting SO Queue items:', err);
    return { success: false, count: 0, error: err.message || 'Gagal reject adjustment' };
  }
}

/**
 * Undo Stock Opname Queue item(s) in Supabase
 * Reverts status to PENDING and deletes associated ADJ_IN/ADJ_OUT logs
 */
export async function undoStockOpnameQueueItems(
  items: StockOpnameQueueItem[]
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!items.length) return { success: true, count: 0 };

  try {
    // 1. Delete associated ADJ_IN / ADJ_OUT logs for APPROVED items
    const itemsToUndo = items.filter(it => it.status === 'APPROVED');
    
    for (const item of itemsToUndo) {
      // Find and delete the exact ADJ_IN/ADJ_OUT created when this was approved
      if (item.tanggal_approve) {
        await supabaseFetch<any[]>(
          'log_produk',
          'DELETE',
          null,
          `sku=eq.${encodeURIComponent(item.sku || '')}&lokasi=eq.${encodeURIComponent(item.lokasi || '')}&created_at=eq.${encodeURIComponent(item.tanggal_approve)}&type=in.(ADJ_IN,ADJ_OUT)`,
          true
        ).catch(err => {
          console.warn('Failed to delete ADJ log for', item.sku, err);
        });
      }
    }

    // 2. Revert status to PENDING
    const validIds = items.map((it) => it.id).filter(Boolean) as string[];
    const chunkSize = 100;
    for (let i = 0; i < validIds.length; i += chunkSize) {
      const chunk = validIds.slice(i, i + chunkSize);
      const inClause = chunk.map((id) => `"${id}"`).join(',');
      const res = await supabaseFetch<any[]>(
        'stock_opname_queue',
        'PATCH',
        {
          status: 'PENDING',
          approved_by: null,
          tanggal_approve: null,
        },
        `id=in.(${encodeURIComponent(inClause)})`,
        true
      );
      if (res && Array.isArray(res) && res.length === 0) {
        throw new Error("Akses ditolak (RLS) atau gagal update.");
      }
    }

    const changedSkus = Array.from(new Set(items.map((it) => String(it.sku || '').trim().toUpperCase()).filter(Boolean)));
    if (changedSkus.length > 0) {
      fetchStockForSkus(changedSkus).catch(() => {});
    }
    bumpCloudCacheEpoch('STOCK_RESET').catch(() => {});
    recordActivity({
      module: 'inventory',
      subModule: 'stock_opname',
      action: 'approve',
      severity: 'warning',
      entityType: 'stock_opname',
      entityId: `UNDO-SO-${items.length}`,
      stageFrom: 'Disetujui',
      stageTo: 'Pending',
      summary: `Undo persetujuan Stock Opname (${items.length} item dikembalikan ke Pending)`,
      itemsSnapshot: items.slice(0, 100).map((it) => ({
        lokasi: it.lokasi || '-',
        sku: it.sku || '-',
        nama_produk: it.nama_produk || '-',
        size: '-',
        qty_before: Number(it.qty_sistem ?? 0),
        qty_after: Number(it.qty_fisik ?? 0),
        selisih: Number(it.selisih ?? 0),
      })),
      snapshotKind: 'so_adjustment',
      snapshotTitle: `Item Stock Opname yang Di-Undo`,
    });

    return { success: true, count: items.length };
  } catch (err: any) {
    console.error('Error undoing SO Queue items:', err);
    return { success: false, count: 0, error: err.message || 'Gagal undo stock opname' };
  }
}

/**
 * Delete item(s) permanently from stock_opname_queue in Supabase
 */
export async function deleteStockOpnameQueueItems(
  itemIds: string[]
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!itemIds.length) return { success: true, count: 0 };
  const validIds = itemIds.filter(Boolean);
  if (!validIds.length) return { success: true, count: 0 };

  try {
    const chunkSize = 50;
    for (let i = 0; i < validIds.length; i += chunkSize) {
      const chunk = validIds.slice(i, i + chunkSize);
      const inClause = chunk.map((id) => encodeURIComponent(id)).join(',');
      try {
        const res = await supabaseFetch<any[]>('stock_opname_queue', 'DELETE', null, `id=in.(${inClause})`, true);
        if (res && Array.isArray(res) && res.length === 0) {
          throw new Error("Empty representation");
        }
      } catch {
        // Fallback to individual deletes if in.() is not accepted
        for (const singleId of chunk) {
          const resSingle = await supabaseFetch<any[]>('stock_opname_queue', 'DELETE', null, `id=eq.${encodeURIComponent(singleId)}`, true);
          if (resSingle && Array.isArray(resSingle) && resSingle.length === 0) {
            throw new Error("Akses ditolak (RLS) atau data tidak ditemukan.");
          }
        }
      }
    }
    return { success: true, count: validIds.length };
  } catch (err: any) {
    console.error('Error deleting SO Queue items:', err);
    return { success: false, count: 0, error: err.message || 'Gagal menghapus item' };
  }
}

/**
 * Resync Stock Opname Queue items against live stok_real_fisik.
 * Recalculates qty_sistem and selisih for pending items so that any truncation errors or stale data are rectified.
 */
export async function resyncStockOpnameQueueItems(
  ids?: string[]
): Promise<{ success: boolean; updatedCount: number; matchingCount: number; error?: string }> {
  try {
    let queryFilter = 'status=eq.PENDING&select=*&limit=5000';
    if (ids && ids.length > 0) {
      const inClause = ids.map((id) => `"${id}"`).join(',');
      queryFilter += `&id=in.(${encodeURIComponent(inClause)})`;
    }

    const pendingItems = await supabaseFetch<StockOpnameQueueItem[]>(
      'stock_opname_queue',
      'GET',
      null,
      queryFilter
    );

    if (!pendingItems || !pendingItems.length) {
      return { success: true, updatedCount: 0, matchingCount: 0 };
    }

    // Collect all distinct locations in pending items
    const distinctLocations = Array.from(new Set(pendingItems.map((it) => it.lokasi).filter(Boolean)));
    const liveStock = await fetchStockForLocations(distinctLocations);

    const stockMap = new Map<string, number>();
    for (const s of liveStock) {
      const key = `${(s.sku || '').trim().toUpperCase()}__${(s.lokasi || '').trim().toUpperCase()}`;
      stockMap.set(key, Number(s.sisa_stok) || 0);
    }

    let updatedCount = 0;
    let matchingCount = 0;

    for (const item of pendingItems) {
      if (!item.id) continue;
      const key = `${(item.sku || '').trim().toUpperCase()}__${(item.lokasi || '').trim().toUpperCase()}`;
      const actualSys = stockMap.has(key) ? stockMap.get(key)! : 0;
      const actualFisik = Number(item.qty_fisik) || 0;
      const newSelisih = actualFisik - actualSys;

      if (newSelisih === 0) {
        matchingCount++;
      }

      if (Number(item.qty_sistem) !== actualSys || Number(item.selisih) !== newSelisih) {
        await supabaseFetch(
          'stock_opname_queue',
          'PATCH',
          {
            qty_sistem: actualSys,
            selisih: newSelisih,
            alasan: newSelisih === 0 ? 'Opname Sesuai (Fisik = Sistem)' : item.alasan,
          },
          `id=eq.${item.id}`
        );
        updatedCount++;
      }
    }

    return { success: true, updatedCount, matchingCount };
  } catch (err: any) {
    console.error('Error resyncing SO queue items:', err);
    return { success: false, updatedCount: 0, matchingCount: 0, error: err.message };
  }
}

/**
 * Direct Supabase Realtime Stock Fetcher
 * Highly optimized with concurrent chunk sizes, instant memory caching, and IndexedDB sync.
 */
let memoryStokFisikCache: StockRealtimeItem[] | null = null;
let memoryStokFisikLastFetch = 0;

export function getMemoryStokFisikCache(): StockRealtimeItem[] | null {
  return memoryStokFisikCache;
}

export function invalidateStokFisikCache(): void {
  memoryStokFisikCache = null;
  memoryStokFisikLastFetch = 0;
  stockForSkusShortCache.clear();
}

export function setMemoryStokFisikCache(data: StockRealtimeItem[]): void {
  if (Array.isArray(data) && data.length > 0) {
    memoryStokFisikCache = data;
    memoryStokFisikLastFetch = Date.now();
  }
}

export function advanceLastSeenLogId(logId: number): void {
  const num = Number(logId);
  if (!Number.isFinite(num) || num <= 0 || typeof localStorage === 'undefined') return;
  try {
    const prev = Number(localStorage.getItem('wms_last_seen_log_id') || '0');
    if (num > prev) {
      localStorage.setItem('wms_last_seen_log_id', String(num));
    }
  } catch {}
}

function buildPhysicalStockSignatureForSku(rows: StockRealtimeItem[]): string {
  if (!rows || rows.length === 0) return '';
  return rows
    .filter((r) => (Number(r.sisa_stok) || 0) !== 0)
    .map((r) => `${String(r.lokasi || '').trim().toUpperCase()}:${String(r.area || '').trim().toUpperCase()}:${Number(r.sisa_stok) || 0}`)
    .sort()
    .join('|');
}

function patchMemoryStokFisikCacheWithDiff(skus: string[], liveRows: StockRealtimeItem[]): string[] {
  const cleanSkus = Array.from(new Set(skus.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)));
  if (cleanSkus.length === 0) return [];
  if (!memoryStokFisikCache) return [];

  const targetSet = new Set(cleanSkus);
  const oldBySku = new Map<string, StockRealtimeItem[]>();
  const newBySku = new Map<string, StockRealtimeItem[]>();
  cleanSkus.forEach((s) => {
    oldBySku.set(s, []);
    newBySku.set(s, []);
  });

  const keptRows: StockRealtimeItem[] = [];
  for (let i = 0; i < memoryStokFisikCache.length; i++) {
    const row = memoryStokFisikCache[i];
    const key = String(row.sku || '').trim().toUpperCase();
    if (targetSet.has(key)) {
      oldBySku.get(key)!.push(row);
    } else {
      keptRows.push(row);
    }
  }

  const incomingActive: StockRealtimeItem[] = [];
  for (let i = 0; i < (liveRows || []).length; i++) {
    const row = liveRows[i];
    const key = String(row.sku || '').trim().toUpperCase();
    if (!targetSet.has(key) || (Number(row.sisa_stok) || 0) === 0) continue;
    newBySku.get(key)!.push(row);
    incomingActive.push(row);
  }

  const mutatedSkus: string[] = [];
  for (let i = 0; i < cleanSkus.length; i++) {
    const sku = cleanSkus[i];
    const prevSig = buildPhysicalStockSignatureForSku(oldBySku.get(sku) || []);
    const nextSig = buildPhysicalStockSignatureForSku(newBySku.get(sku) || []);
    if (prevSig !== nextSig) {
      mutatedSkus.push(sku);
    }
  }

  if (mutatedSkus.length > 0) {
    memoryStokFisikCache = keptRows.concat(incomingActive);
    memoryStokFisikLastFetch = Date.now();
  }
  return mutatedSkus;
}

export function patchMemoryStokFisikCacheForSkus(skus: string[], liveRows: StockRealtimeItem[]): boolean {
  if (!memoryStokFisikCache) return true;
  return patchMemoryStokFisikCacheWithDiff(skus, liveRows).length > 0;
}

export async function fetchSupabaseStokFisikDirect(forceRefresh = false): Promise<StockRealtimeItem[]> {
  // SWR: return in-memory cache if fresh within 2 minutes and not forcing refresh
  if (!forceRefresh && memoryStokFisikCache && memoryStokFisikCache.length > 0 && Date.now() - memoryStokFisikLastFetch < 2 * 60 * 1000) {
    return memoryStokFisikCache;
  }

  // Low-Egress SWR Local Database (IndexedDB) check:
  // If local snapshot is already synced with v6, verify/patch via 250-byte watermark delta sync instead of downloading all rows!
  if (!forceRefresh) {
    try {
      const hasV6Sync = typeof window !== 'undefined' && localStorage.getItem('wms_loc_sync_v6_done') === 'true';
      if (hasV6Sync) {
        await syncSmartLowEgressCache().catch(() => {});
        const localDbStock = await getAllInventoryStocksFromLocalDb();
        if (localDbStock && localDbStock.length > 0) {
          memoryStokFisikCache = localDbStock;
          memoryStokFisikLastFetch = Date.now();
          return localDbStock;
        }
      }
    } catch (err) {
      console.warn('Error reading physical stock from local indexedDB:', err);
    }
  }

  try {
    // 1. Prioritize querying from Supabase stok_real_fisik view directly.
    const allRows = await fetchAllStockRealtime(50000, true);
    
    if (allRows && allRows.length > 0) {
      memoryStokFisikCache = allRows;
      memoryStokFisikLastFetch = Date.now();
      // Auto-save snapshot to IndexedDB in background
      saveInventoryStocksToLocalDb(allRows).catch(() => {});
      return allRows;
    }
  } catch (err) {
    console.error('Error fetching direct fizik stok from Supabase:', err);
  }

  // Offline fallback to IndexedDB if network failed
  if (!memoryStokFisikCache || memoryStokFisikCache.length === 0) {
    try {
      const localDbStock = await getAllInventoryStocksFromLocalDb();
      if (localDbStock && localDbStock.length > 0) {
        memoryStokFisikCache = localDbStock;
        return localDbStock;
      }
    } catch {}
  }

  return memoryStokFisikCache || [];
}

/**
 * Fetch all realtime stock across all locations with chunked pagination to load 100% of rows
 */
export async function fetchAllStockRealtime(maxRows = 50000, skipDirectCache = false): Promise<StockRealtimeItem[]> {
  if (!skipDirectCache) {
    try {
      const directRows = await fetchSupabaseStokFisikDirect();
      if (directRows && directRows.length > 0) {
        return directRows;
      }
    } catch (e) {
      console.warn('Direct fetch error, trying fallback:', e);
    }
  }

  const dedupMap = new Map<string, StockRealtimeItem>();
  const pageSize = 1000;
  let offset = 0;

  // 1. Try querying stok_realtime or stok_real_fisik with deterministic ordering (order=sku.asc,lokasi.asc)
  const targetTables = ['stok_real_fisik', 'stok_realtime'];
  let successfulTable: string | null = null;

  for (const tableName of targetTables) {
    try {
      offset = 0;
      dedupMap.clear();
      let hasData = false;

      while (offset < maxRows) {
        const batchPromises = [];
        const batchSize = 2;
        for (let i = 0; i < batchSize && offset < maxRows; i++) {
          const currentLimit = Math.min(pageSize, maxRows - offset);
          batchPromises.push(
            supabaseFetch<StockRealtimeItem[]>(
              tableName,
              'GET',
              null,
              `sisa_stok=neq.0&select=sku,nama_produk,size,lokasi,area,sisa_stok,updated_at&order=sku.asc,lokasi.asc&limit=${currentLimit}&offset=${offset}`
            ).catch(() => null) // Catch individual failures
          );
          offset += currentLimit;
        }

        const results = await Promise.all(batchPromises);
        let breakLoop = false;

        for (const chunk of results) {
          if (chunk === null) continue; // Skip failed chunk, don't break
          if (!Array.isArray(chunk) || chunk.length === 0) {
            breakLoop = true;
            break;
          }
          hasData = true;
          for (const item of chunk) {
            const sku = (item.sku || '').trim().toUpperCase();
            const rawLokasi = (item.lokasi || 'Warehouse').trim();
            const cleanLokasi = rawLokasi.toUpperCase();
            const rawArea = (item.area || '').trim();
            if (!sku) continue;
            // Exact composite key of stok_real_fisik view (sku, lokasi, area) prevents pagination duplicate double-counting
            const viewKey = `${sku}__${rawLokasi}__${rawArea}`;
            dedupMap.set(viewKey, {
              sku,
              nama_produk: item.nama_produk || item.sku,
              size: item.size || '-',
              lokasi: cleanLokasi,
              area: getAreaFromLokasi(cleanLokasi),
              sisa_stok: Number(item.sisa_stok) || 0,
              updated_at: item.updated_at,
            });
          }
          if (chunk.length < pageSize) {
            breakLoop = true;
          }
        }
        if (breakLoop) break;
      }

      if (hasData && dedupMap.size > 0) {
        successfulTable = tableName;
        // Merge any rows that share the same canonical (SKU, LOKASI) across split raw area/casing
        const mergedByLoc = new Map<string, StockRealtimeItem>();
        dedupMap.forEach((row) => {
          const locKey = `${row.sku}__${row.lokasi.toUpperCase()}`;
          const prev = mergedByLoc.get(locKey);
          if (!prev) {
            mergedByLoc.set(locKey, { ...row });
          } else {
            prev.sisa_stok = (Number(prev.sisa_stok) || 0) + (Number(row.sisa_stok) || 0);
            if (row.updated_at && (!prev.updated_at || row.updated_at > prev.updated_at)) {
              prev.updated_at = row.updated_at;
            }
          }
        });
        return Array.from(mergedByLoc.values()).filter((r) => (Number(r.sisa_stok) || 0) !== 0);
      }
    } catch (err) {
      console.warn(`Error fetching ${tableName} from Supabase:`, err);
    }
  }

  // 2. Resilient fallback: calculate dynamically from 100% of log_produk records
  try {
    const logs = await fetchAllLogs(maxRows);
    const stockMap = new Map<string, StockRealtimeItem>();

    for (const log of logs) {
      const sku = (log.sku || '').trim().toUpperCase();
      if (!sku) continue;
      const lokasi = (log.lokasi || 'Warehouse').trim();
      const area = getAreaFromLokasi(lokasi);
      const key = `${sku}__${lokasi.toUpperCase()}`;

      const qty = Number(log.qty) || 0;
      const type = (log.type || '').toUpperCase();
      const delta = type === 'IN' || type === 'ADJ_IN' ? qty : type === 'OUT' || type === 'ADJ_OUT' ? -qty : 0;

      if (!stockMap.has(key)) {
        stockMap.set(key, {
          sku,
          nama_produk: log.nama_produk || sku,
          size: log.size || '-',
          lokasi,
          area,
          sisa_stok: delta,
          updated_at: log.created_at,
        });
      } else {
        const item = stockMap.get(key)!;
        item.sisa_stok += delta;
      }
    }
    return Array.from(stockMap.values());
  } catch {
    return [];
  }
}

/**
 * Fetch and manage users with role-based permissions in Supabase
 */
export async function fetchSupabaseUsers(): Promise<WmsUser[]> {
  return fetchWmsUsersFromSupabase();
}

export async function saveSupabaseUser(user: WmsUser, originalUsername?: string): Promise<{ success: boolean; message?: string }> {
  return saveWmsUserToSupabase(user, originalUsername);
}

export async function deleteSupabaseUser(username: string, id?: string): Promise<{ success: boolean; message?: string }> {
  return deleteWmsUserFromSupabase(username, id);
}

// Satu-satunya akun default bawaan sistem adalah warehouse (Pemilik Sistem)
export const DEFAULT_WMS_USERS: WmsUser[] = [
  { username: 'warehouse', name: 'Warehouse (Owner)', role: 'Superadmin', password: 'admin123' },
];

/**
 * Universal SHA-256 function with pure JS fallback
 * Works across HTTPS, localhost, AND plain HTTP on local LAN IP (mobile/scanner devices)
 */
export async function computeSha256(text: string): Promise<string> {
  if (!text) return '';

  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(text);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {}
  }

  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const words: number[] = [];
  const asciiBitLength = text.length * 8;
  let hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  for (let i = 0; i < text.length; i++) {
    words[i >> 2] |= text.charCodeAt(i) << ((3 - (i % 4)) * 8);
  }
  words[asciiBitLength >> 5] |= 0x80 << (24 - (asciiBitLength % 32));
  words[(((asciiBitLength + 64) >> 9) << 4) + 15] = asciiBitLength;

  for (let i = 0; i < words.length; i += 16) {
    const w: number[] = [];
    for (let j = 0; j < 16; j++) {
      w[j] = words[i + j] | 0;
    }
    for (let j = 16; j < 64; j++) {
      const s0 = rightRotate(w[j - 15], 7) ^ rightRotate(w[j - 15], 18) ^ (w[j - 15] >>> 3);
      const s1 = rightRotate(w[j - 2], 17) ^ rightRotate(w[j - 2], 19) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
    }

    let a = hash[0], b = hash[1], c = hash[2], d = hash[3];
    let e = hash[4], f = hash[5], g = hash[6], h = hash[7];

    for (let j = 0; j < 64; j++) {
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ ((~e) & g);
      const temp1 = (h + S1 + ch + k[j] + w[j]) | 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    hash[0] = (hash[0] + a) | 0;
    hash[1] = (hash[1] + b) | 0;
    hash[2] = (hash[2] + c) | 0;
    hash[3] = (hash[3] + d) | 0;
    hash[4] = (hash[4] + e) | 0;
    hash[5] = (hash[5] + f) | 0;
    hash[6] = (hash[6] + g) | 0;
    hash[7] = (hash[7] + h) | 0;
  }

  let result = '';
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j >= 0; j--) {
      const byte = (hash[i] >> (j * 8)) & 255;
      result += (byte < 16 ? '0' : '') + byte.toString(16);
    }
  }
  return result;
}

/**
 * Verify user login directly via Supabase wms_users table (fast & secure, Supabase = Frontend)
 */
export async function verifySupabaseLogin(
  username: string,
  password?: string
): Promise<{
  success: boolean;
  token: string;
  user: string;
  name?: string;
  role: UserRole;
  permissions?: Partial<UserPermissions>;
  nik?: string;
  store_code?: string;
  store_name?: string;
  no_hp?: string;
  email?: string;
  account_type?: AccountType;
  allowed_warehouse_ids?: string[];
  hr_scope?: HrScope;
  message?: string;
}> {
  const cleanUser = username.trim().toLowerCase();
  const cleanPass = (password || '').trim();

  const sbClient = getSupabaseClient();
  
  // 0. Use native Supabase Auth if valid email format is provided
  if (cleanUser.includes('@') && cleanPass) {
    try {
      const { data, error } = await sbClient.auth.signInWithPassword({
        email: cleanUser,
        password: cleanPass
      });
      if (!error && data.session) {
        return {
          success: true,
          token: data.session.access_token,
          user: data.user.email || cleanUser,
          name: data.user.email?.split('@')[0] || cleanUser,
          role: 'Superadmin',
          permissions: { ...ALL_PERMISSIONS },
          message: 'Berhasil login via Supabase Auth'
        };
      }
    } catch (err) {
      console.warn('Native Supabase auth check completed, evaluating wms_users table:', err);
    }
  }

  // Hash password for comparison (SHA-256 with universal fallback)
  let hashedPass = cleanPass;
  if (cleanPass) {
    try {
      hashedPass = await computeSha256(cleanPass);
    } catch (err) {
      console.warn('computeSha256 error:', err);
    }
  }

  // 1. Direct check in Supabase wms_users table (supports Username or NIK)
  try {
    const data = await supabaseFetch<WmsUser[]>(
      'wms_users',
      'GET',
      null,
      `or=(username.ilike.${encodeURIComponent(cleanUser)},nik.ilike.${encodeURIComponent(cleanUser)})&limit=1`
    );

    if (data && data.length > 0) {
      const u = data[0];
      
      const role = u.role || 'Operator';
      const lowerU = u.username.toLowerCase().trim();
      const p = (u.permissions || {}) as any;

      // Resolve linked store and contact details
      let storeCode = u.store_code || p.store_code || p._store_code || '';
      let storeName = u.store_name || p.store_name || p._store_name || '';
      const isNonStoreChoco = isNonStoreChocoAccount({ username: lowerU, role });
      if (isNonStoreChoco && (storeName.toLowerCase() === lowerU || storeCode.toLowerCase() === lowerU)) {
        storeCode = '';
        storeName = '';
      }
      if (!storeName && !isNonStoreChoco && (role === 'Store' || (lowerU.startsWith('choco') && lowerU !== 'chocoadm'))) {
        const auto = resolveStoreDetails(u.name || u.username, u.username);
        storeCode = auto.store_code;
        storeName = auto.store_name;
      }

      const isStoreAccount =
        !isNonStoreChoco &&
        (role.toLowerCase() === 'store' ||
          role.toLowerCase() === 'outlet' ||
          role.toLowerCase() === 'toko' ||
          (lowerU.startsWith('choco') && lowerU !== 'chocoadm') ||
          Boolean(storeCode || storeName));

      const isUserSuper =
        !isStoreAccount &&
        (role.toLowerCase() === 'superadmin' ||
          lowerU === 'warehouse' ||
          lowerU === 'chocoadm' ||
          (u.nik && u.nik.toLowerCase() === 'wh0001'));

      // Password verification
      // A password is valid ONLY if input is not empty and matches plaintext or SHA-256 hash in DB.
      // If DB has no password recorded at all, fallback to default '123456'.
      const isMatch = Boolean(
        cleanPass &&
        (
          (u.password && (u.password === cleanPass || u.password === hashedPass)) ||
          (!u.password && cleanPass === '123456')
        )
      );

      if (!isMatch) {
        return {
          success: false,
          token: '',
          user: username,
          role: isUserSuper ? 'Superadmin' : role,
          message: 'Password salah untuk akun ini.',
        };
      }

      const effectiveUserNik = isStoreAccount ? undefined : (u.nik || undefined);
      if (typeof window !== 'undefined') {
        if (effectiveUserNik) {
          localStorage.setItem('wms_user_nik', effectiveUserNik);
        } else {
          localStorage.removeItem('wms_user_nik');
        }
      }

      const rawDbName = (u.name || '').trim();
      const isPoisonedWarehouseName =
        isStoreAccount &&
        ['warehouse', 'warehouse admin', 'wh0001'].includes(rawDbName.toLowerCase());
      const resolvedName =
        rawDbName &&
        !isPoisonedWarehouseName &&
        rawDbName.toLowerCase() !== lowerU &&
        !rawDbName.toLowerCase().startsWith('wh00')
          ? rawDbName
          : (isStoreAccount ? storeName : '') ||
            getUserPersonName(u.username) ||
            (!isStoreAccount ? getUserPersonName(u.nik) : '') ||
            (!isPoisonedWarehouseName ? rawDbName : '') ||
            u.username;

      const userDefaultPerms = ROLE_DEFAULT_PERMISSIONS[role] || ROLE_DEFAULT_PERMISSIONS['Operator'] || {};
      const resolvedPerms = isUserSuper
        ? { ...ALL_PERMISSIONS }
        : { ...userDefaultPerms, ...(u.permissions || {}) };

      const phone = u.no_hp || u.phone || p.phone || p.no_hp || '';
      const email = u.email || p.email || '';

      const rawAccountType = (u.account_type || p._account_type || undefined) as AccountType | undefined;
      const validAccountType: AccountType | undefined =
        rawAccountType === 'employee' ||
        rawAccountType === 'store' ||
        rawAccountType === 'shared_ops' ||
        rawAccountType === 'admin_management'
          ? rawAccountType
          : undefined;
      const resolvedAccountType: AccountType = isStoreAccount
        ? 'store'
        : validAccountType || (isUserSuper ? 'admin_management' : effectiveUserNik ? 'employee' : 'shared_ops');

      const rawAllowedWh = u.allowed_warehouse_ids ?? p._allowed_warehouse_ids;
      const allowedWarehouseIds: string[] | undefined = Array.isArray(rawAllowedWh)
        ? rawAllowedWh.map((x: any) => String(x || '').trim()).filter(Boolean)
        : undefined;

      const rawHrScope = (u.hr_scope || p._hr_scope || undefined) as HrScope | undefined;
      const resolvedHrScope: HrScope = isUserSuper
        ? 'all'
        : isStoreAccount
        ? 'none'
        : rawHrScope === 'none' || rawHrScope === 'self' || rawHrScope === 'warehouse' || rawHrScope === 'all'
        ? rawHrScope
        : resolvedAccountType === 'employee'
        ? 'self'
        : 'none';

      const cleanLoginPerms: any = { ...resolvedPerms };
      delete cleanLoginPerms.store_code;
      delete cleanLoginPerms._store_code;
      delete cleanLoginPerms.store_name;
      delete cleanLoginPerms._store_name;
      delete cleanLoginPerms.phone;
      delete cleanLoginPerms.no_hp;
      delete cleanLoginPerms.email;
      delete cleanLoginPerms._account_type;
      delete cleanLoginPerms._allowed_warehouse_ids;
      delete cleanLoginPerms._hr_scope;

      const token = `sb_tok_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      return {
        success: true,
        token,
        user: u.username,
        name: resolvedName,
        role: isUserSuper ? 'Superadmin' : role,
        permissions: cleanLoginPerms,
        nik: effectiveUserNik,
        store_code: storeCode || undefined,
        store_name: storeName || undefined,
        no_hp: phone || undefined,
        email: email || undefined,
        account_type: resolvedAccountType,
        allowed_warehouse_ids: allowedWarehouseIds,
        hr_scope: resolvedHrScope,
        message: 'Login berhasil (terverifikasi dari Supabase wms_users)',
      };
    }
  } catch (err) {
    console.warn('Supabase wms_users query error:', err);
  }

  // 2. Fallback check for default system accounts
  const localDefault = DEFAULT_WMS_USERS.find(
    (u) =>
      u.username.toLowerCase() === cleanUser ||
      (u.nik && u.nik.toLowerCase() === cleanUser) ||
      (cleanUser.includes('@') && u.username.toLowerCase().includes(cleanUser))
  );
  if (localDefault) {
    const isUserSuper =
      localDefault.role === 'Superadmin' ||
      localDefault.username.toLowerCase() === 'admin' ||
      localDefault.username.toLowerCase() === 'superadmin' ||
      localDefault.username.toLowerCase() === 'chocoadm' ||
      localDefault.username.toLowerCase() === 'admin2' ||
      localDefault.username.toLowerCase() === 'warehouse';

    const isMatch = Boolean(
      cleanPass &&
      (
        (localDefault.password && (localDefault.password === cleanPass || localDefault.password === hashedPass)) ||
        (!localDefault.password && cleanPass === '123456')
      )
    );

    if (isMatch) {
      return {
        success: true,
        token: `sb_tok_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        user: localDefault.username,
        name: localDefault.name || localDefault.username,
        role: isUserSuper ? 'Superadmin' : (localDefault.role || 'Operator'),
        permissions: isUserSuper ? { ...ALL_PERMISSIONS } : { ...(ROLE_DEFAULT_PERMISSIONS[localDefault.role || 'Operator'] || {}) },
        nik: localDefault.nik,
        message: 'Login berhasil (fallback sistem)',
      };
    }
  }

  return {
    success: false,
    token: '',
    user: cleanUser,
    role: 'Operator',
    message: 'Username atau password salah! Silakan periksa kembali.',
  };
}

/**
 * Store Code to Full Name dictionary for auto-resolving store details
 */
export const WMS_STORE_CODE_MAP: Record<string, string> = {
  GAIA: 'Gaia Pontianak',
  BTS: 'By The Sea PIK',
  CPJ: 'Central Park Jakarta',
  CWS: 'Ciputra World Surabaya',
  DPM: 'Deli Park Medan',
  GST: 'Gading Serpong Tangerang',
  LMP: 'Lippo Mall Puri',
  LVL: 'La Vela Tangerang',
  LVT: 'La Vela Tangerang',
  LWS: 'Living World Tangerang',
  LWT: 'Living World Tangerang',
  BLWS: 'Bazaar Living World Tangerang',
  MKG: 'Mall Kelapa Gading',
  NSJ: 'Neo Soho Jakarta',
  PHB: 'Paskal Hyper Square Bandung',
  PIM: 'Pondok Indah Mall',
  PMS: 'Pakuwon Mall Surabaya',
  BPMS: 'Bazaar Pakuwon Mall Surabaya',
  SPM: 'Sun Plaza Medan',
  TP: 'Tunjungan Plaza Surabaya',
  KYTE: 'Kyte',
  SMS: 'Bazaar Summarecon Mall Serpong',
  EPM: 'Bazaar Emporium Pluit Mall',
  BEMP: 'Bazaar Emporium Pluit Mall',
};

const CANONICAL_STORE_CODE_BY_ALIAS: Record<string, string> = {
  LWT: 'LWS',
  LVT: 'LVL',
  BLWS: 'B-LWS',
  BPMS: 'B-PMS',
  BEMP: 'EPM',
};

export function resolveStoreDetails(storeNameOrCode?: string, username?: string): { store_code: string; store_name: string } {
  const target = (storeNameOrCode || username || '').trim();
  if (!target) return { store_code: '', store_name: '' };
  const upper = target.toUpperCase().replace(/\s+/g, '').replace(/[-_]/g, '');
  const lower = target.toLowerCase().replace(/[\s\-_]/g, '');
  const isBazaarTarget =
    lower.includes('bazaar') ||
    lower.includes('bazar') ||
    /^b[-_][a-z]{2,5}$/i.test(target) ||
    upper === 'BLWS' ||
    upper === 'CHOCOBLWS' ||
    upper === 'BPMS' ||
    upper === 'CHOCOBPMS' ||
    upper === 'BEMP' ||
    upper === 'EPM' ||
    upper === 'CHOCOEPM' ||
    upper === 'SMS' ||
    upper === 'CHOCOSMS';

  // 1. Direct code match
  if (WMS_STORE_CODE_MAP[upper]) {
    return {
      store_code: CANONICAL_STORE_CODE_BY_ALIAS[upper] || upper,
      store_name: WMS_STORE_CODE_MAP[upper],
    };
  }
  if (upper.startsWith('CHOCO')) {
    const code = upper.substring(5);
    if (WMS_STORE_CODE_MAP[code]) {
      return {
        store_code: CANONICAL_STORE_CODE_BY_ALIAS[code] || code,
        store_name: WMS_STORE_CODE_MAP[code],
      };
    }
  }

  // 1B. Isolasi khusus outlet Bazaar agar tidak pernah tertimpa store reguler
  if (isBazaarTarget) {
    if (lower.includes('livingworld') || lower.includes('blws') || lower.includes('lws') || lower.includes('lwt')) {
      return { store_code: 'B-LWS', store_name: 'Bazaar Living World Tangerang' };
    }
    if (lower.includes('pakuwon') || lower.includes('bpms') || lower.includes('pms')) {
      return { store_code: 'B-PMS', store_name: 'Bazaar Pakuwon Mall Surabaya' };
    }
    if (lower.includes('emporium') || lower.includes('epm') || lower.includes('bemp')) {
      return { store_code: 'EPM', store_name: 'Bazaar Emporium Pluit Mall' };
    }
    if (lower.includes('summarecon') || lower.includes('sms')) {
      return { store_code: 'SMS', store_name: 'Bazaar Summarecon Mall Serpong' };
    }
    return { store_code: upper.slice(0, 10), store_name: target };
  }

  // 2. Full name match (hanya outlet non-Bazaar)
  const entry = Object.entries(WMS_STORE_CODE_MAP).find(([code, fullName]) => {
    if (fullName.toLowerCase().includes('bazaar') || code === 'BLWS' || code === 'BPMS' || code === 'EPM' || code === 'BEMP' || code === 'SMS') {
      return false;
    }
    const compactName = fullName.toUpperCase().replace(/\s+/g, '');
    return fullName.toUpperCase() === upper || upper === compactName || upper.includes(compactName);
  });
  if (entry) {
    return {
      store_code: CANONICAL_STORE_CODE_BY_ALIAS[entry[0]] || entry[0],
      store_name: entry[1],
    };
  }

  // 3. Substring aliases (hanya untuk store reguler karena Bazaar sudah diisolasi di langkah 1B)
  if (lower.includes('serpong') || lower.includes('gst')) return { store_code: 'GST', store_name: 'Gading Serpong Tangerang' };
  if (lower.includes('centralpark') || lower.includes('cpj')) return { store_code: 'CPJ', store_name: 'Central Park Jakarta' };
  if (lower.includes('lippo') || lower.includes('lmp')) return { store_code: 'LMP', store_name: 'Lippo Mall Puri' };
  if (lower.includes('ciputra') || lower.includes('cws')) return { store_code: 'CWS', store_name: 'Ciputra World Surabaya' };
  if (lower.includes('lavela') || lower.includes('lvl') || lower.includes('lvt')) return { store_code: 'LVL', store_name: 'La Vela Tangerang' };
  if (lower.includes('livingworld') || lower.includes('lws') || lower.includes('lwt')) return { store_code: 'LWS', store_name: 'Living World Tangerang' };
  if (lower.includes('kelapa') || lower.includes('mkg')) return { store_code: 'MKG', store_name: 'Mall Kelapa Gading' };
  if (lower.includes('bythesea') || lower.includes('bts')) return { store_code: 'BTS', store_name: 'By The Sea PIK' };
  if (lower.includes('pontianak') || lower.includes('gaia')) return { store_code: 'GAIA', store_name: 'Gaia Pontianak' };
  if (lower.includes('paskal') || lower.includes('phb')) return { store_code: 'PHB', store_name: 'Paskal Hyper Square Bandung' };
  if (lower.includes('pondok') || lower.includes('pim')) return { store_code: 'PIM', store_name: 'Pondok Indah Mall' };
  if (lower.includes('pakuwon') || lower.includes('pms')) return { store_code: 'PMS', store_name: 'Pakuwon Mall Surabaya' };
  if (lower.includes('tunjungan') || lower.includes('tp')) return { store_code: 'TP', store_name: 'Tunjungan Plaza Surabaya' };
  if (lower.includes('deli') || lower.includes('dpm')) return { store_code: 'DPM', store_name: 'Deli Park Medan' };
  if (lower.includes('sun') || lower.includes('spm')) return { store_code: 'SPM', store_name: 'Sun Plaza Medan' };
  if (lower.includes('neo') || lower.includes('nsj')) return { store_code: 'NSJ', store_name: 'Neo Soho Jakarta' };

  return { store_code: upper.slice(0, 10), store_name: target };
}

/**
 * Fetch list of WMS users directly from Supabase (Database = Frontend Source of Truth)
 * Uses select=* to prevent schema mismatches if optional columns are absent in Supabase table
 */
export async function fetchWmsUsersFromSupabase(): Promise<WmsUser[]> {
  try {
    const data = await supabaseFetch<WmsUser[]>(
      'wms_users',
      'GET',
      null,
      'select=*&order=created_at.asc'
    );
    if (data && Array.isArray(data) && data.length > 0) {
      // Deduplicate by case-insensitive username just in case stale duplicates exist in DB
      const seen = new Map<string, WmsUser>();
      for (const raw of data) {
        const u = { ...raw };
        const key = (u.username || '').toLowerCase().trim();
        if (!key) continue;

        // Auto-resolve store info from columns or JSONB permissions
        const p = (u.permissions || {}) as any;

        // Respect explicit column values if defined (even if empty string)
        const phone = u.no_hp !== undefined && u.no_hp !== null ? u.no_hp : (u.phone !== undefined && u.phone !== null ? u.phone : (p.phone || p.no_hp || ''));
        const email = u.email !== undefined && u.email !== null ? u.email : (p.email || '');

        let storeCode = u.store_code !== undefined && u.store_code !== null ? u.store_code : (p.store_code || p._store_code || '');
        let storeName = u.store_name !== undefined && u.store_name !== null ? u.store_name : (p.store_name || p._store_name || '');

        const isNonStoreChoco = isNonStoreChocoAccount({ username: key, role: u.role });
        if (isNonStoreChoco && (String(storeName).toLowerCase() === key || String(storeCode).toLowerCase() === key)) {
          storeCode = '';
          storeName = '';
        }

        if (!storeName && !isNonStoreChoco && (u.role === 'Store' || (key.startsWith('choco') && key !== 'chocoadm'))) {
          const auto = resolveStoreDetails(u.name || key, key);
          storeCode = storeCode || auto.store_code;
          storeName = storeName || auto.store_name;
        }

        const resolvedUserName =
          u.name && u.name.trim().toLowerCase() !== key
            ? u.name.trim()
            : getUserPersonName(key) || u.name || key;

        // Clean permissions dictionary by omitting non-permission metadata fields
        const rawAccountType = (u.account_type || p._account_type || undefined) as AccountType | undefined;
        const validAccountType: AccountType | undefined =
          rawAccountType === 'employee' ||
          rawAccountType === 'store' ||
          rawAccountType === 'shared_ops' ||
          rawAccountType === 'admin_management'
            ? rawAccountType
            : undefined;
        const rawAllowedWh = u.allowed_warehouse_ids ?? p._allowed_warehouse_ids;
        const allowedWarehouseIds: string[] | undefined = Array.isArray(rawAllowedWh)
          ? rawAllowedWh.map((x: any) => String(x || '').trim()).filter(Boolean)
          : undefined;
        const rawHrScope = (u.hr_scope || p._hr_scope || undefined) as HrScope | undefined;
        const validHrScope: HrScope | undefined =
          rawHrScope === 'none' ||
          rawHrScope === 'self' ||
          rawHrScope === 'warehouse' ||
          rawHrScope === 'all'
            ? rawHrScope
            : undefined;

        const cleanPerms: any = { ...p };
        delete cleanPerms.store_code;
        delete cleanPerms._store_code;
        delete cleanPerms.store_name;
        delete cleanPerms._store_name;
        delete cleanPerms.phone;
        delete cleanPerms.no_hp;
        delete cleanPerms.email;
        delete cleanPerms._account_type;
        delete cleanPerms._allowed_warehouse_ids;
        delete cleanPerms._hr_scope;

        const defaultRolePerms = ROLE_DEFAULT_PERMISSIONS[u.role || 'Operator'] || {};
        const hasBooleanKeys = Object.keys(cleanPerms).some((k) => typeof cleanPerms[k] === 'boolean');
        const resolvedPermissions =
          u.role?.toLowerCase() === 'superadmin'
            ? { ...ALL_PERMISSIONS }
            : hasBooleanKeys
            ? { ...defaultRolePerms, ...cleanPerms }
            : { ...defaultRolePerms };

        const normalized: WmsUser = {
          ...u,
          name: resolvedUserName,
          store_code: storeCode || undefined,
          store_name: storeName || undefined,
          no_hp: phone || undefined,
          email: email || undefined,
          phone: phone || undefined,
          account_type: validAccountType,
          allowed_warehouse_ids: allowedWarehouseIds,
          hr_scope: validHrScope,
          permissions: resolvedPermissions,
        };

        seen.set(key, normalized);
      }

      // Ensure default system accounts (admin, superadmin, etc.) are present if not in DB
      for (const defUser of DEFAULT_WMS_USERS) {
        const defKey = defUser.username.toLowerCase().trim();
        if (!seen.has(defKey)) {
          seen.set(defKey, {
            ...defUser,
            permissions:
              defUser.role === 'Superadmin'
                ? { ...ALL_PERMISSIONS }
                : { ...(ROLE_DEFAULT_PERMISSIONS[defUser.role || 'Operator'] || {}) },
          });
        }
      }

      const deduplicated = Array.from(seen.values());
      const roleRank: Record<string, number> = {
        superadmin: 1,
        admin: 2,
        manager: 3,
        operator: 4,
        'customer service': 5,
        peminjaman: 6,
        store: 7,
      };
      deduplicated.sort((a, b) => {
        const rankA = roleRank[(a.role || '').toLowerCase()] || 99;
        const rankB = roleRank[(b.role || '').toLowerCase()] || 99;
        if (rankA !== rankB) return rankA - rankB;
        const nikA = (a.nik || a.username || '').toLowerCase();
        const nikB = (b.nik || b.username || '').toLowerCase();
        return nikA.localeCompare(nikB, undefined, { numeric: true, sensitivity: 'base' });
      });
      registerUserNames(deduplicated);
      try {
        localStorage.setItem('wms_local_users', JSON.stringify(deduplicated));
      } catch {}
      return deduplicated;
    }
  } catch (err) {
    console.warn('Could not fetch wms_users from Supabase:', err);
  }

  // Fallback to local cache
  try {
    const local = localStorage.getItem('wms_local_users');
    if (local) {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}

  return DEFAULT_WMS_USERS;
}

/**
 * Save / Upsert WMS user into Supabase wms_users table (Database = Frontend)
 * - Identifies existing user record by UUID id, originalUsername, or current username (case-insensitive).
 * - When updating an existing user, it ALWAYS performs a PATCH by primary key ID, ensuring in-place overwrite.
 * - Only if the user record does not exist in Supabase does it perform an INSERT (POST).
 */
export async function saveWmsUserToSupabase(
  user: WmsUser,
  originalUsername?: string
): Promise<{ success: boolean; message?: string; savedUser?: WmsUser }> {
  const cleanU = user.username.trim();
  const lowerU = cleanU.toLowerCase();

  // Remove from deleted usernames list if user is being created/saved anew
  try {
    const delRaw = localStorage.getItem('wms_deleted_users');
    if (delRaw) {
      const list: string[] = JSON.parse(delRaw);
      const updated = list.filter((s) => s.toLowerCase() !== lowerU);
      localStorage.setItem('wms_deleted_users', JSON.stringify(updated));
    }
  } catch {}

  // Resolve store details
  const storeInfo = resolveStoreDetails(user.store_name || user.store_code || cleanU, cleanU);
  const storeCode = user.store_code ? user.store_code : (user.role === 'Store' ? storeInfo.store_code : null);
  const storeName = user.store_name ? user.store_name : (user.role === 'Store' ? (user.name || storeInfo.store_name) : null);
  const phone = user.no_hp ? user.no_hp : ((user as any).phone ? (user as any).phone : null);
  const email = user.email ? user.email : null;

  // Preserve complete permissions map merged with role defaults
  const userRole = user.role || 'Operator';
  const defaultPerms =
    userRole.toLowerCase() === 'superadmin'
      ? ALL_PERMISSIONS
      : ROLE_DEFAULT_PERMISSIONS[userRole] || ROLE_DEFAULT_PERMISSIONS['Operator'] || {};
  const fullPermissionsDict = {
    ...defaultPerms,
    ...(user.permissions || {}),
  };

  // Embed store & contact info directly inside permissions JSONB to guarantee 100% persistence in Supabase
  const permissionsWithStore: any = {
    ...fullPermissionsDict,
  };

  // Always strip metadata keys first so empty fields do not leak stale data
  delete permissionsWithStore.store_code;
  delete permissionsWithStore._store_code;
  delete permissionsWithStore.store_name;
  delete permissionsWithStore._store_name;
  delete permissionsWithStore.phone;
  delete permissionsWithStore.no_hp;
  delete permissionsWithStore.email;
  delete permissionsWithStore._account_type;
  delete permissionsWithStore._allowed_warehouse_ids;
  delete permissionsWithStore._hr_scope;

  if (storeCode) {
    permissionsWithStore.store_code = storeCode;
    permissionsWithStore._store_code = storeCode;
  }
  if (storeName) {
    permissionsWithStore.store_name = storeName;
    permissionsWithStore._store_name = storeName;
  }
  if (phone) {
    permissionsWithStore.phone = phone;
    permissionsWithStore.no_hp = phone;
  }
  if (email) {
    permissionsWithStore.email = email;
  }
  if (user.account_type) {
    permissionsWithStore._account_type = user.account_type;
  }
  if (Array.isArray(user.allowed_warehouse_ids) && user.allowed_warehouse_ids.length > 0) {
    permissionsWithStore._allowed_warehouse_ids = user.allowed_warehouse_ids;
  }
  if (user.hr_scope) {
    permissionsWithStore._hr_scope = user.hr_scope;
  }

  const corePayload: any = {
    username: cleanU,
    name: user.name || user.username,
    role: user.role || 'Operator',
    permissions: permissionsWithStore,
    updated_at: new Date().toISOString(),
  };

  if (user.nik !== undefined) corePayload.nik = user.nik ? user.nik.trim().toUpperCase() : null;
  if (user.password && user.password.trim() !== '') {
    corePayload.password = user.password.trim();
  }

  // Full payload including optional columns if present in table
  const fullPayload: any = {
    ...corePayload,
    store_code: storeCode,
    store_name: storeName,
    no_hp: phone,
    email: email,
    account_type: user.account_type || null,
    allowed_warehouse_ids:
      Array.isArray(user.allowed_warehouse_ids) && user.allowed_warehouse_ids.length > 0
        ? user.allowed_warehouse_ids
        : null,
    hr_scope: user.hr_scope || null,
  };

  try {
    let targetExistingId: string | null = null;

    // 1. Check existing record by valid UUID id
    if (user.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)) {
      try {
        const found = await supabaseFetch<WmsUser[]>(
          'wms_users',
          'GET',
          null,
          `id=eq.${encodeURIComponent(user.id)}&select=id,username,name`
        );
        if (found && Array.isArray(found) && found.length > 0 && found[0].id) {
          targetExistingId = found[0].id;
        }
      } catch (errFindId) {
        console.warn('Error checking user by ID:', errFindId);
      }
    }

    // 2. If not found by ID, search by originalUsername (case-insensitive)
    if (!targetExistingId && originalUsername && originalUsername.trim()) {
      try {
        const found = await supabaseFetch<WmsUser[]>(
          'wms_users',
          'GET',
          null,
          `username=ilike.${encodeURIComponent(originalUsername.trim())}&select=id,username,name`
        );
        if (found && Array.isArray(found) && found.length > 0 && found[0].id) {
          targetExistingId = found[0].id;
        }
      } catch (errFindOrig) {
        console.warn('Error checking user by originalUsername:', errFindOrig);
      }
    }

    // 3. If still not found, search by current clean username (case-insensitive)
    if (!targetExistingId) {
      try {
        const found = await supabaseFetch<WmsUser[]>(
          'wms_users',
          'GET',
          null,
          `username=ilike.${encodeURIComponent(cleanU)}&select=id,username,name`
        );
        if (found && Array.isArray(found) && found.length > 0 && found[0].id) {
          targetExistingId = found[0].id;
        }
      } catch (errFindCurr) {
        console.warn('Error checking user by current username:', errFindCurr);
      }
    }

    let savedRecord: WmsUser | null = null;

    // IF USER EXISTS IN DATABASE -> PERFORM IN-PLACE UPDATE (PATCH BY PRIMARY KEY ID)
    if (targetExistingId) {
      try {
        const patchRes = await supabaseFetch<WmsUser[]>(
          'wms_users',
          'PATCH',
          fullPayload,
          `id=eq.${encodeURIComponent(targetExistingId)}`,
          true
        );
        if (patchRes && Array.isArray(patchRes) && patchRes.length > 0) {
          savedRecord = patchRes[0];
        }
      } catch (errPatch: any) {
        console.warn('Full PATCH wms_users failed, retrying with core fields + embedded permissions payload:', errPatch?.message);
        try {
          const fallbackRes = await supabaseFetch<WmsUser[]>(
            'wms_users',
            'PATCH',
            corePayload,
            `id=eq.${encodeURIComponent(targetExistingId)}`,
            true
          );
          if (fallbackRes && Array.isArray(fallbackRes) && fallbackRes.length > 0) {
            savedRecord = fallbackRes[0];
          }
        } catch (errFallback) {
          console.warn('Fallback core PATCH also failed:', errFallback);
        }
      }
    } else {
      // BRAND NEW USER -> INSERT (POST)
      if (!fullPayload.password) {
        fullPayload.password = await computeSha256('123456');
        corePayload.password = fullPayload.password;
      }

      try {
        const postRes = await supabaseFetch<WmsUser[]>(
          'wms_users',
          'POST',
          fullPayload,
          'on_conflict=username',
          true
        );
        if (postRes && Array.isArray(postRes) && postRes.length > 0) {
          savedRecord = postRes[0];
        }
        recordActivity({
          module: 'sistem',
          subModule: 'manajemen_user',
          action: 'create',
          severity: 'warning',
          entityType: 'wms_user',
          entityId: String(fullPayload.username || user.username),
          summary: `Tambah/simpan akun pengguna "${fullPayload.username || user.username}" (${fullPayload.role || '-'})`,
          after: { role: fullPayload.role, divisi: fullPayload.divisi, password: fullPayload.password ? '[DISEMBUNYIKAN]' : '' },
        });
      } catch (errPost: any) {
        console.warn('Full POST wms_users failed, retrying with core fields + embedded permissions payload:', errPost?.message);
        try {
          const fallbackRes = await supabaseFetch<WmsUser[]>(
            'wms_users',
            'POST',
            corePayload,
            'on_conflict=username',
            true
          );
          if (fallbackRes && Array.isArray(fallbackRes) && fallbackRes.length > 0) {
            savedRecord = fallbackRes[0];
          }
        } catch (errPostFallback) {
          console.warn('Fallback core POST also failed:', errPostFallback);
        }
      }
    }

    // Sync to local cache (guarantees local persistence)
    try {
      const local = localStorage.getItem('wms_local_users');
      const list: WmsUser[] = local ? JSON.parse(local) : [];
      const finalId = savedRecord?.id || targetExistingId || user.id;
      const updated = list.filter(
        (u) =>
          u.username.toLowerCase() !== lowerU &&
          (!finalId || u.id !== finalId) &&
          (!originalUsername || u.username.toLowerCase() !== originalUsername.toLowerCase())
      );
      updated.push({
        ...corePayload,
        id: finalId,
        password: corePayload.password || user.password,
        store_code: storeCode || undefined,
        store_name: storeName || undefined,
        no_hp: phone || undefined,
        email: email || undefined,
      });
      localStorage.setItem('wms_local_users', JSON.stringify(updated));
    } catch {}

    return { success: true, savedUser: savedRecord || undefined };
  } catch (err: any) {
    console.warn('Could not save wms_user to Supabase table, applying local save fallback:', err);
    // Local save fallback when network or DB fails completely
    try {
      const local = localStorage.getItem('wms_local_users');
      const list: WmsUser[] = local ? JSON.parse(local) : [];
      const finalId = user.id || `local-${Date.now()}`;
      const updated = list.filter(
        (u) =>
          u.username.toLowerCase() !== lowerU &&
          (!originalUsername || u.username.toLowerCase() !== originalUsername.toLowerCase())
      );
      updated.push({
        ...corePayload,
        id: finalId,
        password: corePayload.password || user.password,
        store_code: storeCode || undefined,
        store_name: storeName || undefined,
        no_hp: phone || undefined,
        email: email || undefined,
      });
      localStorage.setItem('wms_local_users', JSON.stringify(updated));
      return { success: true, savedUser: { ...corePayload, id: finalId } };
    } catch {
      return { success: false, message: err?.message || 'Gagal menyimpan data pengguna.' };
    }
  }
}

/**
 * Delete WMS user from Supabase wms_users table (permanently, by ID and case-insensitive username)
 */
export async function deleteWmsUserFromSupabase(
  username: string,
  id?: string
): Promise<{ success: boolean; message?: string }> {
  const trimmed = username.trim();
  const cleanU = trimmed.toLowerCase();
  try {
    // 1. If valid UUID id is present, delete by ID primary key
    if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      try {
        await supabaseFetch<any[]>(
          'wms_users',
          'DELETE',
          null,
          `id=eq.${encodeURIComponent(id)}`,
          true
        );
      } catch (errId) {
        console.warn('Error deleting user by ID:', errId);
      }
    }

    // 2. Also delete by case-insensitive username (ilike) to catch any uppercase/lowercase records
    recordActivity({
      module: 'sistem',
      subModule: 'manajemen_user',
      action: 'delete',
      severity: 'critical',
      entityType: 'wms_user',
      entityId: trimmed,
      summary: `Hapus akun pengguna "${trimmed}"`,
    });
    try {
      await supabaseFetch<any[]>(
        'wms_users',
        'DELETE',
        null,
        `username=ilike.${encodeURIComponent(trimmed)}`,
        true
      );
    } catch (errIlike) {
      console.warn('Error deleting user by username ilike:', errIlike);
    }

    // 3. Fallback exact match if cleanU is different from trimmed
    if (cleanU !== trimmed) {
      try {
        await supabaseFetch<any[]>(
          'wms_users',
          'DELETE',
          null,
          `username=eq.${encodeURIComponent(cleanU)}`,
          true
        );
      } catch {}
    }

    // Persist deleted status in localStorage so system default users do not resurrect
    try {
      const delRaw = localStorage.getItem('wms_deleted_users');
      const delList: string[] = delRaw ? JSON.parse(delRaw) : [];
      if (!delList.includes(cleanU)) {
        delList.push(cleanU);
        localStorage.setItem('wms_deleted_users', JSON.stringify(delList));
      }
    } catch {}

    // Clean up local storage cache as well
    try {
      const local = localStorage.getItem('wms_local_users');
      if (local) {
        const list: WmsUser[] = JSON.parse(local);
        const updated = list.filter(
          (u) =>
            u.username.toLowerCase() !== cleanU &&
            (!id || u.id !== id) &&
            u.username.toLowerCase() !== trimmed.toLowerCase()
        );
        localStorage.setItem('wms_local_users', JSON.stringify(updated));
      }
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.warn('Could not delete wms_user from Supabase table:', err);
    return { success: false, message: err?.message || 'Gagal menghapus pengguna dari Supabase.' };
  }
}

/**
 * Extract a standard ProductItem from any Supabase table row object with varying column names
 */
export function extractProductFromRow(row: Record<string, any>): ProductItem | null {
  if (!row || typeof row !== 'object') return null;

  const sku = String(
    row.sku ||
    row.sku_code ||
    row.kode_produk ||
    row.kode_barang ||
    row.kode ||
    row.code ||
    row.barcode ||
    row.id ||
    ''
  ).trim();

  if (!sku || sku.toLowerCase() === 'undefined' || sku.toLowerCase() === 'null') return null;
  if (sku.startsWith('#') || sku.includes('#')) return null;
  if (sku.toUpperCase() === 'KOLI' || sku.toUpperCase() === 'BOX' || sku.toUpperCase().startsWith('LOK ') || sku.toUpperCase().startsWith('RAK ')) return null;

  let rawNama = String(
    row.nama_produk ||
    row.nama_barang ||
    row.nama ||
    row.product_name ||
    row.name ||
    row.title ||
    row.deskripsi ||
    sku
  ).trim();

  const nama = cleanProductName(rawNama);

  const size = String(
    row.size ||
    row.ukuran ||
    row.varian ||
    row.variant ||
    row.opsi ||
    ''
  ).trim();

  const category = String(
    row.kategori ||
    row.category ||
    row.jenis ||
    'Apparel'
  ).trim();

  const lokasi = String(
    row.lokasi ||
    row.lokasi_rak ||
    row.rak ||
    row.location ||
    row.area ||
    ''
  ).trim();

  // Extract price from direct columns (price, harga, tag_price) or DealPOS Tag Price (TP)
  let price: number | undefined = undefined;
  const directPrice = row.price ?? row.harga ?? row.harga_jual ?? row.harga_produk ?? row.tag_price;
  if (typeof directPrice === 'number' && !isNaN(directPrice) && directPrice > 0) {
    price = directPrice;
  } else if (typeof directPrice === 'string') {
    const cleaned = directPrice.replace(/[^0-9]/g, '');
    if (cleaned) {
      const num = Number(cleaned);
      if (!isNaN(num) && num > 0) price = num;
    }
  }

  // DealPOS channels often store Tag Price in TP (e.g., TP: 550000)
  if (!price && row.dealpos_channels && typeof row.dealpos_channels === 'object') {
    const dp = row.dealpos_channels;
    const tpRaw = dp.TP ?? dp.tag_price ?? dp.TagPrice ?? dp.price ?? dp.harga ?? dp.HARGA ?? dp.Harga;
    if (typeof tpRaw === 'number' && !isNaN(tpRaw) && tpRaw > 0) {
      price = tpRaw;
    } else if (typeof tpRaw === 'string') {
      const cleaned = tpRaw.replace(/[^0-9]/g, '');
      if (cleaned) {
        const num = Number(cleaned);
        if (!isNaN(num) && num > 0) price = num;
      }
    }
  }

  // Extract DealPOS stock & channel comparison numbers if present in table row
  let stokMap: number | undefined = undefined;
  let stokStudio: number | undefined = undefined;
  let stokShp: number | undefined = undefined;
  let stokTtk: number | undefined = undefined;
  let stokIglive: number | undefined = undefined;
  let komparasi: ProductItem['komparasi'] = undefined;
  const d: Record<string, number> = {};
  const b: Record<string, number> = {};

  let dealposMapQty = 0;
  if (row.dealpos_channels && typeof row.dealpos_channels === 'object') {
    const dp = row.dealpos_channels;

    // 1. DealPOS 5-Komparasi (MAP, LIVE, STUDIO, PERMAK, DEFECT)
    const mapVal = Number(dp.MAP ?? dp['Gudang Utama'] ?? dp.Marketplace ?? dp.GUDANG ?? dp.TOTAL ?? 0) || 0;
    dealposMapQty = mapVal;
    const liveVal = Number(dp.LIVE ?? dp['Barang Live'] ?? dp['Sample Live'] ?? 0) || 0;
    const studioVal = Number(dp.STUDIO ?? dp['Sample Studio'] ?? 0) || 0;
    const permakVal = Number(dp.PERMAK ?? dp['Permak / Cuci'] ?? dp.Permak ?? 0) || 0;
    const defectVal = Number(dp.DEFECT ?? dp['Barang Cacat'] ?? dp['Diskon Defect'] ?? dp.Cacat ?? 0) || 0;

    d['MAP'] = mapVal;
    d['Gudang Utama'] = mapVal;
    d['LIVE'] = liveVal;
    d['Barang Live'] = liveVal;
    d['STUDIO'] = studioVal;
    d['Sample Studio'] = studioVal;
    d['PERMAK'] = permakVal;
    d['Permak / Cuci'] = permakVal;
    d['DEFECT'] = defectVal;
    d['Barang Cacat'] = defectVal;

    // Note: DealPOS system quantities belong in d and dealpos_channels, NOT in physical stock fields

    // 2. Offline singles (WH, QC, GA, LOG)
    b['WH'] = Number(dp.WH ?? dp.Warehouse ?? 0) || 0;
    b['QC'] = Number(dp.QC ?? dp['Gudang QC'] ?? 0) || 0;
    b['GA'] = Number(dp.GA ?? dp['Gudang Awal'] ?? 0) || 0;
    b['LOG'] = Number(dp.LOG ?? dp.Logistik ?? 0) || 0;

    // 3. Online singles (WEB, SHP, TPD, TTK, LZD, WOO)
    b['WEB'] = Number(dp.WEB ?? dp.Website ?? dp.cabang?.WEB ?? 0) || 0;
    b['SHP'] = Number(dp.SHP ?? dp.Shopee ?? dp.cabang?.SHP ?? 0) || 0;
    b['TPD'] = Number(dp.TPD ?? dp.Tokopedia ?? dp.cabang?.TPD ?? 0) || 0;
    b['TTK'] = Number(dp.TTK ?? dp.TikTok ?? dp.cabang?.TTK ?? 0) || 0;
    b['LZD'] = Number(dp.LZD ?? dp.Lazada ?? dp.cabang?.LZD ?? 0) || 0;
    b['WOO'] = Number(dp.WOO ?? dp.WooCommerce ?? dp.cabang?.WOO ?? 0) || 0;

    // 4. Store Outlets (LMP, MKG, BTS, CPJ, CWS, LWS, DPM, PHB, PMS, NSJ, PIM, SPM, GAIA, GST, LVL, SMS, PVJ, TP, etc.)
    const STORE_CODES = ['LMP', 'MKG', 'BTS', 'CPJ', 'CWS', 'LWS', 'DPM', 'PHB', 'PMS', 'NSJ', 'PIM', 'SPM', 'GAIA', 'GST', 'LVL', 'SMS', 'PVJ', 'TP'];
    STORE_CODES.forEach((code) => {
      // Hati-hati: dp.TP di dealpos_channels adalah singkatan Tag Price (harga jual mis. 350000), BUKAN stok Tunjungan Plaza!
      const candidateRaw =
        code === 'TP'
          ? dp.cabang?.TP ?? dp.b?.TP ?? (Number(dp.TP) > 0 && Number(dp.TP) < 10000 && !(price > 0 && Number(dp.TP) === price) ? dp.TP : 0)
          : dp[code] ?? dp.cabang?.[code] ?? dp.b?.[code] ?? 0;
      const q = Number(candidateRaw) || 0;
      b[code] = q;
    });

    // Also copy any compact flat non-meta outlet/channel keys directly from dp into b
    const FLAT_SKIP_KEYS = new Set([
      'b', 'd', 'cabang', 'total_stok', 'TOTAL', 'total', 'MAP', 'LIVE', 'STUDIO', 'PERMAK', 'DEFECT',
      'Gudang Utama', 'Barang Live', 'Sample Studio', 'Permak / Cuci', 'Barang Cacat',
      'TP', 'tp', 'tag_price', 'TagPrice', 'price', 'PRICE', 'harga', 'HARGA', 'Harga',
      'hpp', 'HPP', 'cogs', 'COGS', 'unit_price', 'UnitPrice', 'modal', 'MODAL',
      'WH', 'QC', 'GA', 'LOG', 'WEB', 'SHP', 'TPD', 'TTK', 'LZD', 'WOO',
    ]);
    Object.keys(dp).forEach((k) => {
      if (FLAT_SKIP_KEYS.has(k)) return;
      const val = dp[k];
      if (val !== null && val !== undefined && typeof val !== 'object') {
        const num = Number(val);
        if (Number.isFinite(num) && num !== 0 && b[k] === undefined) {
          b[k] = num;
        }
      }
    });

    // Also copy all keys from dp.b if available (legacy bloated format backward compatibility)
    if (dp.b && typeof dp.b === 'object') {
      Object.keys(dp.b).forEach((k) => {
        const n = Number(dp.b[k]) || 0;
        if (k === 'TP' && (n >= 10000 || (price > 0 && n === price))) return;
        b[k] = n;
      });
    }

    // Also copy all keys from dp.cabang if available
    if (dp.cabang && typeof dp.cabang === 'object') {
      Object.keys(dp.cabang).forEach((k) => {
        b[k] = Number(dp.cabang[k]) || 0;
      });
    }

    // Also copy all keys from dp.d if available
    if (dp.d && typeof dp.d === 'object') {
      Object.keys(dp.d).forEach((k) => {
        d[k] = Number(dp.d[k]) || 0;
      });
    }

    komparasi = {
      MAP: { fisik: 0, dp: mapVal },
      LIVE: { fisik: 0, dp: liveVal },
      STUDIO: { fisik: 0, dp: studioVal },
      PERMAK: { fisik: 0, dp: permakVal },
      DEFECT: { fisik: 0, dp: defectVal },
    };
  }

  // Also check existing d and b from row if present
  if (row.d && typeof row.d === 'object') {
    Object.assign(d, row.d);
  }
  if (row.b && typeof row.b === 'object') {
    Object.assign(b, row.b);
  }

  if (stokMap === undefined && row.sisa_stok !== undefined && row.sisa_stok !== null && row.sisa_stok !== '') {
    stokMap = Number(row.sisa_stok);
  }

  // If row has location indicating live channels
  const rowLok = String(row.lokasi || '').toUpperCase();
  const rowArea = String(row.area || '').toUpperCase();
  const rowQty = Number(row.sisa_stok ?? row.qty ?? 0);
  if (rowLok.includes('STUDIO') || rowArea.includes('STUDIO')) {
    stokStudio = (stokStudio || 0) + rowQty;
  }
  if (rowLok.includes('SHOPEE') || rowLok.includes('SHP') || rowArea.includes('SHOPEE')) {
    stokShp = (stokShp || 0) + rowQty;
  }
  if (rowLok.includes('TIKTOK') || rowLok.includes('TTK') || rowArea.includes('TIKTOK')) {
    stokTtk = (stokTtk || 0) + rowQty;
  }
  if (rowLok.includes('IGLIVE') || rowLok.includes('IG LIVE') || rowArea.includes('IGLIVE') || rowArea.includes('IG LIVE')) {
    stokIglive = (stokIglive || 0) + rowQty;
  }

  if (row.komparasi && typeof row.komparasi === 'object') {
    komparasi = row.komparasi;
  } else if (stokMap !== undefined && !komparasi) {
    komparasi = {
      MAP: { fisik: 0, dp: stokMap },
      STUDIO: stokStudio !== undefined ? { fisik: 0, dp: stokStudio } : undefined,
    };
  }

  return {
    k: sku.toUpperCase(),
    sku: sku.toUpperCase(),
    p: nama,
    nama_produk: nama,
    s: size,
    size: size,
    category,
    kategori: category,
    lokasi,
    price,
    stokMap,
    stokStudio,
    stokShp,
    stokTtk,
    stokIglive,
    komparasi,
    d,
    b,
    f: (row.f && typeof row.f === 'object') ? row.f : {},
    l: Array.isArray(row.l) ? row.l : [],
    dealpos_channels: row.dealpos_channels || row.dealpos,
    q: dealposMapQty || Number(row.q || 0),
  };
}

/**
 * Fast in-memory cache for master products
 */
let memoryProductCache: ProductItem[] | null = null;
let memoryProductLastFetch = 0;

/**
 * Fetch master products from Supabase across all potential product tables with parallel loading & memory cache
 * (master_produk, stok_real_fisik, log_produk, etc.)
 */
export async function fetchMasterProductsFromSupabase(maxRowsPerTable = 50000, forceRefresh = false): Promise<ProductItem[]> {
  // 1. SWR In-Memory cache check (fresh within 15 minutes)
  if (!forceRefresh && memoryProductCache && memoryProductCache.length > 0 && Date.now() - memoryProductLastFetch < 15 * 60 * 1000) {
    return memoryProductCache;
  }

  // 2. SWR Local Database (IndexedDB) check: 0ms instant offline load, 0 network egress
  if (!forceRefresh) {
    try {
      const localDbProducts = await getAllProductsFromLocalDb();
      if (localDbProducts && localDbProducts.length > 0) {
        memoryProductCache = localDbProducts;
        memoryProductLastFetch = Date.now();
        return localDbProducts;
      }
    } catch (err) {
      console.warn('Error reading from local indexedDB:', err);
    }
  }

  const productsMap = new Map<string, ProductItem>();
  const { url: supaUrl, key: supaKey } = getStoredSupabaseConfig();

  // 2. Load from localStorage cache first for instant 0ms fallback (ONLY if not force refresh)
  if (!forceRefresh) {
    try {
      const rawProdCache = localStorage.getItem('wms_product_cache');
      if (rawProdCache) {
        const parsed = JSON.parse(rawProdCache);
        if (Array.isArray(parsed)) {
          for (const r of parsed) {
            const item = extractProductFromRow(r);
            if (item && item.k && !isDummyProduct(item)) {
              productsMap.set(item.k.toUpperCase(), item);
            }
          }
        }
      }
      const rawInvCache = localStorage.getItem('wms_cache_inventory_v38');
      if (rawInvCache) {
        const parsed = JSON.parse(rawInvCache);
        if (Array.isArray(parsed)) {
          for (const r of parsed) {
            const item = extractProductFromRow(r);
            if (item && item.k && !isDummyProduct(item)) {
              if (!productsMap.has(item.k.toUpperCase())) {
                productsMap.set(item.k.toUpperCase(), item);
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('Error reading product local cache:', err);
    }
  }

  // 3. Fast Parallel Fetch: fetch master_produk and stok_real_fisik concurrently with targeted column selection
  const pageSize = 1000;

  const fetchMasterTable = async () => {
    let offset = 0;
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
    const batchSize = isMobileViewport ? 3 : 6;
    while (offset < maxRowsPerTable) {
      const batchPromises = [];
      for (let i = 0; i < batchSize && offset < maxRowsPerTable; i++) {
        const off = offset;
        batchPromises.push(
          (async () => {
            let retries = 3;
            while (retries > 0) {
              try {
                const r = await fetch(`${supaUrl}/rest/v1/master_produk?select=sku,nama_produk,kategori,size,price,dealpos_channels&order=sku.asc&limit=${pageSize}&offset=${off}`, {
                  headers: {
                    apikey: supaKey,
                    Authorization: 'Bearer ' + supaKey,
                    'Content-Type': 'application/json',
                  },
                });
                if (r.ok) {
                  return await r.json();
                } else {
                  // Wait and retry if it's a rate limit or server error
                  await new Promise(resolve => setTimeout(resolve, 1000));
                  retries--;
                }
              } catch (err) {
                await new Promise(resolve => setTimeout(resolve, 1000));
                retries--;
              }
            }
            return null; // Return null only after all retries fail
          })()
        );
        offset += pageSize;
      }

      const results = await Promise.all(batchPromises);
      let breakLoop = false;

      for (const rows of results) {
        if (rows === null) {
          // If a request completely failed after retries, we shouldn't abort everything.
          // However, we did miss a page. We just log and continue so we don't drop the rest.
          console.warn('Failed to fetch a page of master products after retries.');
          continue;
        }
        if (!Array.isArray(rows) || rows.length === 0) {
          breakLoop = true;
          break;
        }

        for (const r of rows) {
          const item = extractProductFromRow(r);
          if (item && item.k && !isDummyProduct(item)) {
            const key = item.k.toUpperCase();
            const existing = productsMap.get(key);
            if (!existing) {
              productsMap.set(key, item);
            } else {
              // Master Produk from Supabase is the single source of truth:
              // Always overwrite any stale cached name and size with official master values
              if (item.p && item.p !== item.k) {
                existing.p = item.p;
                existing.nama_produk = item.p;
              }
              // Master selalu menimpa size lama (termasuk Default / kosong) - tanpa filter '-'
              existing.s = item.s || '';
              existing.size = item.s || '';
              if ((!existing.price || existing.price === 0) && item.price !== undefined && item.price > 0) existing.price = item.price;
              if (item.dealpos_channels) {
                existing.dealpos_channels = {
                  ...(typeof existing.dealpos_channels === 'object' ? (existing.dealpos_channels as Record<string, any>) : {}),
                  ...(typeof item.dealpos_channels === 'object' ? (item.dealpos_channels as Record<string, any>) : {}),
                };
              }
              if (item.d && typeof item.d === 'object' && Object.keys(item.d).length > 0) {
                existing.d = { ...((existing.d || {}) as Record<string, number>), ...(item.d as Record<string, number>) };
              }
              if (item.b && typeof item.b === 'object' && Object.keys(item.b).length > 0) {
                existing.b = { ...((existing.b || {}) as Record<string, number>), ...(item.b as Record<string, number>) };
              }
              if (item.stokMap !== undefined && (!existing.stokMap || existing.stokMap === 0)) {
                existing.stokMap = item.stokMap;
              }
              if (item.komparasi && !existing.komparasi) {
                existing.komparasi = item.komparasi;
              }
            }
          }
        }
        if (rows.length < pageSize) {
          breakLoop = true;
        }
      }

      if (breakLoop) break;
    }
  };

  const fetchStockTable = async () => {
    try {
      let allStok: StockRealtimeItem[] | null = null;
      const isMemFresh = Boolean(
        !forceRefresh &&
        memoryStokFisikCache &&
        memoryStokFisikCache.length > 0 &&
        Date.now() - memoryStokFisikLastFetch < 60 * 1000
      );
      if (isMemFresh) {
        allStok = memoryStokFisikCache;
      } else {
        try {
          allStok = await fetchSupabaseStokFisikDirect(forceRefresh);
        } catch {}
      }
      if (!allStok || allStok.length === 0) return;

      // Reset any stale cached locations on existing productsMap items before populating from authoritative stok_real_fisik
      for (const existingItem of productsMap.values()) {
        existingItem.lokasi = '';
        existingItem.locList = [];
        existingItem.stokMap = 0;
        existingItem.stokStudio = 0;
        existingItem.stokShp = 0;
        existingItem.stokTtk = 0;
        existingItem.f = {};
      }

      for (const r of allStok) {
        const qty = Number(r.sisa_stok || 0);
        if (qty <= 0) continue;

        const sku = String(r.sku || '').trim().toUpperCase();
        if (!sku) continue;

        const locClean = r.lokasi ? String(r.lokasi).trim() : '';
        const resolvedArea = getAreaFromLokasi(locClean, r.area);
        const isPickableLoc = locClean ? isWarehouseLocation(locClean, resolvedArea) : false;

        let item = productsMap.get(sku);
        // If product is NOT in master_produk but has real physical stock in warehouse with a valid name,
        // create a valid catalog item so it can be picked, searched, and ordered.
        if (!item) {
          const rawName = String(r.nama_produk || '').trim();
          if (rawName && rawName.toUpperCase() !== sku) {
            const cleanName = cleanProductName(rawName);
            // Look up real category from master products with identical or sibling product name
            let resolvedCat = (r as any).category || (r as any).kategori || '';
            if (!resolvedCat || resolvedCat.toUpperCase() === 'PHYSICAL STOCK') {
              resolvedCat = lookupCategoryByName(cleanName, productsMap) || inferCategoryFromProductName(cleanName);
            }

            const rawSize = r.size && String(r.size).trim();
            const isDef = !rawSize || rawSize === '-' || rawSize.toUpperCase() === 'DEFAULT';
            const resolvedSize = rawSize || '-';

            item = {
              k: sku,
              sku: sku,
              p: cleanName,
              nama_produk: cleanName,
              s: resolvedSize,
              size: resolvedSize,
              category: resolvedCat,
              kategori: resolvedCat,
              lokasi: isPickableLoc ? locClean : '',
              price: 0,
              stokMap: 0,
              locList: isPickableLoc ? [{ lokasi: locClean, qty }] : [],
            };
            productsMap.set(sku, item);
          } else {
            continue;
          }
        }

        if (item && locClean) {
          // Only populate pickable locations (Priority 1 Warehouse/Aksesoris/Transit, Priority 2 Kolian R/V/Z, Priority 3 Blok F) into locList & lokasi
          if (isPickableLoc) {
            if (!item.locList) item.locList = [];
            const locList = item.locList as Array<{ lokasi: string; qty?: number } | string>;
            const existingLoc = locList.find((l: any) =>
              (typeof l === 'string' ? l.toUpperCase() : l.lokasi.toUpperCase()) === locClean.toUpperCase()
            );
            if (!existingLoc) {
              locList.push({ lokasi: locClean, qty });
            } else if (typeof existingLoc === 'object') {
              existingLoc.qty = (existingLoc.qty || 0) + qty;
            }
          }

          // Detect studio / shopee / tiktok physical stock
          const locUpper = locClean.toUpperCase();
          const areaUpper = resolvedArea.toUpperCase();
          if (locUpper.includes('STUDIO') || areaUpper.includes('STUDIO')) {
            item.stokStudio = (item.stokStudio || 0) + qty;
          }
          if (locUpper.includes('SHOPEE') || locUpper.includes('SHP') || areaUpper.includes('SHOPEE')) {
            item.stokShp = (item.stokShp || 0) + qty;
          }
          if (locUpper.includes('TIKTOK') || locUpper.includes('TTK') || areaUpper.includes('TIKTOK')) {
            item.stokTtk = (item.stokTtk || 0) + qty;
          }

          // Populate item.f for physical breakdown
          if (!item.f || typeof item.f !== 'object') item.f = {};
          const itemF = item.f as Record<string, number>;
          const fKey = areaUpper.includes('CACAT') || locUpper.startsWith('DF')
            ? 'Barang Cacat'
            : areaUpper.includes('PERMAK') || locUpper.startsWith('PMK') || locUpper.startsWith('CC')
            ? 'Permak / Cuci'
            : areaUpper.includes('LIVE') || locUpper.includes('LIVE') || locUpper.includes('SHOPEE') || locUpper.includes('TIKTOK')
            ? 'Barang Live'
            : areaUpper.includes('STUDIO') || locUpper.includes('STUDIO')
            ? 'Sample Studio'
            : 'Gudang Utama';
          itemF[fKey] = (itemF[fKey] || 0) + qty;
          if (fKey === 'Gudang Utama') {
            item.stokMap = (item.stokMap || 0) + qty;
          }
        }
      }

      // Sort each item's locList using Multi-Building Strategy ('online' primary first, remaining valid racks appended)
      const { sortLocationsWithChannelPrimaryFirst } = await import('../utils/pickingAllocationEngine');
      for (const item of productsMap.values()) {
        if (Array.isArray(item.locList) && item.locList.length > 0) {
          const normalizedLocs = item.locList
            .map((l: any) => (typeof l === 'string' ? { lokasi: l, qty: 0 } : { lokasi: String(l.lokasi || '').trim(), qty: Number(l.qty) || 0 }))
            .filter((l) => l.lokasi && l.qty > 0 && isWarehouseLocation(l.lokasi));

          const sortedLocs = sortLocationsWithChannelPrimaryFirst(normalizedLocs, 'online');

          item.locList = sortedLocs;
          item.lokasi = sortedLocs.map((l) => l.lokasi).join(', ');
        } else {
          item.locList = [];
          item.lokasi = '';
        }
      }
    } catch (err) {
      console.warn('Error fetching stock for products from Supabase:', err);
    }
  };

  // 3. Sequential: First fetch all master_produk to build the true catalog
  await fetchMasterTable();

  // Then enrich the existing master catalog with live location & stock from stok_real_fisik
  if (productsMap.size > 0) {
    await fetchStockTable();
  } else {
    // If master_produk returned 0 rows (e.g. offline/network glitch), fallback only to picking_list
    try {
      const rows = await supabaseFetch<any[]>('picking_list', 'GET', null, 'select=*&limit=1000');
      if (Array.isArray(rows)) {
        for (const r of rows) {
          const item = extractProductFromRow(r);
          if (item && item.k && !isDummyProduct(item)) {
            productsMap.set(item.k.toUpperCase(), item);
          }
        }
      }
    } catch {}
  }

  const result = Array.from(productsMap.values()).filter((it) => !isDummyProduct(it));
  if (result.length > 0) {
    memoryProductCache = result;
    memoryProductLastFetch = Date.now();
    setGlobalProductCatalog(result);
    try {
      await saveProductsToLocalDb(result, 'replace');
    } catch (err) {
      console.warn('Error saving products to localDb:', err);
    }
    try {
      localStorage.setItem('wms_product_cache', JSON.stringify(result.slice(0, 500)));
    } catch {}
  }
  return result;
}

/**
 * Helper to build fuzzy search queries (AND for all words)
 */
export function buildFuzzySearchQuery(keyword: string, columns: string[]): string {
  const tokens = keyword.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return '';
  
  if (tokens.length === 1) {
    const term = encodeURIComponent(tokens[0]);
    return `&or=(${columns.map(c => `${c}.ilike.*${term}*`).join(',')})`;
  }
  
  const andParts = tokens.map(token => {
    const term = encodeURIComponent(token);
    return `or(${columns.map(c => `${c}.ilike.*${term}*`).join(',')})`;
  });
  
  return `&and=(${andParts.join(',')})`;
}

/**
 * Live search products directly in Supabase with ILIKE filters
 */
export async function searchProductsInSupabase(keyword: string): Promise<ProductItem[]> {
  const cleanQ = keyword.trim();
  if (!cleanQ) return [];

  const foundMap = new Map<string, ProductItem>();
  const searchTargets = [
    { table: 'stok_real_fisik', filter: `${buildFuzzySearchQuery(cleanQ, ['sku', 'nama_produk', 'lokasi']).substring(1)}&limit=40` },
    { table: 'master_produk', filter: `${buildFuzzySearchQuery(cleanQ, ['sku', 'nama_produk', 'kategori']).substring(1)}&limit=40` },
  ];

  await Promise.allSettled(
    searchTargets.map(async (target) => {
      try {
        const rows = await supabaseFetch<any[]>(target.table, 'GET', null, target.filter);
        if (rows && Array.isArray(rows)) {
          for (const r of rows) {
            const item = extractProductFromRow(r);
            if (item && !isDummyProduct(item) && !foundMap.has(item.k)) {
              foundMap.set(item.k, item);
            }
          }
        }
      } catch {
        // Silently skip non-existent tables or timeouts
      }
    })
  );

  return Array.from(foundMap.values()).filter((it) => !isDummyProduct(it));
}

/**
 * Ultra-fast live search on active physical warehouse stock & master products
 * Used as responsive live fallback in PhysicalScanInput and ManualShipment / Alteration tabs
 */
export async function searchActiveProductsLive(keyword: string): Promise<ProductItem[]> {
  const cleanQ = (keyword || '').trim();
  if (!cleanQ || cleanQ.length < 2) return [];

  // Pilih satu anchor token yang paling selektif (0 extra queries per token) lalu filter multi-token di client
  const tokens = cleanQ.split(/\s+/).filter(Boolean);
  const skuLikeTokens = tokens
    .filter((t) => t.length >= 3 && /\d/.test(t))
    .sort((a, b) => b.length - a.length);
  const longTokens = tokens
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);
  const anchorToken = skuLikeTokens[0] || longTokens[0] || tokens[0] || cleanQ;
  const encodedAnchorWildcard = encodeURIComponent(`%${anchorToken}%`);

  const foundMap = new Map<string, ProductItem>();
  const { url: supaUrl, key: supaKey } = getStoredSupabaseConfig();

  const headers = {
    apikey: supaKey,
    Authorization: 'Bearer ' + supaKey,
    'Content-Type': 'application/json',
  };

  // 1. Search master_produk by wildcard anchor across SKU & nama_produk (bounded limit=50)
  try {
    const [resMasterSku, resMasterName] = await Promise.all([
      fetch(
        `${supaUrl}/rest/v1/master_produk?select=sku,nama_produk,kategori,size,price,dealpos_channels&sku=ilike.${encodedAnchorWildcard}&limit=50`,
        { headers }
      ).then(r => r.ok ? r.json() : []).catch(() => []),
      fetch(
        `${supaUrl}/rest/v1/master_produk?select=sku,nama_produk,kategori,size,price,dealpos_channels&nama_produk=ilike.${encodedAnchorWildcard}&limit=50`,
        { headers }
      ).then(r => r.ok ? r.json() : []).catch(() => [])
    ]);

    const masterRows = [...(Array.isArray(resMasterSku) ? resMasterSku : []), ...(Array.isArray(resMasterName) ? resMasterName : [])];
    for (const r of masterRows) {
      const item = extractProductFromRow(r);
      if (
        item &&
        item.k &&
        !isDummyProduct(item) &&
        !foundMap.has(item.k) &&
        partialSearchMatch(cleanQ, item.k, item.p, item.s, item.category, item.lokasi)
      ) {
        foundMap.set(item.k, item);
      }
    }
  } catch (err) {
    console.warn('Live search on master_produk error:', err);
  }

  // 2. Also check stok_real_fisik for any active physically located products
  if (foundMap.size < 15) {
    try {
      const r1 = await fetch(
        `${supaUrl}/rest/v1/stok_real_fisik?select=sku,nama_produk,size,lokasi,sisa_stok&or=(nama_produk.ilike.${encodedAnchorWildcard},sku.ilike.${encodedAnchorWildcard})&limit=50`,
        { headers }
      );
      if (r1.ok) {
        const rows = await r1.json();
        if (Array.isArray(rows)) {
          for (const r of rows) {
            const sku = String(r.sku || '').trim().toUpperCase();
            if (!sku || foundMap.has(sku)) continue;
            const cleanName = cleanProductName(r.nama_produk || sku);
            const size = r.size || 'Default';
            const lokasi = r.lokasi || '';
            if (!partialSearchMatch(cleanQ, sku, cleanName, size, lokasi)) continue;
            foundMap.set(sku, {
              k: sku,
              sku: sku,
              p: cleanName,
              nama_produk: cleanName,
              s: size,
              size: size,
              category: 'Pakaian',
              kategori: 'Pakaian',
              lokasi,
              price: 0,
            });
          }
        }
      }
    } catch (err) {
      console.warn('Live search on stok_real_fisik error:', err);
    }
  }

  return rankProductPartialMatches(
    cleanQ,
    Array.from(foundMap.values()),
    (it) => ({
      sku: it.k,
      name: it.p,
      size: it.s,
      category: it.category,
      location: it.lokasi,
    }),
    30
  );
}

let memoryChannelStocksCache: {
  data: import('../types').ChannelStockItem[];
  timestamp: number;
} | null = null;

/**
 * Fetch real-time available stocks per channel & location from Supabase
 * Specifically tracks Area BLOK F, Lokasi: Shopee, TikTok, Studio, and Warehouse.
 */
export async function fetchRealtimeChannelStocksSupabase(searchKeyword?: string, forceRefresh = false): Promise<import('../types').ChannelStockItem[]> {
  if (forceRefresh) {
    memoryStokFisikCache = null;
    memoryChannelStocksCache = null;
  }

  // Fast cache hit (30s) for non-filtered queries to prevent redundant Supabase calls and thread lock
  if (!searchKeyword && !forceRefresh && memoryChannelStocksCache && Date.now() - memoryChannelStocksCache.timestamp < 30000) {
    return memoryChannelStocksCache.data;
  }

  const stockMap = new Map<
    string,
    {
      sku: string;
      produk: string;
      size: string;
      locations: Map<string, { lokasi: string; area: string; qty: number }>;
      directStudio?: number;
      directShp?: number;
      directTtk?: number;
      directIg?: number;
    }
  >();

  try {
    const targetChannelLocations = [
      'TIKTOK', 'Tiktok', 'tiktok',
      'SHOPEE', 'Shopee', 'shopee',
      'IGLIVE', 'IGlive', 'iglive', 'IG LIVE', 'IG live', 'ig live', 'IG-LIVE', 'IG_LIVE',
      'STUDIO', 'Studio', 'studio',
      'BLOK F', 'Blok F',
      'LIVE SHOPEE', 'LIVE TIKTOK', 'SAMPLE', 'FOTO'
    ];
    const client = getSupabaseClient();

    // 1. Authoritative Live Channel Stock Query: fetch directly from stok_real_fisik (~100ms)
    // Guarantees 100% physical reality from Supabase, bypassing stale warehouse caches
    const [resLoc, resArea] = await Promise.all([
      client
        .from('stok_real_fisik')
        .select('sku, nama_produk, size, lokasi, area, sisa_stok')
        .in('lokasi', targetChannelLocations)
        .neq('sisa_stok', 0)
        .limit(10000),
      client
        .from('stok_real_fisik')
        .select('sku, nama_produk, size, lokasi, area, sisa_stok')
        .eq('area', 'Blok F')
        .neq('sisa_stok', 0)
        .limit(10000)
    ]);

    const channelRows = [...(resLoc.data || []), ...(resArea.data || [])];
    const channelMap = new Map<string, StockRealtimeItem>();
    for (const r of channelRows) {
      const sku = String(r.sku || '').trim().toUpperCase();
      const lok = String(r.lokasi || 'BLOK F').trim().toUpperCase();
      if (!sku) continue;
      const key = `${sku}__${lok}`;
      if (!channelMap.has(key)) {
        channelMap.set(key, r);
      }
    }

    const searchFilterUpper = searchKeyword ? searchKeyword.trim().toUpperCase() : '';
    const viewRowsNonZero = Array.from(channelMap.values());

    if (viewRowsNonZero && Array.isArray(viewRowsNonZero) && viewRowsNonZero.length > 0) {
      for (const r of viewRowsNonZero) {
        const sku = String(r.sku || r.kode || '').trim().toUpperCase();
        if (!sku || sku === 'UNDEFINED' || sku === 'NULL') continue;
        const nama = String(r.nama_produk || r.nama || sku).trim();

        if (searchFilterUpper) {
           if (!sku.includes(searchFilterUpper) && !nama.toUpperCase().includes(searchFilterUpper)) {
             continue;
           }
        }
        
        const sisa = Number(r.sisa_stok ?? r.qty ?? 0);
        const lok = String(r.lokasi || 'BLOK F').trim();
        const area = String(r.area || getAreaFromLokasi(lok)).trim();
        
        const lookup = lookupProductBySku(sku, undefined, r.nama_produk || r.nama, r.size || r.ukuran);
        const resolvedName = lookup.nama_produk || nama;
        const resolvedSize = lookup.found ? (lookup.size || '-') : '-';

        if (!stockMap.has(sku)) {
          stockMap.set(sku, {
            sku,
            produk: resolvedName,
            size: resolvedSize,
            locations: new Map(),
          });
        }
        const entry = stockMap.get(sku)!;
        if (entry.produk === sku && resolvedName !== sku) entry.produk = resolvedName;
        if ((!entry.size || entry.size === '-' || entry.size === 'Default') && resolvedSize && resolvedSize !== '-') entry.size = resolvedSize;

        const lokKey = `${lok.toUpperCase()}__${area.toUpperCase()}`;
        const prev = entry.locations.get(lokKey)?.qty || 0;
        entry.locations.set(lokKey, { lokasi: lok, area, qty: prev + sisa });
      }
    }
  } catch (err) {
    console.warn('Error fetching live channel stock from Supabase:', err);
  }

  // 3. Fetch Master Produk to enrich product names ONLY when user is actively searching
  if (searchKeyword && searchKeyword.trim().length >= 2) {
    try {
      const masterQuery = `select=sku,nama_produk,nama,size,ukuran${buildFuzzySearchQuery(searchKeyword, ['sku', 'nama_produk'])}&limit=50`;
      const masterRows = await supabaseFetch<any[]>('master_produk', 'GET', null, masterQuery);
      if (masterRows && Array.isArray(masterRows)) {
        for (const m of masterRows) {
          const sku = String(m.sku || '').trim().toUpperCase();
          if (!sku) continue;
          const nama = String(m.nama_produk || m.nama || sku).trim();
          const lookup = lookupProductBySku(sku, undefined, m.nama_produk || m.nama, m.size || m.ukuran);
          const resolvedName = lookup.nama_produk || nama;
          const resolvedSize = lookup.found ? (lookup.size || '-') : '-';

          if (!stockMap.has(sku)) {
            stockMap.set(sku, {
              sku,
              produk: resolvedName,
              size: resolvedSize,
              locations: new Map(),
            });
          } else {
            const entry = stockMap.get(sku)!;
            if (resolvedName && resolvedName !== sku) entry.produk = resolvedName;
            if (resolvedSize && resolvedSize !== '-' && (!entry.size || entry.size === '-' || entry.size === 'Default')) entry.size = resolvedSize;
          }

          // If dealpos_channels or explicit stock columns exist in master_produk
          const entry = stockMap.get(sku)!;
          if (m.dealpos_channels && typeof m.dealpos_channels === 'object') {
            if (m.dealpos_channels.STUDIO !== undefined) entry.directStudio = Number(m.dealpos_channels.STUDIO) || 0;
            if (m.dealpos_channels.SHOPEE !== undefined) entry.directShp = Number(m.dealpos_channels.SHOPEE) || 0;
            if (m.dealpos_channels.TIKTOK !== undefined) entry.directTtk = Number(m.dealpos_channels.TIKTOK) || 0;
            if (m.dealpos_channels.IGLIVE !== undefined || m.dealpos_channels['IG LIVE'] !== undefined) entry.directIg = Number(m.dealpos_channels.IGLIVE ?? m.dealpos_channels['IG LIVE']) || 0;
          }
        }
      }
    } catch {}
  }

  // 4. Transform into structured ChannelStockItem list
  const channelStockList: import('../types').ChannelStockItem[] = [];

  for (const entry of stockMap.values()) {
    // Check if dummy
    if (isDummyProduct({ k: entry.sku, p: entry.produk })) continue;

    let studioQty = entry.directStudio || 0;
    let shpQty = entry.directShp || 0;
    let ttkQty = entry.directTtk || 0;
    let igQty = entry.directIg || 0;
    let blokFQty = 0;
    let whQty = 0;
    let totalQty = 0;

    const locParts: string[] = [];
    const whLocParts: string[] = [];

    for (const locInfo of entry.locations.values()) {
      const q = Math.max(0, locInfo.qty);
      const lokName = locInfo.lokasi.trim();
      const lokUpper = lokName.toUpperCase();
      const areaUpper = locInfo.area.toUpperCase();

      totalQty += q;

      const isShopee = lokUpper.includes('SHOPEE') || lokUpper.includes('SHP') || lokUpper.includes('LIVE SHOPEE') || areaUpper.includes('SHOPEE');
      const isTikTok = lokUpper.includes('TIKTOK') || lokUpper === 'TTK' || lokUpper === 'TT' || lokUpper.includes('LIVE TIKTOK') || areaUpper.includes('TIKTOK');
      const isIgLive = lokUpper.includes('IGLIVE') || lokUpper.includes('IG LIVE') || lokUpper === 'IG' || areaUpper.includes('IGLIVE') || areaUpper.includes('IG LIVE');
      const isBlokF = lokUpper.includes('BLOK F') || areaUpper.includes('BLOK F') || lokUpper.startsWith('F-');
      
      let isStudio = lokUpper.includes('STUDIO') || lokUpper === 'SAMPLE' || lokUpper === 'LIVE' || lokUpper.includes('FOTO') || areaUpper.includes('STUDIO');
      if (isBlokF) {
        if (!isShopee && !isTikTok && !isIgLive) isStudio = true;
      }
      const isWh = !isStudio && !isShopee && !isTikTok && !isIgLive && !isBlokF && (areaUpper.includes('WAREHOUSE') || areaUpper.includes('GUDANG') || isWarehouseLocation(lokName, locInfo.area));

      if (isStudio) {
        studioQty += q;
      }
      if (isShopee) {
        shpQty += q;
      }
      if (isTikTok) {
        ttkQty += q;
      }
      if (isIgLive) {
        igQty += q;
      }
      if (isBlokF) {
        blokFQty += q;
      }
      if (isWh && !isBlokF) {
        whQty += q;
        if (q > 0) whLocParts.push(lokName);
      }

      if (q > 0) {
        const areaLabel = isBlokF && !lokUpper.includes('BLOK F') ? `BLOK F - ${lokName}` : lokName;
        locParts.push(`${areaLabel} (${q})`);
      }
    }

    // Default formatting of location string (Studio, Shopee, TikTok, IGlive)
    let locStr = locParts.length > 0 ? locParts.join(', ') : 'BLOK F (0)';
    const channelTotalQty = studioQty + shpQty + ttkQty + igQty;

    channelStockList.push({
      sku: entry.sku,
      produk: entry.produk,
      size: entry.size || 'ALL',
      locStr,
      whLocStr: '',
      studioQty,
      shpQty,
      ttkQty,
      igQty,
      blokFQty,
      whQty: 0,
      totalQty: channelTotalQty,
    });
  }

  // Sort: Items with available channel stock (Studio + Shopee + TikTok) first, then alphabetically
  channelStockList.sort((a, b) => {
    const totA = (a.studioQty || 0) + (a.shpQty || 0) + (a.ttkQty || 0);
    const totB = (b.studioQty || 0) + (b.shpQty || 0) + (b.ttkQty || 0);
    if (totB !== totA) return totB - totA;
    const nA = a.produk.toLowerCase();
    const nB = b.produk.toLowerCase();
    return nA < nB ? -1 : nA > nB ? 1 : 0;
  });

  if (!searchKeyword && channelStockList.length > 0) {
    memoryChannelStocksCache = {
      data: channelStockList,
      timestamp: Date.now(),
    };
  }

  return channelStockList;
}

/**
 * =========================================================================
 * PEMINJAMAN SEMENTARA (SPS) SUPABASE SERVICES
 * =========================================================================
 */
export async function deletePeminjamanFromSupabase(noPeminjaman: string): Promise<boolean> {
  if (!noPeminjaman) return false;
  try {
    await supabaseFetch('peminjaman', 'DELETE', null, `no_peminjaman=eq.${encodeURIComponent(noPeminjaman)}`);
    recordActivity({
      module: 'peminjaman',
      subModule: 'sps',
      action: 'delete',
      severity: 'critical',
      entityType: 'peminjaman',
      entityId: noPeminjaman,
      summary: `Hapus data peminjaman ${noPeminjaman}`,
    });
    // Also clean local cache
    try {
      const cached: PeminjamanRecord[] = JSON.parse(localStorage.getItem('wms_peminjaman_cache') || '[]');
      const filtered = cached.filter(c => c.noPeminjaman !== noPeminjaman && c.id !== noPeminjaman);
      localStorage.setItem('wms_peminjaman_cache', JSON.stringify(filtered));
      localStorage.setItem('wms_peminjaman_records', JSON.stringify(filtered));
    } catch {}
    return true;
  } catch (err) {
    console.error('Error deleting peminjaman:', err);
    return false;
  }
}

function encodePeminjamanKeterangan(record: Partial<PeminjamanRecord>): string {
  const parts: string[] = [];
  const wa = (record.noWaPeminjam || record.no_wa_peminjam || '').trim();
  const est = (record.estimasiKembali || '').trim();
  const note = (record.catatanKembali || '').trim();
  if (wa) parts.push(`WA:${wa}`);
  if (est) parts.push(`EST:${est}`);
  if (note) parts.push(`NOTE:${note.replace(/\|/g, '/')}`);
  if (parts.length > 0) return parts.join(' | ');
  return (record.keterangan || '').trim();
}

function parsePeminjamanKeterangan(raw: string | null | undefined): {
  wa: string;
  estimasiKembali: string;
  catatanKembali: string;
} {
  const text = String(raw || '').trim();
  if (!text) return { wa: '', estimasiKembali: '', catatanKembali: '' };
  const waMatch = text.match(/WA:([0-9+\s-]+)/i);
  const estMatch = text.match(/EST:(\d{4}-\d{2}-\d{2})/i);
  const noteMatch = text.match(/NOTE:([^|]+)/i);
  const wa = waMatch ? waMatch[1].trim() : '';
  const estimasiKembali = estMatch ? estMatch[1].trim() : '';
  let catatanKembali = noteMatch ? noteMatch[1].trim() : '';
  if (!wa && !estimasiKembali && !catatanKembali && !text.startsWith('WA:')) {
    catatanKembali = text;
  }
  return { wa, estimasiKembali, catatanKembali };
}

export async function updatePeminjamanInSupabase(record: PeminjamanRecord): Promise<boolean> {
  const no = record.noPeminjaman || record.no_sps || record.id;
  if (!no) return false;
  try {
    // 1. Delete existing rows for this loan number
    await supabaseFetch('peminjaman', 'DELETE', null, `no_peminjaman=eq.${encodeURIComponent(no)}`);

    // 2. Re-insert updated items with fresh IDs
    const baseId = Math.floor(Date.now() / 1000) * 1000;
    const tglKembaliVal =
      record.status === 'Dikembalikan'
        ? (record.tglKembali || record.tanggal_kembali || new Date().toISOString().slice(0, 10))
        : (record.tglKembali || record.tanggal_kembali || null);
    const encodedKet = encodePeminjamanKeterangan(record);

    const payload = (record.items || []).map((it, idx) => {
      const rawSize = (it.size || '').trim();
      const _mk = lookupProductBySku(it.sku || '');
      const cleanSize = _mk.found ? (_mk.size || '-') : (rawSize || '-');
      const rawNama = it.produk || it.nama_produk || it.sku || 'Unknown';
      return {
        id: baseId + idx,
        no_peminjaman: no,
        pic: record.namaPeminjam || record.nama_peminjam || '',
        keperluan: record.keperluan || '',
        tanggal_pinjam: record.tglPinjam || record.tanggal_pinjam || '',
        tanggal_kembali: tglKembaliVal,
        sku: it.sku || `SKU-${Date.now()}`,
        nama_produk: rawNama,
        size: cleanSize,
        qty: Number(it.qty) || 1,
        lokasi: it.lokasi || 'BLOK F',
        status: record.status || 'Dipinjam',
        operator: record.username || record.operator || 'System',
        keterangan: encodedKet,
      };
    });

    if (payload.length > 0) {
      await supabaseFetch('peminjaman', 'POST', payload);
    }

    // 3. Update local cache
    try {
      const cached: PeminjamanRecord[] = JSON.parse(localStorage.getItem('wms_peminjaman_cache') || '[]');
      const updated = cached.map(c => (c.noPeminjaman === no || c.id === no) ? { ...record, tglKembali: tglKembaliVal || undefined, tanggal_kembali: tglKembaliVal || undefined } : c);
      localStorage.setItem('wms_peminjaman_cache', JSON.stringify(updated));
      localStorage.setItem('wms_peminjaman_records', JSON.stringify(updated));
    } catch {}

    return true;
  } catch (err) {
    console.error('Error updating peminjaman in Supabase:', err);
    return false;
  }
}

export async function fetchPeminjamanFromSupabase(limit = 100): Promise<PeminjamanRecord[]> {
  try {
    const query = limit ? `select=*&order=created_at.desc&limit=${limit}` : 'select=*&order=created_at.desc';
    const data = await supabaseFetch<any[]>('peminjaman', 'GET', null, query);

    if (data && Array.isArray(data)) {
      const groups = new Map<string, any>();
      
      for (const row of data) {
        const no = row.no_peminjaman;
        const parsedKet = parsePeminjamanKeterangan(row.keterangan);
        const waFound = parsedKet.wa || row.no_wa || row.no_wa_peminjam || '';
        const tglKembaliRow = row.tanggal_kembali ? String(row.tanggal_kembali).slice(0, 10) : '';
        if (!groups.has(no)) {
          groups.set(no, {
             id: no,
             noPeminjaman: no,
             namaPeminjam: row.pic || '',
             noWaPeminjam: waFound,
             no_wa_peminjam: waFound,
             keperluan: row.keperluan || '',
             tglPinjam: row.tanggal_pinjam || '',
             tanggal_pinjam: row.tanggal_pinjam || '',
             tglKembali: tglKembaliRow || undefined,
             tanggal_kembali: tglKembaliRow || undefined,
             estimasiKembali: parsedKet.estimasiKembali || undefined,
             catatanKembali: parsedKet.catatanKembali || undefined,
             keterangan: row.keterangan || '',
             timestamp: row.created_at || new Date().toISOString(),
             status: row.status || 'Dipinjam',
             username: row.operator || 'System',
             items: []
          });
        } else {
          const existingGroup = groups.get(no);
          if (!existingGroup.tglKembali && tglKembaliRow) {
            existingGroup.tglKembali = tglKembaliRow;
            existingGroup.tanggal_kembali = tglKembaliRow;
          }
          if (!existingGroup.estimasiKembali && parsedKet.estimasiKembali) {
            existingGroup.estimasiKembali = parsedKet.estimasiKembali;
          }
          if (!existingGroup.catatanKembali && parsedKet.catatanKembali) {
            existingGroup.catatanKembali = parsedKet.catatanKembali;
          }
        }
        groups.get(no).items.push({
           produk: row.nama_produk || row.sku,
           sku: row.sku,
           size: row.size || '-',
           qty: row.qty || 1,
           lokasi: row.lokasi || '-',
        });
      }

      // Check local cache for any offline or unsynced records
      try {
        const cached: PeminjamanRecord[] = JSON.parse(localStorage.getItem('wms_peminjaman_cache') || '[]');
        for (const c of cached) {
          if (c && c.noPeminjaman && !groups.has(c.noPeminjaman)) {
            groups.set(c.noPeminjaman, c);
            // Auto-sync missing record to Supabase in background
            savePeminjamanToSupabase(c).catch(() => {});
          }
        }
      } catch {}
      
      const records: PeminjamanRecord[] = Array.from(groups.values());
      localStorage.setItem('wms_peminjaman_cache', JSON.stringify(records));
      return records;
    }
  } catch (err) {
    console.warn('Error fetching peminjaman from Supabase, loading cache:', err);
  }

  try {
    const cached = localStorage.getItem('wms_peminjaman_cache');
    if (cached) return JSON.parse(cached);
  } catch {}
  return [];
}

export async function savePeminjamanToSupabase(record: PeminjamanRecord): Promise<boolean> {
  try {
    const check = await supabaseFetch<any[]>('peminjaman', 'GET', null, `no_peminjaman=eq.${encodeURIComponent(record.noPeminjaman || '')}&limit=1`);
    const tglKembaliVal =
      record.status === 'Dikembalikan'
        ? (record.tglKembali || record.tanggal_kembali || new Date().toISOString().slice(0, 10))
        : (record.tglKembali || record.tanggal_kembali || null);
    const encodedKet = encodePeminjamanKeterangan(record);

    if (check && check.length > 0) {
      await supabaseFetch(
        'peminjaman',
        'PATCH',
        {
          status: record.status || 'Dipinjam',
          tanggal_kembali: tglKembaliVal,
          keterangan: encodedKet,
        },
        `no_peminjaman=eq.${encodeURIComponent(record.noPeminjaman || '')}`
      );
      // Keep local cache updated
      try {
        const cached: PeminjamanRecord[] = JSON.parse(localStorage.getItem('wms_peminjaman_cache') || '[]');
        const updated = cached.map(c =>
          c.noPeminjaman === record.noPeminjaman
            ? {
                ...c,
                status: record.status || 'Dipinjam',
                tglKembali: tglKembaliVal || undefined,
                tanggal_kembali: tglKembaliVal || undefined,
                estimasiKembali: record.estimasiKembali,
                catatanKembali: record.catatanKembali,
              }
            : c
        );
        localStorage.setItem('wms_peminjaman_cache', JSON.stringify(updated));
      } catch {}
      return true;
    }

    // Explicit numeric ID avoids collision with out-of-sync PostgreSQL sequence on peminjaman table
    const baseId = Math.floor(Date.now() / 1000) * 1000;
    const payload = (record.items || []).map((it, idx) => {
      const rawSize = (it.size || '').trim();
      const _mk = lookupProductBySku(it.sku || '');
      const cleanSize = _mk.found ? (_mk.size || '-') : (rawSize || '-');
      const rawNama = it.produk || it.sku || 'Unknown';
      const formattedNama = rawNama;
      return {
        id: baseId + idx,
        no_peminjaman: record.noPeminjaman,
        pic: record.namaPeminjam,
        keperluan: record.keperluan,
        tanggal_pinjam: record.tglPinjam,
        tanggal_kembali: tglKembaliVal,
        sku: it.sku || `SKU-${Date.now()}`,
        nama_produk: formattedNama,
        size: cleanSize,
        qty: it.qty || 1,
        lokasi: it.lokasi || 'BLOK F',
        status: record.status || 'Dipinjam',
        operator: record.username || 'System',
        keterangan: encodedKet,
      };
    });

    if (payload.length > 0) {
      await supabaseFetch('peminjaman', 'POST', payload);
    }

    // Always keep local cache synced
    try {
      const cached: PeminjamanRecord[] = JSON.parse(localStorage.getItem('wms_peminjaman_cache') || '[]');
      const filtered = cached.filter(c => c.noPeminjaman !== record.noPeminjaman);
      filtered.unshift(record);
      localStorage.setItem('wms_peminjaman_cache', JSON.stringify(filtered));
    } catch {}

    return true;
  } catch (err) {
    console.warn('Error saving peminjaman to Supabase, caching locally:', err);
    // Cache locally as fallback
    try {
      const cached: PeminjamanRecord[] = JSON.parse(localStorage.getItem('wms_peminjaman_cache') || '[]');
      const filtered = cached.filter(c => c.noPeminjaman !== record.noPeminjaman);
      filtered.unshift(record);
      localStorage.setItem('wms_peminjaman_cache', JSON.stringify(filtered));
    } catch {}
    return false;
  }
}

export async function returnPeminjamanSupabase(
  noPeminjaman: string,
  tanggalKembali?: string,
  catatanKembali?: string,
  existingRecord?: PeminjamanRecord
): Promise<boolean> {
  try {
    const finalDate = tanggalKembali || new Date().toISOString().slice(0, 10);
    const patchBody: Record<string, any> = {
      status: 'Dikembalikan',
      tanggal_kembali: finalDate,
    };
    if (existingRecord || catatanKembali !== undefined) {
      patchBody.keterangan = encodePeminjamanKeterangan({
        ...(existingRecord || {}),
        catatanKembali: catatanKembali !== undefined ? catatanKembali : existingRecord?.catatanKembali,
      });
    }
    await supabaseFetch(
      'peminjaman',
      'PATCH',
      patchBody,
      `no_peminjaman=ilike.${encodeURIComponent(noPeminjaman)}*`
    );
    return true;
  } catch (err) {
    console.warn('Error returning peminjaman in Supabase:', err);
    return false;
  }
}


export function extractPickingItemFromRow(row: any): PickingListItem | null {
  if (!row) return null;
  const no_sj = String(row.no_sj || row.number_delivery || row.no_delivery || row.invoice || row.nomor_sj || row.sj || '').trim().toUpperCase();
  const sku = String(row.sku || row.code || row.barcode || '').trim().toUpperCase();
  if (!no_sj || !sku) return null;

  const nowIso = new Date().toISOString();
  const rawQtyReq = Number(row.qty_req || row.qty || row.jumlah || row.target_qty || row.qty_total);
  const rawQtyPicked = Number(row.qty_picked || row.picked_qty || row.terambil || 0);

  let rawSize = String(row.size || row.ukuran || row.variant || row.varian || '').trim();
  let nama_produk = String(row.nama_produk || row.produk || row.product || row.item_name || '').trim();

  // Authoritative Master Product lookup (VLOOKUP / XLOOKUP)
  const cachedCat = memoryProductCache?.find(p => (p.k && p.k.trim().toUpperCase() === sku) || ((p as any).sku && String((p as any).sku).trim().toUpperCase() === sku));
  if (cachedCat) {
    rawSize = String(cachedCat.s || (cachedCat as any).size || (cachedCat as any).variant || '').trim();
    if (!nama_produk || nama_produk === sku || nama_produk.toUpperCase() === sku) {
      const catName = cachedCat.p || (cachedCat as any).nama_produk || cachedCat.n;
      if (catName) nama_produk = catName;
    }
  }

  if (!rawSize) rawSize = '-';
  if (!nama_produk) {
    nama_produk = sku;
  }

  const rawTujuan = String(row.tujuan || row.destination || row.channel || 'Marketplace').trim();
  const isWarehousePickingTujuan = /manual\s*shipment|alter|marketplace|gudang|warehouse|retur/i.test(rawTujuan);
  const isStoreTujuan = !isWarehousePickingTujuan && /store|toko|outlet/i.test(rawTujuan);
  let rawLokasi = String(row.lokasi || row.location || row.rak || '').trim();

  if (isStoreTujuan) {
    // Fulfil Store -> lokasi = store
    if (!rawLokasi || rawLokasi === '-' || rawLokasi === '--' || rawLokasi === 'null' || rawLokasi === 'undefined' || rawLokasi === 'KOSONG') {
      rawLokasi = rawTujuan || 'STORE';
    }
  } else {
    // Fulfil Marketplace -> lokasi = ambil data lokasi rak gudang
    if (!rawLokasi || rawLokasi === '-' || rawLokasi === '--' || rawLokasi === 'null' || rawLokasi === 'undefined' || rawLokasi === 'KOSONG' || rawLokasi === 'A-01') {
      let cachedCat = memoryProductCache?.find(p => (p.k && p.k.trim().toUpperCase() === sku) || ((p as any).sku && String((p as any).sku).trim().toUpperCase() === sku));
      if (!cachedCat) {
        try {
          const rawLocal = localStorage.getItem('wms_product_cache');
          if (rawLocal) {
            const parsed = JSON.parse(rawLocal);
            if (Array.isArray(parsed)) {
              cachedCat = parsed.find((p: any) => (p.k && p.k.trim().toUpperCase() === sku) || (p.sku && String(p.sku).trim().toUpperCase() === sku));
            }
          }
        } catch {}
      }
      const locItem = Array.isArray(cachedCat?.locList) ? cachedCat?.locList[0] : null;
      const locStr = typeof locItem === 'string' ? locItem : locItem?.lokasi;
      rawLokasi = cachedCat?.lokasi || locStr || '';
    }
  }

  const rawStatus = String(row.status || 'PENDING').trim().toUpperCase();
  const rawPickerName = String(row.picker_name || row.picker || '').trim();
  const pickerList = rawPickerName
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const lastPickedBy = pickerList.length > 0 ? pickerList[pickerList.length - 1] : undefined;
  const isKosong = rawStatus === 'KOSONG';

  return {
    id: String(row.id || `pick_${no_sj}_${sku}_${Date.now()}`),
    invoice_picking: row.invoice_picking ? String(row.invoice_picking).trim() : undefined,
    no_sj,
    tanggal: String(row.tanggal || row.date || row.created_at || nowIso.slice(0, 10)).slice(0, 10),
    tujuan: rawTujuan,
    sku,
    nama_produk,
    size: rawSize || '-',
    qty_req: isNaN(rawQtyReq) || rawQtyReq <= 0 ? 1 : rawQtyReq,
    qty_picked: isNaN(rawQtyPicked) || rawQtyPicked < 0 ? 0 : rawQtyPicked,
    lokasi: rawLokasi,
    status: (rawStatus as any) || 'PENDING',
    picker_name: rawPickerName,
    last_picked_by: (rawQtyPicked > 0 || isKosong) ? lastPickedBy : undefined,
    is_kosong: isKosong,
    catatan: row.catatan || row.notes || row.keterangan || '',
    created_at: row.created_at || nowIso,
  };
}

export function isSameOperatorIdentity(a?: string | null, b?: string | null): boolean {
  const cleanA = String(a || '').trim();
  const cleanB = String(b || '').trim();
  if (!cleanA || !cleanB) return false;
  const lowA = cleanA.toLowerCase();
  const lowB = cleanB.toLowerCase();
  if (lowA === lowB) return true;
  const personA = String(getUserPersonName(cleanA) || '').trim().toLowerCase();
  const personB = String(getUserPersonName(cleanB) || '').trim().toLowerCase();
  if (personA && personB && personA === personB) return true;
  if (personA && personA === lowB) return true;
  if (personB && personB === lowA) return true;
  return false;
}

export function parsePickerNamesList(rawPickerName?: string): string[] {
  if (!rawPickerName) return [];
  const result: string[] = [];
  String(rawPickerName)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((name) => {
      if (!result.some((existing) => isSameOperatorIdentity(existing, name))) {
        result.push(name);
      }
    });
  return result;
}

export function mergePickerNamesWithLastActor(existingPickerName: string | undefined, actorUsername: string): string {
  const cleanActor = String(actorUsername || '').trim();
  const existing = parsePickerNamesList(existingPickerName);
  if (!cleanActor) return existing.join(', ');
  const withoutActor = existing.filter((n) => !isSameOperatorIdentity(n, cleanActor));
  return [...withoutActor, cleanActor].join(', ');
}

export function normalizePickSplits(splits?: PickingSplitAllocation[]): PickingSplitAllocation[] {
  if (!Array.isArray(splits) || splits.length === 0) return [];
  const merged: PickingSplitAllocation[] = [];
  for (const sp of splits) {
    if (!sp) continue;
    const rawLoc = String(sp.lokasi || '').trim().toUpperCase();
    const cleanLoc =
      resolvePrimarySingleLocation(rawLoc) ||
      rawLoc.split(/[,/;\n|]+/)[0]?.trim().toUpperCase() ||
      '';
    const qty = Math.max(0, Math.floor(Number(sp.qty) || 0));
    const cleanPicker = String(sp.picker || '').trim();
    if (!cleanLoc || cleanLoc === '-' || cleanLoc === '--' || qty <= 0) continue;
    const existing = merged.find(
      (m) =>
        m.lokasi.toUpperCase() === cleanLoc.toUpperCase() &&
        ((!m.picker && !cleanPicker) || (m.picker && cleanPicker && isSameOperatorIdentity(m.picker, cleanPicker)))
    );
    if (existing) {
      existing.qty += qty;
    } else {
      merged.push({
        lokasi: cleanLoc,
        qty,
        ...(cleanPicker ? { picker: cleanPicker } : {}),
      });
    }
  }
  return merged;
}

export function summarizePickSplitsLocations(splits?: PickingSplitAllocation[]): string {
  const norm = normalizePickSplits(splits);
  if (norm.length === 0) return '';
  const byLoc = new Map<string, number>();
  norm.forEach((sp) => {
    const key = sp.lokasi.toUpperCase();
    byLoc.set(key, (byLoc.get(key) || 0) + sp.qty);
  });
  const entries = Array.from(byLoc.entries());
  if (entries.length === 1) return entries[0][0];
  return entries.map(([loc, qty]) => `${loc} (${qty})`).join(', ');
}

export function getPickSplitsDistinctPickers(splits?: PickingSplitAllocation[]): string[] {
  const norm = normalizePickSplits(splits);
  const pickers: string[] = [];
  norm.forEach((sp) => {
    if (!sp.picker || sp.qty <= 0) return;
    if (!pickers.some((ex) => isSameOperatorIdentity(ex, sp.picker))) {
      pickers.push(sp.picker);
    }
  });
  return pickers;
}

export function resolvePickingItemActualPicker(
  item: PickingListItem,
  fallbackPicker: string = 'Operator'
): string {
  const splitPickers = getPickSplitsDistinctPickers(item.pick_splits);
  if (splitPickers.length > 0) {
    return splitPickers.join(', ');
  }
  const pickedQty = Math.max(0, Number(item.qty_picked) || 0);
  const itemPickers = parsePickerNamesList(item.picker_name);
  if (pickedQty > 0) {
    if (itemPickers.length === 1) {
      return itemPickers[0];
    }
    if (item.last_picked_by && String(item.last_picked_by).trim()) {
      // If multiple pickers are listed on item.picker_name (e.g. both picked parts of the same SKU without splits),
      // keep itemPickers if > 1; otherwise use exact last_picked_by
      return itemPickers.length > 1 ? itemPickers.join(', ') : String(item.last_picked_by).trim();
    }
    if (itemPickers.length > 0) {
      return itemPickers.join(', ');
    }
  } else if (item.is_kosong || item.status === 'KOSONG') {
    if (item.last_picked_by && String(item.last_picked_by).trim()) {
      return String(item.last_picked_by).trim();
    }
    if (itemPickers.length > 0) {
      return itemPickers[itemPickers.length - 1];
    }
  }
  return itemPickers.length > 0 ? itemPickers.join(', ') : (fallbackPicker || 'Operator');
}

export function buildOutLogEntriesForPickingItem(params: {
  cleanNoSj: string;
  item: PickingListItem;
  deltaQty: number;
  alreadyOut: number;
  fallbackPicker: string;
  catatan: string;
  createdAtIso: string;
}): LogProdukItem[] {
  const { cleanNoSj, item, deltaQty, alreadyOut, fallbackPicker, catatan, createdAtIso } = params;
  if (deltaQty <= 0) return [];

  const lanjutanTag = alreadyOut > 0 ? ' (Lanjutan)' : '';
  const explicitPickedRaw = String(item.lokasi_picked || '').trim().toUpperCase();
  const explicitPickedValid =
    explicitPickedRaw && !isNoRackLocationToken(explicitPickedRaw)
      ? resolvePrimarySingleLocation(explicitPickedRaw)
      : '';
  const itemLocValid =
    explicitPickedRaw === 'TANPA LOKASI'
      ? ''
      : resolvePrimarySingleLocation(item.lokasi || '');
  const fallbackLocation = explicitPickedValid || itemLocValid;
  const itemOperator = resolvePickingItemActualPicker(item, fallbackPicker);
  const splits = normalizePickSplits(item.pick_splits);

  const logs: LogProdukItem[] = [];
  if (splits.length > 0) {
    let remainingDelta = deltaQty;
    // If splits exceed deltaQty (e.g. continuation session carried total splits including prior session),
    // consume the tail/latest allocations that correspond to newly picked deltaQty.
    const totalSplitQty = splits.reduce((s, x) => s + x.qty, 0);
    let skipPrefix = Math.max(0, totalSplitQty - deltaQty);

    for (const sp of splits) {
      if (remainingDelta <= 0) break;
      let effectiveQty = sp.qty;
      if (skipPrefix > 0) {
        const consumed = Math.min(skipPrefix, effectiveQty);
        skipPrefix -= consumed;
        effectiveQty -= consumed;
      }
      if (effectiveQty <= 0) continue;
      const allocQty = Math.min(remainingDelta, effectiveQty);
      remainingDelta -= allocQty;

      // Item tanpa lokasi rak (TANPA LOKASI / KOSONG / '-') hanya tercatat Picked di Tugas Picking,
      // tidak perlu pencatatan mutasi #OUT di log_produk.
      const rawSplitLoc = String(sp.lokasi || '').trim().toUpperCase();
      if (isNoRackLocationToken(rawSplitLoc)) {
        continue;
      }
      const splitLoc = resolvePrimarySingleLocation(rawSplitLoc) || fallbackLocation;
      if (!splitLoc || isNoRackLocationToken(splitLoc)) {
        continue;
      }

      const splitOperator = (sp.picker && sp.picker.trim()) || itemOperator || fallbackPicker || 'Operator';
      logs.push({
        type: 'OUT',
        invoice: cleanNoSj,
        sku: item.sku,
        nama_produk: item.nama_produk || item.sku,
        size: item.size || '',
        area: getAreaFromLokasi(splitLoc),
        lokasi: splitLoc,
        qty: allocQty,
        operator: splitOperator,
        keterangan: `[#OUT PICKING${lanjutanTag}] Surat Jalan ${cleanNoSj} (Lokasi: ${splitLoc}) ${catatan ? `- ${catatan}` : ''}`.trim(),
        created_at: createdAtIso,
      });
    }

    if (remainingDelta > 0 && fallbackLocation && !isNoRackLocationToken(fallbackLocation)) {
      logs.push({
        type: 'OUT',
        invoice: cleanNoSj,
        sku: item.sku,
        nama_produk: item.nama_produk || item.sku,
        size: item.size || '',
        area: getAreaFromLokasi(fallbackLocation),
        lokasi: fallbackLocation,
        qty: remainingDelta,
        operator: itemOperator || fallbackPicker || 'Operator',
        keterangan: `[#OUT PICKING${lanjutanTag}] Surat Jalan ${cleanNoSj} (Lokasi: ${fallbackLocation}) ${catatan ? `- ${catatan}` : ''}`.trim(),
        created_at: createdAtIso,
      });
    }
    return logs;
  }

  // Jika item tidak memiliki lokasi rak valid, lewati pencatatan #OUT ke log_produk
  if (!fallbackLocation || isNoRackLocationToken(fallbackLocation)) {
    return logs;
  }

  logs.push({
    type: 'OUT',
    invoice: cleanNoSj,
    sku: item.sku,
    nama_produk: item.nama_produk || item.sku,
    size: item.size || '',
    area: getAreaFromLokasi(fallbackLocation),
    lokasi: fallbackLocation,
    qty: deltaQty,
    operator: itemOperator || fallbackPicker || 'Operator',
    keterangan: `[#OUT PICKING${lanjutanTag}] Surat Jalan ${cleanNoSj} (Lokasi: ${fallbackLocation}) ${catatan ? `- ${catatan}` : ''}`.trim(),
    created_at: createdAtIso,
  });
  return logs;
}

export async function fetchActiveSjRealtimeRowsSupabase(no_sj: string): Promise<PickingListItem[]> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  if (!cleanNoSj) return [];
  const rows = await supabaseFetch<any[]>(
    'picking_list',
    'GET',
    null,
    `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&select=id,no_sj,tanggal,tujuan,sku,nama_produk,qty_req,qty_picked,lokasi,status,picker_name,created_at,invoice_picking`
  );
  if (!Array.isArray(rows)) return [];
  const parsed: PickingListItem[] = [];
  for (const r of rows) {
    const it = extractPickingItemFromRow(r);
    if (it) parsed.push(it);
  }
  return parsed;
}

export async function claimOrJoinPickingSJSupabase(
  no_sj: string,
  username: string
): Promise<{ items: PickingListItem[]; activePickers: string[] }> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  const cleanUser = String(username || '').trim();
  if (!cleanNoSj || !cleanUser) return { items: [], activePickers: [] };

  try {
    const currentRows = await fetchActiveSjRealtimeRowsSupabase(cleanNoSj);
    const allPickers: string[] = [];
    currentRows.forEach((r) => {
      if (r.status === 'SELESAI') return;
      parsePickerNamesList(r.picker_name).forEach((p) => {
        if (!allPickers.some((existing) => isSameOperatorIdentity(existing, p))) {
          allPickers.push(p);
        }
      });
    });
    const hasUser = allPickers.some((p) => isSameOperatorIdentity(p, cleanUser));
    const mergedPickers = hasUser ? allPickers : [...allPickers, cleanUser];
    const mergedPickerStr = mergedPickers.join(', ');

    // Group non-SELESAI updates by identical payload to eliminate N+1 sequential HTTP requests.
    // HARD INVARIANT (Per-Item Picker Attribution):
    // NEVER overwrite `picker_name` on rows that already have `qty_picked > 0` or `status === 'KOSONG'`
    // when another collaborator joins — preserve the exact operator who actually picked that SKU!
    const patchGroups = new Map<
      string,
      { status: PickingListItem['status']; picker_name: string; ids: string[]; skusWithoutId: string[] }
    >();
    const updatedRows: PickingListItem[] = [];

    for (const row of currentRows) {
      if (row.status === 'SELESAI') {
        updatedRows.push(row);
        continue;
      }
      const rowHasPicked = (Number(row.qty_picked) || 0) > 0 || row.status === 'KOSONG';
      const nextStatus: PickingListItem['status'] = row.status === 'KOSONG' ? 'KOSONG' : 'SEDANG PICKING';
      const nextPickerField =
        rowHasPicked && (row.picker_name || '').trim()
          ? (row.picker_name || '').trim()
          : mergedPickerStr;

      updatedRows.push({
        ...row,
        status: nextStatus,
        picker_name: nextPickerField,
      });

      // Skip PATCH if row already has the exact same status and picker_name
      if (row.status === nextStatus && (row.picker_name || '').trim() === nextPickerField.trim()) {
        continue;
      }

      const key = `${nextStatus}:::${nextPickerField}`;
      if (!patchGroups.has(key)) {
        patchGroups.set(key, { status: nextStatus, picker_name: nextPickerField, ids: [], skusWithoutId: [] });
      }
      const group = patchGroups.get(key)!;
      if (row.id && !String(row.id).startsWith('pick_')) {
        group.ids.push(String(row.id));
      } else if (row.sku) {
        group.skusWithoutId.push(row.sku);
      }
    }

    if (patchGroups.size === 1 && currentRows.every((r) => r.status !== 'SELESAI')) {
      const onlyGroup = Array.from(patchGroups.values())[0];
      await supabaseFetch(
        'picking_list',
        'PATCH',
        { status: onlyGroup.status, picker_name: onlyGroup.picker_name },
        `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&or=(status.is.null,status.neq.SELESAI)`
      ).catch(() => {});
    } else if (patchGroups.size > 0) {
      const patchPromises: Promise<any>[] = [];
      patchGroups.forEach((grp) => {
        const body = { status: grp.status, picker_name: grp.picker_name };
        if (grp.ids.length > 0) {
          for (let i = 0; i < grp.ids.length; i += 50) {
            const chunk = grp.ids.slice(i, i + 50);
            patchPromises.push(
              supabaseFetch('picking_list', 'PATCH', body, `id=in.(${chunk.join(',')})`).catch(() => {})
            );
          }
        }
        grp.skusWithoutId.forEach((sku) => {
          patchPromises.push(
            supabaseFetch(
              'picking_list',
              'PATCH',
              body,
              `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(sku)}`
            ).catch(() => {})
          );
        });
      });
      await Promise.all(patchPromises);
    }

    invalidatePickingListCache();
    return { items: updatedRows, activePickers: mergedPickers };
  } catch (err) {
    console.warn('Failed to claim/join picking SJ in Supabase:', err);
    return { items: [], activePickers: [cleanUser] };
  }
}

export async function leavePickingSJSupabase(
  no_sj: string,
  username: string,
  localItemsSnapshot?: PickingListItem[]
): Promise<boolean> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  const cleanUser = String(username || '').trim();
  if (!cleanNoSj || !cleanUser) return false;

  try {
    const currentRows = await fetchActiveSjRealtimeRowsSupabase(cleanNoSj);
    if (currentRows.length === 0) return true;

    // Check if any OTHER picker (besides current user) remains on any non-SELESAI row
    const remainingSjPickers: string[] = [];
    currentRows.forEach((r) => {
      if (r.status === 'SELESAI') return;
      parsePickerNamesList(r.picker_name).forEach((p) => {
        if (!isSameOperatorIdentity(p, cleanUser) && !remainingSjPickers.some((ex) => isSameOperatorIdentity(ex, p))) {
          remainingSjPickers.push(p);
        }
      });
    });
    const isSoloLeave = remainingSjPickers.length === 0;

    // Index local snapshot (to flush any recent offline/fast scans before releasing picker)
    const localById = new Map<string, PickingListItem>();
    const localBySku = new Map<string, PickingListItem>();
    if (Array.isArray(localItemsSnapshot)) {
      localItemsSnapshot.forEach((it) => {
        if (it?.id && !String(it.id).startsWith('pick_')) {
          localById.set(String(it.id), it);
        }
        if (it?.sku) {
          localBySku.set(String(it.sku).trim().toUpperCase(), it);
        }
      });
    }

    const patchGroups = new Map<
      string,
      { status: PickingListItem['status']; picker_name: string; ids: string[]; skusWithoutId: string[] }
    >();
    const individualItemPatches: Array<{ row: PickingListItem; qty_picked: number; status: PickingListItem['status']; picker_name: string }> = [];
    const updatedRowMap = new Map<string, { qty_picked: number; status: PickingListItem['status']; picker_name: string; is_kosong: boolean }>();

    for (const row of currentRows) {
      if (row.status === 'SELESAI') continue;

      const localIt =
        (row.id ? localById.get(String(row.id)) : undefined) ||
        (row.sku ? localBySku.get(String(row.sku).trim().toUpperCase()) : undefined);

      const remoteQty = Math.max(0, Number(row.qty_picked) || 0);
      const localQty = localIt ? Math.max(0, Number(localIt.qty_picked) || 0) : remoteQty;
      const remoteKosong = row.status === 'KOSONG' || Boolean(row.is_kosong);
      const localKosong = localIt ? Boolean(localIt.is_kosong || localIt.status === 'KOSONG') : remoteKosong;

      // In solo mode, exact latest local progress wins; in co-picking mode, keep highest progress / KOSONG mark
      const nextQty = localIt
        ? (isSoloLeave ? localQty : Math.max(remoteQty, localQty))
        : remoteQty;
      const nextKosong = localIt
        ? (isSoloLeave ? localKosong : (remoteKosong || localKosong))
        : remoteKosong;

      const rowPickers = parsePickerNamesList(row.picker_name).filter(
        (p) => !isSameOperatorIdentity(p, cleanUser)
      );
      const hasPickedOrKosong = nextQty > 0 || nextKosong;
      // Preserve actual picker attribution on already-picked/KOSONG rows;
      // strip leaving user only from unpicked rows.
      const nextPickerStr = hasPickedOrKosong
        ? (localIt ? resolvePickingItemActualPicker(localIt, row.picker_name || cleanUser) : (row.picker_name || cleanUser))
        : rowPickers.join(', ');
      // CRITICAL: When no active pickers remain inside the form, release 'SEDANG PICKING' -> 'PENDING' (while preserving qty_picked, KOSONG & picker attribution!)
      const nextStatus: PickingListItem['status'] = nextKosong
        ? 'KOSONG'
        : isSoloLeave
        ? 'PENDING'
        : 'SEDANG PICKING';

      updatedRowMap.set(String(row.id || row.sku), {
        qty_picked: nextQty,
        status: nextStatus,
        picker_name: nextPickerStr,
        is_kosong: nextKosong,
      });

      const qtyChanged = nextQty !== remoteQty;
      const statusOrPickerChanged =
        row.status !== nextStatus || (row.picker_name || '').trim() !== nextPickerStr.trim();

      if (!qtyChanged && !statusOrPickerChanged) continue;

      if (qtyChanged) {
        individualItemPatches.push({
          row,
          qty_picked: nextQty,
          status: nextStatus,
          picker_name: nextPickerStr,
        });
      } else {
        const key = `${nextStatus}:::${nextPickerStr}`;
        if (!patchGroups.has(key)) {
          patchGroups.set(key, { status: nextStatus, picker_name: nextPickerStr, ids: [], skusWithoutId: [] });
        }
        const grp = patchGroups.get(key)!;
        if (row.id && !String(row.id).startsWith('pick_')) {
          grp.ids.push(String(row.id));
        } else if (row.sku) {
          grp.skusWithoutId.push(row.sku);
        }
      }
    }

    const patchPromises: Promise<any>[] = [];

    for (const p of individualItemPatches) {
      const cond =
        p.row.id && !String(p.row.id).startsWith('pick_')
          ? `id=eq.${encodeURIComponent(String(p.row.id))}`
          : `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(p.row.sku)}`;
      patchPromises.push(
        supabaseFetch(
          'picking_list',
          'PATCH',
          { qty_picked: p.qty_picked, status: p.status, picker_name: p.picker_name },
          cond
        )
      );
    }

    if (
      patchGroups.size === 1 &&
      individualItemPatches.length === 0 &&
      currentRows.every((r) => r.status !== 'SELESAI')
    ) {
      const onlyGroup = Array.from(patchGroups.values())[0];
      patchPromises.push(
        supabaseFetch(
          'picking_list',
          'PATCH',
          { status: onlyGroup.status, picker_name: onlyGroup.picker_name },
          `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&or=(status.is.null,status.neq.SELESAI)`
        )
      );
    } else if (patchGroups.size > 0) {
      patchGroups.forEach((grp) => {
        const body = { status: grp.status, picker_name: grp.picker_name };
        if (grp.ids.length > 0) {
          for (let i = 0; i < grp.ids.length; i += 50) {
            const chunk = grp.ids.slice(i, i + 50);
            patchPromises.push(
              supabaseFetch('picking_list', 'PATCH', body, `id=in.(${chunk.join(',')})`)
            );
          }
        }
        grp.skusWithoutId.forEach((sku) => {
          patchPromises.push(
            supabaseFetch(
              'picking_list',
              'PATCH',
              body,
              `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(sku)}`
            )
          );
        });
      });
    }

    if (patchPromises.length > 0) {
      await Promise.all(patchPromises);
    }

    const updateCachedList = (storageKey: string) => {
      try {
        const rawStr = localStorage.getItem(storageKey);
        if (!rawStr) return;
        const cached: PickingListItem[] = JSON.parse(rawStr);
        if (!Array.isArray(cached)) return;
        const nextCached = cached.map((c) => {
          if ((c.no_sj || '').toUpperCase().trim() !== cleanNoSj || c.status === 'SELESAI') return c;
          const upd = updatedRowMap.get(String(c.id || c.sku));
          if (upd) {
            return {
              ...c,
              qty_picked: upd.qty_picked,
              picker_name: upd.picker_name,
              status: upd.status,
              is_kosong: upd.is_kosong,
            };
          }
          const nextPickers = parsePickerNamesList(c.picker_name).filter(
            (p) => !isSameOperatorIdentity(p, cleanUser)
          );
          return {
            ...c,
            picker_name: nextPickers.join(', '),
            status:
              c.status === 'KOSONG'
                ? ('KOSONG' as const)
                : nextPickers.length > 0
                ? ('SEDANG PICKING' as const)
                : ('PENDING' as const),
          };
        });
        localStorage.setItem(storageKey, JSON.stringify(nextCached));
      } catch {}
    };

    updateCachedList('wms_picking_cache');
    updateCachedList('wms_raw_picking_list_cache');

    invalidatePickingListCache();
    return true;
  } catch (err) {
    console.warn('Failed to leave picking SJ in Supabase:', err);
    return false;
  }
}

export async function cancelOrResetPickingSJSupabase(no_sj: string): Promise<boolean> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  if (!cleanNoSj) return false;

  try {
    const patchBody = {
      status: 'PENDING',
      qty_picked: 0,
      picker_name: '',
    };

    const updatedRows = await supabaseFetch<PickingListItem[]>(
      'picking_list',
      'PATCH',
      patchBody,
      `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&or=(status.is.null,status.neq.SELESAI)`,
      true
    );

    // Fallback: if PostgREST filter didn't return/update rows, fetch active rows and patch by explicit IDs
    if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
      const activeRows = await fetchActiveSjRealtimeRowsSupabase(cleanNoSj);
      const nonDoneIds = activeRows
        .filter((r) => (r.status || '').toUpperCase().trim() !== 'SELESAI' && r.id && !String(r.id).startsWith('pick_'))
        .map((r) => String(r.id));
      for (let i = 0; i < nonDoneIds.length; i += 50) {
        const chunk = nonDoneIds.slice(i, i + 50);
        await supabaseFetch('picking_list', 'PATCH', patchBody, `id=in.(${chunk.join(',')})`);
      }
    }

    const resetCachedList = (storageKey: string) => {
      try {
        const rawStr = localStorage.getItem(storageKey);
        if (!rawStr) return;
        const cached: PickingListItem[] = JSON.parse(rawStr);
        if (!Array.isArray(cached)) return;
        const nextCached = cached.map((c) => {
          if ((c.no_sj || '').toUpperCase().trim() !== cleanNoSj || c.status === 'SELESAI') return c;
          return {
            ...c,
            status: 'PENDING' as const,
            qty_picked: 0,
            picker_name: '',
            last_picked_by: undefined,
            is_kosong: false,
          };
        });
        localStorage.setItem(storageKey, JSON.stringify(nextCached));
      } catch {}
    };

    resetCachedList('wms_picking_cache');
    resetCachedList('wms_raw_picking_list_cache');

    invalidatePickingListCache();
    return true;
  } catch (err) {
    console.warn('Failed to cancel/reset picking SJ in Supabase:', err);
    return false;
  }
}

/**
 * Pulihkan progres picking SJ dari snapshot backup (Undo Reset 0 Pcs).
 * Menggunakan bounded parallel PATCH (CONCURRENCY = 8) dengan retry 1x agar cepat & aman.
 */
export async function restorePickingSJFromBackupSupabase(
  no_sj: string,
  backupItems: PickingListItem[]
): Promise<{ ok: boolean; restoredCount: number; restoredPcs: number }> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  if (!cleanNoSj || !Array.isArray(backupItems) || backupItems.length === 0) {
    return { ok: false, restoredCount: 0, restoredPcs: 0 };
  }

  try {
    const itemsToRestore = backupItems.filter((it) => {
      if (!it || it.status === 'SELESAI') return false;
      const qty = Math.max(0, Number(it.qty_picked) || 0);
      const isKosong = Boolean(it.is_kosong || it.status === 'KOSONG');
      return qty > 0 || isKosong;
    });

    if (itemsToRestore.length === 0) {
      return { ok: true, restoredCount: 0, restoredPcs: 0 };
    }

    const activeRows = await fetchActiveSjRealtimeRowsSupabase(cleanNoSj);
    const activeById = new Map<string, PickingListItem>();
    const activeBySku = new Map<string, PickingListItem>();
    activeRows.forEach((row) => {
      if (row.status === 'SELESAI') return;
      if (row.id && !String(row.id).startsWith('pick_')) {
        activeById.set(String(row.id), row);
      }
      if (row.sku) {
        activeBySku.set(String(row.sku).trim().toUpperCase(), row);
      }
    });

    const patchQueue: Array<{
      cond: string;
      body: { qty_picked: number; status: PickingListItem['status']; picker_name: string };
      idKey?: string;
      skuKey: string;
      isKosong: boolean;
    }> = [];

    itemsToRestore.forEach((it) => {
      const skuKey = String(it.sku || '').trim().toUpperCase();
      const matchedRow =
        (it.id && !String(it.id).startsWith('pick_') ? activeById.get(String(it.id)) : undefined) ||
        (skuKey ? activeBySku.get(skuKey) : undefined);

      const targetId = matchedRow?.id && !String(matchedRow.id).startsWith('pick_')
        ? String(matchedRow.id)
        : it.id && !String(it.id).startsWith('pick_')
        ? String(it.id)
        : undefined;

      const qty = Math.max(0, Number(it.qty_picked) || 0);
      const isKosong = Boolean(it.is_kosong || it.status === 'KOSONG');
      const restoredStatus: PickingListItem['status'] = isKosong ? 'KOSONG' : 'PENDING';
      const restoredPicker = resolvePickingItemActualPicker(it, it.picker_name || '');

      const cond = targetId
        ? `id=eq.${encodeURIComponent(targetId)}`
        : `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(skuKey)}&or=(status.is.null,status.neq.SELESAI)`;

      patchQueue.push({
        cond,
        body: {
          qty_picked: qty,
          status: restoredStatus,
          picker_name: restoredPicker,
        },
        idKey: targetId,
        skuKey,
        isKosong,
      });
    });

    const PATCH_CONCURRENCY = 8;
    let restoredCount = 0;
    let restoredPcs = 0;
    const restoredMapById = new Map<string, { qty_picked: number; status: PickingListItem['status']; picker_name: string; is_kosong: boolean }>();
    const restoredMapBySku = new Map<string, { qty_picked: number; status: PickingListItem['status']; picker_name: string; is_kosong: boolean }>();

    for (let i = 0; i < patchQueue.length; i += PATCH_CONCURRENCY) {
      const chunk = patchQueue.slice(i, i + PATCH_CONCURRENCY);
      await Promise.all(
        chunk.map(async (entry) => {
          try {
            await supabaseFetch('picking_list', 'PATCH', entry.body, entry.cond);
          } catch {
            // 1x retry for transient network hiccup
            await supabaseFetch('picking_list', 'PATCH', entry.body, entry.cond);
          }
          restoredCount += 1;
          restoredPcs += entry.body.qty_picked;
          const record = {
            qty_picked: entry.body.qty_picked,
            status: entry.body.status,
            picker_name: entry.body.picker_name,
            is_kosong: entry.isKosong,
          };
          if (entry.idKey) restoredMapById.set(entry.idKey, record);
          if (entry.skuKey) restoredMapBySku.set(entry.skuKey, record);
        })
      );
    }

    const restoreCachedList = (storageKey: string) => {
      try {
        const rawStr = localStorage.getItem(storageKey);
        if (!rawStr) return;
        const cached: PickingListItem[] = JSON.parse(rawStr);
        if (!Array.isArray(cached)) return;
        const nextCached = cached.map((c) => {
          if ((c.no_sj || '').toUpperCase().trim() !== cleanNoSj || c.status === 'SELESAI') return c;
          const rec =
            (c.id ? restoredMapById.get(String(c.id)) : undefined) ||
            (c.sku ? restoredMapBySku.get(String(c.sku).trim().toUpperCase()) : undefined);
          if (!rec) return c;
          return {
            ...c,
            qty_picked: rec.qty_picked,
            status: rec.status,
            picker_name: rec.picker_name,
            is_kosong: rec.is_kosong,
          };
        });
        localStorage.setItem(storageKey, JSON.stringify(nextCached));
      } catch {}
    };

    restoreCachedList('wms_picking_cache');
    restoreCachedList('wms_raw_picking_list_cache');
    invalidatePickingListCache();
    return { ok: true, restoredCount, restoredPcs };
  } catch (err) {
    console.warn('Failed to restore picking SJ backup in Supabase:', err);
    return { ok: false, restoredCount: 0, restoredPcs: 0 };
  }
}

/**
 * Fetch total #OUT qty already recorded in `log_produk` per SKU for a given Picking SJ.
 * Used as the authoritative baseline to prevent double #OUT deductions on continuation picking.
 */
export async function fetchLoggedOutQtyBySkuForSj(no_sj: string): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  if (!cleanNoSj) return map;
  try {
    const rows = await supabaseFetch<Array<{ sku?: string; qty?: number }>>(
      'log_produk',
      'GET',
      null,
      `select=sku,qty&invoice=ilike.${encodeURIComponent(cleanNoSj)}&type=eq.OUT&limit=2000`
    );
    if (Array.isArray(rows)) {
      for (const r of rows) {
        const skuKey = String(r.sku || '').trim().toUpperCase();
        const qty = Number(r.qty) || 0;
        if (skuKey && qty > 0) {
          map.set(skuKey, (map.get(skuKey) || 0) + qty);
        }
      }
    }
  } catch (err) {
    console.warn('[PickingContinue] Gagal cek riwayat OUT log_produk:', err);
  }
  return map;
}

export const PICKING_PRIOR_BASELINES_DOC_ID = 'picking_shortage_baselines_v1';
const LOCAL_PICKING_PRIOR_BASELINES_KEY = 'wms_picking_prior_baselines_v1';
const PICKING_PRIOR_BASELINES_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export interface PickingPriorBaselineEntry {
  updatedAt: string;
  mode?: 'shortage_share' | 'continuation';
  skus: Record<string, number>;
}

export type PickingPriorBaselinesMap = Record<string, PickingPriorBaselineEntry>;

function parsePickingPriorBaselinesJson(raw?: string | null): PickingPriorBaselinesMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: PickingPriorBaselinesMap = {};
    for (const [sjKeyRaw, entry] of Object.entries(parsed)) {
      const sjKey = String(sjKeyRaw || '').trim().toUpperCase();
      if (!sjKey || !entry || typeof entry !== 'object') continue;
      const e = entry as any;
      const skusObj: Record<string, number> = {};
      if (e.skus && typeof e.skus === 'object') {
        for (const [skuRaw, qtyRaw] of Object.entries(e.skus)) {
          const sku = String(skuRaw || '').trim().toUpperCase();
          const qty = Math.max(0, Number(qtyRaw) || 0);
          if (sku && qty > 0) skusObj[sku] = qty;
        }
      }
      if (Object.keys(skusObj).length > 0) {
        out[sjKey] = {
          updatedAt: String(e.updatedAt || new Date().toISOString()),
          mode: e.mode === 'continuation' ? 'continuation' : 'shortage_share',
          skus: skusObj,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getCachedPickingPriorBaselinesForSj(no_sj: string): Record<string, number> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  if (!cleanNoSj) return {};
  try {
    const memEntry = systemDocMemoryCache.get(`id:${PICKING_PRIOR_BASELINES_DOC_ID}`);
    if (memEntry && Array.isArray(memEntry.data) && memEntry.data[0]?.content) {
      const parsed = parsePickingPriorBaselinesJson(memEntry.data[0].content);
      if (parsed[cleanNoSj]?.skus) return parsed[cleanNoSj].skus;
    }
  } catch {}
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(LOCAL_PICKING_PRIOR_BASELINES_KEY);
      if (raw) {
        const parsed = parsePickingPriorBaselinesJson(raw);
        if (parsed[cleanNoSj]?.skus) return parsed[cleanNoSj].skus;
      }
    }
  } catch {}
  return {};
}

export async function getPickingPriorBaselinesMap(forceRefresh = false): Promise<PickingPriorBaselinesMap> {
  try {
    const docs = await getSystemDocs(PICKING_PRIOR_BASELINES_DOC_ID, forceRefresh);
    const content = docs?.[0]?.content;
    const parsed = parsePickingPriorBaselinesJson(content);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(LOCAL_PICKING_PRIOR_BASELINES_KEY, JSON.stringify(parsed));
      }
    } catch {}
    return parsed;
  } catch {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = localStorage.getItem(LOCAL_PICKING_PRIOR_BASELINES_KEY);
        if (raw) return parsePickingPriorBaselinesJson(raw);
      }
    } catch {}
    return {};
  }
}

export async function getPickingPriorBaselinesForSj(
  no_sj: string,
  forceRefresh = false
): Promise<Record<string, number>> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  if (!cleanNoSj) return {};
  const map = await getPickingPriorBaselinesMap(forceRefresh);
  return map[cleanNoSj]?.skus || {};
}

export async function savePickingPriorBaselineForSj(
  no_sj: string,
  skusMap: Record<string, number>,
  options?: {
    mode?: 'shortage_share' | 'continuation';
    updatedBy?: string;
    replaceExistingEntry?: boolean;
  }
): Promise<void> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  if (!cleanNoSj) return;

  const cleanSkus: Record<string, number> = {};
  for (const [k, v] of Object.entries(skusMap || {})) {
    const skuKey = String(k || '').trim().toUpperCase();
    const qtyVal = Math.max(0, Number(v) || 0);
    if (skuKey && qtyVal > 0) {
      cleanSkus[skuKey] = qtyVal;
    }
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const existingMap = await getPickingPriorBaselinesMap(true);
  const nextMap: PickingPriorBaselinesMap = {};

  for (const [sjKey, entry] of Object.entries(existingMap)) {
    const ts = new Date(entry.updatedAt || 0).getTime();
    if (!Number.isFinite(ts) || nowMs - ts <= PICKING_PRIOR_BASELINES_RETENTION_MS) {
      nextMap[sjKey] = entry;
    }
  }

  const prevEntry = nextMap[cleanNoSj];
  const mergedSkus: Record<string, number> = options?.replaceExistingEntry
    ? { ...cleanSkus }
    : { ...(prevEntry?.skus || {}) };
  if (!options?.replaceExistingEntry) {
    for (const [skuKey, qtyVal] of Object.entries(cleanSkus)) {
      mergedSkus[skuKey] = Math.max(mergedSkus[skuKey] || 0, qtyVal);
    }
  }

  if (Object.keys(mergedSkus).length > 0) {
    nextMap[cleanNoSj] = {
      updatedAt: nowIso,
      mode: options?.mode || prevEntry?.mode || 'shortage_share',
      skus: mergedSkus,
    };
  } else {
    delete nextMap[cleanNoSj];
  }

  const serialized = JSON.stringify(nextMap);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(LOCAL_PICKING_PRIOR_BASELINES_KEY, serialized);
    }
  } catch {}

  try {
    await saveSystemDoc({
      section_id: PICKING_PRIOR_BASELINES_DOC_ID,
      content: serialized,
      updated_by: options?.updatedBy || 'System',
      updated_at: nowIso,
    });
  } catch (err) {
    console.warn('[PickingBaseline] Gagal menyimpan baseline prioritas ke wms_system_docs:', err);
  }
}

function pickPrimaryFreshWarehouseLocation(
  stocks: StockRealtimeItem[],
  excludeLocations?: Iterable<string>,
  strategySorter?: (
    locations: Array<{ lokasi: string; qty: number; area?: string }>
  ) => Array<{ lokasi: string; qty: number; area: string }>
): string {
  if (!Array.isArray(stocks) || stocks.length === 0) return '-';
  const excludeSet = new Set<string>();
  if (excludeLocations) {
    for (const raw of excludeLocations) {
      const clean = String(raw || '').trim().toUpperCase();
      if (clean && clean !== '-' && clean !== 'KOSONG') excludeSet.add(clean);
    }
  }
  const locMap = new Map<string, { lokasi: string; qty: number; area: string }>();
  for (const stk of stocks) {
    const loc = String(stk.lokasi || '').trim().toUpperCase();
    const qty = Number(stk.sisa_stok) || 0;
    const area = getAreaFromLokasi(loc, stk.area);
    if (
      loc &&
      !/[,/;\n|]/.test(loc) &&
      loc !== '-' &&
      loc !== '--' &&
      loc !== 'KOSONG' &&
      qty > 0 &&
      isWarehouseLocation(loc, area)
    ) {
      const prev = locMap.get(loc);
      if (prev) prev.qty += qty;
      else locMap.set(loc, { lokasi: loc, qty, area });
    }
  }
  const rawLocs = Array.from(locMap.values());
  const sorted = strategySorter
    ? strategySorter(rawLocs)
    : rawLocs.sort((a, b) => {
        const pA = getPickingPriority(a.lokasi, a.area);
        const pB = getPickingPriority(b.lokasi, b.area);
        if (pA !== pB) return pA - pB;
        if (b.qty !== a.qty) return b.qty - a.qty;
        return a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true, sensitivity: 'base' });
      });
  if (sorted.length === 0) return '-';
  if (excludeSet.size > 0) {
    const alt = sorted.find((l) => !excludeSet.has(l.lokasi));
    if (alt) return alt.lokasi;
  }
  return sorted[0].lokasi;
}

/**
 * Reopen ONLY the unpicked/short-picked items of a completed Picking SJ for continuation picking.
 * - Preserves already-fulfilled rows as `SELESAI` so they are never double-picked.
 * - Regenerates fresh rack locations from live `stok_real_fisik` (never relying on stale initial locations).
 * - Prioritizes alternate fresh locations (Location 2) over previously failed locations when available.
 * - Preserves prior `qty_picked` baseline so `completePickingSuratJalanSupabase` only logs newly picked delta #OUT.
 */
export async function reopenRemainingPickingSJSupabase(
  no_sj: string,
  username: string,
  options?: {
    preferredLocationsBySku?: Record<string, string>;
    excludeFailedLocations?: boolean;
  }
): Promise<{
  ok: boolean;
  reason?: string;
  items: PickingListItem[];
  freshStocksBySku: Record<string, StockRealtimeItem[]>;
  activePickers: string[];
  reopenedCount: number;
  priorPickedBySku: Record<string, number>;
  updatedLocationsBySku: Record<string, { prevLokasi: string; nextLokasi: string; isAlternate: boolean }>;
}> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  const cleanUser = String(username || 'Operator').trim();
  if (!cleanNoSj) {
    return { ok: false, reason: 'Nomor Surat Jalan tidak valid.', items: [], freshStocksBySku: {}, activePickers: [], reopenedCount: 0, priorPickedBySku: {}, updatedLocationsBySku: {} };
  }

  try {
    // 1. Remove from persistent completed set so it stays active across reloads
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const compStr = localStorage.getItem('wms_completed_sjs_set');
        if (compStr) {
          const compSet = new Set<string>(JSON.parse(compStr));
          compSet.delete(cleanNoSj);
          localStorage.setItem('wms_completed_sjs_set', JSON.stringify(Array.from(compSet)));
        }
      }
    } catch {}

    // 2. Fetch authoritative live rows for this SJ
    const currentRows = await fetchActiveSjRealtimeRowsSupabase(cleanNoSj);
    if (currentRows.length === 0) {
      return { ok: false, reason: 'Data Surat Jalan tidak ditemukan di database.', items: [], freshStocksBySku: {}, activePickers: [], reopenedCount: 0, priorPickedBySku: {}, updatedLocationsBySku: {} };
    }

    // 3. Identify ONLY regular rows that still have remaining qty (qty_picked < qty_req)
    const remainingRows = currentRows.filter((r) => {
      const req = Number(r.qty_req) || 0;
      const picked = Math.max(0, Number(r.qty_picked) || 0);
      return req > 0 && !r.is_unexpected && picked < req;
    });

    if (remainingRows.length === 0) {
      return {
        ok: false,
        reason: 'Semua item pada Surat Jalan ini sudah terpicking 100% lengkap.',
        items: currentRows,
        freshStocksBySku: {},
        activePickers: [],
        reopenedCount: 0,
        priorPickedBySku: {},
        updatedLocationsBySku: {},
      };
    }

    // 4. Regenerate FRESH live warehouse rack locations for every remaining SKU (forceRefresh=true agar tidak pakai cache 15dtk)
    const remainingSkus = Array.from(
      new Set(remainingRows.map((r) => String(r.sku || '').trim().toUpperCase()).filter(Boolean))
    );
    const freshStocksList = await fetchStockForSkus(remainingSkus, { forceRefresh: true });
    const freshStocksBySku: Record<string, StockRealtimeItem[]> = {};
    remainingSkus.forEach((s) => {
      freshStocksBySku[s] = [];
    });
    freshStocksList.forEach((stk) => {
      const key = String(stk.sku || '').trim().toUpperCase();
      if (!freshStocksBySku[key]) freshStocksBySku[key] = [];
      freshStocksBySku[key].push(stk);
    });

    const remainingIdOrSkuSet = new Set<string>();
    remainingRows.forEach((r) => {
      if (r.id && !String(r.id).startsWith('pick_')) remainingIdOrSkuSet.add(`id:${r.id}`);
      remainingIdOrSkuSet.add(`sku:${String(r.sku || '').trim().toUpperCase()}`);
    });

    const { inferPickingChannelFromCode, sortLocationsByChannelStrategy } = await import(
      '../utils/pickingAllocationEngine'
    );
    const priorPickedBySku: Record<string, number> = {};
    const updatedLocationsBySku: Record<string, { prevLokasi: string; nextLokasi: string; isAlternate: boolean }> = {};
    const updatedRows: PickingListItem[] = [];
    const patchPromises: Promise<any>[] = [];
    const preferAlt = options?.excludeFailedLocations ?? true;
    const preferredMap = options?.preferredLocationsBySku || {};

    for (const row of currentRows) {
      const skuKey = String(row.sku || '').trim().toUpperCase();
      const priorPicked = Math.max(0, Number(row.qty_picked) || 0);
      if (skuKey) {
        priorPickedBySku[skuKey] = Math.max(priorPickedBySku[skuKey] || 0, priorPicked);
      }

      const isRemaining =
        (row.id && !String(row.id).startsWith('pick_') && remainingIdOrSkuSet.has(`id:${row.id}`)) ||
        (Number(row.qty_req) > 0 && !row.is_unexpected && priorPicked < Number(row.qty_req));

      if (!isRemaining) {
        // Keep already-fulfilled or unexpected rows locked as SELESAI
        updatedRows.push({
          ...row,
          prev_qty_picked: priorPicked,
          status: 'SELESAI',
        });
        continue;
      }

      const isWarehouseTujuan = /manual\s*shipment|alter|marketplace|gudang|warehouse|retur/i.test(row.tujuan || '');
      const isStoreOnly = !isWarehouseTujuan && /store|toko|outlet/i.test(row.tujuan || '');
      const prevLokasiClean = String(row.lokasi || '-').trim().toUpperCase() || '-';
      const explicitPref = String(preferredMap[skuKey] || '').trim().toUpperCase();
      const rowChannelId = inferPickingChannelFromCode(row.no_sj || cleanNoSj, row.tujuan);
      const freshLokasi = isStoreOnly
        ? (row.lokasi && row.lokasi !== '-' && row.lokasi !== 'KOSONG' ? row.lokasi : (row.tujuan || 'STORE'))
        : explicitPref && explicitPref !== '-' && explicitPref !== 'KOSONG'
          ? explicitPref
          : pickPrimaryFreshWarehouseLocation(
              freshStocksBySku[skuKey] || [],
              preferAlt && prevLokasiClean !== '-' && prevLokasiClean !== 'KOSONG' ? [prevLokasiClean] : undefined,
              (candidates) =>
                sortLocationsByChannelStrategy(candidates, rowChannelId).primaryLocs.map((l) => ({
                  lokasi: l.lokasi,
                  qty: l.qty,
                  area: l.area,
                }))
            );

      if (skuKey) {
        updatedLocationsBySku[skuKey] = {
          prevLokasi: prevLokasiClean,
          nextLokasi: freshLokasi,
          isAlternate:
            Boolean(freshLokasi) &&
            freshLokasi !== '-' &&
            freshLokasi !== 'KOSONG' &&
            prevLokasiClean !== '-' &&
            prevLokasiClean !== freshLokasi,
        };
      }

      const nextPickerField = mergePickerNamesWithLastActor(row.picker_name, cleanUser);
      const updatedRow: PickingListItem = {
        ...row,
        lokasi: freshLokasi,
        lokasi_picked: undefined,
        qty_picked: priorPicked,
        prev_qty_picked: priorPicked,
        is_kosong: false,
        status: 'SEDANG PICKING',
        picker_name: nextPickerField,
      };
      updatedRows.push(updatedRow);

      const cond =
        row.id && !String(row.id).startsWith('pick_')
          ? `id=eq.${encodeURIComponent(String(row.id))}`
          : `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(skuKey)}`;

      patchPromises.push(
        supabaseFetch(
          'picking_list',
          'PATCH',
          {
            status: 'SEDANG PICKING',
            picker_name: nextPickerField,
            lokasi: freshLokasi,
          },
          cond
        )
      );
    }

    if (patchPromises.length > 0) {
      await Promise.all(patchPromises);
    }

    // Persist baseline so subsequent completions & multi-device opens never double-deduct prior #OUT
    if (Object.keys(priorPickedBySku).length > 0) {
      await savePickingPriorBaselineForSj(cleanNoSj, priorPickedBySku, {
        mode: 'continuation',
        updatedBy: cleanUser,
      }).catch(() => {});
    }

    // 5. Update local picking caches immediately
    const updateCache = (storageKey: string) => {
      try {
        const rawStr = localStorage.getItem(storageKey);
        if (!rawStr) return;
        const cached: PickingListItem[] = JSON.parse(rawStr);
        if (!Array.isArray(cached)) return;
        const updatedBySku = new Map<string, PickingListItem>();
        updatedRows.forEach((u) => updatedBySku.set(String(u.sku || '').trim().toUpperCase(), u));
        const nextCached = cached.map((c) => {
          if ((c.no_sj || '').toUpperCase().trim() !== cleanNoSj) return c;
          const match = updatedBySku.get(String(c.sku || '').trim().toUpperCase());
          return match ? { ...c, ...match } : c;
        });
        localStorage.setItem(storageKey, JSON.stringify(nextCached));
      } catch {}
    };
    updateCache('wms_picking_cache');
    updateCache('wms_raw_picking_list_cache');

    invalidatePickingListCache();

    const activePickers: string[] = [];
    updatedRows.forEach((r) => {
      if (r.status !== 'SELESAI') {
        parsePickerNamesList(r.picker_name).forEach((p) => {
          if (!activePickers.some((ex) => isSameOperatorIdentity(ex, p))) {
            activePickers.push(p);
          }
        });
      }
    });
    if (!activePickers.some((ex) => isSameOperatorIdentity(ex, cleanUser))) {
      activePickers.push(cleanUser);
    }

    return {
      ok: true,
      items: updatedRows,
      freshStocksBySku,
      activePickers,
      reopenedCount: remainingRows.length,
      priorPickedBySku,
      updatedLocationsBySku,
    };
  } catch (err) {
    console.warn('Failed to reopen remaining picking SJ:', err);
    return {
      ok: false,
      reason: 'Gagal membuka ulang sisa picking ke server. Periksa koneksi internet Anda.',
      items: [],
      freshStocksBySku: {},
      activePickers: [],
      reopenedCount: 0,
      priorPickedBySku: {},
      updatedLocationsBySku: {},
    };
  }
}

/**
 * Share shortage items (Selisih Kurang) from Pengecekan Surat Jalan (Pengiriman) to Tugas Picking.
 * - If the SJ already exists in `picking_list`, reopens ONLY the short SKUs into `PENDING` with `qty_picked = qty_scan`
 *   and fresh live rack locations from `stok_real_fisik`, while keeping matched SKUs as `SELESAI`.
 * - If the SJ does NOT exist in `picking_list` yet, creates the SJ entry pre-filled with `qty_picked = qty_scan`
 *   (`PENDING` for short items, `SELESAI` for already-matched items).
 * - Saves per-SKU baseline into `picking_shortage_baselines_v1` so completion ONLY logs `#OUT` for newly picked shortage qty.
 */
export async function shareShortageToPickingAppSupabase(params: {
  no_sj: string;
  destination: string;
  source?: string;
  tanggal_sj?: string;
  operatorName?: string;
  items: Array<{
    sku: string;
    nama_produk?: string;
    size?: string;
    qty_sj: number;
    qty_scan: number;
  }>;
}): Promise<{
  ok: boolean;
  reason?: string;
  mode: 'updated' | 'created';
  shortageSkuCount: number;
  shortageTotalPcs: number;
  alreadyFulfilledPcs: number;
  invoice_picking?: string;
}> {
  const cleanNoSj = String(params.no_sj || '').trim().toUpperCase();
  const cleanDest = String(params.destination || 'Store').trim() || 'Store';
  const cleanSource = String(params.source || '').trim();
  const cleanOperator = String(params.operatorName || 'Admin').trim();
  const nowIso = new Date().toISOString();

  if (!cleanNoSj) {
    return {
      ok: false,
      reason: 'Nomor Surat Jalan tidak valid.',
      mode: 'created',
      shortageSkuCount: 0,
      shortageTotalPcs: 0,
      alreadyFulfilledPcs: 0,
    };
  }

  // Deduplicate & aggregate regular items by SKU
  const aggregatedBySku = new Map<
    string,
    { sku: string; nama_produk: string; size: string; qty_sj: number; qty_scan: number }
  >();
  for (const rawIt of params.items || []) {
    const skuKey = String(rawIt.sku || '').trim().toUpperCase();
    const qtySj = Math.max(0, Number(rawIt.qty_sj) || 0);
    const qtyScan = Math.max(0, Number(rawIt.qty_scan) || 0);
    if (!skuKey || qtySj <= 0) continue;
    const prev = aggregatedBySku.get(skuKey);
    if (prev) {
      prev.qty_sj += qtySj;
      prev.qty_scan += qtyScan;
    } else {
      aggregatedBySku.set(skuKey, {
        sku: skuKey,
        nama_produk: String(rawIt.nama_produk || skuKey).trim(),
        size: String(rawIt.size || '-').trim() || '-',
        qty_sj: qtySj,
        qty_scan: qtyScan,
      });
    }
  }

  const allItems = Array.from(aggregatedBySku.values());
  const shortageItems = allItems.filter((it) => it.qty_scan < it.qty_sj);
  if (shortageItems.length === 0) {
    return {
      ok: false,
      reason: 'Tidak ada item selisih kurang pada Surat Jalan ini.',
      mode: 'created',
      shortageSkuCount: 0,
      shortageTotalPcs: 0,
      alreadyFulfilledPcs: 0,
    };
  }

  const shortageTotalPcs = shortageItems.reduce((sum, it) => sum + Math.max(0, it.qty_sj - it.qty_scan), 0);
  const alreadyFulfilledPcs = allItems.reduce((sum, it) => sum + Math.min(it.qty_sj, it.qty_scan), 0);

  try {
    // Clear from local completed set & stale draft so SJ appears back in active queue
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const compStr = localStorage.getItem('wms_completed_sjs_set');
        if (compStr) {
          const compSet = new Set<string>(JSON.parse(compStr));
          compSet.delete(cleanNoSj);
          localStorage.setItem('wms_completed_sjs_set', JSON.stringify(Array.from(compSet)));
        }
        const draftsRaw = localStorage.getItem('wms_picking_sj_drafts_v1');
        if (draftsRaw) {
          const draftsObj = JSON.parse(draftsRaw);
          if (draftsObj && typeof draftsObj === 'object' && draftsObj[cleanNoSj]) {
            delete draftsObj[cleanNoSj];
            localStorage.setItem('wms_picking_sj_drafts_v1', JSON.stringify(draftsObj));
          }
        }
      }
    } catch {}

    const isSourceStore =
      Boolean(cleanSource) &&
      !/warehouse|gudang|pusat/i.test(cleanSource) &&
      /store|toko|outlet/i.test(cleanSource);

    const shortageSkus = shortageItems.map((it) => it.sku);
    const [currentRows, loggedOutMap, existingBaselines, freshStocksList] = await Promise.all([
      fetchActiveSjRealtimeRowsSupabase(cleanNoSj),
      fetchLoggedOutQtyBySkuForSj(cleanNoSj),
      getPickingPriorBaselinesForSj(cleanNoSj, true),
      isSourceStore ? Promise.resolve([] as StockRealtimeItem[]) : fetchStockForSkus(shortageSkus),
    ]);

    const freshStocksBySku: Record<string, StockRealtimeItem[]> = {};
    freshStocksList.forEach((stk) => {
      const k = String(stk.sku || '').trim().toUpperCase();
      if (!freshStocksBySku[k]) freshStocksBySku[k] = [];
      freshStocksBySku[k].push(stk);
    });

    const resolveFreshLoc = (skuKey: string): string => {
      if (isSourceStore) return cleanSource || cleanDest || 'STORE';
      const primary = pickPrimaryFreshWarehouseLocation(freshStocksBySku[skuKey] || []);
      if (primary && primary !== '-') return primary;
      const cachedCat = memoryProductCache?.find(
        (p) =>
          (p.k && p.k.trim().toUpperCase() === skuKey) ||
          ((p as any).sku && String((p as any).sku).trim().toUpperCase() === skuKey)
      );
      const locItem = Array.isArray(cachedCat?.locList) ? cachedCat?.locList[0] : null;
      const locStr = typeof locItem === 'string' ? locItem : locItem?.lokasi;
      return cachedCat?.lokasi || locStr || '-';
    };

    const resolveCatalogMeta = (item: { sku: string; nama_produk: string; size: string }) => {
      const cachedCat = memoryProductCache?.find(
        (p) =>
          (p.k && p.k.trim().toUpperCase() === item.sku) ||
          ((p as any).sku && String((p as any).sku).trim().toUpperCase() === item.sku)
      );
      const catSize = cachedCat?.s || (cachedCat as any)?.size || (cachedCat as any)?.variant;
      const cleanSize =
        item.size && item.size !== '-'
          ? item.size
          : catSize && String(catSize).trim()
          ? String(catSize).trim()
          : '-';
      const rawNama = (item.nama_produk || '').trim();
      const catNama = cachedCat?.p || (cachedCat as any)?.nama_produk || cachedCat?.n;
      const cleanNama =
        !rawNama || rawNama.toUpperCase() === item.sku
          ? (catNama ? String(catNama).trim() : item.sku)
          : rawNama;
      return { nama_produk: cleanNama, size: cleanSize };
    };

    const baselineToSave: Record<string, number> = {};
    const allResultRows: PickingListItem[] = [];
    let resolvedInvoicePicking = '';
    let mode: 'updated' | 'created' = 'created';

    if (currentRows.length > 0) {
      mode = 'updated';
      resolvedInvoicePicking =
        currentRows.find((r) => r.invoice_picking && String(r.invoice_picking).trim())?.invoice_picking || '';

      const rowBySku = new Map<string, PickingListItem[]>();
      currentRows.forEach((r) => {
        const k = String(r.sku || '').trim().toUpperCase();
        if (!k) return;
        const arr = rowBySku.get(k) || [];
        arr.push(r);
        rowBySku.set(k, arr);
      });

      const patchJobs: Array<{ cond: string; body: Record<string, any> }> = [];
      const rowsToInsert: Array<{
        invoice_picking?: string;
        no_sj: string;
        tanggal?: string;
        tujuan?: string;
        sku: string;
        nama_produk: string;
        size?: string;
        qty_req: number;
        qty_picked?: number;
        lokasi?: string;
        status?: string;
        picker_name?: string;
        created_at?: string;
      }> = [];

      const handledExistingIds = new Set<string>();

      for (const item of allItems) {
        const existingForSku = rowBySku.get(item.sku) || [];
        const isShort = item.qty_scan < item.qty_sj;
        const checkedQty = Math.min(item.qty_sj, Math.max(0, item.qty_scan));
        const priorLoggedOut = loggedOutMap.get(item.sku) || 0;
        const priorSavedBase = existingBaselines[item.sku] || 0;
        const effectiveBaseline = Math.max(checkedQty, priorLoggedOut, priorSavedBase);
        if (effectiveBaseline > 0) {
          baselineToSave[item.sku] = effectiveBaseline;
        }

        const freshLoc = isShort ? resolveFreshLoc(item.sku) : '-';
        const meta = resolveCatalogMeta(item);

        if (existingForSku.length > 0) {
          const primaryRow = existingForSku[0];
          existingForSku.forEach((r) => handledExistingIds.add(String(r.id || r.sku)));
          const cond =
            primaryRow.id && !String(primaryRow.id).startsWith('pick_')
              ? `id=eq.${encodeURIComponent(String(primaryRow.id))}`
              : `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(item.sku)}`;

          if (isShort) {
            patchJobs.push({
              cond,
              body: {
                qty_req: item.qty_sj,
                qty_picked: checkedQty,
                status: 'PENDING',
                picker_name: '',
                lokasi: freshLoc,
              },
            });
            allResultRows.push({
              ...primaryRow,
              nama_produk: meta.nama_produk,
              size: meta.size,
              qty_req: item.qty_sj,
              qty_picked: checkedQty,
              prev_qty_picked: checkedQty > 0 ? checkedQty : undefined,
              status: 'PENDING',
              picker_name: '',
              lokasi: freshLoc,
              lokasi_picked: undefined,
              is_kosong: false,
            });
          } else {
            const fulfilledQty = Math.max(item.qty_sj, Number(primaryRow.qty_picked) || 0, checkedQty);
            patchJobs.push({
              cond,
              body: {
                qty_req: item.qty_sj,
                qty_picked: fulfilledQty,
                status: 'SELESAI',
              },
            });
            allResultRows.push({
              ...primaryRow,
              qty_req: item.qty_sj,
              qty_picked: fulfilledQty,
              prev_qty_picked: fulfilledQty,
              status: 'SELESAI',
            });
          }

          // Mark duplicate extra rows for the same SKU (if any) as SELESAI so no orphan row stays PENDING
          for (let dIdx = 1; dIdx < existingForSku.length; dIdx++) {
            const dupRow = existingForSku[dIdx];
            if (dupRow.status !== 'SELESAI' && dupRow.id && !String(dupRow.id).startsWith('pick_')) {
              patchJobs.push({
                cond: `id=eq.${encodeURIComponent(String(dupRow.id))}`,
                body: { status: 'SELESAI', qty_picked: Number(dupRow.qty_req) || 0 },
              });
            }
          }
        } else if (isShort) {
          rowsToInsert.push({
            invoice_picking: resolvedInvoicePicking,
            no_sj: cleanNoSj,
            tanggal: (params.tanggal_sj || nowIso).slice(0, 10),
            tujuan: cleanDest,
            sku: item.sku,
            nama_produk: meta.nama_produk,
            size: meta.size,
            qty_req: item.qty_sj,
            qty_picked: checkedQty,
            lokasi: freshLoc,
            status: 'PENDING',
            picker_name: '',
            created_at: nowIso,
          });
          allResultRows.push({
            id: `pick_${cleanNoSj}_${item.sku}_${Date.now()}`,
            invoice_picking: resolvedInvoicePicking,
            no_sj: cleanNoSj,
            tanggal: (params.tanggal_sj || nowIso).slice(0, 10),
            tujuan: cleanDest,
            sku: item.sku,
            nama_produk: meta.nama_produk,
            size: meta.size,
            qty_req: item.qty_sj,
            qty_picked: checkedQty,
            prev_qty_picked: checkedQty > 0 ? checkedQty : undefined,
            lokasi: freshLoc,
            status: 'PENDING',
            picker_name: '',
            created_at: nowIso,
          });
        }
      }

      // Close out any stale non-shortage rows on this SJ that weren't in Pengecekan SJ
      for (const remRow of currentRows) {
        if (!handledExistingIds.has(String(remRow.id || remRow.sku)) && remRow.status !== 'SELESAI') {
          if (remRow.id && !String(remRow.id).startsWith('pick_')) {
            patchJobs.push({
              cond: `id=eq.${encodeURIComponent(String(remRow.id))}`,
              body: { status: 'SELESAI' },
            });
          }
          allResultRows.push({ ...remRow, status: 'SELESAI' });
        }
      }

      const PATCH_CONCURRENCY = 8;
      for (let i = 0; i < patchJobs.length; i += PATCH_CONCURRENCY) {
        const chunk = patchJobs.slice(i, i + PATCH_CONCURRENCY);
        await Promise.all(
          chunk.map((job) => supabaseFetch('picking_list', 'PATCH', job.body, job.cond))
        );
      }

      if (rowsToInsert.length > 0) {
        await insertPickingListRowsToSupabase(rowsToInsert);
      }
    } else {
      mode = 'created';
      const dateStr = nowIso.slice(2, 10).replace(/-/g, '');
      const tipeCode = cleanNoSj.includes('SPS')
        ? 'SPS'
        : cleanDest.toLowerCase().includes('marketplace') || cleanNoSj.includes('SHP') || cleanNoSj.includes('TKTK')
        ? 'MRK'
        : 'SJL';
      const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
      resolvedInvoicePicking = `WA${dateStr}${tipeCode}${randomStr}`;

      const baseTime = Math.max(Date.now(), lastPickingBatchBaseTime + 1);
      lastPickingBatchBaseTime = baseTime;

      const cleanDate = (params.tanggal_sj || nowIso).slice(0, 10);
      const newRows: PickingListItem[] = allItems.map((item, idx) => {
        const isShort = item.qty_scan < item.qty_sj;
        const checkedQty = Math.min(item.qty_sj, Math.max(0, item.qty_scan));
        const priorLoggedOut = loggedOutMap.get(item.sku) || 0;
        const priorSavedBase = existingBaselines[item.sku] || 0;
        const effectiveBaseline = Math.max(checkedQty, priorLoggedOut, priorSavedBase);
        if (effectiveBaseline > 0) {
          baselineToSave[item.sku] = effectiveBaseline;
        }
        const meta = resolveCatalogMeta(item);
        const freshLoc = isShort ? resolveFreshLoc(item.sku) : '-';

        return {
          id: baseTime * 1000 + (idx % 1000),
          invoice_picking: resolvedInvoicePicking,
          no_sj: cleanNoSj,
          tanggal: cleanDate,
          tujuan: cleanDest,
          sku: item.sku,
          nama_produk: meta.nama_produk,
          size: meta.size,
          qty_req: item.qty_sj,
          qty_picked: isShort ? checkedQty : item.qty_sj,
          prev_qty_picked: effectiveBaseline > 0 ? effectiveBaseline : undefined,
          lokasi: freshLoc,
          status: isShort ? ('PENDING' as const) : ('SELESAI' as const),
          picker_name: '',
          created_at: nowIso,
        };
      });

      await insertPickingListRowsToSupabase(newRows);
      allResultRows.push(...newRows);
    }

    // Persist authoritative prior baseline so #OUT on submit ONLY deducts newly picked shortage qty
    await savePickingPriorBaselineForSj(cleanNoSj, baselineToSave, {
      mode: 'shortage_share',
      updatedBy: cleanOperator,
      replaceExistingEntry: true,
    });

    // Update local picking caches immediately
    const updateLocalCache = (storageKey: string) => {
      try {
        const rawStr = localStorage.getItem(storageKey);
        const cached: PickingListItem[] = rawStr ? JSON.parse(rawStr) : [];
        const filtered = Array.isArray(cached)
          ? cached.filter((c) => String(c.no_sj || '').trim().toUpperCase() !== cleanNoSj)
          : [];
        localStorage.setItem(storageKey, JSON.stringify([...allResultRows, ...filtered]));
      } catch {}
    };
    updateLocalCache('wms_picking_cache');
    updateLocalCache('wms_raw_picking_list_cache');

    invalidatePickingListCache();

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('picking_list_updated', { detail: allResultRows }));
        window.dispatchEvent(new CustomEvent('wms_picking_list_updated', { detail: allResultRows }));
      } catch {}
    }

    globalRealtimeStore
      .broadcastEvent('sj_reopened', {
        no_sj: cleanNoSj,
        reopened_count: shortageItems.length,
      })
      .catch(() => {});

    return {
      ok: true,
      mode,
      shortageSkuCount: shortageItems.length,
      shortageTotalPcs,
      alreadyFulfilledPcs,
      invoice_picking: resolvedInvoicePicking,
    };
  } catch (err: any) {
    console.error('[shareShortageToPickingAppSupabase] Error:', err);
    return {
      ok: false,
      reason: err?.message || 'Gagal mengirim kekurangan ke Tugas Picking.',
      mode: 'created',
      shortageSkuCount: 0,
      shortageTotalPcs: 0,
      alreadyFulfilledPcs: 0,
    };
  }
}


export async function syncSinglePickingItemRealtimeSupabase(params: {
  id?: string | number;
  no_sj: string;
  sku: string;
  delta?: number;
  absoluteQty?: number;
  markKosong?: boolean;
  lokasi_picked?: string;
  pickSplits?: PickingSplitAllocation[];
  username: string;
  currentItem?: PickingListItem;
}): Promise<{
  item: PickingListItem | null;
  isOverPick: boolean;
  previousPicker: string;
  serverQtyBefore: number;
  newQty: number;
  remoteSaved: boolean;
}> {
  const cleanNoSj = String(params.no_sj || '').trim().toUpperCase();
  const cleanSku = String(params.sku || '').trim().toUpperCase();
  const cleanUser = String(params.username || 'Operator').trim();

  const condition =
    params.id && !String(params.id).startsWith('pick_')
      ? `id=eq.${params.id}`
      : `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(cleanSku)}`;

  let serverRow: PickingListItem | null = null;
  let remoteGetOk = false;
  try {
    const rows = await supabaseFetch<any[]>(
      'picking_list',
      'GET',
      null,
      `${condition}&select=id,no_sj,tanggal,tujuan,sku,nama_produk,qty_req,qty_picked,lokasi,status,picker_name,created_at,invoice_picking`
    );
    remoteGetOk = true;
    if (Array.isArray(rows) && rows.length > 0) {
      serverRow = extractPickingItemFromRow(rows[0]);
    }
  } catch {}

  const baseItem = serverRow || params.currentItem || null;
  const qtyReq = Math.max(1, Number(baseItem?.qty_req ?? params.currentItem?.qty_req ?? 1) || 1);
  const serverQtyBefore = Math.max(0, Number(serverRow?.qty_picked ?? params.currentItem?.qty_picked ?? 0) || 0);
  const previousPickerList = parsePickerNamesList(serverRow?.picker_name || params.currentItem?.picker_name);
  const previousLastPicker =
    serverQtyBefore > 0 && previousPickerList.length > 0
      ? previousPickerList[previousPickerList.length - 1]
      : '';

  let newQty = serverQtyBefore;
  if (typeof params.delta === 'number') {
    newQty = Math.max(0, serverQtyBefore + params.delta);
  } else if (typeof params.absoluteQty === 'number') {
    newQty = Math.max(0, params.absoluteQty);
  }

  const isKosong = Boolean(params.markKosong);
  const nextStatus: PickingListItem['status'] = isKosong
    ? 'KOSONG'
    : newQty > 0
    ? 'SEDANG PICKING'
    : 'PENDING';

  // PER-ITEM PICKER ATTRIBUTION:
  // 1. If explicit pickSplits carry distinct pickers -> use exact split pickers.
  // 2. If transitioning from unpicked (0) -> picked (>0) or marked KOSONG from unpicked -> stamp ONLY cleanUser
  //    (do NOT inherit unrelated collaborators who merely opened the SJ!).
  // 3. If adding more qty on top of an already-picked item -> merge existing actual picker(s) + cleanUser.
  const splitPickers = getPickSplitsDistinctPickers(params.pickSplits || params.currentItem?.pick_splits);
  let nextPickerName = cleanUser;
  if (splitPickers.length > 0 && newQty > 0) {
    nextPickerName = splitPickers.join(', ');
  } else if (newQty > 0 && serverQtyBefore === 0) {
    nextPickerName = cleanUser;
  } else if (isKosong && serverQtyBefore === 0) {
    nextPickerName = cleanUser;
  } else if (newQty > 0 && serverQtyBefore > 0) {
    nextPickerName = mergePickerNamesWithLastActor(
      serverRow?.picker_name || params.currentItem?.picker_name,
      cleanUser
    );
  } else {
    // Reset to 0 -> keep existing SJ collaborator list or cleanUser
    nextPickerName = (serverRow?.picker_name || params.currentItem?.picker_name || cleanUser).trim();
  }

  const isOverPick = newQty > qtyReq && (typeof params.delta === 'number' ? params.delta > 0 : newQty > serverQtyBefore);

  let remoteSaved = false;
  if (!(typeof params.delta === 'number' && !remoteGetOk)) {
    try {
      await supabaseFetch(
        'picking_list',
        'PATCH',
        {
          qty_picked: newQty,
          status: nextStatus,
          picker_name: nextPickerName,
        },
        condition
      );
      invalidatePickingListCache();
      remoteSaved = true;
    } catch (err) {
      console.warn('Realtime single item patch failed (queued for retry):', err);
      remoteSaved = false;
    }
  }

  const updatedItem: PickingListItem | null = baseItem
    ? {
        ...baseItem,
        qty_picked: newQty,
        lokasi_picked: params.lokasi_picked || baseItem.lokasi_picked,
        pick_splits: params.pickSplits || baseItem.pick_splits,
        status: nextStatus,
        picker_name: nextPickerName,
        last_picked_by: newQty > 0 || isKosong ? cleanUser : undefined,
        is_kosong: isKosong,
      }
    : null;

  // Also update local cache immediately
  if (updatedItem && remoteSaved) {
    try {
      const cached: PickingListItem[] = JSON.parse(localStorage.getItem('wms_picking_cache') || '[]');
      const idx = cached.findIndex(
        (c) =>
          (updatedItem.id && c.id === updatedItem.id) ||
          (c.no_sj?.toUpperCase() === cleanNoSj && c.sku?.toUpperCase() === cleanSku)
      );
      if (idx >= 0) {
        cached[idx] = { ...cached[idx], ...updatedItem };
        localStorage.setItem('wms_picking_cache', JSON.stringify(cached));
      }
    } catch {}
  }

  return {
    item: updatedItem,
    isOverPick,
    previousPicker: previousLastPicker || cleanUser,
    serverQtyBefore,
    newQty,
    remoteSaved,
  };
}

export interface PickingListHistoryMeta {
  totalRows: number | null;
  loadedOffset: number;
  hasMore: boolean;
}

const PICKING_LIST_SELECT =
  'select=id,no_sj,tanggal,tujuan,sku,nama_produk,qty_req,qty_picked,lokasi,status,picker_name,created_at,invoice_picking';

let memoryPickingListCache: PickingListItem[] | null = null;
let memoryPickingListLastFetch = 0;
let inflightPickingListPromise: Promise<PickingListItem[]> | null = null;
let pickingListHistoryMeta: PickingListHistoryMeta = {
  totalRows: null,
  loadedOffset: 0,
  hasMore: false,
};

export function getPickingListHistoryMeta(): PickingListHistoryMeta {
  return { ...pickingListHistoryMeta };
}

export function invalidatePickingListCache(): void {
  memoryPickingListCache = null;
  memoryPickingListLastFetch = 0;
}

async function fetchPickingListPageWithExactCount(
  query: string
): Promise<{ rows: any[]; totalRows: number | null }> {
  const { url, key } = getStoredSupabaseConfig();
  if (!url || !key) throw new Error('Konfigurasi Supabase belum diatur');
  const cleanUrl = url.replace(/\/+$/, '');
  const resp = await fetch(`${cleanUrl}/rest/v1/picking_list?${query}`, {
    method: 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
      Prefer: 'count=exact',
    },
  });
  if (!resp.ok) {
    throw new Error(`PostgREST picking_list error ${resp.status}`);
  }
  const contentRange = resp.headers.get('content-range') || '';
  const totalMatch = contentRange.match(/\/(\d+)$/);
  const totalRows = totalMatch ? parseInt(totalMatch[1], 10) : null;
  const rows = await resp.json();
  return {
    rows: Array.isArray(rows) ? rows : [],
    totalRows: Number.isFinite(totalRows) ? totalRows : null,
  };
}

function deduplicateAndParsePickingRows(
  combinedRows: any[],
  pendingOutboxSJs: Set<string>
): PickingListItem[] {
  const itemsMap = new Map<string, PickingListItem>();
  const getStatusRank = (st?: string): number => {
    const s = String(st || '').toUpperCase().trim();
    if (s === 'SELESAI') return 3;
    if (s === 'SEDANG PICKING' || s === 'KOSONG') return 2;
    return 1;
  };

  for (const r of combinedRows) {
    const item = extractPickingItemFromRow(r);
    if (!item) continue;
    const sjKey = (item.no_sj || '').toUpperCase().trim();
    if (pendingOutboxSJs.has(sjKey)) {
      item.status = 'SELESAI';
    }
    const mapKey = `${sjKey}__${(item.sku || '').toUpperCase().trim()}`;
    const existing = itemsMap.get(mapKey);
    if (!existing) {
      itemsMap.set(mapKey, item);
    } else {
      const newRank = getStatusRank(item.status);
      const oldRank = getStatusRank(existing.status);
      const newPicked = Number(item.qty_picked) || 0;
      const oldPicked = Number(existing.qty_picked) || 0;
      const shouldReplace =
        newRank > oldRank ||
        (newRank === oldRank && newPicked > oldPicked) ||
        (newRank === oldRank && newPicked === oldPicked && Boolean(item.invoice_picking) && !existing.invoice_picking);
      if (shouldReplace) {
        itemsMap.set(mapKey, item);
      }
    }
  }

  const result = Array.from(itemsMap.values());
  result.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  return result;
}

export async function fetchPickingListFromSupabase(forceRefresh = false): Promise<PickingListItem[]> {
  if (!forceRefresh && memoryPickingListCache && memoryPickingListCache.length > 0 && Date.now() - memoryPickingListLastFetch < 5 * 60 * 1000) {
    return memoryPickingListCache;
  }
  if (!forceRefresh && inflightPickingListPromise) {
    return inflightPickingListPromise;
  }

  const runFetch = async (): Promise<PickingListItem[]> => {
    // Retrieve persistent set of completed Surat Jalan & offline outbox SJs
    const storedCompletedSJs = new Set<string>();
    const pendingOutboxSJs = new Set<string>();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const cStr = localStorage.getItem('wms_completed_sjs_set');
        if (cStr) {
          const arr = JSON.parse(cStr);
          if (Array.isArray(arr)) {
            arr.forEach((s) => storedCompletedSJs.add(String(s).toUpperCase().trim()));
          }
        }
        const outboxStr = localStorage.getItem('wms_picking_outbox_v1');
        if (outboxStr) {
          const outboxArr = JSON.parse(outboxStr);
          if (Array.isArray(outboxArr)) {
            outboxArr.forEach((b: any) => {
              if (b?.no_sj) pendingOutboxSJs.add(String(b.no_sj).toUpperCase().trim());
            });
          }
        }
      }
    } catch {}

    const INITIAL_PAGE_LIMIT = 1000;
    const MAX_ACTIVE_PAGES = 10;

    // Fetch recent picking_list rows (with exact total count) + ALL active (non-SELESAI) rows concurrently.
    // Active rows are paginated beyond PostgREST's 1,000-row cap so Dashboard/Picking never truncate counts.
    // HARD GUARD: NEVER auto-insert rows from `peminjaman` during read/fetch.
    const fetchAllActivePickingRows = async (): Promise<any[]> => {
      const collected: any[] = [];
      for (let page = 0; page < MAX_ACTIVE_PAGES; page++) {
        const rows = await supabaseFetch<any[]>(
          'picking_list',
          'GET',
          null,
          `${PICKING_LIST_SELECT}&status=neq.SELESAI&order=id.asc&limit=${INITIAL_PAGE_LIMIT}&offset=${page * INITIAL_PAGE_LIMIT}`
        );
        if (!Array.isArray(rows) || rows.length === 0) break;
        collected.push(...rows);
        if (rows.length < INITIAL_PAGE_LIMIT) break;
      }
      return collected;
    };

    const [recentRes, activeRes] = await Promise.allSettled([
      fetchPickingListPageWithExactCount(
        `${PICKING_LIST_SELECT}&order=created_at.desc&limit=${INITIAL_PAGE_LIMIT}`
      ),
      fetchAllActivePickingRows(),
    ]);

    const combinedRows: any[] = [];
    let recentRows: any[] = [];
    let totalRows: number | null = null;
    if (recentRes.status === 'fulfilled') {
      recentRows = recentRes.value.rows || [];
      totalRows = recentRes.value.totalRows;
      combinedRows.push(...recentRows);
    } else {
      throw recentRes.reason;
    }
    if (activeRes.status === 'fulfilled' && Array.isArray(activeRes.value)) {
      combinedRows.push(...activeRes.value);
    }

    // TAIL-SJ BOUNDARY COMPLETENESS GUARD:
    // If a large SJ sits on the 1000-row cutoff boundary, fetch the rest of that tail SJ
    // so it NEVER renders with partial/truncated SKU counts.
    if (recentRows.length >= INITIAL_PAGE_LIMIT) {
      const tailSj = String(recentRows[recentRows.length - 1]?.no_sj || '').trim().toUpperCase();
      if (tailSj) {
        try {
          const tailRows = await supabaseFetch<any[]>(
            'picking_list',
            'GET',
            null,
            `${PICKING_LIST_SELECT}&no_sj=ilike.${encodeURIComponent(tailSj)}&limit=1000`
          );
          if (Array.isArray(tailRows) && tailRows.length > 0) {
            combinedRows.push(...tailRows);
          }
        } catch {}
      }
    }

    pickingListHistoryMeta = {
      totalRows,
      loadedOffset: recentRows.length,
      hasMore:
        totalRows !== null
          ? recentRows.length < totalRows
          : recentRows.length >= INITIAL_PAGE_LIMIT,
    };

    // Prune remotely reopened SJs from local completed set so continuation picking stays active across devices
    const reopenedRemoteSJs = new Set<string>();
    for (const r of combinedRows) {
      const sjKey = String(r?.no_sj || '').toUpperCase().trim();
      const st = String(r?.status || '').toUpperCase().trim();
      if (sjKey && st && st !== 'SELESAI' && storedCompletedSJs.has(sjKey) && !pendingOutboxSJs.has(sjKey)) {
        reopenedRemoteSJs.add(sjKey);
      }
    }
    if (reopenedRemoteSJs.size > 0) {
      reopenedRemoteSJs.forEach((sjKey) => storedCompletedSJs.delete(sjKey));
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.setItem('wms_completed_sjs_set', JSON.stringify(Array.from(storedCompletedSJs)));
        }
      } catch {}
    }

    const result = deduplicateAndParsePickingRows(combinedRows, pendingOutboxSJs);
    memoryPickingListCache = result;
    memoryPickingListLastFetch = Date.now();
    try {
      localStorage.setItem('wms_picking_cache', JSON.stringify(result));
    } catch {}
    return result;
  };

  inflightPickingListPromise = runFetch().finally(() => {
    inflightPickingListPromise = null;
  });
  return inflightPickingListPromise;
}

/**
 * Paginated on-demand history loader for `picking_list` (minimal egress: loads older rows only when requested).
 * Automatically completes any SJ sliced at the page boundary.
 */
export async function fetchPickingListHistoryPageSupabase(
  offset: number,
  limit: number = 1000
): Promise<{
  items: PickingListItem[];
  nextOffset: number;
  hasMore: boolean;
  totalRows: number | null;
}> {
  const safeOffset = Math.max(0, Math.floor(offset));
  const safeLimit = Math.max(100, Math.min(1500, Math.floor(limit)));
  const { rows, totalRows } = await fetchPickingListPageWithExactCount(
    `${PICKING_LIST_SELECT}&order=created_at.desc&limit=${safeLimit}&offset=${safeOffset}`
  );

  const combined = [...rows];
  if (rows.length >= safeLimit) {
    const tailSj = String(rows[rows.length - 1]?.no_sj || '').trim().toUpperCase();
    if (tailSj) {
      try {
        const tailRows = await supabaseFetch<any[]>(
          'picking_list',
          'GET',
          null,
          `${PICKING_LIST_SELECT}&no_sj=ilike.${encodeURIComponent(tailSj)}&limit=1000`
        );
        if (Array.isArray(tailRows) && tailRows.length > 0) {
          combined.push(...tailRows);
        }
      } catch {}
    }
  }

  const nextOffset = safeOffset + rows.length;
  const hasMore =
    totalRows !== null ? nextOffset < totalRows : rows.length >= safeLimit;

  pickingListHistoryMeta = {
    totalRows: totalRows ?? pickingListHistoryMeta.totalRows,
    loadedOffset: Math.max(pickingListHistoryMeta.loadedOffset, nextOffset),
    hasMore,
  };

  return {
    items: deduplicateAndParsePickingRows(combined, new Set()),
    nextOffset,
    hasMore,
    totalRows,
  };
}

/**
 * Lightweight cloud archive search across ALL historical `picking_list` rows without downloading the full table.
 * Step 1: Tiny `select=no_sj` probe finds matching SJ numbers (~2-5 KB).
 * Step 2: Hydrates full rows ONLY for the matched SJs (max 25 SJs per search).
 */
export async function searchPickingListHistorySupabase(query: string): Promise<PickingListItem[]> {
  const cleanQ = String(query || '').trim().replace(/[,()*]/g, '');
  if (cleanQ.length < 2) return [];
  const pattern = `*${cleanQ}*`;
  const orFilter = `or=(no_sj.ilike.${encodeURIComponent(pattern)},tujuan.ilike.${encodeURIComponent(pattern)},sku.ilike.${encodeURIComponent(pattern)},nama_produk.ilike.${encodeURIComponent(pattern)},picker_name.ilike.${encodeURIComponent(pattern)})`;

  const probeRows = await supabaseFetch<Array<{ no_sj?: string }>>(
    'picking_list',
    'GET',
    null,
    `select=no_sj&${orFilter}&order=created_at.desc&limit=250`
  );
  if (!Array.isArray(probeRows) || probeRows.length === 0) return [];

  const matchedSjs: string[] = [];
  for (const r of probeRows) {
    const sj = String(r?.no_sj || '').trim();
    if (sj && !matchedSjs.some((ex) => ex.toUpperCase() === sj.toUpperCase())) {
      matchedSjs.push(sj);
      if (matchedSjs.length >= 25) break;
    }
  }
  if (matchedSjs.length === 0) return [];

  const inExpr = matchedSjs.map((s) => `"${s.replace(/"/g, '')}"`).join(',');
  const fullRows = await supabaseFetch<any[]>(
    'picking_list',
    'GET',
    null,
    `${PICKING_LIST_SELECT}&no_sj=in.(${encodeURIComponent(inExpr)})&order=created_at.desc&limit=2000`
  );
  if (!Array.isArray(fullRows)) return [];
  return deduplicateAndParsePickingRows(fullRows, new Set());
}

export async function savePickingItemToSupabase(item: PickingListItem): Promise<boolean> {
  // 1. Update local and memory cache immediately
  try {
    const cached: PickingListItem[] = JSON.parse(localStorage.getItem('wms_picking_cache') || '[]');
    const idx = cached.findIndex((c) => (item.id && c.id === item.id) || (c.no_sj === item.no_sj && c.sku === item.sku));
    if (idx >= 0) {
      cached[idx] = { ...cached[idx], ...item };
    } else {
      cached.unshift(item);
    }
    localStorage.setItem('wms_picking_cache', JSON.stringify(cached));
    memoryPickingListCache = cached;
  } catch {}

  // 2. Sync to Supabase
  try {
    const isUuid = item.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(item.id));
    if (isUuid) {
      await supabaseFetch('picking_list', 'PATCH', item, `id=eq.${item.id}`);
    } else {
      await supabaseFetch('picking_list', 'POST', [item]);
    }
    return true;
  } catch (err) {
    console.warn('Error saving picking item to Supabase (saved in local cache):', err);
    return true;
  }
}

export async function savePickingBatchToSupabase(items: PickingListItem[]): Promise<boolean> {
  if (!items.length) return true;
  // 1. Update local cache
  try {
    const cached: PickingListItem[] = JSON.parse(localStorage.getItem('wms_picking_cache') || '[]');
    items.forEach((item) => {
      const idx = cached.findIndex((c) => (item.id && c.id === item.id) || (c.no_sj === item.no_sj && c.sku === item.sku));
      if (idx >= 0) {
        cached[idx] = { ...cached[idx], ...item };
      } else {
        cached.unshift(item);
      }
    });
    localStorage.setItem('wms_picking_cache', JSON.stringify(cached));
  } catch {}

  // 2. Sync to Supabase
  try {
    for (const it of items) {
      const isUuid = it.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(it.id));
      if (isUuid) {
        await supabaseFetch('picking_list', 'PATCH', it, `id=eq.${it.id}`);
      } else {
        await supabaseFetch('picking_list', 'POST', [it]);
      }
    }
    return true;
  } catch (err) {
    console.warn('Error batch saving picking items to Supabase (saved locally):', err);
    return true;
  }
}

export async function completePickingSuratJalanSupabase(
  no_sj: string,
  items: PickingListItem[],
  unexpectedItems: PickingListItem[],
  pickerName: string,
  catatan: string,
  syncOutToLog: boolean
): Promise<boolean> {
  const nowIso = new Date().toISOString();
  const cleanNoSj = (no_sj || '').trim().toUpperCase();

  // Combine all participating pickers from items + pick_splits + current submitter
  const combinedPickersSet = new Set<string>();
  items.forEach((it) => {
    getPickSplitsDistinctPickers(it.pick_splits).forEach((p) => combinedPickersSet.add(p));
    parsePickerNamesList(it.picker_name).forEach((p) => combinedPickersSet.add(p));
  });
  parsePickerNamesList(pickerName).forEach((p) => combinedPickersSet.add(p));
  const finalPickerName = Array.from(combinedPickersSet).join(', ') || pickerName || 'Operator';

  // 1. ALWAYS update local cache first so work is never lost (preserving per-item picker & multi-location summary!)
  try {
    const cached: PickingListItem[] = JSON.parse(localStorage.getItem('wms_picking_cache') || '[]');
    
    // Update existing items in cache
    const updatedCache = cached.map((c) => {
      if (c.no_sj && c.no_sj.trim().toUpperCase() === cleanNoSj) {
        const matchingItem = items.find((it) => (it.id && it.id === c.id) || it.sku.toUpperCase() === c.sku.toUpperCase());
        if (matchingItem) {
          const splitSummary = summarizePickSplitsLocations(matchingItem.pick_splits);
          const itemPicker = resolvePickingItemActualPicker(matchingItem, finalPickerName);
          return {
            ...c,
            qty_picked: matchingItem.qty_picked,
            lokasi: splitSummary || matchingItem.lokasi_picked || c.lokasi,
            lokasi_picked: matchingItem.lokasi_picked,
            pick_splits: matchingItem.pick_splits,
            status: 'SELESAI' as const,
            picker_name: itemPicker,
            catatan: catatan || matchingItem.catatan || c.catatan || '',
          };
        }
      }
      return c;
    });

    // Add unexpected items to cache
    for (const unexp of unexpectedItems) {
      const exists = updatedCache.some((c) => c.no_sj?.trim().toUpperCase() === cleanNoSj && c.sku.toUpperCase() === unexp.sku.toUpperCase());
      if (!exists) {
        const unexpPicker = resolvePickingItemActualPicker(unexp, finalPickerName);
        updatedCache.unshift({
          id: `unexp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          no_sj: cleanNoSj,
          tanggal: nowIso.slice(0, 10),
          tujuan: items[0]?.tujuan || 'Marketplace',
          sku: unexp.sku,
          nama_produk: unexp.nama_produk || unexp.sku,
          size: unexp.size || '-',
          qty_req: 0,
          qty_picked: unexp.qty_picked,
          lokasi: summarizePickSplitsLocations(unexp.pick_splits) || unexp.lokasi_picked || unexp.lokasi || '-',
          pick_splits: unexp.pick_splits,
          status: 'SELESAI',
          picker_name: unexpPicker,
          catatan: `[SALAH AMBIL / TAMBAHAN] ${catatan || ''}`.trim(),
          created_at: nowIso,
        });
      }
    }

    localStorage.setItem('wms_picking_cache', JSON.stringify(updatedCache));
  } catch (cacheErr) {
    console.warn('Failed saving picking completion to local cache:', cacheErr);
  }

  // Always record in persistent completed set & local cache first so UI stays consistent offline
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const compStr = localStorage.getItem('wms_completed_sjs_set');
      const compSet = new Set<string>(compStr ? JSON.parse(compStr) : []);
      compSet.add(cleanNoSj);
      localStorage.setItem('wms_completed_sjs_set', JSON.stringify(Array.from(compSet)));
    }
  } catch {}

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }

  let hasRemoteFailure = false;

  // Check if another co-picker already marked this SJ as SELESAI in Supabase to prevent duplicate #OUT logs
  let alreadyCompletedRemotely = false;
  try {
    const remoteRows = await fetchActiveSjRealtimeRowsSupabase(cleanNoSj);
    if (remoteRows.length > 0 && remoteRows.every((r) => r.status === 'SELESAI')) {
      alreadyCompletedRemotely = true;
    }
  } catch {}

  // 2. Sync to log_produk (OUT) automatically using SKU-level delta check against existing OUT logs AND prior shortage/continuation baselines
  //    Supports multi-location splits, per-item / per-split operator attribution, and Pengecekan SJ pre-filled qty protection!
  let priorBaselineBySku: Record<string, number> = {};
  try {
    priorBaselineBySku = await getPickingPriorBaselinesForSj(cleanNoSj, true);
  } catch {
    priorBaselineBySku = getCachedPickingPriorBaselinesForSj(cleanNoSj);
  }

  if (syncOutToLog && !alreadyCompletedRemotely) {
    try {
      const existingOutBySku = await fetchLoggedOutQtyBySkuForSj(cleanNoSj);
      const logsOut: LogProdukItem[] = [];
      const allPicked = [...items, ...unexpectedItems].filter((x) => (Number(x.qty_picked) || 0) > 0);
      for (const it of allPicked) {
        const skuKey = String(it.sku || '').trim().toUpperCase();
        const pickedQty = Math.max(0, Number(it.qty_picked) || 0);
        if (!skuKey || pickedQty <= 0) continue;

        const alreadyOut = existingOutBySku.get(skuKey) || 0;
        const itemPrevBaseline = Math.max(0, Number(it.prev_qty_picked) || 0);
        const persistedBaseline = Math.max(0, Number(priorBaselineBySku[skuKey]) || 0);
        const alreadyProcessed = Math.max(alreadyOut, itemPrevBaseline, persistedBaseline);
        const deltaQty = Math.max(0, pickedQty - alreadyProcessed);
        existingOutBySku.set(skuKey, Math.max(0, alreadyOut - pickedQty));
        if (deltaQty <= 0) continue;

        const itemLogs = buildOutLogEntriesForPickingItem({
          cleanNoSj,
          item: it,
          deltaQty,
          alreadyOut: alreadyProcessed,
          fallbackPicker: finalPickerName,
          catatan,
          createdAtIso: nowIso,
        });
        logsOut.push(...itemLogs);
      }
      if (logsOut.length > 0) {
        await insertLogProduk(logsOut);
        try {
          const { triggerAutoStagingInForPicking } = await import('./stockReservationService');
          await triggerAutoStagingInForPicking({
            noSj: cleanNoSj,
            invoicePicking: items.find((x) => x.invoice_picking)?.invoice_picking || cleanNoSj,
            tujuan: items[0]?.tujuan,
            operator: finalPickerName,
            items: logsOut.map((l) => ({
              sku: l.sku,
              nama_produk: l.nama_produk,
              size: l.size,
              qty: l.qty,
              sourceLokasi: l.lokasi,
            })),
          });
        } catch (stageErr) {
          console.warn('[AutoStaging] Gagal memindahkan stok picking ke Staging (non-blocking):', stageErr);
        }
      }
    } catch (logErr) {
      console.warn('Error creating OUT log for picking:', logErr);
      hasRemoteFailure = true;
    }
  }

  // 3. Update Supabase picking_list table (bounded parallel chunks + retry + SJ-wide orphan sweep)
  //    Preserves PER-SKU picker_name & multi-location rack breakdown on every row!
  try {
    const patchSingleItemToSelesai = async (item: PickingListItem): Promise<boolean> => {
      const condition =
        item.id && (typeof item.id === 'number' || (typeof item.id === 'string' && !item.id.startsWith('pick_')))
          ? `id=eq.${item.id}`
          : `no_sj=eq.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(item.sku)}`;

      const itemPicker = resolvePickingItemActualPicker(item, finalPickerName);
      const splitLocSummary = summarizePickSplitsLocations(item.pick_splits);
      const pickedLocToSave =
        (Number(item.qty_picked) || 0) > 0
          ? splitLocSummary || resolvePrimarySingleLocation(item.lokasi_picked || '') || ''
          : '';

      const attemptPatch = async (): Promise<boolean> => {
        try {
          const payload: Record<string, any> = {
            qty_picked: item.qty_picked,
            status: 'SELESAI',
            picker_name: itemPicker,
          };
          if (pickedLocToSave) {
            payload.lokasi = pickedLocToSave;
          }
          if (catatan) {
            payload.catatan = catatan;
          }
          await supabaseFetch('picking_list', 'PATCH', payload, condition);
          return true;
        } catch (patchErr: any) {
          const errMsg = String(patchErr?.message || patchErr || '').toLowerCase();
          if (errMsg.includes('column') || errMsg.includes('catatan') || errMsg.includes('400')) {
            try {
              const minimalPayload: Record<string, any> = {
                qty_picked: item.qty_picked,
                status: 'SELESAI',
                picker_name: itemPicker,
              };
              if (pickedLocToSave) {
                minimalPayload.lokasi = pickedLocToSave;
              }
              await supabaseFetch('picking_list', 'PATCH', minimalPayload, condition);
              return true;
            } catch (innerErr) {
              console.warn(`Supabase patch failed for item ${item.sku}:`, innerErr);
              return false;
            }
          }
          console.warn(`Supabase patch failed for item ${item.sku}:`, patchErr);
          return false;
        }
      };

      const okFirst = await attemptPatch();
      if (okFirst) return true;
      return attemptPatch();
    };

    const PATCH_CONCURRENCY = 8;
    for (let i = 0; i < items.length; i += PATCH_CONCURRENCY) {
      const chunk = items.slice(i, i + PATCH_CONCURRENCY);
      const results = await Promise.all(chunk.map((item) => patchSingleItemToSelesai(item)));
      if (results.some((ok) => !ok)) {
        hasRemoteFailure = true;
      }
    }

    // Mandatory SJ-wide safety sweep: prevents straggler/deduplicated rows (e.g. last item on 66-item SJ)
    // from getting left behind in PENDING / SEDANG PICKING when all per-item patches succeeded.
    if (!hasRemoteFailure) {
      const sweepCond = `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&status=neq.SELESAI`;
      try {
        await supabaseFetch(
          'picking_list',
          'PATCH',
          {
            status: 'SELESAI',
            picker_name: finalPickerName,
          },
          sweepCond
        );
      } catch (sweepErr: any) {
        try {
          await supabaseFetch('picking_list', 'PATCH', { status: 'SELESAI' }, sweepCond);
        } catch (fallbackSweepErr) {
          console.warn(`SJ-wide SELESAI sweep warning for ${cleanNoSj}:`, fallbackSweepErr || sweepErr);
          hasRemoteFailure = true;
        }
      }
    }

    // 4. Insert unexpected/wrong items scanned to Supabase
    if (unexpectedItems.length > 0 && !alreadyCompletedRemotely) {
      const unexpPayloads = unexpectedItems.map((unexp) => ({
        no_sj: cleanNoSj,
        tanggal: nowIso.slice(0, 10),
        tujuan: items[0]?.tujuan || 'Marketplace',
        sku: unexp.sku,
        nama_produk: unexp.nama_produk || unexp.sku,
        qty_req: 0,
        qty_picked: unexp.qty_picked,
        lokasi: resolvePrimarySingleLocation(unexp.lokasi_picked || unexp.lokasi || '') || '-',
        status: 'SELESAI',
        picker_name: finalPickerName,
        created_at: nowIso,
      }));
      const okUnexp = await insertPickingListRowsToSupabase(unexpPayloads).catch((unexpErr) => {
        console.warn(`Failed inserting unexpected items to Supabase:`, unexpErr);
        return false;
      });
      if (!okUnexp) hasRemoteFailure = true;
    }

    // 5. Also sync to peminjaman (if SPS/PJM)
    if (cleanNoSj.startsWith('SPS') || cleanNoSj.startsWith('PJM')) {
      await supabaseFetch('peminjaman', 'PATCH', { 
        status: 'SELESAI'
      }, `no_peminjaman=ilike.${encodeURIComponent(cleanNoSj)}`).catch(() => {});
    }

    // 5.5. Update persisted prior baseline if this SJ used shortage/continuation tracking
    //      so any future `Lanjutkan Sisa` never re-deducts newly completed session qty!
    const hadPriorBaseline =
      Object.keys(priorBaselineBySku).length > 0 ||
      items.some((it) => (Number(it.prev_qty_picked) || 0) > 0);
    if (hadPriorBaseline) {
      const updatedBaselineMap: Record<string, number> = { ...priorBaselineBySku };
      items.forEach((it) => {
        const skuKey = String(it.sku || '').trim().toUpperCase();
        const pickedQty = Math.max(0, Number(it.qty_picked) || 0);
        if (skuKey && pickedQty > 0) {
          updatedBaselineMap[skuKey] = Math.max(updatedBaselineMap[skuKey] || 0, pickedQty);
        }
      });
      await savePickingPriorBaselineForSj(cleanNoSj, updatedBaselineMap, {
        updatedBy: finalPickerName,
      }).catch(() => {});
    }

    invalidatePickingListCache();
    return !hasRemoteFailure;
  } catch (err) {
    console.warn('Supabase remote sync failed, queued for offline sync:', err);
    return false;
  }
}

/**
 * Robustly inserts rows into the Supabase 'picking_list' table.
 * Handles schema variations and assigns collision-free safe BIGINT IDs
 * to completely eliminate sequence desync duplicate key errors (code 23505).
 */
export async function insertPickingListRowsToSupabase(
  newItems: Array<{
    id?: number | string;
    invoice_picking?: string;
    no_sj: string;
    tanggal?: string;
    tujuan?: string;
    sku: string;
    nama_produk: string;
    size?: string;
    qty_req: number;
    qty_picked?: number;
    lokasi?: string;
    status?: string;
    picker_name?: string;
    created_at?: string;
  }>
): Promise<boolean> {
  if (!newItems || newItems.length === 0) return true;

  const nowIso = new Date().toISOString();
  const baseTime = Date.now();

  const getSafeId = (item: any, idx: number, offset = 0) => {
    if (typeof item.id === 'number' && item.id > 0) return item.id;
    if (typeof item.id === 'string' && /^\d+$/.test(item.id) && Number(item.id) > 0) return Number(item.id);
    return (baseTime + offset) * 1000 + (idx % 1000);
  };

  // 1. Schema-compliant rows matching official Supabase picking_list table with guaranteed safe BIGINT ID
  const schemaCompliantRows = newItems.map((it, idx) => {
    const rawDate = String(it.tanggal || nowIso.slice(0, 10)).trim();
    let cleanDate = nowIso.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      cleanDate = rawDate;
    } else {
      const dmy = rawDate.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
      if (dmy) cleanDate = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }

    return {
      id: getSafeId(it, idx),
      invoice_picking: it.invoice_picking || '',
      no_sj: String(it.no_sj || '').trim().toUpperCase(),
      tanggal: cleanDate,
      tujuan: String(it.tujuan || 'Marketplace').trim(),
      sku: String(it.sku || '').trim().toUpperCase(),
      nama_produk: it.nama_produk || it.sku,
      qty_req: Number(it.qty_req) || 1,
      qty_picked: Number(it.qty_picked) || 0,
      lokasi: String(it.lokasi || '-').trim(),
      status: String(it.status || 'PENDING').trim().toUpperCase(),
      created_at: it.created_at || nowIso,
    };
  });

  // Attempt 1: Schema-compliant payload with explicit safe BIGINT IDs (Avoids sequence desync 23505)
  try {
    await supabaseFetch('picking_list', 'POST', schemaCompliantRows);
    globalRealtimeStore.broadcastEvent('new_picking_task', { rows: schemaCompliantRows }).catch(() => {});
    return true;
  } catch (err: any) {
    console.warn('insertPickingListRowsToSupabase: Attempt 1 failed, trying fallback with fresh unique IDs:', err?.message);

    // Attempt 2: Regenerate fresh unique timestamp IDs with offset while preserving invoice_picking & created_at
    const minimalRows = schemaCompliantRows.map((r, idx) => ({
      id: (Date.now() + 2000) * 1000 + (idx % 1000) + Math.floor(Math.random() * 500 + 100),
      invoice_picking: r.invoice_picking || '',
      no_sj: r.no_sj,
      tanggal: r.tanggal,
      tujuan: r.tujuan,
      sku: r.sku,
      nama_produk: r.nama_produk,
      qty_req: r.qty_req,
      qty_picked: r.qty_picked || 0,
      lokasi: r.lokasi,
      status: r.status || 'PENDING',
      created_at: r.created_at || nowIso,
    }));

    try {
      await supabaseFetch('picking_list', 'POST', minimalRows);
      globalRealtimeStore.broadcastEvent('new_picking_task', { rows: minimalRows }).catch(() => {});
      return true;
    } catch (err2: any) {
      console.warn('insertPickingListRowsToSupabase: Attempt 2 failed, trying row-by-row fallback:', err2?.message);
      
      // Attempt 3: Row-by-row fallback with dynamic unique ID
      let successCount = 0;
      let lastError: any = err2;
      for (let i = 0; i < minimalRows.length; i++) {
        const row = {
          ...minimalRows[i],
          id: Date.now() * 1000 + (i % 1000) + Math.floor(Math.random() * 800 + 100),
        };
        try {
          await supabaseFetch('picking_list', 'POST', [row]);
          successCount++;
        } catch (rErr: any) {
          // If still fails with unique constraint, try one more time without ID
          try {
            const { id, ...noIdRow } = row;
            await supabaseFetch('picking_list', 'POST', [noIdRow]);
            successCount++;
          } catch (rErr2) {
            lastError = rErr2 || rErr;
          }
        }
      }
      if (successCount === 0) {
        throw new Error(`Gagal menyimpan ke tabel picking_list Supabase: ${lastError?.message || 'Error tidak diketahui'}`);
      }
      return true;
    }
  }
}

let lastPickingBatchBaseTime = 0;

export async function createPickingSuratJalanSupabase(
  no_sj: string,
  tujuan: string,
  items: Array<{ sku: string; nama_produk: string; size?: string; lokasi?: string; qty_req: number }>,
  options?: { sourceArea?: string; warehousePriority?: WarehousePickingPriorityMode }
): Promise<{ success: boolean; createdItems: PickingListItem[]; invoice_picking?: string }> {
  const nowIso = new Date().toISOString();
  const baseTime = Math.max(Date.now(), lastPickingBatchBaseTime + 1);
  lastPickingBatchBaseTime = baseTime;
  const cleanNoSj = no_sj.trim().toUpperCase();
  const cleanTujuan = tujuan.trim() || 'Marketplace';

  // 1. Generate Invoice Picking ID
  const dateStr = nowIso.slice(2, 10).replace(/-/g, ''); // YYMMDD
  let tipeCode = 'SJL';
  if (cleanNoSj.startsWith('RPL-')) tipeCode = 'RPL';
  else if (cleanNoSj.startsWith('RP2-')) tipeCode = 'RP2';
  else if (cleanNoSj.startsWith('TRK-')) tipeCode = 'TRK';
  else if (cleanNoSj.startsWith('TK2-')) tipeCode = 'TK2';
  else if (cleanNoSj.startsWith('RLK-')) tipeCode = 'RLK';
  else if (cleanNoSj.includes('SPS')) tipeCode = 'SPS';
  else if (cleanNoSj.startsWith('RTR')) tipeCode = 'RTR';
  else if (cleanNoSj.startsWith('IGL')) tipeCode = 'IGL';
  else if (cleanNoSj.startsWith('MS-') || cleanNoSj.startsWith('MSL') || cleanNoSj.startsWith('MSW')) tipeCode = 'MNS';
  else if (
    cleanTujuan.toLowerCase().includes('marketplace') ||
    cleanNoSj.includes('SHP') ||
    cleanNoSj.includes('TKTK') ||
    cleanNoSj.includes('WEB') ||
    cleanNoSj.includes('WOO')
  ) {
    tipeCode = 'MRK';
  }
  const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
  const generatedInvoice = `WA${dateStr}${tipeCode}${randomStr}`;

  // 0. Guardrail Wajib: Periksa apakah no_sj sudah ada di picking_list!
  //    - Jika sudah punya progres picking (qty_picked > 0 / SEDANG PICKING / SELESAI), DILARANG menimpa/menghapusnya!
  //    - Jika masih PENDING (0 picked) dan sudah punya invoice_picking (misal sudah cetak QR #OUT lebih dulu),
  //      WAJIB pertahankan invoice_picking yang sama agar QR kertas yang sudah dicetak tetap terhubung dengan Tugas Picking!
  let existingValidInvoice: string | undefined;
  try {
    const existingRows = await supabaseFetch<any[]>(
      'picking_list',
      'GET',
      null,
      `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&select=id,invoice_picking,no_sj,sku,nama_produk,qty_req,qty_picked,lokasi,status,picker_name,created_at,tujuan,tanggal&limit=500`
    );
    if (Array.isArray(existingRows) && existingRows.length > 0) {
      existingValidInvoice = existingRows
        .map((r) => String(r.invoice_picking || '').trim().toUpperCase())
        .find((inv) => /^WA[A-Z0-9]{8,22}$/i.test(inv));

      const hasExistingProgress = existingRows.some(
        (r) =>
          Number(r.qty_picked || 0) > 0 ||
          String(r.status || '').toUpperCase() === 'SEDANG PICKING' ||
          String(r.status || '').toUpperCase() === 'SELESAI'
      );

      if (hasExistingProgress) {
        const preservedItems = existingRows.map((r) => extractPickingItemFromRow(r));
        console.info(
          `[Picking] Preserved active/completed picking task for ${cleanNoSj} (invoice=${existingValidInvoice || '-'}) — skipped destructive re-send.`
        );
        return {
          success: true,
          createdItems: preservedItems,
          invoice_picking: existingValidInvoice || generatedInvoice,
        };
      }
    }
  } catch (checkErr) {
    console.warn('[Picking] Pre-check existing SJ warning:', checkErr);
  }

  const finalInvoice = existingValidInvoice || generatedInvoice;

  const newItems: PickingListItem[] = items.map((it, idx) => {
    const cleanSku = it.sku.trim().toUpperCase();
    const cachedCat = memoryProductCache?.find(p => (p.k && p.k.trim().toUpperCase() === cleanSku) || ((p as any).sku && String((p as any).sku).trim().toUpperCase() === cleanSku));
    let rawSize = (it.size || '').trim();
    if (cachedCat) rawSize = String(cachedCat.s || (cachedCat as any).size || (cachedCat as any).variant || '').trim();
    const cleanSize = rawSize || '-';

    let rawNama = (it.nama_produk || '').trim();
    const isNameSku = !rawNama || rawNama.toUpperCase() === cleanSku || rawNama.toUpperCase().replace(/\s+/g, '') === cleanSku.replace(/\s+/g, '');
    if (isNameSku && cachedCat) {
      const catName = cachedCat.p || (cachedCat as any).nama_produk || cachedCat.n;
      if (catName) rawNama = String(catName).trim();
    }
    const formattedNama = rawNama || cleanSku;
    const safeNumericId = baseTime * 1000 + (idx % 1000);

    const isWarehousePickingTujuan = /manual\s*shipment|alter|marketplace|gudang|warehouse|retur/i.test(cleanTujuan);
    const isStoreTujuan = !isWarehousePickingTujuan && /store|toko|outlet/i.test(cleanTujuan);
    let itemLokasi = (it.lokasi || '').trim();
    if (!itemLokasi || itemLokasi === '-' || itemLokasi === '--' || itemLokasi === 'KOSONG' || itemLokasi === 'A-01') {
      itemLokasi = isStoreTujuan ? (cleanTujuan || 'STORE') : '-';
    } else if (!/[,/;\n|]/.test(itemLokasi)) {
      itemLokasi = normalizeLokasi(itemLokasi) || itemLokasi.toUpperCase();
    }

    return {
      id: safeNumericId,
      invoice_picking: finalInvoice,
      no_sj: cleanNoSj,
      tanggal: nowIso.slice(0, 10),
      tujuan: cleanTujuan,
      sku: cleanSku,
      nama_produk: formattedNama,
      size: cleanSize || '-',
      qty_req: Number(it.qty_req) || 1,
      qty_picked: 0,
      lokasi: itemLokasi,
      status: 'PENDING' as const,
      created_at: nowIso,
    };
  });

  // 0B. Level 2 Atomic Hard-Lock RPC (PostgreSQL pg_advisory_xact_lock) across all 4 channels
  //     Falls back transparently to Level 1 live reservation check when SQL RPC is not yet installed.
  //     Inter-warehouse replenish/pull/relocation tasks (RPL-/TRK-/RLK-) preserve their explicit source rack.
  const isExplicitRackTransferSj = /^(RPL|RP2|TRK|TK2|RLK)-/.test(cleanNoSj);
  let finalItemsToPersist: PickingListItem[] = newItems;
  let resolvedFinalInvoice = finalInvoice;
  let persistedViaAtomicRpc = false;

  if (isExplicitRackTransferSj) {
    try {
      const { invalidateBinReservationsCache } = await import('./stockReservationService');
      invalidateBinReservationsCache();
    } catch {}
  } else try {
    const {
      buildCandidateLocationsForPickingItems,
      invalidateBinReservationsCache,
      isSpecificPickingSourceArea,
      matchesPickingSourceArea,
      resolveLocationsWithLevel1ReservationFallback,
      tryAtomicPickingBatchRpc,
    } = await import('./stockReservationService');
    const { inferPickingChannelFromCode, sortLocationsByChannelStrategy } = await import(
      '../utils/pickingAllocationEngine'
    );

    const sourceArea = options?.sourceArea;
    const warehousePriority = options?.warehousePriority;
    const hasSpecificSource = isSpecificPickingSourceArea(sourceArea);
    const candidateMap = buildCandidateLocationsForPickingItems(
      newItems,
      cleanNoSj,
      cleanTujuan,
      sourceArea,
      warehousePriority
    );
    const channelIdForFallback = inferPickingChannelFromCode(cleanNoSj, cleanTujuan);
    const rackCfgForSource = hasSpecificSource
      ? (await import('./rackCapacityService')).loadLocalRackCapacityConfig()
      : undefined;

    // Isi lokasi kosong ('-') secara deterministik mengikuti sourceArea eksplisit (mis. WH_2)
    // atau Strategi Multi-Gedung channel agar tidak membocorkan rak dari gedung lain.
    for (const item of newItems) {
      if (item.lokasi && item.lokasi !== '-' && item.lokasi !== 'KOSONG') continue;
      const strategyCandidates = candidateMap.get(item.sku) || [];
      if (strategyCandidates.length > 0) {
        item.lokasi = strategyCandidates[0];
        continue;
      }
      const cachedCat = memoryProductCache?.find(
        (p) =>
          (p.k && p.k.trim().toUpperCase() === item.sku) ||
          ((p as any).sku && String((p as any).sku).trim().toUpperCase() === item.sku)
      );
      if (cachedCat) {
        const catLocs: Array<{ lokasi: string; qty: number }> = [];
        if (Array.isArray(cachedCat.locList)) {
          for (const entry of cachedCat.locList) {
            const rawStr = typeof entry === 'string' ? entry : entry?.lokasi || '';
            const qty = typeof entry === 'object' && entry ? Math.max(1, Number(entry.qty) || 1) : 1;
            for (const part of String(rawStr).split(/[,/;\n|]+/)) {
              const cleanPart = normalizeLokasi(part.trim().toUpperCase()) || part.trim().toUpperCase();
              if (cleanPart && cleanPart !== '-' && cleanPart !== 'KOSONG') {
                catLocs.push({ lokasi: cleanPart, qty });
              }
            }
          }
        }
        if (catLocs.length === 0 && cachedCat.lokasi) {
          for (const part of String(cachedCat.lokasi).split(/[,/;\n|]+/)) {
            const cleanPart = normalizeLokasi(part.trim().toUpperCase()) || part.trim().toUpperCase();
            if (cleanPart && cleanPart !== '-' && cleanPart !== 'KOSONG') {
              catLocs.push({ lokasi: cleanPart, qty: 1 });
            }
          }
        }
        if (catLocs.length > 0) {
          if (hasSpecificSource) {
            const filteredCat = catLocs
              .filter((c) => matchesPickingSourceArea(c.lokasi, undefined, sourceArea, rackCfgForSource))
              .sort((a, b) => {
                const pA = getPickingPriority(a.lokasi);
                const pB = getPickingPriority(b.lokasi);
                if (pA !== pB) return pA - pB;
                const qtyDiff = (b.qty || 0) - (a.qty || 0);
                if (qtyDiff !== 0) return qtyDiff;
                return a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true, sensitivity: 'base' });
              });
            if (filteredCat.length > 0) {
              item.lokasi = filteredCat[0].lokasi;
            }
          } else {
            const sortedCat = sortLocationsByChannelStrategy(
              catLocs,
              channelIdForFallback,
              undefined,
              warehousePriority
            );
            if (sortedCat.primaryLocs.length > 0) {
              item.lokasi = sortedCat.primaryLocs[0].lokasi;
            }
          }
        }
      }
    }

    const rpcRes = await tryAtomicPickingBatchRpc({
      no_sj: cleanNoSj,
      tujuan: cleanTujuan,
      tanggal: nowIso.slice(0, 10),
      invoice_picking: finalInvoice,
      items: newItems.map((it) => ({
        sku: it.sku,
        nama_produk: it.nama_produk,
        lokasi: it.lokasi || '-',
        qty_req: it.qty_req,
        candidate_locations: candidateMap.get(it.sku) || [],
      })),
    });

    if (rpcRes.usedRpc && rpcRes.items && rpcRes.items.length > 0) {
      resolvedFinalInvoice = rpcRes.invoice_picking || finalInvoice;
      const inputBySku = new Map(newItems.map((n) => [n.sku, n]));
      finalItemsToPersist = rpcRes.items.map((r) => {
        const orig = inputBySku.get(String(r.sku || '').trim().toUpperCase());
        return {
          id: r.id,
          invoice_picking: r.invoice_picking || resolvedFinalInvoice,
          no_sj: r.no_sj || cleanNoSj,
          tanggal: r.tanggal || nowIso.slice(0, 10),
          tujuan: r.tujuan || cleanTujuan,
          sku: String(r.sku || '').trim().toUpperCase(),
          nama_produk: r.nama_produk || orig?.nama_produk || r.sku,
          size: orig?.size || '-',
          qty_req: Number(r.qty_req) || 1,
          qty_picked: Number(r.qty_picked) || 0,
          lokasi: r.lokasi || '-',
          status: (String(r.status || 'PENDING').toUpperCase() as PickingListItem['status']) || 'PENDING',
          picker_name: r.picker_name,
          created_at: r.created_at || nowIso,
        };
      });
      persistedViaAtomicRpc = true;
    } else {
      finalItemsToPersist = await resolveLocationsWithLevel1ReservationFallback(
        newItems,
        cleanNoSj,
        cleanTujuan,
        sourceArea,
        warehousePriority
      );
      invalidateBinReservationsCache();
    }
  } catch (atpErr) {
    console.warn('[PickingATP] Gagal evaluasi alokasi lintas jalur (lanjut mode standar):', atpErr);
  }

  // 1. Immediately store to local caches so it appears in Tugas Picking right away
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      // Update wms_picking_cache
      const cached: PickingListItem[] = JSON.parse(localStorage.getItem('wms_picking_cache') || '[]');
      const filteredCache = cached.filter(
        (c) => !(c.no_sj?.toUpperCase() === cleanNoSj)
      );
      localStorage.setItem('wms_picking_cache', JSON.stringify([...finalItemsToPersist, ...filteredCache]));

      // Update wms_raw_picking_list_cache (used by PickingTasksView)
      const rawCached: PickingListItem[] = JSON.parse(localStorage.getItem('wms_raw_picking_list_cache') || '[]');
      const filteredRaw = rawCached.filter(
        (c) => !(c.no_sj?.toUpperCase() === cleanNoSj)
      );
      localStorage.setItem('wms_raw_picking_list_cache', JSON.stringify([...finalItemsToPersist, ...filteredRaw]));
    }
  } catch (cErr) {
    console.warn('Error saving picking to local cache:', cErr);
  }

  if (!persistedViaAtomicRpc) {
    // 1.5. In Supabase, delete any existing PENDING items with the same no_sj to avoid duplicates on re-send
    //      (invoice_picking yang sudah dicetak sebelumnya tetap dipertahankan via finalInvoice!)
    try {
      await supabaseFetch(
        'picking_list',
        'DELETE',
        undefined,
        `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&status=neq.SELESAI`
      ).catch(() => {});
    } catch {}

    // 2. Persist to Supabase picking_list table with schema fallback
    try {
      await insertPickingListRowsToSupabase(finalItemsToPersist);
    } catch (err: any) {
      console.error('Error syncing picking SJ to Supabase remote:', err);
      throw err;
    }
  }

  // 3. Dispatch picking update events if in browser
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('picking_list_updated', { detail: finalItemsToPersist }));
      window.dispatchEvent(new CustomEvent('wms_picking_list_updated', { detail: finalItemsToPersist }));
    } catch {}
  }

  return { success: true, createdItems: finalItemsToPersist, invoice_picking: resolvedFinalInvoice };
}

/**
 * Standar Universal QR `#OUT [invoice_picking]` untuk Cetak SJ Picking A4:
 * - Memeriksa apakah `no_sj` sudah terdaftar di `picking_list` dan memiliki `invoice_picking` (`WA...`).
 * - Jika sudah ada: pakai `invoice_picking` yang sama TANPA menimpa atau mereset progres picking!
 * - Jika baris ada namun `invoice_picking` masih kosong: lengkapi `invoice_picking` baru via PATCH.
 * - Jika belum ada di `picking_list` (dan `items` tersedia): daftarkan ke Tugas Picking via `createPickingSuratJalanSupabase`.
 */
const inflightEnsurePickingInvoiceMap = new Map<
  string,
  Promise<{ invoice_picking: string; created: boolean; createdItems?: PickingListItem[] }>
>();

export async function ensurePickingInvoiceForSjSupabase(
  no_sj: string,
  tujuan: string,
  items?: Array<{ sku: string; nama_produk: string; size?: string; lokasi?: string; qty_req: number }>,
  options?: { sourceArea?: string; warehousePriority?: WarehousePickingPriorityMode }
): Promise<{ invoice_picking: string; created: boolean; createdItems?: PickingListItem[] }> {
  const cleanNoSj = String(no_sj || '').trim().toUpperCase();
  if (!cleanNoSj) return { invoice_picking: '', created: false };

  const existingInflight = inflightEnsurePickingInvoiceMap.get(cleanNoSj);
  if (existingInflight) {
    return existingInflight;
  }

  const runPromise = (async (): Promise<{ invoice_picking: string; created: boolean; createdItems?: PickingListItem[] }> => {
    let lookupSucceeded = false;
    try {
      const existingRows = await supabaseFetch<Array<{ id: number; invoice_picking?: string }>>(
        'picking_list',
        'GET',
        null,
        `no_sj=ilike.${encodeURIComponent(cleanNoSj)}&select=id,invoice_picking&limit=100`
      );
      lookupSucceeded = true;

      if (Array.isArray(existingRows) && existingRows.length > 0) {
        const existingInv = existingRows
          .map((r) => String(r.invoice_picking || '').trim().toUpperCase())
          .find((inv) => inv.startsWith('WA'));
        if (existingInv) {
          return { invoice_picking: existingInv, created: false };
        }

        // Baris SJ sudah ada di picking_list tetapi kolom invoice_picking masih kosong -> assign tanpa reset progres
        const dateStr = new Date().toISOString().slice(2, 10).replace(/-/g, '');
        const tipeCode = cleanNoSj.includes('SPS')
          ? 'SPS'
          : cleanNoSj.startsWith('RTR')
          ? 'RTR'
          : cleanNoSj.startsWith('MS')
          ? 'MNS'
          : 'SJL';
        const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
        const assignedInv = `WA${dateStr}${tipeCode}${randomStr}`;
        await supabaseFetch(
          'picking_list',
          'PATCH',
          { invoice_picking: assignedInv },
          `no_sj=ilike.${encodeURIComponent(cleanNoSj)}`
        ).catch(() => {});
        return { invoice_picking: assignedInv, created: false };
      }
    } catch (err) {
      console.warn('[ensurePickingInvoiceForSjSupabase] Lookup warning:', err);
    }

    if (lookupSucceeded && items && items.length > 0) {
      try {
        const res = await createPickingSuratJalanSupabase(cleanNoSj, tujuan, items, options);
        if (res.invoice_picking) {
          return { invoice_picking: res.invoice_picking, created: true, createdItems: res.createdItems };
        }
      } catch (err) {
        console.warn('[ensurePickingInvoiceForSjSupabase] Auto-create warning:', err);
      }
    }

    return { invoice_picking: cleanNoSj, created: false };
  })();

  inflightEnsurePickingInvoiceMap.set(cleanNoSj, runPromise);
  try {
    return await runPromise;
  } finally {
    inflightEnsurePickingInvoiceMap.delete(cleanNoSj);
  }
}

export async function updatePickingSuratJalanDetailsSupabase(
  no_sj: string,
  tujuan: string,
  items: PickingListItem[],
  newItems: Array<{ sku: string; nama_produk: string; size?: string; lokasi?: string; qty_req: number }>,
  deletedItems: PickingListItem[]
): Promise<boolean> {
  const cleanNoSj = no_sj.trim().toUpperCase();
  const isSpsOrPjm = cleanNoSj.startsWith('SPS') || cleanNoSj.startsWith('PJM');

  try {
    // 1. Delete removed items from picking_list and peminjaman
    if (deletedItems && deletedItems.length > 0) {
      for (const item of deletedItems) {
        if (item.id && /^\d+$/.test(String(item.id))) {
          await supabaseFetch('picking_list', 'DELETE', undefined, `id=eq.${item.id}`).catch(() => {});
        } else {
          // If it doesn't have a numeric ID (e.g. pick_ prefix), delete by sj and sku
          await supabaseFetch('picking_list', 'DELETE', undefined, `no_sj=eq.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(item.sku)}`).catch(() => {});
        }
        
        // Delete from peminjaman if needed
        if (isSpsOrPjm) {
          const encodedSj = encodeURIComponent(cleanNoSj);
          const encodedSku = encodeURIComponent(item.sku);
          await supabaseFetch('peminjaman', 'DELETE', null, `no_peminjaman=eq.${encodedSj}&sku=eq.${encodedSku}`).catch(() => {});
        }
      }
    }
    
    const nowIso = new Date().toISOString();

    // 2. Update existing items
    for (const item of items) {
      const cleanSku = (item.sku || '').trim().toUpperCase();
      const patchData: Record<string, any> = {
        tujuan: tujuan.trim(),
        qty_req: Math.max(1, Number(item.qty_req) || 1),
        lokasi: item.lokasi && item.lokasi !== 'A-01' ? item.lokasi : '-',
        nama_produk: item.nama_produk,
        size: item.size || '-',
        sku: cleanSku,
      };

      const condition = item.id && /^\d+$/.test(String(item.id))
        ? `id=eq.${item.id}`
        : `no_sj=eq.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(cleanSku)}`;

      try {
        await supabaseFetch('picking_list', 'PATCH', patchData, condition);
      } catch (patchErr) {
        // Retry without 'size' if column doesn't exist
        const { size, ...cleanPatch } = patchData;
        await supabaseFetch('picking_list', 'PATCH', cleanPatch, condition).catch(() => {});
      }

      // If SPS or PJM, also sync to peminjaman table
      if (isSpsOrPjm && cleanSku) {
        await supabaseFetch(
          'peminjaman',
          'PATCH',
          {
            nama_produk: item.nama_produk,
            size: item.size || '-',
            qty: Math.max(1, Number(item.qty_req) || 1),
            lokasi: item.lokasi || 'BLOK F',
          },
          `no_peminjaman=eq.${encodeURIComponent(cleanNoSj)}&sku=eq.${encodeURIComponent(cleanSku)}`
        ).catch(() => {});
      }
    }

    // 3. Insert newly added items
    if (newItems.length > 0) {
      const rows = newItems.map((it) => ({
        no_sj: cleanNoSj,
        tanggal: nowIso.slice(0, 10),
        tujuan: tujuan.trim(),
        sku: it.sku.trim().toUpperCase(),
        nama_produk: it.nama_produk.trim(),
        size: it.size || '-',
        qty_req: Math.max(1, Number(it.qty_req) || 1),
        qty_picked: 0,
        lokasi: it.lokasi && it.lokasi !== 'A-01' ? it.lokasi : '-',
        status: 'PENDING' as const,
        created_at: nowIso,
      }));
      await insertPickingListRowsToSupabase(rows).catch(console.warn);

      // If SPS / PJM, also add to peminjaman table
      if (isSpsOrPjm) {
        const basePickId = Math.floor(Date.now() / 1000) * 1000;
        const pjmRows = newItems.map((it, idx) => ({
          id: basePickId + 500 + idx,
          no_peminjaman: cleanNoSj,
          pic: tujuan.replace(/^SPS:\s*/i, '').split('-')[0]?.trim() || 'Operator',
          keperluan: tujuan.split('-')[1]?.trim() || 'Peminjaman',
          tanggal_pinjam: nowIso.slice(0, 10),
          sku: it.sku.trim().toUpperCase(),
          nama_produk: it.nama_produk.trim(),
          size: it.size || '-',
          qty: Math.max(1, Number(it.qty_req) || 1),
          lokasi: it.lokasi || 'BLOK F',
          status: 'Dipinjam',
          operator: 'Operator',
          keterangan: 'Added via edit SJ'
        }));
        await supabaseFetch('peminjaman', 'POST', pjmRows).catch(() => {});
      }
    }

    // 4. Immediately update local wms_picking_cache so everything stays synchronized
    try {
      const cached: PickingListItem[] = JSON.parse(localStorage.getItem('wms_picking_cache') || '[]');
      const filtered = cached.filter((c) => (c.no_sj || '').trim().toUpperCase() !== cleanNoSj);
      const updatedExisting = items.map((it) => ({
        ...it,
        no_sj: cleanNoSj,
        tujuan: tujuan.trim(),
      }));
      const brandNew = newItems.map((it, idx) => ({
        id: `pick_new_${Date.now()}_${idx}`,
        no_sj: cleanNoSj,
        tanggal: nowIso.slice(0, 10),
        tujuan: tujuan.trim(),
        sku: it.sku.trim().toUpperCase(),
        nama_produk: it.nama_produk.trim(),
        size: it.size || '-',
        qty_req: Math.max(1, Number(it.qty_req) || 1),
        qty_picked: 0,
        lokasi: it.lokasi && it.lokasi !== 'A-01' ? it.lokasi : '-',
        status: 'PENDING' as const,
        created_at: nowIso,
      }));
      localStorage.setItem('wms_picking_cache', JSON.stringify([...filtered, ...updatedExisting, ...brandNew]));
    } catch {}

    return true;
  } catch (err) {
    console.warn('Error updating picking SJ in Supabase:', err);
    return false;
  }
}




export async function deletePickingSuratJalanBatchSupabase(no_sjs: string[]): Promise<boolean> {
  if (!no_sjs || no_sjs.length === 0) return true;
  recordActivity({
    module: 'pesanan',
    subModule: 'picking_tasks',
    action: 'delete',
    severity: 'critical',
    entityType: 'picking_list',
    entityId: no_sjs.slice(0, 2).join(',') + (no_sjs.length > 2 ? ` (+${no_sjs.length - 2})` : ''),
    summary: `Hapus ${no_sjs.length} tugas picking (${no_sjs.slice(0, 4).join(', ')})`,
  });
  try {
    const upperNoSjs = no_sjs.map((s) => s.trim().toUpperCase());
    const upperSet = new Set(upperNoSjs);

    // Delete one by one to avoid PostgREST 'in' syntax issues with special chars
    for (const sj of upperNoSjs) {
      const encodedSj = encodeURIComponent(sj);
      await supabaseFetch('picking_list', 'DELETE', null, `no_sj=ilike.${encodedSj}`).catch(() => {});
      // Also delete from peminjaman explicitly 
      await supabaseFetch('peminjaman', 'DELETE', null, `no_peminjaman=ilike.${encodedSj}`).catch(() => {});
    }
    // Clean up local caches
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const cachedStr = localStorage.getItem('wms_picking_cache');
        if (cachedStr) {
          const cached = JSON.parse(cachedStr);
          if (Array.isArray(cached)) {
            const newCache = cached.filter(item => !upperSet.has((item.no_sj || '').trim().toUpperCase()));
            localStorage.setItem('wms_picking_cache', JSON.stringify(newCache));
          }
        }
        const rawCachedStr = localStorage.getItem('wms_raw_picking_list_cache');
        if (rawCachedStr) {
          const rawCached = JSON.parse(rawCachedStr);
          if (Array.isArray(rawCached)) {
            const newRawCache = rawCached.filter(item => !upperSet.has((item.no_sj || '').trim().toUpperCase()));
            localStorage.setItem('wms_raw_picking_list_cache', JSON.stringify(newRawCache));
          }
        }
        // Remove from completed set
        const compStr = localStorage.getItem('wms_completed_sjs_set');
        if (compStr) {
          const compSet = new Set<string>(JSON.parse(compStr));
          upperNoSjs.forEach((s) => compSet.delete(s));
          localStorage.setItem('wms_completed_sjs_set', JSON.stringify(Array.from(compSet)));
        }
      }
    } catch (err) {
      console.warn('Failed to clean local cache after delete', err);
    }
    return true;
  } catch (e) {
    console.error('deletePickingSuratJalanBatchSupabase error:', e);
    return false;
  }
}

export async function completePickingSuratJalanBatchSupabase(no_sjs: string[], pickerName: string): Promise<boolean> {
  if (!no_sjs || no_sjs.length === 0) return true;
  const upperNoSjs = no_sjs.map((s) => s.trim().toUpperCase());
  const upperSet = new Set(upperNoSjs);

  // 1. Immediately record in persistent localStorage set and caches
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const compStr = localStorage.getItem('wms_completed_sjs_set');
      const compSet = new Set<string>(compStr ? JSON.parse(compStr) : []);
      upperNoSjs.forEach((s) => compSet.add(s));
      localStorage.setItem('wms_completed_sjs_set', JSON.stringify(Array.from(compSet)));

      // Update wms_picking_cache
      const cachedStr = localStorage.getItem('wms_picking_cache');
      if (cachedStr) {
        const cached = JSON.parse(cachedStr);
        if (Array.isArray(cached)) {
          const newCache = cached.map((item) =>
            upperSet.has((item.no_sj || '').trim().toUpperCase())
              ? { ...item, status: 'SELESAI' as const, picker_name: pickerName || item.picker_name || 'Admin' }
              : item
          );
          localStorage.setItem('wms_picking_cache', JSON.stringify(newCache));
        }
      }

      // Update wms_raw_picking_list_cache
      const rawCachedStr = localStorage.getItem('wms_raw_picking_list_cache');
      if (rawCachedStr) {
        const rawCached = JSON.parse(rawCachedStr);
        if (Array.isArray(rawCached)) {
          const newRaw = rawCached.map((item) =>
            upperSet.has((item.no_sj || '').trim().toUpperCase())
              ? { ...item, status: 'SELESAI' as const, picker_name: pickerName || item.picker_name || 'Admin' }
              : item
          );
          localStorage.setItem('wms_raw_picking_list_cache', JSON.stringify(newRaw));
        }
      }
    }
  } catch (cacheErr) {
    console.warn('Cache update error in completePickingSuratJalanBatchSupabase:', cacheErr);
  }

  // 2. Sync to Supabase in background / async
  try {
    for (const sj of upperNoSjs) {
      const encodedSj = encodeURIComponent(sj);

      // Try patching picking_list with picker_name
      try {
        await supabaseFetch(
          'picking_list',
          'PATCH',
          {
            status: 'SELESAI',
            picker_name: pickerName || 'Admin',
          },
          `no_sj=ilike.${encodedSj}`
        );
      } catch (patchErr: any) {
        // Retry minimal without picker_name if column doesn't exist
        try {
          await supabaseFetch(
            'picking_list',
            'PATCH',
            {
              status: 'SELESAI',
            },
            `no_sj=ilike.${encodedSj}`
          );
        } catch (innerPatchErr) {
          console.warn(`Supabase patch picking_list failed for ${sj}:`, innerPatchErr);
        }
      }

      // Also sync to peminjaman (if SPS/PJM)
      if (sj.startsWith('SPS') || sj.startsWith('PJM')) {
        await supabaseFetch(
          'peminjaman',
          'PATCH',
          {
            status: 'SELESAI',
          },
          `no_peminjaman=ilike.${encodedSj}`
        ).catch(() => {});
      }
    }
    return true;
  } catch (e) {
    console.warn('Supabase remote sync warning in batch complete (saved locally):', e);
    return true;
  }
}

/**
 * =========================================================================
 * UPDATE DATABASE MASTER PRODUK (CSV IMPORT -> DELETE ALL OLD -> INSERT ALL NEW)
 * =========================================================================
 */

export interface MasterProdukRecord {
  sku: string;
  nama_produk: string;
  kategori?: string;
  size?: string;
  price?: number;
  dealpos_channels?: Record<string, any>;
}

/**
 * Fetch total count of master_produk rows in Supabase
 * Uses fast planned count (from pg_class) first to prevent PostgreSQL 57014 statement_timeout on large datasets (28k+ rows).
 */
export async function fetchMasterProdukCount(): Promise<{ count: number; tableExists?: boolean; isTimeout?: boolean; error?: string }> {
  const { url: supaUrl, key: supaKey } = getStoredSupabaseConfig();
  try {
    // 1. First, check fast planned count (runs in ~2ms via pg_class, never hits statement_timeout 57014)
    const plannedRes = await fetch(`${supaUrl}/rest/v1/master_produk?select=sku`, {
      method: 'GET',
      headers: {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
        Prefer: 'count=planned',
        Range: '0-0',
      },
    });

    if (plannedRes.ok) {
      const range = plannedRes.headers.get('Content-Range');
      if (range) {
        const totalStr = range.split('/')[1];
        if (totalStr && totalStr !== '*') {
          const count = parseInt(totalStr, 10);
          if (!isNaN(count) && count >= 0) {
            return { count, tableExists: true };
          }
        }
      }
    }

    // 2. If planned didn't return count, try exact count with short timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    try {
      const res = await fetch(`${supaUrl}/rest/v1/master_produk?select=sku`, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
          Prefer: 'count=exact',
          Range: '0-0',
        },
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        let count = 0;
        const range = res.headers.get('Content-Range');
        if (range) {
          const total = range.split('/')[1];
          if (total && total !== '*') count = parseInt(total, 10) || 0;
        }
        return { count, tableExists: true };
      }

      const errText = await res.text();
      // If error indicates timeout (code 57014), check if table exists via quick limit=1
      if (errText.includes('57014') || errText.includes('timeout')) {
        const checkRes = await fetch(`${supaUrl}/rest/v1/master_produk?select=sku&limit=1`, {
          method: 'GET',
          headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` },
        });
        if (checkRes.ok) {
          return { count: -1, tableExists: true, isTimeout: true };
        }
      }

      // Check if relation does not exist
      if (errText.includes('42P01') || errText.includes('does not exist')) {
        return { count: 0, tableExists: false, error: 'Tabel master_produk belum dibuat di Supabase' };
      }

      return { count: 0, tableExists: false, error: errText };
    } catch (exactErr: any) {
      clearTimeout(timeoutId);
      // Fast check if table exists with limit 1
      try {
        const checkRes = await fetch(`${supaUrl}/rest/v1/master_produk?select=sku&limit=1`, {
          method: 'GET',
          headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` },
        });
        if (checkRes.ok) {
          return { count: -1, tableExists: true, isTimeout: true };
        }
      } catch (e) {
        // ignore
      }
      return { count: 0, tableExists: false, error: exactErr.message || 'Gagal memuat status database' };
    }
  } catch (err: any) {
    return { count: 0, tableExists: false, error: err.message || 'Gagal memuat status database' };
  }
}

/**
 * Delete ALL old rows from master_produk table before writing newly imported CSV data
 */
export async function deleteEntireMasterProduk(): Promise<{ success: boolean; error?: string }> {
  const { url: supaUrl, key: supaKey } = getStoredSupabaseConfig();
  try {
    const res = await fetch(`${supaUrl}/rest/v1/master_produk?sku=not.is.null`, {
      method: 'DELETE',
      headers: {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
      },
    });
    if (!res.ok && res.status !== 204 && res.status !== 200) {
      const errText = await res.text();
      // If statement timeout on massive dataset, log warning and let upsert overwrite it
      if (errText.includes('57014') || errText.includes('timeout')) {
        console.warn('Delete statement timed out, batch upsert will overwrite rows automatically.');
        return { success: true };
      }
      // Fallback filter
      const fallbackRes = await fetch(`${supaUrl}/rest/v1/master_produk?sku=neq.__DUMMY_NONE_FILTER__`, {
        method: 'DELETE',
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
        },
      });
      if (!fallbackRes.ok && fallbackRes.status !== 204 && fallbackRes.status !== 200) {
        const fbErr = await fallbackRes.text();
        if (fbErr.includes('57014') || fbErr.includes('timeout')) {
          return { success: true };
        }
        throw new Error(fbErr || `Gagal menghapus database lama (HTTP ${fallbackRes.status})`);
      }
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Gagal menghapus database lama' };
  }
}

let _bulkMasterImportActive = false;

export function setBulkMasterImportActive(active: boolean): void {
  _bulkMasterImportActive = active;
  if (typeof window !== 'undefined') {
    (window as any).__wms_bulk_master_import_active = active;
  }
}

export function isBulkMasterImportActive(): boolean {
  if (_bulkMasterImportActive) return true;
  return typeof window !== 'undefined' && Boolean((window as any).__wms_bulk_master_import_active);
}

const COMPACT_MASTER_SKIP_KEYS = new Set([
  'b', 'd', 'cabang', 'total_stok',
  'Gudang Utama', 'Barang Live', 'Sample Studio', 'Permak / Cuci', 'Barang Cacat',
]);

export function compactDealposChannels(raw: any): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  const collect = (obj: any) => {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      if (COMPACT_MASTER_SKIP_KEYS.has(k) || (v !== null && typeof v === 'object')) continue;
      const num = Number(v);
      if (Number.isFinite(num) && num !== 0 && out[k] === undefined) {
        out[k] = num;
      }
    }
  };
  collect(raw);
  if (raw.d && typeof raw.d === 'object') collect(raw.d);
  if (raw.b && typeof raw.b === 'object') collect(raw.b);
  if (raw.cabang && typeof raw.cabang === 'object') collect(raw.cabang);
  return out;
}

export function buildMasterRecordSignature(r: {
  nama_produk?: string;
  p?: string;
  kategori?: string;
  category?: string;
  size?: string;
  s?: string;
  price?: number;
  dealpos_channels?: any;
}): string {
  const cleanName = cleanProductName(String(r.nama_produk ?? r.p ?? '').trim());
  const rawSize = String(r.size ?? r.s ?? '').trim();
  const normSize = !rawSize || rawSize === '-' ? '' : rawSize;
  const rawCat = String(r.kategori ?? r.category ?? '').trim();
  const normCat = !rawCat ? 'Apparel' : rawCat;
  const normPrice = Math.round(Number(r.price) || 0);
  const compacted = compactDealposChannels(r.dealpos_channels);
  const dpKeys = Object.keys(compacted).sort();
  const normDp = dpKeys.map((k) => `${k}:${compacted[k]}`).join(',');
  return `${cleanName}\u0001${normSize}\u0001${normCat}\u0001${normPrice}\u0001${normDp}`;
}

export async function computeMasterProdukDeltaDiff(
  incomingRecords: MasterProdukRecord[],
  existingCatalog: ProductItem[]
): Promise<{
  changedRecords: MasterProdukRecord[];
  addedCount: number;
  updatedCount: number;
  unchangedCount: number;
}> {
  const existingMap = new Map<string, ProductItem>();
  for (let i = 0; i < (existingCatalog || []).length; i++) {
    const it = existingCatalog[i];
    const key = String(it?.k || (it as any)?.sku || '').trim().toUpperCase();
    if (key) existingMap.set(key, it);
  }

  const changedRecords: MasterProdukRecord[] = [];
  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  for (let i = 0; i < incomingRecords.length; i++) {
    const rec = incomingRecords[i];
    const skuKey = String(rec.sku || '').trim().toUpperCase();
    if (!skuKey) continue;
    const ex = existingMap.get(skuKey);
    if (!ex) {
      changedRecords.push(rec);
      addedCount++;
    } else {
      const incomingSig = buildMasterRecordSignature({
        nama_produk: rec.nama_produk,
        kategori: rec.kategori,
        size: rec.size,
        price: rec.price,
        dealpos_channels: rec.dealpos_channels,
      });
      const existingSig = buildMasterRecordSignature({
        nama_produk: String(ex.p || (ex as any).nama_produk || ''),
        kategori: String(ex.kategori || ex.category || ''),
        size: String(ex.s || (ex as any).size || ''),
        price: ex.price,
        dealpos_channels: ex.dealpos_channels,
      });
      if (incomingSig !== existingSig) {
        changedRecords.push(rec);
        updatedCount++;
      } else {
        unchangedCount++;
      }
    }
    if (i > 0 && i % 2500 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  return { changedRecords, addedCount, updatedCount, unchangedCount };
}

function mergeMasterFieldsIntoProduct(existing: ProductItem | undefined, masterItem: ProductItem): ProductItem {
  if (!existing) return masterItem;
  return {
    ...existing,
    p: masterItem.p,
    nama_produk: masterItem.p as any,
    s: masterItem.s || '',
    size: masterItem.s || '',
    kategori: masterItem.kategori ?? existing.kategori,
    category: masterItem.category ?? masterItem.kategori ?? existing.category,
    price: masterItem.price ?? existing.price,
    b: masterItem.b ?? existing.b,
    d: masterItem.d ?? existing.d,
    komparasi: masterItem.komparasi ?? existing.komparasi,
    q: masterItem.q ?? existing.q,
    dealpos_channels: masterItem.dealpos_channels ?? existing.dealpos_channels,
  } as ProductItem;
}

async function uploadMasterProdukSlices(
  rowsToUpload: Array<Record<string, any>>,
  onProgress?: (uploaded: number, total: number, pct: number) => void
): Promise<number> {
  const { url: supaUrl, key: supaKey } = getStoredSupabaseConfig();
  const total = rowsToUpload.length;
  if (total === 0) return 0;

  // 200 rows per chunk prevents PostgreSQL statement timeout (57014) on large JSONB payloads
  const CHUNK_SIZE = 200;
  let uploaded = 0;

  async function uploadSlice(slice: Record<string, any>[], fromIdx: number, attempt = 1): Promise<void> {
    try {
      const res = await fetch(`${supaUrl}/rest/v1/master_produk?on_conflict=sku`, {
        method: 'POST',
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(slice),
      });

      if (!res.ok) {
        const errText = await res.text();

        // Fallback if schema lacks updated_at column
        if (res.status === 400 && errText.includes('updated_at') && slice.some((r) => 'updated_at' in r)) {
          const stripped = slice.map(({ updated_at: _omit, ...rest }) => rest);
          return uploadSlice(stripped, fromIdx, attempt);
        }

        // If statement timeout (57014) or server 5xx error and chunk has > 40 items, auto-split in half!
        if ((errText.includes('57014') || errText.includes('timeout') || res.status >= 500) && slice.length > 40) {
          console.warn(`Timeout/error on batch (${fromIdx} - ${fromIdx + slice.length}), auto-splitting into smaller chunks...`);
          const mid = Math.floor(slice.length / 2);
          await uploadSlice(slice.slice(0, mid), fromIdx, 1);
          await uploadSlice(slice.slice(mid), fromIdx + mid, 1);
          return;
        }

        // Retry with backoff if attempts remain
        if (attempt <= 3) {
          console.warn(`Attempt ${attempt} failed for chunk (${fromIdx} - ${fromIdx + slice.length}), retrying...`);
          await new Promise((resolve) => setTimeout(resolve, attempt * 600));
          return uploadSlice(slice, fromIdx, attempt + 1);
        }

        throw new Error(`Gagal upload chunk (${fromIdx} - ${fromIdx + slice.length}): ${errText}`);
      }

      uploaded += slice.length;
      const pct = Math.round((uploaded / total) * 100);
      if (onProgress) {
        onProgress(uploaded, total, Math.min(100, pct));
      }
    } catch (err: any) {
      if ((err.message && (err.message.includes('57014') || err.message.includes('timeout'))) && slice.length > 40) {
        console.warn(`Caught timeout on batch (${fromIdx} - ${fromIdx + slice.length}), auto-splitting...`);
        const mid = Math.floor(slice.length / 2);
        await uploadSlice(slice.slice(0, mid), fromIdx, 1);
        await uploadSlice(slice.slice(mid), fromIdx + mid, 1);
        return;
      }
      if (attempt <= 3) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 600));
        return uploadSlice(slice, fromIdx, attempt + 1);
      }
      throw err;
    }
  }

  for (let i = 0; i < total; i += CHUNK_SIZE) {
    await uploadSlice(rowsToUpload.slice(i, i + CHUNK_SIZE), i);
  }

  return uploaded;
}

/**
 * Import a full batch of Master Produk items into Supabase with chunked upsert & live progress reporting
 */
export async function importMasterProdukBatch(
  records: MasterProdukRecord[],
  onProgress?: (uploaded: number, total: number, pct: number) => void
): Promise<{ success: boolean; totalUploaded: number; error?: string }> {
  const total = records.length;
  if (total === 0) return { success: true, totalUploaded: 0 };

  const batchIso = new Date().toISOString();
  const payloadRows = records.map((r) => ({
    sku: r.sku,
    nama_produk: r.nama_produk,
    kategori: r.kategori || '',
    size: r.size || '',
    price: typeof r.price === 'number' ? r.price : 0,
    dealpos_channels: compactDealposChannels(r.dealpos_channels),
    updated_at: batchIso,
  }));

  const uploaded = await uploadMasterProdukSlices(payloadRows, onProgress);

  // Clear local product caches so new dataset is freshly reloaded & notify all other laptops via cloud epoch
  try {
    memoryProductCache = null;
    memoryProductLastFetch = 0;
    await clearLocalDb();
    localStorage.removeItem('wms_product_cache');
    localStorage.removeItem('wms_cache_inventory_v38');
    localStorage.removeItem('wms_inventory_stock_cache');
    localStorage.setItem('wms_master_updated_watermark', batchIso);
    await bumpCloudCacheEpoch('MASTER_IMPORT', { changedCount: uploaded, updatedAt: batchIso });
  } catch {}

  return { success: true, totalUploaded: uploaded };
}

/**
 * Delta Upsert ONLY added/changed Master Produk records into Supabase,
 * patch local IndexedDB + memoryProductCache in-place (preserving rack locations),
 * and bump `MASTER_DELTA` epoch so all other clients pull only changed rows.
 */
export async function importMasterProdukDeltaBatch(
  changedRecords: MasterProdukRecord[],
  totalCatalogCount: number,
  onProgress?: (uploaded: number, total: number, pct: number) => void
): Promise<{ success: boolean; totalUploaded: number; updatedAt: string; error?: string }> {
  const batchIso = new Date().toISOString();
  if (!changedRecords || changedRecords.length === 0) {
    return { success: true, totalUploaded: 0, updatedAt: batchIso };
  }

  const payloadRows = changedRecords.map((r) => ({
    sku: r.sku,
    nama_produk: r.nama_produk,
    kategori: r.kategori || '',
    size: r.size || '',
    price: typeof r.price === 'number' ? r.price : 0,
    dealpos_channels: compactDealposChannels(r.dealpos_channels),
    updated_at: batchIso,
  }));

  const uploaded = await uploadMasterProdukSlices(payloadRows, onProgress);

  try {
    const existingLocal = await getAllProductsFromLocalDb().catch(() => [] as ProductItem[]);
    const byKey = new Map<string, ProductItem>();
    for (let i = 0; i < existingLocal.length; i++) {
      const it = existingLocal[i];
      const key = String(it?.k || (it as any)?.sku || '').trim().toUpperCase();
      if (key) byKey.set(key, it);
    }

    const patched: ProductItem[] = [];
    for (let i = 0; i < payloadRows.length; i++) {
      const row = payloadRows[i];
      const masterItem = extractProductFromRow(row);
      if (!masterItem || !masterItem.k) continue;
      const key = String(masterItem.k).trim().toUpperCase();
      const merged = mergeMasterFieldsIntoProduct(byKey.get(key), masterItem);
      patched.push(merged);
      byKey.set(key, merged);
    }

    if (patched.length > 0) {
      await saveProductsToLocalDb(patched, 'merge');
      memoryProductCache = Array.from(byKey.values());
      memoryProductLastFetch = Date.now();
      setGlobalProductCatalog(memoryProductCache);
    }

    localStorage.setItem('wms_master_updated_watermark', batchIso);
    localStorage.setItem('wms_master_synced_cloud_count', String(Math.max(totalCatalogCount || 0, byKey.size)));
    const deltaEpochMs = Date.now();
    localStorage.setItem('wms_last_master_delta_epoch', String(deltaEpochMs));

    await bumpCloudCacheEpoch('MASTER_DELTA', { changedCount: uploaded, updatedAt: batchIso });

    if (typeof window !== 'undefined' && memoryProductCache && memoryProductCache.length > 0) {
      window.dispatchEvent(new CustomEvent('wms_full_locations_refreshed', { detail: memoryProductCache }));
      window.dispatchEvent(new CustomEvent('wms_catalog_updated'));
    }
  } catch (err) {
    console.warn('importMasterProdukDeltaBatch local merge warning:', err);
  }

  return { success: true, totalUploaded: uploaded, updatedAt: batchIso };
}

/**
 * =========================================================================
 * ULTRA-LOW EGRESS SMART CACHE WATERMARK & DELTA-SYNC ENGINE
 * =========================================================================
 * Solves stale IndexedDB caches across all admin/operator laptops while saving >98% Supabase Egress:
 * 1. Checks a tiny ~250-byte watermark (`log_produk` latest ID + `wms_system_docs` `wms_cache_epoch`).
 * 2. If nothing changed in the warehouse: 0 KB extra egress!
 * 3. If new `log_produk` mutations occurred (#IN, #OUT, #SO): fetches ONLY the mutated SKUs (~1-5 KB)
 *    via `fetchStockForSkus` and patches IndexedDB (`products` & `inventory_stocks`) in-place!
 * 4. If a Location Purge / Stock Reset occurred (`stockResetEpoch` changed): refreshes ONLY active
 *    `stok_real_fisik` (`sisa_stok != 0`) and updates `products` locations in IndexedDB WITHOUT
 *    re-downloading the 28,000 rows of `master_produk`!
 * 5. Master updates use `updated_at` paginated delta sync (up to 5,000 rows); full download runs only
 *    if `masterImportEpoch` changed (Reset Penuh) or local catalog is empty/missing >5,000 SKUs.
 */
export async function bumpCloudCacheEpoch(
  reason: 'STOCK_RESET' | 'MASTER_IMPORT' | 'MASTER_DELTA',
  meta?: { changedCount?: number; updatedAt?: string }
): Promise<void> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  try {
    let currentObj: {
      stockResetEpoch: number;
      masterImportEpoch: number;
      masterDeltaEpoch?: number;
      masterUpdatedAt?: string;
      lastDeltaCount?: number;
    } = { stockResetEpoch: 0, masterImportEpoch: 0, masterDeltaEpoch: 0 };
    try {
      const existing = await supabaseFetch<SystemDoc[]>(
        'wms_system_docs',
        'GET',
        null,
        'section_id=eq.wms_cache_epoch&select=content'
      );
      if (existing && existing[0]?.content) {
        const parsed = JSON.parse(existing[0].content);
        if (parsed && typeof parsed === 'object') {
          currentObj = {
            stockResetEpoch: Number(parsed.stockResetEpoch) || 0,
            masterImportEpoch: Number(parsed.masterImportEpoch) || 0,
            masterDeltaEpoch: Number(parsed.masterDeltaEpoch) || 0,
            masterUpdatedAt: parsed.masterUpdatedAt ? String(parsed.masterUpdatedAt) : undefined,
            lastDeltaCount: Number(parsed.lastDeltaCount) || 0,
          };
        }
      }
    } catch {}

    if (reason === 'STOCK_RESET') {
      currentObj.stockResetEpoch = nowMs;
    } else if (reason === 'MASTER_IMPORT') {
      currentObj.masterImportEpoch = nowMs;
      currentObj.masterDeltaEpoch = nowMs;
      currentObj.stockResetEpoch = nowMs;
      if (meta?.updatedAt) currentObj.masterUpdatedAt = meta.updatedAt;
      if (meta?.changedCount !== undefined) currentObj.lastDeltaCount = meta.changedCount;
    } else if (reason === 'MASTER_DELTA') {
      currentObj.masterDeltaEpoch = nowMs;
      currentObj.masterUpdatedAt = meta?.updatedAt || nowIso;
      currentObj.lastDeltaCount = meta?.changedCount || 0;
    }

    await supabaseFetch(
      'wms_system_docs',
      'POST',
      [
        {
          section_id: 'wms_cache_epoch',
          content: JSON.stringify(currentObj),
          updated_at: nowIso,
          updated_by: 'WMS Cache Sync',
        },
      ],
      'on_conflict=section_id',
      true
    );
  } catch (err) {
    console.warn('bumpCloudCacheEpoch warning:', err);
  }
}

export async function recordInitialSyncWatermarks(): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  try {
    const { url: supaUrl, key: supaKey } = getStoredSupabaseConfig();
    const [latestLogRes, epochDocRes, topMasterRes, masterCountRes] = await Promise.allSettled([
      supabaseFetch<Array<{ id: number }>>('log_produk', 'GET', null, 'select=id&order=id.desc&limit=1'),
      supabaseFetch<SystemDoc[]>('wms_system_docs', 'GET', null, 'section_id=eq.wms_cache_epoch&select=content'),
      supabaseFetch<Array<{ updated_at: string }>>('master_produk', 'GET', null, 'select=updated_at&order=updated_at.desc&limit=1'),
      fetch(`${supaUrl}/rest/v1/master_produk?select=sku&limit=1`, {
        method: 'GET',
        headers: {
          apikey: supaKey,
          Authorization: 'Bearer ' + supaKey,
          Prefer: 'count=exact',
        },
      }),
    ]);

    if (latestLogRes.status === 'fulfilled' && Array.isArray(latestLogRes.value) && latestLogRes.value[0]?.id) {
      advanceLastSeenLogId(Number(latestLogRes.value[0].id));
    }

    if (epochDocRes.status === 'fulfilled' && Array.isArray(epochDocRes.value) && epochDocRes.value[0]?.content) {
      try {
        const parsed = JSON.parse(epochDocRes.value[0].content);
        if (Number(parsed?.stockResetEpoch) > 0) {
          localStorage.setItem('wms_last_stock_reset_epoch', String(parsed.stockResetEpoch));
        }
        if (Number(parsed?.masterImportEpoch) > 0) {
          localStorage.setItem('wms_last_master_import_epoch', String(parsed.masterImportEpoch));
        }
        if (Number(parsed?.masterDeltaEpoch) > 0) {
          localStorage.setItem('wms_last_master_delta_epoch', String(parsed.masterDeltaEpoch));
        }
      } catch {}
    }

    if (topMasterRes.status === 'fulfilled' && Array.isArray(topMasterRes.value) && topMasterRes.value[0]?.updated_at) {
      localStorage.setItem('wms_master_updated_watermark', String(topMasterRes.value[0].updated_at));
    }

    if (masterCountRes.status === 'fulfilled' && masterCountRes.value.ok) {
      const contentRange = masterCountRes.value.headers.get('content-range') || '';
      const parsedTotal = Number(contentRange.split('/')[1]);
      if (Number.isFinite(parsedTotal) && parsedTotal > 0) {
        localStorage.setItem('wms_master_synced_cloud_count', String(parsedTotal));
      }
    }

    localStorage.setItem('wms_loc_sync_v6_done', 'true');
  } catch (err) {
    console.warn('recordInitialSyncWatermarks warning:', err);
  }
}

export type SmartDeltaSyncAction =
  | 'NONE'
  | 'DELTA_SKUS'
  | 'DELTA_MASTER'
  | 'DELTA_MASTER_AND_SKUS'
  | 'STOCK_LOCATIONS_REFRESH'
  | 'FULL_MASTER_REFRESH';

export interface SmartDeltaSyncResult {
  action: SmartDeltaSyncAction;
  updatedSkusCount: number;
}

let inflightSmartDeltaSync: Promise<SmartDeltaSyncResult> | null = null;

function emitSmartSyncCompleted(result: SmartDeltaSyncResult): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent('wms_smart_sync_completed', {
        detail: { ...result, timestamp: Date.now() },
      })
    );
  } catch {}
}

export async function syncSmartLowEgressCache(): Promise<SmartDeltaSyncResult> {
  if (inflightSmartDeltaSync) {
    return inflightSmartDeltaSync;
  }

  inflightSmartDeltaSync = (async (): Promise<SmartDeltaSyncResult> => {
    try {
      // 1. Tiny ~250-byte watermark check (1 row from log_produk + 1 row from wms_system_docs + exact count of master_produk)
      const { url: supaUrl, key: supaKey } = getStoredSupabaseConfig();
      const [latestLogRes, epochDocRes, masterCountRes, localCountRes] = await Promise.allSettled([
        supabaseFetch<Array<{ id: number; created_at: string }>>(
          'log_produk',
          'GET',
          null,
          'select=id,created_at&order=id.desc&limit=1'
        ),
        supabaseFetch<SystemDoc[]>(
          'wms_system_docs',
          'GET',
          null,
          'section_id=eq.wms_cache_epoch&select=content,updated_at'
        ),
        fetch(`${supaUrl}/rest/v1/master_produk?select=sku&limit=1`, {
          method: 'GET',
          headers: {
            apikey: supaKey,
            Authorization: 'Bearer ' + supaKey,
            Prefer: 'count=exact',
          },
        }),
        getProductsCountFromLocalDb(),
      ]);

      const latestLogId =
        latestLogRes.status === 'fulfilled' && Array.isArray(latestLogRes.value) && latestLogRes.value[0]?.id
          ? Number(latestLogRes.value[0].id)
          : 0;

      let cloudMasterCount = 0;
      if (masterCountRes.status === 'fulfilled' && masterCountRes.value.ok) {
        const contentRange = masterCountRes.value.headers.get('content-range') || '';
        const totalPart = contentRange.split('/')[1];
        const parsedTotal = Number(totalPart);
        if (Number.isFinite(parsedTotal) && parsedTotal > 0) {
          cloudMasterCount = parsedTotal;
        }
      }
      const localMasterCount =
        localCountRes.status === 'fulfilled' ? Number(localCountRes.value) || 0 : 0;

      let cloudStockResetEpoch = 0;
      let cloudMasterImportEpoch = 0;
      let cloudMasterDeltaEpoch = 0;
      let cloudMasterLastDeltaCount = 0;
      if (epochDocRes.status === 'fulfilled' && Array.isArray(epochDocRes.value) && epochDocRes.value[0]?.content) {
        try {
          const parsed = JSON.parse(epochDocRes.value[0].content);
          cloudStockResetEpoch = Number(parsed?.stockResetEpoch) || 0;
          cloudMasterImportEpoch = Number(parsed?.masterImportEpoch) || 0;
          cloudMasterDeltaEpoch = Number(parsed?.masterDeltaEpoch) || 0;
          cloudMasterLastDeltaCount = Number(parsed?.lastDeltaCount) || 0;
        } catch {}
      }

      const localLastLogId = Number(localStorage.getItem('wms_last_seen_log_id') || '0');
      const localStockResetEpoch = Number(localStorage.getItem('wms_last_stock_reset_epoch') || '0');
      const localMasterImportEpoch = Number(localStorage.getItem('wms_last_master_import_epoch') || '0');
      const localMasterDeltaEpoch = Number(localStorage.getItem('wms_last_master_delta_epoch') || '0');
      const hasInitialLocationSync = localStorage.getItem('wms_loc_sync_v6_done') === 'true';

      // CASE 1: Full Master Refresh ONLY if local IndexedDB is empty, Superadmin triggered Reset Penuh (`masterImportEpoch`),
      // or local catalog is severely incomplete (>5,000 SKUs behind cloud). Normal additions (<5,000) are handled by CASE 2.5 delta!
      const isLocalCatalogIncomplete =
        cloudMasterCount > 0 &&
        (localMasterCount === 0 || cloudMasterCount - localMasterCount > 5000);
      if ((cloudMasterImportEpoch > 0 && cloudMasterImportEpoch > localMasterImportEpoch) || isLocalCatalogIncomplete) {
        const freshCatalog = await fetchMasterProductsFromSupabase(50000, true);
        if (freshCatalog.length > 0) {
          await saveProductsToLocalDb(freshCatalog, 'replace').catch(() => {});
        }
        try {
          const topMasterRes = await supabaseFetch<Array<{ updated_at: string }>>(
            'master_produk',
            'GET',
            null,
            'select=updated_at&order=updated_at.desc&limit=1'
          ).catch(() => []);
          const cloudWm = topMasterRes && topMasterRes[0]?.updated_at ? String(topMasterRes[0].updated_at) : '';
          if (cloudWm) localStorage.setItem('wms_master_updated_watermark', cloudWm);
          if (cloudMasterImportEpoch > 0) localStorage.setItem('wms_last_master_import_epoch', String(cloudMasterImportEpoch));
          if (cloudMasterDeltaEpoch > 0) localStorage.setItem('wms_last_master_delta_epoch', String(cloudMasterDeltaEpoch));
          if (freshCatalog.length > 0) {
            localStorage.setItem('wms_master_synced_cloud_count', String(cloudMasterCount || freshCatalog.length));
            localStorage.setItem('wms_master_last_full_sync_at', String(Date.now()));
          }
          if (cloudStockResetEpoch > 0) localStorage.setItem('wms_last_stock_reset_epoch', String(cloudStockResetEpoch));
          if (latestLogId > 0) advanceLastSeenLogId(latestLogId);
          localStorage.setItem('wms_loc_sync_v6_done', 'true');
          localStorage.setItem('wms_master_names_verbatim_v1', 'done');
          if (typeof window !== 'undefined' && freshCatalog.length > 0) {
            window.dispatchEvent(new CustomEvent('wms_full_locations_refreshed', { detail: freshCatalog }));
            window.dispatchEvent(new CustomEvent('wms_catalog_updated'));
          }
        } catch {}
        const result: SmartDeltaSyncResult = { action: 'FULL_MASTER_REFRESH', updatedSkusCount: freshCatalog.length };
        emitSmartSyncCompleted(result);
        return result;
      }

      // CASE 2: Stock Reset / Location Purge epoch changed OR laptop has never done v6 location sync OR >5000 logs behind
      // (Raised from 2000 -> 5000 so a busy 2.3k-2.8k scan day stays on lightweight per-SKU delta instead of full 1.1 MB reload)
      const logGap = latestLogId > 0 && localLastLogId > 0 ? latestLogId - localLastLogId : 0;
      const needsFullStockLocationRefresh =
        !hasInitialLocationSync ||
        (cloudStockResetEpoch > 0 && cloudStockResetEpoch > localStockResetEpoch) ||
        logGap > 5000;

      if (needsFullStockLocationRefresh) {
        // Fetch ONLY active stok_real_fisik (skipping the 28,000 rows of master_produk -> saves >93% egress!)
        const activeStocks = await fetchSupabaseStokFisikDirect(true);
        if (activeStocks && activeStocks.length > 0) {
          // `fetchSupabaseStokFisikDirect(true)` already saved `inventory_stocks`, so skip redundant full stock write
          const updatedProducts = await replaceAllProductLocationsInLocalDb(activeStocks, { skipSaveStocks: true });
          if (updatedProducts && updatedProducts.length > 0) {
            memoryProductCache = updatedProducts;
            memoryProductLastFetch = Date.now();
            setGlobalProductCatalog(updatedProducts);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('wms_full_locations_refreshed', { detail: updatedProducts }));
              window.dispatchEvent(new CustomEvent('wms_catalog_updated'));
            }
          }
        }
        try {
          if (cloudStockResetEpoch > 0) localStorage.setItem('wms_last_stock_reset_epoch', String(cloudStockResetEpoch));
          if (cloudMasterImportEpoch > 0) localStorage.setItem('wms_last_master_import_epoch', String(cloudMasterImportEpoch));
          if (latestLogId > 0) advanceLastSeenLogId(latestLogId);
          localStorage.setItem('wms_loc_sync_v6_done', 'true');
        } catch {}
        const result: SmartDeltaSyncResult = { action: 'STOCK_LOCATIONS_REFRESH', updatedSkusCount: activeStocks?.length || 0 };
        emitSmartSyncCompleted(result);
        return result;
      }

      // CASE 2.5: PAGINATED DELTA MASTER PRODUK (watermark `master_produk.updated_at`).
      // Pulls up to 5,000 changed/added rows deterministically (order=updated_at.asc,sku.asc) without full download!
      let didMasterDelta = false;
      let masterDeltaCount = 0;
      try {
        const wmKey = 'wms_master_updated_watermark';
        const localWm = localStorage.getItem(wmKey) || '';
        const topRes = await supabaseFetch<Array<{ updated_at: string }>>(
          'master_produk',
          'GET',
          null,
          'select=updated_at&order=updated_at.desc&limit=1'
        );
        const cloudWm = topRes && topRes[0]?.updated_at ? String(topRes[0].updated_at) : '';
        if (cloudWm) {
          if (!localWm) {
            localStorage.setItem(wmKey, cloudWm);
          } else if (cloudWm > localWm) {
            const PAGE_SIZE = 1000;
            const MAX_DELTA_PAGES = 5;
            const MAX_DELTA_ROWS = PAGE_SIZE * MAX_DELTA_PAGES;
            // Short-circuit straight to full fetch when wms_cache_epoch already tells us >5,000 rows changed
            // (avoids double-downloading 5 delta pages ~1.2 MB + full catalog ~7.2 MB per device)
            const shouldSkipDeltaToFull =
              cloudMasterDeltaEpoch > localMasterDeltaEpoch &&
              cloudMasterLastDeltaCount > MAX_DELTA_ROWS;
            const allChangedRows: any[] = [];
            let hitCap = false;

            if (!shouldSkipDeltaToFull) {
              for (let page = 0; page < MAX_DELTA_PAGES; page++) {
                const pageRows = await supabaseFetch<any[]>(
                  'master_produk',
                  'GET',
                  null,
                  `select=sku,nama_produk,kategori,size,price,dealpos_channels,updated_at&updated_at=gt.${encodeURIComponent(localWm)}&order=updated_at.asc,sku.asc&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`
                );
                if (!Array.isArray(pageRows) || pageRows.length === 0) break;
                for (let rIdx = 0; rIdx < pageRows.length; rIdx++) {
                  allChangedRows.push(pageRows[rIdx]);
                }
                if (pageRows.length < PAGE_SIZE) break;
                if (page === MAX_DELTA_PAGES - 1) hitCap = true;
              }
            }

            if (shouldSkipDeltaToFull || (hitCap && allChangedRows.length >= MAX_DELTA_ROWS)) {
              const freshCatalog = await fetchMasterProductsFromSupabase(50000, true);
              if (freshCatalog.length > 0) {
                await saveProductsToLocalDb(freshCatalog, 'replace').catch(() => {});
                localStorage.setItem(wmKey, cloudWm);
                localStorage.setItem('wms_master_synced_cloud_count', String(cloudMasterCount || freshCatalog.length));
                if (cloudMasterDeltaEpoch > 0) localStorage.setItem('wms_last_master_delta_epoch', String(cloudMasterDeltaEpoch));
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('wms_full_locations_refreshed', { detail: freshCatalog }));
                  window.dispatchEvent(new CustomEvent('wms_catalog_updated'));
                }
                didMasterDelta = true;
                masterDeltaCount = freshCatalog.length;
              }
            } else {
              const fresh = allChangedRows
                .map((r) => extractProductFromRow(r))
                .filter((it): it is ProductItem => !!(it && it.k));
              if (fresh.length > 0) {
                const all =
                  memoryProductCache && memoryProductCache.length > 0
                    ? memoryProductCache
                    : await getAllProductsFromLocalDb().catch(() => [] as ProductItem[]);
                const byKey = new Map<string, ProductItem>();
                for (const it of all || []) byKey.set(String(it.k || '').toUpperCase(), it);
                const patched: ProductItem[] = [];
                for (const m of fresh) {
                  const key = String(m.k).toUpperCase();
                  const merged = mergeMasterFieldsIntoProduct(byKey.get(key), m);
                  patched.push(merged);
                  byKey.set(key, merged);
                }
                await saveProductsToLocalDb(patched, 'merge');
                memoryProductCache = Array.from(byKey.values());
                memoryProductLastFetch = Date.now();
                setGlobalProductCatalog(memoryProductCache);
                localStorage.setItem('wms_master_synced_cloud_count', String(cloudMasterCount || byKey.size));
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('wms_full_locations_refreshed', { detail: memoryProductCache }));
                  window.dispatchEvent(new CustomEvent('wms_catalog_updated'));
                }
                didMasterDelta = true;
                masterDeltaCount = patched.length;
              }
              localStorage.setItem(wmKey, cloudWm);
              if (cloudMasterDeltaEpoch > 0) localStorage.setItem('wms_last_master_delta_epoch', String(cloudMasterDeltaEpoch));
            }
          }
        }
      } catch (err) {
        console.warn('master delta sync warning:', err);
      }

      // CASE 2.6: One-time ultra-low-egress repair for existing IndexedDB caches whose dashed DealPOS names
      // (e.g. "SC - Biondy Skirt Navy", "EOS - ...") were stripped by legacy `cleanProductName` (<v2.74.1).
      // Fetches ONLY 2 tiny columns (`sku,nama_produk`) for dashed rows (~110 KB gzipped ONCE per browser,
      // saving >95% egress vs wiping 29k full master_produk rows) and never runs again once marked done.
      try {
        const verbatimFlagKey = 'wms_master_names_verbatim_v1';
        if (localMasterCount > 0 && localStorage.getItem(verbatimFlagKey) !== 'done') {
          const dashedRows: Array<{ sku?: string; nama_produk?: string }> = [];
          let repairOffset = 0;
          let repairFetchOk = true;
          while (repairOffset < 15000) {
            const page = await supabaseFetch<Array<{ sku?: string; nama_produk?: string }>>(
              'master_produk',
              'GET',
              null,
              `select=sku,nama_produk&nama_produk=ilike.*-*&order=sku.asc&limit=1000&offset=${repairOffset}`
            ).catch(() => null);
            if (!Array.isArray(page)) {
              repairFetchOk = false;
              break;
            }
            if (page.length === 0) break;
            dashedRows.push(...page);
            if (page.length < 1000) break;
            repairOffset += 1000;
          }

          if (repairFetchOk) {
            if (dashedRows.length > 0) {
              const all =
                memoryProductCache && memoryProductCache.length > 0
                  ? memoryProductCache
                  : await getAllProductsFromLocalDb().catch(() => [] as ProductItem[]);
              if (all && all.length > 0) {
                const byKey = new Map<string, ProductItem>();
                for (let i = 0; i < all.length; i++) {
                  const it = all[i];
                  const k = String(it?.k || (it as any)?.sku || '').trim().toUpperCase();
                  if (k) byKey.set(k, it);
                }
                const patched: ProductItem[] = [];
                for (let i = 0; i < dashedRows.length; i++) {
                  const r = dashedRows[i];
                  const skuKey = String(r?.sku || '').trim().toUpperCase();
                  const officialName = cleanProductName(String(r?.nama_produk || '').trim());
                  if (!skuKey || !officialName) continue;
                  const existing = byKey.get(skuKey);
                  if (!existing) continue;
                  const curName = String(existing.p || existing.nama_produk || existing.n || '').trim();
                  if (curName !== officialName) {
                    const updated: ProductItem = {
                      ...existing,
                      p: officialName,
                      nama_produk: officialName,
                      ...(existing.n !== undefined ? { n: officialName } : {}),
                    };
                    patched.push(updated);
                    byKey.set(skuKey, updated);
                  }
                }
                if (patched.length > 0) {
                  await saveProductsToLocalDb(patched, 'merge');
                  memoryProductCache = Array.from(byKey.values());
                  memoryProductLastFetch = Date.now();
                  setGlobalProductCatalog(memoryProductCache);
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('wms_full_locations_refreshed', { detail: memoryProductCache }));
                    window.dispatchEvent(new CustomEvent('wms_catalog_updated'));
                  }
                  didMasterDelta = true;
                  masterDeltaCount += patched.length;
                }
              }
            }
            localStorage.setItem(verbatimFlagKey, 'done');
          }
        }
      } catch (err) {
        console.warn('master dashed-name repair warning:', err);
      }

      // CASE 3: Normal incremental warehouse mutations (`latestLogId > localLastLogId`)
      let didStockDelta = false;
      let stockDeltaCount = 0;
      if (latestLogId > 0 && latestLogId !== localLastLogId) {
        if (localLastLogId > 0 && latestLogId > localLastLogId) {
          // Paginate up to 5,000 log rows (5 x 1,000, tiny id+sku columns) so busy days stay on delta sync
          let cursorId = localLastLogId;
          let maxFetchedLogId = localLastLogId;
          const skuSet = new Set<string>();
          for (let page = 0; page < 5; page++) {
            const deltaLogs = await supabaseFetch<Array<{ id?: number; sku: string }>>(
              'log_produk',
              'GET',
              null,
              `id=gt.${cursorId}&select=id,sku&order=id.asc&limit=1000`
            );
            if (!Array.isArray(deltaLogs) || deltaLogs.length === 0) break;
            for (let j = 0; j < deltaLogs.length; j++) {
              const row = deltaLogs[j];
              const rowId = Number(row?.id || 0);
              if (rowId > maxFetchedLogId) maxFetchedLogId = rowId;
              const sku = String(row?.sku || '').trim().toUpperCase();
              if (sku && !sku.startsWith('#')) skuSet.add(sku);
            }
            if (deltaLogs.length < 1000 || maxFetchedLogId <= cursorId) break;
            cursorId = maxFetchedLogId;
          }
          const changedSkus = Array.from(skuSet);
          if (changedSkus.length > 1200) {
            // Too many distinct SKUs changed (e.g. huge SO): 1 full stok_real_fisik pull is cheaper than 15+ chunked SKU calls
            const activeStocks = await fetchSupabaseStokFisikDirect(true);
            if (activeStocks && activeStocks.length > 0) {
              const updatedProducts = await replaceAllProductLocationsInLocalDb(activeStocks, { skipSaveStocks: true });
              if (updatedProducts && updatedProducts.length > 0) {
                memoryProductCache = updatedProducts;
                memoryProductLastFetch = Date.now();
                setGlobalProductCatalog(updatedProducts);
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('wms_full_locations_refreshed', { detail: updatedProducts }));
                  window.dispatchEvent(new CustomEvent('wms_catalog_updated'));
                }
              }
            }
            didStockDelta = true;
            stockDeltaCount = changedSkus.length;
          } else if (changedSkus.length > 0) {
            await fetchStockForSkus(changedSkus, { forceRefresh: true, emitStockDelta: true });
            didStockDelta = true;
            stockDeltaCount = changedSkus.length;
          }
          advanceLastSeenLogId(maxFetchedLogId || latestLogId);
        } else {
          // Initialize `wms_last_seen_log_id`
          advanceLastSeenLogId(latestLogId);
        }
      }

      if (didMasterDelta && didStockDelta) {
        const result: SmartDeltaSyncResult = {
          action: 'DELTA_MASTER_AND_SKUS',
          updatedSkusCount: masterDeltaCount + stockDeltaCount,
        };
        emitSmartSyncCompleted(result);
        return result;
      }
      if (didStockDelta) {
        const result: SmartDeltaSyncResult = { action: 'DELTA_SKUS', updatedSkusCount: stockDeltaCount };
        emitSmartSyncCompleted(result);
        return result;
      }
      if (didMasterDelta) {
        const result: SmartDeltaSyncResult = { action: 'DELTA_MASTER', updatedSkusCount: masterDeltaCount };
        emitSmartSyncCompleted(result);
        return result;
      }

      // CASE 4: Nothing changed at all -> 0 KB extra egress!
      const noneResult: SmartDeltaSyncResult = { action: 'NONE', updatedSkusCount: 0 };
      emitSmartSyncCompleted(noneResult);
      return noneResult;
    } catch (err) {
      console.warn('syncSmartLowEgressCache warning:', err);
      return { action: 'NONE', updatedSkusCount: 0 };
    } finally {
      inflightSmartDeltaSync = null;
    }
  })();

  return inflightSmartDeltaSync;
}

// ============================================================================
// HR & EMPLOYEE MANAGEMENT SERVICES (DARI WarehouseEmpl)
// ============================================================================

/**
 * Fetch presensi record today for a given NIK
 */
export async function fetchPresensiToday(nik: string, dateStr: string): Promise<PresensiRecord | null> {
  if (!nik || !dateStr) return null;
  try {
    const data = await supabaseFetch<PresensiRecord[]>(
      'presensi',
      'GET',
      null,
      `nik=eq.${encodeURIComponent(nik)}&tanggal=eq.${encodeURIComponent(dateStr)}&limit=1`
    );
    if (data && data.length > 0) {
      const r = data[0];
      const resolvedNama = (r.nama && r.nama.trim() && r.nama.trim().toLowerCase() !== r.nik.trim().toLowerCase())
        ? r.nama
        : getUserPersonName(r.nik, r.nama || r.nik);
      return {
        ...r,
        nama: resolvedNama,
      };
    }
    return null;
  } catch (err) {
    console.warn('fetchPresensiToday error:', err);
    return null;
  }
}

/**
 * Submit or update presensi record
 */
export async function submitPresensiRecord(record: Partial<PresensiRecord>): Promise<PresensiRecord | null> {
  const sb = getSupabaseClient();
  const rawNik = record.nik ? String(record.nik).trim().toUpperCase() : '';
  const rawTanggal = record.tanggal ? String(record.tanggal).trim() : '';

  if (!rawNik || !rawTanggal) {
    throw new Error('NIK dan Tanggal presensi wajib diisi');
  }

  const cleanPayload: Record<string, any> = {
    nik: rawNik,
    tanggal: rawTanggal,
    shift: record.shift || 'Shift 1',
    status: record.status || 'Hadir',
    jam_masuk: record.jam_masuk ? String(record.jam_masuk).replace(/\./g, ':') : null,
    jam_pulang: record.jam_pulang ? String(record.jam_pulang).replace(/\./g, ':') : null,
    catatan: record.catatan || null,
  };

  if (record.checkin_warehouse_id !== undefined) {
    cleanPayload.checkin_warehouse_id = record.checkin_warehouse_id || null;
  }
  if (record.checkin_location_id !== undefined) {
    cleanPayload.checkin_location_id = record.checkin_location_id || null;
  }
  if (record.checkin_distance_m !== undefined && record.checkin_distance_m !== null) {
    cleanPayload.checkin_distance_m = Number(record.checkin_distance_m);
  }

  const stripCheckinCols = (obj: Record<string, any>) => {
    const copy = { ...obj };
    delete copy.checkin_warehouse_id;
    delete copy.checkin_location_id;
    delete copy.checkin_distance_m;
    return copy;
  };

  // 1. Check existing record for this (nik, tanggal)
  const { data: existingList, error: fetchErr } = await sb
    .from('presensi')
    .select('id,nik,tanggal,shift,status,jam_masuk,jam_pulang,catatan')
    .eq('nik', rawNik)
    .eq('tanggal', rawTanggal)
    .limit(1);

  if (fetchErr) {
    console.warn('fetch existing presensi warn:', fetchErr);
  }

  const existing = existingList && existingList.length > 0 ? existingList[0] : null;

  // Auto calculate lateness status if not special non-attendance status
  const effectiveShift = cleanPayload.shift || existing?.shift || 'Shift 1';
  const sLower = effectiveShift.toLowerCase();
  const explicitStatusLower = String(record.status || '').trim().toLowerCase();
  const isExplicitNonWorkingStatus = ['libur', 'off', 'cuti', 'izin', 'ijin', 'sakit', 'alpha', 'bolos'].some(
    (k) => explicitStatusLower === k || explicitStatusLower.includes(k)
  );
  // Cegah tap Masuk ulang (dari HP lain / double tap) menimpa jam_masuk yang lebih awal & catatan tap aslinya
  const isDuplicateWmsCheckIn = Boolean(
    existing?.jam_masuk &&
      !isExplicitNonWorkingStatus &&
      !cleanPayload.jam_pulang &&
      String(record.catatan || '').includes('Presensi Masuk via WMS')
  );
  if (isDuplicateWmsCheckIn && existing?.jam_masuk) {
    cleanPayload.jam_masuk = existing.jam_masuk;
    if (existing.catatan) {
      cleanPayload.catatan = existing.catatan;
    }
  }
  const effectiveJamMasuk = isExplicitNonWorkingStatus
    ? cleanPayload.jam_masuk
    : cleanPayload.jam_masuk || existing?.jam_masuk;

  if (sLower.includes('libur') || sLower.includes('off') || explicitStatusLower === 'libur') {
    cleanPayload.status = 'Libur';
  } else if (sLower.includes('cuti') || explicitStatusLower === 'cuti') {
    cleanPayload.status = 'Cuti';
  } else if (sLower.includes('sakit') || explicitStatusLower === 'sakit') {
    cleanPayload.status = 'Sakit';
  } else if (sLower.includes('izin') || sLower.includes('ijin') || explicitStatusLower === 'izin' || explicitStatusLower === 'ijin') {
    cleanPayload.status = 'Izin';
  } else if (sLower.includes('alpha') || sLower.includes('bolos') || explicitStatusLower === 'alpha' || explicitStatusLower === 'bolos') {
    cleanPayload.status = 'Alpha';
  } else if (effectiveJamMasuk) {
    let schedStart = '08:00';
    if (sLower.includes('3b')) schedStart = '11:00';
    else if (sLower.includes('shift 2') || sLower === '2') schedStart = '09:00';
    else if (sLower.includes('shift 3') || sLower === '3') schedStart = '12:00';

    const calc = calculateLatenessStatus(effectiveJamMasuk, schedStart, 15);
    cleanPayload.status = calc.status;

    const baseNote = (cleanPayload.catatan || existing?.catatan || '').replace(/\s*\|\s*Terlambat \d+ mnt[^\n]*/gi, '').replace(/Terlambat \d+ mnt[^\n]*/gi, '').trim();
    if (calc.status === 'Terlambat') {
      cleanPayload.catatan = baseNote ? `${baseNote} | Terlambat ${calc.minutesLate} mnt (${effectiveShift})` : `Terlambat ${calc.minutesLate} mnt (${effectiveShift})`;
    } else {
      cleanPayload.catatan = baseNote || null;
    }
  }

  let resultData: any = null;

  if (existing) {
    // Update existing record (clear jam_masuk/jam_pulang if HR explicitly switched status to Libur/Cuti/Sakit/Izin/Alpha)
    const updatePayload: Record<string, any> = {
      ...cleanPayload,
      jam_masuk: isExplicitNonWorkingStatus ? (cleanPayload.jam_masuk || null) : (cleanPayload.jam_masuk || existing.jam_masuk),
      jam_pulang: isExplicitNonWorkingStatus ? (cleanPayload.jam_pulang || null) : (cleanPayload.jam_pulang || existing.jam_pulang),
      shift: effectiveShift,
      status: cleanPayload.status,
      catatan: cleanPayload.catatan !== null ? cleanPayload.catatan : existing.catatan,
    };
    let { data: updated, error: updErr } = await sb
      .from('presensi')
      .update(updatePayload)
      .eq('id', existing.id)
      .select()
      .single();

    if (updErr && String(updErr.message || '').includes('checkin_')) {
      const retry = await sb
        .from('presensi')
        .update(stripCheckinCols(updatePayload))
        .eq('id', existing.id)
        .select()
        .single();
      updated = retry.data;
      updErr = retry.error;
    }

    if (updErr) {
      console.error('update presensi error:', updErr);
      throw new Error(updErr.message);
    }
    resultData = updated;
  } else {
    // Insert new record
    let { data: inserted, error: insErr } = await sb
      .from('presensi')
      .insert(cleanPayload)
      .select()
      .single();

    if (insErr && String(insErr.message || '').includes('checkin_')) {
      const retry = await sb
        .from('presensi')
        .insert(stripCheckinCols(cleanPayload))
        .select()
        .single();
      inserted = retry.data;
      insErr = retry.error;
    }

    if (insErr && (insErr.code === '23505' || String(insErr.message).includes('presensi_pkey'))) {
      // Sequence gap fallback: query max id and insert with explicit next ID
      const { data: maxRow } = await sb.from('presensi').select('id').order('id', { ascending: false }).limit(1);
      const nextId = (maxRow && maxRow[0]?.id ? maxRow[0].id : 300) + 1;
      let resFallback = await sb
        .from('presensi')
        .insert({ ...cleanPayload, id: nextId })
        .select()
        .single();
      if (resFallback.error && String(resFallback.error.message || '').includes('checkin_')) {
        resFallback = await sb
          .from('presensi')
          .insert({ ...stripCheckinCols(cleanPayload), id: nextId })
          .select()
          .single();
      }
      if (resFallback.error) {
        console.error('insert fallback error:', resFallback.error);
        throw new Error(resFallback.error.message);
      }
      inserted = resFallback.data;
    } else if (insErr) {
      console.error('insert presensi error:', insErr);
      throw new Error(insErr.message);
    }
    resultData = inserted;
  }

  if (resultData) {
    const resolvedNama = (record.nama && record.nama.trim() && record.nama.trim().toLowerCase() !== resultData.nik.toLowerCase())
      ? record.nama.trim()
      : getUserPersonName(resultData.nik, record.nama || resultData.nik);
    return {
      ...resultData,
      nama: resolvedNama,
    };
  }

  return null;
}

/**
 * Fetch roster shifts for a date range (and optionally a specific NIK)
 */
export async function fetchRosterShiftList(
  nik?: string,
  startDate?: string,
  endDate?: string
): Promise<RosterShiftRecord[]> {
  try {
    const PAGE_SIZE = 1000;
    const MAX_PAGES = 10; // Up to 10,000 rows across pages
    const allRows: RosterShiftRecord[] = [];

    for (let page = 0; page < MAX_PAGES; page++) {
      let query = `select=*&order=tanggal.desc,id.desc&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
      if (nik) {
        query += `&nik=eq.${encodeURIComponent(nik)}`;
      }
      if (startDate) {
        query += `&tanggal=gte.${encodeURIComponent(startDate)}`;
      }
      if (endDate) {
        query += `&tanggal=lte.${encodeURIComponent(endDate)}`;
      }
      const batch = await supabaseFetch<RosterShiftRecord[]>('roster_shift', 'GET', null, query);
      if (!batch || batch.length === 0) break;
      allRows.push(...batch);
      if (batch.length < PAGE_SIZE) break;
    }

    // Deduplicate by (nik, tanggal) keeping the newest record (since ordered desc), then sort ascending by tanggal
    const dedupMap = new Map<string, RosterShiftRecord>();
    for (const row of allRows) {
      if (!row.nik || !row.tanggal) continue;
      const key = `${String(row.nik).trim().toUpperCase()}_${String(row.tanggal).trim()}`;
      if (!dedupMap.has(key)) {
        dedupMap.set(key, {
          ...row,
          nik: String(row.nik).trim().toUpperCase(),
          tanggal: String(row.tanggal).trim(),
        });
      }
    }

    return Array.from(dedupMap.values()).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  } catch (err) {
    console.warn('fetchRosterShiftList error:', err);
    return [];
  }
}

let memoryMasterShiftCache: MasterShiftRecord[] | null = null;
let memoryMasterShiftLastFetch = 0;

/**
 * Fetch master shifts (Shift 1, Shift 2, etc.) with in-memory cache
 */
export async function fetchMasterShiftList(forceRefresh = false): Promise<MasterShiftRecord[]> {
  if (
    !forceRefresh &&
    memoryMasterShiftCache &&
    Date.now() - memoryMasterShiftLastFetch < 5 * 60 * 1000
  ) {
    return memoryMasterShiftCache;
  }
  try {
    const data = await supabaseFetch<MasterShiftRecord[]>('master_shift', 'GET', null, 'order=id.asc&limit=100');
    if (Array.isArray(data)) {
      memoryMasterShiftCache = data;
      memoryMasterShiftLastFetch = Date.now();
      return data;
    }
    return [];
  } catch (err) {
    console.warn('fetchMasterShiftList error:', err);
    return memoryMasterShiftCache || [];
  }
}

/**
 * Save or update a single master shift definition
 */
export async function saveMasterShift(record: Partial<MasterShiftRecord>): Promise<MasterShiftRecord> {
  memoryMasterShiftCache = null;
  memoryMasterShiftLastFetch = 0;
  const sb = getSupabaseClient();
  const payload: Record<string, any> = {
    nama_shift: record.nama_shift?.trim(),
    jam_masuk: record.jam_masuk ? String(record.jam_masuk).replace(/\./g, ':') : '08:00',
    jam_pulang: record.jam_pulang ? String(record.jam_pulang).replace(/\./g, ':') : '17:00',
    toleransi: Number(record.toleransi) || 15,
    status: record.status || 'Aktif',
  };

  if (record.id) {
    const { data, error } = await sb
      .from('master_shift')
      .update(payload)
      .eq('id', record.id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  } else {
    const { data, error } = await sb
      .from('master_shift')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  }
}

/**
 * Helper to calculate lateness against scheduled shift time
 */
export function calculateLatenessStatus(
  actualTimeStr?: string | null,
  scheduledTimeStr?: string | null,
  toleranceMinutes = 15
): { status: 'Hadir' | 'Terlambat'; minutesLate: number } {
  if (!actualTimeStr || !scheduledTimeStr) {
    return { status: 'Hadir', minutesLate: 0 };
  }
  const [actH, actM] = actualTimeStr.split(':').map((n) => parseInt(n, 10));
  const [schH, schM] = scheduledTimeStr.split(':').map((n) => parseInt(n, 10));
  if (isNaN(actH) || isNaN(actM) || isNaN(schH) || isNaN(schM)) {
    return { status: 'Hadir', minutesLate: 0 };
  }
  const actTotal = actH * 60 + actM;
  const schTotal = schH * 60 + schM;
  const diff = actTotal - schTotal;
  if (diff > toleranceMinutes) {
    return { status: 'Terlambat', minutesLate: diff };
  }
  return { status: 'Hadir', minutesLate: 0 };
}

/**
 * Save or update a single roster shift schedule & auto-sync presensi lateness calculation
 */
export async function saveRosterShift(record: Partial<RosterShiftRecord>): Promise<RosterShiftRecord> {
  const sb = getSupabaseClient();
  const rawNik = (record.nik || '').trim().toUpperCase();
  const rawTanggal = (record.tanggal || '').trim();
  let cleanShift = (record.shift || 'Shift 1').trim();

  if (!rawNik) throw new Error('NIK karyawan wajib diisi');
  if (!rawTanggal) throw new Error('Tanggal shift wajib diisi');

  // Jika input adalah "Shift 3" atau "3" secara umum, otomatis petakan Senin-Jumat -> Shift 3a (12:00-21:00) dan Sabtu -> Shift 3b (11:00-20:00)
  const rawLower = cleanShift.toLowerCase();
  if (rawLower === 'shift 3' || rawLower === 'shift3' || rawLower === '3') {
    const dt = new Date(rawTanggal);
    const dow = dt.getDay(); // 0 = Minggu, 6 = Sabtu
    if (dow === 6) {
      cleanShift = 'Shift 3b';
    } else if (dow === 0) {
      cleanShift = 'Libur';
    } else {
      cleanShift = 'Shift 3a';
    }
  }

  const sLower = cleanShift.toLowerCase();
  let defaultStart = '08:00';
  let defaultEnd = '17:00';
  if (sLower.includes('shift 2') || sLower === '2') {
    defaultStart = '09:00';
    defaultEnd = '18:00';
  } else if (sLower.includes('3b')) {
    defaultStart = '11:00';
    defaultEnd = '20:00';
  } else if (sLower.includes('3a') || sLower.includes('shift 3') || sLower === '3') {
    defaultStart = '12:00';
    defaultEnd = '21:00';
  } else if (sLower.includes('libur') || sLower.includes('off') || sLower.includes('cuti') || sLower.includes('izin') || sLower.includes('sakit')) {
    defaultStart = '';
    defaultEnd = '';
  }

  // Determine standard shift times if empty or if leftover from previous shift
  let jamMasuk = record.jam_masuk ? String(record.jam_masuk).replace(/\./g, ':').trim() : '';
  let jamPulang = record.jam_pulang ? String(record.jam_pulang).replace(/\./g, ':').trim() : '';

  if (!jamMasuk && !sLower.includes('libur') && !sLower.includes('off') && !sLower.includes('cuti') && !sLower.includes('izin') && !sLower.includes('sakit')) {
    jamMasuk = defaultStart;
  }
  if (!jamPulang && !sLower.includes('libur') && !sLower.includes('off') && !sLower.includes('cuti') && !sLower.includes('izin') && !sLower.includes('sakit')) {
    jamPulang = defaultEnd;
  }

  const cleanPayload: Record<string, any> = {
    nik: rawNik,
    tanggal: rawTanggal,
    shift: cleanShift,
    jam_masuk: jamMasuk || null,
    jam_pulang: jamPulang || null,
    keterangan: record.keterangan ? String(record.keterangan).trim() : null,
  };
  if (record.warehouse_id !== undefined) {
    cleanPayload.warehouse_id = record.warehouse_id ? String(record.warehouse_id).trim() : null;
  }
  if (record.warehouse_ids_extra !== undefined) {
    cleanPayload.warehouse_ids_extra =
      Array.isArray(record.warehouse_ids_extra) && record.warehouse_ids_extra.length > 0
        ? record.warehouse_ids_extra.map((x) => String(x || '').trim()).filter(Boolean)
        : null;
  }
  const stripRosterWhCols = (obj: Record<string, any>) => {
    const copy = { ...obj };
    delete copy.warehouse_id;
    delete copy.warehouse_ids_extra;
    return copy;
  };

  let resultData: any = null;

  if (record.id) {
    // Direct update by ID
    let { data, error } = await sb
      .from('roster_shift')
      .update(cleanPayload)
      .eq('id', record.id)
      .select()
      .single();

    if (error && String(error.message || '').includes('warehouse_id')) {
      const retry = await sb
        .from('roster_shift')
        .update(stripRosterWhCols(cleanPayload))
        .eq('id', record.id)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.error('saveRosterShift update error:', error);
      throw new Error(error.message);
    }
    resultData = data;
  } else {
    // Check if record for (nik, tanggal) already exists
    const { data: existingList } = await sb
      .from('roster_shift')
      .select('id')
      .eq('nik', rawNik)
      .eq('tanggal', rawTanggal)
      .limit(1);

    if (existingList && existingList.length > 0) {
      let { data, error } = await sb
        .from('roster_shift')
        .update(cleanPayload)
        .eq('id', existingList[0].id)
        .select()
        .single();
      if (error && String(error.message || '').includes('warehouse_id')) {
        const retry = await sb
          .from('roster_shift')
          .update(stripRosterWhCols(cleanPayload))
          .eq('id', existingList[0].id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) throw new Error(error.message);
      resultData = data;
    } else {
      let { data: inserted, error: insErr } = await sb
        .from('roster_shift')
        .insert(cleanPayload)
        .select()
        .single();

      if (insErr && String(insErr.message || '').includes('warehouse_id')) {
        const retry = await sb
          .from('roster_shift')
          .insert(stripRosterWhCols(cleanPayload))
          .select()
          .single();
        inserted = retry.data;
        insErr = retry.error;
      }

      if (insErr && (insErr.code === '23505' || String(insErr.message).includes('roster_shift_pkey'))) {
        const { data: maxRow } = await sb.from('roster_shift').select('id').order('id', { ascending: false }).limit(1);
        const nextId = (maxRow && maxRow[0]?.id ? maxRow[0].id : 500) + 1;
        let resFallback = await sb
          .from('roster_shift')
          .insert({ ...cleanPayload, id: nextId })
          .select()
          .single();
        if (resFallback.error && String(resFallback.error.message || '').includes('warehouse_id')) {
          resFallback = await sb
            .from('roster_shift')
            .insert({ ...stripRosterWhCols(cleanPayload), id: nextId })
            .select()
            .single();
        }
        if (resFallback.error) throw new Error(resFallback.error.message);
        inserted = resFallback.data;
      } else if (insErr) {
        throw new Error(insErr.message);
      }
      resultData = inserted;
    }
  }

  // AUTO-SYNC PRESENSI: Update existing attendance record status & lateness for this staff & date
  try {
    const { data: presensiRows } = await sb
      .from('presensi')
      .select('*')
      .eq('nik', rawNik)
      .eq('tanggal', rawTanggal)
      .limit(1);

    if (presensiRows && presensiRows.length > 0) {
      const pRecord = presensiRows[0];
      const isOff = cleanShift.toLowerCase().includes('libur') || cleanShift.toLowerCase().includes('off');
      const isCuti = cleanShift.toLowerCase().includes('cuti') || cleanShift.toLowerCase().includes('izin') || cleanShift.toLowerCase().includes('sakit');

      let newStatus = pRecord.status;
      let newCatatan = pRecord.catatan || '';

      if (isOff) {
        newStatus = 'Libur';
      } else if (isCuti) {
        newStatus = cleanShift.toLowerCase().includes('cuti') ? 'Cuti' : 'Izin';
      } else if (pRecord.jam_masuk) {
        // Recalculate late status against scheduled start time
        let schedStart = jamMasuk || defaultStart || '08:00';
        const calc = calculateLatenessStatus(pRecord.jam_masuk, schedStart, 15);
        newStatus = calc.status;
        
        // Update late note cleanly (strip previous late message)
        const baseNote = (newCatatan || '')
          .replace(/\s*\|\s*Terlambat \d+ mnt[^\n]*/gi, '')
          .replace(/Terlambat \d+ mnt[^\n]*/gi, '')
          .trim();

        if (calc.status === 'Terlambat') {
          newCatatan = baseNote ? `${baseNote} | Terlambat ${calc.minutesLate} mnt (Shift ${cleanShift})` : `Terlambat ${calc.minutesLate} mnt (Shift ${cleanShift})`;
        } else {
          newCatatan = baseNote;
        }
      }

      await sb
        .from('presensi')
        .update({
          shift: cleanShift,
          status: newStatus,
          catatan: newCatatan || null,
        })
        .eq('id', pRecord.id);
    }
  } catch (syncErr) {
    console.warn('Auto-sync presensi lateness on roster shift update warn:', syncErr);
  }

  return resultData as RosterShiftRecord;
}

/**
 * Batch save/import roster shift schedules (CSV Import or multi-staff monthly matrix assignment)
 * Processes in parallel chunks of 15 for fast full-month saving.
 */
export async function batchSaveRosterShifts(
  records: Partial<RosterShiftRecord>[]
): Promise<{ success: number; failed: number; errors: string[]; savedRecords?: RosterShiftRecord[] }> {
  if (!records || records.length === 0) {
    return { success: 0, failed: 0, errors: [], savedRecords: [] };
  }

  const sb = getSupabaseClient();
  let successCount = 0;
  let failCount = 0;
  const errorLogs: string[] = [];
  const savedRecords: RosterShiftRecord[] = [];

  // 1. Normalize & deduplicate incoming records by (nik, tanggal)
  const normalizedMap = new Map<string, Record<string, any>>();
  let minDate = '9999-12-31';
  let maxDate = '0000-01-01';

  for (const record of records) {
    const rawNik = (record.nik || '').trim().toUpperCase();
    const rawTanggal = (record.tanggal || '').trim();
    if (!rawNik || !rawTanggal) {
      failCount++;
      errorLogs.push(`Data tidak lengkap (NIK/Tanggal kosong)`);
      continue;
    }

    if (rawTanggal < minDate) minDate = rawTanggal;
    if (rawTanggal > maxDate) maxDate = rawTanggal;

    let cleanShift = (record.shift || 'Shift 1').trim();
    const rawLower = cleanShift.toLowerCase();
    if (rawLower === 'shift 3' || rawLower === 'shift3' || rawLower === '3') {
      const dt = new Date(rawTanggal);
      const dow = dt.getDay();
      if (dow === 6) cleanShift = 'Shift 3b';
      else if (dow === 0) cleanShift = 'Libur';
      else cleanShift = 'Shift 3a';
    }

    const sLower = cleanShift.toLowerCase();
    let defaultStart = '08:00';
    let defaultEnd = '17:00';
    if (sLower.includes('shift 2') || sLower === '2') {
      defaultStart = '09:00';
      defaultEnd = '18:00';
    } else if (sLower.includes('3b')) {
      defaultStart = '11:00';
      defaultEnd = '20:00';
    } else if (sLower.includes('3a') || sLower.includes('shift 3') || sLower === '3') {
      defaultStart = '12:00';
      defaultEnd = '21:00';
    } else if (
      sLower.includes('libur') ||
      sLower.includes('off') ||
      sLower.includes('cuti') ||
      sLower.includes('izin') ||
      sLower.includes('sakit')
    ) {
      defaultStart = '';
      defaultEnd = '';
    }

    let jamMasuk = record.jam_masuk ? String(record.jam_masuk).replace(/\./g, ':').trim() : '';
    let jamPulang = record.jam_pulang ? String(record.jam_pulang).replace(/\./g, ':').trim() : '';
    const isNonWork =
      sLower.includes('libur') ||
      sLower.includes('off') ||
      sLower.includes('cuti') ||
      sLower.includes('izin') ||
      sLower.includes('sakit');

    if (isNonWork) {
      jamMasuk = '';
      jamPulang = '';
    } else {
      if (!jamMasuk) jamMasuk = defaultStart;
      if (!jamPulang) jamPulang = defaultEnd;
    }

    const key = `${rawNik}_${rawTanggal}`;
    const entry: Record<string, any> = {
      ...(record.id ? { id: record.id } : {}),
      nik: rawNik,
      tanggal: rawTanggal,
      shift: cleanShift,
      jam_masuk: jamMasuk || null,
      jam_pulang: jamPulang || null,
      keterangan: record.keterangan ? String(record.keterangan).trim() : null,
    };
    if (record.warehouse_id !== undefined) {
      entry.warehouse_id = record.warehouse_id ? String(record.warehouse_id).trim() : null;
    }
    if (record.warehouse_ids_extra !== undefined) {
      entry.warehouse_ids_extra =
        Array.isArray(record.warehouse_ids_extra) && record.warehouse_ids_extra.length > 0
          ? record.warehouse_ids_extra.map((x) => String(x || '').trim()).filter(Boolean)
          : null;
    }
    normalizedMap.set(key, entry);
  }

  const normalizedList = Array.from(normalizedMap.values());
  if (normalizedList.length === 0) {
    return { success: 0, failed: failCount, errors: errorLogs, savedRecords: [] };
  }

  try {
    // 2. Fetch existing IDs in [minDate, maxDate] in 1 query (up to 1000 rows per page)
    const existingIdMap = new Map<string, number>();
    const { data: existingRows } = await sb
      .from('roster_shift')
      .select('id,nik,tanggal')
      .gte('tanggal', minDate)
      .lte('tanggal', maxDate)
      .order('id', { ascending: false })
      .limit(1000);

    if (existingRows) {
      for (const row of existingRows) {
        const k = `${String(row.nik || '').trim().toUpperCase()}_${String(row.tanggal || '').trim()}`;
        if (!existingIdMap.has(k) && row.id) {
          existingIdMap.set(k, row.id);
        }
      }
    }

    // 3. Query current max(id) ONCE so new inserts get strictly sequential unique IDs (zero collision on roster_shift_pkey)
    const { data: maxRow } = await sb
      .from('roster_shift')
      .select('id')
      .order('id', { ascending: false })
      .limit(1);
    let nextId = (maxRow && maxRow[0]?.id ? Number(maxRow[0].id) : 1000) + 1;

    const upsertPayloads: Record<string, any>[] = normalizedList.map((item) => {
      const k = `${item.nik}_${item.tanggal}`;
      const resolvedId = item.id || existingIdMap.get(k) || nextId++;
      return {
        ...item,
        id: resolvedId,
      };
    });

    // 4. Bulk upsert in chunks of 150 rows (auto-fallback if warehouse_id column not migrated yet)
    const BULK_CHUNK_SIZE = 150;
    let stripWhInBatch = false;
    for (let i = 0; i < upsertPayloads.length; i += BULK_CHUNK_SIZE) {
      const rawChunk = upsertPayloads.slice(i, i + BULK_CHUNK_SIZE);
      const chunk = stripWhInBatch
        ? rawChunk.map((item) => {
            const c = { ...item };
            delete c.warehouse_id;
            delete c.warehouse_ids_extra;
            return c;
          })
        : rawChunk;
      let { data: upsertedData, error: upsertErr } = await sb
        .from('roster_shift')
        .upsert(chunk, { onConflict: 'id' })
        .select();

      if (upsertErr && String(upsertErr.message || '').includes('warehouse_id') && !stripWhInBatch) {
        stripWhInBatch = true;
        const cleanChunk = rawChunk.map((item) => {
          const c = { ...item };
          delete c.warehouse_id;
          delete c.warehouse_ids_extra;
          return c;
        });
        const retry = await sb
          .from('roster_shift')
          .upsert(cleanChunk, { onConflict: 'id' })
          .select();
        upsertedData = retry.data;
        upsertErr = retry.error;
      }

      if (!upsertErr && upsertedData) {
        successCount += upsertedData.length;
        savedRecords.push(...(upsertedData as RosterShiftRecord[]));
      } else {
        // Sequential fallback if a chunk encounters any constraint error
        for (const singleItem of chunk) {
          try {
            const saved = await saveRosterShift(singleItem);
            successCount++;
            if (saved) savedRecords.push(saved);
          } catch (singleErr: any) {
            failCount++;
            errorLogs.push(
              `${singleItem.nik} (${singleItem.tanggal}): ${singleErr?.message || String(singleErr)}`
            );
          }
        }
      }
    }

    // 5. Auto-sync existing presensi records in [minDate, maxDate] in 1 batch query
    try {
      const { data: presensiRows } = await sb
        .from('presensi')
        .select('*')
        .gte('tanggal', minDate)
        .lte('tanggal', maxDate)
        .limit(1000);

      if (presensiRows && presensiRows.length > 0) {
        const presensiUpdates = presensiRows
          .map((pRecord: any) => {
            const k = `${String(pRecord.nik || '').trim().toUpperCase()}_${String(pRecord.tanggal || '').trim()}`;
            const sched = normalizedMap.get(k);
            if (!sched) return null;

            const cleanShift = String(sched.shift || 'Shift 1');
            const sLower = cleanShift.toLowerCase();
            const isOff = sLower.includes('libur') || sLower.includes('off');
            const isCuti = sLower.includes('cuti') || sLower.includes('izin') || sLower.includes('sakit');

            let newStatus = pRecord.status;
            let newCatatan = pRecord.catatan || '';

            if (isOff) {
              newStatus = 'Libur';
            } else if (isCuti) {
              newStatus = sLower.includes('cuti') ? 'Cuti' : 'Izin';
            } else if (pRecord.jam_masuk) {
              const schedStart = sched.jam_masuk || '08:00';
              const calc = calculateLatenessStatus(pRecord.jam_masuk, schedStart, 15);
              newStatus = calc.status;
              const baseNote = (newCatatan || '')
                .replace(/\s*\|\s*Terlambat \d+ mnt[^\n]*/gi, '')
                .replace(/Terlambat \d+ mnt[^\n]*/gi, '')
                .trim();
              if (calc.status === 'Terlambat') {
                newCatatan = baseNote
                  ? `${baseNote} | Terlambat ${calc.minutesLate} mnt (Shift ${cleanShift})`
                  : `Terlambat ${calc.minutesLate} mnt (Shift ${cleanShift})`;
              } else {
                newCatatan = baseNote;
              }
            }

            return {
              id: pRecord.id,
              shift: cleanShift,
              status: newStatus,
              catatan: newCatatan || null,
            };
          })
          .filter(Boolean) as Array<{ id: number; shift: string; status: string; catatan: string | null }>;

        for (let i = 0; i < presensiUpdates.length; i += 20) {
          const pChunk = presensiUpdates.slice(i, i + 20);
          await Promise.all(
            pChunk.map((u) =>
              sb
                .from('presensi')
                .update({ shift: u.shift, status: u.status, catatan: u.catatan })
                .eq('id', u.id)
            )
          );
        }
      }
    } catch (syncErr) {
      console.warn('Batch auto-sync presensi warn:', syncErr);
    }
  } catch (err: any) {
    console.error('batchSaveRosterShifts fatal error:', err);
    throw err;
  }

  return {
    success: successCount,
    failed: failCount,
    errors: errorLogs,
    savedRecords,
  };
}

/**
 * Delete a roster shift entry by ID
 */
export async function deleteRosterShift(id: number): Promise<boolean> {
  const sb = getSupabaseClient();
  const { error } = await sb
    .from('roster_shift')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('deleteRosterShift error:', error);
    throw new Error(error.message);
  }
  return true;
}

/**
 * Fetch lembur records (optionally filtered by NIK and date range)
 */
export async function fetchLemburRecords(
  nik?: string,
  startDate?: string,
  endDate?: string
): Promise<LemburRecord[]> {
  try {
    let query = 'select=*&order=tanggal.desc,created_at.desc&limit=500';
    if (nik) {
      query += `&nik=eq.${encodeURIComponent(nik)}`;
    }
    if (startDate) {
      query += `&tanggal=gte.${encodeURIComponent(startDate)}`;
    }
    if (endDate) {
      query += `&tanggal=lte.${encodeURIComponent(endDate)}`;
    }
    const data = await supabaseFetch<LemburRecord[]>('lembur', 'GET', null, query);
    return data || [];
  } catch (err) {
    console.warn('fetchLemburRecords error:', err);
    return [];
  }
}

/**
 * Submit new lembur request (dengan guardrail anti-duplikat, anti-bentrok jam kerja, anti-hari cuti, & sinkronisasi nominal otomatis)
 */
export async function submitLemburRecord(record: Partial<LemburRecord>): Promise<LemburRecord> {
  const sb = getSupabaseClient();
  const id = record.id || `LMB-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const payload: Partial<LemburRecord> = { ...record, id };
  if (payload.jam_mulai) {
    payload.jam_mulai = payload.jam_mulai.replace(/\./g, ':');
  }
  if (payload.jam_selesai) {
    payload.jam_selesai = payload.jam_selesai.replace(/\./g, ':');
  }

  // Validasi lapisan service (query ketat 1 karyawan + 1 tanggal, hanya dieksekusi saat submit)
  if (payload.nik && payload.tanggal && payload.jam_mulai && payload.jam_selesai) {
    const [{ validateLemburSubmission }, { fetchPublishedPayslipIndex }] = await Promise.all([
      import('../utils/hrValidationUtils'),
      import('./hrPayslipService'),
    ]);
    const cleanNik = payload.nik.trim();
    const cleanDate = payload.tanggal.trim();
    const [existingSameDay, rosterRows, cutiRows, masterShiftRows, payslipIdx] = await Promise.all([
      sb
        .from('lembur')
        .select('id,nik,tanggal,jam_mulai,jam_selesai,durasi_jam,status')
        .eq('nik', cleanNik)
        .eq('tanggal', cleanDate)
        .limit(20)
        .then((r) => (r.data || []) as LemburRecord[]),
      sb
        .from('roster_shift')
        .select('id,nik,tanggal,shift,jam_masuk,jam_pulang')
        .eq('nik', cleanNik)
        .eq('tanggal', cleanDate)
        .limit(2)
        .then((r) => (r.data || []) as RosterShiftRecord[]),
      sb
        .from('perijinan_cuti')
        .select('id,nik,jenis,tgl_mulai,tgl_selesai,status')
        .eq('nik', cleanNik)
        .lte('tgl_mulai', cleanDate)
        .gte('tgl_selesai', cleanDate)
        .limit(10)
        .then((r) => (r.data || []) as PerijinanCutiRecord[]),
      sb
        .from('master_shift')
        .select('id,nama_shift,jam_masuk,jam_pulang')
        .limit(20)
        .then((r) => (r.data || []) as MasterShiftRecord[]),
      fetchPublishedPayslipIndex().catch(() => ({ periods: {} })),
    ]);

    const validation = validateLemburSubmission({
      nik: cleanNik,
      tanggal: cleanDate,
      jamMulai: payload.jam_mulai,
      jamSelesai: payload.jam_selesai,
      existingLemburList: existingSameDay,
      existingCutiList: cutiRows,
      roster: rosterRows[0] || null,
      masterShifts: masterShiftRows,
      deskripsi: payload.deskripsi,
      publishedPeriods: payslipIdx?.periods || {},
    });

    if (!validation.valid) {
      const firstErr = validation.errors[0];
      throw new Error(
        `${firstErr.title}: ${firstErr.message}${firstErr.suggestion ? ` ${firstErr.suggestion}` : ''}`
      );
    }

    const rate = Number(payload.rate_lembur) || 10000;
    const durasi = validation.computedDurationHours;
    payload.durasi_jam = durasi;
    payload.rate_lembur = rate;
    payload.total_lembur = Math.round(durasi * rate);
  }

  const { data, error } = await sb
    .from('lembur')
    .insert(payload)
    .select()
    .single();

  if (error) {
    throw new Error(error.message);
  }
  if (data) {
    globalRealtimeStore.broadcastEvent('new_hr_request', { sourceTable: 'lembur', record: data }).catch(() => {});
  }
  return data;
}

/**
 * Update lembur status (Admin approval / Reset)
 */
export async function updateLemburStatus(
  id: string,
  status: 'Disetujui' | 'Ditolak' | 'Diajukan',
  approvedBy: string,
  catatan?: string
): Promise<void> {
  const sb = getSupabaseClient();
  const { error } = await sb
    .from('lembur')
    .update({
      status,
      approved_by: status === 'Diajukan' ? null : approvedBy,
      approved_at: status === 'Diajukan' ? null : new Date().toISOString(),
      catatan: catatan !== undefined ? catatan : '',
    })
    .eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
  recordActivity({
    module: 'hr',
    subModule: 'lembur',
    action: 'approve',
    severity: status === 'Disetujui' ? 'warning' : 'info',
    visibilityScope: 'hr_sensitive',
    entityType: 'lembur',
    entityId: id,
    stageTo: status,
    summary: `Status lembur ${id} → ${status}`,
    changes: { status: ['(sebelumnya)', status], catatan: ['', catatan || ''] },
    actorOverride: approvedBy ? { username: approvedBy, name: approvedBy } : undefined,
  });
}

/**
 * Edit data pengajuan lembur (selalu menyinkronkan total_lembur = durasi_jam × rate_lembur agar tidak mismatch)
 */
export async function updateLemburRecord(
  id: string,
  data: Partial<LemburRecord>
): Promise<void> {
  const sb = getSupabaseClient();
  const patch: Partial<LemburRecord> = { ...data };
  if (patch.jam_mulai) patch.jam_mulai = patch.jam_mulai.replace(/\./g, ':');
  if (patch.jam_selesai) patch.jam_selesai = patch.jam_selesai.replace(/\./g, ':');

  if (patch.durasi_jam !== undefined && patch.total_lembur === undefined) {
    let rate = Number(patch.rate_lembur) || 0;
    if (rate <= 0) {
      const { data: existing } = await sb
        .from('lembur')
        .select('rate_lembur')
        .eq('id', id)
        .maybeSingle();
      rate = Number(existing?.rate_lembur) || 10000;
    }
    patch.total_lembur = Math.round(Number(patch.durasi_jam) * rate);
  }

  const { error } = await sb
    .from('lembur')
    .update(patch)
    .eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Hapus data pengajuan lembur
 */
export async function deleteLemburRecord(id: string): Promise<void> {
  const sb = getSupabaseClient();
  const { error } = await sb
    .from('lembur')
    .delete()
    .eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
  recordActivity({
    module: 'hr',
    subModule: 'lembur',
    action: 'delete',
    severity: 'critical',
    visibilityScope: 'hr_sensitive',
    entityType: 'lembur',
    entityId: id,
    summary: `Hapus pengajuan lembur ${id}`,
  });
}

/**
 * Fetch cuti records (optionally filtered by NIK and date range)
 */
export async function fetchCutiRecords(
  nik?: string,
  startDate?: string,
  endDate?: string
): Promise<PerijinanCutiRecord[]> {
  try {
    let query = 'select=*&order=tgl_mulai.desc,created_at.desc&limit=500';
    if (nik) {
      query += `&nik=eq.${encodeURIComponent(nik)}`;
    }
    if (startDate) {
      query += `&tgl_selesai=gte.${encodeURIComponent(startDate)}`;
    }
    if (endDate) {
      query += `&tgl_mulai=lte.${encodeURIComponent(endDate)}`;
    }
    const data = await supabaseFetch<PerijinanCutiRecord[]>('perijinan_cuti', 'GET', null, query);
    return data || [];
  } catch (err) {
    console.warn('fetchCutiRecords error:', err);
    return [];
  }
}

/**
 * Submit new cuti / ijin request (dengan guardrail tanggal terbalik, cuti ganda/bentrok, & konflik lembur aktif)
 */
export async function submitCutiRecord(record: Partial<PerijinanCutiRecord>): Promise<PerijinanCutiRecord> {
  const sb = getSupabaseClient();
  const id = record.id || `CTI-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const payload: Partial<PerijinanCutiRecord> = { ...record, id };

  if (payload.nik && payload.tgl_mulai) {
    const [{ validateCutiSubmission }, { fetchPublishedPayslipIndex }] = await Promise.all([
      import('../utils/hrValidationUtils'),
      import('./hrPayslipService'),
    ]);
    const cleanNik = payload.nik.trim();
    const start = payload.tgl_mulai.trim();
    const end = (payload.tgl_selesai || start).trim();
    const [existingCutis, existingLemburs, payslipIdx] = await Promise.all([
      sb
        .from('perijinan_cuti')
        .select('id,nik,jenis,tgl_mulai,tgl_selesai,status')
        .eq('nik', cleanNik)
        .lte('tgl_mulai', end)
        .gte('tgl_selesai', start)
        .limit(20)
        .then((r) => (r.data || []) as PerijinanCutiRecord[]),
      sb
        .from('lembur')
        .select('id,nik,tanggal,jam_mulai,jam_selesai,status')
        .eq('nik', cleanNik)
        .gte('tanggal', start)
        .lte('tanggal', end)
        .limit(20)
        .then((r) => (r.data || []) as LemburRecord[]),
      fetchPublishedPayslipIndex().catch(() => ({ periods: {} })),
    ]);

    const check = validateCutiSubmission({
      nik: cleanNik,
      jenis: payload.jenis || 'Cuti Tahunan',
      tglMulai: start,
      tglSelesai: end,
      existingCutiList: existingCutis,
      existingLemburList: existingLemburs,
      publishedPeriods: payslipIdx?.periods || {},
    });
    if (!check.valid) {
      const firstErr = check.errors[0];
      throw new Error(
        `${firstErr.title}: ${firstErr.message}${firstErr.suggestion ? ` ${firstErr.suggestion}` : ''}`
      );
    }
  }

  const { data, error } = await sb
    .from('perijinan_cuti')
    .insert(payload)
    .select()
    .single();

  if (error) {
    throw new Error(error.message);
  }
  if (data) {
    globalRealtimeStore.broadcastEvent('new_hr_request', { sourceTable: 'perijinan_cuti', record: data }).catch(() => {});
  }
  return data;
}

/**
 * Update cuti status (Admin approval / Reset)
 */
export async function updateCutiStatus(
  id: string,
  status: 'Disetujui' | 'Ditolak' | 'Diajukan',
  approvedBy: string,
  catatan?: string
): Promise<void> {
  const sb = getSupabaseClient();
  const { error } = await sb
    .from('perijinan_cuti')
    .update({
      status,
      approved_by: status === 'Diajukan' ? null : approvedBy,
      approved_at: status === 'Diajukan' ? null : new Date().toISOString(),
      catatan: catatan !== undefined ? catatan : '',
    })
    .eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
  recordActivity({
    module: 'hr',
    subModule: 'cuti',
    action: 'approve',
    severity: status === 'Disetujui' ? 'warning' : 'info',
    visibilityScope: 'hr_sensitive',
    entityType: 'perijinan_cuti',
    entityId: id,
    stageTo: status,
    summary: `Status izin/cuti ${id} → ${status}`,
    changes: { status: ['(sebelumnya)', status], catatan: ['', catatan || ''] },
    actorOverride: approvedBy ? { username: approvedBy, name: approvedBy } : undefined,
  });
}

/**
 * Edit data pengajuan cuti
 */
export async function updateCutiRecord(
  id: string,
  data: Partial<PerijinanCutiRecord>
): Promise<void> {
  const sb = getSupabaseClient();
  const { error } = await sb
    .from('perijinan_cuti')
    .update(data)
    .eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Hapus permanen data pengajuan cuti
 */
export async function deleteCutiRecord(id: string): Promise<void> {
  try {
    await supabaseFetch('perijinan_cuti', 'DELETE', undefined, `id=eq.${encodeURIComponent(id)}`);
    recordActivity({
      module: 'hr',
      subModule: 'cuti',
      action: 'delete',
      severity: 'critical',
      visibilityScope: 'hr_sensitive',
      entityType: 'perijinan_cuti',
      entityId: id,
      summary: `Hapus pengajuan izin/cuti ${id}`,
    });
    return;
  } catch (restErr) {
    console.warn('REST deleteCutiRecord fallback to SDK:', restErr);
  }

  const sb = getSupabaseClient();
  const { error } = await sb
    .from('perijinan_cuti')
    .delete()
    .eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Batalkan cuti yang sudah disetujui (Cancel Cuti)
 * Mengubah status menjadi "Dibatalkan" dan mengembalikan jadwal kerja di roster_shift
 */
export async function cancelCutiRecord(
  cuti: PerijinanCutiRecord,
  cancelledBy: string,
  alasanBatal?: string
): Promise<void> {
  const updatePayload = {
    status: 'Dibatalkan',
    approved_by: cancelledBy,
    approved_at: new Date().toISOString(),
    catatan: alasanBatal ? `[DIBATALKAN] ${alasanBatal}` : `[DIBATALKAN] Dibatalkan oleh ${cancelledBy}`,
  };

  try {
    await supabaseFetch('perijinan_cuti', 'PATCH', updatePayload, `id=eq.${encodeURIComponent(cuti.id)}`);
  } catch (e) {
    const sb = getSupabaseClient();
    const { error } = await sb
      .from('perijinan_cuti')
      .update(updatePayload)
      .eq('id', cuti.id);
    if (error) throw new Error(error.message);
  }

  // Pulihkan jadwal kerja di roster shift
  await removeRosterShiftForCuti(cuti);
}

// ============================================================================
// IZIN PULANG AWAL SERVICES (EARLY CHECKOUT)
// ============================================================================

const LOCAL_STORAGE_IZIN_PULANG_KEY = 'wms_local_izin_pulang_awal';
let resolvedIzinPulangTable: 'izin_pulang_cepat' | 'izin_pulang_awal' | 'none' = 'izin_pulang_cepat';

/**
 * Fetch Izin Pulang Awal list (uses izin_pulang_cepat table or localStorage without repeated 404s)
 */
export async function fetchIzinPulangAwalList(
  nik?: string,
  tanggal?: string,
  startDate?: string,
  endDate?: string
): Promise<IzinPulangAwalRecord[]> {
  if (resolvedIzinPulangTable !== 'none') {
    try {
      let query = 'select=*&order=tanggal.desc,created_at.desc&limit=500';
      if (nik) {
        query += `&nik=eq.${encodeURIComponent(nik)}`;
      }
      if (tanggal) {
        query += `&tanggal=eq.${encodeURIComponent(tanggal)}`;
      }
      if (startDate) {
        query += `&tanggal=gte.${encodeURIComponent(startDate)}`;
      }
      if (endDate) {
        query += `&tanggal=lte.${encodeURIComponent(endDate)}`;
      }
      const data = await supabaseFetch<IzinPulangAwalRecord[]>(resolvedIzinPulangTable, 'GET', null, query);
      if (data && Array.isArray(data)) {
        if (!nik && !tanggal && !startDate && !endDate) {
          try {
            localStorage.setItem(LOCAL_STORAGE_IZIN_PULANG_KEY, JSON.stringify(data));
          } catch {}
        }
        return data;
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (msg.includes('PGRST205') || msg.includes('404')) {
        resolvedIzinPulangTable = 'none';
      }
    }
  }

  // Fallback localStorage
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_IZIN_PULANG_KEY);
    if (raw) {
      let list: IzinPulangAwalRecord[] = JSON.parse(raw);
      if (nik) {
        list = list.filter((item) => (item.nik || '').toUpperCase() === nik.toUpperCase());
      }
      if (tanggal) {
        list = list.filter((item) => item.tanggal === tanggal);
      }
      if (startDate) {
        list = list.filter((item) => item.tanggal >= startDate);
      }
      if (endDate) {
        list = list.filter((item) => item.tanggal <= endDate);
      }
      return list;
    }
  } catch {}

  return [];
}

/**
 * Submit new Izin Pulang Awal request
 */
export async function submitIzinPulangAwalRecord(
  record: Partial<IzinPulangAwalRecord>
): Promise<IzinPulangAwalRecord> {
  const sb = getSupabaseClient();
  const id = record.id || `IPA-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const payload: IzinPulangAwalRecord = {
    id,
    nik: (record.nik || '').trim().toUpperCase(),
    nama: (record.nama || '').trim(),
    divisi: record.divisi || 'Warehouse',
    tanggal: record.tanggal || new Date().toISOString().slice(0, 10),
    jam_pulang_rencana: record.jam_pulang_rencana ? record.jam_pulang_rencana.replace(/\./g, ':') : '14:00',
    jam_pulang_standar: record.jam_pulang_standar || '17:00',
    shift: record.shift || 'Shift 1',
    alasan: record.alasan || '',
    status: record.status || 'Diajukan',
    approved_by: record.approved_by || null,
    approved_at: record.approved_at || null,
    catatan: record.catatan || null,
    created_at: record.created_at || new Date().toISOString(),
  };

  if (resolvedIzinPulangTable !== 'none') {
    try {
      const { data, error } = await sb
        .from(resolvedIzinPulangTable)
        .insert(payload)
        .select()
        .single();

      if (!error && data) {
        const existing = await fetchIzinPulangAwalList();
        const updated = [data, ...existing.filter((item) => item.id !== data.id)];
        try {
          localStorage.setItem(LOCAL_STORAGE_IZIN_PULANG_KEY, JSON.stringify(updated));
        } catch {}
        globalRealtimeStore.broadcastEvent('new_hr_request', { sourceTable: 'izin_pulang_cepat', record: data }).catch(() => {});
        return data;
      }
    } catch {}
  }

  // Fallback save to localStorage
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_IZIN_PULANG_KEY);
    const list: IzinPulangAwalRecord[] = raw ? JSON.parse(raw) : [];
    list.unshift(payload);
    localStorage.setItem(LOCAL_STORAGE_IZIN_PULANG_KEY, JSON.stringify(list));
  } catch {}

  return payload;
}

/**
 * Update Izin Pulang Awal status (Approval)
 */
export async function updateIzinPulangAwalStatus(
  id: string,
  status: 'Disetujui' | 'Ditolak' | 'Diajukan',
  approvedBy: string,
  catatan?: string
): Promise<void> {
  const sb = getSupabaseClient();
  const nowIso = new Date().toISOString();
  if (resolvedIzinPulangTable !== 'none') {
    try {
      await sb
        .from(resolvedIzinPulangTable)
        .update({
          status,
          approved_by: status === 'Diajukan' ? null : approvedBy,
          approved_at: status === 'Diajukan' ? null : nowIso,
          catatan: catatan !== undefined ? catatan : '',
        })
        .eq('id', id);
    } catch {}
  }

  // Update local storage
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_IZIN_PULANG_KEY);
    if (raw) {
      const list: IzinPulangAwalRecord[] = JSON.parse(raw);
      const updated = list.map((item) =>
        item.id === id
          ? {
              ...item,
              status,
              approved_by: status === 'Diajukan' ? undefined : approvedBy,
              approved_at: status === 'Diajukan' ? undefined : nowIso,
              catatan: catatan !== undefined ? catatan : item.catatan,
            }
          : item
      );
      localStorage.setItem(LOCAL_STORAGE_IZIN_PULANG_KEY, JSON.stringify(updated));
    }
  } catch {}
}

/**
 * Hapus record izin pulang awal
 */
export async function deleteIzinPulangAwalRecord(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (resolvedIzinPulangTable !== 'none') {
    try {
      await sb.from(resolvedIzinPulangTable).delete().eq('id', id);
    } catch {}
  }
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_IZIN_PULANG_KEY);
    if (raw) {
      const list: IzinPulangAwalRecord[] = JSON.parse(raw);
      const updated = list.filter((item) => item.id !== id);
      localStorage.setItem(LOCAL_STORAGE_IZIN_PULANG_KEY, JSON.stringify(updated));
    }
  } catch {}
}

// ============================================================================
// TUKAR SHIFT SERVICES (SHIFT EXCHANGE WITH AUTOMATIC ROSTER SWAP)
// ============================================================================

const LOCAL_STORAGE_TUKAR_SHIFT_KEY = 'wms_local_tukar_shift';
let isTukarShiftTableAvailable = true;

/**
 * Fetch Tukar Shift records (remembers 404 so it doesn't spam failed network calls)
 */
export async function fetchTukarShiftList(nik?: string): Promise<TukarShiftRecord[]> {
  if (isTukarShiftTableAvailable) {
    try {
      let query = 'select=*&order=created_at.desc&limit=500';
      if (nik) {
        query += `&or=(pemohon_nik.eq.${encodeURIComponent(nik)},target_nik.eq.${encodeURIComponent(nik)})`;
      }
      const data = await supabaseFetch<TukarShiftRecord[]>('pengajuan_tukar_shift', 'GET', null, query);
      if (data && Array.isArray(data)) {
        if (!nik) {
          try {
            localStorage.setItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY, JSON.stringify(data));
          } catch {}
        }
        return data;
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (msg.includes('PGRST205') || msg.includes('404')) {
        isTukarShiftTableAvailable = false;
      }
    }
  }

  // Fallback localStorage
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY);
    if (raw) {
      let list: TukarShiftRecord[] = JSON.parse(raw);
      if (nik) {
        const uNik = nik.toUpperCase();
        list = list.filter(
          (item) =>
            (item.pemohon_nik || '').toUpperCase() === uNik ||
            (item.target_nik || '').toUpperCase() === uNik
        );
      }
      return list;
    }
  } catch {}

  return [];
}

/**
 * Submit new Tukar Shift request
 */
export async function submitTukarShiftRecord(
  record: Partial<TukarShiftRecord>
): Promise<TukarShiftRecord> {
  const sb = getSupabaseClient();
  const id = record.id || `TSH-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const payload: TukarShiftRecord = {
    id,
    pemohon_nik: (record.pemohon_nik || '').trim().toUpperCase(),
    pemohon_nama: (record.pemohon_nama || '').trim(),
    pemohon_tanggal: record.pemohon_tanggal || new Date().toISOString().slice(0, 10),
    pemohon_shift_asal: record.pemohon_shift_asal || 'Shift 1',
    target_nik: (record.target_nik || '').trim().toUpperCase(),
    target_nama: (record.target_nama || '').trim(),
    target_tanggal: record.target_tanggal || new Date().toISOString().slice(0, 10),
    target_shift_asal: record.target_shift_asal || 'Shift 2',
    alasan: record.alasan || '',
    status: record.status || 'Diajukan',
    approved_by: record.approved_by || null,
    approved_at: record.approved_at || null,
    catatan: record.catatan || null,
    created_at: record.created_at || new Date().toISOString(),
  };

  if (isTukarShiftTableAvailable) {
    try {
      const { data, error } = await sb
        .from('pengajuan_tukar_shift')
        .insert(payload)
        .select()
        .single();

      if (!error && data) {
        const existing = await fetchTukarShiftList();
        const updated = [data, ...existing.filter((item) => item.id !== data.id)];
        try {
          localStorage.setItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY, JSON.stringify(updated));
        } catch {}
        return data;
      }
    } catch {}
  }

  // Fallback save to localStorage
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY);
    const list: TukarShiftRecord[] = raw ? JSON.parse(raw) : [];
    list.unshift(payload);
    localStorage.setItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY, JSON.stringify(list));
  } catch {}

  return payload;
}

/**
 * Update Tukar Shift status.
 * WHEN APPROVED: Automatically swaps the roster shift schedules for both employees in database!
 */
export async function deleteTukarShiftRecord(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (isTukarShiftTableAvailable) {
    try {
      await sb.from('pengajuan_tukar_shift').delete().eq('id', id);
    } catch {}
  }
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY);
    if (raw) {
      const list: TukarShiftRecord[] = JSON.parse(raw);
      const updated = list.filter((r) => r.id !== id);
      localStorage.setItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY, JSON.stringify(updated));
    }
  } catch {}
}

export async function updateTukarShiftStatus(
  item: TukarShiftRecord,
  status: 'Disetujui' | 'Ditolak' | 'Diajukan',
  approvedBy: string,
  catatan?: string
): Promise<void> {
  const sb = getSupabaseClient();
  const nowIso = new Date().toISOString();

  // 1. Update request status
  if (isTukarShiftTableAvailable) {
    try {
      await sb
        .from('pengajuan_tukar_shift')
        .update({
          status,
          approved_by: approvedBy,
          approved_at: nowIso,
          catatan: catatan || '',
        })
        .eq('id', item.id);
    } catch {}
  }

  // 2. IF APPROVED: AUTO-SWAP ROSTER SHIFTS FOR BOTH EMPLOYEES!
  if (status === 'Disetujui') {
    try {
      await saveRosterShift({
        nik: item.pemohon_nik,
        tanggal: item.pemohon_tanggal,
        shift: item.target_shift_asal,
        keterangan: `Tukar Shift dgn ${item.target_nama} (Approved by ${approvedBy})`,
      });

      await saveRosterShift({
        nik: item.target_nik,
        tanggal: item.target_tanggal,
        shift: item.pemohon_shift_asal,
        keterangan: `Tukar Shift dgn ${item.pemohon_nama} (Approved by ${approvedBy})`,
      });
    } catch (swapErr) {
      console.error('Error auto-swapping roster shift records:', swapErr);
      throw new Error('Pengajuan disetujui, namun gagal memperbarui jadwal shift: ' + String(swapErr));
    }
  }

  // Update local storage
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY);
    if (raw) {
      const list: TukarShiftRecord[] = JSON.parse(raw);
      const updated = list.map((r) =>
        r.id === item.id
          ? { ...r, status, approved_by: approvedBy, approved_at: nowIso, catatan: catatan || r.catatan }
          : r
      );
      localStorage.setItem(LOCAL_STORAGE_TUKAR_SHIFT_KEY, JSON.stringify(updated));
    }
  } catch {}
}

let memoryKaryawanDirectoryCache: KaryawanRecord[] | null = null;
let memoryKaryawanDirectoryLastFetch = 0;
let memoryKaryawanDirectoryInFlight: Promise<KaryawanRecord[]> | null = null;
let memoryKaryawanPayrollCache: KaryawanRecord[] | null = null;
let memoryKaryawanPayrollLastFetch = 0;
let memoryKaryawanPayrollInFlight: Promise<KaryawanRecord[]> | null = null;

// Direktori umum: BEBAS password & nominal gaji (zero-leak ke role non-payroll)
const KARYAWAN_DIRECTORY_COLUMNS =
  'nik,nama,divisi,jabatan,status_aktif,warehouse_ids,username,role,email,no_hp,tgl_lahir,tgl_bergabung,tgl_keluar,alamat,hobi,kontak_darurat,created_at,updated_at';
const KARYAWAN_DIRECTORY_LEGACY_COLUMNS =
  'nik,nama,divisi,username,role,email,no_hp,tgl_lahir,tgl_bergabung,alamat,hobi,kontak_darurat,created_at,updated_at';

// Payroll master: hanya dipanggil modul Rekap & Gaji / user berizin `action_hr_view_salary`
const KARYAWAN_PAYROLL_COLUMNS =
  'nik,nama,divisi,jabatan,status_aktif,warehouse_ids,tgl_bergabung,tgl_keluar,gaji_pokok,tunjangan,rate_lembur,saldo_kasbon';
const KARYAWAN_PAYROLL_LEGACY_COLUMNS =
  'nik,nama,divisi,tgl_bergabung,gaji_pokok,tunjangan,rate_lembur,saldo_kasbon';

export function invalidateKaryawanDirectoryCache(): void {
  memoryKaryawanDirectoryCache = null;
  memoryKaryawanDirectoryLastFetch = 0;
  memoryKaryawanDirectoryInFlight = null;
  memoryKaryawanPayrollCache = null;
  memoryKaryawanPayrollLastFetch = 0;
  memoryKaryawanPayrollInFlight = null;
}

/**
 * Fetch all karyawan directory (excludes Base64 foto, password & salary columns; caches 60s)
 */
export async function fetchKaryawanDirectory(forceRefresh = false): Promise<KaryawanRecord[]> {
  if (
    !forceRefresh &&
    memoryKaryawanDirectoryCache &&
    Date.now() - memoryKaryawanDirectoryLastFetch < 60 * 1000
  ) {
    return memoryKaryawanDirectoryCache;
  }

  if (!forceRefresh && memoryKaryawanDirectoryInFlight) {
    return memoryKaryawanDirectoryInFlight;
  }

  const fetchPromise = (async (): Promise<KaryawanRecord[]> => {
    try {
      let data: KaryawanRecord[] | null = null;
      try {
        data = await supabaseFetch<KaryawanRecord[]>(
          'karyawan',
          'GET',
          null,
          `select=${KARYAWAN_DIRECTORY_COLUMNS}&order=nik.asc&limit=1000`
        );
      } catch (colErr: any) {
        console.warn('fetchKaryawanDirectory extended columns fallback:', colErr?.message);
        data = await supabaseFetch<KaryawanRecord[]>(
          'karyawan',
          'GET',
          null,
          `select=${KARYAWAN_DIRECTORY_LEGACY_COLUMNS}&order=nik.asc&limit=1000`
        );
      }
      if (data && Array.isArray(data)) {
        const normalized = data.map((row) => ({
          ...row,
          status_aktif: row.status_aktif !== false,
          warehouse_ids:
            Array.isArray(row.warehouse_ids) && row.warehouse_ids.length > 0
              ? row.warehouse_ids
              : ['gudang_1'],
        }));
        registerUserNames(normalized);
        memoryKaryawanDirectoryCache = normalized;
        memoryKaryawanDirectoryLastFetch = Date.now();
        return normalized;
      }
      return memoryKaryawanDirectoryCache || [];
    } catch (err) {
      console.warn('fetchKaryawanDirectory error:', err);
      return memoryKaryawanDirectoryCache || [];
    } finally {
      memoryKaryawanDirectoryInFlight = null;
    }
  })();

  memoryKaryawanDirectoryInFlight = fetchPromise;
  return fetchPromise;
}

/**
 * Fetch karyawan payroll master (nominal gaji, tunjangan, lembur, kasbon).
 * HANYA dipanggil oleh modul/pengguna berizin `action_hr_view_salary` atau Superadmin.
 */
export async function fetchKaryawanPayrollMaster(forceRefresh = false): Promise<KaryawanRecord[]> {
  if (
    !forceRefresh &&
    memoryKaryawanPayrollCache &&
    Date.now() - memoryKaryawanPayrollLastFetch < 60 * 1000
  ) {
    return memoryKaryawanPayrollCache;
  }

  if (!forceRefresh && memoryKaryawanPayrollInFlight) {
    return memoryKaryawanPayrollInFlight;
  }

  const fetchPromise = (async (): Promise<KaryawanRecord[]> => {
    try {
      let data: KaryawanRecord[] | null = null;
      try {
        data = await supabaseFetch<KaryawanRecord[]>(
          'karyawan',
          'GET',
          null,
          `select=${KARYAWAN_PAYROLL_COLUMNS}&order=nik.asc&limit=1000`
        );
      } catch (colErr: any) {
        console.warn('fetchKaryawanPayrollMaster extended columns fallback:', colErr?.message);
        data = await supabaseFetch<KaryawanRecord[]>(
          'karyawan',
          'GET',
          null,
          `select=${KARYAWAN_PAYROLL_LEGACY_COLUMNS}&order=nik.asc&limit=1000`
        );
      }
      if (data && Array.isArray(data)) {
        const normalized = data.map((row) => ({
          ...row,
          status_aktif: row.status_aktif !== false,
          warehouse_ids:
            Array.isArray(row.warehouse_ids) && row.warehouse_ids.length > 0
              ? row.warehouse_ids
              : ['gudang_1'],
        }));
        registerUserNames(normalized);
        memoryKaryawanPayrollCache = normalized;
        memoryKaryawanPayrollLastFetch = Date.now();
        return normalized;
      }
      return memoryKaryawanPayrollCache || [];
    } catch (err) {
      console.warn('fetchKaryawanPayrollMaster error:', err);
      return memoryKaryawanPayrollCache || [];
    } finally {
      memoryKaryawanPayrollInFlight = null;
    }
  })();

  memoryKaryawanPayrollInFlight = fetchPromise;
  return fetchPromise;
}

/**
 * Upsert Karyawan record.
 * - Saat `isEditing = true`, pakai PATCH agar `password` dan field gaji yang tidak disertakan TIDAK tertimpa 0 / '123456'.
 * - Auto-fallback stripping kolom Fase 1/2 (`jabatan`, `status_aktif`, `tgl_keluar`, `warehouse_ids`) jika migrasi SQL belum dijalankan.
 */
export async function upsertKaryawanRecord(
  karyawan: Partial<KaryawanRecord>,
  options?: { isEditing?: boolean; includeSalaryFields?: boolean }
): Promise<{ success: boolean; message?: string; usedLegacyFallback?: boolean }> {
  try {
    const rawNik = (karyawan.nik || '').trim().toUpperCase();
    const rawNama = (karyawan.nama || '').trim();

    if (!rawNik || !rawNama) {
      return { success: false, message: 'NIK dan Nama Karyawan wajib diisi' };
    }

    const cleanDate = (d: any): string | null => {
      if (!d || typeof d !== 'string' || !d.trim()) return null;
      const val = d.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
      return null;
    };

    const cleanStr = (s: any): string | null => {
      if (!s || typeof s !== 'string' || !s.trim()) return null;
      return s.trim();
    };

    const isEditing = Boolean(options?.isEditing);
    const includeSalary = options?.includeSalaryFields !== false;

    const payload: Record<string, any> = {
      nama: rawNama,
      divisi: karyawan.divisi?.trim() || 'Warehouse',
      jabatan: cleanStr(karyawan.jabatan),
      status_aktif: karyawan.status_aktif !== false,
      warehouse_ids:
        Array.isArray(karyawan.warehouse_ids) && karyawan.warehouse_ids.length > 0
          ? karyawan.warehouse_ids.map((w) => String(w || '').trim()).filter(Boolean)
          : ['gudang_1'],
      email: cleanStr(karyawan.email),
      no_hp: cleanStr(karyawan.no_hp),
      tgl_lahir: cleanDate(karyawan.tgl_lahir),
      tgl_bergabung: cleanDate(karyawan.tgl_bergabung),
      tgl_keluar: cleanDate(karyawan.tgl_keluar),
      alamat: cleanStr(karyawan.alamat),
      hobi: cleanStr((karyawan as any).hobi),
      kontak_darurat: cleanStr(karyawan.kontak_darurat),
      updated_at: new Date().toISOString(),
    };

    if (!isEditing) {
      payload.nik = rawNik;
      payload.username = karyawan.username?.trim() || rawNik;
      payload.password = karyawan.password?.trim() || '123456';
      payload.role = karyawan.role?.trim() || 'user';
    } else {
      if (karyawan.username !== undefined && karyawan.username.trim()) {
        payload.username = karyawan.username.trim();
      }
      if (karyawan.password !== undefined && karyawan.password.trim()) {
        payload.password = karyawan.password.trim();
      }
      if (karyawan.role !== undefined && karyawan.role.trim()) {
        payload.role = karyawan.role.trim();
      }
    }

    if (includeSalary) {
      if (karyawan.gaji_pokok !== undefined) payload.gaji_pokok = Number(karyawan.gaji_pokok) || 0;
      if (karyawan.tunjangan !== undefined) payload.tunjangan = Number(karyawan.tunjangan) || 0;
      if (karyawan.rate_lembur !== undefined) payload.rate_lembur = Number(karyawan.rate_lembur) || 10000;
      if (karyawan.saldo_kasbon !== undefined) payload.saldo_kasbon = Number(karyawan.saldo_kasbon) || 0;
    }

    if (karyawan.foto !== undefined) {
      payload.foto = cleanStr(karyawan.foto);
    }

    const sendWrite = async (body: Record<string, any>) => {
      if (isEditing) {
        return supabaseFetch<any[]>(
          'karyawan',
          'PATCH',
          body,
          `nik=eq.${encodeURIComponent(rawNik)}`,
          true
        );
      }
      return supabaseFetch<any[]>('karyawan', 'POST', body, 'on_conflict=nik', true);
    };

    let usedLegacyFallback = false;
    let res: any[] | null = null;
    try {
      res = await sendWrite(payload);
    } catch (writeErr: any) {
      const msg = String(writeErr?.message || '');
      if (
        msg.includes('jabatan') ||
        msg.includes('status_aktif') ||
        msg.includes('tgl_keluar') ||
        msg.includes('warehouse_ids')
      ) {
        usedLegacyFallback = true;
        const legacyPayload = { ...payload };
        delete legacyPayload.jabatan;
        delete legacyPayload.status_aktif;
        delete legacyPayload.tgl_keluar;
        delete legacyPayload.warehouse_ids;
        res = await sendWrite(legacyPayload);
      } else {
        throw writeErr;
      }
    }

    if (res && Array.isArray(res) && res.length === 0) {
      throw new Error("Akses ditolak (RLS) atau data karyawan tidak ditemukan.");
    }
    invalidateKaryawanDirectoryCache();
    return {
      success: true,
      usedLegacyFallback,
      message: usedLegacyFallback
        ? 'Data dasar tersimpan, namun kolom baru (jabatan/status_aktif/tgl_keluar/warehouse_ids) belum ada di database. Jalankan migrasi SQL Fase 1–2.'
        : undefined,
    };
  } catch (err: any) {
    console.error('upsertKaryawanRecord error:', err);
    return { success: false, message: err?.message || 'Gagal menyimpan data karyawan' };
  }
}

/**
 * Soft-delete (Nonaktifkan) karyawan agar histori presensi, roster, lembur, cuti & gaji tetap utuh.
 */
export async function deactivateKaryawanRecord(
  nik: string,
  tglKeluar?: string
): Promise<{ success: boolean; message?: string }> {
  try {
    const rawNik = (nik || '').trim().toUpperCase();
    if (!rawNik) return { success: false, message: 'NIK wajib ditentukan' };
    const effectiveExitDate =
      tglKeluar && /^\d{4}-\d{2}-\d{2}$/.test(tglKeluar.trim())
        ? tglKeluar.trim()
        : new Date().toISOString().slice(0, 10);

    const res = await supabaseFetch<any[]>(
      'karyawan',
      'PATCH',
      {
        status_aktif: false,
        tgl_keluar: effectiveExitDate,
        updated_at: new Date().toISOString(),
      },
      `nik=eq.${encodeURIComponent(rawNik)}`,
      true
    );
    if (res && Array.isArray(res) && res.length === 0) {
      throw new Error('Data karyawan tidak ditemukan atau akses ditolak (RLS).');
    }
    invalidateKaryawanDirectoryCache();
    recordActivity({
      module: 'hr',
      subModule: 'karyawan',
      action: 'status',
      severity: 'warning',
      visibilityScope: 'hr_sensitive',
      entityType: 'karyawan',
      entityId: rawNik,
      stageFrom: 'Aktif',
      stageTo: 'Nonaktif',
      summary: `Nonaktifkan karyawan NIK ${rawNik}`,
      changes: { is_active: ['Ya', 'Tidak'], tgl_keluar: ['', effectiveExitDate] },
    });
    return { success: true };
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('status_aktif') || msg.includes('tgl_keluar')) {
      return {
        success: false,
        message: 'Kolom status_aktif / tgl_keluar belum tersedia di database. Jalankan migrasi tools/sql/karyawan_multi_gedung_role_fase1_2.sql terlebih dahulu.',
      };
    }
    console.error('deactivateKaryawanRecord error:', err);
    return { success: false, message: msg || 'Gagal menonaktifkan karyawan' };
  }
}

/**
 * Aktifkan kembali karyawan yang sebelumnya dinonaktifkan.
 */
export async function reactivateKaryawanRecord(
  nik: string
): Promise<{ success: boolean; message?: string }> {
  try {
    const rawNik = (nik || '').trim().toUpperCase();
    if (!rawNik) return { success: false, message: 'NIK wajib ditentukan' };

    const res = await supabaseFetch<any[]>(
      'karyawan',
      'PATCH',
      {
        status_aktif: true,
        tgl_keluar: null,
        updated_at: new Date().toISOString(),
      },
      `nik=eq.${encodeURIComponent(rawNik)}`,
      true
    );
    if (res && Array.isArray(res) && res.length === 0) {
      throw new Error('Data karyawan tidak ditemukan atau akses ditolak (RLS).');
    }
    invalidateKaryawanDirectoryCache();
    recordActivity({
      module: 'hr',
      subModule: 'karyawan',
      action: 'status',
      severity: 'info',
      visibilityScope: 'hr_sensitive',
      entityType: 'karyawan',
      entityId: rawNik,
      stageFrom: 'Nonaktif',
      stageTo: 'Aktif',
      summary: `Aktifkan kembali karyawan NIK ${rawNik}`,
      changes: { is_active: ['Tidak', 'Ya'] },
    });
    return { success: true };
  } catch (err: any) {
    console.error('reactivateKaryawanRecord error:', err);
    return { success: false, message: err?.message || 'Gagal mengaktifkan kembali karyawan' };
  }
}

/**
 * Delete Karyawan record
 */
export async function deleteKaryawanRecord(nik: string): Promise<{ success: boolean; message?: string }> {
  try {
    if (!nik) return { success: false, message: 'NIK wajib ditentukan' };
    const res = await supabaseFetch<any[]>('karyawan', 'DELETE', null, `nik=eq.${encodeURIComponent(nik)}`, true);
    if (res && Array.isArray(res) && res.length === 0) {
      throw new Error("Data karyawan tidak ditemukan atau akses ditolak (RLS).");
    }
    invalidateKaryawanDirectoryCache();
    recordActivity({
      module: 'hr',
      subModule: 'karyawan',
      action: 'delete',
      severity: 'critical',
      visibilityScope: 'hr_sensitive',
      entityType: 'karyawan',
      entityId: nik,
      summary: `Hapus data karyawan NIK ${nik}`,
    });
    return { success: true };
  } catch (err: any) {
    console.error('deleteKaryawanRecord error:', err);
    return { success: false, message: err?.message || 'Gagal menghapus data karyawan' };
  }
}

/**
 * Fetch all presensi records for a date range (and optional NIK)
 */
/**
 * Update a presensi record by ID (Admin manual edit: sanitizes non-DB columns, normalizes empty strings to null, verifies row update)
 */
export async function updatePresensiRecord(
  id: string | number,
  updates: Partial<PresensiRecord>
): Promise<{ success: boolean; data?: PresensiRecord; error?: string }> {
  try {
    if (id === undefined || id === null || id === '') {
      return { success: false, error: 'ID log presensi tidak valid' };
    }

    const patch: Record<string, any> = {};
    const normalizeTimeVal = (val: string | null | undefined): string | null => {
      if (val === null || val === undefined) return null;
      const cleaned = String(val).trim().replace(/\./g, ':');
      if (!cleaned || cleaned === '-') return null;
      return cleaned;
    };

    if (updates.nik !== undefined) {
      patch.nik = String(updates.nik || '').trim().toUpperCase();
    }
    if (updates.tanggal !== undefined) {
      patch.tanggal = String(updates.tanggal || '').trim();
    }
    if (updates.shift !== undefined) {
      patch.shift = String(updates.shift || '').trim() || 'Shift 1';
    }
    if (updates.status !== undefined) {
      patch.status = String(updates.status || '').trim() || 'Hadir';
    }
    if (updates.jam_masuk !== undefined) {
      patch.jam_masuk = normalizeTimeVal(updates.jam_masuk);
    }
    if (updates.jam_pulang !== undefined) {
      patch.jam_pulang = normalizeTimeVal(updates.jam_pulang);
    }
    if (updates.catatan !== undefined) {
      const cleanedNote = updates.catatan === null ? '' : String(updates.catatan).trim();
      patch.catatan = cleanedNote ? cleanedNote : null;
    }

    if (Object.keys(patch).length === 0) {
      return { success: false, error: 'Tidak ada perubahan untuk disimpan' };
    }

    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from('presensi')
      .update(patch)
      .eq('id', id)
      .select('id,nik,tanggal,shift,status,jam_masuk,jam_pulang,catatan')
      .maybeSingle();

    if (error) {
      console.error('Error updating presensi record:', error);
      return { success: false, error: error.message };
    }
    if (!data) {
      return { success: false, error: 'Data presensi tidak ditemukan atau tidak terubah di database.' };
    }
    recordActivity({
      module: 'hr',
      subModule: 'presensi',
      action: 'update',
      severity: 'warning',
      visibilityScope: 'hr_sensitive',
      entityType: 'presensi',
      entityId: String(id),
      summary: `Koreksi presensi ${patch.nik || id} (${patch.tanggal || '-'})`,
      after: patch,
    });
    return { success: true, data: data as PresensiRecord };
  } catch (err: any) {
    console.error('updatePresensiRecord exception:', err);
    return { success: false, error: err?.message || 'Gagal mengubah log presensi' };
  }
}

/**
 * Delete a presensi record by ID
 */
export async function deletePresensiRecord(
  id: string | number
): Promise<{ success: boolean; error?: string }> {
  try {
    const sb = getSupabaseClient();
    const { error } = await sb
      .from('presensi')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting presensi record:', error);
      return { success: false, error: error.message };
    }
    recordActivity({
      module: 'hr',
      subModule: 'presensi',
      action: 'delete',
      severity: 'critical',
      visibilityScope: 'hr_sensitive',
      entityType: 'presensi',
      entityId: String(id),
      summary: `Hapus log presensi ID ${id}`,
    });
    return { success: true };
  } catch (err: any) {
    console.error('deletePresensiRecord exception:', err);
    return { success: false, error: err?.message || 'Gagal menghapus log presensi' };
  }
}

export async function fetchPresensiRange(
  startDate: string,
  endDate: string,
  nik?: string
): Promise<PresensiRecord[]> {
  try {
    let query = `select=*&tanggal=gte.${encodeURIComponent(startDate)}&tanggal=lte.${encodeURIComponent(endDate)}&order=tanggal.desc&limit=5000`;
    if (nik && nik !== 'ALL') {
      query += `&nik=eq.${encodeURIComponent(nik)}`;
    }
    const data = await supabaseFetch<PresensiRecord[]>('presensi', 'GET', null, query);
    if (data && Array.isArray(data)) {
      return data.map((r) => ({
        ...r,
        nama: (r.nama && r.nama.trim() && r.nama.trim().toLowerCase() !== r.nik.trim().toLowerCase())
          ? r.nama
          : getUserPersonName(r.nik, r.nama || r.nik),
      }));
    }
    return [];
  } catch (err) {
    console.warn('fetchPresensiRange error:', err);
    return [];
  }
}


export async function fetchSupabaseStokFisikBySkus(skus: string[], forceFresh = false): Promise<StockRealtimeItem[]> {
  if (!skus || skus.length === 0) return [];
  const cleanSkus = Array.from(new Set(skus.map(s => String(s || '').trim().toUpperCase()).filter(Boolean)));
  if (cleanSkus.length === 0) return [];
  const cleanSet = new Set(cleanSkus);
  
  if (!forceFresh) {
    // 1. Check in-memory cache first if fresh
    if (memoryStokFisikCache && memoryStokFisikCache.length > 0 && Date.now() - memoryStokFisikLastFetch < 60 * 1000) {
      const matched = memoryStokFisikCache.filter(r => cleanSet.has((r.sku || '').toUpperCase()));
      if (matched.length > 0) return matched;
    }

    // 2. Check IndexedDB local cache if fresh
    try {
      const localStocks = await getAllInventoryStocksFromLocalDb();
      if (localStocks && localStocks.length > 0 && Date.now() - memoryStokFisikLastFetch < 60 * 1000) {
        if (!memoryStokFisikCache || memoryStokFisikCache.length === 0) {
          memoryStokFisikCache = localStocks;
          memoryStokFisikLastFetch = Date.now();
        }
        const matched = localStocks.filter(r => cleanSet.has((r.sku || '').toUpperCase()));
        if (matched.length > 0) return matched;
      }
    } catch {}
  }

  // 3. Fallback to Supabase PostgREST for ONLY the requested SKUs
  try {
    const skuParam = cleanSkus.map(s => `"${encodeURIComponent(s)}"`).join(',');
    const rows = await supabaseFetch<StockRealtimeItem[]>(
      'stok_real_fisik',
      'GET',
      null,
      `sku=in.(${skuParam})&sisa_stok=neq.0&select=sku,nama_produk,size,lokasi,area,sisa_stok,updated_at`
    );
    if (Array.isArray(rows)) {
      if (rows.length > 0 && memoryStokFisikCache) {
        const fetchedSkus = new Set(rows.map(r => (r.sku || '').toUpperCase()));
        memoryStokFisikCache = [
          ...memoryStokFisikCache.filter(r => !fetchedSkus.has((r.sku || '').toUpperCase())),
          ...rows
        ];
      }
      return rows;
    }
  } catch (err) {
    console.error('Error in fetchSupabaseStokFisikBySkus:', err);
  }
  return [];
}

export async function fetchMasterProductDealposChannelsBySkus(
  skus: string[]
): Promise<Record<string, any>> {
  if (!skus || skus.length === 0) return {};
  const { url: supaUrl, key: supaKey } = getStoredSupabaseConfig();
  const cleanSkus = Array.from(
    new Set(skus.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))
  );
  if (cleanSkus.length === 0) return {};

  const resultMap: Record<string, any> = {};
  const CHUNK_SIZE = 50;

  for (let i = 0; i < cleanSkus.length; i += CHUNK_SIZE) {
    const chunk = cleanSkus.slice(i, i + CHUNK_SIZE);
    const skuList = chunk.map((s) => `"${s}"`).join(',');
    const encodedSkus = encodeURIComponent(`(${skuList})`);

    try {
      const res = await fetch(
        `${supaUrl}/rest/v1/master_produk?sku=in.${encodedSkus}&select=sku,dealpos_channels`,
        {
          method: 'GET',
          headers: {
            apikey: supaKey,
            Authorization: `Bearer ${supaKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        }
      );
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json)) {
          json.forEach((r) => {
            const k = String(r.sku || '').trim().toUpperCase();
            if (k && r.dealpos_channels) {
              resultMap[k] = r.dealpos_channels;
            }
          });
        }
      }
    } catch (err) {
      console.warn('Error fetching delta dealpos_channels chunk:', err);
    }
  }
  return resultMap;
}

export async function fetchChannelStocksBySkus(skus: string[]): Promise<import('../types').ChannelStockItem[]> {
  if (!skus || skus.length === 0) return [];
  const viewRows = await fetchSupabaseStokFisikBySkus(skus);
  
  const stockMap = new Map<
    string,
    {
      sku: string;
      produk: string;
      size: string;
      locations: Map<string, { lokasi: string; area: string; qty: number }>;
      directStudio?: number;
      directShp?: number;
      directTtk?: number;
      directIg?: number;
    }
  >();
  
  if (viewRows && Array.isArray(viewRows) && viewRows.length > 0) {
    for (const r of viewRows) {
      const sku = String(r.sku || r.kode || '').trim().toUpperCase();
      if (!sku || sku === 'UNDEFINED' || sku === 'NULL') continue;
      const sisa = Number(r.sisa_stok ?? r.qty ?? 0);
      const lok = String(r.lokasi || 'BLOK F').trim();
      const area = String(r.area || getAreaFromLokasi(lok)).trim();
      const nama = String(r.nama_produk || r.nama || sku).trim();
      
      const lookup = lookupProductBySku(sku, undefined, r.nama_produk || r.nama, r.size || r.ukuran);
      const resolvedName = lookup.nama_produk || nama;
      const resolvedSize = lookup.found ? (lookup.size || '-') : '-';

      if (!stockMap.has(sku)) {
        stockMap.set(sku, { sku, produk: resolvedName, size: resolvedSize, locations: new Map() });
      }

      const entry = stockMap.get(sku)!;
      if (entry.produk === sku && resolvedName !== sku) entry.produk = resolvedName;
      if ((!entry.size || entry.size === '-' || entry.size === 'Default') && resolvedSize && resolvedSize !== '-') entry.size = resolvedSize;

      const lokKey = `${lok.toUpperCase()}__${area.toUpperCase()}`;
      const prev = entry.locations.get(lokKey)?.qty || 0;
      entry.locations.set(lokKey, { lokasi: lok, area, qty: prev + sisa });
    }
  }
  
  const result: import('../types').ChannelStockItem[] = [];
  
  for (const entry of stockMap.values()) {
    let wh = 0, std = 0, shp = 0, ttk = 0, ig = 0;
    
    // Default mapped specific locations if direct counts not present
    for (const [_, locData] of entry.locations.entries()) {
      const l = locData.lokasi.toUpperCase();
      const a = locData.area.toUpperCase();
      const q = locData.qty;
      
      if (a === 'STUDIO' || l === 'STUDIO' || l === 'STUDIO (BLOK F)') {
        std += q;
      } else if (a === 'SHOPEE' || a === 'SHP' || l === 'SHOPEE' || l === 'SHP') {
        shp += q;
      } else if (a === 'TIKTOK' || a === 'TTK' || l === 'TIKTOK' || l === 'TTK') {
        ttk += q;
      } else if (a === 'IGLIVE' || a === 'IG LIVE' || l === 'IGLIVE' || l === 'IG LIVE') {
        ig += q;
      } else if (a === 'ONLINE') {
        shp += q; // Fallback mapping
      } else {
        wh += q;
      }
    }
    
    // Add locStr logic
    const locNames = Array.from(entry.locations.values())
      .filter(it => it.qty > 0 && it.area !== 'STUDIO' && it.area !== 'SHOPEE' && it.area !== 'TIKTOK' && it.area !== 'IGLIVE' && it.area !== 'ONLINE')
      .map(it => it.lokasi);
    const uniqueLocs = Array.from(new Set(locNames));
    const locStr = uniqueLocs.length > 0 ? uniqueLocs.join(', ') : 'Gudang (Stok Habis)';
    
    result.push({
      sku: entry.sku,
      produk: entry.produk,
      size: entry.size,
      locStr,
      whQty: wh,
      studioQty: entry.directStudio ?? std,
      shpQty: entry.directShp ?? shp,
      ttkQty: entry.directTtk ?? ttk,
      igQty: entry.directIg ?? ig,
      totalQty: wh + (entry.directStudio ?? std) + (entry.directShp ?? shp) + (entry.directTtk ?? ttk) + (entry.directIg ?? ig)
    });
  }
  
  return result.sort((a, b) => b.totalQty - a.totalQty);
}

/**
 * =========================================================================
 * MODUL PENGELOLAAN REJECT, CUCI, PERMAK & DEFECT (SUPABASE API)
 * =========================================================================
 */

/**
 * Fast in-memory cache for perbaikan tickets
 */
let memoryPerbaikanTicketsCache: PerbaikanTicket[] | null = null;
let memoryPerbaikanTicketsLastFetch = 0;
let hasSanitizedLegacyQcStorage = false;

const MAX_LOCAL_CACHE_ITEMS = 100;

function stripBase64Urls(urls?: string[]): string[] {
  if (!Array.isArray(urls) || urls.length === 0) return [];
  return urls.filter((u) => typeof u === 'string' && !u.startsWith('data:') && u.length < 2048);
}

function sanitizeTicketForLocalStorage(t: PerbaikanTicket): PerbaikanTicket {
  return {
    ...t,
    foto_urls: stripBase64Urls(t.foto_urls),
    foto_sesudah: stripBase64Urls(t.foto_sesudah),
  };
}

function sanitizeQcReportForLocalStorage(r: QcReport): QcReport {
  return {
    ...r,
    foto_urls: stripBase64Urls(r.foto_urls),
  };
}

function saveLightweightTicketsToLocalStorage(list: PerbaikanTicket[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const light = list.slice(0, MAX_LOCAL_CACHE_ITEMS).map(sanitizeTicketForLocalStorage);
    localStorage.setItem('wms_local_perbaikan_tickets', JSON.stringify(light));
  } catch {}
}

function saveLightweightQcReportsToLocalStorage(list: QcReport[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const light = list.slice(0, MAX_LOCAL_CACHE_ITEMS).map(sanitizeQcReportForLocalStorage);
    localStorage.setItem('wms_local_qc_reports', JSON.stringify(light));
  } catch {}
}

/**
 * Membersihkan cache localStorage lama yang terlanjur membengkak oleh string Base64 atau ribuan baris
 */
export function ensureLightweightQcStorage(): void {
  if (hasSanitizedLegacyQcStorage || typeof window === 'undefined' || !window.localStorage) return;
  hasSanitizedLegacyQcStorage = true;
  try {
    const rawQc = localStorage.getItem('wms_local_qc_reports');
    if (rawQc && rawQc.length > 150000) {
      const parsed = JSON.parse(rawQc);
      if (Array.isArray(parsed)) {
        saveLightweightQcReportsToLocalStorage(parsed);
      } else {
        localStorage.removeItem('wms_local_qc_reports');
      }
    }
  } catch {
    try { localStorage.removeItem('wms_local_qc_reports'); } catch {}
  }

  try {
    const rawTickets = localStorage.getItem('wms_local_perbaikan_tickets');
    if (rawTickets && rawTickets.length > 150000) {
      const parsed = JSON.parse(rawTickets);
      if (Array.isArray(parsed)) {
        saveLightweightTicketsToLocalStorage(parsed);
      } else {
        localStorage.removeItem('wms_local_perbaikan_tickets');
      }
    }
  } catch {
    try { localStorage.removeItem('wms_local_perbaikan_tickets'); } catch {}
  }
}

export function getCachedQcReportsSync(): QcReport[] {
  ensureLightweightQcStorage();
  if (memoryQcReportsCache && memoryQcReportsCache.length > 0) {
    return memoryQcReportsCache;
  }
  try {
    const cached = localStorage.getItem('wms_local_qc_reports');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryQcReportsCache = parsed;
        return parsed;
      }
    }
  } catch {}
  return [];
}

export function getCachedPerbaikanTicketsSync(): PerbaikanTicket[] {
  ensureLightweightQcStorage();
  if (memoryPerbaikanTicketsCache && memoryPerbaikanTicketsCache.length > 0) {
    return memoryPerbaikanTicketsCache;
  }
  try {
    const cached = localStorage.getItem('wms_local_perbaikan_tickets');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryPerbaikanTicketsCache = parsed;
        return parsed;
      }
    }
  } catch {}
  return [];
}

export function invalidatePerbaikanTicketsCache(): void {
  memoryPerbaikanTicketsCache = null;
  memoryPerbaikanTicketsLastFetch = 0;
}

/**
 * Fetch stok fisik KHUSUS untuk rak area Perbaikan (CC, PMK, DF) agar tidak men-download 50.000 baris gudang
 */
export async function fetchRepairAreaStokFisikDirect(forceRefresh = false): Promise<StockRealtimeItem[]> {
  if (!forceRefresh && memoryStokFisikCache && memoryStokFisikCache.length > 0) {
    return memoryStokFisikCache.filter((s) => {
      const loc = String(s.lokasi || '').trim().toUpperCase();
      const area = String(s.area || '').trim().toUpperCase();
      return (
        Number(s.sisa_stok || 0) > 0 &&
        (area === 'PERBAIKAN' ||
          loc.startsWith('CC') ||
          loc.startsWith('PMK') ||
          loc.startsWith('DF') ||
          loc.includes('CUCI') ||
          loc.includes('PERMAK') ||
          loc.includes('DEFECT'))
      );
    });
  }

  try {
    const query =
      'or=(area.eq.Perbaikan,lokasi.ilike.CC*,lokasi.ilike.PMK*,lokasi.ilike.DF*)&sisa_stok=gt.0&select=sku,nama_produk,size,lokasi,area,sisa_stok,updated_at&limit=1000';
    const rows = await supabaseFetch<StockRealtimeItem[]>('stok_real_fisik', 'GET', undefined, query);
    if (Array.isArray(rows)) return rows;
  } catch (err) {
    console.warn('Gagal memuat stok khusus area perbaikan dari Supabase:', err);
  }
  return [];
}

export interface FetchPerbaikanTicketsOptions {
  forceRefresh?: boolean;
  limit?: number;
  startDate?: string;
  endDate?: string;
}

/**
 * Fetch tiket perbaikan aktif dari Supabase (Default: 300 data terbaru, anti-freeze)
 */
export async function fetchPerbaikanTicketsFromSupabase(
  optionsOrForce: boolean | FetchPerbaikanTicketsOptions = false
): Promise<PerbaikanTicket[]> {
  ensureLightweightQcStorage();

  const opts: FetchPerbaikanTicketsOptions =
    typeof optionsOrForce === 'boolean' ? { forceRefresh: optionsOrForce } : optionsOrForce || {};
  const forceRefresh = !!opts.forceRefresh;
  const limit = opts.limit && opts.limit > 0 ? opts.limit : 300;
  const hasDateFilter = !!(opts.startDate || opts.endDate);

  // 1. In-memory cache check (fresh within 5 minutes)
  if (
    !forceRefresh &&
    !hasDateFilter &&
    memoryPerbaikanTicketsCache &&
    memoryPerbaikanTicketsCache.length > 0 &&
    Date.now() - memoryPerbaikanTicketsLastFetch < 5 * 60 * 1000
  ) {
    return memoryPerbaikanTicketsCache;
  }

  let localData: PerbaikanTicket[] = getCachedPerbaikanTicketsSync();

  try {
    const queryParts: string[] = [
      'status_pengerjaan=not.in.(SELESAI_GRADE_A,SELESAI_DEFECT_SALE,SELESAI_SCRAP)',
      'order=created_at.desc',
      `limit=${limit}`,
    ];
    if (opts.startDate) {
      queryParts.push(`created_at=gte.${encodeURIComponent(opts.startDate + 'T00:00:00')}`);
    }
    if (opts.endDate) {
      queryParts.push(`created_at=lte.${encodeURIComponent(opts.endDate + 'T23:59:59')}`);
    }

    const chunk = await supabaseFetch<PerbaikanTicket[]>(
      'perbaikan_tickets',
      'GET',
      undefined,
      queryParts.join('&')
    );
    const allRemoteTickets = Array.isArray(chunk) ? chunk : [];

    // Preserve offline items that haven't been synced yet (id > 1000000000)
    const remoteTicketNos = new Set(allRemoteTickets.map((t) => t.ticket_no).filter(Boolean));
    const offlinePending = localData.filter(
      (t) => typeof t.id === 'number' && t.id > 1000000000 && !remoteTicketNos.has(t.ticket_no)
    );

    const merged = [...allRemoteTickets, ...offlinePending].sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );

    if (!hasDateFilter) {
      memoryPerbaikanTicketsCache = merged;
      memoryPerbaikanTicketsLastFetch = Date.now();
      saveLightweightTicketsToLocalStorage(merged);
    }
    return merged;
  } catch (err) {
    console.warn('Gagal memuat perbaikan_tickets dari Supabase, memuat dari local cache:', err);
  }

  memoryPerbaikanTicketsCache = localData;
  return localData;
}

/**
 * Simpan tiket baru ke Supabase & update local cache
 */
export async function savePerbaikanTicketToSupabase(ticket: PerbaikanTicket): Promise<PerbaikanTicket> {
  let savedTicket: PerbaikanTicket = { ...ticket };

  // Prepare payload without local mock ID if newly created
  const isLocalId = typeof ticket.id === 'number' && ticket.id > 1000000000;
  const payload: any = { ...ticket };
  if (isLocalId || !ticket.id) {
    delete payload.id;
  }

  // Attempt 1: Standard insert
  let inserted = false;
  try {
    const res = await supabaseFetch<PerbaikanTicket[]>('perbaikan_tickets', 'POST', [payload], '', true);
    if (res && Array.isArray(res) && res.length > 0) {
      savedTicket = res[0];
      inserted = true;
    }
  } catch (err: any) {
    const errMsg = String(err?.message || err);
    console.warn('Percobaan 1 simpan tiket perbaikan ke Supabase gagal:', errMsg);
    // Attempt 2: If qc_report_no column is missing from Supabase perbaikan_tickets schema
    try {
      const fallbackPayload: any = { ...payload };
      if (fallbackPayload.qc_report_no) {
        if (!fallbackPayload.detail_kerusakan?.includes(fallbackPayload.qc_report_no)) {
          fallbackPayload.detail_kerusakan = `[QC #${fallbackPayload.qc_report_no}] ${fallbackPayload.detail_kerusakan || ''}`.trim();
        }
        delete fallbackPayload.qc_report_no;
      }
      const res2 = await supabaseFetch<PerbaikanTicket[]>('perbaikan_tickets', 'POST', [fallbackPayload], '', true);
      if (res2 && Array.isArray(res2) && res2.length > 0) {
        savedTicket = { ...res2[0], qc_report_no: ticket.qc_report_no };
        inserted = true;
      }
    } catch (err2: any) {
      console.warn('Percobaan 2 simpan tiket perbaikan gagal, mencoba payload minimal:', err2);
      // Attempt 3: Core required fields
      try {
        const minimalPayload: any = {
          ticket_no: payload.ticket_no,
          sku: payload.sku,
          nama_produk: payload.nama_produk,
          size: payload.size || '-',
          qty: payload.qty || 1,
          lokasi_asal: payload.lokasi_asal || 'Area QC',
          lokasi_sekarang: payload.lokasi_sekarang || 'PERBAIKAN-01',
          sumber_barang: payload.sumber_barang || 'Gudang',
          kategori_rusak: payload.kategori_rusak || 'Noda / Kotor',
          detail_kerusakan: payload.detail_kerusakan || (ticket.qc_report_no ? `[QC #${ticket.qc_report_no}]` : ''),
          foto_urls: payload.foto_urls || [],
          tahap: payload.tahap || 'REJECT',
          status_pengerjaan: payload.status_pengerjaan || 'PENDING',
          operator_input: payload.operator_input || 'Operator QC',
        };
        const res3 = await supabaseFetch<PerbaikanTicket[]>('perbaikan_tickets', 'POST', [minimalPayload], '', true);
        if (res3 && Array.isArray(res3) && res3.length > 0) {
          savedTicket = { ...res3[0], qc_report_no: ticket.qc_report_no };
          inserted = true;
        }
      } catch (err3) {
        console.warn('Gagal menyimpan tiket perbaikan ke Supabase (tersimpan di cache lokal):', err3);
      }
    }
  }

  // Jika gagal menyimpan ke Supabase, berikan mock ID agar tidak dihapus oleh sinkronisasi fetch
  if (!inserted && !savedTicket.id) {
    savedTicket.id = Date.now() + Math.floor(Math.random() * 1000000);
  }

  // Update memory & lightweight local cache
  try {
    const list: PerbaikanTicket[] = [...getCachedPerbaikanTicketsSync()];
    const idx = list.findIndex((t) => t.ticket_no === savedTicket.ticket_no);
    if (idx >= 0) {
      list[idx] = savedTicket;
    } else {
      list.unshift(savedTicket);
    }
    memoryPerbaikanTicketsCache = list;
    memoryPerbaikanTicketsLastFetch = Date.now();
    saveLightweightTicketsToLocalStorage(list);
  } catch {}

  return savedTicket;
}

/**
 * Update tiket perbaikan di Supabase & update local cache
 */
export async function updatePerbaikanTicketInSupabase(
  ticketNoOrId: string | number,
  updates: Partial<PerbaikanTicket>
): Promise<boolean> {
  const query = typeof ticketNoOrId === 'number' && ticketNoOrId < 1000000000
    ? `id=eq.${ticketNoOrId}`
    : `ticket_no=eq.${encodeURIComponent(String(ticketNoOrId))}`;

  try {
    await supabaseFetch('perbaikan_tickets', 'PATCH', { ...updates, updated_at: new Date().toISOString() }, query);
  } catch (err) {
    console.warn('Gagal mengupdate tiket perbaikan di Supabase (diupdate di cache lokal):', err);
  }

  // Update memory & lightweight local cache
  try {
    const list: PerbaikanTicket[] = [...getCachedPerbaikanTicketsSync()];
    const idx = list.findIndex((t) => t.id === ticketNoOrId || t.ticket_no === String(ticketNoOrId));
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...updates, updated_at: new Date().toISOString() };
      memoryPerbaikanTicketsCache = list;
      memoryPerbaikanTicketsLastFetch = Date.now();
      saveLightweightTicketsToLocalStorage(list);
    }
  } catch {}

  return true;
}

/**
 * Hapus tiket perbaikan dari Supabase & local cache
 */
export async function deletePerbaikanTicketFromSupabase(ticketNoOrId: string | number): Promise<boolean> {
  const sTicketNo = String(ticketNoOrId);
  const isNumeric = typeof ticketNoOrId === 'number' && ticketNoOrId < 1000000000;
  const query = isNumeric
    ? `id=eq.${ticketNoOrId}`
    : `ticket_no=eq.${encodeURIComponent(sTicketNo)}`;

  try {
    await supabaseFetch('perbaikan_tickets', 'DELETE', undefined, query);
    recordActivity({
      module: 'produksi',
      subModule: 'perbaikan',
      action: 'delete',
      severity: 'critical',
      entityType: 'perbaikan_ticket',
      entityId: sTicketNo,
      summary: `Hapus tiket perbaikan ${sTicketNo}`,
    });
  } catch (err) {
    console.warn('Gagal menghapus tiket perbaikan dari Supabase:', err);
  }

  // Remove from memory & lightweight local cache
  try {
    const list: PerbaikanTicket[] = getCachedPerbaikanTicketsSync();
    const filtered = list.filter((t) => t.id !== ticketNoOrId && t.ticket_no !== sTicketNo);
    memoryPerbaikanTicketsCache = filtered;
    memoryPerbaikanTicketsLastFetch = Date.now();
    saveLightweightTicketsToLocalStorage(filtered);
  } catch {}

  // Dispatch event agar PerbaikanView & modul terkait langsung update
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_perbaikan_tickets_updated', {
          detail: { deletedTicketNo: sTicketNo }
        })
      );
    } catch {}
  }

  return true;
}

/**
 * Catat mutasi inventori IN/OUT ke log_produk untuk pergerakan fisik barang perbaikan
 */
export async function recordPerbaikanStockMutation(params: {
  type: 'IN' | 'OUT' | 'ADJ_IN' | 'ADJ_OUT';
  invoice: string;
  sku: string;
  nama_produk: string;
  size?: string;
  lokasi: string;
  area?: string;
  qty: number;
  operator: string;
  keterangan: string;
}): Promise<boolean> {
  try {
    const logItem: LogProdukItem = {
      type: params.type,
      invoice: params.invoice,
      sku: params.sku,
      nama_produk: params.nama_produk,
      size: params.size || '-',
      area: params.area || getAreaFromLokasi(params.lokasi),
      lokasi: params.lokasi,
      qty: Number(params.qty) || 1,
      operator: params.operator,
      keterangan: params.keterangan,
      created_at: new Date().toISOString(),
    };
    await insertLogProduk([logItem]);
    return true;
  } catch (e) {
    console.warn('Gagal mencatat mutasi stok perbaikan:', e);
    return false;
  }
}



/**
 * Upsert roster shift automatically for approved cuti/ijin
 */
export async function upsertRosterShiftForCuti(cuti: PerijinanCutiRecord): Promise<void> {
  const sb = getSupabaseClient();
  if (!cuti.tgl_mulai || !cuti.tgl_selesai || !cuti.nik) return;

  const dates: string[] = [];
  try {
    const [sY, sM, sD] = cuti.tgl_mulai.split("-").map(Number);
    const [eY, eM, eD] = cuti.tgl_selesai.split("-").map(Number);
    const current = new Date(sY, sM - 1, sD);
    const end = new Date(eY, eM - 1, eD);

    while (current <= end) {
      const year = current.getFullYear();
      const month = String(current.getMonth() + 1).padStart(2, "0");
      const day = String(current.getDate()).padStart(2, "0");
      dates.push(`${year}-${month}-${day}`);
      current.setDate(current.getDate() + 1);
    }
  } catch (err) {
    console.warn("Gagal parsing rentang tanggal cuti:", err);
    dates.push(cuti.tgl_mulai);
  }

  const jUpper = (cuti.jenis || "").toUpperCase();
  let shiftLabel = "Cuti";
  if (jUpper.includes("SAKIT")) {
    shiftLabel = "Sakit";
  } else if (jUpper.includes("IZIN") || jUpper.includes("IJIN")) {
    shiftLabel = "Izin";
  }

  const ketText = `[${cuti.jenis || shiftLabel}] ${cuti.alasan || ""}`.trim();

  for (const tanggal of dates) {
    const record = {
      nik: cuti.nik,
      tanggal,
      shift: shiftLabel,
      jam_masuk: "",
      jam_pulang: "",
      keterangan: ketText,
    };

    try {
      const { data: existing } = await sb
        .from("roster_shift")
        .select("id")
        .eq("nik", cuti.nik)
        .eq("tanggal", tanggal)
        .limit(1);

      if (existing && existing.length > 0) {
        await sb.from("roster_shift").update(record).eq("id", existing[0].id);
      } else {
        await sb.from("roster_shift").insert([record]);
      }
    } catch (eRecord) {
      console.warn("Gagal upsert roster shift untuk cuti:", eRecord);
    }
  }
}

/**
 * Hapus / reset roster shift cuti saat pengajuan cuti ditolak / direset
 */
export async function removeRosterShiftForCuti(cuti: PerijinanCutiRecord): Promise<void> {
  const sb = getSupabaseClient();
  if (!cuti.tgl_mulai || !cuti.tgl_selesai || !cuti.nik) return;

  const dates: string[] = [];
  try {
    const [sY, sM, sD] = cuti.tgl_mulai.split("-").map(Number);
    const [eY, eM, eD] = cuti.tgl_selesai.split("-").map(Number);
    const current = new Date(sY, sM - 1, sD);
    const end = new Date(eY, eM - 1, eD);

    while (current <= end) {
      const year = current.getFullYear();
      const month = String(current.getMonth() + 1).padStart(2, "0");
      const day = String(current.getDate()).padStart(2, "0");
      dates.push(`${year}-${month}-${day}`);
      current.setDate(current.getDate() + 1);
    }
  } catch {
    dates.push(cuti.tgl_mulai);
  }

  for (const tanggal of dates) {
    try {
      const { data: existing } = await sb
        .from("roster_shift")
        .select("id, shift")
        .eq("nik", cuti.nik)
        .eq("tanggal", tanggal)
        .limit(1);

      if (existing && existing.length > 0) {
        const s = (existing[0].shift || "").toLowerCase();
        if (s.includes("cuti") || s.includes("izin") || s.includes("ijin") || s.includes("sakit")) {
          try {
            await supabaseFetch("roster_shift", "DELETE", undefined, `id=eq.${existing[0].id}`);
          } catch {
            await sb.from("roster_shift").delete().eq("id", existing[0].id);
          }
        }
      }
    } catch (eDel) {
      console.warn("Gagal remove roster shift cuti:", eDel);
    }
  }
}

// ------------------------------------------------------------
// MODUL QUALITY CONTROL (QC) - FETCH, SAVE, DELETE DENGAN DEDICATED TABLE
// ------------------------------------------------------------

let memoryQcReportsCache: QcReport[] | null = null;
let memoryQcReportsLastFetch = 0;

export function invalidateQcReportsCache(): void {
  memoryQcReportsCache = null;
  memoryQcReportsLastFetch = 0;
}

export interface FetchQcReportsOptions {
  forceRefresh?: boolean;
  limit?: number;
  startDate?: string;
  endDate?: string;
}

/**
 * Memuat riwayat laporan QC dari Supabase (Default: 300 data terbaru, anti-freeze).
 * Laporan QC terisolasi dan TIDAK masuk ke Mutasi Log (log_produk).
 */
export async function fetchQcReportsFromSupabase(
  optionsOrForce: boolean | FetchQcReportsOptions = false
): Promise<QcReport[]> {
  ensureLightweightQcStorage();

  const opts: FetchQcReportsOptions =
    typeof optionsOrForce === 'boolean' ? { forceRefresh: optionsOrForce } : optionsOrForce || {};
  const forceRefresh = !!opts.forceRefresh;
  const limit = opts.limit && opts.limit > 0 ? opts.limit : 300;
  const hasDateFilter = !!(opts.startDate || opts.endDate);

  // 1. In-memory cache check (fresh within 5 minutes)
  if (
    !forceRefresh &&
    !hasDateFilter &&
    memoryQcReportsCache &&
    memoryQcReportsCache.length > 0 &&
    Date.now() - memoryQcReportsLastFetch < 5 * 60 * 1000
  ) {
    return memoryQcReportsCache;
  }

  // 2. Ambil dari cache memori/lokal terlebih dahulu
  const localData: QcReport[] = getCachedQcReportsSync();

  const mergedMap = new Map<string, QcReport>();

  // 3. Ambil dari tabel dedicated qc_reports (Default 300 data terbaru)
  try {
    const queryParts: string[] = ['order=created_at.desc', `limit=${limit}`];
    if (opts.startDate) {
      queryParts.push(`created_at=gte.${encodeURIComponent(opts.startDate + 'T00:00:00')}`);
    }
    if (opts.endDate) {
      queryParts.push(`created_at=lte.${encodeURIComponent(opts.endDate + 'T23:59:59')}`);
    }

    const qcRes = await supabaseFetch<QcReport[]>(
      'qc_reports',
      'GET',
      undefined,
      queryParts.join('&')
    );
    if (Array.isArray(qcRes)) {
      for (const item of qcRes) {
        if (item && item.report_no) {
          mergedMap.set(item.report_no, item);
        }
      }
    }
  } catch (err) {
    console.warn('Gagal memuat QC reports dari Supabase:', err);
  }

  // Gabungkan dengan data lokal offline jika ada
  const remoteReportNos = new Set(Array.from(mergedMap.keys()));
  const offlinePending = localData.filter(
    (r) => typeof r.id === 'number' && r.id > 1000000000 && !remoteReportNos.has(r.report_no)
  );

  for (const offline of offlinePending) {
    mergedMap.set(offline.report_no, offline);
  }

  const finalResults = Array.from(mergedMap.values()).sort(
    (a, b) =>
      new Date(b.created_at || b.tanggal || 0).getTime() -
      new Date(a.created_at || a.tanggal || 0).getTime()
  );

  if (!hasDateFilter) {
    memoryQcReportsCache = finalResults;
    memoryQcReportsLastFetch = Date.now();
    saveLightweightQcReportsToLocalStorage(finalResults);
  }

  return finalResults;
}

export async function saveQcReportsBatchToSupabase(reports: QcReport[]): Promise<QcReport[]> {
  if (!reports || reports.length === 0) return [];

  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const timestamp = Date.now().toString().slice(-4);

  const preparedReports: QcReport[] = reports.map((r, idx) => {
    const reportCopy = { ...r };
    if (!reportCopy.id) {
      reportCopy.id = Date.now() + idx + Math.floor(Math.random() * 100000);
    }
    if (!reportCopy.report_no) {
      const rand = Math.floor(100 + Math.random() * 900);
      reportCopy.report_no = `QC-${dateStr}-${timestamp}-${idx + 1}-${rand}`;
    }
    reportCopy.created_at = reportCopy.created_at || new Date().toISOString();
    reportCopy.updated_at = new Date().toISOString();
    return reportCopy;
  });

  let savedBatch: QcReport[] = [...preparedReports];

  // Simpan ke tabel dedicated qc_reports (tidak masuk ke log_produk / Mutasi Log)
  try {
    const res = await supabaseFetch<QcReport[]>('qc_reports', 'POST', preparedReports, '', true);
    if (res && Array.isArray(res) && res.length > 0) {
      savedBatch = res;
    }
  } catch (err: any) {
    const errMsg = String(err?.message || err);
    console.warn('Gagal insert ke dedicated qc_reports, mencoba adaptasi skema:', errMsg);

    if (!errMsg.includes('404') && !errMsg.includes('PGRST205')) {
      try {
        const sanitized = preparedReports.map((r) => {
          const clean: any = { ...r };
          if (clean.kode_produksi && !clean.sku) clean.sku = clean.kode_produksi;
          delete clean.tipe_identifikasi;
          delete clean.kode_produksi;
          delete clean.warna;
          return clean;
        });
        const res2 = await supabaseFetch<QcReport[]>('qc_reports', 'POST', sanitized, '', true);
        if (res2 && Array.isArray(res2) && res2.length > 0) {
          savedBatch = res2;
        }
      } catch (err2) {
        console.warn('Percobaan adaptasi skema qc_reports gagal:', err2);
      }
    }
  }

  // Update memory & lightweight local cache
  let updatedList: QcReport[] = [];
  try {
    let list: QcReport[] = [...getCachedQcReportsSync()];
    const reportNos = new Set(savedBatch.map((s) => s.report_no));
    list = list.filter((item) => !reportNos.has(item.report_no));
    list.unshift(...savedBatch);
    updatedList = list;
    memoryQcReportsCache = list;
    memoryQcReportsLastFetch = Date.now();
    saveLightweightQcReportsToLocalStorage(list);
  } catch {}

  // Dispatch event agar komponen lain update secara reaktif
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_qc_reports_updated', { detail: { reports: updatedList } })
      );
    } catch {}
  }

  return savedBatch;
}

/**
 * Update data laporan QC di Supabase (tabel dedicated qc_reports)
 */
export async function updateQcReportInSupabase(updatedReport: QcReport): Promise<boolean> {
  const reportNo = updatedReport.report_no;
  if (!reportNo) return false;

  // 1. Coba update ke tabel dedicated qc_reports
  try {
    const payload: any = {
      tanggal: updatedReport.tanggal,
      tipe_identifikasi: updatedReport.tipe_identifikasi || 'sku',
      sku: updatedReport.sku,
      nama_produk: updatedReport.nama_produk,
      kode_produksi: updatedReport.kode_produksi || '',
      warna: updatedReport.warna || '',
      size: updatedReport.size || '-',
      sumber_batch: updatedReport.sumber_batch,
      status: updatedReport.status,
      qty_diperiksa: Number(updatedReport.qty_diperiksa) || 1,
      qty_oke: Number(updatedReport.qty_oke) || 0,
      qty_reject: Number(updatedReport.qty_reject) || 0,
      kategori_rusak: updatedReport.kategori_rusak || '',
      detail_kerusakan: updatedReport.detail_kerusakan || '',
      lokasi_barang: updatedReport.lokasi_barang || '',
      target_penanganan: updatedReport.target_penanganan || 'REJECT',
      foto_urls: updatedReport.foto_urls || [],
      gdrive_link: updatedReport.gdrive_link || '',
      catatan: updatedReport.catatan || '',
      pic_qc: updatedReport.pic_qc,
      perbaikan_ticket_no: updatedReport.perbaikan_ticket_no || '',
      updated_at: new Date().toISOString(),
    };

    await supabaseFetch(
      'qc_reports',
      'PATCH',
      payload,
      `report_no=eq.${encodeURIComponent(reportNo)}`
    );
  } catch (err: any) {
    const errMsg = String(err?.message || err);
    if (!errMsg.includes('404') && !errMsg.includes('PGRST205')) {
      try {
        const sanitized: any = {
          tanggal: updatedReport.tanggal,
          sku: updatedReport.sku || updatedReport.kode_produksi,
          nama_produk: updatedReport.nama_produk,
          size: updatedReport.size || '-',
          sumber_batch: updatedReport.sumber_batch,
          status: updatedReport.status,
          qty_diperiksa: Number(updatedReport.qty_diperiksa) || 1,
          qty_oke: Number(updatedReport.qty_oke) || 0,
          qty_reject: Number(updatedReport.qty_reject) || 0,
          kategori_rusak: updatedReport.kategori_rusak || '',
          detail_kerusakan: updatedReport.detail_kerusakan || '',
          lokasi_barang: updatedReport.lokasi_barang || '',
          target_penanganan: updatedReport.target_penanganan || 'REJECT',
          foto_urls: updatedReport.foto_urls || [],
          gdrive_link: updatedReport.gdrive_link || '',
          catatan: updatedReport.catatan || '',
          pic_qc: updatedReport.pic_qc,
          perbaikan_ticket_no: updatedReport.perbaikan_ticket_no || '',
          updated_at: new Date().toISOString(),
        };
        await supabaseFetch(
          'qc_reports',
          'PATCH',
          sanitized,
          `report_no=eq.${encodeURIComponent(reportNo)}`
        );
      } catch (errSanitize) {}
    }
  }

  // 2. Update cache memori & lokal ringan
  let updatedList: QcReport[] = [];
  try {
    const list: QcReport[] = [...getCachedQcReportsSync()];
    const idx = list.findIndex((r) => r.report_no === reportNo);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updatedReport, updated_at: new Date().toISOString() };
    } else {
      list.unshift(updatedReport);
    }
    updatedList = list;
    memoryQcReportsCache = list;
    memoryQcReportsLastFetch = Date.now();
    saveLightweightQcReportsToLocalStorage(list);
  } catch {}

  // 3. Dispatch update event
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_qc_reports_updated', {
          detail: { updated: updatedReport, reports: updatedList },
        })
      );
    } catch {}
  }

  return true;
}

/**
 * Hapus laporan QC dari Supabase (tabel dedicated qc_reports)
 * Serta secara otomatis menghapus tiket perbaikan/defect terkait (Cascade Delete)
 */
export async function deleteQcReportFromSupabase(
  reportNoOrId: string | number,
  optionalId?: number | string,
  optionalTicketNo?: string
): Promise<boolean> {
  const sReportNo = String(reportNoOrId);
  recordActivity({
    module: 'produksi',
    subModule: 'qc_report',
    action: 'delete',
    severity: 'critical',
    entityType: 'qc_report',
    entityId: sReportNo,
    summary: `Hapus laporan QC ${sReportNo}${optionalTicketNo ? ` (terkait tiket ${optionalTicketNo})` : ''}`,
  });
  const targetId =
    optionalId !== undefined
      ? optionalId
      : typeof reportNoOrId === 'number' && reportNoOrId < 1000000000
      ? reportNoOrId
      : undefined;

  // 1. Temukan nomor tiket perbaikan terkait (jika ada)
  let linkedTicketNo = optionalTicketNo;
  if (!linkedTicketNo) {
    try {
      const qcList = getCachedQcReportsSync();
      const match = qcList.find(
        (r) => r.report_no === sReportNo || (targetId && r.id === targetId)
      );
      if (match?.perbaikan_ticket_no) {
        linkedTicketNo = match.perbaikan_ticket_no;
      }
    } catch {}
  }
  if (!linkedTicketNo) {
    try {
      const tList = getCachedPerbaikanTicketsSync();
      const match = tList.find((t) => t.qc_report_no === sReportNo);
      if (match?.ticket_no) {
        linkedTicketNo = match.ticket_no;
      }
    } catch {}
  }

  // 2. Coba hapus dari tabel qc_reports
  try {
    await supabaseFetch(
      'qc_reports',
      'DELETE',
      undefined,
      `report_no=eq.${encodeURIComponent(sReportNo)}`
    );
  } catch (err) {
    console.warn('Delete from qc_reports by report_no failed:', err);
  }

  // Jika ada targetId numerik, coba hapus juga by id
  if (targetId) {
    try {
      await supabaseFetch('qc_reports', 'DELETE', undefined, `id=eq.${targetId}`);
    } catch (err) {}
  }

  // 3. CASCADE DELETE: Hapus tiket perbaikan & defect terkait dari Supabase
  try {
    await supabaseFetch(
      'perbaikan_tickets',
      'DELETE',
      undefined,
      `qc_report_no=eq.${encodeURIComponent(sReportNo)}`
    );
  } catch (err) {
    console.warn('Cascade delete perbaikan_tickets by qc_report_no failed:', err);
  }

  if (linkedTicketNo) {
    try {
      await supabaseFetch(
        'perbaikan_tickets',
        'DELETE',
        undefined,
        `ticket_no=eq.${encodeURIComponent(linkedTicketNo)}`
      );
    } catch (err) {
      console.warn('Cascade delete perbaikan_tickets by ticket_no failed:', err);
    }
  }

  // 4. CASCADE DELETE: Hapus tiket perbaikan & defect terkait dari memory & local cache
  try {
    const tList = getCachedPerbaikanTicketsSync();
    const filteredTickets = tList.filter((t) => {
      if (t.qc_report_no && t.qc_report_no === sReportNo) return false;
      if (linkedTicketNo && t.ticket_no === linkedTicketNo) return false;
      if (t.detail_kerusakan && t.detail_kerusakan.includes(sReportNo)) return false;
      return true;
    });
    memoryPerbaikanTicketsCache = filteredTickets;
    saveLightweightTicketsToLocalStorage(filteredTickets);
  } catch {}

  // 5. Hapus dari cache memori & lokal QC
  let remainingReports: QcReport[] = [];
  try {
    const list = getCachedQcReportsSync();
    const filtered = list.filter(
      (r) => r.report_no !== sReportNo && (!targetId || r.id !== targetId)
    );
    remainingReports = filtered;
    memoryQcReportsCache = filtered;
    saveLightweightQcReportsToLocalStorage(filtered);
  } catch {}

  // 6. Dispatch delete event
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_qc_reports_updated', {
          detail: {
            deletedReportNo: sReportNo,
            deletedTicketNo: linkedTicketNo,
            reports: remainingReports,
          },
        })
      );
      window.dispatchEvent(
        new CustomEvent('wms_perbaikan_tickets_updated', {
          detail: { deletedReportNo: sReportNo, deletedTicketNo: linkedTicketNo },
        })
      );
    } catch {}
  }

  return true;
}

// ========================================================
// PENERIMAAN PRODUKSI & KEDATANGAN BARANG (LOKAL CMT & KARGO)
// ========================================================

/**
 * Fetch list data Penerimaan Produksi dari Supabase dengan sinkronisasi local storage
 */
let memoryPenerimaanProduksiCache: PenerimaanProduksiItem[] | null = null;
let memoryPenerimaanProduksiLastFetch = 0;
let inflightPenerimaanProduksiPromise: Promise<PenerimaanProduksiItem[]> | null = null;
const LS_PENERIMAAN_WATERMARK_KEY = 'wms_local_penerimaan_watermark_v1';

export function invalidatePenerimaanProduksiCache(): void {
  memoryPenerimaanProduksiCache = null;
  memoryPenerimaanProduksiLastFetch = 0;
  try {
    localStorage.removeItem(LS_PENERIMAAN_WATERMARK_KEY);
  } catch {}
}

function comparePenerimaanProduksiItems(a: PenerimaanProduksiItem, b: PenerimaanProduksiItem): number {
  const dateA = a.tanggal_penerimaan || '';
  const dateB = b.tanggal_penerimaan || '';
  if (dateB !== dateA) return dateB > dateA ? 1 : -1;

  const sjA = (a.no_surat_jalan || '').toLowerCase();
  const sjB = (b.no_surat_jalan || '').toLowerCase();
  if (sjA !== sjB) return sjA < sjB ? -1 : 1;

  const kpA = (a.kode_produksi || '').toLowerCase();
  const kpB = (b.kode_produksi || '').toLowerCase();
  if (kpA !== kpB) return kpA < kpB ? -1 : 1;

  const ca = a.created_at || '';
  const cb = b.created_at || '';
  if (cb !== ca) return cb > ca ? 1 : -1;
  return 0;
}

function saveLightweightPenerimaanToLocalStorage(list: PenerimaanProduksiItem[]): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  const sorted = [...list].sort(comparePenerimaanProduksiItems);
  const stripBase64 = (arr: PenerimaanProduksiItem[]) =>
    arr.map((d) => {
      const sid = String(d.id || '');
      const isOffline = (typeof d.id === 'number' && d.id > 1000000000) || sid.startsWith('local_');
      if (!isOffline && d.foto_url && d.foto_url.startsWith('data:') && d.foto_url.length > 4096) {
        return { ...d, foto_url: '' };
      }
      return d;
    });
  try {
    // Strip bloated base64 data URIs from already-synced rows when saving to localStorage so JSON.parse/stringify stays fast
    localStorage.setItem('wms_local_penerimaan_produksi', JSON.stringify(stripBase64(sorted.slice(0, 10000))));
    return sorted.length <= 10000;
  } catch {
    try {
      localStorage.setItem('wms_local_penerimaan_produksi', JSON.stringify(stripBase64(sorted.slice(0, 3000))));
      return sorted.length <= 3000;
    } catch {
      try {
        localStorage.setItem('wms_local_penerimaan_produksi', JSON.stringify(stripBase64(sorted.slice(0, 1000))));
      } catch {}
      return false;
    }
  }
}

/**
 * Instant O(1) synchronous getter for Penerimaan Produksi cache (avoids blocking JSON.parse on every mount)
 */
export function getCachedPenerimaanProduksiSync(): PenerimaanProduksiItem[] {
  if (memoryPenerimaanProduksiCache && memoryPenerimaanProduksiCache.length > 0) {
    return memoryPenerimaanProduksiCache;
  }
  try {
    const cached = localStorage.getItem('wms_local_penerimaan_produksi');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sorted = [...parsed].sort(comparePenerimaanProduksiItems);
        memoryPenerimaanProduksiCache = sorted;
        if (cached.length > 500_000) {
          saveLightweightPenerimaanToLocalStorage(sorted);
        }
        return sorted;
      }
    }
  } catch {}
  return [];
}

export async function fetchPenerimaanProduksiFromSupabase(filters?: {
  kategori?: string;
  startDate?: string;
  endDate?: string;
  keyword?: string;
  limit?: number;
  forceRefresh?: boolean;
}): Promise<PenerimaanProduksiItem[]> {
  const hasSpecificFilters = !!(filters?.kategori && filters.kategori !== 'Semua') || !!filters?.startDate || !!filters?.endDate || !!filters?.keyword;

  if (!filters?.forceRefresh && !hasSpecificFilters && memoryPenerimaanProduksiCache && memoryPenerimaanProduksiCache.length > 0 && Date.now() - memoryPenerimaanProduksiLastFetch < 5 * 60 * 1000) {
    return memoryPenerimaanProduksiCache;
  }

  let localData: PenerimaanProduksiItem[] = getCachedPenerimaanProduksiSync();

  if (!filters?.forceRefresh && !hasSpecificFilters && localData.length > 0 && Date.now() - memoryPenerimaanProduksiLastFetch < 5 * 60 * 1000) {
    memoryPenerimaanProduksiCache = localData;
    return localData;
  }

  if (!filters?.forceRefresh && !hasSpecificFilters && !filters?.limit && inflightPenerimaanProduksiPromise) {
    return inflightPenerimaanProduksiPromise;
  }

  const runFetch = async (): Promise<PenerimaanProduksiItem[]> => {
    try {
      // Watermark gate (~150B) across page reloads / 5m SWR expiry when no specific filters
      let checkedWatermark: { latestMarker: string; totalCount: number } | null = null;
      if (!filters?.forceRefresh && !hasSpecificFilters && !filters?.limit && localData.length > 0) {
        try {
          const storedRaw = localStorage.getItem(LS_PENERIMAAN_WATERMARK_KEY);
          if (storedRaw) {
            const stored = JSON.parse(storedRaw) as { latestId?: string; totalCount?: number };
            checkedWatermark = await fetchSupabaseWatermark('penerimaan_produksi', 'id');
            if (
              checkedWatermark &&
              checkedWatermark.totalCount >= 0 &&
              stored?.latestId === checkedWatermark.latestMarker &&
              stored?.totalCount === checkedWatermark.totalCount &&
              localData.length >= checkedWatermark.totalCount
            ) {
              memoryPenerimaanProduksiCache = localData;
              memoryPenerimaanProduksiLastFetch = Date.now();
              return localData;
            }
          }
        } catch {}
      }

      const queryParts: string[] = ['order=tanggal_penerimaan.desc,created_at.desc,id.desc'];

      if (filters?.kategori && filters.kategori !== 'Semua') {
        queryParts.push(`kategori=eq.${encodeURIComponent(filters.kategori)}`);
      }
      if (filters?.startDate) {
        queryParts.push(`tanggal_penerimaan=gte.${encodeURIComponent(filters.startDate)}`);
      }
      if (filters?.endDate) {
        queryParts.push(`tanggal_penerimaan=lte.${encodeURIComponent(filters.endDate)}`);
      }

      let remoteData: PenerimaanProduksiItem[];
      if (filters?.limit) {
        queryParts.push(`limit=${filters.limit}`);
        remoteData = await supabaseFetch<PenerimaanProduksiItem[]>('penerimaan_produksi', 'GET', undefined, queryParts.join('&'));
      } else {
        remoteData = await supabaseFetchAllPages<PenerimaanProduksiItem>('penerimaan_produksi', queryParts.join('&'), 10000, 1000, 4);
      }

      if (remoteData && Array.isArray(remoteData)) {
        // Supabase is authoritative.
        const remoteIds = new Set(remoteData.map((d) => String(d.id || '')).filter(Boolean));
        // Keep offline pending items (temporary numeric id or un-synced)
        const offlinePending = localData.filter((d) => {
          const sid = String(d.id || '');
          return (typeof d.id === 'number' && d.id > 1000000000) || (!remoteIds.has(sid) && sid.startsWith('local_'));
        });

        const merged = [...remoteData, ...offlinePending].sort(comparePenerimaanProduksiItems);

        localData = merged;
        if (!hasSpecificFilters && !filters?.limit) {
          memoryPenerimaanProduksiCache = merged;
          memoryPenerimaanProduksiLastFetch = Date.now();
          const savedFullCache = saveLightweightPenerimaanToLocalStorage(localData);
          try {
            if (savedFullCache) {
              let maxIdMarker = '';
              let maxNumericId = -Infinity;
              for (const row of remoteData) {
                const rawId = row?.id;
                if (rawId === undefined || rawId === null) continue;
                const numId = Number(rawId);
                if (Number.isFinite(numId)) {
                  if (numId > maxNumericId) {
                    maxNumericId = numId;
                    maxIdMarker = String(rawId);
                  }
                } else {
                  const sId = String(rawId);
                  if (!maxIdMarker || sId > maxIdMarker) maxIdMarker = sId;
                }
              }
              localStorage.setItem(
                LS_PENERIMAAN_WATERMARK_KEY,
                JSON.stringify({
                  latestId: checkedWatermark?.latestMarker || maxIdMarker,
                  totalCount: remoteData.length,
                })
              );
            } else {
              localStorage.removeItem(LS_PENERIMAAN_WATERMARK_KEY);
            }
          } catch {}
        }

        // Apply keyword filter client-side if provided
        if (filters?.keyword && filters.keyword.trim()) {
          const kw = filters.keyword.trim().toLowerCase();
          return localData.filter((it) =>
            (it.kode_produksi || '').toLowerCase().includes(kw) ||
            (it.no_surat_jalan || '').toLowerCase().includes(kw) ||
            (it.warna || '').toLowerCase().includes(kw) ||
            (it.keterangan || '').toLowerCase().includes(kw) ||
            (it.operator || '').toLowerCase().includes(kw)
          );
        }

        return localData;
      }
    } catch (err) {
      console.warn('Gagal memuat penerimaan_produksi dari Supabase, memuat dari local cache:', err);
    }
    return localData;
  };

  if (!filters?.forceRefresh && !hasSpecificFilters && !filters?.limit) {
    inflightPenerimaanProduksiPromise = runFetch().finally(() => {
      inflightPenerimaanProduksiPromise = null;
    });
    return inflightPenerimaanProduksiPromise;
  }
  return runFetch();

  // Ensure sorting is applied (useful if falling back to cache)
  localData = [...localData].sort(comparePenerimaanProduksiItems);

  // Filter cached data if keyword provided
  if (filters?.keyword && filters.keyword.trim()) {
    const kw = filters.keyword.trim().toLowerCase();
    return localData.filter((it) =>
      (it.kode_produksi || '').toLowerCase().includes(kw) ||
      (it.no_surat_jalan || '').toLowerCase().includes(kw) ||
      (it.warna || '').toLowerCase().includes(kw) ||
      (it.keterangan || '').toLowerCase().includes(kw) ||
      (it.operator || '').toLowerCase().includes(kw)
    );
  }

  return localData;
}

/**
 * Helper to get next sequential BIGINT IDs for penerimaan_produksi
 * This avoids PostgreSQL error 23505 (duplicate key value violates unique constraint "penerimaan_produksi_pkey")
 * when sequence is desynced after bulk imports.
 */
export async function getNextPenerimaanProduksiIds(count: number = 1): Promise<number[]> {
  try {
    const res = await supabaseFetch<Array<{ id: number }>>(
      'penerimaan_produksi',
      'GET',
      undefined,
      'select=id&order=id.desc&limit=1'
    );
    let maxId = 0;
    if (res && Array.isArray(res) && res.length > 0 && typeof res[0].id === 'number') {
      maxId = res[0].id;
    }
    const ids: number[] = [];
    for (let i = 1; i <= count; i++) {
      ids.push(maxId + i);
    }
    return ids;
  } catch (e) {
    console.warn('Gagal fetch max id penerimaan_produksi:', e);
    return [];
  }
}

/**
 * Sync offline Penerimaan Produksi items to Supabase
 */
export async function syncOfflinePenerimaanProduksi(): Promise<{ synced: number, failed: number, errors: string[] }> {
  let localData: PenerimaanProduksiItem[] = [];
  try {
    const cached = localStorage.getItem('wms_local_penerimaan_produksi');
    if (cached) localData = JSON.parse(cached);
  } catch {
    return { synced: 0, failed: 0, errors: [] };
  }

  const offlineItems = localData.filter((d) => {
    const sid = String(d.id || '');
    return (typeof d.id === 'number' && d.id > 1000000000) || sid.startsWith('local_');
  });

  if (offlineItems.length === 0) return { synced: 0, failed: 0, errors: [] };

  // Pre-Flight Duplicate Check: fetch existing rows for the involved no_surat_jalan values
  // so if a previous submission was interrupted halfway, already-committed rows are never double-inserted!
  const existingSignatureMap = new Map<string, PenerimaanProduksiItem>();
  try {
    const distinctSJs = Array.from(
      new Set(
        offlineItems
          .map((it) => String(it.no_surat_jalan || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );
    for (const sj of distinctSJs) {
      const remoteRows = await supabaseFetch<PenerimaanProduksiItem[]>(
        'penerimaan_produksi',
        'GET',
        undefined,
        `no_surat_jalan=eq.${encodeURIComponent(sj)}&limit=500`
      );
      if (Array.isArray(remoteRows)) {
        remoteRows.forEach((r) => {
          const sig = `${String(r.no_surat_jalan || '').trim().toUpperCase()}|${String(
            r.kode_produksi || ''
          )
            .trim()
            .toUpperCase()}|${String(r.warna || '').trim().toUpperCase()}|${String(
            r.size || ''
          )
            .trim()
            .toUpperCase()}|${String(r.tanggal_penerimaan || '').trim()}`;
          existingSignatureMap.set(sig, r);
        });
      }
    }
  } catch (preErr) {
    console.warn('Pre-flight check penerimaan_produksi gagal (jaringan belum stabil):', preErr);
    return {
      synced: 0,
      failed: offlineItems.length,
      errors: ['Koneksi ke server belum stabil untuk memverifikasi status antrean produksi.']
    };
  }

  // Fetch sequential IDs in advance to avoid PostgreSQL sequence desync (error 23505)
  const nextIds = await getNextPenerimaanProduksiIds(offlineItems.length);
  let idIndex = 0;

  let synced = 0;
  let failed = 0;
  const errors: string[] = [];
  const remainingOffline: PenerimaanProduksiItem[] = [];
  const syncedRemoteReplacements: PenerimaanProduksiItem[] = [];

  for (let i = 0; i < offlineItems.length; i++) {
    const item = offlineItems[i];
    try {
      const sig = `${String(item.no_surat_jalan || '').trim().toUpperCase()}|${String(
        item.kode_produksi || ''
      )
        .trim()
        .toUpperCase()}|${String(item.warna || '').trim().toUpperCase()}|${String(
        item.size || ''
      )
        .trim()
        .toUpperCase()}|${String(item.tanggal_penerimaan || '').trim()}`;

      const alreadyInCloud = existingSignatureMap.get(sig);
      if (alreadyInCloud) {
        synced++;
        syncedRemoteReplacements.push(alreadyInCloud);
        continue;
      }

      const rowToInsert: any = { ...item };

      // Upload image to Google Drive if it is a data URI
      if (rowToInsert.foto_url && rowToInsert.foto_url.startsWith('data:')) {
        try {
          const uploadedUrls = await uploadMultipleImagesToGdrive(
            [rowToInsert.foto_url],
            `PENERIMAAN_OFFLINE_${(rowToInsert.no_surat_jalan || '').replace(/[^a-zA-Z0-9]/g, '_')}_${rowToInsert.kode_produksi || ''}`
          );
          if (uploadedUrls && uploadedUrls.length > 0) {
            rowToInsert.foto_url = uploadedUrls[0];
          }
        } catch (ePhoto) {
          console.warn('Gagal upload foto offline ke Cloud Storage, fallback simpan data uri:', ePhoto);
        }
      }

      delete (rowToInsert as any).sheet_row;

      // Assign sequential ID if available to prevent unique constraint error
      if (nextIds.length > idIndex && typeof nextIds[idIndex] === 'number') {
        rowToInsert.id = nextIds[idIndex++];
      } else {
        delete rowToInsert.id;
      }

      let res: any = null;
      try {
        res = await supabaseFetch<PenerimaanProduksiItem[]>('penerimaan_produksi', 'POST', [rowToInsert], '', true);
      } catch (postErr: any) {
        const errMsg = String(postErr?.message || postErr || '');
        if (errMsg.includes('penerimaan_produksi_pkey') || errMsg.includes('23505')) {
          const freshIds = await getNextPenerimaanProduksiIds(1);
          if (freshIds.length > 0) {
            rowToInsert.id = freshIds[0];
            res = await supabaseFetch<PenerimaanProduksiItem[]>('penerimaan_produksi', 'POST', [rowToInsert], '', true);
          } else {
            throw postErr;
          }
        } else {
          throw postErr;
        }
      }

      if (res && Array.isArray(res) && res.length > 0) {
        synced++;
        syncedRemoteReplacements.push(res[0]);
        existingSignatureMap.set(sig, res[0]);
        // Checkpoint progress immediately to localStorage so partial progress is never lost
        try {
          const unprocessed = offlineItems.slice(i + 1);
          const nonOffline = localData.filter((d) => !offlineItems.includes(d));
          const checkpointList = [
            ...syncedRemoteReplacements,
            ...nonOffline,
            ...remainingOffline,
            ...unprocessed
          ];
          saveLightweightPenerimaanToLocalStorage(checkpointList);
        } catch {}
      } else {
        failed++;
        errors.push('Empty response from Supabase');
        remainingOffline.push(rowToInsert as PenerimaanProduksiItem);
      }
    } catch (err: any) {
      console.warn('Failed to sync offline item:', err);
      failed++;
      errors.push(err.message || String(err));
      remainingOffline.push({ ...item });
    }
  }

  try {
    const nonOffline = localData.filter((d) => !offlineItems.includes(d));
    const updatedLocal = [...syncedRemoteReplacements, ...nonOffline, ...remainingOffline];
    memoryPenerimaanProduksiCache = updatedLocal;
    saveLightweightPenerimaanToLocalStorage(updatedLocal);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('wms_scanner_outbox_updated'));
      window.dispatchEvent(new CustomEvent('wms_penerimaan_produksi_updated'));
    }
  } catch {}

  return { synced, failed, errors };
}

/**
 * Clean up mismatched notes and remove duplicate rows caused by multiple saves
 */
export async function cleanMismatchedPenerimaanNotesInSupabase(): Promise<number> {
  let cleanedCount = 0;

  // 1. Update in Supabase database
  try {
    await supabaseFetch(
      'penerimaan_produksi',
      'PATCH',
      { keterangan: '' },
      `no_surat_jalan=eq.SJ-KARGOCHN%202509-01%2012%20KOLI&kode_produksi=neq.2508&keterangan=eq.BIS%20Florence`
    );
  } catch (err) {
    console.warn('Gagal patch Supabase cleanup:', err);
  }

  // 2. Deduplicate and clean local storage
  try {
    const cached = localStorage.getItem('wms_local_penerimaan_produksi');
    if (cached) {
      const list: PenerimaanProduksiItem[] = JSON.parse(cached);
      const seen = new Set<string>();
      const deduped: PenerimaanProduksiItem[] = [];

      list.forEach((item) => {
        const idStr = item.id !== undefined && item.id !== null ? String(item.id) : '';
        const sj = (item.no_surat_jalan || '').trim().toUpperCase();
        const kp = (item.kode_produksi || '').trim().toUpperCase();
        const w = (item.warna || '').trim().toUpperCase();
        const sz = (item.size || '').trim().toUpperCase();
        const tgl = (item.tanggal_penerimaan || '').trim();
        const qty = Number(item.qty) || 0;
        let ket = (item.keterangan || '').trim();

        if (
          (sj === 'SJ-KARGOCHN 2509-01 12 KOLI' && kp !== '2508' && (ket === 'BIS Florence' || ket.includes('BIS Florence'))) ||
          (kp !== '2508' && ket === 'BIS Florence')
        ) {
          cleanedCount++;
          ket = '';
        }

        // Deduplication key
        const uniqueKey = idStr ? `ID_${idStr}` : `SIG_${sj}_${kp}_${w}_${sz}_${tgl}_${qty}`;
        if (!seen.has(uniqueKey)) {
          seen.add(uniqueKey);
          deduped.push({ ...item, keterangan: ket });
        } else {
          cleanedCount++;
        }
      });

      localStorage.setItem('wms_local_penerimaan_produksi', JSON.stringify(deduped));
    }
  } catch (err) {
    console.warn('Gagal update local cache cleanup:', err);
  }

  memoryPenerimaanProduksiCache = null; // Clear memory cache
  return cleanedCount;
}

/**
 * Update foto produk penerimaan secara spesifik (0ms latency, tanpa mengubah kuantitas atau menduplikasi baris)
 */
export async function updatePenerimaanPhotoInSupabase(
  kodeProduksi: string,
  newPhotoUrl: string,
  noSuratJalan?: string
): Promise<void> {
  const cleanCode = (kodeProduksi || '').trim().toUpperCase();
  if (!cleanCode) return;

  // 1. Update in LocalStorage
  try {
    const cached = localStorage.getItem('wms_local_penerimaan_produksi');
    if (cached) {
      let list: PenerimaanProduksiItem[] = JSON.parse(cached);
      let changed = false;
      list = list.map((it) => {
        const itemCode = (it.kode_produksi || '').trim().toUpperCase();
        const itemSJ = (it.no_surat_jalan || '').trim().toUpperCase();
        const matchesSJ = !noSuratJalan || itemSJ === noSuratJalan.trim().toUpperCase();

        if (itemCode === cleanCode && matchesSJ) {
          changed = true;
          return { ...it, foto_url: newPhotoUrl };
        }
        return it;
      });
      if (changed) {
        localStorage.setItem('wms_local_penerimaan_produksi', JSON.stringify(list));
      }
    }
  } catch {}

  // 2. Patch in Supabase
  try {
    const query = noSuratJalan
      ? `kode_produksi=eq.${encodeURIComponent(cleanCode)}&no_surat_jalan=eq.${encodeURIComponent(noSuratJalan.trim().toUpperCase())}`
      : `kode_produksi=eq.${encodeURIComponent(cleanCode)}`;

    await supabaseFetch('penerimaan_produksi', 'PATCH', { foto_url: newPhotoUrl }, query);
  } catch (err) {
    console.warn('Gagal patch foto di Supabase:', err);
  }

  // 3. Invalidate Memory Cache & Dispatch update event
  memoryPenerimaanProduksiCache = null;
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_penerimaan_produksi_updated', {
          detail: { action: 'photo_update', kode_produksi: cleanCode, photoUrl: newPhotoUrl },
        })
      );
    } catch {}
  }
}

/**
 * Simpan Batch Penerimaan Produksi ke Supabase & Google Apps Script mirror
 */
export async function simpanBatchPenerimaanProduksiToSupabase(
  payload: SimpanPenerimaanPayload,
  operatorName?: string
): Promise<PenerimaanProduksiItem[]> {
  const rowsToInsert: any[] = [];
  const nowStr = new Date().toISOString();
  const targetOperator = (operatorName || 'Operator').trim();

  // If payload contains produk_list (compact format)
  if (payload.produk_list && payload.produk_list.length > 0) {
    for (const prod of payload.produk_list) {
      const kode = (prod.kode_produksi || '').trim().toUpperCase();
      const fotoUrl = prod.foto_url || payload.foto_url || '';
      const catatanProd = (prod.catatan || '').trim();

      for (const v of prod.variants) {
        const qty = Math.max(1, Number(v.qty) || 1);
        rowsToInsert.push({
          tanggal_penerimaan: payload.tanggal,
          kategori: payload.kategori || 'Lokal CMT',
          no_surat_jalan: (payload.no_surat_jalan || '').trim().toUpperCase(),
          kode_produksi: kode,
          warna: (v.warna || '').trim().toUpperCase(),
          size: (v.size || 'Default').trim(),
          qty: qty,
          foto_url: fotoUrl,
          keterangan: catatanProd,
          operator: targetOperator,
          created_at: nowStr,
        });
      }
    }
  } else if (payload.items && payload.items.length > 0) {
    for (const it of payload.items) {
      rowsToInsert.push({
        tanggal_penerimaan: it.tanggal_penerimaan || payload.tanggal,
        kategori: it.kategori || payload.kategori || 'Lokal CMT',
        no_surat_jalan: (it.no_surat_jalan || payload.no_surat_jalan || '').trim().toUpperCase(),
        kode_produksi: (it.kode_produksi || '').trim().toUpperCase(),
        warna: (it.warna || '').trim().toUpperCase(),
        size: (it.size || 'Default').trim(),
        qty: Math.max(1, Number(it.qty) || 1),
        foto_url: it.foto_url || payload.foto_url || '',
        keterangan: (it.keterangan || '').trim(),
        operator: it.operator || targetOperator,
        created_at: it.created_at || nowStr,
      });
    }
  }

  if (rowsToInsert.length === 0) {
    throw new Error('Tidak ada baris data barang untuk disimpan.');
  }

  // Pre-allocate explicit sequential IDs from max(id) + 1 to prevent sequence desync errors
  try {
    const nextIds = await getNextPenerimaanProduksiIds(rowsToInsert.length);
    if (nextIds.length === rowsToInsert.length) {
      for (let idx = 0; idx < rowsToInsert.length; idx++) {
        rowsToInsert[idx].id = nextIds[idx];
      }
    }
  } catch (eId) {
    console.warn('Could not pre-allocate IDs, relying on fallback:', eId);
  }

  let savedItems: PenerimaanProduksiItem[] = [];

  // Attempt 1: Direct Supabase insert
  try {
    const res = await supabaseFetch<PenerimaanProduksiItem[]>('penerimaan_produksi', 'POST', rowsToInsert, '', true);
    if (res && Array.isArray(res) && res.length > 0) {
      savedItems = res;
    } else {
      throw new Error('Empty response from Supabase');
    }
  } catch (err: any) {
    const errMsg = String(err?.message || err || '');
    // If sequence desync causes unique constraint violation (penerimaan_produksi_pkey / code 23505)
    if (errMsg.includes('penerimaan_produksi_pkey') || errMsg.includes('23505')) {
      try {
        const freshIds = await getNextPenerimaanProduksiIds(rowsToInsert.length);
        if (freshIds.length === rowsToInsert.length) {
          const rowsWithIds = rowsToInsert.map((r, idx) => ({
            ...r,
            id: freshIds[idx],
          }));
          const retryRes = await supabaseFetch<PenerimaanProduksiItem[]>(
            'penerimaan_produksi',
            'POST',
            rowsWithIds,
            '',
            true
          );
          if (retryRes && Array.isArray(retryRes) && retryRes.length > 0) {
            savedItems = retryRes;
          }
        }
      } catch (retryErr) {
        console.warn('Retry with explicit IDs failed:', retryErr);
      }
    }
    if (savedItems.length === 0) {
      console.warn('Gagal insert penerimaan_produksi ke Supabase, simpan ke local cache:', err);
      savedItems = rowsToInsert.map((r, idx) => ({ ...r, id: `local_${Date.now()}_${idx}` }));
    }
  }

  // Update local cache & memory cache
  try {
    let localList: PenerimaanProduksiItem[] = getCachedPenerimaanProduksiSync();
    localList = [...savedItems, ...localList];
    memoryPenerimaanProduksiCache = localList;
    saveLightweightPenerimaanToLocalStorage(localList);
  } catch {}


  // Dispatch window event for realtime UI update
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_penerimaan_produksi_updated', {
          detail: { action: 'insert', no_surat_jalan: payload.no_surat_jalan },
        })
      );
    } catch {}
  }

  return savedItems;
}

/**
 * Update Batch Penerimaan Produksi (per Surat Jalan)
 */
export async function updateBatchPenerimaanProduksiInSupabase(
  origNoSuratJalan: string,
  payload: SimpanPenerimaanPayload,
  operatorName?: string
): Promise<PenerimaanProduksiItem[]> {
  const cleanOrigSJ = origNoSuratJalan.trim().toUpperCase();

  // 1. Hapus baris lama berdasarkan no_surat_jalan di Supabase
  try {
    await supabaseFetch(
      'penerimaan_produksi',
      'DELETE',
      undefined,
      `no_surat_jalan=eq.${encodeURIComponent(cleanOrigSJ)}`
    );
  } catch (err) {
    console.warn('Gagal delete baris lama penerimaan_produksi:', err);
  }

  // 2. Hapus baris lama dari local & memory cache
  try {
    const list: PenerimaanProduksiItem[] = getCachedPenerimaanProduksiSync();
    const filtered = list.filter((it) => (it.no_surat_jalan || '').trim().toUpperCase() !== cleanOrigSJ);
    memoryPenerimaanProduksiCache = filtered;
    saveLightweightPenerimaanToLocalStorage(filtered);
  } catch {}

  // 3. Simpan baris baru
  const newItems = await simpanBatchPenerimaanProduksiToSupabase(payload, operatorName);

  

  return newItems;
}

/**
 * Hapus seluruh data penerimaan berdasarkan No Surat Jalan
 */
export async function hapusBatchPenerimaanProduksiFromSupabase(noSuratJalan: string): Promise<boolean> {
  const cleanSJ = noSuratJalan.trim().toUpperCase();

  // 1. Supabase DELETE
  try {
    await supabaseFetch(
      'penerimaan_produksi',
      'DELETE',
      undefined,
      `no_surat_jalan=eq.${encodeURIComponent(cleanSJ)}`
    );
  } catch (err) {
    console.warn('Gagal hapus batch penerimaan_produksi dari Supabase:', err);
  }

  // 2. Local & Memory Cache Clean
  try {
    const list: PenerimaanProduksiItem[] = getCachedPenerimaanProduksiSync();
    const filtered = list.filter((it) => (it.no_surat_jalan || '').trim().toUpperCase() !== cleanSJ);
    memoryPenerimaanProduksiCache = filtered;
    saveLightweightPenerimaanToLocalStorage(filtered);
  } catch {}


  // 4. Dispatch event
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_penerimaan_produksi_updated', {
          detail: { action: 'delete_batch', no_surat_jalan: cleanSJ },
        })
      );
    } catch {}
  }

  return true;
}

/**
 * Hapus 1 baris item penerimaan spesifik
 */
/**
 * Update multiple rows penerimaan_produksi di Supabase & Local cache (digunakan saat Hitung Ulang Fisik / Edit)
 */

// ---------------------------------------------------------------------------
// AUDIT & HITUNG ULANG FISIK LOGS (Dual-Storage: Supabase log_produk & Local)
// ---------------------------------------------------------------------------
const LOCAL_STORAGE_KEY_RECOUNT_LOGS = 'wms_penerimaan_recount_logs';
const SYSTEM_DOC_RECOUNT_HISTORY_ID = 'recount_history_logs_v1';

/**
 * Simpan sesi hitung ulang fisik ke riwayat log (Local Storage + Cloud wms_system_docs + penerimaan_recount_logs)
 */
export async function savePenerimaanRecountLog(
  log: Omit<PenerimaanRecountLogItem, 'id' | 'created_at'> & { id?: string; created_at?: string }
): Promise<PenerimaanRecountLogItem> {
  const finalId = log.id || `recount_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
  const nowIso = log.created_at || new Date().toISOString();

  const record: PenerimaanRecountLogItem = {
    ...log,
    id: finalId,
    created_at: nowIso,
  };

  let mergedList: PenerimaanRecountLogItem[] = [record];

  // 1. Simpan ke LocalStorage history
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY_RECOUNT_LOGS);
    const list: PenerimaanRecountLogItem[] = raw ? JSON.parse(raw) : [];
    mergedList = [record, ...list.filter((r) => r.id !== finalId)].slice(0, 500);
    localStorage.setItem(LOCAL_STORAGE_KEY_RECOUNT_LOGS, JSON.stringify(mergedList));
  } catch (err) {
    console.warn('Gagal simpan recount log ke local storage:', err);
  }

  // 2. Simpan ke Cloud Supabase via wms_system_docs (recount_history_logs_v1) agar tersinkron lintas perangkat
  try {
    const existingDoc = await supabaseFetch<any[]>(
      'wms_system_docs',
      'GET',
      null,
      `section_id=eq.${SYSTEM_DOC_RECOUNT_HISTORY_ID}&limit=1`
    );
    if (existingDoc && existingDoc[0] && existingDoc[0].content) {
      const cloudArr = JSON.parse(existingDoc[0].content);
      if (Array.isArray(cloudArr)) {
        const byId = new Map<string, PenerimaanRecountLogItem>();
        [...mergedList, ...cloudArr].forEach((item) => {
          if (item && item.id && !byId.has(item.id)) {
            byId.set(item.id, item);
          }
        });
        mergedList = Array.from(byId.values())
          .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
          .slice(0, 500);
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY_RECOUNT_LOGS, JSON.stringify(mergedList));
        } catch {}
      }
    }
    await supabaseFetch(
      'wms_system_docs',
      'POST',
      [
        {
          section_id: SYSTEM_DOC_RECOUNT_HISTORY_ID,
          title: 'Riwayat Log Audit Hitung Ulang Produksi',
          content: JSON.stringify(mergedList),
          updated_by: record.auditor || 'Auditor Gudang',
          updated_at: new Date().toISOString(),
        },
      ],
      'on_conflict=section_id',
      true
    );
  } catch (errCloud) {
    console.warn('Gagal sync recount log ke wms_system_docs:', errCloud);
  }

  // 3. Coba simpan ke dedicated tabel jika sewaktu-waktu tabel dibuat di Supabase
  try {
    await supabaseFetch('penerimaan_recount_logs', 'POST', [record]);
  } catch {
    // Ignore 404 jika tabel belum di-create via SQL Editor
  }

  return record;
}

/**
 * Ambil riwayat log hitung ulang fisik (Local + Cloud wms_system_docs + Auto-Synthesize dari hasil audit)
 */
export async function fetchPenerimaanRecountLogs(kodeProduksi?: string): Promise<PenerimaanRecountLogItem[]> {
  const byId = new Map<string, PenerimaanRecountLogItem>();
  const normFilter = kodeProduksi ? kodeProduksi.trim().toUpperCase() : '';

  const matchesCode = (logCode?: string): boolean => {
    if (!normFilter) return true;
    const raw = (logCode || '').trim().toUpperCase();
    if (!raw) return false;
    if (raw === normFilter) return true;
    // Support comma-separated multi-code logs
    const parts = raw.split(',').map((s) => s.trim().toUpperCase());
    return parts.includes(normFilter) || raw.includes(normFilter);
  };

  // 1. Ambil dari LocalStorage terlebih dahulu
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY_RECOUNT_LOGS);
    if (raw) {
      const localList: PenerimaanRecountLogItem[] = JSON.parse(raw);
      if (Array.isArray(localList)) {
        localList.forEach((it) => {
          if (it && it.id && matchesCode(it.kode_produksi)) {
            byId.set(it.id, it);
          }
        });
      }
    }
  } catch (e) {
    console.warn('Gagal membaca local recount logs:', e);
  }

  // 2. Sinkronkan dari Cloud wms_system_docs (recount_history_logs_v1)
  try {
    const docRows = await supabaseFetch<any[]>(
      'wms_system_docs',
      'GET',
      null,
      `section_id=eq.${SYSTEM_DOC_RECOUNT_HISTORY_ID}&limit=1`
    );
    if (docRows && docRows[0] && docRows[0].content) {
      const cloudList: PenerimaanRecountLogItem[] = JSON.parse(docRows[0].content);
      if (Array.isArray(cloudList)) {
        cloudList.forEach((it) => {
          if (it && it.id && matchesCode(it.kode_produksi) && !byId.has(it.id)) {
            byId.set(it.id, it);
          }
        });
      }
    }
  } catch {}

  // 3. Sinkronkan dengan Supabase penerimaan_recount_logs (jika tabel tersedia)
  try {
    const q = kodeProduksi
      ? `kode_produksi=ilike.*${encodeURIComponent(kodeProduksi.trim())}*&order=created_at.desc&limit=100`
      : 'order=created_at.desc&limit=100';
    const remote = await supabaseFetch<PenerimaanRecountLogItem[]>('penerimaan_recount_logs', 'GET', null, q);
    if (remote && Array.isArray(remote) && remote.length > 0) {
      remote.forEach((r) => {
        if (r && r.id && matchesCode(r.kode_produksi) && !byId.has(r.id)) {
          byId.set(r.id, r);
        }
      });
    }
  } catch {}

  // 4. Fallback / Auto-Synthesize dari recount_audit_results (Cloud/Local) & penerimaan_produksi
  // Menjamin kode yang sudah pernah dihitung ulang (mis. dari perangkat lain atau sinkronisasi tabel)
  // selalu memiliki minimal 1 entri riwayat lengkap beserta rincian varian.
  try {
    let auditMap: Record<string, any> = {};
    try {
      const rawMap = localStorage.getItem('wms_recount_audit_map');
      if (rawMap) {
        auditMap = JSON.parse(rawMap) || {};
      }
    } catch {}

    if (Object.keys(auditMap).length === 0) {
      try {
        const docAudit = await supabaseFetch<any[]>(
          'wms_system_docs',
          'GET',
          null,
          'section_id=eq.recount_audit_results&limit=1'
        );
        if (docAudit && docAudit[0] && docAudit[0].content) {
          auditMap = JSON.parse(docAudit[0].content) || {};
        }
      } catch {}
    }

    let prodItems: PenerimaanProduksiItem[] = [];
    try {
      const rawProd = localStorage.getItem('wms_local_penerimaan_produksi');
      if (rawProd) {
        prodItems = JSON.parse(rawProd) || [];
      }
    } catch {}

    // Kumpulkan kode produksi yang perlu dicek
    const candidateCodes = new Set<string>();
    if (normFilter) {
      candidateCodes.add(normFilter);
    } else {
      Object.keys(auditMap).forEach((k) => candidateCodes.add(k.trim().toUpperCase()));
      prodItems.forEach((it) => {
        if (it.recount_qty !== undefined && it.recount_qty !== null && it.kode_produksi) {
          candidateCodes.add(it.kode_produksi.trim().toUpperCase());
        }
      });
    }

    const existingLoggedCodes = new Set<string>();
    byId.forEach((logItem) => {
      if (logItem.kode_produksi) {
        logItem.kode_produksi
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .forEach((c) => existingLoggedCodes.add(c));
      }
    });

    candidateCodes.forEach((codeKey) => {
      if (!codeKey || existingLoggedCodes.has(codeKey)) return;

      const auditRec =
        auditMap[codeKey] ||
        Object.values(auditMap).find(
          (v: any) => (v?.kode_produksi || '').trim().toUpperCase() === codeKey
        );

      const codeRows = prodItems.filter(
        (it) => (it.kode_produksi || '').trim().toUpperCase() === codeKey
      );
      const hasCountedRows = codeRows.some(
        (it) => it.recount_qty !== undefined && it.recount_qty !== null
      );

      if (!auditRec && !hasCountedRows) return;

      // Bangun details per varian
      let details: PenerimaanRecountLogDetailItem[] = [];
      if (auditRec && Array.isArray(auditRec.variants) && auditRec.variants.length > 0) {
        details = auditRec.variants.map((v: any) => {
          const qAsli = Number(v.qty_asli) || 0;
          const qFisik =
            v.qty_fisik !== undefined && v.qty_fisik !== null ? Number(v.qty_fisik) : qAsli;
          return {
            kode_produksi: codeKey,
            warna: v.warna || '-',
            size: v.size || '-',
            qty_sebelumnya: qAsli,
            qty_fisik: qFisik,
            selisih:
              v.selisih !== undefined && v.selisih !== null ? Number(v.selisih) : qFisik - qAsli,
            catatan: v.note || v.catatan || '',
          };
        });
      } else if (codeRows.length > 0) {
        const vMap = new Map<string, PenerimaanRecountLogDetailItem>();
        codeRows.forEach((it) => {
          const vKey = `${it.warna || '-'}_${it.size || '-'}`;
          const prevQ = Number(it.qty) || 0;
          const countQ =
            it.recount_qty !== undefined && it.recount_qty !== null ? Number(it.recount_qty) : prevQ;
          if (!vMap.has(vKey)) {
            vMap.set(vKey, {
              kode_produksi: codeKey,
              nama_produk: it.nama_produk,
              warna: it.warna || '-',
              size: it.size || '-',
              tanggal_penerimaan: it.tanggal_penerimaan,
              no_surat_jalan: it.no_surat_jalan,
              qty_sebelumnya: 0,
              qty_fisik: 0,
              selisih: 0,
              catatan: it.recount_notes || '',
            });
          }
          const cur = vMap.get(vKey)!;
          cur.qty_sebelumnya += prevQ;
          cur.qty_fisik += countQ;
          cur.selisih = cur.qty_fisik - cur.qty_sebelumnya;
          if (!cur.catatan && it.recount_notes) cur.catatan = it.recount_notes;
        });
        details = Array.from(vMap.values());
      }

      const sumAsli =
        auditRec?.total_asli !== undefined
          ? Number(auditRec.total_asli)
          : details.reduce((acc, d) => acc + (Number(d.qty_sebelumnya) || 0), 0);
      const sumFisik =
        auditRec?.total_fisik !== undefined
          ? Number(auditRec.total_fisik)
          : details.reduce((acc, d) => acc + (Number(d.qty_fisik) || 0), 0);
      const sumSelisih =
        auditRec?.total_selisih !== undefined
          ? Number(auditRec.total_selisih)
          : sumFisik - sumAsli;

      const rowWithAuditor = codeRows.find((it) => it.recount_auditor);
      const rowWithDate = codeRows.find((it) => it.recount_updated_at);
      const rowWithNotes = codeRows.find((it) => it.recount_notes);
      const roundNum =
        auditRec?.round ||
        codeRows.reduce((maxR, it) => Math.max(maxR, Number(it.recount_round) || 0), 0) ||
        1;

      const rawDate =
        auditRec?.tanggal_audit ||
        auditRec?.updated_at ||
        rowWithDate?.recount_updated_at ||
        new Date().toISOString();

      const synthId = `recount_sync_${codeKey}_r${roundNum}`;
      byId.set(synthId, {
        id: synthId,
        tanggal_audit: String(rawDate).slice(0, 10),
        auditor: auditRec?.auditor || rowWithAuditor?.recount_auditor || 'Auditor Gudang',
        kode_produksi: codeKey,
        total_sebelumnya: sumAsli,
        total_fisik: sumFisik,
        total_selisih: sumSelisih,
        general_notes: auditRec?.catatan || rowWithNotes?.recount_notes || '',
        details,
        created_at: String(rawDate).includes('T')
          ? String(rawDate)
          : `${String(rawDate).slice(0, 10)}T07:00:00.000Z`,
      });
    });
  } catch (errSynth) {
    console.warn('Gagal synthesize recount logs fallback:', errSynth);
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );
}

/**
 * Hapus record riwayat hitung ulang
 */
export async function deletePenerimaanRecountLog(id: string): Promise<boolean> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY_RECOUNT_LOGS);
    if (raw) {
      const list: PenerimaanRecountLogItem[] = JSON.parse(raw);
      const filtered = list.filter((r) => r.id !== id);
      localStorage.setItem(LOCAL_STORAGE_KEY_RECOUNT_LOGS, JSON.stringify(filtered));
    }
  } catch {}

  try {
    const existingDoc = await supabaseFetch<any[]>(
      'wms_system_docs',
      'GET',
      null,
      `section_id=eq.${SYSTEM_DOC_RECOUNT_HISTORY_ID}&limit=1`
    );
    if (existingDoc && existingDoc[0] && existingDoc[0].content) {
      const cloudArr: PenerimaanRecountLogItem[] = JSON.parse(existingDoc[0].content);
      if (Array.isArray(cloudArr)) {
        const filteredCloud = cloudArr.filter((r) => r.id !== id);
        await supabaseFetch(
          'wms_system_docs',
          'POST',
          [
            {
              section_id: SYSTEM_DOC_RECOUNT_HISTORY_ID,
              title: 'Riwayat Log Audit Hitung Ulang Produksi',
              content: JSON.stringify(filteredCloud),
              updated_by: 'System',
              updated_at: new Date().toISOString(),
            },
          ],
          'on_conflict=section_id',
          true
        );
      }
    }
  } catch {}

  try {
    await supabaseFetch('penerimaan_recount_logs', 'DELETE', null, `id=eq.${encodeURIComponent(id)}`);
  } catch {}

  return true;
}
let penerimaanTableHasRecountCols: boolean | null = null;

function isRecountColumnSchemaError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('42703') ||
    msg.includes('pgrst204') ||
    msg.includes('does not exist') ||
    msg.includes('could not find the')
  ) && (msg.includes('recount_') || msg.includes('qty_retur') || msg.includes('tanggal_retur') || msg.includes('catatan'));
}

export async function updatePenerimaanProduksiItemsInSupabase(
  updatedItems: PenerimaanProduksiItem[]
): Promise<{ success: boolean; updatedCount: number; failedCount: number }> {
  if (!updatedItems || updatedItems.length === 0) {
    return { success: true, updatedCount: 0, failedCount: 0 };
  }

  // 1. Update di LocalStorage cache
  try {
    const cached = localStorage.getItem('wms_local_penerimaan_produksi');
    if (cached) {
      let list: PenerimaanProduksiItem[] = JSON.parse(cached);
      list = list.map((item) => {
        const matched = updatedItems.find(
          (u) =>
            (u.id && item.id && String(u.id) === String(item.id)) ||
            (u.kode_produksi === item.kode_produksi &&
              u.warna === item.warna &&
              u.size === item.size &&
              u.tanggal_penerimaan === item.tanggal_penerimaan)
        );
        return matched ? { ...item, ...matched } : item;
      });
      localStorage.setItem('wms_local_penerimaan_produksi', JSON.stringify(list));
    }
  } catch (err) {
    console.warn('Gagal update local cache penerimaan produksi:', err);
  }

  // Invalidate in-memory cache
  invalidatePenerimaanProduksiCache();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { success: false, updatedCount: 0, failedCount: updatedItems.length };
  }

  // 2. Update di Supabase Database secara parallel / batch
  let updatedCount = 0;
  let failedCount = 0;
  for (const item of updatedItems) {
    const patchPayload: Record<string, any> = {
      qty: Number(item.qty) || 0,
    };
    if (item.keterangan !== undefined) patchPayload.keterangan = item.keterangan;

    if (penerimaanTableHasRecountCols !== false) {
      if ((item as any).catatan !== undefined) patchPayload.catatan = (item as any).catatan;
      if (item.qty_retur !== undefined) patchPayload.qty_retur = Number(item.qty_retur) || 0;
      if (item.tanggal_retur !== undefined) patchPayload.tanggal_retur = item.tanggal_retur;
      if (item.recount_qty !== undefined) patchPayload.recount_qty = item.recount_qty;
      if (item.recount_selisih !== undefined) patchPayload.recount_selisih = item.recount_selisih;
      if (item.recount_status !== undefined) patchPayload.recount_status = item.recount_status;
      if (item.recount_round !== undefined) patchPayload.recount_round = item.recount_round;
      if (item.recount_notes !== undefined) patchPayload.recount_notes = item.recount_notes;
      if (item.recount_auditor !== undefined) patchPayload.recount_auditor = item.recount_auditor;
      if (item.recount_updated_at !== undefined) patchPayload.recount_updated_at = item.recount_updated_at;
    }

    const doPatch = async (body: Record<string, any>) => {
      if (item.id && typeof item.id === 'number' && item.id < 1000000000) {
        await supabaseFetch(
          'penerimaan_produksi',
          'PATCH',
          body,
          `id=eq.${encodeURIComponent(String(item.id))}`
        );
        return true;
      } else if (item.kode_produksi && item.warna && item.size && item.tanggal_penerimaan) {
        const q = `kode_produksi=eq.${encodeURIComponent(item.kode_produksi)}&warna=eq.${encodeURIComponent(item.warna)}&size=eq.${encodeURIComponent(item.size)}&tanggal_penerimaan=eq.${encodeURIComponent(item.tanggal_penerimaan)}`;
        await supabaseFetch('penerimaan_produksi', 'PATCH', body, q);
        return true;
      }
      return false;
    };

    try {
      // Jika schema database tidak punya kolom recount_* dan payload ini hanya berisi audit hitung ulang, lewati PATCH mentah (audit disimpan via recount_audit_map cloud)
      if (penerimaanTableHasRecountCols === false && Object.keys(patchPayload).length <= 2) {
        updatedCount++;
        continue;
      }
      if (await doPatch(patchPayload)) {
        updatedCount++;
      }
    } catch (err) {
      if (isRecountColumnSchemaError(err)) {
        penerimaanTableHasRecountCols = false;
        // Audit recount disimpan terpusat di wms_settings & wms_system_docs; anggap item ter-handle agar auto-push Sheet tetap berjalan
        updatedCount++;
      } else {
        failedCount++;
        console.warn(`Gagal patch row penerimaan_produksi (id: ${item.id}):`, err);
      }
    }
  }

  // 3. Dispatch global event agar seluruh view sync realtime
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_penerimaan_produksi_updated', {
          detail: { action: 'recount_applied', count: updatedCount },
        })
      );
    } catch {}
  }

  return { success: failedCount === 0, updatedCount, failedCount };
}

export async function hapusPenerimaanProduksiSingleRowFromSupabase(id: string | number): Promise<boolean> {
  const sid = String(id);

  try {
    await supabaseFetch('penerimaan_produksi', 'DELETE', undefined, `id=eq.${encodeURIComponent(sid)}`);
  } catch (err) {
    console.warn('Gagal hapus single row penerimaan_produksi dari Supabase:', err);
  }

  try {
    const cached = localStorage.getItem('wms_local_penerimaan_produksi');
    if (cached) {
      const list: PenerimaanProduksiItem[] = JSON.parse(cached);
      const filtered = list.filter((it) => String(it.id) !== sid);
      localStorage.setItem('wms_local_penerimaan_produksi', JSON.stringify(filtered));
    }
  } catch {}

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('wms_penerimaan_produksi_updated', {
          detail: { action: 'delete_single', id: sid },
        })
      );
    } catch {}
  }

  return true;
}

/**
 * Fetch logs matching a search keyword from all history.
 */
export async function fetchLogsBySearch(keyword: string, limit = 1000, matchingSkus: string[] = []): Promise<LogProdukItem[]> {
  if (!keyword && matchingSkus.length === 0) return [];
  try {
    const term = encodeURIComponent(`%${keyword}%`);
    let orClause = `sku.ilike.${term},nama_produk.ilike.${term},invoice.ilike.${term},lokasi.ilike.${term},operator.ilike.${term},keterangan.ilike.${term},area.ilike.${term},type.ilike.${term}`;
    
    if (matchingSkus.length > 0) {
      // Limit to max 50 SKUs to prevent URI Too Long errors
      const safeSkus = matchingSkus.slice(0, 50).map(s => `"${encodeURIComponent(s)}"`).join(',');
      if (safeSkus) {
        orClause += `,sku.in.(${safeSkus})`;
      }
    }
    
    const data = await supabaseFetch<LogProdukItem[]>(
      'log_produk',
      'GET',
      null,
      `select=${LOG_PRODUK_SELECT_COLUMNS}&or=(${orClause})&order=created_at.desc&limit=${limit}`
    );
    return data || [];
  } catch (err) {
    console.warn('Error fetching logs by search:', err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// ROADMAP & FEATURE REQUEST MODULE
// ---------------------------------------------------------------------------

export async function getRoadmaps(): Promise<RoadmapItem[]> {
  try {
    const data = await supabaseFetch<RoadmapItem[]>('wms_roadmap', 'GET', null, 'order=created_at.desc');
    return data || [];
  } catch (err) {
    console.error('Error fetching roadmaps:', err);
    return [];
  }
}

export async function saveRoadmap(item: Partial<RoadmapItem>): Promise<void> {
  try {
    if (item.id) {
      const payload = { ...item, updated_at: new Date().toISOString() };
      delete payload.id;
      await supabaseFetch('wms_roadmap', 'PATCH', payload, `id=eq.${item.id}`);
    } else {
      const payload = { ...item, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      await supabaseFetch('wms_roadmap', 'POST', [payload]);
    }
  } catch (err) {
    console.error('Error saving roadmap:', err);
    throw err;
  }
}

export async function deleteRoadmap(id: string): Promise<void> {
  try {
    await supabaseFetch('wms_roadmap', 'DELETE', null, `id=eq.${id}`);
  } catch (err) {
    console.error('Error deleting roadmap:', err);
    throw err;
  }
}

const systemDocMemoryCache = new Map<string, { data: SystemDoc[]; ts: number }>();
const SYSTEM_DOC_CACHE_TTL_MS = 60 * 1000;

export async function getSystemDocs(sectionId?: string, forceRefresh = false): Promise<SystemDoc[]> {
  const cacheKey = sectionId ? `id:${sectionId}` : '__ALL__';
  const cached = systemDocMemoryCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < SYSTEM_DOC_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const query = sectionId
      ? `select=section_id,content,updated_by,updated_at&section_id=eq.${encodeURIComponent(sectionId)}&limit=1`
      : 'select=section_id,content,updated_by,updated_at&limit=100';
    const data = await supabaseFetch<SystemDoc[]>('wms_system_docs', 'GET', null, query);
    const rows = Array.isArray(data) ? data : [];
    systemDocMemoryCache.set(cacheKey, { data: rows, ts: Date.now() });
    return rows;
  } catch (err) {
    // Graceful fallback for transient network/offline failures without polluting console.error
    console.warn(`[Supabase] Fallback cache/empty saat mengambil wms_system_docs (${sectionId || 'all'}):`, (err as any)?.message || err);
    return cached ? cached.data : [];
  }
}

export async function saveSystemDoc(doc: SystemDoc): Promise<void> {
  try {
    const cleanDoc: SystemDoc = {
      section_id: doc.section_id,
      content: doc.content,
      ...(doc.updated_by !== undefined ? { updated_by: doc.updated_by } : {}),
      updated_at: doc.updated_at || new Date().toISOString(),
    };
    await supabaseFetch('wms_system_docs', 'POST', [cleanDoc], 'on_conflict=section_id', true);
    if (cleanDoc.section_id) {
      systemDocMemoryCache.set(`id:${cleanDoc.section_id}`, {
        data: [cleanDoc],
        ts: Date.now(),
      });
    }
    systemDocMemoryCache.delete('__ALL__');
  } catch (err) {
    console.error('Error saving system doc:', err);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// AGENDA & PROJECT MODULE (SUPABASE SYNC + OFFLINE-FIRST CACHE)
// ---------------------------------------------------------------------------

const LOCAL_AGENDA_KEY = 'wms_local_agenda_events_v2';
const LOCAL_PROJECTS_KEY = 'wms_local_projects_v2';

function getRelativeDateStr(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDefaultAgendaSeed(): AgendaEvent[] {
  return [
    {
      id: 'a0000000-0000-4000-8000-000000000001',
      title: 'Briefing Tim Gudang & Jalur Distribusi',
      description: 'Sinkronisasi target picking harian, pengecekan ketersediaan rak, dan alokasi tim packer.',
      start_date: getRelativeDateStr(0),
      is_all_day: false,
      start_time: '08:30',
      end_time: '09:30',
      category: 'operasional',
      color: 'emerald',
      location: 'Ruang Briefing Gudang Utama',
      pic: 'Budi Santoso',
      created_by: 'Superadmin',
      created_at: new Date().toISOString()
    },
    {
      id: 'a0000000-0000-4000-8000-000000000002',
      title: 'Stock Opname Rutin Bulanan - Area B',
      description: 'Pengecekan fisik menyeluruh stok kategori atasan dan bawahan di rak B01-B12.',
      start_date: getRelativeDateStr(1),
      is_all_day: true,
      category: 'operasional',
      color: 'emerald',
      location: 'Gudang Area B',
      pic: 'Agus Prawiro',
      created_by: 'Superadmin',
      created_at: new Date().toISOString()
    },
    {
      id: 'a0000000-0000-4000-8000-000000000003',
      title: 'Meeting Negosiasi Supplier Kardus & Bubble Wrap',
      description: 'Pembahasan kontrak pengadaan bahan packing Q4 dan penyesuaian harga volume grosir.',
      start_date: getRelativeDateStr(2),
      is_all_day: false,
      start_time: '10:00',
      end_time: '11:30',
      category: 'supplier',
      color: 'amber',
      location: 'Meeting Room Lantai 2 / Google Meet',
      pic: 'Dewi Rahmawati',
      created_by: 'Superadmin',
      created_at: new Date().toISOString()
    },
    {
      id: 'a0000000-0000-4000-8000-000000000004',
      title: 'Review Sprint & Milestone Sistem WMS Scanner PWA',
      description: 'Demo integrasi kamera scanner offline dan pengujian fitur live picking task.',
      start_date: getRelativeDateStr(3),
      is_all_day: false,
      start_time: '14:00',
      end_time: '15:30',
      category: 'project',
      color: 'sky',
      location: 'Studio & IT Hub',
      pic: 'Rian Kurnia',
      created_by: 'Superadmin',
      created_at: new Date().toISOString()
    },
    {
      id: 'a0000000-0000-4000-8000-000000000005',
      title: 'Audit Standar Keselamatan (K3) & Jalur Forklift',
      description: 'Pengecekan marka jalan, APAR, dan kelaikan operasional forklift dan pallet jack.',
      start_date: getRelativeDateStr(5),
      is_all_day: false,
      start_time: '13:00',
      end_time: '14:30',
      category: 'urgent',
      color: 'rose',
      location: 'Loading Dock & Area Transit',
      pic: 'Hendra Saputra',
      created_by: 'Superadmin',
      created_at: new Date().toISOString()
    }
  ];
}

function getDefaultProjectsSeed(): ProjectItem[] {
  return [
    {
      id: 'seed-project-1',
      title: 'Relokasi & Reorganisasi Rak Gudang Area B',
      description: 'Penataan ulang layout rak penyimpanan area B untuk memperluas manuver forklift dan mempercepat rute picking barang fast-moving.',
      status: 'in_progress',
      priority: 'high',
      category: 'Infrastruktur',
      pic: 'Hendra Saputra',
      start_date: getRelativeDateStr(-5),
      deadline: getRelativeDateStr(10),
      progress: 65,
      tasks: [
        { id: 't1', title: 'Survey dimensi layout baru & jalur aman', is_completed: true, assigned_to: 'Hendra' },
        { id: 't2', title: 'Pembersihan dan pengecatan marka lantai', is_completed: true, assigned_to: 'Tim Lapangan' },
        { id: 't3', title: 'Pemindahan rak besi B01-B08', is_completed: false, assigned_to: 'Hendra & Tim' },
        { id: 't4', title: 'Re-pelabelan QR barcode rak', is_completed: false, assigned_to: 'Agus P' }
      ],
      created_by: 'Superadmin',
      created_at: new Date().toISOString()
    },
    {
      id: 'seed-project-2',
      title: 'Upgrade Barcode Scanner PWA & Offline Engine',
      description: 'Penyempurnaan kamera scanner HTML5 dengan feedback audio haptic dan cache IndexedDB lokal untuk toleransi gangguan internet.',
      status: 'in_progress',
      priority: 'urgent',
      category: 'Sistem IT',
      pic: 'Rian Kurnia',
      start_date: getRelativeDateStr(-10),
      deadline: getRelativeDateStr(4),
      progress: 85,
      tasks: [
        { id: 't21', title: 'Integrasi worker decoding barcode', is_completed: true, assigned_to: 'Rian K' },
        { id: 't22', title: 'Uji performa scan kamera low-light', is_completed: true, assigned_to: 'Rian K' },
        { id: 't23', title: 'Pengujian batch offline mutasi stok', is_completed: true, assigned_to: 'Tim IT' },
        { id: 't24', title: 'Sosialisasi ke staf warehouse', is_completed: false, assigned_to: 'Budi S' }
      ],
      created_by: 'Superadmin',
      created_at: new Date().toISOString()
    },
    {
      id: 'seed-project-3',
      title: 'Penerapan Sistem Label QR Khusus Ekspedisi & Resi Otomatis',
      description: 'Standardisasi format thermal label 100x150mm untuk memangkas antrean di loading dock saat serah terima kurir.',
      status: 'planned',
      priority: 'medium',
      category: 'Operasional',
      pic: 'Dewi Rahmawati',
      start_date: getRelativeDateStr(2),
      deadline: getRelativeDateStr(20),
      progress: 25,
      tasks: [
        { id: 't31', title: 'Kalibrasi printer thermal Zebra & Iware', is_completed: true, assigned_to: 'Dewi R' },
        { id: 't32', title: 'Integrasi format resi pengiriman', is_completed: false, assigned_to: 'Dewi R' },
        { id: 't33', title: 'Uji coba packing 100 paket per hari', is_completed: false, assigned_to: 'Tim Packing' }
      ],
      created_by: 'Superadmin',
      created_at: new Date().toISOString()
    }
  ];
}

/**
 * Helper aman untuk menyimpan ke localStorage dengan proteksi QuotaExceededError
 * Jika kuota browser 5MB penuh akibat lampiran gambar Base64, lakukan sanitasi data URL besar agar cache lokal tetap selamat tanpa crash.
 */
function safeSetLocalStorage(key: string, data: any): void {
  if (typeof window === 'undefined') return;
  const rawStr = typeof data === 'string' ? data : JSON.stringify(data);
  try {
    localStorage.setItem(key, rawStr);
  } catch (err: any) {
    if (err?.name === 'QuotaExceededError' || err?.code === 22 || err?.number === -2147024882) {
      console.warn(`[LocalStorage] Quota penuh saat menyimpan ${key}. Membersihkan data URL gambar besar untuk cache lokal.`);
      try {
        const parsed = typeof data === 'string' ? JSON.parse(data) : data;
        if (Array.isArray(parsed)) {
          const sanitized = parsed.map((item: any) => {
            if (item && Array.isArray(item.attachments)) {
              return {
                ...item,
                attachments: item.attachments.map((att: any) => ({
                  ...att,
                  url: att.url && att.url.length > 500 ? '[local_cache_omitted_data_url]' : att.url
                }))
              };
            }
            return item;
          });
          localStorage.setItem(key, JSON.stringify(sanitized));
        }
      } catch (e) {
        console.error(`[LocalStorage] Gagal memangkas cache untuk ${key}:`, e);
      }
    }
  }
}

const VALID_DB_AGENDA_CATEGORIES = new Set([
  'meeting',
  'operasional',
  'project',
  'supplier',
  'urgent',
  'umum',
]);

/**
 * Helper untuk menyisipkan metadata ekstra (color, google_event_id, source, custom_category) ke description
 * agar tersimpan aman di Supabase tanpa terkena error kolom tidak ada (PGRST204) atau check constraint (23514).
 */
function encodeAgendaMetadata(
  description: string,
  meta: {
    color?: string;
    google_event_id?: string;
    source?: string;
    custom_category?: string;
    agenda_type?: AgendaCalendarType;
    distribution_info?: AgendaDistributionInfo;
  }
): string {
  const clean = (description || '').replace(/<!--wms_meta:[\s\S]*?-->/g, '').trim();
  const hasDistInfo = Boolean(
    meta.distribution_info &&
      (meta.distribution_info.store_target ||
        meta.distribution_info.expedition ||
        meta.distribution_info.total_koli ||
        meta.distribution_info.total_qty ||
        meta.distribution_info.dist_status ||
        meta.distribution_info.notes)
  );
  const hasMeta = Boolean(
    meta.color ||
      meta.google_event_id ||
      meta.custom_category ||
      (meta.agenda_type && meta.agenda_type !== 'event') ||
      hasDistInfo ||
      (meta.source && meta.source !== 'wms')
  );
  if (!hasMeta) return clean;
  return `${clean}${clean ? '\n' : ''}<!--wms_meta:${JSON.stringify(meta)}-->`;
}

/**
 * Helper untuk mengekstrak metadata ekstra dari description saat fetch dari Supabase
 */
function decodeAgendaMetadata(rawDescription: string): {
  description: string;
  meta: {
    color?: string;
    google_event_id?: string;
    source?: string;
    custom_category?: string;
    agenda_type?: AgendaCalendarType;
    distribution_info?: AgendaDistributionInfo;
  };
} {
  if (!rawDescription) return { description: '', meta: {} };
  const match = rawDescription.match(/<!--wms_meta:([\s\S]*?)-->/);
  if (!match) return { description: rawDescription, meta: {} };
  try {
    const meta = JSON.parse(match[1]);
    const cleanDesc = rawDescription.replace(/<!--wms_meta:[\s\S]*?-->/g, '').trim();
    return { description: cleanDesc, meta };
  } catch {
    return { description: rawDescription, meta: {} };
  }
}

/**
 * Mengambil daftar agenda dari Supabase dengan fallback ke local cache
 */
export async function getAgendaEvents(): Promise<AgendaEvent[]> {
  try {
    const data = await supabaseFetch<any[]>('wms_agenda', 'GET', null, 'order=start_date.asc,start_time.asc');
    if (Array.isArray(data)) {
      const parsedData: AgendaEvent[] = data.map((item) => {
        const { description, meta } = decodeAgendaMetadata(item.description || '');
        return {
          ...item,
          description,
          category: meta.custom_category || item.category || 'umum',
          agenda_type: meta.agenda_type || (item.category === 'distribusi' ? 'distribusi' : 'event'),
          distribution_info: meta.distribution_info || undefined,
          color: item.color || meta.color || undefined,
          google_event_id: item.google_event_id || meta.google_event_id || undefined,
          source: item.source || meta.source || 'wms',
        };
      });

      // Sinkronkan dengan local cache agar perubahan lokal yang lebih baru atau belum tersinkron tidak hilang
      let merged = parsedData;
      if (typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem(LOCAL_AGENDA_KEY);
          if (cached) {
            const localList: AgendaEvent[] = JSON.parse(cached);
            if (Array.isArray(localList)) {
              const localMap = new Map<string, AgendaEvent>();
              localList.forEach((e) => {
                if (e.id) localMap.set(e.id, e);
              });
              merged = parsedData.map((remote) => {
                const local = localMap.get(remote.id);
                if (
                  local &&
                  local.updated_at &&
                  remote.updated_at &&
                  new Date(local.updated_at).getTime() > new Date(remote.updated_at).getTime()
                ) {
                  return local;
                }
                return remote;
              });

              const remoteIds = new Set(parsedData.map((r) => r.id));
              const remoteGoogleIds = new Set(
                parsedData.map((r) => r.google_event_id).filter(Boolean)
              );
              const unsyncedLocals = localList.filter(
                (l) =>
                  l.id &&
                  !l.id.startsWith('seed-agenda-') &&
                  !remoteIds.has(l.id) &&
                  (!l.google_event_id || !remoteGoogleIds.has(l.google_event_id))
              );
              if (unsyncedLocals.length > 0) {
                merged = [...merged, ...unsyncedLocals];
              }
            }
          }
        } catch {}
      }

      // Deduplikasi cerdas (anti duplikat id & google_event_id; title+date+time hanya jika tanpa ID unik / tabrakan cache)
      const seenIds = new Set<string>();
      const seenGoogleIds = new Set<string>();
      const seenSignatures = new Set<string>();
      const deduplicated: AgendaEvent[] = [];

      for (const item of merged) {
        if (!item.id || seenIds.has(item.id)) continue;
        seenIds.add(item.id);

        if (item.google_event_id) {
          if (seenGoogleIds.has(item.google_event_id)) continue;
          seenGoogleIds.add(item.google_event_id);
        }

        // Hanya deduplikasi berdasarkan judul+tanggal+waktu jika sumbernya google_calendar / seed tanpa google_event_id unik
        // agar 2 agenda WMS di hari yang sama (misal pagi & sore) tetap aman tersimpan.
        const timeSig = item.is_all_day ? 'allday' : `${item.start_time || ''}-${item.end_time || ''}`;
        const sigKey = `${(item.title || '').trim().toLowerCase().replace(/\s+/g, ' ')}_${item.start_date}_${timeSig}`;
        if (!isValidUUID(item.id) || item.source === 'google_calendar') {
          if (sigKey && seenSignatures.has(sigKey)) continue;
        }
        seenSignatures.add(sigKey);

        deduplicated.push(item);
      }

      deduplicated.sort((a, b) => {
        const dCmp = (a.start_date || '').localeCompare(b.start_date || '');
        if (dCmp !== 0) return dCmp;
        return (a.start_time || '').localeCompare(b.start_time || '');
      });

      safeSetLocalStorage(LOCAL_AGENDA_KEY, deduplicated);
      return deduplicated;
    }
  } catch (err) {
    console.info('Supabase wms_agenda offline/not yet migrated, using local cache:', err);
  }

  // Fallback ke localStorage
  if (typeof window !== 'undefined') {
    const cached = localStorage.getItem(LOCAL_AGENDA_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }

    // Baseline Seed jika storage kosong
    const seed = getDefaultAgendaSeed();
    safeSetLocalStorage(LOCAL_AGENDA_KEY, seed);
    return seed;
  }

  return getDefaultAgendaSeed();
}

/**
 * Menyimpan / memperbarui agenda ke Supabase dan local cache
 */
export async function saveAgendaEvent(item: Partial<AgendaEvent>): Promise<AgendaEvent> {
  const SEED_UUID_MAP: Record<string, string> = {
    'seed-agenda-1': 'a0000000-0000-4000-8000-000000000001',
    'seed-agenda-2': 'a0000000-0000-4000-8000-000000000002',
    'seed-agenda-3': 'a0000000-0000-4000-8000-000000000003',
    'seed-agenda-4': 'a0000000-0000-4000-8000-000000000004',
    'seed-agenda-5': 'a0000000-0000-4000-8000-000000000005',
  };
  const effectiveId = item.id ? (SEED_UUID_MAP[item.id] || item.id) : undefined;
  const isExistingUuid = Boolean(effectiveId && isValidUUID(effectiveId));
  const id = isExistingUuid ? (effectiveId as string) : generateUUID();
  const nowIso = new Date().toISOString();

  // Smart multi-month & cross-year date normalization:
  // e.g. Jika mulai November 2026 dan selesai Februari 2026, user bermaksud Februari 2027 (tahun berikutnya)
  let startDate = item.start_date || getRelativeDateStr(0);
  let endDate = item.end_date || startDate;
  if (startDate && endDate && startDate > endDate) {
    const [sy, sm] = startDate.split('-').map(Number);
    const [ey, em] = endDate.split('-').map(Number);
    if (sy === ey && em < sm) {
      endDate = `${sy + 1}-${String(em).padStart(2, '0')}-${endDate.slice(8)}`;
    } else {
      // Inverted date protection
      const tmp = startDate;
      startDate = endDate;
      endDate = tmp;
    }
  }

  const rawCategory = String(item.category || 'umum').trim() || 'umum';
  const isStandardDbCategory = VALID_DB_AGENDA_CATEGORIES.has(rawCategory);
  const dbCategory = isStandardDbCategory ? rawCategory : 'umum';
  const customCategoryMeta = isStandardDbCategory ? undefined : rawCategory;

  const payload: AgendaEvent = {
    id,
    title: item.title || 'Agenda Baru',
    description: item.description || '',
    start_date: startDate,
    end_date: endDate,
    is_all_day: Boolean(item.is_all_day),
    start_time: item.start_time || '',
    end_time: item.end_time || '',
    category: rawCategory,
    color: item.color || undefined,
    location: item.location || '',
    pic: item.pic || '',
    project_id: item.project_id && isValidUUID(item.project_id) ? item.project_id : undefined,
    attachments: Array.isArray(item.attachments) ? item.attachments : [],
    google_event_id: item.google_event_id || undefined,
    source: item.source || 'wms',
    created_by: item.created_by || 'User',
    created_at: item.created_at || nowIso,
    updated_at: nowIso,
  };

  // Siapkan DB payload yang 100% kompatibel dengan schema tabel public.wms_agenda di Supabase
  // Metadata ekstra (color, google_event_id, source, custom_category) diamankan di dalam description
  const dbDescription = encodeAgendaMetadata(payload.description, {
    color: payload.color,
    google_event_id: payload.google_event_id,
    source: payload.source,
    custom_category: customCategoryMeta,
    agenda_type: item.agenda_type || (payload.category === 'distribusi' ? 'distribusi' : 'event'),
    distribution_info: item.distribution_info,
  });

  const dbPayload: Record<string, any> = {
    id,
    title: payload.title,
    description: dbDescription,
    start_date: payload.start_date,
    end_date: payload.end_date,
    is_all_day: payload.is_all_day,
    start_time: payload.start_time,
    end_time: payload.end_time,
    category: dbCategory,
    location: payload.location,
    pic: payload.pic,
    project_id: payload.project_id,
    attachments: payload.attachments,
    created_by: payload.created_by,
    created_at: payload.created_at,
    updated_at: payload.updated_at,
  };

  // 1. Simpan ke Supabase
  try {
    if (!isExistingUuid) {
      await supabaseFetch('wms_agenda', 'POST', [dbPayload]);
    } else {
      const updateData = { ...dbPayload };
      delete (updateData as any).id;
      const patchRes = await supabaseFetch<any[]>('wms_agenda', 'PATCH', updateData, `id=eq.${encodeURIComponent(id)}`);
      if (!Array.isArray(patchRes) || patchRes.length === 0) {
        await supabaseFetch('wms_agenda', 'POST', [dbPayload]);
      }
    }
  } catch (err) {
    console.warn('Gagal sync agenda ke Supabase (disimpan ke cache lokal):', err);
  }

  // 2. Simpan ke local cache
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(LOCAL_AGENDA_KEY);
      let list: AgendaEvent[] = cached ? JSON.parse(cached) : [];
      // Replace existing by UUID or legacy id (e.g. seed-agenda-*)
      const oldId = item.id;
      const idx = list.findIndex(
        (a) => a.id === id || (oldId && (a.id === oldId || a.id === effectiveId))
      );
      if (idx >= 0) {
        list[idx] = payload;
      } else {
        list.push(payload);
      }
      safeSetLocalStorage(LOCAL_AGENDA_KEY, list);
      window.dispatchEvent(new CustomEvent('wms_agenda_updated', { detail: { item: payload } }));
    } catch (e) {
      console.error('Local cache error:', e);
    }
  }

  return payload;
}

/**
 * Menghapus agenda dari Supabase dan local cache
 */
export async function deleteAgendaEvent(id: string): Promise<void> {
  const SEED_UUID_MAP: Record<string, string> = {
    'seed-agenda-1': 'a0000000-0000-4000-8000-000000000001',
    'seed-agenda-2': 'a0000000-0000-4000-8000-000000000002',
    'seed-agenda-3': 'a0000000-0000-4000-8000-000000000003',
    'seed-agenda-4': 'a0000000-0000-4000-8000-000000000004',
    'seed-agenda-5': 'a0000000-0000-4000-8000-000000000005',
  };
  const targetId = SEED_UUID_MAP[id] || id;

  if (isValidUUID(targetId)) {
    try {
      await supabaseFetch('wms_agenda', 'DELETE', null, `id=eq.${encodeURIComponent(targetId)}`);
      recordActivity({
        module: 'sistem',
        subModule: 'agenda',
        action: 'delete',
        severity: 'warning',
        entityType: 'agenda_event',
        entityId: id,
        summary: `Hapus agenda ${id}`,
      });
    } catch (err) {
      console.warn('Gagal hapus agenda di Supabase:', err);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(LOCAL_AGENDA_KEY);
      if (cached) {
        let list: AgendaEvent[] = JSON.parse(cached);
        list = list.filter(a => a.id !== id && a.id !== targetId);
        safeSetLocalStorage(LOCAL_AGENDA_KEY, list);
        window.dispatchEvent(new CustomEvent('wms_agenda_updated', { detail: { deletedId: id } }));
      }
    } catch (e) {
      console.error('Local cache error:', e);
    }
  }
}

/**
 * Mengambil daftar proyek dari Supabase dengan fallback ke local cache
 */
export async function getProjects(): Promise<ProjectItem[]> {
  try {
    const data = await supabaseFetch<ProjectItem[]>('wms_projects', 'GET', null, 'order=created_at.desc');
    if (Array.isArray(data)) {
      safeSetLocalStorage(LOCAL_PROJECTS_KEY, data);
      return data;
    }
  } catch (err) {
    console.info('Supabase wms_projects offline/not yet migrated, using local cache:', err);
  }

  // Fallback ke localStorage
  if (typeof window !== 'undefined') {
    const cached = localStorage.getItem(LOCAL_PROJECTS_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }

    const seed = getDefaultProjectsSeed();
    safeSetLocalStorage(LOCAL_PROJECTS_KEY, seed);
    return seed;
  }

  return getDefaultProjectsSeed();
}

/**
 * Menyimpan / memperbarui proyek ke Supabase dan local cache
 */
export async function saveProject(item: Partial<ProjectItem>): Promise<ProjectItem> {
  const SEED_PROJECT_UUID_MAP: Record<string, string> = {
    'seed-project-1': 'b0000000-0000-4000-8000-000000000001',
    'seed-project-2': 'b0000000-0000-4000-8000-000000000002',
    'seed-project-3': 'b0000000-0000-4000-8000-000000000003',
  };
  const effectiveId = item.id ? (SEED_PROJECT_UUID_MAP[item.id] || item.id) : undefined;
  const isExistingUuid = Boolean(effectiveId && isValidUUID(effectiveId));
  const id = isExistingUuid ? (effectiveId as string) : generateUUID();
  const nowIso = new Date().toISOString();

  let startDate = item.start_date || getRelativeDateStr(0);
  let deadline = item.deadline || getRelativeDateStr(14);
  if (startDate && deadline && deadline < startDate) {
    deadline = startDate;
  }

  const payload: ProjectItem = {
    id,
    title: item.title || 'Proyek Baru',
    description: item.description || '',
    status: item.status || 'in_progress',
    priority: item.priority || 'medium',
    category: item.category || 'Infrastruktur',
    pic: item.pic || '',
    start_date: startDate,
    deadline,
    progress: typeof item.progress === 'number' ? Math.max(0, Math.min(100, item.progress)) : 0,
    tasks: Array.isArray(item.tasks) ? item.tasks.filter(t => t && typeof t.title === 'string' && t.title.trim().length > 0) : [],
    attachments: Array.isArray(item.attachments) ? item.attachments : [],
    created_by: item.created_by || 'Warehouse',
    created_at: item.created_at || nowIso,
    updated_at: nowIso,
  };

  // Strict DB column whitelist matching public.wms_projects schema
  const dbPayload: Record<string, any> = {
    id: payload.id,
    title: payload.title,
    description: payload.description,
    status: payload.status,
    priority: payload.priority,
    category: payload.category,
    pic: payload.pic,
    start_date: payload.start_date,
    deadline: payload.deadline,
    progress: payload.progress,
    tasks: payload.tasks,
    attachments: payload.attachments,
    created_by: payload.created_by,
    created_at: payload.created_at,
    updated_at: payload.updated_at,
  };

  // 1. Simpan ke Supabase
  try {
    if (!isExistingUuid) {
      await supabaseFetch('wms_projects', 'POST', [dbPayload]);
    } else {
      const updateData = { ...dbPayload };
      delete updateData.id;
      const patchRes = await supabaseFetch<any[]>('wms_projects', 'PATCH', updateData, `id=eq.${encodeURIComponent(id)}`);
      if (!Array.isArray(patchRes) || patchRes.length === 0) {
        await supabaseFetch('wms_projects', 'POST', [dbPayload]);
      }
    }
  } catch (err) {
    console.warn('Gagal sync project ke Supabase (disimpan ke cache lokal):', err);
  }

  // 2. Simpan ke local cache
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(LOCAL_PROJECTS_KEY);
      let list: ProjectItem[] = cached ? JSON.parse(cached) : [];
      const oldId = item.id;
      const idx = list.findIndex(p => p.id === id || (oldId && (p.id === oldId || p.id === effectiveId)));
      if (idx >= 0) {
        list[idx] = payload;
      } else {
        list.unshift(payload);
      }
      safeSetLocalStorage(LOCAL_PROJECTS_KEY, list);
      window.dispatchEvent(new CustomEvent('wms_projects_updated', { detail: { item: payload } }));
    } catch (e) {
      console.error('Local cache error:', e);
    }
  }

  return payload;
}

/**
 * Menghapus proyek dari Supabase dan local cache
 */
export async function deleteProject(id: string): Promise<void> {
  const SEED_PROJECT_UUID_MAP: Record<string, string> = {
    'seed-project-1': 'b0000000-0000-4000-8000-000000000001',
    'seed-project-2': 'b0000000-0000-4000-8000-000000000002',
    'seed-project-3': 'b0000000-0000-4000-8000-000000000003',
  };
  const targetId = SEED_PROJECT_UUID_MAP[id] || id;

  if (isValidUUID(targetId)) {
    try {
      await supabaseFetch('wms_projects', 'DELETE', null, `id=eq.${encodeURIComponent(targetId)}`);
    } catch (err) {
      console.warn('Gagal hapus project di Supabase:', err);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(LOCAL_PROJECTS_KEY);
      if (cached) {
        let list: ProjectItem[] = JSON.parse(cached);
        list = list.filter(p => p.id !== id && p.id !== targetId);
        safeSetLocalStorage(LOCAL_PROJECTS_KEY, list);
        window.dispatchEvent(new CustomEvent('wms_projects_updated', { detail: { deletedId: id } }));
      }
    } catch {}
  }
}

const LOCAL_NOTES_KEY = 'wms_local_notes_v1';
const NOTE_META_REGEX = /\n?<!--WMS_NOTE_META:([\s\S]*?)-->$/;

function encodeNoteContentWithMeta(
  cleanContent: string,
  checklist?: NoteChecklistItem[],
  sortOrder?: number
): string {
  const clean = (cleanContent || '').replace(NOTE_META_REGEX, '');
  const hasChecklist = Array.isArray(checklist) && checklist.length > 0;
  const hasSortOrder = typeof sortOrder === 'number';
  if (!hasChecklist && !hasSortOrder) {
    return clean;
  }
  const metaJson = JSON.stringify({
    checklist: hasChecklist ? checklist : undefined,
    sort_order: hasSortOrder ? sortOrder : undefined,
  });
  return `${clean}\n<!--WMS_NOTE_META:${metaJson}-->`;
}

function decodeNoteRow(raw: any): NoteItem {
  const rawContent = typeof raw?.content === 'string' ? raw.content : '';
  const match = rawContent.match(NOTE_META_REGEX);
  let cleanContent = rawContent;
  let parsedChecklist: NoteChecklistItem[] | undefined = Array.isArray(raw?.checklist)
    ? raw.checklist
    : undefined;
  let parsedSortOrder: number | undefined =
    typeof raw?.sort_order === 'number' ? raw.sort_order : undefined;

  if (match && match[1]) {
    cleanContent = rawContent.replace(NOTE_META_REGEX, '');
    try {
      const meta = JSON.parse(match[1]);
      if (!parsedChecklist && Array.isArray(meta.checklist)) {
        parsedChecklist = meta.checklist;
      }
      if (parsedSortOrder === undefined && typeof meta.sort_order === 'number') {
        parsedSortOrder = meta.sort_order;
      }
    } catch {}
  }

  return {
    id: raw.id,
    title: raw.title || '',
    content: cleanContent,
    color: raw.color || 'yellow',
    checklist: parsedChecklist || [],
    sort_order: parsedSortOrder,
    created_by: raw.created_by || 'Warehouse',
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

function sortNoteItems(items: NoteItem[]): NoteItem[] {
  return [...items].sort((a, b) => {
    const aHasOrder = typeof a.sort_order === 'number';
    const bHasOrder = typeof b.sort_order === 'number';
    if (aHasOrder && bHasOrder && a.sort_order !== b.sort_order) {
      return a.sort_order! - b.sort_order!;
    }
    if (aHasOrder && !bHasOrder) return -1;
    if (!aHasOrder && bHasOrder) return 1;
    const tA = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tB = b.created_at ? new Date(b.created_at).getTime() : 0;
    return tB - tA;
  });
}

export async function getNotes(): Promise<NoteItem[]> {
  try {
    const data = await supabaseFetch< any[] >('wms_notes', 'GET', null, 'order=created_at.desc');
    if (Array.isArray(data)) {
      const decoded = sortNoteItems(data.map(decodeNoteRow));
      safeSetLocalStorage(LOCAL_NOTES_KEY, decoded);
      return decoded;
    }
  } catch (err) {
    console.info('Supabase wms_notes offline/not yet migrated, using local cache:', err);
  }

  // Fallback ke localStorage
  if (typeof window !== 'undefined') {
    const cached = localStorage.getItem(LOCAL_NOTES_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return sortNoteItems(parsed.map(decodeNoteRow));
        }
      } catch {}
    }
  }
  return [];
}

export async function saveNote(item: Partial<NoteItem>, silentEvent = false): Promise<NoteItem> {
  const isNew = !item.id;
  const id = item.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `note-${Date.now()}`);
  const now = new Date().toISOString();
  const cleanContent = (item.content || '').replace(NOTE_META_REGEX, '');
  const cleanChecklist = Array.isArray(item.checklist)
    ? item.checklist.filter(c => c && typeof c.text === 'string')
    : [];

  const payload: NoteItem = {
    id,
    title: item.title || '',
    content: cleanContent,
    color: item.color || 'yellow',
    checklist: cleanChecklist,
    sort_order: item.sort_order,
    created_by: item.created_by || 'Warehouse',
    created_at: isNew ? now : item.created_at || now,
    updated_at: now
  };

  const dbRow = {
    id: payload.id,
    title: payload.title,
    content: encodeNoteContentWithMeta(payload.content, payload.checklist, payload.sort_order),
    color: payload.color,
    created_by: payload.created_by,
    created_at: payload.created_at,
    updated_at: payload.updated_at,
  };

  try {
    if (isNew) {
      await supabaseFetch('wms_notes', 'POST', [dbRow]);
    } else {
      const { id: _id, ...updateData } = dbRow;
      await supabaseFetch('wms_notes', 'PATCH', updateData, `id=eq.${encodeURIComponent(id)}`);
    }
  } catch (err) {
    console.warn('Gagal simpan catatan di Supabase, fallback ke localStorage:', err);
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(LOCAL_NOTES_KEY);
      let list: NoteItem[] = [];
      if (cached) {
        list = JSON.parse(cached).map(decodeNoteRow);
      }
      
      if (isNew) {
        list = [payload, ...list.filter(n => n.id !== payload.id)];
      } else {
        list = list.map(n => n.id === payload.id ? payload : n);
      }
      
      const sorted = sortNoteItems(list);
      safeSetLocalStorage(LOCAL_NOTES_KEY, sorted);
      if (!silentEvent) {
        window.dispatchEvent(new CustomEvent('wms_notes_updated', { detail: { item: payload } }));
      }
    } catch {}
  }
  
  return payload;
}

export async function reorderNotes(orderedNotes: NoteItem[]): Promise<void> {
  const updatedList = orderedNotes.map((note, idx) => ({
    ...note,
    sort_order: idx,
  }));

  if (typeof window !== 'undefined') {
    safeSetLocalStorage(LOCAL_NOTES_KEY, updatedList);
  }

  try {
    await Promise.all(
      updatedList.map(n => saveNote(n, true))
    );
  } catch (err) {
    console.warn('Gagal menyimpan urutan catatan ke Supabase:', err);
  }
}

export async function deleteNote(id: string): Promise<void> {
  try {
    await supabaseFetch('wms_notes', 'DELETE', null, `id=eq.${encodeURIComponent(id)}`);
  } catch (err) {
    console.warn('Gagal hapus catatan di Supabase:', err);
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(LOCAL_NOTES_KEY);
      if (cached) {
        let list: NoteItem[] = JSON.parse(cached);
        list = list.filter(n => n.id !== id);
        safeSetLocalStorage(LOCAL_NOTES_KEY, list);
        window.dispatchEvent(new CustomEvent('wms_notes_updated', { detail: { deletedId: id } }));
      }
    } catch {}
  }
}

// ---------------------------------------------------------------------------
// PENERIMAAN RECOUNT QUEUE (MULTI-USER REALTIME CLOUD SYNC)
// ---------------------------------------------------------------------------

export interface RecountQueueCloudRecord {
  kode_produksi: string;
  catatan_petunjuk?: string;
  added_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface RecountQueueItemMeta {
  catatan_petunjuk?: string;
  added_at?: string;
  added_by?: string;
  qty_nota?: number | null;
  total_diterima?: number | null;
  selisih_nota?: number | null;
  auto_queued_from_nota?: boolean;
}

const LOCAL_STORAGE_RECOUNT_QUEUE_KEY = 'wms_recount_selected_queue';
const LOCAL_STORAGE_PRODUKSI_QTY_NOTA_KEY = 'wms_produksi_qty_nota_map';

/**
 * Mengambil cache sinkron Qty Nota Buyer per Kode Produksi dari LocalStorage
 */
export function getCachedProduksiQtyNotaMapSync(): Record<string, ProduksiQtyNotaRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_PRODUKSI_QTY_NOTA_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      return parsed;
    }
  } catch {}
  return {};
}

/**
 * Mengambil backup data Qty Nota Buyer dari Supabase Cloud (`wms_system_docs` key `produksi_qty_nota_map`)
 */
export async function fetchProduksiQtyNotaMapFromSupabase(): Promise<Record<string, ProduksiQtyNotaRecord>> {
  const localMap = getCachedProduksiQtyNotaMapSync();
  try {
    const doc = await supabaseFetch<SystemDoc[]>(
      'wms_system_docs',
      'GET',
      null,
      'section_id=eq.produksi_qty_nota_map'
    );
    if (doc && doc[0] && doc[0].content) {
      const parsed = JSON.parse(doc[0].content);
      if (typeof parsed === 'object' && parsed !== null) {
        const merged: Record<string, ProduksiQtyNotaRecord> = { ...localMap, ...parsed };
        if (typeof window !== 'undefined') {
          localStorage.setItem(LOCAL_STORAGE_PRODUKSI_QTY_NOTA_KEY, JSON.stringify(merged));
        }
        return merged;
      }
    }
  } catch (err) {
    console.warn('Fallback fetch produksi_qty_nota_map dari local cache:', err);
  }
  return localMap;
}

/**
 * Menyimpan / mem-backup data Qty Nota Buyer ke Supabase Cloud (`wms_system_docs` key `produksi_qty_nota_map`)
 */
export async function saveProduksiQtyNotaMapToSupabase(
  notaMap: Record<string, ProduksiQtyNotaRecord>,
  updatedBy = 'Buyer Sheet Sync'
): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_STORAGE_PRODUKSI_QTY_NOTA_KEY, JSON.stringify(notaMap));
      window.dispatchEvent(
        new CustomEvent('wms_produksi_qty_nota_updated', {
          detail: { notaMap },
        })
      );
    } catch {}
  }

  const nowIso = new Date().toISOString();
  try {
    await supabaseFetch(
      'wms_system_docs',
      'POST',
      [
        {
          section_id: 'produksi_qty_nota_map',
          content: JSON.stringify(notaMap),
          updated_at: nowIso,
          updated_by: updatedBy,
        },
      ],
      'on_conflict=section_id',
      true
    );
  } catch (err) {
    console.warn('Gagal mem-backup produksi_qty_nota_map ke Supabase:', err);
  }
}

/**
 * Mengambil antrian hitung ulang produksi terpusat dari Supabase.
 * Sinkron untuk seluruh tim/user sehingga siapapun yang memanggil kode langsung terlihat oleh user lain.
 */
export async function fetchPenerimaanRecountQueueFromSupabase(): Promise<Record<string, RecountQueueItemMeta>> {
  let resultMap: Record<string, RecountQueueItemMeta> = {};

  // 1. Coba fetch dari wms_system_docs key 'recount_active_queue' terlebih dahulu (menyimpan metadata lengkap termasuk qty_nota & selisih_nota)
  try {
    const doc = await supabaseFetch<SystemDoc[]>(
      'wms_system_docs',
      'GET',
      null,
      'section_id=eq.recount_active_queue'
    );
    if (doc && doc[0] && doc[0].content) {
      const parsed = JSON.parse(doc[0].content);
      if (typeof parsed === 'object' && parsed !== null) {
        resultMap = { ...parsed };
      }
    }
  } catch (err) {
    console.warn('Fallback fetch queue dari wms_system_docs error:', err);
  }

  // 2. Gabungkan juga dengan tabel khusus `penerimaan_recount_queue`
  try {
    const rows = await supabaseFetch<RecountQueueCloudRecord[]>(
      'penerimaan_recount_queue',
      'GET',
      null,
      'select=*&order=created_at.desc'
    );
    if (Array.isArray(rows) && rows.length > 0) {
      rows.forEach((r) => {
        if (r.kode_produksi) {
          const codeKey = r.kode_produksi.toUpperCase();
          resultMap[codeKey] = {
            ...resultMap[codeKey],
            catatan_petunjuk: r.catatan_petunjuk || resultMap[codeKey]?.catatan_petunjuk || '',
            added_at: r.created_at || r.updated_at || resultMap[codeKey]?.added_at,
            added_by: r.added_by || resultMap[codeKey]?.added_by,
          };
        }
      });
    }
  } catch (err) {
    // Fallback jika tabel khusus belum dimigrasi
  }

  if (Object.keys(resultMap).length > 0) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_RECOUNT_QUEUE_KEY, JSON.stringify(resultMap));
    }
    return resultMap;
  }

  // 3. Fallback: baca dari local cache jika offline
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_RECOUNT_QUEUE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed === 'object' && parsed !== null) {
          return parsed;
        }
      }
    } catch {}
  }

  return resultMap;
}

/**
 * Menyimpan / memperbarui daftar antrian hitung ulang ke database Supabase agar langsung tersinkronisasi ke semua user.
 */
export async function savePenerimaanRecountQueueToSupabase(
  queueMap: Record<string, RecountQueueItemMeta>
): Promise<void> {
  // Deteksi kode produksi baru yang baru saja dimasukkan ke antrian hitung ulang
  let previousCodes = new Set<string>();
  if (typeof window !== 'undefined') {
    try {
      const prevRaw = localStorage.getItem(LOCAL_STORAGE_RECOUNT_QUEUE_KEY);
      if (prevRaw) {
        const prevParsed = JSON.parse(prevRaw);
        if (prevParsed && typeof prevParsed === 'object') {
          Object.keys(prevParsed).forEach((k) => previousCodes.add(k.trim().toUpperCase()));
        }
      }
    } catch {}
  }

  // Update local cache & dispatch local event
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_STORAGE_RECOUNT_QUEUE_KEY, JSON.stringify(queueMap));
      window.dispatchEvent(
        new CustomEvent('wms_recount_queue_updated', {
          detail: { queueMap },
        })
      );
    } catch {}
  }

  const nowIso = new Date().toISOString();
  const queueArray = Object.keys(queueMap).map((code) => ({
    kode_produksi: code.toUpperCase(),
    catatan_petunjuk: queueMap[code]?.catatan_petunjuk || '',
    added_by: queueMap[code]?.added_by || 'User',
    created_at: queueMap[code]?.added_at || nowIso,
    updated_at: nowIso,
  }));

  const newlyAddedItems = queueArray.filter((item) => !previousCodes.has(item.kode_produksi));
  if (newlyAddedItems.length > 0) {
    newlyAddedItems.forEach((item) => {
      globalRealtimeStore.markOrderSubmittedLocally(`RECOUNT_${item.kode_produksi}`);
    });
    globalRealtimeStore
      .broadcastEvent('new_recount_queue', {
        items: newlyAddedItems,
        queueMap,
      })
      .catch(() => {});
  }

  // 1. Simpan ke tabel khusus `penerimaan_recount_queue`
  let savedToDedicatedTable = false;
  try {
    await supabaseFetch('penerimaan_recount_queue', 'DELETE', null, 'kode_produksi=neq.DUMMY');
    if (queueArray.length > 0) {
      await supabaseFetch('penerimaan_recount_queue', 'POST', queueArray);
    }
    savedToDedicatedTable = true;
  } catch (err) {
    // Fallback simpan ke wms_system_docs
  }

  // 2. Selalu sinkronkan juga ke wms_system_docs untuk redundansi & compatibility
  try {
    await supabaseFetch(
      'wms_system_docs',
      'POST',
      [
        {
          section_id: 'recount_active_queue',
          content: JSON.stringify(queueMap),
          updated_at: nowIso,
          updated_by: 'WMS Auditor',
        },
      ],
      'on_conflict=section_id',
      true
    );
  } catch (docErr) {
    if (!savedToDedicatedTable) {
      console.warn('Gagal simpan antrian hitung ulang ke Supabase:', docErr);
    }
  }
}


export { getRecountAuditMap, saveRecountAuditRecord, fetchRecountAuditMapFromCloud } from './settings';

// ============================================================
// MODUL TASK DELEGASI TERPISAH (wms_tasks)
// ============================================================
const LOCAL_DELEGATED_TASKS_KEY = 'wms_delegated_tasks_v1';
const DOC_DELEGATED_TASKS_SECTION = 'wms_delegated_tasks';

function sortDelegatedTasks(list: DelegatedTask[]): DelegatedTask[] {
  const statusWeight: Record<string, number> = { in_progress: 0, pending: 1, completed: 2 };
  const prioWeight: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  return [...list].sort((a, b) => {
    const sw = (statusWeight[a.status] ?? 9) - (statusWeight[b.status] ?? 9);
    if (sw !== 0) return sw;
    const pw = (prioWeight[a.priority] ?? 9) - (prioWeight[b.priority] ?? 9);
    if (pw !== 0) return pw;
    return (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '');
  });
}

async function saveTasksToSystemDocsFallback(tasks: DelegatedTask[], actor: string): Promise<void> {
  try {
    await supabaseFetch(
      'wms_system_docs',
      'POST',
      [
        {
          section_id: DOC_DELEGATED_TASKS_SECTION,
          content: JSON.stringify(tasks),
          updated_at: new Date().toISOString(),
          updated_by: actor || 'WMS Task',
        },
      ],
      'on_conflict=section_id',
      true
    );
  } catch (err) {
    console.warn('Fallback sync wms_delegated_tasks ke wms_system_docs gagal:', err);
  }
}

export async function getDelegatedTasks(): Promise<DelegatedTask[]> {
  // 1. Coba tabel dedicated wms_tasks
  try {
    const rows = await supabaseFetch<any[]>('wms_tasks', 'GET', null, 'order=updated_at.desc');
    if (Array.isArray(rows)) {
      const normalized: DelegatedTask[] = rows.map((r) => ({
        id: String(r.id),
        title: String(r.title || ''),
        description: r.description || '',
        status: (['pending', 'in_progress', 'completed'].includes(r.status) ? r.status : 'pending') as DelegatedTask['status'],
        priority: (['low', 'medium', 'high', 'urgent'].includes(r.priority) ? r.priority : 'medium') as DelegatedTask['priority'],
        due_date: r.due_date || undefined,
        assigned_to_id: String(r.assigned_to_id || ''),
        assigned_to_name: String(r.assigned_to_name || ''),
        assigned_to_role: r.assigned_to_role || '',
        assigned_by: String(r.assigned_by || ''),
        work_report: r.work_report || '',
        report_attachments: Array.isArray(r.report_attachments) ? r.report_attachments : [],
        started_at: r.started_at || undefined,
        completed_at: r.completed_at || undefined,
        project_id: r.project_id || undefined,
        created_at: r.created_at || undefined,
        updated_at: r.updated_at || undefined,
      }));
      const sorted = sortDelegatedTasks(normalized);
      safeSetLocalStorage(LOCAL_DELEGATED_TASKS_KEY, sorted);
      return sorted;
    }
  } catch {
    // Fallback ke wms_system_docs jika tabel wms_tasks belum dibuat
  }

  // 2. Fallback ke wms_system_docs
  try {
    const docs = await supabaseFetch<any[]>(
      'wms_system_docs',
      'GET',
      null,
      `section_id=eq.${encodeURIComponent(DOC_DELEGATED_TASKS_SECTION)}`
    );
    if (Array.isArray(docs) && docs.length > 0 && docs[0]?.content) {
      const parsed = JSON.parse(docs[0].content);
      if (Array.isArray(parsed)) {
        const sorted = sortDelegatedTasks(parsed);
        safeSetLocalStorage(LOCAL_DELEGATED_TASKS_KEY, sorted);
        return sorted;
      }
    }
  } catch {
    // Fallback ke localStorage
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(LOCAL_DELEGATED_TASKS_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return sortDelegatedTasks(parsed);
      }
    } catch {}
  }

  return [];
}

export async function saveDelegatedTask(item: Partial<DelegatedTask>): Promise<DelegatedTask> {
  const nowIso = new Date().toISOString();
  const isExistingUuid = Boolean(item.id && isValidUUID(item.id));
  const id = isExistingUuid ? String(item.id) : generateUUID();

  const payload: DelegatedTask = {
    id,
    title: String(item.title || '').trim(),
    description: String(item.description || '').trim(),
    status: item.status || 'pending',
    priority: item.priority || 'medium',
    due_date: item.due_date || undefined,
    assigned_to_id: String(item.assigned_to_id || '').trim(),
    assigned_to_name: String(item.assigned_to_name || '').trim(),
    assigned_to_role: item.assigned_to_role || '',
    assigned_by: String(item.assigned_by || 'Admin').trim(),
    work_report: item.work_report || '',
    report_attachments: Array.isArray(item.report_attachments) ? item.report_attachments : [],
    started_at: item.started_at || undefined,
    completed_at: item.completed_at || undefined,
    project_id: item.project_id && isValidUUID(item.project_id) ? item.project_id : undefined,
    created_at: item.created_at || nowIso,
    updated_at: nowIso,
  };

  let savedToDedicatedTable = false;
  try {
    const dbPayload: Record<string, any> = {
      ...payload,
      due_date: payload.due_date || null,
      started_at: payload.started_at || null,
      completed_at: payload.completed_at || null,
      project_id: payload.project_id || null,
    };
    if (!isExistingUuid) {
      await supabaseFetch('wms_tasks', 'POST', [dbPayload]);
    } else {
      const patchData = { ...dbPayload };
      delete patchData.id;
      const patchRes = await supabaseFetch<any[]>('wms_tasks', 'PATCH', patchData, `id=eq.${encodeURIComponent(id)}`);
      if (!Array.isArray(patchRes) || patchRes.length === 0) {
        await supabaseFetch('wms_tasks', 'POST', [dbPayload]);
      }
    }
    savedToDedicatedTable = true;
  } catch {
    // Fallback ke wms_system_docs
  }

  const currentList = await getDelegatedTasks().catch(() => []);
  const existingIdx = currentList.findIndex((t) => t.id === id);
  const nextList =
    existingIdx >= 0
      ? currentList.map((t, idx) => (idx === existingIdx ? payload : t))
      : [payload, ...currentList];
  const sorted = sortDelegatedTasks(nextList);
  safeSetLocalStorage(LOCAL_DELEGATED_TASKS_KEY, sorted);

  if (!savedToDedicatedTable) {
    await saveTasksToSystemDocsFallback(sorted, payload.assigned_by);
  }

  return payload;
}

export async function deleteDelegatedTask(id: string): Promise<void> {
  if (!id) return;
  let deletedFromTable = false;
  try {
    if (isValidUUID(id)) {
      await supabaseFetch('wms_tasks', 'DELETE', null, `id=eq.${encodeURIComponent(id)}`);
      deletedFromTable = true;
    }
  } catch {}

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(LOCAL_DELEGATED_TASKS_KEY);
      const list: DelegatedTask[] = cached ? JSON.parse(cached) : [];
      const nextList = list.filter((t) => t.id !== id);
      safeSetLocalStorage(LOCAL_DELEGATED_TASKS_KEY, nextList);
      if (!deletedFromTable) {
        await saveTasksToSystemDocsFallback(nextList, 'WMS Task');
      }
    } catch {}
  }
}
