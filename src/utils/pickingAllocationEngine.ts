import { getAreaFromLokasi, getPickingPriority, normalizeLokasi } from '../services/supabase';
import {
  getDefaultPickingStrategies,
  loadLocalRackCapacityConfig,
  resolveWarehouseIdForLocation,
  type PickingChannelId,
  type PickingChannelStrategy,
  type RackCapacityConfig,
} from '../services/rackCapacityService';

export interface PickableLocCandidate {
  lokasi: string;
  qty: number;
  area?: string;
  priority?: number;
  warehouseId?: string;
}

export interface SortedPickableLocation {
  lokasi: string;
  qty: number;
  area: string;
  warehouseId: string;
  effectivePriority: number;
  buildingRank: number;
}

export interface SortedChannelLocationPool {
  primaryLocs: SortedPickableLocation[];
  repairAlternatives: Array<{ lokasi: string; qty: number; warehouseId: string }>;
  storeFallbackEnabled: boolean;
  repairAlternativeEnabled: boolean;
  strategy: PickingChannelStrategy;
}

export function resolveChannelStrategy(
  channelId: PickingChannelId = 'online',
  config?: RackCapacityConfig
): PickingChannelStrategy {
  const cfg = config || loadLocalRackCapacityConfig();
  const defaults = getDefaultPickingStrategies(cfg.buildings);
  return cfg.pickingStrategies?.[channelId] || defaults[channelId] || defaults.online;
}

/**
 * Resolve picking channel from SJ / order prefix when not explicitly provided.
 */
export function inferPickingChannelFromCode(noSj?: string | null, tujuan?: string | null): PickingChannelId {
  const sj = String(noSj || '').trim().toUpperCase();
  const tj = String(tujuan || '').trim().toUpperCase();
  if (
    sj.startsWith('PJM') ||
    sj.startsWith('SPS') ||
    tj.includes('PEMINJAMAN') ||
    tj.includes('STUDIO') ||
    tj.includes('ENDORSE')
  ) {
    return 'peminjaman';
  }
  if (
    sj.startsWith('MS') ||
    sj.startsWith('AR') ||
    sj.startsWith('RTR') ||
    tj.includes('MANUAL') ||
    tj.includes('RETUR') ||
    tj.includes('ALTER')
  ) {
    return 'manual_retur';
  }
  if (
    sj.startsWith('SHP') ||
    sj.startsWith('TTK') ||
    sj.startsWith('TKT') ||
    sj.startsWith('TIK') ||
    sj.startsWith('WEB') ||
    sj.startsWith('WOO') ||
    sj.startsWith('IGL') ||
    sj.startsWith('ORD') ||
    sj.startsWith('BATCH') ||
    tj.includes('SHOPEE') ||
    tj.includes('TIKTOK') ||
    tj.includes('WEBSITE') ||
    tj.includes('WOOCOMMERCE') ||
    tj.includes('MARKETPLACE') ||
    tj.includes('ONLINE')
  ) {
    return 'online';
  }
  if (
    sj.startsWith('SJ') ||
    sj.startsWith('DST') ||
    sj.startsWith('DO-') ||
    sj.startsWith('TO.') ||
    tj.includes('STORE') ||
    tj.includes('DISTRIBUSI') ||
    tj.includes('REFILL') ||
    tj.includes('TOKO') ||
    tj.includes('OUTLET') ||
    tj.includes('BAZAAR') ||
    tj.includes('MALL')
  ) {
    return 'sj_store';
  }
  return 'online';
}

export type WarehousePickingPriorityMode = 'WH1_FIRST' | 'WH2_FIRST';

export type PrioritizedLocationTier = 'PRIMARY_ONLY' | 'PRIMARY_PLUS_FALLBACK' | 'FALLBACK_ONLY' | 'EMPTY';

export function getWarehousePriorityLabel(mode: WarehousePickingPriorityMode): string {
  return mode === 'WH1_FIRST'
    ? 'Warehouse 1 (WH 1 → WH 2)'
    : 'Warehouse 2 (WH 2 → WH 1)';
}

