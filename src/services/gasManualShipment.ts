import {
  ManualShipmentOrder,
  ManualShipmentHistoryLog,
  ManualShipmentItem,
  ManualCourierGroup,
  ProductItem,
  PickingListItem,
} from '../types';
import {
  supabaseFetch,
  fetchSupabaseWatermark,
  createPickingSuratJalanSupabase,
  ensurePickingInvoiceForSjSupabase,
  fetchStockForSkus,
  isWarehouseLocation,
  getPickingPriority,
  getAreaFromLokasi,
  invalidatePickingListCache,
  StockRealtimeItem,
} from './supabase';
import {
  hasValidArData,
  isOrderDeliveryFulfilled,
  orderNeedsResi,
  isKirimKeStoreOrder,
  isRealAlterItem,
  isStandaloneArOrder,
  getItemAlterationSummary,
  normalizePhotoUrlList,
} from '../utils/alterationUtils';
import { globalRealtimeStore } from './store';
import { lookupProductBySku } from '../utils/productLookup';
import { formatWaPickingBatchMessage } from '../utils/waPickingFormatter';
import { getStoreCode } from '../utils/transactionGenerator';
import {
  getFonnteConfig,
  sendFonnteMessage,
  DEFAULT_BLOK_F_PICKING_WA_GROUP,
} from './whatsapp';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import { recordActivity } from './activityLogService';
import { reconcilePendingPickingWithWaLogs } from './pickingSync';
import {
  expandBatchIdsWithBlokF,
  getParentBatchSjCode,
  getBlokFSjCode,
  isBlokFSjCode,
  fetchPickingLogAuditForPickingRows,
  fetchActivePickingReservationsForSkus,
  allocateBlocksByZoneWithReservations,
  fetchPickingObstacleResolutionsMap,
  recordChannelStockSyncTimestamp,
  autoClosePickingTasksForBatches,
  OverPickAlertEntry,
  WrongSkuAlertEntry,
  PickingObstacleResolutionsMap,
} from './pickingZoneAndAuditService';
import { sortLocationsByChannelStrategy } from '../utils/pickingAllocationEngine';

export const DEFAULT_MANUAL_SHIPMENT_GAS_URL = '';

/**
 * Mapping kode singkat store ke nama lengkap resmi
 */
export const STORE_CODE_TO_FULL_NAME: Record<string, string> = {
  GAIA: 'Gaia Pontianak',
  BTS: 'By The Sea PIK',
  CPJ: 'Central Park Jakarta',
  CWS: 'Ciputra World Surabaya',
  DPM: 'Deli Park Medan',
  GST: 'Gading Serpong Tangerang',
  LMP: 'Lippo Mall Puri',
  LVT: 'La Vela Tangerang',
  LVL: 'La Vela Tangerang',
  LWS: 'Living World Tangerang',
  LWT: 'Living World Tangerang',
  BLWS: 'Bazaar Living World Tangerang',
  MKG: 'Mall Kelapa Gading',
  NSJ: 'Neo Soho Jakarta',
  PHB: 'Paskal Hyper Square Bandung',
  PIM: 'Pondok Indah Mall',
  PMS: 'Pakuwon Mall Surabaya',
  PNK: 'Panakkukang Mall Makassar',
  BPMS: 'Bazaar Pakuwon Mall Surabaya',
  SPM: 'Sun Plaza Medan',
  TP: 'Tunjungan Plaza Surabaya',
  KYTE: 'Kyte',
  SMS: 'Bazaar Summarecon Mall Serpong',
  EPM: 'Bazaar Emporium Pluit Mall',
  BEMP: 'Bazaar Emporium Pluit Mall',
};

/**
 * Deteksi apakah nama / kode / username store merujuk ke outlet Bazaar
 * agar pencocokan store reguler tidak pernah tertukar dengan outlet Bazaar
 * (mis. "Living World Tangerang" vs "Bazaar Living World Tangerang").
 */
export function isBazaarStoreName(val?: string | null): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.includes('bazaar') || lower.includes('bazar')) return true;
  if (/^b[-_][a-z]{2,5}$/i.test(trimmed)) return true;
  const compact = lower.replace(/[\s\-_]/g, '');
  return (
    compact === 'blws' ||
    compact === 'chocoblws' ||
    compact === 'bpms' ||
    compact === 'chocobpms' ||
    compact === 'bemp' ||
    compact === 'epm' ||
    compact === 'chocoepm' ||
    compact === 'sms' ||
    compact === 'chocosms'
  );
}

/**
 * Helper untuk mendapatkan nama lengkap store (tidak disingkat)
 */
export function getFullStoreName(storeNameOrCode?: string): string {
  if (!storeNameOrCode) return '';
  const trimmed = storeNameOrCode.trim();
  const upper = trimmed.toUpperCase().replace(/\s+/g, '').replace(/[-_]/g, '');

  // 1. Cek di direktori kontak custom pengguna terlebih dahulu (agar store baru / bazaar seperti SMS tidak tertimpa)
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = localStorage.getItem('wms_store_contacts_directory');
      if (raw) {
        const savedContacts: Record<string, OutletContactInfo> = JSON.parse(raw);
        if (savedContacts[trimmed]) {
          return savedContacts[trimmed].nama || trimmed;
        }
        const trimmedLower = trimmed.toLowerCase();
        const exactMatch = Object.values(savedContacts).find(
          (c) =>
            c &&
            ((c.nama && c.nama.trim().toLowerCase() === trimmedLower) ||
              (c.kode && c.kode.trim().toUpperCase().replace(/[\s\-_]/g, '') === upper))
        );
        if (exactMatch && exactMatch.nama) {
          return exactMatch.nama;
        }
      }
    } catch {}
  }

  if (STORE_CODE_TO_FULL_NAME[upper]) {
    return STORE_CODE_TO_FULL_NAME[upper];
  }

  // Jika menggunakan format username atau prefix "CHOCO" (misal CHOCOGST, CHOCOCPJ, CHOCOLWT, CHOCOBLWS, dll)
  if (upper.startsWith('CHOCO')) {
    const code = upper.substring(5);
    if (STORE_CODE_TO_FULL_NAME[code]) {
      return STORE_CODE_TO_FULL_NAME[code];
    }
  }

  // Cek alias eksak nama toko / outlet (tanpa .includes bebas agar tidak menimpa nama store baru seperti "Bazaar Living World Tangerang")
  const lower = trimmed.toLowerCase().replace(/\s+/g, '').replace(/[-_]/g, '');
  if (
    lower === 'bazaarlivingworld' ||
    lower === 'bazaarlivingworldtangerang' ||
    lower === 'blws' ||
    lower === 'chocoblws'
  ) {
    return 'Bazaar Living World Tangerang';
  }
  if (
    lower === 'bazaarpakuwon' ||
    lower === 'bazaarpakuwonmall' ||
    lower === 'bazaarpakuwonmallsurabaya' ||
    lower === 'bpms' ||
    lower === 'chocobpms'
  ) {
    return 'Bazaar Pakuwon Mall Surabaya';
  }
  if (
    lower === 'bazaaremporium' ||
    lower === 'bazaaremporiumpluit' ||
    lower === 'bazaaremporiumpluitmall' ||
    lower === 'bemp' ||
    lower === 'epm' ||
    lower === 'chocoepm'
  ) {
    return 'Bazaar Emporium Pluit Mall';
  }
  if (
    lower === 'bazaarsummarecon' ||
    lower === 'bazaarsummareconmallserpong' ||
    lower === 'sms' ||
    lower === 'chocosms'
  ) {
    return 'Bazaar Summarecon Mall Serpong';
  }
  if (
    lower === 'gadingserpong' ||
    lower === 'gadingserpongtangerang' ||
    lower === 'gst' ||
    lower === 'chocogst' ||
    lower === 'chocogs'
  ) {
    return 'Gading Serpong Tangerang';
  }
  if (lower === 'centralpark' || lower === 'centralparkjakarta' || lower === 'cpj' || lower === 'chococpj') {
    return 'Central Park Jakarta';
  }
  if (
    lower === 'livingworld' ||
    lower === 'livingworldtangerang' ||
    lower === 'lws' ||
    lower === 'lwt' ||
    lower === 'chocolws' ||
    lower === 'chocolwt'
  ) {
    return 'Living World Tangerang';
  }
  if (lower === 'kelapagading' || lower === 'mallkelapagading' || lower === 'mkg' || lower === 'chocomkg') {
    return 'Mall Kelapa Gading';
  }
  if (lower === 'bythesea' || lower === 'bytheseapik' || lower === 'bts' || lower === 'chocobts') {
    return 'By The Sea PIK';
  }
  if (lower === 'gaiapontianak' || lower === 'gaia' || lower === 'chocogaia') {
    return 'Gaia Pontianak';
  }
  if (lower === 'ciputraworld' || lower === 'ciputraworldsurabaya' || lower === 'cws' || lower === 'chococws') {
    return 'Ciputra World Surabaya';
  }
  if (lower === 'delipark' || lower === 'deliparkmedan' || lower === 'dpm' || lower === 'chocodpm') {
    return 'Deli Park Medan';
  }
  if (lower === 'lippomallpuri' || lower === 'lippopuri' || lower === 'lmp' || lower === 'chocolmp') {
    return 'Lippo Mall Puri';
  }
  if (lower === 'lavela' || lower === 'lavelatangerang' || lower === 'lvl' || lower === 'lvt' || lower === 'chocolvl' || lower === 'chocolvt') {
    return 'La Vela Tangerang';
  }
  if (lower === 'neosoho' || lower === 'neosohojakarta' || lower === 'nsj' || lower === 'choconsj') {
    return 'Neo Soho Jakarta';
  }
  if (lower === 'paskal' || lower === 'paskalhypersquare' || lower === 'paskalhypersquarebandung' || lower === 'phb' || lower === 'chocophb') {
    return 'Paskal Hyper Square Bandung';
  }
  if (lower === 'pondokindah' || lower === 'pondokindahmall' || lower === 'pim' || lower === 'chocopim') {
    return 'Pondok Indah Mall';
  }
  if (lower === 'pakuwon' || lower === 'pakuwonmall' || lower === 'pakuwonmallsurabaya' || lower === 'pms' || lower === 'chocopms') {
    return 'Pakuwon Mall Surabaya';
  }
  if (lower === 'sunplaza' || lower === 'sunplazamedan' || lower === 'spm' || lower === 'chocospm') {
    return 'Sun Plaza Medan';
  }
  if (lower === 'tunjunganplaza' || lower === 'tunjunganplazasurabaya' || lower === 'tp' || lower === 'chocotp') {
    return 'Tunjungan Plaza Surabaya';
  }
  if (lower === 'kyte' || lower === 'chocokyte') {
    return 'Kyte';
  }

  // Cocokkan terhadap DEFAULT_OUTLETS
  for (const o of DEFAULT_OUTLETS) {
    if (o.nama.toLowerCase() === trimmed.toLowerCase() || o.kode.toLowerCase() === trimmed.toLowerCase()) {
      return o.nama;
    }
  }

  return trimmed;
}

export interface AssignedStoreSessionLike {
  username?: string | null;
  name?: string | null;
  divisi?: string | null;
  role?: string | null;
  store_name?: string | null;
  store_code?: string | null;
}

/**
 * Resolver terpusat untuk mendeteksi outlet resmi milik akun yang sedang login.
 * Memprioritaskan session.store_name / store_code & exact match terlebih dahulu,
 * serta mengisolasi ketat outlet Bazaar vs Store reguler agar nama seperti
 * "Living World Tangerang" tidak pernah tertukar dengan "Bazaar Living World Tangerang".
 */
export function resolveAssignedStoreForSession(
  session: AssignedStoreSessionLike | null | undefined,
  outlets?: Array<{ nama: string; kode?: string }>
): string {
  if (!session) return '';

  const allOutlets = outlets && outlets.length > 0 ? outlets : DEFAULT_OUTLETS;
  const findExactOutletName = (candidate: string): string => {
    const cTrim = candidate.trim();
    if (!cTrim) return '';
    const cLower = cTrim.toLowerCase();
    const cCompact = cLower.replace(/[\s\-_]/g, '');
    const exact = allOutlets.find((o) => {
      const oName = (o.nama || '').trim().toLowerCase();
      const oKode = (o.kode || '').trim().toLowerCase();
      const oKodeCompact = oKode.replace(/[\s\-_]/g, '');
      return (
        oName === cLower ||
        (!!oKode && (oKode === cLower || oKodeCompact === cCompact))
      );
    });
    return exact ? exact.nama : '';
  };

  const userUname = String(session.username || '').toLowerCase().trim();
  const userStoreName = String(session.store_name || '').trim();
  const userStoreCode = String(session.store_code || '').trim();
  const userName = String(session.name || '').trim();
  const userDiv = String(session.divisi || '').trim();

  // 1. Prioritas tertinggi: session.store_name eksplisit dari database wms_users
  if (userStoreName) {
    const exactOutlet = findExactOutletName(userStoreName);
    if (exactOutlet) return exactOutlet;
    const resolved = getFullStoreName(userStoreName);
    if (resolved) {
      return findExactOutletName(resolved) || resolved;
    }
  }

  // 2. Prioritas kedua: session.store_code eksplisit (mis. LWS, B-LWS, B-PMS, EPM)
  if (userStoreCode) {
    const exactOutlet = findExactOutletName(userStoreCode);
    if (exactOutlet) return exactOutlet;
    const resolved = getFullStoreName(userStoreCode);
    if (resolved && resolved.toLowerCase() !== userStoreCode.toLowerCase()) {
      return findExactOutletName(resolved) || resolved;
    }
  }

  // 3. Prioritas ketiga: mapping username resmi & kode singkat
  const USERNAME_TO_STORE: Record<string, string> = {
    chococpj: 'Central Park Jakarta',
    chocogaia: 'Gaia Pontianak',
    chocobts: 'By The Sea PIK',
    chococws: 'Ciputra World Surabaya',
    chocodpm: 'Deli Park Medan',
    chocogst: 'Gading Serpong Tangerang',
    chocolmp: 'Lippo Mall Puri',
    chocolvl: 'La Vela Tangerang',
    chocolvt: 'La Vela Tangerang',
    chocolws: 'Living World Tangerang',
    chocolwt: 'Living World Tangerang',
    chocoblws: 'Bazaar Living World Tangerang',
    chocomkg: 'Mall Kelapa Gading',
    choconsj: 'Neo Soho Jakarta',
    chocophb: 'Paskal Hyper Square Bandung',
    chocopim: 'Pondok Indah Mall',
    chocopms: 'Pakuwon Mall Surabaya',
    chocobpms: 'Bazaar Pakuwon Mall Surabaya',
    chocospm: 'Sun Plaza Medan',
    chocotp: 'Tunjungan Plaza Surabaya',
    chocoepm: 'Bazaar Emporium Pluit Mall',
    chocosms: 'Bazaar Summarecon Mall Serpong',
    chocostyling: 'Chocostyling',
    chocolive: 'chocoLIVE',
    // Aliases & kode singkat
    gst: 'Gading Serpong Tangerang',
    gading: 'Gading Serpong Tangerang',
    gadingserpong: 'Gading Serpong Tangerang',
    chocogs: 'Gading Serpong Tangerang',
    cpj: 'Central Park Jakarta',
    centralpark: 'Central Park Jakarta',
    bts: 'By The Sea PIK',
    bythesea: 'By The Sea PIK',
    gaia: 'Gaia Pontianak',
    lmp: 'Lippo Mall Puri',
    lippopuri: 'Lippo Mall Puri',
    mkg: 'Mall Kelapa Gading',
    kelapagading: 'Mall Kelapa Gading',
    nsj: 'Neo Soho Jakarta',
    neosoho: 'Neo Soho Jakarta',
    phb: 'Paskal Hyper Square Bandung',
    paskal: 'Paskal Hyper Square Bandung',
    pim: 'Pondok Indah Mall',
    pondokindah: 'Pondok Indah Mall',
    pms: 'Pakuwon Mall Surabaya',
    pakuwon: 'Pakuwon Mall Surabaya',
    bpms: 'Bazaar Pakuwon Mall Surabaya',
    'b-pms': 'Bazaar Pakuwon Mall Surabaya',
    spm: 'Sun Plaza Medan',
    sunplaza: 'Sun Plaza Medan',
    tp: 'Tunjungan Plaza Surabaya',
    tunjungan: 'Tunjungan Plaza Surabaya',
    dpm: 'Deli Park Medan',
    delipark: 'Deli Park Medan',
    lvl: 'La Vela Tangerang',
    lvt: 'La Vela Tangerang',
    lavela: 'La Vela Tangerang',
    lws: 'Living World Tangerang',
    lwt: 'Living World Tangerang',
    livingworld: 'Living World Tangerang',
    blws: 'Bazaar Living World Tangerang',
    'b-lws': 'Bazaar Living World Tangerang',
    epm: 'Bazaar Emporium Pluit Mall',
    'b-emp': 'Bazaar Emporium Pluit Mall',
    sms: 'Bazaar Summarecon Mall Serpong',
    cws: 'Ciputra World Surabaya',
    ciputraworld: 'Ciputra World Surabaya',
  };
  if (userUname && USERNAME_TO_STORE[userUname]) {
    const mapped = USERNAME_TO_STORE[userUname];
    return findExactOutletName(mapped) || mapped;
  }

  // 4. Prioritas keempat: exact match dari session.name / session.divisi (non-generik) / session.username terhadap daftar outlet
  const genericDivs = new Set(['store', 'outlet', 'gudang', 'warehouse', 'admin', 'produksi', 'management', 'office', 'hr']);
  const userDivLower = userDiv.toLowerCase();
  const isGenericDiv = !userDivLower || genericDivs.has(userDivLower);

  for (const candidate of [userName, !isGenericDiv ? userDiv : '', userUname]) {
    if (!candidate) continue;
    const exact = findExactOutletName(candidate);
    if (exact) return exact;
  }

  // 5. Fallback parsial (DENGAN ISOLASI KETAT: Bazaar vs Store reguler tidak boleh saling cocok)
  const userIsBazaar =
    isBazaarStoreName(userStoreName) ||
    isBazaarStoreName(userStoreCode) ||
    isBazaarStoreName(userName) ||
    isBazaarStoreName(userUname) ||
    isBazaarStoreName(userDiv);

  const userNameLower = userName.toLowerCase();
  const cleanUnameCode = userUname.startsWith('choco') ? userUname.slice(5) : userUname;

  const partialMatch = allOutlets.find((o) => {
    const oName = (o.nama || '').toLowerCase().trim();
    const oKode = (o.kode || '').toLowerCase().trim();
    if (!oName) return false;

    const outletIsBazaar = isBazaarStoreName(oName) || isBazaarStoreName(oKode);
    if (outletIsBazaar !== userIsBazaar) return false;

    const cleanOKode = oKode.replace(/[\s\-_]/g, '');
    return (
      (!isGenericDiv && userDivLower && (userDivLower === oName || userDivLower.includes(oName) || oName.includes(userDivLower))) ||
      (userNameLower && (userNameLower === oName || userNameLower.includes(oName) || oName.includes(userNameLower))) ||
      (userUname && (userUname === oName || userUname.includes(oName))) ||
      (!!cleanOKode && !!cleanUnameCode && cleanUnameCode === cleanOKode) ||
      (!isGenericDiv && !!oKode && userDivLower === oKode)
    );
  });

  return partialMatch ? partialMatch.nama : '';
}

/**
 * Helper untuk membandingkan apakah dua nama store/outlet merujuk ke toko yang sama
 */
export function isSameStore(storeA?: string, storeB?: string): boolean {
  if (!storeA || !storeB) return false;
  const fullA = getFullStoreName(storeA).toLowerCase().trim();
  const fullB = getFullStoreName(storeB).toLowerCase().trim();
  if (!fullA || !fullB) return false;
  if (isBazaarStoreName(fullA) !== isBazaarStoreName(fullB)) return false;
  return fullA === fullB;
}

/**
 * Helper untuk mengecek apakah suatu string adalah nama Store/Outlet/Cabang atau username akun Store
 * (bukan nama orang / staf PIC Store).
 */
