# Antigravity Agent Guidelines — WMS Inventory Chocochips

Aturan permanen ini berlaku untuk **SEMUA tugas & SEMUA agen coding** yang bekerja pada proyek WMS Inventory. File ini dijaga ringkas (< 15 KB) agar 100% terbaca utuh tanpa terpotong.

---

## 1. Pre-Task: Sync GitHub, GAS, Memori Permanen & AI Dev Backlog
Sebelum memulai analisis, perencanaan, edit kode, atau perintah apa pun:
1. **Pull Git Updates**: Jalankan `git pull --rebase` untuk memastikan repositori lokal sinkron dengan `origin/main`.
2. **Check GAS Live Status**: Jalankan `node tools/gas_status.cjs` untuk cek versi deployment Google Apps Script.
3. **Pull AI Dev Reports**: Jalankan `node tools/pull_ai_dev_reports.cjs` untuk menarik laporan tugas yang belum bisa dieksekusi AI dari Supabase ke `docs/memory/AI_CAPABILITY_GAPS.md`.
4. **Baca Memori Permanen**: Tinjau `docs/memory/WMS_FEATURE_REGISTRY.md`, `docs/memory/WMS_MODULE_CHANGELOG.md`, dan `docs/PENDING_PLANS.md` sebelum mengubah modul apa pun agar tidak melanggar invarian fitur yang sudah tertanam.

---

## 1B. Mandatory Data Evaluation & HR Integrity Guardrails (`.agents/skills/wms-data-evaluation-double-check/SKILL.md` & `.agents/skills/wms-hr-integrity-guardrails/SKILL.md`)
- **DILARANG mengklaim rumus/perhitungan/sinkronisasi "sudah benar" hanya dari membaca kode statis.** Setiap kali mengevaluasi laporan, gaji/payroll, absensi, stok, picking, atau rekap, **WAJIB uji langsung dengan data nyata lintas tabel** dan **audit seluruh populasi periode tersebut** (bukan hanya 1 contoh yang disebut pengguna).
- **Wajib cek 5 titik**: (1) konflik lintas tabel (mis. `perijinan_cuti` Disetujui vs `presensi` Hadir sintetis `08:00-17:00`, atau `lembur` di tanggal cuti/jam kerja shift), (2) duplikat & mismatch nominal (`lembur` ganda / `total ≠ durasi × rate`), (3) mismatch timestamp vs catatan log, (4) toleransi & prioritas jadwal (`roster_shift` aktual + toleransi 15 mnt), dan (5) kelengkapan atribut master (`tgl_bergabung` kosong pada karyawan baru).
- **HR Preventive Guardrails (`hrValidationUtils.ts`)**: Sistem WAJIB menolak (baik di UI 0-egress maupun di service `supabase.ts` & `HrApprovalView`): (a) lembur duplikat/beririsan di tanggal sama, (b) lembur menabrak jam kerja shift reguler (mis. Shift 1 `08:00–17:00` vs lembur `06:00–09:00`) **kecuali** mode eksplisit **Lembur Jam Istirahat (`[LEMBUR ISTIRAHAT]`, `<= 1 jam` & penuh di dalam shift, wajib masuk antrean Approval Atasan)**, (c) lembur di tanggal Cuti/Izin/Sakit aktif, (d) durasi lembur `<= 0` atau `> 12 jam`, (e) cuti tanggal terbalik/ganda/bentrok lembur aktif, (f) input/ubah/hapus/ACC lembur atau cuti pada periode gaji yang Slip Gajinya sudah di-Publish (`PUBLISHED_PAYROLL_LOCKED`), & (g) pengajuan mandiri lembur backdate `> 31 hari` (`H+3` tampil warning); serta WAJIB menyinkronkan `total_lembur = Math.round(durasi_jam × rate_lembur)` setiap kali lembur dibuat/diedit.
- **Safe Remediation**: Bug kode wajib diperbaiki + diberi detektor peringatan otomatis (0 byte egress tambahan); data historis produksi di Supabase **dilarang dihapus/ditimpa diam-diam tanpa konfirmasi pengguna** (laporkan rincian per ID/tanggal secara transparan).

