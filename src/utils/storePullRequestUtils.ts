import { ProductItem } from '../types';
import { getFullStoreName, STORE_CODE_TO_FULL_NAME } from '../services/gasManualShipment';
import { lookupProductBySku } from './productLookup';

export type StorePullFilterMode =
  | 'ALL'
  | 'ZERO_WH_ANY'
  | 'NEEDS_STORE_PULL'
  | 'OUT_OF_STOCK_ALL';

export interface StoreStockOption {
  store: string;
  storeFullName: string;
  qty: number;
  isPriority?: boolean;
}

export interface StorePullOrderItemInput {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  item_type?: string;
}

export type StorePullUrgency = 'urgent' | 'medium' | 'normal';

export interface StorePullOrderInput {
  id: string;
  orderNo: string;
  dailySeqNo: number | null;
  courierName: string;
  recipientName: string;
  serviceTier?: string;
  courierGroup?: string;
  shipByDeadline?: string;
  items: StorePullOrderItemInput[];
}

export interface StorePullStockLike {
  warehouseTotalQty?: number;
  storeStocks?: Array<{ store: string; qty: number }>;
}

export interface StorePullLine {
  key: string;
  orderId: string;
  orderNo: string;
  dailySeqNo: number | null;
  courierName: string;
  recipientName: string;
  serviceTier: string;
  courierGroup: string;
  shipByDeadline: string;
  urgencyLevel: StorePullUrgency;
  sku: string;
  namaProduk: string;
  size: string;
  qtyNeeded: number;
  warehouseQty: number;
  storeOptions: StoreStockOption[];
  isOutOfStockAll: boolean;
  selectedStore: string | null;
}

export interface StorePullGroup {
  store: string;
  storeFullName: string;
  items: StorePullLine[];
  totalPcs: number;
  distinctOrders: number;
}

export interface OrderStorePullStatus {
  hasZeroWh: boolean;
  needsStorePull: boolean;
  isOutOfStockAll: boolean;
  zeroWhItemCount: number;
  availableStoreCount: number;
}

export interface StorePullSummary {
  totalAffectedOrders: number;
  needsStorePullOrderCount: number;
  outOfStockOrderCount: number;
  groups: StorePullGroup[];
  outOfStockLines: StorePullLine[];
  unallocatedLines: StorePullLine[];
}

const NON_STORE_CHANNEL_KEYS = new Set([
  'WAREHOUSE',
  'MARKETPLACE',
  'TOTAL',
  'TOTAL_STOK',
  'ONLINE',
  'WH',
  'QC',
  'GA',
  'LOG',
  'MAP',
  'LIVE',
  'STUDIO',
  'PERMAK',
  'DEFECT',
  'GUDANG',
  'GUDANG_UTAMA',
  'GUDANG_AWAL',
  'WEB',
  'SHP',
  'TPD',
  'TTK',
  'LZD',
  'WOO',
  'SHOPEE',
  'TIKTOK',
  'TOKOPEDIA',
  'LAZADA',
  'WEBSITE',
  'WOOCOMMERCE',
  'BLOK_F',
  'SORTIR',
  'PERBAIKAN',
  'ANOMALI',
  'PRICE',
  'HARGA',
  'TAG_PRICE',
  'TAGPRICE',
  'HPP',
  'COGS',
  'UNIT_PRICE',
  'UNITPRICE',
  'MODAL',
  'RETAIL',
  'SELL_PRICE',
  'CABANG',
  'B',
]);

/**
 * DealPOS `dealpos_channels.TP` menyimpan Tag Price (harga banderol mis. 350000),
 * bukan stok outlet Tunjungan Plaza (TP). Deteksi agar cache lama IndexedDB pun aman.
 */
function isCorruptedPriceAsStock(code: string, qty: number, masterPrice: number): boolean {
  if (!Number.isFinite(qty) || qty <= 0) return false;
  if (code === 'TP' && qty >= 10000) return true;
  if (masterPrice > 0 && qty === masterPrice && qty >= 10000) return true;
  return false;
}

