---
name: wms-pengecekan-sj-pengiriman-guardrails
description: Guardrails, invariants, regression checklist, and bug log for Pengecekan Surat Jalan (Over-Scan & Unexpected Alert, SELESAI Shipping Sub-Tabs, Pause-on-Edit, Explicit Dispatched Push) and Pengiriman Store (Dispatched 2-Way Anti-Duplicate Smart Merge & Estimated Koli 1 koli = 40 pcs). Mandatory read & update on every change or bug fix in DistribusiStoreTab, pengirimanStore, or PengirimanStoreTab.
---

# WMS Pengecekan Surat Jalan & Pengiriman Store Guardrails

**WAJIB DIBACA & DIPERBARUI** oleh setiap agent sebelum/sesudah menyentuh:
- `src/components/PesananSaya/DistribusiStoreTab.tsx` (Scan, Over-Scan Alert, Panel Anomali, Submit/Bulk Submit Opsi Dispatched Default OFF, Sub-Tab Status Pengiriman pada `SELESAI`, Multi-Select & Select All/Unselect, Pause-on-Edit Dispatched Alert)
- `src/services/pengirimanStore.ts` (`syncPengecekanSjToPengirimanDispatched`, `removePengecekanSjFromPengirimanDispatched`, `savePengirimanStoreBatch`, `findDuplicateNoSjConflicts`, `updateDispatchedReportKoli`, `estimateKoliFromPcs`, `fetchSjShippingOverrides`, `setSjShippingOverridesBatch`, `buildNoSjReportIndex`, `resolvePengecekanSjShippingStatus`)
- `src/components/Pengiriman/PengirimanStoreTab.tsx` (Tab 1 Input Barang Anti-Duplikat Gabung Otomatis, Antrean Dispatched, Penyesuaian Cepat Koli Aktual, Modal Edit Dispatched, Event Listener)
- `src/types.ts` (`PengirimanStoreItem`, `PengecekanSJRecord`, `PengecekanSJDraft`)

---

## 1. Peta Arsitektur

1. **Pengecekan Surat Jalan (`DistribusiStoreTab.tsx`)**:
   - **Scan SKU (`handleScan`) & Input Manual (`handleManualQty`)**: Membandingkan qty scan fisik terhadap `qty_sj`.
   - **Panel Anomali Atas**: Menampilkan `activeDraft.unexpected` (**Di Luar SJ**) dan `overScannedItems` (**Lebih dari SJ (+N)**) berdampingan di atas tabel komparasi.
   - **Opsi Eksplisit (Tanpa Automasi Diam-Diam)**:
     - Submit Satuan (`sendToDispatchedOnSubmit`, **default `false` / OFF**).
     - Bulk Submit (`bulkSubmitModal.sendToDispatched`, **default `false` / OFF**).
     - Ubah Status Massal `PENDING → SELESAI`: **TIDAK** otomatis memasukkan ke `Dispatched`; SJ masuk `SELESAI > Belum Jadwal Kirim`.
     - Edit Riwayat SJ `SELESAI`: Jika SJ sedang di `Dispatched`, muncul alert konfirmasi & status `Dispatched` **dinonaktifkan (ditarik sementara)** selama proses edit; saat Simpan `SELESAI`, muncul checkbox opsional (default OFF) untuk memasukkan kembali ke `Dispatched`.
   - **Sub-Tab Status Pengiriman di Riwayat `SELESAI` (Non-Penerimaan)**:
     - `Semua Selesai` | `Belum Jadwal Kirim` | `Dispatched` | `Terkirim` | `Batal Kirim`.
     - Multi-select + tombol **Select All / Unselect** + aksi massal: `Kirim ke Dispatched`, `Pindah ke Terkirim`, `Batal Kirim`, `Belum Jadwal`.
