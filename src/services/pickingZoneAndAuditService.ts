import { PickingListItem, ProductItem } from '../types';
import {
  supabaseFetch,
  getAreaFromLokasi,
  getPickingPriority,
  fetchStockForSkus,
  createPickingSuratJalanSupabase,
  reopenRemainingPickingSJSupabase,
  isNoRackLocationToken,
  normalizeLokasi,
  getSystemDocs,
  saveSystemDoc,
} from './supabase';
import { lookupProductBySku, buildProductLookupMap } from '../utils/productLookup';
import { normalizeStoreChannelCode } from '../utils/storePullRequestUtils';
import { formatWaPickingBatchMessage } from '../utils/waPickingFormatter';
import { sendFonnteMessage, DEFAULT_BLOK_F_PICKING_WA_GROUP } from './whatsapp';
import { loadLocalRackCapacityConfig, type PickingChannelId } from './rackCapacityService';
import { inferPickingChannelFromCode, sortLocationsByChannelStrategy } from '../utils/pickingAllocationEngine';

export const BLOK_F_SJ_SUFFIX = '-BF';

export type PickingZoneType = 'WAREHOUSE' | 'BLOK_F';

export function isBlokFPickingLocation(lokasi?: string | null, rawArea?: string | null): boolean {
  const cleanLok = String(lokasi || '').trim().toUpperCase();
  const cleanArea = String(rawArea || '').trim();
  if (!cleanLok && !cleanArea) return false;
  return getAreaFromLokasi(cleanLok, cleanArea) === 'Blok F';
}

export function isBlokFSjCode(noSj?: string | null): boolean {
  return /\-BF$/i.test(String(noSj || '').trim());
}

export function getParentBatchSjCode(noSj?: string | null): string {
  return String(noSj || '').trim().toUpperCase().replace(/\-BF$/i, '');
}

export function getBlokFSjCode(batchNoSj?: string | null): string {
  const parent = getParentBatchSjCode(batchNoSj);
  return parent ? `${parent}${BLOK_F_SJ_SUFFIX}` : '';
}

export function expandBatchIdsWithBlokF(batchIds: string[]): string[] {
  const out = new Set<string>();
  for (const raw of batchIds) {
    const clean = String(raw || '').trim().toUpperCase();
    if (!clean) continue;
    const parent = getParentBatchSjCode(clean);
    if (parent) {
      out.add(parent);
      out.add(getBlokFSjCode(parent));
    }
  }
  return Array.from(out);
}

export function isKosongOrEmptyLocation(lokasi?: string | null): boolean {
  const clean = String(lokasi || '').trim().toUpperCase();
  if (!clean) return true;
  if (isNoRackLocationToken(clean)) return true;
  if (clean.includes('KOSONG') || clean.includes('TERPAKAI BATCH')) return true;
  return false;
}

export interface ActiveBatchHoldInfo {
  no_sj: string;
  qty: number;
  lokasi: string;
  status: string;
  created_at?: string;
}

export interface ActiveSkuReservation {
  sku: string;
  totalReserved: number;
  reservedByLoc: Map<string, number>;
  unscopedReserved: number;
  holdingBatches: ActiveBatchHoldInfo[];
}

export interface ZoneAllocatedPickingItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty_req: number;
  orderSeqNos: number[];
  orderNos: string[];
  zone: PickingZoneType;
  /** Lokasi utama untuk baris picking_list (atau '-' jika kosong) */
  lokasi: string;
  /** Ringkasan detail alokasi rak bebas (mis. "A001 (1), E053 (1)") */
  locationDetail: string;
  isKosong: boolean;
  kosongReason?: 'TERPAKAI_BATCH_LAIN' | 'STOK_KOSONG';
  physicalTotalQty: number;
  reservedOtherQty: number;
  freeBeforeQty: number;
  holdingBatches: ActiveBatchHoldInfo[];
  storeStocks: Array<{ store: string; qty: number }>;
}

export interface BuildingZoneBucket {
  buildingId: string;
  buildingName: string;
  suffix: string;
  sjCode: string;
  items: ZoneAllocatedPickingItem[];
  totalQty: number;
}

export interface BlockZoneAllocation {
  parentBatchNoSj: string;
  blokFBatchNoSj: string;
  warehouseItems: ZoneAllocatedPickingItem[];
  blokFItems: ZoneAllocatedPickingItem[];
  hasBlokF: boolean;
  hasKosong: boolean;
  hasReservationConflict: boolean;
  totalWarehouseQty: number;
  totalBlokFQty: number;
  totalKosongQty: number;
  buildingBuckets?: BuildingZoneBucket[];
}

export interface PickableAvailabilityLike {
  sku: string;
  warehouseTotalQty: number;
  primaryLokasi: string;
  locations: Array<{ lokasi: string; qty: number; area: string; priority: number }>;
  storeStocks: Array<{ store: string; qty: number }>;
}

export interface OverPickAlertEntry {
  batchNoSj: string;
  parentBatchId: string;
  zone: PickingZoneType;
  invoicePicking: string;
  sku: string;
  nama_produk: string;
  reqQty: number;
  actualOutQty: number;
  overQty: number;
  lokasiPicked: string;
  pickerName: string;
}

export interface WrongSkuAlertEntry {
  batchNoSj: string;
  parentBatchId: string;
  zone: PickingZoneType;
  invoicePicking: string;
  sku: string;
  qty: number;
  lokasi: string;
  pickerName: string;
}

export interface PickingLogAuditResult {
  overPickAlerts: OverPickAlertEntry[];
  wrongSkuAlerts: WrongSkuAlertEntry[];
  unreconciledInvoices: string[];
  actualOutByInvoiceSku: Map<string, number>;
}

export type ObstacleRootCause =
  | 'TERSEDIA_DI_LOKASI_LAIN'
  | 'SELISIH_PESANAN'
  | 'SELISIH_STOK'
  | 'STOK_DI_BLOK_F'
  | 'HANYA_DI_STORE'
  | 'STOK_HABIS_TOTAL';

export interface SkuObstacleDiagnosis {
  sku: string;
  shortQty: number;
  warehouseLocs: Array<{ lokasi: string; qty: number }>;
  kolianLocs: Array<{ lokasi: string; qty: number }>;
  blokFLocs: Array<{ lokasi: string; qty: number }>;
  onProgressLocs?: Array<{ lokasi: string; qty: number }>;
  perbaikanLocs: Array<{ lokasi: string; qty: number }>;
  storeStocks: Array<{ store: string; qty: number }>;
  /** Lokasi awal tugas picking yang gagal ditemukan picker beserta stok live saat ini */
  failedOriginalLocs: Array<{ lokasi: string; liveQty: number }>;
  /** Lokasi alternatif (Lokasi 2, 3, dst.) di Warehouse/Kolian yang berbeda dari lokasi gagal pertama */
  alternateWarehouseLocs: Array<{ lokasi: string; qty: number; area: 'Warehouse' | 'Kolian' }>;
  /** Lokasi terbaik yang disarankan untuk picking susulan (prioritas Lokasi 2 bila tersedia) */
  suggestedNextLokasi?: string;
  warehouseQty: number;
  kolianQty: number;
  blokFQty: number;
  onProgressQty?: number;
  physicalPickableQty: number;
  activeReservedQty: number;
  freeWarehouseAndKolianQty: number;
  freeBlokFQty: number;
  holdingBatches: ActiveBatchHoldInfo[];
  recentOutToday: Array<{ invoice: string; qty: number; lokasi: string; operator: string; timestamp?: string }>;
  recentInToday: Array<{ invoice: string; qty: number; lokasi: string; operator: string; timestamp?: string }>;
  syncedAtIso: string;
  rootCause: ObstacleRootCause;
  rootCauseLabel: string;
  rootCauseHint: string;
}

function cleanOperatorNameSimple(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return 'Picker';
  if (s.includes('|')) {
    const left = s.split('|')[0].trim();
    if (left) return left;
  }
  return s;
}

const ACTIVE_RESERVATIONS_CACHE_TTL_MS = 15 * 1000;
const activeReservationsCache = new Map<
  string,
  { fetchedAt: number; data: Map<string, ActiveSkuReservation> }
>();
const inflightActiveReservationsMap = new Map<string, Promise<Map<string, ActiveSkuReservation>>>();

export function invalidateActivePickingReservationsCache(): void {
  activeReservationsCache.clear();
}

if (typeof window !== 'undefined') {
  window.addEventListener('wms_picking_list_updated', () => {
    activeReservationsCache.clear();
  });
}

/**
 * Menarik antrean picking_list aktif (non-SELESAI) mengikuti `rackConfig.reservationTtlHours`
 * (default 24 jam, sinkron 100% dengan Dipesan/Tersedia di Inventory & stockReservationService.ts)
 * lintas SEMUA channel (Shopee, TikTok, Website, WooCommerce, Manual Shipment, IG Live, Retur, Distribusi)
 * khusus untuk daftar SKU target (on-demand, hemat egress + in-flight dedup + 15s cache).
 */
export async function fetchActivePickingReservationsForSkus(
  skus: string[],
  excludeNoSjs: string[] = [],
  options?: { forceRefresh?: boolean; ttlHoursOverride?: number }
): Promise<Map<string, ActiveSkuReservation>> {
  const cleanSkus = Array.from(
    new Set(skus.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))
  ).sort();
  if (cleanSkus.length === 0) return new Map<string, ActiveSkuReservation>();

  const cleanExcludes = Array.from(
    new Set(excludeNoSjs.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))
  ).sort();
  const cfg = loadLocalRackCapacityConfig();
  const ttlHours = Math.max(
    1,
    Math.min(168, Number(options?.ttlHoursOverride ?? cfg.reservationTtlHours) || 24)
  );
  const cacheKey = `${cleanSkus.join(',')}||${cleanExcludes.join(',')}||ttl=${ttlHours}`;
  const forceRefresh = Boolean(options?.forceRefresh);
  const now = Date.now();

  if (!forceRefresh) {
    const cached = activeReservationsCache.get(cacheKey);
    if (cached && now - cached.fetchedAt < ACTIVE_RESERVATIONS_CACHE_TTL_MS) {
      return cached.data;
    }
    const inflight = inflightActiveReservationsMap.get(cacheKey);
    if (inflight) {
      return inflight;
    }
  }

  const run = (async (): Promise<Map<string, ActiveSkuReservation>> => {
    const result = new Map<string, ActiveSkuReservation>();
    const excludeSet = new Set(cleanExcludes);
    const cutoffMs = Date.now() - ttlHours * 60 * 60 * 1000;
    const cutoffIso = new Date(cutoffMs).toISOString();

    const CHUNK_SIZE = 50;
    const chunks: string[][] = [];
    for (let i = 0; i < cleanSkus.length; i += CHUNK_SIZE) {
      chunks.push(cleanSkus.slice(i, i + CHUNK_SIZE));
    }

    const chunkResults = await Promise.all(
      chunks.map(async (chunk) => {
        const inClause = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
        try {
          const rows = await supabaseFetch<
            Array<{
              no_sj?: string;
              sku?: string;
              qty_req?: number;
              qty_picked?: number;
              lokasi?: string;
              status?: string;
              created_at?: string;
            }>
          >(
            'picking_list',
            'GET',
            null,
            `select=no_sj,sku,qty_req,qty_picked,lokasi,status,created_at&status=neq.SELESAI&created_at=gte.${encodeURIComponent(cutoffIso)}&sku=in.(${encodeURIComponent(inClause)})&limit=1000`
          );
          return Array.isArray(rows) ? rows : [];
        } catch (err) {
          console.warn('[PickingReservation] Gagal membaca antrean picking aktif (fail-safe):', err);
          return [];
        }
      })
    );

    for (const rows of chunkResults) {
      for (const r of rows) {
        const sku = String(r.sku || '').trim().toUpperCase();
        const noSj = String(r.no_sj || '').trim().toUpperCase();
        if (!sku || !noSj) continue;
        if (excludeSet.has(noSj) || excludeSet.has(getParentBatchSjCode(noSj))) continue;
        const st = String(r.status || 'PENDING').trim().toUpperCase();
        if (st === 'SELESAI' || st === 'KOSONG' || st === 'BATAL') continue;

        if (r.created_at) {
          const ts = new Date(r.created_at).getTime();
          if (Number.isFinite(ts) && ts < cutoffMs) continue;
        }

        const remaining = Math.max(0, (Number(r.qty_req) || 0) - (Number(r.qty_picked) || 0));
        if (remaining <= 0) continue;

        let entry = result.get(sku);
        if (!entry) {
          entry = {
            sku,
            totalReserved: 0,
            reservedByLoc: new Map<string, number>(),
            unscopedReserved: 0,
            holdingBatches: [],
          };
          result.set(sku, entry);
        }

        entry.totalReserved += remaining;
        const rawLok = String(r.lokasi || '').trim().toUpperCase();
        const normLok = rawLok && !rawLok.includes(',') ? normalizeLokasi(rawLok) || rawLok : rawLok;
        const lokArea = normLok ? getAreaFromLokasi(normLok) : 'Anomali';
        // Jika lokasi berupa 1 token rak valid (bukan koma/kosong/staging), reservasi langsung ke rak itu
        if (normLok && !normLok.includes(',') && !isKosongOrEmptyLocation(normLok) && lokArea !== 'Staging') {
          entry.reservedByLoc.set(normLok, (entry.reservedByLoc.get(normLok) || 0) + remaining);
        } else {
          entry.unscopedReserved += remaining;
        }

        const existingHold = entry.holdingBatches.find((b) => b.no_sj === noSj);
        if (existingHold) {
          existingHold.qty += remaining;
        } else {
          entry.holdingBatches.push({
            no_sj: noSj,
            qty: remaining,
            lokasi: normLok || rawLok || '-',
            status: st,
            created_at: r.created_at,
          });
        }
      }
    }

    // Batasi ukuran cache agar RAM selalu ringan
    if (activeReservationsCache.size > 20) {
      activeReservationsCache.clear();
    }
    activeReservationsCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
    return result;
  })();

  inflightActiveReservationsMap.set(cacheKey, run);
  try {
    return await run;
  } finally {
    if (inflightActiveReservationsMap.get(cacheKey) === run) {
      inflightActiveReservationsMap.delete(cacheKey);
    }
  }
}

