---
name: wms-supabase-egress-guardrails
description: Guardrails, schema constraints, watermark/SWR/dedup patterns, measured payload benchmarks, and bug log for minimizing Supabase PostgREST Egress across all WMS modules. Mandatory read & update whenever adding/modifying Supabase fetches, polling intervals, caches, or heavy table queries.
---

# WMS Supabase PostgREST Egress Guardrails

> **🚨 MANDAT ZERO-TOLERANCE EGRESS (WAJIB BAGI SEMUA AGEN — PELAJARAN INSIDEN 3,836 GB/HARI)**
> - **Kesalahan kebocoran/pembengkakan egress serupa (infinite loop, fetch arsip tidak perlu, polling/realtime burst tanpa rem, atau query tanpa fungsi operasional yang jelas) DILARANG KERAS TERULANG.**
> - **Prinsip Purpose-Driven & Zero-Waste**: Setiap query Supabase wajib melayani kebutuhan aktif & jelas pada layar yang sedang dibuka pengguna. Segala tindakan fitur yang memicu penarikan data spekulatif, latar belakang berlebihan (terutama di bawah Desktop Multi-Tab Keep-Alive), re-fetch berulang saat data tidak berubah, atau penarikan stok/progres untuk arsip pesanan selesai/dikirim/batal **TIDAK BOLEH DILAKUKAN**.
> - Target operasional sehat: **< 30–50 MB/hari** (Free Plan 5 GB/bulan). Semua foto/gambar wajib ke Google Drive via GAS.

**WAJIB DIBACA & DIPERBARUI** oleh setiap agent sebelum/sesudah menyentuh:
- Query `supabaseFetch` / REST fetch ke tabel besar (`pengecekan_sj`, `picking_list`, `penerimaan_produksi`, `manual_shipment`, `wms_settings`, `wms_system_docs`, `master_produk`, `stok_real_fisik`, `qc_reports`)
- SWR / IndexedDB / `localStorage` cache & `fetchSupabaseWatermark` (`src/services/supabase.ts`, `src/services/gasTarikanMD.ts`, `src/services/settings.ts`, `src/services/gasManualShipment.ts`)
- Polling interval, Realtime/visibility/focus listener, event bus (`wms_sku_locations_patched`, `wms_full_locations_refreshed`, `wms_catalog_updated`, `wms_inventory_updated`), atau lazy-loading tab (`QcPengerjaanTab`, `DistribusiStoreTab`, `PickingTasksView`, `ManualShipmentTab`, `IGLiveTab`, `InventoryView`, `DashboardView`, `App.tsx`)

---

## 1. Benchmark Ukuran Payload Terukur (Live Supabase, 23 Nov 2026)

