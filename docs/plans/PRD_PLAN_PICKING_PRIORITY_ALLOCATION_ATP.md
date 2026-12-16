# 📋 PRD & Rencana Teknis: Matriks Prioritas Picking Multi-Gedung, Mesin Alokasi & Komposisi Stok ATP (`Fisik | Dipesan | Tersedia`)

- **Status:** `⏳ PENDING REVIEW`
- **Tanggal Disusun:** 16 Desember 2026
- **Target Rilis:** Fase 1 (`v2.81.0`) & Fase 2 (`v2.82.0`)
- **Penyimpanan Konfigurasi:** Supabase A `wms_system_docs` (`rack_capacity_config_v1` — **0 byte egress tambahan**)

---

## 1. Latar Belakang & Masalah Operasional

Seiring bertambahnya gedung dan kanal operasional (**Warehouse 1**, **Warehouse 2**, **Head Office / Blok F**, serta **Store** sebagai cadangan akhir), sistem alokasi picking lama menemui 4 keterbatasan utama:

1. **Prioritas Picking Belum Membedakan Jalur Kebutuhan:** Saat ini prioritas picking hanya berupa 1 angka global per Area (`1..6`), belum bisa dibedakan antara kebutuhan **Pesanan Online / Marketplace**, **Surat Jalan (Distribusi Store)**, **Peminjaman (LIVE / Studio)**, dan **Manual Shipment / Retur**.
2. **Stok Terpecah vs Banyak Pesanan Bersamaan:** Jika ada beberapa permintaan untuk SKU yang sama pada waktu bersamaan sementara stok fisik terpecah di beberapa gedung/lokasi (mis. `A002`, `STUDIO`, `TIKTOK`), sistem belum membagi lokasi picking dengan saldo berjalan (*running balance*), sehingga pesanan berisiko menunjuk lokasi yang sama atau salah menentukan pesanan mana yang harus **`Tarik Store`**.
3. **Konflik Persepsi Antar User Peminta (`Conflict One-Way`):** User melihat stok fisik berjumlah `4 pcs`, namun total permintaan lintas kanal mencapai `6 pcs`. Karena tidak ada pemisahan `Dipesan (Reserved)` vs `Tersedia (Available)`, user yang tidak kebagian lokasi merasa seharusnya tetap mendapat barang.
4. **Kendala Nyata `#OUT` Manual di Lapangan:** Tim picking sering langsung mengeluarkan barang (`#OUT`) secara manual tanpa mengetik kode `[invoice_picking]` standar. Jika status `Dipesan` hanya mengandalkan penutupan tabel `picking_list`, stok akan **terkunci permanen ("stok nyangkut")** meskipun barangnya sudah terpotong di `stok_real_fisik` dan paketnya sudah terkirim.

---

## 2. Menu Pengaturan Khusus: Matriks Prioritas Picking per Jalur

Menambahkan sub-tab **`Prioritas Picking`** di **`Inventory → Setup Area & Lokasi`** ([`InventoryAreaLocationSetupTab.tsx`](../../src/components/inventory/InventoryAreaLocationSetupTab.tsx)) yang langsung ter-auto-persist ke `rack_capacity_config_v1` dan dinamis mengikuti gedung/area baru yang ditambahkan pengguna di masa depan.

### A. Matriks Urutan Lokasi per Jalur Kebutuhan (Bisa Diubah / Drag / Toggle Aktif-Nonaktif)

| Jalur Kebutuhan | Urutan Prioritas Default (1 → Terakhir) | Keterangan Aturan |
| :--- | :--- | :--- |
| **Pesanan Online / Marketplace** *(Shopee, TikTok, IG Live, Web)* | `1. Warehouse 1` → `2. Warehouse 2` *(Utama + Kolian/Transit)* → `3. Head Office (Blok F)` → `4. Area Perbaikan (WH 2)` → `5. Tarik Store` | Mendukung pembatasan/aktivasi tiap tahap secara manual & penambahan Gedung/Area kustom baru otomatis. |
| **Surat Jalan / Distribusi Store** | `1. Warehouse 2` → `2. Warehouse 1` → *(Head Office, Perbaikan, & Store nonaktif secara default — bisa dinyalakan manual bila perlu)* | Fokus suplai toko dari gudang utama tanpa mengganggu stok display Studio/LIVE. |
| **Peminjaman (LIVE / Studio)** | `1. Warehouse 2` → `2. Warehouse 1` → `3. Head Office` *(opsional)* → `4. Tarik Store` | Memprioritaskan Warehouse 2 terlebih dahulu sebelum Warehouse 1. |
| **Manual Shipment / Retur** | `1. Warehouse 1` → `2. Warehouse 2` → `3. Head Office (Blok F)` → `4. Area Perbaikan (WH 2)` → `5. Tarik Store` | Urutan dapat diatur bebas oleh Admin/Warehouse. |

