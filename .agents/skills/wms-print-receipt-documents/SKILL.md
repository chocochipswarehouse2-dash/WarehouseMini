---
name: wms-print-receipt-documents
description: Unified operational document, print layout, thermal receipt, and WhatsApp broadcast standard for WMS Inventory covering (1) Picking List / SJ Cetak A4, (2) Picking List WA Grup, (3) Picking List Tugas Picking (Refill/SPS/Shopee), (4) Label Pengiriman Paket A6 (100x150mm), and (5) Cetak Ukuran Struk Kasir Thermal (58mm/60mm & 80mm). Activate whenever creating, modifying, or reviewing print templates, @media print styles, QR codes, receipt modals, or WA Picking broadcast messages.
---

# WMS Operational Documents, Print & Picking WA Unified Standard

All 5 operational outputs in WMS Inventory (**Picking List / SJ Cetak A4**, **Picking List WA Grup**, **Picking List Tugas Picking**, **Label Pengiriman Paket A6**, and **Cetak Ukuran Struk Kasir 58mm/80mm**) MUST follow a single unified data-enrichment, sorting, and visual layout standard across all modules (`ManualShipmentTab`, `AlterationRepairTab`, `ReturBarangTab`, `IGLiveTab`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `SuratJalanPeminjamanView`, and `PickingTasksView`).

---

## 1. The 5 Unified Operational Formats Matrix