| Tabel / Endpoint | Volume / Baris | Payload Tanpa Optimasi | Pola Hemat Egress Wajib |
|---|---:|---:|---|
| `pengecekan_sj` | ~794 baris | **28.88 MB** (`select=*`) / **~14.5 MB** (`PENGECEKAN_SJ_COLUMNS`) | SWR 60s + IndexedDB delta watermark (`updated_at` + `count=exact`) -> **~150B** bila unchanged |
| `master_produk` | ~29.885 SKU | **~7.5 MB** | IndexedDB `localDb.ts` + sync count & cooldown 6 jam (`wms_master_synced_cloud_count`, `wms_master_last_full_sync_at`) |
| `stok_real_fisik` | ~7.086 baris aktif | **~1.2 MB** | Memory cache (`getMemoryStokFisikCache`) + `reload(false)` saat background refresh selesai |
| `penerimaan_produksi` | ~1.548 baris | **~780 KB** | SWR 5m + watermark `id` & `count=exact` (`wms_local_penerimaan_watermark_v1`) |
| `wms_system_docs` | ~47 dokumen | **687.5 KB** (semua) / **112.9 KB** (`recount_audit_results`) | Filter wajib `section_id=eq.<key>&limit=1` + watermark `updated_at` (~120B) |
| `qc_reports` | ~669 baris | **496.9 KB** | Cache 5 menit (`LaporanQcView`) |
| `wms_settings` | 2 baris | **392.7 KB** (`katalog_manual_data` 203 KB + `recount_audit_map` 93.5 KB) | Watermark gate `updated_at` (~150B) + `LS_SETTINGS_SNAPSHOT_KEY` + dedup |
| `picking_list` | 7.841 total (`limit=800`) | **279.4 KB/call** | Probe ringan **~200B** pada polling 60s (`status=neq.SELESAI&limit=50` + `created_at.desc&limit=1`); full fetch hanya jika signature berubah |
| `manual_shipment` | 120+ baris | **159.0 KB** | SWR 2m + IndexedDB (`wms_manual_shipments_v2`) + watermark `updated_at` & `count=exact` (~150B) + incremental delta `updated_at=gte.<wm>` |
| `retur_barang` | Dinamis | **Full scan `manual_shipment` & `retur_barang`** | SWR 60s + IndexedDB (`wms_retur_orders_v1`) + watermark gate (~150B) + incremental delta + fallback `RTR-*` terarah (`limit=200`) saja |
| `ig_live_orders` | Dinamis | Full table scan & double full-row POST saat sync GAS | SWR 60s + IndexedDB (`wms_ig_live_orders_v1`) + watermark gate (~150B) + incremental delta (`limit=1000`) + diff-only sync GAS->Supabase (`skipSupabaseSync: true`) |
| `online_orders` / `wms_online_orders_v1` | Dinamis (pesanan aktif online) | Bervariasi | SWR 60s + IndexedDB (`wms_online_orders_idb_v1`) + watermark gate `updated_at` (~150B) + incremental delta `updated_at=gte.<wm>` + kap arsip 200 baris + fallback `wms_system_docs`; query live `picking_list` hanya `no_sj=in.(...)`; lookup silang via `fetchOnlineOrdersByOrderNos` (`order_no=in.(...)`) & `searchOnlineOrdersByTrackingOrOrderNo` |
| `online_returns` / `wms_online_returns_v1` | Dinamis (kasus refund & gagal kirim) | Ringan (bounded `limit=2000`) | SWR 60s + IndexedDB (`wms_online_returns_idb_v1`) + watermark gate `updated_at` (~150B) di Supabase B + fallback `wms_system_docs` (`wms_online_returns_v1`) |
| `universal_handover_sessions` / `universal_packing_records` | Dinamis (histori serah kurir & packing) | Ringan (`limit=300` docs/records) | Lookup pesanan universal hanya memakai query tertarget `limit=5` (`ilike`) per tabel (`online_orders`, `manual_shipment`, `retur_barang`, `ig_live_orders`) tanpa full-scan; rekap histori memakai SWR 60s + IndexedDB + watermark gate `updated_at` (~150B) di Supabase B + fallback `wms_system_docs` |

---

## 2. Batasan Kolom Skema Nyata (Schema Column Constraints — KRITIS)

Jangan menebak kolom sebelum menulis query watermark/filter — query ke kolom yang tidak ada akan gagal HTTP 400:

| Tabel | Memiliki `updated_at`? | Kolom Watermark / Probe Valid | Catatan Skema |
|---|---|---|---|
| `pengecekan_sj` | ✅ Ya | `updated_at` + `Prefer: count=exact` | `items` JSONB sangat besar; gunakan delta `updated_at=gt.<wm>` saat count >= lokal |
| `manual_shipment` | ✅ Ya | `updated_at` + `Prefer: count=exact` | Prefix `RTR-` difilter ke `retur_barang`; gunakan delta `updated_at=gte.<wm>` saat count == lokal & watermark lebih baru |
| `retur_barang` | ✅ Ya | `updated_at` + `Prefer: count=exact` | Prefix `RTR-`; fallback `manual_shipment` wajib memakai filter `no_pesanan=like.RTR-*&status=neq.DELETED&limit=200` |
| `ig_live_orders` | ✅ Ya | `updated_at` + `Prefer: count=exact` | Delta sync per `updated_at=gte.<wm>`; `saveStoredIgLiveOrders` mendukung `{ skipSupabaseSync: true }` agar tidak double-POST |
| `online_orders` (Supabase B) | ✅ Ya | `updated_at` + `Prefer: count=exact` | Incremental delta `updated_at=gte.<wm>` + preservasi watermark server di local cache saat mutasi lokal |
| `wms_settings` | ✅ Ya | `updated_at` | `saveWmsSettings` wajib menyinkronkan timestamp `LS_SETTINGS_UPDATED_AT_KEY` |
| `wms_system_docs` | ✅ Ya | `section_id=eq.<key>&select=updated_at&limit=1` | DILARANG fetch tanpa `section_id=eq.<key>` |
| `penerimaan_produksi` | ❌ **TIDAK** | `id` (`order=id.desc&limit=1`) + `Prefer: count=exact` | Wajib pakai `id` sebagai kolom urutan watermark |
| `picking_list` | ❌ **TIDAK** | `status=neq.SELESAI` (`select=id,no_sj,status,qty_picked,picker_name`) + `order=created_at.desc&limit=1` | Juga **TIDAK** memiliki kolom `area` |
| `stok_real_fisik` | ❌ **TIDAK (`id` juga TIDAK ada)** | — | Mutasi via `(sku, lokasi)` + on-demand `fetchStockForSkus(skus, { forceRefresh })` khusus SKU target |