/**
 * Mengalokasikan item batch ke 2 zona (Zona Warehouse: A-E/Aksesoris/X/R/V/Z vs Zona Blok F: SHOPEE/TIKTOK/IGLIVE/STUDIO)
 * dengan memperhitungkan Stok Bebas = Stok Fisik Rak - Antrean Picking Aktif lintas channel.
 *
 * Aturan baku:
 * - Item yang memiliki stok bebas di Warehouse/Kolian masuk Zona Warehouse.
 * - Item yang stok bebasnya hanya tersisa di Blok F (atau split qty sebagian di Blok F) otomatis dipisah ke Zona Blok F (-BF).
 * - Item yang stok bebasnya 0 (baik kosong total maupun terpakai batch lain, termasuk yang hanya ada di Store)
 *   TETAP masuk lembar Zona Warehouse dengan tanda isKosong = true agar terpantau picker & admin.
 */
export function allocateBlocksByZoneWithReservations<
  TBlock extends {
    batchNoSj: string;
    pickingItems: Array<{
      sku: string;
      nama_produk: string;
      size: string;
      qty_req: number;
      orderSeqNos: number[];
      orderNos?: string[];
    }>;
  }
>(
  blocks: TBlock[],
  stockMap: Map<string, PickableAvailabilityLike>,
  reservationMap: Map<string, ActiveSkuReservation>,
  options?: { channelId?: PickingChannelId; splitByBuilding?: boolean }
): Map<string, BlockZoneAllocation> {
  const result = new Map<string, BlockZoneAllocation>();
  const rackConfig = loadLocalRackCapacityConfig();

  // Bangun mutable pool Stok Bebas per SKU per Lokasi (berlaku berurutan lintas blok dalam 1 commit)
  const freePoolBySku = new Map<
    string,
    {
      physicalTotal: number;
      reservedOther: number;
      holdingBatches: ActiveBatchHoldInfo[];
      storeStocks: Array<{ store: string; qty: number }>;
      locs: Array<{
        lokasi: string;
        freeQty: number;
        zone: PickingZoneType;
        priority: number;
        warehouseId: string;
      }>;
    }
  >();

  const ensurePool = (sku: string, channelId: PickingChannelId) => {
    const cleanSku = String(sku || '').trim().toUpperCase();
    const poolKey = `${cleanSku}__${channelId}`;
    let pool = freePoolBySku.get(poolKey);
    if (pool) return pool;

    const avail = stockMap.get(cleanSku);
    const res = reservationMap.get(cleanSku);
    const sorted = sortLocationsByChannelStrategy(avail?.locations || [], channelId, rackConfig);

    const locs = sorted.primaryLocs.map((l) => ({
      lokasi: l.lokasi,
      freeQty: Math.max(0, Number(l.qty) || 0),
      zone: (isBlokFPickingLocation(l.lokasi, l.area) ? 'BLOK_F' : 'WAREHOUSE') as PickingZoneType,
      priority: l.effectivePriority,
      warehouseId: l.warehouseId,
    }));

    const physicalTotal = locs.reduce((s, l) => s + l.freeQty, 0);
    const reservedOther = res?.totalReserved || 0;

    // 1. Potong reservasi yang spesifik ke lokasi tertentu dulu
    let leftoverReserved = res?.unscopedReserved || 0;
    if (res && res.reservedByLoc.size > 0) {
      for (const [resLok, resQty] of res.reservedByLoc.entries()) {
        let rem = resQty;
        const target = locs.find((l) => l.lokasi === resLok);
        if (target && target.freeQty > 0) {
          const take = Math.min(target.freeQty, rem);
          target.freeQty -= take;
          rem -= take;
        }
        if (rem > 0) leftoverReserved += rem;
      }
    }

    // 2. Potong sisa reservasi mengikuti urutan prioritas rak
    if (leftoverReserved > 0) {
      for (const loc of locs) {
        if (leftoverReserved <= 0) break;
        if (loc.freeQty <= 0) continue;
        const take = Math.min(loc.freeQty, leftoverReserved);
        loc.freeQty -= take;
        leftoverReserved -= take;
      }
    }

    pool = {
      physicalTotal,
      reservedOther,
      holdingBatches: res?.holdingBatches || [],
      storeStocks: avail?.storeStocks || [],
      locs,
    };
    freePoolBySku.set(poolKey, pool);
    return pool;
  };

  for (const block of blocks) {
    const parentBatchNoSj = getParentBatchSjCode(block.batchNoSj);
    const blokFBatchNoSj = getBlokFSjCode(parentBatchNoSj);
    const blockChannelId = options?.channelId || inferPickingChannelFromCode(parentBatchNoSj);
    const strategy = rackConfig.pickingStrategies?.[blockChannelId];
    const shouldSplitByBuilding = Boolean(options?.splitByBuilding ?? strategy?.splitPickingByBuilding);

    const warehouseItems: ZoneAllocatedPickingItem[] = [];
    const blokFItems: ZoneAllocatedPickingItem[] = [];
    const itemsByBuildingMap = new Map<string, ZoneAllocatedPickingItem[]>();
    let hasKosong = false;
    let hasReservationConflict = false;

    for (const item of block.pickingItems) {
      const cleanSku = String(item.sku || '').trim().toUpperCase();
      const qtyReq = Math.max(1, Number(item.qty_req) || 1);
      const pool = ensurePool(cleanSku, blockChannelId);
      const freeBeforeQty = pool.locs.reduce((s, l) => s + l.freeQty, 0);

      let remaining = qtyReq;
      const whTaken: Array<{ lokasi: string; qty: number; warehouseId: string }> = [];
      const bfTaken: Array<{ lokasi: string; qty: number; warehouseId: string }> = [];

      // Alokasi greedy mengikuti urutan strategi Multi-Gedung + Area + Urutan Rak
      for (const loc of pool.locs) {
        if (remaining <= 0) break;
        if (loc.freeQty <= 0) continue;
        const take = Math.min(loc.freeQty, remaining);
        loc.freeQty -= take;
        remaining -= take;
        if (loc.zone === 'BLOK_F') {
          bfTaken.push({ lokasi: loc.lokasi, qty: take, warehouseId: loc.warehouseId });
        } else {
          whTaken.push({ lokasi: loc.lokasi, qty: take, warehouseId: loc.warehouseId });
        }
      }

      const whQty = whTaken.reduce((s, x) => s + x.qty, 0);
      const bfQty = bfTaken.reduce((s, x) => s + x.qty, 0);
      const kosongQty = remaining; // sisa yang tidak kebagian stok bebas

      if (bfQty > 0) {
        const bfDetail = bfTaken.map((x) => (bfTaken.length > 1 ? `${x.lokasi} (${x.qty})` : x.lokasi)).join(', ');
        const bfItem: ZoneAllocatedPickingItem = {
          sku: cleanSku,
          nama_produk: item.nama_produk,
          size: item.size || '-',
          qty_req: bfQty,
          orderSeqNos: [...item.orderSeqNos],
          orderNos: [...(item.orderNos || [])],
          zone: 'BLOK_F',
          lokasi: bfTaken[0].lokasi,
          locationDetail: bfDetail,
          isKosong: false,
          physicalTotalQty: pool.physicalTotal,
          reservedOtherQty: pool.reservedOther,
          freeBeforeQty,
          holdingBatches: pool.holdingBatches,
          storeStocks: pool.storeStocks,
        };
        blokFItems.push(bfItem);
        if (shouldSplitByBuilding) {
          const bId = bfTaken[0].warehouseId || 'gudang_2_blok_f';
          if (!itemsByBuildingMap.has(bId)) itemsByBuildingMap.set(bId, []);
          itemsByBuildingMap.get(bId)!.push(bfItem);
        }
      }

      // Warehouse items: gabungan stok Warehouse/Kolian + sisa kosong (agar tetap masuk lembar Warehouse bertanda kosong)
      if (whQty > 0 || kosongQty > 0) {
        const totalWhAndKosong = whQty + kosongQty;
        const isFullyKosong = whQty === 0 && kosongQty > 0;
        const isPartialKosong = whQty > 0 && kosongQty > 0;
        if (kosongQty > 0) {
          hasKosong = true;
          if (pool.physicalTotal > 0 && pool.reservedOther > 0) {
            hasReservationConflict = true;
          }
        }
        const kosongReason: 'TERPAKAI_BATCH_LAIN' | 'STOK_KOSONG' | undefined =
          kosongQty > 0
            ? pool.physicalTotal > 0 && pool.reservedOther > 0
              ? 'TERPAKAI_BATCH_LAIN'
              : 'STOK_KOSONG'
            : undefined;

        const whDetail = whTaken
          .map((x) => (whTaken.length > 1 ? `${x.lokasi} (${x.qty})` : x.lokasi))
          .join(', ');
        const locationDetail = isFullyKosong
          ? kosongReason === 'TERPAKAI_BATCH_LAIN'
            ? 'KOSONG (TERPAKAI BATCH LAIN)'
            : 'STOK KOSONG'
          : isPartialKosong
            ? `${whDetail} · Kurang ${kosongQty} (${kosongReason === 'TERPAKAI_BATCH_LAIN' ? 'Terpakai Batch Lain' : 'Kosong'})`
            : whDetail;

        const whItem: ZoneAllocatedPickingItem = {
          sku: cleanSku,
          nama_produk: item.nama_produk,
          size: item.size || '-',
          qty_req: totalWhAndKosong,
          orderSeqNos: [...item.orderSeqNos],
          orderNos: [...(item.orderNos || [])],
          zone: 'WAREHOUSE',
          lokasi: whTaken[0]?.lokasi || '-',
          locationDetail,
          isKosong: kosongQty > 0,
          kosongReason,
          physicalTotalQty: pool.physicalTotal,
          reservedOtherQty: pool.reservedOther,
          freeBeforeQty,
          holdingBatches: pool.holdingBatches,
          storeStocks: pool.storeStocks,
        };
        warehouseItems.push(whItem);

        if (shouldSplitByBuilding) {
          const bId = whTaken[0]?.warehouseId || 'gudang_1';
          if (!itemsByBuildingMap.has(bId)) itemsByBuildingMap.set(bId, []);
          itemsByBuildingMap.get(bId)!.push(whItem);
        }
      }
    }

    const buildingBuckets: BuildingZoneBucket[] | undefined = shouldSplitByBuilding
      ? Array.from(itemsByBuildingMap.entries()).map(([buildingId, bItems]) => {
          const bMeta = (rackConfig.buildings || []).find((b) => b.id === buildingId);
          const suffix =
            buildingId === 'gudang_2_blok_f'
              ? '-BF'
              : buildingId === 'gudang_3_wh_new'
                ? '-WH2'
                : buildingId === 'gudang_1'
                  ? ''
                  : `-${buildingId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}`;
          return {
            buildingId,
            buildingName: bMeta?.shortName || bMeta?.name || buildingId,
            suffix,
            sjCode: `${parentBatchNoSj}${suffix}`,
            items: bItems,
            totalQty: bItems.reduce((s, it) => s + it.qty_req, 0),
          };
        })
      : undefined;

    const totalWarehouseQty = warehouseItems.reduce((s, it) => s + it.qty_req, 0);
    const totalBlokFQty = blokFItems.reduce((s, it) => s + it.qty_req, 0);
    const totalKosongQty = warehouseItems.reduce(
      (s, it) => s + (it.isKosong ? Math.max(1, it.qty_req - Math.max(0, it.freeBeforeQty)) : 0),
      0
    );

    result.set(block.batchNoSj, {
      parentBatchNoSj,
      blokFBatchNoSj,
      warehouseItems,
      blokFItems,
      hasBlokF: blokFItems.length > 0,
      hasKosong,
      hasReservationConflict,
      totalWarehouseQty,
      totalBlokFQty,
      totalKosongQty,
      buildingBuckets,
    });
  }

  return result;
}

/**
 * Mengaudit hasil aktual scan `#OUT [invoice_picking]` pada `log_produk`
 * dibandingkan target `picking_list` (untuk seluruh batch aktif — Warehouse maupun Blok F `-BF`).
 * Mendeteksi:
 * 1. Over-pick (Lebih Ambil: actualOut > qty_req)
 * 2. Wrong SKU (Salah Ambil: ada di log_produk OUT invoice tsb, tapi TIDAK ADA di picking_list!)
 * 3. Unreconciled WA Invoices (ada log OUT di log_produk tapi picking_list masih belum SELESAI)
 */
