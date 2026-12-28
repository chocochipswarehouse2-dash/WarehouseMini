/**
 * Inventory data model (pure logic, no React, no localStorage, no network).
 *
 * Two data sources are joined per SKU:
 *  1. DealPOS / Master Produk  -> `productCatalog` (ProductItem: d, b, q, dealpos_channels)
 *  2. Stok Fisik Rak            -> `stok_real_fisik` rows (StockRealtimeItem, derived from log_produk)
 *
 * Performance rules (the reason this file exists):
 *  - Catalog parsing is cached per ProductItem object (WeakMap) -> an unchanged item is never re-parsed.
 *  - Stock aggregation is cached per SKU row-array (WeakMap)    -> a realtime delta only recomputes the touched SKU.
 *  - Composed rows are cached per (catalog base + stock aggregate) -> unchanged rows keep object identity,
 *    so memoised React rows do not re-render and the sorted order stays stable.
 *  - Search text is precomputed once per row; sorting happens once per (rows, sortOption), not per keystroke.
 */
import type { ProductItem, StockRealtimeItem } from '../../types';
import { isCorruptedSku } from '../../utils/anomalyUtils';
import { isDummyProduct, getAreaFromLokasi, getPickingPriority, getRegisteredAreaRule } from '../../services/supabase';
import {
  cleanProductName,
  extractCleanSizeToken,
  extractSizeFromSku,
  isRealSize,
  resolveProductName,
  resolveProductDisplaySize,
  inferCategoryFromProductName,
  lookupCategoryByName,
  isCorruptedColorCodeSize,
} from '../../utils/sortUtils';
import { compileLocationFilter, type LocationBlockOption } from '../../utils/locationFilterUtils';
import {
  DEFAULT_DEALPOS_COMPARISON_GROUPS,
  type DealposComparisonGroup,
  type RackZoneColor,
} from '../../services/rackCapacityService';
import {
  buildSkuLocReservationKey,
  type BinReservationSummary,
} from '../../services/stockReservationService';

// ========================================================
// CONSTANTS (kolom area sesuai spesifikasi WMS / DealPOS)
// ========================================================
export const KOMPARASI_5 = ['MAP', 'LIVE', 'STUDIO', 'PERMAK', 'DEFECT'] as const;
export type KomparasiKey = (typeof KOMPARASI_5)[number];

export const OFFLINE_COLS = ['WH', 'QC', 'GA', 'LOG'] as const;
export const STORE_COLS = [
  'LMP', 'MKG', 'BTS', 'CPJ', 'CWS', 'LWS', 'DPM', 'PHB', 'PMS', 'NSJ', 'PIM', 'SPM', 'GAIA', 'GST', 'LVL',
] as const;
export const ONLINE_COLS = ['WEB', 'SHP', 'TPD', 'TTK', 'LZD', 'WOO'] as const;
export const ALL_AREA_COLS = [...OFFLINE_COLS, ...STORE_COLS, ...ONLINE_COLS] as const;

export const KOMPARASI_LABEL: Record<KomparasiKey, string> = {
  MAP: 'MAP (Gudang Utama)',
  LIVE: 'LIVE (Shopee / TikTok)',
  STUDIO: 'STUDIO (Sample)',
  PERMAK: 'PERMAK / CUCI',
  DEFECT: 'DEFECT',
};

export type AreaFilterType = 'ALL' | 'GUDANG' | 'STORE' | 'ONLINE' | 'OFFLINE';
export const ALL_AREAS: AreaFilterType[] = ['ALL', 'GUDANG', 'STORE', 'ONLINE', 'OFFLINE'];

export type InventorySortOption =
  | 'NAME_ASC'
  | 'NAME_DESC'
  | 'KATEGORI_ASC'
  | 'KATEGORI_DESC'
  | 'SIZE_ASC'
  | 'SIZE_DESC'
  | 'SKU_ASC'
  | 'SKU_DESC'
  | 'AREA_ASC'
  | 'AREA_DESC'
  | 'GEDUNG_ASC'
  | 'GEDUNG_DESC'
  | 'QTY_DESC'
  | 'QTY_ASC'
  | 'LOC_ASC'
  | 'LOC_DESC'
  | 'FISIK_DESC'
  | 'FISIK_ASC'
  | 'DIPESAN_DESC'
  | 'DIPESAN_ASC'
  | 'TERSEDIA_DESC'
  | 'TERSEDIA_ASC'
  | 'DP_DESC'
  | 'DP_ASC'
  | 'SELISIH_DESC'
  | 'SELISIH_ASC';

export type QtyFilterOperator = 'ALL' | 'EQ' | 'GT' | 'GTE' | 'LT' | 'LTE' | 'BETWEEN';

export interface QtyColumnFilter {
  op: QtyFilterOperator;
  val?: number;
  max?: number;
}

export interface InventoryQtyFilters {
  dp?: QtyColumnFilter;
  fisik?: QtyColumnFilter;
  dipesan?: QtyColumnFilter;
  tersedia?: QtyColumnFilter;
}

export function isQtyFilterActive(f?: QtyColumnFilter): boolean {
  if (!f || f.op === 'ALL') return false;
  if (f.op === 'BETWEEN') {
    return (typeof f.val === 'number' && Number.isFinite(f.val)) || (typeof f.max === 'number' && Number.isFinite(f.max));
  }
  return typeof f.val === 'number' && Number.isFinite(f.val);
}

export function hasAnyActiveQtyFilter(filters?: InventoryQtyFilters): boolean {
  if (!filters) return false;
  return (
    isQtyFilterActive(filters.dp) ||
    isQtyFilterActive(filters.fisik) ||
    isQtyFilterActive(filters.dipesan) ||
    isQtyFilterActive(filters.tersedia)
  );
}

export function matchesQtyFilter(value: number, filter?: QtyColumnFilter): boolean {
  if (!isQtyFilterActive(filter)) return true;
  const v = Number(value) || 0;
  const target = Number(filter!.val);
  switch (filter!.op) {
    case 'EQ':
      return v === target;
    case 'GT':
      return v > target;
    case 'GTE':
      return v >= target;
    case 'LT':
      return v < target;
    case 'LTE':
      return v <= target;
    case 'BETWEEN': {
      const hasMin = typeof filter!.val === 'number' && Number.isFinite(filter!.val);
      const hasMax = typeof filter!.max === 'number' && Number.isFinite(filter!.max);
      if (hasMin && v < filter!.val!) return false;
      if (hasMax && v > filter!.max!) return false;
      return true;
    }
    default:
      return true;
  }
}

export function formatQtyFilterBadge(label: string, filter?: QtyColumnFilter): string {
  if (!isQtyFilterActive(filter)) return '';
  const op = filter!.op;
  const v = filter!.val;
  const m = filter!.max;
  if (op === 'EQ') return `${label} = ${v}`;
  if (op === 'GT') return `${label} > ${v}`;
  if (op === 'GTE') return `${label} ≥ ${v}`;
  if (op === 'LT') return `${label} < ${v}`;
  if (op === 'LTE') return `${label} ≤ ${v}`;
  if (op === 'BETWEEN') {
    if (typeof v === 'number' && typeof m === 'number') return `${label} ${v}–${m}`;
    if (typeof v === 'number') return `${label} ≥ ${v}`;
    if (typeof m === 'number') return `${label} ≤ ${m}`;
  }
  return label;
}

const SIZE_ORDER_MAP: Record<string, number> = {
  ALL: 0, DEFAULT: 1, FREE: 2, XS: 3, S: 4, M: 5, L: 6, XL: 7, XXL: 8, '3XL': 9, '4XL': 10,
};
export const getSizeOrder = (size: string): number => {
  const v = SIZE_ORDER_MAP[String(size || '').toUpperCase()];
  return v !== undefined ? v : 99;
};

// ========================================================
// TYPES
// ========================================================
export interface LocEntry {
  name: string;
  qty: number;
  neg: boolean;
}

/** Catalog (DealPOS / master produk) side of a row. Independent from physical stock. */
export interface CatalogBase {
  sku: string;
  produk: string;
  kategori: string;
  size: string;
  sizeOrder: number;
  pLower: string;
  skuLower: string;
  headSearch: string;
  dp: Record<KomparasiKey, number>;
  dpTotal: number;
  channels: Record<string, number>;
  /** Seluruh channel DealPOS numerik (MAP, LIVE, STUDIO, PERMAK, DEFECT, WH, QC, store, online, & kolom kustom) */
  allDealposChannels: Record<string, number>;
  channelActive: boolean;
}

/** Physical stock side of a row, aggregated from stok_real_fisik rows of ONE sku. */
export interface SkuStock {
  fisik: Record<KomparasiKey, number>;
  total: number;
  locs: LocEntry[];
  locStr: string;
}

export interface InventoryRow {
  sku: string;
  produk: string;
  size: string;
  sizeOrder: number;
  pLower: string;
  skuLower: string;
  sizeLower?: string;
  locCodesLower?: string[];
  fisik: Record<KomparasiKey, number>;
  totalFisik: number;
  dp: Record<KomparasiKey, number>;
  totalDp: number;
  /** Fisik gudang (semua area) dikurangi DealPOS (semua area). Lihat computeSelisih. */
  selisih: number;
  channels: Record<string, number>;
  locs: LocEntry[];
  locStr: string;
  search: string;
  /** true bila ada angka non-nol di fisik, DealPOS komparasi, atau channel DealPOS */
  active: boolean;
}

// ========================================================
// HELPERS
// ========================================================
const toNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** First non-nullish numeric value, scanning sources in order then keys in order. */
const pickNum = (sources: Array<Record<string, any> | undefined | null>, keys: readonly string[]): number | undefined => {
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    if (!s) continue;
    for (let j = 0; j < keys.length; j++) {
      const v = s[keys[j]];
      if (v !== undefined && v !== null) return toNum(v);
    }
  }
  return undefined;
};

/**
 * Definisi selisih. Ubah di SATU tempat ini bila aturan bisnis berubah.
 * Sekarang: like-for-like, total fisik gudang (MAP+LIVE+STUDIO+PERMAK+DEFECT) - total DealPOS (5 area yang sama).
 */
export const computeSelisih = (totalFisik: number, totalDp: number): number => totalFisik - totalDp;

const emptyKomparasi = (): Record<KomparasiKey, number> => ({ MAP: 0, LIVE: 0, STUDIO: 0, PERMAK: 0, DEFECT: 0 });

// ========================================================
// CATALOG (DEALPOS) SIDE
// ========================================================
const baseCache = new WeakMap<object, CatalogBase | null>();

function isListableSku(sku: string): boolean {
  if (!sku) return false;
  if (isCorruptedSku(sku)) return false;
  if (sku.startsWith('#') || sku.includes('#') || sku === 'KOLI' || sku === 'BOX') return false;
  return true;
}

