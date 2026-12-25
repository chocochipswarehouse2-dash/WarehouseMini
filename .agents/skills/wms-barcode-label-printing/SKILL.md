---
name: wms-barcode-label-printing
description: Permanent standard and guardrails for Thermal Product Sticker Printing (Barcode 1D Code128 & QR 2D 50x20mm / 104x20mm Twin) in WMS Inventory (`BatchBarcodePrintModal.tsx`, `KatalogBarcodeModal.tsx`, `CetakBarcodeProdukView.tsx`, `CsvBarcodeView.tsx`, `CsvDistribusiView.tsx`, `csvToolsUtils.ts`). Activate whenever modifying thermal label layouts, Excel distribution parsing for barcode quotas, SKU/Price/Name typography, or `@page` print CSS.
---

# WMS Thermal Barcode & QR Label Printing Standard (`50×20mm` / `104×20mm`)

Skill ini mengunci standar cetak stiker barcode & QR produk agar seluruh modul (`BatchBarcodePrintModal`, `KatalogBarcodeModal`, `CetakBarcodeProdukView`, `CsvBarcodeView`, dan `CsvDistribusiView`) selalu menghasilkan label butik yang presisi, rata tengah, mudah dipindai scanner, dan bebas kebocoran data.

---

## 1. Peta File Arsitektur

| File | Peran |
| :--- | :--- |
| `src/utils/thermalBarcodeEngine.ts` | **Single Thermal Print Engine** (port CHOCOCHIPS Tools): `ThermalBarcodeConfig` global (`CHO_BARCODE_CONFIG_50x20_GLOBAL`), sinkron event `wms_thermal_barcode_config_updated`, `buildThermalPrintHtml`, & `executeDirectInPageThermalPrint` offline 100% via npm `jsbarcode` + `qrcode` pada iframe `#thermal-print-iframe`. |
| `src/components/tools/SingleThermalLabel.tsx` | Komponen pratinjau stiker 1-to-1 (Barcode 1D & QR 2D) dengan zoom, rotasi, & kalibrasi geser `offsetX`/`offsetY`. |
| `src/components/tools/ThermalLabelSettingsPanel.tsx` | Panel konfigurasi global terpadu (1-Line/2-Line Twin + Gap, Barcode/QR, Orientasi, Rotasi, Geser Posisi X/Y mm, 5 Font Family, ukuran/B/I/AA per field, Format Harga, & Tag Kustom `SALE`/`NEW323`). |
| `src/utils/csvToolsUtils.ts` | Parser Excel Distribusi (`parseDistSheetData`, `findBestDistSheet`), sanitasi ukuran (`sanitizeLabelVariant`), pembersih Title Case butik (`formatRetailProductName`), & pemecah label QR/Barcode (`parseLabelNameAndVariant`). |
| `src/components/tools/BatchBarcodePrintModal.tsx` | Modal pratinjau + cetak batch stiker `50×20mm` / `104×20mm` + pembatas `★ PEMBATAS OUTLET ★` memakai `thermalBarcodeEngine.ts`, `SingleThermalLabel`, & `ThermalLabelSettingsPanel`. |
| `src/components/tools/CsvDistribusiView.tsx` | Pembagi Excel pembagian stok -> CSV DealPOS + pengayaan Master Produk (`masterLookup`) ke `BatchBarcodePrintModal`. |
| `src/components/tools/CsvBarcodeView.tsx` | Cetak barcode dari katalog live Supabase (`master_produk`) / CSV DealPOS via `BatchBarcodePrintModal`. |
| `src/components/katalog/KatalogBarcodeModal.tsx` | Modal cetak cepat stiker produk 1 SKU / batch dari Katalog Produk. |
| `src/components/CetakBarcodeProdukView.tsx` | Halaman Cetak Label Barcode & QR Thermal (port Tools `BarcodePrinterView` ke data live `productCatalog` + Master Produk + `thermalBarcodeEngine.ts`). |

---

## 2. Invarian CSS Paged Media & Centering (Anti-Terpotong & Anti-Pinggir)

1. **Sintaks `@page` WAJIB Patuh Driver Thermal & CSS Paged Media Level 3**:
   - **DILARANG** menggabungkan ukuran panjang eksplisit dengan keyword orientasi (`size: 50mm 20mm landscape;` ditolak Chrome/Blink!).
   - Pada engine utama (`thermalBarcodeEngine.ts`), gunakan **`@page { margin: 0; }`** (biarkan driver printer thermal Windows memegang ukuran kertas aktual seperti Tools `barcode_printer_raw.html` / `index_raw_jsx.html`) atau bila menyertakan dimensi fisik di modal khusus (`KatalogBarcodeModal` / `CetakLokasiRakTab`), tuliskan **`@page { size: 50mm 20mm; margin: 0mm !important; }`** tanpa keyword `landscape`/`portrait`.