---

## 3. Invarian Wajib (HARD CONSTRAINTS — JANGAN PERNAH DILANGGAR)

1. **Watermark Gate Sebelum Full Fetch Tabel Sedang/Besar**:
   - Gunakan `fetchSupabaseWatermark(table, orderCol, extraFilter)` (~150 byte) sebelum menarik ulang payload > 100 KB (`pengecekan_sj`, `penerimaan_produksi`, `manual_shipment`, `wms_settings`, `recount_audit_results`) saat TTL cache lokal habis.
   - Bila `cloudCount === localCount && cloudLatestKey === localLatestKey`, kembalikan snapshot lokal tanpa menarik payload besar.
   - **Cache Invalidation Wajib**: Setiap fungsi mutasi (`save*`, `delete*`, `invalidate*Cache`) wajib memperbarui atau menghapus key watermark agar UI tidak menyajikan data basi.
2. **Concurrent In-Flight Deduplication**:
   - Fungsi fetcher bersama yang dapat dipanggil simultan oleh banyak komponen (`DashboardView`, `App.tsx`, `PickingTasksView`, `DistribusiStoreTab`, `fetchWmsSettings`, `fetchRecountAuditMapFromCloud`, `fetchPickingListFromSupabase`, `fetchPenerimaanProduksiFromSupabase`, `fetchPengecekanSJRecords`) wajib menyimpan `inflightPromise` agar hanya 1 request jaringan yang berjalan (kecuali mode bypass mutlak setelah write).
3. **Probe Ringan untuk Polling Interval (`PickingTasksView`)**:
   - Interval 60 detik atau latar belakang **DILARANG** menarik `picking_list?limit=800` (~280 KB) secara membabi buta.
   - Wajib lakukan 2 probe ringan (~200B total: item aktif `status=neq.SELESAI` + 1 row `created_at.desc`), dan jalankan full fetch hanya jika signature berubah.
4. **Lazy-Load Tab & Cooldown Event/Focus**:
   - Komponen ber-mode tab (`QcPengerjaanTab` mode `MUTASI`, `DistribusiStoreTab` tab `riwayat`) **DILARANG** memanggil fetch tabel berat (terutama `pengecekan_sj`) di luar mode/tab aktif saat mount.
   - Listener global (`visibilitychange` + `focus` di `App.tsx`, `wms_full_locations_refreshed` / `wms_catalog_updated` di `useInventoryStock.ts`) wajib memiliki throttle/cooldown dan tidak memicu network reload penuh `stok_real_fisik` (7.086 baris) bila cache memori baru saja disegarkan.
5. **Proteksi Cooldown Master Produk (`master_produk`)**:
   - `syncSmartLowEgressCache` di `src/services/supabase.ts` wajib menghormati `wms_master_synced_cloud_count` dan cooldown minimal 6 jam (`wms_master_last_full_sync_at`) sehingga perbedaan kecil (mis. 500–2000 row vs toleransi) tidak memicu full-sync ~7.5 MB berulang kali.
   - Efek auto-heal katalog di komponen (seperti `InventoryView.tsx` `dealpos_channels`) **WAJIB** menggunakan `useRef(false)` once-guard agar tidak dapat memicu `onRefreshCatalog(true)` berulang kali.
