# 📋 PRD & Rencana Teknis: Matriks Prioritas Picking Multi-Gedung, Mesin Alokasi & Komposisi Stok ATP (`Fisik · Dipesan · Tersedia`)

- **Status:** `✅ SELESAI (v2.84.0)` *(Restore Point: `restore-point-pre-picking-atp-staging` di `v2.83.4`)*
- **Tanggal Diperbarui:** 17 Desember 2026
- **Target Rilis:** `v2.84.0` (Tahap 1 + Tahap 2 Staging `ONLINE`/`OFFLINE` & Tabel Inventory Per-Lokasi)
- **Penyimpanan Konfigurasi:** Supabase A `wms_system_docs` (`rack_capacity_config_v1` Schema v13 — **0 byte egress tambahan**)

---

## Ringkasan Keputusan Final (6 Poin Kunci)

| Aspek | Keputusan Final |
| :--- | :--- |
| **1. Level Pengaturan Prioritas** | **Opsi A (Per Gedung)**: Admin menyusun urutan tingkat Gedung + Sumber Khusus (`Warehouse 1`, `Warehouse 2`, `Head Office`, `Tarik Store`, `Alternatif Perbaikan`, serta gedung baru otomatis). Di dalam tiap gedung, sistem otomatis memakai urutan Area dari Setup (`P1 → P2 → P3 → P4`). |
| **2. Urutan Lokasi per Jalur** | • **Online / Marketplace:** `1. WH 1` → `2. WH 2` → `3. Head Office (Blok F)` → `4. Tarik Store` → `5. Alternatif Perbaikan (Wajib QC)`<br>• **Surat Jalan Store:** `1. WH 2` → `2. WH 1` *(HO, Store, & Perbaikan nonaktif default — bisa dinyalakan manual)*<br>• **Peminjaman (LIVE / Studio):** `1. WH 2` → `2. WH 1` → `3. Head Office` *(opsional)* → `4. Tarik Store` → `5. Alternatif Perbaikan (Wajib QC)`<br>• **Manual Shipment / Retur:** `1. WH 1` → `2. WH 2` → `3. Head Office (Blok F)` → `4. Tarik Store` → `5. Alternatif Perbaikan (Wajib QC)`<br>*(Semua urutan & toggle aktif/nonaktif per tahap bebas diatur di Pengaturan.)* |
| **3. Posisi `Area Perbaikan` (WH 2)** | **Bukan referensi picking utama.** Ditaruh di **urutan paling akhir setelah Store** hanya sebagai **Alternatif Terakhir** dengan badge **`⚠️ Wajib QC Fisik`** untuk dicek kelayakannya oleh Admin/QC. |
| **4. Posisi `OnProgress` (`NEW` / `BIS`)** | **Ikut masuk** prioritas terakhir di dalam gudang (`P4`) untuk **semua jalur** (termasuk Surat Jalan Store & Peminjaman). |
| **5. Waktu Kunci & Auto-Expire `Reserved`** | • Stok mulai berstatus **`Dipesan (Reserved)`** saat **dokumen masuk proses picking** (bukan saat masih draft/pending).<br>• **3 Lapisan Anti-Stok-Nyangkut** (antisipasi `#OUT` manual): **(1)** Auto-Release dari status dokumen induk, **(2)** Auto-Expire TTL default **`1 × 24 jam` (`24 jam`)** dengan opsi pilihan di Pengaturan (`6 / 12 / 24 / 48 / 72 jam` / custom), **(3)** Tombol 1-klik **`Lepas Kunci`**. |
| **6. Urutan Prioritas Antar Jalur** | Saat request bersamaan, default: `1. Online/Marketplace` → `2. Manual/Retur` → `3. Peminjaman` → `4. Surat Jalan Store` *(bisa diubah di Pengaturan)*. Dokumen yang lebih dulu masuk picking tetap memegang kuncinya (*First-Allocated Lock*). |

---

## 1. Masalah Operasional yang Diselesaikan

1. **Multi-Gedung Butuh Aturan Berbeda per Jalur:** **Warehouse 1**, **Warehouse 2**, **Head Office (Blok F)**, dan **Store** memiliki fungsi berbeda antara kebutuhan Online, Surat Jalan Store, Peminjaman, dan Manual/Retur.
2. **Stok Terpecah vs Banyak Pesanan Bersamaan:** Jika 4 pesanan butuh SKU yang sama sementara stok fisik terpecah (mis. `A002`, `STUDIO`, `TIKTOK`), alokasi harus membagi lokasi secara deterministik menggunakan saldo berjalan (*running balance*) sampai menunjuk pesanan mana yang **`Tarik Store`**.
3. **Konflik Persepsi User (`Conflict One-Way`):** User melihat `Fisik = 4`, padahal permintaan mencapai `6`. Pemecahan **`Fisik | Dipesan | Tersedia`** + rincian siapa yang mengunci membuat sisa stok bebas langsung transparan.
4. **Kebiasaan `#OUT` Manual di Lapangan:** Jika picker `#OUT` manual tanpa format `[invoice_picking]`, antrean `picking_list` tidak otomatis tertutup. Tiga lapisan pengaman memastikan kunci `Dipesan` tidak pernah menahan stok secara permanen.

