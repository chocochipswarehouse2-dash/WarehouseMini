/**
 * Internal Request Service — Modul Permintaan Pengiriman (Endorsement / Affiliate / KOL / Hamper / Event)
 *
 * Penyimpanan Utama: **Supabase B (`vxongwtxmhjixhzeoidp.supabase.co`)**
 *   - `public.internal_shipping_requests`  (Header kampanye `REQ-YYMMDD-XXX`)
 *   - `public.internal_request_shipments`  (Paket penerima `IRQ-YYMMDD-XXXX`)
 * Fallback otomatis ke `wms_system_docs` (Supabase A) jika DDL Supabase B belum dijalankan.
 *
 * Kepatuhan Egress (`GEMINI.md` §2):
 *   - Watermark Gate ~150B (`fetchFulfilmentWatermark`) + IndexedDB cache + SWR 60s + in-flight dedup.
 *   - `fetchInternalRequestLiveStockForAdmin` di-gate keras oleh `canProcessInternalRequestWarehouse(session)`
 *     sehingga sesi Marketing menghasilkan **0 byte egress** stok rak/Store.
 */

import { PickingListItem, ProductItem, UserSession } from '../types';
import {
  DEFAULT_ONLINE_FULFILMENT_SETUP,
  computeDisplayStoreStocksForSku,
  fetchFulfilmentWatermark,
  fetchOnlineFulfilmentSetup,
  fulfilmentSupabaseFetch,
} from './onlineFulfilmentService';
import {
  createPickingSuratJalanSupabase,
  fetchStockForSkus,
  getAreaFromLokasi,
  getPickingPriority,
  getSystemDocs,
  saveSystemDoc,
  supabaseFetch,
} from './supabase';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import {
  canProcessInternalRequestWarehouse,
  isMarketingOnlySession,
} from './permissions';
import {
  allocateBlocksByZoneWithReservations,
  expandBatchIdsWithBlokF,
  fetchActivePickingReservationsForSkus,
  fetchPickingLogAuditForPickingRows,
  fetchPickingObstacleResolutionsMap,
  getBlokFSjCode,
  getParentBatchSjCode,
  isBlokFSjCode,
  OverPickAlertEntry,
  PickingObstacleResolutionsMap,
  recordChannelStockSyncTimestamp,
  WrongSkuAlertEntry,
} from './pickingZoneAndAuditService';
import { reconcilePendingPickingWithWaLogs } from './pickingSync';
import { sortLocationsByChannelStrategy } from '../utils/pickingAllocationEngine';
import { formatWaPickingBatchMessage } from '../utils/waPickingFormatter';
import { lookupProductBySku } from '../utils/productLookup';
import { DEFAULT_BLOK_F_PICKING_WA_GROUP, getFonnteConfig, sendFonnteMessage } from './whatsapp';

// =========================================================================
// TYPES & CONSTANTS
// =========================================================================

export type InternalRequestCategory =
  | 'endorsement'
  | 'affiliate'
  | 'kol'
  | 'hamper'
  | 'kol_event'
  | 'lainnya';

export type InternalRequestWmsStatus =
  | 'draft'          // Persiapan kolaboratif (belum masuk antrean Warehouse)
  | 'submitted'      // Legacy alias → tampil di Siap Diproses
  | 'ready'          // Siap Diproses di antrean Warehouse
  | 'processing'     // Sedang Diproses (Picking / Packing)
  | 'ready_pickup'   // Dalam Pengiriman (sudah packing / menunggu serah)
  | 'shipped'        // Dalam Pengiriman (sudah dikirim / ada resi)
  | 'delivered'      // Selesai / Diterima
  | 'on_hold'        // Perlu Konfirmasi (mis. stok kosong dari Gudang → minta ganti Marketing)
  | 'cancelled';     // Batal

export type InternalRequestCourierType =
  | 'expedition'
  | 'instant_3pl'
  | 'internal_courier'
  | 'self_pickup';

export type InternalRequestItemType = 'catalog' | 'non_catalog';

export interface InternalRequestItem {
  id: string;
  item_type: InternalRequestItemType;
  sku: string; // SKU asli Master Produk untuk 'catalog'; 'NON-CATALOG' untuk 'non_catalog'
  nama_produk: string;
  size: string;
  qty: number;
  unit?: string;
  photo_url?: string;
  notes?: string;
  source_warehouse?: string;
  no_sj_dealpos?: string;
  sj_updated_at?: string;
  sj_updated_by?: string;
  lokasi?: string;
  item_status: 'ready' | 'sold_out' | 'cancelled';
}

export interface InternalRequestHistoryLog {
  at: string;
  by: string;
  role: string;
  action: string;
  note: string;
}

export interface InternalRequestPendingChange {
  id: string;
  type: 'edit_item' | 'change_address' | 'change_courier' | 'cancel_shipment';
  reason: string;
  detail: string;
  requested_by: string;
  requested_at: string;
  status: 'pending' | 'approved' | 'rejected';
  resolved_by?: string;
  resolved_at?: string;
  admin_note?: string;
}

export interface InternalRequestReturnNotice {
  flagged: boolean;
  reason: string;
  return_method: 'expedition' | 'internal_courier' | 'self_drop';
  return_tracking_no?: string;
  items_to_return: Array<{
    item_id: string;
    sku: string;
    nama_produk: string;
    size: string;
    qty: number;
  }>;
  need_replacement: boolean;
  notes?: string;
  flagged_by: string;
  flagged_at: string;
  status: 'pending_receive' | 'received' | 'cancelled';
  received_by?: string;
  received_at?: string;
  received_notes?: string;
  no_sj_return_dealpos?: string;
  replacement_shipment_no?: string;
}

export interface InternalRequestPrintFlags {
  picking_printed_at?: string;
  picking_invoice?: string;
  label_printed_at?: string;
  is_packed?: boolean;
  packed_at?: string;
  packing_no?: string;
  packed_by?: string;
  packing_station?: string;
  handover_no?: string;
  handed_over_at?: string;
  _package_notes?: string;
  _sender_name?: string;
  _stock_issue_note?: string;
}

export type InternalCourierGroup = 'INSTAN' | 'SAMEDAY' | 'INTERNAL' | 'JNE' | 'LAINNYA';

export const INTERNAL_COURIER_GROUP_ORDER: InternalCourierGroup[] = [
  'INSTAN',
  'SAMEDAY',
  'INTERNAL',
  'JNE',
  'LAINNYA',
];

export const INTERNAL_COURIER_GROUP_LABELS: Record<InternalCourierGroup, string> = {
  INSTAN: 'Instan',
  SAMEDAY: 'Same Day',
  INTERNAL: 'Kurir Internal',
  JNE: 'JNE',
  LAINNYA: 'Ekspedisi Lain',
};

const INTERNAL_COURIER_SHORT_CODES: Record<InternalCourierGroup, string> = {
  INSTAN: 'INS',
  SAMEDAY: 'SD',
  INTERNAL: 'INT',
  JNE: 'JNE',
  LAINNYA: 'EXP',
};

export interface InternalRequestPodSummary {
  receiver_name: string;
  relation?: string;
  photo_urls?: string[];
  gps?: { lat: number; lng: number; accuracy?: number };
  delivered_at: string;
  courier_user_name?: string;
}

export interface InternalRequestSummaryCounts {
  total: number;
  draft: number;
  submitted: number;
  ready: number;
  processing: number;
  ready_pickup: number;
  shipped: number;
  delivered: number;
  on_hold: number;
  cancelled: number;
  return_flagged: number;
  pending_changes: number;
}

export interface InternalRequestHeader {
  id: string;
  request_no: string;
  title: string;
  category: InternalRequestCategory;
  requester_id: string;
  requester_name: string;
  requester_division: string;
  target_ship_date: string;
  batch_sj_dealpos: Record<string, string>;
  notes: string;
  summary_counts: InternalRequestSummaryCounts;
  status: 'active' | 'completed' | 'cancelled';
  created_at: string;
  updated_at: string;
}

export interface InternalRequestShipment {
  id: string;
  shipment_no: string; // IRQ-YYMMDD-XXXX (QR Label A6)
  request_id: string;
  request_no: string;  // REQ-YYMMDD-XXX
  parent_shipment_id?: string;
  category: InternalRequestCategory;
  recipient_name: string;
  social_handle: string;
  recipient_phone: string;
  recipient_address: string;
  recipient_city: string;
  maps_url: string;
  sender_name?: string;
  package_notes?: string;
  stock_issue_note?: string;
  courier_type: InternalRequestCourierType;
  courier_name: string;
  tracking_no: string;
  items: InternalRequestItem[];
  batch_id: string;
  daily_seq_no?: number | null;
  daily_seq_date?: string;
  wms_status: InternalRequestWmsStatus;
  pending_change_request?: InternalRequestPendingChange | null;
  return_notice?: InternalRequestReturnNotice | null;
  print_flags: InternalRequestPrintFlags;
  pod_summary?: InternalRequestPodSummary | null;
  history_logs: InternalRequestHistoryLog[];
  created_at: string;
  updated_at: string;
}

export interface InternalRequestRecipientInput {
  recipient_name: string;
  social_handle?: string;
  recipient_phone?: string;
  recipient_address?: string;
  recipient_city?: string;
  maps_url?: string;
  sender_name?: string;
  package_notes?: string;
  courier_type: InternalRequestCourierType;
  courier_name: string;
  items: InternalRequestItem[];
}

export interface InternalRequestCreateHeaderInput {
  title: string;
  category: InternalRequestCategory;
  target_ship_date?: string;
  notes?: string;
}

export interface InternalRequestStockInfo {
  sku: string;
  warehouseTotalQty: number;
  primaryLokasi: string;
  primaryArea?: string;
  locations: Array<{ lokasi: string; area: string; qty: number; priority: number }>;
  storeStocks: Array<{ store: string; qty: number }>;
}

export interface InternalPlannedShipmentWithSeq {
  shipment: InternalRequestShipment;
  seqNo: number;
  seqDate: string;
  courierGroup: InternalCourierGroup;
  batchId?: string;
}

export interface InternalPlannedPickingItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty_req: number;
  orderSeqNos: number[];
}

export interface InternalPlannedCourierBlock {
  courierGroup: InternalCourierGroup;
  label: string;
  batchNoSj: string;
  seqDate: string;
  seqStart: number;
  seqEnd: number;
  totalOrders: number;
  totalPickQty: number;
  nonCatalogCount: number;
  plannedShipments: InternalPlannedShipmentWithSeq[];
  pickingItems: InternalPlannedPickingItem[];
  existingInvoicePicking?: string;
}

export interface InternalItemPickingProgress {
  status: 'picked' | 'picking' | 'waiting_blok_f' | 'short' | 'waiting' | 'non_catalog' | 'untracked';
  pickedQty: number;
  requiredQty: number;
  shortQty: number;
  invoicePicking?: string;
  blokFInvoicePicking?: string;
  pickerName?: string;
  lokasiPicked?: string;
}

export interface InternalPickingProgressResult {
  itemStatusMap: Map<string, InternalItemPickingProgress>;
  orderStatusMap: Map<
    string,
    {
      status: 'picked' | 'picking' | 'waiting_blok_f' | 'short' | 'waiting' | 'non_catalog_only' | 'untracked';
      pickedQty: number;
      requiredQty: number;
      shortQty: number;
      invoicePicking?: string;
    }
  >;
  batchMetaMap: Map<
    string,
    { invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }
  >;
  blokFBatchMetaMap: Map<
    string,
    { invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }
  >;
  shortPickAlerts: Array<{
    shipment: InternalRequestShipment;
    item: InternalRequestItem;
    shortQty: number;
    batchNoSj: string;
    invoicePicking?: string;
  }>;
  overPickAlerts: OverPickAlertEntry[];
  wrongSkuAlerts: WrongSkuAlertEntry[];
  obstacleResolutions: PickingObstacleResolutionsMap;
}

export interface InternalRequestDataset {
  requests: InternalRequestHeader[];
  shipments: InternalRequestShipment[];
  source: 'supabase_b' | 'fallback_docs' | 'cache';
  tableMissing: boolean;
}

