---
name: wms-responsive-desktop-mobile
description: Responsive frontend engineering standard for WMS Inventory across Desktop (wide screens, multi-pane, keyboard/scanner) and Mobile/HP Seluler (touch targets, collapsible filters, portrait handheld UX). Activate whenever building or modifying layouts, modals, toolbars, forms, or views.
---

# WMS Desktop & Mobile (HP / Seluler) Responsive Design Standard

The WMS Inventory application is used simultaneously by **Admin Gudang on Desktop monitors** (`1366px`–`1920px+`) and **Warehouse Pickers / Store Staff on Mobile phones (HP Seluler)** (`360px`–`430px` portrait). Every view, modal, toolbar, and form MUST be engineered for both form factors without compromise.

---

## 1. Breakpoint Architecture

Use Tailwind CSS responsive prefixes consistently across all components:
- **Base (`< 640px` — HP / Seluler Portrait)**: Single-column stacks (`grid-cols-1`), compact padding (`p-3`), wrapped toolbars (`flex-wrap`), touch-friendly buttons.
- **`sm:` (`>= 640px` — Large Phone / Small Tablet)**: 2-column form grids (`sm:grid-cols-2`), inline filter rows (`sm:flex-row`), visible button text labels (`hidden sm:inline`).
- **`md:` (`>= 768px` — Tablet)**: 2-to-3 column card grids (`md:grid-cols-2`), expanded metadata columns.
- **`lg:` (`>= 1024px` — Desktop Standard)**: Split-pane Master-Detail (`lg:grid-cols-12`), fixed-proportion tables (`lg:table-fixed`), sticky detail panels (`lg:sticky lg:top-3`), 3-column card grids (`lg:grid-cols-3`).
- **`xl:` (`>= 1280px` — Widescreen Desktop)**: 4-column card grids (`xl:grid-cols-4`), side-by-side internal sub-columns inside detail panels (`xl:grid-cols-12`).

---

## 2. Mobile (HP / Seluler) Ergonomics & Rules

1. **Zero Unintended Horizontal Page Scroll**:
   - Never allow a child element to push the mobile viewport wider than `100vw`.
   - Always add `min-w-0` to flex/grid children that contain long strings (`truncate` or `break-all` for long Order IDs, resi numbers, and URLs).
   - For wide data tables (`viewMode === 'table'`), wrap the `<table>` inside `<div className="w-full overflow-x-auto">` so horizontal scrolling is strictly isolated to the table container.
2. **Touch Target Sizing**:
   - Interactive buttons, checkboxes, and stage pills on mobile must be easy to tap without mis-clicks (`py-1.5 px-2.5` minimum for pills, `w-4 h-4` or padded `<label>` for checkboxes).
   - Keep destructive actions (`Hapus`, `Batalkan Pesanan`) visually separated from primary actions (`Kirim`, `Simpan`, `SJ Struk`).
