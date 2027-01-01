---
name: wms-ui-ux-design-system
description: Master UI/UX design system for WMS Inventory covering color themes (Light/Dark), typography scale, component sizing, badge standards, visual neatness, and role-aware frontend hygiene. Activate whenever creating, styling, refactoring, or reviewing any React component or view.
---

# WMS UI/UX Design System & Visual Neatness Standard

Use this skill whenever designing, building, or tidying up any frontend interface in the WMS Inventory application. Every screen must look cohesive, scannable, and balanced across Light and Dark modes.

---

## 1. Color Theme & Semantic Palette Standard (Light & Dark Mode)

All components MUST support both Light Mode and Dark Mode (`dark:`) using the following semantic color tokens:

| Semantic Role | Usage Context | Light Mode Classes | Dark Mode Classes |
| :--- | :--- | :--- | :--- |
| **Primary Brand / Active** | Primary buttons, active tabs, selected cards, focus rings, links | `bg-indigo-600 text-white` / `bg-indigo-50 text-indigo-700 border-indigo-200` | `dark:bg-indigo-500` / `dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800` |
| **Success / Completed** | Status `Selesai` / `Dikirim`, `Sudah Terima`, `Label OK`, `SJ Lengkap`, `Resi` | `bg-emerald-50 text-emerald-700 border-emerald-300` (Solid: `bg-emerald-600 text-white`) | `dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700` |
| **Warning / Pending** | Status `Pesanan Baru`, `Menunggu Resi`, `Butuh SJ`, `Belum Terima WH`, `Belum Cetak` | `bg-amber-50 text-amber-800 border-amber-300` (Solid: `bg-amber-500 text-white`) | `dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700` |
| **In-Progress / Info** | Status `Sedang Diproses`, `Kirim ke WH`, active fulfillment | `bg-blue-50 text-blue-700 border-blue-300` or `bg-indigo-50 text-indigo-700 border-indigo-200` | `dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800` |
| **Danger / Critical** | Status `Dibatalkan`, `SOLD OUT`, `Anomali`, `Batalkan Pesanan`, delete actions | `bg-rose-50 text-rose-700 border-rose-200` (Solid: `bg-rose-600 text-white`) | `dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800` |
| **Special / Alteration** | Alteration & Repair indicators, `SPK Penjahit`, `Form Alter` | `bg-rose-50 text-rose-700 border-rose-200` or `bg-purple-50 text-purple-700 border-purple-200` | `dark:bg-rose-950/60 dark:text-rose-300` / `dark:bg-purple-950/60 dark:text-purple-300` |
| **Neutral Surface (L0)** | App background / scrollable workspace canvas | `bg-slate-50/50 text-slate-900` | `dark:bg-slate-900/50 dark:text-slate-100` |
| **Primary Card (L1)** | Main panels, table wrappers, master-detail panes, modals | `bg-white border-slate-200 shadow-2xs` | `dark:bg-slate-900 dark:border-slate-800` |
| **Sub-Card / Box (L2)** | Product item rows, metadata boxes, filter bars | `bg-slate-50/90 border-slate-200/80` | `dark:bg-slate-800/50 dark:border-slate-700/70` |

---

## 1B. Theme Fidelity Law (Aksen Wajib Ikut Tema — `v4.0.1`)

Pilihan tema user (Modern / Vintage / Monokrom / Ceria / Penuh Warna + aksen + nuansa gelap) harus terlihat di **seluruh** halaman:
1. **Kelas `indigo-*` = aksen utama tema.** `src/index.css` mengalihkan `--color-indigo-50…950` ke `--theme-50…950`, jadi `bg-indigo-600`, `text-indigo-700`, `ring-indigo-500`, gradien `from-indigo-*` otomatis berganti warna saat tema diubah. Untuk komponen baru, utamakan `primary-*` (setara); jangan memakai `blue/violet/purple/fuchsia` sebagai aksen utama.
2. **Warna status tetap semantik** dan TIDAK ikut tema: `emerald` (sukses), `amber` (peringatan), `rose/red` (bahaya), `sky/blue` (info proses). Jangan dipakai sebagai aksen merek.
3. **DILARANG hex navy mentah** (`dark:bg-[#0f172a]`, `dark:bg-[#131d31]`, dst.) untuk latar mode gelap. Pakai `dark:bg-slate-900/800/950` (sudah dipetakan ke varian gelap pilihan user) atau variabel `var(--dm-canvas|surface|card|elevated|border)`. Hex lama yang tersisa dipetakan di `index.css`; jika menemukan hex navy baru, tambahkan ke daftar peta di sana.
4. **`bg-white` tanpa `dark:`** hanya boleh untuk area cetak, preview label/struk, dan lightbox foto. Selain itu wajib pasangan `dark:bg-slate-900`.
5. Kepadatan tabel & palet grafik: gunakan `<table>`/kelas standar agar `data-table-density` dan `--wms-chart-1..6` bekerja; tabel cetak diberi `no-density`.

---

## 2. Typography & Sizing Scale (Standar Ukuran)

Maintain strict typographic hierarchy so high-density warehouse data remains effortless to scan:

