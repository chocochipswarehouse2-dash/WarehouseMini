import { ProductItem } from '../types';
import {
  supabaseFetch,
  getSystemDocs,
  saveSystemDoc,
} from './supabase';
import {
  OnlineOrder,
  OnlineMarketplace,
  getMarketplaceLabel,
  fulfilmentSupabaseFetch,
  fetchFulfilmentWatermark,
  isFulfilmentMissingTableError,
  searchOnlineOrdersByTrackingOrOrderNo,
  patchOnlineOrdersStatusDirect,
} from './onlineFulfilmentService';
import { hasValidArData } from '../utils/alterationUtils';
import { lookupProductBySku } from '../utils/productLookup';
import { invalidateManualShipmentsCache } from './gasManualShipment';
import { invalidateReturOrdersCache } from './returBarangService';
import { invalidateIgLiveOrdersCache } from './igLiveService';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';

export type UniversalOrderSource =
  | 'shopee'
  | 'tiktok'
  | 'website'
  | 'woocommerce'
  | 'ig_live'
  | 'manual_shipment'
  | 'alteration_repair'
  | 'retur_barang';

export interface UniversalOrderItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  item_type: 'sale' | 'gift' | 'packaging';
  check_mode: 'scan' | 'manual_check';
}

export interface UniversalOrderRecord {
  uid: string;
  source: UniversalOrderSource;
  source_label: string;
  raw_id: string;
  order_no: string;
  reference_order_no?: string;
  tracking_no: string;
  courier_name: string;
  courier_group: string;
  recipient_name: string;
  recipient_phone: string;
  shipping_address: string;
  daily_seq_no?: number;
  batch_id?: string;
  current_status: string;
  status_label: string;
  pending_reason?: string;
  hold_reason?: string;
  items: UniversalOrderItem[];
  raw_online_order?: OnlineOrder;
}

export interface UniversalHandoverItem {
  scan_id: string;
  scanned_code: string;
  scanned_at: string;
  source_type: UniversalOrderSource;
  source_label: string;
  order_id: string;
  order_no: string;
  tracking_no: string;
  courier_name: string;
  recipient_name: string;
  total_pcs: number;
  items_summary: string;
  prev_status: string;
  next_status: string;
  matched: boolean;
  daily_seq_no?: number;
  note?: string;
}

