# PRD & Plan: Hardening Sistem Autentifikasi Login, Server-Side Session (JWT) & RLS Bertahap (Supabase)

- **Status**: `⏳ PENDING REVIEW`
- **Tanggal Dibuat**: 2026-12-27
- **Dampak Egress**: Minimal (target 0 byte tambahan di jalur operasional rutin; hanya 1 call ringan saat login/refresh token)
- **Terkait**: [`docs/PENDING_PLANS.md`](../PENDING_PLANS.md), [`docs/plans/PRD_PLAN_STRUKTUR_DATA_KARYAWAN_MULTI_GEDUNG_ROLE.md`](./PRD_PLAN_STRUKTUR_DATA_KARYAWAN_MULTI_GEDUNG_ROLE.md), [`docs/plans/PRD_PLAN_ROLE_AKSES_PIC_MULTI_GEDUNG_PEMINJAMAN_KPI_HR.md`](./PRD_PLAN_ROLE_AKSES_PIC_MULTI_GEDUNG_PEMINJAMAN_KPI_HR.md)

---

## 1. Tujuan & Latar Belakang
Saat ini mekanisme login WMS Chocochips berjalan baik secara operasional (multi-role, login username/NIK, expiry 7 hari), **namun secara keamanan masih lemah (client-side only)**. Dokumen ini menyusun rencana migrasi **bertahap, aman, dan tanpa menghentikan operasional gudang/toko** menuju autentifikasi berstandar industri (verifikasi server-side, password ter-hash kuat, token JWT bertanda tangan server, dan Row Level Security / RLS ketat di Supabase).

> **Catatan**: Dokumen ini berstatus **Pending Review** — **BELUM dieksekusi** ke kode produksi maupun database Supabase sebelum disetujui pemilik sistem.

---

## 2. Audit Temuan Kondisi Saat Ini (Terverifikasi dari Kode)

| No | Risiko | Lokasi Kode Aktual | Dampak Bisnis | Tingkat |
| :-: | :--- | :--- | :--- | :---: |
| 1 | **Akses Database Terbuka (`Allow public all access`)** | `src/services/supabase.ts` (`CREATE POLICY ... FOR ALL USING (true)` untuk `wms_users`, `master_produk`, `log_produk`, `picking_list`, `penerimaan_produksi`, dll.) | Siapa pun dengan anon key publik (terbaca di bundel browser) dapat membaca/mengubah/menghapus seluruh data tanpa login. | **KRITIS** |
| 2 | **Verifikasi Password di Sisi Client** | `src/services/supabase.ts` (`verifySupabaseLogin` line ~3847–4062) | Browser melakukan `GET wms_users` (memuat kolom `password`) dan membandingkan di frontend. Password/hash terekspos di tab Network browser. | **KRITIS** |
| 3 | **Token & Role Hanya Disimpan Polos di `localStorage`** | `src/App.tsx` (line ~4372–4417) & `supabase.ts` (`sb_tok_<timestamp>_<random>`) | Token bukan JWT bertanda tangan server; user berpengetahuan DevTools dapat mengubah `wms_user_role` menjadi `Superadmin` & membuka menu HR/gaji/setting. | **KRITIS** |
| 4 | **Password Disimpan Polos, Fallback `'123456'`, & Hash Tanpa Salt** | `src/services/supabase.ts` (`saveWmsUser` line ~4494–4496, `upsertKaryawanRecord` line ~12605, `computeSha256` line ~3751) | Password baru/edit dikirim plaintext ke DB; kolom kosong otomatis menerima `'123456'`; SHA-256 tanpa salt unik rentan rainbow-table. | **TINGGI** |
| 5 | **Akun Default Superadmin Hardcode di Frontend** | `src/services/supabase.ts` (`DEFAULT_WMS_USERS` line ~3743–3745: `warehouse` / `admin123`) | Kredensial fallback admin ikut terkompilasi ke file JavaScript publik yang bisa diunduh siapa saja. | **TINGGI** |
| 6 | **Auto-Eskalasi `Superadmin` di Supabase Auth & Session Refresh** | `src/services/supabase.ts` (line ~3873–3889) & `src/App.tsx` (line ~868–871 & ~894–902) | Semua user email yang login via `supabase.auth.signInWithPassword` otomatis diberi role `Superadmin`; refresh sesi juga masih menganggap `role === 'admin'`, `username === 'admin'/'admin2'` sebagai `Superadmin` (bertentangan dengan `permissions.ts`). | **TINGGI** |
| 7 | **API Server Belum Memvalidasi Token Pengguna** | `api/ai.js`, `api/push.js` (memakai `SUPABASE_SERVICE_ROLE_KEY` tanpa verifikasi identitas caller) | Endpoint server-side dapat dipanggil tanpa bukti sesi user aktif yang sah (berisiko penyalahgunaan kuota AI/push). | **SEDANG** |

