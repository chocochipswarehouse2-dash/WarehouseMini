/**
 * Order Analytics Service — Mesin Analisa Pesanan Lintas Kanal WMS Chocochips
 *
 * Mematuhi:
 * - `.agents/skills/wms-order-analytics-playbook/SKILL.md`
 * - `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`
 * - `GEMINI.md` §2 & §8B (Zero-Tolerance Egress + Isolasi Akun Store)
 */

import { ManualShipmentOrder, ProductItem, UserSession } from '../types';
import { buildProductLookupMap, lookupProductBySku } from '../utils/productLookup';
import { isStandaloneArOrder } from '../utils/alterationUtils';
import { hasPermission, isStoreAccountSession, isSuperadmin } from './permissions';
import {
  fulfilmentSupabaseFetch,
  OnlineMarketplace,
} from './onlineFulfilmentService';
import { fetchManualShipments } from './gasManualShipment';
import { fetchIgLiveOrdersFromSupabase, IGLiveOrder } from './igLiveService';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import {
  compressJsonToGzipBlob,
  downloadJsonFromAnalyticsStorage,
  getAnalyticsSupabaseConfig,
  uploadBlobToAnalyticsStorage,
} from './balancingAnalyticsService';
import {
  CancelResponsibility,
  categorizeCancelReason,
  classifyCancelResponsibility,
  classifyShippingServiceTier,
  CompactOrderAnalyticsSnapshotV1,
  decodeCompactSnapshotToRecords,
  encodeOnlineRecordsToCompactSnapshot,
  getWibParts,
  IDB_ORDER_ANALYTICS_SNAPSHOT_KEY,
  normalizeBuyerKey,
  normalizeCityLabel,
  normalizeCourierBrand,
  normalizeOnlineRowToAnalyticsCore,
  ONLINE_ANALYTICS_SELECT,
  ORDER_ANALYTICS_SNAPSHOT_ID,
  ORDER_ANALYTICS_SNAPSHOT_PATH,
  parseFlexibleTimestampMs,
} from '../utils/orderAnalyticsSnapshotCodec';

export {
  categorizeCancelReason,
  classifyCancelResponsibility,
  classifyShippingServiceTier,
  normalizeCourierBrand,
  ORDER_ANALYTICS_SNAPSHOT_ID,
  ORDER_ANALYTICS_SNAPSHOT_PATH,
  IDB_ORDER_ANALYTICS_SNAPSHOT_KEY,
};
export type { CancelResponsibility, CompactOrderAnalyticsSnapshotV1 };

export type AnalyticsChannel =
  | 'shopee'
  | 'tiktok'
  | 'website'
  | 'woocommerce'
  | 'manual'
  | 'alter'
  | 'iglive';

export type AnalyticsPresetRange = '7d' | '30d' | '90d' | 'mtd' | 'ytd' | 'all_yoy' | 'custom';
export type AnalyticsGranularity = 'daily' | 'weekly' | 'monthly';

export type ShippingServiceTierKey =
  | 'instant'
  | 'sameday'
  | 'nextday'
  | 'reguler'
  | 'hemat'
  | 'kargo'
  | 'pickup_other';

export type AnalyticsOrderOutcome = 'completed' | 'active_open' | 'cancelled' | 'returned';

export interface AnalyticsOrderItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  item_type: 'sale' | 'gift' | 'packaging';
}

export interface AnalyticsOrderRecord {
  uid: string;
  orderNo: string;
  channel: AnalyticsChannel;
  createdMs: number;
  dateKeyWib: string; // YYYY-MM-DD (WIB UTC+7)
  monthKeyWib: string; // YYYY-MM
  yearWib: number;
  monthIndexWib: number; // 0..11
  dayOfWeekWib: number; // 0=Mon..6=Sun
  hourWib: number; // 0..23
  outcome: AnalyticsOrderOutcome;
  rawStatus: string;
  cancelReasonRaw: string;
  cancelCategory: string;
  serviceTier: ShippingServiceTierKey;
  courierNormalized: string;
  isPreorder: boolean;
  buyerKey: string;
  city: string;
  province: string;
  totalQty: number;
  items: AnalyticsOrderItem[];
  /** Khusus Manual Shipment / Alter: nama store asal (`nama_pengirim`) */
  storeOrigin?: string;
  /** Khusus Manual Shipment / Alter: nama PIC Store ter-normalisasi */
  picStoreName?: string;
  /** Khusus Manual Shipment / Alter: kunci lower-case PIC Store untuk agregasi */
  picStoreKey?: string;
}

export interface OrderAnalyticsFilter {
  preset: AnalyticsPresetRange;
  customStartDate?: string; // YYYY-MM-DD
  customEndDate?: string; // YYYY-MM-DD
  granularity: AnalyticsGranularity;
  channels: AnalyticsChannel[];
  serviceTiers: ShippingServiceTierKey[];
  includeCancelledInTrend: boolean;
  /** Opsional: filter asal store untuk Manual Shipment / Alter */
  storeOrigins?: string[];
}

export interface AnalyticsDeltaMetric {
  current: number;
  previous: number;
  deltaPct: number | null; // null when previous === 0
}

export interface AnalyticsKpiSummary {
  totalOrders: AnalyticsDeltaMetric;
  netOrders: AnalyticsDeltaMetric;
  completedOrders: AnalyticsDeltaMetric;
  activeOpenOrders: number;
  cancelledOrders: AnalyticsDeltaMetric;
  returnedOrders: AnalyticsDeltaMetric;
  totalQty: AnalyticsDeltaMetric;
  netQty: AnalyticsDeltaMetric;
  avgDailyOrders: number;
  avgDailyNetQty: number;
  cancelRatePct: number;
  prevCancelRatePct: number;
  returnRatePct: number;
  fulfilmentCompletionPct: number;
  instantSamedaySharePct: number;
  upt: number;
  multiItemOrderPct: number;
  preorderSharePct: number;
  uniqueBuyers: number;
  repeatBuyerPct: number;
  periodStartKey: string;
  periodEndKey: string;
  prevStartKey: string;
  prevEndKey: string;
  periodDays: number;
}

export interface TrendChannelBucketMetrics {
  totalOrders: number;
  netOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
  netQty: number;
  instantSamedayOrders: number;
}

export interface TrendBucketPoint {
  key: string;
  label: string;
  shortLabel: string;
  startDate: string;
  endDate: string;
  totalOrders: number;
  netOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
  netQty: number;
  instantSamedayOrders: number;
  movingAvg7Orders: number | null;
  isPartial: boolean;
  /** Keterangan cakupan tanggal aktual saat bucket terpotong filter rentang atau masih berjalan */
  partialNote?: string;
  prevYearTotalOrders?: number;
  prevYearNetOrders?: number;
  prevYearNetQty?: number;
  prevYearLabel?: string;
  byChannel?: Partial<Record<AnalyticsChannel, TrendChannelBucketMetrics>>;
}

export interface YoYMonthRow {
  monthIndex: number; // 0..11
  monthLabel: string;
  byYearOrders: Record<number, number>;
  byYearQty: Record<number, number>;
  byYearCancelRate: Record<number, number>;
  latestYear: number;
  prevYear: number | null;
  yoyOrdersDeltaPct: number | null;
  yoyQtyDeltaPct: number | null;
  isLatestPartial: boolean;
}

export interface YoYYearTotal {
  year: number;
  totalOrders: number;
  netOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
  netQty: number;
  cancelRatePct: number;
  isCurrentYear: boolean;
  fairYtdDeltaPct: number | null; // vs same-YTD prior year
  fairYtdPrevOrders: number | null;
}

export interface CancelBreakdownMiniRow {
  category: string;
  responsibility: CancelResponsibility;
  orders: number;
  shareOfCancelledPct: number;
}

export interface CancelReturnTrendPoint {
  key: string;
  label: string;
  shortLabel: string;
  totalOrders: number;
  cancelledOrders: number;
  cancelledInternalOrders: number;
  cancelledBuyerPaymentOrders: number;
  cancelledOtherOrders: number;
  returnedOrders: number;
  cancelledQty: number;
  returnedQty: number;
  cancelRatePct: number;
  returnRatePct: number;
  isPartial: boolean;
  partialNote?: string;
}

export interface RegionMixRow {
  city: string;
  province: string;
  orders: number;
  qty: number;
  sharePct: number;
}

export interface ServiceTierRow {
  tier: ShippingServiceTierKey;
  label: string;
  totalOrders: number;
  netOrders: number;
  cancelledOrders: number;
  internalCancelledOrders: number;
  buyerPaymentCancelledOrders: number;
  otherCancelledOrders: number;
  netQty: number;
  sharePct: number;
  cancelRatePct: number;
  internalCancelRatePct: number;
  cancelBreakdown: CancelBreakdownMiniRow[];
}

export interface CourierPerformanceRow {
  courier: string;
  dominantTier: ShippingServiceTierKey;
  dominantTierLabel: string;
  totalOrders: number;
  netOrders: number;
  cancelledOrders: number;
  internalCancelledOrders: number;
  buyerPaymentCancelledOrders: number;
  otherCancelledOrders: number;
  netQty: number;
  sharePct: number;
  cancelRatePct: number;
  internalCancelRatePct: number;
  cancelBreakdown: CancelBreakdownMiniRow[];
}

export interface ChannelComparisonRow {
  channel: AnalyticsChannel;
  label: string;
  totalOrders: number;
  netOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
  netQty: number;
  sharePct: number;
  upt: number;
  instantSamedayPct: number;
  cancelRatePct: number;
  returnRatePct: number;
}

export interface CancelReasonRow {
  category: string;
  responsibility: CancelResponsibility;
  orders: number;
  qty: number;
  sharePct: number;
  sampleRaw: string;
  topRawReasons: Array<{ text: string; count: number }>;
}

export interface HighCancelSkuRow {
  sku: string;
  nama_produk: string;
  size: string;
  category: string;
  totalOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
  cancelRatePct: number;
  cancelledQty: number;
  internalCancelledOrders: number;
  cancelBreakdown: CancelBreakdownMiniRow[];
}

export interface ProductAnalyticsRow {
  sku: string;
  nama_produk: string;
  size: string;
  category: string;
  netQty: number;
  netOrders: number;
  cancelledOrders: number;
  cancelRatePct: number;
  qtySharePct: number;
  cumulativeQtySharePct: number;
  abcClass: 'A' | 'B' | 'C';
}

export interface AbcClassSummary {
  abcClass: 'A' | 'B' | 'C';
  label: string;
  skuCount: number;
  skuSharePct: number;
  qty: number;
  qtySharePct: number;
}

export interface DimensionMixRow {
  label: string;
  orders: number;
  qty: number;
  sharePct: number;
}

export interface DayOfWeekRow {
  dayIndex: number; // 0=Sen..6=Min
  label: string;
  shortLabel: string;
  totalOrders: number;
  netOrders: number;
  netQty: number;
  sharePct: number;
}

export interface HourOfDayRow {
  hour: number; // 0..23
  label: string;
  totalOrders: number;
  instantSamedayOrders: number;
  sharePct: number;
}

export interface OrderAnalyticsResult {
  kpi: AnalyticsKpiSummary;
  trendSeries: TrendBucketPoint[];
  yoyYears: number[];
  yoyMonthlyRows: YoYMonthRow[];
  yoyYearTotals: YoYYearTotal[];
  serviceTiers: ServiceTierRow[];
  couriers: CourierPerformanceRow[];
  channels: ChannelComparisonRow[];
  cancelReasons: CancelReasonRow[];
  cancelReturnTrend: CancelReturnTrendPoint[];
  internalCancelTotalOrders: number;
  buyerPaymentCancelTotalOrders: number;
  otherCancelTotalOrders: number;
  highCancelSkus: HighCancelSkuRow[];
  topProducts: ProductAnalyticsRow[];
  abcSummary: AbcClassSummary[];
  categoryMix: DimensionMixRow[];
  sizeMix: DimensionMixRow[];
  regionMix: DimensionMixRow[];
  allRegions: RegionMixRow[];
  ordersWithCityCount: number;
  ordersWithoutCityCount: number;
  scopedPeriodRecords: AnalyticsOrderRecord[];
  dayOfWeek: DayOfWeekRow[];
  hourOfDay: HourOfDayRow[];
  peakDayLabel: string;
  peakHourLabel: string;
  totalRecordsAnalyzed: number;
  missingMonthsByChannel: Array<{
    channel: AnalyticsChannel;
    label: string;
    months: string[];
  }>;
}

export interface AnalyticsDatasetResult {
  records: AnalyticsOrderRecord[];
  loadedMode: 'recent_190d' | 'full_history';
  loadedStartKey: string; // '' berarti full history
  loadedEndKey: string;
  fetchedAt: number;
  onlineRowsCount: number;
  manualRowsCount: number;
  igLiveRowsCount: number;
  duplicateRowsSkipped: number;
  truncatedOnlineCap: boolean;
  sourceMode: 'snapshot_delta' | 'direct_query';
  snapshotVersionTag?: string;
  snapshotCompressedBytes?: number;
  snapshotMaxUpdatedAt?: string;
  deltaRowsMerged: number;
  latestOnlineUpdatedAt?: string;
}

export const ALL_ANALYTICS_CHANNELS: AnalyticsChannel[] = [
  'shopee',
  'tiktok',
  'website',
  'woocommerce',
  'manual',
  'alter',
  'iglive',
];

export const ANALYTICS_CHANNEL_LABELS: Record<AnalyticsChannel, string> = {
  shopee: 'Shopee',
  tiktok: 'TikTok & Tokopedia',
  website: 'Website',
  woocommerce: 'WooCommerce',
  manual: 'Manual Shipment',
  alter: 'Alter / Permak',
  iglive: 'IG Live',
};

export const SERVICE_TIER_LABELS: Record<ShippingServiceTierKey, string> = {
  instant: 'Instan',
  sameday: 'Same Day',
  nextday: 'Next Day',
  reguler: 'Reguler',
  hemat: 'Hemat / Ekonomi',
  kargo: 'Kargo',
  pickup_other: 'Ambil Toko / Lainnya',
};

export const ALL_SERVICE_TIERS: ShippingServiceTierKey[] = [
  'instant',
  'sameday',
  'nextday',
  'reguler',
  'hemat',
  'kargo',
  'pickup_other',
];

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_LABELS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAY_LABELS_ID = [
  { label: 'Senin', short: 'Sen' },
  { label: 'Selasa', short: 'Sel' },
  { label: 'Rabu', short: 'Rab' },
  { label: 'Kamis', short: 'Kam' },
  { label: 'Jumat', short: 'Jum' },
  { label: 'Sabtu', short: 'Sab' },
  { label: 'Minggu', short: 'Min' },
];

const SIZE_ORDER_RANK: Record<string, number> = {
  XXS: 1,
  XS: 2,
  S: 3,
  M: 4,
  L: 5,
  XL: 6,
  XXL: 7,
  '2XL': 7,
  XXXL: 8,
  '3XL': 8,
  '4XL': 9,
  'ALL SIZE': 20,
  ALLSIZE: 20,
  'FREE SIZE': 21,
  DEFAULT: 22,
};

/**
 * Isolasi peran ketat:
 * Akun Store (choco*, role store/outlet/toko, store_code/store_name) SELALU ditolak (0 byte egress).
 */
export function resolveAllowedAnalyticsChannels(session: UserSession | null): AnalyticsChannel[] {
  if (!session || isStoreAccountSession(session)) return [];
  if (isSuperadmin(session)) return [...ALL_ANALYTICS_CHANNELS];

  const allowed: AnalyticsChannel[] = [];
  if (hasPermission(session, 'tab_ops_pesanan_shopee')) allowed.push('shopee');
  if (hasPermission(session, 'tab_ops_pesanan_tiktok')) allowed.push('tiktok');
  if (hasPermission(session, 'tab_ops_pesanan_website')) allowed.push('website');
  if (hasPermission(session, 'tab_ops_pesanan_woocommerce')) allowed.push('woocommerce');
  if (hasPermission(session, 'tab_ops_pesanan_manual_shipment')) {
    allowed.push('manual', 'alter');
  }
  if (hasPermission(session, 'tab_ops_pesanan_iglive')) allowed.push('iglive');
  return allowed;
}

export function canAccessOrderAnalyticsTab(session: UserSession | null): boolean {
  if (!session || isStoreAccountSession(session)) return false;
  if (isSuperadmin(session)) return true;
  return resolveAllowedAnalyticsChannels(session).length >= 1;
}