1. **Page / Module Header Title**:
   - `text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight`
2. **Detail Panel / Customer Header Title**:
   - `text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight`
3. **Card Title / Primary Entity Name**:
   - `text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white`
4. **Standard Body / Product Name / Input Text**:
   - `text-xs font-semibold text-slate-800 dark:text-slate-100`
5. **Subtitle / Secondary Info (Store Name, Date, Address)**:
   - `text-[11px] text-slate-500 dark:text-slate-400 leading-snug`
6. **Compact Table Metadata / Micro Labels**:
   - `text-[10px]` or `text-[9.5px] font-medium text-slate-500 dark:text-slate-400`
7. **Status Badges & Pills**:
   - Pill shape (Stage / Filter / Status): `px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-bold border`
   - Compact Tag (Table / Item Tag): `px-1.5 py-0.5 rounded-md text-[9.5px] font-bold border`
8. **Monospace Identifiers (MANDATORY)**:
   - Always apply `font-mono` to `no_pesanan`, `sku`, `no_resi`, `no_sj_dealpos`, `no_transaksi_pengirim`, `no_transaksi_customer`, `invoice_picking`, and phone numbers.

---

## 3. Component Dimensions & Alignment Rules (Standar Kerapian)

1. **Uniform Toolbar Control Height**:
   - Every control in a header or filter bar (search inputs, `<select>` dropdowns, filter toggle buttons, action buttons) MUST share consistent vertical sizing: `py-1.5 px-2.5 text-xs rounded-lg` (or `rounded-xl` for primary panels).
2. **No Dangling Separators (`·` or `•`)**:
   - NEVER hardcode a separator dot (`·`) next to an optional field that might be empty.
   - Either join non-empty values dynamically (`[order.no_pesanan, order.nama_pengirim, dateStr].filter(Boolean).join(' · ')`) or use a structured key-value grid (`grid grid-cols-12` or `flex items-center justify-between`).
3. **Maximum 3 Visual Nesting Levels**:
   - Avoid putting bordered boxes inside bordered boxes inside bordered boxes.
   - Limit to: **Level 1** (Main Panel/Card) $\rightarrow$ **Level 2** (Item/Section Container) $\rightarrow$ **Level 3** (Inline Badge/Button).
4. **Truncation & Line Clamping**:
   - Use `truncate` for single-line IDs, store names, and SKUs (always pair with `title={fullValue}` so hovering reveals the full text).
   - Use `line-clamp-1` or `line-clamp-2` for long addresses or product names in compact views.
5. **Consistent Icon Sizing**:
   - Inside micro badges (`text-[9.5px]` / `text-[10px]`): `w-2.5 h-2.5 shrink-0`
   - Inside standard buttons & inputs (`text-xs`): `w-3.5 h-3.5 shrink-0`
   - Inside section headers (`text-base` / `text-lg`): `w-5 h-5 shrink-0`

---

## 3B. Top Workspace Bar, Navigation Chrome, White Balance & Seasonal Ambient (`v4.12.0` → `v4.18.0`)

Bar atas desktop (`DesktopWorkspaceTabBar`) WAJIB mengikuti estetika *flat architectural chrome* ala Linear / Vercel / Stripe — tenang, tipis, mudah dipindai, dan bebas "sup kapsul" (*pill soup*):
1. **Satu Baris Ramping (`h-11` / `44px`)**: `bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border-b border-slate-200/85 dark:border-slate-800` dengan `--wms-shadow-topbar` halus (dilarang hex navy mentah).
2. **Tab Strip Rata-Bawah (Bukan Kapsul Berborder)**:
   - **Tab Aktif**: rata bawah dengan garis aksen `2px` (`after:h-[2px] after:bg-indigo-600 dark:after:bg-indigo-400`) + tint tipis (`bg-slate-50/70 dark:bg-slate-800/40`). **DILARANG** memakai kapsul solid `bg-indigo-600` atau titik hijau neon di dalam tab aktif.
   - **Tab Tidak Aktif**: ghost transparan (`text-slate-500 hover:bg-slate-100/60`), tombol tutup `×` muncul saat hover/focus (`opacity-0 group-hover:opacity-100`).
   - **Tambah Tab (`+`) Tanpa Counter Terbuka (`v4.18.0`)**: hapus teks `4/4` di samping `+` pada bar utama (pindahkan kuota `X/Y` ke dalam header dropdown `+` beserta info penggantian tab lama saat penuh).
3. **Utilitas Kanan Tenang & Ikon-Saja (`v4.18.0`)**:
   - Command Search bergaya input (`rounded-md h-7 bg-slate-100/80`) + pemisah vertikal halus `h-4 w-px bg-slate-200`.
   - Tombol cepat **1-klik Gelap/Terang** (`Sun`/`Moon`, `w-7 h-7 rounded-md` di Desktop & `w-9 h-9 rounded-full` di header Mobile) + tombol ikon **Tema/Tampilan** (`Palette`, `w-7 h-7 rounded-md`) agar tidak tenggelam di menu Pengaturan.
   - `NotificationHubButton variant="topbar"` (ikon lonceng ghost `w-8 h-7 rounded-md` + badge angka kecil di pojok atas, **bukan** pill merah muda lebar).
   - Tombol `AI` netral/ghost `h-7 rounded-md`, dan tombol **`Panel Samping`** saat idle wajib **ikon-saja** (`PanelRightOpen`, `w-7 h-7 rounded-md`, tanpa label teks panjang). Saat Split View aktif, tampilkan ikon `PanelRightClose` + nama halaman ringkas.