export interface UniversalHandoverSession {
  id: string;
  handover_no: string;
  handover_date: string;
  courier_name: string;
  driver_name: string;
  vehicle_no: string;
  operator_name: string;
  operator_username: string;
  total_packages: number;
  total_pcs: number;
  channel_summary: Record<string, number>;
  items: UniversalHandoverItem[];
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface UniversalPackingExpectedItem {
  sku: string;
  nama_produk: string;
  size: string;
  expected_qty: number;
  scanned_qty: number;
  item_type: 'sale' | 'gift' | 'packaging';
  check_mode: 'scan' | 'manual_check';
  checked_manual?: boolean;
}

export interface UniversalPackingScanLog {
  seq: number;
  sku: string;
  raw_code: string;
  nama_produk: string;
  size: string;
  scanned_at: string;
  result: 'ok' | 'wrong_sku' | 'over_qty' | 'manual_adjust';
  note?: string;
}

export interface UniversalPackingRecord {
  id: string;
  packing_no: string;
  source_type: UniversalOrderSource;
  source_label: string;
  order_id: string;
  order_no: string;
  tracking_no: string;
  courier_name: string;
  recipient_name: string;
  recipient_phone: string;
  operator_name: string;
  operator_username: string;
  station_name: string;
  started_at: string;
  completed_at: string;
  duration_sec: number;
  status: 'sesuai' | 'sebagian' | 'kendala';
  expected_qty: number;
  scanned_qty: number;
  expected_items: UniversalPackingExpectedItem[];
  scanned_logs: UniversalPackingScanLog[];
  wrong_scan_count: number;
  photo_urls: string[];
  notes: string;
  handover_no?: string;
  handed_over_at?: string;
  created_at: string;
  updated_at: string;
}

export const UNIVERSAL_SOURCE_LABELS: Record<UniversalOrderSource, string> = {
  shopee: 'Shopee',
  tiktok: 'TikTok/Tokopedia',
  website: 'Website',
  woocommerce: 'WooCommerce',
  ig_live: 'IG Live',
  manual_shipment: 'Manual Shipment',
  alteration_repair: 'Alteration & Repair',
  retur_barang: 'Retur Barang',
};

export const UNIVERSAL_PACKING_HANDOVER_SQL = `-- Jalankan di SQL Editor Supabase B (https://vxongwtxmhjixhzeoidp.supabase.co)
CREATE TABLE IF NOT EXISTS public.universal_handover_sessions (
  id TEXT PRIMARY KEY,
  handover_no TEXT NOT NULL,
  handover_date TEXT NOT NULL,
  courier_name TEXT DEFAULT '',
  driver_name TEXT DEFAULT '',
  vehicle_no TEXT DEFAULT '',
  operator_name TEXT NOT NULL DEFAULT '',
  operator_username TEXT DEFAULT '',
  total_packages INTEGER NOT NULL DEFAULT 0,
  total_pcs INTEGER NOT NULL DEFAULT 0,
  channel_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_universal_handover_date ON public.universal_handover_sessions(handover_date DESC);
CREATE INDEX IF NOT EXISTS idx_universal_handover_updated_at ON public.universal_handover_sessions(updated_at DESC);
ALTER TABLE public.universal_handover_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access universal_handover_sessions" ON public.universal_handover_sessions;
CREATE POLICY "Allow public all access universal_handover_sessions" ON public.universal_handover_sessions FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.universal_packing_records (
  id TEXT PRIMARY KEY,
  packing_no TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_label TEXT NOT NULL DEFAULT '',
  order_id TEXT DEFAULT '',
  order_no TEXT NOT NULL,
  tracking_no TEXT DEFAULT '',
  courier_name TEXT DEFAULT '',
  recipient_name TEXT DEFAULT '',
  recipient_phone TEXT DEFAULT '',
  operator_name TEXT NOT NULL DEFAULT '',
  operator_username TEXT DEFAULT '',
  station_name TEXT DEFAULT '',
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'sesuai',
  expected_qty INTEGER NOT NULL DEFAULT 0,
  scanned_qty INTEGER NOT NULL DEFAULT 0,
  expected_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  scanned_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  wrong_scan_count INTEGER NOT NULL DEFAULT 0,
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT DEFAULT '',
  handover_no TEXT DEFAULT '',
  handed_over_at TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_universal_packing_order_no ON public.universal_packing_records(order_no);
CREATE INDEX IF NOT EXISTS idx_universal_packing_tracking_no ON public.universal_packing_records(tracking_no);
CREATE INDEX IF NOT EXISTS idx_universal_packing_completed_at ON public.universal_packing_records(completed_at DESC);
ALTER TABLE public.universal_packing_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access universal_packing_records" ON public.universal_packing_records;
CREATE POLICY "Allow public all access universal_packing_records" ON public.universal_packing_records FOR ALL USING (true) WITH CHECK (true);`;

const HANDOVER_DOCS_SECTION = 'wms_universal_handover_sessions_v1';
const PACKING_DOCS_SECTION = 'wms_universal_packing_records_v1';
const HANDOVER_IDB_KEY = 'wms_universal_handover_idb_v1';
const PACKING_IDB_KEY = 'wms_universal_packing_idb_v1';

const SWR_TTL_MS = 60 * 1000;
const MAX_HISTORY_DOCS_ROWS = 300;

const HANDOVER_COLS =
  'id,handover_no,handover_date,courier_name,driver_name,vehicle_no,operator_name,operator_username,total_packages,total_pcs,channel_summary,items,notes,created_at,updated_at';
const PACKING_COLS =
  'id,packing_no,source_type,source_label,order_id,order_no,tracking_no,courier_name,recipient_name,recipient_phone,operator_name,operator_username,station_name,started_at,completed_at,duration_sec,status,expected_qty,scanned_qty,expected_items,scanned_logs,wrong_scan_count,photo_urls,notes,handover_no,handed_over_at,created_at,updated_at';

let handoverStorageMode: 'table' | 'system_docs' | 'unknown' = 'unknown';
let packingStorageMode: 'table' | 'system_docs' | 'unknown' = 'unknown';

let handoverCache: { list: UniversalHandoverSession[]; watermark: string; count: number; ts: number } | null = null;
let inflightHandover: Promise<UniversalHandoverSession[]> | null = null;

let packingCache: { list: UniversalPackingRecord[]; watermark: string; count: number; ts: number } | null = null;
let inflightPacking: Promise<UniversalPackingRecord[]> | null = null;

export function getUniversalHandoverStorageMode(): 'table' | 'system_docs' | 'unknown' {
  return handoverStorageMode;
}

export function getUniversalPackingStorageMode(): 'table' | 'system_docs' {
  return packingStorageMode === 'unknown' ? 'table' : packingStorageMode;
}

export function getUniversalPackingMode(): 'table' | 'system_docs' | 'unknown' {
  return packingStorageMode;
}

export function invalidateUniversalHandoverCache(fullReset = false): void {
  if (fullReset) {
    handoverCache = null;
    handoverStorageMode = 'unknown';
  } else if (handoverCache) {
    handoverCache = { ...handoverCache, ts: 0 };
  }
}

export function invalidateUniversalPackingCache(fullReset = false): void {
  if (fullReset) {
    packingCache = null;
    packingStorageMode = 'unknown';
  } else if (packingCache) {
    packingCache = { ...packingCache, ts: 0 };
  }
}

export function sanitizeScanBarcodeInput(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/^#OUT\s+/i, '')
    .trim();
}

export function isOnlineMarketplaceSource(
  src: UniversalOrderSource
): src is 'shopee' | 'tiktok' | 'website' | 'woocommerce' {
  return src === 'shopee' || src === 'tiktok' || src === 'website' || src === 'woocommerce';
}

function getOnlineStatusLabel(wmsStatus: string): string {
  switch (wmsStatus) {
    case 'new':
      return 'Siap Diproses';
    case 'preorder':
      return 'Pre-order';
    case 'processing':
      return 'Sedang Diproses';
    case 'packed':
      return 'Sudah Packing';
    case 'ready_pickup':
      return 'Menunggu Pickup/Drop';
    case 'pending':
      return 'Pending';
    case 'hold':
      return 'On Hold';
    case 'check':
      return 'Perlu Dicek';
    case 'handed_over':
      return 'Selesai / Dikirim';
    case 'cancelled':
      return 'Batal';
    case 'returned':
      return 'Pengembalian';
    default:
      return wmsStatus || '-';
  }
}

function enrichItemMaster(
  skuRaw: string,
  fallbackName: string,
  fallbackSize: string,
  catalogMap?: Map<string, ProductItem> | ProductItem[] | null
): { sku: string; nama_produk: string; size: string } {
  const cleanSku = String(skuRaw || '').trim().toUpperCase();
  if (!cleanSku) {
    return { sku: '', nama_produk: fallbackName || '-', size: fallbackSize || '-' };
  }
  const master = lookupProductBySku(cleanSku, catalogMap, fallbackName, fallbackSize);
  return {
    sku: cleanSku,
    nama_produk: master.nama_produk || fallbackName || cleanSku,
    size: (master.size && master.size !== '-' ? master.size : fallbackSize) || '-',
  };
}

function normalizeOnlineOrder(
  ord: OnlineOrder,
  catalog?: Map<string, ProductItem> | ProductItem[] | null
): UniversalOrderRecord {
  const mp = (ord.marketplace || 'shopee') as UniversalOrderSource;
  const items: UniversalOrderItem[] = (Array.isArray(ord.items) ? ord.items : []).map((it) => {
    const info = enrichItemMaster(it.sku || it.sku_raw, it.nama_produk, it.size, catalog);
    return {
      sku: info.sku || it.sku || it.sku_raw || '-',
      nama_produk: info.nama_produk,
      size: info.size,
      qty: Math.max(1, Number(it.qty) || 1),
      item_type: it.item_type || 'sale',
      check_mode: it.check_mode || (it.item_type === 'packaging' ? 'manual_check' : 'scan'),
    };
  });

  return {
    uid: `online:${ord.id}`,
    source: mp,
    source_label: getMarketplaceLabel(mp),
    raw_id: ord.id,
    order_no: String(ord.order_no || '').trim(),
    tracking_no: String(ord.tracking_no || '').trim(),
    courier_name: String(ord.courier_name || ord.courier_raw || 'Ekspedisi').trim(),
    courier_group: String(ord.courier_group || 'LAINNYA'),
    recipient_name: String(ord.recipient_name || ord.buyer_username || '-').trim(),
    recipient_phone: String(ord.recipient_phone || '').trim(),
    shipping_address: String(ord.shipping_address || '').trim(),
    daily_seq_no: ord.daily_seq_no,
    batch_id: ord.batch_id,
    current_status: String(ord.wms_status || 'processing'),
    status_label: getOnlineStatusLabel(String(ord.wms_status || '')),
    pending_reason: ord.pending_reason,
    hold_reason: ord.hold_reason,
    items,
    raw_online_order: ord,
  };
}

function normalizeManualOrAlterRow(
  row: any,
  catalog?: Map<string, ProductItem> | ProductItem[] | null
): UniversalOrderRecord {
  const isAlter = Boolean(hasValidArData(row) || row.order_type === 'alteration_repair');
  const rawItems: any[] = Array.isArray(row.items) ? row.items : [];
  const items: UniversalOrderItem[] = rawItems
    .filter((it) => it && it.item_status !== 'cancelled' && it.item_status !== 'sold_out')
    .map((it) => {
      const info = enrichItemMaster(it.sku, it.nama_produk, it.size, catalog);
      return {
        sku: info.sku || String(it.sku || '').trim() || '-',
        nama_produk: info.nama_produk,
        size: info.size,
        qty: Math.max(1, Number(it.qty) || 1),
        item_type: 'sale',
        check_mode: 'scan',
      };
    });

  return {
    uid: `${isAlter ? 'alter' : 'manual'}:${row.id || row.no_pesanan}`,
    source: isAlter ? 'alteration_repair' : 'manual_shipment',
    source_label: isAlter ? 'Alteration & Repair' : 'Manual Shipment',
    raw_id: String(row.id || row.no_pesanan || ''),
    order_no: String(row.no_pesanan || row.id || '').trim(),
    reference_order_no: String(row.no_transaksi_customer || '').trim() || undefined,
    tracking_no: String(row.no_resi || '').trim(),
    courier_name: String(row.jasa_kirim || row.nama_pengirim || 'Kurir Store').trim(),
    courier_group: String(row.jasa_kirim || 'MANUAL').toUpperCase(),
    recipient_name: String(row.nama_tujuan || '-').trim(),
    recipient_phone: String(row.no_telp_tujuan || '').trim(),
    shipping_address: String(row.alamat_tujuan || '').trim(),
    current_status: String(row.status || 'diterima'),
    status_label: String(row.status || 'diterima').toUpperCase(),
    items,
  };
}

function parseReturMetadataFromNotes(notesPaket: string): any {
  const idx = String(notesPaket || '').indexOf('[RETUR_BARANG]:');
  if (idx < 0) return null;
  try {
    return JSON.parse(String(notesPaket).slice(idx + '[RETUR_BARANG]:'.length).trim());
  } catch {
    return null;
  }
}

function normalizeReturRow(
  row: any,
  catalog?: Map<string, ProductItem> | ProductItem[] | null
): UniversalOrderRecord {
  const meta = parseReturMetadataFromNotes(row.notes_paket || '');
  const replacementRaw: any[] = Array.isArray(row.items) && row.items.length > 0
    ? row.items
    : Array.isArray(meta?.produk_pengganti)
      ? meta.produk_pengganti
      : [];

  const items: UniversalOrderItem[] = replacementRaw
    .filter((it) => it && it.item_status !== 'cancelled' && it.item_status !== 'sold_out')
    .map((it) => {
      const info = enrichItemMaster(it.sku, it.nama_produk, it.size, catalog);
      return {
        sku: info.sku || String(it.sku || '').trim() || '-',
        nama_produk: info.nama_produk,
        size: info.size,
        qty: Math.max(1, Number(it.qty) || 1),
        item_type: 'sale',
        check_mode: 'scan',
      };
    });

  return {
    uid: `retur:${row.id || row.no_pesanan}`,
    source: 'retur_barang',
    source_label: 'Retur Barang',
    raw_id: String(row.id || row.no_pesanan || ''),
    order_no: String(row.no_pesanan || row.id || '').trim(),
    reference_order_no: String(row.no_transaksi_customer || meta?.no_pesanan_asal || '').trim() || undefined,
    tracking_no: String(row.no_resi || '').trim(),
    courier_name: String(row.jasa_kirim || 'Kurir Retur').trim(),
    courier_group: String(row.jasa_kirim || 'RETUR').toUpperCase(),
    recipient_name: String(row.nama_tujuan || '-').trim(),
    recipient_phone: String(row.no_telp_tujuan || '').trim(),
    shipping_address: String(row.alamat_tujuan || '').trim(),
    current_status: String(row.status || 'diterima'),
    status_label: String(row.status || 'diterima').toUpperCase(),
    items,
  };
}

function normalizeIgLiveRow(
  row: any,
  catalog?: Map<string, ProductItem> | ProductItem[] | null
): UniversalOrderRecord {
  let rawItems: any[] = Array.isArray(row.items) ? row.items : [];
  if (typeof row.items === 'string') {
    try {
      const parsed = JSON.parse(row.items);
      if (Array.isArray(parsed)) rawItems = parsed;
    } catch {}
  }

  const items: UniversalOrderItem[] = rawItems
    .filter((it) => it && (it.sku || it.nama_produk))
    .map((it) => {
      const info = enrichItemMaster(it.sku, it.nama_produk, it.size, catalog);
      return {
        sku: info.sku || String(it.sku || '').trim() || '-',
        nama_produk: info.nama_produk,
        size: info.size,
        qty: Math.max(1, Number(it.qty) || 1),
        item_type: 'sale',
        check_mode: 'scan',
      };
    });

  return {
    uid: `ig_live:${row.no_pesanan || row.id}`,
    source: 'ig_live',
    source_label: 'IG Live',
    raw_id: String(row.no_pesanan || row.id || ''),
    order_no: String(row.no_pesanan || row.id || '').trim(),
    tracking_no: String(row.no_resi || '').trim() === '-' ? '' : String(row.no_resi || '').trim(),
    courier_name: [row.ekspedisi, row.layanan].filter(Boolean).join(' ').trim() || 'Ekspedisi IG',
    courier_group: String(row.ekspedisi || 'IG_LIVE').toUpperCase(),
    recipient_name: String(row.nama_pembeli || row.username_ig || '-').trim(),
    recipient_phone: String(row.no_telp || '').trim(),
    shipping_address: String(row.alamat_lengkap || '').trim(),
    current_status: String(row.status || 'siap_diproses'),
    status_label: String(row.status || 'siap_diproses').toUpperCase(),
    items,
  };
}

function scoreMatchedRecord(rec: UniversalOrderRecord, qUpper: string): number {
  let score = 0;
  const trackingUp = String(rec.tracking_no || '').trim().toUpperCase();
  const orderUp = String(rec.order_no || '').trim().toUpperCase();
  const refUp = String(rec.reference_order_no || '').trim().toUpperCase();

  if (trackingUp && trackingUp === qUpper) score += 100;
  if (orderUp && orderUp === qUpper) score += 80;
  if (refUp && refUp === qUpper) score += 45;

  const isClosed =
    rec.current_status === 'handed_over' ||
    rec.current_status === 'cancelled' ||
    rec.current_status === 'returned' ||
    rec.current_status === 'selesai' ||
    rec.current_status === 'batal' ||
    rec.current_status === 'dikirim' ||
    rec.current_status === 'diambil';
  if (!isClosed) score += 40;

  if (rec.source === 'retur_barang' && !isClosed) score += 25;
  return score;
}

/**
 * Mencari pesanan secara universal lintas Shopee, TikTok, Website, WooCommerce,
 * IG Live, Manual Shipment, Alteration & Repair, dan Retur Barang (tanpa full-table scan).
 */
export async function lookupUniversalOrderByCode(
  rawCode: string,
  options?: {
    prefetchedOnlineOrders?: OnlineOrder[];
    productCatalog?: ProductItem[] | Map<string, ProductItem> | null;
  }
): Promise<{ bestMatch: UniversalOrderRecord | null; candidates: UniversalOrderRecord[] }> {
  const clean = sanitizeScanBarcodeInput(rawCode);
  if (!clean) return { bestMatch: null, candidates: [] };

  const cleanUpper = clean.toUpperCase();
  const safeClean = clean.replace(/[*(),]/g, '');
  const enc = encodeURIComponent(safeClean);
  const candidates: UniversalOrderRecord[] = [];
  const seenUids = new Set<string>();

  const pushCandidate = (rec: UniversalOrderRecord) => {
    if (seenUids.has(rec.uid)) return;
    seenUids.add(rec.uid);
    candidates.push(rec);
  };

  if (Array.isArray(options?.prefetchedOnlineOrders) && options.prefetchedOnlineOrders.length > 0) {
    for (const o of options.prefetchedOnlineOrders) {
      if (
        String(o.tracking_no || '').trim().toUpperCase() === cleanUpper ||
        String(o.order_no || '').trim().toUpperCase() === cleanUpper
      ) {
        pushCandidate(normalizeOnlineOrder(o, options?.productCatalog));
      }
    }
  }

  const shouldQueryOnline = candidates.length === 0;
  const [onlineRows, manualRows, returRows, igLiveRows] = await Promise.all([
    shouldQueryOnline
      ? searchOnlineOrdersByTrackingOrOrderNo(safeClean).catch(() => [] as OnlineOrder[])
      : Promise.resolve([] as OnlineOrder[]),
    supabaseFetch<any[]>(
      'manual_shipment',
      'GET',
      null,
      `select=id,no_pesanan,order_type,nama_pengirim,nama_tujuan,no_telp_tujuan,alamat_tujuan,jasa_kirim,no_resi,no_transaksi_customer,status,notes_paket,items,created_at,updated_at&or=(no_pesanan.ilike.${enc},no_resi.ilike.${enc},no_transaksi_customer.ilike.${enc})&status=neq.DELETED&limit=5`
    ).catch(() => [] as any[]),
    supabaseFetch<any[]>(
      'retur_barang',
      'GET',
      null,
      `select=id,no_pesanan,nama_pengirim,nama_tujuan,no_telp_tujuan,alamat_tujuan,jasa_kirim,no_resi,no_transaksi_customer,status,notes_paket,items,created_at,updated_at&or=(no_pesanan.ilike.${enc},no_resi.ilike.${enc},no_transaksi_customer.ilike.${enc})&status=neq.DELETED&limit=5`
    ).catch(() => [] as any[]),
    supabaseFetch<any[]>(
      'ig_live_orders',
      'GET',
      null,
      `select=no_pesanan,nama_pembeli,username_ig,no_telp,alamat_lengkap,ekspedisi,layanan,no_resi,status,items,updated_at&or=(no_pesanan.ilike.${enc},no_resi.ilike.${enc})&limit=5`
    ).catch(() => [] as any[]),
  ]);

  for (const o of Array.isArray(onlineRows) ? onlineRows : []) {
    pushCandidate(normalizeOnlineOrder(o, options?.productCatalog));
  }

  const returOrderNos = new Set<string>();
  for (const r of Array.isArray(returRows) ? returRows : []) {
    if (r?.no_pesanan) returOrderNos.add(String(r.no_pesanan).trim().toUpperCase());
    pushCandidate(normalizeReturRow(r, options?.productCatalog));
  }

  for (const m of Array.isArray(manualRows) ? manualRows : []) {
    const noPes = String(m?.no_pesanan || '').trim().toUpperCase();
    if (noPes.startsWith('RTR-')) {
      if (!returOrderNos.has(noPes)) {
        pushCandidate(normalizeReturRow(m, options?.productCatalog));
      }
      continue;
    }
    pushCandidate(normalizeManualOrAlterRow(m, options?.productCatalog));
  }

  for (const ig of Array.isArray(igLiveRows) ? igLiveRows : []) {
    pushCandidate(normalizeIgLiveRow(ig, options?.productCatalog));
  }

  candidates.sort((a, b) => scoreMatchedRecord(b, cleanUpper) - scoreMatchedRecord(a, cleanUpper));
  return {
    bestMatch: candidates[0] || null,
    candidates,
  };
}

export function validateOrderForHandover(
  order: UniversalOrderRecord
): { allowed: boolean; reason?: string; warning?: string } {
  const st = String(order.current_status || '').toLowerCase();
  if (st === 'hold') {
    return {
      allowed: false,
      reason: `DITOLAK: Pesanan ${order.order_no} (${order.source_label}) berstatus On Hold (${order.hold_reason || 'dibatalkan pembeli'}).`,
    };
  }
  if (st === 'cancelled' || st === 'batal') {
    return {
      allowed: false,
      reason: `DITOLAK: Pesanan ${order.order_no} (${order.source_label}) berstatus Batal.`,
    };
  }
  if (st === 'returned') {
    return {
      allowed: false,
      reason: `DITOLAK: Pesanan ${order.order_no} (${order.source_label}) berstatus Pengembalian.`,
    };
  }
  if (st === 'pending') {
    return {
      allowed: false,
      reason: `Pesanan ${order.order_no} (${order.source_label}) masih Pending ("${order.pending_reason || '-'}"). Aktifkan dulu sebelum serah terima.`,
    };
  }
  if (st === 'handed_over') {
    return {
      allowed: false,
      reason: `Pesanan ${order.order_no} (${order.source_label}) sudah tercatat Selesai / Diserahkan.`,
    };
  }
  if (st === 'ready_pickup') {
    return {
      allowed: true,
      warning: `Pesanan ${order.order_no} (${order.source_label}) sudah berada di Menunggu Pickup/Drop.`,
    };
  }
  return { allowed: true };
}

export function validateOrderForPacking(
  order: UniversalOrderRecord
): { allowed: boolean; reason?: string; warning?: string } {
  const st = String(order.current_status || '').toLowerCase();
  if (st === 'hold') {
    return {
      allowed: false,
      reason: `DITOLAK: Pesanan ${order.order_no} (${order.source_label}) berstatus On Hold.`,
    };
  }
  if (st === 'cancelled' || st === 'batal') {
    return {
      allowed: false,
      reason: `DITOLAK: Pesanan ${order.order_no} (${order.source_label}) sudah dibatalkan.`,
    };
  }
  if (st === 'returned') {
    return {
      allowed: false,
      reason: `DITOLAK: Pesanan ${order.order_no} (${order.source_label}) berstatus Pengembalian.`,
    };
  }
  if (st === 'ready_pickup' || st === 'handed_over' || st === 'selesai' || st === 'dikirim') {
    return {
      allowed: true,
      warning: `Info: Pesanan ${order.order_no} saat ini berstatus "${order.status_label}". Scan packing tetap dapat direkam untuk verifikasi/banding.`,
    };
  }
  return { allowed: true };
}

export function generateUniversalHandoverNo(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `SJ-KRR-${yy}${mm}${dd}-${rand}`;
}

export function generateUniversalPackingNo(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `PCK-${yy}${mm}${dd}-${rand}`;
}

interface HandoverIdbSnap {
  list: UniversalHandoverSession[];
  watermark: string;
  count: number;
  storageMode: 'table' | 'system_docs';
}

interface PackingIdbSnap {
  list: UniversalPackingRecord[];
  watermark: string;
  count: number;
  storageMode: 'table' | 'system_docs';
}

function normalizeHandoverRow(r: any): UniversalHandoverSession {
  return {
    id: String(r.id || ''),
    handover_no: String(r.handover_no || ''),
    handover_date: String(r.handover_date || ''),
    courier_name: String(r.courier_name || ''),
    driver_name: String(r.driver_name || ''),
    vehicle_no: String(r.vehicle_no || ''),
    operator_name: String(r.operator_name || ''),
    operator_username: String(r.operator_username || ''),
    total_packages: Number(r.total_packages) || 0,
    total_pcs: Number(r.total_pcs) || 0,
    channel_summary:
      r.channel_summary && typeof r.channel_summary === 'object' ? r.channel_summary : {},
    items: Array.isArray(r.items) ? r.items : [],
    notes: String(r.notes || ''),
    created_at: String(r.created_at || ''),
    updated_at: String(r.updated_at || ''),
  };
}

function normalizePackingRow(r: any): UniversalPackingRecord {
  return {
    id: String(r.id || ''),
    packing_no: String(r.packing_no || ''),
    source_type: (r.source_type || 'shopee') as UniversalOrderSource,
    source_label: String(r.source_label || UNIVERSAL_SOURCE_LABELS[(r.source_type || 'shopee') as UniversalOrderSource] || r.source_type || ''),
    order_id: String(r.order_id || ''),
    order_no: String(r.order_no || ''),
    tracking_no: String(r.tracking_no || ''),
    courier_name: String(r.courier_name || ''),
    recipient_name: String(r.recipient_name || ''),
    recipient_phone: String(r.recipient_phone || ''),
    operator_name: String(r.operator_name || ''),
    operator_username: String(r.operator_username || ''),
    station_name: String(r.station_name || ''),
    started_at: String(r.started_at || ''),
    completed_at: String(r.completed_at || ''),
    duration_sec: Number(r.duration_sec) || 0,
    status: (r.status === 'sebagian' || r.status === 'kendala' ? r.status : 'sesuai'),
    expected_qty: Number(r.expected_qty) || 0,
    scanned_qty: Number(r.scanned_qty) || 0,
    expected_items: Array.isArray(r.expected_items) ? r.expected_items : [],
    scanned_logs: Array.isArray(r.scanned_logs) ? r.scanned_logs : [],
    wrong_scan_count: Number(r.wrong_scan_count) || 0,
    photo_urls: Array.isArray(r.photo_urls) ? r.photo_urls : [],
    notes: String(r.notes || ''),
    handover_no: String(r.handover_no || ''),
    handed_over_at: String(r.handed_over_at || ''),
    created_at: String(r.created_at || ''),
    updated_at: String(r.updated_at || ''),
  };
}

export async function fetchUniversalHandoverSessions(
  forceRefresh = false
): Promise<UniversalHandoverSession[]> {
  if (!forceRefresh && handoverCache && Date.now() - handoverCache.ts < SWR_TTL_MS) {
    return handoverCache.list;
  }
  if (!forceRefresh && inflightHandover) {
    return inflightHandover;
  }

  const run = async (): Promise<UniversalHandoverSession[]> => {
    if (forceRefresh && handoverStorageMode === 'system_docs') {
      handoverStorageMode = 'unknown';
    }

    let baseList = handoverCache?.list || null;
    let baseWm = handoverCache?.watermark || '';
    let baseCount = handoverCache?.count || 0;

    if ((!baseList || !baseWm) && !forceRefresh) {
      const idb = await getLocalDbMeta<HandoverIdbSnap>(HANDOVER_IDB_KEY).catch(() => null);
      if (idb && Array.isArray(idb.list)) {
        baseList = idb.list;
        baseWm = idb.watermark || '';
        baseCount = Number(idb.count) || idb.list.length;
        if (idb.storageMode) handoverStorageMode = idb.storageMode;
        handoverCache = { list: baseList, watermark: baseWm, count: baseCount, ts: Date.now() - 10000 };
      }
    }

    if (handoverStorageMode !== 'system_docs') {
      try {
        if (!forceRefresh && baseList && baseWm) {
          const wm = await fetchFulfilmentWatermark('universal_handover_sessions', 'updated_at');
          if (wm && wm.latestMarker === baseWm && wm.totalCount === baseCount) {
            handoverStorageMode = 'table';
            handoverCache = { list: baseList, watermark: baseWm, count: baseCount, ts: Date.now() };
            return baseList;
          }
        }

        const rows = await fulfilmentSupabaseFetch<any[]>(
          'universal_handover_sessions',
          'GET',
          null,
          `select=${HANDOVER_COLS}&order=updated_at.desc&limit=300`
        );
        const list = (Array.isArray(rows) ? rows : []).map(normalizeHandoverRow);
        const wm = list.reduce((acc, r) => (r.updated_at > acc ? r.updated_at : acc), '');
        handoverStorageMode = 'table';
        handoverCache = { list, watermark: wm, count: list.length, ts: Date.now() };
        setLocalDbMeta(HANDOVER_IDB_KEY, {
          list,
          watermark: wm,
          count: list.length,
          storageMode: 'table',
        } satisfies HandoverIdbSnap).catch(() => {});
        return list;
      } catch (err) {
        if (!isFulfilmentMissingTableError(err)) {
          if (baseList) return baseList;
          throw err;
        }
        handoverStorageMode = 'system_docs';
      }
    }

    const docs = await getSystemDocs(HANDOVER_DOCS_SECTION, forceRefresh);
    let parsed: UniversalHandoverSession[] = [];
    if (docs.length > 0 && docs[0].content) {
      try {
        const arr = JSON.parse(docs[0].content);
        if (Array.isArray(arr)) parsed = arr.map(normalizeHandoverRow);
      } catch {}
    }
    const wm = docs[0]?.updated_at || parsed[0]?.updated_at || '';
    handoverStorageMode = 'system_docs';
    handoverCache = { list: parsed, watermark: wm, count: parsed.length, ts: Date.now() };
    setLocalDbMeta(HANDOVER_IDB_KEY, {
      list: parsed,
      watermark: wm,
      count: parsed.length,
      storageMode: 'system_docs',
    } satisfies HandoverIdbSnap).catch(() => {});
    return parsed;
  };

  inflightHandover = run().finally(() => {
    inflightHandover = null;
  });
  return inflightHandover;
}

export interface StagedHandoverScanEntry {
  scan_id: string;
  scanned_code: string;
  scanned_at: string;
  order: UniversalOrderRecord;
}

export async function commitUniversalHandoverSession(params: {
  entries: StagedHandoverScanEntry[];
  courierName: string;
  driverName?: string;
  vehicleNo?: string;
  notes?: string;
  operatorName: string;
  operatorUsername?: string;
}): Promise<{
  session: UniversalHandoverSession;
  syncWarnings: string[];
}> {
  const { entries } = params;
  if (!entries.length) {
    throw new Error('Belum ada paket yang di-scan untuk serah terima.');
  }

  const nowIso = new Date().toISOString();
  const handoverNo = generateUniversalHandoverNo();
  const handoverDate = nowIso.slice(0, 10);
  const jamDisplay = new Date(nowIso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const channelSummary: Record<string, number> = {};
  const courierCounter = new Map<string, number>();
  let totalPcs = 0;

  const sessionItems: UniversalHandoverItem[] = entries.map((e) => {
    const o = e.order;
    const pcs = o.items.reduce((s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty), 0);
    totalPcs += pcs;
    channelSummary[o.source_label] = (channelSummary[o.source_label] || 0) + 1;
    if (o.courier_name) {
      courierCounter.set(o.courier_name, (courierCounter.get(o.courier_name) || 0) + 1);
    }

    const itemsSummary = o.items
      .filter((it) => it.item_type !== 'packaging')
      .map((it) => `${it.sku} (${it.qty})`)
      .join(', ');

    const isOnline = isOnlineMarketplaceSource(o.source);
    return {
      scan_id: e.scan_id,
      scanned_code: e.scanned_code,
      scanned_at: e.scanned_at,
      source_type: o.source,
      source_label: o.source_label,
      order_id: o.raw_id,
      order_no: o.order_no,
      tracking_no: o.tracking_no || o.order_no,
      courier_name: o.courier_name,
      recipient_name: o.recipient_name,
      total_pcs: pcs,
      items_summary: itemsSummary,
      prev_status: o.current_status,
      next_status: isOnline ? 'ready_pickup' : o.source === 'ig_live' && o.tracking_no ? 'dikirim' : o.current_status,
      matched: true,
      daily_seq_no: o.daily_seq_no,
    };
  });

  const derivedCourier =
    params.courierName.trim() ||
    Array.from(courierCounter.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    'Ekspedisi';

  const newSession: UniversalHandoverSession = {
    id: `HO-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    handover_no: handoverNo,
    handover_date: handoverDate,
    courier_name: derivedCourier,
    driver_name: String(params.driverName || '').trim(),
    vehicle_no: String(params.vehicleNo || '').trim().toUpperCase(),
    operator_name: params.operatorName || 'Admin',
    operator_username: params.operatorUsername || '',
    total_packages: sessionItems.length,
    total_pcs: totalPcs,
    channel_summary: channelSummary,
    items: sessionItems,
    notes: String(params.notes || '').trim(),
    created_at: nowIso,
    updated_at: nowIso,
  };

  const syncWarnings: string[] = [];

  // 1. Pindahkan semua online_orders (Shopee, TikTok, Website, WooCommerce) -> Menunggu Pickup/Drop (ready_pickup)
  const onlineEntries = entries.filter((e) => isOnlineMarketplaceSource(e.order.source));
  if (onlineEntries.length > 0) {
    try {
      const onlineIds = onlineEntries.map((e) => e.order.raw_id);
      const marketplaces = Array.from(new Set(onlineEntries.map((e) => e.order.source as OnlineMarketplace)));
      await patchOnlineOrdersStatusDirect(onlineIds, 'ready_pickup', marketplaces, params.operatorName);
    } catch (err: any) {
      syncWarnings.push(`Gagal pindah status sebagian pesanan marketplace: ${err?.message || err}`);
    }
  }

  // 2. Manual Shipment / Alteration & Repair -> catat stempel serah kurir pada notes_paket
  const manualEntries = entries.filter(
    (e) => e.order.source === 'manual_shipment' || e.order.source === 'alteration_repair'
  );
  if (manualEntries.length > 0) {
    await Promise.all(
      manualEntries.map(async (e) => {
        try {
          const rows = await supabaseFetch<any[]>(
            'manual_shipment',
            'GET',
            null,
            `select=id,notes_paket&id=eq.${encodeURIComponent(e.order.raw_id)}&limit=1`
          );
          const prevNotes = String(rows?.[0]?.notes_paket || '').trim();
          const stamp = `[SERAH_KURIR: ${handoverNo} | ${jamDisplay} | ${params.operatorName}]`;
          const nextNotes = prevNotes ? `${prevNotes}\n${stamp}` : stamp;
          await supabaseFetch(
            'manual_shipment',
            'PATCH',
            { notes_paket: nextNotes, updated_at: nowIso },
            `id=eq.${encodeURIComponent(e.order.raw_id)}`
          );
        } catch (err: any) {
          syncWarnings.push(`Manual ${e.order.order_no}: ${err?.message || err}`);
        }
      })
    );
    invalidateManualShipmentsCache(false);
  }

  // 3. Retur Barang -> catat log serah terima di metadata notes_paket
  const returEntries = entries.filter((e) => e.order.source === 'retur_barang');
  if (returEntries.length > 0) {
    await Promise.all(
      returEntries.map(async (e) => {
        try {
          const tableName = 'retur_barang';
          const rows = await supabaseFetch<any[]>(
            tableName,
            'GET',
            null,
            `select=id,notes_paket&no_pesanan=eq.${encodeURIComponent(e.order.order_no)}&limit=1`
          ).catch(() => [] as any[]);
          if (rows && rows[0]) {
            const rawNotes = String(rows[0].notes_paket || '');
            const marker = '[RETUR_BARANG]:';
            const idx = rawNotes.indexOf(marker);
            let nextNotes = rawNotes;
            if (idx >= 0) {
              try {
                const meta = JSON.parse(rawNotes.slice(idx + marker.length).trim());
                const prevLogs = Array.isArray(meta.history_logs) ? meta.history_logs : [];
                meta.history_logs = [
                  ...prevLogs,
                  {
                    id: `ho_${Date.now()}`,
                    timestamp: nowIso,
                    actor: params.operatorName,
                    action: 'SERAH_TERIMA_KURIR',
                    details: `Diserahkan ke kurir (${handoverNo}) pukul ${jamDisplay}`,
                  },
                ];
                nextNotes = `${rawNotes.slice(0, idx)}${marker}${JSON.stringify(meta)}`;
              } catch {}
            } else {
              nextNotes = `${rawNotes ? rawNotes + '\n' : ''}[SERAH_KURIR: ${handoverNo} | ${jamDisplay}]`;
            }
            await supabaseFetch(
              tableName,
              'PATCH',
              { notes_paket: nextNotes, updated_at: nowIso },
              `no_pesanan=eq.${encodeURIComponent(e.order.order_no)}`
            );
          }
        } catch (err: any) {
          syncWarnings.push(`Retur ${e.order.order_no}: ${err?.message || err}`);
        }
      })
    );
    invalidateReturOrdersCache(false);
  }

  // 4. IG Live -> perbarui status ke dikirim bila ber-resi & masih siap_diproses/diproses
  const igEntries = entries.filter((e) => e.order.source === 'ig_live');
  if (igEntries.length > 0) {
    await Promise.all(
      igEntries.map(async (e) => {
        try {
          const st = String(e.order.current_status || '').toLowerCase();
          const shouldShip = Boolean(e.order.tracking_no) && (st === 'siap_diproses' || st === 'diproses');
          await supabaseFetch(
            'ig_live_orders',
            'PATCH',
            {
              ...(shouldShip ? { status: 'dikirim' } : {}),
              updated_at: nowIso,
            },
            `no_pesanan=eq.${encodeURIComponent(e.order.order_no)}`
          );
        } catch (err: any) {
          syncWarnings.push(`IG Live ${e.order.order_no}: ${err?.message || err}`);
        }
      })
    );
    invalidateIgLiveOrdersCache(false);
  }

  // 5. Simpan histori dokumen serah terima ke Supabase B (or system_docs fallback)
  const existing = await fetchUniversalHandoverSessions(false).catch(() => [] as UniversalHandoverSession[]);
  const updatedList = [newSession, ...existing].slice(0, MAX_HISTORY_DOCS_ROWS);

  let savedToTable = false;
  if (handoverStorageMode !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch('universal_handover_sessions', 'POST', [newSession], 'on_conflict=id', false);
      handoverStorageMode = 'table';
      savedToTable = true;
    } catch (err) {
      if (!isFulfilmentMissingTableError(err)) throw err;
      handoverStorageMode = 'system_docs';
    }
  }

  if (!savedToTable) {
    await saveSystemDoc({
      section_id: HANDOVER_DOCS_SECTION,
      content: JSON.stringify(updatedList),
      updated_by: params.operatorName,
      updated_at: nowIso,
    });
    handoverStorageMode = 'system_docs';
  }

  handoverCache = {
    list: updatedList,
    watermark: nowIso,
    count: updatedList.length,
    ts: Date.now(),
  };
  setLocalDbMeta(HANDOVER_IDB_KEY, {
    list: updatedList,
    watermark: nowIso,
    count: updatedList.length,
    storageMode: handoverStorageMode === 'system_docs' ? 'system_docs' : 'table',
  } satisfies HandoverIdbSnap).catch(() => {});

  // 6. Cross-stamp packing records (non-blocking)
  const targetOrderNos = Array.from(new Set(sessionItems.map((it) => it.order_no).filter(Boolean)));
  if (targetOrderNos.length > 0 && packingStorageMode !== 'system_docs') {
    const encList = targetOrderNos.map((v) => `"${v.replace(/"/g, '')}"`).join(',');
    fulfilmentSupabaseFetch(
      'universal_packing_records',
      'PATCH',
      { handover_no: handoverNo, handed_over_at: nowIso, updated_at: nowIso },
      `order_no=in.(${encList})`
    )
      .then(() => invalidateUniversalPackingCache(false))
      .catch(() => {});
  }

  return { session: newSession, syncWarnings };
}

export async function deleteUniversalHandoverSession(id: string, actor: string): Promise<void> {
  const existing = await fetchUniversalHandoverSessions(false).catch(() => [] as UniversalHandoverSession[]);
  const updatedList = existing.filter((s) => s.id !== id);
  const nowIso = new Date().toISOString();

  if (handoverStorageMode !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch('universal_handover_sessions', 'DELETE', null, `id=eq.${encodeURIComponent(id)}`);
      handoverStorageMode = 'table';
      handoverCache = { list: updatedList, watermark: nowIso, count: updatedList.length, ts: Date.now() };
      setLocalDbMeta(HANDOVER_IDB_KEY, {
        list: updatedList,
        watermark: nowIso,
        count: updatedList.length,
        storageMode: 'table',
      } satisfies HandoverIdbSnap).catch(() => {});
      return;
    } catch (err) {
      if (!isFulfilmentMissingTableError(err)) throw err;
      handoverStorageMode = 'system_docs';
    }
  }

