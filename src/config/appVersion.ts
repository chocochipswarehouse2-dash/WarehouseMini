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
  "version": "v2.65.0",
  "versionCode": 850,
  "buildDate": "6 Desember 2026",
  "buildHash": "wms-261206-v850-1622",
  "releaseTitle": "WMS v2.65.0 — Lokasi Virtual OnProgress (NEW### & BIS###)",
  "releaseNotes": [
    "Menambahkan lokasi virtual NEW001–NEW999 dan BIS001–BIS999 dalam area OnProgress dengan kapasitas tanpa batas",
    "Lokasi virtual OnProgress diprioritaskan setelah stok fisik utama (Priority 4) di penjualan, distribusi, dan picking agar produk on progress tidak terbaca kosong/sold",
    "Melengkapi dukungan QR WA (#IN / #OUT / #LOK), filter Inventory, Kapasitas Rak (label ∞ / Tanpa Batas), dan preset cetak QR"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.64.1",
    "versionCode": 841,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v841-0925",
    "releaseTitle": "WMS v2.64.1 — Perbaikan Identitas Store Reguler vs Bazaar",
    "releaseNotes": [
      "Perbaikan bug tanda outlet Living World Tangerang (chocolwt) agar tidak tertukar dengan Bazaar Living World Tangerang",
      "Isolasi tegas pencocokan akun Store reguler vs outlet Bazaar lintas Pesanan, Permak, Dashboard, Pengiriman Store, dan Login"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.64.0",
    "versionCode": 840,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v840-1529",
    "releaseTitle": "WMS v2.64.0 — Cari Menu Sesuai Role, Partial Search Produk & Notifikasi Rapi",
    "releaseNotes": [
      "Fitur baru Pencarian Cepat Menu, Halaman & Fitur (Ctrl+K) yang ketat sesuai izin role masing-masing akun (bukan produk, 0 byte egress)",
      "Perbaikan pencarian parsial multi-kata pada seluruh input & filter produk lintas modul beserta fallback live Supabase",
      "Perapian notifikasi bebas duplikat (maks 2 toast rapi di bawah bar atas) dan perbaikan bubble Live Chat terjangkar pojok kanan bawah yang selalu membuka Daftar Obrolan (Inbox) terlebih dulu"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.63.1",
    "versionCode": 831,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v831-0752",
    "releaseTitle": "WMS v2.63.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menutup kebocoran CSS cetak 105×148mm / 100×150mm dari tab Cetak Label & tab Pesanan keep-alive yang membuat Lembar Ceklis Admin A4 menyusut dan terpotong",
      "Menambahkan koordinasi isolasi sesi cetak lintas tab (printSessionGuard) dan aturan eksplisit A4 Portrait pada Website, WooCommerce, Shopee, dan TikTok",
      "Membersihkan latar abu-abu dan halaman kosong ke-2 akibat min-h-screen saat cetak di Firefox dan Chrome"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.63.0",
    "versionCode": 830,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v830-0724",
    "releaseTitle": "WMS v2.63.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menutup kebocoran CSS cetak 105×148mm / 100×150mm dari tab Cetak Label & tab Pesanan keep-alive yang membuat Lembar Ceklis Admin A4 menyusut dan terpotong",
      "Menambahkan koordinasi isolasi sesi cetak lintas tab (printSessionGuard) dan aturan eksplisit A4 Portrait pada Website, WooCommerce, Shopee, dan TikTok",
      "Membersihkan latar abu-abu dan halaman kosong ke-2 akibat min-h-screen saat cetak di Firefox dan Chrome"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.62.0",
    "versionCode": 820,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v820-0150",
    "releaseTitle": "WMS v2.62.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menutup kebocoran CSS cetak 105×148mm / 100×150mm dari tab Cetak Label & tab Pesanan keep-alive yang membuat Lembar Ceklis Admin A4 menyusut dan terpotong",
      "Menambahkan koordinasi isolasi sesi cetak lintas tab (printSessionGuard) dan aturan eksplisit A4 Portrait pada Website, WooCommerce, Shopee, dan TikTok",
      "Membersihkan latar abu-abu dan halaman kosong ke-2 akibat min-h-screen saat cetak di Firefox dan Chrome"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.61.4",
    "versionCode": 814,
    "buildDate": "5 Desember 2026",
    "buildHash": "wms-261205-v814-0653",
    "releaseTitle": "WMS v2.61.4 — Perbaikan Kebocoran CSS Cetak A6 ke Dokumen A4 Lintas Tab Keep-Alive",
    "releaseNotes": [
      "Menutup kebocoran CSS cetak 105×148mm / 100×150mm dari tab Cetak Label & tab Pesanan keep-alive yang membuat Lembar Ceklis Admin A4 menyusut dan terpotong",
      "Menambahkan koordinasi isolasi sesi cetak lintas tab (printSessionGuard) dan aturan eksplisit A4 Portrait pada Website, WooCommerce, Shopee, dan TikTok",
      "Membersihkan latar abu-abu dan halaman kosong ke-2 akibat min-h-screen saat cetak di Firefox dan Chrome"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.61.3",
    "versionCode": 813,
    "buildDate": "5 Desember 2026",
    "buildHash": "wms-261205-v813-0630",
    "releaseTitle": "WMS v2.61.3 — Perbaikan Modal Konfirmasi Import SJ Duplikat (Scrollable & Sticky Header/Footer)",
    "releaseNotes": [
      "Memperbaiki modal Import Surat Jalan Ditolak agar tidak terpotong di luar layar saat daftar konflik panjang",
      "Header, tombol tutup, dan tombol aksi (Batal / Tetap Timpa) kini menempel tetap dengan area daftar yang bisa di-scroll independen",
      "Daftar SJ konflik tampil sebagai kartu terstruktur dengan Nomor SJ monospace, badge status, dan responsif Desktop & Seluler"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.61.2",
    "versionCode": 812,
    "buildDate": "5 Desember 2026",
    "buildHash": "wms-261205-v812-1046",
    "releaseTitle": "WMS v2.61.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.61.1",
    "versionCode": 811,
    "buildDate": "4 Desember 2026",
    "buildHash": "wms-261204-v811-2149",
    "releaseTitle": "WMS v2.61.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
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