export function getWarehouseIdsForPriority(mode: WarehousePickingPriorityMode): {
  primaryWhId: string;
  secondaryWhId: string;
} {
  return mode === 'WH1_FIRST'
    ? { primaryWhId: 'gudang_1', secondaryWhId: 'gudang_3_wh_new' }
    : { primaryWhId: 'gudang_3_wh_new', secondaryWhId: 'gudang_1' };
}

/**
 * Override urutan gedung strategi channel sesuai pilihan eksplisit admin (WH1_FIRST / WH2_FIRST).
 * Kedua gedung WH 1 (`gudang_1`) dan WH 2 (`gudang_3_wh_new`) selalu diaktifkan agar mekanisme
 * primary + fallback tetap berjalan walaupun di pengaturan global salah satunya dinonaktifkan.
 */
export function applyWarehousePriorityToStrategy(
  strategy: PickingChannelStrategy,
  warehousePriority?: WarehousePickingPriorityMode,
  config?: RackCapacityConfig
): PickingChannelStrategy {
  if (!warehousePriority) return strategy;
  const cfg = config || loadLocalRackCapacityConfig();
  const { primaryWhId, secondaryWhId } = getWarehouseIdsForPriority(warehousePriority);

  const findOrBuildStep = (buildingId: string, fallbackLabel: string) => {
    const existing = strategy.steps.find((s) => s.type === 'BUILDING' && s.buildingId === buildingId);
    if (existing) return { ...existing, enabled: true };
    const bld = (cfg.buildings || []).find((b) => b.id === buildingId);
    return {
      id: `step_bld_${buildingId}`,
      type: 'BUILDING' as const,
      buildingId,
      label: bld?.shortName || bld?.name || fallbackLabel,
      enabled: true,
    };
  };

  const primaryStep = findOrBuildStep(
    primaryWhId,
    primaryWhId === 'gudang_1' ? 'Warehouse 1' : 'Warehouse 2'
  );
  const secondaryStep = findOrBuildStep(
    secondaryWhId,
    secondaryWhId === 'gudang_1' ? 'Warehouse 1' : 'Warehouse 2'
  );
  const restSteps = strategy.steps.filter(
    (s) => !(s.type === 'BUILDING' && (s.buildingId === primaryWhId || s.buildingId === secondaryWhId))
  );

  return {
    ...strategy,
    steps: [primaryStep, secondaryStep, ...restSteps],
  };
}

/**
 * Pilih lokasi picking berdasarkan prioritas gudang & qty kebutuhan SJ:
 * - Stok di gudang prioritas >= qtyReq -> hanya lokasi gudang prioritas (PRIMARY_ONLY)
 * - Stok di gudang prioritas ada (>0) tetapi < qtyReq -> gudang prioritas + fallback gudang kedua (PRIMARY_PLUS_FALLBACK)
 * - Stok di gudang prioritas 0 -> fallback gudang kedua (FALLBACK_ONLY)
 * - Jika masih kurang & ada gedung aktif lain (mis. Blok F pada Endorsement), gunakan sebagai tier ke-3.
 */