export function isStoreOrOutletName(
  val?: string | null,
  currentStoreName?: string | null,
  customOutlets?: { nama: string; kode?: string }[]
): boolean {
  if (!val) return false;
  const clean = val.trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  const compact = lower.replace(/\s+/g, '').replace(/[-_]/g, '');

  // 1. Sama dengan nama store pengirim saat ini
  if (currentStoreName && isSameStore(clean, currentStoreName)) {
    return true;
  }

  // 2. Merupakan username akun toko (chocomkg, chocolvl, chococpj, dll.) atau label generik
  if (
    compact.startsWith('choco') ||
    lower === 'store' ||
    lower === 'outlet' ||
    lower === 'petugas' ||
    lower === 'staff' ||
    lower === 'pic store' ||
    lower === 'pic pemohon' ||
    lower === 'marketplace' ||
    lower === 'warehouse' ||
    lower === 'gudang'
  ) {
    return true;
  }

  // 3. Cocok dengan kode atau nama lengkap di STORE_CODE_TO_FULL_NAME
  const upperCompact = clean.toUpperCase().replace(/\s+/g, '').replace(/[-_]/g, '');
  if (STORE_CODE_TO_FULL_NAME[upperCompact]) {
    return true;
  }
  const resolvedFull = getFullStoreName(clean);
  for (const o of DEFAULT_OUTLETS) {
    if (
      o.nama.toLowerCase() === lower ||
      o.nama.toLowerCase() === resolvedFull.toLowerCase() ||
      o.kode.toLowerCase() === lower
    ) {
      return true;
    }
  }

  if (Array.isArray(customOutlets)) {
    for (const o of customOutlets) {
      if (
        (o.nama && (o.nama.toLowerCase() === lower || o.nama.toLowerCase() === resolvedFull.toLowerCase())) ||
        (o.kode && o.kode.toLowerCase() === lower)
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Mengambil nama PIC Store yang valid (Nama Orang), dan mengembalikan '' jika isinya ternyata nama Store/Toko.
 */
export function getValidPersonPicName(
  picCandidate?: string | null,
  storeName?: string | null,
  customOutlets?: { nama: string; kode?: string }[]
): string {
  if (!picCandidate) return '';
  const trimmed = picCandidate.trim();
  if (!trimmed) return '';
  if (isStoreOrOutletName(trimmed, storeName, customOutlets)) {
    return '';
  }
  return trimmed;
}

/**
 * Daftar resmi store / outlet lengkap yang disinkronkan langsung dengan Master Produk & DealPOS.
 * Nama ditulis lengkap (bukan singkatan) untuk modul operasional & loading dock.
 */
export const DEFAULT_OUTLETS: { nama: string; fulfillment: string; kode: string }[] = [
  { nama: 'Gaia Pontianak', fulfillment: 'Gaia Pontianak', kode: 'GAIA' },
  { nama: 'By The Sea PIK', fulfillment: 'By The Sea PIK', kode: 'BTS' },
  { nama: 'Central Park Jakarta', fulfillment: 'Central Park Jakarta', kode: 'CPJ' },
  { nama: 'Ciputra World Surabaya', fulfillment: 'Ciputra World Surabaya', kode: 'CWS' },
  { nama: 'Deli Park Medan', fulfillment: 'Deli Park Medan', kode: 'DPM' },
  { nama: 'Gading Serpong Tangerang', fulfillment: 'Gading Serpong Tangerang', kode: 'GST' },
  { nama: 'Lippo Mall Puri', fulfillment: 'Lippo Mall Puri', kode: 'LMP' },
  { nama: 'La Vela Tangerang', fulfillment: 'La Vela Tangerang', kode: 'LVT' },
  { nama: 'Living World Tangerang', fulfillment: 'Living World Tangerang', kode: 'LWS' },
  { nama: 'Mall Kelapa Gading', fulfillment: 'Mall Kelapa Gading', kode: 'MKG' },
  { nama: 'Neo Soho Jakarta', fulfillment: 'Neo Soho Jakarta', kode: 'NSJ' },
  { nama: 'Paskal Hyper Square Bandung', fulfillment: 'Paskal Hyper Square Bandung', kode: 'PHB' },
  { nama: 'Pondok Indah Mall', fulfillment: 'Pondok Indah Mall', kode: 'PIM' },
  { nama: 'Pakuwon Mall Surabaya', fulfillment: 'Pakuwon Mall Surabaya', kode: 'PMS' },
  { nama: 'Sun Plaza Medan', fulfillment: 'Sun Plaza Medan', kode: 'SPM' },
  { nama: 'Tunjungan Plaza Surabaya', fulfillment: 'Tunjungan Plaza Surabaya', kode: 'TP' },
  { nama: 'Kyte', fulfillment: 'Kyte', kode: 'KYTE' },
  { nama: 'Bazaar Summarecon Mall Serpong', fulfillment: 'Bazaar Summarecon Mall Serpong', kode: 'SMS' },
];

/**
 * Direktori Kontak WhatsApp Resmi Seluruh Toko / Outlet Chocochips
 */
export interface OutletContactInfo {
  nama: string;
  kode: string;
  no_wa: string;
  alamat_store?: string;
  email_store?: string;
  pic_default?: string;
}

export const DEFAULT_STORE_CONTACTS: Record<string, OutletContactInfo> = {
  'Central Park Jakarta': { nama: 'Central Park Jakarta', kode: 'CPJ', no_wa: '+62 851-1989-9880', alamat_store: '', email_store: '' },
  'Gading Serpong Tangerang': { nama: 'Gading Serpong Tangerang', kode: 'GST', no_wa: '+62 851-1989-8833', alamat_store: '', email_store: '' },
  'La Vela Tangerang': { nama: 'La Vela Tangerang', kode: 'LVT', no_wa: '+62 851-7780-0877', alamat_store: '', email_store: '' },
  'Living World Tangerang': { nama: 'Living World Tangerang', kode: 'LWS', no_wa: '+62 851-1989-8811', alamat_store: '', email_store: '' },
  'Lippo Mall Puri': { nama: 'Lippo Mall Puri', kode: 'LMP', no_wa: '+62 851-1989-8855', alamat_store: '', email_store: '' },
  'Paskal Hyper Square Bandung': { nama: 'Paskal Hyper Square Bandung', kode: 'PHB', no_wa: '+62 851-1989-9009', alamat_store: '', email_store: '' },
  'By The Sea PIK': { nama: 'By The Sea PIK', kode: 'BTS', no_wa: '+62 882-9104-2802', alamat_store: '', email_store: '' },
  'Pakuwon Mall Surabaya': { nama: 'Pakuwon Mall Surabaya', kode: 'PMS', no_wa: '+62 851-2277-8805', alamat_store: '', email_store: '' },
  'Ciputra World Surabaya': { nama: 'Ciputra World Surabaya', kode: 'CWS', no_wa: '+62 851-2277-8885', alamat_store: '', email_store: '' },
  'Gaia Pontianak': { nama: 'Gaia Pontianak', kode: 'GAIA', no_wa: '+62 851-1989-7900', alamat_store: '', email_store: '' },
  'Mall Kelapa Gading': { nama: 'Mall Kelapa Gading', kode: 'MKG', no_wa: '+62 851-1989-3339', alamat_store: '', email_store: '' },
  'Sun Plaza Medan': { nama: 'Sun Plaza Medan', kode: 'SPM', no_wa: '+62 851-1989-7800', alamat_store: '', email_store: '' },
  'Deli Park Medan': { nama: 'Deli Park Medan', kode: 'DPM', no_wa: '+62 851-1989-9008', alamat_store: '', email_store: '' },
  'Bazaar Summarecon Mall Serpong': { nama: 'Bazaar Summarecon Mall Serpong', kode: 'SMS', no_wa: '', alamat_store: '', email_store: '' },
  'Neo Soho Jakarta': { nama: 'Neo Soho Jakarta', kode: 'NSJ', no_wa: '', alamat_store: '', email_store: '' },
  'Pondok Indah Mall': { nama: 'Pondok Indah Mall', kode: 'PIM', no_wa: '', alamat_store: '', email_store: '' },
  'Tunjungan Plaza Surabaya': { nama: 'Tunjungan Plaza Surabaya', kode: 'TP', no_wa: '', alamat_store: '', email_store: '' },
  'Kyte': { nama: 'Kyte', kode: 'KYTE', no_wa: '', alamat_store: '', email_store: '' },
};

export function getAllStoreContacts(): Record<string, OutletContactInfo> {
  let savedContacts: Record<string, OutletContactInfo> = {};
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = localStorage.getItem('wms_store_contacts_directory');
      if (raw) savedContacts = JSON.parse(raw);
    } catch {}
  }
  return { ...DEFAULT_STORE_CONTACTS, ...savedContacts };
}

/**
 * Mengambil informasi kontak store resmi (termasuk override localStorage)
 */
export function getStoreContact(storeNameOrCode?: string): OutletContactInfo {
  const fullName = getFullStoreName(storeNameOrCode);
  let savedContacts: Record<string, OutletContactInfo> = {};
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = localStorage.getItem('wms_store_contacts_directory');
      if (raw) savedContacts = JSON.parse(raw);
    } catch {}
  }

  // 1. Jika terdaftar di kontak tersimpan (termasuk jika nilainya dikosongkan pengguna), gunakan kontak tersimpan
  if (savedContacts[fullName]) return savedContacts[fullName];

  // 2. Pencarian case-insensitive di savedContacts
  const lower = fullName.toLowerCase();
  const savedMatch = Object.values(savedContacts).find(
    c => c.nama.toLowerCase() === lower || c.kode.toLowerCase() === lower
  );
  if (savedMatch) return savedMatch;

  // 3. Fallback ke DEFAULT_STORE_CONTACTS
  if (DEFAULT_STORE_CONTACTS[fullName]) return DEFAULT_STORE_CONTACTS[fullName];

  const defaultMatch = Object.values(DEFAULT_STORE_CONTACTS).find(
    c => c.nama.toLowerCase() === lower || c.kode.toLowerCase() === lower
  );
  if (defaultMatch) return defaultMatch;

  return {
    nama: fullName || 'Store',
    kode: 'STORE',
    no_wa: '',
    alamat_store: '',
    email_store: '',
    pic_default: 'PIC Store'
  };
}

/**
 * Menyimpan / memperbarui nomor telepon WhatsApp resmi store
 */
export function saveStoreContact(storeName: string, noWa?: string, alamat?: string, email?: string, pic?: string, kode?: string): void {
  const fullName = getFullStoreName(storeName);
  if (!fullName) return;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      let savedContacts: Record<string, OutletContactInfo> = {};
      const raw = localStorage.getItem('wms_store_contacts_directory');
      if (raw) savedContacts = JSON.parse(raw);
      const existing = savedContacts[fullName] || DEFAULT_STORE_CONTACTS[fullName] || {
        nama: fullName,
        kode: kode || Object.keys(STORE_CODE_TO_FULL_NAME).find(k => STORE_CODE_TO_FULL_NAME[k] === fullName) || 'STORE',
        no_wa: '',
        alamat_store: '',
        email_store: '',
        pic_default: 'Tim Store'
      };
      savedContacts[fullName] = {
        ...existing,
        nama: fullName,
        kode: kode ? kode.trim().toUpperCase() : existing.kode,
        no_wa: noWa !== undefined ? noWa.trim() : existing.no_wa,
        alamat_store: alamat !== undefined ? alamat.trim() : existing.alamat_store,
        email_store: email !== undefined ? email.trim() : existing.email_store,
        pic_default: pic !== undefined ? pic.trim() : existing.pic_default
      };
      localStorage.setItem('wms_store_contacts_directory', JSON.stringify(savedContacts));
      window.dispatchEvent(new CustomEvent('wms_store_contacts_updated', { detail: savedContacts }));
      // Background sync to Cloud Supabase wms_system_docs with valid on_conflict param
      supabaseFetch('wms_system_docs', 'POST', [{
        section_id: 'store_contacts_directory',
        content: JSON.stringify(savedContacts),
        updated_by: 'Master Pengaturan Toko',
        updated_at: new Date().toISOString()
      }], 'on_conflict=section_id').catch(() => {});
    } catch {}
  }
}

export interface StoreFulfillmentGroup {
  storeName: string;
  phone: string;
  pic: string;
  items: ManualShipmentItem[];
  isInterStore: boolean;
  isGudangGroup?: boolean;
}

/**
 * Mendeteksi toko asal barang yang sebenarnya (source store / fulfillment) vs toko pemohon pesanan
 */
export function resolveOrderSourceStore(order: ManualShipmentOrder): {
  sourceStoreName: string;
  isInterStoreFulfillment: boolean;
  requesterStoreName: string;
  phone: string;
  pic: string;
  itemsFromSource: typeof order.items;
} {
  const requester = order.nama_pengirim || 'Store Pemohon';
  const requesterFull = getFullStoreName(requester);
  const arOrigin = order.alteration_repair_data?.nama_asal;

  // Cari apakah ada item yang difulfill oleh store lain
  const storeItems = (order.items || []).filter(it => {
    const f = (it.fulfillment || '').trim();
    return f && f.toLowerCase() !== 'marketplace' && f.toLowerCase() !== 'gudang' && f.toLowerCase() !== 'warehouse';
  });

  const interStoreItem = storeItems.find(it => {
    return !isSameStore(it.fulfillment, requesterFull);
  });

  let targetStore = requesterFull;
  let isInterStore = false;

  if (interStoreItem && interStoreItem.fulfillment) {
    targetStore = getFullStoreName(interStoreItem.fulfillment);
    isInterStore = true;
  } else if (arOrigin && !isSameStore(arOrigin, requesterFull)) {
    targetStore = getFullStoreName(arOrigin);
    isInterStore = true;
  }

  const contact = getStoreContact(targetStore);
  const phone = contact?.no_wa || (isSameStore(targetStore, requesterFull) ? order.no_telp_store : '') || '';
  const pic = contact?.pic_default || (isSameStore(targetStore, requesterFull) ? order.pic_store : '') || '';

  const itemsFromSource = isInterStore
    ? (order.items || []).filter(it => isSameStore(it.fulfillment, targetStore))
    : (order.items || []);

  return {
    sourceStoreName: targetStore,
    isInterStoreFulfillment: isInterStore,
    requesterStoreName: requesterFull,
    phone,
    pic,
    itemsFromSource: itemsFromSource.length > 0 ? itemsFromSource : (order.items || []),
  };
}

/**
 * Mendeteksi seluruh grup toko fulfillment yang menyediakan barang untuk suatu pesanan.
 * Digunakan jika 1 pesanan diambil dari beberapa store berbeda (multi-store fulfillment).
 */
export function resolveOrderFulfillmentStores(order: ManualShipmentOrder): {
  groups: StoreFulfillmentGroup[];
  requesterStoreName: string;
  hasMultipleFulfillments: boolean;
} {
  const requester = order.nama_pengirim || 'Store Pemohon';
  const requesterFull = getFullStoreName(requester);
  const items = order.items || [];

  const groupsMap = new Map<string, ManualShipmentItem[]>();

  items.forEach((it) => {
    const rawFul = (it.fulfillment || '').trim();
    const fulLower = rawFul.toLowerCase();

    let targetStore: string;

    if (fulLower === 'marketplace' || fulLower === 'gudang' || fulLower === 'warehouse') {
      targetStore = 'Gudang Utama (Marketplace)';
    } else if (rawFul) {
      targetStore = getFullStoreName(rawFul);
    } else if (order.alteration_repair_data?.nama_asal) {
      targetStore = getFullStoreName(order.alteration_repair_data.nama_asal);
    } else {
      targetStore = requesterFull;
    }

    if (!groupsMap.has(targetStore)) {
      groupsMap.set(targetStore, []);
    }
    groupsMap.get(targetStore)!.push(it);
  });

  if (groupsMap.size === 0) {
    groupsMap.set(requesterFull, items);
  }

  const groups: StoreFulfillmentGroup[] = [];
  groupsMap.forEach((groupItems, storeName) => {
    const isGudangGroup = storeName.toLowerCase().includes('gudang utama');
    const contact = isGudangGroup ? null : getStoreContact(storeName);
    const phone = contact?.no_wa || (!isGudangGroup && isSameStore(storeName, requesterFull) ? (order.no_telp_store || '') : '') || '';
    const pic = contact?.pic_default || (!isGudangGroup && isSameStore(storeName, requesterFull) ? (order.pic_store || '') : '') || '';
    const isInterStore = !isGudangGroup && !isSameStore(storeName, requesterFull);

    groups.push({
      storeName,
      phone,
      pic,
      items: groupItems,
      isInterStore,
      isGudangGroup,
    });
  });

  return {
    groups,
    requesterStoreName: requesterFull,
    hasMultipleFulfillments: groups.length > 1,
  };
}

export function cleanJasaKirimName(name?: string): string {
  if (!name) return '';
  let cleaned = name.replace(/\s*\([^)]*\)/g, '').trim();
  if (cleaned === 'Drop ke Store Terkait') return 'Drop ke Store';
  return cleaned;
}

export const DEFAULT_JASA_KIRIM: string[] = [
  'JNE Regular',
  'JNE YES',
  'GOSEND',
  'Kurir Internal',
  'Drop ke Store',
];

export async function fetchJasaKirimList(): Promise<string[]> {
  try {
    const raw = localStorage.getItem('wms_cached_jasa_kirim');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const cleaned = Array.from(new Set(parsed.map(cleanJasaKirimName).filter(Boolean)));
        if (cleaned.length > 0) {
          localStorage.setItem('wms_cached_jasa_kirim', JSON.stringify(cleaned));
          return cleaned;
        }
      }
    }
  } catch {}
  localStorage.setItem('wms_cached_jasa_kirim', JSON.stringify(DEFAULT_JASA_KIRIM));
  return DEFAULT_JASA_KIRIM;
}

function getDeletedOutletNames(): Set<string> {
  const set = new Set<string>();
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = localStorage.getItem('wms_deleted_outlets');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.forEach((n: string) => set.add(String(n).trim().toLowerCase()));
        }
      }
    } catch {}
  }
  return set;
}

export interface OutletItem {
  id?: string;
  nama: string;
  fulfillment?: string;
  kode?: string;
  no_wa?: string;
  alamat_store?: string;
  email_store?: string;
  pic_default?: string;
}

export async function fetchOutlets(): Promise<OutletItem[]> {
  const deletedSet = getDeletedOutletNames();
  // Sync kontak & deleted outlets dari cloud wms_system_docs jika tersedia
  if (typeof window !== 'undefined') {
    try {
      const docList = await supabaseFetch<any[]>('wms_system_docs', 'GET', null, 'section_id=in.(store_contacts_directory,deleted_outlets_directory)');
      if (docList && docList.length > 0) {
        docList.forEach(docData => {
          if (docData.section_id === 'store_contacts_directory' && docData.content) {
            try {
              const parsed = JSON.parse(docData.content);
              if (parsed && typeof parsed === 'object') {
                // Auto-heal jika kode Gading Serpong Tangerang sempat tertimpa menjadi SMS
                if (parsed['Gading Serpong Tangerang'] && parsed['Gading Serpong Tangerang'].kode === 'SMS') {
                  parsed['Gading Serpong Tangerang'].kode = 'GST';
                }
                localStorage.setItem('wms_store_contacts_directory', JSON.stringify(parsed));
              }
            } catch {}
          }
          if (docData.section_id === 'deleted_outlets_directory' && docData.content) {
            try {
              const parsedDel = JSON.parse(docData.content);
              if (Array.isArray(parsedDel)) {
                const localRawDel = localStorage.getItem('wms_deleted_outlets');
                const localDel: string[] = localRawDel ? JSON.parse(localRawDel) : [];
                const mergedDel = Array.from(new Set([...localDel, ...parsedDel]));
                localStorage.setItem('wms_deleted_outlets', JSON.stringify(mergedDel));
                mergedDel.forEach(d => deletedSet.add(d.toLowerCase()));
              }
            } catch {}
          }
        });
      }
    } catch {}
  }

  try {
    const result: OutletItem[] = [];
    const seenNames = new Set<string>();

    // 1. Ambil dari outlet_config jika ada
    const data = await supabaseFetch<any[]>('outlet_config', 'GET', null, 'select=*&order=nama.asc');
    if (data && data.length > 0) {
      data.forEach(d => {
        if (d.nama) {
          const rawName = d.nama.trim();
          const fullName = getFullStoreName(rawName);
          const nameLower = fullName.toLowerCase();
          if (deletedSet.has(nameLower) || deletedSet.has(rawName.toLowerCase())) {
            return; // Lewati jika sudah dihapus pengguna
          }
          const contact = getStoreContact(fullName);
          const defaultCode = Object.keys(STORE_CODE_TO_FULL_NAME).find(
            k => STORE_CODE_TO_FULL_NAME[k].toLowerCase() === nameLower
          );
          const kode =
            d.kode ||
            (contact.kode && contact.kode !== 'STORE' ? contact.kode : '') ||
            defaultCode ||
            rawName
              .split(/\s+/)
              .filter(Boolean)
              .map((w: string) => w[0]?.toUpperCase() || '')
              .join('')
              .slice(0, 4) ||
            rawName.toUpperCase();
          if (!seenNames.has(nameLower)) {
            seenNames.add(nameLower);
            result.push({
              id: d.id,
              nama: fullName,
              fulfillment: d.fulfillment || fullName,
              kode: kode,
              no_wa: contact.no_wa || '',
              alamat_store: contact.alamat_store || '',
              email_store: contact.email_store || '',
              pic_default: contact.pic_default || '',
            });
          }
        }
      });
      return result;
    }

    // 2. Gabungkan dengan DEFAULT_OUTLETS jika database kosong dan belum pernah dihapus
    DEFAULT_OUTLETS.forEach(d => {
      const nameLower = d.nama.toLowerCase();
      if (!seenNames.has(nameLower) && !deletedSet.has(nameLower)) {
        seenNames.add(nameLower);
        const contact = getStoreContact(d.nama);
        result.push({
          nama: d.nama,
          fulfillment: d.fulfillment,
          kode: d.kode,
          no_wa: contact.no_wa || '',
          alamat_store: contact.alamat_store || '',
          email_store: contact.email_store || '',
          pic_default: contact.pic_default || '',
        });
      }
    });

    return result;
  } catch (err) {
    console.warn('Error fetching outlets', err);
  }
  return DEFAULT_OUTLETS.filter(d => !deletedSet.has(d.nama.toLowerCase())).map(d => {
    const contact = getStoreContact(d.nama);
    return {
      nama: d.nama,
      fulfillment: d.fulfillment,
      kode: d.kode,
      no_wa: contact.no_wa || '',
      alamat_store: contact.alamat_store || '',
      email_store: contact.email_store || '',
      pic_default: contact.pic_default || '',
    };
  });
}

export async function saveOutlet(outlet: { id?: string; nama: string; fulfillment?: string; kode?: string; no_wa?: string; alamat_store?: string; email_store?: string; pic_default?: string }): Promise<{ success: boolean; message: string }> {
  try {
    const cleanName = outlet.nama.trim();
    // Simpan kontak WA, Alamat, & Email ke direktori lokal & sinkronisasi
    saveStoreContact(cleanName, outlet.no_wa || '', outlet.alamat_store, outlet.email_store, outlet.pic_default, outlet.kode || '');

    // Jika sebelumnya pernah dihapus, bersihkan dari daftar terhapus
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = localStorage.getItem('wms_deleted_outlets');
        if (raw) {
          const arr = JSON.parse(raw);
          const filtered = arr.filter((n: string) => n.toLowerCase() !== cleanName.toLowerCase());
          localStorage.setItem('wms_deleted_outlets', JSON.stringify(filtered));
          supabaseFetch('wms_system_docs', 'POST', [{
            section_id: 'deleted_outlets_directory',
            content: JSON.stringify(filtered),
            updated_by: 'Master Pengaturan Toko',
            updated_at: new Date().toISOString()
          }], 'on_conflict=section_id').catch(() => {});
        }
      } catch {}
    }

    if (outlet.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(outlet.id)) {
      await supabaseFetch('outlet_config', 'PATCH', {
        nama: cleanName,
        fulfillment: (outlet.fulfillment || cleanName).trim()
      }, `id=eq.${encodeURIComponent(outlet.id)}`);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('wms_outlets_updated'));
      return { success: true, message: 'Berhasil mengupdate store dan kontak WhatsApp' };
    } else {
      await supabaseFetch('outlet_config', 'POST', [{
        nama: cleanName,
        fulfillment: (outlet.fulfillment || cleanName).trim(),
        created_at: new Date().toISOString()
      }]);
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('wms_outlets_updated'));
      return { success: true, message: 'Berhasil menambahkan store dan kontak WhatsApp baru' };
    }
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal menyimpan data store' };
  }
}

export async function deleteOutlet(idOrName: string, nameFallback?: string): Promise<{ success: boolean; message: string }> {
  try {
    if (!idOrName) return { success: false, message: 'ID atau nama store tidak valid' };

    const targetName = (nameFallback || idOrName).trim();
    // 1. Simpan ke blacklist store terhapus agar tidak muncul lagi dari default list
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = localStorage.getItem('wms_deleted_outlets');
        const list: string[] = raw ? JSON.parse(raw) : [];
        const cleanLower = targetName.toLowerCase();
        if (!list.includes(cleanLower)) {
          list.push(cleanLower);
          localStorage.setItem('wms_deleted_outlets', JSON.stringify(list));
        }
        // Background sync to Cloud Supabase
        supabaseFetch('wms_system_docs', 'POST', [{
          section_id: 'deleted_outlets_directory',
          content: JSON.stringify(list),
          updated_by: 'Master Pengaturan Toko',
          updated_at: new Date().toISOString()
        }], 'on_conflict=section_id').catch(() => {});
      } catch {}
    }

    // 2. Hapus dari Supabase outlet_config
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrName.trim());
    if (isUuid) {
      await supabaseFetch('outlet_config', 'DELETE', null, `id=eq.${encodeURIComponent(idOrName)}`);
    } else {
      await supabaseFetch('outlet_config', 'DELETE', null, `nama=eq.${encodeURIComponent(idOrName)}`);
    }

    if (nameFallback && nameFallback !== idOrName) {
      try {
        await supabaseFetch('outlet_config', 'DELETE', null, `nama=eq.${encodeURIComponent(nameFallback)}`);
      } catch {}
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('wms_outlets_updated'));
    }

    return { success: true, message: `Berhasil menghapus store "${targetName}"` };
  } catch (err: any) {
    console.error('Error deleting outlet:', err);
    return { success: false, message: err.message || 'Gagal menghapus store' };
  }
}

const inFlightManualSubmitIds = new Set<string>();

