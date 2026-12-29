---
name: wms-order-analytics-playbook
description: >
  Playbook permanen analisa pesanan lintas kanal WMS Chocochips (Harian, Mingguan, Bulanan, YoY, Layanan Pengiriman 7 Tier, Forensik Pembatalan & Retur, Analisa Produk/Kategori/Size Mix/ABC Pareto, Perilaku Keranjang & Retensi, Pola Jam Puncak) beserta standar UI Anti-SLOP dan Zero-Tolerance Egress.
---

# WMS Order Analytics Playbook (Cross-Channel & Anti-SLOP)

Skill ini mendefinisikan metodologi analisa pesanan menyeluruh, definisi rumus baku, isolasi peran, guardrail egress, dan standar penyajian UI Anti-SLOP untuk modul **Pesanan Saya → Tab Analisa** (`OrderAnalyticsDashboardTab.tsx` + `orderAnalyticsService.ts`).

---

## 1. Sumber Data & Filosofi 100% Qty-Only (TANPA Analisa Value/Rp)
1. **Lintas Kanal Terpadu**:
   - **Supabase B (`online_orders`)**: `shopee`, `tiktok` (TikTok & Tokopedia), `website`, `woocommerce`.
   - **Supabase A (`manual_shipment`)**: `manual` (Manual Shipment Store) & `alter` (Alter/Permak) — mengecualikan baris `DELETED` dan `RTR-` / `[RETUR_BARANG]:`.
   - **Supabase A (`ig_live_orders`)**: `iglive`.
2. **Aturan Mutlak Qty-Only (DILARANG Analisa Value/Rp/AOV)**:
   - Seluruh metrik, grafik, KPI, tabel, dan ekspor Excel **WAJIB** berbasis **Jumlah Pesanan**, **Qty Produk (`pcs`)**, **Rata-rata/Hari**, **UPT**, serta rasio operasional (`%`). **DILARANG** menampilkan atau menghitung `GMV`, `Omzet`, `Nilai Transaksi (Rp)`, maupun `AOV`.
3. **Klasifikasi Outcome Pesanan (Baku)**:
   - `cancelled`: `wms_status === 'cancelled'` atau `status === 'batal'`.
   - `returned`: `wms_status === 'returned'`.
   - `completed`: `wms_status === 'shipped'` / **`'handed_over'`** / `'completed'` / `'delivered'` (wajib mencakup `handed_over` — pada audit live 20 Des 2026 terdapat `39.332` baris `handed_over`!), atau `status` termasuk `dikirim` / `selesai` / `diambil`.
   - `active_open`: pesanan aktif dalam proses (`new`, `preorder`, `processing`, `packed`, `ready_pickup`, `hold_cancel`, `hold`, `check`, `pending`, `diterima`, `diproses`, `siap_diproses`, `siap_kirim`).
   - **Pesanan Bersih (Net Orders)** = `Total Pesanan - Cancelled - Returned`.

---

## 2. Delapan Pilar Analisa Pesanan Menyeluruh

### Pilar 1: Tren Waktu Multi-Skala & Year-over-Year (YoY)
- **Harian**: Volume pesanan, pesanan bersih, batal, Qty, dan nilai transaksi per tanggal WIB (`YYYY-MM-DD`), dilengkapi garis **Rata-rata Bergerak 7 Hari (7-Day Moving Average)** untuk meredam lonjakan akhir pekan / tanggal kembar.
- **Mingguan**: Agregasi per minggu ISO (mulai Senin) untuk membaca momentum mingguan.
- **Bulanan**: Agregasi per `YYYY-MM`.
- **Tahun-ke-Tahun (YoY)**:
  - Matriks 12 bulan (`Jan`–`Des`) membandingkan setiap tahun yang tersedia pada dataset.
  - **Fair YTD Comparison**: Untuk tahun berjalan yang belum penuh 12 bulan, pertumbuhan YoY dihitung secara adil (**YTD Tahun Ini vs YTD Periode Tanggal Sama Tahun Lalu**), dan periode belum tuntas diberi penanda `*` agar penurunan ujung periode tidak disalahartikan sebagai penurunan tren.