  await saveSystemDoc({
    section_id: HANDOVER_DOCS_SECTION,
    content: JSON.stringify(updatedList),
    updated_by: actor || 'Admin',
    updated_at: nowIso,
  });
  handoverCache = { list: updatedList, watermark: nowIso, count: updatedList.length, ts: Date.now() };
  setLocalDbMeta(HANDOVER_IDB_KEY, {
    list: updatedList,
    watermark: nowIso,
    count: updatedList.length,
    storageMode: 'system_docs',
  } satisfies HandoverIdbSnap).catch(() => {});
}

export async function fetchUniversalPackingRecords(
  forceRefresh = false
): Promise<UniversalPackingRecord[]> {
  if (!forceRefresh && packingCache && Date.now() - packingCache.ts < SWR_TTL_MS) {
    return packingCache.list;
  }
  if (!forceRefresh && inflightPacking) {
    return inflightPacking;
  }

  const run = async (): Promise<UniversalPackingRecord[]> => {
    if (forceRefresh && packingStorageMode === 'system_docs') {
      packingStorageMode = 'unknown';
    }

    let baseList = packingCache?.list || null;
    let baseWm = packingCache?.watermark || '';
    let baseCount = packingCache?.count || 0;

    if ((!baseList || !baseWm) && !forceRefresh) {
      const idb = await getLocalDbMeta<PackingIdbSnap>(PACKING_IDB_KEY).catch(() => null);
      if (idb && Array.isArray(idb.list)) {
        baseList = idb.list;
        baseWm = idb.watermark || '';
        baseCount = Number(idb.count) || idb.list.length;
        if (idb.storageMode) packingStorageMode = idb.storageMode;
        packingCache = { list: baseList, watermark: baseWm, count: baseCount, ts: Date.now() - 10000 };
      }
    }

    if (packingStorageMode !== 'system_docs') {
      try {
        if (!forceRefresh && baseList && baseWm) {
          const wm = await fetchFulfilmentWatermark('universal_packing_records', 'updated_at');
          if (wm && wm.latestMarker === baseWm && wm.totalCount === baseCount) {
            packingStorageMode = 'table';
            packingCache = { list: baseList, watermark: baseWm, count: baseCount, ts: Date.now() };
            return baseList;
          }
        }

        const rows = await fulfilmentSupabaseFetch<any[]>(
          'universal_packing_records',
          'GET',
          null,
          `select=${PACKING_COLS}&order=updated_at.desc&limit=300`
        );
        const list = (Array.isArray(rows) ? rows : []).map(normalizePackingRow);
        const wm = list.reduce((acc, r) => (r.updated_at > acc ? r.updated_at : acc), '');
        packingStorageMode = 'table';
        packingCache = { list, watermark: wm, count: list.length, ts: Date.now() };
        setLocalDbMeta(PACKING_IDB_KEY, {
          list,
          watermark: wm,
          count: list.length,
          storageMode: 'table',
        } satisfies PackingIdbSnap).catch(() => {});
        return list;
      } catch (err) {
        if (!isFulfilmentMissingTableError(err)) {
          if (baseList) return baseList;
          throw err;
        }
        packingStorageMode = 'system_docs';
      }
    }

    const docs = await getSystemDocs(PACKING_DOCS_SECTION, forceRefresh);
    let parsed: UniversalPackingRecord[] = [];
    if (docs.length > 0 && docs[0].content) {
      try {
        const arr = JSON.parse(docs[0].content);
        if (Array.isArray(arr)) parsed = arr.map(normalizePackingRow);
      } catch {}
    }
    const wm = docs[0]?.updated_at || parsed[0]?.updated_at || '';
    packingStorageMode = 'system_docs';
    packingCache = { list: parsed, watermark: wm, count: parsed.length, ts: Date.now() };
    setLocalDbMeta(PACKING_IDB_KEY, {
      list: parsed,
      watermark: wm,
      count: parsed.length,
      storageMode: 'system_docs',
    } satisfies PackingIdbSnap).catch(() => {});
    return parsed;
  };

  inflightPacking = run().finally(() => {
    inflightPacking = null;
  });
  return inflightPacking;
}

