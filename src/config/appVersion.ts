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
  "version": "v2.57.0",
  "versionCode": 770,
  "buildDate": "3 Desember 2026",
  "buildHash": "wms-261203-v770-1826",
  "releaseTitle": "WMS v2.57.0 — Pembaruan Sistem & Optimasi Operasional",
  "releaseNotes": [
    "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
    "Menghapus tombol + Chat Baru ganda di Live Chat",
    "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
    "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.56.0",
    "versionCode": 760,
    "buildDate": "3 Desember 2026",
    "buildHash": "wms-261203-v760-1542",
    "releaseTitle": "WMS v2.56.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.55.1",
    "versionCode": 751,
    "buildDate": "3 Desember 2026",
    "buildHash": "wms-261203-v751-1513",
    "releaseTitle": "WMS v2.55.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.55.0",
    "versionCode": 750,
    "buildDate": "3 Desember 2026",
    "buildHash": "wms-261203-v750-1427",
    "releaseTitle": "WMS v2.55.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.54.4",
    "versionCode": 744,
    "buildDate": "3 Desember 2026",
    "buildHash": "wms-261203-v744-1401",
    "releaseTitle": "WMS v2.54.4 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.54.3",
    "versionCode": 743,
    "buildDate": "3 Desember 2026",
    "buildHash": "wms-261203-v743-1343",
    "releaseTitle": "WMS v2.54.3 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.54.2",
    "versionCode": 742,
    "buildDate": "3 Desember 2026",
    "buildHash": "wms-261203-v742-1255",
    "releaseTitle": "WMS v2.54.2 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.54.1",
    "versionCode": 741,
    "buildDate": "3 Desember 2026",
    "buildHash": "wms-261203-v741-1154",
    "releaseTitle": "WMS v2.54.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan Export Tagihan JNE Finance (PDF Landscape A4 & Excel terformat penuh dengan pilih periode tanggal)",
      "Menghapus tombol + Chat Baru ganda di Live Chat",
      "Audit anti-tabrakan bottom bar mobile (< 1024px) lintas modul",
      "Menyeragamkan semua tab modul ke MobileExpandingTabs dengan tipografi anti-overlap & transisi 60fps"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.54.0",
    "versionCode": 740,
    "buildDate": "3 Desember 2026",
    "buildHash": "wms-261203-v740-0250",
    "releaseTitle": "WMS v2.54.0 — Export Tagihan JNE Finance (PDF & Excel) + Audit UI/UX Tab, Anti-Tabrakan Mobile & Animasi 60fps",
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