3. **Collapsible Filter Toolbars (Hemat Ruang Layar HP)**:
   - On mobile, never stack 8 dropdown filters permanently open at the top of the screen (which pushes data below the fold).
   - Keep only the **Search Input**, **Sort Selector**, and **Filter Toggle Button** (with active filter count badge) visible on the main row, and render secondary filter dropdowns inside a collapsible `{isFilterExpanded && (...)}` grid (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2`).
4. **Responsive Modals & Bottom-Safe Footers**:
   - Modal overlays: `fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4`.
   - Modal container: `w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-2xl`.
   - Always make the modal body `flex-1 overflow-y-auto p-4 sm:p-5` while keeping the modal header and footer `shrink-0` so the **Simpan / Konfirmasi** button is never hidden off-screen on small phone displays.
5. **Responsive Action Labels**:
   - For secondary utility buttons in top headers (e.g., `Refresh`, `Muat Ulang Penuh`, `Export CSV`), use `<span className="hidden sm:inline">Label Lengkap</span>` paired with an icon or short label `<span className="sm:hidden">Ringkas</span>` so the header bar stays clean on 360px screens.

---

## 3. Desktop Ergonomics & High-Density Productivity

1. **Master-Detail Split Workspace (`lg:grid-cols-12`)**:
   - On desktop (`lg:`), Master-Detail views place the scrollable Master List on the left (`lg:col-span-5 xl:col-span-4 max-h-[calc(100vh-270px)] overflow-y-auto`) and the sticky Detail & Action Workspace on the right (`lg:col-span-7 xl:col-span-8 lg:sticky lg:top-3`).
   - On mobile (`< 1024px`), the Master-Detail layout stacks vertically (`grid-cols-1`) so mobile users can tap an order card and scroll smoothly to its detail workspace.
2. **Hover & Tooltip Affordances**:
   - Always provide descriptive `title="..."` attributes on truncated text, icon buttons, and sortable table headers (`ArrowUpDown`) for instant desktop mouse-over clarity.
3. **Hardware Barcode Scanner Compatibility**:
   - Ensure scan inputs (`PhysicalScanInput`) handle rapid keyboard-wedge barcode input and `Enter` key submission cleanly without triggering unintended form resets.

---

## 4. Mobile Tab & Sub-Navigation Standard (Horizontal Swipe vs Vertical Stacking)

1. **Mandatory Horizontal Scrolling for Mobile Tabs**:
   - NEVER let top sub-navigation tabs wrap and stack into 3 or 4 vertical blocks on mobile (`flex-wrap`). Stacking tabs vertically robs 30–40% of the mobile viewport before the user can see any data.
   - **Correct Pattern**:
     ```tsx
     <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth py-1 px-1 -mx-1 sm:mx-0 sm:flex-wrap">
       {/* Tab buttons with shrink-0 whitespace-nowrap */}
     </div>
     ```
   - Each tab button MUST include `shrink-0 whitespace-nowrap text-xs font-bold`.
2. **Floating Action Button (FAB) Safe Zone**:
   - When a fixed FAB (such as the mobile hamburger drawer trigger or scan button) is present in the bottom-right corner, the page wrapper MUST include bottom padding: `pb-20 sm:pb-6` so the FAB never covers the last card or table row.

---

## 5. Metric Card Grid & Text Clamping on Mobile

1. **Balanced Grid Columns**:
   - For 4 or 5 KPI metric cards:
     - On mobile (`< 640px`): Use `grid grid-cols-2 gap-2` with full-width top summary or `flex overflow-x-auto no-scrollbar gap-2.5 pb-1 snap-x`.
     - When using `grid-cols-2` with 5 cards, either make the primary card span 2 columns (`col-span-2`) or use a clean horizontal slider so there is never an awkward single orphan card.
     - On tablet/desktop (`sm:` / `lg:`): `sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3`.
2. **Zero Incomplete Text Truncation**:
   - Never use `truncate` on explanatory multi-word labels inside narrow cards (where width is under 180px) to prevent words from becoming `maksimu_` or `rak m...`.
   - Instead, use:
     - Extremely concise micro copy: `Over kapasitas`, `Batas maks`, `Tersedia`, OR
     - Multi-line clamping: `line-clamp-2 leading-tight text-[10px]`.

---

## 6. Browser Zoom In / Out Elasticity Standard (67% to 150%)

1. **Fluid Zoom Out & Widescreen Elasticity (67% – 90% or Widescreen 1920px+)**:
   - DILARANG membatasi kontainer workspace utama dengan `max-w-7xl` (1280px) atau `max-w-[1600px]` kaku yang menciptakan area kosong (dead zones / pillarboxing) raksasa di tepi kiri dan kanan saat pengguna melakukan Zoom Out atau membuka di monitor lebar.
   - Gunakan kontainer elastis penuh: `<div className="w-full max-w-full px-2 sm:px-4 lg:px-6 space-y-4">` sehingga saat pengguna Zoom Out (karena ingin melihat lebih banyak data di layar), konten tabel, kalender roster shift 31 hari, dan kartu rak visual dapat memanfaatkan seluruh lebar layar secara produktif.
   - Terapkan penambahan kolom bertingkat pada grid (dynamic column scaling): misal `grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 2xl:grid-cols-12 min-[2200px]:grid-cols-14` agar kartu mengisi layar secara merata tanpa batas ruang kosong buatan.
2. **Zoom In Protection (110% – 150%) & Anti-Collision Header Flexbox**:
   - Toolbars MUST allow wrapping (`flex-wrap min-w-0`) and **NEVER** put `shrink-0` on a `flex-wrap` button group sitting beside a `min-w-0` title (`flex-row` / `xl:flex-row`) — doing so traps the button group at single-line `max-content` width, crushes the title into vertical 1-word lines, causes buttons to overlap text, and clips trailing buttons off-screen!
   - Always give header title/KPI blocks `min-w-[240px] flex-1`, keep the wrapping action group `flex flex-wrap items-center gap-1.5 min-w-0` (no `shrink-0` on the container; `whitespace-nowrap` on individual buttons only), and collapse >3–4 actions into a `<ResponsiveMenuPopover>` `Lainnya ⋯` menu.
   - For tables, the table wrapper `<div className="w-full overflow-x-auto">` absorbs the horizontal zoom without breaking the parent card or header.

---

## 7. Desktop Multitasking Isolation & Mobile Operational Protection (HARD CONSTRAINT)

1. **Strict Desktop-Only Multitasking (`>= 1024px` / `lg:`)**:
   - Workspace Multi-Tab Bar, Keep-Alive multi-view instances, and Slide-Over Companion Drawers (e.g., opening `Produksi` alongside `Trello UP`) MUST be strictly isolated to Desktop (`isDesktopViewport` / `window.innerWidth >= 1024` and CSS `hidden lg:flex`).
   - On Mobile / HP Seluler (`< 1024px`), NEVER keep inactive page views mounted in the DOM/memory (`display: none`). Mobile MUST render strictly the single `activePage` to protect phone RAM, battery, camera barcode scanner stability, and vertical screen space.
2. **Memory Cap on Desktop (Max 4 Keep-Alive Tabs)**:
   - Even on Desktop, cap simultaneous Keep-Alive mounted pages to a maximum of **4 tabs** (using LRU eviction when a 5th tab is opened, unless closed manually by the user) to guarantee zero browser lag.
3. **New Page Registration Standard**:
   - Any new page or module added to `App.tsx` MUST be registered inside the centralized `renderPageContent(pageId)` helper and `PAGE_META_MAP` so it works seamlessly in single-page mode on Mobile and Multi-Tab / Slide-Over Drawer mode on Desktop.

---

## 8. Viewport-Safe Overflow Menus, Mobile Filter Bottom Sheets & Anti-Clipping Standards (HARD CONSTRAINT)

1. **DILARANG RAW `absolute right-0 w-56/w-60` PADA TOOLBAR YANG MEMBUNGKUS (`flex-wrap`)**:
   - **Root Cause Bug**: Pada toolbar dengan `flex-wrap`, baris tombol aksi di Desktop (`>= 640px`) berada di sisi kanan sehingga `absolute right-0` aman terbuka ke kiri. Namun di HP Seluler (`< 640px`), baris aksi turun ke baris ke-2 di sisi **KIRI** layar (`x ~ 16px`), sehingga `absolute right-0 w-60` **terpotong keluar dari tepi kiri layar HP** (teks terpotong seperti `ah Resi`, `DealPOS Massal`).
   - **Standar Wajib (`src/components/common/ResponsiveMenuPopover.tsx`)**:
     - Semua menu utilitas (`⋯` / `MoreHorizontal`), dropdown aksi sekunder, atau pemilih tampilan/sortir (seperti di `InventoryView`, `RackCapacityDashboard`, `RekapToolbar`, `OnlineSortPopoverButton`, `ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `IGLiveTab`, `JneRekapView`, `AgendaView`) **WAJIB** menggunakan komponen portal `<ResponsiveMenuPopover>` dan dilarang menjejalkan >4 tombol aksi + dropdown di satu baris non-wrapping (`flex` tanpa `flex-wrap` atau `flex-wrap shrink-0`) yang dapat menggepengkan judul, menabrak teks KPI, atau memotong tombol keluar batas kartu pada zoom 100%–150%.
     - **Mobile (`< 640px`)**: Otomatis merender **Native Slide-Up Bottom Sheet** (`rounded-t-3xl`, drag handle, judul + tombol tutup, target sentuh `min-h-[46px]`, `pb-[calc(1rem+env(safe-area-inset-bottom))]`) melalui `createPortal(..., document.body)` — 100% kebal terpotong layar dan tidak terpengaruh `overflow-hidden`/`overflow-x-clip` parent.
     - **Desktop (`>= 640px`)**: Mengukur `triggerRef.current.getBoundingClientRect()` via `useLayoutEffect`, membatasi posisi horizontal (`clamp`) minimal `12px` dari tepi kiri & kanan viewport, serta auto-flip ke atas jika ruang bawah tidak mencukupi.
     - **Anti-Konflik Click-Outside**: Saat memigrasikan menu ke `<ResponsiveMenuPopover>`, hapus listener `document.addEventListener('mousedown', ...)` lama pada container parent agar klik tombol di dalam portal tidak dianggap klik di luar.