4. **White Balance Mode Terang (`Warm Neutral Paper`), Drop Shadow Tipis & Efek Musiman (`v4.18.0`)**:
   - **Warm Neutral Paper (`@media screen` di `src/index.css`)**: `html:not(.dark)` menggunakan kanvas `--bg-app: #f4f3ef`, permukaan kartu `--color-white: #fcfcfb`, border hangat `--color-slate-200: #e4e2da`, dan teks charcoal `--color-slate-900: #1f2023` agar tidak silau/terlalu kontras. **WAJIB** reset kembali ke `#ffffff` / `#000000` di `@media print` agar cetak thermal/A4/A6 tetap tajam.
   - **Elevasi Multi-Layer Halus**: gunakan token `--wms-shadow-topbar`, `--wms-shadow-sidebar` (`.wms-surface-sidebar`), `--wms-shadow-card`, dan `--wms-shadow-popover` (`@media screen` saja, `box-shadow: none` saat print).
   - **Efek Musiman (`SeasonalEffectLayer`)**: 0-byte egress pure CSS/SVG GPU ringan, `pointer-events-none`, otomatis mengikuti kalender (`Natal & Tahun Baru`, `Imlek`, `Ramadan & Lebaran`, `17 Agt`) atau pilihan manual (`Sakura` / `Mati`) di `AppearanceSettingsPanel`. Wajib menghormati `reducedMotion`, `prefers-reduced-motion`, `document.hidden` (auto-pause), dan `print:hidden`.
5. **Error Jaringan Ramah Bahasa Indonesia**:
   - Dilarang menampilkan error mentah browser (`NetworkError when attempting to fetch resource.`, `Failed to fetch`, `AbortError`) langsung ke toast pengguna; terjemahkan ke kalimat operasional Indonesia yang jelas dan gunakan `credentials: 'omit'` + `mode: 'cors'` + timeout + fallback `GET` saat memanggil endpoint Google Apps Script.

---

## 4. Role-Aware UI Hygiene (`Store` vs. `Admin/Warehouse` vs. `CS` vs. `User Lain`)

Gunakan helper terpusat di `src/services/permissions.ts` (`isSuperadmin`, `isStoreAccountSession`, `isCustomerServiceSession`, `canAccessPickingObstacles`) — **DILARANG** merender komponen internal gudang secara terbuka lalu mengandalkan penyembunyian data belaka.

| Fitur / Elemen UI | Admin / Warehouse / Gudang / Manager / Fulfillment | Customer Service (CS) | Akun Store / Outlet | User Lain Tidak Berkepentingan |
| :--- | :--- | :--- | :--- | :--- |
| **Banner & Modal `Hambatan Picking & Kroscek Stok` (`OnlinePickingObstaclesModal`) — Tab Marketplace** | ✅ Tampil | ✅ Tampil (`marketplace` only) | ❌ Dilarang + 0-egress | ❌ Dilarang + 0-egress |
| **Banner & Modal `Hambatan Picking & Kroscek Stok` — Manual Shipment** | ✅ Tampil | ❌ Dilarang + 0-egress | ❌ Dilarang + 0-egress | ❌ Dilarang + 0-egress |
| **Badge Picking Internal (`Short Pick`, `Menunggu Blok F`, `✓ Picked`) & Audit `picking_list`** | ✅ Tampil | ✅ Sesuai izin menu | ❌ Dilarang (`null`) | ❌ Dilarang + 0-egress |
| **Aksi Gudang/Admin (`Cetak Picking A4`, `Label A6`, `Input SJ DealPOS`, `Update Resi`, `Batalkan/Hapus`, `Tandai Resolve`)** | ✅ Tampil | ❌ Terbatas | ❌ Dilarang | ❌ Dilarang |
| **Subjudul Header Rekap (`RekapToolbar`)** | ✅ Alur Admin Gudang (`Picking A4 + Label A6`) | ❌ Subjudul non-admin | ✅ Subjudul Store (`SJ Struk, Kirim ke WH, WA Resi`) | ❌ Subjudul non-admin |
| **Aksi Store (`SJ Struk`, `Kirim ke WH`, `WA Resi`, `Ajukan Batal`) & Status Baca-Saja** | ✅ Tampil | — | ✅ Tampil (scope toko sendiri) | ❌ Dilarang |