export async function findExistingPackingByCode(
  orderNo: string,
  trackingNo?: string
): Promise<UniversalPackingRecord | null> {
  const cached = await fetchUniversalPackingRecords(false).catch(() => [] as UniversalPackingRecord[]);
  const orderUp = String(orderNo || '').trim().toUpperCase();
  const resiUp = String(trackingNo || '').trim().toUpperCase();
  const localMatch = cached.find(
    (r) =>
      (orderUp && r.order_no.toUpperCase() === orderUp) ||
      (resiUp && r.tracking_no.toUpperCase() === resiUp)
  );
  if (localMatch) return localMatch;

  if (packingStorageMode !== 'system_docs' && (orderUp || resiUp)) {
    try {
      const clauses: string[] = [];
      if (orderUp) clauses.push(`order_no.eq.${encodeURIComponent(orderNo.trim())}`);
      if (resiUp && resiUp !== orderUp) clauses.push(`tracking_no.eq.${encodeURIComponent((trackingNo || '').trim())}`);
      const rows = await fulfilmentSupabaseFetch<any[]>(
        'universal_packing_records',
        'GET',
        null,
        `select=${PACKING_COLS}&or=(${clauses.join(',')})&order=completed_at.desc&limit=1`
      );
      if (Array.isArray(rows) && rows[0]) {
        return normalizePackingRow(rows[0]);
      }
    } catch {}
  }
  return null;
}