export function selectPrioritizedLocationsForQty<T extends { lokasi: string; qty?: number; area?: string }>(
  sortedLocs: T[],
  qtyReq: number,
  warehousePriority: WarehousePickingPriorityMode,
  config?: RackCapacityConfig
): {
  selected: T[];
  tier: PrioritizedLocationTier;
  primaryWhId: string;
  secondaryWhId: string;
  primaryTotalQty: number;
  secondaryTotalQty: number;
  usedFallback: boolean;
} {
  const cfg = config || loadLocalRackCapacityConfig();
  const { primaryWhId, secondaryWhId } = getWarehouseIdsForPriority(warehousePriority);
  const targetQty = Math.max(1, Number(qtyReq) || 1);

  const tier1: T[] = [];
  const tier2: T[] = [];
  const tier3: T[] = [];

  for (const loc of sortedLocs || []) {
    const whId = resolveWarehouseIdForLocation(loc.lokasi, cfg);
    if (whId === primaryWhId) tier1.push(loc);
    else if (whId === secondaryWhId) tier2.push(loc);
    else tier3.push(loc);
  }

  const primaryTotalQty = tier1.reduce((sum, l) => sum + Math.max(0, Number(l.qty) || 0), 0);
  const secondaryTotalQty = tier2.reduce((sum, l) => sum + Math.max(0, Number(l.qty) || 0), 0);

  if (tier1.length > 0 && primaryTotalQty >= targetQty) {
    return {
      selected: tier1,
      tier: 'PRIMARY_ONLY',
      primaryWhId,
      secondaryWhId,
      primaryTotalQty,
      secondaryTotalQty,
      usedFallback: false,
    };
  }

  if (tier1.length > 0 && primaryTotalQty < targetQty) {
    if (tier2.length > 0) {
      const selected =
        primaryTotalQty + secondaryTotalQty >= targetQty || tier3.length === 0
          ? [...tier1, ...tier2]
          : [...tier1, ...tier2, ...tier3];
      return {
        selected,
        tier: 'PRIMARY_PLUS_FALLBACK',
        primaryWhId,
        secondaryWhId,
        primaryTotalQty,
        secondaryTotalQty,
        usedFallback: true,
      };
    }
    if (tier3.length > 0) {
      return {
        selected: [...tier1, ...tier3],
        tier: 'PRIMARY_PLUS_FALLBACK',
        primaryWhId,
        secondaryWhId,
        primaryTotalQty,
        secondaryTotalQty,
        usedFallback: true,
      };
    }
    return {
      selected: tier1,
      tier: 'PRIMARY_ONLY',
      primaryWhId,
      secondaryWhId,
      primaryTotalQty,
      secondaryTotalQty,
      usedFallback: false,
    };
  }

  if (tier2.length > 0) {
    const selected = secondaryTotalQty >= targetQty || tier3.length === 0 ? tier2 : [...tier2, ...tier3];
    return {
      selected,
      tier: 'FALLBACK_ONLY',
      primaryWhId,
      secondaryWhId,
      primaryTotalQty,
      secondaryTotalQty,
      usedFallback: true,
    };
  }

  if (tier3.length > 0) {
    return {
      selected: tier3,
      tier: 'FALLBACK_ONLY',
      primaryWhId,
      secondaryWhId,
      primaryTotalQty,
      secondaryTotalQty,
      usedFallback: true,
    };
  }

  return {
    selected: [],
    tier: 'EMPTY',
    primaryWhId,
    secondaryWhId,
    primaryTotalQty: 0,
    secondaryTotalQty: 0,
    usedFallback: false,
  };
}

/**
 * Rank pengurutan daftar item di Preview, WA Grup, & Cetak A4 agar rak gudang prioritas
 * selalu muncul di urutan paling atas (mis. saat WH2_FIRST: F/G/H tampil sebelum fallback A/B/C).
 */
export function getWarehousePrioritySortRank(
  lokasi: string,
  warehousePriority?: WarehousePickingPriorityMode,
  config?: RackCapacityConfig
): number {
  const clean = String(lokasi || '').trim().toUpperCase();
  if (!clean || clean === '-' || clean === 'KOSONG' || clean === 'BELUM ADA RAK') return 99;
  if (!warehousePriority) return 0;
  const cfg = config || loadLocalRackCapacityConfig();
  const { primaryWhId, secondaryWhId } = getWarehouseIdsForPriority(warehousePriority);
  const whId = resolveWarehouseIdForLocation(clean, cfg);
  if (whId === primaryWhId) return 0;
  if (whId === secondaryWhId) return 1;
  return 2;
}

/**
 * Sort candidate physical locations strictly according to Multi-Building Strategy:
 * 1. Exclude Staging (ONLINE/OFFLINE), Anomali, Sortir unconditionally (DO NOT PICK).
 * 2. Separate Perbaikan (only surfaced as Wajib QC alternative if REPAIR step is enabled).
 * 3. Order by enabled Building Rank -> Area Priority inside building (OnProgress = P1 if enabled) -> Rack Tie-Breaker (RACK_ASC default).
 */
