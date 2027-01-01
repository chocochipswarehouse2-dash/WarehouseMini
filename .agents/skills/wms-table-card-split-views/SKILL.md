---
name: wms-table-card-split-views
description: Standard blueprint for designing and maintaining the unified 2-Mode Views — Table View (Desktop Executive Table + Mobile Fit-to-Screen Compact List) and Card View (Single-Elevation Native App Cards) — across all WMS modules. Supersedes the deprecated 3-mode Panel Rapi (split) view. Always pair with wms-app-view-consistency.
---

# WMS Unified 2-Mode Views: Versi Tabel & Versi Kartu

> **Update Standar Global**: Mode **`Panel Rapi` (`split`) resmi dihapus/dideprekasi** pada halaman rekap dan daftar operasional WMS demi kesederhanaan, konsistensi lintas modul, dan ruang kerja yang lebih lega. Seluruh modul daftar/rekap WAJIB hanya menyediakan **2 opsi tampilan (`Tabel` & `Kartu`)** dengan merujuk pada `.agents/skills/wms-app-view-consistency/SKILL.md`.

---

## 1. 2-Mode View Switcher Standard

Persist the user's preferred view mode in `sessionStorage` with responsive default (`'card'` on `< 768px`, `'table'` on `>= 768px`), and render a clean 2-option segmented switcher in the top-right toolbar:

```tsx
const [viewMode, setViewMode] = useState<'table' | 'card'>(() => {
  if (typeof window !== 'undefined') {
    const saved = sessionStorage.getItem('module_view_mode');
    if (saved === 'table' || saved === 'card') return saved;
    return window.innerWidth < 768 ? 'card' : 'table';
  }
  return 'table';
});
```

```tsx
<div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800">
  <button type="button" onClick={() => handleSetViewMode('table')} className={...}>
    <Table className="w-3.5 h-3.5" />
    <span>Tabel</span>
  </button>
  <button type="button" onClick={() => handleSetViewMode('card')} className={...}>
    <LayoutGrid className="w-3.5 h-3.5" />
    <span>Kartu</span>
  </button>
</div>
```

---

## 2. Mode 1: Versi Tabel (`viewMode === 'table'`) — Dual-Mode Desktop & Mobile

