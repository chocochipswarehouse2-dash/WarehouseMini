# PRD & Rancangan End-to-End: Struktur Data Karyawan, Lokasi Kerja Multi-Gedung & Isolasi Role Akses

> **Status**: `🚧 IN PROGRESS` — **Fase 1 + Fase 2 diimplementasikan** (migrasi SQL di `tools/sql/karyawan_multi_gedung_role_fase1_2.sql` siap dijalankan di Supabase); **Fase 3 & Fase 4** belum dieksekusi.
> **Keputusan User (2026-12-21)**: Fase 1 + Fase 2 dieksekusi sekaligus · Atribut HR lanjutan di Fase 4 · Grup WA Picking WH 2 tetap gabung grup WA Online (label `[WH2]`) · Master dropdown `divisi`/`jabatan` dilewati dulu.
> **Tanggal**: 2026-12-21
> **Cakupan Modul**: `KaryawanView`, `RosterShiftView`, `PresensiView`, `HrApprovalView`, `HrRekapView`, `SettingsModal`, `PickingTasksView`, `permissions.ts`, `supabase.ts`, `hrPayrollUtils.ts`, `geoUtils.ts`, `pickingZoneAndAuditService.ts`

---

## 1. Tujuan & Prinsip Desain
1. **Satu sumber kebenaran karyawan (`karyawan`)** yang rapi, mendukung histori aman (*soft-delete*), dan terhubung jelas ke akun login (`wms_users`).
2. **Dukungan operasional 3 gedung** yang mengikuti ID eksisting di [rackCapacityService.ts](../../src/services/rackCapacityService.ts):
   - `gudang_1` — **Gudang 1 (Warehouse / WH 1)**
   - `gudang_3_wh_new` — **Gudang 3 (WH NEW / WH 2)**
   - `gudang_2_blok_f` — **Gudang 2 (Blok F / Head Office)**
3. **Zero-Leak & Zero-Missing Role**: pisahkan tegas akun karyawan pribadi, akun store, akun operasional bersama, dan admin/HR — serta pisahkan data publik direktori dari data sensitif (password/gaji).
4. **Zero-Tolerance Egress & Rollout Aman**: seluruh kolom baru bersifat nullable/default agar kompatibel mundur (nol HTTP 400), tanpa polling baru, dan menjaga cut-off gaji **`26–25`** secara mutlak.

---

## 2. Arsitektur Data & Skema SQL (Compact)

### 2.1 Tabel `karyawan` (Master Karyawan — *Single Source of Truth*)
| Kelompok | Kolom | Status | Tipe / Default | Fungsi & Aturan |
| :--- | :--- | :---: | :--- | :--- |
| **Identitas** | `nik` | Ada | `VARCHAR(50) PK` | ID unik karyawan (uppercase, mis. `WH0013`) |
| | `nama` | Ada | `VARCHAR(150) NOT NULL` | Nama lengkap resmi |
| **Organisasi** | `divisi` | Ada | `VARCHAR(100)` | Normalisasi dropdown master (`Warehouse`, `QC`, `Packing`, `Online`, `Office`, `HR`, dll.; tetap izinkan input kustom terpantau) |
| | `jabatan` | **Selaraskan** | `VARCHAR(100)` | Sudah ada di `types.ts` & `RosterShiftView`, tambahkan ke SQL + query + form |
| | `atasan_nik` | Baru (ops.) | `VARCHAR(50) NULL` | FK `karyawan(nik)` untuk jalur approval atasan |
| **Lokasi Kerja** | `warehouse_ids` | **Baru** | `TEXT[] DEFAULT '{gudang_1}'` | Penempatan default (1 gedung, multi-gedung, atau `{'*'}` untuk floating/backup) |
| **Siklus Kerja** | `tgl_bergabung` | Ada (tampilkan!) | `DATE NULL` | Wajib diisi agar Pra-Join & prorata akurat (tampilkan di Tabel, Kartu & CSV) |
| | `status_aktif` | **Selaraskan** | `BOOLEAN DEFAULT true` | Pengganti hapus permanen (*soft-delete*) |
| | `tgl_keluar` | **Baru** | `DATE NULL` | Cutoff evaluasi gaji/roster setelah resign |
| | `status_kerja` | Baru (ops.) | `VARCHAR(30) DEFAULT 'Tetap'` | `Probation` / `Kontrak` / `Tetap` / `Harian` / `Magang` |
| | `tgl_akhir_kontrak` | Baru (ops.) | `DATE NULL` | Pengingat habis kontrak |
| | `kuota_cuti_tahunan` | Baru (ops.) | `INTEGER DEFAULT 12` | Saldo referensi cuti tahunan |
| **Kontak** | `email`, `no_hp`, `tgl_lahir`, `alamat`, `kontak_darurat`, `hobi`, `foto` | Ada | sesuai eksisting | `foto` tetap dikecualikan dari list query |
| **Kompensasi** | `gaji_pokok`, `tunjangan`, `rate_lembur`, `saldo_kasbon` | Ada (isolasi!) | `NUMERIC(15,2) DEFAULT 0` | **Dikeluarkan dari `fetchKaryawanDirectory` umum**; hanya ditarik lewat query khusus payroll |
| **Admin HR (ops.)** | `no_ktp`, `npwp`, `status_ptkp`, `bpjs_kes`, `bpjs_tk`, `nama_bank`, `no_rekening`, `atas_nama_rekening` | Baru (ops.) | `VARCHAR/TEXT NULL` | Disimpan di blok sensitif yang sama (hanya `action_hr_view_salary` / Superadmin) |
| **Legacy Auth** | `username`, `password`, `role` | Deprekasi bertahap | — | Login utama beralih penuh ke `wms_users` (hash SHA-256); jangan return `password` ke UI |
| **Audit** | `created_at`, `updated_at` | Ada | `TIMESTAMPTZ` | — |