1. **Strict Permission & Egress Guarding**:
   - Admin/Warehouse-only actions (`Batalkan Pesanan`, `Hapus Pesanan`, `Edit Pesanan`, `Tandai Sold`, `Tandai Terima`, `Input SJ DealPOS`, `Update Resi`, `Picking WA Grup`, `Cetak Picking A4`, `Label A6`, serta fitur `Hambatan Picking & Kroscek Stok`) **WAJIB** dijaga di UI **dan** di handler/fetch data (agar sesi Store/non-berwenang tidak menembak query `picking_list` maupun `#OUT` ke Supabase).
   - Untuk `Hambatan Picking & Kroscek Stok`, selalu pakai **`canAccessPickingObstacles(session, 'manual_shipment' | 'marketplace')`**:
     - `Store` dan role yang tidak berkepentingan (`Peminjaman/SPS`, `HR`, `QC/Repair`, `Packing-only`, `Scanner`, `Produk`) **tidak boleh** melihat banner, badge, maupun modal hambatan picking.
     - **Pengecualian eksplisit**: `Customer Service` (`isCustomerServiceSession`) hanya berhak melihat fitur ini di kanal **Marketplace** (`Shopee`, `TikTok`, `Website`, `WooCommerce`) karena CS ikut mengelola pesanan marketplace, sedangkan di `Manual Shipment` tetap tersembunyi.
   - Store users (`isStoreUser`) hanya melihat indikator status baca-saja (`Belum Terima WH`, `Sudah Terima`, `Menunggu Resi`, `Label OK`) dan aksi yang menjadi wewenang Store (`SJ Struk`, `Kirim` / `Tandai Dikirim Store`, `WA Resi`, `Ajukan Batal ke Admin`).
2. **FAQ Synchronization**:
   - Whenever buttons, badges, or workflows are added or renamed in order/shipment tabs, immediately synchronize `src/data/initialStoreFaq.ts` so miniature UI badges (`button_badges`) match the live UI and never instruct Store PICs to click Admin/Warehouse controls.

---

## 5. Toolbar & Button Hierarchy (Anti-Pelangi Tombol)

1. **Maximum ONE Primary Solid Action Button per Toolbar**:
   - In any header, toolbar, or filter row, there MUST only be **at most ONE** solid colored action button (e.g. `bg-indigo-600 text-white` or `bg-emerald-600 text-white` for the single most important action like `+ Tambah`, `Simpan`, or `Push Sheet`).
2. **Secondary & Utility Buttons MUST Be Neutral Outline/Ghost**:
   - All secondary actions (`Refresh`, `Export CSV`, `Buka Sheet`, `Filter`, `Lokasi & Print`, `Ada Stok`) MUST use neutral outline styling:
     `bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 shadow-2xs`
   - **HARD CONSTRAINT (NO RAINBOW BUTTONS)**: NEVER place multiple solid brightly colored buttons side-by-side (e.g., solid orange + solid blue + solid green + solid yellow in one bar). Solid colors are reserved strictly for status pills or critical primary triggers.
3. **Pills & State Filters (Anti-Persaingan Solid Primary)**:
   - Toggle/scope filters (e.g. `Semua Gedung`, `Semua Area`, `Ada Stok`, `Blok Ekspedisi`) MUST use neutral high-contrast active styling (`bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100`) or a subtle tint (`bg-indigo-50 text-indigo-700 border-indigo-200`) — **NEVER** solid `bg-indigo-600` stacked directly below/beside a solid `bg-indigo-600` primary action button (`Relokasi Rak`, `+ Tambah`), which breaks visual hierarchy and makes the header look heavy.
4. **HARD CONSTRAINT — Anti-Collision Header Flexbox Law (Pelajaran Bug Nyata `RackCapacityDashboard.tsx` & `ReturBarangTab.tsx`, Audit Global `v2.75.2`)**:
   - **DILARANG KERAS** memasang `shrink-0` pada container grup tombol (`<div className="flex flex-wrap items-center gap-2 shrink-0">` maupun `flex items-center gap-2 shrink-0`) yang duduk sejajar (`flex-row` / `sm:flex-row` / `md:flex-row` / `lg:flex-row` / `xl:flex-row`) dengan blok judul `min-w-0` — **terutama** bila parent memakai `flex-col sm:flex-row justify-between` **tanpa `flex-wrap`**!
   - **Mengapa Fatal**: Di CSS Flexbox, `sm:flex-row` tanpa `flex-wrap` ditambah `shrink-0` pada grup tombol memaksa container tombol mempertahankan lebar `max-content` satu barisnya (`~400–950px`). Akibatnya pada layar laptop sedang (`768px–1280px`) atau zoom-in (`110%–150%`), blok judul di kiri tergepeng menjadi kolom vertikal `~75px` (1 kata per baris seperti `Rekap / Tiket / Retur / Barang` atau `KAPASITAS / WAREHOUSE / (TOTAL)`), tombol menabrak teks KPI, dan sisi kanan terpotong keluar kartu.
   - **Audit Menyeluruh (`v2.75.2`)**: Pola ini telah diaudit dan diberantas secara menyeluruh di **14 komponen WMS** (`ReturBarangTab`, `RekapToolbar`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `IGLiveTab`, `PerbaikanView`, `TrelloView`, `BalancingAnalyticsView`, `PickingTasksView`, `PresensiView`, `OnlineProcessBatchModal`, `LocationRelocationModal`, & `PutawayWorkspaceModal`) selain `RackCapacityDashboard`. Setiap header baru **WAJIB** mengikuti pola di bawah.
   - **Pola Wajib Header Kartu & Halaman**:
     ```tsx
     <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
       {/* Judul/KPI wajib punya lantai lebar minimum agar tidak pernah gepeng 1 kata per baris */}
       <div className="flex items-center gap-3 min-w-[240px] flex-1">...</div>

       {/* Grup aksi: TANPA shrink-0, tinggi seragam h-9, maks 3-4 tombol tampil + overflow Lainnya */}
       <div className="flex flex-wrap items-center gap-1.5 min-w-0">...</div>
     </div>
     ```
   - **Batas Maksimal Tombol Terlihat di Header (`<= 4` Kontrol)**: Jika sebuah header memiliki lebih dari **3–4 tombol aksi**, pindahkan aksi utilitas/sekunder (seperti `Rekomendasi Pindah`, `Rekomendasi Stock Take`, `Setup Kapasitas`, `Export CSV`, `Lokasi & Print`) ke **1 tombol `Lainnya` (`⋯`)** berbasis portal **`<ResponsiveMenuPopover>`**, dan letakkan indikator pasif (`Auto-sync HH:mm`) secara ringkas di baris subjudul agar toolbar tetap ramping di semua ukuran layar (`768px`–`2560px`) maupun zoom `67%`–`150%`.

