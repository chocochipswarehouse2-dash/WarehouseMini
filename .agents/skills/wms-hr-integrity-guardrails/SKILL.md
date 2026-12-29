---
name: wms-hr-integrity-guardrails
description: Permanent HR Attendance, Overtime (Lembur), Leave (Cuti/Izin/Sakit), Shift Roster, and Payroll integrity guardrails for ALL WMS coding agents (AI Studio & Antigravity). Enforces strict preventive validation, cross-table consistency, and 0-byte-egress audit rules.
---

# WMS HR Integrity & Validation Guardrails (Wajib Semua Agen)

Skill permanen ini mengunci seluruh aturan bisnis kritis untuk modul HR (`LemburCutiView`, `HrApprovalView`, `HrRekapView`, `PresensiView`, `RosterShiftView`, `KaryawanView`, `hrValidationUtils.ts`, `hrPayrollUtils.ts`, `kpiCalculator.ts`, `supabase.ts`). Semua agen coding WAJIB menjaga invarian di bawah ini saat menambah atau mengubah fitur HR apa pun.

---

## 1. Aturan Validasi Wajib Lembur (`validateLemburSubmission` — UI + Service Layer)
Validasi harus dijalankan **ganda**: instan di UI (0 byte egress dari state memori) **DAN** di lapisan service (`submitLemburRecord` / `updateLemburRecord`) agar tidak bisa ditembus dari tab ganda maupun komponen lain:

1. **Tolak Duplikat & Bentrok Jam di Tanggal Sama (`OVERLAP_EXISTING_LEMBUR`)**:
   - Karyawan tidak boleh mengajukan/mengedit lembur pada tanggal yang sama jika jamnya **identik atau beririsan (overlap)** dengan lembur aktif lain (`Diajukan` atau `Disetujui`; status `Ditolak`/`Dibatalkan` diabaikan).
   - Dua sesi lembur terpisah di hari yang sama tetap diperbolehkan selama **tidak beririsan** (mis. `06:00–08:00` sebelum shift dan `17:00–19:00` sesudah shift).
2. **Tolak Lembur Menabrak Jam Kerja Shift (`OVERLAP_WORK_SHIFT`) + Pengecualian Ketat Lembur Jam Istirahat (`[LEMBUR ISTIRAHAT]`)**:
   - Jam kerja shift diambil berurutan dari `roster_shift` -> `master_shift` (`Shift 1: 08:00–17:00`, `Shift 2: 09:00–18:00`, `Shift 3a: 12:00–21:00`, `Shift 3b: 11:00–20:00`) -> fallback `presensi.shift`.
   - Jika lembur beririsan sedikit pun dengan jam kerja shift (contoh: jadwal `Shift 1 08:00–17:00`, input lembur `06:00–09:00` -> irisan `08:00–09:00`), **SISTEM WAJIB MENOLAK** baik saat pengajuan karyawan, saat edit Admin, maupun saat tombol **Setujui** diklik Admin.
   - **Pengecualian Tunggal — Mode Lembur Jam Istirahat (`[LEMBUR ISTIRAHAT]`, 0 migrasi skema SQL)**: Lembur di dalam jam kerja shift HANYA boleh lolos ke antrean **Approval Atasan (`Diajukan`)** apabila seluruh syarat berikut terpenuhi sekaligus:
     1. Ditandai eksplisit sebagai **Lembur Jam Istirahat** (`isBreakOvertime: true` / prefix `[LEMBUR ISTIRAHAT]` di `deskripsi`).
     2. Durasi **maksimal 1 jam (`<= 60` menit)**.
     3. Rentang jam **sepenuhnya berada di dalam jam kerja shift** (contoh sah: `12:00–13:00` pada Shift 1 `08:00–17:00`). Jam yang melebihi 1 jam (`12:00–14:00`) atau menyeberang batas awal/akhir shift (`06:00–09:00`, `07:30–08:30`) **WAJIB TETAP DITOLAK (`INVALID_BREAK_OVERTIME`)** meski checkbox dicentang.
     4. Pada kartu Approval (`HrApprovalView`) wajib tampil badge indigo **`Lembur Jam Istirahat (Perlu Cek Atasan)`** agar Admin dapat meninjau & memutuskan Setujui/Tolak. Rekaman `[LEMBUR ISTIRAHAT]` yang sah & disetujui dikecualikan dari false-alarm `LEMBUR_OVERLAP_WORK` di audit payroll.
   - Hari berjadwal `OFF` / `Libur` tidak memiliki jam kerja reguler sehingga lembur tetap sah di hari libur.
