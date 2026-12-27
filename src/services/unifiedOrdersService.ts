import { ManualShipmentOrder, ProductItem, UserSession } from '../types';
import { buildProductLookupMap, lookupProductBySku } from '../utils/productLookup';
import { isStandaloneArOrder } from '../utils/alterationUtils';
import {
  canAccessInternalRequestTab,
  hasPermission,
  isMarketingOnlySession,
  isStoreAccountSession,
  isSuperadmin,
} from './permissions';
import {
  fetchInternalRequestsData,
  INTERNAL_REQUEST_STATUS_META,
  InternalRequestShipment,
  patchInternalRequestTrackingNoDirect,
} from './internalRequestService';
import {
  fetchOnlineArchivePage,
  fetchOnlineOrders,
  getMarketplaceLabel,
  OnlineMarketplace,
  OnlineOrder,
  tokenizeOnlineOrderSearch,
  updateOnlineOrderTrackingNo,
} from './onlineFulfilmentService';
import {
  fetchManualShipments,
  updateShipmentResi,
} from './gasManualShipment';
import {
  fetchIgLiveOrdersFromSupabase,
  getStoredIgLiveGasUrl,
  getStoredIgLiveOrders,
  IGLiveOrder,
  IGLiveOrderStatus,
  postUpdateResiToGas,
  saveStoredIgLiveOrders,
  syncIgLiveOrdersToSupabase,
} from './igLiveService';
import {
  computeReturEffectiveStatus,
  getReturHandoverInfo,
  isReturMenungguPickup,
  fetchReturOrders,
  ReturBarangOrder,
  updateReturOrder,
} from './returBarangService';
import {
  fetchManualAlterPackingIndex,
  lookupManualAlterPackingInfo,
  ManualAlterPackingInfo,
} from './universalFulfilmentScanService';

export type UnifiedOrderChannel =
  | 'manual'
  | 'alter'
  | 'internal_request'
  | 'shopee'
  | 'tiktok'
  | 'website'
  | 'woocommerce'
  | 'iglive'
  | 'retur';

export type UnifiedOrderPhase =
  | 'siap_diproses'
  | 'sedang_diproses'
  | 'menunggu_pickup'
  | 'selesai'
  | 'kendala_batal';

export interface UnifiedOrderItemRow {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  note?: string;
  isReplacement?: boolean;
}

export interface UnifiedOrderRecord {
  uid: string;
  rawId: string;
  channel: UnifiedOrderChannel;
  channelLabel: string;
  subSourceLabel?: string;
  orderNo: string;
  referenceOrderNo?: string;
  trackingNo: string;
  courierName: string;
  dailySeqNo: number | null;
  dailySeqDate: string;
  batchId: string;
  phase: UnifiedOrderPhase;
  rawStatus: string;
  statusLabel: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  buyerUsername?: string;
  notes?: string;
  items: UnifiedOrderItemRow[];
  totalQty: number;
  createdAt: string;
  updatedAt: string;
  sortTs: number;
  canUpdateResi: boolean;
  rawOnline?: OnlineOrder;
  rawManual?: ManualShipmentOrder;
  rawIgLive?: IGLiveOrder;
  rawRetur?: ReturBarangOrder;
}

export const ALL_UNIFIED_CHANNELS: UnifiedOrderChannel[] = [
  'manual',
  'alter',
  'internal_request',
  'shopee',
  'tiktok',
  'website',
  'woocommerce',
  'iglive',
  'retur',
];

export const UNIFIED_CHANNEL_META: Record<
  UnifiedOrderChannel,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
  }