> **Perubahan FK Wajib (Anti-Hapus Histori)**: Ubah FK tabel anak (`roster_shift`, `presensi`, `lembur`, `perijinan_cuti`) dari `ON DELETE CASCADE` → **`ON DELETE RESTRICT`** + tombol UI diganti **`Nonaktifkan Karyawan`** (set `status_aktif = false`, `tgl_keluar = tanggal`). Hapus permanen hanya diizinkan Superadmin bila karyawan **belum punya** 1 pun baris transaksi historis.

### 2.2 Tabel `wms_users` (Akun Login & Otorisasi)
Tambahkan atribut (tanpa merusak fallback JSON `permissions` yang sudah ada di [supabase.ts](../../src/services/supabase.ts)):
- `account_type`: **`'employee' | 'store' | 'shared_ops' | 'admin_management'`**
  - Disimpan di kolom baru (dan disalin aman ke metadata `permissions` jika skema DB belum dimigrasi).
- `nik`: wajib terisi & unik untuk `account_type = 'employee'` (relasi logis ke `karyawan.nik`; FK bertahap setelah seluruh data lama tervalidasi).
- `allowed_warehouse_ids`: `TEXT[]` — cakupan gedung untuk Kepala Gudang/Picker/Approval (`['*']` = semua gedung).
- `hr_scope`: **`'none' | 'self' | 'warehouse' | 'all'`** — cakupan data HR yang boleh dibaca/dikelola.

### 2.3 Tabel `roster_shift` (Override Lokasi Harian)
- Tambah `warehouse_id VARCHAR(50) NULL` — **override lokasi shift tanggal tersebut** (mis. normalnya di `gudang_1`, tapi Rabu bantu `gudang_3_wh_new` tanpa ubah master `karyawan`).
- Tambah `warehouse_ids_extra TEXT[] NULL` *(opsional)* — jika dalam 1 shift karyawan merangkap > 1 gedung.
- Aturan resolusi efektif (`resolveEmployeeWarehousesForDate(emp, roster)`):
  1. Jika `roster.warehouse_id` terisi → pakai `[roster.warehouse_id, ...(roster.warehouse_ids_extra || [])]`.
  2. Else → pakai `emp.warehouse_ids` (default `['gudang_1']`).
  3. Nilai `'*'` → mencakup seluruh gedung aktif di `rack_capacity_config_v1`.

### 2.4 Tabel `presensi` & `picking_list` (Minimal & Kompatibel Mundur)
- **`presensi`**: tambah (opsional) `checkin_warehouse_id VARCHAR(50) NULL`, `checkin_location_id VARCHAR(80) NULL`, `checkin_distance_m NUMERIC(8,1) NULL` — jejak gedung absen aktual vs jadwal shift.
- **`picking_list`**: tambah `warehouse_id VARCHAR(50) NULL`, `assigned_nik VARCHAR(50) NULL`.
  - **Jembatan kompatibilitas**: sebelum kolom fisik dimigrasi atau untuk baris lama, `warehouse_id` diturunkan otomatis dari sufiks `no_sj` (`-BF` → `gudang_2_blok_f`, `-WH2` → `gudang_3_wh_new`, lainnya → `gudang_1`) + lokasi rak. Tidak boleh memecah whitelist `PICKING_LIST_SELECT` sebelum `ALTER TABLE` dijalankan di Supabase.