### B. Aturan Khusus `Area Perbaikan` (`CC / PMK / DF / SORTIR`) & `Lokasi Store`
- **`Area Perbaikan` di Warehouse 2 (Cadangan Darurat):** Dapat diaktifkan sebagai prioritas cadangan tepat sebelum Store. Setiap item yang lokasi picking-nya berasal dari `Area Perbaikan` **WAJIB menampilkan badge peringatan `⚠️ Wajib QC Fisik`** di Daftar Picking / Cetak A4 / WA Grup agar picker dan packer memeriksa kelayakan barang (noda/permak/defect/sortir) sebelum dikemas.
- **`Lokasi Store` (Fallback Akhir):** Hanya dipilih apabila akumulasi stok `Tersedia` di Warehouse 1, Warehouse 2, Head Office, dan Area Perbaikan (jika aktif) sudah habis (`0`).

### C. Pengaturan Tata Urut & Batas Kunci
1. **Urutan Prioritas Antar Jalur (Tie-Breaker Saat Request Bersamaan):** Dapat diatur di Pengaturan; default:
   `1. Pesanan Online / Marketplace` *(terikat SLA & penalti batal)* → `2. Manual Shipment / Retur` → `3. Peminjaman` → `4. Surat Jalan Store`.
2. **Durasi Auto-Lepas Kunci `Reserved` (TTL):** Pilihan batas waktu (default `48 jam` atau `72 jam`, dapat diatur manual di Pengaturan) untuk melepaskan kunci antrean lama yang mengendap tanpa transaksi lanjutan.

---

## 3. Flow Kerja Lengkap (*End-to-End Workflow*)

### A. Diagram Alur Keputusan

```mermaid
flowchart TD
    A["Permintaan Masuk (Online / Manual / Peminjaman / SJ Store)"] --> B["Baca Saldo Lokasi: Available = Fisik - Reserved Aktif"]
    B --> C{"Sudah Punya Kunci Lokasi Sebelumnya?"}
    C -- Ya --> D["Pertahankan Kunci Awal (First-Allocated Lock)"]
    C -- Tidak --> E["Urutkan Antrean: Prioritas Jalur -> SLA/Deadline -> FIFO"]
    E --> F["Jalankan Alokasi Running Balance per Jalur"]
    F --> G{"Ada Stok Tersedia di Gedung/Area Prioritas 1..3?"}
    G -- Ya --> H["Tetapkan Lokasi Picking Utama + Kurangi Saldo Tersedia"]
    G -- Tidak --> I{"Area Perbaikan (WH 2) Diaktifkan Sebagai Cadangan?"}
    I -- "Ya & Tersedia > 0" --> J["Tetapkan Lokasi Perbaikan + Badge Wajib QC Fisik"]
    I -- "Tidak / Kosong" --> K{"Fallback Tarik Store Aktif?"}
    K -- Ya --> L["Tandai Status: Tarik Store (Rekomendasi Toko)"]
    K -- Tidak --> M["Tandai Status: Stok Gudang Kosong / Antre"]
    H --> N["Saat Masuk Proses Picking: Catat sebagai Dipesan (Reserved)"]
    J --> N
    N --> O["3 Lapisan Pengaman Anti-Stok-Nyangkut"]
    O --> P1["1. Auto-Release saat Dokumen Induk Dikirim / Dipinjam / SELESAI / Batal"]
    O --> P2["2. Auto-Expire TTL jika Antrean Mengendap > Batas Jam Pengaturan"]
    O --> P3["3. Tombol 1-Klik Lepas Kunci pada Rincian Dipesan Admin/WH"]
```

### B. Simulasi Kasus Nyata (4 Pesanan vs 3 Pcs Terpecah + 1 Store)
- **Kondisi Awal SKU Barang A:**
  - `Warehouse 1` (`A002`): **1 pcs**
  - `Head Office` (`STUDIO`): **1 pcs**
  - `Head Office` (`TIKTOK`): **1 pcs**
  - `Store PMS`: tersedia **3 pcs**
  - Total permintaan masuk: **4 Pesanan Online** masing-masing `1 pcs` (urutan SLA/FIFO: `#SHP-01`, `#SHP-02`, `#SHP-03`, `#SHP-04`).
