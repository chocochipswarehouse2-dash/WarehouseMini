# 📋 Blueprint Final & PRD: Tab `Internal Request` (Pesanan Saya) & Modul `Kurir Internal`

> **Status**: `✅ BLUEPRINT FINAL — SIAP EKSEKUSI BERTAHAP (Fase 1 → 3)`  
> **Tanggal Dibuat / Finalisasi**: 2026-12-26  
> **Pemilik Proses**: Tim Marketing/Pengaju Internal, Admin/Warehouse (Fulfilment & Dispatcher), Picker/Packer, Store (Request Pickup), & Kurir Internal  
> **Keterkaitan Modul**: `PesananSayaView` (`InternalRequestTab`), `AllOrdersUnifiedTab`, `PickingTasksView`, `UniversalPackingWorkspace`, `UniversalHandoverWorkspace`, `ManualShipmentTab`, `AlterationRepairTab`, `ReturBarangTab`, `PengirimanStoreTab`, `permissions.ts`

---

## 1. Seluruh Keputusan Rancangan Final (16 Poin Terkunci)

| No | Aspek Rancangan | Keputusan Final User |
| :-: | :--- | :--- |
| 1 | **Penamaan & Penempatan UI Permintaan** | Masuk di halaman **`Pesanan Saya` (`PesananSayaView`)** sebagai tab bernama **`Internal Request`**. Hak akses tab, tombol, dan data dibatasi ketat sesuai role masing-masing (`Marketing` / User Pengaju vs `Admin` / `Warehouse`). |
| 2 | **Pembuat Permintaan & Role** | Tim Marketing/KOL memiliki login WMS sendiri (**role baru `Marketing` / Pengaju Internal Request**); Admin/Warehouse mengecek stok & memproses fisik sampai kirim. |
| 3 | **Visibilitas & Isolasi Role `Marketing`** | **(a)** Di halaman `Pesanan Saya`, role `Marketing` **hanya melihat tab `Internal Request`** (tab Marketplace, Manual, Alter, Analisa, Rekap Cut-Off, & Hambatan Picking disembunyikan total). **(b)** **Kolaboratif 1 divisi**: sesama user `Marketing` dapat melihat seluruh `Internal Request` divisinya. **(c)** **Tanpa indikator stok**: pemilih produk Marketing **tidak menampilkan angka/status stok** (`0 byte` query stok rak); Marketing bebas memilih produk Master Produk, lalu **Admin/Warehouse** yang mengecek ketersediaan atau membantu *fulfil* / tarik dari Store lain. |
| 4 | **Cara Input Massal** | Mendukung **2 cara sekaligus**: **(a) Form Manual Multi-Penerima** di dalam 1 permintaan, dan **(b) Upload Excel Template** (`1 baris = 1 item produk per penerima`, otomatis digabung per penerima). |
| 5 | **Alur Persetujuan (Approval)** | **Tanpa approval atasan** — permintaan yang disubmit langsung masuk ke antrean Admin/Warehouse di tab `Internal Request`. |
| 6 | **Batas Edit Mandiri Pengaju (`Lock Rule`)** | Selama paket penerima masih berstatus awal (**belum masuk Batch Picking gudang**), pengaju bebas edit alamat/penerima/produk/batal sendiri. Begitu Admin/Warehouse sudah klik **`Proses Batch (Picking)`**, edit langsung terkunci — pengaju menggunakan tombol **`Ajukan Perubahan / Tukar / Batal`** agar masuk notifikasi ke Admin/Warehouse. |
| 7 | **Gudang Endorsement & Nomor SJ Mutasi DealPOS** | **`Endorsement` adalah gudang virtual DealPOS**. Input **Nomor SJ Mutasi DealPOS (`Marketplace/Warehouse → Endorsement`) fleksibel 2 mode**: bisa **Batch Gabungan** (1 No. SJ induk/batch diturunkan ke item-item terkait) **maupun Terpisah Sendiri-Sendiri** (per penerima atau per item SKU), dilengkapi tabel ringkasan total Qty per SKU untuk memudahkan input DealPOS. |
| 8 | **Produk Jualan vs Produk Non-Jualan** | **Produk Jualan (`catalog`)**: lookup ketat Master Produk (`lookupProductBySku`), dicek stoknya oleh Warehouse, masuk `picking_list` & `#OUT` `log_produk`, wajib scan barcode saat packing. **Produk Non-Jualan (`non_catalog` — freegift/hamper/produk luar)**: teks bebas + qty + foto opsional, **tanpa stok** (tidak memotong `log_produk`, dicentang manual saat scan packing). |
| 9 | **Notifikasi Retur / Barang Dikembalikan** | Karena barang kembali tidak pasti di awal, disediakan fitur bagi **User / Marketing untuk menandai pesanan/item mana yang akan diretur atau dikembalikan** sebagai **notifikasi & penanda aktif di WMS** agar Admin/Warehouse mengetahui, memantau kedatangan fisiknya, dan mengonfirmasi saat barang sudah diterima gudang (serta membuat kiriman pengganti bila kasusnya tukar barang). |
| 10 | **Update Resi Ekspedisi Luar** | **Manual** (input satuan, bulk update, atau scan tautkan resi 1-langkah di meja Packing/Handover) untuk JNE, Lion Parcel, J&T, Instan 3PL, dll. |
| 11 | **QR Code Terintegrasi Penuh** | **SJ Picking A4** memakai QR `#OUT WA...` (`invoice_picking`); **Label Paket A6** memakai QR `IRQ-YYMMDD-XXXX` yang terintegrasi untuk **Scan Packing**, **Scan Serah Kurir Ekspedisi**, **Scan Ambil & Serah Paket oleh Kurir Internal**, serta **Scan Terima Barang Kembali di Gudang**. |
| 12 | **Akun Login Kurir Internal** | Mendukung **keduanya**: **(a) Karyawan HR eksisting** dengan jabatan/role `Kurir`, serta **(b) Akun Kurir Freelance/Eksternal** non-karyawan (`shared_ops` / tidak masuk payroll tetap HR). |
| 13 | **Pembagian Tugas Kurir (`Dispatcher-Driven`)** | **100% Admin/Warehouse yang membagi tugas ke Kurir** (Kurir tidak mengambil sendiri dari pool terbuka; Kurir hanya menjalankan daftar tugas & rute yang ditugaskan Admin/Warehouse kepadanya). |
| 14 | **Alur Request Pickup (Jemput Barang)** | **Marketing** (jemput barang KOL/event) maupun **Store** (jemput barang alter/tarik stok) **dapat mengajukan Request Pickup**, yang **masuk terlebih dahulu ke Antrean Admin/Warehouse (Dispatcher)** untuk diverifikasi lalu diteruskan/ditugaskan ke Kurir Internal. |
| 15 | **Rute Perjalanan Kurir** | **Daftar titik tugas berurutan + tombol buka Google Maps navigasi per titik & rute multi-titik** (**gratis Rp0**, tanpa API key berbayar). |
| 16 | **Bukti Serah Terima (POD) Kurir** | **Foto bukti kamera live (Google Drive) + Nama penerima/pemberi barang + Titik GPS otomatis** saat penyelesaian tugas (didukung Offline Outbox). |