2. **Penyeimbangan Baris Aksi Mobile & Banner Notifikasi Header Ringkas (`w-full sm:w-auto justify-between sm:justify-end`)**:
   - Di mobile (`< 640px`), jangan biarkan tombol aksi utama & switcher `[Tabel | Kartu]` mengumpul di kiri dan menyisakan ruang kosong di kanan. Gunakan `w-full sm:w-auto flex items-center justify-between sm:justify-end gap-1.5` agar tombol aksi di kiri dan switcher tampilan `[Tabel | Kartu]` menempel rapi di tepi kanan.
   - Sembunyikan subjudul instruksional panjang 2–3 baris atau petunjuk shortcut keyboard (`Ctrl+V`) pada mobile (`hidden sm:flex` / `hidden sm:block`) agar daftar pesanan langsung tampil di atas lipatan layar (*above the fold*).
   - **Banner Peringatan/Hambatan di Header Wajib 1-Baris Ringkas**: Banner operasional di atas tab/tabel (seperti `PickingObstaclesCompactBar`) wajib tampil sebagai strip ringkas 1 baris (`py-1.5`) secara default — **DILARANG** membentangkan daftar multi-baris item langsung di header yang mendorong tabel utama ke bawah; rincian ditaruh di modal atau toggle `Rincian` yang tertutup default.
