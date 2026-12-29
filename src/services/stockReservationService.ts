import type { LogProdukItem } from '../types';
import {
  getAreaFromLokasi,
  getPickingPriority,
  getMemoryStokFisikCache,
  insertLogProduk,
  normalizeLokasi,
  supabaseFetch,
} from './supabase';
import {
  loadLocalRackCapacityConfig,
  resolveWarehouseIdForLocation,
  type PickingChannelId,
  type RackCapacityConfig,
} from './rackCapacityService';
import {
  inferPickingChannelFromCode,
  sortLocationsByChannelStrategy,
  type WarehousePickingPriorityMode,
} from '../utils/pickingAllocationEngine';

export type StagingLocationCode = 'ONLINE' | 'OFFLINE';

export interface BinReservationHolder {
  no_sj: string;
  qty: number;
  status: string;
  tujuan?: string;
  created_at?: string;
}

export interface BinReservationEntry {
  totalQty: number;
  holders: BinReservationHolder[];
}

export interface BinReservationSummary {
  /** Key: `${SKU}__${LOKASI}` */
  bySkuLoc: Map<string, BinReservationEntry>;
  /** Total reserved qty per SKU across all racks */
  bySkuTotal: Map<string, number>;
  /** Reservations whose lokasi was empty/comma/unscoped */
  unscopedBySku: Map<string, BinReservationEntry>;
  ttlHours: number;
  fetchedAt: number;
}

const BIN_RESERVATIONS_SWR_MS = 30_000;
let cachedBinReservations: BinReservationSummary | null = null;
let inflightBinReservationsPromise: Promise<BinReservationSummary> | null = null;

export function invalidateBinReservationsCache(): void {
  cachedBinReservations = null;
}

export function buildSkuLocReservationKey(sku: string, lokasi: string): string {
  const rawLok = String(lokasi || '').trim().toUpperCase();
  const normLok = rawLok && !rawLok.includes(',') ? normalizeLokasi(rawLok) || rawLok : rawLok;
  return `${String(sku || '').trim().toUpperCase()}__${normLok}`;
}

/**
 * Fetch active bin-level reservations (`Dipesan`) across ALL active picking queues (`status != SELESAI`)
 * applying Layer 1 (status release), Layer 2 (TTL expiration default 24h), and SWR 30s cache.
 */
export async function fetchActiveBinReservations(
  ttlHoursOverride?: number,
  options?: { forceRefresh?: boolean }
): Promise<BinReservationSummary> {
  const cfg = loadLocalRackCapacityConfig();
  const ttlHours = Math.max(
    1,
    Math.min(168, Number(ttlHoursOverride ?? cfg.reservationTtlHours) || 24)
  );
  const forceRefresh = Boolean(options?.forceRefresh);
  const now = Date.now();

  if (
    !forceRefresh &&
    cachedBinReservations &&
    cachedBinReservations.ttlHours === ttlHours &&
    now - cachedBinReservations.fetchedAt < BIN_RESERVATIONS_SWR_MS
  ) {
    return cachedBinReservations;
  }

  if (!forceRefresh && inflightBinReservationsPromise) {
    return inflightBinReservationsPromise;
  }

  const run = (async (): Promise<BinReservationSummary> => {
    const bySkuLoc = new Map<string, BinReservationEntry>();
    const bySkuTotal = new Map<string, number>();
    const unscopedBySku = new Map<string, BinReservationEntry>();

    const cutoffMs = Date.now() - ttlHours * 60 * 60 * 1000;
    const cutoffIso = new Date(cutoffMs).toISOString();

    try {
      const rows = await supabaseFetch<
        Array<{
          id?: number | string;
          no_sj?: string;
          sku?: string;
          qty_req?: number;
          qty_picked?: number;
          lokasi?: string;
          status?: string;
          tujuan?: string;
          created_at?: string;
        }>
      >(
        'picking_list',
        'GET',
        null,
        `select=id,no_sj,sku,qty_req,qty_picked,lokasi,status,tujuan,created_at&status=neq.SELESAI&created_at=gte.${encodeURIComponent(
          cutoffIso
        )}&order=created_at.desc&limit=1000`
      );

      for (const r of Array.isArray(rows) ? rows : []) {
        const sku = String(r.sku || '').trim().toUpperCase();
        const noSj = String(r.no_sj || '').trim().toUpperCase();
        const st = String(r.status || 'PENDING').trim().toUpperCase();
        if (!sku || !noSj) continue;
        // Layer 1: Ignore completed / empty-mark rows
        if (st === 'SELESAI' || st === 'KOSONG' || st === 'BATAL') continue;

        // Layer 2: Strict TTL cutoff check
        if (r.created_at) {
          const ts = new Date(r.created_at).getTime();
          if (Number.isFinite(ts) && ts < cutoffMs) continue;
        }

        const remaining = Math.max(0, (Number(r.qty_req) || 0) - (Number(r.qty_picked) || 0));
        if (remaining <= 0) continue;

        bySkuTotal.set(sku, (bySkuTotal.get(sku) || 0) + remaining);

        const rawLok = String(r.lokasi || '').trim().toUpperCase();
        const normLok = rawLok && !rawLok.includes(',') ? normalizeLokasi(rawLok) || rawLok : rawLok;
        const area = normLok ? getAreaFromLokasi(normLok) : 'Anomali';
        const isValidSingleRack =
          Boolean(normLok) &&
          !normLok.includes(',') &&
          normLok !== '-' &&
          area !== 'Staging' &&
          area !== 'Anomali';

        const holder: BinReservationHolder = {
          no_sj: noSj,
          qty: remaining,
          status: st,
          tujuan: r.tujuan,
          created_at: r.created_at,
        };

        const targetMap = isValidSingleRack ? bySkuLoc : unscopedBySku;
        const mapKey = isValidSingleRack ? buildSkuLocReservationKey(sku, normLok) : sku;
        let entry = targetMap.get(mapKey);
        if (!entry) {
          entry = { totalQty: 0, holders: [] };
          targetMap.set(mapKey, entry);
        }
        entry.totalQty += remaining;
        const existingHolder = entry.holders.find((h) => h.no_sj === noSj);
        if (existingHolder) {
          existingHolder.qty += remaining;
        } else {
          entry.holders.push(holder);
        }
      }
    } catch (err) {
      console.warn('[ATP] Gagal memuat antrean Dipesan (fail-safe):', err);
    }

    const summary: BinReservationSummary = {
      bySkuLoc,
      bySkuTotal,
      unscopedBySku,
      ttlHours,
      fetchedAt: Date.now(),
    };
    cachedBinReservations = summary;
    return summary;
  })();

  inflightBinReservationsPromise = run;
  try {
    return await run;
  } finally {
    if (inflightBinReservationsPromise === run) {
      inflightBinReservationsPromise = null;
    }
  }
}

