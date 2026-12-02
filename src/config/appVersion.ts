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
  "version": "v2.51.0",
  "versionCode": 710,
  "buildDate": "2 Desember 2026",
  "buildHash": "wms-261202-v710-1159",
  "releaseTitle": "WMS v2.51.0 — Pusat Resolusi: Audit Modal Pengaturan, Link Spreadsheet & Tabel/Kartu Seragam Pesanan Saya",
  "releaseNotes": [
    "Audit tampilan & ukuran modal Pengaturan Email & Pusat Resolusi agar anti-terpotong",
    "Tambah opsi Link Google Spreadsheet & tombol Export Data CSV di Retur Barang",
    "Desain ulang tabel/kartu & toolbar Retur Barang seragam tema Pesanan Saya (12-kolom rowSpan, Sticky Header, Mobile Compact List, & Action Sheet)"
  ],
  "minSupportedVersion": "v2.0.0"
};

export const VERSION_HISTORY: VersionInfo[] = [
  {
    "version": "v2.50.9",
    "versionCode": 709,
    "buildDate": "2 Desember 2026",
    "buildHash": "wms-261202-v709-0743",
    "releaseTitle": "WMS v2.50.9 — Akurasi Batch Susulan & Pemulihan Audit Hitung Ulang",
    "releaseNotes": [
      "Perbaikan false-positive Batch Susulan 97 kode di Audit Hitung Ulang karena tabel penerimaan_produksi tidak memiliki kolom recount_qty.",
      "Membaca varian hasil audit cloud (recount_audit_results) & menyelaraskan filter Belum/Selisih/Klop dengan qty_nota.",
      "Menambahkan detektor & pemulihan aman 1-klik (Pulihkan N) untuk 39 kode yang sempat tertimpa Auto-Gabung."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.50.8",
    "versionCode": 708,
    "buildDate": "2 Desember 2026",
    "buildHash": "wms-261202-v708-0551",
    "releaseTitle": "WMS v2.50.8 — Akurasi Hitungan JNE Rekap & Anti-Reload Tab Pesanan Saya",
    "releaseNotes": [
      "Memperbaiki bug penghitungan ganda Perlu Isi Deskripsi dan persentase 100% palsu di Rekap Tagihan JNE (JNEmember & JNECorporated)",
      "Menerapkan Lazy Visited-Tab Keep-Alive di PesananSayaView serta menjeda countdown timer tab tersembunyi agar pindah antar tab kanal tidak memuat ulang data dan stok."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.50.7",
    "versionCode": 707,
    "buildDate": "2 Desember 2026",
    "buildHash": "wms-261202-v707-0522",
    "releaseTitle": "WMS v2.50.7 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menambahkan opsi pilih cetak salah satu atau subset Surat Jalan (Cetak SJ Ini Saja / checklist pilihan SJ) di modal Picking Massal (DistribusiPickingModal) serta mengecualikan otomatis SJ Pengecekan bertipe Penerimaan (tujuan Warehouse/Gudang/Pusat) dari tombol Picking dan Cetak SJ A4 di Antrean Draft maupun Riwayat Pengecekan SJ."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.50.6",
    "versionCode": 706,
    "buildDate": "2 Desember 2026",
    "buildHash": "wms-261202-v706-0339",
    "releaseTitle": "WMS v2.50.6 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menolak otomatis pengajuan/edit/approval lembur duplikat atau beririsan jam di tanggal sama, lembur menabrak jam kerja shift (mis. 06:00-09:00 pada Shift 1 08:00-17:00), lembur di tanggal Cuti/Izin/Sakit aktif, durasi tidak wajar (>12 jam), serta cuti ganda/terbalik; menyinkronkan otomatis total_lembur = durasi × rate saat edit; memperluas detektor audit payroll; serta menanamkan skill permanen wms-hr-integrity-guardrails."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.50.5",
    "versionCode": 705,
    "buildDate": "2 Desember 2026",
    "buildHash": "wms-261202-v705-0259",
    "releaseTitle": "WMS v2.50.5 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menolak otomatis pengajuan/edit/approval lembur duplikat atau beririsan jam di tanggal sama, lembur menabrak jam kerja shift (mis. 06:00-09:00 pada Shift 1 08:00-17:00), lembur di tanggal Cuti/Izin/Sakit aktif, durasi tidak wajar (>12 jam), serta cuti ganda/terbalik; menyinkronkan otomatis total_lembur = durasi × rate saat edit; memperluas detektor audit payroll; serta menanamkan skill permanen wms-hr-integrity-guardrails."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.50.4",
    "versionCode": 704,
    "buildDate": "2 Desember 2026",
    "buildHash": "wms-261202-v704-0151",
    "releaseTitle": "WMS v2.50.4 — Pembaruan Sistem & Optimasi Operasional",
    "releaseNotes": [
      "Menolak otomatis pengajuan/edit/approval lembur duplikat atau beririsan jam di tanggal sama, lembur menabrak jam kerja shift (mis. 06:00-09:00 pada Shift 1 08:00-17:00), lembur di tanggal Cuti/Izin/Sakit aktif, durasi tidak wajar (>12 jam), serta cuti ganda/terbalik; menyinkronkan otomatis total_lembur = durasi × rate saat edit; memperluas detektor audit payroll; serta menanamkan skill permanen wms-hr-integrity-guardrails."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.50.3",
    "versionCode": 703,
    "buildDate": "2 Desember 2026",
    "buildHash": "wms-261202-v703-0031",
    "releaseTitle": "WMS v2.50.3 — HR: Validasi Preventif Lembur & Cuti + Skill Integritas HR",
    "releaseNotes": [
      "Menolak otomatis pengajuan/edit/approval lembur duplikat atau beririsan jam di tanggal sama, lembur menabrak jam kerja shift (mis. 06:00-09:00 pada Shift 1 08:00-17:00), lembur di tanggal Cuti/Izin/Sakit aktif, durasi tidak wajar (>12 jam), serta cuti ganda/terbalik; menyinkronkan otomatis total_lembur = durasi × rate saat edit; memperluas detektor audit payroll; serta menanamkan skill permanen wms-hr-integrity-guardrails."
    ],
    "minSupportedVersion": "v2.0.0"
  },
  {
    "version": "v2.50.2",
    "versionCode": 702,
    "buildDate": "2 Desember 2026",
    "buildHash": "wms-261202-v702-0004",
    "releaseTitle": "WMS v2.50.2 — HR Payroll: Audit & Double-Check Otomatis + Guardrail Evaluasi Data",
    "releaseNotes": [
      "Menambahkan detektor Evaluasi & Double-Check Data lintas tabel otomatis (0 byte egress) di Kalkulasi Gaji & Slip Gaji lengkap dengan tombol pemulihan 1-klik (konflik cuti tertimpa presensi, duplikat/salah nominal lembur, mismatch jam masuk WMS, & tgl_bergabung kosong), memperbaiki bug false-late <= 15 menit & overwrite tap masuk ganda, serta menanamkan skill evaluasi data permanen untuk seluruh agen."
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