3. **Filter Sekunder Mobile Wajib Slide-Up Bottom Sheet**:
   - Modul dengan lebih dari 4 dropdown filter (seperti `RekapToolbar` Manual Shipment) WAJIB merender panel filter inline khusus Desktop (`hidden sm:block`) dan **Slide-Up Bottom Sheet** khusus Mobile (`sm:hidden fixed inset-0`, portal ke `document.body`) lengkap dengan tombol sticky `Reset` & `Tampilkan N Pesanan`.
4. **Unified Frosted Capsule Tabs & Floating Mobile Bottom Dock (`v2.54.0`)**:
   - **Floating Mobile Bottom Dock (`src/components/common/MobileLiquidBottomDock.tsx` dipakai `Sidebar.tsx`, `< 1024px`)**:
     - Kiri: Kapsul frosted ringan (`wms-liquid-glass-bar`, `rounded-full`, `h-[52px]`, `blur(10px)`) berisi 4 tab cepat + **Compositor-Only Sliding Pill (`wms-liquid-glass-lens`)** yang mendukung klik maupun geser jempol (*drag-to-scrub*); tab aktif menampilkan `[Ikon] Label` (`text-[11px] leading-none font-bold truncate max-w-[78px]`) agar tidak pernah berdesakan bahkan ketika pengguna memilih font `JetBrains Mono` atau skala font `large`.
     - Kanan: **Detached Circular Orb (`w-[52px] h-[52px] rounded-full wms-liquid-glass-orb`)** untuk pemicu **Semua Menu (App Launcher)** lengkap dengan badge angka/dot di sudut kanan atas.
     - Tinggi total dock melayang (`52px + ~10px` jarak bawah + `env(safe-area-inset-bottom)`) menjaga batas ketat `<= 15%` sticky cap; halaman fullscreen seperti `live_chat` wajib menyisakan `pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-0`.
   - **Unified Module Tab Bar (`src/components/common/MobileExpandingTabs.tsx`)**:
     - **WAJIB** dipakai seragam untuk semua tab navigasi tingkat modul (`PesananSayaView`, `PusatResolusiView`, `InventoryView`, `JneRekapView`, `PenerimaanProduksiView`, `PengirimanView`, `PenerimaanBarangView`, `PeminjamanView`, `DistribusiStoreTab`, `AgendaView`, `PerbaikanView`, `HrRekapView`, `PresensiView`, `LemburCutiView`). Dilarang membuat bar tab kotak/pelangi custom baru di tiap modul.
     - Gunakan `expandOnMobile={true}` untuk 4+ tab dan `expandOnMobile={false}` untuk 2–3 tab pendek agar label tetap terbaca utuh.
     - **Mobile Tab Typography & Badge Anti-Overlap**: Wajib `text-[11px] sm:text-[12.5px] leading-none font-bold`, label mobile dibatasi `truncate max-w-[126px]`, dan badge tab non-aktif di mobile diletakkan inline di dalam batas tombol (**DILARANG** `absolute -top-1.5 -right-2` di dalam container `overflow-x-auto` karena pasti terpotong tepi atas!).
     - Pastikan `shortLabel` setiap item Bottom Dock maksimal 1 kata ringkas (`<= 9` karakter, mis. `'Loading'` bukan `'Loading Dock'`).

