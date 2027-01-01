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
  patchOnlineOrderTrackingNoDirect,
  normalizeStrictTrackingKey,
  buildStrictTrackingFormatCandidates,
} from './onlineFulfilmentService';
import { hasValidArData, isStandaloneArOrder } from '../utils/alterationUtils';
import {
  buildProductLookupMap,
  getGlobalProductCatalogMap,
  lookupProductBySku,
} from '../utils/productLookup';
import { uploadImageToGdrive } from './gdriveUpload';
import {
  invalidateManualShipmentsCache,
  markManualOrderPackedInDb,
  parseManualShipmentRow,
} from './gasManualShipment';
import {
  invalidateReturOrdersCache,
  markReturOrderPackedInDb,
} from './returBarangService';
import { invalidateIgLiveOrdersCache } from './igLiveService';
import {
  INTERNAL_REQUEST_STATUS_META,
  InternalRequestShipment,
  lookupInternalRequestShipmentByCode,
  markInternalRequestHandedOverInDb,
  markInternalRequestPackedInDb,
  patchInternalRequestTrackingNoDirect,
} from './internalRequestService';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import { recordActivity } from './activityLogService';

export type UniversalOrderSource =
  | 'shopee'
  | 'tiktok'
  | 'website'
  | 'woocommerce'
  | 'lazada'
  | 'ig_live'
  | 'manual_shipment'
  | 'alteration_repair'
  | 'retur_barang'
  | 'internal_request'
  | 'manual_packing';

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
  cancel_reason?: string;
  marketplace_status?: string;
  items: UniversalOrderItem[];
  raw_online_order?: OnlineOrder;
  offline_emergency?: boolean;
  manual_packing?: boolean;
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

export type PackingDiagnosticKind =
  | 'wrong_variant'
  | 'wrong_product'
  | 'scanned_tracking_no'
  | 'barcode_typo_expected'
  | 'barcode_typo_master'
  | 'unregistered_unknown'
  | 'catalog_loading';

export interface UniversalPackingScanLog {
  seq: number;
  sku: string;
  raw_code: string;
  nama_produk: string;
  size: string;
  scanned_at: string;
  result: 'ok' | 'wrong_sku' | 'unregistered_sku' | 'over_qty' | 'manual_adjust';
  note?: string;
  master_registered?: boolean;
  diagnostic_kind?: PackingDiagnosticKind;
  suggested_sku?: string;
  suggested_product?: string;
}

export interface PendingPackingPhoto {
  id: string;
  fileName: string;
  dataUrl: string;
  createdAt: string;
}

export interface WrongPackingScanDiagnosis {
  cleanCode: string;
  result: 'wrong_sku' | 'unregistered_sku';
  masterRegistered: boolean;
  diagnosticKind: PackingDiagnosticKind;
  namaProduk: string;
  size: string;
  bannerMsg: string;
  logNote: string;
  suggestedSku?: string;
  suggestedProduct?: string;
}

export interface QueuedPackingSubmission {
  id: string;
  created_at: string;
  order: UniversalOrderRecord;
  stationName: string;
  operatorName: string;
  operatorUsername?: string;
  startedAt: string;
  expectedItems: UniversalPackingExpectedItem[];
  scannedLogs: UniversalPackingScanLog[];
  wrongScanCount: number;
  photoUrls: string[];
  pendingPhotos: PendingPackingPhoto[];
  notes: string;
  overrideStatus?: 'sesuai' | 'sebagian' | 'kendala';
  previewRecord: UniversalPackingRecord;
  lastError?: string;
}

export interface QueuedHandoverSubmission {
  id: string;
  created_at: string;
  entries: StagedHandoverScanEntry[];
  courierName: string;
  driverName?: string;
  vehicleNo?: string;
  notes?: string;
  operatorName: string;
  operatorUsername?: string;
  previewSession: UniversalHandoverSession;
  lastError?: string;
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
  lazada: 'Lazada',
  ig_live: 'IG Live',
  manual_shipment: 'Manual Shipment',
  alteration_repair: 'Alteration & Repair',
  retur_barang: 'Retur Barang',
  internal_request: 'Internal Request',
  manual_packing: 'Scan Manual',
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
const RECENT_ORDERS_IDB_KEY = 'wms_universal_recent_orders_v1';
const PACKING_OUTBOX_IDB_KEY = 'wms_universal_packing_outbox_v1';
const HANDOVER_OUTBOX_IDB_KEY = 'wms_universal_handover_outbox_v1';

const SWR_TTL_MS = 60 * 1000;
const SEARCH_CACHE_TTL_MS = 15 * 1000;
const MAX_HISTORY_DOCS_ROWS = 300;

/**
 * Konversi ISO timestamp ke tanggal `YYYY-MM-DD` zona waktu WIB (UTC+7).
 * Mencegah transaksi jam 00:00–06:59 WIB terbaca mundur sebagai H-1 UTC.
 */
export function formatUtcToWibYmd(iso?: string): string {
  const raw = String(iso || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return raw.slice(0, 10);
  return new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
}

/**
 * Hitung batas awal & akhir hari WIB dalam format ISO UTC (`[startIso, endIso)`).
 */
export function getWibDateUtcRange(ymd: string): { startIso: string; endIso: string } | null {
  const clean = String(ymd || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const startMs = Date.parse(`${clean}T00:00:00+07:00`);
  if (!Number.isFinite(startMs)) return null;
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(startMs + 86400_000).toISOString(),
  };
}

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
): src is 'shopee' | 'tiktok' | 'website' | 'woocommerce' | 'lazada' {
  return src === 'shopee' || src === 'tiktok' || src === 'website' || src === 'woocommerce' || src === 'lazada';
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
    cancel_reason: ord.cancel_reason,
    marketplace_status: ord.marketplace_status,
    items,
    raw_online_order: ord,
  };
}

function parseJsonArraySafe(raw: unknown): any[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return [];
}

function insertStampBeforeMetadataTags(rawNotes: string, stamp: string): string {
  const cleanStamp = String(stamp || '').trim();
  const prev = String(rawNotes || '');
  if (!cleanStamp) return prev.trim();

  const tagMatch = prev.search(/\[(ALTERATION_REPAIR|HISTORI_LOGS|STORE_METADATA|RETUR_BARANG)\]:/);
  if (tagMatch === -1) {
    const trimmed = prev.trim();
    return trimmed ? `${trimmed}\n${cleanStamp}` : cleanStamp;
  }

  const head = prev.slice(0, tagMatch).trim();
  const tail = prev.slice(tagMatch).trimStart();
  return head ? `${head}\n${cleanStamp}\n${tail}` : `${cleanStamp}\n${tail}`;
}

function normalizeManualOrAlterRow(
  row: any,
  catalog?: Map<string, ProductItem> | ProductItem[] | null
): UniversalOrderRecord {
  const isRawDbRow =
    !row?.order_type ||
    (typeof row?.notes_paket === 'string' && row.notes_paket.includes('[ALTERATION_REPAIR]:'));
  let parsed: any = row;
  if (isRawDbRow) {
    try {
      const fromParser = parseManualShipmentRow(row);
      parsed = {
        ...row,
        ...fromParser,
        order_type: fromParser.order_type || row?.order_type,
        alteration_repair_data: fromParser.alteration_repair_data || row?.alteration_repair_data,
      };
    } catch {
      parsed = row;
    }
  }

  const isAlter = Boolean(parsed?.order_type === 'alteration_repair' || isStandaloneArOrder(parsed));
  const rawItems = parseJsonArraySafe(parsed?.items);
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

  const orderNo = String(parsed?.no_pesanan || parsed?.id || '').trim();
  const refRaw = String(parsed?.no_transaksi_customer || '').trim();
  const referenceOrderNo =
    refRaw && refRaw.toUpperCase() !== orderNo.toUpperCase() ? refRaw : undefined;

  const rawSt = String(parsed?.status || 'diterima').toLowerCase().trim();
  const isReadyPickup =
    Boolean(parsed?.is_packed || parsed?.packed_at || parsed?.packing_no) &&
    rawSt !== 'batal' &&
    rawSt !== 'dikirim' &&
    rawSt !== 'selesai' &&
    rawSt !== 'diambil';

  return {
    uid: `${isAlter ? 'alter' : 'manual'}:${parsed?.id || parsed?.no_pesanan}`,
    source: isAlter ? 'alteration_repair' : 'manual_shipment',
    source_label: isAlter ? 'Alteration & Repair' : 'Manual Shipment',
    raw_id: String(parsed?.id || parsed?.no_pesanan || ''),
    order_no: orderNo,
    reference_order_no: referenceOrderNo,
    tracking_no: String(parsed?.no_resi || '').trim(),
    courier_name: String(parsed?.jasa_kirim || parsed?.nama_pengirim || 'Kurir Store').trim(),
    courier_group: String(parsed?.jasa_kirim || (isAlter ? 'ALTERATION' : 'MANUAL')).toUpperCase(),
    recipient_name: String(parsed?.nama_tujuan || '-').trim(),
    recipient_phone: String(parsed?.no_telp_tujuan || '').trim(),
    shipping_address: String(parsed?.alamat_tujuan || '').trim(),
    current_status: isReadyPickup ? 'menunggu_pickup' : String(parsed?.status || 'diterima'),
    status_label: isReadyPickup ? 'MENUNGGU PICKUP/DROP' : String(parsed?.status || 'diterima').toUpperCase(),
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
  const meta = parseReturMetadataFromNotes(row?.notes_paket || '');
  // Per GEMINI.md §9, Retur CS (RTR-) WAJIB scan/pack produk_pengganti (bukan produk_pesanan)
  const dedicatedReplacement = parseJsonArraySafe(row?.produk_pengganti);
  const legacyItems = parseJsonArraySafe(row?.items);
  const metaReplacement = parseJsonArraySafe(meta?.produk_pengganti);

  const replacementRaw: any[] =
    dedicatedReplacement.length > 0
      ? dedicatedReplacement
      : legacyItems.length > 0
        ? legacyItems
        : metaReplacement;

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

  const orderNo = String(row?.no_retur || row?.no_pesanan || row?.id || '').trim();
  const refRaw = String(row?.no_pesanan_asal || row?.no_transaksi_customer || meta?.no_pesanan_asal || '').trim();
  const courierRaw = String(row?.opsi_pengiriman || row?.jasa_kirim || 'Kurir Retur').trim();

  return {
    uid: `retur:${row?.id || orderNo}`,
    source: 'retur_barang',
    source_label: 'Retur Barang',
    raw_id: String(row?.id || orderNo || ''),
    order_no: orderNo,
    reference_order_no: refRaw && refRaw.toUpperCase() !== orderNo.toUpperCase() ? refRaw : undefined,
    tracking_no: String(row?.no_resi || '').trim(),
    courier_name: courierRaw || 'Kurir Retur',
    courier_group: (courierRaw || 'RETUR').toUpperCase(),
    recipient_name: String(row?.nama_customer || row?.nama_tujuan || '-').trim(),
    recipient_phone: String(row?.no_hp || row?.no_telp_tujuan || '').trim(),
    shipping_address: String(row?.alamat_lengkap || row?.alamat_tujuan || '').trim(),
    current_status: String(row?.status || 'diterima'),
    status_label: String(row?.status || 'diterima').toUpperCase(),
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

  if (trackingUp && trackingUp === qUpper) {
    score += 100;
  } else if (trackingUp) {
    const compactQ = normalizeStrictTrackingKey(qUpper);
    if (compactQ.length >= 8 && normalizeStrictTrackingKey(trackingUp) === compactQ) {
      score += 95;
    }
  }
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

function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const name = String((err as any)?.name || '').toLowerCase();
  return (
    name === 'typeerror' ||
    name === 'aborterror' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('load failed') ||
    msg.includes('timeout') ||
    msg.includes('abort')
  );
}

function normalizeOcrConfusions(code: string): string {
  return code.replace(/O/g, '0').replace(/[IL]/g, '1');
}

function boundedEditDistance(a: string, b: string, maxDist = 2): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev = new Array(lb + 1);
  let curr = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function stripSizeTokensForProductCompare(name: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(xs|s|m|l|xl|xxl|xxxl|2xl|3xl|all size|all|default|one size)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pure 0-egress verification & barcode diagnostics whenever a scanned SKU does not match an order item:
 * 1) Checks whether operator accidentally scanned a tracking/order number.
 * 2) Checks Master Produk (`lookupProductBySku`) to identify product name & size, and detects wrong-size vs wrong-item.
 * 3) If unregistered in Master Produk, inspects OCR confusions (O/0, I/1), prefix/suffix truncation, or typos against
 *    both expected order items and the 28,000+ Master Produk map to catch barcode sticker / scanner issues.
 */
