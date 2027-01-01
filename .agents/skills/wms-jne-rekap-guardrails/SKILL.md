---
name: wms-jne-rekap-guardrails
description: Guardrails, Google Sheets JNEmember (A..K) & JNECorporate (A..L) column schemas, 2-way description sync & VLOOKUP Col K protection invariants, role-based Edit/Delete rules (Admin & Warehouse), and multi-source parsing standards for Rekap Tagihan JNE. Activate whenever modifying JneRekapView.tsx, jneRekapService.ts, jneRekapParser.ts, or gas/jne_tagihan_backend.js.
---

# WMS Rekap Tagihan JNE (`JNEmember` & `JNECorporated`) — Guardrails & Invariants

Wajib dibaca dan dipatuhi oleh **SEMUA agen coding** setiap kali mengubah modul **Rekap Tagihan JNE** (`src/components/JneRekapView.tsx`, `src/services/jneRekapService.ts`, `src/services/jneRekapParser.ts`, `gas/jne_tagihan_backend.js`, `src/services/permissions.ts`) serta **wajib mematuhi `.agents/skills/wms-antislop-copy/SKILL.md`** dalam seluruh label/teks UI.

---

## 1. Sumber Kebenaran Google Sheets (`1AvDc-u_mcxn3WwW6CV4WYfq05sWl4opdLJ2oC7SUP1k`)
- **GAS Script ID**: `1Z1cIj3vnYR_CxK_SLuFqeOvlxnT5dUf7brhgW2X1Njj-Qr0qC7F9QmgZ`
- Parameter routing: `sheet=member` (default) atau `sheet=corporate` di `doGet` & `doPost`.

### A. Tab `JNEmember` (`sheet=member`, `gid = 1026608111`, A..K)
1. **Kolom A (1)**: `""` *(Margin kosong)*
2. **Kolom B (2)**: `No`
3. **Kolom C (3)**: `Cnote No` *(Format teks `@`, mis. `013790032629726`)*
4. **Kolom D (4)**: `Deskripsi pengiriman` *(Sinkron 2 Arah WMS <-> GSheet)*
5. **Kolom E (5)**: `Services` *(Kode asli JNE: `CTC23`, `REG23`, `CTCYES23`, `YES23`, `JTR23`, dll.)*
6. **Kolom F (6)**: `Receiver Name`
7. **Kolom G (7)**: `Destination`
8. **Kolom H (8)**: `Shipper Name` *(Default: `CCH-CHOCOCHIPS`)*
9. **Kolom I (9)**: `Amount` *(Numerik Rupiah `"Rp   "#,##0`)*
10. **Kolom J (10)**: `Tanggal Pengiriman` *(`Date` format `dd/mm/yyyy`)*
11. **Kolom K (11)**: `Agen` *(Default: `JNE Member`)*

### B. Tab `JNECorporated` (`sheet=corporate`, Nama Sheet Asli: `JNECorporate`, `gid = 843586287`, A..L)
1. **Kolom A (1)**: `""` *(Margin kosong)*
2. **Kolom B (2)**: `No Resi` *(Format teks `@`, mis. `0148192500000060`, `CGKEC79399447826`)*
3. **Kolom C (3)**: `Deskripsi pengiriman` *(Sinkron 2 Arah WMS <-> GSheet)*
4. **Kolom D (4)**: `Tanggal Kiriman` *(`Date` format `dd/mm/yyyy`)*
5. **Kolom E (5)**: `Nama Penerima`
6. **Kolom F (6)**: `Alamat Penerima` *(Alamat jalan lengkap)*
7. **Kolom G (7)**: `Kota Tujuan Penerima`
8. **Kolom H (8)**: `Service` *(`REG23`, `CTC23`, `YES23`, `CTCYES23`, `YES`, `YES*`)*
9. **Kolom I (9)**: `Ongkir` *(Numerik Rupiah)*
10. **Kolom J (10)**: `Nominal Asuransi` *(Numerik, default `0`)*
11. **Kolom K (11)**: `Status Pembayaran` (**READ-ONLY VLOOKUP FORMULA**: `=IFERROR(VLOOKUP(B{row},'Tagihan JNECorporate'!L:N,3,0),"Belum Ada Tagihan")`)
12. **Kolom L (12)**: `Agen` *(Default: `JNECorporated`)*

---

## 2. Invarian Kritis Penulisan & Sinkronisasi 2 Arah
1. **Deteksi Baris Terakhir Berbasis Kolom Resi (`findLastDataRowByResiCol`)**:
   - Pada `JNECorporate`, formula `VLOOKUP` di Kolom K terisi sampai baris 2961+ meski baris 2697 ke bawah masih kosong resinya. **DILARANG** memakai `sheet.getLastRow() + 1` untuk append — wajib memindai Kolom Resi (`resiCol`) dari bawah ke atas agar baris baru langsung masuk setelah resi terakhir yang terisi, dan `doGet` wajib melewati baris tanpa `No Resi`.