export function getTodayWibDateKey(nowMs = Date.now()): string {
  return getWibParts(nowMs).dateKeyWib;
}

function dateKeyToWibStartMs(dateKey: string): number {
  const m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 0;
  const utcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
  return utcMs - WIB_OFFSET_MS;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const ms = dateKeyToWibStartMs(dateKey);
  if (!ms) return dateKey;
  return getWibParts(ms + deltaDays * DAY_MS).dateKeyWib;
}

function normalizeOnlineRowToAnalytics(row: any): AnalyticsOrderRecord | null {
  return normalizeOnlineRowToAnalyticsCore(row) as AnalyticsOrderRecord | null;
}

function toTitleCasePicName(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => {
      if (!word) return '';
      if (word.length === 1) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function resolveManualPicStore(
  o: ManualShipmentOrder,
  storeOrigin: string
): { name: string; key: string } {
  let raw = String(o.pic_store || '').trim();
  if (!raw) {
    raw = String(o.submitted_by || '')
      .trim()
      .replace(/\s*\([^)]*\)\s*$/, '')
      .trim();
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned === '-') return { name: '', key: '' };
  if (storeOrigin && cleaned.toLowerCase() === storeOrigin.trim().toLowerCase()) {
    return { name: '', key: '' };
  }
  return { name: toTitleCasePicName(cleaned), key: cleaned.toLowerCase() };
}

function normalizeManualRowToAnalytics(o: ManualShipmentOrder): AnalyticsOrderRecord | null {
  const isAlter = isStandaloneArOrder(o);
  const channel: AnalyticsChannel = isAlter ? 'alter' : 'manual';
  const createdMs = parseFlexibleTimestampMs(o.created_at, o.daily_seq_date);
  if (!createdMs) return null;

  const wib = getWibParts(createdMs);
  const rawStatus = String(o.status || 'diterima').toLowerCase().trim();
  let outcome: AnalyticsOrderOutcome = 'active_open';
  if (rawStatus === 'batal') outcome = 'cancelled';
  else if (rawStatus === 'dikirim' || rawStatus === 'selesai' || rawStatus === 'diambil') {
    outcome = 'completed';
  }

  const rawItems = Array.isArray(o.items) ? o.items : [];
  const items: AnalyticsOrderItem[] = rawItems.map((it: any) => ({
    sku: String(it?.sku || '-').trim().toUpperCase(),
    nama_produk: String(it?.nama_produk || it?.namaProduk || it?.sku || 'Produk').trim(),
    size: String(it?.size || '-').trim(),
    qty: Math.max(1, Number(it?.qty || 1)),
    item_type: 'sale',
  }));
  const totalQty = items.reduce((s, it) => s + it.qty, 0);

  const isStoreDelivery = o.tujuan_pengiriman === 'store';
  const serviceTier: ShippingServiceTierKey = isStoreDelivery
    ? 'pickup_other'
    : classifyShippingServiceTier(o.courier_group, o.jasa_kirim, o.notes_paket);

  const courierNormalized = isStoreDelivery
    ? 'Ambil / Kirim Store'
    : normalizeCourierBrand(o.jasa_kirim || o.courier_group, '');

  const loc = normalizeCityLabel('', '', o.alamat_tujuan);
  const storeOrigin = String(o.nama_pengirim || '').replace(/\s+/g, ' ').trim();
  const pic = resolveManualPicStore(o, storeOrigin);

  return {
    uid: `manual:${o.id || o.no_pesanan}`,
    orderNo: String(o.no_pesanan || o.id || ''),
    channel,
    createdMs,
    dateKeyWib: wib.dateKeyWib,
    monthKeyWib: wib.monthKeyWib,
    yearWib: wib.yearWib,
    monthIndexWib: wib.monthIndexWib,
    dayOfWeekWib: wib.dayOfWeekWib,
    hourWib: wib.hourWib,
    outcome,
    rawStatus,
    cancelReasonRaw: outcome === 'cancelled' ? String(o.notes_paket || '').trim() : '',
    cancelCategory: outcome === 'cancelled' ? categorizeCancelReason(o.notes_paket) : '',
    serviceTier,
    courierNormalized,
    isPreorder: false,
    buyerKey: normalizeBuyerKey('', o.no_telp_tujuan, o.nama_tujuan),
    city: loc.city,
    province: loc.province,
    totalQty,
    items,
    storeOrigin: storeOrigin || undefined,
    picStoreName: pic.name || undefined,
    picStoreKey: pic.key || undefined,
  };
}

function normalizeIgLiveRowToAnalytics(o: IGLiveOrder): AnalyticsOrderRecord | null {
  const createdMs = parseFlexibleTimestampMs(o.tanggal, o.updated_at);
  if (!createdMs) return null;

  const wib = getWibParts(createdMs);
  const rawStatus = String(o.status || 'siap_diproses').toLowerCase().trim();
  let outcome: AnalyticsOrderOutcome = 'active_open';
  if (rawStatus === 'batal') outcome = 'cancelled';
  else if (rawStatus === 'dikirim') outcome = 'completed';

  const rawItems = Array.isArray(o.items) ? o.items : [];
  const items: AnalyticsOrderItem[] = rawItems.map((it) => {
    const qty = Math.max(1, Number(it?.qty || 1));
    return {
      sku: String(it?.sku || '-').trim().toUpperCase(),
      nama_produk: String(it?.nama_produk || it?.sku || 'Produk').trim(),
      size: String(it?.size || '-').trim(),
      qty,
      item_type: 'sale',
    };
  });
  const totalQty = items.reduce((s, it) => s + it.qty, 0);
  const loc = normalizeCityLabel(o.kota_kabupaten, o.provinsi, o.alamat_lengkap);

  return {
    uid: `iglive:${o.id || o.no_pesanan}`,
    orderNo: String(o.no_pesanan || o.id || ''),
    channel: 'iglive',
    createdMs,
    dateKeyWib: wib.dateKeyWib,
    monthKeyWib: wib.monthKeyWib,
    yearWib: wib.yearWib,
    monthIndexWib: wib.monthIndexWib,
    dayOfWeekWib: wib.dayOfWeekWib,
    hourWib: wib.hourWib,
    outcome,
    rawStatus,
    cancelReasonRaw: String(o.alasan_batal || '').trim(),
    cancelCategory: outcome === 'cancelled' ? categorizeCancelReason(o.alasan_batal) : '',
    serviceTier: classifyShippingServiceTier(o.layanan, '', o.ekspedisi),
    courierNormalized: normalizeCourierBrand(o.ekspedisi, o.layanan),
    isPreorder: false,
    buyerKey: normalizeBuyerKey(o.username_ig, o.no_telp, o.nama_pembeli),
    city: loc.city,
    province: loc.province,
    totalQty,
    items,
  };
}

// ── SWR Cache & Progressive Window Loader (Zero-Tolerance Egress) ─────────────

const ANALYTICS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 menit
const ONLINE_PAGE_SIZE = 1000;
const ONLINE_MAX_PAGES_RECENT = 25; // maks 25.000 baris untuk jendela tanggal aktif (fallback)
const ONLINE_MAX_PAGES_FULL = 150; // maks 150.000 baris untuk YoY multi-tahun (fallback)
const ONLINE_MAX_PAGES_DELTA = 40; // maks 40.000 baris delta sejak snapshot terakhir

export interface OrderAnalyticsSnapshotMeta {
  id: string;
  version_tag: string;
  reference_date: string;
  generated_at: string;
  generated_by: string;
  core_path: string;
  core_bytes: number;
  summary_json?: {
    online_rows?: number;
    max_updated_at?: string;
    raw_bytes?: number;
    compressed_bytes?: number;
    [k: string]: any;
  };
  updated_at?: string;
}

interface CachedOrderAnalyticsSnapshotIdb {
  versionTag: string;
  meta: OrderAnalyticsSnapshotMeta;
  snapshot: CompactOrderAnalyticsSnapshotV1;
  savedAt: number;
}

let memOnlineSnapshot: {
  versionTag: string;
  meta: OrderAnalyticsSnapshotMeta;
  maxOnlineUpdatedAt: string;
  records: AnalyticsOrderRecord[];
} | null = null;

export async function fetchOrderAnalyticsSnapshotMeta(): Promise<OrderAnalyticsSnapshotMeta | null> {
  const { url, key } = getAnalyticsSupabaseConfig();
  const endpoint =
    `${url}/rest/v1/analytics_snapshots` +
    `?select=id,version_tag,reference_date,generated_at,generated_by,core_path,core_bytes,summary_json,updated_at` +
    `&id=eq.${encodeURIComponent(ORDER_ANALYTICS_SNAPSHOT_ID)}&limit=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(endpoint, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as OrderAnalyticsSnapshotMeta[];
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOnlineOrdersLatestUpdatedAt(): Promise<string> {
  try {
    const rows = await fulfilmentSupabaseFetch<Array<{ updated_at?: string }>>(
      'online_orders',
      'GET',
      null,
      'select=updated_at&order=updated_at.desc&limit=1'
    );
    return Array.isArray(rows) && rows[0]?.updated_at ? String(rows[0].updated_at) : '';
  } catch {
    return '';
  }
}

export async function fetchOnlineOrdersDeltaSince(
  sinceUpdatedAt: string,
  marketplaces: OnlineMarketplace[]
): Promise<{ rows: any[]; maxUpdatedAt: string; truncated: boolean }> {
  if (!sinceUpdatedAt || marketplaces.length === 0) {
    return { rows: [], maxUpdatedAt: sinceUpdatedAt, truncated: false };
  }
  const mpFilter =
    marketplaces.length === 1
      ? `marketplace=eq.${encodeURIComponent(marketplaces[0])}`
      : `marketplace=in.(${marketplaces.map((m) => encodeURIComponent(m)).join(',')})`;
  // Wajib encodeURIComponent karena timestamp berisi '+' (mis. +07:00)
  const deltaFilter = `&updated_at=gt.${encodeURIComponent(sinceUpdatedAt)}`;
  const res = await fetchOnlineMarketplacePaged(
    `${mpFilter}${deltaFilter}`,
    ONLINE_MAX_PAGES_DELTA
  );
  let maxUpdatedAt = sinceUpdatedAt;
  const maxMs = Date.parse(sinceUpdatedAt) || 0;
  let bestMs = maxMs;
  for (const r of res.rows) {
    const u = String(r?.updated_at || '');
    const uMs = Date.parse(u);
    if (u && !Number.isNaN(uMs) && uMs > bestMs) {
      bestMs = uMs;
      maxUpdatedAt = u;
    }
  }
  return { rows: res.rows, maxUpdatedAt, truncated: res.truncated };
}

export async function loadOrderAnalyticsSnapshotFromCacheOrStorage(
  meta: OrderAnalyticsSnapshotMeta
): Promise<{
  records: AnalyticsOrderRecord[];
  maxOnlineUpdatedAt: string;
  compressedBytes: number;
}> {
  if (memOnlineSnapshot && memOnlineSnapshot.versionTag === meta.version_tag) {
    return {
      records: memOnlineSnapshot.records,
      maxOnlineUpdatedAt: memOnlineSnapshot.maxOnlineUpdatedAt,
      compressedBytes: meta.core_bytes || meta.summary_json?.compressed_bytes || 0,
    };
  }

  const idb = await getLocalDbMeta<CachedOrderAnalyticsSnapshotIdb>(
    IDB_ORDER_ANALYTICS_SNAPSHOT_KEY
  ).catch(() => null);
  if (idb && idb.versionTag === meta.version_tag && idb.snapshot?.schemaVersion === 1) {
    const decoded = decodeCompactSnapshotToRecords(idb.snapshot) as AnalyticsOrderRecord[];
    const maxUpd = idb.snapshot.maxOnlineUpdatedAt || meta.summary_json?.max_updated_at || '';
    memOnlineSnapshot = {
      versionTag: meta.version_tag,
      meta,
      maxOnlineUpdatedAt: maxUpd,
      records: decoded,
    };
    return {
      records: decoded,
      maxOnlineUpdatedAt: maxUpd,
      compressedBytes: meta.core_bytes || meta.summary_json?.compressed_bytes || 0,
    };
  }

  const path = meta.core_path || ORDER_ANALYTICS_SNAPSHOT_PATH;
  const snapshot = await downloadJsonFromAnalyticsStorage<CompactOrderAnalyticsSnapshotV1>(
    path,
    meta.version_tag
  );
  if (!snapshot || snapshot.schemaVersion !== 1 || !Array.isArray(snapshot.orders)) {
    throw new Error('Format snapshot analisa pesanan tidak valid.');
  }

  const decoded = decodeCompactSnapshotToRecords(snapshot) as AnalyticsOrderRecord[];
  const maxUpd = snapshot.maxOnlineUpdatedAt || meta.summary_json?.max_updated_at || '';
  memOnlineSnapshot = {
    versionTag: meta.version_tag,
    meta,
    maxOnlineUpdatedAt: maxUpd,
    records: decoded,
  };
  setLocalDbMeta(IDB_ORDER_ANALYTICS_SNAPSHOT_KEY, {
    versionTag: meta.version_tag,
    meta,
    snapshot,
    savedAt: Date.now(),
  } as CachedOrderAnalyticsSnapshotIdb).catch(() => {});

  return {
    records: decoded,
    maxOnlineUpdatedAt: maxUpd,
    compressedBytes: meta.core_bytes || meta.summary_json?.compressed_bytes || 0,
  };
}

/**
 * Meng-compact seluruh record online (termasuk delta terbaru) menjadi `.json.gz`
 * lalu mengunggah ke Supabase C Storage dan memperbarui watermark `order_analytics_latest`.
 */
export async function rebuildAndUploadOrderAnalyticsSnapshot(params: {
  records: AnalyticsOrderRecord[];
  maxOnlineUpdatedAt: string;
  actorName?: string;
}): Promise<OrderAnalyticsSnapshotMeta> {
  const { records, maxOnlineUpdatedAt, actorName = 'Admin' } = params;
  const onlineOnly = records.filter(
    (r) =>
      r.channel === 'shopee' ||
      r.channel === 'tiktok' ||
      r.channel === 'website' ||
      r.channel === 'woocommerce'
  );
  const generatedAt = new Date().toISOString();
  const compact = encodeOnlineRecordsToCompactSnapshot(
    onlineOnly,
    maxOnlineUpdatedAt || generatedAt,
    generatedAt
  );
  const { blob, rawBytes, compressedBytes, isGzip } = await compressJsonToGzipBlob(compact);
  await uploadBlobToAnalyticsStorage(ORDER_ANALYTICS_SNAPSHOT_PATH, blob, isGzip);

  const versionTag = `oa-${Date.now()}`;
  const todayWib = getTodayWibDateKey();
  const metaRow: OrderAnalyticsSnapshotMeta = {
    id: ORDER_ANALYTICS_SNAPSHOT_ID,
    version_tag: versionTag,
    reference_date: todayWib,
    generated_at: generatedAt,
    generated_by: actorName,
    core_path: ORDER_ANALYTICS_SNAPSHOT_PATH,
    core_bytes: compressedBytes,
    summary_json: {
      online_rows: compact.onlineRowCount,
      max_updated_at: compact.maxOnlineUpdatedAt,
      raw_bytes: rawBytes,
      compressed_bytes: compressedBytes,
      is_gzip: isGzip,
    },
    updated_at: generatedAt,
  };

  const { url, key } = getAnalyticsSupabaseConfig();
  const res = await fetch(
    `${url}/rest/v1/analytics_snapshots?on_conflict=id`,
    {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal,resolution=merge-duplicates',
      },
      body: JSON.stringify({
        id: metaRow.id,
        version_tag: metaRow.version_tag,
        reference_date: metaRow.reference_date,
        generated_at: metaRow.generated_at,
        generated_by: metaRow.generated_by,
        core_path: metaRow.core_path,
        heavy_path: '',
        history_path: '',
        core_bytes: metaRow.core_bytes,
        heavy_bytes: 0,
        history_bytes: 0,
        summary_json: metaRow.summary_json,
        updated_at: metaRow.updated_at,
      }),
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Gagal memperbarui watermark snapshot analisa (${res.status}): ${txt}`);
  }

  memOnlineSnapshot = {
    versionTag,
    meta: metaRow,
    maxOnlineUpdatedAt: compact.maxOnlineUpdatedAt,
    records: onlineOnly,
  };
  await setLocalDbMeta(IDB_ORDER_ANALYTICS_SNAPSHOT_KEY, {
    versionTag,
    meta: metaRow,
    snapshot: compact,
    savedAt: Date.now(),
  } as CachedOrderAnalyticsSnapshotIdb).catch(() => {});
  invalidateOrderAnalyticsCache();

  return metaRow;
}