---

## 2. Menu Pengaturan Khusus (`Inventory → Setup Area & Lokasi → Prioritas Picking`)

Menambahkan sub-tab **`Prioritas Picking`** di [`InventoryAreaLocationSetupTab.tsx`](../../src/components/inventory/InventoryAreaLocationSetupTab.tsx), tersimpan langsung ke `rack_capacity_config_v1` (**0 byte egress tambahan**):

1. **Strategi Lokasi per Jalur (Opsi A — Per Gedung):**
   - Pilih tab jalur (`Online / Marketplace`, `Surat Jalan Store`, `Peminjaman`, `Manual / Retur`).
   - Geser urutan prioritas gedung & sumber (`WH 1`, `WH 2`, `Head Office`, `Tarik Store`, `Alternatif Perbaikan`, plus gedung kustom baru otomatis ikut tampil) dan toggle aktif/nonaktif.
   - Toggle khusus di tiap jalur: **`Izinkan OnProgress (NEW/BIS) sebagai prioritas akhir gudang (P4)`** (default aktif untuk semua jalur termasuk SJ Store & Peminjaman).
2. **Urutan Prioritas Antar Jalur (Tie-Breaker Saat Request Bersamaan):**
   - Atur urutan menang antar jalur (default: `1. Online/Marketplace → 2. Manual/Retur → 3. Peminjaman → 4. SJ Store`).
3. **Pengaturan `Auto-Expire TTL Reserved`:**
   - Default: **`24 jam` (`1 × 24 jam`)**.
   - Pilihan preset di dropdown (`6 jam`, `12 jam`, `24 jam (Disarankan)`, `48 jam`, `72 jam`, atau `Custom Jam`).

---

## 3. Flow Kerja Lengkap (*End-to-End Workflow*)

### A. Diagram Alur Keputusan (Normal & `Stok = 0`)

```mermaid
flowchart TD
    A["Permintaan Masuk (Online / Manual / Peminjaman / SJ Store)"] --> B["Baca Saldo Lokasi: Tersedia = Fisik - Dipesan Aktif"]
    B --> C{"Sudah Punya Kunci Lokasi Sebelumnya?"}
    C -- Ya --> D["Pertahankan Kunci Awal (First-Allocated Lock)"]
    C -- Tidak --> E["Urutkan Antrean: Prioritas Jalur -> SLA/Deadline -> FIFO"]
    E --> F["Jalankan Alokasi Running Balance (Opsi A: Per Gedung -> Area P1..P4 termasuk OnProgress)"]
    F --> G{"Ada Stok Tersedia di Gedung Aktif (WH1 / WH2 / HO)?"}
    G -- Ya --> H["Tetapkan Lokasi Picking + Kurangi Saldo Tersedia"]
    G -- Tidak --> I{"Tarik Store Aktif & Ada Stok Store?"}
    I -- Ya --> J["Tandai Status: Tarik Store + Rekomendasi Toko"]
    I -- Tidak --> K{"Ada Stok di Area Perbaikan (WH 2)?"}
    K -- Ya --> L["Tandai Alternatif Terakhir: Perbaikan (Wajib QC Fisik)"]
    K -- Tidak --> M{"Semua Kosong Total (0)"}
    M -- "Online / Manual / Retur" --> N1["Label Stok Kosong (0) -> Masuk Hambatan Picking (Tanpa Auto-Batal)"]
    M -- "Surat Jalan / Peminjaman" --> N2["Label Kosong (0) / Info Stok 0 (Saldo Tidak Minus)"]
    H --> O["Saat Masuk Proses Picking: Catat sebagai Dipesan (Reserved)"]
    O --> P["3 Lapisan Anti-Stok-Nyangkut"]
    P --> Q1["1. Auto-Release dari Status Dokumen Induk (Dikirim / Dipinjam / SELESAI / Batal)"]
    P --> Q2["2. Auto-Expire TTL (Default 1x24 Jam, Bisa Diubah di Pengaturan)"]
    P --> Q3["3. Tombol 1-Klik Lepas Kunci di Rincian Dipesan (Admin/WH)"]
```