3. **Tolak Lembur di Hari Cuti / Izin / Sakit Aktif (`CONFLICT_ACTIVE_CUTI`)**:
   - Jika karyawan memiliki pengajuan `Cuti`, `Izin`, atau `Sakit` berstatus `Diajukan`/`Disetujui` (selain `Ijin Pulang Cepat`) atau roster bertuliskan Cuti/Izin/Sakit pada tanggal tersebut, lembur **WAJIB DITOLAK**.
4. **Tolak Durasi Tidak Wajar / Jam Terbalik & Pembulatan Lembur 30 Menit (`INVALID_LEMBUR_DURATION`)**:
   - Jam mulai === jam selesai (`durasi <= 0`) atau `durasi > 12 jam` dalam 1 pengajuan **WAJIB DITOLAK** (mencegah salah ketik jam terbalik yang dihitung lintas tengah malam 20+ jam).
   - **Pembulatan Lembur Payroll (`roundLemburMinutesToHours` / `roundLemburDurationHours`)**: sisa menit **`>= 30 menit` dibulatkan ke atas menjadi `+1 jam` penuh** (mis. 30–59 mnt → `1 jam`, 1j 30m → `2 jam`), sedangkan **di bawah `30 menit` dihitung `0 jam`** (mis. 0–29 mnt → `0 jam`, 1j 29m → `1 jam`). `validateLemburSubmission` menolak pengajuan baru `< 30 menit` (`MIN_LEMBUR_UNCOUNTED_MINUTES = 30`, `MIN_LEMBUR_DURATION_MINUTES = 30`), dan `buildDetailedHrReport` menghitung ulang durasi bayar + nominal lembur memakai pembulatan tersebut (termasuk data lama `0,5 jam` / `< 30 menit`).
5. **Kunci Tutup Buku Periode Gaji Published (`PUBLISHED_PAYROLL_LOCKED`) & Guardrail Backdate**:
   - **Tutup Buku Otomatis**: Gunakan indeks SWR-cached `fetchPublishedPayslipIndex()` (`hr_published_payslips_index` ~500B) lewat `findLockedPublishedPeriod()`. Jika tanggal lembur/cuti masuk rentang periode gaji yang Slip Gajinya **sudah di-Publish** untuk NIK tersebut (`publishedNiks`), sistem **WAJIB MENOLAK** pengajuan baru, edit, persetujuan (ACC), pembatalan, reset, maupun penghapusan sampai HR membatalkan publish periode tersebut di menu **Rekap & Gaji**.
   - **Batas Mundur Tanggal (Backdate)**: Pengajuan mandiri karyawan untuk tanggal **`> 31 hari`** ke belakang **WAJIB DITOLAK (`BACKDATE_LIMIT_EXCEEDED`)**; tanggal **`> 3 hari`** ke belakang memunculkan peringatan kuning **`Pengajuan Susulan (H+N)`** (`BACKDATE_WARNING`) di form & kartu Approval. Admin tetap bisa melakukan koreksi historis (selama periode belum Tutup Buku Published) dengan tanda peringatan `H+N`.