2. **Centering Elastis di Lebar Kertas Driver (`width: 100%`)**:
   - Kontainer `html, body` dan pembungkus halaman (`.print-row-page` / `.thermal-page-wrapper`) WAJIB memakai `width: 100%` + `display: flex; align-items: center; justify-content: center; margin: 0 auto` agar isi label & stiker hitam pembatas outlet (`100%` pada mode 1-line) tidak terdorong ke pinggir kiri bila kertas roll sedikit lebih lebar (mis. `53–55mm`).
   - Pada mode 2-line Twin (`104×20mm`), tiap `.sticker-cell` tetap berukuran eksplisit `${cellWidthMm}mm` dengan `gap: ${twoLineGapMm}mm` dan `flex-shrink: 0`.
3. **Anti Halaman Kosong & Anti Clipping Multi-Halaman**:
   - **DILARANG** mengunci `height: 20mm` pada `html, body` di dokumen multi-halaman (menyebabkan halaman 2 dst. terpotong di Chrome).
   - Wajib pasang `:last-child { page-break-after: auto !important; break-after: auto !important; }` agar tidak ada stiker kosong di akhir cetakan.

---

## 3. Invarian Kebersihan Data Produk & Anti-Qty-Leak

1. **Deteksi Kolom Excel Distribusi (`parseDistSheetData`)**:
   - `nameColIdx` dan `variantColIdx` **WAJIB** diinisialisasi `-1` (bukan fallback indeks kolom toko seperti `3` atau `4`).
   - Bila `variantColIdx >= startCol` (tumpang-tindih dengan kolom toko/qty), wajib di-reset ke `-1` agar qty alokasi toko (mis. `3`, `4`, `1`) tidak pernah dianggap sebagai ukuran/variant.
2. **Prioritas Master Produk (`masterLookup`)**:
   - `CsvDistribusiView` dan komponen pemanggil lain **WAJIB** memprioritaskan `nama_produk` dan `size` bersih dari Master Produk (`master_produk`) berdasarkan SKU, serta memanfaatkan `price` maupun `dealpos_channels.TP` bila kolom harga Excel kosong/nol.
3. **Sanitasi Variant & Anti-Qty di Nama (`sanitizeLabelVariant`, `parseLabelNameAndVariant`)**:
   - Angka murni `0–23` atau `>= 100` serta string `N pcs` wajib ditolak sebagai ukuran (`''`) karena merupakan angka qty (ukuran celana/sepatu valid mulai `24–99`).
   - Pola rusak seperti `MIREI TOP BLUE (S) (3)` otomatis dibersihkan menjadi `Mirei Top Blue (S)` tanpa pernah menduplikasi size `(S) (S)`.
4. **Format Huruf Ritel Butik (`formatRetailProductName`)**:
   - Nama produk ALL-CAPS (seperti hasil ekspor Excel `MIREI TOP BLUE`) otomatis diubah ke **Title Case** (`Mirei Top Blue`) secara default sambil menjaga token ukuran/akronim (`XS`, `S`, `M`, `L`, `XL`, `XXL`, `S/M`, `OS`, `UV`, `3D`, `PVC`, `V-Neck`, `A-Line`), kecuali user memilih `productNameCase = 'uppercase'` di Pengaturan Label.

---

## 4. Standar Tipografi Butik `50×20mm`

- **Barcode 1D (`CODE128`)**:
  - Padding horizontal simetris `1.4mm` (`svg` `max-width: 90%; height: auto; margin: 0 auto`) untuk menjaga *quiet zone* kiri-kanan (`>= 3.7mm` di label `50mm`) sekaligus memberi ruang teks nama produk `~47.2mm`.
  - **Anti-Potong Size pada Nama Panjang (`getAutoBarcodeNameFontPt` + Pinned `(Size)` — `v2.55.1`)**:
    - Baik `buildThermalPrintHtml` maupun `SingleThermalLabel.tsx` **WAJIB** menghitung ukuran font nama produk menggunakan `getAutoBarcodeNameFontPt(text, basePt, isUppercase, isBold, cellWidthMm)` (skala otomatis berbasis lebar karakter UPPERCASE/bold, batas aman `4.8pt–7.6pt`) agar nama panjang seperti `DOLORES PANTS GREY BLACK DENIM (XL)` menyusut halus menjadi `~5.5pt` dan tampil utuh 1 baris tanpa ellipsis.
    - Baris nama produk di 1D Barcode **WAJIB** memakai container flex terpusat dengan nama dasar (`cleanBaseName` dari `parseLabelNameAndVariant`) bermode `min-width: 0; overflow: hidden; text-overflow: ellipsis;` dan token ukuran `(${cleanVar})` terpisah bermode `flex-shrink: 0; white-space: nowrap;` — menjamin ukuran (`(XL)`, `(S)`, `(M)`, `(L)`) **TIDAK PERNAH** terpotong bahkan pada nama ekstrem `55+` karakter.
  - Hierarki visual tegas 4 baris terpusat:
    1. Batang Barcode
    2. Kode SKU (`JetBrains Mono`, `<= 7.8pt`, `font-weight: 700`, `letter-spacing: 0.25px`)
    3. Harga Produk (`Quicksand`, `<= 11.0pt`, Extra Bold `800`)
    4. Nama Produk + Size (`getAutoBarcodeNameFontPt`, `4.8–7.6pt`, + pinned `flex-shrink: 0` `(${cleanVar})`)
