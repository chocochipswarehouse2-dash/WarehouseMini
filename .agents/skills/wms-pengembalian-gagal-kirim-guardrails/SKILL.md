---
name: wms-pengembalian-gagal-kirim-guardrails
description: Guardrails, Supabase B schema, Shopee .zip/.xls/.xlsx parser invariants, online_orders cross-comparison, alert engine, QC unboxing workflow, and GAS email reporting for Modul Pengembalian Dana & Pengiriman Gagal (Pusat Resolusi). Activate whenever touching OnlineReturnsTab, onlineReturnsService, or return/failed-delivery flows.
---

# WMS Pengembalian Dana & Pengiriman Gagal (RTS) Guardrails

Panduan wajib untuk **SEMUA agen coding** yang menyentuh modul **Pengembalian Dana** dan **Pengiriman Gagal** di Pusat Resolusi (`src/services/onlineReturnsService.ts`, `src/components/PusatResolusi/OnlineReturns/*`, `src/components/PusatResolusi/PusatResolusiView.tsx`, `tools/sql/online_returns_and_failed_delivery.sql`).

---

## 1. Prinsip Arsitektur & Isolasi Data

1. **Bukan Pesanan — DILARANG Menampilkan Kolom Lokasi Rak**:
   - Modul ini menangani paket masuk kembali (retur/refund & gagal kirim/RTS), **BUKAN** picking pesanan keluar. Tabel desktop (10 kolom) & Kartu **DILARANG** menampilkan kolom `Lokasi` rak dan **DILARANG** melakukan fetch ke `stok_real_fisik`.
   - Tema tabel desktop mengikuti standar `Pesanan` (`w-full overflow-x-auto`, `min-w-[1060px] lg:table-fixed`, border tegas `border-r` & `border-t-2`, baris zebra, `rowSpan` multi-item).
2. **Penyimpanan di Supabase B + Fallback Aman**:
   - Menyimpan kasus ke `public.online_returns` dan riwayat impor ke `public.online_return_import_jobs` pada **Supabase B** (`getFulfilmentSupabaseConfig()`), dengan fallback otomatis ke `wms_system_docs` (`wms_online_returns_v1`, `wms_online_return_import_jobs_v1`) di Supabase A jika tabel belum dibuat.
   - **Anti-`PGRST102`**: Semua upsert bulk ke `online_returns` wajib melewati `serializeOnlineReturnRow()` agar seluruh kunci JSON seragam.
   - **Egress Minimal**: Gunakan watermark gate `updated_at` (`fetchReturnsWatermark()`), IndexedDB snapshot (`wms_online_returns_idb_v1`), dan SWR 60 detik.
3. **Komparasi Order Asli Hemat Egress**:
   - Pencocokan dengan data pesanan asli di `online_orders` **WAJIB** menggunakan query bertarget `fetchOnlineOrdersByOrderNos()` (`order_no=in.(...)` per 80 baris), **DILARANG** menarik seluruh tabel `online_orders`.
   - Simpan hasil komparasi ke kolom JSONB `original_order_snapshot` agar tampilan daftar tidak memicu query ulang ke `online_orders`.

---

## 2. Invarian Parser Shopee (`.zip` / `.xls` / `.xlsx`)

1. **Dukungan `.zip` Gabungan**:
   - `parseReturnUploadFiles` mendukung unggahan `.zip` (via `JSZip`) yang berisi gabungan `Order.return_refund.*.xls` dan `Order.cancelled.*.xlsx`, serta file `.xls`/`.xlsx`/`.csv` terpisah.
2. **File `Order.return_refund` (`refund`)**:
   - Kunci unik wajib `${marketplace}_refund_${return_no}` (1 `No. Pesanan` dapat memiliki lebih dari 1 `No. Pengembalian` jika pengajuan lama dibatalkan lalu diajukan ulang).
   - File `.xls` Shopee sering memiliki baris multi-item per `No. Pengembalian` — gabungkan berdasarkan `No. Pengembalian`.
   - Seluruh sel kode SKU dan nominal (`"RP 466.650\n"`, `"RP -350\n"`, `"F26JTN827YLM\n"`) **WAJIB di-trim** dan mendukung nilai negatif (`parseShopeeMoney`).
   - Header duplikat `Provinsi` & `Kode Pos` (alamat kirim vs alamat pickup) **WAJIB** mengambil indeks kolom pertama (`findFirstCol`).
3. **File `Order.cancelled` (`failed_delivery`)**:
   - Kunci unik `${marketplace}_rts_${order_no}`.
   - **Smart RTS Filter**: Pesanan batal sebelum dikirim (belum bayar, belum ada `No. Resi`, belum ada `Waktu Pengiriman Diatur`, & belum masuk proses gudang di `online_orders`) **WAJIB dilewati** (`skippedUnshippedCancelCount`) agar tidak mengotori tab Pengiriman Gagal.
4. **Master Produk Lookup**:
   - Seluruh SKU pengembalian wajib diselaraskan via `lookupProductBySku(sku, productCatalog)` (`src/utils/productLookup.ts`).

---

## 3. Alur Operasional, Alert Pintar & Proteksi Progres Gudang

1. **Preserve Progress on Re-Import**:
   - Saat mengimpor ulang file ekspor baru, `buildOnlineReturnImportPreview` **WAJIB menjaga** seluruh data progres fisik gudang (`physical_receipt_status`, `received_at`, `received_by`, `qc_*`, `email_*`, `history_logs`, `internal_notes`).
2. **Smart Alerts (`analyzeCaseAlerts`)**:
   - `delivered_not_received`: Kurir menyatakan terkirim ke penjual namun `physical_receipt_status === 'belum_diterima'` (dan bukan `dibatalkan` / `Dana Saja`).
   - `urgent_appeal_deadline`: `appeal_deadline` sudah lewat atau `<= 48` jam.
   - `refunded_unverified`: `Dana Dikembalikan` saat `qc_checked_at` masih kosong.
   - `partial_return`: `Sebagian Pesanan` atau `totalReturnQty < original_order_snapshot.total_qty` (contoh order 5 pcs kembali 1 pcs).
   - `qc_issue`: Ditemukan ketidaksesuaian (`qty_kurang`, `qty_lebih`, `salah_sku_produk`, `bukan_produk_kami`) atau kondisi rusak/reject/bekas/kosong.
3. **Unboxing QC & Laporan Email GAS**:
   - Foto bukti unboxing/reject dikompres (`compressImage`) dan diunggah ke Google Drive (`uploadImageToGdrive(..., 'Pengembalian_QC')`) — dilarang menyimpan base64 gambar ke Supabase.
   - Laporan hasil penerimaan & QC dikirim melalui endpoint GAS `action: 'sendEmail'` (`DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL`) lengkap dengan tabel komparasi Order Asli vs Diajukan vs Hasil QC dan tautan foto Google Drive.
