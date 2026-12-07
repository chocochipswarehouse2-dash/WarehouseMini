import { ProductItem, PickingListItem } from '../types';
import {
  getAreaFromLokasi,
  getPickingPriority,
  generateUUID,
  supabaseFetch,
  fetchSupabaseWatermark,
  createPickingSuratJalanSupabase,
} from './supabase';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import { cleanProductName, extractSizeFromSku } from '../utils/sortUtils';
import { getGlobalProductCatalogMap, lookupProductBySku } from '../utils/productLookup';
import {
  getFonnteConfig,
  sendFonnteMessage,
  DEFAULT_ONLINE_PICKING_WA_GROUP,
} from './whatsapp';
import {
  SkuAvailabilityInfo,
  fetchLiveWarehouseAndStoreAvailability,
  fetchPickingRowsForOnlineBatches,
  sortPickingItemsByLocationPriority,
} from './onlineFulfilmentService';

export {
  generateUUID,
  fetchLiveWarehouseAndStoreAvailability,
  fetchPickingRowsForOnlineBatches,
  sortPickingItemsByLocationPriority,
};
export type { SkuAvailabilityInfo };

export type IGLiveOrderStatus =
  | 'menunggu_pembayaran'
  | 'siap_diproses'
  | 'diproses'
  | 'dikirim'
  | 'selesai'
  | 'batal';

export type IGLiveCourierGroup = 'INSTAN' | 'SAMEDAY' | 'JNE' | 'LAINNYA';

export const IGLIVE_COURIER_GROUP_ORDER: IGLiveCourierGroup[] = [
  'INSTAN',
  'SAMEDAY',
  'JNE',
  'LAINNYA',
];

export const IGLIVE_COURIER_GROUP_LABELS: Record<IGLiveCourierGroup, string> = {
  INSTAN: 'Instan',
  SAMEDAY: 'Same Day',
  JNE: 'JNE',
  LAINNYA: 'Lainnya',
};

export interface IGLiveOrderMeta {
  daily_seq_no?: number;
  daily_seq_date?: string;
  batch_id?: string;
  picking_invoice?: string;
  is_label_printed?: boolean;
  is_picking_printed?: boolean;
}

export interface IGLiveItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  harga?: number;
  lokasi?: string;
  area?: string;
  priority?: number;
  picked?: boolean;
  _igl_meta?: IGLiveOrderMeta;
}

export interface IGLiveOrder {
  id: string;
  no_pesanan: string;
  tanggal: string; // ISO string or YYYY-MM-DD HH:mm
  session_live?: string;
  username_ig: string;
  nama_pembeli: string;
  no_telp: string;
  alamat_lengkap: string;
  kota_kabupaten?: string;
  provinsi?: string;
  kode_pos?: string;

  // Ekspedisi
  ekspedisi: string;
  layanan?: string;
  no_resi: string;
  biaya_ongkir?: number;
  total_bayar?: number;

  status: IGLiveOrderStatus;
  alasan_batal?: string;
  catatan?: string;

  items: IGLiveItem[];

  // Daily Sequence, Batch & Print Tracking (persisted in items[0]._igl_meta without ALTER TABLE)
  daily_seq_no?: number;
  daily_seq_date?: string;
  batch_id?: string;
  picking_invoice?: string;
  is_label_printed?: boolean;
  is_picking_printed?: boolean;

  // Tracking
  waktu_picking?: string;
  petugas_picking?: string;
  is_picked?: boolean;
  waktu_packing?: string;
  petugas_packing?: string;
  waktu_kirim?: string;

  created_at?: string;
  updated_at?: string;
}

function packIgLiveItemsWithMeta(order: IGLiveOrder): IGLiveItem[] {
  const rawItems = Array.isArray(order.items) ? order.items : [];
  const meta: IGLiveOrderMeta = {};
  if (typeof order.daily_seq_no === 'number' && order.daily_seq_no > 0) meta.daily_seq_no = order.daily_seq_no;
  if (order.daily_seq_date) meta.daily_seq_date = order.daily_seq_date;
  if (order.batch_id) meta.batch_id = order.batch_id;
  if (order.picking_invoice) meta.picking_invoice = order.picking_invoice;
  if (order.is_label_printed) meta.is_label_printed = true;
  if (order.is_picking_printed) meta.is_picking_printed = true;
  const hasMeta = Object.keys(meta).length > 0;

  return rawItems.map((it, idx) => {
    const clean: IGLiveItem = { ...it };
    delete clean._igl_meta;
    if (idx === 0 && hasMeta) {
      clean._igl_meta = meta;
    }
    return clean;
  });
}

function unpackIgLiveMetaFromItems(rawItems: any[]): { items: IGLiveItem[]; meta: IGLiveOrderMeta } {
  const list = Array.isArray(rawItems) ? rawItems : [];
  let meta: IGLiveOrderMeta = {};
  const items: IGLiveItem[] = list.map((it: any) => {
    if (it && typeof it === 'object' && it._igl_meta && typeof it._igl_meta === 'object') {
      meta = { ...meta, ...it._igl_meta };
    }
    const clean = { ...(it || {}) };
    delete clean._igl_meta;
    return clean as IGLiveItem;
  });
  return { items, meta };
}

const STORAGE_KEY_ORDERS = 'chocochips_iglive_orders_v2';
const STORAGE_KEY_GAS_URL = 'chocochips_iglive_gas_url_v1';
const STORAGE_KEY_SHEET_NAME = 'chocochips_iglive_sheet_name_v1';

/**
 * Standard SKU Lookup dari Master Product Catalog
 * Menjamin nama produk dan size selalu sesuai standar master data, tanpa anomali.
 */
export function lookupMasterProduct(sku: string, catalog: ProductItem[]): {
  sku: string;
  nama_produk: string;
  size: string;
  lokasi: string;
  area: string;
  priority: number;
  harga?: number;
} {
  const cleanSku = (sku || '').trim().toUpperCase();
  let match = Array.isArray(catalog) ? catalog.find(
    (p) => (p.k || (p as any).sku || '').trim().toUpperCase() === cleanSku
  ) : undefined;

  // Exact fallback to global in-memory catalog Map
  if (!match) {
    const gMap = getGlobalProductCatalogMap();
    if (gMap) match = gMap.get(cleanSku);
  }

  if (match) {
    let rawLokasi = match.lokasi || '-';
    if (Array.isArray(match.locList) && match.locList.length > 0) {
      const validLocs = match.locList
        .map((l: any) => {
          if (typeof l === 'string') return { lokasi: l.trim().toUpperCase(), qty: 0 };
          return { lokasi: String(l?.lokasi || '').trim().toUpperCase(), qty: Number(l?.qty) || 0 };
        })
        .filter((l) => {
          if (!l.lokasi || l.lokasi === '-' || l.qty <= 0) return false;
          const locArea = getAreaFromLokasi(l.lokasi);
          return locArea !== 'Perbaikan' && locArea !== 'Anomali' && locArea !== 'Sortir' && getPickingPriority(l.lokasi, locArea) <= 4;
        })
        .sort((a, b) => {
          const pA = getPickingPriority(a.lokasi);
          const pB = getPickingPriority(b.lokasi);
          if (pA !== pB) return pA - pB;
          return b.qty - a.qty;
        });
      if (validLocs.length > 0) {
        rawLokasi = validLocs.map((l) => (l.qty > 0 ? `${l.lokasi} (${l.qty} pcs)` : l.lokasi)).join(', ');
      }
    }
    const primaryLoc = rawLokasi.split(',')[0]?.replace(/\s*\([^)]*\)\s*$/, '').trim() || rawLokasi;
    const area = getAreaFromLokasi(primaryLoc);
    const priority = getPickingPriority(primaryLoc, area);
    const rawName = match.n || match.p || (match as any).nama_produk || (match as any).nama || cleanSku;
    const standardName = cleanProductName(rawName);
    const catSize = match.s || (match as any).size || (match as any).variant || (match as any).ukuran;
    const standardSize = (catSize && catSize !== '-' ? catSize : extractSizeFromSku(cleanSku)) || '-';

    return {
      sku: match.k || (match as any).sku || cleanSku,
      nama_produk: standardName,
      size: standardSize,
      lokasi: rawLokasi,
      area,
      priority,
      harga: match.price || 0,
    };
  }

  // Fallback jika belum di catalog
  const extractedSize = extractSizeFromSku(cleanSku);
  const area = getAreaFromLokasi('-');
  return {
    sku: cleanSku,
    nama_produk: cleanSku,
    size: extractedSize !== '-' ? extractedSize : '-',
    lokasi: '-',
    area,
    priority: 4,
    harga: 0,
  };
}

/**
 * Generate Realistic Dummy Orders untuk IG Live
 */