2. **Proteksi Rumus VLOOKUP Kolom K `JNECorporate`**:
   - **DILARANG** menimpa Kolom K (`Status Pembayaran`) dengan teks biasa saat `upsertRecords` atau `updateRecord`. GAS wajib menulis rentang `B..J` dan `L` secara terpisah, serta hanya mengisi formula `VLOOKUP` pada baris baru jika sel Kolom K-nya belum berformula.
3. **Proteksi Leading Zero `Cnote No` / `No Resi`**:
   - Di GAS (`gas/jne_tagihan_backend.js`), **WAJIB** memanggil `.setNumberFormat("@")` pada Kolom Resi (`C` untuk member, `B` untuk corporate) **SEBELUM** `.setValues(...)` agar resi angka panjang tidak terpotong nol depan (`0137900...`, `014819...`) maupun berubah menjadi notasi ilmiah (`1.9126E+14`).
4. **Jangan Memangkas Kode `Services`**:
   - Pertahankan kode layanan asli (`CTC23`, `REG23`, `CTCYES23`, `YES23`, `YES`, `YES*`) apa adanya.
5. **Sinkronisasi 2 Arah Aman Deskripsi Pengiriman**:
   - Edit inline maupun batch hanya menulis ke `cfg.descCol` (`D` untuk member, `C` untuk corporate) dengan `LockService`, dan import tidak pernah mengosongkan deskripsi manual yang sudah ada secara default.
6. **Dilarang Auto-Match Berdasarkan Nama Penerima**.
7. **IndexedDB Cache + 200-Row Block Delta Sync (`WMS_LOCAL_DB` `meta` store)**:
   - Cache resi JNE (`jne_rekap_idb_member_v1`, `jne_rekap_idb_corporate_v1`) wajib disimpan di IndexedDB (`loadJneSnapshotFromIndexedDb` / `saveJneSnapshotToIndexedDb`) — DILARANG menyimpan ribuan baris ke `localStorage` agar tidak kena `QuotaExceededError`.
   - `doGet` di `gas/jne_tagihan_backend.js` wajib mendukung parameter delta (`client_sig`, `client_count`, `since_row`, `bs` = hash FNV-1a per blok 200 baris) dan mengembalikan `mode: "unchanged"` (~250B), `mode: "delta"` (`changed_blocks` + baris blok berubah saja), atau `mode: "full"` (dengan *self-healing* otomatis jika `merged.length !== total_records`). Mutasi lokal wajib mengosongkan `signature` sementara agar sinkronisasi berikutnya menarik blok terbaru.

---

## 3. Hak Akses Role (`canManageJneRekap`) & Standar UI Anti-Slop
- **Isi/Ubah Deskripsi & Tambah/Import Data**: Semua user dengan akses `canAccessJneRekap(session)`.
- **Edit Lengkap (`updateRecord`) & Hapus Baris (`deleteRecords`)**: Wajib dijaga `canManageJneRekap(session)` (Admin & Warehouse).
- **Copywriting UI**: Dilarang memunculkan huruf kolom mentah (`Kolom D Kosong`) atau istilah teknis AI (`memparsing`); gunakan istilah natural (`Perlu Isi Deskripsi`, `Deskripsi Lengkap`, `Total Resi`) sesuai `.agents/skills/wms-antislop-copy/SKILL.md`.
- **Akurasi Penghitungan `categoryCounts` & Persentase Terisi (`JneRekapView.tsx`)**: Karena `classifyJneDeskripsi(r.deskripsi)` sudah mengembalikan `'EMPTY'` untuk deskripsi kosong, loop `categoryCounts` **WAJIB** hanya melakukan `counts[cat] = (counts[cat] || 0) + 1` dan `if (cat !== 'EMPTY') counts.FILLED++` (**DILARANG** menambah `counts.EMPTY++` kedua kalinya agar hitungan kartu & tab `Perlu Isi Deskripsi` tidak dobel 2x). Selain itu, persentase kartu `Deskripsi Lengkap` selama `categoryCounts.EMPTY > 0` **WAJIB** dibatasi maksimal `99%` (`Math.min(99, Math.floor(...))`) agar tidak membulatkan `1512/1514` menjadi `100% sudah terisi`.

---