function parseCatalogItem(item: ProductItem): CatalogBase | null {
  if (!item || isDummyProduct(item)) return null;
  const sku = String(item.k || (item as any).sku || '').trim().toUpperCase();
  if (!isListableSku(sku)) return null;

  // Master Produk murni DealPOS: abaikan placeholder tanpa nama produk resmi
  const rawName = String(item.p || item.n || (item as any).nama_produk || '').trim();
  if (!rawName) return null;
  const produk = resolveProductName(sku, rawName, item as any) || cleanProductName(rawName) || rawName;

  // Kategori: dari master produk DealPOS
  const rawCat = String(item.kategori || item.category || (item as any).c || (item as any).jenis || '').trim();
  let kategori = rawCat && rawCat !== '-' && rawCat !== 'Apparel' && rawCat.toUpperCase() !== 'PHYSICAL STOCK' ? rawCat : (rawCat || 'CLOTHING');
  if (kategori.toUpperCase() === 'PHYSICAL STOCK') {
    kategori = lookupCategoryByName(produk) || inferCategoryFromProductName(produk) || 'CLOTHING';
  }

  // Pure VLOOKUP: ukuran = nilai master_produk APA ADANYA (Default tetap Default, ALL tetap ALL).
  const size = String(item.s || (item as any).size || '').trim() || '-';
  const dpRaw = isObj(item.dealpos_channels) ? (item.dealpos_channels as Record<string, any>) : {};
  const dpD = isObj(dpRaw.d) ? dpRaw.d : undefined;
  const dpCabang = isObj(dpRaw.cabang) ? dpRaw.cabang : undefined;
  const dpB = isObj(dpRaw.b) ? dpRaw.b : undefined;

  const d: Record<string, any> = { ...dpRaw, ...(dpD || {}), ...(isObj(item.d) ? item.d : {}) };
  const b: Record<string, any> = { ...dpRaw, ...(dpCabang || {}), ...(dpB || {}), ...(isObj(item.b) ? item.b : {}) };

  const src = [d, dpRaw, dpD, item as Record<string, any>];
  const dp = emptyKomparasi();
  dp.MAP = pickNum(src, ['MAP', 'Gudang Utama', 'Marketplace', 'stokMap', 'q']) ?? toNum(item.q || item.stokMap);
  dp.LIVE = pickNum(src, ['LIVE', 'Barang Live', 'Sample Live', 'stokLive', 'stokShp', 'stokTtk']) ?? 0;
  dp.STUDIO = pickNum(src, ['STUDIO', 'Sample Studio', 'stokStudio']) ?? 0;
  dp.PERMAK = pickNum(src, ['PERMAK', 'Permak / Cuci', 'Permak']) ?? 0;
  dp.DEFECT = pickNum(src, ['DEFECT', 'Barang Cacat', 'Diskon Defect', 'Cacat']) ?? 0;
  const dpTotal = dp.MAP + dp.LIVE + dp.STUDIO + dp.PERMAK + dp.DEFECT;

  const channels: Record<string, number> = {};
  let channelActive = false;
  const chanSrc = [b, d, dpRaw, dpCabang, dpB];
  for (let i = 0; i < ALL_AREA_COLS.length; i++) {
    const code = ALL_AREA_COLS[i];
    const v = pickNum(chanSrc, [code]) ?? 0;
    channels[code] = v;
    if (v !== 0) channelActive = true;
  }

  // Kumpulkan SEMUA channel DealPOS numerik untuk mendukung komparasi kustom bebas
  const allDealposChannels: Record<string, number> = {
    MAP: dp.MAP,
    LIVE: dp.LIVE,
    STUDIO: dp.STUDIO,
    PERMAK: dp.PERMAK,
    DEFECT: dp.DEFECT,
    ...channels,
  };
  const SKIP_META_KEYS = new Set([
    'TP', 'PRICE', 'UNITPRICE', 'HARGA', 'COST', 'HPP', 'D', 'B', 'CABANG',
    'UPDATED_AT', 'CREATED_AT', 'ID', 'SKU', 'K', 'P', 'N', 'S', 'Q', 'C',
    'TOTAL', 'STOK_TOTAL', 'CATEGORY', 'KATEGORI', 'NAME', 'PRODUK',
  ]);
  for (let sIdx = 0; sIdx < chanSrc.length; sIdx++) {
    const obj = chanSrc[sIdx];
    if (!obj) continue;
    const keys = Object.keys(obj);
    for (let kIdx = 0; kIdx < keys.length; kIdx++) {
      const rawKey = keys[kIdx];
      const upperKey = rawKey.trim().toUpperCase();
      if (!upperKey || SKIP_META_KEYS.has(upperKey)) continue;
      const val = obj[rawKey];
      if (val === null || val === undefined || typeof val === 'object' || typeof val === 'boolean') continue;
      const numVal = Number(val);
      if (!Number.isFinite(numVal)) continue;
      if (allDealposChannels[upperKey] === undefined || (allDealposChannels[upperKey] === 0 && numVal !== 0)) {
        allDealposChannels[upperKey] = numVal;
      }
      if (numVal !== 0) channelActive = true;
    }
  }

  const pLower = produk.toLowerCase();
  const skuLower = sku.toLowerCase();
  return {
    sku,
    produk,
    kategori,
    size,
    sizeOrder: getSizeOrder(size),
    pLower,
    skuLower,
    headSearch: `${pLower} ${skuLower} ${kategori.toLowerCase()} ${size.toLowerCase()}`,
    dp,
    dpTotal,
    channels,
    allDealposChannels,
    channelActive,
  };
}

export interface DiscoveredDealposChannel {
  code: string;
  label: string;
  category: 'GUDANG' | 'ONLINE' | 'STORE' | 'LAINNYA';
  activeSkuCount: number;
}

const KNOWN_CHANNEL_LABELS: Record<string, string> = {
  MAP: 'MAP (Gudang Utama)',
  LIVE: 'LIVE (Shopee / TikTok)',
  STUDIO: 'STUDIO (Sample)',
  PERMAK: 'PERMAK / CUCI',
  DEFECT: 'DEFECT / CACAT',
  WH: 'WH (Warehouse DealPOS)',
  QC: 'QC (Quality Control)',
  GA: 'GA (General Affair)',
  LOG: 'LOG (Logistik)',
  WEB: 'WEB (Website)',
  SHP: 'SHP (Shopee)',
  TPD: 'TPD (Tokopedia)',
  TTK: 'TTK (TikTok)',
  LZD: 'LZD (Lazada)',
  WOO: 'WOO (WooCommerce)',
};

/**
 * Deteksi semua kode channel DealPOS yang tersedia pada katalog produk saat ini (100% in-memory, 0 byte egress).
 */
export function discoverAvailableDealposChannels(catalog: ProductItem[]): DiscoveredDealposChannel[] {
  const bases = buildCatalogBases(catalog);
  const countMap = new Map<string, number>();

  const seeded = [...KOMPARASI_5, ...OFFLINE_COLS, ...ONLINE_COLS, ...STORE_COLS];
  seeded.forEach((c) => countMap.set(c, 0));

  for (let i = 0; i < bases.length; i++) {
    const ch = bases[i].allDealposChannels;
    const keys = Object.keys(ch);
    for (let j = 0; j < keys.length; j++) {
      const code = keys[j];
      if (!countMap.has(code)) countMap.set(code, 0);
      if ((ch[code] || 0) !== 0) {
        countMap.set(code, (countMap.get(code) || 0) + 1);
      }
    }
  }

  const gudangSet = new Set<string>([...KOMPARASI_5, ...OFFLINE_COLS]);
  const onlineSet = new Set<string>([...ONLINE_COLS]);
  const storeSet = new Set<string>([...STORE_COLS]);

  const out: DiscoveredDealposChannel[] = [];
  countMap.forEach((activeSkuCount, code) => {
    const category: DiscoveredDealposChannel['category'] = gudangSet.has(code)
      ? 'GUDANG'
      : onlineSet.has(code)
        ? 'ONLINE'
        : storeSet.has(code)
          ? 'STORE'
          : 'LAINNYA';
    out.push({
      code,
      label: KNOWN_CHANNEL_LABELS[code] || (category === 'STORE' ? `Store ${code}` : code),
      category,
      activeSkuCount,
    });
  });

  const catRank: Record<DiscoveredDealposChannel['category'], number> = {
    GUDANG: 1,
    ONLINE: 2,
    STORE: 3,
    LAINNYA: 4,
  };
  out.sort((a, b) => {
    if (catRank[a.category] !== catRank[b.category]) return catRank[a.category] - catRank[b.category];
    const idxA = seeded.indexOf(a.code as any);
    const idxB = seeded.indexOf(b.code as any);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.code.localeCompare(b.code);
  });

  return out;
}

/**
 * Evaluasi nilai angka DealPOS untuk 1 kelompok komparasi kustom terhadap CatalogBase sebuah SKU.
 * `assignedElsewhere`: daftar channel DealPOS yang sudah secara eksplisit dipasangkan ke kelompok lain
 * agar `fallbackChannels` tidak pernah "mencuri" atau menghitung ganda channel milik kelompok lain.
 */
export function evaluateDealposGroupQty(
  base: CatalogBase | undefined,
  group: DealposComparisonGroup,
  assignedElsewhere?: Set<string>
): number {
  if (!base || !group.dealposChannels || group.dealposChannels.length === 0) return 0;

  let sum = 0;
  const seen = new Set<string>();
  for (let i = 0; i < group.dealposChannels.length; i++) {
    const code = String(group.dealposChannels[i] || '').trim().toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    sum += base.allDealposChannels[code] || 0;
  }

  if (sum === 0 && group.fallbackChannels && group.fallbackChannels.length > 0) {
    let fbSum = 0;
    const fbSeen = new Set<string>();
    for (let i = 0; i < group.fallbackChannels.length; i++) {
      const code = String(group.fallbackChannels[i] || '').trim().toUpperCase();
      if (!code || fbSeen.has(code) || assignedElsewhere?.has(code)) continue;
      fbSeen.add(code);
      fbSum += base.allDealposChannels[code] || 0;
    }
    if (fbSum !== 0) sum = fbSum;
  }

  return sum;
}

/** Build catalog bases. Unchanged ProductItem objects are served from cache. */
export function buildCatalogBases(catalog: ProductItem[]): CatalogBase[] {
  const seen = new Set<string>();
  const out: CatalogBase[] = [];
  for (let i = 0; i < catalog.length; i++) {
    const item = catalog[i];
    if (!item || typeof item !== 'object') continue;
    let base = baseCache.get(item);
    if (base === undefined) {
      base = parseCatalogItem(item);
      baseCache.set(item, base);
    }
    if (!base || seen.has(base.sku)) continue;
    seen.add(base.sku);
    out.push(base);
  }
  return out;
}

// ========================================================
// PHYSICAL STOCK SIDE
// ========================================================
type Bucket = 'MAP' | 'LIVE' | 'STUDIO' | 'OTHER';

/**
 * Klasifikasi baris stok fisik ke bucket. Urutan aturan identik dengan inventori lama,
 * supaya angka MAP / LIVE tidak bergeser.
 */
