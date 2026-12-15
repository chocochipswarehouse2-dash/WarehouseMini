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
  "version": "v2.78.0",
  "versionCode": 980,
  "buildDate": "15 Desember 2026",
  "buildHash": "wms-261215-v980-0903",
  "releaseTitle": "WMS v2.78.0 — Display LIVE Batas Warna, Takeout, Ceklis/SO & Studio Mix & Match",
  "releaseNotes": [
    "Fix grup Set, tambah pembatasan warna cerdas & panel Takeout Retur Gudang, pratinjau diff CSV, cetak ceklis & scan SO stok LIVE, modul baru Studio Mix & Match (Lookbook foto katalog + produk non-SKU upload Google Drive + rekap Studio/Gudang/Store), serta pengaturan hak akses di Pengaturan Sistem."
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.77.1",
    "versionCode": 971,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v971-0750",
    "releaseTitle": "WMS v2.77.1 — Tambah Hapus Massal Riwayat Pengecekan Surat Jalan",
    "releaseNotes": [
      "Tambah opsi Hapus Terpilih (bulk delete) khusus Admin pada bar seleksi massal Desktop & Mobile di Pengecekan Surat Jalan, termasuk penarikan aman dari antrean Dispatched."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.77.0",
    "versionCode": 970,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v970-0742",
    "releaseTitle": "WMS v2.77.0 — Pemisahan Display Gantung & Stock LIVE + Grup & Sort Kategori",
    "releaseNotes": [
      "Pisahkan daftar Display Gantung dan Display Stock untuk LIVE Shopee, TikTok, dan IG Live (Studio tetap khusus Display Gantung).",
      "Tambah filter kategori, toggle Grup Kategori (Atasan, Bawahan, Dress, Outer, Set, Aksesoris, Lainnya), dan multi-opsi Urutkan pada Tab Display LIVE dengan 0 byte egress tambahan."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.76.1",
    "versionCode": 961,
    "buildDate": "14 Desember 2026",
    "buildHash": "wms-261214-v961-2048",
    "releaseTitle": "WMS v2.76.1 — Audit UI, Hardening Egress SPS, Kosongkan List Display LIVE & Fix FAB Collision",
    "releaseNotes": [
      "Hardening egress SPS & Display LIVE dengan local-first WH lookup (0 byte bila cache lokal tersedia), Lazy Visited Keep-Alive, dan guard realtime listener.",
      "Tambah Pilih Semua, Hapus Terpilih massal, serta tombol 1-klik Kosongkan per studio dan semua lokasi di Tab Display LIVE, dengan tabel lg:table-fixed dan menu ResponsiveMenuPopover.",
      "Perbaiki bentrok tombol Order Picking dengan bubble Pesan Baru dan sejajarkan grid Form Pengajuan Peminjaman.",
      "Perkuat skill wms-ui-ux-design-system, GEMINI.md, dan tambah CLI audit otomatis tools/wms_ui_audit.cjs."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.76.0",
    "versionCode": 960,
    "buildDate": "14 Desember 2026",
    "buildHash": "wms-261214-v960-2027",
    "releaseTitle": "WMS v2.76.0 — Renovasi Cart Peminjaman (SPS) & Tab Display LIVE",
    "releaseNotes": [
      "Renovasi input produk Form Peminjaman (SPS) ke model Cart dengan PhysicalScanInput dan auto-increment qty.",
      "Tambah Tab Display LIVE khusus chocolive dan Admin/Warehouse dengan 4 daftar lokasi studio (Shopee, TikTok, IG Live, Studio) tanpa terikat size, multi-campaign, import CSV, info stok antar-studio, serta kolom Stok Gudang Utama dan shortcut Ajukan Pinjam khusus tim Warehouse."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.75.3",
    "versionCode": 953,
    "buildDate": "13 Desember 2026",
    "buildHash": "wms-261213-v953-1950",
    "releaseTitle": "WMS v2.75.3 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Terapkan Anti-Collision Header Flexbox Law (flex-wrap, min-w-[240px] flex-1, tanpa shrink-0 pada grup tombol) pada ReturBarangTab (Rekap Tiket Retur Barang) serta 13 komponen lain dengan pola serupa: RekapToolbar, ShopeeTab, TikTokTab, OnlineMarketplaceTab, IGLiveTab, PerbaikanView, TrelloView, BalancingAnalyticsView, PickingTasksView, PresensiView, OnlineProcessBatchModal, LocationRelocationModal, & PutawayWorkspaceModal."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.75.2",
    "versionCode": 952,
    "buildDate": "13 Desember 2026",
    "buildHash": "wms-261213-v952-0749",
    "releaseTitle": "WMS v2.75.2 — Audit & Perbaikan Header Terjepit (Anti-Collision Flexbox) di 14 Modul",
    "releaseNotes": [
      "Terapkan Anti-Collision Header Flexbox Law (flex-wrap, min-w-[240px] flex-1, tanpa shrink-0 pada grup tombol) pada ReturBarangTab (Rekap Tiket Retur Barang) serta 13 komponen lain dengan pola serupa: RekapToolbar, ShopeeTab, TikTokTab, OnlineMarketplaceTab, IGLiveTab, PerbaikanView, TrelloView, BalancingAnalyticsView, PickingTasksView, PresensiView, OnlineProcessBatchModal, LocationRelocationModal, & PutawayWorkspaceModal."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.75.1",
    "versionCode": 951,
    "buildDate": "12 Desember 2026",
    "buildHash": "wms-261212-v951-1531",
    "releaseTitle": "WMS v2.75.1 — Perbaikan Pencarian Parsial Multi-Kata (Nama Produk, SKU, #Urut) di Semua Tab Pesanan",
    "releaseNotes": [
      "Perbaiki pencarian tab Semua/Selesai/Batal/Pengembalian (fetchOnlineArchivePage) dan tab aktif di Shopee, TikTok, Website, WooCommerce, & IG Live agar mendukung pencarian parsial multi-kata untuk Nama Produk, SKU, #Urut, @username, No. HP, Resi, Batch, & Penerima, plus auto-reset halaman 1 dan tombol hapus cepat."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.75.0",
    "versionCode": 950,
    "buildDate": "12 Desember 2026",
    "buildHash": "wms-261212-v950-1510",
    "releaseTitle": "WMS v2.75.0 — Setup Kustom Area, Prefix, Lokasi & Komparasi DealPOS di Inventory",
    "releaseNotes": [
      "Tambah tab Setup Area & Lokasi di halaman Inventory untuk kustomisasi Area, Prioritas Picking, Prefix/Zona Rak, Lokasi Spesifik (anti-Anomali), dan Kelompok Komparasi Stok DealPOS secara dinamis, terhubung otomatis ke Inventory, Kapasitas Rak, Scanner, dan Picking dengan Watermark Gate ~150B."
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