export async function submitManualShipment(payload: ManualShipmentOrder): Promise<{ success: boolean; message: string }> {
  const submitKey = String(payload?.no_pesanan || payload?.no_transaksi_customer || '').trim().toUpperCase();
  if (submitKey && inFlightManualSubmitIds.has(submitKey)) {
    return { success: false, message: `Pesanan ${submitKey} sedang diproses. Mohon tunggu sebentar.` };
  }
  if (submitKey) {
    inFlightManualSubmitIds.add(submitKey);
  }
  try {
    const { id, history_logs, alteration_repair_data, ...rest } = payload as any;
    let notes = rest.notes_paket || '';
    
    // 1. Simpan metadata Alteration & Repair ke notes_paket jika ada
    const arData = alteration_repair_data || (payload.order_type === 'alteration_repair' ? {
      layanan_type: payload.layanan_type || 'both',
      sumber_barang: (payload as any).sumber_barang || 'store',
      nama_asal: (payload as any).nama_asal || payload.nama_pengirim,
      pic_pemohon: (payload as any).pic_pemohon || payload.pic_store || payload.submitted_by || '',
      lokasi_rak: (payload as any).lokasi_rak || '',
      nama_customer: payload.nama_tujuan || '',
      nama_sa: payload.pic_store || payload.submitted_by || '',
      no_hp: payload.no_telp_tujuan || '',
      toko: payload.nama_pengirim,
      nama_produk: payload.items?.[0]?.nama_produk || '',
      sku: payload.items?.[0]?.sku || '',
      size: payload.items?.[0]?.size || '-',
      qty: Number(payload.items?.[0]?.qty) || 1,
      kondisi: payload.kondisi || '',
      perkiraan_selesai: payload.perkiraan_selesai || '',
      alteration_detail: payload.alteration_detail || '',
      repair_detail: payload.repair_detail || '',
      pic_warehouse: (payload as any).pic_warehouse || '',
      status_flow: (payload as any).status_flow || 'diajukan',
      flow_logs: (payload as any).flow_logs || [
        {
          id: `flow-${Date.now()}`,
          stage: 'diajukan',
          timestamp: new Date().toISOString(),
          actor_name: payload.pic_store || payload.submitted_by || 'PIC Pemohon',
          notes: 'Request Alter & Repair diajukan',
        }
      ],
      is_agreed_terms: payload.is_agreed_terms ?? true,
      is_condition_confirmed: payload.is_condition_confirmed ?? true,
      foto_urls: payload.foto_urls || [],
    } : null);

    if (arData) {
      try {
        const arTag = `\n[ALTERATION_REPAIR]:${JSON.stringify(arData)}`;
        if (!notes.includes('[ALTERATION_REPAIR]:')) {
          notes = notes ? `${notes}${arTag}` : arTag.trim();
        }
      } catch {}
    }

    // 2. Format JSON notes_paket jika ada history_logs
    if (history_logs && history_logs.length > 0) {
      try {
        const histTag = `\n[HISTORI_LOGS]:${JSON.stringify(history_logs)}`;
        if (!notes.includes('[HISTORI_LOGS]:')) {
          notes = notes ? `${notes}${histTag}` : histTag.trim();
        }
      } catch {}
    }

    // 3. Format JSON notes_paket jika ada store_metadata (jadwal kirim store, status cetak & batch sequence)
    const storeMeta: any = {};
    if (payload.tgl_jadwal_kirim_store) storeMeta.tgl_jadwal_kirim_store = payload.tgl_jadwal_kirim_store;
    if (payload.catatan_jadwal_store) storeMeta.catatan_jadwal_store = payload.catatan_jadwal_store;
    if (payload.tujuan_pengiriman) storeMeta.tujuan_pengiriman = payload.tujuan_pengiriman;
    if (payload.is_picking_printed) storeMeta.is_picking_printed = payload.is_picking_printed;
    if (payload.is_label_printed) storeMeta.is_label_printed = payload.is_label_printed;
    if (payload.tgl_cetak_picking) storeMeta.tgl_cetak_picking = payload.tgl_cetak_picking;
    if (payload.tgl_cetak_label) storeMeta.tgl_cetak_label = payload.tgl_cetak_label;
    if (typeof payload.daily_seq_no === 'number' && payload.daily_seq_no > 0) {
      storeMeta.daily_seq_no = payload.daily_seq_no;
    }
    if (payload.daily_seq_date) storeMeta.daily_seq_date = payload.daily_seq_date;
    if (payload.batch_id) storeMeta.batch_id = payload.batch_id;
    if (payload.picking_invoice) storeMeta.picking_invoice = payload.picking_invoice;

    if (Object.keys(storeMeta).length > 0) {
      try {
        const metaTag = `\n[STORE_METADATA]:${JSON.stringify(storeMeta)}`;
        if (!notes.includes('[STORE_METADATA]:')) {
          notes = notes ? `${notes}${metaTag}` : metaTag.trim();
        }
      } catch {}
    }

    const submitPayload: any = {
      ...rest,
      items: Array.isArray(rest.items)
        ? rest.items.map((it: any) => ({
            ...it,
            no_sj_dealpos: '',
          }))
        : rest.items,
      notes_paket: notes,
      created_at: payload.created_at || new Date().toISOString()
    };

    // Pastikan status mematuhi check constraint Supabase ('diterima', 'diproses', 'dikirim', 'batal', 'DELETED')
    if (!submitPayload.status || submitPayload.status === 'pending') {
      submitPayload.status = 'diterima';
    } else if (submitPayload.status === 'selesai') {
      submitPayload.status = 'dikirim';
    }

    // Pastikan tidak mengirim properti transient yang tidak ada di schema
    delete submitPayload.layanan_type;
    delete submitPayload.kondisi;
    delete submitPayload.perkiraan_selesai;
    delete submitPayload.alteration_detail;
    delete submitPayload.repair_detail;
    delete submitPayload.is_agreed_terms;
    delete submitPayload.is_condition_confirmed;
    delete submitPayload.foto_urls;
    delete submitPayload.order_type;
    delete submitPayload.sumber_barang;
    delete submitPayload.nama_asal;
    delete submitPayload.pic_pemohon;
    delete submitPayload.lokasi_rak;
    delete submitPayload.pic_warehouse;
    delete submitPayload.status_flow;
    delete submitPayload.flow_logs;
    
    // Hapus field tambahan dari UI yang tidak ada di schema DB (pic_store ada di schema)
    delete submitPayload.email_customer;
    delete submitPayload.email_store;
    delete submitPayload.tujuan_pengiriman;
    delete submitPayload.tgl_jadwal_kirim_store;
    delete submitPayload.catatan_jadwal_store;
    delete submitPayload.is_picking_printed;
    delete submitPayload.is_label_printed;
    delete submitPayload.tgl_cetak_picking;
    delete submitPayload.tgl_cetak_label;
    delete submitPayload.daily_seq_no;
    delete submitPayload.daily_seq_date;
    delete submitPayload.batch_id;
    delete submitPayload.picking_invoice;
    delete submitPayload.courier_group;

    if (submitPayload.pic_store !== undefined && submitPayload.pic_store !== null) {
      submitPayload.pic_store = String(submitPayload.pic_store).trim();
    }

    // Tandai di perangkat PIC penginput agar HP/perangkat penginput tidak memunculkan alarm notifikasi pesanan baru ke diri sendiri
    globalRealtimeStore.markOrderSubmittedLocally(submitPayload.no_pesanan);
    globalRealtimeStore.markOrderSubmittedLocally(submitPayload.no_transaksi_customer);

    await supabaseFetch('manual_shipment', 'POST', [submitPayload]);
    invalidateManualShipmentsCache();

    // Broadcast instan ke Laptop & HP Admin yang sedang aktif (< 100ms)
    globalRealtimeStore.broadcastEvent('new_manual_shipment', submitPayload).catch(() => {});

    invalidateManualShipmentsCache();
    recordActivity({
      module: 'pesanan',
      subModule: 'manual_shipment',
      action: 'create',
      severity: 'info',
      entityType: 'manual_shipment',
      entityId: payload.no_pesanan,
      stageTo: 'Baru',
      summary: `Buat pesanan manual ${payload.no_pesanan} (${(payload.items || []).length} SKU)`,
    });
    return { success: true, message: 'Berhasil menyimpan data ke Supabase' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal menyimpan ke Supabase' };
  } finally {
    if (submitKey) {
      inFlightManualSubmitIds.delete(submitKey);
    }
  }
}

let memoryManualShipmentsCache: ManualShipmentOrder[] | null = null;
let memoryManualShipmentsLastFetch = 0;
let memoryManualShipmentsWatermark = '';
let memoryManualShipmentsRawCount = 0;
let inflightManualShipmentsPromise: Promise<ManualShipmentOrder[]> | null = null;
const MANUAL_SHIPMENTS_SWR_TTL_MS = 2 * 60 * 1000;
const IDB_MANUAL_SHIPMENTS_KEY = 'wms_manual_shipments_v2';

interface ManualShipmentsIdbSnapshot {
  orders: ManualShipmentOrder[];
  watermark: string;
  rawCount: number;
  savedAt: number;
}

function isNonReturActiveRow(item: any): boolean {
  if (!item) return false;
  if (String(item.status || '').toUpperCase().trim() === 'DELETED') return false;
  const noPesanan = String(item.no_pesanan || '').toUpperCase().trim();
  const rawNotes = String(item.notes_paket || '');
  if (noPesanan.startsWith('RTR-') || rawNotes.includes('[RETUR_BARANG]:')) {
    return false;
  }
  return true;
}

export function invalidateManualShipmentsCache(fullReset = false): void {
  memoryManualShipmentsLastFetch = 0;
  if (fullReset) {
    memoryManualShipmentsCache = null;
    memoryManualShipmentsWatermark = '';
    memoryManualShipmentsRawCount = 0;
    setLocalDbMeta(IDB_MANUAL_SHIPMENTS_KEY, null).catch(() => {});
  }
}

export async function fetchManualShipments(forceRefresh = false): Promise<ManualShipmentOrder[]> {
  if (
    !forceRefresh &&
    memoryManualShipmentsCache &&
    Date.now() - memoryManualShipmentsLastFetch < MANUAL_SHIPMENTS_SWR_TTL_MS
  ) {
    return memoryManualShipmentsCache;
  }
  if (!forceRefresh && inflightManualShipmentsPromise) {
    return inflightManualShipmentsPromise;
  }

  const runFetch = async (): Promise<ManualShipmentOrder[]> => {
    try {
      let baseOrders = memoryManualShipmentsCache;
      let baseWatermark = memoryManualShipmentsWatermark;
      let baseRawCount = memoryManualShipmentsRawCount;

      if ((!baseOrders || !baseWatermark || baseRawCount <= 0) && !forceRefresh) {
        const idbSnap = await getLocalDbMeta<ManualShipmentsIdbSnapshot>(IDB_MANUAL_SHIPMENTS_KEY);
        if (idbSnap && Array.isArray(idbSnap.orders)) {
          baseOrders = idbSnap.orders;
          baseWatermark = idbSnap.watermark || '';
          baseRawCount = Number(idbSnap.rawCount) || 0;
          if (!memoryManualShipmentsCache) {
            memoryManualShipmentsCache = baseOrders;
            memoryManualShipmentsWatermark = baseWatermark;
            memoryManualShipmentsRawCount = baseRawCount;
          }
        }
      }

      let checkedWm: { latestMarker: string; totalCount: number } | null = null;
      if (!forceRefresh && baseOrders && baseWatermark && baseRawCount > 0) {
        checkedWm = await fetchSupabaseWatermark('manual_shipment', 'updated_at');
        if (
          checkedWm &&
          checkedWm.totalCount === baseRawCount &&
          checkedWm.latestMarker === baseWatermark
        ) {
          memoryManualShipmentsCache = baseOrders;
          memoryManualShipmentsWatermark = baseWatermark;
          memoryManualShipmentsRawCount = baseRawCount;
          memoryManualShipmentsLastFetch = Date.now();
          return baseOrders;
        }

        // Incremental updated_at delta fetch when no rows were deleted
        if (!checkedWm || checkedWm.totalCount < 0 || checkedWm.totalCount >= baseRawCount) {
          const deltaRows = await supabaseFetch<any[]>(
            'manual_shipment',
            'GET',
            null,
            `select=*&updated_at=gte.${encodeURIComponent(baseWatermark)}&order=updated_at.asc&limit=500`
          );
          if (Array.isArray(deltaRows) && deltaRows.length < 500) {
            const mergedMap = new Map<string, ManualShipmentOrder>();
            for (const o of baseOrders) {
              const k = String(o.id || o.no_pesanan || '').trim();
              if (k) mergedMap.set(k, o);
            }
            let maxDeltaWm = baseWatermark;
            for (const row of deltaRows) {
              const ts = row?.updated_at ? String(row.updated_at) : '';
              if (ts && ts > maxDeltaWm) maxDeltaWm = ts;
              const k = String(row?.id || row?.no_pesanan || '').trim();
              if (!isNonReturActiveRow(row)) {
                if (k) mergedMap.delete(k);
                continue;
              }
              const parsed = parseManualShipmentRow(row);
              const pk = String(parsed.id || parsed.no_pesanan || '').trim();
              if (pk) mergedMap.set(pk, parsed);
            }

            // Preserve created_at descending order
            const merged = Array.from(mergedMap.values()).sort((a, b) =>
              String(b.created_at || '').localeCompare(String(a.created_at || ''))
            );
            const nextWm = checkedWm?.latestMarker || maxDeltaWm;
            const nextRawCount =
              checkedWm && checkedWm.totalCount >= 0 ? checkedWm.totalCount : baseRawCount;

            memoryManualShipmentsCache = merged;
            memoryManualShipmentsWatermark = nextWm;
            memoryManualShipmentsRawCount = nextRawCount;
            memoryManualShipmentsLastFetch = Date.now();
            setLocalDbMeta(IDB_MANUAL_SHIPMENTS_KEY, {
              orders: merged,
              watermark: nextWm,
              rawCount: nextRawCount,
              savedAt: Date.now(),
            } satisfies ManualShipmentsIdbSnapshot).catch(() => {});
            return merged;
          }
        }
      }

      const data = await supabaseFetch<any[]>(
        'manual_shipment',
        'GET',
        null,
        'select=*&order=created_at.desc&limit=1500'
      );
      if (!data) return baseOrders || memoryManualShipmentsCache || [];

      let maxUpdatedAt = '';
      for (const row of data) {
        const ts = row?.updated_at ? String(row.updated_at) : '';
        if (ts && (!maxUpdatedAt || ts > maxUpdatedAt)) maxUpdatedAt = ts;
      }
      if (!checkedWm) {
        checkedWm = await fetchSupabaseWatermark('manual_shipment', 'updated_at');
      }
      const nextRawCount =
        checkedWm && checkedWm.totalCount >= 0 ? checkedWm.totalCount : data.length;
      const nextWatermark = checkedWm?.latestMarker || maxUpdatedAt;

      const nonReturData = data.filter(isNonReturActiveRow);
      const mapped = nonReturData.map((item) => parseManualShipmentRow(item));

      memoryManualShipmentsRawCount = nextRawCount;
      memoryManualShipmentsWatermark = nextWatermark;
      memoryManualShipmentsCache = mapped;
      memoryManualShipmentsLastFetch = Date.now();
      setLocalDbMeta(IDB_MANUAL_SHIPMENTS_KEY, {
        orders: mapped,
        watermark: nextWatermark,
        rawCount: nextRawCount,
        savedAt: Date.now(),
      } satisfies ManualShipmentsIdbSnapshot).catch(() => {});
      return mapped;
    } catch (err) {
      console.warn('Error fetching manual shipments', err);
      return memoryManualShipmentsCache || [];
    }
  };

  inflightManualShipmentsPromise = runFetch().finally(() => {
    inflightManualShipmentsPromise = null;
  });
  return inflightManualShipmentsPromise;
}

export function parseManualShipmentRow(item: any): ManualShipmentOrder {
  let history_logs: ManualShipmentHistoryLog[] = [];
  let alteration_repair_data: any = undefined;
  let store_metadata: any = undefined;
  let notes = item.notes_paket || '';

  // 1. Ekstrak [ALTERATION_REPAIR]
  if (notes.includes('[ALTERATION_REPAIR]:')) {
    const parts = notes.split('[ALTERATION_REPAIR]:');
    notes = parts[0].trim();
    const remain = parts[1] || '';
    const nextIdx = remain.search(/\[(HISTORI_LOGS|STORE_METADATA)\]:/);
    const jsonStr = nextIdx !== -1 ? remain.substring(0, nextIdx) : remain;
    try {
      alteration_repair_data = JSON.parse(jsonStr.trim());
    } catch {}
    if (nextIdx !== -1) {
      notes += '\n' + remain.substring(nextIdx);
    }
  }

  // 2. Ekstrak [HISTORI_LOGS]
  if (notes.includes('[HISTORI_LOGS]:')) {
    const parts = notes.split('[HISTORI_LOGS]:');
    notes = parts[0].trim();
    const remain = parts[1] || '';
    const nextIdx = remain.search(/\[STORE_METADATA\]:/);
    const jsonStr = nextIdx !== -1 ? remain.substring(0, nextIdx) : remain;
    try {
      history_logs = JSON.parse(jsonStr.trim());
    } catch {}
    if (nextIdx !== -1) {
      notes += '\n' + remain.substring(nextIdx);
    }
  }

  // 3. Ekstrak [STORE_METADATA]
  if (notes.includes('[STORE_METADATA]:')) {
    const parts = notes.split('[STORE_METADATA]:');
    notes = parts[0].trim();
    try {
      store_metadata = JSON.parse(parts[1].trim());
    } catch {}
  }

  // Deteksi order_type (Pesanan MS... adalah manual_shipment meskipun memiliki metadata kirim WH / alter)
  const noPesanan = (item.no_pesanan || '').toUpperCase();
  const isMsPrefix = noPesanan.startsWith('MS');
  const isArPrefix = noPesanan.startsWith('AR-') || noPesanan.startsWith('REP-') || noPesanan.startsWith('ALT-');
  const isAlterationRepair = !isMsPrefix && (isArPrefix || hasValidArData(alteration_repair_data));
  const order_type = isAlterationRepair ? 'alteration_repair' : 'manual_shipment';

  // Parse & normalize items array (bisa berupa Array, string JSON, atau flat properties)
  let rawItems: any = item.items;
  if (typeof rawItems === 'string' && rawItems.trim()) {
    try {
      rawItems = JSON.parse(rawItems);
    } catch {}
  }

  const storeTxList: string[] = Array.isArray(item.no_transaksi_pengirim)
    ? item.no_transaksi_pengirim.map((t: any) => String(t || '').trim().toLowerCase()).filter(Boolean)
    : item.no_transaksi_pengirim
      ? String(item.no_transaksi_pengirim).split(',').map((t: string) => t.trim().toLowerCase()).filter(Boolean)
      : [];

  const tujuanPengiriman =
    store_metadata?.tujuan_pengiriman ||
    (item as any).tujuan_pengiriman ||
    alteration_repair_data?.tujuan_pengembalian ||
    undefined;
  // PENTING: Jangan gunakan tgl_kirim_store (tanggal toko kirim ke gudang) sebagai jadwal kirim gudang ke store!
  const effectiveTglJadwalStore =
    store_metadata?.tgl_jadwal_kirim_store ||
    item.tgl_jadwal_kirim_store ||
    alteration_repair_data?.tgl_kirim_kembali ||
    '';
  const isPickingPrinted = !!(store_metadata?.is_picking_printed || (item as any).is_picking_printed);
  const isLabelPrinted = !!(store_metadata?.is_label_printed || (item as any).is_label_printed);
  const bothPrinted = isPickingPrinted && isLabelPrinted;
  const parsedPackedAt = String(store_metadata?.packed_at || (item as any).packed_at || '').trim();
  const parsedPackingNo = String(store_metadata?.packing_no || (item as any).packing_no || '').trim();
  const parsedPackedBy = String(store_metadata?.packed_by || (item as any).packed_by || '').trim();
  const parsedPackingStation = String(store_metadata?.packing_station || (item as any).packing_station || '').trim();
  const isPackedMeta = Boolean(
    store_metadata?.is_packed ||
    (item as any).is_packed ||
    parsedPackedAt ||
    parsedPackingNo
  );
  const parsedDailySeqNo =
    typeof store_metadata?.daily_seq_no === 'number'
      ? store_metadata.daily_seq_no
      : typeof (item as any).daily_seq_no === 'number'
        ? (item as any).daily_seq_no
        : undefined;
  const parsedDailySeqDate = String(store_metadata?.daily_seq_date || (item as any).daily_seq_date || '').trim();
  const parsedBatchId = String(store_metadata?.batch_id || (item as any).batch_id || '').trim();
  const parsedPickingInvoice = String(store_metadata?.picking_invoice || (item as any).picking_invoice || '').trim();

  const rawOrderStatus = String(item.status || '').toLowerCase().trim();
  const needsResi = orderNeedsResi({
    ...item,
    tujuan_pengiriman: tujuanPengiriman,
    alteration_repair_data,
  });
  const hasResi = Boolean(item.no_resi && String(item.no_resi).trim());
  const hasJadwalStore = Boolean(effectiveTglJadwalStore && String(effectiveTglJadwalStore).trim());

  // Salah satu bukti pengiriman (No. Resi ATAU Jadwal Kirim Store) dianggap sudah dikirim/selesai
  // agar perubahan jasa kirim di tengah jalan (mis. JNE -> Kurir Internal / GoSend) tetap sinkron.
  const isOrderShippedOrDone =
    rawOrderStatus !== 'batal' &&
    (hasResi ||
      hasJadwalStore ||
      (!needsResi && (rawOrderStatus === 'dikirim' || rawOrderStatus === 'selesai')));

  const flowStageStr = String(alteration_repair_data?.status_flow || '').toLowerCase().trim();
  const isOrderWarehouseReceived =
    Boolean(alteration_repair_data?.tgl_terima_warehouse) ||
    ['diterima_warehouse', 'dalam_pengerjaan', 'selesai_qc', 'siap_dikirim', 'dikirim_kembali', 'selesai'].includes(flowStageStr);
  const isFlowAktif = ['dalam_pengerjaan', 'selesai_qc', 'diterima_warehouse', 'siap_dikirim'].includes(flowStageStr);

  // Prinsip Manual/Alter: batch_id & #daily_seq_no berfungsi sebagai penanda batch;
  // perpindahan dari Baru ('diterima') ke 'diproses' otomatis saat Picking A4 & Label A6 keduanya dicetak (atau sudah dipacking / flow alterasi aktif).
  let normalizedStatus: ManualShipmentOrder['status'] = item.status;
  if (rawOrderStatus !== 'batal') {
    if (isOrderShippedOrDone) {
      normalizedStatus = rawOrderStatus === 'selesai' ? 'selesai' : 'dikirim';
    } else if (rawOrderStatus === 'diproses' || bothPrinted || isPackedMeta || isFlowAktif || isOrderWarehouseReceived) {
      normalizedStatus = 'diproses';
    } else if (rawOrderStatus === 'dikirim' || rawOrderStatus === 'selesai') {
      normalizedStatus = 'diterima';
    }
  }

  const isStandaloneAr = isStandaloneArOrder({
    no_pesanan: item.no_pesanan,
    order_type,
    alteration_repair_data,
  });

  let parsedItems: ManualShipmentItem[] = (Array.isArray(rawItems) ? rawItems : []).map((it: any) => {
    const rawSj = String(it?.no_sj_dealpos || '').trim();
    const isDuplicateStoreTx = rawSj && storeTxList.includes(rawSj.toLowerCase()) && !it?.sj_updated_by;
    const ful = String(it?.fulfillment || it?.toko_asal || it?.store_name || '').trim();
    const fulLower = ful.toLowerCase();
    const isStoreFulfill =
      Boolean(ful) &&
      !fulLower.includes('marketplace') &&
      !fulLower.includes('gudang') &&
      !fulLower.includes('warehouse');

    const wasAutoMarkedBefore =
      it?.received_by === 'Otomatis (Pesanan Terkirim)' ||
      it?.received_by === 'Otomatis (Sudah Packing)';
    const explicitAdminReceived = Boolean(it?.received_at_warehouse) && !wasAutoMarkedBefore;

    const autoReceived =
      isStoreFulfill &&
      it?.item_status !== 'sold_out' &&
      it?.item_status !== 'cancelled' &&
      (explicitAdminReceived || isOrderShippedOrDone || isPackedMeta || isOrderWarehouseReceived);

    const cleanSku = String(it?.sku || '').trim().toUpperCase();
    const master = cleanSku ? lookupProductBySku(cleanSku, undefined, it?.nama_produk, it?.size) : null;
    const resolvedNamaProduk = (master && master.found) ? master.nama_produk : (it?.nama_produk || it?.sku || '-');
    const resolvedSize = (master && master.found && master.size && master.size !== '-') ? master.size : (it?.size || '-');

    const cleanedItem: any = { ...it, nama_produk: resolvedNamaProduk, size: resolvedSize };
    if (wasAutoMarkedBefore && !isOrderShippedOrDone && !isPackedMeta && !isOrderWarehouseReceived) {
      delete cleanedItem.received_at_warehouse;
      delete cleanedItem.received_by;
    }

    // Hydrate flag & metadata alterasi/repair secara aman saat dibaca agar tiket AR-* historis & MS* alter
    // konsisten tampil di Detail, Edit, Picking List A4, Checklist Admin, dan SPK Penjahit (0 egress ekstra)
    const explicitlyNoAlter =
      it?.needs_alteration === false ||
      it?.needs_alteration === 'false' ||
      it?.needs_alteration === 0;
    const effectiveIsAlter = !explicitlyNoAlter && (isStandaloneAr || isRealAlterItem(it));
    if (effectiveIsAlter) {
      cleanedItem.needs_alteration = true;
      if (!cleanedItem.id_form_alter && alteration_repair_data?.id_form_alter) {
        cleanedItem.id_form_alter = alteration_repair_data.id_form_alter;
      }
      if (!cleanedItem.layanan_type && alteration_repair_data?.layanan_type) {
        cleanedItem.layanan_type = alteration_repair_data.layanan_type;
      }
      if (isStandaloneAr && rawItems.length <= 1) {
        if (!cleanedItem.alteration_detail && (alteration_repair_data?.alteration_detail || item.alteration_detail)) {
          cleanedItem.alteration_detail = alteration_repair_data?.alteration_detail || item.alteration_detail;
        }
        if (!cleanedItem.repair_detail && (alteration_repair_data?.repair_detail || item.repair_detail)) {
          cleanedItem.repair_detail = alteration_repair_data?.repair_detail || item.repair_detail;
        }
        if (!cleanedItem.kondisi && (alteration_repair_data?.kondisi || item.kondisi)) {
          cleanedItem.kondisi = alteration_repair_data?.kondisi || item.kondisi;
        }
        const mergedItemPhotos = normalizePhotoUrlList(
          cleanedItem.foto_urls,
          alteration_repair_data?.foto_urls,
          item.foto_urls
        );
        if (mergedItemPhotos.length > 0) {
          cleanedItem.foto_urls = mergedItemPhotos;
        }
      }
    }

    return {
      ...cleanedItem,
      no_sj_dealpos: isDuplicateStoreTx ? '' : rawSj,
      ...(autoReceived
        ? {
            received_at_warehouse: true,
            received_by:
              (explicitAdminReceived ? it?.received_by : '') ||
              (isOrderShippedOrDone
                ? 'Otomatis (Pesanan Terkirim)'
                : isPackedMeta
                  ? 'Otomatis (Sudah Packing)'
                  : alteration_repair_data?.pic_terima_warehouse || 'Warehouse'),
          }
        : {}),
    };
  });

  if (parsedItems.length === 0 && (item.sku || item.nama_produk)) {
    const fallbackFul = String(item.nama_pengirim || '').trim();
    const fallbackFulLower = fallbackFul.toLowerCase();
    const isFallbackStore =
      Boolean(fallbackFul) &&
      !fallbackFulLower.includes('marketplace') &&
      !fallbackFulLower.includes('gudang') &&
      !fallbackFulLower.includes('warehouse');
    const cleanFallbackSku = String(item.sku || '').trim().toUpperCase();
    const fallbackMaster = cleanFallbackSku ? lookupProductBySku(cleanFallbackSku, undefined, item.nama_produk, item.size) : null;
    const resolvedFallbackName = (fallbackMaster && fallbackMaster.found) ? fallbackMaster.nama_produk : (item.nama_produk || item.sku || '');
    const resolvedFallbackSize = (fallbackMaster && fallbackMaster.found && fallbackMaster.size && fallbackMaster.size !== '-') ? fallbackMaster.size : (item.size || 'Default');
    parsedItems = [{
      id: item.id || `item-1`,
      sku: item.sku || '',
      nama_produk: resolvedFallbackName,
      size: resolvedFallbackSize,
      qty: Number(item.qty) || 1,
      fulfillment: fallbackFul,
      ...(isFallbackStore && (isOrderShippedOrDone || isPackedMeta || isOrderWarehouseReceived)
        ? {
            received_at_warehouse: true,
            received_by: isOrderShippedOrDone
              ? 'Otomatis (Pesanan Terkirim)'
              : isPackedMeta
                ? 'Otomatis (Sudah Packing)'
                : alteration_repair_data?.pic_terima_warehouse || 'Warehouse',
          }
        : {}),
    }];
  }

  const validPicStore = getValidPersonPicName(
    item.pic_store || alteration_repair_data?.pic_pemohon || alteration_repair_data?.nama_sa,
    item.nama_pengirim || alteration_repair_data?.nama_asal
  );

  if (alteration_repair_data && parsedItems.length === 1 && parsedItems[0]?.nama_produk) {
    alteration_repair_data.nama_produk = parsedItems[0].nama_produk;
    if (parsedItems[0].size && parsedItems[0].size !== '-') {
      alteration_repair_data.size = parsedItems[0].size;
    }
  }

  return {
    ...item,
    pic_store: validPicStore,
    status: normalizedStatus,
    items: parsedItems,
    order_type,
    notes_paket: notes,
    alteration_repair_data,
    layanan_type: alteration_repair_data?.layanan_type || (item.layanan_type || 'both'),
    sumber_barang: alteration_repair_data?.sumber_barang || 'store',
    nama_asal: alteration_repair_data?.nama_asal || item.nama_pengirim || '',
    pic_pemohon: validPicStore,
    lokasi_rak: alteration_repair_data?.lokasi_rak || '',
    pic_warehouse: alteration_repair_data?.pic_warehouse || '',
    status_flow: alteration_repair_data?.status_flow || 'diajukan',
    flow_logs: alteration_repair_data?.flow_logs || [],
    kondisi: alteration_repair_data?.kondisi || item.kondisi || '',
    perkiraan_selesai: alteration_repair_data?.perkiraan_selesai || item.perkiraan_selesai || '',
    alteration_detail: alteration_repair_data?.alteration_detail || item.alteration_detail || '',
    repair_detail: alteration_repair_data?.repair_detail || item.repair_detail || '',
    is_agreed_terms: alteration_repair_data?.is_agreed_terms ?? item.is_agreed_terms,
    is_condition_confirmed: alteration_repair_data?.is_condition_confirmed ?? item.is_condition_confirmed,
    foto_urls: alteration_repair_data?.foto_urls || item.foto_urls || [],
    history_logs: history_logs.length > 0 ? history_logs : (item.history_logs || []),
    tgl_jadwal_kirim_store: effectiveTglJadwalStore,
    catatan_jadwal_store: store_metadata?.catatan_jadwal_store || (item as any).catatan_jadwal_store || '',
    tujuan_pengiriman: tujuanPengiriman,
    is_picking_printed: isPickingPrinted,
    is_label_printed: isLabelPrinted,
    tgl_cetak_picking: store_metadata?.tgl_cetak_picking || (item as any).tgl_cetak_picking || '',
    tgl_cetak_label: store_metadata?.tgl_cetak_label || (item as any).tgl_cetak_label || '',
    is_packed: isPackedMeta,
    packed_at: parsedPackedAt || undefined,
    packing_no: parsedPackingNo || undefined,
    packed_by: parsedPackedBy || undefined,
    packing_station: parsedPackingStation || undefined,
    daily_seq_no: parsedDailySeqNo,
    daily_seq_date: parsedDailySeqDate || undefined,
    batch_id: parsedBatchId || undefined,
    picking_invoice: parsedPickingInvoice || undefined,
    courier_group: classifyManualCourierGroup({
      ...item,
      tujuan_pengiriman: tujuanPengiriman,
      alteration_repair_data,
    }),
  } as ManualShipmentOrder;
}

/**
 * Fetch 1 baris pesanan manual_shipment secara presisi (egress minimal ~1 KB)
 * berdasarkan no_pesanan (fallback id) untuk aksi interaktif langsung dari Live Chat.
 */
export async function fetchManualShipmentByOrderId(orderId: string): Promise<ManualShipmentOrder | null> {
  const cleanId = String(orderId || '').replace(/^#/, '').trim();
  if (!cleanId) return null;
  try {
    const encoded = encodeURIComponent(cleanId);
    const rows = await supabaseFetch<any[]>(
      'manual_shipment',
      'GET',
      null,
      `select=*&no_pesanan=eq.${encoded}&limit=1`
    );
    if (Array.isArray(rows) && rows.length > 0) {
      return parseManualShipmentRow(rows[0]);
    }
    const byIdRows = await supabaseFetch<any[]>(
      'manual_shipment',
      'GET',
      null,
      `select=*&id=eq.${encoded}&limit=1`
    );
    if (Array.isArray(byIdRows) && byIdRows.length > 0) {
      return parseManualShipmentRow(byIdRows[0]);
    }
    return null;
  } catch (err) {
    console.warn('[gasManualShipment] fetchManualShipmentByOrderId error:', err);
    return null;
  }
}

export async function updateShipmentStatus(idOrNoPesanan: string, status: string): Promise<boolean> {
  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNoPesanan);
    const filter = isUuid ? `id=eq.${idOrNoPesanan}` : `no_pesanan=eq.${encodeURIComponent(idOrNoPesanan)}`;
    const dbStatus = status === 'selesai' ? 'dikirim' : (status === 'pending' ? 'diterima' : status);
    await supabaseFetch('manual_shipment', 'PATCH', { status: dbStatus, updated_at: new Date().toISOString() }, filter);
    invalidateManualShipmentsCache();
    if (dbStatus === 'dikirim' || dbStatus === 'selesai') {
      autoClosePickingTasksForBatches([idOrNoPesanan], 'packed_or_shipped').catch(() => {});
    } else if (dbStatus === 'batal') {
      autoClosePickingTasksForBatches([idOrNoPesanan], 'all_cancelled').catch(() => {});
    }
    recordActivity({
      module: 'pesanan',
      subModule: 'manual_shipment',
      action: 'status',
      severity: dbStatus === 'batal' ? 'warning' : 'info',
      entityType: 'manual_shipment',
      entityId: idOrNoPesanan,
      stageTo: dbStatus === 'dikirim' ? 'Selesai / Dikirim' : dbStatus === 'batal' ? 'Dibatalkan' : dbStatus,
      summary: `Ubah status pesanan ${idOrNoPesanan} → ${dbStatus}`,
      changes: { status: ['(sebelumnya)', dbStatus] },
    });
    return true;
  } catch (err) {
    console.warn('Error updateShipmentStatus', err);
    return false;
  }
}