---

## 2. Diagram Alur Proses End-to-End

```mermaid
flowchart TD
    subgraph MKT["1. Pengaju (Role Marketing / User Berizin) — Tab Internal Request"]
        A1["Buat Permintaan Massal (REQ-YYMMDD-XXX)<br/>Kategori: Endorsement • Affiliate • KOL • Hamper • KOL Event • Lainnya"]
        A2["Input Multi-Penerima (Form Manual / Upload Excel)<br/>Pilih Produk Master (Tanpa Angka Stok) + Item Non-Jualan (Freegift/Hamper)"]
        A1 --> A2
    end

    subgraph WH["2. Admin / Warehouse — Verifikasi Stok, DealPOS & Gudang"]
        B1["Cek Ketersediaan Stok ATP & Stok Cabang Store<br/>• Ready di Gudang → Lanjut Batch<br/>• Kosong di WH → Bantu Tarik Store / Konfirmasi Ganti Varian / Parsial"]
        B2["Proses Batch Picking & SJ Mutasi DealPOS<br/>• Buat Tugas Picking (Warehouse & split -BF Blok F)<br/>• Input No. SJ DealPOS (Bisa Batch Gabungan / Bisa Per Penerima-Item)<br/>• Cetak SJ Picking A4 (QR #OUT) & Label Paket A6 (QR IRQ-...)"]
        B3["Picking Rak (App Picking / WA #OUT) → Scan Packing Meja<br/>Scan Barcode SKU Jualan + Ceklis Item Non-Jualan + Foto Bukti GDrive"]
        B1 --> B2 --> B3
    end

    subgraph EXP["3A. Pengiriman via Ekspedisi / 3PL (JNE, Lion, J&T, Instan)"]
        C1["Input Resi Manual / Scan Tautkan Resi"]
        C2["Scan Serah Terima Kurir (UniversalHandoverWorkspace)"]
        C3["Update Status Manual: Dikirim → Diterima"]
        C1 --> C2 --> C3
    end

    subgraph COURIER["3B. Modul Kurir Internal (Admin Dispatcher → Login Kurir)"]
        D0["Request Pickup dari Marketing / Store / Alter / Retur"]
        D1["Antrean Dispatcher Admin/Warehouse<br/>Gabungan Paket Antar (Internal Request, Manual, Alter, Retur, Store) + Request Pickup"]
        D2["Admin/Warehouse Bagi Tugas & Susun Urutan Rute ke Kurir"]
        D3["Aplikasi Mobile Kurir: Scan QR Ambil Paket → Navigasi Google Maps Rute<br/>→ Selesaikan Titik (Foto Live GDrive + Nama Penerima + GPS)"]
        D0 --> D1
        D1 --> D2 --> D3
    end

    subgraph RETURN["4. Notifikasi Retur / Barang Kembali & Tukar"]
        E1["Tukar / Revisi Tengah Proses<br/>(Marketing klik Ajukan Perubahan → Admin proses Delta Picking / Kembalikan #IN)"]
        E2["Tandai Akan Diretur / Dikembalikan (Oleh Marketing / User)<br/>Muncul Notif & Badge di WMS Admin/Warehouse → Opsional Ajukan Pickup Kurir<br/>→ Admin Konfirmasi Barang Diterima Gudang (+ Paket Pengganti bila Tukar)"]
    end

    A2 --> B1
    B3 -->|Ekspedisi Luar| C1
    B3 -->|Kurir Internal| D1
    B2 -.->|Terkunci setelah Batch| E1
    C3 -.->|Ada Retur / Kembali| E2
    D3 -.->|Ada Retur / Kembali| E2
    E2 -.->|Perlu Dijemput| D0
```

