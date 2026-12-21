/**
 * App Version & Release Configuration
 * Single Source of Truth for WMS Application Version
 * Auto-managed by tools/bump_version.cjs
 */

export interface VersionInfo {
  version: string;
  versionCode: number;
  buildDate: string;
  buildHash: string;
  releaseTitle: string;
  releaseNotes: string[];
  minSupportedVersion?: string;
}

export const CURRENT_APP_VERSION_INFO: VersionInfo = {
  "version": "v2.91.1",
  "versionCode": 1111,
  "buildDate": "21 Desember 2026",
  "buildHash": "wms-261221-v1111-1953",
  "releaseTitle": "WMS v2.91.1 — Copas Massal & Impor CSV/Excel Promo Freegift",
  "releaseNotes": [
    "Menambahkan tombol Copas Massal, Impor CSV/Excel (.csv/.xlsx/.xls/.txt/.tsv), Hapus Semua, dan tempel langsung multi-baris pada kedua daftar Promo Freegift (Produk Syarat & SKU Freegift)",
    "Mendukung deteksi kolom otomatis, penghapusan header, ekspansi nama produk eksak ke seluruh SKU size-nya, dan laporan SKU belum terdaftar di Master Produk (0 byte egress)"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.91.0",
    "versionCode": 1110,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1110-1942",
    "releaseTitle": "WMS v2.91.0 — Promo Freegift Otomatis Khusus Website & WooCommerce",
    "releaseNotes": [
      "Menambahkan pengaturan Promo Freegift (khusus Website & WooCommerce) lengkap dengan tanggal mulai/berakhir WIB, minimal beli produk syarat saja (sebelum ongkir), toggle kelipatan, daftar produk syarat (+ Semua Size), dan urutan prioritas SKU freegift",
      "Saat impor pesanan baru, sistem membaca stok gudang fisik live (Priority 1-3 dikurangi reservasi aktif), memilih 1 SKU freegift tersedia dari urutan teratas, menyuntikkan item [HADIAH] wajib picking & wajib scan packing, serta memberi peringatan bila stok freegift habis/kurang di preview impor"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.90.4",
    "versionCode": 1104,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1104-1909",
    "releaseTitle": "WMS v2.90.4 — Perapihan Modal & Fix Tab Bar Pengaturan Fulfilment Online",
    "releaseNotes": [
      "Memperbaiki bar tab modal Pengaturan Fulfilment Online yang terpotong garis aktif dengan menambahkan shrink-0 dan min-h-0",
      "Merapikan header, badge urutan store, tinggi & fokus input/select/tombol seragam, serta perataan grid form multi-kolom (items-end)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.90.3",
    "versionCode": 1103,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1103-1745",
    "releaseTitle": "WMS v2.90.3 — Urutan Kolom Kategori | Nama Produk | Size di Inventory",
    "releaseNotes": [
      "Menukar urutan kolom tabel Desktop Inventory menjadi Kategori",
      "Nama Produk",
      "Size",
      "SKU agar selaras dengan ekspor CSV dan DealPOS",
      "Melebarkan kolom Kategori (13%) dengan tampilan 2 baris (line-clamp-2) dan tooltip penuh saat hover agar nama kategori panjang terbaca jelas"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.90.2",
    "versionCode": 1102,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1102-1338",
    "releaseTitle": "WMS v2.90.2 — Audit & Fix Filter Blok F vs Rak F Warehouse 2",
    "releaseNotes": [
      "Memisahkan chip Blok F (STUDIO/SHOPEE/TIKTOK/IGLIVE, 3 rak) dari Rak F Warehouse 2 (F001-F044, 41 rak) — chip F kini tampil mandiri di samping G/H",
      "Teks BLOK F pada input lokasi dipetakan ke __BLOK_F__ agar tidak terpecah menjadi Rak F",
      "Zona rentang bernomor multi-huruf (KF/KG/KH/dst.) wajib alphaNumericPrefix, PERBAIKAN strict tanpa typo CCC006, static list exact match, dan hapus .includes() mentah (HOPE/IK/CC aman)",
      "Audit live 577 lokasi & 19 chip lulus 100% tanpa tumpang tindih (Failed: 0)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.90.1",
    "versionCode": 1101,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1101-1246",
    "releaseTitle": "WMS v2.90.1 — Serian Utuh Replenish, Fix Search Inventory & Anti-Lag",
    "releaseNotes": [
      "Replenish antar gudang kini mengelompokkan per baseModel (XS->XXL) agar serian size tidak terpotong di tengah model (0 serian pecah di Top-80, Anmei Top & Viorica Top Blue 4/4 utuh) plus pilihan ~80 / ~150 / Semua SKU",
      "Perbaikan bug pencarian Inventory (hope top tidak lagi mencocokkan lokasi S[HOPE]E) via pencocokan field terstruktur tanpa label grup komparasi",
      "Optimasi anti-lag ketik InventoryView: pre-sort sekali per opsi urut, skipRowSpanRecalc saat filter linear, debounce 120ms, dan React.memo(InventoryList)",
      "Update rule permanen GEMINI.md dan skill wms-inventory-area-location-comparison & wms-performance-anti-freeze"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.90.0",
    "versionCode": 1100,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1100-1018",
    "releaseTitle": "WMS v2.90.0 — Kategori Tunggal WH 1/2, Fallback SALE/SPECIAL & Slow Moving Dinamis",
    "releaseNotes": [
      "Aturan tunggal WH 1 (A/B/C/D/E) & WH 2 (H/G/F/I) untuk Putaway, Refill Koli, Isi Rak Kosong, Replenish/Tarik WH 1<->2, Overload & SKU Terpencar",
      "SALE/SPECIAL CONDITIONS diprioritaskan D -> E -> I (aktif) -> Koli WH 2, dan di/ke WH 2 langsung ke Koli WH 2 aktif",
      "ONE SET/SET/JUMPSUIT dicek sebelum BOTTOM agar CLOTHING/ONE SET/SKIRT masuk A/H",
      "Slow Moving dinamis 14/30/60 hari (default 60 hari, gabungan Online+Store dari Supabase C 0 egress DB utama, kecualikan produk baru ytd=0) dapat diubah sewaktu-waktu dari Setup & ketiga modal rekomendasi",
      "Fix hidrasi cloud fetchRackCapacityConfig untuk rackUnits, slowMovingWindowDays, & pickingStrategies"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.89.1",
    "versionCode": 1091,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1091-0951",
    "releaseTitle": "WMS v2.89.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Replenish & Tarik 4 mode: WH 2 ke WH 1 (RPL-), Koli ke WH 2 F-J (RP2-), WH 1 ke WH 2 (TRK-), dan WH 2 ke Koli (TK2-) lengkap Tugas Picking & SJ A4 QR #OUT",
      "Setup lokasi mendukung Tag Rak Utama (isMainRack), peran Koli Aktif (R/V/Z/X), Koli Atas (K+Prefix), Koli Perbaikan (CC/DF/PMK/TRANSIT) & preset 1-klik aman",
      "Status Aktif/Non-Aktif penuh zona (I/J) maupun rentang parsial (mis. F025-F048): lokasi kosong disembunyikan total, yang masih berstok tetap tampil berbadge NON-AKTIF"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.89.0",
    "versionCode": 1090,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1090-0926",
    "releaseTitle": "WMS v2.89.0 — Replenish Koli->WH 2, Tag Rak Utama, Peran Koli & Lokasi Non-Aktif",
    "releaseNotes": [
      "Replenish & Tarik 4 mode: WH 2 ke WH 1 (RPL-), Koli ke WH 2 F-J (RP2-), WH 1 ke WH 2 (TRK-), dan WH 2 ke Koli (TK2-) lengkap Tugas Picking & SJ A4 QR #OUT",
      "Setup lokasi mendukung Tag Rak Utama (isMainRack), peran Koli Aktif (R/V/Z/X), Koli Atas (K+Prefix), Koli Perbaikan (CC/DF/PMK/TRANSIT) & preset 1-klik aman",
      "Status Aktif/Non-Aktif penuh zona (I/J) maupun rentang parsial (mis. F025-F048): lokasi kosong disembunyikan total, yang masih berstok tetap tampil berbadge NON-AKTIF"
    ],
    "minSupportedVersion": "v2.0.0"
  }
];

export const CURRENT_APP_VERSION = CURRENT_APP_VERSION_INFO.version;

/**
 * Compare two semver-like strings (e.g. 'v2.5.1' vs 'v2.5.2')
 * Returns:
 *   1 if v1 > v2
 *  -1 if v1 < v2
 *   0 if v1 === v2
 */
export function compareVersions(v1: string, v2: string): number {
  const clean = (v: string) => v.replace(/^v/i, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
  const p1 = clean(v1);
  const p2 = clean(v2);

  const len = Math.max(p1.length, p2.length);
  for (let i = 0; i < len; i++) {
    const num1 = p1[i] || 0;
    const num2 = p2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}

export function isNewerVersion(
  serverVersion: string,
  clientVersion: string = CURRENT_APP_VERSION,
  serverBuildHash?: string,
  clientBuildHash: string = CURRENT_APP_VERSION_INFO.buildHash
): boolean {
  if (!serverVersion) return false;
  const cmp = compareVersions(serverVersion, clientVersion);
  if (cmp > 0) return true;
  if (cmp === 0 && serverBuildHash && clientBuildHash && serverBuildHash !== clientBuildHash) {
    return true;
  }
  return false;
}
