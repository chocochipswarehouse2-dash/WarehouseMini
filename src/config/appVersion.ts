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
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.80.7",
    "versionCode": 1007,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1007-1214",
    "releaseTitle": "WMS v2.80.7 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Wariskan penempatan gedung dan zona resmi untuk lokasi fisik di luar rentang nomor seperti CC011-CC022 dan BELT002 agar tidak bocor ke Warehouse 1",
      "Tambahkan indikator perubahan belum disimpan dan sorot tombol Simpan Semua Perubahan Zona di modal Setup Kapasitas"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.80.6",
    "versionCode": 1006,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1006-1024",
    "releaseTitle": "WMS v2.80.6 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Perbaiki keterangan Keperluan Peminjaman agar spesifik Display Gantung atau Display Stock dan sesuai lokasi aktif (mis. Lengkapi Display Stock TikTok)",
      "Tambahkan konfirmasi Ganti Daftar Pinjam vs Gabungkan Tanpa Gandakan SKU agar qty tidak otomatis mengganda jadi 2 pcs saat cart belum disubmit",
      "Konsolidasikan filter Display LIVE mobile ke Slide-Up Bottom Sheet agar lebih ringkas di HP"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.80.5",
    "versionCode": 1005,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1005-0913",
    "releaseTitle": "WMS v2.80.5 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Kartu Area Dashboard Kapasitas kini 100% dinamis mengikuti Setup Area dan Zona aktif di setiap gedung",
      "Hilangkan tampilan ganda di Head Office dan gedung ber-area tunggal maupun zona 1-rak",
      "Dukungan filter dinamis untuk Area kustom baru di Desktop dan Mobile tanpa hardcode"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.80.4",
    "versionCode": 1004,
    "buildDate": "16 Desember 2026",
    "buildHash": "wms-261216-v1004-0844",
    "releaseTitle": "WMS v2.80.4 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Fix konsistensi total filter Semua Gedung vs Gudang 1/2/3 dan 597 vs 598 rak tampil di Dashboard Kapasitas",
      "Auto-persist langsung ke Supabase saat Tambah/Hapus Area, Zona Rak, Lokasi Spesifik, dan Gedung/Ruko",
      "Tambahkan tombol pintasan Tambah Zona Rak pada gedung kosong seperti Gudang 3 (WH NEW)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.80.3",
    "versionCode": 1003,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v1003-2112",
    "releaseTitle": "WMS v2.80.3 — Perbaikan Filter Gedung, Paste Screenshot & Akses Mix & Match",
    "releaseNotes": [
      "Filter tombol Semua Gedung / Gudang 1 / Gudang 2 / Gudang 3 di Dashboard Kapasitas kini memperbarui KPI, Ringkasan Zona, dan daftar lokasi secara penuh",
      "Dukungan paste gambar atau screenshot (Ctrl+V) langsung ke Studio Mix & Match (upload otomatis ke Google Drive)",
      "Pembatasan akses default Studio Mix & Match untuk akun chocolive (tetap dapat diatur lewat Pengaturan Sistem)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.80.2",
    "versionCode": 1002,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v1002-1908",
    "releaseTitle": "WMS v2.80.2 — Perbaikan Cakupan Hitungan Takeout Display LIVE",
    "releaseNotes": [
      "Badge Takeout kini mengikuti filter lokasi studio aktif (bukan lagi menjumlahkan seluruh studio)",
      "Studio yang daftar Display-nya masih kosong tidak lagi menandai seluruh stok fisiknya sebagai Takeout",
      "Menampilkan jumlah produk sekaligus total pcs pada header panel Takeout per studio"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.80.1",
    "versionCode": 1001,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v1001-1606",
    "releaseTitle": "WMS v2.80.1 — Dukungan Kode Induk SKU di Display LIVE",
    "releaseNotes": [
      "Dukungan import CSV dan tambah produk menggunakan Kode Induk SKU tanpa size pada Tab Display LIVE",
      "Pencocokan otomatis ketat (hanya cocok jika 1 kode induk merujuk ke tepat 1 produk Master)",
      "Tombol 1-klik Cocokkan Kode SKU pada header tabel Display LIVE dan ringkasan pratinjau import CSV"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.80.0",
    "versionCode": 1000,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v1000-1007",
    "releaseTitle": "WMS v2.80.0 — Kanban Outfit Studio Mix & Match, Drag-Drop Foto & Pill Katalog Draggable",
    "releaseNotes": [
      "Mode Kanban Outfit (Look 1, Look 2, dst.) di Studio Mix & Match dengan susunan vertikal Atas ke Bawah serta drag-drop pindah & salin antar Look",
      "Drag & drop foto sendiri langsung ke kolom Look lalu pasangkan ke Master SKU atau Produk Baru Custom (upload otomatis ke Google Drive)",
      "Pengingat pilih jumlah pinjam (1 pcs bergantian vs per Look) untuk SKU yang dipakai di beberapa Look sekaligus",
      "Pill progres minimize Upload Katalog kini bebas digeser (draggable) dan tidak menutupi sidebar"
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