export async function fetchPickingLogAuditForPickingRows(
  pickingRows: PickingListItem[]
): Promise<PickingLogAuditResult> {
  const overPickAlerts: OverPickAlertEntry[] = [];
  const wrongSkuAlerts: WrongSkuAlertEntry[] = [];
  const unreconciledInvoices: string[] = [];
  const actualOutByInvoiceSku = new Map<string, number>();

  if (!Array.isArray(pickingRows) || pickingRows.length === 0) {
    return { overPickAlerts, wrongSkuAlerts, unreconciledInvoices, actualOutByInvoiceSku };
  }

  // Petakan picking_list per invoice_picking
  const rowsByInvoice = new Map<string, PickingListItem[]>();
  for (const row of pickingRows) {
    const inv = String(row.invoice_picking || '').trim().toUpperCase();
    if (!inv) continue;
    if (!rowsByInvoice.has(inv)) rowsByInvoice.set(inv, []);
    rowsByInvoice.get(inv)!.push(row);
  }

  const uniqueInvoices = Array.from(rowsByInvoice.keys());
  if (uniqueInvoices.length === 0) {
    return { overPickAlerts, wrongSkuAlerts, unreconciledInvoices, actualOutByInvoiceSku };
  }

  // 1 query chunked ringan ke log_produk khusus invoice batch aktif
  const logsByInvoice = new Map<
    string,
    Array<{ invoice?: string; type?: string; sku?: string; qty?: number; lokasi?: string; operator?: string }>
  >();

  const CHUNK_SIZE = 40;
  for (let i = 0; i < uniqueInvoices.length; i += CHUNK_SIZE) {
    const chunk = uniqueInvoices.slice(i, i + CHUNK_SIZE);
    const inClause = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
    try {
      const logs = await supabaseFetch<
        Array<{ invoice?: string; type?: string; sku?: string; qty?: number; lokasi?: string; operator?: string }>
      >(
        'log_produk',
        'GET',
        null,
        `select=invoice,type,sku,qty,lokasi,operator&invoice=in.(${encodeURIComponent(inClause)})&type=in.(OUT,ADJ_OUT,IN,ADJ_IN)&limit=2000`
      );
      if (Array.isArray(logs)) {
        for (const lg of logs) {
          const inv = String(lg.invoice || '').trim().toUpperCase();
          if (!inv) continue;
          if (!logsByInvoice.has(inv)) logsByInvoice.set(inv, []);
          logsByInvoice.get(inv)!.push(lg);
        }
      }
    } catch (err) {
      console.warn('[PickingAudit] Gagal menarik log_produk per invoice (fail-safe):', err);
    }
  }

  for (const [inv, pRows] of rowsByInvoice.entries()) {
    const logs = logsByInvoice.get(inv) || [];
    const batchNoSj = String(pRows[0]?.no_sj || '').trim().toUpperCase();
    const parentBatchId = getParentBatchSjCode(batchNoSj);
    const zone: PickingZoneType = isBlokFSjCode(batchNoSj) ? 'BLOK_F' : 'WAREHOUSE';

    // Target qty per SKU di picking_list untuk invoice ini
    const reqBySku = new Map<string, { qtyReq: number; nama: string; qtyPickedList: number; picker: string; lok: string }>();
    let hasPendingRow = false;
    for (const r of pRows) {
      const sku = String(r.sku || '').trim().toUpperCase();
      if (!sku) continue;
      if (String(r.status || '').toUpperCase() !== 'SELESAI') hasPendingRow = true;
      const prev = reqBySku.get(sku);
      if (prev) {
        prev.qtyReq += Number(r.qty_req) || 0;
        prev.qtyPickedList += Number(r.qty_picked) || 0;
      } else {
        reqBySku.set(sku, {
          qtyReq: Number(r.qty_req) || 0,
          nama: String(r.nama_produk || sku),
          qtyPickedList: Number(r.qty_picked) || 0,
          picker: String(r.picker_name || ''),
          lok: String(r.lokasi || '-'),
        });
      }
    }

    // Agregasi net OUT dari log_produk untuk invoice ini
    const outBySku = new Map<string, { netQty: number; locs: Set<string>; picker: string }>();
    let hasAnyPositiveOut = false;

    for (const lg of logs) {
      const sku = String(lg.sku || '').trim().toUpperCase();
      if (!sku) continue;
      const t = String(lg.type || '').trim().toUpperCase();
      const q = Number(lg.qty) || 0;
      if (q <= 0) continue;

      let entry = outBySku.get(sku);
      if (!entry) {
        entry = { netQty: 0, locs: new Set<string>(), picker: '' };
        outBySku.set(sku, entry);
      }

      if (t === 'OUT' || t === 'ADJ_OUT') {
        entry.netQty += q;
        hasAnyPositiveOut = true;
        const lk = String(lg.lokasi || '').trim().toUpperCase();
        if (lk && lk !== '-') entry.locs.add(lk);
        if (lg.operator && !entry.picker) entry.picker = cleanOperatorNameSimple(lg.operator);
      } else if (t === 'IN' || t === 'ADJ_IN') {
        entry.netQty -= q;
      }
    }

    if (hasPendingRow && hasAnyPositiveOut) {
      unreconciledInvoices.push(inv);
    }

    // Cek Over-pick & Wrong SKU
    for (const [sku, outInfo] of outBySku.entries()) {
      const netOut = Math.max(0, outInfo.netQty);
      if (netOut <= 0) continue;
      actualOutByInvoiceSku.set(`${inv}::${sku}`, netOut);

      const reqInfo = reqBySku.get(sku);
      if (!reqInfo) {
        // SKU ada di log_produk #OUT invoice ini, tapi TIDAK ADA di picking_list -> SALAH AMBIL!
        wrongSkuAlerts.push({
          batchNoSj,
          parentBatchId,
          zone,
          invoicePicking: inv,
          sku,
          qty: netOut,
          lokasi: Array.from(outInfo.locs).join(', ') || '-',
          pickerName: outInfo.picker || 'Picker',
        });
      } else if (netOut > reqInfo.qtyReq) {
        overPickAlerts.push({
          batchNoSj,
          parentBatchId,
          zone,
          invoicePicking: inv,
          sku,
          nama_produk: reqInfo.nama,
          reqQty: reqInfo.qtyReq,
          actualOutQty: netOut,
          overQty: netOut - reqInfo.qtyReq,
          lokasiPicked: Array.from(outInfo.locs).join(', ') || reqInfo.lok || '-',
          pickerName: outInfo.picker || reqInfo.picker || 'Picker',
        });
      }
    }

    // Juga tangkap over-pick dari picking_list.qty_picked (mis. item tanpa lokasi rak yang tidak mencatat log_produk)
    for (const [sku, reqInfo] of reqBySku.entries()) {
      if (reqInfo.qtyPickedList > reqInfo.qtyReq) {
        const alreadyLogged = overPickAlerts.some((o) => o.invoicePicking === inv && o.sku === sku);
        if (!alreadyLogged) {
          overPickAlerts.push({
            batchNoSj,
            parentBatchId,
            zone,
            invoicePicking: inv,
            sku,
            nama_produk: reqInfo.nama,
            reqQty: reqInfo.qtyReq,
            actualOutQty: reqInfo.qtyPickedList,
            overQty: reqInfo.qtyPickedList - reqInfo.qtyReq,
            lokasiPicked: reqInfo.lok || '-',
            pickerName: reqInfo.picker || 'Picker',
          });
        }
      }
    }
  }

  return { overPickAlerts, wrongSkuAlerts, unreconciledInvoices, actualOutByInvoiceSku };
}

const OBSTACLE_DIAGNOSIS_CACHE_TTL_MS = 30 * 1000;
const obstacleDiagnosisCache = new Map<
  string,
  { fetchedAt: number; data: Map<string, SkuObstacleDiagnosis> }
>();
const inflightObstacleDiagnosisMap = new Map<string, Promise<Map<string, SkuObstacleDiagnosis>>>();

const NON_STORE_DIAG_KEYS = new Set([
  'WAREHOUSE', 'MARKETPLACE', 'TOTAL', 'TOTAL_STOK', 'ONLINE',
  'WH', 'QC', 'GA', 'LOG', 'MAP', 'LIVE', 'STUDIO', 'PERMAK', 'DEFECT',
  'WEB', 'SHP', 'TPD', 'TTK', 'LZD', 'WOO',
  'PRICE', 'HARGA', 'TAG_PRICE', 'TAGPRICE', 'HPP', 'COGS', 'UNIT_PRICE', 'MODAL',
  'CABANG', 'B',
]);

/**
 * Kroscek stok cadangan & diagnosa akar masalah (Selisih Pesanan vs Selisih Stok vs Blok F vs Store)
 * Strictly ON-DEMAND — hanya dipanggil saat Admin membuka Panel Hambatan Picking untuk SKU bermasalah saja.
 * Dilengkapi cache 30 detik + in-flight deduplication + filter SQL 24 jam + O(N+M) Map indexing agar
 * cepat, anti-crash, dan ultra-hemat Supabase egress.
 */
