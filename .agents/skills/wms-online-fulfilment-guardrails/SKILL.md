---
name: wms-online-fulfilment-guardrails
description: Guardrails, Dual-Client Supabase B architecture, 10-tab lifecycle, 11-column desktop table invariants, Format 4 Thermal A6 shipping labels, and regression checklist for Modul Fulfilment Pesanan Online (Jalur C) across onlineFulfilmentService.ts, ShopeeTab.tsx, TikTokTab.tsx, OnlineMarketplaceTab.tsx, OnlineProcessBatchModal.tsx, OnlineImportPreviewModal.tsx, OnlineHandoverScanModal.tsx, OnlineReprintBatchModal.tsx, and OnlineLabelA6PrintArea.tsx. Activate whenever touching online marketplace orders or fulfilment.
---

# WMS Online Fulfilment Guardrails (Jalur C)

Panduan wajib untuk **SEMUA agen coding** yang menyentuh modul Fulfilment Pesanan Online (`src/services/onlineFulfilmentService.ts`, `src/components/PesananSaya/ShopeeTab.tsx`, `src/components/PesananSaya/TikTokTab.tsx`, `src/components/PesananSaya/OnlineFulfilment/*`, `tools/sql/fulfilment_online_jalur_c.sql`).

---

## 1. Arsitektur Dual-Client Supabase (Supabase A vs Supabase B)

1. **Supabase B (Khusus Fulfilment Online)**:
   - Default endpoint dikonfigurasi di `getFulfilmentSupabaseConfig()` (`VITE_FULFILMENT_SUPABASE_URL` / `VITE_FULFILMENT_SUPABASE_ANON_KEY`, default `https://vxongwtxmhjixhzeoidp.supabase.co`).
   - Menyimpan 3 tabel native:
     - `public.online_orders` (key: `${marketplace}_${order_no}`, unique index `(marketplace, order_no)`)
     - `public.online_import_jobs`
     - `public.online_fulfilment_setup`
   - Selalu pertahankan fallback otomatis ke `wms_system_docs` Supabase A apabila error `42P01` / `PGRST205` (`isMissingTableError`).
   - Klik **Refresh** (`forceRefresh = true`) wajib mereset `tableModeKnown` & `setupTableModeKnown` agar perubahan skema langsung aktif tanpa reload.
2. **Supabase A (Utama Gudang — JANGAN DIPISAH)**:
   - `stok_real_fisik`, `master_produk`, dan `picking_list` **WAJIB tetap memakai Supabase A** (`fetchStockForSkus`, `createPickingSuratJalanSupabase`, `fetchPickingRowsForOnlineBatches`) agar picker, App Tugas Picking, dan scan WA `#OUT` tetap berada dalam satu sistem gudang terpadu.

---

## 2. Aturan Baku Alur Impor & Status (10 Tab)

10 Tab Shopee (`StatusTabKey`):
`Siap Diproses` (`new`) | `Pre-order` (`preorder`) | `Sedang Diproses` (`processing`, `packed`) | `Menunggu Pickup/Drop` (`ready_pickup`) | `Pending` (`pending`) | `On Hold` (`hold`) | `Perlu Dicek` (`check`) | `Selesai` (`handed_over`) | `Batal` (`cancelled`) | `Pengembalian` (`returned`)

### Invarian Kritis Impor (`buildOnlineImportPreview`):
1. **Semua Pesanan Baru `Perlu Dikirim` Wajib Masuk `Siap Diproses` (`new`) atau `Pre-order` (`preorder`)**:
   - **DILARANG** melempar pesanan baru `Perlu Dikirim` langsung ke `Menunggu Pickup/Drop` (`ready_pickup`) hanya karena sudah memiliki `tracking_no`. Jika sudah ada resi saat impor pertama, tandai `urgent_resi_alert = true` namun tetap antrekan ke `Siap Diproses` agar wajib melewati Lembar Ceklis & Tugas Picking.
2. **Riwayat Lama & Auto-Selesai Paket Terkirim dari Resi / Status (`buildOnlineImportPreview`, `normalizeShopeeStatus`, `normalizeTikTokStatus`, `buildCachedHandedOverResiSet`)**:
   - Pesanan yang belum ada di WMS maupun pesanan eksisting non-`hold` (termasuk `new`, `preorder`, `processing`, `packed`, `ready_pickup`, `pending`, `check`) dengan status `Sedang Dikirim`/`Telah Dikirim`/`Terkirim`/`Selesai` (`isShippedOrDeliveredStatus`), kolom `Shipped Time`/`Delivered Time`/`Waktu Pesanan Selesai`/`Status Pengiriman` yang valid (ketika memiliki `tracking_no` & tidak dibatalkan/diretur), **ATAU** `tracking_no` yang sudah tercatat serah terima pada manifest lokal `pengiriman_paket_handover` (`buildCachedHandedOverResiSet`, 0-byte Supabase egress) **otomatis masuk tab `Selesai` (`handed_over`)**.
   - **Larangan False-Positive Impor `Dikirim`**: `parseShopeeWorkbook` wajib menyertakan `sedang_dikirim` pada `sawNonPerluDikirimAuditStatus` agar impor file khusus pesanan terkirim tidak dianggap mode `perlu_dikirim` dan memicu alert palsu di `Perlu Dicek`; kolom `Waktu Pengiriman Diatur` / `RTS Time` maupun sel timestamp kosong (`"\t"`) tidak boleh dianggap paket sudah dikirim (`hasValidTimestampText`).
   - Pesanan `Batal` masuk langsung ke **`Batal`** (`cancelled`), dan `Pengembalian`/`Return`/`Refund` masuk langsung ke **`Pengembalian`** (`returned`), dengan opsi filter `archiveDaysLimit`.