- **Hasil Alokasi Deterministik:**
  1. **`#SHP-01`** → mendapat **`A002`** *(Warehouse 1 — Prioritas 1)*. Sisa `A002 = 0`.
  2. **`#SHP-02`** → WH 1 & WH 2 habis, turun ke Prioritas 3 (`Head Office`) → mendapat **`STUDIO`**. Sisa `STUDIO = 0`.
  3. **`#SHP-03`** → mendapat **`TIKTOK`**. Sisa `TIKTOK = 0`.
  4. **`#SHP-04`** → WH 1, WH 2, Head Office, & Perbaikan habis (`0`) → otomatis mendapat status **`Tarik Store`** disertai rekomendasi Store penarik.
- **Kesepakatan Waktu Penguncian:** Stok baru mulai berstatus **`Dipesan (Reserved)`** pada saat **dokumen masuk ke proses picking** (sudah dibentuk rencana/alokasi lokasi), bukan sejak masih berupa draft/pending awal yang belum tentu diproses.

### C. Penanganan Kendala `#OUT` Manual (3 Lapisan Anti-Stok-Nyangkut)
1. **Lapisan 1 — Auto-Release dari Status Dokumen Induk (Utama):** Meskipun picker lupa mengetik `#OUT [invoice_picking]` (hanya `#OUT` manual) sehingga tugas `picking_list` tidak tertutup otomatis, kunci `Reserved` **langsung dianggap lepas (`0`)** begitu dokumen induknya berubah status menjadi sudah selesai/keluar:
   - *Pesanan Online (`online_orders`)*: `dikirim` / `selesai` / `batal` / sudah scan handover.
   - *Manual Shipment (`manual_shipment`) & Retur (`retur_barang`)*: `dikirim` / `selesai` / `batal` / `no_resi` sudah terisi.
   - *Surat Jalan (`pengecekan_sj`)*: `SELESAI` / `DISPATCHED`.
   - *Peminjaman (`peminjaman_stok`)*: `dipinjam` (barang sudah diserahkan) / `dikembalikan` / `batal`.
2. **Lapisan 2 — Auto-Expire TTL:** Jika tugas picking belum di-`#OUT` standar dan status dokumen induknya belum diperbarui melewati batas jam TTL di Pengaturan, sistem otomatis mengeluarkan kunci tersebut dari hitungan `Dipesan` dan menandainya sebagai *Kedaluwarsa*.
3. **Lapisan 3 — Rekonsiliasi 1-Klik (`Lepas Kunci`):** Pada popup rincian `Dipesan` per SKU, Admin/Warehouse dapat menekan tombol **`Lepas Kunci`** untuk menutup paksa kunci antrean yang barangnya diketahui sudah diambil manual.

---

## 4. Komposisi Stok Transparan (`Fisik | Dipesan | Tersedia`)

Setiap SKU di modul operasional akan menampilkan komposisi 3 angka secara jelas:
- **`Fisik (On Hand)`**: Total stok nyata pada lokasi fisik (`stok_real_fisik`).
- **`Dipesan (Reserved)`**: Total qty yang masih terkunci oleh antrean picking aktif *(yang lolos 3 lapisan validasi)*.
- **`Tersedia (Available / ATP)`**: `Math.max(0, Fisik - Dipesan)`.

### UX Rincian Pengunci (Anti-Konflik User)
Angka **`Dipesan`** bersifat interaktif (klik/tooltip) menampilkan daftar dokumen pengunci per sumber & gedung, contoh:
> `Terkunci 4 pcs: 2× Shopee (#SHP-01 [A002], #SHP-02 [STUDIO]) · 1× Peminjaman (#PJM-014 [B005]) · 1× SJ Store (#SJ-088 [F012])`

Penempatan tampilan komposisi:
1. Halaman **Inventory** ([`InventoryList.tsx`](../../src/components/inventory/InventoryList.tsx)).
2. **Peminjaman / Display LIVE / Studio Mix & Match** ([`PeminjamanView.tsx`](../../src/components/PeminjamanView.tsx), [`LiveDisplayTab.tsx`](../../src/components/peminjaman/LiveDisplayTab.tsx), [`StudioMixMatchTab.tsx`](../../src/components/peminjaman/StudioMixMatchTab.tsx)).
3. **Proses Batch Pesanan Online, Manual Shipment, Retur, & Pengecekan SJ**.