export async function diagnosePickingObstaclesForSkus(
  shortBySku: Map<string, number>,
  storePriority: string[],
  productCatalog: ProductItem[],
  excludeBatchIds: string[] = [],
  failedLocationsBySku?: Map<string, Set<string>>,
  options?: { forceRefresh?: boolean }
): Promise<Map<string, SkuObstacleDiagnosis>> {
  const skus = Array.from(shortBySku.keys())
    .map((s) => String(s || '').trim().toUpperCase())
    .filter(Boolean)
    .sort();
  if (skus.length === 0) return new Map<string, SkuObstacleDiagnosis>();

  const forceRefresh = Boolean(options?.forceRefresh);
  const expandedExcludeBatches = expandBatchIdsWithBlokF(excludeBatchIds).sort();
  const failedSig = failedLocationsBySku
    ? skus
        .map((sku) => {
          const set = failedLocationsBySku.get(sku);
          return set && set.size > 0 ? `${sku}=${Array.from(set).sort().join(',')}` : '';
        })
        .filter(Boolean)
        .join(';')
    : '';
  const skuQtySig = skus.map((sku) => `${sku}:${shortBySku.get(sku) || 1}`).join(',');
  const cacheKey = `${skuQtySig}||${expandedExcludeBatches.join(',')}||${failedSig}`;
  const now = Date.now();

  if (!forceRefresh) {
    const cached = obstacleDiagnosisCache.get(cacheKey);
    if (cached && now - cached.fetchedAt < OBSTACLE_DIAGNOSIS_CACHE_TTL_MS) {
      return cached.data;
    }
    const inflight = inflightObstacleDiagnosisMap.get(cacheKey);
    if (inflight) {
      return inflight;
    }
  }

  const run = (async (): Promise<Map<string, SkuObstacleDiagnosis>> => {
    const result = new Map<string, SkuObstacleDiagnosis>();
    const syncedAtIso = new Date().toISOString();
    const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
    const cutoff24hIso = new Date(cutoff24h).toISOString();

    // Chunk SKU aman (maks 40 per query agar bebas HTTP 414 & cepat, cap 120 SKU untuk log detail)
    const skuChunksForDetail: string[][] = [];
    const detailSkus = skus.slice(0, 120);
    for (let i = 0; i < detailSkus.length; i += 40) {
      skuChunksForDetail.push(detailSkus.slice(i, i + 40));
    }

    // 4 query ringan tertarget HANYA untuk SKU kurang/belum terpicking (item Picked 100% dilewati)
    const [stockRows, reservationMap, recentLogRows, batchPickingLocRows] = await Promise.all([
      fetchStockForSkus(skus, { forceRefresh }).catch(() => []),
      fetchActivePickingReservationsForSkus(skus, expandedExcludeBatches, { forceRefresh }),
      (async () => {
        const all: Array<{
          invoice?: string;
          type?: string;
          sku?: string;
          qty?: number;
          lokasi?: string;
          operator?: string;
          timestamp?: string;
        }> = [];
        const encSince = encodeURIComponent(cutoff24hIso);
        const chunkPages = await Promise.all(
          skuChunksForDetail.map(async (chunk) => {
            const inClause = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
            if (!inClause) return [] as typeof all;
            try {
              const rows = await supabaseFetch<typeof all>(
                'log_produk',
                'GET',
                null,
                `select=invoice,type,sku,qty,lokasi,operator,timestamp&sku=in.(${encodeURIComponent(inClause)})&type=in.(OUT,ADJ_OUT,IN,ADJ_IN)&timestamp=gte.${encSince}&order=id.desc&limit=160`
              );
              return Array.isArray(rows) ? rows : [];
            } catch {
              return [] as typeof all;
            }
          })
        );
        for (const page of chunkPages) all.push(...page);
        return all;
      })(),
      (async () => {
        const all: Array<{ sku?: string; lokasi?: string }> = [];
        if (expandedExcludeBatches.length === 0) return all;
        const sjClause = expandedExcludeBatches.slice(0, 30).map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
        if (!sjClause) return all;
        const encSj = encodeURIComponent(sjClause);
        const chunkPages = await Promise.all(
          skuChunksForDetail.map(async (chunk) => {
            const skuClause = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
            if (!skuClause) return [] as typeof all;
            try {
              const rows = await supabaseFetch<typeof all>(
                'picking_list',
                'GET',
                null,
                `select=sku,lokasi&no_sj=in.(${encSj})&sku=in.(${encodeURIComponent(skuClause)})&limit=200`
              );
              return Array.isArray(rows) ? rows : [];
            } catch {
              return [] as typeof all;
            }
          })
        );
        for (const page of chunkPages) all.push(...page);
        return all;
      })(),
    ]);

    // Pre-index O(N + M) untuk menghilangkan filter O(N*M) di dalam loop SKU
    const catalogMap = buildProductLookupMap(productCatalog);

    const stockRowsBySku = new Map<string, typeof stockRows>();
    for (const r of stockRows) {
      const s = String(r.sku || '').trim().toUpperCase();
      if (!s || (Number(r.sisa_stok) || 0) <= 0) continue;
      let list = stockRowsBySku.get(s);
      if (!list) {
        list = [];
        stockRowsBySku.set(s, list);
      }
      list.push(r);
    }

    const recentOutBySku = new Map<
      string,
      Array<{ invoice: string; qty: number; lokasi: string; operator: string; timestamp?: string }>
    >();
    const recentInBySku = new Map<
      string,
      Array<{ invoice: string; qty: number; lokasi: string; operator: string; timestamp?: string }>
    >();
    for (const lg of recentLogRows) {
      const s = String(lg.sku || '').trim().toUpperCase();
      const q = Number(lg.qty) || 0;
      if (!s || q <= 0) continue;
      if (lg.timestamp) {
        const ts = new Date(lg.timestamp).getTime();
        if (Number.isFinite(ts) && ts < cutoff24h) continue;
      }
      const t = String(lg.type || '').trim().toUpperCase();
      const entry = {
        invoice: String(lg.invoice || '-'),
        qty: q,
        lokasi: String(lg.lokasi || '-'),
        operator: cleanOperatorNameSimple(lg.operator),
        timestamp: lg.timestamp,
      };
      if (t === 'OUT' || t === 'ADJ_OUT') {
        let list = recentOutBySku.get(s);
        if (!list) {
          list = [];
          recentOutBySku.set(s, list);
        }
        if (list.length < 8) list.push(entry);
      } else if (t === 'IN' || t === 'ADJ_IN') {
        let list = recentInBySku.get(s);
        if (!list) {
          list = [];
          recentInBySku.set(s, list);
        }
        if (list.length < 6) list.push(entry);
      }
    }

    // Peta lokasi awal dari picking_list batch yang gagal (menjamin Lokasi 1 selalu akurat lintas channel)
    const batchPickingLocBySku = new Map<string, Set<string>>();
    for (const r of batchPickingLocRows) {
      const s = String(r.sku || '').trim().toUpperCase();
      const l = String(r.lokasi || '').trim().toUpperCase();
      if (!s || !l || isKosongOrEmptyLocation(l)) continue;
      if (!batchPickingLocBySku.has(s)) batchPickingLocBySku.set(s, new Set());
      batchPickingLocBySku.get(s)!.add(l);
    }

    const sortLocs = (arr: Array<{ lokasi: string; qty: number }>) =>
      arr.sort((a, b) => (b.qty !== a.qty ? b.qty - a.qty : a.lokasi.localeCompare(b.lokasi)));

    for (const sku of skus) {
      const shortQty = shortBySku.get(sku) || 1;
      const rows = stockRowsBySku.get(sku) || [];

      const warehouseLocs: Array<{ lokasi: string; qty: number }> = [];
      const kolianLocs: Array<{ lokasi: string; qty: number }> = [];
      const blokFLocs: Array<{ lokasi: string; qty: number }> = [];
      const onProgressLocs: Array<{ lokasi: string; qty: number }> = [];
      const perbaikanLocs: Array<{ lokasi: string; qty: number }> = [];

      for (const r of rows) {
        const lok = String(r.lokasi || '').trim().toUpperCase();
        const qty = Number(r.sisa_stok) || 0;
        const area = getAreaFromLokasi(lok, r.area);
        const prio = getPickingPriority(lok, r.area);

        if (area === 'Perbaikan' || area === 'Anomali' || area === 'Sortir') {
          perbaikanLocs.push({ lokasi: lok, qty });
        } else if (area === 'OnProgress' || prio === 4) {
          onProgressLocs.push({ lokasi: lok, qty });
        } else if (area === 'Blok F' || prio === 3) {
          blokFLocs.push({ lokasi: lok, qty });
        } else if (area === 'Kolian' || prio === 2) {
          kolianLocs.push({ lokasi: lok, qty });
        } else {
          warehouseLocs.push({ lokasi: lok, qty });
        }
      }

      sortLocs(warehouseLocs);
      sortLocs(kolianLocs);
      sortLocs(blokFLocs);

      // Identifikasi Lokasi Awal Gagal vs Lokasi Alternatif (Lokasi 2, 3, dst.)
      const failedLocSet = new Set<string>();
      const rawFailedSet = failedLocationsBySku?.get(sku);
      if (rawFailedSet) {
        for (const rawLok of rawFailedSet) {
          const clean = String(rawLok || '').trim().toUpperCase();
          if (clean && !isKosongOrEmptyLocation(clean)) {
            failedLocSet.add(clean);
          }
        }
      }
      const fromPickingList = batchPickingLocBySku.get(sku);
      if (fromPickingList) {
        for (const plLok of fromPickingList) {
          failedLocSet.add(plLok);
        }
      }

      const liveQtyByLoc = new Map<string, number>();
      for (const l of [...warehouseLocs, ...kolianLocs, ...blokFLocs]) {
        liveQtyByLoc.set(l.lokasi, (liveQtyByLoc.get(l.lokasi) || 0) + l.qty);
      }

      const failedOriginalLocs = Array.from(failedLocSet).map((lok) => ({
        lokasi: lok,
        liveQty: liveQtyByLoc.get(lok) || 0,
      }));

      const alternateWarehouseLocs: Array<{ lokasi: string; qty: number; area: 'Warehouse' | 'Kolian' }> = [];
      if (failedLocSet.size > 0) {
        for (const l of warehouseLocs) {
          if (!failedLocSet.has(l.lokasi)) {
            alternateWarehouseLocs.push({ lokasi: l.lokasi, qty: l.qty, area: 'Warehouse' });
          }
        }
        for (const l of kolianLocs) {
          if (!failedLocSet.has(l.lokasi)) {
            alternateWarehouseLocs.push({ lokasi: l.lokasi, qty: l.qty, area: 'Kolian' });
          }
        }
      }

      const warehouseQty = warehouseLocs.reduce((s, l) => s + l.qty, 0);
      const kolianQty = kolianLocs.reduce((s, l) => s + l.qty, 0);
      const blokFQty = blokFLocs.reduce((s, l) => s + l.qty, 0);
      const onProgressQty = onProgressLocs.reduce((s, l) => s + l.qty, 0);
      const physicalPickableQty = warehouseQty + kolianQty + blokFQty + onProgressQty;

      const res = reservationMap.get(sku);
      const activeReservedQty = res?.totalReserved || 0;
      const holdingBatches = res?.holdingBatches || [];

      // Hitung sisa bebas perkiraan per zona
      const freeWarehouseAndKolianQty = Math.max(0, warehouseQty + kolianQty - activeReservedQty);
      const leftoverResAfterWh = Math.max(0, activeReservedQty - (warehouseQty + kolianQty));
      const freeBlokFQty = Math.max(0, blokFQty - leftoverResAfterWh);

      // Stok Store dari Master Produk (0-byte egress, O(1) Map lookup)
      const lookup = lookupProductBySku(sku, catalogMap);
      const masterAny = lookup.masterItem as any;
      const bMap = masterAny?.b && typeof masterAny.b === 'object' ? masterAny.b : {};
      const dpMap = masterAny?.dealpos_channels && typeof masterAny.dealpos_channels === 'object' ? masterAny.dealpos_channels : {};
      const dpCabang = dpMap?.cabang && typeof dpMap.cabang === 'object' ? dpMap.cabang : {};
      const dpB = dpMap?.b && typeof dpMap.b === 'object' ? dpMap.b : {};
      const masterPrice = Number(lookup.masterItem?.price || masterAny?.harga || 0) || 0;
      const isCorruptedTpPrice = (code: string, q: number) =>
        (code === 'TP' && q >= 10000) || (masterPrice > 0 && q === masterPrice && q >= 10000);

      const storeStocks: Array<{ store: string; qty: number }> = [];
      const seenStores = new Set<string>();
      for (const storeCode of storePriority) {
        const code = normalizeStoreChannelCode(storeCode);
        if (!code || seenStores.has(code) || NON_STORE_DIAG_KEYS.has(code)) continue;
        seenStores.add(code);
        const rawVal =
          code === 'TP'
            ? (dpCabang[code] ?? dpB[code] ?? bMap[code])
            : (dpCabang[code] ?? dpB[code] ?? dpMap[code] ?? bMap[code]);
        const q = Number(rawVal ?? 0) || 0;
        if (q > 0 && !isCorruptedTpPrice(code, q)) storeStocks.push({ store: code, qty: q });
      }
      for (const sourceSpec of [
        { map: dpCabang, allowTp: true },
        { map: dpB, allowTp: true },
        { map: dpMap, allowTp: false },
        { map: bMap, allowTp: true },
      ]) {
        for (const [k, v] of Object.entries(sourceSpec.map)) {
          const rawKey = String(k || '').trim().toUpperCase();
          if (!rawKey || NON_STORE_DIAG_KEYS.has(rawKey)) continue;
          if (!sourceSpec.allowTp && rawKey === 'TP') continue;
          const code = normalizeStoreChannelCode(rawKey);
          if (!code || seenStores.has(code) || NON_STORE_DIAG_KEYS.has(code)) continue;
          const q = Number(v) || 0;
          if (q > 0 && !isCorruptedTpPrice(code, q)) {
            seenStores.add(code);
            storeStocks.push({ store: code, qty: q });
          }
        }
      }

      const recentOutToday = recentOutBySku.get(sku) || [];
      const recentInToday = recentInBySku.get(sku) || [];

    const suggestedNextLokasi =
      alternateWarehouseLocs[0]?.lokasi ||
      warehouseLocs[0]?.lokasi ||
      kolianLocs[0]?.lokasi ||
      blokFLocs[0]?.lokasi ||
      undefined;

    // Diagnosa akar masalah (prioritaskan temuan Lokasi 2 / Alternatif saat Re-Sync!)
    let rootCause: ObstacleRootCause;
    let rootCauseLabel: string;
    let rootCauseHint: string;

    if (alternateWarehouseLocs.length > 0 && freeWarehouseAndKolianQty > 0) {
      const altStr = alternateWarehouseLocs.map((l) => `${l.lokasi} [${l.qty}]`).join(', ');
      const failedStr = failedOriginalLocs.map((l) => `${l.lokasi} [${l.liveQty}]`).join(', ');
      rootCause = 'TERSEDIA_DI_LOKASI_LAIN';
      rootCauseLabel = `Tersedia di Lokasi Lain (${alternateWarehouseLocs[0].lokasi})`;
      rootCauseHint = `Lokasi awal (${failedStr}) tidak terambil, namun hasil Re-Sync menemukan stok tersedia di lokasi lain: ${altStr}. Klik Lanjutkan Sisa Picking untuk langsung mengarahkan picker ke ${alternateWarehouseLocs[0].lokasi}.`;
    } else if (freeBlokFQty > 0 && warehouseQty + kolianQty === 0) {
      rootCause = 'STOK_DI_BLOK_F';
      rootCauseLabel = 'Stok Tersedia di Blok F';
      rootCauseHint = `Warehouse & Kolian 0 pcs, tetapi ada ${freeBlokFQty} pcs bebas di Blok F (${blokFLocs.map((l) => `${l.lokasi} [${l.qty}]`).join(', ')}). Kirim sisa ke Tugas Picking Blok F.`;
    } else if (activeReservedQty > 0 && physicalPickableQty < activeReservedQty + shortQty) {
      rootCause = 'SELISIH_PESANAN';
      rootCauseLabel = 'Selisih Pesanan (Rebutan Antrean)';
      rootCauseHint = `Stok fisik ${physicalPickableQty} pcs, namun ${activeReservedQty} pcs sedang ditahan ${holdingBatches.length} batch lain (${holdingBatches.slice(0, 3).map((b) => `${b.no_sj} (${b.qty})`).join(', ')}). Fokus tarik Store / Pending.`;
    } else if (freeWarehouseAndKolianQty >= shortQty) {
      rootCause = 'SELISIH_STOK';
      rootCauseLabel = 'Indikasi Selisih Stok Fisik';
      rootCauseHint = `Sistem mencatat masih ada ${freeWarehouseAndKolianQty} pcs bebas di Warehouse/Kolian (${[...warehouseLocs, ...kolianLocs].map((l) => `${l.lokasi} [${l.qty}]`).join(', ')}) tanpa lokasi cadangan lain, namun gagal terambil. Cek fisik rak atau jadwalkan SO.`;
    } else if (physicalPickableQty === 0 && recentOutToday.length > 0 && storeStocks.length > 0) {
      rootCause = 'SELISIH_PESANAN';
      rootCauseLabel = 'Selisih Pesanan (Baru Habis Diambil Batch Lain)';
      rootCauseHint = `Stok gudang 0 pcs setelah ${recentOutToday.reduce((s, r) => s + r.qty, 0)} pcs keluar dalam 24 jam terakhir. Tersedia di Store (${storeStocks.slice(0, 4).map((s) => `${s.store} [${s.qty}]`).join(', ')}).`;
    } else if (warehouseQty + kolianQty + blokFQty === 0 && onProgressQty > 0) {
      rootCause = 'HANYA_DI_STORE';
      rootCauseLabel = 'Stok Virtual OnProgress (NEW / BIS)';
      rootCauseHint = `Stok fisik rak siap kirim 0 pcs, tetapi tercatat stok virtual OnProgress sebanyak ${onProgressQty} pcs (${onProgressLocs.map((l) => `${l.lokasi} [${l.qty}]`).join(', ')})${storeStocks.length > 0 ? `. Cadangan Store: ${storeStocks.slice(0, 4).map((s) => `${s.store} [${s.qty}]`).join(', ')}` : ''}.`;
    } else if (physicalPickableQty === 0 && storeStocks.length > 0) {
      rootCause = 'HANYA_DI_STORE';
      rootCauseLabel = 'Gudang Kosong · Tersedia di Store';
      rootCauseHint = `Stok Warehouse, Kolian, dan Blok F 0 pcs. Tersedia di Store: ${storeStocks.slice(0, 5).map((s) => `${s.store} [${s.qty}]`).join(', ')}.`;
    } else if (freeBlokFQty > 0) {
      rootCause = 'STOK_DI_BLOK_F';
      rootCauseLabel = 'Tersedia Cadangan di Blok F';
      rootCauseHint = `Stok Warehouse terbatas (${warehouseQty + kolianQty} pcs), tersedia cadangan ${freeBlokFQty} pcs di Blok F (${blokFLocs.map((l) => `${l.lokasi} [${l.qty}]`).join(', ')}).`;
    } else {
      rootCause = 'STOK_HABIS_TOTAL';
      rootCauseLabel = 'Stok Habis Total (Gudang & Store)';
      rootCauseHint =
        perbaikanLocs.length > 0
          ? `Stok komersial & Store 0 pcs. Info: ada di area Perbaikan/Sortir (${perbaikanLocs.map((l) => `${l.lokasi} [${l.qty}]`).join(', ')}).`
          : 'Stok fisik Warehouse, Kolian, Blok F, dan Store seluruhnya 0 pcs. Pindahkan pesanan ke Pending / koordinasi customer.';
    }

    result.set(sku, {
      sku,
      shortQty,
      warehouseLocs,
      kolianLocs,
      blokFLocs,
      onProgressLocs,
      perbaikanLocs,
      storeStocks,
      failedOriginalLocs,
      alternateWarehouseLocs,
      suggestedNextLokasi,
      warehouseQty,
      kolianQty,
      blokFQty,
      onProgressQty,
      physicalPickableQty,
      activeReservedQty,
      freeWarehouseAndKolianQty,
      freeBlokFQty,
      holdingBatches,
      recentOutToday,
      recentInToday,
      syncedAtIso,
      rootCause,
      rootCauseLabel,
      rootCauseHint,
    });
    }

    if (obstacleDiagnosisCache.size > 15) {
      obstacleDiagnosisCache.clear();
    }
    obstacleDiagnosisCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
    return result;
  })();

  inflightObstacleDiagnosisMap.set(cacheKey, run);
  try {
    return await run;
  } finally {
    if (inflightObstacleDiagnosisMap.get(cacheKey) === run) {
      inflightObstacleDiagnosisMap.delete(cacheKey);
    }
  }
}

/**
 * Buat / kirim tugas picking susulan ke Zona Blok F (`<parentBatchId>-BF`) secara aman
 * tanpa pernah menimpa atau mereset progres picking Blok F yang sudah ada.
 */
