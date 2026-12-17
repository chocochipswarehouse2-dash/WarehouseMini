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
  "version": "v2.84.2",
  "versionCode": 1042,
  "buildDate": "17 Desember 2026",
  "buildHash": "wms-261217-v1042-1432",
  "releaseTitle": "WMS v2.84.2 — Dipesan Semua Lokasi Perbaikan & Split Cetak Picking A4 per Gedung",
  "releaseNotes": [
    "Tampilkan status Dipesan + Lepas Kunci untuk order manual pada lokasi DF/CC/PMK/SORTIR",
    "Perjelas pemisahan Staging OFFLINE (Refill Store/Bazaar) vs ONLINE (Marketplace) dari Keranjang Inventory",
    "Sambungkan Split Tugas Picking per Gedung ke pengiriman tugas & cetak SJ Picking A4 terpisah per gedung"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.84.1",
    "versionCode": 1041,
    "buildDate": "17 Desember 2026",
    "buildHash": "wms-261217-v1041-1422",
    "releaseTitle": "WMS v2.84.1 — Atomic Hard Lock Picking Multi-Jalur & Perapian Chip Staging",
    "releaseNotes": [
      "Tambah SQL RPC Atomic Hard Lock (pg_advisory_xact_lock) dengan fallback otomatis Level 1 untuk semua 4 jalur picking (Online, SJ Store, Peminjaman, Manual/Retur)",
      "Rapikan label chip blok lokasi Staging di Inventory agar tidak terpotong"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.84.0",
    "versionCode": 1040,
    "buildDate": "17 Desember 2026",
    "buildHash": "wms-261217-v1040-1253",
    "releaseTitle": "WMS v2.84.0 — Prioritas Picking Multi-Gedung, Tabel Inventory ATP Per-Lokasi & Staging ONLINE/OFFLINE",
    "releaseNotes": [
      "Tambah matriks prioritas picking per gedung & jalur (OnProgress P1 per gedung, urutan rak A-Z, opsi split per gedung)",
      "Perbarui tabel Inventory menjadi per-lokasi dengan 4 kolom produk terpisah + Fisik/Dipesan/Tersedia & Lepas Kunci",
      "Tambah Area Staging (ONLINE/OFFLINE, Jangan Pick, masuk komparasi MAP) dengan Auto-IN Picking, Idempotent Exit Anti-Minus & Restore Point"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.83.6",
    "versionCode": 1036,
    "buildDate": "17 Desember 2026",
    "buildHash": "wms-261217-v1036-1236",
    "releaseTitle": "WMS v2.83.6 — Tambah Opsi Cetak A6 2 QR di Cetak Lokasi Rak",
    "releaseNotes": [
      "Tambahkan tombol format kertas 'A6 · 2 QR (Besar)' (2 label atas-bawah per lembar A6) pada tab Cetak Lokasi Rak.",
      "Tambahkan aturan .a6-sheet:last-child agar tidak ada halaman kosong di akhir cetakan A6."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.83.5",
    "versionCode": 1035,
    "buildDate": "17 Desember 2026",
    "buildHash": "wms-261217-v1035-1151",
    "releaseTitle": "WMS v2.83.5 — Format Inline Warna | Size Stiker QR Thermal",
    "releaseNotes": [
      "Ubah tampilan warna & ukuran stiker QR 50x20mm menjadi format inline rapi 'Warna",
      "Size' (mis. Pink",
      "S) tanpa kotak bingkai.",
      "Sinkronkan format inline 'Warna",
      "Size' pada SingleThermalLabel, thermalBarcodeEngine, dan KatalogBarcodeModal dengan proteksi anti-terpotong pada token ukuran."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.83.4",
    "versionCode": 1034,
    "buildDate": "17 Desember 2026",
    "buildHash": "wms-261217-v1034-0811",
    "releaseTitle": "WMS v2.83.4 — Popup Pratinjau Tampak Rak Bebas Digeser",
    "releaseNotes": [
      "Jadikan popup Pratinjau Sekat / Koli di Tampak Rak bebas digeser ke seluruh layar (ingat posisi otomatis & klik 2x header untuk reset) tanpa menghalangi sidebar atau scroll daftar SKU."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.83.3",
    "versionCode": 1033,
    "buildDate": "17 Desember 2026",
    "buildHash": "wms-261217-v1033-0759",
    "releaseTitle": "WMS v2.83.3 — Tampak Rak Kubus Baju 3D, Filter Kepadatan & Panel Pratinjau Sekat",
    "releaseNotes": [
      "Perbarui Tampak Rak dengan bingkai unit bernuansa indigo, kubus sekat lebih lega berisi tumpukan lipatan baju 3D beraksen lipatan putih, filter kepadatan spasial (Semua / >=75% / <50% / Kosong dengan efek redup non-target), pratinjau kubus isi pada kartu Koli/Box, serta panel pratinjau cepat SKU + swatch warna saat klik sekat atau Koli."
    ],
    "minSupportedVersion": "v2.0.0"
  },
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