interface AnalyticsCacheEntry {
  key: string;
  channelSig: string;
  mode: 'recent_190d' | 'full_history';
  loadedStartKey: string;
  loadedEndKey: string;
  data: AnalyticsDatasetResult;
  expiresAt: number;
}

const analyticsMemoryCache = new Map<string, AnalyticsCacheEntry>();
const analyticsInflight = new Map<string, Promise<AnalyticsDatasetResult>>();

export function invalidateOrderAnalyticsCache(): void {
  analyticsMemoryCache.clear();
}

export function doesFilterRequireFullHistory(filter: OrderAnalyticsFilter, nowMs = Date.now()): boolean {
  if (filter.preset === 'ytd' || filter.preset === 'all_yoy') return true;
  if (filter.preset === 'custom' && filter.customStartDate) {
    const startMs = dateKeyToWibStartMs(filter.customStartDate);
    if (startMs > 0 && nowMs - startMs > 170 * DAY_MS) return true;
  }
  return false;
}

/**
 * Hitung jendela tanggal [startKey..endKey] yang diperlukan untuk menarik data online_orders
 * termasuk periode pembanding sebelumnya (PoP).
 */
export function resolveFetchWindowForFilter(
  filter: OrderAnalyticsFilter,
  nowMs = Date.now()
): { startKey: string; endKey: string; isFullHistory: boolean } {
  if (doesFilterRequireFullHistory(filter, nowMs)) {
    return { startKey: '', endKey: '', isFullHistory: true };
  }
  const todayKey = getTodayWibDateKey(nowMs);
  const todayParts = getWibParts(nowMs);
  let startKey = shiftDateKey(todayKey, -29);
  let endKey = todayKey;

  if (filter.preset === '7d') {
    startKey = shiftDateKey(todayKey, -6);
  } else if (filter.preset === '30d') {
    startKey = shiftDateKey(todayKey, -29);
  } else if (filter.preset === '90d') {
    startKey = shiftDateKey(todayKey, -89);
  } else if (filter.preset === 'mtd') {
    startKey = `${todayParts.yearWib}-${String(todayParts.monthIndexWib + 1).padStart(2, '0')}-01`;
  } else if (filter.preset === 'custom') {
    if (filter.customStartDate) startKey = filter.customStartDate;
    if (filter.customEndDate) endKey = filter.customEndDate;
    if (startKey > endKey) {
      const tmp = startKey;
      startKey = endKey;
      endKey = tmp;
    }
  }

  const startMs = dateKeyToWibStartMs(startKey);
  const endMs = dateKeyToWibStartMs(endKey);
  const periodDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
  // Tambahkan periode pembanding sebelumnya + buffer 1 hari untuk batas timezone WIB/UTC
  const fetchStartKey = shiftDateKey(startKey, -(periodDays + 1));
  const fetchEndKey = shiftDateKey(endKey, 1);
  return { startKey: fetchStartKey, endKey: fetchEndKey, isFullHistory: false };
}

