# PRD & Blueprint: Sistem Log Aktivitas Lintas Semua Modul WMS

- **Status**: `✅ SELESAI (Fase 1–3 · Jalankan tools/sql/wms_activity_logs.sql di Supabase B)`
- **Tanggal Dibuat**: 2027-01-01
- **Dampak Egress**: `0 byte/hari` saat idle (*write-mostly*, *read-on-demand*, 0 polling, 0 realtime); `~15–22 KB` per buka riwayat; penulisan ter-buffer dalam 1 batch `POST`
- **Terkait**: [`docs/PENDING_PLANS.md`](../PENDING_PLANS.md), [`docs/memory/WMS_FEATURE_REGISTRY.md`](../memory/WMS_FEATURE_REGISTRY.md), [`.agents/skills/wms-supabase-egress-guardrails/SKILL.md`](../../.agents/skills/wms-supabase-egress-guardrails/SKILL.md), [`.agents/skills/wms-ui-ux-design-system/SKILL.md`](../../.agents/skills/wms-ui-ux-design-system/SKILL.md), [`.agents/skills/wms-antislop-copy/SKILL.md`](../../.agents/skills/wms-antislop-copy/SKILL.md)

---

## 1. Latar Belakang & Tujuan

WMS Chocochips kini mencakup **38 halaman (`ActivePage`)** lintas operasional gudang, marketplace, toko, produksi, pengiriman, peminjaman, HR/payroll, dan pengaturan sistem. Tim membutuhkan jejak perubahan yang utuh dan mudah dibaca di setiap halaman — bukan hanya saat data dihapus, tetapi juga:

- Kapan pesanan berubah tahap: `Baru → Diproses → Picking → Packing → Resi Diinput → Selesai / Batal`.
- Siapa yang mengubah alamat, qty, harga, resi, SJ DealPOS, status pengiriman, roster shift, lembur/cuti, atau slip gaji.
- Berapa selisih waktu antar tahap operasional agar kendala atau keterlambatan cepat terlihat.
- Tetap **ringan**, **0 byte egress saat idle**, tidak membebani database inti **Supabase A**, dan tampil rapi (*Anti-Slop*) di Desktop maupun HP.

> **Catatan**: Dokumen ini berstatus **Pending Review**. Belum ada perubahan pada kode produksi (`src/`, `public/`, `gas/`) maupun skema database sebelum rancangan ini disetujui.

---

## 2. Prinsip Arsitektur (4 Pilar)

### Pilar 1 — Cakupan Menyeluruh di Setiap Modul & Halaman
Seluruh aksi perubahan data (*create, update, status/tahap, approve/undo, delete, print penting, dan ringkasan batch*) dicatat terpusat lewat 1 helper tunggal `recordActivity(...)` dan `recordActivityBatchSummary(...)` di `src/services/activityLogService.ts`.

Aksi *read-only* (buka halaman, cari barang, filter tabel, pindah tab) **tidak pernah** dicatat.

### Pilar 2 — Tanpa Duplikasi Ledger Fisik (`log_produk`)
`log_produk` tetap menjadi satu-satunya sumber kebenaran (*Single Source of Truth*) untuk setiap scan barcode fisik `#IN`, `#OUT`, `#SO`, `ADJ_IN`, dan `ADJ_OUT`.

- Scan 150 barcode atau impor 200 pesanan **tidak** ditulis 150–200 baris ke `wms_activity_logs`.
- Cukup tulis **1 baris ringkasan sesi/batch** (contoh: *"Impor 142 pesanan Shopee · Batch SHP-270101-A"* atau *"Selesai Stock Opname · 84 SKU, 5 selisih disetujui"*) dengan tautan langsung ke `MutasiLogView` atau dokumen terkait untuk melihat detail per-SKU.
- Pengecualian wajib tercatat 1-per-kejadian: koreksi/hapus baris mutasi, Approve/Undo SO, Purge Lokasi, dan perubahan stok manual berisiko tinggi.

### Pilar 3 — Zero-Tolerance Egress & Hemat Log Ingestion
Mengingat pelajaran insiden egress (`v2.48.4`) dan overage Log Ingestion (`v4.27.1`), rancangan ini mengunci 5 aturan keras:

1. **Isolasi ke Supabase B (`vxongwtxmhjixhzeoidp`)**:
   - Menulis lewat `fulfilmentSupabaseFetch` agar kuota dan performa **Supabase A** (stok inti, picking, `log_produk`, HR) tidak terganggu.
   - Fallback otomatis zero-downtime ke `wms_system_docs` (`wms_activity_logs_fallback_v1`, cap 500 baris terbaru) jika tabel SQL Supabase B belum dijalankan — mengikuti pola `storeServicesHubService.ts` dan `sopWorkflowService.ts`.
2. **Buffered Batch Write Queue (`activityLogService.ts`)**:
   - Event dikumpulkan sementara di antrean memori client dengan **debounce `2.500ms`** atau otomatis terkirim saat mencapai **`15` event** per flush.
   - Saat tab disembunyikan/ditutup (`visibilitychange` / `pagehide`), sisa antrean dikirim memakai `keepalive: true`.
   - Sepenuhnya *fire-and-forget* (non-blocking): kegagalan kirim log tidak pernah menggagalkan atau memperlambat simpan data utama pengguna.
3. **Diff-Only Payload (`computeActivityDiff`)**:
   - Hanya menyimpan field yang benar-benar berubah dalam format `{ namaField: [nilaiLama, nilaiBaru] }` — bukan seluruh objek dokumen sebelum dan sesudah.
   - Redaksi otomatis untuk field sensitif (`password`, `pin`, `token`, `secret`, `api_key`, `hash`).
   - Pemotongan otomatis nilai teks lebih dari `160` karakter agar ukuran tiap baris terjaga di kisaran **`~400–600 byte`** (`~1 KB` termasuk index).
4. **Strict Read-On-Demand (0 Idle Egress)**:
   - **NOL** auto-fetch saat aplikasi boot.
   - **NOL** interval polling latar belakang.
   - **NOL** Realtime WebSocket subscription.
   - Query baca hanya jalan saat pengguna mengklik tombol `Riwayat`, membuka tab `Riwayat` pada detail dokumen, atau membuka halaman `Log Aktivitas`.
   - Menggunakan **Keyset Pagination** (`created_at=lt.<cursor>&limit=35`), `select=` kolom eksplisit (tanpa `select=*`), SWR memori `30 detik`, dan *in-flight deduplication*.
5. **Retensi Hot + Cold Archive (Stabil Jangka Panjang)**:
   - **Hot (0–90 hari)**: tersimpan di tabel `public.wms_activity_logs` Supabase B (`~45–60 MB` stabil).
   - **Cold (> 90 hari)**: diekspor per bulan menjadi arsip terkompresi `.json.gz` ke Storage **Supabase C** (`analytics-blobs/activity-archives/YYYY-MM.json.gz`, ukuran sekitar `~1,5–2 MB/bulan` setelah kompresi `~90%`).

### Pilar 4 — Desain Tampilan Anti-Slop (Desktop & Mobile Native)
Seluruh antarmuka mengikuti standar `wms-ui-ux-design-system`, `wms-antislop-copy`, dan `wms-app-view-consistency`:

- **Pemicu Tenang di Setiap Halaman**: 1 tombol ghost netral berikon jam (`Clock`) dengan label ringkas `Riwayat` (di halaman yang toolbar-nya padat, masuk ke menu `Lainnya ⋯` berbasis `<ResponsiveMenuPopover>`). Tidak ada tombol warna-warni atau *pill soup*.
- **Bahasa Operasional Natural**: Tanpa huruf kolom mentah, tanpa nama tabel/JSON teknis di layar utama (contoh: pakai `"No. Resi"` alih-alih `"tracking_no"`, `"Status berubah dari Diproses ke Packing"` alih-alih `"update status field"`).
- **Monospace Wajib**: Semua kode pesanan, resi, SKU, SJ, invoice, dan waktu (`font-mono tabular-nums`).
- **Anti-Nested-Card & Anti-TDZ**: Maksimal 2–3 level elevasi; seluruh peta label modul/aksi dibungkus dalam `useMemo` atau *lazy getter function* agar tidak memicu *top-level cross-chunk TDZ* (pelajaran `v4.9.1`).

#### 3 Komponen Reusable + 1 Halaman Global