function bucketOf(l: string, a: string): Bucket {
  const isStudio = l.includes('STUDIO') || l.includes('SAMPLE') || a.includes('STUDIO');
  if (
    l.includes('SHOPEE') || l.includes('TIKTOK') || l.includes('IGLIVE') || l.includes('IG LIVE') || l === 'TT' || l.includes('SHP') || l.includes('TTK') ||
    l.includes('LIVE') || a.includes('LIVE') || a === 'BLOK F' || a.includes('BLOK')
  ) {
    return isStudio ? 'STUDIO' : 'LIVE';
  }
  if (isStudio) return 'STUDIO';
  if (l.startsWith('CC') || l.includes('CUCI') || a.includes('CUCI')) return 'OTHER';
  if (l.startsWith('PMK') || l.includes('PERMAK') || a.includes('PERMAK')) return 'OTHER';
  if (l.startsWith('ST') || l.includes('SORTIR') || a.includes('SORTIR')) return 'OTHER';
  if (
    (a === 'PERBAIKAN' || a.includes('DEFECT') || a.includes('CACAT')) &&
    (l.startsWith('DF') || l.includes('DEFECT') || l.includes('CACAT'))
  ) {
    return 'OTHER';
  }
  if (a.includes('PERBAIKAN') || a.includes('DEFECT') || a.includes('PERMAK') || a.includes('SORTIR')) return 'OTHER';
  if (a === 'DEALPOS OFFLINE' && (l === 'WH' || l === 'QC' || l === 'DD' || l === 'DEFECT' || l === 'GA')) return 'OTHER';
  return 'MAP';
}

const stockCache = new WeakMap<StockRealtimeItem[], SkuStock | null>();

export function aggregateSku(rows: StockRealtimeItem[]): SkuStock | null {
  const cached = stockCache.get(rows);
  if (cached !== undefined) return cached;

  let map = 0;
  let live = 0;
  let studio = 0;
  let cuci = 0;
  let permak = 0;
  let defect = 0;
  let shp = 0;
  let ttk = 0;
  const locMap = new Map<string, number>();
  let any = false;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const qty = Number(r.sisa_stok) || 0;
    if (qty === 0) continue;
    any = true;
    const lokasi = String(r.lokasi || '').trim();
    const l = lokasi.toUpperCase();
    const a = String(r.area || '').trim().toUpperCase();

    if (l.includes('STUDIO') || l.includes('SAMPLE') || a.includes('STUDIO')) studio += qty;
    if (l.includes('SHOPEE') || l.includes('SHP') || a.includes('SHOPEE')) shp += qty;
    if (l.includes('TIKTOK') || l.includes('TTK') || l === 'TT' || a.includes('TIKTOK')) ttk += qty;

    if (l.startsWith('CC') || l.includes('CUCI') || a.includes('CUCI')) cuci += qty;
    else if (l.startsWith('PMK') || l.includes('PERMAK') || a.includes('PERMAK')) permak += qty;
    else if (l.startsWith('ST') || l.includes('SORTIR') || a.includes('SORTIR')) permak += qty;
    else if (l.startsWith('DF') || l.includes('DEFECT') || l.includes('CACAT') || a.includes('DEFECT') || a.includes('CACAT')) defect += qty;

    const bucket = bucketOf(l, a);
    if (bucket === 'MAP') map += qty;
    else if (bucket === 'LIVE') live += qty;

    if (l && l !== '-') locMap.set(l, (locMap.get(l) || 0) + qty);
  }

  if (!any) {
    stockCache.set(rows, null);
    return null;
  }

  // LIVE harus mencakup sub-channel Shopee + TikTok
  if (shp + ttk > live) live = shp + ttk;

  const fisik = emptyKomparasi();
  fisik.MAP = map;
  fisik.LIVE = live;
  fisik.STUDIO = studio;
  fisik.PERMAK = permak + cuci;
  fisik.DEFECT = defect;
  const total = map + live + studio + permak + cuci + defect;

  const locs: LocEntry[] = [];
  locMap.forEach((qty, name) => {
    if (qty !== 0) locs.push({ name, qty, neg: qty < 0 });
  });
  if (locs.length > 1) {
    locs.sort((x, y) => (y.qty !== x.qty ? y.qty - x.qty : x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  }
  const locStr = locs.map((e) => (e.qty ? `${e.name} (${e.qty})` : e.name)).join(', ');

  const result: SkuStock = { fisik, total, locs, locStr };
  stockCache.set(rows, result);
  return result;
}

// ========================================================
// COMPOSE (JOIN CATALOG + STOCK)
// ========================================================
const EMPTY_FISIK = emptyKomparasi();
const rowCache = new WeakMap<CatalogBase, { agg: SkuStock | null; row: InventoryRow }>();

export function composeRows(bases: CatalogBase[], stockBySku: Map<string, StockRealtimeItem[]>): InventoryRow[] {
  const out: InventoryRow[] = [];
  const seenSkus = new Set<string>();

  for (let i = 0; i < bases.length; i++) {
    const base = bases[i];
    seenSkus.add(base.sku);
    const stockRows = stockBySku.get(base.sku);
    const agg = stockRows ? aggregateSku(stockRows) : null;

    const hit = rowCache.get(base);
    if (hit && hit.agg === agg) {
      out.push(hit.row);
      continue;
    }

    const fisik = agg ? agg.fisik : EMPTY_FISIK;
    const totalFisik = agg ? agg.total : 0;
    const locStr = agg ? agg.locStr : '';
    const row: InventoryRow = {
      sku: base.sku,
      produk: base.produk,
      size: base.size,
      sizeOrder: base.sizeOrder,
      pLower: base.pLower,
      skuLower: base.skuLower,
      sizeLower: base.size.toLowerCase(),
      locCodesLower: agg ? agg.locs.map((l) => l.name.toLowerCase()) : [],
      fisik,
      totalFisik,
      dp: base.dp,
      totalDp: base.dpTotal,
      selisih: computeSelisih(totalFisik, base.dpTotal),
      channels: base.channels,
      locs: agg ? agg.locs : [],
      locStr,
      search: locStr ? `${base.headSearch} ${locStr.toLowerCase()}` : base.headSearch,
      active: totalFisik !== 0 || base.dpTotal !== 0 || base.channelActive,
    };
    rowCache.set(base, { agg, row });
    out.push(row);
  }

  // Juga sertakan produk fisik yang ada di rak tetapi belum terdaftar di katalog DealPOS
  stockBySku.forEach((stockRows, sku) => {
    if (seenSkus.has(sku)) return;
    if (!isListableSku(sku)) return;
    const agg = aggregateSku(stockRows);
    if (!agg || agg.total === 0) return;
    const first = stockRows[0];
    const produk = resolveProductName(sku, first?.nama_produk) || cleanProductName(first?.nama_produk || sku) || sku;
    let size = resolveProductDisplaySize(sku, first?.size);
    if (!size) size = '-';

    const pLower = produk.toLowerCase();
    const skuLower = sku.toLowerCase();
    out.push({
      sku,
      produk,
      size,
      sizeOrder: getSizeOrder(size),
      pLower,
      skuLower,
      sizeLower: size.toLowerCase(),
      locCodesLower: agg.locs.map((l) => l.name.toLowerCase()),
      fisik: agg.fisik,
      totalFisik: agg.total,
      dp: emptyKomparasi(),
      totalDp: 0,
      selisih: agg.total,
      channels: {},
      locs: agg.locs,
      locStr: agg.locStr,
      search: `${pLower} ${skuLower} ${size.toLowerCase()} ${agg.locStr.toLowerCase()}`,
      active: true,
    });
  });

  return out;
}

// ========================================================
// SORT / FILTER / STATS
// ========================================================
const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function sortRows(rows: InventoryRow[], option: InventorySortOption): InventoryRow[] {
  const sorted = rows.slice();
  const byName = (a: InventoryRow, b: InventoryRow): number =>
    cmpStr(a.pLower, b.pLower) || a.sizeOrder - b.sizeOrder || cmpStr(a.skuLower, b.skuLower);
  switch (option) {
    case 'NAME_ASC':
      return sorted.sort(byName);
    case 'NAME_DESC':
      return sorted.sort((a, b) => cmpStr(b.pLower, a.pLower) || cmpStr(b.skuLower, a.skuLower));
    case 'SIZE_ASC':
      return sorted.sort((a, b) => a.sizeOrder - b.sizeOrder || byName(a, b));
    case 'SIZE_DESC':
      return sorted.sort((a, b) => b.sizeOrder - a.sizeOrder || byName(a, b));
    case 'SKU_ASC':
      return sorted.sort((a, b) => cmpStr(a.skuLower, b.skuLower) || byName(a, b));
    case 'SKU_DESC':
      return sorted.sort((a, b) => cmpStr(b.skuLower, a.skuLower) || byName(a, b));
    case 'LOC_ASC':
      return sorted.sort((a, b) => cmpStr(a.locs[0]?.name || 'ZZZ', b.locs[0]?.name || 'ZZZ') || byName(a, b));
    case 'LOC_DESC':
      return sorted.sort((a, b) => cmpStr(b.locs[0]?.name || '', a.locs[0]?.name || '') || byName(a, b));
    case 'FISIK_DESC':
      return sorted.sort((a, b) => b.totalFisik - a.totalFisik || byName(a, b));
    case 'FISIK_ASC':
      return sorted.sort((a, b) => a.totalFisik - b.totalFisik || byName(a, b));
    case 'DP_DESC':
      return sorted.sort((a, b) => b.totalDp - a.totalDp || byName(a, b));
    case 'DP_ASC':
      return sorted.sort((a, b) => a.totalDp - b.totalDp || byName(a, b));
    case 'SELISIH_DESC':
      return sorted.sort((a, b) => b.selisih - a.selisih || byName(a, b));
    case 'SELISIH_ASC':
      return sorted.sort((a, b) => a.selisih - b.selisih || byName(a, b));
    default:
      return sorted.sort(byName);
  }
}

export interface InventoryFilter {
  query: string;
  onlyActive: boolean;
  onlySelisih: boolean;
}

function matchesStructuredLocation(locCodes: string[] | undefined, kw: string): boolean {
  if (!locCodes || locCodes.length === 0) return false;
  for (let i = 0; i < locCodes.length; i++) {
    const code = locCodes[i];
    if (code === kw || (kw.length >= 2 && code.startsWith(kw))) return true;
  }
  return false;
}

export function filterRows(rows: InventoryRow[], f: InventoryFilter): InventoryRow[] {
  const keywords = f.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (keywords.length === 0 && !f.onlyActive && !f.onlySelisih) return rows;
  const out: InventoryRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (f.onlyActive && !r.active) continue;
    if (f.onlySelisih && r.selisih === 0) continue;
    let ok = true;
    for (let k = 0; k < keywords.length; k++) {
      const kw = keywords[k];
      const matched =
        r.pLower.includes(kw) ||
        r.skuLower.includes(kw) ||
        (r.sizeLower ? r.sizeLower === kw : false) ||
        matchesStructuredLocation(r.locCodesLower, kw);
      if (!matched) {
        ok = false;
        break;
      }
    }
    if (ok) out.push(r);
  }
  return out;
}