3. **Bypass Pesanan Lama di Proses & Proteksi Non-Instan**:
   - Pesanan lama di `processing` / `packed` tanpa resi di-`skip` saat re-impor `Perlu Dikirim` (tidak pernah digandakan/dikembalikan ke `new`).
   - Saat re-impor `Perlu Dikirim`, hanya pesanan **Instan / Same Day** yang **sudah melewati proses batch (`processing` / `packed`)** dan ber-resi yang otomatis maju ke `ready_pickup`.
   - Pesanan **Non-Instan/Sameday** (SPX Standard, JNE, Lainnya) tetap di `Sedang Diproses` sampai melewati **Scan Serah Terima Kurir (`handoverOrdersToReadyPickup` / Opsi A)**!
   - **Perubahan Resi & Auto-Recovery `Perlu Dicek` (`prevResi !== incomingResi`, `wms_status === 'check'`)**: Perubahan nomor resi pada `Perlu Dikirim` (mis. Instan/Same Day request pickup ulang atau ganti driver) **TIDAK** memindahkan pesanan ke `Perlu Dicek`; sistem wajib otomatis memperbarui `tracking_no` di tab asal + mencatat log perubahan di `manual_edit_logs` (`getLatestResiChange`) + self-heal order legacy `check` ber-alasan `"Resi berubah"`. Selain itu, **SETIAP pesanan berstatus `wms_status === 'check'` yang muncul kembali sebagai aktif `perlu_dikirim` pada impor berikutnya (`Perlu Dikirim` maupun `Tab Semua`)** wajib otomatis dipulihkan ke `'new'` (jika belum ber-batch), `'ready_pickup'` (jika ber-batch + `shouldAutoReadyPickupWithResi` + ber-resi), atau `'processing'` (ber-batch reguler/TikTok menunggu Scan Serah Terima Kurir) serta mengosongkan `check_reason`. Tab `Perlu Dicek` hanya untuk anomali order aktif hilang dari ekspor `Perlu Dikirim`.
4. **On Hold, Anti-PGRST102 Serialization & Pengembalian Anti-Lolos**:
   - Order existing yang masuk status `batal` setelah pernah diproses gudang (`processing`, `packed`, `ready_pickup`, `pending`, `handed_over`, atau `check` ber-batch) wajib masuk **`hold` (`On Hold`)**.
   - Perubahan status ke `handed_over`, `cancelled`, `returned`, `hold`, atau `pending` wajib mempertahankan `daily_seq_no`, `daily_seq_date`, dan `batch_id`.
   - **Anti-`PGRST102` Bulk Upsert**: Setiap array row sebelum di-`POST` ke `/online_orders?on_conflict=id` di `persistOrdersBatch` **WAJIB** melewati `serializeOnlineOrderRow(order)` (44 kolom seragam) agar campuran pesanan baru dan pesanan eksisting yang tidak punya field opsional (`pending_reason`/`pending_at`/`pending_by`) tidak memicu error `PGRST102 ("All object keys must match")`.
   - **Rincian Keuangan Tanpa Migrasi**: Harga per item (`original_price`, `discounted_price`, `subtotal`) dan ringkasan pembayaran order (`order_financials`) disimpan di JSONB `items` (`getOrderFinancialSummary`) sehingga tidak memerlukan `ALTER TABLE` di Supabase B.
   - **Shopee Masa Garansi Pengembalian vs Retur Nyata (`normalizeShopeeStatus`)**: Status Shopee `"Pesanan diterima, namun Pembeli masih dapat mengajukan pengembalian hingga YYYY-MM-DD."` **TIDAK BOLEH** langsung diklasifikasikan sebagai `pengembalian` (`returned`); wajib masuk **`selesai`** (`handed_over`) karena belum ada klaim retur (`isShopeeReturnWindowNotice`). Pesanan baru berpindah ke `Pengembalian` (`returned`) saat update impor berikutnya menunjukkan klaim retur nyata melalui kolom `Returned quantity > 0`, kolom `Status Pembatalan/ Pengembalian` aktif (`Pengembalian Diajukan`, `Permintaan Disetujui`, `Dana Dikembalikan`, dll., mengecualikan `Ditolak`/`Pembatalan`/`Dibatalkan`), atau `Status Pesanan` retur asli.

---

## 3. Invarian Proses Batch, Picking & Serah Terima

1. **Selalu Buat Tugas Picking di App (`OnlineProcessBatchModal.tsx` & `commitOnlineBatchPicking`)**:
   - Apa pun channel yang dipilih Admin (**App Tugas Picking**, **Grup WA**, atau **Print SJ Picking A4**), sistem **WAJIB tetap memanggil `createPickingSuratJalanSupabase`** sehingga setiap blok memiliki `invoice_picking` resmi, QR Code `#OUT [invoice_picking]`, dan status live `Picked` / `Sedang Dipick` / `Menunggu Pick` / `Kurang X`.