6. **Anti-Infinite-Loop `productCatalog` <-> `fetchStockForSkus` & Change-Gated Event Dispatch (KRITIS — INSIDEN 3.836 GB/HARI)**:
   - **DILARANG KERAS** menaruh `productCatalog` (atau `orders` tanpa signature memoized) sebagai dependency `useEffect`/`useCallback` yang memanggil `fetchStockForSkus` / `fetchManualLiveAvailability` / `fetchLiveWarehouseAndStoreAvailability`. Simpan `productCatalog` di `useRef` dan gunakan memoized `activeSkuSig` / `activeSjSig` yang hanya berubah saat daftar SKU/SJ aktif benar-benar berubah.
   - **Change-Gated Dispatch & State Mutation**: `fetchStockForSkus` (di `src/services/supabase.ts`) dan `handleSkuPatched` (di `src/App.tsx`) **WAJIB** membandingkan diff `lokasi` + `locList` sebelum memutasi `productDatabase`, memanggil `patchProductStockLocationsInLocalDb`, atau men-dispatch `wms_sku_locations_patched`. `fetchStockForSkus` juga wajib dijaga cache TTL singkat (`15s`) + in-flight deduplication (`clearStockForSkusCache()` dipanggil di `invalidateStokFisikCache()`).
   - **Active-Only Scope**: Query live `stok_real_fisik` dan `picking_list` pada `ManualShipmentTab`, `IGLiveTab`, `ShopeeTab`, `OnlineMarketplaceTab` **WAJIB** mengecualikan pesanan berstatus selesai/dikirim/batal — jangan pernah menarik stok rak atau progres picking untuk ratusan arsip pesanan lama.
    - **Debounce & Cooldown Realtime Listener**: Listener `log_produk` (`pickingSync.ts`) dan `globalRealtimeStore.subscribe('manual_shipment')` wajib memiliki debounce (1.5s) + skip saat `document.hidden` + cooldown per invoice (`20s`) agar burst multi-baris tidak menggandakan query PostgREST di semua tab/perangkat.
7. **Strict On-Demand Live Rack Locations (`stok_real_fisik` — Tahap A)**:
   - Di modul **Pesanan Saya** (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `ManualShipmentTab`, `IGLiveTab`), stok rak live boleh ditarik otomatis **maksimal 1x saat load daftar awal** (strictly SKU pesanan aktif) agar tampilan awal tetap valid tanpa cache rak lokal yang berisiko basi.
   - **DILARANG** melakukan auto-refetch ulang lokasi rak saat pesanan berubah pasca impor CSV/Excel, serah terima scan, simpan pengaturan, commit batch, ataupun setiap item picking ditandai selesai di `PickingTasksView` (hapus `useEffect` pada `activeItems`).
   - Penarikan ulang lokasi rak live (`{ forceRefresh: true }`, **KHUSUS SKU list terkait — DILARANG tarik seluruh `master_produk`/`stok_real_fisik`**) hanya dieksekusi **1x** saat aksi eksplisit pengguna: tombol **Segarkan/Refresh**, klik **Proses Batch / Ceklis**, **Cetak SJ Picking A4**, **Kirim Tugas Picking ke WA**, atau **Operator klik Mulai Picking** (termasuk `ReturBarangTab`).
   - Modul pembaca stok sekunder (`DashboardView` non-manual sync, `MutasiLogView`, `PeminjamanView`) wajib memprioritaskan `getMemoryStokFisikCache()` / IndexedDB (`getAllInventoryStocksFromLocalDb`, `syncSmartLowEgressCache` + `getAllProductsFromLocalDb`) dan dilarang memanggil `fetchMasterProductsFromSupabase(50000)` atau `fetchSupabaseStokFisikDirect` tanpa fallback cache lokal.
8. **Seragam IndexedDB + Watermark Gate + True Incremental `updated_at` Delta Sync (Tahap B)**:
   - Seluruh service Pesanan Saya & Resolusi (`onlineFulfilmentService.ts`, `gasManualShipment.ts`, `returBarangService.ts`, `igLiveService.ts`) wajib memakai pola seragam: **SWR + IndexedDB snapshot (`localDb.ts` meta) + Watermark Gate (~150B) + Incremental `updated_at=gte.<wm>` delta merge** (ketika `cloudCount === localCount` & `cloudLatest > localWatermark`).
   - `persistOrdersBatch` / `patchOnlineOrderFields` dilarang menimpa watermark server dengan jam client (`nowIso`), agar watermark lokal tidak loncat melewati perubahan perangkat lain.
   - `invalidateManualShipmentsCache(fullReset = false)`, `invalidateReturOrdersCache(fullReset = false)`, dan `invalidateIgLiveOrdersCache(fullReset = false)` melakukan *soft invalidation* (mempertahankan `watermark`/`rawCount` untuk delta sync; `fullReset = true` hanya dipakai pada tombol **Muat Ulang Penuh**).
   - `IGLiveTab` + `igLiveService.ts` wajib memakai `{ skipSupabaseSync: true }` setelah `fetchOrdersFromGas` / update flag cetak sehingga hanya baris yang benar-benar berubah yang dikirim ke Supabase (tanpa full-table double-POST).