---

## 2. Supabase Migration, Schema & ZERO-TOLERANCE Egress Guardrails
- **🚨 KEBIJAKAN ZERO-TOLERANCE EGRESS (WAJIB DIPATUHI SEMUA AGEN — PELAJARAN INSIDEN FATAL 3.836 GB/HARI)**:
  - Pada 29–30 Nov 2026 (`v2.45.0` -> diperbaiki di `v2.48.4`), 1 bug *infinite PostgREST loop* (`ManualShipmentTab` `useEffect([orders, productCatalog])` -> `fetchStockForSkus` -> `wms_sku_locations_patched` -> `App.tsx` alokasi array baru tanpa diff) membakar **3,836 GB dalam 1 hari (99,7% PostgREST)** dan mengancam kuota Free Plan (5 GB/bulan). **KESALAHAN SERUPA ATAU PEMBENGKAKAN EGRESS TIDAK EFISIEN DILARANG KERAS TERULANG.**
  - **Prinsip Purpose-Driven & Zero-Waste Query**: Setiap request Supabase **WAJIB** memiliki fungsi operasional aktif & jelas. **DILARANG** menambah fitur auto-sync, background fetch, speculative pre-fetch, live enrichment untuk arsip pesanan selesai/dikirim/batal, atau polling cepat yang tidak mutlak dibutuhkan pengguna saat itu.
  - **6 Larangan Mutlak Egress**: (1) **DILARANG** menaruh `productCatalog` / array `orders` mentah di dependency `useEffect`/`useCallback` yang memanggil `fetchStockForSkus` atau fetch Supabase lain — wajib `useRef` + signature aktif memoized; (2) **DILARANG** memutasi state global / men-dispatch event patch (`wms_sku_locations_patched`) tanpa *diff check* perubahan nyata; (3) **DILARANG** menarik stok live atau progres picking untuk pesanan `dikirim`/`selesai`/`batal`; (4) **DILARANG** menjalankan fetch/listener realtime tanpa debounce (`>= 600–1500ms`), cooldown, in-flight dedup, & skip `document.hidden` (waspadai Desktop Multi-Tab Keep-Alive); (5) **DILARANG** memasang efek auto-heal full-sync tanpa `useRef(false)` once-guard; (6) **WAJIB** gunakan SWR cache / IndexedDB (`localDb.ts`), **watermark gate ~150B** (`fetchSupabaseWatermark`) sebelum re-fetch tabel sedang/besar (`pengecekan_sj`, `wms_settings`, `penerimaan_produksi`, `manual_shipment`, `wms_system_docs`), probe ringan (~200B) untuk interval polling, lazy-load tab berat, selalu pakai `select=...` spesifik + `limit=...`, dan baca `.agents/skills/wms-supabase-egress-guardrails/SKILL.md` + `SUPABASE_EGRESS_GUARDRAILS.md` sebelum mengubah query apa pun.
- Setiap perubahan skema tabel, payload model, `src/services/supabase.ts`, file `.sql`, atau sinkronisasi GAS wajib menyelaraskan modul migrasi (`migrate.js`, `tools/migrate-supabase.cjs`, `test-webhook.ts`).
- **Penyimpanan**: Data bisnis ke Supabase; foto dokumentasi ke Google Drive (via GAS).

---