| Komponen | Lokasi Pemakaian | Perilaku Desktop (`>= 640px`) | Perilaku Mobile (`< 640px`) |
| :--- | :--- | :--- | :--- |
| `<ActivityHistoryButton />` | Header semua 38 halaman (atau menu `Lainnya ⋯`) | Tombol ghost `h-8 px-2.5 text-xs` ikon `Clock` + label `Riwayat` | Tombol ikon/kompak target sentuh `40px` |
| `<ActivityHistoryDrawer />` | Panel riwayat kontekstual per modul | Slide-Over kanan (`max-w-lg`, `--wms-shadow-popover`) | Slide-Up Bottom Sheet (`90dvh`, target sentuh `40–48px`) |
| `<EntityLifecycleTimeline />` | Tab `Riwayat` di dalam modal detail 1 dokumen (Pesanan, Retur, Alter, SJ, Pengiriman, Produksi, Peminjaman, Karyawan) | **Lifecycle Stepper** horizontal dengan timestamp WIB & durasi antar tahap (`+18 mnt`, `+23 mnt`) + kronologi perubahan di bawahnya | Stepper ringkas vertikal / scroll horizontal + daftar timeline rapat |
| `ActivityLogView.tsx` (`log_aktivitas`) | Pusat Audit Global (Owner / Superadmin / Manager / Audit berizin) | Mode **`Tabel`** fluid 7 kolom (tanpa `min-w` kaku), filter 1 baris, toggle `Hanya Hapus & Kritis`, baris expandable **Diff Viewer**, `<PageInfoButton>` di samping judul | Mode **`Kartu`** timeline bersih + bottom sheet filter |

- **Kolom `detail_snapshot` & `archive_snapshot_path` (Purge Lokasi / Hapus / Approve SO)**:
  - Aksi destruktif/massal (seperti **Purge Lokasi**, **Hapus Pesanan Online**, **Approve/Undo SO**, **Hapus Tagihan JNE**, **Serah Terima Kurir**) menyimpan daftar produk/item lengkap (`Lokasi | SKU | Nama Produk | Size | Qty Sebelum → Sesudah`).
  - `<= 100` baris disimpan langsung di `detail_snapshot` JSONB; `> 100` baris diarsipkan terkompresi `.json.gz` ke Storage **Supabase C** (`analytics-blobs/activity-snapshots/<id>.json.gz`).
  - Kolom `detail_snapshot` **tidak** di-`SELECT` pada daftar 35 baris; baru ditarik 1 baris on-demand saat pengguna mengklik detail kejadian, lengkap dengan tombol **`Export CSV`** / **`Unduh Lengkap (CSV)`**.
- **Default Akses Ketat (`Warehouse` & `Admin Warehouse`)**:
  - 3 izin baru di `g_ops_audit` (`menu_ops_activity_log`, `action_view_module_activity_drawer`, `action_view_hr_activity_log`) berada di `OPT_IN_ONLY_PERMISSION_KEYS` (`src/services/permissions.ts`) sehingga **tertutup default untuk seluruh akun lain** (termasuk `Manager`, `Operator`, `Store`, `CS`, `Packing`, `HR`, dan non-warehouse Superadmin).
  - Pengelola sistem dapat membuka akses manual ke akun mana pun dari **Menu Pengaturan Pengguna**.

---

## 3. Skema Database (`tools/sql/wms_activity_logs.sql` — Supabase B)

```sql
-- Jalankan di Supabase B (vxongwtxmhjixhzeoidp)
CREATE TABLE IF NOT EXISTS public.wms_activity_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_username    TEXT NOT NULL,
  actor_name        TEXT NOT NULL,
  actor_role        TEXT NOT NULL,
  module            TEXT NOT NULL,         -- contoh: 'pesanan', 'inventory', 'produksi', 'hr'
  sub_module        TEXT,                  -- contoh: 'shopee', 'manual_shipment', 'stock_opname'
  action            TEXT NOT NULL,         -- 'create' | 'update' | 'status' | 'approve' | 'delete' | 'bulk' | 'print'
  severity          TEXT NOT NULL DEFAULT 'info',       -- 'info' | 'warning' | 'critical'
  visibility_scope  TEXT NOT NULL DEFAULT 'global',     -- 'global' | 'store_own' | 'hr_sensitive'
  store_code        TEXT,                  -- terisi bila terkait toko tertentu (isolasi akun Store)
  entity_type       TEXT NOT NULL,         -- contoh: 'online_order', 'manual_shipment', 'pengecekan_sj'
  entity_id         TEXT NOT NULL,         -- contoh: 'SHP-270101-014', 'RTR-0092', 'SJ-0441'
  entity_label      TEXT,                  -- label singkat opsional untuk dibaca manusia
  stage_from        TEXT,                  -- contoh: 'Diproses'
  stage_to          TEXT,                  -- contoh: 'Packing'
  summary           TEXT NOT NULL,         -- 1 kalimat ringkas bahasa Indonesia natural
  changes           JSONB NOT NULL DEFAULT '{}'::jsonb, -- diff-only: { "no_resi": ["", "SPXID049218"] }
  meta              JSONB NOT NULL DEFAULT '{}'::jsonb  -- metadata ringan: { "batch_count": 142, "source": "web" }
);

-- 4 Index tertarget + 1 partial index khusus akun Store
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at
  ON public.wms_activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_module_created
  ON public.wms_activity_logs (module, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_entity_created
  ON public.wms_activity_logs (entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_severity_created
  ON public.wms_activity_logs (severity, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_store_created
  ON public.wms_activity_logs (store_code, created_at DESC)
  WHERE store_code IS NOT NULL;
```