---

## 4. Checklist Regresi Egress (Wajib Cek Sebelum Merge / Release)

- [ ] Tidak ada query baru ke `wms_system_docs` tanpa `section_id=eq.<key>`.
- [ ] Tidak ada `select=*` tanpa batas pada tabel besar (`pengecekan_sj`, `log_produk`, `master_produk`, `stok_real_fisik`, `picking_list`, `manual_shipment`).
- [ ] Tidak ada `useEffect`/`useCallback` yang memasukkan `productCatalog` sebagai dependency lalu memanggil `fetchStockForSkus` / `fetchManualLiveAvailability` / `fetchLiveWarehouseAndStoreAvailability` (wajib pakai `useRef` + `hasFetchedInitialStockRef` 1x).
- [ ] Penarikan lokasi rak live (`fetchStockForSkus` `{ forceRefresh: true }`) pasca load awal hanya berjalan saat aksi eksplisit (**Refresh**, **Proses Batch**, **Cetak SJ Picking**, **Kirim WA Picking**, **Mulai Picking**).
- [ ] Query live stok & progres picking mengecualikan pesanan `dikirim`/`selesai`/`batal`.
- [ ] Polling / interval > 1x/menit hanya mengirim query probe <= 1 KB dan berhenti/lewat saat tidak ada perubahan watermark/signature.
- [ ] Mutasi (`save`/`update`/`delete`) memanggil soft invalidation (`invalidate*Cache(false)`) dan tetap mengizinkan incremental `updated_at` delta sync tanpa reset penuh cache IndexedDB.
- [ ] Di tab browser baru / cold start + refresh berulang, request `pengecekan_sj`, `wms_settings`, `recount_audit_results`, `penerimaan_produksi`, `manual_shipment`, `online_orders`, `retur_barang`, dan `ig_live_orders` menjadi **~150B** saat data cloud tidak berubah.

---

## 5. Log Bug & Pembaruan Egress (WAJIB DIUPDATE SETIAP TEMUAN BARU)