---

## 3. Target Arsitektur Keamanan (Opsi Rekomendasi)

### Prinsip Desain
1. **Zero-Downtime & Rollback Mudah**: Seluruh karyawan gudang & PIC toko tetap bisa login memakai **username / NIK** yang sudah dihafal (tidak wajib menghafal email baru).
2. **Satu Sumber Identitas Resmi (`auth.users` Supabase Auth)**: Setiap akun WMS dipetakan 1-ke-1 ke `auth.users.id` melalui kolom `auth_user_id UUID UNIQUE` di `public.wms_users` (pakai email sintetis internal untuk akun non-email, mis. `<username>@internal.wms.local` atau email asli bila tersedia).
3. **Verifikasi Server-Side Wajib**: Password **tidak pernah** meninggalkan server ke browser. Gunakan serverless endpoint (`api/auth.js`) atau RPC server-side + Supabase Auth (`bcrypt`/Argon2 otomatis dari GoTrue).
4. **Minim Egress Supabase**: Metadata `role`, `account_type`, `store_code`, `hr_scope`, `allowed_warehouse_ids`, dan `nik` disematkan ke **JWT `app_metadata`** (tidak bisa diubah dari browser), sehingga pembacaan sesi & RLS berjalan **0 query tambahan** per request.
5. **Satu Jalur Kebenaran untuk Izin**: Hapus seluruh eskalasi hardcode (`admin`, `admin2`, `warehouse` lokal, dll.) — hanya baca dari `app_metadata` / tabel `wms_users` terproteksi.
6. **Tidak Mengganggu Integrasi GAS / Bot WA / Cron**: Skrip backend (`gas/`, `tools/`, `api/push.js`) tetap berjalan aman memakai service key / shared secret header di server-side (bukan anon key publik).

### Perbandingan 2 Pendekatan (Untuk Dipilih Saat Review)

| Aspek | Opsi A — **Supabase Auth Native + `api/auth.js` Alias Username/NIK** *(Direkomendasikan)* | Opsi B — Custom JWT Backend Sendiri (`api/auth.js`) |
| :--- | :--- | :--- |
| Hashing & Rate Limit | Otomatis dari Supabase GoTrue (bcrypt + refresh token rotation) | Harus kelola bcrypt, secret rotation, & refresh table sendiri |
| Login Pakai Username / NIK | Ya — `api/auth.js` me-resolve username/NIK → email internal lalu `signInWithPassword` | Ya |
| Integrasi RLS Supabase | Native (`auth.uid()`, `auth.jwt() -> 'app_metadata'`) | Perlu mint JWT kompatibel `JWT_SECRET` Supabase |
| Biaya / Egress | Free tier mencukupi, sangat hemat egress | Sama, tapi beban maintenance lebih tinggi |

---

## 4. Rencana Implementasi Bertahap (5 Fase)