### B. Simulasi Kasus Nyata (4 Pesanan vs 3 Pcs Terpecah + 1 Store)
- **Stok Awal Barang A:** `Warehouse 1` (`A002`: **1 pcs**), `Head Office` (`STUDIO`: **1 pcs**, `TIKTOK`: **1 pcs**), `Store PMS`: **3 pcs**.
- **4 Pesanan Online masuk bersamaan (`#SHP-01`..`#SHP-04`, @1 pcs):**
  1. **`#SHP-01`** → **`A002`** *(Warehouse 1 — Prioritas 1)*. Sisa `A002 = 0`.
  2. **`#SHP-02`** → WH 1 & WH 2 habis, turun ke Prioritas 3 (`Head Office`) → **`STUDIO`**. Sisa `STUDIO = 0`.
  3. **`#SHP-03`** → **`TIKTOK`**. Sisa `TIKTOK = 0`.
  4. **`#SHP-04`** → WH 1, WH 2, Head Office habis → otomatis status **`Tarik Store`** disertai rekomendasi toko penarik.

---

## 4. Penanganan 3 Kondisi Saat `Stok Tersedia = 0` tapi Ada Permintaan

| Kondisi | Penyebab | Aksi Sistem Otomatis |
| :--- | :--- | :--- |
| **1. `Fisik > 0`, `Tersedia = 0`** *(Terkunci dokumen lain)* | Barang ada di rak, namun sedang dipegang antrean picking lain. | 1. Coba gedung/sumber berikutnya (`WH 2` / `HO` / `Tarik Store`).<br>2. Jika semua habis, tampil **`Terkunci Pesanan Lain`** + rincian siapa yang mengunci + tombol **`Lepas Kunci`** jika dokumen lama ternyata sudah `#OUT` manual. |
| **2. `Fisik = 0` di Semua Gedung, `Store > 0`** | WH 1, WH 2, & Head Office kosong; stok ada di Store. | • **Online / Manual / Peminjaman:** otomatis diarahkan ke **`Tarik Store`**.<br>• **Surat Jalan Store:** ditandai **`Kosong di Gudang`** (tidak tarik antar-toko secara default). |
| **3. `Fisik = 0` di Semua Gedung DAN `Store = 0`** | Kosong total di gudang maupun toko. | 1. **Cek Alternatif Terakhir (`Area Perbaikan` WH 2):** jika ada, tampil hanya sebagai info saran **`Alternatif Perbaikan (⚠️ Wajib QC)`** (bukan lokasi picking otomatis).<br>2. **Jika Perbaikan juga `0`:**<br>   • *Online / Manual / Retur:* **tidak auto-batal**; tetap masuk daftar dengan label **`Stok Kosong (0)`** (lokasi `-`) agar tertangani di **`Hambatan Picking`**.<br>   • *Surat Jalan Store:* ditandai **`Kosong (0)`** pada item tersebut.<br>   • *Peminjaman / Display LIVE:* item kosong otomatis disaring keluar dari `Ajukan Pinjam`; input manual menampilkan peringatan `Stok Gudang & Store 0`. |

> **Aturan Emas:** Permintaan pada stok `0` **tidak pernah membuat saldo negatif** dan **tidak pernah membuat mutasi `#IN`/`#OUT` bayangan** di `log_produk`.

---

## 5. Komposisi Stok (`Fisik · Dipesan · Tersedia`) & 3 Lapisan Anti-Stok-Nyangkut

Setiap SKU menampilkan 3 metrik transparan:
- **`Fisik (On Hand)`** = Total stok nyata di `stok_real_fisik`.
- **`Dipesan (Reserved)`** = Total qty aktif yang terkunci saat masuk proses picking *(hanya menghitung dokumen aktif yang lolos 3 pengaman)*.
- **`Tersedia (Available)`** = `Math.max(0, Fisik - Dipesan)`.

### Rincian Pengunci Interaktif (Anti-Konflik User)
Klik angka **`Dipesan`** untuk melihat daftar pengunci per dokumen & tombol **`Lepas Kunci`**:
> `Terkunci 4 pcs: 2× Shopee (#SHP-01 [A002], #SHP-02 [STUDIO]) · 1× Peminjaman (#PJM-014 [B005]) · 1× SJ Store (#SJ-088 [F012])`