### Aturan Append-Only (Anti-Manipulasi)
- Tidak ada fungsi `update` maupun `delete` di `activityLogService.ts`.
- Tidak ada tombol edit atau hapus baris log di antarmuka mana pun — termasuk untuk Admin biasa.
- Penghapusan data > 90 hari hanya dilakukan oleh proses arsip terstruktur setelah file `.json.gz` terverifikasi tersimpan di Supabase C.
- Saat Fase RLS Supabase ([`PRD_PLAN_KEAMANAN_AUTENTIFIKASI_DAN_RLS_SUPABASE.md`](./PRD_PLAN_KEAMANAN_AUTENTIFIKASI_DAN_RLS_SUPABASE.md)) aktif, policy tabel ini dikunci `INSERT` + `SELECT` saja (tanpa `UPDATE`/`DELETE` untuk role client).

---

## 4. Peta Cakupan Lengkap (8 Domain / Seluruh 38 Halaman WMS)

| No | Domain & Halaman (`ActivePage`) | Aktivitas yang Dicatat | Pola Pencatatan | Scope Privasi |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Pesanan & Fulfilment** (`pesanan_saya`, `manual_shipment`, `packing`, `loading_dock`, `picking_tasks`) | Transisi penuh **`Baru → Diproses/Batch → Picking (Mulai / Selesai / Auto-Tutup / Lanjutkan Sisa) → Packing (Sesuai / Selisih / Manual) → Resi Diinput/Diubah → SJ DealPOS Diinput → Serah Kurir / Selesai → Batal / Hold / Restore Sold`**. Termasuk impor batch CSV/ZIP/RAR, edit alamat/item/catatan, cetak ulang label/SJ penting, resolusi hambatan picking, dan hapus pesanan. | Status & edit: **per kejadian** (diff-only). Impor / bulk resi / bulk cetak: **1 baris ringkasan batch**. | `global` (khusus MS/order milik Store diberi `store_code` + `store_own`) |
| 2 | **Pusat Resolusi & Layanan Store** (`pusat_resolusi` Retur/Refund/Gagal Kirim, Alter/Permak, Layanan Store: Request Barcode, Cek SJ Store, Buying Staff, Request Produk, Label Paket) | Alur **`Diterima → Diproses → Dikirim / Selesai / Batal`**, hasil QC unboxing, ubah produk pengganti/resi/nominal/catatan, pengajuan, cetak, persetujuan, penolakan, serta hapus data layanan store. | **Per kejadian** (diff-only), batch cetak label = **1 ringkasan**. | `store_own` (bila terkait toko) / `global` |
| 3 | **Inventory, Stock Opname & Operasi Stok** (`inventory`, `stock_opname`, `operasi_stok`, `scanner`, `mutasi_log`) | **Approve / Undo SO**, **Purge Lokasi**, relokasi rak, putaway (buat/selesai/batal), replenish & tarik `WH1 ↔ WH2 / Koli`, ubah Setup Area/Prefix/Kapasitas/Prioritas Picking, simpan Denah 2D/3D ke server, **edit/hapus baris `log_produk`**, update Master Produk (delta/full), dan ringkasan sesi scan. | Koreksi/hapus/SO/setup: **per kejadian** (`warning`/`critical`). Scan barcode `#IN`/`#OUT`/`#SO`: **ringkasan sesi** saja (detail SKU tetap di `log_produk`). | `global` |
| 4 | **Pengiriman & Penerimaan Barang** (`pengiriman`, `csv_distribusi`, `penerimaan_barang`) | Pengecekan SJ (simpan/revisi/selesai/hapus/share kekurangan ke picking), Pengiriman Store (**`Dispatched → Proses Kirim → Terkirim / Batal`**, edit trip/driver/koli/no. polisi), Penerimaan Paket & Mutasi Store (tambah manual, simpan hasil scan foto dokumen batch, edit, hapus). | Edit/status/hapus: **per kejadian** (catatan: selaras dengan `audit_logs` eksisting di `pengiriman_store_reports`). Scan dokumen massal: **1 ringkasan batch**. | `global` (`store_own` untuk pengiriman/mutasi milik toko terkait) |
| 5 | **Produksi, QC & Trello UP** (`produksi`, `penerimaan`, `perbaikan`, `trello_up`) | Input/edit/hapus Penerimaan CMT & Kargo, simpan & pulihkan Audit Hitung Ulang, buat/edit/selesaikan laporan & status QC, Share WA/Email/Push Google Sheets, sinkron & edit data Trello UP, alur Perbaikan (`CC`/`PMK`/`DF`). | **Per kejadian** (diff-only). Sync massal Trello / Push Sheet: **1 ringkasan batch**. | `global` |
| 6 | **Peminjaman & Display Live** (`peminjaman`) | Buat/edit/tarik/kembalikan/perpanjang peminjaman (`SPS-`/`PJM-`), perubahan status & item, tambah/edit/tutup campaign Display Live, hapus data. | **Per kejadian** (diff-only). | `global` |
| 7 | **HR, Presensi, Shift & Payroll** (`karyawan`, `presensi`, `roster_shift`, `lembur_cuti`, `hr_approval`, `hr_rekap`) | Tambah/edit/nonaktifkan karyawan, koreksi/hapus presensi, ubah roster shift, ajukan/edit/ACC/tolak lembur & cuti/izin, input/ubah kasbon & BBK, ubah komponen gaji, serta **Publish / Buka Kunci Slip Gaji**. | **Per kejadian** (diff-only; field rahasia seperti password/PIN diredaksi). Ubah roster massal: **1 ringkasan batch**. | **`hr_sensitive`** (terpisah ketat) |
| 8 | **Administrasi, Ekspedisi, Katalog, Agenda & Sistem** (`rekap_tagihan_jne`, `katalog_produk`, `cetak_label`, `cetak_barcode`, `csv_barcode`, `agenda`, `roadmap`, `sop_workflow`, `pengaturan_sistem`, `balancing_analytics`) | Tambah/edit/hapus tagihan JNE & Kargo, tambah/edit/sembunyikan katalog, cetak batch label/barcode penting, buat/edit/selesai agenda/task/project/roadmap, edit & simpan modul SOP, ubah pengguna/role/izin/pengaturan sistem/mapping WA operator, serta rebuild snapshot analytics. | Konfigurasi/hapus/izin: **per kejadian** (`warning`/`critical`). Impor/cetak massal: **1 ringkasan batch**. | `global` (ubah role/user/izin = `critical`) |

