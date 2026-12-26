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
  "version": "v4.10.0",
  "versionCode": 41000,
  "buildDate": "26 Desember 2026",
  "buildHash": "wms-261226-v41000-2238",
  "releaseTitle": "WMS v4.10.0 — Pembaruan Sistem & Optimasi Operasional",
  "releaseNotes": [
    "Upgrade Internal Request: pencarian produk PhysicalScanInput, sistem Draft & terapkan produk massal, Excel penerima non-SKU + deteksi duplikat HP, jasa kirim manual, tab standar Dalam Pengiriman, dan alur 2-arah stok kosong"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v4.9.1",
    "versionCode": 40901,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v40901-2205",
    "releaseTitle": "WMS v4.9.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Hotfix crash blank screen (TDZ circular chunk wms-store-chat vs wms-services pada InternalRequestTab CATEGORY_MAP) dan pencatatan memori crash permanen"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.9.0",
    "versionCode": 40900,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v40900-2148",
    "releaseTitle": "WMS v4.9.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tab Internal Request (Endorsement/KOL/Hamper/Event) di Pesanan Saya berbasis Supabase B, role Marketing kolaboratif tanpa indikator stok, input multi-penerima manual & Excel, cek stok ATP khusus Warehouse, SJ mutasi DealPOS batch/terpisah, dan notifikasi barang retur"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.8.0",
    "versionCode": 40800,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v40800-1614",
    "releaseTitle": "WMS v4.8.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Sinkronisasi penuh Prioritas Picking Multi-Gedung di semua 4 jalur (SJ Store, Refill, Peminjaman, Manual/Retur, Tugas Picking, & Katalog) + live event sync dan panduan 2-lapis Area vs Gedung"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.7.2",
    "versionCode": 40702,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v40702-1505",
    "releaseTitle": "WMS v4.7.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Fix cetak SJ A4 & Tugas Picking agar ketat mengikuti Area Sumber Picking (WH 1 / WH 2 / Rak WH 2) dan tidak bocor ke rak A-E"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.7.1",
    "versionCode": 40701,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v40701-1354",
    "releaseTitle": "WMS v4.7.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tambah filter sumber picking WH 1, WH 2 & Rak WH 2 (F-I) di Keranjang Order Picking dan Distribusi Picking Modal"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.7.0",
    "versionCode": 40700,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v40700-1349",
    "releaseTitle": "WMS v4.7.0 — Tabel Otomatis & Salin 1-Klik di Live Chat",
    "releaseNotes": [
      "Daftar produk operasional di Live Chat (Selisih Cek SJ, Request Barcode, Manual Shipment, SPK Alterasi, Request Produk) serta tempelan tabel Excel TSV & Markdown kini otomatis tampil sebagai tabel HTML rapi kontras tinggi",
      "Tombol 1-klik Salin Tabel (format TSV siap tempel ke Excel / Google Sheets) dan Salin WA pada setiap tabel",
      "Tombol Salin ditambahkan di footer setiap pesan Live Chat tanpa mengubah pesan biasa"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.6.2",
    "versionCode": 40602,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v40602-0838",
    "releaseTitle": "WMS v4.6.2 — Fix Prioritas Lokasi Picking (Warehouse 1 Dulu Sebelum Warehouse 2)",
    "releaseNotes": [
      "Seluruh helper primaryLokasi pesanan online, manual/alter, IG Live, delta sync & picking lanjutan kini memakai urutan gedung aktif (Warehouse 1 -> Warehouse 2 -> Head Office) dari sortLocationsByChannelStrategy",
      "Menghentikan bug komparator lama (priority -> qty terbanyak) yang memilih F045 (11 pcs, WH 2) di atas C008 (9 pcs, WH 1)",
      "SJ Store tetap mengutamakan Warehouse 2 -> Warehouse 1 sesuai strategi masing-masing kanal"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.6.1",
    "versionCode": 40601,
    "buildDate": "25 Desember 2026",
    "buildHash": "wms-261225-v40601-2143",
    "releaseTitle": "WMS v4.6.1 — Klik Order ID di Live Chat, Format Pesan Rapi, Pembatas Barcode & PDF BBK 1 Halaman",
    "releaseNotes": [
      "Klik badge ORDER/SJ/SKU maupun nomor pesanan/tiket di Live Chat kini langsung membuka halaman & memfilter pesanan terkait (termasuk BRC/RQS/BUY Layanan Store, Manual/Alter & Retur)",
      "Perapihan format seluruh pesan otomatis Live Chat (Manual Shipment, SPK Alterasi, Request Barcode & Layanan Store) menjadi 2 baris per produk tanpa teks teknis/tag berantakan",
      "Stiker thermal PEMBATAS OUTLET kini memisahkan nama Store (auto-fit) dan nomor tiket BRC sehingga tidak lagi terpotong",
      "PDF Bukti Bank Keluar (BBK) A4 Landscape kini menyesuaikan spasi vertikal otomatis agar tabel, keterangan & tanda tangan muat utuh 1 halaman"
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