---

## 3. Matriks Hak Akses & Isolasi UI Per Role (`permissions.ts`)

Mematuhi aturan ketat **`GEMINI.md` §8B (Isolasi UI Berbasis Role & 0-Byte Egress Bocor)**:

| Fitur / Aksi | `Admin / Superadmin / Warehouse / Fulfillment` | `Marketing` (Role Baru) | `Store` (`isStoreAccountSession`) | `Kurir Internal` (Role Baru) | `Customer Service` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Tab `Internal Request` di `Pesanan Saya`** | **Penuh** (Semua permintaan + proses gudang) | **Akses Kolaboratif Divisi** (Hanya tab ini di `Pesanan Saya`) | ❌ Diblokir (`0 egress`) | ❌ Diblokir (`0 egress`) | Opsional baca-saja jika diizinkan izin granular |
| **Lihat Angka Stok Gudang / Store & Hambatan Picking** | ✅ Ya (On-demand ATP + rekomendasi Tarik Store) | ❌ **Disembunyikan (`0 egress` stok)** | ❌ Diblokir (`0 egress`) | ❌ Diblokir (`0 egress`) | Khusus kanal Marketplace |
| **Buat / Upload Excel `Internal Request`** | ✅ Ya | ✅ Ya | ❌ Tidak | ❌ Tidak | ❌ Tidak |
| **Edit Langsung Paket `Internal Request`** | ✅ Semua tahap (dengan guard aman) | ✅ Hanya saat `Belum Diproses Batch`; setelah itu tombol **`Ajukan Perubahan/Batal`** | ❌ Tidak | ❌ Tidak | ❌ Tidak |
| **Tandai Notif `Akan Diretur / Dikembalikan`** | ✅ Ya + Konfirmasi `Sudah Diterima Gudang` | ✅ Ya (kirim notif ke Admin/WH + lihat status terima) | ❌ Tidak | ❌ Tidak | ❌ Tidak |
| **Proses Batch Picking, Cetak A4/A6, Input SJ DealPOS, Update Resi** | ✅ Ya | ❌ Disembunyikan (hanya lihat status, resi, & bukti kirim/POD) | ❌ Tidak | ❌ Tidak | ❌ Tidak |
| **Ajukan `Request Pickup` Kurir Internal** | ✅ Ya (langsung masuk & bagi tugas) | ✅ Ya (masuk antrean Admin/WH) | ✅ Ya (jemput alter/tarik stok → masuk antrean Admin/WH) | ❌ Tidak | ❌ Tidak |
| **Panel `Dispatcher Kurir Internal` (Bagi Tugas & Rute)** | ✅ Ya | ❌ Tidak | ❌ Tidak | ❌ Tidak | ❌ Tidak |
| **Workspace Mobile `Tugas Kurir Saya`** | Preview/Monitoring | ❌ Tidak | ❌ Tidak | ✅ **Halaman Utama Default** | ❌ Tidak |