6. **Sinkronisasi Mutlak `total_lembur = Math.round(durasi_jam × rate_lembur)`**:
   - Setiap kali `jam_mulai`, `jam_selesai`, atau `durasi_jam` dibuat/diedit (termasuk di modal Edit `HrApprovalView` dan di `updateLemburRecord`), `total_lembur` **WAJIB dihitung ulang otomatis** agar mustahil terjadi nominal basi (seperti `3 jam × Rp 10.000` tersimpan `Rp 120.000`).
7. **Peringatan Cerdas Non-Blocking Saat Approval (`NO_PRESENSI_WARNING` & `OUTSIDE_PRESENSI_WINDOW`)**:
   - Tampilkan peringatan kuning di form & kartu Approval jika belum ada absen datang pada tanggal lembur, atau jam lembur mulai > 15 menit lebih awal dari tap datang / selesai > 15 menit melewati tap pulang aktual, agar Admin wajib cek bukti kerja sebelum ACC.

---

## 2. Aturan Validasi Wajib Cuti / Izin / Sakit (`validateCutiSubmission`)
1. **Tolak Tanggal Terbalik (`INVALID_CUTI_RANGE`)**: `tgl_selesai < tgl_mulai` wajib ditolak (dilarang memakai `Math.abs` yang menyamarkan tanggal terbalik).
2. **Tolak Cuti/Izin Ganda atau Beririsan (`OVERLAP_EXISTING_CUTI`)**: Dilarang mengajukan cuti/izin/sakit penuh di tanggal yang sudah memiliki pengajuan aktif (`Diajukan`/`Disetujui`).
3. **Tolak Cuti di Tanggal yang Sudah Ada Lembur Aktif (`CONFLICT_ACTIVE_LEMBUR`)**: Mencegah konflik silang Cuti + Lembur pada hari yang sama.
4. **Kunci Tutup Buku Periode Gaji Published (`PUBLISHED_PAYROLL_LOCKED`)**: Menolak pengajuan, edit, ACC, pembatalan, reset, maupun hapus cuti bila rentang tanggal beririsan dengan periode Slip Gaji yang sudah di-Publish untuk NIK tersebut.
5. **Proteksi Penimpaan Cuti oleh Presensi Manual**: Admin wajib diperingatkan tegas jika mencoba mengubah status tanggal `Cuti`/`Izin`/`Sakit` menjadi `Hadir` di `HrRekapView`, dan detektor `CUTI_CONFLICT` harus selalu aktif menangkap baris `presensi` manual `08:00–17:00` yang menimpa `perijinan_cuti` `Disetujui`.

---

## 3. Aturan Integritas Presensi, KPI & Penggajian
1. **Anti-Overwrite Tap Masuk Ganda (`submitPresensiRecord`) vs Edit Manual Admin (`updatePresensiRecord`)**:
   - Tap masuk WMS kedua di hari yang sama (`Presensi Masuk via WMS` tanpa `jam_pulang`) **DILARANG menimpa `jam_masuk` & `catatan` tap pagi pertama** (`submitPresensiRecord`).
   - Edit manual Admin/HR di **Riwayat Log Presensi** (`PresensiView.tsx`, `HrRekapView.tsx`, `RosterShiftView.tsx`) **WAJIB memanggil `updatePresensiRecord(id, payload)`**, **BUKAN** `submitPresensiRecord` — karena `submitPresensiRecord` akan menimpa ulang `jam_masuk`/`catatan` lama (via `isDuplicateWmsCheckIn`), menolak penghapusan jam (`|| existing.jam_*`), dan menghitung ulang status telat secara paksa.
   - `updatePresensiRecord` wajib menyaring kolom non-DB (seperti `nama`), menormalkan `""`/`"-"` -> `null` dan `.` -> `:`, serta memverifikasi baris hasil via `.select(...).maybeSingle()`. UI input waktu wajib memakai `<input type="time" step="1">` agar nilai `HH:mm:ss` valid saat diedit.