## 3. Post-Task: Memori Permanen, Bump Version, Build & Auto-Deploy
Setelah modifikasi selesai, jalankan siklus rilis penuh:
1. **Update Memori Permanen Global & Upgrade Skill (WAJIB)**: Perbarui skill terkait di `.agents/skills/` (atau buat skill guardrail baru setiap temuan bug/fitur baru agar semua agen memahami invarian terbarunya), perbarui `docs/memory/WMS_FEATURE_REGISTRY.md` (jika ada modul/fitur/invarian baru), dan tambahkan ringkasan perubahan di paling atas `docs/memory/WMS_MODULE_CHANGELOG.md`.
2. **Semantic Versioning Matrix (`tools/bump_version.cjs` — detail lengkap di `.agents/skills/wms-app-release-update/SKILL.md`)**:
   - **Patch** (`--type patch`, default): bug fix, perf/egress, index SQL, polish UI minor, docs/skill (tanpa fitur baru).
   - **Minor** (`--type minor` / `--minor`): fitur/modul/tab/export/automasi baru atau perubahan DB *additive*.
   - **Major** (`--type major` / `--major`): wajib usulkan ke user jika memenuhi ≥1 dari 4 trigger (Core Schema/RBAC, Topology Multi-DB/Multi-Gedung/`minSupportedVersion`, Global UI Redesign, atau PRD Milestone/minor > `.50`). Wajib `--notes` baru unik (anti-stale), `versionCode` monotonik (`M*10000+m*100+p`), lalu `node tools/bump_version.cjs verify-release` (`passed: true`).
3. **Validate Build, Lint & Audit UI/Performa**: Jalankan `npm run build`, `npm run lint`, serta audit UI & performa pada file frontend yang diubah (`node tools/wms_ui_audit.cjs scan --target <path>` dan `node tools/wms_perf_audit.cjs scan --target <path> --output ...`) — pastikan `0` temuan `HIGH`/`CRITICAL`.
   - **🚨 LARANGAN MUTLAK Top-Level Cross-Chunk TDZ (Pelajaran Insiden Crash Blank Screen `v4.9.0` → `v4.9.1`)**: Karena `vite.config.ts` (`manualChunks`) membentuk siklus `wms-services` ↔ `wms-ops-core` ↔ `wms-store-chat`, chunk **`wms-store-chat` (`PesananSaya/*`, `PusatResolusi/*`, `LiveChat/*`) dapat dieksekusi SEBELUM `wms-services`**. **DILARANG** mengevaluasi `const`/`let` hasil impor dari `src/services/*` di level atas (*module top-level*) pada file komponen mana pun (mis. `const X_MAP = new Map(IMPORTED_ARRAY.map(...))` → memicu `ReferenceError: Cannot access '...' before initialization` / layar putih total saat boot meski `tsc` & `vite build` lulus). Selalu bungkus inisialisasi turunan tersebut di dalam komponen (`useMemo`) atau *lazy getter function*.
4. **Deploy GAS (jika `gas/` berubah)**: Jalankan `node tools/gas_deploy.cjs`.
5. **Commit & Push**: Commit perubahan beserta `package.json`, `src/config/appVersion.ts`, `public/version.json`, dan `docs/memory/*`, lalu `git push origin main`.
6. **Mandatory Proactive Deployment Status**: Selalu sertakan tabel `### 🚀 Deployment Status` di akhir jawaban (Versi & Build Hash, Git Commit, Vercel Auto-Deploy, GAS Status).

---

## 4. WMS Stock Opname (SO) Blueprint
- Dihitung ketat per invoice scan tipe `SO` (WA `#SO`, Web Scanner, atau CSV/Excel).
- **0-Scan Rule**: SKU di `stok_real_fisik` pada lokasi terkait yang tidak discan dianggap `Scan Fisik = 0`.
- **Formula Wajib**: `Selisih = Scan Fisik - Stok Sistem Database`.
  - `Selisih > 0` -> `ADJ_IN`; `Selisih < 0` -> `ADJ_OUT`; `Selisih = 0` -> Skip.
- Penyesuaian (`ADJ_IN`/`ADJ_OUT`) HANYA boleh dibuat saat user berwenang klik **Approve Stock Opname**.

---

