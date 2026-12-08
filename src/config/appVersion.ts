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
  "version": "v2.70.2",
  "versionCode": 902,
  "buildDate": "8 Desember 2026",
  "buildHash": "wms-261208-v902-2034",
  "releaseTitle": "WMS v2.70.2 — Hotfix Anti-Lag & Anti-Crash Sinkronisasi Delta",
  "releaseNotes": [
    "Hentikan pembacaan 30.000 produk IndexedDB setiap tick sinkronisasi (ganti count 0,2ms)",
    "Hentikan global STOCK_RESET storm saat Putaway/Relokasi & hapus rewrite 7.000 baris duplikat",
    "Coalesce burst scan WA 3 detik + React startTransition agar UI tetap 60fps"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.70.1",
    "versionCode": 901,
    "buildDate": "8 Desember 2026",
    "buildHash": "wms-261208-v901-1819",
    "releaseTitle": "WMS v2.70.1 — Perbaikan Scan Packing Resi Kosong & Guard Scan Manual",
    "releaseNotes": [
      "Tautkan resi otomatis 1-langkah via scan No. Pesanan di layar Packing",
      "Otomatis alihkan ke Scan Pesanan jika resi di Scan Manual sudah terdaftar",
      "Auto-kembali ke Scan Pesanan seusai simpan Scan Manual + dukungan kanal Lazada"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.70.0",
    "versionCode": 900,
    "buildDate": "8 Desember 2026",
    "buildHash": "wms-261208-v900-1152",
    "releaseTitle": "WMS v2.70.0 — Auto-Sync Delta Stok & Update Database Hemat Egress",
    "releaseNotes": [
      "Perbaikan rak kosong basi di Kapasitas & Denah 3D via Unified Delta Store",
      "Update Database Master kini memakai Delta Diff Upsert (hemat hingga 95% egress)",
      "Catch-up otomatis saat reconnect, pindah tab, & indikator auto-sync"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.69.3",
    "versionCode": 893,
    "buildDate": "8 Desember 2026",
    "buildHash": "wms-261208-v893-0925",
    "releaseTitle": "WMS v2.69.3 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Memisahkan kolom Ekspedisi dari No. Pesanan & Resi pada Lembar Ceklis Admin A4 (Shopee, TikTok, Website, WooCommerce, IG Live)",
      "Menambahkan warna font berbeda untuk setiap ekspedisi (Instan, Same Day, JNE, SPX, J&T, SiCepat, AnterAja, dan ekspedisi lainnya)",
      "Menambahkan jeda 1 baris tipis pemisah antar No. Pesanan agar mudah dicek",
      "Memperbaiki margin halaman A4 (10mm 8mm) dan mengulang judul + header tabel otomatis di setiap halaman cetak"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.69.2",
    "versionCode": 892,
    "buildDate": "7 Desember 2026",
    "buildHash": "wms-261207-v892-2041",
    "releaseTitle": "WMS v2.69.2 — Pembaruan Layout Cetak Lembar Ceklis A4 (Kolom Ekspedisi Berwarna, Jeda Pesanan & Header Berulang)",
    "releaseNotes": [
      "Memisahkan kolom Ekspedisi dari No. Pesanan & Resi pada Lembar Ceklis Admin A4 (Shopee, TikTok, Website, WooCommerce, IG Live)",
      "Menambahkan warna font berbeda untuk setiap ekspedisi (Instan, Same Day, JNE, SPX, J&T, SiCepat, AnterAja, dan ekspedisi lainnya)",
      "Menambahkan jeda 1 baris tipis pemisah antar No. Pesanan agar mudah dicek",
      "Memperbaiki margin halaman A4 (10mm 8mm) dan mengulang judul + header tabel otomatis di setiap halaman cetak"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.69.1",
    "versionCode": 891,
    "buildDate": "7 Desember 2026",
    "buildHash": "wms-261207-v891-1826",
    "releaseTitle": "WMS v2.69.1 — Perbaikan Stok Store Tidak Muncul di Lembar Ceklis A4 & Stale Delta Cache",
    "releaseNotes": [
      "Memperbaiki bug stok Store tidak muncul saat Cetak Lembar Ceklis A4 / SJ Picking / tabel ketika SKU belum di stockMap (fallback 0-egress ke Master Produk)",
      "Memperbaiki prioritas baca dealpos_channels atas cache b yang stale dan melengkapi merge b & d di syncSmartLowEgressCache()",
      "Menambahkan pembacaan flat dealpos_channels untuk Store non-prioritas sambil tetap memblokir Tag Price TP"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.69.0",
    "versionCode": 890,
    "buildDate": "7 Desember 2026",
    "buildHash": "wms-261207-v890-1301",
    "releaseTitle": "WMS v2.69.0 — Rekap Laporan Cut-Off Harian Pesanan Diproses (PDF & Excel)",
    "releaseNotes": [
      "Rekap Cut-Off Harian PDF & Excel untuk pesanan yang sudah berpindah dari Siap Diproses (tanpa kolom lokasi picking)",
      "Mendukung 5 kanal lengkap: Shopee, TikTok & Tokopedia, Website, WooCommerce, dan Lazada (satuan maupun gabungan Semua Kanal)",
      "Akses cepat di header Pesanan Saya & menu Utilitas tab Marketplace dengan query on-demand hemat egress & isolasi role non-Store"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.68.1",
    "versionCode": 881,
    "buildDate": "7 Desember 2026",
    "buildHash": "wms-261207-v881-1224",
    "releaseTitle": "WMS v2.68.1 — Picking WA Grup Marketplace & Blok F + Perbaikan Stok Store Kosong",
    "releaseNotes": [
      "Grup WA khusus Picking Online (120363430508883535@g.us) & Blok F (6289651864089-1537358005@g.us)",
      "Anti false-positive Fonnte HTTP 200 status:false, Test Kirim & Kirim Ulang WA, serta whitelist Grup Blok F di GAS Webhook",
      "Perbaikan bug stok Store (BTS/CPJ/MKG) sempat hilang di user lain saat katalog terlambat termuat / pesanan baru masuk via Smart Sync (0 byte egress tambahan)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.68.0",
    "versionCode": 880,
    "buildDate": "7 Desember 2026",
    "buildHash": "wms-261207-v880-0923",
    "releaseTitle": "WMS v2.68.0 — Store Pull Wording v2, Tabel Multi-Filter & Scan Foto Pengiriman, dan Scan Packing Manual",
    "releaseNotes": [
      "Pembaruan wording tarik store (shortage-only, Instan Urgent/Same Day Medium), tabel kolom terpisah + multi-filter/sort di Penerimaan, Riwayat SJ, & Pengiriman Store, fitur Scan Foto Dokumen Pengiriman, serta mode Scan Manual di Stasiun Packing."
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
