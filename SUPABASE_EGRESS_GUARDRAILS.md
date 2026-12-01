# Supabase Egress Guardrails & Low-Bandwidth Architecture Standard

> **Status**: MANDATORY FOR ALL AGENTS & DEVELOPERS  
> **Target Sehat**: Pure JSON/text traffic **< 30–50 MB/hari** (Free Plan limit: **5 GB/bulan** ≈ 160 MB/hari).  
> **Catatan Aset**: Seluruh gambar/foto produk & bukti transaksi disimpan di **Google Drive**, bukan Supabase Storage. Oleh karena itu, lalu lintas Supabase 100% berupa data teks JSON dan **TIDAK SEHARUSNYA** membengkak hingga ratusan MB per hari.

---

## 1. Latar Belakang Insiden (20 November 2026)

Pada 17–20 November 2026, penggunaan Supabase Egress melonjak hingga **~562 MB/hari** (**PostgREST 88% / 494,6 MB** + **Realtime 12% / 67,6 MB**), mengancam kuota Free Plan (5 GB/bulan) habis dalam ~9 hari.

Hasil audit codebase menemukan 5 penyebab utama:
1. **Polling Agresif di Atas Realtime (`PickingTasksView.tsx`)**: Menarik `fetchPickingListFromSupabase(true)` (800 baris `picking_list` + 100 baris `peminjaman`) setiap **10,5 detik** dan refresh per SJ setiap **3,5 detik**, padahal Realtime `broadcast` + `postgres_changes` sudah aktif.
2. **Polling Global Semua User (`liveChatService.ts`)**: Menarik `wms_chat_rooms_index_v1` & `wms_chat_tombstones_v1` + mengirim `trackPresence()` setiap **8 detik** oleh seluruh akun yang login.
3. **Full-Table Fetch Tanpa Cache & Limit (`fetchManualShipments`)**: Query `manual_shipment?select=*&order=created_at.desc` tanpa `limit` dan tanpa SWR cache/deduplikasi, sehingga memanggil berulang kali menarik seluruh riwayat beserta JSON `notes_paket` (`history_logs`, `alteration_repair_data`).
4. **Realtime `postgres_changes` Tanpa Role-Gating (`App.tsx`)**: Akun Store & CS ikut menerima payload WebSocket untuk tabel khusus gudang (`picking_list`, `stock_opname_queue`, `penerimaan_produksi`, `perbaikan_tickets`, `qc_reports`).
5. **Polling Sekunder Terlalu Cepat + `select=*`**: `PutawayWorkspaceModal` (3,5s), `TrelloView` (60s), `AgendaView` (45s), serta `checkNewStoreOrdersDelta` (45s dengan `select=*` pada tabel HR).

*(Sudah ditangani tahap awal pada rilis `v2.22.11`.)*

---

## 2. Hard Constraints untuk Semua Agent (WAJIB DIPATUHI)

Setiap kali membuat modul baru, menambah fitur sync/notifikasi, atau memperbaiki bug, agent **WAJIB** mematuhi 7 aturan berikut:

### Rule 1 — Dilarang Fast Polling (`< 30 detik`) Jika Sudah Ada Realtime
- Jika fitur sudah menggunakan Supabase Realtime (`broadcast` atau `postgres_changes`), fallback `setInterval` **MINIMAL 60 detik** (`>= 60_000 ms`) untuk sync daftar data, atau **>= 15–30 detik** khusus untuk kolaborasi aktif satu dokumen.
- Setiap `setInterval` **WAJIB** mengecek `document.visibilityState === 'visible'` (dan `navigator.onLine`) agar tidak membakar kuota saat tab/HP tidak aktif.

### Rule 2 — Dilarang `select=*` Tanpa `limit` pada Tabel Transaksi
- **WAJIB** sebutkan kolom spesifik (`select=id,no_pesanan,status,created_at,...`), terutama jika tabel memiliki kolom JSON besar (`notes_paket`, `raw_json`, `items`, `history_logs`, `content`).
- **WAJIB** sertakan `limit=` (atau filter tanggal/watermark `updated_at=gt...` / `id=gt...`) pada setiap query list.

### Rule 3 — Wajib In-Memory SWR Cache + In-Flight Deduplication
- Fungsi fetch tabel utama (seperti `fetchManualShipments`, `fetchPickingListFromSupabase`, `fetchMasterProductsFromSupabase`) **WAJIB** memiliki:
  - **SWR TTL Cache** (minimal 30–120 detik) yang di-invalidate otomatis saat mutasi lokal atau event Realtime masuk.
  - **In-flight promise deduplication** agar beberapa komponen yang mount bersamaan (misal `DashboardView` + tab modul + keep-alive tab) hanya memicu **1 HTTP request**, bukan N request kembar.