2. **Bridge & Storage (`src/services/pengirimanStore.ts`)**:
   - `ESTIMATED_PCS_PER_KOLI = 40` dan `estimateKoliFromPcs(totalPcs)` (`Math.max(1, Math.ceil(totalPcs / 40))`).
   - **Status Arsip Pengiriman SJ Lama**: Disimpan di Supabase `wms_system_docs` (`section_id = 'pengecekan_sj_shipping_overrides'`) + localStorage cache. Memindahkan SJ lama ke `Terkirim` **TIDAK** membuat data trip palsu di `Pengiriman Store`.
   - **2-Way Anti-Duplicate Smart Merge**:
     - `syncPengecekanSjToPengirimanDispatched`: Jika No SJ sudah ada di `Dispatched` (dari input manual), **menggabungkan & melengkapi** tanpa menimpa koli aktual/deskripsi/foto manual.
     - `savePengirimanStoreBatch`: Jika input manual di Tab `1. Input Barang` memakai No SJ yang sudah ada di `Dispatched`, otomatis **menggabungkan & memperbarui** kartu Dispatched yang ada (mengubah estimasi menjadi koli aktual terkonfirmasi + melengkapi deskripsi/foto, **0 duplikat**).
     - `findDuplicateNoSjConflicts`: Menampilkan modal konfirmasi sebelum submit manual bila No SJ sudah ada di `Dispatched` atau sudah `Terkirim (Sent)`.
3. **Antrean Pengiriman Store (`PengirimanStoreTab.tsx`)**:
   - Badge `~X Koli (Est.)` selama `is_estimated_koli === true`, kontrol inline `- / + / Konfirmasi` untuk laporan 1-item, input `Jumlah Koli Aktual` pada Modal Edit Dispatched, dan modal konfirmasi Gabung/Konflik No SJ di Tab `1. Input Barang`.

---

## 2. Invarian Wajib (HARD CONSTRAINTS — JANGAN PERNAH DILANGGAR)

### A. Pengecekan Surat Jalan — Over-Scan & Di Luar SJ
1. **Suara & Notifikasi Peringatan Ganda**:
   - `playErrorBeep()` (termasuk getar haptik) + toast `warning` WAJIB berbunyi pada **2 kondisi**: SKU **tidak ada di SJ** (`unexpected`) DAN SKU **ada di SJ tetapi `qty_scan > qty_sj`** (baik via `handleScan` maupun `handleManualQty`).
   - Selama `qty_scan <= qty_sj`, `handleScan` memutar `playSuccessBeep()`.
2. **Panel Anomali Terpadu Tanpa Duplikasi Row Database**:
   - Item over-scan tampil di panel peringatan atas (`Lebih dari SJ (+selisih)`, `SJ: X · Scan: Y`, tombol `-`/`+` & reset cepat `= X`) **tanpa** dipindahkan ke `activeDraft.unexpected` (tetap `is_unexpected: false`, `status_item: 'LEBIH'`).

### B. Kontrol Eksplisit (NO Blind Automation) & Pause-on-Edit
3. **DILARANG Automasi Diam-Diam ke `Dispatched`**:
   - Checkbox **"Masukkan ke antrean Pengiriman Store > Dispatched"** pada Submit Satuan, Bulk Submit, maupun Edit Riwayat WAJIB **default `false` (OFF / tidak tercentang)**.
   - Ubah Status Massal menjadi `SELESAI` dan data SJ lama sebelum fitur ini **DILARANG** dimasukkan otomatis ke `Dispatched`.
4. **Pause-on-Edit untuk SJ yang Sedang di `Dispatched`**:
   - Jika admin klik **Edit** pada SJ `SELESAI` yang berstatus `Dispatched`, sistem WAJIB memunculkan alert konfirmasi dan **menonaktifkan sementara (menarik dari `Dispatched`)** sebelum mode edit aktif.
   - Saat disimpan kembali sebagai `SELESAI`, user diberikan pilihan checkbox (default OFF) apakah ingin memasukkannya kembali ke `Dispatched`.
5. **Khusus Pengiriman ke Store & Skip Qty Fisik 0**:
   - Hanya SJ bertipe **Pengiriman** (`!isPenerimaan`) dengan `total_qty_terima > 0` yang boleh masuk ke `Pengiriman Store > Dispatched`.
6. **Arsip SJ Lama ke `Terkirim` Tanpa Trip Palsu**:
   - Memindahkan SJ lama ke sub-tab `Terkirim` melalui Pengecekan SJ WAJIB hanya menyimpan status arsip pada `wms_system_docs` (`pengecekan_sj_shipping_overrides`) dan **DILARANG** membuat record trip baru di `pengiriman_store_trips` / `pengiriman_store_reports`.
   - SJ yang masih aktif di antrean `Dispatched` tidak boleh dipaksa pindah ke `Terkirim` dari Pengecekan SJ (harus melalui alur kirim normal di `Pengiriman Store` atau ditarik dulu).