### Fase 0 — Quick Win Cepat (Tanpa Ubah Alur Login Karyawan)
**Target**: Menutup kebocoran paling fatal sebelum migrasi penuh (estimasi 1 hari kerja, risiko sangat rendah).
- [ ] Ganti seluruh password default lemah (`admin123`, `123456`) pada akun produksi `Superadmin` & `Admin` melalui menu Manajemen User (password kuat min. 10 karakter).
- [ ] Hapus fallback password `'123456'` saat `!u.password` di `verifySupabaseLogin` (tolak login jika akun belum memiliki password).
- [ ] Hapus `DEFAULT_WMS_USERS` berisi password hardcode dari bundle frontend `src/services/supabase.ts` (jika DB unreachable, tampilkan pesan error koneksi, **jangan** fallback login lokal).
- [ ] Perbaiki bug auto-eskalasi `Superadmin`:
  - `src/services/supabase.ts` line ~3873–3889: wajib baca role/permissions asli dari `wms_users` berdasarkan `email`/`auth_user_id` saat Supabase Auth login berhasil (bukan otomatis `Superadmin`).
  - `src/App.tsx` line ~868–871 & ~894–902: selaraskan dengan `isSuperadmin()` di `src/services/permissions.ts` (hapus `'admin'`, `'admin2'`, dan `role === 'admin'`).
- [ ] Tambahkan *auto-migration* hashing saat user login / disimpan: stop menulis plaintext pada `saveWmsUser` dan `upsertKaryawanRecord`.
- [ ] Tambahkan **Rate Limiting** sederhana & log percobaan login gagal (anti brute-force password).
- [ ] Pastikan `supabase.ts` tidak lagi mengembalikan kolom `password` ke UI manajemen user (`select` eksplisit tanpa `password`).

### Fase 1 — Persiapan Skema & Provisioning `auth.users` (Shadow / Dual-Mode)
**Target**: Menyiapkan identitas resmi di Supabase Auth tanpa memaksa karyawan langsung logout atau ganti cara login.
- [ ] Buat file migrasi SQL **`tools/sql/auth_hardening_fase1.sql`**:
  - Tambah kolom `auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL` di `public.wms_users`.
  - Tambah kolom `must_change_password BOOLEAN DEFAULT false`, `failed_login_count INT DEFAULT 0`, `locked_until TIMESTAMPTZ`.
  - Buat fungsi helper SQL untuk RLS: `public.current_wms_role()`, `public.current_wms_store_code()`, `public.current_wms_nik()`, `public.is_wms_superadmin()` yang membaca `(auth.jwt() -> 'app_metadata')`.
  - Buat **tabel audit keamanan** `public.security_audit_log` (login sukses/gagal, ganti password, ubah role/izin, hapus user, export gaji — append-only).
- [ ] Buat skrip sinkronisasi 1-kali **`tools/migrate_wms_users_to_supabase_auth.cjs`** (mode `--dry-run` dulu!):
  - Baca semua baris `wms_users` via `SUPABASE_SERVICE_ROLE_KEY`.
  - Buat user di `auth.users` (pakai email asli bila ada, atau `<username>@internal.wms.local` dengan `email_confirm: true`).
  - Tanam `app_metadata`: `{ wms_user_id, username, role, account_type, nik, store_code, hr_scope, allowed_warehouse_ids }`.
  - Simpan `auth_user_id` kembali ke `public.wms_users`.
  - Reset otomatis akun yang password-nya masih lemah (`'123456'` / kosong) dengan flag `must_change_password = true`.
- [ ] Pastikan endpoint backend `api/auth.js` mendukung **3 aksi**:
  1. `POST /api/auth?action=login` — terima `{ identifier (username/NIK/email), password }`, resolve ke email internal di server (memakai service key), panggil Supabase Auth `signInWithPassword`, catat audit log & lockout sementara bila >= 5× gagal berturut-turut, kembalikan session JWT + profil bersih (tanpa password).
  2. `POST /api/auth?action=refresh` — rotasi refresh token resmi.
  3. `POST /api/auth?action=change-password` — validasi JWT aktif + password lama, ubah password di `auth.users` lewat Admin API, hapus `must_change_password`.
  4. `POST /api/auth?action=admin-upsert-user` — khusus `Superadmin` (diverifikasi JWT di server!), buat/edit user di `auth.users` + `wms_users` + sync `app_metadata` secara atomik.
  5. `POST /api/auth?action=admin-reset-password` — khusus `Superadmin` (tidak pernah mengirim password ke frontend selain input baru).