> = {
  manual: {
    label: 'Manual Shipment',
    shortLabel: 'Manual',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  alter: {
    label: 'Alter / Permak',
    shortLabel: 'Alter',
    badgeClass:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  },
  internal_request: {
    label: 'Internal Request',
    shortLabel: 'Internal',
    badgeClass:
      'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800',
  },
  shopee: {
    label: 'Shopee',
    shortLabel: 'Shopee',
    badgeClass:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  },
  tiktok: {
    label: 'TikTok & Tokopedia',
    shortLabel: 'TikTok',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  website: {
    label: 'Website',
    shortLabel: 'Website',
    badgeClass:
      'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
  },
  woocommerce: {
    label: 'WooCommerce',
    shortLabel: 'Woo',
    badgeClass:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  },
  iglive: {
    label: 'IG Live',
    shortLabel: 'IG Live',
    badgeClass:
      'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800',
  },
  retur: {
    label: 'Retur Barang',
    shortLabel: 'Retur',
    badgeClass:
      'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
  },
};

export const UNIFIED_PHASE_META: Record<
  UnifiedOrderPhase,
  {
    label: string;
    badgeClass: string;
  }
> = {
  siap_diproses: {
    label: 'Siap Diproses',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  sedang_diproses: {
    label: 'Sedang Diproses',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  menunggu_pickup: {
    label: 'Menunggu Pickup/Drop',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  selesai: {
    label: 'Selesai / Dikirim',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  kendala_batal: {
    label: 'Kendala / Batal',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};

/**
 * Resolves which order channels the active session may view inside Tab "Semua Pesanan".
 * Store accounts (choco*, role=store/outlet/toko, or store_code/store_name assigned) are ALWAYS blocked ([]).
 */
export function resolveAllowedUnifiedChannels(
  session: UserSession | null
): UnifiedOrderChannel[] {
  if (!session || isStoreAccountSession(session)) return [];

  if (isSuperadmin(session)) {
    return [...ALL_UNIFIED_CHANNELS];
  }

  const allowed: UnifiedOrderChannel[] = [];
  if (hasPermission(session, 'tab_ops_pesanan_manual_shipment')) {
    allowed.push('manual', 'alter');
  }
  if (!isMarketingOnlySession(session) && canAccessInternalRequestTab(session)) {
    allowed.push('internal_request');
  }
  if (hasPermission(session, 'tab_ops_pesanan_shopee')) {
    allowed.push('shopee');
  }
  if (hasPermission(session, 'tab_ops_pesanan_tiktok')) {
    allowed.push('tiktok');
  }
  if (hasPermission(session, 'tab_ops_pesanan_website')) {
    allowed.push('website');
  }
  if (hasPermission(session, 'tab_ops_pesanan_woocommerce')) {
    allowed.push('woocommerce');
  }
  if (hasPermission(session, 'tab_ops_pesanan_iglive')) {
    allowed.push('iglive');
  }
  if (
    hasPermission(session, 'tab_ops_resolusi_retur') ||
    hasPermission(session, 'menu_ops_resolusi')
  ) {
    allowed.push('retur');
  }

  return allowed;
}

/**
 * Determines whether the "Semua Pesanan" combined tab should appear and become default.
 * Strictly FALSE for Store accounts and single-channel/unauthorized users.
 */
export function canAccessUnifiedAllOrdersTab(session: UserSession | null): boolean {
  if (!session || isStoreAccountSession(session)) return false;
  if (isSuperadmin(session)) return true;
  return resolveAllowedUnifiedChannels(session).length >= 2;
}

function parseTimestampMs(...candidates: Array<string | undefined | null>): number {
  for (const raw of candidates) {
    if (!raw) continue;
    const str = String(raw).trim();
    if (!str || str === '-') continue;
    const normalized = str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str;
    const ms = Date.parse(normalized);
    if (!Number.isNaN(ms)) return ms;
  }
  return 0;
}

function cleanResiValue(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s || s === '-' || s === '0') return '';
  return s;
}

function resolveItemWithCatalog(
  rawSku: string | undefined,
  rawName: string | undefined,
  rawSize: string | undefined,
  catalogLookup: Map<string, ProductItem>
): { sku: string; nama_produk: string; size: string } {
  const cleanSku = String(rawSku || '').trim().toUpperCase();
  const lookup = cleanSku
    ? lookupProductBySku(cleanSku, catalogLookup, rawName || '', rawSize || '')
    : null;

  const resolvedName =
    (lookup?.found && lookup.nama_produk ? lookup.nama_produk : '') ||
    String(rawName || '').trim() ||
    cleanSku ||
    'Produk';
  const resolvedSize =
    (lookup?.found && lookup.size && lookup.size !== '-' ? lookup.size : '') ||
    String(rawSize || '').trim() ||
    '-';

  return {
    sku: cleanSku || '-',
    nama_produk: resolvedName,
    size: resolvedSize,
  };
}

export function normalizeOnlineToUnified(
  o: OnlineOrder,
  catalogLookup: Map<string, ProductItem>
): UnifiedOrderRecord {
  const mp = String(o.marketplace || 'shopee').toLowerCase();
  const channel: UnifiedOrderChannel =
    mp === 'tiktok' || mp === 'website' || mp === 'woocommerce' ? mp : 'shopee';

  let phase: UnifiedOrderPhase = 'siap_diproses';
  let statusLabel = 'Siap Diproses';
  switch (o.wms_status) {
    case 'new':
      phase = 'siap_diproses';
      statusLabel = 'Siap Diproses';
      break;
    case 'preorder':
      phase = 'siap_diproses';
      statusLabel = 'Pre-order';
      break;
    case 'processing':
      phase = 'sedang_diproses';
      statusLabel = 'Sedang Diproses';
      break;
    case 'packed':
      phase = 'sedang_diproses';
      statusLabel = 'Sudah Packing';
      break;
    case 'ready_pickup':
      phase = 'menunggu_pickup';
      statusLabel = 'Menunggu Pickup/Drop';
      break;
    case 'handed_over':
      phase = 'selesai';
      statusLabel = 'Selesai / Diserahkan';
      break;
    case 'pending':
      phase = 'kendala_batal';
      statusLabel = 'Pending';
      break;
    case 'hold':
      phase = 'kendala_batal';
      statusLabel = 'On Hold';
      break;
    case 'check':
      phase = 'kendala_batal';
      statusLabel = 'Perlu Dicek';
      break;
    case 'cancelled':
      phase = 'kendala_batal';
      statusLabel = 'Batal';
      break;
    case 'returned':
      phase = 'kendala_batal';
      statusLabel = 'Pengembalian';
      break;
    default:
      phase = 'siap_diproses';
      statusLabel = o.marketplace_status || 'Siap Diproses';
  }

  let subSourceLabel: string | undefined;
  if (channel === 'tiktok') {
    const src = String(o.order_source || '').toLowerCase();
    if (src.includes('tokopedia')) subSourceLabel = 'Tokopedia';
    else if (src.includes('tiktok')) subSourceLabel = 'TikTok';
  }

  const rawItems = Array.isArray(o.items) ? o.items : [];
  const items: UnifiedOrderItemRow[] = rawItems.map((it) => {
    const resolved = resolveItemWithCatalog(it.sku, it.nama_produk, it.size, catalogLookup);
    return {
      sku: resolved.sku,
      nama_produk: resolved.nama_produk,
      size: resolved.size,
      qty: Math.max(1, Number(it.qty) || 1),
    };
  });
  const totalQty = items.reduce((sum, it) => sum + it.qty, 0);

  const createdAt = o.paid_at || o.order_created_at || o.created_at || '';
  const updatedAt = o.updated_at || createdAt;

  return {
    uid: `${channel}:${o.id}`,
    rawId: o.id,
    channel,
    channelLabel: getMarketplaceLabel(mp as OnlineMarketplace),
    subSourceLabel,
    orderNo: o.order_no || o.id,
    trackingNo: cleanResiValue(o.tracking_no),
    courierName: String(o.courier_name || o.courier_raw || '').trim() || '-',
    dailySeqNo: typeof o.daily_seq_no === 'number' ? o.daily_seq_no : null,
    dailySeqDate: String(o.daily_seq_date || '').trim(),
    batchId: String(o.batch_id || '').trim(),
    phase,
    rawStatus: o.wms_status,
    statusLabel,
    customerName: String(o.recipient_name || o.buyer_username || '-').trim(),
    customerPhone: String(o.recipient_phone || '').trim(),
    customerAddress: [o.shipping_address, o.city, o.province].filter(Boolean).join(', '),
    buyerUsername: o.buyer_username || undefined,
    notes: [o.buyer_note, o.seller_note, o.hold_reason, o.cancel_reason, o.pending_reason]
      .filter(Boolean)
      .join(' · ') || undefined,
    items,
    totalQty,
    createdAt,
    updatedAt,
    sortTs: parseTimestampMs(updatedAt, createdAt),
    canUpdateResi:
      (channel === 'website' || channel === 'woocommerce') &&
      !['cancelled', 'returned'].includes(o.wms_status),
    rawOnline: o,
  };
}

export function normalizeManualToUnified(
  o: ManualShipmentOrder,
  catalogLookup: Map<string, ProductItem>,
  packingIndex?: Map<string, ManualAlterPackingInfo> | null
): UnifiedOrderRecord | null {
  const orderNo = String(o.no_pesanan || o.id || '').trim();
  const upperNo = orderNo.toUpperCase();
  const rawStatus = String(o.status || 'diterima').toLowerCase();
  if (upperNo.startsWith('RTR-') || rawStatus === 'deleted') return null;

  const isAlter = isStandaloneArOrder(o);
  const channel: UnifiedOrderChannel = isAlter ? 'alter' : 'manual';
  const hasPackingData =
    Boolean(o.is_packed || o.packed_at || o.packing_no) ||
    Boolean(lookupManualAlterPackingInfo(packingIndex, o));

  let phase: UnifiedOrderPhase = 'siap_diproses';
  let statusLabel = 'Belum Terima WH';
  switch (rawStatus) {
    case 'diterima':
      if (hasPackingData) {
        phase = 'menunggu_pickup';
        statusLabel = 'Menunggu Pickup/Drop';
      } else {
        phase = 'siap_diproses';
        statusLabel = 'Belum Terima WH';
      }
      break;
    case 'diproses':
      if (hasPackingData) {
        phase = 'menunggu_pickup';
        statusLabel = 'Menunggu Pickup/Drop';
      } else {
        phase = 'sedang_diproses';
        statusLabel = 'Sedang Diproses';
      }
      break;
    case 'dikirim':
      phase = 'selesai';
      statusLabel = 'Dikirim';
      break;
    case 'selesai':
    case 'diambil':
      phase = 'selesai';
      statusLabel = rawStatus === 'diambil' ? 'Diambil Customer' : 'Selesai';
      break;
    case 'batal':
      phase = 'kendala_batal';
      statusLabel = 'Batal';
      break;
    default:
      phase = hasPackingData ? 'menunggu_pickup' : 'siap_diproses';
      statusLabel = hasPackingData ? 'Menunggu Pickup/Drop' : (o.status || 'Diterima');
  }

  const rawItems = Array.isArray(o.items) ? o.items : [];
  const items: UnifiedOrderItemRow[] = rawItems.map((it) => {
    const resolved = resolveItemWithCatalog(it.sku, it.nama_produk, it.size, catalogLookup);
    return {
      sku: resolved.sku,
      nama_produk: resolved.nama_produk,
      size: resolved.size,
      qty: Math.max(1, Number(it.qty) || 1),
      note: it.item_status === 'sold_out' ? 'Sold Out' : it.item_status === 'cancelled' ? 'Dibatalkan' : undefined,
    };
  });
  const totalQty = items.reduce((sum, it) => sum + it.qty, 0);
  const createdAt = o.created_at || '';
  const updatedAt = (o as any).updated_at || createdAt;

  return {
    uid: `${channel}:${o.id || orderNo}`,
    rawId: String(o.id || orderNo),
    channel,
    channelLabel: UNIFIED_CHANNEL_META[channel].label,
    subSourceLabel: o.nama_pengirim || undefined,
    orderNo,
    trackingNo: cleanResiValue(o.no_resi),
    courierName: String(o.jasa_kirim || '').trim() || '-',
    dailySeqNo: typeof o.daily_seq_no === 'number' ? o.daily_seq_no : null,
    dailySeqDate: String(o.daily_seq_date || '').trim(),
    batchId: String(o.batch_id || '').trim(),
    phase,
    rawStatus,
    statusLabel,
    customerName: String(o.nama_tujuan || o.nama_pengirim || '-').trim(),
    customerPhone: String(o.no_telp_tujuan || o.no_telp_store || '').trim(),
    customerAddress: String(o.alamat_tujuan || '').trim(),
    notes: String(o.notes_paket || '').replace(/\[META:[\s\S]*$/i, '').trim() || undefined,
    items,
    totalQty,
    createdAt,
    updatedAt,
    sortTs: parseTimestampMs(updatedAt, createdAt),
    canUpdateResi: rawStatus !== 'batal',
    rawManual: o,
  };
}

export function normalizeIgLiveToUnified(
  o: IGLiveOrder,
  catalogLookup: Map<string, ProductItem>
): UnifiedOrderRecord {
  const rawStatus = String(o.status || 'siap_diproses').toLowerCase();
  let phase: UnifiedOrderPhase = 'siap_diproses';
  let statusLabel = 'Siap Diproses';

  if (rawStatus === 'siap_diproses' || rawStatus === 'belum_bayar') {
    phase = 'siap_diproses';
    statusLabel = rawStatus === 'belum_bayar' ? 'Belum Bayar' : 'Siap Diproses';
  } else if (rawStatus === 'diproses' || rawStatus === 'sedang_diproses' || rawStatus === 'packing') {
    phase = 'sedang_diproses';
    statusLabel = 'Sedang Diproses';
  } else if (rawStatus === 'siap_kirim' || rawStatus === 'menunggu_pickup') {
    phase = 'menunggu_pickup';
    statusLabel = 'Menunggu Pickup/Drop';
  } else if (rawStatus === 'dikirim' || rawStatus === 'selesai') {
    phase = 'selesai';
    statusLabel = rawStatus === 'selesai' ? 'Selesai' : 'Dikirim';
  } else if (rawStatus === 'batal' || rawStatus === 'cancelled' || rawStatus === 'pending' || rawStatus === 'hold') {
    phase = 'kendala_batal';
    statusLabel = rawStatus === 'batal' || rawStatus === 'cancelled' ? 'Batal' : 'Pending';
  }

  const rawItems = Array.isArray(o.items) ? o.items : [];
  const items: UnifiedOrderItemRow[] = rawItems.map((it) => {
    const resolved = resolveItemWithCatalog(it.sku, it.nama_produk, it.size, catalogLookup);
    return {
      sku: resolved.sku,
      nama_produk: resolved.nama_produk,
      size: resolved.size,
      qty: Math.max(1, Number(it.qty) || 1),
    };
  });
  const totalQty = items.reduce((sum, it) => sum + it.qty, 0);
  const createdAt = o.created_at || o.tanggal || '';
  const updatedAt = o.updated_at || createdAt;

  return {
    uid: `iglive:${o.id || o.no_pesanan}`,
    rawId: String(o.id || o.no_pesanan),
    channel: 'iglive',
    channelLabel: 'IG Live',
    subSourceLabel: o.session_live || undefined,
    orderNo: o.no_pesanan || o.id,
    trackingNo: cleanResiValue(o.no_resi),
    courierName: [o.ekspedisi, o.layanan].filter(Boolean).join(' ') || '-',
    dailySeqNo: typeof o.daily_seq_no === 'number' ? o.daily_seq_no : null,
    dailySeqDate: String(o.daily_seq_date || '').trim(),
    batchId: String(o.batch_id || '').trim(),
    phase,
    rawStatus,
    statusLabel,
    customerName: String(o.nama_pembeli || o.username_ig || '-').trim(),
    customerPhone: String(o.no_telp || '').trim(),
    customerAddress: [o.alamat_lengkap, o.kota_kabupaten, o.provinsi].filter(Boolean).join(', '),
    buyerUsername: o.username_ig || undefined,
    notes: [o.catatan, o.alasan_batal].filter(Boolean).join(' · ') || undefined,
    items,
    totalQty,
    createdAt,
    updatedAt,
    sortTs: parseTimestampMs(updatedAt, createdAt),
    canUpdateResi: rawStatus !== 'batal' && rawStatus !== 'cancelled',
    rawIgLive: o,
  };
}

export function normalizeReturToUnified(
  o: ReturBarangOrder,
  catalogLookup: Map<string, ProductItem>
): UnifiedOrderRecord | null {
  if (String(o.status || '').toUpperCase() === 'DELETED') return null;

  const effective = computeReturEffectiveStatus(o);
  let phase: UnifiedOrderPhase = 'siap_diproses';
  let statusLabel = 'Retur Masuk';
  if (effective === 'diterima') {
    phase = 'siap_diproses';
    statusLabel = 'Retur Baru';
  } else if (effective === 'diproses' && isReturMenungguPickup(o)) {
    phase = 'menunggu_pickup';
    statusLabel = 'Menunggu Pickup/Drop';
  } else if (effective === 'diproses') {
    phase = 'sedang_diproses';
    statusLabel = 'Diproses Gudang';
  } else if (effective === 'dikirim') {
    phase = 'selesai';
    statusLabel =
      getReturHandoverInfo(o).isHandedOver && !cleanResiValue(o.no_resi)
        ? 'Serah Terima Kurir'
        : 'Pengganti Dikirim';
  } else if (effective === 'batal') {
    phase = 'kendala_batal';
    statusLabel = 'Batal';
  }

  // Per GEMINI.md §9, replacement items (produk_pengganti) are picked/shipped out
  const replacementItems = Array.isArray(o.produk_pengganti) ? o.produk_pengganti : [];
  const sourceItems =
    replacementItems.length > 0
      ? replacementItems.map((it) => {
          const resolved = resolveItemWithCatalog(it.sku, it.nama_produk, it.size, catalogLookup);
          return {
            sku: resolved.sku,
            nama_produk: resolved.nama_produk,
            size: resolved.size,
            qty: Math.max(1, Number(it.qty) || 1),
            isReplacement: true,
          };
        })
      : (Array.isArray(o.produk_pesanan) ? o.produk_pesanan : []).map((it) => {
          const resolved = resolveItemWithCatalog(it.sku, it.nama_produk, it.size, catalogLookup);
          return {
            sku: resolved.sku,
            nama_produk: resolved.nama_produk,
            size: resolved.size,
            qty: Math.max(1, Number(it.qty) || 1),
            isReplacement: false,
          };
        });

  const totalQty = sourceItems.reduce((sum, it) => sum + it.qty, 0);
  const createdAt = o.created_at || '';
  const updatedAt = o.updated_at || o.tanggal_kirim_resi || createdAt;

  return {
    uid: `retur:${o.id || o.no_retur}`,
    rawId: String(o.id || o.no_retur),
    channel: 'retur',
    channelLabel: 'Retur Barang',
    subSourceLabel: o.outlet_order || undefined,
    orderNo: o.no_retur,
    referenceOrderNo: o.no_pesanan_asal || undefined,
    trackingNo: cleanResiValue(o.no_resi),
    courierName: String(o.opsi_pengiriman || '').trim() || '-',
    dailySeqNo: null,
    dailySeqDate: '',
    batchId: String(o.no_sj_gudang_retur || '').trim(),
    phase,
    rawStatus: effective,
    statusLabel,
    customerName: String(o.nama_customer || '-').trim(),
    customerPhone: String(o.no_hp || '').trim(),
    customerAddress: String(o.alamat_lengkap || '').trim(),
    notes: [o.alasan_retur, o.catatan_internal, o.alasan_batal].filter(Boolean).join(' · ') || undefined,
    items: sourceItems,
    totalQty,
    createdAt,
    updatedAt,
    sortTs: parseTimestampMs(updatedAt, createdAt),
    canUpdateResi: effective !== 'batal',
    rawRetur: o,
  };
}

export async function fetchUnifiedOrders(params: {
  allowedChannels: UnifiedOrderChannel[];
  productCatalog: ProductItem[];
  forceRefresh?: boolean;
}): Promise<{
  orders: UnifiedOrderRecord[];
  channelErrors: Partial<Record<UnifiedOrderChannel, string>>;
}> {
  const { allowedChannels, productCatalog, forceRefresh = false } = params;
  if (!allowedChannels || allowedChannels.length === 0) {
    return { orders: [], channelErrors: {} };
  }

  const catalogLookup = buildProductLookupMap(productCatalog);
  const allowedSet = new Set<UnifiedOrderChannel>(allowedChannels);
  const channelErrors: Partial<Record<UnifiedOrderChannel, string>> = {};
  const records: UnifiedOrderRecord[] = [];

  const tasks: Array<Promise<void>> = [];

  if (allowedSet.has('manual') || allowedSet.has('alter')) {
    tasks.push(
      Promise.all([
        fetchManualShipments(forceRefresh),
        fetchManualAlterPackingIndex(forceRefresh).catch(() => new Map<string, ManualAlterPackingInfo>()),
      ])
        .then(([rows, packingIndex]) => {
          for (const row of rows) {
            const norm = normalizeManualToUnified(row, catalogLookup, packingIndex);
            if (!norm) continue;
            if (allowedSet.has(norm.channel)) {
              records.push(norm);
            }
          }
        })
        .catch((err: unknown) => {
          const msg = (err as Error)?.message || 'Gagal memuat Manual/Alter';
          if (allowedSet.has('manual')) channelErrors.manual = msg;
          if (allowedSet.has('alter')) channelErrors.alter = msg;
        })
    );
  }

  const onlineMps: OnlineMarketplace[] = (['shopee', 'tiktok', 'website', 'woocommerce'] as const).filter(
    (mp) => allowedSet.has(mp)
  );
  for (const mp of onlineMps) {
    tasks.push(
      fetchOnlineOrders(forceRefresh, mp)
        .then((res) => {
          for (const o of res.orders || []) {
            records.push(normalizeOnlineToUnified(o, catalogLookup));
          }
        })
        .catch((err: unknown) => {
          channelErrors[mp] = (err as Error)?.message || `Gagal memuat ${getMarketplaceLabel(mp)}`;
        })
    );
  }

  if (allowedSet.has('iglive')) {
    tasks.push(
      fetchIgLiveOrdersFromSupabase(forceRefresh)
        .then((rows) => {
          for (const o of rows) {
            records.push(normalizeIgLiveToUnified(o, catalogLookup));
          }
        })
        .catch((err: unknown) => {
          channelErrors.iglive = (err as Error)?.message || 'Gagal memuat IG Live';
        })
    );
  }

  if (allowedSet.has('retur')) {
    tasks.push(
      fetchReturOrders(forceRefresh)
        .then((rows) => {
          for (const r of rows) {
            const norm = normalizeReturToUnified(r, catalogLookup);
            if (norm) records.push(norm);
          }
        })
        .catch((err: unknown) => {
          channelErrors.retur = (err as Error)?.message || 'Gagal memuat Retur Barang';
        })
    );
  }

  if (allowedSet.has('internal_request')) {
    tasks.push(
      fetchInternalRequestsData(forceRefresh)
        .then((ds) => {
          for (const s of ds.shipments || []) {
            if (s.wms_status === 'draft') continue;
            const norm = normalizeInternalRequestToUnified(s, catalogLookup);
            if (norm) records.push(norm);
          }
        })
        .catch((err: unknown) => {
          channelErrors.internal_request =
            (err as Error)?.message || 'Gagal memuat Internal Request';
        })
    );
  }

  await Promise.allSettled(tasks);

  // Dedupe by uid and sort newest first
  const byUid = new Map<string, UnifiedOrderRecord>();
  for (const rec of records) {
    if (!byUid.has(rec.uid)) {
      byUid.set(rec.uid, rec);
    }
  }
  const sorted = Array.from(byUid.values()).sort((a, b) => b.sortTs - a.sortTs);

  return { orders: sorted, channelErrors };
}

/**
 * Explicit on-demand server archive lookup for Marketplace orders (Shopee, TikTok, Website, WooCommerce).
 * Triggered ONLY when user explicitly clicks "Cari Arsip Lama", never on keystroke.
 */
export async function searchUnifiedOnlineArchive(params: {
  allowedChannels: UnifiedOrderChannel[];
  query: string;
  productCatalog: ProductItem[];
}): Promise<UnifiedOrderRecord[]> {
  const q = String(params.query || '').trim();
  if (q.length < 3) return [];

  const catalogLookup = buildProductLookupMap(params.productCatalog);
  const onlineMps: OnlineMarketplace[] = (['shopee', 'tiktok', 'website', 'woocommerce'] as const).filter(
    (mp) => params.allowedChannels.includes(mp)
  );
  if (onlineMps.length === 0) return [];

  const results = await Promise.allSettled(
    onlineMps.map((mp) =>
      fetchOnlineArchivePage({
        status: 'all',
        marketplace: mp,
        search: q,
        page: 1,
        pageSize: 25,
      })
    )
  );

  const hits: UnifiedOrderRecord[] = [];
  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    for (const o of res.value.rows || []) {
      hits.push(normalizeOnlineToUnified(o, catalogLookup));
    }
  }
  return hits;
}

export function matchesUnifiedOrderSearch(
  order: UnifiedOrderRecord,
  rawQuery: string,
  catalogLookup?: Map<string, ProductItem>
): boolean {
  const tokens = tokenizeOnlineOrderSearch(rawQuery);
  if (tokens.length === 0) return true;

  const targets: string[] = [
    order.orderNo,
    order.referenceOrderNo || '',
    order.trackingNo,
    order.batchId,
    order.dailySeqNo ? `#${order.dailySeqNo}` : '',
    order.channelLabel,
    order.subSourceLabel || '',
    order.customerName,
    order.buyerUsername || '',
    order.customerPhone,
    order.courierName,
    order.statusLabel,
    order.notes || '',
  ];

  for (const it of order.items) {
    targets.push(it.sku, it.nama_produk, it.size);
    if (catalogLookup && it.sku && it.sku !== '-') {
      const m = catalogLookup.get(it.sku.toUpperCase());
      if (m) {
        targets.push(String(m.n || ''), String(m.k || ''));
      }
    }
  }

  const hay = targets.join(' ').toLowerCase();
  return tokens.every((tok) => hay.includes(tok.toLowerCase()));
}

export async function updateUnifiedOrderResi(params: {
  order: UnifiedOrderRecord;
  newResi: string;
  actor: string;
  markIgLiveShipped?: boolean;
  returInvoiceReturn?: string;
  catalogLookup?: Map<string, ProductItem>;
}): Promise<{
  success: boolean;
  updatedOrder?: UnifiedOrderRecord;
  message: string;
}> {
  const { order, actor, markIgLiveShipped = false, returInvoiceReturn = '' } = params;
  const cleanResi = String(params.newResi || '').trim().toUpperCase();
  const catalogLookup = params.catalogLookup || buildProductLookupMap([]);
  const nowIso = new Date().toISOString();

  if (order.channel === 'shopee' || order.channel === 'tiktok') {
    return {
      success: false,
      message: `Pesanan ${order.channelLabel} memakai resi otomatis marketplace dan tidak mendukung input resi manual.`,
    };
  }

  if (order.channel === 'website' || order.channel === 'woocommerce') {
    const mp = order.channel as OnlineMarketplace;
    const cached = await fetchOnlineOrders(false, mp);
    const sourceList = cached.orders.some((o) => o.id === order.rawId)
      ? cached.orders
      : order.rawOnline
        ? [order.rawOnline, ...cached.orders]
        : cached.orders;

    const updatedList = await updateOnlineOrderTrackingNo(
      order.rawId,
      cleanResi,
      sourceList,
      actor
    );
    const updatedOnline = updatedList.find((o) => o.id === order.rawId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('wms_online_orders_mutated', {
          detail: { marketplaces: [mp], orderIds: [order.rawId] },
        })
      );
    }
    return {
      success: true,
      updatedOrder: updatedOnline
        ? normalizeOnlineToUnified(updatedOnline, catalogLookup)
        : { ...order, trackingNo: cleanResi, updatedAt: nowIso, sortTs: Date.now() },
      message: cleanResi
        ? `Resi ${order.orderNo} diperbarui menjadi ${cleanResi}.`
        : `Resi ${order.orderNo} dikosongkan.`,
    };
  }

  if (order.channel === 'internal_request') {
    await patchInternalRequestTrackingNoDirect(order.orderNo, cleanResi, actor);
    return {
      success: true,
      updatedOrder: { ...order, trackingNo: cleanResi, updatedAt: nowIso, sortTs: Date.now() },
      message: cleanResi
        ? `Resi Internal Request ${order.orderNo} diperbarui (${cleanResi}).`
        : `Resi Internal Request ${order.orderNo} dikosongkan.`,
    };
  }

  if (order.channel === 'manual' || order.channel === 'alter') {
    const ok = await updateShipmentResi(order.rawId || order.orderNo, cleanResi);
    if (!ok) {
      return {
        success: false,
        message: `Gagal memperbarui resi ${order.orderNo}.`,
      };
    }
    const nextManual: ManualShipmentOrder = {
      ...(order.rawManual || ({} as ManualShipmentOrder)),
      id: order.rawId,
      no_pesanan: order.orderNo,
      no_resi: cleanResi,
      status: cleanResi ? 'dikirim' : 'diproses',
    };
    return {
      success: true,
      updatedOrder: normalizeManualToUnified(nextManual, catalogLookup) || {
        ...order,
        trackingNo: cleanResi,
        phase: cleanResi ? 'selesai' : 'sedang_diproses',
        statusLabel: cleanResi ? 'Dikirim' : 'Sedang Diproses',
        updatedAt: nowIso,
        sortTs: Date.now(),
      },
      message: cleanResi
        ? `Resi ${order.orderNo} disimpan (${cleanResi}).`
        : `Resi ${order.orderNo} dikosongkan.`,
    };
  }

  if (order.channel === 'iglive' && order.rawIgLive) {
    const current = order.rawIgLive;
    const nextStatus: IGLiveOrderStatus =
      markIgLiveShipped &&
      cleanResi &&
      (current.status === 'siap_diproses' || current.status === 'diproses')
        ? 'dikirim'
        : current.status;

    const updatedIg: IGLiveOrder = {
      ...current,
      no_resi: cleanResi || '-',
      status: nextStatus,
      updated_at: nowIso,
    };

    await syncIgLiveOrdersToSupabase([updatedIg]);
    try {
      const localList = getStoredIgLiveOrders();
      if (localList.length > 0) {
        const nextLocal = localList.map((it) =>
          it.id === updatedIg.id || it.no_pesanan === updatedIg.no_pesanan ? updatedIg : it
        );
        saveStoredIgLiveOrders(nextLocal);
      }
      const gasUrl = getStoredIgLiveGasUrl();
      if (gasUrl && cleanResi) {
        const gsheetStatus =
          nextStatus === 'dikirim'
            ? 'Dikirim'
            : nextStatus === 'selesai'
              ? 'Selesai'
              : nextStatus === 'diproses'
                ? 'Diproses'
                : 'Siap Diproses';
        postUpdateResiToGas(
          gasUrl,
          updatedIg.no_pesanan || updatedIg.id,
          cleanResi,
          gsheetStatus,
          updatedIg.ekspedisi,
          updatedIg.layanan
        ).catch(() => {});
      }
    } catch {
      // Best-effort local/GAS mirror; Supabase sync already succeeded
    }

    return {
      success: true,
      updatedOrder: normalizeIgLiveToUnified(updatedIg, catalogLookup),
      message: cleanResi
        ? `Resi IG Live ${order.orderNo} disimpan (${cleanResi}).`
        : `Resi IG Live ${order.orderNo} dikosongkan.`,
    };
  }

  if (order.channel === 'retur' && order.rawRetur) {
    if (!cleanResi) {
      return {
        success: false,
        message: 'Nomor resi pengiriman pengganti wajib diisi untuk pesanan Retur.',
      };
    }
    const current = order.rawRetur;
    const cleanInv = returInvoiceReturn.trim() || current.no_invoice_return || '';
    const updatedRetur: ReturBarangOrder = {
      ...current,
      no_resi: cleanResi,
      tanggal_kirim_resi: nowIso,
      no_invoice_return: cleanInv,
      invoice_return_updated_by: cleanInv
        ? current.invoice_return_updated_by || actor
        : current.invoice_return_updated_by,
      invoice_return_updated_at: cleanInv
        ? current.invoice_return_updated_at || nowIso
        : current.invoice_return_updated_at,
      status: 'dikirim',
      updated_at: nowIso,
      history_logs: [
        ...(current.history_logs || []),
        {
          id: `log-${Date.now()}`,
          timestamp: nowIso,
          actor,
          action: 'INPUT_RESI_SELESAI',
          details: `No. Resi Pengiriman diinput: ${cleanResi}${
            cleanInv ? ` (Invoice Return: ${cleanInv})` : ''
          } -> Retur Selesai`,
        },
      ],
    };

    const res = await updateReturOrder(updatedRetur);
    if (!res.success) {
      return {
        success: false,
        message: res.message || `Gagal memperbarui resi retur ${order.orderNo}.`,
      };
    }
    return {
      success: true,
      updatedOrder: normalizeReturToUnified(updatedRetur, catalogLookup) || order,
      message: `Resi pengganti ${order.orderNo} disimpan & retur ditandai Selesai.`,
    };
  }

  return {
    success: false,
    message: 'Kanal pesanan tidak mendukung pembaruan resi langsung.',
  };
}

function normalizeInternalRequestToUnified(
  s: InternalRequestShipment,
  catalogLookup: Map<string, ProductItem>
): UnifiedOrderRecord | null {
  if (!s || s.wms_status === 'draft') return null;
  let phase: UnifiedOrderPhase = 'siap_diproses';
  if (s.wms_status === 'processing') phase = 'sedang_diproses';
  else if (s.wms_status === 'ready_pickup') phase = 'menunggu_pickup';
  else if (s.wms_status === 'shipped' || s.wms_status === 'delivered') phase = 'selesai';
  else if (s.wms_status === 'on_hold' || s.wms_status === 'cancelled') phase = 'kendala_batal';

  const items: UnifiedOrderItemRow[] = (s.items || [])
    .filter((it) => it.item_status !== 'cancelled' && it.item_status !== 'sold_out')
    .map((it) => {
      if (it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG') {
        const resolved = resolveItemWithCatalog(it.sku, it.nama_produk, it.size, catalogLookup);
        return {
          sku: resolved.sku,
          nama_produk: resolved.nama_produk,
          size: resolved.size,
          qty: Math.max(1, Number(it.qty) || 1),
        };
      }
      return {
        sku: 'NON-CATALOG',
        nama_produk: it.nama_produk || 'Item Non-Jualan',
        size: it.size || '-',
        qty: Math.max(1, Number(it.qty) || 1),
      };
    });

  const totalQty = items.reduce((sum, it) => sum + it.qty, 0);
  const statusLabel = INTERNAL_REQUEST_STATUS_META[s.wms_status]?.label || s.wms_status;
  return {
    uid: `internal_request:${s.id || s.shipment_no}`,
    rawId: String(s.id || s.shipment_no),
    channel: 'internal_request',
    channelLabel: 'Internal Request',
    subSourceLabel: s.category || undefined,
    orderNo: s.shipment_no,
    referenceOrderNo: s.request_no || undefined,
    trackingNo: cleanResiValue(s.tracking_no),
    courierName: String(s.courier_name || '-').trim(),
    dailySeqNo: s.daily_seq_no ?? null,
    dailySeqDate: s.daily_seq_date || '',
    batchId: s.batch_id || '',
    phase,
    rawStatus: s.wms_status,
    statusLabel,
    customerName: String(s.recipient_name || '-').trim(),
    customerPhone: String(s.recipient_phone || '').trim(),
    customerAddress: String(s.recipient_address || '').trim(),
    buyerUsername: s.social_handle || undefined,
    notes: s.package_notes || undefined,
    items,
    totalQty,
    createdAt: s.created_at || '',
    updatedAt: s.updated_at || s.created_at || '',
    sortTs: parseTimestampMs(s.updated_at, s.created_at),
    canUpdateResi: s.wms_status !== 'cancelled',
  };
}