## 5. Core Flow (`log_produk`) & Picking Task Sync
- **`log_produk` adalah Single Source of Truth (Append-Only)**: DILARANG auto-generate shadow `#IN`/`#OUT` saat operasi normal. Semua mutasi fisik wajib berasal dari scan operator (kecuali Approve SO).
- **Explicit Picking Correlation**: Korelasi scan WA (`#OUT [invoice_picking]`) wajib menggunakan `invoice_picking` unik — DILARANG menebak dari `no_sj`, lokasi, atau timestamp.
- **Human Accountability**: Sistem dilarang menutup anomali under-pick/over-pick otomatis; operator wajib menyelesaikan lewat scan fisik.
- **Picking Completion & Continuation Guardrails**: Setiap perubahan `PickingTasksView`, `completePickingSuratJalanSupabase`, `reopenRemainingPickingSJSupabase`, atau outbox picking WAJIB mematuhi `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md` (parallel chunk `PATCH` + SJ-wide sweep `status=neq.SELESAI`, regenerasi lokasi live `stok_real_fisik`, serta anti-double `#OUT` delta).
- **Auto-Tutup Tugas Picking Kadaluarsa (Aturan 3 Kondisi — `v2.85.0`)**: Operator gudang sering melakukan `#OUT` via WA format biasa sehingga antrean `picking_list` tidak terdeteksi selesai. Untuk mencegah antrean kadaluarsa & hambatan palsu: (1) begitu **≥ 1 pesanan** dalam 1 batch mencapai tahap **Sudah Packing / Menunggu Pickup/Drop / Selesai / Dikirim**, seluruh tugas picking aktif batch tersebut di semua zona (`<batch_id>`, `-BF`, `-WH2`, dst.) **WAJIB otomatis ditutup ke `SELESAI`** (`picker_name = 'Auto-Selesai (Packing/Kirim)'`, **NOL baris `#OUT` palsu di `log_produk`**, nol auto-staging) & seluruh hambatan picking batch dibekukan (`frozenBatchIds`); (2) bila **100% pesanan** dalam batch berstatus `Batal`/`Pengembalian`, seluruh batch otomatis ditutup (`Auto-Batal (Pesanan Batal)`) & hambatan dibekukan; (3) bila baru sebagian pesanan batal (belum ada yang packing/kirim), tugas picking batch tetap aktif dan hanya pesanan batal/hold yang dikecualikan dari hambatan.

---

## 6. Restore Point
- Tag stabil pra-picking-sync: `restore-point-pre-picking-sync` (`docs/blueprints/RESTORE_POINT.md`).

---

## 7. Area Mapping & Picking Prioritization (`getAreaFromLokasi`)
- **Priority 1**: Warehouse (`A/B/C/D/E001-100`), Warehouse 2 (`F/G/H/I001-100`), Aksesoris (`BELT/CARD/GIFT/BOX...`), Transit (`X`/`TRANSIT`).
- **Priority 2**: Kolian (`R0/V0/Z0...`).
- **Priority 3**: Blok F (`TIKTOK`, `SHOPEE`, `STUDIO`, `IGLIVE`).
- **Priority 4**: `OnProgress` (`NEW001–999` & `BIS001–999` — lokasi virtual stok on progress **tanpa batas kapasitas** sebagai penanda agar produk yang sudah mulai jual/distribusi/permintaan tidak disangka kosong/sold, diprioritaskan setelah stok fisik P1–P3 dan ikut tampil di `isPickingEligibleForPengecekan`).
- **DO NOT PICK**: Perbaikan (`CC...`, `PMK...`, `DF...`, `SORTIR`), Sortir, `Staging` (`ONLINE`/`OFFLINE`), & Anomali selalu dikecualikan dari picking otomatis. Khusus Pengecekan SJ memprioritaskan Priority 1 & 2 (plus `OnProgress` sebagai penanda virtual).
- **Paritas Backend GAS Wajib**: Fungsi `getArea(lokasi)` di `gas/fonnte_handler.js` & `gas/Code.js` **WAJIB** selalu sinkron dengan `getAreaFromLokasi` (`F/G/H/I` → `Warehouse 2`, `ONLINE`/`OFFLINE` → `Staging`). Karena `stok_real_fisik` adalah VIEW yang di-`GROUP BY (sku, lokasi, area)`, ketidakcocokan label area antara WA & App akan memecah satu rak menjadi dua baris terpisah (`Anomali` + `Warehouse 2`).
- **Resolusi Anomali**: Jika lokasi valid namun salah label area -> koreksi label `area` saja (DILARANG `ADJ_OUT`/`ADJ_IN`). Jika lokasi tidak valid di denah -> wajib verifikasi & approval manusia.