function buildMonthYearTokensInRange(startKey: string, endKey: string): string[] {
  const sm = startKey.match(/^(\d{4})-(\d{2})/);
  const em = endKey.match(/^(\d{4})-(\d{2})/);
  if (!sm || !em) return [];
  let y = Number(sm[1]);
  let m = Number(sm[2]);
  const endY = Number(em[1]);
  const endM = Number(em[2]);
  const tokens: string[] = [];
  let guard = 0;
  while ((y < endY || (y === endY && m <= endM)) && guard < 36) {
    tokens.push(`${String(m).padStart(2, '0')}/${y}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return tokens;
}

async function fetchOnlineMarketplacePaged(
  queryBase: string,
  maxPages: number
): Promise<{ rows: any[]; truncated: boolean }> {
  const rows: any[] = [];
  let truncated = false;

  for (let page = 0; page < maxPages; page++) {
    const offset = page * ONLINE_PAGE_SIZE;
    // Wajib urutkan by `id.asc` (Primary Key unik) agar PostgREST offset pagination tidak pernah duplikat/terlewat
    const query = `select=${ONLINE_ANALYTICS_SELECT}&${queryBase}&order=id.asc&limit=${ONLINE_PAGE_SIZE}&offset=${offset}`;
    const batch = await fulfilmentSupabaseFetch<any[]>('online_orders', 'GET', null, query);
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < ONLINE_PAGE_SIZE) break;
    if (page === maxPages - 1) truncated = true;
  }

  return { rows, truncated };
}

/**
 * Mengambil online_orders berdasarkan `order_created_at` (bukan `created_at` waktu impor!),
 * sehingga bulk-import arsip historis tidak pernah memotong lonjakan tanggal terbaru (mis. 12/12).
 */
async function fetchSlimOnlineOrdersForAnalytics(
  marketplaces: OnlineMarketplace[],
  mode: 'recent_190d' | 'full_history',
  startKey = '',
  endKey = ''
): Promise<{ rows: any[]; truncated: boolean }> {
  if (marketplaces.length === 0) return { rows: [], truncated: false };

  const maxPages = mode === 'full_history' ? ONLINE_MAX_PAGES_FULL : ONLINE_MAX_PAGES_RECENT;
  const isoMarketplaces = marketplaces.filter((m) => m !== 'tiktok');
  const needTiktok = marketplaces.includes('tiktok');

  if (mode === 'full_history' || !startKey || !endKey) {
    const mpFilter =
      marketplaces.length === 1
        ? `marketplace=eq.${encodeURIComponent(marketplaces[0])}`
        : `marketplace=in.(${marketplaces.map((m) => encodeURIComponent(m)).join(',')})`;
    return fetchOnlineMarketplacePaged(mpFilter, maxPages);
  }

  const endExclusiveKey = shiftDateKey(endKey, 1);
  const tasks: Array<Promise<{ rows: any[]; truncated: boolean }>> = [];

  if (isoMarketplaces.length > 0) {
    const mpFilter =
      isoMarketplaces.length === 1
        ? `marketplace=eq.${encodeURIComponent(isoMarketplaces[0])}`
        : `marketplace=in.(${isoMarketplaces.map((m) => encodeURIComponent(m)).join(',')})`;
    const dateFilter = `&order_created_at=gte.${encodeURIComponent(startKey)}&order_created_at=lt.${encodeURIComponent(endExclusiveKey)}`;
    tasks.push(fetchOnlineMarketplacePaged(`${mpFilter}${dateFilter}`, maxPages));
  }

  if (needTiktok) {
    // TikTok menyimpan order_created_at dalam format DD/MM/YYYY HH:mm:ss
    const monthTokens = buildMonthYearTokensInRange(startKey, endKey);
    const tiktokDateFilter =
      monthTokens.length > 0 && monthTokens.length <= 14
        ? `&or=(${monthTokens.map((t) => `order_created_at.like.*${encodeURIComponent(`/${t}`)}*`).join(',')})`
        : '';
    tasks.push(fetchOnlineMarketplacePaged(`marketplace=eq.tiktok${tiktokDateFilter}`, maxPages));
  }

  const settled = await Promise.all(tasks);
  const combined: any[] = [];
  let truncated = false;
  for (const res of settled) {
    combined.push(...res.rows);
    if (res.truncated) truncated = true;
  }
  return { rows: combined, truncated };
}

export async function fetchOrderAnalyticsDataset(params: {
  allowedChannels: AnalyticsChannel[];
  mode: 'recent_190d' | 'full_history';
  startKey?: string;
  endKey?: string;
  forceRefresh?: boolean;
  checkWatermark?: boolean;
}): Promise<AnalyticsDatasetResult> {
  const {
    allowedChannels,
    mode,
    startKey = '',
    endKey = '',
    forceRefresh = false,
    checkWatermark = false,
  } = params;
  const sortedChannels = [...allowedChannels].sort();
  const channelSig = sortedChannels.join(',');
  const effectiveStart = mode === 'full_history' ? '' : startKey;
  const effectiveEnd = mode === 'full_history' ? '' : endKey;
  const cacheKey = `${channelSig}::${mode}::${effectiveStart}..${effectiveEnd}`;
  const now = Date.now();

  let existingCached: AnalyticsDatasetResult | null = null;
  for (const entry of analyticsMemoryCache.values()) {
    if (entry.channelSig !== channelSig || entry.expiresAt <= now) continue;
    if (entry.mode === 'full_history') {
      existingCached = entry.data;
      break;
    }
    if (
      mode !== 'full_history' &&
      effectiveStart &&
      effectiveEnd &&
      entry.loadedStartKey &&
      entry.loadedEndKey &&
      entry.loadedStartKey <= effectiveStart &&
      entry.loadedEndKey >= effectiveEnd
    ) {
      existingCached = entry.data;
      break;
    }
  }

  if (!forceRefresh && !checkWatermark && existingCached) {
    return existingCached;
  }

  const inflightKey = checkWatermark ? `${cacheKey}::wm` : cacheKey;
  const pending = analyticsInflight.get(inflightKey);
  if (pending && !forceRefresh) return pending;

  const run = (async (): Promise<AnalyticsDatasetResult> => {
    const onlineMarketplaces: OnlineMarketplace[] = sortedChannels.filter(
      (c): c is 'shopee' | 'tiktok' | 'website' | 'woocommerce' =>
        c === 'shopee' || c === 'tiktok' || c === 'website' || c === 'woocommerce'
    );
    const needManual = sortedChannels.includes('manual') || sortedChannels.includes('alter');
    const needIgLive = sortedChannels.includes('iglive');
    const allowedSet = new Set<AnalyticsChannel>(sortedChannels);

    // 1. Jalur Utama: Snapshot Terkompresi Gzip (Supabase C) + Auto-Delta online_orders (Supabase B)
    let snapshotUsed = false;
    let onlineRecords: AnalyticsOrderRecord[] = [];
    let onlineRowsCount = 0;
    let duplicateRowsSkipped = 0;
    let truncatedOnlineCap = false;
    let snapshotVersionTag: string | undefined;
    let snapshotCompressedBytes: number | undefined;
    let snapshotMaxUpdatedAt: string | undefined;
    let latestOnlineUpdatedAt = '';
    let deltaRowsMerged = 0;

    if (onlineMarketplaces.length > 0) {
      const [snapMeta, liveMaxUpd] = await Promise.all([
        fetchOrderAnalyticsSnapshotMeta(),
        fetchOnlineOrdersLatestUpdatedAt(),
      ]);
      latestOnlineUpdatedAt = liveMaxUpd;

      // Watermark tidak berubah sama sekali -> langsung kembalikan cache (biaya ~350B, 0 flicker!)
      if (
        !forceRefresh &&
        checkWatermark &&
        existingCached &&
        existingCached.sourceMode === 'snapshot_delta' &&
        snapMeta?.version_tag &&
        existingCached.snapshotVersionTag === snapMeta.version_tag &&
        (!liveMaxUpd ||
          (existingCached.latestOnlineUpdatedAt || '') >= liveMaxUpd)
      ) {
        return existingCached;
      }

      if (snapMeta?.version_tag) {
        try {
          const loaded = await loadOrderAnalyticsSnapshotFromCacheOrStorage(snapMeta);
          snapshotVersionTag = snapMeta.version_tag;
          snapshotCompressedBytes = loaded.compressedBytes;
          snapshotMaxUpdatedAt = loaded.maxOnlineUpdatedAt;

          const onlineMap = new Map<string, AnalyticsOrderRecord>();
          for (const rec of loaded.records) {
            if (!allowedSet.has(rec.channel)) continue;
            const k = `${rec.channel}:${rec.orderNo}`;
            if (rec.orderNo) onlineMap.set(k, rec);
          }

          const baseMs = Date.parse(loaded.maxOnlineUpdatedAt || '') || 0;
          const liveMs = Date.parse(liveMaxUpd || '') || 0;
          const needDelta =
            Boolean(liveMaxUpd) &&
            Boolean(loaded.maxOnlineUpdatedAt) &&
            liveMs > baseMs;

          if (needDelta) {
            const deltaRes = await fetchOnlineOrdersDeltaSince(
              loaded.maxOnlineUpdatedAt,
              onlineMarketplaces
            );
            if (deltaRes.truncated) truncatedOnlineCap = true;
            if (deltaRes.maxUpdatedAt) latestOnlineUpdatedAt = deltaRes.maxUpdatedAt;
            for (const row of deltaRes.rows) {
              const rec = normalizeOnlineRowToAnalytics(row);
              if (!rec || !allowedSet.has(rec.channel)) continue;
              const k = `${rec.channel}:${rec.orderNo}`;
              if (rec.orderNo) onlineMap.set(k, rec);
              deltaRowsMerged += 1;
            }
          } else if (!latestOnlineUpdatedAt) {
            latestOnlineUpdatedAt = loaded.maxOnlineUpdatedAt;
          }

          onlineRecords = Array.from(onlineMap.values());
          onlineRowsCount = onlineRecords.length;
          snapshotUsed = true;
        } catch (err) {
          console.warn(
            '[OrderAnalytics] Snapshot terkompresi gagal dimuat, fallback ke query langsung:',
            err
          );
        }
      }
    }

    const [fallbackOnlineRes, manualRows, igLiveRows] = await Promise.all([
      onlineMarketplaces.length > 0 && !snapshotUsed
        ? fetchSlimOnlineOrdersForAnalytics(
            onlineMarketplaces,
            mode,
            effectiveStart,
            effectiveEnd
          ).catch((err) => {
            console.warn('[OrderAnalytics] Gagal memuat online_orders:', err);
            return { rows: [] as any[], truncated: false };
          })
        : Promise.resolve(null),
      needManual
        ? fetchManualShipments(forceRefresh).catch((err) => {
            console.warn('[OrderAnalytics] Gagal memuat manual_shipment:', err);
            return [] as ManualShipmentOrder[];
          })
        : Promise.resolve([] as ManualShipmentOrder[]),
      needIgLive
        ? fetchIgLiveOrdersFromSupabase(forceRefresh).catch((err) => {
            console.warn('[OrderAnalytics] Gagal memuat ig_live_orders:', err);
            return [] as IGLiveOrder[];
          })
        : Promise.resolve([] as IGLiveOrder[]),
    ]);

    const records: AnalyticsOrderRecord[] = [];
    const seenOrderKeys = new Set<string>();

    if (snapshotUsed) {
      for (const rec of onlineRecords) {
        const dedupKey = `${rec.channel}:${rec.orderNo}`;
        if (rec.orderNo && seenOrderKeys.has(dedupKey)) {
          duplicateRowsSkipped += 1;
          continue;
        }
        if (rec.orderNo) seenOrderKeys.add(dedupKey);
        records.push(rec);
      }
    } else if (fallbackOnlineRes) {
      onlineRowsCount = fallbackOnlineRes.rows.length;
      if (fallbackOnlineRes.truncated) truncatedOnlineCap = true;
      for (const row of fallbackOnlineRes.rows) {
        const rec = normalizeOnlineRowToAnalytics(row);
        if (!rec || !allowedSet.has(rec.channel)) continue;
        const dedupKey = `${rec.channel}:${rec.orderNo}`;
        if (rec.orderNo && seenOrderKeys.has(dedupKey)) {
          duplicateRowsSkipped += 1;
          continue;
        }
        if (rec.orderNo) seenOrderKeys.add(dedupKey);
        records.push(rec);
      }
    }

    for (const o of manualRows) {
      const rec = normalizeManualRowToAnalytics(o);
      if (!rec || !allowedSet.has(rec.channel)) continue;
      const dedupKey = `${rec.channel}:${rec.orderNo}`;
      if (rec.orderNo && seenOrderKeys.has(dedupKey)) {
        duplicateRowsSkipped += 1;
        continue;
      }
      if (rec.orderNo) seenOrderKeys.add(dedupKey);
      records.push(rec);
    }

    for (const o of igLiveRows) {
      const rec = normalizeIgLiveRowToAnalytics(o);
      if (!rec || !allowedSet.has(rec.channel)) continue;
      const dedupKey = `${rec.channel}:${rec.orderNo}`;
      if (rec.orderNo && seenOrderKeys.has(dedupKey)) {
        duplicateRowsSkipped += 1;
        continue;
      }
      if (rec.orderNo) seenOrderKeys.add(dedupKey);
      records.push(rec);
    }

    const effectiveMode: 'recent_190d' | 'full_history' = snapshotUsed
      ? 'full_history'
      : mode;

    const result: AnalyticsDatasetResult = {
      records,
      loadedMode: effectiveMode,
      loadedStartKey: snapshotUsed ? '' : effectiveStart,
      loadedEndKey: snapshotUsed ? '' : effectiveEnd,
      fetchedAt: Date.now(),
      onlineRowsCount,
      manualRowsCount: manualRows.length,
      igLiveRowsCount: igLiveRows.length,
      duplicateRowsSkipped,
      truncatedOnlineCap,
      sourceMode: snapshotUsed ? 'snapshot_delta' : 'direct_query',
      snapshotVersionTag,
      snapshotCompressedBytes,
      snapshotMaxUpdatedAt,
      deltaRowsMerged,
      latestOnlineUpdatedAt,
    };

    const storeKey = snapshotUsed ? `${channelSig}::full_history::..` : cacheKey;
    analyticsMemoryCache.set(storeKey, {
      key: storeKey,
      channelSig,
      mode: effectiveMode,
      loadedStartKey: snapshotUsed ? '' : effectiveStart,
      loadedEndKey: snapshotUsed ? '' : effectiveEnd,
      data: result,
      expiresAt: Date.now() + ANALYTICS_CACHE_TTL_MS,
    });
    return result;
  })();

  analyticsInflight.set(inflightKey, run);
  try {
    return await run;
  } finally {
    analyticsInflight.delete(inflightKey);
  }
}

// ── Pure O(N) Analytics Computation Engine ────────────────────────────────────

function computeDelta(current: number, previous: number): AnalyticsDeltaMetric {
  if (previous <= 0) {
    return { current, previous, deltaPct: current > 0 ? null : 0 };
  }
  return {
    current,
    previous,
    deltaPct: ((current - previous) / previous) * 100,
  };
}

function resolveDateRange(
  filter: OrderAnalyticsFilter,
  records: AnalyticsOrderRecord[],
  nowMs = Date.now()
): {
  startKey: string;
  endKey: string;
  prevStartKey: string;
  prevEndKey: string;
  periodDays: number;
} {
  const todayKey = getTodayWibDateKey(nowMs);
  const todayParts = getWibParts(nowMs);
  let startKey = shiftDateKey(todayKey, -29);
  let endKey = todayKey;

  if (filter.preset === '7d') {
    startKey = shiftDateKey(todayKey, -6);
  } else if (filter.preset === '30d') {
    startKey = shiftDateKey(todayKey, -29);
  } else if (filter.preset === '90d') {
    startKey = shiftDateKey(todayKey, -89);
  } else if (filter.preset === 'mtd') {
    startKey = `${todayParts.yearWib}-${String(todayParts.monthIndexWib + 1).padStart(2, '0')}-01`;
  } else if (filter.preset === 'ytd') {
    startKey = `${todayParts.yearWib}-01-01`;
  } else if (filter.preset === 'all_yoy') {
    let minKey = todayKey;
    for (const r of records) {
      if (r.dateKeyWib && r.dateKeyWib < minKey) minKey = r.dateKeyWib;
    }
    startKey = minKey;
  } else if (filter.preset === 'custom') {
    if (filter.customStartDate) startKey = filter.customStartDate;
    if (filter.customEndDate) endKey = filter.customEndDate;
    if (startKey > endKey) {
      const tmp = startKey;
      startKey = endKey;
      endKey = tmp;
    }
  }

  const startMs = dateKeyToWibStartMs(startKey);
  const endMs = dateKeyToWibStartMs(endKey);
  const periodDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
  const prevEndKey = shiftDateKey(startKey, -1);
  const prevStartKey = shiftDateKey(prevEndKey, -(periodDays - 1));

  return { startKey, endKey, prevStartKey, prevEndKey, periodDays };
}

function getWeekStartDateKey(dateKey: string): string {
  const ms = dateKeyToWibStartMs(dateKey);
  const parts = getWibParts(ms);
  return shiftDateKey(dateKey, -parts.dayOfWeekWib);
}

function formatShortDateId(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return `${Number(m[3])} ${MONTH_LABELS_ID[Number(m[2]) - 1] || m[2]}`;
}

function formatMonthLabelId(monthKey: string): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  return `${MONTH_LABELS_ID[Number(m[2]) - 1] || m[2]} ${m[1]}`;
}

function getLastDayOfMonthDateKey(monthKey: string): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return `${monthKey}-31`;
  const year = Number(m[1]);
  const month = Number(m[2]); // 1..12
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${monthKey}-${String(lastDay).padStart(2, '0')}`;
}

function diffDaysInclusive(startKey: string, endKey: string): number {
  const sMs = dateKeyToWibStartMs(startKey);
  const eMs = dateKeyToWibStartMs(endKey);
  if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs < sMs) return 0;
  return Math.round((eMs - sMs) / DAY_MS) + 1;
}

function computeBucketPartialMeta(
  r: AnalyticsOrderRecord,
  granularity: AnalyticsGranularity,
  rangeStartKey: string,
  rangeEndKey: string,
  todayKey: string,
  todayParts: { yearWib: number; monthIndexWib: number }
): {
  key: string;
  label: string;
  shortLabel: string;
  startDate: string;
  endDate: string;
  isPartial: boolean;
  partialNote?: string;
} {
  if (granularity === 'weekly') {
    const ws = getWeekStartDateKey(r.dateKeyWib);
    const we = shiftDateKey(ws, 6);
    const maxEnd = rangeEndKey < todayKey ? rangeEndKey : todayKey;
    const isPartial = (todayKey >= ws && todayKey <= we) || ws < rangeStartKey || we > rangeEndKey;
    let partialNote: string | undefined;
    if (isPartial) {
      const effectiveStart = ws < rangeStartKey ? rangeStartKey : ws;
      const effectiveEnd = we > maxEnd ? maxEnd : we;
      const covered = Math.max(1, diffDaysInclusive(effectiveStart, effectiveEnd));
      partialNote =
        effectiveStart === effectiveEnd
          ? `${formatShortDateId(effectiveStart)} (${covered}/7 hr)`
          : `${formatShortDateId(effectiveStart)} – ${formatShortDateId(effectiveEnd)} (${covered}/7 hr)`;
    }
    return {
      key: ws,
      label: `${formatShortDateId(ws)} – ${formatShortDateId(we)}`,
      shortLabel: formatShortDateId(ws),
      startDate: ws,
      endDate: we,
      isPartial,
      partialNote,
    };
  }

  if (granularity === 'monthly') {
    const ms = `${r.monthKeyWib}-01`;
    const me = getLastDayOfMonthDateKey(r.monthKeyWib);
    const maxEnd = rangeEndKey < todayKey ? rangeEndKey : todayKey;
    const isCurrentMonth = r.yearWib === todayParts.yearWib && r.monthIndexWib === todayParts.monthIndexWib;
    const isPartial = isCurrentMonth || ms < rangeStartKey || me > rangeEndKey;
    let partialNote: string | undefined;
    if (isPartial) {
      const fullDays = Math.max(1, diffDaysInclusive(ms, me));
      const effectiveStart = ms < rangeStartKey ? rangeStartKey : ms;
      const effectiveEnd = me > maxEnd ? maxEnd : me;
      const covered = Math.max(1, diffDaysInclusive(effectiveStart, effectiveEnd));
      partialNote =
        effectiveStart === effectiveEnd
          ? `${formatShortDateId(effectiveStart)} (${covered}/${fullDays} hr)`
          : `${formatShortDateId(effectiveStart)} – ${formatShortDateId(effectiveEnd)} (${covered}/${fullDays} hr)`;
    }
    return {
      key: r.monthKeyWib,
      label: formatMonthLabelId(r.monthKeyWib),
      shortLabel: `${MONTH_LABELS_ID[r.monthIndexWib]} '${String(r.yearWib).slice(2)}`,
      startDate: ms,
      endDate: me,
      isPartial,
      partialNote,
    };
  }

  const isPartial = r.dateKeyWib === todayKey;
  return {
    key: r.dateKeyWib,
    label: formatShortDateId(r.dateKeyWib),
    shortLabel: r.dateKeyWib.slice(8) + '/' + r.dateKeyWib.slice(5, 7),
    startDate: r.dateKeyWib,
    endDate: r.dateKeyWib,
    isPartial,
    partialNote: isPartial ? 'Hari berjalan' : undefined,
  };
}

function attachPrevYearTrendComparison(
  trendSeries: TrendBucketPoint[],
  scopedRecords: AnalyticsOrderRecord[],
  granularity: AnalyticsGranularity
): void {
  if (trendSeries.length === 0 || scopedRecords.length === 0) return;

  const dailyTotals = new Map<string, { total: number; net: number; qty: number }>();
  for (const r of scopedRecords) {
    let acc = dailyTotals.get(r.dateKeyWib);
    if (!acc) {
      acc = { total: 0, net: 0, qty: 0 };
      dailyTotals.set(r.dateKeyWib, acc);
    }
    acc.total += 1;
    if (r.outcome !== 'cancelled' && r.outcome !== 'returned') {
      acc.net += 1;
      acc.qty += r.totalQty;
    }
  }

  const toPrevYearKey = (ymd: string): string => {
    const y = Number(ymd.slice(0, 4));
    if (!Number.isFinite(y) || y <= 2000) return '';
    const md = ymd.slice(4); // -MM-DD
    return `${y - 1}${md}`;
  };

  for (const pt of trendSeries) {
    if (granularity === 'monthly') {
      const y = Number(pt.key.slice(0, 4));
      const mm = pt.key.slice(5, 7);
      const prevPrefix = `${y - 1}-${mm}-`;
      let total = 0;
      let net = 0;
      let qty = 0;
      for (const [dk, acc] of dailyTotals.entries()) {
        if (dk.startsWith(prevPrefix)) {
          total += acc.total;
          net += acc.net;
          qty += acc.qty;
        }
      }
      pt.prevYearTotalOrders = total;
      pt.prevYearNetOrders = net;
      pt.prevYearNetQty = qty;
      pt.prevYearLabel = `${MONTH_LABELS_ID[Math.max(0, Number(mm) - 1)] || mm} ${y - 1}`;
    } else {
      const pStart = toPrevYearKey(pt.startDate);
      const pEnd = toPrevYearKey(pt.endDate);
      if (!pStart || !pEnd) continue;
      let total = 0;
      let net = 0;
      let qty = 0;
      if (pStart === pEnd) {
        const acc = dailyTotals.get(pStart);
        if (acc) {
          total = acc.total;
          net = acc.net;
          qty = acc.qty;
        }
      } else {
        let cursor = pStart;
        for (let guard = 0; guard < 40 && cursor <= pEnd; guard++) {
          const acc = dailyTotals.get(cursor);
          if (acc) {
            total += acc.total;
            net += acc.net;
            qty += acc.qty;
          }
          cursor = shiftDateKey(cursor, 1);
        }
      }
      pt.prevYearTotalOrders = total;
      pt.prevYearNetOrders = net;
      pt.prevYearNetQty = qty;
      pt.prevYearLabel =
        pStart === pEnd
          ? `${formatShortDateId(pStart)} ${pStart.slice(0, 4)}`
          : `${formatShortDateId(pStart)} – ${formatShortDateId(pEnd)} ${pEnd.slice(0, 4)}`;
    }
  }
}

export function computeOrderAnalytics(
  allRecords: AnalyticsOrderRecord[],
  filter: OrderAnalyticsFilter,
  productCatalog: ProductItem[],
  nowMs = Date.now()
): OrderAnalyticsResult {
  const catalogMap = buildProductLookupMap(productCatalog);
  const channelSet = new Set<AnalyticsChannel>(filter.channels);
  const tierSet = new Set<ShippingServiceTierKey>(filter.serviceTiers);
  const storeSet = new Set<string>(filter.storeOrigins || []);
  const todayKey = getTodayWibDateKey(nowMs);
  const todayParts = getWibParts(nowMs);

  // Filter berdasarkan kanal, tier layanan, & store asal (digunakan untuk YoY lintas tahun & range)
  const scopedRecords = allRecords.filter(
    (r) =>
      (channelSet.size === 0 || channelSet.has(r.channel)) &&
      (tierSet.size === 0 || tierSet.has(r.serviceTier)) &&
      (storeSet.size === 0 || Boolean(r.storeOrigin && storeSet.has(r.storeOrigin)))
  );

  const range = resolveDateRange(filter, scopedRecords, nowMs);

  // Split ke periode aktif vs periode pembanding sebelumnya
  const currentRecords: AnalyticsOrderRecord[] = [];
  const prevRecords: AnalyticsOrderRecord[] = [];

  for (const r of scopedRecords) {
    if (r.dateKeyWib >= range.startKey && r.dateKeyWib <= range.endKey) {
      currentRecords.push(r);
    } else if (r.dateKeyWib >= range.prevStartKey && r.dateKeyWib <= range.prevEndKey) {
      prevRecords.push(r);
    }
  }

  // ── 1. KPI Summary ──────────────────────────────────────────────────────────
  const summarize = (list: AnalyticsOrderRecord[]) => {
    let totalOrders = 0;
    let netOrders = 0;
    let completedOrders = 0;
    let activeOpenOrders = 0;
    let cancelledOrders = 0;
    let returnedOrders = 0;
    let totalQty = 0;
    let netQty = 0;
    let instantSamedayOrders = 0;
    let multiItemNetOrders = 0;
    let preorderOrders = 0;
    const buyerCounts = new Map<string, number>();

    for (const r of list) {
      totalOrders += 1;
      totalQty += r.totalQty;
      if (r.isPreorder) preorderOrders += 1;
      if (r.serviceTier === 'instant' || r.serviceTier === 'sameday') {
        instantSamedayOrders += 1;
      }

      if (r.outcome === 'cancelled') {
        cancelledOrders += 1;
      } else if (r.outcome === 'returned') {
        returnedOrders += 1;
      } else {
        netOrders += 1;
        netQty += r.totalQty;
        if (r.totalQty >= 2) multiItemNetOrders += 1;
        if (r.outcome === 'completed') completedOrders += 1;
        else activeOpenOrders += 1;
        if (r.buyerKey) {
          buyerCounts.set(r.buyerKey, (buyerCounts.get(r.buyerKey) || 0) + 1);
        }
      }
    }

    let repeatBuyers = 0;
    for (const c of buyerCounts.values()) {
      if (c >= 2) repeatBuyers += 1;
    }

    return {
      totalOrders,
      netOrders,
      completedOrders,
      activeOpenOrders,
      cancelledOrders,
      returnedOrders,
      totalQty,
      netQty,
      instantSamedayOrders,
      multiItemNetOrders,
      preorderOrders,
      uniqueBuyers: buyerCounts.size,
      repeatBuyers,
    };
  };

  const cur = summarize(currentRecords);
  const prev = summarize(prevRecords);

  const kpi: AnalyticsKpiSummary = {
    totalOrders: computeDelta(cur.totalOrders, prev.totalOrders),
    netOrders: computeDelta(cur.netOrders, prev.netOrders),
    completedOrders: computeDelta(cur.completedOrders, prev.completedOrders),
    activeOpenOrders: cur.activeOpenOrders,
    cancelledOrders: computeDelta(cur.cancelledOrders, prev.cancelledOrders),
    returnedOrders: computeDelta(cur.returnedOrders, prev.returnedOrders),
    totalQty: computeDelta(cur.totalQty, prev.totalQty),
    netQty: computeDelta(cur.netQty, prev.netQty),
    avgDailyOrders: cur.totalOrders / Math.max(1, range.periodDays),
    avgDailyNetQty: cur.netQty / Math.max(1, range.periodDays),
    cancelRatePct: cur.totalOrders > 0 ? (cur.cancelledOrders / cur.totalOrders) * 100 : 0,
    prevCancelRatePct: prev.totalOrders > 0 ? (prev.cancelledOrders / prev.totalOrders) * 100 : 0,
    returnRatePct: cur.totalOrders > 0 ? (cur.returnedOrders / cur.totalOrders) * 100 : 0,
    fulfilmentCompletionPct: cur.netOrders > 0 ? (cur.completedOrders / cur.netOrders) * 100 : 0,
    instantSamedaySharePct:
      cur.totalOrders > 0 ? (cur.instantSamedayOrders / cur.totalOrders) * 100 : 0,
    upt: cur.netOrders > 0 ? cur.netQty / cur.netOrders : 0,
    multiItemOrderPct: cur.netOrders > 0 ? (cur.multiItemNetOrders / cur.netOrders) * 100 : 0,
    preorderSharePct: cur.totalOrders > 0 ? (cur.preorderOrders / cur.totalOrders) * 100 : 0,
    uniqueBuyers: cur.uniqueBuyers,
    repeatBuyerPct: cur.uniqueBuyers > 0 ? (cur.repeatBuyers / cur.uniqueBuyers) * 100 : 0,
    periodStartKey: range.startKey,
    periodEndKey: range.endKey,
    prevStartKey: range.prevStartKey,
    prevEndKey: range.prevEndKey,
    periodDays: range.periodDays,
  };

  // ── 2. Trend Series (Harian / Mingguan / Bulanan) ───────────────────────────
  const bucketMap = new Map<string, TrendBucketPoint>();

  if (filter.granularity === 'daily' && range.periodDays <= 185) {
    for (let d = 0; d < range.periodDays; d++) {
      const key = shiftDateKey(range.startKey, d);
      bucketMap.set(key, {
        key,
        label: formatShortDateId(key),
        shortLabel: key.slice(8) + '/' + key.slice(5, 7),
        startDate: key,
        endDate: key,
        totalOrders: 0,
        netOrders: 0,
        cancelledOrders: 0,
        returnedOrders: 0,
        netQty: 0,
        instantSamedayOrders: 0,
        movingAvg7Orders: null,
        isPartial: key === todayKey,
      });
    }
  }

  for (const r of currentRecords) {
    const meta = computeBucketPartialMeta(
      r,
      filter.granularity,
      range.startKey,
      range.endKey,
      todayKey,
      todayParts
    );

    let b = bucketMap.get(meta.key);
    if (!b) {
      b = {
        key: meta.key,
        label: meta.label,
        shortLabel: meta.shortLabel,
        startDate: meta.startDate,
        endDate: meta.endDate,
        totalOrders: 0,
        netOrders: 0,
        cancelledOrders: 0,
        returnedOrders: 0,
        netQty: 0,
        instantSamedayOrders: 0,
        movingAvg7Orders: null,
        isPartial: meta.isPartial,
        partialNote: meta.partialNote,
      };
      bucketMap.set(meta.key, b);
    }

    b.totalOrders += 1;
    if (!b.byChannel) b.byChannel = {};
    let chAcc = b.byChannel[r.channel];
    if (!chAcc) {
      chAcc = {
        totalOrders: 0,
        netOrders: 0,
        cancelledOrders: 0,
        returnedOrders: 0,
        netQty: 0,
        instantSamedayOrders: 0,
      };
      b.byChannel[r.channel] = chAcc;
    }
    chAcc.totalOrders += 1;
    if (r.serviceTier === 'instant' || r.serviceTier === 'sameday') {
      b.instantSamedayOrders += 1;
      chAcc.instantSamedayOrders += 1;
    }
    if (r.outcome === 'cancelled') {
      b.cancelledOrders += 1;
      chAcc.cancelledOrders += 1;
    } else if (r.outcome === 'returned') {
      b.returnedOrders += 1;
      chAcc.returnedOrders += 1;
    } else {
      b.netOrders += 1;
      b.netQty += r.totalQty;
      chAcc.netOrders += 1;
      chAcc.netQty += r.totalQty;
    }
  }

  const trendSeries = Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  if (filter.granularity === 'daily' && trendSeries.length >= 3) {
    for (let i = 0; i < trendSeries.length; i++) {
      const winStart = Math.max(0, i - 6);
      let sum = 0;
      const count = i - winStart + 1;
      for (let j = winStart; j <= i; j++) {
        sum += filter.includeCancelledInTrend
          ? trendSeries[j].totalOrders
          : trendSeries[j].netOrders;
      }
      trendSeries[i].movingAvg7Orders = sum / count;
    }
  }

  // Lampirkan pembanding tahun sebelumnya (YoY) untuk Harian, Mingguan, dan Bulanan (0 byte egress tambahan)
  attachPrevYearTrendComparison(trendSeries, scopedRecords, filter.granularity);

  // ── 3. Year-over-Year (YoY) Multi-Year Matrix ───────────────────────────────
  const yearSet = new Set<number>();
  const yearMonthAcc = new Map<
    string,
    { total: number; net: number; cancelled: number; returned: number; qty: number }
  >();
  const yearYtdSameDayAcc = new Map<number, number>();
  const todayMmDd = todayKey.slice(5); // MM-DD

  for (const r of scopedRecords) {
    yearSet.add(r.yearWib);
    const ymKey = `${r.yearWib}-${r.monthIndexWib}`;
    let acc = yearMonthAcc.get(ymKey);
    if (!acc) {
      acc = { total: 0, net: 0, cancelled: 0, returned: 0, qty: 0 };
      yearMonthAcc.set(ymKey, acc);
    }
    acc.total += 1;
    if (r.outcome === 'cancelled') acc.cancelled += 1;
    else if (r.outcome === 'returned') acc.returned += 1;
    else {
      acc.net += 1;
      acc.qty += r.totalQty;
    }
    if (r.dateKeyWib.slice(5) <= todayMmDd) {
      yearYtdSameDayAcc.set(r.yearWib, (yearYtdSameDayAcc.get(r.yearWib) || 0) + 1);
    }
  }

  const yoyYears = Array.from(yearSet).sort((a, b) => a - b);
  const latestYear = yoyYears.length > 0 ? yoyYears[yoyYears.length - 1] : todayParts.yearWib;
  const prevYear = yoyYears.length >= 2 ? yoyYears[yoyYears.length - 2] : null;

  const yoyMonthlyRows: YoYMonthRow[] = MONTH_LABELS_ID.map((monthLabel, mIdx) => {
    const byYearOrders: Record<number, number> = {};
    const byYearQty: Record<number, number> = {};
    const byYearCancelRate: Record<number, number> = {};

    for (const yr of yoyYears) {
      const acc = yearMonthAcc.get(`${yr}-${mIdx}`);
      byYearOrders[yr] = acc ? acc.total : 0;
      byYearQty[yr] = acc ? acc.qty : 0;
      byYearCancelRate[yr] = acc && acc.total > 0 ? (acc.cancelled / acc.total) * 100 : 0;
    }

    const latestOrders = byYearOrders[latestYear] || 0;
    const prevOrders = prevYear !== null ? byYearOrders[prevYear] || 0 : 0;
    const latestQty = byYearQty[latestYear] || 0;
    const prevQty = prevYear !== null ? byYearQty[prevYear] || 0 : 0;

    return {
      monthIndex: mIdx,
      monthLabel,
      byYearOrders,
      byYearQty,
      byYearCancelRate,
      latestYear,
      prevYear,
      yoyOrdersDeltaPct:
        prevYear !== null && prevOrders > 0 ? ((latestOrders - prevOrders) / prevOrders) * 100 : null,
      yoyQtyDeltaPct:
        prevYear !== null && prevQty > 0 ? ((latestQty - prevQty) / prevQty) * 100 : null,
      isLatestPartial: latestYear === todayParts.yearWib && mIdx === todayParts.monthIndexWib,
    };
  });

  const yoyYearTotals: YoYYearTotal[] = yoyYears.map((yr, idx) => {
    let totalOrders = 0;
    let netOrders = 0;
    let cancelledOrders = 0;
    let returnedOrders = 0;
    let netQty = 0;
    for (let mIdx = 0; mIdx < 12; mIdx++) {
      const acc = yearMonthAcc.get(`${yr}-${mIdx}`);
      if (!acc) continue;
      totalOrders += acc.total;
      netOrders += acc.net;
      cancelledOrders += acc.cancelled;
      returnedOrders += acc.returned;
      netQty += acc.qty;
    }
    const isCurrentYear = yr === todayParts.yearWib;
    const priorYr = idx > 0 ? yoyYears[idx - 1] : null;
    let fairYtdDeltaPct: number | null = null;
    let fairYtdPrevOrders: number | null = null;

    if (priorYr !== null) {
      if (isCurrentYear) {
        const curYtd = yearYtdSameDayAcc.get(yr) || 0;
        const prevYtd = yearYtdSameDayAcc.get(priorYr) || 0;
        fairYtdPrevOrders = prevYtd;
        fairYtdDeltaPct = prevYtd > 0 ? ((curYtd - prevYtd) / prevYtd) * 100 : null;
      } else {
        let prevFull = 0;
        for (let mIdx = 0; mIdx < 12; mIdx++) {
          prevFull += yearMonthAcc.get(`${priorYr}-${mIdx}`)?.total || 0;
        }
        fairYtdPrevOrders = prevFull;
        fairYtdDeltaPct = prevFull > 0 ? ((totalOrders - prevFull) / prevFull) * 100 : null;
      }
    }

    return {
      year: yr,
      totalOrders,
      netOrders,
      cancelledOrders,
      returnedOrders,
      netQty,
      cancelRatePct: totalOrders > 0 ? (cancelledOrders / totalOrders) * 100 : 0,
      isCurrentYear,
      fairYtdDeltaPct,
      fairYtdPrevOrders,
    };
  });

  // ── 4. Service Tiers (7 Tier), Couriers, Channels, Cancellations ────────────
  const buildCancelBreakdownMini = (
    catCounts: Map<string, { responsibility: CancelResponsibility; orders: number }>,
    totalCancelled: number
  ): CancelBreakdownMiniRow[] =>
    Array.from(catCounts.entries())
      .map(([category, v]) => ({
        category,
        responsibility: v.responsibility,
        orders: v.orders,
        shareOfCancelledPct: totalCancelled > 0 ? (v.orders / totalCancelled) * 100 : 0,
      }))
      .sort((a, b) => b.orders - a.orders);

  const tierMap = new Map<
    ShippingServiceTierKey,
    {
      total: number;
      net: number;
      cancelled: number;
      internalCancelled: number;
      buyerPaymentCancelled: number;
      otherCancelled: number;
      qty: number;
      cancelCats: Map<string, { responsibility: CancelResponsibility; orders: number }>;
    }
  >();
  for (const t of ALL_SERVICE_TIERS) {
    tierMap.set(t, {
      total: 0,
      net: 0,
      cancelled: 0,
      internalCancelled: 0,
      buyerPaymentCancelled: 0,
      otherCancelled: 0,
      qty: 0,
      cancelCats: new Map(),
    });
  }

  const courierMap = new Map<
    string,
    {
      total: number;
      net: number;
      cancelled: number;
      internalCancelled: number;
      buyerPaymentCancelled: number;
      otherCancelled: number;
      qty: number;
      tierCounts: Record<ShippingServiceTierKey, number>;
      cancelCats: Map<string, { responsibility: CancelResponsibility; orders: number }>;
    }
  >();

  const channelMap = new Map<
    AnalyticsChannel,
    {
      total: number;
      net: number;
      cancelled: number;
      returned: number;
      qty: number;
      instantSameday: number;
    }
  >();

  const cancelReasonMap = new Map<
    string,
    {
      responsibility: CancelResponsibility;
      orders: number;
      qty: number;
      sampleRaw: string;
      rawCounts: Map<string, number>;
    }
  >();

  const cancelReturnTrendMap = new Map<string, CancelReturnTrendPoint>();
  let internalCancelTotalOrders = 0;
  let buyerPaymentCancelTotalOrders = 0;
  let otherCancelTotalOrders = 0;
  let ordersWithCityCount = 0;
  let ordersWithoutCityCount = 0;

  const skuMap = new Map<
    string,
    {
      sku: string;
      nama_produk: string;
      size: string;
      category: string;
      netQty: number;
      netOrders: number;
      totalOrders: number;
      cancelledOrders: number;
      returnedOrders: number;
      cancelledQty: number;
      internalCancelledOrders: number;
      cancelCatCounts: Map<string, { responsibility: CancelResponsibility; orders: number }>;
    }
  >();

  const categoryMap = new Map<string, { orders: number; qty: number }>();
  const sizeMap = new Map<string, { orders: number; qty: number }>();
  const regionMap = new Map<string, { city: string; province: string; orders: number; qty: number }>();
  const dowAcc = DAY_LABELS_ID.map((d, idx) => ({
    dayIndex: idx,
    label: d.label,
    shortLabel: d.short,
    totalOrders: 0,
    netOrders: 0,
    netQty: 0,
  }));
  const hourAcc = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    totalOrders: 0,
    instantSamedayOrders: 0,
  }));

  const normalizedPeriodRecords: AnalyticsOrderRecord[] = [];

  for (const rawRec of currentRecords) {
    // Re-klasifikasi alasan batal dari teks mentah agar snapshot lama ikut akurat (0 byte egress)
    const effectiveCancelCat =
      rawRec.outcome === 'cancelled'
        ? rawRec.cancelReasonRaw
          ? categorizeCancelReason(rawRec.cancelReasonRaw)
          : rawRec.cancelCategory || 'Tanpa Keterangan / Sistem'
        : '';
    const r: AnalyticsOrderRecord =
      rawRec.outcome === 'cancelled' && effectiveCancelCat !== rawRec.cancelCategory
        ? { ...rawRec, cancelCategory: effectiveCancelCat }
        : rawRec;
    normalizedPeriodRecords.push(r);

    const cancelResp: CancelResponsibility =
      r.outcome === 'cancelled'
        ? classifyCancelResponsibility(effectiveCancelCat, r.cancelReasonRaw)
        : 'courier_other';

    // Cancel/Return Trend Bucket (mengikuti filter.granularity: daily / weekly / monthly)
    const crMeta = computeBucketPartialMeta(
      r,
      filter.granularity,
      range.startKey,
      range.endKey,
      todayKey,
      todayParts
    );
    let crPt = cancelReturnTrendMap.get(crMeta.key);
    if (!crPt) {
      crPt = {
        key: crMeta.key,
        label: crMeta.label,
        shortLabel: crMeta.shortLabel,
        totalOrders: 0,
        cancelledOrders: 0,
        cancelledInternalOrders: 0,
        cancelledBuyerPaymentOrders: 0,
        cancelledOtherOrders: 0,
        returnedOrders: 0,
        cancelledQty: 0,
        returnedQty: 0,
        cancelRatePct: 0,
        returnRatePct: 0,
        isPartial: crMeta.isPartial,
        partialNote: crMeta.partialNote,
      };
      cancelReturnTrendMap.set(crMeta.key, crPt);
    }
    crPt.totalOrders += 1;
    if (r.outcome === 'cancelled') {
      crPt.cancelledOrders += 1;
      crPt.cancelledQty += r.totalQty;
      if (cancelResp === 'internal') crPt.cancelledInternalOrders += 1;
      else if (cancelResp === 'buyer_payment') crPt.cancelledBuyerPaymentOrders += 1;
      else crPt.cancelledOtherOrders += 1;
    } else if (r.outcome === 'returned') {
      crPt.returnedOrders += 1;
      crPt.returnedQty += r.totalQty;
    }

    // Tier
    const tAcc = tierMap.get(r.serviceTier)!;
    tAcc.total += 1;
    if (r.outcome === 'cancelled') {
      tAcc.cancelled += 1;
      if (cancelResp === 'internal') tAcc.internalCancelled += 1;
      else if (cancelResp === 'buyer_payment') tAcc.buyerPaymentCancelled += 1;
      else tAcc.otherCancelled += 1;
      const tc = tAcc.cancelCats.get(effectiveCancelCat) || { responsibility: cancelResp, orders: 0 };
      tc.orders += 1;
      tAcc.cancelCats.set(effectiveCancelCat, tc);
    } else if (r.outcome !== 'returned') {
      tAcc.net += 1;
      tAcc.qty += r.totalQty;
    }

    // Courier
    let cAcc = courierMap.get(r.courierNormalized);
    if (!cAcc) {
      cAcc = {
        total: 0,
        net: 0,
        cancelled: 0,
        internalCancelled: 0,
        buyerPaymentCancelled: 0,
        otherCancelled: 0,
        qty: 0,
        tierCounts: {
          instant: 0,
          sameday: 0,
          nextday: 0,
          reguler: 0,
          hemat: 0,
          kargo: 0,
          pickup_other: 0,
        },
        cancelCats: new Map(),
      };
      courierMap.set(r.courierNormalized, cAcc);
    }
    cAcc.total += 1;
    cAcc.tierCounts[r.serviceTier] += 1;
    if (r.outcome === 'cancelled') {
      cAcc.cancelled += 1;
      if (cancelResp === 'internal') cAcc.internalCancelled += 1;
      else if (cancelResp === 'buyer_payment') cAcc.buyerPaymentCancelled += 1;
      else cAcc.otherCancelled += 1;
      const cc = cAcc.cancelCats.get(effectiveCancelCat) || { responsibility: cancelResp, orders: 0 };
      cc.orders += 1;
      cAcc.cancelCats.set(effectiveCancelCat, cc);
    } else if (r.outcome !== 'returned') {
      cAcc.net += 1;
      cAcc.qty += r.totalQty;
    }

    // Channel
    let chAcc = channelMap.get(r.channel);
    if (!chAcc) {
      chAcc = {
        total: 0,
        net: 0,
        cancelled: 0,
        returned: 0,
        qty: 0,
        instantSameday: 0,
      };
      channelMap.set(r.channel, chAcc);
    }
    chAcc.total += 1;
    if (r.serviceTier === 'instant' || r.serviceTier === 'sameday') chAcc.instantSameday += 1;
    if (r.outcome === 'cancelled') chAcc.cancelled += 1;
    else if (r.outcome === 'returned') chAcc.returned += 1;
    else {
      chAcc.net += 1;
      chAcc.qty += r.totalQty;
    }

    // Cancel reasons
    if (r.outcome === 'cancelled') {
      if (cancelResp === 'internal') internalCancelTotalOrders += 1;
      else if (cancelResp === 'buyer_payment') buyerPaymentCancelTotalOrders += 1;
      else otherCancelTotalOrders += 1;

      const cr = cancelReasonMap.get(effectiveCancelCat) || {
        responsibility: cancelResp,
        orders: 0,
        qty: 0,
        sampleRaw: '',
        rawCounts: new Map<string, number>(),
      };
      cr.orders += 1;
      cr.qty += r.totalQty;
      const rawLabel = r.cancelReasonRaw || '(Tanpa keterangan alasan)';
      if (!cr.sampleRaw && r.cancelReasonRaw) cr.sampleRaw = r.cancelReasonRaw;
      cr.rawCounts.set(rawLabel, (cr.rawCounts.get(rawLabel) || 0) + 1);
      cancelReasonMap.set(effectiveCancelCat, cr);
    }

    // Day of week & Hour of day
    if (r.dayOfWeekWib >= 0 && r.dayOfWeekWib < 7) {
      dowAcc[r.dayOfWeekWib].totalOrders += 1;
      if (r.outcome !== 'cancelled' && r.outcome !== 'returned') {
        dowAcc[r.dayOfWeekWib].netOrders += 1;
        dowAcc[r.dayOfWeekWib].netQty += r.totalQty;
      }
    }
    if (r.hourWib >= 0 && r.hourWib < 24) {
      hourAcc[r.hourWib].totalOrders += 1;
      if (r.serviceTier === 'instant' || r.serviceTier === 'sameday') {
        hourAcc[r.hourWib].instantSamedayOrders += 1;
      }
    }

    // Region (net orders)
    if (r.outcome !== 'cancelled' && r.outcome !== 'returned') {
      if (r.city) {
        ordersWithCityCount += 1;
        const reg = regionMap.get(r.city) || {
          city: r.city,
          province: r.province || '',
          orders: 0,
          qty: 0,
        };
        if (!reg.province && r.province) reg.province = r.province;
        reg.orders += 1;
        reg.qty += r.totalQty;
        regionMap.set(r.city, reg);
      } else {
        ordersWithoutCityCount += 1;
      }
    }

    // Items -> SKU, Category, Size Mix
    const seenSkuInOrder = new Set<string>();
    const seenCatInOrder = new Set<string>();
    const seenSizeInOrder = new Set<string>();

    for (const it of r.items) {
      if (it.item_type !== 'sale') continue;
      const cleanSku = it.sku && it.sku !== '-' ? it.sku : `NONSKU:${it.nama_produk.slice(0, 32)}`;
      const lookup =
        it.sku && it.sku !== '-'
          ? lookupProductBySku(it.sku, catalogMap, it.nama_produk, it.size)
          : null;
      const resolvedName =
        (lookup?.found && lookup.nama_produk ? lookup.nama_produk : '') || it.nama_produk || cleanSku;
      const resolvedSize = (
        (lookup?.found && lookup.size && lookup.size !== '-' ? lookup.size : '') ||
        it.size ||
        'Default'
      )
        .trim()
        .toUpperCase();
      const rawCat =
        (lookup?.found
          ? String(lookup.category || lookup.masterItem?.kategori || '').trim()
          : '') || 'Lainnya';
      // Ambil level kategori yang ringkas (mis. CLOTHING/TOP/BLOUSE -> TOP / BLOUSE atau segmen utama)
      const catSegments = rawCat.split('/').map((s) => s.trim()).filter(Boolean);
      const displayCat =
        catSegments.length >= 2 ? catSegments[catSegments.length - 1] : catSegments[0] || 'Lainnya';

      let sAcc = skuMap.get(cleanSku);
      if (!sAcc) {
        sAcc = {
          sku: it.sku && it.sku !== '-' ? it.sku : '-',
          nama_produk: resolvedName,
          size: resolvedSize,
          category: displayCat,
          netQty: 0,
          netOrders: 0,
          totalOrders: 0,
          cancelledOrders: 0,
          returnedOrders: 0,
          cancelledQty: 0,
          internalCancelledOrders: 0,
          cancelCatCounts: new Map(),
        };
        skuMap.set(cleanSku, sAcc);
      }

      if (!seenSkuInOrder.has(cleanSku)) {
        seenSkuInOrder.add(cleanSku);
        sAcc.totalOrders += 1;
        if (r.outcome === 'cancelled') {
          sAcc.cancelledOrders += 1;
          if (cancelResp === 'internal') sAcc.internalCancelledOrders += 1;
          const catEntry = sAcc.cancelCatCounts.get(effectiveCancelCat) || {
            responsibility: cancelResp,
            orders: 0,
          };
          catEntry.orders += 1;
          sAcc.cancelCatCounts.set(effectiveCancelCat, catEntry);
        } else if (r.outcome === 'returned') sAcc.returnedOrders += 1;
        else sAcc.netOrders += 1;
      }

      if (r.outcome === 'cancelled') {
        sAcc.cancelledQty += it.qty;
      } else if (r.outcome !== 'returned') {
        sAcc.netQty += it.qty;

        // Category mix
        const cm = categoryMap.get(displayCat) || { orders: 0, qty: 0 };
        cm.qty += it.qty;
        if (!seenCatInOrder.has(displayCat)) {
          seenCatInOrder.add(displayCat);
          cm.orders += 1;
        }
        categoryMap.set(displayCat, cm);

        // Size mix
        const szKey = resolvedSize === '-' ? 'DEFAULT' : resolvedSize;
        const sm = sizeMap.get(szKey) || { orders: 0, qty: 0 };
        sm.qty += it.qty;
        if (!seenSizeInOrder.has(szKey)) {
          seenSizeInOrder.add(szKey);
          sm.orders += 1;
        }
        sizeMap.set(szKey, sm);
      }
    }
  }

  // Build final sorted arrays
  const serviceTiers: ServiceTierRow[] = ALL_SERVICE_TIERS.map((tier) => {
    const a = tierMap.get(tier)!;
    return {
      tier,
      label: SERVICE_TIER_LABELS[tier],
      totalOrders: a.total,
      netOrders: a.net,
      cancelledOrders: a.cancelled,
      internalCancelledOrders: a.internalCancelled,
      buyerPaymentCancelledOrders: a.buyerPaymentCancelled,
      otherCancelledOrders: a.otherCancelled,
      netQty: a.qty,
      sharePct: cur.totalOrders > 0 ? (a.total / cur.totalOrders) * 100 : 0,
      cancelRatePct: a.total > 0 ? (a.cancelled / a.total) * 100 : 0,
      internalCancelRatePct: a.total > 0 ? (a.internalCancelled / a.total) * 100 : 0,
      cancelBreakdown: buildCancelBreakdownMini(a.cancelCats, a.cancelled),
    };
  }).sort((a, b) => b.totalOrders - a.totalOrders);

  const couriers: CourierPerformanceRow[] = Array.from(courierMap.entries())
    .map(([courier, a]) => {
      let dominantTier: ShippingServiceTierKey = 'reguler';
      let maxCount = -1;
      for (const t of ALL_SERVICE_TIERS) {
        if (a.tierCounts[t] > maxCount) {
          maxCount = a.tierCounts[t];
          dominantTier = t;
        }
      }
      return {
        courier,
        dominantTier,
        dominantTierLabel: SERVICE_TIER_LABELS[dominantTier],
        totalOrders: a.total,
        netOrders: a.net,
        cancelledOrders: a.cancelled,
        internalCancelledOrders: a.internalCancelled,
        buyerPaymentCancelledOrders: a.buyerPaymentCancelled,
        otherCancelledOrders: a.otherCancelled,
        netQty: a.qty,
        sharePct: cur.totalOrders > 0 ? (a.total / cur.totalOrders) * 100 : 0,
        cancelRatePct: a.total > 0 ? (a.cancelled / a.total) * 100 : 0,
        internalCancelRatePct: a.total > 0 ? (a.internalCancelled / a.total) * 100 : 0,
        cancelBreakdown: buildCancelBreakdownMini(a.cancelCats, a.cancelled),
      };
    })
    .sort((a, b) => b.totalOrders - a.totalOrders);

  const channels: ChannelComparisonRow[] = Array.from(channelMap.entries())
    .map(([channel, a]) => ({
      channel,
      label: ANALYTICS_CHANNEL_LABELS[channel],
      totalOrders: a.total,
      netOrders: a.net,
      cancelledOrders: a.cancelled,
      returnedOrders: a.returned,
      netQty: a.qty,
      sharePct: cur.totalOrders > 0 ? (a.total / cur.totalOrders) * 100 : 0,
      upt: a.net > 0 ? a.qty / a.net : 0,
      instantSamedayPct: a.total > 0 ? (a.instantSameday / a.total) * 100 : 0,
      cancelRatePct: a.total > 0 ? (a.cancelled / a.total) * 100 : 0,
      returnRatePct: a.total > 0 ? (a.returned / a.total) * 100 : 0,
    }))
    .sort((a, b) => b.totalOrders - a.totalOrders);

  const cancelReasons: CancelReasonRow[] = Array.from(cancelReasonMap.entries())
    .map(([category, a]) => ({
      category,
      responsibility: a.responsibility,
      orders: a.orders,
      qty: a.qty,
      sharePct: cur.cancelledOrders > 0 ? (a.orders / cur.cancelledOrders) * 100 : 0,
      sampleRaw: a.sampleRaw,
      topRawReasons: Array.from(a.rawCounts.entries())
        .map(([text, count]) => ({ text, count }))
        .sort((x, y) => y.count - x.count)
        .slice(0, 6),
    }))
    .sort((a, b) => b.orders - a.orders);

  const cancelReturnTrend: CancelReturnTrendPoint[] = Array.from(cancelReturnTrendMap.values())
    .map((pt) => ({
      ...pt,
      cancelRatePct: pt.totalOrders > 0 ? (pt.cancelledOrders / pt.totalOrders) * 100 : 0,
      returnRatePct: pt.totalOrders > 0 ? (pt.returnedOrders / pt.totalOrders) * 100 : 0,
    }))
    .sort((a, b) => b.key.localeCompare(a.key));

  const allSkuRows = Array.from(skuMap.values());

  const highCancelSkus: HighCancelSkuRow[] = allSkuRows
    .filter((s) => s.cancelledOrders >= 1)
    .map((s) => ({
      sku: s.sku,
      nama_produk: s.nama_produk,
      size: s.size,
      category: s.category,
      totalOrders: s.totalOrders,
      cancelledOrders: s.cancelledOrders,
      returnedOrders: s.returnedOrders,
      cancelRatePct: s.totalOrders > 0 ? (s.cancelledOrders / s.totalOrders) * 100 : 0,
      cancelledQty: s.cancelledQty,
      internalCancelledOrders: s.internalCancelledOrders,
      cancelBreakdown: Array.from(s.cancelCatCounts.entries())
        .map(([category, info]) => ({
          category,
          responsibility: info.responsibility,
          orders: info.orders,
          shareOfCancelledPct: s.cancelledOrders > 0 ? (info.orders / s.cancelledOrders) * 100 : 0,
        }))
        .sort((a, b) => b.orders - a.orders),
    }))
    .sort((a, b) => {
      if (b.cancelledOrders !== a.cancelledOrders) return b.cancelledOrders - a.cancelledOrders;
      return b.cancelRatePct - a.cancelRatePct;
    })
    .slice(0, 15);

  // ABC Pareto
  const netSkuSorted = allSkuRows
    .filter((s) => s.netQty > 0)
    .sort((a, b) => b.netQty - a.netQty || b.netOrders - a.netOrders);

  const totalSkuNetQty = netSkuSorted.reduce((sum, s) => sum + s.netQty, 0);
  let cumulativeQty = 0;
  const abcBuckets = {
    A: { skuCount: 0, qty: 0 },
    B: { skuCount: 0, qty: 0 },
    C: { skuCount: 0, qty: 0 },
  };

  const allProductsWithAbc: ProductAnalyticsRow[] = netSkuSorted.map((s) => {
    const prevCumPct = totalSkuNetQty > 0 ? (cumulativeQty / totalSkuNetQty) * 100 : 0;
    cumulativeQty += s.netQty;
    const cumPct = totalSkuNetQty > 0 ? (cumulativeQty / totalSkuNetQty) * 100 : 0;
    const abcClass: 'A' | 'B' | 'C' = prevCumPct < 80 ? 'A' : prevCumPct < 95 ? 'B' : 'C';
    abcBuckets[abcClass].skuCount += 1;
    abcBuckets[abcClass].qty += s.netQty;
    return {
      sku: s.sku,
      nama_produk: s.nama_produk,
      size: s.size,
      category: s.category,
      netQty: s.netQty,
      netOrders: s.netOrders,
      cancelledOrders: s.cancelledOrders,
      cancelRatePct: s.totalOrders > 0 ? (s.cancelledOrders / s.totalOrders) * 100 : 0,
      qtySharePct: totalSkuNetQty > 0 ? (s.netQty / totalSkuNetQty) * 100 : 0,
      cumulativeQtySharePct: cumPct,
      abcClass,
    };
  });

  const totalUniqueNetSkus = allProductsWithAbc.length;
  const abcSummary: AbcClassSummary[] = (
    [
      { abcClass: 'A' as const, label: 'Kelas A (Inti 80% Volume)' },
      { abcClass: 'B' as const, label: 'Kelas B (Menengah 15%)' },
      { abcClass: 'C' as const, label: 'Kelas C (Ekor Panjang 5%)' },
    ]
  ).map((item) => ({
    abcClass: item.abcClass,
    label: item.label,
    skuCount: abcBuckets[item.abcClass].skuCount,
    skuSharePct:
      totalUniqueNetSkus > 0 ? (abcBuckets[item.abcClass].skuCount / totalUniqueNetSkus) * 100 : 0,
    qty: abcBuckets[item.abcClass].qty,
    qtySharePct: totalSkuNetQty > 0 ? (abcBuckets[item.abcClass].qty / totalSkuNetQty) * 100 : 0,
  }));

  const categoryMix: DimensionMixRow[] = Array.from(categoryMap.entries())
    .map(([label, a]) => ({
      label,
      orders: a.orders,
      qty: a.qty,
      sharePct: totalSkuNetQty > 0 ? (a.qty / totalSkuNetQty) * 100 : 0,
    }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 12);

  const sizeMix: DimensionMixRow[] = Array.from(sizeMap.entries())
    .map(([label, a]) => ({
      label,
      orders: a.orders,
      qty: a.qty,
      sharePct: totalSkuNetQty > 0 ? (a.qty / totalSkuNetQty) * 100 : 0,
    }))
    .sort((a, b) => {
      const ra = SIZE_ORDER_RANK[a.label] ?? 50;
      const rb = SIZE_ORDER_RANK[b.label] ?? 50;
      if (ra !== rb) return ra - rb;
      return b.qty - a.qty;
    })
    .slice(0, 14);

  const totalRegOrders = Array.from(regionMap.values()).reduce((s, x) => s + x.orders, 0);
  const allRegions: RegionMixRow[] = Array.from(regionMap.values())
    .map((a) => ({
      city: a.city,
      province: a.province,
      orders: a.orders,
      qty: a.qty,
      sharePct: totalRegOrders > 0 ? (a.orders / totalRegOrders) * 100 : 0,
    }))
    .sort((a, b) => b.orders - a.orders);
  const regionMix: DimensionMixRow[] = allRegions.slice(0, 10).map((r) => ({
    label: r.city,
    orders: r.orders,
    qty: r.qty,
    sharePct: r.sharePct,
  }));

  const dayOfWeek: DayOfWeekRow[] = dowAcc.map((d) => ({
    ...d,
    sharePct: cur.totalOrders > 0 ? (d.totalOrders / cur.totalOrders) * 100 : 0,
  }));

  const hourOfDay: HourOfDayRow[] = hourAcc.map((h) => ({
    ...h,
    sharePct: cur.totalOrders > 0 ? (h.totalOrders / cur.totalOrders) * 100 : 0,
  }));

  const peakDay = [...dayOfWeek].sort((a, b) => b.totalOrders - a.totalOrders)[0];
  const peakHour = [...hourOfDay].sort((a, b) => b.totalOrders - a.totalOrders)[0];

  // Deteksi bulan kosong per kanal dalam rentang tahun yang tersedia (0 byte egress)
  const channelMonthPresence = new Map<AnalyticsChannel, Set<string>>();
  const channelRange = new Map<AnalyticsChannel, { min: string; max: string }>();
  for (const r of scopedRecords) {
    let mSet = channelMonthPresence.get(r.channel);
    if (!mSet) {
      mSet = new Set<string>();
      channelMonthPresence.set(r.channel, mSet);
    }
    mSet.add(r.monthKeyWib);
    const rg = channelRange.get(r.channel);
    if (!rg) {
      channelRange.set(r.channel, { min: r.monthKeyWib, max: r.monthKeyWib });
    } else {
      if (r.monthKeyWib < rg.min) rg.min = r.monthKeyWib;
      if (r.monthKeyWib > rg.max) rg.max = r.monthKeyWib;
    }
  }
  const missingMonthsByChannel: Array<{
    channel: AnalyticsChannel;
    label: string;
    months: string[];
  }> = [];
  for (const [ch, rg] of channelRange.entries()) {
    const mSet = channelMonthPresence.get(ch)!;
    if (mSet.size < 2) continue;
    const sm = rg.min.split('-').map(Number);
    const em = rg.max.split('-').map(Number);
    let y = sm[0];
    let m = sm[1];
    const missing: string[] = [];
    let guard = 0;
    while ((y < em[0] || (y === em[0] && m <= em[1])) && guard < 48) {
      const mk = `${y}-${String(m).padStart(2, '0')}`;
      if (!mSet.has(mk)) missing.push(mk);
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      guard += 1;
    }
    if (missing.length > 0) {
      missingMonthsByChannel.push({
        channel: ch,
        label: ANALYTICS_CHANNEL_LABELS[ch],
        months: missing,
      });
    }
  }

  return {
    kpi,
    trendSeries,
    yoyYears,
    yoyMonthlyRows,
    yoyYearTotals,
    serviceTiers,
    couriers,
    channels,
    cancelReasons,
    cancelReturnTrend,
    internalCancelTotalOrders,
    buyerPaymentCancelTotalOrders,
    otherCancelTotalOrders,
    highCancelSkus,
    topProducts: allProductsWithAbc,
    abcSummary,
    categoryMix,
    sizeMix,
    regionMix,
    allRegions,
    ordersWithCityCount,
    ordersWithoutCityCount,
    scopedPeriodRecords: normalizedPeriodRecords,
    dayOfWeek,
    hourOfDay,
    peakDayLabel: peakDay && peakDay.totalOrders > 0 ? peakDay.label : '-',
    peakHourLabel:
      peakHour && peakHour.totalOrders > 0
        ? `${String(peakHour.hour).padStart(2, '0')}:00–${String((peakHour.hour + 1) % 24).padStart(2, '0')}:00 WIB`
        : '-',
    totalRecordsAnalyzed: currentRecords.length,
    missingMonthsByChannel,
  };
}

