/**
 * Pure Codec & Normalizer untuk Snapshot Terkompresi Analisa Pesanan (Gzip `.json.gz`).
 *
 * Single Source of Truth — TIDAK boleh mengimpor API browser, React, localDb, atau Supabase
 * agar dapat di-bundle langsung oleh browser maupun CLI `tools/build_order_analytics_snapshot.cjs` via `esbuild`.
 *
 * Aturan mutlak: 100% Qty-Only (tanpa field value / rupiah / omzet / AOV).
 */

export const ORDER_ANALYTICS_SNAPSHOT_ID = 'order_analytics_latest';
export const ORDER_ANALYTICS_SNAPSHOT_PATH = 'snapshots/order_analytics_records_v1.json.gz';
export const IDB_ORDER_ANALYTICS_SNAPSHOT_KEY = 'wms_order_analytics_snapshot_v1';

export const ONLINE_ANALYTICS_SELECT = [
  'id',
  'marketplace',
  'order_no',
  'wms_status',
  'order_created_at',
  'paid_at',
  'created_at',
  'updated_at',
  'courier_name',
  'courier_raw',
  'courier_group',
  'service_tier',
  'cancel_reason',
  'hold_reason',
  'buyer_username',
  'recipient_name',
  'recipient_phone',
  'city',
  'province',
  'is_preorder',
  'items',
].join(',');

export type CodecAnalyticsChannel =
  | 'shopee'
  | 'tiktok'
  | 'website'
  | 'woocommerce'
  | 'manual'
  | 'alter'
  | 'iglive';

export type CodecShippingServiceTierKey =
  | 'instant'
  | 'sameday'
  | 'nextday'
  | 'reguler'
  | 'hemat'
  | 'kargo'
  | 'pickup_other';

export type CodecOrderOutcome = 'completed' | 'active_open' | 'cancelled' | 'returned';

export interface CodecOrderItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  item_type: 'sale' | 'gift' | 'packaging';
}

export interface CodecOrderRecord {
  uid: string;
  orderNo: string;
  channel: CodecAnalyticsChannel;
  createdMs: number;
  dateKeyWib: string;
  monthKeyWib: string;
  yearWib: number;
  monthIndexWib: number;
  dayOfWeekWib: number; // 0=Mon..6=Sun
  hourWib: number; // 0..23
  outcome: CodecOrderOutcome;
  rawStatus: string;
  cancelReasonRaw: string;
  cancelCategory: string;
  serviceTier: CodecShippingServiceTierKey;
  courierNormalized: string;
  isPreorder: boolean;
  buyerKey: string;
  city: string;
  province: string;
  totalQty: number;
  items: CodecOrderItem[];
}

export type CompactItemTuple = [
  skuIdx: number,
  qty: number,
  itemTypeCode: number, // 0=sale, 1=gift, 2=packaging
  fallbackNameIdx: number, // -1 jika tidak perlu
  fallbackSizeIdx: number, // -1 jika tidak perlu
];

export type CompactOrderTuple = [
  channelCode: number, // 0=shopee, 1=tiktok, 2=website, 3=woocommerce
  orderNo: string,
  createdSec: number,
  outcomeCode: number, // 0=completed, 1=active_open, 2=cancelled, 3=returned
  tierCode: number, // 0..6
  courierIdx: number,
  flagsBitmask: number, // bit 0 = isPreorder
  cancelCatIdx: number,
  cancelRawIdx: number,
  buyerKey: string,
  cityIdx: number,
  provIdx: number,
  items: CompactItemTuple[],
];