---

## 8. Master Produk Lookup & Role-Aware FAQ Sync
- **Master Produk Integrity**: Nama produk dan size di seluruh modul WAJIB menggunakan lookup SKU Master Produk (`lookupProductBySku` di `src/utils/productLookup.ts`). Dilarang memunculkan anomali nama/size di luar master data.
- **Mandatory FAQ Sync**: Perubahan fitur/tombol/alur di `ManualShipmentTab`, `AlterationRepairTab`, atau `ReturBarangTab` wajib menyinkronkan `src/data/initialStoreFaq.ts` dengan perspektif peran ketat (Store PIC tidak boleh disuruh klik tombol khusus Admin).

### 8B. Isolasi UI Berbasis Role (`Store` vs `Admin/Warehouse` vs `CS` vs `User Lain`)
Setiap komponen operasional pesanan, picking, dan stok **WAJIB** memfilter visibilitas UI sekaligus meng-gate pemanggilan query audit agar akun Store dan pihak tidak berkepentingan tidak pernah melihat kontrol internal gudang maupun bocor egress:
- **Yang WAJIB & Boleh Tampil di Akun Store (`isStoreAccountSession`)**: hanya pesanan milik toko tersebut (`Pesanan Toko Saya` & `Fulfillment dari Toko Saya`), status baca-saja (`Belum Terima WH`, `Sudah Terima`, `Menunggu Resi`), tombol `SJ Struk`, `Kirim` / `Tandai Dikirim Store`, `WA Resi`, `Ajukan Batal ke Admin`, dan subjudul alur Store.
- **Yang DILARANG KERAS Tampil di Akun Store & User Tidak Berkepentingan**:
  - Banner **`Hambatan Picking`** (`Temuan Hambatan Picking` / `Hambatan Picking Manual Shipment` / `Resolve`), Modal **`OnlinePickingObstaclesModal`** (`Kroscek Stok & Tindak Lanjut`), serta fetch audit `picking_list` / `#OUT` (`fetchManualPickingProgress` / `fetchOnlinePickingProgressWithAudit`) -> **0 byte egress** bagi role yang tidak berwenang.
  - Tombol/badge operasional gudang internal: `Cetak Picking A4`, `Label A6`, `Update Resi`, `Input SJ DealPOS`, `Tandai Sold`, `Tandai Terima`, `Batalkan Pesanan`, `Hapus Pesanan`, `Tandai Resolve`, `Lanjutkan Sisa Picking Warehouse`, badge picking SKU/order (`Short Pick`, `Menunggu Blok F`, `✓ Picked`), dan subjudul alur Admin Gudang.
- **Pengecualian Terkontrol Customer Service (`isCustomerServiceSession`)**:
  - `canAccessPickingObstacles(session, 'marketplace')` (`src/services/permissions.ts`): **Admin / Superadmin / Warehouse / Gudang / Manager / Fulfillment** mendapat akses penuh di **Manual Shipment & Marketplace**; **Customer Service** (`chococs1`/`chococs2`, role `Customer Service`) sebagai pengelola pesanan marketplace mendapat akses **KHUSUS di kanal Marketplace** (`Shopee`, `TikTok`, `Website`, `WooCommerce`) dan **TIDAK** di `Manual Shipment`; sedangkan **Store & user lain tidak berkepentingan** ditolak di semua kanal.