export function getInitialDummyOrders(catalog: ProductItem[]): IGLiveOrder[] {
  // Ambil beberapa SKU dari catalog jika ada, atau gunakan default
  const getCatSku = (idx: number, fallback: { sku: string; nama: string; size: string; loc: string }) => {
    if (catalog && catalog.length > idx && catalog[idx].k) {
      const c = catalog[idx];
      return {
        sku: c.k,
        nama: c.n || c.p || c.k,
        size: c.s || 'M',
        loc: c.lokasi || 'A005',
      };
    }
    return fallback;
  };

  const p1 = getCatSku(0, { sku: 'DRS-VELVET-M', nama: 'Velvet Midnight Evening Dress', size: 'M', loc: 'A012' });
  const p2 = getCatSku(1, { sku: 'TOP-SILK-S', nama: 'Silk Bow Satin Blouse Ivory', size: 'S', loc: 'B024' });
  const p3 = getCatSku(2, { sku: 'PNT-WIDE-L', nama: 'Highwaist Pleated Trousers Cream', size: 'L', loc: 'A045' });
  const p4 = getCatSku(3, { sku: 'BLZ-CHIC-FREE', nama: 'Oversized Tweed Cropped Blazer', size: 'Free', loc: 'C018' });
  const p5 = getCatSku(4, { sku: 'BELT-GOLD-UNI', nama: 'Golden Chain Leather Waist Belt', size: 'All Size', loc: 'BELT002' });
  const p6 = getCatSku(5, { sku: 'KOL-BASIC-M', nama: 'Basic Linen Shirt Soft Pastel', size: 'M', loc: 'R015' });

  const now = new Date();
  const formatTime = (minusHours: number) => {
    const d = new Date(now.getTime() - minusHours * 3600 * 1000);
    return d.toISOString().replace('T', ' ').substring(0, 19);
  };

  return [
    {
      id: 'IGL-20261008-001',
      no_pesanan: 'IGL-20261008-001',
      tanggal: formatTime(2),
      session_live: 'Live Flash Drop Autumn 10.10',
      username_ig: '@clarashintaa_',
      nama_pembeli: 'Clara Shinta',
      no_telp: '081288992211',
      alamat_lengkap: 'Jl. Senopati No. 42B, Kebayoran Baru, Jakarta Selatan',
      kota_kabupaten: 'Jakarta Selatan',
      provinsi: 'DKI Jakarta',
      kode_pos: '12190',
      ekspedisi: 'J&T Express',
      layanan: 'Reguler',
      no_resi: 'JT98217349182',
      biaya_ongkir: 18000,
      total_bayar: 348000,
      status: 'siap_diproses',
      catatan: 'Kirim sebelum jam 3 sore ya kak, terima kasih!',
      items: [
        {
          sku: p1.sku,
          nama_produk: p1.nama,
          size: p1.size,
          qty: 1,
          harga: 250000,
          lokasi: p1.loc,
          area: getAreaFromLokasi(p1.loc),
          priority: getPickingPriority(p1.loc),
          picked: false,
        },
        {
          sku: p5.sku,
          nama_produk: p5.nama,
          size: p5.size,
          qty: 1,
          harga: 80000,
          lokasi: p5.loc,
          area: getAreaFromLokasi(p5.loc),
          priority: getPickingPriority(p5.loc),
          picked: false,
        },
      ],
    },
    {
      id: 'IGL-20261008-002',
      no_pesanan: 'IGL-20261008-002',
      tanggal: formatTime(3),
      session_live: 'Live Flash Drop Autumn 10.10',
      username_ig: '@anissa_boutique',
      nama_pembeli: 'Anissa Rahmawati',
      no_telp: '081399881122',
      alamat_lengkap: 'Cluster Graha Harmoni Blok B2 No. 8, BSD City, Tangerang Selatan',
      kota_kabupaten: 'Tangerang Selatan',
      provinsi: 'Banten',
      kode_pos: '15310',
      ekspedisi: 'SiCepat',
      layanan: 'BEST (Next Day)',
      no_resi: '002938174011',
      biaya_ongkir: 22000,
      total_bayar: 420000,
      status: 'diproses',
      waktu_picking: formatTime(1),
      petugas_picking: 'Ahmad Gudang',
      is_picked: true,
      catatan: 'Tolong packing bubble wrap rapi ya.',
      items: [
        {
          sku: p2.sku,
          nama_produk: p2.nama,
          size: p2.size,
          qty: 2,
          harga: 199000,
          lokasi: p2.loc,
          area: getAreaFromLokasi(p2.loc),
          priority: getPickingPriority(p2.loc),
          picked: true,
        },
      ],
    },
    {
      id: 'IGL-20261008-003',
      no_pesanan: 'IGL-20261008-003',
      tanggal: formatTime(5),
      session_live: 'Live Flash Drop Autumn 10.10',
      username_ig: '@nadia.febriana',
      nama_pembeli: 'Nadia Febriana',
      no_telp: '085712345678',
      alamat_lengkap: 'Jl. Riau No. 115, Bandung Wetan, Kota Bandung',
      kota_kabupaten: 'Kota Bandung',
      provinsi: 'Jawa Barat',
      kode_pos: '40115',
      ekspedisi: 'JNE Express',
      layanan: 'Reguler',
      no_resi: 'JNE8877112200',
      biaya_ongkir: 15000,
      total_bayar: 310000,
      status: 'dikirim',
      waktu_picking: formatTime(4),
      petugas_picking: 'Ahmad Gudang',
      is_picked: true,
      waktu_packing: formatTime(3),
      petugas_packing: 'Siti Packing',
      waktu_kirim: formatTime(2),
      items: [
        {
          sku: p3.sku,
          nama_produk: p3.nama,
          size: p3.size,
          qty: 1,
          harga: 295000,
          lokasi: p3.loc,
          area: getAreaFromLokasi(p3.loc),
          priority: getPickingPriority(p3.loc),
          picked: true,
        },
      ],
    },
    {
      id: 'IGL-20261008-004',
      no_pesanan: 'IGL-20261008-004',
      tanggal: formatTime(6),
      session_live: 'Live Evening Glam Session',
      username_ig: '@jessica_milla',
      nama_pembeli: 'Jessica Aurelia',
      no_telp: '081122334455',
      alamat_lengkap: 'Apartemen Menteng Park Tower Diamond Lt. 18 No. 05, Jakarta Pusat',
      kota_kabupaten: 'Jakarta Pusat',
      provinsi: 'DKI Jakarta',
      kode_pos: '10330',
      ekspedisi: 'SPX Express',
      layanan: 'Standard',
      no_resi: 'SPXID029482718',
      biaya_ongkir: 12000,
      total_bayar: 490000,
      status: 'siap_diproses',
      catatan: 'Titip di resepsionis lobi.',
      items: [
        {
          sku: p4.sku,
          nama_produk: p4.nama,
          size: p4.size,
          qty: 1,
          harga: 478000,
          lokasi: p4.loc,
          area: getAreaFromLokasi(p4.loc),
          priority: getPickingPriority(p4.loc),
          picked: false,
        },
      ],
    },
    {
      id: 'IGL-20261008-005',
      no_pesanan: 'IGL-20261008-005',
      tanggal: formatTime(8),
      session_live: 'Live Evening Glam Session',
      username_ig: '@maya.anggelia',
      nama_pembeli: 'Maya Anggelia',
      no_telp: '081988776655',
      alamat_lengkap: 'Perumahan Bukit Golf Mediterania Blok D8 No. 12, Pantai Indah Kapuk',
      kota_kabupaten: 'Jakarta Utara',
      provinsi: 'DKI Jakarta',
      kode_pos: '14470',
      ekspedisi: 'J&T Express',
      layanan: 'Reguler',
      no_resi: 'JT09812739182',
      biaya_ongkir: 18000,
      total_bayar: 238000,
      status: 'menunggu_pembayaran',
      catatan: 'Menunggu konfirmasi bukti transfer BCA',
      items: [
        {
          sku: p6.sku,
          nama_produk: p6.nama,
          size: p6.size,
          qty: 1,
          harga: 220000,
          lokasi: p6.loc,
          area: getAreaFromLokasi(p6.loc),
          priority: getPickingPriority(p6.loc),
          picked: false,
        },
      ],
    },
    {
      id: 'IGL-20261008-006',
      no_pesanan: 'IGL-20261008-006',
      tanggal: formatTime(12),
      session_live: 'Live Flash Drop Autumn 10.10',
      username_ig: '@fannytan__',
      nama_pembeli: 'Fanny Tanaka',
      no_telp: '082155443322',
      alamat_lengkap: 'Jl. Mayjend Sungkono No. 89, Dukuh Pakis, Surabaya',
      kota_kabupaten: 'Surabaya',
      provinsi: 'Jawa Timur',
      kode_pos: '60225',
      ekspedisi: 'JNE Express',
      layanan: 'YES',
      no_resi: 'JNE9911228833',
      biaya_ongkir: 35000,
      total_bayar: 585000,
      status: 'selesai',
      waktu_picking: formatTime(10),
      is_picked: true,
      waktu_packing: formatTime(9),
      waktu_kirim: formatTime(8),
      items: [
        {
          sku: p1.sku,
          nama_produk: p1.nama,
          size: p1.size,
          qty: 1,
          harga: 250000,
          lokasi: p1.loc,
          area: getAreaFromLokasi(p1.loc),
          priority: getPickingPriority(p1.loc),
          picked: true,
        },
        {
          sku: p3.sku,
          nama_produk: p3.nama,
          size: p3.size,
          qty: 1,
          harga: 295000,
          lokasi: p3.loc,
          area: getAreaFromLokasi(p3.loc),
          priority: getPickingPriority(p3.loc),
          picked: true,
        },
      ],
    },
    {
      id: 'IGL-20261008-007',
      no_pesanan: 'IGL-20261008-007',
      tanggal: formatTime(15),
      session_live: 'Live Flash Drop Autumn 10.10',
      username_ig: '@dewi_sari88',
      nama_pembeli: 'Dewi Sartika',
      no_telp: '081233449988',
      alamat_lengkap: 'Jl. Gatot Subroto No. 200, Semarang Selatan',
      kota_kabupaten: 'Semarang',
      provinsi: 'Jawa Tengah',
      kode_pos: '50241',
      ekspedisi: 'SiCepat',
      layanan: 'Reguler',
      no_resi: '-',
      biaya_ongkir: 16000,
      total_bayar: 215000,
      status: 'batal',
      alasan_batal: 'Permintaan pembeli: Salah pilih size dan transfer dibatalkan',
      items: [
        {
          sku: p2.sku,
          nama_produk: p2.nama,
          size: p2.size,
          qty: 1,
          harga: 199000,
          lokasi: p2.loc,
          area: getAreaFromLokasi(p2.loc),
          priority: getPickingPriority(p2.loc),
          picked: false,
        },
      ],
    },
  ];
}

/**
 * Validasi apakah sebuah string memiliki format UUID yang valid (8-4-4-4-12 hex)
 */
