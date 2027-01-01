---
name: wms-balancing-analytics-guardrails
description: Guardrails, Supabase C architecture, Dual-Warehouse (WH 1 Online / Marketplace & WH 2 Buffer / Warehouse), 4-Pass Balancing Priority, Active Dispatched <=21d + Ghost Guard + Effective Stock, Qty-only locked UI, Non-merchandise filtering, Return Cause Attribution, anti-duplicate date merge, and dynamic outlet detection for Analisa & Balancing Stok (BalancingAnalyticsView, DispatchedInventoryTab, balancingAnalyticsEngine.ts, balancingAnalyticsService.ts).
---

# WMS Balancing & Distribution Analytics Guardrails

Wajib dibaca setiap kali mengubah modul `Analisa & Balancing Stok` (`src/utils/balancingAnalyticsEngine.ts`, `src/services/balancingAnalyticsService.ts`, `src/components/analytics/*.tsx`, `tools/recompute_analytics_supabase_c.cjs`, `tools/seed_analytics_supabase_c.cjs`).

---

## 1. Arsitektur Supabase C & Kebijakan Zero-Egress
- **Isolasi Database**: Analisa & Balancing memakai **Supabase C** (`atdedxyiielpmzjlnriv.supabase.co`: tabel `analytics_snapshots`, `analytics_source_packs`, `analytics_store_config`, Storage bucket `analytics-blobs`), **terpisah 100%** dari Supabase A (Operasional WMS) dan Supabase B (Fulfilment).
- **Watermark Gate & 3-Tier Snapshot**:
  - `fetchBalancingCore()` hanya membaca baris watermark `analytics_snapshots` (`id=eq.latest&limit=1`), cek IndexedDB `wms_balancing_core_v1`, dan hanya mengunduh `latest_core.json.gz` (~140–150 KB) jika `version_tag` berubah.
  - `latest_heavy.json.gz` (`replenish_mp_recommendations` + `active_catalog` + `dispatched_items`) dan `latest_sku_history.json.gz` bersifat **lazy-load on-demand**.
  - **DILARANG** menambah polling interval atau query detail baris per klik di tab Analisa; seluruh agregasi distribusi (`distribution_analytics`) dan ringkasan `dispatched_inventory` (`by_destination`) wajib sudah terkompresi di dalam `latest_core.json.gz` (jaga ukuran `< 180 KB` gzipped; daftar baris `dispatched_items` ditaruh di `heavy`).
- **Recompute CLI Single-Source**: Gunakan `node tools/recompute_analytics_supabase_c.cjs` yang mem-bundle langsung `src/utils/balancingAnalyticsEngine.ts` via `esbuild` — **dilarang menduplikasi** logika rumus balancing/distribusi ke script CJS terpisah.

---

## 1B. Topologi Dual-Warehouse DealPOS & Mesin Balancing 4-Pass (`v4.17.0`)
1. **Mapping Kanonik DealPOS (WAJIB dijaga di CSV export)**:
   - `DEALPOS_WH1_ONLINE = 'Marketplace'` → **Stok Online (`Warehouse 1` / WH 1)**: stok fast-moving untuk penjualan online (Shopee, TikTok, Website, dll.).
   - `DEALPOS_WH2_BUFFER = 'Warehouse'` → **Stok Buffer (`Warehouse 2` / WH 2)**: gudang buffer utama & prioritas #1 sumber supply ke store maupun WH 1.
   - Nilai `donor_outlet` / `receiver_outlet` (serta ekspor CSV DealPOS) **WAJIB tetap tepat `'Warehouse'`, `'Marketplace'`, atau nama Store DealPOS** — label `WH 2 · Buffer` / `WH 1 · Online` hanya dirender sebagai badge UI.