export function createInitialPackingItems(order: UniversalOrderRecord): UniversalPackingExpectedItem[] {
  const bySku = new Map<string, UniversalPackingExpectedItem>();
  for (const it of order.items) {
    const skuKey = String(it.sku || it.nama_produk || '').trim().toUpperCase();
    const prev = bySku.get(skuKey);
    if (prev) {
      prev.expected_qty += Math.max(1, Number(it.qty) || 1);
    } else {
      bySku.set(skuKey, {
        sku: String(it.sku || '-').trim().toUpperCase(),
        nama_produk: it.nama_produk,
        size: it.size || '-',
        expected_qty: Math.max(1, Number(it.qty) || 1),
        scanned_qty: 0,
        item_type: it.item_type,
        check_mode: it.check_mode,
        checked_manual: false,
      });
    }
  }
  return Array.from(bySku.values());
}

export function applyPackingSkuScan(
  items: UniversalPackingExpectedItem[],
  rawBarcode: string
): {
  status: 'ok' | 'wrong_sku' | 'over_qty';
  updatedItems: UniversalPackingExpectedItem[];
  matchedItem?: UniversalPackingExpectedItem;
  cleanCode: string;
} {
  const cleanCode = sanitizeScanBarcodeInput(rawBarcode).toUpperCase();
  if (!cleanCode) {
    return { status: 'wrong_sku', updatedItems: items, cleanCode };
  }

  const idx = items.findIndex((it) => it.sku.trim().toUpperCase() === cleanCode);
  if (idx < 0) {
    return { status: 'wrong_sku', updatedItems: items, cleanCode };
  }

  const target = items[idx];
  if (target.scanned_qty >= target.expected_qty) {
    return { status: 'over_qty', updatedItems: items, matchedItem: target, cleanCode };
  }

  const next = items.map((it, i) =>
    i === idx ? { ...it, scanned_qty: it.scanned_qty + 1 } : it
  );
  return { status: 'ok', updatedItems: next, matchedItem: next[idx], cleanCode };
}