export function isValidUuid(str?: string | null): boolean {
  if (!str || typeof str !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
}

/**
 * Sinkronisasi daftar pesanan IG Live ke tabel Supabase public.ig_live_orders
 */
export async function syncIgLiveOrdersToSupabase(orders: IGLiveOrder[]): Promise<void> {
  if (!orders || orders.length === 0) return;
  try {
    const payload = orders
      .filter((o) => o && (o.no_pesanan || o.id))
      .map((o) => {
        const orderNo = String(o.no_pesanan || o.id).trim();
        let parsedDate = new Date().toISOString();
        if (o.tanggal) {
          const d = new Date(o.tanggal.replace(' ', 'T'));
          if (!isNaN(d.getTime())) parsedDate = d.toISOString();
        }
        return {
          no_pesanan: orderNo,
          tanggal: parsedDate,
          session_live: o.session_live || 'IG Live Session',
          username_ig: o.username_ig || '@customer',
          nama_pembeli: o.nama_pembeli || 'Customer IG',
          no_telp: o.no_telp || '',
          alamat_lengkap: o.alamat_lengkap || '',
          kota_kabupaten: o.kota_kabupaten || '',
          provinsi: o.provinsi || '',
          kode_pos: o.kode_pos || '',
          ekspedisi: o.ekspedisi || 'JNE',
          layanan: o.layanan || 'REG',
          no_resi: o.no_resi || '-',
          biaya_ongkir: Number(o.biaya_ongkir || 0),
          total_bayar: Number(o.total_bayar || 0),
          status: o.status || 'siap_diproses',
          alasan_batal: o.alasan_batal || '',
          catatan: o.catatan || '',
          items: packIgLiveItemsWithMeta(o),
          is_picked: !!o.is_picked,
          updated_at: new Date().toISOString(),
        };
      });

    if (payload.length === 0) return;

    await supabaseFetch(
      'ig_live_orders',
      'POST',
      payload,
      'on_conflict=no_pesanan'
    );
    invalidateIgLiveOrdersCache();
  } catch (err) {
    console.warn('[IGLIVE] Gagal sinkronisasi ke Supabase ig_live_orders:', err);
  }
}

const IDB_IG_LIVE_ORDERS_KEY = 'wms_ig_live_orders_v1';
const IG_LIVE_SWR_TTL_MS = 60_000;
let memoryIgLiveOrdersCache: IGLiveOrder[] | null = null;
let memoryIgLiveOrdersLastFetch = 0;
let memoryIgLiveOrdersWatermark = '';
let memoryIgLiveOrdersCount = 0;
let inflightIgLiveOrdersPromise: Promise<IGLiveOrder[]> | null = null;

interface IgLiveIdbSnapshot {
  orders: IGLiveOrder[];
  watermark: string;
  count: number;
  savedAt: number;
}

export function invalidateIgLiveOrdersCache(fullReset = false): void {
  memoryIgLiveOrdersLastFetch = 0;
  if (fullReset) {
    memoryIgLiveOrdersCache = null;
    memoryIgLiveOrdersWatermark = '';
    memoryIgLiveOrdersCount = 0;
    setLocalDbMeta(IDB_IG_LIVE_ORDERS_KEY, null).catch(() => {});
  }
}

function mapSupabaseIgLiveRow(r: any): IGLiveOrder {
  const { items, meta } = unpackIgLiveMetaFromItems(r.items);
  return {
    id: r.no_pesanan || r.id,
    no_pesanan: r.no_pesanan || r.id,
    tanggal: r.tanggal ? String(r.tanggal).substring(0, 19).replace('T', ' ') : '',
    session_live: r.session_live || 'IG Live Session',
    username_ig: r.username_ig || '@customer',
    nama_pembeli: r.nama_pembeli || 'Customer IG',
    no_telp: r.no_telp || '',
    alamat_lengkap: r.alamat_lengkap || '',
    kota_kabupaten: r.kota_kabupaten || '',
    provinsi: r.provinsi || '',
    kode_pos: r.kode_pos || '',
    ekspedisi: r.ekspedisi || 'JNE',
    layanan: r.layanan || 'REG',
    no_resi: r.no_resi || '-',
    biaya_ongkir: Number(r.biaya_ongkir || 0),
    total_bayar: Number(r.total_bayar || 0),
    status: (r.status || 'siap_diproses') as IGLiveOrderStatus,
    alasan_batal: r.alasan_batal || '',
    catatan: r.catatan || '',
    items,
    daily_seq_no: meta.daily_seq_no,
    daily_seq_date: meta.daily_seq_date,
    batch_id: meta.batch_id,
    picking_invoice: meta.picking_invoice,
    is_label_printed: meta.is_label_printed,
    is_picking_printed: meta.is_picking_printed,
    is_picked: !!r.is_picked,
    updated_at: r.updated_at,
  };
}

/**
 * Ambil daftar pesanan IG Live dari tabel Supabase public.ig_live_orders (SWR + IndexedDB + Watermark + Delta)
 */
export async function fetchIgLiveOrdersFromSupabase(forceRefresh = false): Promise<IGLiveOrder[]> {
  if (
    !forceRefresh &&
    memoryIgLiveOrdersCache &&
    Date.now() - memoryIgLiveOrdersLastFetch < IG_LIVE_SWR_TTL_MS
  ) {
    return memoryIgLiveOrdersCache;
  }
  if (!forceRefresh && inflightIgLiveOrdersPromise) {
    return inflightIgLiveOrdersPromise;
  }

  const runFetch = async (): Promise<IGLiveOrder[]> => {
    try {
      let baseOrders = memoryIgLiveOrdersCache;
      let baseWatermark = memoryIgLiveOrdersWatermark;
      let baseCount = memoryIgLiveOrdersCount;

      if ((!baseOrders || !baseWatermark || baseCount <= 0) && !forceRefresh) {
        const idbSnap = await getLocalDbMeta<IgLiveIdbSnapshot>(IDB_IG_LIVE_ORDERS_KEY);
        if (idbSnap && Array.isArray(idbSnap.orders)) {
          baseOrders = idbSnap.orders;
          baseWatermark = idbSnap.watermark || '';
          baseCount = Number(idbSnap.count) || 0;
          if (!memoryIgLiveOrdersCache) {
            memoryIgLiveOrdersCache = baseOrders;
            memoryIgLiveOrdersWatermark = baseWatermark;
            memoryIgLiveOrdersCount = baseCount;
          }
        }
      }

      let checkedWm: { latestMarker: string; totalCount: number } | null = null;
      if (!forceRefresh && baseOrders && baseWatermark && baseCount > 0) {
        checkedWm = await fetchSupabaseWatermark('ig_live_orders', 'updated_at');
        if (
          checkedWm &&
          checkedWm.totalCount === baseCount &&
          checkedWm.latestMarker === baseWatermark
        ) {
          memoryIgLiveOrdersCache = baseOrders;
          memoryIgLiveOrdersWatermark = baseWatermark;
          memoryIgLiveOrdersCount = baseCount;
          memoryIgLiveOrdersLastFetch = Date.now();
          return baseOrders;
        }

        if (!checkedWm || checkedWm.totalCount < 0 || checkedWm.totalCount >= baseCount) {
          const deltaRows = await supabaseFetch<any[]>(
            'ig_live_orders',
            'GET',
            null,
            `select=*&updated_at=gte.${encodeURIComponent(baseWatermark)}&order=updated_at.asc&limit=500`
          );
          if (Array.isArray(deltaRows) && deltaRows.length < 500) {
            const mergedMap = new Map<string, IGLiveOrder>();
            for (const o of baseOrders) {
              if (o.no_pesanan) mergedMap.set(o.no_pesanan, o);
            }
            let maxDeltaWm = baseWatermark;
            for (const r of deltaRows) {
              const ts = r?.updated_at ? String(r.updated_at) : '';
              if (ts && ts > maxDeltaWm) maxDeltaWm = ts;
              const mapped = mapSupabaseIgLiveRow(r);
              if (mapped.no_pesanan) mergedMap.set(mapped.no_pesanan, mapped);
            }
            const merged = Array.from(mergedMap.values()).sort((a, b) =>
              String(b.tanggal || '').localeCompare(String(a.tanggal || ''))
            );
            const nextWm = checkedWm?.latestMarker || maxDeltaWm;
            const nextCount =
              checkedWm && checkedWm.totalCount >= 0 ? checkedWm.totalCount : baseCount;

            memoryIgLiveOrdersCache = merged;
            memoryIgLiveOrdersWatermark = nextWm;
            memoryIgLiveOrdersCount = nextCount;
            memoryIgLiveOrdersLastFetch = Date.now();
            setLocalDbMeta(IDB_IG_LIVE_ORDERS_KEY, {
              orders: merged,
              watermark: nextWm,
              count: nextCount,
              savedAt: Date.now(),
            } satisfies IgLiveIdbSnapshot).catch(() => {});
            return merged;
          }
        }
      }

      const rows = await supabaseFetch<any[]>(
        'ig_live_orders',
        'GET',
        null,
        'select=*&order=tanggal.desc&limit=1000'
      );
      if (!Array.isArray(rows)) return baseOrders || [];
      let maxUpdatedAt = '';
      for (const r of rows) {
        const ts = r?.updated_at ? String(r.updated_at) : '';
        if (ts && (!maxUpdatedAt || ts > maxUpdatedAt)) maxUpdatedAt = ts;
      }
      if (!checkedWm) {
        checkedWm = await fetchSupabaseWatermark('ig_live_orders', 'updated_at');
      }
      const mapped = rows.map(mapSupabaseIgLiveRow);
      const nextWm = checkedWm?.latestMarker || maxUpdatedAt;
      const nextCount =
        checkedWm && checkedWm.totalCount >= 0 ? checkedWm.totalCount : mapped.length;

      memoryIgLiveOrdersCache = mapped;
      memoryIgLiveOrdersWatermark = nextWm;
      memoryIgLiveOrdersCount = nextCount;
      memoryIgLiveOrdersLastFetch = Date.now();
      setLocalDbMeta(IDB_IG_LIVE_ORDERS_KEY, {
        orders: mapped,
        watermark: nextWm,
        count: nextCount,
        savedAt: Date.now(),
      } satisfies IgLiveIdbSnapshot).catch(() => {});
      return mapped;
    } catch (err) {
      console.warn('[IGLIVE] Gagal membaca ig_live_orders dari Supabase:', err);
      return memoryIgLiveOrdersCache || [];
    }
  };

  inflightIgLiveOrdersPromise = runFetch().finally(() => {
    inflightIgLiveOrdersPromise = null;
  });
  return inflightIgLiveOrdersPromise;
}

/**
 * Simpan daftar pesanan ke cache lokal browser & (opsional) sinkronkan ke Supabase
 */
export function saveStoredIgLiveOrders(
  orders: IGLiveOrder[],
  options?: { skipSupabaseSync?: boolean }
): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(orders));
    }
  } catch (err) {
    console.warn('[IGLIVE] Gagal simpan cache lokal:', err);
  }
  memoryIgLiveOrdersCache = orders;
  memoryIgLiveOrdersLastFetch = Date.now();
  setLocalDbMeta(IDB_IG_LIVE_ORDERS_KEY, {
    orders,
    watermark: memoryIgLiveOrdersWatermark,
    count: memoryIgLiveOrdersCount || orders.length,
    savedAt: Date.now(),
  } satisfies IgLiveIdbSnapshot).catch(() => {});
  if (!options?.skipSupabaseSync) {
    syncIgLiveOrdersToSupabase(orders);
  }
}

/**
 * Ambil daftar pesanan dari cache lokal browser (jika offline)
 */
export function getStoredIgLiveOrders(catalog?: ProductItem[]): IGLiveOrder[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(STORAGE_KEY_ORDERS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    }
  } catch (err) {
    console.warn('[IGLIVE] Gagal membaca cache lokal:', err);
  }
  return [];
}

export const DEFAULT_IG_LIVE_GAS_URL = 'https://script.google.com/macros/s/AKfycbyCAAs6oYeW1TJKq3mq_C2Lt1SxoVzVg2yeS8atAHlDsip5jDWQ2aJpRQ66oKPQdhU7dw/exec';
export const DEFAULT_IG_LIVE_SHEET_NAME = 'Pesanan LIVE';

/**
 * Get GAS Web App URL (Strictly enforces official deployed GAS Web App)
 */
export function getStoredIgLiveGasUrl(): string {
  try {
    const val = localStorage.getItem(STORAGE_KEY_GAS_URL);
    if (val && val.includes('script.google.com/macros/s/')) {
      return val;
    }
    localStorage.setItem(STORAGE_KEY_GAS_URL, DEFAULT_IG_LIVE_GAS_URL);
    return DEFAULT_IG_LIVE_GAS_URL;
  } catch {
    return DEFAULT_IG_LIVE_GAS_URL;
  }
}