---

## 5B. Unified Capsule Tab Bar Standard (`MobileExpandingTabs` — WAJIB Desktop & Mobile)

Seluruh navigasi tab halaman utama, sub-halaman, mode switcher, dan segmen filter lintas-modul **WAJIB** menggunakan gaya **Tab Kapsul (`rounded-full`)** berbasis komponen terpusat **`src/components/common/MobileExpandingTabs.tsx`** (seperti acuan `Scan Packing | Serah Terima Kurir` pada `PackingView.tsx`):

1. **Anatomi Visual Baku**:
   - **Track Kapsul**: `wms-liquid-glass-track rounded-full p-1` (surface netral lembut berbingkai tipis, `overflow-x-auto no-scrollbar` untuk swipe 1 baris di HP).
   - **Active Pill**: `wms-liquid-glass-pill rounded-full` — kontras tinggi (`bg-slate-900` teks putih di Light Mode, pearl terang teks gelap di Dark Mode) dengan animasi geser compositor-only (`180ms cubic-bezier`) + drag-to-scrub.
   - **Inactive Tab**: Teks netral terbaca (`text-slate-600 dark:text-slate-300/85 hover:text-slate-950 dark:hover:text-white`) + ikon `w-4 h-4` sejajar di kiri label.
2. **Aturan Mobile (`< 640px`) vs Desktop (`>= 640px`)**:
   - **2–4 Tab**: Pakai `expandOnMobile={false}` (seluruh label tetap terbaca rapi dengan `shortLabel` ringkas di HP, tanpa terpotong 2 baris).
   - **≥ 5 Tab**: Boleh pakai `expandOnMobile={false}` dengan horizontal swipe (`overflow-x-auto no-scrollbar`) atau `expandOnMobile={true}` bila label panjang, namun **DILARANG** memakai `grid-cols-2` / `flex-wrap` menumpuk 2 baris di HP.
   - **Sub-filter / Chip Status Inline** (mis. Filter Role atau Status di dalam toolbar): Wajib memakai track kapsul `rounded-full p-1 bg-slate-100/90 dark:bg-slate-800/80 border` + tombol aktif `bg-slate-900 dark:bg-white text-white dark:text-slate-950 rounded-full` agar senada dengan Tab Kapsul utama.
3. **DILARANG (Legacy Tab Patterns)**:
   - **DILARANG** membuat tab baru bergaya underline (`border-b-2`), tab kotak (`rounded-lg` / `rounded-xl` di dalam kotak abu-abu), atau tombol tab berwarna-warni solid pelangi di halaman/sub-halaman utama.
   - **Batas Penggunaan `MobileExpandingTabs`**: `MobileExpandingTabs` khusus untuk **navigasi tab halaman, sub-halaman, dan modal**. Untuk pilihan segmen 2–3 opsi **di dalam form/field** (mis. `Kirim via Ekspedisi | Drop ke Store`), wajib menggunakan `<FormSegmentedControl>` sesuai **§8B** (jangan pakai kapsul putih solid `dark:bg-white` di dalam kartu form).

---

## 6. Global Layout Container & Zoom In/Out Elasticity

1. **Fluid Workspace Width (`w-full max-w-full`) & Anti-Dead-Zone**:
   - Workspace operasional padat (tabel pesanan, inventory, kapasitas rak, roster shift, denah 2D/3D) menggunakan kontainer elastis penuh `w-full max-w-full min-w-0` agar saat pengguna melakukan Zoom Out (`67%`–`90%`) atau membuka di monitor lebar (`1920px+`), tidak muncul dead-zone kosong di kiri/kanan. Untuk halaman form/dokumen tunggal, gunakan `max-w-[1600px] mx-auto` secukupnya.
   - **No Ultra-Narrow Isolations**: Jangan mengisolasi dashboard desktop penuh ke dalam kotak sempit `max-w-4xl` kecuali memang dokumen/form tunggal.
