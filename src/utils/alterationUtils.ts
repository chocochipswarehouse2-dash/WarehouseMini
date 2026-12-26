/**
 * Utility functions for Alteration & Repair detection & validation
 */

export function hasValidArData(arData: any): boolean {
  if (!arData || typeof arData !== 'object') return false;

  const cleanFormId = String(arData.id_form_alter || '').trim();
  const hasFormId =
    cleanFormId.length > 0 &&
    cleanFormId !== '-' &&
    cleanFormId.toLowerCase() !== 'none' &&
    cleanFormId.toLowerCase() !== 'null' &&
    cleanFormId.toLowerCase() !== 'undefined';

  const cleanAltDetail = String(arData.alteration_detail || '').trim();
  const hasAltDetail =
    cleanAltDetail.length > 0 &&
    cleanAltDetail !== '-' &&
    cleanAltDetail.toLowerCase() !== 'none' &&
    cleanAltDetail.toLowerCase() !== 'tanpa alterasi' &&
    cleanAltDetail.toLowerCase() !== 'tidak ada' &&
    cleanAltDetail.toLowerCase() !== 'null' &&
    cleanAltDetail.toLowerCase() !== 'undefined';

  const cleanRepDetail = String(arData.repair_detail || '').trim();
  const hasRepDetail =
    cleanRepDetail.length > 0 &&
    cleanRepDetail !== '-' &&
    cleanRepDetail.toLowerCase() !== 'none' &&
    cleanRepDetail.toLowerCase() !== 'tidak ada' &&
    cleanRepDetail.toLowerCase() !== 'null' &&
    cleanRepDetail.toLowerCase() !== 'undefined';

  // Hanya anggap valid data alterasi jika memiliki ID Form Alter, atau instruksi alter/repair spesifik.
  // Catatan log pengiriman antar store/gudang (kurir, tanggal kirim) BUKAN bukti alterasi pakaian.
  return hasFormId || hasAltDetail || hasRepDetail;
}

const PLACEHOLDER_ALTER_VALUES = new Set([
  '-',
  '--',
  'none',
  'null',
  'undefined',
  'tanpa alterasi',
  'tidak ada',
  'sesuai instruksi store',
  'sesuai catatan',
]);

export function cleanAlterText(val?: string | null): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (PLACEHOLDER_ALTER_VALUES.has(s.toLowerCase())) return '';
  return s;
}

export function normalizePhotoUrlList(
  ...sources: Array<string[] | string | undefined | null>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const src of sources) {
    const arr = Array.isArray(src) ? src : typeof src === 'string' ? [src] : [];
    for (const raw of arr) {
      const url = String(raw || '').trim();
      if (!url || seen.has(url)) continue;
      if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:image/')) {
        seen.add(url);
        result.push(url);
      }
    }
  }
  return result;
}

export function getGoogleDriveFileId(url?: string | null): string | null {
  const raw = String(url || '').trim();
  if (!raw) return null;
  const patterns = [
    /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})/,
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /drive\.google\.com\/(?:uc|open|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]{10,})/,
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

export function getGoogleDriveViewerUrl(url?: string | null): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  const id = getGoogleDriveFileId(raw);
  if (id) return `https://drive.google.com/file/d/${id}/view`;
  return raw;
}

export function getHighResPhotoUrl(url?: string | null): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  const id = getGoogleDriveFileId(raw);
  if (id && raw.includes('lh3.googleusercontent.com/d/')) {
    return `https://lh3.googleusercontent.com/d/${id}=s2400`;
  }
  return raw;
}

