---
name: wms-data-evaluation-double-check
description: Mandatory data evaluation, cross-table verification, and full-population double-check protocol for ALL WMS coding agents (AI Studio & Antigravity) before claiming any formula, report, payroll, inventory, or operational sync is accurate.
---

# WMS Data Evaluation & Double-Check Guardrails (Wajib Semua Agen)

Skill permanen ini ditanamkan setelah pelajaran nyata pada **audit penggajian periode November 2026 (`v2.50.2`)**, di mana analisis kode statis semata meloloskan 5 anomali data & logika nyata lintas karyawan (cuti Sasi Novita 4 hari & Navi Ilyah 2 hari tertimpa presensi manual `08:00–17:00`, duplikat + salah nominal lembur Sasi Novita `Rp 120.000` pada `30 Okt`, mismatch `jam_masuk` `09:06` vs catatan tap WMS `07:59` pada Navi & Novi `19 Nov`, false-late 1 menit karena status lama `Terlambat`, serta karyawan baru tanpa `tgl_bergabung`).

---

## 1. Prinsip Zero-Assumption Verification (Larangan Klaim Statis)
1. **DILARANG mengklaim fitur/rumus "sudah benar" hanya dari membaca kode.** Setiap perubahan atau audit pada perhitungan (Gaji/Payroll, KPI, Stok, Stock Opname, Picking, Pengecekan SJ, Rekap JNE, Produksi) **WAJIB dievaluasi langsung pada data aktual atau uji skenario end-to-end** dengan menjalankan kalkulasi nyata terhadap dataset periode terkait.
2. **Audit Seluruh Populasi (Bukan 1 Sampel):** Saat pengguna melaporkan kejanggalan pada 1 entitas contoh (misalnya 1 karyawan, 1 SJ, atau 1 SKU), agen **WAJIB mengaudit seluruh populasi dalam periode/modul yang sama** untuk menemukan entitas lain yang terkena pola bug atau anomali serupa.

---

## 2. Checklist 5-Titik Double-Check Lintas Tabel (Wajib Dijalankan)
Sebelum menyelesaikan evaluasi atau modifikasi kalkulasi data, periksa 5 titik berikut:

1. **Konflik Antar Sumber Kebenaran (Cross-Table Conflict):**
   - HR: Apakah tanggal `perijinan_cuti` berstatus `Disetujui` tertimpa baris `presensi` `Hadir` (terutama input manual bulat `08:00:00–17:00:00`) atau `roster_shift`?
   - Gudang: Apakah `picking_list` cocok dengan `log_produk` (`#OUT [invoice_picking]`) dan `stok_real_fisik`?
   - Produksi (`AuditHitungUlangTab` `v2.50.9`): Tabel `penerimaan_produksi` Supabase tidak memiliki kolom `recount_*`; seluruh hasil hitung ulang tersimpan di `wms_system_docs` (`recount_audit_results`) + `wms_settings.recount_audit_map`. Dilarang menganggap baris `it.recount_qty === undefined` sebagai belum diaudit tanpa mencocokkan `auditRec.total_asli` dan `auditRec.variants` (dengan normalisasi `ALL SIZE`/`DEFAULT`/`-`), dan periksa rantai `history` sebelum menawarkan pemulihan Auto-Gabung (abaikan kode yang sudah diaudit ulang manual setelahnya seperti `8783`).
2. **Duplikat & Inkonsistensi Nominal/Kuantitas:**
   - Cek record duplikat pada `(nik, tanggal, jam_mulai, jam_selesai)` di `lembur`, atau `total_lembur !== durasi_jam × rate_lembur`.
   - Cek duplikat `invoice_picking`, `no_pesanan`, atau `no_resi`.
3. **Konsistensi Timestamp & Catatan Log:**
   - Bandingkan kolom `jam_masuk` terhadap timestamp asli di `catatan` (`Presensi Masuk via WMS (HH:mm:ss)`).
   - Deteksi tap ganda mencurigakan (`|jam_pulang - jam_masuk| < 5 menit`).
   - Pastikan tap presensi masuk ulang tidak pernah menimpa `jam_masuk` yang lebih awal.
4. **Prioritas Jadwal & Toleransi Aturan Bisnis:**
   - Keterlambatan wajib dihitung terhadap jadwal **Roster aktual** dengan toleransi **15 menit** (`diff > 15 ? diff : 0`), bukan dikalahkan oleh flag `status = 'Terlambat'` lama dari shift yang salah.
   - Potongan tidak masuk kerja wajib memakai **Prorate Tetap 26 Hari** (`Jumlah Hari Tidak Masuk / 26 × Gaji Pokok`).
5. **Kelengkapan Atribut Master & Guardrail Edge Case:**
   - Cek `tgl_bergabung` yang masih `null` pada karyawan baru yang baru mulai tap presensi di tengah periode (mencegah puluhan hari Pra-Join terpotong sebagai Bolos).
   - Cek batas cut-off tanggal (`26 bulan lalu s/d 25 bulan berjalan` untuk HR; batas tanggal hari berjalan agar tanggal masa depan tidak dihitung Alpha).

---

## 3. Aturan Pemisahan Perbaikan (Safe Remediation)
- **Bug di Kode Sistem:** Perbaiki langsung di kode dan tanamkan **detektor audit otomatis (0 byte egress tambahan)** agar anomali serupa langsung terlihat di UI.
- **Anomali Data Historis di Database Produksi:** **DILARANG diam-diam menghapus atau menimpa data produksi Supabase tanpa persetujuan pengguna.** Selalu tampilkan temuan lengkap per entitas/tanggal/ID secara transparan, sediakan tombol pemulihan aman 1-klik di UI (khusus Admin), atau tunggu konfirmasi eksplisit sebelum melakukan koreksi data DB.

---

## 4. Kepatuhan Egress Saat Evaluasi
- Semua pemeriksaan/audit otomatis di frontend **WAJIB 0 byte egress tambahan** — cukup olah array data yang sudah dimuat pada tab aktif di memori (dilarang menambah query Supabase baru untuk audit).