- **Period-over-Period (PoP)**: Setiap KPI kartu utama membandingkan rentang terpilih terhadap rentang sebelumnya dengan durasi hari persis sama (mis. 30 hari terakhir vs 30 hari sebelumnya).
- **Platform Gabungan vs Terpisah (`v4.15.0`, 0 byte egress)**: Grafik `Pergerakan Tren Pesanan` menyediakan switcher platform langsung di atas chart: **`Semua Platform`** (`Gabungan` bar chart + rincian per platform di `Detail Titik`, atau **`Pisah Platform`** multi-line overlay chart `MultiChannelTrendChartSvg` untuk membandingkan semua kanal berdampingan pada sumbu waktu sama) maupun **1 platform satuan** (`Shopee`, `TikTok`, `Manual`, `Website`, `WooCommerce`, `Alter`, `IG Live`) melalui `computeChannelTrendSeries` (auto-scaled Y-axis, garis rata-rata 7 hari, slice batal, dan garis putus-putus YoY khusus platform tersebut). Semua literal warna/label platform di `OrderAnalyticsDashboardTab.tsx` wajib lokal (anti-TDZ lintas chunk `vite.config.ts`). Sheet Excel `Tren Periode` ikut menyertakan kolom pesanan per kanal aktif.
- **Deteksi Periode Parsial Terpotong Rentang (`computeBucketPartialMeta`, `v4.21.0`)**: Pada mode `Mingguan` & `Bulanan`, `isPartial` **WAJIB** bernilai `true` baik untuk periode berjalan **maupun** periode ujung yang terpotong `range.startKey`/`range.endKey` (mis. `Nov '26*` saat filter `30 Hari` `30 Nov – 29 Des 2026` wajib menampilkan `partialNote: "30 Nov 2026 (1/30 hr)"` di `Detail Titik`, tabel Batal/Retur, dan Sheet Excel `Tren Periode`).
- **Filter Store & Ranking PIC Store Manual Shipment (`computeManualPicStoreAnalytics`, `v4.21.0`)**: `normalizeManualRowToAnalytics` menormalisasi `storeOrigin` (`nama_pengirim`), `picStoreName` (Title Case), & `picStoreKey` (`pic_store`, fallback `submitted_by` tanpa suffix `(Store)`, kosong bila sama dengan nama store → `'Tanpa Nama PIC'` `rank: 0` di paling bawah). Ranking **WAJIB dikelompokkan per `(picStoreKey, storeOrigin)`** agar PIC bernama depan sama di kota berbeda (mis. `Dinda` MKG vs Makassar) tidak tergabung. Filter Store global (`storeOrigins`) memakai `<ResponsiveSelect>` di toolbar `Filter`; sub-tab **`PIC Store`** menyajikan ringkasan per Store (klik untuk filter lokal), toggle `Manual Saja` / `Manual + Alter`, sortir (`Input`, `Bersih`, `Qty`, `Batal %`), pencarian, drill-down pesanan (`OrderDrilldownModal mode="orders"`) + CSV, dan **Sheet 8 Excel `Ranking PIC Store`**.

### Pilar 2: Analisa Layanan Pengiriman (7 Tier Baku) & Kinerja Kurir
Normalisasi otomatis dari kombinasi `service_tier`, `courier_group`, `courier_raw`, `courier_name`, `jasa_kirim`, `layanan` menjadi **7 tier operasional**:
1. **Instan** (`instant`, `instan`, `gosend instant`, `grabexpress instant`, `lalamove`, `spx instant`)
2. **Same Day** (`same day`, `sameday`, `paxel`, `anteraja sameday`, `gosend sameday`, `grab sameday`)
3. **Next Day** (`next day`, `nextday`, `yes`, `ons`, `best`, `j&t super`, `sicepat best`)
4. **Reguler** (`reguler`, `regular`, `reg`, `standard`, `standar`, `spx standard`, `jne reg`, `j&t ez`)
5. **Hemat / Ekonomi** (`hemat`, `ekonomi`, `eco`, `oke`, `halu`, `spx hemat`)
6. **Kargo** (`kargo`, `cargo`, `jtr`, `trucking`, `gokil`, `sentral cargo`)
7. **Ambil Toko / Lainnya** (`ambil di tempat`, `pickup store`, `kirim ke store`, atau belum teridentifikasi)