export async function sendShortageToBlokFPickingSupabase(params: {
  parentBatchId: string;
  marketplaceLabel: string;
  items: Array<{ sku: string; nama_produk: string; size?: string; qty_req: number; lokasi: string }>;
  blokFWaGroupTarget?: string;
}): Promise<{ success: boolean; blokFSj: string; invoicePicking?: string; waSent: boolean; waError?: string }> {
  const { parentBatchId, marketplaceLabel, items, blokFWaGroupTarget } = params;
  const cleanParent = getParentBatchSjCode(parentBatchId);
  const blokFSj = getBlokFSjCode(cleanParent);
  if (!blokFSj || items.length === 0) {
    throw new Error('Batch atau daftar item Blok F kosong.');
  }

  // Cek apakah SJ Blok F sudah ada di picking_list
  const existingRows = await supabaseFetch<PickingListItem[]>(
    'picking_list',
    'GET',
    null,
    `no_sj=ilike.${encodeURIComponent(blokFSj)}&select=id,invoice_picking,no_sj,sku,nama_produk,qty_req,qty_picked,status,lokasi,tujuan,tanggal&limit=500`
  ).catch(() => []);

  let invoicePicking =
    existingRows.find((r) => String(r.invoice_picking || '').trim().toUpperCase().startsWith('WA'))
      ?.invoice_picking || '';

  if (existingRows.length === 0) {
    const res = await createPickingSuratJalanSupabase(
      blokFSj,
      `[BLOK F] ${marketplaceLabel} — Sisa ${cleanParent}`,
      items.map((it) => ({
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size || '-',
        lokasi: it.lokasi || 'BLOK F',
        qty_req: Math.max(1, Number(it.qty_req) || 1),
      }))
    );
    invoicePicking = res.invoice_picking || '';
  } else {
    // Jika -BF sudah pernah ada, jangan reset item yg sudah selesai!
    // Tambahkan baris baru utk SKU yg belum ada, atau buka ulang jika SKU sudah ada tapi masih kurang.
    const existingBySku = new Map<string, PickingListItem>();
    for (const r of existingRows) {
      const k = String(r.sku || '').trim().toUpperCase();
      if (k) existingBySku.set(k, r);
    }

    const toInsert: Array<Record<string, any>> = [];
    const todayIso = new Date().toISOString().split('T')[0];
    const baseId = Date.now();
    let idx = 0;

    for (const it of items) {
      const sku = String(it.sku || '').trim().toUpperCase();
      const addQty = Math.max(1, Number(it.qty_req) || 1);
      const ex = existingBySku.get(sku);
      if (ex) {
        const nextReq = Math.max(Number(ex.qty_req) || 0, (Number(ex.qty_picked) || 0) + addQty);
        await supabaseFetch(
          'picking_list',
          'PATCH',
          {
            qty_req: nextReq,
            lokasi: it.lokasi || ex.lokasi || 'BLOK F',
            status: 'PENDING',
          },
          `id=eq.${ex.id}`
        );
      } else {
        toInsert.push({
          id: baseId + idx++,
          no_sj: blokFSj,
          tanggal: existingRows[0]?.tanggal || todayIso,
          tujuan: existingRows[0]?.tujuan || `[BLOK F] ${marketplaceLabel} — Sisa ${cleanParent}`,
          sku,
          nama_produk: it.nama_produk || sku,
          qty_req: addQty,
          qty_picked: 0,
          lokasi: it.lokasi || 'BLOK F',
          status: 'PENDING',
          picker_name: '',
          invoice_picking: invoicePicking || '',
        });
      }
    }

    if (toInsert.length > 0) {
      await supabaseFetch('picking_list', 'POST', toInsert);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('wms_picking_list_updated', { detail: { no_sj: blokFSj } }));
      window.dispatchEvent(new CustomEvent('picking_list_updated', { detail: { no_sj: blokFSj } }));
    }
  }

  let waSent = false;
  let waError: string | undefined;
  const target = String(blokFWaGroupTarget || '').trim() || DEFAULT_BLOK_F_PICKING_WA_GROUP;
  if (target) {
    const waText = formatWaPickingBatchMessage({
      title: `PICKING BLOK F (SUSULAN) · ${marketplaceLabel.toUpperCase()}`,
      batchCode: blokFSj,
      batchLabel: 'SJ Blok F',
      parentBatchCode: cleanParent,
      invoicePicking: invoicePicking || undefined,
      items: items.map((it) => ({
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size,
        qty_req: Math.max(1, Number(it.qty_req) || 1),
        lokasi: it.lokasi || 'BLOK F',
      })),
      resolveArea: getAreaFromLokasi,
    });
    try {
      const waRes = await sendFonnteMessage(target, waText);
      waSent = waRes.success;
      if (!waRes.success) waError = waRes.message;
    } catch (err: any) {
      waError = err?.message || 'Gagal kirim WA Blok F';
    }
  }

  return { success: true, blokFSj, invoicePicking, waSent, waError };
}

export async function sendShortageToWarehousePickingSupabase(
  parentBatchId: string,
  actor: string = 'Admin',
  options?: {
    preferredLocationsBySku?: Record<string, string>;
    excludeFailedLocations?: boolean;
  }
): Promise<{
  success: boolean;
  error?: string;
  updatedLocationsBySku?: Record<string, { prevLokasi: string; nextLokasi: string; isAlternate: boolean }>;
}> {
  const cleanParent = getParentBatchSjCode(parentBatchId);
  if (!cleanParent) return { success: false, error: 'Kode batch tidak valid.' };
  const res = await reopenRemainingPickingSJSupabase(cleanParent, actor, {
    preferredLocationsBySku: options?.preferredLocationsBySku,
    excludeFailedLocations: options?.excludeFailedLocations ?? true,
  });
  return {
    success: res.ok,
    error: res.reason,
    updatedLocationsBySku: res.updatedLocationsBySku,
  };
}

export function generatePickingObstaclesWaReport(params: {
  marketplaceLabel: string;
  shortItems: Array<{
    sku: string;
    nama_produk: string;
    size?: string;
    shortQty: number;
    batchNoSj: string;
    orderNos: string[];
    diagnosis?: SkuObstacleDiagnosis;
  }>;
  overPickAlerts: OverPickAlertEntry[];
  wrongSkuAlerts: WrongSkuAlertEntry[];
}): string {
  const { marketplaceLabel, shortItems, overPickAlerts, wrongSkuAlerts } = params;
  const lines: string[] = [];
  lines.push(`⚠️ *LAPORAN HAMBATAN PICKING — ${marketplaceLabel.toUpperCase()}*`);
  lines.push('');

  if (shortItems.length > 0) {
    lines.push(`❌ *PRODUK KURANG / GAGAL PICKING (${shortItems.length} SKU):*`);
    shortItems.forEach((it, idx) => {
      const diag = it.diagnosis;
      const m = lookupProductBySku(it.sku, undefined, it.nama_produk, it.size);
      const dispName = m.nama_produk || it.nama_produk || it.sku;
      const dispSize = m.size && m.size !== '-' ? m.size : it.size && it.size !== '-' ? it.size : '';
      lines.push(`${idx + 1}. *${it.sku}* — ${dispName}${dispSize ? ` [Size ${dispSize}]` : ''}`);
      lines.push(`   ├ Kurang : *${it.shortQty} pcs* (Batch: \`${it.batchNoSj}\`)`);
      lines.push(`   ├ Pesanan: ${it.orderNos.slice(0, 5).join(', ')}${it.orderNos.length > 5 ? ` +${it.orderNos.length - 5}` : ''}`);
      if (diag) {
        lines.push(`   ├ Analisa: *${diag.rootCauseLabel}*`);
        if (diag.warehouseLocs.length > 0 || diag.kolianLocs.length > 0) {
          const whStr = [...diag.warehouseLocs, ...diag.kolianLocs].map((l) => `${l.lokasi} [${l.qty}]`).join(', ');
          lines.push(`   ├ Rak WH : ${whStr}`);
        }
        if (diag.blokFLocs.length > 0) {
          lines.push(`   ├ Blok F : ${diag.blokFLocs.map((l) => `${l.lokasi} [${l.qty}]`).join(', ')}`);
        }
        if (diag.storeStocks.length > 0) {
          lines.push(`   └ Store  : ${diag.storeStocks.slice(0, 4).map((s) => `${s.store} [${s.qty}]`).join(', ')}`);
        } else {
          lines.push(`   └ Store  : Kosong`);
        }
      }
    });
    lines.push('');
  }

  if (overPickAlerts.length > 0) {
    lines.push(`⚠️ *LEBIH AMBIL / OVER-PICK (MOHON #IN KEMBALI KE RAK):*`);
    overPickAlerts.forEach((ov, idx) => {
      const m = lookupProductBySku(ov.sku, undefined, ov.nama_produk);
      const ovLabel = m.nama_produk ? `${m.nama_produk}${m.size && m.size !== '-' ? ` [Size ${m.size}]` : ''} · ` : '';
      lines.push(
        `${idx + 1}. *${ov.sku}* (${ovLabel}Target ${ov.reqQty}, Scan ${ov.actualOutQty}, *+${ov.overQty} pcs*) · Batch \`${ov.batchNoSj}\` · Rak ${ov.lokasiPicked} · Picker: ${ov.pickerName}`
      );
    });
    lines.push('');
  }

  if (wrongSkuAlerts.length > 0) {
    lines.push(`🚨 *SALAH AMBIL SKU (TIDAK ADA DI BATCH — MOHON #IN KEMBALI):*`);
    wrongSkuAlerts.forEach((wr, idx) => {
      const m = lookupProductBySku(wr.sku);
      const wrLabel = m.found ? ` (${m.nama_produk}${m.size && m.size !== '-' ? ` [Size ${m.size}]` : ''})` : '';
      lines.push(
        `${idx + 1}. *${wr.sku}*${wrLabel} × *${wr.qty} pcs* · Rak asal: *${wr.lokasi}* · Batch \`${wr.batchNoSj}\` (\`${wr.invoicePicking}\`) · Picker: ${wr.pickerName}`
      );
    });
  }

  return lines.join('\n').trim();
}

// ============================================================================
// PERSISTENT PICKING OBSTACLE RESOLUTIONS (Multi-Admin Sync via wms_system_docs)
// Zero-Waste Egress: hanya diambil bila ada temuan aktif; cache memori 60 detik
// + cermin localStorage + auto-prune entri > 30 hari agar payload tetap kecil.
// ============================================================================

export const PICKING_OBSTACLE_RESOLUTIONS_DOC_ID = 'picking_obstacle_resolutions_v1';
const LOCAL_PICKING_OBSTACLE_RESOLUTIONS_KEY = 'wms_picking_obstacle_resolutions_v1';
const PICKING_OBSTACLE_RESOLUTIONS_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const PICKING_OBSTACLE_RESOLUTIONS_CACHE_TTL_MS = 60 * 1000;

export type PickingObstacleKind = 'short' | 'over' | 'wrong';

export interface PickingObstacleResolutionEntry {
  key: string;
  kind: PickingObstacleKind;
  batchNoSj: string;
  invoicePicking?: string;
  sku: string;
  nama_produk?: string;
  size?: string;
  qtySnapshot: number;
  note: string;
  resolvedBy: string;
  resolvedAt: string;
}

export type PickingObstacleResolutionsMap = Record<string, PickingObstacleResolutionEntry>;

let obstacleResolutionsMemoryCache: { data: PickingObstacleResolutionsMap; fetchedAt: number } | null = null;
let inflightObstacleResolutionsPromise: Promise<PickingObstacleResolutionsMap> | null = null;

export function buildPickingObstacleKey(
  kind: PickingObstacleKind,
  batchOrInvoice: string | undefined | null,
  sku: string | undefined | null
): string {
  const cleanSku = String(sku || '').trim().toUpperCase();
  const cleanRef =
    kind === 'short'
      ? getParentBatchSjCode(batchOrInvoice)
      : String(batchOrInvoice || '').trim().toUpperCase();
  return `${kind.toUpperCase()}::${cleanRef || 'UNKNOWN'}::${cleanSku || 'UNKNOWN'}`;
}

export function isPickingObstacleResolved(
  resolutionsMap: PickingObstacleResolutionsMap | undefined | null,
  key: string,
  currentQty?: number
): boolean {
  if (!resolutionsMap || !key) return false;
  const entry = resolutionsMap[key];
  if (!entry) return false;
  // Jika jumlah selisih meningkat melebihi snapshot saat di-resolve, otomatis munculkan lagi agar anomali baru tidak tersembunyi.
  if (
    typeof currentQty === 'number' &&
    Number.isFinite(currentQty) &&
    currentQty > 0 &&
    typeof entry.qtySnapshot === 'number' &&
    entry.qtySnapshot > 0 &&
    currentQty > entry.qtySnapshot
  ) {
    return false;
  }
  return true;
}