/**
 * Layer 3 Anti-Stok-Nyangkut: 1-Click `Lepas Kunci` for Admin / Warehouse.
 * Marks active `picking_list` hold rows for the given SJ + SKU (+ optional lokasi) as SELESAI
 * without altering `log_produk` (safe even when operator did manual `#OUT` without `[invoice_picking]`).
 */
export async function releaseBinReservationLock(params: {
  noSj: string;
  sku: string;
  lokasi?: string;
  actor: string;
}): Promise<boolean> {
  const noSj = String(params.noSj || '').trim().toUpperCase();
  const sku = String(params.sku || '').trim().toUpperCase();
  const actor = String(params.actor || 'Admin').trim();
  if (!noSj || !sku) return false;

  try {
    let cond = `no_sj=eq.${encodeURIComponent(noSj)}&sku=eq.${encodeURIComponent(sku)}&status=neq.SELESAI`;
    const cleanLok = String(params.lokasi || '').trim().toUpperCase();
    if (cleanLok && cleanLok !== '-') {
      const normLok = normalizeLokasi(cleanLok) || cleanLok;
      const variants = new Set<string>([cleanLok, normLok]);
      if (normLok === 'TIKTOK') {
        variants.add('TIK TOK');
        variants.add('TIK-TOK');
      } else if (normLok === 'IGLIVE') {
        variants.add('IG LIVE');
        variants.add('IG-LIVE');
      }
      if (variants.size > 1) {
        const inClause = Array.from(variants)
          .map((v) => `"${v.replace(/"/g, '""')}"`)
          .join(',');
        cond += `&lokasi=in.(${encodeURIComponent(inClause)})`;
      } else {
        cond += `&lokasi=ilike.${encodeURIComponent(cleanLok)}`;
      }
    }
    await supabaseFetch(
      'picking_list',
      'PATCH',
      {
        status: 'SELESAI',
        catatan: `[LEPAS KUNCI ATP oleh ${actor}]`,
      },
      cond
    );
  } catch {
    try {
      const fallbackCond = `no_sj=eq.${encodeURIComponent(noSj)}&sku=eq.${encodeURIComponent(sku)}&status=neq.SELESAI`;
      await supabaseFetch('picking_list', 'PATCH', { status: 'SELESAI' }, fallbackCond);
    } catch (err) {
      console.warn('[ATP] Gagal melepas kunci Dipesan:', err);
      return false;
    }
  }

  invalidateBinReservationsCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('wms_picking_list_updated'));
  }
  return true;
}

/**
 * 1-Click `Lepas Kunci 1 SJ Penuh`: Membebaskan semua kunci `Dipesan` aktif (status != SELESAI)
 * untuk seluruh SKU dalam satu `no_sj` tanpa menghapus histori `log_produk`.
 */
export async function releaseFullSjReservationLock(params: {
  noSj: string;
  actor: string;
}): Promise<boolean> {
  const noSj = String(params.noSj || '').trim().toUpperCase();
  const actor = String(params.actor || 'Admin').trim();
  if (!noSj) return false;

  const cond = `no_sj=eq.${encodeURIComponent(noSj)}&status=neq.SELESAI`;
  try {
    await supabaseFetch(
      'picking_list',
      'PATCH',
      {
        status: 'SELESAI',
        catatan: `[LEPAS KUNCI 1 SJ PENUH oleh ${actor}]`,
      },
      cond
    );
  } catch {
    try {
      await supabaseFetch('picking_list', 'PATCH', { status: 'SELESAI' }, cond);
    } catch (err) {
      console.warn('[ATP] Gagal melepas kunci 1 SJ penuh:', err);
      return false;
    }
  }

  invalidateBinReservationsCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('wms_picking_list_updated'));
  }
  return true;
}

export type ReprintLocationMode = 'locked' | 'regenerate';

export interface LockedPickingRow {
  no_sj: string;
  sku: string;
  nama_produk: string;
  lokasi: string;
  qty_req: number;
  qty_picked: number;
  status: string;
  invoice_picking: string;
}

export interface LockedPickingSjSummary {
  baseNoSj: string;
  rows: LockedPickingRow[];
  invoicePicking: string;
  hasAnyPickedOrDone: boolean;
  canRegenerate: boolean;
  bySku: Map<
    string,
    Array<{
      no_sj: string;
      lokasi: string;
      qty_req: number;
      qty_picked: number;
      status: string;
      invoice_picking: string;
    }>
  >;
}

/**
 * Ambil lokasi terkunci aktual dari `picking_list` untuk daftar `no_sj` (+ varian split gedung -WH2 / -BF)
 * dalam 1 query ringan agar Cetak Ulang Picking List A4 100% sinkron dengan status `Dipesan`.
 */