2. **Pengaman Lembar Ceklis, Modal Cetak Ulang Multi-Batch & Cetak Label Paket Thermal A6 (`OnlineReprintBatchModal.tsx`, `OnlineLabelA6PrintArea.tsx`)**:
   - Jika admin memproses batch sebelum mencetak Lembar Ceklis A4, tampilkan peringatan konfirmasi di modal.
   - Di tab `Sedang Diproses` & `Menunggu Pickup/Drop`, tombol **`Cetak Ulang Ceklis`**, **`Cetak Ulang SJ Picking`**, dan **`Cetak Label A6`** membuka `OnlineReprintBatchModal` (`mode = 'checklist' | 'picking_sj' | 'label_a6'`) dengan filter tanggal (`Hari Ini`, `Kemarin`, `Semua Tanggal`, atau tanggal spesifik) + **multi-select checkboxes** batch (`SHP-...` / `TTK-...` / `WEB-...` / `WOO-...`) supaya admin dapat mencetak ulang 1 batch atau beberapa batch sekaligus.
   - **Modul Cetak Label Pengiriman Paket Thermal A6 (`100mm x 150mm`, `OnlineLabelA6PrintArea.tsx`, `#online-label-a6-print-area`)**: tersedia seragam di seluruh marketplace aktif (**Shopee**, **TikTok & Tokopedia**, **Website**, dan **WooCommerce**) melalui bar `Siap Diproses` (`Label A6 (N)`), bar `Sedang Diproses` & `Menunggu Pickup/Drop` (`Cetak Label A6` per batch + `Label A6 (N)` tercentang), Step 1 `OnlineProcessBatchModal`, Menu Utilitas, Footer Modal Detail Pesanan (`Label A6`), dan Action Sheet Mobile (`Cetak Label Paket A6 (100×150mm)`), memakai QR lokal `QRCode.toDataURL(tracking_no || order_no)` + lookup SKU Master Produk.
3. **Scan Serah Terima Kurir Universal & Modul Scan Packing (`PackingView.tsx`, `UniversalHandoverWorkspace.tsx`, `UniversalPackingWorkspace.tsx`, `universalFulfilmentScanService.ts`, `tools/sql/universal_packing_and_handover.sql`)**:
   - **Scan Serah Terima Kurir Universal (`v2.56.0`)**: Tidak lagi terkunci per marketplace. Lookup (`lookupUniversalOrderByCode`) mengecek otomatis lintas **Shopee, TikTok/Tokopedia, Website, WooCommerce** (`online_orders`), **IG Live** (`ig_live_orders`), **Manual Shipment & Alteration/Repair** (`manual_shipment`), dan **Retur Barang** (`retur_barang`), dilengkapi opsi **Kamera HP** (`CameraScanner.tsx`), riwayat jam scan per paket (`universal_handover_sessions`), otomatis memindahkan pesanan marketplace ke `Menunggu Pickup/Drop` (`ready_pickup` via `patchOnlineOrdersStatusDirect` + event `wms_online_orders_mutated`), serta cetak Surat Jalan / Tanda Terima Paket Kurir A4 & ekspor CSV. Dapat dibuka langsung dari modal di tab marketplace (`OnlineHandoverScanModal.tsx`) maupun halaman **`packing`** via pintasan Dashboard (`DashboardWorkToolsGrid.tsx` -> `scan_serah_terima_kurir`).
   - **Scan Packing Universal & Bukti Banding Marketplace (`v2.56.0`)**: Alur 2 langkah (`Scan Resi/No. Pesanan/Label Paket` -> `Scan SKU Produk`) lintas semua 8 channel di `UniversalPackingWorkspace.tsx` + `CameraScanner`, mencatat petugas, meja packing, timestamp mulai/selesai/durasi per detik, log salah scan (`wrong_sku` / `over_qty`), foto bukti opsional Google Drive via GAS, tautan silang No. SJ Serah Terima Kurir, cetak **Berita Acara & Bukti Packing A4/PDF**, **Salin Teks Banding Marketplace**, dan ekspor CSV (`universal_packing_records`).
   - Konsep lanjutan integrasi perekaman **Video CCTV Kontinyu** per meja packing tetap terdokumentasi di `docs/plans/PRD_PLAN_MODUL_PACKING_CCTV.md` (`⏳ PENDING REVIEW`).

---

## 4. Invarian UI Tabel 11 Kolom, Countdown & Egress Archive

1. **Urutan 11 Kolom Desktop Fluid Auto-Scale (`ShopeeTab.tsx`)**:
   - `No` *(sticky kiri: `#No` + `Tgl Proses` (`daily_seq_date`) + `No. Pesanan` + `batch_id`, tanpa info Bayar)* | `Opsi Pengiriman` | `Batas Kirim` | `Status & Resi` *(WMS badge + Status Picking badge + resi)* | `Nama Cust` | `No HP` *(hanya No HP; alamat & metode bayar tampil lengkap di Modal Detail Pesanan)* | `SKU` | `Nama Produk` | `Qty` | `Lokasi` *(pill rak warehouse + pill store matching `LMP [2]`)* | `Aksi` *(tanpa tombol `Lihat Detail` karena klik baris membuka Detail)*.
   - Tabel memakai container `w-full max-w-full`, wrapper tabel **`w-full overflow-x-auto`** (DILARANG `lg:overflow-x-visible`), serta `<table className="w-full min-w-[1040px] lg:table-fixed text-left border-collapse">` dengan lebar kolom persentase (total `100%`, khusus kolom **`Aksi` minimal `w-[8.5%]`** + CTA compact `w-full max-w-full whitespace-normal leading-tight`) agar **auto-scale saat zoom-out** dan tidak pernah memotong tombol `Aksi` di tab `Pending`/`On Hold`/`Pre-order`/`Perlu Dicek`, serta **border tegas (`border-r`, `border-t-2`, baris zebra bergantian)** agar pemisahan antar kolom dan antar pesanan multi-item sangat jelas.
   - Gunakan `rowSpan` untuk item pesanan agar kolom `SKU`, `Nama Produk`, `Qty`, & `Lokasi` sejajar per baris item (`colSpan={showLokasiCol ? 4 : 3}` pada baris ekspansi).
   - **Kolom Kontekstual Fase Post-Gudang**: Tab `Menunggu Pickup/Drop`, `Selesai`, `Batal`, & `Pengembalian` menyembunyikan kolom `Lokasi` & `Batas Kirim` (10 kolom total), diganti kolom **`Waktu Siap`** / **`Waktu Update`** / **`Alasan Batal`** / **`Info Pengembalian`** (`w-[11%]`, `Aksi w-[5.5%]`), serta menyembunyikan info lokasi/stok di `renderItemRows(order, true)`, Mobile List, Card Strip, & filter `Batas Kirim`.
