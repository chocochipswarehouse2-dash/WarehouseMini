# Plan: Standardisasi Kontrol Form & Input UI Lintas Modul (`UI-003`, `UI-006`, `UI-009`)

> **Status**: `⏳ PENDING REVIEW` (Dibuat 1 Januari 2027 setelah optimasi Form `ManualShipmentTab.tsx` pada `v4.27.3`)
>
> **Acuan Standar Permanen**: [`.agents/skills/wms-ui-ux-design-system/SKILL.md`](../../.agents/skills/wms-ui-ux-design-system/SKILL.md) (**§8 & §8B**) dan auditor otomatis [`tools/wms_ui_audit.cjs`](../../tools/wms_ui_audit.cjs) (**`UI-001`..`UI-009`**).

---

## 1. Ringkasan Standar Baru (Sudah Aktif di `ManualShipmentTab.tsx`)

1. **In-Form Segmented Control (`src/components/common/FormSegmentedControl.tsx`)**
   - Menggantikan `<MobileExpandingTabs fullWidth>` di dalam `<form>`.
   - Sudut seragam `rounded-lg` (item `rounded-md`), tinggi seragam `h-9` / `h-10`.
   - Dark Mode adem: item aktif memakai `dark:bg-slate-800 dark:text-slate-50 dark:border-slate-600/80` dengan ikon aksen tema (`text-indigo-600 dark:text-indigo-400`) — **bukan** blok putih solid (`dark:bg-white`) yang menyilaukan.
2. **Dropdown `ResponsiveSelect` Ber-Placeholder Redup (`src/components/common/ResponsiveSelect.tsx`)**
   - Opsi kosong (`!selectedOption`) tampil redup (`text-slate-400 dark:text-slate-500 font-normal`) agar langsung terbedakan dari nilai terpilih.
   - Mobile (`< 640px`) otomatis membuka Slide-Up Bottom Sheet; Desktop membuka floating auto-flip popover.
3. **Field Read-Only Otomatis (`Otomatis`)**
   - ID/kode otomatis tampil sebagai strip read-only lembut (`border-dashed bg-slate-100/80 dark:bg-slate-900/60`) dengan chip `Otomatis` dan tombol salin 1-klik (`<Copy />`), tanpa ruang kosong (*dead space*) pada grid.
4. **Tombol `Muat Ulang` Kontekstual**
   - Ditempatkan tepat di baris label field spesifik yang daftarnya di-refresh, menggunakan label bahasa Indonesia jelas (`Muat Ulang`, bukan `Sync` mengambang).
5. **Bebas Placeholder HTML Lama (`UI-009`)**
   - Menghapus format `-- Pilih ... --` di semua `<option>` dan prop `placeholder`, diganti bahasa natural (`Pilih jasa kirim / ekspedisi`, `Pilih akun`, `Pilih rekan karyawan`).
6. **Baseline Grid Form Seragam (`UI-003`)**
   - Grid multi-kolom memakai `items-start` atau `items-end` + header label `h-5 mb-1.5` + tinggi kontrol seragam (`h-10` atau `h-9`).

---

## 2. Hasil Audit Nyata Lintas Modul (`src/components`, 1 Januari 2027)

Scan otomatis dijalankan dengan:
```bash
node tools/wms_ui_audit.cjs scan --target src/components --limit 5000
```

- **Total File Dipindai**: `268` file `.tsx`
- **Total Temuan Semua Rule**: `599` (`HIGH/CRITICAL`: `18`)
- **Rincian Per Rule**:
  | Rule | Jumlah | Keterangan |
  | :--- | ---: | :--- |
  | **`UI-006`** | `361` | Raw `<select>` terlihat di mobile (belum memakai `<ResponsiveSelect>`) |
  | **`UI-003`** | `121` | Grid form multi-kolom belum seragam baseline/tinggi label atau ikon input `top-2/3` statis |
  | **`UI-007`** | `67` | Toolbar `flex-wrap` menampilkan banyak kontrol sekaligus di mobile |
  | **`UI-001`** | `29` | Header `justify-between` tanpa `flex-wrap` + `shrink-0` |
  | **`UI-002`** | `7` | Posisi FAB/widget fixed dekat zona kanan bawah (milik `LiveChatFloatingWidget`) |
  | **`UI-004`** | `7` | `lg:table-fixed` tanpa `[&_td]:overflow-hidden` |
  | **`UI-009`** | `7` | Placeholder `-- Pilih ... --` bergaya HTML lama |

### 2A. Daftar Lengkap Temuan `UI-009` (Placeholder `-- Pilih ... --`)

| File | Baris | `UI-003` | `UI-006` | `UI-009` | Prioritas |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `src/components/CetakBarcodeProdukView.tsx` | `1023`, `1024` | `0` | `2` | **`2`** | Gelombang 1 |
| `src/components/hr/PresensiView.tsx` | `2742` | `2` | `10` | **`1`** | Gelombang 1 |
| `src/components/MutasiLogView.tsx` | `3387` | `0` | `3` | **`1`** | Gelombang 1 |
| `src/components/PenerimaanBarang/MutasiStoreTab.tsx` | `1036` | `3` | `0` | **`1`** | Gelombang 1 |
| `src/components/PenerimaanBarang/PenerimaanPaketTab.tsx` | `434` | `3` | `0` | **`1`** | Gelombang 1 |
| `src/components/Pengiriman/PengirimanStoreTab.tsx` | `3135` | `4` | `3` | **`1`** | Gelombang 1 |

### 2B. Top 20 File dengan Temuan `UI-003` + `UI-006` + `UI-009` Terbanyak