## 4. Guardrails Import Data Portal `JNECorporated` (Isolasi Ketat dari `JNEmember`)
1. **Isolasi Parser (`extractMemberRecordsFromMatrix` vs `extractCorporateRecordsFromMatrix`)**:
   - Logika ekstraksi `JNEmember` (`extractMemberRecordsFromMatrix`) dan `JNECorporated` (`extractCorporateRecordsFromMatrix`) **WAJIB dipisahkan total**. Perubahan pada parser Corporate **dilarang** mengubah perilaku kolom, default `Shipper Name` (`CCH-CHOCOCHIPS`), atau fallback `JNEmember`.
   - Di `JNEmember`, pencocokan pengirim memakai word boundary `\bpengirim\b` (bukan `/pengirim/`) agar header `Deskripsi pengiriman` tidak pernah salah terbaca sebagai kolom pengirim.
2. **Format Export Portal JNE Corporate (35 Kolom HTML `.xls` / `.html`)**:
   - File `.xls` hasil unduhan portal JNE Corporate sebenarnya berupa dokumen **HTML `<table class='table' border='1'>`** dengan 35 kolom.
   - `parseExcelJneFile` & `parsePastedJneText` wajib mendeteksi tabel HTML non-biner (`isHtmlTableBuffer` + `parseHtmlTableMatrices`) dan membaca teks sel secara **verbatim** (mencegah SheetJS mengubah 16-digit `0191260023772206` menjadi notasi ilmiah `1.9126E+14` atau memangkas angka `0` di depan).
   - Pemetaan kolom wajib export 35 kolom JNE Corporate -> `JNECorporate`:
     - `No Resi` (Kolom 9) -> `no_resi` (**DILARANG** terbentur `Kode Kota Pengirim Booking Cnote` yang mengandung kata `Cnote`)
     - `Order Id` (Kolom 10) -> `deskripsi` (biarkan kosong `""` jika `Order Id` kosong seperti pada resi `CGKEC...`; **DILARANG** mengambil `Deskripsi Status` atau `Keterangan Status Penerima`)
     - `Tanggal Kiriman` (Kolom 13) -> `tanggal` (format portal `28-NOV-2026 20:02` wajib dinormalisasi ke `YYYY-MM-DD`; fallback ke `Tanggal Serah Terima / Pickup` hanya jika `Tanggal Kiriman` kosong; **DILARANG** mengambil `Tanggal Unduh`)
     - `Nama Penerima` (Kolom 15) -> `nama_tujuan`
     - `Alamat Penerima` (Kolom 16) -> `alamat_penerima` (rapikan spasi/newline berlebih)
     - `Kota Penerima` (Kolom 20) -> `alamat_tujuan` (**DILARANG** mengambil `Kode Kota Pengirim Booking Cnote` atau `Kota Pengirim`; fallback ke `Kota Penerima Booking Cnote` hanya jika kosong)
     - `Service` (Kolom 23) -> `layanan` (pertahankan kode asli `REG23`, `CTC23`, `YES*`)
     - `Ongkir` (Kolom 27) -> `nominal` (**DILARANG** mengambil `Harga Barang`)
     - `Nominal Asuransi` (Kolom 28) -> `asuransi`
3. **Proteksi Leading Zero `0191...` & Format Tanggal Bernama Bulan di GAS**:
   - `cleanResi` (`jneRekapParser.ts`) dan `cleanCnote` (`gas/jne_tagihan_backend.js`) wajib memulihkan `0` di depan untuk pola `^191\d{12,13}$` (selain `1379\d{10}` dan `14819\d{10,12}`) serta `pickResiFromCells` menangani fallback angka biner bila file `.xls` HTML sempat dibuka lalu di-save ulang menjadi `.xlsx`.
   - `normalizeDate` (`jneRekapParser.ts`) serta `normalizeSheetDateToIso` & `parseIsoToSheetDateCell` (`gas/jne_tagihan_backend.js`) wajib mendukung format tanggal bernama bulan dengan pemisah tanda hubung seperti `28-NOV-2026 20:02`.

---