- **QR Code 2D (Boutique Editorial Grid — `getQrBoxSizeMm`, `getAutoQrTextMetrics`)**:
  - Ukuran QR fisik dihitung konsisten lewat `getQrBoxSizeMm` (`32–54px` → `12.6–15.6mm`, default `46px` = `14.5mm`, di-render tajam `qrMm * 16` px dengan `margin: 0` & `image-rendering: pixelated`).
  - **Lanskap (`50×20mm`)**: padding horizontal simetris `0 2.0mm`, kotak QR kiri (`qrMm × qrMm`), **garis pemisah vertikal `0.6pt solid #000000` setinggi tepat `qrMm` dengan jarak simetris `2.0mm` kiri-kanan**, serta blok informasi kanan setinggi tepat `qrMm` (`justify-content: space-between`, flush atas-bawah sejajar persis dengan sisi atas dan bawah kotak QR).
  - **Tinta Hitam Pekat `#000000` & Tipografi Auto-Fit (`getAutoQrTextMetrics`)**: semua teks memakai `#000000` (tanpa abu-abu pudar agar tajam di head thermal), terbagi menjadi grup atas (**Nama Model** + baris varian inline **`Warna | Size`** seperti `Pink | S`, atau `Size | S` bila tanpa warna — dengan token warna `min-width: 0; truncate`, pemisah `|`, & nilai size `flex-shrink: 0; font-weight: 800` tanpa kotak bingkai, serta auto-fit ukuran font via `getAutoQrTextMetrics(variantText)`), garis pemisah horizontal `0.45pt solid #000000`, serta grup bawah (**SKU** monospace + **Harga** `tabular-nums` & optional **Tag Kustom** hitam-putih terbalik).
  - **Potret (`20×50mm`)**: kolom vertikal terpusat (`padding: 2.0mm 1.6mm`), kotak QR atas, garis pemisah horizontal `0.6pt` selebar `qrMm`, lalu blok info terpusat di bawahnya.
  - Pratinjau (`SingleThermalLabel.tsx`, `KatalogBarcodeModal.tsx`) dan hasil cetak (`thermalBarcodeEngine.ts`, `KatalogBarcodeModal.tsx`) wajib menjaga rasio dan alignment **1:1 WYSIWYG**.
- **Pembatas Outlet (`★ PEMBATAS OUTLET ★`)**:
  - Latar hitam pekat (`#000000`) selebar penuh `100%` (1-line) tanpa celah putih di sisi mana pun, garis putus-putus tipis `0.6pt dashed #ffffff`, nama outlet tebal dengan **auto-fit font (`6.4pt–9.0pt`)** berdasarkan panjang nama toko agar tidak terpotong `...`, baris kedua opsional `dividerSubtitle` (`JetBrains Mono 6.0pt`, mis. kode tiket `BRC-261225-549` terpisah dari nama toko), serta ringkasan `TOTAL: X PCS • Y SKU` (+ tanggal). Dilarang menggabungkan nama toko dan nomor tiket ke dalam 1 string `outletName` panjang karena akan memotong nomor tiket di label `50×20mm`.

---

## 5. Checklist Regresi Sebelum Rilis Perubahan Barcode

- [ ] Semua cetak Barcode & QR (`CetakBarcodeProdukView`, `CsvBarcodeView`, `CsvDistribusiView` / `BatchBarcodePrintModal`) memakai `thermalBarcodeEngine.ts` + pengaturan global tersinkron (`CHO_BARCODE_CONFIG_50x20_GLOBAL`), bukan script CDN.
- [ ] `@page` menggunakan `@page { margin: 0; }` (`thermalBarcodeEngine.ts`) atau dimensi valid tanpa kombinasi `<length> <length> landscape/portrait`.
- [ ] `parseDistSheetData` pada file Excel tanpa kolom Variant (hanya kolom Nama Produk berisi `(S)` diikuti kolom toko berisi angka qty) menghasilkan `variant === ''` dan qty alokasi tetap akurat.
- [ ] Nama ALL-CAPS seperti `MIREI TOP BLUE (S)` dirender rapi `Mirei Top Blue (S)` (Title Case, tanpa angka qty `(3)`).
- [ ] Pembatas Outlet hitam penuh edge-to-edge tanpa strip putih kanan dan barcode 1D rata tengah simetris di Chrome Print Preview.
- [ ] `npm run lint` dan `npm run build` lolos 0 error.