Metrik wajib per tier & per kurir: Total Pesanan, Pangsa %, Total Qty, Rasio Batal %, dan layanan dominan per ekspedisi.

### Pilar 3: Forensik Pembatalan & Pengembalian
- **Rasio Pembatalan (`Cancel Rate`)** = `Cancelled / Total Orders × 100%`.
- **Rasio Pengembalian (`Return Rate`)** = `Returned / Total Orders × 100%`.
- **Klaster Alasan Batal Otomatis (Prioritas Wajib `v2.86.1`)**:
  1. `Stok / Varian Kosong` (**Internal**) — `produk habis`, `stok`, `habis`, `kosong`, `sold`, `out of stock`
  2. `Keterlambatan / SLA Penjual` (**Internal**) — WAJIB dicek **SEBELUM** `otomatis oleh sistem` agar `Dibatalkan secara otomatis oleh sistem Shopee. Alasan: Penjual gagal mengirimkan pesanan tepat waktu` tidak salah masuk ke `Pembayaran Gagal`!
  3. `Dibatalkan Penjual / Internal` (**Internal**) — `dibatalkan oleh penjual`, `paket ditarik`, `diamankan oleh cs`
  4. `Pembayaran Gagal / Kadaluarsa` (**Pembeli & Bayar**) — `belum dibayar`, `terlambat membayar`, `unpaid`, `expired`
  5. `Dibatalkan Pembeli` (**Pembeli & Bayar**) — `dibatalkan oleh pembeli`, `(user)`, `need to change`, `ubah pesanan`, `tidak perlu lagi`, `voucher`
  6. `Kendala Kurir / Alamat` (**Kurir / Lainnya**) — `kurir`, `pickup`, `alamat tidak`, `tidak terjangkau`, `gagal kirim`
  7. `Alasan Lainnya` / `Tanpa Keterangan / Sistem` (**Kurir / Lainnya**)
- **Atribusi Tanggung Jawab (`classifyCancelResponsibility`) & Drill-Down 0-Egress**: Pisahkan **`Internal / Tim`** vs **`Pembeli & Bayar`** vs **`Kurir / Lainnya`** di tab `Pembatalan & Retur` (breakdown per Hari/Minggu/Bulan + expand variasi alasan + popup pesanan + Export CSV) dan di tab `Layanan & Kurir` (kolom/sub-baris `Internal` + tombol `Rincian Batal`).
- **Daftar Semua Kota Tujuan (`AllRegionsModal`)**: Kartu `Kota Tujuan Teratas` menampilkan 10 teratas + tombol **`Lihat Semua (N)`** dengan pencarian, filter provinsi, dan pagination 50/hal.
- **Watchlist SKU Batal Tinggi**: Daftar SKU dengan jumlah batal tertinggi & persentase batal terhadap total pesanan SKU tersebut (untuk audit akurasi stok/deskripsi produk).

### Pilar 4: Analisa Produk, Kategori, Size Mix & ABC Pareto (Fashion Retail)
- Seluruh SKU wajib diperkaya menggunakan **Master Produk (`lookupProductBySku`)** dari `productCatalog` yang sudah ada di memori (0 byte egress tambahan).
- **Klasifikasi ABC Pareto** (berbasis kontribusi Qty bersih kumulatif):
  - **Kelas A**: SKU teratas penyumbang `0%–80%` volume (prioritas stok & penempatan rak P1).
  - **Kelas B**: Penyumbang `80%–95%` volume.
  - **Kelas C**: Penyumbang `95%–100%` volume (ekor panjang / evaluasi clearance).
- **Size Mix Fashion**: Distribusi Qty bersih terurut logis (`XXS`, `XS`, `S`, `M`, `L`, `XL`, `XXL`, `3XL`, `All Size / Default`, lainnya) untuk panduan rasio produksi/restock.
- **Category Mix** & **Konsentrasi Wilayah** (Kota/Provinsi teratas).

