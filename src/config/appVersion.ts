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
  "version": "v4.19.5",
  "versionCode": 41905,
  "buildDate": "28 Desember 2026",
  "buildHash": "wms-261228-v41905-1329",
  "releaseTitle": "WMS v4.19.5 — Sinkronkan TTL Reservasi WA Picking (24 Jam) dengan Inventory",
  "releaseNotes": [
    "Menyelaraskan jendela reservasi fetchActivePickingReservationsForSkus dari hardcode 14 hari ke rackConfig.reservationTtlHours (default 24 jam) agar sinkron 100% dengan Dipesan/Tersedia Inventory dan mencegah batch lama (>24 jam) membuat WA Picking salah menandai TIDAK ADA DI RAK",
    "Menambahkan normalisasi lokasi rak, filter status BATAL/SELESAI/KOSONG, serta auto-invalidate cache reservasi saat kunci dilepas"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v4.19.4",
    "versionCode": 41904,
    "buildDate": "28 Desember 2026",
    "buildHash": "wms-261228-v41904-1248",
    "releaseTitle": "WMS v4.19.4 — Tampilkan Blok DealPOS Minus di Tabel Inventory",
    "releaseNotes": [
      "Perbaikan composeAreaRows & filter DP_ONLY agar blok komparasi DealPOS bernilai minus (mis. MAP -2 / WH -1 / QC -1) tetap tampil di tabel Inventory dan tidak saling meniadakan saat penjumlahan nol",
      "Penandaan visual angka DP minus di Desktop, Mobile Tabel, & Kartu Inventory"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.19.3",
    "versionCode": 41903,
    "buildDate": "28 Desember 2026",
    "buildHash": "wms-261228-v41903-1126",
    "releaseTitle": "WMS v4.19.3 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Perbaikan tampilan header tabel (sticky/freeze) pada modul Internal Request agar tidak bergeser menutupi baris pertama saat dibuka maupun di-scroll."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.19.2",
    "versionCode": 41902,
    "buildDate": "28 Desember 2026",
    "buildHash": "wms-261228-v41902-0834",
    "releaseTitle": "WMS v4.19.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tambah tombol Edit/Hapus di tab Lembur & Cuti Rekap HR serta tampilkan nama hari pada kolom tanggal"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.19.1",
    "versionCode": 41901,
    "buildDate": "28 Desember 2026",
    "buildHash": "wms-261228-v41901-0820",
    "releaseTitle": "WMS v4.19.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Hapus tombol dobel SOP Quality Control di toolbar & menu SOP (cukup lewat dropdown modul SOP)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.19.0",
    "versionCode": 41900,
    "buildDate": "27 Desember 2026",
    "buildHash": "wms-261227-v41900-1601",
    "releaseTitle": "WMS v4.19.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Paperbag Dispatched OTW Efektif, Katalog OTW, & Tab Total Stok Global + Breakdown Pemetaan Stok"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.18.0",
    "versionCode": 41800,
    "buildDate": "27 Desember 2026",
    "buildHash": "wms-261227-v41800-1553",
    "releaseTitle": "WMS v4.18.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Minimalis bar atas (hapus 4/4 & ikon Panel Samping), tombol cepat Gelap/Terang, animasi seasonal otomatis/manual, drop-shadow halus & kalibrasi white balance Warm Neutral Paper mode terang"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.17.0",
    "versionCode": 41700,
    "buildDate": "27 Desember 2026",
    "buildHash": "wms-261227-v41700-1547",
    "releaseTitle": "WMS v4.17.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Analisa & Balancing Dual-Warehouse (WH 1 Online + WH 2 Buffer), Prioritas Supply WH 2, Tarik Slow/Dead ke WH 2 & Integrasi Daftar Produk Dispatched (OTW)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.16.0",
    "versionCode": 41600,
    "buildDate": "27 Desember 2026",
    "buildHash": "wms-261227-v41600-1531",
    "releaseTitle": "WMS v4.16.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Mode Layar Penuh SOP & Alur Kerja, SOP Step-by-Step QC Fashion Wanita (SOP-QC-01), Galeri Aset & Animasi Fashion/Kerusakan/Bahan, serta Antrean Pending Plan Role Akses Multi-Gedung & Peminjaman KPI HR"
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