- [ ] **Mode Dual-Login Sementara (Cut-Over Aman)**:
  - Saat user login lewat form `LoginModal`, aplikasi memanggil `/api/auth?action=login`.
  - Jika user lama belum sempat ter-migrate (hanya selama masa transisi 1–2 minggu), server melakukan verifikasi ke `wms_users` di **sisi server** (bukan browser!), lalu otomatis *just-in-time migrate* user tersebut ke `auth.users` dengan bcrypt.
  - Uji coba terbatas pada 1 akun Superadmin + 1 akun Warehouse + 1 akun Store + 1 akun Karyawan HR.

### Fase 2 — Cut-Over Frontend ke Session JWT Resmi
**Target**: Browser tidak lagi menyimpan role/izin sebagai "sumber kebenaran" dan tidak lagi menyentuh password langsung.
- [ ] Perbarui `src/services/supabase.ts`:
  - `supabaseFetch` dan `getSupabaseClient()` **wajib** menyisipkan `Authorization: Bearer <access_token>` dari Supabase Auth session (otomatis refresh sebelum kadaluarsa).
  - Hapus penggunaan token palsu `sb_tok_...`.
  - Hapus `GET wms_users` untuk autentikasi dari frontend.
  - Simpan hanya token sesi resmi Supabase Auth (dengan auto-logout jika refresh token dicabut atau tidak valid).
- [ ] Perbarui `src/components/LoginModal.tsx`:
  - Tambah dialog paksa **"Ganti Password Wajib"** bila `must_change_password === true` (untuk akun yang sebelumnya pakai password lemah).
  - Tampilkan pesan lockout ramah jika salah password berulang (`"Terlalu banyak percobaan gagal, coba lagi dalam 5 menit."`).
- [ ] Perbarui `src/components/SettingsModal.tsx` (Manajemen Akun & Izin):
  - Semua tambah/edit/reset password/ubah role diarahkan ke `/api/auth?action=admin-*` (menjaga sinkron `auth.users.app_metadata` ↔ `wms_users`).
- [ ] Amankan `api/ai.js`, `api/push.js`, dan endpoint sensitif lainnya:
  - Wajib validasi header `Authorization: Bearer <JWT>` di server via `supabase.auth.getUser(token)` sebelum memproses AI atau kirim Web Push.
- [ ] Perbarui penanganan **Multi-Perangkat & Revoke**:
  - Admin bisa klik **"Keluarkan Semua Sesi"** untuk akun karyawan resign/perangkat hilang (revoke refresh token di Supabase Auth).

### Fase 3 — Penguncian RLS Bertahap (Gelombang Prioritas)
**Target**: Menutup kebijakan `Allow public all access` satu per satu dengan uji regresi di setiap gelombang agar operasional 0 gangguan.