export type ManualPicSortBy = 'orders' | 'net_orders' | 'qty' | 'cancel_rate';

export interface ManualPicRankingRow {
  rank: number; // 0 untuk baris Tanpa Nama PIC
  picKey: string;
  picName: string;
  store: string;
  isUnnamedPic: boolean;
  totalOrders: number;
  netOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalQty: number;
  netQty: number;
  upt: number;
  cancelRatePct: number;
  sharePct: number;
  lastInputDateWib: string;
  manualOrders: number;
  alterOrders: number;
  records: AnalyticsOrderRecord[];
}

export interface ManualStoreSummaryRow {
  store: string;
  totalOrders: number;
  netOrders: number;
  cancelledOrders: number;
  netQty: number;
  activePicCount: number;
  topPicName: string;
  topPicOrders: number;
  sharePct: number;
}

export interface ManualPicStoreAnalyticsResult {
  totalOrders: number;
  netOrders: number;
  cancelledOrders: number;
  netQty: number;
  activePicCount: number;
  activeStoreCount: number;
  unnamedOrders: number;
  topPic: ManualPicRankingRow | null;
  stores: ManualStoreSummaryRow[];
  picRankings: ManualPicRankingRow[];
}

/**
 * Menghitung ranking PIC Store yang paling banyak menginput Manual Shipment (+ opsional Alter/Permak)
 * dan ringkasan per Store asal — 100% in-memory, 0 byte egress, dikelompokkan ketat per (PIC, Store).
 */