export interface InventoryStats {
  skuCount: number;
  totalFisik: number;
  totalDp: number;
  totalSelisih: number;
  skuSelisih: number;
}

export function computeStats(rows: InventoryRow[]): InventoryStats {
  let totalFisik = 0;
  let totalDp = 0;
  let skuSelisih = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    totalFisik += r.totalFisik;
    totalDp += r.totalDp;
    if (r.selisih !== 0) skuSelisih++;
  }
  return { skuCount: rows.length, totalFisik, totalDp, totalSelisih: computeSelisih(totalFisik, totalDp), skuSelisih };
}

// ========================================================
// AREA FILTER HELPERS
// ========================================================
export const isAreaOn = (filters: AreaFilterType[], code: AreaFilterType): boolean =>
  filters.includes('ALL') || filters.includes(code);

/** Same toggle semantics as the legacy inventory page. */
export function toggleArea(current: AreaFilterType[], code: AreaFilterType): AreaFilterType[] {
  if (code === 'ALL') {
    return current.includes('ALL') ? ['GUDANG'] : [...ALL_AREAS];
  }
  let next = current.filter((x) => x !== 'ALL');
  next = next.includes(code) ? next.filter((x) => x !== code) : [...next, code];
  if (next.length === 0) return [...ALL_AREAS];
  if (next.includes('GUDANG') && next.includes('STORE') && next.includes('ONLINE') && next.includes('OFFLINE')) {
    return [...ALL_AREAS];
  }
  return next;
}

export function areaLabel(filters: AreaFilterType[]): string {
  if (filters.includes('ALL') || (['GUDANG', 'STORE', 'ONLINE', 'OFFLINE'] as AreaFilterType[]).every((c) => filters.includes(c))) {
    return 'SEMUA AREA';
  }
  const names = (['GUDANG', 'STORE', 'ONLINE', 'OFFLINE'] as AreaFilterType[]).filter((c) => filters.includes(c));
  return names.length === 1 ? names[0] : `${names.join(', ')} (${names.length})`;
}

// ========================================================
// CSV EXPORT
// ========================================================
const csvText = (v: string): string => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function buildInventoryCsv(rows: InventoryRow[], areas: AreaFilterType[]): string {
  const showGudang = isAreaOn(areas, 'GUDANG');
  const showOffline = isAreaOn(areas, 'OFFLINE');
  const showStore = isAreaOn(areas, 'STORE');
  const showOnline = isAreaOn(areas, 'ONLINE');

  const headers: string[] = ['PRODUK', 'SIZE', 'CODE', 'STOK_REAL_FISIK', 'TOTAL_DEALPOS', 'SELISIH', 'LOKASI_RAK'];
  if (showGudang) KOMPARASI_5.forEach((k) => headers.push(`${k}_FISIK`, `${k}_DP`));
  if (showOffline) OFFLINE_COLS.forEach((c) => headers.push(c));
  if (showStore) STORE_COLS.forEach((c) => headers.push(c));
  if (showOnline) ONLINE_COLS.forEach((c) => headers.push(c));

  const lines: string[] = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const cells: Array<string | number> = [
      csvText(r.produk),
      csvText(r.size || '-'),
      csvText(r.sku),
      r.totalFisik,
      r.totalDp,
      r.selisih,
      csvText(r.locStr || '-'),
    ];
    if (showGudang) KOMPARASI_5.forEach((k) => cells.push(r.fisik[k] || 0, r.dp[k] || 0));
    if (showOffline) OFFLINE_COLS.forEach((c) => cells.push(r.channels[c] || 0));
    if (showStore) STORE_COLS.forEach((c) => cells.push(r.channels[c] || 0));
    if (showOnline) ONLINE_COLS.forEach((c) => cells.push(r.channels[c] || 0));
    lines[i] = cells.join(',');
  }
  return '\uFEFF' + headers.join(',') + '\n' + lines.join('\n');
}

// ========================================================
// LOCATION-LEVEL (PER RAK FISIK) MODEL - MIRIP SUPABASE
// ========================================================
export interface InventoryLocationRow {
  id: string; // `${sku}__${lokasi}`
  sku: string;
  produk: string;
  size: string;
  sizeOrder: number;
  pLower: string;
  skuLower: string;
  lokasi: string;
  lokasiLower: string;
  area: string;
  qtyFisik: number;
  totalDp: number;
  selisih: number;
  search: string;
  active: boolean;
  isNeg: boolean;
}

export function composeLocationRows(rows: InventoryRow[]): InventoryLocationRow[] {
  const out: InventoryLocationRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r.locs || r.locs.length === 0) {
      out.push({
        id: `${r.sku}__none`,
        sku: r.sku,
        produk: r.produk,
        size: r.size,
        sizeOrder: r.sizeOrder,
        pLower: r.pLower,
        skuLower: r.skuLower,
        lokasi: '-',
        lokasiLower: 'zzz',
        area: '-',
        qtyFisik: 0,
        totalDp: r.totalDp,
        selisih: computeSelisih(0, r.totalDp),
        search: r.search,
        active: r.active,
        isNeg: false,
      });
    } else {
      for (let j = 0; j < r.locs.length; j++) {
        const l = r.locs[j];
        out.push({
          id: `${r.sku}__${l.name}`,
          sku: r.sku,
          produk: r.produk,
          size: r.size,
          sizeOrder: r.sizeOrder,
          pLower: r.pLower,
          skuLower: r.skuLower,
          lokasi: l.name,
          lokasiLower: l.name.toLowerCase(),
          area: getAreaFromLokasi(l.name),
          qtyFisik: l.qty,
          totalDp: r.totalDp,
          selisih: computeSelisih(l.qty, r.totalDp),
          search: `${r.search} ${l.name.toLowerCase()}`,
          active: l.qty !== 0 || r.totalDp !== 0,
          isNeg: l.neg,
        });
      }
    }
  }
  return out;
}

export function sortLocationRows(rows: InventoryLocationRow[], option: InventorySortOption): InventoryLocationRow[] {
  const sorted = rows.slice();
  const byName = (a: InventoryLocationRow, b: InventoryLocationRow): number =>
    cmpStr(a.pLower, b.pLower) || a.sizeOrder - b.sizeOrder || cmpStr(a.lokasiLower, b.lokasiLower) || cmpStr(a.skuLower, b.skuLower);

  switch (option) {
    case 'NAME_ASC':
      return sorted.sort(byName);
    case 'NAME_DESC':
      return sorted.sort((a, b) => cmpStr(b.pLower, a.pLower) || cmpStr(b.skuLower, a.skuLower));
    case 'SIZE_ASC':
      return sorted.sort((a, b) => a.sizeOrder - b.sizeOrder || byName(a, b));
    case 'SIZE_DESC':
      return sorted.sort((a, b) => b.sizeOrder - a.sizeOrder || byName(a, b));
    case 'SKU_ASC':
      return sorted.sort((a, b) => cmpStr(a.skuLower, b.skuLower) || cmpStr(a.lokasiLower, b.lokasiLower));
    case 'SKU_DESC':
      return sorted.sort((a, b) => cmpStr(b.skuLower, a.skuLower) || cmpStr(a.lokasiLower, b.lokasiLower));
    case 'LOC_ASC':
      return sorted.sort((a, b) => cmpStr(a.lokasiLower, b.lokasiLower) || byName(a, b));
    case 'LOC_DESC':
      return sorted.sort((a, b) => cmpStr(b.lokasiLower, a.lokasiLower) || byName(a, b));
    case 'FISIK_DESC':
      return sorted.sort((a, b) => b.qtyFisik - a.qtyFisik || cmpStr(a.lokasiLower, b.lokasiLower));
    case 'FISIK_ASC':
      return sorted.sort((a, b) => a.qtyFisik - b.qtyFisik || cmpStr(a.lokasiLower, b.lokasiLower));
    case 'DP_DESC':
      return sorted.sort((a, b) => b.totalDp - a.totalDp || byName(a, b));
    case 'DP_ASC':
      return sorted.sort((a, b) => a.totalDp - b.totalDp || byName(a, b));
    case 'SELISIH_DESC':
      return sorted.sort((a, b) => b.selisih - a.selisih || byName(a, b));
    case 'SELISIH_ASC':
      return sorted.sort((a, b) => a.selisih - b.selisih || byName(a, b));
    default:
      return sorted.sort(byName);
  }
}

export function filterLocationRows(rows: InventoryLocationRow[], f: InventoryFilter): InventoryLocationRow[] {
  const keywords = f.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (keywords.length === 0 && !f.onlyActive && !f.onlySelisih) return rows;
  const out: InventoryLocationRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (f.onlyActive && !r.active) continue;
    if (f.onlySelisih && r.selisih === 0) continue;
    let ok = true;
    for (let k = 0; k < keywords.length; k++) {
      const kw = keywords[k];
      const matched =
        r.pLower.includes(kw) ||
        r.skuLower.includes(kw) ||
        r.size.toLowerCase() === kw ||
        r.lokasiLower === kw ||
        (kw.length >= 2 && r.lokasiLower.startsWith(kw)) ||
        r.area.toLowerCase() === kw ||
        (kw.length >= 2 && r.area.toLowerCase().startsWith(kw));
      if (!matched) {
        ok = false;
        break;
      }
    }
    if (ok) out.push(r);
  }
  return out;
}

export function buildInventoryLocationCsv(rows: InventoryLocationRow[]): string {
  const headers = ['NAMA_PRODUK', 'SIZE', 'SKU', 'LOKASI_RAK', 'AREA', 'QTY_FISIK', 'TOTAL_DEALPOS', 'SELISIH'];
  const lines: string[] = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const cells: Array<string | number> = [
      csvText(r.produk),
      csvText(r.size || '-'),
      csvText(r.sku),
      csvText(r.lokasi),
      csvText(r.area),
      r.qtyFisik,
      r.totalDp,
      r.selisih,
    ];
    lines[i] = cells.join(',');
  }
  return '\uFEFF' + headers.join(',') + '\n' + lines.join('\n');
}

// ========================================================
// PRODUCT PER AREA MODEL (PRODUK & AREA - DRILL DOWN RAK)
// ========================================================
export interface AreaLocationEntry {
  lokasi: string;
  qty: number;
  neg: boolean;
}

export interface InventoryAreaRow {
  id: string; // `${sku}__${area}`
  sku: string;
  produk: string;
  size: string;
  sizeOrder: number;
  kategori: string;
  area: string;
  qty: number;
  locations: AreaLocationEntry[];
  locStr: string;
  pLower: string;
  skuLower: string;
  sizeLower?: string;
  kategoriLower: string;
  areaLower: string;
  locCodesLower?: string[];
  search: string;
  active: boolean;
  isNeg: boolean;