export function diagnoseWrongPackingScan(
  rawBarcode: string,
  expectedItems: UniversalPackingExpectedItem[],
  activeOrder: UniversalOrderRecord | null,
  productCatalog?: ProductItem[] | Map<string, ProductItem> | null
): WrongPackingScanDiagnosis {
  const cleanCode = sanitizeScanBarcodeInput(rawBarcode).toUpperCase();
  const orderLabel = activeOrder?.order_no || '-';

  // 1. Accidental resi / order number scan
  const actOrdUp = String(activeOrder?.order_no || '').trim().toUpperCase();
  const actTrkUp = String(activeOrder?.tracking_no || '').trim().toUpperCase();
  const actRefUp = String(activeOrder?.reference_order_no || '').trim().toUpperCase();
  const looksLikeWaybill =
    (actOrdUp && cleanCode === actOrdUp) ||
    (actTrkUp && cleanCode === actTrkUp) ||
    (actRefUp && cleanCode === actRefUp) ||
    /^SPXID[A-Z0-9]{8,}$/.test(cleanCode) ||
    /^IN-\d-[A-Z0-9]{8,}$/.test(cleanCode) ||
    (/^(SPX|JX|JP|JY|TKP|ID|JN|CM|TJ|NL|00|01)[A-Z0-9]{8,}$/.test(cleanCode) &&
      (cleanCode.match(/\d/g) || []).length >= 6) ||
    /^\d{12,}$/.test(cleanCode);

  if (looksLikeWaybill) {
    return {
      cleanCode,
      result: 'wrong_sku',
      masterRegistered: false,
      diagnosticKind: 'scanned_tracking_no',
      namaProduk: 'Barcode Resi / No. Pesanan',
      size: '-',
      bannerMsg: `TERSCAN BARCODE RESI / NO. PESANAN ("${cleanCode}"). Arahkan scanner ke barcode SKU pada tag baju.`,
      logNote: 'Terscan barcode resi/order, bukan SKU produk',
    };
  }

  // 2. Verify against Master Produk
  const master = lookupProductBySku(cleanCode, productCatalog);
  if (master.found) {
    const cleanScannedBase = stripSizeTokensForProductCompare(master.nama_produk);
    const scannedWords = cleanScannedBase.split(' ').filter(Boolean);
    const matchedSameModel = expectedItems.find((it) => {
      if (it.check_mode === 'manual_check') return false;
      const expBase = stripSizeTokensForProductCompare(it.nama_produk);
      if (!expBase || !cleanScannedBase) return false;
      if (expBase === cleanScannedBase) return true;
      const expWords = expBase.split(' ').filter(Boolean);
      const shared = scannedWords.filter((w) => w.length >= 3 && expWords.includes(w));
      return shared.length >= 2 || (scannedWords[0] && scannedWords[0] === expWords[0] && shared.length >= 1);
    });

    const sizeLabel = master.size && master.size !== '-' ? ` (${master.size})` : '';
    const fullMasterLabel = `${master.nama_produk}${sizeLabel}`;

    if (matchedSameModel) {
      const expSize = matchedSameModel.size && matchedSameModel.size !== '-' ? ` (${matchedSameModel.size})` : '';
      return {
        cleanCode,
        result: 'wrong_sku',
        masterRegistered: true,
        diagnosticKind: 'wrong_variant',
        namaProduk: master.nama_produk,
        size: master.size || '-',
        bannerMsg: `BEDA SIZE / VARIAN: "${cleanCode}" adalah ${fullMasterLabel} (terdaftar di Master Produk), sedangkan pesanan meminta ${matchedSameModel.nama_produk}${expSize} [${matchedSameModel.sku}].`,
        logNote: `Beda size/varian — diminta ${matchedSameModel.sku} (${matchedSameModel.size || '-'})`,
        suggestedSku: matchedSameModel.sku,
        suggestedProduct: `${matchedSameModel.nama_produk}${expSize}`,
      };
    }

    return {
      cleanCode,
      result: 'wrong_sku',
      masterRegistered: true,
      diagnosticKind: 'wrong_product',
      namaProduk: master.nama_produk,
      size: master.size || '-',
      bannerMsg: `SALAH BARANG: "${cleanCode}" adalah ${fullMasterLabel} (terdaftar di Master Produk), tetapi TIDAK ada di pesanan ${orderLabel}.`,
      logNote: `Terdaftar di Master Produk (${fullMasterLabel}), bukan item pesanan ini`,
    };
  }

  // 3. SKU NOT found in Master Produk -> diagnose barcode sticker / scanner / catalog
  const gMap =
    productCatalog instanceof Map && productCatalog.size > 0
      ? productCatalog
      : Array.isArray(productCatalog) && productCatalog.length > 0
        ? buildProductLookupMap(productCatalog)
        : getGlobalProductCatalogMap();

  if (!gMap || gMap.size === 0) {
    return {
      cleanCode,
      result: 'unregistered_sku',
      masterRegistered: false,
      diagnosticKind: 'catalog_loading',
      namaProduk: 'SKU Tidak Dikenali (Katalog Belum Siap)',
      size: '-',
      bannerMsg: `SKU TIDAK TERDAFTAR ("${cleanCode}"): Tidak ada di pesanan ${orderLabel}, dan katalog Master Produk masih dimuat untuk verifikasi barcode.`,
      logNote: 'Tidak ada di pesanan; katalog Master Produk belum dimuat',
    };
  }

  const ocrClean = normalizeOcrConfusions(cleanCode);

  // 3a. Compare closely against expected items on this order first (catches truncated/corrupted sticker on the right garment!)
  let bestExpected: { item: UniversalPackingExpectedItem; dist: number; reason: string } | null = null;
  for (const it of expectedItems) {
    const expSku = String(it.sku || '').trim().toUpperCase();
    if (!expSku || expSku === '-') continue;
    const ocrExp = normalizeOcrConfusions(expSku);
    if (ocrClean === ocrExp) {
      bestExpected = { item: it, dist: 1, reason: 'Karakter tertukar (O/0 atau I/1)' };
      break;
    }
    if (cleanCode.length >= 5 && (expSku.includes(cleanCode) || cleanCode.includes(expSku))) {
      const lenDiff = Math.abs(expSku.length - cleanCode.length);
      if (lenDiff <= 4 && (!bestExpected || lenDiff < bestExpected.dist)) {
        bestExpected = { item: it, dist: Math.max(1, lenDiff), reason: 'Barcode terpotong / karakter tambahan' };
      }
    }
    const d = boundedEditDistance(cleanCode, expSku, 2);
    if (d <= 2 && (!bestExpected || d < bestExpected.dist)) {
      bestExpected = { item: it, dist: d, reason: `Mirip ${d} karakter berbeda` };
    }
  }

  if (bestExpected) {
    const it = bestExpected.item;
    const sz = it.size && it.size !== '-' ? ` (${it.size})` : '';
    return {
      cleanCode,
      result: 'unregistered_sku',
      masterRegistered: false,
      diagnosticKind: 'barcode_typo_expected',
      namaProduk: 'SKU Tidak Terdaftar — Cek Stiker Barcode!',
      size: '-',
      suggestedSku: it.sku,
      suggestedProduct: `${it.nama_produk}${sz}`,
      bannerMsg: `SKU TIDAK TERDAFTAR ("${cleanCode}"): Kemungkinan kendala baca/cetak barcode! Mirip item pesanan ini: ${it.sku} (${it.nama_produk}${sz} · ${bestExpected.reason}). Periksa fisik stiker lalu scan ulang.`,
      logNote: `SKU tak terdaftar; mirip item pesanan ${it.sku} (${bestExpected.reason})`,
    };
  }

  // 3b. Compare across Master Produk keys for close barcode mismatch / typo
  let bestMaster: { sku: string; nama: string; size: string; dist: number; reason: string } | null = null;
  if (cleanCode.length >= 5) {
    for (const [mSku, mItem] of gMap.entries()) {
      if (Math.abs(mSku.length - cleanCode.length) > 2) continue;
      if (normalizeOcrConfusions(mSku) === ocrClean) {
        const mName = String(mItem.p || mItem.n || mSku).trim();
        const mSize = String(mItem.s || '-').trim() || '-';
        bestMaster = { sku: mSku, nama: mName, size: mSize, dist: 1, reason: 'O/0 atau I/1 tertukar' };
        break;
      }
      const d = boundedEditDistance(cleanCode, mSku, 2);
      if (d <= 2 && (!bestMaster || d < bestMaster.dist)) {
        const mName = String(mItem.p || mItem.n || mSku).trim();
        const mSize = String(mItem.s || '-').trim() || '-';
        bestMaster = { sku: mSku, nama: mName, size: mSize, dist: d, reason: `${d} karakter berbeda` };
        if (d === 1) break;
      }
    }
  }

  if (bestMaster) {
    const sz = bestMaster.size && bestMaster.size !== '-' ? ` (${bestMaster.size})` : '';
    return {
      cleanCode,
      result: 'unregistered_sku',
      masterRegistered: false,
      diagnosticKind: 'barcode_typo_master',
      namaProduk: 'SKU Tidak Terdaftar di Master Produk',
      size: '-',
      suggestedSku: bestMaster.sku,
      suggestedProduct: `${bestMaster.nama}${sz}`,
      bannerMsg: `SKU TIDAK TERDAFTAR ("${cleanCode}") di Master Produk! Cek stiker barcode (kemungkinan salah cetak / gagal baca) — mirip SKU Master ${bestMaster.sku} (${bestMaster.nama}${sz}).`,
      logNote: `Tak terdaftar di Master Produk · mirip ${bestMaster.sku} (${bestMaster.nama}${sz})`,
    };
  }

  return {
    cleanCode,
    result: 'unregistered_sku',
    masterRegistered: false,
    diagnosticKind: 'unregistered_unknown',
    namaProduk: 'SKU Tidak Terdaftar di Master Produk',
    size: '-',
    bannerMsg: `SKU TIDAK TERDAFTAR ("${cleanCode}"): Tidak ada di pesanan ${orderLabel} maupun Master Produk. Cek kondisi barcode (rusak/buram/salah tempel) atau daftarkan SKU di Master Produk.`,
    logNote: 'Tidak terdaftar di pesanan & tidak ditemukan di Master Produk',
  };
}

/**
 * Mencari pesanan dari cache lokal IndexedDB seluruh channel (0 Byte Egress, bisa jalan 100% offline).
 */
export async function searchOfflineCachedOrdersByCode(
  rawCode: string,
  catalog?: Map<string, ProductItem> | ProductItem[] | null
): Promise<UniversalOrderRecord[]> {
  const clean = sanitizeScanBarcodeInput(rawCode);
  if (!clean) return [];
  const cleanUp = clean.toUpperCase();
  const results: UniversalOrderRecord[] = [];
  const seen = new Set<string>();
  const addRec = (rec: UniversalOrderRecord) => {
    if (!seen.has(rec.uid)) {
      seen.add(rec.uid);
      results.push(rec);
    }
  };

  try {
    const recent = await getLocalDbMeta<UniversalOrderRecord[]>(RECENT_ORDERS_IDB_KEY).catch(() => null);
    if (Array.isArray(recent)) {
      for (const r of recent) {
        if (!r) continue;
        if (
          String(r.tracking_no || '').trim().toUpperCase() === cleanUp ||
          String(r.order_no || '').trim().toUpperCase() === cleanUp ||
          String(r.reference_order_no || '').trim().toUpperCase() === cleanUp
        ) {
          addRec(r);
        }
      }
    }

    const onlineKeys = [
      'wms_online_orders_b_idb_v2',
      'wms_online_orders_b_idb_v2_tiktok',
      'wms_online_orders_b_idb_v2_website',
      'wms_online_orders_b_idb_v2_woocommerce',
      'wms_online_orders_b_idb_v2_lazada',
    ];
    for (const k of onlineKeys) {
      const snap = await getLocalDbMeta<{ orders?: OnlineOrder[] }>(k).catch(() => null);
      if (Array.isArray(snap?.orders)) {
        for (const o of snap.orders) {
          if (
            String(o.tracking_no || '').trim().toUpperCase() === cleanUp ||
            String(o.order_no || '').trim().toUpperCase() === cleanUp
          ) {
            addRec(normalizeOnlineOrder(o, catalog));
          }
        }
      }
    }

    const manualSnap = await getLocalDbMeta<{ orders?: any[] }>('wms_manual_shipments_v2').catch(() => null);
    if (Array.isArray(manualSnap?.orders)) {
      for (const m of manualSnap.orders) {
        if (
          String(m.no_pesanan || '').trim().toUpperCase() === cleanUp ||
          String(m.no_resi || '').trim().toUpperCase() === cleanUp ||
          String(m.no_transaksi_customer || '').trim().toUpperCase() === cleanUp
        ) {
          if (String(m.no_pesanan || '').trim().toUpperCase().startsWith('RTR-')) {
            addRec(normalizeReturRow(m, catalog));
          } else {
            addRec(normalizeManualOrAlterRow(m, catalog));
          }
        }
      }
    }

    const returSnap = await getLocalDbMeta<{ orders?: any[] }>('wms_retur_orders_v1').catch(() => null);
    if (Array.isArray(returSnap?.orders)) {
      for (const r of returSnap.orders) {
        if (
          String(r.no_retur || '').trim().toUpperCase() === cleanUp ||
          String(r.no_pesanan || '').trim().toUpperCase() === cleanUp ||
          String(r.no_resi || '').trim().toUpperCase() === cleanUp ||
          String(r.no_pesanan_asal || '').trim().toUpperCase() === cleanUp ||
          String(r.no_transaksi_customer || '').trim().toUpperCase() === cleanUp
        ) {
          addRec(normalizeReturRow(r, catalog));
        }
      }
    }

    const igSnap = await getLocalDbMeta<{ orders?: any[] }>('wms_ig_live_orders_v1').catch(() => null);
    if (Array.isArray(igSnap?.orders)) {
      for (const ig of igSnap.orders) {
        if (
          String(ig.no_pesanan || '').trim().toUpperCase() === cleanUp ||
          String(ig.no_resi || '').trim().toUpperCase() === cleanUp
        ) {
          addRec(normalizeIgLiveRow(ig, catalog));
        }
      }
    }
  } catch {}

  // Fallback super ketat di cache offline HANYA jika exact match 0 hasil & hanya variasi spasi/'-'
  if (results.length === 0) {
    const compactQ = normalizeStrictTrackingKey(cleanUp);
    if (compactQ.length >= 8 && /^[A-Z0-9\s-]+$/.test(cleanUp)) {
      const isStrictResiMatch = (val?: string | null) =>
        Boolean(val) && normalizeStrictTrackingKey(String(val)) === compactQ;
      try {
        const recent = await getLocalDbMeta<UniversalOrderRecord[]>(RECENT_ORDERS_IDB_KEY).catch(() => null);
        if (Array.isArray(recent)) {
          for (const r of recent) {
            if (r && isStrictResiMatch(r.tracking_no)) addRec(r);
          }
        }
        const onlineKeys = [
          'wms_online_orders_b_idb_v2',
          'wms_online_orders_b_idb_v2_tiktok',
          'wms_online_orders_b_idb_v2_website',
          'wms_online_orders_b_idb_v2_woocommerce',
          'wms_online_orders_b_idb_v2_lazada',
        ];
        for (const k of onlineKeys) {
          const snap = await getLocalDbMeta<{ orders?: OnlineOrder[] }>(k).catch(() => null);
          if (Array.isArray(snap?.orders)) {
            for (const o of snap.orders) {
              if (isStrictResiMatch(o.tracking_no)) addRec(normalizeOnlineOrder(o, catalog));
            }
          }
        }
        const manualSnap = await getLocalDbMeta<{ orders?: any[] }>('wms_manual_shipments_v2').catch(() => null);
        if (Array.isArray(manualSnap?.orders)) {
          for (const m of manualSnap.orders) {
            if (isStrictResiMatch(m.no_resi)) {
              if (String(m.no_pesanan || '').trim().toUpperCase().startsWith('RTR-')) {
                addRec(normalizeReturRow(m, catalog));
              } else {
                addRec(normalizeManualOrAlterRow(m, catalog));
              }
            }
          }
        }
        const returSnap = await getLocalDbMeta<{ orders?: any[] }>('wms_retur_orders_v1').catch(() => null);
        if (Array.isArray(returSnap?.orders)) {
          for (const r of returSnap.orders) {
            if (isStrictResiMatch(r.no_resi)) addRec(normalizeReturRow(r, catalog));
          }
        }
        const igSnap = await getLocalDbMeta<{ orders?: any[] }>('wms_ig_live_orders_v1').catch(() => null);
        if (Array.isArray(igSnap?.orders)) {
          for (const ig of igSnap.orders) {
            if (isStrictResiMatch(ig.no_resi)) addRec(normalizeIgLiveRow(ig, catalog));
          }
        }
      } catch {}
    }
  }

  results.sort((a, b) => scoreMatchedRecord(b, cleanUp) - scoreMatchedRecord(a, cleanUp));
  return results;
}

async function cacheLookupOrdersLocally(records: UniversalOrderRecord[]): Promise<void> {
  if (!records.length) return;
  try {
    const prev = (await getLocalDbMeta<UniversalOrderRecord[]>(RECENT_ORDERS_IDB_KEY).catch(() => null)) || [];
    const byUid = new Map<string, UniversalOrderRecord>();
    for (const r of records) {
      if (!r || !r.uid) continue;
      const { raw_online_order: _omit, ...slim } = r;
      byUid.set(r.uid, slim as UniversalOrderRecord);
    }
    for (const r of prev) {
      if (r && r.uid && !byUid.has(r.uid)) byUid.set(r.uid, r);
    }
    await setLocalDbMeta(RECENT_ORDERS_IDB_KEY, Array.from(byUid.values()).slice(0, 500));
  } catch {}
}

export function createManualPackingSessionOrder(params?: {
  refCode?: string;
  trackingNo?: string;
  channelLabel?: string;
  recipientName?: string;
}): UniversalOrderRecord {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const cleanRef = sanitizeScanBarcodeInput(params?.refCode || '').toUpperCase();
  const cleanTracking = sanitizeScanBarcodeInput(params?.trackingNo || cleanRef).toUpperCase();
  const cleanChannel = String(params?.channelLabel || '').trim();
  const cleanRecipient = String(params?.recipientName || '').trim();
  const orderNo = cleanRef || `PACK-MAN-${stamp}`;

  return {
    uid: `manual_packing:${orderNo}:${Date.now()}`,
    source: 'manual_packing',
    source_label: cleanChannel ? `Scan Manual · ${cleanChannel}` : 'Scan Manual',
    raw_id: orderNo,
    order_no: orderNo,
    tracking_no: cleanTracking,
    courier_name: cleanChannel || 'Dokumentasi Manual',
    courier_group: 'MANUAL',
    recipient_name: cleanRecipient || '-',
    recipient_phone: '',
    shipping_address: '',
    current_status: 'manual',
    status_label: 'SCAN MANUAL',
    items: [],
    manual_packing: true,
  };
}

