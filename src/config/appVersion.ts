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
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.79.1",
    "versionCode": 991,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v991-0951",
    "releaseTitle": "WMS v2.79.1 — Pemulihan Otomatis Halaman Kerja Saat Update Versi",
    "releaseNotes": [
      "Pemulihan otomatis halaman aktif, tab Desktop terbuka, split-view Companion, dan sub-tab di 8 modul utama setelah update versi (0 byte egress)",
      "Pindah antar tab Desktop yang sudah terbuka tidak lagi memicu reload pembaruan mendadak",
      "Toast konfirmasi pemulihan halaman kerja pasca-update dan pembaruan teks proteksi di modal Update"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.79.0",
    "versionCode": 990,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v990-0928",
    "releaseTitle": "WMS v2.79.0 — Upload Massal + Minimize Katalog & Free-Style Canvas Studio Mix & Match",
    "releaseNotes": [
      "Tambah upload massal multi-file Excel & minimize background pada Katalog Produk; tambah mode Free-Style Canvas (drag-drop, resize, copy/duplikat, salin antar-Look, layer), upload foto manual Google Drive untuk semua produk, dan sinkronisasi Urutan Prioritas Store dari Pengaturan Fulfilment pada Studio Mix & Match."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.78.1",
    "versionCode": 981,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v981-0914",
    "releaseTitle": "WMS v2.78.1 — Studio Mix & Match Berbasis Master SKU (Pilih Warna & Size)",
    "releaseNotes": [
      "Jadikan Katalog Produk murni sebagai referensi gambar di Studio Mix & Match; seluruh item dipilih dari Master Produk SKU dengan pilihan Warna & Size, cek stok akurat per SKU (Studio/Gudang/Store), ubah warna/size langsung di kartu Look, dan pinjam SKU persis ke Cart."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.78.0",
    "versionCode": 980,
    "buildDate": "15 Desember 2026",
    "buildHash": "wms-261215-v980-0903",
    "releaseTitle": "WMS v2.78.0 — Display LIVE Batas Warna, Takeout, Ceklis/SO & Studio Mix & Match",
    "releaseNotes": [
      "Fix grup Set, tambah pembatasan warna cerdas & panel Takeout Retur Gudang, pratinjau diff CSV, cetak ceklis & scan SO stok LIVE, modul baru Studio Mix & Match (Lookbook foto katalog + produk non-SKU upload Google Drive + rekap Studio/Gudang/Store), serta pengaturan hak akses di Pengaturan Sistem."
    ],
    "minSupportedVersion": "v2.0.0"
  },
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