### Pilar 5: Perbandingan Lintas Kanal
Tabel perbandingan kanal (Shopee, TikTok & Tokopedia, Website, WooCommerce, Manual Shipment, Alter/Permak, IG Live) menampilkan: Pesanan, Pangsa %, Qty, UPT, AOV (jika bernominal), Porsi Instan+SameDay %, dan Rasio Batal %.

### Pilar 6: Perilaku Keranjang & Retensi Pembeli
- **UPT (Units Per Transaction)** = `Net Qty / Net Orders`.
- **AOV (Average Order Value)** = `Net Revenue / Net Orders Dengan Nominal`.
- **Multi-Item Order %** = persentase pesanan bersih dengan `qty >= 2 pcs` (indikator efektivitas bundling/cross-sell).
- **Pre-Order Share %** = persentase pesanan bertanda `is_preorder`.
- **Repeat Buyer %** = persentase pembeli unik (berdasarkan `buyer_username` atau `recipient_phone` ter-normalisasi) yang memesan `>= 2` kali dalam periode terpilih.

### Pilar 7: Pola Operasional (Hari dalam Minggu & Jam Puncak 24 Jam WIB)
- Distribusi pesanan **Senin s/d Minggu** dan **00:00 s/d 23:00 WIB** untuk menentukan jam cut-off, alokasi shift tim picking/packing, dan penjadwalan pickup kurir Instan/Same Day.

### Pilar 8: Ekspor Laporan Excel Multi-Sheet (`.xlsx`)
Ekspor dinamis via `exceljs` menghasilkan 7 sheet siap pakai untuk manajemen:
1. `Ringkasan KPI`
2. `Tren Periode`
3. `Perbandingan YoY`
4. `Layanan & Kurir`
5. `Pembatalan & Retur`
6. `Produk & ABC Pareto`
7. `Perbandingan Kanal`

---

## 3. Guardrail Zero-Tolerance Egress & Isolasi Role
1. **Isolasi Akun Store (Mutlak)**: `canAccessOrderAnalyticsTab(session)` WAJIB mengembalikan `false` untuk `isStoreAccountSession(session)`. Akun Store tidak pernah melihat tab Analisa dan memicu **0 byte egress**.
2. **Lazy-Mount Strict**: Data analisa HANYA ditarik ketika user mengklik tab `Analisa`.
3. **Slim Column Projection (`online_orders`)**: Hanya menarik kolom analitik inti — DILARANG `select=*` (buang `shipping_address`, `manual_edit_logs`, `buyer_note`, `seller_note`, `ship_by_deadline`, dll.).
4. **Server-Side Filter by `order_created_at` & Unique Tiebreaker Pagination (Lesson Insiden 12/12 `v2.85.1`)**:
   - **DILARANG** memfilter atau mengurutkan `online_orders` dengan `created_at` (waktu impor DB)! Saat arsip historis di-bulk-import (`49.352` baris pada `2026-12-20`), `created_at` meleset dan membuat batas halaman memotong habis lonjakan **`2026-12-12` (`827` pesanan nyata -> `0` terbaca!)**.
   - **WAJIB** memfilter server-side memakai **`order_created_at`**: ISO (`gte.YYYY-MM-DD&lt.YYYY-MM-DD+1`) untuk `shopee`/`website`/`woocommerce`, dan `or=(order_created_at.like.*%2FMM%2FYYYY*,...)` untuk `tiktok` (`DD/MM/YYYY HH:mm:ss`).
   - **WAJIB** memakai `order=id.asc` (Primary Key unik) + dedup client-side `${channel}:${orderNo}` agar PostgREST offset pagination tidak pernah menggandakan baris saat timestamp sama.
   - **Progressive Window & Smart Cache Coverage**: Preset `7D`, `30D`, `90D`, `MTD`, `Custom` hanya menarik jendela `[prevStart..end]` yang dibutuhkan (buffer ±1 hari WIB) dan di-reuse otomatis saat rentang baru tercakup cache (0 byte egress). Histori multi-tahun (`YTD`, `Semua Tahun / YoY`) tetap *on-demand*.
   - **Detektor Bulan Kosong (`missingMonthsByChannel`)**: Tampilkan peringatan otomatis (0 byte egress) bila ada bulan arsip belum terimpor agar YoY tidak menyesatkan.