2. **Toleransi Keterlambatan Ketat `<= 15` Menit**: Evaluasi telat wajib memakai jadwal **Roster aktual**; jika `selisih <= 15` menit maka menit terlambat **selalu `0`** meski kolom `status` lama berlabel `Terlambat`.
3. **Siklus Gaji & Prorate Tidak Masuk Kerja**:
   - Cut-off gaji wajib **26 bulan lalu s/d 25 bulan berjalan** (kalender jadwal shift Roster tetap tanggal 1 s/d akhir bulan).
   - Potongan tidak masuk kerja (Alpha & Cuti/Izin/Sakit unpaid) wajib memakai **Prorate Tetap 26 Hari**: `Math.round((Jumlah Hari Tidak Masuk / 26) × Gaji Pokok)`.
   - Datang tapi tidak absen pulang: denda tetap `Rp 10.000`, gaji harian tetap dibayar.
   - Akumulasi telat `> 30 menit/bulan`: denda `Rp 5.000/hari` untuk hari telat yang melampaui batas toleransi.
4. **Karyawan Baru Mid-Period (`tgl_bergabung`)**: Karyawan yang baru mulai tap di tengah periode namun `tgl_bergabung` masih kosong wajib ditandai warning `MISSING_JOIN_DATE` agar HR segera mengisi `tgl_bergabung` (mengaktifkan status `Pra-Join` & prorata proporsional).
5. **0 Byte Egress Tambahan untuk Audit & UI Validation**: Seluruh validasi realtime di form/approval dan detektor `auditWarnings` di `calculateMonthlyPayroll` wajib mengolah data memori (0 query ekstra saat render/ketik). Query targeted di service hanya boleh jalan saat user klik **Submit** (<= 4 query ringan 1 karyawan + 1 tanggal).

---

## 4. Isolasi Akun, Pemisahan Izin Payroll, Soft-Delete & Lokasi Kerja 3 Gedung (`v2.87.0`)
1. **Zero-Leak Direktori vs Payroll**: `fetchKaryawanDirectory` **DILARANG** menarik `password`, `gaji_pokok`, `tunjangan`, `rate_lembur`, atau `saldo_kasbon`. Nominal kompensasi hanya boleh ditarik via `fetchKaryawanPayrollMaster()` untuk pengguna berizin `action_hr_view_salary` atau Superadmin.
2. **PATCH Aman saat Edit Karyawan**: `upsertKaryawanRecord(data, { isEditing: true, includeSalaryFields })` **WAJIB** menggunakan `PATCH` dan tidak menyertakan `password` kosong maupun kolom gaji saat `includeSalaryFields === false` agar password/gaji eksisting tidak pernah tertimpa `'123456'` atau `0`.
3. **Soft-Delete Wajib (`deactivateKaryawanRecord`)**: Nonaktifkan karyawan lewat `status_aktif = false` & `tgl_keluar = YYYY-MM-DD` (dilarang menghapus permanen karyawan berhistori karena `ON DELETE CASCADE` akan menghapus histori absensi/lembur/cuti/gaji).
4. **Tipe Akun (`account_type`), Scope HR & Split Izin**:
   - `account_type`: `employee` (wajib terikat `nik`, otomatis mendapat bundel HR Self-Service `menu_hr_presensi`, `menu_hr_roster`, `menu_hr_lembur_cuti` kecuali diset `false`), `store` (terblokir penuh dari seluruh izin HR), `shared_ops` (tanpa HR pribadi implisit), `admin_management`.
   - `menu_hr_approval` **TIDAK** boleh membuka halaman Rekap & Gaji (`hr_rekap`). Wajib terpisah dengan **`menu_hr_rekap_gaji`** dan **`action_hr_view_salary`**.
   - Metadata `_account_type`, `_hr_scope`, `_allowed_warehouse_ids` disematkan aman di JSON `wms_users.permissions` sebagai fallback jika kolom DB belum dimigrasi; abaikan key berawalan `_` saat menghitung `definedKeys` di `hasPermission`.
   - `isSuperadmin` diperketat: tidak menerima `role === 'admin'` atau `email.startsWith('admin')` untuk mencegah eskalasi hak akses tidak sengaja.