2. **Filter `Batas Kirim` & Realtime Countdown**:
   - Tersedia filter `Batas Kirim` (`OVERDUE`, `URGENT_6H`, `TODAY`, `TOMORROW`, `GT_24H`) bersama filter Ekspedisi, Batch, Status Picking, & Tgl Proses.
   - Timer `1 detik` pada tab aktif untuk menampilkan detik (`Sisa 02j 14m 08d`) saat sisa waktu `< 6 jam`.
3. **Egress & Skalabilitas Arsip**:
   - `fetchOnlineOrders` memisahkan query aktif vs arsip (1000 aktif + 200 arsip terbaru + count probes) yang wajib terfilter per `marketplace` (`marketplace=eq.${mp}`), serta menjaga watermark gate dengan total DB count (`wm.totalCount`) per marketplace.
   - Tab `Selesai`, `Batal`, & `Pengembalian` menggunakan paginasi server `fetchOnlineArchivePage` (`50` baris/halaman + filter tanggal/search/Tgl Proses) per `marketplace`.
   - Semua kode modul Shopee & TikTok wajib menggunakan terminologi Indonesia natural (`.agents/skills/wms-antislop-copy/SKILL.md`).

---

## 5. Isolasi Multi-Marketplace & Parser TikTok / Tokopedia (`TikTokTab.tsx`)

1. **Pemisahan Tab & Nol Regresi Shopee**:
   - Modul TikTok & Tokopedia berdiri terpisah di `src/components/PesananSaya/TikTokTab.tsx` (`marketplace = 'tiktok'`) dan `ShopeeTab.tsx` (`marketplace = 'shopee'`) tidak boleh terganggu saat mengubah parser/tampilan TikTok.
   - Cache in-memory (`ordersMemoryCacheMap`, `jobsMemoryCacheMap`), in-flight promises, kunci IndexedDB (`getIdbOrdersKey(mp)` / `getIdbJobsKey(mp)`), serta watermark & query Supabase B (`marketplace=eq.<mp>`) wajib terisolasi per `marketplace`.
   - Prefix batch picking dibedakan: `SHP-...` untuk Shopee dan **`TTK-...`** untuk TikTok & Tokopedia (`buildPlannedCourierBlocks(..., 'tiktok')`).
   - Modal bersama (`OnlineImportPreviewModal`, `OnlineImportHistoryModal`, `OnlineHandoverScanModal`, `OnlineProcessBatchModal`) menerima prop opsional `marketplace` / `marketplaceLabel` dengan default `'shopee'` / `'Shopee'`.
2. **Invarian Parser CSV/Excel TikTok & Tokopedia (`parseTikTokArrayBuffer` / `parseTikTokWorkbook`)**:
   - **UTF-8 BOM, Trailing Tab (`\t`) & 18-Digit `Order ID`**: File CSV TikTok memakai UTF-8 BOM (`\uFEFF`) dan trailing `\t` pada `Order ID`, `SKU ID`, `Tracking ID`, dan kolom tanggal. Wajib membaca CSV dengan `TextDecoder('utf-8')`, hapus `\uFEFF`, dan `XLSX.read(text, { type: 'string', raw: true })` agar `Order ID` 18-digit (`587442289786652446`) tidak terkonversi jadi float & kehilangan digit terakhir.
   - **Deteksi Mode Impor**: Karena file `Untuk Dikirim` dan `Semua pesanan` TikTok sama-sama memiliki 65 kolom (termasuk `Cancel Reason`), deteksi mode wajib didasarkan pada keberadaan status non-`Perlu dikirim` (`sawNonPerluDikirimAuditStatus`), bukan keberadaan header kolom batal.
   - **Retur pada Status `Selesai`**: TikTok sering menandai pengembalian dengan `Order Status = 'Selesai'` dan `Cancelation/Return Type = 'Return/Refund'`. `normalizeTikTokStatus` wajib mengecek `Cancelation/Return Type` terlebih dahulu agar retur selalu masuk `Pengembalian` (`returned`), tidak bocor ke `Selesai`.
   - **Channel `TikTok` vs `Tokopedia`**: `Purchase Channel` dipetakan ke `order_source` (`'tokopedia'` vs `'tiktok_app'`) untuk badge & filter channel di `TikTokTab.tsx`, sedangkan `id` tetap `${marketplace}_${order_no}` (`tiktok_<Order ID>`).
   - **Kolom `Batas Kirim`**: Ekspor CSV TikTok tidak menyediakan kolom deadline pengiriman, sehingga jika `ship_by_deadline` kosong, kolom ketiga tabel menampilkan `Waktu Bayar` / `Waktu Order` tanpa mengarang tenggat palsu.
   - **Sortir & Pemisahan Blok per Opsi Pengiriman TikTok (`getTikTokDeliveryBlockInfo`)**: Karena hampir semua ekspedisi reguler TikTok masuk `courier_group = 'LAINNYA'`, `sortOnlineOrdersForProcessing(..., { bySubService: true })`, `buildPlannedCourierBlocks(..., 'tiktok')`, dan Lembar Ceklis Admin di `TikTokTab.tsx` memisahkan & mengurutkan blok per opsi pengiriman (`Instan`, `Same Day`, `JNE`, `Besok Sampai` -> `TTK-...-BESOK`, `Pengiriman Standar` -> `TTK-...-STANDAR`, `Hemat` -> `TTK-...-HEMAT`, `Lainnya`), tanpa mengubah `CourierGroup` atau `ShopeeTab.tsx`.
   - **Proteksi Sub-Tab `Menunggu pengiriman` TikTok & Sinkron Resi `Tab Semua` untuk Packing (`isTikTokAwaitingShipmentOnly`)**: Label paket TikTok hanya membawa nomor resi (`tracking_no`), sehingga petugas packing baru bisa memverifikasi paket setelah `Tab Semua` diimpor untuk melengkapi `tracking_no` dari substatus `Menunggu pengambilan`. Saat file impor TikTok hanya berisi sub-tab `Menunggu pengiriman` (semua baris tanpa `tracking_no` dan berstatus `Menunggu pengiriman`), `buildOnlineImportPreview` **DILARANG** menandai pesanan yang sudah diproses batch (`processing` / `packed` / `ready_pickup`) sebagai `Perlu Dicek` hanya karena sudah berpindah ke `Menunggu pengambilan` di TikTok Seller Center; pembatalan tetap tertangkap lewat impor `Tab Semua` -> `On Hold`.