---

## 4. Rancangan Detail Tab `Internal Request` (`PesananSayaView`)

### 4.1 Struktur Data 2 Tingkat & Penomoran
1. **Header Permintaan (`REQ-YYMMDD-XXX`)**:
   - Menyimpan konteks kegiatan massal: **Judul Kegiatan** (mis. *"PR Package Koleksi Baru — 25 KOL"*), **Kategori** (`Endorsement`, `Affiliate`, `KOL`, `Hamper`, `KOL Event`, `Lainnya`), **Pengaju**, **Target Tanggal Kirim**, **Catatan Umum**, serta counter ringkas status penerima.
2. **Baris Paket Penerima (`IRQ-YYMMDD-XXXX`)**:
   - Setiap penerima dalam 1 `REQ-...` menjadi 1 paket mandiri ber-QR `IRQ-YYMMDD-XXXX` (nama penerima, `@username` sosmed opsional, No. HP, alamat lengkap, link Google Maps opsional, jasa kirim, daftar item jualan & non-jualan).
   - **Keunggulan Operasional**: Dalam 1 permintaan berisi 25 penerima, bila 22 penerima stoknya ready di Warehouse dan 3 penerima harus ditarik dulu dari Store cabang, **22 penerima yang ready bisa langsung diproses Batch Picking & dikirim hari ini tanpa tertahan oleh 3 penerima lainnya**.

### 4.2 Dua Mode Tampilan (`Tabel` & `Kartu`) & Sub-Tab Status (`MobileExpandingTabs`)
Mengikuti standar `wms-app-view-consistency` & `wms-table-card-split-views`:
- **Filter Sub-Tab Status** (`MobileExpandingTabs`):
  1. `Semua`
  2. `Baru / Cek Stok` (`submitted` — khusus Warehouse mengecek stok & tarik store)
  3. `Siap Diproses` (`ready` — siap cetak batch picking & label A6)
  4. `Sedang Diproses` (`processing` — sedang dipicking/dipacking, + badge perubahan bila ada pengajuan revisi dari Marketing)
  5. `Menunggu Pickup/Resi` (`ready_pickup` — selesai scan packing; menunggu resi ekspedisi atau pembagian tugas Kurir Internal)
  6. `Dikirim / Selesai` (`shipped` / `delivered`)
  7. `Info Retur / Kembali` (`return_flagged` — menampilkan seluruh paket yang ditandai Marketing/Admin akan diretur/dikembalikan atau sedang proses tukar)
  8. `Batal` (`cancelled`)
- **Mode Pengelompokan**: Toggle cepat **`Per Penerima (Paket)`** vs **`Per Kampanye (REQ-...)`** (0 byte egress, dikelompokkan di memori).

### 4.3 Input Permintaan Massal (Manual Multi-Penerima & Upload Excel)
- **Form Manual Multi-Penerima**:
  - Isi Header Kampanye sekali di atas (Judul, Kategori, Target Tgl Kirim, Catatan).
  - Tambah Kartu Penerima `#1, #2, ...` (tersedia tombol **`Duplikat Produk dari Penerima #1`** sehingga bila 20 KOL mendapat isi produk/freegift yang mirip dan hanya beda alamat/size, Marketing cukup ubah size & tempel alamat tanpa input produk dari nol!).
  - Input Produk memiliki 2 tab kecil:
    - **`Produk Jualan (Master)`**: Autocomplete parsial multi-kata (`rankProductPartialMatches` atas Master Produk IndexedDB, nama & size verbatim, **tanpa menampilkan angka stok** pada sesi Marketing).
    - **`Non-Jualan / Freegift`**: Nama item bebas, Qty, Satuan (`pcs`/`box`/`set`), Foto referensi opsional (GDrive).