---

## 9. Pusat Resolusi — Retur Barang (`PUSAT_RESOLUSI_RETUR_BLUEPRINT.md`)
- Disimpan terisolasi di `public.retur_barang` dengan prefix `RTR-` (difilter keluar dari `manual_shipment`).
- 3 tahap deterministik: `diterima` (email via GAS) -> `diproses` (cetak Label A6 / Picking List / input SJ DealPOS Gudang Retur) -> `dikirim` (input `no_resi`).
- Label A6 (`100mm x 150mm`) & Picking List A4 wajib mencetak `produk_pengganti`, bukan `produk_pesanan`.

---

## 10. UI/UX, Responsive Desktop & Mobile Native, 2-Mode & Print Standards
Patuhi skills di `.agents/skills/`:
- **Anti-Slop Copywriting (`.agents/skills/wms-antislop-copy/SKILL.md`)**: Gunakan bahasa operasional Indonesia yang natural dan ringkas; dilarang menampilkan huruf kolom mentah (`Kolom D Kosong`, `Kolom C`) atau jargon AI/dev (`memparsing`, `staging`, `upsert`, `total baris GSheet`) di teks UI.
- **Theme & Anti-Pelangi Tombol**: Maksimal **1 tombol solid primary** (`bg-indigo-600 text-white`) per baris/toolbar; tombol sekunder berupa outline netral. Gunakan `font-mono` untuk SKU, Order ID, Resi, SJ, DealPOS.
- **Fluid Desktop & Native Mobile**:
  - Desktop (`>= 768px`): Web-based, fluid elastis (`w-full max-w-full`, anti dead-zone saat zoom-out), default mode `Tabel`.
  - Mobile (`< 640px`): Rasa aplikasi seluler native, target sentuh `40–48px`, tab navigasi horizontal swipe (`overflow-x-auto no-scrollbar`), filter sekunder via **Slide-Up Bottom Sheet**, mode Tabel compact pas layar (zero horizontal scroll), default mode `Kartu`.
- **2-Mode Standard**: Hanya `Tabel` & `Kartu` (`split` dideprekasi). Gunakan $O(1)$ `Map` lookups.
- **Pencarian Inventory Terstruktur & Anti-Lag + Serian Utuh Replenish**: (1) `filterAreaRows` / `filterRows` / `filterLocationRows` (`inventoryModel.ts`) WAJIB memakai pencocokan terstruktur (`pLower`/`skuLower`/`kategoriLower` substring, `sizeLower` eksak, `areaLower` & `locCodesLower` **eksak/prefix**, dilarang menggabung `locStr`/label grup komparasi ke string flat agar `"hope"` tidak pernah mencocokkan `"SHOPEE"`). (2) `InventoryView.tsx` WAJIB **pre-sort sekali** per `(allAreaRows, sortOption)`, pass `skipRowSpanRecalc: true` saat filter linear, debounce `120ms` pada search/lokasi, & membungkus `InventoryList` dengan `React.memo`. (3) Rekomendasi Replenish (`generateInterWarehouseTransferPlan`, `keepCompleteSizeRuns: true` default) WAJIB mengelompokkan per `baseModel` agar seluruh serian size (`XS/S/M/L/XL`) ditarik utuh ke rak yang sama tanpa terpotong batas SKU.
- **Analisa Pesanan Anti-SLOP (`.agents/skills/wms-order-analytics-playbook/SKILL.md`)**: Dashboard `Pesanan Saya → Analisa` wajib mengikuti playbook analisa 8 pilar (Harian/Mingguan/Bulanan/YoY, 7 tier pengiriman, forensik pembatalan, produk/size/ABC Pareto, kanal & jam puncak), lazy-load slim query hemat egress, isolasi mutlak akun Store, dan permukaan datar Anti-SLOP tanpa nested cards/pill clutter/fake score.
- **5 Format Cetak**: A4 Picking/SJ, WA Grup Tree, Picking Task QR, Label Thermal A6, Struk Thermal 58/80mm.