export async function updateShipmentResi(idOrNoPesanan: string, resi: string, timestamp?: string): Promise<boolean> {
  try {
    const cleanResi = (resi || '').trim();
    const payload: any = { 
      no_resi: cleanResi,
      status: cleanResi ? 'dikirim' : 'diproses', // Hanya 'dikirim' apabila resi benar-benar terisi
      updated_at: new Date().toISOString(),
    };
    if (timestamp) {
      payload.tanggal_scan = timestamp;
    }
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNoPesanan);
    const filter = isUuid ? `id=eq.${idOrNoPesanan}` : `no_pesanan=eq.${encodeURIComponent(idOrNoPesanan)}`;
    try {
      await supabaseFetch('manual_shipment', 'PATCH', payload, filter);
    } catch (patchErr: any) {
      if (payload.tanggal_scan) {
        delete payload.tanggal_scan;
        await supabaseFetch('manual_shipment', 'PATCH', payload, filter);
      } else {
        throw patchErr;
      }
    }
    invalidateManualShipmentsCache();
    if (cleanResi) {
      fetchManualShipmentByOrderId(idOrNoPesanan)
        .then((ord) => {
          const targets = [ord?.batch_id || '', ord?.no_pesanan || idOrNoPesanan].filter(Boolean);
          if (targets.length > 0) autoClosePickingTasksForBatches(targets, 'packed_or_shipped').catch(() => {});
        })
        .catch(() => {
          autoClosePickingTasksForBatches([idOrNoPesanan], 'packed_or_shipped').catch(() => {});
        });
    }
    recordActivity({
      module: 'pesanan',
      subModule: 'manual_shipment',
      action: 'update',
      severity: 'info',
      entityType: 'manual_shipment',
      entityId: idOrNoPesanan,
      stageTo: cleanResi ? 'Selesai / Dikirim' : 'Diproses',
      summary: cleanResi
        ? `Input/ubah resi ${idOrNoPesanan}: ${cleanResi}`
        : `Kosongkan resi ${idOrNoPesanan}`,
      changes: { no_resi: ['(sebelumnya)', cleanResi || '(kosong)'] },
    });
    return true;
  } catch (err) {
    console.warn('Error updateShipmentResi', err);
    return false;
  }
}

export interface BulkResiUpdateItem {
  id?: string;
  no_pesanan: string;
  no_resi: string;
  status?: string;
  update_status_to_dikirim?: boolean;
}

export async function bulkUpdateShipmentResi(
  items: BulkResiUpdateItem[]
): Promise<{ successCount: number; failCount: number; errors: string[] }> {
  let successCount = 0;
  let failCount = 0;
  const errors: string[] = [];
  const nowIso = new Date().toISOString();

  // Process in small parallel chunks of 5 to ensure speed without overwhelming connections
  const chunkSize = 5;
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (item) => {
        try {
          const cleanResi = (item.no_resi || '').trim();
          if (!cleanResi) return;

          const payload: any = {
            no_resi: cleanResi,
            tanggal_scan: nowIso,
            updated_at: nowIso,
          };

          if (item.update_status_to_dikirim) {
            payload.status = 'dikirim';
          } else if (item.status) {
            payload.status = item.status;
          }

          let filter = '';
          if (item.id) {
            filter = `id=eq.${item.id}`;
          } else if (item.no_pesanan) {
            filter = `no_pesanan=eq.${encodeURIComponent(item.no_pesanan)}`;
          } else {
            return;
          }

          try {
            await supabaseFetch('manual_shipment', 'PATCH', payload, filter);
          } catch (patchErr: any) {
            if (payload.tanggal_scan) {
              delete payload.tanggal_scan;
              await supabaseFetch('manual_shipment', 'PATCH', payload, filter);
            } else {
              throw patchErr;
            }
          }
          successCount++;
        } catch (err: any) {
          failCount++;
          errors.push(`${item.no_pesanan}: ${err?.message || 'Gagal update'}`);
        }
      })
    );
  }

  if (successCount > 0) {
    invalidateManualShipmentsCache();
    const shippedTargets = items
      .filter((it) => Boolean((it.no_resi || '').trim()) && (it.update_status_to_dikirim || it.status === 'dikirim'))
      .map((it) => it.no_pesanan)
      .filter(Boolean);
    if (shippedTargets.length > 0) {
      autoClosePickingTasksForBatches(shippedTargets, 'packed_or_shipped').catch(() => {});
    }
  }

  return { successCount, failCount, errors };
}

export async function deleteManualShipment(no_pesanan: string): Promise<boolean> {
  try {
    await supabaseFetch('manual_shipment', 'DELETE', null, `no_pesanan=eq.${no_pesanan}`);
    invalidateManualShipmentsCache();
    recordActivity({
      module: 'pesanan',
      subModule: 'manual_shipment',
      action: 'delete',
      severity: 'critical',
      entityType: 'manual_shipment',
      entityId: no_pesanan,
      summary: `Hapus pesanan manual ${no_pesanan}`,
      changes: { status: ['Aktif', 'Dihapus'] },
    });
    return true;
  } catch (err) {
    console.warn('Error deleteManualShipment', err);
    return false;
  }
}

export function serializeNotesPaketWithMetadata(payload: ManualShipmentOrder): string {
  const { history_logs, alteration_repair_data, notes_paket } = payload as any;
  let notes = (notes_paket || '')
    .replace(/\n?\[ALTERATION_REPAIR\]:[\s\S]*?(?=\n\[(HISTORI_LOGS|STORE_METADATA)\]:|$)/, '')
    .replace(/\n?\[HISTORI_LOGS\]:[\s\S]*?(?=\n\[STORE_METADATA\]:|$)/, '')
    .replace(/\n?\[STORE_METADATA\]:[\s\S]*$/, '')
    .trim();

  const arData = alteration_repair_data || (payload.order_type === 'alteration_repair' ? {
    layanan_type: payload.layanan_type || 'both',
    sumber_barang: (payload as any).sumber_barang || 'store',
    nama_asal: (payload as any).nama_asal || payload.nama_pengirim,
    pic_pemohon: (payload as any).pic_pemohon || payload.pic_store || payload.submitted_by || '',
    lokasi_rak: (payload as any).lokasi_rak || '',
    nama_customer: payload.nama_tujuan || '',
    nama_sa: payload.pic_store || payload.submitted_by || '',
    no_hp: payload.no_telp_tujuan || '',
    toko: payload.nama_pengirim,
    nama_produk: payload.items?.[0]?.nama_produk || '',
    sku: payload.items?.[0]?.sku || '',
    size: payload.items?.[0]?.size || '-',
    qty: Number(payload.items?.[0]?.qty) || 1,
    kondisi: payload.kondisi || '',
    perkiraan_selesai: payload.perkiraan_selesai || '',
    alteration_detail: payload.alteration_detail || '',
    repair_detail: payload.repair_detail || '',
    pic_warehouse: (payload as any).pic_warehouse || '',
    status_flow: (payload as any).status_flow || 'diajukan',
    flow_logs: (payload as any).flow_logs || [],
    is_agreed_terms: payload.is_agreed_terms ?? true,
    is_condition_confirmed: payload.is_condition_confirmed ?? true,
    foto_urls: payload.foto_urls || [],
  } : null);

  if (arData) {
    try {
      const arTag = `\n[ALTERATION_REPAIR]:${JSON.stringify(arData)}`;
      notes = notes ? `${notes}${arTag}` : arTag.trim();
    } catch {}
  }

  if (history_logs && history_logs.length > 0) {
    try {
      const histTag = `\n[HISTORI_LOGS]:${JSON.stringify(history_logs)}`;
      notes = notes ? `${notes}${histTag}` : histTag.trim();
    } catch {}
  }

  // 3. Format JSON notes_paket jika ada store_metadata (jadwal kirim store, status cetak & batch sequence)
  const storeMeta: any = {};
  if (payload.tgl_jadwal_kirim_store) storeMeta.tgl_jadwal_kirim_store = payload.tgl_jadwal_kirim_store;
  if (payload.catatan_jadwal_store) storeMeta.catatan_jadwal_store = payload.catatan_jadwal_store;
  if (payload.tujuan_pengiriman) storeMeta.tujuan_pengiriman = payload.tujuan_pengiriman;
  if (payload.is_picking_printed !== undefined) storeMeta.is_picking_printed = payload.is_picking_printed;
  if (payload.is_label_printed !== undefined) storeMeta.is_label_printed = payload.is_label_printed;
  if (payload.tgl_cetak_picking) storeMeta.tgl_cetak_picking = payload.tgl_cetak_picking;
  if (payload.tgl_cetak_label) storeMeta.tgl_cetak_label = payload.tgl_cetak_label;
  if (payload.is_packed) storeMeta.is_packed = true;
  if (payload.packed_at) storeMeta.packed_at = payload.packed_at;
  if (payload.packing_no) storeMeta.packing_no = payload.packing_no;
  if (payload.packed_by) storeMeta.packed_by = payload.packed_by;
  if (payload.packing_station) storeMeta.packing_station = payload.packing_station;
  if (typeof payload.daily_seq_no === 'number' && payload.daily_seq_no > 0) {
    storeMeta.daily_seq_no = payload.daily_seq_no;
  }
  if (payload.daily_seq_date) storeMeta.daily_seq_date = payload.daily_seq_date;
  if (payload.batch_id) storeMeta.batch_id = payload.batch_id;
  if (payload.picking_invoice) storeMeta.picking_invoice = payload.picking_invoice;

  if (Object.keys(storeMeta).length > 0) {
    try {
      const metaTag = `\n[STORE_METADATA]:${JSON.stringify(storeMeta)}`;
      if (notes.includes('[STORE_METADATA]:')) {
        const p = notes.split('[STORE_METADATA]:');
        notes = p[0].trim();
      }
      notes = notes ? `${notes}${metaTag}` : metaTag.trim();
    } catch {}
  }

  return notes;
}

export async function editManualShipment(payload: ManualShipmentOrder): Promise<{ success: boolean; message: string }> {
  try {
    if (!payload.id && !payload.no_pesanan) {
      return { success: false, message: 'ID atau No Pesanan tidak ditemukan untuk diupdate' };
    }
    const { id, history_logs, alteration_repair_data, ...rest } = payload as any;
    const notes = serializeNotesPaketWithMetadata(payload);

    const patchPayload: any = {
      ...rest,
      notes_paket: notes,
      updated_at: new Date().toISOString()
    };

    if (patchPayload.status) {
      if (patchPayload.status === 'selesai') {
        patchPayload.status = 'dikirim';
      } else if (patchPayload.status === 'pending') {
        patchPayload.status = 'diterima';
      }
      // Jangan pernah menyimpan status 'dikirim' jika pesanan wajib resi namun no_resi masih kosong
      if (
        patchPayload.status === 'dikirim' &&
        orderNeedsResi(payload) &&
        !(payload.no_resi && String(payload.no_resi).trim()) &&
        !(payload.tgl_jadwal_kirim_store && String(payload.tgl_jadwal_kirim_store).trim())
      ) {
        patchPayload.status =
          payload.is_picking_printed && payload.is_label_printed ? 'diproses' : 'diterima';
      }
    }

    delete patchPayload.layanan_type;
    delete patchPayload.kondisi;
    delete patchPayload.perkiraan_selesai;
    delete patchPayload.alteration_detail;
    delete patchPayload.repair_detail;
    delete patchPayload.is_agreed_terms;
    delete patchPayload.is_condition_confirmed;
    delete patchPayload.foto_urls;
    delete patchPayload.order_type;
    delete patchPayload.sumber_barang;
    delete patchPayload.nama_asal;
    delete patchPayload.pic_pemohon;
    delete patchPayload.lokasi_rak;
    delete patchPayload.pic_warehouse;
    delete patchPayload.status_flow;
    delete patchPayload.flow_logs;
    
    // Hapus field tambahan UI yang tidak ada di schema DB (pic_store ada di schema)
    delete patchPayload.email_customer;
    delete patchPayload.email_store;
    delete patchPayload.tujuan_pengiriman;
    delete patchPayload.tgl_jadwal_kirim_store;
    delete patchPayload.catatan_jadwal_store;
    delete patchPayload.is_picking_printed;
    delete patchPayload.is_label_printed;
    delete patchPayload.tgl_cetak_picking;
    delete patchPayload.tgl_cetak_label;
    delete patchPayload.is_packed;
    delete patchPayload.packed_at;
    delete patchPayload.packing_no;
    delete patchPayload.packed_by;
    delete patchPayload.packing_station;
    delete patchPayload.daily_seq_no;
    delete patchPayload.daily_seq_date;
    delete patchPayload.batch_id;
    delete patchPayload.picking_invoice;
    delete patchPayload.courier_group;

    if (patchPayload.pic_store !== undefined && patchPayload.pic_store !== null) {
      patchPayload.pic_store = String(patchPayload.pic_store).trim();
    }

    const idOrNo = payload.id || payload.no_pesanan;
    const isUuid = idOrNo && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNo);
    const filter = isUuid ? `id=eq.${idOrNo}` : `no_pesanan=eq.${encodeURIComponent(idOrNo || '')}`;

    await supabaseFetch('manual_shipment', 'PATCH', patchPayload, filter);
    invalidateManualShipmentsCache();
    recordActivity({
      module: 'pesanan',
      subModule: 'manual_shipment',
      action: 'update',
      severity: 'info',
      entityType: 'manual_shipment',
      entityId: payload.no_pesanan,
      summary: `Edit pesanan manual ${payload.no_pesanan}`,
      after: {
        status: payload.status,
        no_resi: payload.no_resi,
        alamat_tujuan: payload.alamat_tujuan,
        jasa_kirim: payload.jasa_kirim,
        catatan: payload.notes_paket,
      },
    });
    return { success: true, message: 'Berhasil mengupdate data' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal mengupdate data' };
  }
}

