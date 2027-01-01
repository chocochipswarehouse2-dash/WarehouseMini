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
  "version": "v4.28.1",
  "versionCode": 42801,
  "buildDate": "2 Januari 2027",
  "buildHash": "wms-270102-v42801-0622",
  "releaseTitle": "WMS v4.28.1 — Pembaruan Sistem & Optimasi Operasional",
  "releaseNotes": [
    "Perbaikan akurasi Analisa & Balancing Stok: anti-hapus transfer lintas bulan, batas umur rak sesuai tanggal rilis SKU, basis rolling 90 hr awal tahun, SPLY YoY growth, perbaikan kesehatan SKU, sinkronisasi stok antar tab, dan pemulihan 3.696 transfer lintas bulan Supabase C"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v4.28.0",
    "versionCode": 42800,
    "buildDate": "1 Januari 2027",
    "buildHash": "wms-270101-v42800-2158",
    "releaseTitle": "WMS v4.28.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Sistem Log Aktivitas Terpadu lintas seluruh modul WMS (Drawer per halaman, Timeline Siklus Pesanan, Pusat Audit Global, Detail Snapshot Purge/Hapus/SO + Export CSV, default akses ketat Warehouse & Admin Warehouse, 0 egress idle di Supabase B + fallback)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.27.4",
    "versionCode": 42704,
    "buildDate": "1 Januari 2027",
    "buildHash": "wms-270101-v42704-2150",
    "releaseTitle": "WMS v4.27.4 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Standardisasi UI form Alteration & Repair (tema standar Light/Dark, anti-slop, FormSegmentedControl, ResponsiveSelect) & kunci pilihan Store untuk akun Store"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.27.3",
    "versionCode": 42703,
    "buildDate": "1 Januari 2027",
    "buildHash": "wms-270101-v42703-2132",
    "releaseTitle": "WMS v4.27.3 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Optimasi UI Form Manual Shipment (FormSegmentedControl & ResponsiveSelect), standar form Dark/Light Mode, & audit backlog UI-009 lintas modul"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.27.2",
    "versionCode": 42702,
    "buildDate": "1 Januari 2027",
    "buildHash": "wms-270101-v42702-2114",
    "releaseTitle": "WMS v4.27.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Perbaikan Cek SJ Store & Layanan Store: hapus default Gaia Pontianak (ganti Auto dari File SJ untuk Warehouse), hilangkan penanda Store dobel, dan perbesar tampilan No. SJ serta Asal -> Tujuan"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.27.1",
    "versionCode": 42701,
    "buildDate": "1 Januari 2027",
    "buildHash": "wms-270101-v42701-2111",
    "releaseTitle": "WMS v4.27.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Optimasi Supabase Log Ingestion: perbaiki 5 query polling HTTP 400/404 (manual_shipment, perijinan_cuti, lembur, izin_pulang_cepat), longgarkan fallback polling foreground & Service Worker saat Realtime aktif, tambah cooldown focus/visibility Live Chat, dan jeda polling halaman Keep-Alive Desktop yang tersembunyi."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.27.0",
    "versionCode": 42700,
    "buildDate": "1 Januari 2027",
    "buildHash": "wms-270101-v42700-2101",
    "releaseTitle": "WMS v4.27.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Pengecekan SJ Store & Warehouse Loading Dock: produk yang baru discan otomatis naik ke paling atas daftar produk + kartu konfirmasi Baru Discan (qty/progress, efek flash scan ulang & tombol cepat -1)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.26.1",
    "versionCode": 42601,
    "buildDate": "1 Januari 2027",
    "buildHash": "wms-270101-v42601-2059",
    "releaseTitle": "WMS v4.26.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tambah proteksi penuh offline outbox, auto-save draft per akun login, dan beforeunload guard pada Label Paket Store"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.26.0",
    "versionCode": 42600,
    "buildDate": "1 Januari 2027",
    "buildHash": "wms-270101-v42600-2052",
    "releaseTitle": "WMS v4.26.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Perbaikan rollover tahun baru 2027 pada mesin Analisa & Balancing (rolling lintas tahun 3 tahun, hapus angka umur rak 285, grafik distribusi 5 periode Harian/Mingguan/2-Mingguan/Bulanan/Tahunan, 4 kartu KPI Dispatched jadi filter aktif, dan riwayat modal Basis SKU fokus outlet terkait)"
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