### 3 Lapisan Pengaman untuk Antisipasi `#OUT` Manual
1. **Lapisan 1 — Auto-Release dari Status Dokumen Induk (Utama):** Begitu dokumen induknya berstatus `dikirim` / `selesai` / `batal` / sudah handover kurir (Online/Manual/Retur), `SELESAI` / `DISPATCHED` (SJ Store), atau `dipinjam` / `dikembalikan` / `batal` (Peminjaman), kunci `Reserved` **otomatis menjadi `0`** walau `picking_list` belum tertutup.
2. **Lapisan 2 — Auto-Expire TTL (Default `24 jam` / `1 × 24 jam`):** Antrean yang mengendap melewati batas jam pilihan di Pengaturan otomatis dilepas dari hitungan `Dipesan`.
3. **Lapisan 3 — Tombol 1-Klik `Lepas Kunci`:** Admin/Warehouse dapat menutup paksa kunci yang barangnya diketahui sudah diambil manual.

---

## 6. Arsitektur Teknis, Kontrak Zero-Egress & Roadmap 2 Fase

- **File Konfigurasi & Mesin Eksisting yang Diperluas:**
  - [`src/services/rackCapacityService.ts`](../../src/services/rackCapacityService.ts): Tambah `pickingStrategies` (`channelId`, urutan `buildingIds`, `includeStoreFallback`, `includeRepairAlternative`, `includeOnProgress`), `channelPriorityOrder`, dan `reservationTtlHours` (default `24`) di `RackCapacityConfig` (`rack_capacity_config_v1`).
  - [`src/services/pickingZoneAndAuditService.ts`](../../src/services/pickingZoneAndAuditService.ts) & engine baru `src/utils/pickingAllocationEngine.ts`: perluasan fungsi alokasi multi-gedung berbasis *running balance* (**0 byte egress**).
  - *Fase 2:* `src/services/stockReservationService.ts` (hanya fetch dokumen/antrean aktif belum selesai dengan `select=...` minimal + SWR cache + watermark gate, **dilarang memindai arsip selesai**).

### Roadmap Implementasi (`✅ SELESAI di v2.84.0`)
- **Fase 1 — Menu Pengaturan `Prioritas Picking` + Mesin Alokasi Multi-Gedung (`v2.84.0`)**
  - [x] Perluas `RackCapacityConfig` ke Schema v13 (`pickingStrategies`, `pickingChannelPriorityOrder`, `reservationTtlHours`, `enableAutoStagingTransfer`, & `resolveWarehouseIdForLocation`) di `rackCapacityService.ts`.
  - [x] Tambahkan sub-tab **`Prioritas Picking`** di `InventoryAreaLocationSetupTab.tsx` (Opsi A per Gedung, `OnProgress` ikut Prioritas 1 per Gedung, opsi **Split Tugas Picking per Gedung**, urutan rak kode `RACK_ASC`, Prioritas Antar Jalur, TTL default `24 jam`, & Master Kill-Switch Auto-Staging).
  - [x] Bangun `pickingAllocationEngine.ts` & integrasikan ke `pickingZoneAndAuditService.ts` (`allocateBlocksByZoneWithReservations` + `buildingBuckets`).
- **Fase 2 — Komposisi `Fisik · Dipesan · Tersedia` + Tabel Inventory Per-Lokasi + Staging `ONLINE`/`OFFLINE` (`v2.84.0`)**
  - [x] Bangun `stockReservationService.ts` (`fetchActiveBinReservations` 3 pengaman + `releaseBinReservationLock` 1-klik `Lepas Kunci` + `triggerAutoStagingInForPicking` & `triggerIdempotentStagingExit` Anti-Minus Guard).
  - [x] Tambahkan Area **`Staging`** (`ONLINE`, `OFFLINE` — **DO NOT PICK** priority `6`, kapasitas tak terbatas, masuk komparasi `Siap Jual / MAP`) di `supabase.ts` & `rackCapacityService.ts`; Peminjaman tetap simpel (menunggu scan `#IN` manual di lokasi terkait); sambungkan Auto-IN di `completePickingSuratJalanSupabase` dan Idempotent Exit di `universalFulfilmentScanService.ts` (`ONLINE`) serta `DistribusiStoreTab.tsx` (`OFFLINE` — mengecualikan item salah ambil).
  - [x] Perbarui `InventoryList.tsx` & `InventoryView.tsx` ke tabel Desktop **10 kolom terpisah** (`Nama Produk | Kategori | Size | SKU | Area | DP | Lokasi | Fisik | Dipesan | Tersedia` dengan 1 baris per lokasi) + indikator `Staging`/`Jangan Pick` & popover `Lepas Kunci`.
  - [x] Buat Git Restore Point `restore-point-pre-picking-atp-staging` di `v2.83.4` (`0597589`) dan dokumentasikan cara rollback di `docs/blueprints/RESTORE_POINT.md`.