function parsePickingObstacleResolutionsJson(raw?: string | null): PickingObstacleResolutionsMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: PickingObstacleResolutionsMap = {};
    const nowMs = Date.now();
    for (const [k, val] of Object.entries(parsed)) {
      if (!k || !val || typeof val !== 'object') continue;
      const e = val as any;
      const resolvedAt = String(e.resolvedAt || '');
      const ts = resolvedAt ? new Date(resolvedAt).getTime() : NaN;
      if (Number.isFinite(ts) && nowMs - ts > PICKING_OBSTACLE_RESOLUTIONS_RETENTION_MS) continue;
      const kind: PickingObstacleKind =
        e.kind === 'over' || e.kind === 'wrong' ? e.kind : 'short';
      out[k] = {
        key: String(e.key || k),
        kind,
        batchNoSj: String(e.batchNoSj || '').trim().toUpperCase(),
        invoicePicking: e.invoicePicking ? String(e.invoicePicking).trim().toUpperCase() : undefined,
        sku: String(e.sku || '').trim().toUpperCase(),
        nama_produk: e.nama_produk ? String(e.nama_produk) : undefined,
        size: e.size ? String(e.size) : undefined,
        qtySnapshot: Math.max(1, Number(e.qtySnapshot) || 1),
        note: String(e.note || '').trim(),
        resolvedBy: String(e.resolvedBy || 'Admin').trim(),
        resolvedAt: resolvedAt || new Date(nowMs).toISOString(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function getCachedPickingObstacleResolutionsMap(): PickingObstacleResolutionsMap {
  if (obstacleResolutionsMemoryCache) {
    return obstacleResolutionsMemoryCache.data;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(LOCAL_PICKING_OBSTACLE_RESOLUTIONS_KEY);
      if (raw) {
        const parsed = parsePickingObstacleResolutionsJson(raw);
        obstacleResolutionsMemoryCache = { data: parsed, fetchedAt: 0 };
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export async function fetchPickingObstacleResolutionsMap(
  forceRefresh = false
): Promise<PickingObstacleResolutionsMap> {
  const now = Date.now();
  if (
    !forceRefresh &&
    obstacleResolutionsMemoryCache &&
    obstacleResolutionsMemoryCache.fetchedAt > 0 &&
    now - obstacleResolutionsMemoryCache.fetchedAt < PICKING_OBSTACLE_RESOLUTIONS_CACHE_TTL_MS
  ) {
    return obstacleResolutionsMemoryCache.data;
  }

  if (!forceRefresh && inflightObstacleResolutionsPromise) {
    return inflightObstacleResolutionsPromise;
  }

  const run = (async (): Promise<PickingObstacleResolutionsMap> => {
    try {
      const docs = await getSystemDocs(PICKING_OBSTACLE_RESOLUTIONS_DOC_ID, forceRefresh);
      const content = docs?.[0]?.content;
      const parsed = parsePickingObstacleResolutionsJson(content);
      obstacleResolutionsMemoryCache = { data: parsed, fetchedAt: Date.now() };
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.setItem(LOCAL_PICKING_OBSTACLE_RESOLUTIONS_KEY, JSON.stringify(parsed));
        }
      } catch {
        // ignore storage errors
      }
      return parsed;
    } catch {
      return getCachedPickingObstacleResolutionsMap();
    }
  })();

  inflightObstacleResolutionsPromise = run;
  try {
    return await run;
  } finally {
    if (inflightObstacleResolutionsPromise === run) {
      inflightObstacleResolutionsPromise = null;
    }
  }
}

function broadcastObstacleResolutionsUpdated(nextMap: PickingObstacleResolutionsMap) {
  obstacleResolutionsMemoryCache = { data: nextMap, fetchedAt: Date.now() };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(LOCAL_PICKING_OBSTACLE_RESOLUTIONS_KEY, JSON.stringify(nextMap));
    }
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('wms_picking_obstacles_resolved_updated', {
        detail: { resolutions: nextMap },
      })
    );
  }
}

export async function resolvePickingObstacleSupabase(
  entry: Omit<PickingObstacleResolutionEntry, 'resolvedAt'> & { resolvedAt?: string }
): Promise<PickingObstacleResolutionsMap> {
  const nowIso = entry.resolvedAt || new Date().toISOString();
  const latest = await fetchPickingObstacleResolutionsMap(true);
  const nextMap: PickingObstacleResolutionsMap = { ...latest };

  // Auto-prune entri kadaluwarsa > 30 hari
  const nowMs = Date.now();
  for (const [k, v] of Object.entries(nextMap)) {
    const ts = new Date(v.resolvedAt || 0).getTime();
    if (Number.isFinite(ts) && nowMs - ts > PICKING_OBSTACLE_RESOLUTIONS_RETENTION_MS) {
      delete nextMap[k];
    }
  }

  nextMap[entry.key] = {
    ...entry,
    batchNoSj: String(entry.batchNoSj || '').trim().toUpperCase(),
    invoicePicking: entry.invoicePicking ? String(entry.invoicePicking).trim().toUpperCase() : undefined,
    sku: String(entry.sku || '').trim().toUpperCase(),
    qtySnapshot: Math.max(1, Number(entry.qtySnapshot) || 1),
    note: String(entry.note || '').trim() || 'Diselesaikan oleh Admin',
    resolvedBy: String(entry.resolvedBy || 'Admin').trim(),
    resolvedAt: nowIso,
  };

  await saveSystemDoc({
    section_id: PICKING_OBSTACLE_RESOLUTIONS_DOC_ID,
    content: JSON.stringify(nextMap),
    updated_by: nextMap[entry.key].resolvedBy,
    updated_at: nowIso,
  });

  broadcastObstacleResolutionsUpdated(nextMap);
  return nextMap;
}

export async function unresolvePickingObstacleSupabase(
  key: string,
  actor = 'Admin'
): Promise<PickingObstacleResolutionsMap> {
  const nowIso = new Date().toISOString();
  const latest = await fetchPickingObstacleResolutionsMap(true);
  const nextMap: PickingObstacleResolutionsMap = { ...latest };
  delete nextMap[key];

  await saveSystemDoc({
    section_id: PICKING_OBSTACLE_RESOLUTIONS_DOC_ID,
    content: JSON.stringify(nextMap),
    updated_by: String(actor || 'Admin').trim(),
    updated_at: nowIso,
  });

  broadcastObstacleResolutionsUpdated(nextMap);
  return nextMap;
}

/**
 * Helper terpadu untuk memisahkan temuan hambatan picking yang masih AKTIF
 * vs sudah TERSELESAIKAN (Resolved) pada banner seluruh kanal pesanan.
 */
export function partitionPickingObstaclesForBanner<
  TShort extends { batchNoSj: string; shortQty: number; item: { sku: string } }
>(
  shortPickAlerts: TShort[] | undefined,
  overPickAlerts: OverPickAlertEntry[] | undefined,
  wrongSkuAlerts: WrongSkuAlertEntry[] | undefined,
  resolutionsMap: PickingObstacleResolutionsMap | undefined
): {
  activeShortAlerts: TShort[];
  activeOverAlerts: OverPickAlertEntry[];
  activeWrongAlerts: WrongSkuAlertEntry[];
  resolvedCount: number;
} {
  const shortList = shortPickAlerts || [];
  const overList = overPickAlerts || [];
  const wrongList = wrongSkuAlerts || [];

  // Agregasi total shortQty per (parentBatch, sku) agar evaluasi qtySnapshot konsisten dengan modal
  const shortQtyByKey = new Map<string, number>();
  for (const al of shortList) {
    const key = buildPickingObstacleKey('short', al.batchNoSj, al.item?.sku);
    shortQtyByKey.set(key, (shortQtyByKey.get(key) || 0) + Math.max(1, Number(al.shortQty) || 1));
  }

  const resolvedShortKeys = new Set<string>();
  const activeShortAlerts: TShort[] = [];
  for (const al of shortList) {
    const key = buildPickingObstacleKey('short', al.batchNoSj, al.item?.sku);
    const totalShort = shortQtyByKey.get(key) || al.shortQty;
    if (isPickingObstacleResolved(resolutionsMap, key, totalShort)) {
      resolvedShortKeys.add(key);
    } else {
      activeShortAlerts.push(al);
    }
  }

  let resolvedOverCount = 0;
  const activeOverAlerts: OverPickAlertEntry[] = [];
  for (const ov of overList) {
    const key = buildPickingObstacleKey('over', ov.invoicePicking || ov.batchNoSj, ov.sku);
    if (isPickingObstacleResolved(resolutionsMap, key, ov.overQty)) {
      resolvedOverCount++;
    } else {
      activeOverAlerts.push(ov);
    }
  }

  let resolvedWrongCount = 0;
  const activeWrongAlerts: WrongSkuAlertEntry[] = [];
  for (const wr of wrongList) {
    const key = buildPickingObstacleKey('wrong', wr.invoicePicking || wr.batchNoSj, wr.sku);
    if (isPickingObstacleResolved(resolutionsMap, key, wr.qty)) {
      resolvedWrongCount++;
    } else {
      activeWrongAlerts.push(wr);
    }
  }

  return {
    activeShortAlerts,
    activeOverAlerts,
    activeWrongAlerts,
    resolvedCount: resolvedShortKeys.size + resolvedOverCount + resolvedWrongCount,
  };
}

// ============================================================================
// TWO-PASS PICKING LOCATION & DELTA STOCK UPDATE ENGINE (ZERO-WASTE EGRESS)
// Pass 1: Saat Import / Load awal -> catat cursor waktu sync (`recordChannelStockSyncTimestamp`)
// Pass 2: Tepat saat klik Cetak / Kirim Tugas Picking (atau tombol Delta Update) ->
//         probe mutasi `log_produk` + `stok_real_fisik.updated_at` khusus SKU batch sejak cursor,
//         lalu HANYA re-fetch `stok_real_fisik` untuk SKU yang benar-benar berubah (0-2 KB).
// ============================================================================

const channelLastStockSyncIsoMap = new Map<string, string>();

export function recordChannelStockSyncTimestamp(channelKey: string, iso?: string): string {
  const cleanKey = String(channelKey || 'default').trim().toLowerCase();
  const stamp = iso || new Date().toISOString();
  channelLastStockSyncIsoMap.set(cleanKey, stamp);
  return stamp;
}

export function getChannelStockSyncTimestamp(channelKey: string): string | null {
  const cleanKey = String(channelKey || 'default').trim().toLowerCase();
  return channelLastStockSyncIsoMap.get(cleanKey) || null;
}

export type StockDeltaChangeType =
  | 'MOVED_LOCATION'
  | 'BECAME_EMPTY'
  | 'RESTOCKED'
  | 'QTY_CHANGED';

export interface StockDeltaChange {
  sku: string;
  prevPrimaryLokasi: string;
  nextPrimaryLokasi: string;
  prevQty: number;
  nextQty: number;
  changeType: StockDeltaChangeType;
}

export interface DeltaStockSyncResult<T extends PickableAvailabilityLike> {
  stockMap: Map<string, T>;
  checkedAtIso: string;
  usedDeltaProbe: boolean;
  mutatedSkuCount: number;
  changes: StockDeltaChange[];
  activeReservations?: Map<string, ActiveSkuReservation>;
}

/**
 * Menjalankan Delta Update Lokasi super-hemat egress khusus untuk SKU dalam batch aktif.
 * - Jika `sinceIso` tersedia (< 18 jam) dan seluruh SKU target sudah ada di `currentStockMap`,
 *   sistem hanya mengecek delta `log_produk` & `stok_real_fisik.updated_at` sejak `sinceIso` (~300–600B),
 *   lalu hanya me-refetch `stok_real_fisik` untuk SKU yang benar-benar bermutasi.
 * - Jika ada SKU baru yang belum ada di `currentStockMap`, hanya SKU yang belum ada + yang bermutasi yg ditarik.
 * - Opsional sekaligus menyegarkan `activeReservations` agar antrean batch baru antar-admin ikut terdeteksi.
 */
export async function deltaSyncLiveStockForSkus<T extends PickableAvailabilityLike>(params: {
  skus: string[];
  currentStockMap: Map<string, T>;
  sinceIso?: string | null;
  channelKey?: string;
  channelId?: PickingChannelId;
  forceFullForSkus?: boolean;
  alsoRefreshReservations?: boolean;
  excludeBatchIds?: string[];
  buildFallbackEntry?: (sku: string) => T;
}): Promise<DeltaStockSyncResult<T>> {
  const {
    skus,
    currentStockMap,
    sinceIso,
    channelKey,
    channelId,
    forceFullForSkus = false,
    alsoRefreshReservations = false,
    excludeBatchIds = [],
    buildFallbackEntry,
  } = params;

  const cleanSkus = Array.from(
    new Set(skus.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))
  );
  const nowIso = new Date().toISOString();

  if (cleanSkus.length === 0) {
    return {
      stockMap: new Map(currentStockMap),
      checkedAtIso: nowIso,
      usedDeltaProbe: true,
      mutatedSkuCount: 0,
      changes: [],
      activeReservations: alsoRefreshReservations ? new Map() : undefined,
    };
  }

  // Tentukan cursor sejak kapan kita cek delta
  const effectiveSinceIso = sinceIso || (channelKey ? getChannelStockSyncTimestamp(channelKey) : null);
  const sinceMs = effectiveSinceIso ? new Date(effectiveSinceIso).getTime() : NaN;
  const maxDeltaWindowMs = 18 * 60 * 60 * 1000;
  const canUseDelta =
    !forceFullForSkus &&
    Boolean(effectiveSinceIso) &&
    Number.isFinite(sinceMs) &&
    Date.now() - sinceMs >= 0 &&
    Date.now() - sinceMs < maxDeltaWindowMs;

  // Mundurkan 15 detik dari sinceIso untuk kompensasi clock-skew antar device/server
  const safeSinceIso = canUseDelta
    ? new Date(Math.max(0, sinceMs - 15_000)).toISOString()
    : null;

  const missingSkus = cleanSkus.filter((s) => !currentStockMap.has(s));
  const trackedSkus = cleanSkus.filter((s) => currentStockMap.has(s));

  const reservationsPromise = alsoRefreshReservations
    ? fetchActivePickingReservationsForSkus(cleanSkus, expandBatchIdsWithBlokF(excludeBatchIds)).catch(
        () => new Map<string, ActiveSkuReservation>()
      )
    : Promise.resolve(undefined);

  let skusToRefetch = new Set<string>(missingSkus);
  let usedDeltaProbe = false;

  if (canUseDelta && safeSinceIso && trackedSkus.length > 0) {
    usedDeltaProbe = true;
    // Probe ringan paralel: log_produk (menangkap #OUT/#IN/ADJ termasuk baris stok 0 yang dihapus)
    // + stok_real_fisik.updated_at (menangkap edit/putaway langsung di tabel stok)
    const CHUNK_SIZE = 60;
    const probeFailedRef = { failed: false };
    for (let i = 0; i < trackedSkus.length; i += CHUNK_SIZE) {
      const chunk = trackedSkus.slice(i, i + CHUNK_SIZE);
      const inClause = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
      const encIn = encodeURIComponent(inClause);
      const encSince = encodeURIComponent(safeSinceIso);

      try {
        const [logDelta, stockDelta] = await Promise.all([
          supabaseFetch<Array<{ sku?: string }>>(
            'log_produk',
            'GET',
            null,
            `select=sku&sku=in.(${encIn})&created_at=gt.${encSince}&limit=500`
          ),
          supabaseFetch<Array<{ sku?: string }>>(
            'stok_real_fisik',
            'GET',
            null,
            `select=sku&sku=in.(${encIn})&updated_at=gt.${encSince}&limit=500`
          ),
        ]);

        if (Array.isArray(logDelta)) {
          for (const row of logDelta) {
            const k = String(row?.sku || '').trim().toUpperCase();
            if (k) skusToRefetch.add(k);
          }
        }
        if (Array.isArray(stockDelta)) {
          for (const row of stockDelta) {
            const k = String(row?.sku || '').trim().toUpperCase();
            if (k) skusToRefetch.add(k);
          }
        }
      } catch (err) {
        console.warn('[DeltaStockSync] Probe gagal, fallback refresh target SKU batch:', err);
        probeFailedRef.failed = true;
        break;
      }
    }

    if (probeFailedRef.failed) {
      usedDeltaProbe = false;
      skusToRefetch = new Set(cleanSkus);
    }
  } else if (!canUseDelta) {
    skusToRefetch = new Set(cleanSkus);
  }

  const nextStockMap = new Map<string, T>(currentStockMap);
  const changes: StockDeltaChange[] = [];
  const refetchList = Array.from(skusToRefetch);

  if (refetchList.length > 0) {
    const freshRows = await fetchStockForSkus(refetchList, { forceRefresh: true }).catch(() => []);
    const bySkuLocs = new Map<string, Array<{ lokasi: string; qty: number; area: string; priority: number }>>();
    for (const row of freshRows) {
      const sku = String(row.sku || '').trim().toUpperCase();
      const lok = String(row.lokasi || '').trim().toUpperCase();
      const qty = Number(row.sisa_stok) || 0;
      if (!sku || !lok || qty <= 0) continue;
      const priority = getPickingPriority(lok, row.area);
      const area = getAreaFromLokasi(lok, row.area);
      if (priority > 4 || area === 'Perbaikan' || area === 'Sortir' || area === 'Anomali') continue;
      if (!bySkuLocs.has(sku)) bySkuLocs.set(sku, []);
      bySkuLocs.get(sku)!.push({ lokasi: lok, qty, area, priority });
    }

    const effectiveChannelId: PickingChannelId =
      channelId || (channelKey === 'manual' ? 'manual_retur' : 'online');

    for (const sku of refetchList) {
      const sortedPool = sortLocationsByChannelStrategy(bySkuLocs.get(sku) || [], effectiveChannelId);
      const locs = sortedPool.primaryLocs.map((l) => ({
        lokasi: l.lokasi,
        qty: l.qty,
        area: l.area,
        priority: l.effectivePriority,
      }));
      const nextWhTotal = locs.reduce((s, l) => s + l.qty, 0);
      const nextPrimary = locs.length > 0 ? locs[0].lokasi : '-';

      const prev = currentStockMap.get(sku);
      const prevPrimary = prev?.primaryLokasi || '-';
      const prevQty = prev?.warehouseTotalQty ?? 0;

      const baseEntry: T =
        prev
          ? {
              ...prev,
              warehouseTotalQty: nextWhTotal,
              primaryLokasi: nextPrimary,
              locations: locs,
            }
          : buildFallbackEntry
            ? {
                ...buildFallbackEntry(sku),
                warehouseTotalQty: nextWhTotal,
                primaryLokasi: nextPrimary,
                locations: locs,
              }
            : ({
                sku,
                warehouseTotalQty: nextWhTotal,
                primaryLokasi: nextPrimary,
                locations: locs,
                storeStocks: [],
              } as unknown as T);

      nextStockMap.set(sku, baseEntry);

      if (prev) {
        const locChanged = prevPrimary !== nextPrimary;
        const qtyChanged = prevQty !== nextWhTotal;
        if (locChanged || qtyChanged) {
          let changeType: StockDeltaChangeType = 'QTY_CHANGED';
          if (prevQty > 0 && nextWhTotal === 0) changeType = 'BECAME_EMPTY';
          else if (prevQty === 0 && nextWhTotal > 0) changeType = 'RESTOCKED';
          else if (locChanged) changeType = 'MOVED_LOCATION';

          changes.push({
            sku,
            prevPrimaryLokasi: prevPrimary,
            nextPrimaryLokasi: nextPrimary,
            prevQty,
            nextQty: nextWhTotal,
            changeType,
          });
        }
      } else if (nextWhTotal > 0 || nextPrimary !== '-') {
        changes.push({
          sku,
          prevPrimaryLokasi: '-',
          nextPrimaryLokasi: nextPrimary,
          prevQty: 0,
          nextQty: nextWhTotal,
          changeType: 'RESTOCKED',
        });
      }
    }
  }

  if (channelKey) {
    recordChannelStockSyncTimestamp(channelKey, nowIso);
  }

  const activeReservations = await reservationsPromise;

  return {
    stockMap: nextStockMap,
    checkedAtIso: nowIso,
    usedDeltaProbe,
    mutatedSkuCount: refetchList.length,
    changes,
    activeReservations,
  };
}