/**
 * Menandai metadata packing (is_packed/packed_at/packing_no/packed_by/packing_station) ke [STORE_METADATA]
 * di tabel manual_shipment agar pesanan Manual/Alter otomatis berpindah ke tahap "Menunggu Pickup/Drop"
 * sambil menjaga kolom `status` tetap valid sesuai PostgreSQL CHECK constraint ('diproses' / 'dikirim').
 */
export async function markManualOrderPackedInDb(params: {
  idOrNoPesanan: string;
  packingNo: string;
  packedAt: string;
  packedBy: string;
  packingStation?: string;
}): Promise<boolean> {
  const cleanKey = String(params.idOrNoPesanan || '').trim();
  if (!cleanKey) return false;
  try {
    const order = await fetchManualShipmentByOrderId(cleanKey);
    if (!order) return false;
    const rawStatus = String(order.status || '').toLowerCase().trim();
    if (rawStatus === 'batal') return false;

    // Item fulfillment Store yang aktif otomatis tercatat Diterima WH saat paket sudah dipacking
    let hasStoreReceiveUpdate = false;
    const nextItems = (order.items || []).map((it) => {
      const ful = String(it?.fulfillment || '').trim().toLowerCase();
      const isStoreFul =
        Boolean(ful) &&
        !ful.includes('marketplace') &&
        !ful.includes('gudang') &&
        !ful.includes('warehouse');
      if (
        isStoreFul &&
        it.item_status !== 'sold_out' &&
        it.item_status !== 'cancelled' &&
        !it.received_at_warehouse
      ) {
        hasStoreReceiveUpdate = true;
        return {
          ...it,
          received_at_warehouse: true,
          received_at: params.packedAt,
          received_by: 'Otomatis (Sudah Packing)',
        };
      }
      return it;
    });

    const updatedOrder: ManualShipmentOrder = {
      ...order,
      items: nextItems,
      is_packed: true,
      packed_at: params.packedAt,
      packing_no: params.packingNo,
      packed_by: params.packedBy,
      packing_station: params.packingStation || order.packing_station || '',
    };
    const nextNotes = serializeNotesPaketWithMetadata(updatedOrder);
    const nextDbStatus =
      rawStatus === 'diterima' || !rawStatus
        ? 'diproses'
        : rawStatus === 'selesai'
          ? 'dikirim'
          : rawStatus;

    const idOrNo = order.id || order.no_pesanan || cleanKey;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNo);
    const filter = isUuid ? `id=eq.${idOrNo}` : `no_pesanan=eq.${encodeURIComponent(idOrNo)}`;

    const patchBody: Record<string, any> = {
      notes_paket: nextNotes,
      status: nextDbStatus,
      updated_at: params.packedAt || new Date().toISOString(),
    };
    if (hasStoreReceiveUpdate) {
      patchBody.items = nextItems;
    }

    await supabaseFetch('manual_shipment', 'PATCH', patchBody, filter);
    invalidateManualShipmentsCache(false);
    // Kondisi 1: >= 1 pesanan batch selesai Packing -> auto-tutup seluruh zona tugas picking batch tanpa #OUT palsu
    const closeTargets = [order.batch_id || '', order.no_pesanan || ''].filter(Boolean);
    if (closeTargets.length > 0) {
      autoClosePickingTasksForBatches(closeTargets, 'packed_or_shipped').catch(() => {});
    }
    recordActivity({
      module: 'pesanan',
      subModule: 'manual_shipment',
      action: 'status',
      severity: 'info',
      entityType: 'manual_shipment',
      entityId: order.no_pesanan || params.idOrNoPesanan,
      stageFrom: 'Diproses',
      stageTo: 'Menunggu Pickup',
      summary: `Packing selesai untuk pesanan ${order.no_pesanan || params.idOrNoPesanan}`,
      actorOverride: params.packedBy ? { username: params.packedBy, name: params.packedBy } : undefined,
    });
    return true;
  } catch (err) {
    console.warn('[gasManualShipment] markManualOrderPackedInDb error:', err);
    return false;
  }
}

/**
 * Update tanggal jadwal pengiriman pesanan kembali/ke Store (Opsi Kirim ke Store)
 */
export async function updateJadwalKirimStore(
  orderId: string,
  tglJadwal: string,
  catatan?: string,
  actor?: string
): Promise<{ success: boolean; message: string; updatedOrder?: ManualShipmentOrder }> {
  try {
    const order = await fetchManualShipmentByOrderId(orderId);
    if (!order) return { success: false, message: 'Pesanan tidak ditemukan' };

    const now = new Date().toISOString();
    const logs: ManualShipmentHistoryLog[] = Array.isArray(order.history_logs) ? [...order.history_logs] : [];
    
    logs.unshift({
      id: 'log-' + Date.now(),
      timestamp: now,
      actor: actor || 'Admin',
      action: 'edited',
      note: `Jadwal kirim ke store ditetapkan: ${tglJadwal}${catatan ? ` (Catatan: ${catatan})` : ''}`,
    });

    const updatedArData = order.alteration_repair_data ? {
      ...order.alteration_repair_data,
      tgl_kirim_kembali: tglJadwal,
      status_flow: 'siap_dikirim' as import('../types').AlterationFlowStage
    } : undefined;

    const updatedOrder: ManualShipmentOrder = {
      ...order,
      tgl_jadwal_kirim_store: tglJadwal,
      catatan_jadwal_store: catatan || order.catatan_jadwal_store || '',
      status: 'dikirim',
      alteration_repair_data: updatedArData,
      history_logs: logs
    };

    const res = await editManualShipment(updatedOrder);
    if (res.success) {
      const closeTargets = [updatedOrder.batch_id || '', updatedOrder.no_pesanan || ''].filter(Boolean);
      if (closeTargets.length > 0) {
        autoClosePickingTasksForBatches(closeTargets, 'packed_or_shipped').catch(() => {});
      }
    }
    return { success: res.success, message: res.message, updatedOrder };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal menyimpan jadwal kirim ke store' };
  }
}

export interface OrderPrintMetadataOverride {
  daily_seq_no?: number;
  daily_seq_date?: string;
  batch_id?: string;
  courier_group?: ManualCourierGroup;
  picking_invoice?: string;
}

/**
 * Update status cetak picking list atau label paket pesanan sekaligus menyematkan penanda Batch secara atomik.
 * ATURAN 2 TAHAP CETAK MANUAL/ALTER: Pesanan baru ('diterima' / 'pending') berpindah otomatis ke 'diproses'
 * apabila KEDUA tahapan cetak (Cetak Picking List A4 DAN Cetak Label Paket A6) telah diselesaikan.
 */
export async function updateOrderPrintStatus(
  orderIds: string[],
  type: 'picking' | 'label' | 'spk',
  metadataByOrderKey?: Map<string, OrderPrintMetadataOverride>
): Promise<{ success: boolean; message: string }> {
  try {
    if (type === 'spk') {
      return { success: true, message: 'Status cetak SPK dicatat' };
    }

    const now = new Date().toISOString();

    await Promise.all(
      orderIds.map(async (idOrNo) => {
        try {
          const targetOrder = await fetchManualShipmentByOrderId(idOrNo);
          if (!targetOrder) return;

          const metaOverride =
            metadataByOrderKey?.get(String(targetOrder.no_pesanan || '').trim()) ||
            metadataByOrderKey?.get(String(targetOrder.id || '').trim()) ||
            metadataByOrderKey?.get(idOrNo);

          const nextPickingPrinted = type === 'picking' ? true : !!targetOrder.is_picking_printed;
          const nextLabelPrinted = type === 'label' ? true : !!targetOrder.is_label_printed;
          const bothPrinted = nextPickingPrinted && nextLabelPrinted;

          const currentStatus = (targetOrder.status || 'diterima').toLowerCase().trim();
          const flowStr = (targetOrder.alteration_repair_data?.status_flow || '').toLowerCase();
          const isOrderWarehouseReceived =
            Boolean(targetOrder.alteration_repair_data?.tgl_terima_warehouse) ||
            ['diterima_warehouse', 'dalam_pengerjaan', 'selesai_qc', 'siap_dikirim'].includes(flowStr);
          const isFlowAktif = ['dalam_pengerjaan', 'selesai_qc', 'diterima_warehouse', 'siap_dikirim'].includes(flowStr);
          const needsResi = orderNeedsResi(targetOrder);
          const isAlreadyShipped = isOrderDeliveryFulfilled(targetOrder);

          let nextStatus: ManualShipmentOrder['status'] = targetOrder.status;
          if (currentStatus !== 'batal' && !isAlreadyShipped) {
            if (bothPrinted || currentStatus === 'diproses' || isFlowAktif || isOrderWarehouseReceived) {
              nextStatus = 'diproses';
            } else {
              nextStatus = 'diterima';
            }
          }
          if (nextStatus === 'selesai') {
            nextStatus = 'dikirim';
          } else if ((nextStatus as string) === 'pending') {
            nextStatus = 'diterima';
          }

          const resolvedBatchId = metaOverride?.batch_id || targetOrder.batch_id || undefined;
          const resolvedSeqNo =
            typeof metaOverride?.daily_seq_no === 'number' && metaOverride.daily_seq_no > 0
              ? metaOverride.daily_seq_no
              : targetOrder.daily_seq_no;
          const resolvedSeqDate = metaOverride?.daily_seq_date || targetOrder.daily_seq_date || undefined;
          const resolvedCourierGroup = metaOverride?.courier_group || targetOrder.courier_group || undefined;
          const resolvedPickingInv = metaOverride?.picking_invoice || targetOrder.picking_invoice || undefined;

          const updatedOrder: ManualShipmentOrder = {
            ...targetOrder,
            status: nextStatus,
            is_picking_printed: nextPickingPrinted,
            is_label_printed: nextLabelPrinted,
            tgl_cetak_picking: type === 'picking' ? (targetOrder.tgl_cetak_picking || now) : (targetOrder.tgl_cetak_picking || ''),
            tgl_cetak_label: type === 'label' ? (targetOrder.tgl_cetak_label || now) : (targetOrder.tgl_cetak_label || ''),
            batch_id: resolvedBatchId,
            daily_seq_no: resolvedSeqNo,
            daily_seq_date: resolvedSeqDate,
            courier_group: resolvedCourierGroup,
            picking_invoice: resolvedPickingInv,
          };

          const nextNotes = serializeNotesPaketWithMetadata(updatedOrder);
          const targetIdOrNo = targetOrder.id || targetOrder.no_pesanan || idOrNo;
          const isUuid =
            targetIdOrNo &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetIdOrNo);
          const filter = isUuid
            ? `id=eq.${targetIdOrNo}`
            : `no_pesanan=eq.${encodeURIComponent(targetIdOrNo)}`;

          await supabaseFetch(
            'manual_shipment',
            'PATCH',
            {
              status: nextStatus,
              notes_paket: nextNotes,
              updated_at: now,
            },
            filter
          );
        } catch (e) {
          console.warn('Silent skip order print status patch for', idOrNo, e);
        }
      })
    );
    invalidateManualShipmentsCache();
    return { success: true, message: 'Status cetak berhasil diperbarui' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal memperbarui status cetak' };
  }
}

/**
 * Memperbarui tahapan flow Alteration & Repair oleh Warehouse
 */