*Catatan modul non-mutasi (`dashboard`, `live_chat`, `supabase_migration`)*: `dashboard` menyediakan pintasan widget/drawer ke `Log Aktivitas` bagi role berizin; `live_chat` hanya mencatat tindakan admin seperti buat/hapus grup (bukan isi pesan chat); `supabase_migration` mencatat aksi administratif sensitif saja.

---

## 5. Matriks Role & Isolasi Privasi

| Role / Kelompok Akun | Drawer `Riwayat` per Halaman | Tab `Riwayat` di Detail Dokumen | Halaman Pusat `Log Aktivitas` | Melihat Log `hr_sensitive` (Gaji/Payroll/Karyawan) |
| :--- | :--- | :--- | :--- | :--- |
| **Superadmin / Owner / Manager** | ✅ Semua modul berizin | ✅ Semua dokumen | ✅ Penuh (lintas semua modul) | ✅ Ya (sesuai `hr_scope`) |
| **HR / Admin Payroll** | ✅ Modul HR & modul berizin | ✅ Dokumen HR & berizin | ⚠️ Hanya modul HR bila diberi izin | ✅ Ya |
| **Admin / Warehouse / Gudang / Fulfillment** | ✅ Modul operasional berizin (tanpa `hr_sensitive`) | ✅ Dokumen operasional | ⚠️ Opsional lewat izin khusus `menu_ops_activity_log` | ❌ Tidak |
| **Customer Service (CS)** | ✅ Kanal Marketplace & Resolusi berizin | ✅ Pesanan & retur marketplace | ❌ Tidak (default) | ❌ Tidak |
| **Packing / Produksi / QC** | ✅ Halaman kerja masing-masing | ✅ Dokumen kerja masing-masing | ❌ Tidak (default) | ❌ Tidak |
| **Akun Store / Outlet** | ⚠️ Hanya `store_own` milik `store_code` sendiri | ⚠️ Hanya pesanan/retur/layanan miliknya sendiri | ❌ Dilarang (0 egress) | ❌ Dilarang (0 egress) |