| No | Format Name | Media / Dimensions | Primary Modules | Core Purpose |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Picking List / SJ Cetak A4** | `A4 Portrait` (`210mm x 297mm`, margin `4mm 6mm`) | Manual Shipment, Retur Barang (`RTR-`), IG Live, SPS, Tugas Picking, Marketplace | Physical multi-order or single-SJ rack checklist for warehouse pickers & QC |
| **2** | **Picking List WA Grup** | WhatsApp Monospace + Tree Format via Fonnte API | Manual Shipment, Retur Barang, SPS (`generatePeminjamanGroupMessage`), Refill (`generateRefillPickingGroupMessage`) | Instant mobile picking broadcast to Warehouse WhatsApp Group |
| **3** | **Picking List Tugas Picking** | Interactive Web / Scanner View + Print (`PickingTasksView.tsx`) | Refill Store, SPS Peminjaman, Shopee / Marketplace Queue | Real-time queue synced with `#OUT [invoice_picking]` WA/Scanner mutations |
| **4** | **Label Pengiriman Paket A6** | `100mm x 150mm` (`h-[148mm] max-h-[148mm]`) Thermal Sticker | Manual Shipment, Retur Barang (`RTR-`), IG Live, **Semua Marketplace (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab` -> Website & WooCommerce via `OnlineLabelA6PrintArea.tsx`)** | Outer parcel shipping sticker with local QR (`tracking_no \|\| order_no`), Courier, Source Badge, `#daily_seq_no`, Recipient/Sender, and Item Table |
| **5** | **Cetak Ukuran Struk Kasir** | `58mm/60mm` (Mini POS 6cm) & `80mm` (Standard POS 8cm) Roll | `SuratJalanAlterReceiptModal`, `AlterationRepairReceiptModal`, Thermal Picking | Rangkap 2 physical handover receipt (Store $\leftrightarrow$ Warehouse / Penjahit) |

---

## 2. Shared Data Enrichment & Filtering Rules (Mandatory Across All 5 Formats)

Before rendering any of the 5 formats, the data pipeline MUST enforce the exact same 4 rules:

1. **Active Item Filtering**:
   - Exclude any item marked `is_sold_out` / `status === 'sold_out'` or `cancelled` from active picking totals, or explicitly render Qty as `0` with strikethrough on historical receipts.
2. **Retur Barang (`RTR-`) Isolation Rule**:
   - In `ReturBarangTab` (`PusatResolusiView`), **Label A6**, **Picking List A4**, and **Picking WA Grup** MUST ALWAYS render `produk_pengganti` (Replacement Items), NEVER `produk_pesanan` (returned items).
3. **Live Location Enrichment & Picking Prioritization Hierarchy**:
   - Enrich every SKU against `stok_real_fisik` (`fetchStockForSkus`) and sort candidate locations strictly by priority:
     - **Priority 1**: `Warehouse` (`A001`–`D100`) + `Aksesoris` (`BELT`, `CARD`, `GIFT`, `BOX`) + `Transit` (`X` / `TRANSIT`)
     - **Priority 2**: `Kolian` (`R0...`, `V0...`, `Z0...`)
     - **Priority 3**: `Blok F` (`TIKTOK`, `SHOPEE`, `STUDIO`)
     - **Priority 4 (Fallback)**: Empty / `Belum Ada Rak`
     - **Store Fulfillment Override**: If `item.fulfillment` is a Store (not `Warehouse`/`Gudang`/`Marketplace`), display the **Store Code** (`getStoreCode(ful)`, e.g., `MKG`, `CPJ`, `LVT`) instead of a warehouse rack.
     - **STRICTLY EXCLUDED**: Never recommend `Perbaikan` (`CC...`, `PMK...`, `DF...`) or `Anomali` locations for picking.
4. **Clean Product & Size Formatting**:
   - Strip redundant size suffixes from `nama_produk` (`cleanProductName`) and resolve `size` cleanly (`resolveProductDisplaySize` / `extractSizeFromSku`) so `Nama Produk`, `Size`, and `SKU` never duplicate or collide.

---

## 3. Detailed Specification per Format

### Format 1: Picking List / SJ Cetak A4 (`210mm x 297mm`)
- **Print CSS Isolation & Anti-Kebocoran Keep-Alive (`src/utils/printSessionGuard.ts`, `v2.61.4` → `v2.69.2`)**:
  - `@page { size: A4 portrait; margin: 10mm 8mm; }` dan named page `@page wms-a4-page { size: A4 portrait; margin: 10mm 8mm; }` (via `A4_PRINT_PAGE_STYLE` + class `.wms-a4-print-root`) **WAJIB** disuntikkan eksplisit pada setiap dokumen A4 (`checklist`, `picking_sj`, `handover_sj`, `summary` di `OnlineMarketplaceTab`, `ShopeeTab`, `TikTokTab`, `ManualShipmentTab`, `IGLiveTab`, `ReturBarangTab`), **tanpa** override global `@media print { @page { margin: 0; } }` di `src/index.css` agar margin halaman ke-2 s/d ke-N tetap seragam `10mm 8mm`.
  - **Standar Lembar Ceklis Admin A4 (`OnlineChecklistA4PrintView.tsx` & `IGLiveTab` `checklistA4`, `v2.69.2`)**:
    1. Kolom **`Ekspedisi`** **WAJIB dipisah** dari kolom **`No. Pesanan & Resi`** dan diberi warna font kontras tinggi via **`getCourierPrintColorStyle(courierGroup, courierName)`** (`Instan` merah tua, `Same Day` oranye tua, `JNE` hijau tua, `SPX` biru royal, `J&T` ungu, `SiCepat` teal, `AnterAja` magenta, `Ninja/IDX` indigo, ekspedisi lain via hash warna deterministik `printColorAdjust: 'exact'`).
    2. Antar pesanan wajib diselingi **1 baris jeda tipis (`height: 5px`, `#e2e8f0`)** di dalam `<tbody>` pesanan untuk memisahkan tiap `No. Pesanan`.
    3. **Judul dokumen, metadata batch/urut, & header kolom** wajib berada di dalam `<thead>` (`display: table-header-group !important`) agar **berulang otomatis di setiap halaman cetak** (hal. 1, 2, 3, dst.), demikian pula header SJ Picking A4 (`picking_sj`).
  - **LARANGAN MUTLAK `<style>@media print` UNCONDITIONAL DI TAB KEEP-ALIVE**: Karena Desktop Multi-Tab Keep-Alive (`App.tsx`) dan Visited-Tab Keep-Alive (`PesananSayaView.tsx`) menjaga tab tersembunyi tetap ter-mount (`display: none` TIDAK menonaktifkan tag `<style>`), setiap modul yang mencetak via `window.print()` (`LabelPaketTab`, `LabelCustomTab`, `ManualShipmentTab`, `IGLiveTab`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `ReturBarangTab`) **WAJIB**:
    1. Hanya me-render `<style>@media print { @page ... }</style>` saat sesi cetaknya benar-benar aktif (`isTabActive && printPayload` atau `isPrintingActive`).
    2. Memanggil `claimPrintSession(sourceId)` sebelum mencetak dan mendaftar `subscribePrintSessionClaim(sourceId, clearFn)` agar tab/halaman keep-alive lain otomatis melepas `printPayload`/`<style>` A6 (`100×150mm` / `105×148mm`) sebelum `window.print()` berjalan — mencegah halaman A4 di Firefox/Chrome menyusut jadi kotak `105×148mm` di pojok kiri atas dan memotong kolom kanan.
  - High-contrast pure monochrome (`#000000` text and `1px solid #000` borders on `#ffffff` background); `src/index.css` wajib mereset `#root, #root > div, main, .min-h-screen` (`min-height: 0; background: #fff`) dan `.wms-split-pane { container-type: normal }` saat `@media print` agar bebas latar abu-abu & bebas halaman kosong ke-2.
- **Header Block & Universal Shopee-Standard QR Code (`#OUT [invoice_picking]`)**:
  - **MANDATORY ACROSS ALL SJ PICKING A4 DOCUMENTS** (Shopee, TikTok, Website/WooCommerce, IG Live, Manual Shipment Batch & Satuan/Massal, Refill/SJ Pengiriman di `DistribusiPickingModal` & `FulfillmentRefillModal`, SPS Peminjaman di `PeminjamanView`, Retur Barang di `ReturBarangTab`, dan tombol universal `Cetak SJ` di `PickingTasksView`):
    - **WAJIB** menggunakan generator QR lokal (`QRCode.toDataURL` dari package `qrcode`) — **DILARANG** memakai URL eksternal `api.qrserver.com`.
    - **WAJIB** menyamakan `invoice_picking` (`WA...`) dengan baris `picking_list` di Tugas Picking via `ensurePickingInvoiceForSjSupabase(no_sj, tujuan, items?)` atau `ensureManualBatchPickingTaskOnce` (khusus Manual/Alter) sehingga tidak membuat duplikat tugas maupun mereset progres saat cetak ulang.
    - Pada `ManualShipmentTab`, `Cetak Picking A4` merender header QR per kelompok batch (`pickingBatchGroups`: `BATCH: MS-...`, `URUT: #...`, `INVOICE PICKING: WA...`, QR `#OUT WA...`), sekaligus Label A6 ikut menampilkan penanda `#daily_seq_no · batch_id` bila sudah terbit.
    - **Payload QR & Label Kotak Standar**: Encode tepat `#OUT [invoice_picking]` di dalam kotak bingkai hitam kanan atas (`width: 125–132px`) dengan label `Scan WA:` + teks monospace `#OUT [invoice_picking]`, serta baris `INVOICE PICKING: [invoice_picking]` pada header kiri.
    - Untuk fungsi print berbasis popup `window.open` yang `async`, **WAJIB** membuka `window.open('', '_blank')` secara sinkron SEBELUM `await` agar tidak pernah diblokir popup blocker browser.
- **Pengecualian SJ Penerimaan & Cetak Selektif di Pengecekan SJ (`DistribusiStoreTab` & `DistribusiPickingModal`)**:
  - Surat Jalan Pengecekan bertipe **Penerimaan** (`tipe_import === 'Penerimaan'` atau tujuan ke `Warehouse` / `Gudang` / `Pusat`) **DILARANG** memunculkan tombol Picking maupun dicetak sebagai SJ Picking A4 (inbound putaway tidak melalui alur Picking & Cetak SJ keluar). Seluruh tombol/aksi Picking satuan maupun massal di Antrean Draft & Riwayat Pengecekan wajib menyaring hanya SJ bertipe `Pengiriman`, serta `DistribusiPickingModal` mengecualikan kelompok `isPenerimaanDraft` secara otomatis.
  - Pada mode massal (`> 1` SJ Pengiriman) di tab **Cetak Kertas (`DistribusiPickingModal`)**, operator **WAJIB** dapat memilih **cetak salah satu** (`Cetak SJ Ini Saja (<no_sj>)` untuk SJ yang sedang dipratinjau), memilih sebagian SJ lewat checkbox `Pilih SJ yang Akan Dicetak` (`Pilih Semua` / `Hanya SJ Aktif`), maupun mencetak semua SJ Pengiriman terpilih sekaligus.
- **Stok Store Fallback Print Rule (WAJIB di SJ Picking A4 & Lembar Ceklis Admin A4)**:
  - Pada seluruh kanal **Pesanan Saya** (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `IGLiveTab`, `ManualShipmentTab`), apabila stok gudang untuk suatu SKU kosong atau kurang dari kebutuhan (`avail.warehouseTotalQty < qty`) sementara terdapat stok toko (`avail.storeStocks.length > 0`), kolom **Lokasi / Lokasi Rak** pada **BOTH** **Lembar Ceklis Admin A4** DAN **SJ Picking A4** wajib menampilkan baris sekunder `Store: BTS [1], CPJ [2], LVL [3]` di bawah info lokasi gudang (kecuali pada baris `STORE` fulfillment eksplisit atau item `SOLD OUT` / status selesai/batal).
- **Instruksi Alteration & Repair Wajib Tampil di Seluruh Lembar Picking & SPK (`alterationUtils.ts`)**:
  - Setiap pesanan yang mengandung permintaan **Alteration**, **Repair**, atau **Alteration & Repair** (baik pesanan gabungan Manual Shipment maupun pesanan standalone `AR-*`) **WAJIB** menggunakan helper terpadu `getItemAlterationSummary(order, item)` dan `getOrderAlterationPhotos(order)` agar `alteration_detail` maupun `repair_detail` (termasuk fallback `alteration_repair_data`) selalu tampil eksplisit beserta arah **`→ MEJA PENJAHIT`** di seluruh dokumen: **Picking List A4 utama (`PICKING_A4` kolom SKU & Catatan)**, **Lembar Ceklis Admin A4 (`CHECKLIST_A4`)**, **SJ Picking Gudang A4 (`PICKING_SJ_A4` via `alterNotes`)**, **Picking WA Grup**, **SPK A6/A4**, dan **Struk SPK (`AlterationRepairReceiptModal`)**.
  - Foto lampiran Alterasi/Repair wajib diunggah dalam resolusi **HD (`1920px`, quality `0.85` via Google Drive, 0 byte egress Supabase)** dan dirender via `getHighResPhotoUrl` (Google Drive thumbnail `=s2400` di `PhotoLightboxModal` dengan kontrol Zoom + carousel + tautan Google Drive langsung).
- **Standard Table Columns**:
  - `No` (`4%`) | `No. Pesanan & Resi / DealPOS` (`15%`, `font-mono`) | `Opsi Pengiriman` (`12%`) | `Nama Penerima & HP` (`15%`) | `Lokasi Rak / Store` (`10%`, bold `font-mono` shaded `bg-gray-50`) | `SKU & Nama Barang (+ Size & Instruksi Alter/Repair)` (`25%`) | `Qty` (`5%`, bold) | `Pick [ ]` (`4%`, physical checkbox `w-3.5 h-3.5 border border-black`) | `Catatan` (`10%`).

### Format 2: Picking List WA Grup (Fonnte Broadcast)
- **Unified Tree Structure (`src/utils/waPickingFormatter.ts` untuk Batch Picking)**:
  - **Peminjaman (SPS) & Refill Store** (`whatsapp.ts`):
    ```text
    1. 📦 *[Nama Produk Bersih]*
       ├ Size    : *[Size]*
       ├ SKU     : `[SKU]`
       ├ QTY     : *[Qty] pcs*
       └ 📍 Lokasi: *[Lokasi Rak Prioritas / Kode Store]*
    ```
  - **Batch Picking Marketplace, Manual Shipment, IG Live & Blok F** (`formatWaPickingBatchMessage` di `src/utils/waPickingFormatter.ts`, dipakai oleh `generateOnlinePickingWaMessage`, `generateManualPickingWaMessage`, `commitManualBatchPicking` Blok F, `generateIgLivePickingWaMessage`, & Blok F susulan di `pickingZoneAndAuditService.ts` sejak **`v2.88.1`**):
    - **Header ringkas**: Judul (`*PICKING [KANAL] · [KURIR]*`), `Batch:` / `SJ Blok F:` (monospace), `Urut: *#10*` (tunggal bila `seqStart === seqEnd`, bukan `#10 – #10`!) atau `*#10–#14*` + ringkasan pesanan/SKU/pcs, dan `Tag Scan Out WA: \`#OUT [invoice_picking]\`` (diulang di bagian bawah dengan label **`Tag Scan Out via WA Grup:`** bila item `>= 4` — **jangan** pakai kalimat ambigu seperti *"Selesai ambil? Scan tag:"*).
    - **2 Bagian Terpisah (DILARANG `📍 Rak STOK KOSONG` / `📍 Rak KOSONG (TERPAKAI BATCH LAIN)`)**:
      1. **`*AMBIL DI RAK (...)*`**: Dikelompokkan per lokasi prioritas dengan baris kosong pemisah antar rak & antar item; label lokasi dinamis (`📍 *Rak B039*`, `📍 *Koli R01*`, `📍 *Blok F · TIKTOK*`, `📍 *Transit · X*`, `📍 *OnProgress · NEW001*`).
      2. **`*⚠️ TIDAK ADA DI RAK (N pcs)*`**: Semua item tanpa lokasi rak nyata (`-`, `STOK KOSONG`, `TERPAKAI_BATCH_LAIN`) dipisah bersih beserta `Status:` (+ batch penahan jika terpakai batch lain) dan `Stok Toko: DPM (13)` (format kurung koma alami, bukan `DPM [13]`).
    - **Tree lines proporsional mobile (tanpa padding spasi sejajar)**: `├ Size: *M* · Qty: *1 pcs*` (otomatis menghapus duplikasi `(Size)` di akhir nama produk & tidak memunculkan baris `Size` bila `-`), `├ SKU: \`...\``, `├ Split:` (bila multi-rak), `├ Urut:` (hanya bila `totalOrders > 1`), `├ ✂️ *ALTERATION* ... → Meja Penjahit` (wajib tampil bila ada `alterNotes`), `├ Kurang:` (bila parsial), dan `└` otomatis pada baris terakhir setiap item.
- **Header & Footer Metadata**:
  - Header: Document Title (`*🚨 PICKING LIST [MODUL]*` / `*PICKING [KANAL] · [KURIR]*`), Document ID (`No. Pesanan` / `No. SJ` / `Batch` in backticks), Store/Customer info (untuk dokumen satuan), PIC/Date/Time (`WIB`), Operator, dan `Scan WA` / `Kode Antrian` (`invoice_picking` if applicable).
  - Summary: `📋 *DAFTAR ITEM UNTUK PICKING ([X] Item / [Y] Pcs):*`
- **Role & State Rule (`ManualShipmentTab` & `AlterationRepairTab`)**:
  - **Prinsip 2-Cetak + Penanda Batch**: Di `ManualShipmentTab`, pesanan tetap di `Baru` hingga **Picking List A4 (`is_picking_printed`) DAN Label Paket A6 (`is_label_printed`)** keduanya tercetak, sambil mengunci **Batch Pesanan (`batch_id`, `#daily_seq_no`)** sebagai penanda bersama di A4 maupun A6.
  - **`Cetak Picking A4` Auto-Kirim 1x ke Tugas Picking App**: Saat Admin klik `Cetak Picking A4`, item Gudang/Marketplace otomatis dikirim ke `picking_list` via `ensureManualBatchPickingTaskOnce` (dilindungi anti-kirim 2x pada cetak ulang/klik ganda). Mengirim Picking WA Grup tetap opsional (via modal `Ceklis / Batch` atau helper) dan tidak menggantikan 2-step physical print.

### Format 3: Picking List Tugas Picking (`PickingTasksView.tsx`)
- **Dual Identifier Standard (`no_sj` + `invoice_picking`) & Universal `Cetak SJ`**:
  - Always display both **`no_sj`** (Business Document ID, e.g., `26.10.00010`) AND **`invoice_picking`** (Unique Queue Registration ID, e.g., `WA20261003IZZO`, plus its scannable QR Code).
  - **Hard Constraint**: `#OUT [invoice_picking]` WA scans and web scanner actions correlate strictly via `invoice_picking`.
  - Tombol **`Cetak SJ`** tersedia di semua kartu antrean aktif (`!isDone`, bukan hanya `SPS`) dengan format seragam A4 ber-QR lokal `#OUT [invoice_picking]`.
- **Full Location Visibility**:
  - Display ALL valid warehouse locations for each SKU simultaneously (grouped and badged by Priority 1 $\rightarrow$ Priority 2 $\rightarrow$ Priority 3 with live rack quantities) so the picker has immediate fallback visibility if Priority 1 rack stock is insufficient.

### Format 4: Label Pengiriman Paket Thermal A6 (`100mm x 150mm`)
- **Print Container**:
  - `@page { size: 100mm 150mm; margin: 0mm; }`
  - Isolated print root: `#manual-shipment-print-area` / `#iglive-print-area` / `#online-label-a6-print-area` (`OnlineLabelA6PrintArea.tsx` untuk **Shopee**, **TikTok & Tokopedia**, **Website**, & **WooCommerce**).
  - Outer frame: `w-[100mm] h-[148mm] max-h-[148mm] border-[2px] border-black p-2.5 box-border bg-white text-black flex flex-col justify-between overflow-hidden`.
  - **Proteksi Wajib `.wms-a6-label-sheet` / `.wms-a6-label-frame` / `.wms-a6-clip` (`v4.19.7`)**: Aturan `@media print` global di `src/index.css` mereset `.overflow-hidden, [class*="overflow-"]` menjadi `height: auto !important; overflow: visible !important; border: none !important;` untuk membuka overlay modal. Oleh karena itu setiap template Label A6 (`ManualShipmentTab`, `OnlineLabelA6PrintArea`, `LabelPaketTab`, & SPK `100x150`) **WAJIB** menggunakan class `.wms-a6-label-sheet` (kunci `height: 148mm; overflow: hidden; width: 100%`), `.wms-a6-label-frame` (kunci `border: 2px solid #000`), dan `.wms-a6-clip` pada wrapper tabel produk; serta `#root > div` di `@media print` memakai `display: block !important` agar `flex-row` shell tidak menyisakan ruang kosong di kanan. Blok `Dari / Pengirim` wajib 2 baris (`PIC` & `Telp` di bawah nama pengirim), tabel produk wajib `table-fixed` + padding horizontal antar kolom & normalisasi `Default` → `-`, dan badge `#daily_seq_no` / `batch_id` bertumpuk 2 baris agar kode batch tidak terpotong di tengah kata.
- **Mode Dual `LabelPaketTab` (Warehouse vs `Layanan Store -> Label Paket`, `v4.20.0`)**:
  - **Warehouse (`CetakLabelView` -> `Label Paket`)**: `<LabelPaketTab />` tanpa props memakai ID otomatis `PKG-YYYYMMDD-XXXX` + tombol `Acak Ulang`, isolasi cetak `cetak_label_paket` / `#print-area-paket`, dan pengirim bebas (`CHOCOCHIPS` default).
  - **Store (`StoreServicesHubTab` -> `StoreLabelPaketSection`, sub-tab `label_paket`, `v4.20.0` → `v4.25.0`)**: memakai `<LabelPaketTab mode="store" ... />` dengan **2 sub-tampilan kapsul (`Buat Label | Histori Label`)** dan **single print area owner** `<LabelPaketA6PrintArea printAreaId="print-area-paket-store" />` (`printSessionKey="store_label_paket"`, terdaftar di `src/index.css` `@media print`, dipakai bersama oleh antrean `Buat Label` maupun `Cetak Ulang` dari `Histori Label`).
    - **ID Paket & Nama PIC Store wajib diisi manual** (tanpa auto-generate & tanpa `Acak Ulang`; PIC Store divalidasi `isStoreOrOutletName()` agar staf mengetik nama pribadinya sendiri bukan nama toko, **dipertahankan di form** setelah tambah antrean, dan **DILARANG KERAS dirender pada markup cetak A6 `LabelPaketPrintArea.tsx`** — hanya masuk ke rekap histori, filter, detail, & CSV export). CSV mendukung alias `id_paket`/`no_sj`/`no_nota`/`kode_paket` & `nama_pic_store`/`pic_store`/`pic`, menandai `ID kosong`/`PIC kosong`, dan menyediakan bar 1-klik `Terapkan PIC`.
    - **Nama & No. Telp Pengirim** otomatis mengikuti akun Store login (`userAssignedStore` + `getStoreContact().no_wa` -> `session.no_hp` -> 1x guarded `wms_users`) dan terkunci (`readOnly`) untuk akun Store bila terisi (Admin/Warehouse mendapat dropdown `Pilih Store Pengirim` berbasis `ResponsiveSelect` dan tetap dapat mengedit bebas).
    - **Isolasi Ketat per User Login (`store_label_paket_history` & `store_label_address_book`)**: Histori input (`Simpan ke Histori` / `Simpan & Cetak A6` / `Cetak Ulang` / `Edit` / `Duplikat` / `Hapus`) dan **Auto-Fill** di mode Store terisolasi berdasarkan `username` login di **Supabase B** (fallback `wms_system_docs`). Admin/Warehouse default melihat `Data Saya` dengan toggle eksplisit `Semua Store` untuk histori lintas cabang, sedangkan Auto-Fill selalu terisolasi per akun login (termasuk admin). `CetakLabelView` (`mode="warehouse"`) tetap memakai `address_book` Supabase A (`gasDataAlamat.ts`).
    - **Proteksi Offline, Reload & Pindah Tab (`v4.25.2`)**: Draft form & antrean cetak otomatis tersimpan per `ownerUsername` di `localStorage` + IndexedDB (`wms_idb_store_label_drafts_v1`) lengkap dengan `beforeunload` guard. Saat offline, `Simpan & Cetak A6`, `Simpan ke Histori`, `Edit`, `Cetak Ulang`, dan `Simpan Auto-Fill` masuk ke **IndexedDB Outbox** (`wms_idb_store_label_history_outbox_v1` & `wms_idb_store_label_addr_outbox_v1`, terintegrasi `OfflineProtectionBar`), langsung tampil berbadge `Antre Sync`, cetak A6 tetap jalan, dan otomatis sync 1 batch saat kembali online.
  - **Anti-TDZ Lintas Chunk (`wms-store-chat`)**: Seluruh inisialisasi daftar Store (`getAllStoreContacts()`, `DEFAULT_OUTLETS`) di `StoreLabelPaketSection.tsx`, `StoreLabelPaketHistoryPanel.tsx`, & `DEFAULT_JASA_KIRIM` di `LabelPaketTab.tsx` wajib berada di dalam `useMemo` / `useState(() => ...)` / `useEffect`.
- **4-Zone Vertical Architecture**:
  1. **Zone 1 — Top Brand, Source & Courier Bar**: `CHOCOCHIPS` logo (`/logo.svg`, `h-[24px]`) + `#daily_seq_no` + badge kanal sumber (`SHOPEE` / `TIKTOK` / `TOKOPEDIA` / `WEBSITE` / `WOOCOMMERCE`) di kiri + bold uppercase `jasa_kirim` (`courier_raw` / `courier_group`) di kanan, separated by `border-b-[2px] border-black`. Resolusi label sumber WAJIB memprioritaskan `order_source === 'tokopedia'` lalu `order.marketplace` (serta prop fallback `marketplace`), baru mencocokkan substring `order_source` (`website_export`, `woocommerce_export`), agar pesanan Website & WooCommerce tidak pernah jatuh ke fallback `SHOPEE`.
  2. **Zone 2 — Recipient, Sender & QR Split Box**:
     - Left column (`flex-1 pr-2.5`): **Kepada / Penerima** (`18px` bold name, `14px` mono phone, `13px` address, `NOTE`) stacked above `border-t border-dashed border-black` **Dari / Pengirim** (`CHOCOCHIPS`, PIC, Telp / Store).
     - Right column (`w-[110px] border-l-[1.5px] border-black`): Centered **QR Code lokal** (`QRCode.toDataURL` dari `tracking_no || order_no` / `no_pesanan`, **dilarang** `api.qrserver.com`), diikuti `Resi` / `ID` (`font-mono`).
  3. **Zone 3 — Unboxing Warning Banner**: Full-width centered notice (`MOHON LAKUKAN DOKUMENTASI SAAT MEMBUKA PAKET`).
  4. **Zone 4 — Compact Product Table**: Columns `No.`, `Nama Produk` (resolve via `lookupProductBySku` + tag `[HADIAH]` / `[KEMASAN]`), `Size`, `SKU`, `Qty`, dan baris bawah `Total Item` (mengecualikan item kemasan kecuali order hanya berisi kemasan).

### Format 5: Cetak Ukuran Struk Kasir Thermal (`58mm/60mm` & `80mm` Roll)
- **Configurable Thermal Width & Font**:
  - Supports **58mm / 60mm** (Mini POS 6cm, default to prevent clipping on small printers) and **80mm** (Standard POS 8cm), persisted in `localStorage` (`wms_pos_printer_width`), with selectable font scale (`normal` / `large` / `xl`).
- **Rangkap 2 (2-Ply) Handover Architecture (`SuratJalanAlterReceiptModal`)**:
  - **Lembar 1 — Arsip Store Pengirim**: Retained by the store as dispatch proof.
  - **Lembar 2 — Ditempel pada Fisik Barang (Gudang / Penjahit)**: Attached to the physical parcel sent to Warehouse / Tailor.
  - Separated by a clear cut line (`✂️ POTONG DI SINI ✂️` with `border-dashed border-black`) and `page-break-after: always`.
- **Content Elements**:
  - Monochrome header, Order ID + QR Code (`65px` for 58mm, `90px` for 80mm), Origin Store $\rightarrow$ Destination Store/Warehouse, itemized list (with alteration instructions if applicable), and 2-column signature block (`Diserahkan Oleh` | `Diterima Oleh`).