---

## 5. Arsitektur Teknis & Kontrak Zero-Tolerance Egress

1. **Skema Konfigurasi (`src/services/rackCapacityService.ts`):**
   - Menambahkan properti `pickingStrategies` (daftar aturan prioritas berurut gedung/area + toggle Perbaikan `requireQcBadge` + fallback Store per jalur: `online`, `sj_store`, `peminjaman`, `manual_retur`), `channelPriorityOrder`, dan `reservationTtlHours` pada tipe `RackCapacityConfig`.
   - Dinormalisasi otomatis oleh `normalizeAndMigrateRackConfig()` dengan default aman untuk seluruh akun eksisting (**0 byte egress tambahan** karena menumpang di `rack_capacity_config_v1` yang sudah watermark-gated).
2. **Pure Allocation Engine (`src/utils/pickingAllocationEngine.ts`):**
   - Fungsi murni berjalan 100% di memori (**0 byte egress**) yang menerima: daftar permintaan (per jalur & SLA/FIFO), snapshot `stok_real_fisik` per lokasi, peta `Reserved` aktif per `(sku, lokasi)`, dan `pickingStrategies`.
   - Menghasilkan alokasi eksak per dokumen/baris: `{ lokasi, area, buildingId, qty, isRepairQcRequired, fallbackToStore }`.
3. **Service Pengunci Aktif (`src/services/stockReservationService.ts`):**
   - **Larangan Mutlak Egress:** DILARANG memindai arsip pesanan selesai (`dikirim`/`selesai`/`batal`/`SELESAI`). Query hanya menarik status aktif yang sedang diproses menggunakan `select=...` minimal + SWR cache + cooldown/in-flight dedup.
   - Menerapkan filter status dokumen induk + batas TTL + daftar override pelepasan kunci manual (`wms_system_docs` ringan atau penanda terpusat) agar angka `Dipesan` selalu akurat.

---

## 6. Roadmap Implementasi & Checklist Verifikasi

### Fase 1 — Pengaturan Matriks Prioritas & Mesin Alokasi Multi-Gedung (`v2.81.0`)
- [ ] Perluas `RackCapacityConfig` di `rackCapacityService.ts` dengan `pickingStrategies`, `channelPriorityOrder`, dan `reservationTtlHours`.
- [ ] Tambahkan sub-tab **`Prioritas Picking`** pada `InventoryAreaLocationSetupTab.tsx` (atur urutan Gedung/Area per jalur, toggle Area Perbaikan `Wajib QC`, fallback Store, prioritas antar jalur, & TTL auto-release).
- [ ] Bangun `pickingAllocationEngine.ts` (alokasi *running balance* deterministik untuk stok terpecah + penanda `Wajib QC` untuk `Perbaikan`).
- [ ] Integrasikan mesin alokasi ke pembuatan Tugas Picking & Pengecekan SJ (Online Marketplace, Manual Shipment, Retur, Peminjaman, SJ Store).
- [ ] Uji simulasi kasus 4 pesanan vs stok terpecah (`A002`, `STUDIO`, `TIKTOK`) + 1 `Tarik Store`, jalankan `wms_ui_audit`, `wms_perf_audit`, `npm run lint`, `npm run build`, dan `verify-release`.

### Fase 2 — Komposisi `Fisik | Dipesan | Tersedia` & 3 Lapisan Anti-Stok-Nyangkut (`v2.82.0`)
- [ ] Bangun `stockReservationService.ts` dengan 3 lapisan pengaman (Auto-Release status dokumen induk, Auto-Expire TTL, & daftar Lepas Kunci manual) serta guard Zero-Egress.
- [ ] Tampilkan kolom/badge **`Fisik | Dipesan | Tersedia`** + popup rincian pengunci & tombol 1-klik **`Lepas Kunci`** di Inventory, Peminjaman, Display LIVE, Studio Mix & Match, & Proses Batch Pesanan.
- [ ] Uji langsung dengan data produksi nyata (`#OUT` manual tanpa kode picking, pesanan sudah dikirim/handover, serta bentrok stok antar jalur), verifikasi `0 byte` egress berlebih saat idle/beralih tab, lalu rilis penuh.