export const BUILTIN_STORE_CODE_ALIASES: Record<string, string> = {
  PANAKKUKANG_MALL_MAKASSAR: 'PNK',
  PANAKKUKANGMALLMAKASSAR: 'PNK',
};

let customStoreCodeAliases: Map<string, string> = new Map();

function compactAliasKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '');
}

/**
 * Mendaftarkan alias/singkatan kode store/bazaar kustom dari Pengaturan Fulfilment (0 byte egress).
 */
export function registerCustomStoreCodeAliases(
  aliases?: Record<string, string> | null
): void {
  const next = new Map<string, string>();
  if (aliases && typeof aliases === 'object') {
    for (const [rawKey, rawVal] of Object.entries(aliases)) {
      const k = compactAliasKey(rawKey);
      const v = String(rawVal || '').trim().toUpperCase();
      if (k && v) next.set(k, v);
    }
  }
  customStoreCodeAliases = next;
}

/**
 * Menormalkan nama/key cabang DealPOS yang panjang (mis. PANAKKUKANG_MALL_MAKASSAR) menjadi kode singkat (PNK).
 */
export function normalizeStoreChannelCode(rawCode: string): string {
  const clean = String(rawCode || '').trim().toUpperCase();
  if (!clean) return '';
  const compact = compactAliasKey(clean);
  if (customStoreCodeAliases.has(compact)) {
    return customStoreCodeAliases.get(compact)!;
  }
  if (BUILTIN_STORE_CODE_ALIASES[clean]) {
    return BUILTIN_STORE_CODE_ALIASES[clean];
  }
  if (BUILTIN_STORE_CODE_ALIASES[compact]) {
    return BUILTIN_STORE_CODE_ALIASES[compact];
  }
  return clean;
}

export function resolveStoreFullName(storeCode: string): string {
  const clean = normalizeStoreChannelCode(storeCode);
  if (!clean) return '-';
  if (STORE_CODE_TO_FULL_NAME[clean]) return STORE_CODE_TO_FULL_NAME[clean];
  const resolved = getFullStoreName(clean);
  return resolved || clean;
}

/**
 * Ambil seluruh saldo stok Store (> 0) untuk 1 SKU langsung dari Master Produk
 * (0 byte egress tambahan, tanpa terpotong limit maxStoresShown = 3).
 */