export function sortLocationsByChannelStrategy(
  locations: PickableLocCandidate[],
  channelId: PickingChannelId = 'online',
  config?: RackCapacityConfig,
  warehousePriority?: WarehousePickingPriorityMode
): SortedChannelLocationPool {
  const cfg = config || loadLocalRackCapacityConfig();
  const strategy = applyWarehousePriorityToStrategy(
    resolveChannelStrategy(channelId, cfg),
    warehousePriority,
    cfg
  );

  const buildingRankMap = new Map<string, number>();
  let storeFallbackEnabled = false;
  let repairAlternativeEnabled = false;

  strategy.steps.forEach((step, idx) => {
    if (step.type === 'BUILDING' && step.buildingId && step.enabled) {
      buildingRankMap.set(step.buildingId, idx);
    } else if (step.type === 'STORE' && step.enabled) {
      storeFallbackEnabled = true;
    } else if (step.type === 'REPAIR' && step.enabled) {
      repairAlternativeEnabled = true;
    }
  });

  const primaryLocs: SortedPickableLocation[] = [];
  const repairAlternatives: Array<{ lokasi: string; qty: number; warehouseId: string }> = [];

  for (const raw of locations || []) {
    const qty = Number(raw.qty) || 0;
    const rawLok = String(raw.lokasi || '').trim().toUpperCase();
    const lokasi = normalizeLokasi(rawLok) || rawLok;
    if (!lokasi || qty <= 0) continue;

    const area = getAreaFromLokasi(lokasi, raw.area);
    // Hard exclusion: NEVER allow Staging, Anomali, or Sortir into picking candidates
    if (area === 'Staging' || area === 'Anomali' || area === 'Sortir') continue;

    const warehouseId = raw.warehouseId || resolveWarehouseIdForLocation(lokasi, cfg);

    if (area === 'Perbaikan') {
      if (repairAlternativeEnabled) {
        repairAlternatives.push({ lokasi, qty, warehouseId });
      }
      continue;
    }

    const buildingRank = buildingRankMap.get(warehouseId);
    if (buildingRank === undefined) {
      // Building is disabled in this channel's strategy (e.g. Head Office disabled for SJ Store)
      continue;
    }

    const basePriority = typeof raw.priority === 'number' ? raw.priority : getPickingPriority(lokasi, area);
    if (basePriority > 4) continue;

    const effectivePriority =
      area === 'OnProgress' && strategy.includeOnProgressAsP1 ? 1 : basePriority;

    primaryLocs.push({
      lokasi,
      qty,
      area,
      warehouseId,
      effectivePriority,
      buildingRank,
    });
  }

  primaryLocs.sort((a, b) => {
    if (a.buildingRank !== b.buildingRank) return a.buildingRank - b.buildingRank;
    if (a.effectivePriority !== b.effectivePriority) return a.effectivePriority - b.effectivePriority;
    if (strategy.rackSortOrder === 'QTY_DESC' && b.qty !== a.qty) return b.qty - a.qty;
    if (strategy.rackSortOrder === 'QTY_ASC' && a.qty !== b.qty) return a.qty - b.qty;
    return a.lokasi.localeCompare(b.lokasi, 'id', { numeric: true });
  });

  repairAlternatives.sort((a, b) => a.lokasi.localeCompare(b.lokasi, 'id', { numeric: true }));

  return {
    primaryLocs,
    repairAlternatives,
    storeFallbackEnabled,
    repairAlternativeEnabled,
    strategy,
  };
}

/**
 * Sort locations using Multi-Building Strategy primary order first, then append any remaining
 * valid non-primary items (e.g. from disabled buildings) sorted by Area Priority -> qty desc -> lokasi asc.
 * Designed for global catalog caches (`localDb.ts`, `supabase.ts`) that MUST NOT drop stock from any building.
 */
