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
};

export const VERSION_HISTORY: VersionInfo[] = [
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
  },
  {
    "version": "v2.86.2",
    "versionCode": 1062,
    "buildDate": "21 Desember 2026",
    "buildHash": "wms-261221-v1062-0702",
    "releaseTitle": "WMS v2.86.2 — Nama & Size Produk di Drill-Down Batal + Fix Batal Pembeli/CS",
    "releaseNotes": [
      "Popup Rincian Batal/Retur dan Export CSV kini menampilkan Nama Produk, Size, SKU & Qty dari Master Produk (0 byte egress)",
      "Fix klasifikasi Dibatalkan oleh Pembeli yang disertai catatan Paket ditarik CS agar tetap masuk Pembeli/Bayar (bukan Internal)",
      "Rebuild snapshot terkompresi mencakup 2.843 pesanan Shopee Juli 2026 yang baru di-import"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.86.1",
    "versionCode": 1061,
    "buildDate": "20 Desember 2026",
    "buildHash": "wms-261220-v1061-2335",
    "releaseTitle": "WMS v2.86.1 — Drill-Down Pembatalan/Retur, Batal Internal Kurir & Semua Kota",
    "releaseNotes": [
      "Analisa Pesanan: breakdown pembatalan & retur per Hari/Minggu/Bulan, expand variasi alasan, popup daftar pesanan + Export CSV (0 byte egress)",
      "Fix klasifikasi Keterlambatan/SLA Penjual (1.249 kasus tidak lagi masuk Pembayaran Gagal) & pemisahan Internal vs Pembeli di Layanan & Kurir",
      "Popup Semua Kota Tujuan (559+ kota) dengan pencarian, filter provinsi, dan pagination 50/hal"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.86.0",
    "versionCode": 1060,
    "buildDate": "20 Desember 2026",
    "buildHash": "wms-261220-v1060-2319",
    "releaseTitle": "WMS v2.86.0 — Snapshot Terkompresi Gzip & Auto-Delta Analisa Pesanan",
    "releaseNotes": [
      "Kompresi lossless seluruh arsip online_orders ke .json.gz (Supabase C analytics-blobs, ~1.9 MB) tanpa mengubah data operasional Supabase B",
      "Auto-Delta Sync: cek watermark ringan (~350B), cache IndexedDB, dan update otomatis saat ada impor pesanan baru",
      "Single Source of Truth codec (orderAnalyticsSnapshotCodec.ts) + CLI tools/build_order_analytics_snapshot.cjs",
      "Tombol 1-klik Kompresi Snapshot di tab Analisa saat ada update baru (tetap 100% Qty-Only)"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.85.1",
    "versionCode": 1051,
    "buildDate": "20 Desember 2026",
    "buildHash": "wms-261220-v1051-2300",
    "releaseTitle": "WMS v2.85.1 — Fix Audit 12/12, 100% Qty-Only Analisa & Balancing, Indikator Pack ✓",
    "releaseNotes": [
      "Analisa Pesanan: filter server-side by order_created_at (fix lonjakan 2026-12-12 827 pesanan terpotong), order=id.asc anti-duplikat, handed_over -> completed, dan kategori Master Produk lookup.category",
      "100% Qty-Only: hapus analisa Value/Rp/AOV dari Analisa Pesanan & hapus toggle Nilai Rp dari Analisa & Balancing Stok",
      "Manual/Alter: tambahkan indikator Pack ✓ pada baris progres dan rapikan tampilan PCK-... di Menunggu Pickup/Drop",
      "Fix TS/runtime v2.85.0: PickingTasksView onNotify & onlineFulfilmentService mergeParsedOnlineWorkbooks"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.85.0",
    "versionCode": 1050,
    "buildDate": "20 Desember 2026",
    "buildHash": "wms-261220-v1050-1224",
    "releaseTitle": "WMS v2.85.0 — Analisa Pesanan Menyeluruh, Impor ZIP/RAR & Auto-Tutup Picking Kadaluarsa",
    "releaseNotes": [
      "Dashboard Analisa Pesanan lintas kanal (Harian, Mingguan, Bulanan, YoY, Layanan Kirim, Pembatalan, Produk & Size Mix, Export Excel)",
      "Dukungan impor pesanan langsung dari arsip .zip dan .rar di Shopee, TikTok/Tokopedia, Website, WooCommerce, dan IG Live",
      "Auto-tutup tugas picking kadaluarsa (aturan 3 kondisi tanpa #OUT palsu), freeze hambatan picking, dan aksi Bersihkan Kadaluarsa",
      "Pemisahan kolom SKU/Produk/Size/Qty di Rekap Cut-Off dan tahap Menunggu Pickup/Drop Manual/Alter"
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.84.5",
    "versionCode": 1045,
    "buildDate": "18 Desember 2026",
    "buildHash": "wms-261218-v1045-1840",
    "releaseTitle": "WMS v2.84.5 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Hilangkan awalan 'Size",
      "' pada stiker QR thermal saat produk tidak memiliki warna terpisah sehingga varian seperti Cherry Blossom atau Pink Ribbon tampil bersih langsung."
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
