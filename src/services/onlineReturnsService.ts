import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { ProductItem } from '../types';
import {
  getSystemDocs,
  saveSystemDoc,
  fetchSupabaseWatermark,
} from './supabase';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import { lookupProductBySku } from '../utils/productLookup';
import {
  OnlineOrder,
  getFulfilmentSupabaseConfig,
  fetchOnlineOrdersByOrderNos,
  cleanMarketplaceProductTitle,
} from './onlineFulfilmentService';
import {
  DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL,
  fetchPusatResolusiSettings,
} from './returBarangService';

export type ReturnCaseType = 'refund' | 'failed_delivery';
export type ReturnMarketplace =
  | 'shopee'
  | 'tiktok'
  | 'website'
  | 'woocommerce'
  | 'lazada'
  | 'lainnya';

export type ReturnWmsStage =
  | 'menunggu_paket'
  | 'terkirim_belum_diterima'
  | 'belum_terima_sengketa'
  | 'diterima_fisik'
  | 'qc_selesai'
  | 'selesai_dilaporkan'
  | 'dana_saja'
  | 'dibatalkan';

export type PhysicalReceiptStatus =
  | 'belum_diterima'
  | 'diterima_fisik'
  | 'sengketa_belum_terima';

export type QcMatchStatus =
  | 'sesuai'
  | 'qty_kurang'
  | 'qty_lebih'
  | 'salah_sku_produk'
  | 'bukan_produk_kami';

export type QcConditionStatus =
  | 'baik_layak_jual'
  | 'reject_bisa_perbaikan'
  | 'reject_permanen'
  | 'bekas_pakai'
  | 'kosong_hilang';

export type QcFollowUpAction =
  | 'setujui_masuk_stok'
  | 'masuk_perbaikan'
  | 'masuk_defect'
  | 'ajukan_banding'
  | 'klaim_kurir'
  | '';

export interface ReturnExpectedItem {
  sku: string;
  sku_raw: string;
  nama_produk: string;
  size: string;
  variation_raw: string;
  qty_return: number;
  unit_price: number;
  is_master_mapped: boolean;
}

export interface ReturnQcItemResult {
  id: string;
  expected_sku: string;
  expected_nama_produk: string;
  expected_size: string;
  expected_qty: number;
  received_qty: number;
  match_status: QcMatchStatus;
  condition_status: QcConditionStatus;
  actual_sku?: string;
  actual_nama_produk?: string;
  actual_size?: string;
  foreign_item_desc?: string;
  item_note?: string;
  is_extra_unexpected?: boolean;
}

export interface OriginalOrderSnapshotItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  item_type?: string;
}

export interface OriginalOrderSnapshot {
  found_in_wms: boolean;
  order_no: string;
  marketplace: string;
  wms_status?: string;
  marketplace_status?: string;
  batch_id?: string;
  daily_seq_date?: string;
  daily_seq_no?: number | null;
  tracking_no?: string;
  courier_name?: string;
  recipient_name?: string;
  recipient_phone?: string;
  buyer_username?: string;
  shipping_address?: string;
  city?: string;
  province?: string;
  order_created_at?: string;
  paid_at?: string;
  total_qty: number;
  items: OriginalOrderSnapshotItem[];
  compared_at: string;
}

export interface ReturnHistoryLog {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  details: string;
}

export interface OnlineReturnCase {
  id: string;
  case_type: ReturnCaseType;
  marketplace: ReturnMarketplace | string;
  return_no: string;
  order_no: string;
  wms_stage: ReturnWmsStage;
  marketplace_status: string;
  return_type: string;
  return_solution: string;
  return_reason: string;
  buyer_return_note: string;
  return_shipping_status: string;
  return_courier: string;
  return_tracking_no: string;
  forward_courier: string;
  forward_tracking_no: string;
  order_created_at: string;
  return_requested_at: string;
  return_delivered_at: string;
  refund_completed_at: string;
  appeal_deadline: string;
  rejection_reason: string;
  seller_appeal_note: string;
  refund_amount: number;
  order_total_amount: number;
  compensation_amount: number;
  fund_release_amount: number;
  shipping_fee_forward: number;
  shipping_fee_return: number;
  payment_method: string;
  buyer_username: string;
  recipient_name: string;
  recipient_phone: string;
  shipping_address: string;
  city: string;
  province: string;
  return_items: ReturnExpectedItem[];
  original_order_snapshot: OriginalOrderSnapshot | null;
  physical_receipt_status: PhysicalReceiptStatus;
  received_at: string;
  received_by: string;
  receipt_note: string;
  qc_checked_at: string;
  qc_checker_name: string;
  qc_overall_result: '' | 'sesuai_baik' | 'bermasalah';
  qc_items: ReturnQcItemResult[];
  qc_follow_up: QcFollowUpAction;
  qc_notes: string;
  qc_photo_urls: string[];
  unboxing_video_url: string;
  email_sent_at: string;
  email_sent_by: string;
  email_recipients: string[];
  email_send_count: number;
  internal_notes: string;
  history_logs: ReturnHistoryLog[];
  last_imported_at: string;
  imported_by: string;
  created_at: string;
  updated_at: string;
}

export type ReturnAlertCode =
  | 'delivered_not_received'
  | 'urgent_appeal_deadline'
  | 'refunded_unverified'
  | 'partial_return'
  | 'qc_issue'
  | 'refund_only'
  | 'email_pending';

export interface ReturnAlertItem {
  code: ReturnAlertCode;
  severity: 'critical' | 'warning' | 'info';
  label: string;
  detail: string;
}

export interface OnlineReturnImportJob {
  id: string;
  marketplace: string;
  file_name: string;
  detected_types: string;
  total_rows: number;
  summary: {
    newRefunds: number;
    newFailedDeliveries: number;
    newlyDeliveredAlerts: number;
    statusChanged: number;
    cancelledReturns: number;
    unchangedCount: number;
    skippedUnshippedCancelCount: number;
  };
  imported_by: string;
  created_at: string;
}

export interface ReturnImportPreviewEntry {
  id: string;
  case_type: ReturnCaseType;
  return_no: string;
  order_no: string;
  recipient_name: string;
  return_tracking_no: string;
  marketplace_status: string;
  detail: string;
  urgent?: boolean;
  record: OnlineReturnCase;
}

export interface OnlineReturnImportPreview {
  fileName: string;
  marketplace: ReturnMarketplace | string;
  detectedTypes: string;
  totalRows: number;
  skippedUnshippedCancelCount: number;
  summary: OnlineReturnImportJob['summary'];
  newlyDeliveredAlerts: ReturnImportPreviewEntry[];
  statusChanged: ReturnImportPreviewEntry[];
  newRefunds: ReturnImportPreviewEntry[];
  newFailedDeliveries: ReturnImportPreviewEntry[];
  cancelledReturns: ReturnImportPreviewEntry[];
  recordsToUpsert: OnlineReturnCase[];
}

export interface OnlineReturnEmailSettings {
  recipient_emails: string[];
  cc_emails: string[];
  from_name: string;
  gas_email_url: string;
  updated_at?: string;
  updated_by?: string;
}

export const RETURN_MARKETPLACE_LABELS: Record<string, string> = {
  shopee: 'Shopee',
  tiktok: 'TikTok/Tokopedia',
  website: 'Website',
  woocommerce: 'WooCommerce',
  lazada: 'Lazada',
  lainnya: 'Lainnya',
};

export const QC_MATCH_LABELS: Record<QcMatchStatus, string> = {
  sesuai: 'Sesuai Pesanan',
  qty_kurang: 'Qty Kurang',
  qty_lebih: 'Qty Lebih',
  salah_sku_produk: 'Produk / Size Tidak Sesuai',
  bukan_produk_kami: 'Bukan Produk Kita (Asing)',
};

export const QC_CONDITION_LABELS: Record<QcConditionStatus, string> = {
  baik_layak_jual: 'Baik / Layak Jual',
  reject_bisa_perbaikan: 'Rusak (Bisa Perbaikan)',
  reject_permanen: 'Rusak / Reject Permanen',
  bekas_pakai: 'Bekas Pakai / Tanpa Tag',
  kosong_hilang: 'Paket Kosong / Hilang',
};

export const QC_FOLLOW_UP_LABELS: Record<Exclude<QcFollowUpAction, ''>, string> = {
  setujui_masuk_stok: 'Setujui & Masuk Stok Kembali',
  masuk_perbaikan: 'Masuk Perbaikan (Cuci / Permak)',
  masuk_defect: 'Masuk Defect Permanen',
  ajukan_banding: 'Ajukan Banding Marketplace',
  klaim_kurir: 'Klaim Kurir / Ekspedisi',
};

const RETURNS_SELECT_COLS =
  'id,case_type,marketplace,return_no,order_no,wms_stage,marketplace_status,return_type,return_solution,return_reason,buyer_return_note,return_shipping_status,return_courier,return_tracking_no,forward_courier,forward_tracking_no,order_created_at,return_requested_at,return_delivered_at,refund_completed_at,appeal_deadline,rejection_reason,seller_appeal_note,refund_amount,order_total_amount,compensation_amount,fund_release_amount,shipping_fee_forward,shipping_fee_return,payment_method,buyer_username,recipient_name,recipient_phone,shipping_address,city,province,return_items,original_order_snapshot,physical_receipt_status,received_at,received_by,receipt_note,qc_checked_at,qc_checker_name,qc_overall_result,qc_items,qc_follow_up,qc_notes,qc_photo_urls,unboxing_video_url,email_sent_at,email_sent_by,email_recipients,email_send_count,internal_notes,history_logs,last_imported_at,imported_by,created_at,updated_at';

const JOBS_SELECT_COLS =
  'id,marketplace,file_name,detected_types,total_rows,summary,imported_by,created_at';

const DOCS_SECTION_RETURNS = 'wms_online_returns_v1';
const DOCS_SECTION_RETURN_JOBS = 'wms_online_return_import_jobs_v1';
const DOCS_SECTION_EMAIL_SETTINGS = 'online_returns_email_settings';

const IDB_RETURNS_KEY = 'wms_online_returns_idb_v1';
const IDB_RETURN_JOBS_KEY = 'wms_online_return_jobs_idb_v1';

const SWR_TTL_MS = 60 * 1000;

let returnsMemoryCache: {
  cases: OnlineReturnCase[];
  storageMode: 'table' | 'system_docs';
  watermark: string;
  count: number;
  ts: number;
} | null = null;
let inflightReturnsPromise: Promise<{
  cases: OnlineReturnCase[];
  storageMode: 'table' | 'system_docs';
}> | null = null;
let returnsTableModeKnown: 'table' | 'system_docs' | null = null;

let returnJobsMemoryCache: { jobs: OnlineReturnImportJob[]; ts: number } | null = null;
let inflightReturnJobsPromise: Promise<OnlineReturnImportJob[]> | null = null;

// =========================================================================
// HELPERS: SUPABASE B REST CLIENT & SERIALIZATION
// =========================================================================