- **`PresensiLocationItem` ([geoUtils.ts](../../src/utils/geoUtils.ts))**: tambah `warehouseId?: string` agar setiap titik GPS dipetakan 1-to-1 ke gedung (`gudang_1`, `gudang_3_wh_new`, `gudang_2_blok_f`).

### 2.5 Migration SQL Ringkas (Tahap Eksekusi Nanti)
```sql
-- 1. Selaraskan & perluas tabel karyawan (aman, nullable / default)
ALTER TABLE karyawan
  ADD COLUMN IF NOT EXISTS jabatan VARCHAR(100),
  ADD COLUMN IF NOT EXISTS status_aktif BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS tgl_keluar DATE,
  ADD COLUMN IF NOT EXISTS status_kerja VARCHAR(30) DEFAULT 'Tetap',
  ADD COLUMN IF NOT EXISTS tgl_akhir_kontrak DATE,
  ADD COLUMN IF NOT EXISTS warehouse_ids TEXT[] NOT NULL DEFAULT ARRAY['gudang_1'],
  ADD COLUMN IF NOT EXISTS atasan_nik VARCHAR(50),
  ADD COLUMN IF NOT EXISTS kuota_cuti_tahunan INTEGER DEFAULT 12;

-- 2. Tambah lokasi kerja harian pada roster_shift & jejak absen presensi
ALTER TABLE roster_shift
  ADD COLUMN IF NOT EXISTS warehouse_id VARCHAR(50),
  ADD COLUMN IF NOT EXISTS warehouse_ids_extra TEXT[];

ALTER TABLE presensi
  ADD COLUMN IF NOT EXISTS checkin_warehouse_id VARCHAR(50),
  ADD COLUMN IF NOT EXISTS checkin_location_id VARCHAR(80),
  ADD COLUMN IF NOT EXISTS checkin_distance_m NUMERIC(8,1);

-- 3. Tambah identitas gedung & akun di wms_users
ALTER TABLE wms_users
  ADD COLUMN IF NOT EXISTS account_type VARCHAR(30),
  ADD COLUMN IF NOT EXISTS allowed_warehouse_ids TEXT[],
  ADD COLUMN IF NOT EXISTS hr_scope VARCHAR(20);

-- 4. Tambah gedung & assignment pada picking_list (jalankan SEBELUM ubah PICKING_LIST_SELECT)
ALTER TABLE picking_list
  ADD COLUMN IF NOT EXISTS warehouse_id VARCHAR(50),
  ADD COLUMN IF NOT EXISTS assigned_nik VARCHAR(50);

-- 5. Lindungi histori: ganti ON DELETE CASCADE -> RESTRICT (lakukan per FK aktual setelah dicek di DB)
```

---

## 3. Model Akun, Permission Granular & Pencegahan Kebocoran

### 3.1 Perbaikan Celah Saat Ini
| Celah di Kode Saat Ini | Risiko | Perbaikan Wajib |
| :--- | :--- | :--- |
| `hr_rekap` pakai izin `menu_hr_approval` | Approver lembur/cuti otomatis bisa buka Rekap & Gaji | Pisahkan izin **`menu_hr_rekap_gaji`** |
| `fetchKaryawanDirectory` tarik `password`, `gaji_pokok`, `tunjangan`, `rate_lembur`, `saldo_kasbon` | Data gaji/password bocor lewat Network response ke non-Superadmin | Pisahkan **`fetchKaryawanDirectory`** (kolom non-sensitif) vs **`fetchKaryawanPayrollMaster`** (khusus `action_hr_view_salary` / Superadmin) |
| `isSuperadmin` menerima `role === 'admin'` atau `email.startsWith('admin')` | Salah beri akses Superadmin penuh ke karyawan biasa | Perketat ke whitelist eksplisit (`superadmin` / username resmi), pastikan `store` & `employee` biasa tidak lolos |
| Preset `Tugas Picking`, `Fulfillment`, `QC/Repair`, `Scanner Barcode`, `Inventory`, `Produk` tidak punya izin HR pribadi | Karyawan internal tidak bisa absen/lihat shift/ajukan cuti (*missing access*) | Untuk **`account_type = 'employee'`**, aktifkan default bundle **HR Self-Service** |
| Tidak ada pembeda `account_type` | Akun Store / tablet bersama bisa tercampur dengan akun karyawan | Wajib pilih `account_type` di form User `SettingsModal` |
| RLS `karyawan` = `USING (true)` | Akses API terbuka lebar | **Tahap lanjut**: pindahkan pembacaan gaji/password & migrasi ke Supabase Auth / Edge Function ber-RLS ketat per role |