  // SIDE-BY-SIDE DEALPOS INTEGRATION (Dinamis per Kelompok Komparasi)
  dp: number; // Nilai DealPOS untuk kelompok komparasi ini
  groupType: 'COMMERCIAL' | 'PERBAIKAN';
  comparisonGroupId: string;
  comparisonGroupLabel: string;
  comparisonGroupColor: RackZoneColor;
  comparisonChannelsText: string;
  isFirstOfGroup: boolean; // Baris pertama di grup komparasi (untuk rowSpan DP)
  groupRowSpan: number; // Jumlah baris yang di-span cell DP
  isFirstOfSku: boolean; // Baris pertama SKU (untuk rowSpan Product / Variant / Code)
  skuRowSpan: number; // Total seluruh baris dalam SKU ini
  commercialDp: number;
  perbaikanDp: number;
  commercialFisikTotal: number;
  perbaikanFisikTotal: number;
  skuTotalFisik: number;
  skuTotalDp: number;
  isMissingMaster?: boolean;
  isCorruptedSkuFlag?: boolean;
}

export interface InventoryComparisonBlock {
  id: string;
  label: string;
  color: RackZoneColor;
  channelsText: string;
  dp: number;
  fisikTotal: number;
  rows: InventoryAreaRow[];
}

export interface InventorySkuGroup {
  sku: string;
  produk: string;
  size: string;
  sizeOrder: number;
  kategori: string;
  pLower: string;
  skuLower: string;
  commercialDp: number;
  commercialAreas: InventoryAreaRow[];
  commercialFisikTotal: number;
  perbaikanDp: number;
  perbaikanAreas: InventoryAreaRow[];
  perbaikanFisikTotal: number;
  comparisonBlocks: InventoryComparisonBlock[];
  totalFisik: number;
  totalDp: number;
  active: boolean;
  isMissingMaster?: boolean;
  isCorruptedSkuFlag?: boolean;
  rows: InventoryAreaRow[];
}

export const isPerbaikanArea = (area: string): boolean => {
  const a = (area || '').toUpperCase();
  return (
    a.includes('PERBAIKAN') ||
    a.includes('CUCI') ||
    a.includes('PERMAK') ||
    a.includes('DEFECT') ||
    a.includes('SORTIR') ||
    a.startsWith('ST')
  );
};

function normalizeAreaKeyForCompare(area: string): string {
  const a = String(area || '').trim().toLowerCase();
  if (a === 'kolian') return 'koli';
  return a;
}

function formatComparisonChannelsText(group: DealposComparisonGroup): string {
  const ch = (group.dealposChannels || []).map((c) => String(c || '').trim().toUpperCase()).filter(Boolean);
  if (ch.length === 0) return 'Fisik Saja';
  const fb = (group.fallbackChannels || []).map((c) => String(c || '').trim().toUpperCase()).filter(Boolean);
  return fb.length > 0 ? `${ch.join(' + ')} (cadangan ${fb.join('+')})` : ch.join(' + ');
}

export function groupRowsBySku(rows: InventoryAreaRow[]): InventorySkuGroup[] {
  const map = new Map<string, InventorySkuGroup>();
  const blockMapBySku = new Map<string, Map<string, InventoryComparisonBlock>>();
  const order: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    let g = map.get(r.sku);
    let bMap = blockMapBySku.get(r.sku);
    if (!g || !bMap) {
      g = {
        sku: r.sku,
        produk: r.produk,
        size: r.size,
        sizeOrder: r.sizeOrder,
        kategori: r.kategori,
        pLower: r.pLower,
        skuLower: r.skuLower,
        commercialDp: r.commercialDp,
        commercialAreas: [],
        commercialFisikTotal: r.commercialFisikTotal,
        perbaikanDp: r.perbaikanDp,
        perbaikanAreas: [],
        perbaikanFisikTotal: r.perbaikanFisikTotal,
        comparisonBlocks: [],
        totalFisik: r.skuTotalFisik,
        totalDp: r.skuTotalDp,
        active: r.active,
        isMissingMaster: Boolean(r.isMissingMaster),
        isCorruptedSkuFlag: Boolean(r.isCorruptedSkuFlag),
        rows: [],
      };
      bMap = new Map<string, InventoryComparisonBlock>();
      map.set(r.sku, g);
      blockMapBySku.set(r.sku, bMap);
      order.push(r.sku);
    }

    if (r.isMissingMaster) g.isMissingMaster = true;
    if (r.isCorruptedSkuFlag) g.isCorruptedSkuFlag = true;
    g.rows.push(r);
    if (r.groupType === 'PERBAIKAN') {
      g.perbaikanAreas.push(r);
    } else {
      g.commercialAreas.push(r);
    }

    const bId = r.comparisonGroupId || (r.groupType === 'PERBAIKAN' ? 'comp_perbaikan' : 'comp_commercial');
    let block = bMap.get(bId);
    if (!block) {
      block = {
        id: bId,
        label: r.comparisonGroupLabel || (r.groupType === 'PERBAIKAN' ? 'Area Perbaikan' : 'Siap Jual (Gudang Utama)'),
        color: r.comparisonGroupColor || (r.groupType === 'PERBAIKAN' ? 'rose' : 'blue'),
        channelsText: r.comparisonChannelsText || (r.groupType === 'PERBAIKAN' ? 'PERMAK + DEFECT + QC' : 'MAP + LIVE + STUDIO'),
        dp: r.dp,
        fisikTotal: 0,
        rows: [],
      };
      bMap.set(bId, block);
      g.comparisonBlocks.push(block);
    }
    block.rows.push(r);
    block.fisikTotal += r.qty;
  }

  return order.map((sku) => map.get(sku)!);
}

export function recalculateRowSpans(rows: InventoryAreaRow[]): InventoryAreaRow[] {
  const out: InventoryAreaRow[] = [];
  const groups = groupRowsBySku(rows);
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    const totalRows = group.comparisonBlocks.reduce((acc, b) => acc + b.rows.length, 0);
    let emittedInSku = 0;

    for (let b = 0; b < group.comparisonBlocks.length; b++) {
      const block = group.comparisonBlocks[b];
      for (let i = 0; i < block.rows.length; i++) {
        const r = block.rows[i];
        out.push({
          ...r,
          isFirstOfSku: emittedInSku === 0,
          skuRowSpan: totalRows,
          isFirstOfGroup: i === 0,
          groupRowSpan: block.rows.length,
        });
        emittedInSku++;
      }
    }
  }
  return out;
}

const UNASSIGNED_COMPARISON_GROUP: DealposComparisonGroup = {
  id: 'comp_unassigned',
  label: 'Area Lainnya (Fisik Saja)',
  color: 'slate',
  wmsAreas: [],
  dealposChannels: [],
  fallbackChannels: [],
  fallbackAreaOnDpOnly: '',
};