| Tanggal | Versi | Ringkasan Temuan Kebocoran & Perbaikan |
|---|---|---|
| 2026-11-23 | `v2.28.1` | `getSystemDocs()` tanpa `section_id` menarik seluruh ~47 dokumen `wms_system_docs` (**687.5 KB**) berulang kali saat membuka Dashboard/Rak/Putaway/Denah 3D. Diperbaiki dengan filter `section_id=eq.<key>&limit=1` + SWR 60 detik. |
| 2026-11-24 | `v2.29.1` | **Audit PostgREST Egress 279.481 MB/hari (97.8% total egress)**: (1) `pengecekan_sj` **794 baris = 14.5 MB/fetch (~28.88 MB raw)** tanpa SWR/delta, terpanggil ganda di `DistribusiStoreTab` & unconditionally saat mount `QcPengerjaanTab` -> diperbaiki dengan SWR 60s + IndexedDB delta watermark (`pengecekan_sj_sync_watermark_v1`) + lazy-load `MUTASI` + dedup 60s; (2) `wms_settings` (**392.7 KB**) + `recount_audit_results` (**112.9 KB**) = **~505 KB/call** -> diperbaiki dengan watermark `updated_at` (~150B) + SWR 2m + dedup; (3) `PickingTasksView` polling 60s menarik **279.4 KB** saat idle -> diganti probe ~200B; (4) `penerimaan_produksi` (**~780 KB**) & `manual_shipment` (**159 KB**) ditambah watermark gate + SWR; (5) `DashboardView`, `App.tsx`, `useInventoryStock.ts`, & `syncSmartLowEgressCache` ditambah dedup/cooldown agar tidak re-fetch redundan `master_produk` (~7.5 MB) dan `stok_real_fisik` (~1.2 MB). |
| 2026-11-27 | `v2.38.2` | **Bug Kritis SWR Cache Basi + Full-Row Overwrite `manual_shipment`**: `editManualShipment()`, `submitManualShipment()`, `deleteManualShipment()`, `updateShipmentStatus()`, `updateShipmentResi()`, dan `bulkUpdateShipmentResi()` tidak memanggil `invalidateManualShipmentsCache()` sehingga dalam jendela SWR 2 menit `fetchManualShipments()` terus mengembalikan data lama (mis. `alamat_tujuan` sebelum diedit). Lebih fatal lagi, `updateOrderPrintStatus()` & helper terkait membaca cache tersebut lalu mengirim full-row `PATCH` via `editManualShipment()`, menimpa `alamat_tujuan` yang baru diedit di Supabase saat user klik **Cetak Label A6**. **Invarian baru**: (1) Setiap mutasi `manual_shipment` WAJIB memanggil `invalidateManualShipmentsCache()` + mengirim `updated_at`; (2) `updateOrderPrintStatus`, `updateItemSjDealpos`, `bulkUpdateOrderSjDealpos`, `updateJadwalKirimStore`, `markItemSoldAndProcess`, `restoreSoldItem` WAJIB fetch 1 baris live via `fetchManualShipmentByOrderId` (~1 KB) dan mutasi cetak/SJ WAJIB kirim surgical column `PATCH` (`{ status, notes_paket, updated_at }` / `{ items, updated_at }`), dilarang mengirim full-row overwrite. |
| 2026-11-30 | `v2.48.4` | **INSIDEN FATAL PostgREST Egress 3.836 GB/hari (99.7% total egress, mulai meledak 29 Nov ~1.3 GB -> 30 Nov 3.836 GB)**: `v2.45.0` menambahkan `useEffect(..., [orders, productCatalog])` di `ManualShipmentTab.tsx` yang memanggil `fetchManualLiveAvailability` (`fetchStockForSkus` -> `stok_real_fisik`) & `fetchManualPickingProgress` (`picking_list`). Setiap selesai, `fetchStockForSkus` unconditionally men-dispatch `wms_sku_locations_patched` dan `App.tsx` (`handleSkuPatched`) unconditionally mengalokasikan array `productDatabase` baru meski lokasi identik — memicu **infinite network loop tanpa jeda (~6–10 query PostgREST setiap ~400ms terus-menerus, termasuk di background Desktop Multi-Tab Keep-Alive)**. Diperbaiki tuntas: (1) `handleSkuPatched` (`App.tsx`) & `fetchStockForSkus` (`supabase.ts`) wajib diff `lokasi`+`locList` sebelum mutasi/dispatch + tambah 15s short-TTL cache & in-flight dedup; (2) `ManualShipmentTab.tsx` & `IGLiveTab.tsx` pisahkan `productCatalog` ke `useRef`, pakai memoized active-only signatures, hapus duplicate `enrichOrdersWithLocations` di `loadOrders()`, dan debounce realtime listener 1.5s (skip hidden tab); (3) `gasManualShipment.ts` filter `fetchManualLiveAvailability` & `fetchManualPickingProgress` khusus order aktif (`!dikirim/selesai/batal`); (4) `pickingSync.ts` tambah debounce 1.5s + cooldown 20s per invoice + skip hidden tab; (5) `InventoryView.tsx` tambah once-guard `hasAutoHealedDealposRef`; (6) `PickingTasksView.tsx` throttle fallback poll SJ aktif 15s -> 45s. |
| 2026-12-01 | `v2.49.0` | **Optimasi Egress Tahap A + Tahap B (Strict On-Demand Rack Locations & Incremental Delta Sync Seragam Pesanan Saya + Resolusi)**: (1) **Tahap A**: `PickingTasksView` hapus auto-fetch `activeSjSkusKey` pada `activeItems` dan ganti on-demand 1x `{ forceRefresh: true }` saat `handleSelectSJ` (**Mulai Picking**), `handleSendPickingWa`, `handlePrintSPS`, & `handleRefreshActiveLiveLocations`; `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `ManualShipmentTab`, `IGLiveTab` batasi auto-fetch stok rak hanya **1x saat load awal**, nol refetch pasca impor/handover/setup/commit, serta tarik **1x** `{ forceRefresh: true }` target SKU saat **Refresh**, **Proses Batch**, **Cetak SJ Picking A4**, atau **Kirim WA** (`ReturBarangTab` + `ManualShipmentTab`); tutup fallback full scan `stok_real_fisik`/`master_produk(50000)` di `DashboardView`, `MutasiLogView`, `ManualShipmentTab`, dan `PeminjamanView`. (2) **Tahap B**: Seragamkan **IndexedDB + Watermark Gate ~150B + Incremental `updated_at` Delta Sync** pada `onlineFulfilmentService.ts` (preservasi watermark server + arsip cap 200), `gasManualShipment.ts` (`wms_manual_shipments_v2` + soft invalidation), `returBarangService.ts` (`wms_retur_orders_v1` + hapus full scan `manual_shipment?select=*`), dan `igLiveService.ts` + `IGLiveTab.tsx` (`wms_ig_live_orders_v1` + diff-only GAS->Supabase sync + `skipSupabaseSync: true`). |
| 2026-12-01 | `v2.50.0` | **Filter & Export Lokasi Spesifik (0 Byte Egress) + Denah Blueprint 2D Auto-Sync 3D dengan Watermark Gate (~150B)**: (1) Filter rentang (`A001-005`) dan multi-blok (`B`, `C`, `B & C`) + ekspor CSV ringkasan/per-rak di `InventoryView.tsx` & `InventoryLokasiExportModal.tsx` diproses 100% dari memori/IndexedDB lokal (0 query Supabase); (2) `Warehouse3DVisualTab.tsx` mengganti fetch unconditional `getSystemDocs('warehouse_3d_layout_v1')` saat mount dengan **Watermark Gate `updated_at` (~150B)** dibandingkan `wms3d_updated_at` lokal (sekaligus memperbaiki bug lintas perangkat di mana layout baru dari admin lain sebelumnya tidak pernah menimpa cache lokal >=10 objek); seluruh edit tata letak 2D/3D berjalan **0 byte** dan hanya menyimpan ke server saat klik eksplisit **Simpan ke Server**. |
| 2026-12-02 | `v2.50.8` | **Lazy Visited-Tab Keep-Alive di `PesananSayaView.tsx` (Hentikan Reload & Re-Fetch Saat Pindah Tab Kanal)**: Sebelumnya perpindahan antar tab `Store`/`Shopee`/`Website`/`IG Live`/`TikTok`/`WooCommerce` di `PesananSayaView.tsx` memakai conditional rendering `{activeTab === ... && <Tab />}` sehingga tab hancur dan me-remount ulang setiap diklik kembali (`loadAll` + `fetchStockForSkus` 1x awal terpicu terus-menerus). Diperbaiki dengan **Lazy Visited-Tab Keep-Alive** (`mountedTabs` — tab belum dibuka tetap 0 query/unmounted, tab yang sudah dibuka dipertahankan dalam `hidden print:hidden`) + memoized `tabs` + prop `isTabActive` untuk menjeda `setInterval` 1-detik pada tab `ShopeeTab`/`TikTokTab`/`OnlineMarketplaceTab` saat tersembunyi. |
| 2026-12-03 | `v2.52.0` | **Pengembalian Dana & Pengiriman Gagal (`online_returns`) + Lookup Pesanan Tertarget**: `onlineReturnsService.ts` memakai watermark gate `updated_at` + IndexedDB (`wms_online_returns_idb_v1`) di Supabase B (fallback `wms_system_docs` `wms_online_returns_v1`), dan komparasi pesanan asli memakai query tertarget `fetchOnlineOrdersByOrderNos(orderNos)` (`order_no=in.(...)` chunked, tanpa full-scan `online_orders`). |
| 2026-12-03 | `v2.56.0` | **Scan Serah Terima Kurir Universal & Scan Packing Universal (`universal_handover_sessions`, `universal_packing_records`)**: `lookupUniversalOrderByCode` melakukan pencarian tertarget `limit=5` lintas 8 channel (tidak pernah full-scan `online_orders`/`manual_shipment`/`retur_barang`/`ig_live_orders`); rekap histori memakai SWR 60s + IndexedDB (`wms_universal_handover_idb_v1`, `wms_universal_packing_idb_v1`) + watermark gate `updated_at` (~150B) di Supabase B + surgical `PATCH` pindah ke `ready_pickup`/`packed` + debounced `wms_online_orders_mutated` listener (hanya bila marketplace cocok). |