- **Upload Excel Template (`.xlsx`)**:
  - Tombol **`Unduh Template Excel`** & **`Impor Excel`**.
  - `1 baris = 1 item per penerima`; baris dengan `Nama Penerima + No. HP` yang sama digabung otomatis menjadi 1 paket `IRQ-...`.
  - Baris dengan kolom `SKU` terisi divalidasi ketat ke Master Produk; baris dengan kolom `SKU` kosong otomatis masuk sebagai item `Non-Jualan / Freegift`.

### 4.4 Proses Admin/Warehouse: Cek Stok, Bantu Fulfil Store, & SJ Mutasi DealPOS
1. **Cek Stok & Fulfil dari Store (Hanya Tampil untuk Admin/Warehouse)**:
   - Admin klik **`Cek Stok`** (on-demand `fetchStockForSkus` + reservasi aktif ATP + hidrasi stok cabang Store 0-egress `computeDisplayStoreStocksForSku`).
   - Untuk SKU yang stok Warehouse-nya `0` / kurang namun **tersedia di Store cabang**:
     - Muncul badge **`WH 0 · Ada di Store (Store X: 3, Store Y: 2)`**.
     - Admin bisa langsung klik **`Buat Permintaan Tarik Store`** (wording WA otomatis) **ATAU** klik **`Ajukan Pickup Kurir Internal dari Store`** agar kurir internal menjemput barang tersebut dari Store ke Warehouse!
2. **Input Nomor SJ Mutasi DealPOS (`Fleksibel: Batch Gabungan atau Terpisah`)**:
   - Tombol **`Input / Rekap SJ DealPOS`** mendukung 2 tab dalam 1 modal:
     - **Mode A — Batch Gabungan**: Menampilkan tabel rekap penjumlahan seluruh SKU jualan pada permintaan/batch terpilih per gudang asal (`SKU | Nama Produk | Size | Total Qty`) + tombol `Salin / CSV` untuk mempermudah pembuatan SJ Transfer ke `Endorsement` di DealPOS, lalu cukup isi **1 Nomor SJ** untuk diterapkan sekaligus ke seluruh paket/item yang dipilih.
     - **Mode B — Terpisah Sendiri-Sendiri**: Tabel per penerima atau per baris SKU sehingga Admin bebas mengisi Nomor SJ DealPOS yang berbeda untuk masing-masing penerima atau masing-masing item.

### 4.5 Notifikasi Retur / Barang Kembali & Pengajuan Perubahan
1. **Pengajuan Perubahan / Tukar Tengah Proses (Setelah Masuk Batch Picking)**:
   - Jika paket sudah di `Sedang Diproses`, Marketing melihat tombol **`Ajukan Perubahan / Batal`** (pilih: *Ganti Produk/Size*, *Ubah Alamat/Jasa Kirim*, atau *Batalkan Penerima* + catatan alasan).
   - Paket langsung menampilkan banner mencolok **`⚠️ Pengajuan Perubahan dari Marketing`** di layar Admin/Warehouse (+ tertahan otomatis di meja Scan Packing/Handover sampai Admin menyetujui/menolak perubahan tersebut).
   - Saat Admin klik **`Terapkan Perubahan`**: jika item lama sudah dipicking, sistem memberi instruksi kembalikan `#IN` ke rak dan hanya membuat tugas picking tambahan untuk item baru.
2. **Penanda & Notifikasi `Akan Diretur / Dikembalikan` (Pasca-Kirim)**:
   - Pada paket yang sudah `Dikirim` / `Diterima`, Marketing (maupun Admin) dapat menekan tombol **`Tandai Akan Diretur / Kembali`**:
     - Pilih item mana saja yang akan kembali (bisa semua atau sebagian item), alasan singkat (*Sample Event Selesai / Tukar Size / Gagal Kirim / Lainnya*), metode kembali (*Dikirim Ekspedisi ke Gudang* + resi opsional, atau *Minta Dijemput Kurir Internal*), dan apakah butuh **Kirim Barang Pengganti (Tukar)**.
   - Begitu disimpan:
     - Muncul **Notifikasi Badge & Strip Info di Tab `Internal Request` (`Info Retur / Kembali`)** untuk Admin/Warehouse.
     - Jika memilih *Minta Dijemput Kurir Internal*, otomatis masuk sebagai draf **Antrean Request Pickup** di Dispatcher Admin/Warehouse.
     - Saat barang fisik tiba di gudang, Admin/Warehouse klik **`Konfirmasi Barang Diterima Gudang`** (catat penerima gudang, waktu terima, catatan kondisi/tindak lanjut seperti No. SJ balik DealPOS bila barang dimasukkan kembali ke stok). Jika ditandai *Butuh Kirim Pengganti*, Admin dapat membuat paket pengganti `IRQ-...-T1` dengan 1 klik.

