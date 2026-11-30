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
  "version": "v2.46.3",
  "versionCode": 663,
  "buildDate": "30 November 2026",
  "buildHash": "wms-261130-v663-0013",
  "releaseTitle": "WMS v2.46.3 — Pembaruan Sistem & Optimasi Operasional",
  "releaseNotes": [
    "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
    "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
    "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.46.2",
    "versionCode": 662,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v662-1453",
    "releaseTitle": "WMS v2.46.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
      "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
      "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.46.1",
    "versionCode": 661,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v661-1434",
    "releaseTitle": "WMS v2.46.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
      "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
      "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.46.0",
    "versionCode": 660,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v660-1410",
    "releaseTitle": "WMS v2.46.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
      "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
      "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.45.2",
    "versionCode": 652,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v652-1344",
    "releaseTitle": "WMS v2.45.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
      "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
      "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.45.1",
    "versionCode": 651,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v651-1334",
    "releaseTitle": "WMS v2.45.1 — Badge Eksplisit Sumber Fulfilment GUDANG/MKT vs STORE di Tabel Manual Shipment",
    "releaseNotes": [
      "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
      "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
      "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.45.0",
    "versionCode": 650,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v650-1245",
    "releaseTitle": "WMS v2.45.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
      "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
      "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.44.3",
    "versionCode": 643,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v643-1831",
    "releaseTitle": "WMS v2.44.3 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
      "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
      "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.44.2",
    "versionCode": 642,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v642-1113",
    "releaseTitle": "WMS v2.44.2 — Chat Toko Role-Aware, Close Bubble & Filter Notif Kiriman Sendiri",
    "releaseNotes": [
      "Tampilan Admin/Warehouse di menu aksi pesanan kini menampilkan Chat Toko / Tanya Pesanan (bukan Chat Gudang) dengan auto-target akun Store terkait",
      "Menambahkan tombol tutup (×) langsung di bubble Live Chat (Desktop & Mobile) tanpa harus membuka obrolan",
      "Pesan kiriman sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak lagi dihitung belum dibaca atau memunculkan bubble chat"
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