### 3.2 Daftar Permission HR Baru di `PERMISSION_GROUPS` (`g_hr`)
- **Self-Service (default ON untuk `employee`, OFF untuk `store` & `shared_ops`)**:
  - `menu_hr_presensi` — Presensi & Slip Gaji Pribadi (`self`)
  - `menu_hr_roster` — Lihat Jadwal Shift Sendiri (`self`)
  - `menu_hr_lembur_cuti` — Ajukan Lembur / Cuti / Izin Sendiri (`self`)
- **Manajemen HR (default OFF untuk non-admin)**:
  - `menu_hr_karyawan` — Lihat Direktori Karyawan (tanpa kolom gaji/password)
  - `action_hr_edit_karyawan` — Tambah / Edit / Nonaktifkan karyawan & `tgl_bergabung`
  - `menu_hr_roster_manage` — Edit & simpan jadwal shift tim (terbatas `allowed_warehouse_ids` jika `hr_scope = 'warehouse'`)
  - `menu_hr_approval` — Approval Lembur / Cuti / Tukar Shift / Izin Pulang Awal (**tidak** membuka Rekap & Gaji!)
  - `menu_hr_rekap_gaji` — Buka halaman `HrRekapView` & hitung payroll
  - `action_hr_view_salary` — Lihat & edit nominal `gaji_pokok`, `tunjangan`, `rate_lembur`, `saldo_kasbon`, bank/NPWP/KTP

### 3.3 Matriks Akses Ringkas
| Tipe / Role | `account_type` | `hr_scope` | HR Self-Service | Direktori | Edit Roster | Approval | Rekap & Gaji | Lihat Gaji | Tugas Picking |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Superadmin** | `admin_management` | `all` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Semua gedung |
| **Owner / HR Payroll** | `admin_management` | `all` | Ops. | ✅ | ✅ | ✅ | ✅ | ✅ | Sesuai izin |
| **Admin HR Operasional** | `employee` | `all` | ✅ | ✅ (no Rp) | ✅ | ✅ | ❌ | ❌ | Sesuai izin |
| **Kepala Gudang (per gedung)** | `employee` | `warehouse` | ✅ | Gedung sendiri | Gedung sendiri | Gedung sendiri | ❌ | ❌ | Gedung sendiri |
| **Karyawan Internal** *(Picker/Packing/QC/Scanner/Inv/Prod)* | `employee` | `self` | ✅ | ❌ *(atau ringkas)* | ❌ | ❌ | ❌ | ❌ | Sesuai `warehouse_ids` shift |
| **Customer Service (`chococs*`)** | `employee` / `shared_ops` | `self` / `none` | Jika `employee` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ (hanya Marketplace) |
| **Akun Perangkat Bersama** *(Tablet Meja)* | `shared_ops` | `none` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | Sesuai gedung tablet |
| **Akun Store (`choco*`)** | `store` | `none` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ (diblokir mutlak) |

> **Aturan Otomatis Kompatibilitas Akun Lama**: saat kode baru rilis, akun lama yang belum punya `account_type` diturunkan otomatis (*in-memory derivation*, tanpa merusak login):
> - `isStoreAccountSession` → `'store'`
> - username superadmin resmi → `'admin_management'`
> - punya `nik` valid → `'employee'` (otomatis dapat HR Self-Service!)
> - lainnya → `'shared_ops'` (ditandai badge **`Perlu Konfirmasi Tipe Akun`** di `SettingsModal` agar Admin rapikan 1x).

---