export async function fetchLockedPickingLocationsForSjs(
  noSjs: string[]
): Promise<Map<string, LockedPickingSjSummary>> {
  const result = new Map<string, LockedPickingSjSummary>();
  const rawBaseList = Array.from(
    new Set((noSjs || []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))
  );
  if (rawBaseList.length === 0) return result;

  const cfg = loadLocalRackCapacityConfig();
  const customSuffixes = (cfg.buildings || [])
    .filter((b) => b.id !== 'gudang_1')
    .map((b) =>
      b.id === 'gudang_2_blok_f'
        ? '-BF'
        : b.id === 'gudang_3_wh_new'
          ? '-WH2'
          : `-${b.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}`
    );
  const allSuffixes = Array.from(new Set(['-BF', '-WH2', '-WH1', ...customSuffixes]));

  const stripKnownSuffix = (sj: string): string => {
    const clean = sj.trim().toUpperCase();
    for (const sfx of allSuffixes) {
      if (clean.endsWith(sfx)) return clean.slice(0, -sfx.length);
    }
    return clean;
  };

  const baseSet = new Set<string>();
  const queryTokens = new Set<string>();
  for (const sj of rawBaseList) {
    const base = stripKnownSuffix(sj);
    baseSet.add(sj);
    baseSet.add(base);
    queryTokens.add(sj);
    queryTokens.add(base);
    for (const sfx of allSuffixes) {
      queryTokens.add(`${base}${sfx}`);
    }
  }

  try {
    const inValues = Array.from(queryTokens)
      .slice(0, 200)
      .map((t) => `"${t.replace(/"/g, '')}"`)
      .join(',');
    const rows = await supabaseFetch<
      Array<{
        no_sj?: string;
        sku?: string;
        nama_produk?: string;
        lokasi?: string;
        qty_req?: number;
        qty_picked?: number;
        status?: string;
        invoice_picking?: string;
      }>
    >(
      'picking_list',
      'GET',
      null,
      `select=no_sj,sku,nama_produk,lokasi,qty_req,qty_picked,status,invoice_picking&no_sj=in.(${encodeURIComponent(
        inValues
      )})&limit=5000`
    );

    const grouped = new Map<string, LockedPickingRow[]>();
    for (const r of Array.isArray(rows) ? rows : []) {
      const rowNoSj = String(r.no_sj || '').trim().toUpperCase();
      const sku = String(r.sku || '').trim().toUpperCase();
      if (!rowNoSj || !sku) continue;
      const baseKey = baseSet.has(rowNoSj) ? rowNoSj : stripKnownSuffix(rowNoSj);
      const targets = new Set<string>([baseKey, stripKnownSuffix(rowNoSj)]);
      for (const targetKey of targets) {
        if (!baseSet.has(targetKey)) continue;
        let list = grouped.get(targetKey);
        if (!list) {
          list = [];
          grouped.set(targetKey, list);
        }
        list.push({
          no_sj: rowNoSj,
          sku,
          nama_produk: String(r.nama_produk || sku).trim(),
          lokasi: String(r.lokasi || '-').trim().toUpperCase() || '-',
          qty_req: Math.max(1, Number(r.qty_req) || 1),
          qty_picked: Math.max(0, Number(r.qty_picked) || 0),
          status: String(r.status || 'PENDING').trim().toUpperCase() || 'PENDING',
          invoice_picking: String(r.invoice_picking || '').trim().toUpperCase(),
        });
      }
    }

    for (const [baseNoSj, sjRows] of grouped.entries()) {
      const validInv =
        sjRows.find((r) => /^WA[A-Z0-9]{6,24}$/i.test(r.invoice_picking))?.invoice_picking ||
        sjRows.find((r) => r.invoice_picking)?.invoice_picking ||
        '';
      const hasAnyPickedOrDone = sjRows.some(
        (r) =>
          r.qty_picked > 0 ||
          r.status === 'SELESAI' ||
          r.status === 'PICKING' ||
          r.status === 'SEDANG PICKING'
      );
      const bySku = new Map<
        string,
        Array<{
          no_sj: string;
          lokasi: string;
          qty_req: number;
          qty_picked: number;
          status: string;
          invoice_picking: string;
        }>
      >();
      for (const r of sjRows) {
        let arr = bySku.get(r.sku);
        if (!arr) {
          arr = [];
          bySku.set(r.sku, arr);
        }
        arr.push({
          no_sj: r.no_sj,
          lokasi: r.lokasi,
          qty_req: r.qty_req,
          qty_picked: r.qty_picked,
          status: r.status,
          invoice_picking: r.invoice_picking,
        });
      }
      result.set(baseNoSj, {
        baseNoSj,
        rows: sjRows,
        invoicePicking: validInv,
        hasAnyPickedOrDone,
        canRegenerate: sjRows.length === 0 || !hasAnyPickedOrDone,
        bySku,
      });
    }
  } catch (err) {
    console.warn('[PickingLock] Gagal memuat lokasi terkunci SJ untuk cetak ulang:', err);
  }

  return result;
}

export interface LockedAvailabilityMapEntry {
  sku: string;
  warehouseTotalQty: number;
  primaryLokasi: string;
  locations: Array<{ lokasi: string; qty: number; area: string; priority: number }>;
  storeStocks: Array<{ store: string; qty: number }>;
}

/**
 * Konversi baris `picking_list` terkunci menjadi `Map<SKU, LockedAvailabilityMapEntry>`
 * agar Cetak Ulang Manual Shipment & IG Live SJ Picking A4 memakai lokasi terkunci persis (`Dipesan`).
 */
export function buildLockedAvailabilityMapFromPickingRows<
  T extends { storeStocks?: Array<{ store: string; qty: number }> }
>(
  rows: Array<{ sku: string; lokasi: string; qty_req: number }>,
  fallbackMap?: Map<string, T>,
  channelId: PickingChannelId = 'online'
): Map<string, LockedAvailabilityMapEntry> {
  const bySku = new Map<string, Array<{ lokasi: string; qty: number }>>();
  for (const r of rows || []) {
    const sku = String(r.sku || '').trim().toUpperCase();
    const lok = String(r.lokasi || '-').trim().toUpperCase() || '-';
    if (!sku) continue;
    let list = bySku.get(sku);
    if (!list) {
      list = [];
      bySku.set(sku, list);
    }
    const existing = list.find((l) => l.lokasi === lok);
    const qty = Math.max(1, Number(r.qty_req) || 1);
    if (existing) existing.qty += qty;
    else list.push({ lokasi: lok, qty });
  }

  const out = new Map<string, LockedAvailabilityMapEntry>();
  bySku.forEach((locs, sku) => {
    const rawValidLocs = locs
      .filter((l) => l.lokasi !== '-' && l.lokasi !== 'KOSONG')
      .map((l) => {
        const area = getAreaFromLokasi(l.lokasi);
        return {
          lokasi: l.lokasi,
          qty: l.qty,
          area,
          priority: getPickingPriority(l.lokasi, area),
        };
      });
    const sortedPool = sortLocationsByChannelStrategy(rawValidLocs, channelId);
    const seenLoc = new Set(sortedPool.primaryLocs.map((l) => l.lokasi));
    const validLocs = [
      ...sortedPool.primaryLocs.map((l) => ({
        lokasi: l.lokasi,
        qty: l.qty,
        area: l.area,
        priority: l.effectivePriority,
      })),
      ...rawValidLocs
        .filter((l) => !seenLoc.has(l.lokasi))
        .sort((a, b) => a.priority - b.priority || a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true })),
    ];

    const fallback = fallbackMap?.get(sku);
    out.set(sku, {
      sku,
      warehouseTotalQty: validLocs.reduce((s, l) => s + l.qty, 0),
      primaryLokasi: validLocs[0]?.lokasi || '-',
      locations: validLocs,
      storeStocks: fallback?.storeStocks || [],
    });
  });

  if (fallbackMap) {
    fallbackMap.forEach((val, sku) => {
      if (!out.has(sku)) {
        const v = val as unknown as LockedAvailabilityMapEntry;
        out.set(sku, {
          sku,
          warehouseTotalQty: v.warehouseTotalQty ?? 0,
          primaryLokasi: v.primaryLokasi || '-',
          locations: Array.isArray(v.locations) ? v.locations : [],
          storeStocks: Array.isArray(v.storeStocks) ? v.storeStocks : [],
        });
      }
    });
  }

  return out;
}

