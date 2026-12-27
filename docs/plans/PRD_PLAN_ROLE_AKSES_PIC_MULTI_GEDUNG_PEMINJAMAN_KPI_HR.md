# PRD & Plan: Perbaikan Role Akses, Pemetaan PIC Multi-Gedung (HO / WH 1 / WH 2) & Integrasi Peminjaman ke KPI HR

- **Tanggal Dibuat**: 2026-12-27
- **Status**: `⏳ PENDING REVIEW` *(Jangan dieksekusi sebelum disetujui user)*
- **Modul Terdampak (Rencana)**:
  - `src/services/permissions.ts` & `src/components/SettingsModal.tsx` (Role Akses & Penamaan Role)
  - `src/components/PeminjamanView.tsx` & `src/services/supabase.ts` (`peminjaman` — Mode Penanganan & PIC Helper)
  - `src/utils/kpiCalculator.ts`, `src/components/hr/HrRekapView.tsx` (Integrasi KPI HR)
  - Terkait erat dengan [`PRD_PLAN_STRUKTUR_DATA_KARYAWAN_MULTI_GEDUNG_ROLE.md`](./PRD_PLAN_STRUKTUR_DATA_KARYAWAN_MULTI_GEDUNG_ROLE.md)

---

## 1. Latar Belakang & Tujuan

Seiring cakupan operasional Warehouse Chocochips yang telah berkembang ke **3 lokasi kerja fisik**:
1. **Head Office (HO)**
2. **Warehouse 1 (WH 1)**
3. **Warehouse 2 (WH 2)**

Diperlukan perombakan terstruktur pada:
1. **Penamaan & Hirarki Role Akses** yang jelas, tidak tumpang tindih, dan sesuai operasional lapangan.
2. **Pemetaan Posisi Karyawan & Penunjukkan PIC** berdasarkan lokasi kerja (`HO` / `WH 1` / `WH 2`) beserta cakupan tugas dan wewenangnya.
3. **Alur Penanganan Peminjaman Barang** yang memisahkan *Display Permanen* dan *Deadline Penarikan*, serta menghubungkan eksekusi penarikan oleh **PIC Helper Warehouse** ke **KPI HR** pada periode cut-off `26–25`.

---

## 2. Draft Matriks Pemetaan Posisi Karyawan × Lokasi × Cakupan Kerja

> Tabel di bawah adalah **draft awal** untuk direview, disesuaikan penamaannya, dan ditentukan PIC aktualnya oleh manajemen sebelum implementasi.