## 4. Kontrak Query & Zero-Tolerance Egress
| Fungsi | Kolom | Cache / Gate | Perkiraan Payload |
| :--- | :--- | :--- | :---: |
| `fetchKaryawanDirectory` | `nik,nama,divisi,jabatan,status_aktif,tgl_bergabung,tgl_keluar,warehouse_ids,atasan_nik,email,no_hp,tgl_lahir,alamat,kontak_darurat,created_at,updated_at` (**TANPA `password` & nominal gaji!**) | SWR 60s + in-flight dedup | ~4–8 KB |
| `fetchKaryawanPayrollMaster` | `nik,nama,divisi,jabatan,status_aktif,tgl_bergabung,tgl_keluar,gaji_pokok,tunjangan,rate_lembur,saldo_kasbon` (+ blok bank/pajak bila diminta) | Guard izin `action_hr_view_salary` + on-demand di `HrRekapView` | ~2–4 KB |
| `fetchActivePickersForDate(date)` | `roster_shift` (`nik,shift,warehouse_id,warehouse_ids_extra`) + join memori `karyawan` | SWR 5 mnt + `document.hidden` skip | ~1–2 KB |
| Audit lintas tabel (`auditWarnings`) | Data yang sudah termuat di memori | 0 fetch ekstra | **0 B** |

---

## 5. Aturan Bisnis End-to-End

### 5.1 Siklus Cut-Off Gaji `26 – 25` (Mutlak Semua Variabel)
- **Rumus periode**: `26 bulan (M-1)` s/d `25 bulan M` = **Gaji bulan M** *(contoh: `26 Agt – 25 Sep` = Sep; `26 Sep – 25 Okt` = Okt)*.
- **Kalender Roster**: tetap tanggal `1 – akhir bulan` (engine payroll otomatis menggabung `26–akhir bulan lalu` + `1–25 bulan ini`).
- **Seluruh variabel ikut cut-off `26–25`**: gaji pokok, tunjangan, prorata karyawan baru (`tgl_bergabung`), prorata karyawan keluar (`tgl_keluar`), lembur `Disetujui`, cuti/izin/sakit *(lintas tgl 25 dipecah harian)*, tidak absen pulang (denda Rp 10.000, gaji harian tetap dibayar), alpha/bolos & unpaid leave (prorate `N/26 × Gaji Pokok`), keterlambatan (>15 mnt vs roster; akumulasi >30 mnt = Rp 5.000/hari), KPI absensi, serta **rekap rotasi/bantuan antar gedung**.
- **Validasi studi kasus `Aisyah Fatmawati (WH0013)` — Join `21 Des 2026`**:
  - Gaji **Desember 2026** (`26 Nov – 25 Des 2026`): `26 Nov – 20 Des` = **Pra-Join** (Rp 0 potongan, tidak Alpha); `21 – 25 Des` = 5 hari kerja aktif (`5/26 × Gaji Pokok & Tunjangan`, atau `4/25` bila `25 Des` diset `Libur`).
  - Gaji **Januari 2027** (`26 Des 2026 – 25 Jan 2027`): jadwal `26 – 31 Des` otomatis masuk Januari.

### 5.2 Geofencing GPS Dinamis (`PresensiView` + `geoUtils.ts`)
1. Ambil gedung efektif karyawan hari itu via `resolveEmployeeWarehousesForDate(emp, rosterHariIni)`.
2. Cocokkan ke `PresensiLocationItem` yang memiliki `warehouseId` tersebut.
3. Jika karyawan punya multi-gedung / `'*'` → sah absen di salah satu titik gedung tersebut.
4. Jika `warehouseId` pada titik GPS belum diset → fallback ke mekanisme `allowedNikList` lama (kompatibel mundur).
5. Catat `checkin_warehouse_id` & jarak meter di `presensi`.

### 5.3 Routing Picking Multi-Gedung & Fallback 3 Tingkat
Memanfaatkan `buildingBuckets` yang sudah ada di [pickingZoneAndAuditService.ts](../../src/services/pickingZoneAndAuditService.ts) (`gudang_1` = `''`, `gudang_3_wh_new` = `'-WH2'`, `gudang_2_blok_f` = `'-BF'`):
1. **Tingkat 1 (Prioritas Utama)**: Tugas gedung `G` → tampil di **`Gedung Saya`** untuk picker yang hari itu aktif shift di `G` (bukan `Libur`, bukan `Cuti`/`Izin`/`Sakit` disetujui).
2. **Tingkat 2 (Fallback Multi-Gedung)**: Jika **0 picker aktif** khusus gedung `G` → tugas otomatis terbuka untuk picker yang memiliki `warehouse_ids` mencakup `G` atau `'*'`, dengan badge **`Bantuan Gedung`**.
3. **Tingkat 3 (Anti-Nyangkut / Eskalasi)**: Jika tetap 0 picker aktif → tugas tetap tampil di tab **`Semua`** & **`Tanpa Picker Aktif`** untuk Kepala Gudang / Supervisor / Admin.
- **Konsolidasi Staging**: jika 1 batch pesanan induk dipecah > 1 gedung, tampilkan progres gabungan di `PackingView` / `PickingTasksView` (mis. **`WH1 ✓ · WH2 ⏳ · Blok F ✓ — 2/3 gedung siap`**).