/**
 * Determine whether a completed picking SJ should auto-transfer picked qty to Staging `ONLINE` or `OFFLINE`.
 * Peminjaman (`PJM-`, `SPS-`) returns `null` (waits for simple manual `#IN` at Studio/LIVE).
 */
export function resolveStagingTargetForPicking(
  noSj?: string | null,
  tujuan?: string | null
): StagingLocationCode | null {
  const sj = String(noSj || '').trim().toUpperCase();
  const tj = String(tujuan || '').trim().toUpperCase();
  if (!sj && !tj) return null;

  // Peminjaman / Endorsement & Transfer Antar Gudang (RPL-/RP2-/TRK-/TK2-/RLK-) stay simple: no auto staging IN
  if (
    sj.startsWith('PJM') ||
    sj.startsWith('SPS') ||
    /^(RPL|RP2|TRK|TK2|RLK)-/.test(sj) ||
    tj.includes('PEMINJAMAN') ||
    tj.includes('STUDIO') ||
    tj.includes('ENDORSE') ||
    tj.includes('REPLENISH') ||
    tj.includes('TARIK WH') ||
    tj.includes('TARIK RAK') ||
    tj.includes('RELOKASI RAK')
  ) {
    return null;
  }

  // Offline / Store Surat Jalan / Refill Store / Bazaar -> OFFLINE
  if (
    sj.startsWith('SJ') ||
    sj.startsWith('DST') ||
    sj.startsWith('DO-') ||
    sj.startsWith('TO.') ||
    tj.includes('REFILL') ||
    tj.includes('BAZAAR') ||
    tj.includes('EVENT') ||
    tj.includes('DISTRIBUSI') ||
    (tj.includes('STORE') && !sj.startsWith('MS') && !sj.startsWith('SHP') && !sj.startsWith('TTK'))
  ) {
    return 'OFFLINE';
  }

  // Online / Marketplace / Manual Shipment / Alter / Retur -> ONLINE
  if (
    sj.startsWith('SHP') ||
    sj.startsWith('TTK') ||
    sj.startsWith('TKT') ||
    sj.startsWith('TIK') ||
    sj.startsWith('WEB') ||
    sj.startsWith('WOO') ||
    sj.startsWith('IGL') ||
    sj.startsWith('MS') ||
    sj.startsWith('AR') ||
    sj.startsWith('RTR') ||
    sj.startsWith('ORD') ||
    sj.startsWith('BATCH') ||
    tj.includes('SHOPEE') ||
    tj.includes('TIKTOK') ||
    tj.includes('WEBSITE') ||
    tj.includes('WOOCOMMERCE') ||
    tj.includes('MARKETPLACE') ||
    tj.includes('ONLINE') ||
    tj.includes('MANUAL') ||
    tj.includes('RETUR')
  ) {
    return 'ONLINE';
  }

  return null;
}

/**
 * Step 2A (Pick -> Staging):
 * Immediately after picker `#OUT` completes a picking list, auto-IN the picked items to `ONLINE` or `OFFLINE`.
 * Protected by Master Kill-Switch (`enableAutoStagingTransfer`) and `invoice=eq.STAGE-IN-...` idempotency.
 */