| Lokasi Kerja | Posisi / Role Usulan | Cakupan Kerja Utama | Akses WMS Prioritas | Wewenang Khusus / Approval |
| :--- | :--- | :--- | :--- | :--- |
| **Head Office (HO)** | **Superadmin / Owner / Management** | Pengawasan lintas 3 gedung, kebijakan, analisa penjualan & stok global | Semua modul | Full access, konfigurasi sistem & master |
| **Head Office (HO)** | **MD / FD / PA** | Alokasi distribusi store, perencanaan produksi, ACC defect/diskon/damage | Inventory, Distribusi, Analisa, Balancing, SOP (Baca) | ACC Grade B / Diskon / Write-off |
| **Head Office (HO)** | **Finance / Purchasing** | Validasi tagihan JNE/kargo, Cash Advance (CA), pembelian packaging | Rekap JNE, Kargo, Produksi (Baca), Laporan | Approval CA & validasi tagihan |
| **Head Office (HO)** | **Customer Service (CS / CRS)** | Pengelolaan pesanan marketplace, retur/komplain, live chat pelanggan | Pesanan Saya (Marketplace), Pusat Resolusi, Live Chat | Hambatan Picking khusus kanal Marketplace |
| **Head Office (HO)** | **Tim Studio / Live / Konten** | Request peminjaman barang Live (Shopee/TikTok/IG Live), Studio & Konten | Peminjaman (Form, Display Live, Studio Mix & Match, Riwayat) | Request pinjam & rotasi display (tanpa data stok rak sensitif) |
| **Warehouse 1 (WH 1)** | **Head of Warehouse / Supervisor WH 1** | Pengawasan operasional utama WH 1 (Inbound, QC, Picking, Packing, Outbound) | Semua modul operasional + HR Scope `warehouse` | Approval lembur/cuti/reschedule deadline, ACC selisih |
| **Warehouse 1 (WH 1)** | **Admin WH 1** | Input SJ DealPOS, manajemen batch pesanan, rekap harian, pelaporan & administrasi | Pesanan, Picking, Distribusi, Peminjaman, Produksi, Mutasi, SOP | Cetak SJ/A4, edit dokumen sesuai izin |
| **Warehouse 1 (WH 1)** | **QC 1 & 2 (Picker / Assistant)** | Picking rak alfabetis WH 1, refill display live, steam & persiapan barang | Antrean Picking, Inventory (Lihat), Peminjaman | Eksekusi `#OUT` & ceklis picking |
| **Warehouse 1 (WH 1)** | **QC 3 & 4 (QC Pass)** | Inspeksi kualitas 100%, penempelan stiker `QC PASS`, sortir 4 keranjang | Penerimaan/QC, Retur QC, SOP QC | Keputusan Lolos / Cuci / Permak / Defect |
| **Warehouse 1 (WH 1)** | **QC 5 & 6 (New Arrival)** | QC Sampling ratio `4:10` barang baru, pasang hangtag/barcode/wash care | Penerimaan Produksi, QC, Cetak Barcode | Flag konflik sampling / karantina |
| **Warehouse 1 (WH 1)** | **Packing Specialist** | Scan packing pesanan universal, dokumentasi foto/CCTV, serah terima kurir | Packing & Scan Paket, Handover Kurir | Finalisasi `ready_pickup` & `handed_over` |
| **Warehouse 1 (WH 1)** | **OB / Helper WH 1** | Bongkar muat koli, penarikan barang peminjaman jatuh tempo, spot clean, consumables & 5R | Peminjaman (Antrean Tarik), Putaway/Koli, SOP (Baca) | Ceklis penarikan pinjaman (masuk KPI HR) |
| **Warehouse 2 (WH 2)** | **Head / Koordinator WH 2** | Pengawasan stok buffer, koli, rak `F–J`, evakuasi/tarik barang & perbaikan | Operasi Stok, Inventory, Picking WH 2, Perbaikan, HR Scope WH 2 | Approval operasional WH 2 & serah terima transfer |
| **Warehouse 2 (WH 2)** | **Admin WH 2** | Administrasi transfer `RPL-/RP2-/TRK-/TK2-`, monitor kapasitas rak & koli | Operasi Stok, Kapasitas Rak, Mutasi Log, Picking WH 2 | Buat & konfirmasi SJ transfer antar gedung |
| **Warehouse 2 (WH 2)** | **Tim Putaway / Replenish / Koli** | Bongkar koli, penataan rak WH 2, replenish stok WH 2 ↔ WH 1 | Operasi Stok, Putaway, Replenish, Scanner | Mutasi lokasi fisik rak/koli |
| **Warehouse 2 (WH 2)** | **Tim Perbaikan (Cuci / Permak / Alter)** | Penanganan jalur `CC`, `PMK`, `DF`, alterasi butik & QC ulang | Perbaikan, Laporan QC, SOP Perbaikan | Update status siap jual / eskalasi defect |
| **Lintas Gedung** | **Driver / Kurir Internal** | Pengiriman antar store, pickup/antar internal request & mutasi antar gedung | Kurir Internal (Mobile Driver), POD Foto & GPS | Konfirmasi serah terima & bukti POD |

### Poin Keputusan yang Perlu Diselaraskan Saat Review
- Penamaan resmi setiap role (agar seragam di sidebar, pengaturan izin, `karyawan.jabatan`, & SOP).
- Mapping daftar akun login aktif WMS ke `lokasi_kerja` (`HO` / `WH 1` / `WH 2`) dan penunjukkan **PIC Utama + Backup** per area.
- Batasan isolasi data sensitif (gaji, stok global, kontrol hapus/edit, akses antar gedung).

---

## 3. Desain Pembaruan Modul Peminjaman (`PeminjamanView.tsx`)

Mengganti kolom pasif **`Rencana Kembali`** menjadi pilihan eksplisit **Mode Penanganan Peminjaman**:

### Mode A: `Display Permanen`
- **Default otomatis** saat keperluan mengarah ke **Live Shopee / TikTok / IG Live**.
- **Tetap tersedia sebagai opsi manual** untuk keperluan **Studio / Konten** (karena ada item studio/konten yang juga dijadikan display permanen).
- **Perilaku**:
  - Tidak memerlukan tanggal kembali & **tidak pernah dilabeli `OVERDUE` / Terlambat**.
  - Saat terjadi pesanan di mana stok WH kosong (*last pcs*), barang display diambil dan diganti dengan varian/size lain yang tersedia dari model yang sama.
  - **Tidak perlu trigger rumit baru**: cukup gunakan trigger **"Display Perlu Dilengkapi"** yang sudah tersedia di modul **`Display Live`** (`src/components/peminjaman/LiveDisplayTab.tsx`).

### Mode B: `Deadline Penarikan`
- **Default otomatis** saat keperluan mengarah ke **Studio / Konten / Photoshoot**.
- **Perilaku**:
  - Wajib mengisi **Tanggal Deadline Penarikan** (bukan sekadar "rencana kembali").
  - Pada tanggal deadline (`H-0`) dan sesudahnya, dokumen otomatis muncul di antrean kerja **PIC Helper Warehouse** untuk dilakukan **ceklis & tarik fisik** kembali ke rak WH.
  - Menyediakan aksi adil bagi Helper agar tidak terkena penalti KPI karena penundaan pihak peminjam:
    - **Perpanjang Deadline (Reschedule)** wajib mengisi alasan (mis. *"Photoshoot belum selesai"*).
    - **Ubah ke Display Permanen** wajib mengisi alasan & PIC penyetuju.

---

## 4. Rencana Integrasi ke KPI HR (`kpiCalculator.ts` & `HrRekapView`)

Semua metrik difilter ketat per **`PIC Helper`**, **lokasi kerja (`WH 1`/`WH 2`)**, dan **periode cut-off payroll `26–25`**:

| Metrik KPI Helper | Sumber Data | Rumus / Indikator | Catatan Keadilan |
| :--- | :--- | :--- | :--- |
| **1. Ketepatan Tarik (*On-Time Pull Rate*)** | Peminjaman mode `Deadline Penarikan` | `(Jumlah pinjaman ditarik <= deadline aktif) / (Total pinjaman jatuh tempo)` | Mode `Display Permanen` **dikecualikan**; reschedule ber-alasan memakai deadline terbaru |
| **2. Kelengkapan Fisik (*Return Accuracy*)** | Ceklis penarikan per item | `(Total qty kembali lengkap) / (Total qty pinjam)` | Selisih/hilang tercatat sebagai anomali untuk tindak lanjut PIC |
| **3. Dukungan Melengkapi Display Live** *(Opsional)* | Checklist/status `Display Perlu Dilengkapi` di `LiveDisplayTab` | Jumlah/persentase penyelesaian pengisian ulang display live tepat waktu | Memakai data modul `Display Live` eksisting (nol trigger rumit baru) |
| **4. Validasi Balik Rak (`#IN`)** *(Opsional)* | Korelasi scan `#IN` di `log_produk` | Persentase barang hasil tarik yang sudah ter-scan masuk rak gudang | Mencegah ceklis formalitas tanpa pengembalian fisik |

---

## 5. Checklist Pra-Eksekusi (Menunggu Review User)
- [ ] User menyetujui struktur nama role & cakupan kerja HO / WH 1 / WH 2.
- [ ] User menentukan daftar PIC Utama & Backup tiap area/gedung.
- [ ] User memutuskan apakah `PIC Helper` dipilih saat form pinjam dibuat (opsional) dan/atau otomatis tercatat saat ceklis penarikan.
- [ ] User menyetujui bobot % KPI Penanganan Pinjaman di dalam skor KPI HR keseluruhan (`kpiCalculator.ts`).
- [ ] Selaraskan skema DB additive (`mode_penanganan`, `deadline_tarik`, `pic_helper`, `reschedule_reason`, `ditarik_at`) dengan file migrasi Supabase sebelum coding.