2. **Fluid Elasticity Under Browser Zoom**:
   - **Zoom In (`110%`–`150%`)**: Header & toolbar wajib memakai `flex-wrap` tanpa `shrink-0` pada grup tombol (hanya tombol individual yang memakai `whitespace-nowrap`), filter sekunder dapat dilipat, dan wrapper tabel terisolasi (`w-full overflow-x-auto`) agar tidak pernah terjadi tumpang-tindih teks atau terpotong ke kanan.
   - **Zoom Out (`67%`–`90%`)**: Grid kartu wajib menambahkan breakpoints kolom bertingkat (`2xl:` / `min-[2000px]:`) agar ruang ekstra dimanfaatkan merata.

---

## 7. Table Proportions & Dead Space Elimination (`table-fixed`)

1. **Mandatory Column Width Proportions**:
   - Large data tables on desktop (`lg:`) MUST use `lg:table-fixed w-full` with explicit proportional width classes (`w-[5%]`, `w-[15%]`, `w-[25%]`, `w-[10%]`) on `<th className="...">` headers.
   - Never allow a random middle column to absorb 80% of the screen width creating an unsightly visual void.
2. **Text Scanning Line-Length Guard**:
   - High-density data cells (SKU, Product, Operator, Lokasi) must have maximum column constraints with `truncate` or `line-clamp-1` to maintain visual rhythmic balance across columns.
3. **HARD CONSTRAINT — Zero Inter-Column Bleed & Button Clipping (`table-fixed`)**:
   - Because CSS `table-layout: fixed` defaults `<td>` to `overflow: visible`, EVERY `lg:table-fixed` table MUST include `[&_th]:overflow-hidden [&_td]:overflow-hidden` and verify that all column widths sum to **exact `100%`**.
   - **NEVER** hardcode fixed pixel widths like `max-w-[95px]` inside percentage-width cells (they bleed across borders whenever the column shrinks below that pixel value). ALWAYS use container-relative clamping: `inline-flex max-w-full min-w-0 items-center gap-1` on the badge/button wrapper and `truncate min-w-0` on the inner text span (with `title` tooltip).
   - Reserve at least `w-[9%]–w-[9.5%]` for `Aksi` columns (with `min-w-[980px]` table width so 1280px laptops with open sidebars never crop the rightmost `Aksi` column) and `flex-1 min-w-0` + `w-7 h-7 shrink-0` for multi-button rows.

---

## 8. Form Grid Baseline Alignment Law (Anti-Berantakan di Form Multi-Kolom)

Setiap form grid multi-kolom (`grid-cols-1 md:grid-cols-3`, `sm:grid-cols-2`, dll.) yang berisi label + input WAJIB mematuhi aturan kesejajaran baseline berikut:
1. **Container Grid Wajib `items-end`**: agar baris kotak input (`<input>`, `<select>`) selalu sejajar di satu garis horizontal meskipun salah satu kolom memiliki tombol bantu di sebelah kanan label (mis. `Saya Sendiri`, `Hari Ini / Besok / +3 Hr`).
2. **Header Label Seragam 1 Baris (`h-5` / `min-h-[24px]`)**:
   - Bungkus header label setiap kolom dalam container `h-5 mb-1.5 flex items-center justify-between gap-2` (atau `min-h-[24px]` bila ada tombol preset).
   - **DILARANG** meletakkan catatan panjang di dalam baris label hingga memaksa label membungkus 2–3 baris dan mendorong input turun tidak rata (pindahkan catatan opsional ke `placeholder` atau `title`).
   - Seluruh chip/tombol preset (`Hari Ini`, `Besok`, `+3 Hr`, `Saya Sendiri`) WAJIB memakai `whitespace-nowrap shrink-0` agar teks tombol tidak pernah patah menjadi 2 baris.
3. **Tinggi Input & Ikon Konsisten**:
   - Seluruh `<input>` & `<select>` dalam satu grid WAJIB memakai tinggi seragam (`h-10` atau `h-9`).
   - Ikon di dalam wrapper `relative` WAJIB memakai `top-1/2 -translate-y-1/2 pointer-events-none` (DILARANG memakai `top-2` / `top-3` statis).

---

## 8B. In-Form Segmented Control, Read-Only Field & Clean Placeholder Standard (`v4.27.3`)

Standar ini mencegah bentrok bentuk sudut (*pill* vs *kotak*), blok putih menyilaukan di Dark Mode, dead space grid form, dan placeholder gaya HTML lama di seluruh modul WMS (diaudit via `UI-009` di `tools/wms_ui_audit.cjs`):