export function composeAreaRows(
  bases: CatalogBase[],
  stockBySku: Map<string, StockRealtimeItem[]>,
  comparisonGroups?: DealposComparisonGroup[]
): InventoryAreaRow[] {
  const out: InventoryAreaRow[] = [];
  const catalogMap = new Map<string, CatalogBase>();
  for (let i = 0; i < bases.length; i++) {
    catalogMap.set(String(bases[i].sku || '').trim().toUpperCase(), bases[i]);
  }

  const activeGroups: DealposComparisonGroup[] =
    comparisonGroups && comparisonGroups.length > 0
      ? comparisonGroups
      : DEFAULT_DEALPOS_COMPARISON_GROUPS;

  // Map normalized area name -> index di activeGroups
  const areaToGroupIdx = new Map<string, number>();
  const groupChannelsText = activeGroups.map((g) => formatComparisonChannelsText(g));
  const groupIsPerbaikanFlag = activeGroups.map(
    (g) => g.id === 'comp_perbaikan' || g.label.toLowerCase().includes('perbaikan')
  );

  for (let gi = 0; gi < activeGroups.length; gi++) {
    const wmsAreas = activeGroups[gi].wmsAreas || [];
    for (let ai = 0; ai < wmsAreas.length; ai++) {
      const key = normalizeAreaKeyForCompare(wmsAreas[ai]);
      if (key && !areaToGroupIdx.has(key)) {
        areaToGroupIdx.set(key, gi);
      }
    }
  }

  // Precompute channel DealPOS yang sudah secara eksplisit dimiliki grup lain (anti double-count fallbackChannels)
  const assignedElsewhereByGroup: Set<string>[] = activeGroups.map((_, gi) => {
    const others = new Set<string>();
    for (let gj = 0; gj < activeGroups.length; gj++) {
      if (gj === gi) continue;
      const chs = activeGroups[gj].dealposChannels || [];
      for (let c = 0; c < chs.length; c++) {
        const up = String(chs[c] || '').trim().toUpperCase();
        if (up) others.add(up);
      }
    }
    return others;
  });

  const seenSkus = new Set<string>();

  // Helper prioritizing areas: Warehouse, Warehouse 2, Koli, Blok F, Transit, Aksesoris, OnProgress, Staging, Custom Areas, then Sortir & Perbaikan
  const areaPriority: Record<string, number> = {
    'Warehouse': 1,
    'Warehouse 2': 2,
    'Koli': 3,
    'Blok F': 4,
    'Transit': 5,
    'Aksesoris': 6,
    'OnProgress': 7,
    'Staging': 8,
    'Sortir': 90,
    'Perbaikan': 91,
    'Anomali': 99,
  };

  // Helper untuk menampilkan nama area dengan display label ramah (Kolian -> Koli agar konsisten)
  const displayAreaName = (raw: string): string => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return 'Warehouse';
    return trimmed === 'Kolian' ? 'Koli' : trimmed;
  };

  // 1. Process all SKUs with physical stock records
  stockBySku.forEach((stockRows, sku) => {
    const cleanSku = String(sku || '').trim().toUpperCase();
    if (!cleanSku || !isListableSku(cleanSku)) return;
    seenSkus.add(cleanSku);

    const base = catalogMap.get(cleanSku);
    const produk =
      (base?.produk && base.produk.toUpperCase() !== cleanSku ? base.produk : '') ||
      resolveProductName(cleanSku, stockRows[0]?.nama_produk) ||
      base?.produk ||
      cleanSku;
    let size =
      (base?.size && base.size !== '-')
        ? base.size
        : resolveProductDisplaySize(cleanSku, stockRows[0]?.size, base?.size);
    if (!size) size = '-';

    let kategori = base?.kategori || (stockRows[0] as any)?.kategori || (stockRows[0] as any)?.category || '';
    if (!kategori || kategori.toUpperCase() === 'PHYSICAL STOCK') {
      kategori = lookupCategoryByName(produk) || inferCategoryFromProductName(produk) || 'CLOTHING';
    }
    const sizeOrder = getSizeOrder(size);
    const pLower = produk.toLowerCase();
    const skuLower = sku.toLowerCase();
    const kategoriLower = kategori.toLowerCase();

    // Hitung nilai DealPOS untuk setiap kelompok komparasi aktif
    const groupDps: number[] = activeGroups.map((g, gi) =>
      evaluateDealposGroupQty(base, g, assignedElsewhereByGroup[gi])
    );
    // Fallback kompatibilitas HANYA untuk katalog legacy tanpa breakdown `allDealposChannels`
    const sumGroupDps = groupDps.reduce((a, b) => a + b, 0);
    const hasPerChannelMap = Boolean(base && Object.keys(base.allDealposChannels || {}).length > 0);
    if (
      !hasPerChannelMap &&
      sumGroupDps === 0 &&
      (base?.dpTotal || 0) !== 0 &&
      activeGroups.length > 0 &&
      activeGroups[0].id === 'comp_commercial'
    ) {
      groupDps[0] = base!.dpTotal;
    }

    // Group locations by Area and merge identical locations case-insensitively
    const areaMap = new Map<string, { totalQty: number; locMap: Map<string, number> }>();

    for (let i = 0; i < stockRows.length; i++) {
      const r = stockRows[i];
      const q = Number(r.sisa_stok) || 0;
      if (q === 0) continue;
      const lokasi = String(r.lokasi || '').trim().toUpperCase();
      if (!lokasi || lokasi === '-') continue;

      const area = displayAreaName(getAreaFromLokasi(lokasi, r.area));

      let entry = areaMap.get(area);
      if (!entry) {
        entry = { totalQty: 0, locMap: new Map<string, number>() };
        areaMap.set(area, entry);
      }
      entry.totalQty += q;
      entry.locMap.set(lokasi, (entry.locMap.get(lokasi) || 0) + q);
    }

    const sortedAreas = Array.from(areaMap.entries()).sort((a, b) => {
      const pA = areaPriority[a[0]] ?? 50;
      const pB = areaPriority[b[0]] ?? 50;
      return pA !== pB ? pA - pB : a[0].localeCompare(b[0]);
    });

    // Partisi area fisik ke masing-masing kelompok komparasi + bucket unassigned
    const entriesByGroup: Array<Array<{ area: string; totalQty: number; locs: AreaLocationEntry[] }>> =
      activeGroups.map(() => []);
    const unassignedEntries: Array<{ area: string; totalQty: number; locs: AreaLocationEntry[] }> = [];

    for (let i = 0; i < sortedAreas.length; i++) {
      const [area, data] = sortedAreas[i];
      const locs: AreaLocationEntry[] = [];
      data.locMap.forEach((qty, lokasi) => {
        if (qty !== 0) {
          locs.push({ lokasi, qty, neg: qty < 0 });
        }
      });
      locs.sort((a, b) => b.qty - a.qty || a.lokasi.localeCompare(b.lokasi));

      const gIdx = areaToGroupIdx.get(normalizeAreaKeyForCompare(area));
      if (gIdx !== undefined) {
        entriesByGroup[gIdx].push({ area, totalQty: data.totalQty, locs });
      } else {
        unassignedEntries.push({ area, totalQty: data.totalQty, locs });
      }
    }

    // Jika sebuah kelompok komparasi punya DP !== 0 namun belum ada fisik di rak, tambahkan 1 baris placeholder
    for (let gi = 0; gi < activeGroups.length; gi++) {
      if (entriesByGroup[gi].length === 0 && groupDps[gi] !== 0) {
        const fbArea = displayAreaName(
          activeGroups[gi].fallbackAreaOnDpOnly || activeGroups[gi].wmsAreas[0] || 'Warehouse'
        );
        entriesByGroup[gi].push({ area: fbArea, totalQty: 0, locs: [] });
      }
    }

    // Jika seluruh blok kosong total, pastikan minimal 1 baris pada grup pertama
    const anyEntries =
      entriesByGroup.some((list) => list.length > 0) || unassignedEntries.length > 0;
    if (!anyEntries && activeGroups.length > 0) {
      const fbArea = displayAreaName(
        activeGroups[0].fallbackAreaOnDpOnly || activeGroups[0].wmsAreas[0] || 'Warehouse'
      );
      entriesByGroup[0].push({ area: fbArea, totalQty: 0, locs: [] });
    }

    // Susun daftar blok yang akan di-emit
    interface BuiltBlock {
      group: DealposComparisonGroup;
      channelsText: string;
      dp: number;
      isPerb: boolean;
      entries: Array<{ area: string; totalQty: number; locs: AreaLocationEntry[] }>;
      fisikTotal: number;
    }

    const builtBlocks: BuiltBlock[] = [];
    for (let gi = 0; gi < activeGroups.length; gi++) {
      const entries = entriesByGroup[gi];
      if (entries.length === 0) continue;
      let fSum = 0;
      for (let k = 0; k < entries.length; k++) fSum += entries[k].totalQty;
      builtBlocks.push({
        group: activeGroups[gi],
        channelsText: groupChannelsText[gi],
        dp: groupDps[gi],
        isPerb: groupIsPerbaikanFlag[gi],
        entries,
        fisikTotal: fSum,
      });
    }
    if (unassignedEntries.length > 0) {
      let fSum = 0;
      for (let k = 0; k < unassignedEntries.length; k++) fSum += unassignedEntries[k].totalQty;
      builtBlocks.push({
        group: UNASSIGNED_COMPARISON_GROUP,
        channelsText: 'Fisik Saja',
        dp: 0,
        isPerb: false,
        entries: unassignedEntries,
        fisikTotal: fSum,
      });
    }

    let commercialDp = 0;
    let perbaikanDp = 0;
    let commercialFisikTotal = 0;
    let perbaikanFisikTotal = 0;
    let totalSkuRows = 0;

    for (let b = 0; b < builtBlocks.length; b++) {
      const blk = builtBlocks[b];
      totalSkuRows += blk.entries.length;
      if (blk.isPerb) {
        perbaikanDp += blk.dp;
        perbaikanFisikTotal += blk.fisikTotal;
      } else {
        commercialDp += blk.dp;
        commercialFisikTotal += blk.fisikTotal;
      }
    }

    const skuTotalFisik = commercialFisikTotal + perbaikanFisikTotal;
    const skuTotalDp = commercialDp + perbaikanDp;
    const hasAnyNonZeroBlock = builtBlocks.some(
      (blk) =>
        blk.dp !== 0 ||
        blk.fisikTotal !== 0 ||
        blk.entries.some((e) => e.totalQty !== 0 || e.locs.some((l) => l.qty !== 0))
    );
    const isSkuActive = skuTotalFisik !== 0 || skuTotalDp !== 0 || hasAnyNonZeroBlock;

    let emittedInSku = 0;
    for (let b = 0; b < builtBlocks.length; b++) {
      const blk = builtBlocks[b];
      for (let i = 0; i < blk.entries.length; i++) {
        const entry = blk.entries[i];
        const locStr = entry.locs.length ? entry.locs.map((l) => `${l.lokasi} (${l.qty})`).join(', ') : '-';
        const areaLower = entry.area.toLowerCase();

        out.push({
          id: `${sku}__${blk.group.id}__${entry.area}`,
          sku,
          produk,
          size,
          sizeOrder,
          kategori,
          area: entry.area,
          qty: entry.totalQty,
          locations: entry.locs,
          locStr,
          pLower,
          skuLower,
          sizeLower: size.toLowerCase(),
          kategoriLower,
          areaLower,
          locCodesLower: entry.locs.map((l) => l.lokasi.toLowerCase()),
          search: `${pLower} ${skuLower} ${kategoriLower} ${size.toLowerCase()} ${areaLower}`,
          active: isSkuActive,
          isNeg: entry.totalQty < 0,
          dp: blk.dp,
          groupType: blk.isPerb ? 'PERBAIKAN' : 'COMMERCIAL',
          comparisonGroupId: blk.group.id,
          comparisonGroupLabel: blk.group.label,
          comparisonGroupColor: blk.group.color,
          comparisonChannelsText: blk.channelsText,
          isFirstOfGroup: i === 0,
          groupRowSpan: blk.entries.length,
          isFirstOfSku: emittedInSku === 0,
          skuRowSpan: totalSkuRows,
          commercialDp,
          perbaikanDp,
          commercialFisikTotal,
          perbaikanFisikTotal,
          skuTotalFisik,
          skuTotalDp,
          isMissingMaster: !base,
          isCorruptedSkuFlag: isCorruptedSku(cleanSku),
        });
        emittedInSku++;
      }
    }
  });

  // 2. Also process catalog products with 0 physical stock in database
  for (let i = 0; i < bases.length; i++) {
    const base = bases[i];
    if (seenSkus.has(base.sku)) continue;
    seenSkus.add(base.sku);

    const groupDps: number[] = activeGroups.map((g, gi) =>
      evaluateDealposGroupQty(base, g, assignedElsewhereByGroup[gi])
    );
    const sumGroupDps = groupDps.reduce((a, b) => a + b, 0);
    const hasPerChannelMap = Object.keys(base.allDealposChannels || {}).length > 0;
    if (
      !hasPerChannelMap &&
      sumGroupDps === 0 &&
      (base.dpTotal || 0) !== 0 &&
      activeGroups.length > 0 &&
      activeGroups[0].id === 'comp_commercial'
    ) {
      groupDps[0] = base.dpTotal;
    }

    const activeIndices: number[] = [];
    for (let gi = 0; gi < activeGroups.length; gi++) {
      if (groupDps[gi] !== 0) activeIndices.push(gi);
    }
    if (activeIndices.length === 0 && activeGroups.length > 0) {
      activeIndices.push(0);
    }

    let commercialDp = 0;
    let perbaikanDp = 0;
    for (let k = 0; k < activeIndices.length; k++) {
      const gi = activeIndices[k];
      if (groupIsPerbaikanFlag[gi]) perbaikanDp += groupDps[gi];
      else commercialDp += groupDps[gi];
    }

    const skuTotalDp = commercialDp + perbaikanDp;
    const isSkuActive = activeIndices.some((gi) => groupDps[gi] !== 0);
    const totalSkuRows = activeIndices.length;

    for (let k = 0; k < activeIndices.length; k++) {
      const gi = activeIndices[k];
      const grp = activeGroups[gi];
      const fbArea = displayAreaName(grp.fallbackAreaOnDpOnly || grp.wmsAreas[0] || 'Warehouse');
      const areaLower = fbArea.toLowerCase();

      out.push({
        id: `${base.sku}__${grp.id}__${fbArea}`,
        sku: base.sku,
        produk: base.produk,
        size: base.size,
        sizeOrder: base.sizeOrder,
        kategori: base.kategori,
        area: fbArea,
        qty: 0,
        locations: [],
        locStr: '-',
        pLower: base.pLower,
        skuLower: base.skuLower,
        sizeLower: base.size.toLowerCase(),
        kategoriLower: base.kategori.toLowerCase(),
        areaLower,
        locCodesLower: [],
        search: `${base.pLower} ${base.skuLower} ${base.kategori.toLowerCase()} ${base.size.toLowerCase()} ${areaLower}`,
        active: isSkuActive,
        isNeg: false,
        dp: groupDps[gi],
        groupType: groupIsPerbaikanFlag[gi] ? 'PERBAIKAN' : 'COMMERCIAL',
        comparisonGroupId: grp.id,
        comparisonGroupLabel: grp.label,
        comparisonGroupColor: grp.color,
        comparisonChannelsText: groupChannelsText[gi],
        isFirstOfGroup: true,
        groupRowSpan: 1,
        isFirstOfSku: k === 0,
        skuRowSpan: totalSkuRows,
        commercialDp,
        perbaikanDp,
        commercialFisikTotal: 0,
        perbaikanFisikTotal: 0,
        skuTotalFisik: 0,
        skuTotalDp,
        isMissingMaster: false,
        isCorruptedSkuFlag: false,
      });
    }
  }

  return out;
}