| # | File | `UI-003` | `UI-006` | `UI-009` | Total |
| :-: | :--- | ---: | ---: | ---: | ---: |
| 1 | `src/components/analytics/BalancingAnalyticsView.tsx` | 1 | 34 | 0 | **35** |
| 2 | `src/components/PesananSaya/RekapToolbar.tsx` | 0 | 21 | 0 | **21** |
| 3 | `src/components/inventory/InventoryAreaLocationSetupTab.tsx` | 2 | 18 | 0 | **20** |
| 4 | `src/components/LaporanQcView.tsx` | 6 | 9 | 0 | **15** |
| 5 | `src/components/PesananSaya/IGLiveTab.tsx` | 5 | 10 | 0 | **15** |
| 6 | `src/components/SettingsModal.tsx` | 6 | 9 | 0 | **15** |
| 7 | `src/components/hr/PresensiView.tsx` | 2 | 10 | 1 | **13** |
| 8 | `src/components/inventory/RackCapacityDashboard.tsx` | 3 | 10 | 0 | **13** |
| 9 | `src/components/PusatResolusi/ReturBarangTab.tsx` | 5 | 8 | 0 | **13** |
| 10 | `src/components/hr/KaryawanView.tsx` | 7 | 5 | 0 | **12** |
| 11 | `src/components/hr/RosterShiftView.tsx` | 1 | 11 | 0 | **12** |
| 12 | `src/components/AgendaView.tsx` | 4 | 7 | 0 | **11** |
| 13 | `src/components/hr/HrRekapView.tsx` | 1 | 10 | 0 | **11** |
| 14 | `src/components/inventory/Warehouse3DVisualTab.tsx` | 0 | 11 | 0 | **11** |
| 15 | `src/components/inventory/InterWarehouseReplenishModal.tsx` | 0 | 10 | 0 | **10** |
| 16 | `src/components/JneRekapView.tsx` | 5 | 5 | 0 | **10** |
| 17 | `src/components/peminjaman/LiveDisplayTab.tsx` | 0 | 10 | 0 | **10** |
| 18 | `src/components/CetakLabel/CetakCustomQrTab.tsx` | 4 | 4 | 0 | **8** |
| 19 | `src/components/Pengiriman/PengirimanStoreTab.tsx` | 4 | 3 | 1 | **8** |
| 20 | `src/components/PesananSaya/AlterationRepairTab.tsx` | 5 | 3 | 0 | **8** |

---

## 3. Rencana Eksekusi Bertahap (Gelombang Perbaikan)

> Catatan: Tidak ada perubahan skema DB maupun backend GAS. Seluruh gelombang murni UI/UX **0-byte egress**.

- **Gelombang 1 — Cepat & Berdampak Tinggi (Berantas 100% `UI-009` + Form Utama)**
  - Bersihkan 6 file pemilik `UI-009`: `CetakBarcodeProdukView.tsx`, `MutasiLogView.tsx`, `MutasiStoreTab.tsx`, `PenerimaanPaketTab.tsx`, `PengirimanStoreTab.tsx`, `PresensiView.tsx`.
  - Cek juga pemakaian `MobileExpandingTabs fullWidth` di dalam modal/form (mis. `InternalRequestCreateModal.tsx`, `AgendaView.tsx`, `LemburCutiView.tsx`, `SopInspectorDrawer.tsx`) apakah perlu diganti ke `<FormSegmentedControl>`.
  - Target: `UI-009 = 0` di seluruh `src/components`.
- **Gelombang 2 — Form Input Operasional Harian (Store & Gudang)**
  - `AlterationRepairTab.tsx` (**✅ Selesai 1 Januari 2027 — `0` temuan `wms_ui_audit.cjs`**, tema standar Light/Dark `indigo-*`/`slate-*`, `<FormSegmentedControl>`, `<ResponsiveSelect>`, dan kunci otomatis Store untuk akun Store), `ReturBarangTab.tsx`, `IGLiveTab.tsx`, `CetakCustomQrTab.tsx`, `RekapToolbar.tsx`.
  - Terapkan `ResponsiveSelect`, `items-start` / `h-5 mb-1.5` label seragam, `h-10` input, dan validasi eksplisit pengganti native `required`.
- **Gelombang 3 — Modul HR, Tagihan & Pengaturan**
  - `KaryawanView.tsx`, `HrRekapView.tsx`, `RosterShiftView.tsx`, `JneRekapView.tsx`, `SettingsModal.tsx`, `AgendaView.tsx`, `LaporanQcView.tsx`.
- **Gelombang 4 — Modul Analisa, Inventory & Peminjaman (High-Density Controls)**
  - `BalancingAnalyticsView.tsx`, `InventoryAreaLocationSetupTab.tsx`, `RackCapacityDashboard.tsx`, `Warehouse3DVisualTab.tsx`, `InterWarehouseReplenishModal.tsx`, `LiveDisplayTab.tsx`.
- **Audit Terpisah (`HIGH/CRITICAL`)**:
  - Tindak lanjuti `18` temuan `HIGH/CRITICAL` eksisting (`UI-002`, `UI-005`, `UI-006` label panjang/filter wall) pada sesi tersendiri agar fokus dan aman dari regresi.

---

## 4. Kriteria Selesai per Gelombang
- Setiap file yang dirapikan lulus `node tools/wms_ui_audit.cjs scan --target <file>` (`0 HIGH/CRITICAL`, `0 UI-009`, dan penurunan nyata `UI-003`/`UI-006`).
- Validasi `npm run build` & `npm run lint` hijau.
- Cek visual Light Mode, Dark Mode, Desktop (`>= 1024px`), dan Mobile (`< 640px`).