export async function updateAlterationFlowStage(
  order: ManualShipmentOrder,
  newStage: import('../types').AlterationFlowStage,
  actorName: string,
  notes?: string,
  picWarehouse?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const prevData = order.alteration_repair_data || {} as any;
    const existingLogs = Array.isArray(prevData.flow_logs) ? [...prevData.flow_logs] : [];
    
    const newLog: import('../types').AlterationFlowLog = {
      id: `flow-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      stage: newStage,
      timestamp: new Date().toISOString(),
      actor_name: actorName,
      actor_role: 'Tim Warehouse',
      notes: notes || '',
    };
    existingLogs.push(newLog);

    const updatedArData: import('../types').AlterationRepairData = {
      ...prevData,
      status_flow: newStage,
      flow_logs: existingLogs,
      pic_warehouse: picWarehouse !== undefined ? picWarehouse : (prevData.pic_warehouse || actorName),
    };

    // Map stage ke status manual_shipment
    let newStatus: ManualShipmentOrder['status'] = order.status;
    if (newStage === 'diajukan' || newStage === 'diterima_warehouse') {
      newStatus = 'diterima';
    } else if (newStage === 'dalam_pengerjaan' || newStage === 'selesai_qc' || newStage === 'siap_dikirim') {
      newStatus = 'diproses';
    } else if (newStage === 'dikirim_kembali' || newStage === 'selesai') {
      const needsResi = orderNeedsResi(order);
      const hasDeliveryProof =
        Boolean(order.no_resi && order.no_resi.trim()) ||
        Boolean(order.tgl_jadwal_kirim_store && order.tgl_jadwal_kirim_store.trim());
      newStatus = !needsResi || hasDeliveryProof ? 'dikirim' : 'diproses';
    }

    const updatedOrder: ManualShipmentOrder = {
      ...order,
      status: newStatus,
      alteration_repair_data: updatedArData,
    };

    return await editManualShipment(updatedOrder);
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal mengupdate status flow Alteration & Repair' };
  }
}

export async function updateItemSjDealpos(orderId: string, itemId: string, noSj: string, updatedBy?: string): Promise<{ success: boolean; message: string }> {
  try {
    const order = await fetchManualShipmentByOrderId(orderId);
    if (!order) return { success: false, message: 'Pesanan tidak ditemukan' };

    const nowIso = new Date().toISOString();
    const updatedItems = (order.items || []).map(it => {
      if (it.id === itemId) {
        return {
          ...it,
          no_sj_dealpos: noSj.trim(),
          sj_updated_at: nowIso,
          sj_updated_by: updatedBy || 'Admin'
        };
      }
      return it;
    });

    const idOrNo = order.id || order.no_pesanan || orderId;
    const isUuid = idOrNo && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNo);
    const filter = isUuid ? `id=eq.${idOrNo}` : `no_pesanan=eq.${encodeURIComponent(idOrNo)}`;

    await supabaseFetch('manual_shipment', 'PATCH', { items: updatedItems, updated_at: nowIso }, filter);
    invalidateManualShipmentsCache();
    recordActivity({
      module: 'pesanan',
      subModule: 'manual_shipment',
      action: 'update',
      severity: 'info',
      entityType: 'manual_shipment',
      entityId: orderId,
      summary: `Input No. SJ DealPOS ${noSj} pada pesanan ${orderId}`,
      changes: { no_sj_dealpos: ['(sebelumnya)', noSj] },
      actorOverride: updatedBy ? { username: updatedBy, name: updatedBy } : undefined,
    });
    return { success: true, message: 'Berhasil mengupdate No SJ DealPOS' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal update No SJ DealPOS' };
  }
}

export async function bulkUpdateOrderSjDealpos(orderId: string, noSj: string, updatedBy?: string): Promise<{ success: boolean; message: string }> {
  try {
    const order = await fetchManualShipmentByOrderId(orderId);
    if (!order) return { success: false, message: 'Pesanan tidak ditemukan' };

    const nowIso = new Date().toISOString();
    const updatedItems = (order.items || []).map(it => {
      if (isMarketplaceFulfillmentItem(it)) {
        return {
          ...it,
          no_sj_dealpos: noSj.trim(),
          sj_updated_at: nowIso,
          sj_updated_by: updatedBy || 'Admin'
        };
      }
      return it;
    });

    const idOrNo = order.id || order.no_pesanan || orderId;
    const isUuid = idOrNo && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNo);
    const filter = isUuid ? `id=eq.${idOrNo}` : `no_pesanan=eq.${encodeURIComponent(idOrNo)}`;

    await supabaseFetch('manual_shipment', 'PATCH', { items: updatedItems, updated_at: nowIso }, filter);
    invalidateManualShipmentsCache();
    recordActivity({
      module: 'pesanan',
      subModule: 'manual_shipment',
      action: 'bulk',
      severity: 'info',
      entityType: 'manual_shipment',
      entityId: orderId,
      summary: `Bulk update No. SJ DealPOS ${noSj} pada seluruh item ${orderId}`,
      changes: { no_sj_dealpos: ['(sebelumnya)', noSj] },
      actorOverride: updatedBy ? { username: updatedBy, name: updatedBy } : undefined,
    });
    return { success: true, message: 'Berhasil bulk update No SJ DealPOS' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal bulk update No SJ DealPOS' };
  }
}

export interface BulkSjDealposUpdateItem {
  order: ManualShipmentOrder;
  no_sj_dealpos: string;
}

/**
 * Update No. SJ Delivery DealPOS (MKT -> Store) secara massal untuk banyak pesanan sekaligus.
 * Hanya memperbarui item aktif ber-fulfillment Marketplace / Gudang / Warehouse pada tiap pesanan.
 */
export async function bulkUpdateOrdersSjDealpos(
  entries: BulkSjDealposUpdateItem[],
  updatedBy?: string
): Promise<{
  successCount: number;
  failCount: number;
  errors: string[];
  updatedOrders: ManualShipmentOrder[];
}> {
  let successCount = 0;
  let failCount = 0;
  const errors: string[] = [];
  const updatedOrders: ManualShipmentOrder[] = [];
  const nowIso = new Date().toISOString();
  const actor = (updatedBy || 'Admin').trim() || 'Admin';

  const chunkSize = 5;
  for (let i = 0; i < entries.length; i += chunkSize) {
    const chunk = entries.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (entry) => {
        const { order, no_sj_dealpos } = entry;
        const cleanSj = String(no_sj_dealpos || '').trim();
        if (!cleanSj || !order) return;

        try {
          const updatedItems = (order.items || []).map((it) => {
            if (isMarketplaceFulfillmentItem(it)) {
              return {
                ...it,
                no_sj_dealpos: cleanSj,
                sj_updated_at: nowIso,
                sj_updated_by: actor,
              };
            }
            return it;
          });

          let filter = '';
          if (order.id) {
            filter = `id=eq.${order.id}`;
          } else if (order.no_pesanan) {
            filter = `no_pesanan=eq.${encodeURIComponent(order.no_pesanan)}`;
          } else {
            throw new Error('ID / No. Pesanan tidak valid');
          }

          await supabaseFetch('manual_shipment', 'PATCH', { items: updatedItems, updated_at: nowIso }, filter);
          successCount++;
          updatedOrders.push({ ...order, items: updatedItems });
        } catch (err: any) {
          failCount++;
          errors.push(`${order.no_pesanan || '-'}: ${err?.message || 'Gagal update SJ'}`);
        }
      })
    );
  }

  if (successCount > 0) {
    invalidateManualShipmentsCache();
  }

  return { successCount, failCount, errors, updatedOrders };
}

export async function markItemSoldAndProcess(
  orderId: string,
  itemId: string,
  resolution: 'mark_only' | 'partial_fulfill' | 'cancel_order',
  note: string,
  actor: string
): Promise<{ success: boolean; message: string; updatedOrder?: ManualShipmentOrder }> {
  try {
    const order = await fetchManualShipmentByOrderId(orderId);
    if (!order) return { success: false, message: 'Pesanan tidak ditemukan' };

    const targetItem = (order.items || []).find(it => it.id === itemId);
    if (!targetItem) return { success: false, message: 'Item produk tidak ditemukan' };

    const now = new Date().toISOString();
    const logs: ManualShipmentHistoryLog[] = order.history_logs || [];

    let updatedStatus = order.status;
    let newItems = [...(order.items || [])];

    if (resolution === 'cancel_order') {
      // Batalkan seluruh pesanan
      updatedStatus = 'batal';
      newItems = newItems.map(it => {
        if (it.id === itemId) {
          return {
            ...it,
            item_status: 'sold_out' as const,
            sold_note: note,
            sold_at: now,
            sold_by: actor
          };
        }
        return {
          ...it,
          item_status: 'cancelled' as const
        };
      });

      logs.unshift({
        id: 'log-' + Date.now(),
        timestamp: now,
        actor,
        action: 'cancelled_all',
        note: `Pesanan dibatalkan karena item [${targetItem.sku}] ${targetItem.nama_produk} SOLD OUT. Alasan: ${note}`,
        affected_sku: targetItem.sku,
        affected_item_name: targetItem.nama_produk
      });
    } else if (resolution === 'partial_fulfill') {
      // Tandai item ini sold_out dan lanjutkan pengiriman sisa item.
      // INVARIANT: Pesanan TIDAK boleh otomatis diubah ke 'batal' meski seluruh item sold_out.
      // Status tetap di 'diproses' menunggu konfirmasi Store (ganti produk / alih stok / pengajuan batal).
      newItems = newItems.map(it => {
        if (it.id === itemId) {
          return {
            ...it,
            item_status: 'sold_out' as const,
            sold_note: note,
            sold_at: now,
            sold_by: actor
          };
        }
        return it;
      });

      const readyItems = newItems.filter(it => it.item_status !== 'sold_out' && it.item_status !== 'cancelled');
      if (order.status !== 'dikirim' && order.status !== 'selesai' && order.status !== 'batal') {
        updatedStatus = 'diproses';
      }

      logs.unshift({
        id: 'log-' + Date.now(),
        timestamp: now,
        actor,
        action: 'partial_fulfill',
        note:
          readyItems.length === 0
            ? `Item [${targetItem.sku}] ${targetItem.nama_produk} ditandai SOLD OUT. Seluruh item kosong; pesanan tetap di Sedang Diproses menunggu konfirmasi Store. Alasan: ${note}`
            : `Item [${targetItem.sku}] ${targetItem.nama_produk} ditandai SOLD OUT & dikeluarkan dari paket. Alasan: ${note}. Melanjutkan sisa ${readyItems.length} produk ready.`,
        affected_sku: targetItem.sku,
        affected_item_name: targetItem.nama_produk
      });
    } else {
      // Hanya menandai item sold_out tanpa membatalkan pesanan (tetap di Sedang Diproses menunggu konfirmasi Store)
      newItems = newItems.map(it => {
        if (it.id === itemId) {
          return {
            ...it,
            item_status: 'sold_out' as const,
            sold_note: note,
            sold_at: now,
            sold_by: actor
          };
        }
        return it;
      });

      const readyItems = newItems.filter(it => it.item_status !== 'sold_out' && it.item_status !== 'cancelled');
      if (order.status !== 'dikirim' && order.status !== 'selesai' && order.status !== 'batal') {
        updatedStatus = 'diproses';
      }

      logs.unshift({
        id: 'log-' + Date.now(),
        timestamp: now,
        actor,
        action: 'marked_sold',
        note:
          readyItems.length === 0
            ? `Item [${targetItem.sku}] ${targetItem.nama_produk} ditandai SOLD OUT di DealPOS Marketplace. Seluruh item kosong; pesanan tetap di Sedang Diproses menunggu konfirmasi Store. Catatan: ${note}`
            : `Item [${targetItem.sku}] ${targetItem.nama_produk} ditandai SOLD OUT di DealPOS Marketplace. Menunggu konfirmasi Store. Catatan: ${note}`,
        affected_sku: targetItem.sku,
        affected_item_name: targetItem.nama_produk
      });
    }

    const updatedOrder: ManualShipmentOrder = {
      ...order,
      items: newItems,
      status: updatedStatus,
      history_logs: logs
    };

    const res = await editManualShipment(updatedOrder);
    if (res.success) {
      void syncAutoPickingTaskForManualOrder(updatedOrder, { isEdit: true }).catch(() => {});
      return { success: true, message: 'Status item dan histori berhasil diperbarui', updatedOrder };
    }
    return { success: false, message: res.message || 'Gagal menyimpan perubahan' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Terjadi kesalahan sistem' };
  }
}

export async function restoreSoldItem(
  orderId: string,
  itemId: string,
  actor: string
): Promise<{ success: boolean; message: string; updatedOrder?: ManualShipmentOrder }> {
  try {
    const order = await fetchManualShipmentByOrderId(orderId);
    if (!order) return { success: false, message: 'Pesanan tidak ditemukan' };

    const targetItem = (order.items || []).find(it => it.id === itemId);
    if (!targetItem) return { success: false, message: 'Item tidak ditemukan' };

    const now = new Date().toISOString();
    const logs: ManualShipmentHistoryLog[] = order.history_logs || [];

    const newItems = (order.items || []).map(it => {
      if (it.id === itemId) {
        const { item_status, sold_note, sold_at, sold_by, ...rest } = it;
        return {
          ...rest,
          item_status: 'ready' as const
        };
      }
      return it;
    });

    let newStatus = order.status;
    if (newStatus === 'batal') {
      newStatus = 'diproses';
    }

    logs.unshift({
      id: 'log-' + Date.now(),
      timestamp: now,
      actor,
      action: 'edited',
      note: `Status sold out item [${targetItem.sku}] ${targetItem.nama_produk} dipulihkan menjadi Ready.`,
      affected_sku: targetItem.sku,
      affected_item_name: targetItem.nama_produk
    });

    const updatedOrder: ManualShipmentOrder = {
      ...order,
      items: newItems,
      status: newStatus,
      history_logs: logs
    };

    const res = await editManualShipment(updatedOrder);
    if (res.success) {
      void syncAutoPickingTaskForManualOrder(updatedOrder, { isEdit: true }).catch(() => {});
    }
    return { success: res.success, message: res.message, updatedOrder };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal memulihkan status item' };
  }
}

/**
 * Memulihkan pesanan Manual Shipment yang berstatus 'batal' kembali ke tab 'Sedang Diproses' ('diproses').
 * - Item dengan status 'cancelled' dikembalikan ke 'ready'.
 * - Item dengan status 'sold_out' tetap dipertahankan sebagai 'sold_out' agar catatan stok kosong tidak hilang
 *   (Admin tetap dapat memulihkan per item bila stok sudah kembali tersedia).
 */
export async function restoreCancelledOrder(
  orderId: string,
  actor: string
): Promise<{ success: boolean; message: string; updatedOrder?: ManualShipmentOrder }> {
  try {
    const order = await fetchManualShipmentByOrderId(orderId);
    if (!order) return { success: false, message: 'Pesanan tidak ditemukan' };
    if (order.status !== 'batal') {
      return { success: false, message: 'Pesanan ini tidak berstatus Batal' };
    }

    const now = new Date().toISOString();
    const existingLogs: ManualShipmentHistoryLog[] = Array.isArray(order.history_logs)
      ? [...order.history_logs]
      : [];

    const newItems = (order.items || []).map((it) => {
      if (it.item_status === 'cancelled') {
        return {
          ...it,
          item_status: 'ready' as const,
        };
      }
      return it;
    });

    const soldOutCount = newItems.filter((it) => it.item_status === 'sold_out').length;
    existingLogs.unshift({
      id: 'log-' + Date.now(),
      timestamp: now,
      actor,
      action: 'edited',
      note:
        soldOutCount > 0
          ? `Pesanan dipulihkan dari BATAL ke Sedang Diproses oleh ${actor}. ${soldOutCount} item masih berstatus Sold Out menunggu tindak lanjut.`
          : `Pesanan dipulihkan dari BATAL ke Sedang Diproses oleh ${actor}.`,
    });

    const updatedOrder: ManualShipmentOrder = {
      ...order,
      items: newItems,
      status: 'diproses',
      history_logs: existingLogs,
    };

    const res = await editManualShipment(updatedOrder);
    if (res.success) {
      void syncAutoPickingTaskForManualOrder(updatedOrder, { isEdit: true }).catch(() => {});
    }
    return { success: res.success, message: res.message, updatedOrder };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal memulihkan pesanan batal' };
  }
}

/**
 * Mengecek apakah suatu item pesanan Manual Shipment / Alteration & Repair
 * menggunakan sumber fulfillment Marketplace / Gudang / Warehouse (bukan Store).
 */
export function isMarketplaceFulfillmentItem(it: ManualShipmentItem): boolean {
  if (!it) return false;
  if (it.item_status === 'sold_out' || it.item_status === 'cancelled') return false;
  const ful = String(it.fulfillment || (it as any).toko_asal || (it as any).store_name || '')
    .trim()
    .toLowerCase();
  if (!ful) return false;
  return ful.includes('marketplace') || ful.includes('gudang') || ful.includes('warehouse');
}

export interface AutoPickingSyncResult {
  status: 'created' | 'updated' | 'removed' | 'skipped_no_items' | 'skipped_in_progress' | 'error';
  invoice_picking?: string;
  itemCount?: number;
  totalQty?: number;
  message?: string;
}

/**
 * Menghapus Tugas Picking otomatis yang masih berstatus PENDING (belum pernah discan / qty_picked = 0)
 * saat pesanan Manual Shipment / Alter dibatalkan, dihapus, atau seluruh item Marketplace-nya diubah ke Store.
 * TIDAK PERNAH menghapus tugas picking yang sudah diproses (SEDANG PICKING / SELESAI / qty_picked > 0).
 */
export async function removePendingAutoPickingTask(noPesanan: string): Promise<boolean> {
  const cleanNoSj = String(noPesanan || '').trim().toUpperCase();
  if (!cleanNoSj) return false;

  try {
    const existingRows = await supabaseFetch<Array<{ id: number; status?: string; qty_picked?: number }>>(
      'picking_list',
      'GET',
      undefined,
      `select=id,status,qty_picked&no_sj=ilike.${encodeURIComponent(cleanNoSj)}&limit=200`
    );

    if (!Array.isArray(existingRows) || existingRows.length === 0) {
      return false;
    }

    const hasProgress = existingRows.some((r) => {
      const st = String(r.status || '').trim().toUpperCase();
      return (Number(r.qty_picked) || 0) > 0 || st === 'SEDANG PICKING' || st === 'SELESAI';
    });
    if (hasProgress) {
      return false;
    }

    await supabaseFetch('picking_list', 'DELETE', undefined, `no_sj=ilike.${encodeURIComponent(cleanNoSj)}`);
    invalidatePickingListCache();

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        for (const key of ['wms_picking_cache', 'wms_raw_picking_list_cache']) {
          const cached = JSON.parse(localStorage.getItem(key) || '[]');
          if (Array.isArray(cached)) {
            const filtered = cached.filter(
              (c: any) => String(c?.no_sj || '').trim().toUpperCase() !== cleanNoSj
            );
            localStorage.setItem(key, JSON.stringify(filtered));
          }
        }
      } catch {}
      try {
        window.dispatchEvent(new CustomEvent('picking_list_updated', { detail: { removedNoSj: cleanNoSj } }));
        window.dispatchEvent(new CustomEvent('wms_picking_list_updated', { detail: { removedNoSj: cleanNoSj } }));
      } catch {}
    }

    return true;
  } catch (err) {
    console.warn('[AutoPicking] Gagal menghapus pending picking task:', err);
    return false;
  }
}

/**
 * Otomatis membuat / menyinkronkan Tugas Picking (tabel `picking_list`, kategori `Manual shipment/alter`)
 * untuk seluruh item produk dengan fulfillment Marketplace / Gudang / Warehouse pada pesanan
 * Manual Shipment maupun Alteration & Repair.
 */
export async function syncAutoPickingTaskForManualOrder(
  order: ManualShipmentOrder,
  options?: { isEdit?: boolean; productCatalog?: ProductItem[] }
): Promise<AutoPickingSyncResult> {
  const cleanNoSj = String(order?.no_pesanan || '').trim().toUpperCase();
  if (!cleanNoSj) {
    return { status: 'skipped_no_items', message: 'Nomor pesanan kosong' };
  }

  try {
    const normalizedStatus = String(order.status || '').trim().toLowerCase();
    const isOrderCancelled =
      normalizedStatus === 'batal' ||
      normalizedStatus === 'deleted';
    const isOrderAlreadyShipped =
      normalizedStatus === 'dikirim' ||
      normalizedStatus === 'selesai' ||
      Boolean(String(order.no_resi || '').trim());

    const orderItems = Array.isArray(order.items) ? order.items : [];
    const marketplaceItems = isOrderCancelled ? [] : orderItems.filter(isMarketplaceFulfillmentItem);

    // 1. Cek apakah sudah ada tugas picking untuk no_pesanan ini (khususnya saat Edit / Batal)
    //    INVARIANT KETAT: Tugas picking baru HANYA dibuat saat Submit Pesanan Baru (isEdit = false).
    //    Saat Edit / Sold Out / Pulihkan pada pesanan lama yang belum punya tugas picking, JANGAN buat tugas baru!
    let hadExistingRows = false;
    if (options?.isEdit || isOrderCancelled) {
      try {
        const existingRows = await supabaseFetch<Array<{ id: number; status?: string; qty_picked?: number }>>(
          'picking_list',
          'GET',
          undefined,
          `select=id,status,qty_picked&no_sj=ilike.${encodeURIComponent(cleanNoSj)}&limit=200`
        );
        if (Array.isArray(existingRows) && existingRows.length > 0) {
          hadExistingRows = true;
          const hasProgress = existingRows.some((r) => {
            const st = String(r.status || '').trim().toUpperCase();
            return (Number(r.qty_picked) || 0) > 0 || st === 'SEDANG PICKING' || st === 'SELESAI';
          });
          if (hasProgress) {
            return {
              status: 'skipped_in_progress',
              message: 'Tugas picking sudah diproses/selesai oleh picker, tidak ditimpa otomatis.',
            };
          }
        }
      } catch (checkErr) {
        console.warn('[AutoPicking] Gagal mengecek status picking eksisting:', checkErr);
        if (options?.isEdit) {
          return {
            status: 'skipped_no_items',
            message: 'Melewati sinkronisasi edit karena status picking eksisting tidak dapat diverifikasi.',
          };
        }
      }

      if (options?.isEdit && (!hadExistingRows || isOrderAlreadyShipped)) {
        return {
          status: 'skipped_no_items',
          message: 'Pesanan belum memiliki tugas picking aktif atau sudah dikirim — tidak membuat tugas picking baru saat edit.',
        };
      }
    }

    // 2. Jika tidak ada item fulfillment Marketplace (atau pesanan dibatalkan)
    if (marketplaceItems.length === 0) {
      if (hadExistingRows) {
        const removed = await removePendingAutoPickingTask(cleanNoSj);
        if (removed) {
          return {
            status: 'removed',
            message: 'Tugas picking PENDING dihapus karena tidak ada item fulfillment Marketplace.',
          };
        }
      }
      return { status: 'skipped_no_items' };
    }

    // 3. Agregasi qty per SKU (mencegah duplikasi baris SKU pada 1 surat jalan picking)
    //    Sekaligus terapkan Master Produk lookup (Rule 8) agar nama & size 100% sesuai standar master
    const aggregatedMap = new Map<
      string,
      { sku: string; nama_produk: string; size: string; qty_req: number; lokasi?: string }
    >();

    for (const it of marketplaceItems) {
      const cleanSku = String(it.sku || '').trim().toUpperCase() || 'NON-SKU';
      const qty = Math.max(1, Number(it.qty) || 1);
      const master =
        cleanSku !== 'NON-SKU' && cleanSku !== 'ALTER-REPAIR'
          ? lookupProductBySku(cleanSku, options?.productCatalog, it.nama_produk, it.size)
          : null;
      const officialName =
        master && master.found ? master.nama_produk : String(it.nama_produk || cleanSku).trim();
      const officialSize =
        master && master.found
          ? master.size || '-'
          : String(it.size || '-').trim() || '-';

      const existing = aggregatedMap.get(cleanSku);
      if (existing) {
        existing.qty_req += qty;
      } else {
        aggregatedMap.set(cleanSku, {
          sku: cleanSku,
          nama_produk: officialName,
          size: officialSize,
          qty_req: qty,
        });
      }
    }

    const aggregatedItems = Array.from(aggregatedMap.values());
    if (aggregatedItems.length === 0) {
      return { status: 'skipped_no_items' };
    }

    // 4. Live lookup lokasi rak gudang valid dari Supabase stok_real_fisik (Rule 7)
    //    Priority 1 (Warehouse A-D, Aksesoris, Transit) -> Priority 2 (Kolian R/V/Z) -> Priority 3 (Blok F).
    //    Strictly exclude Perbaikan (CC/PMK/DF/SORTIR) & Anomali!
    const skusForStock = aggregatedItems
      .map((it) => it.sku)
      .filter((s) => s && s !== 'NON-SKU' && s !== 'ALTER-REPAIR');

    const skuLocationMap = new Map<string, string>();
    if (skusForStock.length > 0) {
      try {
        const stockRows = await fetchStockForSkus(skusForStock);
        const bySku = new Map<string, StockRealtimeItem[]>();
        for (const stk of stockRows) {
          const k = String(stk.sku || '').trim().toUpperCase();
          if (!k) continue;
          const list = bySku.get(k);
          if (list) list.push(stk);
          else bySku.set(k, [stk]);
        }

        for (const sku of skusForStock) {
          const rows = bySku.get(sku) || [];
          const eligible = rows.filter((s) => {
            const loc = String(s.lokasi || '').trim().toUpperCase();
            return (
              loc &&
              loc !== '-' &&
              loc !== '--' &&
              loc !== 'KOSONG' &&
              (Number(s.sisa_stok) || 0) > 0 &&
              isWarehouseLocation(loc, s.area || '')
            );
          });

          if (eligible.length > 0) {
            const sortedPool = sortLocationsByChannelStrategy(
              eligible.map((e) => ({
                lokasi: String(e.lokasi || '').trim().toUpperCase(),
                qty: Number(e.sisa_stok) || 0,
                area: e.area || '',
              })),
              'manual_retur'
            ).primaryLocs;

            const uniqueLocCodes = Array.from(
              new Set(sortedPool.map((e) => e.lokasi).filter(Boolean))
            );
            skuLocationMap.set(sku, uniqueLocCodes.join(', '));
          }
        }
      } catch (stockErr) {
        console.warn('[AutoPicking] Gagal memuat lokasi rak live Supabase:', stockErr);
      }
    }

    const pickingPayloadItems = aggregatedItems.map((it) => ({
      sku: it.sku,
      nama_produk: it.nama_produk,
      size: it.size,
      lokasi: skuLocationMap.get(it.sku) || '-',
      qty_req: it.qty_req,
    }));

    // 5. Susun label Tujuan yang jelas & otomatis masuk kategori MANUAL_ALTER di Tugas Picking
    const isAlterOrder =
      order.order_type === 'alteration_repair' ||
      cleanNoSj.startsWith('AR-') ||
      cleanNoSj.startsWith('ALT-');
    const hasAlterItem = marketplaceItems.some((it) => isRealAlterItem(it));
    const storeCode = getStoreCode(order.nama_pengirim || '');
    const rawDest = String(order.nama_tujuan || order.nama_pengirim || 'Customer').trim();
    const cleanDest = rawDest.replace(/^Store\s*\((.+)\)$/i, '$1').trim() || 'Customer';

    let tujuanLabel = `Manual Shipment (Marketplace) - ${cleanDest}`;
    if (isAlterOrder) {
      tujuanLabel = `Alter & Repair (Marketplace) - ${cleanDest}`;
    } else if (hasAlterItem) {
      tujuanLabel = `Manual Shipment & Alter (Marketplace) - ${cleanDest}`;
    }
    if (storeCode) {
      tujuanLabel += ` [${storeCode}]`;
    }

    // 6. Simpan ke tabel picking_list Supabase (sekaligus update cache lokal & broadcast realtime ke Picker/WH)
    const createRes = await createPickingSuratJalanSupabase(
      cleanNoSj,
      tujuanLabel,
      pickingPayloadItems
    );

    const totalQty = pickingPayloadItems.reduce((sum, it) => sum + (Number(it.qty_req) || 1), 0);
    return {
      status: hadExistingRows ? 'updated' : 'created',
      invoice_picking: createRes.invoice_picking,
      itemCount: pickingPayloadItems.length,
      totalQty,
      message: `Tugas Picking ${cleanNoSj} (${pickingPayloadItems.length} SKU / ${totalQty} pcs) berhasil dibuat.`,
    };
  } catch (err: any) {
    console.error('[AutoPicking] Gagal membuat tugas picking otomatis:', err);
    return {
      status: 'error',
      message: err?.message || 'Gagal membuat tugas picking otomatis',
    };
  }
}

// =========================================================================
// MANUAL SHIPMENT — BATCH PROCESSING, DAILY SEQUENCE (#1..#N) & LIVE PICKING
// =========================================================================

export const MANUAL_COURIER_GROUP_LABELS: Record<ManualCourierGroup, string> = {
  INSTAN: 'Instan',
  SAMEDAY: 'Same Day',
  JNE: 'JNE',
  STORE: 'Kirim Store',
  LAINNYA: 'Lainnya',
};

export const MANUAL_COURIER_GROUP_ORDER: ManualCourierGroup[] = [
  'INSTAN',
  'SAMEDAY',
  'JNE',
  'STORE',
  'LAINNYA',
];

export function classifyManualCourierGroup(order: Partial<ManualShipmentOrder> | any): ManualCourierGroup {
  if (!order) return 'LAINNYA';
  if (order.courier_group && MANUAL_COURIER_GROUP_ORDER.includes(order.courier_group)) {
    return order.courier_group;
  }
  const jk = String(order.jasa_kirim || '').trim().toLowerCase();
  if (jk.includes('instan') || jk.includes('gojek') || jk.includes('gosend') || jk.includes('grab') || jk.includes('lalamove')) {
    if (jk.includes('same day') || jk.includes('sameday')) return 'SAMEDAY';
    return 'INSTAN';
  }
  if (jk.includes('same day') || jk.includes('sameday') || jk.includes('paxel')) {
    return 'SAMEDAY';
  }
  if (jk.includes('jne')) {
    return 'JNE';
  }
  if (isKirimKeStoreOrder(order as ManualShipmentOrder) || jk.includes('store') || jk.includes('toko')) {
    return 'STORE';
  }
  return 'LAINNYA';
}

export interface ManualPlannedOrderWithSeq {
  order: ManualShipmentOrder;
  seqNo: number;
  seqDate: string;
  courierGroup?: ManualCourierGroup;
  batchId?: string;
}

export interface ManualPlannedPickingAggregateItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty_req: number;
  orderSeqNos: number[];
  orderNos: string[];
  alterNotes?: Array<{
    seqNo: number;
    orderNo: string;
    idFormAlter?: string;
    layananLabel: string;
    instruction: string;
    qty: number;
  }>;
}

export interface ManualPlannedCourierBlock {
  courierGroup: ManualCourierGroup;
  label: string;
  batchNoSj: string;
  plannedInvoice?: string;
  seqDate: string;
  seqStart: number;
  seqEnd: number;
  plannedOrders: ManualPlannedOrderWithSeq[];
  pickingItems: ManualPlannedPickingAggregateItem[];
  totalOrders: number;
  totalPickQty: number;
}

export interface ManualSkuAvailabilityInfo {
  sku: string;
  warehouseTotalQty: number;
  primaryLokasi: string;
  locations: Array<{ lokasi: string; qty: number; area: string; priority: number }>;
  storeStocks: Array<{ store: string; qty: number }>;
}

export type ManualItemPickingLiveStatus =
  | 'waiting'
  | 'waiting_blok_f'
  | 'picked'
  | 'picking'
  | 'short'
  | 'store'
  | 'untracked';

export interface ManualItemPickingProgress {
  status: ManualItemPickingLiveStatus;
  pickedQty: number;
  requiredQty: number;
  shortQty: number;
  invoicePicking?: string;
  blokFInvoicePicking?: string;
  pickerName?: string;
  lokasiPicked?: string;
}

export interface ManualPickingProgressResult {
  itemStatusMap: Map<string, ManualItemPickingProgress>;
  orderStatusMap: Map<
    string,
    {
      status: 'picked' | 'picking' | 'waiting_blok_f' | 'short' | 'waiting' | 'store_only' | 'untracked';
      pickedQty: number;
      requiredQty: number;
      shortQty: number;
      invoicePicking?: string;
    }
  >;
  batchMetaMap: Map<string, { invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }>;
  blokFBatchMetaMap?: Map<string, { invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }>;
  shortPickAlerts?: Array<{
    order: ManualShipmentOrder;
    item: ManualShipmentItem;
    shortQty: number;
    batchNoSj: string;
    invoicePicking?: string;
  }>;
  overPickAlerts?: OverPickAlertEntry[];
  wrongSkuAlerts?: WrongSkuAlertEntry[];
  obstacleResolutions?: PickingObstacleResolutionsMap;
}

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getManualDefaultSeqDate(
  closingHour = '19:00',
  now: Date = new Date()
): { todayStr: string; tomorrowStr: string; isAfterClosing: boolean; recommendedDate: string } {
  const todayStr = formatLocalYmd(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowStr = formatLocalYmd(tomorrow);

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

export function sortManualOrdersForProcessing(orders: ManualShipmentOrder[]): ManualShipmentOrder[] {
  const priorityMap = new Map<ManualCourierGroup, number>();
  MANUAL_COURIER_GROUP_ORDER.forEach((g, idx) => priorityMap.set(g, idx));

  return [...orders].sort((a, b) => {
    const ga = classifyManualCourierGroup(a);
    const gb = classifyManualCourierGroup(b);
    const pa = priorityMap.get(ga) ?? 99;
    const pb = priorityMap.get(gb) ?? 99;
    if (pa !== pb) return pa - pb;

    const ta = a.created_at ? new Date(a.created_at).getTime() : Number.MAX_SAFE_INTEGER;
    const tb = b.created_at ? new Date(b.created_at).getTime() : Number.MAX_SAFE_INTEGER;
    const validTa = Number.isNaN(ta) ? Number.MAX_SAFE_INTEGER : ta;
    const validTb = Number.isNaN(tb) ? Number.MAX_SAFE_INTEGER : tb;
    if (validTa !== validTb) return validTa - validTb;

    return String(a.no_pesanan || '').localeCompare(String(b.no_pesanan || ''));
  });
}

export function getNextManualDailySeqStart(allOrders: ManualShipmentOrder[], seqDate: string): number {
  let maxSeq = 0;
  for (const o of allOrders) {
    if (o.daily_seq_date === seqDate && typeof o.daily_seq_no === 'number' && o.daily_seq_no > maxSeq) {
      maxSeq = o.daily_seq_no;
    }
  }
  return maxSeq + 1;
}

export function getNextManualBatchIndexForDate(allOrders: ManualShipmentOrder[], seqDate: string): number {
  const existingBatches = new Set<string>();
  const dateCompact = seqDate.replace(/-/g, '').slice(2); // YYMMDD
  let maxParsedNum = 0;

  for (const o of allOrders) {
    if (!o.batch_id) continue;
    const upperBatch = String(o.batch_id).trim().toUpperCase();
    const matchesDate = o.daily_seq_date === seqDate || upperBatch.startsWith(`MS-${dateCompact}-`);
    if (!matchesDate) continue;
    existingBatches.add(upperBatch);
    const m = upperBatch.match(/-B(\d+)-/);
    if (m) {
      const n = Number(m[1]) || 0;
      if (n > maxParsedNum) maxParsedNum = n;
    }
  }
  return Math.max(existingBatches.size, maxParsedNum) + 1;
}

export function buildManualPlannedCourierBlocks(
  selectedOrders: ManualShipmentOrder[],
  allOrders: ManualShipmentOrder[],
  seqDate: string,
  productCatalog: ProductItem[] = []
): {
  plannedOrders: ManualPlannedOrderWithSeq[];
  blocks: ManualPlannedCourierBlock[];
  seqStart: number;
  seqEnd: number;
} {
  const sorted = sortManualOrdersForProcessing(selectedOrders);
  let nextNewSeq = getNextManualDailySeqStart(allOrders, seqDate);
  const plannedOrders: ManualPlannedOrderWithSeq[] = sorted.map((order) => {
    const hasExistingSeq = typeof order.daily_seq_no === 'number' && order.daily_seq_no > 0;
    const seqNo = hasExistingSeq ? Number(order.daily_seq_no) : nextNewSeq++;
    const resolvedDate = order.daily_seq_date || seqDate;
    return {
      order,
      seqNo,
      seqDate: resolvedDate,
      courierGroup: order.courier_group || classifyManualCourierGroup(order),
      batchId: order.batch_id,
    };
  });

  // Kelompokkan berdasarkan existing batch_id (jika sudah ada) ATAU courier group baru
  const byBucket = new Map<
    string,
    { group: ManualCourierGroup; existingBatchId?: string; existingInvoice?: string; list: ManualPlannedOrderWithSeq[] }
  >();
  for (const entry of plannedOrders) {
    const g = entry.courierGroup || classifyManualCourierGroup(entry.order);
    const existingBatchId = entry.order.batch_id ? String(entry.order.batch_id).trim().toUpperCase() : '';
    const bucketKey = existingBatchId ? `EXISTING::${existingBatchId}` : `NEW::${g}`;
    if (!byBucket.has(bucketKey)) {
      byBucket.set(bucketKey, {
        group: g,
        existingBatchId: existingBatchId || undefined,
        existingInvoice: entry.order.picking_invoice || undefined,
        list: [],
      });
    }
    const bucket = byBucket.get(bucketKey)!;
    if (!bucket.existingInvoice && entry.order.picking_invoice) {
      bucket.existingInvoice = entry.order.picking_invoice;
    }
    bucket.list.push(entry);
  }

  const dateCompact = seqDate.replace(/-/g, '').slice(2); // YYMMDD
  let batchIdx = getNextManualBatchIndexForDate(allOrders, seqDate);
  const blocks: ManualPlannedCourierBlock[] = [];

  const priorityIndex = new Map<ManualCourierGroup, number>();
  MANUAL_COURIER_GROUP_ORDER.forEach((g, idx) => priorityIndex.set(g, idx));
  const sortedBuckets = Array.from(byBucket.values()).sort((a, b) => {
    const pa = priorityIndex.get(a.group) ?? 99;
    const pb = priorityIndex.get(b.group) ?? 99;
    if (pa !== pb) return pa - pb;
    return (a.list[0]?.seqNo || 0) - (b.list[0]?.seqNo || 0);
  });

  for (const bucket of sortedBuckets) {
    const { group, existingBatchId, existingInvoice, list } = bucket;
    if (!list || list.length === 0) continue;

    const batchNoSj = existingBatchId || `MS-${dateCompact}-B${batchIdx++}-${group}`;
    for (const entry of list) {
      entry.batchId = batchNoSj;
      entry.courierGroup = group;
    }

    const itemMap = new Map<string, ManualPlannedPickingAggregateItem>();
    for (const entry of list) {
      const orderNo = String(entry.order.no_pesanan || entry.order.no_transaksi_customer || '-').trim();
      for (const it of entry.order.items || []) {
        // HANYA item fulfillment Gudang / Marketplace / Warehouse yang masuk ke SJ Picking & Tugas Picking!
        if (!isMarketplaceFulfillmentItem(it)) continue;

        const cleanSku = String(it.sku || '').trim().toUpperCase();
        if (!cleanSku) continue;
        const qty = Math.max(1, Number(it.qty) || 1);
        const master = lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size);
        const officialName = master && master.found ? master.nama_produk : String(it.nama_produk || cleanSku);
        const officialSize = master && master.found && master.size ? master.size : String(it.size || '-');

        const alterSummary = getItemAlterationSummary(entry.order, it);
        const alterEntry = alterSummary.isAlter
          ? {
              seqNo: entry.seqNo,
              orderNo,
              idFormAlter: alterSummary.idFormAlter || undefined,
              layananLabel: alterSummary.layananLabel,
              instruction: alterSummary.combinedInstruction || 'Wajib Alterasi/Repair (cek SPK)',
              qty,
            }
          : null;

        const existing = itemMap.get(cleanSku);
        if (existing) {
          existing.qty_req += qty;
          if (!existing.orderSeqNos.includes(entry.seqNo)) existing.orderSeqNos.push(entry.seqNo);
          if (!existing.orderNos.includes(orderNo)) existing.orderNos.push(orderNo);
          if (alterEntry) {
            existing.alterNotes = [...(existing.alterNotes || []), alterEntry];
          }
        } else {
          itemMap.set(cleanSku, {
            sku: cleanSku,
            nama_produk: officialName,
            size: officialSize,
            qty_req: qty,
            orderSeqNos: [entry.seqNo],
            orderNos: [orderNo],
            ...(alterEntry ? { alterNotes: [alterEntry] } : {}),
          });
        }
      }
    }

    const pickingItems = Array.from(itemMap.values());
    const seqs = list.map((l) => l.seqNo);
    blocks.push({
      courierGroup: group,
      label: MANUAL_COURIER_GROUP_LABELS[group],
      batchNoSj,
      plannedInvoice: existingInvoice,
      seqDate,
      seqStart: Math.min(...seqs),
      seqEnd: Math.max(...seqs),
      plannedOrders: list,
      pickingItems,
      totalOrders: list.length,
      totalPickQty: pickingItems.reduce((s, it) => s + it.qty_req, 0),
    });
  }

  const allSeqs = plannedOrders.map((p) => p.seqNo);
  return {
    plannedOrders,
    blocks,
    seqStart: allSeqs.length > 0 ? Math.min(...allSeqs) : nextNewSeq,
    seqEnd: allSeqs.length > 0 ? Math.max(...allSeqs) : nextNewSeq,
  };
}

/**
 * Menetapkan atau menggunakan kembali penanda Batch (batch_id, #daily_seq_no, courier_group)
 * saat admin mencetak Picking A4 atau Label A6 (atau Proses Batch).
 * Jika pesanan sudah punya batch_id yang telah dikirim ke picking (atau seluruh anggota batch ikut dicetak),
 * penanda batch tersebut dipakai kembali. Jika sebuah batch hasil cetak Label-saja dipecah saat cetak Picking A4,
 * subset baru mendapatkan batch_id baru agar saudara batch lainnya tetap bisa dibuatkan Tugas Picking nanti.
 */
export function assignOrReuseManualBatchMetadata(params: {
  targetOrders: ManualShipmentOrder[];
  allOrders: ManualShipmentOrder[];
  seqDate?: string;
  productCatalog?: ProductItem[];
  forPicking?: boolean;
}): {
  ordersWithBatch: ManualShipmentOrder[];
  blocks: ManualPlannedCourierBlock[];
  metadataMap: Map<string, OrderPrintMetadataOverride>;
  seqDate: string;
} {
  const { targetOrders, allOrders, productCatalog = [], forPicking = false } = params;
  const resolvedSeqDate = params.seqDate || getManualDefaultSeqDate('19:00').recommendedDate;
  const dateCompact = resolvedSeqDate.replace(/-/g, '').slice(2);

  // Hitung jumlah anggota aktif tiap batch eksisting di allOrders untuk deteksi split-batch sebelum picking
  const targetKeySet = new Set(
    targetOrders.map((o) => String(o.no_pesanan || o.id || '').trim()).filter(Boolean)
  );
  const unpickedSiblingsByBatch = new Map<string, number>();
  if (forPicking) {
    for (const o of allOrders) {
      if (!o.batch_id || o.status === 'batal') continue;
      const bKey = String(o.batch_id).trim().toUpperCase();
      const oKey = String(o.no_pesanan || o.id || '').trim();
      if (!targetKeySet.has(oKey) && !o.picking_invoice && !o.is_picking_printed) {
        unpickedSiblingsByBatch.set(bKey, (unpickedSiblingsByBatch.get(bKey) || 0) + 1);
      }
    }
  }

  // Untuk subset dari batch Label-saja yang saudara batchnya belum dipicking & belum punya picking_invoice,
  // lepaskan batch_id lama agar subset ini mendapat batch baru & tidak menghalangi picking saudaranya nanti.
  const normalizedInputs = targetOrders.map((o) => {
    const bKey = String(o.batch_id || '').trim().toUpperCase();
    if (
      forPicking &&
      bKey &&
      !o.picking_invoice &&
      !o.is_picking_printed &&
      (unpickedSiblingsByBatch.get(bKey) || 0) > 0
    ) {
      return { ...o, batch_id: undefined };
    }
    return o;
  });

  // Pastikan semua order tetap mendapat nomor urut & batch_id (termasuk mempertimbangkan allOrders + target baru)
  const combinedOrdersPool = [...allOrders];
  let nextNewSeq = getNextManualDailySeqStart(combinedOrdersPool, resolvedSeqDate);
  let nextBatchIdx = getNextManualBatchIndexForDate(combinedOrdersPool, resolvedSeqDate);

  // Cek apakah target tanpa batch_id berasal dari tanggal/grup kurir yang sama
  const sortedNeedBatch = sortManualOrdersForProcessing(normalizedInputs.filter((o) => !o.batch_id));
  const assignedBatchByOrderKey = new Map<
    string,
    { batch_id: string; daily_seq_no: number; daily_seq_date: string; courier_group: ManualCourierGroup }
  >();

  const newBatchIdByGroup = new Map<ManualCourierGroup, string>();
  for (const ord of sortedNeedBatch) {
    const k = String(ord.no_pesanan || ord.id || '').trim();
    const g = classifyManualCourierGroup(ord);
    if (!newBatchIdByGroup.has(g)) {
      newBatchIdByGroup.set(g, `MS-${dateCompact}-B${nextBatchIdx++}-${g}`);
    }
    const seqNo = typeof ord.daily_seq_no === 'number' && ord.daily_seq_no > 0 ? ord.daily_seq_no : nextNewSeq++;
    const sDate = ord.daily_seq_date || resolvedSeqDate;
    assignedBatchByOrderKey.set(k, {
      batch_id: newBatchIdByGroup.get(g)!,
      daily_seq_no: seqNo,
      daily_seq_date: sDate,
      courier_group: g,
    });
  }

  const metadataMap = new Map<string, OrderPrintMetadataOverride>();
  const ordersWithBatch = normalizedInputs.map((ord) => {
    const k = String(ord.no_pesanan || ord.id || '').trim();
    const newlyAssigned = assignedBatchByOrderKey.get(k);
    const seqNo =
      typeof ord.daily_seq_no === 'number' && ord.daily_seq_no > 0
        ? ord.daily_seq_no
        : newlyAssigned?.daily_seq_no || nextNewSeq++;
    const sDate = ord.daily_seq_date || newlyAssigned?.daily_seq_date || resolvedSeqDate;
    const cGroup = ord.courier_group || newlyAssigned?.courier_group || classifyManualCourierGroup(ord);
    const bId = (ord.batch_id ? String(ord.batch_id).trim().toUpperCase() : '') || newlyAssigned?.batch_id || `MS-${dateCompact}-B${nextBatchIdx++}-${cGroup}`;

    const enrichedOrder: ManualShipmentOrder = {
      ...ord,
      daily_seq_no: seqNo,
      daily_seq_date: sDate,
      batch_id: bId,
      courier_group: cGroup,
    };

    const meta: OrderPrintMetadataOverride = {
      daily_seq_no: seqNo,
      daily_seq_date: sDate,
      batch_id: bId,
      courier_group: cGroup,
      picking_invoice: ord.picking_invoice || undefined,
    };
    if (ord.no_pesanan) metadataMap.set(String(ord.no_pesanan).trim(), meta);
    if (ord.id) metadataMap.set(String(ord.id).trim(), meta);
    if (k) metadataMap.set(k, meta);

    return enrichedOrder;
  });

  const plan = buildManualPlannedCourierBlocks(ordersWithBatch, allOrders, resolvedSeqDate, productCatalog);
  return {
    ordersWithBatch,
    blocks: plan.blocks,
    metadataMap,
    seqDate: resolvedSeqDate,
  };
}

export async function fetchManualLiveAvailability(
  orders: ManualShipmentOrder[],
  productCatalog: ProductItem[] = [],
  options?: { forceRefresh?: boolean }
): Promise<Map<string, ManualSkuAvailabilityInfo>> {
  const result = new Map<string, ManualSkuAvailabilityInfo>();
  const skuSet = new Set<string>();
  for (const ord of orders) {
    if (ord.status === 'dikirim' || ord.status === 'selesai' || ord.status === 'batal') continue;
    for (const it of ord.items || []) {
      if (!isMarketplaceFulfillmentItem(it)) continue;
      const clean = String(it.sku || '').trim().toUpperCase();
      if (clean && clean !== 'NON-SKU' && clean !== 'ALTER-REPAIR') skuSet.add(clean);
    }
  }
  const uniqueSkus = Array.from(skuSet);
  if (uniqueSkus.length === 0) return result;

  let stockRows: StockRealtimeItem[] = [];
  let stockFetchSucceeded = false;
  try {
    stockRows = await fetchStockForSkus(uniqueSkus, { forceRefresh: options?.forceRefresh });
    stockFetchSucceeded = true;
  } catch (err) {
    console.warn('[ManualShipment] Gagal memuat lokasi rak live (fail-safe):', err);
  }

  const bySkuLocs = new Map<string, Array<{ lokasi: string; qty: number; area: string; priority: number }>>();
  for (const row of stockRows) {
    const sku = String(row.sku || '').trim().toUpperCase();
    const lok = String(row.lokasi || '').trim().toUpperCase();
    const qty = Number(row.sisa_stok) || 0;
    if (!sku || !lok || qty <= 0) continue;
    const priority = getPickingPriority(lok, row.area);
    const area = getAreaFromLokasi(lok, row.area);
    // Rule 7: Kecualikan Perbaikan, Sortir & Anomali dari picking otomatis (OnProgress Priority 4 diizinkan sebagai stok virtual penanda)
    if (priority > 4 || area === 'Perbaikan' || area === 'Anomali' || area === 'Sortir') continue;

    if (!bySkuLocs.has(sku)) bySkuLocs.set(sku, []);
    bySkuLocs.get(sku)!.push({ lokasi: lok, qty, area, priority });
  }

  const defaultStores = ['MKG', 'BTS', 'CPJ', 'PIM', 'LMP', 'NSJ', 'GST', 'LVT', 'LWS', 'PHB', 'TP', 'PMS', 'CWS'];

  for (const sku of uniqueSkus) {
    const sortedPool = sortLocationsByChannelStrategy(bySkuLocs.get(sku) || [], 'manual_retur');
    const locs = sortedPool.primaryLocs.map((l) => ({
      lokasi: l.lokasi,
      qty: l.qty,
      area: l.area,
      priority: l.effectivePriority,
    }));

    const lookup = lookupProductBySku(sku, productCatalog);
    const masterAny = lookup.masterItem as any;
    const bMap = masterAny?.b && typeof masterAny.b === 'object' ? masterAny.b : {};
    const dpMap = masterAny?.dealpos_channels && typeof masterAny.dealpos_channels === 'object' ? masterAny.dealpos_channels : {};
    const dpCabang = dpMap?.cabang && typeof dpMap.cabang === 'object' ? dpMap.cabang : {};
    const dpB = dpMap?.b && typeof dpMap.b === 'object' ? dpMap.b : {};

    const storeStocks: Array<{ store: string; qty: number }> = [];
    for (const storeCode of defaultStores) {
      const qty = Number(bMap[storeCode] ?? dpMap[storeCode] ?? dpCabang[storeCode] ?? dpB[storeCode] ?? 0) || 0;
      if (qty >= 1) {
        storeStocks.push({ store: storeCode, qty });
        if (storeStocks.length >= 3) break;
      }
    }

    const fallbackLoc = lookup.masterItem?.lokasi ? String(lookup.masterItem.lokasi).trim().toUpperCase() : '';
    result.set(sku, {
      sku,
      warehouseTotalQty: locs.reduce((s, l) => s + l.qty, 0),
      primaryLokasi: locs[0]?.lokasi || fallbackLoc || '-',
      locations: locs,
      storeStocks,
    });
  }

  if (stockFetchSucceeded) {
    recordChannelStockSyncTimestamp('manual');
  }
  return result;
}

export function sortManualPickingItemsByLocation<T extends { sku: string }>(
  items: T[],
  getLokasi: (item: T) => string
): T[] {
  return [...items].sort((a, b) => {
    const la = String(getLokasi(a) || '').trim().toUpperCase() || '-';
    const lb = String(getLokasi(b) || '').trim().toUpperCase() || '-';
    const getRank = (lok: string) => {
      if (!lok || lok === '-' || lok === '--' || lok === 'KOSONG') return 99;
      const area = getAreaFromLokasi(lok);
      if (area === 'Perbaikan' || area === 'Anomali') return 90;
      return getPickingPriority(lok, area);
    };
    const pa = getRank(la);
    const pb = getRank(lb);
    if (pa !== pb) return pa - pb;
    if (la !== lb) return la.localeCompare(lb, undefined, { numeric: true, sensitivity: 'base' });
    return String(a.sku || '').localeCompare(String(b.sku || ''));
  });
}

export function generateManualPickingWaMessage(
  block: ManualPlannedCourierBlock,
  stockMap: Map<string, ManualSkuAvailabilityInfo>,
  invoicePicking?: string
): string {
  const itemsWithLoc = sortManualPickingItemsByLocation(
    block.pickingItems.map((it) => {
      const avail = stockMap.get(it.sku);
      return {
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size,
        qty_req: it.qty_req,
        lokasi: avail?.primaryLokasi || '-',
        whQty: avail?.warehouseTotalQty ?? 0,
        isKosong: (avail?.warehouseTotalQty ?? 0) < it.qty_req,
        storeStocks: avail?.storeStocks || [],
        orderSeqNos: it.orderSeqNos,
        alterNotes: it.alterNotes,
      };
    }),
    (it) => it.lokasi
  );

  return formatWaPickingBatchMessage({
    title: `PICKING MANUAL SHIPMENT · ${block.label.toUpperCase()}`,
    batchCode: block.batchNoSj,
    batchLabel: 'Batch',
    seqStart: block.seqStart,
    seqEnd: block.seqEnd,
    totalOrders: block.totalOrders,
    totalPickQty: block.totalPickQty,
    invoicePicking,
    items: itemsWithLoc,
    emptyMessage:
      '_Semua item pada batch ini dipenuhi dari Store Cabang (tidak ada pengambilan rak Gudang)._',
    resolveArea: getAreaFromLokasi,
  });
}

export interface EnsureManualBatchPickingResult {
  invoicePicking?: string;
  created: boolean;
  alreadyExists: boolean;
  skippedAlreadyHandledOrders: string[];
}

const inflightManualBatchPickingMap = new Map<string, Promise<EnsureManualBatchPickingResult>>();

/**
 * Guard Idempoten Ketat Pencegahan Kirim 2x ke Tugas Picking (App) untuk Manual Shipment & Alter:
 * 1. Deduplikasi in-flight per batchNoSj (anti double-click).
 * 2. Cek tabel picking_list berdasarkan batchNoSj ATAU picking_invoice yang tersimpan pada order.
 *    Jika baris SUDAH ada (status PENDING / SEDANG PICKING / SELESAI): JANGAN timpa atau kirim ulang — pakai invoice_picking yang ada!
 * 3. Jika belum ada task batch: cek task per-order lama (no_sj = no_pesanan).
 *    Yang masih PENDING (qty_picked = 0) dibersihkan sebelum membuat batch; yang sudah SEDANG PICKING / SELESAI dikecualikan agar tidak dobel.
 * 4. Pesanan berstatus batal/dikirim/selesai tidak akan dibuatkan tugas picking baru saat cetak ulang.
 */
export async function ensureManualBatchPickingTaskOnce(params: {
  batchNoSj: string;
  tujuan: string;
  orders: ManualShipmentOrder[];
  stockMap?: Map<string, ManualSkuAvailabilityInfo>;
  productCatalog?: ProductItem[];
  readOnlyLookup?: boolean;
}): Promise<EnsureManualBatchPickingResult> {
  const cleanBatchNoSj = String(params.batchNoSj || '').trim().toUpperCase();
  if (!cleanBatchNoSj) {
    return { created: false, alreadyExists: false, skippedAlreadyHandledOrders: [] };
  }

  const existingPromise = inflightManualBatchPickingMap.get(cleanBatchNoSj);
  if (existingPromise) {
    return existingPromise;
  }

  const runPromise = (async (): Promise<EnsureManualBatchPickingResult> => {
    // 1. Cek apakah tugas picking batch ini SUDAH terdaftar di picking_list Supabase
    const existingBatchRows = await supabaseFetch<
      Array<{ id: number; invoice_picking?: string; no_sj?: string; status?: string; qty_picked?: number }>
    >(
      'picking_list',
      'GET',
      null,
      `no_sj=ilike.${encodeURIComponent(cleanBatchNoSj)}&select=id,invoice_picking,no_sj,status,qty_picked&limit=250`
    );

    if (Array.isArray(existingBatchRows) && existingBatchRows.length > 0) {
      let existingInv =
        existingBatchRows
          .map((r) => String(r.invoice_picking || '').trim().toUpperCase())
          .find((inv) => inv.startsWith('WA')) || '';

      if (!existingInv) {
        const patched = await ensurePickingInvoiceForSjSupabase(cleanBatchNoSj, params.tujuan).catch(() => ({
          invoice_picking: '',
          created: false,
        }));
        if (patched.invoice_picking && patched.invoice_picking.startsWith('WA')) {
          existingInv = patched.invoice_picking;
        }
      }

      // Bersihkan sisa task single-order PENDING yang tidak terpakai (zero progress) agar tidak ada residu dobel
      await Promise.all(
        params.orders.map((ord) =>
          ord.no_pesanan ? removePendingAutoPickingTask(ord.no_pesanan).catch(() => false) : Promise.resolve(false)
        )
      );

      return {
        invoicePicking: existingInv || undefined,
        created: false,
        alreadyExists: true,
        skippedAlreadyHandledOrders: [],
      };
    }

    // 2. Safety net: cek berdasarkan saved picking_invoice (`WA...`) bila ada
    const savedInvs = Array.from(
      new Set(
        params.orders
          .map((o) => String(o.picking_invoice || '').trim().toUpperCase())
          .filter((inv) => inv.startsWith('WA'))
      )
    );
    if (savedInvs.length > 0) {
      const invClause = savedInvs.map((inv) => `"${inv.replace(/"/g, '""')}"`).join(',');
      const byInvRows = await supabaseFetch<
        Array<{ id: number; invoice_picking?: string; no_sj?: string; status?: string }>
      >(
        'picking_list',
        'GET',
        null,
        `invoice_picking=in.(${encodeURIComponent(invClause)})&select=id,invoice_picking,no_sj,status&limit=100`
      );
      if (Array.isArray(byInvRows) && byInvRows.length > 0) {
        const matchedInv =
          byInvRows.map((r) => String(r.invoice_picking || '').trim().toUpperCase()).find((v) => v.startsWith('WA')) ||
          savedInvs[0];
        return {
          invoicePicking: matchedInv,
          created: false,
          alreadyExists: true,
          skippedAlreadyHandledOrders: [],
        };
      }
    }

    if (params.readOnlyLookup) {
      return {
        invoicePicking: savedInvs[0],
        created: false,
        alreadyExists: false,
        skippedAlreadyHandledOrders: [],
      };
    }

    // 3. Cek legacy single-order tasks untuk pesanan dalam blok ini dalam 1 query ringan
    const orderNos = Array.from(
      new Set(
        params.orders
          .map((o) => String(o.no_pesanan || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );
    const skippedAlreadyHandledOrders: string[] = [];
    const pendingToRemoveOrderNos: string[] = [];
    let fallbackSingleInv: string | undefined;

    if (orderNos.length > 0) {
      const ordInClause = orderNos.map((n) => `"${n.replace(/"/g, '""')}"`).join(',');
      const singleRows = await supabaseFetch<
        Array<{ id: number; invoice_picking?: string; no_sj?: string; status?: string; qty_picked?: number }>
      >(
        'picking_list',
        'GET',
        null,
        `no_sj=in.(${encodeURIComponent(ordInClause)})&select=id,invoice_picking,no_sj,status,qty_picked&limit=250`
      );

      if (Array.isArray(singleRows) && singleRows.length > 0) {
        const bySingleSj = new Map<string, typeof singleRows>();
        for (const r of singleRows) {
          const sj = String(r.no_sj || '').trim().toUpperCase();
          if (!sj) continue;
          if (!bySingleSj.has(sj)) bySingleSj.set(sj, []);
          bySingleSj.get(sj)!.push(r);
        }

        for (const [sj, rows] of bySingleSj.entries()) {
          const hasProgress = rows.some((r) => {
            const st = String(r.status || '').trim().toUpperCase();
            return (Number(r.qty_picked) || 0) > 0 || st === 'SEDANG PICKING' || st === 'SELESAI';
          });
          if (hasProgress) {
            skippedAlreadyHandledOrders.push(sj);
            if (!fallbackSingleInv) {
              const foundInv = rows.map((r) => String(r.invoice_picking || '').trim().toUpperCase()).find((v) => v.startsWith('WA'));
              if (foundInv) fallbackSingleInv = foundInv;
            }
          } else {
            pendingToRemoveOrderNos.push(sj);
          }
        }
      }
    }

    if (pendingToRemoveOrderNos.length > 0) {
      await Promise.all(pendingToRemoveOrderNos.map((no) => removePendingAutoPickingTask(no).catch(() => false)));
    }

    // 4. Agregasi item Gudang/Marketplace HANYA dari pesanan aktif yang belum memiliki tugas picking aktif/selesai
    const skippedSet = new Set(skippedAlreadyHandledOrders);
    const eligibleOrders = params.orders.filter((ord) => {
      const st = String(ord.status || '').trim().toLowerCase();
      if (st === 'batal' || st === 'deleted' || st === 'dikirim' || st === 'selesai') return false;
      const ordNo = String(ord.no_pesanan || '').trim().toUpperCase();
      if (ordNo && skippedSet.has(ordNo)) return false;
      return true;
    });

    const itemMap = new Map<string, { sku: string; nama_produk: string; size: string; lokasi: string; qty_req: number }>();
    for (const ord of eligibleOrders) {
      for (const it of ord.items || []) {
        if (!isMarketplaceFulfillmentItem(it)) continue;
        const cleanSku = String(it.sku || '').trim().toUpperCase();
        if (!cleanSku) continue;
        const qty = Math.max(1, Number(it.qty) || 1);
        const master = lookupProductBySku(cleanSku, params.productCatalog || [], it.nama_produk, it.size);
        const officialName = master && master.found ? master.nama_produk : String(it.nama_produk || cleanSku);
        const officialSize = master && master.found && master.size ? master.size : String(it.size || '-');
        const avail = params.stockMap?.get(cleanSku);
        const resolvedLoc = avail?.primaryLokasi && avail.primaryLokasi !== '-'
          ? avail.primaryLokasi
          : String(it.lokasi || '').split('(')[0].trim() || '-';

        const prev = itemMap.get(cleanSku);
        if (prev) {
          prev.qty_req += qty;
          if ((prev.lokasi === '-' || !prev.lokasi) && resolvedLoc && resolvedLoc !== '-') {
            prev.lokasi = resolvedLoc;
          }
        } else {
          itemMap.set(cleanSku, {
            sku: cleanSku,
            nama_produk: officialName,
            size: officialSize || '-',
            lokasi: resolvedLoc || '-',
            qty_req: qty,
          });
        }
      }
    }

    const pickingPayload = sortManualPickingItemsByLocation(Array.from(itemMap.values()), (it) => it.lokasi);
    if (pickingPayload.length === 0) {
      return {
        invoicePicking: fallbackSingleInv,
        created: false,
        alreadyExists: skippedAlreadyHandledOrders.length > 0,
        skippedAlreadyHandledOrders,
      };
    }

    const appRes = await createPickingSuratJalanSupabase(cleanBatchNoSj, params.tujuan, pickingPayload);
    return {
      invoicePicking: appRes.invoice_picking,
      created: true,
      alreadyExists: false,
      skippedAlreadyHandledOrders,
    };
  })();

  inflightManualBatchPickingMap.set(cleanBatchNoSj, runPromise);
  try {
    return await runPromise;
  } finally {
    inflightManualBatchPickingMap.delete(cleanBatchNoSj);
  }
}