Izin baru yang diusulkan di `src/services/permissions.ts`:
- `menu_ops_activity_log`: membuka halaman pusat `Log Aktivitas` (default aktif untuk `Superadmin`, `Manager`, dan `All`).
- `action_view_hr_activity_log`: membuka filter/baris `visibility_scope = 'hr_sensitive'` (default hanya `Superadmin` & HR berwenang).
- `action_view_module_activity_drawer`: membuka tombol/drawer `Riwayat` di halaman yang memang diizinkan bagi role tersebut (default aktif untuk non-Store; Store otomatis difilter ke `store_code` sendiri).

---

## 6. Estimasi Storage, Egress & Log Ingestion

Perbandingan antara pendekatan naif (catat semua mentah) vs rancangan hemat WMS:

| Metrik | Pendekatan Naif (Semua Mentah) | Rancangan Hemat WMS (3-Tier + Diff-Only + Batch) |
| :--- | :--- | :--- |
| **Volume Baris / Hari** | `~4.000+` baris (ikut catat tiap scan barcode & impor per-baris) | `~350 – 750` baris/hari (mutasi bisnis + ringkasan batch) |
| **Ukuran per Baris (+ Index)** | `~2,5 – 4 KB` (snapshot JSON penuh) | `~0,7 – 1,0 KB` (diff-only + redaksi + potong teks `160` char) |
| **Pertumbuhan Database / Bulan** | `~300 – 450 MB/bulan` (cepat penuh) | `~15 – 22 MB/bulan` |
| **Ukuran DB Jangka Panjang** | Membengkak terus tanpa batas | Stabil **`~45 – 60 MB`** (retensi Hot `90 hari` di Supabase B) |
| **Arsip Lama (> 90 hari)** | Tidak ada / manual | **`.json.gz` di Supabase C** (`~1,5 – 2 MB/bulan`, hemat `~90%`) |
| **Egress Baca Saat Idle / Login** | Ratusan KB – MB jika auto-load/realtime | **`0 byte`** (tanpa auto-fetch, tanpa polling, tanpa realtime) |
| **Egress Baca per Buka Riwayat** | `~200 KB – 2 MB` (tarik besar sekaligus) | **`~15 – 22 KB`** (`limit=35`, keyset cursor, kolom eksplisit) |
| **Beban Log Ingestion (Tulis)** | 1 klik / 1 baris = 1 HTTP `POST` (boros) | **Buffered `2.500ms` / maks `15` event = 1 batch `POST`** |
| **Dampak ke Supabase A** | Tinggi (berebut kuota dengan stok & picking) | **Nol** (diisolasi penuh di Supabase B) |

---

## 7. Rencana Eksekusi Bertahap (4 Gelombang)

### Gelombang 1 — Pondasi Backend & Halaman Pusat Audit
- [ ] Jalankan migrasi SQL `tools/sql/wms_activity_logs.sql` di Supabase B.
- [ ] Buat `src/services/activityLogService.ts` (buffered write queue, `computeActivityDiff`, redaksi sensitif, fallback `wms_system_docs`, keyset pagination, SWR 30 detik, in-flight dedup, 0 polling/realtime).
- [ ] Tambah `ActivePage = 'log_aktivitas'` + izin di `src/services/permissions.ts` & registrasi menu Sidebar (tersembunyi untuk Store).
- [ ] Bangun 3 komponen reusable (`ActivityHistoryButton`, `ActivityHistoryDrawer`, `EntityLifecycleTimeline`) + halaman `ActivityLogView.tsx` (Desktop Tabel + Mobile Kartu + Diff Viewer + `<PageInfoButton>` + bebas top-level TDZ).