### A. Desktop Executive Table (`hidden md:block`)
1. **2 Pola Tabel Desktop Standar (`min-w-[1100px] lg:table-fixed w-full`)**:
   - **Pola 1 — Marketplace, Manual Shipment, IG Live & Retur Barang 12-Kolom Per-Item `rowSpan` (`OnlineMarketplaceTab`, `ShopeeTab`, `TikTokTab`, `RekapOrderViews` Manual Shipment, `IGLiveOrderViews` IG Live, `ReturOrderViews` Pusat Resolusi)**:
     - Col 1 (`No` sticky left `w-11 lg:w-[4.5%]`): Checkbox, `#daily_seq_no` (`#1`, `#2`, ... atau estimasi di tab Baru), `daily_seq_date`, border kiri warna grup kurir (`border-l-4`).
     - Col 2 (`No. Pesanan & Store/Akun` `lg:w-[11.5%]`): `#no_pesanan` (mono), Store / `@username_ig` badge, `batch_id` (`MS-...`/`SHP-...`/`IGL-...`), PIC & Ref.
     - Col 3 (`Opsi Pengiriman` `lg:w-[8.5%]`): Pill grup kurir (`INSTAN`/`SAMEDAY`/`JNE`/`STORE`/`LAINNYA`), nama jasa kirim, jadwal kirim store.
     - Col 4 (`Waktu & Target` `lg:w-[8%]`): Tanggal order, target selesai alterasi, total Pcs.
     - Col 5 (`Status & Dokumen` `lg:w-[12.5%]`): Stage badge, Live Picking progress badge (`Picking Selesai ✓`/`Sedang Dipicking`/`Antrean Picking`), Resi + tombol inline `Input Resi`/`Ubah`, SJ DealPOS + `+ Input`, indikator `Pick ✓` & `Label ✓`.
     - Col 6 (`Nama Cust` `lg:w-[8%]`): Nama penerima + tombol buka detail.
     - Col 7 (`No HP` `lg:w-[7.5%]`): Nomor telepon (`font-mono`).
     - Col 8 (`SKU` per-item row `lg:w-[9.5%]`): `item.sku` (`font-mono`), fulfillment pill (`Gudang` vs `Store`), & status picking per-item.
     - Col 9 (`Nama Produk` per-item row `lg:w-[13%]`): Nama & Size resmi (`lookupProductBySku`), badge detail Alterasi/SPK, toggle Sold Out, serta tombol `+N produk lainnya` jika pesanan memiliki `> 2` SKU.
     - Col 10 (`Qty` per-item row `lg:w-[3.5%]`): Jumlah pcs per baris SKU.
     - Col 11 (`Lokasi` / `Sumber & Lokasi` per-item row `lg:w-[7%]`): Pill lokasi rak live (`A001 [5]`) untuk item Gudang/Marketplace, atau kode Store + tombol `Terima WH`/`Sudah WH` untuk item Store. **Aturan Post-Warehouse (WAJIB)**: Kolom `Lokasi` & badge lokasi rak (`📍 Rak ...`) **otomatis disembunyikan** pada tab `Selesai`/`Terkirim`, `Menunggu Pickup/Drop`, dan `Batal` (serta untuk baris pesanan berstatus `selesai`/`dikirim`/`batal` di tab `Semua`, Card View, dan Detail Modal).
     - Col 12 (`Aksi` `lg:w-[6.5%]`): **Hanya 2 kontrol seragam**: `1 Primary Contextual CTA` + tombol `⋯` pembuka **Action Sheet Terkelompok**.
   - **Pola 2 — Compact 5–6 Kolom Proporsional (Modul Rekap Umum)**:
     - Checkbox (`w-10`), Col 1 (`Pesanan & Store`), Col 2 (`Customer & Kurir`), Col 3 (`Produk`), Col 4 (`Dokumen & Resi`), Col 5 (`Aksi` `1 Primary CTA + ⋯`).
2. **Anti-Table-Clipping & Zero Inter-Column Bleed Contract (WAJIB untuk semua `table-fixed`)**:
   - **Wrapper & Table Containment**: Wrapper di dalam container `rounded-2xl border overflow-hidden` **WAJIB `w-full overflow-x-auto`** (DILARANG `lg:overflow-x-visible`), dan `<table className="w-full min-w-[980px] lg:table-fixed text-left border-collapse [&_th]:overflow-hidden [&_td]:overflow-hidden">` **WAJIB** menerapkan `overflow-hidden` pada setiap `th`/`td` agar tidak ada badge atau tombol yang pernah tembus/menimpa kolom sebelahnya!
   - **DILARANG Hardcode `max-w-[...px]` pada Badge di Dalam `table-fixed`**: Jangan pernah memakai `truncate max-w-[95px]` atau `max-w-[120px]` pada span teks di dalam sel persentase (`w-[8.5%]` bisa lebih sempit dari `95px` + ikon + padding -> badge menabrak kolom `Aksi`!). **Pola Benar**: Pembungkus pill wajib `inline-flex max-w-full min-w-0 items-center gap-1` dan teks di dalamnya `truncate min-w-0` (disertai `title={fullText}`).
   - **Proporsi Minimum Kolom Padat (Total Persentase = Tepat 100%)**:
     - `min-w-[980px]` (bukan `1100px+`) agar laptop `1280px` dengan sidebar terbuka (~`1000px` area konten) dapat menampilkan seluruh 12 kolom secara utuh tanpa memotong kolom `Aksi`.
     - Kolom `Sumber & Lokasi` (jika berisi pill `STORE:` / `GUDANG / MKT`): minimal **`w-[10%]–w-[10.5%]`** (`Lokasi` polos minimal `w-[8%]`).
     - Kolom `Aksi`: minimal **`w-[9%]–w-[9.5%]`** (jangan `w-[6.5%]–w-[7.5%]`!). Tombol utama wajib `w-full max-w-full min-w-0 overflow-hidden` dengan `<span className="truncate min-w-0">`, dan jika ada baris 2 berisi tombol sekunder + `⋯`, gunakan `w-full max-w-full flex items-center gap-1` dengan tombol sekunder `flex-1 min-w-0 overflow-hidden` + `⋯` ukuran tetap `w-7 h-7 shrink-0`.
