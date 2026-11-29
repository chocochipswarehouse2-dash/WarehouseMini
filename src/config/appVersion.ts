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
  "version": "v2.42.3",
  "versionCode": 623,
  "buildDate": "29 November 2026",
  "buildHash": "wms-261129-v623-1107",
  "releaseTitle": "WMS v2.42.3 — Fix Kolom Aksi Tabel Shopee Terpotong & Guardrail Anti-Clipping",
  "releaseNotes": [
    "Tag Scan WA pada SJ Picking A4 kini berupa QR Code siap scan + urutan kolom No",
    "SKU",
    "Lokasi",
    "Nama Produk",
    "Qty",
    "Ceklis & sortir prioritas lokasi",
    "Lembar Ceklis Admin A4 dipisah per blok ekspedisi dengan kolom SKU, Lokasi, dan Nama Produk terpisah",
    "Pesanan Instan/Same Day ber-resi otomatis masuk tab Menunggu Pickup",
    "Tab Pending manual dengan keterangan kendala + auto-pindah Selesai / notif TAHAN saat update impor"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.42.2",
    "versionCode": 622,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v622-0955",
    "releaseTitle": "WMS v2.42.2 — Fix Impor Perlu Dikirim (PGRST102), Tabel Fluid, Detail Keuangan & Modal Cetak Ulang Batch",
    "releaseNotes": [
      "Tag Scan WA pada SJ Picking A4 kini berupa QR Code siap scan + urutan kolom No",
      "SKU",
      "Lokasi",
      "Nama Produk",
      "Qty",
      "Ceklis & sortir prioritas lokasi",
      "Lembar Ceklis Admin A4 dipisah per blok ekspedisi dengan kolom SKU, Lokasi, dan Nama Produk terpisah",
      "Pesanan Instan/Same Day ber-resi otomatis masuk tab Menunggu Pickup",
      "Tab Pending manual dengan keterangan kendala + auto-pindah Selesai / notif TAHAN saat update impor"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.42.1",
    "versionCode": 621,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v621-0902",
    "releaseTitle": "WMS v2.42.1 — Pindah Rekomendasi Stok Store ke Kolom Lokasi",
    "releaseNotes": [
      "Tag Scan WA pada SJ Picking A4 kini berupa QR Code siap scan + urutan kolom No",
      "SKU",
      "Lokasi",
      "Nama Produk",
      "Qty",
      "Ceklis & sortir prioritas lokasi",
      "Lembar Ceklis Admin A4 dipisah per blok ekspedisi dengan kolom SKU, Lokasi, dan Nama Produk terpisah",
      "Pesanan Instan/Same Day ber-resi otomatis masuk tab Menunggu Pickup",
      "Tab Pending manual dengan keterangan kendala + auto-pindah Selesai / notif TAHAN saat update impor"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.42.0",
    "versionCode": 620,
    "buildDate": "29 November 2026",
    "buildHash": "wms-261129-v620-0848",
    "releaseTitle": "WMS v2.42.0 — Revisi Alur Fulfilment Online, Scan Serah Terima Kurir & Tabel 11 Kolom",
    "releaseNotes": [
      "Tag Scan WA pada SJ Picking A4 kini berupa QR Code siap scan + urutan kolom No",
      "SKU",
      "Lokasi",
      "Nama Produk",
      "Qty",
      "Ceklis & sortir prioritas lokasi",
      "Lembar Ceklis Admin A4 dipisah per blok ekspedisi dengan kolom SKU, Lokasi, dan Nama Produk terpisah",
      "Pesanan Instan/Same Day ber-resi otomatis masuk tab Menunggu Pickup",
      "Tab Pending manual dengan keterangan kendala + auto-pindah Selesai / notif TAHAN saat update impor"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.41.3",
    "versionCode": 613,
    "buildDate": "28 November 2026",
    "buildHash": "wms-261128-v613-2325",
    "releaseTitle": "WMS v2.41.3 — Database Supabase Khusus Fulfilment Online",
    "releaseNotes": [
      "Tag Scan WA pada SJ Picking A4 kini berupa QR Code siap scan + urutan kolom No",
      "SKU",
      "Lokasi",
      "Nama Produk",
      "Qty",
      "Ceklis & sortir prioritas lokasi",
      "Lembar Ceklis Admin A4 dipisah per blok ekspedisi dengan kolom SKU, Lokasi, dan Nama Produk terpisah",
      "Pesanan Instan/Same Day ber-resi otomatis masuk tab Menunggu Pickup",
      "Tab Pending manual dengan keterangan kendala + auto-pindah Selesai / notif TAHAN saat update impor"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.41.2",
    "versionCode": 612,
    "buildDate": "28 November 2026",
    "buildHash": "wms-261128-v612-2300",
    "releaseTitle": "WMS v2.41.2 — Auto-Sync Pesanan Ber-Resi Existing ke Menunggu Pickup/Drop",
    "releaseNotes": [
      "Tag Scan WA pada SJ Picking A4 kini berupa QR Code siap scan + urutan kolom No",
      "SKU",
      "Lokasi",
      "Nama Produk",
      "Qty",
      "Ceklis & sortir prioritas lokasi",
      "Lembar Ceklis Admin A4 dipisah per blok ekspedisi dengan kolom SKU, Lokasi, dan Nama Produk terpisah",
      "Pesanan Instan/Same Day ber-resi otomatis masuk tab Menunggu Pickup",
      "Tab Pending manual dengan keterangan kendala + auto-pindah Selesai / notif TAHAN saat update impor"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.41.1",
    "versionCode": 611,
    "buildDate": "28 November 2026",
    "buildHash": "wms-261128-v611-2243",
    "releaseTitle": "WMS v2.41.1 — QR Code Picking, Ceklis Per Ekspedisi, Menunggu Pickup & Pending",
    "releaseNotes": [
      "Tag Scan WA pada SJ Picking A4 kini berupa QR Code siap scan + urutan kolom No",
      "SKU",
      "Lokasi",
      "Nama Produk",
      "Qty",
      "Ceklis & sortir prioritas lokasi",
      "Lembar Ceklis Admin A4 dipisah per blok ekspedisi dengan kolom SKU, Lokasi, dan Nama Produk terpisah",
      "Pesanan Instan/Same Day ber-resi otomatis masuk tab Menunggu Pickup",
      "Tab Pending manual dengan keterangan kendala + auto-pindah Selesai / notif TAHAN saat update impor"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.41.0",
    "versionCode": 610,
    "buildDate": "28 November 2026",
    "buildHash": "wms-261128-v610-2210",
    "releaseTitle": "WMS v2.41.0 — Fulfilment Shopee Fase 2 (Nomor Urut, Ceklis & Live Picking)",
    "releaseNotes": [
      "Sortir 3 tingkat & Nomor Urut Harian per blok ekspedisi",
      "Modal terpadu Cetak Lembar Ceklis A4 + Kirim Tugas Picking (App/WA/Print SJ A4) dengan auto-pindah ke Sedang Diproses",
      "Koneksi live badge Picked & Ringkasan Short Pick + info stok store maks 3",
      "Countdown batas kirim, lokasi rak live inline, aksen warna ekspedisi, pisah tab Selesai & Batal, & fix auto-update impor"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.40.0",
    "versionCode": 600,
    "buildDate": "28 November 2026",
    "buildHash": "wms-261128-v600-1257",
    "releaseTitle": "WMS v2.40.0 — Fulfilment Pesanan Online (Jalur C Fase 1)",
    "releaseNotes": [
      "Impor Shopee Dual-Mode (Tab Perlu Dikirim cepat & Tab Semua audit batal ke TAHAN)",
      "Pengaman pesanan hilang (Perlu Dicek), deteksi Pre-order & item hadiah/kemasan non-SKU",
      "Sinkronisasi cloud multi-user + IndexedDB cache & watermark gate + Pengaturan Fulfilment"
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