### 5.4 Dampak Operasional Tambahan
- **Approval Cuti/Izin/Tukar Shift (`HrApprovalView`)**: tampilkan peringatan otomatis (0-egress dari memori roster): *"Jika [Nama] cuti tgl [X], sisa picker aktif di [Gedung] tinggal [N] orang"*.
- **Notifikasi WA Picking**: tetap dukung grup per zona/gedung (`onlineWaGroupTarget`, `blokFWaGroupTarget`, opsional `wh2WaGroupTarget`) dengan label gedung jelas `[WH1]` / `[WH2]` / `[BLOK F]`.
- **Putaway & Stock Opname (SO)**: filter tugas opsional per gedung tujuan.
- **KPI Produktivitas Picker**: agregasi kecepatan & `Short Pick` dapat difilter per gedung agar adil antar layout rak.

---

## 6. Perubahan UI Ringkas per Modul
- **`KaryawanView.tsx`**: tambah kolom **`Tgl. Bergabung`** (badge kuning *"Belum diisi"* jika kosong), **`Jabatan`**, **`Gedung Default`**, **`Status`** (Aktif/Nonaktif) di Tabel, Kartu & CSV; filter **`Gedung`** & **`Status`**; ganti tombol Hapus → **`Nonaktifkan`**; tampilkan status tautan akun `wms_users`; sembunyikan tab/kolom gaji kecuali `action_hr_view_salary`.
- **`SettingsModal.tsx` (Pengaturan User)**: tambah dropdown **`Tipe Akun`** (`employee` / `store` / `shared_ops` / `admin_management`), field wajib **`Tautkan NIK Karyawan`** (khusus `employee`, otomatis aktifkan bundel HR Self-Service), multi-select **`Cakupan Gedung`**, dropdown **`Cakupan HR`**, dan pisahkan jelas toggle **`Approval HR`** vs **`Rekap & Gaji`** vs **`Lihat Nominal Gaji`**.
- **`RosterShiftView.tsx`**: tambah selector **`Gedung`** di toolbar kuas & modal edit sel, chip singkat gedung (`WH1`/`WH2`/`BF`) pada sel yang berbeda dari default, serta filter `Gedung` dan dukungan visual `Pra-Join` / `Nonaktif (Pasca-Keluar)`.
- **`PickingTasksView.tsx`**: tambah chip filter **`Gedung Saya`** / `WH 1` / `WH 2` / `Blok F` / `Tanpa Picker Aktif` / `Semua` serta badge progres konsolidasi batch lintas gedung.
- **`HrApprovalView.tsx` & `HrRekapView.tsx`**: batasi `HrRekapView` ke `menu_hr_rekap_gaji`, batasi nominal Rp ke `action_hr_view_salary`, batasi baris `HrApprovalView` ke `allowed_warehouse_ids` jika `hr_scope === 'warehouse'`, dan tambahkan warning kekurangan picker per gedung.

---

## 7. Peta Eksekusi Bertahap (4 Fase Aman)