7. **Privasi Store — DILARANG Mencantumkan Catatan Selisih Internal**:
   - `keterangan` WAJIB kosong (`''`) dan `deskripsi` WAJIB bersih (`Barang Pengiriman Store (N SKU)`). **DILARANG KERAS** menuliskan info internal selisih (seperti `Dari Pengecekan SJ · SJ 50 pcs / Fisik 48 pcs`) ke laporan `Pengiriman Store`.

### C. Estimasi Koli, Normalisasi Store & 2-Way Anti-Duplicate Merge
8. **Estimasi Koli = 1 Koli per 40 Pcs & Bebas Override Aktual**:
   - Formula default: `Math.max(1, Math.ceil(totalQtyScan / 40))`, ditandai `is_estimated_koli: true` dan `source_type: 'pengecekan_sj'`.
   - `savePengirimanStoreReport`, `editPengirimanStoreReportFull`, dan Modal Edit Dispatched **DILARANG** memaksa `hitung_koli = 1` untuk `satuan === 'Pcs'` bila `hitung_koli >= 1` sudah terisi.
   - Normalisasi nama store WAJIB lewat `getFullStoreName`.
9. **Tabrakan No SJ Sama = Gabung / Lengkapi / Perbarui (2 Arah, 0 Duplikat)**:
   - **Pengecekan SJ → Dispatched** saat No SJ sudah ada dari input manual: **pertahankan** koli aktual, satuan, deskripsi manual, & foto barang; hanya lengkapi field yang kosong.
   - **Input Manual (`PengirimanStoreTab`) → Dispatched** saat No SJ sudah ada di `Dispatched`: tampilkan modal konfirmasi `Gabung & Simpan`, lalu `savePengirimanStoreBatch` menggabungkan & memperbarui kartu Dispatched yang sudah ada (mengubah `is_estimated_koli` menjadi `false`, memperbarui koli aktual, deskripsi, dan foto tanpa membuat kartu kembar).
   - **Proteksi Data Terkirim (`sent`)**: Laporan yang sudah berstatus `sent` **DILARANG** dihapus oleh downgrade/batal kirim/hapus riwayat, dan input manual dengan No SJ yang sudah `sent` wajib menampilkan peringatan konfirmasi terlebih dahulu.
10. **Zero-Reload Realtime Refresh**:
    - Semua mutasi Dispatched & shipping override WAJIB memancarkan `wms_pengiriman_store_updated`; baik `DistribusiStoreTab` maupun `PengirimanStoreTab` wajib mendengarkannya tanpa `window.location.reload()`.

### D. Mobile App-Shell & Ergonomic Viewport Guardrails (`< 640px`)
11. **Zero Horizontal Table Scroll & Native Mobile Item Cards (Nama Produk + Size 1 Baris)**:
    - Baik daftar item komparasi di **Tab Pengecekan** maupun detail item di **Tab Riwayat** WAJIB merender **Kartu Item Mobile (`sm:hidden`)** vertikal dengan **Nama Produk dan Size tampil sejajar dalam 1 baris** (`Nama Produk [Size]`), SKU di bawahnya, SJ/Selisih/Scan, dan stepper `-` / `+` thumb-friendly (`>= 36px` / `h-9 w-9`), sementara `<table>` 6 kolom (`Nama Produk & Size`, `SKU`, `Qty SJ`, `Qty Scan/Terima`, `Selisih`, `Status`) hanya dirender pada `hidden sm:block`.
12. **Ringkasan 1 Baris (Total SJ | Total Scan | Total Selisih) & Segmented Controls**:
    - Rangkuman pengecekan di Tab Pengecekan WAJIB memakai **1 baris ringkas 3 kolom (`grid-cols-3`)** baik di seluler maupun desktop: **Total SJ**, **Total Scan**, dan **Total Selisih** (klik untuk filter selisih), sedangkan tombol filter cepat `Semua | Cocok | Selisih` diletakkan di header tabel Komparasi.
    - Sub-tab utama & tipe riwayat WAJIB menggunakan segmented control 2/3 kolom rapi di HP (tanpa bar warna-warni berjejal).
    - Filter sekunder Riwayat (Asal, Tujuan, Rentang Tanggal, Urutan, Muat Ulang Penuh) WAJIB terlipat di balik tombol **Filter** (`SlidersHorizontal` + badge jumlah filter aktif) pada layar HP (`< 640px`).
    - Antrean Draft SJ di HP menggunakan horizontal swipe snap carousel (`snap-x`) dan area Import CSV otomatis terlipat bila sudah ada antrean aktif agar scanner langsung terlihat di atas lipatan layar.