export function createOfflineEmergencyOrder(rawCode: string): UniversalOrderRecord {
  const clean = sanitizeScanBarcodeInput(rawCode).toUpperCase();
  return {
    uid: `offline:${clean}:${Date.now()}`,
    source: 'shopee',
    source_label: 'Offline (Menunggu Sinkron)',
    raw_id: clean,
    order_no: clean,
    tracking_no: clean,
    courier_name: 'Menunggu Sinkronisasi',
    courier_group: 'OFFLINE',
    recipient_name: '(Data dimuat saat online)',
    recipient_phone: '',
    shipping_address: '',
    current_status: 'processing',
    status_label: 'SCAN OFFLINE',
    items: [],
    offline_emergency: true,
  };
}

/**
 * Pra-muat cache IndexedDB semua channel pesanan agar Scan Packing / Serah Terima siap 100% offline.
 * Hanya dipanggil saat operator menekan tombol "Siapkan Offline" secara eksplisit.
 */
export async function warmUniversalOfflineOrdersCache(
  onProgress?: (msg: string) => void
): Promise<{ totalCachedOrders: number; summary: string }> {
  onProgress?.('Menyinkronkan data pesanan ke memori lokal (Shopee, TikTok, Website, Manual, IG Live, Retur)...');
  const [onlineMod, manualMod, returMod, igMod] = await Promise.all([
    import('./onlineFulfilmentService'),
    import('./gasManualShipment'),
    import('./returBarangService'),
    import('./igLiveService'),
  ]);

  const [shopeeRes, tiktokRes, webRes, wooRes, lazadaRes, manualRes, returRes, igRes] = await Promise.all([
    onlineMod.fetchOnlineOrders(false, 'shopee').catch(() => ({ orders: [] })),
    onlineMod.fetchOnlineOrders(false, 'tiktok').catch(() => ({ orders: [] })),
    onlineMod.fetchOnlineOrders(false, 'website').catch(() => ({ orders: [] })),
    onlineMod.fetchOnlineOrders(false, 'woocommerce').catch(() => ({ orders: [] })),
    onlineMod.fetchOnlineOrders(false, 'lazada').catch(() => ({ orders: [] })),
    manualMod.fetchManualShipments(false).catch(() => [] as any[]),
    returMod.fetchReturOrders(false).catch(() => [] as any[]),
    igMod.fetchIgLiveOrdersFromSupabase(false).catch(() => [] as any[]),
  ]);

  const counts = {
    shopee: shopeeRes?.orders?.length || 0,
    tiktok: tiktokRes?.orders?.length || 0,
    website: webRes?.orders?.length || 0,
    woo: wooRes?.orders?.length || 0,
    lazada: lazadaRes?.orders?.length || 0,
    manual: Array.isArray(manualRes) ? manualRes.length : 0,
    retur: Array.isArray(returRes) ? returRes.length : 0,
    ig: Array.isArray(igRes) ? igRes.length : 0,
  };
  const totalCachedOrders =
    counts.shopee +
    counts.tiktok +
    counts.website +
    counts.woo +
    counts.lazada +
    counts.manual +
    counts.retur +
    counts.ig;
  const summary = `Siap offline: ${totalCachedOrders.toLocaleString('id-ID')} pesanan tersimpan lokal (Shopee ${counts.shopee}, TikTok ${counts.tiktok}, Web ${counts.website}, Woo ${counts.woo}, Lazada ${counts.lazada}, Manual ${counts.manual}, Retur ${counts.retur}, IG ${counts.ig}).`;
  return { totalCachedOrders, summary };
}

/**
 * Mencari pesanan secara universal lintas Shopee, TikTok, Website, WooCommerce,
 * IG Live, Manual Shipment, Alteration & Repair, dan Retur Barang (otomatis fallback ke cache lokal saat offline).
 */
export async function lookupUniversalOrderByCode(
  rawCode: string,
  options?: {
    prefetchedOnlineOrders?: OnlineOrder[];
    productCatalog?: ProductItem[] | Map<string, ProductItem> | null;
  }
): Promise<{
  bestMatch: UniversalOrderRecord | null;
  candidates: UniversalOrderRecord[];
  fromOfflineCache?: boolean;
  lookupError?: string;
  failedSources?: string[];
}> {
  const clean = sanitizeScanBarcodeInput(rawCode);
  if (!clean) return { bestMatch: null, candidates: [] };

  const cleanUpper = clean.toUpperCase();
  const safeClean = clean.replace(/[*(),]/g, '');
  const safeUpper = safeClean.toUpperCase();
  const hasLowercase = safeClean !== safeUpper;
  const encUpper = encodeURIComponent(safeUpper);
  const encRaw = encodeURIComponent(safeClean);
  const eqVals = hasLowercase ? [encUpper, encRaw] : [encUpper];
  const buildOrEq = (cols: string[]) =>
    cols.flatMap((c) => eqVals.map((v) => `${c}.eq.${v}`)).join(',');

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

  // Offline shortcut (zero hanging network calls when offline)
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isOffline && candidates.length === 0) {
    const cachedList = await searchOfflineCachedOrdersByCode(clean, options?.productCatalog);
    return { bestMatch: cachedList[0] || null, candidates: cachedList, fromOfflineCache: true };
  }

  const normalizeInternalRequestRow = (
    s: InternalRequestShipment
  ): UniversalOrderRecord => {
    const hasPendingChange = s.pending_change_request?.status === 'pending';
    const items: UniversalOrderItem[] = (s.items || [])
      .filter((it) => it.item_status !== 'cancelled' && it.item_status !== 'sold_out')
      .map((it) => {
        if (it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG') {
          const enriched = enrichItemMaster(it.sku, it.nama_produk, it.size, options?.productCatalog);
          return {
            sku: enriched.sku,
            nama_produk: enriched.nama_produk,
            size: enriched.size,
            qty: Math.max(1, Number(it.qty) || 1),
            item_type: 'sale',
            check_mode: 'scan',
          };
        }
        return {
          sku: 'NON-CATALOG',
          nama_produk: it.nama_produk || 'Item Non-Jualan',
          size: it.size || '-',
          qty: Math.max(1, Number(it.qty) || 1),
          item_type: 'gift',
          check_mode: 'manual_check',
        };
      });
    return {
      uid: `internal_request:${s.id || s.shipment_no}`,
      raw_id: String(s.id || s.shipment_no),
      source: 'internal_request',
      source_label: 'Internal Request',
      order_no: s.shipment_no,
      reference_order_no: s.request_no || undefined,
      tracking_no: String(s.tracking_no || '').trim(),
      courier_name: String(s.courier_name || '-').trim(),
      courier_group: String(s.courier_type || '').toUpperCase(),
      recipient_name: String(s.recipient_name || '-').trim(),
      recipient_phone: String(s.recipient_phone || '').trim(),
      shipping_address: String(s.recipient_address || '').trim(),
      daily_seq_no: s.daily_seq_no ?? undefined,
      batch_id: s.batch_id || undefined,
      current_status: hasPendingChange ? 'pending' : s.wms_status,
      status_label: hasPendingChange
        ? 'Ada Pengajuan Perubahan'
        : INTERNAL_REQUEST_STATUS_META[s.wms_status]?.label || s.wms_status,
      pending_reason: hasPendingChange
        ? `Pengajuan perubahan Marketing: ${s.pending_change_request?.reason || '-'}`
        : undefined,
      hold_reason: s.stock_issue_note || undefined,
      items,
    };
  };

  const failedSources: string[] = [];
  const shouldQueryOnline = candidates.length === 0;
  const [onlineRows, manualRows, returRows, igLiveRows, internalRows] = await Promise.all([
    shouldQueryOnline
      ? searchOnlineOrdersByTrackingOrOrderNo(safeClean).catch(() => {
          failedSources.push('Pesanan Online');
          return [] as OnlineOrder[];
        })
      : Promise.resolve([] as OnlineOrder[]),
    supabaseFetch<any[]>(
      'manual_shipment',
      'GET',
      null,
      `select=id,no_pesanan,nama_pengirim,nama_tujuan,no_telp_tujuan,alamat_tujuan,jasa_kirim,no_resi,no_transaksi_customer,status,notes_paket,items,created_at,updated_at&or=(${buildOrEq(['no_pesanan', 'no_resi', 'no_transaksi_customer'])})&status=neq.DELETED&limit=5`
    ).catch(() => {
      failedSources.push('Manual Shipment');
      return [] as any[];
    }),
    supabaseFetch<any[]>(
      'retur_barang',
      'GET',
      null,
      `select=id,no_retur,no_pesanan_asal,outlet_order,nama_customer,no_hp,alamat_lengkap,opsi_pengiriman,no_resi,produk_pengganti,status,created_at,updated_at&or=(${buildOrEq(['no_retur', 'no_resi', 'no_pesanan_asal'])})&status=neq.DELETED&limit=5`
    ).catch(() => {
      failedSources.push('Retur Barang');
      return [] as any[];
    }),
    supabaseFetch<any[]>(
      'ig_live_orders',
      'GET',
      null,
      `select=no_pesanan,nama_pembeli,username_ig,no_telp,alamat_lengkap,ekspedisi,layanan,no_resi,status,items,updated_at&or=(${buildOrEq(['no_pesanan', 'no_resi'])})&limit=5`
    ).catch(() => {
      failedSources.push('IG Live');
      return [] as any[];
    }),
    lookupInternalRequestShipmentByCode(safeClean).catch(() => {
      return [] as InternalRequestShipment[];
    }),
  ]);
  const anyNetworkFailed = failedSources.length > 0;

  for (const ir of Array.isArray(internalRows) ? internalRows : []) {
    pushCandidate(normalizeInternalRequestRow(ir));
  }

  for (const o of Array.isArray(onlineRows) ? onlineRows : []) {
    pushCandidate(normalizeOnlineOrder(o, options?.productCatalog));
  }

  const returOrderNos = new Set<string>();
  for (const r of Array.isArray(returRows) ? returRows : []) {
    const rCode = String(r?.no_retur || r?.no_pesanan || '').trim().toUpperCase();
    if (rCode) returOrderNos.add(rCode);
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

  // Jika exact lookup 0 hasil di semua tabel, jalankan fallback format pemisah (spasi/'-') super ketat
  // khusus untuk manual_shipment / retur_barang / ig_live_orders (online_orders sudah ditangani di searchOnlineOrdersByTrackingOrOrderNo)
  if (candidates.length === 0) {
    const strictAlts = buildStrictTrackingFormatCandidates(safeClean);
    if (strictAlts.length > 0) {
      const expectedKey = normalizeStrictTrackingKey(safeClean);
      const resiOr = strictAlts.map((alt) => `no_resi.eq.${encodeURIComponent(alt)}`).join(',');
      const [altManual, altRetur, altIg] = await Promise.all([
        supabaseFetch<any[]>(
          'manual_shipment',
          'GET',
          null,
          `select=id,no_pesanan,nama_pengirim,nama_tujuan,no_telp_tujuan,alamat_tujuan,jasa_kirim,no_resi,no_transaksi_customer,status,notes_paket,items,created_at,updated_at&or=(${resiOr})&status=neq.DELETED&limit=5`
        ).catch(() => [] as any[]),
        supabaseFetch<any[]>(
          'retur_barang',
          'GET',
          null,
          `select=id,no_retur,no_pesanan_asal,outlet_order,nama_customer,no_hp,alamat_lengkap,opsi_pengiriman,no_resi,produk_pengganti,status,created_at,updated_at&or=(${resiOr})&status=neq.DELETED&limit=5`
        ).catch(() => [] as any[]),
        supabaseFetch<any[]>(
          'ig_live_orders',
          'GET',
          null,
          `select=no_pesanan,nama_pembeli,username_ig,no_telp,alamat_lengkap,ekspedisi,layanan,no_resi,status,items,updated_at&or=(${resiOr})&limit=5`
        ).catch(() => [] as any[]),
      ]);
      for (const r of Array.isArray(altRetur) ? altRetur : []) {
        if (normalizeStrictTrackingKey(r?.no_resi || '') === expectedKey) {
          pushCandidate(normalizeReturRow(r, options?.productCatalog));
        }
      }
      for (const m of Array.isArray(altManual) ? altManual : []) {
        if (normalizeStrictTrackingKey(m?.no_resi || '') === expectedKey) {
          const noPes = String(m?.no_pesanan || '').trim().toUpperCase();
          if (noPes.startsWith('RTR-')) {
            if (!returOrderNos.has(noPes)) pushCandidate(normalizeReturRow(m, options?.productCatalog));
          } else {
            pushCandidate(normalizeManualOrAlterRow(m, options?.productCatalog));
          }
        }
      }
      for (const ig of Array.isArray(altIg) ? altIg : []) {
        if (normalizeStrictTrackingKey(ig?.no_resi || '') === expectedKey) {
          pushCandidate(normalizeIgLiveRow(ig, options?.productCatalog));
        }
      }
    }
  }

  // Fallback case-insensitive eksak (tanpa wildcard) pada tabel kecil Supabase A bila exact eq belum menemukan hasil
  if (candidates.length === 0 && safeUpper.length >= 4 && !isOffline) {
    const encIlike = encodeURIComponent(safeUpper);
    const [ciManual, ciRetur, ciIg] = await Promise.all([
      supabaseFetch<any[]>(
        'manual_shipment',
        'GET',
        null,
        `select=id,no_pesanan,nama_pengirim,nama_tujuan,no_telp_tujuan,alamat_tujuan,jasa_kirim,no_resi,no_transaksi_customer,status,notes_paket,items,created_at,updated_at&or=(no_pesanan.ilike.${encIlike},no_resi.ilike.${encIlike},no_transaksi_customer.ilike.${encIlike})&status=neq.DELETED&limit=5`
      ).catch(() => [] as any[]),
      supabaseFetch<any[]>(
        'retur_barang',
        'GET',
        null,
        `select=id,no_retur,no_pesanan_asal,outlet_order,nama_customer,no_hp,alamat_lengkap,opsi_pengiriman,no_resi,produk_pengganti,status,created_at,updated_at&or=(no_retur.ilike.${encIlike},no_resi.ilike.${encIlike},no_pesanan_asal.ilike.${encIlike})&status=neq.DELETED&limit=5`
      ).catch(() => [] as any[]),
      supabaseFetch<any[]>(
        'ig_live_orders',
        'GET',
        null,
        `select=no_pesanan,nama_pembeli,username_ig,no_telp,alamat_lengkap,ekspedisi,layanan,no_resi,status,items,updated_at&or=(no_pesanan.ilike.${encIlike},no_resi.ilike.${encIlike})&limit=5`
      ).catch(() => [] as any[]),
    ]);
    for (const r of Array.isArray(ciRetur) ? ciRetur : []) {
      const rCode = String(r?.no_retur || r?.no_pesanan || '').trim().toUpperCase();
      if (rCode) returOrderNos.add(rCode);
      pushCandidate(normalizeReturRow(r, options?.productCatalog));
    }
    for (const m of Array.isArray(ciManual) ? ciManual : []) {
      const noPes = String(m?.no_pesanan || '').trim().toUpperCase();
      if (noPes.startsWith('RTR-')) {
        if (!returOrderNos.has(noPes)) pushCandidate(normalizeReturRow(m, options?.productCatalog));
      } else {
        pushCandidate(normalizeManualOrAlterRow(m, options?.productCatalog));
      }
    }
    for (const ig of Array.isArray(ciIg) ? ciIg : []) {
      pushCandidate(normalizeIgLiveRow(ig, options?.productCatalog));
    }
  }

  // Fallback ke cache lokal jika offline / error / belum ada hasil online
  let fromOfflineCache = false;
  if (candidates.length === 0) {
    const cachedList = await searchOfflineCachedOrdersByCode(clean, options?.productCatalog);
    for (const c of cachedList) pushCandidate(c);
    if (cachedList.length > 0 || anyNetworkFailed) fromOfflineCache = true;
  } else {
    cacheLookupOrdersLocally(candidates.slice(0, 5)).catch(() => {});
  }

  const lookupError = anyNetworkFailed
    ? `Koneksi ke sumber data (${failedSources.join(', ')}) sedang sibuk atau terputus.`
    : undefined;

  candidates.sort((a, b) => scoreMatchedRecord(b, cleanUpper) - scoreMatchedRecord(a, cleanUpper));
  return {
    bestMatch: candidates[0] || null,
    candidates,
    fromOfflineCache,
    lookupError,
    failedSources: failedSources.length > 0 ? failedSources : undefined,
  };
}

