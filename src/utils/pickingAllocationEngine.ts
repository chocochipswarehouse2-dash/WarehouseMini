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

/**
 * Sort candidate physical locations strictly according to Multi-Building Strategy:
 * 1. Exclude Staging (ONLINE/OFFLINE), Anomali, Sortir unconditionally (DO NOT PICK).
 * 2. Separate Perbaikan (only surfaced as Wajib QC alternative if REPAIR step is enabled).
 * 3. Order by enabled Building Rank -> Area Priority inside building (OnProgress = P1 if enabled) -> Rack Tie-Breaker (RACK_ASC default).
 */
export function sortLocationsByChannelStrategy(
  locations: PickableLocCandidate[],
  channelId: PickingChannelId = 'online',
  config?: RackCapacityConfig
): SortedChannelLocationPool {
  const cfg = config || loadLocalRackCapacityConfig();
  const strategy = resolveChannelStrategy(channelId, cfg);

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