1. **In-Form Segmented Control (`src/components/common/FormSegmentedControl.tsx`)**:
   - Pilihan segmen 2–3 opsi di dalam form/modal/panel field **WAJIB** menggunakan `<FormSegmentedControl>` (`rounded-lg`, item `rounded-md`, tinggi `h-9` atau `h-10` sejajar dengan `<input>` / `<ResponsiveSelect>` sebelahnya).
   - **Dark Mode Adem & Ikut Tema**: item aktif memakai `bg-white text-slate-900 border-slate-200/90` di Light Mode dan **`dark:bg-slate-800 dark:text-slate-50 dark:border-slate-600/80`** di Dark Mode dengan ikon aksen tema (`text-indigo-600 dark:text-indigo-400`). **DILARANG** menaruh `MobileExpandingTabs` (`fullWidth`, kapsul `rounded-full` + `dark:bg-white` solid) di dalam `<form>` agar fokus mata tetap pada tombol aksi utama.
2. **Field Read-Only Otomatis (`Otomatis` / Sistem)**:
   - ID atau kode yang dibuat otomatis oleh sistem (mis. `Order ID Manual Shipment`) **DILARANG** disamarkan seperti kotak input aktif penuh.
   - Tampilkan sebagai strip read-only lembut (`border border-dashed border-slate-300/90 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900/60`), beri chip ringkas `Otomatis` di kanan label, sediakan tombol salin 1-klik (`<Copy />`) jika bernilai operasional, dan seimbangkan grid agar tidak menyisakan ruang kosong (*dead space*).
3. **Tombol `Muat Ulang` Kontekstual**:
   - **DILARANG** menaruh tombol `Sync` ambigu di pojok label induk (mis. di atas `Metode Penyerahan`).
   - Tempelkan tombol refresh tepat di baris label field yang daftarnya di-refresh (mis. di samping `Jasa Kirim / Ekspedisi *`) dengan label bahasa Indonesia jelas **`Muat Ulang`**.
4. **Placeholder Bersih Tanpa Strip Ganda (`UI-009`)**:
   - **DILARANG** memakai format HTML lama `-- Pilih ... --` pada `<option>` maupun prop `placeholder`. Gunakan bahasa natural ringkas (`Pilih jasa kirim / ekspedisi`, `Pilih store pengirim`).
   - Pada `<ResponsiveSelect>`, opsi kosong (`!selectedOption`) otomatis dirender redup (`text-slate-400 dark:text-slate-500 font-normal`) sehingga langsung terbedakan dari nilai yang sudah dipilih.

---

## 9. Global Floating Widget / FAB Safe-Zone Registry (Anti-Tabrakan Overlay)

Setiap elemen melayang (`position: fixed`) WAJIB menghormati peta zona aman berikut agar tidak pernah bertumpuk:

| Zona Layar | Pemilik Eksklusif | Aturan Elemen Lain |
|---|---|---|
| **Pojok Kanan Bawah Desktop (`lg:bottom-5 lg:right-5`) & Mobile (`bottom-[84px] right-3`)** | **`LiveChatFloatingWidget`** (Bubble `"Pesan Baru"`) & `ToastContainer` (`top-14`) | **DILARANG** menaruh FAB modul lain (seperti `Order Picking`, tombol `+`, dll.) di kanan bawah (`lg:right-5..lg:right-64` / mobile `bottom-36` tanpa jarak aman). |
| **Bottom-Center Desktop (`lg:bottom-5 lg:left-1/2 lg:-translate-x-1/2 lg:right-auto`)** | FAB Aksi Halaman Aktif (mis. `Order Picking`) | Aman dari Sidebar kiri maupun Bubble Chat kanan bawah selebar ~320px. |
| **Mobile di Atas Dock & Bubble Chat (`bottom-[144px] right-3 sm:right-5`)** | FAB Aksi Halaman Aktif di `< 1024px` | Memberi jarak aman di atas `MobileLiquidBottomDock` + Bubble Chat `bottom-[84px]`. |

---

## 10. Bulk List Management Standard (Daftar Editable & Import CSV)

Setiap tabel/daftar yang mendukung tambah manual atau import CSV/Excel (mis. `Display LIVE`, keranjang item, daftar target) WAJIB menyediakan:
1. **Checkbox `Pilih Semua` & Pilih Baris** untuk seluruh role yang berhak mengedit daftar tersebut.
2. **Contextual Batch Bar** saat ada item terpilih (minimal `Hapus Terpilih (N)` + `Batal Pilih` + aksi kontekstual lain jika relevan).
3. **Tombol `Kosongkan`** (dengan `window.confirm`) di header daftar/menu `⋯` agar pengguna bisa mengosongkan daftar dalam 1 klik tanpa harus menghapus ratusan baris satu per satu.

---

## 11. Mandatory Pre-Deploy UI & Performance Audit SOP

Sebelum setiap commit/rilis komponen UI yang baru dibuat atau dimodifikasi, agen coding **WAJIB** menjalankan kedua pemeriksaan otomatis berikut dan memastikan **`highOrCriticalCount === 0`**:
```bash
node tools/wms_ui_audit.cjs scan --target <file-atau-folder> --limit 30
node tools/wms_perf_audit.cjs scan --target <file-atau-folder> --limit 30 --output <scratch.json>
```
Temuan `UI-001`..`UI-008` kategori `HIGH`/`CRITICAL` wajib diperbaiki sebelum rilis.