export function sortLocationsWithChannelPrimaryFirst<T extends PickableLocCandidate>(
  locations: T[],
  channelId: PickingChannelId = 'online',
  config?: RackCapacityConfig
): T[] {
  if (!Array.isArray(locations) || locations.length <= 1) {
    return Array.isArray(locations) ? [...locations] : [];
  }
  const byNormLok = new Map<string, T[]>();
  for (const item of locations) {
    const rawLok = String(item?.lokasi || '').trim().toUpperCase();
    const normLok = normalizeLokasi(rawLok) || rawLok;
    if (!normLok) continue;
    const list = byNormLok.get(normLok);
    if (list) list.push(item);
    else byNormLok.set(normLok, [item]);
  }

  const sortedPool = sortLocationsByChannelStrategy(locations, channelId, config);
  const result: T[] = [];
  const used = new Set<T>();

  for (const primary of sortedPool.primaryLocs) {
    const matched = byNormLok.get(primary.lokasi) || [];
    for (const orig of matched) {
      if (!used.has(orig)) {
        used.add(orig);
        result.push(orig);
      }
    }
  }

  const remaining = locations.filter((item) => !used.has(item));
  remaining.sort((a, b) => {
    const rawA = String(a?.lokasi || '').trim().toUpperCase();
    const rawB = String(b?.lokasi || '').trim().toUpperCase();
    const normA = normalizeLokasi(rawA) || rawA;
    const normB = normalizeLokasi(rawB) || rawB;
    const pA = typeof a.priority === 'number' ? a.priority : getPickingPriority(normA, a.area);
    const pB = typeof b.priority === 'number' ? b.priority : getPickingPriority(normB, b.area);
    if (pA !== pB) return pA - pB;
    const qtyDiff = (Number(b.qty) || 0) - (Number(a.qty) || 0);
    if (qtyDiff !== 0) return qtyDiff;
    return normA.localeCompare(normB, undefined, { numeric: true, sensitivity: 'base' });
  });

  return [...result, ...remaining];
}

export type ZeroStockState =
  | 'ALLOCATED'
  | 'TERKUNCI_PESANAN_LAIN'
  | 'TARIK_STORE'
  | 'ALTERNATIF_PERBAIKAN_QC'
  | 'STOK_KOSONG';

export interface MultiBuildingOrderRequest {
  orderId: string;
  channelId: PickingChannelId;
  sku: string;
  qtyReq: number;
  createdAtMs?: number;
}

export interface MultiBuildingOrderResult {
  orderId: string;
  channelId: PickingChannelId;
  sku: string;
  qtyReq: number;
  allocated: Array<{ lokasi: string; qty: number; warehouseId: string; area: string }>;
  shortQty: number;
  state: ZeroStockState;
  repairHints: Array<{ lokasi: string; qty: number; warehouseId: string }>;
  recommendedStores: Array<{ store: string; qty: number }>;
}

/**
 * Pure multi-building running-balance allocator across concurrent requests.
 * Respects channel priority tie-breaker, First-Allocated ordering (FIFO), and 3 Stok=0 states.
 */