export interface CompactOrderAnalyticsSnapshotV1 {
  schemaVersion: 1;
  generatedAt: string;
  maxOnlineUpdatedAt: string;
  onlineRowCount: number;
  dict: {
    sku: string[];
    courier: string[];
    city: string[];
    province: string[];
    cancelCat: string[];
    cancelRaw: string[];
    fallbackName: string[];
    fallbackSize: string[];
  };
  orders: CompactOrderTuple[];
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const CHANNEL_TO_CODE: Record<string, number> = {
  shopee: 0,
  tiktok: 1,
  website: 2,
  woocommerce: 3,
};
const CODE_TO_CHANNEL: Array<'shopee' | 'tiktok' | 'website' | 'woocommerce'> = [
  'shopee',
  'tiktok',
  'website',
  'woocommerce',
];

const OUTCOME_TO_CODE: Record<CodecOrderOutcome, number> = {
  completed: 0,
  active_open: 1,
  cancelled: 2,
  returned: 3,
};
const CODE_TO_OUTCOME: CodecOrderOutcome[] = ['completed', 'active_open', 'cancelled', 'returned'];

const TIER_TO_CODE: Record<CodecShippingServiceTierKey, number> = {
  instant: 0,
  sameday: 1,
  nextday: 2,
  reguler: 3,
  hemat: 4,
  kargo: 5,
  pickup_other: 6,
};
const CODE_TO_TIER: CodecShippingServiceTierKey[] = [
  'instant',
  'sameday',
  'nextday',
  'reguler',
  'hemat',
  'kargo',
  'pickup_other',
];

const ITEM_TYPE_TO_CODE: Record<'sale' | 'gift' | 'packaging', number> = {
  sale: 0,
  gift: 1,
  packaging: 2,
};
const CODE_TO_ITEM_TYPE: Array<'sale' | 'gift' | 'packaging'> = ['sale', 'gift', 'packaging'];

export function getWibParts(ms: number): {
  dateKeyWib: string;
  monthKeyWib: string;
  yearWib: number;
  monthIndexWib: number;
  dayOfMonthWib: number;
  dayOfWeekWib: number; // 0=Mon..6=Sun
  hourWib: number;
} {
  const shifted = new Date(ms + WIB_OFFSET_MS);
  const yearWib = shifted.getUTCFullYear();
  const monthIndexWib = shifted.getUTCMonth();
  const dayOfMonthWib = shifted.getUTCDate();
  const hourWib = shifted.getUTCHours();
  const jsDow = shifted.getUTCDay();
  const dayOfWeekWib = jsDow === 0 ? 6 : jsDow - 1;
  const mm = String(monthIndexWib + 1).padStart(2, '0');
  const dd = String(dayOfMonthWib).padStart(2, '0');
  return {
    dateKeyWib: `${yearWib}-${mm}-${dd}`,
    monthKeyWib: `${yearWib}-${mm}`,
    yearWib,
    monthIndexWib,
    dayOfMonthWib,
    dayOfWeekWib,
    hourWib,
  };
}

export function parseFlexibleTimestampMs(...candidates: Array<string | null | undefined>): number {
  for (const raw of candidates) {
    if (!raw) continue;
    const str = String(raw).trim();
    if (!str || str === '-') continue;

    // Format DD/MM/YYYY HH:mm(:ss) atau DD-MM-YYYY
    const idMatch = str.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[\sT](\d{1,2}):(\d{2})(?::(\d{2}))?)?/
    );
    if (idMatch) {
      const dd = Number(idMatch[1]);
      const mm = Number(idMatch[2]);
      const yyyy = Number(idMatch[3]);
      const hh = Number(idMatch[4] || 0);
      const min = Number(idMatch[5] || 0);
      const sec = Number(idMatch[6] || 0);
      if (yyyy >= 2018 && yyyy <= 2100 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        return Date.UTC(yyyy, mm - 1, dd, hh, min, sec) - WIB_OFFSET_MS;
      }
    }

