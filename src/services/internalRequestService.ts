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

import { ProductItem, UserSession } from '../types';
import {
  DEFAULT_ONLINE_FULFILMENT_SETUP,
  computeDisplayStoreStocksForSku,
  fetchFulfilmentWatermark,
  fetchOnlineFulfilmentSetup,
  fulfilmentSupabaseFetch,
} from './onlineFulfilmentService';
import {
  fetchStockForSkus,
  getPickingPriority,
  getSystemDocs,
  saveSystemDoc,
} from './supabase';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import {
  canProcessInternalRequestWarehouse,
  isMarketingOnlySession,
} from './permissions';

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
  label_printed_at?: string;
  is_packed?: boolean;
  packed_at?: string;
  handover_no?: string;
  _package_notes?: string;
  _sender_name?: string;
  _stock_issue_note?: string;
}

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
  locations: Array<{ lokasi: string; area: string; qty: number; priority: number }>;
  storeStocks: Array<{ store: string; qty: number }>;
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
  ready_pickup: { label: 'Dalam Pengiriman', shortLabel: 'Dikirim', badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300' },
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

  const activeStatuses = new Set<InternalRequestWmsStatus>(['submitted', 'ready', 'on_hold']);
  const skuSet = new Set<string>();
  for (const s of shipments) {
    if (!activeStatuses.has(s.wms_status)) continue;
    for (const it of s.items || []) {
      if (it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG' && it.item_status !== 'cancelled') {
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
    const area = String(row.area || '').trim();
    const priority = getPickingPriority(lokasi, area);
    if (priority >= 1 && priority <= 4) {
      entry.warehouseTotalQty += qty;
    }
    entry.locations.push({ lokasi, area, qty, priority });
  }

  for (const entry of bySku.values()) {
    entry.locations.sort((a, b) => a.priority - b.priority || b.qty - a.qty);
  }

  return bySku;
}
