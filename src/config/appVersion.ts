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
  "version": "v4.24.0",
  "versionCode": 42400,
  "buildDate": "1 Januari 2027",
  "buildHash": "wms-270101-v42400-1424",
  "releaseTitle": "WMS v4.24.0 — Pembaruan Sistem & Optimasi Operasional",
  "releaseNotes": [
    "Optimasi tampilan & alur kerja Mode Berdampingan (Split View): panel adaptif bebas gepeng + pembatas geser (30-70%), input Resi & Deskripsi penuh anti-terpotong, serta jembatan pencarian cepat Tagihan JNE <-> Pesanan Saya"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v4.23.3",
    "versionCode": 42303,
    "buildDate": "30 Desember 2026",
    "buildHash": "wms-261230-v42303-1621",
    "releaseTitle": "WMS v4.23.3 — Filter KPI Interaktif & Fix Chat Langsung Store/Warehouse Cek SJ",
    "releaseNotes": [
      "Menjadikan 4 kartu ringkasan KPI Cek Surat Jalan Store (Total Qty SJ, Qty Fisik Dicek, Selisih Kurang, Selisih Lebih/Ekstra) interaktif sebagai filter daftar produk termasuk mode Sudah Dicek",
      "Perbaikan bug self-DM tombol Chat Langsung saat login @warehouse pada SJ yang diimpor sendiri dan label dinamis Chat Langsung Store / Chat Store",
      "Perbaikan mapping username store di resolveStoreUsernameHint sesuai data live wms_users (chocolvt, chocolwt, chocoblws, chocobpms, chocopnk, chocoepm, chocopim)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.23.2",
    "versionCode": 42302,
    "buildDate": "30 Desember 2026",
    "buildHash": "wms-261230-v42302-1325",
    "releaseTitle": "WMS v4.23.2 — Proteksi Offline Mode Penuh (IndexedDB Outbox, Auto-Sync & Anti-Data-Loss) Cek SJ Store",
    "releaseNotes": [
      "Perbaikan bug fatal kehilangan data wms_system_docs saat jaringan flaky pada storeServicesHubService",
      "Penambahan IndexedDB Draft & Offline Sync Outbox untuk Cek Surat Jalan Store: scan, ubah qty, reset, impor CSV/Excel, dan Simpan tetap berjalan 100% offline dengan auto-sync saat online",
      "Integrasi antrean offline Cek SJ Store ke OfflineProtectionBar global, proteksi beforeunload, serta guard jujur untuk fitur berbasis internet (foto Google Drive & Live Chat)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.23.1",
    "versionCode": 42301,
    "buildDate": "30 Desember 2026",
    "buildHash": "wms-261230-v42301-1317",
    "releaseTitle": "WMS v4.23.1 — Perbaikan Scan, Panel Anomali Ekstra/Lebih & Reset Scan Cek SJ Store",
    "releaseNotes": [
      "Perbaikan scanner Cek Surat Jalan Store agar anti-freeze pada SJ besar (590+ SKU), mendukung suffix Enter & Tab, kamera HP, auto-save draft lokal, dan banner scan terakhir",
      "Penambahan Panel Anomali Atas (Di Luar SJ / Ekstra & Lebih dari SJ) lengkap dengan bunyi peringatan buzzer, hapus item ekstra, dan reset cepat qty lebih",
      "Penambahan tombol Reset Scan dengan konfirmasi aman serta filter status item (Semua/Kurang/Sesuai/Lebih & Ekstra) dan pencarian SKU"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.23.0",
    "versionCode": 42300,
    "buildDate": "29 Desember 2026",
    "buildHash": "wms-261229-v42300-0921",
    "releaseTitle": "WMS v4.23.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Perbaikan kalkulasi periode berjalan HR (batasi evaluasi s/d hari ini, proteksi Sedang Bekerja tanpa false-bolos, mode Akrual Berjalan vs Proyeksi Akhir Periode pada gaji, serta perbaikan edge case KPI & guard Publish/BBK)."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.22.0",
    "versionCode": 42200,
    "buildDate": "29 Desember 2026",
    "buildHash": "wms-261229-v42200-0917",
    "releaseTitle": "WMS v4.22.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Picking Surat Jalan: tambah pilihan Prioritas Warehouse 1 (WH 1 -> WH 2) & Warehouse 2 (WH 2 -> WH 1) sebelum generate lokasi picking (App, WA Grup, Cetak A4) dengan fallback otomatis saat stok kurang/kosong"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.21.0",
    "versionCode": 42100,
    "buildDate": "29 Desember 2026",
    "buildHash": "wms-261229-v42100-0856",
    "releaseTitle": "WMS v4.21.0 — Filter Store, Ranking PIC Store Manual Shipment & Fix Label Periode Parsial",
    "releaseNotes": [
      "Perbaikan deteksi periode parsial (*) pada grafik Bulanan & Mingguan beserta info cakupan tanggal aktual saat terpotong filter rentang (mis. Nov '26* 1/30 hr pada 30 Hari)",
      "Fitur baru Filter Store (Manual/Alter) & sub-tab PIC Store berisi daftar ranking PIC Store terbanyak input Manual Shipment, ringkasan per Store, drill-down pesanan + CSV, dan Sheet 8 Excel"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.20.0",
    "versionCode": 42000,
    "buildDate": "28 Desember 2026",
    "buildHash": "wms-261228-v42000-1935",
    "releaseTitle": "WMS v4.20.0 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Tambah modul Label Paket di Layanan Store (ID Paket manual, pengirim otomatis sesuai Store login, Template/Import CSV & Auto-Fill)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v4.19.7",
    "versionCode": 41907,
    "buildDate": "28 Desember 2026",
    "buildHash": "wms-261228-v41907-1405",
    "releaseTitle": "WMS v4.19.7 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Perbaikan layout cetak Label Thermal A6 (100x150mm): kunci tinggi 1 halaman & bingkai luar, cegah tabrakan No. Telp Pengirim & kolom tabel produk, serta hilangkan margin kanan kosong"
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
