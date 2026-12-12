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
  "version": "v2.74.0",
  "versionCode": 940,
  "buildDate": "12 Desember 2026",
  "buildHash": "wms-261212-v940-0526",
  "releaseTitle": "WMS v2.74.0 — Opsi Urutkan Pesanan, Notif Hambatan Ringkas & Toolbar Anti-Terpotong",
  "releaseNotes": [
    "Tambah tombol Urutkan pesanan multi-opsi (No. Urut Terbaru/Terlama, Update, Batas Kirim, Waktu Order), padatkan notif Hambatan Picking menjadi strip 1-baris ringkas, dan rapikan toolbar Inventory & Pesanan agar anti-terpotong."
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.73.0",
    "versionCode": 930,
    "buildDate": "12 Desember 2026",
    "buildHash": "wms-261212-v930-0500",
    "releaseTitle": "WMS v2.73.0 — Alur 5 Tahap Ketat, Tab Semua Berurutan, Auto-Picked & Alert Batal Scan Packing",
    "releaseNotes": [
      "Alur 5 tahap ketat lintas marketplace (Import -> Siap Diproses -> Tugas Picking + Ceklis -> Sedang Diproses -> Packing CCTV -> Menunggu Pickup/Drop -> Serah Terima Kurir -> Selesai)",
      "Auto-picked & auto-resolve hambatan picking untuk pesanan yang sudah packing/dikirim/selesai",
      "Tab Semua berurutan (#1, #2, #3...) dengan paginasi server 50 baris/halaman + filter Batch & Resi di Shopee, TikTok, Website, dan WooCommerce",
      "Kartu peringatan merah pembatalan beserta alasan batal saat scan paket Batal/On Hold/Pengembalian di Scan Packing"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.72.4",
    "versionCode": 924,
    "buildDate": "9 Desember 2026",
    "buildHash": "wms-261209-v924-2016",
    "releaseTitle": "WMS v2.72.4 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan fitur Kloning Gedung di Visual 2D/3D untuk menyalin lantai & properti permanen (pintu, kamar mandi, tangga, jendela, ruangan, partisi) atau kloning penuh tanpa kode rak WMS dari gedung lain seperti Gudang 1 ke Gudang 3"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.72.3",
    "versionCode": 923,
    "buildDate": "9 Desember 2026",
    "buildHash": "wms-261209-v923-0958",
    "releaseTitle": "WMS v2.72.3 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan fitur Kloning Gedung di Visual 2D/3D untuk menyalin lantai & properti permanen (pintu, kamar mandi, tangga, jendela, ruangan, partisi) atau kloning penuh tanpa kode rak WMS dari gedung lain seperti Gudang 1 ke Gudang 3"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.72.2",
    "versionCode": 922,
    "buildDate": "9 Desember 2026",
    "buildHash": "wms-261209-v922-0930",
    "releaseTitle": "WMS v2.72.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan fitur Kloning Gedung di Visual 2D/3D untuk menyalin lantai & properti permanen (pintu, kamar mandi, tangga, jendela, ruangan, partisi) atau kloning penuh tanpa kode rak WMS dari gedung lain seperti Gudang 1 ke Gudang 3"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.72.1",
    "versionCode": 921,
    "buildDate": "9 Desember 2026",
    "buildHash": "wms-261209-v921-0911",
    "releaseTitle": "WMS v2.72.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan fitur Kloning Gedung di Visual 2D/3D untuk menyalin lantai & properti permanen (pintu, kamar mandi, tangga, jendela, ruangan, partisi) atau kloning penuh tanpa kode rak WMS dari gedung lain seperti Gudang 1 ke Gudang 3"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.72.0",
    "versionCode": 920,
    "buildDate": "9 Desember 2026",
    "buildHash": "wms-261209-v920-0828",
    "releaseTitle": "WMS v2.72.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan fitur Kloning Gedung di Visual 2D/3D untuk menyalin lantai & properti permanen (pintu, kamar mandi, tangga, jendela, ruangan, partisi) atau kloning penuh tanpa kode rak WMS dari gedung lain seperti Gudang 1 ke Gudang 3"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.71.2",
    "versionCode": 912,
    "buildDate": "9 Desember 2026",
    "buildHash": "wms-261209-v912-0812",
    "releaseTitle": "WMS v2.71.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan fitur Kloning Gedung di Visual 2D/3D untuk menyalin lantai & properti permanen (pintu, kamar mandi, tangga, jendela, ruangan, partisi) atau kloning penuh tanpa kode rak WMS dari gedung lain seperti Gudang 1 ke Gudang 3"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.71.1",
    "versionCode": 911,
    "buildDate": "9 Desember 2026",
    "buildHash": "wms-261209-v911-0722",
    "releaseTitle": "WMS v2.71.1 — Kloning Struktur & Tata Letak Antar Gedung (2D/3D)",
    "releaseNotes": [
      "Menambahkan fitur Kloning Gedung di Visual 2D/3D untuk menyalin lantai & properti permanen (pintu, kamar mandi, tangga, jendela, ruangan, partisi) atau kloning penuh tanpa kode rak WMS dari gedung lain seperti Gudang 1 ke Gudang 3"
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