---

## 11. Zero-Reload Background Update & Active Screen Protection
- Data bisnis disinkronkan realtime tanpa reload halaman.
- Update bundel PWA diunduh di background; klik **"Perbarui"** hanya menjalankan `prepareUpdateInBackground()` (TIDAK boleh `window.location.reload()` langsung) dan aktif aman saat berpindah menu (kecuali staging scan sedang aktif) atau saat user klik eksplisit **"Muat Ulang Sekarang"**.

---

## 12. Live Chat Guardrails
- Perubahan pada `liveChatService.ts`, `LiveChatWorkspace.tsx`, `LiveChatFloatingWidget.tsx`, atau `public/pwa-extras.js` wajib membaca `.agents/skills/wms-live-chat-guardrails/SKILL.md`.

---

## 13. Desktop Multitasking Isolation (`>= 1024px` Only)
- Multi-Tab Keep-Alive & Slide-Over Companion Drawer HANYA aktif di Desktop (`>= 1024px`).
- Pada HP Seluler (`< 1024px`), render **hanya 1 halaman aktif (`activePage`)** secara eksklusif (unmount halaman lain) agar RAM ringan dan kamera/scanner tidak terganggu.

---

## 14. Mandatory Permanent Global Feature Memory, Cross-Agent GitHub Sync & AI Self-Reporting Backlog
1. **Sinkronisasi Memori Dua Arah (AI Studio <-> GitHub <-> Antigravity)**:
   - GitHub (`origin/main`) adalah satu-satunya perantara kebenaran (*Single Source of Truth*) antara agen **AI Studio** dan **Antigravity**.
   - Semua berkas memori (`GEMINI.md`, `docs/memory/*`, `docs/PENDING_PLANS.md`, `docs/plans/*`) wajib memakai **relative path Markdown** (bukan `file:///d:/...`) agar terbaca konsisten di kedua lingkungan.
   - Setiap perpindahan kerja antar agen wajib mendokumentasikan status pending & checklist eksekusi di `docs/PENDING_PLANS.md` dan `docs/plans/PRD_PLAN_*.md`.
2. **Memori Permanen Menyeluruh & Continuous Skill Upgrade**: Setiap temuan perbaikan bug atau penambahan fitur baru pada modul apa pun **WAJIB** memperbarui:
   - Skill terkait di `.agents/skills/*/SKILL.md` (tanamkan pola/invarian/log bug baru agar seluruh agen coding memahami lesson-learned secara otomatis).
   - `docs/memory/WMS_FEATURE_REGISTRY.md` (jika ada modul, tab, tool, tabel, skill, atau invarian baru/berubah).
   - `docs/memory/WMS_MODULE_CHANGELOG.md` (ringkasan perubahan terstruktur di entri teratas).
3. **AI Self-Reporting Loop**:
   - Saat Asisten AI WMS menerima permintaan pengguna yang belum bisa dieksekusi, AI mencatat spesifikasi ke Supabase (`wms_system_docs` -> `wms_ai_capability_gaps_index`) melalui tool `report_ai_capability_gap`.
   - Agen coding menarik laporan ini lewat `node tools/pull_ai_dev_reports.cjs` ke `docs/memory/AI_CAPABILITY_GAPS.md`, lalu menandai selesai setelah diimplementasikan dengan `node tools/pull_ai_dev_reports.cjs --resolve <GAP-ID> "<catatan>"`.
4. **Pending Plans Awareness**: Hormati status rencana yang ditandai `⏳ PENDING REVIEW` di `docs/PENDING_PLANS.md` (jangan dieksekusi sebelum disetujui user), dan eksekusi/verifikasi item berstatus `⏳ PENDING EXECUTION (ANTIGRAVITY)` sesuai PRD-nya.