## 5. Export Tagihan JNE Resmi untuk Finance (`src/services/jneBillingExport.ts`, `v2.54.0`)
- **0 Byte Extra Egress**: Berjalan 100% client-side dari state data yang sudah termuat di `JneRekapView` (tanpa query Supabase/GAS tambahan) dengan dynamic import `exceljs`, `jspdf`, & `jspdf-autotable`.
- **Pilihan Periode & Cakupan**: Pengguna dapat memilih preset cepat (`Bulan Ini`, `Bulan Lalu`, `14 Hari`, `7 Hari`, `Semua Tanggal`) atau rentang tanggal custom (`Dari Tanggal` s/d `Sampai Tanggal`), cakupan (`Semua Resi di Periode` vs `Ikuti Filter Tabel Aktif`, plus opsi `Hanya Belum Ada Tagihan` untuk Corporate), No. Dokumen, & Catatan Finance, disertai live preview total resi, total ongkir/asuransi, dan peringatan bila masih ada deskripsi kosong.
- **Standar Format Formal Anti-AI-Slop (Monokrom Slate/Korporat, Bebas Emoji/Pelangi)**:
  - **PDF (`.pdf` Landscape A4)**: Kop `CHOCOCHIPS` + `REKAPITULASI TAGIHAN PENGIRIMAN JNE MEMBER/CORPORATE`, kotak metadata + ringkasan tagihan ber-border, tabel grid full-border ber-header gelap `#1E293B` berulang per halaman, `No. Resi` monospace, angka Rupiah rata kanan, baris `TOTAL TAGIHAN`, blok tanda tangan 3 kolom (`Diajukan Oleh`, `Diperiksa Oleh / Tim Finance`, `Disetujui Oleh / Finance Manager`) anti-terpotong halaman, serta footer `Halaman X dari Y`.
  - **Excel (`.xlsx` via `exceljs`)**: Landscape A4 print setup (`fitToWidth: 1`, repeating header row 9, frozen pane), kop dokumen & kotak ringkasan ber-border, full border setiap sel (`#CBD5E1` / `#1E293B`), `No. Resi` wajib format teks `'@'` (anti hilang nol depan), kolom nominal format `'"Rp "#,##0'`, rumus `=SUM(...)` aktif pada baris Grand Total & kotak ringkasan (serta `=I{r}+J{r}` untuk Total Corporate), dan blok tanda tangan Finance di bagian bawah.

---

## 6. Modul Tab `Kargo` (`SCM Kargo` & `MPS Kargo` — `v4.3.0`)
- Menu `rekap_tagihan_jne` tampil sebagai **`Tagihan`** dengan 3 tab utama: **`JNE Member` | `JNE Corporate` | `Kargo`**.
- Tab `Kargo` di-lazy-render via `src/components/KargoRekapTab.tsx` (terbagi menjadi sub-tab **`SCM Kargo`** dan **`MPS Kargo`**) tanpa mengubah logika Google Sheets `JNEmember`/`JNECorporate`.
- **Storage & Egress**: data disimpan di Supabase A `wms_system_docs` (`wms_kargo_billing_scm_v1`, `wms_kargo_billing_mps_v1`) dengan watermark gate (~150B), SWR 60s, in-flight dedup, dan cache IndexedDB (`localDb.ts`). Foto SJ diunggah terkompresi WebP ke Google Drive folder `'Tagihan Kargo SJ'` via `uploadImageToGdrive`.
- **Parser (`kargoRekapParser.ts`)**: mendukung import Foto SJ/resi via `/api/ai` Gemini Vision (termasuk foto miring & multi-slip SPB dalam 1 foto), Excel (`.xlsx`/`.xls`), dan CSV (`.csv`), dengan kolom `tanggal_bayar` (inline & massal) serta `foto_sj_urls` terlampir.

---

## 7. Standar Mode Berdampingan / Split View & Anti-Truncate No. Resi (`v4.24.0`)
- **Full Unclipped No. Resi**: Kolom `No. Resi & Tanggal` (`lg:w-[19%]`) wajib memakai `break-all leading-tight` (dilarang `truncate`), kolom `Aksi` minimal `lg:w-[13%]`, dan editor inline Deskripsi di mode tabel memakai 2 baris bertumpuk (`w-full` `<input>` + `[Simpan] [Batal]`) agar tidak pernah terpotong.
- **Split Operational List & Compact KPI Strip (`useWorkspacePane`)**: Saat `isCompactPane` (`< 1040px`) aktif di Split View:
  - 4 kartu KPI diringkas menjadi **1 baris strip interaktif** (`Detail KPI` untuk memperluas).
  - Mode `Tabel` otomatis beralih ke **Split Operational List** (0 horizontal scroll, `No. Resi` penuh 16 digit, input `Deskripsi Pengiriman` lebar penuh, tombol `Ubah` & `⋯` utuh) dengan toggle 1-klik **`Ringkas Split | Tabel Lebar`**.
- **Human-Verified Split Bridge (`splitPaneBridge.ts`, tetap 0 auto-match)**:
  - Saat berdampingan dengan `Pesanan Saya`, setiap baris menampilkan tombol **`Cari di Pesanan`** (`dispatchSplitSearchPesanan`) yang membuka & mencari nama penerima di `ManualShipmentTab`.
  - Event masuk `wms:split-fill-jne-desc` hanya memfokuskan & mengisi nilai pratinjau di editor inline Deskripsi (**DILARANG auto-save ke Google Sheets**); user wajib memverifikasi lalu menekan `Enter` / `Simpan`.