---

## 5. Rancangan Detail Modul `Kurir Internal`

### 5.1 Navigasi & Pemisahan Peran
1. **Admin / Warehouse (`Menu Sidebar: Kurir Internal`)**:
   - Membuka **Dashboard Dispatcher Kurir Internal** dengan 4 sub-tab (`MobileExpandingTabs`):
     1. **`Antrean Tugas Baru`** (Gabungan paket siap kirim berjasa kirim `Kurir Internal` + **Antrean Request Pickup** dari Marketing/Store/Alter/Retur yang menunggu persetujuan & pembagian kurir).
     2. **`Trip & Rute Aktif`** (Daftar perjalanan kurir hari ini, progres titik `Selesai X/Y`, lihat urutan rute).
     3. **`Riwayat & Bukti POD`** (Arsip selesai lengkap dengan Foto Bukti GDrive, Nama Penerima, Waktu, & link titik GPS).
     4. **`Daftar Kurir`** (Kelola kurir aktif dari Karyawan HR role `Kurir` + tambah/nonaktifkan akun Kurir Freelance/Eksternal beserta info kendaraan/plat nomor).
2. **User Login Role `Kurir Internal` (`Mobile Driver App`)**:
   - Begitu login di HP, otomatis diarahkan ke **`Tugas Kurir Saya`** (tanpa menu gudang lain yang membingungkan).
   - Hanya menampilkan **tugas & urutan rute yang sudah dibagikan oleh Admin/Warehouse** kepada kurir tersebut.
   - **Request Pickup dari Store & Marketing**:
     - Di halaman `Internal Request` (untuk Marketing) dan halaman `Pesanan Saya / Layanan Store` (untuk akun Store), tersedia tombol **`Ajukan Pickup Kurir`** (isi lokasi jemput, tujuan gudang/store, barang/koli yang dijemput, kontak PIC, & catatan jam siap jemput) → langsung masuk ke sub-tab **`Antrean Tugas Baru`** milik Admin/Warehouse!

### 5.2 Alur Kerja Driver di Lapangan (Mirip Driver Instan, Rp0 Biaya API)
1. **Terima Tugas & Scan QR Ambil Barang di Gudang**:
   - Untuk tugas **`ANTAR (DELIVERY)`** dari gudang: Kurir klik **`Scan Ambil Paket`** → scan QR pada Label A6 / Koli (`IRQ-...`, `MS-...`, `AR-...`, `RTR-...`, `DSP-...`) untuk memvalidasi paket yang dibawa sudah lengkap & benar → klik **`Berangkat`**.
   - Untuk tugas **`JEMPUT (PICKUP)`** dari luar: tidak perlu scan di awal keberangkatan; scan/foto dilakukan saat kurir tiba mengambil barang di lokasi jemput.
2. **Daftar Pemberhentian Berurutan (`Stop #1, #2, #3...`) & Navigasi Google Maps**:
   - Setiap kartu titik menampilkan: nomor urut rute, label **`📦 ANTAR`** atau **`📥 JEMPUT`**, nama penerima/PIC, alamat jelas, jumlah paket/koli, catatan khusus, tombol **`📞 Telepon`**, dan tombol **`💬 WA Penerima`**.
   - Tombol **`🗺️ Navigasi ke Titik Ini`** (buka Google Maps langsung ke titik tersebut) & tombol atas **`🧭 Buka Rute Multi-Titik di Google Maps`** (membuka jalur berantai seluruh titik aktif dalam 1 kali klik di aplikasi Google Maps HP).
3. **Selesaikan Titik — Bukti Foto + Nama + GPS (Offline-Safe)**:
   - Saat barang diserahkan (atau berhasil dijemput pada tugas `PICKUP`), Kurir tekan **`Selesaikan Titik`**:
     - **Foto Bukti Kamera Live** (in-app `getUserMedia` rear camera + watermark waktu/kode → upload GDrive folder `Kurir Internal POD`).
     - **Nama Penerima / Pemberi Barang** + pilihan cepat (*Penerima Langsung / Satpam / Resepsionis / PIC Store*).
     - **Titik GPS Otomatis** (`lat, lng, accuracy` saat submit).
   - Jika sinyal lemah di lokasi, bukti tersimpan aman di **IndexedDB Outbox** dan tersinkron otomatis saat sinyal pulih.
   - Jika gagal (*Alamat Tutup / Penerima Tidak Ada*), kurir tekan **`Kendala Pengantaran`** (alasan + foto lokasi + GPS) → muncul di layar Admin/Warehouse untuk dijadwal ulang atau disetor kembali ke gudang.