13. **Anti-Pelangi & Native Bottom Action Sheets (Tanpa Tombol Menumpuk)**:
    - Toolbar card yang diperluas dan aksi massal di HP WAJIB memisahkan 1 tombol CTA utama (`bg-indigo-600`) dengan aksi sekunder di **Bottom Action Sheet** (`mobileBulkActionSheetOpen` / `mobileCardMenuRec`) + **Sticky Bottom Selection Dock** (`fixed inset-x-3 bottom-3 z-40 sm:hidden`) saat checkbox dipilih.
    - Semua tombol aksi sekunder di desktop maupun mobile wajib mengikuti aturan **Anti-Pelangi Tombol** (`GEMINI.md §10`).

### E. Auto-Top Scan Ordering & `LastScanSpotlightCard` ("Baru Discan") — Store & Warehouse Loading Dock
14. **Produk Discan Otomatis Naik ke Baris #1 (`Scan Terbaru di Atas`, 0-Byte Egress)**:
    - Baik **Cek Surat Jalan Store** (`StoreSjCheckSection.tsx`) maupun **Pengecekan Surat Jalan Warehouse Loading Dock** (`DistribusiStoreTab.tsx`) WAJIB menempatkan produk yang baru discan pada **urutan paling atas (Baris #1)** secara default (`sortByRecentScan = true`), lengkap dengan tombol toggle 1-klik **`Scan Terbaru di Atas` ↔ `Urutan SJ`**.
    - **DILARANG** mengubah urutan baris saat operator menekan tombol manual `+` / `-` atau mengetik qty langsung agar baris tidak melompat di bawah jari/kursor.
    - **DILARANG** menyimpan `scanOrderBySku` / `scanOrderByDraft` ke payload Supabase (`0 byte` egress & skema database tidak berubah).
15. **Kartu Konfirmasi `LastScanSpotlightCard` & Badge `Baru Discan` Anti-Unmount**:
    - Komponen bersama `src/components/common/LastScanSpotlightCard.tsx` (murni presentational, **0 impor `src/services/*`**) WAJIB tampil di dekat area scan untuk kedua modul: menampilkan status semantik (`+1 Masuk`, `Pas dengan SJ`, `Lebih +N`, `Di Luar SJ`), `Scan #N`, waktu, **Nama Produk + `[Size]`**, **SKU (`font-mono`)**, rasio `Qty Scan / Qty SJ` + progress bar, tombol cepat **`-1` (Undo)**, serta peringatan + tombol **`Tampilkan Semua`** bila produk sedang tersembunyi oleh filter/pencarian.
    - Scan ulang SKU yang **sama berturut-turut** wajib memicu ulang animasi `.wms-scan-flash` dengan menaruh `key={seq}` **hanya** pada wrapper `LastScanSpotlightCard` dan badge inline `Baru Discan` — **DILARANG** menaruh `key={seq}` pada `<tr>` / kartu baris luar agar fokus/input tidak ter-unmount.
    - Pada `StoreSjCheckSection.tsx`, prop `lastScanSeq` / `lastScanTime` WAJIB hanya dikirim bernilai aktif ke **1 baris `isHighlighted`** agar ratusan baris `React.memo` lainnya tidak ikut re-render.

---

## 3. Checklist Regresi (Wajib Diverifikasi Setiap Modifikasi)

- [ ] Scan SKU di luar SJ → `playErrorBeep()` + toast warning + masuk panel peringatan atas (`Di Luar SJ`).
- [ ] Scan SKU di SJ dengan `qty_scan > qty_sj` → `playErrorBeep()` + toast warning + masuk panel peringatan atas (`Lebih dari SJ (+N)`), hilang otomatis saat dikurangi `<= qty_sj`.
- [ ] Submit `SELESAI` (satuan & bulk): checkbox *Masukkan ke Dispatched* default **OFF**; jika tidak dicentang, SJ masuk ke `Riwayat > SELESAI > Belum Jadwal Kirim` (tidak otomatis masuk Dispatched).
- [ ] Sub-tab `SELESAI` menampilkan `Semua Selesai | Belum Jadwal Kirim | Dispatched | Terkirim | Batal Kirim` dengan jumlah akurat & swipe horizontal rapi di HP.
- [ ] Multi-select + `Select All` / `Unselect` di tab `SELESAI`:
  - `Kirim ke Dispatched` memasukkan SJ Pengiriman terpilih ke `Pengiriman Store > Dispatched` (`~X Koli (Est.)`, tanpa catatan selisih internal).
  - `Pindah ke Terkirim` memindahkan SJ lama ke tab `Terkirim` (tersimpan di Supabase lintas perangkat, **tanpa** membuat trip palsu di `Pengiriman Store`).
  - `Batal Kirim` memindahkan ke `Batal Kirim` & menarik dari `Dispatched` bila ada (tidak menyentuh `sent`).
- [ ] Klik `Edit` pada SJ `SELESAI` yang sedang `Dispatched` → muncul alert konfirmasi & status Dispatched otomatis ditarik sementara; saat Simpan `SELESAI` → tersedia checkbox (default OFF) untuk memasukkan kembali ke Dispatched.
- [ ] Input manual di `Pengiriman Store > 1. Input Barang` dengan No SJ yang sama dengan kartu `Dispatched` → muncul modal konfirmasi `Gabung & Simpan`, hasil akhir hanya **1 kartu** dengan koli aktual terkonfirmasi + foto lengkap (0 duplikat).
- [ ] Push dari Pengecekan SJ dengan No SJ yang sudah diinput manual di `Dispatched` → **tidak** menimpa koli aktual/foto manual.
- [ ] Tampilan HP Seluler (`< 640px`) & Desktop Tab Pengecekan + Riwayat: rangkuman tampil **1 baris (Total SJ | Total Scan | Total Selisih)**, **Nama Produk + Size dalam 1 baris**, bebas horizontal scroll tabel, menggunakan Native Segmented Control, Filter Sekunder terlipat, Draft Carousel horizontal, Kartu Item Mobile + stepper `36px+`, Sticky Bottom Selection Dock, dan Bottom Action Sheet (`mobileBulkActionSheetOpen` & `mobileCardMenuRec`) yang seluruh tombolnya berfungsi nyata.
- [ ] Aksi **Hapus Massal (`Hapus (N)`)** pada bar seleksi Riwayat Pengecekan SJ (Desktop & Mobile Bottom Action Sheet) hanya tampil untuk `userIsAdmin`, meminta konfirmasi modal sebelum menjalankan `deleteTarikanMD` secara chunked paralel, membersihkan state `records` & `selectedRecords`, dan menarik SJ berstatus `selesai` dari antrean `Dispatched` tanpa menyentuh laporan `sent`.
- [ ] **Pemilih Prioritas Gudang di `DistribusiPickingModal` (`WH 1 → WH 2` vs `WH 2 → WH 1`)**: Saat membuka modal `Picking` untuk SJ baru / bulk (tanpa `source_area` spesifik dan bukan reprint mode terkunci), modal wajib menampilkan gerbang pilihan **Prioritas Warehouse 1** / **Prioritas Warehouse 2** sebelum lokasi di-generate. Stok gudang prioritas cukup (`>= qty_sj`) → tampil hanya lokasi gudang prioritas; kurang (`> 0` & `< qty_sj`) → gudang prioritas + fallback gudang kedua; kosong (`0`) → fallback gudang kedua. Tetap 1 Tugas Picking & 1 lembar SJ A4 (urutan rak prioritas di atas fallback).
- [ ] **Scan Terbaru di Atas & `LastScanSpotlightCard` (Store & Warehouse Loading Dock)**: Scan SKU pada kedua modul → item otomatis naik ke **Baris #1** (dan item anomali terbaru ke posisi teratas panel anomali), `LastScanSpotlightCard` menampilkan `Scan #N`, Nama Produk + Size, SKU, rasio `Scan/SJ`, dan tombol `-1` Undo berfungsi; scan ulang SKU sama memicu ulang pulse `.wms-scan-flash` tanpa unmount `<tr>`; klik manual `+`/`-` **tidak** melompatkan urutan baris; toggle **`Scan Terbaru di Atas` ↔ `Urutan SJ`** mengembalikan urutan asli SJ; dan saat item tersembunyi filter aktif muncul notice + tombol `Tampilkan Semua`.
- [ ] `npm run build` dan `tsc --noEmit` bebas error di seluruh file terkait.

---

## 4. Log Bug & Pembaruan (WAJIB DIUPDATE SETIAP ADA BUG/PERBAIKAN/UPDATE)

| Tanggal | Versi | Ringkasan Perubahan / Bug yang Ditemukan & Diperbaiki |
|---|---|---|
| 2026-11-20 | `v2.23.0` | Rilis awal fitur Over-Scan Alert + Panel Anomali Terpadu di Pengecekan SJ, sinkronisasi SJ Pengiriman ke `Pengiriman Store > Dispatched` dengan estimasi 1 koli = 40 pcs + override koli aktual, privasi penuh (tanpa catatan selisih internal), dan perbaikan hardcode `satuan === 'Pcs' ? 1` di `pengirimanStore.ts` & Modal Edit Dispatched. |
| 2026-11-20 | `v2.23.1` | Perombakan pengamanan sesuai keputusan operasional: (1) Matikan blind auto-sync — ganti dengan checkbox opsional **default OFF** saat Submit/Bulk Submit/Edit ke `SELESAI`; (2) Pause-on-Edit alert yang menarik sementara SJ dari `Dispatched` saat SJ `SELESAI` diedit; (3) Tambah 4 sub-tab status pengiriman di Riwayat `SELESAI` (`Belum Jadwal Kirim \| Dispatched \| Terkirim \| Batal Kirim`) lengkap dengan multi-select, `Select All`/`Unselect`, `Kirim ke Dispatched`, `Pindah ke Terkirim` (arsip `wms_system_docs` tanpa membuat trip palsu), dan `Batal Kirim`; (4) Perbaikan anti-tabrakan No SJ 2 arah (`savePengirimanStoreBatch` & `syncPengecekanSjToPengirimanDispatched`) agar tabrakan No SJ selalu **menggabungkan / melengkapi / memperbarui** tanpa duplikat dan tanpa menimpa input manual. |
| 2026-11-20 | `v2.23.2` | Renovasi menyeluruh Mobile App-Shell UX untuk Tab **Pengecekan** & Tab **Riwayat** (`DistribusiStoreTab.tsx`): Native Segmented Controls 2/3 kolom, Import CSV lipat saat ada draft, Horizontal Snap Carousel untuk Antrean SJ, tombol scanner/kamera & stepper `-`/`+` berukuran thumb-friendly (`36px–40px`), Kartu Item Mobile (`sm:hidden`, 0 horizontal table scroll), Filter Sekunder Riwayat terlipat dengan badge count, Kartu Riwayat bersih maks 2 badge atas + hierarki tipografi jelas, Sticky Bottom Selection Dock, serta 2 Native Bottom Action Sheets untuk Aksi Massal dan Menu Kartu SJ dengan tombol netral Anti-Pelangi. |
| 2026-11-20 | `v2.23.3` | Penyederhanaan ergonomi Pengecekan & Riwayat SJ di seluler maupun desktop: (1) Gabungkan **Nama Produk + Size menjadi 1 baris** pada kartu item mobile, tabel desktop 6 kolom, serta panel over-scan di kedua tab; (2) Padatkan rangkuman pengecekan menjadi **1 baris 3 kolom (`Total SJ \| Total Scan \| Total Selisih`)** baik di seluler maupun desktop, dan pindahkan filter cepat `Semua \| Cocok \| Selisih` ke header Komparasi. |
| 2026-12-15 | `v2.77.1` | Menambahkan opsi **Hapus Massal (`Hapus (N)`)** khusus `userIsAdmin` pada bar seleksi Riwayat Pengecekan SJ (`DistribusiStoreTab.tsx` — Desktop batch bar & Mobile Bottom Action Sheet): dilengkapi modal konfirmasi berbahaya, eksekusi `deleteTarikanMD` paralel per 5 item (`CHUNK_SIZE = 5`), pembaruan state `records` & `selectedRecords`, serta pembersihan antrean `Dispatched` via `removePengecekanSjFromPengirimanDispatched` untuk SJ berstatus `selesai` yang berhasil dihapus (tanpa menyentuh laporan `sent`). |
| 2026-12-22 | `v2.92.12` | **Pembersihan `271 pcs` Late `STAGE-IN OFFLINE` (`TO.OMP.26.12.00349`, `00351`, `00355`, `00356`) & Catatan Forensik Ilusi Balance**: Setelah guard `v2.92.10` mencegah `STAGE-IN` telat baru (saat Tugas Picking ditutup sesudah `pengecekan_sj` `selesai`), `233` baris / `271 pcs` `OFFLINE` yang terlanjur masuk pukul `20:17 WIB` dibersihkan dengan `EXIT-OFFLINE-<SJ>` (`AUTO_STAGE_EXIT\|<SJ>\|Cleanup Late Stage-In 20:17`) hingga sisa `OFFLINE = 0`. **Pelajaran Forensik**: Staging `OFFLINE` yang lupa di-exit dapat menciptakan *ilusi saldo cocok* terhadap DealPOS (contoh nyata `BF26LTN64MRE`: `Rak 6 + OFFLINE 5 = 11` vs `DP 11`), padahal di SKU lain dari SJ yang sama (`CF26LTN65BUE`, `DF26LTN67BUC`) justru `Rak tanpa OFFLINE` yang persis sama dengan `DP`. Jangan menunda pembersihan `OFFLINE` untuk barang yang sudah terkirim; selisih riil di rak harus diaudit lewat fisik/`#SO`. |
| 2026-12-29 | `v4.22.0` | **Pemilih Prioritas Gudang (`WH 1 → WH 2` / `WH 2 → WH 1`) di `DistribusiPickingModal` (`pickingAllocationEngine.ts`, `stockReservationService.ts`, `supabase.ts`, `whatsapp.ts`)**: Menambahkan gerbang pilihan prioritas **Warehouse 1 (`WH1_FIRST`)** dan **Warehouse 2 (`WH2_FIRST`)** sebelum generate lokasi picking Surat Jalan (satuan & massal `Picking (N)`, berlaku seragam untuk Tugas Picking App, Kirim WA Grup, dan Cetak A4) dengan aturan: stok cukup di gudang prioritas → hanya gudang prioritas (`PRIMARY_ONLY`); stok kurang (`>0` & `< qty_sj`) → gudang prioritas + fallback gudang kedua (`PRIMARY_PLUS_FALLBACK`); stok kosong (`0`) → fallback gudang kedua (`FALLBACK_ONLY`); tetap **1 Tugas Picking & 1 lembar SJ**. Reprint mode terkunci (`locked`) tidak memaksa gerbang prioritas kecuali user beralih ke `Generate Ulang Lokasi & Update Dipesan`. Toggle 1-klik di atas konten tab bekerja 0-egress, dan `sort` menempatkan rak gudang prioritas di atas fallback. |
| 2026-12-30 | `v4.23.1` | **Perbaikan Scan, Panel Anomali Ekstra/Lebih & Reset Scan pada `StoreSjCheckSection.tsx` (Layanan Store ➔ Cek Surat Jalan)**: (1) Isolasi `StoreSjScanBar` (`React.memo`, input/ref lokal + `activeRecordRef` sinkron) agar burst USB barcode scanner (`Enter` & `Tab`, sanitasi kontrol/`#OUT `) tidak memicu re-render 590 baris/stale closure, plus toggle `Kamera HP` (`CameraScanner`) & banner **Scan Terakhir**; (2) Viewport-exclusive mount (`useIsDesktopMd`) + `React.memo` row/card memangkas 50% node DOM, filter status (`Semua/Kurang/Sesuai/Lebih & Ekstra`) + pencarian SKU; (3) Guardrail Ekstra & Over-Scan: scan ulang item `is_extra` maupun `qty_fisik > qty_sj` wajib `playErrorBeep()` + toast warning, hapus otomatis item ekstra saat dikurangi ke `0`, dan **Panel Anomali Atas** (`Di Luar SJ / Ekstra` & `Lebih dari SJ` + tombol `Hapus` / `= X`); (4) Tombol **`Reset Scan`** dengan modal konfirmasi non-blocking, **auto-save draft lokal** (`wms_store_sj_draft_v1_<id>`, 0-byte egress) dengan badge `Belum disimpan`/`Draft Lokal`, serta penggantian raw `<select>` menjadi `<ResponsiveSelect>`. |
| 2026-12-30 | `v4.23.2` | **Hardening Proteksi Offline Mode & Fix Data-Loss `storeServicesHubService.ts`**: Menutup 6 celah offline nyata pada Cek Surat Jalan Store: (1) **Fix Bug Kritis Data-Loss**: mengganti `getSystemDocs().catch(() => [])` (yang diam-diam mengembalikan `[]` saat jaringan putus!) menjadi `readSystemDocListStrict` berbasis `supabaseFetch` langsung yang melempar error jika gagal + guard `navigator.onLine === false` sehingga `wms_system_docs` tidak pernah tertimpa array kosong; (2) Short-circuit offline 0ms di `fetchCollectionRecords`; (3) **Durable IndexedDB Draft (`wms_idb_store_sj_drafts_v1`) & Offline Sync Outbox (`wms_idb_store_sj_outbox_v1`)** dengan mirror ID `localStorage` (`wms_store_sj_outbox_ids_v1`), `saveStoreSjCheckOfflineSafe`, dan singleton lock `syncPendingStoreSjOfflineOutbox`; (4) Impor CSV/Excel & Simpan kini 100% jalan offline + auto-sync saat online kembali; (5) Integrasi ke `OfflineProtectionBar.tsx` global & `beforeunload` guard; (6) Guard jujur pada unggah foto Google Drive, Live Chat, dan Hapus dokumen saat offline (`Salin Selisih WA` tetap jalan offline). |
| 2026-12-30 | `v4.23.3` | **Kartu Ringkasan KPI Interaktif sebagai Filter & Fix Bug Chat Langsung Sisi `@warehouse` (`StoreSjCheckSection.tsx`, `storeServicesHubService.ts`)**: (1) 4 kartu ringkasan atas (`Total Qty SJ` → `all`, `Qty Fisik Dicek` → `terscan`, `Selisih Kurang` → `kurang`, `Selisih Lebih / Ekstra` → `lebih_ekstra`) diubah dari `<div>` statis menjadi `<button type="button">` interaktif dengan toggle filter, jumlah SKU, ring & label `Filter aktif`, auto-scroll halus ke bar filter bila di luar layar, serta sinkronisasi 1:1 dengan pill filter item (`Semua`, `Sudah Dicek`, `Kurang`, `Sesuai`, `Lebih / Ekstra`). (2) Fix bug `self-DM` saat `@warehouse` mengimpor SJ (`created_by_username === 'warehouse'` kini dilewati dan dialihkan ke `resolveStoreUsernameHint`), perbarui label tombol menjadi `Chat Langsung Store` / `Chat Store` saat login `@warehouse`, sertakan `computeStoreSjTotals` saat simpan status `dilaporkan`, dan perbaiki mapping `resolveStoreUsernameHint` sesuai `wms_users` (`chocolvt`, `chocolwt`, `chocoblws`, `chocobpms`, `chocopnk`, `chocoepm`, `chocopim`). |
| 2027-01-01 | `v4.27.0` | **Scan Terbaru di Atas & `LastScanSpotlightCard` untuk Pengecekan SJ Store & Warehouse Loading Dock (`src/index.css`, `LastScanSpotlightCard.tsx`, `StoreSjCheckSection.tsx`, `DistribusiStoreTab.tsx`)**: Setiap barcode yang discan otomatis naik ke **Baris #1** (default `Scan Terbaru di Atas` + toggle 1-klik `Urutan SJ`, **0-byte egress** & urutan tidak melompat saat klik manual `+`/`-`). Menambahkan kartu konfirmasi `LastScanSpotlightCard` (status semantik `+1 Masuk` / `Pas dengan SJ` / `Lebih +N` / `Di Luar SJ`, `Scan #N`, waktu, Nama Produk + Size, SKU, progress `Scan/SJ`, tombol cepat **`-1`**, notice filter aktif + `Tampilkan Semua`), badge inline **`Baru Discan`** dengan animasi `.wms-scan-flash` yang aman terhadap `React.memo` dan tidak me-unmount baris, serta pembersihan state tracking per draft saat reset/hapus/submit. |
| 2027-01-01 | `v4.27.2` | **Perbaikan Default `Gaia Pontianak`, Penanda Store Dobel & Hierarki Header `No. SJ` / `Asal → Tujuan` (`StoreServicesHubTab.tsx`, `ManualShipmentTab.tsx`, `StoreSjCheckSection.tsx`, `DistribusiStoreTab.tsx`)**: Mengganti default dropdown impor Warehouse dari `DEFAULT_OUTLETS[0]` menjadi `'AUTO'` (`Store: Auto dari SJ`, terdeteksi otomatis per grup CSV/Excel, disembunyikan saat detail SJ terbuka); menghilangkan duplikasi badge store di desktop (`md:hidden` di `StoreServicesHubTab` + sembunyikan pill `pengirim` bar atas `ManualShipmentTab` untuk non-store di tab `Layanan Store`); serta memperbesar **`No. SJ`** (`text-lg sm:text-2xl font-black font-mono`) dan rute **`Asal → Tujuan`** (`text-xs sm:text-sm font-extrabold`) tanpa duplikasi `store_name`. |
