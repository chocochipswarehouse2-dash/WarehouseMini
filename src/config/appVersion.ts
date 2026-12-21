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
  "version": "v2.90.2",
  "versionCode": 1102,
  "buildDate": "21 Desember 2026",
  "buildHash": "wms-261221-v1102-1338",
  "releaseTitle": "WMS v2.90.2 — Audit & Fix Filter Blok F vs Rak F Warehouse 2",
  "releaseNotes": [
    "Memisahkan chip Blok F (STUDIO/SHOPEE/TIKTOK/IGLIVE, 3 rak) dari Rak F Warehouse 2 (F001-F044, 41 rak) — chip F kini tampil mandiri di samping G/H",
    "Teks BLOK F pada input lokasi dipetakan ke __BLOK_F__ agar tidak terpecah menjadi Rak F",
    "Zona rentang bernomor multi-huruf (KF/KG/KH/dst.) wajib alphaNumericPrefix, PERBAIKAN strict tanpa typo CCC006, static list exact match, dan hapus .includes() mentah (HOPE/IK/CC aman)",
    "Audit live 577 lokasi & 19 chip lulus 100% tanpa tumpang tindih (Failed: 0)"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.90.1",
    "versionCode": 1101,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1101-1246",
    "releaseTitle": "WMS v2.90.1 — Serian Utuh Replenish, Fix Search Inventory & Anti-Lag",
    "releaseNotes": [
      "Replenish antar gudang kini mengelompokkan per baseModel (XS->XXL) agar serian size tidak terpotong di tengah model (0 serian pecah di Top-80, Anmei Top & Viorica Top Blue 4/4 utuh) plus pilihan ~80 / ~150 / Semua SKU",
      "Perbaikan bug pencarian Inventory (hope top tidak lagi mencocokkan lokasi S[HOPE]E) via pencocokan field terstruktur tanpa label grup komparasi",
      "Optimasi anti-lag ketik InventoryView: pre-sort sekali per opsi urut, skipRowSpanRecalc saat filter linear, debounce 120ms, dan React.memo(InventoryList)",
      "Update rule permanen GEMINI.md dan skill wms-inventory-area-location-comparison & wms-performance-anti-freeze"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.90.0",
    "versionCode": 1100,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1100-1018",
    "releaseTitle": "WMS v2.90.0 — Kategori Tunggal WH 1/2, Fallback SALE/SPECIAL & Slow Moving Dinamis",
    "releaseNotes": [
      "Aturan tunggal WH 1 (A/B/C/D/E) & WH 2 (H/G/F/I) untuk Putaway, Refill Koli, Isi Rak Kosong, Replenish/Tarik WH 1<->2, Overload & SKU Terpencar",
      "SALE/SPECIAL CONDITIONS diprioritaskan D -> E -> I (aktif) -> Koli WH 2, dan di/ke WH 2 langsung ke Koli WH 2 aktif",
      "ONE SET/SET/JUMPSUIT dicek sebelum BOTTOM agar CLOTHING/ONE SET/SKIRT masuk A/H",
      "Slow Moving dinamis 14/30/60 hari (default 60 hari, gabungan Online+Store dari Supabase C 0 egress DB utama, kecualikan produk baru ytd=0) dapat diubah sewaktu-waktu dari Setup & ketiga modal rekomendasi",
      "Fix hidrasi cloud fetchRackCapacityConfig untuk rackUnits, slowMovingWindowDays, & pickingStrategies"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.89.1",
    "versionCode": 1091,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1091-0951",
    "releaseTitle": "WMS v2.89.1 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Replenish & Tarik 4 mode: WH 2 ke WH 1 (RPL-), Koli ke WH 2 F-J (RP2-), WH 1 ke WH 2 (TRK-), dan WH 2 ke Koli (TK2-) lengkap Tugas Picking & SJ A4 QR #OUT",
      "Setup lokasi mendukung Tag Rak Utama (isMainRack), peran Koli Aktif (R/V/Z/X), Koli Atas (K+Prefix), Koli Perbaikan (CC/DF/PMK/TRANSIT) & preset 1-klik aman",
      "Status Aktif/Non-Aktif penuh zona (I/J) maupun rentang parsial (mis. F025-F048): lokasi kosong disembunyikan total, yang masih berstok tetap tampil berbadge NON-AKTIF"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.89.0",
    "versionCode": 1090,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1090-0926",
    "releaseTitle": "WMS v2.89.0 — Replenish Koli->WH 2, Tag Rak Utama, Peran Koli & Lokasi Non-Aktif",
    "releaseNotes": [
      "Replenish & Tarik 4 mode: WH 2 ke WH 1 (RPL-), Koli ke WH 2 F-J (RP2-), WH 1 ke WH 2 (TRK-), dan WH 2 ke Koli (TK2-) lengkap Tugas Picking & SJ A4 QR #OUT",
      "Setup lokasi mendukung Tag Rak Utama (isMainRack), peran Koli Aktif (R/V/Z/X), Koli Atas (K+Prefix), Koli Perbaikan (CC/DF/PMK/TRANSIT) & preset 1-klik aman",
      "Status Aktif/Non-Aktif penuh zona (I/J) maupun rentang parsial (mis. F025-F048): lokasi kosong disembunyikan total, yang masih berstok tetap tampil berbadge NON-AKTIF"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.88.2",
    "versionCode": 1082,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1082-0904",
    "releaseTitle": "WMS v2.88.2 — Perjelas Label Tag Scan Out via WA Grup",
    "releaseNotes": [
      "Mengubah label header menjadi Tag Scan Out WA dan footer menjadi Tag Scan Out via WA Grup agar tidak disalahartikan sebagai balasan selesai ambil tanpa scan out barang"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.88.1",
    "versionCode": 1081,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1081-0849",
    "releaseTitle": "WMS v2.88.1 — Perapian Format Pesan WA Picking Batch",
    "releaseNotes": [
      "Menyatukan format pesan WA picking Shopee, TikTok, Website, WooCommerce, Manual Shipment, IG Live, dan Blok F memakai tampilan pohon rapi ramah layar HP",
      "Memisahkan bagian AMBIL DI RAK dari TIDAK ADA DI RAK sehingga tidak lagi muncul label Rak STOK KOSONG atau Rak KOSONG (TERPAKAI BATCH LAIN)",
      "Merapikan nomor urut tunggal (#10 bukan #10 - #10), mencegah pengulangan ukuran di nama produk, dan menambahkan pengingat Scan WA di bagian bawah pesan panjang"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.88.0",
    "versionCode": 1080,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1080-0841",
    "releaseTitle": "WMS v2.88.0 — Rekomendasi Replenish & Tarik WH 1 <-> WH 2 + Pusat Alat Kapasitas",
    "releaseNotes": [
      "Engine rekomendasi 2 arah 0-byte egress: Replenish WH 2 ke WH 1 (RPL-) & Tarik WH 1 ke WH 2 (TRK-) berbasis stok kosong/tipis vs melimpah/berlebih",
      "Setiap tugas Replenish/Tarik/Relokasi langsung membuat Tugas Picking di app dan Surat Jalan A4 ber-QR lokal #OUT dengan kolom Rak Asal & Rak Tujuan (tanpa auto-staging)",
      "Seluruh fitur Dashboard Kapasitas dirapikan ke Pusat Alat Kapasitas 3 grup di Desktop & grid 4x2 di Mobile lengkap dengan badge jumlah live SKU"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.87.0",
    "versionCode": 1070,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1070-0838",
    "releaseTitle": "WMS v2.87.0 — Struktur Data Karyawan, Lokasi 3 Gedung & Isolasi Role HR",
    "releaseNotes": [
      "Tgl Bergabung, Jabatan, Gedung Kerja & Status Aktif/Nonaktif (soft-delete) kini tampil di Tabel, Kartu & CSV Karyawan",
      "Direktori karyawan tidak lagi mengirim password & nominal gaji; izin Rekap & Gaji dipisah dari Approval HR",
      "Pengaturan User kini membedakan Tipe Akun (Karyawan Pribadi, Store, Perangkat Bersama, Admin) & cakupan HR/gedung",
      "Jadwal Shift mendukung pilihan gedung harian & validasi GPS absensi otomatis mengikuti gedung shift"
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