export async function triggerAutoStagingInForPicking(params: {
  noSj: string;
  invoicePicking?: string;
  tujuan?: string;
  operator: string;
  items: Array<{ sku: string; nama_produk?: string; size?: string; qty: number; sourceLokasi?: string }>;
}): Promise<{ executed: boolean; stagingLoc: StagingLocationCode | null; insertedCount: number }> {
  const cfg = loadLocalRackCapacityConfig();
  if (cfg.enableAutoStagingTransfer === false) {
    return { executed: false, stagingLoc: null, insertedCount: 0 };
  }

  const stagingLoc = resolveStagingTargetForPicking(params.noSj, params.tujuan);
  if (!stagingLoc) {
    return { executed: false, stagingLoc: null, insertedCount: 0 };
  }

  const cleanRef = String(params.invoicePicking || params.noSj || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!cleanRef) return { executed: false, stagingLoc, insertedCount: 0 };

  const stageInvoice = `STAGE-IN-${cleanRef}`;
  const cleanNoSj = String(params.noSj || '').trim();
  const cleanSjRef = cleanNoSj.toUpperCase().replace(/[^A-Z0-9_-]/g, '');

  // Late AUTO_STAGE_IN guard: cegah stok hantu bila SJ / Exit Staging sudah selesai terlebih dulu
  if (cleanSjRef) {
    try {
      const exitInvoiceCheck = `EXIT-${stagingLoc}-${cleanSjRef}`;
      const [pjRows, exitRows] = await Promise.all([
        stagingLoc === 'OFFLINE' && cleanNoSj
          ? supabaseFetch<Array<{ status?: string }>>(
              'pengecekan_sj',
              'GET',
              null,
              `select=status&no_sj=eq.${encodeURIComponent(cleanNoSj)}&limit=1`
            ).catch(() => [] as Array<{ status?: string }>)
          : Promise.resolve([] as Array<{ status?: string }>),
        supabaseFetch<Array<{ id?: number | string }>>(
          'log_produk',
          'GET',
          null,
          `select=id&invoice=eq.${encodeURIComponent(exitInvoiceCheck)}&type=eq.OUT&limit=1`
        ).catch(() => [] as Array<{ id?: number | string }>),
      ]);

      const sjAlreadyDone =
        stagingLoc === 'OFFLINE' &&
        Array.isArray(pjRows) &&
        pjRows.some((r) => String(r?.status || '').trim().toLowerCase() === 'selesai');
      const alreadyExited = Array.isArray(exitRows) && exitRows.length > 0;

      if (sjAlreadyDone || alreadyExited) {
        console.info(
          `[AutoStaging] Skip STAGE-IN ${stagingLoc} untuk ${cleanNoSj || cleanSjRef} karena ${
            sjAlreadyDone ? 'Pengecekan SJ sudah selesai' : `${exitInvoiceCheck} sudah tercatat`
          }.`
        );
        return { executed: false, stagingLoc, insertedCount: 0 };
      }
    } catch {
      // Non-blocking: lanjutkan normal bila probe gagal
    }
  }

  // Aggregate items by SKU
  const qtyBySku = new Map<string, { sku: string; nama_produk: string; size: string; qty: number; sources: Set<string> }>();
  for (const it of params.items || []) {
    const sku = String(it.sku || '').trim().toUpperCase();
    const qty = Math.max(0, Number(it.qty) || 0);
    if (!sku || qty <= 0) continue;
    const prev = qtyBySku.get(sku);
    if (prev) {
      prev.qty += qty;
      if (it.sourceLokasi) prev.sources.add(it.sourceLokasi);
    } else {
      qtyBySku.set(sku, {
        sku,
        nama_produk: it.nama_produk || sku,
        size: it.size || '-',
        qty,
        sources: new Set(it.sourceLokasi ? [it.sourceLokasi] : []),
      });
    }
  }
  if (qtyBySku.size === 0) return { executed: false, stagingLoc, insertedCount: 0 };

  // Idempotency check against log_produk
  const alreadyStageInBySku = new Map<string, number>();
  try {
    const existing = await supabaseFetch<Array<{ sku?: string; qty?: number }>>(
      'log_produk',
      'GET',
      null,
      `select=sku,qty&invoice=eq.${encodeURIComponent(stageInvoice)}&type=eq.IN&limit=500`
    );
    for (const row of Array.isArray(existing) ? existing : []) {
      const s = String(row.sku || '').trim().toUpperCase();
      if (s) alreadyStageInBySku.set(s, (alreadyStageInBySku.get(s) || 0) + (Number(row.qty) || 0));
    }
  } catch {
    // Proceed safely if lookup fails
  }

  const nowIso = new Date().toISOString();
  const logsIn: LogProdukItem[] = [];
  for (const entry of qtyBySku.values()) {
    const already = alreadyStageInBySku.get(entry.sku) || 0;
    const delta = Math.max(0, entry.qty - already);
    if (delta <= 0) continue;
    const srcText = Array.from(entry.sources).slice(0, 3).join(',');
    logsIn.push({
      type: 'IN',
      invoice: stageInvoice,
      sku: entry.sku,
      nama_produk: entry.nama_produk,
      size: entry.size,
      area: 'Staging',
      lokasi: stagingLoc,
      qty: delta,
      operator: params.operator || 'Picking Auto-Stage',
      keterangan: `AUTO_STAGE_IN|${params.noSj}${srcText ? `|dari:${srcText}` : ''}`,
      created_at: nowIso,
    });
  }

  if (logsIn.length === 0) {
    return { executed: true, stagingLoc, insertedCount: 0 };
  }

  await insertLogProduk(logsIn);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('wms_sku_locations_patched', {
        detail: { skus: logsIn.map((l) => l.sku), source: 'auto_stage_in' },
      })
    );
  }
  return { executed: true, stagingLoc, insertedCount: logsIn.length };
}

/**
 * Step 2B (Idempotent Staging Exit with Anti-Minus Guard):
 * Exits items from Staging (`ONLINE` on Scan Packing / Handover, `OFFLINE` on Pengecekan SJ Selesai).
 * - Idempotent: tracks `EXIT-${stagingLoc}-${refCode}` in `log_produk` so Pack + Handover never double-OUT.
 * - Anti-Minus Guard: queries live `stok_real_fisik` at `stagingLoc` and caps exit qty to `liveQty >= 0`
 *   so staging locations NEVER go negative even if a picker previously skipped scan picking.
 */