3. **Sticky Table Header Standard — HANYA Header Tabel yang Sticky (Toolbar Atas Ikut Ter-Scroll)**:
   - **DILARANG membatasi tabel utama dengan `maxHeight: viewportH - docTop` (`overflow: auto` pendek di bawah toolbar)**: Mengunci tabel dalam kotak scroll sempit di bawah toolbar (`Rekap Pesanan`, tab status, kolom pencarian, tombol `Pilih Semua`) membuat seluruh bagian atas terasa ikut *sticky* dan hanya menyisakan ruang sempit untuk baris data.
   - **WAJIB gunakan `<StickyTableScrollContainer>` (`src/components/PesananSaya/StickyTableScrollContainer.tsx`) dalam mode Viewport Sticky (default tanpa `maxHeightCapPx`)** dan **DILARANG membungkus `<StickyTableScrollContainer>` dengan `overflow-hidden` — wajib `overflow-x-clip` atau tanpa overflow** pada pembungkus kartu tabel (`ManualShipmentTab`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `IGLiveTab`, `InternalRequestOrderViews`, `DistribusiStoreTab`, `ReturBarangTab`), karena `overflow: hidden` membuat scroll container baru yang menyebabkan `<th>` sticky (`top: var(--wms-sticky-top, 45px)`) bergeser ~45px ke bawah dan menutupi baris pertama:
     - Tabel tampil penuh mengikuti scroll utama halaman (`1 scrollbar` saja): seluruh tab kanal, judul, tab status, kolom pencarian, dan tombol aksi ikut ter-scroll ke atas sehingga **90%+ layar lega untuk baris pesanan**, sementara **HANYA `<thead>` (header tabel)** yang menempel tepat di bawah bar navigasi atas (`top: var(--wms-sticky-top, 45px)` yang diukur dinamis dari `[data-wms-sticky-topbar="true"]`).
     - Pada layar desktop normal (`table.scrollWidth <= containerWidth`), gunakan `wms-sticky-table-viewport` (`overflow-x: clip` + native CSS `position: sticky` langsung pada `<th>` dengan `.wms-sticky-corner` `z-index: 25` di bawah topbar `z-30`).
     - Pada tablet sempit / desktop split-pane yang membutuhkan scroll horizontal, `<StickyTableScrollContainer>` otomatis beralih ke `wms-sticky-table-hscroll` (`overflow-x: auto`) dengan translasi vertikal `thead` sinkron `requestAnimationFrame`.
     - Khusus tabel kecil di dalam kartu ekspansi (mis. riwayat `DistribusiStoreTab`), gunakan prop `maxHeightCapPx` (`wms-sticky-table-box`).