5. **Lokasi Kerja 3 Gedung (`src/utils/hrLocationUtils.ts`)**:
   - ID gedung baku selaras dengan `DEFAULT_WAREHOUSE_BUILDINGS`: `gudang_1` (WH 1), `gudang_3_wh_new` (WH 2), `gudang_2_blok_f` (Blok F / HO).
   - Urutan resolusi efektif (`resolveEmployeeWarehousesForDate`): `roster_shift.warehouse_id` (+ `warehouse_ids_extra`) -> `karyawan.warehouse_ids` -> `['gudang_1']`.
   - Geofence GPS (`evaluateUserLocationMatch`) mengikuti gedung shift hari itu jika `PresensiLocationItem.warehouseId` terisi; fallback ke `allowedNikList` bila kosong.
   - Seluruh query/write kolom baru (`jabatan`, `status_aktif`, `tgl_keluar`, `warehouse_ids`, `warehouse_id`, `checkin_*`, `account_type`, `allowed_warehouse_ids`, `hr_scope`) wajib punya fallback *strip-column* agar bebas HTTP 400 sebelum `tools/sql/karyawan_multi_gedung_role_fase1_2.sql` dijalankan di Supabase.
6. **Rekening Bank Payroll, BBK Finance, Penyatuan Halaman HR & Slip View-Only (`v4.4.0`)**:
   - Data rekening karyawan (`bank_name`, `no_rekening`, `nama_rekening`) disimpan di `wms_system_docs` (`hr_karyawan_bank_accounts_v1`) dan **HANYA** boleh ditarik/diedit oleh pengguna berizin `canViewHrSalary(session)` (dilarang keras bocor ke `fetchKaryawanDirectory`).
   - Pengajuan Pembayaran Gaji ke Finance (`HrBbkExportModal.tsx` & `hrBbkService.ts`) wajib mengikuti format alami **BUKTI BANK KELUAR (BBK)** (A4 Landscape, 5 kolom `No Akun | Nama | No Rekening | PPH | Subtotal`, baris `TOTAL`, catatan merah wajib, 2 baris `Keterangan Tambahan`, dan 4 kolom tanda tangan `Pemohon / DIR / Finance / Accounting`).
   - Menu HR di sidebar disatukan menjadi 3 halaman (`Presensi & Jadwal Roster`, `Lembur, Cuti & Approval`, `Karyawan, Rekap & Gaji`) dengan tetap menjaga pemisahan izin (`menu_hr_presensi` vs `menu_hr_roster`, serta `menu_hr_karyawan` vs `menu_hr_rekap_gaji` — akun yang hanya punya `menu_hr_karyawan` wajib 0 byte egress payroll).
   - **Slip Gaji Karyawan View-Only**: di tab `Slip Gaji Saya` (`PresensiView.tsx`), **DILARANG** menyediakan tombol cetak/download PDF bagi karyawan (`print:hidden select-none`).
7. **Riwayat Gaji Permanen & Lampiran Rincian Pengajuan BBK (`v4.5.0`)**:
   - Riwayat gaji permanen bertanggal efektif disimpan di `wms_system_docs` (`hr_karyawan_salary_history_v1`, hanya untuk `canViewHrSalary`); resolusi `resolveEffectiveSalaryForPeriod` menerapkan aturan **tengah siklus hitung penuh** (`effective_date <= period.endDate`).
   - Export BBK Finance (`exportPayrollBbkToPdf` & `exportPayrollBbkToXlsx`) wajib menyertakan lampiran **Form Pengajuan & Rincian Pembayaran Gaji** (Hal. 2+ PDF / Sheet 2 Excel) sebagai dasar verifikasi Finance.