/**
 * Save GAS Web App URL
 */
export function saveStoredIgLiveGasUrl(url: string): void {
  try {
    const clean = url.trim();
    if (clean.includes('script.google.com/macros/s/')) {
      localStorage.setItem(STORAGE_KEY_GAS_URL, clean);
    } else {
      localStorage.setItem(STORAGE_KEY_GAS_URL, DEFAULT_IG_LIVE_GAS_URL);
    }
  } catch {
    // noop
  }
}

/**
 * Get Target Sheet Name (Default: 'Pesanan LIVE')
 */
export function getStoredIgLiveSheetName(): string {
  try {
    const val = localStorage.getItem(STORAGE_KEY_SHEET_NAME);
    if (val && val.toLowerCase() === 'pesanan live') {
      return val;
    }
    localStorage.setItem(STORAGE_KEY_SHEET_NAME, DEFAULT_IG_LIVE_SHEET_NAME);
    return DEFAULT_IG_LIVE_SHEET_NAME;
  } catch {
    return DEFAULT_IG_LIVE_SHEET_NAME;
  }
}

/**
 * Save Target Sheet Name
 */
export function saveStoredIgLiveSheetName(sheetName: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_SHEET_NAME, sheetName.trim() || DEFAULT_IG_LIVE_SHEET_NAME);
  } catch {
    // noop
  }
}

/**
 * Kirim Update Resi ke Google Sheets Backend (Kolom AQ) & Supabase
 */
export async function postUpdateResiToGas(
  gasUrl: string,
  orderId: string,
  noResi: string,
  status: string = 'Dikirim',
  ekspedisi?: string,
  layanan?: string
): Promise<{ success: boolean; message: string }> {
  const url = (gasUrl || DEFAULT_IG_LIVE_GAS_URL).trim();
  const cleanOrderId = (orderId || '').trim();
  const cleanResi = (noResi || '').trim().toUpperCase();

  // Simpan juga ke Supabase ig_live_orders secara paralel
  if (cleanOrderId && cleanResi) {
    const wmsStatus: IGLiveOrderStatus =
      status.toLowerCase().includes('kirim')
        ? 'dikirim'
        : status.toLowerCase().includes('selesai')
          ? 'selesai'
          : status.toLowerCase().includes('batal')
            ? 'batal'
            : status.toLowerCase().includes('proses') && !status.toLowerCase().includes('siap')
              ? 'diproses'
              : 'siap_diproses';

    const patchBody: Record<string, any> = {
      no_resi: cleanResi,
      status: wmsStatus,
      updated_at: new Date().toISOString(),
    };
    if (ekspedisi) patchBody.ekspedisi = ekspedisi;
    if (layanan) patchBody.layanan = layanan;

    supabaseFetch(
      `ig_live_orders?no_pesanan=eq.${encodeURIComponent(cleanOrderId)}`,
      'PATCH',
      patchBody
    )
      .then(() => invalidateIgLiveOrdersCache())
      .catch(() => { });
  }

  if (!url) return { success: false, message: 'URL GAS belum diatur' };
  try {
    const payload = JSON.stringify({
      action: 'updateResi',
      order_id: cleanOrderId,
      no_pesanan: cleanOrderId,
      no_resi: cleanResi,
      status: status,
      ekspedisi: ekspedisi,
      layanan: layanan,
      target_col_resi: 'AQ',
      target_col_ekspedisi: 'AR',
      col_resi: 43,
      col_ekspedisi: 44
    });
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payload
    });
    const data = await res.json();
    return { success: !!data.success, message: data.message || 'OK' };
  } catch (err: any) {
    console.warn('[IGLIVE] Gagal post resi ke GAS:', err);
    return { success: false, message: err?.message || 'Gagal terhubung ke GAS' };
  }
}

/**
 * Kirim Update Resi Massal (Bulk) ke Google Sheets Backend (Kolom AQ & AR) & Supabase
 */
export async function postBulkUpdateResiToGas(
  gasUrl: string,
  updates: {
    order_id: string;
    no_resi: string;
    status?: string;
    ekspedisi?: string;
    layanan?: string;
  }[]
): Promise<{ success: boolean; message: string }> {
  const url = (gasUrl || DEFAULT_IG_LIVE_GAS_URL).trim();
  if (!url || !updates || updates.length === 0) {
    return { success: false, message: 'Data update resi kosong' };
  }

  try {
    const payload = JSON.stringify({
      action: 'bulkUpdateResi',
      updates: updates.map((u) => ({
        order_id: (u.order_id || '').trim(),
        no_pesanan: (u.order_id || '').trim(),
        no_resi: (u.no_resi || '').trim().toUpperCase(),
        status: u.status || 'Dikirim',
        ekspedisi: u.ekspedisi,
        layanan: u.layanan,
      })),
    });
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payload,
    });
    const data = await res.json();
    if (data && data.success) {
      return { success: true, message: data.message || 'Bulk resi berhasil disimpan' };
    }
    // Fallback ke satu-per-satu jika script GAS lama belum memiliki action bulkUpdateResi
    for (const u of updates) {
      await postUpdateResiToGas(url, u.order_id, u.no_resi, u.status || 'Dikirim', u.ekspedisi, u.layanan);
    }
    return { success: true, message: 'Bulk resi berhasil disinkronkan' };
  } catch (err: any) {
    console.warn('[IGLIVE] Gagal post bulk resi ke GAS:', err);
    return { success: false, message: err?.message || 'Gagal terhubung ke GAS' };
  }
}

/**
 * Kirim Update Status ke Google Sheets Backend (Kolom AS & AO) & Supabase
 */
export async function postUpdateStatusToGas(
  gasUrl: string,
  orderId: string,
  status: string,
  alasanBatal?: string
): Promise<{ success: boolean; message: string }> {
  const url = (gasUrl || DEFAULT_IG_LIVE_GAS_URL).trim();
  const cleanOrderId = (orderId || '').trim();

  if (cleanOrderId && status) {
    const wmsStatus: IGLiveOrderStatus =
      status.toLowerCase().includes('kirim')
        ? 'dikirim'
        : status.toLowerCase().includes('selesai')
          ? 'selesai'
          : status.toLowerCase().includes('batal')
            ? 'batal'
            : status.toLowerCase().includes('proses') && !status.toLowerCase().includes('siap')
              ? 'diproses'
              : 'siap_diproses';

    const patchBody: Record<string, any> = {
      status: wmsStatus,
      updated_at: new Date().toISOString(),
    };
    if (alasanBatal !== undefined) {
      patchBody.alasan_batal = alasanBatal;
    }

    supabaseFetch(
      `ig_live_orders?no_pesanan=eq.${encodeURIComponent(cleanOrderId)}`,
      'PATCH',
      patchBody
    )
      .then(() => invalidateIgLiveOrdersCache())
      .catch(() => { });
  }

  if (!url) return { success: false, message: 'URL GAS belum diatur' };
  try {
    const payload = JSON.stringify({
      action: 'updateStatus',
      order_id: cleanOrderId,
      no_pesanan: cleanOrderId,
      status: status,
      alasan_batal: alasanBatal || ''
    });
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payload
    });
    const data = await res.json();
    return { success: !!data.success, message: data.message || 'OK' };
  } catch (err: any) {
    console.warn('[IGLIVE] Gagal post status ke GAS:', err);
    return { success: false, message: err?.message || 'Gagal terhubung ke GAS' };
  }
}

/**
 * Kirim Update Ekspedisi ke Google Sheets Backend (Kolom AR) & Supabase
 */
export async function postUpdateCourierToGas(
  gasUrl: string,
  orderId: string,
  ekspedisi: string,
  layanan: string
): Promise<{ success: boolean; message: string }> {
  const url = (gasUrl || DEFAULT_IG_LIVE_GAS_URL).trim();
  const cleanOrderId = (orderId || '').trim();

  if (cleanOrderId && ekspedisi) {
    supabaseFetch(
      `ig_live_orders?no_pesanan=eq.${encodeURIComponent(cleanOrderId)}`,
      'PATCH',
      {
        ekspedisi,
        layanan: layanan || 'REG',
        updated_at: new Date().toISOString(),
      }
    )
      .then(() => invalidateIgLiveOrdersCache())
      .catch(() => { });
  }

  if (!url) return { success: false, message: 'URL GAS belum diatur' };
  try {
    const payload = JSON.stringify({
      action: 'updateCourier',
      order_id: cleanOrderId,
      no_pesanan: cleanOrderId,
      ekspedisi: ekspedisi,
      layanan: layanan,
      target_col_ekspedisi: 'AR',
      col_ekspedisi: 44
    });
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payload
    });
    const data = await res.json();
    return { success: !!data.success, message: data.message || 'OK' };
  } catch (err: any) {
    console.warn('[IGLIVE] Gagal post ekspedisi ke GAS:', err);
    return { success: false, message: err?.message || 'Gagal terhubung ke GAS' };
  }
}

/**
 * Kirim Edit Data Pesanan ke Google Sheets Backend (Kolom AQ & AR) & Supabase
 */
export async function postEditOrderToGas(
  gasUrl: string,
  order: {
    order_id: string;
    nama_pembeli?: string;
    no_telp?: string;
    alamat_lengkap?: string;
    catatan?: string;
    no_resi?: string;
    ekspedisi?: string;
    layanan?: string;
  }
): Promise<{ success: boolean; message: string }> {
  const url = (gasUrl || DEFAULT_IG_LIVE_GAS_URL).trim();
  if (!url) return { success: false, message: 'URL GAS belum diatur' };
  try {
    const payload = JSON.stringify({
      action: 'editOrder',
      target_col_resi: 'AQ',
      target_col_ekspedisi: 'AR',
      col_resi: 43,
      col_ekspedisi: 44,
      ...order
    });
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payload
    });
    const data = await res.json();
    return { success: !!data.success, message: data.message || 'OK' };
  } catch (err: any) {
    console.warn('[IGLIVE] Gagal post edit order ke GAS:', err);
    return { success: false, message: err?.message || 'Gagal terhubung ke GAS' };
  }
}

import Papa from 'papaparse';

/**
 * Helper parsing string ekspedisi dari Kolom AR (misal "JNE YES", "Instan", "Sameday", "JNE REG")
 */