export const INTERNAL_REQUEST_CATEGORIES: Array<{
  value: InternalRequestCategory;
  label: string;
  shortLabel: string;
  badgeClass: string;
}> = [
  { value: 'endorsement', label: 'Endorsement', shortLabel: 'Endorse', badgeClass: 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300' },
  { value: 'affiliate', label: 'Affiliate', shortLabel: 'Affiliate', badgeClass: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300' },
  { value: 'kol', label: 'KOL', shortLabel: 'KOL', badgeClass: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/30 dark:text-fuchsia-300' },
  { value: 'hamper', label: 'Hamper', shortLabel: 'Hamper', badgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
  { value: 'kol_event', label: 'KOL Event', shortLabel: 'Event', badgeClass: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300' },
  { value: 'lainnya', label: 'Permintaan Lain', shortLabel: 'Lainnya', badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
];

export const INTERNAL_REQUEST_STATUS_META: Record<
  InternalRequestWmsStatus,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  draft: { label: 'Draft', shortLabel: 'Draft', badgeClass: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  submitted: { label: 'Siap Diproses', shortLabel: 'Siap', badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300' },
  ready: { label: 'Siap Diproses', shortLabel: 'Siap', badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300' },
  processing: { label: 'Sedang Diproses', shortLabel: 'Proses', badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300' },
  on_hold: { label: 'Perlu Konfirmasi', shortLabel: 'Konfirmasi', badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300' },
  ready_pickup: { label: 'Menunggu Pickup/Drop', shortLabel: 'Pickup', badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300' },
  shipped: { label: 'Dalam Pengiriman', shortLabel: 'Dikirim', badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300' },
  delivered: { label: 'Selesai', shortLabel: 'Selesai', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300' },
  cancelled: { label: 'Batal', shortLabel: 'Batal', badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300' },
};

export const CUSTOM_COURIER_OPTION = '__OTHER__';

export const DEFAULT_INTERNAL_COURIERS: Array<{
  label: string;
  type: InternalRequestCourierType;
}> = [
  { label: 'JNE', type: 'expedition' },
  { label: 'Lion Parcel', type: 'expedition' },
  { label: 'J&T', type: 'expedition' },
  { label: 'SiCepat', type: 'expedition' },
  { label: 'AnterAja', type: 'expedition' },
  { label: 'Instan Gojek/Grab', type: 'instant_3pl' },
  { label: 'Kurir Internal', type: 'internal_courier' },
  { label: 'Ambil Sendiri', type: 'self_pickup' },
];

export const TABLE_INTERNAL_REQUESTS = 'internal_shipping_requests';
export const TABLE_INTERNAL_SHIPMENTS = 'internal_request_shipments';

const FALLBACK_DOC_REQUESTS = 'wms_internal_requests_v1';
const FALLBACK_DOC_SHIPMENTS = 'wms_internal_request_shipments_v1';
const IDB_CACHE_KEY = 'wms_internal_request_cache_b_v1';
const SWR_TTL_MS = 60 * 1000;

interface MemoryCache {
  requests: InternalRequestHeader[];
  shipments: InternalRequestShipment[];
  watermarkReq: string;
  watermarkShip: string;
  ts: number;
  tableMissing: boolean;
}

let memoryCache: MemoryCache | null = null;
let inFlightFetch: Promise<InternalRequestDataset> | null = null;

// =========================================================================
// HELPERS
// =========================================================================

function getWibDateCode(date = new Date()): string {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  const d = new Date(wibMs);
  const yy = String(d.getUTCFullYear()).slice(-2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function makeUuidLike(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function generateRequestNo(existingNos: Iterable<string> = []): string {
  const dateCode = getWibDateCode();
  const prefix = `REQ-${dateCode}-`;
  let maxSeq = 0;
  for (const no of existingNos) {
    if (String(no || '').startsWith(prefix)) {
      const num = parseInt(String(no).slice(prefix.length), 10);
      if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function generateShipmentNo(existingNos: Set<string>, seqSeed: number): string {
  const dateCode = getWibDateCode();
  let attempt = seqSeed;
  while (attempt < seqSeed + 500) {
    const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2);
    const num = String((attempt % 9999) + 1).padStart(4, '0');
    const candidate = `IRQ-${dateCode}-${num}${attempt === seqSeed ? '' : rand}`;
    if (!existingNos.has(candidate)) {
      existingNos.add(candidate);
      return candidate;
    }
    attempt += 1;
  }
  return `IRQ-${dateCode}-${Date.now().toString().slice(-4)}`;
}

function isMissingTableError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('404') ||
    msg.includes('pgrst205') ||
    msg.includes('42p01') ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function getActorInfo(session: UserSession | null): { id: string; name: string; role: string } {
  return {
    id: String(session?.username || session?.nik || 'system'),
    name: String(session?.name || session?.username || 'User WMS'),
    role: String(session?.role || '-'),
  };
}

export function computeSummaryCounts(shipments: InternalRequestShipment[]): InternalRequestSummaryCounts {
  const c: InternalRequestSummaryCounts = {
    total: 0,
    draft: 0,
    submitted: 0,
    ready: 0,
    processing: 0,
    ready_pickup: 0,
    shipped: 0,
    delivered: 0,
    on_hold: 0,
    cancelled: 0,
    return_flagged: 0,
    pending_changes: 0,
  };
  for (const s of shipments) {
    c.total += 1;
    if (s.wms_status in c) {
      (c as any)[s.wms_status] += 1;
    }
    if (s.return_notice?.flagged && s.return_notice.status !== 'cancelled') {
      c.return_flagged += 1;
    }
    if (s.pending_change_request?.status === 'pending') {
      c.pending_changes += 1;
    }
  }
  return c;
}

/**
 * Mencari varian ukuran saudara dari model produk yang sama di Master Produk
 * agar user dapat mengganti size (XS/S/M/L/XL) dalam 1 klik tanpa mencari ulang.
 */
export function findSameModelSizeVariants(
  sku: string,
  productCatalog: ProductItem[]
): Array<{ sku: string; size: string; nama_produk: string }> {
  const cleanSku = String(sku || '').trim().toUpperCase();
  if (!cleanSku || cleanSku === 'NON-CATALOG' || !Array.isArray(productCatalog) || productCatalog.length === 0) {
    return [];
  }
  const target = productCatalog.find((p) => String(p.k || '').trim().toUpperCase() === cleanSku);
  if (!target) return [];
  const baseName = String(target.p || target.n || '').trim().toLowerCase();
  if (!baseName) return [];

  const SIZE_ORDER: Record<string, number> = {
    XXS: 1, XS: 2, S: 3, M: 4, L: 5, XL: 6, XXL: 7, '2XL': 7, '3XL': 8, XXXL: 8, '4XL': 9,
  };

  const seen = new Set<string>();
  const siblings: Array<{ sku: string; size: string; nama_produk: string }> = [];
  for (const p of productCatalog) {
    const pName = String(p.p || p.n || '').trim().toLowerCase();
    if (pName !== baseName) continue;
    const pSku = String(p.k || '').trim().toUpperCase();
    const pSize = String(p.s || '-').trim();
    if (!pSku || seen.has(pSku)) continue;
    seen.add(pSku);
    siblings.push({ sku: pSku, size: pSize, nama_produk: String(p.p || p.n || pSku).trim() });
  }

  siblings.sort((a, b) => {
    const wa = SIZE_ORDER[a.size.toUpperCase()] ?? 50;
    const wb = SIZE_ORDER[b.size.toUpperCase()] ?? 50;
    if (wa !== wb) return wa - wb;
    return a.size.localeCompare(b.size);
  });

  return siblings.length > 1 ? siblings : [];
}

function safeParseJson<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function normalizeHeaderRow(row: Record<string, any>): InternalRequestHeader {
  return {
    id: String(row.id || ''),
    request_no: String(row.request_no || ''),
    title: String(row.title || 'Permintaan Pengiriman'),
    category: (row.category || 'endorsement') as InternalRequestCategory,
    requester_id: String(row.requester_id || ''),
    requester_name: String(row.requester_name || ''),
    requester_division: String(row.requester_division || 'Marketing'),
    target_ship_date: String(row.target_ship_date || ''),
    batch_sj_dealpos: safeParseJson<Record<string, string>>(row.batch_sj_dealpos, {}),
    notes: String(row.notes || ''),
    summary_counts: safeParseJson<InternalRequestSummaryCounts>(row.summary_counts, computeSummaryCounts([])),
    status: (row.status || 'active') as 'active' | 'completed' | 'cancelled',
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: String(row.updated_at || new Date().toISOString()),
  };
}

function normalizeShipmentRow(row: Record<string, any>): InternalRequestShipment {
  const printFlags = safeParseJson<InternalRequestPrintFlags>(row.print_flags, {});
  return {
    id: String(row.id || ''),
    shipment_no: String(row.shipment_no || ''),
    request_id: String(row.request_id || ''),
    request_no: String(row.request_no || ''),
    parent_shipment_id: row.parent_shipment_id ? String(row.parent_shipment_id) : '',
    category: (row.category || 'endorsement') as InternalRequestCategory,
    recipient_name: String(row.recipient_name || ''),
    social_handle: String(row.social_handle || ''),
    recipient_phone: String(row.recipient_phone || ''),
    recipient_address: String(row.recipient_address || ''),
    recipient_city: String(row.recipient_city || ''),
    maps_url: String(row.maps_url || ''),
    sender_name: typeof printFlags._sender_name === 'string' ? printFlags._sender_name : '',
    package_notes: typeof printFlags._package_notes === 'string' ? printFlags._package_notes : '',
    stock_issue_note: typeof printFlags._stock_issue_note === 'string' ? printFlags._stock_issue_note : '',
    courier_type: (row.courier_type || 'expedition') as InternalRequestCourierType,
    courier_name: String(row.courier_name || ''),
    tracking_no: String(row.tracking_no || ''),
    items: safeParseJson<InternalRequestItem[]>(row.items, []),
    batch_id: String(row.batch_id || ''),
    daily_seq_no: row.daily_seq_no ?? null,
    daily_seq_date: String(row.daily_seq_date || ''),
    wms_status: (row.wms_status || 'ready') as InternalRequestWmsStatus,
    pending_change_request: safeParseJson<InternalRequestPendingChange | null>(row.pending_change_request, null),
    return_notice: safeParseJson<InternalRequestReturnNotice | null>(row.return_notice, null),
    print_flags: printFlags,
    pod_summary: safeParseJson<InternalRequestPodSummary | null>(row.pod_summary, null),
    history_logs: safeParseJson<InternalRequestHistoryLog[]>(row.history_logs, []),
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: String(row.updated_at || new Date().toISOString()),
  };
}

function toDbHeaderPayload(h: InternalRequestHeader): Record<string, unknown> {
  return {
    id: h.id,
    request_no: h.request_no,
    title: h.title,
    category: h.category,
    requester_id: h.requester_id,
    requester_name: h.requester_name,
    requester_division: h.requester_division,
    target_ship_date: h.target_ship_date,
    batch_sj_dealpos: h.batch_sj_dealpos || {},
    notes: h.notes || '',
    summary_counts: h.summary_counts || computeSummaryCounts([]),
    status: h.status,
    created_at: h.created_at,
    updated_at: h.updated_at,
  };
}

function toDbShipmentPayload(s: InternalRequestShipment): Record<string, unknown> {
  const mergedPrintFlags: InternalRequestPrintFlags = {
    ...(s.print_flags || {}),
    ...(s.package_notes !== undefined ? { _package_notes: s.package_notes } : {}),
    ...(s.sender_name !== undefined ? { _sender_name: s.sender_name } : {}),
    ...(s.stock_issue_note !== undefined ? { _stock_issue_note: s.stock_issue_note } : {}),
  };
  return {
    id: s.id,
    shipment_no: s.shipment_no,
    request_id: s.request_id,
    request_no: s.request_no,
    parent_shipment_id: s.parent_shipment_id || '',
    category: s.category,
    recipient_name: s.recipient_name,
    social_handle: s.social_handle || '',
    recipient_phone: s.recipient_phone || '',
    recipient_address: s.recipient_address || '',
    recipient_city: s.recipient_city || '',
    maps_url: s.maps_url || '',
    courier_type: s.courier_type,
    courier_name: s.courier_name || '',
    tracking_no: s.tracking_no || '',
    items: s.items || [],
    batch_id: s.batch_id || '',
    daily_seq_no: s.daily_seq_no ?? null,
    daily_seq_date: s.daily_seq_date || '',
    wms_status: s.wms_status,
    pending_change_request: s.pending_change_request || null,
    return_notice: s.return_notice || null,
    print_flags: mergedPrintFlags,
    pod_summary: s.pod_summary || null,
    history_logs: s.history_logs || [],
    created_at: s.created_at,
    updated_at: s.updated_at,
  };
}

async function persistIdbCache(cache: MemoryCache): Promise<void> {
  memoryCache = cache;
  try {
    await setLocalDbMeta(IDB_CACHE_KEY, cache);
  } catch {}
}

async function readIdbCache(): Promise<MemoryCache | null> {
  if (memoryCache) return memoryCache;
  try {
    const data = await getLocalDbMeta<MemoryCache>(IDB_CACHE_KEY);
    if (data && Array.isArray(data.requests) && Array.isArray(data.shipments)) {
      memoryCache = data;
      return data;
    }
  } catch {}
  return null;
}

async function loadFallbackDocs(): Promise<{
  requests: InternalRequestHeader[];
  shipments: InternalRequestShipment[];
}> {
  const [reqDocs, shipDocs] = await Promise.all([
    getSystemDocs(FALLBACK_DOC_REQUESTS, true),
    getSystemDocs(FALLBACK_DOC_SHIPMENTS, true),
  ]);
  const requestsRaw = reqDocs[0]?.content ? safeParseJson<any[]>(reqDocs[0].content, []) : [];
  const shipmentsRaw = shipDocs[0]?.content ? safeParseJson<any[]>(shipDocs[0].content, []) : [];
  return {
    requests: Array.isArray(requestsRaw) ? requestsRaw.map(normalizeHeaderRow) : [],
    shipments: Array.isArray(shipmentsRaw) ? shipmentsRaw.map(normalizeShipmentRow) : [],
  };
}

async function saveFallbackDocs(
  requests: InternalRequestHeader[],
  shipments: InternalRequestShipment[],
  actorName: string
): Promise<void> {
  const now = new Date().toISOString();
  await Promise.all([
    saveSystemDoc({
      section_id: FALLBACK_DOC_REQUESTS,
      content: JSON.stringify(requests),
      updated_by: actorName,
      updated_at: now,
    }),
    saveSystemDoc({
      section_id: FALLBACK_DOC_SHIPMENTS,
      content: JSON.stringify(shipments),
      updated_by: actorName,
      updated_at: now,
    }),
  ]);
}

export function emitInternalRequestsUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('wms_internal_requests_updated'));
  }
}

// =========================================================================
// FETCH WITH WATERMARK GATE & SWR CACHE
// =========================================================================

export async function fetchInternalRequestsData(
  forceRefresh = false
): Promise<InternalRequestDataset> {
  if (!forceRefresh && memoryCache && Date.now() - memoryCache.ts < SWR_TTL_MS) {
    return {
      requests: memoryCache.requests,
      shipments: memoryCache.shipments,
      source: memoryCache.tableMissing ? 'fallback_docs' : 'cache',
      tableMissing: memoryCache.tableMissing,
    };
  }

  if (inFlightFetch && !forceRefresh) {
    return inFlightFetch;
  }

  const run = async (): Promise<InternalRequestDataset> => {
    const local = await readIdbCache();

    const [wmReq, wmShip] = await Promise.all([
      fetchFulfilmentWatermark(TABLE_INTERNAL_REQUESTS, 'updated_at'),
      fetchFulfilmentWatermark(TABLE_INTERNAL_SHIPMENTS, 'updated_at'),
    ]);

    const wmReqSig = wmReq ? `${wmReq.latestMarker}|${wmReq.totalCount}` : '';
    const wmShipSig = wmShip ? `${wmShip.latestMarker}|${wmShip.totalCount}` : '';

    if (
      !forceRefresh &&
      local &&
      !local.tableMissing &&
      wmReq &&
      wmShip &&
      local.watermarkReq === wmReqSig &&
      local.watermarkShip === wmShipSig
    ) {
      const refreshed: MemoryCache = { ...local, ts: Date.now() };
      memoryCache = refreshed;
      return {
        requests: refreshed.requests,
        shipments: refreshed.shipments,
        source: 'cache',
        tableMissing: false,
      };
    }

    try {
      const [reqRows, shipRows] = await Promise.all([
        fulfilmentSupabaseFetch<Record<string, any>[]>(
          TABLE_INTERNAL_REQUESTS,
          'GET',
          undefined,
          'select=*&order=created_at.desc&limit=500'
        ),
        fulfilmentSupabaseFetch<Record<string, any>[]>(
          TABLE_INTERNAL_SHIPMENTS,
          'GET',
          undefined,
          'select=*&order=created_at.desc&limit=2000'
        ),
      ]);

      const requests = Array.isArray(reqRows) ? reqRows.map(normalizeHeaderRow) : [];
      const shipments = Array.isArray(shipRows) ? shipRows.map(normalizeShipmentRow) : [];

      await persistIdbCache({
        requests,
        shipments,
        watermarkReq: wmReqSig,
        watermarkShip: wmShipSig,
        ts: Date.now(),
        tableMissing: false,
      });

      return {
        requests,
        shipments,
        source: 'supabase_b',
        tableMissing: false,
      };
    } catch (err) {
      if (isMissingTableError(err)) {
        const fallback = await loadFallbackDocs();
        await persistIdbCache({
          requests: fallback.requests,
          shipments: fallback.shipments,
          watermarkReq: '',
          watermarkShip: '',
          ts: Date.now(),
          tableMissing: true,
        });
        return {
          requests: fallback.requests,
          shipments: fallback.shipments,
          source: 'fallback_docs',
          tableMissing: true,
        };
      }
      if (local) {
        return {
          requests: local.requests,
          shipments: local.shipments,
          source: 'cache',
          tableMissing: local.tableMissing,
        };
      }
      throw err;
    }
  };

  inFlightFetch = run().finally(() => {
    inFlightFetch = null;
  });
  return inFlightFetch;
}

// =========================================================================
// PERSIST HELPERS
// =========================================================================

async function upsertHeaderAndShipments(
  headersToSave: InternalRequestHeader[],
  shipmentsToSave: InternalRequestShipment[],
  actorName: string
): Promise<boolean> {
  const cached = await readIdbCache();
  let useFallback = Boolean(cached?.tableMissing);

  if (!useFallback) {
    try {
      if (headersToSave.length > 0) {
        await fulfilmentSupabaseFetch(
          TABLE_INTERNAL_REQUESTS,
          'POST',
          headersToSave.map(toDbHeaderPayload),
          'on_conflict=id'
        );
      }
      if (shipmentsToSave.length > 0) {
        const CHUNK = 100;
        for (let i = 0; i < shipmentsToSave.length; i += CHUNK) {
          const slice = shipmentsToSave.slice(i, i + CHUNK);
          await fulfilmentSupabaseFetch(
            TABLE_INTERNAL_SHIPMENTS,
            'POST',
            slice.map(toDbShipmentPayload),
            'on_conflict=id'
          );
        }
      }
    } catch (err) {
      if (isMissingTableError(err)) {
        useFallback = true;
      } else {
        throw err;
      }
    }
  }

  const current = await readIdbCache();
  const nextReqMap = new Map<string, InternalRequestHeader>();
  for (const r of current?.requests || []) nextReqMap.set(r.id, r);
  for (const r of headersToSave) nextReqMap.set(r.id, r);

  const nextShipMap = new Map<string, InternalRequestShipment>();
  for (const s of current?.shipments || []) nextShipMap.set(s.id, s);
  for (const s of shipmentsToSave) nextShipMap.set(s.id, s);

  const nextRequests = Array.from(nextReqMap.values()).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
  );
  const nextShipments = Array.from(nextShipMap.values()).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
  );

  if (useFallback) {
    await saveFallbackDocs(nextRequests, nextShipments, actorName);
  }

  await persistIdbCache({
    requests: nextRequests,
    shipments: nextShipments,
    watermarkReq: '',
    watermarkShip: '',
    ts: Date.now(),
    tableMissing: useFallback,
  });

  emitInternalRequestsUpdated();
  return useFallback;
}

function recomputeHeaderSummary(
  header: InternalRequestHeader,
  allShipments: InternalRequestShipment[],
  nowIso: string
): InternalRequestHeader {
  const rel = allShipments.filter((s) => s.request_id === header.id);
  const counts = computeSummaryCounts(rel);
  const nonDraft = counts.total - counts.draft;
  const allDone = nonDraft > 0 && counts.draft === 0 && counts.delivered + counts.cancelled === counts.total;
  const allCancelled = counts.total > 0 && counts.cancelled === counts.total;
  return {
    ...header,
    summary_counts: counts,
    status: allCancelled ? 'cancelled' : allDone ? 'completed' : 'active',
    updated_at: nowIso,
  };
}

// =========================================================================
// CREATE / DRAFT / APPEND / SUBMIT / DELETE
// =========================================================================

export async function createInternalRequestBatch(
  headerInput: InternalRequestCreateHeaderInput,
  recipientInputs: InternalRequestRecipientInput[],
  session: UserSession | null,
  options?: { saveAsDraft?: boolean; appendToRequestId?: string }
): Promise<{
  header: InternalRequestHeader;
  shipments: InternalRequestShipment[];
  usedFallback: boolean;
}> {
  if (!recipientInputs || recipientInputs.length === 0) {
    throw new Error('Minimal harus ada 1 penerima paket.');
  }

  const saveAsDraft = Boolean(options?.saveAsDraft);
  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();
  const current = await fetchInternalRequestsData(false);

  let header: InternalRequestHeader;
  if (options?.appendToRequestId) {
    const existingHdr = current.requests.find((r) => r.id === options.appendToRequestId);
    if (!existingHdr) {
      throw new Error('Kampanye induk tidak ditemukan.');
    }
    header = existingHdr;
  } else {
    const requestNo = generateRequestNo(current.requests.map((r) => r.request_no));
    header = {
      id: makeUuidLike('req'),
      request_no: requestNo,
      title: String(headerInput.title || '').trim() || `Permintaan ${headerInput.category}`,
      category: headerInput.category,
      requester_id: actor.id,
      requester_name: actor.name,
      requester_division: String(session?.divisi || actor.role || 'Marketing'),
      target_ship_date: String(headerInput.target_ship_date || '').trim(),
      batch_sj_dealpos: {},
      notes: String(headerInput.notes || '').trim(),
      summary_counts: computeSummaryCounts([]),
      status: 'active',
      created_at: nowIso,
      updated_at: nowIso,
    };
  }

  const existingShipNos = new Set(current.shipments.map((s) => s.shipment_no));
  const baseSeq = current.shipments.length + 1;

  const shipments: InternalRequestShipment[] = recipientInputs.map((rec, idx) => {
    const shipNo = generateShipmentNo(existingShipNos, baseSeq + idx);
    const cleanedItems: InternalRequestItem[] = (rec.items || [])
      .filter((it) => it && Number(it.qty) > 0 && (it.sku || it.nama_produk))
      .map((it) => ({
        ...it,
        id: it.id || makeUuidLike('itm'),
        item_type: it.item_type === 'non_catalog' || !it.sku || it.sku === 'NON-CATALOG' ? 'non_catalog' : 'catalog',
        sku: it.item_type === 'non_catalog' || !it.sku ? 'NON-CATALOG' : String(it.sku).trim().toUpperCase(),
        qty: Math.max(1, Math.floor(Number(it.qty) || 1)),
        item_status: it.item_status || 'ready',
      }));

    if (!saveAsDraft && cleanedItems.length === 0) {
      throw new Error(`Penerima "${rec.recipient_name}" belum memiliki produk. Simpan sebagai Draft dulu bila ingin melengkapi nanti.`);
    }

    const pkgNotes = String(rec.package_notes || '').trim();
    const senderName = String(rec.sender_name || '').trim();
    const initialStatus: InternalRequestWmsStatus = saveAsDraft ? 'draft' : 'ready';

    return {
      id: makeUuidLike('irq'),
      shipment_no: shipNo,
      request_id: header.id,
      request_no: header.request_no,
      parent_shipment_id: '',
      category: header.category,
      recipient_name: String(rec.recipient_name || '').trim(),
      social_handle: String(rec.social_handle || '').trim(),
      recipient_phone: String(rec.recipient_phone || '').trim(),
      recipient_address: String(rec.recipient_address || '').trim(),
      recipient_city: String(rec.recipient_city || '').trim(),
      maps_url: String(rec.maps_url || '').trim(),
      sender_name: senderName,
      package_notes: pkgNotes,
      stock_issue_note: '',
      courier_type: rec.courier_type || 'expedition',
      courier_name: String(rec.courier_name || 'JNE').trim(),
      tracking_no: '',
      items: cleanedItems,
      batch_id: '',
      daily_seq_no: null,
      daily_seq_date: '',
      wms_status: initialStatus,
      pending_change_request: null,
      return_notice: null,
      print_flags: {
        _package_notes: pkgNotes,
        _sender_name: senderName,
        _stock_issue_note: '',
      },
      pod_summary: null,
      history_logs: [
        {
          at: nowIso,
          by: actor.name,
          role: actor.role,
          action: saveAsDraft ? 'draft_created' : 'created',
          note: saveAsDraft
            ? `Disimpan sebagai Draft (${cleanedItems.length} item).`
            : `Dikirim ke antrean Warehouse (${cleanedItems.length} item).`,
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
    };
  });

  const allNextShipments = [...current.shipments, ...shipments];
  const updatedHeader = recomputeHeaderSummary(header, allNextShipments, nowIso);
  const usedFallback = await upsertHeaderAndShipments([updatedHeader], shipments, actor.name);
  return { header: updatedHeader, shipments, usedFallback };
}

export async function submitDraftShipmentsToWarehouse(
  shipmentIds: string[],
  session: UserSession | null
): Promise<number> {
  if (!shipmentIds.length) return 0;
  const targetSet = new Set(shipmentIds);
  const data = await fetchInternalRequestsData(false);
  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();

  const updatedShipments: InternalRequestShipment[] = [];
  for (const s of data.shipments) {
    if (!targetSet.has(s.id) || s.wms_status !== 'draft') continue;
    if (!s.recipient_name.trim()) {
      throw new Error(`Paket ${s.shipment_no}: Nama penerima wajib diisi.`);
    }
    if (!s.items || s.items.length === 0) {
      throw new Error(`Paket ${s.shipment_no} (${s.recipient_name}) belum memiliki produk.`);
    }
    updatedShipments.push({
      ...s,
      wms_status: 'ready',
      history_logs: [
        ...(s.history_logs || []),
        {
          at: nowIso,
          by: actor.name,
          role: actor.role,
          action: 'submitted_to_warehouse',
          note: `Draft dikirim ke antrean Warehouse (${s.items.length} item).`,
        },
      ],
      updated_at: nowIso,
    });
  }

  if (updatedShipments.length === 0) {
    throw new Error('Tidak ada paket Draft siap kirim yang dipilih.');
  }

  const updMap = new Map(updatedShipments.map((s) => [s.id, s]));
  const allNextShipments = data.shipments.map((s) => updMap.get(s.id) || s);
  const affectedReqIds = new Set(updatedShipments.map((s) => s.request_id));
  const updatedHeaders = data.requests
    .filter((r) => affectedReqIds.has(r.id))
    .map((r) => recomputeHeaderSummary(r, allNextShipments, nowIso));

  await upsertHeaderAndShipments(updatedHeaders, updatedShipments, actor.name);
  return updatedShipments.length;
}

export async function bulkApplyItemToDraftShipments(
  shipmentIds: string[],
  itemTemplate: Omit<InternalRequestItem, 'id'>,
  session: UserSession | null
): Promise<number> {
  if (!shipmentIds.length) return 0;
  const targetSet = new Set(shipmentIds);
  const data = await fetchInternalRequestsData(false);
  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();

  const updatedShipments: InternalRequestShipment[] = [];
  for (const s of data.shipments) {
    if (!targetSet.has(s.id) || s.wms_status !== 'draft') continue;
    const nextItems = [...(s.items || [])];
    if (itemTemplate.item_type === 'catalog' && itemTemplate.sku && itemTemplate.sku !== 'NON-CATALOG') {
      const idx = nextItems.findIndex(
        (it) => it.item_type === 'catalog' && it.sku.toUpperCase() === itemTemplate.sku.toUpperCase()
      );
      if (idx >= 0) {
        nextItems[idx] = { ...nextItems[idx], qty: nextItems[idx].qty + Math.max(1, itemTemplate.qty) };
      } else {
        nextItems.push({ ...itemTemplate, id: makeUuidLike('itm') });
      }
    } else {
      nextItems.push({ ...itemTemplate, id: makeUuidLike('itm') });
    }
    updatedShipments.push({
      ...s,
      items: nextItems,
      history_logs: [
        ...(s.history_logs || []),
        {
          at: nowIso,
          by: actor.name,
          role: actor.role,
          action: 'bulk_item_added',
          note: `Menambahkan ${itemTemplate.qty}x ${itemTemplate.item_type === 'catalog' ? itemTemplate.sku : itemTemplate.nama_produk}.`,
        },
      ],
      updated_at: nowIso,
    });
  }

  if (updatedShipments.length === 0) return 0;
  await upsertHeaderAndShipments([], updatedShipments, actor.name);
  return updatedShipments.length;
}

export async function deleteDraftShipments(
  shipmentIds: string[],
  session: UserSession | null
): Promise<number> {
  if (!shipmentIds.length) return 0;
  const targetSet = new Set(shipmentIds);
  const data = await fetchInternalRequestsData(false);
  const toDelete = data.shipments.filter((s) => targetSet.has(s.id) && s.wms_status === 'draft');
  if (toDelete.length === 0) return 0;

  const delIds = new Set(toDelete.map((s) => s.id));
  const actor = getActorInfo(session);
  const cached = await readIdbCache();
  const useFallback = Boolean(cached?.tableMissing);
  const nowIso = new Date().toISOString();

  if (!useFallback) {
    try {
      const idList = Array.from(delIds).map((id) => encodeURIComponent(id)).join(',');
      await fulfilmentSupabaseFetch(
        TABLE_INTERNAL_SHIPMENTS,
        'DELETE',
        undefined,
        `id=in.(${idList})`
      );
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
    }
  }

  const remainingShipments = data.shipments.filter((s) => !delIds.has(s.id));
  const remainingCountByReq = new Map<string, number>();
  for (const s of remainingShipments) {
    remainingCountByReq.set(s.request_id, (remainingCountByReq.get(s.request_id) || 0) + 1);
  }
  const affectedReqIds = new Set(toDelete.map((s) => s.request_id));
  const emptyReqIds = new Set<string>();
  const remainingRequests: InternalRequestHeader[] = [];
  for (const r of data.requests) {
    if (affectedReqIds.has(r.id) && (remainingCountByReq.get(r.id) || 0) === 0) {
      emptyReqIds.add(r.id);
    } else if (affectedReqIds.has(r.id)) {
      remainingRequests.push(recomputeHeaderSummary(r, remainingShipments, nowIso));
    } else {
      remainingRequests.push(r);
    }
  }

  if (!useFallback && emptyReqIds.size > 0) {
    try {
      const reqIdList = Array.from(emptyReqIds).map((id) => encodeURIComponent(id)).join(',');
      await fulfilmentSupabaseFetch(
        TABLE_INTERNAL_REQUESTS,
        'DELETE',
        undefined,
        `id=in.(${reqIdList})`
      );
    } catch {}
  }

  if (useFallback) {
    await saveFallbackDocs(remainingRequests, remainingShipments, actor.name);
  }

  await persistIdbCache({
    requests: remainingRequests,
    shipments: remainingShipments,
    watermarkReq: '',
    watermarkShip: '',
    ts: Date.now(),
    tableMissing: useFallback,
  });

  emitInternalRequestsUpdated();
  return toDelete.length;
}

export async function updateInternalRequestShipment(
  shipmentId: string,
  patch: Partial<
    Pick<
      InternalRequestShipment,
      | 'recipient_name'
      | 'social_handle'
      | 'recipient_phone'
      | 'recipient_address'
      | 'recipient_city'
      | 'maps_url'
      | 'sender_name'
      | 'package_notes'
      | 'stock_issue_note'
      | 'courier_type'
      | 'courier_name'
      | 'items'
      | 'wms_status'
      | 'tracking_no'
      | 'batch_id'
    >
  >,
  session: UserSession | null,
  logAction = 'updated',
  logNote = 'Data paket diperbarui.'
): Promise<InternalRequestShipment> {
  const data = await fetchInternalRequestsData(false);
  const existing = data.shipments.find((s) => s.id === shipmentId);
  if (!existing) throw new Error('Paket Internal Request tidak ditemukan.');

  // Lock Rule: Marketing bebas edit selama di Draft / Siap Diproses / Perlu Konfirmasi; terkunci setelah Sedang Diproses
  const editableStatusesForMarketing = new Set<InternalRequestWmsStatus>([
    'draft',
    'submitted',
    'ready',
    'on_hold',
  ]);
  if (isMarketingOnlySession(session) && !editableStatusesForMarketing.has(existing.wms_status)) {
    throw new Error(
      'Paket sudah diproses gudang sehingga tidak dapat diubah langsung. Gunakan tombol "Ajukan Perubahan / Batal".'
    );
  }

  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();

  const updated: InternalRequestShipment = {
    ...existing,
    ...patch,
    print_flags: {
      ...(existing.print_flags || {}),
      ...(patch.package_notes !== undefined ? { _package_notes: patch.package_notes } : {}),
      ...(patch.sender_name !== undefined ? { _sender_name: patch.sender_name } : {}),
      ...(patch.stock_issue_note !== undefined ? { _stock_issue_note: patch.stock_issue_note } : {}),
    },
    history_logs: [
      ...(existing.history_logs || []),
      { at: nowIso, by: actor.name, role: actor.role, action: logAction, note: logNote },
    ],
    updated_at: nowIso,
  };

  const allNextShipments = data.shipments.map((s) => (s.id === shipmentId ? updated : s));
  const parentHeader = data.requests.find((r) => r.id === existing.request_id);
  const updatedHeaders = parentHeader
    ? [recomputeHeaderSummary(parentHeader, allNextShipments, nowIso)]
    : [];

  await upsertHeaderAndShipments(updatedHeaders, [updated], actor.name);
  return updated;
}

export async function flagShipmentOutOfStockToMarketing(
  shipmentId: string,
  note: string,
  session: UserSession | null
): Promise<InternalRequestShipment> {
  if (!canProcessInternalRequestWarehouse(session)) {
    throw new Error('Hanya Admin / Warehouse yang dapat menandai stok kosong.');
  }
  const cleanNote = String(note || '').trim();
  if (!cleanNote) {
    throw new Error('Tuliskan catatan item/size yang kosong agar tim Marketing tahu harus mengganti apa.');
  }
  return updateInternalRequestShipment(
    shipmentId,
    { wms_status: 'on_hold', stock_issue_note: cleanNote },
    session,
    'out_of_stock_notice',
    `Minta ganti produk/size ke Marketing: ${cleanNote}`
  );
}

export async function resubmitShipmentAfterRevision(
  shipmentId: string,
  nextItems: InternalRequestItem[],
  note: string,
  session: UserSession | null
): Promise<InternalRequestShipment> {
  if (!nextItems || nextItems.length === 0) {
    throw new Error('Minimal harus ada 1 item produk sebelum dikirim ulang ke Warehouse.');
  }
  return updateInternalRequestShipment(
    shipmentId,
    { items: nextItems, stock_issue_note: '', wms_status: 'ready' },
    session,
    'revised_resubmitted',
    note || 'Produk diperbarui & dikirim ulang ke antrean Warehouse.'
  );
}

export async function cancelInternalRequestShipment(
  shipmentId: string,
  reason: string,
  session: UserSession | null
): Promise<InternalRequestShipment> {
  return updateInternalRequestShipment(
    shipmentId,
    { wms_status: 'cancelled' },
    session,
    'cancelled',
    `Dibatalkan: ${reason || '-'}`
  );
}

export async function submitMarketingChangeRequest(
  shipmentId: string,
  payload: {
    type: InternalRequestPendingChange['type'];
    reason: string;
    detail: string;
  },
  session: UserSession | null
): Promise<InternalRequestShipment> {
  const data = await fetchInternalRequestsData(false);
  const existing = data.shipments.find((s) => s.id === shipmentId);
  if (!existing) throw new Error('Paket tidak ditemukan.');

  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();
  const reqObj: InternalRequestPendingChange = {
    id: makeUuidLike('chg'),
    type: payload.type,
    reason: String(payload.reason || '').trim(),
    detail: String(payload.detail || '').trim(),
    requested_by: actor.name,
    requested_at: nowIso,
    status: 'pending',
  };

  const updated: InternalRequestShipment = {
    ...existing,
    pending_change_request: reqObj,
    history_logs: [
      ...(existing.history_logs || []),
      {
        at: nowIso,
        by: actor.name,
        role: actor.role,
        action: 'change_requested',
        note: `Ajukan perubahan (${payload.type}): ${payload.reason}`,
      },
    ],
    updated_at: nowIso,
  };

  const allNextShipments = data.shipments.map((s) => (s.id === shipmentId ? updated : s));
  const parentHeader = data.requests.find((r) => r.id === existing.request_id);
  const updatedHeaders = parentHeader
    ? [recomputeHeaderSummary(parentHeader, allNextShipments, nowIso)]
    : [];

  await upsertHeaderAndShipments(updatedHeaders, [updated], actor.name);
  return updated;
}

export async function resolveMarketingChangeRequest(
  shipmentId: string,
  decision: 'approve' | 'reject',
  adminNote: string,
  session: UserSession | null
): Promise<InternalRequestShipment> {
  if (!canProcessInternalRequestWarehouse(session)) {
    throw new Error('Hanya Admin / Warehouse yang dapat menindaklanjuti pengajuan perubahan.');
  }
  const data = await fetchInternalRequestsData(false);
  const existing = data.shipments.find((s) => s.id === shipmentId);
  if (!existing || !existing.pending_change_request) {
    throw new Error('Tidak ada pengajuan perubahan aktif pada paket ini.');
  }

  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();
  const isCancelApprove =
    decision === 'approve' && existing.pending_change_request.type === 'cancel_shipment';

  const updated: InternalRequestShipment = {
    ...existing,
    wms_status: isCancelApprove ? 'cancelled' : existing.wms_status,
    pending_change_request: {
      ...existing.pending_change_request,
      status: decision === 'approve' ? 'approved' : 'rejected',
      resolved_by: actor.name,
      resolved_at: nowIso,
      admin_note: adminNote,
    },
    history_logs: [
      ...(existing.history_logs || []),
      {
        at: nowIso,
        by: actor.name,
        role: actor.role,
        action: decision === 'approve' ? 'change_approved' : 'change_rejected',
        note: `Pengajuan perubahan ${decision === 'approve' ? 'disetujui' : 'ditolak'}: ${adminNote || '-'}`,
      },
    ],
    updated_at: nowIso,
  };

  const allNextShipments = data.shipments.map((s) => (s.id === shipmentId ? updated : s));
  const parentHeader = data.requests.find((r) => r.id === existing.request_id);
  const updatedHeaders = parentHeader
    ? [recomputeHeaderSummary(parentHeader, allNextShipments, nowIso)]
    : [];

  await upsertHeaderAndShipments(updatedHeaders, [updated], actor.name);
  return updated;
}

export async function flagInternalShipmentReturnNotice(
  shipmentId: string,
  payload: {
    reason: string;
    return_method: InternalRequestReturnNotice['return_method'];
    return_tracking_no?: string;
    items_to_return: InternalRequestReturnNotice['items_to_return'];
    need_replacement: boolean;
    notes?: string;
  },
  session: UserSession | null
): Promise<InternalRequestShipment> {
  const data = await fetchInternalRequestsData(false);
  const existing = data.shipments.find((s) => s.id === shipmentId);
  if (!existing) throw new Error('Paket tidak ditemukan.');

  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();

  const notice: InternalRequestReturnNotice = {
    flagged: true,
    reason: String(payload.reason || '').trim(),
    return_method: payload.return_method || 'expedition',
    return_tracking_no: String(payload.return_tracking_no || '').trim(),
    items_to_return: payload.items_to_return || [],
    need_replacement: Boolean(payload.need_replacement),
    notes: String(payload.notes || '').trim(),
    flagged_by: actor.name,
    flagged_at: nowIso,
    status: 'pending_receive',
  };

  const updated: InternalRequestShipment = {
    ...existing,
    return_notice: notice,
    history_logs: [
      ...(existing.history_logs || []),
      {
        at: nowIso,
        by: actor.name,
        role: actor.role,
        action: 'return_flagged',
        note: `Ditandai akan diretur/kembali (${notice.items_to_return.length} item): ${notice.reason}${notice.need_replacement ? ' [Butuh Pengganti]' : ''}`,
      },
    ],
    updated_at: nowIso,
  };

  const allNextShipments = data.shipments.map((s) => (s.id === shipmentId ? updated : s));
  const parentHeader = data.requests.find((r) => r.id === existing.request_id);
  const updatedHeaders = parentHeader
    ? [recomputeHeaderSummary(parentHeader, allNextShipments, nowIso)]
    : [];

  await upsertHeaderAndShipments(updatedHeaders, [updated], actor.name);
  return updated;
}

export async function confirmInternalReturnReceivedWarehouse(
  shipmentId: string,
  params: {
    receivedNotes: string;
    noSjReturnDealpos?: string;
    createReplacement?: boolean;
  },
  session: UserSession | null
): Promise<{ shipment: InternalRequestShipment; replacement?: InternalRequestShipment }> {
  if (!canProcessInternalRequestWarehouse(session)) {
    throw new Error('Hanya Admin / Warehouse yang dapat mengonfirmasi penerimaan barang kembali.');
  }

  const data = await fetchInternalRequestsData(false);
  const existing = data.shipments.find((s) => s.id === shipmentId);
  if (!existing || !existing.return_notice) {
    throw new Error('Data notifikasi barang kembali tidak ditemukan.');
  }

  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();
  const shipmentsToSave: InternalRequestShipment[] = [];
  let replacement: InternalRequestShipment | undefined;

  if (params.createReplacement) {
    const existingNos = new Set(data.shipments.map((s) => s.shipment_no));
    let suffixIdx = 1;
    let repNo = `${existing.shipment_no}-T${suffixIdx}`;
    while (existingNos.has(repNo)) {
      suffixIdx += 1;
      repNo = `${existing.shipment_no}-T${suffixIdx}`;
    }

    const repItems: InternalRequestItem[] = existing.return_notice.items_to_return.map((ri) => ({
      id: makeUuidLike('itm'),
      item_type: ri.sku && ri.sku !== 'NON-CATALOG' ? 'catalog' : 'non_catalog',
      sku: ri.sku || 'NON-CATALOG',
      nama_produk: ri.nama_produk,
      size: ri.size || '-',
      qty: Math.max(1, Number(ri.qty) || 1),
      item_status: 'ready',
    }));

    replacement = {
      id: makeUuidLike('irq'),
      shipment_no: repNo,
      request_id: existing.request_id,
      request_no: existing.request_no,
      parent_shipment_id: existing.id,
      category: existing.category,
      recipient_name: existing.recipient_name,
      social_handle: existing.social_handle,
      recipient_phone: existing.recipient_phone,
      recipient_address: existing.recipient_address,
      recipient_city: existing.recipient_city,
      maps_url: existing.maps_url,
      sender_name: existing.sender_name || '',
      package_notes: `Kiriman pengganti dari ${existing.shipment_no}`,
      stock_issue_note: '',
      courier_type: existing.courier_type,
      courier_name: existing.courier_name,
      tracking_no: '',
      items: repItems.length > 0 ? repItems : existing.items.map((it) => ({ ...it, id: makeUuidLike('itm'), no_sj_dealpos: '' })),
      batch_id: '',
      wms_status: 'ready',
      pending_change_request: null,
      return_notice: null,
      print_flags: {
        _package_notes: `Kiriman pengganti dari ${existing.shipment_no}`,
        _sender_name: existing.sender_name || '',
      },
      pod_summary: null,
      history_logs: [
        {
          at: nowIso,
          by: actor.name,
          role: actor.role,
          action: 'created_replacement',
          note: `Dibuat sebagai kiriman pengganti dari ${existing.shipment_no}.`,
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
    };
    shipmentsToSave.push(replacement);
  }

  const updated: InternalRequestShipment = {
    ...existing,
    return_notice: {
      ...existing.return_notice,
      status: 'received',
      received_by: actor.name,
      received_at: nowIso,
      received_notes: String(params.receivedNotes || '').trim(),
      no_sj_return_dealpos: String(params.noSjReturnDealpos || '').trim(),
      replacement_shipment_no: replacement?.shipment_no || existing.return_notice.replacement_shipment_no,
    },
    history_logs: [
      ...(existing.history_logs || []),
      {
        at: nowIso,
        by: actor.name,
        role: actor.role,
        action: 'return_received',
        note: `Barang kembali diterima gudang.${params.noSjReturnDealpos ? ` SJ Balik: ${params.noSjReturnDealpos}.` : ''}${replacement ? ` Pengganti: ${replacement.shipment_no}.` : ''}`,
      },
    ],
    updated_at: nowIso,
  };
  shipmentsToSave.unshift(updated);

  const allNextShipments = [
    ...data.shipments.map((s) => (s.id === shipmentId ? updated : s)),
    ...(replacement ? [replacement] : []),
  ];
  const parentHeader = data.requests.find((r) => r.id === existing.request_id);
  const updatedHeaders = parentHeader
    ? [recomputeHeaderSummary(parentHeader, allNextShipments, nowIso)]
    : [];

  await upsertHeaderAndShipments(updatedHeaders, shipmentsToSave, actor.name);
  return { shipment: updated, replacement };
}

export async function updateInternalShipmentSjDealposBatch(
  shipmentIds: string[],
  sjNo: string,
  sourceWarehouse: string,
  session: UserSession | null
): Promise<void> {
  if (!canProcessInternalRequestWarehouse(session)) {
    throw new Error('Hanya Admin / Warehouse yang dapat mengisi No. SJ Mutasi DealPOS.');
  }
  const cleanSj = String(sjNo || '').trim().toUpperCase();
  if (!cleanSj) throw new Error('Nomor SJ DealPOS tidak boleh kosong.');
  const targetSet = new Set(shipmentIds);
  const data = await fetchInternalRequestsData(false);
  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();

  const updatedShipments: InternalRequestShipment[] = [];
  const affectedRequestIds = new Set<string>();

  for (const s of data.shipments) {
    if (!targetSet.has(s.id)) continue;
    affectedRequestIds.add(s.request_id);
    const nextItems = (s.items || []).map((it) => {
      if (it.item_type !== 'catalog') return it;
      return {
        ...it,
        source_warehouse: sourceWarehouse || it.source_warehouse || 'Warehouse',
        no_sj_dealpos: cleanSj,
        sj_updated_at: nowIso,
        sj_updated_by: actor.name,
      };
    });
    updatedShipments.push({
      ...s,
      items: nextItems,
      history_logs: [
        ...(s.history_logs || []),
        {
          at: nowIso,
          by: actor.name,
          role: actor.role,
          action: 'sj_dealpos_batch',
          note: `No. SJ DealPOS (${sourceWarehouse || 'Warehouse'} → Endorsement): ${cleanSj}`,
        },
      ],
      updated_at: nowIso,
    });
  }

  const updatedHeaders = data.requests
    .filter((r) => affectedRequestIds.has(r.id))
    .map((r) => ({
      ...r,
      batch_sj_dealpos: {
        ...(r.batch_sj_dealpos || {}),
        [sourceWarehouse || 'Warehouse']: cleanSj,
      },
      updated_at: nowIso,
    }));

  await upsertHeaderAndShipments(updatedHeaders, updatedShipments, actor.name);
}

export async function updateInternalShipmentSjDealposIndividual(
  updates: Array<{ shipmentId: string; itemId: string; no_sj_dealpos: string; source_warehouse?: string }>,
  session: UserSession | null
): Promise<void> {
  if (!canProcessInternalRequestWarehouse(session)) {
    throw new Error('Hanya Admin / Warehouse yang dapat mengisi No. SJ Mutasi DealPOS.');
  }
  const data = await fetchInternalRequestsData(false);
  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();

  const byShip = new Map<string, Map<string, { sj: string; wh?: string }>>();
  for (const u of updates) {
    if (!byShip.has(u.shipmentId)) byShip.set(u.shipmentId, new Map());
    byShip.get(u.shipmentId)!.set(u.itemId, {
      sj: String(u.no_sj_dealpos || '').trim().toUpperCase(),
      wh: u.source_warehouse,
    });
  }

  const updatedShipments: InternalRequestShipment[] = [];
  for (const s of data.shipments) {
    const itemMap = byShip.get(s.id);
    if (!itemMap) continue;
    let changed = false;
    const nextItems = (s.items || []).map((it) => {
      const upd = itemMap.get(it.id);
      if (!upd) return it;
      changed = true;
      return {
        ...it,
        source_warehouse: upd.wh || it.source_warehouse || 'Warehouse',
        no_sj_dealpos: upd.sj,
        sj_updated_at: nowIso,
        sj_updated_by: actor.name,
      };
    });
    if (changed) {
      updatedShipments.push({
        ...s,
        items: nextItems,
        history_logs: [
          ...(s.history_logs || []),
          {
            at: nowIso,
            by: actor.name,
            role: actor.role,
            action: 'sj_dealpos_item',
            note: 'No. SJ DealPOS diperbarui terpisah per item.',
          },
        ],
        updated_at: nowIso,
      });
    }
  }

  if (updatedShipments.length > 0) {
    await upsertHeaderAndShipments([], updatedShipments, actor.name);
  }
}

export async function bulkUpdateInternalShipmentStatus(
  shipmentIds: string[],
  nextStatus: InternalRequestWmsStatus,
  session: UserSession | null,
  note?: string
): Promise<void> {
  if (!canProcessInternalRequestWarehouse(session)) {
    throw new Error('Hanya Admin / Warehouse yang dapat mengubah status pemrosesan gudang.');
  }
  const targetSet = new Set(shipmentIds);
  const data = await fetchInternalRequestsData(false);
  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();

  const updatedShipments: InternalRequestShipment[] = [];
  for (const s of data.shipments) {
    if (!targetSet.has(s.id)) continue;
    updatedShipments.push({
      ...s,
      wms_status: nextStatus,
      history_logs: [
        ...(s.history_logs || []),
        {
          at: nowIso,
          by: actor.name,
          role: actor.role,
          action: 'status_updated',
          note: note || `Status diubah ke ${INTERNAL_REQUEST_STATUS_META[nextStatus]?.label || nextStatus}.`,
        },
      ],
      updated_at: nowIso,
    });
  }

  if (updatedShipments.length === 0) return;
  const updMap = new Map(updatedShipments.map((s) => [s.id, s]));
  const allNextShipments = data.shipments.map((s) => updMap.get(s.id) || s);
  const affectedReqIds = new Set(updatedShipments.map((s) => s.request_id));
  const updatedHeaders = data.requests
    .filter((r) => affectedReqIds.has(r.id))
    .map((r) => recomputeHeaderSummary(r, allNextShipments, nowIso));

  await upsertHeaderAndShipments(updatedHeaders, updatedShipments, actor.name);
}

export async function updateInternalShipmentResiAndCourier(
  shipmentId: string,
  params: {
    tracking_no: string;
    courier_name?: string;
    courier_type?: InternalRequestCourierType;
    markShipped?: boolean;
  },
  session: UserSession | null
): Promise<InternalRequestShipment> {
  if (!canProcessInternalRequestWarehouse(session)) {
    throw new Error('Hanya Admin / Warehouse yang dapat mengupdate resi.');
  }
  const cleanResi = String(params.tracking_no || '').trim();
  const nextStatus: InternalRequestWmsStatus | undefined =
    params.markShipped && cleanResi ? 'shipped' : undefined;

  return updateInternalRequestShipment(
    shipmentId,
    {
      tracking_no: cleanResi,
      ...(params.courier_name ? { courier_name: params.courier_name } : {}),
      ...(params.courier_type ? { courier_type: params.courier_type } : {}),
      ...(nextStatus ? { wms_status: nextStatus } : {}),
    },
    session,
    'resi_updated',
    cleanResi
      ? `Resi diperbarui: ${cleanResi}${nextStatus === 'shipped' ? ' (status → Dalam Pengiriman)' : ''}.`
      : 'Resi dikosongkan.'
  );
}

// =========================================================================
// ADMIN-ONLY ON-DEMAND LIVE STOCK CHECK (0 BYTE EGRESS FOR MARKETING)
// =========================================================================

export async function fetchInternalRequestLiveStockForAdmin(
  shipments: InternalRequestShipment[],
  productCatalog: ProductItem[],
  session: UserSession | null
): Promise<Map<string, InternalRequestStockInfo>> {
  if (!canProcessInternalRequestWarehouse(session)) {
    return new Map();
  }

  const activeStatuses = new Set<InternalRequestWmsStatus>(['submitted', 'ready', 'processing', 'on_hold']);
  const skuSet = new Set<string>();
  for (const s of shipments) {
    if (!activeStatuses.has(s.wms_status)) continue;
    for (const it of s.items || []) {
      if (it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG' && it.item_status !== 'cancelled' && it.item_status !== 'sold_out') {
        skuSet.add(it.sku.trim().toUpperCase());
      }
    }
  }

  const skus = Array.from(skuSet);
  if (skus.length === 0) return new Map();

  const [stockRows, setup] = await Promise.all([
    fetchStockForSkus(skus, { forceRefresh: true }),
    fetchOnlineFulfilmentSetup(false).catch(() => DEFAULT_ONLINE_FULFILMENT_SETUP),
  ]);

  const bySku = new Map<string, InternalRequestStockInfo>();
  for (const sku of skus) {
    bySku.set(sku, {
      sku,
      warehouseTotalQty: 0,
      primaryLokasi: '-',
      primaryArea: '',
      locations: [],
      storeStocks: computeDisplayStoreStocksForSku(sku, setup, productCatalog),
    });
  }

  for (const row of stockRows || []) {
    const sku = String(row.sku || row.kode || '').trim().toUpperCase();
    const entry = bySku.get(sku);
    if (!entry) continue;
    const qty = Number(row.sisa_stok ?? row.qty ?? 0) || 0;
    if (qty <= 0) continue;
    const lokasi = String(row.lokasi || '').trim();
    const area = String(row.area || getAreaFromLokasi(lokasi) || '').trim();
    const priority = getPickingPriority(lokasi, area);
    if (priority >= 1 && priority <= 4) {
      entry.warehouseTotalQty += qty;
    }
    entry.locations.push({ lokasi, area, qty, priority });
  }

  for (const entry of bySku.values()) {
    const pool = sortLocationsByChannelStrategy(entry.locations, 'manual_retur');
    const rankedLocs = pool.primaryLocs.map((l) => ({
      lokasi: l.lokasi,
      area: l.area,
      qty: l.qty,
      priority: l.effectivePriority,
    }));
    const repairLocs = pool.repairAlternatives.map((r) => ({
      lokasi: r.lokasi,
      area: getAreaFromLokasi(r.lokasi),
      qty: r.qty,
      priority: getPickingPriority(r.lokasi),
    }));
    entry.locations = [...rankedLocs, ...repairLocs];
    const primary = pool.primaryLocs.find((l) => l.qty > 0);
    entry.primaryLokasi = primary ? primary.lokasi : '-';
    entry.primaryArea = primary ? primary.area : '';
  }

  recordChannelStockSyncTimestamp('internal_request');
  return bySku;
}

/**
 * Mengurutkan daftar item picking berdasarkan urutan prioritas gedung & kode rak (`manual_retur`).
 */
export function sortInternalPickingItemsByLocation<T>(
  items: T[],
  getLokasi: (item: T) => string
): T[] {
  if (items.length <= 1) return items;
  const uniqueLocs = Array.from(
    new Set(items.map((it) => String(getLokasi(it) || '').trim().toUpperCase()).filter(Boolean))
  );
  const pool = sortLocationsByChannelStrategy(
    uniqueLocs.map((lokasi) => ({ lokasi, qty: 1, area: getAreaFromLokasi(lokasi) })),
    'manual_retur'
  );
  const rankMap = new Map<string, number>();
  pool.primaryLocs.forEach((loc, idx) => rankMap.set(loc.lokasi.toUpperCase(), idx));

  return [...items].sort((a, b) => {
    const la = String(getLokasi(a) || '').trim().toUpperCase();
    const lb = String(getLokasi(b) || '').trim().toUpperCase();
    const ra = rankMap.has(la) ? rankMap.get(la)! : 9999;
    const rb = rankMap.has(lb) ? rankMap.get(lb)! : 9999;
    if (ra !== rb) return ra - rb;
    return la.localeCompare(lb, 'id', { numeric: true });
  });
}

// =========================================================================
// COURIER CLASSIFICATION, DAILY SEQUENCE & BATCH PICKING ENGINE (FASE 2)
// =========================================================================

export function classifyInternalCourierGroup(
  s: Pick<InternalRequestShipment, 'courier_type' | 'courier_name'>
): InternalCourierGroup {
  const name = String(s.courier_name || '').trim().toLowerCase();
  if (s.courier_type === 'internal_courier' || name.includes('kurir internal') || name.includes('internal')) {
    return 'INTERNAL';
  }
  if (
    s.courier_type === 'instant_3pl' ||
    name.includes('instan') ||
    name.includes('instant') ||
    name.includes('gojek') ||
    name.includes('grab') ||
    name.includes('lalamove') ||
    name.includes('gosend')
  ) {
    return 'INSTAN';
  }
  if (name.includes('sameday') || name.includes('same day') || name.includes('paxel')) {
    return 'SAMEDAY';
  }
  if (name.includes('jne')) {
    return 'JNE';
  }
  return 'LAINNYA';
}

export function getInternalDefaultSeqDate(closingTime = '19:00'): {
  todayStr: string;
  tomorrowStr: string;
  recommendedDate: string;
  isAfterClosing: boolean;
} {
  const now = new Date();
  const fmt = (d: Date) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };
  const todayStr = fmt(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowStr = fmt(tomorrow);
  const [hh, mm] = String(closingTime || '19:00').split(':').map((x) => Number(x) || 0);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const closeMins = hh * 60 + mm;
  const isAfterClosing = nowMins >= closeMins;
  return {
    todayStr,
    tomorrowStr,
    recommendedDate: isAfterClosing ? tomorrowStr : todayStr,
    isAfterClosing,
  };
}

export function getNextInternalDailySeqStart(
  allShipments: InternalRequestShipment[],
  seqDate: string
): number {
  let maxSeq = 0;
  for (const s of allShipments) {
    if (s.daily_seq_date === seqDate && typeof s.daily_seq_no === 'number' && s.daily_seq_no > maxSeq) {
      maxSeq = s.daily_seq_no;
    }
  }
  return maxSeq + 1;
}

function getNextInternalBatchIndexForDate(
  allShipments: InternalRequestShipment[],
  seqDate: string
): number {
  const dateCompact = seqDate.replace(/-/g, '').slice(2);
  const prefix = `IRQ-${dateCompact}-B`;
  const existing = new Set<string>();
  let maxNum = 0;
  for (const s of allShipments) {
    const b = String(s.batch_id || '').trim().toUpperCase();
    if (!b.startsWith(prefix)) continue;
    existing.add(b);
    const m = b.match(/^IRQ-\d{6}-B(\d+)/);
    if (m) {
      const n = Number(m[1]) || 0;
      if (n > maxNum) maxNum = n;
    }
  }
  return Math.max(existing.size, maxNum) + 1;
}

export function sortInternalShipmentsForProcessing(
  shipments: InternalRequestShipment[]
): InternalRequestShipment[] {
  const rankMap = new Map<InternalCourierGroup, number>();
  INTERNAL_COURIER_GROUP_ORDER.forEach((g, idx) => rankMap.set(g, idx));
  return [...shipments].sort((a, b) => {
    const ga = rankMap.get(classifyInternalCourierGroup(a)) ?? 99;
    const gb = rankMap.get(classifyInternalCourierGroup(b)) ?? 99;
    if (ga !== gb) return ga - gb;
    const ta = Date.parse(a.created_at || '') || 0;
    const tb = Date.parse(b.created_at || '') || 0;
    if (ta !== tb) return ta - tb;
    return String(a.shipment_no || '').localeCompare(String(b.shipment_no || ''));
  });
}

export function buildInternalPlannedCourierBlocks(
  selectedShipments: InternalRequestShipment[],
  allShipments: InternalRequestShipment[],
  seqDate: string,
  productCatalog: ProductItem[] = []
): {
  plannedShipments: InternalPlannedShipmentWithSeq[];
  blocks: InternalPlannedCourierBlock[];
  seqStart: number;
  seqEnd: number;
} {
  const eligible = selectedShipments.filter(
    (s) => s.wms_status !== 'draft' && s.wms_status !== 'cancelled'
  );
  const sorted = sortInternalShipmentsForProcessing(eligible);
  let nextNewSeq = getNextInternalDailySeqStart(allShipments, seqDate);

  const plannedShipments: InternalPlannedShipmentWithSeq[] = sorted.map((shipment) => {
    const hasExistingSeq = typeof shipment.daily_seq_no === 'number' && shipment.daily_seq_no > 0;
    const seqNo = hasExistingSeq ? Number(shipment.daily_seq_no) : nextNewSeq++;
    const resolvedDate = shipment.daily_seq_date || seqDate;
    return {
      shipment,
      seqNo,
      seqDate: resolvedDate,
      courierGroup: classifyInternalCourierGroup(shipment),
      batchId: shipment.batch_id || undefined,
    };
  });

  const byBucket = new Map<
    string,
    {
      group: InternalCourierGroup;
      existingBatchId?: string;
      existingInvoice?: string;
      list: InternalPlannedShipmentWithSeq[];
    }
  >();

  for (const entry of plannedShipments) {
    const existingBatchId = entry.shipment.batch_id
      ? String(entry.shipment.batch_id).trim().toUpperCase()
      : '';
    const bucketKey = existingBatchId ? `EXISTING::${existingBatchId}` : `NEW::${entry.courierGroup}`;
    if (!byBucket.has(bucketKey)) {
      byBucket.set(bucketKey, {
        group: entry.courierGroup,
        existingBatchId: existingBatchId || undefined,
        existingInvoice: entry.shipment.print_flags?.picking_invoice || undefined,
        list: [],
      });
    }
    const bucket = byBucket.get(bucketKey)!;
    if (!bucket.existingInvoice && entry.shipment.print_flags?.picking_invoice) {
      bucket.existingInvoice = entry.shipment.print_flags.picking_invoice;
    }
    bucket.list.push(entry);
  }

  const dateCompact = seqDate.replace(/-/g, '').slice(2);
  let batchIdx = getNextInternalBatchIndexForDate(allShipments, seqDate);
  const rankMap = new Map<InternalCourierGroup, number>();
  INTERNAL_COURIER_GROUP_ORDER.forEach((g, idx) => rankMap.set(g, idx));

  const sortedBuckets = Array.from(byBucket.values()).sort((a, b) => {
    const pa = rankMap.get(a.group) ?? 99;
    const pb = rankMap.get(b.group) ?? 99;
    if (pa !== pb) return pa - pb;
    return (a.list[0]?.seqNo || 0) - (b.list[0]?.seqNo || 0);
  });

  const blocks: InternalPlannedCourierBlock[] = [];

  for (const bucket of sortedBuckets) {
    const code = INTERNAL_COURIER_SHORT_CODES[bucket.group] || 'EXP';
    const batchNoSj = bucket.existingBatchId || `IRQ-${dateCompact}-B${batchIdx++}-${code}`;
    const itemMap = new Map<string, InternalPlannedPickingItem>();
    let totalPickQty = 0;
    let nonCatalogCount = 0;

    for (const entry of bucket.list) {
      for (const it of entry.shipment.items || []) {
        if (it.item_status === 'cancelled' || it.item_status === 'sold_out') continue;
        const qty = Math.max(1, Number(it.qty) || 1);
        if (it.item_type !== 'catalog' || !it.sku || it.sku === 'NON-CATALOG') {
          nonCatalogCount += qty;
          continue;
        }
        const sku = String(it.sku).trim().toUpperCase();
        const master = lookupProductBySku(sku, productCatalog, it.nama_produk, it.size);
        const existing = itemMap.get(sku);
        totalPickQty += qty;
        if (existing) {
          existing.qty_req += qty;
          if (!existing.orderSeqNos.includes(entry.seqNo)) {
            existing.orderSeqNos.push(entry.seqNo);
          }
        } else {
          itemMap.set(sku, {
            sku,
            nama_produk: master.found ? master.nama_produk : it.nama_produk || sku,
            size: master.found ? master.size || '-' : it.size || '-',
            qty_req: qty,
            orderSeqNos: [entry.seqNo],
          });
        }
      }
    }

    const seqNos = bucket.list.map((e) => e.seqNo).sort((a, b) => a - b);
    blocks.push({
      courierGroup: bucket.group,
      label: INTERNAL_COURIER_GROUP_LABELS[bucket.group] || 'Ekspedisi Lain',
      batchNoSj,
      seqDate,
      seqStart: seqNos[0] || 0,
      seqEnd: seqNos[seqNos.length - 1] || 0,
      totalOrders: bucket.list.length,
      totalPickQty,
      nonCatalogCount,
      plannedShipments: bucket.list,
      pickingItems: Array.from(itemMap.values()),
      existingInvoicePicking: bucket.existingInvoice,
    });
  }

  const allSeqs = plannedShipments.map((p) => p.seqNo).sort((a, b) => a - b);
  return {
    plannedShipments,
    blocks,
    seqStart: allSeqs[0] || 0,
    seqEnd: allSeqs[allSeqs.length - 1] || 0,
  };
}

export function generateInternalPickingWaMessage(
  block: InternalPlannedCourierBlock,
  stockMap: Map<string, InternalRequestStockInfo>,
  invoicePicking?: string
): string {
  const enriched = block.pickingItems.map((it) => {
    const avail = stockMap.get(it.sku);
    const primary = avail?.primaryLokasi && avail.primaryLokasi !== '-' ? avail.primaryLokasi : 'STOK KOSONG';
    const whQty = avail?.warehouseTotalQty ?? 0;
    return {
      ...it,
      lokasi: primary,
      area: avail?.primaryArea || getAreaFromLokasi(primary),
      whQty,
      isKosong: whQty <= 0 || primary === 'STOK KOSONG',
      storeStocks: avail?.storeStocks || [],
    };
  });
  const sorted = sortInternalPickingItemsByLocation(enriched, (it) => it.lokasi);

  return formatWaPickingBatchMessage({
    title: `PICKING INTERNAL REQUEST (${block.label.toUpperCase()})`,
    batchCode: block.batchNoSj,
    batchLabel: 'SJ Picking',
    seqStart: block.seqStart,
    seqEnd: block.seqEnd,
    seqDate: block.seqDate,
    totalOrders: block.totalOrders,
    totalPickQty: block.totalPickQty,
    invoicePicking,
    items: sorted.map((it) => ({
      sku: it.sku,
      nama_produk: it.nama_produk,
      size: it.size,
      qty_req: it.qty_req,
      lokasi: it.lokasi,
      isKosong: it.isKosong,
      whQty: it.whQty,
      storeStocks: it.storeStocks,
      orderSeqNos: it.orderSeqNos,
    })),
    emptyMessage: '_Semua item pada batch ini adalah Non-Jualan (tidak ada pengambilan rak gudang)._',
    footerNote: block.nonCatalogCount > 0
      ? `_Terdapat ${block.nonCatalogCount} pcs item Non-Jualan (cek manual di Lembar Ceklis Admin A4)._`
      : undefined,
    resolveArea: getAreaFromLokasi,
  });
}

export async function commitInternalRequestBatchPicking(params: {
  blocks: InternalPlannedCourierBlock[];
  stockMap: Map<string, InternalRequestStockInfo>;
  actor: string;
  session: UserSession | null;
  sendWaFonnte: boolean;
  waGroupTarget?: string;
  blokFWaGroupTarget?: string;
}): Promise<{
  updatedShipments: InternalRequestShipment[];
  createdBatches: Array<{
    batchNoSj: string;
    courierGroup: InternalCourierGroup;
    seqStart: number;
    seqEnd: number;
    invoicePicking?: string;
    alreadyExistedInApp?: boolean;
    waText: string;
    waSent: boolean;
    waError?: string;
    zone?: 'WAREHOUSE' | 'BLOK_F';
  }>;
}> {
  if (!canProcessInternalRequestWarehouse(params.session)) {
    throw new Error('Hanya Admin / Warehouse yang dapat memproses batch picking.');
  }
  const { blocks, stockMap, actor, sendWaFonnte, waGroupTarget, blokFWaGroupTarget } = params;
  const nowIso = new Date().toISOString();
  const roleStr = String(params.session?.role || 'Admin');

  const batchSkus = new Set<string>();
  for (const b of blocks) {
    for (const it of b.pickingItems) {
      if (it.sku) batchSkus.add(it.sku.trim().toUpperCase());
    }
  }
  const activeReservations =
    batchSkus.size > 0
      ? await fetchActivePickingReservationsForSkus(Array.from(batchSkus)).catch(() => new Map())
      : new Map();

  const zoneAllocations = allocateBlocksByZoneWithReservations(
    blocks.map((b) => ({
      batchNoSj: b.batchNoSj,
      pickingItems: b.pickingItems.map((it) => ({
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size,
        qty_req: it.qty_req,
        orderSeqNos: it.orderSeqNos,
      })),
    })),
    stockMap as any,
    activeReservations
  );

  const createdBatches: Array<{
    batchNoSj: string;
    courierGroup: InternalCourierGroup;
    seqStart: number;
    seqEnd: number;
    invoicePicking?: string;
    alreadyExistedInApp?: boolean;
    waText: string;
    waSent: boolean;
    waError?: string;
    zone?: 'WAREHOUSE' | 'BLOK_F';
  }> = [];

  const updatedShipments: InternalRequestShipment[] = [];

  for (const block of blocks) {
    let invoicePicking: string | undefined = block.existingInvoicePicking;
    let alreadyExistedInApp = false;
    const alloc = zoneAllocations.get(block.batchNoSj);
    const hasBlokFSplit = Boolean(alloc && alloc.blokFItems.length > 0);

    if (block.pickingItems.length > 0) {
      const whItems = hasBlokFSplit ? alloc!.warehouseItems : block.pickingItems.map((it) => ({
        ...it,
        lokasi: stockMap.get(it.sku)?.primaryLokasi || '-',
      }));

      if (whItems.length > 0) {
        const existingWh = await supabaseFetch<Array<{ id: number; invoice_picking?: string }>>(
          'picking_list',
          'GET',
          null,
          `select=id,invoice_picking&no_sj=eq.${encodeURIComponent(block.batchNoSj)}&limit=10`
        ).catch(() => []);
        if (Array.isArray(existingWh) && existingWh.length > 0) {
          invoicePicking = existingWh.find((r) => r.invoice_picking)?.invoice_picking || invoicePicking;
          alreadyExistedInApp = true;
        } else {
          const whPayload = sortInternalPickingItemsByLocation(
            whItems.map((it) => ({
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size || '-',
              lokasi: (it as any).lokasi || '-',
              qty_req: it.qty_req,
            })),
            (it) => it.lokasi
          );
          const appRes = await createPickingSuratJalanSupabase(
            block.batchNoSj,
            `Internal Request - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
            whPayload
          );
          invoicePicking = appRes.invoice_picking;
        }
      }

      if (hasBlokFSplit) {
        const bfSj = getBlokFSjCode(block.batchNoSj);
        const existingBf = await supabaseFetch<Array<{ id: number; invoice_picking?: string }>>(
          'picking_list',
          'GET',
          null,
          `select=id,invoice_picking&no_sj=eq.${encodeURIComponent(bfSj)}&limit=10`
        ).catch(() => []);
        let bfInvoice: string | undefined;
        let bfAlreadyExisted = false;
        if (Array.isArray(existingBf) && existingBf.length > 0) {
          bfInvoice = existingBf.find((r) => r.invoice_picking)?.invoice_picking;
          bfAlreadyExisted = true;
        } else {
          const bfPayload = sortInternalPickingItemsByLocation(
            alloc!.blokFItems.map((it) => ({
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size || '-',
              lokasi: it.lokasi || 'TIKTOK',
              qty_req: it.qty_req,
            })),
            (it) => it.lokasi
          );
          const bfRes = await createPickingSuratJalanSupabase(
            bfSj,
            `[BLOK F] Internal Request - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
            bfPayload
          );
          bfInvoice = bfRes.invoice_picking;
        }
        if (!invoicePicking) invoicePicking = bfInvoice;

        const bfWaText = formatWaPickingBatchMessage({
          title: `PICKING BLOK F · INTERNAL REQUEST (${block.label.toUpperCase()})`,
          batchCode: bfSj,
          batchLabel: 'SJ Blok F',
          parentBatchCode: block.batchNoSj,
          seqStart: block.seqStart,
          seqEnd: block.seqEnd,
          totalOrders: block.totalOrders,
          invoicePicking: bfInvoice,
          items: alloc!.blokFItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty_req: it.qty_req,
            lokasi: it.lokasi || 'BLOK F',
            locationDetail: it.locationDetail,
            isKosong: it.isKosong,
            kosongReason: it.kosongReason,
            whQty: it.freeBeforeQty,
            holdingBatches: it.holdingBatches,
            storeStocks: it.storeStocks,
            orderSeqNos: it.orderSeqNos,
          })),
          footerNote: '_Khusus area Blok F (Shopee, TikTok, IG Live, Studio)._',
          resolveArea: getAreaFromLokasi,
        });
        let bfWaSent = false;
        let bfWaError: string | undefined;
        if (sendWaFonnte) {
          const bfTarget = (blokFWaGroupTarget || DEFAULT_BLOK_F_PICKING_WA_GROUP).trim();
          if (bfTarget) {
            try {
              const waRes = await sendFonnteMessage(bfTarget, bfWaText);
              bfWaSent = waRes.success;
              if (!waRes.success) bfWaError = waRes.message;
            } catch (err: any) {
              bfWaError = err?.message || 'Gagal kirim WA Blok F';
            }
          } else {
            bfWaError = 'Target grup WhatsApp Blok F belum diatur';
          }
        }
        createdBatches.push({
          batchNoSj: bfSj,
          courierGroup: block.courierGroup,
          seqStart: block.seqStart,
          seqEnd: block.seqEnd,
          invoicePicking: bfInvoice,
          alreadyExistedInApp: bfAlreadyExisted,
          waText: bfWaText,
          waSent: bfWaSent,
          waError: bfWaError,
          zone: 'BLOK_F',
        });
      }
    }

    const waText = generateInternalPickingWaMessage(block, stockMap, invoicePicking);
    let waSent = false;
    let waError: string | undefined;
    if (
      sendWaFonnte &&
      block.pickingItems.length > 0 &&
      (!hasBlokFSplit || (alloc?.warehouseItems.length ?? 0) > 0)
    ) {
      const target = (waGroupTarget || getFonnteConfig().groupTarget || '').trim();
      if (target) {
        try {
          const waRes = await sendFonnteMessage(target, waText);
          waSent = waRes.success;
          if (!waRes.success) waError = waRes.message;
        } catch (err: any) {
          waError = err?.message || 'Gagal kirim WhatsApp';
        }
      } else {
        waError = 'Target grup WhatsApp belum diatur';
      }
    }

    createdBatches.push({
      batchNoSj: block.batchNoSj,
      courierGroup: block.courierGroup,
      seqStart: block.seqStart,
      seqEnd: block.seqEnd,
      invoicePicking,
      alreadyExistedInApp,
      waText,
      waSent,
      waError,
      zone: 'WAREHOUSE',
    });

    for (const entry of block.plannedShipments) {
      const s = entry.shipment;
      const enrichedItems = (s.items || []).map((it) => {
        if (it.item_type !== 'catalog' || !it.sku || it.sku === 'NON-CATALOG') return it;
        const avail = stockMap.get(it.sku.trim().toUpperCase());
        return avail && avail.primaryLokasi && avail.primaryLokasi !== '-'
          ? { ...it, lokasi: avail.primaryLokasi }
          : it;
      });
      const nextStatus: InternalRequestWmsStatus =
        s.wms_status === 'submitted' || s.wms_status === 'ready' || s.wms_status === 'on_hold'
          ? 'processing'
          : s.wms_status;
      updatedShipments.push({
        ...s,
        batch_id: block.batchNoSj,
        daily_seq_no: entry.seqNo,
        daily_seq_date: entry.seqDate,
        wms_status: nextStatus,
        items: enrichedItems,
        print_flags: {
          ...(s.print_flags || {}),
          picking_printed_at: s.print_flags?.picking_printed_at || nowIso,
          picking_invoice: invoicePicking || s.print_flags?.picking_invoice || '',
        },
        history_logs: [
          ...(s.history_logs || []),
          {
            at: nowIso,
            by: actor,
            role: roleStr,
            action: 'batch_picking_created',
            note: `Masuk Batch ${block.batchNoSj} (#${entry.seqNo})${invoicePicking ? ` · Picking: ${invoicePicking}` : ''}${hasBlokFSplit ? ` (+ Blok F: ${getBlokFSjCode(block.batchNoSj)})` : ''}.`,
          },
        ],
        updated_at: nowIso,
      });
    }
  }

  if (updatedShipments.length > 0) {
    const data = await fetchInternalRequestsData(false);
    const updMap = new Map(updatedShipments.map((s) => [s.id, s]));
    const allNextShipments = data.shipments.map((s) => updMap.get(s.id) || s);
    const affectedReqIds = new Set(updatedShipments.map((s) => s.request_id));
    const updatedHeaders = data.requests
      .filter((r) => affectedReqIds.has(r.id))
      .map((r) => recomputeHeaderSummary(r, allNextShipments, nowIso));
    await upsertHeaderAndShipments(updatedHeaders, updatedShipments, actor);
  }

  return { updatedShipments, createdBatches };
}

// =========================================================================
// LIVE PICKING PROGRESS & AUDIT (ADMIN/WH ONLY, 0 BYTE FOR MARKETING)
// =========================================================================

export async function fetchInternalRequestPickingProgress(
  shipments: InternalRequestShipment[],
  session: UserSession | null
): Promise<InternalPickingProgressResult> {
  const empty: InternalPickingProgressResult = {
    itemStatusMap: new Map(),
    orderStatusMap: new Map(),
    batchMetaMap: new Map(),
    blokFBatchMetaMap: new Map(),
    shortPickAlerts: [],
    overPickAlerts: [],
    wrongSkuAlerts: [],
    obstacleResolutions: {},
  };
  if (!canProcessInternalRequestWarehouse(session)) return empty;

  const isPackedOrBeyond = (s: InternalRequestShipment): boolean =>
    Boolean(s.print_flags?.is_packed || s.print_flags?.packed_at) ||
    s.wms_status === 'ready_pickup' ||
    s.wms_status === 'shipped' ||
    s.wms_status === 'delivered';

  // Aturan Auto-Tutup 3 Kondisi: >= 1 paket dalam batch sudah Packing/Pickup/Kirim/Selesai -> bekukan batch
  const frozenSjSet = new Set<string>();
  for (const s of shipments) {
    if (!isPackedOrBeyond(s)) continue;
    if (s.batch_id) frozenSjSet.add(getParentBatchSjCode(s.batch_id));
  }

  const sjCandidates = new Set<string>();
  for (const s of shipments) {
    if (isPackedOrBeyond(s) || s.wms_status === 'cancelled' || s.wms_status === 'draft') continue;
    if (!s.batch_id) continue;
    const parent = getParentBatchSjCode(s.batch_id);
    if (parent && frozenSjSet.has(parent)) continue;
    sjCandidates.add(String(s.batch_id).trim().toUpperCase());
  }

  const expandedIds = expandBatchIdsWithBlokF(Array.from(sjCandidates));
  if (expandedIds.length === 0) return empty;

  const fetchRows = async (): Promise<PickingListItem[]> => {
    const rows: PickingListItem[] = [];
    const CHUNK = 20;
    for (let i = 0; i < expandedIds.length; i += CHUNK) {
      const slice = expandedIds.slice(i, i + CHUNK).map((x) => encodeURIComponent(x)).join(',');
      const res = await supabaseFetch<PickingListItem[]>(
        'picking_list',
        'GET',
        null,
        `select=id,no_sj,tujuan,sku,nama_produk,size,lokasi,qty_req,qty_picked,status,picker_name,invoice_picking,created_at,updated_at&no_sj=in.(${slice})&limit=1000`
      ).catch(() => [] as PickingListItem[]);
      if (Array.isArray(res)) rows.push(...res);
    }
    return rows;
  };

  let pickingRows = await fetchRows();
  if (pickingRows.length === 0) return empty;

  let audit = await fetchPickingLogAuditForPickingRows(pickingRows).catch(() => ({
    overPickAlerts: [] as OverPickAlertEntry[],
    wrongSkuAlerts: [] as WrongSkuAlertEntry[],
    unreconciledInvoices: [] as string[],
  }));

  if (audit.unreconciledInvoices.length > 0) {
    try {
      await reconcilePendingPickingWithWaLogs(pickingRows);
      pickingRows = await fetchRows();
      audit = await fetchPickingLogAuditForPickingRows(pickingRows).catch(() => audit);
    } catch {}
  }

  const itemStatusMap = new Map<string, InternalItemPickingProgress>();
  const orderStatusMap: InternalPickingProgressResult['orderStatusMap'] = new Map();
  const batchMetaMap: InternalPickingProgressResult['batchMetaMap'] = new Map();
  const blokFBatchMetaMap: InternalPickingProgressResult['blokFBatchMetaMap'] = new Map();
  const shortPickAlerts: InternalPickingProgressResult['shortPickAlerts'] = [];

  const whRowsByParent = new Map<string, PickingListItem[]>();
  const bfRowsByParent = new Map<string, PickingListItem[]>();
  const allRowsByParent = new Map<string, PickingListItem[]>();

  for (const row of pickingRows) {
    const rawSj = String(row.no_sj || '').trim().toUpperCase();
    if (!rawSj) continue;
    const parentSj = getParentBatchSjCode(rawSj);
    if (!allRowsByParent.has(parentSj)) allRowsByParent.set(parentSj, []);
    allRowsByParent.get(parentSj)!.push(row);
    if (isBlokFSjCode(rawSj)) {
      if (!bfRowsByParent.has(parentSj)) bfRowsByParent.set(parentSj, []);
      bfRowsByParent.get(parentSj)!.push(row);
    } else {
      if (!whRowsByParent.has(parentSj)) whRowsByParent.set(parentSj, []);
      whRowsByParent.get(parentSj)!.push(row);
    }
  }

  const remainingBySjSku = new Map<
    string,
    {
      remainingPicked: number;
      warehouseCompleted: boolean;
      hasBlokFRows: boolean;
      blokFCompleted: boolean;
      allZonesCompleted: boolean;
      invoicePicking: string;
      blokFInvoicePicking: string;
      pickerName: string;
      lokasiPicked: string;
    }
  >();

  for (const [parentSj, allRows] of allRowsByParent.entries()) {
    const whRows = whRowsByParent.get(parentSj) || [];
    const bfRows = bfRowsByParent.get(parentSj) || [];
    const whCompleted = whRows.length === 0 ? true : whRows.every((r) => r.status === 'SELESAI');
    const bfCompleted = bfRows.length === 0 ? true : bfRows.every((r) => r.status === 'SELESAI');
    const allCompleted = whCompleted && bfCompleted;
    const whInvoice = whRows.find((r) => r.invoice_picking)?.invoice_picking || '';
    const bfInvoice = bfRows.find((r) => r.invoice_picking)?.invoice_picking || '';

    batchMetaMap.set(parentSj, {
      invoicePicking: whInvoice || bfInvoice,
      isCompleted: allCompleted,
      totalReq: allRows.reduce((a, r) => a + (Number(r.qty_req) || 0), 0),
      totalPicked: allRows.reduce((a, r) => a + (Number(r.qty_picked) || 0), 0),
    });
    if (bfRows.length > 0) {
      blokFBatchMetaMap.set(parentSj, {
        invoicePicking: bfInvoice,
        isCompleted: bfCompleted,
        totalReq: bfRows.reduce((a, r) => a + (Number(r.qty_req) || 0), 0),
        totalPicked: bfRows.reduce((a, r) => a + (Number(r.qty_picked) || 0), 0),
      });
    }

    for (const r of allRows) {
      const sku = String(r.sku || '').trim().toUpperCase();
      const key = `${parentSj}::${sku}`;
      const isBf = isBlokFSjCode(String(r.no_sj || ''));
      const picked = Number(r.qty_picked) || 0;
      const prev = remainingBySjSku.get(key);
      if (prev) {
        prev.remainingPicked += picked;
        if (isBf) {
          prev.hasBlokFRows = true;
          prev.blokFCompleted = prev.blokFCompleted && r.status === 'SELESAI';
          if (!prev.blokFInvoicePicking && r.invoice_picking) prev.blokFInvoicePicking = r.invoice_picking;
        } else {
          prev.warehouseCompleted = prev.warehouseCompleted && r.status === 'SELESAI';
          if (!prev.invoicePicking && r.invoice_picking) prev.invoicePicking = r.invoice_picking;
        }
        prev.allZonesCompleted = prev.warehouseCompleted && (!prev.hasBlokFRows || prev.blokFCompleted);
        if (!prev.pickerName && r.picker_name) prev.pickerName = r.picker_name;
        if (!prev.lokasiPicked && r.lokasi) prev.lokasiPicked = r.lokasi;
      } else {
        remainingBySjSku.set(key, {
          remainingPicked: picked,
          warehouseCompleted: isBf ? whCompleted : r.status === 'SELESAI',
          hasBlokFRows: isBf,
          blokFCompleted: isBf ? r.status === 'SELESAI' : bfCompleted,
          allZonesCompleted: isBf ? whCompleted && r.status === 'SELESAI' : r.status === 'SELESAI' && bfCompleted,
          invoicePicking: !isBf ? r.invoice_picking || whInvoice : whInvoice || r.invoice_picking || '',
          blokFInvoicePicking: isBf ? r.invoice_picking || bfInvoice : '',
          pickerName: r.picker_name || '',
          lokasiPicked: r.lokasi || '',
        });
      }
    }
  }

  const activeUnfulfilledSjSet = new Set<string>();
  for (const s of shipments) {
    if (isPackedOrBeyond(s) || s.wms_status === 'cancelled' || s.wms_status === 'draft') continue;
    if (!s.batch_id) continue;
    const p = getParentBatchSjCode(s.batch_id);
    if (p && !frozenSjSet.has(p)) activeUnfulfilledSjSet.add(p);
  }

  const sorted = [...shipments].sort((a, b) => {
    const fa = isPackedOrBeyond(a) ? 0 : 1;
    const fb = isPackedOrBeyond(b) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    const sa = a.daily_seq_no ?? Number.MAX_SAFE_INTEGER;
    const sb = b.daily_seq_no ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    return String(a.shipment_no || '').localeCompare(String(b.shipment_no || ''));
  });

  for (const s of sorted) {
    if (s.wms_status === 'draft') continue;
    const isFulfilled = isPackedOrBeyond(s);
    const isCancelled = s.wms_status === 'cancelled';
    const orderKey = String(s.shipment_no || s.id || '').trim();
    const batchSj = s.batch_id ? getParentBatchSjCode(s.batch_id) : '';
    const activeSj = batchSj && allRowsByParent.has(batchSj) ? batchSj : '';
    const isBatchFrozen = Boolean(batchSj && frozenSjSet.has(batchSj));

    let orderReqTotal = 0;
    let orderPickedTotal = 0;
    let orderShortTotal = 0;
    let hasWaitingBlokF = false;
    let hasCatalogItem = false;
    let hasTrackedItem = false;
    let orderInvoicePicking: string | undefined;

    (s.items || []).forEach((it, idx) => {
      const mapKey = `${orderKey}::${idx}::${it.sku}`;
      const qty = Math.max(1, Number(it.qty) || 1);
      if (it.item_status === 'cancelled' || it.item_status === 'sold_out') return;
      if (it.item_type !== 'catalog' || !it.sku || it.sku === 'NON-CATALOG') {
        itemStatusMap.set(mapKey, { status: 'non_catalog', pickedQty: 0, requiredQty: qty, shortQty: 0 });
        return;
      }

      hasCatalogItem = true;
      orderReqTotal += qty;
      const sku = String(it.sku).trim().toUpperCase();
      const pool = activeSj ? remainingBySjSku.get(`${activeSj}::${sku}`) : undefined;

      if (isFulfilled || (isBatchFrozen && !isCancelled)) {
        hasTrackedItem = true;
        if (pool?.invoicePicking) orderInvoicePicking = pool.invoicePicking;
        orderPickedTotal += qty;
        itemStatusMap.set(mapKey, {
          status: 'picked',
          pickedQty: qty,
          requiredQty: qty,
          shortQty: 0,
          invoicePicking: pool?.invoicePicking,
          blokFInvoicePicking: pool?.blokFInvoicePicking || undefined,
          pickerName: pool?.pickerName,
          lokasiPicked: pool?.lokasiPicked,
        });
        return;
      }

      if (isCancelled || !activeSj || !pool) {
        itemStatusMap.set(mapKey, { status: 'untracked', pickedQty: 0, requiredQty: qty, shortQty: 0 });
        return;
      }

      hasTrackedItem = true;
      if (pool.invoicePicking) orderInvoicePicking = pool.invoicePicking;
      const allocated = Math.min(qty, Math.max(0, pool.remainingPicked));
      pool.remainingPicked = Math.max(0, pool.remainingPicked - allocated);
      const allZonesDone = Boolean(batchMetaMap.get(activeSj)?.isCompleted) || pool.allZonesCompleted;
      const waitingBf = pool.hasBlokFRows && !pool.blokFCompleted && pool.warehouseCompleted;
      orderPickedTotal += allocated;

      if (allocated >= qty) {
        itemStatusMap.set(mapKey, {
          status: 'picked',
          pickedQty: allocated,
          requiredQty: qty,
          shortQty: 0,
          invoicePicking: pool.invoicePicking,
          blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
          pickerName: pool.pickerName,
          lokasiPicked: pool.lokasiPicked,
        });
      } else if (waitingBf) {
        hasWaitingBlokF = true;
        itemStatusMap.set(mapKey, {
          status: 'waiting_blok_f',
          pickedQty: allocated,
          requiredQty: qty,
          shortQty: qty - allocated,
          invoicePicking: pool.invoicePicking,
          blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
          pickerName: pool.pickerName,
          lokasiPicked: pool.lokasiPicked,
        });
      } else if (allZonesDone) {
        const shortQty = qty - allocated;
        orderShortTotal += shortQty;
        itemStatusMap.set(mapKey, {
          status: 'short',
          pickedQty: allocated,
          requiredQty: qty,
          shortQty,
          invoicePicking: pool.invoicePicking,
          blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
          pickerName: pool.pickerName,
          lokasiPicked: pool.lokasiPicked,
        });
        shortPickAlerts.push({
          shipment: s,
          item: it,
          shortQty,
          batchNoSj: activeSj,
          invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking || undefined,
        });
      } else {
        itemStatusMap.set(mapKey, {
          status: allocated === 0 ? 'waiting' : 'picking',
          pickedQty: allocated,
          requiredQty: qty,
          shortQty: qty - allocated,
          invoicePicking: pool.invoicePicking,
          blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
          pickerName: pool.pickerName,
          lokasiPicked: pool.lokasiPicked,
        });
      }
    });

    if (orderKey) {
      if (!hasCatalogItem) {
        orderStatusMap.set(orderKey, { status: 'non_catalog_only', pickedQty: 0, requiredQty: 0, shortQty: 0 });
      } else if (!hasTrackedItem) {
        orderStatusMap.set(orderKey, { status: 'untracked', pickedQty: 0, requiredQty: orderReqTotal, shortQty: 0 });
      } else if (orderPickedTotal >= orderReqTotal && orderReqTotal > 0) {
        orderStatusMap.set(orderKey, {
          status: 'picked',
          pickedQty: orderPickedTotal,
          requiredQty: orderReqTotal,
          shortQty: 0,
          invoicePicking: orderInvoicePicking,
        });
      } else if (orderShortTotal > 0) {
        orderStatusMap.set(orderKey, {
          status: 'short',
          pickedQty: orderPickedTotal,
          requiredQty: orderReqTotal,
          shortQty: orderShortTotal,
          invoicePicking: orderInvoicePicking,
        });
      } else if (hasWaitingBlokF) {
        orderStatusMap.set(orderKey, {
          status: 'waiting_blok_f',
          pickedQty: orderPickedTotal,
          requiredQty: orderReqTotal,
          shortQty: orderReqTotal - orderPickedTotal,
          invoicePicking: orderInvoicePicking,
        });
      } else if (orderPickedTotal > 0) {
        orderStatusMap.set(orderKey, {
          status: 'picking',
          pickedQty: orderPickedTotal,
          requiredQty: orderReqTotal,
          shortQty: orderReqTotal - orderPickedTotal,
          invoicePicking: orderInvoicePicking,
        });
      } else {
        orderStatusMap.set(orderKey, {
          status: 'waiting',
          pickedQty: 0,
          requiredQty: orderReqTotal,
          shortQty: orderReqTotal,
          invoicePicking: orderInvoicePicking,
        });
      }
    }
  }

  const activeOverPickAlerts = audit.overPickAlerts.filter((al) =>
    activeUnfulfilledSjSet.has(getParentBatchSjCode(al.parentBatchId || al.batchNoSj))
  );
  const activeWrongSkuAlerts = audit.wrongSkuAlerts.filter((al) =>
    activeUnfulfilledSjSet.has(getParentBatchSjCode(al.parentBatchId || al.batchNoSj))
  );
  const hasAnyAlert =
    shortPickAlerts.length > 0 || activeOverPickAlerts.length > 0 || activeWrongSkuAlerts.length > 0;
  const obstacleResolutions = hasAnyAlert
    ? await fetchPickingObstacleResolutionsMap(false).catch(() => ({}))
    : {};

  return {
    itemStatusMap,
    orderStatusMap,
    batchMetaMap,
    blokFBatchMetaMap,
    shortPickAlerts,
    overPickAlerts: activeOverPickAlerts,
    wrongSkuAlerts: activeWrongSkuAlerts,
    obstacleResolutions,
  };
}

// =========================================================================
// LABEL PRINT, LOOKUP, PACKING, HANDOVER & SURGICAL RESI SYNC (FASE 2)
// =========================================================================

export async function markInternalShipmentsLabelPrinted(
  shipmentIds: string[],
  session: UserSession | null
): Promise<void> {
  if (!shipmentIds.length) return;
  const targetSet = new Set(shipmentIds);
  const data = await fetchInternalRequestsData(false);
  const actor = getActorInfo(session);
  const nowIso = new Date().toISOString();
  const updatedShipments: InternalRequestShipment[] = [];

  for (const s of data.shipments) {
    if (!targetSet.has(s.id)) continue;
    updatedShipments.push({
      ...s,
      print_flags: {
        ...(s.print_flags || {}),
        label_printed_at: nowIso,
      },
      history_logs: [
        ...(s.history_logs || []),
        { at: nowIso, by: actor.name, role: actor.role, action: 'label_printed', note: 'Label thermal A6 dicetak.' },
      ],
      updated_at: nowIso,
    });
  }
  if (updatedShipments.length > 0) {
    await upsertHeaderAndShipments([], updatedShipments, actor.name);
  }
}

export async function lookupInternalRequestShipmentByCode(
  rawCode: string
): Promise<InternalRequestShipment[]> {
  const clean = String(rawCode || '').trim().replace(/[*(),]/g, '');
  if (!clean) return [];
  const upper = clean.toUpperCase();
  const encUpper = encodeURIComponent(upper);
  const encRaw = encodeURIComponent(clean);
  const vals = clean !== upper ? [encUpper, encRaw] : [encUpper];
  const orExpr = ['shipment_no', 'tracking_no']
    .flatMap((c) => vals.map((v) => `${c}.eq.${v}`))
    .join(',');

  try {
    const rows = await fulfilmentSupabaseFetch<Record<string, any>[]>(
      TABLE_INTERNAL_SHIPMENTS,
      'GET',
      undefined,
      `select=*&or=(${orExpr})&limit=5`
    );
    return Array.isArray(rows) ? rows.map(normalizeShipmentRow) : [];
  } catch (err) {
    if (!isMissingTableError(err)) return [];
    const fallback = await loadFallbackDocs().catch(() => ({ requests: [], shipments: [] }));
    return fallback.shipments.filter(
      (s) =>
        s.shipment_no.toUpperCase() === upper ||
        (s.tracking_no && s.tracking_no.toUpperCase() === upper)
    );
  }
}

export async function patchInternalRequestTrackingNoDirect(
  shipmentNo: string,
  trackingNo: string,
  actor: string
): Promise<void> {
  const cleanNo = String(shipmentNo || '').trim().toUpperCase();
  const cleanResi = String(trackingNo || '').trim();
  if (!cleanNo || !cleanResi) return;
  const rows = await lookupInternalRequestShipmentByCode(cleanNo);
  const target = rows.find((r) => r.shipment_no.toUpperCase() === cleanNo) || rows[0];
  if (!target) return;
  const nowIso = new Date().toISOString();
  const updated: InternalRequestShipment = {
    ...target,
    tracking_no: cleanResi,
    history_logs: [
      ...(target.history_logs || []),
      { at: nowIso, by: actor || 'Admin', role: 'Admin', action: 'resi_linked', note: `Resi ditautkan: ${cleanResi}` },
    ],
    updated_at: nowIso,
  };
  await upsertHeaderAndShipments([], [updated], actor || 'Admin');
}

export async function markInternalRequestPackedInDb(params: {
  shipmentNo: string;
  packingNo: string;
  packedAt: string;
  packedBy: string;
  packingStation: string;
}): Promise<void> {
  const cleanNo = String(params.shipmentNo || '').trim().toUpperCase();
  if (!cleanNo) return;
  const rows = await lookupInternalRequestShipmentByCode(cleanNo);
  const target = rows.find((r) => r.shipment_no.toUpperCase() === cleanNo) || rows[0];
  if (!target) return;
  const nowIso = params.packedAt || new Date().toISOString();
  const nextStatus: InternalRequestWmsStatus =
    target.wms_status === 'submitted' || target.wms_status === 'ready' || target.wms_status === 'processing'
      ? 'ready_pickup'
      : target.wms_status;
  const updated: InternalRequestShipment = {
    ...target,
    wms_status: nextStatus,
    print_flags: {
      ...(target.print_flags || {}),
      is_packed: true,
      packed_at: nowIso,
      packing_no: params.packingNo,
      packed_by: params.packedBy,
      packing_station: params.packingStation,
    },
    history_logs: [
      ...(target.history_logs || []),
      {
        at: nowIso,
        by: params.packedBy || 'Packer',
        role: 'Fulfillment',
        action: 'packed',
        note: `Scan Packing selesai (${params.packingNo}${params.packingStation ? ` · ${params.packingStation}` : ''}).`,
      },
    ],
    updated_at: nowIso,
  };
  const data = await fetchInternalRequestsData(false);
  const allNext = data.shipments.map((s) => (s.id === updated.id ? updated : s));
  const parentHdr = data.requests.find((r) => r.id === updated.request_id);
  const updHdrs = parentHdr ? [recomputeHeaderSummary(parentHdr, allNext, nowIso)] : [];
  await upsertHeaderAndShipments(updHdrs, [updated], params.packedBy || 'Packer');
}

export async function markInternalRequestHandedOverInDb(params: {
  shipmentNo: string;
  handoverNo: string;
  handedOverAt: string;
  operatorName: string;
}): Promise<void> {
  const cleanNo = String(params.shipmentNo || '').trim().toUpperCase();
  if (!cleanNo) return;
  const rows = await lookupInternalRequestShipmentByCode(cleanNo);
  const target = rows.find((r) => r.shipment_no.toUpperCase() === cleanNo) || rows[0];
  if (!target) return;
  const nowIso = params.handedOverAt || new Date().toISOString();
  const nextStatus: InternalRequestWmsStatus =
    target.wms_status === 'cancelled' || target.wms_status === 'delivered' ? target.wms_status : 'shipped';
  const updated: InternalRequestShipment = {
    ...target,
    wms_status: nextStatus,
    print_flags: {
      ...(target.print_flags || {}),
      handover_no: params.handoverNo,
      handed_over_at: nowIso,
    },
    history_logs: [
      ...(target.history_logs || []),
      {
        at: nowIso,
        by: params.operatorName || 'Admin',
        role: 'Fulfillment',
        action: 'handed_over',
        note: `Diserahkan ke kurir (${params.handoverNo}).`,
      },
    ],
    updated_at: nowIso,
  };
  const data = await fetchInternalRequestsData(false);
  const allNext = data.shipments.map((s) => (s.id === updated.id ? updated : s));
  const parentHdr = data.requests.find((r) => r.id === updated.request_id);
  const updHdrs = parentHdr ? [recomputeHeaderSummary(parentHdr, allNext, nowIso)] : [];
  await upsertHeaderAndShipments(updHdrs, [updated], params.operatorName || 'Admin');
}