---

## 6. Modul Website & WooCommerce (`OnlineMarketplaceTab.tsx`, `WebsiteTab.tsx`, `WooCommerceTab.tsx`)

1. **Arsitektur Terpadu Multi-Marketplace**:
   - `WebsiteTab.tsx` (`marketplace = 'website'`, prefix batch **`WEB-...`**) dan `WooCommerceTab.tsx` (`marketplace = 'woocommerce'`, prefix batch **`WOO-...`**) menggunakan komponen terpadu `src/components/PesananSaya/OnlineFulfilment/OnlineMarketplaceTab.tsx` yang mengadopsi penuh alur 10-tab, tabel 12-kolom (kolom `No` & `No. Pesanan` terpisah), mode Kartu & Compact List mobile, serta 5 format cetak Jalur C + Supabase B tanpa menduplikasi 3.900 baris UI.
   - **Input & Ubah No. Resi Manual (`updateOnlineOrderTrackingNo`, `bulkUpdateOnlineOrderTrackingNos`)**: Karena pengiriman Website & WooCommerce dilakukan secara manual (tidak terintegrasi langsung dengan API ekspedisi), admin dapat menginput/mengubah `No. Resi` langsung per pesanan (dari kolom `Status & Resi` tabel, Card View, Detail Pesanan, Action Sheet mobile) maupun secara massal via menu utilitas `Input / Ubah Resi Massal`, dengan pencatatan riwayat ke `manual_edit_logs` (`field: 'tracking_no'`).
   - **Pindah Status Manual / Force Move (`forceMoveOnlineOrdersStatus`)**: Mendukung pemindahan status paksa (satuan maupun massal) ke `Pending`, `Menunggu Pickup/Drop`, `On Hold`, `Selesai`, atau `Batal` (dengan tetap menjaga `daily_seq_no`/`batch_id` dan mencatat log ke `manual_edit_logs`) untuk menangani proses yang ter-skip di lapangan atau pesanan lama.
   - `getMarketplaceLabel(mp)` dan `getMarketplaceBatchPrefix(mp)` di `onlineFulfilmentService.ts` menjadi single source of truth untuk label & prefix batch (`SHP`, `TTK`, `WEB`, `WOO`).