| Fase | Ruang Lingkup | Perubahan DB? | Syarat Lulus |
| :---: | :--- | :---: | :--- |
| **Fase 1** *(Fondasi & Anti-Bocor)* | `tgl_bergabung` di Tabel/Kartu/CSV + `jabatan` + `status_aktif`/`tgl_keluar` (soft-delete) + pisah `fetchKaryawanDirectory` vs `fetchKaryawanPayrollMaster` + pecah permission `menu_hr_rekap_gaji`/`action_hr_view_salary` + perketat `isSuperadmin` + `account_type` + input data Aisyah `WH0013` | `ALTER TABLE karyawan`, `wms_users` | `npm run build` + `lint` + audit role: approver tidak bisa buka gaji; Store tidak lihat HR; `WH0013` terhitung `5/26` |
| **Fase 2** *(Lokasi Kerja 3 Gedung)* | `warehouse_ids` di `karyawan` + `warehouse_id` override di `roster_shift` + UI `KaryawanView`/`RosterShiftView` + GPS Geofence dinamis (`geoUtils.ts`/`PresensiView`) | `ALTER TABLE roster_shift`, `presensi` | Karyawan bantu WH 2 bisa absen di WH 2 tanpa edit `allowedNikList` |
| **Fase 3** *(Picking Multi-Gedung)* | `picking_list.warehouse_id` + filter `Gedung Saya` + fallback 3 tingkat + badge konsolidasi lintas gedung + warning kekurangan picker di `HrApprovalView` + opsional `wh2WaGroupTarget` | `ALTER TABLE picking_list` (sebelum ubah `PICKING_LIST_SELECT`) | Simulasi 0 picker di Blok F otomatis jatuh ke picker multi-gedung / supervisor |
| **Fase 4** *(Penguatan Keamanan & Opsional)* | FK `ON DELETE RESTRICT` + atribut HR lanjutan (kontrak/KTP/NPWP/BPJS/bank/kuota cuti/atasan) + KPI picker per gedung + penguatan RLS Supabase Auth | Migrasi lanjutan | Audit `ON DELETE` menolak hapus karyawan berhistori |

---

## 8. Risiko, Rollback & Checklist Verifikasi
- **Risiko 1 (HTTP 400 saat kolom DB belum ada)**: jalankan SQL `ALTER TABLE` **sebelum** deploy kode yang menulis/memilih kolom baru; khusus `picking_list` wajib punya fallback derivasi dari sufiks `no_sj`.
- **Risiko 2 (Karyawan lama tiba-tiba kehilangan akses HR)**: gunakan derivasi otomatis *in-memory* untuk akun lama (`punya nik → employee + HR self-service`) dan sediakan badge review di `SettingsModal`.
- **Risiko 3 (Double-count cut-off gaji lintas tanggal 25)**: wajib uji otomatis pada kasus **Aisyah (`2026-12-21`)**, cuti lintas `24–27 Des`, lembur di `25 Des` vs `26 Des`, serta karyawan `tgl_keluar` di tengah periode.
- **Checklist Pengujian Akhir**:
  1. Login sebagai **Store** (`chococpj`) → menu HR, direktori, gaji, dan picking internal **terblokir total (0 byte egress)**.
  2. Login sebagai **Staff Picker/QC (`employee`)** → bisa Presensi, Shift Saya, Lembur/Cuti Saya, Slip Gaji Saya; **tidak** bisa lihat direktori/gaji orang lain.
  3. Login sebagai **Approver HR tanpa `menu_hr_rekap_gaji`** → bisa ACC lembur/cuti gedungnya, **tidak** bisa buka `HrRekapView` & response Network tidak mengandung `gaji_pokok`/`password`.
  4. Login sebagai **Admin Perangkat Bersama (`shared_ops`)** → tidak muncul menu HR pribadi.
  5. Test **Aisyah (`WH0013`)** join `2026-12-21` → Desember `26 Nov–25 Des` = Pra-Join 25 hari, aktif 5 hari kerja (`5/26`), Januari `26 Des–25 Jan` memuat `26–31 Des`.
  6. Test **Picker WH 1** di-override ke **WH 2** hari Rabu → GPS & `Gedung Saya` di Picking pindah ke WH 2 khusus hari Rabu saja.
  7. Test **Blok F 0 picker aktif** → tugas `-BF` muncul di picker multi-gedung / supervisor (tidak nyangkut).

---

## Keputusan yang Perlu Dikonfirmasi User Sebelum Eksekusi
1. **Urutan eksekusi**: langsung mulai **Fase 1** saja, atau **Fase 1 + Fase 2** sekaligus?
2. **Atribut HR lanjutan** (kontrak, KTP, NPWP, BPJS, bank, kuota cuti, `atasan_nik`): ditunda ke **Fase 4** atau perlu sebagian di Fase 1?
3. **WA Grup Picking WH 2 (`gudang_3_wh_new`)**: pakai grup WA baru terpisah atau tetap gabung grup WA Online dengan label `[WH2]`?
4. **Karyawan `divisi` & `jabatan`**: apakah perlu daftar master dropdown baku sekarang (mohon sebutkan daftar final jika ya)?