export async function saveUniversalPackingRecord(params: {
  order: UniversalOrderRecord;
  stationName: string;
  operatorName: string;
  operatorUsername?: string;
  startedAt: string;
  expectedItems: UniversalPackingExpectedItem[];
  scannedLogs: UniversalPackingScanLog[];
  wrongScanCount: number;
  photoUrls?: string[];
  notes?: string;
  overrideStatus?: 'sesuai' | 'sebagian' | 'kendala';
}): Promise<UniversalPackingRecord> {
  const nowIso = new Date().toISOString();
  const completedMs = new Date(nowIso).getTime();
  const startedMs = new Date(params.startedAt || nowIso).getTime();
  const durationSec = Math.max(1, Math.round((completedMs - startedMs) / 1000));

  const scanRequiredItems = params.expectedItems.filter((it) => it.check_mode !== 'manual_check');
  const expectedQty = scanRequiredItems.reduce((s, it) => s + it.expected_qty, 0);
  const scannedQty = scanRequiredItems.reduce((s, it) => s + Math.min(it.expected_qty, it.scanned_qty), 0);

  let computedStatus: 'sesuai' | 'sebagian' | 'kendala' = params.overrideStatus || 'sesuai';
  if (!params.overrideStatus) {
    if (scannedQty >= expectedQty && expectedQty > 0) {
      computedStatus = 'sesuai';
    } else if (scannedQty > 0) {
      computedStatus = 'sebagian';
    } else {
      computedStatus = 'kendala';
    }
  }

  const newRecord: UniversalPackingRecord = {
    id: `PACK-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    packing_no: generateUniversalPackingNo(),
    source_type: params.order.source,
    source_label: params.order.source_label,
    order_id: params.order.raw_id,
    order_no: params.order.order_no,
    tracking_no: params.order.tracking_no,
    courier_name: params.order.courier_name,
    recipient_name: params.order.recipient_name,
    recipient_phone: params.order.recipient_phone,
    operator_name: params.operatorName || 'Admin',
    operator_username: params.operatorUsername || '',
    station_name: params.stationName || 'Meja Packing 1',
    started_at: params.startedAt || nowIso,
    completed_at: nowIso,
    duration_sec: durationSec,
    status: computedStatus,
    expected_qty: expectedQty,
    scanned_qty: scannedQty,
    expected_items: params.expectedItems,
    scanned_logs: params.scannedLogs,
    wrong_scan_count: params.wrongScanCount,
    photo_urls: params.photoUrls || [],
    notes: String(params.notes || '').trim(),
    created_at: nowIso,
    updated_at: nowIso,
  };

  // Tandai status 'packed' pada online_orders bila masih di new / processing dan hasil sesuai
  if (
    isOnlineMarketplaceSource(params.order.source) &&
    computedStatus === 'sesuai' &&
    (params.order.current_status === 'new' || params.order.current_status === 'processing')
  ) {
    patchOnlineOrdersStatusDirect(
      [params.order.raw_id],
      'packed',
      [params.order.source],
      params.operatorName
    ).catch((err) => {
      console.warn('[UniversalPacking] Gagal update status packed online_orders:', err);
    });
  }

  const existing = await fetchUniversalPackingRecords(false).catch(() => [] as UniversalPackingRecord[]);
  const updatedList = [newRecord, ...existing].slice(0, MAX_HISTORY_DOCS_ROWS);

  let savedToTable = false;
  if (packingStorageMode !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch('universal_packing_records', 'POST', [newRecord], 'on_conflict=id', false);
      packingStorageMode = 'table';
      savedToTable = true;
    } catch (err) {
      if (!isFulfilmentMissingTableError(err)) throw err;
      packingStorageMode = 'system_docs';
    }
  }

  if (!savedToTable) {
    await saveSystemDoc({
      section_id: PACKING_DOCS_SECTION,
      content: JSON.stringify(updatedList),
      updated_by: params.operatorName,
      updated_at: nowIso,
    });
    packingStorageMode = 'system_docs';
  }

  packingCache = {
    list: updatedList,
    watermark: nowIso,
    count: updatedList.length,
    ts: Date.now(),
  };
  setLocalDbMeta(PACKING_IDB_KEY, {
    list: updatedList,
    watermark: nowIso,
    count: updatedList.length,
    storageMode: packingStorageMode === 'system_docs' ? 'system_docs' : 'table',
  } satisfies PackingIdbSnap).catch(() => {});

  return newRecord;
}

export async function deleteUniversalPackingRecord(id: string, actor: string): Promise<void> {
  const existing = await fetchUniversalPackingRecords(false).catch(() => [] as UniversalPackingRecord[]);
  const updatedList = existing.filter((r) => r.id !== id);
  const nowIso = new Date().toISOString();

  if (packingStorageMode !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch('universal_packing_records', 'DELETE', null, `id=eq.${encodeURIComponent(id)}`);
      packingStorageMode = 'table';
      packingCache = { list: updatedList, watermark: nowIso, count: updatedList.length, ts: Date.now() };
      setLocalDbMeta(PACKING_IDB_KEY, {
        list: updatedList,
        watermark: nowIso,
        count: updatedList.length,
        storageMode: 'table',
      } satisfies PackingIdbSnap).catch(() => {});
      return;
    } catch (err) {
      if (!isFulfilmentMissingTableError(err)) throw err;
      packingStorageMode = 'system_docs';
    }
  }

  await saveSystemDoc({
    section_id: PACKING_DOCS_SECTION,
    content: JSON.stringify(updatedList),
    updated_by: actor || 'Admin',
    updated_at: nowIso,
  });
  packingCache = { list: updatedList, watermark: nowIso, count: updatedList.length, ts: Date.now() };
  setLocalDbMeta(PACKING_IDB_KEY, {
    list: updatedList,
    watermark: nowIso,
    count: updatedList.length,
    storageMode: 'system_docs',
  } satisfies PackingIdbSnap).catch(() => {});
}