4. **Header Hygiene & Keseragaman Kolom Pesanan Saya (Anti-Truncate `...` & Anti-Anomali Website)**:
   - **Full-Table Anti-Clip Audit (WAJIB — Pelajaran `v4.2.1`)**: Setiap kali memperbaiki 1 kolom yang terpotong/ter-hide saat zoom-in pada tabel `table-fixed` (mis. `Waktu`), agen **WAJIB mengaudit & memperbaiki SELURUH kolom saudara dalam tabel yang sama secara bersamaan** (`Type`, `Waktu`, `SKU`, `Nama Produk`, `Size`, `Area`, `Lokasi`, `Operator`, `Invoice`, `Aksi`). **DILARANG** membiarkan `truncate` + `[&_td]:overflow-hidden` pada kolom data penting (`Area`, `SKU`, `Lokasi`, `Operator`, `Invoice`) — gunakan `break-all leading-tight` untuk kode/ID/SKU/invoice/operator, `whitespace-normal break-words text-center leading-tight` untuk badge `AreaBadge`, 2 baris untuk `Waktu`, serta `sticky right-0` berlatar solid untuk kolom `Aksi`.
   - **DILARANG menaruh `truncate` pada label `<th>` tabel desktop**: Pada kolom sempit `table-fixed` (`RekapOrderViews`, `IGLiveOrderViews`, dll.), `truncate` memotong teks menjadi `PENGIRI...`, `STATUS & DOKUM...`, `NAMA CU...`. Selalu gunakan `text-[10px] font-extrabold uppercase tracking-wider leading-tight` agar label multi-kata membungkus rapi maksimal 2 baris seperti header Marketplace.
   - **Garis Pemisah Tegas & Ruang Scrollbar `Aksi`**: Gunakan `border-r border-slate-200 dark:border-slate-700` (dan `border-slate-300 dark:border-slate-600` pada pojok kiri sticky `No`), ikon sort tipis (`w-2.5 h-2.5 shrink-0 opacity-45` dengan `justify-between`), serta `pl-2 pr-3 text-right` pada header `Aksi` paling kanan agar tulisan `AKSI` tidak mepet/tertempel garis scrollbar vertikal (`AKSI|`).
   - **Keseragaman 11/10 Kolom Online Marketplace (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab` Website & WooCommerce)**: Ketiga kanal online WAJIB menggunakan skema identik **11 kolom aktif** (`10 kolom` di tab `Selesai`/`Batal`/`Menunggu Pickup`) dengan **Col 1 `No` terpadu** (`w-[13%]`/`w-[13.5%]` sticky kiri berisi checkbox + `#Urut` asli + tanggal + `order_no` + `batch_id`). DILARANG memecah `No` dan `No. Pesanan` menjadi 2 kolom terpisah atau menampilkan badge nomor urut palsu `#{orderIdx + 1}` saat `daily_seq_no` belum ada.

### B. Mobile Native Compact List-Table (`md:hidden`) — ZERO Horizontal Scroll
- Di layar HP (`< 768px`), mode `Tabel` **WAJIB** tampil sebagai daftar ringkas pas 100% lebar layar (`divide-y bg-white dark:bg-slate-900`) tanpa scroll horizontal:
  - Ketuk baris langsung membuka modal Detail Lengkap.
  - Baris 1: `#daily_seq_no` + Nama Customer (bold) + 1 status badge ringkas.
  - Baris 2: `#no_pesanan` (mono) · `batch_id` · Store · Total Pcs · Kurir.
  - Baris 3: Item pertama (`+N item`) + pill lokasi rak / indikator status mikro (`Alter`, `Picking`, `Resi ✓`, `SJ ✓`).
  - Sisi kanan: Tombol `⋯` (`w-10 h-10`) membuka **Native Slide-Up Bottom Action Sheet**.

---

## 3. Mode 2: Versi Kartu (`viewMode === 'card'`) — Single-Elevation App Cards

- Grid responsif: `grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-4 p-1.5 sm:p-4`.
- **Single-Elevation Discipline**: 1 permukaan kartu bersih (`rounded-2xl border bg-white dark:bg-slate-900`) dipisah garis tipis `border-slate-100 dark:border-slate-800` — **ZERO kotak berwarna bersarang di dalam kartu**.
- **Footer Seragam 2 Kontrol**: `1 Primary Contextual CTA` (`flex-1 h-10 sm:h-9 rounded-xl`) + tombol `Aksi ⋯` (`h-10 sm:h-9 rounded-xl`) yang membuka Bottom Action Sheet di HP / Action Modal di Desktop.

---

## 4. Legacy Reference Notes (Sorting & Performance)
     - Col 2 (`Customer & Pengiriman`): `lg:w-[16%]`
     - Col 3 (`Rincian Produk & Alteration`): `lg:w-[23%]`
     - Col 4 (`DealPOS (SJ & Jadwal)`): `lg:w-[15%]`
     - Col 5 (`Resi & Cetak`): `lg:w-[14%]`
     - Col 6 (`Aksi`): `lg:w-[12%] text-right`
2. **Interactive Sortable Headers**:
   - Clicking column headers (`No. Pesanan & Store`, `Customer & Pengiriman`, `Rincian Produk`, `Resi & Cetak`) cycles `sortBy` state and highlights the `ArrowUpDown` icon in indigo.
3. **Structured Cell Content**:
   - **Col 1**: Row 1 = Status badge + Store badge; Row 2 = Clickable `#no_pesanan` + Date; Row 3 = Bordered metadata box (`PIC Store`, `ID Ref`, `DPOS`) with `justify-between` rows (no hanging dots).
   - **Col 3**: Total Pcs badge + Alter/Photo count badges on top, followed by a single clean `divide-y` container listing each item with its name, `x{qty}`, SKU/Size, fulfillment badge (left), and action button (right).
   - **Col 5**: Resi box on top + 2-column print button grid (`Label A6` | `Pick A4`) + full-width `Picking WA Grup` button below.
   - **Col 6 (`Aksi`)**: Right-aligned container (`max-w-[138px] ml-auto flex flex-col gap-1`) with Row 1 (`SJ Struk` + `WA Store` + `Detail` icons), Row 2 (`Kirim ke WH` / `Sudah Kirim WH`), and Row 3 (`Pilih Aksi...` select dropdown).

---

## 4. Mode 3: Versi Kartu (`viewMode === 'card'`)

For visual scanning across a responsive multi-column grid:

1. **Grid Container**:
   - `p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4`
2. **Card Anatomy (`flex flex-col justify-between rounded-xl border bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-shadow`)**:
   - **Card Header**: Checkbox + Clickable `#no_pesanan` + Quick status/print badges (`renderOrderBadges`) + Date on the left; Stage status badge on the right.
   - **Card Body (`flex-1 p-4 space-y-3`)**:
     - Store & PIC info block (`nama_pengirim`, `pic_store`, `no_transaksi_customer`, `no_transaksi_pengirim`).
     - Customer & Courier block (`nama_tujuan`, `no_telp_tujuan`, `alamat_tujuan`, `jasa_kirim`).
     - Scrollable/compact product list with per-item fulfillment and `Tandai Terima` / `Tandai Sold` actions.
     - DealPOS SJ & Resi status boxes.
   - **Card Footer (`p-3 bg-slate-50 dark:bg-slate-800/60 border-t flex items-center justify-between gap-2`)**:
     - Quick print/WA buttons + `Pilih Aksi...` dropdown.

---

## 5. Frontend Performance & Pagination Rules for Heavy Views

1. **$O(1)$ Lookup Maps Over Nested `.find()`**:
   - NEVER call `productCatalog.find(...)` inside a table or card `.map()` loop (which causes $O(N \times M)$ UI freezes on tabs like `Produksi` or `Inventory`).
   - Always precompute a `useMemo` `Map<string, string>` (e.g., `catalogNameMap`) once and perform $O(1)$ `.get(sku)` lookups inside render loops.
2. **Client-Side Pagination for Multi-Table / Spreadsheet Views**:
   - When rendering grouped tables or spreadsheets with dozens of groups (e.g., `ProduksiSpreadsheetView`), always paginate the groups (`10`, `20`, `50`, or `Semua` per page) with `Prev` / `Next` controls so initial tab mount is instantaneous (`< 100ms`).
3. **Non-Blocking Mounts**:
   - Never `await` heavy database cleanup or full-table scans before rendering cached/initial state; run background maintenance asynchronously without blocking the UI thread.

---

## 6. Desktop Split-Pane (`Berdampingan`) Adaptive Standard & Anti-Crush Law (`v4.24.0`)

1. **DILARANG Menggepengkan Tabel `table-fixed` di `.wms-split-pane`**:
   - JANGAN pernah menambahkan rule CSS global `.wms-split-pane table.lg\:table-fixed { min-width: 820px; }` di `src/index.css` — ini menghancurkan 11–12 kolom tabel hingga kolom `Status & Dokumen` menyusut jadi `~94px` dan field input resi menyusut jadi `~22px`.
2. **Container-Aware Rendering via `WorkspacePaneContext` (`src/contexts/WorkspacePaneContext.tsx`)**:
   - Modul daftar utama (`PesananSayaView`, `RekapToolbar`, `RekapOrderViews`, `JneRekapView`) WAJIB membaca `useWorkspacePane()` (`isSplitView`, `isCompactPane` `< 1040px`, `isUltraCompactPane` `< 760px`) — nol `ResizeObserver` saat mode layar penuh/mobile (`isSplitView === false`).
   - Saat `viewMode === 'table'` dan `isCompactPane === true`, tampilkan **Split Operational List** (0 scroll horizontal, Resi & Deskripsi penuh anti-terpotong, aksi `Primary CTA + ⋯` utuh) sebagai default, lengkap dengan toggle 1-klik **`Ringkas Split | Tabel 12-Kolom`** / **`Ringkas Split | Tabel Lebar`**.
   - Saat `viewMode === 'card'` dan `isCompactPane === true`, sesuaikan grid ke `grid-cols-1` (`isUltraCompactPane`) atau `grid-cols-1 sm:grid-cols-2` (`isCompactPane`).
3. **Inline Resi & Deskripsi Anti-Terpotong (Stacked Editor)**:
   - Di dalam sel tabel `table-fixed` (`RekapOrderViews`, `JneRekapView`, `InternalRequestOrderViews`), input inline Resi/Deskripsi WAJIB memakai tata letak **2 baris bertumpuk (`w-full` `<input>` di baris 1, `[Simpan] [Batal]` di baris 2)** — DILARANG menjejalkan `<input>` dan 2 tombol ikon ke dalam 1 baris flex sempit.
4. **Independent Scroll Panes & Sticky Header Contract (`[data-wms-scroll-pane="true"]`)**:
   - Pada mode Desktop Split `Berdampingan` (`isDockedSplit`), kedua panel memiliki tinggi terkunci `h-[calc(100vh-44px)] overflow-hidden` dengan `<main>` & body `DesktopCompanionDrawer` masing-masing diberi `data-wms-scroll-pane="true"` + `overflow-y-auto overflow-x-clip`, dipisahkan oleh **Interactive Vertical Resizer Divider** (`30%–70%`, preset `40/60`, `50/50`, `60/40`, double-click reset `50/50`).
   - `StickyTableScrollContainer` otomatis mendeteksi `[data-wms-scroll-pane="true"]` terdekat sehingga `<thead>` sticky di `top: 0` di dalam panelnya masing-masing (tidak turun 45px).
5. **Human-Verified Zero-Egress Split Bridge (`src/utils/splitPaneBridge.ts`)**:
   - Komunikasi lintas panel (mis. `Cari di Pesanan` dari `Tagihan` → `ManualShipmentTab`, serta `Tempel Resi JNE` & `→ Isi Deskripsi JNE` dari `ManualShipmentTab` → `JneRekapView`) WAJIB menggunakan `CustomEvent` browser 0-byte egress dan **TIDAK BOLEH auto-save atau auto-match** — selalu buka editor terfokus agar operator memverifikasi lalu menekan `Enter` / `Simpan`.
6. **Compact Live Chat Floating Bubble in Split Mode**:
   - `LiveChatFloatingWidget` menerima prop `isCompactSplit` dan otomatis mengecil jadi FAB lingkaran `w-10 h-10` di `bottom-3 right-3` saat Split View terbuka agar tidak menutupi baris & tombol aksi di kanan bawah.