2. **Invarian Parser Website (`parseWebsiteArrayBuffer` / `parseWebsiteMatrix`)**:
   - File ekspor Website berbentuk tabel HTML `.xls` (maupun `.xlsx`/`.csv`). Parser HTML (`extractHtmlTableMatrix`) menggunakan `cleanHtmlCellLines` untuk mengubah tag `<br />` menjadi `\n` dan membaca DOM/HTML secara verbatim agar nomor HP berawalan `0` (`0821...`, `0111...`) dan `Order ID` alfanumerik (`5NILSBNE`, `2FW9KPFA`) tidak terkonversi Excel.
   - Pada pesanan multi-item Website, kolom `Order ID`, `Order Date`, `Shipping Method`, `Resi`, `Customer`, dan `Phone` berada di **baris pertama** item, sedangkan ringkasan keuangan (`Discount`, `Loyalty Points`, `CC Discount`, `Shipping Charge`, `Shipping Insurance`, `Free Shipping`, `Credit Store`, `Item Cancel`, `Total`, `City`) berada di **baris terakhir** item pesanan (diikuti baris pemisah kosong). Parser wajib menggabungkan kedua bagian tersebut ke satu `ParsedShopeeOrder`.
   - **Penggabungan Alamat Multi-Kolom Website & File Alamat Terpisah (`order-shipping.xls`) + Anti-Duplikasi Label**: `parseWebsiteMatrix` membaca dan menggabungkan kolom alamat secara menyeluruh (`Address 1`, `Address 2`, `Subdistrict`/`Kelurahan`, `District`/`Kecamatan`, `City`/`Kota`, `Province`/`Provinsi`, `Postal Code`/`Kode Pos`, dan `Note`) sambil mengecualikan kolom `IP Address` / `Email Address`, dan `OnlineLabelA6PrintArea` (`formatLabelAddress`) melakukan deduplikasi otomatis agar `city`/`province` tidak tercetak ganda di Label A6. Selain itu, jika website mengekspor alamat terpisah (`order-shipping.xls` berisi blok `ID Order`, `Customer`, `Phone`, `Address` dipisah `<br>`), `isWebsiteAddressHtml` / `parseWebsiteAddressArrayBuffer` / `mergeWebsiteAddressesIntoParsedOrders` / `enrichWebsiteOrdersWithAddresses` mendukung impor multi-file bersamaan (Order + Alamat) maupun upload terpisah lewat menu `Impor File Alamat Website` di `OnlineMarketplaceTab.tsx`, serta `buildOnlineImportPreview` menjaga agar re-import file order tanpa alamat lengkap tidak menimpa `shipping_address` lengkap yang sudah tersimpan.
   - **Auto-Move Pesanan Ber-Resi Website & WooCommerce (`shouldAutoReadyPickupWithResi`)**: Helper `shouldAutoReadyPickupWithResi(marketplace, serviceTier)` mengembalikan `true` untuk seluruh kurir Website & WooCommerce (`JNE Regular`, `JNE Express`, `Tim Express`, dll.), sementara Shopee/TikTok tetap hanya `instan`/`sameday`. Seluruh alur pasca-picking (`commitOnlineBatchPicking`, `resolveCheckOrder`, `restoreOrderFromPending`, `updateOnlineOrderTrackingNo`, `bulkUpdateOnlineOrderTrackingNos`, `buildOnlineImportPreview` saat `processing`/`packed`, & auto-sweep `loadAll`) otomatis memindahkan pesanan Website/WooCommerce yang memiliki `tracking_no` ke `Menunggu Pickup/Drop` (`ready_pickup`), tanpa membiarkannya tertahan di `Sedang Diproses`. Catatan: pesanan baru berstatus `Perlu Dikirim` saat impor awal tetap wajib masuk `Siap Diproses` dulu.
3. **Invarian Parser WooCommerce (`parseWooCommerceArrayBuffer` / `parseWooCommerceWorkbook`)**:
   - Membaca ekspor CSV (UTF-8 BOM) / `.xlsx` dengan `raw: true`, mengelompokkan per `Order Number`, dan memetakan `Order Status` (`Processing` -> `perlu_dikirim`, `Completed` -> `selesai`, `Cancelled`/`Failed` -> `batal`, `Refunded` -> `pengembalian`, `Pending`/`On Hold` -> `belum_bayar`).
   - Wajib membersihkan prefix `"undefined "` pada `City (Shipping)` / `City (Billing)` (`cleanWooCity`, mis. `"undefined Kota Pontianak"` -> `"Kota Pontianak"`), serta mendukung nominal desimal Inggris (`472500.00`) maupun ribuan Indonesia (`530.000`) di `parseIdrAmount`.
   - **Default Opsi Pengiriman WooCommerce (`setup.wooDefaultCourier`)**: Default impor WooCommerce adalah **`JNE REG`** (`courier_group = 'JNE'`, tetap menyimpan nilai asli CSV di `courier_raw`), dan dapat diubah sewaktu-waktu (atau dikosongkan untuk mengikuti kolom CSV) di `OnlineFulfilmentSetupModal`.

---

## 7. Multi-Admin Concurrency, Atomic Batch Claim, Smart Delta Auto-Sync, Hapus Aman & Toleransi Resi Ketat (`v2.62.0`)