function getGroupFirstLocAndArea(g: InventorySkuGroup): { loc: string; area: string } {
  for (let i = 0; i < g.rows.length; i++) {
    const r = g.rows[i];
    if (r.locations && r.locations.length > 0) {
      const code = String(r.locations[0].lokasi || '').trim().toUpperCase();
      if (code && code !== '-') return { loc: code, area: r.area || '' };
    }
  }
  return { loc: '', area: g.rows[0]?.area || '' };
}

function getGroupReservedAndAvailable(
  g: InventorySkuGroup,
  binReservations?: BinReservationSummary
): { dipesan: number; tersedia: number } {
  let dipesan = 0;
  let tersedia = 0;
  for (let i = 0; i < g.rows.length; i++) {
    const r = g.rows[i];
    const areaNorm = (r.area || '').trim().toUpperCase();
    const isDoNotPickArea =
      areaNorm === 'STAGING' ||
      areaNorm === 'PERBAIKAN' ||
      areaNorm === 'ANOMALI' ||
      areaNorm === 'SORTIR' ||
      (getRegisteredAreaRule(r.area)?.pickingPriority ?? 1) >= 6;
    const locs = r.locations && r.locations.length > 0 ? r.locations : [];
    for (let j = 0; j < locs.length; j++) {
      const locCode = String(locs[j].lokasi || '').trim().toUpperCase();
      if (!locCode || locCode === '-') continue;
      const resQty =
        areaNorm !== 'STAGING' && binReservations
          ? binReservations.bySkuLoc.get(buildSkuLocReservationKey(g.sku, locCode))?.totalQty || 0
          : 0;
      dipesan += resQty;
      if (!isDoNotPickArea && getPickingPriority(locCode, r.area) <= 4) {
        tersedia += Math.max(0, (Number(locs[j].qty) || 0) - resQty);
      }
    }
  }
  return { dipesan, tersedia };
}

export function sortAreaRows(
  rows: InventoryAreaRow[],
  option: InventorySortOption,
  sortOptions?: {
    binReservations?: BinReservationSummary;
    resolveBuilding?: (loc: string, area: string) => string;
  }
): InventoryAreaRow[] {
  // Sort at the SKU Group level to preserve contiguous rowSpan and area priority order
  const groups = groupRowsBySku(rows);

  const byName = (a: InventorySkuGroup, b: InventorySkuGroup): number =>
    cmpStr(a.pLower, b.pLower) || a.sizeOrder - b.sizeOrder || cmpStr(a.skuLower, b.skuLower);

  const cmpNullableNatural = (aVal: string, bVal: string, dir: 1 | -1): number => {
    const aEmpty = !aVal || aVal === '-';
    const bEmpty = !bVal || bVal === '-';
    if (aEmpty && bEmpty) return 0;
    if (aEmpty) return 1;
    if (bEmpty) return -1;
    return dir * aVal.localeCompare(bVal, undefined, { numeric: true });
  };

  switch (option) {
    case 'NAME_ASC':
      groups.sort(byName);
      break;
    case 'NAME_DESC':
      groups.sort((a, b) => cmpStr(b.pLower, a.pLower) || cmpStr(b.skuLower, a.skuLower));
      break;
    case 'KATEGORI_ASC':
      groups.sort((a, b) => cmpStr(a.kategori.toLowerCase(), b.kategori.toLowerCase()) || byName(a, b));
      break;
    case 'KATEGORI_DESC':
      groups.sort((a, b) => cmpStr(b.kategori.toLowerCase(), a.kategori.toLowerCase()) || byName(a, b));
      break;
    case 'SIZE_ASC':
      groups.sort((a, b) => a.sizeOrder - b.sizeOrder || byName(a, b));
      break;
    case 'SIZE_DESC':
      groups.sort((a, b) => b.sizeOrder - a.sizeOrder || byName(a, b));
      break;
    case 'SKU_ASC':
      groups.sort((a, b) => cmpStr(a.skuLower, b.skuLower));
      break;
    case 'SKU_DESC':
      groups.sort((a, b) => cmpStr(b.skuLower, a.skuLower));
      break;
    case 'QTY_DESC':
    case 'FISIK_DESC':
      groups.sort((a, b) => b.totalFisik - a.totalFisik || byName(a, b));
      break;
    case 'QTY_ASC':
    case 'FISIK_ASC':
      groups.sort((a, b) => a.totalFisik - b.totalFisik || byName(a, b));
      break;
    case 'DP_DESC':
      groups.sort((a, b) => b.totalDp - a.totalDp || byName(a, b));
      break;
    case 'DP_ASC':
      groups.sort((a, b) => a.totalDp - b.totalDp || byName(a, b));
      break;
    case 'AREA_ASC':
      groups.sort((a, b) => cmpStr(a.rows[0]?.areaLower || '', b.rows[0]?.areaLower || '') || byName(a, b));
      break;
    case 'AREA_DESC':
      groups.sort((a, b) => cmpStr(b.rows[0]?.areaLower || '', a.rows[0]?.areaLower || '') || byName(a, b));
      break;
    case 'LOC_ASC':
    case 'LOC_DESC': {
      const dir: 1 | -1 = option === 'LOC_ASC' ? 1 : -1;
      const locCache = new Map<InventorySkuGroup, string>();
      for (let i = 0; i < groups.length; i++) {
        locCache.set(groups[i], getGroupFirstLocAndArea(groups[i]).loc);
      }
      groups.sort((a, b) => cmpNullableNatural(locCache.get(a) || '', locCache.get(b) || '', dir) || byName(a, b));
      break;
    }
    case 'GEDUNG_ASC':
    case 'GEDUNG_DESC': {
      const dir: 1 | -1 = option === 'GEDUNG_ASC' ? 1 : -1;
      const resolver = sortOptions?.resolveBuilding;
      const bldCache = new Map<InventorySkuGroup, string>();
      for (let i = 0; i < groups.length; i++) {
        const info = getGroupFirstLocAndArea(groups[i]);
        bldCache.set(groups[i], resolver ? resolver(info.loc, info.area) : '-');
      }
      groups.sort((a, b) => cmpNullableNatural(bldCache.get(a) || '-', bldCache.get(b) || '-', dir) || byName(a, b));
      break;
    }
    case 'DIPESAN_DESC':
    case 'DIPESAN_ASC': {
      const dir: 1 | -1 = option === 'DIPESAN_ASC' ? 1 : -1;
      const valCache = new Map<InventorySkuGroup, number>();
      for (let i = 0; i < groups.length; i++) {
        valCache.set(groups[i], getGroupReservedAndAvailable(groups[i], sortOptions?.binReservations).dipesan);
      }
      groups.sort((a, b) => dir * ((valCache.get(a) || 0) - (valCache.get(b) || 0)) || byName(a, b));
      break;
    }
    case 'TERSEDIA_DESC':
    case 'TERSEDIA_ASC': {
      const dir: 1 | -1 = option === 'TERSEDIA_ASC' ? 1 : -1;
      const valCache = new Map<InventorySkuGroup, number>();
      for (let i = 0; i < groups.length; i++) {
        valCache.set(groups[i], getGroupReservedAndAvailable(groups[i], sortOptions?.binReservations).tersedia);
      }
      groups.sort((a, b) => dir * ((valCache.get(a) || 0) - (valCache.get(b) || 0)) || byName(a, b));
      break;
    }
    default:
      groups.sort(byName);
      break;
  }

  // Flatten back to array of rows
  const sortedRows: InventoryAreaRow[] = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    for (let j = 0; j < g.rows.length; j++) {
      sortedRows.push(g.rows[j]);
    }
  }

  return recalculateRowSpans(sortedRows);
}

/**
 * Excel-style column quantity filter for DP, Fisik, Dipesan, and Tersedia.
 * Returns original `rows` reference when no filter is active (0 allocation).
 */
export function filterAreaRowsByQty(
  rows: InventoryAreaRow[],
  qtyFilters?: InventoryQtyFilters,
  binReservations?: BinReservationSummary
): InventoryAreaRow[] {
  if (!hasAnyActiveQtyFilter(qtyFilters)) return rows;

  const hasDp = isQtyFilterActive(qtyFilters?.dp);
  const hasFisik = isQtyFilterActive(qtyFilters?.fisik);
  const hasDipesan = isQtyFilterActive(qtyFilters?.dipesan);
  const hasTersedia = isQtyFilterActive(qtyFilters?.tersedia);
  const hasLocLevelFilter = hasFisik || hasDipesan || hasTersedia;

  const out: InventoryAreaRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (hasDp && !matchesQtyFilter(row.dp, qtyFilters?.dp)) {
      continue;
    }

    if (!hasLocLevelFilter) {
      out.push(row);
      continue;
    }

    const areaNorm = (row.area || '').trim().toUpperCase();
    const isDoNotPickArea =
      areaNorm === 'STAGING' ||
      areaNorm === 'PERBAIKAN' ||
      areaNorm === 'ANOMALI' ||
      areaNorm === 'SORTIR' ||
      (getRegisteredAreaRule(row.area)?.pickingPriority ?? 1) >= 6;

    const rawLocs: AreaLocationEntry[] =
      row.locations && row.locations.length > 0
        ? row.locations
        : [{ lokasi: '-', qty: row.qty, neg: row.qty < 0 }];

    const keptLocs: AreaLocationEntry[] = [];
    let keptTotal = 0;
    for (let j = 0; j < rawLocs.length; j++) {
      const loc = rawLocs[j];
      const locCode = String(loc.lokasi || '-').trim().toUpperCase();
      const hasValidLoc = locCode !== '-' && locCode !== '';
      const isPickable =
        hasValidLoc && !isDoNotPickArea && getPickingPriority(locCode, row.area) <= 4;
      const fisikQty = Number(loc.qty) || 0;
      const reservedQty =
        hasValidLoc && areaNorm !== 'STAGING' && binReservations
          ? binReservations.bySkuLoc.get(buildSkuLocReservationKey(row.sku, locCode))?.totalQty || 0
          : 0;

      if (hasFisik && !matchesQtyFilter(fisikQty, qtyFilters?.fisik)) continue;
      if (hasDipesan && !matchesQtyFilter(reservedQty, qtyFilters?.dipesan)) continue;
      if (hasTersedia) {
        if (!isPickable) continue;
        const availQty = Math.max(0, fisikQty - reservedQty);
        if (!matchesQtyFilter(availQty, qtyFilters?.tersedia)) continue;
      }

      if (hasValidLoc) {
        keptLocs.push(loc);
      }
      keptTotal += fisikQty;
    }

    if (row.locations && row.locations.length > 0) {
      if (keptLocs.length === 0) continue;
      if (keptLocs.length === row.locations.length) {
        out.push(row);
      } else {
        out.push({
          ...row,
          locations: keptLocs,
          qty: keptTotal,
          locStr: keptLocs.map((l) => l.lokasi).join(', '),
          locCodesLower: keptLocs.map((l) => l.lokasi.toLowerCase()),
        });
      }
    } else {
      // No physical location rows: keep row only if empty sentinel passed checks
      const dummyFisik = Number(row.qty) || 0;
      if (hasFisik && !matchesQtyFilter(dummyFisik, qtyFilters?.fisik)) continue;
      if (hasDipesan && !matchesQtyFilter(0, qtyFilters?.dipesan)) continue;
      if (hasTersedia) continue;
      out.push(row);
    }
  }

  return recalculateRowSpans(out);
}