export function computeManualPicStoreAnalytics(
  records: AnalyticsOrderRecord[],
  options: {
    startKey: string;
    endKey: string;
    storeFilter?: string;
    includeAlter?: boolean;
    sortBy?: ManualPicSortBy;
  }
): ManualPicStoreAnalyticsResult {
  const includeAlter = Boolean(options.includeAlter);
  const sortBy: ManualPicSortBy = options.sortBy || 'orders';
  const storeFilter = options.storeFilter && options.storeFilter !== 'ALL' ? options.storeFilter : '';

  const periodManualRecords = records.filter(
    (r) =>
      r.dateKeyWib >= options.startKey &&
      r.dateKeyWib <= options.endKey &&
      (r.channel === 'manual' || (includeAlter && r.channel === 'alter'))
  );

  // Ringkasan per Store (lintas semua store pada periode agar sidebar Store selalu lengkap)
  const storeAccMap = new Map<
    string,
    {
      store: string;
      totalOrders: number;
      netOrders: number;
      cancelledOrders: number;
      netQty: number;
      picCounts: Map<string, { name: string; count: number }>;
    }
  >();

  for (const r of periodManualRecords) {
    const storeName = r.storeOrigin || 'Lainnya';
    let sAcc = storeAccMap.get(storeName);
    if (!sAcc) {
      sAcc = {
        store: storeName,
        totalOrders: 0,
        netOrders: 0,
        cancelledOrders: 0,
        netQty: 0,
        picCounts: new Map(),
      };
      storeAccMap.set(storeName, sAcc);
    }
    sAcc.totalOrders += 1;
    if (r.outcome === 'cancelled') {
      sAcc.cancelledOrders += 1;
    } else if (r.outcome !== 'returned') {
      sAcc.netOrders += 1;
      sAcc.netQty += r.totalQty;
    }
    if (r.picStoreKey && r.picStoreName) {
      const curP = sAcc.picCounts.get(r.picStoreKey) || { name: r.picStoreName, count: 0 };
      curP.count += 1;
      sAcc.picCounts.set(r.picStoreKey, curP);
    }
  }

  const allStoresTotal = periodManualRecords.length;
  const stores: ManualStoreSummaryRow[] = Array.from(storeAccMap.values())
    .map((s) => {
      let topPicName = '-';
      let topPicOrders = 0;
      for (const p of s.picCounts.values()) {
        if (p.count > topPicOrders || (p.count === topPicOrders && p.name < topPicName)) {
          topPicName = p.name;
          topPicOrders = p.count;
        }
      }
      return {
        store: s.store,
        totalOrders: s.totalOrders,
        netOrders: s.netOrders,
        cancelledOrders: s.cancelledOrders,
        netQty: s.netQty,
        activePicCount: s.picCounts.size,
        topPicName,
        topPicOrders,
        sharePct: allStoresTotal > 0 ? (s.totalOrders / allStoresTotal) * 100 : 0,
      };
    })
    .sort((a, b) => b.totalOrders - a.totalOrders || b.netQty - a.netQty || a.store.localeCompare(b.store));

  const scopedRecords = storeFilter
    ? periodManualRecords.filter((r) => (r.storeOrigin || 'Lainnya') === storeFilter)
    : periodManualRecords;

  const picMap = new Map<
    string,
    {
      picKey: string;
      picName: string;
      store: string;
      isUnnamedPic: boolean;
      totalOrders: number;
      netOrders: number;
      completedOrders: number;
      cancelledOrders: number;
      totalQty: number;
      netQty: number;
      lastInputDateWib: string;
      manualOrders: number;
      alterOrders: number;
      records: AnalyticsOrderRecord[];
    }
  >();

  let totalOrders = 0;
  let netOrders = 0;
  let cancelledOrders = 0;
  let netQty = 0;
  let unnamedOrders = 0;
  const activeStoreSet = new Set<string>();

  for (const r of scopedRecords) {
    const storeName = r.storeOrigin || 'Lainnya';
    activeStoreSet.add(storeName);
    const isUnnamed = !r.picStoreKey || !r.picStoreName;
    const pKey = isUnnamed ? '__UNNAMED__' : r.picStoreKey!;
    const pName = isUnnamed ? 'Tanpa Nama PIC' : r.picStoreName!;
    const groupKey = `${pKey}||${storeName}`;

    totalOrders += 1;
    if (isUnnamed) unnamedOrders += 1;

    let acc = picMap.get(groupKey);
    if (!acc) {
      acc = {
        picKey: pKey,
        picName: pName,
        store: storeName,
        isUnnamedPic: isUnnamed,
        totalOrders: 0,
        netOrders: 0,
        completedOrders: 0,
        cancelledOrders: 0,
        totalQty: 0,
        netQty: 0,
        lastInputDateWib: r.dateKeyWib,
        manualOrders: 0,
        alterOrders: 0,
        records: [],
      };
      picMap.set(groupKey, acc);
    }

    acc.totalOrders += 1;
    acc.totalQty += r.totalQty;
    if (r.channel === 'alter') acc.alterOrders += 1;
    else acc.manualOrders += 1;
    if (r.dateKeyWib > acc.lastInputDateWib) acc.lastInputDateWib = r.dateKeyWib;

    if (r.outcome === 'cancelled') {
      acc.cancelledOrders += 1;
      cancelledOrders += 1;
    } else if (r.outcome !== 'returned') {
      acc.netOrders += 1;
      acc.netQty += r.totalQty;
      netOrders += 1;
      netQty += r.totalQty;
      if (r.outcome === 'completed') acc.completedOrders += 1;
    }
    acc.records.push(r);
  }

  const allEntries = Array.from(picMap.values()).map((acc) => ({
    ...acc,
    upt: acc.netOrders > 0 ? acc.netQty / acc.netOrders : 0,
    cancelRatePct: acc.totalOrders > 0 ? (acc.cancelledOrders / acc.totalOrders) * 100 : 0,
    sharePct: totalOrders > 0 ? (acc.totalOrders / totalOrders) * 100 : 0,
    rank: 0,
  }));

  const compareEntries = (a: (typeof allEntries)[number], b: (typeof allEntries)[number]) => {
    if (sortBy === 'net_orders') {
      return (
        b.netOrders - a.netOrders ||
        b.totalOrders - a.totalOrders ||
        b.netQty - a.netQty ||
        a.picName.localeCompare(b.picName)
      );
    }
    if (sortBy === 'qty') {
      return (
        b.netQty - a.netQty ||
        b.totalOrders - a.totalOrders ||
        a.picName.localeCompare(b.picName)
      );
    }
    if (sortBy === 'cancel_rate') {
      return (
        b.cancelRatePct - a.cancelRatePct ||
        b.cancelledOrders - a.cancelledOrders ||
        b.totalOrders - a.totalOrders ||
        a.picName.localeCompare(b.picName)
      );
    }
    return (
      b.totalOrders - a.totalOrders ||
      b.netQty - a.netQty ||
      b.netOrders - a.netOrders ||
      a.picName.localeCompare(b.picName)
    );
  };

  const namedRows = allEntries.filter((x) => !x.isUnnamedPic).sort(compareEntries);
  namedRows.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  const unnamedRows = allEntries.filter((x) => x.isUnnamedPic).sort(compareEntries);
  unnamedRows.forEach((row) => {
    row.rank = 0;
  });

  return {
    totalOrders,
    netOrders,
    cancelledOrders,
    netQty,
    activePicCount: namedRows.length,
    activeStoreCount: activeStoreSet.size,
    unnamedOrders,
    topPic: namedRows[0] || null,
    stores,
    picRankings: [...namedRows, ...unnamedRows],
  };
}