export function getAllStoreStocksForSku(
  sku: string,
  productCatalog: ProductItem[],
  storePriority: string[] = [],
  fallbackStoreStocks: Array<{ store: string; qty: number }> = []
): StoreStockOption[] {
  const cleanSku = String(sku || '').trim().toUpperCase();
  if (!cleanSku) return [];

  const lookup = lookupProductBySku(cleanSku, productCatalog);
  const masterAny = lookup.masterItem as any;
  const masterPrice = Number(lookup.masterItem?.price || masterAny?.harga || 0) || 0;
  const bMap = masterAny?.b && typeof masterAny.b === 'object' ? masterAny.b : {};
  const dpMap =
    masterAny?.dealpos_channels && typeof masterAny.dealpos_channels === 'object'
      ? masterAny.dealpos_channels
      : {};
  const dpCabang = dpMap?.cabang && typeof dpMap.cabang === 'object' ? dpMap.cabang : {};
  const dpB = dpMap?.b && typeof dpMap.b === 'object' ? dpMap.b : {};

  const prioritySet = new Set(
    storePriority.map((s) => normalizeStoreChannelCode(s)).filter(Boolean)
  );
  const options: StoreStockOption[] = [];
  const seen = new Set<string>();

  // Buat indeks nilai ter-normalisasi agar alias seperti PANAKKUKANG_MALL_MAKASSAR langsung cocok dengan PNK
  const findNormalizedQty = (
    map: Record<string, unknown>,
    targetCode: string,
    allowTp: boolean
  ): unknown => {
    if (!map || typeof map !== 'object') return undefined;
    if (targetCode in map) return map[targetCode];
    for (const [k, v] of Object.entries(map)) {
      if (!allowTp && String(k || '').trim().toUpperCase() === 'TP') continue;
      if (normalizeStoreChannelCode(k) === targetCode) return v;
    }
    return undefined;
  };

  for (const prioCode of storePriority) {
    const code = normalizeStoreChannelCode(prioCode);
    if (!code || seen.has(code) || NON_STORE_CHANNEL_KEYS.has(code)) continue;
    const rawVal =
      code === 'TP'
        ? findNormalizedQty(dpCabang, code, true) ??
          findNormalizedQty(dpB, code, true) ??
          findNormalizedQty(bMap, code, true)
        : findNormalizedQty(dpCabang, code, true) ??
          findNormalizedQty(dpB, code, true) ??
          findNormalizedQty(dpMap, code, false) ??
          findNormalizedQty(bMap, code, true);
    const qty = Number(rawVal) || 0;
    if (qty > 0 && !isCorruptedPriceAsStock(code, qty, masterPrice)) {
      seen.add(code);
      options.push({
        store: code,
        storeFullName: resolveStoreFullName(code),
        qty,
        isPriority: true,
      });
    }
  }

  for (const sourceSpec of [
    { map: dpCabang, allowTp: true },
    { map: dpB, allowTp: true },
    { map: dpMap, allowTp: false },
    { map: bMap, allowTp: true },
  ]) {
    for (const [k, v] of Object.entries(sourceSpec.map)) {
      const rawKey = String(k || '').trim().toUpperCase();
      if (!rawKey || NON_STORE_CHANNEL_KEYS.has(rawKey)) continue;
      if (!sourceSpec.allowTp && rawKey === 'TP') continue;
      const code = normalizeStoreChannelCode(rawKey);
      if (!code || seen.has(code) || NON_STORE_CHANNEL_KEYS.has(code)) continue;
      const qty = Number(v) || 0;
      if (qty > 0 && !isCorruptedPriceAsStock(code, qty, masterPrice)) {
        seen.add(code);
        options.push({
          store: code,
          storeFullName: resolveStoreFullName(code),
          qty,
          isPriority: prioritySet.has(code),
        });
      }
    }
  }

  for (const fb of fallbackStoreStocks) {
    const rawKey = String(fb.store || '').trim().toUpperCase();
    const code = normalizeStoreChannelCode(rawKey);
    const qty = Number(fb.qty) || 0;
    if (
      !code ||
      seen.has(code) ||
      NON_STORE_CHANNEL_KEYS.has(rawKey) ||
      NON_STORE_CHANNEL_KEYS.has(code) ||
      qty <= 0 ||
      isCorruptedPriceAsStock(code, qty, masterPrice)
    ) {
      continue;
    }
    seen.add(code);
    options.push({
      store: code,
      storeFullName: resolveStoreFullName(code),
      qty,
      isPriority: prioritySet.has(code),
    });
  }

  return options;
}

const SHORT_MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des',
];

export function parseSlaDeadlineMs(raw?: string): number | null {
  const s = String(raw || '').trim();
  if (!s || s === '-' || s === '/') return null;

  // DD/MM/YYYY HH:mm(:ss) atau DD-MM-YYYY HH:mm(:ss)
  const dm = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[,\s]+(\d{1,2})[:.](\d{2}))?/);
  if (dm) {
    const d = Number(dm[1]);
    const m = Number(dm[2]) - 1;
    const y = Number(dm[3]);
    const hh = dm[4] ? Number(dm[4]) : 23;
    const mm = dm[5] ? Number(dm[5]) : 59;
    const dt = new Date(y, m, d, hh, mm, 0);
    if (!Number.isNaN(dt.getTime())) return dt.getTime();
  }

  // DD MMM YYYY HH:mm (mis. "07 Des 2026 16:59")
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return parsed;
  return null;
}