// ============================================================================
// AUTO-TUTUP TUGAS PICKING KADALUARSA (ATURAN 3 KONDISI) & FREEZE HAMBATAN
// Zero Fake #OUT: HANYA mengubah status picking_list -> 'SELESAI' tanpa pernah
// menyisipkan baris palsu ke log_produk maupun memicu Auto-Staging.
// ============================================================================

export const AUTO_CLOSED_PACKED_PICKER_TAG = 'Auto-Selesai (Packing/Kirim)';
export const AUTO_CLOSED_CANCELLED_PICKER_TAG = 'Auto-Batal (Pesanan Batal)';
export const AUTO_CLOSED_STALE_PICKER_TAG = 'Auto-Selesai (Manual #OUT / Lama)';
export const STALE_EXPIRED_PICKING_DAYS = 7;

const TRANSFER_SJ_EXCLUDE_REGEX = /^(RPL|RP2|TRK|TK2|RLK)-/i;

export type PickingAutoCloseReason = 'packed_or_shipped' | 'all_cancelled' | 'stale_manual_out';

export function isAutoClosedPickingTask(pickerName?: string | null): boolean {
  const clean = String(pickerName || '').trim().toLowerCase();
  return (
    clean.startsWith('auto-selesai') ||
    clean.startsWith('auto-batal') ||
    clean === AUTO_CLOSED_PACKED_PICKER_TAG.toLowerCase() ||
    clean === AUTO_CLOSED_CANCELLED_PICKER_TAG.toLowerCase() ||
    clean === AUTO_CLOSED_STALE_PICKER_TAG.toLowerCase()
  );
}

export function getAutoClosedPickingMeta(pickerName?: string | null): {
  isAutoClosed: boolean;
  kind: 'packed_or_shipped' | 'all_cancelled' | 'stale_manual_out' | null;
  badgeLabel: string;
} {
  const clean = String(pickerName || '').trim().toLowerCase();
  if (clean.startsWith('auto-batal')) {
    return {
      isAutoClosed: true,
      kind: 'all_cancelled',
      badgeLabel: 'DIBATALKAN',
    };
  }
  if (clean.startsWith('auto-selesai')) {
    return {
      isAutoClosed: true,
      kind: clean.includes('manual #out') ? 'stale_manual_out' : 'packed_or_shipped',
      badgeLabel: 'SELESAI (MANUAL #OUT)',
    };
  }
  return { isAutoClosed: false, kind: null, badgeLabel: '' };
}

const recentAutoClosedBatchTimestamps = new Map<string, number>();
const AUTO_CLOSE_DEDUP_WINDOW_MS = 30 * 1000;
const SWEEP_ZONE_SUFFIX_REGEX = /-(WH[12]?|BF|KOL|TR|P[1-4]|BLK[A-Z]|STG|AK|AKS|R\d+)$/i;

function normalizeSweepParentCode(noSj?: string | null): string {
  return String(noSj || '').trim().toUpperCase().replace(SWEEP_ZONE_SUFFIX_REGEX, '');
}

/**
 * Menutup otomatis SELURUH baris aktif (`status != SELESAI`) di `picking_list` untuk daftar batch/SJ
 * termasuk seluruh zona pecahan (`<batch_id>`, `<batch_id>-BF`, `<batch_id>-WH2`, dll.).
 *
 * ATURAN KETAT:
 * - DILARANG keras menulis baris `#OUT` ke `log_produk` (ZERO fake #OUT).
 * - DILARANG menimpa `qty_picked` atau memicu Auto-Staging `ONLINE`/`OFFLINE`.
 * - DILARANG menutup SJ transfer/replenish antar gudang (`RPL-/RP2-/TRK-/TK2-/RLK-`).
 * - Dilengkapi dedup 30 detik in-memory agar hemat Supabase egress.
 */
export async function autoClosePickingTasksForBatches(
  batchOrSjCodes: string[],
  reason: PickingAutoCloseReason = 'packed_or_shipped',
  options?: { force?: boolean }
): Promise<{ closedBatchCount: number; closedRowCount: number }> {
  const now = Date.now();
  const force = Boolean(options?.force);

  const uniqueParents = Array.from(
    new Set(
      (batchOrSjCodes || [])
        .map((c) => normalizeSweepParentCode(c))
        .filter((c) => c.length >= 3 && !TRANSFER_SJ_EXCLUDE_REGEX.test(c))
    )
  ).filter((parent) => {
    if (force) return true;
    const lastTs = recentAutoClosedBatchTimestamps.get(parent);
    return !lastTs || now - lastTs > AUTO_CLOSE_DEDUP_WINDOW_MS;
  });

  if (uniqueParents.length === 0) {
    return { closedBatchCount: 0, closedRowCount: 0 };
  }

  for (const parent of uniqueParents) {
    recentAutoClosedBatchTimestamps.set(parent, now);
  }
  if (recentAutoClosedBatchTimestamps.size > 300) {
    for (const [k, ts] of recentAutoClosedBatchTimestamps.entries()) {
      if (now - ts > AUTO_CLOSE_DEDUP_WINDOW_MS * 4) {
        recentAutoClosedBatchTimestamps.delete(k);
      }
    }
  }

  const pickerTag =
    reason === 'all_cancelled'
      ? AUTO_CLOSED_CANCELLED_PICKER_TAG
      : reason === 'stale_manual_out'
      ? AUTO_CLOSED_STALE_PICKER_TAG
      : AUTO_CLOSED_PACKED_PICKER_TAG;

  let closedRowCount = 0;
  const closedParents = new Set<string>();

  try {
    // Cari seluruh baris aktif di picking_list yang no_sj-nya cocok dengan parent atau suffix zona (-BF, -WH2, dst.)
    // Paginasi per 1.000 baris agar batch besar tidak terpotong batas PostgREST.
    const activeRows: Array<{ id: number | string; no_sj: string }> = [];
    const chunkSize = 10;
    const PAGE_SIZE = 1000;
    for (let i = 0; i < uniqueParents.length; i += chunkSize) {
      const chunk = uniqueParents.slice(i, i + chunkSize);
      const orConditions = chunk
        .flatMap((parent) => {
          const safe = parent.replace(/[(),*]/g, '');
          if (!safe) return [];
          return [
            `no_sj.ilike.${encodeURIComponent(safe)}`,
            `no_sj.ilike.${encodeURIComponent(`${safe}-*`)}`,
          ];
        })
        .join(',');
      if (!orConditions) continue;
      for (let page = 0; page < 10; page++) {
        const rows = await supabaseFetch<Array<{ id: number | string; no_sj: string }>>(
          'picking_list',
          'GET',
          null,
          `select=id,no_sj&status=neq.SELESAI&or=(${orConditions})&order=id.asc&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`
        ).catch(() => []);
        if (!Array.isArray(rows) || rows.length === 0) break;
        activeRows.push(...rows);
        if (rows.length < PAGE_SIZE) break;
      }
    }

    if (activeRows.length === 0) {
      return { closedBatchCount: 0, closedRowCount: 0 };
    }

    const eligibleRows = activeRows.filter((r) => !TRANSFER_SJ_EXCLUDE_REGEX.test(String(r.no_sj || '').trim()));
    if (eligibleRows.length === 0) {
      return { closedBatchCount: 0, closedRowCount: 0 };
    }

    const rowIds = Array.from(new Set(eligibleRows.map((r) => r.id).filter(Boolean)));
    for (const r of eligibleRows) {
      closedParents.add(normalizeSweepParentCode(r.no_sj));
    }

    // Batch PATCH per 60 ID (hanya ubah status -> SELESAI & picker_name tag; qty_picked dibiarkan apa adanya)
    const patchChunkSize = 60;
    for (let i = 0; i < rowIds.length; i += patchChunkSize) {
      const idChunk = rowIds.slice(i, i + patchChunkSize);
      await supabaseFetch(
        'picking_list',
        'PATCH',
        { status: 'SELESAI', picker_name: pickerTag },
        `id=in.(${idChunk.join(',')})&status=neq.SELESAI`
      );
      closedRowCount += idChunk.length;
    }

    if (closedRowCount > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('wms_picking_list_updated', {
          detail: { autoClosedBatches: Array.from(closedParents), reason },
        })
      );
      window.dispatchEvent(
        new CustomEvent('picking_list_updated', {
          detail: { autoClosedBatches: Array.from(closedParents), reason },
        })
      );
    }
  } catch (err) {
    console.warn('[PickingAutoClose] Gagal menutup otomatis tugas picking kadaluarsa:', err);
  }

  return { closedBatchCount: closedParents.size, closedRowCount };
}

export interface SweepExpiredPickingResult {
  checkedActiveBatches: number;
  closedPackedBatches: number;
  closedCancelledBatches: number;
  closedStaleBatches: number;
  excludedTransferBatches: number;
  closedRowCount: number;
}

/**
 * Pembersihan ON-DEMAND tugas picking aktif yang status pesanannya sudah kadaluarsa
 * (hanya dipanggil saat user klik tombol "Bersihkan Kadaluarsa" di Tugas Picking — NOL auto-sweep saat mount).
 *
 * Mencakup:
 * - Online Marketplace (`online_orders`, paginasi `batch_id=not.is.null&order=id.desc` anti-timeout 57014)
 * - Manual Shipment & Store (`manual_shipment`, paginasi penuh)
 * - IG Live (`ig_live_orders`)
 * - Retur Barang (`retur_barang`, `RTR-`)
 * - Peminjaman / SPS (`peminjaman`, `SPS-`/`PJM-` — tutup bila seluruh baris sudah `Dipinjam`/`SELESAI`/`Dikembalikan`/`Batal`)
 * - SJ Distribusi (`pengecekan_sj`, `TO.`/`SJ`/`DO-` — tutup bila `selesai`, atau >7 hari & sudah diterima sebagian/tidak ditemukan)
 * - Picking Manual/Keranjang (`PICK-` — tutup bila usia >7 hari sebagai asumsi manual `#OUT`)
 * - Batch Online yatim (tidak ada lagi di `online_orders` & usia >7 hari, hanya bila scan selesai tanpa error)
 * - Mengecualikan mutlak SJ transfer/replenish antar gudang (`RPL-/RP2-/TRK-/TK2-/RLK-`).
 */