export async function triggerIdempotentStagingExit(params: {
  stagingLoc: StagingLocationCode;
  refCode: string;
  operator: string;
  items: Array<{ sku: string; nama_produk?: string; size?: string; qty: number }>;
}): Promise<{ executed: boolean; exitedCount: number; skippedInsufficientCount: number }> {
  const cfg = loadLocalRackCapacityConfig();
  if (cfg.enableAutoStagingTransfer === false) {
    return { executed: false, exitedCount: 0, skippedInsufficientCount: 0 };
  }

  const cleanRef = String(params.refCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!cleanRef) return { executed: false, exitedCount: 0, skippedInsufficientCount: 0 };

  const exitInvoice = `EXIT-${params.stagingLoc}-${cleanRef}`;

  const qtyBySku = new Map<string, { sku: string; nama_produk: string; size: string; qty: number }>();
  for (const it of params.items || []) {
    const sku = String(it.sku || '').trim().toUpperCase();
    const qty = Math.max(0, Number(it.qty) || 0);
    if (!sku || qty <= 0) continue;
    const prev = qtyBySku.get(sku);
    if (prev) {
      prev.qty += qty;
    } else {
      qtyBySku.set(sku, {
        sku,
        nama_produk: it.nama_produk || sku,
        size: it.size || '-',
        qty,
      });
    }
  }
  if (qtyBySku.size === 0) {
    return { executed: false, exitedCount: 0, skippedInsufficientCount: 0 };
  }

  // 1. Check idempotency in log_produk
  const alreadyExitedBySku = new Map<string, number>();
  try {
    const existing = await supabaseFetch<Array<{ sku?: string; qty?: number }>>(
      'log_produk',
      'GET',
      null,
      `select=sku,qty&invoice=eq.${encodeURIComponent(exitInvoice)}&type=eq.OUT&limit=500`
    );
    for (const row of Array.isArray(existing) ? existing : []) {
      const s = String(row.sku || '').trim().toUpperCase();
      if (s) alreadyExitedBySku.set(s, (alreadyExitedBySku.get(s) || 0) + (Number(row.qty) || 0));
    }
  } catch {
    // Continue safely
  }

  const pendingItems: Array<{ sku: string; nama_produk: string; size: string; delta: number }> = [];
  for (const entry of qtyBySku.values()) {
    const already = alreadyExitedBySku.get(entry.sku) || 0;
    const delta = Math.max(0, entry.qty - already);
    if (delta > 0) {
      pendingItems.push({ sku: entry.sku, nama_produk: entry.nama_produk, size: entry.size, delta });
    }
  }

  if (pendingItems.length === 0) {
    return { executed: true, exitedCount: 0, skippedInsufficientCount: 0 };
  }

  // 2. Anti-Minus Guard: query live staging stock at `stok_real_fisik`
  const liveQtyBySku = new Map<string, number>();
  const skuList = pendingItems.map((p) => p.sku);
  const CHUNK_SIZE = 50;
  for (let i = 0; i < skuList.length; i += CHUNK_SIZE) {
    const chunk = skuList.slice(i, i + CHUNK_SIZE);
    const inClause = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
    try {
      const rows = await supabaseFetch<Array<{ sku?: string; sisa_stok?: number }>>(
        'stok_real_fisik',
        'GET',
        null,
        `select=sku,sisa_stok&lokasi=eq.${encodeURIComponent(params.stagingLoc)}&sku=in.(${encodeURIComponent(inClause)})&limit=500`
      );
      for (const r of Array.isArray(rows) ? rows : []) {
        const s = String(r.sku || '').trim().toUpperCase();
        if (s) liveQtyBySku.set(s, (liveQtyBySku.get(s) || 0) + Math.max(0, Number(r.sisa_stok) || 0));
      }
    } catch (err) {
      console.warn('[StagingExit] Gagal membaca stok staging live (skip exit demi cegah minus):', err);
      return { executed: false, exitedCount: 0, skippedInsufficientCount: pendingItems.length };
    }
  }

  const nowIso = new Date().toISOString();
  const logsOut: LogProdukItem[] = [];
  let skippedInsufficientCount = 0;

  for (const p of pendingItems) {
    const liveQty = liveQtyBySku.get(p.sku) || 0;
    const safeExitQty = Math.min(p.delta, liveQty);
    if (safeExitQty <= 0) {
      skippedInsufficientCount++;
      continue;
    }
    logsOut.push({
      type: 'OUT',
      invoice: exitInvoice,
      sku: p.sku,
      nama_produk: p.nama_produk,
      size: p.size,
      area: 'Staging',
      lokasi: params.stagingLoc,
      qty: safeExitQty,
      operator: params.operator || 'Staging Exit',
      keterangan: `AUTO_STAGE_EXIT|${params.refCode}`,
      created_at: nowIso,
    });
  }

  if (logsOut.length === 0) {
    return { executed: true, exitedCount: 0, skippedInsufficientCount };
  }

  await insertLogProduk(logsOut);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('wms_sku_locations_patched', {
        detail: { skus: logsOut.map((l) => l.sku), source: 'auto_stage_exit' },
      })
    );
  }
  return { executed: true, exitedCount: logsOut.length, skippedInsufficientCount };
}

export interface AtomicPickingItemInput {
  sku: string;
  nama_produk: string;
  lokasi: string;
  qty_req: number;
  candidate_locations: string[];
}

export interface AtomicPickingRpcResult {
  usedRpc: boolean;
  status?: 'preserved' | 'created';
  invoice_picking?: string;
  items?: Array<{
    id: number;
    invoice_picking: string;
    no_sj: string;
    tanggal: string;
    tujuan: string;
    sku: string;
    nama_produk: string;
    qty_req: number;
    qty_picked: number;
    lokasi: string;
    status: string;
    picker_name?: string;
    created_at: string;
  }>;
  collisions?: Array<{
    sku: string;
    requested_lokasi: string;
    resolved_lokasi: string;
    reason: string;
  }>;
}

let atomicRpcAvailability: 'unknown' | 'available' | 'missing' = 'unknown';

export function isSpecificPickingSourceArea(sourceArea?: string): boolean {
  const clean = String(sourceArea || '').trim().toUpperCase();
  return Boolean(clean && clean !== 'ALL' && clean !== 'ALL_NORMAL');
}

export function matchesPickingSourceArea(
  loc: string,
  area: string | undefined,
  sourceArea: string | undefined,
  cfg?: RackCapacityConfig
): boolean {
  const rawLoc = String(loc || '').trim().toUpperCase();
  const cleanLoc = normalizeLokasi(rawLoc) || rawLoc;
  if (!cleanLoc || cleanLoc === '-' || cleanLoc === '--' || cleanLoc === 'KOSONG') {
    return false;
  }
  if (!isSpecificPickingSourceArea(sourceArea)) {
    return true;
  }
  const cleanSource = String(sourceArea).trim();
  const upper = cleanSource.toUpperCase();
  const detectedArea = getAreaFromLokasi(cleanLoc, area);
  const rackCfg = cfg || loadLocalRackCapacityConfig();

  if (upper === 'ALL_INCLUDING_PERBAIKAN') {
    return detectedArea !== 'Anomali' && detectedArea !== 'Staging' && detectedArea !== 'Sortir';
  }
  if (upper === 'WH_1' || upper === 'WAREHOUSE 1') {
    return (
      detectedArea !== 'Perbaikan' &&
      detectedArea !== 'Anomali' &&
      detectedArea !== 'Staging' &&
      detectedArea !== 'Sortir' &&
      resolveWarehouseIdForLocation(cleanLoc, rackCfg) === 'gudang_1'
    );
  }
  if (upper === 'WH_2') {
    return (
      detectedArea !== 'Perbaikan' &&
      detectedArea !== 'Anomali' &&
      detectedArea !== 'Staging' &&
      detectedArea !== 'Sortir' &&
      resolveWarehouseIdForLocation(cleanLoc, rackCfg) === 'gudang_3_wh_new'
    );
  }
  if (upper === 'STUDIO' || upper === 'SHOPEE' || upper === 'TIKTOK') {
    return cleanLoc.includes(upper);
  }
  if (upper === 'IGLIVE' || upper === 'IG LIVE') {
    return cleanLoc.includes('IGLIVE') || cleanLoc.includes('IG LIVE');
  }

  const normalizedTarget = cleanSource.toLowerCase() === 'koli' ? 'kolian' : cleanSource.toLowerCase();
  const normalizedDetected = detectedArea.toLowerCase() === 'koli' ? 'kolian' : detectedArea.toLowerCase();
  return normalizedDetected === normalizedTarget;
}