export function formatSlaDeadlineShort(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean || clean === '-' || clean === '/') return '';
  const ms = parseSlaDeadlineMs(clean);
  if (ms === null) return clean;
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const mmm = SHORT_MONTHS_ID[d.getMonth()] || 'Jan';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd} ${mmm}, ${hh}.${mm}`;
}

export function classifyStorePullUrgency(
  serviceTier?: string,
  courierGroup?: string,
  courierName?: string,
  shipByDeadline?: string,
  nowMs: number = Date.now()
): StorePullUrgency {
  const tier = String(serviceTier || '').trim().toLowerCase();
  const grp = String(courierGroup || '').trim().toUpperCase();
  const courier = String(courierName || '').trim().toLowerCase();

  if (tier === 'instan' || grp === 'INSTAN' || /\binstan(t)?\b/.test(courier)) {
    return 'urgent';
  }
  const slaMs = parseSlaDeadlineMs(shipByDeadline);
  if (slaMs !== null && slaMs - nowMs <= 60 * 60 * 1000) {
    return 'urgent';
  }
  if (tier === 'sameday' || grp === 'SAMEDAY' || /same\s*day/.test(courier)) {
    return 'medium';
  }
  return 'normal';
}

export function adaptOnlineOrdersForStorePull(
  orders: Array<{
    id: string;
    order_no: string;
    daily_seq_no?: number | null;
    courier_name?: string;
    recipient_name?: string;
    service_tier?: string;
    courier_group?: string;
    ship_by_deadline?: string;
    items: Array<{
      sku: string;
      nama_produk: string;
      size: string;
      qty: number;
      item_type?: string;
    }>;
  }>
): StorePullOrderInput[] {
  return orders.map((o) => ({
    id: o.id,
    orderNo: o.order_no,
    dailySeqNo: o.daily_seq_no ?? null,
    courierName: o.courier_name || '-',
    recipientName: o.recipient_name || '-',
    serviceTier: o.service_tier || '',
    courierGroup: o.courier_group || '',
    shipByDeadline: o.ship_by_deadline || '',
    items: (o.items || []).filter((it) => it.item_type !== 'packaging'),
  }));
}

export function adaptIgLiveOrdersForStorePull(
  orders: Array<{
    id: string;
    no_pesanan: string;
    daily_seq_no?: number | null;
    ekspedisi?: string;
    layanan?: string;
    nama_pembeli?: string;
    username_ig?: string;
    items: Array<{
      sku: string;
      nama_produk: string;
      size: string;
      qty: number;
    }>;
  }>
): StorePullOrderInput[] {
  return orders.map((o) => {
    const combinedCourier = [o.ekspedisi, o.layanan].filter(Boolean).join(' ').trim();
    const lower = combinedCourier.toLowerCase();
    const serviceTier = /\binstan(t)?\b/.test(lower)
      ? 'instan'
      : /same\s*day/.test(lower)
      ? 'sameday'
      : 'reguler';
    return {
      id: o.id,
      orderNo: o.no_pesanan,
      dailySeqNo: o.daily_seq_no ?? null,
      courierName: combinedCourier || '-',
      recipientName: o.nama_pembeli || (o.username_ig ? `@${o.username_ig.replace(/^@/, '')}` : '-'),
      serviceTier,
      courierGroup: serviceTier === 'instan' ? 'INSTAN' : serviceTier === 'sameday' ? 'SAMEDAY' : '',
      shipByDeadline: '',
      items: o.items || [],
    };
  });
}

/**
 * Evaluasi apakah 1 pesanan memiliki item dengan kekurangan stok Warehouse (shortage > 0)
 * dan apakah tersedia stok di Store atau kosong total.
 */
export function getOrderStorePullStatus(
  order: StorePullOrderInput,
  stockMap: Map<string, StorePullStockLike>,
  productCatalog: ProductItem[],
  storePriority: string[] = []
): OrderStorePullStatus {
  let zeroWhItemCount = 0;
  let needsStorePull = false;
  let allZeroWhOutEverywhere = true;
  const storeCodeSet = new Set<string>();

  for (const it of order.items || []) {
    if (it.item_type === 'packaging') continue;
    const cleanSku = String(it.sku || '').trim().toUpperCase();
    if (!cleanSku || !stockMap.has(cleanSku)) continue;

    const avail = stockMap.get(cleanSku);
    const whQty = Math.max(0, Number(avail?.warehouseTotalQty ?? 0));
    const orderedQty = Math.max(1, Number(it.qty) || 1);
    const shortageQty = Math.max(0, orderedQty - whQty);
    if (shortageQty <= 0) continue;

    zeroWhItemCount += 1;
    const storeOpts = getAllStoreStocksForSku(
      cleanSku,
      productCatalog,
      storePriority,
      avail?.storeStocks || []
    );
    if (storeOpts.length > 0) {
      needsStorePull = true;
      allZeroWhOutEverywhere = false;
      for (const opt of storeOpts) storeCodeSet.add(opt.store);
    }
  }

  return {
    hasZeroWh: zeroWhItemCount > 0,
    needsStorePull,
    isOutOfStockAll: zeroWhItemCount > 0 && !needsStorePull && allZeroWhOutEverywhere,
    zeroWhItemCount,
    availableStoreCount: storeCodeSet.size,
  };
}

export function extractStorePullLines(
  orders: StorePullOrderInput[],
  stockMap: Map<string, StorePullStockLike>,
  productCatalog: ProductItem[],
  storePriority: string[] = [],
  nowMs: number = Date.now()
): StorePullLine[] {
  const lines: StorePullLine[] = [];

  for (const ord of orders) {
    const urgencyLevel = classifyStorePullUrgency(
      ord.serviceTier,
      ord.courierGroup,
      ord.courierName,
      ord.shipByDeadline,
      nowMs
    );
    (ord.items || []).forEach((it, idx) => {
      if (it.item_type === 'packaging') return;
      const cleanSku = String(it.sku || '').trim().toUpperCase();
      if (!cleanSku || !stockMap.has(cleanSku)) return;

      const avail = stockMap.get(cleanSku);
      const whQty = Math.max(0, Number(avail?.warehouseTotalQty ?? 0));
      const orderedQty = Math.max(1, Number(it.qty) || 1);
      const shortageQty = Math.max(0, orderedQty - whQty);
      if (shortageQty <= 0) return;

      const lookup = lookupProductBySku(
        cleanSku,
        productCatalog,
        it.nama_produk,
        it.size
      );
      const storeOptions = getAllStoreStocksForSku(
        cleanSku,
        productCatalog,
        storePriority,
        avail?.storeStocks || []
      );

      lines.push({
        key: `${ord.id}::${cleanSku}::${idx}`,
        orderId: ord.id,
        orderNo: ord.orderNo,
        dailySeqNo: ord.dailySeqNo ?? null,
        courierName: ord.courierName || '-',
        recipientName: ord.recipientName || '-',
        serviceTier: ord.serviceTier || '',
        courierGroup: ord.courierGroup || '',
        shipByDeadline: ord.shipByDeadline || '',
        urgencyLevel,
        sku: cleanSku,
        namaProduk: lookup.nama_produk || it.nama_produk || cleanSku,
        size: lookup.size || it.size || '-',
        qtyNeeded: shortageQty,
        warehouseQty: whQty,
        storeOptions,
        isOutOfStockAll: storeOptions.length === 0,
        selectedStore: null,
      });
    });
  }

  return lines;
}

/**
 * Algoritma greedy set-cover untuk mengelompokkan item stok WH 0 ke sesedikit mungkin
 * Store yang sama, sambil melacak kuota stok virtual Store per SKU & menghormati override manual.
 */
export function autoAssignOptimalStores(
  rawLines: StorePullLine[],
  storePriority: string[] = [],
  manualOverrides: Record<string, string> = {}
): StorePullSummary {
  const priorityRank = new Map<string, number>();
  storePriority.forEach((s, idx) => {
    const clean = String(s || '').trim().toUpperCase();
    if (clean && !priorityRank.has(clean)) priorityRank.set(clean, idx);
  });

  // Virtual remaining qty: store -> (sku -> qty)
  const virtualStock = new Map<string, Map<string, number>>();
  const candidateStoresSet = new Set<string>();
  for (const line of rawLines) {
    for (const opt of line.storeOptions) {
      candidateStoresSet.add(opt.store);
      if (!virtualStock.has(opt.store)) virtualStock.set(opt.store, new Map());
      const skuMap = virtualStock.get(opt.store)!;
      if (!skuMap.has(line.sku)) {
        skuMap.set(line.sku, opt.qty);
      }
    }
  }

  const assignedLines: StorePullLine[] = rawLines.map((l) => ({ ...l, selectedStore: null }));
  const unassignedIndices = new Set<number>();

  // 1. Apply explicit manual overrides first
  assignedLines.forEach((line, idx) => {
    if (line.isOutOfStockAll) return;
    const overrideStore = manualOverrides[line.key]
      ? String(manualOverrides[line.key]).trim().toUpperCase()
      : '';
    if (overrideStore && line.storeOptions.some((o) => o.store === overrideStore)) {
      line.selectedStore = overrideStore;
      const skuMap = virtualStock.get(overrideStore);
      if (skuMap) {
        const rem = skuMap.get(line.sku) || 0;
        skuMap.set(line.sku, Math.max(0, rem - line.qtyNeeded));
      }
    } else {
      unassignedIndices.add(idx);
    }
  });

  // 2. Two-tier Greedy Set Cover:
  //    Tier 1 = Store Prioritas (setelah Setup Store Priority diurutkan) selalu diutamakan penuh
  //    Tier 2 = Store Lain hanya dipakai jika seluruh Store Prioritas sudah habis stok untuk item sisa
  const runGreedyCoverPass = (poolStores: string[]) => {
    if (poolStores.length === 0) return;
    while (unassignedIndices.size > 0) {
      let bestStore: string | null = null;
      let bestCoveredIndices: number[] = [];
      let bestTotalQty = -1;
      let bestPrio = Number.MAX_SAFE_INTEGER;

      for (const store of poolStores) {
        const storeSkuMap = virtualStock.get(store);
        if (!storeSkuMap) continue;

        const tempSkuRem = new Map(storeSkuMap);
        const covered: number[] = [];
        let totalQtyScore = 0;

        for (const idx of unassignedIndices) {
          const line = assignedLines[idx];
          const rem = tempSkuRem.get(line.sku) || 0;
          if (rem >= line.qtyNeeded) {
            tempSkuRem.set(line.sku, rem - line.qtyNeeded);
            covered.push(idx);
            totalQtyScore += rem;
          }
        }

        if (covered.length === 0) continue;

        const prio = priorityRank.has(store) ? priorityRank.get(store)! : 9999;
        const isBetter =
          covered.length > bestCoveredIndices.length ||
          (covered.length === bestCoveredIndices.length && prio < bestPrio) ||
          (covered.length === bestCoveredIndices.length &&
            prio === bestPrio &&
            totalQtyScore > bestTotalQty) ||
          (covered.length === bestCoveredIndices.length &&
            prio === bestPrio &&
            totalQtyScore === bestTotalQty &&
            bestStore !== null &&
            store.localeCompare(bestStore) < 0);

        if (isBetter) {
          bestStore = store;
          bestCoveredIndices = covered;
          bestTotalQty = totalQtyScore;
          bestPrio = prio;
        }
      }

      if (!bestStore || bestCoveredIndices.length === 0) break;

      const storeSkuMap = virtualStock.get(bestStore)!;
      for (const idx of bestCoveredIndices) {
        const line = assignedLines[idx];
        line.selectedStore = bestStore;
        const rem = storeSkuMap.get(line.sku) || 0;
        storeSkuMap.set(line.sku, Math.max(0, rem - line.qtyNeeded));
        unassignedIndices.delete(idx);
      }
    }
  };

  const allCandidateStores = Array.from(candidateStoresSet);
  const priorityPool = allCandidateStores.filter((s) => priorityRank.has(s));
  const fallbackPool = allCandidateStores.filter((s) => !priorityRank.has(s));

  if (priorityPool.length > 0) {
    runGreedyCoverPass(priorityPool);
  }
  if (unassignedIndices.size > 0 && fallbackPool.length > 0) {
    runGreedyCoverPass(fallbackPool);
  }

  // 3. Fallback: assign any leftover line whose qtyNeeded > single-store remaining stock (prefer priority stores first)
  for (const idx of Array.from(unassignedIndices)) {
    const line = assignedLines[idx];
    let fallbackStore: string | null = null;
    let fallbackRem = 0;
    let fallbackIsPriority = false;
    for (const opt of line.storeOptions) {
      const rem = virtualStock.get(opt.store)?.get(line.sku) || 0;
      if (rem <= 0) continue;
      const isPrio = priorityRank.has(opt.store);
      if (
        !fallbackStore ||
        (isPrio && !fallbackIsPriority) ||
        (isPrio === fallbackIsPriority && rem > fallbackRem)
      ) {
        fallbackRem = rem;
        fallbackStore = opt.store;
        fallbackIsPriority = isPrio;
      }
    }
    if (fallbackStore && fallbackRem > 0) {
      line.selectedStore = fallbackStore;
      const storeSkuMap = virtualStock.get(fallbackStore);
      if (storeSkuMap) {
        storeSkuMap.set(line.sku, Math.max(0, fallbackRem - line.qtyNeeded));
      }
      unassignedIndices.delete(idx);
    }
  }

  const groupMap = new Map<string, StorePullLine[]>();
  const outOfStockLines: StorePullLine[] = [];
  const unallocatedLines: StorePullLine[] = [];

  for (const line of assignedLines) {
    if (line.isOutOfStockAll) {
      outOfStockLines.push(line);
      continue;
    }
    if (!line.selectedStore) {
      unallocatedLines.push(line);
      continue;
    }
    if (!groupMap.has(line.selectedStore)) groupMap.set(line.selectedStore, []);
    groupMap.get(line.selectedStore)!.push(line);
  }

  const groups: StorePullGroup[] = Array.from(groupMap.entries())
    .map(([store, items]) => {
      const distinctOrderSet = new Set(items.map((i) => i.orderNo));
      const totalPcs = items.reduce((s, i) => s + i.qtyNeeded, 0);
      return {
        store,
        storeFullName: resolveStoreFullName(store),
        items,
        totalPcs,
        distinctOrders: distinctOrderSet.size,
      };
    })
    .sort((a, b) => {
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      if (b.totalPcs !== a.totalPcs) return b.totalPcs - a.totalPcs;
      return a.store.localeCompare(b.store);
    });

  const allAffectedOrderIds = new Set(assignedLines.map((l) => l.orderId));
  const needsPullOrderIds = new Set(
    assignedLines.filter((l) => !l.isOutOfStockAll).map((l) => l.orderId)
  );
  const outOrderIds = new Set(
    assignedLines
      .filter((l) => l.isOutOfStockAll && !needsPullOrderIds.has(l.orderId))
      .map((l) => l.orderId)
  );

  return {
    totalAffectedOrders: allAffectedOrderIds.size,
    needsStorePullOrderCount: needsPullOrderIds.size,
    outOfStockOrderCount: outOrderIds.size,
    groups,
    outOfStockLines,
    unallocatedLines,
  };
}

function formatShortSizeTag(size?: string): string {
  const clean = String(size || '').trim();
  if (!clean || clean === '-' || clean.toLowerCase() === 'default') return '';
  return ` (${clean})`;
}

/**
 * Bangun teks permintaan ambil barang siap-kopas untuk 1 Store tertentu.
 * - Mengelompokkan item yang dibutuhkan saja di bawah tiap No. Pesanan (Instant = Urgent, Same Day = Medium, SLA <= 1 jam = Urgent).
 * - Seluruh item yang dikirim ke Store hanya mencakup qty kekurangan (shortage > 0).
 */
export function generateStorePullWording(
  group: StorePullGroup,
  channelLabel: string,
  nowMs: number = Date.now()
): string {
  const headerChannel = channelLabel ? `pesanan ${channelLabel}` : 'pesanan online';

  // Kelompokkan item per No. Pesanan
  const orderMap = new Map<
    string,
    {
      orderNo: string;
      dailySeqNo: number | null;
      courierName: string;
      serviceTier: string;
      courierGroup: string;
      shipByDeadline: string;
      urgencyLevel: StorePullUrgency;
      items: StorePullLine[];
    }
  >();

  for (const item of group.items) {
    const u =
      item.urgencyLevel ||
      classifyStorePullUrgency(
        item.serviceTier,
        item.courierGroup,
        item.courierName,
        item.shipByDeadline,
        nowMs
      );
    const existing = orderMap.get(item.orderNo);
    if (existing) {
      existing.items.push(item);
      if (u === 'urgent') existing.urgencyLevel = 'urgent';
      else if (u === 'medium' && existing.urgencyLevel === 'normal') existing.urgencyLevel = 'medium';
    } else {
      orderMap.set(item.orderNo, {
        orderNo: item.orderNo,
        dailySeqNo: item.dailySeqNo,
        courierName: item.courierName,
        serviceTier: item.serviceTier || '',
        courierGroup: item.courierGroup || '',
        shipByDeadline: item.shipByDeadline || '',
        urgencyLevel: u,
        items: [item],
      });
    }
  }

  const urgencyWeight = (u: StorePullUrgency) => (u === 'urgent' ? 0 : u === 'medium' ? 1 : 2);
  const groupedOrders = Array.from(orderMap.values()).sort(
    (a, b) => urgencyWeight(a.urgencyLevel) - urgencyWeight(b.urgencyLevel)
  );

  const urgentCount = groupedOrders.filter((o) => o.urgencyLevel === 'urgent').length;
  const mediumCount = groupedOrders.filter((o) => o.urgencyLevel === 'medium').length;

  const lines: string[] = [
    `Halo Tim ${group.storeFullName} (${group.store}),`,
    '',
  ];

  if (urgentCount > 0) {
    lines.push('URGENT — Mohon dapat dikonfirmasi dan diproses segera.');
  }

  lines.push(
    `Mohon bantuan untuk disiapkan dan dimutasikan dealpos ke Warehouse untuk kebutuhan pesanan ${headerChannel.replace(/^pesanan\s+/i, '')}:`
  );
  lines.push('');

  groupedOrders.forEach((ord, idx) => {
    const seqSuffix = ord.dailySeqNo ? ` (#${ord.dailySeqNo})` : '';
    const isInstan =
      ord.serviceTier.toLowerCase() === 'instan' ||
      ord.courierGroup.toUpperCase() === 'INSTAN' ||
      /\binstan(t)?\b/i.test(ord.courierName);
    const levelSuffix =
      ord.urgencyLevel === 'urgent'
        ? isInstan
          ? ' — INSTAN (URGENT)'
          : ' — URGENT'
        : ord.urgencyLevel === 'medium'
        ? ' — SAME DAY (MEDIUM)'
        : '';

    lines.push(`${idx + 1}. No. Pesanan ${ord.orderNo}${seqSuffix}${levelSuffix}`);
    const slaFormatted = formatSlaDeadlineShort(ord.shipByDeadline);
    if (slaFormatted) {
      lines.push(`SLA : ${slaFormatted}`);
    }
    for (const item of ord.items) {
      const sizeText = formatShortSizeTag(item.size);
      lines.push(`   • ${item.namaProduk}${sizeText} — ${item.sku} × ${item.qtyNeeded}`);
    }
    if (idx < groupedOrders.length - 1) lines.push('');
  });

  const tagParts: string[] = [];
  if (urgentCount > 0) tagParts.push(`${urgentCount} Urgent`);
  if (mediumCount > 0) tagParts.push(`${mediumCount} Medium`);
  const tagSuffix = tagParts.length > 0 ? ` (${tagParts.join(' · ')})` : '';

  lines.push('');
  lines.push(`Total: ${group.totalPcs} pcs dari ${groupedOrders.length} pesanan${tagSuffix}.`);
  lines.push(
    'Mohon konfirmasinya agar dapat saya aturkan pengambilan produknya melalui gosend/grab ataupun kurir internal (OB). Terima kasih.'
  );
  return lines.join('\n');
}

export function generateAllStoresPullWording(
  groups: StorePullGroup[],
  channelLabel: string,
  nowMs: number = Date.now()
): string {
  return groups
    .map((g) => generateStorePullWording(g, channelLabel, nowMs))
    .join('\n\n━━━━━━━━━━━━━━━━━━━━\n\n');
}
