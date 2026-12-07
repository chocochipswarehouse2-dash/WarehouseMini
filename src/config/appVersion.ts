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
};

export const VERSION_HISTORY: VersionInfo[] = [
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
  },
  {
    "version": "v2.67.4",
    "versionCode": 874,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v874-2237",
    "releaseTitle": "WMS v2.67.4 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Memperbaiki pembacaan Tag Price TP (350000) agar tidak terbaca sebagai stok Tunjungan Plaza Surabaya",
      "Menegakkan Tier-1 Urutan Prioritas Store serta menampilkan wording siap salin langsung di samping daftar item + tombol cepat Atur Urutan Store"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.67.3",
    "versionCode": 873,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v873-1417",
    "releaseTitle": "WMS v2.67.3 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Memperbaiki pembacaan Tag Price TP (350000) agar tidak terbaca sebagai stok Tunjungan Plaza Surabaya",
      "Menegakkan Tier-1 Urutan Prioritas Store serta menampilkan wording siap salin langsung di samping daftar item + tombol cepat Atur Urutan Store"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.67.2",
    "versionCode": 872,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v872-1211",
    "releaseTitle": "WMS v2.67.2 — Tampilan 2-Mode Tabel & Kartu Riwayat Penerimaan Barang",
    "releaseNotes": [
      "Memperbaiki pembacaan Tag Price TP (350000) agar tidak terbaca sebagai stok Tunjungan Plaza Surabaya",
      "Menegakkan Tier-1 Urutan Prioritas Store serta menampilkan wording siap salin langsung di samping daftar item + tombol cepat Atur Urutan Store"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.67.1",
    "versionCode": 871,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v871-1811",
    "releaseTitle": "WMS v2.67.1 — Perbaikan Tag Price TP, Prioritas Store, & Wording Side-by-Side",
    "releaseNotes": [
      "Memperbaiki pembacaan Tag Price TP (350000) agar tidak terbaca sebagai stok Tunjungan Plaza Surabaya",
      "Menegakkan Tier-1 Urutan Prioritas Store serta menampilkan wording siap salin langsung di samping daftar item + tombol cepat Atur Urutan Store"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.67.0",
    "versionCode": 870,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v870-1756",
    "releaseTitle": "WMS v2.67.0 — Filter Stok Gudang 0 & Wording Permintaan Tarik Store Lintas Marketplace",
    "releaseNotes": [
      "Filter pesanan stok Gudang 0 dan perlu tarik stok Store di seluruh tab Marketplace aktif (Shopee, TikTok & Tokopedia, Website, WooCommerce, IG Live)",
      "Generator wording siap salin per Store yang menggabungkan item lintas pesanan ke sesedikit mungkin Store dan selalu mencantumkan No. Pesanan tiap item"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.66.1",
    "versionCode": 861,
    "buildDate": "6 Desember 2026",
    "buildHash": "wms-261206-v861-1046",
    "releaseTitle": "WMS v2.66.1 — Perbaikan Kamera HP Scan Foto Dokumen (Anti-Restart PWA)",
    "releaseNotes": [
      "Fitur baru Scan Foto Dokumen di Penerimaan Barang Store: foto langsung via Kamera HP / Kamera Beruntun / upload banyak foto dari Galeri, data form kertas & tulisan tangan otomatis terbaca, operator tinggal cocokkan lalu simpan massal (1 foto = 1 data Supabase + upload foto Google Drive)."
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