4. **Sinkronisasi Otomatis Lintas Modul**:
   - Saat tugas `DELIVERY` selesai POD:
     - `Internal Request` (`IRQ-...`) → otomatis **`Diterima`** + tampil foto POD, nama penerima, kurir, & GPS bagi Admin maupun Marketing!
     - `Manual Shipment` (`MS-...`) → otomatis **`dikirim`/`selesai`** + `no_resi` terisi nomor trip kurir + log POD.
     - `Alter / Permak` (`AR-...`) → otomatis update tahap kirim/jemput + foto bukti kirim.
     - `Retur Barang` (`RTR-...`) → otomatis **`dikirim`** + log POD.
     - `Pengiriman Store` (`DSP-...`) → otomatis sinkron status trip terkirim + foto bukti.
   - Saat tugas `PICKUP` selesai tiba di gudang:
     - Admin/Warehouse mengonfirmasi serah barang hasil jemputan dari kurir di gudang → menutup siklus pickup dengan akuntabilitas penuh.

---

## 6. Skema Penyimpanan Database & Kontrak Zero-Egress

### 6.1 Tabel Supabase (**Terkunci di Supabase B: `vxongwtxmhjixhzeoidp.supabase.co`**)
Seluruh 4 tabel transaksi baru ditempatkan di **Supabase B (Fulfilment DB)** untuk melindungi kuota Egress Supabase A serta satu rumpun dengan `online_orders`, `universal_packing_records`, dan `universal_handover_sessions`. Sementara `picking_list`, `log_produk`, `stok_real_fisik`, `karyawan`, dan `wms_users` tetap di **Supabase A**, dan seluruh foto tersimpan di **Google Drive via GAS**.

1. **`public.internal_shipping_requests`** (Induk Permintaan `REQ-YYMMDD-XXX`):
   - `id`, `request_no`, `title`, `category`, `requester_id`, `requester_name`, `requester_division`, `target_ship_date`, `batch_sj_dealpos` (JSONB), `notes`, `summary_counts` (JSONB), `status`, `created_at`, `updated_at`.
2. **`public.internal_request_shipments`** (Paket Penerima `IRQ-YYMMDD-XXXX`):
   - `id`, `shipment_no` (UNIQUE, kode QR Label A6), `request_id`, `request_no`, `parent_shipment_id` (untuk tukar barang), `category`, `recipient_name`, `social_handle`, `recipient_phone`, `recipient_address`, `recipient_city`, `maps_url`, `courier_type`, `courier_name`, `tracking_no`, `items` (JSONB — `catalog` & `non_catalog`, lengkap `no_sj_dealpos` per item), `batch_id` (korelasi ke `picking_list.no_sj`), `daily_seq_no`, `daily_seq_date`, `wms_status`, `pending_change_request` (JSONB — pengajuan edit/batal dari Marketing setelah terkunci), `return_notice` (JSONB — penanda & notif barang akan diretur/dikembalikan + konfirmasi terima gudang), `print_flags` (JSONB), `pod_summary` (JSONB), `history_logs` (JSONB), `created_at`, `updated_at`.
3. **`public.courier_trips`** (Rute Harian Kurir `TRP-YYMMDD-XXX`):
   - `id`, `trip_no`, `courier_user_id`, `courier_name`, `courier_phone`, `vehicle_info`, `assigned_by`, `trip_date`, `status`, `departed_at`, `completed_at`, `departure_gps` (JSONB), `stop_count`, `completed_stop_count`, `notes`, `created_at`, `updated_at`.
4. **`public.courier_tasks`** (Titik Antar / Request Pickup `DLV-...` & `PKP-...`):
   - `id`, `task_no`, `trip_id`, `stop_sequence`, `task_type` (`'DELIVERY' | 'PICKUP'`), `source_module` (`'internal_request' | 'manual_shipment' | 'alteration_repair' | 'retur_barang' | 'pengiriman_store' | 'online_order' | 'pickup_request'`), `source_ref_no`, `requested_by_id`, `requested_by_name`, `requested_by_role`, `pickup_origin_address`, `pickup_origin_maps_url`, `assigned_courier_id`, `assigned_courier_name`, `contact_name`, `contact_phone`, `address`, `area_label`, `maps_url`, `package_summary`, `koli_count`, `qr_codes_expected` (JSONB), `picked_up_at`, `picked_up_scan_verified`, `status` (`'requested' | 'pending_assign' | 'assigned' | 'picked_up' | 'delivered' | 'failed' | 'handed_to_wh' | 'cancelled'`), `pod_receiver_name`, `pod_relation`, `pod_photo_urls` (JSONB), `pod_gps` (JSONB), `pod_notes`, `failure_reason`, `wh_received_by`, `wh_received_at`, `completed_at`, `created_at`, `updated_at`.