export function allocateOrdersMultiBuilding(
  requests: MultiBuildingOrderRequest[],
  stockBySku: Map<
    string,
    {
      locations: PickableLocCandidate[];
      reservedTotal?: number;
      reservedByLoc?: Map<string, number>;
      storeStocks?: Array<{ store: string; qty: number }>;
    }
  >,
  config?: RackCapacityConfig
): MultiBuildingOrderResult[] {
  const cfg = config || loadLocalRackCapacityConfig();
  const channelOrder = cfg.pickingChannelPriorityOrder || ['online', 'manual_retur', 'peminjaman', 'sj_store'];
  const channelRank = new Map<PickingChannelId, number>(channelOrder.map((c, idx) => [c, idx]));

  // Sort requests by Channel Priority -> FIFO timestamp -> orderId
  const indexed = requests.map((req, idx) => ({ req, idx }));
  indexed.sort((a, b) => {
    const cA = channelRank.get(a.req.channelId) ?? 99;
    const cB = channelRank.get(b.req.channelId) ?? 99;
    if (cA !== cB) return cA - cB;
    const tA = a.req.createdAtMs ?? 0;
    const tB = b.req.createdAtMs ?? 0;
    if (tA !== tB) return tA - tB;
    return a.req.orderId.localeCompare(b.req.orderId);
  });

  // Mutable running balance per SKU+Lokasi
  const poolBalanceBySku = new Map<string, Map<string, number>>();
  const ensureBalanceMap = (sku: string): Map<string, number> => {
    const existing = poolBalanceBySku.get(sku);
    if (existing) return existing;
    const m = new Map<string, number>();
    const info = stockBySku.get(sku);
    for (const loc of info?.locations || []) {
      const rawK = String(loc.lokasi || '').trim().toUpperCase();
      const k = normalizeLokasi(rawK) || rawK;
      if (!k) continue;
      const phys = Math.max(0, Number(loc.qty) || 0);
      const resLoc = info?.reservedByLoc?.get(k) || info?.reservedByLoc?.get(rawK) || 0;
      m.set(k, (m.get(k) || 0) + Math.max(0, phys - resLoc));
    }
    poolBalanceBySku.set(sku, m);
    return m;
  };

  const resultsByOriginalIdx: MultiBuildingOrderResult[] = new Array(requests.length);

  for (const { req, idx } of indexed) {
    const sku = String(req.sku || '').trim().toUpperCase();
    const qtyReq = Math.max(1, Number(req.qtyReq) || 1);
    const info = stockBySku.get(sku);
    const balMap = ensureBalanceMap(sku);

    const liveCandidates: PickableLocCandidate[] = (info?.locations || []).map((l) => {
      const rawK = String(l.lokasi || '').trim().toUpperCase();
      const normK = normalizeLokasi(rawK) || rawK;
      return {
        ...l,
        lokasi: normK,
        qty: balMap.get(normK) ?? 0,
      };
    });

    const sortedPool = sortLocationsByChannelStrategy(liveCandidates, req.channelId, cfg);
    let remaining = qtyReq;
    const allocated: Array<{ lokasi: string; qty: number; warehouseId: string; area: string }> = [];

    for (const cand of sortedPool.primaryLocs) {
      if (remaining <= 0) break;
      const avail = balMap.get(cand.lokasi) || 0;
      if (avail <= 0) continue;
      const take = Math.min(avail, remaining);
      balMap.set(cand.lokasi, avail - take);
      remaining -= take;
      allocated.push({
        lokasi: cand.lokasi,
        qty: take,
        warehouseId: cand.warehouseId,
        area: cand.area,
      });
    }

    const totalPhys = (info?.locations || []).reduce((s, l) => s + Math.max(0, Number(l.qty) || 0), 0);
    const storeStocks = (info?.storeStocks || []).filter((s) => s.qty > 0);
    const repairHints = remaining > 0 && sortedPool.repairAlternativeEnabled ? sortedPool.repairAlternatives : [];

    let state: ZeroStockState = 'ALLOCATED';
    if (remaining > 0) {
      if ((info?.reservedTotal || 0) > 0 && totalPhys > 0 && allocated.length === 0) {
        state = 'TERKUNCI_PESANAN_LAIN';
      } else if (sortedPool.storeFallbackEnabled && storeStocks.length > 0) {
        state = 'TARIK_STORE';
      } else if (repairHints.length > 0) {
        state = 'ALTERNATIF_PERBAIKAN_QC';
      } else {
        state = 'STOK_KOSONG';
      }
    }

    resultsByOriginalIdx[idx] = {
      orderId: req.orderId,
      channelId: req.channelId,
      sku,
      qtyReq,
      allocated,
      shortQty: remaining,
      state,
      repairHints,
      recommendedStores: sortedPool.storeFallbackEnabled ? storeStocks : [],
    };
  }

  return resultsByOriginalIdx;
}