export function buildCandidateLocationsForPickingItems(
  items: Array<{ sku: string; lokasi?: string }>,
  noSj: string,
  tujuan?: string,
  sourceArea?: string,
  warehousePriority?: WarehousePickingPriorityMode
): Map<string, string[]> {
  const cfg = loadLocalRackCapacityConfig();
  const hasSpecificSource = isSpecificPickingSourceArea(sourceArea);
  const channelId = inferPickingChannelFromCode(noSj, tujuan);
  const stockCache = getMemoryStokFisikCache() || [];
  const bySku = new Map<string, Array<{ lokasi: string; qty: number; area?: string }>>();

  for (const r of stockCache) {
    const s = String(r?.sku || '').trim().toUpperCase();
    const q = Number(r?.sisa_stok) || 0;
    const rawLok = String(r?.lokasi || '').trim().toUpperCase();
    const lok = normalizeLokasi(rawLok) || rawLok;
    if (!s || !lok || q <= 0) continue;
    if (hasSpecificSource && !matchesPickingSourceArea(lok, r.area, sourceArea, cfg)) continue;
    let list = bySku.get(s);
    if (!list) {
      list = [];
      bySku.set(s, list);
    }
    list.push({ lokasi: lok, qty: q, area: r.area });
  }

  const out = new Map<string, string[]>();
  for (const it of items) {
    const cleanSku = String(it.sku || '').trim().toUpperCase();
    if (!cleanSku || out.has(cleanSku)) continue;
    const rawList = bySku.get(cleanSku) || [];
    const ordered = hasSpecificSource
      ? [...rawList]
          .sort((a, b) => {
            const pA = getPickingPriority(a.lokasi, a.area);
            const pB = getPickingPriority(b.lokasi, b.area);
            if (pA !== pB) return pA - pB;
            const qtyDiff = (b.qty || 0) - (a.qty || 0);
            if (qtyDiff !== 0) return qtyDiff;
            return a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true, sensitivity: 'base' });
          })
          .map((l) => l.lokasi)
      : sortLocationsByChannelStrategy(rawList, channelId, cfg, warehousePriority).primaryLocs.map((l) => l.lokasi);
    const explicitParts = String(it.lokasi || '')
      .split(/[,/;\n|]+/)
      .map((part) => {
        const up = part.trim().toUpperCase();
        return up ? normalizeLokasi(up) || up : '';
      })
      .filter((p) => {
        if (!p || p === '-' || p === 'KOSONG' || p === 'ONLINE' || p === 'OFFLINE') return false;
        return hasSpecificSource ? matchesPickingSourceArea(p, undefined, sourceArea, cfg) : true;
      });
    for (let i = explicitParts.length - 1; i >= 0; i--) {
      const ep = explicitParts[i];
      if (!ordered.includes(ep)) {
        ordered.unshift(ep);
      }
    }
    out.set(cleanSku, ordered);
  }
  return out;
}

/**
 * Level 2 Atomic Hard-Lock RPC (`reserve_and_create_picking_batch`).
 * Automatically remembers `missing` if SQL has not been installed on Supabase yet (0 wasted retries).
 */
export async function tryAtomicPickingBatchRpc(params: {
  no_sj: string;
  tujuan: string;
  tanggal: string;
  invoice_picking: string;
  items: AtomicPickingItemInput[];
}): Promise<AtomicPickingRpcResult> {
  if (atomicRpcAvailability === 'missing') {
    return { usedRpc: false };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { usedRpc: false };
  }

  const cfg = loadLocalRackCapacityConfig();
  const ttlHours = Math.max(1, Math.min(168, Number(cfg.reservationTtlHours) || 24));

  try {
    const res = await supabaseFetch<any>('rpc/reserve_and_create_picking_batch', 'POST', {
      p_no_sj: params.no_sj,
      p_tujuan: params.tujuan,
      p_tanggal: params.tanggal,
      p_invoice_picking: params.invoice_picking,
      p_ttl_hours: ttlHours,
      p_items: params.items,
    });
    atomicRpcAvailability = 'available';
    if (res && Array.isArray(res.items)) {
      invalidateBinReservationsCache();
      return {
        usedRpc: true,
        status: res.status === 'preserved' ? 'preserved' : 'created',
        invoice_picking: res.invoice_picking || params.invoice_picking,
        items: res.items,
        collisions: Array.isArray(res.collisions) ? res.collisions : [],
      };
    }
    return { usedRpc: false };
  } catch (err: any) {
    const msg = String(err?.message || err || '').toLowerCase();
    if (
      msg.includes('404') ||
      msg.includes('pgrst202') ||
      msg.includes('could not find the function') ||
      msg.includes('does not exist')
    ) {
      atomicRpcAvailability = 'missing';
      console.info(
        '[PickingATP] RPC reserve_and_create_picking_batch belum dipasang di Supabase — beralih otomatis ke Level 1 Fallback.'
      );
    } else {
      console.warn('[PickingATP] RPC atomic gagal sementara, fallback ke Level 1:', err);
    }
    return { usedRpc: false };
  }
}

/**
 * Level 1 Fallback: Checks live `Dipesan` reservations across ALL channels before `picking_list` insert,
 * rerouting any contended rack to the next available rack in Multi-Building priority order.
 */
export async function resolveLocationsWithLevel1ReservationFallback<
  T extends { sku: string; lokasi: string; qty_req: number }