function parseCourierFromColAR(rawStr?: string | null): { ekspedisi: string; layanan: string } | null {
  const fkUpper = String(rawStr || '').toUpperCase().trim();
  if (!fkUpper || fkUpper === '-') return null;
  if (fkUpper.includes('YES') || fkUpper.includes('JNE YES')) {
    return { ekspedisi: 'JNE', layanan: 'YES' };
  } else if (fkUpper.includes('INSTAN') || fkUpper.includes('INSTANT') || fkUpper.includes('GOSEND') || fkUpper.includes('GRAB')) {
    return { ekspedisi: 'Instan', layanan: 'Instant' };
  } else if (fkUpper.includes('SAMEDAY') || fkUpper.includes('SAME DAY')) {
    return { ekspedisi: 'Sameday', layanan: 'Sameday' };
  } else if (fkUpper.includes('J&T') || fkUpper === 'JT') {
    return { ekspedisi: 'J&T Express', layanan: 'Reguler' };
  } else if (fkUpper.includes('SICEPAT')) {
    return { ekspedisi: 'SiCepat', layanan: 'Reguler' };
  } else if (fkUpper.includes('SPX')) {
    return { ekspedisi: 'SPX Express', layanan: 'Reguler' };
  } else if (fkUpper.includes('JNE')) {
    return { ekspedisi: 'JNE', layanan: 'REG' };
  }
  return null;
}

/**
 * Tarik / Sinkronisasi Data Pesanan dari URL GAS atau Google Sheets langsung
 * Standar: Target utama sheet/tab adalah "Pesanan LIVE" / "transaksi".
 * Kolom A - AL: Sumber data GSheet lain (trigger cek update)
 * Kolom AQ (43, index 42): Resi yang diupdate dari Frontend WMS
 * Kolom AR (44, index 43): Ekspedisi yang diupdate dari Frontend WMS
 */
