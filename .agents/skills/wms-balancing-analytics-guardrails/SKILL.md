---
name: wms-balancing-analytics-guardrails
description: Guardrails, Supabase C architecture, Qty-first Hide-Value default, Non-merchandise filtering, In-Transit <=21d cap, Return Cause Attribution, anti-duplicate date merge, and dynamic outlet detection for Analisa & Balancing Stok (BalancingAnalyticsView, balancingAnalyticsEngine.ts, balancingAnalyticsService.ts).
---

# WMS Balancing & Distribution Analytics Guardrails

Wajib dibaca setiap kali mengubah modul `Analisa & Balancing Stok` (`src/utils/balancingAnalyticsEngine.ts`, `src/services/balancingAnalyticsService.ts`, `src/components/analytics/*.tsx`, `tools/recompute_analytics_supabase_c.cjs`, `tools/seed_analytics_supabase_c.cjs`).

---

## 1. Arsitektur Supabase C & Kebijakan Zero-Egress
- **Isolasi Database**: Analisa & Balancing memakai **Supabase C** (`atdedxyiielpmzjlnriv.supabase.co`: tabel `analytics_snapshots`, `analytics_source_packs`, `analytics_store_config`, Storage bucket `analytics-blobs`), **terpisah 100%** dari Supabase A (Operasional WMS) dan Supabase B (Fulfilment).
- **Watermark Gate & 3-Tier Snapshot**:
  - `fetchBalancingCore()` hanya membaca baris watermark `analytics_snapshots` (`id=eq.latest&limit=1`), cek IndexedDB `wms_balancing_core_v1`, dan hanya mengunduh `latest_core.json.gz` (~110–120 KB) jika `version_tag` berubah.
  - `latest_heavy.json.gz` (`replenish_mp_recommendations` + `active_catalog`) dan `latest_sku_history.json.gz` bersifat **lazy-load on-demand**.
  - **DILARANG** menambah polling interval atau query detail baris per klik di tab Analisa; seluruh agregasi distribusi (`distribution_analytics`) wajib sudah terkompresi di dalam `latest_core.json.gz` (jaga ukuran `< 180 KB` gzipped).
- **Recompute CLI Single-Source**: Gunakan `node tools/recompute_analytics_supabase_c.cjs` yang mem-bundle langsung `src/utils/balancingAnalyticsEngine.ts` via `esbuild` — **dilarang menduplikasi** logika rumus balancing/distribusi ke script CJS terpisah.

---

## 2. Aturan Wajib Copy, Qty-First & Hide-Value Default
1. **Default Qty-First (`showValue = false`)**:
   - Seluruh angka analisa, grafik, KPI ringkasan, tabel, CSV ranking, dan modal basis SKU wajib menampilkan **Qty (`pcs`)**, pertumbuhan Qty (`growth_qty`), serta rasio alokasi (`%`).
   - Seluruh nilai `Rp` (`formatIdr`, `Harga`, `Omzet`, `Nilai Stok`, sort `Nilai Rp Terbesar`) disembunyikan secara default (`wms_balancing_show_value_v1 !== '1'`), dan hanya muncul jika user mengaktifkan tombol **"Nilai Rp: Tampil"**.
   - Ketika `showValue` dimatikan kembali, sort yang sedang mengarah ke `value`, `price`, `amt_2026`, atau `growth_amt` wajib auto-fallback ke sort berbasis Qty/default.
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
4. **In-Transit Aktif Cap (`<= 7 Hari`)**:
   - Export DealPOS Transfer Order kadang menyisakan ribuan baris historis (`status = Dispatched (...)`) tanpa `Receive Date` dari minggu/bulan sebelumnya.
   - Untuk menghitung `in_transit_qty` aktif, **HANYA** hitung transfer `Dispatched` dengan umur `0 <= diffDaysIso(refDate, evDate) <= 7` hari, dan tampilkan terpisah agar kebutuhan kotor jangka pendek tidak tertutup angka `Dispatched` lama.
5. **Atribusi Penyebab Retur (`Store -> Hub`) Harus Mutually Exclusive & Sum Exact**:
   - Setiap pcs barang retur wajib masuk tepat ke 1 kategori (`reject_defect`, `closed_bazaar`, `winwin`, `slow_only`, `online_only`, `other`) agar `SUM(buckets) === return_ytd_qty` selalu 100% akurat.

---

## 4. Anti-Duplikat & Deteksi Outlet Baru
- **`fetchAnalyticsSourcePacks`**: Wajib menggunakan `limit=500` (karena historis 2018–2026 sudah > 200 pack).
- **Date-Partitioned Merge (`mergeOutboundPacks` & `mergeTransferPacks`)**: Re-upload tanggal tumpang-tindih menimpa tanggal yang sama bersih tanpa menggandakan angka.
- **Inventory Overwrite (`parseInventoryCsvs`)**: Penimpaan berbasis `items[sku]` (bukan penjumlahan) + update dual-sync dari `UpdateDatabaseModal`.
- **Auto-Detect Outlet**: Outlet baru pada CSV langsung dikenali oleh `inferOutletMeta()` (cluster otomatis dari nama kota/mall, status `CLOSED` bila mengandung kata `bazaar`/`gudang`/`shopee`, selain itu `Fisik ACTIVE`).
- **Minimize-to-Floating-Bubble (`BalancingUploadModal`)**: Modal upload CSV DealPOS mendukung mode *minimize* via `createPortal(..., document.body)` + `DraggableFloatingBubble` (`wms_balancing_upload_minimized`) sehingga proses parsing, kompresi Gzip, dan unggah ke Supabase C tetap berjalan di background meski user berpindah tab desktop *keep-alive* (0 byte egress tambahan).

---

## 5. Regression Checklist Sebelum Rilis
- [ ] Jalankan `node tools/recompute_analytics_supabase_c.cjs --dry-run` -> cek `ReturnCauseSum === ReturnYTD`, `core_bytes < 180 KB`, dan angka `forecast_supply` masuk akal.
- [ ] Pastikan saat `showValue = false` tidak ada simbol `Rp` bocor di ringkasan, tabel, sort dropdown, grafik, atau modal Basis SKU.
- [ ] Jalankan `node tools/bump_version.cjs verify-release`, `npm run lint`, dan `npm run build`.