>(
  items: T[],
  noSj: string,
  tujuan?: string,
  sourceArea?: string,
  warehousePriority?: WarehousePickingPriorityMode
): Promise<T[]> {
  if (!Array.isArray(items) || items.length === 0) return items;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return items;

  const cfg = loadLocalRackCapacityConfig();
  const hasSpecificSource = isSpecificPickingSourceArea(sourceArea);
  const ttlHours = Math.max(1, Math.min(168, Number(cfg.reservationTtlHours) || 24));
  const resSummary = await fetchActiveBinReservations(ttlHours, { forceRefresh: true }).catch(
    () => null
  );
  if (!resSummary) return items;

  const stockCache = getMemoryStokFisikCache() || [];
  const channelId = inferPickingChannelFromCode(noSj, tujuan);
  const physBySkuLoc = new Map<string, number>();
  const allLocsBySku = new Map<string, Array<{ lokasi: string; qty: number; area?: string }>>();

  for (const r of stockCache) {
    const s = String(r?.sku || '').trim().toUpperCase();
    const rawL = String(r?.lokasi || '').trim().toUpperCase();
    const l = normalizeLokasi(rawL) || rawL;
    const q = Math.max(0, Number(r?.sisa_stok) || 0);
    if (!s || !l || q <= 0) continue;
    if (hasSpecificSource && !matchesPickingSourceArea(l, r.area, sourceArea, cfg)) continue;
    const k = buildSkuLocReservationKey(s, l);
    physBySkuLoc.set(k, (physBySkuLoc.get(k) || 0) + q);
    let list = allLocsBySku.get(s);
    if (!list) {
      list = [];
      allLocsBySku.set(s, list);
    }
    list.push({ lokasi: l, qty: q, area: r.area });
  }

  // Hitung kunci milik `noSj` itu sendiri agar regenerate PENDING tidak bentrok dengan dirinya sendiri
  const cleanSelfNoSj = String(noSj || '').trim().toUpperCase();
  const selfReservedBySkuLoc = new Map<string, number>();
  if (cleanSelfNoSj) {
    resSummary.bySkuLoc.forEach((entry, k) => {
      const selfQty = entry.holders
        .filter((h) => String(h.no_sj || '').trim().toUpperCase() === cleanSelfNoSj)
        .reduce((sum, h) => sum + (Number(h.qty) || 0), 0);
      if (selfQty > 0) {
        selfReservedBySkuLoc.set(k, selfQty);
      }
    });
  }

  // Track running deductions across items inside this batch
  const claimedInBatch = new Map<string, number>();

  return items.map((it) => {
    const cleanSku = String(it.sku || '').trim().toUpperCase();
    const rawCurrentLok = String(it.lokasi || '').trim().toUpperCase();
    if (!cleanSku || !rawCurrentLok || rawCurrentLok === '-' || rawCurrentLok === 'KOSONG' || rawCurrentLok === 'ONLINE' || rawCurrentLok === 'OFFLINE') {
      return it;
    }

    // Jika input lokasi berisi multi-rak dipisah koma (mis. "F012, F013"), pecah & pilih rak tunggal bebas pertama agar ATP bin-level tracking akurat
    const explicitParts = rawCurrentLok
      .split(/[,/;\n|]+/)
      .map((part) => {
        const up = part.trim().toUpperCase();
        return up ? normalizeLokasi(up) || up : '';
      })
      .filter((p) => {
        if (!p || p === '-' || p === 'KOSONG' || p === 'ONLINE' || p === 'OFFLINE') return false;
        return hasSpecificSource ? matchesPickingSourceArea(p, undefined, sourceArea, cfg) : true;
      });

    let anyCacheMatch = false;
    for (const partLok of explicitParts) {
      const k = buildSkuLocReservationKey(cleanSku, partLok);
      const physHere = physBySkuLoc.get(k);
      if (physHere === undefined) continue;
      anyCacheMatch = true;
      const rawExistingRes = resSummary.bySkuLoc.get(k)?.totalQty || 0;
      const existingRes = Math.max(0, rawExistingRes - (selfReservedBySkuLoc.get(k) || 0));
      const batchUsed = claimedInBatch.get(k) || 0;
      const freeHere = Math.max(0, physHere - existingRes - batchUsed);
      if (freeHere > 0) {
        claimedInBatch.set(k, batchUsed + Math.min(freeHere, Math.max(1, Number(it.qty_req) || 1)));
        return partLok === it.lokasi ? it : { ...it, lokasi: partLok };
      }
    }

    // If local stock cache isn't loaded for this SKU, preserve single normalized location without overriding blindly
    if (!anyCacheMatch && !allLocsBySku.has(cleanSku)) {
      const firstClean = explicitParts[0] || (hasSpecificSource ? '-' : rawCurrentLok);
      return firstClean === it.lokasi ? it : { ...it, lokasi: firstClean };
    }

    // Current rack is already claimed by another active picking task -> reroute along Multi-Building strategy (or within sourceArea)
    const rerouteCandidates = hasSpecificSource
      ? [...(allLocsBySku.get(cleanSku) || [])].sort((a, b) => {
          const pA = getPickingPriority(a.lokasi, a.area);
          const pB = getPickingPriority(b.lokasi, b.area);
          if (pA !== pB) return pA - pB;
          const qtyDiff = (b.qty || 0) - (a.qty || 0);
          if (qtyDiff !== 0) return qtyDiff;
          return a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true, sensitivity: 'base' });
        })
      : sortLocationsByChannelStrategy(allLocsBySku.get(cleanSku) || [], channelId, cfg, warehousePriority).primaryLocs;
    for (const cand of rerouteCandidates) {
      const ck = buildSkuLocReservationKey(cleanSku, cand.lokasi);
      const cPhys = physBySkuLoc.get(ck) || cand.qty;
      const rawCRes = resSummary.bySkuLoc.get(ck)?.totalQty || 0;
      const cRes = Math.max(0, rawCRes - (selfReservedBySkuLoc.get(ck) || 0));
      const cBatch = claimedInBatch.get(ck) || 0;
      const cFree = Math.max(0, cPhys - cRes - cBatch);
      if (cFree > 0) {
        claimedInBatch.set(ck, cBatch + Math.min(cFree, Math.max(1, Number(it.qty_req) || 1)));
        return { ...it, lokasi: cand.lokasi };
      }
    }

    return { ...it, lokasi: '-' };
  });
}