### 6.2 Guardrail Ketat Zero-Tolerance Egress (`GEMINI.md` §2)
- **Watermark Gate `~150B` + IndexedDB Delta Cache**: Semua daftar memakai probe `max(updated_at), count(*)` sebelum menarik data penuh.
- **0 Byte Egress Stok pada Role `Marketing` & `Kurir`**: Pemanggilan `fetchStockForSkus` dan `fetchActivePickingReservationsForSkus` di-gate secara hardcode hanya untuk sesi `Admin/Warehouse/Fulfillment` saat membuka paket aktif yang belum dikirim.
- **0 Load Master Produk (29.000 SKU) pada Sesi `Kurir`**: Membuat login HP Kurir sangat cepat, hemat RAM, dan hemat kuota data.
- **0 Polling GPS Latar Belakang**: Koordinat GPS hanya diambil **1x tepat saat tombol aksi ditekan** (`Berangkat` / `Selesaikan Titik` / `Kendala`).
- **Foto 100% ke Google Drive (`GAS`)**: Database Supabase hanya menyimpan URL teks pendek.

---

## 7. Urutan Eksekusi Pembangunan (3 Fase Terstruktur)

1. **Fase 1 — Role `Marketing`, Skema SQL & Tab `Internal Request` di `Pesanan Saya`**:
   - SQL migrasi `internal_shipping_requests` & `internal_request_shipments` (+ sinkron `tools/migrate-supabase.cjs`).
   - Role & permission baru `Marketing` di `src/services/permissions.ts` (isolasi ketat hanya melihat tab `Internal Request` tanpa angka stok).
   - Komponen `InternalRequestTab` di `PesananSayaView` (2-Mode `Tabel` | `Kartu`, `MobileExpandingTabs`, Form Multi-Penerima campuran Master Produk & Non-Jualan, Upload & Template Excel, Lock Rule + Pengajuan Perubahan, Notif `Akan Diretur / Dikembalikan`, Cek Stok ATP & Tarik Store khusus Warehouse, serta Input SJ Mutasi DealPOS Mode Batch Gabungan & Mode Terpisah).
2. **Fase 2 — Integrasi Mesin Gudang (Picking, Label A6 QR `IRQ-...`, Scan Packing & Handover, `Semua Pesanan`)**:
   - Proses Batch → `picking_list` (split otomatis Warehouse & `-BF` Blok F), cetak SJ Picking A4 (`#OUT WA...`) & Label Paket A6 (`IRQ-...`).
   - Integrasi `source_type: 'internal_request'` di `UniversalPackingWorkspace` (scan SKU jualan + ceklis manual item non-jualan + foto GDrive) & `UniversalHandoverWorkspace`, serta tampil di tab gabungan `Semua Pesanan` (khusus Admin/Supervisor).
3. **Fase 3 — Modul `Kurir Internal` (Role `Kurir`, Antrean Request Pickup, Panel Dispatcher Admin & Mobile Driver App)**:
   - SQL migrasi `courier_trips` & `courier_tasks`, role `Kurir Internal` (mendukung Karyawan HR & akun Kurir Freelance).
   - Tombol `Ajukan Pickup Kurir` untuk Marketing & Store → masuk ke Antrean Dispatcher Admin/Warehouse.
   - Panel Dispatcher Admin/Warehouse (verifikasi pickup, bagi tugas ke kurir, susun urutan titik rute) + konektor `Kurir Internal` ke `Internal Request`, `Manual Shipment`, `Alter/Permak`, `Retur Barang`, & `Pengiriman Store`.
   - Mobile Driver Workspace (Scan QR ambil paket, daftar rute berurutan + deep-link Google Maps per titik & multi-titik, tombol WA/Telp, kamera live POD ke GDrive + Nama Penerima + GPS + IndexedDB Offline Outbox + auto-sync status selesai ke modul asal).