/**
 * Menautkan No. Resi ke pesanan yang ditemukan via No. Pesanan ketika `tracking_no` masih kosong,
 * menggunakan surgical PATCH per sumber (~200B) tanpa menimpa resi yang sudah ada.
 */
/**
 * Validasi dasar agar nomor resi yang ditautkan manual tidak tertukar dengan:
 * (1) Nomor Pesanan (Shopee/TikTok/sama dengan order_no), atau
 * (2) Prefix resi ekspedisi lain yang jelas bertentangan dengan kurir pesanan.
 */
export function validateTrackingNoForOrder(
  rawTrackingNo: string,
  order: Pick<UniversalOrderRecord, 'order_no' | 'courier_name'>
): { ok: boolean; reason?: string } {
  const cleanResi = sanitizeScanBarcodeInput(rawTrackingNo).toUpperCase();
  if (!cleanResi) {
    return { ok: false, reason: 'Nomor resi kosong.' };
  }

  const orderNoUp = String(order.order_no || '').trim().toUpperCase();
  if (orderNoUp && cleanResi === orderNoUp) {
    return {
      ok: false,
      reason: `Kode "${cleanResi}" sama dengan No. Pesanan, bukan nomor resi ekspedisi.`,
    };
  }

  // Pola No. Pesanan Shopee (YYMMDD + 8 alfanumerik dengan huruf)
  if (
    /^2[4-9](0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z0-9]{8}$/.test(cleanResi) &&
    /[A-Z]/.test(cleanResi.slice(6))
  ) {
    return {
      ok: false,
      reason: `Kode "${cleanResi}" terdeteksi sebagai No. Pesanan Shopee, bukan nomor resi.`,
    };
  }

  // Pola No. Pesanan TikTok (18 digit dimulai 57/58)
  if (/^5[78]\d{16}$/.test(cleanResi)) {
    return {
      ok: false,
      reason: `Kode "${cleanResi}" terdeteksi sebagai No. Pesanan TikTok, bukan nomor resi.`,
    };
  }

  const courierUp = String(order.courier_name || '').trim().toUpperCase();
  const isInstantOrSameday =
    courierUp.includes('INSTANT') || courierUp.includes('SAMEDAY') || courierUp.includes('SAME DAY');
  const isJne = courierUp.includes('JNE');
  const isJnt = courierUp.includes('J&T') || courierUp.includes('JNT');

  const looksLikeJneResi = /^CM\d{8,}$/.test(cleanResi) || /^TLJ/i.test(cleanResi);
  const looksLikeJntResi = /^JY\d{8,}$/.test(cleanResi);
  const looksLikeSpxRegResi = /^SPXID/.test(cleanResi) || /^ID2\d{10,}$/.test(cleanResi);
  const looksLikeSpxInstantSameday = /^(IN|SD)-2-/.test(cleanResi) || /^3[34]\d{17}$/.test(cleanResi);

  if (isInstantOrSameday) {
    if (looksLikeJneResi) {
      return {
        ok: false,
        reason: `Resi JNE "${cleanResi}" tidak cocok dengan kurir pesanan ${order.courier_name || 'Instant/Sameday'}.`,
      };
    }
    if (looksLikeJntResi) {
      return {
        ok: false,
        reason: `Resi J&T "${cleanResi}" tidak cocok dengan kurir pesanan ${order.courier_name || 'Instant/Sameday'}.`,
      };
    }
    if (looksLikeSpxRegResi) {
      return {
        ok: false,
        reason: `Resi SPX Reguler "${cleanResi}" tidak cocok dengan kurir pesanan ${order.courier_name || 'Instant/Sameday'}.`,
      };
    }
  } else if (isJne) {
    if (looksLikeJntResi) {
      return {
        ok: false,
        reason: `Resi J&T "${cleanResi}" tidak cocok dengan kurir pesanan ${order.courier_name || 'JNE'}.`,
      };
    }
    if (looksLikeSpxRegResi || looksLikeSpxInstantSameday) {
      return {
        ok: false,
        reason: `Resi SPX "${cleanResi}" tidak cocok dengan kurir pesanan ${order.courier_name || 'JNE'}.`,
      };
    }
  } else if (isJnt) {
    if (looksLikeJneResi) {
      return {
        ok: false,
        reason: `Resi JNE "${cleanResi}" tidak cocok dengan kurir pesanan ${order.courier_name || 'J&T'}.`,
      };
    }
    if (looksLikeSpxRegResi || looksLikeSpxInstantSameday) {
      return {
        ok: false,
        reason: `Resi SPX "${cleanResi}" tidak cocok dengan kurir pesanan ${order.courier_name || 'J&T'}.`,
      };
    }
  }

  return { ok: true };
}

export async function attachTrackingNoToUniversalOrder(
  order: UniversalOrderRecord,
  rawTrackingNo: string,
  actor: string
): Promise<{
  updatedOrder: UniversalOrderRecord;
  saved: boolean;
  skippedReason?: 'empty' | 'already_has_tracking' | 'unsupported' | 'invalid_tracking';
  errorMessage?: string;
}> {
  const cleanResi = sanitizeScanBarcodeInput(rawTrackingNo).toUpperCase();
  if (!cleanResi) {
    return { updatedOrder: order, saved: false, skippedReason: 'empty' };
  }

  const validation = validateTrackingNoForOrder(cleanResi, order);
  if (!validation.ok) {
    return {
      updatedOrder: order,
      saved: false,
      skippedReason: 'invalid_tracking',
      errorMessage: validation.reason,
    };
  }

  const existingResi = String(order.tracking_no || '').trim();
  if (existingResi && existingResi !== '-') {
    return { updatedOrder: order, saved: false, skippedReason: 'already_has_tracking' };
  }

  const nowIso = new Date().toISOString();
  if (isOnlineMarketplaceSource(order.source)) {
    await patchOnlineOrderTrackingNoDirect(order.raw_id, cleanResi, order.source, actor);
  } else if (order.source === 'manual_shipment' || order.source === 'alteration_repair') {
    await supabaseFetch(
      'manual_shipment',
      'PATCH',
      { no_resi: cleanResi, updated_at: nowIso },
      `no_pesanan=eq.${encodeURIComponent(order.order_no)}`
    );
    invalidateManualShipmentsCache(false);
  } else if (order.source === 'retur_barang') {
    await supabaseFetch(
      'retur_barang',
      'PATCH',
      { no_resi: cleanResi, updated_at: nowIso },
      `no_retur=eq.${encodeURIComponent(order.order_no)}`
    );
    invalidateReturOrdersCache(false);
  } else if (order.source === 'ig_live') {
    await supabaseFetch(
      'ig_live_orders',
      'PATCH',
      { no_resi: cleanResi, updated_at: nowIso },
      `no_pesanan=eq.${encodeURIComponent(order.order_no)}`
    );
    invalidateIgLiveOrdersCache(false);
  } else if (order.source === 'internal_request') {
    await patchInternalRequestTrackingNoDirect(order.order_no, cleanResi, actor);
  } else {
    return { updatedOrder: order, saved: false, skippedReason: 'unsupported' };
  }

  const updatedOrder: UniversalOrderRecord = {
    ...order,
    tracking_no: cleanResi,
    ...(order.raw_online_order
      ? {
          raw_online_order: {
            ...order.raw_online_order,
            tracking_no: cleanResi,
            urgent_resi_alert: false,
            updated_at: nowIso,
          },
        }
      : {}),
  };

  cacheLookupOrdersLocally([updatedOrder]).catch(() => {});
  return { updatedOrder, saved: true };
}