---

## 9. Zero Bottom-Bar Collision & Lightweight 60fps Motion Guardrails (HARD CONSTRAINT — `v2.54.0`)

1. **DILARANG MENUMPUK BAR TETAP KE-2 DI BAWAH LAYAR MOBILE (`< 1024px`)**:
   - **Pelajaran Bug Nyata (`RackCapacityMobileView.tsx` & `QcPengerjaanWorkspace.tsx`)**: Karena `MobileLiquidBottomDock` sudah menempati `fixed bottom-0 z-40` (tinggi ~`68px–74px + env(safe-area-inset-bottom)`) pada layar `< 1024px`, modul **DILARANG KERAS** menambahkan bar navigasi / bar aksi permanen lain di `fixed bottom-0` atau `fixed bottom-[64px]` karena akan bertabrakan atau tertutup langsung oleh Bottom Dock!
   - **Aksi cepat permanen** (seperti `Relokasi`, `Putaway`, `Saran Rak`, `Pilih Rak` di `RackCapacityMobileView.tsx`) **WAJIB** diletakkan inline di dalam kartu header/hero atas atau melalui overflow sheet — BUKAN `fixed bottom`.
   - **Bar aksi kondisional sementara** (hanya muncul saat user mencentang item / memiliki draft belum tersimpan, mis. `Multi-Select` di `RackCapacityMobileView`, `DistribusiStoreTab`, `MutasiLogView`, `PengirimanStoreTab`, `RosterShiftView`, atau action bar `QcPengerjaanWorkspace`) **WAJIB** menggunakan posisi aman:
     `fixed bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-5 z-[45]`
     sehingga selalu melayang bersih di atas Bottom Dock tanpa bentrok sentuhan maupun menutupi navigasi utama.
2. **Anggaran Animasi Ringan 60fps (Anti-Lag Mobile Chrome/Safari)**:
   - **DILARANG** memanggil *forced synchronous reflow* (`void el.offsetWidth`) di `useEffect` setiap klik tab.
   - **DILARANG** me-remount komponen ikon (`<Icon key={motionTick} />`) atau menjalankan animasi 3D `perspective(...) rotateY(...)` / `backdrop-filter: blur(22px) saturate(180%)` berat pada setiap klik tab.
   - **DILARANG** memberi `transform: translate3d(0, 12px, 0)` pada `.wms-page-enter` yang membungkus seluruh pohon DOM halaman besar (gunakan fade `opacity` murni `<= 120ms ease-out`).
   - Transisi sliding pill tab & bottom dock wajib compositor-only (`transform` + `width`, `<= 180ms cubic-bezier(0.2, 0.9, 0.3, 1)`) dengan `backdrop-filter <= blur(10px)` dan `ResizeObserver` hanya pada container track (bukan setiap tombol individu).