---

## 12. Native Mobile View Architecture Law (Anti-Mobile-Slop — Pelajaran Insiden `SOP & Alur Kerja`)

Setiap modul atau fitur baru yang dibuat oleh agen coding **WAJIB** dirancang terpisah untuk **Desktop (`>= 640px`, web-based padat)** dan **Mobile (`< 640px`, rasa aplikasi seluler native)**. Dilarang mengandalkan `flex-wrap` dari toolbar desktop ke mobile.

### 7 Aturan Wajib Mobile View (`< 640px`)

1. **DILARANG Raw Native `<select>` pada Kontrol Utama / Label Panjang / Filter Multi-Kolom (`UI-006`)**:
   - Raw `<select>` di Android Chrome & iOS Safari membuka dialog radio hitam fullscreen raksasa yang jelek, tidak bisa dicari, dan memotong trigger menjadi `SOP-I...`.
   - **WAJIB** gunakan **`src/components/common/ResponsiveSelect.tsx`** untuk seluruh pemilihan modul, filter kategori/PIC/status, tipe/urutan, dan dropdown di dalam modal/drawer/Bottom Sheet (otomatis berubah menjadi **Slide-Up Bottom Sheet** di `< 640px` lengkap dengan grab handle, pencarian, kode `font-mono`, grup, & checkmark aktif; dan popover portaled di Desktop).
2. **DILARANG Menduplikasi Judul Halaman Top Bar di Mobile**:
   - Top bar sticky aplikasi di mobile sudah menampilkan nama menu aktif (mis. `SOP & Alur Kerja`). Jangan merender ulang ikon besar + judul `h1` + badge + subjudul 3 baris di bawahnya pada `< 640px`.
   - Ganti dengan **1 baris status ringkas** (`hidden sm:flex` untuk blok judul desktop, `flex sm:hidden` untuk ringkasan metadata 1 baris + tombol aksi utama + menu `⋯`).
3. **Batas Maksimal 2 Baris Kontrol di Atas Fold Mobile (`UI-007`)**:
   - Seluruh area header + kontrol modul + tab tampilan + filter di mobile maksimal memakan **~15–18% tinggi layar** (dilarang menumpuk 4–6 baris tombol `flex-wrap` acak seperti `Expand | Simulasi | Cetak | ...` + `SOP-I...` + `Map | Sparkle | Tabs` + `Search` + `PIC`).
   - Pola baku:
     - **Baris 1**: metadata ringkas 1 baris + maks 1 tombol primary (`Simpan`/`Cetak`) + 1 tombol **`⋯`** (`ResponsiveMenuPopover` menampung `Simulasi`, `Layar Penuh`, `Peta`, `Panduan`, `Export`, `Sinkron`, dll.).
     - **Baris 2**: selector utama full-width (`<ResponsiveSelect>`) bila modul memiliki switcher dokumen/proyek.
     - **Baris 3**: `<MobileExpandingTabs>` + tombol ikon `Search` & `Filter` (`<ResponsiveSelect compactTrigger>` atau trigger Bottom Sheet `Filter (N)`).
4. **DILARANG Tembok Filter `grid-cols-2` di Mobile**:
   - Jika sebuah modul memiliki `>= 3` filter (mis. `DispatchedInventoryTab`, `InternalRequestTab`), sembunyikan grid inline di mobile (`hidden md:grid`) dan tampilkan **1 tombol `Filter (N)`** yang membuka Slide-Up Bottom Sheet berisi `<ResponsiveSelect>` / chip.
5. **Target Sentuh & Safe-Area Bottom Clearance**:
   - Tombol ikon/tab/picker di mobile wajib `h-9`–`h-10` (target sentuh nyaman `36–44px+`).
   - Kontainer scroll utama di mobile wajib memberi padding bawah cukup agar kartu terakhir tidak tertutup `MobileLiquidBottomDock` maupun `LiveChatFloatingWidget` (`pb-[calc(140px+env(safe-area-inset-bottom))] lg:pb-3`).
   - Di dalam kanvas/peta yang punya tombol zoom melayang, letakkan kontrol zoom di **`left-3 sm:left-auto sm:right-3`** pada mobile agar tidak bertabrakan dengan bubble Live Chat di kanan bawah.
6. **Zero Horizontal Overflow pada Tabel & Dokumen (`UI-008`)**:
   - Setiap `<table>` yang punya kolom tetap lebar (`w-40`–`w-64`) wajib dibungkus `overflow-x-auto` dan mengecilkan lebar kolom di mobile (mis. `w-28 sm:w-44 print:w-44`), atau menyediakan tampilan `Kartu` sebagai default mobile.
   - Grid blok tanda tangan/multi-kolom dokumen wajib responsif (`grid-cols-1 sm:grid-cols-3 print:grid-cols-3`).
7. **Verifikasi Wajib Sebelum Commit**:
   - Jalankan `node tools/wms_ui_audit.cjs scan --target <path>` dan pastikan **`highOrCriticalCount === 0`** (termasuk `UI-006` mobile `<select>`).