8. **Kasbon Karyawan Terjadwal — Full & Cicilan (`v4.6.0`)**:
   - Data kasbon karyawan & jadwal cicilan per `monthKey` (`YYYY-MM`) disimpan di `wms_system_docs` (`hr_karyawan_kasbon_v1`, khusus `canViewHrSalary`).
   - Cicilan berstatus `terjadwal` / `terpotong` pada `monthKey` otomatis masuk ke `potonganKasbon` di `calculateMonthlyPayroll` (serta `Deduction` di BBK); cicilan `lunas_tunai` & `dibatalkan` dikecualikan dari potong gaji. Saat HR klik **Publish Slip Gaji**, cicilan `terjadwal` periode tersebut otomatis ditandai `terpotong`.
9. **Guardrail Evaluasi Periode Berjalan (`ongoing`), Masa Depan (`future`) & Proteksi `isTodayInProgress` (`v4.23.0`)**:
   - **`evaluatePresensiForAudit(p, todayIso)`**: Baris presensi hari ini/mendatang (`p.tanggal >= todayIso`) yang bukan `Libur`/`Cuti`/`Alpha` dan belum punya `jam_pulang` **DILARANG** dicap `Bolos (Tidak Absen Pulang)` — wajib mengembalikan `isTodayInProgress: true` dengan label **`Sedang Bekerja (Hari Ini)`** (atau `Hari Berjalan (Belum Absen)` jika belum tap masuk).
   - **`buildDetailedHrReport`**: Wajib membatasi evaluasi ke `effectiveEndDate = min(endDate, todayStr)`, mengembalikan `periodStatus` (`'future' | 'ongoing' | 'completed'`), mengecualikan tanggal mendatang dan hari ini yang masih berjalan (`isTodayInProgressForEmp`), memfilter `myCuti` hanya **`status === 'Disetujui'`**, mengenali shift cuti/izin/sakit di `roster_shift`, menyelaraskan toleransi telat `> 15 menit` berbasis Roster, serta menghitung `totalSedangBekerjaHariIni`.
   - **`calculateMonthlyPayroll`**: Wajib mendukung `ongoingPayrollMode` (**`'accrued'`** default saat `ongoing`/`future`: hak gaji pokok & tunjangan dihitung `min(1, totalJadwalKerja / 26) × GP`, `potonganKasbon = 0` dengan jadwal tersimpan di `scheduledKasbonBulanan`; **`'projected'`**: simulasi penuh akhir periode dengan asumsi sisa hari hadir penuh; **`'final'`**: periode selesai `todayStr >= endDate`). Perhitungan `totalHariKerjaPeriodePenuh` untuk prorata karyawan baru wajib memakai seluruh rentang `period.startDate..period.endDate`.
   - **`calculateKpiAbsensi`**: Periode masa depan (`startDate > todayStr`) wajib mengembalikan `labelStatus: 'Periode Belum Dimulai'`; saat `workingRoster.length === 0` dan belum ada presensi selesai, `totalHariKerja` boleh `0` (`labelStatus: 'Belum Ada Hari Terevaluasi'`, dilarang `Math.max(1, 0)` yang memicu false `0% / Grade D`); dan `totalCutiFromForm` hanya menghitung hari cuti dalam `[effectiveStartDate, effectiveEndDate]`.
   - **UI `HrRekapView` & `PresensiView`**: Tampilkan banner progres hari berjalan, switcher 2-tombol `Akrual Berjalan` / `Proyeksi Akhir Periode`, badge sky `Sedang Bekerja (Hari Ini)` / `Belum Pulang (Aktif)` (non-merah), nonaktifkan `Publish Slip Gaji` & `Pengajuan BBK` saat periode `future`, serta beri konfirmasi peringatan eksplisit bila HR mempublikasikan slip pada periode `ongoing`.