/**
 * Membentuk seri tren khusus untuk 1 platform (termasuk rata-rata bergerak 7 hari & YoY platform itu sendiri)
 * dari `baseTrendSeries` yang sudah dihitung (0 byte egress tambahan).
 */
export function computeChannelTrendSeries(
  allRecords: AnalyticsOrderRecord[],
  baseTrendSeries: TrendBucketPoint[],
  channel: AnalyticsChannel,
  filter: Pick<OrderAnalyticsFilter, 'granularity' | 'serviceTiers' | 'includeCancelledInTrend' | 'storeOrigins'>
): TrendBucketPoint[] {
  if (baseTrendSeries.length === 0) return [];

  const series: TrendBucketPoint[] = baseTrendSeries.map((pt) => {
    const ch = pt.byChannel?.[channel];
    return {
      key: pt.key,
      label: pt.label,
      shortLabel: pt.shortLabel,
      startDate: pt.startDate,
      endDate: pt.endDate,
      totalOrders: ch?.totalOrders || 0,
      netOrders: ch?.netOrders || 0,
      cancelledOrders: ch?.cancelledOrders || 0,
      returnedOrders: ch?.returnedOrders || 0,
      netQty: ch?.netQty || 0,
      instantSamedayOrders: ch?.instantSamedayOrders || 0,
      movingAvg7Orders: null,
      isPartial: pt.isPartial,
      partialNote: pt.partialNote,
    };
  });

  if (filter.granularity === 'daily' && series.length >= 3) {
    for (let i = 0; i < series.length; i++) {
      const winStart = Math.max(0, i - 6);
      let sum = 0;
      const count = i - winStart + 1;
      for (let j = winStart; j <= i; j++) {
        sum += filter.includeCancelledInTrend ? series[j].totalOrders : series[j].netOrders;
      }
      series[i].movingAvg7Orders = sum / count;
    }
  }

  const tierSet = new Set<ShippingServiceTierKey>(filter.serviceTiers);
  const storeSet = new Set<string>(filter.storeOrigins || []);
  const channelRecords = allRecords.filter(
    (r) =>
      r.channel === channel &&
      (tierSet.size === 0 || tierSet.has(r.serviceTier)) &&
      (storeSet.size === 0 || Boolean(r.storeOrigin && storeSet.has(r.storeOrigin)))
  );
  attachPrevYearTrendComparison(series, channelRecords, filter.granularity);

  return series;
}

// ── Multi-Sheet Excel Export (.xlsx via dynamic ExcelJS) ──────────────────────