### Rule 4 — Role-Gating pada Realtime `postgres_changes`
- Jangan mendaftarkan `.on('postgres_changes', { table: ... })` secara global di `App.tsx` untuk semua role jika hanya dipakai oleh role tertentu.
- Akun **Store** dan **Customer Service** tidak boleh menerima payload Realtime dari tabel internal gudang (`log_produk` bulk, `picking_list`, `stock_opname_queue`, `penerimaan_produksi`, `perbaikan_tickets`, `qc_reports`).

### Rule 5 — Jangan Simpan Data Append-Only sebagai 1 JSON Blob di `wms_system_docs`
- `wms_system_docs` hanya cocok untuk **konfigurasi kecil / state ringkas** (< 50 KB) yang jarang berubah.
- Data yang terus bertambah setiap hari (log pesan chat, histori transaksi, antrian panjang) **JANGAN** disimpan sebagai 1 array JSON raksasa di `wms_system_docs`, karena setiap 1 baris baru memaksa klien mengunduh ulang seluruh riwayat dari nol. Gunakan tabel relasional dengan `limit` / pagination delta.

### Rule 6 — Katalog & Stok Wajib Lewat IndexedDB + Watermark Delta
- Dilarang memanggil `fetchMasterProductsFromSupabase(50000, true)` atau `fetchAllStockRealtime(50000, true)` secara periodik atau saat pindah halaman.
- Gunakan `syncSmartLowEgressCache()` (cek watermark ~250 byte) dan `fetchStockForSkus(skus)` untuk SKU yang berubah saja.

### Rule 7 — Perhatikan Dampak Desktop Multi-Tab Keep-Alive
- Ingat bahwa di Desktop (`>= 1024px`), hingga **4 tab halaman** bisa tetap *mounted* secara bersamaan di latar belakang (`document.visibilityState` tetap `'visible'`).
- Oleh karena itu, komponen halaman **TIDAK BOLEH** menjalankan polling agresif terus-menerus selama mounted jika halaman tersebut bukan fokus utama, atau harus memakai interval hemat (`>= 60–180 detik`).

### Rule 8 — `master_produk.dealpos_channels` Wajib Format Flat Non-Zero (Tanpa Duplikasi `b`/`d`/`cabang` & Key `:0`)
- Jangan pernah menyimpan duplikat objek bersarang (`b`, `d`, `cabang`), `total_stok`, atau ~23 outlet bernilai `0` di kolom JSONB `master_produk.dealpos_channels` (sebelumnya membengkakkan 29.885 baris menjadi **34–39 MB** per full sync).
- Simpan HANYA key flat bernilai non-zero + `TP` (Tag Price), misal `{"TP":395000,"MAP":3,"CPJ":1}`, sehingga total tabel turun **~87,8% menjadi ~4,16 MB** (100% lossless; outlet yang tidak ada otomatis dibaca `0` oleh `extractProductFromRow`).
- Utility pemadatan aman tersedia di `tools/compact_master_dealpos_channels.cjs`.

### Rule 9 — Service Worker & `wms_system_docs` Wajib Watermark `updated_at` (~180 Byte) + Filter Realtime
- Background Service Worker (`public/pwa-extras.js`) **DILARANG** polling setiap 20 detik. Gunakan interval minimal **180 detik**, query watermark `select=section_id,updated_at` sebelum menarik konten dokumen (`wms_chat_rooms_index_v1`, `recount_active_queue`), dan delta `created_at=gt...` / `updated_at=gt...` dengan proyeksi kolom minimal.
- Subscription `postgres_changes` pada `wms_system_docs` **WAJIB** menggunakan `filter: section_id=eq.<key>` agar dokumen non-chat berukuran 60–105 KB (`recount_audit_results`, `produksi_qty_nota_map`, `wms_putaway_tasks_v1`) tidak ikut di-fanout ke semua perangkat.
- Subscription `postgres_changes` pada `master_produk` **DILARANG** dipasang global di `App.tsx` (gunakan `broadcast('catalog_updated')` + watermark delta).
- Query `stock_opname_queue` **WAJIB** terfilter per `status` (`PENDING` default) dengan SWR cache + debounce Realtime (`>= 1500 ms`), bukan menarik 17.000+ baris historis (~8,64 MB) setiap buka halaman atau setiap batch approve.