export async function sweepExpiredPickingTasksSupabase(options?: {
  staleDays?: number;
}): Promise<SweepExpiredPickingResult> {
  const staleDays = Math.max(1, Number(options?.staleDays) || STALE_EXPIRED_PICKING_DAYS);
  const staleCutoffMs = Date.now() - staleDays * 24 * 60 * 60 * 1000;
  const PAGE_SIZE = 1000;

  // Paginasi penuh `picking_list` aktif (mengatasi batas PostgREST 1.000 baris/request)
  const activeRows: Array<{ id: number | string; no_sj: string; created_at?: string }> = [];
  for (let page = 0; page < 15; page++) {
    const rows = await supabaseFetch<Array<{ id: number | string; no_sj: string; created_at?: string }>>(
      'picking_list',
      'GET',
      null,
      `select=id,no_sj,created_at&status=neq.SELESAI&order=id.asc&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`
    ).catch(() => []);
    if (!Array.isArray(rows) || rows.length === 0) break;
    activeRows.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }

  if (activeRows.length === 0) {
    return {
      checkedActiveBatches: 0,
      closedPackedBatches: 0,
      closedCancelledBatches: 0,
      closedStaleBatches: 0,
      excludedTransferBatches: 0,
      closedRowCount: 0,
    };
  }

  const onlineBatchParents = new Set<string>();
  const manualBatchOrOrderParents = new Set<string>();
  const igLiveBatchParents = new Set<string>();
  const returParents = new Set<string>();
  const peminjamanParents = new Set<string>();
  const toSjParents = new Set<string>();
  const pickCartParents = new Set<string>();
  const excludedTransferParents = new Set<string>();
  const oldestTsByParent = new Map<string, number>();

  for (const r of activeRows) {
    const rawSj = String(r.no_sj || '').trim().toUpperCase();
    const parent = normalizeSweepParentCode(rawSj);
    if (!parent) continue;

    if (TRANSFER_SJ_EXCLUDE_REGEX.test(parent)) {
      excludedTransferParents.add(parent);
      continue;
    }

    const rowTs = r.created_at ? new Date(r.created_at).getTime() : NaN;
    if (Number.isFinite(rowTs)) {
      const prev = oldestTsByParent.get(parent);
      if (prev === undefined || rowTs < prev) {
        oldestTsByParent.set(parent, rowTs);
      }
    }

    if (/^(SHP|TTK|TKT|TIK|WEB|WOO|LZD)-/i.test(parent)) {
      onlineBatchParents.add(parent);
    } else if (/^(MS[A-Z0-9]*|AR|SO|MAN|ALT)-/i.test(parent)) {
      manualBatchOrOrderParents.add(parent);
    } else if (/^IGL-/i.test(parent)) {
      igLiveBatchParents.add(parent);
    } else if (/^RTR-/i.test(parent)) {
      returParents.add(parent);
    } else if (/^(SPS|PJM)-/i.test(parent)) {
      peminjamanParents.add(parent);
    } else if (/^(TO\.|SJ|DO-)/i.test(parent)) {
      toSjParents.add(parent);
    } else if (/^PICK-/i.test(parent)) {
      pickCartParents.add(parent);
    }
  }

  const isStaleParent = (parent: string): boolean => {
    const ts = oldestTsByParent.get(parent);
    return ts !== undefined && ts < staleCutoffMs;
  };

  const packedSet = new Set<string>();
  const cancelledSet = new Set<string>();
  const staleSet = new Set<string>();

  // 1. Cek batch Marketplace Online (Supabase B: online_orders) — paginasi `batch_id=not.is.null` bebas timeout 57014
  if (onlineBatchParents.size > 0) {
    try {
      const { fulfilmentSupabaseFetch } = await import('./onlineFulfilmentService');
      const byBatch = new Map<string, Array<{ wms_status?: string }>>();
      let onlineScanComplete = true;

      for (let page = 0; page < 120; page++) {
        let rows: Array<{ batch_id?: string; wms_status?: string }>;
        try {
          rows = await fulfilmentSupabaseFetch<Array<{ batch_id?: string; wms_status?: string }>>(
            'online_orders',
            'GET',
            null,
            `select=batch_id,wms_status&batch_id=not.is.null&order=id.desc&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`
          );
        } catch (pageErr) {
          console.warn('[SweepExpiredPicking] Paginasi online_orders terhenti di halaman', page, pageErr);
          onlineScanComplete = false;
          break;
        }
        if (!Array.isArray(rows) || rows.length === 0) break;

        for (const row of rows) {
          const p = normalizeSweepParentCode(row.batch_id);
          if (!p || !onlineBatchParents.has(p)) continue;
          let list = byBatch.get(p);
          if (!list) {
            list = [];
            byBatch.set(p, list);
          }
          list.push(row);
        }

        // Berhenti lebih awal begitu seluruh batch aktif sudah ditemukan
        if (byBatch.size >= onlineBatchParents.size || rows.length < PAGE_SIZE) {
          break;
        }
      }

      for (const parent of onlineBatchParents) {
        const list = byBatch.get(parent);
        if (!list || list.length === 0) {
          if (onlineScanComplete && isStaleParent(parent)) {
            staleSet.add(parent);
          }
          continue;
        }
        const hasAnyPackedOrShipped = list.some((o) => {
          const st = String(o.wms_status || '').toLowerCase();
          return (
            st === 'packed' ||
            st === 'ready_pickup' ||
            st === 'ready_to_ship' ||
            st === 'handed_over' ||
            st === 'shipped' ||
            st === 'completed' ||
            st === 'done' ||
            st === 'selesai' ||
            st === 'dikirim'
          );
        });
        if (hasAnyPackedOrShipped) {
          packedSet.add(parent);
          continue;
        }
        const allCancelledOrReturned = list.every((o) => {
          const st = String(o.wms_status || '').toLowerCase();
          return (
            st === 'cancelled' ||
            st === 'canceled' ||
            st === 'returned' ||
            st === 'return' ||
            st === 'failed_delivery' ||
            st === 'batal' ||
            st === 'pengembalian'
          );
        });
        if (allCancelledOrReturned) {
          cancelledSet.add(parent);
        }
      }
    } catch (err) {
      console.warn('[SweepExpiredPicking] Gagal cek online_orders:', err);
    }
  }

  // 2. Cek batch/order Manual Shipment & Store (Supabase A: manual_shipment) — paginasi penuh
  if (manualBatchOrOrderParents.size > 0) {
    try {
      const byParent = new Map<
        string,
        Array<{ status: string; isPackedOrShipped: boolean; isCancelled: boolean }>
      >();
      for (let page = 0; page < 10; page++) {
        const rows = await supabaseFetch<
          Array<{ no_pesanan?: string; status?: string; notes_paket?: string }>
        >(
          'manual_shipment',
          'GET',
          null,
          `select=no_pesanan,status,notes_paket&order=id.desc&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`
        ).catch(() => []);
        if (!Array.isArray(rows) || rows.length === 0) break;

        for (const row of rows) {
          const noPesanan = String(row.no_pesanan || '').trim().toUpperCase();
          const notes = String(row.notes_paket || '');
          const st = String(row.status || '').toLowerCase().trim();
          let batchId = '';
          const metaIdx = notes.indexOf('[STORE_METADATA]:');
          let isPackedMeta = false;
          if (metaIdx >= 0) {
            try {
              const parsed = JSON.parse(notes.slice(metaIdx + '[STORE_METADATA]:'.length).trim());
              if (parsed?.batch_id) batchId = normalizeSweepParentCode(parsed.batch_id);
              if (parsed?.is_packed || parsed?.packed_at) isPackedMeta = true;
            } catch {}
          }
          const isPackedOrShipped =
            isPackedMeta ||
            st === 'dikirim' ||
            st === 'selesai' ||
            notes.includes('[SERAH_KURIR:');
          const isCancelled = st === 'batal';

          const keys = [batchId, normalizeSweepParentCode(noPesanan)].filter(
            (k) => k && manualBatchOrOrderParents.has(k)
          );
          for (const k of keys) {
            let list = byParent.get(k);
            if (!list) {
              list = [];
              byParent.set(k, list);
            }
            list.push({ status: st, isPackedOrShipped, isCancelled });
          }
        }
        if (rows.length < PAGE_SIZE) break;
      }

      for (const [parent, list] of byParent.entries()) {
        if (list.length === 0) continue;
        if (list.some((o) => o.isPackedOrShipped)) {
          packedSet.add(parent);
        } else if (list.every((o) => o.isCancelled)) {
          cancelledSet.add(parent);
        }
      }
    } catch (err) {
      console.warn('[SweepExpiredPicking] Gagal cek manual_shipment:', err);
    }
  }

  // 3. Cek batch IG Live (Supabase A: ig_live_orders)
  if (igLiveBatchParents.size > 0) {
    try {
      const igArr = Array.from(igLiveBatchParents);
      const byBatch = new Map<string, Array<{ status?: string }>>();
      for (let i = 0; i < igArr.length; i += 40) {
        const chunk = igArr.slice(i, i + 40);
        const inClause = chunk.map((b) => `"${b.replace(/"/g, '')}"`).join(',');
        const rows = await supabaseFetch<Array<{ batch_id?: string; status?: string }>>(
          'ig_live_orders',
          'GET',
          null,
          `select=batch_id,status&batch_id=in.(${encodeURIComponent(inClause)})&limit=${PAGE_SIZE}`
        ).catch(() => []);
        for (const row of Array.isArray(rows) ? rows : []) {
          const p = normalizeSweepParentCode(row.batch_id);
          if (!p) continue;
          let list = byBatch.get(p);
          if (!list) {
            list = [];
            byBatch.set(p, list);
          }
          list.push(row);
        }
      }
      for (const [parent, list] of byBatch.entries()) {
        if (list.length === 0) continue;
        if (
          list.some((o) => {
            const st = String(o.status || '').toLowerCase();
            return st === 'dikirim' || st === 'selesai' || st === 'packed' || st === 'ready_pickup';
          })
        ) {
          packedSet.add(parent);
        } else if (
          list.every((o) => {
            const st = String(o.status || '').toLowerCase();
            return st === 'batal' || st === 'cancelled';
          })
        ) {
          cancelledSet.add(parent);
        }
      }
    } catch (err) {
      console.warn('[SweepExpiredPicking] Gagal cek ig_live_orders:', err);
    }
  }

  // 4. Cek Retur Barang (`retur_barang`, RTR-)
  if (returParents.size > 0) {
    try {
      const arr = Array.from(returParents);
      for (let i = 0; i < arr.length; i += 40) {
        const chunk = arr.slice(i, i + 40);
        const inClause = chunk.map((b) => `"${b.replace(/"/g, '')}"`).join(',');
        const rows = await supabaseFetch<Array<{ no_retur?: string; status?: string }>>(
          'retur_barang',
          'GET',
          null,
          `select=no_retur,status&no_retur=in.(${encodeURIComponent(inClause)})&limit=200`
        ).catch(() => []);
        for (const row of Array.isArray(rows) ? rows : []) {
          const p = normalizeSweepParentCode(row.no_retur);
          if (!p || !returParents.has(p)) continue;
          const st = String(row.status || '').toLowerCase().trim();
          if (st === 'dikirim' || st === 'selesai') packedSet.add(p);
          else if (st === 'batal' || st === 'cancelled') cancelledSet.add(p);
        }
      }
    } catch (err) {
      console.warn('[SweepExpiredPicking] Gagal cek retur_barang:', err);
    }
  }

  // 5. Cek Peminjaman / SPS (`peminjaman`, SPS-/PJM-)
  if (peminjamanParents.size > 0) {
    try {
      const byPjm = new Map<string, string[]>();
      for (let page = 0; page < 10; page++) {
        const rows = await supabaseFetch<Array<{ no_peminjaman?: string; status?: string }>>(
          'peminjaman',
          'GET',
          null,
          `select=no_peminjaman,status&order=id.asc&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`
        ).catch(() => []);
        if (!Array.isArray(rows) || rows.length === 0) break;
        for (const row of rows) {
          const p = normalizeSweepParentCode(row.no_peminjaman);
          if (!p || !peminjamanParents.has(p)) continue;
          let list = byPjm.get(p);
          if (!list) {
            list = [];
            byPjm.set(p, list);
          }
          list.push(String(row.status || '').toLowerCase().trim());
        }
        if (rows.length < PAGE_SIZE) break;
      }
      for (const [parent, statuses] of byPjm.entries()) {
        if (statuses.length === 0) continue;
        const allCancelled = statuses.every((st) => st === 'batal' || st === 'dibatalkan' || st === 'cancelled');
        const allDoneOrOut = statuses.every(
          (st) =>
            st === 'dipinjam' ||
            st === 'selesai' ||
            st === 'dikembalikan' ||
            st === 'kembali' ||
            st === 'batal' ||
            st === 'dibatalkan' ||
            st === 'cancelled'
        );
        if (allCancelled) cancelledSet.add(parent);
        else if (allDoneOrOut) packedSet.add(parent);
      }
    } catch (err) {
      console.warn('[SweepExpiredPicking] Gagal cek peminjaman:', err);
    }
  }

  // 6. Cek SJ Distribusi (`pengecekan_sj`, TO./SJ/DO-)
  if (toSjParents.size > 0) {
    try {
      const arr = Array.from(toSjParents);
      const bySj = new Map<string, { status: string; totalQtyTerima: number }>();
      let toScanComplete = true;
      for (let i = 0; i < arr.length; i += 40) {
        const chunk = arr.slice(i, i + 40);
        const inClause = chunk.map((b) => `"${b.replace(/"/g, '')}"`).join(',');
        let rows: Array<{ no_sj?: string; status?: string; total_qty_terima?: number }>;
        try {
          rows = await supabaseFetch<Array<{ no_sj?: string; status?: string; total_qty_terima?: number }>>(
            'pengecekan_sj',
            'GET',
            null,
            `select=no_sj,status,total_qty_terima&no_sj=in.(${encodeURIComponent(inClause)})&limit=200`
          );
        } catch (err) {
          console.warn('[SweepExpiredPicking] Gagal cek chunk pengecekan_sj:', err);
          toScanComplete = false;
          break;
        }
        for (const row of Array.isArray(rows) ? rows : []) {
          const p = normalizeSweepParentCode(row.no_sj);
          if (!p) continue;
          bySj.set(p, {
            status: String(row.status || '').toLowerCase().trim(),
            totalQtyTerima: Number(row.total_qty_terima) || 0,
          });
        }
      }
      for (const parent of toSjParents) {
        const hit = bySj.get(parent);
        if (hit?.status === 'selesai') {
          packedSet.add(parent);
        } else if (toScanComplete && isStaleParent(parent) && (!hit || hit.totalQtyTerima > 0)) {
          staleSet.add(parent);
        }
      }
    } catch (err) {
      console.warn('[SweepExpiredPicking] Gagal cek pengecekan_sj:', err);
    }
  }

  // 7. Picking Manual/Keranjang (`PICK-`) — tutup otomatis bila usia > staleDays
  for (const parent of pickCartParents) {
    if (isStaleParent(parent)) {
      staleSet.add(parent);
    }
  }

  // Deduplikasi prioritas: packed > cancelled > stale
  const packedToClose = Array.from(packedSet);
  const cancelledToClose = Array.from(cancelledSet).filter((p) => !packedSet.has(p));
  const staleToClose = Array.from(staleSet).filter((p) => !packedSet.has(p) && !cancelledSet.has(p));

  const [packedRes, cancelledRes, staleRes] = await Promise.all([
    packedToClose.length > 0
      ? autoClosePickingTasksForBatches(packedToClose, 'packed_or_shipped', { force: true })
      : Promise.resolve({ closedBatchCount: 0, closedRowCount: 0 }),
    cancelledToClose.length > 0
      ? autoClosePickingTasksForBatches(cancelledToClose, 'all_cancelled', { force: true })
      : Promise.resolve({ closedBatchCount: 0, closedRowCount: 0 }),
    staleToClose.length > 0
      ? autoClosePickingTasksForBatches(staleToClose, 'stale_manual_out', { force: true })
      : Promise.resolve({ closedBatchCount: 0, closedRowCount: 0 }),
  ]);

  return {
    checkedActiveBatches:
      onlineBatchParents.size +
      manualBatchOrOrderParents.size +
      igLiveBatchParents.size +
      returParents.size +
      peminjamanParents.size +
      toSjParents.size +
      pickCartParents.size,
    closedPackedBatches: packedRes.closedBatchCount,
    closedCancelledBatches: cancelledRes.closedBatchCount,
    closedStaleBatches: staleRes.closedBatchCount,
    excludedTransferBatches: excludedTransferParents.size,
    closedRowCount:
      packedRes.closedRowCount + cancelledRes.closedRowCount + staleRes.closedRowCount,
  };
}



