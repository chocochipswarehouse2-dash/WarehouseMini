import * as XLSX from 'xlsx';
import { ProductItem, PickingListItem } from '../types';
import {
  supabaseFetch,
  fetchSupabaseWatermark,
  getSystemDocs,
  saveSystemDoc,
  fetchStockForSkus,
  createPickingSuratJalanSupabase,
  getAreaFromLokasi,
  getPickingPriority,
} from './supabase';
import {
  sendFonnteMessage,
  getFonnteConfig,
  DEFAULT_ONLINE_PICKING_WA_GROUP,
  DEFAULT_BLOK_F_PICKING_WA_GROUP,
} from './whatsapp';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import { lookupProductBySku, getGlobalProductCatalogMap } from '../utils/productLookup';
import { partialSearchMatch } from '../utils/sortUtils';
import { formatWaPickingBatchMessage } from '../utils/waPickingFormatter';
import {
  getAllStoreStocksForSku,
  registerCustomStoreCodeAliases,
  BUILTIN_STORE_CODE_ALIASES,
} from '../utils/storePullRequestUtils';
import { getCachedHandoverList } from './pengirimanPaket';
import {
  expandBatchIdsWithBlokF,
  getParentBatchSjCode,
  getBlokFSjCode,
  isBlokFSjCode,
  isKosongOrEmptyLocation,
  fetchActivePickingReservationsForSkus,
  allocateBlocksByZoneWithReservations,
  fetchPickingLogAuditForPickingRows,
  fetchPickingObstacleResolutionsMap,
  recordChannelStockSyncTimestamp,
  autoClosePickingTasksForBatches,
  type PickingZoneType,
  type ZoneAllocatedPickingItem,
  type OverPickAlertEntry,
  type WrongSkuAlertEntry,
  type PickingLogAuditResult,
  type PickingObstacleResolutionsMap,
} from './pickingZoneAndAuditService';
import {
  fetchLockedPickingLocationsForSjs,
  type ReprintLocationMode,
} from './stockReservationService';
import { reconcilePendingPickingWithWaLogs } from './pickingSync';
import {
  applyPromoFreegiftRulesToOrders,
  type PromoGiftPreviewEntry,
} from '../utils/promoFreegiftUtils';
import { sortLocationsByChannelStrategy } from '../utils/pickingAllocationEngine';
import { recordActivity } from './activityLogService';

function getOnlineStageLabelForLog(st?: string | null): string {
  switch (String(st || '').toLowerCase()) {
    case 'new': return 'Baru';
    case 'preorder': return 'Pre-order';
    case 'processing': return 'Diproses';
    case 'packed': return 'Packing';
    case 'ready_pickup': return 'Menunggu Pickup';
    case 'handed_over': return 'Selesai';
    case 'cancelled': return 'Dibatalkan';
    case 'returned': return 'Pengembalian';
    case 'hold': return 'Ditahan';
    case 'pending': return 'Pending';
    case 'check': return 'Perlu Cek';
    default: return String(st || '-');
  }
}

export type OnlineMarketplace =
  | 'shopee'
  | 'tiktok'
  | 'website'
  | 'woocommerce'
  | 'lazada'
  | string;

export const ALL_ONLINE_REPORT_MARKETPLACES: OnlineMarketplace[] = [
  'shopee',
  'tiktok',
  'website',
  'woocommerce',
  'lazada',
];

export function getMarketplaceLabel(mp: OnlineMarketplace): string {
  if (mp === 'tiktok') return 'TikTok/Tokopedia';
  if (mp === 'website') return 'Website';
  if (mp === 'woocommerce') return 'WooCommerce';
  if (mp === 'lazada') return 'Lazada';
  return 'Shopee';
}

export function getMarketplaceBatchPrefix(mp: OnlineMarketplace): string {
  if (mp === 'tiktok') return 'TTK';
  if (mp === 'website') return 'WEB';
  if (mp === 'woocommerce') return 'WOO';
  if (mp === 'lazada') return 'LZD';
  return 'SHP';
}

// Alur baku 5 tahap lintas marketplace (Website, WooCommerce, Shopee, TikTok):
// 1. Import (Perlu Dikirim)          -> Siap Diproses ('new' / 'preorder')
// 2. Proses Batch (Picking + Ceklis) -> Sedang Diproses ('processing')
// 3. Scan Packing CCTV (Sesuai)      -> Menunggu Pickup/Drop ('ready_pickup')
// 4. Scan Serah Terima Kurir         -> Selesai / Diserahkan ('handed_over')
// DILARANG melompati tahap 'Sedang Diproses' -> 'Menunggu Pickup/Drop' hanya karena resi terbit / kurir Instan.

export function buildCachedHandedOverResiSet(): Set<string> {
  const resiSet = new Set<string>();
  try {
    const manifests = getCachedHandoverList();
    for (const m of manifests) {
      for (const r of m.resi_list || []) {
        const clean = String(r || '').trim().toUpperCase();
        if (clean) resiSet.add(clean);
      }
    }
  } catch {}
  return resiSet;
}

function isShippedOrDeliveredStatus(st: NormalizedMarketplaceStatus): boolean {
  return st === 'sedang_dikirim' || st === 'telah_dikirim' || st === 'selesai';
}

function hasValidTimestampText(val: string): boolean {
  const cleaned = String(val || '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '/') return false;
  const digits = cleaned.replace(/\D/g, '');
  return digits.length >= 4;
}
export type CourierGroup = 'INSTAN' | 'SAMEDAY' | 'JNE' | 'SPX_STANDARD' | 'LAINNYA';
export type ServiceTier = 'instan' | 'sameday' | 'reguler';
export type OnlineWmsStatus =
  | 'new'
  | 'preorder'
  | 'processing'
  | 'packed'
  | 'ready_pickup'
  | 'pending'
  | 'handed_over'
  | 'hold'
  | 'check'
  | 'cancelled'
  | 'returned';

export type ShopeeImportMode = 'perlu_dikirim' | 'semua_audit';

export type NormalizedMarketplaceStatus =
  | 'perlu_dikirim'
  | 'batal'
  | 'pengembalian'
  | 'sedang_dikirim'
  | 'telah_dikirim'
  | 'selesai'
  | 'belum_bayar'
  | 'lainnya';

export interface OrderFinancialSummary {
  payment_method: string;
  subtotal_products: number;
  total_discount: number;
  seller_discount: number;
  shopee_discount: number;
  voucher_seller: number;
  voucher_shopee: number;
  coin_discount: number;
  credit_card_discount: number;
  shipping_paid_by_buyer: number;
  shipping_discount_est: number;
  total_payment: number;
  total_weight: string;
}

export interface OnlineOrderItem {
  sku: string;
  sku_raw: string;
  nama_produk: string;
  size: string;
  variation_raw: string;
  qty: number;
  item_type: 'sale' | 'gift' | 'packaging';
  check_mode: 'scan' | 'manual_check';
  is_master_mapped: boolean;
  lokasi?: string;
  qty_picked?: number;
  qty_packed?: number;
  original_price?: number;
  discounted_price?: number;
  subtotal?: number;
  seller_discount?: number;
  shopee_discount?: number;
  order_financials?: OrderFinancialSummary;
  promo_gift_id?: string;
  promo_gift_name?: string;
}

export interface ManualEditLog {
  timestamp: string;
  actor: string;
  reason: string;
  field?: 'items' | 'tracking_no' | string;
  old_value?: string;
  new_value?: string;
  old_items?: OnlineOrderItem[];
  new_items?: OnlineOrderItem[];
}

export function getLatestResiChange(
  order: OnlineOrder
): { oldValue: string; newValue: string; editedAt: string } | null {
  const logs = Array.isArray(order.manual_edit_logs) ? order.manual_edit_logs : [];
  for (let i = logs.length - 1; i >= 0; i--) {
    const entry = logs[i];
    if (
      entry &&
      entry.field === 'tracking_no' &&
      entry.old_value &&
      entry.new_value &&
      entry.old_value !== entry.new_value
    ) {
      return {
        oldValue: entry.old_value,
        newValue: entry.new_value,
        editedAt: entry.timestamp || '',
      };
    }
  }
  return null;
}

export interface OnlineOrder {
  id: string;
  marketplace: 'shopee' | string;
  order_source: string;
  order_no: string;
  tracking_no: string;
  courier_raw: string;
  courier_name: string;
  courier_group: CourierGroup;
  service_tier: ServiceTier;
  marketplace_status: string;
  wms_status: OnlineWmsStatus;
  order_created_at: string;
  paid_at: string;
  ship_by_deadline: string;
  shipping_arranged_at: string;
  is_preorder: boolean;
  preorder_reason: string;
  has_resi_on_first_import: boolean;
  urgent_resi_alert: boolean;
  is_manual_edited: boolean;
  manual_edit_logs: ManualEditLog[];
  hold_reason: string;
  hold_detected_stage: string;
  check_reason: string;
  cancel_reason: string;
  pending_reason?: string;
  pending_at?: string;
  pending_by?: string;
  daily_seq_date: string;
  daily_seq_no: number | null;
  batch_id: string;
  basket_code: string;
  buyer_username: string;
  recipient_name: string;
  recipient_phone: string;
  shipping_address: string;
  city: string;
  province: string;
  buyer_note: string;
  seller_note: string;
  items: OnlineOrderItem[];
  last_import_mode: ShopeeImportMode | string;
  last_imported_at: string;
  imported_by: string;
  created_at: string;
  updated_at: string;
}

export interface OnlineImportSummary {
  newOrders: number;
  preorderOrders: number;
  resiUpdated: number;
  holdFromCancel: number;
  cancelledDirect: number;
  returnedOrders: number;
  statusProgressed: number;
  flaggedCheck: number;
  skipped: number;
  ignoredNonActive: number;
  unmappedSkuCount: number;
  urgentResiCount: number;
  promoGiftOrders?: number;
  promoGiftOutOfStock?: number;
}

export interface OnlineImportJob {
  id: string;
  marketplace: string;
  import_mode: ShopeeImportMode | string;
  file_name: string;
  total_rows: number;
  total_orders: number;
  summary: OnlineImportSummary;
  imported_by: string;
  created_at: string;
}

export interface SpecialItemRule {
  code: string;
  label: string;
  itemType: 'gift' | 'packaging';
  checkMode: 'scan' | 'manual_check';
}

export type PromoFreegiftChannel = 'website' | 'woocommerce';

export interface PromoFreegiftRule {
  id: string;
  name: string;
  enabled: boolean;
  channels: PromoFreegiftChannel[];
  startDate: string; // YYYY-MM-DD (inklusif, WIB)
  endDate: string;   // YYYY-MM-DD (inklusif, WIB)
  minPurchaseAmount: number;
  isMultiple: boolean;
  applyToAllProducts?: boolean; // true = semua produk (item_type === 'sale'), false/undefined = hanya eligibleSkus
  eligibleSkus: string[];
  giftSkus: string[];
}

export interface ImportTemplateConfig {
  id: string;
  marketplace: string;
  name: string;
  sheetName: string;
  signatureColumns: string[];
  columnMap: Record<string, string>;
}

export interface OnlineFulfilmentSetup {
  courierGroupOrder: CourierGroup[];
  closingHour: string;
  preorderThresholdDays: number;
  preorderSkus: string[];
  autoProcessPreorder: boolean;
  storePriority: string[];
  storeCodeAliases?: Record<string, string>;
  maxStoresShown: number;
  minStoreStock: number;
  specialItems: SpecialItemRule[];
  promoFreegiftRules?: PromoFreegiftRule[];
  importStaleness: {
    regulerWarnMin: number;
    regulerBlockMin: number;
    instantWarnMin: number;
    instantBlockMin: number;
  };
  waAlertPhones: string[];
  onlineWaGroupTarget?: string;
  blokFWaGroupTarget?: string;
  templates: ImportTemplateConfig[];
  wooDefaultCourier?: string;
  updated_at?: string;
}

export interface ParsedShopeeOrder {
  order_no: string;
  order_source?: string;
  marketplace_status: string;
  normalized_status: NormalizedMarketplaceStatus;
  cancel_reason: string;
  tracking_no: string;
  courier_raw: string;
  courier_name: string;
  courier_group: CourierGroup;
  service_tier: ServiceTier;
  order_created_at: string;
  paid_at: string;
  ship_by_deadline: string;
  shipping_arranged_at: string;
  buyer_username: string;
  recipient_name: string;
  recipient_phone: string;
  shipping_address: string;
  city: string;
  province: string;
  buyer_note: string;
  seller_note: string;
  items: OnlineOrderItem[];
  is_preorder: boolean;
  preorder_reason: string;
}

export interface ParsedShopeeWorkbookResult {
  marketplace: OnlineMarketplace;
  sheetName: string;
  detectedMode: ShopeeImportMode;
  totalRows: number;
  orders: ParsedShopeeOrder[];
  hasCancelReasonColumn: boolean;
}

/**
 * Menggabungkan beberapa hasil parse file spreadsheet (mis. dari arsip .zip/.rar atau multi-file upload)
 * menjadi satu ParsedShopeeWorkbookResult terdeduplikasi berdasarkan `order_no`.
 */
export function mergeParsedOnlineWorkbooks(
  results: ParsedShopeeWorkbookResult[]
): ParsedShopeeWorkbookResult {
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error('Tidak ada file pesanan yang valid untuk digabungkan.');
  }
  if (results.length === 1) return results[0];

  const orderMap = new Map<string, ParsedShopeeOrder>();
  let totalRows = 0;
  let hasCancelReasonColumn = false;
  const sheetNames: string[] = [];
  const modes = new Set<ShopeeImportMode>();

  for (const res of results) {
    totalRows += Number(res.totalRows) || 0;
    if (res.hasCancelReasonColumn) hasCancelReasonColumn = true;
    if (res.sheetName && !sheetNames.includes(res.sheetName)) sheetNames.push(res.sheetName);
    if (res.detectedMode) modes.add(res.detectedMode);

    for (const ord of res.orders || []) {
      const key = String(ord.order_no || '').trim().toUpperCase();
      if (!key) continue;
      const prev = orderMap.get(key);
      if (!prev) {
        orderMap.set(key, ord);
      } else {
        // Prioritaskan data lebih lengkap (status terminal / resi / alamat terisi)
        const prevTerm =
          prev.normalized_status === 'batal' ||
          prev.normalized_status === 'selesai' ||
          prev.normalized_status === 'telah_dikirim' ||
          prev.normalized_status === 'pengembalian';
        const nextTerm =
          ord.normalized_status === 'batal' ||
          ord.normalized_status === 'selesai' ||
          ord.normalized_status === 'telah_dikirim' ||
          ord.normalized_status === 'pengembalian';
        const merged: ParsedShopeeOrder = {
          ...(nextTerm && !prevTerm ? ord : prev),
          tracking_no: ord.tracking_no || prev.tracking_no,
          recipient_name: ord.recipient_name || prev.recipient_name,
          recipient_phone: ord.recipient_phone || prev.recipient_phone,
          shipping_address: ord.shipping_address || prev.shipping_address,
          city: ord.city || prev.city,
          province: ord.province || prev.province,
          cancel_reason: ord.cancel_reason || prev.cancel_reason,
          items: (ord.items?.length || 0) >= (prev.items?.length || 0) ? ord.items : prev.items,
        };
        orderMap.set(key, merged);
      }
    }
  }

  let detectedMode: ShopeeImportMode = results[0].detectedMode;
  if (modes.has('semua_audit') || modes.size > 1) {
    detectedMode = 'semua_audit';
  }

  return {
    marketplace: results[0].marketplace,
    sheetName: sheetNames.slice(0, 3).join(', ') + (sheetNames.length > 3 ? ` +${sheetNames.length - 3}` : ''),
    detectedMode,
    totalRows,
    orders: Array.from(orderMap.values()),
    hasCancelReasonColumn,
  };
}

export interface PreviewOrderDiffItem {
  order_no: string;
  recipient_name: string;
  courier_name: string;
  courier_group: CourierGroup;
  tracking_no: string;
  detail: string;
  urgent?: boolean;
  order: OnlineOrder;
}

export interface OnlineImportPreview {
  fileName: string;
  marketplace: OnlineMarketplace;
  detectedMode: ShopeeImportMode;
  totalRows: number;
  totalOrdersInFile: number;
  summary: OnlineImportSummary;
  newOrders: PreviewOrderDiffItem[];
  preorderOrders: PreviewOrderDiffItem[];
  resiUpdated: PreviewOrderDiffItem[];
  holdFromCancel: PreviewOrderDiffItem[];
  cancelledDirect: PreviewOrderDiffItem[];
  returnedOrders: PreviewOrderDiffItem[];
  statusProgressed: PreviewOrderDiffItem[];
  flaggedCheck: PreviewOrderDiffItem[];
  skippedOrders?: PreviewOrderDiffItem[];
  unmappedSkus: Array<{ sku: string; productName: string; order_no: string }>;
  ordersToUpsert: OnlineOrder[];
  promoGiftApplied?: PromoGiftPreviewEntry[];
}

export const COURIER_GROUP_LABELS: Record<CourierGroup, string> = {
  INSTAN: 'Instan',
  SAMEDAY: 'Same Day',
  JNE: 'JNE',
  SPX_STANDARD: 'SPX Standard',
  LAINNYA: 'Lainnya',
};

export const DEFAULT_ONLINE_FULFILMENT_SETUP: OnlineFulfilmentSetup = {
  courierGroupOrder: ['INSTAN', 'SAMEDAY', 'JNE', 'SPX_STANDARD', 'LAINNYA'],
  closingHour: '19:00',
  preorderThresholdDays: 5,
  preorderSkus: [],
  autoProcessPreorder: false,
  storePriority: ['BTS', 'PIK', 'KLP'],
  storeCodeAliases: { PANAKKUKANG_MALL_MAKASSAR: 'PNK' },
  maxStoresShown: 3,
  minStoreStock: 1,
  specialItems: [
    { code: 'freeleatherwallet', label: 'Free Leather Wallet', itemType: 'gift', checkMode: 'manual_check' },
    { code: 'bagkecil', label: 'Paper Bag Kecil', itemType: 'packaging', checkMode: 'manual_check' },
    { code: 'BAGBESAR', label: 'Paper Bag Besar', itemType: 'packaging', checkMode: 'manual_check' },
    { code: 'bubblewrap', label: 'Bubble Wrap', itemType: 'packaging', checkMode: 'manual_check' },
  ],
  promoFreegiftRules: [],
  importStaleness: {
    regulerWarnMin: 60,
    regulerBlockMin: 180,
    instantWarnMin: 30,
    instantBlockMin: 60,
  },
  waAlertPhones: [],
  onlineWaGroupTarget: DEFAULT_ONLINE_PICKING_WA_GROUP,
  blokFWaGroupTarget: DEFAULT_BLOK_F_PICKING_WA_GROUP,
  wooDefaultCourier: 'JNE REG',
  templates: [
    {
      id: 'shopee_default_v1',
      marketplace: 'shopee',
      name: 'Shopee Export (Perlu Dikirim & Semua)',
      sheetName: 'orders',
      signatureColumns: ['No. Pesanan', 'Opsi Pengiriman', 'Nomor Referensi SKU'],
      columnMap: {
        order_no: 'No. Pesanan',
        status: 'Status Pesanan',
        cancel_return_status: 'Status Pembatalan/ Pengembalian',
        cancel_reason: 'Alasan Pembatalan',
        returned_qty: 'Returned quantity',
        tracking_no: 'No. Resi',
        courier: 'Opsi Pengiriman',
        deadline: 'Pesanan Harus Dikirimkan Sebelum (Menghindari keterlambatan)',
        shipping_arranged_at: 'Waktu Pengiriman Diatur',
        created_at: 'Waktu Pesanan Dibuat',
        paid_at: 'Waktu Pembayaran Dilakukan',
        sku: 'Nomor Referensi SKU',
        sku_parent: 'SKU Induk',
        product_name: 'Nama Produk',
        variation: 'Nama Variasi',
        qty: 'Jumlah',
        buyer_note: 'Catatan dari Pembeli',
        seller_note: 'Catatan',
        buyer_username: 'Username (Pembeli)',
        recipient_name: 'Nama Penerima',
        recipient_phone: 'No. Telepon',
        address: 'Alamat Pengiriman',
        city: 'Kota/Kabupaten',
        province: 'Provinsi',
      },
    },
  ],
};

// =========================================================================
// CACHE & EGRESS CONSTANTS
// =========================================================================
const ORDERS_SELECT_COLS =
  'id,marketplace,order_source,order_no,tracking_no,courier_raw,courier_name,courier_group,service_tier,marketplace_status,wms_status,order_created_at,paid_at,ship_by_deadline,shipping_arranged_at,is_preorder,preorder_reason,has_resi_on_first_import,urgent_resi_alert,is_manual_edited,manual_edit_logs,hold_reason,hold_detected_stage,check_reason,cancel_reason,pending_reason,pending_at,pending_by,daily_seq_date,daily_seq_no,batch_id,basket_code,buyer_username,recipient_name,recipient_phone,shipping_address,city,province,buyer_note,seller_note,items,last_import_mode,last_imported_at,imported_by,created_at,updated_at';
const CUTOFF_REPORT_SELECT_COLS =
  'id,marketplace,order_source,order_no,tracking_no,courier_name,courier_group,service_tier,marketplace_status,wms_status,order_created_at,paid_at,ship_by_deadline,shipping_arranged_at,daily_seq_date,daily_seq_no,batch_id,buyer_username,recipient_name,recipient_phone,city,items,last_imported_at,imported_by,created_at,updated_at';
const JOBS_SELECT_COLS =
  'id,marketplace,import_mode,file_name,total_rows,total_orders,summary,imported_by,created_at';

const DOCS_SECTION_ORDERS = 'wms_online_orders_v1';
const DOCS_SECTION_IMPORT_JOBS = 'wms_online_import_jobs_v1';
const DOCS_SECTION_SETUP = 'wms_online_fulfilment_setup_v1';

const IDB_ORDERS_KEY = 'wms_online_orders_b_idb_v2';
const IDB_JOBS_KEY = 'wms_online_import_jobs_b_idb_v2';
const IDB_SETUP_KEY = 'wms_online_fulfilment_setup_b_idb_v2';

// =========================================================================
// DUAL-CLIENT SUPABASE B (KHUSUS FULFILMENT PESANAN ONLINE)
// =========================================================================
const DEFAULT_FULFILMENT_SUPABASE_URL = 'https://vxongwtxmhjixhzeoidp.supabase.co';
const DEFAULT_FULFILMENT_SUPABASE_KEY = 'sb_publishable_XFvjJipUzyi0EuM_tDTTsg_ll7TJ7rA';

export function getFulfilmentSupabaseConfig(): { url: string; key: string } {
  const envUrl = String((import.meta as any)?.env?.VITE_FULFILMENT_SUPABASE_URL || '').trim();
  const envKey = String((import.meta as any)?.env?.VITE_FULFILMENT_SUPABASE_ANON_KEY || '').trim();
  return {
    url: (envUrl || DEFAULT_FULFILMENT_SUPABASE_URL).replace(/\/+$/, ''),
    key: envKey || DEFAULT_FULFILMENT_SUPABASE_KEY,
  };
}

export async function fulfilmentSupabaseFetch<T = unknown>(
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
      throw new Error(`Fulfilment Supabase (${res.status}) ${table}: ${txt || res.statusText}`);
    }
    if (res.status === 204) return [] as unknown as T;
    const text = await res.text();
    if (!text) return [] as unknown as T;
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchFulfilmentWatermark(
  table: string,
  orderCol = 'updated_at',
  extraFilter = ''
): Promise<{ latestMarker: string; totalCount: number } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const { url, key } = getFulfilmentSupabaseConfig();
    const filterPart = extraFilter ? `${extraFilter}&` : '';
    const endpoint = `${url}/rest/v1/${table}?select=${encodeURIComponent(orderCol)}&${filterPart}order=${encodeURIComponent(orderCol)}.desc&limit=1`;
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
    const totalPart = contentRange.split('/')[1];
    const parsedTotal = Number(totalPart);
    const totalCount = Number.isFinite(parsedTotal) ? parsedTotal : -1;
    const rows = (await res.json().catch(() => [])) as Array<Record<string, unknown>>;
    const rawMarker = Array.isArray(rows) && rows[0] ? rows[0][orderCol] : '';
    const latestMarker = rawMarker !== undefined && rawMarker !== null ? String(rawMarker) : '';
    return { latestMarker, totalCount };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const SWR_TTL_MS = 60 * 1000;

export interface OnlineArchiveCounts {
  selesai: number;
  batal: number;
  pengembalian: number;
}

function getIdbOrdersKey(marketplace: OnlineMarketplace = 'shopee'): string {
  return marketplace === 'shopee' ? IDB_ORDERS_KEY : `${IDB_ORDERS_KEY}_${marketplace}`;
}

function getIdbJobsKey(marketplace: OnlineMarketplace = 'shopee'): string {
  return marketplace === 'shopee' ? IDB_JOBS_KEY : `${IDB_JOBS_KEY}_${marketplace}`;
}

const ordersMemoryCacheMap = new Map<
  string,
  {
    orders: OnlineOrder[];
    storageMode: 'table' | 'system_docs';
    watermark: string;
    count: number;
    archiveCounts?: OnlineArchiveCounts;
    ts: number;
  }
>();
const inflightOrdersPromiseMap = new Map<
  string,
  Promise<{
    orders: OnlineOrder[];
    storageMode: 'table' | 'system_docs';
    archiveCounts?: OnlineArchiveCounts;
  }>
>();

let setupMemoryCache: { setup: OnlineFulfilmentSetup; watermark: string; ts: number } | null = null;
let inflightSetupPromise: Promise<OnlineFulfilmentSetup> | null = null;

const jobsMemoryCacheMap = new Map<string, { jobs: OnlineImportJob[]; ts: number }>();
const inflightJobsPromiseMap = new Map<string, Promise<OnlineImportJob[]>>();

let tableModeKnown: 'table' | 'system_docs' | null = null;
let setupTableModeKnown: 'table' | 'system_docs' | null = null;

export function isFulfilmentMissingTableError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('42p01') ||
    msg.includes('pgrst205') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    (msg.includes('(404)') &&
      (msg.includes('online_orders') ||
        msg.includes('online_import_jobs') ||
        msg.includes('online_fulfilment_setup') ||
        msg.includes('universal_handover_sessions') ||
        msg.includes('universal_packing_records') ||
        msg.includes('store_barcode_requests') ||
        msg.includes('store_sj_checks') ||
        msg.includes('store_buying_staff_requests') ||
        msg.includes('store_product_requests') ||
        msg.includes('store_services_settings') ||
        msg.includes('wms_activity_logs')))
  );
}

function isMissingTableError(err: unknown): boolean {
  return isFulfilmentMissingTableError(err);
}

export function invalidateOnlineFulfilmentCache(marketplace?: OnlineMarketplace): void {
  if (marketplace) {
    ordersMemoryCacheMap.delete(marketplace);
    jobsMemoryCacheMap.delete(marketplace);
  } else {
    ordersMemoryCacheMap.clear();
    jobsMemoryCacheMap.clear();
  }
}

export function invalidateOnlineSetupCache(): void {
  setupMemoryCache = null;
}

// =========================================================================
// NORMALIZATION & DATE HELPERS (PURE, BROWSER + NODE SAFE)
// =========================================================================

export function normalizeShopeeCourier(raw: string): {
  courierName: string;
  courierGroup: CourierGroup;
  serviceTier: ServiceTier;
} {
  const s = String(raw || '').trim();
  const lower = s.toLowerCase();

  let courierGroup: CourierGroup = 'LAINNYA';
  let serviceTier: ServiceTier = 'reguler';
  let courierName = s || 'Lainnya';

  if (lower.includes('instant')) {
    courierGroup = 'INSTAN';
    serviceTier = 'instan';
    if (lower.includes('prioritas')) courierName = 'SPX Instant Prioritas';
    else if (lower.includes('spx') || lower.includes('shopee xpress')) courierName = 'SPX Instant';
    else if (lower.includes('grab')) courierName = 'GrabExpress Instant';
    else if (lower.includes('gosend') || lower.includes('go-send')) courierName = 'GoSend Instant';
    else courierName = s.replace(/^Instant\s*[-:]?\s*/i, '').trim() || 'Instant';
  } else if (lower.includes('same day') || lower.includes('sameday')) {
    courierGroup = 'SAMEDAY';
    serviceTier = 'sameday';
    if (lower.includes('spx') || lower.includes('shopee xpress')) courierName = 'SPX Sameday';
    else if (lower.includes('gosend') || lower.includes('go-send')) courierName = 'GoSend Same Day';
    else if (lower.includes('grab')) courierName = 'GrabExpress Sameday';
    else courierName = s.replace(/^Same\s*Day\s*[-:]?\s*/i, '').trim() || 'Same Day';
  } else if (lower.includes('jne')) {
    courierGroup = 'JNE';
    serviceTier = 'reguler';
    if (lower.includes('yes')) courierName = 'JNE YES';
    else if (lower.includes('jtr') || lower.includes('trucking')) courierName = 'JNE JTR';
    else courierName = 'JNE Reguler';
  } else if (lower.includes('spx standard') || lower.includes('spx standar') || lower.includes('shopee xpress standard')) {
    courierGroup = 'SPX_STANDARD';
    serviceTier = 'reguler';
    courierName = 'SPX Standard';
  } else {
    courierGroup = 'LAINNYA';
    serviceTier = 'reguler';
    if (lower.includes('spx hemat') || lower.includes('shopee xpress hemat')) courierName = 'SPX Hemat';
    else if (lower.includes('sicepat')) courierName = s.replace(/^.*[-:]\s*/, '').trim() || 'SiCepat';
    else if (lower.includes('j&t') || lower.includes('jnt')) courierName = s.replace(/^.*[-:]\s*/, '').trim() || 'J&T';
    else if (lower.includes('anteraja')) courierName = 'AnterAja';
    else courierName = s.replace(/^(Reguler\s*\(Cashless\)|Hemat\s*Kargo|Hemat|Cargo|Kargo|Next\s*Day)\s*[-:]?\s*/i, '').trim() || s;
  }

  return { courierName, courierGroup, serviceTier };
}

export function isShopeeReturnWindowNotice(rawStatus: string): boolean {
  const lower = String(rawStatus || '').trim().toLowerCase();
  if (!lower) return false;
  return (
    lower.includes('masih dapat mengajukan pengembalian') ||
    (lower.startsWith('pesanan diterima') &&
      !lower.includes('permintaan pengembalian') &&
      !lower.includes('sedang dikembalikan') &&
      !lower.includes('pengembalian disetujui') &&
      !lower.includes('dana dikembalikan'))
  );
}

function isShopeeActiveReturnColumn(cancelReturnStatus: string, rawOrderStatus = ''): boolean {
  const cr = String(cancelReturnStatus || '').trim().toLowerCase();
  if (!cr) return false;
  if (
    cr.includes('ditolak') ||
    cr.includes('rejected') ||
    cr.includes('pembatalan') ||
    cr.includes('pengembalian dibatalkan') ||
    cr.includes('permintaan dibatalkan') ||
    cr.startsWith('dibatalkan') ||
    cr.startsWith('cancel')
  ) {
    return false;
  }
  const orderLower = String(rawOrderStatus || '').trim().toLowerCase();
  if (orderLower.startsWith('batal')) return false;
  return (
    cr.includes('pengembalian') ||
    cr.includes('dikembalikan') ||
    cr.includes('retur') ||
    cr.includes('return') ||
    cr.includes('refund') ||
    cr.includes('permintaan disetujui') ||
    cr.includes('sedang ditinjau') ||
    cr.includes('menunggu respon')
  );
}

export function normalizeShopeeStatus(
  raw: string,
  cancelReturnStatus = '',
  returnedQty = 0
): NormalizedMarketplaceStatus {
  const lower = String(raw || '').trim().toLowerCase();
  if (!lower && !cancelReturnStatus && !(returnedQty > 0)) return 'lainnya';

  // 1. Klaim retur/pengembalian nyata dari kolom Returned quantity (> 0) atau Status Pembatalan/ Pengembalian
  if (returnedQty > 0 || isShopeeActiveReturnColumn(cancelReturnStatus, raw)) {
    return 'pengembalian';
  }

  if (lower.startsWith('perlu dikirim') || lower.startsWith('to ship')) return 'perlu_dikirim';

  // 2. Pesanan sudah diterima namun masih dalam masa garansi pengembalian Shopee
  //    (belum ada klaim retur) -> masuk tab Selesai, baru pindah ke Pengembalian saat ada perubahan status retur.
  if (isShopeeReturnWindowNotice(raw)) {
    return 'selesai';
  }

  // 3. Status Pesanan yang benar-benar menyatakan pengembalian / refund
  if (
    lower.includes('pengembalian') ||
    lower.includes('dikembalikan') ||
    lower.includes('return') ||
    lower.includes('refund')
  ) {
    return 'pengembalian';
  }
  if (lower.startsWith('batal') || lower.startsWith('cancel')) return 'batal';
  if (lower.startsWith('belum bayar') || lower.startsWith('unpaid')) return 'belum_bayar';
  if (
    lower.startsWith('selesai') ||
    lower.startsWith('pesanan diterima') ||
    lower.startsWith('completed')
  ) {
    return 'selesai';
  }
  if (
    lower.startsWith('telah dikirim') ||
    lower.includes('telah dikirim') ||
    lower.includes('terkirim') ||
    lower.includes('delivered') ||
    lower.includes('paket diterima') ||
    lower.includes('sudah diterima') ||
    lower.includes('telah diterima') ||
    lower.includes('diterima pembeli')
  ) {
    return 'telah_dikirim';
  }
  if (
    lower.startsWith('sedang dikirim') ||
    lower.includes('sedang dikirim') ||
    lower.includes('dalam pengiriman') ||
    lower.includes('sudah dikirim') ||
    lower.includes('paket telah dikirim') ||
    lower.includes('paket dikirim') ||
    lower.startsWith('dikirim') ||
    lower.includes('shipped') ||
    lower.includes('in transit')
  ) {
    return 'sedang_dikirim';
  }
  return 'lainnya';
}

export function normalizeTikTokCourier(
  deliveryOption: string,
  shippingProvider: string
): {
  courierName: string;
  courierGroup: CourierGroup;
  serviceTier: ServiceTier;
} {
  const opt = String(deliveryOption || '').trim();
  const prov = String(shippingProvider || '').trim();
  const cleanProv = prov.replace(/-MP$/i, '').trim();
  const combined = `${opt} ${prov}`.toLowerCase();

  if (combined.includes('instan')) {
    let courierName = 'Instan';
    if (combined.includes('gojek') || combined.includes('gosend')) courierName = 'Gojek Instant';
    else if (combined.includes('grab')) courierName = 'Grab Instant';
    else if (combined.includes('blitz')) courierName = 'Blitz Instant';
    else if (cleanProv) courierName = `${cleanProv} Instant`;
    return { courierName, courierGroup: 'INSTAN', serviceTier: 'instan' };
  }

  if (
    combined.includes('same day') ||
    combined.includes('sameday') ||
    combined.includes('hari yang sama')
  ) {
    let courierName = 'Same Day';
    if (combined.includes('gojek') || combined.includes('gosend')) courierName = 'Gojek Same Day';
    else if (combined.includes('grab')) courierName = 'Grab Same Day';
    else if (combined.includes('anteraja')) courierName = 'Anteraja Same Day';
    else if (cleanProv) courierName = `${cleanProv} Same Day`;
    return { courierName, courierGroup: 'SAMEDAY', serviceTier: 'sameday' };
  }

  if (combined.includes('jne')) {
    return { courierName: 'JNE', courierGroup: 'JNE', serviceTier: 'reguler' };
  }

  const optLower = opt.toLowerCase();
  const serviceTag = optLower.includes('besok')
    ? 'Besok Sampai'
    : optLower.includes('hemat')
      ? 'Hemat'
      : optLower.includes('standar')
        ? 'Standar'
        : opt;

  let courierName = cleanProv || opt || 'Lainnya';
  if (cleanProv && serviceTag && cleanProv.toLowerCase() !== serviceTag.toLowerCase()) {
    courierName = `${cleanProv} (${serviceTag})`;
  } else if (!cleanProv && opt) {
    courierName = optLower === 'pengiriman standar'
      ? 'Pengiriman Standar'
      : optLower === 'pengiriman besok sampai'
        ? 'Besok Sampai'
        : opt;
  }

  return { courierName, courierGroup: 'LAINNYA', serviceTier: 'reguler' };
}

export function normalizeTikTokStatus(
  orderStatus: string,
  orderSubstatus: string,
  cancelReturnType: string
): NormalizedMarketplaceStatus {
  const cr = String(cancelReturnType || '').trim().toLowerCase();
  if (cr.includes('return') || cr.includes('refund') || cr.includes('pengembalian')) {
    return 'pengembalian';
  }

  const st = String(orderStatus || '').trim().toLowerCase();
  const sub = String(orderSubstatus || '').trim().toLowerCase();
  if (!st) return 'lainnya';

  if (st.startsWith('perlu dikirim') || st.startsWith('to ship') || st.startsWith('awaiting')) {
    return 'perlu_dikirim';
  }
  if (st.startsWith('dibatalkan') || st.startsWith('batal') || st.startsWith('cancel')) {
    return 'batal';
  }
  if (st.startsWith('belum dibayar') || st.startsWith('belum bayar') || st.startsWith('unpaid')) {
    return 'belum_bayar';
  }
  if (st.startsWith('selesai') || st.startsWith('completed')) {
    return 'selesai';
  }
  if (
    st.startsWith('dikirim') ||
    st.startsWith('sedang dikirim') ||
    st.startsWith('sudah dikirim') ||
    st.startsWith('dalam pengiriman') ||
    st.startsWith('terkirim') ||
    st.startsWith('shipped') ||
    st.startsWith('in transit') ||
    st.startsWith('delivered') ||
    st.startsWith('to confirm receipt')
  ) {
    if (sub.includes('selesai') || sub.includes('completed')) return 'selesai';
    if (
      sub.includes('terkirim') ||
      sub.includes('delivered') ||
      sub.includes('paket diterima') ||
      sub.includes('sudah diterima') ||
      st.includes('terkirim') ||
      st.includes('delivered')
    ) {
      return 'telah_dikirim';
    }
    return 'sedang_dikirim';
  }
  return 'lainnya';
}

export function cleanMarketplaceProductTitle(title: string): string {
  const raw = String(title || '').trim();
  if (!raw) return '';
  const withoutBrand = raw.replace(/^chocochips\s*[-–—:]\s*/i, '').trim();
  const parts = withoutBrand.split(/[\/|]/);
  if (parts.length > 1 && parts[0].trim().length >= 3) {
    return parts[0].trim();
  }
  return withoutBrand;
}

function parseFlexibleDateMs(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const utcValue = utcDays * 86400 * 1000;
    const fractional = raw - Math.floor(raw);
    return utcValue + Math.round(fractional * 86400 * 1000);
  }
  const s = String(raw).trim();
  if (!s) return null;
  // YYYY-MM-DD HH:mm(:ss)?
  const isoLike = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (isoLike) {
    const d = new Date(
      Number(isoLike[1]),
      Number(isoLike[2]) - 1,
      Number(isoLike[3]),
      Number(isoLike[4] || 0),
      Number(isoLike[5] || 0),
      Number(isoLike[6] || 0)
    );
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  // DD/MM/YYYY HH:mm or DD-MM-YYYY HH:mm
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (dmy) {
    const d = new Date(
      Number(dmy[3]),
      Number(dmy[2]) - 1,
      Number(dmy[1]),
      Number(dmy[4] || 0),
      Number(dmy[5] || 0),
      Number(dmy[6] || 0)
    );
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  const fallback = Date.parse(s);
  return Number.isNaN(fallback) ? null : fallback;
}

function formatCellString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' && Number.isFinite(val) && val > 35000 && val < 70000) {
    const ms = parseFlexibleDateMs(val);
    if (ms !== null) {
      const d = new Date(ms);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
  }
  return String(val).trim();
}

function getFieldValue(row: Record<string, unknown>, candidates: string[]): string {
  for (const col of candidates) {
    if (col in row) {
      const v = formatCellString(row[col]);
      if (v) return v;
    }
  }
  // Case-insensitive trimmed + BOM-stripped fallback
  const keys = Object.keys(row);
  for (const col of candidates) {
    const target = col.replace(/^\uFEFF/, '').trim().toLowerCase();
    const matched = keys.find((k) => k.replace(/^\uFEFF/, '').trim().toLowerCase() === target);
    if (matched) {
      const v = formatCellString(row[matched]);
      if (v) return v;
    }
  }
  return '';
}

function isPreorderByDeadline(createdAt: string, deadline: string, thresholdDays: number): boolean {
  const cMs = parseFlexibleDateMs(createdAt);
  const dMs = parseFlexibleDateMs(deadline);
  if (cMs === null || dMs === null) return false;
  const diffDays = (dMs - cMs) / (1000 * 60 * 60 * 24);
  return diffDays > thresholdDays;
}

export function parseIdrAmount(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  const s = String(raw || '').trim();
  if (!s) return 0;
  // Format Shopee Excel Indonesia: '530.000' -> 530000, '6.500' -> 6500
  const clean = s.replace(/[^\d.,-]/g, '');
  if (!clean) return 0;
  if (/^\d+\.\d{1,2}$/.test(clean)) {
    return Math.round(Number(clean)) || 0;
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(clean)) {
    return Number(clean.replace(/\./g, '')) || 0;
  }
  const normalized = clean.replace(/\./g, '').replace(',', '.');
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

export function getOrderFinancialSummary(order: OnlineOrder): OrderFinancialSummary | null {
  if (!order.items || order.items.length === 0) return null;
  for (const it of order.items) {
    if (it.order_financials) return it.order_financials;
  }
  let subtotal = 0;
  let sellerDisc = 0;
  let shopeeDisc = 0;
  let hasPrice = false;
  for (const it of order.items) {
    if (typeof it.subtotal === 'number' && it.subtotal > 0) {
      subtotal += it.subtotal;
      hasPrice = true;
    } else if (typeof it.discounted_price === 'number' && it.discounted_price > 0) {
      subtotal += it.discounted_price * it.qty;
      hasPrice = true;
    }
    sellerDisc += Number(it.seller_discount || 0);
    shopeeDisc += Number(it.shopee_discount || 0);
  }
  if (!hasPrice) return null;
  return {
    payment_method: '',
    subtotal_products: subtotal,
    total_discount: sellerDisc + shopeeDisc,
    seller_discount: sellerDisc,
    shopee_discount: shopeeDisc,
    voucher_seller: 0,
    voucher_shopee: 0,
    coin_discount: 0,
    credit_card_discount: 0,
    shipping_paid_by_buyer: 0,
    shipping_discount_est: 0,
    total_payment: subtotal,
    total_weight: '',
  };
}

// =========================================================================
// PARSER WORKBOOK SHOPEE DUAL-MODE
// =========================================================================

export function parseShopeeWorkbook(
  workbook: XLSX.WorkBook,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = []
): ParsedShopeeWorkbookResult {
  const targetSheetName =
    workbook.SheetNames.find((s) => s.trim().toLowerCase() === 'orders') || workbook.SheetNames[0];
  if (!targetSheetName) {
    throw new Error('File tidak memiliki sheet data pesanan.');
  }

  const sheet = workbook.Sheets[targetSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (!rows.length) {
    return {
      marketplace: 'shopee',
      sheetName: targetSheetName,
      detectedMode: 'perlu_dikirim',
      totalRows: 0,
      orders: [],
      hasCancelReasonColumn: false,
    };
  }

  const headers = Object.keys(rows[0]).map((h) => h.trim().toLowerCase());
  const hasOrderCol = headers.includes('no. pesanan') || headers.includes('no pesanan');
  if (!hasOrderCol) {
    throw new Error('Format file belum dikenali sebagai ekspor Shopee (kolom "No. Pesanan" tidak ditemukan).');
  }

  const hasCancelReasonColumn = headers.includes('alasan pembatalan');
  const specialMap = new Map<string, SpecialItemRule>();
  for (const rule of setup.specialItems || []) {
    const k = String(rule.code || '').trim().toUpperCase();
    if (k) specialMap.set(k, rule);
  }
  const preorderSkuSet = new Set(
    (setup.preorderSkus || []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)
  );

  const grouped = new Map<string, ParsedShopeeOrder>();
  let sawNonPerluDikirimAuditStatus = false;

  for (const row of rows) {
    const orderNo = getFieldValue(row, ['No. Pesanan', 'No Pesanan']);
    if (!orderNo) continue;

    const rawStatus = getFieldValue(row, ['Status Pesanan']);
    const cancelReturnStatus = getFieldValue(row, [
      'Status Pembatalan/ Pengembalian',
      'Status Pembatalan/Pengembalian',
    ]);
    const returnedQtyRaw = Number(getFieldValue(row, ['Returned quantity', 'Jumlah Dikembalikan']) || 0);
    const returnedQty = Number.isFinite(returnedQtyRaw) && returnedQtyRaw > 0 ? Math.round(returnedQtyRaw) : 0;
    const trackingNo = getFieldValue(row, ['No. Resi', 'No Resi']);
    const completedAt = getFieldValue(row, ['Waktu Pesanan Selesai']);
    const shippingStatusRaw = getFieldValue(row, ['Status Pengiriman', 'Status Resi', 'Shipping Status']);
    let normalizedStatus = normalizeShopeeStatus(rawStatus, cancelReturnStatus, returnedQty);
    if (
      normalizedStatus !== 'batal' &&
      normalizedStatus !== 'pengembalian' &&
      Boolean(trackingNo.trim())
    ) {
      if (hasValidTimestampText(completedAt)) {
        normalizedStatus = 'selesai';
      } else if (shippingStatusRaw) {
        const sl = shippingStatusRaw.toLowerCase();
        const isNotNegated =
          !sl.includes('belum') &&
          !sl.includes('gagal') &&
          !sl.includes('return') &&
          !sl.includes('batal') &&
          !sl.includes('perlu') &&
          !sl.includes('menunggu');
        if (
          isNotNegated &&
          (sl.includes('terkirim') ||
            sl.includes('delivered') ||
            sl.includes('diterima') ||
            sl.includes('selesai'))
        ) {
          normalizedStatus = 'telah_dikirim';
        } else if (
          isNotNegated &&
          (sl.includes('sedang dikirim') ||
            sl.includes('sudah dikirim') ||
            sl.includes('dalam pengiriman') ||
            sl.includes('paket telah dikirim') ||
            sl.includes('dikirim') ||
            sl.includes('shipped') ||
            sl.includes('in transit')) &&
          normalizedStatus !== 'telah_dikirim' &&
          normalizedStatus !== 'selesai'
        ) {
          normalizedStatus = 'sedang_dikirim';
        }
      }
    }
    if (
      normalizedStatus === 'batal' ||
      normalizedStatus === 'pengembalian' ||
      normalizedStatus === 'sedang_dikirim' ||
      normalizedStatus === 'telah_dikirim' ||
      normalizedStatus === 'selesai' ||
      normalizedStatus === 'belum_bayar'
    ) {
      sawNonPerluDikirimAuditStatus = true;
    }

    const rawCancelReason = getFieldValue(row, ['Alasan Pembatalan']);
    const cancelReason =
      rawCancelReason ||
      (normalizedStatus === 'pengembalian'
        ? [cancelReturnStatus, returnedQty > 0 ? `Retur ${returnedQty} pcs` : '']
            .filter(Boolean)
            .join(' · ')
        : '');
    const courierRaw = getFieldValue(row, ['Opsi Pengiriman']);
    const courier = normalizeShopeeCourier(courierRaw);
    const createdAt = getFieldValue(row, ['Waktu Pesanan Dibuat']);
    const paidAt = getFieldValue(row, ['Waktu Pembayaran Dilakukan']);
    const deadline = getFieldValue(row, [
      'Pesanan Harus Dikirimkan Sebelum (Menghindari keterlambatan)',
      'Batas Waktu Pengiriman',
    ]);
    const shippingArrangedAt = getFieldValue(row, ['Waktu Pengiriman Diatur']);

    const skuRef = getFieldValue(row, ['Nomor Referensi SKU', 'SKU Induk']);
    const skuClean = skuRef.trim().toUpperCase();
    const rawProductName = getFieldValue(row, ['Nama Produk']);
    const variationRaw = getFieldValue(row, ['Nama Variasi']);
    const qtyRaw = Number(getFieldValue(row, ['Jumlah']) || 1);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;

    const specialRule = skuClean ? specialMap.get(skuClean) : undefined;
    const lookup = !specialRule && skuClean ? lookupProductBySku(skuClean, productCatalog) : null;

    let itemType: 'sale' | 'gift' | 'packaging' = 'sale';
    let checkMode: 'scan' | 'manual_check' = 'scan';
    let officialName = cleanMarketplaceProductTitle(rawProductName) || skuClean || 'Produk Tanpa Nama';
    let officialSize = variationRaw || '-';
    let isMasterMapped = false;

    if (specialRule) {
      itemType = specialRule.itemType;
      checkMode = specialRule.checkMode;
      officialName = specialRule.label || officialName;
      officialSize = '-';
      // Hadiah yang terdaftar di Master Produk tetap wajib scan
      const masterCheck = lookupProductBySku(skuClean, productCatalog);
      if (masterCheck.found && itemType === 'gift') {
        checkMode = 'scan';
        officialName = masterCheck.nama_produk;
        officialSize = masterCheck.size || '-';
        isMasterMapped = true;
      }
    } else if (lookup && lookup.found) {
      officialName = lookup.nama_produk;
      officialSize = lookup.size || '-';
      isMasterMapped = true;
    }

    const orderItem: OnlineOrderItem = {
      sku: skuClean || rawProductName.slice(0, 24).toUpperCase(),
      sku_raw: skuRef,
      nama_produk: officialName,
      size: officialSize,
      variation_raw: variationRaw,
      qty,
      item_type: itemType,
      check_mode: checkMode,
      is_master_mapped: isMasterMapped,
      lokasi: lookup?.masterItem?.lokasi || '',
      original_price: parseIdrAmount(getFieldValue(row, ['Harga Awal'])),
      discounted_price: parseIdrAmount(getFieldValue(row, ['Harga Setelah Diskon'])),
      subtotal: parseIdrAmount(getFieldValue(row, ['Subtotal Pesanan'])),
      seller_discount: parseIdrAmount(getFieldValue(row, ['Diskon Dari Penjual'])),
      shopee_discount: parseIdrAmount(getFieldValue(row, ['Diskon Dari Shopee'])),
    };

    const existing = grouped.get(orderNo);
    if (!existing) {
      const deadlinePreorder = isPreorderByDeadline(createdAt, deadline, setup.preorderThresholdDays || 5);
      const skuPreorder = Boolean(skuClean && preorderSkuSet.has(skuClean));
      const preorderReasons: string[] = [];
      if (deadlinePreorder) preorderReasons.push(`Tenggat > ${setup.preorderThresholdDays || 5} hari`);
      if (skuPreorder) preorderReasons.push(`SKU Pre-order (${skuClean})`);

      const financials: OrderFinancialSummary = {
        payment_method: getFieldValue(row, ['Metode Pembayaran']),
        subtotal_products: orderItem.subtotal || (orderItem.discounted_price || 0) * qty,
        total_discount: parseIdrAmount(getFieldValue(row, ['Total Diskon'])),
        seller_discount:
          orderItem.seller_discount || parseIdrAmount(getFieldValue(row, ['Diskon Dari Penjual'])),
        shopee_discount:
          orderItem.shopee_discount || parseIdrAmount(getFieldValue(row, ['Diskon Dari Shopee'])),
        voucher_seller: parseIdrAmount(getFieldValue(row, ['Voucher Ditanggung Penjual'])),
        voucher_shopee: parseIdrAmount(getFieldValue(row, ['Voucher Ditanggung Shopee'])),
        coin_discount: parseIdrAmount(getFieldValue(row, ['Potongan Koin Shopee'])),
        credit_card_discount: parseIdrAmount(getFieldValue(row, ['Diskon Kartu Kredit'])),
        shipping_paid_by_buyer: parseIdrAmount(getFieldValue(row, ['Ongkos Kirim Dibayar oleh Pembeli'])),
        shipping_discount_est: parseIdrAmount(getFieldValue(row, ['Estimasi Potongan Biaya Pengiriman'])),
        total_payment: parseIdrAmount(getFieldValue(row, ['Total Pembayaran'])),
        total_weight: getFieldValue(row, ['Total Berat']),
      };
      orderItem.order_financials = financials;

      grouped.set(orderNo, {
        order_no: orderNo,
        marketplace_status: rawStatus,
        normalized_status: normalizedStatus,
        cancel_reason: cancelReason,
        tracking_no: trackingNo,
        courier_raw: courierRaw,
        courier_name: courier.courierName,
        courier_group: courier.courierGroup,
        service_tier: courier.serviceTier,
        order_created_at: createdAt,
        paid_at: paidAt,
        ship_by_deadline: deadline,
        shipping_arranged_at: shippingArrangedAt,
        buyer_username: getFieldValue(row, ['Username (Pembeli)']),
        recipient_name: getFieldValue(row, ['Nama Penerima']),
        recipient_phone: getFieldValue(row, ['No. Telepon']),
        shipping_address: getFieldValue(row, ['Alamat Pengiriman']),
        city: getFieldValue(row, ['Kota/Kabupaten']),
        province: getFieldValue(row, ['Provinsi']),
        buyer_note: getFieldValue(row, ['Catatan dari Pembeli']),
        seller_note: getFieldValue(row, ['Catatan']),
        items: [orderItem],
        is_preorder: deadlinePreorder || skuPreorder,
        preorder_reason: preorderReasons.join(' · '),
      });
    } else {
      const fin = existing.items[0]?.order_financials;
      if (fin) {
        fin.subtotal_products += orderItem.subtotal || 0;
        fin.seller_discount += orderItem.seller_discount || 0;
        fin.shopee_discount += orderItem.shopee_discount || 0;
        const rowTotalDisc = parseIdrAmount(getFieldValue(row, ['Total Diskon']));
        if (rowTotalDisc > fin.total_discount) fin.total_discount = rowTotalDisc;
        const rowPay = parseIdrAmount(getFieldValue(row, ['Total Pembayaran']));
        if (rowPay > fin.total_payment) fin.total_payment = rowPay;
      }
      // Merge identical SKU lines inside the same order
      const sameIdx = existing.items.findIndex(
        (it) => it.sku === orderItem.sku && it.item_type === orderItem.item_type
      );
      if (sameIdx >= 0) {
        existing.items[sameIdx] = {
          ...existing.items[sameIdx],
          qty: existing.items[sameIdx].qty + orderItem.qty,
          subtotal: (existing.items[sameIdx].subtotal || 0) + (orderItem.subtotal || 0),
          seller_discount: (existing.items[sameIdx].seller_discount || 0) + (orderItem.seller_discount || 0),
          shopee_discount: (existing.items[sameIdx].shopee_discount || 0) + (orderItem.shopee_discount || 0),
        };
      } else {
        existing.items.push(orderItem);
      }
      if (!existing.tracking_no && trackingNo) existing.tracking_no = trackingNo;
      if (!existing.cancel_reason && cancelReason) existing.cancel_reason = cancelReason;
      if (normalizedStatus === 'pengembalian' && existing.normalized_status !== 'pengembalian') {
        existing.normalized_status = 'pengembalian';
        if (cancelReason) existing.cancel_reason = cancelReason;
        else if (cancelReturnStatus) existing.cancel_reason = cancelReturnStatus;
      } else if (
        isShippedOrDeliveredStatus(normalizedStatus) &&
        !isShippedOrDeliveredStatus(existing.normalized_status) &&
        existing.normalized_status !== 'pengembalian' &&
        existing.normalized_status !== 'batal'
      ) {
        existing.normalized_status = normalizedStatus;
        if (rawStatus) existing.marketplace_status = rawStatus;
      }
      if (skuClean && preorderSkuSet.has(skuClean) && !existing.is_preorder) {
        existing.is_preorder = true;
        existing.preorder_reason = `SKU Pre-order (${skuClean})`;
      }
    }
  }

  const detectedMode: ShopeeImportMode =
    hasCancelReasonColumn || sawNonPerluDikirimAuditStatus ? 'semua_audit' : 'perlu_dikirim';

  return {
    marketplace: 'shopee',
    sheetName: targetSheetName,
    detectedMode,
    totalRows: rows.length,
    orders: Array.from(grouped.values()),
    hasCancelReasonColumn,
  };
}

export function parseShopeeArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = []
): ParsedShopeeWorkbookResult {
  const wb = XLSX.read(buffer, { type: 'array' });
  return parseShopeeWorkbook(wb, setup, productCatalog);
}

// =========================================================================
// PARSER WORKBOOK / CSV TIKTOK SHOP & TOKOPEDIA
// =========================================================================

function parseWeightKg(raw: string): number {
  const clean = String(raw || '').trim().replace(',', '.');
  const num = Number(clean);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function parseTikTokWorkbook(
  workbook: XLSX.WorkBook,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = []
): ParsedShopeeWorkbookResult {
  const targetSheetName = workbook.SheetNames[0];
  if (!targetSheetName) {
    throw new Error('File tidak memiliki sheet data pesanan.');
  }

  const sheet = workbook.Sheets[targetSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: true });
  if (!rawRows.length) {
    return {
      marketplace: 'tiktok',
      sheetName: targetSheetName,
      detectedMode: 'perlu_dikirim',
      totalRows: 0,
      orders: [],
      hasCancelReasonColumn: false,
    };
  }

  // Normalisasi nama kolom (hapus BOM \uFEFF dan spasi berlebih) sekali agar akses cepat
  const rows: Array<Record<string, unknown>> = rawRows.map((r) => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) {
      const cleanKey = k.replace(/^\uFEFF/, '').trim();
      clean[cleanKey] = v;
    }
    return clean;
  });

  const headers = Object.keys(rows[0]).map((h) => h.trim().toLowerCase());
  const hasOrderIdCol = headers.includes('order id');
  const hasOrderStatusCol = headers.includes('order status');
  if (!hasOrderIdCol || !hasOrderStatusCol) {
    throw new Error(
      'Format file belum dikenali sebagai ekspor TikTok Shop / Tokopedia (kolom "Order ID" dan "Order Status" tidak ditemukan).'
    );
  }

  const specialMap = new Map<string, SpecialItemRule>();
  for (const rule of setup.specialItems || []) {
    const k = String(rule.code || '').trim().toUpperCase();
    if (k) specialMap.set(k, rule);
  }
  const preorderSkuSet = new Set(
    (setup.preorderSkus || []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)
  );

  const grouped = new Map<string, ParsedShopeeOrder>();
  const weightByOrder = new Map<string, number>();
  let sawNonPerluDikirimAuditStatus = false;

  for (const row of rows) {
    const orderNo = getFieldValue(row, ['Order ID']).trim();
    if (!orderNo) continue;

    const rawOrderStatus = getFieldValue(row, ['Order Status']).trim();
    const rawSubstatus = getFieldValue(row, ['Order Substatus']).trim();
    const cancelReturnType = getFieldValue(row, ['Cancelation/Return Type']).trim();
    const trackingNo = getFieldValue(row, ['Tracking ID']).trim();
    const shippedTime = getFieldValue(row, ['Shipped Time']).trim();
    const deliveredTime = getFieldValue(row, ['Delivered Time']).trim();
    let normalizedStatus = normalizeTikTokStatus(rawOrderStatus, rawSubstatus, cancelReturnType);
    if (
      normalizedStatus !== 'batal' &&
      normalizedStatus !== 'pengembalian' &&
      Boolean(trackingNo)
    ) {
      if (hasValidTimestampText(deliveredTime) && normalizedStatus !== 'selesai') {
        normalizedStatus = 'telah_dikirim';
      } else if (
        hasValidTimestampText(shippedTime) &&
        (normalizedStatus === 'perlu_dikirim' || normalizedStatus === 'lainnya')
      ) {
        normalizedStatus = 'sedang_dikirim';
      }
    }

    if (
      normalizedStatus === 'batal' ||
      normalizedStatus === 'pengembalian' ||
      normalizedStatus === 'sedang_dikirim' ||
      normalizedStatus === 'telah_dikirim' ||
      normalizedStatus === 'selesai' ||
      normalizedStatus === 'belum_bayar'
    ) {
      sawNonPerluDikirimAuditStatus = true;
    }

    const statusParts: string[] = [];
    if (rawOrderStatus) statusParts.push(rawOrderStatus);
    if (rawSubstatus && rawSubstatus.toLowerCase() !== rawOrderStatus.toLowerCase()) {
      statusParts.push(`(${rawSubstatus})`);
    }
    let marketplaceStatusLabel = statusParts.join(' ') || rawOrderStatus;
    if (cancelReturnType && normalizedStatus === 'pengembalian') {
      marketplaceStatusLabel = `${marketplaceStatusLabel} · ${cancelReturnType}`;
    }

    const rawCancelReason = getFieldValue(row, ['Cancel Reason']).trim();
    const cancelBy = getFieldValue(row, ['Cancel By']).trim();
    const cancelReason = rawCancelReason
      ? cancelBy
        ? `${rawCancelReason} (${cancelBy})`
        : rawCancelReason
      : cancelBy
        ? `Dibatalkan oleh ${cancelBy}`
        : '';

    const deliveryOption = getFieldValue(row, ['Delivery Option']).trim();
    const shippingProvider = getFieldValue(row, ['Shipping Provider Name']).trim();
    const courierRaw = [deliveryOption, shippingProvider].filter(Boolean).join(' - ');
    const courier = normalizeTikTokCourier(deliveryOption, shippingProvider);

    const createdAt = getFieldValue(row, ['Created Time']).trim();
    const paidAt = getFieldValue(row, ['Paid Time']).trim();
    const rtsTime = getFieldValue(row, ['RTS Time']).trim();

    const purchaseChannel = getFieldValue(row, ['Purchase Channel']).trim();
    const orderSource = purchaseChannel.toLowerCase().includes('tokopedia')
      ? 'tokopedia'
      : purchaseChannel.toLowerCase().includes('tiktok')
        ? 'tiktok_app'
        : 'tiktok_csv_import';

    const skuRef = getFieldValue(row, ['Seller SKU', 'SKU ID']).trim();
    const skuClean = skuRef.toUpperCase();
    const rawProductName = getFieldValue(row, ['Product Name']).trim();
    const variationRaw = getFieldValue(row, ['Variation']).trim();
    const qtyRaw = Number(getFieldValue(row, ['Quantity']) || 1);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;

    const specialRule = skuClean ? specialMap.get(skuClean) : undefined;
    const lookup = !specialRule && skuClean ? lookupProductBySku(skuClean, productCatalog) : null;

    let itemType: 'sale' | 'gift' | 'packaging' = 'sale';
    let checkMode: 'scan' | 'manual_check' = 'scan';
    let officialName = cleanMarketplaceProductTitle(rawProductName) || skuClean || 'Produk Tanpa Nama';
    let officialSize = variationRaw || '-';
    let isMasterMapped = false;

    if (specialRule) {
      itemType = specialRule.itemType;
      checkMode = specialRule.checkMode;
      officialName = specialRule.label || officialName;
      officialSize = '-';
      const masterCheck = lookupProductBySku(skuClean, productCatalog);
      if (masterCheck.found && itemType === 'gift') {
        checkMode = 'scan';
        officialName = masterCheck.nama_produk;
        officialSize = masterCheck.size || '-';
        isMasterMapped = true;
      }
    } else if (lookup && lookup.found) {
      officialName = lookup.nama_produk;
      officialSize = lookup.size || '-';
      isMasterMapped = true;
    }

    const unitOrigPrice = parseIdrAmount(getFieldValue(row, ['SKU Unit Original Price']));
    const skuSubtotalAfter = parseIdrAmount(getFieldValue(row, ['SKU Subtotal After Discount']));
    const skuSellerDiscount = parseIdrAmount(getFieldValue(row, ['SKU Seller Discount']));
    const skuPlatformDiscount = parseIdrAmount(getFieldValue(row, ['SKU Platform Discount']));
    const discountedUnitPrice = qty > 0 && skuSubtotalAfter > 0 ? Math.round(skuSubtotalAfter / qty) : unitOrigPrice;

    const orderItem: OnlineOrderItem = {
      sku: skuClean || rawProductName.slice(0, 24).toUpperCase(),
      sku_raw: skuRef,
      nama_produk: officialName,
      size: officialSize,
      variation_raw: variationRaw,
      qty,
      item_type: itemType,
      check_mode: checkMode,
      is_master_mapped: isMasterMapped,
      lokasi: lookup?.masterItem?.lokasi || '',
      original_price: unitOrigPrice,
      discounted_price: discountedUnitPrice,
      subtotal: skuSubtotalAfter,
      seller_discount: skuSellerDiscount,
      shopee_discount: skuPlatformDiscount,
    };

    const rowWeightKg = parseWeightKg(getFieldValue(row, ['Weight(kg)']));
    const prevWeight = weightByOrder.get(orderNo) || 0;
    const nextWeight = prevWeight + rowWeightKg;
    weightByOrder.set(orderNo, nextWeight);

    const normalOrPreorder = getFieldValue(row, ['Normal or Pre-order']).trim().toLowerCase();
    const isPoFlag = normalOrPreorder.includes('pre-order') || normalOrPreorder.includes('preorder');
    const skuPreorder = Boolean(skuClean && preorderSkuSet.has(skuClean));

    const existing = grouped.get(orderNo);
    if (!existing) {
      const preorderReasons: string[] = [];
      if (isPoFlag) preorderReasons.push('Pre-order TikTok');
      if (skuPreorder) preorderReasons.push(`SKU Pre-order (${skuClean})`);

      const shipFeeAfter = parseIdrAmount(getFieldValue(row, ['Shipping Fee After Discount']));
      const shipSellerDisc = parseIdrAmount(getFieldValue(row, ['Shipping Fee Seller Discount']));
      const shipPlatformDisc = parseIdrAmount(getFieldValue(row, ['Shipping Fee Platform Discount']));
      const payPlatformDisc = parseIdrAmount(getFieldValue(row, ['Payment platform discount']));
      const orderAmount = parseIdrAmount(getFieldValue(row, ['Order Amount']));

      const financials: OrderFinancialSummary = {
        payment_method: getFieldValue(row, ['Payment Method']).trim(),
        subtotal_products: skuSubtotalAfter,
        total_discount: skuSellerDiscount + skuPlatformDiscount + payPlatformDisc,
        seller_discount: skuSellerDiscount,
        shopee_discount: skuPlatformDiscount,
        voucher_seller: 0,
        voucher_shopee: payPlatformDisc,
        coin_discount: 0,
        credit_card_discount: 0,
        shipping_paid_by_buyer: shipFeeAfter,
        shipping_discount_est: shipSellerDisc + shipPlatformDisc,
        total_payment: orderAmount || skuSubtotalAfter + shipFeeAfter,
        total_weight: nextWeight > 0 ? `${nextWeight.toFixed(2)} kg` : '',
      };
      orderItem.order_financials = financials;

      const fullAddress = [
        getFieldValue(row, ['Detail Address']).trim(),
        getFieldValue(row, ['Additional address information']).trim(),
        getFieldValue(row, ['Villages']).trim(),
        getFieldValue(row, ['Districts']).trim(),
        getFieldValue(row, ['Zipcode']).trim(),
      ]
        .filter(Boolean)
        .join(', ');

      grouped.set(orderNo, {
        order_no: orderNo,
        order_source: orderSource,
        marketplace_status: marketplaceStatusLabel,
        normalized_status: normalizedStatus,
        cancel_reason: cancelReason,
        tracking_no: trackingNo,
        courier_raw: courierRaw,
        courier_name: courier.courierName,
        courier_group: courier.courierGroup,
        service_tier: courier.serviceTier,
        order_created_at: createdAt,
        paid_at: paidAt,
        ship_by_deadline: '',
        shipping_arranged_at: rtsTime,
        buyer_username: getFieldValue(row, ['Buyer Username']).trim(),
        recipient_name: getFieldValue(row, ['Recipient']).trim(),
        recipient_phone: getFieldValue(row, ['Phone #']).trim(),
        shipping_address: fullAddress,
        city: getFieldValue(row, ['Regency and City']).trim(),
        province: getFieldValue(row, ['Province']).trim(),
        buyer_note: getFieldValue(row, ['Buyer Message']).trim(),
        seller_note: getFieldValue(row, ['Seller Note']).trim(),
        items: [orderItem],
        is_preorder: isPoFlag || skuPreorder,
        preorder_reason: preorderReasons.join(' · '),
      });
    } else {
      const fin = existing.items[0]?.order_financials;
      if (fin) {
        fin.subtotal_products += skuSubtotalAfter;
        fin.seller_discount += skuSellerDiscount;
        fin.shopee_discount += skuPlatformDiscount;
        fin.total_discount += skuSellerDiscount + skuPlatformDiscount;
        const rowPay = parseIdrAmount(getFieldValue(row, ['Order Amount']));
        if (rowPay > fin.total_payment) fin.total_payment = rowPay;
        if (nextWeight > 0) fin.total_weight = `${nextWeight.toFixed(2)} kg`;
      }
      const sameIdx = existing.items.findIndex(
        (it) => it.sku === orderItem.sku && it.item_type === orderItem.item_type
      );
      if (sameIdx >= 0) {
        existing.items[sameIdx] = {
          ...existing.items[sameIdx],
          qty: existing.items[sameIdx].qty + orderItem.qty,
          subtotal: (existing.items[sameIdx].subtotal || 0) + (orderItem.subtotal || 0),
          seller_discount: (existing.items[sameIdx].seller_discount || 0) + (orderItem.seller_discount || 0),
          shopee_discount: (existing.items[sameIdx].shopee_discount || 0) + (orderItem.shopee_discount || 0),
        };
      } else {
        existing.items.push(orderItem);
      }
      if (!existing.tracking_no && trackingNo) existing.tracking_no = trackingNo;
      if (!existing.cancel_reason && cancelReason) existing.cancel_reason = cancelReason;
      if (normalizedStatus === 'pengembalian' && existing.normalized_status !== 'pengembalian') {
        existing.normalized_status = 'pengembalian';
        existing.marketplace_status = marketplaceStatusLabel;
        if (cancelReason) existing.cancel_reason = cancelReason;
      } else if (
        isShippedOrDeliveredStatus(normalizedStatus) &&
        !isShippedOrDeliveredStatus(existing.normalized_status) &&
        existing.normalized_status !== 'pengembalian' &&
        existing.normalized_status !== 'batal'
      ) {
        existing.normalized_status = normalizedStatus;
        existing.marketplace_status = marketplaceStatusLabel;
      }
      if ((isPoFlag || skuPreorder) && !existing.is_preorder) {
        existing.is_preorder = true;
        existing.preorder_reason = isPoFlag ? 'Pre-order TikTok' : `SKU Pre-order (${skuClean})`;
      }
    }
  }

  const detectedMode: ShopeeImportMode = sawNonPerluDikirimAuditStatus ? 'semua_audit' : 'perlu_dikirim';

  return {
    marketplace: 'tiktok',
    sheetName: targetSheetName,
    detectedMode,
    totalRows: rows.length,
    orders: Array.from(grouped.values()),
    hasCancelReasonColumn: detectedMode === 'semua_audit',
  };
}

export function parseTikTokArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = [],
  fileName = ''
): ParsedShopeeWorkbookResult {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const isZipOrOle =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);
  const isCsv = fileName.toLowerCase().endsWith('.csv') || !isZipOrOle;

  if (isCsv) {
    const decoded = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    const wb = XLSX.read(decoded, { type: 'string', raw: true });
    return parseTikTokWorkbook(wb, setup, productCatalog);
  }

  const wb = XLSX.read(bytes, { type: 'array', raw: true });
  return parseTikTokWorkbook(wb, setup, productCatalog);
}

// =========================================================================
// PARSER WORKBOOK / HTML / CSV WEBSITE & WOOCOMMERCE
// =========================================================================

function decodeHtmlEntitiesBasic(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .trim();
}

function cleanHtmlCellLines(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function extractHtmlTableMatrix(html: string): string[][] {
  if (typeof DOMParser !== 'undefined') {
    const normalizedHtml = html.replace(/<br\s*\/?>/gi, '\n');
    const doc = new DOMParser().parseFromString(normalizedHtml, 'text/html');
    const trs = Array.from(doc.querySelectorAll('table tr'));
    if (trs.length > 0) {
      return trs.map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          cleanHtmlCellLines(cell.textContent || '')
        )
      );
    }
  }
  const rows: string[][] = [];
  const trMatches = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  for (const tr of trMatches) {
    const cells: string[] = [];
    const cellMatches = tr.match(/<(?:th|td)\b[^>]*>[\s\S]*?<\/(?:th|td)>/gi) || [];
    for (const cell of cellMatches) {
      const inner = cell.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
      cells.push(cleanHtmlCellLines(decodeHtmlEntitiesBasic(inner)));
    }
    if (cells.length > 0) rows.push(cells);
  }
  return rows;
}

export interface WebsiteAddressEntry {
  order_no: string;
  recipient_name: string;
  shipping_method: string;
  recipient_phone: string;
  street_address: string;
  region_line: string;
  full_address: string;
  city: string;
  postal_code: string;
}

function isLikelyWebsiteOrderIdCell(val: string): boolean {
  const s = String(val || '').trim();
  if (!s || s.length < 5 || s.length > 20) return false;
  if (/^(from|no|order|total)\b/i.test(s)) return false;
  return /^[A-Z0-9]{5,20}$/i.test(s);
}

export function isWebsiteAddressMatrix(matrix: string[][]): boolean {
  if (!Array.isArray(matrix) || matrix.length < 3) return false;
  let hasOrderHeader = false;
  let threeCellOrderBlocks = 0;
  for (let i = 0; i < Math.min(matrix.length, 60); i++) {
    const row = (matrix[i] || []).map((c) => String(c || '').trim());
    const lower = row.map((c) => c.toLowerCase());
    if (
      lower.some((c) => c === 'order id' || c === 'no. pesanan' || c === 'order_id') &&
      lower.some((c) => c === 'sku' || c === 'item')
    ) {
      hasOrderHeader = true;
      break;
    }
    if (row.length === 3 && isLikelyWebsiteOrderIdCell(row[0]) && row[1] && row[2]) {
      threeCellOrderBlocks += 1;
    }
  }
  return !hasOrderHeader && threeCellOrderBlocks >= 1;
}

export function isWebsiteAddressHtml(rawText: string): boolean {
  const lower = String(rawText || '').toLowerCase();
  if (!lower.includes('<table') && !lower.includes('<tr')) return false;
  const hasOrderTableHeaders =
    lower.includes('>order id<') && (lower.includes('>sku<') || lower.includes('>item<'));
  if (hasOrderTableHeaders) return false;
  const matrix = extractHtmlTableMatrix(rawText);
  return isWebsiteAddressMatrix(matrix);
}

function parseRegionLineCityAndPostal(regionRaw: string): {
  regionClean: string;
  city: string;
  postalCode: string;
} {
  const cleaned = String(regionRaw || '')
    .replace(/^[\s,]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const postalMatch = cleaned.match(/\b(\d{5,6})\s*$/);
  const postalCode = postalMatch ? postalMatch[1] : '';
  const withoutPostal = postalCode ? cleaned.slice(0, postalMatch!.index).trim().replace(/,+\s*$/, '') : cleaned;
  let city = '';
  if (withoutPostal.includes(',')) {
    const parts = withoutPostal
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    city = parts[parts.length - 1] || '';
  } else {
    city = withoutPostal;
  }
  return { regionClean: cleaned, city, postalCode };
}

export function parseWebsiteAddressMatrix(matrix: string[][]): Map<string, WebsiteAddressEntry> {
  const result = new Map<string, WebsiteAddressEntry>();
  if (!Array.isArray(matrix) || matrix.length === 0) return result;

  let i = 0;
  while (i < matrix.length) {
    const row = (matrix[i] || []).map((c) => String(c || '').trim());
    const isBlockStart =
      row.length === 3 && isLikelyWebsiteOrderIdCell(row[0]) && Boolean(row[1]) && Boolean(row[2]);

    if (!isBlockStart) {
      i += 1;
      continue;
    }

    const orderNo = row[0].toUpperCase();
    const recipientName = row[1].trim();
    const shippingMethod = row[2].trim();

    const blockLines: string[] = [];
    let j = i + 1;
    while (j < matrix.length) {
      const nextRow = (matrix[j] || []).map((c) => String(c || '').trim());
      const nonEmpty = nextRow.filter(Boolean);
      if (nonEmpty.length === 0) {
        j += 1;
        break;
      }
      if (nextRow.length === 3 && isLikelyWebsiteOrderIdCell(nextRow[0]) && nextRow[1] && nextRow[2]) {
        break;
      }
      blockLines.push(nonEmpty.join(' ').trim());
      j += 1;
    }

    const phoneRaw = blockLines[0] || '';
    const streetRaw = blockLines[1] || '';
    const regionRaw = blockLines[2] || '';
    const extraLines = blockLines.slice(3);

    const streetCombined = [streetRaw, ...extraLines].filter(Boolean).join('\n').trim();
    const { regionClean, city, postalCode } = parseRegionLineCityAndPostal(regionRaw);

    let fullAddress = streetCombined;
    if (regionClean) {
      const streetLower = streetCombined.toLowerCase();
      const regionLower = regionClean.toLowerCase();
      if (!streetLower.includes(regionLower)) {
        fullAddress = streetCombined ? `${streetCombined}\n${regionClean}` : regionClean;
      }
    }

    result.set(orderNo, {
      order_no: row[0].trim(),
      recipient_name: recipientName,
      shipping_method: shippingMethod,
      recipient_phone: phoneRaw,
      street_address: streetCombined,
      region_line: regionClean,
      full_address: fullAddress || regionClean || streetCombined,
      city,
      postal_code: postalCode,
    });

    i = j;
  }

  return result;
}

export function parseWebsiteAddressArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName = ''
): Map<string, WebsiteAddressEntry> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const headText = new TextDecoder('utf-8')
    .decode(bytes.slice(0, Math.min(bytes.length, 4096)))
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase();

  if (headText.includes('<table') || headText.includes('<html') || headText.includes('<tr')) {
    const fullHtml = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    const matrix = extractHtmlTableMatrix(fullHtml);
    return parseWebsiteAddressMatrix(matrix);
  }

  const isZipOrOle =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);
  const isCsv = fileName.toLowerCase().endsWith('.csv') || !isZipOrOle;
  const wb = isCsv
    ? XLSX.read(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''), { type: 'string', raw: true })
    : XLSX.read(bytes, { type: 'array', raw: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return new Map();
  const matrix = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[sheetName], {
    header: 1,
    defval: '',
    raw: true,
  });
  return parseWebsiteAddressMatrix(matrix);
}

function isMeaningfulRecipientName(name: string): boolean {
  const clean = String(name || '').replace(/[\s-]+/g, '').trim();
  return clean.length > 0 && clean.toLowerCase() !== 'cs';
}

export function mergeWebsiteAddressesIntoParsedOrders(
  parsed: ParsedShopeeWorkbookResult,
  addressMap: Map<string, WebsiteAddressEntry>
): { parsed: ParsedShopeeWorkbookResult; matchedCount: number; totalOrders: number } {
  if (!addressMap || addressMap.size === 0) {
    return { parsed, matchedCount: 0, totalOrders: parsed.orders.length };
  }
  let matchedCount = 0;
  const nextOrders = parsed.orders.map((ord) => {
    const entry = addressMap.get(String(ord.order_no || '').trim().toUpperCase());
    if (!entry) return ord;
    matchedCount += 1;
    const nextBuyer = ord.buyer_username || ord.recipient_name;
    const nextRecipient = isMeaningfulRecipientName(entry.recipient_name)
      ? entry.recipient_name
      : ord.recipient_name;
    const nextPhone =
      entry.recipient_phone && (entry.recipient_phone.length >= 6 || !ord.recipient_phone)
        ? entry.recipient_phone
        : ord.recipient_phone;
    return {
      ...ord,
      buyer_username: nextBuyer,
      recipient_name: nextRecipient,
      recipient_phone: nextPhone,
      shipping_address: entry.full_address || ord.shipping_address,
      city: entry.city || ord.city,
    };
  });
  return {
    parsed: { ...parsed, orders: nextOrders },
    matchedCount,
    totalOrders: nextOrders.length,
  };
}

export function normalizeWebsiteCourier(raw: string): {
  courierName: string;
  courierGroup: CourierGroup;
  serviceTier: ServiceTier;
} {
  const s = String(raw || '').trim();
  const lower = s.toLowerCase();
  if (!s) return { courierName: 'Lainnya', courierGroup: 'LAINNYA', serviceTier: 'reguler' };

  if (lower.includes('instan')) {
    let courierName = 'Instan';
    if (lower.includes('gojek') || lower.includes('gosend')) courierName = 'GoSend Instant';
    else if (lower.includes('grab')) courierName = 'GrabExpress Instant';
    else if (s) courierName = s;
    return { courierName, courierGroup: 'INSTAN', serviceTier: 'instan' };
  }
  if (lower.includes('same day') || lower.includes('sameday')) {
    let courierName = 'Same Day';
    if (lower.includes('gojek') || lower.includes('gosend')) courierName = 'GoSend Same Day';
    else if (lower.includes('grab')) courierName = 'GrabExpress Same Day';
    else if (s) courierName = s;
    return { courierName, courierGroup: 'SAMEDAY', serviceTier: 'sameday' };
  }
  if (lower.includes('jne')) {
    let courierName = 'JNE Reguler';
    if (lower === 'jne reg') courierName = 'JNE REG';
    else if (lower.includes('yes')) courierName = 'JNE YES';
    else if (lower.includes('oke')) courierName = 'JNE OKE';
    else if (lower.includes('jtr') || lower.includes('trucking')) courierName = 'JNE JTR';
    else if (lower.includes('reg')) courierName = s.trim() || 'JNE Regular';
    return { courierName, courierGroup: 'JNE', serviceTier: 'reguler' };
  }
  if (lower.includes('sicepat')) {
    const clean = s.replace(/^sicepat\s*/i, '').trim();
    return {
      courierName: clean ? `SiCepat ${clean.toUpperCase()}` : 'SiCepat',
      courierGroup: 'LAINNYA',
      serviceTier: 'reguler',
    };
  }
  if (lower.includes('j&t') || lower.includes('jnt')) {
    return { courierName: s, courierGroup: 'LAINNYA', serviceTier: 'reguler' };
  }
  return { courierName: s, courierGroup: 'LAINNYA', serviceTier: 'reguler' };
}

export function parseWebsiteMatrix(
  matrix: string[][],
  sheetName = 'Website',
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = []
): ParsedShopeeWorkbookResult {
  if (!matrix.length) {
    return {
      marketplace: 'website',
      sheetName,
      detectedMode: 'perlu_dikirim',
      totalRows: 0,
      orders: [],
      hasCancelReasonColumn: false,
    };
  }

  let headerIdx = -1;
  for (let i = 0; i < Math.min(matrix.length, 30); i++) {
    const rowLower = (matrix[i] || []).map((c) => String(c || '').trim().toLowerCase());
    if (rowLower.some((c) => c === 'order id' || c === 'no. pesanan' || c === 'order_id')) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx < 0) {
    throw new Error(
      'Format file belum dikenali sebagai ekspor Website (kolom header "Order ID" tidak ditemukan).'
    );
  }

  const headerCols = matrix[headerIdx].map((c) => String(c || '').trim().toLowerCase());
  const findCol = (candidates: string[], excludeTerms: string[] = []) =>
    headerCols.findIndex((h) => {
      if (excludeTerms.some((ex) => h.includes(ex))) return false;
      return candidates.some((cand) => h === cand || h.includes(cand));
    });

  const idxOrderId = findCol(['order id', 'no. pesanan', 'order_id']);
  const idxOrderDate = findCol(['order date', 'tanggal']);
  const idxShippingMethod = findCol(['shipping method', 'kurir', 'ekspedisi']);
  const idxResi = findCol(['resi', 'no resi', 'tracking']);
  const idxCustomer = findCol(['customer', 'nama penerima', 'penerima'], ['note', 'catatan']);
  const idxPhone = findCol(['phone', 'no hp', 'telp']);
  const idxItem = findCol(['item', 'nama produk', 'produk'], ['item cancel']);
  const idxSku = findCol(['sku']);
  const idxQty = findCol(['quantity', 'qty']);
  const idxPrice = findCol(['price', 'harga']);
  const idxDiscount = findCol(['discount', 'diskon'], ['cc discount']);
  const idxLoyalty = findCol(['loyalty points']);
  const idxCcDisc = findCol(['cc discount']);
  const idxShipCharge = findCol(['shipping charge', 'ongkir']);
  const idxShipIns = findCol(['shipping insurance']);
  const idxFreeShip = findCol(['free shipping']);
  const idxCreditStore = findCol(['credit store']);
  const idxItemCancel = findCol(['item cancel']);
  const idxTotal = findCol(['total']);
  const idxAddress1 = findCol(
    ['shipping address', 'alamat pengiriman', 'alamat lengkap', 'full address', 'street address', 'address 1', 'address1', 'address line 1', 'alamat', 'address'],
    ['ip address', 'email address', 'billing address', 'address 2', 'address2']
  );
  const idxAddress2 = findCol(['address 2', 'address2', 'address line 2', 'alamat 2', 'detail alamat']);
  const idxSubdistrict = findCol(['subdistrict', 'sub district', 'kelurahan', 'desa']);
  const idxDistrict = findCol(['district', 'kecamatan'], ['subdistrict', 'sub district']);
  const idxCity = findCol(['city', 'kota', 'kabupaten']);
  const idxProvince = findCol(['province', 'provinsi', 'state']);
  const idxPostcode = findCol(['postal code', 'postcode', 'kode pos', 'kodepos', 'zip code', 'zip']);
  const idxNote = findCol(['buyer note', 'customer note', 'order note', 'catatan pembeli', 'catatan', 'note']);

  const mergeAddressParts = (parts: Array<string | undefined>): string => {
    const out: string[] = [];
    for (const raw of parts) {
      const clean = String(raw || '').trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (out.some((p) => p.toLowerCase() === lower || p.toLowerCase().includes(lower))) continue;
      out.push(clean);
    }
    return out.join(', ');
  };

  if (idxOrderId < 0 || (idxSku < 0 && idxItem < 0)) {
    throw new Error(
      'Format file belum dikenali sebagai ekspor Website (kolom "Order ID" dan "SKU"/"Item" tidak lengkap).'
    );
  }

  const cell = (r: string[], idx: number): string => (idx >= 0 && idx < r.length ? String(r[idx] || '').trim() : '');

  const specialMap = new Map<string, SpecialItemRule>();
  for (const rule of setup.specialItems || []) {
    const k = String(rule.code || '').trim().toUpperCase();
    if (k) specialMap.set(k, rule);
  }
  const preorderSkuSet = new Set(
    (setup.preorderSkus || []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)
  );

  const grouped = new Map<string, ParsedShopeeOrder>();
  let currentOrderNo = '';
  let dataRowCount = 0;
  let sawNonPerluDikirimAuditStatus = false;

  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const r = matrix[i] || [];
    const hasAnyContent = r.some((c) => String(c || '').trim() !== '');
    if (!hasAnyContent) {
      currentOrderNo = '';
      continue;
    }

    const rowOrderId = cell(r, idxOrderId);
    const rawProductName = cell(r, idxItem);
    const skuRef = cell(r, idxSku);
    if (rowOrderId) {
      currentOrderNo = rowOrderId;
    } else if (!currentOrderNo || (!rawProductName && !skuRef)) {
      continue;
    }

    dataRowCount += 1;
    const orderNo = currentOrderNo;
    const skuClean = skuRef.toUpperCase();
    const qtyRaw = Number(cell(r, idxQty) || 1);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;
    const unitPrice = parseIdrAmount(cell(r, idxPrice));

    const specialRule = skuClean ? specialMap.get(skuClean) : undefined;
    const lookup = !specialRule && skuClean ? lookupProductBySku(skuClean, productCatalog) : null;

    const parenSize = rawProductName.match(/\(([^()]{1,10})\)\s*$/)?.[1]?.trim() || '';
    let itemType: 'sale' | 'gift' | 'packaging' = 'sale';
    let checkMode: 'scan' | 'manual_check' = 'scan';
    let officialName = cleanMarketplaceProductTitle(rawProductName) || skuClean || 'Produk Tanpa Nama';
    let officialSize = parenSize || '-';
    let isMasterMapped = false;

    if (specialRule) {
      itemType = specialRule.itemType;
      checkMode = specialRule.checkMode;
      officialName = specialRule.label || officialName;
      officialSize = '-';
      const masterCheck = lookupProductBySku(skuClean, productCatalog);
      if (masterCheck.found && itemType === 'gift') {
        checkMode = 'scan';
        officialName = masterCheck.nama_produk;
        officialSize = masterCheck.size || '-';
        isMasterMapped = true;
      }
    } else if (lookup && lookup.found) {
      officialName = lookup.nama_produk;
      officialSize = lookup.size || '-';
      isMasterMapped = true;
    }

    const orderItem: OnlineOrderItem = {
      sku: skuClean || rawProductName.slice(0, 24).toUpperCase(),
      sku_raw: skuRef,
      nama_produk: officialName,
      size: officialSize,
      variation_raw: parenSize,
      qty,
      item_type: itemType,
      check_mode: checkMode,
      is_master_mapped: isMasterMapped,
      lokasi: lookup?.masterItem?.lokasi || '',
      original_price: unitPrice,
      discounted_price: unitPrice,
      subtotal: unitPrice * qty,
    };

    const rowDiscount = parseIdrAmount(cell(r, idxDiscount));
    const rowLoyalty = parseIdrAmount(cell(r, idxLoyalty));
    const rowCcDisc = parseIdrAmount(cell(r, idxCcDisc));
    const rowShipCharge = parseIdrAmount(cell(r, idxShipCharge));
    const rowShipIns = parseIdrAmount(cell(r, idxShipIns));
    const rowFreeShip = parseIdrAmount(cell(r, idxFreeShip));
    const rowCreditStore = parseIdrAmount(cell(r, idxCreditStore));
    const rowItemCancel = parseIdrAmount(cell(r, idxItemCancel));
    const rowTotal = parseIdrAmount(cell(r, idxTotal));
    const rowAddress1 = cell(r, idxAddress1);
    const rowAddress2 = cell(r, idxAddress2);
    const rowSubdistrict = cell(r, idxSubdistrict);
    const rowDistrict = cell(r, idxDistrict);
    const rowCity = cell(r, idxCity);
    const rowProvince = cell(r, idxProvince);
    const rowPostcode = cell(r, idxPostcode);
    const rowNote = cell(r, idxNote);
    const rowFullAddress = mergeAddressParts([
      rowAddress1,
      rowAddress2,
      rowSubdistrict,
      rowDistrict,
      rowCity,
      rowProvince,
      rowPostcode,
    ]);
    const hasTrailingOrderSummary =
      cell(r, idxTotal) !== '' ||
      cell(r, idxShipCharge) !== '' ||
      cell(r, idxDiscount) !== '' ||
      rowCity !== '' ||
      rowFullAddress !== '';

    const skuPreorder = Boolean(skuClean && preorderSkuSet.has(skuClean));
    const existing = grouped.get(orderNo);

    if (!existing) {
      const orderDate = cell(r, idxOrderDate);
      const courierRaw = cell(r, idxShippingMethod);
      const courier = normalizeWebsiteCourier(courierRaw);
      const trackingNo = cell(r, idxResi);
      const customerName = cell(r, idxCustomer);
      const phone = cell(r, idxPhone);

      const totalDiscount = rowDiscount + rowLoyalty + rowCcDisc + rowCreditStore;
      const financials: OrderFinancialSummary = {
        payment_method: 'Website Checkout',
        subtotal_products: orderItem.subtotal || 0,
        total_discount: totalDiscount,
        seller_discount: rowDiscount + rowCreditStore,
        shopee_discount: rowLoyalty,
        voucher_seller: 0,
        voucher_shopee: 0,
        coin_discount: rowLoyalty,
        credit_card_discount: rowCcDisc,
        shipping_paid_by_buyer: Math.max(0, rowShipCharge + rowShipIns - rowFreeShip),
        shipping_discount_est: rowFreeShip,
        total_payment: rowTotal || Math.max(0, (orderItem.subtotal || 0) - totalDiscount + rowShipCharge),
        total_weight: '',
      };
      orderItem.order_financials = financials;

      const isCancelledOrder = rowItemCancel > 0 && rowTotal <= 0 && cell(r, idxTotal) !== '';
      if (isCancelledOrder) sawNonPerluDikirimAuditStatus = true;

      grouped.set(orderNo, {
        order_no: orderNo,
        order_source: 'website_export',
        marketplace_status: isCancelledOrder ? 'Dibatalkan' : 'Perlu Dikirim',
        normalized_status: isCancelledOrder ? 'batal' : 'perlu_dikirim',
        cancel_reason: isCancelledOrder ? 'Item Cancel di Website' : '',
        tracking_no: trackingNo,
        courier_raw: courierRaw,
        courier_name: courier.courierName,
        courier_group: courier.courierGroup,
        service_tier: courier.serviceTier,
        order_created_at: orderDate,
        paid_at: orderDate,
        ship_by_deadline: '',
        shipping_arranged_at: '',
        buyer_username: customerName,
        recipient_name: customerName,
        recipient_phone: phone,
        shipping_address: rowFullAddress || rowCity,
        city: rowCity,
        province: rowProvince,
        buyer_note: rowNote,
        seller_note: '',
        items: [orderItem],
        is_preorder: skuPreorder,
        preorder_reason: skuPreorder ? `SKU Pre-order (${skuClean})` : '',
      });
    } else {
      const sameIdx = existing.items.findIndex(
        (it) => it.sku === orderItem.sku && it.item_type === orderItem.item_type
      );
      if (sameIdx >= 0) {
        existing.items[sameIdx] = {
          ...existing.items[sameIdx],
          qty: existing.items[sameIdx].qty + orderItem.qty,
          subtotal: (existing.items[sameIdx].subtotal || 0) + (orderItem.subtotal || 0),
        };
      } else {
        existing.items.push(orderItem);
      }

      const fin = existing.items[0]?.order_financials;
      if (fin) {
        fin.subtotal_products += orderItem.subtotal || 0;
        if (hasTrailingOrderSummary) {
          const totalDiscount = rowDiscount + rowLoyalty + rowCcDisc + rowCreditStore;
          fin.total_discount = totalDiscount;
          fin.seller_discount = rowDiscount + rowCreditStore;
          fin.shopee_discount = rowLoyalty;
          fin.coin_discount = rowLoyalty;
          fin.credit_card_discount = rowCcDisc;
          fin.shipping_paid_by_buyer = Math.max(0, rowShipCharge + rowShipIns - rowFreeShip);
          fin.shipping_discount_est = rowFreeShip;
          fin.total_payment =
            rowTotal || Math.max(0, fin.subtotal_products - totalDiscount + fin.shipping_paid_by_buyer);
        } else {
          fin.total_payment = fin.subtotal_products;
        }
      }

      if (rowCity) existing.city = rowCity;
      if (rowProvince) existing.province = rowProvince;
      if (rowNote && !existing.buyer_note) existing.buyer_note = rowNote;
      if (rowFullAddress) {
        existing.shipping_address = mergeAddressParts([
          existing.shipping_address,
          rowAddress1,
          rowAddress2,
          rowSubdistrict,
          rowDistrict,
          rowCity,
          rowProvince,
          rowPostcode,
        ]);
      } else if (rowCity && !existing.shipping_address) {
        existing.shipping_address = rowCity;
      }
      if (rowItemCancel > 0 && rowTotal <= 0 && cell(r, idxTotal) !== '') {
        existing.normalized_status = 'batal';
        existing.marketplace_status = 'Dibatalkan';
        existing.cancel_reason = 'Item Cancel di Website';
        sawNonPerluDikirimAuditStatus = true;
      }
      if (skuPreorder && !existing.is_preorder) {
        existing.is_preorder = true;
        existing.preorder_reason = `SKU Pre-order (${skuClean})`;
      }
    }
  }

  const detectedMode: ShopeeImportMode = sawNonPerluDikirimAuditStatus ? 'semua_audit' : 'perlu_dikirim';

  return {
    marketplace: 'website',
    sheetName,
    detectedMode,
    totalRows: dataRowCount,
    orders: Array.from(grouped.values()),
    hasCancelReasonColumn: detectedMode === 'semua_audit',
  };
}

export function parseWebsiteWorkbook(
  workbook: XLSX.WorkBook,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = []
): ParsedShopeeWorkbookResult {
  const targetSheetName = workbook.SheetNames[0];
  if (!targetSheetName) {
    throw new Error('File tidak memiliki sheet data pesanan.');
  }
  const sheet = workbook.Sheets[targetSheetName];
  const matrix = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });
  return parseWebsiteMatrix(matrix, targetSheetName, setup, productCatalog);
}

export function parseWebsiteArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = [],
  fileName = ''
): ParsedShopeeWorkbookResult {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const headText = new TextDecoder('utf-8')
    .decode(bytes.slice(0, Math.min(bytes.length, 4096)))
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase();

  if (headText.includes('<table') || headText.includes('<html') || headText.includes('<tr')) {
    const fullHtml = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    const matrix = extractHtmlTableMatrix(fullHtml);
    return parseWebsiteMatrix(matrix, 'Website HTML', setup, productCatalog);
  }

  const isZipOrOle =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);
  const isCsv = fileName.toLowerCase().endsWith('.csv') || !isZipOrOle;

  if (isCsv) {
    const decoded = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    const wb = XLSX.read(decoded, { type: 'string', raw: true });
    return parseWebsiteWorkbook(wb, setup, productCatalog);
  }

  const wb = XLSX.read(bytes, { type: 'array', raw: true });
  return parseWebsiteWorkbook(wb, setup, productCatalog);
}

export function normalizeWooCourier(raw: string): {
  courierName: string;
  courierGroup: CourierGroup;
  serviceTier: ServiceTier;
} {
  return normalizeWebsiteCourier(raw);
}

export function normalizeWooStatus(
  orderStatus: string,
  refundAmount = 0,
  orderTotal = 0
): NormalizedMarketplaceStatus {
  const st = String(orderStatus || '').trim().toLowerCase();
  if (st.includes('refund') || (refundAmount > 0 && orderTotal > 0 && refundAmount >= orderTotal)) {
    return 'pengembalian';
  }
  if (st.includes('cancel') || st.includes('batal') || st.includes('failed')) {
    return 'batal';
  }
  if (st.includes('complete') || st.includes('selesai')) {
    return 'selesai';
  }
  if (st.includes('pending') || st.includes('on hold') || st.includes('on-hold')) {
    return 'belum_bayar';
  }
  if (st.includes('processing') || st.includes('perlu dikirim')) {
    return 'perlu_dikirim';
  }
  return 'lainnya';
}

function cleanWooCity(raw: string): string {
  return String(raw || '')
    .replace(/^(undefined|null)\s+/i, '')
    .trim();
}

export function parseWooCommerceWorkbook(
  workbook: XLSX.WorkBook,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = []
): ParsedShopeeWorkbookResult {
  const targetSheetName = workbook.SheetNames[0];
  if (!targetSheetName) {
    throw new Error('File tidak memiliki sheet data pesanan.');
  }

  const sheet = workbook.Sheets[targetSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: true });
  if (!rawRows.length) {
    return {
      marketplace: 'woocommerce',
      sheetName: targetSheetName,
      detectedMode: 'perlu_dikirim',
      totalRows: 0,
      orders: [],
      hasCancelReasonColumn: false,
    };
  }

  const rows: Array<Record<string, unknown>> = rawRows.map((r) => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) {
      clean[k.replace(/^\uFEFF/, '').trim()] = v;
    }
    return clean;
  });

  const headers = Object.keys(rows[0]).map((h) => h.trim().toLowerCase());
  const hasOrderNum = headers.includes('order number');
  const hasOrderStatus = headers.includes('order status');
  if (!hasOrderNum || !hasOrderStatus) {
    throw new Error(
      'Format file belum dikenali sebagai ekspor WooCommerce (kolom "Order Number" dan "Order Status" tidak ditemukan).'
    );
  }

  const specialMap = new Map<string, SpecialItemRule>();
  for (const rule of setup.specialItems || []) {
    const k = String(rule.code || '').trim().toUpperCase();
    if (k) specialMap.set(k, rule);
  }
  const preorderSkuSet = new Set(
    (setup.preorderSkus || []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)
  );

  const grouped = new Map<string, ParsedShopeeOrder>();
  let sawNonPerluDikirimAuditStatus = false;

  for (const row of rows) {
    const orderNo = getFieldValue(row, ['Order Number']).trim();
    if (!orderNo) continue;

    const rawOrderStatus = getFieldValue(row, ['Order Status']).trim();
    const orderRefund = parseIdrAmount(getFieldValue(row, ['Order Refund Amount']));
    const orderTotal = parseIdrAmount(getFieldValue(row, ['Order Total Amount']));
    const normalizedStatus = normalizeWooStatus(rawOrderStatus, orderRefund, orderTotal);

    if (normalizedStatus !== 'perlu_dikirim') {
      sawNonPerluDikirimAuditStatus = true;
    }

    const skuRef = getFieldValue(row, ['SKU']).trim();
    const skuClean = skuRef.toUpperCase();
    const rawProductName = getFieldValue(row, ['Item Name']).trim();
    const qtyRaw = Number(getFieldValue(row, ['Quantity (- Refund)', 'Quantity']) || 1);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;
    const itemCost = parseIdrAmount(getFieldValue(row, ['Item Cost']));
    const itemDisc = parseIdrAmount(getFieldValue(row, ['Discount Amount']));

    const specialRule = skuClean ? specialMap.get(skuClean) : undefined;
    const lookup = !specialRule && skuClean ? lookupProductBySku(skuClean, productCatalog) : null;

    const dashSize = rawProductName.match(/\s+-\s+([A-Za-z0-9/]{1,10})\s*$/)?.[1]?.trim() || '';
    let itemType: 'sale' | 'gift' | 'packaging' = 'sale';
    let checkMode: 'scan' | 'manual_check' = 'scan';
    let officialName = cleanMarketplaceProductTitle(rawProductName) || skuClean || 'Produk Tanpa Nama';
    let officialSize = dashSize || '-';
    let isMasterMapped = false;

    if (specialRule) {
      itemType = specialRule.itemType;
      checkMode = specialRule.checkMode;
      officialName = specialRule.label || officialName;
      officialSize = '-';
      const masterCheck = lookupProductBySku(skuClean, productCatalog);
      if (masterCheck.found && itemType === 'gift') {
        checkMode = 'scan';
        officialName = masterCheck.nama_produk;
        officialSize = masterCheck.size || '-';
        isMasterMapped = true;
      }
    } else if (lookup && lookup.found) {
      officialName = lookup.nama_produk;
      officialSize = lookup.size || '-';
      isMasterMapped = true;
    }

    const orderItem: OnlineOrderItem = {
      sku: skuClean || rawProductName.slice(0, 24).toUpperCase(),
      sku_raw: skuRef,
      nama_produk: officialName,
      size: officialSize,
      variation_raw: dashSize,
      qty,
      item_type: itemType,
      check_mode: checkMode,
      is_master_mapped: isMasterMapped,
      lokasi: lookup?.masterItem?.lokasi || '',
      original_price: itemCost,
      discounted_price: itemCost,
      subtotal: itemCost * qty,
      seller_discount: itemDisc,
    };

    const skuPreorder = Boolean(skuClean && preorderSkuSet.has(skuClean));
    const existing = grouped.get(orderNo);

    if (!existing) {
      const orderDate = getFieldValue(row, ['Order Date']).trim();
      const courierRaw = getFieldValue(row, ['Shipping Method Title']).trim();
      const defaultWooCourier =
        setup.wooDefaultCourier === undefined
          ? 'JNE REG'
          : String(setup.wooDefaultCourier || '').trim();
      const courier = normalizeWooCourier(defaultWooCourier || courierRaw);
      const trackingNo = getFieldValue(row, ['Tracking Number', 'Resi']).trim();

      const shipFirst = getFieldValue(row, ['First Name (Shipping)']).trim();
      const shipLast = getFieldValue(row, ['Last Name (Shipping)']).trim();
      const billFirst = getFieldValue(row, ['First Name (Billing)']).trim();
      const billLast = getFieldValue(row, ['Last Name (Billing)']).trim();
      const recipientName =
        [shipFirst, shipLast].filter(Boolean).join(' ') ||
        [billFirst, billLast].filter(Boolean).join(' ') ||
        'Customer';

      const phone = getFieldValue(row, ['Phone (Shipping)', 'Phone (Billing)']).trim();
      const city =
        cleanWooCity(getFieldValue(row, ['City (Shipping)'])) ||
        cleanWooCity(getFieldValue(row, ['City (Billing)']));
      const province =
        getFieldValue(row, ['State Code (Shipping)']).trim() ||
        getFieldValue(row, ['State Code (Billing)']).trim();
      const postcode =
        getFieldValue(row, ['Postcode (Shipping)']).trim() ||
        getFieldValue(row, ['Postcode (Billing)']).trim();
      const addrLine =
        getFieldValue(row, ['Address 1&2 (Shipping)']).trim() ||
        getFieldValue(row, ['Address 1&2 (Billing)']).trim();
      const fullAddress = [addrLine, city, province, postcode].filter(Boolean).join(', ');

      const cartDiscount = parseIdrAmount(
        getFieldValue(row, ['Cart Discount Amount(inc. tax)', 'Cart Discount Amount'])
      );
      const orderSubtotal = parseIdrAmount(getFieldValue(row, ['Order Subtotal Amount']));
      const shipAmount = parseIdrAmount(getFieldValue(row, ['Order Shipping Amount']));
      const couponCode = getFieldValue(row, ['Coupon Code']).trim();
      const paymentMethod = getFieldValue(row, ['Payment Method Title']).trim();

      const financials: OrderFinancialSummary = {
        payment_method: paymentMethod,
        subtotal_products: orderSubtotal || orderItem.subtotal || 0,
        total_discount: cartDiscount + itemDisc,
        seller_discount: cartDiscount + itemDisc,
        shopee_discount: 0,
        voucher_seller: cartDiscount,
        voucher_shopee: 0,
        coin_discount: 0,
        credit_card_discount: 0,
        shipping_paid_by_buyer: shipAmount,
        shipping_discount_est: 0,
        total_payment: orderTotal || Math.max(0, (orderSubtotal || orderItem.subtotal || 0) - cartDiscount + shipAmount),
        total_weight: '',
      };
      orderItem.order_financials = financials;

      grouped.set(orderNo, {
        order_no: orderNo,
        order_source: 'woocommerce_export',
        marketplace_status: rawOrderStatus || 'Processing',
        normalized_status: normalizedStatus,
        cancel_reason:
          normalizedStatus === 'batal' || normalizedStatus === 'pengembalian'
            ? `Status WooCommerce: ${rawOrderStatus}`
            : '',
        tracking_no: trackingNo,
        courier_raw: courierRaw,
        courier_name: courier.courierName,
        courier_group: courier.courierGroup,
        service_tier: courier.serviceTier,
        order_created_at: orderDate,
        paid_at: orderDate,
        ship_by_deadline: '',
        shipping_arranged_at: '',
        buyer_username: getFieldValue(row, ['Email (Billing)']).trim() || recipientName,
        recipient_name: recipientName,
        recipient_phone: phone,
        shipping_address: fullAddress,
        city,
        province,
        buyer_note: getFieldValue(row, ['Customer Note']).trim(),
        seller_note: couponCode ? `Kupon: ${couponCode}` : '',
        items: [orderItem],
        is_preorder: skuPreorder,
        preorder_reason: skuPreorder ? `SKU Pre-order (${skuClean})` : '',
      });
    } else {
      const sameIdx = existing.items.findIndex(
        (it) => it.sku === orderItem.sku && it.item_type === orderItem.item_type
      );
      if (sameIdx >= 0) {
        existing.items[sameIdx] = {
          ...existing.items[sameIdx],
          qty: existing.items[sameIdx].qty + orderItem.qty,
          subtotal: (existing.items[sameIdx].subtotal || 0) + (orderItem.subtotal || 0),
          seller_discount: (existing.items[sameIdx].seller_discount || 0) + (orderItem.seller_discount || 0),
        };
      } else {
        existing.items.push(orderItem);
      }

      const fin = existing.items[0]?.order_financials;
      if (fin) {
        fin.seller_discount += itemDisc;
        fin.total_discount += itemDisc;
        if (orderTotal > fin.total_payment) fin.total_payment = orderTotal;
      }
      if (skuPreorder && !existing.is_preorder) {
        existing.is_preorder = true;
        existing.preorder_reason = `SKU Pre-order (${skuClean})`;
      }
    }
  }

  const detectedMode: ShopeeImportMode = sawNonPerluDikirimAuditStatus ? 'semua_audit' : 'perlu_dikirim';

  return {
    marketplace: 'woocommerce',
    sheetName: targetSheetName,
    detectedMode,
    totalRows: rows.length,
    orders: Array.from(grouped.values()),
    hasCancelReasonColumn: detectedMode === 'semua_audit',
  };
}

export function parseWooCommerceArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  productCatalog: ProductItem[] = [],
  fileName = ''
): ParsedShopeeWorkbookResult {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const isZipOrOle =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);
  const isCsv = fileName.toLowerCase().endsWith('.csv') || !isZipOrOle;

  if (isCsv) {
    const decoded = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    const wb = XLSX.read(decoded, { type: 'string', raw: true });
    return parseWooCommerceWorkbook(wb, setup, productCatalog);
  }

  const wb = XLSX.read(bytes, { type: 'array', raw: true });
  return parseWooCommerceWorkbook(wb, setup, productCatalog);
}

// =========================================================================
// RE-IMPORT DIFF ENGINE (DUAL-MODE + TAHAN + SMART MISSING CHECK)
// =========================================================================

const ACTIVE_PRE_HANDOVER_STATUSES: OnlineWmsStatus[] = ['new', 'processing', 'packed', 'ready_pickup', 'pending'];
const IN_PROGRESS_WAREHOUSE_STATUSES: OnlineWmsStatus[] = ['processing', 'packed', 'ready_pickup', 'pending', 'handed_over'];

function isWithinArchiveWindow(
  dateStr: string,
  nowMs: number,
  daysLimit: number | null | undefined
): boolean {
  if (daysLimit === null || daysLimit === undefined) return true;
  if (daysLimit <= 0) return false;
  const ms = parseFlexibleDateMs(dateStr);
  if (ms === null) return true;
  return nowMs - ms <= daysLimit * 86400 * 1000;
}

export function buildOnlineImportPreview(
  parsed: ParsedShopeeWorkbookResult,
  existingOrders: OnlineOrder[],
  options: {
    fileName: string;
    actor: string;
    nowIso?: string;
    archiveDaysLimit?: number | null;
    handedOverResiSet?: Set<string>;
    promoGiftApplied?: PromoGiftPreviewEntry[];
  }
): OnlineImportPreview {
  const mp: OnlineMarketplace = parsed.marketplace || 'shopee';
  const mpLabel = getMarketplaceLabel(mp);
  const nowIso = options.nowIso || new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();
  const actor = options.actor || 'Admin';
  const archiveDaysLimit = options.archiveDaysLimit === undefined ? null : options.archiveDaysLimit;
  const handedOverResiSet = options.handedOverResiSet;
  const isResiAlreadyHandedOver = (resi: string): boolean => {
    const clean = String(resi || '').trim().toUpperCase();
    return Boolean(clean && handedOverResiSet && handedOverResiSet.has(clean));
  };
  const existingMap = new Map<string, OnlineOrder>();
  for (const ord of existingOrders) {
    if (ord.marketplace === mp) {
      existingMap.set(ord.order_no, ord);
    }
  }

  const newOrders: PreviewOrderDiffItem[] = [];
  const preorderOrders: PreviewOrderDiffItem[] = [];
  const resiUpdated: PreviewOrderDiffItem[] = [];
  const holdFromCancel: PreviewOrderDiffItem[] = [];
  const cancelledDirect: PreviewOrderDiffItem[] = [];
  const returnedOrders: PreviewOrderDiffItem[] = [];
  const statusProgressed: PreviewOrderDiffItem[] = [];
  const flaggedCheck: PreviewOrderDiffItem[] = [];
  const skippedOrders: PreviewOrderDiffItem[] = [];
  const unmappedSkus: Array<{ sku: string; productName: string; order_no: string }> = [];
  const ordersToUpsert: OnlineOrder[] = [];

  const WMS_STATUS_TAB_LABEL: Record<OnlineWmsStatus, string> = {
    new: 'Siap Diproses',
    preorder: 'Pre-order',
    processing: 'Sedang Diproses',
    packed: 'Sedang Diproses (Sudah Dipack)',
    ready_pickup: 'Menunggu Pickup/Drop',
    pending: 'Pending',
    hold: 'On Hold',
    check: 'Perlu Dicek',
    handed_over: 'Selesai',
    cancelled: 'Batal',
    returned: 'Pengembalian',
  };

  let skipped = 0;
  const recordSkipped = (existingOrd: OnlineOrder, note?: string) => {
    skipped++;
    const tabLabel = WMS_STATUS_TAB_LABEL[existingOrd.wms_status] || existingOrd.wms_status;
    skippedOrders.push({
      order_no: existingOrd.order_no,
      recipient_name: existingOrd.recipient_name,
      courier_name: existingOrd.courier_name,
      courier_group: existingOrd.courier_group,
      tracking_no: existingOrd.tracking_no,
      detail:
        note ||
        (existingOrd.wms_status === 'cancelled'
          ? `Sudah ada di tab ${tabLabel} · Dilewati (gunakan Pindah Status Manual bila ingin diaktifkan kembali)`
          : `Sudah ada di tab ${tabLabel} (tidak berubah)`),
      order: existingOrd,
    });
  };
  let ignoredNonActive = 0;
  let urgentResiCount = 0;
  const parsedOrderNos = new Set<string>();

  for (const p of parsed.orders) {
    parsedOrderNos.add(p.order_no);
    const existing = existingMap.get(p.order_no);

    if (!existing) {
      const hasResiFirst = Boolean(p.tracking_no);
      const isUrgentTier = p.service_tier === 'instan' || p.service_tier === 'sameday';
      const urgentResiAlert = p.normalized_status === 'perlu_dikirim' && hasResiFirst && isUrgentTier;
      if (urgentResiAlert) urgentResiCount++;

      const buildBaseOrder = (wmsStatus: OnlineWmsStatus, cancelReason = ''): OnlineOrder => ({
        id: `${mp}_${p.order_no}`,
        marketplace: mp,
        order_source: p.order_source || 'excel_import',
        order_no: p.order_no,
        tracking_no: p.tracking_no,
        courier_raw: p.courier_raw,
        courier_name: p.courier_name,
        courier_group: p.courier_group,
        service_tier: p.service_tier,
        marketplace_status: p.marketplace_status,
        wms_status: wmsStatus,
        order_created_at: p.order_created_at,
        paid_at: p.paid_at,
        ship_by_deadline: p.ship_by_deadline,
        shipping_arranged_at: p.shipping_arranged_at,
        is_preorder: wmsStatus === 'preorder' ? p.is_preorder : false,
        preorder_reason: wmsStatus === 'preorder' ? p.preorder_reason : '',
        has_resi_on_first_import: hasResiFirst,
        urgent_resi_alert: urgentResiAlert,
        is_manual_edited: false,
        manual_edit_logs: [],
        hold_reason: '',
        hold_detected_stage: '',
        check_reason: '',
        cancel_reason: cancelReason,
        pending_reason: '',
        pending_at: '',
        pending_by: '',
        daily_seq_date: '',
        daily_seq_no: null,
        batch_id: '',
        basket_code: '',
        buyer_username: p.buyer_username,
        recipient_name: p.recipient_name,
        recipient_phone: p.recipient_phone,
        shipping_address: p.shipping_address,
        city: p.city,
        province: p.province,
        buyer_note: p.buyer_note,
        seller_note: p.seller_note,
        items: p.items,
        last_import_mode: parsed.detectedMode,
        last_imported_at: nowIso,
        imported_by: actor,
        created_at: nowIso,
        updated_at: nowIso,
      });

      // A. Pesanan aktif (Perlu Dikirim): WAJIB antre ke Siap Diproses / Pre-order dulu (kecuali resi sudah tercatat serah terima kurir / terkirim)
      if (p.normalized_status === 'perlu_dikirim') {
        if (isResiAlreadyHandedOver(p.tracking_no)) {
          const created = buildBaseOrder('handed_over');
          ordersToUpsert.push(created);
          statusProgressed.push({
            order_no: created.order_no,
            recipient_name: created.recipient_name,
            courier_name: created.courier_name,
            courier_group: created.courier_group,
            tracking_no: created.tracking_no,
            detail: `Resi sudah terkirim/serah terima kurir (${p.tracking_no}) · Otomatis masuk tab Selesai`,
            order: created,
          });
          continue;
        }
        for (const it of p.items) {
          if (it.item_type === 'sale' && !it.is_master_mapped) {
            unmappedSkus.push({ sku: it.sku, productName: it.nama_produk, order_no: p.order_no });
          }
        }
        const initialStatus: OnlineWmsStatus = p.is_preorder ? 'preorder' : 'new';
        const created = buildBaseOrder(initialStatus);
        ordersToUpsert.push(created);
        const previewEntry: PreviewOrderDiffItem = {
          order_no: p.order_no,
          recipient_name: p.recipient_name,
          courier_name: p.courier_name,
          courier_group: p.courier_group,
          tracking_no: p.tracking_no,
          urgent: urgentResiAlert,
          detail: p.is_preorder
            ? `Pre-order (${p.preorder_reason})`
            : urgentResiAlert
              ? 'Sudah ada resi (Mendesak) · Wajib ceklis & picking di Siap Diproses'
              : hasResiFirst
                ? 'Sudah ada resi · Masuk Siap Diproses untuk ceklis & picking'
                : 'Siap diproses',
          order: created,
        };
        if (p.is_preorder) preorderOrders.push(previewEntry);
        else newOrders.push(previewEntry);
        continue;
      }

      // B. Riwayat dari Tab Semua: langsung masuk tab arsip masing-masing (tidak mengotori Siap Diproses)
      const refDate = p.paid_at || p.order_created_at;
      if (!isWithinArchiveWindow(refDate, nowMs, archiveDaysLimit)) {
        ignoredNonActive++;
        continue;
      }

      if (isShippedOrDeliveredStatus(p.normalized_status)) {
        const created = buildBaseOrder('handed_over');
        ordersToUpsert.push(created);
        statusProgressed.push({
          order_no: created.order_no,
          recipient_name: created.recipient_name,
          courier_name: created.courier_name,
          courier_group: created.courier_group,
          tracking_no: created.tracking_no,
          detail: `Terkirim (${p.marketplace_status}) · Otomatis masuk tab Selesai`,
          order: created,
        });
        continue;
      }

      if (p.normalized_status === 'batal') {
        const reason = p.cancel_reason || `Dibatalkan di ${mpLabel}`;
        const created = buildBaseOrder('cancelled', reason);
        ordersToUpsert.push(created);
        cancelledDirect.push({
          order_no: created.order_no,
          recipient_name: created.recipient_name,
          courier_name: created.courier_name,
          courier_group: created.courier_group,
          tracking_no: created.tracking_no,
          detail: `Riwayat baru · Masuk tab Batal (${reason})`,
          order: created,
        });
        continue;
      }

      if (p.normalized_status === 'pengembalian') {
        const reason = p.cancel_reason || p.marketplace_status || 'Pengembalian barang';
        const created = buildBaseOrder('returned', reason);
        ordersToUpsert.push(created);
        returnedOrders.push({
          order_no: created.order_no,
          recipient_name: created.recipient_name,
          courier_name: created.courier_name,
          courier_group: created.courier_group,
          tracking_no: created.tracking_no,
          detail: `Riwayat baru · Masuk tab Pengembalian (${reason})`,
          order: created,
        });
        continue;
      }

      ignoredNonActive++;
      continue;
    }

    // Existing order rules
    // 0. Pengembalian barang
    if (p.normalized_status === 'pengembalian') {
      if (existing.wms_status === 'returned') {
        recordSkipped(existing);
        continue;
      }
      const existingReasonClean =
        existing.cancel_reason && !isShopeeReturnWindowNotice(existing.cancel_reason)
          ? existing.cancel_reason
          : '';
      const mpStatusReason = !isShopeeReturnWindowNotice(p.marketplace_status)
        ? p.marketplace_status
        : '';
      const reason = p.cancel_reason || existingReasonClean || mpStatusReason || 'Pengembalian barang';
      const updated: OnlineOrder = {
        ...existing,
        marketplace_status: p.marketplace_status,
        cancel_reason: reason,
        tracking_no: existing.tracking_no || p.tracking_no,
        wms_status: 'returned',
        last_import_mode: parsed.detectedMode,
        last_imported_at: nowIso,
        imported_by: actor,
        updated_at: nowIso,
      };
      ordersToUpsert.push(updated);
      returnedOrders.push({
        order_no: updated.order_no,
        recipient_name: updated.recipient_name,
        courier_name: updated.courier_name,
        courier_group: updated.courier_group,
        tracking_no: updated.tracking_no,
        detail: `Status Pengembalian (${reason})`,
        order: updated,
      });
      continue;
    }

    // 1. Pembatalan terdeteksi -> TAHAN jika sudah masuk proses gudang
    if (p.normalized_status === 'batal') {
      if (existing.wms_status === 'cancelled' || existing.wms_status === 'hold') {
        recordSkipped(existing);
        continue;
      }

      const wasInProgress =
        IN_PROGRESS_WAREHOUSE_STATUSES.includes(existing.wms_status) ||
        (existing.wms_status === 'check' && Boolean(existing.batch_id || existing.daily_seq_no));

      if (wasInProgress) {
        const reason = p.cancel_reason || `Pesanan dibatalkan di ${mpLabel} saat sudah masuk proses gudang`;
        const updated: OnlineOrder = {
          ...existing,
          marketplace_status: p.marketplace_status,
          cancel_reason: p.cancel_reason || existing.cancel_reason,
          hold_detected_stage: existing.wms_status,
          hold_reason: reason,
          wms_status: 'hold',
          last_import_mode: parsed.detectedMode,
          last_imported_at: nowIso,
          imported_by: actor,
          updated_at: nowIso,
        };
        ordersToUpsert.push(updated);
        holdFromCancel.push({
          order_no: updated.order_no,
          recipient_name: updated.recipient_name,
          courier_name: updated.courier_name,
          courier_group: updated.courier_group,
          tracking_no: updated.tracking_no,
          urgent: true,
          detail: `On Hold dari tahap "${existing.wms_status}" · ${reason}`,
          order: updated,
        });
      } else {
        const updated: OnlineOrder = {
          ...existing,
          marketplace_status: p.marketplace_status,
          cancel_reason: p.cancel_reason || existing.cancel_reason || 'Dibatalkan sebelum dipicking',
          wms_status: 'cancelled',
          last_import_mode: parsed.detectedMode,
          last_imported_at: nowIso,
          imported_by: actor,
          updated_at: nowIso,
        };
        ordersToUpsert.push(updated);
        cancelledDirect.push({
          order_no: updated.order_no,
          recipient_name: updated.recipient_name,
          courier_name: updated.courier_name,
          courier_group: updated.courier_group,
          tracking_no: updated.tracking_no,
          detail: updated.cancel_reason,
          order: updated,
        });
      }
      continue;
    }

    // 2. Status sudah terkirim/dikirim di marketplace ATAU resinya sudah tercatat serah terima kurir -> otomatis masuk tab Selesai
    const nextTrackingForProgressed = existing.tracking_no || p.tracking_no;
    const isMatchedHandoverByResi =
      p.normalized_status === 'perlu_dikirim' &&
      isResiAlreadyHandedOver(nextTrackingForProgressed);
    if (isShippedOrDeliveredStatus(p.normalized_status) || isMatchedHandoverByResi) {
      const nextTracking = nextTrackingForProgressed;
      const isLegacyReturnWindowBug =
        existing.wms_status === 'returned' &&
        (isShopeeReturnWindowNotice(existing.marketplace_status) ||
          isShopeeReturnWindowNotice(existing.cancel_reason));
      const shouldResolveCheckOrAdvance =
        isLegacyReturnWindowBug ||
        existing.wms_status === 'check' ||
        existing.wms_status === 'new' ||
        existing.wms_status === 'preorder' ||
        existing.wms_status === 'processing' ||
        existing.wms_status === 'packed' ||
        existing.wms_status === 'ready_pickup' ||
        existing.wms_status === 'pending';

      if (
        existing.marketplace_status === p.marketplace_status &&
        existing.tracking_no === nextTracking &&
        !shouldResolveCheckOrAdvance
      ) {
        recordSkipped(existing);
        continue;
      }

      const nextStatus: OnlineWmsStatus =
        existing.wms_status === 'hold'
          ? 'hold'
          : shouldResolveCheckOrAdvance
            ? 'handed_over'
            : existing.wms_status;

      const updated: OnlineOrder = {
        ...existing,
        marketplace_status: p.marketplace_status,
        tracking_no: nextTracking,
        shipping_arranged_at: p.shipping_arranged_at || existing.shipping_arranged_at,
        wms_status: nextStatus,
        check_reason: nextStatus === 'handed_over' ? '' : existing.check_reason,
        pending_reason: nextStatus === 'handed_over' ? '' : existing.pending_reason,
        cancel_reason:
          isLegacyReturnWindowBug && isShopeeReturnWindowNotice(existing.cancel_reason)
            ? ''
            : existing.cancel_reason,
        last_import_mode: parsed.detectedMode,
        last_imported_at: nowIso,
        imported_by: actor,
        updated_at: nowIso,
      };
      ordersToUpsert.push(updated);
      statusProgressed.push({
        order_no: updated.order_no,
        recipient_name: updated.recipient_name,
        courier_name: updated.courier_name,
        courier_group: updated.courier_group,
        tracking_no: updated.tracking_no,
        detail: isMatchedHandoverByResi
          ? `Resi sudah serah terima kurir (${nextTracking}) · Otomatis pindah ke tab Selesai`
          : `Status ${mpLabel}: ${p.marketplace_status} · Otomatis masuk tab Selesai`,
        order: updated,
      });
      continue;
    }

    // 3. Masih Perlu Dikirim -> lengkapi resi, lengkapi alamat lengkap jika baru tersedia, atau tandai perubahan resi
    // PENTING (Alur Baku 5 Tahap):
    // - Pesanan di Siap Diproses ('new') TIDAK boleh loncat meski resi terbit (harus lewat Proses Batch dulu).
    // - Pesanan di Sedang Diproses ('processing') TIDAK boleh loncat ke 'ready_pickup' hanya karena resi terbit;
    //   perpindahan ke Menunggu Pickup/Drop ('ready_pickup') HANYA melalui Scan Packing CCTV.
    if (p.normalized_status === 'perlu_dikirim') {
      const incomingHasRichAddress =
        Boolean(p.shipping_address) &&
        p.shipping_address.trim().toLowerCase() !== (p.city || '').trim().toLowerCase() &&
        p.shipping_address.length > (existing.shipping_address || '').length;
      const existingHasOnlyCityOrEmpty =
        !existing.shipping_address ||
        existing.shipping_address.trim().toLowerCase() === (existing.city || '').trim().toLowerCase();
      const enrichedAddrPatch: Partial<OnlineOrder> =
        incomingHasRichAddress && existingHasOnlyCityOrEmpty
          ? {
              shipping_address: p.shipping_address,
              city: p.city || existing.city,
              recipient_name: p.recipient_name || existing.recipient_name,
              recipient_phone: p.recipient_phone || existing.recipient_phone,
              buyer_username: existing.buyer_username || p.buyer_username,
            }
          : {};

      const incomingResi = p.tracking_no;
      const prevResi = existing.tracking_no;
      const isRecoverableCheck = existing.wms_status === 'check';
      const hasBatchForRecovery = Boolean(existing.batch_id || existing.daily_seq_no);
      const effectiveResiAfter = incomingResi || prevResi;
      const recoveredStatusFromCheck: OnlineWmsStatus = !hasBatchForRecovery ? 'new' : 'processing';
      const recoveredTabLabel = recoveredStatusFromCheck === 'processing' ? 'Sedang Diproses' : 'Siap Diproses';

      if (!prevResi && incomingResi) {
        const nextStatus: OnlineWmsStatus = isRecoverableCheck ? recoveredStatusFromCheck : existing.wms_status;
        const updated: OnlineOrder = {
          ...existing,
          ...enrichedAddrPatch,
          tracking_no: incomingResi,
          shipping_arranged_at: p.shipping_arranged_at || existing.shipping_arranged_at,
          marketplace_status: p.marketplace_status,
          wms_status: nextStatus,
          check_reason: isRecoverableCheck ? '' : existing.check_reason,
          last_import_mode: parsed.detectedMode,
          last_imported_at: nowIso,
          imported_by: actor,
          updated_at: nowIso,
        };
        ordersToUpsert.push(updated);
        resiUpdated.push({
          order_no: updated.order_no,
          recipient_name: updated.recipient_name,
          courier_name: updated.courier_name,
          courier_group: updated.courier_group,
          tracking_no: incomingResi,
          detail: isRecoverableCheck
            ? `Resi dilengkapi (${incomingResi}) · Dipulihkan dari Perlu Dicek ke ${recoveredTabLabel}`
            : `Resi dilengkapi: ${incomingResi}`,
          order: updated,
        });
      } else if (prevResi && incomingResi && prevResi !== incomingResi) {
        // Perubahan resi (mis. Instan/Same Day request pickup ulang atau ganti driver):
        // Otomatis perbarui resi pada tab asalnya tanpa memindahkannya ke "Perlu Dicek" atau melompati tahap.
        const nextStatus: OnlineWmsStatus =
          existing.wms_status === 'hold'
            ? 'hold'
            : isRecoverableCheck
              ? recoveredStatusFromCheck
              : existing.wms_status;
        const prevLogs = Array.isArray(existing.manual_edit_logs) ? existing.manual_edit_logs : [];
        const nextLogs: ManualEditLog[] = [
          ...prevLogs,
          {
            timestamp: nowIso,
            actor,
            reason: `Resi diperbarui otomatis saat impor ${mpLabel}`,
            field: 'tracking_no',
            old_value: prevResi,
            new_value: incomingResi,
            old_items: [],
            new_items: [],
          },
        ];
        const updated: OnlineOrder = {
          ...existing,
          ...enrichedAddrPatch,
          tracking_no: incomingResi,
          shipping_arranged_at: p.shipping_arranged_at || existing.shipping_arranged_at,
          wms_status: nextStatus,
          check_reason: isRecoverableCheck && nextStatus !== 'check' ? '' : existing.check_reason,
          manual_edit_logs: nextLogs,
          marketplace_status: p.marketplace_status,
          last_import_mode: parsed.detectedMode,
          last_imported_at: nowIso,
          imported_by: actor,
          updated_at: nowIso,
        };
        ordersToUpsert.push(updated);
        const detail =
          existing.wms_status === 'ready_pickup'
            ? `Resi diperbarui (${prevResi} → ${incomingResi}) · Cek ganti label fisik bila sudah dicetak`
            : isRecoverableCheck
              ? `Resi diperbarui (${prevResi} → ${incomingResi}) · Dipulihkan dari Perlu Dicek ke ${recoveredTabLabel}`
              : `Resi diperbarui (${prevResi} → ${incomingResi})`;
        resiUpdated.push({
          order_no: updated.order_no,
          recipient_name: updated.recipient_name,
          courier_name: updated.courier_name,
          courier_group: updated.courier_group,
          tracking_no: incomingResi,
          detail,
          order: updated,
        });
      } else if (isRecoverableCheck) {
        const updated: OnlineOrder = {
          ...existing,
          ...enrichedAddrPatch,
          tracking_no: effectiveResiAfter,
          shipping_arranged_at: p.shipping_arranged_at || existing.shipping_arranged_at,
          marketplace_status: p.marketplace_status,
          wms_status: recoveredStatusFromCheck,
          check_reason: '',
          last_import_mode: parsed.detectedMode,
          last_imported_at: nowIso,
          imported_by: actor,
          updated_at: nowIso,
        };
        ordersToUpsert.push(updated);
        statusProgressed.push({
          order_no: updated.order_no,
          recipient_name: updated.recipient_name,
          courier_name: updated.courier_name,
          courier_group: updated.courier_group,
          tracking_no: updated.tracking_no,
          detail: `Aktif kembali (${p.marketplace_status}) · Dipulihkan dari Perlu Dicek ke ${recoveredTabLabel}`,
          order: updated,
        });
      } else if (Object.keys(enrichedAddrPatch).length > 0) {
        const updated: OnlineOrder = {
          ...existing,
          ...enrichedAddrPatch,
          last_import_mode: parsed.detectedMode,
          last_imported_at: nowIso,
          imported_by: actor,
          updated_at: nowIso,
        };
        ordersToUpsert.push(updated);
        resiUpdated.push({
          order_no: updated.order_no,
          recipient_name: updated.recipient_name,
          courier_name: updated.courier_name,
          courier_group: updated.courier_group,
          tracking_no: updated.tracking_no,
          detail: 'Alamat pengiriman lengkap dilengkapi dari file Alamat',
          order: updated,
        });
      } else {
        recordSkipped(existing);
      }
      continue;
    }

    recordSkipped(existing);
  }

  // 4. Smart Missing-Order Detection saat impor Tab "Perlu Dikirim"
  // PENTING: Ekspor Website (`order-invoice.xls`) bersifat parsial/terfilter per tanggal atau pilihan admin,
  // bukan snapshot penuh seluruh antrean aktif — dilarang menandai pesanan lain sebagai "Perlu Dicek".
  if (parsed.detectedMode === 'perlu_dikirim' && parsed.orders.length > 0 && mp !== 'website') {
    // Jika TikTok mengekspor sub-tab "Menunggu pengiriman" saja (belum ada resi & belum termasuk "Menunggu pengambilan"),
    // pesanan yang sudah diproses batch ('processing'/'packed'/'ready_pickup') wajar berpindah ke "Menunggu pengambilan"
    // sambil menunggu impor "Tab Semua" untuk menyinkronkan nomor resi bagi petugas packing — jangan ditandai "Perlu Dicek".
    const isTikTokAwaitingShipmentOnly =
      mp === 'tiktok' &&
      parsed.orders.every(
        (o) =>
          !o.tracking_no &&
          o.marketplace_status.toLowerCase().includes('menunggu pengiriman')
      );

    for (const existing of existingMap.values()) {
      if (
        ACTIVE_PRE_HANDOVER_STATUSES.includes(existing.wms_status) &&
        !parsedOrderNos.has(existing.order_no)
      ) {
        if (
          isTikTokAwaitingShipmentOnly &&
          (existing.wms_status === 'processing' ||
            existing.wms_status === 'packed' ||
            existing.wms_status === 'ready_pickup')
        ) {
          continue;
        }
        if (isResiAlreadyHandedOver(existing.tracking_no)) {
          const updated: OnlineOrder = {
            ...existing,
            wms_status: 'handed_over',
            check_reason: '',
            pending_reason: '',
            last_import_mode: parsed.detectedMode,
            last_imported_at: nowIso,
            imported_by: actor,
            updated_at: nowIso,
          };
          ordersToUpsert.push(updated);
          statusProgressed.push({
            order_no: updated.order_no,
            recipient_name: updated.recipient_name,
            courier_name: updated.courier_name,
            courier_group: updated.courier_group,
            tracking_no: updated.tracking_no,
            detail: `Hilang dari Perlu Dikirim & resi sudah serah terima (${existing.tracking_no}) · Otomatis pindah ke tab Selesai`,
            order: updated,
          });
          continue;
        }
        const reason = 'Hilang dari file Perlu Dikirim — cek apakah dibatalkan atau sudah terkirim';
        const updated: OnlineOrder = {
          ...existing,
          wms_status: 'check',
          check_reason: reason,
          last_import_mode: parsed.detectedMode,
          last_imported_at: nowIso,
          imported_by: actor,
          updated_at: nowIso,
        };
        ordersToUpsert.push(updated);
        flaggedCheck.push({
          order_no: updated.order_no,
          recipient_name: updated.recipient_name,
          courier_name: updated.courier_name,
          courier_group: updated.courier_group,
          tracking_no: updated.tracking_no,
          detail: reason,
          order: updated,
        });
      }
    }
  }

  const promoGiftApplied = options.promoGiftApplied || [];
  const promoGiftOrderNos = new Set(
    promoGiftApplied.filter((e) => e.assigned.length > 0).map((e) => e.order_no)
  );
  const promoGiftOutOfStockOrderNos = new Set(
    promoGiftApplied.filter((e) => e.out_of_stock).map((e) => e.order_no)
  );

  const summary: OnlineImportSummary = {
    newOrders: newOrders.length,
    preorderOrders: preorderOrders.length,
    resiUpdated: resiUpdated.length,
    holdFromCancel: holdFromCancel.length,
    cancelledDirect: cancelledDirect.length,
    returnedOrders: returnedOrders.length,
    statusProgressed: statusProgressed.length,
    flaggedCheck: flaggedCheck.length,
    skipped,
    ignoredNonActive,
    unmappedSkuCount: unmappedSkus.length,
    urgentResiCount,
    ...(promoGiftApplied.length > 0
      ? {
          promoGiftOrders: promoGiftOrderNos.size,
          promoGiftOutOfStock: promoGiftOutOfStockOrderNos.size,
        }
      : {}),
  };

  return {
    fileName: options.fileName,
    marketplace: mp,
    detectedMode: parsed.detectedMode,
    totalRows: parsed.totalRows,
    totalOrdersInFile: parsed.orders.length,
    summary,
    newOrders,
    preorderOrders,
    resiUpdated,
    holdFromCancel,
    cancelledDirect,
    returnedOrders,
    statusProgressed,
    flaggedCheck,
    skippedOrders,
    unmappedSkus,
    ordersToUpsert,
    promoGiftApplied,
  };
}

/**
 * Mengevaluasi promo freegift khusus Website & WooCommerce terhadap stok gudang fisik live
 * (Priority 1-3, dikurangi reservasi picking berjalan). Zero-egress jika tidak ada promo aktif
 * atau tidak ada pesanan baru yang memenuhi syarat.
 */
export async function evaluatePromoFreegiftForImport(
  parsed: ParsedShopeeWorkbookResult,
  existingOrders: OnlineOrder[],
  setup: OnlineFulfilmentSetup,
  productCatalog: ProductItem[] = []
): Promise<{ parsed: ParsedShopeeWorkbookResult; promoGiftApplied: PromoGiftPreviewEntry[] }> {
  const res = await applyPromoFreegiftRulesToOrders({
    marketplace: parsed.marketplace || 'shopee',
    parsedOrders: parsed.orders,
    existingOrders,
    setup,
    productCatalog,
    fetchStockRows: async (skus) =>
      fetchStockForSkus(skus, { forceRefresh: true }).then((rows) =>
        rows.map((r) => ({
          sku: r.sku,
          lokasi: r.lokasi,
          area: r.area,
          sisa_stok: r.sisa_stok,
        }))
      ),
    fetchReservedQtyBySku: async (skus) => {
      const map = await fetchActivePickingReservationsForSkus(skus, [], { forceRefresh: true });
      const totals = new Map<string, number>();
      for (const [sku, entry] of map.entries()) {
        totals.set(sku, Math.max(0, Number(entry?.totalReserved) || 0));
      }
      return totals;
    },
    getPriority: (lok, area) => getPickingPriority(lok, area),
    getArea: (lok, area) => getAreaFromLokasi(lok, area),
  });

  return {
    parsed:
      res.promoGiftApplied.length > 0 ? { ...parsed, orders: res.orders } : parsed,
    promoGiftApplied: res.promoGiftApplied,
  };
}

// =========================================================================
// SUPABASE PERSISTENCE (WITH WATERMARK GATE + INDEXEDDB + FALLBACK DOCS)
// =========================================================================

async function readIdbOrdersSnapshot(marketplace: OnlineMarketplace = 'shopee'): Promise<{
  orders: OnlineOrder[];
  watermark: string;
  count: number;
  archiveCounts?: OnlineArchiveCounts;
} | null> {
  try {
    const meta = await getLocalDbMeta<{
      orders: OnlineOrder[];
      watermark: string;
      count: number;
      archiveCounts?: OnlineArchiveCounts;
    }>(getIdbOrdersKey(marketplace));
    if (meta && Array.isArray(meta.orders)) return meta;
  } catch {}
  return null;
}

async function writeIdbOrdersSnapshot(
  orders: OnlineOrder[],
  watermark: string,
  totalDbCount?: number,
  archiveCounts?: OnlineArchiveCounts,
  marketplace: OnlineMarketplace = 'shopee'
): Promise<void> {
  try {
    await setLocalDbMeta(getIdbOrdersKey(marketplace), {
      orders,
      watermark,
      count: typeof totalDbCount === 'number' ? totalDbCount : orders.length,
      archiveCounts,
      savedAt: Date.now(),
    });
  } catch {}
}

export function resolveOnlineWaGroupTarget(
  setup?: Partial<OnlineFulfilmentSetup> | null,
  override?: string
): string {
  return (
    String(override || '').trim() ||
    String(setup?.onlineWaGroupTarget || '').trim() ||
    DEFAULT_ONLINE_PICKING_WA_GROUP
  );
}

export function resolveBlokFWaGroupTarget(
  setup?: Partial<OnlineFulfilmentSetup> | null,
  override?: string
): string {
  return (
    String(override || '').trim() ||
    String(setup?.blokFWaGroupTarget || '').trim() ||
    DEFAULT_BLOK_F_PICKING_WA_GROUP
  );
}

export function normalizeOnlineFulfilmentSetup(
  raw?: Partial<OnlineFulfilmentSetup> | null
): OnlineFulfilmentSetup {
  const parsed = raw || {};
  const normalizedAliases: Record<string, string> = {};
  if (parsed.storeCodeAliases && typeof parsed.storeCodeAliases === 'object') {
    for (const [k, v] of Object.entries(parsed.storeCodeAliases)) {
      const cleanKey = String(k || '').trim().toUpperCase();
      const cleanVal = String(v || '').trim().toUpperCase();
      if (cleanKey && cleanVal) normalizedAliases[cleanKey] = cleanVal;
    }
  } else {
    normalizedAliases.PANAKKUKANG_MALL_MAKASSAR = 'PNK';
  }
  registerCustomStoreCodeAliases(normalizedAliases);
  return {
    ...DEFAULT_ONLINE_FULFILMENT_SETUP,
    ...parsed,
    storeCodeAliases: normalizedAliases,
    onlineWaGroupTarget: resolveOnlineWaGroupTarget(parsed),
    blokFWaGroupTarget: resolveBlokFWaGroupTarget(parsed),
    importStaleness: {
      ...DEFAULT_ONLINE_FULFILMENT_SETUP.importStaleness,
      ...(parsed.importStaleness || {}),
    },
    promoFreegiftRules: Array.isArray(parsed.promoFreegiftRules)
      ? parsed.promoFreegiftRules
          .filter((r) => r && typeof r === 'object' && r.id)
          .map((r) => ({
            id: String(r.id),
            name: String(r.name || 'Promo Freegift').trim() || 'Promo Freegift',
            enabled: r.enabled !== false,
            channels:
              Array.isArray(r.channels) && r.channels.length > 0
                ? r.channels.filter(
                    (c): c is PromoFreegiftChannel => c === 'website' || c === 'woocommerce'
                  )
                : ['website', 'woocommerce'],
            startDate: String(r.startDate || '').trim(),
            endDate: String(r.endDate || '').trim(),
            minPurchaseAmount: Math.max(0, Number(r.minPurchaseAmount) || 0),
            isMultiple: Boolean(r.isMultiple),
            applyToAllProducts: Boolean(r.applyToAllProducts),
            eligibleSkus: Array.isArray(r.eligibleSkus)
              ? Array.from(
                  new Set(
                    r.eligibleSkus
                      .map((s) => String(s || '').trim().toUpperCase())
                      .filter(Boolean)
                  )
                )
              : [],
            giftSkus: Array.isArray(r.giftSkus)
              ? Array.from(
                  new Set(
                    r.giftSkus
                      .map((s) => String(s || '').trim().toUpperCase())
                      .filter(Boolean)
                  )
                )
              : [],
          }))
      : [],
  };
}

export async function fetchOnlineFulfilmentSetup(forceRefresh = false): Promise<OnlineFulfilmentSetup> {
  if (!forceRefresh && setupMemoryCache && Date.now() - setupMemoryCache.ts < SWR_TTL_MS) {
    return setupMemoryCache.setup;
  }
  if (!forceRefresh && inflightSetupPromise) {
    return inflightSetupPromise;
  }

  const run = async (): Promise<OnlineFulfilmentSetup> => {
    if (forceRefresh) {
      setupTableModeKnown = null;
    }

    const idbSnap = await getLocalDbMeta<{ setup: OnlineFulfilmentSetup; watermark: string }>(IDB_SETUP_KEY);

    // 1. Prioritaskan tabel dedicated online_fulfilment_setup di Supabase B
    if (setupTableModeKnown !== 'system_docs') {
      try {
        if (!forceRefresh && idbSnap?.setup) {
          const wm = await fetchFulfilmentWatermark(
            'online_fulfilment_setup',
            'updated_at',
            'id=eq.default'
          );
          if (wm && wm.latestMarker && wm.latestMarker === idbSnap.watermark) {
            setupTableModeKnown = 'table';
            const normalizedSnap = normalizeOnlineFulfilmentSetup(idbSnap.setup);
            setupMemoryCache = { setup: normalizedSnap, watermark: wm.latestMarker, ts: Date.now() };
            return normalizedSnap;
          }
        }

        const rows = await fulfilmentSupabaseFetch<
          Array<{ id: string; config: Partial<OnlineFulfilmentSetup>; updated_at?: string }>
        >('online_fulfilment_setup', 'GET', null, 'id=eq.default&select=id,config,updated_at&limit=1');
        setupTableModeKnown = 'table';
        if (Array.isArray(rows) && rows.length > 0 && rows[0]?.config) {
          const parsed = rows[0].config;
          const merged: OnlineFulfilmentSetup = {
            ...normalizeOnlineFulfilmentSetup(parsed),
            updated_at: rows[0].updated_at || parsed.updated_at,
          };
          const wm = rows[0].updated_at || '';
          setupMemoryCache = { setup: merged, watermark: wm, ts: Date.now() };
          await setLocalDbMeta(IDB_SETUP_KEY, { setup: merged, watermark: wm });
          return merged;
        }
      } catch (err) {
        if (!isMissingTableError(err)) {
          console.warn('[OnlineFulfilment] Gagal memuat setup dari Supabase B:', err);
        } else {
          setupTableModeKnown = 'system_docs';
        }
      }
    }

    // 2. Fallback aman ke wms_system_docs di Supabase Utama
    try {
      if (!forceRefresh && idbSnap?.setup) {
        const wm = await fetchSupabaseWatermark(
          'wms_system_docs',
          'updated_at',
          `section_id=eq.${encodeURIComponent(DOCS_SECTION_SETUP)}`
        );
        if (wm && wm.latestMarker && wm.latestMarker === idbSnap.watermark) {
          const normalizedSnap = normalizeOnlineFulfilmentSetup(idbSnap.setup);
          setupMemoryCache = { setup: normalizedSnap, watermark: wm.latestMarker, ts: Date.now() };
          return normalizedSnap;
        }
      }

      const docs = await getSystemDocs(DOCS_SECTION_SETUP, true);
      if (docs.length > 0 && docs[0].content) {
        const parsed = JSON.parse(docs[0].content) as Partial<OnlineFulfilmentSetup>;
        const merged: OnlineFulfilmentSetup = {
          ...normalizeOnlineFulfilmentSetup(parsed),
          updated_at: docs[0].updated_at,
        };
        const wm = docs[0].updated_at || '';
        setupMemoryCache = { setup: merged, watermark: wm, ts: Date.now() };
        await setLocalDbMeta(IDB_SETUP_KEY, { setup: merged, watermark: wm });
        return merged;
      }
    } catch (err) {
      console.warn('[OnlineFulfilment] Gagal memuat setup dari cloud, memakai default:', err);
    }

    if (idbSnap?.setup) return normalizeOnlineFulfilmentSetup(idbSnap.setup);
    const defaultNorm = normalizeOnlineFulfilmentSetup(DEFAULT_ONLINE_FULFILMENT_SETUP);
    setupMemoryCache = { setup: defaultNorm, watermark: '', ts: Date.now() };
    return defaultNorm;
  };

  inflightSetupPromise = run().finally(() => {
    inflightSetupPromise = null;
  });
  return inflightSetupPromise;
}

export async function saveOnlineFulfilmentSetup(
  setup: OnlineFulfilmentSetup,
  actor: string
): Promise<OnlineFulfilmentSetup> {
  const updatedAt = new Date().toISOString();
  const payload: OnlineFulfilmentSetup = {
    ...setup,
    updated_at: updatedAt,
  };
  registerCustomStoreCodeAliases(payload.storeCodeAliases || BUILTIN_STORE_CODE_ALIASES);

  if (setupTableModeKnown !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch(
        'online_fulfilment_setup',
        'POST',
        [
          {
            id: 'default',
            config: payload,
            updated_by: actor || 'Admin',
            updated_at: updatedAt,
          },
        ],
        'on_conflict=id',
        false
      );
      setupTableModeKnown = 'table';
      setupMemoryCache = { setup: payload, watermark: updatedAt, ts: Date.now() };
      await setLocalDbMeta(IDB_SETUP_KEY, { setup: payload, watermark: updatedAt });
      return payload;
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      setupTableModeKnown = 'system_docs';
    }
  }

  await saveSystemDoc({
    section_id: DOCS_SECTION_SETUP,
    content: JSON.stringify(payload),
    updated_by: actor || 'Admin',
    updated_at: updatedAt,
  });
  setupMemoryCache = { setup: payload, watermark: updatedAt, ts: Date.now() };
  await setLocalDbMeta(IDB_SETUP_KEY, { setup: payload, watermark: updatedAt });
  return payload;
}

export async function fetchOnlineOrders(
  forceRefresh = false,
  marketplace: OnlineMarketplace = 'shopee',
  options?: { bypassMemorySwr?: boolean }
): Promise<{
  orders: OnlineOrder[];
  storageMode: 'table' | 'system_docs';
  archiveCounts?: OnlineArchiveCounts;
  watermark?: string;
  changed?: boolean;
}> {
  const mp = marketplace || 'shopee';
  const bypassMemorySwr = Boolean(options?.bypassMemorySwr);
  const memCache = ordersMemoryCacheMap.get(mp);
  if (!forceRefresh && !bypassMemorySwr && memCache && Date.now() - memCache.ts < SWR_TTL_MS) {
    return {
      orders: memCache.orders,
      storageMode: memCache.storageMode,
      archiveCounts: memCache.archiveCounts,
      watermark: memCache.watermark,
      changed: false,
    };
  }
  const inflight = inflightOrdersPromiseMap.get(mp);
  if (!forceRefresh && !bypassMemorySwr && inflight) {
    return inflight;
  }

  const run = async (): Promise<{
    orders: OnlineOrder[];
    storageMode: 'table' | 'system_docs';
    archiveCounts?: OnlineArchiveCounts;
    watermark?: string;
    changed?: boolean;
  }> => {
    if (forceRefresh) {
      tableModeKnown = null;
    }
    const idbSnap = await readIdbOrdersSnapshot(mp);
    const mpFilter = `marketplace=eq.${encodeURIComponent(mp)}`;

    // 1. Coba tabel dedicated public.online_orders di Supabase B
    if (tableModeKnown !== 'system_docs') {
      try {
        const wm = await fetchFulfilmentWatermark('online_orders', 'updated_at', mpFilter);
        if (!forceRefresh && idbSnap && wm && wm.totalCount === idbSnap.count && wm.latestMarker === idbSnap.watermark) {
          tableModeKnown = 'table';
          ordersMemoryCacheMap.set(mp, {
            orders: idbSnap.orders,
            storageMode: 'table',
            watermark: wm.latestMarker,
            count: wm.totalCount,
            archiveCounts: idbSnap.archiveCounts,
            ts: Date.now(),
          });
          return {
            orders: idbSnap.orders,
            storageMode: 'table',
            archiveCounts: idbSnap.archiveCounts,
            watermark: wm.latestMarker,
            changed: false,
          };
        }

        // Incremental delta path when local IDB snapshot & watermark exist and no deletion occurred
        if (
          !forceRefresh &&
          idbSnap &&
          idbSnap.watermark &&
          idbSnap.orders.length > 0 &&
          (!wm || wm.totalCount < 0 || wm.totalCount >= idbSnap.count)
        ) {
          const deltaRows = await fulfilmentSupabaseFetch<OnlineOrder[]>(
            'online_orders',
            'GET',
            null,
            `select=${ORDERS_SELECT_COLS}&${mpFilter}&updated_at=gte.${encodeURIComponent(idbSnap.watermark)}&order=updated_at.asc&limit=500`
          );

          if (Array.isArray(deltaRows) && deltaRows.length < 500) {
            const mergedMap = new Map<string, OnlineOrder>();
            for (const o of idbSnap.orders) mergedMap.set(o.id, o);
            let touchesArchive = false;
            for (const r of deltaRows) {
              mergedMap.set(r.id, r);
              if (
                r.wms_status === 'handed_over' ||
                r.wms_status === 'cancelled' ||
                r.wms_status === 'returned'
              ) {
                touchesArchive = true;
              }
            }

            const allMerged = Array.from(mergedMap.values()).sort((a, b) =>
              String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
            );
            const activeOnly: OnlineOrder[] = [];
            const archiveOnly: OnlineOrder[] = [];
            for (const o of allMerged) {
              if (
                o.wms_status === 'handed_over' ||
                o.wms_status === 'cancelled' ||
                o.wms_status === 'returned'
              ) {
                archiveOnly.push(o);
              } else {
                activeOnly.push(o);
              }
            }
            const list = [...activeOnly, ...archiveOnly.slice(0, 200)].sort((a, b) =>
              String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
            );

            let archiveCounts: OnlineArchiveCounts | undefined = idbSnap.archiveCounts;
            if (touchesArchive || !archiveCounts) {
              const [wmSelesai, wmBatal, wmRetur] = await Promise.all([
                fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.handed_over`),
                fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.cancelled`),
                fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.returned`),
              ]);
              archiveCounts = {
                selesai:
                  wmSelesai && wmSelesai.totalCount >= 0
                    ? wmSelesai.totalCount
                    : list.filter((o) => o.wms_status === 'handed_over').length,
                batal:
                  wmBatal && wmBatal.totalCount >= 0
                    ? wmBatal.totalCount
                    : list.filter((o) => o.wms_status === 'cancelled').length,
                pengembalian:
                  wmRetur && wmRetur.totalCount >= 0
                    ? wmRetur.totalCount
                    : list.filter((o) => o.wms_status === 'returned').length,
              };
            }

            let maxDeltaWm = idbSnap.watermark;
            for (const r of deltaRows) {
              if (r?.updated_at && String(r.updated_at) > maxDeltaWm) {
                maxDeltaWm = String(r.updated_at);
              }
            }
            const latestWm = wm?.latestMarker || maxDeltaWm;
            const totalDbCount = wm && wm.totalCount >= 0 ? wm.totalCount : idbSnap.count;

            tableModeKnown = 'table';
            ordersMemoryCacheMap.set(mp, {
              orders: list,
              storageMode: 'table',
              watermark: latestWm,
              count: totalDbCount,
              archiveCounts,
              ts: Date.now(),
            });
            await writeIdbOrdersSnapshot(list, latestWm, totalDbCount, archiveCounts, mp);
            return {
              orders: list,
              storageMode: 'table',
              archiveCounts,
              watermark: latestWm,
              changed: deltaRows.length > 0 || latestWm !== idbSnap.watermark,
            };
          }
        }

        const [activeRows, recentArchiveRows, wmSelesai, wmBatal, wmRetur] = await Promise.all([
          fulfilmentSupabaseFetch<OnlineOrder[]>(
            'online_orders',
            'GET',
            null,
            `select=${ORDERS_SELECT_COLS}&${mpFilter}&wms_status=in.(new,preorder,processing,packed,ready_pickup,pending,hold,check)&order=updated_at.desc&limit=1000`
          ),
          fulfilmentSupabaseFetch<OnlineOrder[]>(
            'online_orders',
            'GET',
            null,
            `select=${ORDERS_SELECT_COLS}&${mpFilter}&wms_status=in.(handed_over,cancelled,returned)&order=updated_at.desc&limit=200`
          ),
          fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.handed_over`),
          fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.cancelled`),
          fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.returned`),
        ]);

        const mergedMap = new Map<string, OnlineOrder>();
        for (const r of Array.isArray(activeRows) ? activeRows : []) mergedMap.set(r.id, r);
        for (const r of Array.isArray(recentArchiveRows) ? recentArchiveRows : []) mergedMap.set(r.id, r);
        const list = Array.from(mergedMap.values()).sort((a, b) =>
          String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
        );

        const archiveCounts: OnlineArchiveCounts = {
          selesai:
            wmSelesai && wmSelesai.totalCount >= 0
              ? wmSelesai.totalCount
              : list.filter((o) => o.wms_status === 'handed_over').length,
          batal:
            wmBatal && wmBatal.totalCount >= 0
              ? wmBatal.totalCount
              : list.filter((o) => o.wms_status === 'cancelled').length,
          pengembalian:
            wmRetur && wmRetur.totalCount >= 0
              ? wmRetur.totalCount
              : list.filter((o) => o.wms_status === 'returned').length,
        };
        const latestWm = wm?.latestMarker || list[0]?.updated_at || '';
        const totalDbCount = wm && wm.totalCount >= 0 ? wm.totalCount : list.length;

        tableModeKnown = 'table';
        ordersMemoryCacheMap.set(mp, {
          orders: list,
          storageMode: 'table',
          watermark: latestWm,
          count: totalDbCount,
          archiveCounts,
          ts: Date.now(),
        });
        await writeIdbOrdersSnapshot(list, latestWm, totalDbCount, archiveCounts, mp);
        return { orders: list, storageMode: 'table', archiveCounts, watermark: latestWm, changed: true };
      } catch (err) {
        if (!isMissingTableError(err)) {
          if (idbSnap) {
            return {
              orders: idbSnap.orders,
              storageMode: tableModeKnown || 'table',
              archiveCounts: idbSnap.archiveCounts,
            };
          }
          throw err;
        }
        tableModeKnown = 'system_docs';
      }
    }

    // 2. Fallback aman ke wms_system_docs (watermark-gated ~120B)
    try {
      if (!forceRefresh && idbSnap) {
        const wm = await fetchSupabaseWatermark(
          'wms_system_docs',
          'updated_at',
          `section_id=eq.${encodeURIComponent(DOCS_SECTION_ORDERS)}`
        );
        if (wm && wm.latestMarker && wm.latestMarker === idbSnap.watermark) {
          ordersMemoryCacheMap.set(mp, {
            orders: idbSnap.orders,
            storageMode: 'system_docs',
            watermark: wm.latestMarker,
            count: idbSnap.orders.length,
            ts: Date.now(),
          });
          return { orders: idbSnap.orders, storageMode: 'system_docs' };
        }
      }

      const docs = await getSystemDocs(DOCS_SECTION_ORDERS, true);
      let list: OnlineOrder[] = [];
      let wm = '';
      if (docs.length > 0 && docs[0].content) {
        const parsed = JSON.parse(docs[0].content);
        if (Array.isArray(parsed)) {
          list = parsed.filter((o: OnlineOrder) => (o.marketplace || 'shopee') === mp);
        }
        wm = docs[0].updated_at || '';
      }
      ordersMemoryCacheMap.set(mp, {
        orders: list,
        storageMode: 'system_docs',
        watermark: wm,
        count: list.length,
        ts: Date.now(),
      });
      await writeIdbOrdersSnapshot(list, wm, list.length, undefined, mp);
      return { orders: list, storageMode: 'system_docs' };
    } catch (err) {
      console.warn('[OnlineFulfilment] Fallback ke cache lokal IndexedDB:', err);
      if (idbSnap) {
        return { orders: idbSnap.orders, storageMode: 'system_docs' };
      }
      return { orders: [], storageMode: 'system_docs' };
    }
  };

  const promise = run().finally(() => {
    inflightOrdersPromiseMap.delete(mp);
  });
  inflightOrdersPromiseMap.set(mp, promise);
  return promise;
}

export type OnlineOrderSortOption =
  | 'default'
  | 'seq_desc'
  | 'seq_asc'
  | 'updated_desc'
  | 'deadline_asc'
  | 'order_created_desc';

function parseOrderSortTimeMs(val?: string | null): number {
  if (!val) return 0;
  const raw = String(val).trim();
  if (!raw) return 0;
  const direct = new Date(raw).getTime();
  if (Number.isFinite(direct)) return direct;
  const normalized = raw.replace(' ', 'T');
  const fallback = new Date(normalized.includes('+') || normalized.endsWith('Z') ? normalized : `${normalized}+07:00`).getTime();
  return Number.isFinite(fallback) ? fallback : 0;
}

export function sortOnlineOrdersByOption(
  list: OnlineOrder[],
  sortBy: OnlineOrderSortOption,
  fallbackSorted: OnlineOrder[],
  seqEstimateMap?: Map<string, number>
): OnlineOrder[] {
  if (sortBy === 'default') return fallbackSorted;
  const getSeqNo = (o: OnlineOrder): number => {
    if (typeof o.daily_seq_no === 'number' && o.daily_seq_no > 0) return o.daily_seq_no;
    const est = seqEstimateMap?.get(o.id);
    return typeof est === 'number' && est > 0 ? est : 0;
  };
  return [...list].sort((a, b) => {
    if (sortBy === 'seq_desc' || sortBy === 'seq_asc') {
      const aDate = String(a.daily_seq_date || '');
      const bDate = String(b.daily_seq_date || '');
      const aNo = getSeqNo(a);
      const bNo = getSeqNo(b);
      if (aNo > 0 && bNo > 0) {
        if (aDate !== bDate) {
          return sortBy === 'seq_desc' ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate);
        }
        return sortBy === 'seq_desc' ? bNo - aNo : aNo - bNo;
      }
      if (aNo > 0) return -1;
      if (bNo > 0) return 1;
      return parseOrderSortTimeMs(b.updated_at) - parseOrderSortTimeMs(a.updated_at);
    }
    if (sortBy === 'updated_desc') {
      return parseOrderSortTimeMs(b.updated_at) - parseOrderSortTimeMs(a.updated_at);
    }
    if (sortBy === 'deadline_asc') {
      const aDl = parseOrderSortTimeMs(a.ship_by_deadline);
      const bDl = parseOrderSortTimeMs(b.ship_by_deadline);
      if (aDl > 0 && bDl > 0 && aDl !== bDl) return aDl - bDl;
      if (aDl > 0 && bDl === 0) return -1;
      if (aDl === 0 && bDl > 0) return 1;
      return parseOrderSortTimeMs(b.updated_at) - parseOrderSortTimeMs(a.updated_at);
    }
    if (sortBy === 'order_created_desc') {
      const aT = parseOrderSortTimeMs(a.order_created_at || a.paid_at || a.updated_at);
      const bT = parseOrderSortTimeMs(b.order_created_at || b.paid_at || b.updated_at);
      return bT - aT;
    }
    return 0;
  });
}

const ARCHIVE_SEARCH_MAX_ITEM_SLOTS = 10;
const ARCHIVE_SEARCH_MAX_TOKENS = 6;

export function tokenizeOnlineOrderSearch(rawQuery: string): string[] {
  const sanitized = String(rawQuery || '')
    .trim()
    .replace(/[*(),]/g, ' ')
    .trim();
  if (!sanitized) return [];
  const rawTokens = sanitized.split(/\s+/).filter(Boolean);
  const meaningful = rawTokens.filter((t) => /[a-zA-Z0-9@#]/.test(t));
  const tokens = meaningful.length > 0 ? meaningful : rawTokens;
  return tokens.slice(0, ARCHIVE_SEARCH_MAX_TOKENS);
}

export function matchesOnlineOrderSearch(
  order: OnlineOrder,
  rawQuery: string,
  catalogMap?: Map<string, ProductItem> | null
): boolean {
  const tokens = tokenizeOnlineOrderSearch(rawQuery);
  if (tokens.length === 0) return true;

  const resolvedCatalog = catalogMap !== undefined ? catalogMap : getGlobalProductCatalogMap();
  const targets: (string | number | null | undefined)[] = [
    order.daily_seq_no ? `#${order.daily_seq_no}` : '',
    order.order_no,
    order.tracking_no,
    order.batch_id,
    order.recipient_name,
    order.buyer_username,
    order.buyer_username ? `@${order.buyer_username}` : '',
    order.recipient_phone,
    order.courier_name,
    order.courier_raw,
    order.city,
    order.buyer_note,
    order.seller_note,
  ];

  const items = Array.isArray(order.items) ? order.items : [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it) continue;
    targets.push(it.sku, it.sku_raw, it.nama_produk, it.size, it.variation_raw, it.lokasi);
    if (resolvedCatalog && it.sku) {
      const master = lookupProductBySku(it.sku, resolvedCatalog);
      if (master?.nama_produk && master.nama_produk !== it.nama_produk) {
        targets.push(master.nama_produk);
      }
    }
  }

  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t];
    const cleanNum = tok.startsWith('#') ? tok.slice(1) : tok;
    if (/^\d{1,6}$/.test(cleanNum)) {
      const n = Number(cleanNum);
      if (n > 0 && order.daily_seq_no === n) {
        continue;
      }
    }
    const matched =
      partialSearchMatch(tok, ...targets) ||
      (tok.startsWith('@') && tok.length > 1 && partialSearchMatch(tok.slice(1), ...targets));
    if (!matched) return false;
  }
  return true;
}

export async function fetchOnlineArchivePage(params: {
  status: 'all' | 'handed_over' | 'cancelled' | 'returned';
  marketplace?: string;
  courierGroup?: string;
  seqDate?: string;
  batchId?: string;
  resiFilter?: 'ALL' | 'WITH_RESI' | 'NO_RESI';
  sortBy?: OnlineOrderSortOption;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page: number;
  pageSize?: number;
}): Promise<{ rows: OnlineOrder[]; totalCount: number }> {
  const pageSize = Math.max(10, Math.min(100, params.pageSize || 50));
  const page = Math.max(1, params.page || 1);
  const offset = (page - 1) * pageSize;

  const filters: string[] = [];
  const andClauses: string[] = [];
  if (params.status !== 'all') {
    filters.push(`wms_status=eq.${encodeURIComponent(params.status)}`);
  }
  if (params.marketplace) {
    filters.push(`marketplace=eq.${encodeURIComponent(params.marketplace)}`);
  }
  if (params.courierGroup && params.courierGroup !== 'ALL') {
    filters.push(`courier_group=eq.${encodeURIComponent(params.courierGroup)}`);
  }
  if (params.seqDate && params.seqDate !== 'ALL') {
    filters.push(`daily_seq_date=eq.${encodeURIComponent(params.seqDate)}`);
  }
  if (params.batchId && params.batchId !== 'ALL') {
    filters.push(`batch_id=eq.${encodeURIComponent(params.batchId)}`);
  }
  if (params.resiFilter === 'WITH_RESI') {
    filters.push('tracking_no=not.is.null');
    filters.push('tracking_no=neq.');
  } else if (params.resiFilter === 'NO_RESI') {
    andClauses.push('or(tracking_no.is.null,tracking_no.eq.)');
  }
  if (params.dateFrom) {
    filters.push(`updated_at=gte.${encodeURIComponent(params.dateFrom + 'T00:00:00Z')}`);
  }
  if (params.dateTo) {
    filters.push(`updated_at=lte.${encodeURIComponent(params.dateTo + 'T23:59:59Z')}`);
  }

  const searchTokens = tokenizeOnlineOrderSearch(params.search || '');
  for (const token of searchTokens) {
    const pat = `*${token}*`;
    const enc = encodeURIComponent(pat);
    const orClauses: string[] = [
      `order_no.ilike.${enc}`,
      `tracking_no.ilike.${enc}`,
      `recipient_name.ilike.${enc}`,
      `buyer_username.ilike.${enc}`,
      `recipient_phone.ilike.${enc}`,
      `batch_id.ilike.${enc}`,
      `courier_name.ilike.${enc}`,
    ];
    if (token.startsWith('@') && token.length > 1) {
      const noAtEnc = encodeURIComponent(`*${token.slice(1)}*`);
      orClauses.push(`buyer_username.ilike.${noAtEnc}`);
    }
    for (let i = 0; i < ARCHIVE_SEARCH_MAX_ITEM_SLOTS; i++) {
      orClauses.push(`items->>${i}.ilike.${enc}`);
    }
    const cleanNum = token.startsWith('#') ? token.slice(1) : token;
    if (/^\d{1,6}$/.test(cleanNum)) {
      const seqNum = Number(cleanNum);
      if (seqNum > 0) {
        orClauses.push(`daily_seq_no.eq.${seqNum}`);
      }
    }
    andClauses.push(`or(${orClauses.join(',')})`);
  }

  if (andClauses.length > 0) {
    filters.push(`and=(${andClauses.join(',')})`);
  }

  const { url, key } = getFulfilmentSupabaseConfig();
  const filterQs = filters.length > 0 ? `${filters.join('&')}&` : '';
  const useSeqOrder =
    params.status === 'all' ||
    Boolean(params.seqDate && params.seqDate !== 'ALL') ||
    Boolean(params.batchId && params.batchId !== 'ALL');
  let orderClause: string;
  switch (params.sortBy) {
    case 'seq_desc':
      orderClause = 'daily_seq_date.desc.nullslast,daily_seq_no.desc.nullslast,updated_at.desc';
      break;
    case 'seq_asc':
      orderClause = 'daily_seq_date.asc.nullslast,daily_seq_no.asc.nullslast,updated_at.desc';
      break;
    case 'updated_desc':
      orderClause = 'updated_at.desc';
      break;
    case 'deadline_asc':
      orderClause = 'ship_by_deadline.asc.nullslast,updated_at.desc';
      break;
    case 'order_created_desc':
      orderClause = 'order_created_at.desc.nullslast,updated_at.desc';
      break;
    default:
      orderClause = useSeqOrder
        ? 'daily_seq_date.desc.nullslast,daily_seq_no.asc.nullslast,updated_at.desc'
        : 'updated_at.desc';
      break;
  }
  const query = `select=${ORDERS_SELECT_COLS}&${filterQs}order=${orderClause}&limit=${pageSize}&offset=${offset}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${url}/rest/v1/online_orders?${query}`, {
      method: 'GET',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: 'count=exact',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Fulfilment Archive (${res.status}): ${txt || res.statusText}`);
    }
    const contentRange = res.headers.get('content-range') || '';
    const totalPart = Number(contentRange.split('/')[1]);
    const rows = (await res.json().catch(() => [])) as OnlineOrder[];
    return {
      rows: Array.isArray(rows) ? rows : [],
      totalCount: Number.isFinite(totalPart) ? totalPart : Array.isArray(rows) ? rows.length : 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOnlineImportJobs(
  forceRefresh = false,
  marketplace: OnlineMarketplace = 'shopee'
): Promise<OnlineImportJob[]> {
  const mp = marketplace || 'shopee';
  const memJobs = jobsMemoryCacheMap.get(mp);
  if (!forceRefresh && memJobs && Date.now() - memJobs.ts < SWR_TTL_MS) {
    return memJobs.jobs;
  }
  const inflight = inflightJobsPromiseMap.get(mp);
  if (!forceRefresh && inflight) {
    return inflight;
  }

  const run = async (): Promise<OnlineImportJob[]> => {
    if (forceRefresh) {
      tableModeKnown = null;
    }
    const idbKey = getIdbJobsKey(mp);
    if (tableModeKnown !== 'system_docs') {
      try {
        const rows = await fulfilmentSupabaseFetch<OnlineImportJob[]>(
          'online_import_jobs',
          'GET',
          null,
          `select=${JOBS_SELECT_COLS}&marketplace=eq.${encodeURIComponent(mp)}&order=created_at.desc&limit=30`
        );
        const list = Array.isArray(rows) ? rows : [];
        jobsMemoryCacheMap.set(mp, { jobs: list, ts: Date.now() });
        await setLocalDbMeta(idbKey, list);
        return list;
      } catch (err) {
        if (!isMissingTableError(err)) {
          const idb = await getLocalDbMeta<OnlineImportJob[]>(idbKey);
          if (Array.isArray(idb)) return idb;
          throw err;
        }
        tableModeKnown = 'system_docs';
      }
    }

    try {
      const docs = await getSystemDocs(DOCS_SECTION_IMPORT_JOBS, forceRefresh);
      let list: OnlineImportJob[] = [];
      if (docs.length > 0 && docs[0].content) {
        const parsed = JSON.parse(docs[0].content);
        if (Array.isArray(parsed)) {
          list = parsed.filter((j: OnlineImportJob) => (j.marketplace || 'shopee') === mp);
        }
      }
      jobsMemoryCacheMap.set(mp, { jobs: list, ts: Date.now() });
      await setLocalDbMeta(idbKey, list);
      return list;
    } catch {
      const idb = await getLocalDbMeta<OnlineImportJob[]>(idbKey);
      return Array.isArray(idb) ? idb : [];
    }
  };

  const promise = run().finally(() => {
    inflightJobsPromiseMap.delete(mp);
  });
  inflightJobsPromiseMap.set(mp, promise);
  return promise;
}

export function serializeOnlineOrderRow(order: OnlineOrder): Record<string, unknown> {
  return {
    id: order.id,
    marketplace: order.marketplace || 'shopee',
    order_source: order.order_source || 'excel_import',
    order_no: order.order_no,
    tracking_no: order.tracking_no || '',
    courier_raw: order.courier_raw || '',
    courier_name: order.courier_name || '',
    courier_group: order.courier_group || 'LAINNYA',
    service_tier: order.service_tier || 'reguler',
    marketplace_status: order.marketplace_status || '',
    wms_status: order.wms_status || 'new',
    order_created_at: order.order_created_at || '',
    paid_at: order.paid_at || '',
    ship_by_deadline: order.ship_by_deadline || '',
    shipping_arranged_at: order.shipping_arranged_at || '',
    is_preorder: Boolean(order.is_preorder),
    preorder_reason: order.preorder_reason || '',
    has_resi_on_first_import: Boolean(order.has_resi_on_first_import),
    urgent_resi_alert: Boolean(order.urgent_resi_alert),
    is_manual_edited: Boolean(order.is_manual_edited),
    manual_edit_logs: Array.isArray(order.manual_edit_logs) ? order.manual_edit_logs : [],
    hold_reason: order.hold_reason || '',
    hold_detected_stage: order.hold_detected_stage || '',
    check_reason: order.check_reason || '',
    cancel_reason: order.cancel_reason || '',
    pending_reason: order.pending_reason || '',
    pending_at: order.pending_at || '',
    pending_by: order.pending_by || '',
    daily_seq_date: order.daily_seq_date || '',
    daily_seq_no: order.daily_seq_no ?? null,
    batch_id: order.batch_id || '',
    basket_code: order.basket_code || '',
    buyer_username: order.buyer_username || '',
    recipient_name: order.recipient_name || '',
    recipient_phone: order.recipient_phone || '',
    shipping_address: order.shipping_address || '',
    city: order.city || '',
    province: order.province || '',
    buyer_note: order.buyer_note || '',
    seller_note: order.seller_note || '',
    items: Array.isArray(order.items) ? order.items : [],
    last_import_mode: order.last_import_mode || '',
    last_imported_at: order.last_imported_at || new Date().toISOString(),
    imported_by: order.imported_by || '',
    created_at: order.created_at || new Date().toISOString(),
    updated_at: order.updated_at || new Date().toISOString(),
  };
}

async function persistOrdersBatch(
  upsertList: OnlineOrder[],
  allMergedOrders: OnlineOrder[],
  actor: string
): Promise<'table' | 'system_docs'> {
  const nowIso = new Date().toISOString();
  const mp: OnlineMarketplace =
    upsertList[0]?.marketplace || allMergedOrders[0]?.marketplace || 'shopee';

  if (tableModeKnown !== 'system_docs') {
    try {
      if (upsertList.length > 0) {
        const chunkSize = 100;
        for (let i = 0; i < upsertList.length; i += chunkSize) {
          const chunk = upsertList.slice(i, i + chunkSize).map(serializeOnlineOrderRow);
          await fulfilmentSupabaseFetch('online_orders', 'POST', chunk, 'on_conflict=id', false);
        }
      }
      tableModeKnown = 'table';
      const prevCache = ordersMemoryCacheMap.get(mp);
      const idbPrev = prevCache ? null : await readIdbOrdersSnapshot(mp);
      const mpFilter = `marketplace=eq.${encodeURIComponent(mp)}`;
      const touchesArchive = upsertList.some(
        (o) => o.wms_status === 'handed_over' || o.wms_status === 'cancelled' || o.wms_status === 'returned'
      );
      const [freshWm, wmSelesai, wmBatal, wmRetur] = await Promise.all([
        fetchFulfilmentWatermark('online_orders', 'updated_at', mpFilter),
        touchesArchive
          ? fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.handed_over`)
          : Promise.resolve(null),
        touchesArchive
          ? fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.cancelled`)
          : Promise.resolve(null),
        touchesArchive
          ? fetchFulfilmentWatermark('online_orders', 'updated_at', `${mpFilter}&wms_status=eq.returned`)
          : Promise.resolve(null),
      ]);
      const nextWm = freshWm?.latestMarker || prevCache?.watermark || idbPrev?.watermark || nowIso;
      const nextCount =
        freshWm && freshWm.totalCount >= 0
          ? freshWm.totalCount
          : prevCache?.count ?? idbPrev?.count ?? allMergedOrders.length;
      const prevArchiveCounts = prevCache?.archiveCounts ?? idbPrev?.archiveCounts;
      const nextArchiveCounts: OnlineArchiveCounts | undefined = touchesArchive
        ? {
            selesai:
              wmSelesai && wmSelesai.totalCount >= 0
                ? wmSelesai.totalCount
                : allMergedOrders.filter((o) => o.wms_status === 'handed_over').length,
            batal:
              wmBatal && wmBatal.totalCount >= 0
                ? wmBatal.totalCount
                : allMergedOrders.filter((o) => o.wms_status === 'cancelled').length,
            pengembalian:
              wmRetur && wmRetur.totalCount >= 0
                ? wmRetur.totalCount
                : allMergedOrders.filter((o) => o.wms_status === 'returned').length,
          }
        : prevArchiveCounts;
      ordersMemoryCacheMap.set(mp, {
        orders: allMergedOrders,
        storageMode: 'table',
        watermark: nextWm,
        count: nextCount,
        archiveCounts: nextArchiveCounts,
        ts: Date.now(),
      });
      await writeIdbOrdersSnapshot(allMergedOrders, nextWm, nextCount, nextArchiveCounts, mp);
      return 'table';
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  let mergedAcrossMarketplaces = allMergedOrders;
  try {
    const docs = await getSystemDocs(DOCS_SECTION_ORDERS, true);
    if (docs.length > 0 && docs[0].content) {
      const existingAll = JSON.parse(docs[0].content);
      if (Array.isArray(existingAll)) {
        const otherOrders = existingAll.filter((o: OnlineOrder) => (o.marketplace || 'shopee') !== mp);
        mergedAcrossMarketplaces = [...allMergedOrders, ...otherOrders];
      }
    }
  } catch {}

  await saveSystemDoc({
    section_id: DOCS_SECTION_ORDERS,
    content: JSON.stringify(mergedAcrossMarketplaces),
    updated_by: actor || 'Admin',
    updated_at: nowIso,
  });
  ordersMemoryCacheMap.set(mp, {
    orders: allMergedOrders,
    storageMode: 'system_docs',
    watermark: nowIso,
    count: allMergedOrders.length,
    ts: Date.now(),
  });
  await writeIdbOrdersSnapshot(allMergedOrders, nowIso, allMergedOrders.length, undefined, mp);
  return 'system_docs';
}

async function persistImportJob(job: OnlineImportJob): Promise<void> {
  const mp: OnlineMarketplace = job.marketplace || 'shopee';
  if (tableModeKnown !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch('online_import_jobs', 'POST', [job], 'on_conflict=id', false);
      jobsMemoryCacheMap.delete(mp);
      return;
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  const prev = await fetchOnlineImportJobs(true, mp).catch(() => []);
  const next = [job, ...prev].slice(0, 40);
  await saveSystemDoc({
    section_id: DOCS_SECTION_IMPORT_JOBS,
    content: JSON.stringify(next),
    updated_by: job.imported_by || 'Admin',
    updated_at: job.created_at,
  });
  jobsMemoryCacheMap.set(mp, { jobs: next, ts: Date.now() });
  await setLocalDbMeta(getIdbJobsKey(mp), next);
}

export async function syncLatestOrdersBeforeImport(
  parsedOrderNos: string[],
  localOrders: OnlineOrder[],
  marketplace: OnlineMarketplace
): Promise<{
  orders: OnlineOrder[];
  storageMode: 'table' | 'system_docs';
  archiveCounts?: OnlineArchiveCounts;
  serverSynced: boolean;
  refreshedCount: number;
}> {
  const mp = marketplace || 'shopee';
  let baseOrders = localOrders;
  let storageMode: 'table' | 'system_docs' = tableModeKnown === 'system_docs' ? 'system_docs' : 'table';
  let archiveCounts: OnlineArchiveCounts | undefined;
  let serverSynced = false;
  let refreshedCount = 0;

  try {
    const fresh = await fetchOnlineOrders(false, mp, { bypassMemorySwr: true });
    baseOrders = fresh.orders.filter((o) => (o.marketplace || 'shopee') === mp);
    storageMode = fresh.storageMode;
    archiveCounts = fresh.archiveCounts;
    serverSynced = true;
    if (fresh.changed) {
      refreshedCount = Math.max(1, Math.abs(baseOrders.length - localOrders.length));
    }
  } catch (err) {
    console.warn('[OnlineFulfilment] Pre-import delta sync gagal, lanjut dengan cek order_no target:', err);
  }

  // Pastikan setiap order_no di file Excel yang tidak ada di snapshot aktif/arsip-200 lokal tetap dicek ke server
  // agar pesanan arsip lama / baru diimpor admin lain tidak pernah dianggap baru atau tertimpa.
  const mergedMap = new Map<string, OnlineOrder>();
  const existingOrderNoSet = new Set<string>();
  for (const o of baseOrders) {
    mergedMap.set(o.id, o);
    const key = String(o.order_no || '').trim().toUpperCase();
    if (key) existingOrderNoSet.add(key);
  }

  const missingInLocal = Array.from(
    new Set(
      parsedOrderNos
        .map((n) => String(n || '').trim())
        .filter((n) => n && !existingOrderNoSet.has(n.toUpperCase()))
    )
  );

  if (missingInLocal.length > 0 && storageMode === 'table') {
    try {
      const serverMap = await fetchOnlineOrdersByOrderNos(missingInLocal, mp);
      if (serverMap.size > 0) {
        for (const srvOrd of serverMap.values()) {
          if (srvOrd && srvOrd.id) {
            mergedMap.set(srvOrd.id, srvOrd);
            refreshedCount += 1;
          }
        }
        serverSynced = true;
      }
    } catch (err) {
      console.warn('[OnlineFulfilment] Pre-import targeted order_no lookup gagal:', err);
    }
  }

  const mergedOrders = Array.from(mergedMap.values()).sort((a, b) =>
    String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
  );
  return {
    orders: mergedOrders,
    storageMode,
    archiveCounts,
    serverSynced,
    refreshedCount,
  };
}

export async function commitOnlineImportPreview(
  preview: OnlineImportPreview,
  existingOrders: OnlineOrder[],
  actor: string
): Promise<{
  orders: OnlineOrder[];
  job: OnlineImportJob;
  storageMode: 'table' | 'system_docs';
  archiveCounts?: OnlineArchiveCounts;
}> {
  const mergedMap = new Map<string, OnlineOrder>();
  for (const ord of existingOrders) mergedMap.set(ord.id, ord);
  for (const ord of preview.ordersToUpsert) mergedMap.set(ord.id, ord);

  const allMerged = Array.from(mergedMap.values()).sort((a, b) =>
    String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
  );

  const storageMode = await persistOrdersBatch(preview.ordersToUpsert, allMerged, actor);
  const memSnap = ordersMemoryCacheMap.get(preview.marketplace);

  const job: OnlineImportJob = {
    id: `imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    marketplace: preview.marketplace,
    import_mode: preview.detectedMode,
    file_name: preview.fileName,
    total_rows: preview.totalRows,
    total_orders: preview.totalOrdersInFile,
    summary: preview.summary,
    imported_by: actor || 'Admin',
    created_at: new Date().toISOString(),
  };
  await persistImportJob(job);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('wms_online_orders_mutated', {
        detail: { marketplaces: [preview.marketplace], source: 'import' },
      })
    );
  }

  // Auto-tutup tugas picking kadaluarsa (Aturan 3 Kondisi) secara fire-and-forget
  scheduleBatchPickingAutoCloseForOnlineOrders(preview.ordersToUpsert, allMerged);

  return { orders: allMerged, job, storageMode, archiveCounts: memSnap?.archiveCounts };
}

/**
 * Evaluasi Aturan 3 Kondisi untuk auto-tutup tugas picking batch pesanan online:
 * 1. >= 1 pesanan pada batch sudah packed / ready_pickup / handed_over -> tutup seluruh zona batch (`packed_or_shipped`)
 * 2. 100% pesanan pada batch cancelled / returned -> tutup seluruh zona batch (`all_cancelled`)
 * 3. Batal parsial saja -> biarkan tugas picking tetap aktif.
 */
function scheduleBatchPickingAutoCloseForOnlineOrders(
  changedOrders: OnlineOrder[],
  allOrdersContext: OnlineOrder[]
): void {
  const touchedBatches = new Set<string>();
  for (const ord of changedOrders) {
    const b = getParentBatchSjCode(ord.batch_id);
    if (!b) continue;
    if (
      isOnlineOrderFulfilledForPicking(ord.wms_status) ||
      ord.wms_status === 'cancelled' ||
      ord.wms_status === 'returned'
    ) {
      touchedBatches.add(b);
    }
  }
  if (touchedBatches.size === 0) return;

  const packedBatches: string[] = [];
  const cancelledBatches: string[] = [];

  for (const batchParent of touchedBatches) {
    const batchOrders = allOrdersContext.filter(
      (o) => getParentBatchSjCode(o.batch_id) === batchParent
    );
    const sourceList =
      batchOrders.length > 0
        ? batchOrders
        : changedOrders.filter((o) => getParentBatchSjCode(o.batch_id) === batchParent);
    if (sourceList.length === 0) continue;

    if (sourceList.some((o) => isOnlineOrderFulfilledForPicking(o.wms_status))) {
      packedBatches.push(batchParent);
    } else if (
      batchOrders.length > 0 &&
      batchOrders.every((o) => o.wms_status === 'cancelled' || o.wms_status === 'returned')
    ) {
      cancelledBatches.push(batchParent);
    }
  }

  if (packedBatches.length > 0) {
    autoClosePickingTasksForBatches(packedBatches, 'packed_or_shipped').catch(() => {});
  }
  if (cancelledBatches.length > 0) {
    autoClosePickingTasksForBatches(cancelledBatches, 'all_cancelled').catch(() => {});
  }
}

export async function patchOnlineOrderFields(
  orderId: string,
  patch: Partial<OnlineOrder>,
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  const nowIso = new Date().toISOString();
  const nextPatch = { ...patch, updated_at: nowIso };
  const prevOrd = allOrders.find((o) => o.id === orderId);
  const nextAll = allOrders.map((o) => (o.id === orderId ? { ...o, ...nextPatch } : o));
  const targetOrd = nextAll.find((o) => o.id === orderId);
  const mp: OnlineMarketplace = targetOrd?.marketplace || nextAll[0]?.marketplace || 'shopee';

  const emitPatchLog = () => {
    if (!targetOrd) return;
    const statusChanged = prevOrd && prevOrd.wms_status !== targetOrd.wms_status;
    const resiChanged = prevOrd && (prevOrd.tracking_no || '') !== (targetOrd.tracking_no || '');
    const stageFrom = statusChanged ? getOnlineStageLabelForLog(prevOrd?.wms_status) : undefined;
    const stageTo = statusChanged ? getOnlineStageLabelForLog(targetOrd.wms_status) : undefined;
    const summary = statusChanged
      ? `Status ${getMarketplaceLabel(mp)}: ${stageFrom} → ${stageTo}`
      : resiChanged
      ? `Input/ubah resi ${targetOrd.order_no}: ${targetOrd.tracking_no || '(kosong)'}`
      : `Edit pesanan ${getMarketplaceLabel(mp)} ${targetOrd.order_no}`;
    recordActivity({
      module: 'pesanan',
      subModule: mp,
      action: statusChanged ? 'status' : 'update',
      severity: targetOrd.wms_status === 'cancelled' ? 'warning' : 'info',
      entityType: 'online_order',
      entityId: targetOrd.order_no || orderId,
      stageFrom,
      stageTo,
      summary,
      before: prevOrd ? { wms_status: prevOrd.wms_status, tracking_no: prevOrd.tracking_no, batch_id: prevOrd.batch_id, buyer_note: prevOrd.buyer_note } : undefined,
      after: { wms_status: targetOrd.wms_status, tracking_no: targetOrd.tracking_no, batch_id: targetOrd.batch_id, buyer_note: targetOrd.buyer_note },
      actorOverride: actor ? { username: actor, name: actor } : undefined,
    });
  };

  if (tableModeKnown !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch('online_orders', 'PATCH', nextPatch, `id=eq.${encodeURIComponent(orderId)}`, false);
      const prevCache = ordersMemoryCacheMap.get(mp);
      const idbPrev = prevCache ? null : await readIdbOrdersSnapshot(mp);
      const preservedWm = prevCache?.watermark ?? idbPrev?.watermark ?? '';
      const preservedCount = prevCache?.count ?? idbPrev?.count;
      const preservedArchiveCounts = prevCache?.archiveCounts ?? idbPrev?.archiveCounts;
      ordersMemoryCacheMap.set(mp, {
        orders: nextAll,
        storageMode: 'table',
        watermark: preservedWm,
        count: preservedCount ?? nextAll.length,
        archiveCounts: preservedArchiveCounts,
        ts: Date.now(),
      });
      await writeIdbOrdersSnapshot(nextAll, preservedWm, preservedCount, preservedArchiveCounts, mp);
      if (targetOrd) {
        scheduleBatchPickingAutoCloseForOnlineOrders([targetOrd], nextAll);
      }
      emitPatchLog();
      return nextAll;
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  await persistOrdersBatch([], nextAll, actor);
  if (targetOrd) {
    scheduleBatchPickingAutoCloseForOnlineOrders([targetOrd], nextAll);
  }
  return nextAll;
}

export async function updateOnlineOrdersBatchFields(
  orderIds: string[],
  patchFactory: (order: OnlineOrder) => Partial<OnlineOrder>,
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  const nowIso = new Date().toISOString();
  const targetSet = new Set(orderIds);
  const changedOrders: OnlineOrder[] = [];

  const nextAll = allOrders.map((o) => {
    if (!targetSet.has(o.id)) return o;
    const updated: OnlineOrder = { ...o, ...patchFactory(o), updated_at: nowIso };
    changedOrders.push(updated);
    return updated;
  });

  if (changedOrders.length === 0) return allOrders;
  await persistOrdersBatch(changedOrders, nextAll, actor);
  scheduleBatchPickingAutoCloseForOnlineOrders(changedOrders, nextAll);
  try {
    const mp = changedOrders[0]?.marketplace || 'shopee';
    const sampleOrd = changedOrders[0];
    const prevSample = allOrders.find((o) => o.id === sampleOrd.id);
    const stageFrom = prevSample && prevSample.wms_status !== sampleOrd.wms_status ? getOnlineStageLabelForLog(prevSample.wms_status) : undefined;
    const stageTo = prevSample && prevSample.wms_status !== sampleOrd.wms_status ? getOnlineStageLabelForLog(sampleOrd.wms_status) : undefined;
    if (changedOrders.length === 1) {
      recordActivity({
        module: 'pesanan',
        subModule: mp,
        action: stageTo ? 'status' : 'update',
        severity: sampleOrd.wms_status === 'cancelled' ? 'warning' : 'info',
        entityType: 'online_order',
        entityId: sampleOrd.order_no || sampleOrd.id,
        stageFrom,
        stageTo,
        summary: stageTo
          ? `Status ${getMarketplaceLabel(mp)}: ${stageFrom} → ${stageTo}`
          : `Perbarui pesanan ${sampleOrd.order_no}`,
        actorOverride: actor ? { username: actor, name: actor } : undefined,
      });
    } else {
      recordActivity({
        module: 'pesanan',
        subModule: mp,
        action: 'bulk',
        severity: 'info',
        entityType: 'online_order_batch',
        entityId: sampleOrd.batch_id || `${mp.toUpperCase()}-${changedOrders.length}`,
        stageFrom,
        stageTo,
        summary: stageTo
          ? `Ubah status massal ${changedOrders.length} pesanan ${getMarketplaceLabel(mp)}: ${stageFrom} → ${stageTo}`
          : `Perbarui massal ${changedOrders.length} pesanan ${getMarketplaceLabel(mp)}`,
        actorOverride: actor ? { username: actor, name: actor } : undefined,
      });
    }
  } catch {}
  return nextAll;
}

export async function releasePreorderToNew(
  orderId: string,
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  return patchOnlineOrderFields(
    orderId,
    { wms_status: 'new', is_preorder: false },
    allOrders,
    actor
  );
}

export async function resolveCheckOrder(
  orderId: string,
  resolution: 'return_active' | 'mark_handed_over' | 'mark_hold' | 'mark_cancelled',
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  const target = allOrders.find((o) => o.id === orderId);
  if (!target) return allOrders;

  const hasBatch = Boolean(target.batch_id || target.daily_seq_no != null);
  const nowIso = new Date().toISOString();
  const prevLogs = Array.isArray(target.manual_edit_logs) ? target.manual_edit_logs : [];

  if (resolution === 'mark_handed_over' && !hasBatch) {
    throw new Error(
      `Pesanan ${target.order_no} belum pernah diproses gudang (belum memiliki nomor urut / batch picking). Kembalikan ke Siap Diproses terlebih dahulu.`
    );
  }

  let patch: Partial<OnlineOrder> = { check_reason: '' };
  let logReason = '';
  let nextStatus: OnlineWmsStatus = target.wms_status;

  if (resolution === 'return_active') {
    nextStatus = !hasBatch ? 'new' : 'processing';
    logReason = !hasBatch
      ? 'Dikembalikan dari Perlu Dicek ke Siap Diproses'
      : 'Dikembalikan dari Perlu Dicek ke Sedang Diproses';
    patch = {
      wms_status: nextStatus,
      check_reason: '',
    };
  } else if (resolution === 'mark_handed_over') {
    nextStatus = 'handed_over';
    logReason = 'Ditandai Terkirim / Selesai dari tab Perlu Dicek';
    patch = { wms_status: 'handed_over', check_reason: '' };
  } else if (resolution === 'mark_hold') {
    nextStatus = 'hold';
    logReason = target.check_reason || `Ditandai On Hold oleh ${actor}`;
    patch = {
      wms_status: 'hold',
      hold_detected_stage: target.hold_detected_stage || 'check',
      hold_reason: logReason,
      check_reason: '',
    };
  } else if (resolution === 'mark_cancelled') {
    nextStatus = 'cancelled';
    logReason = target.check_reason || `Dibatalkan oleh ${actor}`;
    patch = {
      wms_status: 'cancelled',
      cancel_reason: logReason,
      check_reason: '',
    };
  }

  const nextLogs: ManualEditLog[] = [
    ...prevLogs,
    {
      timestamp: nowIso,
      actor: actor || 'Admin',
      reason: logReason,
      field: 'wms_status',
      old_value: target.wms_status,
      new_value: nextStatus,
    },
  ];
  patch.manual_edit_logs = nextLogs;

  return patchOnlineOrderFields(orderId, patch, allOrders, actor);
}

export async function confirmHoldPackagePulled(
  orderId: string,
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  const target = allOrders.find((o) => o.id === orderId);
  const note = `Paket ditarik & diamankan oleh ${actor} (${new Date().toLocaleString('id-ID')})`;
  return patchOnlineOrderFields(
    orderId,
    {
      wms_status: 'cancelled',
      cancel_reason: target?.cancel_reason ? `${target.cancel_reason} · ${note}` : note,
      hold_reason: '',
    },
    allOrders,
    actor
  );
}

// =========================================================================
// FASE 2: SORTIR 3 TINGKAT, NOMOR URUT HARIAN, BLOK PICKING & LIVE SYNC
// =========================================================================

export interface PlannedOrderWithSeq {
  order: OnlineOrder;
  seqNo: number;
  seqDate: string;
}

export interface PlannedPickingAggregateItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty_req: number;
  orderSeqNos: number[];
  orderNos: string[];
}

export interface PlannedCourierBlock {
  courierGroup: CourierGroup;
  label: string;
  batchNoSj: string;
  parentBatchNoSj?: string;
  zone?: PickingZoneType;
  seqDate: string;
  seqStart: number;
  seqEnd: number;
  plannedOrders: PlannedOrderWithSeq[];
  pickingItems: PlannedPickingAggregateItem[];
  allocatedItems?: ZoneAllocatedPickingItem[];
  totalOrders: number;
  totalPickQty: number;
}

export interface SkuAvailabilityInfo {
  sku: string;
  warehouseTotalQty: number;
  primaryLokasi: string;
  locations: Array<{ lokasi: string; qty: number; area: string; priority: number }>;
  storeStocks: Array<{ store: string; qty: number }>;
}

export type ItemPickingLiveStatus =
  | 'waiting'
  | 'waiting_blok_f'
  | 'picked'
  | 'picking'
  | 'short'
  | 'manual'
  | 'untracked';

export interface ItemPickingProgress {
  status: ItemPickingLiveStatus;
  pickedQty: number;
  requiredQty: number;
  shortQty: number;
  invoicePicking?: string;
  blokFInvoicePicking?: string;
  pickerName?: string;
  lokasiPicked?: string;
}

export interface ShortPickAlertEntry {
  order: OnlineOrder;
  item: OnlineOrderItem;
  shortQty: number;
  batchNoSj: string;
  invoicePicking?: string;
}

export interface OnlinePickingProgressResult {
  itemStatusMap: Map<string, ItemPickingProgress>;
  batchMetaMap: Map<string, { invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }>;
  blokFBatchMetaMap?: Map<string, { blokFSj: string; invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }>;
  shortPickAlerts: ShortPickAlertEntry[];
  overPickAlerts?: OverPickAlertEntry[];
  wrongSkuAlerts?: WrongSkuAlertEntry[];
  obstacleResolutions?: PickingObstacleResolutionsMap;
}

function formatLocalDateYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDefaultSeqDate(
  closingHour = '19:00',
  now: Date = new Date()
): { todayStr: string; tomorrowStr: string; isAfterClosing: boolean; recommendedDate: string } {
  const todayStr = formatLocalDateYmd(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowStr = formatLocalDateYmd(tomorrow);

  const [hhRaw, mmRaw] = String(closingHour || '19:00').split(':');
  const closeMinutes = (Number(hhRaw) || 19) * 60 + (Number(mmRaw) || 0);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const isAfterClosing = nowMinutes >= closeMinutes;

  return {
    todayStr,
    tomorrowStr,
    isAfterClosing,
    recommendedDate: isAfterClosing ? tomorrowStr : todayStr,
  };
}

export function getTikTokDeliveryBlockInfo(order: OnlineOrder): {
  key: string;
  label: string;
  rank: number;
  batchCode: string;
} {
  if (order.courier_group === 'INSTAN') {
    return { key: 'INSTAN', label: 'Instan', rank: 0, batchCode: 'INSTAN' };
  }
  if (order.courier_group === 'SAMEDAY') {
    return { key: 'SAMEDAY', label: 'Same Day', rank: 1, batchCode: 'SAMEDAY' };
  }
  if (order.courier_group === 'JNE') {
    return { key: 'JNE', label: 'JNE', rank: 2, batchCode: 'JNE' };
  }
  const combined = `${order.courier_name || ''} ${order.courier_raw || ''}`.toLowerCase();
  if (combined.includes('besok')) {
    return { key: 'BESOK_SAMPAI', label: 'Besok Sampai', rank: 3, batchCode: 'BESOK' };
  }
  if (combined.includes('standar')) {
    return { key: 'STANDAR', label: 'Pengiriman Standar', rank: 4, batchCode: 'STANDAR' };
  }
  if (combined.includes('hemat')) {
    return { key: 'HEMAT', label: 'Hemat', rank: 5, batchCode: 'HEMAT' };
  }
  return { key: 'LAINNYA', label: 'Lainnya', rank: 6, batchCode: 'LAINNYA' };
}

function getServiceRank(courierName: string): number {
  const n = String(courierName || '').toLowerCase();
  if (n.includes('besok')) return 0;
  if (n.includes('standar')) return 1;
  if (n.includes('hemat')) return 2;
  return 3;
}

export function sortOnlineOrdersForProcessing(
  orders: OnlineOrder[],
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  options: { bySubService?: boolean } = {}
): OnlineOrder[] {
  const priorityMap = new Map<CourierGroup, number>();
  (setup.courierGroupOrder || DEFAULT_ONLINE_FULFILMENT_SETUP.courierGroupOrder).forEach((g, idx) => {
    priorityMap.set(g, idx);
  });

  return [...orders].sort((a, b) => {
    const pa = priorityMap.get(a.courier_group) ?? 99;
    const pb = priorityMap.get(b.courier_group) ?? 99;
    if (pa !== pb) return pa - pb;

    if (options.bySubService) {
      const ra = getServiceRank(a.courier_name);
      const rb = getServiceRank(b.courier_name);
      if (ra !== rb) return ra - rb;
      const cn = String(a.courier_name || '').localeCompare(String(b.courier_name || ''));
      if (cn !== 0) return cn;
    }

    const ta = parseFlexibleDateMs(a.paid_at || a.order_created_at) ?? Number.MAX_SAFE_INTEGER;
    const tb = parseFlexibleDateMs(b.paid_at || b.order_created_at) ?? Number.MAX_SAFE_INTEGER;
    if (ta !== tb) return ta - tb;

    return String(a.order_no || '').localeCompare(String(b.order_no || ''));
  });
}

export function getNextDailySeqStart(allOrders: OnlineOrder[], seqDate: string): number {
  let maxSeq = 0;
  for (const o of allOrders) {
    if (o.daily_seq_date === seqDate && typeof o.daily_seq_no === 'number' && o.daily_seq_no > maxSeq) {
      maxSeq = o.daily_seq_no;
    }
  }
  return maxSeq + 1;
}

export function getNextBatchIndexForDate(allOrders: OnlineOrder[], seqDate: string): number {
  const existingBatches = new Set<string>();
  let maxBatchNum = 0;
  for (const o of allOrders) {
    if (o.daily_seq_date === seqDate && o.batch_id) {
      existingBatches.add(o.batch_id);
      const m = /-B(\d+)-/i.exec(o.batch_id);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxBatchNum) maxBatchNum = n;
      }
    }
  }
  return Math.max(existingBatches.size, maxBatchNum) + 1;
}

export async function fetchServerSeqAndBatchState(
  marketplace: OnlineMarketplace,
  seqDate: string
): Promise<{ maxSeq: number; nextBatchIdx: number; fromServer: boolean }> {
  const mp = marketplace || 'shopee';
  if (tableModeKnown === 'system_docs' || !seqDate) {
    return { maxSeq: 0, nextBatchIdx: 1, fromServer: false };
  }
  try {
    const mpFilter = `marketplace=eq.${encodeURIComponent(mp)}`;
    const dateFilter = `daily_seq_date=eq.${encodeURIComponent(seqDate)}`;
    const [topSeqRows, batchRows] = await Promise.all([
      fulfilmentSupabaseFetch<Array<{ daily_seq_no: number | null }>>(
        'online_orders',
        'GET',
        null,
        `select=daily_seq_no&${mpFilter}&${dateFilter}&daily_seq_no=not.is.null&order=daily_seq_no.desc&limit=1`
      ),
      fulfilmentSupabaseFetch<Array<{ batch_id: string | null }>>(
        'online_orders',
        'GET',
        null,
        `select=batch_id&${mpFilter}&${dateFilter}&batch_id=neq.&limit=500`
      ),
    ]);
    tableModeKnown = 'table';
    const maxSeq =
      Array.isArray(topSeqRows) && topSeqRows[0] && typeof topSeqRows[0].daily_seq_no === 'number'
        ? topSeqRows[0].daily_seq_no
        : 0;
    const batchSet = new Set<string>();
    let maxBatchNum = 0;
    for (const r of Array.isArray(batchRows) ? batchRows : []) {
      const b = String(r?.batch_id || '').trim();
      if (!b) continue;
      batchSet.add(b);
      const m = /-B(\d+)-/i.exec(b);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxBatchNum) maxBatchNum = n;
      }
    }
    return {
      maxSeq,
      nextBatchIdx: Math.max(batchSet.size, maxBatchNum) + 1,
      fromServer: true,
    };
  } catch (err) {
    if (isMissingTableError(err)) {
      tableModeKnown = 'system_docs';
    }
    return { maxSeq: 0, nextBatchIdx: 1, fromServer: false };
  }
}

export async function fetchServerOrdersStatusByIds(
  orderIds: string[],
  marketplace?: OnlineMarketplace
): Promise<Map<string, OnlineOrder>> {
  const result = new Map<string, OnlineOrder>();
  const uniqueIds = Array.from(new Set(orderIds.map((id) => String(id || '').trim()).filter(Boolean)));
  if (uniqueIds.length === 0 || tableModeKnown === 'system_docs') return result;

  try {
    const mpFilter = marketplace ? `&marketplace=eq.${encodeURIComponent(marketplace)}` : '';
    const chunkSize = 80;
    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const encodedList = chunk.map((v) => `"${v.replace(/"/g, '')}"`).join(',');
      const rows = await fulfilmentSupabaseFetch<OnlineOrder[]>(
        'online_orders',
        'GET',
        null,
        `select=${ORDERS_SELECT_COLS}&id=in.(${encodedList})${mpFilter}`
      );
      for (const r of Array.isArray(rows) ? rows : []) {
        if (r && r.id) result.set(r.id, r);
      }
    }
    tableModeKnown = 'table';
  } catch (err) {
    if (isMissingTableError(err)) tableModeKnown = 'system_docs';
    else throw err;
  }
  return result;
}

export function canDeleteOnlineOrder(order: OnlineOrder | null | undefined): {
  allowed: boolean;
  reason?: string;
} {
  if (!order) return { allowed: false, reason: 'Pesanan tidak valid.' };
  if (order.wms_status !== 'new' && order.wms_status !== 'preorder') {
    return {
      allowed: false,
      reason: 'Hanya pesanan yang masih di Siap Diproses atau Pre-order yang boleh dihapus.',
    };
  }
  if (String(order.batch_id || '').trim()) {
    return {
      allowed: false,
      reason: `Pesanan sudah masuk batch ${order.batch_id} sehingga tidak boleh dihapus.`,
    };
  }
  if (typeof order.daily_seq_no === 'number' && order.daily_seq_no > 0) {
    return {
      allowed: false,
      reason: `Pesanan sudah memiliki nomor urut #${order.daily_seq_no} sehingga tidak boleh dihapus.`,
    };
  }
  return { allowed: true };
}

export async function deleteUnprocessedOnlineOrders(params: {
  orderIds: string[];
  allOrders: OnlineOrder[];
  marketplace: OnlineMarketplace;
  actor: string;
}): Promise<{
  updatedOrders: OnlineOrder[];
  deletedIds: string[];
  blockedOrders: Array<{ order_no: string; reason: string }>;
}> {
  const { orderIds, allOrders, marketplace, actor } = params;
  const mp = marketplace || 'shopee';
  const uniqueIds = Array.from(new Set(orderIds.map((id) => String(id || '').trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { updatedOrders: allOrders, deletedIds: [], blockedOrders: [] };
  }

  const localById = new Map<string, OnlineOrder>();
  for (const o of allOrders) localById.set(o.id, o);

  const blockedOrders: Array<{ order_no: string; reason: string }> = [];
  let candidateOrders: OnlineOrder[] = [];

  // 1. Verifikasi status terbaru langsung di server agar tidak menghapus pesanan yang baru diproses admin lain
  if (tableModeKnown !== 'system_docs') {
    const serverMap = await fetchServerOrdersStatusByIds(uniqueIds, mp);
    for (const id of uniqueIds) {
      const ord = serverMap.get(id) || localById.get(id);
      if (!ord) continue;
      const check = canDeleteOnlineOrder(ord);
      if (!check.allowed) {
        blockedOrders.push({ order_no: ord.order_no, reason: check.reason || 'Sudah diproses admin lain' });
      } else {
        candidateOrders.push(ord);
      }
    }

    // 2. Pastikan 0 riwayat packing pada universal_packing_records
    if (candidateOrders.length > 0) {
      try {
        const orderNoList = candidateOrders.map((o) => `"${String(o.order_no || '').replace(/"/g, '')}"`).join(',');
        const packedRows = await fulfilmentSupabaseFetch<Array<{ order_no: string }>>(
          'universal_packing_records',
          'GET',
          null,
          `select=order_no&order_no=in.(${orderNoList})&limit=50`
        ).catch(() => [] as Array<{ order_no: string }>);
        const packedSet = new Set(
          (Array.isArray(packedRows) ? packedRows : []).map((r) => String(r?.order_no || '').trim().toUpperCase())
        );
        if (packedSet.size > 0) {
          const stillSafe: OnlineOrder[] = [];
          for (const ord of candidateOrders) {
            if (packedSet.has(String(ord.order_no || '').trim().toUpperCase())) {
              blockedOrders.push({
                order_no: ord.order_no,
                reason: 'Pesanan sudah memiliki riwayat Scan Packing.',
              });
            } else {
              stillSafe.push(ord);
            }
          }
          candidateOrders = stillSafe;
        }
      } catch {
        // Jika tabel universal_packing_records belum ada, lanjutkan verifikasi status online_orders
      }
    }

    if (candidateOrders.length === 0) {
      return { updatedOrders: allOrders, deletedIds: [], blockedOrders };
    }

    // 3. Conditional DELETE di Supabase B (hanya jika wms_status masih new/preorder dan batch_id kosong)
    const deletedIds: string[] = [];
    const CONCURRENCY = 6;
    for (let i = 0; i < candidateOrders.length; i += CONCURRENCY) {
      const slice = candidateOrders.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        slice.map(async (ord) => {
          const rows = await fulfilmentSupabaseFetch<Array<{ id: string }>>(
            'online_orders',
            'DELETE',
            null,
            `id=eq.${encodeURIComponent(ord.id)}&wms_status=in.(new,preorder)&batch_id=eq.`,
            true
          );
          return { ord, deleted: Array.isArray(rows) && rows.length > 0 };
        })
      );
      for (const r of results) {
        if (r.deleted) {
          deletedIds.push(r.ord.id);
        } else {
          blockedOrders.push({
            order_no: r.ord.order_no,
            reason: 'Status pesanan baru saja berubah di server (kemungkinan sedang diproses admin lain).',
          });
        }
      }
    }

    const deletedSet = new Set(deletedIds);
    const updatedOrders = allOrders.filter((o) => !deletedSet.has(o.id));
    if (deletedIds.length > 0) {
      try {
        const deletedOrds = candidateOrders.filter((o) => deletedSet.has(o.id));
        recordActivity({
          module: 'pesanan',
          subModule: mp,
          action: 'delete',
          severity: 'critical',
          entityType: 'online_order',
          entityId: deletedOrds.length === 1 ? deletedOrds[0].order_no : `${mp.toUpperCase()}-DEL-${deletedOrds.length}`,
          summary: `Hapus ${deletedOrds.length} pesanan ${getMarketplaceLabel(mp)} belum diproses`,
          itemsSnapshot: deletedOrds.map((o) => ({
            sku: o.order_no,
            nama_produk: `${o.recipient_name || '-'} (${(o.items || []).length} item)`,
            size: getOnlineStageLabelForLog(o.wms_status),
            qty_before: (o.items || []).reduce((acc, it) => acc + Number(it.qty || 0), 0),
            keterangan: o.tracking_no || 'Tanpa resi',
          })),
          snapshotKind: 'delete_items',
          snapshotTitle: `Pesanan ${getMarketplaceLabel(mp)} yang Dihapus`,
          actorOverride: actor ? { username: actor, name: actor } : undefined,
        });
      } catch {}
      const mpFilter = `marketplace=eq.${encodeURIComponent(mp)}`;
      const freshWm = await fetchFulfilmentWatermark('online_orders', 'updated_at', mpFilter);
      const prevCache = ordersMemoryCacheMap.get(mp);
      const idbPrev = prevCache ? null : await readIdbOrdersSnapshot(mp);
      const nextWm = freshWm?.latestMarker || prevCache?.watermark || idbPrev?.watermark || '';
      const nextCount =
        freshWm && freshWm.totalCount >= 0
          ? freshWm.totalCount
          : Math.max(0, (prevCache?.count ?? idbPrev?.count ?? updatedOrders.length) - deletedIds.length);
      const nextArchiveCounts = prevCache?.archiveCounts ?? idbPrev?.archiveCounts;
      ordersMemoryCacheMap.set(mp, {
        orders: updatedOrders,
        storageMode: 'table',
        watermark: nextWm,
        count: nextCount,
        archiveCounts: nextArchiveCounts,
        ts: Date.now(),
      });
      await writeIdbOrdersSnapshot(updatedOrders, nextWm, nextCount, nextArchiveCounts, mp);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('wms_online_orders_mutated', {
            detail: { marketplaces: [mp], source: 'delete' },
          })
        );
      }
    }
    return { updatedOrders, deletedIds, blockedOrders };
  }

  // Fallback system_docs mode
  for (const id of uniqueIds) {
    const ord = localById.get(id);
    if (!ord) continue;
    const check = canDeleteOnlineOrder(ord);
    if (!check.allowed) {
      blockedOrders.push({ order_no: ord.order_no, reason: check.reason || 'Tidak memenuhi syarat hapus' });
    } else {
      candidateOrders.push(ord);
    }
  }
  const deletedIds = candidateOrders.map((o) => o.id);
  const deletedSet = new Set(deletedIds);
  const updatedOrders = allOrders.filter((o) => !deletedSet.has(o.id));
  if (deletedIds.length > 0) {
    await persistOrdersBatch([], updatedOrders, actor);
  }
  return { updatedOrders, deletedIds, blockedOrders };
}

export function buildPlannedCourierBlocks(
  selectedOrders: OnlineOrder[],
  allOrders: OnlineOrder[],
  seqDate: string,
  setup: OnlineFulfilmentSetup = DEFAULT_ONLINE_FULFILMENT_SETUP,
  marketplace: OnlineMarketplace = 'shopee',
  overrides?: { seqStartOverride?: number; batchIndexStartOverride?: number }
): { plannedOrders: PlannedOrderWithSeq[]; blocks: PlannedCourierBlock[]; seqStart: number; seqEnd: number } {
  const sorted = sortOnlineOrdersForProcessing(selectedOrders, setup, {
    bySubService: marketplace === 'tiktok',
  });
  const localSeqStart = getNextDailySeqStart(allOrders, seqDate);
  const seqStart =
    typeof overrides?.seqStartOverride === 'number' && overrides.seqStartOverride > 0
      ? Math.max(localSeqStart, overrides.seqStartOverride)
      : localSeqStart;
  const plannedOrders: PlannedOrderWithSeq[] = sorted.map((order, idx) => ({
    order,
    seqNo: seqStart + idx,
    seqDate,
  }));

  const byGroup = new Map<CourierGroup, PlannedOrderWithSeq[]>();
  for (const entry of plannedOrders) {
    const g = entry.order.courier_group;
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g)!.push(entry);
  }

  const orderedGroups = setup.courierGroupOrder || DEFAULT_ONLINE_FULFILMENT_SETUP.courierGroupOrder;
  const dateCompact = seqDate.replace(/-/g, '').slice(2); // YYMMDD
  const batchPrefix = getMarketplaceBatchPrefix(marketplace);
  const localBatchIdx = getNextBatchIndexForDate(allOrders, seqDate);
  let batchIdx =
    typeof overrides?.batchIndexStartOverride === 'number' && overrides.batchIndexStartOverride > 0
      ? Math.max(localBatchIdx, overrides.batchIndexStartOverride)
      : localBatchIdx;
  const blocks: PlannedCourierBlock[] = [];

  if (marketplace === 'tiktok') {
    const byTikTokBlock = new Map<
      string,
      { info: ReturnType<typeof getTikTokDeliveryBlockInfo>; list: PlannedOrderWithSeq[] }
    >();
    for (const entry of plannedOrders) {
      const info = getTikTokDeliveryBlockInfo(entry.order);
      if (!byTikTokBlock.has(info.key)) {
        byTikTokBlock.set(info.key, { info, list: [] });
      }
      byTikTokBlock.get(info.key)!.list.push(entry);
    }

    const sortedTikTokGroups = Array.from(byTikTokBlock.values()).sort(
      (a, b) => a.info.rank - b.info.rank
    );

    for (const { info, list } of sortedTikTokGroups) {
      if (!list.length) continue;
      const batchNoSj = `${batchPrefix}-${dateCompact}-B${batchIdx}-${info.batchCode}`;
      batchIdx += 1;

      const itemMap = new Map<string, PlannedPickingAggregateItem>();
      for (const entry of list) {
        for (const it of entry.order.items) {
          if (it.item_type === 'packaging') continue;
          if (it.item_type === 'gift' && it.check_mode === 'manual_check') continue;

          const cleanSku = String(it.sku || '').trim().toUpperCase();
          if (!cleanSku) continue;
          const existing = itemMap.get(cleanSku);
          if (existing) {
            existing.qty_req += it.qty;
            if (!existing.orderSeqNos.includes(entry.seqNo)) existing.orderSeqNos.push(entry.seqNo);
            if (!existing.orderNos.includes(entry.order.order_no)) existing.orderNos.push(entry.order.order_no);
          } else {
            itemMap.set(cleanSku, {
              sku: cleanSku,
              nama_produk: it.nama_produk,
              size: it.size || '-',
              qty_req: it.qty,
              orderSeqNos: [entry.seqNo],
              orderNos: [entry.order.order_no],
            });
          }
        }
      }

      const pickingItems = Array.from(itemMap.values());
      blocks.push({
        courierGroup: list[0].order.courier_group,
        label: info.label,
        batchNoSj,
        seqDate,
        seqStart: list[0].seqNo,
        seqEnd: list[list.length - 1].seqNo,
        plannedOrders: list,
        pickingItems,
        totalOrders: list.length,
        totalPickQty: pickingItems.reduce((s, it) => s + it.qty_req, 0),
      });
    }

    return {
      plannedOrders,
      blocks,
      seqStart,
      seqEnd: plannedOrders.length > 0 ? plannedOrders[plannedOrders.length - 1].seqNo : seqStart,
    };
  }

  for (const group of orderedGroups) {
    const list = byGroup.get(group);
    if (!list || list.length === 0) continue;

    const batchNoSj = `${batchPrefix}-${dateCompact}-B${batchIdx}-${group}`;
    batchIdx += 1;

    const itemMap = new Map<string, PlannedPickingAggregateItem>();
    for (const entry of list) {
      for (const it of entry.order.items) {
        // Kemasan dan hadiah centang manual tidak ikut picking list rak
        if (it.item_type === 'packaging') continue;
        if (it.item_type === 'gift' && it.check_mode === 'manual_check') continue;

        const cleanSku = String(it.sku || '').trim().toUpperCase();
        if (!cleanSku) continue;
        const existing = itemMap.get(cleanSku);
        if (existing) {
          existing.qty_req += it.qty;
          if (!existing.orderSeqNos.includes(entry.seqNo)) existing.orderSeqNos.push(entry.seqNo);
          if (!existing.orderNos.includes(entry.order.order_no)) existing.orderNos.push(entry.order.order_no);
        } else {
          itemMap.set(cleanSku, {
            sku: cleanSku,
            nama_produk: it.nama_produk,
            size: it.size || '-',
            qty_req: it.qty,
            orderSeqNos: [entry.seqNo],
            orderNos: [entry.order.order_no],
          });
        }
      }
    }

    const pickingItems = Array.from(itemMap.values());
    blocks.push({
      courierGroup: group,
      label: COURIER_GROUP_LABELS[group],
      batchNoSj,
      seqDate,
      seqStart: list[0].seqNo,
      seqEnd: list[list.length - 1].seqNo,
      plannedOrders: list,
      pickingItems,
      totalOrders: list.length,
      totalPickQty: pickingItems.reduce((s, it) => s + it.qty_req, 0),
    });
  }

  return {
    plannedOrders,
    blocks,
    seqStart,
    seqEnd: plannedOrders.length > 0 ? plannedOrders[plannedOrders.length - 1].seqNo : seqStart,
  };
}

/**
 * Hitung daftar stok cabang/store tampil untuk 1 SKU berdasarkan Setup Fulfilment & Master Produk
 * (0 byte egress tambahan: memakai getAllStoreStocksForSku yang aman dari tag price TP & mendukung fallback non-prioritas).
 */
export function computeDisplayStoreStocksForSku(
  sku: string,
  setup: Pick<OnlineFulfilmentSetup, 'storePriority' | 'maxStoresShown' | 'minStoreStock'>,
  productCatalog: ProductItem[] = [],
  fallbackStoreStocks: Array<{ store: string; qty: number }> = []
): Array<{ store: string; qty: number }> {
  const storePriority = setup.storePriority || DEFAULT_ONLINE_FULFILMENT_SETUP.storePriority;
  const maxStores = Math.max(1, Number(setup.maxStoresShown) || 3);
  const minStoreStock = Math.max(1, Number(setup.minStoreStock) || 1);
  return getAllStoreStocksForSku(sku, productCatalog, storePriority, fallbackStoreStocks)
    .filter((s) => s.qty >= minStoreStock)
    .slice(0, maxStores)
    .map((s) => ({ store: s.store, qty: s.qty }));
}

/**
 * Resolusi stok cabang/Store siap tampil untuk baris tabel atau cetakan A4 (Checklist / SJ Picking),
 * tetap fallback 0-egress ke Master Produk (`computeDisplayStoreStocksForSku`) apabila item sedang KOSONG
 * tetapi `stockMap` tidak memiliki entri untuk SKU terkait (mis. pesanan sudah Handed Over / Cetak Ulang).
 */
export function resolveDisplayStoreStocksForItem(params: {
  sku: string;
  itemType?: string;
  reqQty?: number;
  avail?: SkuAvailabilityInfo;
  lokasiLabel?: string;
  isShort?: boolean;
  setup: Pick<OnlineFulfilmentSetup, 'storePriority' | 'maxStoresShown' | 'minStoreStock'>;
  productCatalog?: ProductItem[];
}): Array<{ store: string; qty: number }> {
  if (params.itemType === 'packaging') return [];
  const reqQty = Math.max(1, Number(params.reqQty) || 1);
  const lok = String(params.lokasiLabel || '').trim().toUpperCase();
  const lokIsEmpty =
    !lok || lok === '-' || lok === '--' || lok === 'KOSONG' || lok === 'N/A' || lok.startsWith('KOSONG');
  const needsStoreInfo =
    Boolean(params.isShort) ||
    (params.avail ? params.avail.warehouseTotalQty < reqQty : lokIsEmpty);
  if (!needsStoreInfo) return [];
  if (params.avail?.storeStocks && params.avail.storeStocks.length > 0) {
    return params.avail.storeStocks;
  }
  return computeDisplayStoreStocksForSku(params.sku, params.setup, params.productCatalog || []);
}

/**
 * Hidrasi reaktif 0-egress `storeStocks` pada stockMap ketika `productCatalog` selesai dimuat
 * atau setting prioritas store berubah. Hanya mengalokasikan Map baru jika ada perubahan nyata.
 */
export function hydrateStockMapStoreStocks(
  stockMap: Map<string, SkuAvailabilityInfo>,
  setup: Pick<OnlineFulfilmentSetup, 'storePriority' | 'maxStoresShown' | 'minStoreStock'>,
  productCatalog: ProductItem[] = []
): Map<string, SkuAvailabilityInfo> {
  if (stockMap.size === 0) return stockMap;
  if ((!productCatalog || productCatalog.length === 0) && !getGlobalProductCatalogMap()) {
    return stockMap;
  }

  let changed = false;
  const next = new Map<string, SkuAvailabilityInfo>();

  stockMap.forEach((info, sku) => {
    const prevStores = info.storeStocks || [];
    const nextStores = computeDisplayStoreStocksForSku(sku, setup, productCatalog, prevStores);
    const isSame =
      prevStores.length === nextStores.length &&
      prevStores.every((s, idx) => s.store === nextStores[idx].store && s.qty === nextStores[idx].qty);

    if (isSame) {
      next.set(sku, info);
    } else {
      changed = true;
      next.set(sku, {
        ...info,
        storeStocks: nextStores,
      });
    }
  });

  return changed ? next : stockMap;
}

/**
 * Ambil ketersediaan stok live khusus SKU aktif yang belum ada di `currentStockMap`
 * (dipakai oleh Smart Delta Sync agar pesanan baru dari admin lain tetap mendapat badge Store/Lokasi tanpa re-fetch penuh).
 */
export async function fetchMissingActiveSkusAvailability(
  orders: OnlineOrder[],
  currentStockMap: Map<string, SkuAvailabilityInfo>,
  setup: OnlineFulfilmentSetup,
  productCatalog: ProductItem[] = [],
  marketplace?: OnlineMarketplace
): Promise<Map<string, SkuAvailabilityInfo> | null> {
  const missingSkus = new Set<string>();
  for (const ord of orders) {
    if (
      ord.wms_status !== 'new' &&
      ord.wms_status !== 'processing' &&
      ord.wms_status !== 'packed' &&
      ord.wms_status !== 'ready_pickup' &&
      ord.wms_status !== 'pending'
    ) {
      continue;
    }
    for (const it of ord.items) {
      if (it.item_type === 'packaging') continue;
      const clean = String(it.sku || '').trim().toUpperCase();
      if (clean && !currentStockMap.has(clean)) {
        missingSkus.add(clean);
      }
    }
  }
  if (missingSkus.size === 0) return null;

  const syntheticOrder = [
    {
      marketplace: marketplace || orders[0]?.marketplace || 'shopee',
      items: Array.from(missingSkus).map((sku) => ({ sku, item_type: 'sale' as const })),
    } as OnlineOrder,
  ];
  return fetchLiveWarehouseAndStoreAvailability(syntheticOrder, setup, productCatalog, {
    forceRefresh: false,
  });
}

export async function fetchLiveWarehouseAndStoreAvailability(
  orders: OnlineOrder[],
  setup: OnlineFulfilmentSetup,
  productCatalog: ProductItem[] = [],
  options?: { forceRefresh?: boolean }
): Promise<Map<string, SkuAvailabilityInfo>> {
  const result = new Map<string, SkuAvailabilityInfo>();
  const skuSet = new Set<string>();
  for (const ord of orders) {
    for (const it of ord.items) {
      if (it.item_type === 'packaging') continue;
      const clean = String(it.sku || '').trim().toUpperCase();
      if (clean) skuSet.add(clean);
    }
  }
  const uniqueSkus = Array.from(skuSet);
  if (uniqueSkus.length === 0) return result;

  let stockRows: Awaited<ReturnType<typeof fetchStockForSkus>> = [];
  try {
    stockRows = await fetchStockForSkus(uniqueSkus, { forceRefresh: options?.forceRefresh });
  } catch (err) {
    console.warn('[OnlineFulfilment] Gagal memuat lokasi rak live (fail-safe):', err);
  }

  const bySkuLocs = new Map<string, Array<{ lokasi: string; qty: number; area: string; priority: number }>>();
  for (const row of stockRows) {
    const sku = String(row.sku || '').trim().toUpperCase();
    const lok = String(row.lokasi || '').trim().toUpperCase();
    const qty = Number(row.sisa_stok) || 0;
    if (!sku || !lok || qty <= 0) continue;
    const priority = getPickingPriority(lok, row.area);
    const area = getAreaFromLokasi(lok, row.area);
    // Kecualikan Perbaikan, Sortir & Anomali dari picking otomatis (OnProgress Priority 4 diizinkan sebagai fallback stok virtual)
    if (priority > 4 || area === 'Perbaikan' || area === 'Anomali' || area === 'Sortir') continue;

    if (!bySkuLocs.has(sku)) bySkuLocs.set(sku, []);
    bySkuLocs.get(sku)!.push({ lokasi: lok, qty, area, priority });
  }

  for (const sku of uniqueSkus) {
    const rawLocs = bySkuLocs.get(sku) || [];
    const sortedPool = sortLocationsByChannelStrategy(rawLocs, 'online');
    const locs = sortedPool.primaryLocs.map((l) => ({
      lokasi: l.lokasi,
      qty: l.qty,
      area: l.area,
      priority: l.effectivePriority,
    }));

    const lookup = lookupProductBySku(sku, productCatalog);
    const storeStocks = computeDisplayStoreStocksForSku(sku, setup, productCatalog);

    const fallbackLoc = lookup.masterItem?.lokasi ? String(lookup.masterItem.lokasi).trim().toUpperCase() : '';
    result.set(sku, {
      sku,
      warehouseTotalQty: locs.reduce((s, l) => s + l.qty, 0),
      primaryLokasi: locs[0]?.lokasi || fallbackLoc || '-',
      locations: locs,
      storeStocks,
    });
  }

  recordChannelStockSyncTimestamp(`online:${orders[0]?.marketplace || 'default'}`);
  return result;
}

export function getLocationPriorityRank(lokasi: string): number {
  const clean = String(lokasi || '').trim().toUpperCase();
  if (!clean || clean === '-' || clean === '--' || clean === 'KOSONG') return 99;
  const area = getAreaFromLokasi(clean);
  if (area === 'Perbaikan' || area === 'Anomali') return 90;
  return getPickingPriority(clean, area);
}

export function sortPickingItemsByLocationPriority<T extends { sku: string }>(
  items: T[],
  getLokasi: (item: T) => string
): T[] {
  return [...items].sort((a, b) => {
    const la = String(getLokasi(a) || '').trim().toUpperCase() || '-';
    const lb = String(getLokasi(b) || '').trim().toUpperCase() || '-';
    const pa = getLocationPriorityRank(la);
    const pb = getLocationPriorityRank(lb);
    if (pa !== pb) return pa - pb;
    if (la !== lb) return la.localeCompare(lb);
    return String(a.sku || '').localeCompare(String(b.sku || ''));
  });
}

export function generateOnlinePickingWaMessage(
  block: PlannedCourierBlock,
  stockMap: Map<string, SkuAvailabilityInfo>,
  invoicePicking?: string,
  marketplace: OnlineMarketplace = 'shopee'
): string {
  const mpTitle = getMarketplaceLabel(marketplace).toUpperCase();
  const isBlokF = block.zone === 'BLOK_F' || isBlokFSjCode(block.batchNoSj);
  const cleanCourierLabel = block.label.replace(/\s*·\s*BLOK F$/i, '').trim().toUpperCase();

  const itemsWithLoc =
    Array.isArray(block.allocatedItems) && block.allocatedItems.length > 0
      ? sortPickingItemsByLocationPriority(
          block.allocatedItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty_req: it.qty_req,
            lokasi: it.lokasi || '-',
            locationDetail: it.locationDetail,
            isKosong: it.isKosong,
            kosongReason: it.kosongReason,
            whQty: it.freeBeforeQty,
            holdingBatches: it.holdingBatches,
            storeStocks: it.storeStocks || [],
            orderSeqNos: it.orderSeqNos,
          })),
          (it) => (it.isKosong && isKosongOrEmptyLocation(it.lokasi) ? 'KOSONG' : it.lokasi)
        )
      : sortPickingItemsByLocationPriority(
          block.pickingItems.map((it) => {
            const avail = stockMap.get(it.sku);
            return {
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size,
              qty_req: it.qty_req,
              lokasi: avail?.primaryLokasi || '-',
              locationDetail: avail?.primaryLokasi || '-',
              isKosong: (avail?.warehouseTotalQty ?? 0) < it.qty_req,
              whQty: avail?.warehouseTotalQty ?? 0,
              storeStocks: avail?.storeStocks || [],
              orderSeqNos: it.orderSeqNos,
            };
          }),
          (it) => it.lokasi
        );

  return formatWaPickingBatchMessage({
    title: isBlokF
      ? `PICKING BLOK F · ${mpTitle} (${cleanCourierLabel})`
      : `PICKING ${mpTitle} · ${cleanCourierLabel}`,
    batchCode: block.batchNoSj,
    batchLabel: isBlokF ? 'SJ Blok F' : 'Batch',
    parentBatchCode: isBlokF
      ? block.parentBatchNoSj || getParentBatchSjCode(block.batchNoSj)
      : undefined,
    seqStart: block.seqStart,
    seqEnd: block.seqEnd,
    totalOrders: block.totalOrders,
    totalPickQty: block.totalPickQty,
    invoicePicking,
    items: itemsWithLoc,
    resolveArea: getAreaFromLokasi,
  });
}

export async function resendOnlineBatchPickingWa(params: {
  block: PlannedCourierBlock;
  stockMap: Map<string, SkuAvailabilityInfo>;
  setup?: OnlineFulfilmentSetup;
  marketplace?: OnlineMarketplace;
  whInvoicePicking?: string;
  bfInvoicePicking?: string;
}): Promise<{
  sentCount: number;
  details: Array<{ zone: 'WAREHOUSE' | 'BLOK_F'; target: string; success: boolean; error?: string }>;
}> {
  const { block, stockMap, setup, whInvoicePicking, bfInvoicePicking } = params;
  const mp: OnlineMarketplace = params.marketplace || block.plannedOrders[0]?.order?.marketplace || 'shopee';
  const skus = Array.from(new Set(block.pickingItems.map((it) => it.sku).filter(Boolean)));
  const activeReservations = skus.length
    ? await fetchActivePickingReservationsForSkus(skus, expandBatchIdsWithBlokF([block.batchNoSj])).catch(
        () => new Map()
      )
    : new Map();
  const zoneMap = allocateBlocksByZoneWithReservations([block], stockMap, activeReservations);
  const alloc = zoneMap.get(block.batchNoSj);
  const warehouseItems = alloc?.warehouseItems || [];
  const blokFItems = alloc?.blokFItems || [];
  const details: Array<{ zone: 'WAREHOUSE' | 'BLOK_F'; target: string; success: boolean; error?: string }> = [];

  if (warehouseItems.length > 0 || blokFItems.length === 0) {
    const whBlock: PlannedCourierBlock = {
      ...block,
      parentBatchNoSj: block.batchNoSj,
      zone: 'WAREHOUSE',
      allocatedItems: warehouseItems.length > 0 ? warehouseItems : block.allocatedItems,
      totalPickQty:
        warehouseItems.length > 0
          ? warehouseItems.reduce((s, it) => s + it.qty_req, 0)
          : block.totalPickQty,
    };
    const target = resolveOnlineWaGroupTarget(setup);
    const msg = generateOnlinePickingWaMessage(whBlock, stockMap, whInvoicePicking, mp);
    const res = await sendFonnteMessage(target, msg);
    details.push({
      zone: 'WAREHOUSE',
      target,
      success: res.success,
      error: res.success ? undefined : res.message,
    });
  }

  if (blokFItems.length > 0) {
    const blokFSj = getBlokFSjCode(block.batchNoSj);
    const bfBlock: PlannedCourierBlock = {
      ...block,
      batchNoSj: blokFSj,
      parentBatchNoSj: block.batchNoSj,
      zone: 'BLOK_F',
      label: `${block.label} · BLOK F`,
      pickingItems: blokFItems.map((it) => ({
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size,
        qty_req: it.qty_req,
        orderSeqNos: it.orderSeqNos,
        orderNos: it.orderNos,
      })),
      allocatedItems: blokFItems,
      totalPickQty: blokFItems.reduce((s, it) => s + it.qty_req, 0),
    };
    const target = resolveBlokFWaGroupTarget(setup);
    const msg = generateOnlinePickingWaMessage(bfBlock, stockMap, bfInvoicePicking || whInvoicePicking, mp);
    const res = await sendFonnteMessage(target, msg);
    details.push({
      zone: 'BLOK_F',
      target,
      success: res.success,
      error: res.success ? undefined : res.message,
    });
  }

  return {
    sentCount: details.filter((d) => d.success).length,
    details,
  };
}

export async function commitOnlineBatchPicking(params: {
  blocks: PlannedCourierBlock[];
  stockMap: Map<string, SkuAvailabilityInfo>;
  allOrders: OnlineOrder[];
  actor: string;
  sendToApp: boolean;
  sendWaFonnte: boolean;
  waGroupTarget?: string;
  marketplace?: OnlineMarketplace;
  setup?: OnlineFulfilmentSetup;
  seqDate?: string;
}): Promise<{
  updatedOrders: OnlineOrder[];
  createdBatches: Array<{
    batchNoSj: string;
    courierGroup: CourierGroup;
    seqStart: number;
    seqEnd: number;
    invoicePicking?: string;
    waText: string;
    waSent: boolean;
    waError?: string;
    waTarget?: string;
  }>;
  actualBlocks: PlannedCourierBlock[];
  actualPlannedOrders: PlannedOrderWithSeq[];
  skippedOrders: Array<{ order_no: string; status: string; batch_id?: string; daily_seq_no?: number | null }>;
  seqAdjusted: boolean;
}> {
  const { blocks, stockMap, allOrders, actor, sendWaFonnte, waGroupTarget } = params;
  const mp: OnlineMarketplace = params.marketplace || allOrders[0]?.marketplace || 'shopee';
  const mpLabel = mp === 'tiktok' ? 'TikTok/Tokped' : getMarketplaceLabel(mp);
  const effectiveSetup = params.setup || DEFAULT_ONLINE_FULFILMENT_SETUP;
  const targetSeqDate = params.seqDate || blocks[0]?.seqDate || getDefaultSeqDate(effectiveSetup.closingHour).todayStr;
  const initialRequestedOrders: OnlineOrder[] = blocks.flatMap((b) => b.plannedOrders.map((p) => p.order));
  const initialSeqStart = blocks[0]?.seqStart ?? 0;

  const createdBatches: Array<{
    batchNoSj: string;
    courierGroup: CourierGroup;
    seqStart: number;
    seqEnd: number;
    invoicePicking?: string;
    waText: string;
    waSent: boolean;
    waError?: string;
    waTarget?: string;
  }> = [];

  const skippedOrders: Array<{
    order_no: string;
    status: string;
    batch_id?: string;
    daily_seq_no?: number | null;
  }> = [];

  // =========================================================================
  // JALUR ATOMIC SERVER CLAIM (Supabase B table mode):
  // 1) Verifikasi status & nomor urut terbaru langsung di server
  // 2) Conditional PATCH (wms_status=eq.new & batch_id=eq.) DULU sebelum buat Tugas Picking
  // 3) Cek bentrok nomor urut post-claim (antisipasi 2 admin klik di milidetik sama)
  // 4) Buat Tugas Picking HANYA untuk pesanan yang benar-benar berhasil diklaim
  //    (dengan rollback otomatis jika pembuatan Tugas Picking gagal jaringan)
  // =========================================================================
  if (tableModeKnown !== 'system_docs' && initialRequestedOrders.length > 0) {
    const requestedIds = Array.from(new Set(initialRequestedOrders.map((o) => o.id)));
    const serverStatusMap = await fetchServerOrdersStatusByIds(requestedIds, mp);

    const mergedAllMap = new Map<string, OnlineOrder>();
    for (const o of allOrders) mergedAllMap.set(o.id, o);
    for (const srv of serverStatusMap.values()) mergedAllMap.set(srv.id, srv);
    const mergedAllOrders = Array.from(mergedAllMap.values());

    const claimableOrders: OnlineOrder[] = [];
    for (const reqOrd of initialRequestedOrders) {
      const liveOrd = serverStatusMap.get(reqOrd.id) || reqOrd;
      const alreadyClaimed =
        liveOrd.wms_status !== 'new' ||
        Boolean(String(liveOrd.batch_id || '').trim()) ||
        (typeof liveOrd.daily_seq_no === 'number' && liveOrd.daily_seq_no > 0);
      if (alreadyClaimed) {
        skippedOrders.push({
          order_no: liveOrd.order_no,
          status: liveOrd.wms_status,
          batch_id: liveOrd.batch_id,
          daily_seq_no: liveOrd.daily_seq_no,
        });
      } else {
        claimableOrders.push(liveOrd);
      }
    }

    if (claimableOrders.length === 0) {
      // Perbarui cache lokal agar layar admin langsung melihat status terbaru
      const mpFilter = `marketplace=eq.${encodeURIComponent(mp)}`;
      const freshWm = await fetchFulfilmentWatermark('online_orders', 'updated_at', mpFilter);
      const prevCache = ordersMemoryCacheMap.get(mp);
      const idbPrev = prevCache ? null : await readIdbOrdersSnapshot(mp);
      const nextWm = freshWm?.latestMarker || prevCache?.watermark || idbPrev?.watermark || '';
      const nextCount = freshWm && freshWm.totalCount >= 0 ? freshWm.totalCount : prevCache?.count ?? idbPrev?.count;
      const nextArchiveCounts = prevCache?.archiveCounts ?? idbPrev?.archiveCounts;
      ordersMemoryCacheMap.set(mp, {
        orders: mergedAllOrders,
        storageMode: 'table',
        watermark: nextWm,
        count: nextCount ?? mergedAllOrders.length,
        archiveCounts: nextArchiveCounts,
        ts: Date.now(),
      });
      await writeIdbOrdersSnapshot(mergedAllOrders, nextWm, nextCount, nextArchiveCounts, mp);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('wms_online_orders_mutated', { detail: { marketplaces: [mp], source: 'batch_conflict' } })
        );
      }
      throw new Error(
        `Semua pesanan yang dipilih (${skippedOrders.length} pesanan) sudah diproses oleh admin lain. Daftar pesanan diperbarui.`
      );
    }

    const serverSeq = await fetchServerSeqAndBatchState(mp, targetSeqDate);
    let rebuilt = buildPlannedCourierBlocks(
      claimableOrders,
      mergedAllOrders,
      targetSeqDate,
      effectiveSetup,
      mp,
      serverSeq.fromServer
        ? {
            seqStartOverride: serverSeq.maxSeq + 1,
            batchIndexStartOverride: serverSeq.nextBatchIdx,
          }
        : undefined
    );

    const nowIso = new Date().toISOString();
    const buildClaimPayload = (entry: PlannedOrderWithSeq, batchNoSj: string) => {
      const order = entry.order;
      const enrichedItems = order.items.map((it) => {
        const avail = stockMap.get(String(it.sku || '').trim().toUpperCase());
        return avail && avail.primaryLokasi && avail.primaryLokasi !== '-'
          ? { ...it, lokasi: avail.primaryLokasi }
          : it;
      });
      return {
        daily_seq_date: entry.seqDate,
        daily_seq_no: entry.seqNo,
        batch_id: batchNoSj,
        wms_status: 'processing' as OnlineWmsStatus,
        items: enrichedItems,
        updated_at: nowIso,
      };
    };

    const claimTargets: Array<{ entry: PlannedOrderWithSeq; batchNoSj: string }> = [];
    for (const blk of rebuilt.blocks) {
      for (const entry of blk.plannedOrders) {
        claimTargets.push({ entry, batchNoSj: blk.batchNoSj });
      }
    }

    const claimedById = new Map<string, OnlineOrder>();
    const claimedOriginalBatchById = new Map<string, string>();
    const lostRaceIds = new Set<string>();
    const CONCURRENCY = 8;

    for (let i = 0; i < claimTargets.length; i += CONCURRENCY) {
      const slice = claimTargets.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        slice.map(async ({ entry, batchNoSj }) => {
          const patchPayload = buildClaimPayload(entry, batchNoSj);
          const rows = await fulfilmentSupabaseFetch<OnlineOrder[]>(
            'online_orders',
            'PATCH',
            patchPayload,
            `id=eq.${encodeURIComponent(entry.order.id)}&wms_status=eq.new&batch_id=eq.`,
            true
          );
          return { entry, batchNoSj, patched: Array.isArray(rows) && rows.length > 0 ? rows[0] : null };
        })
      );
      for (const r of results) {
        if (r.patched) {
          claimedById.set(r.entry.order.id, r.patched);
          claimedOriginalBatchById.set(r.entry.order.id, r.batchNoSj);
        } else {
          lostRaceIds.add(r.entry.order.id);
          skippedOrders.push({
            order_no: r.entry.order.order_no,
            status: 'processing',
          });
        }
      }
    }

    if (claimedById.size === 0) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('wms_online_orders_mutated', { detail: { marketplaces: [mp], source: 'batch_conflict' } })
        );
      }
      throw new Error(
        'Semua pesanan baru saja diklaim oleh admin lain di detik yang sama. Tidak ada tugas picking ganda yang dibuat.'
      );
    }

    // Cek bentrok nomor urut post-claim (antisipasi 2 admin memproses pesanan berbeda di milidetik sama)
    // ATAU rapikan nomor jika sebagian kecil pesanan kalah race di tengah-tengah blok
    let needsResequence = lostRaceIds.size > 0;
    if (!needsResequence && rebuilt.plannedOrders.length > 0) {
      try {
        const minSeq = rebuilt.seqStart;
        const maxSeq = rebuilt.seqEnd;
        const mpFilter = `marketplace=eq.${encodeURIComponent(mp)}`;
        const dateFilter = `daily_seq_date=eq.${encodeURIComponent(targetSeqDate)}`;
        const rangeRows = await fulfilmentSupabaseFetch<Array<{ id: string; daily_seq_no: number }>>(
          'online_orders',
          'GET',
          null,
          `select=id,daily_seq_no&${mpFilter}&${dateFilter}&daily_seq_no=gte.${minSeq}&daily_seq_no=lte.${maxSeq}&limit=200`
        );
        for (const r of Array.isArray(rangeRows) ? rangeRows : []) {
          if (r && r.id && !claimedById.has(r.id)) {
            needsResequence = true;
            break;
          }
        }
      } catch {
        // Non-fatal: lanjutkan dengan hasil claim
      }
    }

    if (needsResequence) {
      const claimedOrdersList = Array.from(claimedById.values());
      const freshSeq = await fetchServerSeqAndBatchState(mp, targetSeqDate);
      rebuilt = buildPlannedCourierBlocks(
        claimedOrdersList,
        mergedAllOrders,
        targetSeqDate,
        effectiveSetup,
        mp,
        freshSeq.fromServer
          ? {
              seqStartOverride: freshSeq.maxSeq + 1,
              batchIndexStartOverride: freshSeq.nextBatchIdx,
            }
          : undefined
      );
      const reseqTargets: Array<{ entry: PlannedOrderWithSeq; batchNoSj: string }> = [];
      for (const blk of rebuilt.blocks) {
        for (const entry of blk.plannedOrders) {
          reseqTargets.push({ entry, batchNoSj: blk.batchNoSj });
        }
      }
      const reseqNow = new Date().toISOString();
      for (let i = 0; i < reseqTargets.length; i += CONCURRENCY) {
        const slice = reseqTargets.slice(i, i + CONCURRENCY);
        await Promise.all(
          slice.map(async ({ entry, batchNoSj }) => {
            const oldBatch = claimedOriginalBatchById.get(entry.order.id) || '';
            const rows = await fulfilmentSupabaseFetch<OnlineOrder[]>(
              'online_orders',
              'PATCH',
              {
                daily_seq_date: entry.seqDate,
                daily_seq_no: entry.seqNo,
                batch_id: batchNoSj,
                updated_at: reseqNow,
              },
              oldBatch
                ? `id=eq.${encodeURIComponent(entry.order.id)}&batch_id=eq.${encodeURIComponent(oldBatch)}`
                : `id=eq.${encodeURIComponent(entry.order.id)}`,
              true
            );
            if (Array.isArray(rows) && rows[0]) {
              claimedById.set(entry.order.id, rows[0]);
              claimedOriginalBatchById.set(entry.order.id, batchNoSj);
            }
          })
        );
      }
    }

    // Sekarang buat Tugas Picking HANYA untuk blok yang berhasil diklaim.
    // Jika pembuatan Tugas Picking gagal jaringan, rollback status pesanan blok tersebut ke 'new'.
    const rollbackBlockOrders = async (block: PlannedCourierBlock) => {
      const rollbackIso = new Date().toISOString();
      await Promise.all(
        block.plannedOrders.map((entry) =>
          fulfilmentSupabaseFetch(
            'online_orders',
            'PATCH',
            {
              wms_status: 'new',
              batch_id: '',
              daily_seq_no: null,
              daily_seq_date: '',
              updated_at: rollbackIso,
            },
            `id=eq.${encodeURIComponent(entry.order.id)}&batch_id=eq.${encodeURIComponent(block.batchNoSj)}`,
            false
          ).catch(() => {})
        )
      );
    };

    // 4. Tarik antrean picking_list aktif lintas channel (on-demand) untuk Virtual Stock Reservation + Split 2 Zona (Warehouse vs Blok F)
    const allCommitSkus = Array.from(
      new Set(rebuilt.blocks.flatMap((b) => b.pickingItems.map((it) => it.sku)).filter(Boolean))
    );
    const activeReservations = await fetchActivePickingReservationsForSkus(
      allCommitSkus,
      expandBatchIdsWithBlokF(rebuilt.blocks.map((b) => b.batchNoSj))
    );
    const zoneAllocations = allocateBlocksByZoneWithReservations(rebuilt.blocks, stockMap, activeReservations);
    const printBlocks: PlannedCourierBlock[] = [];
    const onlineWaTarget = resolveOnlineWaGroupTarget(effectiveSetup, waGroupTarget);
    const blokFWaTarget = resolveBlokFWaGroupTarget(effectiveSetup);

    const succeededBlockOrderIds = new Set<string>();
    for (const block of rebuilt.blocks) {
      const alloc = zoneAllocations.get(block.batchNoSj);
      const buildingBuckets = alloc?.buildingBuckets;

      // Mode Split Tugas & Cetak A4 per Gedung (ketika diaktifkan di Setup Prioritas Picking)
      if (buildingBuckets && buildingBuckets.length > 0) {
        for (const bucket of buildingBuckets) {
          if (!bucket.items || bucket.items.length === 0) continue;
          const isBlokFBucket = bucket.buildingId === 'gudang_2_blok_f';
          const bucketPayload = sortPickingItemsByLocationPriority(
            bucket.items.map((it) => ({
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size || '-',
              lokasi: it.lokasi || (isBlokFBucket ? 'BLOK F' : '-'),
              qty_req: it.qty_req,
            })),
            (it) => it.lokasi
          );

          let bucketInvoicePicking: string | undefined;
          try {
            const bRes = await createPickingSuratJalanSupabase(
              bucket.sjCode,
              `[${bucket.buildingName.toUpperCase()}] ${mpLabel} - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
              bucketPayload
            );
            bucketInvoicePicking = bRes.invoice_picking;
          } catch (pickErr) {
            await rollbackBlockOrders(block);
            throw pickErr;
          }

          const bucketBlock: PlannedCourierBlock = {
            ...block,
            batchNoSj: bucket.sjCode,
            parentBatchNoSj: block.batchNoSj,
            zone: isBlokFBucket ? 'BLOK_F' : 'WAREHOUSE',
            label: `${block.label} · ${bucket.buildingName}`,
            pickingItems: bucket.items.map((it) => ({
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size,
              qty_req: it.qty_req,
              orderSeqNos: it.orderSeqNos,
              orderNos: it.orderNos,
            })),
            allocatedItems: bucket.items,
            totalPickQty: bucket.totalQty,
          };
          printBlocks.push(bucketBlock);

          const waText = generateOnlinePickingWaMessage(bucketBlock, stockMap, bucketInvoicePicking, mp);
          let waSent = false;
          let waError: string | undefined;
          const waTargetForBucket = isBlokFBucket ? blokFWaTarget : onlineWaTarget;

          if (sendWaFonnte) {
            if (waTargetForBucket) {
              try {
                const waRes = await sendFonnteMessage(waTargetForBucket, waText);
                waSent = waRes.success;
                if (!waRes.success) waError = waRes.message;
              } catch (err: any) {
                waError = err?.message || `Gagal kirim WhatsApp ${bucket.buildingName}`;
              }
            } else {
              waError = isBlokFBucket
                ? 'Target grup WhatsApp Blok F belum diatur'
                : 'Target grup WhatsApp Picking Online belum diatur';
            }
          }

          createdBatches.push({
            batchNoSj: bucket.sjCode,
            courierGroup: block.courierGroup,
            seqStart: block.seqStart,
            seqEnd: block.seqEnd,
            invoicePicking: bucketInvoicePicking,
            waText,
            waSent,
            waError,
            waTarget: waTargetForBucket,
          });
        }

        for (const entry of block.plannedOrders) succeededBlockOrderIds.add(entry.order.id);
        continue;
      }

      const warehouseItems = alloc?.warehouseItems || [];
      const blokFItems = alloc?.blokFItems || [];

      let whInvoicePicking: string | undefined;
      let bfInvoicePicking: string | undefined;

      // 4A. Tugas Picking Zona Warehouse (A-E, Aksesoris, X, R/V/Z + item Stok Kosong/Store)
      if (warehouseItems.length > 0) {
        const whPayload = sortPickingItemsByLocationPriority(
          warehouseItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size || '-',
            lokasi: it.lokasi || '-',
            qty_req: it.qty_req,
          })),
          (it) => it.lokasi
        );
        try {
          const appRes = await createPickingSuratJalanSupabase(
            block.batchNoSj,
            `${mpLabel} - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
            whPayload
          );
          whInvoicePicking = appRes.invoice_picking;
        } catch (pickErr) {
          await rollbackBlockOrders(block);
          throw pickErr;
        }

        const whBlock: PlannedCourierBlock = {
          ...block,
          parentBatchNoSj: block.batchNoSj,
          zone: 'WAREHOUSE',
          pickingItems: warehouseItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty_req: it.qty_req,
            orderSeqNos: it.orderSeqNos,
            orderNos: it.orderNos,
          })),
          allocatedItems: warehouseItems,
          totalPickQty: warehouseItems.reduce((s, it) => s + it.qty_req, 0),
        };
        printBlocks.push(whBlock);

        const waText = generateOnlinePickingWaMessage(whBlock, stockMap, whInvoicePicking, mp);
        let waSent = false;
        let waError: string | undefined;

        if (sendWaFonnte) {
          const target = onlineWaTarget;
          if (target) {
            try {
              const waRes = await sendFonnteMessage(target, waText);
              waSent = waRes.success;
              if (!waRes.success) waError = waRes.message;
            } catch (err: any) {
              waError = err?.message || 'Gagal kirim WhatsApp';
            }
          } else {
            waError = 'Target grup WhatsApp Picking Online belum diatur';
          }
        }

        createdBatches.push({
          batchNoSj: block.batchNoSj,
          courierGroup: block.courierGroup,
          seqStart: block.seqStart,
          seqEnd: block.seqEnd,
          invoicePicking: whInvoicePicking,
          waText,
          waSent,
          waError,
          waTarget: onlineWaTarget,
        });
      }

      // 4B. Tugas Picking Zona Blok F (SHOPEE, TIKTOK, IGLIVE, STUDIO) — SJ & QR terpisah (`<batch>-BF`)
      if (blokFItems.length > 0) {
        const blokFSj = getBlokFSjCode(block.batchNoSj);
        const bfPayload = sortPickingItemsByLocationPriority(
          blokFItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size || '-',
            lokasi: it.lokasi || 'BLOK F',
            qty_req: it.qty_req,
          })),
          (it) => it.lokasi
        );
        try {
          const bfRes = await createPickingSuratJalanSupabase(
            blokFSj,
            `[BLOK F] ${mpLabel} - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
            bfPayload
          );
          bfInvoicePicking = bfRes.invoice_picking;
        } catch (pickErr) {
          await rollbackBlockOrders(block);
          throw pickErr;
        }

        const bfBlock: PlannedCourierBlock = {
          ...block,
          batchNoSj: blokFSj,
          parentBatchNoSj: block.batchNoSj,
          zone: 'BLOK_F',
          label: `${block.label} · BLOK F`,
          pickingItems: blokFItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty_req: it.qty_req,
            orderSeqNos: it.orderSeqNos,
            orderNos: it.orderNos,
          })),
          allocatedItems: blokFItems,
          totalPickQty: blokFItems.reduce((s, it) => s + it.qty_req, 0),
        };
        printBlocks.push(bfBlock);

        const bfWaText = generateOnlinePickingWaMessage(bfBlock, stockMap, bfInvoicePicking, mp);
        let bfWaSent = false;
        let bfWaError: string | undefined;

        if (sendWaFonnte) {
          const target = blokFWaTarget;
          if (target) {
            try {
              const waRes = await sendFonnteMessage(target, bfWaText);
              bfWaSent = waRes.success;
              if (!waRes.success) bfWaError = waRes.message;
            } catch (err: any) {
              bfWaError = err?.message || 'Gagal kirim WhatsApp Blok F';
            }
          } else {
            bfWaError = 'Target grup WhatsApp Blok F belum diatur';
          }
        }

        createdBatches.push({
          batchNoSj: blokFSj,
          courierGroup: block.courierGroup,
          seqStart: block.seqStart,
          seqEnd: block.seqEnd,
          invoicePicking: bfInvoicePicking,
          waText: bfWaText,
          waSent: bfWaSent,
          waError: bfWaError,
          waTarget: blokFWaTarget,
        });
      }

      for (const entry of block.plannedOrders) succeededBlockOrderIds.add(entry.order.id);
    }

    // Sinkronkan cache lokal & watermark setelah sukses
    for (const [id, claimedOrd] of claimedById.entries()) {
      if (succeededBlockOrderIds.has(id)) {
        mergedAllMap.set(id, claimedOrd);
      }
    }
    const updatedOrders = Array.from(mergedAllMap.values()).sort((a, b) =>
      String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
    );

    const mpFilter = `marketplace=eq.${encodeURIComponent(mp)}`;
    const freshWm = await fetchFulfilmentWatermark('online_orders', 'updated_at', mpFilter);
    const prevCache = ordersMemoryCacheMap.get(mp);
    const idbPrev = prevCache ? null : await readIdbOrdersSnapshot(mp);
    const nextWm = freshWm?.latestMarker || prevCache?.watermark || idbPrev?.watermark || nowIso;
    const nextCount =
      freshWm && freshWm.totalCount >= 0
        ? freshWm.totalCount
        : prevCache?.count ?? idbPrev?.count ?? updatedOrders.length;
    const nextArchiveCounts = prevCache?.archiveCounts ?? idbPrev?.archiveCounts;
    ordersMemoryCacheMap.set(mp, {
      orders: updatedOrders,
      storageMode: 'table',
      watermark: nextWm,
      count: nextCount,
      archiveCounts: nextArchiveCounts,
      ts: Date.now(),
    });
    await writeIdbOrdersSnapshot(updatedOrders, nextWm, nextCount, nextArchiveCounts, mp);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('wms_online_orders_mutated', {
          detail: { marketplaces: [mp], source: 'batch_picking' },
        })
      );
    }

    const seqAdjusted = rebuilt.seqStart !== initialSeqStart;
    return {
      updatedOrders,
      createdBatches,
      actualBlocks: printBlocks.length > 0 ? printBlocks : rebuilt.blocks,
      actualPlannedOrders: rebuilt.plannedOrders,
      skippedOrders,
      seqAdjusted,
    };
  }

  // Fallback legacy system_docs mode
  const orderAssignMap = new Map<string, { seqNo: number; seqDate: string; batchNoSj: string }>();

  for (const block of blocks) {
    let invoicePicking: string | undefined;

    if (block.pickingItems.length > 0) {
      const pickingPayload = sortPickingItemsByLocationPriority(
        block.pickingItems.map((it) => {
          const avail = stockMap.get(it.sku);
          return {
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size || '-',
            lokasi: avail?.primaryLokasi || '-',
            qty_req: it.qty_req,
          };
        }),
        (it) => it.lokasi
      );

      const appRes = await createPickingSuratJalanSupabase(
        block.batchNoSj,
        `${mpLabel} - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
        pickingPayload
      );
      invoicePicking = appRes.invoice_picking;
    }

    const waText = generateOnlinePickingWaMessage(block, stockMap, invoicePicking, mp);
    let waSent = false;
    let waError: string | undefined;

    if (sendWaFonnte) {
      const target = resolveOnlineWaGroupTarget(effectiveSetup, waGroupTarget);
      if (target) {
        try {
          const waRes = await sendFonnteMessage(target, waText);
          waSent = waRes.success;
          if (!waRes.success) waError = waRes.message;
        } catch (err: any) {
          waError = err?.message || 'Gagal kirim WhatsApp';
        }
      } else {
        waError = 'Target grup WhatsApp Picking Online belum diatur';
      }
    }

    createdBatches.push({
      batchNoSj: block.batchNoSj,
      courierGroup: block.courierGroup,
      seqStart: block.seqStart,
      seqEnd: block.seqEnd,
      invoicePicking,
      waText,
      waSent,
      waError,
      waTarget: resolveOnlineWaGroupTarget(effectiveSetup, waGroupTarget),
    });

    for (const entry of block.plannedOrders) {
      orderAssignMap.set(entry.order.id, {
        seqNo: entry.seqNo,
        seqDate: entry.seqDate,
        batchNoSj: block.batchNoSj,
      });
    }
  }

  const targetIds = Array.from(orderAssignMap.keys());
  const updatedOrders = await updateOnlineOrdersBatchFields(
    targetIds,
    (order) => {
      const assign = orderAssignMap.get(order.id)!;
      const enrichedItems = order.items.map((it) => {
        const avail = stockMap.get(String(it.sku || '').trim().toUpperCase());
        return avail && avail.primaryLokasi && avail.primaryLokasi !== '-'
          ? { ...it, lokasi: avail.primaryLokasi }
          : it;
      });
      return {
        daily_seq_date: assign.seqDate,
        daily_seq_no: assign.seqNo,
        batch_id: assign.batchNoSj,
        wms_status: 'processing' as OnlineWmsStatus,
        items: enrichedItems,
      };
    },
    allOrders,
    actor
  );

  return {
    updatedOrders,
    createdBatches,
    actualBlocks: blocks,
    actualPlannedOrders: blocks.flatMap((b) => b.plannedOrders),
    skippedOrders: [],
    seqAdjusted: false,
  };
}

export async function fetchPickingRowsForOnlineBatches(batchIds: string[]): Promise<PickingListItem[]> {
  // Ekspansi otomatis dengan suffix `-BF` agar progres Zona Warehouse + Zona Blok F terbaca bersamaan
  const cleanIds = expandBatchIdsWithBlokF(batchIds);
  if (cleanIds.length === 0) return [];

  const allRows: PickingListItem[] = [];
  const CHUNK_SIZE = 40;
  for (let i = 0; i < cleanIds.length; i += CHUNK_SIZE) {
    const chunk = cleanIds.slice(i, i + CHUNK_SIZE);
    const inClause = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
    try {
      // HANYA kolom nyata di skema public.picking_list (JANGAN masukkan lokasi_picked / is_kosong -> HTTP 400!)
      const rows = await supabaseFetch<PickingListItem[]>(
        'picking_list',
        'GET',
        null,
        `select=id,invoice_picking,no_sj,sku,nama_produk,qty_req,qty_picked,status,lokasi,picker_name&no_sj=in.(${encodeURIComponent(inClause)})&limit=1000`
      );
      if (Array.isArray(rows)) allRows.push(...rows);
    } catch (err) {
      console.warn('[OnlineFulfilment] Gagal memuat status live Tugas Picking (fail-safe):', err);
    }
  }
  return allRows;
}

/**
 * Menarik status live picking + klarifikasi `#OUT [invoice_picking]` terhadap `log_produk`
 * (menangkap Kurang/Short Pick, Lebih/Over Pick, Salah Ambil/Wrong SKU, & Menunggu Blok F),
 * sekaligus catch-up rekonsiliasi scan WA jika ada invoice aktif yang sudah discan `#OUT`.
 */
export function isOnlineOrderFulfilledForPicking(status?: OnlineWmsStatus | string | null): boolean {
  return status === 'packed' || status === 'ready_pickup' || status === 'handed_over';
}

export async function fetchOnlinePickingProgressWithAudit(
  processingOrders: OnlineOrder[]
): Promise<OnlinePickingProgressResult> {
  // Kondisi 1 (Batch Freeze): jika >= 1 pesanan dalam batch sudah Packing / Menunggu Pickup / Selesai,
  // seluruh batch tersebut dibekukan (picking sudah selesai via manual #OUT) -> 0-egress, tidak perlu ditarik.
  const frozenBatchIds = new Set<string>();
  for (const o of processingOrders) {
    if (o.batch_id && isOnlineOrderFulfilledForPicking(o.wms_status)) {
      frozenBatchIds.add(getParentBatchSjCode(o.batch_id));
    }
  }

  // Hanya batch aktif yang belum beku dan masih punya >= 1 pesanan non-batal/non-retur yang perlu ditarik ke Supabase
  const unfulfilledOrders = processingOrders.filter(
    (o) =>
      !isOnlineOrderFulfilledForPicking(o.wms_status) &&
      o.wms_status !== 'cancelled' &&
      o.wms_status !== 'returned' &&
      o.wms_status !== 'hold' &&
      !(o.batch_id && frozenBatchIds.has(getParentBatchSjCode(o.batch_id)))
  );
  const batchIds = Array.from(new Set(unfulfilledOrders.map((o) => o.batch_id).filter(Boolean)));
  if (batchIds.length === 0) {
    return computeOrderPickingProgress(processingOrders, [], undefined);
  }

  let pickingRows = await fetchPickingRowsForOnlineBatches(batchIds);
  if (pickingRows.length === 0) {
    return computeOrderPickingProgress(processingOrders, [], undefined);
  }

  let audit = await fetchPickingLogAuditForPickingRows(pickingRows);

  // Jika ada scan WA `#OUT [invoice_picking]` yang belum ter-reconcile ke picking_list, jalankan 1x catch-up
  if (audit.unreconciledInvoices.length > 0) {
    const reconciled = await reconcilePendingPickingWithWaLogs(pickingRows, false).catch(() => 0);
    if (reconciled > 0) {
      pickingRows = await fetchPickingRowsForOnlineBatches(batchIds);
      audit = await fetchPickingLogAuditForPickingRows(pickingRows);
    }
  }

  const progress = computeOrderPickingProgress(processingOrders, pickingRows, audit);
  const hasAnyAlert =
    progress.shortPickAlerts.length > 0 ||
    (progress.overPickAlerts?.length || 0) > 0 ||
    (progress.wrongSkuAlerts?.length || 0) > 0;
  if (hasAnyAlert) {
    progress.obstacleResolutions = await fetchPickingObstacleResolutionsMap(false).catch(() => ({}));
  }
  return progress;
}

export function computeOrderPickingProgress(
  processingOrders: OnlineOrder[],
  pickingRows: PickingListItem[],
  logAudit?: PickingLogAuditResult
): OnlinePickingProgressResult {
  const itemStatusMap = new Map<string, ItemPickingProgress>();
  const batchMetaMap = new Map<
    string,
    { invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }
  >();
  const blokFBatchMetaMap = new Map<
    string,
    { blokFSj: string; invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }
  >();
  const shortPickAlerts: ShortPickAlertEntry[] = [];

  // Kondisi 1 (Batch Freeze): >= 1 pesanan dalam batch sudah Packing / Menunggu Pickup / Selesai
  // -> seluruh hambatan batch dibekukan (picking sudah dilakukan secara manual #OUT)
  const frozenBatchIds = new Set<string>();
  for (const o of processingOrders) {
    if (o.batch_id && isOnlineOrderFulfilledForPicking(o.wms_status)) {
      frozenBatchIds.add(getParentBatchSjCode(o.batch_id));
    }
  }

  // Batch yang masih aktif & tidak beku (Kondisi 2: 100% batal/retur juga otomatis tidak masuk set ini)
  const activeUnfulfilledBatchIds = new Set<string>();
  for (const o of processingOrders) {
    const parentBatch = o.batch_id ? getParentBatchSjCode(o.batch_id) : '';
    if (
      parentBatch &&
      !frozenBatchIds.has(parentBatch) &&
      !isOnlineOrderFulfilledForPicking(o.wms_status) &&
      o.wms_status !== 'cancelled' &&
      o.wms_status !== 'returned' &&
      o.wms_status !== 'hold'
    ) {
      activeUnfulfilledBatchIds.add(parentBatch);
    }
  }

  // Freeze Over-Pick & Wrong-SKU bila batch sudah beku (Kondisi 1) atau seluruh pesanan batch batal/retur (Kondisi 2)
  const overPickAlerts: OverPickAlertEntry[] = (logAudit?.overPickAlerts || []).filter((al) =>
    activeUnfulfilledBatchIds.has(getParentBatchSjCode(al.parentBatchId || al.batchNoSj))
  );
  const wrongSkuAlerts: WrongSkuAlertEntry[] = (logAudit?.wrongSkuAlerts || []).filter((al) =>
    activeUnfulfilledBatchIds.has(getParentBatchSjCode(al.parentBatchId || al.batchNoSj))
  );

  // Kelompokkan picking_list per batch induk (menggabungkan `<batch_id>` Warehouse + `<batch_id>-BF` Blok F)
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

  const remainingByBatchSku = new Map<
    string,
    {
      remainingPicked: number;
      whCompleted: boolean;
      hasWhRow: boolean;
      bfCompleted: boolean;
      hasBfRow: boolean;
      bfPendingQty: number;
      isKosong: boolean;
      invoicePicking: string;
      blokFInvoicePicking: string;
      pickerName: string;
      lokasiPicked: string;
    }
  >();

  for (const [parentSj, allRows] of allRowsByParent.entries()) {
    const whRows = whRowsByParent.get(parentSj) || [];
    const bfRows = bfRowsByParent.get(parentSj) || [];

    const isWhCompleted = whRows.length === 0 || whRows.every((r) => String(r.status || '').toUpperCase() === 'SELESAI');
    const isBfCompleted = bfRows.length === 0 || bfRows.every((r) => String(r.status || '').toUpperCase() === 'SELESAI');
    const isAllCompleted = isWhCompleted && isBfCompleted;

    const whInvoice = whRows.find((r) => r.invoice_picking)?.invoice_picking || '';
    const bfInvoice = bfRows.find((r) => r.invoice_picking)?.invoice_picking || '';
    const totalReq = allRows.reduce((s, r) => s + (Number(r.qty_req) || 0), 0);
    const totalPicked = allRows.reduce((s, r) => s + (Number(r.qty_picked) || 0), 0);

    batchMetaMap.set(parentSj, {
      invoicePicking: whInvoice || bfInvoice,
      isCompleted: isAllCompleted,
      totalReq,
      totalPicked,
    });

    if (bfRows.length > 0) {
      blokFBatchMetaMap.set(parentSj, {
        blokFSj: getBlokFSjCode(parentSj),
        invoicePicking: bfInvoice,
        isCompleted: isBfCompleted,
        totalReq: bfRows.reduce((s, r) => s + (Number(r.qty_req) || 0), 0),
        totalPicked: bfRows.reduce((s, r) => s + (Number(r.qty_picked) || 0), 0),
      });
    }

    for (const r of allRows) {
      const sku = String(r.sku || '').trim().toUpperCase();
      const key = `${parentSj}::${sku}`;
      const isBfRow = isBlokFSjCode(r.no_sj);
      const rowStatus = String(r.status || '').toUpperCase();
      const rowDone = rowStatus === 'SELESAI';
      const picked = Number(r.qty_picked) || 0;
      const req = Number(r.qty_req) || 0;
      const rowKosong = rowStatus === 'KOSONG' || (rowDone && picked < req);

      const prev = remainingByBatchSku.get(key);
      if (prev) {
        prev.remainingPicked += picked;
        if (isBfRow) {
          prev.hasBfRow = true;
          prev.bfCompleted = prev.bfCompleted && rowDone;
          if (!rowDone) prev.bfPendingQty += Math.max(0, req - picked);
          if (!prev.blokFInvoicePicking && r.invoice_picking) prev.blokFInvoicePicking = r.invoice_picking;
        } else {
          prev.hasWhRow = true;
          prev.whCompleted = prev.whCompleted && rowDone;
          if (!prev.invoicePicking && r.invoice_picking) prev.invoicePicking = r.invoice_picking;
        }
        prev.isKosong = prev.isKosong || rowKosong;
        if (!prev.pickerName && r.picker_name) prev.pickerName = r.picker_name;
        if (!prev.lokasiPicked && r.lokasi) prev.lokasiPicked = r.lokasi;
      } else {
        remainingByBatchSku.set(key, {
          remainingPicked: picked,
          hasWhRow: !isBfRow,
          whCompleted: isBfRow ? isWhCompleted : rowDone,
          hasBfRow: isBfRow,
          bfCompleted: isBfRow ? rowDone : isBfCompleted,
          bfPendingQty: isBfRow && !rowDone ? Math.max(0, req - picked) : 0,
          isKosong: rowKosong,
          invoicePicking: !isBfRow ? r.invoice_picking || whInvoice : whInvoice,
          blokFInvoicePicking: isBfRow ? r.invoice_picking || bfInvoice : bfInvoice,
          pickerName: r.picker_name || '',
          lokasiPicked: r.lokasi || '',
        });
      }
    }
  }

  // Alokasi FIFO adil: pesanan yang SUDAH Packing / Menunggu Pickup / Terkirim / Selesai
  // mengonsumsi pool qty terpicking lebih dulu agar pesanan belum packing tidak false-green,
  // sekaligus otomatis ditandai Picked Lengkap & bebas hambatan Short Pick.
  const sortedOrders = [...processingOrders].sort((a, b) => {
    const fa = isOnlineOrderFulfilledForPicking(a.wms_status) ? 0 : 1;
    const fb = isOnlineOrderFulfilledForPicking(b.wms_status) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    const sa = a.daily_seq_no ?? Number.MAX_SAFE_INTEGER;
    const sb = b.daily_seq_no ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    return String(a.order_no || '').localeCompare(String(b.order_no || ''));
  });

  for (const order of sortedOrders) {
    const isOrderFulfilled = isOnlineOrderFulfilledForPicking(order.wms_status);
    const isOrderCanceledOrReturned =
      order.wms_status === 'cancelled' ||
      order.wms_status === 'returned' ||
      order.wms_status === 'hold';
    const batchKey = getParentBatchSjCode(order.batch_id);
    const isBatchFrozen = Boolean(batchKey && frozenBatchIds.has(batchKey));
    const hasTrackedBatch = Boolean(batchKey && allRowsByParent.has(batchKey));

    order.items.forEach((item, idx) => {
      const itemMapKey = `${order.id}::${idx}::${item.sku}`;
      if (item.item_type === 'packaging' || (item.item_type === 'gift' && item.check_mode === 'manual_check')) {
        itemStatusMap.set(itemMapKey, {
          status: 'manual',
          pickedQty: 0,
          requiredQty: item.qty,
          shortQty: 0,
        });
        return;
      }

      const sku = String(item.sku || '').trim().toUpperCase();
      const pool = hasTrackedBatch ? remainingByBatchSku.get(`${batchKey}::${sku}`) : undefined;

      // Auto-Picked & Freeze hambatan bila pesanan sudah Packing/Pickup/Selesai ATAU batch-nya sudah beku (Kondisi 1)
      if (isOrderFulfilled || (isBatchFrozen && !isOrderCanceledOrReturned)) {
        if (pool && pool.remainingPicked > 0) {
          const consumed = Math.min(item.qty, pool.remainingPicked);
          pool.remainingPicked = Math.max(0, pool.remainingPicked - consumed);
        }
        itemStatusMap.set(itemMapKey, {
          status: 'picked',
          pickedQty: item.qty,
          requiredQty: item.qty,
          shortQty: 0,
          invoicePicking: pool?.invoicePicking || pool?.blokFInvoicePicking,
          blokFInvoicePicking: pool?.blokFInvoicePicking || undefined,
          pickerName: pool?.pickerName,
          lokasiPicked: pool?.lokasiPicked,
        });
        return;
      }

      if (isOrderCanceledOrReturned || !hasTrackedBatch || !pool) {
        itemStatusMap.set(itemMapKey, {
          status: 'untracked',
          pickedQty: 0,
          requiredQty: item.qty,
          shortQty: 0,
        });
        return;
      }

      const allocated = Math.min(item.qty, Math.max(0, pool.remainingPicked));
      pool.remainingPicked = Math.max(0, pool.remainingPicked - allocated);

      const allZonesDoneForSku =
        (!pool.hasWhRow || pool.whCompleted) && (!pool.hasBfRow || pool.bfCompleted);
      const waitingOnlyForBlokF =
        pool.hasBfRow && !pool.bfCompleted && (!pool.hasWhRow || pool.whCompleted);

      if (allocated >= item.qty) {
        itemStatusMap.set(itemMapKey, {
          status: 'picked',
          pickedQty: allocated,
          requiredQty: item.qty,
          shortQty: 0,
          invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking,
          blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
          pickerName: pool.pickerName,
          lokasiPicked: pool.lokasiPicked,
        });
      } else if (waitingOnlyForBlokF && pool.bfPendingQty > 0) {
        // Warehouse sudah selesai, sisa barang sedang menunggu PIC Blok F -> BUKAN Short Pick palsu!
        const coveredByPendingBf = Math.min(item.qty - allocated, pool.bfPendingQty);
        pool.bfPendingQty = Math.max(0, pool.bfPendingQty - coveredByPendingBf);
        const realShort = item.qty - allocated - coveredByPendingBf;
        if (realShort > 0) {
          itemStatusMap.set(itemMapKey, {
            status: 'short',
            pickedQty: allocated,
            requiredQty: item.qty,
            shortQty: realShort,
            invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking,
            blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
            pickerName: pool.pickerName,
            lokasiPicked: pool.lokasiPicked,
          });
          shortPickAlerts.push({
            order,
            item,
            shortQty: realShort,
            batchNoSj: batchKey,
            invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking,
          });
        } else {
          itemStatusMap.set(itemMapKey, {
            status: 'waiting_blok_f',
            pickedQty: allocated,
            requiredQty: item.qty,
            shortQty: item.qty - allocated,
            invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking,
            blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
            pickerName: pool.pickerName,
            lokasiPicked: pool.lokasiPicked,
          });
        }
      } else if (allZonesDoneForSku || (pool.isKosong && !pool.hasBfRow)) {
        const shortQty = item.qty - allocated;
        itemStatusMap.set(itemMapKey, {
          status: 'short',
          pickedQty: allocated,
          requiredQty: item.qty,
          shortQty,
          invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking,
          blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
          pickerName: pool.pickerName,
          lokasiPicked: pool.lokasiPicked,
        });
        shortPickAlerts.push({
          order,
          item,
          shortQty,
          batchNoSj: batchKey,
          invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking,
        });
      } else {
        itemStatusMap.set(itemMapKey, {
          status: allocated === 0 ? 'waiting' : 'picking',
          pickedQty: allocated,
          requiredQty: item.qty,
          shortQty: item.qty - allocated,
          invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking,
          blokFInvoicePicking: pool.blokFInvoicePicking || undefined,
          pickerName: pool.pickerName,
          lokasiPicked: pool.lokasiPicked,
        });
      }
    });
  }

  return { itemStatusMap, batchMetaMap, blokFBatchMetaMap, shortPickAlerts, overPickAlerts, wrongSkuAlerts };
}

export async function moveOrdersToPending(
  orderIds: string[],
  reason: string,
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new Error('Keterangan kendala wajib diisi sebelum memindahkan ke Pending.');
  }
  const nowIso = new Date().toISOString();
  return updateOnlineOrdersBatchFields(
    orderIds,
    () => ({
      wms_status: 'pending',
      pending_reason: cleanReason,
      pending_at: nowIso,
      pending_by: actor || 'Admin',
    }),
    allOrders,
    actor
  );
}

export async function handoverOrdersToReadyPickup(
  orderIds: string[],
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  // Alur baku 5 tahap: Scan Serah Terima Kurir memindahkan pesanan ke Selesai / Diserahkan ('handed_over').
  return updateOnlineOrdersBatchFields(
    orderIds,
    () => ({
      wms_status: 'handed_over',
    }),
    allOrders,
    actor
  );
}

export async function restoreOrderFromPending(
  orderId: string,
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  const target = allOrders.find((o) => o.id === orderId);
  if (!target) return allOrders;

  const hasBatch = Boolean(target.batch_id || target.daily_seq_no);
  const nextStatus: OnlineWmsStatus = !hasBatch ? 'new' : 'processing';

  return patchOnlineOrderFields(
    orderId,
    {
      wms_status: nextStatus,
      pending_reason: '',
      pending_at: '',
      pending_by: '',
    },
    allOrders,
    actor
  );
}

const WOO_NON_AUTO_FINISH_STATUSES = new Set<OnlineOrder['wms_status']>([
  'handed_over',
  'cancelled',
  'returned',
  'hold',
]);

export async function updateOnlineOrderTrackingNo(
  orderId: string,
  newTrackingNo: string,
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  const target = allOrders.find((o) => o.id === orderId);
  if (!target) return allOrders;

  const prevResi = String(target.tracking_no || '').trim();
  const nextResi = String(newTrackingNo || '').trim();
  const shouldAutoMoveWooToSelesai =
    target.marketplace === 'woocommerce' &&
    Boolean(nextResi) &&
    !WOO_NON_AUTO_FINISH_STATUSES.has(target.wms_status);

  if (prevResi === nextResi && !shouldAutoMoveWooToSelesai) return allOrders;

  const nowIso = new Date().toISOString();
  const prevLogs = Array.isArray(target.manual_edit_logs) ? target.manual_edit_logs : [];
  const nextLogs: ManualEditLog[] = [...prevLogs];
  if (prevResi !== nextResi) {
    nextLogs.push({
      timestamp: nowIso,
      actor: actor || 'Admin',
      reason: prevResi ? 'Ubah No. Resi manual' : 'Input No. Resi manual',
      field: 'tracking_no',
      old_value: prevResi,
      new_value: nextResi,
    });
  }
  if (shouldAutoMoveWooToSelesai) {
    nextLogs.push({
      timestamp: nowIso,
      actor: actor || 'Admin',
      reason: 'Otomatis pindah ke Selesai saat isi No. Resi WooCommerce',
      field: 'wms_status',
      old_value: target.wms_status,
      new_value: 'handed_over',
    });
  }

  const patch: Partial<OnlineOrder> = {
    tracking_no: nextResi,
    is_manual_edited: true,
    manual_edit_logs: nextLogs,
  };
  if (shouldAutoMoveWooToSelesai) {
    patch.wms_status = 'handed_over';
  }

  // Untuk WooCommerce, input resi langsung menandai pesanan selesai/dikirim (tab Selesai).
  // Kanal lain (Website/Shopee/TikTok) tetap mengikuti alur baku Scan Packing -> Scan Serah Terima Kurir.
  const nextOrders = await patchOnlineOrderFields(orderId, patch, allOrders, actor);

  if (shouldAutoMoveWooToSelesai && target.batch_id) {
    autoClosePickingTasksForBatches([target.batch_id], 'packed_or_shipped').catch(() => {});
  }

  return nextOrders;
}

export async function bulkUpdateOnlineOrderTrackingNos(
  entries: Array<{ orderNo: string; trackingNo: string }>,
  allOrders: OnlineOrder[],
  marketplace: OnlineMarketplace,
  actor: string
): Promise<{
  updatedOrders: OnlineOrder[];
  matchedCount: number;
  movedToSelesaiCount: number;
  unchangedCount: number;
  notFoundOrderNos: string[];
}> {
  const byOrderNo = new Map<string, OnlineOrder>();
  for (const o of allOrders) {
    if (o.marketplace === marketplace) {
      byOrderNo.set(String(o.order_no || '').trim().toUpperCase(), o);
    }
  }

  const nowIso = new Date().toISOString();
  const changedById = new Map<string, OnlineOrder>();
  const movedBatchIds = new Set<string>();
  const notFoundOrderNos: string[] = [];
  let matchedCount = 0;
  let movedToSelesaiCount = 0;
  let unchangedCount = 0;

  for (const entry of entries) {
    const cleanOrderNo = String(entry.orderNo || '').trim();
    const cleanResi = String(entry.trackingNo || '').trim();
    if (!cleanOrderNo || !cleanResi) continue;

    const target = byOrderNo.get(cleanOrderNo.toUpperCase());
    if (!target) {
      notFoundOrderNos.push(cleanOrderNo);
      continue;
    }

    const base = changedById.get(target.id) || target;
    const prevResi = String(base.tracking_no || '').trim();
    const shouldAutoMoveWooToSelesai =
      marketplace === 'woocommerce' &&
      Boolean(cleanResi) &&
      !WOO_NON_AUTO_FINISH_STATUSES.has(base.wms_status);

    if (prevResi === cleanResi && !shouldAutoMoveWooToSelesai) {
      unchangedCount += 1;
      continue;
    }

    const prevLogs = Array.isArray(base.manual_edit_logs) ? base.manual_edit_logs : [];
    const nextLogs: ManualEditLog[] = [...prevLogs];
    if (prevResi !== cleanResi) {
      nextLogs.push({
        timestamp: nowIso,
        actor: actor || 'Admin',
        reason: prevResi ? 'Ubah No. Resi massal' : 'Input No. Resi massal',
        field: 'tracking_no',
        old_value: prevResi,
        new_value: cleanResi,
      });
    }
    if (shouldAutoMoveWooToSelesai) {
      nextLogs.push({
        timestamp: nowIso,
        actor: actor || 'Admin',
        reason: 'Otomatis pindah ke Selesai saat isi No. Resi massal WooCommerce',
        field: 'wms_status',
        old_value: base.wms_status,
        new_value: 'handed_over',
      });
      movedToSelesaiCount += 1;
      if (base.batch_id) movedBatchIds.add(base.batch_id);
    }

    const updated: OnlineOrder = {
      ...base,
      tracking_no: cleanResi,
      ...(shouldAutoMoveWooToSelesai ? { wms_status: 'handed_over' as const } : {}),
      is_manual_edited: true,
      manual_edit_logs: nextLogs,
      updated_at: nowIso,
    };
    changedById.set(target.id, updated);
    matchedCount += 1;
  }

  const changedList = Array.from(changedById.values());
  if (changedList.length === 0) {
    return { updatedOrders: allOrders, matchedCount: 0, movedToSelesaiCount: 0, unchangedCount, notFoundOrderNos };
  }

  const updatedOrders = allOrders.map((o) => changedById.get(o.id) || o);
  await persistOrdersBatch(changedList, updatedOrders, marketplace);

  if (movedBatchIds.size > 0) {
    autoClosePickingTasksForBatches(Array.from(movedBatchIds), 'packed_or_shipped').catch(() => {});
  }

  return { updatedOrders, matchedCount, movedToSelesaiCount, unchangedCount, notFoundOrderNos };
}

export type ForceMoveTargetStatus = 'new' | 'pending' | 'ready_pickup' | 'hold' | 'handed_over' | 'cancelled';

export async function forceMoveOnlineOrdersStatus(
  orderIds: string[],
  targetStatus: ForceMoveTargetStatus,
  reason: string,
  allOrders: OnlineOrder[],
  actor: string
): Promise<OnlineOrder[]> {
  const cleanReason = String(reason || '').trim();
  const nowIso = new Date().toISOString();

  return updateOnlineOrdersBatchFields(
    orderIds,
    (order) => {
      const prevLogs = Array.isArray(order.manual_edit_logs) ? order.manual_edit_logs : [];
      const nextLogs: ManualEditLog[] = [
        ...prevLogs,
        {
          timestamp: nowIso,
          actor: actor || 'Admin',
          reason: cleanReason || `Pindah status manual ke ${targetStatus}`,
          field: 'wms_status',
          old_value: order.wms_status,
          new_value: targetStatus,
        },
      ];

      const patch: Partial<OnlineOrder> = {
        wms_status: targetStatus,
        is_manual_edited: true,
        manual_edit_logs: nextLogs,
      };

      if (targetStatus === 'new') {
        patch.check_reason = '';
        patch.pending_reason = '';
        patch.hold_reason = '';
        patch.cancel_reason = '';
      } else if (targetStatus === 'pending') {
        patch.pending_reason = cleanReason || 'Dipindah manual ke Pending';
        patch.pending_at = nowIso;
        patch.pending_by = actor || 'Admin';
      } else if (targetStatus === 'hold') {
        patch.hold_reason = cleanReason || 'Dipindah manual ke On Hold';
        patch.hold_detected_stage = order.wms_status;
      } else if (targetStatus === 'cancelled') {
        patch.cancel_reason = cleanReason || 'Dibatalkan manual oleh admin';
      }

      return patch;
    },
    allOrders,
    actor
  );
}

const TARGETED_ORDER_LOOKUP_COLS =
  'id,marketplace,order_no,tracking_no,courier_raw,courier_name,courier_group,service_tier,marketplace_status,wms_status,pending_reason,hold_reason,cancel_reason,order_created_at,paid_at,batch_id,daily_seq_date,daily_seq_no,buyer_username,recipient_name,recipient_phone,shipping_address,city,province,items,manual_edit_logs,updated_at';

export async function fetchOnlineOrdersByOrderNos(
  orderNos: string[],
  marketplace?: OnlineMarketplace
): Promise<Map<string, OnlineOrder>> {
  const result = new Map<string, OnlineOrder>();
  const uniqueClean = Array.from(
    new Set(orderNos.map((o) => String(o || '').trim()).filter(Boolean))
  );
  if (uniqueClean.length === 0) return result;

  if (tableModeKnown !== 'system_docs') {
    try {
      const mpFilter = marketplace ? `&marketplace=eq.${encodeURIComponent(marketplace)}` : '';
      const chunkSize = 80;
      for (let i = 0; i < uniqueClean.length; i += chunkSize) {
        const chunk = uniqueClean.slice(i, i + chunkSize);
        const encodedList = chunk.map((v) => `"${v.replace(/"/g, '')}"`).join(',');
        const rows = await fulfilmentSupabaseFetch<OnlineOrder[]>(
          'online_orders',
          'GET',
          null,
          `select=${TARGETED_ORDER_LOOKUP_COLS}&order_no=in.(${encodedList})${mpFilter}`
        );
        for (const r of Array.isArray(rows) ? rows : []) {
          if (r && r.order_no) {
            result.set(String(r.order_no).trim().toUpperCase(), r);
          }
        }
      }
      tableModeKnown = 'table';
      return result;
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  try {
    const docs = await getSystemDocs(DOCS_SECTION_ORDERS, false);
    if (docs.length > 0 && docs[0].content) {
      const parsed = JSON.parse(docs[0].content);
      if (Array.isArray(parsed)) {
        const wanted = new Set(uniqueClean.map((o) => o.toUpperCase()));
        for (const ord of parsed as OnlineOrder[]) {
          if (marketplace && (ord.marketplace || 'shopee') !== marketplace) continue;
          const key = String(ord.order_no || '').trim().toUpperCase();
          if (wanted.has(key)) {
            result.set(key, ord);
          }
        }
      }
    }
  } catch {}

  return result;
}

/**
 * Normalisasi super ketat untuk kunci resi: HANYA menghapus spasi & tanda hubung ('-').
 * DILARANG keras memakai fuzzy/substring/substitusi karakter (O/0, I/1) untuk mencegah salah paket!
 */
export function normalizeStrictTrackingKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '');
}

/**
 * Menghasilkan kandidat format pemisah deterministik (tanpa wildcard) untuk fallback resi
 * HANYA ketika exact match 0 hasil & panjang alfanumerik >= 8 karakter.
 */
export function buildStrictTrackingFormatCandidates(raw: string): string[] {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return [];
  const compact = normalizeStrictTrackingKey(clean);
  if (compact.length < 8) return [];
  // Tolak jika ada karakter aneh selain huruf/angka/spasi/strip
  if (!/^[A-Z0-9\s-]+$/.test(clean)) return [];

  const alts = new Set<string>();
  if (compact !== clean) {
    alts.add(compact);
  }
  // Pola kurir seperti TSA-80753061206 (2-4 huruf diikuti >= 6 digit) bila barcode fisik tanpa '-'
  if (!clean.includes('-') && !clean.includes(' ')) {
    const m = /^([A-Z]{2,4})(\d{6,})$/.exec(compact);
    if (m) {
      alts.add(`${m[1]}-${m[2]}`);
    }
  }
  alts.delete(clean);
  return Array.from(alts);
}

const ACTIVE_LOOKUP_WMS_STATUSES = 'new,preorder,processing,packed,ready_pickup,pending,hold,check';
const DEFAULT_LOOKUP_MARKETPLACES = ['shopee', 'tiktok', 'website', 'woocommerce', 'lazada'];

function isStatementTimeoutError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  return msg.includes('57014') || msg.toLowerCase().includes('statement timeout');
}

function escapePostgrestInValue(val: string): string {
  return `"${String(val || '').replace(/"/g, '')}"`;
}

export async function searchOnlineOrdersByTrackingOrOrderNo(
  query: string,
  marketplace?: OnlineMarketplace
): Promise<OnlineOrder[]> {
  const clean = String(query || '').trim().replace(/[*(),]/g, '');
  if (!clean) return [];

  const cleanUpper = clean.toUpperCase();
  const hasLowercase = clean !== cleanUpper;
  const strictAlts = buildStrictTrackingFormatCandidates(clean);
  const trackingCandidates = Array.from(
    new Set([cleanUpper, ...(hasLowercase ? [clean] : []), ...strictAlts])
  );
  const expectedKey = normalizeStrictTrackingKey(clean);

  const dedupOrders = (list: OnlineOrder[]): OnlineOrder[] => {
    const map = new Map<string, OnlineOrder>();
    for (const r of list) {
      if (!r || !r.id) continue;
      map.set(String(r.id), r);
    }
    return Array.from(map.values());
  };

  if (tableModeKnown !== 'system_docs') {
    try {
      const mpFilter = marketplace ? `&marketplace=eq.${encodeURIComponent(marketplace)}` : '';
      const targetMps = marketplace ? [marketplace] : DEFAULT_LOOKUP_MARKETPLACES;
      const idCandidates = Array.from(
        new Set(
          targetMps.flatMap((mp) =>
            hasLowercase ? [`${mp}_${cleanUpper}`, `${mp}_${clean}`] : [`${mp}_${cleanUpper}`]
          )
        )
      );
      const idInList = idCandidates.map(escapePostgrestInValue).join(',');
      const trackingInList = trackingCandidates.map(escapePostgrestInValue).join(',');

      // 1. PRIORITAS MUTLAK (0 full-table scan, ~100-200ms):
      //    - 1A: Primary Key (id = `${marketplace}_${order_no}`) mencakup semua status termasuk Batal/Retur/Selesai
      //    - 1B: Index idx_online_orders_wms_status (hanya ~120 baris aktif) untuk pencarian tracking_no
      const [pkRows, activeTrackingRows] = await Promise.all([
        fulfilmentSupabaseFetch<OnlineOrder[]>(
          'online_orders',
          'GET',
          null,
          `select=${TARGETED_ORDER_LOOKUP_COLS}&id=in.(${encodeURIComponent(idInList)})${mpFilter}&limit=5`
        ).catch((err) => {
          if (isMissingTableError(err)) throw err;
          return null;
        }),
        fulfilmentSupabaseFetch<OnlineOrder[]>(
          'online_orders',
          'GET',
          null,
          `select=${TARGETED_ORDER_LOOKUP_COLS}&wms_status=in.(${ACTIVE_LOOKUP_WMS_STATUSES})&tracking_no=in.(${encodeURIComponent(trackingInList)})${mpFilter}&limit=5`
        ).catch((err) => {
          if (isMissingTableError(err)) throw err;
          return null;
        }),
      ]);
      tableModeKnown = 'table';

      const fastHits = dedupOrders([
        ...(Array.isArray(pkRows) ? pkRows : []),
        ...(Array.isArray(activeTrackingRows)
          ? activeTrackingRows.filter(
              (r) =>
                String(r?.tracking_no || '').trim().toUpperCase() === cleanUpper ||
                (strictAlts.length > 0 && normalizeStrictTrackingKey(r?.tracking_no || '') === expectedKey)
            )
          : []),
      ]);
      if (fastHits.length > 0) {
        return fastHits;
      }

      // 2. FALLBACK ARSIP (khusus resi pesanan Batal/Retur/Selesai atau jika PK tidak cocok).
      //    Retry 1x saat 57014 statement timeout (karena halaman tabel baru hangat di cache OS Postgres).
      const runArchiveTrackingLookup = () =>
        fulfilmentSupabaseFetch<OnlineOrder[]>(
          'online_orders',
          'GET',
          null,
          `select=${TARGETED_ORDER_LOOKUP_COLS}&tracking_no=in.(${encodeURIComponent(trackingInList)})${mpFilter}&limit=5`
        );

      let archiveRows: OnlineOrder[] = [];
      try {
        archiveRows = await runArchiveTrackingLookup();
      } catch (err) {
        if (isMissingTableError(err)) throw err;
        if (isStatementTimeoutError(err)) {
          await new Promise((r) => setTimeout(r, 150));
          archiveRows = await runArchiveTrackingLookup();
        } else {
          throw err;
        }
      }

      const verifiedArchive = dedupOrders(
        (Array.isArray(archiveRows) ? archiveRows : []).filter(
          (r) =>
            String(r?.tracking_no || '').trim().toUpperCase() === cleanUpper ||
            (strictAlts.length > 0 && normalizeStrictTrackingKey(r?.tracking_no || '') === expectedKey)
        )
      );
      if (verifiedArchive.length > 0) return verifiedArchive;

      // Bila 1A gagal jaringan (bukan 0 hasil), laporkan error agar caller tidak salah menyimpulkan tidak ditemukan
      if (pkRows === null && activeTrackingRows === null) {
        throw new Error('Gagal memeriksa data pesanan online di server.');
      }
      return [];
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  try {
    const docs = await getSystemDocs(DOCS_SECTION_ORDERS, false);
    if (docs.length > 0 && docs[0].content) {
      const parsed = JSON.parse(docs[0].content);
      if (Array.isArray(parsed)) {
        const qUpper = clean.toUpperCase();
        const exactHits = (parsed as OnlineOrder[])
          .filter((o) => {
            if (marketplace && (o.marketplace || 'shopee') !== marketplace) return false;
            return (
              String(o.order_no || '').trim().toUpperCase() === qUpper ||
              String(o.tracking_no || '').trim().toUpperCase() === qUpper
            );
          })
          .slice(0, 5);
        if (exactHits.length > 0) return exactHits;

        const expectedKey = normalizeStrictTrackingKey(clean);
        if (expectedKey.length >= 8 && /^[A-Z0-9\s-]+$/.test(qUpper)) {
          return (parsed as OnlineOrder[])
            .filter((o) => {
              if (marketplace && (o.marketplace || 'shopee') !== marketplace) return false;
              return normalizeStrictTrackingKey(o.tracking_no || '') === expectedKey;
            })
            .slice(0, 5);
        }
      }
    }
  } catch {}
  return [];
}

export async function patchOnlineOrdersStatusDirect(
  orderIds: string[],
  wmsStatus: OnlineWmsStatus,
  marketplaces: OnlineMarketplace[],
  actor: string
): Promise<void> {
  const uniqueIds = Array.from(new Set(orderIds.map((id) => String(id || '').trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const uniqueMarketplaces = Array.from(
    new Set((marketplaces || []).map((m) => String(m || 'shopee').trim()).filter(Boolean))
  );
  const nowIso = new Date().toISOString();
  const idSet = new Set(uniqueIds);

  if (tableModeKnown !== 'system_docs') {
    try {
      const chunkSize = 80;
      for (let i = 0; i < uniqueIds.length; i += chunkSize) {
        const chunk = uniqueIds.slice(i, i + chunkSize);
        const encoded = chunk.map((v) => `"${v.replace(/"/g, '')}"`).join(',');
        await fulfilmentSupabaseFetch(
          'online_orders',
          'PATCH',
          { wms_status: wmsStatus, updated_at: nowIso },
          `id=in.(${encoded})`
        );
      }
      tableModeKnown = 'table';

      const isTargetArchive =
        wmsStatus === 'handed_over' || wmsStatus === 'cancelled' || wmsStatus === 'returned';
      for (const mp of uniqueMarketplaces) {
        const prevCache = ordersMemoryCacheMap.get(mp);
        const idbSnap = prevCache ? null : await readIdbOrdersSnapshot(mp);
        const existingOrders = prevCache?.orders || idbSnap?.orders;
        if (existingOrders && existingOrders.length > 0) {
          let movedToSelesai = 0;
          let movedToBatal = 0;
          let movedToRetur = 0;
          const patchedOrders = existingOrders
            .map((o) => {
              if (!idSet.has(o.id)) return o;
              if (o.wms_status !== wmsStatus) {
                if (wmsStatus === 'handed_over') movedToSelesai += 1;
                else if (wmsStatus === 'cancelled') movedToBatal += 1;
                else if (wmsStatus === 'returned') movedToRetur += 1;
              }
              return { ...o, wms_status: wmsStatus, updated_at: nowIso };
            })
            .filter((o) => !(isTargetArchive && idSet.has(o.id)));
          const prevArch = prevCache?.archiveCounts ?? idbSnap?.archiveCounts;
          const nextArch: OnlineArchiveCounts | undefined = prevArch
            ? {
                selesai: prevArch.selesai + movedToSelesai,
                batal: prevArch.batal + movedToBatal,
                pengembalian: prevArch.pengembalian + movedToRetur,
              }
            : undefined;
          await writeIdbOrdersSnapshot(
            patchedOrders,
            prevCache?.watermark ?? idbSnap?.watermark ?? '',
            prevCache?.count ?? idbSnap?.count,
            nextArch,
            mp
          );
        }
        ordersMemoryCacheMap.delete(mp);
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('wms_online_orders_mutated', {
            detail: { marketplaces: uniqueMarketplaces, wmsStatus, orderIds: uniqueIds },
          })
        );
      }

      // Auto-tutup tugas picking batch jika status berubah ke packed / ready_pickup / handed_over
      if (isOnlineOrderFulfilledForPicking(wmsStatus)) {
        const directBatchIds: string[] = [];
        for (const mp of uniqueMarketplaces) {
          const idbAfter = await readIdbOrdersSnapshot(mp).catch(() => null);
          for (const ord of idbAfter?.orders || []) {
            if (idSet.has(ord.id) && ord.batch_id) directBatchIds.push(ord.batch_id);
          }
        }
        if (directBatchIds.length > 0) {
          autoClosePickingTasksForBatches(directBatchIds, 'packed_or_shipped').catch(() => {});
        }
      }
      return;
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  try {
    const docs = await getSystemDocs(DOCS_SECTION_ORDERS, true);
    if (docs.length > 0 && docs[0].content) {
      const parsed = JSON.parse(docs[0].content);
      if (Array.isArray(parsed)) {
        const updatedAll = (parsed as OnlineOrder[]).map((o) =>
          idSet.has(o.id) ? { ...o, wms_status: wmsStatus, updated_at: nowIso } : o
        );
        await saveSystemDoc({
          section_id: DOCS_SECTION_ORDERS,
          content: JSON.stringify(updatedAll),
          updated_by: actor || 'Admin',
          updated_at: nowIso,
        });
      }
    }
  } catch (err) {
    console.warn('[onlineFulfilmentService] patchOnlineOrdersStatusDirect system_docs fallback error:', err);
  }

  for (const mp of uniqueMarketplaces) {
    ordersMemoryCacheMap.delete(mp);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('wms_online_orders_mutated', {
        detail: { marketplaces: uniqueMarketplaces, wmsStatus, orderIds: uniqueIds },
      })
    );
  }
}

/**
 * Surgical single-row PATCH untuk menautkan No. Resi ke pesanan online_orders
 * yang sebelumnya terimpor tanpa resi (tracking_no kosong), tanpa full-row overwrite.
 */
export async function patchOnlineOrderTrackingNoDirect(
  orderId: string,
  trackingNo: string,
  marketplace: OnlineMarketplace,
  actor: string
): Promise<void> {
  const cleanId = String(orderId || '').trim();
  const cleanResi = String(trackingNo || '').trim().toUpperCase();
  if (!cleanId || !cleanResi) return;

  const mp: OnlineMarketplace = marketplace || 'shopee';
  const nowIso = new Date().toISOString();

  if (tableModeKnown !== 'system_docs') {
    try {
      await fulfilmentSupabaseFetch(
        'online_orders',
        'PATCH',
        { tracking_no: cleanResi, urgent_resi_alert: false, updated_at: nowIso },
        `id=eq.${encodeURIComponent(cleanId)}`
      );
      tableModeKnown = 'table';

      const prevCache = ordersMemoryCacheMap.get(mp);
      const idbSnap = prevCache ? null : await readIdbOrdersSnapshot(mp);
      const existingOrders = prevCache?.orders || idbSnap?.orders;
      if (existingOrders && existingOrders.length > 0) {
        const patchedOrders = existingOrders.map((o) =>
          o.id === cleanId ? { ...o, tracking_no: cleanResi, urgent_resi_alert: false, updated_at: nowIso } : o
        );
        await writeIdbOrdersSnapshot(
          patchedOrders,
          prevCache?.watermark ?? idbSnap?.watermark ?? '',
          prevCache?.count ?? idbSnap?.count,
          prevCache?.archiveCounts ?? idbSnap?.archiveCounts,
          mp
        );
      }
      ordersMemoryCacheMap.delete(mp);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('wms_online_orders_mutated', {
            detail: { marketplaces: [mp], orderIds: [cleanId] },
          })
        );
      }
      recordActivity({
        module: 'pesanan',
        subModule: mp,
        action: 'update',
        severity: 'info',
        entityType: 'online_order',
        entityId: cleanId,
        summary: `Tautkan No. Resi ${cleanResi} (${getMarketplaceLabel(mp)})`,
        changes: { tracking_no: ['(kosong)', cleanResi] },
        actorOverride: actor ? { username: actor, name: actor } : undefined,
      });
      return;
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  try {
    const docs = await getSystemDocs(DOCS_SECTION_ORDERS, true);
    if (docs.length > 0 && docs[0].content) {
      const parsed = JSON.parse(docs[0].content);
      if (Array.isArray(parsed)) {
        const updatedAll = (parsed as OnlineOrder[]).map((o) =>
          o.id === cleanId ? { ...o, tracking_no: cleanResi, urgent_resi_alert: false, updated_at: nowIso } : o
        );
        await saveSystemDoc({
          section_id: DOCS_SECTION_ORDERS,
          content: JSON.stringify(updatedAll),
          updated_by: actor || 'Admin',
          updated_at: nowIso,
        });
      }
    }
  } catch (err) {
    console.warn('[onlineFulfilmentService] patchOnlineOrderTrackingNoDirect system_docs fallback error:', err);
  }

  ordersMemoryCacheMap.delete(mp);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('wms_online_orders_mutated', {
        detail: { marketplaces: [mp], orderIds: [cleanId] },
      })
    );
  }
}

export async function enrichWebsiteOrdersWithAddresses(
  addressMap: Map<string, WebsiteAddressEntry>,
  actor: string
): Promise<{ updatedCount: number; notFoundCount: number; updatedOrders: OnlineOrder[] }> {
  const keys = Array.from(addressMap.keys());
  if (keys.length === 0) {
    return { updatedCount: 0, notFoundCount: 0, updatedOrders: [] };
  }

  const matchedMap = await fetchOnlineOrdersByOrderNos(keys, 'website');
  const nowIso = new Date().toISOString();
  const changedOrders: OnlineOrder[] = [];
  let notFoundCount = 0;

  for (const key of keys) {
    const entry = addressMap.get(key);
    if (!entry) continue;
    const existing = matchedMap.get(key.toUpperCase());
    if (!existing) {
      notFoundCount += 1;
      continue;
    }

    const prevLogs = Array.isArray(existing.manual_edit_logs) ? existing.manual_edit_logs : [];
    const nextRecipient = isMeaningfulRecipientName(entry.recipient_name)
      ? entry.recipient_name
      : existing.recipient_name;
    const nextPhone =
      entry.recipient_phone && (entry.recipient_phone.length >= 6 || !existing.recipient_phone)
        ? entry.recipient_phone
        : existing.recipient_phone;

    const updated: OnlineOrder = {
      ...existing,
      buyer_username: existing.buyer_username || existing.recipient_name,
      recipient_name: nextRecipient,
      recipient_phone: nextPhone,
      shipping_address: entry.full_address || existing.shipping_address,
      city: entry.city || existing.city,
      is_manual_edited: true,
      manual_edit_logs: [
        ...prevLogs,
        {
          timestamp: nowIso,
          actor: actor || 'Admin',
          reason: 'Lengkapi alamat pengiriman dari file Alamat Website',
          field: 'shipping_address',
          old_value: existing.shipping_address || '',
          new_value: entry.full_address || '',
        },
      ],
      updated_at: nowIso,
    };
    changedOrders.push(updated);
  }

  if (changedOrders.length === 0) {
    return { updatedCount: 0, notFoundCount, updatedOrders: [] };
  }

  if (tableModeKnown !== 'system_docs') {
    try {
      const chunkSize = 80;
      for (let i = 0; i < changedOrders.length; i += chunkSize) {
        const chunk = changedOrders.slice(i, i + chunkSize).map((o) => ({
          id: o.id,
          buyer_username: o.buyer_username,
          recipient_name: o.recipient_name,
          recipient_phone: o.recipient_phone,
          shipping_address: o.shipping_address,
          city: o.city,
          is_manual_edited: o.is_manual_edited,
          manual_edit_logs: o.manual_edit_logs,
          updated_at: o.updated_at,
        }));
        await Promise.all(
          chunk.map((row) =>
            fulfilmentSupabaseFetch(
              'online_orders',
              'PATCH',
              row,
              `id=eq.${encodeURIComponent(row.id)}`,
              false
            )
          )
        );
      }
      tableModeKnown = 'table';
      invalidateOnlineFulfilmentCache('website');
      return {
        updatedCount: changedOrders.length,
        notFoundCount,
        updatedOrders: changedOrders,
      };
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  const fetched = await fetchOnlineOrders(true, 'website');
  const changedById = new Map(changedOrders.map((o) => [o.id, o]));
  const allMerged = fetched.orders.map((o) => changedById.get(o.id) || o);
  await persistOrdersBatch(changedOrders, allMerged, actor || 'Admin');
  invalidateOnlineFulfilmentCache('website');

  return {
    updatedCount: changedOrders.length,
    notFoundCount,
    updatedOrders: changedOrders,
  };
}

// =========================================================================
// REKAP LAPORAN CUT-OFF HARIAN PESANAN DIPROSES (MULTI-KANAL)
// =========================================================================

/**
 * Konversi tanggal / timestamp ke format YYYY-MM-DD zona waktu WIB (Asia/Jakarta, UTC+7).
 */
export function getTodayWibDateString(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
    return new Date(wibMs).toISOString().slice(0, 10);
  }
}

export function extractWibDateFromTimestamp(ts?: string | null): string {
  const raw = String(ts || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';
  return getTodayWibDateString(parsed);
}

/**
 * Filter deterministik pesanan yang berhasil diimpor & telah berpindah dari status
 * "Siap Diproses" (`new` / `preorder`) pada tanggal cut-off terpilih.
 */
export function filterDailyProcessedCutoffOrders(
  orders: OnlineOrder[],
  params: {
    date: string;
    marketplaces?: OnlineMarketplace[];
    includeCancelledOrReturned?: boolean;
  }
): OnlineOrder[] {
  const targetDate = String(params.date || '').trim();
  if (!targetDate) return [];
  const mpSet = new Set(
    (params.marketplaces && params.marketplaces.length > 0
      ? params.marketplaces
      : ALL_ONLINE_REPORT_MARKETPLACES
    ).map((m) => String(m || '').trim().toLowerCase())
  );
  const includeCancelledOrReturned = Boolean(params.includeCancelledOrReturned);

  const byId = new Map<string, OnlineOrder>();
  for (const ord of orders) {
    if (!ord || !ord.id) continue;
    const mp = String(ord.marketplace || 'shopee').trim().toLowerCase();
    if (!mpSet.has(mp)) continue;

    // Wajib sudah berpindah dari Siap Diproses / Pre-order
    if (ord.wms_status === 'new' || ord.wms_status === 'preorder') continue;
    if (
      !includeCancelledOrReturned &&
      (ord.wms_status === 'cancelled' || ord.wms_status === 'returned')
    ) {
      continue;
    }

    const seqDate = String(ord.daily_seq_date || '').trim();
    const matchesDate = seqDate
      ? seqDate === targetDate
      : extractWibDateFromTimestamp(ord.shipping_arranged_at || ord.updated_at) === targetDate;
    if (!matchesDate) continue;

    byId.set(ord.id, ord);
  }

  return Array.from(byId.values());
}

/**
 * Query ON-DEMAND khusus Laporan Cut-Off Harian (tanpa polling & tanpa fetch stok lokasi).
 */
export async function fetchDailyProcessedCutoffOrders(params: {
  date: string;
  marketplaces?: OnlineMarketplace[];
  includeCancelledOrReturned?: boolean;
}): Promise<{
  orders: OnlineOrder[];
  storageMode: 'table' | 'system_docs';
  fetchedAtIso: string;
}> {
  const targetDate = String(params.date || '').trim() || getTodayWibDateString();
  const marketplaces =
    params.marketplaces && params.marketplaces.length > 0
      ? params.marketplaces
      : ALL_ONLINE_REPORT_MARKETPLACES;
  const includeCancelledOrReturned = Boolean(params.includeCancelledOrReturned);
  const fetchedAtIso = new Date().toISOString();

  const startUtc = new Date(`${targetDate}T00:00:00+07:00`).toISOString();
  const endUtc = new Date(`${targetDate}T23:59:59.999+07:00`).toISOString();
  const excludedStatuses = includeCancelledOrReturned
    ? '(new,preorder)'
    : '(new,preorder,cancelled,returned)';
  const mpList = marketplaces.map((m) => encodeURIComponent(String(m).trim())).join(',');

  if (tableModeKnown !== 'system_docs') {
    try {
      const PAGE_SIZE = 1000;
      const MAX_ROWS = 5000;
      const rawRows: OnlineOrder[] = [];
      let offset = 0;

      while (offset < MAX_ROWS) {
        const query = [
          `select=${CUTOFF_REPORT_SELECT_COLS}`,
          `marketplace=in.(${mpList})`,
          `wms_status=not.in.${excludedStatuses}`,
          `or=(daily_seq_date.eq.${encodeURIComponent(targetDate)},and(updated_at.gte.${encodeURIComponent(startUtc)},updated_at.lte.${encodeURIComponent(endUtc)}))`,
          `order=marketplace.asc,daily_seq_no.asc.nullslast,updated_at.asc`,
          `limit=${PAGE_SIZE}`,
          `offset=${offset}`,
        ].join('&');

        const page = await fulfilmentSupabaseFetch<OnlineOrder[]>(
          'online_orders',
          'GET',
          undefined,
          query
        );
        if (!Array.isArray(page) || page.length === 0) break;
        rawRows.push(...page);
        if (page.length < PAGE_SIZE) break;
        offset += PAGE_SIZE;
      }

      tableModeKnown = 'table';
      return {
        orders: filterDailyProcessedCutoffOrders(rawRows, {
          date: targetDate,
          marketplaces,
          includeCancelledOrReturned,
        }),
        storageMode: 'table',
        fetchedAtIso,
      };
    } catch (err) {
      if (!isMissingTableError(err)) throw err;
      tableModeKnown = 'system_docs';
    }
  }

  // Fallback wms_system_docs
  const docs = await getSystemDocs(DOCS_SECTION_ORDERS, true);
  let allDocOrders: OnlineOrder[] = [];
  if (docs.length > 0 && docs[0].content) {
    try {
      const parsed = JSON.parse(docs[0].content);
      if (Array.isArray(parsed)) allDocOrders = parsed;
    } catch {}
  }

  return {
    orders: filterDailyProcessedCutoffOrders(allDocOrders, {
      date: targetDate,
      marketplaces,
      includeCancelledOrReturned,
    }),
    storageMode: 'system_docs',
    fetchedAtIso,
  };
}

/**
 * Sinkronisasi Cetak Ulang SJ Picking A4 Marketplace dengan kunci `Dipesan` di `picking_list`:
 * - Mode `'locked'` (default) atau jika batch sudah ada progres pick/selesai: gunakan lokasi terkunci persis dari `picking_list`
 *   (termasuk memecah split `-WH2` / `-BF` jika memang tersimpan terpisah).
 * - Mode `'regenerate'` (khusus batch PENDING): refresh stok live, hitung ulang lokasi prioritas multi-gedung,
 *   perbarui baris PENDING `picking_list` & kunci `Dipesan` dengan tetap mempertahankan `invoice_picking`.
 */
export async function resolveOnlineReprintPickingBlocks(params: {
  blocks: PlannedCourierBlock[];
  stockMap: Map<string, SkuAvailabilityInfo>;
  setup: OnlineFulfilmentSetup;
  productCatalog: ProductItem[];
  marketplace: OnlineMarketplace;
  locationMode?: ReprintLocationMode;
  existingInvoiceMap?: Map<string, string>;
}): Promise<{
  blocks: PlannedCourierBlock[];
  invoiceMap: Map<string, string>;
  regeneratedCount: number;
  lockedCount: number;
}> {
  const { blocks, stockMap, setup, productCatalog, marketplace, existingInvoiceMap } = params;
  const locationMode: ReprintLocationMode = params.locationMode || 'locked';
  const invoiceMap = new Map<string, string>(existingInvoiceMap || []);

  if (!blocks || blocks.length === 0) {
    return { blocks: [], invoiceMap, regeneratedCount: 0, lockedCount: 0 };
  }

  const mpLabel = getMarketplaceLabel(marketplace);
  const lockedMap = await fetchLockedPickingLocationsForSjs(blocks.map((b) => b.batchNoSj));

  const regenCandidateBlocks: PlannedCourierBlock[] = [];
  for (const blk of blocks) {
    const locked = lockedMap.get(blk.batchNoSj.toUpperCase());
    if (locationMode === 'regenerate' && (!locked || locked.canRegenerate)) {
      regenCandidateBlocks.push(blk);
    }
  }

  let regenStockMap = stockMap;
  let regenZoneAllocations: ReturnType<typeof allocateBlocksByZoneWithReservations> | null = null;
  if (regenCandidateBlocks.length > 0) {
    const regenOrders = regenCandidateBlocks.flatMap((b) => b.plannedOrders.map((p) => p.order));
    try {
      const fresh = await fetchLiveWarehouseAndStoreAvailability(regenOrders, setup, productCatalog, {
        forceRefresh: true,
      });
      if (fresh.size > 0) regenStockMap = fresh;
    } catch (err) {
      console.warn('[ReprintPicking] Gagal refresh stok live saat regenerate:', err);
    }

    const regenSkus = Array.from(
      new Set(regenCandidateBlocks.flatMap((b) => b.pickingItems.map((it) => it.sku)).filter(Boolean))
    );
    const activeReservations = regenSkus.length
      ? await fetchActivePickingReservationsForSkus(
          regenSkus,
          expandBatchIdsWithBlokF(regenCandidateBlocks.map((b) => b.batchNoSj))
        ).catch(() => new Map())
      : new Map();
    regenZoneAllocations = allocateBlocksByZoneWithReservations(
      regenCandidateBlocks,
      regenStockMap,
      activeReservations
    );
  }

  const resolvedBlocks: PlannedCourierBlock[] = [];
  let regeneratedCount = 0;
  let lockedCount = 0;

  for (const block of blocks) {
    const batchUpper = block.batchNoSj.toUpperCase();
    const locked = lockedMap.get(batchUpper);
    const itemBySku = new Map(block.pickingItems.map((it) => [it.sku.toUpperCase(), it]));

    if (locationMode === 'regenerate' && (!locked || locked.canRegenerate) && regenZoneAllocations) {
      const alloc = regenZoneAllocations.get(block.batchNoSj);
      const buildingBuckets = alloc?.buildingBuckets;

      if (buildingBuckets && buildingBuckets.length > 0) {
        for (const bucket of buildingBuckets) {
          if (!bucket.items || bucket.items.length === 0) continue;
          const isBlokFBucket = bucket.buildingId === 'gudang_2_blok_f';
          const bucketPayload = sortPickingItemsByLocationPriority(
            bucket.items.map((it) => ({
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size || '-',
              lokasi: it.lokasi || (isBlokFBucket ? 'BLOK F' : '-'),
              qty_req: it.qty_req,
            })),
            (it) => it.lokasi
          );
          const res = await createPickingSuratJalanSupabase(
            bucket.sjCode,
            `[${bucket.buildingName.toUpperCase()}] ${mpLabel} - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
            bucketPayload
          );
          if (res.invoice_picking) invoiceMap.set(bucket.sjCode, res.invoice_picking);
          resolvedBlocks.push({
            ...block,
            batchNoSj: bucket.sjCode,
            parentBatchNoSj: block.batchNoSj,
            zone: isBlokFBucket ? 'BLOK_F' : 'WAREHOUSE',
            label: `${block.label} · ${bucket.buildingName}`,
            pickingItems: bucket.items.map((it) => ({
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size,
              qty_req: it.qty_req,
              orderSeqNos: it.orderSeqNos,
              orderNos: it.orderNos,
            })),
            allocatedItems: bucket.items,
            totalPickQty: bucket.totalQty,
          });
        }
        regeneratedCount++;
        continue;
      }

      const warehouseItems = alloc?.warehouseItems || [];
      const blokFItems = alloc?.blokFItems || [];
      if (warehouseItems.length > 0) {
        const whPayload = sortPickingItemsByLocationPriority(
          warehouseItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size || '-',
            lokasi: it.lokasi || '-',
            qty_req: it.qty_req,
          })),
          (it) => it.lokasi
        );
        const res = await createPickingSuratJalanSupabase(
          block.batchNoSj,
          `${mpLabel} - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
          whPayload
        );
        if (res.invoice_picking) invoiceMap.set(block.batchNoSj, res.invoice_picking);
        resolvedBlocks.push({
          ...block,
          parentBatchNoSj: block.batchNoSj,
          zone: 'WAREHOUSE',
          pickingItems: warehouseItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty_req: it.qty_req,
            orderSeqNos: it.orderSeqNos,
            orderNos: it.orderNos,
          })),
          allocatedItems: warehouseItems,
          totalPickQty: warehouseItems.reduce((s, it) => s + it.qty_req, 0),
        });
      }
      if (blokFItems.length > 0) {
        const blokFSj = getBlokFSjCode(block.batchNoSj);
        const bfPayload = sortPickingItemsByLocationPriority(
          blokFItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size || '-',
            lokasi: it.lokasi || 'BLOK F',
            qty_req: it.qty_req,
          })),
          (it) => it.lokasi
        );
        const bfRes = await createPickingSuratJalanSupabase(
          blokFSj,
          `[BLOK F] ${mpLabel} - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
          bfPayload
        );
        if (bfRes.invoice_picking) invoiceMap.set(blokFSj, bfRes.invoice_picking);
        resolvedBlocks.push({
          ...block,
          batchNoSj: blokFSj,
          parentBatchNoSj: block.batchNoSj,
          zone: 'BLOK_F',
          label: `${block.label} · BLOK F`,
          pickingItems: blokFItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty_req: it.qty_req,
            orderSeqNos: it.orderSeqNos,
            orderNos: it.orderNos,
          })),
          allocatedItems: blokFItems,
          totalPickQty: blokFItems.reduce((s, it) => s + it.qty_req, 0),
        });
      }
      if (warehouseItems.length > 0 || blokFItems.length > 0) {
        regeneratedCount++;
        continue;
      }
    }

    // Mode 'locked' (default) atau sudah punya progres pick/selesai: gunakan lokasi terkunci persis dari picking_list
    if (locked && locked.rows.length > 0) {
      lockedCount++;
      const rowsByExactSj = new Map<string, typeof locked.rows>();
      for (const r of locked.rows) {
        if (!rowsByExactSj.has(r.no_sj)) rowsByExactSj.set(r.no_sj, []);
        rowsByExactSj.get(r.no_sj)!.push(r);
      }

      for (const [exactSj, sjRows] of rowsByExactSj.entries()) {
        const inv = sjRows.find((r) => r.invoice_picking)?.invoice_picking || locked.invoicePicking;
        if (inv) invoiceMap.set(exactSj, inv);

        const isBlokFSplit = isBlokFSjCode(exactSj);
        const isWh2Split = /\-WH2$/i.test(exactSj);
        const zone: PickingZoneType = isBlokFSplit ? 'BLOK_F' : 'WAREHOUSE';
        const suffixLabel = isBlokFSplit ? ' · BLOK F' : isWh2Split ? ' · WH2' : '';

        const sortedRows = sortPickingItemsByLocationPriority(sjRows, (r) => r.lokasi || '-');
        const allocatedItems: ZoneAllocatedPickingItem[] = sortedRows.map((r) => {
          const orig = itemBySku.get(r.sku);
          const lookup = lookupProductBySku(r.sku, productCatalog, orig?.nama_produk || r.nama_produk, orig?.size);
          const avail = stockMap.get(r.sku);
          const lokEmpty = isKosongOrEmptyLocation(r.lokasi);
          return {
            sku: r.sku,
            nama_produk: orig?.nama_produk || lookup.nama_produk || r.nama_produk,
            size: orig?.size || (lookup.found ? lookup.size : '-') || '-',
            qty_req: r.qty_req,
            orderSeqNos: orig?.orderSeqNos || [],
            orderNos: orig?.orderNos || [],
            zone,
            lokasi: lokEmpty ? '-' : r.lokasi,
            locationDetail: lokEmpty ? 'KOSONG' : r.lokasi,
            isKosong: lokEmpty,
            physicalTotalQty: avail?.warehouseTotalQty ?? r.qty_req,
            reservedOtherQty: 0,
            freeBeforeQty: r.qty_req,
            holdingBatches: [],
            storeStocks: avail?.storeStocks || [],
          };
        });

        resolvedBlocks.push({
          ...block,
          batchNoSj: exactSj,
          parentBatchNoSj: block.batchNoSj,
          zone,
          label: `${block.label}${suffixLabel}`,
          pickingItems: allocatedItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty_req: it.qty_req,
            orderSeqNos: it.orderSeqNos,
            orderNos: it.orderNos,
          })),
          allocatedItems,
          totalPickQty: allocatedItems.reduce((s, it) => s + it.qty_req, 0),
        });
      }
      continue;
    }

    resolvedBlocks.push(block);
  }

  return { blocks: resolvedBlocks, invoiceMap, regeneratedCount, lockedCount };
}