    // Format YYYY-MM-DD HH:mm:ss tanpa timezone -> anggap WIB
    const bareIso = str.match(
      /^(\d{4})-(\d{2})-(\d{2})(?:[\sT](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
    );
    if (bareIso) {
      const yyyy = Number(bareIso[1]);
      const mm = Number(bareIso[2]);
      const dd = Number(bareIso[3]);
      const hh = Number(bareIso[4] || 12);
      const min = Number(bareIso[5] || 0);
      const sec = Number(bareIso[6] || 0);
      return Date.UTC(yyyy, mm - 1, dd, hh, min, sec) - WIB_OFFSET_MS;
    }

    const parsed = Date.parse(str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str);
    if (!Number.isNaN(parsed) && parsed > Date.UTC(2018, 0, 1)) {
      return parsed;
    }
  }
  return 0;
}

export function classifyShippingServiceTier(
  serviceTierRaw?: string | null,
  courierGroupRaw?: string | null,
  courierTextRaw?: string | null,
  extraServiceRaw?: string | null
): CodecShippingServiceTierKey {
  const combined = `${serviceTierRaw || ''} ${courierGroupRaw || ''} ${courierTextRaw || ''} ${extraServiceRaw || ''}`
    .toLowerCase()
    .replace(/[_-]+/g, ' ');

  if (
    /\b(instant|instan|lalamove|go\s*send\s*instant|grab\s*express\s*instant|spx\s*instant|shopee\s*express\s*instant|instant\s*car|instant\s*2\s*jam|instant\s*prioritas)\b/.test(
      combined
    )
  ) {
    return 'instant';
  }
  if (
    /\b(same\s*day|sameday|paxel|go\s*send\s*same|grab\s*same|anteraja\s*same|spx\s*same|same\s*day\s*delivery)\b/.test(
      combined
    )
  ) {
    return 'sameday';
  }
  if (
    /\b(next\s*day|nextday|jne\s*yes|\byes\b|\bons\b|sicepat\s*best|j&t\s*super|jnt\s*super|tiki\s*ons|besok\s*sampai|express\s*1\s*hari)\b/.test(
      combined
    )
  ) {
    return 'nextday';
  }
  if (
    /\b(kargo|cargo|\bjtr\b|trucking|gokil|sentral\s*cargo|jne\s*trucking|rex|dakota|indah\s*cargo)\b/.test(
      combined
    )
  ) {
    return 'kargo';
  }
  if (/\b(hemat|ekonomi|economy|\beco\b|jne\s*oke|halu|spx\s*hemat|j&t\s*eco)\b/.test(combined)) {
    return 'hemat';
  }
  if (
    /\b(ambil\s*di|self\s*pickup|pick\s*up\s*store|ambil\s*toko|kirim\s*ke\s*store|outlet|store\s*pickup|diambil\s*sendiri)\b/.test(
      combined
    )
  ) {
    return 'pickup_other';
  }
  if (
    /\b(reguler|regular|\breg\b|standard|standar|std|ctc|ez|spx|jne|j&t|jnt|sicepat|anteraja|ninja|id\s*express|pos\s*indonesia|lion\s*parcel|wahana|tiki|sap|jt)\b/.test(
      combined
    )
  ) {
    return 'reguler';
  }
  return 'pickup_other';
}

export function normalizeCourierBrand(rawCourier?: string | null, rawService?: string | null): string {
  const s = `${rawCourier || ''} ${rawService || ''}`.toLowerCase();
  if (!s.trim()) return 'Belum Diisi / Store';
  if (s.includes('spx') || s.includes('shopee express') || s.includes('shopee xpress')) return 'SPX Express';
  if (s.includes('j&t') || s.includes('jnt') || s.includes('j & t')) return 'J&T Express';
  if (s.includes('jne')) return 'JNE';
  if (s.includes('gosend') || s.includes('go-send') || s.includes('gojek') || s.includes('go send')) return 'GoSend';
  if (s.includes('grab')) return 'GrabExpress';
  if (s.includes('lalamove')) return 'Lalamove';
  if (s.includes('paxel')) return 'Paxel';
  if (s.includes('sicepat') || s.includes('si cepat')) return 'SiCepat';
  if (s.includes('anteraja') || s.includes('anter aja')) return 'AnterAja';
  if (s.includes('ninja')) return 'Ninja Xpress';
  if (s.includes('id express') || s.includes('idx')) return 'ID Express';
  if (s.includes('lion')) return 'Lion Parcel';
  if (s.includes('pos indonesia') || s.includes('pos kilat') || /\bpos\b/.test(s)) return 'Pos Indonesia';
  if (s.includes('tiki')) return 'TIKI';
  if (s.includes('wahana')) return 'Wahana';
  if (s.includes('sap')) return 'SAP Express';
  if (s.includes('ambil') || s.includes('store') || s.includes('outlet') || s.includes('pickup')) {
    return 'Ambil / Kirim Store';
  }
  const clean = String(rawCourier || '').trim();
  return clean ? clean.slice(0, 28) : 'Lainnya';
}

export type CancelResponsibility = 'internal' | 'buyer_payment' | 'courier_other';

export function categorizeCancelReason(rawReason?: string | null): string {
  const s = String(rawReason || '').trim().toLowerCase();
  if (!s || s === '-') return 'Tanpa Keterangan / Sistem';
  // 1. Pembayaran Gagal / Kadaluarsa (prioritas eksplisit SEBELUM SLA Penjual agar "pembeli terlambat membayar" tidak salah masuk Internal!)
  if (
    /(belum dibayar|terlambat membayar|pembeli terlambat bayar|telat bayar|pembayaran gagal|gagal bayar|unpaid|payment fail|payment expired|pembayaran kadaluarsa)/.test(
      s
    )
  ) {
    return 'Pembayaran Gagal / Kadaluarsa';
  }
  // 2. Internal — Stok / Varian Kosong (hindari "habis" polos agar "waktu habis" tidak salah masuk Stok Kosong)
  if (/(produk habis|stok habis|barang habis|stok|stock|kosong|sold|out of stock|varian tidak tersedia|barang kosong)/.test(s)) {
    return 'Stok / Varian Kosong';
  }
  // 3. Internal — Keterlambatan / SLA Penjual (hanya keterlambatan pengiriman/penjual, bukan pembeli terlambat bayar)
  if (
    /(penjual gagal mengirim|penjual tidak mengatur pengiriman|gagal mengirimkan pesanan tepat waktu|tidak mengatur pengiriman tepat waktu|melewati batas pengiriman|telat kirim|terlambat kirim|batas waktu kirim|pre.?order|overdue|late ship)/.test(
      s
    )
  ) {
    return 'Keterlambatan / SLA Penjual';
  }
  // 4. Internal — Dibatalkan Penjual / CS (kecualikan alasan utama pembeli / kurir / pembayaran meski diikuti catatan penarikan CS)
  if (/(dibatalkan oleh penjual|seller cancel|kesalahan penjual)/.test(s)) {
    return 'Dibatalkan Penjual / Internal';
  }
  if (
    /(paket ditarik|diamankan oleh cs)/.test(s) &&
    !/(dibatalkan oleh pembeli|buyer|\(user\)|pengiriman gagal|gagal kirim|belum dibayar|terlambat membayar)/.test(s)
  ) {
    return 'Dibatalkan Penjual / Internal';
  }
  // 5. Pembayaran Gagal / Kadaluarsa (umum)
  if (/(bayar|unpaid|payment|pembayaran|kadaluarsa|expired|auto.?cancel)/.test(s)) {
    return 'Pembayaran Gagal / Kadaluarsa';
  }
  // 6. Dibatalkan Pembeli
  if (
    /(dibatalkan oleh pembeli|pembeli|buyer|\(user\)|need to change|berubah pikiran|ubah pesanan|salah pilih|ganti alamat|pesan ulang|duplikat|double|tidak jadi|tidak perlu lagi|menemukan yang lebih murah|harga yang lebih terjangkau|voucher|cancel by customer|permintaan)/.test(
      s
    )
  ) {
    return 'Dibatalkan Pembeli';
  }
  // 7. Kendala Kurir / Alamat
  if (/(kurir|pickup|pick.?up|alamat tidak|tidak terjangkau|gagal kirim|pengiriman|ekspedisi|driver)/.test(s)) {
    return 'Kendala Kurir / Alamat';
  }
  return 'Alasan Lainnya';
}

export function classifyCancelResponsibility(
  category: string,
  rawReason?: string | null
): CancelResponsibility {
  if (
    category === 'Stok / Varian Kosong' ||
    category === 'Keterlambatan / SLA Penjual' ||
    category === 'Dibatalkan Penjual / Internal' ||
    category === 'Keterlambatan / Pre-Order'
  ) {
    return 'internal';
  }
  if (category === 'Pembayaran Gagal / Kadaluarsa' || category === 'Dibatalkan Pembeli') {
    return 'buyer_payment';
  }
  const s = String(rawReason || '').toLowerCase();
  const isNonInternalReason =
    /(dibatalkan oleh pembeli|buyer|\(user\)|pengiriman gagal|gagal kirim|belum dibayar|terlambat membayar)/.test(s);
  if (
    /(produk habis|stok habis|barang habis|stok|dibatalkan oleh penjual|penjual gagal mengirim|penjual tidak mengatur pengiriman|kesalahan penjual)/.test(
      s
    ) ||
    (!isNonInternalReason && /(paket ditarik|diamankan oleh cs)/.test(s))
  ) {
    return 'internal';
  }
  return 'courier_other';
}

export function normalizeBuyerKey(
  username?: string | null,
  phone?: string | null,
  name?: string | null
): string {
  const cleanUser = String(username || '').trim().toLowerCase();
  if (cleanUser && cleanUser !== '-' && !cleanUser.includes('***')) {
    return `u:${cleanUser}`;
  }
  const cleanPhone = String(phone || '').replace(/[^0-9]/g, '');
  if (cleanPhone.length >= 8) {
    return `p:${cleanPhone.slice(-10)}`;
  }
  const cleanName = String(name || '').trim().toLowerCase();
  if (cleanName && cleanName.length >= 3 && !cleanName.includes('***')) {
    return `n:${cleanName}`;
  }
  return '';
}

export function normalizeCityLabel(
  city?: string | null,
  province?: string | null,
  fallbackAddress?: string | null
): {
  city: string;
  province: string;
} {
  let c = String(city || '').trim();
  const p = String(province || '').trim();
  if (!c && fallbackAddress) {
    const addr = String(fallbackAddress);
    const match = addr.match(
      /\b(Jakarta\s+\w+|Bandung|Surabaya|Medan|Semarang|Makassar|Tangerang(?:\s+Selatan)?|Bekasi|Depok|Bogor|Yogyakarta|Denpasar|Bali|Malang|Palembang|Batam|Balikpapan|Samarinda|Pekanbaru|Solo|Surakarta)\b/i
    );
    if (match) c = match[1];
  }
  c = c.replace(/^(kota|kab\.?|kabupaten)\s+/i, '').trim();
  if (!c) return { city: '', province: p };
  const titled = c
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
  return { city: titled, province: p };
}

export function normalizeOnlineRowToAnalyticsCore(row: any): CodecOrderRecord | null {
  const mpRaw = String(row?.marketplace || 'shopee').toLowerCase().trim();
  const channel: CodecAnalyticsChannel =
    mpRaw === 'tiktok' || mpRaw === 'website' || mpRaw === 'woocommerce' ? mpRaw : 'shopee';

  const createdMs = parseFlexibleTimestampMs(row?.order_created_at, row?.paid_at, row?.created_at);
  if (!createdMs) return null;

  const wib = getWibParts(createdMs);
  const wmsStatus = String(row?.wms_status || 'new').toLowerCase().trim();
  let outcome: CodecOrderOutcome = 'active_open';
  if (wmsStatus === 'cancelled') outcome = 'cancelled';
  else if (wmsStatus === 'returned') outcome = 'returned';
  else if (
    wmsStatus === 'shipped' ||
    wmsStatus === 'handed_over' ||
    wmsStatus === 'completed' ||
    wmsStatus === 'delivered'
  ) {
    outcome = 'completed';
  }

  const rawItems: any[] = Array.isArray(row?.items) ? row.items : [];
  const saleItems: CodecOrderItem[] = [];
  let totalQty = 0;

  for (const it of rawItems) {
    const itemType =
      it?.item_type === 'gift' || it?.item_type === 'packaging' ? it.item_type : 'sale';
    const qty = Math.max(1, Number(it?.qty || 1));
    if (itemType === 'sale') {
      totalQty += qty;
    }
    saleItems.push({
      sku: String(it?.sku || it?.sku_raw || '-').trim().toUpperCase(),
      nama_produk: String(it?.nama_produk || it?.sku || 'Produk').trim(),
      size: String(it?.size || '-').trim(),
      qty,
      item_type: itemType,
    });
  }

  const cancelRaw = String(row?.cancel_reason || row?.hold_reason || '').trim();
  const loc = normalizeCityLabel(row?.city, row?.province);

  return {
    uid: `online:${row?.id || row?.order_no}`,
    orderNo: String(row?.order_no || row?.id || ''),
    channel,
    createdMs,
    dateKeyWib: wib.dateKeyWib,
    monthKeyWib: wib.monthKeyWib,
    yearWib: wib.yearWib,
    monthIndexWib: wib.monthIndexWib,
    dayOfWeekWib: wib.dayOfWeekWib,
    hourWib: wib.hourWib,
    outcome,
    rawStatus: wmsStatus,
    cancelReasonRaw: cancelRaw,
    cancelCategory: outcome === 'cancelled' ? categorizeCancelReason(cancelRaw) : '',
    serviceTier: classifyShippingServiceTier(
      row?.service_tier,
      row?.courier_group,
      row?.courier_name,
      row?.courier_raw
    ),
    courierNormalized: normalizeCourierBrand(row?.courier_name || row?.courier_raw, row?.service_tier),
    isPreorder: Boolean(row?.is_preorder),
    buyerKey: normalizeBuyerKey(row?.buyer_username, row?.recipient_phone, row?.recipient_name),
    city: loc.city,
    province: loc.province,
    totalQty: totalQty || saleItems.reduce((s, x) => s + x.qty, 0),
    items: saleItems,
  };
}

class StringDict {
  arr: string[] = [];
  private map = new Map<string, number>();
  intern(raw: string): number {
    const val = raw || '';
    const existing = this.map.get(val);
    if (existing !== undefined) return existing;
    const idx = this.arr.length;
    this.arr.push(val);
    this.map.set(val, idx);
    return idx;
  }
}

/**
 * Encode hanya record online (shopee, tiktok, website, woocommerce) menjadi
 * format dictionary-interned tuple lossless untuk kompresi Gzip `.json.gz`.
 */
export function encodeOnlineRecordsToCompactSnapshot(
  records: CodecOrderRecord[],
  maxOnlineUpdatedAt: string,
  generatedAt = new Date().toISOString()
): CompactOrderAnalyticsSnapshotV1 {
  const skuDict = new StringDict();
  const courierDict = new StringDict();
  const cityDict = new StringDict();
  const provDict = new StringDict();
  const cancelCatDict = new StringDict();
  const cancelRawDict = new StringDict();
  const fallbackNameDict = new StringDict();
  const fallbackSizeDict = new StringDict();

  const orders: CompactOrderTuple[] = [];
  const seen = new Set<string>();

  for (const r of records) {
    const chCode = CHANNEL_TO_CODE[r.channel];
    if (chCode === undefined) continue;
    const dedupKey = `${r.channel}:${r.orderNo}`;
    if (r.orderNo && seen.has(dedupKey)) continue;
    if (r.orderNo) seen.add(dedupKey);

    const createdSec = Math.floor(r.createdMs / 1000);
    const outcomeCode = OUTCOME_TO_CODE[r.outcome] ?? 1;
    const tierCode = TIER_TO_CODE[r.serviceTier] ?? 6;
    const courierIdx = courierDict.intern(r.courierNormalized || '');
    const flagsBitmask = r.isPreorder ? 1 : 0;
    const cancelCatIdx = cancelCatDict.intern(r.cancelCategory || '');
    const cancelRawIdx = cancelRawDict.intern(r.cancelReasonRaw || '');
    const cityIdx = cityDict.intern(r.city || '');
    const provIdx = provDict.intern(r.province || '');

    const compactItems: CompactItemTuple[] = [];
    for (const it of r.items) {
      const skuStr = String(it.sku || '-').trim().toUpperCase();
      const skuIdx = skuDict.intern(skuStr);
      const typeCode = ITEM_TYPE_TO_CODE[it.item_type] ?? 0;
      const qty = Math.max(1, Number(it.qty || 1));
      const needsName = skuStr === '-' || (Boolean(it.nama_produk) && it.nama_produk !== skuStr);
      const needsSize = Boolean(it.size) && it.size !== '-';
      const fbNameIdx = needsName ? fallbackNameDict.intern(it.nama_produk || '') : -1;
      const fbSizeIdx = needsSize ? fallbackSizeDict.intern(it.size || '') : -1;
      compactItems.push([skuIdx, qty, typeCode, fbNameIdx, fbSizeIdx]);
    }

    orders.push([
      chCode,
      r.orderNo,
      createdSec,
      outcomeCode,
      tierCode,
      courierIdx,
      flagsBitmask,
      cancelCatIdx,
      cancelRawIdx,
      r.buyerKey || '',
      cityIdx,
      provIdx,
      compactItems,
    ]);
  }

  return {
    schemaVersion: 1,
    generatedAt,
    maxOnlineUpdatedAt,
    onlineRowCount: orders.length,
    dict: {
      sku: skuDict.arr,
      courier: courierDict.arr,
      city: cityDict.arr,
      province: provDict.arr,
      cancelCat: cancelCatDict.arr,
      cancelRaw: cancelRawDict.arr,
      fallbackName: fallbackNameDict.arr,
      fallbackSize: fallbackSizeDict.arr,
    },
    orders,
  };
}

/**
 * Decode snapshot kompak kembali menjadi array CodecOrderRecord 100% lossless.
 */
export function decodeCompactSnapshotToRecords(
  snap: CompactOrderAnalyticsSnapshotV1
): CodecOrderRecord[] {
  if (!snap || snap.schemaVersion !== 1 || !Array.isArray(snap.orders) || !snap.dict) {
    return [];
  }
  const { sku, courier, city, province, cancelCat, cancelRaw, fallbackName, fallbackSize } =
    snap.dict;
  const out: CodecOrderRecord[] = new Array(snap.orders.length);

  for (let i = 0; i < snap.orders.length; i++) {
    const t = snap.orders[i];
    const channel = CODE_TO_CHANNEL[t[0]] || 'shopee';
    const orderNo = t[1];
    const createdMs = t[2] * 1000;
    const wib = getWibParts(createdMs);
    const outcome = CODE_TO_OUTCOME[t[3]] || 'active_open';
    const serviceTier = CODE_TO_TIER[t[4]] || 'pickup_other';
    const courierNormalized = courier[t[5]] || 'Belum Diisi / Store';
    const isPreorder = (t[6] & 1) === 1;
    const cancelCategory = cancelCat[t[7]] || '';
    const cancelReasonRaw = cancelRaw[t[8]] || '';
    const buyerKey = t[9] || '';
    const cityStr = city[t[10]] || '';
    const provStr = province[t[11]] || '';
    const rawItems = t[12] || [];

    const items: CodecOrderItem[] = new Array(rawItems.length);
    let saleQty = 0;
    let totalAllQty = 0;
    for (let j = 0; j < rawItems.length; j++) {
      const it = rawItems[j];
      const skuStr = sku[it[0]] || '-';
      const qty = Math.max(1, Number(it[1] || 1));
      const item_type = CODE_TO_ITEM_TYPE[it[2]] || 'sale';
      const nama_produk = it[3] >= 0 ? fallbackName[it[3]] || skuStr : skuStr;
      const size = it[4] >= 0 ? fallbackSize[it[4]] || '-' : '-';
      if (item_type === 'sale') saleQty += qty;
      totalAllQty += qty;
      items[j] = { sku: skuStr, nama_produk, size, qty, item_type };
    }

    const rawStatus =
      outcome === 'cancelled'
        ? 'cancelled'
        : outcome === 'returned'
          ? 'returned'
          : outcome === 'completed'
            ? 'handed_over'
            : 'new';

    out[i] = {
      uid: `online:${channel}_${orderNo}`,
      orderNo,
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
      cancelReasonRaw,
      cancelCategory,
      serviceTier,
      courierNormalized,
      isPreorder,
      buyerKey,
      city: cityStr,
      province: provStr,
      totalQty: saleQty || totalAllQty,
      items,
    };
  }

  return out;
}