async function returnsSupabaseFetch<T = unknown>(
  table: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  payload?: unknown,
  queryParams = '',
  preferRepresentation = false
): Promise<T> {
  const { url, key } = getFulfilmentSupabaseConfig();
  const endpoint = `${url}/rest/v1/${table}${queryParams ? '?' + queryParams : ''}`;
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  if (method === 'POST' || method === 'PATCH' || method === 'DELETE') {
    if (queryParams && queryParams.includes('on_conflict')) {
      headers['Prefer'] = preferRepresentation
        ? 'return=representation,resolution=merge-duplicates'
        : 'return=minimal,resolution=merge-duplicates';
    } else {
      headers['Prefer'] = preferRepresentation ? 'return=representation' : 'return=minimal';
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(endpoint, {
      method,
      headers,
      body: payload !== undefined && payload !== null ? JSON.stringify(payload) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Returns Supabase (${res.status}) ${table}: ${txt || res.statusText}`);
    }
    if (res.status === 204) return [] as unknown as T;
    const text = await res.text();
    if (!text) return [] as unknown as T;
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchReturnsWatermark(): Promise<{ latestMarker: string; totalCount: number } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const { url, key } = getFulfilmentSupabaseConfig();
    const endpoint = `${url}/rest/v1/online_returns?select=updated_at&order=updated_at.desc&limit=1`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: 'count=exact',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const contentRange = res.headers.get('content-range') || '';
    const parsedTotal = Number(contentRange.split('/')[1]);
    const totalCount = Number.isFinite(parsedTotal) ? parsedTotal : -1;
    const rows = (await res.json().catch(() => [])) as Array<Record<string, unknown>>;
    const rawMarker = Array.isArray(rows) && rows[0] ? rows[0].updated_at : '';
    const latestMarker = rawMarker !== undefined && rawMarker !== null ? String(rawMarker) : '';
    return { latestMarker, totalCount };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isMissingReturnsTableError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('42p01') ||
    msg.includes('pgrst205') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    (msg.includes('(404)') &&
      (msg.includes('online_returns') || msg.includes('online_return_import_jobs')))
  );
}

export function invalidateOnlineReturnsCache(): void {
  returnsMemoryCache = null;
  returnJobsMemoryCache = null;
}

export function serializeOnlineReturnRow(c: OnlineReturnCase): Record<string, unknown> {
  return {
    id: c.id,
    case_type: c.case_type || 'refund',
    marketplace: c.marketplace || 'shopee',
    return_no: c.return_no || '',
    order_no: c.order_no,
    wms_stage: c.wms_stage || 'menunggu_paket',
    marketplace_status: c.marketplace_status || '',
    return_type: c.return_type || '',
    return_solution: c.return_solution || '',
    return_reason: c.return_reason || '',
    buyer_return_note: c.buyer_return_note || '',
    return_shipping_status: c.return_shipping_status || '',
    return_courier: c.return_courier || '',
    return_tracking_no: c.return_tracking_no || '',
    forward_courier: c.forward_courier || '',
    forward_tracking_no: c.forward_tracking_no || '',
    order_created_at: c.order_created_at || '',
    return_requested_at: c.return_requested_at || '',
    return_delivered_at: c.return_delivered_at || '',
    refund_completed_at: c.refund_completed_at || '',
    appeal_deadline: c.appeal_deadline || '',
    rejection_reason: c.rejection_reason || '',
    seller_appeal_note: c.seller_appeal_note || '',
    refund_amount: Number(c.refund_amount) || 0,
    order_total_amount: Number(c.order_total_amount) || 0,
    compensation_amount: Number(c.compensation_amount) || 0,
    fund_release_amount: Number(c.fund_release_amount) || 0,
    shipping_fee_forward: Number(c.shipping_fee_forward) || 0,
    shipping_fee_return: Number(c.shipping_fee_return) || 0,
    payment_method: c.payment_method || '',
    buyer_username: c.buyer_username || '',
    recipient_name: c.recipient_name || '',
    recipient_phone: c.recipient_phone || '',
    shipping_address: c.shipping_address || '',
    city: c.city || '',
    province: c.province || '',
    return_items: Array.isArray(c.return_items) ? c.return_items : [],
    original_order_snapshot: c.original_order_snapshot || null,
    physical_receipt_status: c.physical_receipt_status || 'belum_diterima',
    received_at: c.received_at || '',
    received_by: c.received_by || '',
    receipt_note: c.receipt_note || '',
    qc_checked_at: c.qc_checked_at || '',
    qc_checker_name: c.qc_checker_name || '',
    qc_overall_result: c.qc_overall_result || '',
    qc_items: Array.isArray(c.qc_items) ? c.qc_items : [],
    qc_follow_up: c.qc_follow_up || '',
    qc_notes: c.qc_notes || '',
    qc_photo_urls: Array.isArray(c.qc_photo_urls) ? c.qc_photo_urls : [],
    unboxing_video_url: c.unboxing_video_url || '',
    email_sent_at: c.email_sent_at || '',
    email_sent_by: c.email_sent_by || '',
    email_recipients: Array.isArray(c.email_recipients) ? c.email_recipients : [],
    email_send_count: Number(c.email_send_count) || 0,
    internal_notes: c.internal_notes || '',
    history_logs: Array.isArray(c.history_logs) ? c.history_logs : [],
    last_imported_at: c.last_imported_at || new Date().toISOString(),
    imported_by: c.imported_by || '',
    created_at: c.created_at || new Date().toISOString(),
    updated_at: c.updated_at || new Date().toISOString(),
  };
}

function normalizeReturnRowFromDb(raw: any): OnlineReturnCase {
  return {
    id: String(raw?.id || ''),
    case_type: raw?.case_type === 'failed_delivery' ? 'failed_delivery' : 'refund',
    marketplace: String(raw?.marketplace || 'shopee'),
    return_no: String(raw?.return_no || ''),
    order_no: String(raw?.order_no || ''),
    wms_stage: (raw?.wms_stage || 'menunggu_paket') as ReturnWmsStage,
    marketplace_status: String(raw?.marketplace_status || ''),
    return_type: String(raw?.return_type || ''),
    return_solution: String(raw?.return_solution || ''),
    return_reason: String(raw?.return_reason || ''),
    buyer_return_note: String(raw?.buyer_return_note || ''),
    return_shipping_status: String(raw?.return_shipping_status || ''),
    return_courier: String(raw?.return_courier || ''),
    return_tracking_no: String(raw?.return_tracking_no || ''),
    forward_courier: String(raw?.forward_courier || ''),
    forward_tracking_no: String(raw?.forward_tracking_no || ''),
    order_created_at: String(raw?.order_created_at || ''),
    return_requested_at: String(raw?.return_requested_at || ''),
    return_delivered_at: String(raw?.return_delivered_at || ''),
    refund_completed_at: String(raw?.refund_completed_at || ''),
    appeal_deadline: String(raw?.appeal_deadline || ''),
    rejection_reason: String(raw?.rejection_reason || ''),
    seller_appeal_note: String(raw?.seller_appeal_note || ''),
    refund_amount: Number(raw?.refund_amount) || 0,
    order_total_amount: Number(raw?.order_total_amount) || 0,
    compensation_amount: Number(raw?.compensation_amount) || 0,
    fund_release_amount: Number(raw?.fund_release_amount) || 0,
    shipping_fee_forward: Number(raw?.shipping_fee_forward) || 0,
    shipping_fee_return: Number(raw?.shipping_fee_return) || 0,
    payment_method: String(raw?.payment_method || ''),
    buyer_username: String(raw?.buyer_username || ''),
    recipient_name: String(raw?.recipient_name || ''),
    recipient_phone: String(raw?.recipient_phone || ''),
    shipping_address: String(raw?.shipping_address || ''),
    city: String(raw?.city || ''),
    province: String(raw?.province || ''),
    return_items: Array.isArray(raw?.return_items) ? raw.return_items : [],
    original_order_snapshot: raw?.original_order_snapshot || null,
    physical_receipt_status: (raw?.physical_receipt_status || 'belum_diterima') as PhysicalReceiptStatus,
    received_at: String(raw?.received_at || ''),
    received_by: String(raw?.received_by || ''),
    receipt_note: String(raw?.receipt_note || ''),
    qc_checked_at: String(raw?.qc_checked_at || ''),
    qc_checker_name: String(raw?.qc_checker_name || ''),
    qc_overall_result: (raw?.qc_overall_result || '') as '' | 'sesuai_baik' | 'bermasalah',
    qc_items: Array.isArray(raw?.qc_items) ? raw.qc_items : [],
    qc_follow_up: (raw?.qc_follow_up || '') as QcFollowUpAction,
    qc_notes: String(raw?.qc_notes || ''),
    qc_photo_urls: Array.isArray(raw?.qc_photo_urls) ? raw.qc_photo_urls : [],
    unboxing_video_url: String(raw?.unboxing_video_url || ''),
    email_sent_at: String(raw?.email_sent_at || ''),
    email_sent_by: String(raw?.email_sent_by || ''),
    email_recipients: Array.isArray(raw?.email_recipients) ? raw.email_recipients : [],
    email_send_count: Number(raw?.email_send_count) || 0,
    internal_notes: String(raw?.internal_notes || ''),
    history_logs: Array.isArray(raw?.history_logs) ? raw.history_logs : [],
    last_imported_at: String(raw?.last_imported_at || ''),
    imported_by: String(raw?.imported_by || ''),
    created_at: String(raw?.created_at || ''),
    updated_at: String(raw?.updated_at || ''),
  };
}

// =========================================================================
// STAGE COMPUTATION & SMART ALERT ANALYZER
// =========================================================================

export function isReturnShippingDeliveredToSeller(statusStr: string): boolean {
  const s = String(statusStr || '').trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes('pengiriman pengembalian barang selesai') ||
    s.includes('telah diterima penjual') ||
    s.includes('dikembalikan ke penjual') ||
    s.includes('selesai dikirim balik') ||
    s === 'delivered'
  );
}

export function isMarketplaceReturnCancelled(statusStr: string): boolean {
  const s = String(statusStr || '').trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes('dibatalkan') ||
    s.includes('pengajuan ditolak') ||
    s === 'cancelled' ||
    s === 'rejected'
  );
}

export function isRefundOnlyCase(c: Pick<OnlineReturnCase, 'return_solution' | 'return_shipping_status' | 'return_tracking_no'>): boolean {
  const sol = String(c.return_solution || '').trim().toLowerCase();
  return sol.includes('dana saja') || sol === 'refund only';
}

export function computeEffectiveWmsStage(c: Partial<OnlineReturnCase>): ReturnWmsStage {
  const mktStatus = String(c.marketplace_status || '');
  const receipt = c.physical_receipt_status || 'belum_diterima';

  if (receipt === 'sengketa_belum_terima') {
    if (Number(c.email_send_count || 0) > 0 && c.qc_checked_at) return 'selesai_dilaporkan';
    return 'belum_terima_sengketa';
  }

  if (c.qc_checked_at) {
    if (Number(c.email_send_count || 0) > 0) {
      return 'selesai_dilaporkan';
    }
    return 'qc_selesai';
  }

  if (receipt === 'diterima_fisik') {
    return 'diterima_fisik';
  }

  if (isMarketplaceReturnCancelled(mktStatus)) {
    return 'dibatalkan';
  }

  if (
    isRefundOnlyCase({
      return_solution: c.return_solution || '',
      return_shipping_status: c.return_shipping_status || '',
      return_tracking_no: c.return_tracking_no || '',
    })
  ) {
    if (Number(c.email_send_count || 0) > 0) return 'selesai_dilaporkan';
    return 'dana_saja';
  }

  if (isReturnShippingDeliveredToSeller(c.return_shipping_status || '')) {
    return 'terkirim_belum_diterima';
  }

  return 'menunggu_paket';
}

export function buildOriginalOrderSnapshot(
  order: OnlineOrder | undefined,
  orderNo: string,
  marketplace: string
): OriginalOrderSnapshot {
  const nowIso = new Date().toISOString();
  if (!order) {
    return {
      found_in_wms: false,
      order_no: orderNo,
      marketplace,
      total_qty: 0,
      items: [],
      compared_at: nowIso,
    };
  }
  const saleItems = (order.items || []).filter((it) => it.item_type !== 'packaging');
  const totalQty = saleItems.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
  return {
    found_in_wms: true,
    order_no: order.order_no,
    marketplace: order.marketplace || marketplace,
    wms_status: order.wms_status,
    marketplace_status: order.marketplace_status,
    batch_id: order.batch_id || '',
    daily_seq_date: order.daily_seq_date || '',
    daily_seq_no: order.daily_seq_no ?? null,
    tracking_no: order.tracking_no || '',
    courier_name: order.courier_name || '',
    recipient_name: order.recipient_name || '',
    recipient_phone: order.recipient_phone || '',
    buyer_username: order.buyer_username || '',
    shipping_address: order.shipping_address || '',
    city: order.city || '',
    province: order.province || '',
    order_created_at: order.order_created_at || '',
    paid_at: order.paid_at || '',
    total_qty: totalQty,
    items: saleItems.map((it) => ({
      sku: it.sku,
      nama_produk: it.nama_produk,
      size: it.size || '-',
      qty: Number(it.qty) || 1,
      item_type: it.item_type,
    })),
    compared_at: nowIso,
  };
}

function parseDateSafeMs(val: string): number | null {
  const s = String(val || '').trim();
  if (!s || s === '-') return null;
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (isoMatch) {
    const hasTime = Boolean(isoMatch[4]);
    return new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
      hasTime ? Number(isoMatch[4]) : 23,
      hasTime ? Number(isoMatch[5]) : 59,
      hasTime ? Number(isoMatch[6] || 0) : 59
    ).getTime();
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

export function analyzeCaseAlerts(
  c: OnlineReturnCase,
  nowMs: number = Date.now()
): ReturnAlertItem[] {
  const alerts: ReturnAlertItem[] = [];
  const totalReturnQty = (c.return_items || []).reduce((s, it) => s + (Number(it.qty_return) || 0), 0);

  // 1. Terkirim di kurir tapi belum diterima fisik di gudang
  if (
    c.physical_receipt_status === 'belum_diterima' &&
    c.wms_stage !== 'dibatalkan' &&
    !isRefundOnlyCase(c) &&
    isReturnShippingDeliveredToSeller(c.return_shipping_status)
  ) {
    const delMs = parseDateSafeMs(c.return_delivered_at);
    const daysAgo =
      delMs !== null ? Math.max(0, Math.floor((nowMs - delMs) / (86400 * 1000))) : null;
    alerts.push({
      code: 'delivered_not_received',
      severity: 'critical',
      label: 'Terkirim Belum Diterima',
      detail:
        daysAgo !== null
          ? `Kurir menyatakan terkirim ${daysAgo === 0 ? 'hari ini' : `${daysAgo} hari lalu`}, paket belum diterima fisik di gudang.`
          : 'Kurir menyatakan terkirim ke penjual, paket belum ditandai diterima di gudang.',
    });
  }

  // 2. Batas banding mendesak / lewat
  if (c.appeal_deadline && c.wms_stage !== 'dibatalkan' && c.wms_stage !== 'selesai_dilaporkan') {
    const dlMs = parseDateSafeMs(c.appeal_deadline);
    if (dlMs !== null) {
      const diffHours = (dlMs - nowMs) / (3600 * 1000);
      if (diffHours <= 0) {
        alerts.push({
          code: 'urgent_appeal_deadline',
          severity: 'critical',
          label: 'Batas Banding Lewat',
          detail: `Batas pengajuan banding (${c.appeal_deadline}) sudah terlewati.`,
        });
      } else if (diffHours <= 48) {
        alerts.push({
          code: 'urgent_appeal_deadline',
          severity: 'warning',
          label: `Banding <= ${Math.max(1, Math.ceil(diffHours))}j`,
          detail: `Batas pengajuan banding ${c.appeal_deadline} segera berakhir.`,
        });
      }
    }
  }

  // 3. Dana sudah dikembalikan tapi belum ada cek QC
  if (
    c.marketplace_status.toLowerCase().includes('dana dikembalikan') &&
    !c.qc_checked_at &&
    !isRefundOnlyCase(c) &&
    c.wms_stage !== 'dibatalkan'
  ) {
    alerts.push({
      code: 'refunded_unverified',
      severity: 'warning',
      label: 'Dana Sudah Kembali · Belum QC',
      detail: 'Dana sudah cair ke pembeli di marketplace, fisik barang belum selesai di-unboxing QC.',
    });
  }

  // 4. Retur sebagian pesanan (komparasi order asli vs pengajuan kembali)
  const snap = c.original_order_snapshot;
  const isPartialByFlag = c.return_type.toLowerCase().includes('sebagian');
  const isPartialByOrderCompare = Boolean(
    snap && snap.found_in_wms && snap.total_qty > 0 && totalReturnQty < snap.total_qty
  );
  if (isPartialByFlag || isPartialByOrderCompare) {
    const orderQty = snap?.found_in_wms ? snap.total_qty : null;
    alerts.push({
      code: 'partial_return',
      severity: 'info',
      label: orderQty ? `Retur Sebagian (${totalReturnQty}/${orderQty} pcs)` : 'Retur Sebagian Pesanan',
      detail: orderQty
        ? `Pesanan asli berisi ${orderQty} pcs, yang diajukan kembali ${totalReturnQty} pcs.`
        : 'Pembeli hanya mengembalikan sebagian item dari pesanan asli.',
    });
  }

  // 5. Hasil QC bermasalah
  if (c.qc_overall_result === 'bermasalah') {
    alerts.push({
      code: 'qc_issue',
      severity: 'critical',
      label: 'Hasil QC Bermasalah',
      detail: c.qc_follow_up && QC_FOLLOW_UP_LABELS[c.qc_follow_up]
        ? `Temuan QC bermasalah · Rekomendasi: ${QC_FOLLOW_UP_LABELS[c.qc_follow_up]}`
        : 'Ditemukan ketidaksesuaian produk/qty/kondisi rusak saat unboxing QC.',
    });
  }

  // 6. Pengembalian dana saja (tanpa barang kembali)
  if (isRefundOnlyCase(c) && c.wms_stage !== 'dibatalkan') {
    alerts.push({
      code: 'refund_only',
      severity: 'warning',
      label: 'Pengembalian Dana Saja',
      detail: 'Tidak ada pengiriman balik barang fisik (solusi Dana Saja).',
    });
  }

  // 7. Belum kirim email laporan setelah cek QC / sengketa
  if (
    (Boolean(c.qc_checked_at) || c.physical_receipt_status === 'sengketa_belum_terima') &&
    c.email_send_count === 0
  ) {
    alerts.push({
      code: 'email_pending',
      severity: 'info',
      label: 'Belum Kirim Email Laporan',
      detail: 'Hasil pengecekan / sengketa sudah tercatat, siap dilaporkan via email ke tim.',
    });
  }

  return alerts;
}

// =========================================================================
// SHOPEE RETURN & FAILED DELIVERY PARSERS (.ZIP / .XLS / .XLSX / .CSV)
// =========================================================================

export function parseShopeeMoney(raw: unknown): number {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s === '-') return 0;
  const isNeg = s.includes('-');
  const cleaned = s.replace(/[^0-9.,]/g, '');
  if (!cleaned) return 0;
  // Format Shopee Indonesia: "RP 466.650" atau "466.650" (titik ribuan)
  let num = 0;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    num = Number(cleaned.replace(/\./g, '').replace(',', '.'));
  } else if (/^\d+\.\d{1,2}$/.test(cleaned)) {
    num = Number(cleaned);
  } else {
    num = Number(cleaned.replace(/[.,]/g, ''));
  }
  if (!Number.isFinite(num)) return 0;
  return isNeg ? -Math.abs(num) : num;
}

function cleanCell(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCodeCell(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, '')
    .trim();
}

function buildReturnExpectedItem(
  skuRawInput: string,
  productNameRaw: string,
  variationRaw: string,
  qty: number,
  unitPrice: number,
  productCatalog: ProductItem[]
): ReturnExpectedItem {
  const skuClean = cleanCodeCell(skuRawInput).toUpperCase();
  const lookup = skuClean ? lookupProductBySku(skuClean, productCatalog) : null;
  let sizeFromVar = '';
  const varParts = String(variationRaw || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (varParts.length >= 2) {
    sizeFromVar = varParts[varParts.length - 1];
  } else if (varParts.length === 1 && /^(xs|s|m|l|xl|xxl|2xl|3xl|all\s*size|\d{2})$/i.test(varParts[0])) {
    sizeFromVar = varParts[0];
  }

  return {
    sku: skuClean || cleanCodeCell(productNameRaw).slice(0, 24).toUpperCase(),
    sku_raw: cleanCodeCell(skuRawInput),
    nama_produk: lookup?.found
      ? lookup.nama_produk
      : cleanMarketplaceProductTitle(productNameRaw) || skuClean || 'Produk Tanpa Nama',
    size: lookup?.found ? lookup.size || '-' : sizeFromVar || '-',
    variation_raw: cleanCell(variationRaw),
    qty_return: Math.max(1, Math.round(qty || 1)),
    unit_price: Number(unitPrice) || 0,
    is_master_mapped: Boolean(lookup?.found),
  };
}

interface ParsedFileResult {
  fileName: string;
  fileKind: 'shopee_return_refund' | 'shopee_cancelled' | 'unknown';
  totalRows: number;
  skippedUnshippedCancelCount: number;
  cases: OnlineReturnCase[];
}

function isShopeeFailedDeliveryCancelOrder(
  rows: Record<string, string>[],
  orderInWms?: OnlineOrder
): boolean {
  for (const r of rows) {
    const resi = cleanCodeCell(r.trackingNo);
    const waktuDiatur = cleanCell(r.shippingArrangedAt);
    const retQty = Number(r.returnedQty || 0);
    const combinedText = `${r.cancelStatus} ${r.cancelReason} ${r.orderStatus}`.toLowerCase();
    if (resi) return true;
    if (waktuDiatur && waktuDiatur !== '-') return true;
    if (retQty > 0) return true;
    if (
      combinedText.includes('gagal kirim') ||
      combinedText.includes('pengiriman gagal') ||
      combinedText.includes('gagal pengiriman') ||
      combinedText.includes('dikembalikan ke penjual') ||
      combinedText.includes('paket hilang') ||
      combinedText.includes('pembeli menolak') ||
      combinedText.includes('gagal antar') ||
      combinedText.includes('return to seller') ||
      combinedText.includes('rts')
    ) {
      return true;
    }
  }
  if (orderInWms) {
    if (
      orderInWms.wms_status === 'processing' ||
      orderInWms.wms_status === 'packed' ||
      orderInWms.wms_status === 'ready_pickup' ||
      orderInWms.wms_status === 'handed_over' ||
      orderInWms.wms_status === 'hold' ||
      Boolean(orderInWms.batch_id) ||
      Boolean(orderInWms.tracking_no)
    ) {
      return true;
    }
  }
  return false;
}

function parseSingleMatrixToReturnCases(
  matrix: string[][],
  fileName: string,
  productCatalog: ProductItem[],
  existingOrdersMap: Map<string, OnlineOrder>
): ParsedFileResult {
  if (!matrix.length) {
    return {
      fileName,
      fileKind: 'unknown',
      totalRows: 0,
      skippedUnshippedCancelCount: 0,
      cases: [],
    };
  }

  const headers = (matrix[0] || []).map((h) => cleanCell(h));
  const headersLower = headers.map((h) => h.toLowerCase());
  const findFirstCol = (candidates: string[]) =>
    headersLower.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const hasReturnNoCol = headersLower.some((h) => h === 'no. pengembalian');
  const hasOrderNoCol = headersLower.some((h) => h === 'no. pesanan');
  const hasCancelReasonCol = headersLower.some((h) => h === 'alasan pembatalan');
  const nowIso = new Date().toISOString();

  // A. File Pengembalian Barang / Dana Shopee (Order.return_refund.*.xls)
  if (hasReturnNoCol && hasOrderNoCol) {
    const idxReturnNo = findFirstCol(['no. pengembalian']);
    const idxOrderNo = findFirstCol(['no. pesanan']);
    const idxOrderCreated = findFirstCol(['tanggal pesanan dibuat']);
    const idxBuyerUsername = findFirstCol(['username (pembeli)']);
    const idxProductName = findFirstCol(['nama produk']);
    const idxSkuParent = findFirstCol(['sku induk']);
    const idxVariasi = findFirstCol(['variasi']);
    const idxSkuVar = findFirstCol(['kode variasi']);
    const idxUnitPrice = findFirstCol(['harga satuan']);
    const idxReturnReqAt = findFirstCol(['waktu pengembalian diajukan']);
    const idxReturnStatus = findFirstCol(['status pembatalan/ pengembalian', 'status pengembalian']);
    const idxReturnType = findFirstCol(['tipe pengembalian']);
    const idxReturnQty = findFirstCol(['jumlah produk dikembalikan']);
    const idxSolution = findFirstCol(['solusi pengembalian barang/dana']);
    const idxReason = findFirstCol(['alasan pengembalian']);
    const idxBuyerNote = findFirstCol(['catatan pengembalian barang']);
    const idxTotalRefund = findFirstCol(['total pengembalian dana']);
    const idxRefundDoneAt = findFirstCol(['waktu pengembalian dana selesai']);
    const idxReturnCourier = findFirstCol(['pilihan jasa kirim pengembalian barang']);
    const idxReturnTracking = findFirstCol(['no. resi pengembalian barang']);
    const idxReturnShipStatus = findFirstCol(['status pengembalian barang']);
    const idxReturnDeliveredAt = findFirstCol(['waktu pengiriman pengembalian barang selesai']);
    const idxAddress = findFirstCol(['alamat pengiriman']);
    const idxProvince = findFirstCol(['provinsi']);
    const idxCity = findFirstCol(['kota/kabupaten']);
    const idxPhone = findFirstCol(['no. telepon']);
    const idxAppealDeadline = findFirstCol(['dapat mengajukan banding pada']);
    const idxRejectReason = findFirstCol(['alasan penolakan']);
    const idxSellerAppeal = findFirstCol(['catatan penjual untuk banding']);
    const idxCompensation = findFirstCol(['jumlah kompensasi']);
    const idxForwardCourier = findFirstCol(['pilihan jasa kirim pengiriman terusan']);
    const idxForwardTracking = findFirstCol(['no. resi pengiriman terusan']);
    const idxTotalOrder = findFirstCol(['total pesanan']);
    const idxPayMethod = findFirstCol(['metode pembayaran']);
    const idxFundRelease = findFirstCol(['pelepasan dana']);
    const idxShipFeeForward = findFirstCol(['ongkos kirim pengiriman']);
    const idxShipFeeReturn = findFirstCol(['ongkos kirim pengembalian']);

    const cell = (r: string[], idx: number) => (idx >= 0 && idx < r.length ? r[idx] : '');

    const grouped = new Map<string, OnlineReturnCase>();
    let totalRows = 0;

    for (let i = 1; i < matrix.length; i++) {
      const r = matrix[i] || [];
      const returnNo = cleanCodeCell(cell(r, idxReturnNo));
      const orderNo = cleanCodeCell(cell(r, idxOrderNo));
      if (!returnNo || !orderNo) continue;
      totalRows += 1;

      const skuRaw = cleanCodeCell(cell(r, idxSkuVar)) || cleanCodeCell(cell(r, idxSkuParent));
      const prodNameRaw = cleanCell(cell(r, idxProductName));
      const variasiRaw = cleanCell(cell(r, idxVariasi));
      const qtyReturn = Number(cleanCell(cell(r, idxReturnQty)) || 1);
      const unitPrice = parseShopeeMoney(cell(r, idxUnitPrice));

      const expectedItem = buildReturnExpectedItem(
        skuRaw,
        prodNameRaw,
        variasiRaw,
        qtyReturn,
        unitPrice,
        productCatalog
      );

      const id = `shopee_refund_${returnNo}`;
      const existing = grouped.get(id);
      if (!existing) {
        const wmsOrder = existingOrdersMap.get(orderNo.toUpperCase());
        const snap = buildOriginalOrderSnapshot(wmsOrder, orderNo, 'shopee');
        const buyerUsername = cleanCell(cell(r, idxBuyerUsername));
        const draft: OnlineReturnCase = {
          id,
          case_type: 'refund',
          marketplace: 'shopee',
          return_no: returnNo,
          order_no: orderNo,
          wms_stage: 'menunggu_paket',
          marketplace_status: cleanCell(cell(r, idxReturnStatus)),
          return_type: cleanCell(cell(r, idxReturnType)),
          return_solution: cleanCell(cell(r, idxSolution)),
          return_reason: cleanCell(cell(r, idxReason)),
          buyer_return_note: cleanCell(cell(r, idxBuyerNote)),
          return_shipping_status: cleanCell(cell(r, idxReturnShipStatus)),
          return_courier: cleanCell(cell(r, idxReturnCourier)),
          return_tracking_no: cleanCodeCell(cell(r, idxReturnTracking)),
          forward_courier: cleanCell(cell(r, idxForwardCourier)),
          forward_tracking_no: cleanCodeCell(cell(r, idxForwardTracking)),
          order_created_at: cleanCell(cell(r, idxOrderCreated)),
          return_requested_at: cleanCell(cell(r, idxReturnReqAt)),
          return_delivered_at: cleanCell(cell(r, idxReturnDeliveredAt)),
          refund_completed_at: cleanCell(cell(r, idxRefundDoneAt)),
          appeal_deadline: cleanCell(cell(r, idxAppealDeadline)),
          rejection_reason: cleanCell(cell(r, idxRejectReason)),
          seller_appeal_note: cleanCell(cell(r, idxSellerAppeal)),
          refund_amount: parseShopeeMoney(cell(r, idxTotalRefund)),
          order_total_amount: parseShopeeMoney(cell(r, idxTotalOrder)),
          compensation_amount: parseShopeeMoney(cell(r, idxCompensation)),
          fund_release_amount: parseShopeeMoney(cell(r, idxFundRelease)),
          shipping_fee_forward: parseShopeeMoney(cell(r, idxShipFeeForward)),
          shipping_fee_return: parseShopeeMoney(cell(r, idxShipFeeReturn)),
          payment_method: cleanCell(cell(r, idxPayMethod)),
          buyer_username: buyerUsername,
          recipient_name: snap.recipient_name || buyerUsername,
          recipient_phone: cleanCodeCell(cell(r, idxPhone)) || snap.recipient_phone || '',
          shipping_address: cleanCell(cell(r, idxAddress)) || snap.shipping_address || '',
          city: cleanCell(cell(r, idxCity)) || snap.city || '',
          province: cleanCell(cell(r, idxProvince)) || snap.province || '',
          return_items: [expectedItem],
          original_order_snapshot: snap,
          physical_receipt_status: 'belum_diterima',
          received_at: '',
          received_by: '',
          receipt_note: '',
          qc_checked_at: '',
          qc_checker_name: '',
          qc_overall_result: '',
          qc_items: [],
          qc_follow_up: '',
          qc_notes: '',
          qc_photo_urls: [],
          unboxing_video_url: '',
          email_sent_at: '',
          email_sent_by: '',
          email_recipients: [],
          email_send_count: 0,
          internal_notes: '',
          history_logs: [],
          last_imported_at: nowIso,
          imported_by: '',
          created_at: nowIso,
          updated_at: nowIso,
        };
        draft.wms_stage = computeEffectiveWmsStage(draft);
        grouped.set(id, draft);
      } else {
        const sameIdx = existing.return_items.findIndex(
          (it) => it.sku === expectedItem.sku && it.variation_raw === expectedItem.variation_raw
        );
        if (sameIdx >= 0) {
          existing.return_items[sameIdx] = {
            ...existing.return_items[sameIdx],
            qty_return: existing.return_items[sameIdx].qty_return + expectedItem.qty_return,
          };
        } else {
          existing.return_items.push(expectedItem);
        }
      }
    }

    return {
      fileName,
      fileKind: 'shopee_return_refund',
      totalRows,
      skippedUnshippedCancelCount: 0,
      cases: Array.from(grouped.values()),
    };
  }

  // B. File Pesanan Batal / Pengiriman Gagal Shopee (Order.cancelled.*.xlsx)
  if (hasOrderNoCol && hasCancelReasonCol) {
    const idxOrderNo = findFirstCol(['no. pesanan']);
    const idxStatus = findFirstCol(['status pesanan']);
    const idxCancelReason = findFirstCol(['alasan pembatalan']);
    const idxCancelStatus = findFirstCol(['status pembatalan/ pengembalian']);
    const idxResi = findFirstCol(['no. resi']);
    const idxCourier = findFirstCol(['opsi pengiriman']);
    const idxShipArranged = findFirstCol(['waktu pengiriman diatur']);
    const idxOrderCreated = findFirstCol(['waktu pesanan dibuat']);
    const idxPayMethod = findFirstCol(['metode pembayaran']);
    const idxSkuParent = findFirstCol(['sku induk']);
    const idxProductName = findFirstCol(['nama produk']);
    const idxSkuVar = findFirstCol(['nomor referensi sku']);
    const idxVariasi = findFirstCol(['nama variasi']);
    const idxPriceAfter = findFirstCol(['harga setelah diskon', 'harga awal']);
    const idxQty = findFirstCol(['jumlah']);
    const idxReturnedQty = findFirstCol(['returned quantity']);
    const idxTotalPayment = findFirstCol(['total pembayaran', 'subtotal pesanan']);
    const idxBuyerUsername = findFirstCol(['username (pembeli)']);
    const idxRecipient = findFirstCol(['nama penerima']);
    const idxPhone = findFirstCol(['no. telepon']);
    const idxAddress = findFirstCol(['alamat pengiriman']);
    const idxCity = findFirstCol(['kota/kabupaten']);
    const idxProvince = findFirstCol(['provinsi']);
    const idxCompletedAt = findFirstCol(['waktu pesanan selesai']);

    const cell = (r: string[], idx: number) => (idx >= 0 && idx < r.length ? r[idx] : '');

    const rawByOrder = new Map<string, Array<Record<string, string>>>();
    let totalRows = 0;

    for (let i = 1; i < matrix.length; i++) {
      const r = matrix[i] || [];
      const orderNo = cleanCodeCell(cell(r, idxOrderNo));
      if (!orderNo) continue;
      totalRows += 1;
      if (!rawByOrder.has(orderNo)) rawByOrder.set(orderNo, []);
      rawByOrder.get(orderNo)!.push({
        orderNo,
        orderStatus: cleanCell(cell(r, idxStatus)),
        cancelReason: cleanCell(cell(r, idxCancelReason)),
        cancelStatus: cleanCell(cell(r, idxCancelStatus)),
        trackingNo: cleanCodeCell(cell(r, idxResi)),
        courier: cleanCell(cell(r, idxCourier)),
        shippingArrangedAt: cleanCell(cell(r, idxShipArranged)),
        orderCreatedAt: cleanCell(cell(r, idxOrderCreated)),
        paymentMethod: cleanCell(cell(r, idxPayMethod)),
        skuParent: cleanCodeCell(cell(r, idxSkuParent)),
        productName: cleanCell(cell(r, idxProductName)),
        skuVar: cleanCodeCell(cell(r, idxSkuVar)),
        variasi: cleanCell(cell(r, idxVariasi)),
        price: cleanCell(cell(r, idxPriceAfter)),
        qty: cleanCell(cell(r, idxQty)),
        returnedQty: cleanCell(cell(r, idxReturnedQty)),
        totalPayment: cleanCell(cell(r, idxTotalPayment)),
        buyerUsername: cleanCell(cell(r, idxBuyerUsername)),
        recipientName: cleanCell(cell(r, idxRecipient)),
        phone: cleanCodeCell(cell(r, idxPhone)),
        address: cleanCell(cell(r, idxAddress)),
        city: cleanCell(cell(r, idxCity)),
        province: cleanCell(cell(r, idxProvince)),
        completedAt: cleanCell(cell(r, idxCompletedAt)),
      });
    }

    const cases: OnlineReturnCase[] = [];
    let skippedUnshippedCancelCount = 0;

    for (const [orderNo, rows] of rawByOrder.entries()) {
      const wmsOrder = existingOrdersMap.get(orderNo.toUpperCase());
      if (!isShopeeFailedDeliveryCancelOrder(rows, wmsOrder)) {
        skippedUnshippedCancelCount += 1;
        continue;
      }

      const first = rows[0];
      const snap = buildOriginalOrderSnapshot(wmsOrder, orderNo, 'shopee');
      const itemsMap = new Map<string, ReturnExpectedItem>();
      let orderSubtotalSum = 0;

      for (const row of rows) {
        const skuRaw = row.skuVar || row.skuParent;
        const qtyNum = Number(row.returnedQty) > 0 ? Number(row.returnedQty) : Number(row.qty || 1);
        const priceNum = parseShopeeMoney(row.price);
        orderSubtotalSum += priceNum * Math.max(1, qtyNum);
        const item = buildReturnExpectedItem(
          skuRaw,
          row.productName,
          row.variasi,
          qtyNum,
          priceNum,
          productCatalog
        );
        const k = `${item.sku}::${item.variation_raw}`;
        const prev = itemsMap.get(k);
        if (prev) {
          prev.qty_return += item.qty_return;
        } else {
          itemsMap.set(k, item);
        }
      }

      const totalPay = parseShopeeMoney(first.totalPayment) || orderSubtotalSum;
      const tracking = first.trackingNo || wmsOrder?.tracking_no || '';
      const courier = first.courier || wmsOrder?.courier_name || '';

      const record: OnlineReturnCase = {
        id: `shopee_rts_${orderNo}`,
        case_type: 'failed_delivery',
        marketplace: 'shopee',
        return_no: `RTS-${orderNo}`,
        order_no: orderNo,
        wms_stage: 'menunggu_paket',
        marketplace_status: first.cancelStatus || first.orderStatus || 'Batal / Pengiriman Gagal',
        return_type: 'Pengiriman Gagal (RTS)',
        return_solution: 'Pengembalian Paket Gagal Kirim',
        return_reason: first.cancelReason || 'Pesanan batal setelah resi terbit / gagal kirim',
        buyer_return_note: '',
        return_shipping_status: first.cancelStatus || (tracking ? 'Paket Ber-Resi Batal / Menunggu Balik' : 'Pengiriman Gagal'),
        return_courier: courier,
        return_tracking_no: tracking,
        forward_courier: courier,
        forward_tracking_no: tracking,
        order_created_at: first.orderCreatedAt,
        return_requested_at: first.completedAt || first.orderCreatedAt,
        return_delivered_at: '',
        refund_completed_at: '',
        appeal_deadline: '',
        rejection_reason: '',
        seller_appeal_note: '',
        refund_amount: totalPay,
        order_total_amount: totalPay,
        compensation_amount: 0,
        fund_release_amount: 0,
        shipping_fee_forward: 0,
        shipping_fee_return: 0,
        payment_method: first.paymentMethod,
        buyer_username: first.buyerUsername || snap.buyer_username || '',
        recipient_name: first.recipientName || snap.recipient_name || first.buyerUsername,
        recipient_phone: first.phone || snap.recipient_phone || '',
        shipping_address: first.address || snap.shipping_address || '',
        city: first.city || snap.city || '',
        province: first.province || snap.province || '',
        return_items: Array.from(itemsMap.values()),
        original_order_snapshot: snap,
        physical_receipt_status: 'belum_diterima',
        received_at: '',
        received_by: '',
        receipt_note: '',
        qc_checked_at: '',
        qc_checker_name: '',
        qc_overall_result: '',
        qc_items: [],
        qc_follow_up: '',
        qc_notes: '',
        qc_photo_urls: [],
        unboxing_video_url: '',
        email_sent_at: '',
        email_sent_by: '',
        email_recipients: [],
        email_send_count: 0,
        internal_notes: '',
        history_logs: [],
        last_imported_at: nowIso,
        imported_by: '',
        created_at: nowIso,
        updated_at: nowIso,
      };
      record.wms_stage = computeEffectiveWmsStage(record);
      cases.push(record);
    }

    return {
      fileName,
      fileKind: 'shopee_cancelled',
      totalRows,
      skippedUnshippedCancelCount,
      cases,
    };
  }

  return {
    fileName,
    fileKind: 'unknown',
    totalRows: Math.max(0, matrix.length - 1),
    skippedUnshippedCancelCount: 0,
    cases: [],
  };
}

function readMatrixFromBuffer(bytes: Uint8Array, fileName: string): string[][] {
  const isZipOrOle =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);
  const isCsv = fileName.toLowerCase().endsWith('.csv') || !isZipOrOle;
  const wb = isCsv
    ? XLSX.read(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''), { type: 'string', raw: true })
    : XLSX.read(bytes, { type: 'array', raw: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  return XLSX.utils.sheet_to_json<string[]>(wb.Sheets[sheetName], {
    header: 1,
    defval: '',
    raw: false,
  });
}

export interface ParsedReturnBundle {
  fileNames: string[];
  marketplace: ReturnMarketplace | string;
  detectedTypes: string;
  totalRows: number;
  skippedUnshippedCancelCount: number;
  cases: OnlineReturnCase[];
}

export async function parseReturnUploadFiles(
  files: File[],
  productCatalog: ProductItem[] = [],
  existingOrdersMapArg?: Map<string, OnlineOrder>
): Promise<ParsedReturnBundle> {
  const extractedEntries: Array<{ name: string; bytes: Uint8Array }> = [];

  for (const file of files) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.zip')) {
      const zip = await JSZip.loadAsync(bytes);
      const entryNames = Object.keys(zip.files).filter((n) => {
        const entry = zip.files[n];
        if (!entry || entry.dir) return false;
        const ln = n.toLowerCase();
        return ln.endsWith('.xlsx') || ln.endsWith('.xls') || ln.endsWith('.csv');
      });
      for (const entryName of entryNames) {
        const content = await zip.files[entryName].async('uint8array');
        extractedEntries.push({ name: entryName, bytes: content });
      }
    } else {
      extractedEntries.push({ name: file.name, bytes });
    }
  }

  if (extractedEntries.length === 0) {
    throw new Error('Tidak ada file Excel/CSV yang terbaca di dalam unggahan.');
  }

  const matrices = extractedEntries.map((ent) => ({
    name: ent.name,
    matrix: readMatrixFromBuffer(ent.bytes, ent.name),
  }));

  // Kumpulkan seluruh No. Pesanan terlebih dahulu agar bisa lookup ke online_orders secara batch (hemat egress)
  const allOrderNos: string[] = [];
  for (const { matrix } of matrices) {
    if (!matrix.length) continue;
    const headersLower = (matrix[0] || []).map((h) => cleanCell(h).toLowerCase());
    const idxOrderNo = headersLower.findIndex((h) => h === 'no. pesanan');
    if (idxOrderNo >= 0) {
      for (let i = 1; i < matrix.length; i++) {
        const ono = cleanCodeCell(matrix[i]?.[idxOrderNo]);
        if (ono) allOrderNos.push(ono);
      }
    }
  }

  const ordersMap =
    existingOrdersMapArg ||
    (allOrderNos.length > 0
      ? await fetchOnlineOrdersByOrderNos(allOrderNos).catch(() => new Map<string, OnlineOrder>())
      : new Map<string, OnlineOrder>());

  const mergedById = new Map<string, OnlineReturnCase>();
  const detectedKindLabels = new Set<string>();
  let totalRows = 0;
  let skippedUnshippedCancelCount = 0;

  for (const { name, matrix } of matrices) {
    const parsed = parseSingleMatrixToReturnCases(matrix, name, productCatalog, ordersMap);
    if (parsed.fileKind === 'unknown') continue;
    totalRows += parsed.totalRows;
    skippedUnshippedCancelCount += parsed.skippedUnshippedCancelCount;
    if (parsed.fileKind === 'shopee_return_refund') {
      detectedKindLabels.add('Pengembalian Dana/Barang');
    } else if (parsed.fileKind === 'shopee_cancelled') {
      detectedKindLabels.add('Batal / Pengiriman Gagal');
    }
    for (const c of parsed.cases) {
      mergedById.set(c.id, c);
    }
  }

  if (detectedKindLabels.size === 0) {
    throw new Error(
      'Format file belum dikenali sebagai ekspor Pengembalian Dana atau Pembatalan Shopee.'
    );
  }

  return {
    fileNames: files.map((f) => f.name),
    marketplace: 'shopee',
    detectedTypes: Array.from(detectedKindLabels).join(' + '),
    totalRows,
    skippedUnshippedCancelCount,
    cases: Array.from(mergedById.values()),
  };
}

// =========================================================================
// IMPORT PREVIEW & PRESERVE PHYSICAL WAREHOUSE PROGRESS
// =========================================================================

export function buildOnlineReturnImportPreview(
  bundle: ParsedReturnBundle,
  existingCases: OnlineReturnCase[],
  options: { actor: string; nowIso?: string }
): OnlineReturnImportPreview {
  const nowIso = options.nowIso || new Date().toISOString();
  const actor = options.actor || 'Admin';
  const existingMap = new Map<string, OnlineReturnCase>();
  for (const c of existingCases) existingMap.set(c.id, c);

  const newlyDeliveredAlerts: ReturnImportPreviewEntry[] = [];
  const statusChanged: ReturnImportPreviewEntry[] = [];
  const newRefunds: ReturnImportPreviewEntry[] = [];
  const newFailedDeliveries: ReturnImportPreviewEntry[] = [];
  const cancelledReturns: ReturnImportPreviewEntry[] = [];
  const recordsToUpsert: OnlineReturnCase[] = [];
  let unchangedCount = 0;

  for (const incoming of bundle.cases) {
    const existing = existingMap.get(incoming.id);
    if (!existing) {
      const created: OnlineReturnCase = {
        ...incoming,
        imported_by: actor,
        last_imported_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
        history_logs: [
          {
            id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowIso,
            actor,
            action: 'Impor Awal',
            details: `Diimpor dari ${bundle.fileNames.join(', ')} (${incoming.marketplace_status || incoming.return_shipping_status})`,
          },
        ],
      };
      created.wms_stage = computeEffectiveWmsStage(created);
      recordsToUpsert.push(created);

      const entry: ReturnImportPreviewEntry = {
        id: created.id,
        case_type: created.case_type,
        return_no: created.return_no,
        order_no: created.order_no,
        recipient_name: created.recipient_name || created.buyer_username || '-',
        return_tracking_no: created.return_tracking_no || created.forward_tracking_no || '-',
        marketplace_status: created.marketplace_status,
        detail:
          created.wms_stage === 'terkirim_belum_diterima'
            ? '⚠️ Terkirim di kurir — cek fisik paket di gudang!'
            : created.wms_stage === 'dibatalkan'
              ? 'Riwayat pengajuan dibatalkan'
              : created.case_type === 'failed_delivery'
                ? `Pengiriman gagal (${created.return_tracking_no || 'tanpa resi'})`
                : `${created.return_solution || 'Pengembalian'} · ${created.return_shipping_status || created.marketplace_status}`,
        urgent: created.wms_stage === 'terkirim_belum_diterima',
        record: created,
      };

      if (created.wms_stage === 'terkirim_belum_diterima') {
        newlyDeliveredAlerts.push(entry);
      } else if (created.wms_stage === 'dibatalkan') {
        cancelledReturns.push(entry);
      } else if (created.case_type === 'failed_delivery') {
        newFailedDeliveries.push(entry);
      } else {
        newRefunds.push(entry);
      }
      continue;
    }

    // Merge update: wajib jaga seluruh progres fisik gudang, QC, dan email!
    const wasDelivered = isReturnShippingDeliveredToSeller(existing.return_shipping_status);
    const nowDelivered = isReturnShippingDeliveredToSeller(incoming.return_shipping_status);
    const statusDidChange =
      existing.marketplace_status !== incoming.marketplace_status ||
      existing.return_shipping_status !== incoming.return_shipping_status ||
      existing.return_tracking_no !== incoming.return_tracking_no ||
      existing.appeal_deadline !== incoming.appeal_deadline ||
      existing.refund_completed_at !== incoming.refund_completed_at;

    const refreshedSnap =
      incoming.original_order_snapshot && incoming.original_order_snapshot.found_in_wms
        ? incoming.original_order_snapshot
        : existing.original_order_snapshot;

    if (!statusDidChange && (!refreshedSnap?.found_in_wms || existing.original_order_snapshot?.found_in_wms)) {
      unchangedCount += 1;
      continue;
    }

    const prevLogs = Array.isArray(existing.history_logs) ? existing.history_logs : [];
    const nextLogs: ReturnHistoryLog[] = statusDidChange
      ? [
          ...prevLogs,
          {
            id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowIso,
            actor,
            action: 'Update Status Impor',
            details: `${existing.marketplace_status || '-'} → ${incoming.marketplace_status || '-'} (${incoming.return_shipping_status || '-'})`,
          },
        ]
      : prevLogs;

    const merged: OnlineReturnCase = {
      ...existing,
      marketplace_status: incoming.marketplace_status || existing.marketplace_status,
      return_type: incoming.return_type || existing.return_type,
      return_solution: incoming.return_solution || existing.return_solution,
      return_reason: incoming.return_reason || existing.return_reason,
      buyer_return_note: incoming.buyer_return_note || existing.buyer_return_note,
      return_shipping_status: incoming.return_shipping_status || existing.return_shipping_status,
      return_courier: incoming.return_courier || existing.return_courier,
      return_tracking_no: incoming.return_tracking_no || existing.return_tracking_no,
      forward_courier: incoming.forward_courier || existing.forward_courier,
      forward_tracking_no: incoming.forward_tracking_no || existing.forward_tracking_no,
      return_delivered_at: incoming.return_delivered_at || existing.return_delivered_at,
      refund_completed_at: incoming.refund_completed_at || existing.refund_completed_at,
      appeal_deadline: incoming.appeal_deadline || existing.appeal_deadline,
      rejection_reason: incoming.rejection_reason || existing.rejection_reason,
      seller_appeal_note: incoming.seller_appeal_note || existing.seller_appeal_note,
      refund_amount: incoming.refund_amount || existing.refund_amount,
      order_total_amount: incoming.order_total_amount || existing.order_total_amount,
      compensation_amount: incoming.compensation_amount || existing.compensation_amount,
      fund_release_amount: incoming.fund_release_amount || existing.fund_release_amount,
      recipient_name:
        refreshedSnap?.recipient_name || incoming.recipient_name || existing.recipient_name,
      recipient_phone:
        incoming.recipient_phone || refreshedSnap?.recipient_phone || existing.recipient_phone,
      shipping_address:
        incoming.shipping_address || refreshedSnap?.shipping_address || existing.shipping_address,
      original_order_snapshot: refreshedSnap,
      history_logs: nextLogs,
      last_imported_at: nowIso,
      imported_by: actor,
      updated_at: nowIso,
    };
    merged.wms_stage = computeEffectiveWmsStage(merged);
    recordsToUpsert.push(merged);

    const becameDeliveredUnreceived =
      !wasDelivered &&
      nowDelivered &&
      merged.physical_receipt_status === 'belum_diterima' &&
      merged.wms_stage !== 'dibatalkan';

    const entry: ReturnImportPreviewEntry = {
      id: merged.id,
      case_type: merged.case_type,
      return_no: merged.return_no,
      order_no: merged.order_no,
      recipient_name: merged.recipient_name || merged.buyer_username || '-',
      return_tracking_no: merged.return_tracking_no || merged.forward_tracking_no || '-',
      marketplace_status: merged.marketplace_status,
      detail: becameDeliveredUnreceived
        ? '⚠️ Baru berstatus Terkirim di kurir — paket belum diterima di gudang!'
        : `${existing.marketplace_status || '-'} → ${merged.marketplace_status || '-'}`,
      urgent: becameDeliveredUnreceived,
      record: merged,
    };

    if (becameDeliveredUnreceived) {
      newlyDeliveredAlerts.push(entry);
    } else if (
      isMarketplaceReturnCancelled(merged.marketplace_status) &&
      !isMarketplaceReturnCancelled(existing.marketplace_status)
    ) {
      cancelledReturns.push(entry);
    } else {
      statusChanged.push(entry);
    }
  }

  return {
    fileName: bundle.fileNames.join(' + '),
    marketplace: bundle.marketplace,
    detectedTypes: bundle.detectedTypes,
    totalRows: bundle.totalRows,
    skippedUnshippedCancelCount: bundle.skippedUnshippedCancelCount,
    summary: {
      newRefunds: newRefunds.length,
      newFailedDeliveries: newFailedDeliveries.length,
      newlyDeliveredAlerts: newlyDeliveredAlerts.length,
      statusChanged: statusChanged.length,
      cancelledReturns: cancelledReturns.length,
      unchangedCount,
      skippedUnshippedCancelCount: bundle.skippedUnshippedCancelCount,
    },
    newlyDeliveredAlerts,
    statusChanged,
    newRefunds,
    newFailedDeliveries,
    cancelledReturns,
    recordsToUpsert,
  };
}

// =========================================================================
// PERSISTENCE (SUPABASE B + WATERMARK + IDB + SYSTEM_DOCS FALLBACK)
// =========================================================================

async function writeIdbReturnsSnapshot(
  cases: OnlineReturnCase[],
  watermark: string,
  count?: number
): Promise<void> {
  try {
    await setLocalDbMeta(IDB_RETURNS_KEY, {
      cases,
      watermark,
      count: typeof count === 'number' ? count : cases.length,
      savedAt: Date.now(),
    });
  } catch {}
}

export async function fetchOnlineReturns(forceRefresh = false): Promise<{
  cases: OnlineReturnCase[];
  storageMode: 'table' | 'system_docs';
}> {
  if (!forceRefresh && returnsMemoryCache && Date.now() - returnsMemoryCache.ts < SWR_TTL_MS) {
    return { cases: returnsMemoryCache.cases, storageMode: returnsMemoryCache.storageMode };
  }
  if (!forceRefresh && inflightReturnsPromise) {
    return inflightReturnsPromise;
  }

  const run = async (): Promise<{
    cases: OnlineReturnCase[];
    storageMode: 'table' | 'system_docs';
  }> => {
    if (forceRefresh) {
      returnsTableModeKnown = null;
    }

    const idbSnap = await getLocalDbMeta<{
      cases: OnlineReturnCase[];
      watermark: string;
      count: number;
    }>(IDB_RETURNS_KEY).catch(() => null);

    if (returnsTableModeKnown !== 'system_docs') {
      try {
        const wm = await fetchReturnsWatermark();
        if (
          !forceRefresh &&
          idbSnap &&
          Array.isArray(idbSnap.cases) &&
          wm &&
          wm.totalCount === idbSnap.count &&
          wm.latestMarker === idbSnap.watermark
        ) {
          returnsTableModeKnown = 'table';
          returnsMemoryCache = {
            cases: idbSnap.cases,
            storageMode: 'table',
            watermark: wm.latestMarker,
            count: wm.totalCount,
            ts: Date.now(),
          };
          return { cases: idbSnap.cases, storageMode: 'table' };
        }

        const rows = await returnsSupabaseFetch<any[]>(
          'online_returns',
          'GET',
          null,
          `select=${RETURNS_SELECT_COLS}&order=updated_at.desc&limit=1500`
        );
        const list = (Array.isArray(rows) ? rows : []).map(normalizeReturnRowFromDb);
        const latestWm = wm?.latestMarker || list[0]?.updated_at || '';
        const totalCount = wm && wm.totalCount >= 0 ? wm.totalCount : list.length;

        returnsTableModeKnown = 'table';
        returnsMemoryCache = {
          cases: list,
          storageMode: 'table',
          watermark: latestWm,
          count: totalCount,
          ts: Date.now(),
        };
        await writeIdbReturnsSnapshot(list, latestWm, totalCount);
        return { cases: list, storageMode: 'table' };
      } catch (err) {
        if (!isMissingReturnsTableError(err)) {
          if (idbSnap?.cases) {
            return { cases: idbSnap.cases, storageMode: returnsTableModeKnown || 'table' };
          }
          throw err;
        }
        returnsTableModeKnown = 'system_docs';
      }
    }

    try {
      if (!forceRefresh && idbSnap?.cases) {
        const wm = await fetchSupabaseWatermark(
          'wms_system_docs',
          'updated_at',
          `section_id=eq.${encodeURIComponent(DOCS_SECTION_RETURNS)}`
        );
        if (wm && wm.latestMarker && wm.latestMarker === idbSnap.watermark) {
          returnsMemoryCache = {
            cases: idbSnap.cases,
            storageMode: 'system_docs',
            watermark: wm.latestMarker,
            count: idbSnap.cases.length,
            ts: Date.now(),
          };
          return { cases: idbSnap.cases, storageMode: 'system_docs' };
        }
      }

      const docs = await getSystemDocs(DOCS_SECTION_RETURNS, true);
      let list: OnlineReturnCase[] = [];
      let wm = '';
      if (docs.length > 0 && docs[0].content) {
        const parsed = JSON.parse(docs[0].content);
        if (Array.isArray(parsed)) {
          list = parsed.map(normalizeReturnRowFromDb);
        }
        wm = docs[0].updated_at || '';
      }
      returnsMemoryCache = {
        cases: list,
        storageMode: 'system_docs',
        watermark: wm,
        count: list.length,
        ts: Date.now(),
      };
      await writeIdbReturnsSnapshot(list, wm, list.length);
      return { cases: list, storageMode: 'system_docs' };
    } catch {
      if (idbSnap?.cases) {
        return { cases: idbSnap.cases, storageMode: 'system_docs' };
      }
      return { cases: [], storageMode: 'system_docs' };
    }
  };

  const promise = run().finally(() => {
    inflightReturnsPromise = null;
  });
  inflightReturnsPromise = promise;
  return promise;
}

export async function fetchOnlineReturnImportJobs(
  forceRefresh = false
): Promise<OnlineReturnImportJob[]> {
  if (!forceRefresh && returnJobsMemoryCache && Date.now() - returnJobsMemoryCache.ts < SWR_TTL_MS) {
    return returnJobsMemoryCache.jobs;
  }
  if (!forceRefresh && inflightReturnJobsPromise) {
    return inflightReturnJobsPromise;
  }

  const run = async (): Promise<OnlineReturnImportJob[]> => {
    if (returnsTableModeKnown !== 'system_docs') {
      try {
        const rows = await returnsSupabaseFetch<OnlineReturnImportJob[]>(
          'online_return_import_jobs',
          'GET',
          null,
          `select=${JOBS_SELECT_COLS}&order=created_at.desc&limit=40`
        );
        const list = Array.isArray(rows) ? rows : [];
        returnJobsMemoryCache = { jobs: list, ts: Date.now() };
        await setLocalDbMeta(IDB_RETURN_JOBS_KEY, list).catch(() => {});
        return list;
      } catch (err) {
        if (!isMissingReturnsTableError(err)) {
          const cached = await getLocalDbMeta<OnlineReturnImportJob[]>(IDB_RETURN_JOBS_KEY).catch(() => null);
          return cached || [];
        }
        returnsTableModeKnown = 'system_docs';
      }
    }

    try {
      const docs = await getSystemDocs(DOCS_SECTION_RETURN_JOBS, true);
      const list = docs[0]?.content ? (JSON.parse(docs[0].content) as OnlineReturnImportJob[]) : [];
      const clean = Array.isArray(list) ? list : [];
      returnJobsMemoryCache = { jobs: clean, ts: Date.now() };
      return clean;
    } catch {
      return [];
    }
  };

  const promise = run().finally(() => {
    inflightReturnJobsPromise = null;
  });
  inflightReturnJobsPromise = promise;
  return promise;
}

async function persistReturnsBatch(
  upsertList: OnlineReturnCase[],
  allMergedCases: OnlineReturnCase[],
  actor: string
): Promise<'table' | 'system_docs'> {
  const nowIso = new Date().toISOString();
  if (returnsTableModeKnown !== 'system_docs') {
    try {
      if (upsertList.length > 0) {
        const chunkSize = 80;
        for (let i = 0; i < upsertList.length; i += chunkSize) {
          const chunk = upsertList.slice(i, i + chunkSize).map(serializeOnlineReturnRow);
          await returnsSupabaseFetch('online_returns', 'POST', chunk, 'on_conflict=id', false);
        }
      }
      returnsTableModeKnown = 'table';
      returnsMemoryCache = {
        cases: allMergedCases,
        storageMode: 'table',
        watermark: nowIso,
        count: allMergedCases.length,
        ts: Date.now(),
      };
      await writeIdbReturnsSnapshot(allMergedCases, nowIso, allMergedCases.length);
      return 'table';
    } catch (err) {
      if (!isMissingReturnsTableError(err)) throw err;
      returnsTableModeKnown = 'system_docs';
    }
  }

  await saveSystemDoc({
    section_id: DOCS_SECTION_RETURNS,
    content: JSON.stringify(allMergedCases),
    updated_by: actor || 'Admin',
    updated_at: nowIso,
  });
  returnsMemoryCache = {
    cases: allMergedCases,
    storageMode: 'system_docs',
    watermark: nowIso,
    count: allMergedCases.length,
    ts: Date.now(),
  };
  await writeIdbReturnsSnapshot(allMergedCases, nowIso, allMergedCases.length);
  return 'system_docs';
}

async function persistReturnImportJob(job: OnlineReturnImportJob): Promise<void> {
  if (returnsTableModeKnown !== 'system_docs') {
    try {
      await returnsSupabaseFetch('online_return_import_jobs', 'POST', [job], 'on_conflict=id', false);
      returnJobsMemoryCache = null;
      return;
    } catch (err) {
      if (!isMissingReturnsTableError(err)) throw err;
      returnsTableModeKnown = 'system_docs';
    }
  }
  const prev = await fetchOnlineReturnImportJobs(true).catch(() => []);
  const next = [job, ...prev].slice(0, 40);
  await saveSystemDoc({
    section_id: DOCS_SECTION_RETURN_JOBS,
    content: JSON.stringify(next),
    updated_by: job.imported_by || 'Admin',
    updated_at: job.created_at,
  });
  returnJobsMemoryCache = { jobs: next, ts: Date.now() };
}

export async function commitOnlineReturnImportPreview(
  preview: OnlineReturnImportPreview,
  existingCases: OnlineReturnCase[],
  actor: string
): Promise<{
  cases: OnlineReturnCase[];
  job: OnlineReturnImportJob;
  storageMode: 'table' | 'system_docs';
}> {
  const mergedMap = new Map<string, OnlineReturnCase>();
  for (const c of existingCases) mergedMap.set(c.id, c);
  for (const c of preview.recordsToUpsert) mergedMap.set(c.id, c);

  const allMerged = Array.from(mergedMap.values()).sort((a, b) =>
    String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
  );

  const storageMode = await persistReturnsBatch(preview.recordsToUpsert, allMerged, actor);

  const job: OnlineReturnImportJob = {
    id: `ret_imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    marketplace: preview.marketplace,
    file_name: preview.fileName,
    detected_types: preview.detectedTypes,
    total_rows: preview.totalRows,
    summary: preview.summary,
    imported_by: actor || 'Admin',
    created_at: new Date().toISOString(),
  };
  await persistReturnImportJob(job);

  return { cases: allMerged, job, storageMode };
}

// =========================================================================
// WORKFLOW ACTIONS: PENERIMAAN FISIK, SENGKETA, QC UNBOXING, KOMPARASI, HAPUS
// =========================================================================

export async function saveSingleOnlineReturnCase(
  updatedCase: OnlineReturnCase,
  allCases: OnlineReturnCase[],
  actor: string
): Promise<OnlineReturnCase[]> {
  const nowIso = new Date().toISOString();
  const nextCase: OnlineReturnCase = {
    ...updatedCase,
    wms_stage: computeEffectiveWmsStage(updatedCase),
    updated_at: nowIso,
  };
  const exists = allCases.some((c) => c.id === nextCase.id);
  const nextAll = exists
    ? allCases.map((c) => (c.id === nextCase.id ? nextCase : c))
    : [nextCase, ...allCases];

  await persistReturnsBatch([nextCase], nextAll, actor);
  return nextAll;
}

export async function markReturnReceivedPhysically(
  targetCases: OnlineReturnCase[],
  allCases: OnlineReturnCase[],
  actor: string,
  note = ''
): Promise<OnlineReturnCase[]> {
  if (!targetCases.length) return allCases;
  const nowIso = new Date().toISOString();
  const changed: OnlineReturnCase[] = [];
  const targetSet = new Set(targetCases.map((c) => c.id));

  const nextAll = allCases.map((c) => {
    if (!targetSet.has(c.id)) return c;
    const prevLogs = Array.isArray(c.history_logs) ? c.history_logs : [];
    const next: OnlineReturnCase = {
      ...c,
      physical_receipt_status: 'diterima_fisik',
      received_at: c.received_at || nowIso,
      received_by: c.received_by || actor || 'Admin',
      receipt_note: note ? note : c.receipt_note,
      history_logs: [
        ...prevLogs,
        {
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          actor: actor || 'Admin',
          action: 'Paket Diterima Fisik',
          details: note || 'Paket pengembalian/gagal kirim diterima di gudang.',
        },
      ],
      updated_at: nowIso,
    };
    next.wms_stage = computeEffectiveWmsStage(next);
    changed.push(next);
    return next;
  });

  await persistReturnsBatch(changed, nextAll, actor);
  return nextAll;
}

export async function markReturnDisputeNotReceived(
  targetCase: OnlineReturnCase,
  allCases: OnlineReturnCase[],
  actor: string,
  note: string
): Promise<OnlineReturnCase[]> {
  const nowIso = new Date().toISOString();
  const prevLogs = Array.isArray(targetCase.history_logs) ? targetCase.history_logs : [];
  const cleanNote = String(note || '').trim() || 'Status kurir terkirim ke penjual, namun paket fisik belum diterima gudang.';
  const next: OnlineReturnCase = {
    ...targetCase,
    physical_receipt_status: 'sengketa_belum_terima',
    receipt_note: cleanNote,
    history_logs: [
      ...prevLogs,
      {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        actor: actor || 'Admin',
        action: 'Tandai Sengketa Belum Terima',
        details: cleanNote,
      },
    ],
    updated_at: nowIso,
  };
  next.wms_stage = computeEffectiveWmsStage(next);
  return saveSingleOnlineReturnCase(next, allCases, actor);
}

export interface SaveQcInspectionInput {
  qc_checker_name: string;
  qc_items: ReturnQcItemResult[];
  qc_follow_up: QcFollowUpAction;
  qc_notes: string;
  qc_photo_urls: string[];
  unboxing_video_url?: string;
  received_by?: string;
  received_at?: string;
}

export function computeQcOverallResult(
  qcItems: ReturnQcItemResult[]
): 'sesuai_baik' | 'bermasalah' {
  for (const it of qcItems) {
    if (it.match_status !== 'sesuai' || it.condition_status !== 'baik_layak_jual' || it.is_extra_unexpected) {
      return 'bermasalah';
    }
  }
  return 'sesuai_baik';
}

export async function saveReturnQcInspection(
  targetCase: OnlineReturnCase,
  qcData: SaveQcInspectionInput,
  allCases: OnlineReturnCase[],
  actor: string
): Promise<{ updatedCases: OnlineReturnCase[]; savedCase: OnlineReturnCase }> {
  const nowIso = new Date().toISOString();
  const overall = computeQcOverallResult(qcData.qc_items);
  const prevLogs = Array.isArray(targetCase.history_logs) ? targetCase.history_logs : [];

  const summaryIssues = qcData.qc_items
    .filter((it) => it.match_status !== 'sesuai' || it.condition_status !== 'baik_layak_jual' || it.is_extra_unexpected)
    .map((it) => `${it.expected_sku || 'Barang Tambahan'}: ${QC_MATCH_LABELS[it.match_status]} (${QC_CONDITION_LABELS[it.condition_status]})`);

  const next: OnlineReturnCase = {
    ...targetCase,
    physical_receipt_status: 'diterima_fisik',
    received_at: qcData.received_at || targetCase.received_at || nowIso,
    received_by: qcData.received_by || targetCase.received_by || actor || 'Admin',
    qc_checked_at: nowIso,
    qc_checker_name: qcData.qc_checker_name.trim() || actor || 'QC',
    qc_overall_result: overall,
    qc_items: qcData.qc_items,
    qc_follow_up: qcData.qc_follow_up,
    qc_notes: qcData.qc_notes.trim(),
    qc_photo_urls: qcData.qc_photo_urls,
    unboxing_video_url: String(qcData.unboxing_video_url || '').trim(),
    history_logs: [
      ...prevLogs,
      {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        actor: qcData.qc_checker_name.trim() || actor || 'QC',
        action: overall === 'sesuai_baik' ? 'Unboxing QC Sesuai & Baik' : 'Unboxing QC Bermasalah',
        details:
          summaryIssues.length > 0
            ? summaryIssues.join(' | ')
            : `Seluruh ${qcData.qc_items.length} item sesuai pesanan & kondisi baik.`,
      },
    ],
    updated_at: nowIso,
  };
  next.wms_stage = computeEffectiveWmsStage(next);

  const updatedCases = await saveSingleOnlineReturnCase(next, allCases, actor);
  const savedCase = updatedCases.find((c) => c.id === next.id) || next;
  return { updatedCases, savedCase };
}

export async function refreshReturnOrderComparison(
  targetCase: OnlineReturnCase,
  allCases: OnlineReturnCase[],
  actor: string
): Promise<{ updatedCases: OnlineReturnCase[]; savedCase: OnlineReturnCase }> {
  const map = await fetchOnlineOrdersByOrderNos([targetCase.order_no]);
  const wmsOrder = map.get(targetCase.order_no.trim().toUpperCase());
  const snap = buildOriginalOrderSnapshot(wmsOrder, targetCase.order_no, targetCase.marketplace);
  const nowIso = new Date().toISOString();
  const next: OnlineReturnCase = {
    ...targetCase,
    original_order_snapshot: snap,
    recipient_name: snap.recipient_name || targetCase.recipient_name,
    recipient_phone: targetCase.recipient_phone || snap.recipient_phone || '',
    shipping_address: targetCase.shipping_address || snap.shipping_address || '',
    updated_at: nowIso,
  };
  const updatedCases = await saveSingleOnlineReturnCase(next, allCases, actor);
  const savedCase = updatedCases.find((c) => c.id === next.id) || next;
  return { updatedCases, savedCase };
}

export async function createManualReturnCase(
  input: {
    case_type: ReturnCaseType;
    marketplace: ReturnMarketplace | string;
    order_no: string;
    return_no?: string;
    return_tracking_no?: string;
    forward_tracking_no?: string;
    return_courier?: string;
    recipient_name?: string;
    recipient_phone?: string;
    return_reason?: string;
    refund_amount?: number;
    items: ReturnExpectedItem[];
    matchedWmsOrder?: OnlineOrder | null;
    markReceivedNow?: boolean;
  },
  allCases: OnlineReturnCase[],
  actor: string
): Promise<{ updatedCases: OnlineReturnCase[]; createdCase: OnlineReturnCase }> {
  const nowIso = new Date().toISOString();
  const cleanOrderNo = String(input.order_no || '').trim();
  const cleanReturnNo =
    String(input.return_no || '').trim() ||
    `${input.case_type === 'failed_delivery' ? 'RTS' : 'RET'}-${cleanOrderNo}-${Date.now().toString().slice(-4)}`;
  const id = `${input.marketplace || 'lainnya'}_${input.case_type === 'failed_delivery' ? 'rts' : 'refund'}_${cleanReturnNo}`;
  const snap = buildOriginalOrderSnapshot(
    input.matchedWmsOrder || undefined,
    cleanOrderNo,
    input.marketplace
  );

  const created: OnlineReturnCase = {
    id,
    case_type: input.case_type,
    marketplace: input.marketplace || 'lainnya',
    return_no: cleanReturnNo,
    order_no: cleanOrderNo,
    wms_stage: 'menunggu_paket',
    marketplace_status:
      input.case_type === 'failed_delivery' ? 'Pengiriman Gagal (Manual)' : 'Pengembalian Dana (Manual)',
    return_type:
      input.case_type === 'failed_delivery'
        ? 'Pengiriman Gagal (RTS)'
        : snap.found_in_wms &&
            input.items.reduce((s, it) => s + it.qty_return, 0) < snap.total_qty
          ? 'Sebagian Pesanan'
          : 'Seluruh Pesanan',
    return_solution:
      input.case_type === 'failed_delivery'
        ? 'Pengembalian Paket Gagal Kirim'
        : 'Pengembalian Barang dan Dana',
    return_reason: String(input.return_reason || '').trim() || 'Input manual paket masuk',
    buyer_return_note: '',
    return_shipping_status: input.markReceivedNow ? 'Paket Diterima di Gudang' : 'Menunggu Pengembalian',
    return_courier: String(input.return_courier || snap.courier_name || '').trim(),
    return_tracking_no: String(input.return_tracking_no || '').trim(),
    forward_courier: snap.courier_name || String(input.return_courier || '').trim(),
    forward_tracking_no: String(input.forward_tracking_no || snap.tracking_no || '').trim(),
    order_created_at: snap.order_created_at || nowIso.slice(0, 16).replace('T', ' '),
    return_requested_at: nowIso.slice(0, 16).replace('T', ' '),
    return_delivered_at: input.markReceivedNow ? nowIso.slice(0, 16).replace('T', ' ') : '',
    refund_completed_at: '',
    appeal_deadline: '',
    rejection_reason: '',
    seller_appeal_note: '',
    refund_amount: Number(input.refund_amount) || 0,
    order_total_amount: 0,
    compensation_amount: 0,
    fund_release_amount: 0,
    shipping_fee_forward: 0,
    shipping_fee_return: 0,
    payment_method: '',
    buyer_username: snap.buyer_username || '',
    recipient_name: String(input.recipient_name || snap.recipient_name || '').trim(),
    recipient_phone: String(input.recipient_phone || snap.recipient_phone || '').trim(),
    shipping_address: snap.shipping_address || '',
    city: snap.city || '',
    province: snap.province || '',
    return_items: input.items,
    original_order_snapshot: snap,
    physical_receipt_status: input.markReceivedNow ? 'diterima_fisik' : 'belum_diterima',
    received_at: input.markReceivedNow ? nowIso : '',
    received_by: input.markReceivedNow ? actor || 'Admin' : '',
    receipt_note: input.markReceivedNow ? 'Dicatat & diterima manual oleh Admin' : '',
    qc_checked_at: '',
    qc_checker_name: '',
    qc_overall_result: '',
    qc_items: [],
    qc_follow_up: '',
    qc_notes: '',
    qc_photo_urls: [],
    unboxing_video_url: '',
    email_sent_at: '',
    email_sent_by: '',
    email_recipients: [],
    email_send_count: 0,
    internal_notes: '',
    history_logs: [
      {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        actor: actor || 'Admin',
        action: input.markReceivedNow ? 'Catat & Terima Paket Manual' : 'Input Kasus Manual',
        details: `Order ${cleanOrderNo} (${RETURN_MARKETPLACE_LABELS[input.marketplace] || input.marketplace})`,
      },
    ],
    last_imported_at: nowIso,
    imported_by: actor || 'Admin',
    created_at: nowIso,
    updated_at: nowIso,
  };
  created.wms_stage = computeEffectiveWmsStage(created);

  const updatedCases = await saveSingleOnlineReturnCase(created, allCases, actor);
  const createdCase = updatedCases.find((c) => c.id === created.id) || created;
  return { updatedCases, createdCase };
}

export async function deleteOnlineReturnCase(
  caseId: string,
  allCases: OnlineReturnCase[],
  actor: string
): Promise<OnlineReturnCase[]> {
  const nextAll = allCases.filter((c) => c.id !== caseId);
  if (returnsTableModeKnown !== 'system_docs') {
    try {
      await returnsSupabaseFetch('online_returns', 'DELETE', null, `id=eq.${encodeURIComponent(caseId)}`, false);
      const nowIso = new Date().toISOString();
      returnsMemoryCache = {
        cases: nextAll,
        storageMode: 'table',
        watermark: nowIso,
        count: nextAll.length,
        ts: Date.now(),
      };
      await writeIdbReturnsSnapshot(nextAll, nowIso, nextAll.length);
      return nextAll;
    } catch (err) {
      if (!isMissingReturnsTableError(err)) throw err;
      returnsTableModeKnown = 'system_docs';
    }
  }
  await persistReturnsBatch([], nextAll, actor);
  return nextAll;
}

// =========================================================================
// EMAIL SETTINGS & GAS HTML EMAIL REPORT SENDER
// =========================================================================

export async function fetchOnlineReturnEmailSettings(): Promise<OnlineReturnEmailSettings> {
  const resolusiSettings = await fetchPusatResolusiSettings().catch(() => null);
  const fallback: OnlineReturnEmailSettings = {
    recipient_emails: resolusiSettings?.recipient_emails || ['chocochips.warehouse2@gmail.com'],
    cc_emails: resolusiSettings?.cc_emails || [],
    from_name: 'Chocochips - Pusat Resolusi',
    gas_email_url: resolusiSettings?.gas_email_url || DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL,
  };

  try {
    const docs = await getSystemDocs(DOCS_SECTION_EMAIL_SETTINGS, false);
    if (docs[0]?.content) {
      const parsed = JSON.parse(docs[0].content);
      return {
        ...fallback,
        ...parsed,
        recipient_emails: Array.isArray(parsed.recipient_emails) && parsed.recipient_emails.length > 0
          ? parsed.recipient_emails
          : fallback.recipient_emails,
        cc_emails: Array.isArray(parsed.cc_emails) ? parsed.cc_emails : fallback.cc_emails,
        gas_email_url: parsed.gas_email_url || fallback.gas_email_url,
      };
    }
  } catch {}
  return fallback;
}

export async function saveOnlineReturnEmailSettings(
  settings: OnlineReturnEmailSettings,
  actor: string
): Promise<OnlineReturnEmailSettings> {
  const nowIso = new Date().toISOString();
  const payload: OnlineReturnEmailSettings = {
    ...settings,
    updated_at: nowIso,
    updated_by: actor || 'Admin',
  };
  await saveSystemDoc({
    section_id: DOCS_SECTION_EMAIL_SETTINGS,
    content: JSON.stringify(payload),
    updated_by: actor || 'Admin',
    updated_at: nowIso,
  });
  return payload;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRupiahText(n: number): string {
  const num = Number(n || 0);
  if (!Number.isFinite(num) || num === 0) return 'Rp 0';
  const sign = num < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(Math.round(num)).toLocaleString('id-ID')}`;
}

export function buildReturnReportDefaultSubject(cases: OnlineReturnCase[]): string {
  if (cases.length === 1) {
    const c = cases[0];
    const mpLabel = RETURN_MARKETPLACE_LABELS[c.marketplace] || c.marketplace;
    const typeLabel = c.case_type === 'failed_delivery' ? 'PENGIRIMAN GAGAL' : 'PENGEMBALIAN DANA';
    const flag =
      c.physical_receipt_status === 'sengketa_belum_terima'
        ? '[SENGKETA BELUM TERIMA]'
        : c.qc_overall_result === 'bermasalah'
          ? '[BERMASALAH - PERLU TINDAKAN]'
          : c.qc_overall_result === 'sesuai_baik'
            ? '[SESUAI & BAIK]'
            : '[LAPORAN]';
    return `[${typeLabel}] ${flag} #${c.order_no} (${mpLabel}) - ${c.recipient_name || c.buyer_username || '-'}`;
  }
  const problemCount = cases.filter(
    (c) => c.qc_overall_result === 'bermasalah' || c.physical_receipt_status === 'sengketa_belum_terima'
  ).length;
  return `[REKAP PENGEMBALIAN & GAGAL KIRIM] ${cases.length} Kasus (${problemCount} Bermasalah/Sengketa) — ${new Date().toLocaleDateString('id-ID')}`;
}

export function buildReturnReportEmailHtml(
  cases: OnlineReturnCase[],
  actor: string
): string {
  const single = cases.length === 1 ? cases[0] : null;
  const hasAnyProblem = cases.some(
    (c) => c.qc_overall_result === 'bermasalah' || c.physical_receipt_status === 'sengketa_belum_terima'
  );
  const headerBg = hasAnyProblem ? '#9f1239' : '#065f46';

  const sectionsHtml = cases
    .map((c, idx) => {
      const mpLabel = RETURN_MARKETPLACE_LABELS[c.marketplace] || c.marketplace;
      const snap = c.original_order_snapshot;
      const origQtyMap = new Map<string, number>();
      if (snap?.found_in_wms) {
        for (const oi of snap.items) {
          const k = String(oi.sku || '').toUpperCase();
          origQtyMap.set(k, (origQtyMap.get(k) || 0) + (Number(oi.qty) || 0));
        }
      }

      const qcRows =
        c.qc_items.length > 0
          ? c.qc_items
          : c.return_items.map((ri, rIdx) => ({
              id: `exp_${rIdx}`,
              expected_sku: ri.sku,
              expected_nama_produk: ri.nama_produk,
              expected_size: ri.size,
              expected_qty: ri.qty_return,
              received_qty: c.physical_receipt_status === 'sengketa_belum_terima' ? 0 : ri.qty_return,
              match_status: (c.physical_receipt_status === 'sengketa_belum_terima' ? 'qty_kurang' : 'sesuai') as QcMatchStatus,
              condition_status: (c.physical_receipt_status === 'sengketa_belum_terima' ? 'kosong_hilang' : 'baik_layak_jual') as QcConditionStatus,
              item_note: '',
            }));

      const tableRowsHtml = qcRows
        .map((qi, qIdx) => {
          const origQty = origQtyMap.get(String(qi.expected_sku || '').toUpperCase());
          const actualInfo =
            qi.match_status === 'salah_sku_produk' && qi.actual_sku
              ? `<div style="margin-top:3px;color:#b91c1c;font-size:11px;">Aktual diterima: <b>${escapeHtml(qi.actual_sku)}</b> — ${escapeHtml(qi.actual_nama_produk || '')} (${escapeHtml(qi.actual_size || '-')})</div>`
              : qi.match_status === 'bukan_produk_kami'
                ? `<div style="margin-top:3px;color:#b91c1c;font-size:11px;">Barang asing: <b>${escapeHtml(qi.foreign_item_desc || 'Bukan produk Chocochips')}</b></div>`
                : '';
          return `
            <tr>
              <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;">${qIdx + 1}</td>
              <td style="padding:7px 8px;border:1px solid #cbd5e1;font-family:monospace;font-weight:700;">${escapeHtml(qi.expected_sku || '-')}</td>
              <td style="padding:7px 8px;border:1px solid #cbd5e1;">
                ${escapeHtml(qi.expected_nama_produk || '-')} ${qi.expected_size && qi.expected_size !== '-' ? `(${escapeHtml(qi.expected_size)})` : ''}
                ${actualInfo}
                ${qi.item_note ? `<div style="font-size:11px;color:#475569;margin-top:2px;">Catatan: ${escapeHtml(qi.item_note)}</div>` : ''}
              </td>
              <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;">${origQty ?? '-'}</td>
              <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;font-weight:700;">${qi.expected_qty}</td>
              <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;font-weight:800;">${qi.received_qty}</td>
              <td style="padding:7px 8px;border:1px solid #cbd5e1;">${escapeHtml(QC_MATCH_LABELS[qi.match_status] || qi.match_status)}</td>
              <td style="padding:7px 8px;border:1px solid #cbd5e1;">${escapeHtml(QC_CONDITION_LABELS[qi.condition_status] || qi.condition_status)}</td>
            </tr>
          `;
        })
        .join('');

      const photoLinksHtml =
        c.qc_photo_urls.length > 0
          ? c.qc_photo_urls
              .map(
                (url, pIdx) =>
                  `<a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;margin-right:8px;color:#2563eb;font-weight:700;">Foto Bukti #${pIdx + 1}</a>`
              )
              .join(' ')
          : '<span style="color:#64748b;">Tidak ada lampiran foto</span>';

      const bannerColor =
        c.physical_receipt_status === 'sengketa_belum_terima' || c.qc_overall_result === 'bermasalah'
          ? { bg: '#fff1f2', border: '#f43f5e', text: '#9f1239', title: c.physical_receipt_status === 'sengketa_belum_terima' ? '🚨 SENGKETA: KURIR TERKIRIM NAMUN PAKET BELUM DITERIMA GUDANG' : '⚠️ HASIL UNBOXING QC BERMASALAH — PERLU TINDAKAN / BANDING' }
          : { bg: '#ecfdf5', border: '#10b981', text: '#065f46', title: '✅ PAKET DITERIMA & LOLOS PENGECEKAN QC' };

      return `
        <div style="border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin-bottom:18px;background:#ffffff;">
          <div style="background:${bannerColor.bg};border:1px solid ${bannerColor.border};color:${bannerColor.text};padding:10px 14px;border-radius:8px;font-weight:800;font-size:13px;margin-bottom:12px;">
            ${cases.length > 1 ? `#${idx + 1} · ` : ''}${bannerColor.title}
          </div>
          <table style="width:100%;font-size:12.5px;border-collapse:collapse;margin-bottom:12px;">
            <tr><td style="padding:4px 0;color:#64748b;width:36%;"><strong>Channel / Jenis:</strong></td><td>${escapeHtml(mpLabel)} — ${c.case_type === 'failed_delivery' ? 'Pengiriman Gagal (RTS)' : 'Pengembalian Dana/Barang'}</td></tr>
            <tr><td style="padding:4px 0;color:#64748b;"><strong>No. Pesanan & Pengembalian:</strong></td><td style="font-family:monospace;font-weight:700;">${escapeHtml(c.order_no)} / ${escapeHtml(c.return_no || '-')}</td></tr>
            <tr><td style="padding:4px 0;color:#64748b;"><strong>Resi Pengembalian / Awal:</strong></td><td style="font-family:monospace;">${escapeHtml(c.return_tracking_no || '-')} / ${escapeHtml(c.forward_tracking_no || '-')}</td></tr>
            <tr><td style="padding:4px 0;color:#64748b;"><strong>Customer:</strong></td><td>${escapeHtml(c.recipient_name || '-')} (@${escapeHtml(c.buyer_username || '-')}) ${c.recipient_phone ? `· ${escapeHtml(c.recipient_phone)}` : ''}</td></tr>
            <tr><td style="padding:4px 0;color:#64748b;"><strong>Status Marketplace & Kurir:</strong></td><td>${escapeHtml(c.marketplace_status || '-')} · ${escapeHtml(c.return_shipping_status || '-')}</td></tr>
            <tr><td style="padding:4px 0;color:#64748b;"><strong>Nilai Pengembalian / Batas Banding:</strong></td><td><strong>${formatRupiahText(c.refund_amount)}</strong>${c.appeal_deadline ? ` · Batas Banding: <strong style="color:#b91c1c;">${escapeHtml(c.appeal_deadline)}</strong>` : ''}</td></tr>
            <tr><td style="padding:4px 0;color:#64748b;"><strong>Diterima Fisik Gudang:</strong></td><td>${c.received_at ? `${new Date(c.received_at).toLocaleString('id-ID')} oleh ${escapeHtml(c.received_by || '-')}` : 'Belum diterima fisik'}</td></tr>
            <tr><td style="padding:4px 0;color:#64748b;"><strong>Dicek QC:</strong></td><td>${c.qc_checked_at ? `${new Date(c.qc_checked_at).toLocaleString('id-ID')} oleh <strong>${escapeHtml(c.qc_checker_name || '-')}</strong>` : 'Belum dicek QC'}</td></tr>
            ${c.qc_follow_up ? `<tr><td style="padding:4px 0;color:#64748b;"><strong>Rekomendasi Tindak Lanjut:</strong></td><td style="font-weight:800;color:#1e40af;">${escapeHtml(QC_FOLLOW_UP_LABELS[c.qc_follow_up] || c.qc_follow_up)}</td></tr>` : ''}
          </table>

          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:10px;">
            <thead>
              <tr style="background:#f1f5f9;color:#1e293b;">
                <th style="padding:7px 8px;border:1px solid #cbd5e1;">No</th>
                <th style="padding:7px 8px;border:1px solid #cbd5e1;text-align:left;">SKU</th>
                <th style="padding:7px 8px;border:1px solid #cbd5e1;text-align:left;">Nama Produk</th>
                <th style="padding:7px 8px;border:1px solid #cbd5e1;">Order Asli</th>
                <th style="padding:7px 8px;border:1px solid #cbd5e1;">Diajukan</th>
                <th style="padding:7px 8px;border:1px solid #cbd5e1;">Diterima QC</th>
                <th style="padding:7px 8px;border:1px solid #cbd5e1;text-align:left;">Kesesuaian</th>
                <th style="padding:7px 8px;border:1px solid #cbd5e1;text-align:left;">Kondisi</th>
              </tr>
            </thead>
            <tbody>${tableRowsHtml}</tbody>
          </table>

          ${c.qc_notes || c.receipt_note ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;padding:8px 10px;border-radius:6px;font-size:12px;margin-bottom:8px;"><strong>Catatan Gudang / QC:</strong> ${escapeHtml(c.qc_notes || c.receipt_note)}</div>` : ''}
          <div style="font-size:12px;"><strong>Lampiran Foto Bukti:</strong> ${photoLinksHtml}</div>
          ${c.unboxing_video_url ? `<div style="font-size:12px;margin-top:4px;"><strong>Video Unboxing:</strong> <a href="${escapeHtml(c.unboxing_video_url)}" target="_blank">${escapeHtml(c.unboxing_video_url)}</a></div>` : ''}
        </div>
      `;
    })
    .join('');

  return `
    <div style="max-width:740px;margin:0 auto;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#0f172a;">
      <div style="background:${headerBg};color:#ffffff;padding:20px 24px;text-align:center;">
        <div style="font-size:18px;font-weight:800;letter-spacing:1.5px;">CHOCOCHIPS — PUSAT RESOLUSI</div>
        <div style="font-size:13px;margin-top:6px;opacity:0.95;">
          ${single ? `Laporan Penerimaan & Hasil Cek QC (${single.case_type === 'failed_delivery' ? 'Pengiriman Gagal' : 'Pengembalian Dana'})` : `Laporan Rekap Penerimaan & QC (${cases.length} Kasus)`}
        </div>
        <div style="font-size:11.5px;margin-top:4px;opacity:0.85;">
          Dikirim oleh: ${escapeHtml(actor)} · ${new Date().toLocaleString('id-ID')}
        </div>
      </div>
      <div style="padding:20px;">
        ${sectionsHtml}
        <div style="text-align:center;font-size:11px;color:#64748b;padding-top:8px;border-top:1px dashed #cbd5e1;">
          Email laporan otomatis dari WMS Inventory Chocochips — Modul Pengembalian Dana & Pengiriman Gagal.
        </div>
      </div>
    </div>
  `;
}

export async function sendOnlineReturnReportEmail(
  targetCases: OnlineReturnCase[],
  allCases: OnlineReturnCase[],
  options: {
    to: string[];
    cc?: string[];
    subject?: string;
    actor: string;
    fromName?: string;
    gasEmailUrl?: string;
  }
): Promise<{ sent: boolean; message: string; updatedCases: OnlineReturnCase[] }> {
  if (!targetCases.length) {
    return { sent: false, message: 'Tidak ada kasus yang dipilih untuk dikirim.', updatedCases: allCases };
  }
  const cleanTo = options.to.map((e) => e.trim()).filter((e) => e.includes('@'));
  if (cleanTo.length === 0) {
    return { sent: false, message: 'Masukkan minimal 1 alamat email penerima yang valid.', updatedCases: allCases };
  }
  const cleanCc = (options.cc || []).map((e) => e.trim()).filter((e) => e.includes('@'));
  const settings = await fetchOnlineReturnEmailSettings();
  const endpoint = (options.gasEmailUrl || settings.gas_email_url || DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL).trim();
  const subject = (options.subject || '').trim() || buildReturnReportDefaultSubject(targetCases);
  const htmlBody = buildReturnReportEmailHtml(targetCases, options.actor || 'Admin');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'sendEmail',
      to: cleanTo.join(','),
      cc: cleanCc.join(','),
      subject,
      htmlBody,
      fromName: options.fromName || settings.from_name || 'Chocochips - Pusat Resolusi',
    }),
  });

  if (!res.ok) {
    return { sent: false, message: `Gagal menghubungi server email (HTTP ${res.status})`, updatedCases: allCases };
  }
  const json = await res.json().catch(() => null);
  if (json && json.success === false) {
    return { sent: false, message: json.error || 'Server email menolak pengiriman.', updatedCases: allCases };
  }

  const nowIso = new Date().toISOString();
  const targetSet = new Set(targetCases.map((c) => c.id));
  const changed: OnlineReturnCase[] = [];

  const nextAll = allCases.map((c) => {
    if (!targetSet.has(c.id)) return c;
    const prevLogs = Array.isArray(c.history_logs) ? c.history_logs : [];
    const next: OnlineReturnCase = {
      ...c,
      email_sent_at: nowIso,
      email_sent_by: options.actor || 'Admin',
      email_recipients: cleanTo,
      email_send_count: (Number(c.email_send_count) || 0) + 1,
      history_logs: [
        ...prevLogs,
        {
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          actor: options.actor || 'Admin',
          action: 'Kirim Email Laporan',
          details: `Terkirim ke ${cleanTo.join(', ')}${cleanCc.length ? ` (CC: ${cleanCc.join(', ')})` : ''}`,
        },
      ],
      updated_at: nowIso,
    };
    next.wms_stage = computeEffectiveWmsStage(next);
    changed.push(next);
    return next;
  });

  await persistReturnsBatch(changed, nextAll, options.actor);
  return {
    sent: true,
    message: `Email laporan berhasil dikirim ke ${cleanTo.join(', ')}`,
    updatedCases: nextAll,
  };
}