5. **Arsitektur Snapshot Gzip Lossless + Auto-Delta (`v2.86.0`)**:
   - **NOL modifikasi/penghapusan di tabel operasional `online_orders` (Supabase B)** agar seluruh flow impor, picking, lokasi rak, packing, handover, & retur tetap utuh 100%.
   - Pure codec Single Source of Truth berada di `src/utils/orderAnalyticsSnapshotCodec.ts` (format dictionary-interned compact tuples `CompactOrderAnalyticsSnapshotV1`, 100% lossless Qty-Only) dan di-bundle langsung oleh CLI `tools/build_order_analytics_snapshot.cjs` via `esbuild`.
   - Snapshot terkompresi disimpan di **Supabase C Storage** (`analytics-blobs/snapshots/order_analytics_records_v1.json.gz`, ~1,92 MB untuk `74.329` baris) dengan watermark **`analytics_snapshots` (`id = 'order_analytics_latest'`)** — terpisah dari baris Balancing (`id = 'latest'`).
   - Saat tab `Analisa` aktif: cek watermark ringan (~350B total: `analytics_snapshots?id=eq.order_analytics_latest` + `online_orders?select=updated_at&order=updated_at.desc&limit=1`), baca `.json.gz` dari IndexedDB (`wms_order_analytics_snapshot_v1`, 0B jika `version_tag` sama), lalu tarik **hanya delta** `updated_at=gt.${encodeURIComponent(maxOnlineUpdatedAt)}&order=id.asc` (merge overwrite by `${channel}:${orderNo}`).
   - Event listener (`wms_online_orders_updated`, `wms_manual_shipment_updated`, `wms_ig_live_orders_updated`) + cooldown 20 dtk saat kembali ke tab Keep-Alive memicu auto-delta tanpa klik manual; tombol **`Kompresi Snapshot`** memadatkan delta ke Supabase C dari browser.
6. **10-Menit SWR Cache & In-Flight Dedup**: Dataset analisa disimpan di cache memori 10 menit; `manual_shipment` dan `ig_live_orders` memanfaatkan SWR + IndexedDB + Watermark ~150B yang sudah ada.
7. **DILARANG menaruh `productCatalog` atau `dataset` di dependency `useEffect` fetch Supabase** — gunakan `useRef` untuk tracking cakupan cache/watermark; enrichment Master Produk dijalankan murni via `useMemo` di client.

---

## 4. Standar UI Penyajian "Anti-SLOP"
- **Single-Elevation Flat Surfaces**: Gunakan container datar `bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl`. **DILARANG** membungkus kartu di dalam kartu (*nested cards*).
- **Zero-Pill Metadata**: Metadata statis (tanggal, satuan, perbandingan, kelas ABC, keterangan cakupan) disajikan sebagai teks bersih dengan pemisah `·` atau `/` — bukan kapsul/pill warna-warni.
- **Anti-Pelangi Tombol**: Maksimal **1 tombol solid primary** (`bg-indigo-600 text-white`, yaitu `Export Excel`); semua kontrol filter/refresh berupa segmented tab atau outline netral.
- **Larangan Mutlak Cliché AI**: Nol `border-l-4`, nol titik berkedip (`animate-pulse` dot), nol skor buatan AI (`Skor Kesehatan 94/100`), nol header kode (`// 01_ANALYTICS`), nol kata slop (`diparsing`, `staging`, `upsert`).
- **Tabular Discipline**: Semua angka KPI, persentase, tabel, dan sumbu grafik wajib memakai `tabular-nums`; SKU wajib `font-mono`.
- **Fluid Desktop & Native Mobile**: Header toolbar menggunakan `flex-wrap` + `min-w-[240px] flex-1` (tanpa `shrink-0` pada grup tombol) agar anti-potong di layar sempit maupun zoom-out.