export function validateOrderForHandover(
  order: UniversalOrderRecord
): { allowed: boolean; reason?: string; warning?: string } {
  const st = String(order.current_status || '').toLowerCase();
  if (st === 'draft') {
    return {
      allowed: false,
      reason: `DITOLAK (DRAFT): Paket ${order.order_no} (${order.source_label}) masih berstatus Draft dan belum dikirim ke Warehouse.`,
    };
  }
  if (st === 'on_hold') {
    return {
      allowed: false,
      reason: `DITOLAK (ON HOLD): Paket ${order.order_no} (${order.source_label}) sedang menunggu konfirmasi${order.hold_reason ? ` — ${order.hold_reason}` : ''}.`,
    };
  }
  if (st === 'hold') {
    const detail = order.cancel_reason || order.hold_reason || 'dibatalkan pembeli / ditahan';
    return {
      allowed: false,
      reason: `DITOLAK (ON HOLD / BATAL): Pesanan ${order.order_no} (${order.source_label}) berstatus On Hold (${detail}).`,
    };
  }
  if (st === 'cancelled' || st === 'batal') {
    const detail = order.cancel_reason || order.hold_reason;
    return {
      allowed: false,
      reason: `DITOLAK (BATAL): Pesanan ${order.order_no} (${order.source_label}) berstatus Batal${detail ? ` — ${detail}` : ''}.`,
    };
  }
  if (st === 'returned') {
    const detail = order.cancel_reason || order.marketplace_status;
    return {
      allowed: false,
      reason: `DITOLAK (PENGEMBALIAN): Pesanan ${order.order_no} (${order.source_label}) berstatus Pengembalian${detail ? ` — ${detail}` : ''}.`,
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
  if (isOnlineMarketplaceSource(order.source) && (st === 'new' || st === 'preorder')) {
    return {
      allowed: false,
      reason: `DITOLAK: Pesanan ${order.order_no} (${order.source_label}) masih di Siap Diproses / Pre-order (belum diproses batch picking & belum Packing CCTV).`,
    };
  }
  if (isOnlineMarketplaceSource(order.source) && (st === 'processing' || st === 'packed')) {
    return {
      allowed: true,
      warning: `Perhatian: Pesanan ${order.order_no} (${order.source_label}) belum melewati Scan Packing CCTV (masih di Sedang Diproses). Pastikan isi paket sudah diverifikasi.`,
    };
  }
  return { allowed: true };
}

export function validateOrderForPacking(
  order: UniversalOrderRecord
): { allowed: boolean; reason?: string; warning?: string } {
  const st = String(order.current_status || '').toLowerCase();
  if (st === 'draft') {
    return {
      allowed: false,
      reason: `DITOLAK (DRAFT): Paket ${order.order_no} (${order.source_label}) masih berstatus Draft dan belum dikirim ke Warehouse.`,
    };
  }
  if (st === 'on_hold') {
    return {
      allowed: false,
      reason: `DITOLAK (ON HOLD): Paket ${order.order_no} (${order.source_label}) sedang menunggu konfirmasi${order.hold_reason ? ` — ${order.hold_reason}` : ''}. Jangan di-packing dulu!`,
    };
  }
  if (st === 'hold') {
    const detail = order.cancel_reason || order.hold_reason || 'dibatalkan pembeli / ditahan';
    return {
      allowed: false,
      reason: `DITOLAK (ON HOLD / BATAL): Pesanan ${order.order_no} (${order.source_label}) berstatus On Hold — ${detail}. Jangan di-packing!`,
    };
  }
  if (st === 'cancelled' || st === 'batal') {
    const detail = order.cancel_reason || order.hold_reason;
    return {
      allowed: false,
      reason: `DITOLAK (PESANAN BATAL): Pesanan ${order.order_no} (${order.source_label}) sudah DIBATALKAN${detail ? ` — ${detail}` : ''}. Jangan di-packing!`,
    };
  }
  if (st === 'returned') {
    const detail = order.cancel_reason || order.marketplace_status;
    return {
      allowed: false,
      reason: `DITOLAK (PENGEMBALIAN): Pesanan ${order.order_no} (${order.source_label}) berstatus Pengembalian${detail ? ` — ${detail}` : ''}. Jangan di-packing!`,
    };
  }
  if (isOnlineMarketplaceSource(order.source) && (st === 'new' || st === 'preorder')) {
    return {
      allowed: true,
      warning: `Perhatian: Pesanan ${order.order_no} masih di Siap Diproses (belum diproses batch/picking). Proses batch dulu agar masuk antrean resmi sebelum pindah ke Menunggu Pickup/Drop.`,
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
        const wmProbe = await fetchFulfilmentWatermark('universal_handover_sessions', 'updated_at');
        if (!forceRefresh && baseList && baseWm && wmProbe && wmProbe.latestMarker === baseWm && wmProbe.totalCount === baseCount) {
          handoverStorageMode = 'table';
          handoverCache = { list: baseList, watermark: baseWm, count: baseCount, ts: Date.now() };
          return baseList;
        }

        const rows = await fulfilmentSupabaseFetch<any[]>(
          'universal_handover_sessions',
          'GET',
          null,
          `select=${HANDOVER_COLS}&order=updated_at.desc&limit=300`
        );
        const list = (Array.isArray(rows) ? rows : []).map(normalizeHandoverRow);
        const wm = wmProbe?.latestMarker || list.reduce((acc, r) => (r.updated_at > acc ? r.updated_at : acc), '');
        const totalCount =
          wmProbe && wmProbe.totalCount >= 0 ? wmProbe.totalCount : list.length;
        handoverStorageMode = 'table';
        handoverCache = { list, watermark: wm, count: totalCount, ts: Date.now() };
        setLocalDbMeta(HANDOVER_IDB_KEY, {
          list,
          watermark: wm,
          count: totalCount,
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
      next_status: isOnline ? 'handed_over' : o.source === 'ig_live' && o.tracking_no ? 'dikirim' : o.current_status,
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

  // 1. Alur baku 5 tahap: Scan Serah Terima Kurir memindahkan semua online_orders
  //    (Shopee, TikTok, Website, WooCommerce) -> Selesai / Diserahkan ('handed_over')
  const onlineEntries = entries.filter((e) => isOnlineMarketplaceSource(e.order.source));
  if (onlineEntries.length > 0) {
    try {
      const onlineIds = onlineEntries.map((e) => e.order.raw_id);
      const marketplaces = Array.from(new Set(onlineEntries.map((e) => e.order.source as OnlineMarketplace)));
      await patchOnlineOrdersStatusDirect(onlineIds, 'handed_over', marketplaces, params.operatorName);
    } catch (err: any) {
      syncWarnings.push(`Gagal pindah status sebagian pesanan marketplace: ${err?.message || err}`);
    }
  }

  // 2. Manual Shipment / Alteration & Repair -> sisipkan stempel serah kurir sebelum tag JSON [ALTERATION_REPAIR]:/[HISTORI_LOGS]:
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
          const prevNotes = String(rows?.[0]?.notes_paket || '');
          const stamp = `[SERAH_KURIR: ${handoverNo} | ${jamDisplay} | ${params.operatorName}]`;
          const nextNotes = insertStampBeforeMetadataTags(prevNotes, stamp);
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

  // 3. Retur Barang -> catat log serah terima ke public.retur_barang (kolom history_logs, filter no_retur), fallback ke manual_shipment legacy
  const returEntries = entries.filter((e) => e.order.source === 'retur_barang');
  if (returEntries.length > 0) {
    await Promise.all(
      returEntries.map(async (e) => {
        try {
          const newLogEntry = {
            id: `ho_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
            timestamp: nowIso,
            actor: params.operatorName,
            action: 'SERAH_TERIMA_KURIR',
            details: `Diserahkan ke kurir (${handoverNo}) pukul ${jamDisplay}`,
          };

          const dedicatedRows = await supabaseFetch<any[]>(
            'retur_barang',
            'GET',
            null,
            `select=id,no_retur,history_logs&no_retur=eq.${encodeURIComponent(e.order.order_no)}&limit=1`
          ).catch(() => [] as any[]);

          if (Array.isArray(dedicatedRows) && dedicatedRows[0]) {
            const prevLogs = parseJsonArraySafe(dedicatedRows[0].history_logs);
            const nextLogs = [...prevLogs, newLogEntry];
            await supabaseFetch(
              'retur_barang',
              'PATCH',
              { status: 'dikirim', history_logs: nextLogs, updated_at: nowIso },
              `no_retur=eq.${encodeURIComponent(e.order.order_no)}`
            );
            return;
          }

          // Fallback legacy jika baris RTR- berasal dari manual_shipment
          const legacyRows = await supabaseFetch<any[]>(
            'manual_shipment',
            'GET',
            null,
            `select=id,notes_paket&no_pesanan=eq.${encodeURIComponent(e.order.order_no)}&limit=1`
          ).catch(() => [] as any[]);

          if (Array.isArray(legacyRows) && legacyRows[0]) {
            const rawNotes = String(legacyRows[0].notes_paket || '');
            const marker = '[RETUR_BARANG]:';
            const idx = rawNotes.indexOf(marker);
            let nextNotes = rawNotes;
            if (idx >= 0) {
              try {
                const meta = JSON.parse(rawNotes.slice(idx + marker.length).trim());
                const prevLogs = Array.isArray(meta.history_logs) ? meta.history_logs : [];
                meta.history_logs = [...prevLogs, newLogEntry];
                nextNotes = `${rawNotes.slice(0, idx)}${marker}${JSON.stringify(meta)}`;
              } catch {}
            } else {
              nextNotes = insertStampBeforeMetadataTags(rawNotes, `[SERAH_KURIR: ${handoverNo} | ${jamDisplay}]`);
            }
            await supabaseFetch(
              'manual_shipment',
              'PATCH',
              { status: 'dikirim', notes_paket: nextNotes, updated_at: nowIso },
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

  // 4.2. Internal Request -> ubah status ke shipped + catat handover_no
  const internalEntries = entries.filter((e) => e.order.source === 'internal_request');
  if (internalEntries.length > 0) {
    await Promise.all(
      internalEntries.map(async (e) => {
        try {
          await markInternalRequestHandedOverInDb({
            shipmentNo: e.order.order_no,
            handoverNo,
            handedOverAt: nowIso,
            operatorName: params.operatorName || 'Admin',
          });
        } catch (err: any) {
          syncWarnings.push(`Internal Request ${e.order.order_no}: ${err?.message || err}`);
        }
      })
    );
  }

  // 4.5. Idempotent Staging Exit (ONLINE) untuk setiap pesanan yang diserahkan ke kurir
  import('./stockReservationService')
    .then(({ triggerIdempotentStagingExit }) =>
      Promise.all(
        entries.map((e) =>
          triggerIdempotentStagingExit({
            stagingLoc: 'ONLINE',
            refCode: e.order.order_no,
            operator: params.operatorName || 'Admin',
            items: (e.order.items || [])
              .filter((it) => it.item_type === 'sale' && it.sku && it.sku !== 'NON-CATALOG')
              .map((it) => ({
                sku: it.sku,
                nama_produk: it.nama_produk,
                size: it.size,
                qty: Math.max(1, Number(it.qty) || 1),
              })),
          }).catch(() => {})
        )
      )
    )
    .catch(() => {});

  // 4.6. Auto-Tutup Tugas Picking Kadaluarsa (Kondisi 1: >= 1 pesanan batch sudah Diserahkan Kurir -> tutup seluruh zona batch tanpa #OUT palsu)
  const handoverCloseBatchTargets = Array.from(
    new Set(
      entries
        .flatMap((e) => {
          const targets: string[] = [];
          if (e.order.batch_id) targets.push(e.order.batch_id);
          if (
            e.order.source === 'manual_shipment' ||
            e.order.source === 'alteration_repair' ||
            e.order.source === 'retur_barang'
          ) {
            if (e.order.order_no) targets.push(e.order.order_no);
          }
          return targets;
        })
        .filter(Boolean)
    )
  );
  if (handoverCloseBatchTargets.length > 0) {
    import('./pickingZoneAndAuditService')
      .then(({ autoClosePickingTasksForBatches }) =>
        autoClosePickingTasksForBatches(handoverCloseBatchTargets, 'packed_or_shipped')
      )
      .catch(() => {});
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

  recordActivity({
    module: 'pesanan',
    subModule: 'handover',
    action: 'bulk',
    severity: 'info',
    entityType: 'handover_session',
    entityId: newSession.id,
    stageFrom: 'Menunggu Pickup',
    stageTo: 'Selesai',
    summary: `Serah terima kurir ${newSession.courier_name || '-'} selesai (${(newSession.items || []).length} paket)`,
    itemsSnapshot: (newSession.items || []).slice(0, 100).map((it) => ({
      sku: it.tracking_no || it.order_no || '-',
      nama_produk: it.order_no || '-',
      size: it.source_label || '-',
      qty_before: 1,
      keterangan: it.next_status || 'Diserahkan',
    })),
    snapshotKind: 'batch_summary',
    snapshotTitle: `Daftar Paket Serah Kurir · ${newSession.courier_name || ''}`,
    actorOverride: newSession.operator_username
      ? { username: newSession.operator_username, name: newSession.operator_name || newSession.operator_username }
      : undefined,
  });

  return { session: newSession, syncWarnings };
}

export async function deleteUniversalHandoverSession(id: string, actor: string): Promise<void> {
  const existing = await fetchUniversalHandoverSessions(false).catch(() => [] as UniversalHandoverSession[]);
  const updatedList = existing.filter((s) => s.id !== id);
  const nowIso = new Date().toISOString();

  recordActivity({
    module: 'pesanan',
    subModule: 'handover',
    action: 'delete',
    severity: 'critical',
    entityType: 'handover_session',
    entityId: id,
    summary: `Hapus sesi serah terima kurir ${id}`,
    actorOverride: actor ? { username: actor, name: actor } : undefined,
  });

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
        const wmProbe = await fetchFulfilmentWatermark('universal_packing_records', 'updated_at');
        if (!forceRefresh && baseList && baseWm && wmProbe && wmProbe.latestMarker === baseWm && wmProbe.totalCount === baseCount) {
          packingStorageMode = 'table';
          packingCache = { list: baseList, watermark: baseWm, count: baseCount, ts: Date.now() };
          return baseList;
        }

        const rows = await fulfilmentSupabaseFetch<any[]>(
          'universal_packing_records',
          'GET',
          null,
          `select=${PACKING_COLS}&order=updated_at.desc&limit=300`
        );
        const list = (Array.isArray(rows) ? rows : []).map(normalizePackingRow);
        const wm = wmProbe?.latestMarker || list.reduce((acc, r) => (r.updated_at > acc ? r.updated_at : acc), '');
        const totalCount =
          wmProbe && wmProbe.totalCount >= 0 ? wmProbe.totalCount : list.length;
        packingStorageMode = 'table';
        packingCache = { list, watermark: wm, count: totalCount, ts: Date.now() };
        setLocalDbMeta(PACKING_IDB_KEY, {
          list,
          watermark: wm,
          count: totalCount,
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

export interface ManualAlterPackingInfo {
  packing_no: string;
  source_type: UniversalOrderSource;
  order_id: string;
  order_no: string;
  tracking_no: string;
  completed_at: string;
  operator_name: string;
  station_name: string;
  handover_no?: string;
  handed_over_at?: string;
}

interface ManualAlterPackingIdxSnap {
  rows: ManualAlterPackingInfo[];
  watermark: string;
  count: number;
}

const MANUAL_ALTER_PACKING_IDX_IDB_KEY = 'wms_manual_alter_packing_idx_v1';
const ONLINE_PACKING_IDX_IDB_PREFIX = 'wms_online_packing_idx_v2_';
const MANUAL_PACKING_IDX_IDB_KEY = 'wms_manual_packing_idx_v1';
const ONLINE_PACKING_SOURCES = new Set<string>(['shopee', 'tiktok', 'website', 'woocommerce', 'lazada']);
const MANUAL_ALTER_PACKING_IDX_COLS =
  'packing_no,source_type,order_id,order_no,tracking_no,status,completed_at,operator_name,station_name,handover_no,handed_over_at,updated_at';

interface PackingIdxCacheEntry {
  map: Map<string, ManualAlterPackingInfo>;
  rows: ManualAlterPackingInfo[];
  watermark: string;
  count: number;
  ts: number;
}

let manualAlterPackingIdxCache: {
  map: Map<string, ManualAlterPackingInfo>;
  watermark: string;
  count: number;
  ts: number;
} | null = null;
let inflightManualAlterPackingIdx: Promise<Map<string, ManualAlterPackingInfo>> | null = null;

const onlinePackingIdxCacheMap = new Map<string, PackingIdxCacheEntry>();
const inflightOnlinePackingIdxMap = new Map<string, Promise<Map<string, ManualAlterPackingInfo>>>();

let manualPackingRowsCache: {
  rows: ManualAlterPackingInfo[];
  watermark: string;
  count: number;
  ts: number;
} | null = null;
let inflightManualPackingRows: Promise<ManualAlterPackingInfo[]> | null = null;

let sharedPackingWmProbeCache: {
  wm: { latestMarker: string; totalCount: number } | null;
  ts: number;
} | null = null;
let inflightSharedPackingWmProbe: Promise<{ latestMarker: string; totalCount: number } | null> | null = null;

async function fetchSharedPackingWatermark(
  forceRefresh = false
): Promise<{ latestMarker: string; totalCount: number } | null> {
  if (!forceRefresh && sharedPackingWmProbeCache && Date.now() - sharedPackingWmProbeCache.ts < 5000) {
    return sharedPackingWmProbeCache.wm;
  }
  if (!forceRefresh && inflightSharedPackingWmProbe) {
    return inflightSharedPackingWmProbe;
  }
  const run = fetchFulfilmentWatermark('universal_packing_records', 'updated_at')
    .then((wm) => {
      sharedPackingWmProbeCache = { wm, ts: Date.now() };
      return wm;
    })
    .finally(() => {
      inflightSharedPackingWmProbe = null;
    });
  inflightSharedPackingWmProbe = run;
  return run;
}

export function invalidateOnlinePackingIndexCache(marketplace?: string): void {
  sharedPackingWmProbeCache = null;
  if (marketplace) {
    const key = String(marketplace).trim().toLowerCase();
    onlinePackingIdxCacheMap.delete(key);
    onlinePackingIdxCacheMap.delete('all');
    if (key === 'manual_packing') {
      manualPackingRowsCache = null;
      onlinePackingIdxCacheMap.clear();
    }
    return;
  }
  onlinePackingIdxCacheMap.clear();
  manualPackingRowsCache = null;
}

function buildManualAlterPackingMap(rows: ManualAlterPackingInfo[]): Map<string, ManualAlterPackingInfo> {
  const map = new Map<string, ManualAlterPackingInfo>();
  for (const r of rows) {
    const orderNoKey = String(r.order_no || '').trim().toUpperCase();
    const orderIdKey = String(r.order_id || '').trim().toUpperCase();
    const resiKey = String(r.tracking_no || '').trim().toUpperCase();
    if (orderNoKey && !map.has(orderNoKey)) map.set(orderNoKey, r);
    if (orderIdKey && !map.has(orderIdKey)) map.set(orderIdKey, r);
    if (resiKey && resiKey !== '-' && !map.has(resiKey)) map.set(resiKey, r);
  }
  return map;
}

function normalizePackingIdxRow(r: any, fallbackSource: UniversalOrderSource = 'shopee'): ManualAlterPackingInfo {
  return {
    packing_no: String(r.packing_no || ''),
    source_type: (String(r.source_type || fallbackSource) as UniversalOrderSource),
    order_id: String(r.order_id || ''),
    order_no: String(r.order_no || ''),
    tracking_no: String(r.tracking_no || ''),
    completed_at: String(r.completed_at || r.updated_at || ''),
    operator_name: String(r.operator_name || ''),
    station_name: String(r.station_name || ''),
    handover_no: String(r.handover_no || '') || undefined,
    handed_over_at: String(r.handed_over_at || '') || undefined,
  };
}

function extractOnlinePackingRows(
  list: UniversalPackingRecord[],
  marketplace?: string
): ManualAlterPackingInfo[] {
  const mpKey = String(marketplace || '').trim().toLowerCase();
  const matchedExact: ManualAlterPackingInfo[] = [];
  const matchedManual: ManualAlterPackingInfo[] = [];
  for (const r of list) {
    if (r.status !== 'sesuai') continue;
    const src = String(r.source_type || '').toLowerCase();
    const mapped: ManualAlterPackingInfo = {
      packing_no: r.packing_no,
      source_type: r.source_type,
      order_id: r.order_id,
      order_no: r.order_no,
      tracking_no: r.tracking_no,
      completed_at: r.completed_at || r.updated_at || r.created_at,
      operator_name: r.operator_name,
      station_name: r.station_name,
      handover_no: r.handover_no || undefined,
      handed_over_at: r.handed_over_at || undefined,
    };
    if (src === 'manual_packing') {
      matchedManual.push(mapped);
    } else if (mpKey && mpKey !== 'all') {
      if (src === mpKey) matchedExact.push(mapped);
    } else if (ONLINE_PACKING_SOURCES.has(src)) {
      matchedExact.push(mapped);
    }
  }
  // Prioritaskan record marketplace eksak dibanding fallback manual_packing
  return [...matchedExact, ...matchedManual];
}

async function fetchManualPackingIndexRows(
  forceRefresh: boolean,
  wmProbe: { latestMarker: string; totalCount: number } | null
): Promise<ManualAlterPackingInfo[]> {
  if (!forceRefresh && manualPackingRowsCache && Date.now() - manualPackingRowsCache.ts < SWR_TTL_MS) {
    return manualPackingRowsCache.rows;
  }
  if (!forceRefresh && inflightManualPackingRows) {
    return inflightManualPackingRows;
  }

  const run = async (): Promise<ManualAlterPackingInfo[]> => {
    let baseRows = manualPackingRowsCache?.rows || null;
    let baseWm = manualPackingRowsCache?.watermark || '';
    let baseCount = manualPackingRowsCache?.count || 0;

    if ((!baseRows || !baseWm) && !forceRefresh) {
      const snap = await getLocalDbMeta<ManualAlterPackingIdxSnap>(MANUAL_PACKING_IDX_IDB_KEY).catch(() => null);
      if (snap && Array.isArray(snap.rows)) {
        baseRows = snap.rows;
        baseWm = snap.watermark || '';
        baseCount = Number(snap.count) || 0;
        manualPackingRowsCache = {
          rows: baseRows,
          watermark: baseWm,
          count: baseCount,
          ts: Date.now() - 10000,
        };
      }
    }

    if (
      !forceRefresh &&
      baseRows &&
      baseWm &&
      wmProbe &&
      wmProbe.latestMarker === baseWm &&
      wmProbe.totalCount === baseCount
    ) {
      manualPackingRowsCache = {
        rows: baseRows,
        watermark: baseWm,
        count: baseCount,
        ts: Date.now(),
      };
      return baseRows;
    }

    try {
      const rows = await fulfilmentSupabaseFetch<any[]>(
        'universal_packing_records',
        'GET',
        null,
        `select=${MANUAL_ALTER_PACKING_IDX_COLS}&source_type=eq.manual_packing&status=eq.sesuai&order=completed_at.desc&limit=500`
      );
      const normalized = (Array.isArray(rows) ? rows : []).map((r) =>
        normalizePackingIdxRow(r, 'manual_packing')
      );
      const wm =
        wmProbe?.latestMarker ||
        (Array.isArray(rows)
          ? rows.reduce((acc, r) => (String(r?.updated_at || '') > acc ? String(r.updated_at) : acc), '')
          : '');
      const totalCount = wmProbe && wmProbe.totalCount >= 0 ? wmProbe.totalCount : normalized.length;

      manualPackingRowsCache = { rows: normalized, watermark: wm, count: totalCount, ts: Date.now() };
      setLocalDbMeta(MANUAL_PACKING_IDX_IDB_KEY, {
        rows: normalized,
        watermark: wm,
        count: totalCount,
      } satisfies ManualAlterPackingIdxSnap).catch(() => {});
      return normalized;
    } catch {
      return baseRows || [];
    }
  };

  inflightManualPackingRows = run().finally(() => {
    inflightManualPackingRows = null;
  });
  return inflightManualPackingRows;
}

/**
 * Mengambil indeks ringan pesanan Online Marketplace (Shopee/TikTok/Website/WooCommerce/Lazada)
 * yang sudah memiliki record packing 'sesuai' — terisolasi per marketplace agar kanal bervolume
 * rendah (Website/WooCommerce/TikTok) tidak pernah tersingkir oleh limit global Shopee, sekaligus
 * menggabungkan fallback 'manual_packing' (scan resi JNE/SPX/JY sebelum resi diimpor).
 * Watermark-gated (~150B), SWR 60 dtk, IDB cached.
 */
export async function fetchOnlinePackingIndex(
  forceRefresh = false,
  marketplace?: string
): Promise<Map<string, ManualAlterPackingInfo>> {
  const mpNorm = String(marketplace || '').trim().toLowerCase();
  const mpKey = mpNorm && ONLINE_PACKING_SOURCES.has(mpNorm) ? mpNorm : 'all';
  const idbKey = `${ONLINE_PACKING_IDX_IDB_PREFIX}${mpKey}`;

  if (packingStorageMode === 'system_docs' && !forceRefresh && packingCache && Date.now() - packingCache.ts < SWR_TTL_MS) {
    const derivedRows = extractOnlinePackingRows(packingCache.list, mpKey);
    const derived = buildManualAlterPackingMap(derivedRows);
    onlinePackingIdxCacheMap.set(mpKey, {
      map: derived,
      rows: derivedRows,
      watermark: packingCache.watermark,
      count: packingCache.count,
      ts: packingCache.ts,
    });
    return derived;
  }

  const cached = onlinePackingIdxCacheMap.get(mpKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < SWR_TTL_MS) {
    return cached.map;
  }

  const inflight = inflightOnlinePackingIdxMap.get(mpKey);
  if (!forceRefresh && inflight) {
    return inflight;
  }

  const run = async (): Promise<Map<string, ManualAlterPackingInfo>> => {
    let baseEntry = onlinePackingIdxCacheMap.get(mpKey) || null;
    let baseMap = baseEntry?.map || null;
    let baseRows = baseEntry?.rows || null;
    let baseWm = baseEntry?.watermark || '';
    let baseCount = baseEntry?.count || 0;

    if ((!baseMap || !baseWm) && !forceRefresh) {
      const snap = await getLocalDbMeta<ManualAlterPackingIdxSnap>(idbKey).catch(() => null);
      if (snap && Array.isArray(snap.rows)) {
        baseRows = snap.rows;
        baseMap = buildManualAlterPackingMap(snap.rows);
        baseWm = snap.watermark || '';
        baseCount = Number(snap.count) || 0;
        onlinePackingIdxCacheMap.set(mpKey, {
          map: baseMap,
          rows: baseRows,
          watermark: baseWm,
          count: baseCount,
          ts: Date.now() - 10000,
        });
      }
    }

    if (packingStorageMode !== 'system_docs') {
      try {
        const wmProbe = await fetchSharedPackingWatermark(forceRefresh);
        if (
          !forceRefresh &&
          baseMap &&
          baseRows &&
          baseWm &&
          wmProbe &&
          wmProbe.latestMarker === baseWm &&
          wmProbe.totalCount === baseCount
        ) {
          onlinePackingIdxCacheMap.set(mpKey, {
            map: baseMap,
            rows: baseRows,
            watermark: baseWm,
            count: baseCount,
            ts: Date.now(),
          });
          return baseMap;
        }

        const sourceFilter =
          mpKey === 'all'
            ? 'source_type=in.(shopee,tiktok,website,woocommerce,lazada)'
            : `source_type=eq.${encodeURIComponent(mpKey)}`;

        const [mpRowsRaw, manualRows] = await Promise.all([
          fulfilmentSupabaseFetch<any[]>(
            'universal_packing_records',
            'GET',
            null,
            `select=${MANUAL_ALTER_PACKING_IDX_COLS}&${sourceFilter}&status=eq.sesuai&order=completed_at.desc&limit=500`
          ),
          fetchManualPackingIndexRows(forceRefresh, wmProbe),
        ]);

        const mpRows: ManualAlterPackingInfo[] = (Array.isArray(mpRowsRaw) ? mpRowsRaw : []).map((r) =>
          normalizePackingIdxRow(r, (mpKey === 'all' ? 'shopee' : mpKey) as UniversalOrderSource)
        );
        // Prioritaskan record marketplace eksak terlebih dulu, lalu fallback manual_packing (match via tracking_no/order_no)
        const combinedRows = [...mpRows, ...manualRows];
        const map = buildManualAlterPackingMap(combinedRows);
        const wm =
          wmProbe?.latestMarker ||
          (Array.isArray(mpRowsRaw)
            ? mpRowsRaw.reduce((acc, r) => (String(r?.updated_at || '') > acc ? String(r.updated_at) : acc), '')
            : '');
        const totalCount = wmProbe && wmProbe.totalCount >= 0 ? wmProbe.totalCount : combinedRows.length;

        packingStorageMode = 'table';
        onlinePackingIdxCacheMap.set(mpKey, {
          map,
          rows: combinedRows,
          watermark: wm,
          count: totalCount,
          ts: Date.now(),
        });
        setLocalDbMeta(idbKey, {
          rows: combinedRows,
          watermark: wm,
          count: totalCount,
        } satisfies ManualAlterPackingIdxSnap).catch(() => {});
        return map;
      } catch (err) {
        if (!isFulfilmentMissingTableError(err)) {
          return baseMap || new Map();
        }
        packingStorageMode = 'system_docs';
      }
    }

    const allRecords = await fetchUniversalPackingRecords(forceRefresh).catch(() => [] as UniversalPackingRecord[]);
    const extracted = extractOnlinePackingRows(allRecords, mpKey);
    const map = buildManualAlterPackingMap(extracted);
    onlinePackingIdxCacheMap.set(mpKey, {
      map,
      rows: extracted,
      watermark: packingCache?.watermark || '',
      count: packingCache?.count || extracted.length,
      ts: Date.now(),
    });
    return map;
  };

  const promise = run().finally(() => {
    inflightOnlinePackingIdxMap.delete(mpKey);
  });
  inflightOnlinePackingIdxMap.set(mpKey, promise);
  return promise;
}

export function lookupOnlinePackingInfo(
  packingMap: Map<string, ManualAlterPackingInfo> | null | undefined,
  order: { id?: string; order_no?: string; tracking_no?: string }
): ManualAlterPackingInfo | null {
  if (!packingMap || packingMap.size === 0) return null;
  const idKey = String(order.id || '').trim().toUpperCase();
  if (idKey) {
    const hit = packingMap.get(idKey);
    if (hit) return hit;
  }
  const noKey = String(order.order_no || '').trim().toUpperCase();
  if (noKey) {
    const hit = packingMap.get(noKey);
    if (hit) return hit;
  }
  const resiKey = String(order.tracking_no || '').trim().toUpperCase();
  if (resiKey && resiKey !== '-') {
    const hit = packingMap.get(resiKey);
    if (hit) {
      const hitOrderNo = String(hit.order_no || '').trim().toUpperCase();
      // Cegah salah cocok lintas order_no (kecuali scan manual_packing yang order_no-nya berisi resi)
      if (
        !noKey ||
        !hitOrderNo ||
        hit.source_type === 'manual_packing' ||
        hitOrderNo === noKey ||
        hitOrderNo === resiKey
      ) {
        return hit;
      }
    }
  }
  return null;
}

function extractManualAlterPackingRows(list: UniversalPackingRecord[]): ManualAlterPackingInfo[] {
  return list
    .filter(
      (r) =>
        (r.source_type === 'manual_shipment' || r.source_type === 'alteration_repair') &&
        r.status === 'sesuai'
    )
    .map((r) => ({
      packing_no: r.packing_no,
      source_type: r.source_type as 'manual_shipment' | 'alteration_repair',
      order_id: r.order_id,
      order_no: r.order_no,
      tracking_no: r.tracking_no,
      completed_at: r.completed_at || r.updated_at || r.created_at,
      operator_name: r.operator_name,
      station_name: r.station_name,
      handover_no: r.handover_no || undefined,
      handed_over_at: r.handed_over_at || undefined,
    }));
}

/**
 * Mengambil indeks ringan pesanan Manual Shipment & Alteration yang sudah memiliki data packing 'sesuai'.
 * Menggunakan SWR 60 dtk + IDB cache + watermark probe ~150B agar 0 egress sia-sia.
 */
export async function fetchManualAlterPackingIndex(
  forceRefresh = false
): Promise<Map<string, ManualAlterPackingInfo>> {
  // 1. Jika packingCache penuh masih segar, turunkan langsung (0 byte egress)
  if (!forceRefresh && packingCache && Date.now() - packingCache.ts < SWR_TTL_MS) {
    const derived = buildManualAlterPackingMap(extractManualAlterPackingRows(packingCache.list));
    manualAlterPackingIdxCache = {
      map: derived,
      watermark: packingCache.watermark,
      count: packingCache.count,
      ts: packingCache.ts,
    };
    return derived;
  }

  // 2. SWR in-memory cache untuk indeks khusus Manual/Alter
  if (
    !forceRefresh &&
    manualAlterPackingIdxCache &&
    Date.now() - manualAlterPackingIdxCache.ts < SWR_TTL_MS
  ) {
    return manualAlterPackingIdxCache.map;
  }

  if (!forceRefresh && inflightManualAlterPackingIdx) {
    return inflightManualAlterPackingIdx;
  }

  const run = async (): Promise<Map<string, ManualAlterPackingInfo>> => {
    let baseMap = manualAlterPackingIdxCache?.map || null;
    let baseWm = manualAlterPackingIdxCache?.watermark || '';
    let baseCount = manualAlterPackingIdxCache?.count || 0;

    if ((!baseMap || !baseWm) && !forceRefresh) {
      const snap = await getLocalDbMeta<ManualAlterPackingIdxSnap>(MANUAL_ALTER_PACKING_IDX_IDB_KEY).catch(() => null);
      if (snap && Array.isArray(snap.rows)) {
        baseMap = buildManualAlterPackingMap(snap.rows);
        baseWm = snap.watermark || '';
        baseCount = Number(snap.count) || 0;
        manualAlterPackingIdxCache = {
          map: baseMap,
          watermark: baseWm,
          count: baseCount,
          ts: Date.now() - 10000,
        };
      }
    }

    if (packingStorageMode !== 'system_docs') {
      try {
        const wmProbe = await fetchFulfilmentWatermark('universal_packing_records', 'updated_at');
        if (
          !forceRefresh &&
          baseMap &&
          baseWm &&
          wmProbe &&
          wmProbe.latestMarker === baseWm &&
          wmProbe.totalCount === baseCount
        ) {
          manualAlterPackingIdxCache = {
            map: baseMap,
            watermark: baseWm,
            count: baseCount,
            ts: Date.now(),
          };
          return baseMap;
        }

        const rows = await fulfilmentSupabaseFetch<any[]>(
          'universal_packing_records',
          'GET',
          null,
          `select=${MANUAL_ALTER_PACKING_IDX_COLS}&source_type=in.(manual_shipment,alteration_repair)&status=eq.sesuai&order=completed_at.desc&limit=300`
        );
        const normalized: ManualAlterPackingInfo[] = (Array.isArray(rows) ? rows : []).map((r) => ({
          packing_no: String(r.packing_no || ''),
          source_type: (r.source_type === 'alteration_repair' ? 'alteration_repair' : 'manual_shipment'),
          order_id: String(r.order_id || ''),
          order_no: String(r.order_no || ''),
          tracking_no: String(r.tracking_no || ''),
          completed_at: String(r.completed_at || r.updated_at || ''),
          operator_name: String(r.operator_name || ''),
          station_name: String(r.station_name || ''),
          handover_no: String(r.handover_no || '') || undefined,
          handed_over_at: String(r.handed_over_at || '') || undefined,
        }));

        const map = buildManualAlterPackingMap(normalized);
        const wm =
          wmProbe?.latestMarker ||
          (Array.isArray(rows) ? rows.reduce((acc, r) => (String(r?.updated_at || '') > acc ? String(r.updated_at) : acc), '') : '');
        const totalCount = wmProbe && wmProbe.totalCount >= 0 ? wmProbe.totalCount : normalized.length;

        packingStorageMode = 'table';
        manualAlterPackingIdxCache = { map, watermark: wm, count: totalCount, ts: Date.now() };
        setLocalDbMeta(MANUAL_ALTER_PACKING_IDX_IDB_KEY, {
          rows: normalized,
          watermark: wm,
          count: totalCount,
        } satisfies ManualAlterPackingIdxSnap).catch(() => {});
        return map;
      } catch (err) {
        if (!isFulfilmentMissingTableError(err)) {
          return baseMap || new Map();
        }
        packingStorageMode = 'system_docs';
      }
    }

    // Fallback system_docs jika tabel dedikasi belum tersedia
    const allRecords = await fetchUniversalPackingRecords(forceRefresh).catch(() => [] as UniversalPackingRecord[]);
    const extracted = extractManualAlterPackingRows(allRecords);
    const map = buildManualAlterPackingMap(extracted);
    manualAlterPackingIdxCache = {
      map,
      watermark: packingCache?.watermark || '',
      count: packingCache?.count || extracted.length,
      ts: Date.now(),
    };
    return map;
  };

  inflightManualAlterPackingIdx = run().finally(() => {
    inflightManualAlterPackingIdx = null;
  });
  return inflightManualAlterPackingIdx;
}

export function lookupManualAlterPackingInfo(
  packingMap: Map<string, ManualAlterPackingInfo> | null | undefined,
  order: { id?: string; no_pesanan?: string; no_resi?: string }
): ManualAlterPackingInfo | null {
  if (!packingMap || packingMap.size === 0) return null;
  const noKey = String(order.no_pesanan || '').trim().toUpperCase();
  if (noKey) {
    const hit = packingMap.get(noKey);
    if (hit) return hit;
  }
  const idKey = String(order.id || '').trim().toUpperCase();
  if (idKey) {
    const hit = packingMap.get(idKey);
    if (hit) return hit;
  }
  const resiKey = String(order.no_resi || '').trim().toUpperCase();
  if (resiKey && resiKey !== '-') {
    const hit = packingMap.get(resiKey);
    if (hit) return hit;
  }
  return null;
}

function isPackingRecordMatchingOrder(
  r: UniversalPackingRecord,
  orderUp: string,
  resiUp: string
): boolean {
  const recOrderUp = String(r.order_no || '').trim().toUpperCase();
  const recResiUp = String(r.tracking_no || '').trim().toUpperCase();
  if (orderUp && recOrderUp === orderUp) return true;
  if (resiUp && recResiUp === resiUp) {
    // Jangan pernah anggap bukti packing milik nomor pesanan lain sebagai duplikat
    return (
      !orderUp ||
      !recOrderUp ||
      r.source_type === 'manual_packing' ||
      recOrderUp === orderUp ||
      recOrderUp === resiUp
    );
  }
  return false;
}

export async function findExistingPackingByCode(
  orderNo: string,
  trackingNo?: string
): Promise<UniversalPackingRecord | null> {
  const cached = await fetchUniversalPackingRecords(false).catch(() => [] as UniversalPackingRecord[]);
  const orderUp = String(orderNo || '').trim().toUpperCase();
  const resiUp = String(trackingNo || '').trim().toUpperCase();

  const localExactOrder = orderUp
    ? cached.find((r) => String(r.order_no || '').trim().toUpperCase() === orderUp)
    : undefined;
  if (localExactOrder) return localExactOrder;

  const localResiMatch = resiUp
    ? cached.find((r) => isPackingRecordMatchingOrder(r, orderUp, resiUp))
    : undefined;
  if (localResiMatch) return localResiMatch;

  if (packingStorageMode !== 'system_docs' && (orderUp || resiUp)) {
    try {
      const clauses: string[] = [];
      if (orderUp) clauses.push(`order_no.eq.${encodeURIComponent(orderNo.trim())}`);
      if (resiUp && resiUp !== orderUp) clauses.push(`tracking_no.eq.${encodeURIComponent((trackingNo || '').trim())}`);
      const rows = await fulfilmentSupabaseFetch<any[]>(
        'universal_packing_records',
        'GET',
        null,
        `select=${PACKING_COLS}&or=(${clauses.join(',')})&order=completed_at.desc&limit=5`
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const normalized = rows.map(normalizePackingRow);
        const exactOrder = orderUp
          ? normalized.find((r) => String(r.order_no || '').trim().toUpperCase() === orderUp)
          : undefined;
        if (exactOrder) return exactOrder;
        const safeResiMatch = normalized.find((r) => isPackingRecordMatchingOrder(r, orderUp, resiUp));
        if (safeResiMatch) return safeResiMatch;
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
    if (params.order.manual_packing) {
      computedStatus = 'sesuai';
    } else if (scannedQty >= expectedQty && expectedQty > 0) {
      computedStatus = 'sesuai';
    } else if (scannedQty > 0) {
      computedStatus = 'sebagian';
    } else {
      computedStatus = 'kendala';
    }
  }

  // Resolusi otomatis jika petugas tidak sengaja memindai No. Pesanan / Resi aktif melalui mode "Scan Manual"
  // agar status pesanan (Online / Manual Shipment / Alter / Retur) tetap otomatis berpindah ke "Menunggu Pickup/Drop".
  let effectiveOrder: UniversalOrderRecord = params.order;
  if (params.order.source === 'manual_packing' && computedStatus === 'sesuai') {
    const manualCode = String(params.order.order_no || params.order.tracking_no || '').trim();
    if (manualCode) {
      try {
        const lookupRes = await lookupUniversalOrderByCode(manualCode);
        if (lookupRes.bestMatch && lookupRes.bestMatch.source !== 'manual_packing') {
          effectiveOrder = lookupRes.bestMatch;
        }
      } catch (err) {
        console.warn('[UniversalPacking] Gagal auto-lookup pesanan dari Scan Manual:', err);
      }
    }
  }

  const newRecord: UniversalPackingRecord = {
    id: `PACK-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    packing_no: generateUniversalPackingNo(),
    source_type: effectiveOrder.source,
    source_label: effectiveOrder.source_label,
    order_id: effectiveOrder.raw_id,
    order_no: effectiveOrder.order_no,
    tracking_no: effectiveOrder.tracking_no || params.order.tracking_no,
    courier_name: effectiveOrder.courier_name || params.order.courier_name,
    recipient_name: effectiveOrder.recipient_name || params.order.recipient_name,
    recipient_phone: effectiveOrder.recipient_phone || params.order.recipient_phone,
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

  // Alur baku 5 tahap: Scan Packing CCTV (sesuai) memindahkan pesanan marketplace yang sudah diproses batch
  // ('processing' / 'packed') dari Sedang Diproses -> Menunggu Pickup/Drop ('ready_pickup').
  // Wajib di-await agar tidak hilang saat tab ditutup cepat setelah simpan.
  if (
    isOnlineMarketplaceSource(effectiveOrder.source) &&
    computedStatus === 'sesuai' &&
    (effectiveOrder.current_status === 'processing' || effectiveOrder.current_status === 'packed')
  ) {
    await patchOnlineOrdersStatusDirect(
      [effectiveOrder.raw_id],
      'ready_pickup',
      [effectiveOrder.source],
      params.operatorName
    ).catch((err) => {
      console.warn('[UniversalPacking] Gagal update status ready_pickup online_orders:', err);
    });
  }

  // Manual Shipment / Alteration & Repair: tandai metadata packing di manual_shipment ([STORE_METADATA])
  // agar otomatis berpindah ke tahap "Menunggu Pickup/Drop" tanpa melanggar CHECK constraint status DB.
  if (
    (effectiveOrder.source === 'manual_shipment' || effectiveOrder.source === 'alteration_repair') &&
    computedStatus === 'sesuai'
  ) {
    await markManualOrderPackedInDb({
      idOrNoPesanan: effectiveOrder.order_no || effectiveOrder.raw_id,
      packingNo: newRecord.packing_no,
      packedAt: nowIso,
      packedBy: params.operatorName || 'Admin',
      packingStation: params.stationName || '',
    }).catch((err) => {
      console.warn('[UniversalPacking] Gagal sinkron status Menunggu Pickup/Drop manual_shipment:', err);
    });
  }

  // Retur Barang: tandai SCAN_PACKING_CCTV di history_logs agar otomatis pindah ke "Menunggu Pickup/Drop"
  if (effectiveOrder.source === 'retur_barang' && computedStatus === 'sesuai') {
    await markReturOrderPackedInDb({
      noRetur: effectiveOrder.order_no || effectiveOrder.raw_id,
      packingNo: newRecord.packing_no,
      packedAt: nowIso,
      packedBy: params.operatorName || 'Admin',
      packingStation: params.stationName || '',
    }).catch((err) => {
      console.warn('[UniversalPacking] Gagal sinkron status Menunggu Pickup/Drop retur_barang:', err);
    });
  }

  // Internal Request: tandai is_packed & pindah ke ready_pickup ("Menunggu Pickup/Drop")
  if (effectiveOrder.source === 'internal_request' && computedStatus === 'sesuai') {
    await markInternalRequestPackedInDb({
      shipmentNo: effectiveOrder.order_no || effectiveOrder.raw_id,
      packingNo: newRecord.packing_no,
      packedAt: nowIso,
      packedBy: params.operatorName || 'Admin',
      packingStation: params.stationName || '',
    }).catch((err) => {
      console.warn('[UniversalPacking] Gagal sinkron status ready_pickup internal_request:', err);
    });
  }

  // Idempotent Staging Exit (ONLINE) saat Scan Packing selesai ('sesuai') untuk order non-manual
  if (computedStatus === 'sesuai' && effectiveOrder.source !== 'manual_packing') {
    const saleItems = (params.expectedItems || []).filter(
      (it) => it.item_type === 'sale' && it.sku && it.sku !== 'NON-CATALOG'
    );
    if (saleItems.length > 0) {
      import('./stockReservationService')
        .then(({ triggerIdempotentStagingExit }) =>
          triggerIdempotentStagingExit({
            stagingLoc: 'ONLINE',
            refCode: effectiveOrder.order_no,
            operator: params.operatorName || 'Packer',
            items: saleItems.map((it) => ({
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size,
              qty: Math.max(1, Number(it.scanned_qty) || Number(it.expected_qty) || 1),
            })),
          })
        )
        .catch((err) => {
          console.warn('[UniversalPacking] Gagal exit Staging ONLINE (non-blocking):', err);
        });
    }
  }

  // Auto-Tutup Tugas Picking Kadaluarsa (Kondisi 1: >= 1 pesanan batch selesai Packing -> tutup seluruh zona batch tanpa #OUT palsu)
  if (computedStatus === 'sesuai' && effectiveOrder.source !== 'manual_packing') {
    const closeTargets: string[] = [];
    if (effectiveOrder.batch_id) closeTargets.push(effectiveOrder.batch_id);
    if (
      effectiveOrder.source === 'manual_shipment' ||
      effectiveOrder.source === 'alteration_repair' ||
      effectiveOrder.source === 'retur_barang'
    ) {
      if (effectiveOrder.order_no) closeTargets.push(effectiveOrder.order_no);
    }
    if (closeTargets.length > 0) {
      import('./pickingZoneAndAuditService')
        .then(({ autoClosePickingTasksForBatches }) =>
          autoClosePickingTasksForBatches(closeTargets, 'packed_or_shipped')
        )
        .catch(() => {});
    }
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
  manualAlterPackingIdxCache = {
    map: buildManualAlterPackingMap(extractManualAlterPackingRows(updatedList)),
    watermark: nowIso,
    count: updatedList.length,
    ts: Date.now(),
  };
  invalidateOnlinePackingIndexCache(
    newRecord.source_type === 'manual_packing' ? 'manual_packing' : newRecord.source_type
  );
  setLocalDbMeta(PACKING_IDB_KEY, {
    list: updatedList,
    watermark: nowIso,
    count: updatedList.length,
    storageMode: packingStorageMode === 'system_docs' ? 'system_docs' : 'table',
  } satisfies PackingIdbSnap).catch(() => {});

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('wms_universal_packing_updated', {
        detail: {
          record: newRecord,
          source_type: newRecord.source_type,
          order_no: newRecord.order_no,
        },
      })
    );
  }

  recordActivity({
    module: 'pesanan',
    subModule: 'packing',
    action: 'status',
    severity: newRecord.status === 'kendala' ? 'warning' : 'info',
    entityType: 'packing_record',
    entityId: newRecord.order_no || newRecord.tracking_no || newRecord.id,
    stageFrom: 'Diproses',
    stageTo: newRecord.status === 'sesuai' ? 'Menunggu Pickup' : 'Packing (Perlu Cek)',
    summary: `Scan packing ${newRecord.order_no || newRecord.tracking_no || newRecord.id} (${newRecord.status || 'selesai'})`,
    actorOverride: newRecord.operator_username
      ? { username: newRecord.operator_username, name: newRecord.operator_name || newRecord.operator_username }
      : undefined,
  });

  return newRecord;
}

export async function deleteUniversalPackingRecord(id: string, actor: string): Promise<void> {
  const existing = await fetchUniversalPackingRecords(false).catch(() => [] as UniversalPackingRecord[]);
  const deletedRec = existing.find((r) => r.id === id);
  const updatedList = existing.filter((r) => r.id !== id);
  const nowIso = new Date().toISOString();

  recordActivity({
    module: 'pesanan',
    subModule: 'packing',
    action: 'delete',
    severity: 'critical',
    entityType: 'packing_record',
    entityId: deletedRec?.order_no || deletedRec?.tracking_no || id,
    summary: `Hapus rekaman scan packing ${deletedRec?.order_no || id}`,
    actorOverride: actor ? { username: actor, name: actor } : undefined,
  });

  const syncManualIdxAndNotify = () => {
    manualAlterPackingIdxCache = {
      map: buildManualAlterPackingMap(extractManualAlterPackingRows(updatedList)),
      watermark: nowIso,
      count: updatedList.length,
      ts: Date.now(),
    };
    invalidateOnlinePackingIndexCache(
      deletedRec?.source_type === 'manual_packing'
        ? 'manual_packing'
        : deletedRec?.source_type
    );
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('wms_universal_packing_updated', {
          detail: {
            deleted_id: id,
            source_type: deletedRec?.source_type,
            order_no: deletedRec?.order_no,
          },
        })
      );
    }
  };

  if (packingStorageMode !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch('universal_packing_records', 'DELETE', null, `id=eq.${encodeURIComponent(id)}`);
      packingStorageMode = 'table';
      packingCache = { list: updatedList, watermark: nowIso, count: updatedList.length, ts: Date.now() };
      syncManualIdxAndNotify();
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
  syncManualIdxAndNotify();
  setLocalDbMeta(PACKING_IDB_KEY, {
    list: updatedList,
    watermark: nowIso,
    count: updatedList.length,
    storageMode: 'system_docs',
  } satisfies PackingIdbSnap).catch(() => {});
}

// =============================================================================
// OFFLINE OUTBOX (PACKING & HANDOVER + GOOGLE DRIVE PENDING PHOTOS)
// =============================================================================

export async function getPackingOutbox(): Promise<QueuedPackingSubmission[]> {
  const list = await getLocalDbMeta<QueuedPackingSubmission[]>(PACKING_OUTBOX_IDB_KEY).catch(() => null);
  return Array.isArray(list) ? list : [];
}

async function setPackingOutbox(list: QueuedPackingSubmission[]): Promise<void> {
  await setLocalDbMeta(PACKING_OUTBOX_IDB_KEY, list);
}

export async function getHandoverOutbox(): Promise<QueuedHandoverSubmission[]> {
  const list = await getLocalDbMeta<QueuedHandoverSubmission[]>(HANDOVER_OUTBOX_IDB_KEY).catch(() => null);
  return Array.isArray(list) ? list : [];
}

async function setHandoverOutbox(list: QueuedHandoverSubmission[]): Promise<void> {
  await setLocalDbMeta(HANDOVER_OUTBOX_IDB_KEY, list);
}

function buildPackingPreviewRecord(params: {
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
}): UniversalPackingRecord {
  const nowIso = new Date().toISOString();
  const completedMs = new Date(nowIso).getTime();
  const startedMs = new Date(params.startedAt || nowIso).getTime();
  const durationSec = Math.max(1, Math.round((completedMs - startedMs) / 1000));
  const scanRequiredItems = params.expectedItems.filter((it) => it.check_mode !== 'manual_check');
  const expectedQty = scanRequiredItems.reduce((s, it) => s + it.expected_qty, 0);
  const scannedQty = scanRequiredItems.reduce((s, it) => s + Math.min(it.expected_qty, it.scanned_qty), 0);

  let computedStatus: 'sesuai' | 'sebagian' | 'kendala' = params.overrideStatus || 'sesuai';
  if (!params.overrideStatus) {
    if (params.order.manual_packing) computedStatus = 'sesuai';
    else if (scannedQty >= expectedQty && expectedQty > 0) computedStatus = 'sesuai';
    else if (scannedQty > 0) computedStatus = 'sebagian';
    else computedStatus = 'kendala';
  }

  return {
    id: `PACK-OFFLINE-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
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
}

export async function saveOrQueueUniversalPackingRecord(params: {
  order: UniversalOrderRecord;
  stationName: string;
  operatorName: string;
  operatorUsername?: string;
  startedAt: string;
  expectedItems: UniversalPackingExpectedItem[];
  scannedLogs: UniversalPackingScanLog[];
  wrongScanCount: number;
  photoUrls?: string[];
  pendingPhotos?: PendingPackingPhoto[];
  notes?: string;
  overrideStatus?: 'sesuai' | 'sebagian' | 'kendala';
}): Promise<{ record: UniversalPackingRecord; queuedOffline: boolean }> {
  const uploadedUrls = [...(params.photoUrls || [])];
  let remainingPending = [...(params.pendingPhotos || [])];
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (!isOffline && !params.order.offline_emergency) {
    try {
      if (remainingPending.length > 0) {
        const nextRemaining: PendingPackingPhoto[] = [];
        for (const p of remainingPending) {
          const res = await uploadImageToGdrive(p.dataUrl, p.fileName, 'Packing Evidence');
          if (res.success && res.url && !res.url.startsWith('data:')) {
            uploadedUrls.push(res.url);
          } else {
            nextRemaining.push(p);
          }
        }
        remainingPending = nextRemaining;
      }

      if (remainingPending.length === 0) {
        const saved = await saveUniversalPackingRecord({
          ...params,
          photoUrls: uploadedUrls,
        });
        return { record: saved, queuedOffline: false };
      }
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        throw err;
      }
    }
  }

  // Queue locally in IndexedDB Outbox
  const preview = buildPackingPreviewRecord({
    ...params,
    photoUrls: uploadedUrls,
  });
  const entry: QueuedPackingSubmission = {
    id: preview.id,
    created_at: new Date().toISOString(),
    order: params.order,
    stationName: params.stationName,
    operatorName: params.operatorName,
    operatorUsername: params.operatorUsername,
    startedAt: params.startedAt,
    expectedItems: params.expectedItems,
    scannedLogs: params.scannedLogs,
    wrongScanCount: params.wrongScanCount,
    photoUrls: uploadedUrls,
    pendingPhotos: remainingPending,
    notes: String(params.notes || '').trim(),
    overrideStatus: params.overrideStatus,
    previewRecord: preview,
  };
  const current = await getPackingOutbox();
  await setPackingOutbox([entry, ...current]);
  return { record: preview, queuedOffline: true };
}

export async function syncPackingOutbox(
  productCatalog?: ProductItem[] | Map<string, ProductItem> | null
): Promise<{ syncedCount: number; remainingCount: number; errors: string[] }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const q = await getPackingOutbox();
    return { syncedCount: 0, remainingCount: q.length, errors: [] };
  }

  const queue = await getPackingOutbox();
  if (queue.length === 0) return { syncedCount: 0, remainingCount: 0, errors: [] };

  const remaining: QueuedPackingSubmission[] = [];
  const errors: string[] = [];
  let syncedCount = 0;

  for (const item of queue) {
    try {
      const uploadedUrls = [...(item.photoUrls || [])];
      const failedPhotos: PendingPackingPhoto[] = [];
      for (const p of item.pendingPhotos || []) {
        const upRes = await uploadImageToGdrive(p.dataUrl, p.fileName, 'Packing Evidence');
        if (upRes.success && upRes.url && !upRes.url.startsWith('data:')) {
          uploadedUrls.push(upRes.url);
        } else {
          failedPhotos.push(p);
        }
      }
      if (failedPhotos.length > 0) {
        remaining.push({
          ...item,
          photoUrls: uploadedUrls,
          pendingPhotos: failedPhotos,
          lastError: 'Sebagian foto GDrive gagal diunggah saat sinkronisasi',
        });
        continue;
      }

      let targetOrder = item.order;
      let targetExpected = item.expectedItems;
      if (targetOrder.offline_emergency) {
        const lookupRes = await lookupUniversalOrderByCode(
          targetOrder.order_no || targetOrder.tracking_no,
          { productCatalog }
        );
        if (lookupRes.bestMatch && !lookupRes.bestMatch.offline_emergency) {
          targetOrder = lookupRes.bestMatch;
          let reconciled = createInitialPackingItems(targetOrder);
          for (const exp of item.expectedItems) {
            for (let q = 0; q < exp.scanned_qty; q++) {
              const applied = applyPackingSkuScan(reconciled, exp.sku);
              if (applied.status === 'ok') reconciled = applied.updatedItems;
            }
          }
          targetExpected = reconciled;
        }
      }

      await saveUniversalPackingRecord({
        order: targetOrder,
        stationName: item.stationName,
        operatorName: item.operatorName,
        operatorUsername: item.operatorUsername,
        startedAt: item.startedAt,
        expectedItems: targetExpected,
        scannedLogs: item.scannedLogs,
        wrongScanCount: item.wrongScanCount,
        photoUrls: uploadedUrls,
        notes: item.notes,
        overrideStatus: targetOrder.offline_emergency ? item.overrideStatus : item.overrideStatus,
      });
      syncedCount++;
    } catch (err: any) {
      errors.push(`${item.order.order_no}: ${err?.message || err}`);
      remaining.push({ ...item, lastError: err?.message || String(err) });
    }
  }

  await setPackingOutbox(remaining);
  return { syncedCount, remainingCount: remaining.length, errors };
}

export async function commitOrQueueUniversalHandoverSession(params: {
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
  queuedOffline: boolean;
}> {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const hasEmergency = params.entries.some((e) => e.order.offline_emergency);

  if (!isOffline && !hasEmergency) {
    try {
      const res = await commitUniversalHandoverSession(params);
      return { ...res, queuedOffline: false };
    } catch (err) {
      if (!isLikelyNetworkError(err)) throw err;
    }
  }

  const nowIso = new Date().toISOString();
  const handoverNo = generateUniversalHandoverNo();
  const channelSummary: Record<string, number> = {};
  let totalPcs = 0;
  const items: UniversalHandoverItem[] = params.entries.map((e) => {
    const o = e.order;
    const pcs = o.items.reduce((s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty), 0);
    totalPcs += pcs;
    channelSummary[o.source_label] = (channelSummary[o.source_label] || 0) + 1;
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
      items_summary: o.items.map((it) => `${it.sku} (${it.qty})`).join(', '),
      prev_status: o.current_status,
      next_status: 'queued_offline',
      matched: !o.offline_emergency,
      daily_seq_no: o.daily_seq_no,
    };
  });

  const previewSession: UniversalHandoverSession = {
    id: `HO-OFFLINE-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    handover_no: handoverNo,
    handover_date: nowIso.slice(0, 10),
    courier_name: params.courierName.trim() || 'Ekspedisi (Offline)',
    driver_name: String(params.driverName || '').trim(),
    vehicle_no: String(params.vehicleNo || '').trim().toUpperCase(),
    operator_name: params.operatorName || 'Admin',
    operator_username: params.operatorUsername || '',
    total_packages: items.length,
    total_pcs: totalPcs,
    channel_summary: channelSummary,
    items,
    notes: String(params.notes || '').trim(),
    created_at: nowIso,
    updated_at: nowIso,
  };

  const entry: QueuedHandoverSubmission = {
    id: previewSession.id,
    created_at: nowIso,
    entries: params.entries,
    courierName: params.courierName,
    driverName: params.driverName,
    vehicleNo: params.vehicleNo,
    notes: params.notes,
    operatorName: params.operatorName,
    operatorUsername: params.operatorUsername,
    previewSession,
  };
  const current = await getHandoverOutbox();
  await setHandoverOutbox([entry, ...current]);
  return { session: previewSession, syncWarnings: ['Tersimpan di antrean offline'], queuedOffline: true };
}

export async function syncHandoverOutbox(
  productCatalog?: ProductItem[] | Map<string, ProductItem> | null
): Promise<{ syncedCount: number; remainingCount: number; errors: string[] }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const q = await getHandoverOutbox();
    return { syncedCount: 0, remainingCount: q.length, errors: [] };
  }
  const queue = await getHandoverOutbox();
  if (queue.length === 0) return { syncedCount: 0, remainingCount: 0, errors: [] };

  const remaining: QueuedHandoverSubmission[] = [];
  const errors: string[] = [];
  let syncedCount = 0;

  for (const item of queue) {
    try {
      const resolvedEntries: StagedHandoverScanEntry[] = [];
      for (const e of item.entries) {
        if (e.order.offline_emergency) {
          const lookupRes = await lookupUniversalOrderByCode(e.scanned_code, { productCatalog });
          if (lookupRes.bestMatch) {
            resolvedEntries.push({ ...e, order: lookupRes.bestMatch });
          } else {
            resolvedEntries.push(e);
          }
        } else {
          resolvedEntries.push(e);
        }
      }
      await commitUniversalHandoverSession({
        entries: resolvedEntries,
        courierName: item.courierName,
        driverName: item.driverName,
        vehicleNo: item.vehicleNo,
        notes: item.notes,
        operatorName: item.operatorName,
        operatorUsername: item.operatorUsername,
      });
      syncedCount++;
    } catch (err: any) {
      errors.push(`${item.previewSession.handover_no}: ${err?.message || err}`);
      remaining.push({ ...item, lastError: err?.message || String(err) });
    }
  }

  await setHandoverOutbox(remaining);
  return { syncedCount, remainingCount: remaining.length, errors };
}

const packingSearchCache = new Map<string, { ts: number; data: UniversalPackingRecord[] }>();
const handoverSearchCache = new Map<string, { ts: number; data: UniversalHandoverSession[] }>();

function setBoundedSearchCache<T>(cache: Map<string, { ts: number; data: T[] }>, key: string, data: T[]) {
  if (cache.size >= 40) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { ts: Date.now(), data });
}

/**
 * Pencarian on-demand seluruh riwayat `universal_packing_records` di Supabase B
 * saat user mencari No. Order / Resi / No. Packing / No. Handover / SKU / Tanggal di luar 300 data terbaru.
 */
export async function searchUniversalPackingRecords(params: {
  query?: string;
  date?: string;
  source?: string;
  status?: string;
  limit?: number;
}): Promise<UniversalPackingRecord[] | null> {
  if (packingStorageMode === 'system_docs') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const qRaw = String(params.query || '').trim();
  const dateRaw = String(params.date || '').trim();
  const sourceRaw = String(params.source || 'all').trim();
  const statusRaw = String(params.status || 'all').trim();
  if (qRaw.length < 2 && !dateRaw) return null;

  const safeLimit = Math.max(1, Math.min(300, Number(params.limit) || 150));
  const cacheKey = `${qRaw.toUpperCase()}|${dateRaw}|${sourceRaw}|${statusRaw}|${safeLimit}`;
  const cached = packingSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < SEARCH_CACHE_TTL_MS) {
    return cached.data;
  }

  const baseFilters: string[] = [];
  if (dateRaw) {
    const range = getWibDateUtcRange(dateRaw);
    if (range) {
      baseFilters.push(`completed_at=gte.${encodeURIComponent(range.startIso)}`);
      baseFilters.push(`completed_at=lt.${encodeURIComponent(range.endIso)}`);
    }
  }
  if (sourceRaw && sourceRaw !== 'all') {
    baseFilters.push(`source_type=eq.${encodeURIComponent(sourceRaw)}`);
  }
  if (statusRaw && statusRaw !== 'all') {
    baseFilters.push(`status=eq.${encodeURIComponent(statusRaw)}`);
  }

  const cleanQ = qRaw.replace(/[*(),]/g, '').trim();
  const queryFilters = [...baseFilters];
  if (cleanQ.length >= 2) {
    const encQ = encodeURIComponent(`*${cleanQ}*`);
    queryFilters.push(
      `or=(order_no.ilike.${encQ},tracking_no.ilike.${encQ},packing_no.ilike.${encQ},handover_no.ilike.${encQ},recipient_name.ilike.${encQ},operator_name.ilike.${encQ})`
    );
  }

  try {
    let rows = await fulfilmentSupabaseFetch<any[]>(
      'universal_packing_records',
      'GET',
      null,
      `select=${PACKING_COLS}&${queryFilters.join('&')}&order=completed_at.desc&limit=${safeLimit}`
    );

    if ((!Array.isArray(rows) || rows.length === 0) && cleanQ.length >= 4 && /^[A-Z0-9._-]+$/i.test(cleanQ)) {
      const skuJson = JSON.stringify([{ sku: cleanQ.toUpperCase() }]);
      const skuFilters = [
        ...baseFilters,
        `expected_items=cs.${encodeURIComponent(skuJson)}`,
      ];
      rows = await fulfilmentSupabaseFetch<any[]>(
        'universal_packing_records',
        'GET',
        null,
        `select=${PACKING_COLS}&${skuFilters.join('&')}&order=completed_at.desc&limit=${safeLimit}`
      ).catch(() => []);
    }

    const list = (Array.isArray(rows) ? rows : []).map(normalizePackingRow);
    setBoundedSearchCache(packingSearchCache, cacheKey, list);
    return list;
  } catch (err) {
    if (isFulfilmentMissingTableError(err)) {
      packingStorageMode = 'system_docs';
      return null;
    }
    throw err;
  }
}

/**
 * Pencarian on-demand seluruh riwayat `universal_handover_sessions` di Supabase B
 * saat user mencari No. SJ Kurir / No. Order / Resi / Kurir / Tanggal di luar 300 sesi terbaru.
 */
export async function searchUniversalHandoverSessions(params: {
  query?: string;
  date?: string;
  limit?: number;
}): Promise<UniversalHandoverSession[] | null> {
  if (handoverStorageMode === 'system_docs') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const qRaw = String(params.query || '').trim();
  const dateRaw = String(params.date || '').trim();
  if (qRaw.length < 2 && !dateRaw) return null;

  const safeLimit = Math.max(1, Math.min(300, Number(params.limit) || 150));
  const cacheKey = `${qRaw.toUpperCase()}|${dateRaw}|${safeLimit}`;
  const cached = handoverSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < SEARCH_CACHE_TTL_MS) {
    return cached.data;
  }

  const baseFilters: string[] = [];
  if (dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
    baseFilters.push(`handover_date=eq.${encodeURIComponent(dateRaw)}`);
  }

  const cleanQ = qRaw.replace(/[*(),]/g, '').trim();
  const queryFilters = [...baseFilters];
  if (cleanQ.length >= 2) {
    const encQ = encodeURIComponent(`*${cleanQ}*`);
    queryFilters.push(
      `or=(handover_no.ilike.${encQ},courier_name.ilike.${encQ},driver_name.ilike.${encQ},operator_name.ilike.${encQ})`
    );
  }

  try {
    let rows = await fulfilmentSupabaseFetch<any[]>(
      'universal_handover_sessions',
      'GET',
      null,
      `select=${HANDOVER_COLS}&${queryFilters.join('&')}&order=updated_at.desc&limit=${safeLimit}`
    );

    if ((!Array.isArray(rows) || rows.length === 0) && cleanQ.length >= 4 && /^[A-Z0-9._-]+$/i.test(cleanQ)) {
      const upper = cleanQ.toUpperCase();
      const [byOrder, byTracking] = await Promise.all([
        fulfilmentSupabaseFetch<any[]>(
          'universal_handover_sessions',
          'GET',
          null,
          `select=${HANDOVER_COLS}&${[...baseFilters, `items=cs.${encodeURIComponent(JSON.stringify([{ order_no: upper }]))}`].join('&')}&order=updated_at.desc&limit=${safeLimit}`
        ).catch(() => []),
        fulfilmentSupabaseFetch<any[]>(
          'universal_handover_sessions',
          'GET',
          null,
          `select=${HANDOVER_COLS}&${[...baseFilters, `items=cs.${encodeURIComponent(JSON.stringify([{ tracking_no: upper }]))}`].join('&')}&order=updated_at.desc&limit=${safeLimit}`
        ).catch(() => []),
      ]);
      const mergedMap = new Map<string, any>();
      for (const r of [...(Array.isArray(byOrder) ? byOrder : []), ...(Array.isArray(byTracking) ? byTracking : [])]) {
        if (r?.id && !mergedMap.has(String(r.id))) mergedMap.set(String(r.id), r);
      }
      rows = Array.from(mergedMap.values());
    }

    const list = (Array.isArray(rows) ? rows : []).map(normalizeHandoverRow);
    setBoundedSearchCache(handoverSearchCache, cacheKey, list);
    return list;
  } catch (err) {
    if (isFulfilmentMissingTableError(err)) {
      handoverStorageMode = 'system_docs';
      return null;
    }
    throw err;
  }
}