| Gelombang | Tabel Target | Aturan RLS Baru | Catatan Uji |
| :-: | :--- | :--- | :--- |
| **3A — Sangat Sensitif** | `wms_users`, `security_audit_log`, `karyawan` (payroll), `wms_system_docs` (`hr_karyawan_bank_accounts_v1`, `hr_karyawan_salary_history_v1`, `hr_karyawan_kasbon_v1`) | - `wms_users`: user hanya baca profil sendiri (tanpa kolom `password`), write hanya `Superadmin`/service_role.<br>- Kolom gaji/rekening/kasbon/riwayat gaji: hanya `action_hr_view_salary` atau `Superadmin`. | Pastikan Direktori Karyawan, Login, & Presensi tetap normal tanpa HTTP 401/403. |
| **3B — Operasional HR** | `presensi`, `lembur`, `perijinan_cuti`, `izin_pulang_awal`, `roster_shift` | - `employee` hanya `SELECT`/`INSERT` milik `nik` sendiri.<br>- `HR`/`Admin`/`Superadmin` sesuai `hr_scope` (`warehouse` / `all`).<br>- `store` diblokir total (`false`). | Cek absen HP, pengajuan lembur/cuti, approval, dan rekap gaji. |
| **3C — Pesanan & Isolasi Store** | `online_orders`, `manual_shipment`, `retur_barang`, `ig_live_orders`, `internal_requests` (Supabase B) | - Akun `store` hanya akses baris dengan `store_code` miliknya.<br>- `CS`/`Admin`/`Warehouse`/`Marketing` sesuai peran.<br>- `anon` diblokir total. | Cek tab Pesanan Toko, Fulfillment Store, Marketplace, & Live Chat. |
| **3D — Inti Gudang & Katalog** | `master_produk`, `log_produk`, `picking_list`, `putaway_tasks`, `penerimaan_produksi`, `stock_opname_queue`, `pengecekan_sj`, `peminjaman`, `perbaikan_tickets`, `qc_reports`, `live_chat_*` | - Semua wajib `authenticated` (`auth.uid() IS NOT NULL`).<br>- `log_produk`: append-only (`INSERT` untuk operator/scanner, **dilarang `DELETE`/`UPDATE`** selain `Superadmin`).<br>- Store dibatasi read-only terbatas pada data yang memang diperlukan. | Cek Scanner HP/Kamera, Stock Opname, Picking WA/GAS, dan Live Chat. |

- [ ] **Selaraskan Backend GAS & Script Automasi**:
  - Pastikan `gas/Code.js`, `gas/fonnte_handler.js`, `tools/migrate-supabase.cjs`, dan `tools/recompute_analytics_supabase_c.cjs` memakai **`SUPABASE_SERVICE_ROLE_KEY`** (disimpan di Script Properties / `.env`, **bukan** anon key) agar bot WA & sinkronisasi tidak ikut terblokir RLS.
- [ ] **Pembersihan Akhir Tabel `wms_users` & `karyawan`**:
  - Setelah seluruh user aktif 100% terverifikasi memakai `auth.users` selama >= 14 hari, hapus/kosongkan kolom plaintext `password` pada `public.wms_users` & `public.karyawan`.
  - Aktifkan `auth.users` + hapus jalur fallback dual-login lama dari `api/auth.js`.

### Fase 4 — Pengujian Keamanan, Monitoring & Memori Permanen
- [ ] **Uji Penetrasi Mandiri (Checklist Wajib)**:
  - [ ] Coba `GET /rest/v1/wms_users` memakai **anon key** tanpa JWT → wajib **HTTP 401/403 / 0 baris**.
  - [ ] Coba `GET /rest/v1/log_produk` tanpa JWT → wajib ditolak.
  - [ ] Ubah `localStorage.wms_user_role` secara manual di DevTools menjadi `Superadmin` pada akun `Store` → saat refresh atau memanggil API sensitif (`hr_karyawan_bank_accounts_v1`, `admin-upsert-user`, `online_orders` toko lain) → **wajib tetap ditolak server**.
  - [ ] Coba login 5× password salah berturut-turut → akun terkunci sementara & tercatat di `security_audit_log`.
  - [ ] Uji login ulang menggunakan **username**, **NIK**, dan **email** di HP Android, iPhone PWA, & Desktop.
  - [ ] Uji **Scan Barcode Offline Outbox** setelah token expired (auto-refresh token berjalan mulus tanpa data scan hilang).
  - [ ] Uji **Bot WA Fonnte (`#IN`/`#OUT`/`#SO`)** & **Sync GDrive/Calendar GAS** tetap berjalan 100%.