export function isRealAlterItem(it: any): boolean {
  if (!it) return false;

  // 1. If needs_alteration is explicitly false/0/tidak/no, then user did NOT opt for alteration
  if (
    it.needs_alteration === false ||
    it.needs_alteration === 'false' ||
    it.needs_alteration === 0 ||
    it.needs_alteration === '0' ||
    it.needs_alteration === 'tidak' ||
    it.needs_alteration === 'no'
  ) {
    return false;
  }

  // 2. Check boolean or string needs_alteration for true value
  if (
    it.needs_alteration === true ||
    it.needs_alteration === 'true' ||
    it.needs_alteration === 1 ||
    it.needs_alteration === '1' ||
    it.needs_alteration === 'ya' ||
    it.needs_alteration === 'yes'
  ) {
    return true;
  }

  // 3. If needs_alteration is null/undefined, check for explicit form ID, layanan_type, or detailed instructions (Alteration OR Repair)
  const cleanFormId = String(it.id_form_alter || '').trim();
  const hasFormId =
    cleanFormId.length > 0 &&
    cleanFormId !== '-' &&
    cleanFormId.toLowerCase() !== 'none' &&
    cleanFormId.toLowerCase() !== 'null' &&
    cleanFormId.toLowerCase() !== 'undefined' &&
    cleanFormId.toLowerCase() !== 'auto';

  const hasAltDetail = cleanAlterText(it.alteration_detail).length > 0;
  const hasRepDetail = cleanAlterText(it.repair_detail).length > 0;
  const layanan = String(it.layanan_type || '').trim().toLowerCase();
  const hasLayanan = layanan === 'alteration' || layanan === 'repair' || layanan === 'both';

  return hasFormId || hasAltDetail || hasRepDetail || hasLayanan;
}

export function isStandaloneArOrder(order: any): boolean {
  if (!order) return false;
  const noPesanan = String(order.no_pesanan || '').trim().toUpperCase();
  // Pesanan Manual Shipment (MS...) tidak pernah merupakan AR Standalone
  if (noPesanan.startsWith('MS')) return false;
  if (noPesanan.startsWith('AR-') || noPesanan.startsWith('REP-') || noPesanan.startsWith('ALT-')) {
    return true;
  }
  return order.order_type === 'alteration_repair' && hasValidArData(order.alteration_repair_data);
}

export function hasRealAlterItems(order: any): boolean {
  if (!order) return false;
  if (isStandaloneArOrder(order)) return true;
  if (hasValidArData(order.alteration_repair_data)) return true;

  return Array.isArray(order.items) && order.items.some(isRealAlterItem);
}

export function getRealAlterItems(order: any): any[] {
  if (!order || !Array.isArray(order.items)) return [];
  if (hasRealAlterItems(order)) {
    const itemsWithAlter = order.items.filter(isRealAlterItem);
    return itemsWithAlter.length > 0 ? itemsWithAlter : order.items;
  }
  return order.items.filter(isRealAlterItem);
}

export function getOrderAlterationPhotos(order: any): string[] {
  if (!order) return [];
  const itemPhotos = Array.isArray(order.items)
    ? order.items.flatMap((it: any) => (Array.isArray(it?.foto_urls) ? it.foto_urls : []))
    : [];
  return normalizePhotoUrlList(
    itemPhotos,
    order.alteration_repair_data?.foto_urls,
    order.foto_urls
  );
}

export interface ItemAlterationSummary {
  isAlter: boolean;
  idFormAlter: string;
  layananType: string;
  layananLabel: string;
  alterationDetail: string;
  repairDetail: string;
  combinedInstruction: string;
  kondisi: string;
  perkiraanSelesai: string;
  itemPhotos: string[];
  orderPhotos: string[];
  allPhotos: string[];
}

