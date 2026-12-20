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
  "version": "v2.86.0",
  "versionCode": 1060,
  "buildDate": "20 Desember 2026",
  "buildHash": "wms-261220-v1060-2319",
  "releaseTitle": "WMS v2.86.0 — Snapshot Terkompresi Gzip & Auto-Delta Analisa Pesanan",
  "releaseNotes": [
    "Kompresi lossless seluruh arsip online_orders ke .json.gz (Supabase C analytics-blobs, ~1.9 MB) tanpa mengubah data operasional Supabase B",
    "Auto-Delta Sync: cek watermark ringan (~350B), cache IndexedDB, dan update otomatis saat ada impor pesanan baru",
    "Single Source of Truth codec (orderAnalyticsSnapshotCodec.ts) + CLI tools/build_order_analytics_snapshot.cjs",
    "Tombol 1-klik Kompresi Snapshot di tab Analisa saat ada update baru (tetap 100% Qty-Only)"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.85.1",
    "versionCode": 1051,
    "buildDate": "20 Desember 2026",
    "buildHash": "wms-261220-v1051-2300",
    "releaseTitle": "WMS v2.85.1 — Fix Audit 12/12, 100% Qty-Only Analisa & Balancing, Indikator Pack ✓",
    "releaseNotes": [
      "Analisa Pesanan: filter server-side by order_created_at (fix lonjakan 2026-12-12 827 pesanan terpotong), order=id.asc anti-duplikat, handed_over -> completed, dan kategori Master Produk lookup.category",
      "100% Qty-Only: hapus analisa Value/Rp/AOV dari Analisa Pesanan & hapus toggle Nilai Rp dari Analisa & Balancing Stok",
      "Manual/Alter: tambahkan indikator Pack ✓ pada baris progres dan rapikan tampilan PCK-... di Menunggu Pickup/Drop",
      "Fix TS/runtime v2.85.0: PickingTasksView onNotify & onlineFulfilmentService mergeParsedOnlineWorkbooks"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.85.0",
    "versionCode": 1050,
    "buildDate": "20 Desember 2026",
    "buildHash": "wms-261220-v1050-1224",
    "releaseTitle": "WMS v2.85.0 — Analisa Pesanan Menyeluruh, Impor ZIP/RAR & Auto-Tutup Picking Kadaluarsa",
    "releaseNotes": [
      "Dashboard Analisa Pesanan lintas kanal (Harian, Mingguan, Bulanan, YoY, Layanan Kirim, Pembatalan, Produk & Size Mix, Export Excel)",
      "Dukungan impor pesanan langsung dari arsip .zip dan .rar di Shopee, TikTok/Tokopedia, Website, WooCommerce, dan IG Live",
      "Auto-tutup tugas picking kadaluarsa (aturan 3 kondisi tanpa #OUT palsu), freeze hambatan picking, dan aksi Bersihkan Kadaluarsa",
      "Pemisahan kolom SKU/Produk/Size/Qty di Rekap Cut-Off dan tahap Menunggu Pickup/Drop Manual/Alter"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.84.5",
    "versionCode": 1045,
    "buildDate": "18 Desember 2026",
    "buildHash": "wms-261218-v1045-1840",
    "releaseTitle": "WMS v2.84.5 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Hilangkan awalan 'Size",
      "' pada stiker QR thermal saat produk tidak memiliki warna terpisah sehingga varian seperti Cherry Blossom atau Pink Ribbon tampil bersih langsung."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.84.4",
    "versionCode": 1044,
    "buildDate": "17 Desember 2026",
    "buildHash": "wms-261217-v1044-1938",
    "releaseTitle": "WMS v2.84.4 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Hilangkan awalan 'Size",
      "' pada stiker QR thermal saat produk tidak memiliki warna terpisah sehingga varian seperti Cherry Blossom atau Pink Ribbon tampil bersih langsung."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.84.3",
    "versionCode": 1043,
    "buildDate": "17 Desember 2026",
    "buildHash": "wms-261217-v1043-1439",
    "releaseTitle": "WMS v2.84.3 — Hapus Awalan Size | Saat Produk Tanpa Warna di Stiker QR",
    "releaseNotes": [
      "Hilangkan awalan 'Size",
      "' pada stiker QR thermal saat produk tidak memiliki warna terpisah sehingga varian seperti Cherry Blossom atau Pink Ribbon tampil bersih langsung."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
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
  },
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