export async function commitManualBatchPicking(params: {
  blocks: ManualPlannedCourierBlock[];
  stockMap: Map<string, ManualSkuAvailabilityInfo>;
  actor: string;
  sendWaFonnte: boolean;
  waGroupTarget?: string;
  blokFWaGroupTarget?: string;
}): Promise<{
  updatedOrders: ManualShipmentOrder[];
  createdBatches: Array<{
    batchNoSj: string;
    courierGroup: ManualCourierGroup;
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
  const { blocks, stockMap, actor, sendWaFonnte, waGroupTarget, blokFWaGroupTarget } = params;
  const nowIso = new Date().toISOString();
  const createdBatches: Array<{
    batchNoSj: string;
    courierGroup: ManualCourierGroup;
    seqStart: number;
    seqEnd: number;
    invoicePicking?: string;
    alreadyExistedInApp?: boolean;
    waText: string;
    waSent: boolean;
    waError?: string;
    zone?: 'WAREHOUSE' | 'BLOK_F';
  }> = [];

  const updatedOrders: ManualShipmentOrder[] = [];

  // Reservasi Virtual Stok lintas-channel aktif (on-demand hanya untuk SKU di batch ini)
  const batchSkus = new Set<string>();
  for (const b of blocks) {
    for (const it of b.pickingItems) {
      if (it.sku) batchSkus.add(String(it.sku).trim().toUpperCase());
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

  for (const block of blocks) {
    let invoicePicking: string | undefined;
    let alreadyExistedInApp = false;
    const alloc = zoneAllocations.get(block.batchNoSj);
    const hasBlokFSplit = Boolean(alloc && alloc.blokFItems.length > 0);

    // WAJIB idempoten: buat atau pakai tugas picking Zona Warehouse di App Tugas Picking (picking_list)
    if (block.pickingItems.length > 0) {
      if (!hasBlokFSplit) {
        const ensureRes = await ensureManualBatchPickingTaskOnce({
          batchNoSj: block.batchNoSj,
          tujuan: `Manual Shipment - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
          orders: block.plannedOrders.map((p) => p.order),
          stockMap,
        });
        invoicePicking = ensureRes.invoicePicking;
        alreadyExistedInApp = ensureRes.alreadyExists;
      } else {
        // Jika ada pemisahan Zona Warehouse vs Blok F:
        // 1) Cek idempoten untuk batch Warehouse (<batchNoSj>)
        const whItems = alloc!.warehouseItems;
        if (whItems.length > 0) {
          const existingWh = await supabaseFetch<Array<{ id: number; invoice_picking?: string }>>(
            'picking_list',
            'GET',
            null,
            `select=id,invoice_picking&no_sj=eq.${encodeURIComponent(block.batchNoSj)}&limit=10`
          ).catch(() => []);
          if (Array.isArray(existingWh) && existingWh.length > 0) {
            invoicePicking = existingWh.find((r) => r.invoice_picking)?.invoice_picking;
            alreadyExistedInApp = true;
          } else {
            const whPayload = sortManualPickingItemsByLocation(
              whItems.map((it) => ({
                sku: it.sku,
                nama_produk: it.nama_produk,
                size: it.size || '-',
                lokasi: it.lokasi || '-',
                qty_req: it.qty_req,
              })),
              (it) => it.lokasi
            );
            const appRes = await createPickingSuratJalanSupabase(
              block.batchNoSj,
              `Manual Shipment - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
              whPayload
            );
            invoicePicking = appRes.invoice_picking;
          }
        }

        // 2) Buat tugas terpisah Zona Blok F (<batchNoSj>-BF) secara idempoten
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
          const bfPayload = sortManualPickingItemsByLocation(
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
            `[BLOK F] Manual Shipment - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
            bfPayload
          );
          bfInvoice = bfRes.invoice_picking;
        }
        if (!invoicePicking) invoicePicking = bfInvoice;

        const sortedBfWaItems = sortManualPickingItemsByLocation(
          alloc!.blokFItems.map((it) => ({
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
          (it) => it.lokasi
        );
        const bfWaText = formatWaPickingBatchMessage({
          title: `PICKING BLOK F · MANUAL SHIPMENT (${block.label.toUpperCase()})`,
          batchCode: bfSj,
          batchLabel: 'SJ Blok F',
          parentBatchCode: block.batchNoSj,
          seqStart: block.seqStart,
          seqEnd: block.seqEnd,
          totalOrders: block.totalOrders,
          invoicePicking: bfInvoice,
          items: sortedBfWaItems,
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

    const waText = generateManualPickingWaMessage(block, stockMap, invoicePicking);
    let waSent = false;
    let waError: string | undefined;

    if (sendWaFonnte && block.pickingItems.length > 0 && (!hasBlokFSplit || (alloc?.warehouseItems.length ?? 0) > 0)) {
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

    // Update setiap order di dalam blok ini secara paralel per chunk 5
    const chunkSize = 5;
    for (let i = 0; i < block.plannedOrders.length; i += chunkSize) {
      const chunk = block.plannedOrders.slice(i, i + chunkSize);
      const chunkUpdated = await Promise.all(
        chunk.map(async (entry) => {
          const ord = entry.order;
          const enrichedItems = (ord.items || []).map((it) => {
            if (!isMarketplaceFulfillmentItem(it)) return it;
            const avail = stockMap.get(String(it.sku || '').trim().toUpperCase());
            return avail && avail.primaryLokasi && avail.primaryLokasi !== '-'
              ? { ...it, lokasi: avail.primaryLokasi }
              : it;
          });

          const prevLogs = Array.isArray(ord.history_logs) ? ord.history_logs : [];
          const batchLog: ManualShipmentHistoryLog = {
            id: `log-batch-${Date.now()}-${entry.seqNo}`,
            timestamp: nowIso,
            actor: actor || 'Admin Gudang',
            action: 'edited',
            note: `Diproses dalam Batch ${block.batchNoSj} dengan No. Urut Harian #${entry.seqNo} (${entry.seqDate})${
              invoicePicking ? ` · Picking: ${invoicePicking}` : ''
            }${hasBlokFSplit ? ` (+ Blok F: ${getBlokFSjCode(block.batchNoSj)})` : ''}.`,
          };

          const isDone = isOrderDeliveryFulfilled(ord);
          const bothDone = Boolean(ord.is_label_printed); // picking menjadi true pada blok ini
          const flowStr = String(ord.alteration_repair_data?.status_flow || '').toLowerCase();
          const isFlowAktif = ['dalam_pengerjaan', 'selesai_qc', 'diterima_warehouse', 'siap_dikirim'].includes(flowStr);
          const nextStatus: ManualShipmentOrder['status'] =
            ord.status === 'batal'
              ? 'batal'
              : isDone
              ? 'dikirim'
              : bothDone || ord.status === 'diproses' || isFlowAktif
              ? 'diproses'
              : 'diterima';

          const nextOrder: ManualShipmentOrder = {
            ...ord,
            status: nextStatus,
            daily_seq_no: entry.seqNo,
            daily_seq_date: entry.seqDate,
            batch_id: block.batchNoSj,
            picking_invoice: invoicePicking || ord.picking_invoice || undefined,
            courier_group: block.courierGroup,
            is_picking_printed: true,
            tgl_cetak_picking: ord.tgl_cetak_picking || nowIso,
            items: enrichedItems,
            history_logs: [batchLog, ...prevLogs],
          };

          await editManualShipment(nextOrder);
          return nextOrder;
        })
      );
      updatedOrders.push(...chunkUpdated);
    }
  }

  invalidateManualShipmentsCache();
  return { updatedOrders, createdBatches };
}

async function fetchManualPickingRowsBySj(sjList: string[]): Promise<PickingListItem[]> {
  const expandedIds = expandBatchIdsWithBlokF(sjList);
  if (expandedIds.length === 0) return [];
  const pickingRows: PickingListItem[] = [];
  const CHUNK_SIZE = 35;
  for (let i = 0; i < expandedIds.length; i += CHUNK_SIZE) {
    const chunk = expandedIds.slice(i, i + CHUNK_SIZE);
    const inClause = chunk.map((s) => `"${s.replace(/"/g, '""')}"`).join(',');
    try {
      // HANYA kolom valid pada skema public.picking_list (menghindari HTTP 400 PostgREST)
      const rows = await supabaseFetch<PickingListItem[]>(
        'picking_list',
        'GET',
        null,
        `select=id,invoice_picking,no_sj,sku,nama_produk,qty_req,qty_picked,status,lokasi,picker_name&no_sj=in.(${encodeURIComponent(inClause)})&limit=1000`
      );
      if (Array.isArray(rows)) pickingRows.push(...rows);
    } catch (err) {
      console.warn('[ManualShipment] Gagal memuat status live Tugas Picking:', err);
    }
  }
  return pickingRows;
}

export async function fetchManualPickingProgress(
  orders: ManualShipmentOrder[]
): Promise<ManualPickingProgressResult> {
  const itemStatusMap = new Map<string, ManualItemPickingProgress>();
  const orderStatusMap = new Map<
    string,
    {
      status: 'picked' | 'picking' | 'waiting_blok_f' | 'short' | 'waiting' | 'store_only' | 'untracked';
      pickedQty: number;
      requiredQty: number;
      shortQty: number;
      invoicePicking?: string;
    }
  >();
  const batchMetaMap = new Map<
    string,
    { invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }
  >();
  const blokFBatchMetaMap = new Map<
    string,
    { invoicePicking: string; isCompleted: boolean; totalReq: number; totalPicked: number }
  >();
  const shortPickAlerts: Array<{
    order: ManualShipmentOrder;
    item: ManualShipmentItem;
    shortQty: number;
    batchNoSj: string;
    invoicePicking?: string;
  }> = [];

  const isManualOrderPackedOrShipped = (ord: ManualShipmentOrder): boolean =>
    Boolean(ord.is_packed || ord.packed_at) ||
    ord.status === 'dikirim' ||
    ord.status === 'selesai' ||
    String(ord.notes_paket || '').includes('[SERAH_KURIR:');

  // Kondisi 1 (Batch Freeze): >= 1 pesanan dalam batch sudah Packing/Menunggu Pickup/Dikirim/Selesai -> bekukan batch
  const frozenSjSet = new Set<string>();
  for (const ord of orders) {
    if (!isManualOrderPackedOrShipped(ord)) continue;
    if (ord.batch_id) frozenSjSet.add(getParentBatchSjCode(ord.batch_id));
    if (ord.no_pesanan) frozenSjSet.add(getParentBatchSjCode(ord.no_pesanan));
  }

  // Kumpulkan baik batch_id (MS-YYMMDD-B1-...) maupun no_pesanan yang belum beku & belum batal
  const sjCandidates = new Set<string>();
  for (const ord of orders) {
    if (isManualOrderPackedOrShipped(ord) || ord.status === 'batal') continue;
    const bKey = ord.batch_id ? getParentBatchSjCode(ord.batch_id) : '';
    const sKey = ord.no_pesanan ? getParentBatchSjCode(ord.no_pesanan) : '';
    if (bKey && frozenSjSet.has(bKey)) continue;
    if (sKey && frozenSjSet.has(sKey)) continue;
    if (ord.batch_id) sjCandidates.add(String(ord.batch_id).trim().toUpperCase());
    if (ord.no_pesanan) sjCandidates.add(String(ord.no_pesanan).trim().toUpperCase());
  }

  const cleanIds = Array.from(sjCandidates).filter(Boolean);
  if (cleanIds.length === 0) {
    return {
      itemStatusMap,
      orderStatusMap,
      batchMetaMap,
      blokFBatchMetaMap,
      shortPickAlerts,
      overPickAlerts: [],
      wrongSkuAlerts: [],
    };
  }

  let pickingRows = await fetchManualPickingRowsBySj(cleanIds);
  if (pickingRows.length === 0) {
    return {
      itemStatusMap,
      orderStatusMap,
      batchMetaMap,
      blokFBatchMetaMap,
      shortPickAlerts,
      overPickAlerts: [],
      wrongSkuAlerts: [],
    };
  }

  // Audit log_produk (#OUT invoice) — deteksi Over Pick, Wrong SKU, dan rekonsiliasi scan WA yang belum tersinkron
  let audit = await fetchPickingLogAuditForPickingRows(pickingRows).catch(() => ({
    overPickAlerts: [] as OverPickAlertEntry[],
    wrongSkuAlerts: [] as WrongSkuAlertEntry[],
    unreconciledInvoices: [] as string[],
  }));

  if (audit.unreconciledInvoices.length > 0) {
    try {
      await reconcilePendingPickingWithWaLogs(pickingRows);
      pickingRows = await fetchManualPickingRowsBySj(cleanIds);
      audit = await fetchPickingLogAuditForPickingRows(pickingRows).catch(() => audit);
    } catch {
      // Tetap lanjut dengan data aktual
    }
  }

  // Pisahkan baris berdasarkan parent SJ (menggabungkan <sj> dan <sj>-BF)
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
    const totalReq = allRows.reduce((s, r) => s + (Number(r.qty_req) || 0), 0);
    const totalPicked = allRows.reduce((s, r) => s + (Number(r.qty_picked) || 0), 0);

    batchMetaMap.set(parentSj, {
      invoicePicking: whInvoice || bfInvoice,
      isCompleted: allCompleted,
      totalReq,
      totalPicked,
    });

    if (bfRows.length > 0) {
      blokFBatchMetaMap.set(parentSj, {
        invoicePicking: bfInvoice,
        isCompleted: bfCompleted,
        totalReq: bfRows.reduce((s, r) => s + (Number(r.qty_req) || 0), 0),
        totalPicked: bfRows.reduce((s, r) => s + (Number(r.qty_picked) || 0), 0),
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

  const isManualOrderFulfilled = (ord: ManualShipmentOrder): boolean =>
    isManualOrderPackedOrShipped(ord);

  const activeUnfulfilledSjSet = new Set<string>();
  for (const ord of orders) {
    if (isManualOrderFulfilled(ord) || ord.status === 'batal') continue;
    const bKey = ord.batch_id ? getParentBatchSjCode(ord.batch_id) : '';
    const sKey = ord.no_pesanan ? getParentBatchSjCode(ord.no_pesanan) : '';
    if (bKey && !frozenSjSet.has(bKey)) activeUnfulfilledSjSet.add(bKey);
    if (sKey && !frozenSjSet.has(sKey)) activeUnfulfilledSjSet.add(sKey);
  }

  const sortedOrders = [...orders].sort((a, b) => {
    const fa = isManualOrderFulfilled(a) ? 0 : 1;
    const fb = isManualOrderFulfilled(b) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    const sa = a.daily_seq_no ?? Number.MAX_SAFE_INTEGER;
    const sb = b.daily_seq_no ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    return String(a.no_pesanan || '').localeCompare(String(b.no_pesanan || ''));
  });

  for (const order of sortedOrders) {
    const isOrderFulfilled = isManualOrderFulfilled(order);
    const isOrderCancelled = order.status === 'batal';
    const orderKey = String(order.no_pesanan || order.id || '').trim();
    const batchSj = getParentBatchSjCode(String(order.batch_id || '').trim().toUpperCase());
    const singleSj = getParentBatchSjCode(String(order.no_pesanan || '').trim().toUpperCase());
    const activeSj =
      batchSj && allRowsByParent.has(batchSj)
        ? batchSj
        : singleSj && allRowsByParent.has(singleSj)
        ? singleSj
        : '';

    const isBatchFrozen = Boolean((batchSj && frozenSjSet.has(batchSj)) || (singleSj && frozenSjSet.has(singleSj)));

    let orderReqTotal = 0;
    let orderPickedTotal = 0;
    let orderShortTotal = 0;
    let hasWaitingBlokF = false;
    let hasWarehouseItem = false;
    let hasTrackedWarehouseItem = false;
    let orderInvoicePicking: string | undefined;

    (order.items || []).forEach((item, idx) => {
      const itemMapKey = `${orderKey}::${idx}::${item.sku}`;
      const qty = Math.max(1, Number(item.qty) || 1);

      if (!isMarketplaceFulfillmentItem(item)) {
        itemStatusMap.set(itemMapKey, {
          status: 'store',
          pickedQty: 0,
          requiredQty: qty,
          shortQty: 0,
        });
        return;
      }

      hasWarehouseItem = true;
      orderReqTotal += qty;

      const sku = String(item.sku || '').trim().toUpperCase();
      const pool = activeSj ? remainingBySjSku.get(`${activeSj}::${sku}`) : undefined;

      // Auto-Picked & Freeze hambatan bila pesanan sudah Packing/Pickup/Dikirim/Selesai ATAU batch-nya sudah beku (Kondisi 1)
      if (isOrderFulfilled || (isBatchFrozen && !isOrderCancelled)) {
        hasTrackedWarehouseItem = true;
        if (pool) {
          if (pool.invoicePicking) orderInvoicePicking = pool.invoicePicking;
          if (pool.remainingPicked > 0) {
            const consumed = Math.min(qty, pool.remainingPicked);
            pool.remainingPicked = Math.max(0, pool.remainingPicked - consumed);
          }
        }
        orderPickedTotal += qty;
        itemStatusMap.set(itemMapKey, {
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

      if (isOrderCancelled || !activeSj || !pool) {
        itemStatusMap.set(itemMapKey, {
          status: 'untracked',
          pickedQty: 0,
          requiredQty: qty,
          shortQty: 0,
        });
        return;
      }

      hasTrackedWarehouseItem = true;
      if (pool.invoicePicking) orderInvoicePicking = pool.invoicePicking;

      const allocated = Math.min(qty, Math.max(0, pool.remainingPicked));
      pool.remainingPicked = Math.max(0, pool.remainingPicked - allocated);
      const allZonesDone = Boolean(batchMetaMap.get(activeSj)?.isCompleted) || pool.allZonesCompleted;
      const waitingBf = pool.hasBlokFRows && !pool.blokFCompleted && pool.warehouseCompleted;

      orderPickedTotal += allocated;

      if (allocated >= qty) {
        itemStatusMap.set(itemMapKey, {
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
        itemStatusMap.set(itemMapKey, {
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
        itemStatusMap.set(itemMapKey, {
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
          order,
          item,
          shortQty,
          batchNoSj: activeSj,
          invoicePicking: pool.invoicePicking || pool.blokFInvoicePicking || undefined,
        });
      } else {
        itemStatusMap.set(itemMapKey, {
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
      if (!hasWarehouseItem) {
        orderStatusMap.set(orderKey, {
          status: 'store_only',
          pickedQty: 0,
          requiredQty: 0,
          shortQty: 0,
        });
      } else if (!hasTrackedWarehouseItem) {
        orderStatusMap.set(orderKey, {
          status: 'untracked',
          pickedQty: 0,
          requiredQty: orderReqTotal,
          shortQty: 0,
        });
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
    shortPickAlerts.length > 0 ||
    activeOverPickAlerts.length > 0 ||
    activeWrongSkuAlerts.length > 0;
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