### Gelombang 2 — Pesanan, Fulfilment, Resolusi & Layanan Store
- [ ] Pasang pencatatan siklus lengkap (`Baru → Diproses → Picking → Packing → Input Resi → SJ DealPOS → Serah Kurir / Selesai / Batal`) di:
  - `onlineFulfilmentService.ts`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `IgLiveTab`
  - `gasManualShipment.ts`, `ManualShipmentTab`, `AlterationRepairTab`
  - `universalFulfilmentScanService.ts` (packing & serah kurir)
  - `pickingZoneAndAuditService.ts` & `PickingTasksView`
  - `returBarangService.ts`, `onlineReturnsService.ts`, `storeServicesHubService.ts`
- [ ] Tanam tab **`Riwayat`** (`<EntityLifecycleTimeline />`) di modal detail Pesanan, Retur, dan Alter.
- [ ] Pasang `<ActivityHistoryButton />` + `<ActivityHistoryDrawer />` pada header masing-masing halaman.

### Gelombang 3 — Inventory, SO, Pengiriman, Produksi, Peminjaman, HR & Sistem
- [ ] Instrumentasi **Inventory / SO / Operasi Stok / Mutasi Log / Scanner** (ringkasan batch scan tanpa duplikasi `log_produk`).
- [ ] Instrumentasi **Pengiriman Store, Pengecekan SJ, Penerimaan Barang** (termasuk menyelaraskan tampilan dengan `audit_logs` eksisting di `pengiriman_store_reports`).
- [ ] Instrumentasi **Produksi CMT & Kargo, Audit Hitung Ulang, QC, Perbaikan, Trello UP**.
- [ ] Instrumentasi **Peminjaman (`SPS-`/`PJM-`) & Display Live**.
- [ ] Instrumentasi **HR, Presensi, Roster Shift, Lembur/Cuti, Kasbon/BBK, Payroll** (seluruhnya bertag `hr_sensitive`).
- [ ] Instrumentasi **Rekap JNE/Kargo, Katalog, Barcode/Label, Agenda/Task/Project, SOP, Pengaturan Sistem/User/Role, & Analytics**.

### Gelombang 4 — Retensi Arsip Bulanan `.json.gz` (Supabase C)
- [ ] Buat tool CLI `tools/archive_activity_logs.cjs` (mode `--dry-run` wajib dulu) untuk mengekspor log `> 90 hari` per bulan menjadi `.json.gz` ke bucket `analytics-blobs/activity-archives/YYYY-MM.json.gz` di Supabase C.
- [ ] Tambahkan tombol opsional **"Cari Arsip Lama (> 90 hari)"** di `ActivityLogView.tsx` (strict on-demand, 0 egress bila tidak diklik) untuk membaca arsip bulan yang dipilih.

---

## 8. Checklist Verifikasi Wajib Sebelum Rilis

- [ ] **Uji 0-Egress Idle**: Buka WMS, login, pindah ke 5 halaman utama tanpa mengklik `Riwayat` — pastikan **0 request `GET`** ke `wms_activity_logs`.
- [ ] **Uji Batch Buffer**: Lakukan 5 perubahan beruntun dalam `< 2 detik` — pastikan terkirim sebagai **1 request `POST`** (bukan 5 request terpisah).
- [ ] **Uji Non-Blocking**: Simulasikan endpoint log gagal sementara — pastikan simpan pesanan/edit/SO utama tetap berhasil tanpa error.
- [ ] **Uji Redaksi Rahasia**: Ubah data user/karyawan ber-password — pastikan `changes` tidak pernah memuat nilai password, PIN, atau token.
- [ ] **Uji Isolasi Role**: Akun Store tidak pernah melihat log gudang/toko lain; Admin Gudang tidak pernah melihat log `hr_sensitive`.
- [ ] **Uji Timeline Siklus Pesanan**: Satu pesanan uji menempuh `Baru → Diproses → Packing → Resi → Selesai` dan durasi antar tahap tampil akurat dalam WIB.
- [ ] **Uji Build & Kualitas**: `npm run build`, `npm run lint`, `node tools/wms_ui_audit.cjs scan --target <path>`, `node tools/wms_perf_audit.cjs scan --target <path>` — pastikan **`0 HIGH/CRITICAL`** dan nol *top-level cross-chunk TDZ*.
