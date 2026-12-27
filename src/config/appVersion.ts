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
  "version": "v4.13.1",
  "versionCode": 41301,
  "buildDate": "27 Desember 2026",
  "buildHash": "wms-261227-v41301-1505",
  "releaseTitle": "WMS v4.13.1 — Pembaruan Sistem & Optimasi Operasional",
  "releaseNotes": [
    "Perbesar tampilan awal Flowchart SOP (~85-100% terbaca jelas), tambah mode Layar Penuh, scroll mouse natural, floating controls, dan lengkung panah anti-tabrak kartu"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v4.13.0",
    "versionCode": 41300,
    "buildDate": "27 Desember 2026",
    "buildHash": "wms-261227-v41300-1459",
    "releaseTitle": "WMS v4.13.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Integrasi Modul SOP & Alur Kerja Lapangan (Flowchart Interaktif, Daftar Langkah Mobile, Dokumen SOP Cetak PDF, Konfirmasi Baca Tim, Kontrol Akses Warehouse & Karyawan di Pengaturan, serta Penyimpanan Supabase B Hemat Egress + Foto Google Drive)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.12.0",
    "versionCode": 41200,
    "buildDate": "27 Desember 2026",
    "buildHash": "wms-261227-v41200-1143",
    "releaseTitle": "WMS v4.12.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Redesign Top Bar Desktop profesional anti-slop, upgrade widget Analisa Pesanan (pilih periode 7H/14H/30H/Bln Ini + komparasi periode lalu), dan perbaikan bug sync Google Calendar (GAS fallback & retry)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.11.0",
    "versionCode": 41100,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v41100-2344",
    "releaseTitle": "WMS v4.11.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Dashboard Utama WMS Modular Widget: pasang/sembunyikan, drag & drop / geser urutan, ubah ukuran lebar & tinggi, plus 5 widget baru lazy-load (Marketplace, Internal Request, Retur, Mini Analisa Pesanan & Balancing Stok)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.10.1",
    "versionCode": 41001,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v41001-2319",
    "releaseTitle": "WMS v4.10.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Pesanan Manual/Alter dianggap selesai bila salah satu bukti pengiriman (No. Resi atau Jadwal Kirim Store) sudah terisi, mendukung perubahan jasa kirim di tengah proses"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.10.0",
    "versionCode": 41000,
    "buildDate": "26 Desember 2026",
    "buildHash": "wms-261226-v41000-2238",
    "releaseTitle": "WMS v4.10.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Upgrade Internal Request: pencarian produk PhysicalScanInput, sistem Draft & terapkan produk massal, Excel penerima non-SKU + deteksi duplikat HP, jasa kirim manual, tab standar Dalam Pengiriman, dan alur 2-arah stok kosong"
    ],
    "minSupportedVersion": "v2.0.0"
  },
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