Berlaku seragam lintas **Shopee**, **TikTok & Tokopedia**, **Website**, dan **WooCommerce** (`onlineFulfilmentService.ts`, `useOnlineOrdersSmartSync.ts`, `OnlineProcessBatchModal.tsx`, `OnlineDeleteOrderConfirmModal.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `universalFulfilmentScanService.ts`, `UniversalPackingWorkspace.tsx`):

1. **Pre-Import Server Sync (`syncLatestOrdersBeforeImport`)**:
   - Sebelum `buildOnlineImportPreview` berjalan saat Admin memilih file impor (`handleFileSelected`), sistem **WAJIB** memanggil `syncLatestOrdersBeforeImport(parsedOrderNos, localOrders, marketplace)`: mengecek watermark Supabase B (~150B), menarik incremental delta `updated_at`, serta lookup tertarget `order_no=in.(...)` untuk kode pesanan yang belum ada di state lokal.
   - Tujuannya mencegah Admin B menimpa pesanan yang sudah diimpor/diproses batch oleh Admin A kembali ke `Siap Diproses`, sekaligus langsung menggabungkan status terbaru (`processing`/`ready_pickup`/`handed_over`) sebelum pratinjau tampil.
2. **Atomic Server Claim, Penomoran `#` & Batch Otoritatif, serta Auto-Rollback (`commitOnlineBatchPicking`, `fetchServerSeqAndBatchState`, `fetchServerOrdersStatusByIds`)**:
   - Saat `OnlineProcessBatchModal` dibuka (atau `seqDate` berubah), sistem menarik `MAX(daily_seq_no)` + `batch_id` harian langsung dari Supabase B dan memverifikasi status terkini pesanan terpilih; pesanan yang sudah terlanjur diklaim Admin lain otomatis dikeluarkan dengan peringatan jelas, dan tombol proses dinonaktifkan selama sinkronisasi berlangsung.
   - Saat **Proses Batch** dieksekusi:
     1. Sistem mengambil `MAX(daily_seq_no)` & `batch_id` live di Supabase B (`fetchServerSeqAndBatchState`).
     2. Sistem melakukan **Atomic Conditional `PATCH`** per pesanan ke `online_orders` (`id=eq.<id>&wms_status=eq.new&batch_id=eq.`, `Prefer: return=representation`) **SEBELUM** membuat tugas di `picking_list` Supabase A. Pesanan yang gagal ter-claim (0 baris kembali) otomatis masuk `skippedOrders` sehingga tidak pernah dipicking ganda.
     3. **Post-Claim Sequence Collision Check**: Setelah klaim berhasil, sistem memverifikasi apakah ada nomor `#daily_seq_no` yang bertabrakan (mis. 2 admin mengklaim pesanan berbeda di milidetik sama) lalu otomatis menggeser ke nomor berikutnya secara berurutan (`seqAdjusted = true`) sebelum membuat `picking_list`.
     4. **Auto-Rollback**: Jika pembuatan tugas di `picking_list` Supabase A (`createPickingSuratJalanSupabase`) gagal, seluruh pesanan yang sempat diklaim di Supabase B otomatis dikembalikan (`wms_status = 'new'`, `batch_id = ''`, `daily_seq_no = null`) agar tidak ada pesanan yatim (*orphan*).
     5. Pencetakan SJ Picking A4 (`channel === 'print'`) wajib menggunakan `res.actualBlocks` hasil klaim aktual (bukan rencana pra-klaim).
3. **Smart Auto-Sync Antar-User & Penghematan Egress (`useOnlineOrdersSmartSync.ts`, `persistOrdersBatch`)**:
   - Hook `useOnlineOrdersSmartSync` melakukan silent watermark-gated delta sync (~150B) saat tab kembali aktif (`30s` cooldown) atau jendela kembali fokus (`60s` cooldown), **WAJIB** melewati eksekusi saat `document.hidden` atau `!isTabActive`, memiliki in-flight dedup, dan hanya memperbarui React state ketika `res.changed === true`.
   - Setelah impor berhasil (`commitOnlineImportPreview`), **DILARANG** memanggil `fetchOnlineOrders(true)` penuh (1.000+ baris); `persistOrdersBatch` wajib menyegarkan watermark (~150B) & cache memori/IDB secara langsung.
4. **Hapus Pesanan Terbatas Khusus Superadmin (`canDeleteOnlineOrder`, `deleteUnprocessedOnlineOrders`, `OnlineDeleteOrderConfirmModal.tsx`)**:
   - Hanya tersedia untuk **Superadmin** (`userIsAdmin`) dan **HANYA** untuk pesanan yang belum diproses gudang: `wms_status` di `'new' | 'preorder'`, `batch_id` kosong, `daily_seq_no == null`, dan **0 baris** pada `universal_packing_records`.
   - Sebelum `DELETE` kondisional dijalankan ke Supabase B, sistem wajib melakukan verifikasi ulang status live di server & cek `universal_packing_records`, serta menampilkan modal konfirmasi eksplisit berisi peringatan risiko *zombie order* apabila file `Semua pesanan` diimpor ulang.
5. **Toleransi Format Resi Ultra-Ketat Zero-False-Positive (`normalizeStrictTrackingKey`, `buildStrictTrackingFormatCandidates`)**:
   - Lookup Exact Match (`tracking_no=eq.<raw>`, `order_no=eq.<raw>`) **WAJIB SELALU** berjalan terlebih dahulu.
   - Fallback toleransi format **HANYA** berjalan jika exact match mengembalikan **0 hasil**, dan **HANYA** menormalisasi pemisah spasi (`\s`) dan tanda hubung (`-`) pada kode `>= 8` karakter alfanumerik yang lulus regex ketat `^[A-Z0-9\s-]+$` (membentuk kandidat deterministik tanpa wildcard `ilike`, tanpa fuzzy/edit-distance, tanpa substitusi karakter OCR).
   - Setiap kandidat fallback **WAJIB** lolos verifikasi ulang identitas alfanumerik 100% (`normalizeStrictTrackingKey(dbCode) === normalizeStrictTrackingKey(scanCode)`). Jika lebih dari 1 pesanan aktif cocok tanpa satu pun exact match `tracking_no` tunggal, `UniversalPackingWorkspace` wajib memaksa operator memilih manual melalui dialog disambiguasi (`ambiguousOrders`).

---

## 8. Sinkronisasi Picking ↔ Pesanan, Split 2 Zona (Warehouse vs Blok F `-BF`), Hambatan Picking, & Aturan Visual Merah Bold (`v2.63.0`)

Berlaku seragam di **Shopee**, **TikTok & Tokopedia**, **Website**, **WooCommerce**, dan **Manual Shipment** (`pickingZoneAndAuditService.ts`, `onlineFulfilmentService.ts`, `gasManualShipment.ts`, `OnlineFulfilmentSetupModal.tsx`, `OnlineProcessBatchModal.tsx`, `OnlinePickingObstaclesModal.tsx`, `ManualProcessBatchModal.tsx`, `RekapOrderViews.tsx`, `ShopeeTab.tsx`, `TikTokTab.tsx`, `OnlineMarketplaceTab.tsx`, `ManualShipmentTab.tsx`):

1. **Sinkronisasi Picking Bebas HTTP 400 & Status `Menunggu Blok F`**:
   - Query `picking_list` **DILARANG** meminta kolom `lokasi_picked` atau `is_kosong` (tidak ada di skema DB). Gunakan `fetchOnlinePickingProgressWithAudit` (marketplace) & `fetchManualPickingProgress` (manual) yang otomatis memperluas `<batch_id>` + `<batch_id>-BF`, menjalankan catch-up WA `#OUT` (`reconcilePendingPickingWithWaLogs`), dan mendengarkan event `wms_picking_list_updated` / `picking_list_updated` ter-debounce `600–750ms` (0 fetch `stok_real_fisik`, skip saat `!isTabActive || document.hidden`).
   - Jika Zona Warehouse sudah selesai namun `<batch_id>-BF` masih aktif, pesanan menampilkan badge **`Menunggu Blok F`** (bukan false Short Pick).
2. **Pemisahan 2 Zona Picking & Grup WA Blok F (`blokFWaGroupTarget`)**:
   - `OnlineProcessBatchModal` menghitung alokasi live dengan reservasi stok virtual (`fetchActivePickingReservationsForSkus` + `allocateBlocksByZoneWithReservations`), menampilkan pratinjau split **Zona Warehouse** (`<batch_id>`, termasuk item 0-stok / Store-only bertanda `Kosong`) vs **Zona Blok F** (`<batch_id>-BF`, khusus lokasi `SHOPEE`/`TIKTOK`/`IGLIVE`/`STUDIO`), dan mengirim WA tugas Blok F ke `setup.blokFWaGroupTarget` (`OnlineFulfilmentSetupModal` tab Peringatan Store & WA).
3. **Pusat Hambatan Picking & Kroscek Stok (`OnlinePickingObstaclesModal.tsx`)**:
   - Mendeteksi 3 jenis anomali langsung dari `picking_list` + `log_produk` (`#OUT [invoice_picking]`): **Kurang / Gagal Picking (`Short Pick`)**, **Lebih Ambil (`Over Pick`)**, dan **Salah Ambil SKU (`Wrong SKU`)**.
   - Melakukan kroscek stok on-demand khusus SKU bermasalah saja (`diagnosePickingObstaclesForSkus`) untuk memberi diagnosa pasti (**Selisih Pesanan / Berebut Antrean**, **Selisih Stok Fisik**, **Stok di Blok F**, **Hanya di Store**, atau **Stok Habis Total**) beserta aksi 1-klik (`Kirim Sisa ke Picking Blok F`, `Lanjutkan Sisa Picking Warehouse`, `Pindahkan ke Pending`, `Salin Laporan WA`).
4. **Aturan Visual Wajib — Informasi Lokasi Stok `Store` & `Kosong` Berwarna Merah Bold**:
   - Seluruh tampilan lokasi stok **Store (`Store: ...` / `Sisa di Store`)** dan **Kosong / Tanpa Lokasi (`Kosong` / `KOSONG` / `Kosong [0]`)** di layar (**tabel, kartu, detail pesanan, modal proses batch, modal hambatan picking**) maupun di **cetakan kertas A4 (`LEMBAR CEKLIS ADMIN`, `SJ PICKING A4`, `PICKING LIST`)** **WAJIB berwarna teks Merah Bold** (`font-bold text-rose-600 dark:text-rose-400` di UI; `color: #dc2626; font-weight: 700; WebkitPrintColorAdjust: 'exact'; printColorAdjust: 'exact'` di cetakan A4).
5. **Opsi Resolve Hambatan Picking & Sinkronisasi Multi-Admin (`v2.64.0`, `picking_obstacle_resolutions_v1`)**:
   - Setiap temuan di 3 tab modal `OnlinePickingObstaclesModal` (**Kurang / Gagal Picking**, **Lebih Ambil**, & **Salah Ambil SKU**) dapat ditandai selesai (**`Tandai Resolve`**) oleh Admin lengkap dengan preset catatan cepat + catatan kustom, menyimpan `resolvedBy`, `resolvedAt`, & `qtySnapshot` ke `wms_system_docs` (`picking_obstacle_resolutions_v1`, auto-prune 30 hari, cache 60 dtk, **0-byte egress saat 0 temuan aktif**).
   - Item yang sudah Resolve otomatis berpindah ke tab **`Terselesaikan (N)`** (dilengkapi tombol **`Buka Lagi`** untuk reopen), keluar dari banner merah `Temuan Hambatan Picking` & teks `Salin Laporan WA`, serta otomatis muncul kembali jika di kemudian hari qty selisih bertambah melebihi `qtySnapshot`.
6. **Isolasi Ketat Role Hambatan Picking (`canAccessPickingObstacles`, `v2.65.1`)**:
   - Banner `Hambatan Picking`, modal `OnlinePickingObstaclesModal`, badge picking internal (`Short Pick`, `Menunggu Blok F`, `Picked`), & query audit (`fetchManualPickingProgress` / `fetchOnlinePickingProgressWithAudit`) **DILARANG** tampil maupun melakukan fetch Supabase untuk **Akun Store (`isStoreAccountSession`)** dan **user lain tidak berkepentingan** (**0 byte egress**).
   - Hanya **Admin / Superadmin / Warehouse / Gudang / Manager / Fulfillment** yang berhak mengakses di **Manual Shipment & Marketplace**; **Customer Service (`isCustomerServiceSession`)** sebagai pengelola pesanan marketplace diizinkan mengakses **hanya** di kanal **Marketplace** (`Shopee`, `TikTok`, `Website`, `WooCommerce`) dan tetap diblokir di `Manual Shipment`.

