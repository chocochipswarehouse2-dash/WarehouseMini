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
  "version": "v2.83.3",
  "versionCode": 1033,
  "buildDate": "17 Desember 2026",
  "buildHash": "wms-261217-v1033-0759",
  "releaseTitle": "WMS v2.83.3 — Tampak Rak Kubus Baju 3D, Filter Kepadatan & Panel Pratinjau Sekat",
  "releaseNotes": [
    "Perbarui Tampak Rak dengan bingkai unit bernuansa indigo, kubus sekat lebih lega berisi tumpukan lipatan baju 3D beraksen lipatan putih, filter kepadatan spasial (Semua / >=75% / <50% / Kosong dengan efek redup non-target), pratinjau kubus isi pada kartu Koli/Box, serta panel pratinjau cepat SKU + swatch warna saat klik sekat atau Koli."
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.83.2",
    "versionCode": 1032,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1032-2246",
    "releaseTitle": "WMS v2.83.2 — Lipatan Baju Warna Produk Aktual & Papan Rak Hangat di Tampak Rak",
    "releaseNotes": [
      "Perkaya visual Tampak Rak v2.83.1 tanpa merombak tema WMS: kompartemen rak kini memakai papan kayu tipis dengan garis indikator kapasitas, tumpukan lipatan baju 3D bertingkat sesuai warna produk aktual dari stok (dengan toggle Warna Produk / Warna Status), serta aksen tape kraft halus & pratinjau warna isi pada kartu Koli/Box."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.83.1",
    "versionCode": 1031,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1031-2226",
    "releaseTitle": "WMS v2.83.1 — Perapian Visual Tampak Rak & Kartu Koli/Box Sesuai Tema WMS",
    "releaseNotes": [
      "Desain ulang visual Tampak Rak agar menyatu dengan tema WMS (rangka rak arsitektural halus, tumpukan baju minimalis bersih tanpa clipart kartun, grid 3-4 unit proporsional, dek Koli Atas ringkas, dan kartu Koli/Box serasi dengan Grid Kapasitas)."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.83.0",
    "versionCode": 1030,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1030-2121",
    "releaseTitle": "WMS v2.83.0 — Tampak Rak Bertingkat, Pemetaan Koli Atas & Wadah Koli/Box",
    "releaseNotes": [
      "Tambah visualisasi Tampak Rak (3/4 sekat, 4 susun atas-bawah + animasi tumpukan baju), pemetaan Koli atas per unit rak & koli semantik hibrid (KA/KF/KG + R/V/Z), tipe wadah Koli/Box untuk Perbaikan (Koli CC/DF), dan prioritas replenish dari Koli di atas rak."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.82.2",
    "versionCode": 1022,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1022-2117",
    "releaseTitle": "WMS v2.82.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Nonaktifkan tombol dan aksi update resi manual untuk pesanan Shopee dan TikTok di Tab Semua Pesanan",
      "Pertahankan update resi langsung untuk Manual/Alter, Retur Barang, Website, WooCommerce, dan IG Live"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.82.1",
    "versionCode": 1021,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1021-1945",
    "releaseTitle": "WMS v2.82.1 — Batasi Update Resi Manual Tab Semua Pesanan",
    "releaseNotes": [
      "Nonaktifkan tombol dan aksi update resi manual untuk pesanan Shopee dan TikTok di Tab Semua Pesanan",
      "Pertahankan update resi langsung untuk Manual/Alter, Retur Barang, Website, WooCommerce, dan IG Live"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.82.0",
    "versionCode": 1020,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1020-1910",
    "releaseTitle": "WMS v2.82.0 — Tab Gabungan Semua Pesanan Lintas Kanal & Update Resi",
    "releaseNotes": [
      "Tambah tab Semua Pesanan sebagai default Halaman Pesanan untuk akun non-Store berizin multi-kanal",
      "Gabungkan Manual, Alter, Shopee, TikTok, Website, WooCommerce, IG Live, & Retur Barang dengan filter fase & update resi langsung",
      "Blokir mutlak tab gabungan bagi akun Store agar isolasi data dan izin tetap terjaga"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.81.0",
    "versionCode": 1010,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1010-1720",
    "releaseTitle": "WMS v2.81.0 — Rekomendasi Replenish Rak Kosong Terpilih dari Koli",
    "releaseNotes": [
      "Tambah pilihan rak kosong/longgar (1 rak atau Pilih Banyak) untuk meminta rekomendasi isi barang dari Koli",
      "Prioritas otomatis produk kosong & stok tipis di rak utama serta pengelompokan serian ukuran",
      "Dukungan eksekusi ke Tugas Putaway maupun Daftar Tugas Picker (WA / SJ A4)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.80.8",
    "versionCode": 1008,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1008-1609",
    "releaseTitle": "WMS v2.80.8 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Sembunyikan secara default baris Display LIVE yang berada di luar batas warna agar tabel bersih dan tidak rancu",
      "Selaraskan hitungan studio dan header bagian (available/total dan N kurang) agar hanya menghitung produk di dalam batas warna aktif",
      "Tambahkan tombol pill opsional di header untuk menampilkan atau menyembunyikan variasi warna yang tersembunyi"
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