2. **Urutan Prioritas 4-Pass (Strict Anti-Double-Allocation & Anti-Roundtrip)**:
   - **Pass 1 — Replenish WH 1 (`Marketplace` Online Fast-Moving)** (`replenish_wh1_recommendations`):
     - Target WH 1 = `max(5, ceil((0.6 * sales30/30 + 0.4 * sales60/60) * 21))`, `wh1Deficit = max(0, targetWh1 - wh1Effective)`.
     - **1A (#1)**: `Warehouse` (WH 2 Buffer) → `Marketplace` (WH 1). Jika stok WH 2 ketat (`wh2Available < wh1Deficit + totalActiveStoreNeed`), dibagi proporsional (minimal `1 pcs` ke WH 1 bila `wh1Effective <= 2`).
     - **1B (#2 Fallback)**: Store Fisik aktif (`Jabodetabek` dulu, `days_since_movement > 30`, `dispatched_in === 0`, `daily_velocity <= 0.05`, `staticStock >= 4`) → `Marketplace` (WH 1). Cross-cluster hanya bila `wh1Effective <= 2 && onlineSales60 >= 5`.
   - **Pass 2 — Supply ke Store Fisik** (`replenish_mp_recommendations`):
     - **2A (#1)**: `Warehouse` (WH 2 Buffer) → Store Fisik (`max 6 pcs/SKU/store`, urut stockout efektif `=== 0` → `daily_velocity` → `net_need`).
     - **2B (#2 Fallback)**: `Marketplace` (WH 1 Surplus di atas `wh1Safety`) → Store Fisik **HANYA** bila `wh1ReplenishedQty === 0` (anti-roundtrip) dan memakai **stok fisik `wh1Static`** (bukan `dispatched_in`).
   - **Pass 3 — Mutasi Antar Toko** (`interstore_recommendations`): sisa `net_need` setelah Pass 2; donor wajib `days_since_movement > 30`, `dispatched_in === 0`, `received_alloc === 0`.
   - **Pass 4 — Tarik Slow / Dead Stock ke WH 2 (`Warehouse` Buffer)** (`pull_recommendations`):
     - **4A**: Store Fisik → `Warehouse` (WH 2): Toko Tutup (tarik semua fisik), Broken Size (`Jabodetabek`, `>= 45 hr`), atau Slow/Dead (`sales_30 === 0`, `static >= 2`, `>= 60 hr` Jabodetabek / `>= 90 hr` luar kota; dilindungi bila `dispatched_in > 0` atau `received_alloc > 0`).
     - **4B**: `Marketplace` (WH 1) → `Warehouse` (WH 2): **HANYA** bila `wh1ReplenishedQty === 0`, `onlineSales60 === 0`, `wh1RemainingStatic >= 3`, `wh1DispatchedIn === 0`, & `wh1DaysSince >= 60` (melindungi new arrival).
   - **Invarian Anti-Roundtrip**: Dilarang ada SKU yang sekaligus muncul masuk ke `Marketplace` (Pass 1) DAN keluar dari `Marketplace` (Pass 2B / Pass 4B). Wajib diverifikasi di audit CLI (`supplyOverlap=0, pullOverlap=0`).

---

## 2. Aturan Wajib Copy & 100% Qty-Only (DILARANG Analisa Value/Rp)
1. **Strict Qty-Only (`showValue = false` dikunci permanen di UI)**:
   - Seluruh angka analisa, grafik, KPI ringkasan, tabel, CSV ranking, dan modal basis SKU **WAJIB** menampilkan **Qty (`pcs`)**, pertumbuhan Qty (`growth_qty`), serta rasio alokasi (`%`).
   - Toggle `Nilai Rp: Tampil/Tersembunyi` telah dihapus sejak `v2.85.1` agar seluruh modul Analisa & Balancing mematuhi aturan bisnis **murni Qty produk (tanpa analisa value/Rp)**. Kolom `price`/`value` tetap dipertahankan opsional di skema snapshot agar kompatibel ke belakang tanpa membocorkan nilai `Rp` ke UI.
2. **Bebas AI Slop**: Ikuti `.agents/skills/wms-antislop-copy/SKILL.md`. Tulis `pcs / SKU`, hindari singkatan kaku seperti `brs`, hindari judul teknis (`Intelligence`, `Storage Terkompres`), dan hindari warna kartu KPI pelangi berlebihan.

---

## 3. Data Hygiene & Invarian Mutlak Distribusi Gudang ↔ Store
1. **Sumber Hub vs Store Fisik**:
   - Hub pusat supply: `Warehouse` dan `Marketplace` (`isHubSupplyNode`). `Gudang Awal -> Warehouse`, `Gudang QC -> Warehouse`, `Gudang Logistik` (kecuali barang jualan khusus) tidak boleh tercampur sebagai supply ke store.
   - Store tujuan/asal: hanya outlet bertipe `Fisik` pada `store_config` (`effectiveStoreMetadata[name]?.type === 'Fisik'`).
2. **Filter Ketat Non-Merchandise (Paperbag, Hanger, Complementary)**:
   - Lebih dari `60.000+ pcs` mutasi `Gudang Logistik` berisi `Paperbag`, `Hanger`, dan `Complementary`.
   - WAJIB menyaring keluar item non-jualan di analisa distribusi baju lewat `isNonMerchTransferItem(sku, logType)`.
3. **Normalisasi Tipe Mutasi (`normalizeTransferLogType`)**:
   - DealPOS memiliki inkonsistensi penulisan `'Re Stock'` vs `'Re-Stock'`. Keduanya WAJIB digabung sebagai `'Re-Stock'`.
4. **Dispatched Aktif (`<= 21 Hari`), Ghost-Dispatched Guard & Stok Efektif (`v4.17.0`)**:
   - Di DealPOS, transfer `Dispatched` (belum `Received`) sudah mengurangi stok fisik sumber tetapi belum menambah stok statis tujuan.
   - **Active Window**: **`0 <= diffDaysIso(refDate, evDate) <= 21` hari** (naik dari `<= 7` hari agar mencakup lead time kargo Makassar/Pontianak/Medan & retur). Baris **`22–30` hari** tetap ditampilkan di tab **`Dispatched (OTW)`** sebagai audit "Cek Terima DealPOS", **tanpa** menambah stok efektif.
   - **Ghost-Dispatched Guard**: Sebelum dihitung aktif, cocokkan setiap baris `Dispatched` dengan event `Received` berpasangan (`trNum` sama jika ada, atau multiset `(src, dest, sku, qty)` dengan `0 <= diffDaysIso(recDate, dispDate) <= 21`). Baris yang sudah `Received` wajib dibuang (`mergeTransferPacks` maupun `computeBalancingAnalytics`).
   - **Stok Efektif**:
     - Store Fisik & WH 1 (`Marketplace`): `effective_stock = static_stock + active_dispatched_in`. Kebutuhan (`net_need`, `wh1Deficit`) & `WOC`/`stockout` memakai **`effective_stock`** (mencegah kirim ganda!).
     - Kapasitas Donor/Supply (`wh2Available`, `wh1Surplus`, donor store) **WAJIB memakai `static_stock` fisik** — dilarang mendonorkan barang yang masih OTW. Store dengan `dispatched_in > 0` juga dilindungi dari penarikan/donor.
   - Tab **`Dispatched (OTW)`** (`DispatchedInventoryTab.tsx`) wajib menyajikan ringkasan per tujuan (`by_destination`, klik untuk filter), daftar produk detail (`qty`, `source`, `destination`, `age_days`, `log_type`), filter **`Grup Item`** (`Produk Jualan` default | `Paperbag` | `Semua`), dan ekspor CSV (`exportDispatchedItemsCsv`).
5. **Paperbag Dispatched OTW & Stok Efektif (`v4.18.0`)**:
   - Transfer `Dispatched` Paperbag (`bagkecil`, `BAGKECILFORSALE`, `bagbesar`, `paperbag`, atau `log_type === 'Paperbag'`) **WAJIB** diekstrak lewat `classifyPaperbagTransfer()` dengan Ghost-Dispatched Guard yang sama (`<= 21 hr` aktif, `22–30 hr` tertunda), **tanpa** mencampuri total qty/metrik produk jualan (baju).
   - `paperbag_analysis` WAJIB menghitung `days_of_coverage`, `status`, dan `recommended_kecil`/`recommended_besar` memakai **`effective_kecil = stock_kecil + otw_kecil`**, **`effective_besar = stock_besar + otw_besar`**, dan **`effective_total = total_stock + otw_total`** (mencegah refill ganda seperti insiden `Pakuwon Mall Surabaya`: fisik `131` + OTW `200` → rekomendasi `0`, bukan `+100`).
6. **Total Stok Global & Pemetaan Stok (`global_stock_overview`, `v4.18.0`)**:
   - Tab **`Stok Global`** (`GlobalStockOverviewTab.tsx`) menyajikan **Total Stok Global Efektif = `total_static_positive_qty + active_dispatched_qty`** (100% produk jualan, non-paperbag) beserta stacked bar proporsi `100%` ke 5 grup lokasi (`wh2_buffer`, `wh1_online`, `store_active`, `bazaar_closed`, `internal_wh`) + 1 segmen `dispatched_otw`.
   - Penyesuaian stok minus (mis. `Gudang QC: -517`) **wajib** ditampilkan transparan sebagai `total_negative_adjustment_qty` & `total_static_net_qty` (bukan disembunyikan atau merusak proporsi %).
6. **Atribusi Penyebab Retur (`Store -> Hub`) Harus Mutually Exclusive & Sum Exact**:
   - Setiap pcs barang retur wajib masuk tepat ke 1 kategori (`reject_defect`, `closed_bazaar`, `winwin`, `slow_only`, `online_only`, `other`) agar `SUM(buckets) === return_ytd_qty` selalu 100% akurat.

---

## 4. Anti-Duplikat & Deteksi Outlet Baru
- **`fetchAnalyticsSourcePacks`**: Wajib menggunakan `limit=500` (karena historis 2018–2026 sudah > 200 pack).
- **Date-Partitioned Merge (`mergeOutboundPacks` & `mergeTransferPacks`)**: Re-upload tanggal tumpang-tindih menimpa tanggal yang sama bersih tanpa menggandakan angka.
- **Inventory Overwrite (`parseInventoryCsvs`)**: Penimpaan berbasis `items[sku]` (bukan penjumlahan) + update dual-sync dari `UpdateDatabaseModal`.
- **Auto-Detect Outlet**: Outlet baru pada CSV langsung dikenali oleh `inferOutletMeta()` (cluster otomatis dari nama kota/mall, status `CLOSED` bila mengandung kata `bazaar`/`gudang`/`shopee`, selain itu `Fisik ACTIVE`).
- **Minimize-to-Floating-Bubble (`BalancingUploadModal`)**: Modal upload CSV DealPOS mendukung mode *minimize* via `createPortal(..., document.body)` + `DraggableFloatingBubble` (`wms_balancing_upload_minimized`) sehingga proses parsing, kompresi Gzip, dan unggah ke Supabase C tetap berjalan di background meski user berpindah tab desktop *keep-alive* (0 byte egress tambahan).

---

## 5. Cross-Year Rolling Engine, Umur Rak Transparan & Multi-Period UX (`v4.26.0`)
1. **Rolling 3-Tahun (Anti-Collapse 1 Januari)**:
   - `filterActiveYearPackRows` (`balancingAnalyticsService.ts`) dan `tools/recompute_analytics_supabase_c.cjs` **WAJIB** memuat **`maxYear - 2`** (3 tahun terakhir, mis. `2025..2027`).
   - `lastInbound`, `skuLastSale`, `skuSalesHistory` (`<= 400 hr`), `skuTransferEvents` (`<= 400 hr`, cap 120 baris/SKU), `skuSalesByOutlet` (`<= 365 hr`), `onlineSalesBySku` (`<= 400 hr`), serta metrik rolling `store_ranking` (`90d`/`30d`/`14d`/`tw`/`lw`) dan `paperbagUsageRolling` (`90 hr`) **DILARANG** dikunci `if (tp.year === currentYear)` / `if (op.year === currentYear)` — wajib berjalan mulus lintas pergantian 31 Des → 1 Jan.
   - `salesYtd`, `supply_ytd`, `return_ytd`, dan ringkasan `return_causes` tetap murni `currentYear` YTD agar invarian `SUM(return_causes.buckets) === return_ytd_qty` selalu tepat.
2. **Larangan Angka Hardcode Umur Rak (`285`)**:
   - **DILARANG** memberi fallback angka misterius seperti `285` saat `lastInbound` & `skuLastSale` kosong. Wajib pakai `historySpanDays` (`refDate - historyStartDate`) dengan flag eksplisit `age_estimated: true`, `age_basis_text: 'Tanpa transfer/jual sejak <tgl>'`, dan tampilkan `> X hr` di UI.
   - Jika ada riwayat nyata, tampilkan asal tanggalnya (`Masuk <tgl>` / `Terjual <tgl>`).
3. **Grafik Distribusi 5 Periode & Label Tahun Dinamis**:
   - `WeeklyDistributionChart` menyajikan pemilih granularitas terpadu **Harian (`7/14/30/60/90 Hr`) · Mingguan (`4/12/26/52 Mgg`) · 2 Mingguan (`6/13/26×2 Mgg`) · Bulanan (`12/24 Bln` dari `rolling_monthly_series`) · Tahunan (`yearly_series`)**.
   - Seluruh label tahun di `DistributionCharts`, `MonthlyTrendChart`, `TopOutletsBarCard`, dan `BalancingAnalyticsView` **WAJIB** dinamis dari `prev_year`/`current_year` (dilarang hardcode `2025`/`2026`).
4. **4 Kartu KPI Interaktif di Tab `Dispatched (OTW)`**:
   - Keempat kartu ringkasan (`Dispatched Aktif ≤21 hr`, `Menuju Store Fisik`, `Menuju Gudang Pusat` [`HUB_ALL`], `Tertunda 22–30 Hr`) **WAJIB** berupa `<button>` filter interaktif dengan `aria-pressed` dan indikator aktif jelas.
5. **Riwayat Modal Basis SKU Fokus Outlet (`BalancingSkuBasisModal`)**:
   - Default tampilan riwayat mutasi & penjualan adalah **`Fokus Outlet Terkait`** (`donor_outlet`, plus `receiver_outlet` bila bukan `Warehouse`), lengkap dengan badge arah (`Masuk Sumber` / `Keluar Sumber` / `Tujuan`) dan pesan eksplisit bila 0 transaksi di outlet tersebut + tombol beralih ke **`Semua Outlet (Global)`**.

---

## 5B. Transfer Merge Lintas Bulan, Anti-Kolaps Awal Tahun, SPLY YoY & Kesehatan SKU (`v4.28.1`)
1. **Cross-Month-Safe `mergeTransferPacks` (`orderDate` Index `9`)**:
   - DealPOS memfilter ekspor `Transfer Order Report` berdasarkan **`Date` (Order Date)**, bukan `Received Date`.
   - **DILARANG** menghapus baris transfer eksisting hanya karena `e[0]` (`recDate`) tumpang-tindih dengan `incomingDates` (insiden `v4.28.0`: `2.881` baris Okt→Nov termasuk `TO.IWH.26.10.00282` terhapus saat upload `01 Nov – 01 Jan`).
   - `CompactTransferEventTuple` menyimpan `orderDate` di index `9` (`[recDate, src, dest, sku, qty, logType, status, effDate, trNum?, orderDate?]`) dan menyaring status `cancel|void|batal|draft|delete|hapus`. `mergeTransferPacks(existing, incoming, incomingOrderWindow)` hanya mengganti baris bila `trNum` cocok, `orderDate` berada di `incomingOrderWindow`, atau prefix bulan `trNum` tercakup penuh.
   - **Pre-Aggregation Ghost-Dispatched Guard & Same-Day `WH ↔ MP` Reconcile**: Ghost-Dispatched wajib difilter **sebelum** mengisi `lastInbound`, `skuTransferEvents`, `allSupplyEvents`, dan `allReturnEvents`. `lastInbound` hanya diperbarui dari event `Received` yang **bukan** mutasi bolak-balik hari sama `Warehouse ↔ Marketplace` (mencegah rekonsiliasi 22 Des me-reset umur WH 1).
2. **Batas Atas Umur Rak Berdasarkan `skuFirstSeenDate` (Anti-`>730 hr` Palsu)**:
   - Saat riwayat masuk/jual di suatu toko kosong, umur rak estimasi wajib dibatasi oleh `max(historyStartDate, skuFirstSeenDate[sku])` dengan flag `age_capped_by_release: true` dan tampilan `≤ X hr` (`Belum ada data masuk toko · SKU rilis <tgl>`).
3. **Anti-Kolaps Awal Tahun (`elapsedDays < 45`) & SPLY YoY**:
   - `elapsedWeeks = Math.max(0.14, Math.round((elapsedDays / 7) * 100) / 100)` (dilarang `0.1`).
   - Saat `elapsedDays < 45`, `DistributionAnalytics` (`ranking_basis = 'rolling_90d'`) dan `category_mapping`/`color_mapping`/`store_mappings` (`matrix_sales_window_label = '90 Hari Terakhir'`) wajib memakai jendela **Rolling 90 Hari** (agar `avg_weekly`, `% share`, `return_causes`, `Top Return SKU`, dan rasio stok/jual tidak kolaps ke 1 hari libur), sedangkan `active_catalog` menyertakan `totL60 > 0` dan default sort `tot_sales_l30`.
   - `outlet_performance.growth_qty` & `growth_amt` **WAJIB** membandingkan **YTD vs SPLY** (`qty_prev_sply`, tanggal sama tahun lalu), bukan YTD vs 12 bulan penuh.
4. **Kesehatan SKU, Clamp Stok Minus & Konsistensi Stok Lintas Tab**:
   - `skuHealthStats.stockout` hanya dihitung jika `sales60 > 0 || (wh2Static + wh1Static > 0 && recentCompanySales60 >= 5)`. `fresh` murni dari `daysSinceInbound <= 21` (bukan `lastSale`).
   - Seluruh stok di 4-Pass Balancing di-clamp `Math.max(0, stock)` agar stok minus tidak memicu kebutuhan kirim semu.
   - `DistributionAnalytics` (`wh_stock_qty`, `mp_stock_qty`, `total_store_stock_qty`) & `GlobalStockOverview` (`groups[].qty`) sama-sama menjumlah `positiveStock`, sehingga selisih antar tab wajib **`0` pcs** (`total_static_positive_qty + total_negative_adjustment_qty === total_static_net_qty`).
   - `age >= 0 && age < 30` / `< 60` seragam di seluruh engine (tanpa campur `<= 30` vs `< 30`).
   - UI `BalancingAnalyticsView` menampilkan peringatan bila `inventory_updated_at` tertinggal > 8 jam atau tanggal WIB `< outbound_max_date`.

---

## 6. Regression Checklist Sebelum Rilis
- [ ] Jalankan `node tools/recompute_analytics_supabase_c.cjs --dry-run` -> cek `ReturnCauseSum === ReturnCausesTotal`, `Anti-Roundtrip WH 1: supplyOverlap=0, pullOverlap=0`, `Pull Age Audit: ge700d=0`, `core_bytes < 180 KB`, dan angka `Dispatched Active (<=21d)` / `Pass 1..4` masuk akal.
- [ ] Cek konsistensi stok lintas tab: `wh2Diff=0, wh1Diff=0, storeDiff=0, negBalanceCheck=0`.
- [ ] Cek lintas pergantian tahun: `pull_285_count === 0`, `weekly_series.length === 52`, `daily_series.length === 90`, `rolling_monthly_series.length === 24`, dan `yearly_series.length >= 3`.
- [ ] Pastikan nama `donor_outlet` / `receiver_outlet` di ekspor CSV tetap kanonik DealPOS (`Warehouse`, `Marketplace`, nama Store) sementara badge UI menampilkan `WH 2 · Buffer` / `WH 1 · Online`.
- [ ] Pastikan saat `showValue = false` tidak ada simbol `Rp` bocor di ringkasan, tabel, sort dropdown, grafik, atau modal Basis SKU.
- [ ] Jalankan `node tools/bump_version.cjs verify-release`, `npm run lint`, dan `npm run build`.