export type InventoryStockStatusFilter =
  | 'ADA_STOK'
  | 'FISIK_ONLY'
  | 'DP_ONLY'
  | 'STOK_MINUS'
  | 'TANPA_MASTER'
  | 'ALL';

export interface InventoryAreaFilter {
  query: string;
  selectedArea?: string; // 'ALL' or 'Warehouse', 'Blok F', 'Perbaikan', 'Koli', atau Area kustom
  onlyActive?: boolean;
  stockStatus?: InventoryStockStatusFilter;
  selectedSize?: string; // 'ALL' or normalized size token
  locationExpr?: string; // e.g. "A001-005", "B, C", "A001-010, B001"
  selectedBlocks?: string[]; // e.g. ['B', 'C']
  extraLocationBlocks?: LocationBlockOption[];
  /** Jika true, lewati recalculateRowSpans (cepat saat hasil langsung di-group/di-sort oleh pemanggil) */
  skipRowSpanRecalc?: boolean;
}

export function filterAreaRows(rows: InventoryAreaRow[], f: InventoryAreaFilter): InventoryAreaRow[] {
  const keywords = f.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const selArea = f.selectedArea && f.selectedArea !== 'ALL' ? f.selectedArea.trim().toLowerCase() : null;
  const selAreaNorm = selArea ? normalizeAreaKeyForCompare(selArea) : null;
  const selSize = f.selectedSize && f.selectedSize !== 'ALL' ? f.selectedSize.trim().toUpperCase() : null;
  const stockStatus: InventoryStockStatusFilter =
    f.stockStatus ?? (f.onlyActive ? 'ADA_STOK' : 'ALL');
  const locMatcher = compileLocationFilter(f.locationExpr, f.selectedBlocks, f.extraLocationBlocks);

  const rawOut: InventoryAreaRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    let r = rows[i];

    // Keyword check FIRST (fast fail before object cloning for location filter!)
    if (keywords.length > 0) {
      let ok = true;
      const szLo = r.sizeLower ?? r.size.toLowerCase();
      for (let k = 0; k < keywords.length; k++) {
        const kw = keywords[k];
        // Match structured fields ONLY:
        // - Nama Produk / SKU / Kategori: substring match
        // - Size: exact match (prevent "s" hitting "xs")
        // - Area & Kode Rak: exact or prefix match (prevent "hope" hitting "SHOPEE"!)
        // - Comparison Group label ("Siap Jual / Gudang Utama") is intentionally excluded!
        const matched =
          r.pLower.includes(kw) ||
          r.skuLower.includes(kw) ||
          r.kategoriLower.includes(kw) ||
          szLo === kw ||
          r.areaLower === kw ||
          (kw.length >= 2 && r.areaLower.startsWith(kw)) ||
          matchesStructuredLocation(r.locCodesLower, kw);
        if (!matched) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
    }

    if (selAreaNorm) {
      const rowAreaNorm = normalizeAreaKeyForCompare(r.area);
      if (selAreaNorm === 'perbaikan') {
        if (r.groupType !== 'PERBAIKAN' && rowAreaNorm !== 'perbaikan' && rowAreaNorm !== 'sortir') continue;
      } else if (rowAreaNorm !== selAreaNorm) {
        continue;
      }
    }

    if (selSize) {
      if (String(r.size || '').trim().toUpperCase() !== selSize) continue;
    }

    // Jika filter lokasi spesifik / blok aktif (mis. A001-005 atau B & C),
    // potong lokasi & qty baris agar HANYA menghitung stok di lokasi yang diminta (0 Byte egress)
    if (locMatcher.isActive) {
      const matchedLocs = r.locations.filter((l) => l && l.lokasi && locMatcher.matches(l.lokasi));
      if (matchedLocs.length === 0) continue;
      let scopedQty = 0;
      let hasNeg = false;
      const scopedLocCodes: string[] = [];
      for (let j = 0; j < matchedLocs.length; j++) {
        const q = Number(matchedLocs[j].qty) || 0;
        scopedQty += q;
        if (q < 0) hasNeg = true;
        scopedLocCodes.push(matchedLocs[j].lokasi.toLowerCase());
      }
      const scopedLocStr = matchedLocs.map((l) => `${l.lokasi} (${l.qty})`).join(', ');
      r = {
        ...r,
        locations: matchedLocs,
        locCodesLower: scopedLocCodes,
        qty: scopedQty,
        locStr: scopedLocStr,
        isNeg: scopedQty < 0 || hasNeg,
        active: scopedQty !== 0 || matchedLocs.length > 0,
      };
    }

    if (stockStatus === 'ADA_STOK') {
      if (locMatcher.isActive) {
        if (r.qty <= 0 && !r.isNeg) continue;
      } else if (!r.active) {
        continue;
      }
    } else if (stockStatus === 'FISIK_ONLY') {
      if (r.qty <= 0) continue;
    } else if (stockStatus === 'DP_ONLY') {
      if (!(r.dp !== 0 && r.qty <= 0)) continue;
    } else if (stockStatus === 'STOK_MINUS') {
      const hasNegLoc = r.locations.some((l) => l.qty < 0);
      if (!(r.qty < 0 || r.isNeg || hasNegLoc)) continue;
    } else if (stockStatus === 'TANPA_MASTER') {
      if (!(r.isMissingMaster || r.isCorruptedSkuFlag)) continue;
    }

    rawOut.push(r);
  }

  // Skip heavy rowSpan cloning when caller already pre-sorted and groups rows downstream
  return f.skipRowSpanRecalc ? rawOut : recalculateRowSpans(rawOut);
}

export interface InventoryAreaStats {
  skuCount: number;
  totalFisik: number;
  totalDp: number;
  areaRowCount: number;
  activeLocationsCount: number;
}

export function computeAreaStats(rows: InventoryAreaRow[]): InventoryAreaStats {
  const skus = new Set<string>();
  const locs = new Set<string>();
  let totalFisik = 0;
  let totalDp = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!skus.has(r.sku)) {
      skus.add(r.sku);
      totalDp += r.skuTotalDp;
    }
    totalFisik += r.qty;
    for (let j = 0; j < r.locations.length; j++) {
      if (r.locations[j].qty > 0) {
        locs.add(r.locations[j].lokasi);
      }
    }
  }

  return {
    skuCount: skus.size,
    totalFisik,
    totalDp,
    areaRowCount: rows.length,
    activeLocationsCount: locs.size,
  };
}

export function buildAreaInventoryCsv(rows: InventoryAreaRow[]): string {
  const headers = ['KATEGORI', 'NAMA_PRODUK', 'SIZE', 'SKU', 'AREA', 'KELOMPOK_KOMPARASI', 'DEALPOS', 'QTY_FISIK', 'RINCIAN_LOKASI', 'STATUS_MASTER'];
  const lines: string[] = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const masterStatus = r.isCorruptedSkuFlag
      ? 'ANOMALI_SKU_RUSAK'
      : r.isMissingMaster
        ? 'TANPA_MASTER'
        : 'OK';
    const cells: Array<string | number> = [
      csvText(r.kategori),
      csvText(r.produk),
      csvText(r.size || '-'),
      csvText(r.sku),
      csvText(r.area),
      csvText(r.comparisonGroupLabel || '-'),
      r.dp,
      r.qty,
      csvText(r.locStr || '-'),
      csvText(masterStatus),
    ];
    lines[i] = cells.join(',');
  }
  return '\uFEFF' + headers.join(',') + '\n' + lines.join('\n');
}

/**
 * Ekspor CSV rinci 1 baris per (LOKASI_RAK + SKU) sesuai hasil filter lokasi aktif.
 */
export function buildLocationDetailCsv(rows: InventoryAreaRow[]): string {
  const headers = ['LOKASI_RAK', 'AREA', 'KATEGORI', 'NAMA_PRODUK', 'SIZE', 'SKU', 'QTY_DI_LOKASI', 'DEALPOS', 'STATUS_MASTER'];
  const entries: Array<{
    lokasi: string;
    area: string;
    kategori: string;
    produk: string;
    size: string;
    sku: string;
    qty: number;
    dp: number;
    statusMaster: string;
  }> = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r.locations || r.locations.length === 0) continue;
    const statusMaster = r.isCorruptedSkuFlag
      ? 'ANOMALI_SKU_RUSAK'
      : r.isMissingMaster
        ? 'TANPA_MASTER'
        : 'OK';
    for (let j = 0; j < r.locations.length; j++) {
      const l = r.locations[j];
      if (!l || !l.lokasi || l.lokasi === '-') continue;
      entries.push({
        lokasi: l.lokasi,
        area: r.area,
        kategori: r.kategori,
        produk: r.produk,
        size: r.size || '-',
        sku: r.sku,
        qty: Number(l.qty) || 0,
        dp: r.dp,
        statusMaster,
      });
    }
  }

  entries.sort((a, b) => {
    const lc = a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true, sensitivity: 'base' });
    if (lc !== 0) return lc;
    const pc = a.produk.localeCompare(b.produk, undefined, { sensitivity: 'base' });
    if (pc !== 0) return pc;
    return a.sku.localeCompare(b.sku);
  });

  const lines = entries.map((e) =>
    [
      csvText(e.lokasi),
      csvText(e.area),
      csvText(e.kategori),
      csvText(e.produk),
      csvText(e.size),
      csvText(e.sku),
      e.qty,
      e.dp,
      csvText(e.statusMaster),
    ].join(',')
  );

  return '\uFEFF' + headers.join(',') + '\n' + lines.join('\n');
}