### Rule 10 — Prinsip Purpose-Driven & Zero-Waste Query (KEBIJAKAN ZERO-TOLERANCE)
- **DILARANG KERAS** menambahkan tindakan, efek latar belakang, auto-enrichment, atau query Supabase apa pun yang tidak memiliki fungsi operasional aktif & jelas bagi layar yang sedang dipakai pengguna.
- Sebelum menulis 1 baris `supabaseFetch` baru, agen WAJIB menjawab: *"Apakah data ini benar-benar dibutuhkan secara live saat ini juga, atau cukup dari cache lokal / IndexedDB / on-demand saat tombol aksi diklik?"* Jika tidak esensial secara live, **JANGAN FETCH**.

### Rule 11 — Anti-Feedback-Loop (`productCatalog` / `orders` <-> `fetchStockForSkus`) & Diff-Gated Dispatch
- **DILARANG KERAS** menaruh `productCatalog` (atau array `orders` mentah) sebagai dependency `useEffect` / `useCallback` yang memanggil `fetchStockForSkus`, `fetchManualLiveAvailability`, `fetchLiveWarehouseAndStoreAvailability`, atau query Supabase lain.
- Wajib simpan `productCatalog` & `orders` di `useRef`, dan picu efek HANYA saat **memoized active-only signature** berubah.
- Setiap listener/dispatcher patch global (`fetchStockForSkus` di `src/services/supabase.ts` & `handleSkuPatched` di `src/App.tsx`) **WAJIB** melakukan perbandingan *diff* (`prevLokasi === nextLokasi && prevLocSig === nextLocSig`) sebelum memutasi state React, menulis IndexedDB, atau men-dispatch `wms_sku_locations_patched`.
- `fetchStockForSkus` wajib dilindungi **short-TTL cache 15 detik** + **in-flight deduplication** (dibersihkan lewat `invalidateStokFisikCache()`).
- Efek auto-heal katalog (mis. `InventoryView.tsx` `dealpos_channels`) **WAJIB** dijaga `useRef(false)` once-guard agar mustahil memicu `onRefreshCatalog(true)` berulang.