export async function fetchOrdersFromGas(
  gasUrl: string,
  catalog: ProductItem[],
  customSheetName?: string
): Promise<{ success: boolean; orders?: IGLiveOrder[]; message: string }> {
  let url = (gasUrl || '').trim();
  if (!url) {
    return { success: false, message: 'URL GAS / Google Sheets belum diatur' };
  }

  const targetSheet = (customSheetName || getStoredIgLiveSheetName() || 'transaksi').trim();

  // Deteksi apakah ini link Google Sheets
  const isGoogleSheets = url.includes('docs.google.com/spreadsheets') || url.includes('spreadsheets.google.com');

  try {
    let rawList: any[] = [];

    if (isGoogleSheets) {
      // 1. Ekstrak ID dan GID dari link Google Sheets
      const idMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
      const gidMatch = url.match(/[#&?]gid=([0-9]+)/);

      if (!idMatch) {
        throw new Error('Link Google Sheets tidak valid (ID dokumen tidak ditemukan)');
      }

      const sheetId = idMatch[1];
      let csvText = '';
      let fetchSuccess = false;

      // 2. Prioritas 1: Ambil langsung tab sheet via Google Visualization API
      const gvizCandidateUrls = [
        `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(targetSheet)}`,
        `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Pesanan%20LIVE`,
        `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=transaksi`,
        `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Transaksi`,
        `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=TRANSAKSI`,
      ];

      for (const testUrl of gvizCandidateUrls) {
        try {
          const resp = await fetch(testUrl);
          if (resp.ok) {
            const txt = await resp.text();
            if (txt && !txt.includes('<!DOCTYPE html>') && !txt.includes('<html')) {
              csvText = txt;
              fetchSuccess = true;
              break;
            }
          }
        } catch {
          // Lanjut ke kandidat berikutnya
        }
      }

      // 3. Prioritas 2 (Fallback): Gunakan gid dari URL jika user mencantumkan GID eksplisit
      if (!fetchSuccess && gidMatch && gidMatch[1] && gidMatch[1] !== '0') {
        try {
          const gidUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gidMatch[1]}`;
          const resp = await fetch(gidUrl);
          if (resp.ok) {
            const txt = await resp.text();
            if (txt && !txt.includes('<!DOCTYPE html>') && !txt.includes('<html')) {
              csvText = txt;
              fetchSuccess = true;
            }
          }
        } catch {
          // noop
        }
      }

      // 4. Prioritas 3 (Fallback terakhir): Export standard gid=0
      if (!fetchSuccess) {
        const fallbackUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=0`;
        const resp = await fetch(fallbackUrl);
        if (!resp.ok) {
          throw new Error(`Gagal mengunduh data dari Google Sheets (HTTP ${resp.status}). Pastikan akses file adalah "Anyone with the link / Siapa saja yang memiliki link" sebagai Viewer.`);
        }
        csvText = await resp.text();
      }

      // 5. Parsing CSV menggunakan PapaParse
      const parsed = Papa.parse(csvText, {
        header: false,
        skipEmptyLines: true,
      });

      if (parsed.errors && parsed.errors.length > 0) {
        console.warn('[IGLIVE] PapaParse errors:', parsed.errors);
      }

      const rows = (parsed.data || []) as string[][];
      if (rows.length === 0) {
        return { success: false, message: `Sheet "${targetSheet}" kosong atau tidak memiliki baris data.` };
      }

      // 6. Deteksi baris header dan pemetaan kolom secara dinamis
      let headerRowIndex = -1;
      const colMap: Record<string, number> = {};

      for (let r = 0; r < Math.min(10, rows.length); r++) {
        const rowCells = rows[r].map((c) => String(c || '').toUpperCase().trim());
        const hasNama = rowCells.some((c) => c.includes('NAMA') || c.includes('PEMESAN') || c.includes('CUSTOMER'));
        const hasItem = rowCells.some((c) => c.includes('SKU') || c.includes('PRODUCT') || c.includes('PRODUK') || c.includes('KODE') || c.includes('BARANG'));

        if (hasNama || hasItem) {
          headerRowIndex = r;
          rowCells.forEach((c, idx) => {
            if ((c.includes('NAMA') && c.includes('PEMESAN')) || c === 'PEMESAN' || c === 'CUSTOMER' || c === 'BUYER' || c === 'NAMA') {
              if (colMap['nama'] === undefined) colMap['nama'] = idx;
            }
            if (c.includes('HP') || c.includes('TELP') || c.includes('WHATSAPP') || c.includes('PHONE') || c.includes('WA')) {
              if (colMap['hp'] === undefined) colMap['hp'] = idx;
            }
            if (c.includes('ALAMAT') || c.includes('ADDRESS')) {
              if (colMap['alamat'] === undefined) colMap['alamat'] = idx;
            }
            if (c.includes('PRODUCT') || c.includes('NAMA PRODUK') || c.includes('NAMA BARANG') || c.includes('ITEM NAME')) {
              if (colMap['produk'] === undefined) colMap['produk'] = idx;
            }
            if (c === 'SIZE' || c === 'UKURAN') {
              if (colMap['size'] === undefined) colMap['size'] = idx;
            }
            if (c === 'SKU' || c.includes('KODE BARANG') || c.includes('BARCODE') || (c === 'KODE' && colMap['sku'] === undefined)) {
              if (colMap['sku'] === undefined) colMap['sku'] = idx;
            }
            if (c.includes('HARGA LIVE') || (c.includes('HARGA') && !c.includes('TOTAL')) || (c === 'PRICE' && colMap['harga'] === undefined)) {
              if (colMap['harga'] === undefined) colMap['harga'] = idx;
            }
            if (c === 'QTY' || c.includes('JUMLAH') || c.includes('QUANTITY') || c.includes('PCS')) {
              if (colMap['qty'] === undefined) colMap['qty'] = idx;
            }
            if (c.includes('SHIPPING') || c.includes('ONGKIR') || c.includes('BIAYA ONGKIR')) {
              if (colMap['ongkir'] === undefined) colMap['ongkir'] = idx;
            }
            if (c === 'TOTAL' || c.includes('TOTAL BAYAR') || c.includes('GRAND TOTAL')) {
              if (colMap['total'] === undefined) colMap['total'] = idx;
            }
            if (c === 'STATUS' || c.includes('STATUS PESANAN')) {
              if (colMap['status'] === undefined) colMap['status'] = idx;
            }
            if (c === 'KET' || c.includes('CATATAN') || c.includes('KETERANGAN') || c.includes('NOTES')) {
              if (colMap['ket'] === undefined) colMap['ket'] = idx;
            }
            if (c === 'RESI' || c.includes('NO RESI') || c.includes('AWB') || c.includes('TRACKING')) {
              if (idx >= 38) {
                colMap['resi_aq'] = idx;
              } else if (colMap['resi'] === undefined) {
                colMap['resi'] = idx;
              }
            }
            if (c.includes('EKSPEDISI') || c.includes('KURIR')) {
              if (idx >= 38) {
                colMap['ekspedisi_ar'] = idx;
              }
            }
            if (c.includes('NO PESANAN') || c.includes('ORDER ID') || c.includes('INVOICE') || c.includes('NO TRANSAKSI')) {
              if (colMap['no_pesanan'] === undefined) colMap['no_pesanan'] = idx;
            }
          });
          break;
        }
      }

      const dataStartRow = headerRowIndex !== -1 ? headerRowIndex + 1 : 1;

      const cleanNumber = (str: any) => {
        if (!str) return 0;
        return Number(String(str).replace(/[^0-9.-]+/g, '')) || 0;
      };

      for (let i = dataStartRow; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.length === 0) continue;

        // Ambil data berdasarkan deteksi kolom dinamis, fallback ke indeks standar
        const namaPembeli = (colMap['nama'] !== undefined ? r[colMap['nama']] : r[0]) || '';
        const noHp = (colMap['hp'] !== undefined ? r[colMap['hp']] : r[1]) || '';
        const alamat = (colMap['alamat'] !== undefined ? r[colMap['alamat']] : r[2]) || '';
        const productName = (colMap['produk'] !== undefined ? r[colMap['produk']] : r[4]) || '';
        const size = (colMap['size'] !== undefined ? r[colMap['size']] : r[5]) || '-';
        const sku = (colMap['sku'] !== undefined ? r[colMap['sku']] : r[6]) || '';
        const hargaLive = cleanNumber(colMap['harga'] !== undefined ? r[colMap['harga']] : r[7]);
        const qty = cleanNumber(colMap['qty'] !== undefined ? r[colMap['qty']] : r[8]) || 1;
        const shipping = cleanNumber(colMap['ongkir'] !== undefined ? r[colMap['ongkir']] : r[10]);
        const total = cleanNumber(colMap['total'] !== undefined ? r[colMap['total']] : r[11]);
        const rawStatus = String((colMap['status'] !== undefined ? r[colMap['status']] : r[12]) || '').toLowerCase().trim();
        const catatan = (colMap['ket'] !== undefined ? r[colMap['ket']] : r[13]) || '';

        // Prioritaskan Resi dari Kolom AQ (index 42) dan Ekspedisi dari Kolom AR (index 43)
        const resiAQ = String((colMap['resi_aq'] !== undefined ? r[colMap['resi_aq']] : r[42]) || '').trim();
        const ekspAR = String((colMap['ekspedisi_ar'] !== undefined ? r[colMap['ekspedisi_ar']] : r[43]) || '').trim();
        const resiSumber = String((colMap['resi'] !== undefined ? r[colMap['resi']] : r[14]) || '').trim();
        const resi = (resiAQ && resiAQ !== '-') ? resiAQ : resiSumber;

        const explicitOrderNo = (colMap['no_pesanan'] !== undefined ? String(r[colMap['no_pesanan']] || '').trim() : String(r[38] || '').trim());

        // Skip baris yang tidak memiliki informasi pembeli dan SKU
        if (!namaPembeli && !noHp && !sku && !productName) continue;

        // Filter pengaman: lewati jika baris CSV ini adalah baris header tabel
        const nUpper = namaPembeli.toUpperCase().trim();
        const sUpper = sku.toUpperCase().trim();
        const hUpper = noHp.toUpperCase().trim();
        if (
          (nUpper.includes('NAMA') && nUpper.includes('PEMESAN')) ||
          nUpper === 'NAMA PEMESAN' ||
          nUpper === 'CUSTOMER' ||
          nUpper === 'PEMESAN' ||
          sUpper === 'SKU' ||
          sUpper === 'KODE' ||
          hUpper === 'NO HP' ||
          hUpper === 'NO. HP'
        ) {
          continue;
        }

        let status: IGLiveOrderStatus = 'siap_diproses';
        if (rawStatus.includes('cancel') || rawStatus.includes('batal')) status = 'batal';
        else if (rawStatus.includes('selesai') || rawStatus.includes('done')) status = 'selesai';
        else if (rawStatus.includes('dikirim') || rawStatus.includes('kirim') || (resi && resi !== '-')) status = 'dikirim';
        else if (rawStatus.includes('proses') || rawStatus.includes('packing')) status = 'diproses';
        else if (rawStatus.includes('tunggu') || rawStatus.includes('belum bayar')) status = 'menunggu_pembayaran';

        const finalOrderNo = explicitOrderNo || `IGL-GS-${Date.now()}-${i}`;
        const parsedAR = parseCourierFromColAR(ekspAR);

        rawList.push({
          id: finalOrderNo,
          no_pesanan: finalOrderNo,
          nama_pembeli: namaPembeli || 'Customer IG',
          username_ig: (namaPembeli || 'customer_ig').replace(/\s+/g, '_').toLowerCase(),
          no_telp: noHp,
          alamat_lengkap: alamat,
          biaya_ongkir: shipping,
          total_bayar: total || (hargaLive * qty + shipping),
          status,
          catatan,
          no_resi: resi,
          resi_aq: resiAQ,
          ekspedisi_ar: ekspAR,
          ekspedisi: parsedAR?.ekspedisi,
          layanan: parsedAR?.layanan,
          items: [
            {
              sku,
              nama_produk: productName,
              size,
              qty,
              harga: hargaLive,
            },
          ],
        });
      }

    } else {
      // Logic untuk GAS JSON API
      let fetchUrl = url;
      if (fetchUrl.includes('script.google.com') && !fetchUrl.includes('table=') && !fetchUrl.includes('action=')) {
        const separator = fetchUrl.includes('?') ? '&' : '?';
        fetchUrl = `${fetchUrl}${separator}table=${encodeURIComponent(targetSheet)}&action=getTransaksi`;
      }

      const response = await fetch(fetchUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status}`);
      }

      const json = await response.json();

      if (Array.isArray(json)) {
        rawList = json;
      } else if (json && Array.isArray(json.data)) {
        rawList = json.data;
      } else if (json && Array.isArray(json.orders)) {
        rawList = json.orders;
      } else if (json && Array.isArray(json.pesanan)) {
        rawList = json.pesanan;
      } else {
        throw new Error('Format respon JSON dari GAS tidak valid (harus array atau { data: [...] })');
      }
    }

    // Gabungkan data yang tersimpan di Supabase (ig_live_orders) & cache lokal browser
    const supabaseOrders = await fetchIgLiveOrdersFromSupabase();
    const cachedOrders = getStoredIgLiveOrders();
    const existingMap = new Map<
      string,
      {
        no_resi?: string;
        status?: IGLiveOrderStatus;
        ekspedisi?: string;
        layanan?: string;
        is_picked?: boolean;
        daily_seq_no?: number;
        daily_seq_date?: string;
        batch_id?: string;
        picking_invoice?: string;
        is_label_printed?: boolean;
        is_picking_printed?: boolean;
      }
    >();

    if (supabaseOrders && Array.isArray(supabaseOrders)) {
      supabaseOrders.forEach((row) => {
        if (row.no_pesanan) {
          existingMap.set(row.no_pesanan, {
            no_resi: row.no_resi,
            status: row.status,
            ekspedisi: row.ekspedisi,
            layanan: row.layanan,
            is_picked: row.is_picked,
            daily_seq_no: row.daily_seq_no,
            daily_seq_date: row.daily_seq_date,
            batch_id: row.batch_id,
            picking_invoice: row.picking_invoice,
            is_label_printed: row.is_label_printed,
            is_picking_printed: row.is_picking_printed,
          });
        }
      });
    }

    if (cachedOrders && Array.isArray(cachedOrders)) {
      cachedOrders.forEach((row) => {
        if (row.no_pesanan) {
          const prev = existingMap.get(row.no_pesanan);
          const hasLocalResi = row.no_resi && row.no_resi !== '-' && row.no_resi.trim() !== '';
          const hasPrevResi = prev?.no_resi && prev.no_resi !== '-' && prev.no_resi.trim() !== '';
          existingMap.set(row.no_pesanan, {
            no_resi: hasLocalResi ? row.no_resi : (hasPrevResi ? prev!.no_resi : row.no_resi),
            status: row.status && row.status !== 'siap_diproses' ? row.status : (prev?.status || row.status),
            ekspedisi: row.ekspedisi || prev?.ekspedisi,
            layanan: row.layanan || prev?.layanan,
            is_picked: !!row.is_picked || !!prev?.is_picked,
            daily_seq_no: row.daily_seq_no ?? prev?.daily_seq_no,
            daily_seq_date: row.daily_seq_date || prev?.daily_seq_date,
            batch_id: row.batch_id || prev?.batch_id,
            picking_invoice: row.picking_invoice || prev?.picking_invoice,
            is_label_printed: !!row.is_label_printed || !!prev?.is_label_printed,
            is_picking_printed: !!row.is_picking_printed || !!prev?.is_picking_printed,
          });
        }
      });
    }

    const pendingGasResiHealing: {
      orderNo: string;
      resi: string;
      status: string;
      ekspedisi?: string;
      layanan?: string;
    }[] = [];

    // Mapping raw data into standardized IGLiveOrder
    const mapped: IGLiveOrder[] = rawList
      .filter((row) => {
        // Filter pengaman ganda: Abaikan baris jika merupakan template/header tabel
        const nUpper = String(row.nama_pembeli || row.customer_name || row.pembeli || row.nama || '').toUpperCase().trim();
        const sUpper = String(row.sku || row.items?.[0]?.sku || '').toUpperCase().trim();
        const hUpper = String(row.no_telp || row.phone || row.hp || '').toUpperCase().trim();
        if (
          (nUpper.includes('NAMA') && nUpper.includes('PEMESAN')) ||
          nUpper === 'NAMA PEMESAN' ||
          nUpper === 'CUSTOMER' ||
          nUpper === 'PEMESAN' ||
          sUpper === 'SKU' ||
          sUpper === 'KODE' ||
          hUpper === 'NO HP' ||
          hUpper === 'NO. HP'
        ) {
          return false;
        }
        return true;
      })
      .map((row, idx) => {
        const orderNo = String(
          row.no_pesanan || row.order_id || row.id || `IGL-${Date.now()}-${idx + 1}`
        ).trim();

        const existing = existingMap.get(orderNo);

        // Normalize items
        const rawItems = Array.isArray(row.items)
          ? row.items
          : [
            {
              sku: row.sku || row.kode || row.item_code || '',
              qty: Number(row.qty || row.jumlah || 1),
            },
          ];

        const items: IGLiveItem[] = rawItems.map((rawIt: any) => {
          const sku = String(rawIt.sku || rawIt.kode || rawIt.item_code || '').trim();
          const master = lookupMasterProduct(sku, catalog);
          return {
            sku: master.sku || sku,
            nama_produk: master.nama_produk || rawIt.nama_produk || sku,
            size: master.size !== '-' ? master.size : (rawIt.size || '-'),
            qty: Number(rawIt.qty || 1) || 1,
            harga: Number(rawIt.harga || rawIt.price || master.harga || 0),
            lokasi: master.lokasi,
            area: master.area,
            priority: master.priority,
            picked: !!rawIt.picked,
          };
        });

        // Prioritaskan resi dari Kolom AQ (resi_aq) -> no_resi sheet -> Supabase/lokal
        const rawSheetResi = String(row.resi_aq || row.no_resi || row.resi || '').trim();
        const sheetHasResi = !!(rawSheetResi && rawSheetResi !== '-');
        const existingHasResi = !!(existing?.no_resi && existing.no_resi !== '-' && String(existing.no_resi).trim() !== '');

        const finalResi = sheetHasResi
          ? rawSheetResi
          : (existingHasResi ? String(existing!.no_resi).trim() : (row.tracking_no || '-'));

        // Prioritaskan ekspedisi dari Kolom AR (ekspedisi_ar) -> Supabase/lokal -> sheet default
        const parsedFromAR = parseCourierFromColAR(row.ekspedisi_ar);
        const finalEkspedisi = parsedFromAR?.ekspedisi || existing?.ekspedisi || row.ekspedisi || row.courier || row.kurir || 'JNE';
        const finalLayanan = parsedFromAR?.layanan || existing?.layanan || row.layanan || row.service || 'REG';

        let finalStatus: IGLiveOrderStatus = (row.status && row.status !== '')
          ? (row.status as IGLiveOrderStatus)
          : (existing?.status || 'siap_diproses');

        if (!sheetHasResi && existingHasResi) {
          if (finalStatus === 'siap_diproses') {
            finalStatus = (existing?.status && existing.status !== 'siap_diproses')
              ? existing.status
              : 'dikirim';
          }
          pendingGasResiHealing.push({
            orderNo,
            resi: finalResi,
            status: finalStatus === 'dikirim' ? 'Dikirim' : finalStatus === 'selesai' ? 'Selesai' : 'Siap Diproses',
            ekspedisi: finalEkspedisi,
            layanan: finalLayanan,
          });
        } else if (finalStatus === 'siap_diproses' && existing?.status && existing.status !== 'siap_diproses') {
          finalStatus = existing.status;
        }

        return {
          id: orderNo,
          no_pesanan: orderNo,
          tanggal: row.tanggal || row.created_at || new Date().toISOString().substring(0, 19).replace('T', ' '),
          session_live: row.session_live || row.live_session || 'IG Live Session',
          username_ig: row.username_ig || row.ig_handle || row.username || '@customer',
          nama_pembeli: row.nama_pembeli || row.customer_name || row.pembeli || 'Customer IG',
          no_telp: row.no_telp || row.phone || row.whatsapp || '',
          alamat_lengkap: row.alamat_lengkap || row.alamat || row.address || '',
          kota_kabupaten: row.kota || row.kota_kabupaten || '',
          provinsi: row.provinsi || '',
          kode_pos: row.kode_pos || '',
          ekspedisi: finalEkspedisi,
          layanan: finalLayanan,
          no_resi: finalResi,
          biaya_ongkir: Number(row.biaya_ongkir || row.ongkir || 0),
          total_bayar: Number(row.total_bayar || row.total || 0),
          status: finalStatus as IGLiveOrderStatus,
          alasan_batal: row.alasan_batal || '',
          catatan: row.catatan || row.notes || '',
          items,
          daily_seq_no: existing?.daily_seq_no,
          daily_seq_date: existing?.daily_seq_date,
          batch_id: existing?.batch_id,
          picking_invoice: existing?.picking_invoice,
          is_label_printed: existing?.is_label_printed,
          is_picking_printed: existing?.is_picking_printed,
          is_picked: !!row.is_picked || !!existing?.is_picked,
          waktu_picking: row.waktu_picking,
          petugas_picking: row.petugas_picking,
        };
      });

    // Diff-only Supabase sync: only upsert rows that are new or meaningfully changed vs Supabase snapshot
    const supaByOrderNo = new Map<string, IGLiveOrder>();
    if (Array.isArray(supabaseOrders)) {
      for (const sOrd of supabaseOrders) {
        if (sOrd.no_pesanan) supaByOrderNo.set(sOrd.no_pesanan, sOrd);
      }
    }
    const changedOrNewOrders = mapped.filter((ord) => {
      const prev = supaByOrderNo.get(ord.no_pesanan);
      if (!prev) return true;
      if ((prev.status || 'siap_diproses') !== (ord.status || 'siap_diproses')) return true;
      if (String(prev.no_resi || '-') !== String(ord.no_resi || '-')) return true;
      if (String(prev.ekspedisi || '') !== String(ord.ekspedisi || '')) return true;
      if (String(prev.layanan || '') !== String(ord.layanan || '')) return true;
      if (String(prev.nama_pembeli || '') !== String(ord.nama_pembeli || '')) return true;
      if (String(prev.alamat_lengkap || '') !== String(ord.alamat_lengkap || '')) return true;
      if (String(prev.no_telp || '') !== String(ord.no_telp || '')) return true;
      if ((prev.items?.length || 0) !== (ord.items?.length || 0)) return true;
      const prevSkuSig = (prev.items || []).map((i) => `${i.sku}:${i.qty}`).join('|');
      const nextSkuSig = (ord.items || []).map((i) => `${i.sku}:${i.qty}`).join('|');
      return prevSkuSig !== nextSkuSig;
    });

    // Save to local cache & IDB without full-table echo-POST; sync ONLY changed/new rows
    saveStoredIgLiveOrders(mapped, { skipSupabaseSync: true });
    if (changedOrNewOrders.length > 0) {
      syncIgLiveOrdersToSupabase(changedOrNewOrders);
    }

    // Auto-Heal: Tulis kembali resi & ekspedisi ke Kolom AQ & AR jika belum tertulis di Google Sheet
    if (pendingGasResiHealing.length > 0 && !isGoogleSheets) {
      Promise.all(
        pendingGasResiHealing.map((item) =>
          postUpdateResiToGas(url, item.orderNo, item.resi, item.status, item.ekspedisi, item.layanan)
        )
      ).catch(() => { });
    }

    return {
      success: true,
      orders: mapped,
      message: `Berhasil menarik ${mapped.length} pesanan langsung dari Google Sheets (GAS)`,
    };
  } catch (err: any) {
    console.error('[IGLIVE] Gagal fetch:', err);
    return {
      success: false,
      message: err?.message || 'Gagal terhubung ke sumber data',
    };
  }
}

// ============================================================================
// IG LIVE BATCH PICKING, DAILY SEQUENCE & LIVE PICKING PROGRESS (MARKETPLACE PARITY)
// ============================================================================

export function classifyIgLiveCourierGroup(order: Pick<IGLiveOrder, 'ekspedisi' | 'layanan'>): IGLiveCourierGroup {
  const combined = `${order.ekspedisi || ''} ${order.layanan || ''}`.toUpperCase();
  if (
    combined.includes('INSTAN') ||
    combined.includes('INSTANT') ||
    combined.includes('GOSEND') ||
    combined.includes('GRAB') ||
    combined.includes('LALAMOVE')
  ) {
    return 'INSTAN';
  }
  if (combined.includes('SAMEDAY') || combined.includes('SAME DAY') || combined.includes('PAXEL')) {
    return 'SAMEDAY';
  }
  if (combined.includes('JNE')) {
    return 'JNE';
  }
  return 'LAINNYA';
}

export function getIgLiveDefaultSeqDate(closingTime = '19:00'): {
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
  const tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowStr = fmt(tmr);

  const [closeH, closeM] = (closingTime || '19:00').split(':').map((n) => parseInt(n, 10) || 0);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const closeMins = closeH * 60 + closeM;
  const isAfterClosing = nowMins >= closeMins;

  return {
    todayStr,
    tomorrowStr,
    recommendedDate: isAfterClosing ? tomorrowStr : todayStr,
    isAfterClosing,
  };
}

export function getNextIgLiveSeqStart(allOrders: IGLiveOrder[], seqDate: string): number {
  let maxSeq = 0;
  for (const o of allOrders) {
    if (o.daily_seq_date === seqDate && typeof o.daily_seq_no === 'number' && o.daily_seq_no > maxSeq) {
      maxSeq = o.daily_seq_no;
    }
  }
  return maxSeq + 1;
}

export function sortIgLiveOrdersForProcessing(orders: IGLiveOrder[]): IGLiveOrder[] {
  const rankOf = (o: IGLiveOrder) => {
    const g = classifyIgLiveCourierGroup(o);
    const base = IGLIVE_COURIER_GROUP_ORDER.indexOf(g);
    const isYes = g === 'JNE' && `${o.ekspedisi || ''} ${o.layanan || ''}`.toUpperCase().includes('YES');
    return (base === -1 ? 99 : base) * 10 + (isYes ? 0 : 1);
  };
  return [...orders].sort((a, b) => {
    const rA = rankOf(a);
    const rB = rankOf(b);
    if (rA !== rB) return rA - rB;
    const tA = new Date((a.tanggal || a.created_at || '').replace(' ', 'T')).getTime() || 0;
    const tB = new Date((b.tanggal || b.created_at || '').replace(' ', 'T')).getTime() || 0;
    if (tA !== tB) return tA - tB;
    return String(a.no_pesanan || '').localeCompare(String(b.no_pesanan || ''));
  });
}

export interface IGLivePlannedOrderWithSeq {
  order: IGLiveOrder;
  seqNo: number;
  seqDate: string;
  courierGroup: IGLiveCourierGroup;
}

export interface IGLivePlannedPickingItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty_req: number;
  orderSeqNos: number[];
}

export interface IGLivePlannedCourierBlock {
  courierGroup: IGLiveCourierGroup;
  label: string;
  seqDate: string;
  seqStart: number;
  seqEnd: number;
  batchNoSj: string;
  plannedOrders: IGLivePlannedOrderWithSeq[];
  pickingItems: IGLivePlannedPickingItem[];
  totalOrders: number;
  totalPickQty: number;
}

export function buildIgLivePlannedCourierBlocks(
  selectedOrders: IGLiveOrder[],
  allOrders: IGLiveOrder[],
  seqDate: string,
  productCatalog: ProductItem[] = []
): {
  seqDate: string;
  seqStart: number;
  seqEnd: number;
  plannedOrders: IGLivePlannedOrderWithSeq[];
  blocks: IGLivePlannedCourierBlock[];
} {
  const sorted = sortIgLiveOrdersForProcessing(selectedOrders);
  const startNo = getNextIgLiveSeqStart(allOrders, seqDate);

  const plannedOrders: IGLivePlannedOrderWithSeq[] = sorted.map((order, idx) => ({
    order,
    seqNo: startNo + idx,
    seqDate,
    courierGroup: classifyIgLiveCourierGroup(order),
  }));

  const dateTag = seqDate.replace(/-/g, '').slice(2); // YYMMDD
  const existingBatchPrefixes = new Set<string>();
  for (const o of allOrders) {
    if (o.batch_id && o.batch_id.startsWith(`IGL-${dateTag}-B`)) {
      const m = o.batch_id.match(/^IGL-\d{6}-B(\d{2})/);
      if (m) existingBatchPrefixes.add(m[1]);
    }
  }
  const nextBatchIndex = existingBatchPrefixes.size + 1;
  const batchTag = `B${String(nextBatchIndex).padStart(2, '0')}`;

  const groupedMap = new Map<IGLiveCourierGroup, IGLivePlannedOrderWithSeq[]>();
  for (const entry of plannedOrders) {
    if (!groupedMap.has(entry.courierGroup)) groupedMap.set(entry.courierGroup, []);
    groupedMap.get(entry.courierGroup)!.push(entry);
  }

  const blocks: IGLivePlannedCourierBlock[] = [];
  for (const group of IGLIVE_COURIER_GROUP_ORDER) {
    const entries = groupedMap.get(group);
    if (!entries || entries.length === 0) continue;

    const skuMap = new Map<string, IGLivePlannedPickingItem>();
    for (const entry of entries) {
      for (const it of entry.order.items || []) {
        const cleanSku = String(it.sku || '').trim().toUpperCase();
        if (!cleanSku) continue;
        const qty = Number(it.qty) || 1;
        const master = lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size);
        const nama = master.found ? master.nama_produk : it.nama_produk || cleanSku;
        const size = master.found ? master.size || '-' : it.size || '-';
        if (!skuMap.has(cleanSku)) {
          skuMap.set(cleanSku, {
            sku: cleanSku,
            nama_produk: nama,
            size,
            qty_req: 0,
            orderSeqNos: [],
          });
        }
        const agg = skuMap.get(cleanSku)!;
        agg.qty_req += qty;
        if (!agg.orderSeqNos.includes(entry.seqNo)) {
          agg.orderSeqNos.push(entry.seqNo);
        }
      }
    }

    const pickingItems = Array.from(skuMap.values());
    const totalPickQty = pickingItems.reduce((sum, it) => sum + it.qty_req, 0);

    blocks.push({
      courierGroup: group,
      label: IGLIVE_COURIER_GROUP_LABELS[group],
      seqDate,
      seqStart: entries[0].seqNo,
      seqEnd: entries[entries.length - 1].seqNo,
      batchNoSj: `IGL-${dateTag}-${batchTag}-${group}`,
      plannedOrders: entries,
      pickingItems,
      totalOrders: entries.length,
      totalPickQty,
    });
  }

  return {
    seqDate,
    seqStart: startNo,
    seqEnd: plannedOrders.length > 0 ? startNo + plannedOrders.length - 1 : startNo,
    plannedOrders,
    blocks,
  };
}

export function generateIgLivePickingWaMessage(
  block: IGLivePlannedCourierBlock,
  stockMap: Map<string, SkuAvailabilityInfo>,
  invoicePicking?: string
): string {
  const lines: string[] = [];
  lines.push(`*PICKING LIST IG LIVE — ${block.label.toUpperCase()}*`);
  lines.push(`Batch: ${block.batchNoSj}${invoicePicking ? ` | Task: ${invoicePicking}` : ''}`);
  lines.push(
    `No. Urut Pesanan: #${block.seqStart} – #${block.seqEnd} (${block.totalOrders} pesanan · ${block.totalPickQty} pcs)`
  );
  lines.push(`Tanggal Urut: ${block.seqDate}`);
  lines.push('──────────────────────');

  const sortedItems = sortPickingItemsByLocationPriority(block.pickingItems, (it) => {
    return stockMap.get(it.sku)?.primaryLokasi || '-';
  });

  const byArea = new Map<string, typeof sortedItems>();
  for (const it of sortedItems) {
    const lok = stockMap.get(it.sku)?.primaryLokasi || '-';
    const area = getAreaFromLokasi(lok);
    if (!byArea.has(area)) byArea.set(area, []);
    byArea.get(area)!.push(it);
  }

  for (const [area, items] of byArea.entries()) {
    lines.push(`\n*📍 AREA ${area.toUpperCase()}*`);
    for (const it of items) {
      const avail = stockMap.get(it.sku);
      const lok = avail?.primaryLokasi || '-';
      const whQty = avail?.warehouseTotalQty ?? 0;
      const seqLabel = it.orderSeqNos.map((n) => `#${n}`).join(',');
      lines.push(
        `• [${lok}] *${it.sku}* — ${it.nama_produk} (${it.size}) × *${it.qty_req}* _(Stok: ${whQty} · Ord: ${seqLabel})_`
      );
      if (whQty < it.qty_req && avail?.storeStocks && avail.storeStocks.length > 0) {
        lines.push(
          `   ↳ ⚠️ Gudang kurang! Stok Toko: ${avail.storeStocks.map((s) => `${s.store}[${s.qty}]`).join(', ')}`
        );
      }
    }
  }

  return lines.join('\n');
}

export async function commitIgLiveBatchPicking(params: {
  blocks: IGLivePlannedCourierBlock[];
  stockMap: Map<string, SkuAvailabilityInfo>;
  actor: string;
  sendWaFonnte: boolean;
  waGroupTarget?: string;
  gasUrl?: string;
}): Promise<{
  updatedOrders: IGLiveOrder[];
  createdBatches: Array<{
    batchNoSj: string;
    courierGroup: IGLiveCourierGroup;
    seqStart: number;
    seqEnd: number;
    invoicePicking?: string;
    waText: string;
    waSent: boolean;
    waError?: string;
  }>;
}> {
  const { blocks, stockMap, actor, sendWaFonnte, waGroupTarget, gasUrl } = params;
  const nowIso = new Date().toISOString();
  const createdBatches: Array<{
    batchNoSj: string;
    courierGroup: IGLiveCourierGroup;
    seqStart: number;
    seqEnd: number;
    invoicePicking?: string;
    waText: string;
    waSent: boolean;
    waError?: string;
  }> = [];
  const updatedOrders: IGLiveOrder[] = [];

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
        `IG Live - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
        pickingPayload
      );
      invoicePicking = appRes.invoice_picking;
    }

    const waText = generateIgLivePickingWaMessage(block, stockMap, invoicePicking);
    let waSent = false;
    let waError: string | undefined;

    if (sendWaFonnte && block.pickingItems.length > 0) {
      const target = (waGroupTarget || DEFAULT_ONLINE_PICKING_WA_GROUP || getFonnteConfig().groupTarget || '').trim();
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
      waText,
      waSent,
      waError,
    });

    for (const entry of block.plannedOrders) {
      const ord = entry.order;
      const enrichedItems = (ord.items || []).map((it) => {
        const cleanSku = String(it.sku || '').trim().toUpperCase();
        const avail = stockMap.get(cleanSku);
        return avail && avail.primaryLokasi && avail.primaryLokasi !== '-'
          ? { ...it, lokasi: avail.primaryLokasi }
          : it;
      });

      const nextOrd: IGLiveOrder = {
        ...ord,
        status: ord.status === 'dikirim' || ord.status === 'selesai' || ord.status === 'batal' ? ord.status : 'diproses',
        daily_seq_no: entry.seqNo,
        daily_seq_date: entry.seqDate,
        batch_id: block.batchNoSj,
        picking_invoice: invoicePicking || ord.picking_invoice,
        is_picking_printed: true,
        petugas_picking: ord.petugas_picking || actor || 'Admin Gudang',
        items: enrichedItems,
        updated_at: nowIso,
      };
      updatedOrders.push(nextOrd);
    }
  }

  // Persist batch updates to Supabase ig_live_orders
  if (updatedOrders.length > 0) {
    await syncIgLiveOrdersToSupabase(updatedOrders);
    // Sync status 'Diproses' to GAS in background (non-blocking)
    const targetGas = (gasUrl || DEFAULT_IG_LIVE_GAS_URL).trim();
    if (targetGas) {
      Promise.all(
        updatedOrders.map((o) =>
          postUpdateStatusToGas(targetGas, o.no_pesanan || o.id, 'Diproses').catch(() => {})
        )
      ).catch(() => {});
    }
  }

  return { updatedOrders, createdBatches };
}

export interface IGLiveItemPickingProgress {
  status: 'waiting' | 'picked' | 'picking' | 'short' | 'untracked';
  pickedQty: number;
  requiredQty: number;
  shortQty: number;
}

export interface IGLiveOrderPickingProgress {
  status: 'waiting' | 'picked' | 'picking' | 'short' | 'untracked';
  pickedQty: number;
  requiredQty: number;
  shortQty: number;
}

export interface IGLivePickingProgressResult {
  itemStatusMap: Map<string, IGLiveItemPickingProgress>;
  orderStatusMap: Map<string, IGLiveOrderPickingProgress>;
  invoiceByBatch: Map<string, string>;
}

export function computeIgLivePickingProgress(
  orders: IGLiveOrder[],
  pickingRows: PickingListItem[]
): IGLivePickingProgressResult {
  const itemStatusMap = new Map<string, IGLiveItemPickingProgress>();
  const orderStatusMap = new Map<string, IGLiveOrderPickingProgress>();
  const invoiceByBatch = new Map<string, string>();

  // Map batchId::SKU -> { req, picked, done }
  const batchSkuMap = new Map<string, { req: number; picked: number; hasDone: boolean }>();
  for (const r of pickingRows) {
    const batchId = String(r.no_sj || '').trim();
    const sku = String(r.sku || '').trim().toUpperCase();
    if (!batchId || !sku) continue;
    if (r.invoice_picking && !invoiceByBatch.has(batchId)) {
      invoiceByBatch.set(batchId, r.invoice_picking);
    }
    const key = `${batchId}::${sku}`;
    const cur = batchSkuMap.get(key) || { req: 0, picked: 0, hasDone: false };
    cur.req += Number(r.qty_req) || 0;
    cur.picked += Number(r.qty_picked) || 0;
    if (String(r.status || '').toUpperCase() === 'SELESAI') cur.hasDone = true;
    batchSkuMap.set(key, cur);
  }

  // Allocate picked qty sequentially across orders in the same batch ordered by daily_seq_no
  const remainingPool = new Map<string, number>();
  const doneFlagPool = new Map<string, boolean>();
  for (const [k, v] of batchSkuMap.entries()) {
    remainingPool.set(k, v.picked);
    doneFlagPool.set(k, v.hasDone);
  }

  const sortedOrders = [...orders].sort((a, b) => (a.daily_seq_no || 999999) - (b.daily_seq_no || 999999));

  for (const ord of sortedOrders) {
    const ordKey = String(ord.no_pesanan || ord.id || '').trim();
    const batchId = String(ord.batch_id || '').trim();
    if (!batchId) {
      orderStatusMap.set(ordKey, { status: 'untracked', pickedQty: 0, requiredQty: 0, shortQty: 0 });
      continue;
    }

    let totalReq = 0;
    let totalPicked = 0;
    let hasShort = false;
    let hasTracked = false;

    (ord.items || []).forEach((it, idx) => {
      const sku = String(it.sku || '').trim().toUpperCase();
      const qty = Number(it.qty) || 1;
      const poolKey = `${batchId}::${sku}`;
      const itemKey = `${ordKey}::${idx}::${it.sku}`;

      if (!batchSkuMap.has(poolKey)) {
        itemStatusMap.set(itemKey, { status: 'waiting', pickedQty: 0, requiredQty: qty, shortQty: 0 });
        totalReq += qty;
        return;
      }

      hasTracked = true;
      const availPicked = remainingPool.get(poolKey) || 0;
      const allocated = Math.min(qty, availPicked);
      remainingPool.set(poolKey, Math.max(0, availPicked - allocated));
      const isDone = Boolean(doneFlagPool.get(poolKey));

      totalReq += qty;
      totalPicked += allocated;

      if (allocated >= qty) {
        itemStatusMap.set(itemKey, { status: 'picked', pickedQty: qty, requiredQty: qty, shortQty: 0 });
      } else if (isDone && allocated < qty) {
        hasShort = true;
        itemStatusMap.set(itemKey, { status: 'short', pickedQty: allocated, requiredQty: qty, shortQty: qty - allocated });
      } else if (allocated > 0) {
        itemStatusMap.set(itemKey, { status: 'picking', pickedQty: allocated, requiredQty: qty, shortQty: 0 });
      } else {
        itemStatusMap.set(itemKey, { status: 'waiting', pickedQty: 0, requiredQty: qty, shortQty: 0 });
      }
    });

    if (!hasTracked) {
      orderStatusMap.set(ordKey, { status: 'waiting', pickedQty: 0, requiredQty: totalReq, shortQty: 0 });
    } else if (hasShort) {
      orderStatusMap.set(ordKey, {
        status: 'short',
        pickedQty: totalPicked,
        requiredQty: totalReq,
        shortQty: Math.max(0, totalReq - totalPicked),
      });
    } else if (totalReq > 0 && totalPicked >= totalReq) {
      orderStatusMap.set(ordKey, { status: 'picked', pickedQty: totalPicked, requiredQty: totalReq, shortQty: 0 });
    } else if (totalPicked > 0) {
      orderStatusMap.set(ordKey, { status: 'picking', pickedQty: totalPicked, requiredQty: totalReq, shortQty: 0 });
    } else {
      orderStatusMap.set(ordKey, { status: 'waiting', pickedQty: 0, requiredQty: totalReq, shortQty: 0 });
    }
  }

  return { itemStatusMap, orderStatusMap, invoiceByBatch };
}