export async function exportOrderAnalyticsToExcel(
  analytics: OrderAnalyticsResult,
  filter: OrderAnalyticsFilter
): Promise<string> {
  const ExcelJSMod = await import('exceljs');
  const ExcelJS = (ExcelJSMod as any).default || ExcelJSMod;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'WMS Chocochips';
  wb.created = new Date();

  const styleHeaderRow = (ws: any, colCount: number) => {
    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
    headerRow.height = 24;
    for (let c = 1; c <= colCount; c++) {
      const cell = headerRow.getCell(c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1E293B' },
      };
    }
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };

  // Sheet 1: Ringkasan KPI
  const wsKpi = wb.addWorksheet('Ringkasan KPI');
  wsKpi.columns = [
    { header: 'Metrik', key: 'metric', width: 34 },
    { header: 'Periode Ini', key: 'current', width: 20 },
    { header: 'Periode Sebelumnya', key: 'previous', width: 20 },
    { header: 'Perubahan (%)', key: 'delta', width: 16 },
  ];
  const { kpi } = analytics;
  wsKpi.addRows([
    { metric: 'Rentang Tanggal', current: `${kpi.periodStartKey} s/d ${kpi.periodEndKey}`, previous: `${kpi.prevStartKey} s/d ${kpi.prevEndKey}`, delta: `${kpi.periodDays} hari` },
    { metric: 'Total Pesanan Masuk', current: kpi.totalOrders.current, previous: kpi.totalOrders.previous, delta: kpi.totalOrders.deltaPct !== null ? `${kpi.totalOrders.deltaPct.toFixed(1)}%` : '-' },
    { metric: 'Pesanan Bersih (Non-Batal/Retur)', current: kpi.netOrders.current, previous: kpi.netOrders.previous, delta: kpi.netOrders.deltaPct !== null ? `${kpi.netOrders.deltaPct.toFixed(1)}%` : '-' },
    { metric: 'Pesanan Selesai / Dikirim', current: kpi.completedOrders.current, previous: kpi.completedOrders.previous, delta: kpi.completedOrders.deltaPct !== null ? `${kpi.completedOrders.deltaPct.toFixed(1)}%` : '-' },
    { metric: 'Pesanan Batal', current: kpi.cancelledOrders.current, previous: kpi.cancelledOrders.previous, delta: kpi.cancelledOrders.deltaPct !== null ? `${kpi.cancelledOrders.deltaPct.toFixed(1)}%` : '-' },
    { metric: 'Pesanan Pengembalian / Retur', current: kpi.returnedOrders.current, previous: kpi.returnedOrders.previous, delta: kpi.returnedOrders.deltaPct !== null ? `${kpi.returnedOrders.deltaPct.toFixed(1)}%` : '-' },
    { metric: 'Total Qty Bersih (pcs)', current: kpi.netQty.current, previous: kpi.netQty.previous, delta: kpi.netQty.deltaPct !== null ? `${kpi.netQty.deltaPct.toFixed(1)}%` : '-' },
    { metric: 'Rata-rata Pesanan / Hari', current: Number(kpi.avgDailyOrders.toFixed(1)), previous: '-', delta: `${kpi.periodDays} hari` },
    { metric: 'Rata-rata Qty Bersih / Hari (pcs)', current: Number(kpi.avgDailyNetQty.toFixed(1)), previous: '-', delta: `${kpi.periodDays} hari` },
    { metric: 'Rasio Pembatalan (%)', current: Number(kpi.cancelRatePct.toFixed(2)), previous: Number(kpi.prevCancelRatePct.toFixed(2)), delta: `${(kpi.cancelRatePct - kpi.prevCancelRatePct).toFixed(2)} pp` },
    { metric: 'Porsi Instan + Same Day (%)', current: Number(kpi.instantSamedaySharePct.toFixed(2)), previous: '-', delta: '-' },
    { metric: 'Units Per Transaction (UPT)', current: Number(kpi.upt.toFixed(2)), previous: '-', delta: '-' },
    { metric: 'Pesanan Multi-Item (>= 2 pcs) %', current: Number(kpi.multiItemOrderPct.toFixed(2)), previous: '-', delta: '-' },
    { metric: 'Repeat Buyer (%)', current: Number(kpi.repeatBuyerPct.toFixed(2)), previous: '-', delta: `${kpi.uniqueBuyers} pembeli unik` },
    { metric: 'Hari Puncak', current: analytics.peakDayLabel, previous: '-', delta: '-' },
    { metric: 'Jam Puncak (WIB)', current: analytics.peakHourLabel, previous: '-', delta: '-' },
  ]);
  styleHeaderRow(wsKpi, 4);

  // Sheet 2: Tren Periode
  const wsTrend = wb.addWorksheet('Tren Periode');
  const trendCols: any[] = [
    { header: 'Periode', key: 'label', width: 22 },
    { header: 'Total Pesanan', key: 'totalOrders', width: 15 },
    { header: 'Pesanan Bersih', key: 'netOrders', width: 15 },
    { header: 'Batal', key: 'cancelledOrders', width: 12 },
    { header: 'Retur', key: 'returnedOrders', width: 12 },
    { header: 'Qty Bersih (pcs)', key: 'netQty', width: 16 },
    { header: 'Instan + Same Day', key: 'instantSamedayOrders', width: 18 },
    ...analytics.channels.map((ch) => ({
      header: ch.label,
      key: `ch_${ch.channel}`,
      width: 15,
    })),
    { header: 'Status Periode', key: 'status', width: 16 },
  ];
  wsTrend.columns = trendCols;
  wsTrend.addRows(
    analytics.trendSeries.map((pt) => {
      const row: Record<string, any> = {
        label: pt.label,
        totalOrders: pt.totalOrders,
        netOrders: pt.netOrders,
        cancelledOrders: pt.cancelledOrders,
        returnedOrders: pt.returnedOrders,
        netQty: pt.netQty,
        instantSamedayOrders: pt.instantSamedayOrders,
        status: pt.isPartial
          ? pt.partialNote
            ? `Parsial: ${pt.partialNote}`
            : 'Berjalan (*)'
          : 'Penuh',
      };
      for (const ch of analytics.channels) {
        row[`ch_${ch.channel}`] = pt.byChannel?.[ch.channel]?.totalOrders || 0;
      }
      return row;
    })
  );
  styleHeaderRow(wsTrend, trendCols.length);

  // Sheet 3: Perbandingan YoY
  const wsYoy = wb.addWorksheet('Perbandingan YoY');
  const yoyCols: any[] = [{ header: 'Bulan', key: 'bulan', width: 14 }];
  for (const yr of analytics.yoyYears) {
    yoyCols.push({ header: `Pesanan ${yr}`, key: `ord_${yr}`, width: 14 });
    yoyCols.push({ header: `Qty ${yr}`, key: `qty_${yr}`, width: 14 });
  }
  yoyCols.push({ header: 'Pertumbuhan YoY (%)', key: 'yoyDelta', width: 20 });
  wsYoy.columns = yoyCols;
  wsYoy.addRows(
    analytics.yoyMonthlyRows.map((row) => {
      const obj: Record<string, any> = {
        bulan: row.isLatestPartial ? `${row.monthLabel} (*)` : row.monthLabel,
      };
      for (const yr of analytics.yoyYears) {
        obj[`ord_${yr}`] = row.byYearOrders[yr] || 0;
        obj[`qty_${yr}`] = row.byYearQty[yr] || 0;
      }
      obj.yoyDelta = row.yoyOrdersDeltaPct !== null ? Number(row.yoyOrdersDeltaPct.toFixed(1)) : '-';
      return obj;
    })
  );
  styleHeaderRow(wsYoy, yoyCols.length);

  // Sheet 4: Layanan & Kurir
  const wsShip = wb.addWorksheet('Layanan & Kurir');
  wsShip.columns = [
    { header: 'Jenis', key: 'kind', width: 14 },
    { header: 'Layanan / Kurir', key: 'name', width: 24 },
    { header: 'Total Pesanan', key: 'totalOrders', width: 15 },
    { header: 'Pangsa (%)', key: 'sharePct', width: 14 },
    { header: 'Qty Bersih', key: 'netQty', width: 14 },
    { header: 'Pesanan Batal', key: 'cancelledOrders', width: 15 },
    { header: 'Rasio Batal (%)', key: 'cancelRatePct', width: 16 },
  ];
  wsShip.addRows([
    ...analytics.serviceTiers.map((t) => ({
      kind: 'Tier Layanan',
      name: t.label,
      totalOrders: t.totalOrders,
      sharePct: Number(t.sharePct.toFixed(2)),
      netQty: t.netQty,
      cancelledOrders: t.cancelledOrders,
      cancelRatePct: Number(t.cancelRatePct.toFixed(2)),
    })),
    ...analytics.couriers.map((c) => ({
      kind: 'Kurir',
      name: `${c.courier} (${c.dominantTierLabel})`,
      totalOrders: c.totalOrders,
      sharePct: Number(c.sharePct.toFixed(2)),
      netQty: c.netQty,
      cancelledOrders: c.cancelledOrders,
      cancelRatePct: Number(c.cancelRatePct.toFixed(2)),
    })),
  ]);
  styleHeaderRow(wsShip, 7);

  // Sheet 5: Pembatalan & Retur
  const wsCancel = wb.addWorksheet('Pembatalan & Retur');
  wsCancel.columns = [
    { header: 'Kategori / SKU', key: 'key', width: 28 },
    { header: 'Keterangan / Produk', key: 'desc', width: 34 },
    { header: 'Pesanan Batal', key: 'cancelled', width: 15 },
    { header: 'Qty Batal', key: 'qty', width: 12 },
    { header: 'Persentase (%)', key: 'pct', width: 16 },
  ];
  wsCancel.addRows([
    ...analytics.cancelReasons.map((r) => ({
      key: r.category,
      desc: r.sampleRaw || '-',
      cancelled: r.orders,
      qty: r.qty,
      pct: Number(r.sharePct.toFixed(2)),
    })),
    ...analytics.highCancelSkus.map((s) => ({
      key: s.sku,
      desc: `${s.nama_produk} (${s.size})`,
      cancelled: s.cancelledOrders,
      qty: s.cancelledQty,
      pct: Number(s.cancelRatePct.toFixed(2)),
    })),
  ]);
  styleHeaderRow(wsCancel, 5);

  // Sheet 6: Produk & ABC Pareto
  const wsProd = wb.addWorksheet('Produk & ABC Pareto');
  wsProd.columns = [
    { header: 'Kelas ABC', key: 'abcClass', width: 12 },
    { header: 'SKU', key: 'sku', width: 18 },
    { header: 'Nama Produk', key: 'nama_produk', width: 36 },
    { header: 'Size', key: 'size', width: 10 },
    { header: 'Kategori', key: 'category', width: 20 },
    { header: 'Qty Bersih', key: 'netQty', width: 13 },
    { header: 'Pesanan Bersih', key: 'netOrders', width: 15 },
    { header: 'Pangsa Qty (%)', key: 'qtySharePct', width: 15 },
    { header: 'Kumulatif (%)', key: 'cumulativeQtySharePct', width: 15 },
    { header: 'Rasio Batal (%)', key: 'cancelRatePct', width: 15 },
  ];
  wsProd.addRows(
    analytics.topProducts.map((p) => ({
      ...p,
      qtySharePct: Number(p.qtySharePct.toFixed(2)),
      cumulativeQtySharePct: Number(p.cumulativeQtySharePct.toFixed(2)),
      cancelRatePct: Number(p.cancelRatePct.toFixed(2)),
    }))
  );
  styleHeaderRow(wsProd, 10);

  // Sheet 7: Perbandingan Kanal
  const wsCh = wb.addWorksheet('Perbandingan Kanal');
  wsCh.columns = [
    { header: 'Kanal', key: 'label', width: 22 },
    { header: 'Total Pesanan', key: 'totalOrders', width: 15 },
    { header: 'Pangsa (%)', key: 'sharePct', width: 13 },
    { header: 'Pesanan Bersih', key: 'netOrders', width: 15 },
    { header: 'Qty Bersih', key: 'netQty', width: 13 },
    { header: 'UPT', key: 'upt', width: 10 },
    { header: 'Instan+SameDay (%)', key: 'instantSamedayPct', width: 18 },
    { header: 'Rasio Batal (%)', key: 'cancelRatePct', width: 15 },
    { header: 'Rasio Retur (%)', key: 'returnRatePct', width: 15 },
  ];
  wsCh.addRows(
    analytics.channels.map((c) => ({
      label: c.label,
      totalOrders: c.totalOrders,
      sharePct: Number(c.sharePct.toFixed(2)),
      netOrders: c.netOrders,
      netQty: c.netQty,
      upt: Number(c.upt.toFixed(2)),
      instantSamedayPct: Number(c.instantSamedayPct.toFixed(2)),
      cancelRatePct: Number(c.cancelRatePct.toFixed(2)),
      returnRatePct: Number(c.returnRatePct.toFixed(2)),
    }))
  );
  styleHeaderRow(wsCh, 9);

  // Sheet 8: Ranking PIC Store (Manual Shipment)
  const picAnalytics = computeManualPicStoreAnalytics(analytics.scopedPeriodRecords, {
    startKey: kpi.periodStartKey,
    endKey: kpi.periodEndKey,
    includeAlter: filter.channels.includes('alter'),
  });
  if (picAnalytics.picRankings.length > 0) {
    const wsPic = wb.addWorksheet('Ranking PIC Store');
    wsPic.columns = [
      { header: 'Rank', key: 'rank', width: 8 },
      { header: 'Nama PIC Store', key: 'picName', width: 26 },
      { header: 'Store', key: 'store', width: 28 },
      { header: 'Total Input', key: 'totalOrders', width: 13 },
      { header: 'Pesanan Bersih', key: 'netOrders', width: 15 },
      { header: 'Batal', key: 'cancelledOrders', width: 10 },
      { header: 'Qty Bersih (pcs)', key: 'netQty', width: 16 },
      { header: 'UPT', key: 'upt', width: 10 },
      { header: 'Porsi (%)', key: 'sharePct', width: 12 },
      { header: 'Input Terakhir', key: 'lastInputDateWib', width: 16 },
    ];
    wsPic.addRows(
      picAnalytics.picRankings.map((p) => ({
        rank: p.rank > 0 ? p.rank : '-',
        picName: p.picName,
        store: p.store,
        totalOrders: p.totalOrders,
        netOrders: p.netOrders,
        cancelledOrders: p.cancelledOrders,
        netQty: p.netQty,
        upt: Number(p.upt.toFixed(2)),
        sharePct: Number(p.sharePct.toFixed(2)),
        lastInputDateWib: p.lastInputDateWib,
      }))
    );
    styleHeaderRow(wsPic, 10);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileName = `Analisa_Pesanan_${kpi.periodStartKey}_sd_${kpi.periodEndKey}_${filter.granularity}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

/**
 * Ekspor CSV daftar pesanan hasil drill-down (0 byte egress, 100% Qty-Only).
 */
export function exportDrilldownOrdersCsv(
  title: string,
  records: AnalyticsOrderRecord[],
  productCatalog: ProductItem[] = []
): string {
  const catalogMap = buildProductLookupMap(productCatalog);
  const esc = (v: unknown) => {
    const s = String(v ?? '').replace(/\r?\n/g, ' ');
    return /[",;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'Tanggal WIB',
    'No. Pesanan',
    'Kanal',
    'Status Outcome',
    'Kurir',
    'Tier Layanan',
    'Qty (pcs)',
    'Produk, Size & SKU',
    'Kategori Alasan',
    'Tanggung Jawab',
    'Alasan Lengkap',
  ];
  const respLabel: Record<CancelResponsibility, string> = {
    internal: 'Internal / Tim',
    buyer_payment: 'Pembeli & Pembayaran',
    courier_other: 'Kurir / Lainnya',
  };
  const lines = [header.map(esc).join(',')];
  for (const r of records) {
    const cat =
      r.outcome === 'cancelled'
        ? r.cancelReasonRaw
          ? categorizeCancelReason(r.cancelReasonRaw)
          : r.cancelCategory || 'Tanpa Keterangan / Sistem'
        : r.outcome === 'returned'
          ? 'Pengembalian / Retur'
          : '-';
    const resp =
      r.outcome === 'cancelled'
        ? respLabel[classifyCancelResponsibility(cat, r.cancelReasonRaw)]
        : '-';
    const skus = r.items
      .filter((it) => it.item_type === 'sale')
      .map((it) => {
        const lk =
          it.sku && it.sku !== '-'
            ? lookupProductBySku(it.sku, catalogMap, it.nama_produk, it.size)
            : null;
        const nama =
          (lk?.found && lk.nama_produk ? lk.nama_produk : '') || it.nama_produk || it.sku;
        const size =
          (lk?.found && lk.size && lk.size !== '-' ? lk.size : '') ||
          (it.size && it.size !== '-' ? it.size : '');
        return `${nama}${size ? ` (${size})` : ''} [${it.sku} ×${it.qty}]`;
      })
      .join(' | ');
    lines.push(
      [
        r.dateKeyWib,
        r.orderNo,
        ANALYTICS_CHANNEL_LABELS[r.channel],
        r.outcome === 'cancelled'
          ? 'Batal'
          : r.outcome === 'returned'
            ? 'Retur'
            : r.outcome === 'completed'
              ? 'Selesai'
              : 'Aktif',
        r.courierNormalized,
        SERVICE_TIER_LABELS[r.serviceTier],
        r.totalQty,
        skus || '-',
        cat,
        resp,
        r.cancelReasonRaw || '-',
      ]
        .map(esc)
        .join(',')
    );
  }
  const safeName = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const fileName = `Rincian_${safeName || 'pesanan'}.csv`;
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
