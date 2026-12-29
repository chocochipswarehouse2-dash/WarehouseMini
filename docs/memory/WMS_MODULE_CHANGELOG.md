# WMS Module Changelog — Riwayat Permanen Revisi & Penambahan Fitur

> **Aturan Wajib Semua Agen Coding**: Setiap kali ada penambahan fitur baru, perbaikan bug penting, atau perubahan alur/UI di modul mana pun, tambahkan entri baru di bagian **paling atas** file ini sebelum menjalankan `bump_version.cjs` dan build.

---

## v4.22.0 — 29 Desember 2026
- **Pemilih Prioritas Gudang (`WH 1 → WH 2` / `WH 2 → WH 1`) pada Picking Surat Jalan (`src/utils/pickingAllocationEngine.ts`, `src/services/stockReservationService.ts`, `src/services/supabase.ts`, `src/services/whatsapp.ts`, `src/components/PesananSaya/DistribusiPickingModal.tsx`, `.agents/skills/wms-pengecekan-sj-pengiriman-guardrails/SKILL.md`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Engine Prioritas & Fallback 0-Byte Egress**: Menambahkan `WarehousePickingPriorityMode` (`WH1_FIRST` | `WH2_FIRST`), `applyWarehousePriorityToStrategy`, `selectPrioritizedLocationsForQty`, `getWarehousePrioritySortRank`, dan `getWarehousePriorityLabel` di `pickingAllocationEngine.ts`, serta meneruskan `warehousePriority` ke `sortLocationsByChannelStrategy`, `buildCandidateLocationsForPickingItems`, `resolveLocationsWithLevel1ReservationFallback`, `createPickingSuratJalanSupabase`, dan `ensurePickingInvoiceForSjSupabase`.
  - **Gerbang Pilihan & Toggle Cepat di `DistribusiPickingModal`**: Saat membuka modal `Picking` (satuan maupun massal `Picking (N)`) untuk SJ tanpa `source_area` spesifik dan bukan reprint mode terkunci (`locked`), admin wajib memilih **Prioritas Warehouse 1 (`WH 1 → WH 2`)** atau **Prioritas Warehouse 2 (`WH 2 → WH 1`)** sebelum lokasi picking di-generate. Stok gudang prioritas cukup (`>= qty_sj`) → tampil hanya lokasi gudang prioritas; kurang (`> 0` & `< qty_sj`) → gudang prioritas + fallback gudang kedua; kosong (`0`) → fallback gudang kedua. Tetap **1 Tugas Picking & 1 lembar SJ** untuk seluruh output (**Tugas Picking App**, **Kirim WA Grup** dengan baris `Prioritas Rak`, dan **Cetak Kertas A4** dengan baris `Prioritas Gudang`).
  - **Optimasi Performa & Guard Reprint**: Menghapus pembangunan ulang `buildProductLookupMap(productCatalog)` per item di dalam `getProductLocations` (`catalogMap` diteruskan sekali per `useMemo`), dan menjaga reprint mode `locked` bebas gerbang ekstra (gerbang otomatis aktif bila user beralih ke `Generate Ulang Lokasi & Update Dipesan`).

## v4.21.0 — 29 Desember 2026
- **Filter Store, Ranking PIC Store Manual Shipment & Perbaikan Deteksi Periode Parsial (`src/services/orderAnalyticsService.ts`, `src/components/PesananSaya/OrderAnalyticsDashboardTab.tsx`, `src/components/PesananSaya/OrderAnalyticsDrilldownModals.tsx`, `.agents/skills/wms-order-analytics-playbook/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Perbaikan Periode Parsial (`*`) Terpotong Filter Rentang**: Menambahkan `computeBucketPartialMeta`, `getLastDayOfMonthDateKey`, & `diffDaysInclusive` agar bucket `Mingguan` & `Bulanan` yang terpotong batas awal/akhir rentang (contoh: `Nov '26` pada preset `30 Hari` `30 Nov – 29 Des 2026` hanya mencakup `30 Nov` = `4` pesanan) otomatis ditandai `*` beserta keterangan `partialNote` (`30 Nov 2026 (1/30 hr)`) di `Detail Titik`, tabel `Pembatalan & Retur`, dan Sheet Excel `Tren Periode`.
  - **Filter Store (`storeOrigins`)**: Menambahkan field `storeOrigin`, `picStoreName`, & `picStoreKey` di `AnalyticsOrderRecord` (0 byte egress tambahan), filter global `Store (Manual)` berbasis `<ResponsiveSelect>` di panel `Filter` Analisa, indikator aktif di toolbar atas, serta dukungan `storeOrigins` di `computeOrderAnalytics` & `computeChannelTrendSeries`.
  - **Sub-Tab Baru `PIC Store` & Sheet 8 Excel (`Ranking PIC Store`)**: Menambahkan `computeManualPicStoreAnalytics` (dikelompokkan ketat per `(picStoreKey, storeOrigin)`, normalisasi Title Case tanpa menyatukan orang berbeda kota, baris kosong/sama dengan store masuk `Tanpa Nama PIC` `rank: 0`), strip ringkasan 4 metrik datar, panel interaktif `Ringkasan per Store`, tabel Desktop + daftar Mobile native dengan toggle `Manual Saja` / `Manual + Alter`, sortir (`Input`, `Bersih`, `Qty`, `Batal %`), pencarian, serta drill-down `OrderDrilldownModal mode="orders"` + ekspor CSV.

## v4.20.0 — 28 Desember 2026
- **Modul Baru `Label Paket` di `Layanan Store` (`src/components/PesananSaya/StoreServices/StoreLabelPaketSection.tsx`, `src/components/CetakLabel/LabelPaketTab.tsx`, `src/components/PesananSaya/StoreServices/StoreServicesHubTab.tsx`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/services/gasDataAlamat.ts`, `src/services/storeServicesHubService.ts`, `src/index.css`, `src/data/initialStoreFaq.ts`, `.agents/skills/wms-print-receipt-documents/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Sub-Tab Ke-5 `Layanan Store` (`label_paket`)**: Menambahkan `StoreLabelPaketSection` berbasis `<LabelPaketTab mode="store" />` yang lazy-mounted (0 byte egress saat belum dibuka) dan didukung di `applyPesananTarget` (`ManualShipmentTab`) & `__wms_pending_store_service_target` (`StoreServicesHubTab`).
  - **Perbedaan Mode Store vs Warehouse**:
    - **ID Paket diisi manual** (tanpa auto-generate `PKG-...`, tanpa tombol `Acak Ulang`, wajib diisi saat submit & dicek sebelum cetak; impor CSV mendukung alias `id_paket`/`no_sj`/`no_nota`/`kode_paket`, baris tanpa ID ditandai badge `ID kosong` dan memblokir cetak hingga dilengkapi via `Edit`).
    - **Nama Pengirim & No. Telp Pengirim otomatis sesuai akun Store login** (`userAssignedStore` + `getStoreContact().no_wa` → `session.no_hp` → 1× guarded `wms_users` lookup) dan terkunci (`readOnly`) untuk akun Store bila terisi; bila nomor belum terdaftar, field tetap bisa diisi manual. Admin/Warehouse mendapat pemilih cabang `Pilih Store Pengirim` berbasis `ResponsiveSelect` dan tetap bebas mengedit.
  - **Template CSV, Import CSV & Auto-Fill Penuh**: Mempertahankan tombol `Template CSV` (`template_label_paket_store_a6.csv` dengan contoh `SJ-STORE-001/002`), `Import CSV` (menjaga pengirim terkunci saat `lockSenderName`/`lockSenderPhone`), dan `Auto-Fill` (`address_book` kini memakai **SWR cache 60 detik + in-flight dedup + explicit `select` & `limit=500`** di `gasDataAlamat.ts`).
  - **Isolasi Cetak A6 Multi-Instance & Upgrade Mobile Native**: Menambahkan prop `printSessionKey` & `printAreaId` (`store_label_paket` / `#print-area-paket-store`, terdaftar di `src/index.css` `@media print`), proteksi `.wms-a6-label-sheet` / `.wms-a6-label-frame` / `.wms-a6-clip` & blok `PENGIRIM:` 2 baris anti-tabrakan garis QR, mengganti `<select>` mentah Jasa Kirim menjadi `<ResponsiveSelect>`, merapikan copywriting Anti-Slop, menghilangkan `alert()` blocking, memperbaiki restore `idPaket` saat `Edit`, serta menjaga 0 evaluasi top-level lintas chunk `wms-store-chat`.
  - **Sinkronisasi FAQ Store**: Menambahkan entri `faq-store-label-paket` di `src/data/initialStoreFaq.ts`.

## v4.19.7 — 28 Desember 2026
- **Perbaikan Layout Cetak Label Thermal A6 (`100mm × 150mm`) (`src/index.css`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineLabelA6PrintArea.tsx`, `.agents/skills/wms-print-receipt-documents/SKILL.md`)**:
  - **Kunci Bingkai & Tinggi 1 Halaman (`wms-a6-label-sheet`, `wms-a6-label-frame`, `wms-a6-clip`)**: Mengatasi bug label meluber jadi 2 halaman & bingkai luar hitam hilang akibat reset `.overflow-hidden, [class*="overflow-"]` di `@media print` (`src/index.css` & inline style `ManualShipmentTab`). Menambahkan `#root > div { display: block !important; width: 100% !important; }` untuk menghilangkan margin putih kosong di sisi kanan cetak.
  - **Anti-Tabrakan Pengirim, Badge Batch & Tabel Produk (`ManualShipmentTab`)**: Mengubah blok `Dari / Pengirim` menjadi 2 baris ringkas (`PIC` & `Telp` di bawah nama pengirim) agar tidak menabrak garis vertikal QR; menumpuk `#daily_seq_no` dan `batch_id` 2 baris dengan `whitespace-nowrap` agar `MS-...-JNE` tidak terpotong `J / NE`; serta merapikan tabel produk dengan `table-fixed`, padding kolom eksplisit, font adaptif, `font-mono` SKU, dan normalisasi size `Default` → `-`.
  - Memasang proteksi class `.wms-a6-label-sheet` & `.wms-a6-label-frame` yang sama pada `OnlineLabelA6PrintArea.tsx` dan mode SPK thermal `100x150`.

## v4.19.6 — 28 Desember 2026
- **Manual Shipment: Sold Out Semua Tetap di `Sedang Diproses` (Batal Hanya via Konfirmasi Eksplisit) + Tombol `Pulihkan Pesanan Batal` Admin (`src/services/gasManualShipment.ts`, `src/services/orderChatNotificationService.ts`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/RekapOrderViews.tsx`, `src/components/PesananSaya/OrderActionSheet.tsx`, `src/data/initialStoreFaq.ts`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Hapus Auto-Cancel Saat Semua Item Sold Out**: `markItemSoldAndProcess` kini tidak pernah otomatis mengubah status ke `batal` ketika `readyItems.length === 0` pada `partial_fulfill` maupun `mark_only`; status pesanan tetap di `diproses` (`Sedang Diproses`) menunggu konfirmasi Store (ganti produk, alih stok cabang, atau pengajuan batal), serta tetap menyinkronkan tugas `picking_list` yang masih `PENDING` (`isEdit: true`).
  - **Modal `Tandai Produk Sold Out` Aman**: Default pilihan diubah menjadi **`mark_only` (`Tandai Sold · Tetap di Sedang Diproses`)**; opsi `partial_fulfill` hanya muncul jika masih ada `>= 1` item ready lainnya (`otherReadyCount`); opsi `cancel_order` (`Batalkan Seluruh Pesanan`) ditegaskan sebagai tindakan eksplisit dengan tombol merah `Konfirmasi Batalkan Pesanan`.
  - **Badge `Semua Sold`, Guard Cetak 0-Ready & Notifikasi Live Chat**: Menambahkan badge `Semua Sold` pada ketiga mode tampilan `RekapOrderViews` (Compact Mobile, Tabel Desktop, Kartu), memblokir cetak Picking A4 / Label A6 bila 0 item ready, menyembunyikan CTA cetak/resi untuk pesanan semua-sold, dan memperbarui teks `notifyOrderSoldOutToChat`.
  - **Tombol `Pulihkan Pesanan Batal` Khusus Admin**: Menambahkan `restoreCancelledOrder` (mengembalikan status `batal` → `diproses`, item `cancelled` → `ready`, item `sold_out` tetap `sold_out` beserta catatan historinya), dipasang di CTA utama tab `Batal` (`RekapOrderViews`) dan `OrderActionSheet` (`Pulihkan ke Sedang Diproses` + akses `Pulihkan` item `sold_out` meski pesanan batal).

## v4.19.5 — 28 Desember 2026
- **Sinkronkan TTL Reservasi WA Picking (`24 Jam`) dengan Tabel Inventory (`src/services/pickingZoneAndAuditService.ts`, `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`)**:
  - Menyelaraskan jendela waktu `fetchActivePickingReservationsForSkus` dari hardcode **`14 hari`** menjadi **`rackConfig.reservationTtlHours`** (default **`24 jam`**, identik dengan `stockReservationService.ts`). Sebelumnya 3 batch `Refill Store` kadaluarsa (>46 jam lalu: `PICK-261226-MSC0`, `PICK-261226-E7IN`, `PICK-261226-644C`) masih ikut memotong stok bebas di WA Picking sehingga SKU yang masih tersedia (contoh: `DF26JBH04NVA` `G008 Fisik=14, Dipesan=2, Tersedia=12`) salah ditandai `⚠️ TIDAK ADA DI RAK — Terpakai batch lain`.
  - Menambahkan filter status `SELESAI`/`KOSONG`/`BATAL`, normalisasi kode rak via `normalizeLokasi` (mengecualikan area `Staging`), kunci cache `ttl=${ttlHours}`, serta `invalidateActivePickingReservationsCache` yang otomatis dipicu oleh event `wms_picking_list_updated`.

## v4.19.4 — 28 Desember 2026
- **Tampilkan Blok Komparasi DealPOS Minus di Tabel Inventory (`src/components/inventory/inventoryModel.ts`, `src/components/inventory/InventoryList.tsx`, `src/components/InventoryView.tsx`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`)**:
  - Memperbaiki `composeAreaRows` (bagian stok fisik & katalog 0 fisik) agar memancarkan baris blok komparasi untuk **semua nilai `groupDps[gi] !== 0`** (sebelumnya `> 0`, sehingga nilai minus seperti `BF26KTN47PID` `MAP = -2` hilang padahal `QC = 3` tampil) serta mengubah `fallback` legacy `(dpTotal || 0) !== 0`.
  - Memperbaiki perhitungan `isSkuActive` agar mengecek nilai non-nol per blok (`hasAnyNonZeroBlock` / `activeIndices.some(...)`), sehingga blok berlawanan tanda (mis. `ZF26LTN17MRD` `MAP = -1` + `WH = +1`) tidak saling meniadakan menjadi `active = false`.
  - Memperbarui filter `DP_ONLY` menjadi `r.dp !== 0 && r.qty <= 0` (`shortLabel: 'DP ≠ 0, Fisik 0'`). `STOK_MINUS` tetap khusus anomali rak fisik minus (DP minus difilter lewat filter kolom `DP < 0`).
  - Menambahkan penandaan visual rose pill/teks untuk angka `DP < 0` di Tabel Desktop, Daftar Mobile Compact, dan Kartu Mobile.

## v4.19.3 — 28 Desember 2026
- **Perbaikan Sticky Table Header ("Table Freeze") pada Modul Internal Request (`src/components/PesananSaya/InternalRequestOrderViews.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`)**:
  - Mengubah wrapper kartu tabel di `InternalRequestOrderViews.tsx` (baris 411) dari `overflow-hidden` menjadi `overflow-x-clip` agar tidak membentuk scroll container baru yang membuat header `<th>` sticky (`top: var(--wms-sticky-top, 45px)`) bergeser ~45px ke bawah dan menutupi baris pertama (menyisakan strip abu-abu kosong di atas tabel).
  - Menegaskan larangan membungkus `<StickyTableScrollContainer>` dengan `overflow-hidden` di `.agents/skills/wms-table-card-split-views/SKILL.md`.

## v4.19.2 — 28 Desember 2026
- **Tombol Edit/Hapus di Tab Lembur & Cuti Rekap HR + Nama Hari pada Kolom Tanggal (`src/components/hr/HrRekapView.tsx`)**:
  - Melengkapi sel kolom **`Aksi`** (`Edit` & `Hapus` khusus `isAdmin`) pada Desktop Table maupun Mobile List di tab **Lembur** dan tab **Cuti** (menghubungkan ke handler `setEditingLembur`/`handleDeleteLembur` & `setEditingCuti`/`handleDeleteCuti` yang sudah tersedia sehingga duplikat lembur bisa langsung dihapus dari halaman Rekap & Gaji).
  - Menambahkan helper bebas-timezone `getDayNameId()` untuk menampilkan nama hari (`Senin`–`Minggu`, dengan aksen merah untuk `Minggu`) di bawah/sebelah tanggal pada tab **Lembur**, **Cuti**, dan **Presensi** (Desktop & Mobile).

## v4.19.1 — 28 Desember 2026
- **Hapus Tombol Dobel `SOP Quality Control (QC)` di Toolbar & Menu `···` SOP (`src/components/sop/SopWorkflowView.tsx`)**:
  - Membatasi tombol **`Lampiran Visual & AQL`** (toolbar & menu `···`) agar **hanya muncul saat modul `SOP-QC-01` (`wf-qc-fashion-wanita`) sedang dibuka**. Saat membuka modul SOP lain, pintasan **`SOP Quality Control (QC)`** tidak lagi tampil ganda karena sudah tersedia di dropdown **`Pilih Modul SOP`**.

## v4.19.2 — 27 Desember 2026
- **Update Pembulatan Lembur Payroll (`>= 30 mnt -> +1 jam`, `< 30 mnt -> 0 jam`) & Penyatuan `Panduan QC` Menjadi `SOP Quality Control (QC)` (`src/utils/hrValidationUtils.ts`, `src/utils/hrExportUtils.ts`, `src/utils/hrPayrollUtils.ts`, `src/components/hr/LemburCutiView.tsx`, `src/components/hr/HrApprovalView.tsx`, `src/components/hr/HrRekapView.tsx`, `src/data/defaultSopWorkflows.ts`, `src/services/sopWorkflowService.ts`, `src/components/sop/SopWorkflowView.tsx`, `src/components/sop/SopQcFashionGuideModal.tsx`, `src/components/sop/SopStepTimelineView.tsx`, `src/components/sop/SopDocumentView.tsx`, `.agents/skills/wms-hr-integrity-guardrails/SKILL.md`)**:
  - **Aturan Pembulatan Lembur Payroll**: Menambahkan `roundLemburMinutesToHours` & `roundLemburDurationHours` (`Math.floor((minutes + 30) / 60)`) sehingga sisa `>= 30 menit` dibulatkan menjadi `+1 jam` penuh (30–59 mnt → `1 jam`, 1j 30m → `2 jam`) dan `< 30 menit` dihitung `0 jam` (0–29 mnt → `0 jam`, 1j 29m → `1 jam`). `buildDetailedHrReport` (sumber `calculateMonthlyPayroll` & export Excel/CSV) menghitung ulang durasi bayar & nominal lembur termasuk data historis lama (`0,5 jam` → `1 jam`), serta seluruh form/modal edit HR (`LemburCutiView`, `HrApprovalView`, `HrRekapView`) menampilkan & menyimpan jam bulat otomatis.
  - **`Panduan QC` → `SOP Quality Control (QC)`**: Menjadikan `SOP Quality Control (QC)` (`SOP-QC-01` / `wf-qc-fashion-wanita`) sebagai satu modul terpadu — judul workflow & modal referensi visual diseragamkan menjadi **`SOP Quality Control (QC)`**, tombol toolbar/menu mengarahkan langsung ke alur `SOP-QC-01` (dan membuka **Lampiran Visual & AQL** saat sudah di dalamnya), serta menyediakan banner akses cepat **Lampiran Visual** (10 kategori busana, bahan, matriks AQL, stiker & 4 keranjang sortir) di tampilan Langkah & Dokumen.

## v4.19.1 — 27 Desember 2026
- **Standar Native Mobile View, Komponen Reusable `ResponsiveSelect` & Otomatisasi Audit Mobile `UI-006..UI-008` (`src/components/common/ResponsiveSelect.tsx`, `src/components/sop/*`, `src/components/analytics/DispatchedInventoryTab.tsx`, `src/components/analytics/GlobalStockOverviewTab.tsx`, `src/components/PesananSaya/InternalRequestTab.tsx`, `src/components/packing/UniversalHandoverWorkspace.tsx`, `tools/wms_ui_audit.cjs`, `.agents/skills/wms-ui-ux-design-system/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Komponen Baru `ResponsiveSelect` (0-Egress, Zero Circular Chunk)**: Pengganti `<select>` mentah lintas modul yang otomatis merender **Slide-Up Bottom Sheet** native di Mobile (`< 640px`: drag handle, judul + tombol tutup, pencarian otomatis bila opsi >= 6, pengelompokan, badge kode monospace, target sentuh `min-h-[50px]`, safe-area bawah) dan **floating popover auto-flip ter-clamp** di Desktop (`>= 640px`).
  - **Redesign Mobile `SOP & Alur Kerja` (`SopWorkflowView`, `SopStepTimelineView`, `SopDocumentView`, `SopInspectorDrawer`, `SopModals`, `SopFlowchartCanvas`)**: Menyembunyikan duplikasi judul `"SOP & Alur Kerja"` di Mobile (`hidden sm:flex`) dan menggantinya dengan strip meta 1 baris; merampingkan tombol sekunder (`Layar Penuh`, `Simulasi`) ke `ResponsiveMenuPopover` (`⋯`); mengganti seluruh dropdown modul/PIC/tipe langkah/target panah/fase WMS ke `ResponsiveSelect`; memberi clearance bawah `pb-[calc(140px+env(safe-area-inset-bottom))]` agar aman dari floating Live Chat & Bottom Dock; menggeser kontrol zoom canvas flowchart ke kiri bawah di Mobile (`left-3 sm:left-auto sm:right-3`); membungkus tabel Dokumen SOP dengan `overflow-x-auto` + grid tanda tangan `grid-cols-1 sm:grid-cols-3`; serta memperbaiki `UI-003` (`items-stretch`) di `SopModals`.
  - **Standarisasi Modul Baru Lainnya**: Mengganti dropdown `<select>` mentah di `DispatchedInventoryTab` (plus **Filter Bottom Sheet** `Filter (N)` di Mobile untuk menggantikan dinding 6 `<select>` `grid-cols-2`), `GlobalStockOverviewTab`, `InternalRequestTab` (inline Desktop & Filter Bottom Sheet Mobile), dan `UniversalHandoverWorkspace` menjadi `ResponsiveSelect`.
  - **Guardrail Permanen Otomatis**: Menambahkan rule **`UI-006`** (deteksi `<select>` mentah terlihat di Mobile), **`UI-007`** (deteksi toolbar `flex-wrap` menumpuk di Mobile), dan **`UI-008`** (deteksi kolom tabel lebar tanpa `overflow-x-auto`/`sm:w-*`) ke `tools/wms_ui_audit.cjs` — seluruh target audit lulus `0 findings / 0 HIGH`. Menambahkan **§12 Native Mobile View Architecture Law** di `.agents/skills/wms-ui-ux-design-system/SKILL.md`.

## v4.19.0 — 27 Desember 2026
- **Integrasi Dispatched OTW ke Analisa Paperbag & Katalog + Tab Baru `Stok Global` (Total Stok Global & Pemetaan Stok) (`src/utils/balancingAnalyticsEngine.ts`, `src/components/analytics/GlobalStockOverviewTab.tsx`, `src/components/analytics/DispatchedInventoryTab.tsx`, `src/components/analytics/BalancingAnalyticsView.tsx`, `tools/recompute_analytics_supabase_c.cjs`, `.agents/skills/wms-balancing-analytics-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Fix Paperbag Dispatched OTW (`<= 21 hr`, Anti-Refill Ganda)**: Menambahkan `classifyPaperbagTransfer()` dengan Ghost-Dispatched Guard yang sama tanpa mencampuri total qty baju. `paperbag_analysis` kini menghitung `days_of_coverage`, `status`, dan `recommended_kecil`/`besar` memakai **Stok Efektif (`Fisik + OTW`)** — diverifikasi live pada `Pakuwon Mall Surabaya` (fisik `255` + OTW `200` Kecil = `455`, rekomendasi turun dari `+100` menjadi **`0`**). Menambahkan kolom **`OTW / Efektif`**, info total Paperbag OTW (`551 pcs` aktif), dan kolom CSV baru.
  - **Filter `Grup Item` di Tab `Dispatched (OTW)` & Badge `+OTW` Katalog**: Memisahkan tampilan `Produk Jualan` (default) vs `Paperbag` vs `Semua` lengkap dengan tombol pintas `Paperbag OTW` dan badge `Paperbag`, serta menampilkan `+X OTW` di kolom `Total Stok` tabel **Katalog Produk**.
  - **Tab Baru `Stok Global` (`GlobalStockOverviewTab`, 12 sub-tab, `Core` `146,3 KB`)**: Menampilkan **Total Stok Global Efektif** (`71.064 pcs` = Fisik Positif `68.506` + OTW `2.558`, `4.414` SKU unik), catatan transparan penyesuaian minus (`-517 pcs`, Net `67.989`), stacked bar proporsi **100%** (WH 2 Buffer, WH 1 Online, Store Fisik Aktif, Bazaar/Tutup, Gudang Internal, & Dispatched OTW), sebaran Store Aktif per Cluster Kota, tabel rincian lokasi 2-mode + top kategori + export CSV, dan pemetaan global per Kategori Makro & Grup Warna.

## v4.19.0 — 27 Desember 2026
- **Minimalis Bar Atas (`+`, `Panel Samping`), Tombol Cepat Gelap/Terang, Animasi Seasonal Otomatis/Manual, Drop-Shadow Halus & White Balance `Warm Neutral Paper` (`src/components/common/DesktopWorkspaceTabBar.tsx`, `src/components/common/SeasonalEffectLayer.tsx`, `src/components/common/AppearanceSettingsPanel.tsx`, `src/components/ThemePickerModal.tsx`, `src/components/SettingsModal.tsx`, `src/components/Sidebar.tsx`, `src/utils/appearancePreferences.ts`, `src/index.css`, `index.html`, `src/App.tsx`, `.agents/skills/wms-ui-ux-design-system/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Bar Atas Lebih Profesional (`DesktopWorkspaceTabBar`)**: Menghapus teks counter `4/4` dari sebelah tombol `+` (dipindahkan ke header dropdown `Buka Tab Baru` lengkap dengan info kuota penuh), mengubah tombol `Panel Samping` saat idle menjadi ikon tunggal `PanelRightOpen` (`w-7 h-7`), serta menambah tombol **1-klik Gelap/Terang (`Sun`/`Moon`)** dan **Tampilan (`Palette`)** sejajar di kanan (plus tombol `Sun`/`Moon` 1-ketuk di header Mobile `App.tsx`).
  - **Efek Animasi Musiman 0-Egress (`SeasonalEffectLayer` + `appearancePreferences.ts`)**: Otomatis aktif sesuai kalender lokal untuk **Natal & Tahun Baru** (`15 Des–5 Jan`), **Imlek** (H-10 s/d H+10, tabel tanggal 2025–2032), **Ramadan & Lebaran** (H-21 s/d H+7, tabel Idul Fitri 2025–2032), dan **Kemerdekaan RI** (`10–20 Agt`), plus pilihan manual (**Sakura**, **Natal**, **Imlek**, **Ramadan**, **17 Agt**, atau **Mati**) di `AppearanceSettingsPanel` (`ThemePickerModal` & `SettingsModal`). Pure CSS/SVG GPU ringan, `pointer-events-none`, auto-pause saat tab tersembunyi (`document.hidden`), patuh `reducedMotion`/`prefers-reduced-motion`, dan tersembunyi total saat cetak (`print:hidden`).
  - **White Balance Mode Terang (`Warm Neutral Paper`) & Drop-Shadow Tipis (`src/index.css`, `index.html`, `Sidebar.tsx`)**: Mengkalibrasi ulang warna terang di `@media screen` menjadi kanvas `#f4f3ef`, kartu `#fcfcfb`, garis `#e4e2da`, dan teks `#1f2023` (selaras di preset `vintage`/`monokrom`/`ceria`/`warna` dan `wms-liquid-glass-*`) agar tidak silau/terlalu kontras; menambahkan elevasi shadow tipis multi-layer (`--wms-shadow-topbar`, `--wms-shadow-sidebar` / `.wms-surface-sidebar`, `--wms-shadow-card`, `--wms-shadow-popover`) untuk mengurangi kesan kaku; serta mengunci `@media print` tetap `#ffffff`/`#000000` murni tanpa bayangan.
  - **Sinkronisasi Preset di `SettingsModal.tsx`**: Mengganti `presetMap` lama yang sempat terbalik (`modern: rose`, `warna: indigo`) agar mengacu langsung ke `THEME_PRESETS` & `inferThemePreset` seperti `ThemePickerModal.tsx`.

## v4.17.0 — 27 Desember 2026
- **Upgrade Modul Analisa & Balancing Stok: Dual-Warehouse (`WH 1 Online` + `WH 2 Buffer`), Prioritas Supply WH 2, Tarik Slow/Dead ke WH 2 & Integrasi Produk Dispatched (OTW) (`src/utils/balancingAnalyticsEngine.ts`, `src/components/analytics/BalancingAnalyticsView.tsx`, `src/components/analytics/DispatchedInventoryTab.tsx`, `src/components/analytics/BalancingSkuBasisModal.tsx`, `src/components/analytics/DistributionAnalyticsTab.tsx`, `src/components/dashboard/DashboardExtraWidgets.tsx`, `tools/recompute_analytics_supabase_c.cjs`, `.agents/skills/wms-balancing-analytics-guardrails/SKILL.md`, `.agents/skills/wms-retail-supply-analytics/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Topologi Dual-Warehouse DealPOS**: Menetapkan `Marketplace` sebagai **WH 1 · Stok Online (fast-moving)** dan `Warehouse` sebagai **WH 2 · Stok Buffer utama** dengan tetap menjaga nama kanonik DealPOS (`Warehouse`, `Marketplace`, nama Store) pada data & ekspor CSV.
  - **Mesin Balancing 4-Pass Anti-Roundtrip**: Pass 1 **Replenish WH 1** (`#1 WH 2 Buffer` proporsional saat ketat → `#2 Fallback Store Fisik`), Pass 2 **Supply Store** (`#1 WH 2 Buffer` → `#2 Fallback Surplus WH 1` hanya bila WH 1 tidak di-replenish), Pass 3 **Mutasi Antar Toko** (sisa kebutuhan), Pass 4 **Tarik Slow/Dead ke WH 2 Buffer** (dari Store Fisik & WH 1 lambat `>= 60 hr`). Terverifikasi `supplyOverlap=0`, `pullOverlap=0`.
  - **Dispatched (OTW) Aktif `<= 21 hr` + Ghost-Dispatched Guard + Stok Efektif**: Menyaring baris `Dispatched` yang sudah berpasangan `Received` (`trNum` / multiset `(src,dest,sku,qty)`), menaikkan jendela aktif dari 7 ke 21 hari (`22–30 hr` audit cek terima DealPOS), menghitung **`Stok Efektif = Stok Fisik + OTW`** untuk `net_need`/WOC/stockout (donor tetap ketat memakai stok fisik), serta menambah sub-tab baru **`Dispatched (OTW)`** (`DispatchedInventoryTab`) lengkap dengan ringkasan per tujuan klik-untuk-filter, daftar produk 2-mode (Tabel/Kartu/Mobile), & export CSV.
  - **UI Dual-Hub & 11 Sub-Tab (`core` 144,1 KB < 180 KB)**: Strip freshness Dual-Hub (`WH 2 Buffer` · `WH 1 Online` · badge `OTW Aktif`), grid KPI 5-kolom Qty-Only, tab **`Supply Store`**, **`Replenish WH 1`**, **`Tarik ke WH 2`**, **`Dispatched (OTW)`**, modal **`BalancingSkuBasisModal`** berblok Dual-Warehouse (`Fisik / OTW / Efektif`), serta update **`DistributionAnalyticsTab`** & **`BalancingStockMiniWidget`**.

## v4.16.0 — 27 Desember 2026
- **Mode Layar Penuh Utuh SOP & Alur Kerja, SOP Step-by-Step QC Fashion Wanita (`SOP-QC-01`), Aset Gambar & Animasi Fashion/Kerusakan/Bahan, serta Antrean Pending Plan Role Akses Multi-Gedung & Peminjaman KPI HR (`src/components/sop/*`, `src/data/defaultSopWorkflows.ts`, `src/data/qcFashionReferenceData.ts`, `src/services/sopWorkflowService.ts`, `src/index.css`, `public/sop/fashion/*.jpg`, `docs/sop/REFERENSI_DATA_QC_FASHION_WANITA.md`, `docs/plans/PRD_PLAN_ROLE_AKSES_PIC_MULTI_GEDUNG_PEMINJAMAN_KPI_HR.md`, `docs/PENDING_PLANS.md`)**:
  - **Whole-Workspace Full Screen (`SopWorkflowView` & `SopFlowchartCanvas`)**: Tombol **`Layar Penuh` / `Keluar Penuh`** aktif lintas semua mode (`Flowchart`, `Daftar Langkah`, dan `Dokumen SOP`) memakai `document.documentElement.requestFullscreen()` + fallback `fixed inset-0 z-[90]` agar portal (`ResponsiveMenuPopover`, toast, & modal `z-[110..115]`) tetap tampil di atas layar penuh tanpa konflik *nested fullscreen*.
  - **SOP Step-by-Step QC Fashion Wanita (`SOP-QC-01` / `wf-qc-fashion-wanita`)**: Menambahkan modul SOP 10 langkah lengkap (`QC-01` s/d `QC-10`: meja & lampu putih, cek 10 kategori wanita & kelengkapan Set, inspeksi 7 titik luar-dalam, penanganan 6 jenis bahan khusus, klasifikasi AQL & 4 keranjang sortir, tempel stiker `QC PASS` di hangtag/polybag, jalur Biru `CC`, jalur Ungu `PMK`, jalur Merah `DF`, rekap 100% & 5R) dengan **auto-merge aman** (`mergeMissingBuiltInDefaults` di `sopWorkflowService.ts` agar modul baru muncul walau cloud sudah di-seed tanpa menimpa editan user/arsip).
  - **Aset Visual, Animasi SVG & Modal Panduan QC Fashion (`SopQcFashionGuideModal`, `SopFieldIllustrations`, `qcFashionReferenceData.ts`, `public/sop/fashion/*.jpg`)**: Menambahkan 4 poster ilustrasi fashion wanita (`qc-women-categories.jpg`, `qc-defect-examples.jpg`, `qc-fabric-care.jpg`, `qc-pass-sorting.jpg`), memperkaya siluet busana wanita pada animasi eksisting, menambahkan **10 preset animasi SVG baru** (inspeksi 7 titik, 10 kategori, stiker `QC PASS`, 4 keranjang sortir, noda/CC, jahitan/PMK, bolong/belang/DF, knit lipat datar, denim crocking test, Imlek/brokat/linen steamer) + CSS `.sop-anim-stamp`/`.sop-anim-steam` patuh `prefers-reduced-motion`, galeri aset siap pakai di tab `Animasi / Foto` Inspector, serta referensi lengkap `docs/sop/REFERENSI_DATA_QC_FASHION_WANITA.md`.
  - **Pending Plan #10 (`⏳ PENDING REVIEW`)**: Menambahkan `PRD_PLAN_ROLE_AKSES_PIC_MULTI_GEDUNG_PEMINJAMAN_KPI_HR.md` ke `docs/PENDING_PLANS.md` (draft matriks Role Akses & PIC Head Office / WH 1 / WH 2, mode Peminjaman `Display Permanen` pakai trigger eksisting `Display Live` vs `Deadline Penarikan` untuk Studio/Konten, serta rencana integrasi KPI Helper ke KPI HR cut-off `26–25`).

## v4.15.0 — 27 Desember 2026
- **Pergerakan Tren Pesanan Gabungan All Platform, Pisah Garis Per Platform & Filter 1-Klik Per Kanal (`src/services/orderAnalyticsService.ts`, `src/components/PesananSaya/OrderAnalyticsDashboardTab.tsx`, `.agents/skills/wms-order-analytics-playbook/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Engine `byChannel` & `computeChannelTrendSeries` (0 byte egress tambahan)**: Menambahkan `TrendChannelBucketMetrics` pada `TrendBucketPoint.byChannel` dalam single-pass `computeOrderAnalytics`, mengekstrak helper `attachPrevYearTrendComparison`, serta mengekspor `computeChannelTrendSeries` untuk menghasilkan bar tren, rata-rata bergerak 7 hari, slice batal, dan perbandingan YoY khusus 1 platform secara instan di memori. Sheet Excel **`Tren Periode`** juga kini menambahkan kolom pesanan per kanal aktif.
  - **UI Switcher Platform & `MultiChannelTrendChartSvg` (Anti-SLOP, TDZ-Safe)**: Menambahkan strip pemilih platform langsung di dalam kartu `Pergerakan Tren Pesanan`: **`Semua Platform`** (`Gabungan` default | **`Pisah Platform`** grafik multi-garis berdampingan dengan legenda klik-untuk-fokus) dan tombol 1-klik tiap platform (`Shopee`, `TikTok`, `Manual`, `Website`, `WooCommerce`, `Alter`, `IG Live`) lengkap dengan jumlah periode. `Detail Titik` kini menampilkan pecahan per platform (klik untuk fokus) saat mode `Semua Platform`, dan `Porsi: XX,X%` terhadap total gabungan saat melihat 1 platform. Mempertahankan `selectedTrendIdx` lintas pergantian platform serta memakai literal warna/label lokal agar kebal TDZ lintas chunk.

## v4.14.0 — 27 Desember 2026
- **Upgrade `Internal Request` Mengadopsi Penanganan Pesanan Manual / Alter / Marketplace + Integrasi Penuh Fase 2 (`src/services/internalRequestService.ts`, `src/components/PesananSaya/InternalRequestOrderViews.tsx`, `src/components/PesananSaya/InternalRequestProcessBatchModal.tsx`, `src/components/PesananSaya/InternalRequestReprintBatchModal.tsx`, `src/components/PesananSaya/InternalRequestPrintViews.tsx`, `src/components/PesananSaya/InternalRequestTab.tsx`, `src/services/universalFulfilmentScanService.ts`, `src/components/packing/UniversalHandoverWorkspace.tsx`, `src/services/unifiedOrdersService.ts`, `src/components/PesananSaya/AllOrdersUnifiedTab.tsx`, `src/utils/orderDeepLink.ts`)**:
  - **Tampilan 2-Mode Seragam (`InternalRequestOrderViews`)**: Tabel Desktop 11 kolom (`StickyTableScrollContainer`, strip warna kiri per grup kurir, badge `#daily_seq_no` + `batch_id`, baris multi-item `rowSpan` hingga 3 item + tombol expand, inline edit resi dengan `Enter` ke baris berikutnya, status dokumen `Pick ✓` / `A6 ✓` / `Packed ✓` / progres picking / `SJ DealPOS`, kolom live `Lokasi & Stok` + cabang Store khusus Admin, 1 CTA utama kontekstual + Action Sheet `···`), daftar ringkas Mobile bebas scroll samping, dan Card View.
  - **Mesin Batch Picking, Reprint & 3 Format Cetak (`InternalRequestProcessBatchModal`, `InternalRequestReprintBatchModal`, `InternalRequestPrintViews`)**: Pemisahan otomatis item jualan (`catalog` → `picking_list` + split `-BF` Blok F + Delta Update lokasi) vs non-jualan (`non_catalog` hanya di Ceklis A4 & Label A6); Cetak & Reprint Lembar Ceklis Admin A4, SJ Picking A4 ber-QR `#OUT`, serta **Label Thermal A6 100×150mm** ber-QR `IRQ-...` (isolasi `printSessionGuard`).
  - **Hambatan Picking, Tarik Store & 9 Sub-Tab Status**: Menambahkan sub-tab `Menunggu Pickup/Drop` (`ready_pickup`), banner `PickingObstaclesCompactBar` + modal `OnlinePickingObstaclesModal` (pindah paket kurang ke `on_hold` untuk konfirmasi Marketing), modal `OnlineStorePullModal`, filter Kurir/Resi/Stok/Sortir (Desktop inline + Mobile Bottom Sheet), serta `<PageInfoButton>` Anti-Slop.
  - **Integrasi Scan Packing, Serah Kurir Universal, `Semua Pesanan` & Deep-Link Chat**: `source_type: 'internal_request'` terintegrasi di `UniversalPackingWorkspace` (wajib scan SKU jualan, ceklis manual non-jualan, tahan otomatis jika ada revisi Marketing pending, pindah ke `ready_pickup`) & `UniversalHandoverWorkspace` (pindah ke `shipped`), tampil di tab gabungan **`Semua Pesanan`** (non-Store/non-Marketing), serta token `IRQ-...` / `REQ-...` dapat diklik langsung di Live Chat.
  - **Isolasi Role & Zero-Waste Egress**: Role `Marketing` tetap `0 byte egress` stok rak/picking (seluruh query stok, picking progress, dan hambatan di-gate keras oleh `canProcessInternalRequestWarehouse`), tanpa `productCatalog`/`shipments` mentah di dependency `useEffect`.

## v4.14.1 — 27 Desember 2026
- **Dukungan Multi-Select PIC (Multiple Choice + PIC Kustom) pada SOP & Alur Kerja (`src/data/defaultSopWorkflows.ts`, `src/components/sop/SopMultiPicPicker.tsx`, `src/components/sop/SopInspectorDrawer.tsx`, `src/components/sop/SopFlowchartCanvas.tsx`, `src/components/sop/SopStepTimelineView.tsx`, `src/components/sop/SopDocumentView.tsx`, `src/components/sop/SopWorkflowView.tsx`)**:
  - Menambahkan field kompatibel-mundur `pics?: string[]` dan helper `parseSopPics` / `formatSopPics` (tetap menyinkronkan string `pic` gabungan koma untuk kompatibilitas data lama, Markdown, & PDF tanpa migrasi SQL).
  - Membuat komponen **`SopMultiPicPicker`** berbasis portal `<ResponsiveMenuPopover>` (Popover viewport-safe di Desktop, Slide-Up Bottom Sheet di HP `< 640px`) dengan checklist multi-choice dan input **PIC kustom** inline.
  - Mengganti dropdown tunggal pada **Urutan Panduan SOP** dan **PIC Utama Area** dengan multi-select PIC; menyesuaikan badge PIC di Flowchart (`+N PIC` + tooltip lengkap), deretan badge di Daftar Langkah & mode View-Only, daftar poin vertikal di Dokumen Cetak A4, serta filter `Semua PIC` (mencakup PIC kustom).

## v4.13.1 — 27 Desember 2026
- **Perbesar Tampilan Awal Flowchart SOP, Mode Layar Penuh, Scroll Mouse Natural & Panah Anti-Tabrak Kartu (`src/components/sop/SopFlowchartCanvas.tsx`, `src/components/sop/SopWorkflowView.tsx`)**:
  - **Default Zoom Terbaca (`~82%–100%`)**: Mengganti `fitToScreen()` otomatis saat buka modul (sebelumnya menyusut ke `~44%`) dengan `initReadableView()` berbasis lebar layar, terjangkar rapi di atas-tengah agar kartu langsung besar dan terbaca jelas. Tombol **`Pas Layar`** tetap menampilkan seluruh diagram dengan padding lebih rapat.
  - **Floating Controls Overlay & Layar Penuh**: Menghapus bar header penuh di atas kanvas dan memindahkan kontrol ke pill melayang di pojok kanan atas (`+ Langkah`, `Rapikan`, **`Layar Penuh`** / `Esc`) dan kanan bawah (`−`, klik `%` untuk reset **`100%`**, `+`, `Pas Layar`), serta memadatkan tinggi area atas agar kanvas lebih lega (`lg:h-[calc(100vh-152px)]`).
  - **Scroll Mouse / Trackpad Natural**: Scroll biasa menggeser vertikal, `Shift + Scroll` / scroll horizontal menggeser ke samping, dan `Ctrl/Cmd + Scroll` melakukan zoom halus (`40%–160%`) via listener non-passive native.
  - **Smart Bottom Arc Panah Lompat-Kartu**: Panah horizontal yang melompati kartu di baris yang sama (seperti `INB-04B → INB-05` atau `INB-07 → INB-08`) kini melengkung rapi di bawah kartu perantara sehingga tidak memotong isi kartu.

## v4.13.0 — 27 Desember 2026
- **Integrasi Modul Baru `SOP & Alur Kerja` (Field Workflow & SOP Studio) dengan Kontrol Akses Ketat & Penyimpanan Supabase B Hemat Egress (`tools/sql/sop_workflow_supabase_b.sql`, `src/data/defaultSopWorkflows.ts`, `src/services/sopWorkflowService.ts`, `src/components/sop/*`, `src/services/permissions.ts`, `src/types.ts`, `src/components/SettingsModal.tsx`, `src/components/Sidebar.tsx`, `src/components/common/DesktopWorkspaceTabBar.tsx`, `src/utils/wmsNavigationSearch.ts`, `src/components/common/GlobalMenuSearchModal.tsx`, `src/index.css`, `src/App.tsx`)**:
  - **Kontrol Akses Ketat (`canEditSopWorkflow` / `canViewSopWorkflow`)**: Edit/tambah/hapus modul, langkah, koneksi, foto, & pengaturan akses dikunci eksklusif untuk akun **`warehouse`** (`isWarehouseAccountOnly`). Semua user lain (termasuk superadmin non-warehouse seperti `admin`/`chocoadm`, `karyawan`, `cs`, `store`) **strictly View-Only**. Akses lihat dibatasi hanya untuk akun `warehouse`, seluruh karyawan aktif (`account_type === 'employee'` selama `allow_all_employees !== false`), dan user non-karyawan yang **dipilih eksplisit di Pengaturan (`Akses SOP`)**; guard di `canAccessPage` dipasang **sebelum** `if (isSuperadmin(session))`.
  - **9 Template Default & 16 Ilustrasi SVG Animasi**: Port penuh 6 modul inti (`SOP-INB-01`, `SOP-DST-01`, `SOP-ORD-01`, `SOP-RTR-01`, `SOP-LND-01`, `SOP-RPR-01`) + 3 modul tambahan lapangan (`SOP-STR-01`, `SOP-INV-01`, `SOP-SUP-01`), lengkap dengan urutan panduan bernomor + PIC per urutan, zona fisik, SLA, alat/dokumen, titik risiko, dan panah cabang.
  - **3 Mode Tampilan Desktop & Mobile Native (Light/Dark Theme-Aware)**: `Flowchart` (default Desktop: pan/zoom, auto-layout, drag node khusus editor, highlight filter PIC), `Daftar Langkah` (default Mobile: timeline vertikal ramah HP + **ceklis kerja harian lokal `0 byte egress`** + loncat cabang), dan `Dokumen SOP` (siap cetak A4 `#printable-sop-workflow-doc` + **konfirmasi baca/paham karyawan**). Dilengkapi **Peta Lapangan**, **Pencarian Lintas Semua SOP (0-egress)**, **Mode Simulasi**, **Export Markdown/JSON**, **Riwayat Revisi**, dan **Status Baca Tim** (lazy on-demand khusus `warehouse`).
  - **Arsitektur Supabase B + Google Drive (Zero-Tolerance Egress)**: Tabel terpisah `wms_sop_workflows` (1 baris/modul), `wms_sop_settings` (terpisah dari `wms_settings` 392 KB), dan `wms_sop_acknowledgements` di Supabase B (fallback otomatis `wms_system_docs` `wms_sop_*_v1` dengan missing-table cache sesi anti-404). Watermark Gate ~150B + SWR 5 mnt + IndexedDB + incremental delta `updated_at=gte.<wm>`, **Explicit Save** (dirty-only), serta kompresi & upload foto langkah langsung ke **Google Drive (`SOP Workflow`)** tanpa base64 di database.

## v4.12.0 — 27 Desember 2026
- **Redesign Top Bar Desktop Anti-Slop, Upgrade Widget `Analisa Pesanan` (Pilih Periode + Komparasi Periode Lalu), & Perbaikan Bug Sync Google Calendar (`src/components/common/DesktopWorkspaceTabBar.tsx`, `src/components/common/NotificationHubModal.tsx`, `src/components/dashboard/DashboardExtraWidgets.tsx`, `src/services/googleCalendarService.ts`, `gas/Code.js`, `.agents/skills/wms-ui-ux-design-system/SKILL.md`)**:
  - **Top Bar Desktop Flat Architectural (`h-11`)**: Menghilangkan gaya "pill soup" (`TAB 4/4`, kapsul solid `bg-indigo-600`, titik hijau neon, pill dashed `+ Buka Tab`, & 3 tombol berwarna bersaing). Diganti strip tab rata-bawah beraksen garis `2px` (`after:bg-indigo-600`), close `×` halus saat hover, tombol `+` compact dengan counter polos, input command search `Cari... Ctrl K`, pemisah vertikal tipis, `NotificationHubButton variant="topbar"` (ikon lonceng ghost + badge pojok), serta tombol netral `AI` & `Panel Samping`. Warna raw hex navy (`#101726`/`#0b1120`) pada `DesktopWorkspaceTabBar` & `DesktopCompanionDrawer` diganti ke token `dark:bg-slate-900/950`.
  - **Widget `Analisa Pesanan` Pilih Periode & Komparasi (0-Egress Switching)**: Memperbaiki bug grafik datar/nol di akhir karena sebelumnya di-anchor ke `Date.now()` alih-alih `meta.reference_date` snapshot Supabase C. Menambahkan switcher periode **`7H` | `14H` | `30H` | `Bln Ini`** + toggle **`vs Lalu`** (default ON → `7H` langsung membandingkan Minggu Ini vs Minggu Lalu), disimpan per browser (`wms_dash_order_analytics_pref_v1`). Menampilkan KPI total, badge persentase naik/turun (`+`/`-`), tanggal acuan `Data s/d DD/MM`, grafik batang berpasangan (`Ini` vs `Lalu`) dengan tooltip lengkap, dan rincian kanal + delta `%`.
  - **Fix Sync Google Calendar (`NetworkError when attempting to fetch resource.`)**: Memperkuat `googleCalendarService.ts` dengan daftar kandidat endpoint GAS terfilter (`DEAD_GAS_IDS` + fallback akhir `DEFAULT_GDRIVE_GAS_URL`), `mode: 'cors'`, `credentials: 'omit'`, `redirect: 'follow'`, timeout `20s`, retry `1×` (backoff `700ms`), fallback **`GET`** untuk read-only `fetchGoogleCalendar` (mengatasi blokir `POST→302` lintas origin di Firefox ETP), rute `doGet` `?action=fetchGoogleCalendar` di `gas/Code.js`, serta pesan error ramah bahasa Indonesia (`formatGcalFriendlyError`).

## v4.11.0 — 26 Desember 2026
- **Dashboard Utama WMS Modular Widget (Pasang/Sembunyikan, Drag & Drop / Geser Urutan, Ubah Lebar & Tinggi, Anti-Slop, 0-Egress Opt-In) (`src/services/dashboardWidgetService.ts`, `src/components/dashboard/DashboardWidgetFrame.tsx`, `src/components/dashboard/DashboardWidgetGalleryModal.tsx`, `src/components/dashboard/DashboardExtraWidgets.tsx`, `src/components/DashboardView.tsx`)**:
  - **Engine Widget 12-Kolom Per Akun (`localStorage`, 0 byte egress)**: Pengguna dapat menekan **`Atur Widget`** untuk memasang/menyembunyikan widget lewat **Galeri Widget** (terkelompok & terfilter otomatis per izin role), menyeret urutan (**Drag & Drop** Desktop + tombol `▲ / ▼` HP), mengubah lebar (**`1/3` / `1/2` / `2/3` / `Penuh`** di Desktop; 1 kolom penuh di HP), mengubah tinggi (**`Ringkas` / `Standar` / `Luas`**), maupun **`Reset`** ke bawaan.
  - **Header Anti-Collision & Anti-Slop**: Merapikan header `DashboardView` dengan `flex-wrap`, `min-w-[240px] flex-1`, tanpa `shrink-0` pada grup tombol, serta memindahkan panduan widget ke **`<PageInfoButton>`**.
  - **16 Widget Tersedia (11 Blok Eksisting + 5 Widget Baru Lazy-Load Opt-In)**: Widget baru default tersembunyi (`0 byte` egress ekstra saat upgrade) — **`Pesanan Marketplace`**, **`Internal Request`**, **`Pusat Resolusi & Retur`**, **`Analisa Pesanan (7 Hari)`** (grafik SVG datar dari snapshot gzip **Supabase C**), dan **`Balancing Stok`** (100% Qty-Only dari snapshot **Supabase C**). Widget yang disembunyikan tidak di-mount dan tidak menarik data.

## v4.10.1 — 26 Desember 2026
- **Unifikasi Aturan Selesai Manual Shipment / Alter: Salah Satu Bukti Pengiriman (`No. Resi` ATAU `Jadwal Kirim Store`) (`src/utils/alterationUtils.ts`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/RekapOrderViews.tsx`, `src/services/gasManualShipment.ts`)**:
  - **Root Cause**: Pada pesanan tujuan Store berjasa kirim ekspedisi (mis. `JNE Regular`) yang kemudian berubah dikirim via armada internal/GoSend dengan mengisi `Jadwal Store`, `isOrderSelesai` & tombol kanan (`Input Resi`) hanya memeriksa `no_resi`, sedangkan kolom tengah hanya memeriksa `isKirimKeStore` sehingga muncul ganda **`Jadwal Store` + tombol `Input Resi`**.
  - **Fix**: Menambahkan single source of truth `isOrderDeliveryFulfilled(order)` di `alterationUtils.ts` (`true` jika `no_resi` **atau** `tgl_jadwal_kirim_store` terisi; atau `!orderNeedsResi && status in ['dikirim','selesai']`), lalu menerapkannya di seluruh 5 titik (`ManualShipmentTab.isOrderSelesai`, `gasManualShipment` `parseManualShipmentRow`/`editManualShipment`/`updateOrderPrintStatus`/`updateAlterationFlowStage`/`commitManualBatchPicking`), serta menyelaraskan tampilan kolom tengah & tombol utama di `RekapOrderViews.tsx`.

## v4.10.0 — 26 Desember 2026
- **Upgrade `Internal Request`: `PhysicalScanInput`, Sistem `Draft`, Excel Penerima Non-SKU, Jasa Kirim Manual, Tab Standar (`Dalam Pengiriman`) & Workflow 2-Arah (`src/components/PhysicalScanInput.tsx`, `src/services/internalRequestService.ts`, `src/utils/internalRequestExcel.ts`, `src/components/PesananSaya/InternalRequestCreateModal.tsx`, `src/components/PesananSaya/InternalRequestModals.tsx`, `src/components/PesananSaya/InternalRequestTab.tsx`)**:
  - **Fix Pencarian Produk Macet**: Mengganti pencarian manual (sebelumnya salah key `nama`/`kategori` pada `rankProductPartialMatches` yang mengharapkan `name`/`category`) dengan **`PhysicalScanInput`** (`autoFocus={false}` opsional agar tidak mencuri fokus di modal) — terbukti bekerja di `ManualShipmentTab` & `PeminjamanView` lengkap dengan live fallback & scan barcode.
  - **Sistem `Draft` Kolaboratif Sebelum Kirim ke Warehouse**: Menambahkan status `draft` (dipisah total dari tab `Semua` / antrean Warehouse), **`Simpan Draft`** (bisa 0 item setelah impor Excel), **`Terapkan Produk Massal`** (`InternalRequestBulkApplyItemModal`), **1-klik ganti size varian** (`findSameModelSizeVariants`), **`+ Tambah Penerima`** ke kampanye `REQ-...` yang sama, submit parsial **`Kirim ke Warehouse`**, & **`Hapus Draft`**.
  - **Impor Excel Fokus Data Penerima & Non-Jualan (Tanpa Wajib SKU)**: Template baru tanpa kolom SKU wajib & tanpa `Kemungkinan barang kembali`; deteksi otomatis **No. HP duplikat** antar penerima; produk jualan dilengkapi di Draft WMS.
  - **Jasa Kirim Manual & Hapus `Kemungkinan Barang Kembali`**: Menambahkan opsi **`Lainnya (Isi Manual)`** (`CUSTOM_COURIER_OPTION`), kolom **`Nama Pengirim (Opsional)`** & **`Catatan Paket / Kartu Ucapan`**, serta menghapus checkbox `Kemungkinan barang kembali` dari form & Excel.
  - **Tab Standar Pesanan WMS & Alur 2-Arah Stok Kosong**: Menyeragamkan sub-tab menjadi `Draft` | `Semua` | `Siap Diproses` | `Sedang Diproses` | `Dalam Pengiriman` | `Selesai` | `Retur / Kembali` | `Batal` (menghapus `Baru / Cek Stok` & mengganti `Menunggu Pickup/Resi` → `Dalam Pengiriman`), badge urgensi **`Target Kirim`** (`Lewat Target` / `Target Hari Ini` / `Target Besok`), serta aksi **`Stok Kosong · Minta Ganti ke Marketing`** (`on_hold` → `Simpan & Kirim Ulang ke Warehouse`).

## v4.9.1 — 26 Desember 2026
- **Hotfix Crash Blank Screen Produksi (TDZ Circular Chunk `wms-store-chat` vs `wms-services`) & Memori Crash Permanen (`src/components/PesananSaya/InternalRequestTab.tsx`, `GEMINI.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Root Cause**: Pada `v4.9.0`, `InternalRequestTab.tsx` mendeklarasikan `const CATEGORY_MAP = new Map(INTERNAL_REQUEST_CATEGORIES.map(...))` di *module top-level*. Karena `manualChunks` (`vite.config.ts`) memiliki siklus impor `index -> vendor-core -> wms-services -> wms-ops-core -> wms-store-chat -> wms-services`, chunk **`wms-store-chat` dieksekusi lebih dulu sebelum `wms-services`**, sehingga membaca `INTERNAL_REQUEST_CATEGORIES` (`o0`) di luar fungsi memicu *Temporal Dead Zone* (`ReferenceError: Cannot access 'o0' before initialization`) dan membuat web blank putih sebelum React mount — meski `tsc --noEmit` & `vite build` lulus 100%.
  - **Fix**: Memindahkan `CATEGORY_MAP` ke dalam komponen `InternalRequestTab` menggunakan `useMemo(() => new Map(INTERNAL_REQUEST_CATEGORIES.map(...)), [])`.
  - **Memori Permanen Anti-Ulang**: Menambahkan aturan **Larangan Mutlak Top-Level Cross-Chunk TDZ** di `GEMINI.md` §3 dan `docs/memory/WMS_FEATURE_REGISTRY.md` agar tidak ada lagi evaluasi konstanta impor lintas-chunk di level atas modul komponen.

## v4.9.0 — 26 Desember 2026
- **Fase 1 Tab `Internal Request` (Endorsement / Affiliate / KOL / Hamper / KOL Event) di `Pesanan Saya` berbasis Supabase B & Role Baru `Marketing` (`tools/sql/internal_request_supabase_b.sql`, `src/types.ts`, `src/services/permissions.ts`, `src/services/internalRequestService.ts`, `src/utils/internalRequestExcel.ts`, `src/components/PesananSaya/InternalRequestCreateModal.tsx`, `src/components/PesananSaya/InternalRequestModals.tsx`, `src/components/PesananSaya/InternalRequestTab.tsx`, `src/components/PesananSaya/PesananSayaView.tsx`, `docs/plans/PRD_PLAN_PERMINTAAN_PENGIRIMAN_DAN_KURIR_INTERNAL.md`)**:
  - **Arsitektur & Penyimpanan Supabase B**: Menempatkan tabel `public.internal_shipping_requests` (`REQ-YYMMDD-XXX`) dan `public.internal_request_shipments` (`IRQ-YYMMDD-XXXX`) di **Supabase B (`vxongwtxmhjixhzeoidp.supabase.co`)** untuk menjaga kuota egress Supabase A, dilengkapi fallback otomatis ke `wms_system_docs` (`wms_internal_requests_v1` / `wms_internal_request_shipments_v1`) apabila DDL SQL belum dijalankan, plus Watermark Gate `~150B`, SWR 60s, & cache IndexedDB.
  - **Role `Marketing` & Isolasi Ketat (`0 byte egress` stok)**: Menambahkan role `Marketing`, izin `tab_ops_pesanan_internal_request` & `action_ops_internal_request_process`, serta helper `canAccessInternalRequestTab`, `canProcessInternalRequestWarehouse`, & `isMarketingOnlySession`. User `Marketing` kolaboratif 1 divisi, hanya melihat tab **`Internal Request`** di `Pesanan Saya`, bebas memilih Master Produk **tanpa indikator angka stok**, dan terkunci edit mandirinya setelah paket diproses gudang (dialihkan ke tombol **`Ajukan Perubahan / Batal`**).
  - **Input Massal Ganda & Produk Campuran**: Form **Multi-Penerima** (tombol *Salin Produk #1*, pencarian Master Produk verbatim, & item Non-Jualan/Freegift teks bebas + foto opsional Google Drive) serta **Upload Excel Template (`.xlsx`)** dengan pengelompokan otomatis per penerima & validasi ketat SKU Master Produk.
  - **Operasional Admin/Warehouse & Notif Retur**: Cek stok live ATP & stok cabang Store **khusus on-demand Admin/Warehouse**, input **No. SJ Mutasi DealPOS (`Warehouse/Marketplace → Endorsement`)** 2 mode (**Batch Gabungan** dengan tabel rekap total SKU + Copy/CSV & **Terpisah per Item**), update resi/status manual, serta fitur **`Tandai Akan Diretur / Dikembalikan`** (notif untuk Admin/Warehouse + konfirmasi terima gudang & opsi 1-klik buat paket pengganti `IRQ-...-T1`).

## v4.8.0 — 26 Desember 2026
- **Sinkronisasi Penuh Prioritas Picking Multi-Gedung di Semua 4 Jalur, Katalog & Live Event Reactivity (`src/services/rackCapacityService.ts`, `src/utils/pickingAllocationEngine.ts`, `src/components/PesananSaya/DistribusiPickingModal.tsx`, `src/components/FulfillmentRefillModal.tsx`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/services/gasManualShipment.ts`, `src/components/PeminjamanView.tsx`, `src/components/peminjaman/LiveDisplayTab.tsx`, `src/components/peminjaman/StudioMixMatchTab.tsx`, `src/components/PickingTasksView.tsx`, `src/services/localDb.ts`, `src/services/supabase.ts`, `src/components/inventory/InventoryAreaLocationSetupTab.tsx`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`)**:
  - **Root Cause**: 8 titik lintas modul masih memakai pengurutan lama `getPickingPriority || qty desc` (mengabaikan urutan **Gedung per jalur** di tab `Prioritas Picking`, seperti `Surat Jalan Store: #1 Warehouse 2 → #2 Warehouse 1`), `getDefaultWarehouseIdForZone` memetakan `Warehouse 2` ke `gudang_1`, dan modal/view keep-alive belum mendengarkan event `wms_rack_capacity_config_updated`.
  - **Fix**: Menambahkan `sortLocationsWithChannelPrimaryFirst` (`pickingAllocationEngine.ts`) untuk cache katalog (`localDb.ts`, `supabase.ts` tanpa menghapus stok gedung nonaktif), memperbaiki `getDefaultWarehouseIdForZone` untuk `Warehouse 2 → gudang_3_wh_new`, mengalihkan seluruh 4 jalur (`DistribusiPickingModal`, `FulfillmentRefillModal`, `ManualShipmentTab`, `gasManualShipment`, `PeminjamanView`, `LiveDisplayTab`, `StudioMixMatchTab`, `PickingTasksView`) ke `sortLocationsByChannelStrategy`, menambahkan listener `wms_rack_capacity_config_updated` agar perubahan langsung berlaku, serta menambahkan banner penjelasan **hierarki 2-lapis (`Urutan Gedung → P1–P4`)** di tab `Area` & indikator sinkronisasi di tab `Prioritas Picking`.

## v4.7.2 — 26 Desember 2026
- **Fix Cetak SJ A4 & Tugas Picking Wajib Patuh ke `source_area` (`WH 1` / `WH 2` / `Rak WH 2`) (`src/services/stockReservationService.ts`, `src/services/supabase.ts`, `src/components/PesananSaya/DistribusiPickingModal.tsx`)**:
  - **Root Cause**: Pratinjau `DistribusiPickingModal` sudah benar memfilter lokasi berdasarkan `source_area = 'WH_2'`, namun saat klik **Cetak Kertas (A4)** atau **Kirim ke Tugas Picking App**, `ensurePickingInvoiceForSjSupabase` dan `createPickingSuratJalanSupabase` dipanggil **tanpa meneruskan `d.source_area`**. Akibatnya `buildCandidateLocationsForPickingItems` menyusun kandidat lintas gedung mulai dari rak WH 1 (`A003`, `A007`, `B002`, `B006`...) dan RPC/fallback mengunci rak WH 1 ke Surat Jalan WH 2.
  - **Fix**: Menambahkan helper `isSpecificPickingSourceArea` & `matchesPickingSourceArea` di `stockReservationService.ts`, memfilter kandidat stok, `explicitParts`, dan fallback reroute/katalog di `buildCandidateLocationsForPickingItems`, `resolveLocationsWithLevel1ReservationFallback`, `createPickingSuratJalanSupabase`, dan `ensurePickingInvoiceForSjSupabase` saat `options?.sourceArea` spesifik (`WH_1`, `WH_2`, `Warehouse`, `Warehouse 2`, `Kolian`, `Blok F`, dll.), serta meneruskan `{ sourceArea: d.source_area }` (dan `'-'` untuk item kosong) dari `DistribusiPickingModal`.

## v4.7.1 — 26 Desember 2026
- **Tambah Filter Sumber Picking `WH 1`, `WH 2`, & `Rak WH 2 (F–I)` di Keranjang Order Picking (`src/components/inventory/InventoryPickingCartDrawer.tsx`, `src/components/InventoryView.tsx`, `src/components/PesananSaya/DistribusiPickingModal.tsx`)**:
  - Menambahkan filter tingkat gedung **`WH 1`** (`gudang_1`: Rak A–E, Aksesoris & Transit) dan **`WH 2`** (`gudang_3_wh_new`: Rak F–I & Kolian) serta filter area rak eksplisit **`Rak WH 1 (A–E)`** (`Warehouse`) dan **`Rak WH 2 (F–I)`** (`Warehouse 2`) ke bar **`AREA SUMBER PICKING`** menggunakan `loadLocalRackCapacityConfig` & `resolveWarehouseIdForLocation` (**0 byte egress**, 1x baca config di luar loop `useMemo`).
  - Memperbaiki inisialisasi hitungan badge `OnProgress` yang sebelumnya terlewat di `areaSkuCounts`, menambahkan normalisasi area `'Warehouse 2'` (`wh 2`/`wh2`), serta menyelaraskan pencocokan `source_area` (`WH_1`, `WH_2`, `Warehouse`, `Warehouse 2`) dan label badge di `InventoryView` & `DistribusiPickingModal`.

## v4.7.0 — 26 Desember 2026
- **Tampilan Tabel Otomatis & Salin 1-Klik (Excel/Sheets & WA) di Live Chat (`src/utils/chatMessageTableParser.ts`, `src/components/LiveChat/LiveChatWorkspace.tsx`, `.agents/skills/wms-live-chat-guardrails/SKILL.md`)**:
  - Menambahkan parser client-side `parseChatMessageBlocks` (**0 byte egress**) yang otomatis merender daftar produk operasional terstruktur (Selisih Cek SJ 2-baris maupun legacy 1-baris, Request Barcode, Manual Shipment, SPK Alterasi, Request Produk, Inter-Store) serta tabel Markdown (`| ... |`) & Excel TSV di dalam bubble Live Chat sebagai **kartu tabel rapi kontras tinggi** (`No | SKU | Nama Produk | Size | SJ/Fisik/Selisih` atau `Qty/Sumber/Layanan`).
  - Setiap kartu tabel dilengkapi tombol 1-klik **`Salin Tabel`** (TSV siap tempel langsung ke Excel / Google Sheets) dan **`Salin WA`** (teks rapi siap kirim ke WhatsApp), serta tombol **`Salin`** di footer setiap pesan. Pesan percakapan biasa tetap tampil sebagai teks normal.

## v4.6.2 — 26 Desember 2026
- **Fix Prioritas Lokasi Picking Pesanan: Utamakan Gedung (`Warehouse 1 → Warehouse 2 → Head Office`) Dibanding Qty Terbanyak (`src/services/onlineFulfilmentService.ts`, `src/services/pickingZoneAndAuditService.ts`, `src/services/gasManualShipment.ts`, `src/services/igLiveService.ts`, `src/services/stockReservationService.ts`, `src/services/supabase.ts`, `src/App.tsx`)**:
  - **Root Cause**: Rak `Warehouse` (WH 1, mis. `C008: 9 pcs`) dan `Warehouse 2` (mis. `F045: 11 pcs`) sama-sama memiliki `getPickingPriority === 1`. Enam helper pembangun `primaryLokasi` masih memakai komparator lama `a.priority - b.priority || b.qty - a.qty` sehingga `F045` (`11 pcs`, WH 2) mengalahkan `C008` (`9 pcs`, WH 1) pada tampilan pesanan online, Checklist A4, `online_orders.items[].lokasi`, dan fallback picking lanjutan.
  - **Fix**: Mengalihkan seluruh 6 helper tersebut + `deltaSyncLiveStockForSkus` (`channelId` opsional, infer `'manual_retur'` untuk `channelKey === 'manual'`) & `pickPrimaryFreshWarehouseLocation` (`inferPickingChannelFromCode`) agar konsisten memakai **`sortLocationsByChannelStrategy`** (Building Rank aktif per kanal → Area Priority → `rackSortOrder`). Untuk patch cache global `productCatalog` (`supabase.ts`, `App.tsx`), sisa lokasi gudang valid tetap dipertahankan di urutan belakang agar tidak ada stok hilang di `InventoryView`. Ditambahkan pula fallback bawaan `Warehouse 2` (`F/G/H/I`, priority `1`) pada `getAreaFromLokasi` & `getPickingPriority` di `src/services/supabase.ts`.

## v4.6.1 — 25 Desember 2026
- **Navigasi 1-Klik Order ID di Live Chat, Perapihan Format Pesan Manual/Alter/Barcode, Fix Stiker `PEMBATAS OUTLET` Anti-Terpotong, & Fix PDF BBK 1 Halaman Utuh (`src/utils/orderDeepLink.ts`, `src/components/LiveChat/LiveChatWorkspace.tsx`, `src/services/orderChatNotificationService.ts`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/StoreServices/*`, `src/utils/thermalBarcodeEngine.ts`, `src/services/hrBbkService.ts`)**:
  - **1-Klik Order ID / Tiket di Live Chat (`orderDeepLink.ts`, `LiveChatWorkspace.tsx`)**: badge `ORDER:` / `SJ:` / `SKU:`, kartu `order_context`, serta nomor pesanan/tiket di dalam teks pesan (`BRC-`, `RQS-`, `BUY-`, `RTR-`, `#MS...`, `#AR-...`, `#ALT-...`) kini dapat diklik untuk langsung membuka halaman, sub-tab (`Layanan Store -> Request Barcode / Request Produk / Buying Staff / Cek SJ`, `Rekap Pesanan`, `Retur Barang`, atau `Semua Pesanan`), dan memfilter nomor pesanan tersebut secara otomatis (sekaligus menutup drawer chat mengambang).
  - **Perapihan Format Teks Pesan Otomatis Live Chat (Barcode, Layanan Store, Manual Shipment & SPK Alterasi)**: merombak susunan seluruh template pesan otomatis menjadi blok informasi terstruktur + daftar produk 2 baris (`Nama Produk — Size × Qty` & `SKU · Sumber/Layanan`), merender `*teks tebal*` langsung sebagai bold bersih tanpa tanda bintang mentah, menghapus garis pemisah panjang yang patah di layar kecil, mengubah label teknis `Fulfillment: Marketplace` menjadi `Sumber: Gudang Pusat`, serta membersihkan bocoran tag sintetis `[ALTER & REPAIR - ...]` pada baris `Catatan`.
  - **Stiker Thermal `★ PEMBATAS OUTLET ★` Anti-Terpotong (`thermalBarcodeEngine.ts`, `StoreBarcodeRequestSection.tsx`)**: memisahkan nama Store (`outletName` auto-fit `6.4pt–9.0pt`) dan kode tiket (`dividerSubtitle`, mis. `BRC-261225-549`) ke baris tersendiri agar nomor tiket maupun nama Store tidak lagi terpotong `...` pada label `50×20mm`.
  - **PDF Bukti Bank Keluar (BBK) Muat Utuh 1 Halaman A4 Landscape (`hrBbkService.ts`)**: mengatur skala ritme vertikal header, metadata, tabel (`fontSize` & `cellPadding` adaptif), keterangan tambahan, dan blok 4 tanda tangan secara proporsional terhadap jumlah baris karyawan (`1–24` baris) sehingga halaman BBK tidak lagi terpotong memisahkan blok keterangan & tanda tangan ke halaman ke-2 kosong.

## v4.6.0 — 25 Desember 2026
- **Modul Kasbon Karyawan End-to-End (Cicilan & Potong Full Otomatis ke Kalkulasi Gaji, Slip & BBK) (`src/services/hrKasbonService.ts`, `src/components/hr/HrKasbonTab.tsx`, `src/utils/hrPayrollUtils.ts`, `src/components/hr/HrRekapView.tsx`)**:
  - Menambahkan tab **`Kasbon`** di dalam menu **`Karyawan, Rekap & Gaji`** (khusus role berizin `action_hr_view_salary` / Superadmin, tersimpan di `wms_system_docs` `hr_karyawan_kasbon_v1` tanpa migrasi SQL).
  - Mendukung 2 skema pemotongan: **Potong Full (1x)** pada periode gaji tertentu, atau **Cicil Bertahap (2–24 periode)** dengan pembagian otomatis dan jadwal/nominal per periode yang bisa diedit manual.
  - Terintegrasi otomatis ke **`Kalkulasi Gaji`** (`calculateMonthlyPayroll` + checkbox `Potong Saldo Kasbon` aktif default), **Slip Gaji**, dan **`Deduction` / total transfer BBK Finance**, serta otomatis menandai cicilan periode berjalan sebagai **`Terpotong Gaji`** saat HR klik **`Publish Slip Gaji`** (plus opsi **`Lunasi Tunai`** / **`Bayar Tunai`** bila karyawan melunasi di luar potong gaji).

## v4.5.2 — 25 Desember 2026
- **Format Lengkap 3 Halaman Pengajuan Gaji Finance: BBK + Surat Pengajuan & Perhitungan Gaji per Divisi + Rincian Lembur (`src/services/hrBbkService.ts`, `src/components/hr/HrBbkExportModal.tsx`, `src/components/hr/HrRekapView.tsx`)**:
  - **Halaman 1 (A4 Landscape — BBK)**: format nomor rekening menampilkan nama pemilik bila berbeda (`5540483941 (Effendy)`).
  - **Halaman 2+ (A4 Portrait — Surat Pengajuan & Perhitungan Gaji per Divisi)**: header surat (`Tanggal`, `Perihal`, `Dengan Hormat, ...`), kotak berbingkai hitam berisi badge `Bulan` + tabel 12 kolom (`Nama | Reg. Hadir | Tidak Hadir | Libur | Sabtu Hadir | Lembur (jam) | Biaya Lembur | Total Lembur | Potong Tidak hadir | Deduction | Gaji | Total Diterima`) dikelompokkan otomatis per divisi dengan `SUB TOTAL` & `TOTAL PEMBAYARAN`.
  - **Rincian Lembur & Penutup (Halaman 2–3)**: daftar lembur disetujui (`>= 20 menit`) dikelompokkan rapi per karyawan (`Nama | Tanggal | JamMulai | JamSelesai | Keterangan | Durasi`), ditutup paragraf pengajuan resmi & blok TTD `Warehouse / Pemohon / Tanggal`. Excel juga menghasilkan 3 sheet (`BBK`, `Perhitungan Gaji`, `Rincian Lembur`).

## v4.5.1 — 25 Desember 2026
- **Pintasan `Riwayat & Naik Gaji` di Form Edit Karyawan (`src/components/hr/KaryawanView.tsx`)**:
  - Menambahkan tombol pintasan **`Riwayat & Naik Gaji`** langsung di dalam kotak *Gaji, Lembur & Rekening Pembayaran* pada modal **Edit Data Karyawan**, sehingga HR dapat langsung melompat ke tab `Riwayat Gaji` tanpa harus kembali ke tombol Detail (ikon mata).

## v4.5.0 — 25 Desember 2026
- **Riwayat Gaji Permanen (Effective-Dated), Lampiran Form Pengajuan & Rincian BBK, serta Aturan Minimal Lembur 30 Menit (`src/services/hrSalaryHistoryService.ts`, `src/components/hr/KaryawanView.tsx`, `src/components/hr/HrRekapView.tsx`, `src/services/hrBbkService.ts`, `src/components/hr/HrBbkExportModal.tsx`, `src/utils/hrValidationUtils.ts`, `src/utils/hrExportUtils.ts`)**:
  - **Riwayat Gaji Permanen**: menambahkan tab **`Riwayat Gaji`** di Detail Karyawan (`KaryawanView`) untuk mencatat kenaikan/penyesuaian gaji bertanggal efektif (Kategori, Gaji Pokok, Tunjangan, Rate Lembur, Catatan, selisih `+/- Rp` & `%`), tersimpan di `wms_system_docs` (`hr_karyawan_salary_history_v1`, khusus role `canViewHrSalary`). Kalkulasi gaji (`HrRekapView`) otomatis membaca tarif gaji efektif periode (`effective_date <= endDate`, di tengah siklus hitung penuh) agar rekap bulan lalu tetap akurat.
  - **Form Pengajuan & Rincian Pembayaran Gaji di BBK**: PDF BBK kini otomatis menyertakan **Halaman 2+: FORM PENGAJUAN & RINCIAN PEMBAYARAN GAJI** (tabel lengkap Hari, Gaji Pokok, Tunjangan, Lembur, rincian Potongan, PPH, Gaji Bersih + Total & blok TTD), dan Excel BBK menyertakan Sheet ke-2 **`Rincian Pengajuan`** (dengan opsi centang di modal `HrBbkExportModal` serta pratinjau rincian `Pokok + Lbr − Pot` di setiap baris).
  - **Aturan Durasi Minimal Lembur**: menolak pengajuan/edit/ACC lembur di bawah **20 menit** (tidak dihitung lembur) dan mewajibkan durasi minimal **30 menit (0,5 jam)** di `validateLemburSubmission` (`hrValidationUtils.ts`) serta mengecualikan catatan `< 20 menit` dari total lembur di `hrExportUtils.ts`.

## v4.4.0 — 25 Desember 2026
- **Nomor Rekening Karyawan, Rekap Pengajuan Pembayaran Gaji (BBK Finance), Penyatuan Halaman HR & Kunci Cetak Slip Karyawan (`src/services/hrBbkService.ts`, `src/components/hr/HrBbkExportModal.tsx`, `src/components/hr/KaryawanView.tsx`, `src/components/hr/HrRekapView.tsx`, `src/components/hr/PresensiView.tsx`, `src/components/Sidebar.tsx`, `src/App.tsx`, `src/services/permissions.ts`)**:
  - **Nomor Rekening di Data Karyawan**: menambahkan field `Bank`, `No. Rekening`, dan `Atas Nama (Opsional)` pada form & detail `KaryawanView` (hanya tampil & tersimpan untuk role berizin `action_hr_view_salary` / Superadmin via `wms_system_docs` `hr_karyawan_bank_accounts_v1`, 0 migrasi SQL & 0 kebocoran ke direktori umum).
  - **Pengajuan Pembayaran Gaji — Bukti Bank Keluar (BBK)**: menambahkan tombol **`Pengajuan BBK`** di tab `Kalkulasi Gaji` (`HrRekapView`) lengkap dengan filter/checklist karyawan per divisi, edit nomor rekening inline langsung di tabel, input PPH/Subtotal/Tanggal/Jatuh Tempo/Keterangan 2 baris/Kop Alamat/opsional TTD Pemohon, serta export **PDF BBK** (format alami formulir Finance A4 Landscape tanpa AI slop) & **Excel BBK (.xlsx)**.
  - **Penyatuan 1 Halaman Presensi & Jadwal Roster**: menggabungkan `Presensi` & `Jadwal Roster Tim` ke 1 halaman (`PresensiView` + tab lazy `Jadwal Roster`) dan 1 menu sidebar **`Presensi & Jadwal Roster`** dengan tetap mematuhi pembatasan akses `menu_hr_presensi`, `menu_hr_roster`, dan `menu_hr_roster_manage`.
  - **Penyatuan 1 Halaman Data Karyawan & Rekap & Gaji**: menggabungkan `Data Karyawan` & `Rekap & Gaji` ke 1 halaman (`HrRekapView` + tab `Data Karyawan`) dan 1 menu sidebar **`Karyawan, Rekap & Gaji`** — akun yang hanya punya `menu_hr_karyawan` tetap hanya melihat Direktori Karyawan (0 byte egress payroll).
  - **Slip Gaji Tidak Bisa Dicetak oleh Karyawan**: menghapus tombol `Cetak Slip` di tab `Slip Gaji Saya` (`PresensiView.tsx`) serta menambahkan `print:hidden select-none` agar karyawan hanya dapat melihat slip gaji di aplikasi.

## v4.3.4 — 24 Desember 2026
- **Rapikan PDF Tagihan Kargo (Hapus Blok TTD, Default 1 Foto Penuh/Halaman & Pratinjau Putar Foto di Modal Export) (`src/services/kargoRekapService.ts`, `src/components/KargoRekapTab.tsx`)**:
  - Menghapus blok tanda tangan 3 kolom (`Diajukan Oleh / Diperiksa Oleh / Disetujui Oleh`) dari PDF Kargo.
  - Merapikan halaman Lampiran Foto SJ: default **`1 Foto / Halaman (Penuh & Rapi)`** agar setiap foto penuh proporsional tanpa ruang kosong jomplang, plus opsi **`2 Foto / Halaman (Hemat Kertas)`** dengan tata letak adaptif (otomatis susun atas–bawah untuk 2 foto landscape atau kiri–kanan untuk portrait).
  - Menambahkan pratinjau thumbnail seluruh foto SJ + tombol **`Kiri` / `Kanan` (90°)** langsung di dalam Modal Export PDF agar pengguna bisa meluruskan foto miring sebelum mengunduh PDF.

## v4.3.3 — 24 Desember 2026
- **Tempel Foto SJ Langsung di PDF Kargo & Modal Filter Export (`src/services/kargoRekapService.ts`, `src/components/KargoRekapTab.tsx`)**:
  - **Lampiran Foto SJ Langsung di PDF**: `exportKargoToPdf` kini menempelkan foto SJ Google Drive langsung ke halaman lampiran PDF (2 foto besar per halaman Landscape A4, deduplikasi foto yang sama, mengikuti sudut rotasi Lightbox, plus blok tanda tangan 3 kolom & nomor halaman `Halaman X dari Y`).
  - **Matikan Auto-Rotate Tebakan AI**: foto diunggah sesuai orientasi asli tanpa tebakan rotasi AI (mencegah salah putar), dan seluruh pengaturan rotasi dilakukan presisi lewat tombol **`Putar Kiri` / `Putar Kanan`** di Lightbox (tersimpan lokal & otomatis diterapkan ke PDF).
  - **Modal Filter Export Tagihan Kargo**: pengguna dapat memilih format (`PDF` / `Excel`), cakupan (`Filter Periode` / `Ikuti Filter Tabel` / `Baris Tercentang`), preset & rentang tanggal kirim, filter `Status Pembayaran` (`Semua` / `Belum Dibayar` / `Lunas`), filter `Toko / Store`, serta toggle **`Tempel Foto SJ langsung ke dalam PDF`** dengan live preview jumlah resi, total Rp, dan jumlah foto.

## v4.3.2 — 24 Desember 2026
- **Tombol Putar Kiri/Kanan & Zoom pada Lightbox Foto SJ Kargo + Auto-Rotate AI Vision (`src/components/KargoRekapTab.tsx`, `src/services/kargoRekapParser.ts`, `src/services/kargoRekapService.ts`)**:
  - Menambahkan tombol **`Putar Kiri` (90°)**, **`Putar Kanan` (90°)**, serta **`Zoom Out / 100% / Zoom In`** di header Lightbox Foto SJ Kargo; sudut rotasi per URL tersimpan lokal (`wms_kargo_photo_rotations_v1`) agar foto yang sudah pernah diputar langsung tampil tegak saat dibuka kembali (0 byte egress).
  - Menambahkan deteksi `rotation_deg` (`0 | 90 | 180 | 270`) pada AI Vision parser & rotasi otomatis di Canvas sebelum unggah ke Google Drive (`uploadKargoSjPhoto`) sehingga foto baru yang miring 90° langsung tersimpan tegak lurus.

## v4.3.1 — 24 Desember 2026
- **Deteksi Duplikat Real-Time Sebelum Simpan di Rekap Tagihan Kargo (`src/components/KargoRekapTab.tsx`)**:
  - Menambahkan penanda visual **`Baru`**, **`Sudah Ada (Lewati / Update)`** (dengan tooltip tgl kirim, nominal & status bayar lama), dan **`Ganda di Batch`** langsung di tabel pratinjau impor (lintas `SCM Kargo` & `MPS Kargo`, 0 byte egress tambahan).
  - Menambahkan toggle **`Lewati resi duplikat (hanya simpan baru)`** (aktif default agar tidak menimpa data lama dan tidak mengunggah ulang foto SJ ke Google Drive) serta tombol **`Hapus Duplikat dari Daftar`**.
  - Menambahkan peringatan duplikat real-time di bawah kolom `No. Resi / SPB` pada tab **Input Satuan**.

## v4.3.0 — 24 Desember 2026
- **Restrukturisasi Menu `Tagihan` (JNE Member | JNE Corporate | Kargo) & Modul Baru Rekap Tagihan Kargo (`SCM Kargo` | `MPS Kargo`) (`src/components/KargoRekapTab.tsx`, `src/services/kargoRekapService.ts`, `src/services/kargoRekapParser.ts`, `src/components/JneRekapView.tsx`, `src/components/Sidebar.tsx`, `src/components/common/DesktopWorkspaceTabBar.tsx`, `.agents/skills/wms-jne-rekap-guardrails/SKILL.md`)**:
  - **Restrukturisasi Navigasi**: mengubah label menu **`Rekap Tagihan JNE`** → **`Tagihan`** di Sidebar, `DesktopWorkspaceTabBar`, dan header `JneRekapView` (route/permission key `rekap_tagihan_jne` tetap terjaga tanpa breaking change), dengan 3 tab utama: **`JNE Member`** | **`JNE Corporate`** | **`Kargo`**.
  - **Sub-Tab Kargo (`SCM Kargo` | `MPS Kargo`)**: mendukung **SCM Kargo** (*Solusi Cargo Mandiri SPB*) dan **MPS Kargo** (*Metro Parcel Service e-waybill*) secara terpisah dengan ringkasan KPI (`Total Kiriman`, `Total Tagihan`, `Belum Dibayar`, `Sudah Dibayar`).
  - **Import Multi-Sumber (Foto SJ AI Vision / Excel / CSV + Input Satuan)**: pembacaan foto SJ/resi via `/api/ai` Gemini Vision (mendukung foto miring 90°/180°/270° dan **beberapa slip SPB dalam 1 foto**), drag-drop multi-file & `Ctrl+V`, tabel pratinjau yang dapat diedit sebelum simpan, anti-duplikat berdasarkan `(vendor, no_resi)`, serta **auto-upload Foto SJ terkompresi WebP ke Google Drive (`Tagihan Kargo SJ`)**.
  - **Kolom `Tanggal Dibayar` Inline & Lampiran `Foto SJ`**: tanggal bayar bisa diisi langsung per baris (otomatis ubah status `Belum Bayar` → `Lunas`) maupun massal untuk baris terpilih; setiap baris memiliki tombol preview lightbox **Foto SJ** & upload foto tambahan.
  - **Zero-Waste Egress & Export Finance**: data tersimpan per vendor di `wms_system_docs` (`wms_kargo_billing_scm_v1` / `wms_kargo_billing_mps_v1`) dengan watermark gate (~150B), SWR 60s, dedup in-flight, & cache IndexedDB; dilengkapi Export **Excel (`.xlsx`)** & **PDF** formal client-side (0 byte egress).

## v4.2.5 — 24 Desember 2026
- **Fix Salah Taut Resi Packing Lintas Pesanan & Koreksi 3 Data Supabase B (`src/services/universalFulfilmentScanService.ts`, `src/components/packing/UniversalPackingWorkspace.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - **Hapus Auto-Focus Pencuri Scan + Tombol Batal**: menghapus `linkOrderInputRef.current?.focus()` otomatis saat scan resi gagal ditemukan (menjaga fokus di `orderInputRef`) dan menambahkan tombol **`Batal`** pada form tautan resi.
  - **Validasi Kurir/Resi & Konfirmasi Eksplisit (`validateTrackingNoForOrder`)**: menolak tautan jika kode sama dengan `order_no`, berpola No. Pesanan Shopee/TikTok, atau bentrok prefix ekspedisi (Instant/Sameday vs JNE/J&T/SPX Reguler; JNE vs J&T/SPX; J&T vs JNE/SPX); menambahkan dialog konfirmasi menampilkan resi, no. pesanan, kurir, dan penerima sebelum `PATCH`.
  - **Fix Deteksi Duplikat (`findExistingPackingByCode`)**: memprioritaskan kecocokan exact `order_no`, dan melarang fallback `tracking_no` menganggap bukti packing milik nomor pesanan lain (non-`manual_packing`) sebagai duplikat. Banner duplikat kini juga mencantumkan `Order pada bukti` bila berbeda.
  - **Koreksi Data Supabase B (`universal_packing_records`)**: `PCK-261224-8446` (`261223MEH2GR0G`) → `3403269699982848370`, `PCK-261218-7787` (`2612187FDE1BCN`) → `3394738118630400370`, `PCK-261217-5190` (`2612163BP96U3X`) → `3393725420083712370`.

## v4.2.4 — 23 Desember 2026
- **Anti-Slop Audit Seluruh Halaman: Komponen `<PageInfoButton>` & Sembunyikan Deskripsi Alur Header (`src/components/common/PageInfoButton.tsx`, `.agents/skills/wms-antislop-copy/SKILL.md`, 24 modul view/tab)**:
  - Menambahkan komponen bersama **`PageInfoButton`** (ikon `Info` bulat rapi di samping judul `<h1>`/`<h2>`, popover portal viewport-safe `max-w-[min(360px,calc(100vw-24px))]`, tutup lewat klik luar / `Esc` / tombol `X`, 0 query egress).
  - Mengaudit & memindahkan deskripsi alur/panduan statis panjang dari bawah header ke dalam `<PageInfoButton>` di **24 file** lintas seluruh modul:
    - **Pesanan Saya / Pusat Resolusi / Pengiriman**: `RekapToolbar`, `AllOrdersUnifiedTab` (timestamp `Sinkron` tetap tampil inline), `DistribusiStoreTab`, `ManualShipmentTab`, `AlterationRepairTab`, `ReturBarangTab` (Form & Rekap), `PengirimanStoreTab`.
    - **Gudang / Packing / JNE / Perbaikan / SO / Katalog / Cetak / Agenda / CSV**: `JneRekapView`, `PackingView`, `StockOpnameView`, `PerbaikanView` (5 header/banner tab), `KatalogProdukView`, `CetakLabelView`, `CetakBarcodeProdukView`, `AgendaView`, `TrelloView`, `CsvDistribusiView`.
    - **Penerimaan Barang & HR**: `PenerimaanPaketTab`, `MutasiStoreTab`, `DocumentPhotoBatchScanTab`, `HrRekapView`, `KaryawanView`, `RosterShiftView`, `HrApprovalView`.
  - Mempertahankan informasi operasional dinamis (jumlah item/pesanan, status/waktu sinkron, badge periode, dan pesan error/akses).

## v4.2.3 — 23 Desember 2026
- **Tombol Copy No. Pesanan & Input Resi Satuan Inline di Manual/Alter Meniru Deskripsi JNE (`src/components/PesananSaya/RekapOrderViews.tsx`, `src/components/PesananSaya/ManualShipmentTab.tsx`)**:
  - **Tombol Copy No. Pesanan**: menambahkan ikon `Copy` → `Check` (`stopPropagation()`) tepat di samping `#no_pesanan` pada Tabel Desktop, Card View, dan Tabel Mobile Ringkas di modul Manual Shipment / Alterasi & Repair.
  - **Input Resi Satuan Inline**: mengekstrak helper bersama `saveSingleOrderResi` di `ManualShipmentTab.tsx` (update optimistik + auto-receive item store + notif live chat & email tanpa reload `loadOrders(true)` agar hemat egress). Di Tabel Desktop & Card View `RekapOrderViews.tsx`, tombol **`+ Isi Resi`** / klik resi / **`Ubah`** langsung membuka input inline di baris (pola sama seperti **Deskripsi JNE**: `Enter` simpan & otomatis lanjut ke pesanan berikutnya di Tabel Desktop, `Shift+Enter` simpan tanpa pindah, `Esc` batal, indikator `Menyimpan...` / `Tersimpan`).
  - **Tetap Terjaga**: **`BulkUpdateResiModal`** (Input Resi Massal) tetap di popup modal, dan `resiModalOrder` tetap tersedia sebagai fallback dari detail pesanan / action sheet / tabel mobile ringkas.

## v4.2.2 — 23 Desember 2026
- **Fix Tabel Desktop Inventory 100% Fluid & Anti-Clip Saat Zoom In/Out (`src/components/inventory/InventoryList.tsx`)**:
  - Menghapus `min-w-[1180px]` pada wrapper tabel, semua `min-w-[...]` pada 11 header `<th>`, serta `[&_th]:overflow-hidden [&_td]:overflow-hidden` pada `<table>` sehingga tabel tidak meluber memotong `KATEGORI`/`TERSEDIA` saat zoom in dan popover **`Dipesan`** (`absolute`) / dropdown filter tidak lagi terpotong.
  - Menjadikan tabel `w-full table-fixed` dengan proporsi fluid tepat `100%` (`Kategori 10 | Nama Produk 15 | Size 4.5 | SKU 13 | Gedung 9 | Area 9.5 | DP 6.5 | Lokasi 8.5 | Fisik 7 | Dipesan 8 | Tersedia 9`) dan padding responsif `px-1.5 xl:px-2`.
  - **Full-Table Anti-Clip Audit (seluruh 11 kolom)**: `SortHead` wrap-safe (hapus `whitespace-nowrap`, `flex-wrap` untuk sort+filter), `Kategori` (`[overflow-wrap:anywhere]`, hapus `line-clamp-2`), `Nama Produk` (`break-words`, hapus `line-clamp-2`), `SKU` (`flex-wrap` + `break-all`, hapus `truncate`), `Gedung` (`whitespace-normal break-words`, hapus `truncate whitespace-nowrap`), `Area` (`<AreaBadge compact />`), `Lokasi` (`whitespace-normal break-all`), serta badge `Staging`/`Jangan Pick` di `Tersedia` (`whitespace-normal break-words`).

## v4.2.1 — 23 Desember 2026
- **Full-Table Anti-Clip Audit Log Produk (`Area`, `SKU`, `Lokasi`, `Operator`, `Invoice`, `Type`), `AreaBadge` Wrap-Safe & Perapihan Topbar `DesktopWorkspaceTabBar` Saat Zoom In (`src/components/MutasiLogView.tsx`, `src/components/inventory/InventoryList.tsx`, `src/components/common/DesktopWorkspaceTabBar.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`)**:
  - **`AreaBadge` (`InventoryList.tsx`)**: menambahkan `max-w-full whitespace-normal break-words text-center leading-tight` agar badge `WAREHOUSE`/`WAREHOUSE 2`/`PERBAIKAN` tidak pernah terpotong horizontal di kolom sempit.
  - **Seluruh 13 Kolom Tabel Desktop `MutasiLogView`**: menghapus `[&_th]:overflow-hidden [&_td]:overflow-hidden` dan single-line `truncate` pada `Type`, `SKU`, `Nama Produk`, `Size`, `Area`, `Lokasi`, `Operator`, dan `Invoice` — menggantinya dengan `break-all leading-tight` / `break-words` sehingga seluruh kode/teks terbaca penuh saat zoom in; `Waktu` tetap 2 baris dan `Aksi` tetap `sticky right-0`.
  - **`DesktopWorkspaceTabBar`**: menyembunyikan label teks sekunder di bawah `xl` (`Tab 4/4` → `4/4`, `Buka Tab`, `Asisten AI`, `Panel Samping` dengan tooltip penuh), serta mengizinkan tab tidak aktif menyusut rapi (`min-w-[82px] max-w-[148px] shrink`) agar seluruh 4 tab tetap terlihat utuh tanpa tertutup `+ Buka Tab`.
  - **Aturan Permanen Skill (`wms-table-card-split-views/SKILL.md`)**: menambahkan kewajiban **Full-Table Anti-Clip Audit** agar seluruh kolom saudara diaudit sekaligus saat memperbaiki pemotongan zoom-in.

## v4.2.0 — 23 Desember 2026
- **Status Packing Seragam Marketplace, Popup Detail Khusus Klik No. Pesanan + Copy, Fix Hapus Mapping WA, Tabel Log Produk Fluid Anti-Clip Zoom, Filter Multi-Choice & Proteksi Ganda Hapus Massal (`universalFulfilmentScanService.ts`, `OnlineOrderPackingStatus.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `AllOrdersUnifiedTab.tsx`, `waOperatorAliasService.ts`, `MutasiLogView.tsx`)**:
  - **Status Packing Seragam di Marketplace**: menambahkan `fetchOnlinePackingIndex` (watermark gate `updated_at` ~150B, SWR 60s, IDB cached `wms_online_packing_idx_v1`) dan komponen bersama `OnlineOrderPackingStatus` untuk menampilkan **`Sudah Packing · HH.mm` + `PCK-xxxxxx`** serta checklist **`Pick ✓ · Label ✓ · Pack ✓`** di `ShopeeTab`, `TikTokTab`, dan `OnlineMarketplaceTab` (desktop & mobile) selaras `Manual/Alter`.
  - **Popup Detail Pesanan Hanya Saat Klik No. Pesanan + Tombol Copy**: menghapus `onClick` baris penuh (`<tr>` / kartu) di `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, dan `AllOrdersUnifiedTab`; kini popup detail hanya terbuka saat mengklik **`No. Pesanan`** dengan ikon **Copy** terpisah (`stopPropagation()`) tepat di sampingnya.
  - **Hardening Lookup Scan Packing**: menambahkan fallback case-insensitive eksak (`ilike` tanpa wildcard) pada tabel kecil Supabase A (`manual_shipment`, `retur_barang`, `ig_live_orders`) di `lookupUniversalOrderByCode`.
  - **Fix Hapus Mapping Operator WA**: menambahkan fallback `PATCH` pada `saveWaOperatorAliases`, filter hapus ganda (`id` & `matchKey`), serta banner feedback inline di dalam modal `z-[130]`.
  - **Tabel Log Produk Fluid Anti-Tenggelam Saat Zoom + Waktu 2 Baris**: menghapus `min-w-[1160px]`, menyeimbangkan 13 kolom fluid `100%`, memecah kolom **`Waktu`** menjadi 2 baris (`22 Des` / `22.08` tanpa terpotong), dan membuat kolom **`Aksi`** `sticky right-0` berlatar solid agar tidak pernah keluar layar saat zoom in.
  - **Filter Tipe Mutasi Dropdown Multi-Choice & Proteksi Ganda Hapus Massal**: memindahkan strip `Semua | IN | OUT | SO | Adjustment` ke dalam dropdown multi-choice ber-checkbox di modal Filter; menonaktifkan `Hapus Hasil Filter` saat belum ada filter/pencarian aktif serta memasang modal konfirmasi ganda (centang pernyataan + ketik `HAPUS <N>`).

## v4.1.0 — 23 Desember 2026
- **Tabel Log Produk 12 Kolom, Edit Invoice Grup Lokasi/Area, Mapping Operator WA & Fix Nomor Member Fonnte (`src/components/MutasiLogView.tsx`, `src/services/waOperatorAliasService.ts`, `src/utils/userResolver.ts`, `gas/fonnte_handler.js`, `gas/Code.js`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Urutan Kolom Tabel Desktop Log Produk**: `[Checkbox] | Type | Waktu | SKU | Nama Produk | Size | Qty | Stok | Area | Lokasi | Operator | Invoice | Aksi` dengan `min-w-[1160px] table-fixed` & overflow protection agar kolom tetap rapi (tampilan mobile & kartu tidak berubah).
  - **Edit Invoice Dikelompokkan per `(Lokasi, Area)`**: item dalam invoice otomatis dikumpulkan per lokasi & area (dapat dilipat/expand). Tersedia input **`Lokasi baru`** + preview Area otomatis di header grup: jika tidak ada item dicentang → tombol **`Pindah 1 Grup (N)`** memindahkan seluruh produk di grup tersebut; jika sebagian item dicentang (mis. 3 dari 10 produk) → tombol **`Pindah 3 Terpilih`** hanya memindahkan 3 produk itu ke grup lokasi baru. Edit per-item (kategori, SKU, lokasi, qty, catatan, hapus) tetap tersedia.
  - **Mapping Operator WA → Akun WMS (`wa_operator_aliases_v1`)**: menambahkan `waOperatorAliasService.ts` (watermark gate `updated_at` ~150B, SWR 60s, in-flight dedup, cache `localStorage` 0ms) dan modal **Mapping Operator WA** (plus aksi cepat **`Tautkan Operator WA ke Akun`** di menu baris WA). Mendukung pencocokan presisi exact full string (contoh `. | 120363410159735625@g.us` → `WH0007`), nomor HP non-`@g.us`, maupun pushname (>=2 karakter alfanumerik), langsung tampil di tabel, pencarian, dan ekspor CSV.
  - **Fix Ekstraksi Nomor HP Member Grup Fonnte (`gas/fonnte_handler.js`, `gas/Code.js`)**: membaca `payload.member || payload.participant || payload.author || payload.member_phone` (membersihkan sufiks `@s.whatsapp.net`/`@c.us`/`@lid`, menolak `@g.us`) agar scan WA grup ke depan mencatat nomor HP pengirim asli alih-alih ID grup.

## v4.0.3 — 23 Desember 2026
- **Tambal 3 Celah Kebocoran Egress Supabase dari Audit 21–22 Des (`~254–288 MB/hari`) (`src/services/gasTarikanMD.ts`, `src/services/supabase.ts`, `src/components/PickingTasksView.tsx`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`)** — *100% mempertahankan seluruh alur operasional*:
  - **Preserve Watermark `pengecekan_sj` (`gasTarikanMD.ts`)**: `savePengecekanSJToSupabase` dan `deletePengecekanSJFromSupabase` sebelumnya menghapus `IDB_WATERMARK_KEY_RECORDS` ke `null`, memicu *full download* **`1.228` baris (`26,01 MB`)** pada panggilan `fetchPengecekanSJList()` berikutnya (32 update pada 22 Des). Kini `maxUpdatedAt` server dipertahankan dan hanya `totalCount` yang disesuaikan delta baris, sehingga panggilan berikutnya cukup menarik delta `updated_at=gt.<wm>` (`~20 KB`).
  - **Smart Delta Guard `syncSmartLowEgressCache` (`supabase.ts`)**: (a) menaikkan ambang `logGap` dari `2.000` → `5.000` (`CASE 3` paginasi `5 × 1.000` kolom ringan `id,sku`, dengan fallback otomatis ke 1× `fetchSupabaseStokFisikDirect` bila `> 1.200` SKU unik berubah) agar hari sibuk `2,3k–2,8k` scan tidak memaksa full-refresh `stok_real_fisik` (`1,12 MB`); (b) pada `CASE 2.5` (`master_produk`), bila `wms_cache_epoch` baru sudah mencatat `lastDeltaCount > 5.000`, langsung lewati 5 halaman delta (`~1,2 MB`) menuju full fetch (`7,2 MB`) tanpa *double-download*.
  - **Deduplikasi Realtime `picking_list` (`PickingTasksView.tsx`)**: menghapus listener ganda `postgres_changes` `picking_list` di channel `wms_picking_live_collab` dan beralih ke `globalRealtimeStore.subscribe('picking_list', ...)` yang sudah dipasok tunggal oleh `App.tsx` (termasuk dukungan `broadcast('new_picking_task')`), memangkas `50%` WAL Realtime `picking_list` per tab aktif tanpa mengubah kolaborasi live picker.

## v4.0.2 — 23 Desember 2026
- **Fix Kolom `GEDUNG` Tabel Inventory Tertabrak `AREA` Saat Zoom In/Out (`src/components/inventory/InventoryList.tsx`)** — murni tata letak UI:
  - **Root Cause**: kolom `Gedung` hanya `w-[6.5%] min-w-[64px]` sementara badge `Warehouse 2` / `Head Office` (`whitespace-nowrap`) ±100px, sehingga badge meluber ke kolom `Area` dan menempel pada badge `PERBAIKAN`/`WAREHOUSE`; SKU `F25ADB508…` ikut terpotong.
  - Menyeimbangkan ulang 11 kolom (total tetap `100%`): `Kategori 10.5`, `Nama 14.5`, `Size 4`, `SKU 13.5`, `Gedung 9.5` (min `104px`), `Area 9.5` (min `100px`), `DP 6`, `Lokasi 8.5`, `Fisik 7`, `Dipesan 7.5`, `Tersedia 9.5`; lebar minimum tabel `1180px`; menambahkan `[&_th]:overflow-hidden [&_td]:overflow-hidden` (anti inter-column bleed) dan `max-w-full truncate` pada badge Gedung.

## v4.0.1 — 22 Desember 2026
- **Theme Fidelity: Seluruh Halaman Kini Mengikuti Tema, Aksen & Nuansa Gelap Pilihan User (`src/index.css`, `src/utils/appearancePreferences.ts`, `src/App.tsx`, `src/components/SettingsModal.tsx`, `.agents/skills/wms-ui-ux-design-system/SKILL.md`)** — *murni tema UI, tanpa menyentuh logika bisnis / alur kerja / query*:
  - **Temuan audit**: hanya ~1.197 pemakaian `primary-*` (29 file) yang ikut tema, sedangkan **8.276 pemakaian `indigo-*` di 176 file** terkunci ke warna indigo, dan beberapa hex navy mode gelap belum dipetakan.
  - Mengalihkan `--color-indigo-50…950` ke `--theme-50…950` di `index.css` (override `html`, bukan per-file) sehingga seluruh tombol, tab aktif, badge, fokus, & gradien beraksen indigo otomatis mengikuti tema. Warna status (`emerald`/`amber`/`rose`/`sky`) tetap semantik.
  - Memetakan 9 hex navy tambahan (`#0b1120`, `#0B1220`, `#0d1424`, `#0e1525`, `#101622`, `#111722`, `#111b2e`, `#131a2c`, `#1b2336`) ke variabel `--dm-*` varian gelap aktif.
  - Aksen bawaan preset `Modern` dikembalikan ke `indigo` (tampilan lama tetap sama); preset `Penuh Warna` kini `rose`; `:root` default = indigo (tanpa kedip saat boot). Migrasi sekali jalan `migrateAppearanceV401()` (`wms_theme_migrated_v401`) memulihkan perangkat yang sempat tersimpan `rose` otomatis.
  - Menambahkan **Theme Fidelity Law** (§1B) di skill `wms-ui-ux-design-system`: aksen wajib `indigo`/`primary-*`, larangan hex navy mentah, aturan `bg-white` hanya untuk cetak/preview/lightbox.

## v4.0.0 — 22 Desember 2026
- **Upgrade Resmi ke Generasi V4 (`v4.0.0`, `versionCode: 40000`) & Standarisasi Matriks SemVer Lintas Agen (`GEMINI.md`, `.agents/skills/wms-app-release-update/SKILL.md`, `tools/bump_version.cjs`)**:
  - Menetapkan **WMS Standard SemVer Decision Matrix** (SemVer 2.0.0 + Conventional Commits + 4 Product Architecture Triggers) agar seluruh agen coding (`Antigravity` & `AI Studio`) menentukan `PATCH`, `MINOR`, dan `MAJOR` secara objektif dan konsisten (tidak lagi menumpuk puluhan rilis besar di `v2.x`).
  - Memperbaiki bug overflow `versionCode` pada `tools/bump_version.cjs` menjadi rumus monotonik **`major * 10000 + minor * 100 + patch`** (`v4.0.0` → `40000`), menambahkan flag `--type <patch|minor|major>` / `--reason` / `--allow-same-notes`, serta memasang **Anti-Stale Release Notes Guard** pada `bump` maupun `verify-release` agar catatan rilis tidak pernah duplikat/basi seperti insiden `v2.92.8`–`v2.92.14`.
  - Mencatat **WMS Architectural Generation Ledger**: **V1** (GAS/GSheet) → **V2** (Core Supabase WMS) → **V3** (Omnichannel & Supabase B + Universal Packing/Handover) → **V4 (`v4.0.0`)** (Multi-Gedung 2D/3D, ATP/Staging & Atomic Hard-Lock RPC, Supabase C BI Analytics + YoY, SemVer Decision Matrix & Minimalist Appearance Engine) → **V5** (roadmap Plan #8 Enterprise RBAC & 3-Gedung End-to-End).
- **Minimalist Appearance & Theme Settings UI (`src/utils/appearancePreferences.ts`, `src/components/common/AppearanceSettingsPanel.tsx`, `src/components/ThemePickerModal.tsx`, `src/components/SettingsModal.tsx`, `src/App.tsx`, `src/index.css`)**:
  - Merancang ulang modal **`Tampilan`** (tombol Tema Navbar) dan tab **`Tema`** di `SettingsModal` menggunakan satu komponen terpadu (`AppearanceSettingsPanel`, `React.memo`, 0 byte egress, tanpa nested cards/banner gradien) dengan gaya chip minimalis:
    1. **`TEMA`**: 5 preset (`Modern`, `Vintage`, `Monokrom`, `Ceria`, `Penuh Warna`) + toggle opsional **`Warna aksen & nuansa gelap`** (14 aksen + 5 nuansa gelap, tertutup default agar ringkas).
    2. **`MODE`**: `Ikut perangkat` (sinkron `prefers-color-scheme` realtime), `Terang`, `Gelap`.
    3. **`HURUF`**: `Bawaan`, `Modern`, `Serif`, `Monospace` + toggle `+ Lainnya` (`Inter`, `iPhone`, `Samsung`, `Rounded`).
    4. **`UKURAN TEKS`**: `Kecil`, `Normal`, `Besar` (sekaligus memperbaiki mismatch nilai lama `small` vs `compact` di `index.css`).
    5. **`KEPADATAN TABEL`**: `Rapat`, `Normal`, `Longgar` (khusus `@media screen`, tidak mengubah cetakan Thermal/A4).
    6. **`WARNA GRAFIK`**: `Normal`, `Ramah buta warna` (palet Okabe-Ito `--wms-chart-1..6` + override kelas SVG).
    7. **`ANIMASI`**: `Normal`, `Dikurangi` (`data-reduced-motion="true"`).
    8. **`IKON`**: `Tipis`, `Normal`, `Tebal`.
  - Menghapus blok duplikat `[data-theme-color="blue"]` di `src/index.css` dan menambahkan tombol **`Reset bawaan`**.

## v2.92.14 — 22 Desember 2026
- **Hapus Caption Channel Terpotong di Sel `DP` Tabel Inventory (`src/components/inventory/InventoryList.tsx`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`)**:
  - Mengembalikan kolom `DP` Desktop agar hanya menampilkan angka bersih (`block.dp.toLocaleString('id-ID')`) tanpa teks tambahan yang terpotong (`PERMAK + DEFECT ...`, `MAP + STUDIO + L...`). Rincian channel DealPOS tetap tersedia di tooltip `title` saat di-hover.

## v2.92.13 — 22 Desember 2026
- **Auto-Save Debounced & Instant Sync `Komparasi DealPOS`, Anti-Double-Count `fallbackChannels` & Caption Channel di Kolom `DP` (`src/services/rackCapacityService.ts`, `src/components/inventory/inventoryModel.ts`, `src/components/inventory/InventoryAreaLocationSetupTab.tsx`, `src/components/inventory/InventoryList.tsx`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`)**:
  - **Root Cause**: Perubahan di sub-tab `Komparasi DealPOS` sebelumnya hanya memodifikasi `draftConfig` lokal (belum auto-save seperti 4 tab lainnya), sehingga perubahan hilang bila pengguna berpindah ke tab Inventory tanpa menekan `Simpan Perubahan`. Selain itu, `fallbackChannels` (contoh: `WH`) bisa "mencuri"/menghitung ganda channel milik kelompok lain ketika pengguna memisahkan `Warehouse 1 ↔ MAP` dan `Warehouse 2 ↔ WH`.
  - Menambahkan `previewLocalRackCapacityConfig` (**0 byte egress**, tanpa menimpa server watermark) + **debounced auto-save `800ms`** (`scheduleComparisonAutoSave` — 1 write Supabase per burst klik chip) + **flush-on-unmount** pada seluruh 6 handler `Komparasi DealPOS` lengkap dengan badge status sinkronisasi (`Auto-sync aktif` / `Menyimpan...` / `Tersimpan otomatis`).
  - Memperbarui `evaluateDealposGroupQty` & `composeAreaRows` dengan `assignedElsewhereByGroup` agar `fallbackChannels` tidak pernah mengambil channel yang sudah ditetapkan ke kelompok lain, memperketat fallback legacy `base.dpTotal` hanya untuk katalog tanpa breakdown `allDealposChannels`, membersihkan `fallbackChannels` lintas grup saat toggle channel di `handleToggleChannelInComp`, dan menyempurnakan urutan area (`Warehouse` → `Warehouse 2` → `Koli` → `Blok F` → `Transit` → `Aksesoris` → `OnProgress` → `Staging` → `Sortir` → `Perbaikan`).
  - Menampilkan caption ringkas channel DealPOS (mis. `MAP`, `WH`, `PERMAK + DEFECT + QC`) di bawah angka `DP` pada tabel Desktop `InventoryList.tsx`.

## v2.92.12 — 22 Desember 2026
- **Fix Paritas Backend GAS `getArea()` untuk `Warehouse 2` (`F/G/H/I`) & `Staging` (`ONLINE`/`OFFLINE`) + Pembersihan Data Live `271 pcs` `OFFLINE` & Relabel `822` Baris `log_produk` (`gas/fonnte_handler.js`, `gas/Code.js`, `GEMINI.md`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`, `.agents/skills/wms-pengecekan-sj-pengiriman-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - **Root Cause Split Row `stok_real_fisik`**: Karena `public.stok_real_fisik` adalah VIEW yang di-`GROUP BY (sku, lokasi, area)`, `getArea()` di GAS (`fonnte_handler.js` & `Code.js`) yang belum mengenali `F/G/H/I` (`Warehouse 2`) maupun `ONLINE`/`OFFLINE` (`Staging`) menyebabkan scan WA untuk rak Warehouse 2 tercatat sebagai `area='Anomali'` (`822` baris `log_produk`: `F: 554`, `G: 95`, `H: 173`), sehingga satu rak terpecah menjadi dua baris (`F007 (Anomali): +4` vs `F007 (Warehouse 2): -2`).
  - Menambahkan aturan `^[FGHI]-?\d{1,4}$` → `'Warehouse 2'` dan `ONLINE`/`OFFLINE` → `'Staging'` di `gas/fonnte_handler.js` & `gas/Code.js` lalu deploy ulang GAS.
  - **Data Cleanup Live Supabase (Atas Konfirmasi User)**: (1) menyisipkan `233` baris `OUT` (`271 pcs`, `EXIT-OFFLINE-<SJ>`, `AUTO_STAGE_EXIT|<SJ>|Cleanup Late Stage-In 20:17`) untuk membersihkan `STAGE-IN` telat 22 Des 20:17 WIB pada `TO.OMP.26.12.00349`, `00351`, `00355`, `00356` → sisa `OFFLINE = 0`; (2) mengoreksi label `area = 'Anomali'` → `'Warehouse 2'` pada `822` baris `log_produk` (tanpa `ADJ_IN`/`ADJ_OUT`) → `0` baris `F/G/H/I` berlabel `Anomali`, dan `BF26LTN64MRE@F007` menyatu menjadi `2` (`Warehouse 2`).
  - Memperbarui aturan & skill (`GEMINI.md` §7, `wms-inventory-area-location-comparison`, `wms-pengecekan-sj-pengiriman-guardrails`, `WMS_FEATURE_REGISTRY.md`).

## v2.92.11 — 22 Desember 2026
- **Deteksi & Visibilitas Anomali SKU Tanpa Master / Rusak di Inventory, CSV Export & Upgrade Skill (`src/utils/anomalyUtils.ts`, `src/components/inventory/inventoryModel.ts`, `src/components/inventory/InventoryList.tsx`, `src/components/InventoryView.tsx`, `.agents/skills/wms-product-lookup-integrity/SKILL.md`)**:
  - Memperkuat `isCorruptedSku` untuk mendeteksi karakter ilegal/glitch keyboard scanner (`(`, `)`, `` ` ``, dll. — contoh nyata `F26GTN7)(`HM`).
  - Menambahkan `isMissingMaster` & `isCorruptedSkuFlag` di `InventoryAreaRow`/`InventorySkuGroup`, badge merah **`SKU Rusak` / `Tanpa Master`** di Desktop & Mobile `InventoryList.tsx`, filter **`TANPA_MASTER`** (`Anomali Master`), tombol **`Anomali Master (N)`** + lazy-mounted `InventoryAnomalyModal` di `InventoryView.tsx`, serta kolom **`STATUS_MASTER`** (`OK` / `TANPA_MASTER` / `ANOMALI_SKU_RUSAK`) di `buildAreaInventoryCsv` & `buildLocationDetailCsv`.
  - Menyempurnakan `.agents/skills/wms-product-lookup-integrity/SKILL.md` dengan aturan permanen #8 dan checklist regresi baru (0 byte egress tambahan).

## v2.92.10 — 22 Desember 2026
- **Guard Anti-`STAGE-IN` Telat di `triggerAutoStagingInForPicking` (`src/services/stockReservationService.ts`)**:
  - **Root Cause Audit Live (`271 pcs` / `127 SKU` nyangkut di `STAGING → OFFLINE` pada `TO.OMP.26.12.00349`, `00351`, `00355`, `00356`)**: Pengecekan SJ sudah **`selesai`** sekitar `15:13 WIB`, tetapi Tugas Picking baru ditutup pukul **`20:17 WIB`**, sehingga `triggerAutoStagingInForPicking` menyisipkan `STAGE-IN` telat tanpa memeriksa apakah Pengecekan SJ atau `EXIT-OFFLINE`/`EXIT-ONLINE` sudah tercatat.
  - Kini sebelum menyisipkan `STAGE-IN`, `triggerAutoStagingInForPicking` mengecek `pengecekan_sj` (`status = 'selesai'` khusus `OFFLINE`) dan keberadaan `EXIT-${stagingLoc}-${cleanSjRef}` di `log_produk` — bila salah satu sudah ada, `STAGE-IN` otomatis dilewati (`return { executed: false, stagingLoc, insertedCount: 0 }`).

## v2.92.9 — 22 Desember 2026
- **Rincian Alasan Batal & Drilldown Pesanan pada `Daftar Pantau SKU Batal Tinggi` (`src/services/orderAnalyticsService.ts`, `src/components/PesananSaya/OrderAnalyticsDashboardTab.tsx`)**:
  - Menambahkan `internalCancelledOrders` dan `cancelBreakdown` (`CancelBreakdownMiniRow[]`) pada `HighCancelSkuRow` di `computeOrderAnalytics` (0 byte egress tambahan).
  - Menambahkan kolom **`Alasan Utama`** (2 kategori alasan teratas per SKU dengan sorotan merah bila `Internal`) serta kolom **`Rincian`** (`Lihat` / klik baris) yang membuka modal **`Rincian Batal · <Produk> (<Size>)`** berisi seluruh daftar pesanan batal & alasan lengkap.

## v2.92.8 — 22 Desember 2026
- **Fix Klasifikasi Pembatalan `"pembeli terlambat membayar"` & `"Pengiriman gagal · Paket ditarik CS"` (`src/utils/orderAnalyticsSnapshotCodec.ts`)**:
  - Memprioritaskan pengecekan eksplisit **`Pembayaran Gagal / Kadaluarsa` (`buyer_payment`)** sebelum regex SLA Penjual, serta menghapus kata polos `terlambat`/`telat`/`late`/`waktu habis` dari kategori `Keterlambatan / SLA Penjual` (`internal`) dan `habis` polos dari `Stok / Varian Kosong`.
  - Mengecualikan `pengiriman gagal|gagal kirim|belum dibayar|terlambat membayar` dari fallback `paket ditarik|diamankan oleh cs` di `categorizeCancelReason` maupun `classifyCancelResponsibility` agar pembatalan karena kurir/pembeli yang diamankan CS tidak salah masuk ke `Internal / Tim`.

## v2.92.7 — 22 Desember 2026
- **Inventory Kolom `GEDUNG`, Sort `LOKASI`/`GEDUNG`/`DIPESAN`/`TERSEDIA`, Filter Qty Ala Excel & Auto-Lepas Lock Saat Pengecekan SJ Selesai (`src/services/gasTarikanMD.ts`, `src/services/rackCapacityService.ts`, `src/components/inventory/inventoryModel.ts`, `src/components/inventory/InventoryList.tsx`, `src/components/InventoryView.tsx`)**:
  - **Auto-Lepas Lock `Dipesan` dari Pengecekan SJ**: `submitPengecekanSJ` kini otomatis memanggil `autoClosePickingTasksForBatches([cleanNoSj], 'packed_or_shipped')` + `invalidateBinReservationsCache()` (non-blocking) saat SJ disimpan berstatus `selesai`, agar lock `Dipesan` seperti `TO.OMP.26.12.00352` tidak menunggu TTL 24 jam.
  - **Kolom `GEDUNG` (0-Egress, `WeakMap` O(1))**: menambahkan `resolveBuildingShortLabelForLocation` di `rackCapacityService.ts` dan kolom **`Gedung`** (`WH 1`, `WH 2`, `Blok F`) per baris lokasi di tabel Desktop `InventoryList.tsx`.
  - **Sortir Lengkap**: mengaktifkan sort header `LOKASI` (`LOC_ASC`/`LOC_DESC` natural numeric), `GEDUNG` (`GEDUNG_ASC`/`GEDUNG_DESC`), `DIPESAN` (`DIPESAN_ASC`/`DIPESAN_DESC`), dan `TERSEDIA` (`TERSEDIA_ASC`/`TERSEDIA_DESC`) di `inventoryModel.ts`, `InventoryList.tsx`, dan `SORT_OPTIONS` `InventoryView.tsx`.
  - **Filter Qty Ala Excel (`DP`, `Fisik`, `Dipesan`, `Tersedia`)**: menambahkan `QtyColumnFilterButton` (preset `Semua`, `= 0`, `> 0`, `< 0` + operator `=`, `>`, `≥`, `<`, `≤`, `Antara`) di header tabel Desktop + chip filter aktif di atas tabel dengan `filterAreaRowsByQty` (`0` byte egress tambahan).

## v2.92.6 — 22 Desember 2026
- **Penyederhanaan Modul Replenish / Tarik Antar Gedung Tanpa Alokasi Rak Tujuan (`src/services/interWarehouseTransferService.ts`, `src/components/inventory/InterWarehouseReplenishModal.tsx`, `src/components/PickingTasksView.tsx`)**:
  - Menambahkan `isAreaOnlyTransferDirection` pada `interWarehouseTransferService.ts`: untuk 4 arah antar gedung (`RPL-`, `RP2-`, `TRK-`, `TK2-`), tugas picking menggunakan deskripsi tujuan gedung/area (`Warehouse 2 to Warehouse 1`) dan `toLokasi: ''` (tidak mengunci rak tujuan). Alur Relokasi Rak (`RLK-`, `RELOCATION`) tetap mempertahankan 8 kolom `Rak Asal` & `Rak Tujuan`.
  - Memperbarui cetakan SJ Picking A4 (`printTransferPickingSuratJalanA4`) untuk mode antar gedung menjadi tabel **7 kolom tanpa kolom `Rak Tujuan`**, dikelompokkan per `RAK ASAL`, dengan QR lokal **`#OUT <invoice_picking>`** tetap utuh agar scan WA Grup otomatis menyinkronkan Tugas Picking.
  - Memperbarui `buildTransferWhatsAppMessage`, `InterWarehouseReplenishModal` (badge tujuan area `{toWhName}`, mode tampilan `Per Rak Asal` & `Daftar`, hapus dropdown `Rak Tujuan`), dan badge `PickingTasksView` (tanpa `· 0 rak tujuan`). Tidak mengubah Staging maupun parser/prefix WA GAS.

## v2.92.5 — 22 Desember 2026
- **Akses Update Database Master (2 File CSV) Dibuka untuk Admin / Superadmin (`src/services/permissions.ts`, `src/components/UpdateDatabaseModal.tsx`, `src/components/SettingsModal.tsx`)**:
  - Memperluas `canAccessUpdateDatabase` (serta guard notifikasi `update-db-` / `pengaturan_sistem` di `canReceiveNotificationForTarget`) agar mengizinkan akun **Admin / Superadmin** (`admin`, `admin2`, `chocoadm`, `role: superadmin`) selain `warehouse`, sambil tetap memblokir akun Store/Outlet (`isStoreAccountSession`).
  - **Tidak mengubah `isWarehouseAccountOnly`**, sehingga isolasi notifikasi pengajuan HR (lembur/cuti/izin pulang cepat) tetap khusus untuk akun `warehouse`.
  - Memperbarui badge di `SettingsModal` (`ADMIN & WAREHOUSE`) serta guard notifikasi & pesan akses terbatas di `UpdateDatabaseModal`.

## v2.92.4 — 22 Desember 2026
- **Fix Permanen `57014` Timeout Scan Packing Manual via Primary Key + Active-Index Lookup & SQL Index DDL (`src/services/onlineFulfilmentService.ts`, `src/components/packing/UniversalPackingWorkspace.tsx`, `tools/sql/fulfilment_online_jalur_c.sql`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - **Root Cause Lanjutan (Terbukti Live)**: Bahkan setelah mengganti `ilike` ke `eq` (`v2.92.3`), `or=(order_no.eq.261221G93N2TP7,tracking_no.eq.261221G93N2TP7)` **masih memicu `HTTP 500` `57014` (`3.393 ms`)** karena `public.online_orders` di Supabase B ternyata **belum punya index `tracking_no` maupun `order_no` tunggal** (hanya `PK id`, `UNIQUE(marketplace, order_no)`, `wms_status`, `courier_group`, `updated_at DESC`).
  - Mengubah `searchOnlineOrdersByTrackingOrOrderNo` menjadi **Step 1 paralel 100% memakai index eksisting**: `id=in.(shopee_X,tiktok_X,website_X,woocommerce_X,lazada_X)` (Primary Key, semua status) + `wms_status=in.(new,preorder,processing,packed,ready_pickup,pending,hold,check)&tracking_no=in.(...)` (**124 baris aktif** dari 79.383), sehingga scan `order_no` & resi aktif selalu **`~100–208 ms`** tanpa seq-scan. Fallback arsip `tracking_no=in.(...)` dilengkapi retry `1×` pada `57014`.
  - Membuka akses tombol **`Coba Cari Lagi`** & **`Lanjut Scan Manual`** pada peringatan auto-lookup di `handleStartManualSession` (`UniversalPackingWorkspace.tsx`) agar operator tidak pernah terkunci.
  - Menambahkan 4 index B-Tree (`idx_online_orders_order_no`, `idx_online_orders_tracking_no`, `_upper`) ke `tools/sql/fulfilment_online_jalur_c.sql` untuk dieksekusi di SQL Editor Supabase B.

## v2.92.3 — 22 Desember 2026
- **Fix Scan Packing Sering "Tidak Ditemukan" (Indexed `eq` Anti-Timeout `57014` & Anti-Error-Swallowing) (`src/services/onlineFulfilmentService.ts`, `src/services/universalFulfilmentScanService.ts`, `src/components/Packing/UniversalPackingWorkspace.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - **Root Cause Audit Live Supabase B (`79.383` baris `online_orders`)**: (1) `searchOnlineOrdersByTrackingOrOrderNo` memakai `or=(order_no.ilike.X,tracking_no.ilike.X)` yang tidak bisa memakai index B-Tree → *full sequential scan* → ter-reproduksi live **`HTTP 500` (`57014: canceling statement due to statement timeout`)**, dan `5,8×` lebih lambat saat 4 scan paralel (`1.124 ms` vs `194 ms`); (2) `lookupUniversalOrderByCode` menelan error timeout menjadi `{ bestMatch: null }` sehingga UI justru menulis *"belum ditemukan di data pesanan WMS"* dan mengarahkan petugas ke `Lanjut Scan Manual` (**8 dari 11** `manual_packing` hari ini ternyata pesanan Shopee asli di `online_orders`!); (3) **66 pesanan aktif** memiliki `tracking_no` kosong (`tiktok:processing: 41`, `shopee:processing: 6`, `shopee:new: 7`, `website:processing: 5`, dll.) sehingga scan resi `TSA-*` / `JY*` gagal sebelum impor ulang `Tab Semua`.
  - Mengganti lookup exact & fallback pemisah (`-`/spasi) di `online_orders`, `manual_shipment`, `retur_barang`, dan `ig_live_orders` dari `ilike` ke **indexed `eq`** (`UPPER`, plus nilai asli bila ada huruf kecil).
  - Menambahkan `lookupError` & `failedSources` pada `lookupUniversalOrderByCode`, tombol **`Coba Cari Lagi`** pada banner gangguan server di `UniversalPackingWorkspace.tsx`, pengaman auto-lookup di `handleStartManualSession` agar timeout tidak diam-diam masuk `Scan Manual`, serta panduan praktis impor ulang `Tab Semua` bila resi TikTok/Shopee belum tersimpan.

## v2.92.2 — 22 Desember 2026
- **Komparasi YoY Harian/Mingguan/Bulanan di `Pergerakan Tren Pesanan` + Hide Banner Cakupan Arsip & Sinkronisasi `22` Pesanan Nyangkut (`src/services/orderAnalyticsService.ts`, `src/components/PesananSaya/OrderAnalyticsDashboardTab.tsx`)**:
  - Menambahkan garis pembanding **Tahun Lalu (YoY)** langsung pada grafik atas **`Pergerakan Tren Pesanan`** (untuk granularity `Harian`, `Mingguan`, dan `Bulanan` dengan tanggal sama tahun lalu, **0 byte** egress tambahan dari snapshot yang sudah berisi `2024–2026`), lengkap dengan toggle **`Bandingkan Tahun Lalu (YoY)`** (aktif default), legenda ringkas, titik sorot pada hover/klik, dan `% YoY` di baris **`Detail Titik`**.
  - Menambahkan tombol **`Sembunyikan`** (tersimpan di `localStorage` `wms_order_analytics_hide_missing_months_v1`) pada banner kuning `Cakupan arsip belum penuh` dengan link kecil **`Tampilkan info cakupan arsip`** bila ingin dibuka kembali.
  - **Sinkronisasi Data Live Produksi (Atas Konfirmasi User)**: Seluruh **`22/22` pesanan** yang sudah punya record packing `SESUAI` namun nyangkut di `Sedang Diproses` (`10` Online → `ready_pickup`, `8` Manual Shipment → `is_packed=true`, `4` Retur Barang → `SCAN_PACKING_CCTV`) telah berhasil dipindahkan ke **`Menunggu Pickup/Drop`**.

## v2.92.1 — 22 Desember 2026
- **Fix Status Pesanan Nyangkut di `Sedang Diproses` Saat Scan Packing via `Scan Manual` & `await` Update Status (`src/services/universalFulfilmentScanService.ts`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - **Root Cause Audit Populasi Nyata (`22` pesanan aktif nyangkut)**: (1) **`8` Online (`261221G93N2TP7`, dll.)** di-scan lewat mode **`Scan Manual · Umum` (`manual_packing`)** sehingga melewati transisi `online_orders → ready_pickup`; (2) **`2` Online (`587936980741489981` TikTok, `261222HCA23C0K` Shopee)** + **`8` Manual Shipment** + **`4` Retur Barang** sudah di-scan mode normal namun gagal sinkron karena sebelumnya `patchOnlineOrdersStatusDirect` / `markManualOrderPackedInDb` / `markReturOrderPackedInDb` dijalankan *fire-and-forget* tanpa `await` (atau sebelum fitur packing retur/manual aktif).
  - Kini `saveUniversalPackingRecord`: (1) otomatis melakukan `lookupUniversalOrderByCode` sekali saat `source === 'manual_packing' && status === 'sesuai'` untuk mengaitkan kanal asli & memindahkan status ke **`Menunggu Pickup/Drop`** (serta Staging Exit & auto-close picking); dan (2) me-`await` seluruh update status (`online_orders`, `manual_shipment`, `retur_barang`) agar tidak pernah hilang saat tab ditutup cepat.

## v2.92.0 — 22 Desember 2026
- **Retur Barang 4 Tahap: `Menunggu Pickup/Drop` (Sudah Packing) & Auto-`Selesai` dari Scan Serah Terima Kurir (`src/services/returBarangService.ts`, `src/services/universalFulfilmentScanService.ts`, `src/services/unifiedOrdersService.ts`, `src/components/PusatResolusi/ReturBarangTab.tsx`, `src/components/PusatResolusi/ReturOrderViews.tsx`)**:
  - Menambahkan helper `getReturPackingInfo`, `getReturHandoverInfo`, `isReturMenungguPickup`, dan `markReturOrderPackedInDb` (tanpa migrasi SQL, memakai `history_logs` JSONB pada `public.retur_barang` & fallback legacy `manual_shipment`).
  - Saat **Scan Packing Universal** berstatus `sesuai` pada paket `retur_barang`, otomatis mencatat `SCAN_PACKING_CCTV` ke `history_logs` sehingga tiket berpindah ke tab **`Menunggu Pickup/Drop`** (baik di `ReturBarangTab` maupun tab gabungan `Semua Pesanan`).
  - Saat **Scan Serah Terima Kurir** memproses paket `retur_barang`, otomatis mem-PATCH `status: 'dikirim'` bersama log `SERAH_TERIMA_KURIR`, dan `computeReturEffectiveStatus` langsung menghitungnya sebagai **`Selesai`** (`Selesai (Kurir)` jika tanpa resi manual).
  - Menambahkan tab **`Menunggu Pickup/Drop`** di `ReturBarangTab`, badge & stripe border sky di `ReturOrderViews`, serta memperbarui label ekspor CSV & subjudul alur 4 tahap.

## v2.91.4 — 22 Desember 2026
- **Shortcut `Copas / CSV` & Auto-Paste Massal pada Tambah Display Gantung/Stock (`src/components/peminjaman/LiveDisplayTab.tsx`)**:
  - Menambahkan tombol **`Copas / CSV`** tepat di samping input `+ Tambah ke Display Gantung/Stock` yang langsung membuka modal tambah massal dengan lokasi & jenis display (`Gantung`/`Stock`) sesuai pilihan aktif (sebelumnya tombol `Import CSV` hanya ada di pojok kanan header kartu).
  - Menambahkan intersepsi **`onPaste`** multi-baris/tab pada input tambah agar menempel daftar dari Excel/WA langsung membuka modal preview massal (`Tambah Massal — Copas / Import CSV`) dengan `shrink-0` header/footer & `min-h-0` body.

## v2.91.3 — 21 Desember 2026
- **Singkatan Kode Store/Bazaar (`PANAKKUKANG_MALL_MAKASSAR → PNK`), Setup Alias di Pengaturan Fulfilment & Fix Overflow Badge Lokasi (`src/services/gasManualShipment.ts`, `src/utils/storePullRequestUtils.ts`, `src/services/onlineFulfilmentService.ts`, `src/services/pickingZoneAndAuditService.ts`, `OnlineFulfilmentSetupModal.tsx`, `OnlineMarketplaceTab.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - Menambahkan kode resmi **`PNK: 'Panakkukang Mall Makassar'`** ke `STORE_CODE_TO_FULL_NAME` serta pemetaan otomatis `PANAKKUKANG_MALL_MAKASSAR → PNK` (`BUILTIN_STORE_CODE_ALIASES` & `normalizeStoreChannelCode`) pada `getAllStoreStocksForSku`, `resolveStoreFullName`, dan `diagnosePickingObstaclesForSkus`.
  - Menambahkan section **`Singkatan Kode Store / Bazaar (Dari DealPOS)`** di `OnlineFulfilmentSetupModal` (tab `Prioritas Store & WA`, disimpan di `OnlineFulfilmentSetup.storeCodeAliases` tanpa migrasi SQL, disinkronkan via `registerCustomStoreCodeAliases` pada `normalizeOnlineFulfilmentSetup` & `saveOnlineFulfilmentSetup`).
  - Mencegah pill stok Store panjang menembus kolom `AKSI` dengan menambahkan `max-w-full truncate` + tooltip nama lengkap (`resolveStoreFullName`) di `OnlineMarketplaceTab`, `ShopeeTab`, dan `TikTokTab`.

## v2.91.2 — 21 Desember 2026
- **Opsi `Semua Produk` vs `Produk Tertentu Saja` & Anti-Hilang Draft Promo Freegift Saat Simpan (`src/services/onlineFulfilmentService.ts`, `src/utils/promoFreegiftUtils.ts`, `PromoFreegiftSetupSection.tsx`, `OnlineFulfilmentSetupModal.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - Menambahkan pilihan eksplisit **`applyToAllProducts`** (`Produk Tertentu Saja` vs `Semua Produk`) agar admin dapat membuat promo berlaku untuk semua produk jual (sebelum ongkir) tanpa takut salah kosongkan daftar SKU.
  - **Fix Kasus `promoFreegiftRules: []` di Supabase B**: Hasil cek live `online_fulfilment_setup` (`updated_at: 2026-12-21T19:54:56.817+07:00`) membuktikan tabel Supabase B aktif menyimpan `promoFreegiftRules`, namun saat tombol **`Simpan Pengaturan`** diklik ketika form promo inline masih terbuka (belum lolos validasi / belum klik `Tambahkan ke Daftar`), modal langsung menyimpan array kosong `[]`. Kini `OnlineFulfilmentSetupModal` memakai `promoFlushRef` untuk **otomatis memvalidasi & mengikutsertakan draft promo yang sedang dibuka** (dan memblokir penutupan modal bila validasi gagal).

## v2.91.1 — 21 Desember 2026
- **Copas Massal & Impor CSV/Excel Daftar Produk Syarat & SKU Freegift (`src/utils/promoFreegiftUtils.ts`, `src/components/PesananSaya/OnlineFulfilment/PromoFreegiftSetupSection.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - Menambahkan tombol **`Copas Massal`** (textarea multi-baris + hitungan baris unik live), **`Impor CSV`** (mendukung `.csv`, `.xlsx`, `.xls`, `.txt`, `.tsv` secara lokal **0 byte egress** dengan deteksi otomatis kolom `SKU`/`Kode`/`Nomor Referensi SKU`/`Nama Produk` atau 1 kolom tanpa header), tombol **`Hapus Semua`**, serta intersepsi **`onPaste`** multi-baris/tab/koma langsung pada kotak pencarian di kedua daftar (`Daftar Produk / SKU Syarat Pembelian` & `Daftar SKU Freegift`).
  - Memperluas `parsePromoSkuTokenList` (newline/koma/titik koma/tab/pipe + abaikan baris header) dan menambahkan `resolveBulkPromoTokens` (otomatis memperluas nama produk eksak ke seluruh SKU size-nya serta melaporkan SKU yang belum ada di Master Produk).

## v2.91.0 — 21 Desember 2026
- **Fitur Baru: Promo Freegift Otomatis Khusus Website & WooCommerce (`src/utils/promoFreegiftUtils.ts`, `src/components/PesananSaya/OnlineFulfilment/PromoFreegiftSetupSection.tsx`, `src/services/onlineFulfilmentService.ts`, `OnlineFulfilmentSetupModal.tsx`, `OnlineMarketplaceTab.tsx`, `OnlineImportPreviewModal.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - Menambahkan pengaturan **Promo Freegift** (disimpan di `OnlineFulfilmentSetup.promoFreegiftRules`, tanpa migrasi SQL) yang hanya aktif & tampil untuk kanal **Website** dan **WooCommerce** (Shopee/TikTok/Lazada/IG Live tetap terisolasi penuh).
  - Setiap aturan promo mendukung: **Nama Promo**, **Kanal Berlaku** (`Website`/`WooCommerce`), **Tanggal Mulai & Berakhir (WIB, inklusif)**, **Minimal Pembelian Produk Syarat (sebelum ongkir)**, toggle **Berlaku Kelipatan**, **Daftar Produk / SKU Syarat** (pencarian Master Produk anti-lag + `+ Semua Size` + paste banyak SKU), dan **Daftar SKU Freegift berurutan prioritas (`↑`/`↓`)**.
  - Saat impor pesanan baru (`perlu_dikirim`), sistem menghitung subtotal produk syarat saja secara kronologis, menarik stok fisik live **Priority 1–3** (mengecualikan virtual `OnProgress`, `Perbaikan`, `Sortir`, `Anomali`) dikurangi reservasi picking aktif (`0` byte egress bila tidak ada promo aktif atau pesanan lolos syarat), memilih 1 SKU freegift tersedia dari urutan teratas, menyuntikkannya sebagai **`item_type: 'gift', check_mode: 'scan', subtotal: 0`** (otomatis ikut Tugas Picking, Lembar Ceklis `[HADIAH]`, Label A6 `[HADIAH]`, & wajib scan packing), serta menampilkan ringkasan dan peringatan **Stok Freegift Habis/Kurang** (`[FREEGIFT HABIS/KURANG]`) di `OnlineImportPreviewModal`.

## v2.90.4 — 21 Desember 2026
- **Fix Tab Bar Terpotong (`shrink-0`) & Perapihan Modal Pengaturan Fulfilment Online (`src/components/PesananSaya/OnlineFulfilment/OnlineFulfilmentSetupModal.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - **Root Cause Garis Aktif Membelah Teks `Prioritas Store & WA`**: Container tab memakai `overflow-x-auto` di dalam modal `flex flex-col max-h-[92vh]` tanpa `shrink-0`, sehingga CSS Flexbox menyusutkan tinggi bar tab (`min-height: 0`) saat isi tab panjang dan garis `border-b-2` memotong tengah teks tab.
  - Menambahkan **`shrink-0`** pada handle mobile, header, tab bar (+ setiap tombol tab), dan footer, serta **`min-h-0`** pada body scrollable agar tab bar selalu utuh di semua tinggi layar.
  - Merapikan visual modal: ikon header dalam container `w-9 h-9 rounded-xl`, nomor urut Store memakai badge lingkaran rata tengah + kolom kode `font-mono` sejajar, tinggi & fokus input/select/tombol seragam (`py-2`, fokus ring indigo), ikon `+` pada tombol `Store`/`Nomor`, `aria-label` lengkap, `cursor-pointer`, hover halus, serta `items-end` pada grid form multi-kolom.

## v2.90.3 — 21 Desember 2026
- **Urutan Kolom Tabel Desktop Inventory `Kategori | Nama Produk | Size | SKU` & Keterbacaan Kategori (`src/components/inventory/InventoryList.tsx`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)**:
  - Menukar posisi kolom **`Kategori`** ke kolom ke-1 sebelum **`Nama Produk`** (`Kategori | Nama Produk | Size | SKU | Area | DP | Lokasi | Fisik | Dipesan | Tersedia`) agar selaras dengan urutan ekspor CSV (`buildAreaInventoryCsv`) dan DealPOS.
  - Melebarkan kolom **`Kategori`** menjadi `w-[13%] min-w-[125px]` (dengan total lebar 10 kolom tepat `100%`), mengganti `truncate` 1 baris menjadi **`line-clamp-2 break-words`** + kontras teks sedikit lebih tegas (`text-slate-600 dark:text-slate-300`), serta menambahkan tooltip **`title={group.kategori || '-'}`** saat hover agar kategori panjang seperti `CLOTHING/ONE SET/SKIRT` atau `SALE/SPECIAL CONDITIONS` terbaca jelas.
  - Mempertahankan `<td>` tanpa `overflow-hidden` agar popover rincian `Dipesan` (`position: absolute`) tetap tampil utuh.

## v2.89.1 — 21 Desember 2026
- **Fix Paginasi Tugas Picking Aktif (`229 SJ` Terpotong), Fix `sweepExpiredPickingTasksSupabase` Anti-Timeout & Perluasan Kanal, serta Pembersihan Backlog `3.565` Baris (`src/services/supabase.ts`, `src/services/pickingZoneAndAuditService.ts`, `src/components/PickingTasksView.tsx`, `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`)**:
  - **Root Cause Dashboard `229 SJ`**: `fetchPickingListFromSupabase` membatasi baris `status=neq.SELESAI` dengan `limit=1000` sehingga terpotong pada 229 SJ terbaru dari aktual **`462 SJ` (`3.792` baris)**; kini dipaginasi per `1.000` baris (`order=id.asc`, maks `10` halaman, langsung berhenti saat `< 1.000` baris).
  - **Perbaikan `sweepExpiredPickingTasksSupabase` & `autoClosePickingTasksForBatches`**:
    - Paginasi penuh `picking_list`, `manual_shipment`, dan `autoClosePickingTasksForBatches` (mengatasi cap PostgREST `1.000` baris/request).
    - Mengganti query `online_orders` `batch_id=in.(...)` yang rawan `57014 statement timeout` dengan paginasi `batch_id=not.is.null&order=id.desc` ber-*early exit* + guard `onlineScanComplete` (tidak pernah menandai yatim saat jaringan error).
    - Memperluas cakupan sweep ke `MS[A-Z0-9]*-` (termasuk `MSLMP-`), `RTR-` (`retur_barang`), `SPS-/PJM-` (`peminjaman` berstatus `Dipinjam`/`SELESAI`/`Dikembalikan`/`Batal`), `TO./SJ/DO-` (`pengecekan_sj`), `PICK-` (>7 hari), serta batch online yatim (>7 hari) dengan tag `Auto-Selesai (Manual #OUT / Lama)` (`STALE_EXPIRED_PICKING_DAYS = 7`).
    - **Proteksi Transfer Antar Gudang**: Mengecualikan mutlak prefix `RPL-`, `RP2-`, `TRK-`, `TK2-`, dan `RLK-` dari auto-close & sweep pesanan.
  - **Pembersihan Backlog Produksi Supabase (0 `#OUT` Palsu)**: Atas konfirmasi user, `3.565` baris (`430` SJ / `401` batch induk) telah ditutup aman ke `SELESAI` (`3.074` baris sudah packing/kirim/selesai/dipinjam, `8` baris 100% batal, `483` baris lama >7 hari yatim/`TO.*`/`PICK-*`), menyisakan tepat **`32 SJ` aktif (`227` baris)** yang benar-benar masih berjalan (`16` Online, `6` MS `diproses`, `1` `TO.OMP.26.12.00297`, `9` `PICK-*` 14–19 Des).

## v2.90.2 — 21 Desember 2026
- **Audit & Perbaikan Menyeluruh Filter Blok Lokasi `Blok F` vs `Rak F` Warehouse 2 (`src/utils/locationFilterUtils.ts`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`)**:
  - **Root Cause**: `BLOK_F` sebelumnya menyertakan `'F'` di `prefixes` dan `(loc.startsWith('F') && /^\d/)` di `matchesBlockId('BLOK_F')`, sehingga klik chip **`Blok F`** ikut menarik `F001..F044` (`Warehouse 2`, `44` rak total) sekaligus menyembunyikan chip **`F`** dari bar filter (`G, H` tanpa `F`).
  - **Perbaikan Strict Zero-Overlap (19 Chip, `0` Tumpang Tindih pada `577` Lokasi Live)**:
    1. **`Blok F`** kini STRICT hanya `STUDIO`, `SHOPEE`, `TIKTOK`, `IGLIVE` (`3` rak live, bukan `44`), dan chip **`F`** (`Warehouse 2`: `41` rak `F001..F044`) otomatis muncul mandiri di samping `G` dan `H`.
    2. Mengetik **`"BLOK F"`** di kotak input lokasi dilindungi (`__BLOK_F__`) agar tidak terpecah menjadi token `"F"` (`Warehouse 2`).
    3. Seluruh zona rentang bernomor multi-huruf (`KF`, `KG`, `KH`, dll.) kini mengaktifkan `alphaNumericPrefix: true`, `PERBAIKAN` strict (`CC/PMK/DF` + angka / `SORTIR` — tidak menangkap typo `CCC006`), `ON_PROGRESS` `/^(NEW|BIS)-?\d+$/`, static list (`STAGING`) exact match, serta `compileLocationFilter` menghapus `.includes()` mentah dan mengunci prefix zona (`CC`, `DF`, `PMK`, `KF`, dst.) agar `"HOPE"` tidak mencocokkan `"SHOPEE"` dan `"CC"` tidak mencocokkan `"CCC006"`.
    4. Memperbaiki otomatis `Blok F` pada `InventoryLokasiExportModal` yang memakai `LOCATION_BLOCK_OPTIONS`.

## v2.90.1 — 21 Desember 2026
- **Fix Serian Ukuran Utuh Replenish (`baseModel`), Fix Bug Pencarian `"hope top" → SHOPEE`, Anti-Lag `InventoryView` & Upgrade Rule/Skill (`rackCapacityService.ts`, `InterWarehouseReplenishModal.tsx`, `inventoryModel.ts`, `InventoryView.tsx`, `InventoryList.tsx`, `GEMINI.md`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`, `.agents/skills/wms-performance-anti-freeze/SKILL.md`)**:
  - **Fix Serian Ukuran Replenish Terpotong (`keepCompleteSizeRuns: true`)**: Sebelumnya `generateInterWarehouseTransferPlan` mengurutkan & memotong batas `80 SKU` per SKU satuan sehingga **`Anmei Top`** (`S/M` 31 pcs masuk `#42/#43`, `L` 19 pcs `#119` & `XL` 15 pcs terpotong), **`Viorica Top Blue`**, dan **`28/36` model** pecah serian. Kini kandidat dikelompokkan per **`baseModel`**, diurutkan `XS → S → M → L → XL → XXL`, tidak dipotong di tengah model, dan `InterWarehouseReplenishModal` menambah pilihan **`~80 SKU (Serian Utuh)` / `~150 SKU (Serian Utuh)` / `Semua SKU`**.
  - **Fix Bug Pencarian `"hope top"` Mencocokkan `S[HOPE]E` (`inventoryModel.ts`)**: `filterAreaRows`, `filterRows`, dan `filterLocationRows` kini mencocokkan field terstruktur (`pLower`/`skuLower`/`kategoriLower` substring, `sizeLower` eksak, `areaLower` & `locCodesLower` **eksak/prefix** tanpa memasukkan `locStr` atau label grup `"Siap Jual (Gudang Utama)"`), sehingga `"hope top"` tidak lagi menarik semua `Top` yang berada di lokasi `SHOPEE`.
  - **Eliminasi Lag Ketik `InventoryView` (~3× Pass → 1 Pass Linear)**: Memindahkan `sortAreaRows` ke **pre-sort sekali** per `(allAreaRows, sortOption)`, menambahkan `skipRowSpanRecalc: true` pada `filterAreaRows` (menghapus 2× cloning `groupRowsBySku`/`recalculateRowSpans` atas ~29.000 baris per ketikan), evaluasi keyword lebih awal sebelum kloning lokasi, debounce `120ms` pada `searchQuery` & `locationExpr`, serta `React.memo(InventoryList)`.
  - **Sinkronisasi Rule & Skill Permanen**: Menambahkan invarian pencarian terstruktur, pipeline filter anti-lag, dan serian utuh replenish ke `GEMINI.md`, `wms-inventory-area-location-comparison/SKILL.md`, dan `wms-performance-anti-freeze/SKILL.md`.

## v2.90.0 — 21 Desember 2026
- **Aturan Tunggal Kategori WH 1 & WH 2 (`A/H`, `B/G`, `C/F`, `D`, `E/I`), `SALE/SPECIAL CONDITIONS` Fallback & `Slow Moving` Dinamis (`14/30/60 Hari`, Default `60`) (`src/services/skuVelocityService.ts`, `rackCapacityService.ts`, `putawayService.ts`, `InventoryAreaLocationSetupTab.tsx`, `RackCapacityDashboard.tsx`, `TargetedReplenishModal.tsx`, `InterWarehouseReplenishModal.tsx`, `PutawayPreviewModal.tsx`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`)**:
  - **Klasifikasi Tunggal (`inferGarmentCategoryGroup`, `inferStorageCategoryGroup`, `getRackCategoryGroupForSlot`)**: Menyelaraskan seluruh engine rekomendasi ke peta WH 1 (**`A`** Dress·Set·Jumpsuit, **`B`** Bottom, **`C`** Top/Outer, **`D`** Sale/Special Conditions, **`E`** Slow Moving) dan WH 2 (**`H`** Dress·Set·Jumpsuit, **`G`** Bottom, **`F`** Top/Outer, **`I`** Slow Moving). Memperbaiki deteksi **`ONE SET / SET / SUIT / ROMPER`** (dicek **sebelum** `BOTTOM` agar `135+` SKU `CLOTHING/ONE SET/SKIRT` masuk `A/H`) serta mengenali **`SALE/SPECIAL CONDITIONS`**, **`DEFECT SALE`**, & **`SAMPLE SALE`**.
  - **Fallback `SALE/SPECIAL CONDITIONS` & WH 2**: Di/ke **WH 1** mengikuti **`D → E → I (bila aktif) → Koli WH 2`**; di/ke **WH 2** langsung diarahkan ke **Koli WH 2 aktif** (tidak ditaruh di `F/G/H/I`, `RP2-` menahan `SALE_SPECIAL` di Koli, dan `TK2-` memprioritaskan menarik keluar `SALE_SPECIAL` dari `F/G/H`).
  - **Layanan Kecepatan Jual 0-Egress DB Utama (`skuVelocityService.ts`)**: Memuat gabungan penjualan Online + Store dari snapshot `latest_heavy.json.gz` Supabase C (watermark-gated + reuse cache IndexedDB `balancing`, SWR 10 menit, **0 byte egress ke Supabase A**). **Invarian Anti-Produk-Baru**: mengecualikan `salesYtd <= 0` (`221` SKU / `4.724 pcs` koleksi baru belum launch seperti `CF26L*/BF26L*/DF26L*`) dan SKU di luar snapshot agar stok baru tidak salah dilempar ke rak `E/I`.
  - **Ambang `Slow Moving` Dapat Diubah Sewaktu-Waktu (`slowMovingWindowDays: 14 | 30 | 60`, default `60`, Schema v14)**: Tampil & tersimpan ke `rack_capacity_config_v1` dari **`InventoryAreaLocationSetupTab`** (`Prefix & Zona Rak`) maupun tombol cepat **`Slow E/I: 14h | 30h | 60h`** di dalam **`InterWarehouseReplenishModal`**, **`TargetedReplenishModal`**, dan **`PutawayPreviewModal`**. `Preset Standar WH 1/2 & Koli` kini ikut menyelaraskan label kategori standar `A–I`.
  - **Cakupan Lintas WH 1 & WH 2 + Fix Cloud Hydration**: `generateLivePutawayRoute`, `generateConsolidatedKoliRefillMoves`, `generateConsolidatedOverloadMoves`, `getScatteredSkuSummary`, dan `generateConsolidatedSkuScatteredMoves` diperluas agar mencakup rak utama aktif **WH 1 & WH 2** (bukan hardcoded `^[ABCDE]` saja); memperbaiki `fetchRackCapacityConfig` agar meneruskan `rackUnits`, `slowMovingWindowDays`, `pickingStrategies`, `pickingChannelPriorityOrder`, `reservationTtlHours`, dan `enableAutoStagingTransfer` saat memuat config dari Supabase.

## v2.89.0 — 21 Desember 2026
- **Replenish & Tarik 4 Mode (`WH 2 → WH 1`, `Koli → WH 2`, `WH 1 → WH 2`, `WH 2 → Koli`), Tag `Rak Utama` & Peran Koli, serta Status Lokasi Aktif / Non-Aktif (`rackCapacityService.ts`, `interWarehouseTransferService.ts`, `InventoryAreaLocationSetupTab.tsx`, `InterWarehouseReplenishModal.tsx`, `RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`, `PickingTasksView.tsx`, `supabase.ts`, `stockReservationService.ts`)**:
  - **2 Mode Replenish + 2 Mode Tarik (`RP2-` & `TK2-`)**: Menambahkan **`Koli → WH 2` (`RP2-`)** yang mengisi rak utama WH 2 (`F–J`) langsung dari Koli aktif (`R, V, Z, X` & `K+Prefix` seperti `KA..KJ`) dengan evaluasi stok WH 2 mandiri (data live: `505` SKU ada di Koli namun kosong di `F/G/H`, `326` SKU di antaranya Koli `≥ 6 pcs`, plus `9` SKU tipis), serta **`WH 2 → Koli` (`TK2-`)** yang juga bisa mengevakuasi stok sisa di rak yang ditandai Non-Aktif. Keempat mode menghasilkan **Tugas Picking (`picking_list`)** + **SJ A4 QR lokal `#OUT [invoice_picking]`** tanpa auto-staging `ONLINE`/`OFFLINE`.
  - **Klasifikasi Role & Tag `Rak Utama` (`storageRole`, `isMainRack`)**: Mendukung pengaturan khusus per zona (`AUTO` / `MAIN_RACK` / `ACTIVE_KOLI` / `OVERHEAD_KOLI` / `REPAIR_KOLI`) plus petunjuk otomatis prefix Koli ke depan (`K` + prefix rak, mis. `A → KA001–KA004`, `I → KI001–KI004`). Standar baku: Rak Utama **WH 1 (`A–E`)** & **WH 2 (`F–J`)**, Koli Stok Aktif (**`R, V, Z, X`**), Koli Atas (**`K+Prefix`**), Koli Perbaikan (**`CC, DF, PMK, SORTIR, TRANSIT`** — selalu dikecualikan dari replenish/picking).
  - **Lokasi Aktif / Non-Aktif Penuh & Parsial (`isActive`, `inactiveRanges`, `parseInactiveLocationsSet`)**: Mendukung penonaktifan satu zona penuh (mis. `I001–I048`, `J001–J048`) maupun rentang sebagian dalam zona aktif (mis. `F025-F048`, `25-48, 50`) serta lokasi spesifik (`overrides`). **Invarian Anti-Stok-Tersembunyi**: lokasi non-aktif yang **kosong (`0 pcs`)** disembunyikan 100% dari kapasitas, `%`, grid, tabel, & replenish; lokasi non-aktif yang masih memiliki stok fisik (mis. `F025..F037` `463+ pcs`) tetap tampil berbadge **`NON-AKTIF`** agar tidak pernah hilang, namun dikecualikan dari hitungan kapasitas & target replenish.
  - **Preset 1-Klik Aman (`InventoryAreaLocationSetupTab.tsx`)**: Menambahkan tombol **`Preset Standar WH 1/2 & Koli`** dengan konfirmasi inline (tidak menimpa DB diam-diam) yang menandai `A–E` & `F–H` sebagai `Rak Utama`, menambahkan `I–J` (`Non-Aktif`, `WH 2`), menandai `R/V/Z/X` (`Koli Aktif`), `KA–KJ` (`Koli Atas`), serta `CC/DF/PMK/TRANSIT` (`Koli Perbaikan`).

## v2.88.2 — 21 Desember 2026
- **Perjelas Label Tag Scan Out via WA Grup pada Pesan Picking (`src/utils/waPickingFormatter.ts`, `.agents/skills/wms-print-receipt-documents/SKILL.md`)**:
  - Mengubah teks header dari `Scan WA:` menjadi **`Tag Scan Out WA:`** dan footer (untuk daftar `>= 4` item) dari `Selesai ambil? Scan tag:` menjadi **`Tag Scan Out via WA Grup:`** agar operator tidak salah mengira tag `#OUT [invoice_picking]` cukup dibalas tanpa melakukan scan out barang di grup WA.

## v2.88.1 — 21 Desember 2026
- **Perapian Terpadu Format Pesan WhatsApp Picking Batch (`src/utils/waPickingFormatter.ts`, `onlineFulfilmentService.ts`, `gasManualShipment.ts`, `igLiveService.ts`, `pickingZoneAndAuditService.ts`, `.agents/skills/wms-print-receipt-documents/SKILL.md`)**:
  - **Root Cause Tampilan WA Tidak Rapi di Layar HP**: Sebelumnya pesan WA picking Online/Manual/IG Live/Blok F memakai format baris tunggal padat tanpa jeda antar rak, menampilkan `#10 – #10` saat hanya 1 pesanan, menggabungkan status kosong menjadi label rancu `📍 Rak STOK KOSONG` / `📍 Rak KOSONG (TERPAKAI BATCH LAIN)`, dan menyebabkan `[#10]` / `pcs` terpotong ke baris berikutnya di layar mobile.
  - **Formatter Terpadu `formatWaPickingBatchMessage` (0-Byte Egress)**: Menyatukan `generateOnlinePickingWaMessage`, `generateManualPickingWaMessage`, pesan Blok F inline di `commitManualBatchPicking`, `generateIgLivePickingWaMessage`, dan pesan Blok F susulan di `pickingZoneAndAuditService.ts` dengan format pohon (*tree*) ringkas ramah font proporsional WA mobile:
    1. **Header rapi**: `Urut: *#10*` (bukan `#10 – #10` saat 1 pesanan), ringkasan `pesanan / SKU / pcs`, dan `Scan WA: \`#OUT [invoice_picking]\`` (diulang di bawah bila item `>= 4` agar mudah disalin tanpa scroll).
    2. **2 Bagian Terpisah Jelas**: **`*AMBIL DI RAK*`** (dikelompokkan per lokasi dengan jeda baris kosong, label otomatis `Rak B039` / `Koli R01` / `Blok F · TIKTOK` / `Transit` / `OnProgress`) dan **`*⚠️ TIDAK ADA DI RAK*`** (item kosong / terpakai batch lain beserta kode batch penahan bila tersedia & `Stok Toko: DPM (13)`).
    3. **Pencegahan Duplikasi & Penguatan Detail Operasional**: Menghapus pengulangan `(Size)` di akhir nama produk, menyembunyikan baris `Urut:` per item pada batch 1 pesanan, menampilkan `Split:` multi-rak, `Kurang:` akurat pada item parsial, dan tetap menampilkan instruksi `✂️ ALTERATION/REPAIR → Meja Penjahit` secara eksplisit.

## v2.88.0 — 21 Desember 2026
- **Rekomendasi Replenish & Tarik Stok Antar Gudang (`WH 1 ↔ WH 2`), Tugas Picking & SJ A4 QR `#OUT`, serta Penyatuan Pusat Alat Dashboard Kapasitas (`rackCapacityService.ts`, `interWarehouseTransferService.ts`, `InterWarehouseReplenishModal.tsx`, `RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`, `PickingTasksView.tsx`, `supabase.ts`, `stockReservationService.ts`)**:
  - **Engine Rekomendasi 2 Arah 0-Byte Egress (`generateInterWarehouseTransferPlan`, `detectPrimaryAndSupportBuildings`)**: Kalkulasi murni in-memory berbasis `warehouseId` aktual (`Warehouse 1` / `gudang_1` ↔ `Warehouse 2` / `gudang_3_wh_new`, mengecualikan `Blok F`, `Perbaikan`, `OnProgress`, `Staging`, `Sortir`, & `Anomali`):
    1. **Replenish Rak Utama (`WH 2 → WH 1`, prefix `RPL-`)**: memprioritaskan SKU kosong (`0 pcs`) lalu tipis (`≤ threshold`) di `Warehouse 1` yang melimpah di `Warehouse 2` (`Kolian R/V/Z/KF/KG/KH` terlebih dulu, lalu rak `F/G/H`, opsional `+ Transit X`), menyatukan ke rak WH 1 eksisting atau cocok kategori.
    2. **Tarik dari Rak Utama (`WH 1 → WH 2`, prefix `TRK-`)**: menarik SKU berlebih di `Warehouse 1` (plus rak WH 1 `Overload > 100%`) dengan menjaga `mainKeepBuffer` tetap aman di WH 1, memprioritaskan SKU kosong/tipis di `Warehouse 2`, dengan opsi target otomatis / utamakan Koli / utamakan rak `F/G/H`.
  - **Audit Data Nyata (`6.731` Baris `stok_real_fisik`)**: Verifikasi memakai pemetaan dinamis mengonfirmasi stok seimbang (**WH 1: `14.200 pcs`**, **WH 2: `14.111 pcs`** — `8.628` Koli + `5.483` rak `F/G/H`; `228` SKU siap Replenish [`172` kosong, `56` tipis] & `101` SKU berlebih WH 1 [`89` di antaranya kosong/tipis di WH 2]). Catatan data mentah: baris `F024..F026`, `G003..G004`, `H003..H006` masih berlabel kolom DB lama `'Anomali'`, namun sudah otomatis terpetakan ke `Warehouse 2` di dashboard kapasitas.
  - **Output Ganda: Tugas Picking di App + Surat Jalan A4 QR `#OUT` Lokal (`interWarehouseTransferService.ts`)**: Membuat tugas nyata di `picking_list` (`RPL-...`, `TRK-...`, serta `RLK-...` dari panel `Saran Penataan`) dengan `invoice_picking` eksplisit (`WA...RPL...`/`WA...TRK...`/`WA...RLK...`), menyimpan peta `Rak Asal → Rak Tujuan` ke `wms_system_docs` (`rack_replenish_transfer_meta_v1`, lazy fetch hanya bila ada SJ transfer), dan mencetak SJ A4 monokrom ber-QR lokal `#OUT [invoice_picking]` + kolom `Rak Asal` & `Rak Tujuan` + `[ ] #OUT / [ ] #IN` + 3 kolom tanda tangan + salin teks WA tree format.
  - **Guardrail Picking & Staging Tanpa Auto-Transfer**: `createPickingSuratJalanSupabase` menjaga exact `fromLokasi` (tanpa rerouting lintas gedung untuk `RPL-/TRK-/RLK-`), `resolveStagingTargetForPicking` mengembalikan `null` agar transfer internal tidak masuk Staging `ONLINE`/`OFFLINE`, `isExcludedFromWarehouseRelocation` ikut mengecualikan `Staging`/`ONLINE`/`OFFLINE`, dan `PickingTasksView.tsx` menambah chip filter **`Replenish / Tarik`** + badge rute + cetak SJ A4 QR berkolom `Rak Tujuan`.
  - **Penyatuan Pusat Alat Dashboard Kapasitas (`RackCapacityDashboard.tsx` & `RackCapacityMobileView.tsx`)**: Mengumpulkan seluruh fitur yang sebelumnya tersebar menjadi **Pusat Alat Kapasitas** 3 grup rapi di Desktop (**Transfer WH 1 ↔ WH 2**, **Operasi & Penataan Rak**, **Audit, Denah & Pengaturan**) + **grid 4×2 48px** di Mobile dengan badge jumlah live SKU siap Replenish/Tarik (`0` byte egress tambahan).

## v2.87.0 — 21 Desember 2026
- **Struktur Data Karyawan Fase 1 + Fase 2: Soft-Delete, `tgl_bergabung`/`jabatan`, Zero-Leak Query Gaji/Password, Pemisahan Izin Payroll, Tipe Akun & Lokasi Kerja 3 Gedung (`tools/sql/karyawan_multi_gedung_role_fase1_2.sql`, `docs/sql/supabase_schema_hr.sql`, `src/types.ts`, `src/utils/hrLocationUtils.ts`, `src/services/permissions.ts`, `src/utils/geoUtils.ts`, `src/services/supabase.ts`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/components/SettingsModal.tsx`, `src/components/hr/KaryawanView.tsx`, `src/components/hr/RosterShiftView.tsx`, `src/components/hr/PresensiView.tsx`, `src/components/hr/HrRekapView.tsx`, `.agents/skills/wms-hr-integrity-guardrails/SKILL.md`)**:
  - **Tampil Lengkap & Soft-Delete (`KaryawanView.tsx`, `supabase.ts`)**: Menampilkan `Tgl. Bergabung` (badge kuning `Belum diisi` jika kosong), `Jabatan`, `Gedung Kerja`, dan `Status` (`Aktif`/`Nonaktif`) di mode **Tabel**, **Kartu/Grid**, dan **Ekspor CSV**, serta filter `Gedung` & `Status`; mengganti tombol hapus permanen menjadi **`Nonaktifkan Karyawan`** (`deactivateKaryawanRecord` / `reactivateKaryawanRecord`, mengisi `status_aktif=false` & `tgl_keluar`) agar histori absensi, shift, lembur, cuti, dan gaji aman dari `ON DELETE CASCADE`.
  - **Zero-Leak Query & Edit Aman (`supabase.ts`)**: Memisahkan `fetchKaryawanDirectory` (bebas `password`, `gaji_pokok`, `tunjangan`, `rate_lembur`, `saldo_kasbon`) dari `fetchKaryawanPayrollMaster` (khusus `action_hr_view_salary` / Superadmin). Mengubah `upsertKaryawanRecord` saat edit menjadi **`PATCH`** agar password kosong dan nominal gaji yang tidak disertakan tidak lagi tertimpa `'123456'` atau `0`.
  - **Pemisahan Izin HR, `account_type` & Pengetatan `isSuperadmin` (`permissions.ts`, `Sidebar.tsx`, `SettingsModal.tsx`, `HrRekapView.tsx`, `App.tsx`)**: Menambahkan izin granular `menu_hr_rekap_gaji`, `action_hr_view_salary`, `action_hr_edit_karyawan`, dan `menu_hr_roster_manage` (izin `menu_hr_approval` tidak lagi membuka `HrRekapView`/payroll). Menambahkan tipe akun eksplisit **`employee` | `store` | `shared_ops` | `admin_management`**, `hr_scope` (`none`/`self`/`warehouse`/`all`), dan `allowed_warehouse_ids` (terpersist di kolom DB + fallback JSON `_account_type`/`_hr_scope`/`_allowed_warehouse_ids` & `localStorage`), bundel otomatis HR Self-Service untuk akun `employee` (mengatasi missing access role `Tugas Picking`/`Fulfillment`/`QC`/`Scanner`/`Inventory`/`Produk`), isolasi total `store`, dan pengetatan `isSuperadmin` (hapus `role === 'admin'` & `email.startsWith('admin')`).
  - **Lokasi Kerja 3 Gedung & Geofencing Dinamis (`hrLocationUtils.ts`, `RosterShiftView.tsx`, `PresensiView.tsx`, `geoUtils.ts`)**: Menambahkan `warehouse_ids` default di `karyawan` (multi-gedung / `*` untuk `gudang_1` WH 1, `gudang_3_wh_new` WH 2, `gudang_2_blok_f` Blok F / HO), override harian `warehouse_id` di kuas & modal `RosterShiftView` (tampil chip gedung pada sel jadwal), serta tautan `PresensiLocationItem.warehouseId` di `PresensiView` agar validasi GPS otomatis mengikuti gedung jadwal shift hari itu (plus perekaman jejak `checkin_warehouse_id`, `checkin_location_id`, `checkin_distance_m`). Seluruh write/read kolom baru dilengkapi fallback otomatis sebelum migrasi SQL dijalankan.

## v2.86.2 — 21 Desember 2026
- **Nama Produk & Size di Popup Drill-Down Pembatalan/Retur, Fix Precedence Batal Pembeli+CS, & Rebuild Snapshot `77.172` Pesanan (`orderAnalyticsSnapshotCodec.ts`, `orderAnalyticsService.ts`, `OrderAnalyticsDrilldownModals.tsx`, `OrderAnalyticsDashboardTab.tsx`)**:
  - **Kolom `Produk, Size & SKU` (`OrderDrilldownModal` & CSV)**: Setiap baris pesanan di popup rincian batal/retur (dan **Export CSV**) kini menampilkan **Nama Produk**, **Size**, **SKU**, dan **Qty** hasil lookup Master Produk (`lookupProductBySku`, **0 byte egress**), serta bisa dicari langsung berdasarkan nama produk maupun ukuran.
  - **Fix Precedence `Dibatalkan oleh Pembeli` + `Paket ditarik CS`**: Pesanan seperti `Dibatalkan oleh Pembeli. Alasan: Alasan Lainnya · Paket ditarik & diamankan oleh CS` kini tetap diklasifikasikan sebagai **`Dibatalkan Pembeli`** (`buyer_payment`), tidak lagi salah masuk ke **`Dibatalkan Penjual / Internal`**.
  - **Rebuild Snapshot Live Supabase C**: Memadatkan ulang seluruh **`77.172` baris** `online_orders` (termasuk **`2.843` pesanan Shopee Juli 2026** yang baru di-import). Audit `online_import_jobs` juga mengonfirmasi `Shopee 2025-02` masih `0` baris karena file `Order.toship.20250201_20250228.xlsx` kosong (`0` baris) dan `Order.all.20250201_20250228.xlsx (+1 file)` hanya berisi `4.436` pesanan Januari 2025.

## v2.86.1 — 20 Desember 2026
- **Drill-Down Pembatalan/Retur (Harian/Mingguan/Bulanan), Atribusi Batal Internal vs Pembeli di Layanan/Kurir, & Popup Semua Kota Tujuan (`orderAnalyticsSnapshotCodec.ts`, `orderAnalyticsService.ts`, `OrderAnalyticsDrilldownModals.tsx`, `OrderAnalyticsDashboardTab.tsx`, `.agents/skills/wms-order-analytics-playbook/SKILL.md`)**:
  - **Fix Prioritas Klasifikasi Alasan Batal (`categorizeCancelReason` + `classifyCancelResponsibility`)**: Menangkap **`1.249` pembatalan `Keterlambatan / SLA Penjual`** yang sebelumnya terserap ke `Pembayaran Gagal / Kadaluarsa` karena cek `otomatis oleh sistem` terlalu awal; kini terpisah akurat antara **`Internal / Tim`** (`1.436`: `1.249` SLA penjual, `156` stok habis, `31` dibatalkan penjual/CS), **`Pembeli & Pembayaran`** (`16.722`), dan **`Kurir / Lainnya`** (`290`) — berlaku instan pada snapshot lama tanpa rebuild (**0 byte egress**).
  - **Tab `Pembatalan & Retur`**: Menambahkan strip 4 kolom klik-drilldown (`Internal / Tim`, `Pembeli & Pembayaran`, `Kurir / Lainnya`, `Pengembalian / Retur`), tabel **Breakdown Pembatalan & Retur per Hari / Minggu / Bulan**, expand variasi alasan mentah di tiap klaster, serta **Popup Modal Rincian Pesanan (`OrderDrilldownModal`)** ber-pagination 50/hal, pencarian, filter pihak, & **Export CSV (0 byte egress)**.
  - **Tab `Layanan & Kurir`**: Menambahkan rasio & jumlah batal **`Internal`** serta tombol **`Rincian Batal`** pada setiap baris **7 Tier Layanan** dan **Peringkat Ekspedisi / Kurir** untuk evaluasi performa tim vs pembeli/kurir.
  - **Semua Kota Tujuan (`AllRegionsModal`)**: Memperjelas kartu `Kota Tujuan Teratas` (`Menampilkan 10 dari N kota`) dengan tombol **`Lihat Semua (N)`** membuka popup seluruh **`559+` kota** lengkap dengan pencarian, filter provinsi, sortir, dan pagination 50/hal.

## v2.86.0 — 20 Desember 2026
- **Kompresi Snapshot Gzip Lossless Analisa Pesanan (`.json.gz`) + Auto-Delta Sync (`orderAnalyticsSnapshotCodec.ts`, `orderAnalyticsService.ts`, `OrderAnalyticsDashboardTab.tsx`, `balancingAnalyticsService.ts`, `tools/build_order_analytics_snapshot.cjs`)**:
  - **Zero-Risk & 0 Data Hilang**: Tabel operasional `online_orders` (Supabase B) **tidak diubah/dihapus 1 baris pun** sehingga seluruh flow impor, picking, lokasi rak, packing, handover kurir, pencarian arsip, dan retur tetap utuh 100%.
  - **Codec Kompak Lossless Single Source of Truth (`src/utils/orderAnalyticsSnapshotCodec.ts`)**: Format dictionary-interned tuple `CompactOrderAnalyticsSnapshotV1` (100% Qty-Only, mencakup SKU, nama/size fallback, kurir, tier, kota/provinsi, alasan batal, buyerKey, preorder flag, & tanggal WIB presisi detik) di-bundle langsung oleh browser dan CLI `tools/build_order_analytics_snapshot.cjs` via `esbuild`.
  - **Kompresi Live `74.329` Baris**: Seluruh histori `online_orders` (`65.747` Shopee, `8.405` TikTok, `171` Website, `6` WooCommerce; total `96.790 pcs`; `2026-12-12` = `827` pesanan) dikompresi dari ~`143 MB` JSON mentah → `6,59 MB` compact → **`1,92 MB` Gzip (`-98,7%` total)** di Supabase C Storage (`analytics-blobs/snapshots/order_analytics_records_v1.json.gz`, watermark `analytics_snapshots` `id = 'order_analytics_latest'`, tidak menyentuh `id = 'latest'` milik Balancing).
  - **Auto-Delta & Watermark Gate (~350B)**: Tab `Analisa` kini mengecek watermark ringan, membaca snapshot dari IndexedDB (`wms_order_analytics_snapshot_v1`, 0B jika `version_tag` sama), otomatis menarik hanya delta `updated_at > maxOnlineUpdatedAt` (`encodeURIComponent` aman untuk `+07:00`), serta mendengarkan event `wms_online_orders_updated`, `wms_manual_shipment_updated`, & `wms_ig_live_orders_updated` (debounced `800ms`, cooldown `20 dtk` saat pindah kembali ke tab Keep-Alive, 0B egress saat tab tertutup).
  - **1-Klik `Kompresi Snapshot` di UI**: Tombol outline netral muncul saat ada delta baru agar Admin dapat memadatkan update terbaru ke `.json.gz` Supabase C langsung dari browser.
  - **Fix Filter Kelas ABC B & C Kosong (`orderAnalyticsService.ts`)**: Menghapus pemotongan awal `topProducts: allProductsWithAbc.slice(0, 120)` sebelum filter kelas ABC sehingga klik **Kelas B** / **Kelas C** dan pencarian SKU kini mencakup seluruh katalog laku (tabel UI tetap menampilkan 50 baris teratas agar ringan).

## v2.85.1 — 20 Desember 2026
- **Audit & Fix Lonjakan `12/12`, Klasifikasi `handed_over`, & Aturan Mutlak 100% Qty-Only Analisa Pesanan (`orderAnalyticsService.ts`, `OrderAnalyticsDashboardTab.tsx`, `.agents/skills/wms-order-analytics-playbook/SKILL.md`)**:
  - **Root cause data `12/12` terpotong**: `online_orders` berisi `54.046` baris dan `49.352` arsip historis di-import pada `2026-12-20` (`created_at`). Query lama memfilter & mengurutkan dengan `created_at` dan membatasi `8.000`/`20.000` baris sehingga seluruh lonjakan nyata **`2026-12-12` (`827` pesanan: `761` Shopee, `58` TikTok, `8` Website; `~5×` hari normal)** terpotong menjadi `0` baris. Kini query memfilter server-side memakai **`order_created_at`** (ISO `gte`/`lt` untuk Shopee/Website/WooCommerce; `like */MM/YYYY*` untuk TikTok `DD/MM/YYYY`), memakai pagination **`order=id.asc`** (tiebreaker PK unik + dedup `${channel}:${orderNo}` untuk mencegah duplikat PostgREST), dan reuse cache otomatis saat rentang baru tercakup cache (**0 byte egress**).
  - **Fix `wms_status = 'handed_over'`**: Sebanyak `39.332` baris `handed_over` sebelumnya salah dihitung sebagai `active_open`; kini diklasifikasikan akurat sebagai `completed` bersama `shipped`, `completed`, & `delivered`.
  - **100% Qty-Only (tanpa analisa Value/Rp/AOV)**: Menghapus `revenue`, `netRevenue`, `aov`, `revenueCoveragePct`, tab grafik `Nilai`, dan kolom `Nilai Transaksi (Rp)` / `AOV (Rp)` dari layanan, UI, dan Excel export; mengganti kartu KPI ke-3 dengan **`Rata-rata / Hari`** (`ord` & `pcs/hari`).
  - **Detektor Cakupan Arsip (`missingMonthsByChannel`)**: Menampilkan peringatan otomatis (0 byte egress) bila ada bulan arsip belum terimpor (audit live menemukan Shopee kosong di `2025-02` & `2026-02..2026-09`) agar perbandingan YoY tidak menyesatkan.
- **Lock 100% Qty-Only di Analisa & Balancing Stok (`BalancingAnalyticsView.tsx`, `.agents/skills/wms-balancing-analytics-guardrails/SKILL.md`)**:
  - Menghapus tombol toggle `Nilai Rp: Tampil/Tersembunyi` serta seluruh cabang `formatIdr` / `Omzet 2026` / `Growth Omzet` / `Nilai Stok` / `Harga`, sehingga seluruh modul Analisa & Balancing fokus murni pada Qty (`pcs`), pertumbuhan Qty (`growth_qty`), & rasio distribusi (`%`). Audit live Supabase C `dry-run` lolos (`ReturnCauseSum=52427 === ReturnYTD`, `core=92.8 KB`).
- **Kejelasan Indikator Packing di Manual/Alter (`RekapOrderViews.tsx`)**:
  - Menambahkan indikator **`Pack ✓`** pada baris progres Tabel Desktop (`Pick ✓ · Label ✓ · Pack ✓`) dan merapikan baris `Sudah Packing · HH.mm` + kode `PCK-...` (tidak lagi terpotong `PCK-... ·...`) di tampilan Tabel & Kartu. Verifikasi live memastikan pesanan `#MSCPJ-261211-Z9XD` (`PCK-261211-8794`) dan `#MSLMP-261210-79S2` (`PCK-261211-6094`) sah berpindah ke **`Menunggu Pickup/Drop`** karena memiliki record packing `sesuai` di `universal_packing_records`.

## v2.85.0 — 20 Desember 2026
- **Dashboard Analisa Pesanan Menyeluruh Anti-SLOP + Playbook Permanen (`OrderAnalyticsDashboardTab.tsx`, `orderAnalyticsService.ts`, `PesananSayaView.tsx`, `.agents/skills/wms-order-analytics-playbook/SKILL.md`)**:
  - Menambahkan tab lazy-mounted **`Analisa`** di Halaman `Pesanan Saya` (diblokir mutlak untuk akun Store lewat `canAccessOrderAnalyticsTab`, 0 byte egress sampai tab dibuka).
  - Menyajikan analisa 8 pilar lintas seluruh kanal (`Shopee`, `TikTok & Tokopedia`, `Website`, `WooCommerce`, `Manual Shipment`, `Alter / Permak`, & `IG Live`): Tren Harian (+ garis *7-Day Moving Average*), Mingguan, Bulanan, dan **Perbandingan Tahun-ke-Tahun (YoY)** Jan–Des beserta perbandingan YTD adil; Distribusi **7 Tier Layanan Pengiriman** (`Instan`, `Same Day`, `Next Day`, `Reguler`, `Hemat / Ekonomi`, `Kargo`, `Ambil Toko / Lainnya`) & peringkat ekspedisi; Forensik **Pembatalan & Pengembalian** (klaster alasan batal otomatis + daftar pantau SKU batal tinggi); Analisa **Produk, Klasifikasi ABC Pareto, Kurva Ukuran (Size Mix), Kategori, & Kota Tujuan** yang diperkaya Master Produk (`lookupProductBySku`); Perbandingan lintas kanal; Metrik keranjang & retensi (`UPT`, `AOV` dengan cakupan nominal transparan, `Multi-Item %`, `PO %`, `Repeat Buyer %`); Pola beban **Hari dalam Minggu & Jam Puncak 24 Jam WIB**; serta **Export Excel 7-Sheet (`.xlsx`)**.
  - Mematuhi kebijakan Zero-Tolerance Egress (slim-column `online_orders`, jendela cepat 190 hari default dengan tombol on-demand *Muat Semua Tahun YoY*, SWR cache 10 menit, reuse cache IndexedDB/Watermark `manual_shipment` & `ig_live_orders`) dan standar visual datar Anti-SLOP (tanpa nested card, tanpa pill clutter, tanpa skor buatan AI, `tabular-nums`, dan maksimal 1 tombol solid primary).
- **Dukungan Impor Pesanan Langsung dari Arsip `.zip` & `.rar` + Multi-File Merge (`src/utils/archiveFileExtractor.ts`, `onlineFulfilmentService.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `ImportPesananIgLiveModal.tsx`)**:
  - Menambahkan ekstraktor arsip client-side `.zip` (`jszip`) dan `.rar` RAR4/RAR5 (`node-unrar-js` + WASM) mendukung arsip bersarang hingga kedalaman 2, filter otomatis berkas sistem (`__MACOSX`, `._*`), penggabungan multi-spreadsheet lewat `mergeParsedOnlineWorkbooks`, serta auto-pairing `order-invoice.xls` + `order-shipping.xls` dari dalam 1 arsip `.zip`/`.rar` pada kanal Website.
- **Auto-Tutup Tugas Picking Kadaluarsa (Aturan 3 Kondisi), Freeze Hambatan Batch & Pembersih On-Demand (`pickingZoneAndAuditService.ts`, `onlineFulfilmentService.ts`, `universalFulfilmentScanService.ts`, `gasManualShipment.ts`, `PickingTasksView.tsx`, `GEMINI.md`)**:
  - Menerapkan aturan 3 kondisi permanen untuk antrean picking yang dieksekusi manual `#OUT` via WA: (1) ≥ 1 pesanan dalam 1 batch sudah `Sudah Packing` / `Menunggu Pickup/Drop` / `Selesai / Dikirim` → tutup otomatis seluruh tugas picking aktif batch lintas semua sufiks zona (`<batch_id>`, `-BF`, `-WH2`, dst.) ke `SELESAI` (`Auto-Selesai (Packing/Kirim)`) **tanpa membuat baris `#OUT` palsu di `log_produk`** & bekukan hambatan batch; (2) 100% pesanan dalam batch `Batal` / `Pengembalian` → tutup otomatis (`Auto-Batal (Pesanan Batal)`) & bekukan hambatan; (3) batal parsial saja (0 packed) → tugas picking tetap aktif dan hanya pesanan batal/hold yang dikeluarkan dari hambatan.
  - Menambahkan tombol **`Bersihkan Kadaluarsa`** (`sweepExpiredPickingTasksSupabase`), badge **`SELESAI (MANUAL #OUT)`** / **`DIBATALKAN`**, serta menyembunyikan tombol `Lanjutkan Sisa` pada tugas auto-tutup di `PickingTasksView.tsx`.
- **Tahap `Menunggu Pickup/Drop` Manual/Alter & Pemisahan Kolom Rekap Cut-Off (`ManualShipmentTab.tsx`, `gasManualShipment.ts`, `OnlineDailyCutoffReportModal.tsx`, `onlineCutoffReportExport.ts`)**:
  - Memisahkan pesanan Manual/Alter yang sudah selesai packing ke tahap **`Menunggu Pickup/Drop`** (`Picked/Terima dari Store`) sebelum berpindah ke `Selesai` saat resi/jadwal kirim diisi, serta menyertakan pesanan batal/cancel secara default dan memisahkan kolom **`SKU`**, **`Nama Produk`**, **`Size`**, dan **`Qty`** per baris di Rekap Cut-Off (Preview, Excel, & PDF).

## v2.84.5 — 18 Desember 2026
- **Pencarian & Filter Tanggal Seluruh Arsip Rekap Scan Packing & Serah Terima Kurir + Perbaikan WIB & Watermark Count (`universalFulfilmentScanService.ts`, `UniversalPackingWorkspace.tsx`, `UniversalHandoverWorkspace.tsx`)**:
  - **Pencarian On-Demand Seluruh Arsip (`searchUniversalPackingRecords` & `searchUniversalHandoverSessions`)**: Mengatasi keterbatasan `limit=300` pada tabel `universal_packing_records` (saat ini `2.082+` baris) dan `universal_handover_sessions` agar pencarian No. Pesanan (contoh `261213R5FJK0K3`), No. Resi, No. Packing (`PCK-...`), No. SJ Kurir (`SJ-KRR-...`), Penerima, Petugas, SKU (`expected_items=cs`), maupun filter tanggal langsung menelusuri seluruh arsip di Supabase B dengan debounce `450ms`, cache 15 detik, dan batas hasil `200` baris (tanpa polling).
  - **Fix Filter Tanggal WIB (`formatUtcToWibYmd` & `getWibDateUtcRange`)**: Memperbaiki `completed_at.startsWith(filterDate)` (UTC) ke zona waktu WIB (`UTC+7`) sehingga paket yang selesai di-packing jam `00:00–06:59 WIB` tidak meleset ke H-1.
  - **Fix Bug Watermark `totalCount` (`fetchUniversalPackingRecords` & `fetchUniversalHandoverSessions`)**: Menyimpan `wmProbe.totalCount` asli tabel ke cache & IndexedDB alih-alih `list.length` (`300`), sehingga *Watermark Gate* kembali hemat egress (`~150B`) saat total transaksi melebihi 300 baris.

## v2.84.4 — 17 Desember 2026
- **Sinkronisasi Cetak Ulang Lembar Picking A4 dengan Status `Dipesan` (Semua Modul), Opsi Generate Ulang `PENDING`, & 1-Klik `Lepas 1 SJ` (`stockReservationService.ts`, `InventoryList.tsx`, `InventoryView.tsx`, `DistribusiPickingModal.tsx`, `onlineFulfilmentService.ts`, `OnlineReprintBatchModal.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `ManualReprintBatchModal.tsx`, `ManualShipmentTab.tsx`, `IgLiveReprintBatchModal.tsx`, `IgLiveTab.tsx`)**:
  - **Sinkron Lokasi Terkunci vs Generate Ulang di SEMUA Modul Pencetak Picking A4**:
    1. **Pengecekan SJ / Refill Store & Keranjang Order Inventory** (`DistribusiPickingModal.tsx`)
    2. **Marketplace Online — Shopee, TikTok, Website & WooCommerce** (`OnlineReprintBatchModal.tsx`, `resolveOnlineReprintPickingBlocks` di `onlineFulfilmentService.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`)
    3. **Manual Shipment & Alter** (`ManualReprintBatchModal.tsx`, `ManualShipmentTab.tsx`)
    4. **IG Live** (`IgLiveReprintBatchModal.tsx`, `IgLiveTab.tsx`)
  - Saat cetak ulang Picking A4, default **`Pakai Lokasi Terkunci Saat Ini`** langsung membaca lokasi dari `picking_list` via `fetchLockedPickingLocationsForSjs` (termasuk pecahan split gedung `-WH2` / `-BF`) sehingga kertas cetak 100% sinkron dengan status `Dipesan` tanpa menggandakan kunci.
  - Opsi kedua **`Generate Ulang Lokasi & Update Dipesan`** (otomatis diblokir jika SJ sudah mulai dipick / `SELESAI`) menghitung ulang rak prioritas terbaru, mengganti baris `PENDING` di `picking_list` dengan tetap mempertahankan `invoice_picking` QR `#OUT`, serta memperbarui kunci `Dipesan` secara konsisten (sekaligus memperbaiki *self-collision* Level 1 Fallback di `resolveLocationsWithLevel1ReservationFallback` dengan mengecualikan kunci milik `noSj` itu sendiri).
  - **1-Klik `Lepas 1 SJ` Penuh (`releaseFullSjReservationLock` + `InventoryList.tsx`)**: Menambahkan tombol **`Lepas 1 SJ`** di samping **`Lepas SKU Ini`** pada popover rincian `Dipesan` di Inventory untuk membebaskan seluruh kunci `Dipesan` milik satu `no_sj` aktif sekaligus (`status != SELESAI`) tanpa menghapus histori mutasi.

## v2.84.3 — 17 Desember 2026
- **Hapus Awalan `Size |` Saat Produk Tanpa Warna di Stiker QR Thermal (`thermalBarcodeEngine.ts`, `SingleThermalLabel.tsx`, `KatalogBarcodeModal.tsx`)**:
  - Menghilangkan teks fallback **`Size | `** pada baris varian stiker QR ketika produk tidak memiliki warna terpisah (`color` kosong), sehingga varian seperti **`Cherry Blossom`**, **`Pink Ribbon`**, atau size tunggal **`S`** tampil bersih langsung tanpa imbuhan `Size |` di preview maupun hasil cetak thermal (**0 byte Supabase egress**).

## v2.84.2 — 17 Desember 2026
- **Tampilkan `Dipesan` Semua Lokasi (`DF/CC/PMK/SORTIR`), Mapping Staging Order Inventory & Split Cetak Picking A4 per Gedung (`InventoryList.tsx`, `stockReservationService.ts`, `onlineFulfilmentService.ts`)**:
  - **Kolom `Dipesan` Semua Lokasi (`InventoryList.tsx`)**: Menampilkan angka kunci `Dipesan` (+ rincian pengunci & tombol 1-klik **`Lepas Kunci`**) untuk seluruh lokasi berstok termasuk area Perbaikan (`DF`, `CC`, `PMK`, `SORTIR`) yang diorder manual lewat Keranjang Inventory, sementara kolom `Tersedia` tetap menampilkan `Jangan Pick`.
  - **Pemetaan Staging Order Inventory (`stockReservationService.ts`)**: Memperjelas rute `resolveStagingTargetForPicking` berdasarkan *Tujuan / Keperluan*: **`Refill Store` / `Bazaar & Event`** masuk Staging **`OFFLINE`** (keluar saat Pengecekan SJ selesai), **`Marketplace` / `Online`** masuk Staging **`ONLINE`** (keluar saat Scan Packing / Handover Kurir), sedangkan **`Peminjaman SPS`** tetap simpel tanpa auto-stage (menunggu `#IN` manual di lokasi terkait).
  - **Split Tugas & Cetak Picking A4 per Gedung (`commitOnlineBatchPicking` di `onlineFulfilmentService.ts`)**: Ketika opsi **Split Tugas Picking per Gedung** diaktifkan, setiap gedung (`WH 1`, `WH 2 -WH2`, `Blok F -BF`, dst.) otomatis mendapat Tugas Picking tersendiri (`invoice_picking` QR `#OUT` terpisah), grup WA tujuan masing-masing, serta lembar **Cetak SJ Picking A4 terpisah per gedung** lengkap dengan batch ID, kode gedung, dan nomor urut pesanan (`#1..#N`).

## v2.84.1 — 17 Desember 2026
- **Atomic Hard-Lock Picking Multi-Jalur (`Level 2 SQL RPC` + `Level 1 Fallback`) & Perapian Chip Blok `Staging` (`atomic_picking_reservation_rpc.sql`, `stockReservationService.ts`, `supabase.ts`, `locationFilterUtils.ts`)**:
  - **Level 2 Atomic Hard-Lock RPC (`tools/sql/atomic_picking_reservation_rpc.sql`)**: Menambahkan fungsi PostgreSQL `reserve_and_create_picking_batch` berbasis `pg_advisory_xact_lock` per-SKU berurutan alfabetis (anti-deadlock) agar balapan pembuatan tugas picking serentak antar jalur **Online**, **Manual/Retur**, **Peminjaman**, dan **Surat Jalan Store** dieksekusi atomik di server (~1–3 KB per batch, nol polling).
  - **Dual-Mode Seamless Fallback (`tryAtomicPickingBatchRpc` + `resolveLocationsWithLevel1ReservationFallback` di `createPickingSuratJalanSupabase`)**: Otomatis memakai RPC atomik bila tersedia di Supabase dan langsung beralih ke **Level 1 Live Reservation Check** (`fetchActiveBinReservations` + pengalihan otomatis rak terbentur ke rak cadangan berikutnya) jika fungsi SQL belum dipasang.
  - **Perapian Chip Filter Blok Lokasi `Staging` (`locationFilterUtils.ts`) & Fix Kolom `sisa_stok` (`stockReservationService.ts`)**: Membersihkan tanda kurung pada `z.zoneName` sehingga chip blok lokasi bawah tampil rapi **`Staging`** (bukan `Area Staging (`), serta memastikan query live Anti-Minus Guard Staging membaca kolom `sisa_stok` pada `stok_real_fisik`.

## v2.84.0 — 17 Desember 2026
- **Matriks Prioritas Picking Multi-Gedung, Tabel Inventory Per-Lokasi ATP (`Fisik · Dipesan · Tersedia`) & Sistem Staging `ONLINE`/`OFFLINE` (`supabase.ts`, `rackCapacityService.ts`, `pickingAllocationEngine.ts`, `stockReservationService.ts`, `pickingZoneAndAuditService.ts`, `universalFulfilmentScanService.ts`, `DistribusiStoreTab.tsx`, `InventoryAreaLocationSetupTab.tsx`, `InventoryView.tsx`, `InventoryList.tsx`)**:
  - **Restore Point Aman Sebelum Perubahan**: Membuat dan mendorong tag Git `restore-point-pre-picking-atp-staging` + panduan rollback di `docs/blueprints/RESTORE_POINT.md` beserta *Master Kill-Switch* `enableAutoStagingTransfer`.
  - **Matriks Prioritas Picking Multi-Gedung & Sub-Tab `Prioritas Picking` (`rack_capacity_config_v1` Schema v13)**: Menambahkan konfigurasi per jalur (`online`, `sj_store`, `peminjaman`, `manual_retur`) di `InventoryAreaLocationSetupTab.tsx` (urutan Gedung + `Tarik Store` + `Alternatif Perbaikan (Wajib QC)`, toggle `OnProgress` ikut Prioritas 1 di masing-masing gedung, opsi **Split Tugas Picking per Gedung**, urutan kode rak `RACK_ASC`, Prioritas Antar Jalur, TTL kunci `Dipesan` default `24 jam`, & tombol Master Kill-Switch Staging); diimplementasikan di `pickingAllocationEngine.ts` (0 byte egress) & `pickingZoneAndAuditService.ts` (`buildingBuckets`).
  - **Area `Staging` (`ONLINE`, `OFFLINE`) — DO NOT PICK + Auto-Transfer & Idempotent Exit (`stockReservationService.ts`)**: Token `ONLINE` & `OFFLINE` dipetakan ke Area **`Staging`** (`priority = 6` **Jangan Pick** sehingga mustahil memicu loop picking, kapasitas tak terbatas, masuk komparasi `Siap Jual / MAP`). Setelah picker `#OUT` di `completePickingSuratJalanSupabase`, barang Online/Manual/Alter/Retur otomatis `#IN` ke `ONLINE` dan SJ Store ke `OFFLINE` (Peminjaman tetap simpel menunggu scan `#IN` manual). Keluar otomatis via `triggerIdempotentStagingExit` (idempoten + **Anti-Minus Guard**) saat Scan Packing / Handover Kurir (`ONLINE`) dan Pengecekan SJ Submit Selesai (`OFFLINE` — item salah ambil dibiarkan tetap di `OFFLINE` untuk Putaway Balik).
  - **Tabel Inventory Per-Lokasi dengan 4 Kolom Produk Terpisah (`InventoryList.tsx`)**: Mengubah tabel Desktop menjadi 10 kolom (`Nama Produk | Kategori | Size | SKU | Area | DP | Lokasi | Fisik | Dipesan | Tersedia`) dengan 1 baris per lokasi (`rowSpan` SKU, DP, & Area), rincian pengunci klik-buka + 1-klik **`Lepas Kunci`**, serta badge `Staging`/`Jangan Pick` agar stok meja packing tidak disalahartikan sebagai stok siap pick.

## v2.83.6 — 17 Desember 2026
- **Tambah Opsi `A6 · 2 QR (Besar)` & Proteksi Halaman Akhir di `CetakLokasiRakTab.tsx`**:
  - Menambahkan tombol format **`A6 · 2 QR (Besar)`** (`a6_2`, 2 label besar atas–bawah per lembar A6) dan mengurutkan 4 preset A6 (`1`, `2`, `4`, `6`) secara rapi di panel **Ukuran Kertas & Format Stiker**.
  - Menambahkan aturan CSS `.a6-sheet:last-child { page-break-after: auto; break-after: auto; }` agar tidak ada halaman kosong di akhir cetakan A6 (**0 byte Supabase egress**).

## v2.83.5 — 17 Desember 2026
- **Format Inline `Warna | Size` Pada Stiker QR Thermal (`thermalBarcodeEngine.ts`, `SingleThermalLabel.tsx`, `KatalogBarcodeModal.tsx`)**:
  - Mengubah baris varian & ukuran pada stiker QR 2D (`50×20mm` / `104×20mm` & potret `20×50mm`) dari tata letak terpisah dengan kotak bingkai rata kanan menjadi format inline rapi **`Warna | Size`** (contoh: `Pink | S`, atau `Size | S` bila produk tidak memiliki warna terpisah) secara 1:1 WYSIWYG di preview maupun hasil cetak thermal.
  - Menambahkan auto-fit font pada `getAutoQrTextMetrics` berbasis `variantText` (minimum `5.0pt`) dengan proteksi `flex-shrink: 0` pada pemisah `|` dan token size (`font-weight: 800`) agar ukuran tidak pernah terpotong pada nama warna panjang (**0 byte Supabase egress**).

## v2.83.4 — 17 Desember 2026
- **Popup `Pratinjau Sekat / Koli` di `Tampak Rak` Bebas Digeser (`RackVisualElevationView.tsx`, `DraggableFloatingBubble.tsx`)**:
  - Menambahkan opsi `dragFromHandleOnly` pada `DraggableFloatingBubble` sehingga drag hanya dimulai dari elemen bertanda `data-drag-handle="true"` (tombol/link/input tetap klik normal, dan `touch-none` tidak memblokir scroll daftar SKU di mobile/tablet).
  - Merender popup **Pratinjau Sekat / Koli** di `RackVisualElevationView` melalui `createPortal(..., document.body)` + `DraggableFloatingBubble` (`storageKey="rack_visual_quick_inspect"`, posisi default `bottom-right` offset `{ x: 20, y: 88 }` agar tidak menutupi sidebar kiri maupun tab dok bawah, `z-[46]`, mendukung tutup tombol `Esc`), lengkap dengan `BubbleDragHandle` di header popup untuk geser bebas serta klik 2× header untuk reset posisi (**0 byte Supabase egress**).

## v2.83.3 — 17 Desember 2026
- **`Tampak Rak` Kubus Baju 3D, Filter Kepadatan Spasial & Panel Pratinjau Sekat (`RackVisualElevationView.tsx`)**:
  - Memperbarui bingkai unit bernuansa indigo (`rounded-[20px]`, enclosure `border-indigo-500/25`), kubus sekat lebih lega (`h-[72px]`) berisi tumpukan lipatan baju 3D beraksen lipatan putih (`ShelfCubbyFoldStack`), dan slot kosong berbingkai garis putus-putus bersih.
  - Menambahkan filter kepadatan spasial (**`Semua`** | **`≥ 75% Padat`** | **`< 50% Longgar`** | **`Kosong`**) yang meredupkan rak non-target (`opacity-20`) tanpa mengacak posisi peta rak.
  - Menambahkan pratinjau kubus isi di kartu wadah **`Koli / Box`** (`Perbaikan`, `Kolian`, `Transit`) serta panel melayang **Pratinjau Sekat / Koli** di kiri-bawah (aman dari Bubble Chat kanan-bawah) lengkap dengan *swatch* warna produk, daftar SKU & qty, dan tombol **`Buka Detail & Aksi Rak`**.

## v2.83.2 — 16 Desember 2026
- **Lipatan Baju Warna Produk Aktual & Papan Rak Hangat di `Tampak Rak` (`RackVisualElevationView.tsx`)**:
  - Mempertahankan penuh arsitektur kartu & proporsi tema WMS **`v2.83.1`** sambil memadukan elemen taktil terbaik dari referensi rak storage fisik (`extractGarmentColorHex`, `buildBayFoldStacks`, `ShelfBayFoldedStack`).
  - Kompartemen rak (`h-[50px]`) kini memiliki kedalaman rak halus, tepi papan kayu hangat (`#c29b73`/`#7c5e3f`) dengan garis indikator status kapasitas tersemat di papan, serta hingga `6` lapis lipatan kain 3D yang mewarisi **warna produk aktual** dari `slot.items` (0-byte egress).
  - Menambahkan legenda ringkas + toggle segmen **`Warna Produk`** | **`Warna Status`** di bar atas, serta aksen tape kraft halus dan strip mini swatch warna isi produk pada kartu wadah **`Koli / Box`**.

## v2.83.1 — 16 Desember 2026
- **Perapian Visual `Tampak Rak` & Kartu `Koli / Box` Sesuai Tema WMS (`RackVisualElevationView.tsx`)**:
  - Mendesain ulang tampilan **`Tampak Rak`** agar menyatu penuh dengan desain sistem WMS Inventory (kartu `bg-white dark:bg-[#131d31]` lembut, rangka rak arsitektural tipis `border-slate-300/600` menggantikan garis hitam keras, serta grid proporsional 2–4 unit `md:grid-cols-2 2xl:grid-cols-3 min-[2000px]:grid-cols-4`).
  - Mengganti clipart SVG tumpukan & kotak putus-putus dengan kompartemen **`ShelfBayFoldedStack`** minimalis (lapisan lipatan kain rapi bertingkat sejajar warna status `emerald`/`amber`/`rose` tanpa stroke gelap) dan progress bar kapasitas per susun.
  - Merapikan dek **Koli Atas** agar sejajar presisi di atas unit rak serta menyelaraskan kartu wadah **`Koli / Box`** (`Perbaikan`, `Kolian`, `Transit`) dengan gaya kartu Grid Kapasitas WMS.

## v2.83.0 — 16 Desember 2026
- **Visualisasi `Tampak Rak`, Pemetaan Koli Atas (3/4 Sekat), Koli Semantik Hibrid & Wadah Koli/Box (`RackVisualElevationView.tsx`, `RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`, `InventoryAreaLocationSetupTab.tsx`, `TargetedReplenishModal.tsx`, `rackCapacityService.ts`, `supabase.ts`)**:
  - **Visualisasi `Tampak Rak` (`VISUAL`)**: Menampilkan struktur elevasi unit rak 4 susun atas-ke-bawah (`A001` paling atas -> `A004` paling bawah) dengan opsi **4 sekat** maupun **3 sekat**, baris **Koli di atas rak** (`R001–R004` atau `KF001–KF004`) sejajar di atas setiap unit, serta animasi SVG tumpukan baju terlipat (`RackBayGarmentSvg`) yang tinggi isinya proporsional terhadap persentase kapasitas.
  - **Tipe Wadah `Koli / Box` (`StorageContainerType: 'RACK' | 'KOLI_BOX'`)**: Zona seperti `Perbaikan` (`CC`, `PMK`, `DF`, `SORTIR`), `Kolian`, dan `Transit` dapat dikonfigurasi sebagai wadah **Koli / Box** (`KoliBoxFillSvg`), tampil dengan label **`Koli CC001` / `Koli DF024`** di visualisasi `Tampak Rak` maupun panel detail rak.
  - **Setup Susunan Rak & Koli Atas (`RackUnitConfig`, skema v12 `rack_capacity_config_v1`)**: Tab baru **`Susunan Rak & Koli`** di modal Setup Kapasitas dengan tombol **`Auto-Susun Unit & Koli`**, editor jumlah sekat (`3` atau `4` kolom per unit), dan pemetaan kode Koli di atas tiap unit rak.
  - **Koli Semantik Hibrid (Opsi C) & Prioritas Replenish Koli Atas**: `getAreaFromLokasi` & `rackCapacityService.ts` mengenali kode koli semantik `K[A-Z]\d+` (`KA001`, `KF001`, `KG001`, dst.) sebagai `Kolian` berdampingan dengan `R/V/Z`, mendaftarkan slot Koli atas secara otomatis di `computeAllRackSlots`, serta memprioritaskan stok dari Koli yang berada tepat di atas rak target saat menghitung **`Isi dari Koli`** (`generateTargetedRackReplenishPlan` & `TargetedReplenishModal` dengan badge **`Koli Atas Rak`**).

## v2.82.2 — 16 Desember 2026
- **Minimize Modal Upload Data DealPOS (`BalancingUploadModal.tsx`)**:
  - Menambahkan tombol **Perkecil** (`Minimize2`) di header modal (selalu aktif bahkan saat upload sedang berjalan) dan tombol **`Perkecil`** di footer selama `isProcessing`, serta merender via `createPortal(..., document.body)` agar user bisa meminimalkan jendela ke **floating bubble** (`DraggableFloatingBubble`, bisa digeser & pindah tab desktop) sambil memantau progres pemrosesan/kompresi Gzip/unggah ke Supabase C secara langsung.

## v2.82.1 — 16 Desember 2026
- **Batasi Update Resi Manual di Tab `Semua Pesanan` Khusus Kanal Non-Otomatis (`unifiedOrdersService.ts`, `AllOrdersUnifiedTab.tsx`)**:
  - Menyembunyikan tombol **`Isi Resi` / `Ubah Resi`** serta memblokir mutasi resi manual untuk pesanan **Shopee** dan **TikTok & Tokopedia** (karena kedua marketplace tersebut menggunakan nomor resi otomatis dari sistem ekspedisi/impor).
  - Input/update resi manual tetap aktif penuh untuk kanal yang membutuhkannya: **Manual Shipment**, **Alter / Permak (`AR-`)**, **Retur Barang (`RTR-`)**, **Website**, **WooCommerce**, dan **IG Live**.

## v2.82.0 — 16 Desember 2026
- **Tab Gabungan `Semua Pesanan` Lintas Kanal & Retur + Update Resi Langsung (`PesananSayaView.tsx`, `AllOrdersUnifiedTab.tsx`, `unifiedOrdersService.ts`)**:
  - **1 Layar Gabungan 8 Kanal**: Menambahkan tab **`Semua Pesanan`** di posisi paling depan Halaman Pesanan (`PesananSayaView.tsx`) yang menyatukan **Manual Shipment**, **Alter / Permak (`AR-`)**, **Shopee**, **TikTok & Tokopedia**, **Website**, **WooCommerce**, **IG Live**, dan **Retur Barang (`RTR-`)** ke dalam 1 antarmuka `Tabel` (Desktop) / `Kartu` (Mobile) berpaginasi 50 baris/halaman, lengkap dengan filter **Fase Terpadu**, filter **Kanal**, filter periode/ekspedisi/status resi, pencarian multi-kata, **Cari Arsip Lama** on-demand, Ekspor CSV gabungan, Modal Detail, & pintasan **`Buka di Tab Asli`**.
  - **Update Resi Langsung Lintas Kanal (`updateUnifiedOrderResi`)**: Mendukung input/ubah nomor resi langsung dari tab `Semua Pesanan` untuk setiap kanal (Marketplace menjaga alur 5 tahap & mencatat `manual_edit_logs`, Manual/Alter via `updateShipmentResi`, IG Live ke Supabase + GAS, dan Retur Barang ke `retur_barang` + opsional No. Invoice Return).
  - **Tab Default & Pembatasan Ketat Akun Store**: Tab `Semua Pesanan` menjadi tab default saat membuka menu Pesanan bagi akun non-Store multi-kanal (`canAccessUnifiedAllOrdersTab`), sedangkan **akun Store (`isStoreAccountSession`) diblokir total (`[]` / `false`)** sehingga tidak pernah melihat tab gabungan maupun memuat data lintas kanal lain, serta langsung mendarat di tab `Store` (`manual_shipment`).

## v2.81.0 — 16 Desember 2026
- **Rekomendasi Replenish Rak Kosong / Longgar Terpilih dari Koli (`rackCapacityService.ts`, `TargetedReplenishModal.tsx`, `RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`)**:
  - **Target-Rack-First Replenish Engine (`isReplenishTargetSlot`, `generateTargetedRackReplenishPlan`)**: Menghitung secara **0-byte egress** di memori produk mana saja dari **Koli (`R/V/Z`)** (opsional sertakan **Transit `X`**) yang stoknya di rak picking utama **kosong (`0 pcs`)** atau **tipis (`<= threshold`)** untuk dimasukkan khusus ke rak-rak yang dipilih user, dengan prioritas: SKU kosong rak utama didahulukan, serian ukuran dari model sama (`normalizeBaseProductNameForGrouping`) disatukan ke rak yang sama, cocok kategori zona rak, serta aman terhadap `reservedSourceQtyMap`, `reservedDestQtyMap`, dan plafon kapasitas rak tujuan.
  - **Integrasi Multi-Select & Detail Rak (`RackCapacityDashboard`, `RackCapacityMobileView`)**: Menambahkan tombol **`Pilih Kosong`** & **`Isi dari Koli`** pada sticky multi-select action bar (Desktop & Mobile), serta tombol **`Replenish dari Koli`** pada panel detail rak satuan (header desktop, body rak kosong, dan action bar bawah mobile).
  - **Modal Pratinjau & Eksekusi (`TargetedReplenishModal.tsx`)**: Menyediakan kontrol cepat live (`Kosong (0)` / `≤ 3` / `≤ 5` / `≤ 10`, batas per SKU, plafon `%`, toggle sumber `Koli Saja` / `Koli + Transit`, toggle `Sesuai Kategori` / `Semua Kategori`, tampilan `Per Rak Tujuan` / `Per Rak Koli`), checklist + edit qty per baris, lalu aksi **`Masuk Daftar Tugas Picker (WA / A4)`** atau **`Mulai Tugas Putaway`** (memvalidasi stok live via `fetchLivePutawaySourceStock` tepat saat tugas dibuat).

## v2.80.8 — 16 Desember 2026
- **Sembunyikan Variasi di Luar Batas Warna & Sinkronkan Hitungan `Display LIVE` (`LiveDisplayTab.tsx`)**:
  - **Sembunyikan Default `colorExcluded`**: Baris bertanda `Diluar Batas Warna` (seperti saat `Warna Gantung: Maks. 1`) sekarang otomatis disembunyikan secara default agar tidak membingungkan tim dengan status `Perlu Dilengkapi`.
  - **Hitungan Akurat & Konsisten (`available / total` & `N kurang`)**: `studioStats` dan `sectionDataMap` sekarang menghitung total efektif hanya dari item yang masuk batas warna aktif (`available + missing === total`, mis. `22/31 tersedia · 9 kurang` bukannya `22/46 tersedia · 9 kurang`).
  - **Toggle Opsional & Status Netral**: Menyediakan tombol pill `+N warna lain disembunyikan` di header tabel jika sewaktu-waktu ingin mengintip variasi lain yang disembunyikan, dan menampilkan status netral **`Diluar Batas`** (bukan `Perlu Dilengkapi`).

## v2.80.7 — 16 Desember 2026
- **Pewarisan Gedung & Zona Resmi untuk Lokasi di Luar Rentang Nomor (`rackCapacityService.ts`, `RackCapacityDashboard.tsx`)**:
  - **Root-Cause Kebocoran ke `Warehouse 1`**: Di `computeAllRackSlots()` (Step 5), lokasi fisik yang nomornya melewati rentang konfigurasi (contoh `CC011–CC022` melewati `CC 1–10`, atau `BELT002` di luar daftar statis `BELT`) sebelumnya langsung jatuh ke fallback `inferZoneForUnmappedLocation` + `getDefaultWarehouseIdForZone`, sehingga tetap masuk ke **`Warehouse 1`** dan menciptakan zona duplikat `Area Perbaikan — Cuci (CC001 - CC020)` serta `Area Aksesoris (Belt / Box / Gift)` walaupun pengguna sudah memindahkan `Area Perbaikan Noda` ke **`Warehouse 2`**.
  - **Perbaikan `matchedZone` Step 5 (`rackCapacityService.ts`)**: Sebelum memakai fallback default, sistem mencocokkan lokasi ke `config.zones` (berdasarkan `zoneId`, prefix terpanjang, atau area zona tunggal) agar lokasi tersebut mewarisi `warehouseId`, `zoneName`, warna, dan kapasitas milik zona resmi pilihan user.
  - **Indikator Perubahan Belum Disimpan (`RackCapacityDashboard.tsx`)**: Menambahkan teks peringatan amber dan highlight tombol **`Simpan Semua Perubahan Zona`** saat `draftZones` berbeda dari `config.zones` agar perubahan dropdown `Penempatan Gudang` di modal Setup tidak terlewat disimpan.

## v2.80.6 — 16 Desember 2026
- **Perbaikan Handoff `Ajukan Pinjam` Display LIVE → Form Peminjaman & Konsolidasi Filter Mobile (`LiveDisplayTab.tsx`, `PeminjamanView.tsx`)**:
  - **Keterangan `Keperluan Peminjaman` Spesifik & Anti-Stale**: `handleBorrowBatchForSection` sekarang membaca tipe display aktif (`Display Gantung`, `Display Stock`, atau `Display Gantung & Stock`) beserta lokasi studio (`Shopee`, `TikTok`, `IG Live`, `Studio`), dan `formatBorrowKeperluanLabel` selalu mengisi `Keperluan` menjadi mis. `Lengkapi Display Stock TikTok` / `Lengkapi Display Gantung Shopee` (bukan tertahan pada teks lama `Lengkapi Display Shopee`).
  - **Konfirmasi Anti-Akumulasi `2 pcs` (`pendingBorrowImport`)**: Saat Cart Form Peminjaman sebelumnya masih terisi dan belum disubmit, klik `Ajukan Pinjam` kini memunculkan konfirmasi **`Ganti Daftar Pinjam`** (mengganti isi cart agar qty tidak mengganda menjadi `2 pcs` + memperbarui `Keperluan`) vs **`Gabungkan (Tanpa Gandakan SKU)`** vs **`Batal`**. Untuk klik `Pinjam` satuan pada keperluan yang sama, SKU yang sudah ada di cart tidak lagi digandakan secara diam-diam.
  - **Filter Mobile `Display LIVE` Lebih Rapi (`Slide-Up Bottom Sheet`)**: Menyederhanakan toolbar mobile (`sm:hidden`) agar tidak bertumpuk ramai dengan memindahkan filter `Tipe Display`, `Status Stok`, `Kategori`, `Grup Kategori`, `Urutkan`, `Batas Warna`, dan `Daftar / Campaign Baru` ke dalam **Slide-Up Bottom Sheet** tombol **`Filter`** di samping kolom pencarian, lengkap dengan ringkasan filter aktif & tombol `Reset`.

## v2.80.5 — 16 Desember 2026
- **Kartu Area Dinamis Berbasis Setup & Penghapusan Tampilan Ganda (`RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`)**:
  - **Root-Cause Sebelumnya**: Strip Area masih *hardcoded* menjadi 4 kotak tetap (`Rak Utama (A–E)`, `Penyimpanan Koli`, `Blok F`, `OnProgress`), sehingga `Warehouse 2` menampilkan label `Rak Utama (A–E)` untuk Area kustom `Warehouse 2` (Lokasi `F` & `G`) serta memaksakan pengelompokan manual yang tidak mengikuti nama Area maupun warna dari `Setup Area & Lokasi`. Di `Head Office`, muncul pula duplikasi bertumpuk: KPI `Head Office` vs kartu `Semua di Head Office` + `Blok F`, lalu 4 kartu `Ringkasan Zona Rak` yang isinya sama persis dengan 4 kartu grid di bawahnya.
  - **100% Dynamic Setup-Driven Area Cards (`summaryStats.areas`)**: Strip Area di Desktop & Mobile kini otomatis membaca `config.customAreas` dan `config.zones` sesuai gedung yang sedang aktif (contoh di `Warehouse 2`: tampil `Semua di Warehouse 2`, `Warehouse 2` (`F, G · 48 lok`), `Perbaikan` (`CC, DF · 40 lok`), `Transit` (`X · 25 lok`), `Kolian` (`Z · 10 lok`); area kustom baru otomatis ikut muncul beserta ringkasan prefix & warnanya), serta menyaring grid & `Ringkasan Zona Rak` tepat sesuai `Area` yang dipilih.
  - **Anti-Duplication Layout Rules**: (1) Gedung dengan `<= 1 Area` (mis. `Head Office` yang hanya punya `Blok F`) otomatis menyembunyikan strip kartu Area karena KPI Hero di atas sudah mewakilinya; (2) bila seluruh zona yang tampil hanya terdiri dari `1/1 rak` (mis. 4 channel `Head Office`), panel `Ringkasan Zona Rak` otomatis disembunyikan agar tidak menggandakan 4 kartu Grid utama.

## v2.80.4 — 16 Desember 2026
- **Konsistensi Filter Gedung & Auto-Save Setup Area/Zona/Gedung ke Supabase (`RackCapacityDashboard.tsx`, `InventoryAreaLocationSetupTab.tsx`)**:
  - **Root-Cause 4 Anomali Filter Kapasitas**: (1) `summaryStats` mengecualikan `Blok F` di `Semua Gedung` tetapi memasukkannya di `Gudang 2 (Blok F)` sehingga `Semua Gedung` (`34.577`) !== `Gudang 1 + Gudang 2`; (2) `filteredSlots` tidak menyaring `Anomali` saat `Gudang 1` aktif sehingga muncul `Semua Lokasi 597` vs `598 rak tampil`; (3) `summaryStats.zones` menampilkan zona 0-rak hanya saat gedung spesifik aktif (`18 + 4 = 22 Zona` vs `21 Zona`); (4) strip area masih menampilkan kartu `0%` yang tidak relevan di gedung khusus Blok F.
  - **Perbaikan Konsistensi Filter (`RackCapacityDashboard.tsx`)**: Menyatukan perhitungan `Semua Gedung === Gudang 1 + Gudang 2 + Gudang 3`, menyamakan predikat `Anomali` antara `summaryStats` & `filteredSlots` (`597 === 597`), menyaring `zones` konsisten `z.rackCount > 0`, menyembunyikan kartu kategori `0` rak pada gedung spesifik yang sudah berisi, serta menambahkan tombol CTA `+ Tambah Zona Rak ke Gudang 3 (WH NEW)` pada empty state gedung kosong (memperjelas bahwa denah 3D `warehouse_3d_layout_wh_new` terpisah dari zona kapasitas `rack_capacity_config_v1`).
  - **Root-Cause & Auto-Persist Setup Area/Zona/Gedung (`InventoryAreaLocationSetupTab.tsx`, `RackCapacityDashboard.tsx`)**: Sebelumnya tambah Area, Zona, Lokasi Spesifik, maupun Tambah Ruko hanya disimpan ke React draft (`draftConfig`/`draftBuildings`) dan langsung hilang saat user berpindah tab karena `InventoryView` meng-unmount tab tidak aktif. Kini `commitConfigChange` langsung mem-persist ke Supabase (`wms_system_docs` -> `rack_capacity_config_v1`) saat Area, Zona, Lokasi Spesifik, maupun Gedung ditambahkan/diedit/dihapus, lengkap dengan notifikasi error eksplisit jika gagal.

## v2.80.3 — 15 Desember 2026
- **Perbaikan Filter Gedung (`Semua Gedung / Gudang 1 / 2 / 3`) & Sinkronisasi Zona di Dashboard Kapasitas (`RackCapacityDashboard.tsx`, `rackCapacityService.ts`)**:
  - **Root-Cause Filter Gedung Tidak Bereaksi**: `summaryStats` sebelumnya selalu menghitung seluruh slot & zona lintas gedung tanpa menyaring `selectedBuildingId`; selain itu `filteredSlots` menolak lokasi `Blok F` saat tab `Semua` dipilih meskipun gedung spesifik (`Gudang 2 (Blok F)` / `Gudang 3 (WH NEW)`) sedang aktif.
  - **Perbaikan Scoping Gedung (`buildingScopedSlots`)**: Klik pill **`Semua Gedung`**, **`Gudang 1`**, **`Gudang 2 (Blok F)`**, atau **`Gudang 3 (WH NEW)`** kini otomatis mereset filter zona/area sebelumnya dan memperbarui KPI Hero, strip area, hitungan status rak, `Ringkasan Zona Rak`, serta grid lokasi sesuai gedung tersebut (termasuk menampilkan seluruh area/zona kustom di gedung tujuan).
  - **Sync Watermark Cloud (`persistRackCapacityConfig`)**: Menyertakan `updated_at: nowIso` eksplisit saat menyimpan `rack_capacity_config_v1` ke `wms_system_docs` agar penambahan zona baru (seperti lokasi `F`, `G`, `H`) langsung terdeteksi oleh Watermark Gate di seluruh sesi.
- **Tempel Screenshot / Copas Gambar (`Ctrl+V`) & Perbaikan Akses Role `Studio Mix & Match` (`StudioMixMatchTab.tsx`, `permissions.ts`, `PeminjamanView.tsx`)**:
  - **`Ctrl+V` Paste Foto & Screenshot**: Pengguna kini bisa langsung menekan `Ctrl+V` (dari hasil screenshot Snipping Tool atau salin gambar) ke papan Look aktif, modal Pilih Warna/Size, maupun modal Produk Baru Custom untuk mengunggah foto ke Google Drive secara instan.
  - **Isolasi Akses `chocolive` (`permissions.ts`, `PeminjamanView.tsx`)**: Menghapus `tab_ops_studio_mixmatch: true` dari default role `Peminjaman` (yang ikut mewarisi `chocolive`) serta menolak `chocolive` di fallback `canAccessStudioMixMatchTab` kecuali diaktifkan eksplisit di Pengaturan Sistem; `chocostyling`, `chocofd`, `Creative & LIVE Assistant`, Admin, & Warehouse tetap mendapat akses normal.

## v2.80.2 — 15 Desember 2026
- **Perbaikan Cakupan & Guardrail Hitungan `Takeout` di Tab `Display LIVE` (`liveDisplayService.ts`, `LiveDisplayTab.tsx`)**:
  - **Root-Cause Badge `Takeout (813)`**: Sebelumnya (1) `totalTakeoutCount` menjumlahkan 4 studio sekaligus (`SHOPEE + TIKTOK + IGLIVE + STUDIO`) meskipun filter aktif berada di `Shopee`, dan (2) studio yang belum pernah diisi daftar Display-nya sama sekali (`TikTok 0/0`, `IG Live 0/0`, `Studio 0/0`) ikut menganggap **100% stok fisiknya** (~605 item) sebagai Takeout.
  - **Guard Studio Kosong (`computeStudioTakeoutItems`)**: Studio yang daftar Display-nya masih kosong (`activeKeysInStudio.size === 0`) kini langsung mengembalikan `[]` dan menampilkan pesan bahwa daftar Display studio tersebut belum diatur.
  - **Filter Lokasi Aktif & Detail Pcs (`visibleTakeoutCount`)**: Badge `Takeout (N)` mengikuti lokasi studio yang sedang dipilih, dan header Takeout per studio menampilkan jumlah produk sekaligus total `pcs` (`N produk · M pcs`).

## v2.80.1 — 15 Desember 2026
- **Dukungan Kode Induk SKU (Parent SKU Tanpa Size) pada Import CSV & Tambah Cepat `Display LIVE` (`liveDisplayService.ts`, `LiveDisplayTab.tsx`)**:
  - **Root-Cause**: Daftar SKU 11 karakter tanpa huruf size akhir (mis. `CF26LTN58MR` -> `Yunxi Top Maroon`, `BF26LTN21EM` -> `Pauline Top Emerald`, `BF26KBX03MR` -> `Irene Skirt Maroon`) sebelumnya tertandai `Belum cocok di Master Produk` karena parser hanya mencari SKU lengkap beserta size.
  - **Resolver Tanpa Tebakan (`buildDisplayParentSkuMap`, `resolveDisplayParentSku`)**: Membangun indeks Kode Induk SKU (potong suffix size 1 huruf atau pemisah eksplisit) yang hanya mencocokkan jika kode induk merujuk secara unik ke tepat 1 produk/warna Master (`!isAmbiguous`, 0 byte egress). Dipasang pada `parseDisplayLiveCsvText`, `handleAddProductToStudio`, pratinjau CSV (jumlah `cocok Master` vs `belum cocok`), plus tombol 1-klik **`Cocokkan N Kode SKU`** pada header tabel bila terdapat baris lama berstatus kode mentah.

## v2.80.0 — 15 Desember 2026
- **Mode `Kanban` Outfit (Atas → Bawah), Drag-Drop Foto Sendiri, & Pengingat Jumlah Pinjam SKU Bersama di `Studio Mix & Match` (`StudioMixMatchTab.tsx`)**:
  - **Mode `Kanban` Look (`Look 1 | Look 2 | ...`)**: Menambahkan mode tampilan default **`Kanban`** berdampingan dengan `Grid` dan `Free-Style`. Kartu di setiap kolom Look (maupun `Grid` dan `Lookbook A4`) disusun vertikal otomatis **`Atas → Bawah`** (`Outer → Atasan → Dress → Set → Bawahan → Aksesoris → Lainnya`) via `sortLookItemsTopToBottom`. Mendukung **drag & drop pindah atau salin antar Look** (switch `Geser: Pindah | Geser: Salin` atau tahan `Alt`/`Ctrl`), serta tombol `Lebarkan` untuk menyembunyikan panel katalog kiri saat menyusun banyak Look.
  - **Drag & Drop Foto Sendiri Langsung ke Kolom Look (`droppedPhotoState`)**: Tarik file gambar langsung dari komputer ke kolom Look (atau klik tombol `Foto` di header Look) -> foto otomatis tersimpan ke Google Drive lalu muncul modal cepat dengan 2 tab untuk dipasangkan ke **Pilih Master SKU** (nama, warna, size) atau **Produk Baru Custom** (kode produksi, plot posisi, nama produk baru).
  - **Pengingat Jumlah Pinjam SKU Bersama (`borrowReminderModal`)**: Saat SKU yang sama dipakai di beberapa Look (mis. bawahan Look 1 disalin ke Look 5), Rekap Kebutuhan menampilkan badge `Dipakai di N Look`, dan tombol `Pinjam` / `Pinjam Semua dari Gudang` memunculkan konfirmasi cepat **`1 pcs · Bergantian`** (default) vs **`N pcs · Per Look`** sebelum dikirim ke Cart Peminjaman (0 byte egress).
- **Pill Progres Minimize Upload Katalog Bebas Digeser (`KatalogProdukView.tsx`)**:
  - Membungkus pill progres minimize upload katalog dengan **`DraggableFloatingBubble`** (`storageKey="katalog_upload_progress_pill"`, default `bottom-right` offset `{ x: 20, y: 88 }`) lengkap dengan handle grip sehingga bisa digeser bebas dan tidak lagi menutupi tombol Logout di sidebar kiri.

## v2.79.1 — 15 Desember 2026
- **Pemulihan Otomatis Halaman Kerja Saat Update Versi (`workspaceState.ts`, `App.tsx`, `appUpdateService.ts`, `AppUpdateModal.tsx`, 8 Modul Multi-Tab)**:
  - **Root-Cause Sebelumnya**: Browser PWA/Vite wajib reload sekali untuk mengganti bundel JS versi terbaru, namun sebelumnya reload dari `/` PWA kembali ke `dashboard`, `openDesktopTabs` & `companionPage` hanya ada di RAM React (tidak tersimpan), dan `activeTab` di sub-modul selalu reset ke tab pertama.
  - **Workspace Snapshot Zero-Egress (`src/utils/workspaceState.ts`)**: Menyimpan `activePage`, Desktop `openDesktopTabs`, Split `companionPage`, serta `subTabs` per username di `localStorage` (`wms_workspace_state_v1`, 0 byte Supabase egress, tetap aman saat `clearCacheAndReload()`, dibersihkan saat logout) + penanda pasca-update (`wms_post_update_restored_v1`) untuk toast konfirmasi `Aplikasi diperbarui ke vX.Y.Z. Halaman kerja Anda dipulihkan seperti semula.`.
  - **Anti-Interupsi Multitasking Desktop (`src/App.tsx`)**: Berpindah antar tab Desktop yang sudah terbuka di `openDesktopTabs` tidak lagi memicu reload pembaruan tertunda; dan saat pindah ke menu baru lalu ter-reload update, seluruh `openDesktopTabs` & `companionPage` ikut tersimpan sebelum reload.
  - **Restorasi Sub-Tab Otomatis di 8 Modul**: `PeminjamanView` (termasuk `Display LIVE` & `Studio Mix & Match`), `PesananSayaView`, `InventoryView`, `LoadingDockView`, `PusatResolusiView`, `HrRekapView`, `PresensiView`, dan `LemburCutiView` tetap menghormati deep-link notifikasi & izin role masing-masing.
- **Pembersihan Anti-Slop Copy Katalog Produk (`KatalogProdukView.tsx`, `KatalogUploadModal.tsx`, `.agents/skills/wms-antislop-copy/SKILL.md`)**:
  - Menghapus imbuhan klise & simbol ganda (`Upload Excel (Bisa Massal)` -> `Upload Excel`, `+ + Tambah Produk` -> `Tambah Produk`, `Lanjutkan di Background` -> `Minimize`, serta menyederhanakan banner modal upload); menambahkan larangan tanda kurung penjelas & simbol dobel ke `wms-antislop-copy/SKILL.md`.

## v2.79.0 — 15 Desember 2026
- **Upload Massal Multi-File + Minimize Background Katalog Produk (`KatalogProdukView.tsx`, `KatalogUploadModal.tsx`)**:
  - **Upload Banyak File Excel Sekaligus**: Input `.xlsx/.xls` kini mendukung `multiple` file (`parseSingleKatalogExcelFile` -> antrean `KatalogUploadQueueItem[]`); tiap file tampil dalam 1 modal antrean dengan input `Nama Katalog`, opsi `Buat Katalog Baru` / `Timpa Katalog Lama`, preview per file, serta proses unggah foto ke Google Drive berurutan.
  - **Minimize ke Background**: Menambahkan tombol **`Minimize`** / **`Lanjutkan di Background`** di `KatalogUploadModal` agar operator dapat menyusutkan modal menjadi kapsul progres mengambang di pojok kiri bawah (`fixed bottom-4 left-4 z-[45]`) selama proses unggah foto ke Google Drive berjalan, lalu membesarkannya kembali lewat tombol **`Buka`**.
- **Mode `Free-Style Canvas`, Upload Foto Pribadi Semua Produk, & Prioritas Store Resmi di `Studio Mix & Match` (`StudioMixMatchTab.tsx`, `studioMixMatchService.ts`)**:
  - **Sinkronisasi Urutan Prioritas Store**: `extractStoreStockFromProduct` kini memakai helper otoritatif `getAllStoreStocksForSku` dengan `storePriorityOrder` dari Pengaturan Fulfilment (`wms_online_fulfilment_setup_b_idb_v2` local-first 0-egress, default `BTS → PIK → KLP`), bukan lagi mengurutkan stok terbanyak secara acak (yang sebelumnya memunculkan `PMS` di urutan pertama).
  - **Upload Foto Sendiri (Google Drive) untuk Semua Produk**: Baik di modal **Pilih Warna & Size (Master SKU)** maupun langsung lewat tombol kamera pada tiap kartu Look, user dapat mengupload foto pribadi yang otomatis dikompresi & disimpan ke Google Drive.
  - **Mode `Free-Style Canvas` (Moodboard)**: Switch 1-klik `Grid | Free-Style` pada papan Look — mendukung **drag & drop geser posisi bebas (`canvasX`, `canvasY`)**, **resize ukuran kartu (`canvasWidth`)** via tarikan sudut atau tombol `−/+`, **atur tumpukan layer (`canvasZ`)**, pilihan latar (**Putih**, **Grid Titik**, **Krem Studio**), tombol **`Rapikan`**, **`Duplikat`**, dan **`Salin ke Look Lain`**.

## v2.78.1 — 15 Desember 2026
- **Refactor `Studio Mix & Match` Berbasis Master Produk SKU (Pilih Warna & Size, Katalog Murni Referensi Foto) (`StudioMixMatchTab.tsx`, `studioMixMatchService.ts`)**:
  - **Katalog Produk sebagai Referensi Gambar Saja**: `katalogPhotoBySkuMap` & `katalogPhotoByModelKeyMap` (`normalizeModelRefKey`, mengabaikan tag seperti `(New)` & awalan seri hanya untuk pencocokan gambar) hanya menyediakan foto referensi, sedangkan seluruh item picker dikelompokkan dari **Master Produk (`mergedCatalog`)** via `extractBaseStyleAndColor`.
  - **Pemilih Warna & Size (SKU Persis)**: Klik kartu model membuka modal **Pilih Warna & Size (Master SKU)** yang menampilkan chip Warna (beserta indikator stok Studio) dan Size + `SKU` (`font-mono`) beserta stok per SKU (`Studio`, `WH`, `Store`), sekaligus tombol **`Ubah Warna / Size`** langsung di kartu Look.
  - **Pencocokan Stok SKU-Exact**: `StudioStylingLookItem` menyimpan `baseStyle`, `colorLabel`, `sku`, dan `preferredSize`; Rekap Kebutuhan (Studio / Pinjam Gudang / Ambil Store / Produksi) dan `Ajukan Pinjam` ke Cart kini memeriksa dan meminjam **SKU & Size persis**.

## v2.78.0 — 15 Desember 2026
- **Upgrade Menyeluruh `Display LIVE` (Grup `Set`, Batas Warna Cerdas, Panel `Takeout`, Diff CSV, Cetak Ceklis & Scan SO) + Modul Baru `Studio Mix & Match` (Styling Lookbook) + Pengaturan Hak Akses (`LiveDisplayTab.tsx`, `LiveDisplayChecklistSoModal.tsx`, `StudioMixMatchTab.tsx`, `PeminjamanView.tsx`, `liveDisplayService.ts`, `studioMixMatchService.ts`, `permissions.ts`, `types.ts`, `WMS_FEATURE_REGISTRY.md`)**:
  - **Fix Konsistensi Grup `Set` (`liveDisplayService.ts`)**: `resolveDisplayCategoryGroup` kini memprioritaskan kata kunci `\b(one\s*set|oneset|set|suit)\b` dari nama produk maupun kategori sebelum `Bawahan`/`Atasan`, sehingga `Althea Set`, `Ameira Set Pink`, dan `Mirei Set` selalu masuk grup **`Set`**.
  - **Pembatasan Variasi Warna Cerdas (`applyColorLimitToRows`, `LiveDisplayTab.tsx`)**: Mendukung batas warna `Full / 1 / 2 / 3` secara terpisah untuk **`Display Gantung`** dan **`Display Stock`** (tersimpan di `LiveDisplayCampaign.colorLimits`). Sistem otomatis mempertahankan warna yang **sudah tersedia di studio LIVE** lalu mengisi sisa kuota warna dari stok **Gudang Utama terbanyak**, sedangkan warna berlebih ditandai `Diluar Batas Warna` dan dikecualikan dari `Ajukan Pinjam`.
  - **Panel `Takeout / Retur Gudang` + Pratinjau Diff CSV (`computeStudioTakeoutItems`, `computeDisplayCsvReplaceDiff`)**: Mendeteksi stok fisik di lokasi LIVE/Studio yang tidak tercantum di **Display Gantung maupun Display Stock** pada campaign aktif (0 byte egress), lengkap dengan deteksi `Pindah ke <Studio Lain>`, Copy WA, Export CSV, Cetak, serta ringkasan `+Baru / Tetap / -Keluar` saat Import CSV mode Ganti.
  - **Cetak Ceklis & Scan / Stock Opname Helper LIVE (`LiveDisplayChecklistSoModal.tsx`)**: Fitur cetak lembar ceklis (A4 & Struk Thermal 80mm per kategori), scan verifikasi display dengan peringatan barang Takeout, serta mode **Stock Opname (SO) Stok LIVE** yang mengirim pengajuan via `processStockOpnameCsvImport` ke antrean Approve SO resmi (Supabase A `log_produk` + `stock_opname_queue`).
  - **Modul Baru `Studio Mix & Match` (`StudioMixMatchTab.tsx`, `studioMixMatchService.ts`)**: Lookbook 2-panel untuk `chocostyling`, `chocofd`, `Assistant Live`, `Creative`, Admin, & Warehouse — mengambil foto produk katalog lokal (`KATALOG_STORAGE_KEY` — 0 byte egress), mendukung **Tambah Produk Baru (Kode Produksi / Non-SKU) dengan upload foto otomatis ke Google Drive (`uploadStylingCustomImageToGdrive`)**, menampilkan **Rekap Kebutuhan 4 Kelompok** (`Sudah di Studio`, `Perlu Pinjam Gudang` -> 1-klik ke Cart, `Perlu Ambil dari Store` via `productCatalog.b` + cek on-demand `fetchMasterProductDealposChannelsBySkus`, `Produk Baru / Kosong`), dan **Cetak Lookbook A4**.
  - **Pengaturan Hak Akses Sistem (`types.ts`, `permissions.ts`)**: Menambahkan 3 kunci permission resmi (`tab_ops_display_live`, `tab_ops_display_live_so`, `tab_ops_studio_mixmatch`) di Pengaturan Sistem agar role dan user dapat dikustomisasi kapan saja.

## v2.77.1 — 15 Desember 2026
- **Opsi Hapus Massal Riwayat Pengecekan Surat Jalan (`DistribusiStoreTab.tsx`, `.agents/skills/wms-pengecekan-sj-pengiriman-guardrails/SKILL.md`)**:
  - Menambahkan handler `handleBulkDeleteRecords` dan tombol **Hapus Massal** (`Hapus (N)` di bar seleksi Desktop dan `Hapus Riwayat Terpilih (N)` di Mobile Bottom Action Sheet) khusus **`userIsAdmin`**, sejajar dengan `Set PENDING` & `Set SELESAI` serta mematuhi standar Anti-Pelangi (tombol outline netral dengan teks/ikon rose).
  - Dilengkapi konfirmasi `confirmModal` berbahasa operasional Indonesia, eksekusi paralel terkelola (`CHUNK_SIZE = 5`) via `deleteTarikanMD`, pembaruan langsung `records` & `selectedRecords`, serta penarikan otomatis dari antrean `Dispatched` (`removePengecekanSjFromPengirimanDispatched`) untuk SJ berstatus `selesai` tanpa menyentuh laporan `sent`.

## v2.77.0 — 15 Desember 2026
- **Pemisahan `Display Gantung` & `Display Stock` + Fitur Grup & Sort Kategori di Tab `Display LIVE` (`LiveDisplayTab.tsx`, `liveDisplayService.ts`, `WMS_FEATURE_REGISTRY.md`)**:
  - **Pemisahan `Display Gantung` vs `Display Stock` (`Shopee`, `TikTok`, `IG Live`)**: Menambahkan field `displayType` (`'gantung' | 'stock'`, backward-compatible ke `'gantung'` untuk data lama) di `liveDisplayService.ts`; lokasi `Shopee`, `TikTok`, dan `IG Live` kini memiliki daftar terpisah untuk **Display Gantung** dan **Display Stock** lengkap dengan filter tipe (`Semua Tipe`, `Display Gantung`, `Display Stock`), toggle `Gantung | Stock` saat tambah manual maupun Import CSV, serta aksi `Kosongkan`, `Hapus Terpilih`, & `Pinjam` terpisah per tabel. Khusus lokasi **`Studio`** tetap **Display Gantung** saja (`studioSupportsDisplayStock('STUDIO') === false`).
  - **Filter, Pengelompokan (`Grup Kategori`), & Multi-Opsi Sort (`Urutkan`) — 0 Byte Egress**: Menambahkan klasifikasi kategori $O(1)$ (`resolveDisplayCategoryGroup`: `Atasan`, `Bawahan`, `Dress`, `Outer`, `Set`, `Aksesoris`, `Lainnya` berbasis kategori resmi Master Produk dengan fallback kata kunci nama), dropdown filter kategori dengan hitungan item, tombol toggle **`Grup Kategori`** (mengelompokkan baris dalam tabel/daftar/kartu dengan sub-header jumlah tersedia vs kurang), dan menu **`Urutkan`** (`Terbaru Ditambahkan`, `Nama A → Z`, `Nama Z → A`, `Kategori`, `Perlu Dilengkapi Dulu`, `Stok Studio Terbanyak/Sedikit`, & `Stok Gudang Terbanyak` khusus Warehouse), serta menyertakan kolom `Jenis Display` & `Kategori` pada Export CSV.

## v2.76.1 — 14 Desember 2026
- **Audit UI/UX, Hardening Egress SPS, Fitur Kosongkan/Hapus Massal Display LIVE, & CLI Audit SOP (`LiveDisplayTab.tsx`, `PeminjamanView.tsx`, `InventoryView.tsx`, `tools/wms_ui_audit.cjs`, `.agents/skills/wms-ui-ux-design-system/SKILL.md`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`, `GEMINI.md`)**:
  - **Hardening Egress SPS & `Display LIVE`**:
    - `LiveDisplayTab.tsx` kini membaca stok Gudang Utama secara **local-first** (`getMemoryStokFisikCache()` → IndexedDB `getAllInventoryStocksFromLocalDb()`), sehingga ketika data stok rak lokal tersedia pemeriksaan WH bernilai **0 byte egress** dan hanya menembak `fetchStockForSkus` bila cache lokal kosong atau user klik Refresh; untuk akun `chocolive` tetap 0 byte egress WH.
    - `PeminjamanView.tsx` menerapkan **Lazy Visited-Tab Keep-Alive** pada tab `Display LIVE`, melewati fetch pencarian `channelStocks` saat sudah terisi, meneruskan `{ emitStockDelta: false }`, serta meng-gate listener realtime `peminjaman` & `log_produk` (skip `document.hidden`, debounce `1.5s–2s`, & filter `log_produk` khusus lokasi Blok F/Studio/Shopee/TikTok/IGLive).
  - **Kosongkan List & Hapus Massal Display LIVE (`LiveDisplayTab.tsx`)**:
    - Menambahkan checkbox **Pilih Semua** + **Pilih Baris** di Tabel Desktop, Daftar Mobile, & Mode Kartu untuk **semua** user (`chocolive` & Admin/Warehouse), lengkap dengan **Contextual Batch Bar** (`Hapus Terpilih (N)`, `Ajukan Pinjam (N)`, `Batal Pilih`), tombol 1-klik **`Kosongkan`** per tabel studio, serta **`Kosongkan Semua Lokasi`** di menu utilitas (`<ResponsiveMenuPopover>`).
    - Menstandarkan tabel Desktop dengan `lg:table-fixed [&_th]:overflow-hidden [&_td]:overflow-hidden` berjumlah tepat `100%` dan Anti-Collision Header Flexbox Law.
  - **Fix Bentrok FAB `Order Picking` vs Bubble `Pesan Baru` (`InventoryView.tsx`)**: Memindahkan FAB `Order Picking` ke Bottom-Center di Desktop (`lg:bottom-5 lg:left-1/2 lg:-translate-x-1/2 lg:right-auto`) dan `bottom-[144px]` di Mobile agar tidak pernah tertutup oleh `LiveChatFloatingWidget` (`Pesan Baru`).
  - **Perataan Grid Form Peminjaman (`PeminjamanView.tsx`)**: Menyamakan tinggi header label (`h-5` / `min-h-[24px]`), `items-end`, chip preset `whitespace-nowrap` (`Hari Ini`, `Besok`, `+3 Hr`), tinggi input seragam `h-10`, dan ikon `top-1/2 -translate-y-1/2`.
  - **Upgrade Skill Audit UI & CLI Otomatis (`tools/wms_ui_audit.cjs`, `wms-ui-ux-design-system`, `GEMINI.md`)**: Menambahkan §8–§11 (Form Grid Baseline Alignment, FAB Safe-Zone Registry, Bulk List Management Standard, & SOP Pre-Deploy `node tools/wms_ui_audit.cjs scan`).

## v2.76.0 — 14 Desember 2026
- **Renovasi Form Peminjaman (SPS) Model Cart & Tab Baru `Display LIVE` (`PeminjamanView.tsx`, `LiveDisplayTab.tsx`, `liveDisplayService.ts`, `permissions.ts`, `WMS_FEATURE_REGISTRY.md`)**:
  - **Input Produk Model Cart di Form Peminjaman (`PeminjamanView.tsx`)**: Mengganti baris input manual berulang (`+ Tambah Item`) menjadi 1 input pencarian/scan `PhysicalScanInput` yang langsung menambahkan barang ke keranjang pinjam (`lookupProductBySku` verbatim Master Produk, auto `+1` qty saat SKU sama di-scan ulang, stepper qty `−/+`, hapus per item & `Kosongkan`, state awal `[]`, reset bersih pasca submit, serta copywriting bebas slop).
  - **Tab Baru `Display LIVE` Khusus `chocolive` & Admin/Warehouse (`LiveDisplayTab.tsx`, `liveDisplayService.ts`, `permissions.ts`)**:
    - **Isolasi Akses & Zero-Egress Role Guard (`canAccessDisplayLiveTab`)**: Tab `Display LIVE` hanya tampil untuk Admin/Warehouse/Picker dan akun `chocolive` (diblokir untuk Store/CS/Styling). Kolom **Stok Gudang Utama (WH)**, filter `Siap di Gudang`, serta query `fetchStockForSkus` hanya aktif bagi Admin/Warehouse (**0 byte egress WH untuk `chocolive`**).
    - **Multi-Daftar / Campaign Lintas Perangkat (`liveDisplayService.ts`)**: Tersimpan di `wms_system_docs` (`live_display_campaigns_v1`) dengan **Watermark Gate `updated_at` (~150B)** + SWR 60 detik + in-flight dedup; mendukung daftar aktif utama maupun pembuatan/duplikasi daftar campaign baru, ubah nama, jadikan utama, dan hapus.
    - **4 Lokasi Display Tanpa Terikat Size + Info Antar-Studio + Import CSV**: Memisahkan daftar kebutuhan display gantung untuk **`Shopee`**, **`TikTok`**, **`IG Live`**, dan **`Studio`**; komparasi stok real-time tanpa batasan size dari `channelStocks`, menampilkan info **`Ada di <Studio Lain>`** hanya jika studio lain memiliki stok > 0 dan tidak membutuhkan produk yang sama pada campaign aktif, mendukung Quick Add autocomplete nama produk unik & **Import CSV** (nama produk maupun SKU, mode Gabung/Ganti + pratinjau), serta tampilan 2-Mode (`Tabel` & `Kartu`).
    - **Shortcut `Ajukan Pinjam` dari Display LIVE ke Cart**: Tim Warehouse dapat memfilter `Perlu Dilengkapi` / `Siap di Gudang` dan mengirim item (satuan maupun massal) langsung ke Cart Form Peminjaman dengan pemilihan SKU WH terbaik secara otomatis (`getPickingPriority <= 2`).

## v2.75.3 — 13 Desember 2026
- **Fix Permanen Hang 8 Menit & Error Server Google Apps Script IG Live (`gas/ig_live_backend.js`)**:
  - **Root Cause**: File sumber `SOURCE_SPREADSHEET_ID` (`List_Cuci_Gudang_Oktober 26 - Ok.xlsx`) adalah file **Microsoft Excel `.xlsx` (659 KB)** di Google Drive. Memanggil `SpreadsheetApp.openById()` pada file `.xlsx` setiap trigger terjadwal berjalan memaksa Google mengonversi `.xlsx` berulang-ulang dan beberapa kali sehari mengalami hang tepat 8 menit (`We're sorry, a server error occurred`, uncatchable oleh `try/catch`).
  - **DriveApp Metadata Gate (`LAST_SYNCED_SOURCE_SIGNATURE`)**: Kini mengecek `DriveApp.getFileById().getLastUpdated()` + `getSize()` terlebih dahulu sebelum membuka spreadsheet; jika file sumber tidak berubah dan sheet `Pesanan LIVE` sudah terisi, fungsi langsung keluar (~0,2 detik) **tanpa pernah memanggil `SpreadsheetApp.openById()`** (0 konversi `.xlsx`).
  - **Elapsed-Time Guard pada `withRetry()`**: Mencegah retry ulang apabila 1 percobaan sudah memakan `> 45 detik`, sehingga tidak pernah melampaui batas timeout 6–8 menit Google Apps Script; mendukung `?sync=true&force=true` untuk paksa sinkronisasi manual.

## v2.75.2 — 12 Desember 2026
- **Audit Menyeluruh & Perbaikan Header Terjepit (Anti-Collision Flexbox) di 14 Modul WMS (`ReturBarangTab.tsx`, `RekapToolbar.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `PerbaikanView.tsx`, `TrelloView.tsx`, `BalancingAnalyticsView.tsx`, `PickingTasksView.tsx`, `PresensiView.tsx`, `OnlineProcessBatchModal.tsx`, `LocationRelocationModal.tsx`, `PutawayWorkspaceModal.tsx`, `.agents/skills/wms-ui-ux-design-system/SKILL.md`)**:
  - **Fix Header `Rekap Tiket Retur Barang` (`ReturBarangTab.tsx`)**: Menghapus pola `flex-col sm:flex-row justify-between` tanpa `flex-wrap` yang dipasangkan dengan grup tombol `shrink-0` sehingga sebelumnya judul `Rekap Tiket Retur Barang` dan subjudul tergepeng menjadi kolom sempit 1-kata-per-baris di layar sedang/zoom-in. Kini menerapkan **Anti-Collision Header Flexbox Law** (`flex-wrap`, `min-w-[240px] flex-1` pada judul, tanpa `shrink-0` pada grup tombol).
  - **Audit & Perbaikan Serentak 13 Komponen Lain dengan Pola Identik**: Menerapkan pola `flex-wrap` + lantai lebar judul `min-w-[220px..260px] flex-1` + penghapusan `shrink-0` pada grup tombol di:
    - **Pesanan Saya**: `RekapToolbar.tsx` (`ManualShipmentTab` & `AlterationRepairTab`), `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx` (`Website` & `WooCommerce`), `IGLiveTab.tsx`, & `OnlineProcessBatchModal.tsx` (kartu Tahap 1 Lembar Ceklis Admin).
    - **Operasional Gudang & Inventory**: `PerbaikanView.tsx` (hero header & header `Antrean Pakaian Reject`), `PickingTasksView.tsx` (banner picking aktif ter-minimize), `LocationRelocationModal.tsx` (2 banner status sukses), & `PutawayWorkspaceModal.tsx` (spotlight guided putaway).
    - **Katalog, Analisa, & HR**: `TrelloView.tsx` (`Koleksi Upload Trello UP`), `BalancingAnalyticsView.tsx` (toolbar filter/sort/export), & `PresensiView.tsx` (hero header Presensi Digital).
  - **Penguatan Skill & 0 Byte Egress**: Memperkuat §5.4 `.agents/skills/wms-ui-ux-design-system/SKILL.md` dan `WMS_FEATURE_REGISTRY.md`; murni perbaikan layout CSS/JSX tanpa perubahan query Supabase (**0 byte egress**).

## v2.75.1 — 12 Desember 2026
- **Perbaikan Pencarian Parsial Multi-Kata (Nama Produk, SKU, `#Urut`, `@Username`) di Semua Tab Pesanan Saya (`onlineFulfilmentService.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)**:
  - **Fix Pencarian Tab `Semua`, `Selesai`, `Batal`, & `Pengembalian` (`fetchOnlineArchivePage`)**: Sebelumnya query server hanya mencocokkan 1 frasa utuh pada 4 kolom (`order_no`, `tracking_no`, `recipient_name`, `batch_id`) sehingga pencarian **Nama Produk**, **SKU**, **`#Urut`**, **`@username`**, No. HP, dan **parsial multi-kata** mengembalikan 0 hasil. Kini `fetchOnlineArchivePage` menokenisasi query (`tokenizeOnlineOrderSearch`, maks 6 kata) dan menyusun klausa `and=(or(...),...)` yang mencakup `items->>0..9.ilike.*token*` (SKU, Nama Produk, Size, Lokasi), `daily_seq_no.eq.<N>`, `buyer_username` (dengan/tanpa `@`), `recipient_phone`, `courier_name`, `order_no`, `tracking_no`, `recipient_name`, dan `batch_id` (serta tergabung aman dengan filter `NO_RESI` tanpa konflik parameter).
  - **Pencarian Parsial Seragam di Tab Aktif (`matchesOnlineOrderSearch` & `IGLiveTab.tsx`)**: Menyatukan pencarian tab aktif lintas **Shopee**, **TikTok & Tokopedia**, **Website**, dan **WooCommerce** lewat `matchesOnlineOrderSearch` (mencakup nama verbatim Master Produk via $O(1)$ `lookupProductBySku`, `sku_raw`, `variation_raw`, `buyer_username`/`@username`, `#Urut`, serta multi-kata lintas kolom), sekaligus menggabungkan target order & item pada `IGLiveTab.tsx`.
  - **Reset Halaman Otomatis & UX Pencarian**: Mengetik atau menghapus pencarian otomatis mereset `archivePage = 1` (mencegah hasil kosong saat sedang di halaman 2+), memperjelas placeholder menjadi **`Cari Nama Produk, SKU, #Urut, No. Pesanan, Resi, Batch, atau Penerima...`**, menambah tombol hapus cepat `×`, dan mendebounce pencarian server `300ms` agar hemat egress Supabase B.

## v2.75.0 — 12 Desember 2026
- **Setup Kustom Area, Prefix/Zona Rak, Lokasi Spesifik (Anti-Anomali), & Komparasi Stok DealPOS di Halaman Inventory (`InventoryAreaLocationSetupTab.tsx`, `InventoryView.tsx`, `InventoryList.tsx`, `inventoryModel.ts`, `rackCapacityService.ts`, `supabase.ts`, `locationFilterUtils.ts`, `RackCapacityDashboard.tsx`, `App.tsx`, `.agents/skills/wms-inventory-area-location-comparison/SKILL.md`)**:
  - **Tab Khusus `Setup Area & Lokasi` di Halaman Inventory (`InventoryAreaLocationSetupTab.tsx`, `InventoryView.tsx`)**: Menambahkan workspace pengaturan khusus (akses Admin/Warehouse/Manager/Fulfillment, termasuk pintasan di menu `Lainnya ⋯`) dengan 4 sub-tab rapi: **(1) Area & Prioritas** (tambah/edit/hapus Area kustom, warna badge, prioritas picking `P1`–`P4` atau `DO NOT PICK`, kelayakan Pengecekan SJ, & opsi kapasitas tak terbatas), **(2) Prefix & Zona Rak** (atur prefix, rentang nomor, lokasi statis, kapasitas default, area target, & penempatan Gedung/Ruko), **(3) Lokasi Spesifik** (pemetaan lokasi eksak + **Detektor Otomatis Lokasi `Anomali` Aktif** dengan 1-klik daftar tanpa egress), dan **(4) Komparasi DealPOS** (kustomisasi pasangan `Area Fisik WMS ↔ Channel DealPOS` dengan deteksi otomatis seluruh channel katalog + pratinjau langsung SKU nyata). Dilengkapi **Tester Kode Lokasi Langsung (0-egress)** di bagian atas.
  - **Pengenalan Global Anti-Anomali & Integrasi Kapasitas (`supabase.ts`, `rackCapacityService.ts`, `RackCapacityDashboard.tsx`, `locationFilterUtils.ts`, `App.tsx`)**: Memperbarui `getAreaFromLokasi()` (`registerDynamicAreaAndLocationRules`), `getPickingPriority()`, dan `isPickingEligibleForPengecekan()` dengan urutan prioritas ketat (`Lokasi Spesifik Eksak` → `Prefix/Zona Kustom` → `Aturan Bawaan` → `Fallback Dinamis` → `Anomali`) yang langsung terdaftar saat boot global. Area kustom berkapasitas terbatas & `overrides.warehouseId` otomatis terhitung di **`Kapasitas Rak`**, prefix kustom otomatis muncul di chip filter cepat Inventory (`buildDynamicLocationBlockOptions`), dan perubahan tersinkron instan via event `wms_rack_capacity_config_updated`.
  - **Mesin Komparasi DealPOS Multi-Blok Dinamis (`inventoryModel.ts`, `InventoryList.tsx`)**: Menggantikan pengelompokan komparasi hardcode (`WH`/`BLOK_F`/`PERBAIKAN`) menjadi `InventoryComparisonBlock` berbasis `dealposComparisonGroups` yang fleksibel di Desktop Table, Mobile Table, Mobile Card, Keranjang Picking, dan CSV ekspor (`KELOMPOK_KOMPARASI`), dengan blok fallback `comp_unassigned` agar stok fisik tidak pernah tersembunyi.
  - **Zero-Tolerance Egress & Memori Skill Permanen**: Meningkatkan `fetchRackCapacityConfig` (`wms_system_docs` `rack_capacity_config_v1` v11) dengan **Watermark Gate `updated_at` (~150B)** + SWR 60 detik + in-flight dedup, serta menanamkan skill baru `.agents/skills/wms-inventory-area-location-comparison/SKILL.md` dan memperbarui `wms-supabase-egress-guardrails` & `WMS_FEATURE_REGISTRY.md`.

## v2.74.3 — 12 Desember 2026
- **Perbaikan Tampilan Header Kapasitas Rak Anti-Tumpang-Tindih & Penguatan Skill UI/UX (`RackCapacityDashboard.tsx`, `.agents/skills/wms-ui-ux-design-system/SKILL.md`, `.agents/skills/wms-responsive-desktop-mobile/SKILL.md`)**:
  - **Fix Tabrakan & Pemotongan Header `RackCapacityDashboard.tsx`**: Menghapus bug CSS Flexbox `flex-wrap ... shrink-0` pada baris header utama, panel `Rekomendasi Pindah`, dan bar sticky `Multi-Select` yang sebelumnya memaksa 7 tombol tetap di satu baris (~980px), menggepengkan judul `KAPASITAS WAREHOUSE (TOTAL)` menjadi kolom sempit, menabrak badge persentase (`108%`), dan memotong tombol ke sisi kanan kartu. Kini blok judul diberi `min-w-[260px] flex-1` + `whitespace-nowrap`, indikator `Auto-sync` ditempatkan ringkas di baris subjudul, dan toolbar aksi (tinggi seragam `h-9`, tanpa `shrink-0`) menampilkan maks 4 tombol rapi (`Relokasi Rak`, `Tugas Putaway`, `Sinkron`, & **`Lainnya ⋯`** via `<ResponsiveMenuPopover>` berisi `Rekomendasi Pindah`, `Rekomendasi Stock Take`, & `Setup Kapasitas`).
  - **Hierarki 1 Tombol Primary Solid**: Mengubah tombol aktif filter Multi-Gudang (`Semua Gedung (4 Ruko)` & pill gedung) ke kontras netral gelap (`bg-slate-900 text-white` / `dark:bg-slate-100 dark:text-slate-900`) agar tidak bersaing dengan tombol aksi utama `Relokasi Rak` di atasnya.
  - **Penguatan Guardrail Skill UI/UX**: Menambahkan aturan wajib **Anti-Collision Header Flexbox Law** (larangan `shrink-0` pada grup aksi `flex-wrap`, lantai `min-w-[240px] flex-1` pada judul, batas `<= 4` tombol terlihat + `<ResponsiveMenuPopover>`, serta konsistensi pill filter netral gelap) ke `.agents/skills/wms-ui-ux-design-system/SKILL.md` dan `.agents/skills/wms-responsive-desktop-mobile/SKILL.md`.

## v2.74.2 — 12 Desember 2026
- **Perbaikan Nama Produk Resmi DealPOS Terpotong di Seluruh Modul (`src/utils/sortUtils.ts`, `src/services/supabase.ts`)**:
  - **Fix `cleanProductName` (`sortUtils.ts`)**: Memperbaiki bug pemotongan segmen tanda hubung (`-`) pada `cleanProductName()` yang sebelumnya membuang prefix resmi DealPOS pada **6.287 SKU** (seperti `SC - Biondy Skirt Navy` menjadi `Biondy Skirt Navy`, `EOS - ...`, `DS150 - ...`, `~SC - ...`, `A-Line`, `T-Shirt`). Kini `cleanProductName()` hanya menghapus segmen yang benar-benar duplikat identik (`A - A - A`) dan mempertahankan seluruh nama resmi DealPOS **100% utuh apa adanya** lintas semua modul (`Inventory`, `Katalog`, `Picking`, `Pesanan`, `Mutasi`, `Stock Opname`, `Distribusi`, `Scan Packing`, `Cetak`, `AI`).
  - **Auto-Repair Cache IndexedDB Hemat Egress (`supabase.ts`, `wms_master_names_verbatim_v1`)**: Menambahkan perbaikan 1-kali (`CASE 2.6` di `syncSmartLowEgressCache`) yang hanya menarik 2 kolom ringan (`sku,nama_produk`) untuk baris bertanda `-` (~110 KB gzipped sekali per browser, hemat >95% egress dibanding unduh ulang 29.000 baris penuh) agar browser yang sudah terlanjur menyimpan nama terpotong di IndexedDB otomatis pulih ke nama asli DealPOS.

## v2.74.1 — 12 Desember 2026
- **Perbaikan Error Server Google Apps Script IG Live (`gas/ig_live_backend.js`)**:
  - **Retry Exponential Backoff (`withRetry` & `isTransientGoogleError`)**: Membungkus operasi SpreadsheetApp RPC (`getActiveSpreadsheet`, `openById`, `getValues`, `setValues`, `clearContent`, `rapikanFormatTabel`) dengan retry 3× (jeda 2s/4s) agar tahan terhadap error transient Google (`We're sorry, a server error occurred. Please wait a bit and try again.`).
  - **Diff Gate Anti-Rewrite (`rowsHaveChanged` & `normalizeCellForDiff`)**: Melewati seluruh operasi `setValues()` dan `rapikanFormatTabel()` ketika tidak ada perubahan data antara sheet `TRANSAKSI` dan `Pesanan LIVE` (0 write/format RPC pada trigger idle), membersihkan sisa baris bawah jika jumlah baris menyusut, serta memformat hanya baris baru (bukan menembak ulang `setBorder` & 15+ RPC style ke seluruh tabel setiap trigger berjalan).
  - **Graceful Transient Catch pada Time-Based Trigger**: Mencegah spam email gagal dari Google saat terjadi gangguan server sementara pada trigger terjadwal (`time-based`), sambil tetap melempar error untuk panggilan eksplisit (`?sync=true` / `action: "sync"`) dan error non-transient.

## v2.74.0 — 12 Desember 2026
- **Multi-Opsi Urutkan Pesanan, Notif Hambatan Picking 1-Baris Ringkas, & Perapian Toolbar Anti-Terpotong (`OnlineSortPopoverButton.tsx`, `PickingObstaclesCompactBar.tsx`, `InventoryView.tsx`, `onlineFulfilmentService.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `ManualShipmentTab.tsx`)**:
  - **Multi-Opsi Urutkan Pesanan Ringkas (`OnlineSortPopoverButton.tsx`, `onlineFulfilmentService.ts`)**: Menambahkan 1 tombol ringkas **`Urutkan`** (berbasis `<ResponsiveMenuPopover>`) di samping `Filter` pada **Shopee**, **TikTok & Tokopedia**, **Website**, dan **WooCommerce** dengan 6 opsi (`No. Urut Terbaru (#Akhir → #1)`, `No. Urut Terlama (#1 → #Akhir)`, `Update Terbaru`, `Batas Kirim Terdekat`, `Waktu Order Terbaru`, dan `Bawaan Tab`). Tab aktif disortir di memori (`sortOnlineOrdersByOption`, **0 byte egress**), sementara Tab `Semua` & arsip meneruskan `sortBy` langsung ke `fetchOnlineArchivePage`.
  - **Notif Hambatan Picking 1-Baris Ringkas (`PickingObstaclesCompactBar.tsx`)**: Mengganti banner peringatan multi-baris yang sebelumnya memenuhi header di `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, dan `ManualShipmentTab` menjadi strip 1 baris ramping (~36px) dengan ringkasan angka, toggle **`Rincian ▾`** opsional (tertutup default), dan tombol **`Kroscek & Tindak Lanjut`** (tetap terkunci izin `canViewPickingObstacles`).
  - **Perapian Toolbar Anti-Terpotong Sesuai Skill UI/UX (`InventoryView.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`)**: Mengaktifkan `flex-wrap` + `min-w-[180px]` pada baris Search/Filter dan menggabungkan aksi sekunder `InventoryView` (`Lokasi & Print`, `Rekomendasi SO`, `Unduh CSV Ringkasan`, `Unduh CSV Per Rak`) ke 1 tombol **`Lainnya ⋯`** berbasis `<ResponsiveMenuPopover>` (popover di Desktop, Slide-Up Bottom Sheet di HP) sehingga nol tombol terpotong keluar kartu pada semua lebar layar & zoom 67%–150%.

## v2.73.0 — 12 Desember 2026
- **Alur 5 Tahap Ketat Online Fulfilment, Auto-Picked/Auto-Resolve Hambatan, Tab `Semua` Berurutan, & Alert Pembatalan Scan Packing (`onlineFulfilmentService.ts`, `universalFulfilmentScanService.ts`, `gasManualShipment.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `UniversalPackingWorkspace.tsx`, `UniversalHandoverWorkspace.tsx`, `OnlineProcessBatchModal.tsx`, `OnlineImportPreviewModal.tsx`)**:
  - **Prosedur 5 Tahap Ketat Lintas Marketplace**: Menegakkan urutan wajib **Import → `Siap Diproses` (`new`) → Proses Batch / Tugas Picking + Lembar Ceklis → `Sedang Diproses` (`processing`) → Sudah Packing CCTV (`sesuai`) → `Menunggu Pickup/Drop` (`ready_pickup`) → Scan Serah Terima Kurir → `Selesai` (`handed_over`)** tanpa bypass loncat tab akibat resi/kurir Instan/Same Day; menyertakan proteksi impor parsial Website, transparansi `skippedOrders` pada `OnlineImportPreviewModal`, serta perbaikan auto-recovery pesanan `Perlu Dicek` saat muncul kembali sebagai aktif `Perlu Dikirim`.
  - **Auto-Picked & Auto-Resolve Hambatan Picking (`isOnlineOrderFulfilledForPicking`)**: Pesanan yang sudah `Sudah Packing` (`packed`), `Menunggu Pickup/Drop` (`ready_pickup`), `Selesai` (`handed_over`), maupun `dikirim`/`selesai` di Manual Shipment otomatis dianggap **`✓ Picked Lengkap`** dan otomatis terselesaikan dari banner/modal **Hambatan Picking** (`fetchOnlinePickingProgressWithAudit`, `computeOrderPickingProgress`, `fetchManualPickingProgress`) tanpa memicu alert `Short Pick` palsu.
  - **Tab `Semua` 11-Tab Berurutan & Hemat Egress (`fetchOnlineArchivePage`)**: Menambahkan tab **`Semua`** di urutan paling depan pada **Shopee**, **TikTok & Tokopedia**, **Website**, dan **WooCommerce** dengan paginasi server `50` baris/halaman (`0` byte egress tambahan saat tab default dibuka), dukungan filter **`Batch`** dan **`Resi`**, serta pengurutan otomatis **`daily_seq_date DESC, daily_seq_no ASC`** (`#1, #2, #3...`) untuk Tab `Semua` maupun saat filter `Tgl Proses`/`Batch` aktif.
  - **Peringatan Merah Pembatalan di Scan Packing (`UniversalPackingWorkspace.tsx`, `universalFulfilmentScanService.ts`)**: Menambahkan `cancel_reason` pada `TARGETED_ORDER_LOOKUP_COLS` dan `UniversalOrderRecord`; saat paket berstatus **`Batal`**, **`On Hold`**, atau **`Pengembalian`** di-scan di Scan Packing, sistem menolak proses packing dengan alarm error dan menampilkan kartu peringatan merah tegas (**`PESANAN DIBATALKAN — JANGAN DI-PACKING!`**) lengkap dengan No. Pesanan, Resi, `#No Urut`, Customer, Ekspedisi, serta **Keterangan/Alasan Batal**.

## v2.72.4 — 9 Desember 2026
- **Perbaikan Sinkronisasi Lokasi Rak Live & Status Picking Manual Shipment (`pickingZoneAndAuditService.ts`, `gasManualShipment.ts`, `ManualProcessBatchModal.tsx`, `OnlineProcessBatchModal.tsx`, `ManualShipmentTab.tsx`, `RekapOrderViews.tsx`)**:
  - **Fix Delta Probe `log_produk.created_at` & SKU Baru (`pickingZoneAndAuditService.ts`)**: Memperbaiki query probe `log_produk` dari `timestamp=gt...` (HTTP 400 `42703`) menjadi `created_at=gt...`, serta mencatat perubahan `RESTOCKED` ke `changes` ketika SKU baru (`!prev`) memiliki stok rak.
  - **Akurasi Cursor Sync & Sinkronisasi Modal Batch (`gasManualShipment.ts`, `ManualProcessBatchModal.tsx`, `OnlineProcessBatchModal.tsx`)**: Menjaga `recordChannelStockSyncTimestamp('manual')` hanya saat `fetchStockForSkus` berhasil, menghapus fallback `|| new Date().toISOString()` pada `lastStockSyncIso`, menyinkronkan update async `stockMap` parent ke `liveStockMap`, menyertakan seluruh SKU item marketplace aktif di `batchSkus`, serta meneruskan `stockMapOverride` segar langsung ke `onPrintChecklist` & `onPrintPickingSj`.
  - **Delta Missing-SKU, `stockMapOverride` Cetak, & Refresh Pulihkan Sold (`ManualShipmentTab.tsx`)**: Menambahkan `fetchedStockSkusRef` agar pesanan/SKU baru yang masuk belakangan hanya me-refetch SKU yang belum pernah ditarik (`0` byte egress jika tidak ada SKU baru), menambahkan `stockMapOverride` pada `printPayload` (Ceklis Admin A4, SJ Picking A4, & Cetak Ulang) supaya tidak terpengaruh race condition state, serta me-refresh stok live 1 SKU dan memberi info batch saat `Pulihkan` item `Sold Out`.
  - **Penyempurnaan Indikator Lokasi (`RekapOrderViews.tsx`)**: Khusus Admin/Gudang (`canViewPickingObstacles && !isStoreUser`) pada mode Tabel & Kartu, menampilkan badge hijau **`✓ Diambil (X/Y)`**, **`Diambil X/Y`**, serta **`Stok 0 · Cek Pick`** (amber lembut) untuk pesanan `diproses` yang picking-nya sudah dicetak agar tidak membingungkan dengan badge merah `Kosong`.

## v2.72.3 — 9 Desember 2026
- **Auto-Zoom NDC ~90%, Pencahayaan Studio Tajam & Dual-Angle Gedung HD (`Warehouse3DVisualTab.tsx`, `warehouseExportRenderer.ts`, `WarehouseExportHdModal.tsx`)**:
  - Menghapus kebocoran gizmo floor-resize (`FH`) & handle (`HG`) saat `WMS_EXPORT_STUDIO` aktif agar hasil render bersih tanpa ikon kotak ungu/lingkaran.
  - Mengganti dinding kaca 4 sisi buram pada mode `whole_building` dengan dinding cutaway plaster (`whole_front`/`whole_back`) serta menyeimbangkan pencahayaan studio (`hemi = 0.52`, `sun = 0.95`, `studioFill = 0.24`, `toneMappingExposure = 0.96`, `interiorGlow = 0.24`) agar objek tajam dan tidak memutih/washed-out.
  - Mengganti `fitBoxCam` dengan auto-zoom screen-space NDC 8-iterasi (~90% isi bingkai) dan sudut cutaway lebar untuk ruko memanjang (`L > W * 1.6`).
  - Memperketat margin kanvas HD (`pad = 18*s`, `headerH = 82*s`, `footerH = 48*s`, `gap = 14*s`), mengubah caption panel 3D menjadi badge mengambang pojok (`drawOverlayBadge`), dan menambahkan export **Dual-Angle Tampak Keseluruhan Gedung Depan & Belakang** (`WHOLE_HALF` + `WHOLE_DUAL_3D`).

## v2.72.2 — 9 Desember 2026
**Modul**: Perbaikan Teks Hilang di Export 2D, Teks Bertumpuk di Denah 2D, & Ketajaman SSAA Capture 3D (`warehouseExportRenderer.ts`, `Warehouse2DFloorplanEditor.tsx`, `Warehouse3DVisualTab.tsx`, `WMS_FEATURE_REGISTRY.md`)
- **Perbaikan Teks Hilang di Export Blueprint 2D & Overflow Header (`warehouseExportRenderer.ts`)**:
  - Memperbaiki bug kanvas 2D yang menyebabkan label hilang total karena ukuran font meter sub-piksel (`0.18px`) terbuang oleh Chromium di dalam `ctx.scale(scale, scale)`: seluruh teks di `renderFloor2DToCanvas` kini memakai helper `drawBlueprintText` dalam piksel layar nyata (`1 / scale`, minimal `9.5px`), serta membatasi lebar judul header (`maxWidth`) agar tidak bertabrakan dengan indikator okupansi.
- **Anti-Tumpuk Teks Denah 2D & Export 2D (`Warehouse2DFloorplanEditor.tsx`, `warehouseExportRenderer.ts`)**:
  - Menyembunyikan label mengambang pada aksesori kecil (`laptop`, `printer`, `chair`) maupun objek bertumpuk di atas meja (`y > 0.15`, kecuali saat diseleksi di editor) serta menggambar siluet CAD minimalis sebagai penggantinya.
  - Merotasi label `-90°` secara otomatis pada rak/objek memanjang vertikal (`effH > effW * 1.35`) dan menerapkan `fitSvgLabel` / pemotongan presisi dalam `0.88 × span` agar teks tidak lagi tumpah menabrak rak di sebelahnya.
- **Render 3D Studio 2× Supersampling Anti-Blur (`Warehouse3DVisualTab.tsx`, `warehouseExportRenderer.ts`)**:
  - Mengaktifkan **2× WebGL Supersampling (SSAA)** (hingga buffer `3840px`), menonaktifkan *fog* & *damping* saat capture studio, memasang `maxAnisotropy` pada tekstur lantai/zona/walkway, memilih ujung lorong interior yang bebas objek dengan `cam.near = 0.08`, serta memakai `imageSmoothingQuality = 'high'` dan kompresi PDF `'MEDIUM'` agar hasil gambar 3D sangat tajam.

---

## v2.72.1 — 9 Desember 2026
**Modul**: Upgrade Render Studio Multi-Sudut & Auto-Framing Export Gambar HD (`Warehouse3DVisualTab.tsx`, `warehouseExportRenderer.ts`, `WarehouseExportHdModal.tsx`, `WMS_FEATURE_REGISTRY.md`)
- **Potret 3 Sudut Ruangan 3D per Lantai & Auto-Framing Ketat (`Warehouse3DVisualTab.tsx`, `warehouseExportRenderer.ts`)**:
  - Memperbaiki framing kamera export dengan kalkulasi proyeksi *bounding-box* (`fitBoxCam` pada FOV telefoto arsitektural `32°` dengan margin `90%`) serta merender tiap slot pada rasio aspek persis kontainernya (`getSlotPixelSizeForMode` + `drawCoverImage`) sehingga hasil 3D tampil dekat, tajam, dan mengisi bingkai tanpa bar hitam.
  - Menambahkan potret otomatis **3 sudut ruang berbeda per lantai**: **Sudut 1 (Isometrik Depan-Kanan)**, **Sudut 2 (Isometrik Belakang-Kiri 180°)**, dan **Sudut 3 (Perspektif Interior di Dalam Ruangan)** pada format **Presentasi 2D + 3 Sudut 3D (Grid 2×2)**, **Kolase 3 Sudut 3D Studio**, maupun **Terpisah 4 File per Lantai**.
- **Mode Studio Arsitektur Bersih Anti-Screenshot (`Warehouse3DVisualTab.tsx`, `WarehouseExportHdModal.tsx`)**:
  - Menambahkan toggle **Gaya Studio Arsitektur Bersih** (aktif default) saat export: mengganti backdrop ke studio netral `#f4f6fa`, menyembunyikan grid lantai editor (`GridHelper`), dataran rumput luas (`gnd`), serta titik kunci oranye; mengisolasi lantai aktif secara bersih dengan plinth & dinding cutaway matte plaster (atau ruangan tertutup + plafon + cahaya interior di Sudut 3); mengetatkan area bayangan `sun.shadow.camera`; serta memisahkan opsi **Tag Melayang di 3D** (nonaktif default agar render 3D bersih seperti foto katalog, sementara Denah 2D selalu menampilkan kode rak lengkap).

---

## v2.72.0 — 9 Desember 2026
**Modul**: Export Gambar HD Denah 2D & Visual 3D per Lantai untuk Share (`WarehouseExportHdModal.tsx`, `warehouseExportRenderer.ts`, `Warehouse3DVisualTab.tsx`, `WMS_FEATURE_REGISTRY.md`)
- **Bridge Render 3D HD per Lantai (`Warehouse3DVisualTab.tsx`)**:
  - Mengaktifkan `preserveDrawingBuffer: true` pada `THREE.WebGLRenderer` dan menambahkan protokol `WMS_CAPTURE_3D_FLOORS` untuk merender setiap lantai terpilih (plus opsi **Tampak Keseluruhan Gedung**) pada resolusi **Full HD (`1920×1080`)** atau **Ultra HD 2K (`2560×1440`)** secara otomatis dengan sudut kamera **Isometrik**, **Tampak Dekat**, **Tampak Atas 3D**, atau **Kamera Saat Ini**, menyembunyikan gizmo edit sementara lalu mengembalikan posisi kamera dan lantai semula tanpa merusak tata letak.
- **Renderer Kanvas 2D Blueprint & Komposisi Share HD (`warehouseExportRenderer.ts`)**:
  - Merender blueprint CAD Denah 2D beresolusi tinggi per lantai lengkap dengan seluruh 22 jenis aset, kode lokasi WMS, progres okupansi rak, heatmap kapasitas, serta opsi penyusunan **Kombinasi 2D + 3D** (panel 2D & 3D berdampingan), **Terpisah 2D & 3D**, **Visual 3D Saja**, atau **Denah 2D Saja** lengkap dengan judul gedung/lantai, okupansi, timestamp, dan legenda kapasitas.
- **Modal Export & Paket Share Praktis (`WarehouseExportHdModal.tsx`)**:
  - Tombol **Export Gambar HD** tersedia di toolbar standar, Fullscreen Edit, dan HUD Presentasi; mendukung pratinjau pembesaran gambar, **Salin Gambar ke Clipboard** (langsung `Ctrl+V` ke WhatsApp Web), **Share Native**, unduh **PNG satu per satu**, paket **`.ZIP` (`jszip`)**, atau **1 file PDF presentasi multi-halaman 16:9 (`jspdf`)**.

---

## v2.71.2 — 9 Desember 2026
**Modul**: Paritas Lengkap Denah 2D dengan Versi 3D (`Warehouse2DFloorplanEditor.tsx`, `Warehouse3DVisualTab.tsx`, `WMS_FEATURE_REGISTRY.md`)
- **Katalog 22 Aset Lengkap Setara 3D (`Warehouse2DFloorplanEditor.tsx`)**:
  - Memperluas palet Denah 2D dari 9 jenis menjadi seluruh **22 jenis aset 3D** dalam 3 kategori (**Rak & Penyimpanan**: `Rak Bertingkat`, `Rak Gantung`, `Koli Baju`, `Rak Sepatu`, `Rak Alat Jahit`, `Area / Zona`; **Office & Operasional**: `Meja QC`, `Peti / Packing`, `Meja`, `Kursi Kantor`, `Bangku`, `Laptop`, `Printer`, `Mesin Jahit`, `Mesin Obras`; **Struktur Gedung**: `Walkway`, `Dinding`, `Pintu`, `Jendela`, `Tangga`, `Ruangan`, `Kamar Mandi`) dengan dimensi dan properti bawaan 1:1 terhadap `3D`.
  - Menambahkan rendering CAD 2D untuk `window`, `room`, `bath` serta area sentuh minimum (`0,55m`) untuk aset berukuran kecil (`laptop`, `printer`, `chair`), plus otomatis menyalakan `Furnitur: ON` saat menambahkan furnitur/office dan menampilkan nama gedung dinamis pada banner kanvas (`buildingName`).
- **Perbaikan Drag, Pintasan Keyboard, Kontrol Lantai, & `Daftar & Massal` (`Warehouse2DFloorplanEditor.tsx`, `Warehouse3DVisualTab.tsx`)**:
  - Memperbaiki *pointer capture* (`svgRef.current` + `onPointerCancel`) saat menyeret aset di kanvas, memberi notifikasi jelas jika aset sedang terkunci, menyalakan **`defaultEditMode`** otomatis di Denah 2D saat membuka **Fullscreen Edit** (serta mengunci `forceViewOnly` saat Presentasi), dan menambahkan pintasan keyboard (`Arrow` untuk geser, `R` putar 90°, `L` kunci/buka, `Delete`/`Backspace` hapus).
  - Menambahkan panel **Ukuran & Lantai** (edit `L/W/H`, `Tambah Lantai`, `Hapus Lantai Terakhir`), **Kunci / Buka Lantai**, tombol **Geser Cepat** + dropdown **Pindah Lantai** di Inspector.
  - Menghapus penyembunyian `door`/`wall`/`window`/`stairs`/`bath` di tab **Daftar & Massal**, menambahkan filter **Struktur & Office**, kontrol **+ Tambah Aset** langsung di atas daftar, dan tombol aksi cepat (**Geser `← ↑ ↓ →`**, **Putar 90°**, **Kunci/Buka**, **Duplikat**, **Hapus**) di setiap kartu daftar.

---

## v2.71.1 — 9 Desember 2026
**Modul**: Kloning Struktur & Tata Letak Antar Gedung (`Warehouse3DVisualTab.tsx`, `WMS_FEATURE_REGISTRY.md`)
- **Fitur Kloning Gedung 1-Klik (`Warehouse3DVisualTab.tsx`)**:
  - Menambahkan tombol & modal **Kloning Gedung** (tersedia baik di toolbar standar maupun toolbar **Fullscreen Edit**) agar pengguna dapat menyalin desain dari gedung yang sudah ada (mis. **Gudang 1**) ke gedung aktif (mis. **Gudang 3 — Ruko Warehouse NEW**).
  - Mendukung 2 mode kloning: **Struktur Gedung Saja (Rekomendasi)** yang menyalin dimensi seluruh lantai beserta properti permanen bangunan (`Pintu`, `Tangga`, `Kamar Mandi`, `Jendela`, `Ruangan`, plus opsi `Dinding Partisi`) dan mengosongkan rak/meja/koli agar langsung siap diisi layout baru; serta **Kloning Penuh Semua Aset (Tanpa Kode Rak WMS)** yang menghapus `wmsCode` otomatis untuk mencegah bentrok antar gedung, plus opsi menjaga skala lebar gedung tujuan jika lebar ruko berbeda (`1×` vs `2×`).

---

## v2.71.0 — 8 Desember 2026
**Modul**: Multi-Gudang Visual 2D/3D (4 Ruko), Fullscreen Presentasi/Edit, Setup Penempatan Prefix, & Mobile 3D Guard (`Warehouse3DVisualTab.tsx`, `Warehouse2DFloorplanEditor.tsx`, `RackCapacityDashboard.tsx`, `InventoryView.tsx`, `rackCapacityService.ts`, `supabase.ts`)
- **Arsitektur Multi-Gudang 4 Ruko / 3 Gedung + Extensible (`rackCapacityService.ts`, `Warehouse3DVisualTab.tsx`, `Warehouse2DFloorplanEditor.tsx`)**:
  - Mendukung 3 gedung default (total 4 ruko): **Gudang 1 — Ruko Warehouse** (`1 ruko`, 4 lt `16.6×4 / 15×4 / 15×4 / 12×4`, menjaga tata letak `warehouse_3d_layout_v1` tetap utuh), **Gudang 2 — Ruko Blok F (Office)** (`2× ruko`, 4 lt lebar `8m` dengan starter rak `STUDIO/SHOPEE/TIKTOK/IGLIVE` di Lt.1 & Office/Meeting di Lt.2), dan **Gudang 3 — Ruko Warehouse NEW** (`1 ruko`, 4 lt ukuran identik Ruko Warehouse).
  - Menambahkan **Multi-Gudang Switcher Strip**, isolasi `docKey` (`wms_system_docs` ber-Watermark Gate ~150B per gedung) & `localStorage[storageKey]` per gedung di dalam iframe 3D (`ACTIVE_STORAGE_KEY`, `ACTIVE_BUILDING_ID`), serta `floorLabels`, `buildingName`, `buildingPrefixes` dinamis pada Denah 2D & HUD 3D.
- **Pengaturan Gedung & Penempatan Prefix via Menu Setup (`RackCapacityDashboard.tsx`, `supabase.ts`)**:
  - Menambahkan Tab **5. Gudang & Ruko** di Modal Setup Kapasitas untuk mengatur nama, jumlah ruko, skala lebar `1× (4m)` / `2× (8m)`, label tiap lantai, serta form **Tambah Gedung / Ruko Baru**.
  - Menambahkan dropdown **Penempatan Gudang** pada setiap zona di Tab 1 & Tab 3 (mendukung rentang nomor maupun lokasi statis), strip filter gedung di Dashboard Kapasitas, tombol pintasan **Setup Gudang & Prefix** dari layar 2D/3D, dan **`registerDynamicRackZones`** di `supabase.ts` agar prefix baru langsung dikenali `getAreaFromLokasi` tanpa dianggap `Anomali`.
- **True Native Browser Fullscreen — Mode `Preview Only` & `Mode Edit` (`Warehouse3DVisualTab.tsx`, `Warehouse2DFloorplanEditor.tsx`)**:
  - Menggunakan Fullscreen API browser native (`requestFullscreen` + listener `fullscreenchange`) untuk tampilan presentasi penuh layar penuh yang sesungguhnya, mendukung perpindahan 1-klik antara **Preview Only** (drag/handle/edit terkunci di 3D & 2D `forceViewOnly`, inspeksi stok live tetap aktif) dan **Mode Edit** (panel perancang 3D / editor 2D aktif penuh + simpan ke server) tanpa keluar fullscreen.
- **Sembunyikan Visual 3D di Tampilan Mobile (`InventoryView.tsx`)**:
  - Tab **3D Visual**, tombol pintasan `Denah 2D`, dan mount `Warehouse3DVisualTab` hanya aktif pada viewport desktop (`>= 768px`) agar tampilan seluler tetap ringan, bersih, dan fokus pada **Dashboard Kapasitas**, **Stok Produk**, **Scanner**, dan **Log**.

---

## v2.70.3 — 8 Desember 2026
**Modul**: Perbaikan Edit Riwayat Log Presensi (`PresensiView.tsx`, `HrRekapView.tsx`, `supabase.ts`, `.agents/skills/wms-hr-integrity-guardrails/SKILL.md`)
- **Ganti Jalur Simpan Edit Log Presensi ke `updatePresensiRecord` (`PresensiView.tsx`, `supabase.ts`)**:
  - Memperbaiki bug di tab **Riwayat Log Presensi** yang sebelumnya memanggil `submitPresensiRecord` (fungsi tap masuk/pulang mandiri) sehingga edit Admin selalu tertimpa kembali oleh nilai lama (`isDuplicateWmsCheckIn` & `|| existing.jam_*`), tidak bisa mengosongkan jam/catatan, dan menimpa `status`/`catatan` manual dengan kalkulasi telat otomatis.
  - Memperketat `updatePresensiRecord(id, updates)` di `supabase.ts`: menyaring hanya kolom tabel `presensi` (membuang `nama`), menormalkan `""`/`"-"` menjadi `null` dan `.` menjadi `:`, serta memverifikasi pembaruan baris via `.select(...).maybeSingle()`.
- **Modal Edit Presensi Responsif & Presisi `HH:mm:ss` (`PresensiView.tsx`, `HrRekapView.tsx`)**:
  - Mengganti editor inline tabel 9 kolom menjadi **Modal Edit Log Presensi** yang nyaman di desktop & mobile, mendukung `<input type="time" step="1">` untuk format `HH:mm:ss`, tombol **Kosongkan** pada `jam_masuk`/`jam_pulang`, opsi **Shift** lengkap (`master_shift` + standar), **Status** lengkap (`Hadir`, `Tepat Waktu`, `Terlambat`, `Izin`, `Cuti`, `Sakit`, `Alpha`, `Libur`), tombol opsional **Hitung Status Telat** (toleransi 15 menit), serta tombol **Hapus Log** di tab Log Presensi dan penyelarasan hak `menu_hr_approval`.
  - Menyelaraskan `HrRekapView.tsx` agar tombol Edit menormalkan `jam_masuk`/`jam_pulang`, menyertakan opsi `Cuti` & `Libur`, tombol **Kosongkan** jam, serta memperbarui state in-place tanpa egress ekstra.

---

## v2.70.2 — 8 Desember 2026
**Modul**: Hotfix Anti-Lag, Anti-Crash, & Anti-`STOCK_RESET` Storm Sinkronisasi Delta (`localDb.ts`, `supabase.ts`, `putawayService.ts`, `locationRelocationService.ts`, `scannerOutboxService.ts`, `useInventoryStock.ts`, `App.tsx`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`)
- **Hentikan Deserialisasi 30.008 Produk per Tick Sync & Lock IndexedDB (`supabase.ts`, `localDb.ts`)**:
  - Mengganti `getAllProductsFromLocalDb()` pada pengecekan awal `syncSmartLowEgressCache()` dengan `getProductsCountFromLocalDb()` (`store.count()`, ~0,2ms, nol deserialisasi).
  - Mengubah `getAllProductsFromLocalDb()` menjadi transaksi `'readonly'`, membagi penulisan `saveInventoryStocksToLocalDb()` ke chunk 1.500 baris + `yieldToMain()`, dan membuat `replaceAllProductLocationsInLocalDb()` hanya menulis produk yang benar-benar berubah (`merge` diff-only) serta melewati penulisan ganda stok (`{ skipSaveStocks: true }`).
- **Hentikan Global `STOCK_RESET` Storm saat Putaway, Relokasi, & Outbox (`putawayService.ts`, `locationRelocationService.ts`, `scannerOutboxService.ts`)**:
  - Menghapus `bumpCloudCacheEpoch('STOCK_RESET')` & `invalidateStokFisikCache()` dari operasi rutin Putaway, Relokasi Rak, dan Outbox Scanner (kini cukup `fetchStockForSkus(..., { forceRefresh: true, emitStockDelta: true })` per-SKU karena `log_produk` sudah mendorong delta otomatis). `STOCK_RESET` dipertahankan khusus untuk Purge Lokasi & Undo SO.
- **UI 60fps Saat Burst Scan WA & Halaman Kapasitas (`useInventoryStock.ts`, `App.tsx`)**:
  - Menghapus penulisan ulang 7.086 baris IDB duplikat di `useInventoryStock.ts`, men-dedup `lastAppliedMemRef`, men-throttle update UI `lastSyncedAt` (60 detik), menaikkan `CATCHUP_STALE_MS` ke 45 detik, serta membungkus `bump()` dan pembaruan 30k `productDatabase` di `App.tsx` ke dalam `startTransition`.
  - Menghapus `flushLogDeltas` 500ms di `App.tsx`, menggabungkan burst `log_produk` dalam jendela 3.000ms, dan menyesuaikan interval cek latar belakang menjadi 60 detik (tab focus) / 3 menit (aktif).

---

## v2.70.1 — 8 Desember 2026
**Modul**: Perbaikan Scan Packing Resi Kosong, Guard Anti-Salah-Masuk `Scan Manual`, & Dukungan Lazada (`UniversalPackingWorkspace.tsx`, `universalFulfilmentScanService.ts`, `onlineFulfilmentService.ts`)
- **Tautkan Resi 1-Langkah via Scan No. Pesanan (`UniversalPackingWorkspace.tsx`, `universalFulfilmentScanService.ts`, `onlineFulfilmentService.ts`)**:
  - Menangani kasus pesanan yang sudah masuk di Data Pesanan tetapi `tracking_no` masih kosong (akibat impor sebelum Atur Pengiriman di marketplace): saat scan resi tidak ditemukan dalam kondisi online, layar Packing langsung menampilkan input inline **"Tautkan resi ... ke No. Pesanan"** (`handleLinkMissingResiByOrderNo`).
  - Menambahkan `attachTrackingNoToUniversalOrder` + surgical single-row `patchOnlineOrderTrackingNoDirect` (~200B, tanpa menimpa resi yang sudah ada) agar begitu No. Pesanan ditemukan, resi otomatis disimpan ke database dan sesi `Scan Pesanan` langsung terbuka.
- **Guard Anti-Salah-Masuk `Scan Manual` & Auto-Kembali ke `Scan Pesanan`**:
  - Saat operator memulai sesi di mode `Scan Manual` dengan resi/referensi, sistem memeriksa cepat apakah kode tersebut sudah terdaftar di data pesanan WMS; jika terdaftar, otomatis dialihkan ke mode `Scan Pesanan` agar status pesanan dan validasi SKU tetap berjalan normal.
  - Seusai menyimpan transaksi `Scan Manual`, mode stasiun otomatis kembali ke `Scan Pesanan` sehingga paket berikutnya tidak tertahan di `Scan Manual`.
- **Dukungan Kanal Lazada & Deteksi Resi `SPXID...C` (`universalFulfilmentScanService.ts`)**:
  - Menambahkan `lazada` ke `UniversalOrderSource`, `UNIVERSAL_SOURCE_LABELS`, `isOnlineMarketplaceSource`, `searchOfflineCachedOrdersByCode`, dan `warmUniversalOfflineOrdersCache`.
  - Memperbarui pola `looksLikeWaybill` pada `diagnoseWrongPackingScan` agar format resi alfanumerik (`SPXID...C`, `IN-2-...`, dll.) yang terscan di kolom SKU terdeteksi jelas sebagai barcode resi, bukan "SKU tidak terdaftar".

---

## v2.70.0 — 8 Desember 2026
**Modul**: Auto-Sync Delta Stok Fisik & Update Database Master Hemat Egress (`supabase.ts`, `localDb.ts`, `useInventoryStock.ts`, `App.tsx`, `UpdateDatabaseModal.tsx`, `InventoryView.tsx`, `RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`)
- **Perbaikan Sinkronisasi Halaman Kapasitas, Denah 2D/3D, & Inventory (`useInventoryStock.ts`, `supabase.ts`)**:
  - Menghubungkan listener `wms_sku_locations_patched` ke `useInventoryStock` (`applyDelta`) sehingga perubahan rak dari delta sync (`R010`, putaway, `#IN`/`#OUT`, mutasi) langsung memperbarui Halaman Kapasitas & Denah 2D/3D secara real-time tanpa manual refresh, sekaligus menghapus query duplikat realtime `stok_real_fisik` saat `InventoryView` terbuka.
  - Mengganti boolean `isSmartDeltaSyncRunning` dengan shared `inflightSmartDeltaSync`, menambah `patchMemoryStokFisikCacheForSkus` in-place (tanpa wipe 1,2 MB cache memori saat scan), serta menginisialisasi watermark (`recordInitialSyncWatermarks`) sesudah cold-start / Force Refresh agar mutasi 5 menit pertama tidak terlewat.
- **Catch-Up Otomatis & Hemat Egress (`App.tsx`)**:
  - Menyatukan debounced `log_produk` SKU delta flusher (1.000ms, skip & defer saat `document.hidden` lewat `pendingHiddenCatchupRef`), menambah catch-up otomatis saat WebSocket `SUBSCRIBED` reconnect, `visibilitychange` (cooldown 30s atau langsung jika ada mutasi tertunda saat tab tertutup), serta heartbeat ringan ~250B tiap 90 detik hanya saat tab aktif.
- **Update Database Master Berbasis Delta Diff (`UpdateDatabaseModal.tsx`, `supabase.ts`)**:
  - Menjadikan **Update Cepat (Hanya Perubahan)** sebagai mode default (opsi `Reset Penuh` tetap tersedia) melalui `computeMasterProdukDeltaDiff` + `importMasterProdukDeltaBatch` dengan `updated_at` eksplisit dan `bumpCloudCacheEpoch('MASTER_DELTA')`, ditambah paginasi delta hingga 5.000 baris (`order=updated_at.asc,sku.asc`) di `syncSmartLowEgressCache()` serta broadcast `catalog_updated` ber-jitter 1,5–6s (ditunda jika tab hidden, mengabaikan sender sendiri via `WMS_CLIENT_INSTANCE_ID`).
- **Indikator Status Auto-Sync Pasif (`InventoryView.tsx`, `RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`)**:
  - Menampilkan status `Auto-sync · HH:mm` / `Menyinkronkan...` di Halaman Kapasitas desktop & mobile.

---

## v2.69.3 — 8 Desember 2026
**Modul**: Optimasi Performa Global Desktop Browser & Mobile PWA — Anti-Patah2, Zero 1s Re-Render Storm, Isolasi Tab Mobile, & 0 Temuan Audit Performa (`OnlineDeadlineCountdown.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `ManualShipmentTab.tsx`, `PesananSayaView.tsx`, `App.tsx`, `MinimizedWorkspacesDock.tsx`, `OfflineProtectionBar.tsx`, `index.css`, 7 modal guarded + 10 file $O(1)$ lookup, `.agents/skills/wms-performance-anti-freeze/SKILL.md`)
- **Isolasi Tick 1-Detik Marketplace (`OnlineDeadlineCountdown.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`)**:
  - Memindahkan countdown batas kirim ke komponen leaf `React.memo` **`OnlineDeadlineCountdown`** yang berbagi 1 modul timer `useSharedSecondClock` (jeda otomatis saat tab tidak aktif atau `document.visibilityState !== 'visible'`, dan memakai timer 30 detik bila sisa waktu `>= 6` jam).
  - Menghapus `setInterval(..., 1000)` + ketergantungan `nowMs` pada `filteredOrdersBeforeStorePull` agar komponen 4.600–5.300 baris tidak ikut re-render tiap detik, sekaligus menambahkan `useDeferredValue(searchTerm)` di `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, dan `ManualShipmentTab` agar input pencarian tetap responsif 60fps tanpa jeda ketikan, serta memoize `adaptedOrdersForStorePull` saat `showStorePullModal` tertutup.
- **Isolasi Tab Mobile `< 1024px` & Stabilitas Root (`PesananSayaView.tsx`, `App.tsx`)**:
  - Memastikan `PesananSayaView` hanya me-render **1 tab aktif** pada perangkat seluler (`< 1024px`) dan tetap mempertahankan Lazy Visited-Tab Keep-Alive hanya di Desktop (`>= 1024px`), membungkus perpindahan tab dalam `startTransition`, serta meneruskan `isTabActive={isPageVisible && isVisible}`.
  - Me-memoize `allLiveChatSkus`, `allFloatingLiveChatSkus`, `handleRefreshCatalogForce`, dan `handleDashboardNavigate` di `App.tsx` untuk mencegah alokasi ulang 28.000+ SKU & re-render lintas modul Keep-Alive.
- **Penghentian Thrashing Timer Root & Relaksasi GPU Mobile (`MinimizedWorkspacesDock.tsx`, `OfflineProtectionBar.tsx`, `index.css`)**:
  - Menambahkan komparasi value-equality (`isSameDraftSummary`) sebelum `setState` pada `MinimizedWorkspacesDock`, menjeda interval saat `document.visibilityState !== 'visible'`, serta melonggarkan interval fallback menjadi 15s (`MinimizedWorkspacesDock`) & 20s (`OfflineProtectionBar`).
  - Mematikan `backdrop-filter: blur(...)` viewport-luas pada `.wms-liquid-glass-bar`/`.wms-liquid-glass-orb` serta animasi `.wms-page-enter` pada layar mobile (`<= 767px`) untuk membebaskan beban kompositor PWA HP.
- **0 Temuan `HIGH/CRITICAL` pada Audit Performa (`wms_perf_audit.cjs`: `highOrCritical` 23 → 0)**:
  - Menambahkan guard `if (!isOpen)` di seluruh `useMemo` pra-return pada 7 modal (`NotificationHubModal`, `OnlineStorePullModal`, `BulkUpdateSjModal`, `PutawayCreateModal`, `PutawayPreviewModal`, `ProduksiShareModal`, `ChecklistPrintModal`).
  - Mengganti seluruh 16 panggilan linear $O(28.000)$ `productCatalog.find(...)` menjadi lookup $O(1)$ `buildProductLookupMap(productCatalog)` (`WeakMap`-cached) / `fastFindCatalogProduct` di 10 file (`FulfillmentRefillModal`, `ImportStokModal`, `DistribusiPickingModal`, `DistribusiStoreTab`, `ManualShipmentTab`, `PickingTasksView`, `StockOpnameView`, `gasTarikanMD`, `scannerOutboxService`, `whatsapp`).

---

## v2.69.2 — 7 Desember 2026
**Modul**: Pembaruan Layout Cetak Lembar Ceklis Admin A4 & SJ Picking A4 (`OnlineChecklistA4PrintView.tsx`, `printSessionGuard.ts`, `index.css`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `.agents/skills/wms-print-receipt-documents/SKILL.md`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Pemisahan Kolom Ekspedisi & Warna Font Khusus (`OnlineChecklistA4PrintView.tsx`, `printSessionGuard.ts`, `IGLiveTab.tsx`)**:
  - Memisahkan **`Ekspedisi`** dari **`No. Pesanan & Resi`** menjadi kolom terpisah pada Lembar Ceklis Admin A4 (`Shopee`, `TikTok & Tokopedia`, `Website`, `WooCommerce`, dan `IG Live`).
  - Menambahkan **`getCourierPrintColorStyle`** untuk membedakan warna font cetak tiap ekspedisi (`Instan` merah tua, `Same Day` oranye tua, `JNE` hijau tua, `SPX` biru royal, `J&T` ungu, `SiCepat` teal, `AnterAja` magenta, `Ninja/IDX` indigo, serta ekspedisi lainnya secara deterministik).
- **Jeda Baris Tipis Antar No. Pesanan**:
  - Menambahkan 1 baris pemisah tipis (`height: 5px`, `#e2e8f0`) di antara satu pesanan dengan pesanan berikutnya agar mudah dibaca & dicek.
- **Header Berulang & Margin Seragam Antar Halaman (`printSessionGuard.ts`, `index.css`)**:
  - Memindahkan judul dokumen & ringkasan batch ke dalam `<thead>` pada Lembar Ceklis A4 maupun SJ Picking A4 agar judul & header kolom otomatis berulang di halaman ke-2 dst., menghapus `@page { margin: 0 }` global di `index.css`, dan menerapkan `@page wms-a4-page { size: A4 portrait; margin: 10mm 8mm; }` pada `.wms-a4-print-root`.

---

## v2.69.1 — 7 Desember 2026
**Modul**: Perbaikan Stok Store Tidak Tampil di Lembar Ceklis A4, SJ Picking A4, & Tabel Saat Cache `b` Stale / SKU Belum di `stockMap` (`supabase.ts`, `storePullRequestUtils.ts`, `pickingZoneAndAuditService.ts`, `onlineFulfilmentService.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Precedence `dealpos_channels > b` & Delta Sync (`supabase.ts`, `storePullRequestUtils.ts`, `pickingZoneAndAuditService.ts`)**:
  - Memperbaiki **`syncSmartLowEgressCache()`** (`supabase.ts`) agar ikut menyinkronkan `b` dan `d` saat delta-merge `master_produk` (sebelumnya hanya `dealpos_channels` yang di-merge sehingga nilai `0` lama pada `b` tertinggal).
  - Membalik urutan baca di **`getAllStoreStocksForSku`** dan **`diagnosePickingObstaclesForSkus`** menjadi `dpCabang > dpB > dpMap > bMap` sehingga cache `b` yang stale (`0`) tidak pernah menutupi stok cabang terbaru di `dealpos_channels`, sekaligus memindai flat `dealpos_channels` untuk Store non-prioritas (tetap memblokir `dpMap.TP` Tag Price `>= 10000` serta key `'CABANG'` & `'B'`).
- **Fallback 0-Byte Egress di Lembar Ceklis A4, SJ Picking A4, & Tabel (`onlineFulfilmentService.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`)**:
  - Menambahkan **`resolveDisplayStoreStocksForItem`** sehingga apabila pesanan berstatus selesai (`handed_over`) atau dicetak ulang membuat SKU `KOSONG` (mis. `BF26KBX02BAD`) belum berada di `stockMap`, cetakan **Lembar Ceklis Admin A4**, **SJ Picking A4**, **IG Live Ceklis A4**, dan kolom **Lokasi** tabel otomatis menampilkan cadangan Store (`Store: LMP [1], LVL [2], LWS [2]`) langsung dari Master Produk (**0 byte egress**, Merah Bold).

---

## v2.69.0 — 7 Desember 2026
**Modul**: Rekap Laporan Cut-Off Harian Pesanan Diproses Format PDF & Excel Lintas 5 Kanal (`onlineFulfilmentService.ts`, `onlineCutoffReportExport.ts`, `OnlineDailyCutoffReportModal.tsx`, `PesananSayaView.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `whatsapp.ts`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Laporan Cut-Off Harian PDF & Excel (`onlineCutoffReportExport.ts` & `OnlineDailyCutoffReportModal.tsx`)**:
  - Menambahkan modal & generator ekspor **`Rekap Cut-Off`** (`PDF Landscape A4` via `jsPDF` + `autoTable` & `Excel .xlsx` 2-sheet via `ExcelJS`: `Ringkasan Cut-Off` dan `Detail Pesanan` dengan rumus `=SUM(...)`, format teks `'@'` untuk No. Pesanan/No. Resi/SKU, dan blok tanda tangan 3 kolom).
  - **Filter Ketat Pasca-Siap Diproses & Tanpa Lokasi Picking**: Hanya merangkum pesanan terimpor WMS yang telah berpindah dari status `Siap Diproses` (`wms_status` di `processing`, `packed`, `ready_pickup`, `handed_over`, `pending`, `hold`, `check`; serta opsi sertakan `cancelled`/`returned`) pada tanggal `daily_seq_date` / timestamp WIB terpilih, **tanpa melampirkan kolom lokasi picking** dan tanpa fetch `stok_real_fisik`.
  - **Cakupan 5 Kanal Lengkap (Shopee, TikTok & Tokopedia, Website, WooCommerce, & Lazada)**: Memperluas `ALL_ONLINE_REPORT_MARKETPLACES`, `getMarketplaceLabel('lazada')` = `'Lazada'`, `getMarketplaceBatchPrefix('lazada')` = `'LZD'`, serta routing WA `LZD-`/`LAZADA` di `whatsapp.ts`; user bisa memilih semua kanal sekaligus atau memilih kanal tertentu di memori (0 byte egress tambahan) dan mengaksesnya lewat tombol **`Rekap Cut-Off`** di `PesananSayaView` maupun menu `⋯` di tiap tab Marketplace (diblokir untuk akun Store).

---

## v2.68.1 — 7 Desember 2026
**Modul**: Perbaikan Modul Picking WA Grup (Pesanan Online/Marketplace & Blok F), Anti False-Positive Fonnte, Whitelist Webhook GAS, & Hidrasi Stok Store 0-Egress (`whatsapp.ts`, `onlineFulfilmentService.ts`, `pickingZoneAndAuditService.ts`, `gasManualShipment.ts`, `igLiveService.ts`, `pickingSync.ts`, `PickingTasksView.tsx`, `OnlineFulfilmentSetupModal.tsx`, `OnlineProcessBatchModal.tsx`, `OnlinePickingObstaclesModal.tsx`, `OnlineMarketplaceTab.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `IGLiveTab.tsx`, `gas/Code.js`, `gas/fonnte_handler.js`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Perbaikan Stok Store (`BTS [1]`, `CPJ [1]`, `MKG [1]`) Sempat Tidak Muncul di User Lain (`0 Byte Egress`, `onlineFulfilmentService.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `OnlineProcessBatchModal.tsx`)**:
  - Menambahkan **`computeDisplayStoreStocksForSku`** (memakai `getAllStoreStocksForSku` agar aman dari kebocoran Tag Price `TP >= 10000` serta mendukung fallback Store non-prioritas) dan **`hydrateStockMapStoreStocks`** yang diturunkan via `useMemo` pada `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, dan `IGLiveTab` sehingga `storeStocks` otomatis terhidrasi segera setelah `productCatalog` selesai dimuat async (mengatasi *race condition* mount awal saat katalog masih `[]`, dengan *strict diff-check* referensi `Map` agar 0 re-render sia-sia dan 0 byte egress).
  - Menambahkan **`fetchMissingActiveSkusAvailability`** pada callback `onDeltaSynced` (`useOnlineOrdersSmartSync`) agar pesanan baru yang masuk lewat sync antar-admin langsung memperoleh info lokasi & stok cabang tanpa re-fetch penuh, menyelaraskan `IGLiveTab` agar memakai `fulfilmentSetupRef.current`, serta menambahkan `buildFallbackEntry` pada `deltaSyncLiveStockForSkus` di `OnlineProcessBatchModal`.
- **Routing Dual-Group Resmi Picking WA (`whatsapp.ts` & `onlineFulfilmentService.ts`)**:
  - Menetapkan default resmi **`DEFAULT_ONLINE_PICKING_WA_GROUP = '120363430508883535@g.us'`** (`setup.onlineWaGroupTarget`) untuk pesanan online / marketplace (`Shopee`, `TikTok/Tokopedia`, `Website`, `WooCommerce`, `IG Live` zona Warehouse) dan **`DEFAULT_BLOK_F_PICKING_WA_GROUP = '6289651864089-1537358005@g.us'`** (`setup.blokFWaGroupTarget`) untuk seluruh job split **Blok F (`-BF`)**.
  - Menambahkan **`normalizeOnlineFulfilmentSetup`** pada seluruh jalur return `fetchOnlineFulfilmentSetup` (termasuk snapshot cache IndexedDB) agar cache lama tanpa `onlineWaGroupTarget` / `blokFWaGroupTarget` tetap terisi default resmi sebelum admin menyimpan ulang.
  - Mengekspor **`resolveOnlineWaGroupTarget`**, **`resolveBlokFWaGroupTarget`**, dan **`resolvePickingWaGroupForSj`** serta menyelaraskan **`igLiveService.ts`**, **`gasManualShipment.ts`** (`-BF`), **`pickingZoneAndAuditService.ts`** (`sendShortageToBlokFPickingSupabase`), **`pickingSync.ts`**, dan **`PickingTasksView.tsx`** (`handleSendPickingWa`) agar tidak lagi fallback ke grup Warehouse/Store yang salah.
- **Perbaikan Bug Kirim & Laporan Error Fonnte (`whatsapp.ts`, `OnlineProcessBatchModal.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `OnlinePickingObstaclesModal.tsx`)**:
  - Memperbaiki **`sendFonnteMessage`**: menolak HTTP 200 dengan body JSON `{ status: false, reason }` (sebelumnya `|| response.ok` menyebabkan *false positive* sukses), tidak mengirimkan `countryCode=62` pada target grup `@g.us`, dan menambah fallback membaca `wms_settings` cloud apabila token lokal belum terhidrasi.
  - Menampilkan toast peringatan `waWarnings` di `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab` pada **semua** channel (termasuk `channel === 'app'` + `alsoSendWa`), menampilkan `res.waError` di `OnlinePickingObstaclesModal`, serta menambahkan indikator grup target & peringatan token kosong di `OnlineProcessBatchModal`.
  - Menambahkan field **`Grup WA Picking Pesanan Online / Marketplace`** + tombol **`Test Kirim`** berdampingan dengan **Blok F** di `OnlineFulfilmentSetupModal`, tombol **`Salin Blok F`** di `OnlineProcessBatchModal`, serta aksi **`Kirim ke Grup WA Picking (Fonnte)`** (`resendOnlineBatchPickingWa`) dan parameter `marketplace` di `generateOnlinePickingWaMessage`.
- **Whitelist Grup Blok F di GAS Fonnte Webhook (`gas/Code.js` & `gas/fonnte_handler.js`)**:
  - Menambahkan `"6289651864089-1537358005@g.us"` ke `ALLOWED_GROUPS_LOG_PRODUCT` bersama `"120363430508883535@g.us"` dan memperbarui regex pencocokan ID grup tanpa suffix dari `/^\d+$/` menjadi `/^[\d-]+$/` agar balasan scan `#OUT` dari Grup Blok F selalu diproses.

---

## v2.68.0 — 7 Desember 2026
**Modul**: Wording Tarik Store v2, Tabel Multi-Filter/Sort (Penerimaan Barang, Riwayat SJ, Pengiriman Store), Scan Foto Dokumen Pengiriman, & Scan Packing Manual (`storePullRequestUtils.ts`, `OnlineStorePullModal.tsx`, `MultiSelectFilterPopover.tsx`, `MutasiStoreTab.tsx`, `DistribusiStoreTab.tsx`, `PengirimanDocPhotoScanTab.tsx`, `PengirimanStoreTab.tsx`, `universalFulfilmentScanService.ts`, `UniversalPackingWorkspace.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Penyempurnaan Wording Tarik Store (`storePullRequestUtils.ts` & `OnlineStorePullModal.tsx`)**:
  - Memperbarui template pesan permintaan tarik Store menjadi lebih ringkas & operasional sesuai SOP tim: pembuka `"Mohon bantuan untuk disiapkan dan dimutasikan dealpos ke Warehouse untuk kebutuhan pesanan {channel}:"`, dikelompokkan rapi per `No. Pesanan`, baris batas kirim `SLA : DD MMM, HH.mm`, serta penutup `"Mohon konfirmasinya agar dapat saya aturkan pengambilan produknya melalui gosend/grab ataupun kurir internal (OB). Terima kasih."`.
  - **Klasifikasi Urgensi Ketat (Tanpa Emoji `⚠️`)**: **Instan = URGENT** (`— INSTAN (URGENT)` + baris atas `URGENT — Mohon dapat dikonfirmasi dan diproses segera.`), **Same Day = MEDIUM** (`— SAME DAY (MEDIUM)` tanpa tag urgent, kecuali batas SLA tersisa `<= 1 jam`), dan **Reguler dengan SLA `<= 1 jam` = URGENT**.
  - **Shortage-Only Qty & Pengaturan Urutan Store**: Mengunci qty permintaan di wording strictly pada kekurangan stok (`shortageQty = max(0, orderedQty - whQty)`) dan memindahkan pengaturan urutan prioritas Store secara eksklusif ke modal **`Pengaturan Fulfilment`** (`OnlineFulfilmentSetupModal`).
- **Pemisahan Kolom & Multi-Filter/Sort Penerimaan Barang (`MutasiStoreTab.tsx` + `MultiSelectFilterPopover.tsx`)**:
  - Memecah kolom gabungan pada tabel Desktop Riwayat Penerimaan menjadi 11 kolom terpisah (`No | Tanggal | Asal Store | PIC | No. Surat Jalan | Kategori | UP Tujuan | Deskripsi / Rincian | Qty | Foto | Aksi`), menambahkan komponen reusable **`MultiSelectFilterPopover`** (multi-pilih `Asal Store`, `PIC`, `Kategori`, `UP Tujuan`) dan **`MultiSortPopover`** + klik / `Shift+Klik` header kolom untuk pengurutan bertingkat (0 byte egress).
- **Tampilan 2-Mode (`Tabel` | `Kartu`) & Multi-Sort Riwayat Pengecekan SJ (`DistribusiStoreTab.tsx`)**:
  - Menambahkan switcher `Tabel` | `Kartu` (`wms_distribusi_riwayat_view_mode`) + `MultiSortPopover` serta tabel Desktop 12-kolom dengan baris rincian *expandable* inline (`colSpan`) dan daftar ringkas Mobile.
- **Pengiriman Store: `Scan Foto Dokumen` + 2-Mode `Tabel | Kartu` (`PengirimanDocPhotoScanTab.tsx` & `PengirimanStoreTab.tsx`)**:
  - Menambahkan sub-tab keep-alive **`Scan Foto Dokumen`** pada `PengirimanStoreTab` memakai In-App `getUserMedia` rear camera (aman dari restart PWA) + galeri multi-foto, parsing AI `/api/ai`, draft IndexedDB (`wms_pengiriman_doc_scan_draft_v1`), cek duplikat No. SJ, dan simpan batch ke `Dispatched`.
  - Menambahkan switcher 2-mode **`Tabel` | `Kartu`** + `MultiSortPopover` berkolom terpisah rapi pada tab **`Dispatched`**, **`Proses Kirim`**, dan **`Histori Kirim`**.
- **Scan Packing Mode `Scan Pesanan | Scan Manual` (`UniversalPackingWorkspace.tsx` & `universalFulfilmentScanService.ts`)**:
  - Menambahkan toggle **`Scan Pesanan`** (komparasi item pesanan lintas 8 channel termasuk `retur_barang` Pusat Resolusi terhadap `produk_pengganti`) dan **`Scan Manual`** (`source_type: 'manual_packing'`, `createManualPackingSessionOrder`) untuk pendataan bebas & pencatatan timestamp scan packing + foto GDrive tanpa komparasi pesanan tertentu.

---

## v2.67.4 — 6 Desember 2026
**Modul**: Penjumlahan Stok OnProgress ke Total "Semua Warehouse" & Dashboard Global (`RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`, `DashboardView.tsx`, `pickingZoneAndAuditService.ts`)
- **Stok Virtual `OnProgress` (`NEW001–999`, `BIS001–999`) Ikut Dijumlahkan ke Total "Semua" (0 Byte Egress Tambahan)**:
  - **`RackCapacityDashboard.tsx` & `RackCapacityMobileView.tsx`**: Menjumlahkan `onProgressStats.totalFilled`, `onProgressStats.totalSimulated`, `onProgressStats.rackCount`, `onProgressStats.safeCount`, dan `onProgressStats.emptyCount` ke dalam **`Semua Warehouse` (`warehouseTotal` & scope `ALL`)** — sehingga KPI angka total stok di Desktop maupun Hero Ring Mobile selalu mencerminkan `Rak A–E + Koli + OnProgress` (kapasitas fisik tetap dari `Rak + Koli`, dan `OnProgress` tetap tanpa batas kapasitas serta dikecualikan dari overload/auto-relokasi/putaway). Saat scope `ALL` dipilih, lokasi `OnProgress` ikut tampil di daftar slot, dengan subtitle merinci `+ OnProgress (N pcs)`.
  - **`DashboardView.tsx`**: Menyelaraskan KPI **Kapasitas Gudang** & kartu **Warehouse Global** agar ikut menghitung stok `OnProgress` (`whFilled = rak.filled + koli.filled + onProgress.filled`) dan menampilkan rincian `OnProgress: N` jika > 0.
  - **`pickingZoneAndAuditService.ts` (`deltaSyncLiveStockForSkus`)**: Melonggarkan filter dari `priority > 3` ke `priority > 4` (tetap mengecualikan `Perbaikan`, `Sortir`, & `Anomali`) agar lokasi `OnProgress` (Priority 4) tidak terpotong saat delta sync stok live dan tetap sinkron dengan `warehouseTotalQty` alokasi awal.

---

## v2.67.3 — 6 Desember 2026
**Modul**: Perbaikan Crash, Lemot, & Infinite Egress Loop pada Modal Hambatan Picking (`OnlinePickingObstaclesModal.tsx`, `pickingZoneAndAuditService.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `ManualShipmentTab.tsx`)
- **Penghapusan Total Infinite Microtask Render & Fetch Loop (Penyebab Browser Freeze/Crash + Badai Egress Supabase)**:
  - Menemukan & menutup 3 sumber loop sekaligus saat modal **Hambatan Picking** dibuka: (1) `useEffect([onResolutionsChange])` memanggil `fetchPickingObstacleResolutionsMap(false)` yang langsung resolve dari cache lalu memanggil callback inline induk `setPickingProgress(...)` -> re-render induk -> fungsi & array baru -> loop ratusan kali/detik; (2) setiap iterasi loop memicu `useEffect([runCrosscheck])` yang menembak 4 query PostgREST paralel (`forceRefresh: true`) terus-menerus; (3) timer 1-detik SLA pada tab Marketplace terus me-render ulang modal setiap detik.
  - Memindahkan seluruh prop volatil (`productCatalog`, `storePriority`, callback) ke `useRef`, mengunci sync `fetchPickingObstacleResolutionsMap` **1x saat mount dengan diff-check**, mengunci auto-kroscek ketat dengan **signature primitif `activeShortDiagSig`** + stale-request token + `{ forceRefresh: false }` (refresh paksa hanya saat klik manual **`Re-Sync Lokasi (Delta)`** dengan cooldown 2 detik), membungkus modal dengan `React.memo`, serta menambahkan **paginasi progresif 25 kartu/halaman** agar batch besar tetap ringan di Desktop maupun HP.
- **Optimasi Query & Egress `pickingZoneAndAuditService.ts`**:
  - Menambahkan **cache 30 detik + in-flight deduplication** pada `diagnosePickingObstaclesForSkus`, **cache 15 detik + in-flight dedup + filter SQL `created_at=gte.<14d>`** pada `fetchActivePickingReservationsForSkus`, serta **in-flight dedup** pada `fetchPickingObstacleResolutionsMap`.
  - Menambahkan **filter SQL `timestamp=gte.<24h>`** pada query `log_produk`, parallel chunking aman (40 SKU/chunk), serta pre-indexing `Map` **$O(N + M)$** untuk menghilangkan `.filter()` berulang di dalam loop SKU.
- **Stabilisasi 4 Tab Induk (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `ManualShipmentTab`)**:
  - Memoize seluruh array & callback prop modal dan menjeda `setInterval` 1-detik pada tab Marketplace selama modal Hambatan Picking terbuka.

---

## v2.67.2 — 6 Desember 2026
**Modul**: Opsi Tampilan 2-Mode (`Tabel` & `Kartu`) Riwayat Penerimaan Barang (`src/components/PenerimaanBarang/MutasiStoreTab.tsx`, `src/components/PenerimaanBarang/PenerimaanPaketTab.tsx`)
- **Penambahan Switcher `Tabel` & `Kartu` pada Riwayat Penerimaan Store & Paket (0 Byte Egress)**:
  - Menambahkan kontrol switcher 2-mode (`Tabel` | `Kartu`, tersimpan di `sessionStorage`) di sisi kanan bar pencarian & filter tab **Riwayat** pada `MutasiStoreTab` (Store) maupun `PenerimaanPaketTab` (Paket), dengan default otomatis **`Tabel`** di Desktop (`>= 768px`) dan **`Kartu`** di HP (`< 768px`).
  - **Mode `Tabel` Desktop**: Menampilkan tabel penuh fluid dengan kolom Tanggal, Asal Store/Ekspedisi, No. SJ/Resi (`font-mono`), Kategori & UP Tujuan / Catatan, Deskripsi, Qty, thumbnail Foto (klik untuk zoom Lightbox penuh), Aksi (`Detail` & `Hapus`), serta bar ringkasan total baris & total Qty di bawah tabel.
  - **Mode `Tabel` Mobile (`< 768px`)**: Daftar ringkas pas layar (`zero horizontal scroll`) yang ramah sentuh; ketuk baris membuka detail lengkap dan ketuk thumbnail langsung memperbesar foto.

---

## v2.67.1 — 6 Desember 2026
**Modul**: Perbaikan Kebocoran Tag Price `TP` (`350000`), Penegakan Tier-1 Prioritas Store, Tampilan Side-by-Side Wording Store, & Akses Cepat Pengaturan Urutan Store (`supabase.ts`, `pickingZoneAndAuditService.ts`, `storePullRequestUtils.ts`, `OnlineStorePullModal.tsx`, `OnlineFulfilmentSetupModal.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Perbaikan Salah Baca `TP — Tunjungan Plaza Surabaya (stok 350000 / 425000 / 450000)`**:
  - Di `dealpos_channels` DealPOS, key datar `TP` adalah **Tag Price** (harga jual produk), bukan jumlah stok outlet Tunjungan Plaza (`TP`). Memperbaiki `supabase.ts` (`STORE_CODES` & `FLAT_SKIP_KEYS`), `pickingZoneAndAuditService.ts` (`diagnosePickingObstaclesForSkus`), dan `storePullRequestUtils.ts` (`isCorruptedPriceAsStock` + `NON_STORE_CHANNEL_KEYS`) agar key `TP` Tag Price (`>= 10000` atau `=== masterPrice`), `GA`, `MAP`, `WH`, `QC`, `LOG`, & key harga/channel non-store tidak pernah masuk sebagai saldo stok cabang (aman seketika termasuk terhadap cache IndexedDB yang sudah tersimpan).
- **Penegakan Tier-1 Prioritas Store (`autoAssignOptimalStores`)**:
  - Ketika `setup.storePriority` terisi, konsolidasi *greedy set-cover* kini memprioritaskan **Store Prioritas terlebih dahulu**, dan hanya menggunakan Store luar daftar apabila tidak ada Store Prioritas yang memiliki stok.
- **Peningkatan UI `OnlineStorePullModal` & Akses Pengaturan `Urutan Prioritas Store`**:
  - Layout kartu Store pada modal diperlebar (`max-w-5xl`) dengan grid 2-kolom responsif: daftar item + selector Store (dikelompokkan `Store Prioritas` vs `Store Lain`) di kiri dan **panel `Wording Siap Kirim` langsung tampil berdampingan di kanan** (`<textarea>` yang bisa diedit + tombol `Reset Teks` & `Salin Wording`).
  - Membuka akses langsung ke tab **`Prioritas Store & WA`** (`OnlineFulfilmentSetupModal` lengkap dengan dropdown pilih cepat dari daftar Store resmi + tampilan nama lengkap Store) melalui tombol **`Atur Urutan Store`** di dalam modal `Wording Store` serta item menu **`⋯` → `Urutan Prioritas Store`** di **Shopee**, **TikTok & Tokopedia**, **Website**, **WooCommerce**, dan **IG Live**.

---

## v2.67.0 — 6 Desember 2026
**Modul**: Filter Stok Gudang 0 & Generator Wording Permintaan Tarik Store Lintas Marketplace (`storePullRequestUtils.ts`, `OnlineStorePullModal.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`, `WMS_FEATURE_REGISTRY.md`)
- **Fitur Baru — Filter Pesanan Stok Gudang 0 & Perlu Tarik dari Store (0 Byte Egress Tambahan)**:
  - Menambahkan helper `src/utils/storePullRequestUtils.ts` (`getAllStoreStocksForSku`, `getOrderStorePullStatus`, `extractStorePullLines`, `autoAssignOptimalStores`, `generateStorePullWording`, `generateAllStoresPullWording`, `adaptOnlineOrdersForStorePull`, `adaptIgLiveOrdersForStorePull`) yang bekerja murni dari state `stockMap` & `productCatalog` Master Produk tanpa query Supabase tambahan.
  - Pembacaan stok Store membaca **seluruh** saldo outlet pada Master Produk (melampaui batas tampilan `maxStoresShown = 3` di ringkasan bar) sehingga pengelompokan bisa menemukan 1 Store yang sanggup memenuhi seluruh kebutuhan lintas pesanan sekaligus.
  - Menyediakan toggle cepat **`Tarik Store (N)`**, tombol **`Wording Store`**, serta opsi filter **`Stok WH & Store`** (`Semua Stok`, `WH 0 · Ada di Store`, `Semua WH 0`, `Kosong Total WH & Store`) pada seluruh kanal Marketplace aktif: **Shopee**, **TikTok & Tokopedia**, **Website**, **WooCommerce**, dan **IG Live** — **dikecualikan** dari `ManualShipmentTab` & `AlterationRepairTab` yang memakai fitur `Sold`.
- **Generator Wording Permintaan Barang ke Store (`OnlineStorePullModal.tsx`)**:
  - Memakai algoritma *greedy set-cover* dengan pelacakan kuota stok virtual per Store/SKU untuk menggabungkan item stok WH 0 ke sesedikit mungkin Store tujuan, dilengkapi dropdown pilih manual Store per item, checkbox pilih/kecualikan item, toggle `Terpilih` vs `Semua di Tab`, salin 1-klik per Store maupun semua Store sekaligus, serta blok merah terpisah untuk item **Kosong Total (Gudang & Semua Store = 0)**.
  - Setiap item di dalam wording Store mencantumkan eksplisit **No. Pesanan** (`No. Pesanan: ...` + `#Urut`), Nama Produk, Size, SKU, dan Qty — meskipun digabung dari beberapa No. Pesanan berbeda ke 1 pesan Store yang sama.
- **Role Guard**: Seluruh tombol, filter, & modal dijaga ketat oleh `canAccessPickingObstacles(session, 'marketplace')` dan otomatis nonaktif di tab arsip (`Selesai`, `Batal`, `Pengembalian`).

---

## v2.66.1 — 6 Desember 2026
**Modul**: Perbaikan Kamera HP Scan Foto Dokumen Penerimaan Barang (`src/components/PenerimaanBarang/DocumentPhotoBatchScanTab.tsx`, `src/components/PenerimaanBarang/MutasiStoreTab.tsx`)
- **Perbaikan Halaman Restart Setelah Ambil Foto dari Kamera HP (Android/iOS PWA)**:
  - Menghapus `<input type="file" capture="environment">` yang memicu OS membuka aplikasi kamera bawaan di luar browser sehingga Android *Low Memory Killer* menutup & me-restart tab PWA saat kembali ke aplikasi.
  - Menjadikan **Kamera Langsung di dalam Aplikasi (`getUserMedia`)** sebagai tombol utama **`Buka Kamera (1 / Banyak Foto)`** dengan pemilihan prioritas lensa belakang utama (**Camera 0**), auto-focus berkelanjutan, tombol **Senter (Torch)**, **Ganti Lensa**, mode cepat **`Multi-Foto`** & **`1 Foto Langsung Cek`**, pratinjau thumbnail terakhir, serta fallback progresif lintas iPhone/Android/Desktop (tanpa pernah keluar dari browser).
  - Menambahkan auto-simpan draft antrean foto ke IndexedDB (`wms_doc_scan_draft_v1`, 0 byte egress, bukan `localStorage`) serta persistensi sub-tab aktif `MutasiStoreTab` (`wms_mutasi_store_subtab_v1` di `sessionStorage`) sebagai pengaman tambahan agar hasil foto tidak pernah hilang.

---

## v2.66.0 — 6 Desember 2026
**Modul**: Penerimaan Barang — Scan Foto Dokumen Lampiran Multi-Foto (1 Foto = 1 Data) (`src/services/penerimaanDocumentScanService.ts`, `src/components/PenerimaanBarang/DocumentPhotoBatchScanTab.tsx`, `src/components/PenerimaanBarang/MutasiStoreTab.tsx`) & Pemberian Lokasi 2x (Import + Auto Delta Update Pra-Cetak/Kirim) + Re-Sync Lokasi Alternatif Khusus Belum Terpicking (`src/services/pickingZoneAndAuditService.ts`, `src/services/supabase.ts`, `src/services/onlineFulfilmentService.ts`, `src/services/gasManualShipment.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlineProcessBatchModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlinePickingObstaclesModal.tsx`, `src/components/PesananSaya/ManualProcessBatchModal.tsx`, `src/components/PesananSaya/IgLiveProcessBatchModal.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/IGLiveTab.tsx`, `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`)
- **1. Penerimaan Barang — Scan Foto Dokumen Lampiran (Multi-Foto, 1 Foto = 1 Data Submit)**:
  - Menambahkan sub-tab baru **`Scan Foto Dokumen`** di `MutasiStoreTab.tsx` (tetap keep-alive agar antrean foto tidak hilang saat berpindah sub-tab, disertai CTA cepat dari `Form Manual`) yang mendukung 3 sumber foto: **Kamera HP bawaan** (`capture="environment"`), **Kamera Beruntun** (live rear-camera langsung jepret beberapa lembar dokumen sekaligus), serta **Upload Galeri / Drag & Drop multi-foto**.
  - Membuat service **`penerimaanDocumentScanService.ts`** yang memanggil endpoint server-side `/api/ai` (Gemini Vision `gemini-4-hydrogen` dengan failover `gemini-3.1-flash-lite` & `responseSchema` terstruktur) untuk membaca langsung **Tanggal**, **Kategori** (`Transfer Out` / `Mutasi Antar Store`), **Dari Store**, **Store Tujuan** (bila Mutasi Antar Store), **No. Surat Jalan**, **Total Qty**, & **Deskripsi** — lengkap dengan pemetaan direktori kode store resmi + isolasi ketat **Store reguler vs outlet Bazaar** (`Living World Tangerang` ≠ `Bazaar Living World Tangerang`).
  - Menyediakan antarmuka review **1 Foto = 1 Kartu** di `DocumentPhotoBatchScanTab.tsx` (preview & zoom foto, badge confidence, deteksi duplikat No. SJ terhadap data eksisting & antar-kartu, opsi stempel HD Watermark tanggal/jam/operator) sehingga operator cukup mencocokkan lalu klik **Simpan Semua** — foto otomatis diunggah ke Google Drive folder **`Penerimaan Barang`**, metadata tersimpan massal via `saveMutasiStoreBulk` (plus auto-dispatch `Mutasi Antar Store` ke `savePengirimanStoreBatch`).
- **2. Pemberian Lokasi 2x (Import + Auto Delta Update Pra-Cetak/Kirim) & Re-Sync Lokasi Alternatif Khusus Item Belum Terpicking**:
  - **Tahap 1 (Saat Import / Load Daftar) + Tahap 2 (Auto Delta Update Pra-Cetak/Kirim)**: Menambahkan **`deltaSyncLiveStockForSkus`**, **`recordChannelStockSyncTimestamp`**, & **`getChannelStockSyncTimestamp`** di `pickingZoneAndAuditService.ts` yang hanya mengecek mutasi `log_produk` (`IN`/`OUT`/`ADJ`) sejak timestamp sync terakhir (~1–2 KB egress) dan hanya me-refetch `stok_real_fisik` untuk SKU yang benar-benar mengalami mutasi (plus proteksi reservasi antrean picking aktif).
  - Memasang bar status **Delta Update Tahap 2** & eksekusi otomatis tepat di detik klik **Proses / Kirim / Cetak** pada `OnlineProcessBatchModal.tsx`, `ManualProcessBatchModal.tsx`, dan `IgLiveProcessBatchModal.tsx` (disinkronkan kembali ke tabel induk via `onStockMapUpdated`, `initialLokasi`, `skipStockRefetch` pada `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `ManualShipmentTab`, & `IGLiveTab`), sehingga jeda waktu antara import (mis. 07:50) dan cetak/kirim (mis. 08:15) tidak pernah memakai lokasi basi.
  - **Re-Sync Lokasi Khusus Item Belum Terpicking (Cari Lokasi 2)**: Menambahkan tombol **`Re-Sync Lokasi (Delta)`** di `OnlinePickingObstaclesModal.tsx` yang **100% melewati item `Picked`** dan hanya mengecek ulang item kurang/gagal picking terhadap mutasi terbaru (`log_produk` + `stok_real_fisik` + reservasi aktif). Menambahkan diagnosa **`TERSEDIA_DI_LOKASI_LAIN`** (`alternateWarehouseLocs`, `suggestedNextLokasi`, `recentInToday`, `failedOriginalLocs`) lengkap dengan banner sorotan **Lokasi Alternatif** dan aksi 1-klik **`Lanjutkan Sisa Picking → <Lokasi 2>`** (`reopenRemainingPickingSJSupabase` dengan `preferredLocationsBySku` & `excludeFailedLocations` + `pickPrimaryFreshWarehouseLocation(stocks, excludeLocations?)` di `supabase.ts`) agar picker otomatis diarahkan ke Lokasi 2 (tidak lagi dikembalikan ke rak 1 yang gagal ditemukan).

---

## v2.65.1 — 6 Desember 2026
**Modul**: Isolasi UI & Query Audit `Hambatan Picking & Kroscek Stok` Berbasis Role (`permissions.ts`, `ManualShipmentTab.tsx`, `RekapToolbar.tsx`, `RekapOrderViews.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `GEMINI.md`, `wms-ui-ux-design-system`, `wms-online-fulfilment-guardrails`, `wms-picking-completion-sync-guardrails`)
- **Perbaikan Bug Fitur Admin Gudang (`Hambatan Picking`) Tampil di Akun Store**:
  - Menambahkan helper izin terpusat **`canAccessPickingObstacles(session, 'manual_shipment' | 'marketplace')`** di `permissions.ts`: hanya mengizinkan **Admin / Superadmin / Warehouse / Gudang / Manager / Fulfillment** di seluruh kanal (`Manual Shipment` & `Marketplace`), mengecualikan secara eksplisit **Customer Service (`isCustomerServiceSession`)** **khusus pada kanal Marketplace** (`Shopee`, `TikTok`, `Website`, `WooCommerce`) sebagai pengelola pesanan marketplace, dan **menolak 100% akun Store (`isStoreAccountSession`) serta user lain tidak berkepentingan**.
  - Menjaga UI Banner **`Hambatan Picking`**, Modal **`OnlinePickingObstaclesModal`**, badge status picking internal (`Short Pick`, `Menunggu Blok F`, `✓ Picked`), subjudul operasional gudang di `RekapToolbar.tsx` (diganti copy ramah Store bagi akun toko), sekaligus menghentikan fetch `fetchManualPickingProgress` & `fetchOnlinePickingProgressWithAudit` beserta listener `wms_picking_list_updated` pada role yang tidak berwenang (**0 byte egress tambahan**).
- **Pembaruan Rule & Skill Permanen Store**:
  - Menanamkan matriks ketat tampilan **Store vs. Admin/Warehouse vs. CS vs. User Lain** di `GEMINI.md` (§8B), `.agents/skills/wms-ui-ux-design-system/SKILL.md` (§4), `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md` (§8), `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`, dan `WMS_FEATURE_REGISTRY.md`.

---

## v2.65.0 — 6 Desember 2026
**Modul**: Lokasi Virtual `OnProgress` (`NEW001–999` & `BIS001–999`) Tanpa Batas Kapasitas (`supabase.ts`, `rackCapacityService.ts`, `RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`, `InventoryView.tsx`, `InventoryList.tsx`, `inventoryModel.ts`, `InventoryPickingCartDrawer.tsx`, `LocationRelocationModal.tsx`, `locationFilterUtils.ts`, `locationPurgeUtils.ts`, `CetakLokasiRakTab.tsx`, `onlineFulfilmentService.ts`, `gasManualShipment.ts`, `igLiveService.ts`, `pickingZoneAndAuditService.ts`, `DistribusiPickingModal.tsx`, `wmsAiKnowledgeBase.ts`, `gas/Code.js`, `gas/fonnte_handler.js`, `tools/run_so_sync.cjs`)
- **Penambahan Lokasi Virtual `NEW###` & `BIS###` -> Area `OnProgress`**:
  - Menambahkan pengenalan lokasi ketat **3 digit angka** berawalan `NEW` (`NEW001`–`NEW999`) dan `BIS` (`BIS001`–`BIS999`) pada `normalizeLokasi`, `getAreaFromLokasi` (`'OnProgress'`), serta parser WhatsApp GAS (`gas/Code.js`, `gas/fonnte_handler.js`, termasuk penanganan `#IN NEW001` / `#OUT BIS001` agar tidak terbaca sebagai nomor invoice dan deteksi baris lokasi mandiri). Lokasi di luar 3 digit tetap ditolak sebagai `Anomali`.
- **Kapasitas Tanpa Batas & Bebas False-Overload (`rackCapacityService.ts`, `RackCapacityDashboard`, `RackCapacityMobileView`)**:
  - Menambahkan zona dinamis `zone_onprogress_new` & `zone_onprogress_bis` (`isUnlimitedCapacity: true`, config v9) yang tampil dinamis saat lokasi `NEW###`/`BIS###` memiliki stok (tanpa men-generate 1.998 kartu kosong), menampilkan label `∞` / `Tanpa Batas`, tidak pernah masuk status `OVERLOAD`/`FULL`/`WARNING`, tidak memengaruhi % kapasitas fisik Warehouse/Koli/Blok F, dan dikecualikan dari auto-relokasi/putaway.
- **Tersedia untuk Penjualan, Distribusi & Permintaan (`Priority 4`)**:
  - Menempatkan `OnProgress` pada **Prioritas 4** (setelah stok fisik nyata Priority 1 Warehouse/Aksesoris/Transit -> Priority 2 Kolian -> Priority 3 Blok F) pada `onlineFulfilmentService`, `gasManualShipment`, `igLiveService`, `pickingZoneAndAuditService` (lengkap dengan diagnosa hambatan `Stok Virtual OnProgress`), & `isPickingEligibleForPengecekan` (`DistribusiPickingModal`) agar stok on-progress tetap terbaca lokasinya dan tidak disangka `Kosong` / `Sold`.
  - Melengkapi filter Area `OnProgress` di `InventoryView`, filter blok `ON_PROGRESS` (`locationFilterUtils.ts`, `locationPurgeUtils.ts`), badge warna `sky`, opsi sumber `InventoryPickingCartDrawer`, dan preset cetak QR `#LOK NEW001–010` & `BIS001–010` di `CetakLokasiRakTab.tsx`.

---

## v2.64.1 — 6 Desember 2026
**Modul**: Isolasi Identitas Akun Store Reguler vs Outlet Bazaar (`src/services/gasManualShipment.ts`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/AlterationRepairTab.tsx`, `src/services/supabase.ts`, `src/components/DashboardView.tsx`, `src/utils/userResolver.ts`, `src/components/Pengiriman/PengirimanStoreTab.tsx`)
- **Perbaikan Salah Tanda Outlet `Living World Tangerang` (`chocolwt`) Menjadi `Bazaar Living World Tangerang`**:
  - Menambahkan helper terpusat **`resolveAssignedStoreForSession`** & **`isBazaarStoreName`** di `gasManualShipment.ts` yang memprioritaskan `session.store_name` / `session.store_code` dari `wms_users`, melengkapi mapping username & kode resmi (`chocolwt` / `LWT` → `Living World Tangerang`, `chocoblws` / `B-LWS` → `Bazaar Living World Tangerang`, `chocobpms` / `B-PMS` → `Bazaar Pakuwon Mall Surabaya`, `chocoepm` / `EPM` → `Bazaar Emporium Pluit Mall`), serta mengisolasi ketat pencocokan **Store reguler vs outlet Bazaar** agar urutan alfabet `Bazaar ...` di `outlet_config` tidak pernah menimpa store reguler.
  - Mengganti pencocokan substring `includes` lama pada `ManualShipmentTab` (toolbar badge `Store:` & auto-fill pengirim), `AlterationRepairTab`, `DashboardView` (`getSessionStoreName` & `isSameStoreName`), `supabase.ts` (`resolveStoreDetails`), `PengirimanStoreTab`, dan `userResolver.ts` (`BASELINE_USER_NAMES`) — murni **0 byte egress** tambahan.

---

## v2.64.0 — 6 Desember 2026
**Modul**: Navigasi Global Role-Aware (`wmsNavigationSearch.ts`, `GlobalMenuSearchModal.tsx`, `Sidebar.tsx`, `DesktopWorkspaceTabBar.tsx`, `App.tsx`, `DashboardWorkToolsGrid.tsx`), Pencarian Parsial Produk Lintas Modul (`sortUtils.ts`, `supabase.ts`, `PhysicalScanInput.tsx`, `ReturBarangTab.tsx`, `AlterationRepairTab.tsx`, `IGLiveTab.tsx`, `PeminjamanView.tsx`, `CetakBarcode`, `CsvBarcodeView`, `RackCapacityDashboard`, `Inventory*`, `KatalogProdukView`, tabs pesanan/resolusi/produksi/analisa), & Perapian Notifikasi + Live Chat Floating Bubble (`Toast.tsx`, `LiveChatFloatingWidget.tsx`, `.agents/skills/wms-live-chat-guardrails/SKILL.md`)
- **1. Fitur Baru: Pencarian Cepat Menu, Halaman, Sub-Tab & Fitur Sesuai Role Akses (`Ctrl+K` / `⌘K`)**:
  - Membuat katalog indeks navigasi terpusat `getAccessibleNavigationItems` & `searchAccessibleNavigation` (`src/utils/wmsNavigationSearch.ts`) dengan isolasi izin role ketat (`canAccessPage`, `canAccessSettings`, `isStoreAccountSession`, `canAccessPackingScan`, dll.) — murni **0 byte egress**, **bukan** pencarian produk, dan akun Store/Gudang/HR/CS/Peminjaman hanya bisa melihat & mencari menu/sub-tab/fitur yang diizinkan oleh role-nya.
  - Menambahkan modal Command Palette **`GlobalMenuSearchModal.tsx`** (dukungan multi-kata parsial urutan bebas misal `"cek sj"`, `"barc 2d"`, `"serah kur"`, `"retur shop"`, navigasi keyboard `↑/↓/Enter/Esc`, filter kategori, & riwayat "Terakhir Dibuka" yang ikut terfilter izin role).
  - Menambahkan tombol pemicu di Sidebar Desktop, Workspace Tab Bar Desktop, Header Mobile, serta meningkatkan pencarian App Launcher Mobile & Alat Bantu Kerja Dashboard dengan hasil Sub-Tab & Fitur parsial.
- **2. Perbaikan Total Pencarian Parsial Produk di Seluruh Modul Input & Filter**:
  - Menambahkan helper terperingkat `matchProductPartial` & `rankProductPartialMatches` (`src/utils/sortUtils.ts`) yang memprioritaskan kecocokan SKU persis agar pencarian multi-kata (`"havela black s"`, `"havela s"`, `"26ktn"`) lintas SKU, nama produk, size, warna, kategori, & rak bekerja konsisten di `PhysicalScanInput`, `ReturBarangTab`, `IGLiveTab` (beserta dropdown saran SKU inline baru), `AlterationRepairTab`, `PeminjamanView`, `CetakBarcodeProdukView`, `TabInputManual`, `TabKatalogMultiSelect`, `CsvBarcodeView`, `RackCapacityDashboard`, `InventoryPickingCartDrawer`, `LocationRelocationModal`, `PutawayCreateModal`, `PutawayWorkspaceModal`, `ThermalStickerModal`, `KatalogProdukView`, tab-tab `PesananSaya` & `PusatResolusi`, `UniversalPackingWorkspace`, `BalancingAnalyticsView`, `DistributionAnalyticsTab`, `TrelloView`, dan modul `Produksi/Audit/QC`.
  - Memperbaiki fallback live Supabase `searchActiveProductsLive` (`src/services/supabase.ts`) menggunakan 1 token jangkar paling selektif (`%anchorToken%`, tetap hemat egress `limit=50`) lalu menyaring seluruh kata parsial di client + peringkat `rankProductPartialMatches`.
- **3. Perapian Notifikasi Ganda & Perbaikan Klik Bubble Live Chat**:
  - Menghapus 2 banner melayang besar duplikat (`newManualShipmentAlert` & `newPickingTaskAlert`) dari layar utama (`App.tsx`), memindahkan `ToastContainer` (`Toast.tsx`) ke `top-14` agar tidak menutupi bar atas, menghapus panah ganda (`→ →`), membatasi maksimal 2 toast aktif terdeduplikasi dengan durasi singkat (`3,5 dtk` / `6 dtk`), sementara lencana notifikasi Sidebar & riwayat Notification Hub tetap aktif penuh.
  - Memperbaiki `LiveChatFloatingWidget.tsx`: menonaktifkan pop-up toast hitam tambahan yang tumpang-tindih serta mengunci posisi bubble `"Pesan Baru"` dengan rapi di pojok kanan bawah (`bottom-[84px] lg:bottom-5 right-3 sm:right-5`, bebas menutupi tengah tabel/filter), dan saat bubble diklik kini selalu membuka **Daftar Obrolan (Inbox, `selectRoom(null)`)** lebih dulu agar user bebas memilih chat yang ingin dibaca dari beberapa pesan belum dibaca.

---

## v2.63.1 — 6 Desember 2026
**Modul**: Standarisasi Tampilan Size Master Produk Lintas Modul (`src/components/PickingTasksView.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlinePickingObstaclesModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineProcessBatchModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/ManualProcessBatchModal.tsx`, `src/components/PesananSaya/IgLiveProcessBatchModal.tsx`, `src/components/PesananSaya/OrderActionSheet.tsx`, `src/components/inventory/PutawayCreateModal.tsx`, `src/components/inventory/PutawayWorkspaceModal.tsx`, `src/components/inventory/LocationPurgeModal.tsx`, `src/components/PusatResolusi/OnlineReturns/OnlineReturnsTab.tsx`, `src/services/pickingZoneAndAuditService.ts`)
- **Audit & Perbaikan Data `Size` Produk Berbasis Lookup SKU Master Produk (`lookupProductBySku`)**:
  - **Tugas Picking (`PickingTasksView.tsx`)**: Menambahkan helper `resolveProductSize(sku, rawSize)` berbasis Master Produk karena tabel `picking_list` tidak menyimpan kolom `size`; melengkapi tampilan **Size** (serta teks **Merah Bold `Kosong`** untuk lokasi kosong) pada modal **Hasil Rekap Surat Jalan (Selesai)**, **Konfirmasi Selesai SJ**, **Cetak SJ A4**, chip pratinjau kartu antrean, dropdown pencarian SKU, daftar **Salah Ambil (`unexpectedItems`)**, modal peringatan **Over-Pick**, dan modal **Edit Item Picking**.
  - **Banner & Modal Hambatan Picking + Laporan WA**: Melengkapi **Size** & nama resmi Master Produk pada banner **Temuan Hambatan Picking** (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`), ketiga tab modal **`OnlinePickingObstaclesModal`** (Kurang, Lebih Ambil, & Salah Ambil SKU), serta teks **`Salin Laporan WA`** (`generatePickingObstaclesWaReport`).
  - **Modal Proses Batch & Modul Lain**: Melengkapi tampilan **Size** Master Produk pada daftar rincian Warehouse/Blok F di `OnlineProcessBatchModal`, daftar kekurangan stok di `ManualProcessBatchModal` & `IgLiveProcessBatchModal` (termasuk badge Store Merah Bold), `OrderActionSheet`, `PutawayCreateModal`, `PutawayWorkspaceModal` (tabel desktop & kartu mobile), `LocationPurgeModal`, serta tampilan kartu & daftar ringkas `OnlineReturnsTab`.

---

## v2.63.0 — 5 Desember 2026
**Modul**: Integrasi Picking ↔ Pesanan Lintas Kanal, Split 2 Zona (Warehouse vs Blok F `-BF`), Reservasi Stok Virtual, Pusat Hambatan Picking & Audit `#OUT` (`src/services/pickingZoneAndAuditService.ts`, `src/services/onlineFulfilmentService.ts`, `src/services/gasManualShipment.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlinePickingObstaclesModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineProcessBatchModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineFulfilmentSetupModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/ManualProcessBatchModal.tsx`, `src/components/PesananSaya/RekapOrderViews.tsx`, `src/components/PickingTasksView.tsx`, `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **1. Perbaikan Koneksi Picking ↔ Pesanan (Fix HTTP 400 `picking_list`)**:
  - Menghapus kolom non-eksisten `lokasi_picked` dan `is_kosong` dari query `picking_list` pada `fetchPickingRowsForOnlineBatches` & `fetchManualPickingProgress` (kolom nyata hanya `id, no_sj, tanggal, tujuan, sku, nama_produk, qty_req, qty_picked, lokasi, status, picker_name, created_at, invoice_picking`), disertai silent catch-up `reconcilePendingPickingWithWaLogs` dan listener debounced `wms_picking_list_updated` / `picking_list_updated` agar status `Picked` / `Sedang Dipick` / `Kurang` langsung terhubung lintas semua kanal tanpa membebani egress.
- **2. Pemisahan Otomatis 2 Zona Picking (Warehouse vs Blok F `-BF`) & Grup WA Khusus Blok F**:
  - Mempertahankan 1 batch induk (`batch_id` & `#daily_seq_no`) pada Lembar Ceklis Admin A4, namun otomatis memecah tugas picking, QR `#OUT`, dan kertas SJ Picking A4 menjadi **Zona Warehouse** (`<batch_id>`, mencakup rak `A–E`, Aksesoris, `X`/Transit, `R/V/Z` Kolian, plus item 0-stok/hanya di Store bertanda `Kosong`) dan **Zona Blok F** (`<batch_id>-BF`, khusus lokasi `SHOPEE`/`TIKTOK`/`IGLIVE`/`STUDIO`).
  - Menambahkan pengaturan **`blokFWaGroupTarget`** di `OnlineFulfilmentSetupModal`, status **`Menunggu Blok F`** pada pesanan selama `-BF` masih aktif (nol false Short Pick), serta badge **`BLOK F`** + chip filter cepat **`Blok F`** di `PickingTasksView` tanpa mengubah `getPickingCategory` sehingga seluruh tugas tetap aman muncul di tab `Semua` maupun `Order`.
- **3. Reservasi Stok Virtual Lintas Kanal (`Stok Bebas = Stok Fisik - Antrean Picking Aktif`)**:
  - Menambahkan `fetchActivePickingReservationsForSkus` & `allocateBlocksByZoneWithReservations` yang memperhitungkan antrean picking aktif lintas Shopee, TikTok/Tokopedia, Website, WooCommerce, dan Manual Shipment (jendela 14 hari) sebelum mengalokasikan rak batch baru agar tidak terjadi balapan stok × lokasi × picking antar batch berurutan.
- **4. Audit Penuh `#OUT [invoice_picking]` & Modal Pusat Hambatan Picking (`OnlinePickingObstaclesModal`)**:
  - Membandingkan hasil scan `#OUT` di `log_produk` per `invoice_picking` terhadap target `picking_list` untuk mendeteksi **Kurang / Gagal Picking**, **Lebih Ambil (`Over Pick`)**, dan **Salah Ambil SKU (`Wrong SKU`)** secara otomatis.
  - Menyediakan modal **`OnlinePickingObstaclesModal`** (Desktop & Mobile) lintas Shopee, TikTok, Website, WooCommerce, & Manual Shipment dengan kroscek stok on-demand khusus SKU bermasalah, diagnosa otomatis (`SELISIH_PESANAN`, `SELISIH_STOK`, `STOK_DI_BLOK_F`, `HANYA_DI_STORE`, `STOK_HABIS_TOTAL`), dan aksi 1-klik (`Kirim Sisa ke Picking Blok F`, `Lanjutkan Sisa Picking Warehouse`, `Pindahkan ke Pending`, `Salin Laporan WA`).
- **5. Aturan Visual Wajib — Teks Warna Merah Bold untuk Lokasi Stok Store & Kosong**:
  - Menyeragamkan seluruh info lokasi stok **Store** (`Store: ...`) dan **Kosong / Tanpa Lokasi** (`Kosong` / `KOSONG`) menjadi **teks Merah Bold** baik pada tampilan layar (tabel, kartu, detail pesanan, modal proses batch, modal hambatan) maupun pada seluruh cetakan kertas A4 (`LEMBAR CEKLIS ADMIN`, `SJ PICKING A4`, `PICKING LIST`).

---

## v2.62.1 — 6 Desember 2026
**Modul**: Cetak Label Barcode & QR Thermal 50×20mm (`src/utils/thermalBarcodeEngine.ts`, `src/components/tools/SingleThermalLabel.tsx`, `src/components/tools/ThermalLabelSettingsPanel.tsx`, `src/components/katalog/KatalogBarcodeModal.tsx`, `.agents/skills/wms-barcode-label-printing/SKILL.md`)
- **Perombakan Total Standar Cetak QR Code 2D (Boutique Editorial Grid, 1D Barcode Tetap Utuh)**:
  - Menambahkan helper terpadu `getQrBoxSizeMm` (pemetaan ukuran fisik `12.6–15.6mm`, default `46px` = `14.5mm`, render `qrMm * 16` px tajam tanpa blur) dan `getAutoQrTextMetrics` untuk auto-scaling tipografi per baris agar tidak pernah terpotong.
  - Menata alignment presisi 1:1 WYSIWYG antara pratinjau (`SingleThermalLabel.tsx`, `KatalogBarcodeModal.tsx`) dan output cetak (`thermalBarcodeEngine.ts`, `KatalogBarcodeModal.tsx`): padding horizontal simetris `2.0mm`, QR kiri sejajar vertikal sempurna dengan garis pemisah `0.6pt solid #000000` (`margin: 0 2.0mm`) dan blok teks kanan setinggi tepat `qrMm`, pembagian grup atas (**Nama Model** + **Warna** + **Badge Size berbingkai rata kanan**) dan grup bawah (**SKU Mono** + **Harga `tabular-nums`** + **Tag Kustom hitam-putih**) dipisah garis tipis `0.45pt`, serta kontras tinta `#000000` murni untuk cetak thermal tajam.
  - Memperbarui `ThermalLabelSettingsPanel.tsx` untuk menampilkan ukuran kotak QR fisik dalam `mm` (`13.1mm–15.6mm`) berdampingan dengan `px`.

---

## v2.62.0 — 5 Desember 2026
**Modul**: Fulfilment Online Multi-Admin (Shopee, TikTok/Tokopedia, Website, WooCommerce) & Scan Packing/Serah Terima Universal (`src/services/onlineFulfilmentService.ts`, `src/hooks/useOnlineOrdersSmartSync.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlineProcessBatchModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineDeleteOrderConfirmModal.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `src/services/universalFulfilmentScanService.ts`, `src/components/packing/UniversalPackingWorkspace.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **1. Pre-Import Server Sync Anti-Timpa (`syncLatestOrdersBeforeImport`)**:
  - Sebelum pratinjau impor dibangun (`handleFileSelected`), keempat tab marketplace kini menyinkronkan watermark (~150B) + incremental delta + lookup tertarget `order_no` terbaru dari Supabase B agar pesanan yang baru diimpor/diproses oleh Admin A langsung terlihat dan tidak pernah tertimpa kembali ke `Siap Diproses` oleh Admin B.
- **2. Atomic Server Claim, Penomoran `#` & Batch Otoritatif, serta Auto-Rollback (`commitOnlineBatchPicking`, `OnlineProcessBatchModal`)**:
  - `OnlineProcessBatchModal` menyinkronkan `MAX(daily_seq_no)`, daftar `batch_id` harian, dan status terbaru pesanan terpilih langsung dari Supabase B saat modal dibuka atau tanggal urutan diubah; pesanan yang sudah terlanjur diklaim admin lain otomatis dikecualikan dengan peringatan jelas.
  - `commitOnlineBatchPicking` melakukan **Atomic Conditional `PATCH`** (`wms_status=eq.new&batch_id=eq.`, `Prefer: return=representation`) di Supabase B **sebelum** membuat tugas di `picking_list` Supabase A, menjalankan *post-claim sequence collision check* (otomatis menggeser nomor `#` bila terjadi klaim bersamaan di milidetik sama), melakukan **auto-rollback** jika pembuatan `picking_list` gagal, serta mencetak blok aktual hasil klaim (`actualBlocks`). Mencegah missing order, double picking, dan duplikat nomor urut `#`.
- **3. Smart Auto-Sync Antar-User & Penghematan Egress (`useOnlineOrdersSmartSync`, `persistOrdersBatch`)**:
  - Menambahkan silent watermark-gated delta sync (~150B) saat tab kembali aktif (cooldown 30 dtk) maupun fokus jendela kembali (cooldown 60 dtk) dengan guard `document.hidden`, `!isTabActive`, in-flight dedup, dan strict diff check (`res.changed`).
  - Menghapus full re-fetch `fetchOnlineOrders(true)` pasca-impor di seluruh tab marketplace karena `persistOrdersBatch` kini langsung memperbarui cache memori/IDB & watermark secara hemat egress.
- **4. Hapus Pesanan Terbatas Khusus Superadmin (`canDeleteOnlineOrder`, `deleteUnprocessedOnlineOrders`, `OnlineDeleteOrderConfirmModal`)**:
  - Menyediakan opsi hapus satuan maupun massal **khusus Superadmin** hanya pada pesanan yang belum diproses (`Siap Diproses` / `Pre-order`, tanpa `batch_id`, tanpa `#daily_seq_no`, dan 0 record di `universal_packing_records`), diverifikasi ulang di server sebelum conditional `DELETE` dan dilengkapi dialog peringatan risiko *zombie order* bila file `Semua pesanan` diimpor ulang.
- **5. Toleransi Format Resi Ultra-Ketat Zero-False-Positive (`normalizeStrictTrackingKey`, `buildStrictTrackingFormatCandidates`)**:
  - Lookup scan packing & serah terima kurir tetap mendahulukan **exact match** 100%; fallback hanya berjalan saat exact match mengembalikan 0 hasil dan **hanya** menormalisasi spasi/tanda hubung (`-`) pada kode `>= 8` karakter alfanumerik (`^[A-Z0-9\s-]+$`) tanpa wildcard, tanpa fuzzy/edit-distance, dan tanpa substitusi OCR, dengan verifikasi identitas alfanumerik 100% serta dialog pilih manual wajib bila ditemukan >1 kandidat aktif tanpa exact `tracking_no` tunggal.

---

## v2.61.4 — 5 Desember 2026
**Modul**: Cetak Dokumen A4 & Isolasi Print Lintas Tab Keep-Alive (`src/utils/printSessionGuard.ts`, `src/components/CetakLabel/LabelPaketTab.tsx`, `src/components/CetakLabel/LabelCustomTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/IGLiveTab.tsx`, `src/components/PesananSaya/PesananSayaView.tsx`, `src/components/PusatResolusi/ReturBarangTab.tsx`, `src/App.tsx`, `src/index.css`, `.agents/skills/wms-print-receipt-documents/SKILL.md`)
- **Perbaikan Bug Cetak A4 (`LEMBAR CEKLIS ADMIN`, SJ Picking, dll.) Menyusut ke Pojok Kiri Atas `105×148mm` & Terpotong di Firefox/Browser Pengguna Tertentu**:
  - **Akar Masalah**: `LabelPaketTab.tsx` dan `LabelCustomTab.tsx` sebelumnya me-render `<style>@media print { html, body { width: 105mm !important; height: 148mm !important; } @page { size: 105mm 148mm; } }</style>` secara **unconditional**; selain itu tab Keep-Alive lain (`ManualShipmentTab`, `ShopeeTab`, `TikTokTab`, `IGLiveTab`, `ReturBarangTab`) masih menahan `<style>@page { size: 100mm 150mm; }</style>` saat berpindah tab/halaman, sementara `OnlineMarketplaceTab`, `ShopeeTab`, & `TikTokTab` belum menyuntikkan `@page { size: A4 portrait; }` eksplisit pada dokumen A4. Karena `display: none` tidak menonaktifkan `<style>` di DOM, siapa pun yang pernah membuka **Cetak Label** atau mencetak **Label A6** di sesi yang sama terkena pembajakan ukuran kertas menjadi A6 di pojok kiri atas kertas A4 (kolom kanan terpotong & muncul 2 halaman).
  - **Solusi Permanen (`printSessionGuard.ts`)**:
    - Membatasi `<style>` cetak A6 pada `LabelPaketTab` & `LabelCustomTab` agar hanya ter-mount saat tombol Cetak aktif (`isPrintingActive`, otomatis dilepas pada `afterprint` maupun saat modul lain mengklaim sesi cetak).
    - Menambahkan koordinasi `claimPrintSession` / `subscribePrintSessionClaim` dan guard `isTabActive` di seluruh tab `Pesanan Saya` (`ManualShipmentTab`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `IGLiveTab`) serta `ReturBarangTab`, ditambah injeksi eksplisit `A4_PRINT_PAGE_STYLE` (`@page { size: A4 portrait; margin: 6mm; }`) untuk seluruh dokumen A4.
    - Merapikan `@media print` di `src/index.css` & `src/App.tsx` (reset `min-h-screen` anti-halaman-kosong ke-2, reset latar putih `#root`/`main`, `container-type: normal` pada `.wms-split-pane`, serta `hidden print:hidden` pada halaman keep-alive non-aktif).

---

## v2.61.3 — 5 Desember 2026
**Modul**: Loading Dock / Pengecekan Surat Jalan (`src/components/PesananSaya/DistribusiStoreTab.tsx`)
- **Perbaikan Bug Modal Konfirmasi Import Duplikat Terpotong / Tidak Bisa Di-Scroll**:
  - Memperbaiki container `confirmModal` agar selalu terkunci dalam viewport (`max-h-[90dvh] sm:max-h-[85vh] flex flex-col overflow-hidden`), memperlebar modal daftar konflik di Desktop (`sm:max-w-xl`), serta menggunakan tampilan *bottom sheet* ergonomis di seluler (`< 640px`).
  - Header (dengan tombol tutup `X`) dan footer (`Batal` / `Tetap Timpa (Revisi Resmi)`) kini tetap menempel (*sticky*) sementara daftar Surat Jalan konflik dapat di-scroll independen (`overflow-y-auto overscroll-contain`), sehingga pengguna tidak lagi perlu zoom-out browser untuk melihat tombol aksi saat 10+ SJ ditolak.
  - Menyajikan daftar SJ duplikat sebagai kartu terstruktur (`font-mono` Nomor SJ, badge status `PENDING`/`SELESAI`/`DRAFT`/`DUPLIKAT`, rute `Asal → Tujuan`, & alasan singkat) serta callout `Proteksi Integritas Data` yang bersih dan mudah dipindai.

---

## v2.61.2 — 5 Desember 2026
**Modul**: Fulfilment TikTok & Tokopedia / Online Orders — Auto-Recovery Status `Perlu Dicek` & Proteksi Sub-Tab `Menunggu pengiriman` (`src/services/onlineFulfilmentService.ts`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Auto-Recovery Status `Perlu Dicek` (`wms_status === 'check'`) saat Impor Ulang (`buildOnlineImportPreview`)**:
  - Setiap pesanan berstatus `check` yang muncul kembali sebagai aktif `perlu_dikirim` pada impor berikutnya (baik lewat file `Perlu Dikirim` maupun `Tab Semua` untuk sinkronisasi nomor resi petugas packing) kini otomatis dipulihkan dari `Perlu Dicek` ke status yang semestinya (`new` jika belum ber-batch, `ready_pickup` jika ber-batch Instan/Same Day/Website/Woo ber-resi, atau `processing` jika ber-batch reguler/TikTok) sambil mengosongkan `check_reason`.
- **Proteksi Ekspor Sub-Tab `Menunggu pengiriman` TikTok (`isTikTokAwaitingShipmentOnly`)**:
  - Saat file `Untuk Dikirim` TikTok hanya berisi baris `Menunggu pengiriman` tanpa nomor resi, deteksi missing-order tidak lagi menandai pesanan yang sudah masuk batch gudang (`processing` / `packed` / `ready_pickup`) sebagai `Perlu Dicek` hanya karena pesanan tersebut sudah RTS (`Menunggu pengambilan`) sambil menunggu impor `Tab Semua` menyinkronkan resinya.

---

## v2.61.1 — 4 Desember 2026
**Modul**: Pesanan Saya / Manual Shipment & Alteration-Repair — Perbaikan False Split `AR-`, Tampilan Size di Modal SJ DealPOS & Rincian Produk, serta Auto-Resolve SKU (`src/components/PesananSaya/RekapOrderViews.tsx`, `src/components/PesananSaya/OrderDetailModal.tsx`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/AlterationRepairTab.tsx`, `src/services/gasManualShipment.ts`)
- **Penghapusan Override `startsWith('AR-')` pada Klasifikasi Marketplace / Butuh SJ**:
  - Menyeragamkan seluruh helper penyaringan item Marketplace/Gudang (`getOrderMktSjMeta`, `OrderDetailModal` `mktItems`, `ManualShipmentTab` `renderOrderBadges` / `renderSjDealposModal` / `handleSaveSjDealpos` / `OrderActionSheet`, serta `bulkUpdateOrderSjDealpos`) agar memakai `isMarketplaceFulfillmentItem(it)` secara konsisten.
  - Pesanan Alteration & Repair ber-fulfillment fisik Store (`AR-MAL-261203-ADUW`, dll.) kini tidak lagi terhitung ganda sebagai `Split: 1 MKT + 1 Store` atau memunculkan tagihan palsu `Butuh SJ (1)`, melainkan tampil akurat sebagai `Fulfil Store (1)`, sementara pesanan `AR-` bersumber `Warehouse (Stok Gudang)` tetap terklasifikasi sebagai item Gudang/MKT.
- **Tampilan Size + Master Produk Lookup di Modal Input No. Surat Jalan DealPOS**:
  - `renderSjDealposModal` pada `ManualShipmentTab.tsx` kini me-lookup SKU ke `productCatalog` dan menampilkan badge `Size` resmi di daftar produk fulfillment Marketplace.
- **Auto-Resolve SKU di Kolom Nama Produk & Pill Badge Size di Rincian Produk**:
  - `AlterationRepairTab.tsx` kini otomatis mendeteksi jika PIC Store mengetik kode SKU langsung pada kolom Nama Produk saat `sku` masih kosong / `ALTER-REPAIR`, lalu menyelaraskan `sku`, `nama_produk`, dan `size` terhadap Master Produk sebelum disimpan.
  - `OrderDetailModal.tsx` dan `RekapOrderViews.tsx` (`resolveItemDisplay`) dibekali fallback lookup SKU dari `nama_produk` untuk data lama ber-SKU placeholder (`ALTER-REPAIR`/`NON-SKU`/`PRODUK-LAMA`/`-`) serta badge `Size <ukuran>` yang jelas pada bagian Rincian Produk.

---

## v2.61.0 — 4 Desember 2026
**Modul**: Hak Akses Role & Menu Sidebar — Role & Izin Granular `Packing & Scan Paket (Kurir)` (`src/types.ts`, `src/services/permissions.ts`, `src/components/Sidebar.tsx`, `src/components/PackingView.tsx`, `src/components/DashboardWorkToolsGrid.tsx`, `src/components/common/DesktopWorkspaceTabBar.tsx`)
- **Grup Izin Baru di Manajemen User & Role (`PERMISSION_GROUPS` -> `g_ops_packing`)**:
  - Menambahkan 3 kunci hak akses resmi pada `UserPermissionKey` yang langsung muncul di **Pengaturan Sistem → Manajemen User / Role**:
    - `menu_ops_packing` (**Menu Packing & Scan Paket** — akses halaman Packing & Serah Terima Kurir di Sidebar & Dashboard),
    - `tab_ops_packing_scan` (**Tab Scan Packing** — akses scan verifikasi isi paket + foto bukti packing),
    - `tab_ops_packing_handover` (**Tab Scan Paket (Serah Terima Kurir)** — akses scan serah terima paket kurir lintas channel + cetak SJ).
  - Menambahkan preset Role baru **`📦 Packing`** (`INITIAL_ROLE_DEFAULT_PERMISSIONS` + `INITIAL_ROLE_DETAILS`), mengaktifkan ketiga izin packing pada template **`Manager`**, **`Operator`**, dan **`Fulfillment`**, memblokir ketat akun **Store** pada `blockedForStore`, serta mengarahkan login akun Packing khusus ke halaman `packing` (`getDefaultPageForSession`).
- **Tampil di Sidebar Desktop & App Launcher HP + Pembatasan Tab Granular**:
  - Menambahkan item **`Packing & Scan Paket`** (`packing`) ke `Sidebar.tsx` (`navItems` & `PRIORITY_MOBILE_TABS`), memperbarui label tab workspace (`DesktopWorkspaceTabBar.tsx`), serta menerapkan pembatasan terpisah (`canAccessPackingScan` vs `canAccessPackingHandover`) pada `DashboardWorkToolsGrid.tsx` dan `PackingView.tsx`.

---

## v2.60.1 — 4 Desember 2026
**Modul**: Scan Packing & Serah Terima Kurir Universal — Perbaikan Skema Live & Cache Offline untuk Manual Shipment, Alteration & Repair, serta Retur Barang (`RTR-` / Retur CS) (`src/services/universalFulfilmentScanService.ts`, `src/components/Packing/UniversalPackingWorkspace.tsx`)
- **Perbaikan Query PostgREST Live `manual_shipment` & `retur_barang`**:
  - Menghapus kolom fiktif `order_type` dari query `manual_shipment` (yang sebelumnya memicu HTTP 400 `42703`) serta menormalisasi baris mentah DB lewat `parseManualShipmentRow` dan `isStandaloneArOrder` agar pesanan **Alteration & Repair (`AR-...`/`ALT-...`/`REP-...`)** selalu terklasifikasi akurat.
  - Menyesuaikan query `retur_barang` dengan skema native `public.retur_barang` (`no_retur`, `no_pesanan_asal`, `outlet_order`, `nama_customer`, `no_hp`, `alamat_lengkap`, `opsi_pengiriman`, `no_resi`, `produk_pengganti`, `history_logs`) menggantikan query legacy `no_pesanan`/`items`/`notes_paket` (yang sebelumnya memicu HTTP 400 `42703`), sambil tetap memelihara fallback kompatibilitas `manual_shipment` legacy.
- **Perbaikan Lookup Cache Offline IndexedDB & Normalizer Ganda (`searchOfflineCachedOrdersByCode`, `normalizeReturRow`, `diagnoseWrongPackingScan`)**:
  - Pencarian offline pada `wms_retur_orders_v1` (`ReturBarangOrder[]`) kini mencocokkan `no_retur`, `no_resi`, serta `no_pesanan_asal` (QR pada Label Thermal A6 Retur CS), dan `normalizeReturRow` mendukung baik baris native `public.retur_barang` maupun objek `ReturBarangOrder`, dengan jaminan mutlak item yang di-scan adalah **`produk_pengganti`** (bukan `produk_pesanan`).
  - `diagnoseWrongPackingScan` kini juga mendeteksi `reference_order_no` (`no_pesanan_asal` / `no_transaksi_customer`) sebagai barcode order/resi agar salah tembak QR Label A6 saat scan SKU terdeteksi tepat.
- **Sinkronisasi Log Serah Terima Kurir & Anti-Ambiguitas Order Selesai (`saveUniversalHandoverSession`, `UniversalPackingWorkspace.tsx`)**:
  - Penulisan `[SERAH_KURIR: ...]` pada `manual_shipment` / `alteration_repair` kini disisipkan **sebelum** tag metadata JSON (`[ALTERATION_REPAIR]:`, `[HISTORI_LOGS]:`, `[STORE_METADATA]:`) agar struktur JSON metadata tidak rusak.
  - Pencatatan serah terima kurir untuk `retur_barang` kini menulis entri `SERAH_TERIMA_KURIR` ke kolom `history_logs` pada `public.retur_barang` (filter `no_retur`), dengan fallback aman ke `manual_shipment` legacy.
  - Filter disambiguasi di `UniversalPackingWorkspace` menyaring status selesai (`handed_over`/`selesai`/`dikirim`/`diambil`) seperti `UniversalHandoverWorkspace` sehingga scan QR `no_pesanan_asal` pada Label A6 Retur CS langsung membuka order Retur CS yang aktif.

---

## v2.60.0 — 4 Desember 2026
**Modul**: Scan Packing & Serah Terima Kurir Universal — Diagnostik Salah Scan & Verifikasi Barcode, Mode Offline Penuh, Draft Anti-Hilang Pindah Tab, serta Foto Kamera Langsung ke Google Drive (`src/services/universalFulfilmentScanService.ts`, `src/components/packing/UniversalPackingWorkspace.tsx`, `src/components/packing/UniversalHandoverWorkspace.tsx`, `src/components/PackingView.tsx`, `src/utils/universalFulfilmentPrint.ts`)
- **Verifikasi Master Produk & Diagnostik Barcode pada Salah Scan (`diagnoseWrongPackingScan`)**:
  - Setiap scan yang tidak cocok di pesanan kini otomatis dicek ke katalog **Master Produk** (0 byte egress): membedakan **Terscan Barcode Resi**, **Beda Size / Varian** (produk sama di Master Produk), **Salah Barang Terdaftar** (menampilkan nama produk & size asli), serta **SKU Tidak Terdaftar** lengkap dengan deteksi kesalahan OCR (`O/0`, `I/1`), barcode terpotong, atau typo 1–2 karakter terhadap item pesanan maupun 28.000+ SKU Master Produk.
- **Anti-Hilang Pindah Tab (`PackingView.tsx` + Draft Auto-Persist)**:
  - Tab **Scan Packing** dan **Serah Terima Kurir** kini memakai *keep-alive* CSS (tanpa unmount saat pindah sub-mode) sambil otomatis mematikan stream kamera barcode saat tersembunyi, ditambah auto-simpan draft aktif (`wms_universal_packing_draft_v1`, `wms_universal_handover_draft_v1`, & foto sementara di IndexedDB) agar progres scan tetap utuh saat berpindah ke menu WMS mana pun maupun refresh halaman.
- **Mode Offline Penuh & Outbox Rekonsiliasi Otomatis (`IndexedDB`)**:
  - Menambahkan tombol eksplisit **`Siapkan Offline`** (sync cache lokal 8 channel), pencarian order otomatis dari cache IndexedDB saat offline (`searchOfflineCachedOrdersByCode`), **Mode Scan Offline Darurat** jika resi belum pernah ter-cache, serta antrean **Offline Outbox** (`PACKING_OUTBOX_IDB_KEY` & `HANDOVER_OUTBOX_IDB_KEY`) yang otomatis sinkron saat internet tersambung kembali.
- **Foto Kamera Langsung (`capture="environment"`) + Galeri ke Google Drive (`Packing Evidence`)**:
  - Menambahkan tombol **`Ambil Foto`** langsung dari kamera HP berdampingan dengan **`Galeri`**, dengan penyimpanan otomatis ke folder **`Packing Evidence`** di Google Drive (dan antre aman di IndexedDB bila sinyal terputus saat memotret).

---

## v2.59.0 — 3 Desember 2026
**Modul**: Analisa & Balancing Stok — Perombakan UI Eksekutif, Modul Distribusi Gudang ↔ Store, Mode Qty-First / Hide-Value & Skill Analisa Retail (`src/utils/balancingAnalyticsEngine.ts`, `src/components/analytics/DistributionCharts.tsx`, `src/components/analytics/DistributionAnalyticsTab.tsx`, `src/components/analytics/MonthlyTrendChart.tsx`, `src/components/analytics/BalancingSkuBasisModal.tsx`, `src/components/analytics/BalancingAnalyticsView.tsx`, `tools/recompute_analytics_supabase_c.cjs`, `.agents/skills/wms-balancing-analytics-guardrails/SKILL.md`, `.agents/skills/wms-retail-supply-analytics/SKILL.md`)
- **Modul Baru `Distribusi Gudang ↔ Store` (`DistributionAnalyticsTab.tsx` & `DistributionCharts.tsx`)**:
  - **Tren Supply Gudang (`Warehouse + Marketplace → Store`)**: grafik SVG mingguan (paired bar + overlay penjualan store), bulanan (`2025 vs 2026` & `Supply vs Jual`), serta 60 hari terakhir + **Pola Hari Pengiriman (`Senin–Minggu`)**, breakdown sumber (`WH` vs `MP`), jenis kirim (`New Arrival`, `Re-Stock`, `Back In Stock`, `Mutasi`), & return rate per kategori — seluruhnya bebas polusi non-merchandise (`Paperbag`/`Hanger`/`Complementary`).
  - **Ranking Toko & Proyeksi Kebutuhan Waktu Dekat (`7 · 14 · 30 Hari`)**: peringkat toko penerima supply terbanyak bersanding dengan `% Share Supply vs % Share Sales vs % Share Stok`, `Gap %`, `WOC (Weeks of Cover)`, `Sell-Through 30 Hr`, `OTW Aktif <= 7 hari`, `Defisit SKU`, status alokasi (`Under-Supplied`, `Seimbang`, `Over-Supplied`, `Retur Tinggi`), ekspor CSV ranking Qty-only, serta kartu **Rumus Kalkulasi Transparan** (Weighted Velocity 14/30 hr × Momentum × Faktor WOC).
  - **Diagnosa Pengembalian Barang (`Store → Gudang`)**: meneliti setiap retur secara *mutually exclusive* menjadi 6 kategori (`Slow di Toko & Dibutuhkan Online`, `Murni Slow Moving Toko`, `Murni Tarikan Online`, `Toko Tutup / Bazaar`, `Reject / Defect`, `Mutasi Reguler`) lengkap dengan kesimpulan naratif otomatis, grafik mingguan bertumpuk, ranking toko peretur, & Top 30 SKU retur terbanyak.
- **Mode Qty-First & Toggle Sembunyikan Nilai Rp (`wms_balancing_show_value_v1`, Default = Tersembunyi)**:
  - Tombol header **`Nilai Rp: Tersembunyi` / `Nilai Rp: Tampil`** menyembunyikan seluruh nilai mata uang `Rp`, `Harga`, `Omzet`, `Nilai Stok`, dan opsi sort `Nilai Rp Terbesar` secara default di seluruh tab, grafik `MonthlyTrendChart`/`TopOutletsBarCard` (`growth_qty`), dan modal `BalancingSkuBasisModal` agar analisa berfokus 100% pada cakupan Qty (`pcs`).
- **Ringkasan Terpadu Bebas AI Slop & Grid Filter/Sort Presisi**:
  - Mengganti tumpukan 8 kartu terpisah menjadi **1 kartu ringkasan terpadu**, menyeragamkan tinggi baris filter/sort (`h-9`), dan memperbarui grafik SVG `MonthlyTrendChart` & `TopOutletsBarCard`.
- **2 Skill Permanen Baru + Recompute CLI Single-Source**:
  - Menambahkan `.agents/skills/wms-balancing-analytics-guardrails/SKILL.md`, `.agents/skills/wms-retail-supply-analytics/SKILL.md`, serta script `tools/recompute_analytics_supabase_c.cjs` berbasis `esbuild` untuk menghitung ulang snapshot live Supabase C langsung dari `balancingAnalyticsEngine.ts`.

---

## v2.58.2 — 3 Desember 2026
**Modul**: Analisa & Balancing Stock — Format `pcs / SKU Unik` (`src/utils/balancingAnalyticsEngine.ts`, `src/components/analytics/BalancingAnalyticsView.tsx`)
- **Label KPI & Header Tabel Lebih Informatif (`X pcs / Y SKU` & `X rute · Y SKU`)**:
  - Menambahkan penghitungan jumlah SKU unik (`interstore_skus`, `pull_skus`, `replenish_mp_skus`) langsung ke `balancing_summary` di `balancingAnalyticsEngine.ts` agar kartu **Replenish MP** juga menampilkan jumlah SKU unik sejak dimuat tanpa menunggu tier Heavy diunduh.
  - Mengganti singkatan `(brs)` pada kartu KPI & header tabel `BalancingAnalyticsView.tsx` menjadi `pcs / SKU` di kartu KPI dan `rute · SKU` di header tabel.

---

## v2.58.1 — 3 Desember 2026
**Modul**: Analisa & Balancing Stock — Hide / Unhide Ringkasan (`src/components/analytics/BalancingAnalyticsView.tsx`)
- **Toggle Sembunyikan / Tampilkan Ringkasan Persisten (`wms_balancing_hide_summary_v1`)**:
  - Menambahkan tombol **`Sembunyikan Ringkasan`** / **`Tampilkan Ringkasan`** di toolbar atas untuk melipat 4 kartu Data Freshness + 4 kartu KPI menjadi 1 baris ringkas agar ruang kerja tabel/kartu jauh lebih lega saat bekerja. State tersimpan otomatis di `localStorage`.

---

## v2.58.0 — 3 Desember 2026
**Modul**: Upgrade Anti-Duplikat Merge, Auto-Deteksi Outlet Baru, Data Freshness & Filter/Sort Penuh Analisa Balancing (`src/utils/balancingAnalyticsEngine.ts`, `src/services/balancingAnalyticsService.ts`, `src/components/analytics/BalancingAnalyticsView.tsx`, `src/components/analytics/BalancingUploadModal.tsx`, `tools/seed_analytics_supabase_c.cjs`)
- **Perbaikan Kritis Anti-Duplikat & Merge Berbasis Tanggal (`mergeOutboundPacks`, `mergeTransferPacks`, `parseInventoryCsvs`, `limit=500`)**:
  - Memperbaiki batas `fetchAnalyticsSourcePacks()` dari `limit=100` -> `limit=500` agar seluruh `207` paket (`inventory` + `outbound` + `transfer`) terbaca utuh tanpa terpotong.
  - Mengubah `uploadDealposCsvsAndRecalculate()` menjadi agregasi gabungan lintas file dalam satu unggahan (`aggregateOutboundCsvs`, `aggregateTransferCsvs`), lalu melakukan *date-partitioned merge* terhadap paket bulan eksisting di Supabase C: tanggal lama di luar rentang file tetap dijaga, tanggal yang tumpang-tindih diperbarui (bukan digandakan), dan tanggal baru ditambahkan (`paperbagDaily` ikut tersinkron per tanggal).
  - Memperbaiki `parseInventoryCsvs()` agar menimpa per SKU (termasuk paperbag SKU) dan tidak menggandakan stok jika file CSV yang sama terunggah ulang.
- **Auto-Deteksi Outlet Baru dari CSV DealPOS (`inferOutletMeta`)**:
  - Menghilangkan ketergantungan daftar toko statis pada perhitungan 3-Pass, Komposisi Store, Matriks, Paperbag, dan Performa Outlet; seluruh outlet dari CSV DealPOS (termasuk **Panakkukang Mall Makassar** -> `Makassar` `AKTIF`, serta bazaar/cabang mendatang) otomatis terdeteksi dengan badge **`BARU`**, tersimpan ke `analytics_store_config`, dan dapat diedit Tipe/Cluster/statusnya langsung di tab **Setup Toko & Data**.
- **Visibilitas Freshness Sumber Data & Rombak Filter + Sort Seluruh 8 Tab**:
  - Menambahkan **Data Freshness Strip** di atas dashboard (tanggal & jam upload **Stok Inventory**, rentang akhir data & upload **Outbound**, rentang akhir data & upload **Transfer**, serta ringkasan **Outlet Terpantau** & tombol **`Cek Baru`**) + kolom **Rentang Data** & **Terakhir Diupdate** pada tabel Arsip Paket Bulanan & modal upload.
  - Menambahkan sorting klik-header (`SortableTh`) & dropdown sort (`RecSortSelect`: Qty, Nilai Rp, Umur Stok, SKU, Sumber, Tujuan), filter **Prioritas** & **Kategori** lengkap di tab Mutasi/Replenish/Tarik Online, filter Kategori/Warna/Stok>0 pada Katalog, filter Cluster/Status/Tutup pada Paperbag & Performa Outlet, serta tombol **`Reset`** di semua tab.
- **Rekalkulasi Live Supabase C**: Memperbarui 207 paket metadata + menghitung ulang 3-tier snapshot dari data `2025–2026` (referensi jualan `2026-11-29`, `45` outlet, `176` Mutasi Antar Toko, `688` Tarik ke Online, `3.654` Replenish MP; Core `77.5 KB` gzip).

---

## v2.57.1 — 3 Desember 2026
**Modul**: Supabase C Analytics Setup, Cleanup SQL & Live Seed (`tools/seed_analytics_supabase_c.cjs`, `tools/sql/cleanup_non_analytics_supabase_c.sql`)
- **Perbaikan Cek Bucket Storage di `seed_analytics_supabase_c.cjs`**:
  - Mengganti endpoint `GET /storage/v1/bucket/analytics-blobs` (yang ditolak HTTP 400/404 `NoSuchBucket` pada `sb_publishable_` key) menjadi `POST /storage/v1/object/list/analytics-blobs` (`{"prefix":"","limit":1}`) agar `--check` & seeder CLI valid tanpa service role key.
- **Live Seed Dataset Tools ke Supabase C Terverifikasi**:
  - Berhasil mengunggah seluruh `207` source pack terkompresi (`103` Outbound + `103` Transfer + `1` Inventory `28.589` SKU) beserta 3-tier snapshot (`latest_core.json.gz` `49.007 B`, `latest_heavy.json.gz` `535.636 B`, `latest_history.json.gz` `442.505 B`) dan `analytics_store_config`.
- **Skrip Pembersihan Tabel Non-Analisa (`tools/sql/cleanup_non_analytics_supabase_c.sql`)**:
  - Menyediakan DDL pembersihan aman khusus SQL Editor Supabase C (`atdedxyiielpmzjlnriv`) untuk menghapus tabel/view/fungsi WMS non-analisa yang terbawa di schema `public` sambil mempertahankan `analytics_snapshots`, `analytics_source_packs`, `analytics_store_config`, dan bucket `analytics-blobs` (disertai *safety guard* pengecekan 3 tabel analytics agar tidak bisa berjalan di Supabase A/B).

---

## v2.57.0 — 3 Desember 2026
**Modul**: Dashboard Analisa & Balancing Stock Terpadu di Supabase C (`src/utils/balancingAnalyticsEngine.ts`, `src/services/balancingAnalyticsService.ts`, `src/components/analytics/BalancingAnalyticsView.tsx`, `src/components/analytics/BalancingUploadModal.tsx`, `src/components/analytics/BalancingSkuBasisModal.tsx`, `src/components/UpdateDatabaseModal.tsx`, `tools/sql/analytics_balancing_supabase_c.sql`, `tools/seed_analytics_supabase_c.cjs`, `src/types.ts`, `src/services/permissions.ts`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/components/DashboardWorkToolsGrid.tsx`)
- **Integrasi Modul Balancing Stock & Analisa Intelligence (Port Penuh `D:\Antigravity\Tools`)**:
  - Memporting penuh engine Python (`regenerate_clean_selling_data.py` + `store_config.json`) ke TypeScript murni browser/Node (`balancingAnalyticsEngine.ts`): filter barang jualan (`isSellingProduct`), `getColorGroup`, `getMacroCategory`, algoritma 3-Pass (**Inter-Store Balancing**, **Pull Outbound**, **Replenish Marketplace** anti-roundtrip), **Paperbag 70/30 + buffer 60 hari**, **Komposisi Stok Toko (`TW`, `LW`, `L30`, `L60`, `MTD`, `YTD`)**, **Performa Outlet YoY**, dan ekspor CSV siap impor DealPOS.
  - Menyajikan dashboard 8-tab (`BalancingAnalyticsView.tsx`) dengan `MobileExpandingTabs`, mode `Tabel` & `Kartu`, modal rincian basis & timeline SKU (`BalancingSkuBasisModal.tsx`), editor Lead Time & status tutup toko langsung dari aplikasi, serta modal unggah CSV DealPOS/JSON (`BalancingUploadModal.tsx`).
- **Arsitektur Hemat Egress & Storage di Supabase C (`atdedxyiielpmzjlnriv.supabase.co`)**:
  - Memakai kompresi `gzip` native (`CompressionStream`/`DecompressionStream`) + `analytics-blobs` Storage bucket: `338.60 MB` CSV mentah (`Tools/Detail Outbound` 54 file, `Detail Transfer` 18 file, `Inventory Saat Ini` 2 file = `103` paket bulan & `28.589` SKU) terkompresi menjadi **`10.63 MB` Gzip (hemat `96.86%`)**; total terpakai Storage + 3-tier snapshot (`Core 47.9 KB`, `Heavy 523.1 KB` lazy-load, `History 432.1 KB` on-demand) hanya **`11.61 MB` dari `1.024 MB` kuota Free Plan**.
  - Dilengkapi **Watermark Gate `updated_at` (~150B)** + IndexedDB cache (`wms_balancing_core_v1`, `wms_balancing_heavy_v1`, `wms_balancing_history_v1`), serta hitung ulang otomatis hanya memuat pack 2 tahun aktif (`maxYear - 1 .. maxYear`) sambil tetap mengarsipkan seluruh histori bulan.
- **Dual-Sync Import Database DealPOS (`UpdateDatabaseModal.tsx`)**:
  - Mengonfirmasi kesamaan 100% header CSV DealPOS (`Product`, `Category`, `Code`, `Variant`, `UnitPrice`, `Inventory_*`) antara modul Import Database WMS dan `Tools/Inventory Saat Ini` (`28.589` SKU).
  - Menambahkan checkbox **Sinkronkan Juga ke Analisa & Balancing Stock (Supabase C)** (aktif default) agar setiap impor CSV master produk di Supabase A sekaligus mengompresi `inventory_latest.json.gz` ke Supabase C dan menghitung ulang rekomendasi Balancing Stock.
- **RBAC, Navigasi & Tools Migrasi (`permissions.ts`, `Sidebar.tsx`, `DashboardWorkToolsGrid.tsx`, `tools/seed_analytics_supabase_c.cjs`)**:
  - Menambahkan izin `menu_ops_analisa_balancing`, helper `canAccessBalancingAnalytics`, rute `/analisa-balancing`, item sidebar, dan pintasan **`Analisa & Balancing`** di Dashboard Alat Bantu Kerja.
  - Menyediakan skrip SQL `tools/sql/analytics_balancing_supabase_c.sql` (plus tombol salin 1-klik di UI) dan CLI seeder `tools/seed_analytics_supabase_c.cjs` (`--dry-run`, `--check`, full seed).

---

## v2.56.0 — 3 Desember 2026
**Modul**: Scan Serah Terima Kurir Universal & Modul Scan Packing + Bukti Banding Marketplace (`src/services/universalFulfilmentScanService.ts`, `src/utils/universalFulfilmentPrint.ts`, `src/components/packing/UniversalHandoverWorkspace.tsx`, `src/components/packing/UniversalPackingWorkspace.tsx`, `src/components/PackingView.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineHandoverScanModal.tsx`, `src/components/DashboardWorkToolsGrid.tsx`, `src/services/onlineFulfilmentService.ts`, `src/services/permissions.ts`, `src/App.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `tools/sql/universal_packing_and_handover.sql`)
- **Scan Serah Terima Kurir Universal + Kamera HP (`UniversalHandoverWorkspace.tsx`, `OnlineHandoverScanModal.tsx`)**:
  - Lookup lintas 8 channel otomatis tanpa batas per-tab (`lookupUniversalOrderByCode` mengecek **Shopee, TikTok/Tokopedia, Website, WooCommerce, IG Live, Manual Shipment, Alteration & Repair, dan Retur Barang** secara paralel dengan query tertarget `limit=5` + 0-egress prefetched match).
  - Menambahkan tombol **`Kamera HP`** memakai komponen standar `CameraScanner` (persis modul Scanner) di modal maupun halaman penuh.
  - Menyediakan tab **`Rekap Histori & Cetak SJ`** berisi tabel & kartu riwayat per paket (lengkap dengan **Jam Scan** presisi `HH:mm:ss`, Channel, Order, Resi, Penerima, Pcs, Petugas) maupun per dokumen SJ, cetak A4 Tanda Terima Kurir, dan ekspor CSV.
  - Otomatis memindahkan pesanan marketplace terscan ke **`Menunggu Pickup/Drop`** (`ready_pickup` via `patchOnlineOrdersStatusDirect`) + stempel manifest pada Manual/Alter/Retur/IG Live + menautkan nomor SJ ke record Scan Packing terkait.
- **Modul Baru Scan Packing Universal & Bukti Banding Marketplace (`UniversalPackingWorkspace.tsx`, `PackingView.tsx`)**:
  - Menggantikan placeholder `PackingView` dengan stasiun packing produksi 2-tab (**`Scan Packing`** & **`Serah Terima Kurir`**):
    1. Scan Resi / No. Pesanan / Label Paket (universal lintas 8 channel, dilengkapi proteksi deteksi packing ganda).
    2. Scan barcode SKU produk -> komparasi real-time terhadap daftar item & qty pesanan (termasuk `produk_pengganti` Retur), deteksi `Salah Barang` (`wrong_sku`) / `Kelebihan Qty` (`over_qty`), log kronologis per detik (`HH:mm:ss`), timer durasi, petugas, meja packing, dan unggah foto bukti opsional ke Google Drive.
    3. Otomatis memperbarui status pesanan marketplace `new`/`processing` yang lolos packing penuh ke `packed`.
  - Menyediakan **`Rekap Packing & Bukti Banding`** (Tabel/Kartu + CSV) dengan modal detail berisi semua data untuk sengketa marketplace (**Cetak Berita Acara A4/PDF**, **Salin Teks Banding**, timestamp mulai/selesai/serah terima kurir, log scan per detik, foto Google Drive).
- **Pintasan Alat Bantu Kerja Dashboard & Skema SQL (`DashboardWorkToolsGrid.tsx`, `tools/sql/universal_packing_and_handover.sql`)**:
  - Menambahkan/memperbarui pintasan prioritas **`Scan Packing`** dan **`Scan Serah Terima Kurir`** di Dashboard -> Alat Bantu Kerja menuju modul terpadu `PackingView` dengan mode masing-masing.
  - Menambahkan skrip DDL `tools/sql/universal_packing_and_handover.sql` untuk tabel `universal_handover_sessions` & `universal_packing_records` di Supabase B (dengan fallback otomatis aman ke `wms_system_docs` + tombol salin SQL khusus Superadmin).

---

## v2.55.1 — 3 Desember 2026
**Modul**: Cetak Label Barcode 1D — Anti-Terpotong Nama Produk Panjang & Ukuran (`src/utils/csvToolsUtils.ts`, `src/utils/thermalBarcodeEngine.ts`, `src/components/tools/SingleThermalLabel.tsx`, `.agents/skills/wms-barcode-label-printing/SKILL.md`)
- **Perbaikan Nama Produk Panjang Terpotong di Mode Barcode 1D (`DOLORES PANTS GREY BLACK DENI...` -> Utuh `DOLORES PANTS GREY BLACK DENIM (XL)`)**:
  - Menambahkan helper `getAutoBarcodeNameFontPt(text, basePt, isUppercase, isBold, cellWidthMm)` di `thermalBarcodeEngine.ts` yang otomatis menskalakan ukuran font nama produk (`4.8pt–7.6pt`) berdasarkan jumlah karakter, status UPPERCASE/Bold, dan lebar stiker aktual agar nama panjang tampil utuh 1 baris tanpa elipsis (`...`).
  - Memperbarui `parseLabelNameAndVariant` (`csvToolsUtils.ts`) untuk mengekspos `cleanBaseName` serta merender baris nama 1D Barcode di `buildThermalPrintHtml` dan pratinjau `SingleThermalLabel.tsx` dengan container flex terpusat (`padding` samping `1.4mm`, `svg` `max-width: 90%` untuk quiet zone) dan token ukuran `(${cleanVar})` beratribut **`flex-shrink: 0`** sehingga ukuran `(S)`, `(M)`, `(L)`, `(XL)` tidak pernah terpotong pada cetakan thermal maupun pratinjau layar.

---

## v2.55.0 — 3 Desember 2026
**Modul**: Cetak Label Barcode & QR Thermal Terpadu — Port Engine CHOCOCHIPS Tools (`src/utils/thermalBarcodeEngine.ts`, `src/components/tools/SingleThermalLabel.tsx`, `src/components/tools/ThermalLabelSettingsPanel.tsx`, `src/components/CetakBarcodeProdukView.tsx`, `src/components/tools/BatchBarcodePrintModal.tsx`, `.agents/skills/wms-barcode-label-printing/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Port & Unifikasi Engine Cetak Barcode/QR dari Project `D:\Antigravity\Tools` (`thermalBarcodeEngine.ts`)**:
  - Memindahkan mesin cetak langsung terisolasi (`#thermal-print-iframe` dengan `@page { margin: 0; }`, centering elastis `width: 100%`, pembatas outlet hitam penuh tanpa celah putih, serta dukungan offline 100% npm `jsbarcode` + `qrcode`) ke helper bersama `executeDirectInPageThermalPrint` & `buildThermalPrintHtml` agar stabil identik seperti project Tools.
  - Seluruh modul (**Cetak Label Barcode**, **CSV Barcode**, dan **CSV Distribusi**) kini berbagi konfigurasi global tersinkron real-time (`CHO_BARCODE_CONFIG_50x20_GLOBAL` + event `wms_thermal_barcode_config_updated`), pratinjau 1-to-1 (`SingleThermalLabel.tsx`), dan panel pengaturan lengkap (`ThermalLabelSettingsPanel.tsx`: Roll 1-Line/2-Line Twin + jarak tengah mm, Barcode 1D/QR 2D, Orientasi & Rotasi `0°/90°/180°/270°`, **Kalibrasi Geser Posisi `X`/`Y` mm**, 5 pilihan Font Family, slider ukuran/Bold/Italic/UPPERCASE per elemen, Format Harga, serta Tag Kustom `SALE`/`NEW323`).
- **Pembaruan Total `CetakBarcodeProdukView.tsx` & `BatchBarcodePrintModal.tsx`**:
  - `CetakBarcodeProdukView.tsx` mengadopsi tata letak 2-kolom Tools (Pencarian Produk & Varian Instan per model dari live `productCatalog` + `+ Tambah Semua Varian` + Input Manual + Import Excel/CSV pemetaan 5 kolom ber-lookup Master Produk + Tabel Antrean persisten di kiri, dan Pratinjau Nyata `1x`/`1.5x`/`2x` sticky di kanan).
  - `BatchBarcodePrintModal.tsx` (untuk `CsvBarcodeView` & `CsvDistribusiView`) memakai `SingleThermalLabel`, `ThermalLabelSettingsPanel`, dan `executeDirectInPageThermalPrint` sambil tetap mewarisi pembersihan Title Case & anti-qty-leak `v2.54.4`.

---

## v2.54.4 — 3 Desember 2026
**Modul**: Cetak Stiker Barcode & QR Thermal (`src/utils/csvToolsUtils.ts`, `src/components/tools/CsvDistribusiView.tsx`, `src/components/tools/BatchBarcodePrintModal.tsx`, `src/components/katalog/KatalogBarcodeModal.tsx`, `src/components/CetakBarcodeProdukView.tsx`, `.agents/skills/wms-barcode-label-printing/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Perbaikan Qty Nyasar `(3)` di Nama Produk & Format Title Case Rapi (`csvToolsUtils.ts`, `CsvDistribusiView.tsx`)**:
  - Memperbaiki bug di `parseDistSheetData` yang sebelumnya memakai fallback `variantColIdx = 4`: saat Excel pembagian stok tidak memiliki kolom Variant terpisah, kolom ke-5 (`DPM` / toko pertama berisi angka qty `3, 4, 1, 2`) terbaca sebagai `variant` lalu ditempel ke belakang nama produk (`MIREI TOP BLUE (S) (3)`). Kini `nameColIdx = -1` / `variantColIdx = -1`, kolom variant ditolak bila tumpang-tindih dengan kolom toko, dan `sanitizeLabelVariant` menolak angka qty murni (`0–23` / `>= 100` / `N pcs`).
  - Menambahkan pengayaan **Master Produk (`masterLookup`)** di `CsvDistribusiView.tsx` serta helper **`formatRetailProductName`** & pembaruan `parseLabelNameAndVariant` agar nama produk ALL-CAPS otomatis tampil **Title Case** butik yang rapi (`Mirei Top Blue (S)`), bebas duplikasi size, dan tersedia opsi `Format Huruf Nama` (`Title Case (Rapi)` vs `HURUF BESAR SEMUA`) di Pengaturan Label.
- **Penyempurnaan Tipografi Butik `50×20mm` & Perbaikan Sintaks `@page` CSS (`BatchBarcodePrintModal.tsx`, `KatalogBarcodeModal.tsx`, `CetakBarcodeProdukView.tsx`)**:
  - Menghapus keyword `landscape`/`portrait` setelah pasangan panjang eksplisit `@page { size: 50mm 20mm; }` sesuai standar CSS Paged Media Level 3 agar Chrome Printer tidak menolak aturan `size` dan tidak menyisakan celah putih di kanan pembatas outlet.
  - Menyeimbangkan hierarki visual 1D Barcode (`svg` terpusat `7.2mm` + quiet zone `2.2mm`, SKU monospace `6.2pt`, Harga tegas `9.5–10.5pt`, Nama `<= 6.8–7.0pt`) dan menyelaraskan `StickerPreviewCard`.
- **Skill Guardrail Permanen (`.agents/skills/wms-barcode-label-printing/SKILL.md`)**: Menambahkan skill standar cetak stiker barcode & QR `50×20mm` dan mendaftarkannya ke `docs/memory/WMS_FEATURE_REGISTRY.md`.

---

## v2.54.3 — 3 Desember 2026
**Modul**: Cetak Stiker Barcode & QR Thermal (`src/components/tools/BatchBarcodePrintModal.tsx`, `src/components/katalog/KatalogBarcodeModal.tsx`, `src/components/CetakBarcodeProdukView.tsx`)
- **Perbaikan Posisi Cetak Barcode & Pembatas Outlet Rata Tengah (Center)**:
  - Sebelumnya pada pratinjau/cetak thermal, kontainer `html, body` dan `.print-row-page` terkunci di lebar tetap `50mm` rata kiri, sehingga ketika halaman printer thermal sedikit lebih lebar (mis. `~53mm`), stiker barcode 1D, stiker `★ PEMBATAS OUTLET ★`, dan label lainnya tampak bergeser ke pinggir kiri serta menyisakan celah putih di sisi kanan pembatas.
  - Memperbarui `BatchBarcodePrintModal.tsx` agar `html, body` dan `.print-row-page` memakai `width: 100%` + `justify-content: center; margin: 0 auto`, pembatas outlet & stiker barcode 1D mengisi lebar penuh yang tersedia (`100%` pada mode 1-line) dengan padding kanan-kiri simetris (`2mm`) dan SVG `margin: 0 auto`, stiker QR terpusat (`margin: 0 auto`), serta `:last-child` `page-break-after: auto` agar tidak menyisakan halaman kosong di akhir cetakan.
  - Menyeragamkan pemusatan horizontal `.thermal-page-wrapper` / `.thermal-page-inner` (`width: 100%` + `flex` center) pada `KatalogBarcodeModal.tsx` serta `margin: 0 auto` + `:last-child` pada `CetakBarcodeProdukView.tsx`.

---

## v2.54.2 — 3 Desember 2026
**Modul**: Pusat Resolusi & Manajemen Hak Akses (`src/services/permissions.ts`, `src/App.tsx`, `src/services/supabase.ts`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/utils/userResolver.ts`, `src/components/PusatResolusi/PusatResolusiView.tsx`, `.agents/skills/wms-live-chat-guardrails/SKILL.md`)
- **Perbaikan Tab Retur Barang Hilang pada Akun `chococs1` / `chococs2` (`isNonStoreChocoAccount`)**:
  - Sebelumnya `isStoreAccountSession` (`permissions.ts`) dan beberapa pengecekan lain menganggap semua username berawalan `choco*` selain `chocoadm` sebagai akun Store, sehingga `chococs1` / `chococs2` (role `Customer Service`) terkena `blockedForStore` (`tab_ops_resolusi_retur` diblokir meski aktif di `wms_users`) dan `isCustomerServiceSession` menjadi `false`. Bug serupa juga memengaruhi akun Peminjaman (`chocostyling`, `chocolive`, `chocofd`).
  - Menambahkan guard terpusat **`isNonStoreChocoAccount`** di `permissions.ts` serta menyelaraskan `App.tsx` (termasuk self-healing membersihkan cache `wms_user_store_code`/`wms_user_store_name` usang di `localStorage` tanpa perlu login ulang), `supabase.ts`, `ManualShipmentTab.tsx`, dan `userResolver.ts`.
  - Melengkapi `blockedForStore` dengan seluruh sub-tab Pusat Resolusi untuk akun toko murni dan memastikan `PusatResolusiView.tsx` otomatis menyinkronkan `activeTab` terhadap `activeTabPool`.
  - Lolos uji silang seluruh 34 akun aktif tabel `wms_users` Supabase (`chococs1`, `chococs2`, akun tersimpan dengan metadata toko usang, 14 akun `Store`, 3 akun `Peminjaman`, dan `chocoadm`).

---

## v2.54.1 — 3 Desember 2026
**Modul**: Pusat Resolusi Retur Barang — Threading Balasan Email RFC 2822 (`gas/webhook.js`, `gas/Code.js`, `gas/appsscript.json`, `src/services/returBarangService.ts`, `src/components/PusatResolusi/ReturBarangTab.tsx`)
- **Perbaikan Email Update/Selesai Retur Terpisah dari Utas (`handleSendEmail` & `sendReturNotificationEmail`)**:
  - Sebelumnya `MailApp.sendEmail` hanya mengirim subjek `Re: ...` tanpa header RFC 2822 `In-Reply-To`/`References`, sehingga Gmail memisahkan email pembaruan/penyelesaian menjadi percakapan terpisah.
  - Kini `handleSendEmail` di `gas/webhook.js` (Main Backend) dan `gas/Code.js` (Standalone Webhook) mendukung parameter `replyToThread`, `replyThreadKey` (kode unik `RTR-...`), dan `replyBaseSubject`: mencari utas asli via `GmailApp.search` (memprioritaskan utas awal non-`Re:`), lalu mengirim balasan langsung ke utas tersebut memakai `targetMsg.replyAll(...)` sambil menjaga seluruh daftar penerima `to` & `cc` tetap tercantum.
  - Dilengkapi fallback otomatis yang aman ke `MailApp.sendEmail` bila utas belum ditemukan atau izin `GmailApp` (`https://mail.google.com/`) belum disetujui (mengembalikan flag `gmailAuthRequired` + helper top-level `authorizeGmailThreading()` & endpoint diagnosa `checkGmailThreadingAuth`), sehingga pengiriman email tidak pernah gagal.
  - `sendReturNotificationEmail` & `ReturBarangTab.tsx` meneruskan metadata threading untuk event `update`/`complete`/`resend` dan menampilkan notifikasi status balasan utas yang jujur.

---

## v2.54.0 — 3 Desember 2026
**Modul**: Export Tagihan JNE Finance (PDF & Excel + Pilih Periode) + Audit UI/UX Keseragaman Tab, Anti-Tabrakan Bottom Bar, Tipografi Mobile & Animasi 60fps + Fix Tombol `+ Chat Baru` Ganda (`src/services/jneBillingExport.ts`, `src/components/JneRekapView.tsx`, `src/components/LiveChat/LiveChatWorkspace.tsx`, `src/components/common/MobileExpandingTabs.tsx`, `src/components/common/MobileLiquidBottomDock.tsx`, `src/index.css`, `src/components/inventory/RackCapacityMobileView.tsx`, `src/components/penerimaan/QcPengerjaanWorkspace.tsx`, `src/components/PesananSaya/DistribusiStoreTab.tsx`, `src/components/MutasiLogView.tsx`, `src/components/Pengiriman/PengirimanStoreTab.tsx`, `src/components/hr/RosterShiftView.tsx`, `src/components/PengirimanView.tsx`, `src/components/PenerimaanBarangView.tsx`, `src/components/PeminjamanView.tsx`, `src/components/PenerimaanProduksiView.tsx`, `src/components/AgendaView.tsx`, `src/components/PerbaikanView.tsx`, `.agents/skills/wms-responsive-desktop-mobile/SKILL.md`, `.agents/skills/wms-live-chat-guardrails/SKILL.md`, `.agents/skills/wms-jne-rekap-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Fitur Baru — Export Tagihan JNE Resmi untuk Finance (`src/services/jneBillingExport.ts` & `JneRekapView.tsx`, 0 Byte Extra Egress)**:
  - Menambahkan tombol **`Export Tagihan`** & modal pengajuan tagihan Finance di `Rekap Tagihan JNE` (`JNEmember` & `JNECorporated`) dengan pemilih **Periode Tanggal Pengiriman** (preset cepat `Bulan Ini`, `Bulan Lalu`, `14 Hari`, `7 Hari`, `Semua Tanggal` + custom `Dari Tanggal` s/d `Sampai Tanggal`), cakupan data (`Semua Resi di Periode` vs `Ikuti Filter Tabel Aktif`), opsi `Hanya Belum Ada Tagihan` (Corporate), No. Dokumen, Catatan Finance, live preview ringkasan tagihan, dan peringatan bila ada resi yang deskripsinya masih kosong.
  - **Format PDF Tagihan (`.pdf`, Landscape A4 via `jsPDF` + `autoTable`)**: Layout korporat formal bebas slop AI dengan kop `CHOCOCHIPS`, kotak metadata & ringkasan tagihan ber-border, tabel full-border ber-header `#1E293B` berulang tiap halaman, `No. Resi` monospace, nominal Rupiah rata kanan, baris `TOTAL TAGIHAN`, blok tanda tangan 3 kolom Finance (`Diajukan Oleh`, `Diperiksa Oleh`, `Disetujui Oleh`) anti-terpotong halaman, serta footer `Halaman X dari Y`.
  - **Format Excel Tagihan (`.xlsx` via `ExcelJS`)**: Full border sel (`#CBD5E1` / `#1E293B`), format akuntansi Rupiah (`"Rp "#,##0`), proteksi format teks `'@'` pada kolom `No. Resi` (nol depan aman), rumus `=SUM(...)` aktif pada total & kotak ringkasan, frozen header row, setup cetak Landscape A4, serta blok tanda tangan Finance.
- **Perbaikan Tombol `+ Chat Baru` Ganda (`LiveChatWorkspace.tsx`)**:
  - Menghapus tombol melayang `+ Chat Baru` duplikat di kanan bawah daftar chat agar hanya tersisa 1 tombol `+ Chat Baru` bersih di header kiri Live Chat.
- **Audit & Perbaikan Anti-Tabrakan Bottom Bar Lintas Aplikasi (Mobile `< 1024px`)**:
  - Memindahkan 4 tombol aksi cepat permanen (`Relokasi`, `Putaway`, `Saran Rak`, `Pilih Rak`) di `RackCapacityMobileView.tsx` dari bar `fixed bottom` yang bertabrakan dengan `MobileLiquidBottomDock` menjadi baris aksi inline 4-kolom rapi di dalam Hero Card atas.
  - Menaikkan posisi seluruh bar seleksi/aksi kondisional (`RackCapacityMobileView`, `QcPengerjaanWorkspace`, `DistribusiStoreTab`, `MutasiLogView`, `PengirimanStoreTab`, `RosterShiftView`) ke `bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-5 z-[45]` agar selalu melayang aman di atas Bottom Dock.
- **Keseragaman Desain Tab, Tipografi Mobile Anti-Overlap & Animasi Ringan 60fps**:
  - Menyeragamkan seluruh bar tab modul (`JneRekapView`, `PenerimaanProduksiView`, `PengirimanView`, `PenerimaanBarangView`, `PeminjamanView`, `DistribusiStoreTab`, `AgendaView`, `PerbaikanView`) ke komponen tunggal **`MobileExpandingTabs`**.
  - Memperbaiki ukuran font tab mobile (`11px` + `leading-none` + `truncate max-w-[126px]` pada tab & `max-w-[78px]` pada Bottom Dock) agar tetap proporsional dan bebas overlap bahkan pada font `JetBrains Mono` / skala `large`, serta mengubah badge tab non-aktif menjadi inline di dalam tombol agar tidak terpotong `overflow-x-auto`.
  - Menghapus penyebab animasi berat & patah-patah di `MobileExpandingTabs`, `MobileLiquidBottomDock`, dan `src/index.css` (menghapus forced reflow `void el.offsetWidth`, 3D `rotateY` flip, remount ikon via `key`, `blur(22px) saturate(180%)`, dan pergeseran `translate3d(0, 12px, 0)` pada `.wms-page-enter`) diganti transisi compositor-only ringan `120–180ms`.

---

## v2.53.0 — 3 Desember 2026
**Modul**: Penerimaan Produksi (Lokal CMT & Kargo) — Share Bot WA Fonnte / Copas & Email Otomatis GAS + Lampiran Excel (`src/services/produksiShareService.ts`, `src/components/penerimaan/ProduksiShareModal.tsx`, `src/components/PenerimaanProduksiView.tsx`, `src/components/penerimaan/ProduksiSpreadsheetView.tsx`, `src/utils/excelProduksiExporter.ts`, `gas/Code.js`)
- **WA Bot Fonnte + Setup Kontak/Grup Default & Copas (`ProduksiShareModal.tsx`, `produksiShareService.ts`)**:
  - Mendukung pengiriman otomatis melalui Bot WhatsApp Fonnte ke No. HP maupun ID Grup (`...@g.us`), pemilihan cepat tujuan default/preset tersimpan per kategori (**Lokal CMT** vs **Kargo**), input tujuan manual tambahan, serta tombol **`Salin Teks (Copas)`** 1-klik dan `Buka wa.me` bila ingin mengirim manual.
  - Menyediakan tab **Setup Default** (`wms_system_docs` `produksi_share_settings_v1` + SWR 60s + `localStorage` fallback) untuk mengelola daftar preset No. HP / Grup WA beserta penerima & CC email default masing-masing kategori.
- **Email Otomatis via GAS (`MailApp`) + Tabel Spreadsheet & Lampiran `.xlsx` (`gas/Code.js`, `excelProduksiExporter.ts`)**:
  - Memperbarui `handleSendEmail` pada `gas/Code.js` (deploy Main Backend versi 944) agar mendukung parameter `bcc` dan array `attachments` base64 (`.xlsx`) selain `to`, `cc`, `subject`, `htmlBody`, dan `fromName`.
  - Format email menggunakan bahasa operasional Indonesia baku (bebas AI slop), menampilkan **tabel format spreadsheet lengkap langsung di badan email** (`No`, `Kode & Produk`, `UP`, `Warna`, `Size`, kolom tanggal/SJ kedatangan, `Total`, serta kolom `Retur`/`Net` bila CMT memiliki retur), sekaligus melampirkan file Excel modern (`.xlsx`) dengan opsi `includeImages: false` bawaan agar ukuran lampiran ringan dan cepat terkirim.
- **Akses Merata Lintas Tampilan (`PenerimaanProduksiView.tsx` & `ProduksiSpreadsheetView.tsx`)**:
  - Terpasang di tombol **`Bagikan Data`** toolbar Desktop, `Utilitas Produksi`, `Menu Spreadsheet`, aksi per kartu/SJ, dan Action Sheet per blok kode di Spreadsheet View (baik untuk `Lokal CMT` maupun `Kargo`).

---

## v2.52.1 — 3 Desember 2026
**Modul**: Pesanan Saya — Impor Pesanan Online Auto-Selesai (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Auto-Masuk Tab `Selesai` Saat Paket Sudah Terkirim dari Status/Resi pada Impor Pesanan**:
  - Memperluas `normalizeShopeeStatus` & `normalizeTikTokStatus` beserta deteksi kolom pengiriman nyata pada `parseShopeeWorkbook` (`Status Pengiriman`/`Status Resi`/`Waktu Pesanan Selesai` non-negasi + ber-resi, tanpa menganggap `Waktu Pengiriman Diatur` sebagai terkirim) dan `parseTikTokWorkbook` (`Shipped Time`/`Delivered Time` ber-digit tanggal valid + ber-resi, aman dari sel tab kosong `"\t"`), serta promosi status saat penggabungan pesanan multi-item.
  - Memperbaiki deteksi mode audit pada `parseShopeeWorkbook` (`sawNonPerluDikirimAuditStatus` kini mencakup `sedang_dikirim`) agar impor ekspor tab `Sedang Dikirim` tidak memicu alarm palsu `Perlu Dicek`.
  - Menambahkan pencocokan silang `buildCachedHandedOverResiSet()` (`0` byte Supabase egress dari cache `pengiriman_paket_handover` di `localStorage`) ke `ShopeeTab.tsx`, `TikTokTab.tsx`, & `OnlineMarketplaceTab.tsx`: baik pesanan baru, pesanan aktif (`new`/`preorder`/`processing`/`ready_pickup`/`pending`/`check`), maupun pesanan yang hilang dari ekspor `Perlu Dikirim` yang resinya sudah tercatat diserahkan kurir otomatis masuk langsung ke tab **`Selesai` (`handed_over`)** tanpa menumpuk di `Siap Diproses` atau `Perlu Dicek`.

---

## v2.52.0 — 3 Desember 2026
**Modul**: Pusat Resolusi — Pengembalian Dana & Pengiriman Gagal (RTS) + Pesanan Website Impor Alamat Terpisah & Auto-Move Ber-Resi (`src/services/onlineReturnsService.ts`, `src/components/PusatResolusi/OnlineReturns/`, `src/components/PusatResolusi/PusatResolusiView.tsx`, `src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `tools/sql/online_returns_and_failed_delivery.sql`)
- **Modul Baru: Pengembalian Dana & Pengiriman Gagal (RTS) (`Pusat Resolusi -> Pengembalian Dana / Pengiriman Gagal`)**:
  - **Parser Multi-Sumber & Impor ZIP/XLS/XLSX Shopee (`onlineReturnsService.ts`, `OnlineReturnImportPreviewModal.tsx`)**: Mengekstrak langsung file arsip Shopee (`.zip` berisi `Order.return_refund.*.xls` & `Order.cancelled.*.xlsx`) atau upload satuan, memisahkan pengembalian dana (`refund`) dan pengiriman gagal (`failed_delivery`), membuang pembatalan belum bayar/belum dikirim, menjaga angka negatif (`RP -350`), membersihkan newline tersembunyi, dan menangani kolom duplikat `Provinsi`/`Kode Pos`.
  - **Komparasi Pesanan Asli & Alert Tindakan Otomatis**: Mencocokkan kasus dengan `online_orders` via query tertarget `fetchOnlineOrdersByOrderNos` untuk mendeteksi pengembalian parsial (mis. pesan 5 pcs kembali 1 pcs), mismatch SKU, status *Sudah Terkirim ke Penjual namun belum diterima fisik di gudang*, dan tenggat banding mendesak (`analyzeCaseAlerts`).
  - **Alur Kerja Admin & QC Tanpa Info Lokasi (`OnlineReturnsTab.tsx`, `OnlineReturnQcModal.tsx`, `OnlineReturnDetailAndEmailModal.tsx`)**: Tabel 10-kolom selaras tema Pesanan (tanpa kolom Lokasi), Scan/Tandai Diterima Fisik, Modal Unboxing QC (`ProductItem.k` Master Produk lookup, Salah SKU, Bukan Produk Kita, kondisi fisik reject/defect, foto GDrive, link video unboxing, rekomendasi tindak lanjut), serta kirim Laporan Email HTML via GAS (`MailApp`). Dilengkapi DDL `tools/sql/online_returns_and_failed_delivery.sql` untuk Supabase B (fallback aman `wms_system_docs` Supabase A).
- **Pesanan Website — Impor Alamat Terpisah (`order-shipping.xls`) & Auto-Move Pesanan Ber-Resi (`onlineFulfilmentService.ts`, `OnlineMarketplaceTab.tsx`)**:
  - Menambahkan parser alamat terpisah Website (`parseWebsiteAddressArrayBuffer`, `mergeWebsiteAddressesIntoParsedOrders`, `enrichWebsiteOrdersWithAddresses`) yang mendukung multi-file upload bersamaan maupun menu **`Impor File Alamat Website`**, sehingga `OnlineLabelA6PrintArea` mencetak alamat jalan & no. HP lengkap tanpa tertimpa saat re-import file order.
  - Memperbaiki pesanan Website/WooCommerce ber-resi yang sebelumnya tertahan di `Sedang Diproses`: `shouldAutoReadyPickupWithResi(marketplace, serviceTier)` dan auto-sweep `loadAll` kini otomatis memindahkannya ke **`Menunggu Pickup/Drop`**.
- **Guardrails & Memori Permanen**: Menambahkan `.agents/skills/wms-pengembalian-gagal-kirim-guardrails/SKILL.md` serta memperbarui `wms-online-fulfilment-guardrails`, `wms-supabase-egress-guardrails`, dan `WMS_FEATURE_REGISTRY.md`.

---

## v2.51.0 — 2 Desember 2026
**Modul**: Pusat Resolusi — Retur Barang (Audit Ukuran Modal Pengaturan, Link Spreadsheet & Export CSV, + Tabel/Kartu Seragam `Pesanan Saya`) (`src/components/PusatResolusi/PusatResolusiView.tsx`, `src/components/PusatResolusi/ReturBarangTab.tsx`, `src/components/PusatResolusi/ReturOrderViews.tsx`, `src/services/returBarangService.ts`, `.agents/skills/wms-table-card-split-views/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Audit Tampilan & Ukuran Modal `Pengaturan Email, Spreadsheet & Pusat Resolusi` (+ Seluruh Modal Retur)**:
  - Mengatasi bug terpotong di atas/bawah viewport pada modal Pengaturan (`isSettingsModalOpen`) dan seluruh modal aksi (SJ DealPOS, Invoice Return, Resi, Biaya/Bukti, Batal, Detail) dengan pola `max-w-2xl max-h-[90vh] flex flex-col overflow-hidden` (header & footer fixed + isi modal `overflow-y-auto` tersusun rapi dalam 5 seksi).
  - Menyeragamkan aksen CTA primer & tab ke palet indigo/slate `Pesanan Saya`, serta menghilangkan tombol duplikat `Pengaturan Email` & `Refresh` pada bar atas saat berada di sub-tab Rekap.
- **Klarifikasi Penyimpanan Cloud + Link Google Spreadsheet Opsional & Export CSV (`returBarangService.ts` & `ReturBarangTab.tsx`)**:
  - Menampilkan kotak penjelasan transparan di modal Pengaturan bahwa tiket Retur Barang disimpan langsung di database cloud WMS (`public.retur_barang` Supabase + cache IndexedDB), lampiran foto ke Google Drive, dan Google Apps Script khusus untuk pengiriman email Gmail `MailApp`.
  - Menambahkan field **`spreadsheet_url`** (`Link Google Spreadsheet Rekap / Referensi`) di pengaturan Pusat Resolusi (`wms_system_docs`) dengan tombol uji **`Buka`**, tombol pintas **`Buka Sheet`** di toolbar utama bila tautan diisi, serta menu **`Export Data CSV`** di utilitas (`⋯`) `ResponsiveMenuPopover`.
- **Desain Ulang Tab & Tabel/Kartu Retur Barang Seragam `Pesanan Saya` (`PusatResolusiView.tsx` & `ReturOrderViews.tsx`)**:
  - Meng-upgrade tab modul `PusatResolusiView.tsx` menjadi **`MobileExpandingTabs`** (`variant="pill"`, keep-alive) dan melepas `overflow-auto` bersarang agar `<StickyTableScrollContainer>` menempel mulus hanya pada header `<thead>`.
  - Menghadirkan **`ReturOrderViews.tsx`** + **`ReturActionSheetModal`**: Toolbar seragam (`RekapToolbar`-style dengan 5 stage pill `Baru`/`Diproses`/`Selesai`/`Dibatalkan`/`Semua`, Filter 4 dimensi, & Batch Action bar), Toggle 2-Mode **`Tabel | Kartu`**, Tabel Desktop proporsional **12-kolom `lg:table-fixed`** per-item `rowSpan` (`StickyTableScrollContainer`), Daftar Compact Mobile (`md:hidden`) bebas scroll horizontal, tampilan Kartu single-elevation, serta `Sumber & Rak` 0-egress (`getMemoryStokFisikCache()`).

---

## v2.50.9 — 2 Desember 2026
**Modul**: Produksi — Audit Hitung Ulang (Perbaikan False-Positive Batch Susulan + Fallback Varian Cloud + Pemulihan Auto-Gabung) (`src/components/penerimaan/AuditHitungUlangTab.tsx`, `src/components/penerimaan/MultiBatchAuditScannerModal.tsx`, `src/services/settings.ts`, `.agents/skills/wms-data-evaluation-double-check/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Perbaikan False-Positive `Batch Susulan` & Sinkronisasi Filter `Belum`/`Klop` (`AuditHitungUlangTab.tsx` & `MultiBatchAuditScannerModal.tsx`)**:
  - Mengatasi akar masalah skema di mana tabel `penerimaan_produksi` Supabase tidak memiliki kolom `recount_qty`, sehingga sebelumnya seluruh 97 kode yang sudah dihitung ulang (`+37.393 pcs`) dianggap baris belum diaudit (`has_pending_batch = true`) dan ikut tampil di tab **Belum (8)** sementara tab **Klop (97)** kosong.
  - Kini deteksi batch susulan, Workspace (`activeVariants`), `MultiBatchAuditScannerModal`, dan `handleBulkAutoMergePendingGroups` membaca `auditRec.total_asli` serta `auditRec.variants` (dengan normalisasi `ALL SIZE`/`DEFAULT`/`-`) sebagai sumber kebenaran ketika `recount_qty` tingkat baris tidak tersedia, sekaligus menyelaraskan `has_diff` & metrik KPI dengan target `qty_nota`.
  - Menggunakan `mergeRecountAuditMaps` berbasis timestamp saat sinkronisasi antrean cloud agar hasil hitung yang lebih baru tidak pernah tertimpa urutan key, serta membersihkan catatan sistem `Auto-gabung batch susulan...` saat membuka Workspace agar audit manual lanjutan tidak ikut terlabeli otomatis.
- **Detektor & Pemulihan Aman 1-Klik Hasil Audit yang Sempat Tertimpa Auto-Gabung (`saveRecountAuditMapBatch`)**:
  - Menanamkan detektor **0-egress** `falseAutoMergeWarnings` + banner **"Pulihkan (N)"** (lengkap dengan rincian per kode & konfirmasi admin sebelum menulis ke Supabase) untuk mengembalikan hasil hitung ulang asli dari `history` bagi **39 kode** yang sebelumnya sempat tertimpa angka `Auto-Gabung` (`35` kode qty tetap seperti `D1058`, `TAYLOR PANTS`, `5656`, `63496`, `MERLIN TOP` + `4` kode qty bertambah `63507`, `D1050`, `37945-5`, `77302-5`), sambil mengecualikan kode yang sudah diaudit ulang manual setelahnya (`8783`).

---

## v2.50.8 — 2 Desember 2026
**Modul**: Rekap Tagihan JNE (Perbaikan Hitungan `Perlu Isi Deskripsi`) & Pesanan Saya (Lazy Visited-Tab Keep-Alive Anti-Reload) (`src/components/JneRekapView.tsx`, `src/components/PesananSaya/PesananSayaView.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/WebsiteTab.tsx`, `src/components/PesananSaya/WooCommerceTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `.agents/skills/wms-jne-rekap-guardrails/SKILL.md`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Perbaikan Double-Counting `Perlu Isi Deskripsi` & Persentase `Deskripsi Lengkap` di Rekap Tagihan JNE (`JneRekapView.tsx`)**:
  - Memperbaiki bug di `categoryCounts` di mana baris berdeskripsi kosong (`cat === 'EMPTY'`) sebelumnya bertambah 2 kali (`counts[cat]++` lalu `if (cat === 'EMPTY') counts.EMPTY++`), sehingga pada `JNEmember` (`2` resi kosong) tampil `4` dan pada `JNECorporated` (`1` resi kosong) tampil `2`. Kini terhitung akurat `2` dan `1` sesuai isi tabel.
  - Memperbaiki tampilan persentase kartu **Deskripsi Lengkap** agar tidak lagi membulatkan `1512/1514` (`99.86%`) atau `2761/2762` menjadi **`100% sudah terisi`** selama masih ada baris kosong (`categoryCounts.EMPTY > 0` dibatasi maksimal `99%`).
- **Lazy Visited-Tab Keep-Alive di `PesananSayaView.tsx` (Hentikan Reload Berulang Saat Pindah Tab Kanal)**:
  - Mengganti rendering kondisional destruktif `{activeTab === ... && <Tab />}` menjadi **Lazy Visited-Tab Keep-Alive** (`mountedTabs`) serta me-memoize daftar `tabs` (`useMemo`): tab yang belum dibuka tetap tidak ter-mount (0 query Supabase), sedangkan tab yang sudah pernah dikunjungi (`Store`, `Shopee`, `Website`, `IG Live`, `TikTok & Tokopedia`, `WooCommerce`) tetap dipertahankan di DOM tersembunyi (`hidden print:hidden`) sehingga pindah antar tab berlangsung instan tanpa memuat ulang daftar maupun menarik ulang stok rak Supabase.
  - Menambahkan prop `isTabActive` pada `ShopeeTab`, `TikTokTab`, `WebsiteTab`, `WooCommerceTab`, dan `OnlineMarketplaceTab` untuk menjeda interval hitung mundur SLA 1-detik saat tab sedang tersembunyi.

---

## v2.50.7 — 2 Desember 2026
**Modul**: Pengecekan SJ & Picking Massal — Pilihan Cetak Selektif + Pengecualian SJ Penerimaan (`src/components/PesananSaya/DistribusiPickingModal.tsx`, `src/components/PesananSaya/DistribusiStoreTab.tsx`, `.agents/skills/wms-print-receipt-documents/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Cetak Salah Satu atau Subset SJ di Modal Picking Massal (`DistribusiPickingModal.tsx`)**:
  - Menambahkan state & panel **`Pilih SJ yang Akan Dicetak`** di tab **Cetak Kertas** saat membuka `> 1` SJ Pengiriman (dilengkapi checkbox per SJ serta tombol cepat `Pilih Semua` & `Hanya SJ Aktif`).
  - Menambahkan tombol sekunder **`Cetak SJ Ini Saja (<no_sj>)`** untuk langsung mencetak SJ yang sedang dipratinjau secara satuan, di samping tombol utama **`Cetak X SJ Terpilih (A4)`** / **`Cetak Semua X Surat Jalan Picking (A4)`** dengan tetap mempertahankan QR `#OUT [invoice_picking]` lokal dan pembukaan popup sinkron sebelum `await`.
- **Pengecualian Total SJ Penerimaan dari Alur Picking & Cetak SJ (`DistribusiStoreTab.tsx` & `DistribusiPickingModal.tsx`)**:
  - Menyaring keluar SJ bertipe **`Penerimaan`** (`tipe_import === 'Penerimaan'` atau tujuan `Warehouse`/`Gudang`/`Pusat`) dari tombol `Picking` massal maupun satuan di **Antrean Draft**, **Banner SJ Aktif**, **Toolbar Riwayat** (Desktop & Mobile), **Kartu/Baris Riwayat**, dan **Bottom Action Sheet Mobile** (pada kartu mobile Riwayat tipe Penerimaan, slot tombol tetap rapi 3-kolom dengan tombol `CSV`).
  - Menambahkan garda lapis kedua `isPenerimaanDraft` di `DistribusiPickingModal.tsx` agar SJ Penerimaan otomatis dikecualikan dari `printableGroups` dan menampilkan keterangan informatif bila ada SJ Penerimaan yang ikut terbawa.

---

## v2.50.6 — 2 Desember 2026
**Modul**: UI Liquid Glass Tabs — Floating Glass Dock + Sliding Pill + Draggable 3D Lens (`src/index.css`, `src/components/common/MobileLiquidBottomDock.tsx`, `src/components/common/MobileExpandingTabs.tsx`, `src/components/Sidebar.tsx`, `src/App.tsx`, `src/components/PesananSaya/PesananSayaView.tsx`, `src/components/InventoryView.tsx`, `src/components/hr/HrRekapView.tsx`, `src/components/hr/PresensiView.tsx`, `src/components/hr/LemburCutiView.tsx`, `.agents/skills/wms-responsive-desktop-mobile/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Floating Liquid Glass Mobile Bottom Dock (`MobileLiquidBottomDock.tsx` + `Sidebar.tsx`, `< 1024px`)**:
  - Merancang ulang navigasi bawah mobile menjadi **kapsul kaca buram melayang (`rounded-full`, `backdrop-blur`, specular rim light)** berisi 4 tab cepat dengan **3D Sliding Liquid Glass Lens** yang melebar mulus pada tab aktif (`[Ikon] Label`) dan bisa **digeser langsung dengan jempol (drag-to-scrub)** melintasi ikon, lengkap dengan **detached circular Liquid Glass Orb** di kanan untuk tombol **Semua Menu** (ber-badge notifikasi di tepi orb).
  - Menambahkan micro-interaction kelas premium: **3D glass perspective flip** saat berpindah tab, **tactile directional landing nudge** halus pada kapsul saat tab mendarat, serta **icon landing micro-spring** (otomatis nonaktif pada `prefers-reduced-motion`).
- **Liquid Glass Sliding Pill + Mobile Expanding Tabs (`MobileExpandingTabs.tsx`)**:
  - Meng-upgrade komponen tab reusable menjadi **frosted glass track** dengan **GPU sliding pill (`translate3d`)** ber-`ResizeObserver`, **live text colour switching** saat digeser, dan **drag-to-scrub** dari pill aktif (tanpa mengganggu scroll horizontal jari).
  - Diterapkan seragam ke **Pesanan Saya** (dengan warna kanal per marketplace), **Inventory**, **HR Rekap & Gaji**, **Presensi**, dan **Lembur & Cuti** (Mobile `< 640px` expanding icon-to-label; Desktop `>= 640px` full-label web dengan sliding pill mulus).

---

## v2.50.5 — 2 Desember 2026
**Modul**: UI Mobile Expanding Tabs + Audit & Perbaikan Realtime Web Push Background PWA (`src/components/Sidebar.tsx`, `src/components/common/MobileExpandingTabs.tsx`, `src/components/PesananSaya/PesananSayaView.tsx`, `src/components/InventoryView.tsx`, `api/push.js`, `public/pwa-extras.js`, `docs/sql/push_notifications_ready.sql`, `.agents/skills/wms-responsive-desktop-mobile/SKILL.md`, `.agents/skills/wms-live-chat-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **UI Expanding Tabs Mobile dengan Animasi Ringan & Smooth**:
  - Merombak **Mobile Bottom Navigation Bar (`Sidebar.tsx`, `< 1024px`)** menjadi **Expanding Native Tab Bar**: tab non-aktif tampil ringkas sebagai ikon (`>= 46px` hitbox + badge sudut), sementara tab aktif melebar halus (`flex-1 -> flex-[1.85]` + CSS Grid `0fr -> 1fr`, `300ms cubic-bezier(0.22, 1, 0.36, 1)`, `motion-reduce:transition-none`) menampilkan ikon & label penuh dalam kapsul modern. Slot ke-5 (`Menu`) otomatis menampilkan `shortLabel` halaman aktif bila berasal dari App Launcher.
  - Membuat komponen reusable `src/components/common/MobileExpandingTabs.tsx` dan menerapkan pola expanding tab mobile (`< 640px`) pada tab channel `PesananSayaView.tsx` & tab modul `InventoryView.tsx` (tampilan Desktop `>= 640px` tetap full-label web standar).
- **Audit & Perbaikan 5 Bug Kritis Notifikasi Background PWA**:
  - **Fix Anti-Revoke iOS Safari & Chrome Android (`public/pwa-extras.js`)**: Event `push` kini selalu memenuhi kontrak `userVisibleOnly: true` (saat tab sedang fokus/mute tampil notifikasi `silent` singkat `1,2 dtk`, tidak lagi di-drop diam-diam yang membuat Apple APNs mencabut `PushSubscription` permanen setelah 3x drop).
  - **Fix Auto-Close 10 Detik di Background (`public/pwa-extras.js`)**: Notifikasi background (layar terkunci / PWA ditutup) kini tetap bertahan di notification shade HP (`autoCloseMs: 0`) hingga dibuka/digeser pengguna layaknya WhatsApp.
  - **Fix Handler & Kolom `api/push.js` + Trigger SQL (`docs/sql/push_notifications_ready.sql`)**: Menambahkan dukungan Web Push instan untuk **`picking_list`** (Tugas Picking Baru -> Admin & Picker), **`recount_active_queue`** (Hitung Ulang Fisik -> Admin), **`izin_pulang_awal`**, memperbaiki nama kolom HR (`lembur.deskripsi`, `perijinan_cuti.tgl_mulai`/`tgl_selesai`/`alasan`), serta menambahkan filter anti-spam WH-to-WH pada grup `[MS & Alter]`.
  - *Catatan Service Worker*: Perubahan `public/pwa-extras.js` aktif aman secara zero-reload saat pengguna berpindah menu.

---

## v2.50.4 — 1 Desember 2026
**Modul**: HR — Opsi Lembur Jam Istirahat (Approval Atasan) + Kunci Tutup Buku Periode Gaji Published & Guardrail Backdate (`src/utils/hrValidationUtils.ts`, `src/utils/hrPayrollUtils.ts`, `src/components/hr/LemburCutiView.tsx`, `src/components/hr/HrApprovalView.tsx`, `src/services/supabase.ts`, `.agents/skills/wms-hr-integrity-guardrails/SKILL.md`, `GEMINI.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Mode Khusus "Lembur Jam Istirahat (Masuk Persetujuan Atasan)" (`[LEMBUR ISTIRAHAT]`, 0 Migrasi SQL)**:
  - Menambahkan opsi eksplisit **Lembur Jam Istirahat** pada form pengajuan lembur karyawan (`LemburCutiView.tsx`) lengkap dengan tombol pintas 1-klik saat input berada di dalam jam kerja shift (`canUseBreakOvertimeMode`), serta toggle di modal Edit Admin (`HrApprovalView.tsx`).
  - Membolehkan lembur di dalam jam kerja shift **HANYA** jika ditandai `[LEMBUR ISTIRAHAT]`, berdurasi **maksimal 1 jam (`<= 60` menit)**, dan **sepenuhnya berada di dalam jendela shift** (contoh sah: `12:00–13:00` pada Shift 1 `08:00–17:00`). Lembur > 1 jam atau menyeberang awal/akhir shift (seperti `06:00–09:00`, `12:00–14:00`, atau `07:30–08:30`) tetap **ditolak keras (`INVALID_BREAK_OVERTIME`)**.
  - Menandai kartu antrean Approval Admin dengan badge indigo **`Lembur Jam Istirahat (Perlu Cek Atasan)`** serta mengecualikan rekaman `[LEMBUR ISTIRAHAT]` yang sah & disetujui dari false-alarm `LEMBUR_OVERLAP_WORK` di `calculateMonthlyPayroll` (`hrPayrollUtils.ts`).
- **Kunci Tutup Buku Periode Gaji Published (`PUBLISHED_PAYROLL_LOCKED`) & Backdate Guardrail**:
  - Memanfaatkan `fetchPublishedPayslipIndex()` (`hr_published_payslips_index` ~500B, SWR-cached) untuk mengunci pengajuan baru, edit, ACC, pembatalan, reset, dan hapus Lembur maupun Cuti pada periode yang Slip Gajinya sudah di-Publish per NIK hingga HR membatalkan publish periode di **Rekap & Gaji**.
  - Menambahkan batas mundur tanggal (`BACKDATE_LIMIT_EXCEEDED` menolak pengajuan mandiri lembur `> 31 hari` ke belakang; `BACKDATE_WARNING` menampilkan peringatan kuning `Pengajuan Susulan (H+N)` untuk tanggal `> 3 hari` ke belakang).
- **Upgrade Skill & Memori Permanen**: Memperbarui `.agents/skills/wms-hr-integrity-guardrails/SKILL.md`, `GEMINI.md` (§1B), dan `WMS_FEATURE_REGISTRY.md`.

---

## v2.50.3 — 1 Desember 2026
**Modul**: HR — Validasi Preventif Lembur & Cuti + Skill Permanen Integritas HR (`src/utils/hrValidationUtils.ts`, `src/components/hr/LemburCutiView.tsx`, `src/components/hr/HrApprovalView.tsx`, `src/components/hr/HrRekapView.tsx`, `src/utils/hrPayrollUtils.ts`, `src/services/supabase.ts`, `.agents/skills/wms-hr-integrity-guardrails/SKILL.md`, `GEMINI.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Validasi Preventif Ganda (UI 0-Byte Egress + Service Layer + Approval Admin) via `src/utils/hrValidationUtils.ts`**:
  - **Tolak Lembur Duplikat & Beririsan Jam (`OVERLAP_EXISTING_LEMBUR`)**: Menolak pengajuan/edit/approval lembur bila karyawan sudah memiliki lembur aktif (`Diajukan`/`Disetujui`) pada tanggal sama dengan jam identik atau beririsan (2 sesi terpisah non-irisan seperti sebelum & sesudah shift tetap sah).
  - **Tolak Lembur Menabrak Jam Kerja Shift (`OVERLAP_WORK_SHIFT`)**: Menolak lembur yang beririsan sedikit pun dengan jam kerja shift aktual dari `roster_shift`/`master_shift` (contoh: Shift 1 `08:00–17:00` menolak input lembur `06:00–09:00` disertai saran jam sah sebelum `08:00` atau mulai `17:00`; hari `OFF`/`Libur` tetap diperbolehkan).
  - **Tolak Lembur di Hari Cuti/Izin/Sakit Aktif (`CONFLICT_ACTIVE_CUTI`) & Durasi Tidak Wajar (`INVALID_LEMBUR_DURATION`)**: Menolak lembur di tanggal Cuti/Izin/Sakit aktif maupun durasi `<= 0` atau `> 12 jam` (mencegah salah input jam terbalik).
  - **Tolak Cuti Tanggal Terbalik, Cuti Ganda/Beririsan, & Konflik Lembur Aktif (`validateCutiSubmission`)**: Menutup celah `tgl_selesai < tgl_mulai`, cuti dobel, dan cuti pada tanggal yang sudah memiliki lembur aktif.
  - **Auto-Sinkronisasi Mutlak `total_lembur = Math.round(durasi_jam × rate_lembur)`**: Menutup bug lama di modal Edit `HrApprovalView` dan `updateLemburRecord` yang sebelumnya tidak ikut memperbarui `total_lembur` saat durasi diubah (akar masalah kasus Sasi Novita `Rp 120.000` untuk 3 jam).
  - **Peringatan Cerdas Presensi & Perluasan Audit Payroll**: Menampilkan alert kuning non-blocking pada form & kartu Approval bila belum ada presensi atau jam lembur melewati tap absen aktual, serta menambahkan detektor historis `LEMBUR_OVERLAP_WORK` & `LEMBUR_ON_CUTI` di `hrPayrollUtils.ts` (0 byte egress tambahan).
- **Skill Permanen Baru untuk Semua Agen**: Menanamkan `.agents/skills/wms-hr-integrity-guardrails/SKILL.md` dan mendaftarkannya di `GEMINI.md` (§1B) & `WMS_FEATURE_REGISTRY.md`.

---

## v2.50.2 — 1 Desember 2026
**Modul**: HR & Penggajian + Guardrail Evaluasi Data Lintas Agen (`src/utils/hrPayrollUtils.ts`, `src/utils/kpiCalculator.ts`, `src/services/supabase.ts`, `src/components/hr/HrRekapView.tsx`, `.agents/skills/wms-data-evaluation-double-check/SKILL.md`, `GEMINI.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Detektor Evaluasi & Double-Check Data Otomatis di Kalkulasi Gaji (0 Byte Egress Tambahan)**:
  - Menambahkan `PayrollAuditWarning` (`auditWarnings`) di `calculateMonthlyPayroll` yang secara otomatis mengaudit silang 5 tabel HR (`karyawan`, `presensi`, `roster_shift`, `perijinan_cuti`, `lembur`) dari data yang sudah termuat di memori untuk mendeteksi: (1) **`CUTI_CONFLICT`** — pengajuan Cuti/Izin/Sakit berstatus `Disetujui` yang tertimpa input `presensi` `Hadir` (termasuk membedakan input manual `08:00–17:00` vs tap WMS asli, mis. kasus Sasi Novita `2–5 Nov` & Navi Ilyah `29–30 Okt`); (2) **`LEMBUR_DUPLICATE`** & **`LEMBUR_NOMINAL_MISMATCH`** — duplikat lembur `Disetujui` pada tanggal & jam sama atau nominal `total_lembur` tidak cocok dengan `durasi_jam × rate`; (3) **`PRESENSI_TIME_MISMATCH`** — kolom `jam_masuk` berbeda `>= 2` menit dari timestamp asli `Presensi Masuk via WMS (HH:mm:ss)` di `catatan`, atau selisih `jam_pulang - jam_masuk < 5` menit; (4) **`MISSING_JOIN_DATE`** — `tgl_bergabung` kosong dengan `>= 3` hari kosong berurutan sebelum tap pertama.
  - Menambahkan banner ringkasan **Evaluasi & Double-Check Data** + badge **`N Cek`** di `HrRekapView.tsx` (Desktop & Mobile), panel detail temuan di modal **Slip Gaji** lengkap dengan tombol pemulihan aman 1-klik khusus Admin (**`Pulihkan ke Cuti/Izin/Sakit`** via `handleResolveCutiConflict`, **`Pulihkan HH:mm`** via `handleRecoverPresensiJamMasuk`, & pintasan **`Cek Tab Lembur`**), serta peringatan merah di form edit absensi jika Admin mengubah status `Cuti/Izin/Sakit` menjadi `Hadir`.
- **Perbaikan Bug Toleransi Keterlambatan `<= 15` Menit & Anti-Overwrite Tap Masuk Ganda**:
  - Memperbaiki bug di `extractOrComputeLateMinutes` (`hrPayrollUtils.ts`) dan `kpiCalculator.ts` yang sebelumnya tetap menghitung keterlambatan `1–15` menit apabila kolom `presensi.status` lama berlabel `Terlambat` (sehingga karyawan telat 1 menit pada Shift 2 tidak lagi dianggap terlambat).
  - Menambahkan proteksi di `submitPresensiRecord` (`src/services/supabase.ts`) agar tap masuk WMS ulang pada hari yang sama tidak lagi menimpa `jam_masuk` & `catatan` tap pagi pertama.
- **Penanaman Skill Permanen Evaluasi & Double-Check untuk Semua Agen Coding**:
  - Membuat `.agents/skills/wms-data-evaluation-double-check/SKILL.md` dan mendaftarkannya secara wajib di `GEMINI.md` (§1B) & `WMS_FEATURE_REGISTRY.md` agar seluruh agen (AI Studio & Antigravity) wajib memverifikasi hasil kalkulasi langsung ke data Supabase aktual lintas tabel & seluruh populasi (bukan sampel tunggal atau asumsi kode statis) serta memisahkan perbaikan kode dari mutasi data produksi.

---

## v2.50.1 — 1 Desember 2026
**Modul**: HR & Penggajian — Potongan Tidak Masuk Kerja Prorate Tetap 26 Hari (`src/utils/hrPayrollUtils.ts`, `src/components/hr/HrRekapView.tsx`, `src/components/hr/PresensiView.tsx`, `src/services/wmsAiExtendedTools.ts`, `src/services/wmsAiKnowledgeBase.ts`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Rumus Prorate Tetap 26 Hari (`PAYROLL_PRORATE_DIVISOR_DAYS = 26`)**:
  - Mengubah pembagi potongan tidak masuk kerja (Tidak Hadir Tanpa Absen & Cuti/Izin/Sakit Unpaid) di `calculateMonthlyPayroll` agar selalu menggunakan pembagi tetap **26 hari** dengan rumus **`Math.round((Jumlah Hari Tidak Masuk / 26) × Gaji Pokok)`** (mis. tidak masuk 2 hari = `2/26 × Gaji Pokok`), tanpa lagi terdistorsi oleh jumlah hari kerja yang sudah dievaluasi di tengah periode atau variasi 24–27 hari kalender.
  - Mempertahankan prorata khusus karyawan baru masuk tengah periode (`isProrataKaryawanBaru`) secara terpisah (`pembagiProrataJoin`) agar tidak memengaruhi perhitungan Pra-Join.
  - Memperbarui label dropdown formula, header & rincian potongan Slip Gaji (baik di `HrRekapView`, tab `Slip Gaji` & cetak `PresensiView`, maupun Excel `.xlsx` payroll), serta menyelaraskan default potongan terlambat (`Rp 5.000/hari`) dan knowledge base Asisten AI WMS.

---

## v2.50.0 — 1 Desember 2026
**Modul**: Inventory — Filter & Export Lokasi Spesifik (0 Byte Egress) + Denah Blueprint 2D Auto-Sync 3D (`src/utils/locationFilterUtils.ts`, `src/components/inventory/inventoryModel.ts`, `src/components/InventoryView.tsx`, `src/components/InventoryLokasiExportModal.tsx`, `src/components/inventory/Warehouse2DFloorplanEditor.tsx`, `src/components/inventory/Warehouse3DVisualTab.tsx`, `src/components/inventory/RackCapacityDashboard.tsx`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Tahap 1 — Filter & Export Stok Spesifik Lokasi / Rentang / Multi-Blok (0 Byte Supabase Egress)**:
  - Membuat utilitas parser lokasi `src/utils/locationFilterUtils.ts` yang mendukung rentang (`A001-005`, `A001-A010`), blok tunggal maupun gabungan (`C`, `B`, `B, C`, `B dan C`), kode spesifik, serta `buildSafeLocationFileSlug` untuk penamaan berkas CSV yang rapi.
  - Memperbarui `filterAreaRows` di `inventoryModel.ts` agar saat filter lokasi/blok aktif, `qty` fisik, daftar `locations`, dan KPI hanya menghitung stok yang benar-benar berada di lokasi hasil filter, serta menambahkan `buildLocationDetailCsv()` untuk ekspor rincian 1 baris per `(LOKASI_RAK + SKU)`.
  - Menambahkan bilah **Filter Lokasi & Blok** inline di Desktop + **Slide-Up Bottom Sheet** native di Mobile pada `InventoryView.tsx`, tombol **CSV Per Rak**, serta handoff 1-klik lokasi terpilih ke `InventoryLokasiExportModal.tsx` (dilengkapi input cepat rentang/blok & chip multi-blok di dalam modal).
- **Tahap 2 — Denah Blueprint 2D Interaktif -> Auto-Sync 3D + Watermark Gate (~150B Egress)**:
  - Meningkatkan `Warehouse2DFloorplanEditor.tsx` menjadi denah arsitektural bergaya blueprint: mode **`Pantau Denah`** (aman untuk inspeksi & geser tampilan) vs **`Atur Tata Letak`** (editor lengkap: tambah/geser/putar/duplikat/kunci **Rak, Koli, Area/Zona, Walkway, Meja QC, Peti/Packing, Dinding, Pintu, Tangga**), kartu rak berkode + `%` + progress bar tersemat + penanda `OVER`, pencarian kode rak/rentang, legenda status interaktif (`Over`, `Hampir Penuh`, `Normal`, `Sangat Sedikit`), kontrol zoom mengambang (`+`/`-`/`Fit`), **Minimap interaktif**, serta **Slide-Up Bottom Sheet** inspeksi rak khusus Mobile.
  - Memperbarui `Warehouse3DVisualTab.tsx` dengan builder mesh 3D prosedural untuk `walkway`, `qc_desk`, dan `packing_area` agar setiap perubahan di Denah 2D langsung tampil di Visual 3D, menambahkan **Watermark Gate `updated_at` (~150B)** pada `wms_system_docs` (`warehouse_3d_layout_v1`) dengan sinkronisasi lintas perangkat yang akurat (0 byte selama mengedit, simpan ke server hanya via tombol eksplisit), serta tombol pintas **`Denah 2D`** di samping `[Grid | Tabel]` pada `RackCapacityDashboard.tsx`.

---

## v2.49.0 — 1 Desember 2026
**Modul**: Optimasi Supabase PostgREST Egress Tahap A + Tahap B (`src/services/supabase.ts`, `onlineFulfilmentService.ts`, `gasManualShipment.ts`, `returBarangService.ts`, `igLiveService.ts`, `PickingTasksView.tsx`, `ReturBarangTab.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `ManualShipmentTab.tsx`, `IGLiveTab.tsx`, `DashboardView.tsx`, `MutasiLogView.tsx`, `PeminjamanView.tsx`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Tahap A — Strict On-Demand Live Rack Locations (`stok_real_fisik`, Nol Looping & Nol Tarik Full Katalog)**:
  - Menambahkan opsi `{ forceRefresh?: boolean }` pada `fetchStockForSkus` (`src/services/supabase.ts`), `fetchLiveWarehouseAndStoreAvailability` (`onlineFulfilmentService.ts`), dan `fetchManualLiveAvailability` (`gasManualShipment.ts`) agar bypass short-cache 15 detik hanya terjadi pada pemicu eksplisit pengguna.
  - **`PickingTasksView.tsx`**: Menghapus `useEffect` auto-fetch pada `activeItems` (saat operator melakukan scan/edit qty) dan menggantinya menjadi penarikan **1x on-demand** `{ forceRefresh: true }` khusus SKU tugas terkait saat operator klik **Mulai Picking** (`handleSelectSJ`), **Kirim Tugas Picking ke WA** (`handleSendPickingWa`), **Cetak SJ Picking** (`handlePrintSPS`), serta tombol **Segarkan Lokasi Rak**.
  - **Pesanan Saya (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `ManualShipmentTab`, `IGLiveTab`) & `ReturBarangTab`**: Membatasi penarikan lokasi rak otomatis hanya **1x saat daftar awal dimuat** (`hasFetchedInitialStockRef`), meniadakan auto-refetch lokasi rak pasca impor, serah terima, simpan setup, maupun `onCommitted`, dan hanya menarik **1x `{ forceRefresh: true }`** khusus SKU target saat klik **Refresh**, **Proses Batch / Ceklis**, **Cetak SJ Picking A4**, atau **Kirim WA Picking**.
  - **Penutupan Fallback Full Scan**: Menutup panggilan fallback full-table `master_produk(50000)` dan `stok_real_fisik` di `DashboardView.tsx`, `MutasiLogView.tsx`, `ManualShipmentTab.tsx`, dan `PeminjamanView.tsx` dengan memprioritaskan `getMemoryStokFisikCache()`, IndexedDB `inventory_stocks`, serta `syncSmartLowEgressCache()`.
- **Tahap B — Seragam IndexedDB + Watermark Gate ~150B + Incremental `updated_at` Delta Sync Seluruh Pesanan Saya & Resolusi**:
  - **`onlineFulfilmentService.ts` (`online_orders`)**: Menambahkan jalur incremental delta `updated_at=gte.<watermark>&order=updated_at.asc&limit=500`, pembatasan fetch arsip 200 baris, dan preservasi server `watermark` / `count` / `archiveCounts` pada `persistOrdersBatch` & `patchOnlineOrderFields`.
  - **`gasManualShipment.ts` (`manual_shipment`)**: Menambahkan snapshot **IndexedDB (`wms_manual_shipments_v2`) + Watermark Gate + Incremental `updated_at` Delta Sync** serta *soft invalidation* (`invalidateManualShipmentsCache(fullReset = false)`).
  - **`returBarangService.ts` (`retur_barang`)**: Menghapus full scan unconditional `manual_shipment?select=*` (hanya fallback terarah `no_pesanan=like.RTR-*&limit=200`), menambahkan SWR 60s + **IndexedDB (`wms_retur_orders_v1`)** + Watermark Gate + incremental delta + `invalidateReturOrdersCache()`, dan menyambungkan `forceRefresh` di `ReturBarangTab.tsx`.
  - **`igLiveService.ts` & `IGLiveTab.tsx` (`ig_live_orders`)**: Menambahkan SWR 60s + **IndexedDB (`wms_ig_live_orders_v1`)** + Watermark Gate + incremental delta (`limit=1000`), opsi `{ skipSupabaseSync: true }` pada `saveStoredIgLiveOrders`, dan sinkronisasi **diff-only** saat fetch GAS maupun update status cetak agar tidak lagi mengirim full-table double-POST ke Supabase.

---

## v2.48.4 — 30 November 2026
**Modul**: Optimasi Darurat Supabase PostgREST Egress & Kebijakan Zero-Tolerance Egress (`ManualShipmentTab.tsx`, `App.tsx`, `src/services/supabase.ts`, `src/services/gasManualShipment.ts`, `src/services/pickingSync.ts`, `IGLiveTab.tsx`, `InventoryView.tsx`, `PickingTasksView.tsx`, `GEMINI.md`, `SUPABASE_EGRESS_GUARDRAILS.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`)
- **Memutus Infinite PostgREST Loop Penyebab Lonjakan 3.836 GB/Hari (99.7% PostgREST)**:
  - Menemukan dan menutup loop tanpa henti sejak `v2.45.0` antara `ManualShipmentTab.tsx` (`useEffect([orders, productCatalog])` -> `fetchManualLiveAvailability` / `fetchStockForSkus`) -> event `wms_sku_locations_patched` -> `App.tsx` (`handleSkuPatched` yang sebelumnya selalu membuat referensi array `productDatabase` baru walau data rak identik).
  - Menambahkan perbandingan diff `lokasi` + `locList` di `App.tsx` (`handleSkuPatched`) dan `src/services/supabase.ts` (`fetchStockForSkus`) sehingga event & mutasi state/IndexedDB hanya berjalan ketika rak/qty benar-benar berubah, disertai **short-TTL cache 15 detik** & **in-flight deduplication** pada `fetchStockForSkus`.
- **Pembatasan Scope Order Aktif & Penghapusan Fetch Ganda**:
  - Memisahkan `productCatalog` ke `useRef` + signature memoized khusus pesanan aktif pada `ManualShipmentTab.tsx` dan `IGLiveTab.tsx`, serta menyaring `fetchManualLiveAvailability` & `fetchManualPickingProgress` (`gasManualShipment.ts`) agar mengecualikan pesanan berstatus `dikirim`, `selesai`, dan `batal`.
  - Menghapus pemanggilan ganda `enrichOrdersWithLocations` di dalam `loadOrders()` dan men-debounce listener realtime `manual_shipment` (1.5 detik, dilewati saat tab tersembunyi).
- **Redaman Kebocoran Sekunder (`pickingSync`, `InventoryView`, `PickingTasksView`)**:
  - Menambahkan debounce burst 1.5 detik + cooldown 20 detik per invoice + skip background tab pada `src/services/pickingSync.ts` agar scan WA `#OUT` multi-baris tidak membanjiri query `picking_list` & `log_produk`.
  - Menambahkan once-guard `hasAutoHealedDealposRef` pada efek auto-heal `dealpos_channels` di `InventoryView.tsx` agar tidak pernah memicu full-sync `master_produk` berulang kali, serta melonggarkan fallback poll SJ aktif di `PickingTasksView.tsx` dari 15 detik menjadi 45 detik (Realtime Broadcast & `postgres_changes` tetap instan).
- **Pencatatan Permanen Mandat Zero-Tolerance Egress (Lintas Semua Agen)**:
  - Menanamkan insiden **3,836 GB/hari** beserta prinsip **Purpose-Driven & Zero-Waste Query** dan larangan mutlak anti-loop/anti-fetch-arsip/anti-burst ke seluruh berkas aturan permanen (`GEMINI.md` §2, `SUPABASE_EGRESS_GUARDRAILS.md` Rules 10–12 + Audit Tahap 3, `.agents/skills/wms-supabase-egress-guardrails/SKILL.md`, dan `docs/memory/WMS_FEATURE_REGISTRY.md`).

---

## v2.48.3 — 30 November 2026
**Modul**: UI/UX Desktop & Mobile Native Menyeluruh (`ResponsiveMenuPopover.tsx`, `RekapToolbar.tsx`, `ManualShipmentTab.tsx`, `RekapOrderViews.tsx`, `Sidebar.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `JneRekapView.tsx`, `PeminjamanView.tsx`, `AgendaView.tsx`, `.agents/skills/wms-responsive-desktop-mobile/SKILL.md`)
- **Komponen Portal Anti-Terpotong `ResponsiveMenuPopover.tsx` (Mobile Bottom Sheet + Desktop Viewport-Clamped Popover)**:
  - Mengganti pola dropdown raw `absolute right-0 w-56/w-60` yang sebelumnya terpotong keluar tepi kiri layar HP pada 7 modul (`RekapToolbar`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `IGLiveTab`, `JneRekapView`, `AgendaView`) dengan `ResponsiveMenuPopover` berbasis `createPortal`.
  - Di **HP Seluler (`< 640px`)** tampil sebagai **Native Slide-Up Bottom Sheet** berjarak sentuh lega (`min-h-[46px]`) + `safe-area-inset-bottom`, sedangkan di **Desktop (`>= 640px`)** terhitung dinamis via `getBoundingClientRect()` dengan clamp horizontal `12px` dan auto-flip vertikal.
  - Membatasi lebar popover `Tambah Barang` pada `PeminjamanView.tsx` agar aman di layar sempit (`w-[min(calc(100vw-2.5rem),20rem)]`).
- **Native Mobile Filter Bottom Sheet & Keseimbangan Header Toolbar**:
  - Memisahkan filter `RekapToolbar.tsx` menjadi panel inline khusus Desktop (`hidden sm:block`) dan **Slide-Up Filter Bottom Sheet** khusus Mobile (`sm:hidden` via portal) lengkap dengan pill grup ekspedisi, dropdown 2 kolom, rentang tanggal, serta bar aksi sticky `Reset` & `Tampilkan N Pesanan`.
  - Menyeimbangkan baris tombol aksi header pada mobile (`w-full sm:w-auto flex items-center justify-between sm:justify-end`) sehingga tombol `[Tabel | Kartu]` menempel rapi di sisi kanan, serta menyembunyikan subjudul instruksional panjang 3 baris / petunjuk `Ctrl+V` di layar HP agar daftar pesanan langsung tampil lega.
- **Anti-Terpotong Sub-Tab, Bottom Navigation & Kebersihan Kartu Mobile**:
  - Menata 3 sub-tab `ManualShipmentTab.tsx` menjadi `grid grid-cols-3 sm:inline-flex` dengan label ringkas mobile (`Form`/`Edit`, `Alterasi`, `Rekap`) agar tidak lagi terpotong `Rek...`.
  - Memperpendek `shortLabel` menu `Loading Dock` di `Sidebar.tsx` menjadi `'Loading'` agar bilah navigasi bawah HP tidak terpotong `Loading Do...`.
  - Merapikan label rak kosong di `RekapOrderViews.tsx` dari `Rak - (Belum Ada Rak/Habis) [0]` menjadi badge bersih `Belum Ada Rak` dan memperbesar area sentuh checkbox kartu mobile.

---

## v2.48.2 — 30 November 2026
**Modul**: Pesanan Saya — Alamat Multi-Kolom Website & Deduplikasi Alamat Label A6 (`src/services/onlineFulfilmentService.ts`, `OnlineLabelA6PrintArea.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Dukungan Penggabungan Kolom Alamat Lengkap Ekspor Website (`parseWebsiteMatrix`)**:
  - Memperluas `parseWebsiteMatrix` agar membaca dan menggabungkan seluruh kolom alamat yang tersedia di file ekspor Website (`Address 1` / `Shipping Address` / `Alamat`, `Address 2`, `Subdistrict`/`Kelurahan`, `District`/`Kecamatan`, `City`/`Kota`, `Province`/`Provinsi`, `Postal Code`/`Kode Pos`, serta `Note`), sekaligus mengecualikan `IP Address` / `Email Address` agar tidak pernah terbaca sebagai alamat pengiriman.
- **Deduplikasi Alamat Label A6 (`formatLabelAddress`)**:
  - Memperbaiki render alamat di `OnlineLabelA6PrintArea.tsx` agar `city` dan `province` tidak digandakan ketika `shipping_address` sudah memuat kota/provinsi tersebut (seperti `Kab. Kubu Raya, Kab. Kubu Raya` pada Website atau `Kota Pontianak, Kalimantan Barat` ganda pada WooCommerce).

---

## v2.48.1 — 30 November 2026
**Modul**: Pesanan Saya — Perbaikan Label Sumber Kanal di Label Paket A6 (`OnlineLabelA6PrintArea.tsx`, `OnlineMarketplaceTab.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `.agents/skills/wms-print-receipt-documents/SKILL.md`)
- **Perbaikan Badge & Pengirim `WOOCOMMERCE` / `WEBSITE` yang Sempat Tercetak `SHOPEE`**:
  - Memperbaiki fungsi `getSourceDisplayLabel` di `OnlineLabelA6PrintArea.tsx` yang sebelumnya hanya mencocokkan nilai persis `order.order_source === 'woocommerce'` / `'website'` sementara nilai asli di database adalah `'woocommerce_export'` / `'website_export'`, sehingga jatuh ke fallback `'SHOPEE'`.
  - Memprioritaskan pengecekan `'tokopedia'`, lalu `order.marketplace` (ditambah prop fallback eksplisit `marketplace` dari `OnlineMarketplaceTab`, `ShopeeTab`, dan `TikTokTab`) serta pencocokan substring `order_source`, sehingga badge header dan bagian **`DARI / PENGIRIM`** akurat menampilkan `CHOCOCHIPS — WOOCOMMERCE`, `CHOCOCHIPS — WEBSITE`, `CHOCOCHIPS — TIKTOK`, `CHOCOCHIPS — TOKOPEDIA`, atau `CHOCOCHIPS — SHOPEE`.

---

## v2.48.0 — 30 November 2026
**Modul**: Pesanan Saya — Cetak Label Pengiriman Paket Thermal A6 Semua Marketplace (`OnlineLabelA6PrintArea.tsx`, `OnlineReprintBatchModal.tsx`, `OnlineProcessBatchModal.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `src/index.css`, `.agents/skills/wms-print-receipt-documents/SKILL.md`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Modul Cetak Label Pengiriman Paket Thermal A6 (`100mm x 150mm`) untuk Semua Marketplace**:
  - Membangun komponen terpadu `OnlineLabelA6PrintArea.tsx` (`#online-label-a6-print-area`) dengan `@page { size: 100mm 150mm; margin: 0mm; }` dan struktur 4 zona standar WMS (logo + `#daily_seq_no` + badge sumber `SHOPEE`/`TIKTOK`/`TOKOPEDIA`/`WEBSITE`/`WOOCOMMERCE` + ekspedisi; data Penerima, Pengirim, & QR Code lokal `QRCode.toDataURL(tracking_no || order_no)`; banner dokumentasi unboxing; serta tabel item resolusi Master Produk `lookupProductBySku` lengkap dengan tag `[HADIAH]` / `[KEMASAN]` & total pcs).
  - Mengintegrasikan tombol cetak Label A6 ke **Shopee** (`ShopeeTab.tsx`), **TikTok & Tokopedia** (`TikTokTab.tsx`), serta **Website & WooCommerce** (`OnlineMarketplaceTab.tsx`) dari seluruh titik kerja:
    - Tab **`Siap Diproses`** (`Label A6 (N)` sesuai pesanan terpilih/tersaring),
    - Tab **`Sedang Diproses`** & **`Menunggu Pickup/Drop`** (`Cetak Label A6` per pilihan batch via `OnlineReprintBatchModal` mode `'label_a6'` + `Label A6 (N)` dari checkbox pesanan),
    - Step 1 **`OnlineProcessBatchModal`** (tombol outline `Label A6` sebelum/bersamaan pembuatan Tugas Picking),
    - **Menu Utilitas** (`Cetak Label A6 (Pilih Batch)` & `Cetak Label A6 (Dipilih / Tab Ini)`),
    - **Modal Detail Pesanan** (tombol `Label A6`) dan **Action Sheet Mobile** (`Cetak Label Paket A6 (100×150mm)`).

---

## v2.47.0 — 29 November 2026
**Modul**: Cetak Dokumen Picking A4, Tugas Picking, Pesanan Saya & Webhook WA 24/7 (`gas/fonnte_handler.js`, `src/services/pickingSync.ts`, `src/services/supabase.ts`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `ManualShipmentTab.tsx`, `DistribusiPickingModal.tsx`, `FulfillmentRefillModal.tsx`, `PeminjamanView.tsx`, `PickingTasksView.tsx`, `ReturBarangTab.tsx`, `.agents/skills/wms-print-receipt-documents/SKILL.md`, `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`)
- **Standarisasi Universal QR Code `#OUT [invoice_picking]` (Standar Shopee) di Seluruh SJ Picking A4**:
  - Menambahkan helper `ensurePickingInvoiceForSjSupabase` di `src/services/supabase.ts` agar setiap cetak SJ Picking A4 otomatis mengikat/memakai ulang `invoice_picking` (`WA...`) yang identik dengan baris `picking_list` di Tugas Picking tanpa membuat duplikat atau mereset progres.
  - Menyatukan seluruh cetak SJ Picking A4 — **Refill / SJ Pengiriman** (`DistribusiPickingModal`, `FulfillmentRefillModal`), **SPS Peminjaman** (`PeminjamanView`), **Cetak SJ Universal di Tugas Picking** (kini tersedia untuk seluruh kartu tugas aktif `!isDone`, bukan hanya `SPS`), **Manual Shipment Satuan/Massal** (`ManualShipmentTab`), dan **Retur Barang** (`ReturBarangTab`) — memakai QR Code lokal (`QRCode.toDataURL`) berformat `#OUT [invoice_picking]` standar Shopee dan menghapus 100% sisa ketergantungan `api.qrserver.com`.
- **Sinkronisasi Otomatis 24/7 Scan WA `#OUT [invoice_picking]` -> Tugas Picking `SELESAI`**:
  - Menambahkan `syncWaOutToPickingList` di `gas/fonnte_handler.js` (berjalan 24/7 server-side walau browser WMS tertutup) serta menyelaraskan fallback realtime idempotent di `src/services/pickingSync.ts`.
  - Saat operator scan QR `#OUT WA...` dan mengirim via WhatsApp, sistem otomatis mencocokkan `invoice_picking`, menjumlahkan `qty_picked`, merangkum lokasi rak aktual ke `lokasi`, mencatat `picker_name`, dan memindahkan Tugas Picking ke **`SELESAI`** (termasuk bila item kurang/sebagian agar tetap dapat diklik **`Lanjutkan Sisa`**).
- **Cetak Lokasi Stok Store Fallback di SJ Picking A4 & Lembar Ceklis Admin A4**:
  - Ketika stok gudang kosong atau kurang dari permintaan (`warehouseTotalQty < qty`) sementara stok toko tersedia, info `Store: BTS [1], CPJ [2], ...` kini otomatis ikut tercetak di bawah kolom Lokasi pada **SJ Picking A4** DAN **Lembar Ceklis Admin A4** di seluruh kanal Pesanan Saya (**Shopee**, **TikTok**, **Website/WooCommerce**, **IG Live**, dan **Manual Shipment**).

---

## v2.46.6 — 29 November 2026
**Modul**: Pesanan Saya & Pusat Resolusi — Viewport-Sticky Table Header (`StickyTableScrollContainer.tsx`, `src/index.css`, `DesktopWorkspaceTabBar.tsx`, `App.tsx`, `ManualShipmentTab.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveTab.tsx`, `DistribusiStoreTab.tsx`, `ReturBarangTab.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`)
- **Perbaikan Sticky Header: HANYA Header Tabel yang Menempel (Bagian Atas Ikut Ter-Scroll Lega)**:
  - Menghapus pembatasan kotak scroll sempit (`maxHeight = viewportH - docTop`) pada `<StickyTableScrollContainer>` yang sebelumnya membuat seluruh bagian atas (judul, tab status, kolom pencarian, dan bar `Pilih Semua`) tampak ikut *sticky* dan menyisakan ruang sempit untuk baris tabel.
  - Mengubah `<StickyTableScrollContainer>` menjadi mode **Viewport Sticky** sejati (dan mengganti `overflow-hidden` menjadi `overflow-x-clip` pada seluruh kartu tabel utama): saat halaman di-scroll ke bawah, seluruh toolbar/filter atas ikut naik keluar layar sehingga **90%+ tinggi layar** lega untuk daftar pesanan, dan **HANYA header tabel (`<thead>`)** yang menempel tepat di bawah bar navigasi atas (`--wms-sticky-top` terukur otomatis dari `[data-wms-sticky-topbar="true"]`), dilengkapi fallback translasi `thead` sinkron saat layar sempit memerlukan scroll horizontal.

---

## v2.46.5 — 29 November 2026
**Modul**: Pesanan Saya — Header Manual Shipment & IG Live + Penyeragaman Tabel Website (`RekapOrderViews.tsx`, `IGLiveOrderViews.tsx`, `OnlineMarketplaceTab.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`)
- **Perapian Header Tabel Manual Shipment & IG Live Selaras Marketplace**:
  - Menghapus `truncate` pada seluruh label `<th>` di `RekapOrderViews.tsx` dan `IGLiveOrderViews.tsx` serta menyamakan tipografi header (`text-[10px] font-extrabold uppercase tracking-wider leading-tight`) agar judul kolom seperti `No. Pesanan & Store`, `Opsi Pengiriman`, `Status & Dokumen`, dan `Nama Cust` membungkus rapi 2 baris tanpa terpotong elipsis (`...`).
  - Mempertegas garis pemisah antar kolom (`border-slate-200 dark:border-slate-700`), memperhalus ikon sort (`w-2.5 h-2.5 shrink-0 opacity-45`), menyeimbangkan proporsi lebar kolom hingga tepat `100%`, serta memberi ruang kanan `pl-2 pr-3` pada header `Aksi` (termasuk di Shopee, TikTok, dan Website) agar tidak menempel dengan scrollbar vertikal.
- **Perbaikan Anomali Struktur Kolom Website & WooCommerce (`OnlineMarketplaceTab.tsx`)**:
  - Menyatukan kolom `No` dan `No. Pesanan` yang sebelumnya terpisah menjadi 2 kolom (12 kolom aktif / 11 kolom arsip) menjadi **1 kolom sticky-kiri `No` terpadu (`w-[13%]`/`w-[13.5%]`)** yang 100% seragam dengan tabel **Shopee** dan **TikTok** (11 kolom aktif / 10 kolom arsip), menghapus nomor baris palsu `#{orderIdx + 1}` saat pesanan belum memiliki `#No. Urut Harian`, serta menambahkan `line-clamp-3` pada status di tab `Selesai`.

---

## v2.46.4 — 29 November 2026
**Modul**: Pesanan Saya & Pusat Resolusi (`src/components/PesananSaya/StickyTableScrollContainer.tsx`, `src/index.css`, `PesananSayaView.tsx`, `ManualShipmentTab.tsx`, `RekapOrderViews.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `IGLiveOrderViews.tsx`, `DistribusiStoreTab.tsx`, `ReturBarangTab.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`)
- **Perbaikan Tuntas Sticky Table Header Auto-Fit Viewport & Cross-Browser (Zero Double-Scroll)**:
  - Mengatasi penyebab utama header tabel tidak menempel saat scroll: tinggi tetap `max-h-[calc(100vh-225px)]` lebih tinggi dari ruang viewport tersisa di bawah toolbar Pesanan Saya (`~340–420px`) sehingga jendela luar ikut ter-scroll membawa header keluar layar, ditambah `overflow-auto` bersarang di `ManualShipmentTab` serta ketergantungan `thead.sticky` yang konflik dengan `th.sticky left-0` di Chrome/Safari.
  - Membangun kontainer universal **`StickyTableScrollContainer`** dengan pengukuran tinggi otomatis terhadap viewport (`viewportH - docTop - bottomReserve` via `useLayoutEffect` + `ResizeObserver`), aturan CSS `.wms-sticky-table-scroll table > thead > tr > th` (`position: sticky; top: 0; z-index: 20`) dan `.wms-sticky-corner` (`left: 0; z-index: 30`), menghapus `overflow-auto` bersarang di `ManualShipmentTab`, serta menerapkannya ke seluruh tabel **Store/Manual & Alter**, **Shopee**, **TikTok & Tokopedia**, **Website & WooCommerce**, **IG Live**, **Distribusi Store**, dan **Retur Barang**.

---

## v2.46.3 — 29 November 2026
**Modul**: Pesanan Saya — Seluruh Tampilan Tabel Desktop (`ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `RekapOrderViews.tsx`, `IGLiveOrderViews.tsx`, `DistribusiStoreTab.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`)
- **Sticky Table Header Menyeluruh Selaras Tabel Stok Produk (`InventoryList.tsx`)**:
  - Menerapkan kontainer scroll terpadu `max-h-[calc(100vh-225px)] overflow-auto relative` dan `<thead className="sticky top-0 z-20 ...">` berlatar belakang solid/opaque + garis bawah inset tajam pada seluruh tabel desktop di modul **Pesanan Saya**: **Store / Manual & Alter** (`RekapOrderViews`), **Shopee** (`ShopeeTab`), **TikTok & Tokopedia** (`TikTokTab`), **Website & WooCommerce** (`OnlineMarketplaceTab`), **IG Live** (`IGLiveOrderViews`), serta 2 tabel komparasi **Distribusi Store** (`DistribusiStoreTab`).
  - Menyelaraskan hierarki z-index (`<td>` sticky kiri `z-10` < `<thead>` `z-20` < `<th>` pojok kiri atas `sticky left-0 top-0 z-30`) agar header tidak pernah tertimpa kolom kiri maupun tembus saat scroll vertikal/horizontal.

---

## v2.46.2 — 29 November 2026
**Modul**: Pesanan Saya — Fulfilment Shopee (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/ShopeeTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Perbaikan Klasifikasi Status Masa Garansi Pengembalian Shopee (`normalizeShopeeStatus`)**:
  - Memperbaiki urutan dan aturan normalisasi status Shopee agar kalimat bawaan *"Pesanan diterima, namun Pembeli masih dapat mengajukan pengembalian hingga YYYY-MM-DD."* (`isShopeeReturnWindowNotice`) tidak lagi salah masuk ke tab **`Pengembalian`**, melainkan masuk ke tab **`Selesai`** (`handed_over`).
  - Menambahkan pembacaan sinyal klaim pengembalian nyata pada `parseShopeeWorkbook` dari kolom **`Status Pembatalan/ Pengembalian`** (mengecualikan permintaan yang ditolak/dibatalkan atau pembatalan biasa) dan **`Returned quantity > 0`** (termasuk dukungan multi-item parsial), sehingga pesanan di tab `Selesai` akan otomatis berpindah ke tab **`Pengembalian`** (`returned`) ketika update data berikutnya benar-benar mengandung klaim retur.
  - Menambahkan self-heal otomatis pada `buildOnlineImportPreview` dan melakukan migrasi data Supabase B terhadap **785 pesanan Shopee** berstatus masa garansi tersebut dari `Pengembalian` -> `Selesai` (`handed_over` menjadi 1.899, `returned` menjadi 0), serta merapikan pemotongan teks `line-clamp-3` pada kolom `Waktu Update` tab `Selesai` di `ShopeeTab.tsx`.

---

## v2.46.1 — 29 November 2026
**Modul**: UI/UX Table Layout & Containment (`src/components/PesananSaya/RekapOrderViews.tsx`, `src/components/PesananSaya/IGLiveOrderViews.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`, `.agents/skills/wms-ui-ux-design-system/SKILL.md`)
- **Perbaikan Overlap Badge `Sumber & Lokasi` dan Terpotongnya Kolom `Aksi` di Tabel Desktop**:
  - Menambahkan isolasi sel ketat `[&_th]:overflow-hidden [&_td]:overflow-hidden` pada tabel `lg:table-fixed` di Manual/Alter (`RekapOrderViews.tsx`) dan IG Live (`IGLiveOrderViews.tsx`), serta mengganti `truncate max-w-[95px]` kaku menjadi pembatasan relatif kontainer (`inline-flex max-w-full min-w-0` + `truncate min-w-0`) agar pill `STORE: ...` dan `GUDANG / MKT` tidak pernah menabrak kolom `Aksi`.
  - Menyeimbangkan ulang proporsi 12 kolom (tepat `100%`) dengan memperluas kolom `Sumber & Lokasi` (`w-[10.5%]`), kolom `Aksi` (`w-[9.5%]` / `w-[9%]`), serta menyesuaikan `min-w-[980px]` agar tabel 12-kolom muat utuh di layar laptop desktop tanpa memotong tombol `Reminder`, `Terima`, maupun `⋯`.
- **Upgrade Permanen Skill Tampilan**: Menanamkan **Zero Inter-Column Bleed & Cell Containment Contract** di `.agents/skills/wms-table-card-split-views/SKILL.md` dan `.agents/skills/wms-ui-ux-design-system/SKILL.md`.

---

## v2.46.0 — 29 November 2026
**Modul**: Pesanan Saya — Manual/Alter (`src/components/PesananSaya/RekapOrderViews.tsx`) & IG Live (`src/services/igLiveService.ts`, `src/components/PesananSaya/IGLiveTab.tsx`, `src/components/PesananSaya/IGLiveOrderViews.tsx`, `src/components/PesananSaya/IgLiveProcessBatchModal.tsx`, `src/components/PesananSaya/IgLiveReprintBatchModal.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`)
- **Penyembunyian Lokasi Rak Otomatis di Tab `Selesai` & `Batal` (Manual/Alter & IG Live)**:
  - Menyelaraskan Manual Shipment/Alter (`RekapOrderViews.tsx`) dan IG Live (`IGLiveOrderViews.tsx`) dengan standar Marketplace (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`): kolom `Lokasi` otomatis disembunyikan pada tab `Selesai` dan `Batal`, serta badge lokasi rak (`📍 Rak [lokasi] [stok]`) & fallback stok toko tidak lagi ditampilkan pada pesanan yang sudah terkirim/selesai atau dibatalkan (termasuk di tab `Semua`, Card View, dan Detail Modal).
- **Penyelarasan Penuh Tampilan, Filter, Proses Batch `#Urut`, Tugas Picking & 2-Format A4 di IG Live**:
  - **5 Tab Status & 2-Mode Views (`Tabel` | `Kartu`)**: Mengadopsi 5 tab seragam (`Baru`, `Diproses`, `Selesai`, `Batal`, `Semua`), tabel desktop 12-kolom `rowSpan` per-SKU dengan sticky `#Urut` ber-aksen warna grup kurir (`INSTAN`/`SAMEDAY`/`JNE`/`LAINNYA`), Mobile Compact List tanpa scroll horizontal, dan Single-Elevation Native Cards.
  - **Filter Gaya Marketplace + Bottom Sheet Mobile**: Pill cepat grup kurir, filter kolapsibel (Status, Ekspedisi, Resi, Tanggal `#Urut`, Batch Picking, Status Cetak, Urutkan), dan Slide-Up Bottom Sheet di seluler.
  - **Kunci `#No. Urut Harian`, Proses Batch & Integrasi Tugas Picking (`IgLiveProcessBatchModal.tsx` & `igLiveService.ts`)**: Menyimpan metadata `#Urut`, `batch_id` (`IGL-YYMMDD-Bxx-...`), `picking_invoice`, dan status cetak secara persisten tanpa `ALTER TABLE` (di dalam `items[0]._igl_meta` JSONB, terlindungi saat sinkronisasi GAS), mengambil stok rak live (`stok_real_fisik`) dan progres picking live (`picking_list`) hanya untuk SKU/batch aktif (minimal egress), serta membuat tugas picking resmi di **App Tugas Picking** (`createPickingSuratJalanSupabase`).
  - **2 Format Cetak A4 + Multi-Batch Reprint + Label Thermal A6**: Menyediakan **Format A4 #1 (`Lembar Ceklis Admin IG Live`)** urut `#1..#N`, **Format A4 #2 Opsional (`SJ Picking List IG Live ber-QR #OUT [invoice_picking]`)** urut prioritas rak gudang (P1 -> P2 -> P3), modal cetak ulang multi-batch (`IgLiveReprintBatchModal.tsx`), serta **Label Thermal A6 (`100mm x 150mm`)** dengan badge `#Urut`.

---

## v2.45.2 — 29 November 2026
**Modul**: Live Chat (`src/components/LiveChat/LiveChatWorkspace.tsx`, `.agents/skills/wms-live-chat-guardrails/SKILL.md`)
- **Tombol `+ Chat Baru` & Modal "Mulai Chat Baru" Bergaya WhatsApp**:
  - Menambahkan tombol utama **`+ Chat Baru`** di header panel kiri Live Chat (serta tombol melayang **`+ Chat Baru`** di pojok kanan bawah daftar percakapan) untuk seluruh pengguna (Admin, Warehouse, CS, Store, Staff) agar dapat memulai obrolan 1-on-1 baru dalam 1 klik tanpa harus berpindah ke tab `Rekan`.
  - Menambahkan modal **"Mulai Chat Baru"** (`isNewChatModalOpen`) dengan kolom pencarian instan rekan kerja/CS/Store (`text-base sm:text-xs` bebas auto-zoom iOS), indikator status Online real-time, serta pintasan **`Buat Ruang Diskusi Grup Baru`** di baris teratas khusus Admin/Superadmin.

---

## v2.45.1 — 29 November 2026
**Modul**: Pesanan Saya — Rekap Manual Shipment & Alter (`src/components/PesananSaya/RekapOrderViews.tsx`)
- **Indikator Visual Eksplisit Sumber Fulfilment (`GUDANG / MKT` vs `STORE`) Tanpa Perlu Menerjemahkan**:
  - Mengubah header Kolom 11 menjadi **`Sumber & Lokasi`** dan menampilkan label eksplisit 2-baris pada setiap baris SKU:
    - **Item Fulfil Gudang/Marketplace**: Badge biru **`📦 GUDANG / MKT`** di baris atas + **`📍 Rak [Lokasi] [Stok]`** di baris bawah.
    - **Item Fulfil Store**: Badge ungu **`🏬 STORE: [Nama Toko]`** di baris atas + status/tombol **`Diterima WH ✓`** / **`Klik Terima WH`** di baris bawah.
  - Menambahkan badge ringkasan sumber pesanan di Kolom 2 (`No. Pesanan & Store`): **`Fulfil Gudang/MKT (N)`** (biru), **`Fulfil Store (N)`** (ungu), atau **`Split: X MKT + Y Store`** (kuning/amber) untuk pesanan campuran.

---

## v2.45.0 — 29 November 2026
**Modul**: Pesanan Saya — Rekap Manual Shipment & Alter (`src/types.ts`, `src/services/gasManualShipment.ts`, `src/components/PesananSaya/RekapToolbar.tsx`, `src/components/PesananSaya/RekapOrderViews.tsx`, `src/components/PesananSaya/ManualShipmentTab.tsx`, `src/components/PesananSaya/ManualProcessBatchModal.tsx`, `src/components/PesananSaya/ManualReprintBatchModal.tsx`, `src/data/initialStoreFaq.ts`, `.agents/skills/wms-table-card-split-views/SKILL.md`)
- **Penyelarasan Penuh Tabel 12-Kolom, Filter & Alur Kerja Manual Shipment dengan Marketplace Fulfilment**:
  - **Tabel Desktop 12-Kolom `rowSpan` Per-SKU (`RekapOrderViews.tsx`)**: Mengadopsi struktur tabel Marketplace (`No & #Urut Harian` sticky kiri ber-aksen warna grup kurir | `No. Pesanan, Store & Batch` | `Opsi Pengiriman` | `Waktu & Target` | `Status, Live Picking, Resi & SJ DealPOS` | `Nama Cust` | `No HP` | `SKU & status picking item` | `Nama Produk (Master Produk), Alterasi & Sold Out` | `Qty` | `Lokasi Rak Gudang Live / Terima WH Store` | `Aksi`) dengan tetap mempertahankan seluruh fitur unik Manual Shipment (Store Pengirim & PIC, SJ DealPOS, konfirmasi Terima WH / Kirim ke Gudang role-aware, SPK Alterasi, Label A6, SJ Struk Thermal).
  - **5 Tab Status & Panel Filter Gaya Marketplace (`RekapToolbar.tsx`)**: Menyediakan 5 pill tab (`Baru`, `Diproses`, `Selesai`, `Batal`, `Semua`) dengan panel filter kolapsibel bergaya Marketplace (pill `Opsi Pengiriman`: `Semua`/`Instan`/`Same Day`/`JNE`/`Kirim Store`/`Lainnya`, filter `Store`, `Resi`, `SJ DealPOS`, `Tgl Proses`, `Batch`, `Jenis`, `Cetak`, `Stok`, `Kurir Spesifik`, `Urutkan`, dan rentang tanggal).
  - **Metode `#No. Urut Pesanan Harian (#1, #2, ...)` & Proses Batch (`ManualProcessBatchModal.tsx` & `gasManualShipment.ts`)**: Menampilkan estimasi `#No. Urut` di tab `Baru`, lalu saat Admin klik **`Proses Batch, Ceklis & Kirim Picking`** sistem mengunci `daily_seq_no` (`#1..#N`), `daily_seq_date`, dan `batch_id` (`MS-YYMMDD-Bxx-...`) di `[STORE_METADATA]`, memindahkan pesanan dari `Baru` ke `Diproses`, serta mengintegrasikan pembuatan tugas di `picking_list`.
  - **Pemisahan Item Gudang vs Store & 2 Format Dokumen A4 (`CHECKLIST_A4` & `PICKING_SJ_A4`)**:
    - **Format A4 #1 (`Lembar Ceklis Admin A4`)**: Dicetak di Langkah 1 modal Proses Batch (atau via **`Cetak Ulang Ceklis`** multi-batch di `ManualReprintBatchModal.tsx`), diurutkan berdasarkan `#Urut Pesanan (#1..#N)` dan menampilkan seluruh item pesanan (baik item Gudang/Marketplace maupun item Store beserta catatan Alterasi) untuk tim Admin/QC.
    - **Format A4 #2 Opsional (`SJ Picking List A4 ber-QR #OUT`) & 3 Metode Distribusi Picking**: Hanya memasukkan item dengan fulfillment **Gudang / Marketplace** ke tugas `picking_list`. Di Langkah 2 modal Proses Batch, Admin dapat memilih **`App Tugas Picking` (Default Paperless)**, **`Grup WA + App Tugas Picking`**, atau **`Print SJ + App Tugas Picking` (Opsional cetak fisik SJ Picking A4 ber-QR `#OUT [invoice_picking]` yang diurutkan menurut prioritas lokasi rak gudang)**.

---

## v2.44.3 — 29 November 2026
**Modul**: Fulfilment Pesanan Online Website & WooCommerce (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Pindah Status Manual (Force Move)**:
  - Menambahkan `forceMoveOnlineOrdersStatus()` di `onlineFulfilmentService.ts` untuk memindahkan pesanan (satuan atau massal) ke **`Pending`**, **`Menunggu Pickup/Drop`**, **`On Hold`**, **`Selesai`**, atau **`Batal`** dengan tetap menjaga `daily_seq_no`/`batch_id` dan mencatat audit log ke `manual_edit_logs`.
  - Menambahkan tombol **`Pindah Status`** pada bar seleksi massal di `Sedang Diproses` / `Menunggu Pickup/Drop`, footer Detail Pesanan modal, dan Action Sheet mobile.

---

## v2.44.2 — 29 November 2026
**Modul**: Pesanan Saya (`OrderActionSheet.tsx`, `initialStoreFaq.ts`) & Live Chat (`LiveChatFloatingWidget.tsx`, `LiveChatWorkspace.tsx`, `liveChatService.ts`, `.agents/skills/wms-live-chat-guardrails/SKILL.md`)
- **Label & Tujuan Obrolan Pesanan Role-Aware (`Chat Toko` vs `Chat Gudang`)**:
  - Memperbaiki label aksi di `OrderActionSheet.tsx` agar tampilan **Admin / Warehouse / CS** menampilkan **`Chat Toko / Tanya Pesanan`** (lengkap dengan nama toko pesanan pada deskripsi), sedangkan tampilan **Store** tetap menampilkan **`Chat Gudang / Tanya Pesanan`**.
  - Memperbaiki `liveChatManager.openOrderChat` di `src/services/liveChatService.ts` agar seluruh akun non-Store (`!isStoreAccountSession`) otomatis diarahkan ke akun **Store** terkait via `resolveStoreAccountForGroup` (mendukung prefix `MS`, `AL`, `ALT`, `RTR` serta alias kode toko), dan menyinkronkan panduan peran Admin di `src/data/initialStoreFaq.ts`.
- **Tombol Tutup (`×`) Langsung di Bubble Chat & Anti-Bubble Pesan Kiriman Sendiri / Notif Sistem Keluar**:
  - Menambahkan tombol **`×`** pada floating bubble Live Chat di `LiveChatFloatingWidget.tsx` (inline di sisi kanan pada Desktop, serta pojok kiri atas dengan area ketuk luas pada Mobile) agar bubble dapat ditutup tanpa membuka chat; status penutupan tersimpan per `roomId:lastMessageId` di `sessionStorage` dan otomatis muncul lagi hanya jika ada pesan baru masuk.
  - Memperbaiki `sendSystemGroupMessage`, `sendMessage`, `handleIncomingMessage`, `shouldNotifyUserForStoreOpsMessage`, serta menambahkan helper terpusat `getRoomUnreadCount` (dipakai bersama oleh `LiveChatFloatingWidget` & `LiveChatWorkspace`) agar pesan kiriman diri sendiri maupun notifikasi sistem keluar (konfirmasi pesanan, update resi, jadwal kirim, reminder) tidak menambah unread count maupun memunculkan bubble pada akun pengirim dan rekan sesama sisi Warehouse/Admin.

---

## v2.44.1 — 29 November 2026
**Modul**: Fulfilment Pesanan Online Website & WooCommerce (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Input & Ubah No. Resi Manual (Satuan & Massal)**:
  - Menambahkan `updateOnlineOrderTrackingNo()` dan `bulkUpdateOnlineOrderTrackingNos()` di `onlineFulfilmentService.ts` dengan pencatatan riwayat perubahan resi ke `manual_edit_logs`.
  - Menambahkan tombol **`Input Resi` / `Ubah`** langsung di kolom `Status & Resi` tabel, Card View, Detail Pesanan modal, Action Sheet mobile, serta menu **`Input / Ubah Resi Massal`** (tempel daftar `No. Pesanan` + `No. Resi`) di `OnlineMarketplaceTab.tsx`.
- **Pemisahan Kolom `No` & `No. Pesanan`**:
  - Memisahkan kolom `No` (sticky kiri: checkbox, `#No`, `Tgl Proses`) dan kolom `No. Pesanan` (`order_no`, `batch_id`, badge `Resi Mendesak`) menjadi 2 kolom terpisah pada tabel desktop Website & WooCommerce.
- **Default Opsi Pengiriman WooCommerce `JNE REG` + Opsi Ubah Default**:
  - Menetapkan default opsi pengiriman impor WooCommerce menjadi **`JNE REG`** (`setup.wooDefaultCourier`, dengan nilai asli CSV tetap tersimpan di `courier_raw`) dan menambahkan pengaturan **Opsi Pengiriman Default (WooCommerce)** di `OnlineFulfilmentSetupModal.tsx` agar bisa diubah kapan saja.

---

## v2.44.0 — 29 November 2026
**Modul**: Fulfilment Pesanan Online Website & WooCommerce (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx`, `src/components/PesananSaya/WebsiteTab.tsx`, `src/components/PesananSaya/WooCommerceTab.tsx`, `src/components/PesananSaya/PesananSayaView.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Parser Ekspor Website (HTML `.xls` / Excel / CSV) & WooCommerce (CSV / Excel)**:
  - Menambahkan `parseWebsiteArrayBuffer`, `parseWebsiteWorkbook`, `parseWebsiteMatrix`, dan `normalizeWebsiteCourier` dengan pembacaan tabel HTML verbatim (`extractHtmlTableMatrix`) agar nomor HP berawalan `0` (`0821...`, `0111...`) dan `Order ID` alfanumerik tetap utuh, serta penggabungan pesanan multi-item Website (identitas pesanan pada baris pertama + ringkasan keuangan `Discount`/`Shipping Charge`/`Total`/`City` pada baris terakhir).
  - Menambahkan `parseWooCommerceArrayBuffer`, `parseWooCommerceWorkbook`, `normalizeWooCourier`, dan `normalizeWooStatus` untuk ekspor CSV (UTF-8 BOM) / `.xlsx` WooCommerce, termasuk pembersihan prefix `"undefined "` pada nama kota (`cleanWooCity`), pemetaan `Shipping`/`Billing`, serta dukungan desimal Inggris (`472500.00`) di `parseIdrAmount`.
  - Menambahkan `getMarketplaceLabel()` dan `getMarketplaceBatchPrefix()` (`WEB-...` untuk Website dan `WOO-...` untuk WooCommerce).
- **UI Fulfilment Terpadu Website & WooCommerce (Jalur C — Sama dengan Shopee & TikTok)**:
  - Membangun `OnlineMarketplaceTab.tsx` yang mengadopsi penuh alur 10-tab, tabel 11-kolom desktop fluid, mode Kartu & Compact List mobile, 5 format cetak, dan Supabase B tanpa duplikasi kode, lalu menghubungkannya ke `WebsiteTab.tsx` dan `WooCommerceTab.tsx` (mengaktifkan tab `WooCommerce` di `PesananSayaView.tsx` dan menghapus status `Coming Soon`).

---

## v2.43.3 — 29 November 2026
**Modul**: Fulfilment Pesanan Online TikTok & Tokopedia (`src/components/PesananSaya/TikTokTab.tsx`)
- **Label & Filter Opsi Pengiriman Nyata (Tidak Lagi Menampilkan Badge `Lainnya`)**:
  - Mengganti badge tabel, kartu, daftar mobile, detail pesanan, cetak ringkasan, dan bar filter `Opsi Pengiriman` di `TikTokTab.tsx` agar menampilkan opsi pengiriman sebenarnya (`Instan`, `Same Day`, `JNE`, `Besok Sampai`, `Pengiriman Standar`, `Hemat`), dan `Lainnya` hanya tampil untuk ekspedisi di luar daftar tersebut.

---

## v2.43.2 — 29 November 2026
**Modul**: Fulfilment Pesanan Online TikTok & Tokopedia (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/TikTokTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Pemisahan Blok Batch, Lembar Ceklis & SJ Picking per Opsi Pengiriman TikTok**:
  - Menambahkan `getTikTokDeliveryBlockInfo()` agar `buildPlannedCourierBlocks(..., 'tiktok')`, Lembar Ceklis Admin, dan Cetak Ulang SJ Picking di `TikTokTab.tsx` memisahkan `Besok Sampai` (`TTK-...-BESOK`), `Pengiriman Standar` (`TTK-...-STANDAR`), dan `Hemat` (`TTK-...-HEMAT`) menjadi blok & halaman cetak terpisah seperti Shopee (bukan tergabung dalam 1 blok `LAINNYA`), tanpa mengubah `ShopeeTab.tsx`.

---

## v2.43.1 — 29 November 2026
**Modul**: Fulfilment Pesanan Online TikTok & Tokopedia (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/TikTokTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Sortir Sub-Layanan per Blok Ekspedisi (Khusus TikTok)**:
  - Menambahkan opsi `{ bySubService?: boolean }` pada `sortOnlineOrdersForProcessing()` (dengan `getServiceRank`: `Besok Sampai` -> `Standar` -> `Hemat` -> lainnya, lalu `courier_name`, lalu `paid_at`/`order_created_at`).
  - Diaktifkan di `TikTokTab.tsx` (tampilan & estimasi nomor urut) dan `buildPlannedCourierBlocks(..., 'tiktok')` agar urutan layar selaras dengan Lembar Ceklis & Tugas Picking tanpa mengubah perilaku `ShopeeTab.tsx`.

---

## v2.43.0 — 29 November 2026
**Modul**: Fulfilment Pesanan Online TikTok & Tokopedia Terpisah (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/PesananSayaView.tsx`, `src/components/PesananSaya/OnlineFulfilment/*`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Tab Fulfilment TikTok & Tokopedia Terpisah (Zero Regression pada Shopee)**:
  - Menambahkan `TikTokTab.tsx` yang mengadopsi penuh tampilan 10-tab, tabel 11-kolom fluid desktop, mode Kartu & Compact List mobile, serta 5 format cetak `ShopeeTab.tsx` secara terpisah tanpa menyentuh `ShopeeTab.tsx`.
  - Mengaktifkan tab **`TikTok & Tokopedia`** di `PesananSayaView.tsx` (menghapus status `Coming Soon`), lengkap dengan badge channel **`TikTok`** vs **`Tokopedia`**, filter Channel, filter ekspedisi relevan (`INSTAN`, `SAMEDAY`, `JNE`, `LAINNYA`), serta fallback tampilan `Waktu Bayar` / `Waktu Order` saat kolom batas kirim kosong.
- **Parser CSV/Excel TikTok & Tokopedia + Isolasi Multi-Marketplace**:
  - Menambahkan `parseTikTokArrayBuffer`, `parseTikTokWorkbook`, `normalizeTikTokCourier`, dan `normalizeTikTokStatus` di `onlineFulfilmentService.ts` dengan penanganan UTF-8 BOM, trailing `\t`, `Order ID` 18-digit utuh via `raw: true`, deteksi `Return/Refund` pada `Cancelation/Return Type` meski `Order Status = 'Selesai'`, serta pemetaan `Purchase Channel` ke `order_source` (`tokopedia` / `tiktok_app`).
  - Mengisolasi cache memori, in-flight promises, kunci IndexedDB, filter query `marketplace=eq.<mp>`, serta prefix batch picking (`SHP-` vs **`TTK-`**) per `marketplace`, dengan prop opsional `marketplace` / `marketplaceLabel` pada 4 modal bersama (`OnlineImportPreviewModal`, `OnlineImportHistoryModal`, `OnlineHandoverScanModal`, `OnlineProcessBatchModal`).

---

## v2.42.5 — 29 November 2026
**Modul**: Fulfilment Pesanan Online Shopee (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/ShopeeTab.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`, `docs/memory/WMS_FEATURE_REGISTRY.md`)
- **Auto-Update Perubahan Resi (Tidak Lagi Dilempar ke `Perlu Dicek`)**:
  - Ketika ekspor `Tab Perlu Dikirim` membawa resi baru yang berbeda dari sebelumnya (misalnya Instan/Same Day request pickup ulang atau ganti driver), `buildOnlineImportPreview()` langsung memperbarui `tracking_no` di tab asalnya, mencatat riwayat di `manual_edit_logs` (`getLatestResiChange()`), menampilkan badge `Resi baru (lama: ...)` di tabel/kartu/detail modal, serta memulihkan otomatis order lama yang sempat masuk `Perlu Dicek` akibat perubahan resi.
- **Instrumen Kolom Kontekstual per Fase Tab**:
  - Fase kerja gudang (`Siap Diproses`, `Pre-order`, `Sedang Diproses`, `Pending`, `On Hold`, `Perlu Dicek`) tetap memakai **11 kolom** (dengan `Batas Kirim` & `Lokasi`).
  - Fase post-gudang (`Menunggu Pickup/Drop`, `Selesai`, `Batal`, `Pengembalian`) kini memakai **10 kolom tanpa `Lokasi` & `Batas Kirim`**, diganti kolom kontekstual yang relevan (`Waktu Siap`, `Waktu Update`, `Alasan Batal`, `Info Pengembalian`) serta `colSpan={showLokasiCol ? 4 : 3}` pada baris ekspansi item. Penyesuaian selaras juga diterapkan pada filter `Batas Kirim`, Mobile Compact List, dan Card View.

---

## v2.42.4 — 29 November 2026
**Modul**: Rekap Tagihan JNE — Parser Khusus Import `JNECorporated` (`src/services/jneRekapParser.ts`, `src/components/JneRekapView.tsx`, `gas/jne_tagihan_backend.js`, `.agents/skills/wms-jne-rekap-guardrails/SKILL.md`)
- **Parser Khusus `JNECorporated` (Terisolasi Ketat dari `JNEmember`)**:
  - Memisahkan `extractCorporateRecordsFromMatrix` dari `extractMemberRecordsFromMatrix` agar seluruh logika import `JNEmember` tidak tersentuh (sekalian memperbaiki pencocokan `\bpengirim\b` di `JNEmember` agar `Deskripsi pengiriman` tidak salah terbaca sebagai pengirim).
  - Menambahkan pembacaan tabel HTML verbatim (`isHtmlTableBuffer` + `parseHtmlTableMatrices`) untuk file export portal JNE Corporate (`.xls` / `.html` 35 kolom maupun tempel HTML) sehingga resi 16 digit seperti `0191260023772206` tidak berubah menjadi notasi ilmiah `1.9126E+14` ataupun kehilangan angka `0` di depan.
  - Memetakan tepat kolom export portal JNE Corporate (`No Resi` tanpa tertabrak `Kode Kota Pengirim Booking Cnote`, `Order Id` -> `deskripsi`, `Tanggal Kiriman` -> `tanggal` dengan dukungan format `28-NOV-2026 20:02`, `Nama Penerima`, `Alamat Penerima`, `Kota Penerima` -> `alamat_tujuan`, `Service`, `Ongkir`, `Nominal Asuransi`) serta fallback copy-paste baris `JNECorporate` tanpa header.
  - Memperluas pemulihan leading zero untuk prefix `0191...` (`^191\d{12,13}$`) dan dukungan tanggal bernama bulan (`28-NOV-2026`) di frontend maupun `gas/jne_tagihan_backend.js`, serta dukungan file `.html`/`.htm` di modal upload `JneRekapView.tsx`.

---

## v2.42.3 — 29 November 2026
**Modul**: Fulfilment Pesanan Online Shopee & Guardrails Tabel UI/UX (`src/components/PesananSaya/ShopeeTab.tsx`, `.agents/skills/wms-table-card-split-views/SKILL.md`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Fix Kolom `Aksi` Tabel Desktop Shopee Terpotong**:
  - Menghapus `lg:overflow-x-visible` pada wrapper tabel sehingga kembali patuh memakai `w-full overflow-x-auto` (`min-w-[1040px] lg:table-fixed`), mencegah parent card `overflow-hidden` memotong sisi kanan saat viewport sempit atau zoom-in.
  - Mere-proporsi lebar 11 kolom (`No 13%`, `Opsi Pengiriman 8.5%`, `Batas Kirim 9.5%`, `Status & Resi 11%`, `Nama Cust 8%`, `No HP 8%`, `SKU 9.5%`, `Nama Produk 13%`, `Qty 3.5%`, `Lokasi 7.5%`, **`Aksi 8.5%`** = 100%).
  - Memastikan `renderPrimaryCta(..., true)` memakai `w-full max-w-full whitespace-normal leading-tight` dengan label ringkas (`Aktifkan`, `Tarik Paket`, `Lepas PO`, `Terkirim`) + `title` deskriptif di cell `w-full min-w-0` agar tombol tidak pernah terpotong di tab `Pending`, `On Hold`, `Pre-order`, maupun `Perlu Dicek`.
- **Penguatan Guardrail Skill UI/UX**: Mengunci aturan **Anti-Table-Clipping Guardrail** (`w-full overflow-x-auto` + kolom `Aksi >= 8%` + CTA compact `w-full max-w-full`) di `.agents/skills/wms-table-card-split-views/SKILL.md` dan `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`.

---

## v2.42.2 — 29 November 2026
**Modul**: Fulfilment Pesanan Online Shopee & Dashboard Work Tools (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineReprintBatchModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineImportPreviewModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineHandoverScanModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineFulfilmentSetupModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineImportHistoryModal.tsx`, `src/components/DashboardWorkToolsGrid.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`)
- **Perbaikan Error Impor `Tab Perlu Dikirim` (`PGRST102`)**:
  - Menambahkan `serializeOnlineOrderRow()` (44 kolom seragam) pada `persistOrdersBatch()` dan mengisi default `pending_reason`, `pending_at`, `pending_by` pada `buildBaseOrder()` sehingga campuran pesanan baru dan pesanan lama `Perlu Dicek` dalam 1 batch upsert tidak lagi gagal dengan `"All object keys must match"`.
- **UI Tabel 11 Kolom Auto-Scale, Border Tegas & Ringkasan Bersih**:
  - Menggunakan `lg:table-fixed` + `w-full max-w-full` agar tabel menyesuaikan layar saat zoom in/out tanpa terpotong kanan, mempertegas divider kolom (`border-r`) & batas antar-pesanan (`border-t-2` + baris zebra), memindahkan bubble stok Store (`LMP [2]`) bergaya pill konsisten dengan rak warehouse, menyederhanakan Kolom `No HP` (hanya nomor HP), serta memindahkan alamat & metode bayar ke Modal Detail Pesanan.
- **Rincian Keuangan, Filter Batas Kirim, On Hold, Modal Cetak Ulang Multi-Batch & Pintasan Dashboard**:
  - Mem-parsing kolom harga awal, harga diskon, total diskon penjual/Shopee, voucher, koin, diskon kartu kredit, ongkir, metode bayar, dan total pembayaran ke `items` JSONB (`getOrderFinancialSummary()`) dan menampilkannya pada kartu `Rincian Keuangan & Pembayaran` di Detail Pesanan.
  - Menambahkan filter `Batas Kirim` (`OVERDUE`, `URGENT_6H`, `TODAY`, `TOMORROW`, `GT_24H`), mengubah seluruh label `TAHAN` menjadi **`On Hold`**, menghadirkan **`OnlineReprintBatchModal`** (filter tanggal + multi-pilih batch untuk Cetak Ulang Ceklis & SJ Picking), serta menambahkan pintasan **`Scan Serah Terima Kurir`** di Dashboard `Alat Bantu Kerja`.

---

## v2.42.1 — 29 November 2026
**Modul**: Fulfilment Pesanan Online Shopee (`src/components/PesananSaya/ShopeeTab.tsx`)
- **Pemindahan Rekomendasi Stok Store ke Kolom `Lokasi`**: Menghapus info `Store: ...` dari kolom `Nama Produk` pada tabel desktop 11 kolom dan menempatkannya langsung di bawah badge rak pada kolom `Lokasi` (memperlebar kolom `Lokasi` menjadi `140px`).

---

## v2.42.0 — 29 November 2026
**Modul**: Fulfilment Pesanan Online Shopee — Revisi 10 Poin Alur Trial, Scan Serah Terima Kurir (Opsi A) & Tabel 11 Kolom (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineProcessBatchModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineImportPreviewModal.tsx`, `src/components/PesananSaya/OnlineFulfilment/OnlineHandoverScanModal.tsx`, `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`, `docs/plans/PRD_PLAN_MODUL_PACKING_CCTV.md`)
- **Wajib Lewat `Siap Diproses` & Selalu Buat Tugas Picking di App**:
  - Semua pesanan `Perlu Dikirim` baru yang belum pernah masuk WMS kini **wajib masuk `Siap Diproses`** (`new`) terlebih dahulu walaupun sudah memiliki `No. Resi` (mencegah pesanan terlewat jika Pickup sudah diminta di Seller Center).
  - Setiap eksekusi Proses Batch (`App`, `Grup WA`, maupun `Print SJ Picking A4`) kini **selalu membuat tugas di App Tugas Picking** (`picking_list`) agar QR `#OUT` & status live picking selalu terhubung, dilengkapi peringatan konfirmasi bila **Lembar Ceklis Admin** belum dicetak serta tombol langsung **Cetak Ulang Ceklis** & **Cetak Ulang SJ Picking** + filter per Batch (`SHP-...`) & `Tgl Proses`.
- **Rute Pasca-Proses & Scan Serah Terima Kurir (Hibrid Opsi A)**:
  - Hanya **Instan / Same Day** yang sudah melewati Proses Batch dan ber-resi yang otomatis maju ke `Menunggu Pickup/Drop`.
  - Ekspedisi Reguler/Hemat/Cargo (Non-Instan/Sameday) tetap di `Sedang Diproses` hingga discan lewat modal **`Scan Serah Terima Kurir`** (`OnlineHandoverScanModal`) yang otomatis memindahkannya ke **`Menunggu Pickup/Drop`** & mencetak **Surat Jalan / Tanda Terima Paket Kurir A4**.
  - Konsep lanjutan Modul Packing + Kamera CCTV (Opsi B) didokumentasikan sebagai PRD pending review di `docs/plans/PRD_PLAN_MODUL_PACKING_CCTV.md`.
- **Impor Riwayat `Tab Semua`, Tab `Pengembalian` & Paginasi Arsip**:
  - Menambahkan tab **`Pengembalian`** (10 tab total). Riwayat lama `Sedang Dikirim`/`Selesai`, `Batal`, dan `Pengembalian` pada `Tab Semua` otomatis langsung masuk tab arsipnya masing-masing tanpa masuk ke `Siap Diproses` (disertai opsi rentang hari impor), dan tab arsip dilengkapi **paginasi server (`50`/halaman) + filter rentang tanggal**.
- **Tabel 11 Kolom Terpisah, Countdown Realtime & Konsistensi `#No` + `Tgl Proses`**:
  - Merombak tabel desktop menjadi 11 kolom sejajar (`No` sticky kiri + `Tgl Proses` | `Opsi Pengiriman` | `Batas Kirim` | `Status & Resi` + status picking | `Nama Cust` | `No HP & Alamat` | `SKU` | `Nama Produk` | `Qty` | `Lokasi` | `Aksi` tanpa tombol `Lihat Detail`), **countdown realtime per detik** untuk batas mendesak `< 6 jam`, serta badge `#No` + `Tgl Proses` konsisten lintas tab.
- **Memori & Guardrail Lintas Agen**: Menambahkan skill permanen `.agents/skills/wms-online-fulfilment-guardrails/SKILL.md`.

---

## v2.41.3 — 28 November 2026
**Modul**: Fulfilment Pesanan Online — Dual-Client Akun Supabase Khusus (`src/services/onlineFulfilmentService.ts`, `tools/sql/fulfilment_online_jalur_c.sql`, `src/components/PesananSaya/OnlineFulfilment/OnlineFulfilmentSetupModal.tsx`)
- **Arsitektur Dual-Client (Supabase B Terpisah dalam 1 WMS)**:
  - Menghubungkan modul Fulfilment Online (`online_orders`, `online_import_jobs`, `online_fulfilment_setup`) ke akun Supabase B khusus (`https://vxongwtxmhjixhzeoidp.supabase.co`, dengan dukungan env `VITE_FULFILMENT_SUPABASE_URL` / `VITE_FULFILMENT_SUPABASE_ANON_KEY`), lengkap dengan `fulfilmentSupabaseFetch` + `fetchFulfilmentWatermark` (~150B).
  - Menjaga koneksi `stok_real_fisik`, `master_produk`, dan `picking_list` tetap pada Supabase A utama sehingga picker, WA scan, dan stok gudang tetap 1 jalur terintegrasi.
  - Fallback otomatis ke `wms_system_docs` Supabase A tetap aktif bila tabel Supabase B belum dijalankan di SQL Editor, serta reset cache `forceRefresh` pada tombol Refresh untuk aktivasi instan.
  - Memperbarui DDL `tools/sql/fulfilment_online_jalur_c.sql` dengan tabel `online_fulfilment_setup` serta policy RLS idempoten, dan mereset data simulasi lama di Supabase A (`wms_online_orders_v1` & `wms_online_import_jobs_v1`) menjadi `0`.

---

## v2.41.2 — 28 November 2026
**Modul**: Fulfilment Pesanan Online Shopee — Auto-Sync Pesanan Ber-Resi Existing ke `Menunggu Pickup/Drop` (`src/services/onlineFulfilmentService.ts`)
- **Auto-Promote Existing Ber-Resi saat Re-Impor**: Memperbaiki celah di `buildOnlineImportPreview` ketika pesanan existing di status `new` / `processing` / `packed` sudah memiliki `tracking_no` sejak impor sebelumnya (mis. data bawaan pra-`v2.41.1`) agar otomatis dipromosikan ke `ready_pickup` (`Menunggu Pickup/Drop`) saat impor ulang, sementara pesanan tanpa resi tetap di-*bypass* (`skipped`).
- **Konsistensi Status Ber-Resi**: Menyelaraskan `releasePreorderToNew` dan `resolveCheckOrder` (`return_active`) agar langsung mengarahkan pesanan yang sudah memiliki `tracking_no` ke `ready_pickup`.

---

## v2.41.1 — 28 November 2026
**Modul**: Fulfilment Pesanan Online Shopee — Penyempurnaan Cetak QR, Tab Menunggu Pickup & Tab Pending (`tools/sql/fulfilment_online_jalur_c.sql`, `src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlineProcessBatchModal.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`)
- **Print SJ Picking A4 dengan QR Code & Sortir Prioritas Lokasi**:
  - Tag Scan WA (`#OUT [kode]`) pada pojok kanan atas **Surat Jalan Picking Shopee** kini dirender sebagai **QR Code** (`qrcode`) siap scan oleh picker tanpa ketik manual.
  - Urutan kolom tabel SJ Picking disesuaikan menjadi **`No | SKU | Lokasi | Nama Produk | Qty | Ceklis`**, dengan sortir ketat berbasis prioritas lokasi (`sortPickingItemsByLocationPriority`: Warehouse Priority 1 -> Kolian Priority 2 -> Blok F Priority 3 -> lokasi kosong `'-'` selalu di paling bawah).
- **Lembar Ceklis Admin A4 Terpisah Per Ekspedisi**:
  - **Lembar Ceklis Admin** kini otomatis dipecah menjadi tabel terpisah per blok ekspedisi (`Instan`, `Same Day`, `JNE`, `SPX Standard`, `Lainnya`), tetap terurut per nomor urut pesanan (`#1, #2...`), serta memisahkan kolom **`SKU`**, **`Lokasi`**, dan **`Nama Produk`**.
- **Tab `Menunggu Pickup/Drop` Otomatis, Aturan Bypass Impor & Tab `Pending` Manual**:
  - Pesanan baru **yang sudah memiliki `No. Resi`** (semua ekspedisi) atau pesanan yang baru dilengkapi resinya saat impor ulang otomatis masuk ke tab **`Menunggu Pickup/Drop`** (`ready_pickup`).
  - Hanya pesanan yang **belum memiliki resi** dan **belum pernah diimpor** yang masuk mengantre ke tab **`Siap Diproses`** (`new`); pesanan lama yang sudah berada di WMS (mis. sudah di `Sedang Diproses` meski belum ada resi) otomatis di-*bypass* saat impor ulang tanpa digandakan atau dikembalikan ke `Siap Diproses`.
  - Menambahkan tab **`Pending`** (`pending`) untuk memindahkan pesanan terkendala (stok kosong, barang reject, tunggu barang store, tunggu konfirmasi customer) secara single/massal beserta **keterangan kendala** (`pending_reason`). Saat impor terbaru mendeteksi pesanan Pending sudah dipickup/sedang dikirim kurir otomatis pindah ke **`Selesai`**, dan bila dibatalkan otomatis memicu peringatan **`TAHAN`**.

---

## v2.41.0 — 28 November 2026
**Modul**: Fulfilment Pesanan Online Shopee — Fase 2 (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/OnlineFulfilment/OnlineProcessBatchModal.tsx`, `src/components/PesananSaya/ShopeeTab.tsx`)
- **Sortir 3 Tingkat & Nomor Urut Harian Berkelanjutan**:
  - Tab `Siap Diproses` otomatis mengurutkan pesanan berdasarkan **(1) Blok Ekspedisi** (`Instan -> Same Day -> JNE -> SPX Standard -> Lainnya`), **(2) Waktu Pembayaran Dilakukan (`paid_at`)**, **(3) No. Pesanan**.
  - Menampilkan estimasi nomor urut (`#1`, `#2`, ...) di `Siap Diproses`, menguncinya permanen saat proses batch (dengan pilihan tanggal `Hari Ini` / `Besok` setelah jam closing `19:00`), dan melanjutkan nomor pada putaran berikutnya.
- **Automasi Ceklis Admin vs Tugas Picking (`OnlineProcessBatchModal`)**:
  - Menghapus tombol pindah manual ke `Sedang Diproses`; perpindahan kini terjadi otomatis setelah admin memproses batch lewat modal terpadu (**Cetak Lembar Ceklis A4** per nomor urut + **Kirim Tugas Picking** 1 blok ekspedisi = 1 tugas lewat **App Tugas Picking** kategori `Order`, **Grup WA Picking**, atau **Print SJ Picking A4** per lokasi rak).
- **Koneksi Live `Picked` & Ringkasan Short Pick + Info Stok Store**:
  - Membaca status `picking_list` secara ringan dan *fail-safe* ke tab `Sedang Diproses`, mengalokasikan status per item secara FIFO mengikuti nomor urut (**`✓ Picked`**, **`Sedang Dipick`**, **`Kurang X`**), serta menampilkan banner ringkasan item kurang lengkap dengan **info stok store prioritas (maks 3 store)**.
- **Peningkatan Tampilan, Countdown & Perbaikan Bug Auto-Advance**:
  - Memisahkan tab **`Selesai`** (`handed_over`) dan **`Batal`** (`cancelled`/`returned`), memperbaiki `buildOnlineImportPreview` agar pesanan di `Sedang Diproses` (`processing`/`packed`) yang pada impor terbaru berstatus kirim/selesai **otomatis pindah ke tab `Selesai`** (dan bila `Batal` masuk tab **`TAHAN`** dengan peringatan tarik paket).
  - Menambahkan aksen warna per blok ekspedisi (`border-l-4` + pill warna), live countdown batas kirim hingga jam & menit, serta lokasi rak live (`stok_real_fisik`) inline pada setiap item dengan tombol expand langsung tanpa popup.

---

## v2.40.0 — 28 November 2026
**Modul**: Fulfilment Pesanan Online — Jalur C Fase 1 (`tools/sql/fulfilment_online_jalur_c.sql`, `src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/PesananSayaView.tsx`, `src/components/PesananSaya/OnlineFulfilment/*`)
- **Fondasi Database & Cloud Sync (`online_orders`, `online_import_jobs` + Fallback `wms_system_docs`)**:
  - Memindahkan data Shopee dari browser-only ke penyimpanan cloud multi-user dengan **IndexedDB cache** (`wms_online_orders_idb_v1`) + **Watermark Gate ~150B** (`fetchSupabaseWatermark`) + SWR 60 detik.
  - Menyediakan skrip migrasi DDL `tools/sql/fulfilment_online_jalur_c.sql` dan fallback otomatis ke `wms_system_docs` (`wms_online_orders_v1`, `wms_online_import_jobs_v1`, `wms_online_fulfilment_setup_v1`) bila tabel belum dibuat di SQL Editor.
- **Impor Dual-Mode Shopee & Pengaman Pembatalan (`TAHAN` & `Perlu Dicek`)**:
  - **Mode Cepat (`perlu_dikirim`)**: Memproses ekspor Tab **"Perlu Dikirim"** secara cepat sepanjang hari tanpa menggandakan pesanan, melengkapi `No. Resi` baru, menandai pesanan Instan/Same Day ber-resi sebagai mendesak, serta menandai **`Perlu Dicek`** bila pesanan aktif hilang dari file terbaru.
  - **Mode Audit (`semua_audit`)**: Memproses ekspor Tab **"Semua"** (memuat kolom `Alasan Pembatalan`) untuk menyaring riwayat lama non-aktif tanpa mengotori database, menyinkronkan status kirim, dan otomatis mengunci pesanan yang sudah masuk proses gudang namun dibatalkan pembeli ke status **`TAHAN` (`hold`)**.
  - **Integrasi Master Produk & Item Khusus**: Validasi SKU via `lookupProductBySku`, penandaan item hadiah & kemasan non-SKU (`freeleatherwallet`, `bagkecil`, `BAGBESAR`, `bubblewrap`), serta deteksi otomatis antrean **Pre-order** (tenggat > 5 hari atau daftar SKU).
- **UI 2-Mode & Setup Dasar Fulfilment (`ShopeeTab.tsx`, `OnlineImportPreviewModal`, `OnlineFulfilmentSetupModal`, `OnlineImportHistoryModal`)**:
  - Tampilan seragam 2-Mode (**Tabel** & **Kartu**), 6 tab status (`Siap Diproses`, `Pre-order`, `Sedang Diproses`, `TAHAN`, `Perlu Dicek`, `Batal & Selesai`), pratinjau diff sebelum simpan, riwayat impor, aksi cepat per tahap, cetak ringkasan A4, serta modal **Pengaturan Fulfilment** (urutan blok ekspedisi `Instan -> Same Day -> JNE -> SPX Standard -> Lainnya`, jam closing `19:00` tanpa approval khusus, pre-order, hadiah/kemasan, prioritas store, batas jeda impor, & nomor WA alert).

---

## v2.35.1 — 28 November 2026
**Modul**: Inventory & Keranjang Order Picking (`src/components/inventory/InventoryList.tsx`, `src/components/inventory/InventoryDetailDrawer.tsx`, `src/components/inventory/InventoryPickingCartDrawer.tsx`, `src/components/InventoryView.tsx`, `src/components/PesananSaya/DistribusiPickingModal.tsx`)
- **Dukungan Penuh Request / Keranjang Order dari Studio, Shopee, TikTok, IG Live (Blok F) & Perbaikan**:
  - **Fix Tombol Keranjang Nonaktif akibat Rak Minus / Area Perbaikan**: `InventoryList` (Desktop Tabel, Mobile Tabel, & Mobile Kartu) serta `InventoryDetailDrawer` kini menjumlahkan stok rak **positif (`qty > 0`)** dari semua area yang tampil (termasuk **Blok F** & **Perbaikan**), bukan total bersih yang terpotong stok minus dari rak lain (seperti `KOLI R090 (-10)`).
  - **Filter Sub-Lokasi Blok F & Perbaikan 1-Klik di Keranjang Order**: Menambahkan chip **Area Sumber Picking** langsung untuk **`Studio`**, **`Shopee`**, **`TikTok`**, **`IG Live`**, **`Blok F`**, **`Perbaikan`**, dan **`Semua + Perbaikan`** lengkap dengan jumlah SKU aktif, auto-deteksi saat keranjang berisi item Perbaikan, serta saran pindah area 1-klik bila stok SKU berada di rak area lain.
  - **Fix Propagasi `source_area` ke `DistribusiPickingModal`**: Memisahkan mode `ALL_NORMAL` / `ALL_INCLUDING_PERBAIKAN` / `STUDIO` / `SHOPEE` / `TIKTOK` / `IGLIVE` / `Perbaikan` dari Keranjang Order agar lokasi Blok F & Perbaikan tidak lagi terbuang saat diproses ke Tugas Picking App / WA / Cetak A4, sementara **Pengecekan SJ** (`source_area` kosong) tetap ketat Priority 1 & 2 (`isPickingEligibleForPengecekan`).

---

## v2.35.0 — 27 November 2026
**Modul**: Asisten AI Pintar WMS (`src/services/wmsAiKnowledgeBase.ts`, `src/services/wmsAiService.ts`, `src/services/wmsAiExtendedTools.ts`, `api/ai.js`, `src/components/ai/WmsAiModal.tsx`, `src/App.tsx`)
- **Basis Pengetahuan Workflow & SOP Menyeluruh (`wmsAiKnowledgeBase.ts`)**:
  - Menanamkan 8 playbook alur kerja end-to-end seluruh 25+ modul WMS (Inbound Produksi & Batch Susulan, Picking & Priority Areas, Pengecekan SJ & Share Kekurangan anti-double `#OUT`, Manual Shipment / Split Fulfil / Alteration peran Store vs Admin + Live Chat Reminder, Retur Barang `RTR-...`, Stock Opname 0-Scan & `log_produk` append-only, Loading Dock / Trip / Handover / JNE, serta HR Roster 1–akhir bulan vs Payroll & KPI 26–25 + Shift 3b), protokol analisis 3 langkah, dan **kesadaran halaman aktif (`activePage`)**.
- **Auto-Intelligence Routing (`Auto` / `Cepat` / `Mendalam`)**:
  - Menambahkan pengklasifikasi kompleksitas pertanyaan deterministik (`classifyPromptComplexity`) dan mode default **`Auto`** di `WmsAiModal` & `api/ai.js` yang otomatis menggunakan **Gemini 4 Hydrogen** (`ThinkingLevel.MEDIUM`/`LOW`) untuk pertanyaan analitis, investigasi lintas modul, lampiran, dan sintesis pasca-tool, sementara menjaga **Gemini 3.1 Flash Lite** untuk lookup cepat & failover otomatis.
- **3 Tool Analisis Baru & Perbaikan Akurasi Data Lintas Modul (Hemat Egress)**:
  - Menambahkan **`query_pengecekan_sj`** (via `fetchPengecekanSJList` ber-watermark ~150B), **`trace_wms_entity`** (pelacakan 360° lintas 8 modul dari 1 nomor SJ/invoice_picking/MS/AR/RTR/resi/kode produksi/rak/produk), dan **`analyze_hr_kpi_and_payroll`** (khusus HR & Superadmin: kalkulasi live `calculateMonthlyPayroll` periode 26–25 + `calculateKpiAbsensiBatch` Shift 3b aware).
  - Memperbaiki skema kolom query `search_manual_shipment` & `query_all_order_channels` (kini memakai watermark-gated `fetchManualShipments(false)` sesuai kolom nyata), memperbaiki filter status Bahasa Indonesia pada `picking_list` (`SELESAI`/`BATAL`), status approval HR (`Diajukan`), dan kolom tanggal/qty `penerimaan_produksi`, serta menambah dukungan `payroll_month` pada `query_hr_operations`.

- **Eksekusi Langsung Perintah Navigasi & Popup Aplikasi (`open_wms_module_shortcut` + `tryMatchDirectNavigationCommand`)**:
  - Asisten AI kini langsung mengeksekusi perintah pengguna untuk membuka menu/halaman/popup WMS (seperti `Buka menu scanner`, `Buka form input produksi`, `Buka hitung ulang [kode]`, `Buka keranjang order`, `Buka pengecekan SJ`, `Buka kalkulasi gaji`, `Buka pengaturan`, dll.) dengan validasi hak akses RBAC (`canAccessPage`), otomatis meminimalkan jendela chat ke gelembung AI, dan memblokir penolakan palsu dari LLM.

---

## v2.34.1 — 27 November 2026
**Modul**: HR Rekap — KPI & Nilai Absensi (`src/utils/kpiCalculator.ts`)
- **Perbaikan Akurasi Perhitungan KPI Absensi (Kasus Shift 3b / Hari Berjalan / SKT & BOLOS)**:
  - **Fix `Shift 3b` (Sabtu `11:00–20:00`)**: `resolveStandardEndMinutes` kini membaca `jam_pulang` langsung dari jadwal Roster hari tersebut (dengan fallback akurat `Shift 3b = 20:00`, `Shift 3a = 21:00`, `Shift 2 = 18:00`, `Shift 1 = 17:00`), sehingga karyawan Shift 3b (seperti Vina) yang pulang normal jam 20:00 di hari Sabtu tidak lagi dituduh *Pulang Awal Tanpa Izin* (`-5 poin` + skor jatuh ke `40`).
  - **Cutoff Tanggal Masa Depan & Hari Ini**: Tanggal roster `> hari ini` serta hari ini yang masih berlangsung (`jam_pulang` belum ada) tidak lagi dicap `BOLOS/ALPHA (-8 poin)` maupun memotong `% Kehadiran`.
  - **Pengenalan Status Roster `SKT`/`CTI`/`IJN` vs `BOLOS`**: Status `Sakit`/`Cuti`/`Izin` di roster tidak lagi dihitung sebagai `Alpha/Bolos` (tetapi tetap memengaruhi `% Kehadiran` dibandingkan karyawan yang full hadir 100%), sementara status `BOLOS`/`ALPHA` di roster langsung dikenai penalti Alpha.

---

## v2.34.0 — 26 November 2026
**Modul**: HR & Admin — Rekap & Kalkulasi Gaji Bulanan (`src/utils/hrPayrollUtils.ts`, `src/utils/hrExportUtils.ts`, `src/components/hr/HrRekapView.tsx`, `src/components/hr/KaryawanView.tsx`, `src/components/hr/PresensiView.tsx`)
- **Aturan Siklus Periode Administrasi & Penggajian Bulanan (26 Bulan Lalu – 25 Bulan Berjalan)**:
  - Menambahkan modul utilitas terpusat `src/utils/hrPayrollUtils.ts` dengan konstanta `PAYROLL_CUTOFF_START_DAY = 26`, `PAYROLL_CUTOFF_END_DAY = 25`, serta fungsi periode zona-waktu lokal (`getPayrollPeriodForMonth`, `getPayrollPeriodByMonthKey`, `getActivePayrollPeriod`, `getPreviousPayrollPeriod`, `detectMatchingPayrollPeriod`) sehingga periode bulan November selalu memetakan **26 Oktober – 25 November** (termasuk lintas tahun Desember–Januari).
  - Menjaga **Jadwal Shift (`RosterShiftView.tsx`) tetap ketat berdasarkan tanggal 1 s/d akhir bulan kalender** (`getShiftCalendarPeriodForMonth`), sementara rekap & kalkulasi gaji otomatis menggabungkan data roster/presensi lintas bulan kalender (`26–akhir bulan lalu` + `1–25 bulan berjalan`).
- **Fungsi & Tab Baru `Kalkulasi Gaji` (`calculateMonthlyPayroll` + Export Excel)**:
  - Menambahkan fungsi `calculateMonthlyPayroll` untuk menghitung gaji pokok, tunjangan, uang lembur approved (dengan fallback `durasi × rate_lembur`), upah harian, potongan absen/alpha yang dapat dikonfigurasi (`proporsional` / `nominal` / `tanpa_potongan`), potongan terlambat, potongan kasbon opsional, pendapatan kotor, total potongan, serta Take-Home Pay (`gajiBersih`) per karyawan beserta KPI & audit log.
  - Menambahkan tab **`Kalkulasi Gaji`** di `HrRekapView.tsx` lengkap dengan pemilih **Periode Bulan (26–25)**, tombol sembunyikan/tampilkan nominal gaji, 4 kartu ringkasan, tabel Desktop + kartu kompak Mobile, modal **Rincian Slip Gaji**, dan ekspor Excel (`exportMonthlyPayrollToXlsx`).
  - Menyelaraskan rentang KPI bulan aktif di `KaryawanView.tsx` dan `PresensiView.tsx` (termasuk preset `Periode Ini (26–25)`) serta memperbaiki bug off-by-one zona waktu WIB (`toISOString`) pada `getDatesInRange` di `src/utils/hrExportUtils.ts`.

---

## v2.33.2 — 26 November 2026
**Modul**: Pembaruan Sistem & Aplikasi (`src/components/common/AppUpdateModal.tsx`, `src/components/common/AppUpdateFloatingWidget.tsx`, `src/App.tsx`, `.agents/skills/wms-app-release-update/SKILL.md`)
- **Catatan Rilis Update Eksklusif Akun Owner (`@warehouse`)**:
  - Membatasi visibilitas blok **Catatan Rilis Terbaru** (`releaseTitle` & `releaseNotes`) serta **Riwayat Pembaruan Sebelumnya** (`VERSION_HISTORY`) di `AppUpdateModal` hanya saat `isWarehouseAccountOnly(session)` bernilai `true` (view akun owner `@warehouse`).
  - Akun non-owner (Admin lain, Staff, Store, HR, Produksi) tetap mendapatkan fungsi pembaruan aplikasi, pemeriksaan versi, Kelola Cache, dan Reset PWA secara penuh tanpa menampilkan daftar catatan rilis internal.
  - Meneruskan prop `session` ke `AppUpdateFloatingWidget` agar tooltip widget ikut menyesuaikan peran (tanpa referensi catatan rilis untuk non-owner).

---

## v2.33.1 — 26 November 2026
**Modul**: Antrean Tugas Picking (`src/components/PickingTasksView.tsx`, `src/services/supabase.ts`, `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`)
- **Proteksi Tombol `Reset 0 Pcs` Anti-Kepencet & Cadangan `Undo Reset` 24 Jam**:
  - Menghapus tombol **`Reset 0 Pcs`** yang sebelumnya menonjol tepat di samping tombol **`LANJUTKAN PICKING`** pada kartu antrean View 1 agar tidak pernah tertekan tidak sengaja pada SJ dengan progres tersimpan (seperti `139/173 Pcs`).
  - Memperketat opsi reset di modal keluar/batal View 2 (**`Opsi Lanjutan: Reset Progres ke 0 Pcs...`**) dengan **verifikasi ketik kata kunci `RESET`** sebelum tombol konfirmasi aktif, serta menonaktifkan reset total pada SJ lanjutan/kekurangan (`hasPriorBaseline`) agar qty yang sudah diproses sebelumnya tetap aman.
  - Menambahkan **backup snapshot otomatis selama 24 jam** (`wms_picking_reset_undo_backups_v1`) sebelum setiap reset progres dieksekusi, lengkap dengan **Banner Pemulihan** di atas antrean View 1 dan tombol **`Undo Reset (N Pcs)`** pada kartu SJ terkait yang memulihkan seluruh progres picking (termasuk multi-rak `pick_splits`, `lokasi_picked`, & item `KOSONG`) kembali ke Supabase (`restorePickingSJFromBackupSupabase`) dan draft lokal dalam 1 klik.

---

## v2.33.0 — 26 November 2026
**Modul**: Pengecekan Surat Jalan (`src/components/PesananSaya/DistribusiStoreTab.tsx`) + Antrean Tugas Picking (`src/components/PickingTasksView.tsx`, `src/services/supabase.ts`, `src/services/scannerOutboxService.ts`, `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`)
- **Share Kekurangan Pengecekan Surat Jalan (Pengiriman) ke Tugas Picking**:
  - Menambahkan tombol **`Share ke Tugas Picking`** pada Pengecekan SJ berselisih kurang (**Selisih Kurang** `qty_scan < qty_sj`) di **Draft Pengecekan aktif**, **Detail Riwayat Pengecekan**, dan **Bottom Action Sheet mobile** (`DistribusiStoreTab.tsx`).
  - **Rekonsiliasi Pintar SJ Eksisting vs SJ Baru (`shareShortageToPickingAppSupabase`)**:
    - Jika `no_sj` **sudah ada** di `picking_list`, sistem memperbarui baris eksisting tanpa membuat SJ duplikat: SKU yang sudah cocok otomatis berstatus `SELESAI`, sedangkan SKU yang kurang dibuka kembali (`PENDING`) dengan `qty_picked = qty_scan` serta regenerasi lokasi rak live terbaru dari `stok_real_fisik`.
    - Jika `no_sj` **belum ada** di `picking_list`, sistem membuat SJ baru lengkap dengan `invoice_picking` (`WA...`), otomatis mengisi `qty_picked = qty_scan` untuk item kurang dan menandai `SELESAI` item yang sudah cocok.
- **Hanya Tampil Sisa Kekurangan & Proteksi Anti-Double `#OUT` (`picking_shortage_baselines_v1`)**:
  - Di Tugas Picking (`handleSelectSJ`), item yang sudah cocok otomatis tersembunyi (`hideCompleted = true`) sehingga operator **hanya melihat sisa produk kekurangannya** (`AMBIL SISA N PCS` & `0 / Sisa Pcs`, dengan info `Sesi lalu: X/Y` dari baseline tersimpan).
  - Saat Tugas Picking diselesaikan — baik online (`completePickingSuratJalanSupabase`) maupun lewat antrean outbox offline (`syncAllPickingOutboxBatches`) — `log_produk` `#OUT` **hanya memotong stok sebesar sisa qty yang diambil terakhir** (`deltaQty = pickedQty - Math.max(loggedOut, prev_qty_picked, baseline)`), sehingga qty yang sebelumnya sudah diambil/disubmit tidak pernah terpotong dua kali, dan baseline otomatis diperbarui pasca-submit untuk keamanan sesi lanjutan berikutnya.

---

## v2.32.1 — 26 November 2026
**Modul**: Antrean Tugas Picking — Form Picking Manual (`src/components/PickingTasksView.tsx`, `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`)
- **Ringkaskan Area Kerja Mode Picking Manual (Bebas Sesak di Mobile)**:
  - Melipat form manual `Cari SKU / Lokasi Rak / Qty Pcs / + Input` secara default (`showManualSkuInput = false`) menjadi 1 baris status kompak (`Rak Aktif` + tombol toggle `Input SKU`) sehingga daftar kartu produk langsung tampil lega di HP maupun Desktop.
- **Guardrail Aktivasi Lokasi Rak Wajib Sebelum `Ambil Pas` / `+`**:
  - Mengunci aksi tambah qty (`+`, `Ambil Pas`, dan input angka naik) hingga operator mengaktifkan lokasi rak (klik tombol rak pada kartu atau tambah lokasi lewat **`+ Lokasi` / `+ Rak`**).
  - Saat operator menekan **`+`** atau **`Ambil Pas`** sebelum lokasi diaktifkan, sistem otomatis memblokir penambahan qty dan memberikan peringatan langsung (toast warning, beep + getar, banner peringatan inline pada kartu, serta highlight tombol lokasi rak).
- **Keterbacaan & Kejelasan Kartu Produk + 1 Tombol Kosong Tunggal**:
  - Memperbesar nama produk (`text-[21px] sm:text-2xl font-black`) dan mempertegas batas kotak antar kartu produk (`border-2`, shadow kontras, dan jarak antar kartu lebih lega).
  - Menghilangkan duplikasi badge/tombol `Kosong`; ketika lokasi stok tidak tersedia (0 pcs dan belum ditambah lokasi manual), footer kartu hanya menampilkan **1 tombol `Tandai Kosong`** yang bersih sambil tetap menyediakan **`+ Lokasi`** di header kartu (begitu lokasi manual ditambahkan, tombol ambil otomatis terbuka).

---

## v2.32.0 — 25 November 2026
**Modul**: Pesanan Manual Shipment & Alteration (`ManualShipmentTab.tsx`, `RekapOrderViews.tsx`, `OrderDetailModal.tsx`, `OrderActionSheet.tsx`, `gasManualShipment.ts`) + Live Chat (`LiveChatWorkspace.tsx`, `liveChatService.ts`, `orderChatNotificationService.ts`) + FAQ & Skill (`initialStoreFaq.ts`, `wms-live-chat-guardrails/SKILL.md`)
- **Pemisahan Aksi Role-Strict Admin vs Store (Hilangkan "Kirim ke Gudang" di Tampilan Admin)**:
  - Mengunci tombol & alur **`Kirim ke Gudang`** (`isOrderEligibleKirimKeGudang`) **eksklusif untuk akun Store** di Tabel Desktop, Tabel Compact HP, Kartu, Detail Pesanan, dan Menu Aksi (`OrderActionSheet`).
  - Menambahkan aksi khusus Admin (`hasPendingStoreFulfillment`) saat pesanan memiliki item fulfillment Store / Alter fisik Store yang belum diterima di Gudang:
    - Jika Store belum mengirim: tombol utama **`Reminder Store`** (kirim chat pengingat ke grup Live Chat Store terkait) + tombol sekunder netral **`Terima`** (1-klik tandai terima fisik di WH).
    - Jika Store sudah mengirim namun belum diterima WH: tombol utama **`Terima Barang` / `Terima WH`** + opsi **`Reminder Ulang Store`** di Detail Modal & Action Sheet.
- **Chat Reminder Store & Tombol Interaktif "Konfirmasi Sudah Kirim" Langsung di Live Chat**:
  - Menambahkan `notifyStoreWarehouseReminderToChat` yang otomatis menargetkan Store penyedia barang yang belum diterima di WH (dengan nama & size produk tervalidasi Master Produk via `lookupProductBySku` serta sanitasi catatan via `stripInternalOrderMetadata`).
  - Memperluas `ChatOrderContext` secara *backwards-compatible* (`action_type: 'store_kirim_gudang_reminder'`, `target_store`, `action_confirmed_*`) beserta `updateMessageOrderContext` (merge monotonik anti-revert & anti-double-confirm) di `liveChatService.ts`.
  - Merender tombol interaktif **"Konfirmasi Sudah Kirim"** (dengan form inline kurir & resi opsional, mobile-friendly `min-h-[40px]` & `text-base sm:text-xs`) di dalam bubble Live Chat (`LiveChatWorkspace` — aktif di halaman penuh maupun Floating Widget) khusus untuk akun Store terkait, terhubung ke `confirmStoreSentToWarehouseFromChat` (`fetchManualShipmentByOrderId` single-row minimal egress + `editManualShipment` + zero-reload sync via event `wms_manual_shipment_updated`).
- **Sinkronisasi FAQ & Skill Guardrails**:
  - Menyinkronkan panduan peran Admin & Store pada `src/data/initialStoreFaq.ts` dan menambahkan Invarian #18 + checklist regresi pada `.agents/skills/wms-live-chat-guardrails/SKILL.md`.

---

## v2.31.1 — 25 November 2026
**Modul**: Peminjaman Barang (SPS) (`src/components/PeminjamanView.tsx`)
- **Hapus Kolom Lokasi pada Cetak Surat Jalan (PDF) SPS**:
  - Menghapus kolom **Lokasi** (dan query `fetchStockForSkus` yang tidak diperlukan) dari cetakan A4 `Surat Peminjaman Sementara (SPS)` karena Surat Jalan adalah dokumen serah terima ke PIC/Peminjam (bukan Picking List), sekaligus menambahkan baris ringkasan **Total Qty** di footer tabel.
  - Notifikasi **1. Picking List ke Grup Gudang** tetap menampilkan lokasi rak live untuk petugas gudang.

---

## v2.31.0 — 25 November 2026
**Modul**: Penerimaan Produksi — Fitur Scanner & Perbaikan Massal Batch Susulan (`src/components/penerimaan/MultiBatchAuditScannerModal.tsx`, `src/components/penerimaan/AuditHitungUlangTab.tsx`, `src/services/gasProduksiSync.ts`)
- **Fitur Baru "Cek & Perbaiki Batch Susulan" (Multi-Batch Audit Scanner & Auto-Fixer)**:
  - Menambahkan Live Alert Bar di atas antrean Audit Hitung Ulang & tombol permanen **`Cek Susulan`** yang memindai seluruh kode Kargo & CMT yang sudah pernah diaudit namun menerima kedatangan susulan baru (bukan hanya `2678`, melainkan seluruh kode terdampak sekaligus).
  - Modal **`MultiBatchAuditScannerModal`** menampilkan ringkasan jumlah kode terdampak, total qty susulan, filter kategori (Kargo/CMT), pencarian, checklist pilih massal, rincian expandable per warna/size (`Audit Lama`, `Batch Baru`, `Total Awal`, `Hasil Gabung`), serta tombol `Audit Manual` per kode.
  - Menyediakan **3 aksi perbaikan massal**: (1) **Masuk Antrean Massal** dengan petunjuk otomatis, (2) **Bersihkan False-Alarm Sheet** (Re-Sync Master Sheet Kargo/CMT agar formula `Parsial` & `BELUM LENGKAP` langsung menggantikan selisih merah palsu), dan (3) **Auto-Gabung & Simpan Massal** (menjumlahkan hasil audit lama + qty batch baru, update Supabase `penerimaan_produksi`, `recount_audit_results` + `audited_dates`, log riwayat, dan push delta ke Google Sheet).
  - Menambahkan guard `!b.hasPendingFollowUpBatch` pada `effectiveFisik` di `pushPenerimaanProduksiToGoogleSheet` (`gasProduksiSync.ts`).

- **Perbaikan Tata Letak Panel Pendamping Berdampingan (`DesktopWorkspaceTabBar.tsx`, `App.tsx`, `JneRekapView.tsx`, `RekapToolbar.tsx`, `RekapOrderViews.tsx`, `index.css`)**:
  - Mengubah proporsi lebar Panel Pendamping mode *Berdampingan* dari `vw` (yang mengabaikan lebar sidebar) menjadi `%` proporsional (`40% / 49% / 58%`) dengan `overflow-x-auto` dan padding kompak agar kedua sisi rapi seimbang.
  - Menambahkan `flex-wrap` + `min-w-[240px]` pada header `JneRekapView` & `RekapToolbar` agar judul/tab tidak tergencet menjadi 1 kata per baris atau tertimpa filter saat layar dibagi dua.
  - Menambahkan `min-w-[880px]` pada tabel `RekapOrderViews` serta guardrail global `.wms-split-pane table.table-fixed` (`min-width: 820px`) di `index.css` agar kolom tabel (`Customer & Kurir`, `Produk`, `Aksi`) tidak pernah saling bertabrakan di mode split-screen.

---

## v2.30.1 — 25 November 2026
**Modul**: Penerimaan Produksi — Audit Hitung Ulang Multi-Batch & Google Sheet Sync (`src/services/gasProduksiSync.ts`, `gas/produksi_sheet.js`, `src/components/penerimaan/AuditHitungUlangTab.tsx`, `src/components/penerimaan/ProduksiSpreadsheetView.tsx`, `src/services/settings.ts`)
- **Perbaikan False-Alarm Multi-Batch Kedatangan Susulan (Kasus Kode `2678`)**:
  - **Deteksi Otomatis Batch Susulan (`hasPendingFollowUpBatch` / `recountPendingBatch`)**: Memisahkan item penerimaan yang sudah punya `recount_qty` (batch lama) vs item baru (`recount_qty == null`) di `gasProduksiSync.ts` dan `AuditHitungUlangTab.tsx` agar audit batch lama tidak lagi diadu dengan total gabungan baru.
  - **Proteksi Formula Google Sheet (`gas/produksi_sheet.js`)**:
    - `TOTAL HITUNG ULANG` menampilkan `"<sum> (Parsial)"` (amber) jika masih ada baris kosong atau batch susulan yang belum diaudit; otomatis berubah menjadi angka penuh saat seluruh baris selesai diaudit.
    - `SELISIH NOTA` menggunakan `ISNUMBER(TOTAL_HITUNG_ULANG)` sehingga saat audit masih parsial tetap membandingkan `TOTAL AWAL - QTY NOTA` (bebas false-alarm merah `-207`).
    - Baris dengan batch susulan menampilkan status **`BELUM LENGKAP`** (amber) alih-alih **`KURANG`** (merah), dan `LOG HITUNG ULANG` hanya mencantumkan tanggal batch yang benar-benar sudah diaudit + catatan jumlah pcs batch baru yang belum diaudit.
  - **UX Audit Susulan di WMS (`AuditHitungUlangTab.tsx`)**:
    - Kode dengan kedatangan susulan otomatis berstatus **`Susulan +qty`** (muncul di filter *Belum / Perlu Audit*), menampilkan banner peringatan di workspace beserta tombol 1-klik **`+ Gabungkan Batch Baru`** dan badge `+qty baru` pada tiap varian, serta menyimpan `audited_dates` di `saveRecountAuditRecord`.

---

## v2.30.0 — 24 November 2026
**Modul**: Tugas Picking (`PickingTasksView.tsx`, `supabase.ts`, `scannerOutboxService.ts`, `types.ts`) + Upgrade Skill (`.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md`)
- **Riwayat Tugas Picking Lengkap (Paginated On-Demand + Pencarian Arsip Cloud + Tail-SJ Guard)**:
  - Menangani kasus tampilan awal hanya memuat ~10 SJ terbaru (akibat 4 SJ besar 24 Nov 2026 berisi 794 baris yang memenuhi batas `limit=800`, sementara seluruh 8.794 baris riwayat tetap aman di database).
  - Meningkatkan halaman awal menjadi `1.000` baris terbaru + seluruh tugas aktif (`status=neq.SELESAI`) disertai **Tail-SJ Boundary Guard** agar SJ pada batas halaman tidak pernah terpotong.
  - Menambahkan tombol **"Muat Riwayat Lebih Lama (+1.000 Baris)"** (`fetchPickingListHistoryPageSupabase`), pencarian arsip otomatis ke database (`searchPickingListHistorySupabase`, debounce 400ms, min. 3 karakter), serta menghapus batas potong `.slice(0, 100)` pada daftar kartu SJ.
- **Multi-Lokasi Split Picking (Ambil 1 SKU dari >1 Lokasi Rak)**:
  - Menambahkan struktur `pick_splits` (`PickingSplitAllocation[]`) yang mendukung pengambilan 1 SKU dari beberapa rak sekaligus (mis. `1 pcs A001` + `1 pcs A002`) melalui 4 jalur: **strip inline `- / +` per rak** pada kartu SKU, **scan barcode `#LOK` bergantian**, tombol **`Ambil Pas` smart auto-split** mengikuti ketersediaan stok rak, serta **editor Multi-Lokasi di modal Edit Item**.
  - Saat SJ diselesaikan (online maupun outbox offline), `buildOutLogEntriesForPickingItem` otomatis mencatat baris mutasi `#OUT` di `log_produk` secara **terpisah per lokasi rak** (tetap patuh anti-double `#OUT` delta) dan menyimpan ringkasan multi-rak (`A001 (1), A002 (1)`) di `picking_list.lokasi`.
- **Atribusi Picker Per-Produk / Per-Split pada Picking Kolaboratif**:
  - Memperbaiki alur join/leave (`claimOrJoinPickingSJSupabase`, `leavePickingSJSupabase`), sync realtime per-item (`syncSinglePickingItemRealtimeSupabase`), dan penyelesaian SJ (`completePickingSuratJalanSupabase`, `syncAllPickingOutboxBatches`) agar **setiap SKU & split rak mencatat nama operator yang benar-benar mengambil barang tersebut** (mis. SKU1 oleh `Vina`, SKU2 oleh `Yesi` dalam 1 SJ yang sama — tidak lagi ditimpa seragam `"Vina, Yesi"` pada `picking_list.picker_name` maupun `log_produk.operator`).
  - Menampilkan badge atribusi picker per-SKU di kartu picking aktif, modal Rekap sebelum submit, dan modal Detail Rekap SJ Selesai.

---

## v2.29.2 — 24 November 2026
**Modul**: Keranjang Order Picking & Distribusi Picking (`src/components/inventory/InventoryPickingCartDrawer.tsx`, `src/components/InventoryView.tsx`, `src/components/PesananSaya/DistribusiPickingModal.tsx`, `src/types.ts`)
- **Filter Area Sumber Picking pada Keranjang Order**:
  - Menambahkan pemilih **Area Sumber Picking** (`Semua Area Normal`, `Warehouse`, `Blok F`, `Kolian`, `Aksesoris`, `Transit`, `Perbaikan`, `Anomali`) beserta jumlah SKU aktif per area di bagian atas `InventoryPickingCartDrawer`.
  - Saat area tertentu dipilih (mis. `Warehouse`, `Blok F`, atau `Perbaikan`), **Pencarian Cepat Produk**, **Impor CSV/Excel/Paste**, serta **Lokasi Rak & Qty item di Keranjang** otomatis hanya menampilkan produk, rak, dan stok dari area tersebut.
  - Meneruskan `source_area` ke `PengecekanSJDraft` dan `DistribusiPickingModal` (`isLocationEligibleForDraft`) agar seluruh hasil picking (Preview, Tugas Picking App, Pesan WA Grup, & Cetak A4) ketat mengikuti lokasi area yang dipilih — sementara Pengecekan SJ Distribusi Store normal (tanpa `source_area`) tetap menjaga aturan baku `isPickingEligibleForPengecekan` (Priority 1 & 2).

---

## v2.29.1 — 24 November 2026
**Modul**: Optimasi PostgREST Egress Lintas Layanan (`gasTarikanMD.ts`, `settings.ts`, `supabase.ts`, `gasManualShipment.ts`, `DistribusiStoreTab.tsx`, `QcPengerjaanTab.tsx`, `PickingTasksView.tsx`, `DashboardView.tsx`, `useInventoryStock.ts`, `App.tsx`) + Upgrade Skill (`.agents/skills/wms-supabase-egress-guardrails/SKILL.md`)
- **Audit & Perbaikan Kebocoran PostgREST Egress (`279.481 MB/hari`)**:
  - **`pengecekan_sj` (~14.5 MB selected / ~28.88 MB raw per fetch, 794 baris)**: Menambahkan SWR 60s, in-flight deduplication, dan **IndexedDB Delta Watermark Sync** (`pengecekan_sj_sync_watermark_v1` berbasis `updated_at` + `count=exact`) di `gasTarikanMD.ts` sehingga load ulang saat data tidak berubah hanya menarik **~150 byte**; menambahkan lazy-load di `QcPengerjaanTab.tsx` (hanya fetch saat `qcMode === 'MUTASI'`) serta cooldown 60s di `DistribusiStoreTab.tsx`.
  - **`wms_settings` (`392.7 KB`) & `recount_audit_results` (`112.9 KB`)**: Menambahkan watermark gate `updated_at` (~150B), snapshot cache lokal (`LS_SETTINGS_SNAPSHOT_KEY`), SWR 2 menit untuk `fetchRecountAuditMapFromCloud`, dan in-flight dedup di `settings.ts`.
  - **`PickingTasksView.tsx` Polling 60s (`279.4 KB/call`)**: Mengganti blind fetch `picking_list?limit=800` setiap 60s dengan **probe signature ringan ~200B** (`status=neq.SELESAI` + 1 row `created_at.desc`); full fetch hanya dijalankan saat signature berubah.
  - **`penerimaan_produksi` (`~780 KB`) & `manual_shipment` (`159 KB`)**: Menambahkan `fetchSupabaseWatermark` (`id` + `count=exact` untuk `penerimaan_produksi` karena tanpa kolom `updated_at`; `updated_at` + `count=exact` untuk `manual_shipment` dengan SWR 2m).
  - **`master_produk` (`~7.5 MB`), `stok_real_fisik` (`~1.2 MB`), & Throttling Event/KPI**: Menambahkan proteksi cooldown 6 jam (`wms_master_synced_cloud_count`, `wms_master_last_full_sync_at`) di `syncSmartLowEgressCache`, hidrasi memory cache di `useInventoryStock.ts` pada event `wms_full_locations_refreshed`/`wms_catalog_updated`, cooldown 90s antrean KPI di `DashboardView.tsx`, dan throttle 15s pada `checkNewStoreOrdersDelta` (`App.tsx`).
- **Continuous Skill Upgrade**:
  - Membuat skill baru `.agents/skills/wms-supabase-egress-guardrails/SKILL.md` dan memperbarui `GEMINI.md` (`§2`) serta `docs/memory/WMS_FEATURE_REGISTRY.md`.

---

## v2.29.0 — 24 November 2026
**Modul**: Renovasi Total Rekap Tagihan JNE (`src/components/JneRekapView.tsx`, `src/services/jneRekapService.ts`, `src/services/jneRekapParser.ts`, `gas/jne_tagihan_backend.js`, `src/services/permissions.ts`, `.agents/skills/wms-jne-rekap-guardrails/SKILL.md`)
- **Sinkronisasi 2 Arah Murni ke Google Sheets `JNEMember` (`gid=1026608111`)**:
  - Merombak `gas/jne_tagihan_backend.js` & `jneRekapService.ts` agar terhubung langsung ke tab operasional `JNEMember` (`1AvDc-u_mcxn3WwW6CV4WYfq05sWl4opdLJ2oC7SUP1k`, kolom `A..K`: `No`, `Cnote No`, `Deskripsi pengiriman`, `Services`, `Receiver Name`, `Destination`, `Shipper Name`, `Amount`, `Tanggal Pengiriman`, `Agen`) lengkap dengan fallback baca JSON `gviz` bila endpoint GAS sedang sibuk.
  - Menjaga presisi format sel GSheet: `Cnote No` diformat `@` teks sebelum tulis agar angka `0` di depan (`0137900...`) tidak terpotong, `Services` dipertahankan utuh (`CTC23`, `REG23`, `CTCYES23`, `YES23`), `Amount` disimpan sebagai angka berformat `"Rp   "#,##0`, dan `Tanggal Pengiriman` disimpan sebagai objek `Date` (`dd/mm/yyyy`).
  - **Kolom D (`Deskripsi pengiriman`) 2-Way Safe**: Mendukung klik langsung (*inline spreadsheet edit* + tombol `Enter` simpan & otomatis turun ke baris berikutnya) serta **Isi Kolom D Massal**, menulis spesifik ke sel `D{baris}` di GSheet tanpa merusak kolom lain maupun menimpa isi Kolom D existing saat import resi baru.
- **4 Jalur Penambahan Data & AI Vision Parser dengan Tabel Staging**:
  - Mendukung **Import Excel/CSV (`.xlsx/.xls/.csv`)**, **Lampiran Gambar / Screenshot (`.png/.jpg/.webp` & `Ctrl+V` langsung di halaman menggunakan Gemini Vision `/api/ai` + fallback OCR)**, **PDF (`.pdf`)**, **Input Manual Satuan**, dan **Tempel Baris Spreadsheet**.
  - Seluruh hasil ekstraksi masuk ke **Tabel Pratinjau (Staging)** dengan deteksi status `BARU` vs `ADA` di GSheet serta sel yang bisa dikoreksi sebelum disimpan.
- **Aksi Edit Lengkap & Hapus Baris GSheet untuk Admin & Warehouse + Standar UI 2-Mode**:
  - Menambahkan helper `canManageJneRekap` di `src/services/permissions.ts` serta endpoint `updateRecord` dan `deleteRecords` (penghapusan blok *bottom-to-top* aman indeks) khusus akun **Admin & Warehouse**.
  - Merombak `JneRekapView.tsx` mengikuti standar WMS 2-Mode (`Tabel` Desktop + Compact List-Table Mobile zero horizontal scroll & `Kartu` Single-Elevation), `AppActionSheet` (`1 Primary CTA + ⋯`), tab kategori swipeable, dan paginasi cepat.

---

## v2.28.2 — 23 November 2026
**Modul**: Tugas Picking Completion & Outbox Sync (`src/services/supabase.ts`, `src/services/scannerOutboxService.ts`) + Upgrade Skill & SOP Agen (`.agents/skills/`, `GEMINI.md`, `docs/memory/`)
- **Fix Bug Baris Terakhir Nyangkut `SEDANG PICKING` saat Selesai SJ (`TO.OMP.26.11.00356`)**:
  - Memperbaiki `completePickingSuratJalanSupabase` dan `syncAllPickingOutboxBatches` agar update per-item ke `picking_list` tidak lagi berjalan serial 1-per-1 yang lambat dan rentan terputus di item terakhir: kini memakai **bounded parallel chunks (`CONCURRENCY = 8`) + retry 1x** serta **mandatory SJ-wide safety sweep (`no_sj=ilike.<SJ>&status=neq.SELESAI` → `SELESAI`)** sehingga mustahil ada baris tertinggal/terduplikasi nyangkut.
  - Membersihkan 1 baris nyangkut pada `TO.OMP.26.11.00356` (`id=1795437550660065`, SKU `F26ITO811BN`, `qty_picked=0`) di Supabase menjadi `SELESAI` (total 66/66 baris kini konsisten `SELESAI`, `78 / 80 pcs`, dan sisa `2 pcs` siap diambil melalui fitur `Lanjutkan Sisa`).
- **Continuous Skill Upgrade untuk Seluruh Agen Coding**:
  - Menanamkan skill guardrail baru `.agents/skills/wms-picking-completion-sync-guardrails/SKILL.md` (invarian completion SJ-wide sweep, Lanjutkan Sisa Picking, live `stok_real_fisik` regeneration, & anti-double `#OUT` delta).
  - Menyelaraskan `.agents/skills/pre-task-sync/SKILL.md`, `.agents/skills/auto-deploy/SKILL.md`, `GEMINI.md` (`§3`, `§5`, `§14`), dan `docs/memory/WMS_FEATURE_REGISTRY.md` agar setiap temuan perbaikan bug maupun fitur baru wajib memperbarui skill & memori permanen sebelum rilis.

---

## v2.28.1 — 23 November 2026
**Modul**: Supabase Core (`supabase.ts`), Kapasitas Rak (`rackCapacityService.ts`), Putaway (`putawayService.ts`), Denah 3D (`Warehouse3DVisualTab.tsx`), Alur Sistem (`SystemWorkflow.tsx`)
- **Fix `Error fetching system docs: TypeError: Failed to fetch` & Optimasi Egress `wms_system_docs`**:
  - Mengubah `getSystemDocs(sectionId?)` agar mendukung filter langsung per `section_id` (`section_id=eq.<key>&limit=1`) dengan SWR cache memori 60 detik serta fallback non-fatal (`console.warn`) saat jaringan terganggu.
  - Memperbarui seluruh pemanggil (`fetchRackCapacityConfig`, `fetchPutawayTasks`, `Warehouse3DVisualTab`, `SystemWorkflow`) agar hanya mengambil 1 dokumen targetnya masing-masing (tidak lagi menarik seluruh 100 dokumen besar `wms_system_docs` termasuk arsip Live Chat & audit recount setiap kali Dashboard dibuka).

---

## v2.28.0 — 23 November 2026
**Modul**: Tugas Picking (`PickingTasksView.tsx`, `supabase.ts`, `scannerOutboxService.ts`, `types.ts`) & Dashboard Utama (`DashboardView.tsx`)
- **Fitur Lanjutkan Sisa Picking (`Lanjutkan Sisa`) + Regenerasi Lokasi Live + Anti-Double `#OUT`**:
  - Menambahkan tombol **"Lanjutkan Sisa (N)"** pada kartu SJ berstatus `SELESAI (SEBAGIAN)` / `SELESAI (0 PCS)` (dan di footer modal `Detail Rekap`) yang dapat diklik oleh siapa pun yang memiliki akses Tugas Picking.
  - **Mode Sisa-Saja (Zero Double Picking)**: Saat sesi lanjutan dibuka, item yang sudah 100% terambil di sesi awal otomatis disembunyikan dan item parsial hanya menampilkan sisa kekurangannya (`0 / Sisa Pcs`, hero badge `AMBIL SISA N PCS`, dengan proteksi floor `prev_qty_picked` sehingga hasil sesi awal tidak bisa terhapus/ter-reset ke 0).
  - **Regenerasi Lokasi Rak Live Terupdate**: Menambahkan `reopenRemainingPickingSJSupabase` & `pickPrimaryFreshWarehouseLocation` di `src/services/supabase.ts` yang otomatis memanggil `fetchStockForSkus` langsung dari `stok_real_fisik` untuk memperbarui lokasi rak terbaru (tidak memakai lokasi lama yang berpotensi basi), ditambah tombol **Refresh Lokasi** on-demand di header sesi picking aktif.
  - **Proteksi Anti-Double Deduction `log_produk`**: Menambahkan `fetchLoggedOutQtyBySkuForSj` di `src/services/supabase.ts` dan menyelaraskan `completePickingSuratJalanSupabase` serta `syncAllPickingOutboxBatches` (`scannerOutboxService.ts`) agar penyelesaian sesi lanjutan hanya mencatat selisih tambahan (`delta OUT`) yang baru terambil ke `log_produk`.
  - Menambahkan broadcast realtime `sj_reopened` dan pembersihan otomatis `wms_completed_sjs_set` agar SJ lanjutan langsung sinkron lintas perangkat tanpa kembali ke status `SELESAI`.
- **Penyelarasan Tabel "Mutasi Stok Terkini" di Dashboard Utama (`DashboardView.tsx`)**:
  - Memindahkan kartu **Mutasi Stok Terkini** menjadi panel lebar penuh di bawah baris 2-kolom `Jadwal & Agenda` + `Proyek Berjalan`, dengan tampilan tabel seragam persis `MutasiLogView.tsx` (Desktop 7 kolom: `Produk & SKU`, `Tipe & Waktu`, `Invoice` + tombol salin + sumber WA/Web, `Area & Lokasi` + `AreaBadge`, `Qty`, live `Stok` rak, `Operator`; Mobile 4 kolom compact pas layar tanpa horizontal scroll).
  - Menggunakan lookup Master Produk (`resolveProductName` & `resolveProductDisplaySize` dengan `O(1)` `dashboardCatalogMap`) dan live `stockBySkuLocMap` sambil menjaga egress minimal (`limit=12`, menampilkan 10 log mutasi fisik terakhir).

---

## v2.27.0 — 22 November 2026
**Modul**: Manual Shipment & Alteration (`BulkUpdateSjModal.tsx`, `RekapToolbar.tsx`, `ManualShipmentTab.tsx`, `gasManualShipment.ts`, `orderChatNotificationService.ts`, `initialStoreFaq.ts`)
- **Fitur Input No. SJ DealPOS Massal (`SJ Massal`) untuk Produk Fulfillment Marketplace / Gudang**:
  - Menambahkan modal `BulkUpdateSjModal.tsx` (khusus Admin WH, akses via tombol outline netral **"SJ Massal"** beserta badge jumlah antrean di samping tombol primer **"Resi Massal"** pada `RekapToolbar.tsx`).
  - Menampilkan daftar lengkap **No. Pesanan** beserta rincian **produk aktif fulfillment Marketplace/Gudang** (`SKU`, nama & size resmi Master Produk via `lookupProductBySku`, `qty`, badge alter, status SJ) yang perlu dibuatkan No. SJ Delivery DealPOS.
  - Menyediakan filter `Belum Ada SJ` vs `Semua MKT`, filter **Store** (dengan hitungan pending per toko untuk mempermudah pembuatan 1 Transfer Order DealPOS per Store), pencarian bebas (`#order`, `SKU`, `nama produk`, `store`, `no SJ`), pilihan multi-baris + **Terapkan 1 No. SJ ke X Pesanan**, **Tempel SJ Berurutan**, **Salin Daftar Produk** (dikelompokkan per Store), serta tab **Import CSV & Template** (unduh template lengkap kolom rincian produk Marketplace + pratinjau validasi upload).
  - Menambahkan `bulkUpdateOrdersSjDealpos` di `src/services/gasManualShipment.ts` (update batch paralel ke Supabase + validasi tolak No. SJ yang sama dengan `no_transaksi_pengirim` kasir Store) dan `notifyBulkSjMarketplaceUpdatedToChat` di `src/services/orderChatNotificationService.ts` (notifikasi ringkasan terkelompok per Store di Live Chat WMS).
  - Menyelaraskan `pendingSjCount` dan filter `filterDealposSj` di `ManualShipmentTab.tsx` agar mengecualikan pesanan `batal` serta item `sold_out`/`cancelled` menggunakan `isMarketplaceFulfillmentItem`, dan menyinkronkan panduan role-aware di `src/data/initialStoreFaq.ts`.

---

## v2.26.0 — 22 November 2026
**Modul**: Manual Shipment, Alteration & Repair, Tugas Picking (`gasManualShipment.ts`, `ManualShipmentTab.tsx`, `AlterationRepairTab.tsx`, `PickingTasksView.tsx`, `supabase.ts`, `initialStoreFaq.ts`)
- **Auto-Create Tugas Picking untuk Item Fulfillment Marketplace / Gudang**:
  - Menambahkan `syncAutoPickingTaskForManualOrder`, `isMarketplaceFulfillmentItem`, dan `removePendingAutoPickingTask` di `src/services/gasManualShipment.ts`.
  - Setiap submit pesanan **Manual Shipment** yang memiliki item ber-fulfillment `Marketplace` (atau `Gudang`/`Warehouse`) dan setiap submit **Alteration & Repair** bersumber `Stok Gudang` otomatis membuat baris Tugas Picking di Supabase `picking_list` (kategori `Manual shipment/alter`) dengan agregasi qty per SKU, lookup nama & size Master Produk (`lookupProductBySku`), dan lookup live lokasi rak prioritas (`isWarehouseLocation` + `getPickingPriority`, mengecualikan Perbaikan & Anomali).
  - Sinkronisasi aman saat **Edit**, **Sold Out / Pulihkan**, **Batalkan**, dan **Hapus** pesanan: **hanya** memperbarui/menghapus tugas yang sudah ada & masih `PENDING` (`qty_picked = 0`). Tidak pernah membuat tugas picking baru secara retroaktif untuk pesanan lama maupun menimpa tugas yang sudah `SEDANG PICKING`/`SELESAI`.
  - Memperbarui klasifikasi kategori `MANUAL_ALTER` di `PickingTasksView.tsx` agar mencakup prefix `MS{KODE}-` dan `AR-`, menjaga guard `isStoreTujuan` agar tugas picking gudang tidak tertimpa label store, serta menyinkronkan event `wms_picking_list_updated` agar tab Tugas Picking keep-alive langsung termuat tanpa refresh.
  - Menyinkronkan panduan role-aware di `src/data/initialStoreFaq.ts` (perspektif terpisah Admin Gudang & Tim Store).

---

## v2.25.0 — 22 November 2026
**Fokus**: Fondasi Memori Permanen Global Semua Modul & Upgrade Full-Coverage Asisten AI WMS
- **Memori Permanen Global & Sinkronisasi Lintas Agen GitHub (`docs/memory/`, `docs/plans/`, `docs/PENDING_PLANS.md`, `GEMINI.md`, `tools/bump_version.cjs`)**:
  - Membuat `docs/memory/WMS_FEATURE_REGISTRY.md` (peta lengkap 25 modul tertanam WMS), `docs/memory/WMS_MODULE_CHANGELOG.md`, dan `docs/memory/AI_CAPABILITY_GAPS.md`.
  - Membuat dokumen handoff `docs/plans/PRD_PLAN_AI_FULL_COVERAGE_DAN_MEMORI_PERMANEN_SYNC.md` dan mendaftarkannya di `docs/PENDING_PLANS.md` (dengan relative link GitHub-portable) sebagai panduan eksekusi & verifikasi live untuk Antigravity.
  - Merapikan `GEMINI.md` agar ringkas (~11 KB, di bawah batas pemotongan 24 KB), menghapus duplikasi section, dan menetapkan protokol sinkronisasi memori 2 arah (**AI Studio <-> GitHub <-> Antigravity**).
  - Menambahkan validasi `permanentMemoryReady` dan `openAiCapabilityGaps` ke `tools/bump_version.cjs verify-release`.
- **AI Self-Reporting Capability Gap (`src/services/wmsAiGapReportService.ts`, `tools/pull_ai_dev_reports.cjs`)**:
  - Menambahkan penyimpanan backlog laporan tugas yang belum bisa dieksekusi AI ke Supabase (`wms_system_docs` -> `wms_ai_capability_gaps_index`) dengan SWR cache 60 detik, deduplikasi otomatis (`occurrences++`), dan batas 100 item hemat egress.
  - Membuat CLI `tools/pull_ai_dev_reports.cjs` untuk menarik backlog dari Supabase ke `docs/memory/AI_CAPABILITY_GAPS.md` serta mendukung `--resolve <GAP-ID> "<catatan>"`.
  - Menambahkan panel **Backlog Dev** di `WmsAiModal.tsx` (status toggle Open/Selesai, unduh `.md`) serta kartu konfirmasi laporan langsung di bubble chat AI.
- **Full-Coverage WMS AI Skills & Export CSV (`src/services/wmsAiExtendedTools.ts`, `src/services/wmsAiService.ts`, `src/utils/aiReportExporter.ts`, `src/components/ai/WmsAiModal.tsx`, `src/App.tsx`)**:
  - Menambahkan **10 tool baru** lintas modul: `query_wms_knowledge_and_sop`, `query_loading_dock_and_packing`, `query_distribusi_and_pengiriman`, `query_all_order_channels`, `query_so_and_putaway`, `query_store_help_tickets`, `get_executive_daily_summary`, `validate_items_against_master`, `open_wms_module_shortcut`, dan `report_ai_capability_gap`.
  - Menambahkan **Export CSV (`.csv` UTF-8 BOM)** dan **Export Markdown (`.md`)** melengkapi Excel (`.xlsx`) dan PDF (`.pdf`) pada tabel inline chat dan kartu laporan AI.
  - Menyambungkan `onNavigateToPage` dari `src/App.tsx` ke `WmsAiModal.tsx` untuk tombol pintasan navigasi modul 1 klik.

---

## v2.24.9 — 22 November 2026
**Modul**: Penerimaan Produksi (`ProduksiSpreadsheetView.tsx`, `PenerimaanProduksiView.tsx`)
- Mengganti dropdown filter SJ pada Riwayat Produksi tampilan Spreadsheet menjadi **Filter Range Tanggal** (`Dari s/d Sampai`) yang responsif: inline di Desktop dan Native Slide-Up Bottom Sheet dengan preset cepat (*Hari Ini*, *7 Hari*, *30 Hari*, *Bulan Ini*) di HP Seluler.

---

## v2.24.8 — 22 November 2026
**Modul**: Scanner Kamera Barcode (`CameraScanner.tsx`)
- Memperbaiki prioritas pemilihan kamera default agar **selalu otomatis memilih `camera 0` (kamera belakang utama)** saat dibuka, menyortir daftar dropdown berdasarkan prioritas kamera belakang utama, dan menyinkronkan `selectedCameraId` dengan track video aktif.
