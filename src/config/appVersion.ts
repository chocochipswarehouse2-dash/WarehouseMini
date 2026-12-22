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
  "version": "v4.0.0",
  "versionCode": 40000,
  "buildDate": "22 Desember 2026",
  "buildHash": "wms-261222-v40000-2341",
  "releaseTitle": "WMS v4.0.0 — Generasi Multi-Gedung, BI Analytics, SemVer Matrix & Tampilan Minimalis",
  "releaseNotes": [
    "Upgrade resmi ke Generasi V4 (v4.0.0) dengan Matriks Standar SemVer (PATCH/MINOR/MAJOR) & versionCode monotonik untuk seluruh agen",
    "Desain ulang pengaturan Tema & Tampilan bergaya minimalis (Tema, Mode Ikut Perangkat, Huruf, Ukuran Teks, Kepadatan Tabel, Warna Grafik ramah buta warna, Animasi & Ikon)",
    "Sinkronisasi satu komponen terpadu di tombol Tema Navbar dan Pengaturan Sistem dengan 0 byte egress"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.92.14",
    "versionCode": 1134,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1134-2326",
    "releaseTitle": "WMS v2.92.14 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.13",
    "versionCode": 1133,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1133-2317",
    "releaseTitle": "WMS v2.92.13 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.12",
    "versionCode": 1132,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1132-2209",
    "releaseTitle": "WMS v2.92.12 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.11",
    "versionCode": 1131,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1131-2109",
    "releaseTitle": "WMS v2.92.11 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.10",
    "versionCode": 1130,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1130-2056",
    "releaseTitle": "WMS v2.92.10 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.9",
    "versionCode": 1129,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1129-2001",
    "releaseTitle": "WMS v2.92.9 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.8",
    "versionCode": 1128,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1128-1939",
    "releaseTitle": "WMS v2.92.8 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.92.7",
    "versionCode": 1127,
    "buildDate": "22 Desember 2026",
    "buildHash": "wms-261222-v1127-1749",
    "releaseTitle": "WMS v2.92.7 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan overlay garis putus-putus Tahun Lalu (YoY) langsung pada grafik Pergerakan Tren Pesanan (Harian/Mingguan/Bulanan, toggle aktif default, lengkap % YoY di Detail Titik)",
      "Menambahkan tombol Sembunyikan (tersimpan lokal) pada banner kuning Cakupan arsip belum penuh dengan tautan tampilkan ulang",
      "Telah menyinkronkan 22/22 pesanan lama yang sudah packing SESUAI ke Menunggu Pickup/Drop"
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