export function getItemAlterationSummary(order: any, item: any): ItemAlterationSummary {
  const arData = order?.alteration_repair_data;
  const isArOrder = isStandaloneArOrder(order);
  const itemIsAlter = isRealAlterItem(item);
  const isAlter = itemIsAlter || isArOrder;

  const orderItemsLen = Array.isArray(order?.items) ? order.items.length : 0;
  const allowOrderLevelFallback = isArOrder || (itemIsAlter && orderItemsLen <= 1);

  const alterationDetail =
    cleanAlterText(item?.alteration_detail) ||
    (allowOrderLevelFallback ? cleanAlterText(arData?.alteration_detail || order?.alteration_detail) : '');

  const repairDetail =
    cleanAlterText(item?.repair_detail) ||
    (allowOrderLevelFallback ? cleanAlterText(arData?.repair_detail || order?.repair_detail) : '');

  const rawFormId =
    String(item?.id_form_alter || '').trim() ||
    (isArOrder ? String(arData?.id_form_alter || '').trim() : '');
  const idFormAlter =
    rawFormId && rawFormId !== '-' && rawFormId.toLowerCase() !== 'none'
      ? rawFormId
      : isArOrder
        ? String(order?.no_pesanan || '').trim()
        : '';

  const rawLayanan = String(
    item?.layanan_type || (isArOrder ? arData?.layanan_type || order?.layanan_type : '') || ''
  )
    .trim()
    .toLowerCase();

  let layananType = rawLayanan;
  if (!layananType) {
    if (alterationDetail && repairDetail) layananType = 'both';
    else if (repairDetail) layananType = 'repair';
    else if (isAlter) layananType = 'alteration';
  }

  const layananLabel =
    layananType === 'both'
      ? 'Alter & Repair'
      : layananType === 'repair'
        ? 'Repair'
        : 'Alteration';

  const parts: string[] = [];
  if (alterationDetail) {
    parts.push(repairDetail ? `Alter: ${alterationDetail}` : alterationDetail);
  }
  if (repairDetail) {
    parts.push(alterationDetail ? `Repair: ${repairDetail}` : `Repair: ${repairDetail}`);
  }
  const combinedInstruction = parts.join(' • ');

  const kondisi =
    cleanAlterText(item?.kondisi) ||
    (isArOrder ? cleanAlterText(arData?.kondisi || order?.kondisi) : '');

  const perkiraanSelesai = isArOrder
    ? String(arData?.perkiraan_selesai || order?.perkiraan_selesai || '').trim()
    : '';

  const itemPhotos = normalizePhotoUrlList(item?.foto_urls);
  const orderPhotos = isArOrder
    ? normalizePhotoUrlList(arData?.foto_urls, order?.foto_urls)
    : [];
  const allPhotos = normalizePhotoUrlList(itemPhotos, orderPhotos);

  return {
    isAlter,
    idFormAlter,
    layananType,
    layananLabel,
    alterationDetail,
    repairDetail,
    combinedInstruction,
    kondisi,
    perkiraanSelesai,
    itemPhotos,
    orderPhotos,
    allPhotos,
  };
}

/**
 * Utility functions for Store Drop & Courier Shipment logic
 */
export function isKirimKeStoreOrder(order: any): boolean {
  if (!order) return false;
  if (order.tujuan_pengiriman === 'store' || order.delivery_method === 'drop_store') return true;
  if (order.alteration_repair_data?.tujuan_pengembalian === 'store') return true;

  const tujuan = String(order.nama_tujuan || '').toLowerCase();
  const alamat = String(order.alamat_tujuan || '').toLowerCase();
  const jasa = String(order.jasa_kirim || '').toLowerCase();

  if (tujuan.includes('store') || tujuan.startsWith('toko')) return true;
  if (alamat.includes('store') || alamat.includes('toko chocochips') || alamat.includes('[drop off store]')) return true;
  if (
    jasa.includes('internal') ||
    jasa.includes('ambil di store') ||
    jasa.includes('pickup store') ||
    jasa.includes('drop ke store') ||
    jasa.includes('handover store')
  ) {
    return true;
  }

  return false;
}

export function isExternalCourier(jasaKirim?: string): boolean {
  if (!jasaKirim) return false;
  const j = jasaKirim.toLowerCase().trim();
  if (!j || j === '-' || j === '--') return false;
  if (
    j.includes('drop ke store') ||
    j.includes('internal') ||
    j.includes('ambil di store') ||
    j.includes('pickup store') ||
    j.includes('handover store') ||
    j === 'drop_store'
  ) {
    return false;
  }
  return true;
}

export function orderNeedsResi(order: any): boolean {
  if (!order || order.status === 'batal') return false;
  const isStoreDrop = isKirimKeStoreOrder(order);
  const isCourier = isExternalCourier(order.jasa_kirim);

  if (isStoreDrop && !isCourier) {
    // Drop di toko tanpa jasa kirim eksternal -> TIDAK PERLU UPDATE RESI
    return false;
  }
  return true;
}

/**
 * Single source of truth penyelesaian pengiriman Manual/Alter.
 * Karena di operasional jasa kirim bisa berubah di tengah jalan (mis. JNE -> Kurir Internal / GoSend),
 * pesanan dianggap selesai jika SALAH SATU bukti pengiriman sudah terisi:
 * No. Resi ATAU Jadwal Kirim Store.
 */
export function isOrderDeliveryFulfilled(order: any): boolean {
  if (!order) return false;
  const st = String(order.status || '').toLowerCase().trim();
  if (st === 'batal') return false;
  const hasResi = Boolean(order.no_resi && String(order.no_resi).trim());
  const hasJadwalStore = Boolean(order.tgl_jadwal_kirim_store && String(order.tgl_jadwal_kirim_store).trim());
  if (hasResi || hasJadwalStore) return true;
  if (!orderNeedsResi(order)) {
    return st === 'dikirim' || st === 'selesai';
  }
  return false;
}

