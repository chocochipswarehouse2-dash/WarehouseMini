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
  "version": "v2.92.3",
  "versionCode": 1123,
  "buildDate": "22 Desember 2026",
  "buildHash": "wms-261222-v1123-1209",
  "releaseTitle": "WMS v2.92.3 — Pembaruan Sistem & Optimasi Operasional",
  "releaseNotes": [
    "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
    "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
    "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.92.2",
    "versionCode": 1122,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1122-1105",
    "releaseTitle": "WMS v2.92.2 — Komparasi YoY Harian di Tren Pesanan & Sembunyikan Banner Arsip",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.1",
    "versionCode": 1121,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1121-1057",
    "releaseTitle": "WMS v2.92.1 — Auto-Sync Packing Scan Manual & Await Transisi Menunggu Pickup/Drop",
    "releaseNotes": [
      "Otomatis mencocokkan kanal asli saat petugas memindai No. Pesanan/Resi aktif lewat mode Scan Manual sehingga status tetap berpindah ke Menunggu Pickup/Drop",
      "Mengubah seluruh update status packing (online_orders, manual_shipment, retur_barang) menjadi await agar tidak gagal diam-diam saat tab ditutup cepat"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.0",
    "versionCode": 1120,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1120-1044",
    "releaseTitle": "WMS v2.92.0 — Retur Barang Menunggu Pickup/Drop & Auto-Selesai Serah Terima",
    "releaseNotes": [
      "Menambahkan tahap & tab Menunggu Pickup/Drop pada Retur Barang ketika Scan Packing Universal berstatus sesuai (tanpa migrasi SQL, disimpan di history_logs)",
      "Scan Serah Terima Kurir pada paket Retur Barang kini otomatis mengubah status ke Selesai (Selesai (Kurir) bila belum ber-resi manual) serta tersinkron ke tab Semua Pesanan"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.91.4",
    "versionCode": 1114,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1114-1008",
    "releaseTitle": "WMS v2.91.4 — Tombol Copas / CSV & Auto-Paste Display Gantung/Stock",
    "releaseNotes": [
      "Menambahkan tombol Copas / CSV tepat di samping input tambah Display Gantung/Stock yang langsung mengarah ke studio & jenis display aktif",
      "Menambahkan auto-paste multi-baris/tab pada input tambah serta memastikan modal tambah massal memakai shrink-0 dan min-h-0"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.91.3",
    "versionCode": 1113,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1113-2147",
    "releaseTitle": "WMS v2.91.3 — Singkatan Kode Store PNK & Setup Alias DealPOS",
    "releaseNotes": [
      "Memetakan PANAKKUKANG_MALL_MAKASSAR menjadi kode singkat PNK (Panakkukang Mall Makassar) di seluruh modul Fulfilment, Tarik Store, dan Diagnosa Hambatan",
      "Menambahkan pengaturan Singkatan Kode Store/Bazaar di Pengaturan Fulfilment > Prioritas Store & WA serta mencegah badge lokasi panjang menembus kolom Aksi"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.91.2",
    "versionCode": 1112,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1112-1959",
    "releaseTitle": "WMS v2.91.2 — Opsi Semua Produk & Auto-Validasi Simpan Promo Freegift",
    "releaseNotes": [
      "Menambahkan pilihan eksplisit Semua Produk vs Produk Tertentu Saja pada aturan Promo Freegift Website & WooCommerce",
      "Memperbaiki kasus simpan promo kosong (promoFreegiftRules: []) dengan auto-validasi & auto-commit form promo yang masih terbuka saat tombol Simpan Pengaturan diklik"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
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
  },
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