### Rule 12 — Active-Only Query Scope & Debounce/Cooldown Realtime Burst
- Query live `stok_real_fisik` dan `picking_list` pada modul pesanan (`ManualShipmentTab`, `IGLiveTab`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`) **WAJIB** mengecualikan pesanan berstatus `dikirim`, `selesai`, dan `batal` serta memfilter hanya item gudang/marketplace aktif.
- Listener realtime yang berpotensi menerima burst multi-baris (`pickingSync.ts` pada `log_produk`, `manual_shipment` realtime) **WAJIB** memakai debounce (`>= 1500 ms`), cooldown per entitas (`>= 20 detik` untuk `pickingSync`), dan **skip total saat `document.hidden`**.

---

## 3. Audit Tahap 2 (21 November 2026)

Pasca perbaikan Tahap 1, lonjakan sisa **~204,9 MB/hari PostgREST (95,7%)** + **~9,3 MB/hari Realtime (4,3%)** berhasil diidentifikasi dari audit langsung ke tabel produksi:
1. **Bloat `master_produk.dealpos_channels`**: 29.885 baris × ~1.089 byte JSONB duplikat = **~34–39 MB** per full sync (dipadatkan -87,8% ke **~4,16 MB**).
2. **Hidden Service Worker Polling (`public/pwa-extras.js`)**: Menarik `wms_system_docs`, `manual_shipment` (dengan `notes_paket`), `lembur`, `perijinan_cuti`, `izin_pulang_cepat` setiap **20 detik** tanpa watermark (diubah ke 180 detik + watermark `updated_at` + delta filter).
3. **`stock_opname_queue` Full-Table Fetch Storm**: 17.338 baris (**8,64 MB**) ditarik penuh (`ALL`, `limit=100000`) saat buka halaman & tanpa debounce di setiap event Realtime (diubah ke status-scoped `PENDING` default + limit 500 histori + SWR cache + debounce 1,5 detik).
4. **Live Chat `wms_system_docs` Unfiltered Realtime & Tab Focus GET**: Dipersempit ke `filter=section_id=eq.wms_chat_rooms_index_v1` & tombstones, parsing langsung dari payload Realtime, dan cek watermark ~180 byte saat `focus`/`visibilitychange`/120s timer.
5. **Role-Gating Realtime Lanjutan (`App.tsx`)**: Menghapus listener global `master_produk`, memindahkan `log_produk` & `peminjaman` ke `!isStoreOrCsOnly`, serta gating `retur_barang`, HR, dan `penerimaan_recount_queue`.

---

## 4. 🚨 Insiden Fatal Tahap 3 — Lonjakan 3,836 GB/Hari (29–30 November 2026, `v2.45.0` -> `v2.48.4`)

**WAJIB DIINGAT SEMUA AGEN**: Pada 29–30 November 2026, PostgREST Egress meledak dari normal ~100–250 MB/hari menjadi **~1,3 GB (29 Nov)** dan **3,836 GB dalam 1 hari (30 Nov — 99,7% PostgREST)**, langsung melewati kuota Free Plan (Overage 4,02 GB):
- **Akar Masalah Utama**: `v2.45.0` menambahkan `useEffect(..., [orders, productCatalog])` di `ManualShipmentTab.tsx` yang memanggil `fetchManualLiveAvailability` (`fetchStockForSkus`) & `fetchManualPickingProgress` untuk seluruh pesanan (termasuk arsip selesai). Setiap kali `fetchStockForSkus` selesai, ia unconditionally men-dispatch `wms_sku_locations_patched` -> `App.tsx` (`handleSkuPatched`) unconditionally membuat array `productDatabase` baru meski data rak 100% sama -> memicu ulang `useEffect` di `ManualShipmentTab` setiap ~400 ms tanpa henti (diperparah Desktop Multi-Tab Keep-Alive yang menjaga tab tetap *mounted* di latar belakang).
- **Kebocoran Penguat**: (1) `loadOrders()` juga menjalankan `enrichOrdersWithLocations(reversed)` ganda untuk semua arsip; (2) `pickingSync.ts` tanpa debounce/cooldown memicu query ulang tiap baris burst scan WA `#OUT`; (3) `IGLiveTab.tsx` memasukkan `productCatalog` ke `useCallback` & menarik arsip selesai; (4) `InventoryView.tsx` auto-heal `dealpos_channels` tanpa once-guard; (5) `PickingTasksView.tsx` fallback poll SJ aktif tiap 15 detik.
- **Perbaikan Permanen (`v2.48.4`)**: Diff-gated dispatch & state mutation (`App.tsx`, `supabase.ts`), cache 15s + in-flight dedup `fetchStockForSkus`, `useRef` + active-only signature di `ManualShipmentTab` & `IGLiveTab`, active-only filter di `gasManualShipment.ts`, debounce 1,5s + cooldown 20s + skip hidden tab di `pickingSync.ts`, once-guard di `InventoryView.tsx`, & fallback poll 45s di `PickingTasksView.tsx`.

---

## 5. Checklist Audit Sebelum Merilis Fitur Baru (WAJIB 100% LOLOS)
Sebelum menyatakan tugas selesai, pastikan:
- [ ] **Purpose-Driven**: Setiap query Supabase baru memiliki fungsi operasional aktif yang jelas — nol fetch spekulatif/background/arsip yang tidak perlu.
- [ ] **Anti-Loop**: Tidak ada `useEffect`/`useCallback` yang bergantung pada `productCatalog` atau array `orders` mentah lalu memanggil `fetchStockForSkus` atau mutasi yang memicu event/state global kembali.
- [ ] **Diff-Gated**: Tidak ada listener event atau `setState` global yang mengalokasikan referensi array/objek baru ketika nilainya identik.
- [ ] **Active-Only**: Query stok live & progres picking mengecualikan pesanan `dikirim`/`selesai`/`batal`.
- [ ] Tidak ada `setInterval` baru dengan interval `< 30000 ms` yang memanggil `supabaseFetch` / `fetch(...)`, dan seluruh listener/interval melewati eksekusi saat `document.hidden`.
- [ ] Tidak ada query list baru dengan `select=*` tanpa `limit`.
- [ ] Semua listener Realtime baru sudah di-cleanup di `return () => { ... }`, di-debounce/cooldown, di-gate sesuai role, dan memakai `filter:` jika mendengar tabel besar seperti `wms_system_docs`.
- [ ] Jika ada data yang sering dibaca banyak komponen, sudah ada SWR cache / deduplikasi.
- [ ] Data JSONB di `master_produk.dealpos_channels` tetap flat non-zero tanpa key `:0` atau duplikat `b`/`d`/`cabang`.