- [ ] **Rollout Egress Check**: pastikan 0 lonjakan egress Supabase saat user login/refresh.
- [ ] **Update Dokumentasi Permanen**:
  - Tambahkan guardrail auth ke `GEMINI.md` dan `docs/memory/WMS_FEATURE_REGISTRY.md` (larang policy `USING (true)` baru pada tabel baru).
  - Perbarui `.env.example` (daftar variabel `SUPABASE_SERVICE_ROLE_KEY`, tanpa nilai rahasia).

---

## 5. Penyesuaian Khusus Lingkungan (Penting Diperhatikan)
1. **Multi-Supabase (A / B / C)**:
   - Pastikan strategi autentikasi disepakati untuk **Supabase B** (`universal_handover_sessions`, `universal_packing_records`, `internal_requests`, `sop_*`) dan **Supabase C** (analitik read-only): gunakan proxy server-side (`/api/*`) dengan service key, atau validasi JWT yang sama (`JWT_SECRET` terverifikasi di proxy) agar tidak memaksa user login 3 kali.
2. **Offline Scanner & PWA Zero-Reload**:
   - Karena operator gudang bisa kehilangan sinyal saat scan (`scannerOutboxService.ts`), session refresh token harus bertahan aman minimal **7–30 hari** (rolling refresh token) dengan pengecekan offline-friendly (jangan paksa logout hanya karena sinyal putus sesaat!).
3. **Karyawan Resign**:
   - Menggabungkan `deactivateKaryawanRecord` (`status_aktif = false`) dengan `supabase.auth.admin.updateUserById(id, { ban_duration: '876000h' })` agar akun langsung tidak bisa login & token lama tertolak.
4. **Kesesuaian dengan Pending Plan #8 & #10**:
   - Field `account_type`, `hr_scope`, `allowed_warehouse_ids`, dan pemetaan PIC multi-gedung (HO / WH 1 / WH 2) langsung dimasukkan ke struktur `app_metadata` JWT pada Fase 1 sehingga tidak perlu migrasi ulang di kemudian hari.

---

## 6. Estimasi Effort & Urutan Eksekusi Aman

| Fase | Estimasi | Downtime | Risiko Operasional |
| :--- | :---: | :---: | :---: |
| Fase 0 (Quick Win & Stop Auto-Eskalasi) | 0,5–1 hari | 0 | Sangat rendah |
| Fase 1 (Skema + `api/auth.js` + Migrasi Shadow) | 1–2 hari | 0 | Rendah |
| Fase 2 (Cut-Over Frontend JWT & Amankan `api/*`) | 1–2 hari | Minimal (user cukup login ulang 1×) | Sedang |
| Fase 3A–3D (RLS Bertahap per Gelombang) | 2–3 hari | 0 (uji bertahap) | Sedang (mitigasi: rollback SQL policy siap pakai) |
| Fase 4 (Uji Penetrasi Mandiri & Pembersihan Kolom Password) | 1 hari | 0 | Rendah |

---

## 7. Pertanyaan Keputusan Sebelum Eksekusi (Review Pemilik)
1. **Konfirmasi Opsi Arsitektur**: Setuju memakai **Opsi A (Supabase Auth Native + `api/auth.js` alias Username/NIK)**?
2. **Masa Aktif Sesi**: Tetap **7 hari** (rolling refresh) atau diperpanjang menjadi **14–30 hari** untuk HP scanner gudang yang jarang logout?
3. **Cakupan Akun Toko (`Store`)**: Apakah akun Store boleh memakai login username lama saja (email internal `<username>@internal.wms.local`) tanpa perlu input email asli?
4. **Kewajiban Ganti Password Awal**: Akun mana saja yang wajib langsung di-flag `must_change_password = true` saat cut-off pertama (semua akun, atau khusus yang masih memakai password default `'123456'` / lemah)?
5. **Akses Supabase B & C**: Apakah akses Supabase B & C akan tetap melalui proxy server-side (`/api/*`) sehingga RLS ketat di Supabase A tidak perlu menduplikasi `auth.users` ke 3 proyek terpisah?
