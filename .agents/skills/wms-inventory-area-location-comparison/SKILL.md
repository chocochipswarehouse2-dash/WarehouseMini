---
name: wms-inventory-area-location-comparison
description: Architecture, invariants, precedence rules, dynamic DealPOS comparison engine, Rack Capacity integration, and zero-egress contracts for customizable Inventory Areas, Prefixes/Rack Zones, Specific Locations, and DealPOS Stock Comparison Groups. Mandatory read before modifying getAreaFromLokasi, picking priorities, InventoryView, InventoryAreaLocationSetupTab, inventoryModel, RackCapacityDashboard, or rackCapacityService.
---

# WMS Dynamic Inventory Area, Prefix, Location & DealPOS Comparison Setup

**WAJIB DIBACA & DIPATUHI** oleh setiap agent coding sebelum memodifikasi:
- `src/services/supabase.ts` (`getAreaFromLokasi`, `getPickingPriority`, `isPickingEligibleForPengecekan`, `registerDynamicAreaAndLocationRules`, `getRegisteredAreaRule`)
- `src/services/rackCapacityService.ts` (`RackCapacityConfig` v11, `CustomAreaDefinition`, `DealposComparisonGroup`, `RackLocationOverride`, `fetchRackCapacityConfig`, `persistRackCapacityConfig`, `computeAllRackSlots`)
- `src/components/inventory/InventoryAreaLocationSetupTab.tsx` (halaman **Setup Area & Lokasi** di Page **Inventory**)
- `src/components/inventory/inventoryModel.ts` (`CatalogBase.allDealposChannels`, `discoverAvailableDealposChannels`, `evaluateDealposGroupQty`, `composeAreaRows`, `InventoryComparisonBlock`, `filterAreaRows`)
- `src/components/inventory/InventoryList.tsx` (`AreaBadge`, blok komparasi dinamis Desktop/Mobile Table/Card)
- `src/components/inventory/RackCapacityDashboard.tsx` (integrasi area kustom kapasitas terbatas & tanpa batas)
- `src/utils/locationFilterUtils.ts` (`buildDynamicLocationBlockOptions`, `matchesBlockId`, `compileLocationFilter`)
- `src/components/InventoryView.tsx` (tab `Setup Area & Lokasi`, chip area & blok lokasi dinamis)

---

## 1. Single Source of Truth & Boot-Time Global Sync

1. **Penyimpanan Tunggal (`wms_system_docs`)**:
   - Seluruh pengaturan kustom Area, Prefix/Zona Rak, Lokasi Spesifik (`overrides`), Gudang/Ruko, dan Kelompok Komparasi DealPOS disimpan dalam satu dokumen:
     - Tabel: `wms_system_docs`
     - `section_id`: `'rack_capacity_config_v1'`
     - Schema version: **`version: 11`** (`RackCapacityConfig` di `src/services/rackCapacityService.ts`)
   - Field kunci tambahan pada v11:
     - `customAreas: CustomAreaDefinition[]` — definisi area bawaan maupun buatan user (`id`, `name`, `color`, `pickingPriority: 1|2|3|4|6`, `eligibleForPengecekanSJ`, `isUnlimitedCapacity`, `description`, `isBuiltIn`).
     - `zones: RackZoneConfig[]` — pola prefix/rentang nomor/lokasi statis (`prefix`, `startNum`, `endNum`, `staticLocations`, `area`, `maxCapacity`, `warehouseId`, `enabled`).
     - `overrides: RackLocationOverride[]` — pemetaan lokasi eksak (mis. `VIP01`, `MEJA-QC`, `RAK-NEW-1`) yang otomatis dikenali sistem dan dapat diberi `warehouseId`, `area`, & `maxCapacity` khusus.
     - `dealposComparisonGroups: DealposComparisonGroup[]` — kelompok komparasi fleksibel antara satu/lebih **Area Fisik WMS** (`wmsAreas`) dengan satu/lebih **Channel Stok DealPOS** (`dealposChannels` + `fallbackChannels`), termasuk badge warna, label kolom, dan status aktif/nonaktif.
2. **Registrasi Otomatis di Boot (`0` Byte Saat Cold Start + Watermark Gate ~150B)**:
   - Saat modul `rackCapacityService.ts` dimuat, `loadLocalRackCapacityConfig()` langsung memanggil `syncDynamicRulesFromConfig(cfg)` secara sinkron agar `getAreaFromLokasi()`, `getPickingPriority()`, dan `isPickingEligibleForPengecekan()` langsung mengenal aturan kustom dari `localStorage` (`wms_rack_capacity_config_v1`) bahkan sebelum jaringan selesai.
   - `App.tsx` (startup `useEffect`) memanggil `fetchRackCapacityConfig(false)` (Watermark Gate `updated_at` ~150B, SWR 60s, in-flight dedup) untuk menyinkronkan perubahan setup dari admin lain ke seluruh modul secara global (Inventory, Kapasitas Rak, Scanner, Picking, Stock Opname, Pengecekan SJ, Distribusi).
3. **Live Event Bus (`wms_rack_capacity_config_updated`)**:
   - Setiap kali user menyimpan perubahan di `InventoryAreaLocationSetupTab` atau `RackCapacitySetupModal`, `persistRackCapacityConfig()` langsung:
     1. Menyimpan ke `wms_system_docs` (`rack_capacity_config_v1`),
     2. Memperbarui cache lokal & watermark `wms_rack_capacity_updated_at_v1` memakai timestamp server aktual,
     3. Memanggil `syncDynamicRulesFromConfig(savedConfig)`,
     4. Men-dispatch `window.dispatchEvent(new CustomEvent('wms_rack_capacity_config_updated', { detail: savedConfig }))`.
   - `InventoryView` dan `RackCapacityDashboard` wajib mendengarkan event ini agar perubahan Area, Prefix, Lokasi Spesifik, Kapasitas, dan Komparasi DealPOS langsung tercermin tanpa reload halaman.

---

## 2. Urutan Prioritas Pengenalan Lokasi (`getAreaFromLokasi` — ANTI-ANOMALI)

DILARANG mengubah urutan prioritas ini tanpa audit regresi penuh:

1. **Step 0 — Validasi Token Kotor**: Lokasi kosong, `-`, `NONE`, `WAREHOUSE`, atau string gabungan (`A001, A002`, `A001 / B001`) selalu mengembalikan `'Anomali'`.
2. **Step 0A — Lokasi Spesifik Eksak (`dynamicLocationOverrideMap`)**: Kecocokan persis (uppercase trimmed) dari `overrides` **selalu menang pertama**. Cocok untuk mendaftarkan lokasi non-standar atau mengecualikan 1 lokasi tertentu dari aturan prefix bawaan agar **tidak pernah dianggap `Anomali`**.
3. **Step 0B — Prefix / Zona Kustom (`isCustomOverride: true`)**: Zona aktif yang dibuat user (prefix non-bawaan, lokasi statis khusus, atau prefix bawaan yang area/rentang nomornya sengaja dialihkan oleh user) dievaluasi **sebelum** regex bawaan, dengan memeriksa daftar `staticLocations` maupun batas `startNum..endNum` secara ketat.
4. **Step 1–6 — Aturan Bawaan WMS**:
   - Priority 1: Warehouse (`A/B/C/D/E001–100`), Aksesoris (`BELT`, `CARD`, `GIFT`, `BOX`, dll.), Transit (`X...`, `TRANSIT`).
   - Priority 2: Koli (`R/V/Z` atau `R0/V0/Z0...`).
   - Priority 3: Blok F (`SHOPEE`, `TIKTOK`, `STUDIO`, `IGLIVE`).
   - Priority 4: OnProgress (`NEW001–999`, `BIS001–999`, kapasitas tak terbatas).
   - DO NOT PICK (6): Perbaikan (`CC...`, `PMK...`, `DF...`, `SORTIR`).
5. **Step 6B — Fallback Open-Range Zona Dinamis**: Jika nomor rak melampaui rentang awal zona dinamis yang aktif (mis. prefix baru tanpa batas ketat), tetap dipetakan ke area zona terkait.
6. **Step 7 — Anomali**: Hanya lokasi yang benar-benar tidak cocok di seluruh aturan di atas yang ditandai `'Anomali'`.

### Pengaruh `CustomAreaDefinition` ke Picking, Pengecekan SJ, Kapasitas & UI:
- `getPickingPriority(area)`: Membaca `getRegisteredAreaRule(area)?.pickingPriority` terlebih dahulu (`1` tertinggi -> `4` OnProgress -> `6` **DO NOT PICK**).
- `isPickingEligibleForPengecekan(area)`: Membaca `getRegisteredAreaRule(area)?.eligibleForPengecekanSJ` terlebih dahulu. Area kustom dengan `pickingPriority === 6` (DO NOT PICK) otomatis tidak pernah masuk saran picking.
- `computeAllRackSlots()` & `RackCapacityDashboard`:
  - Lokasi `overrides` memakai `ov.warehouseId` (jika diatur) sehingga otomatis masuk ke gedung/ruko yang dipilih user.
  - **Step 5 Inheritance (`matchedZone`)**: Lokasi berstok fisik yang berada di luar rentang nomor awal zona (`CC011–CC022` di luar `CC 1–10`, `BELT002`/`BOX`/`CARD` di Aksesoris, dll.) **WAJIB** mencocokkan terlebih dahulu ke `config.zones` (`zoneId` -> longest `prefix` -> single-zone `area`) agar mewarisi `warehouseId` (gedung pilihan user) dan `zoneName` resmi — DILARANG langsung jatuh ke `getDefaultWarehouseIdForZone` (`Warehouse 1`) atau membentuk kartu zona duplikat.
  - Area kustom berkapasitas terbatas (`isUnlimitedCapacity !== true`) otomatis masuk dalam hitungan **Kapasitas Warehouse (Total)** dan tab `Semua` di `RackCapacityDashboard` (melalui `isRakSlot`).
  - Area kustom berkapasitas tak terbatas (`isUnlimitedCapacity === true`, seperti `OnProgress` atau area virtual baru) otomatis ditandai `isUnlimitedCapacity: true` sehingga tidak merusak persentase utilisasi rak fisik.
- `AreaBadge` (`InventoryList.tsx`) & filter Area (`InventoryView.tsx`): Warna badge dan chip filter Area dibuat dinamis dari `customAreas` + area aktif di stok fisik.
- `buildDynamicLocationBlockOptions(zones)` (`locationFilterUtils.ts`): Prefix kustom yang ditambahkan user otomatis muncul sebagai chip filter cepat di kolom lokasi `InventoryView` (Desktop & Bottom Sheet Mobile).

---

## 3. Mesin Komparasi Stok DealPOS Dinamis (`inventoryModel.ts`)

1. **Penangkapan Seluruh Channel DealPOS (`CatalogBase.allDealposChannels`)**:
   - Saat membangun `CatalogBase`, sistem menyimpan seluruh pasangan `channelName -> qty` numerik dari `dealpos_channels` (termasuk `MAP`, `LIVE`, `STUDIO`, `PERMAK`, `DEFECT`, `ALL_AREA_COLS`, serta kolom toko/gudang DealPOS tambahan apa pun yang ada di CSV master).
   - `discoverAvailableDealposChannels(catalog)` memindai seluruh nama channel DealPOS yang tersedia langsung dari memori katalog (**0 byte egress**), lalu menampilkannya sebagai chip pilihan siap klik di tab **Komparasi DealPOS**.
2. **Evaluasi Grup (`evaluateDealposGroupQty`, `assignedElsewhere`)**:
   - Menjumlahkan semua channel yang dipilih di `group.dealposChannels`.
   - Jika hasilnya `0` dan tidak ada key primer yang ditemukan, namun `group.fallbackChannels` memiliki nilai, otomatis memakai fallback **KECUALI** channel fallback tersebut sudah secara eksplisit ditetapkan ke kelompok komparasi lain (`assignedElsewhereByGroup`, **anti-double-count saat split `Warehouse 1 ↔ MAP` vs `Warehouse 2 ↔ WH`**).
   - Fallback legacy `base.dpTotal` hanya dijalankan bila katalog benar-benar tidak memiliki breakdown `allDealposChannels`.
3. **Blok Komparasi Multi-Grup (`composeAreaRows` & `InventoryComparisonBlock`)**:
   - Setiap grup aktif di `dealposComparisonGroups` memetakan 1 atau beberapa `wmsAreas` (contoh bawaan: `Warehouse + Koli + Aksesoris + Transit + OnProgress ↔ MAP`, `Blok F ↔ LIVE + STUDIO`, `Perbaikan ↔ PERMAK + DEFECT`).
   - User bebas menambah grup baru (mis. `Gudang Bazar ↔ BAZAR`), memecah grup (mis. `Koli` dikomparasi terpisah), atau menggabungkan beberapa channel DealPOS sekaligus.
   - **Sel `DP` Bersih (`InventoryList.tsx`, `v2.92.14`)**: tampilkan angka `block.dp` saja di tabel Desktop tanpa caption channel terpotong; rincian channel lengkap tetap tersedia lewat tooltip `title` saat hover.
   - **Blok DealPOS Minus WAJIB Tampil (`v4.19.4`)**: `composeAreaRows` **WAJIB** memancarkan blok komparasi untuk setiap nilai DealPOS bukan nol (`groupDps[gi] !== 0`, termasuk minus seperti `MAP = -2`, `WH = -1`, `QC = -1`) dan mengevaluasi `isSkuActive` per blok non-nol agar blok berlawanan tanda (mis. `MAP = -1` + `WH = +1` yang berjumlah `0`) tidak saling meniadakan menjadi `active = false`. Filter `DP_ONLY` mencocokkan `r.dp !== 0 && r.qty <= 0`, sedangkan **`STOK_MINUS` tetap khusus anomali rak fisik minus** (DP minus difilter lewat filter kolom `DP < 0` agar tidak membanjiri `STOK_MINUS` dengan 800+ baris `QC = -1`). Angka `DP < 0` ditandai badge/teks rose di Desktop, Mobile Tabel, & Kartu.
   - **Invarian Nol Stok Tersembunyi (`comp_unassigned`)**: Area fisik WMS yang memiliki stok > 0 namun belum dimasukkan ke grup komparasi mana pun **WAJIB** tetap dirender dalam blok `comp_unassigned` (`DP = 0`) agar stok fisik tidak pernah hilang dari tabel Inventory.
   - Ekspor CSV Ringkasan (`buildAreaInventoryCsv`) menyertakan kolom `KELOMPOK_KOMPARASI` yang mengikuti setup user.

---

## 4. Antarmuka Pengguna & Guardrail UI/UX (`InventoryAreaLocationSetupTab.tsx`)

- **Lokasi Akses**: Halaman **`Inventory`** -> Tab **`Setup Area & Lokasi`** (juga tersedia pintasan di menu `Lainnya ⋯` bagi akun berwenang: Admin / Superadmin / Warehouse / Manager / Fulfillment; akun Store tidak dapat mengubah setup).
- **4 Sub-Tab Terstruktur** (`MobileExpandingTabs` `variant="pill"`):
  1. **Area & Prioritas**: Tambah/edit/hapus Area kustom, warna badge, prioritas picking (`P1`–`P4` atau `DO NOT PICK`), kelayakan Pengecekan SJ, & mode kapasitas tak terbatas.
  2. **Prefix & Zona Rak**: Tambah/edit/hapus prefix/rentang nomor atau daftar lokasi statis, kapasitas default per rak, area target, & penempatan Gedung/Ruko.
  3. **Lokasi Spesifik**: Daftar pemetaan lokasi eksak (`overrides`) + **Detektor Otomatis Lokasi `Anomali` Aktif (0 Byte Egress)** dari stok berjalan dengan tombol **1-klik `Daftarkan`** agar anomali bisa langsung ditetapkan ke area & gedung resmi.
  4. **Komparasi DealPOS**: Tambah/edit/hapus/reset kelompok komparasi `Area WMS ↔ Channel DealPOS` dengan pemilih chip otomatis dari katalog + **Pratinjau Langsung 0-Egress** menggunakan SKU nyata dari Inventory.
- **Live Tester 0-Egress**: Input uji cepat di header setup untuk langsung mengetes kode lokasi apa pun (`B005`, `VIP01`, `NEW001`, dll.) dan melihat hasil **Area**, **Prioritas Picking**, **Pengecekan SJ**, **Grup Komparasi DealPOS**, dan **Gedung** sebelum disimpan.
- **Anti-Slop & Anti-Collision**: Header `flex-wrap` tanpa `shrink-0` pada grup aksi, konfirmasi Reset inline tanpa `window.confirm`, maks 1 tombol solid primary (`Simpan Perubahan`), dan copy bahasa Indonesia operasional yang bersih.

---

## 5. Kontrak Zero-Tolerance Egress

- **Fetch Konfigurasi**: `fetchRackCapacityConfig(false)` WAJIB selalu melalui **Watermark Gate `updated_at` (~150B)** + **SWR 60 detik** + **in-flight deduplication** (`inflightRackConfigPromise`). Jangan pernah memanggil fetch full payload `rack_capacity_config_v1` di dalam loop atau `useEffect` tanpa gate.
- **Simulator, Detektor Anomali, & Discovery Channel DealPOS**: 100% berjalan di memori dari `productCatalog` dan `stockRows` yang sudah dimuat (**0 byte egress Supabase**).
- **Simpan Perubahan**:
  - `InventoryAreaLocationSetupTab.tsx`: Penambahan/edit/hapus **Area kustom**, **Prefix & Zona Rak**, dan **Lokasi Spesifik (Overrides)** **WAJIB** memanggil `commitConfigChange` -> `persistRackCapacityConfig` ke `wms_system_docs` (`rack_capacity_config_v1`) **secara langsung (auto-persist)** agar perubahan tidak pernah hilang saat user berpindah tab (`InventoryView` meng-unmount tab yang tidak aktif).
  - **Khusus Sub-Tab `Komparasi DealPOS` (`v2.92.13`)**: seluruh 6 handler (`handleAddComparisonGroup`, `updateComparisonGroup`, `handleToggleAreaInComp`, `handleToggleChannelInComp`, `handleMoveCompGroup`, `handleDeleteCompGroup`) **WAJIB** menggunakan **`previewLocalRackCapacityConfig`** (0ms sync lokal ke `InventoryView`, **0 byte egress**, tidak menimpa server watermark) + **`scheduleComparisonAutoSave` debounce `800ms`** (1 Supabase write per burst klik chip) + **flush-on-unmount** saat tab ditutup/pindah. `handleToggleChannelInComp` juga otomatis membersihkan konflik `fallbackChannels` lintas grup.
  - `RackCapacityDashboard.tsx` (Setup Modal): Penambahan Gedung/Ruko (`handleAddBuilding`) & Zona (`handleAddCustomZone`) juga wajib langsung mem-persist ke Supabase (`persistRackCapacityConfig`) dan menampilkan error eksplisit bila gagal.
- **Tampilan Area Dinamis Berbasis Setup & Anti-Duplikasi UI (`RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`)**:
  - **DILARANG** melakukan *hardcode* label Area di kartu segmen (`Rak Utama (A–E)`, `Penyimpanan Koli`, dll.). Kartu Area **WAJIB** dibentuk secara dinamis dari `summaryStats.areas` yang bersumber langsung dari `config.customAreas` + zona aktif di gedung yang dipilih (termasuk nama Area kustom seperti `Warehouse 2` dengan ringkasan prefix nyata mis. `F, G · 48 lok`, serta warna badge/bar dari konfigurasi).
  - Filter `filteredSlots` untuk nama area resmi (`Warehouse`, `Warehouse 2`, `Blok F`, dst.) wajib mencocokkan `(s.area || '').trim().toUpperCase()` secara persis agar tidak mencampur lokasi area lain.
  - **Aturan Anti-Tampilan Ganda (Anti-Duplication)**:
    1. Jika gedung aktif hanya memiliki **<= 1 Area** (contoh `Head Office` yang hanya memiliki Area `Blok F`), **strip kartu Area disembunyikan** karena KPI Hero di atas sudah menampilkan ringkasan lengkap Area tersebut.
    2. Jika seluruh zona pada tampilan aktif hanya memiliki **1 rak per zona** (`!summaryStats.zones.some((z) => z.rackCount > 1)`, contoh `Head Office` dengan `SHOPEE`, `TIKTOK`, `IGLIVE`, `STUDIO` masing-masing `1/1 rak`), panel `Ringkasan Zona Rak` otomatis disembunyikan agar tidak menggandakan kartu rak yang sudah tampil langsung di grid di bawahnya.
- **Konsistensi Matematika Filter Gedung di `RackCapacityDashboard.tsx`**:
  - `summaryStats` **WAJIB** menggunakan formula total yang seragam antara `Semua Gedung` (`ALL`) dan per-gedung (semua segmen `rak + koli + blokF + onProgress` dijumlahkan identik, sehingga `Semua Gedung === Gudang 1 + Gudang 2 + Gudang 3`).
  - `filteredSlots` dan `summaryStats` **WAJIB** memakai predikat eksklusi `Anomali` yang seragam (`Semua Lokasi` badge count === `N rak tampil` di seluruh tab gedung), dan daftar `zones` di `Ringkasan Zona Rak` wajib konsisten memakai `z.rackCount > 0`.
  - Saat sebuah gedung spesifik belum memiliki zona kapasitas (mis. `Gudang 3 (WH NEW)` hanya punya denah 3D `warehouse_3d_layout_wh_new`), tampilkan CTA langsung `+ Tambah Zona Rak ke <Nama Gedung>` yang membuka modal Setup tab `ADD_ZONE` terarah ke gedung tersebut.

---

## 6. Rekomendasi Replenish Rak Kosong / Longgar Terpilih (`TargetedReplenishModal.tsx`)

- **Predikat Target (`isReplenishTargetSlot`)**: Hanya mengizinkan rak penyimpanan fisik berkapasitas terbatas (`!isUnlimitedCapacity && maxCapacity > 0`) dan mengecualikan area sumber (`Kolian`, `Transit`) serta area non-picking (`Blok F`, `Perbaikan`, `Anomali`, `OnProgress`).
- **Mesin Prioritas 0-Byte Egress (`generateTargetedRackReplenishPlan`)**:
  - Menghitung kebutuhan langsung di memori (`0` byte egress Supabase) dari `allSlots` + `catalogMap` (lookup Master Produk ketat — dilarang menebak size dari SKU) sambil menghormati `reservedSourceQtyMap` (`${loc}__${sku}`), `reservedDestQtyMap`, serta `existingMoves` agar stok Koli tidak terhitung ganda.
  - Memprioritaskan produk yang stoknya di seluruh rak picking utama **kosong (`0 pcs`)** terlebih dahulu lalu **stok tipis (`<= triggerThreshold`)**, mengelompokkan serian ukuran dari model yang sama (`normalizeBaseProductNameForGrouping`) agar masuk ke rak yang sama, serta mematuhi plafon aman rak tujuan (`safeOccupancyPercent`).
- **Validasi Live Hanya Saat Eksekusi Putaway (`TargetedReplenishModal`)**:
  - Seluruh pratinjau, pengubahan filter (`Kosong (0)`, `≤ 3/5/10`, `Batas Ambil per SKU`, `Plafon %`, `Koli Saja`/`Koli + Transit`, `Sesuai Kategori`/`Semua Kategori`), dan penyuntingan jumlah berjalan 100% di memori (`0` egress).
  - Query live (`fetchLivePutawaySourceStock`) HANYA dijalankan satu kali saat user menekan **`Mulai Tugas Putaway`** untuk memastikan `source_buckets` akurat sebelum memanggil `createPutawayTask`.
  - Di `RackCapacityDashboard` & `RackCapacityMobileView`: tersedia dari tombol **`Pilih Kosong`** + **`Isi dari Koli`** di bar multi-select maupun tombol **`Replenish dari Koli`** pada panel detail rak satuan.

---

## 7. Visualisasi `Tampak Rak`, Susunan Unit (3/4 Sekat + Koli Atas), Koli Semantik Hibrid & Tipe Wadah `Koli / Box` (`v2.83.0`)
- **Penamaan Koli Hibrid (Opsi C)**:
  - Zona lama tetap memakai prefix klasik (`R`, `V`, `Z`), sedangkan Koli yang menempel langsung di atas rak utama (`A–F`, `G`, dst.) mendukung pola semantik **`K[A-Z]\d+`** (contoh: `KF001`, `KG001`, `KA001`, dikenali otomatis oleh `isSemanticKoliCode` di `rackCapacityService.ts` dan Step 4 `Kolian` pada `getAreaFromLokasi` di `src/services/supabase.ts`).
  - Semua helper Koli (`isPutawayEligibleSource`, `getKoliToAbcdRefillSummary`, `generateConsolidatedKoliRefillMoves`, `isReplenishSourceLocation`) wajib memperlakukan `K[A-Z]\d+` secara setara dengan `R/V/Z`.
- **Skema `RackUnitConfig` (`rack_capacity_config_v1` v12) & Invarian Susunan Rak**:
  - Setiap unit rak memiliki `levelsPerUnit = 4` susun vertikal berurutan **dari atas ke bawah** (nomor paling kecil di paling atas: mis. `A001` atas -> `A002` -> `A003` -> `A004` bawah), serta `columnsPerUnit: 3 | 4` sekat/kolom mendatar (`R001–R004` / `KF001–KF004` tepat di atasnya).
  - Tab **`Susunan Rak & Koli`** di Setup Kapasitas menyediakan generator 0-egress **`Auto-Susun Unit & Koli`** (`buildAutoRackUnitsForZone`) plus penyuntingan jumlah sekat (`3` vs `4`) dan daftar Koli atas per unit.
  - Koli atas yang dipetakan otomatis diregistrasikan ke daftar slot di `computeAllRackSlots` (Step 3B) jika belum tercantum di rentang zona agar muncul di baris atas unit `Tampak Rak` dan kalkulasi kapasitas.
- **Tipe Wadah Penyimpanan (`StorageContainerType: 'RACK' | 'KOLI_BOX'`)**:
  - Dapat dipilih per zona di `InventoryAreaLocationSetupTab.tsx` dan `RackCapacityDashboard.tsx`.
  - Zona `Perbaikan` (`CC`, `PMK`, `DF`, `SORTIR`), `Kolian`, dan `Transit` default menggunakan **`KOLI_BOX`** (`resolveZoneStorageType`), sehingga di `RackVisualElevationView.tsx` (`KoliBoxFillSvg`) dan panel detail rak ditampilkan sebagai wadah kardus/koli fisik (`Koli CC001`, `Koli DF024`) bukan rak besi bertingkat.
- **Prioritas Replenish dari Koli di Atas Rak Target**:
  - `buildRackToOverheadKoliMap(config)` memetakan setiap slot rak dalam sebuah `RackUnitConfig` ke himpunan `overheadKoliCodes` unit tersebut dan diteruskan via prop `overheadKoliByTargetRack` ke `TargetedReplenishModal`.
  - `generateTargetedRackReplenishPlan` mengurutkan sumber stok yang berada tepat di Koli atas rak tujuan (`isOverheadOfTarget = true`) di urutan teratas (berbadge **`Koli Atas Rak`** dan prefix alasan `Koli di atas rak · `).

---

## 8. Matriks Prioritas Picking Multi-Gedung, Tabel Inventory Per-Lokasi ATP & Staging (`ONLINE`/`OFFLINE`, Schema v13 — `v2.84.0`)

- **Area `Staging` (`ONLINE`, `OFFLINE`)**:
  - `getAreaFromLokasi` memetakan token eksak `ONLINE` dan `OFFLINE` ke Area **`Staging`**.
  - **WAJIB DO NOT PICK (`pickingPriority = 6`, `eligibleForPengecekanSJ = false`, `isUnlimitedCapacity = true`)** dan dieksklusi permanen di `getPickingPriority`, `isWarehouseLocation`, `isPickingEligibleForPengecekan`, & `sortLocationsByChannelStrategy` agar tidak pernah memicu loop picking.
  - Termasuk dalam grup komparasi **`comp_commercial` (`Siap Jual / MAP`)** agar total `Fisik WMS` tetap seimbang dengan DealPOS (`Selisih = 0`) selama barang berada di meja packing (`ONLINE`) atau meja cek SJ (`OFFLINE`).
- **Strategi Picking Multi-Gedung & Jalur (`pickingStrategies` di `RackCapacityConfig` v13)**:
  - Sub-tab **`Prioritas Picking`** di `InventoryAreaLocationSetupTab.tsx` mengatur urutan Gedung + `Tarik Store` + `Alternatif Perbaikan (Wajib QC)` per jalur (`online`, `sj_store`, `peminjaman`, `manual_retur`), `includeOnProgressAsP1` (`OnProgress` ikut Prioritas 1 di masing-masing gedung), `splitPickingByBuilding` (`buildingBuckets` di `pickingZoneAndAuditService.ts`), `splitBlokF`, `rackSortOrder` (`RACK_ASC` default natural alphanumeric `A001 → E100` / `F001 → G100`), `pickingChannelPriorityOrder`, `reservationTtlHours` (default `24h`), dan master kill-switch `enableAutoStagingTransfer`.
  - Resolusi gedung memakai `resolveWarehouseIdForLocation(lokasi, config)` di `rackCapacityService.ts`; pengurutan & simulasi memakai `src/utils/pickingAllocationEngine.ts` (0 byte egress).
- **ATP & Staging Lifecycle (`src/services/stockReservationService.ts`)**:
  - `fetchActiveBinReservations`: SWR 30s + TTL cutoff + `releaseBinReservationLock` (1-klik **`Lepas SKU Ini`**) + `releaseFullSjReservationLock` (1-klik **`Lepas 1 SJ`** penuh di popover `Dipesan` `InventoryList.tsx`).
  - **Sinkronisasi Cetak Ulang Picking A4 (`fetchLockedPickingLocationsForSjs`, `ReprintLocationMode = 'locked' | 'regenerate'`)**: SEMUA modul pencetak SJ Picking A4 (`DistribusiPickingModal`, Marketplace `OnlineReprintBatchModal`/`resolveOnlineReprintPickingBlocks`, `ManualReprintBatchModal`/`ManualShipmentTab`, `IgLiveReprintBatchModal`/`IgLiveTab`) **WAJIB** secara default mencetak lokasi terkunci dari `picking_list` agar cocok 100% dengan `Dipesan`, atau melakukan regenerasi `PENDING` via `createPickingSuratJalanSupabase` (mempertahankan `invoice_picking` QR `#OUT`, dengan pengecualian kunci milik `noSj` sendiri pada `resolveLocationsWithLevel1ReservationFallback` anti-self-collision).
  - `triggerAutoStagingInForPicking` (dipicu dari `completePickingSuratJalanSupabase` di `supabase.ts`): otomatis `#IN` ke `ONLINE` (Online/Manual/Alter/Retur) atau `OFFLINE` (SJ Store/Distribusi); Peminjaman (`PJM`/`SPS`) tetap simpel menunggu scan `#IN` manual di lokasi tujuan.
  - `triggerIdempotentStagingExit`: otomatis `#OUT` dari `ONLINE` saat Scan Packing / Serah Terima Kurir (`universalFulfilmentScanService.ts`) dan dari `OFFLINE` saat Pengecekan SJ Submit Selesai (`DistribusiStoreTab.tsx`, hanya item valid SJ — item salah ambil/unexpected dibiarkan tetap di `OFFLINE` untuk Putaway Balik). Dijaga idempoten (`EXIT-<STAGING>-<REF>`) dan **Anti-Minus Guard** (membaca `stok_real_fisik` live sehingga saldo Staging tidak pernah menjadi negatif).
- **Tabel Inventory Desktop Per-Lokasi 10 Kolom (`InventoryList.tsx` + `InventoryView.tsx`)**:
  - Kolom **`Kategori`**, **`Nama Produk`**, **`Size`**, dan **`SKU`** **WAJIB dipisah kolomnya** dengan urutan **`Kategori | Nama Produk | Size | SKU`** (selaras ekspor CSV & DealPOS; dilarang menggabungkan Nama + SKU + Size ke 1 sel di Desktop, kolom `Kategori` lebar `w-[13%]` `line-clamp-2` + tooltip `title` penuh), diikuti **`Area` | `DP` | `Lokasi` | `Fisik` | `Dipesan` | `Tersedia`**, dengan **1 baris per lokasi** (`rowSpan` untuk SKU, Blok DP, & Area).
  - Baris lokasi `Staging`/`Perbaikan`/`Anomali` menampilkan badge netral (`Staging` / `Jangan Pick`) pada `Tersedia` dan `—` pada `Dipesan` agar tidak pernah disalahartikan sebagai stok siap pick.
  - **Jangan tambahkan `[&_td]:overflow-hidden` pada `<table>`** karena sel `Dipesan` merender popover rincian (`isLockPopoverOpen`) dengan `position: absolute` di dalam `<td>`.

---

## 9. Rekomendasi Replenish & Tarik Stok Antar Gudang (`WH 1 ↔ WH 2`), SJ A4 QR & Pusat Alat Kapasitas (`v2.87.0`)

- **Eksklusi `Staging` Wajib (`isExcludedFromWarehouseRelocation`)**: `STAGING`, `ONLINE`, dan `OFFLINE` dikecualikan permanen dari seluruh mesin rekomendasi relokasi, replenish, & tarik antar gudang.
- **Engine 2 Arah 0-Byte Egress (`generateInterWarehouseTransferPlan`, `detectPrimaryAndSupportBuildings`)**:
  - Mempartisi slot fisik strictly per `warehouseId` aktual (default `Warehouse 1` / `gudang_1` ↔ `Warehouse 2` / `gudang_3_wh_new`), mengecualikan `Blok F`, `Perbaikan`, `OnProgress`, `Staging`, `Sortir`, dan `Anomali`.
  - **`REPLENISH_TO_MAIN` (`RPL-`, WH 2 → WH 1)**: memprioritaskan SKU kosong (`0`) lalu tipis (`<= mainLowThreshold`) di WH 1 yang melimpah di WH 2 (`>= supportAbundantThreshold`), mengambil **Kolian (`R/V/Z/KF/KG/KH`) dulu → rak `F/G/H` → Transit (opsional)**, dan mengonsolidasi ke rak WH 1 eksisting/berkategori sama.
  - **`PULL_FROM_MAIN` (`TRK-`, WH 1 → WH 2)**: menarik SKU berlebih di WH 1 (`>= mainExcessThreshold` atau rak WH 1 `Overload > 100%`) dengan menjaga `mainKeepBuffer` tetap aman di WH 1, memprioritaskan SKU kosong/tipis di WH 2, serta pilihan target (`AUTO_BALANCED` / `PREFER_KOLI` / `PREFER_RACKS`).
- **Metadata Rute Lazy & Output Ganda (`interWarehouseTransferService.ts`)**:
  - `picking_list.lokasi` tetap menyimpan **exact `fromLokasi`** agar scan `#OUT` tetap 100% akurat. Pemetaan `toLokasi` per baris disimpan di `wms_system_docs` (`rack_replenish_transfer_meta_v1`, max 120 dokumen, lazy fetch hanya jika ada SJ `RPL-/TRK-/RLK-`, **0 byte egress** untuk sesi lain).
  - Surat Jalan A4 Picking wajib memakai **QR lokal `#OUT [invoice_picking]`** (`qrcode`), menampilkan `Rak Asal` & `Rak Tujuan` terpisah, `[ ] #OUT / [ ] #IN`, dan 3 tanda tangan.
- **Pusat Alat Kapasitas Terpadu (`RackCapacityDashboard.tsx`, `RackCapacityMobileView.tsx`)**: Semua alat (Replenish WH 1, Koli → WH 2, Tarik ke WH 2, WH 2 → Koli, Isi Rak Kosong, Relokasi Rak, Tugas Putaway, Saran Penataan, Stock Take Ulang, Denah 2D/3D, Setup Kapasitas) wajib terkelompok rapi dalam **Pusat Alat Kapasitas** (Desktop 3 grup collapsible default terbuka + Mobile grid 3×3 `48px` bebas tabrakan Bottom Dock).

---

## 10. Tag `Rak Utama`, Klasifikasi Koli Aktif/Atas/Perbaikan & Lokasi Aktif / Non-Aktif (`v2.89.0`)

- **4 Mode Replenish & Tarik (`generateInterWarehouseTransferPlan`, `interWarehouseTransferService.ts`)**:
  - `REPLENISH_TO_MAIN` (`RPL-`): WH 2 → WH 1 Rak Utama (`A–E`).
  - `REPLENISH_KOLI_TO_WH2` (`RP2-`): Koli Aktif (`R/V/Z/X` & `K+Prefix`) → WH 2 Rak Utama (`F–J`, evaluasi stok WH 2 mandiri).
  - `PULL_FROM_MAIN` (`TRK-`): WH 1 Rak Utama → WH 2 (Rak Utama & Koli).
  - `PULL_WH2_TO_KOLI` (`TK2-`): WH 2 Rak Utama (+ rak Non-Aktif yang masih berisi stok fisik) → Koli Aktif.
- **Klasifikasi Role Zona (`resolveZoneStorageRole`, `resolveZoneIsMainRack`, `storageRole`, `isMainRack`)**:
  - `MAIN_RACK` (`A–E` WH 1, `F–J` WH 2 — bisa di-tag khusus pada zona mana pun).
  - `ACTIVE_KOLI` (`R, V, Z, X`). Literal `'TRANSIT'` bukan Koli Aktif!
  - `OVERHEAD_KOLI` (`K` + prefix rak utama, mis. `KA001–KA004`, `KF001–KF004`, `KI001–KI004`).
  - `REPAIR_KOLI` (`CC, DF, PMK, SORTIR, TRANSIT`) — selalu dikecualikan dari replenish, putaway, dan picking otomatis.
- **Status Aktif / Non-Aktif & Invarian Anti-Stok-Tersembunyi (`isActive`, `inactiveRanges`, `parseInactiveLocationsSet`)**:
  - `RackZoneRule` mendukung `isActive: false` (seluruh zona, mis. `I/J`) dan `inactiveRanges` parsial (mis. `F025-F048`, `25-48, 50`); `RackLocationOverride` mendukung `isActive` & `isMainRack`.
  - Di `computeAllRackSlots()`: lokasi Non-Aktif dengan **`currentQty === 0` WAJIB disembunyikan** (`return`) dari kapasitas, `%`, grid, tabel, & replenish; lokasi Non-Aktif dengan **`currentQty > 0` WAJIB tetap tampil** berflag `isInactive: true` (badge `NON-AKTIF`) namun dikecualikan dari akumulasi kapasitas & target replenish (bisa dikosongkan lewat `TK2-` atau Relokasi).
- **Preset 1-Klik Aman**: Di `InventoryAreaLocationSetupTab.tsx` → `Prefix & Zona Rak`, gunakan tombol **`Preset Standar WH 1/2 & Koli`** dengan konfirmasi inline (dilarang mengubah DB produksi diam-diam).

---

## 11. Aturan Tunggal Kategori WH 1 & WH 2, `SALE/SPECIAL CONDITIONS` & `Slow Moving` Dinamis (`v2.90.0`)

- **Schema v14 (`slowMovingWindowDays: 14 | 30 | 60`, default `60`)**:
  - Disimpan di `rack_capacity_config_v1` dan dapat diubah sewaktu-waktu dari `InventoryAreaLocationSetupTab.tsx` (**Prefix & Zona Rak**) maupun inline di **`InterWarehouseReplenishModal`**, **`TargetedReplenishModal`**, dan **`PutawayPreviewModal`**.
  - **Bugfix Cloud Hydration (`fetchRackCapacityConfig`)**: WAJIB meneruskan `rackUnits`, `slowMovingWindowDays`, `pickingStrategies`, `pickingChannelPriorityOrder`, `reservationTtlHours`, dan `enableAutoStagingTransfer` ke `normalizeAndMigrateRackConfig(...)`.
- **Single Source of Truth (`inferGarmentCategoryGroup`, `inferStorageCategoryGroup`, `getRackCategoryGroupForSlot`)**:
  - **`AKSESORIS`**: `BELT/CARD/GIFT/BOX` & aksesori lain → Area `Aksesoris`.
  - **`SALE_SPECIAL`**: `SALE|CLEARANCE|PROMO|DISKON|SPECIAL CONDITIONS?|DEFECT SALE|SAMPLE SALE` (dicek **sebelum** bentuk baju!).
    - Di/ke **WH 1**: prioritas **`D` → penuh → `E` → `I` (bila aktif) → Koli WH 2**.
    - Di/ke **WH 2**: **langsung ke Koli WH 2 aktif** (tidak ditaruh di `F/G/H/I`, dan `TK2-` memprioritaskan tarik keluar `SALE_SPECIAL` dari `F/G/H`).
  - **`SLOW_MOVING`**: sumber **`src/services/skuVelocityService.ts`** (Supabase C `latest_heavy.json.gz`, watermark-gated + reuse IndexedDB `balancing`, **0 byte egress ke Supabase A**).
    - **Invarian Anti-Salah-Klasifikasi Produk Baru**: WAJIB return `false` jika `salesYtd <= 0` (koleksi baru/belum launch seperti `CF26L*/BF26L*/DF26L*`) atau SKU tidak ada di snapshot.
    - Diarahkan ke **`E`** (WH 1) / **`I`** (WH 2 bila aktif), urut dari yang paling lama idle (`l60 = 0` dulu).
  - **`DRESS_SET_JUMPSUIT`**: `DRESS/GAMIS/MIDI/MAXI/TUNIK/JUMPSUIT/ROMPER/OVERALL/ONE SET/ONESET/SET/SUIT` → **`A` (WH 1) / `H` (WH 2)**. **WAJIB dievaluasi sebelum `BOTTOM`** agar `CLOTHING/ONE SET/SKIRT` & `ONE SET/SHORT` tidak salah masuk `B/G`.
  - **`BOTTOM`**: `BOTTOM/PANTS/CELANA/SKIRT/ROK/CULOTTE/JEANS/SHORTS?/SKORT` → **`B` (WH 1) / `G` (WH 2)**.
  - **`TOP`**: fallback `Top/Blouse/Shirt/Knit/Outer/Cardigan/Blazer/Jacket/Vest` → **`C` (WH 1) / `F` (WH 2)**.
- **Cakupan Semua Engine Rekomendasi**: `generateLivePutawayRoute` (`putawayService.ts`), `generateConsolidatedKoliRefillMoves`, `generateTargetedRackReplenishPlan`, `generateInterWarehouseTransferPlan`, `generateConsolidatedOverloadMoves`, `getScatteredSkuSummary`, dan `generateConsolidatedSkuScatteredMoves` semuanya mencakup **WH 1 (`A–E`) dan WH 2 aktif (`F–I`)** secara konsisten.

---

## 12. Serian Ukuran Utuh Replenish & Pencarian Inventory Terstruktur Anti-Lag (`v2.90.1`)

- **Guardrail Serian Utuh Replenish (`keepCompleteSizeRuns: true`, `rackCapacityService.ts` + `InterWarehouseReplenishModal.tsx`)**:
  - `generateInterWarehouseTransferPlan` (cabang `REPLENISH_TO_MAIN` & `REPLENISH_KOLI_TO_WH2`) **WAJIB** mengelompokkan kandidat per **`baseModel`** terlebih dahulu (bukan mengurutkan SKU satuan per qty), mengurutkan size `XS → S → M → L → XL → XXL`, dan **dilarang memotong di tengah serian model** saat mencapai `maxItems`.
  - Di insiden nyata `v2.90.0` (`Anmei Top` & `Viorica Top Blue` @ `F001`/`F002`), ranking per SKU membuat `S/M` (`31 pcs`) masuk Top-80 sementara `L/XL` (`19/15 pcs`) terpotong (`28/36` model pecah serian).
  - `InterWarehouseReplenishModal` menyediakan pemilih **`~80 SKU (Serian Utuh)` / `~150 SKU (Serian Utuh)` / `Semua SKU`**.
- **Guardrail Pencarian Inventory Terstruktur (`inventoryModel.ts`)**:
  - **DILARANG** menggabungkan `locStr` (`"SHOPEE (1)"`) atau label grup komparasi (`"Siap Jual (Gudang Utama)"`) ke satu string `search` flat yang dicocokkan dengan `.includes()`. Pada insiden nyata, kata `"hope top"` salah mencocokkan semua `Top` di lokasi **`S[HOPE]E`**.
  - `filterAreaRows`, `filterRows`, & `filterLocationRows` WAJIB memakai pencocokan terstruktur: `pLower`/`skuLower`/`kategoriLower` substring, `sizeLower` eksak, serta `areaLower` & `locCodesLower` **eksak atau prefix (`>= 2` karakter)**.
- **Guardrail Filter Blok Lokasi `Blok F` vs `Rak F` (`locationFilterUtils.ts`, `v2.90.2`)**:
  - **DILARANG** memasukkan prefix `'F'` ke `BLOK_F.prefixes` atau mencocokkan `/^F\d+/` di `matchesBlockId('BLOK_F')` — insiden nyata `v2.90.1` menyebabkan chip **`Blok F`** menarik `44` rak termasuk `F001..F044` (`Warehouse 2`) sekaligus menyembunyikan chip **`F`**.
  - **`BLOK_F`** STRICT hanya `STUDIO`, `SHOPEE`, `TIKTOK`, `IGLIVE` (teks `"BLOK F"` di kotak lokasi juga dipetakan ke `__BLOK_F__`, bukan dipecah jadi `["BLOK","F"]`).
  - **`F`** (`Warehouse 2`) tampil mandiri sebagai chip **`F`** di samping `G`, `H`.
  - Seluruh zona rentang bernomor (`F`, `G`, `H`, `KF`, `KG`, `KH`, dll.) WAJIB `alphaNumericPrefix: true`, `PERBAIKAN` strict `/^(CC|PMK|DF)-?\d*$/` atau `SORTIR` (tidak menarik typo `CCC006`), `ON_PROGRESS` `/^(NEW|BIS)-?\d+$/`, static list (`STAGING: ONLINE/OFFLINE`) exact match, dan ekspresi teks `compileLocationFilter` **dilarang memakai `.includes()`** agar `"HOPE"` tidak mencocokkan `"SHOPEE"` dan `"CC"` tidak mencocokkan `"CCC006"`.

---

## 13. Paritas Backend GAS `getArea()` untuk `Warehouse 2` (`F/G/H/I`) & `Staging` (`v2.92.12`)

- **Invarian Wajib**: Karena `public.stok_real_fisik` adalah **PostgreSQL VIEW** yang di-`GROUP BY (sku, lokasi, area)` (`tools/sql/master_propagation_trigger.sql`), ketidakcocokan nilai `area` antara **GAS Webhook WA** (`gas/fonnte_handler.js`, `gas/Code.js`) dan **Frontend Picking App** (`getAreaFromLokasi`) akan memecah **1 rak fisik** menjadi **2 baris terpisah** di database (mis. `F007 (Anomali): +4` dan `F007 (Warehouse 2): -2`).
- **Aturan Wajib di `getArea(lokasi)` (GAS & Frontend)**:
  - `^[ABCDE]-?\d{1,4}$` → `'Warehouse'`
  - `^[FGHI]-?\d{1,4}$` → `'Warehouse 2'`
  - `l === 'ONLINE' || l === 'OFFLINE'` → `'Staging'`
- **Log Insiden & Pembersihan (`2026-12-22`, `v2.92.12`)**:
  - Scan WA untuk rak `F/G/H` sebelumnya tercatat sebagai `area='Anomali'` (`822` baris `log_produk`: `F: 554`, `G: 95`, `H: 173`, `339` baris terpecah di `stok_real_fisik`). Diperbaiki dengan menambahkan aturan `Warehouse 2` & `Staging` di `gas/fonnte_handler.js` + `gas/Code.js` (deploy GAS) serta koreksi label `area='Warehouse 2'` pada `822` baris `log_produk` (**nol `ADJ_IN`/`ADJ_OUT`**). Verifikasi akhir: `0` baris `F/G/H/I` berlabel `Anomali`, dan `BF26LTN64MRE@F007` menyatu menjadi `2` (`Warehouse 2`).

---

## 14. Invarian Pengurutan `primaryLokasi` Wajib Memakai `sortLocationsByChannelStrategy` (`v4.6.2`)

- **Akar Masalah (`2026-12-26`, `F26GTN766YL`)**: `Warehouse` (Warehouse 1, mis. `C008`, `9 pcs`) dan `Warehouse 2` (mis. `F045`, `11 pcs`) sama-sama bernilai `getPickingPriority(...) === 1`. Ketika 6 helper ketersediaan stok (`onlineFulfilmentService.ts`, `pickingZoneAndAuditService.ts`, `gasManualShipment.ts`, `igLiveService.ts`, `stockReservationService.ts`, `supabase.ts`, & `App.tsx`) masih memakai komparator lama `a.priority - b.priority || b.qty - a.qty`, `F045` (`11 pcs`, Warehouse 2) menang atas `C008` (`9 pcs`, Warehouse 1) sebagai `primaryLokasi` pesanan online (`ShopeeTab`/`TikTokTab`/`OnlineMarketplaceTab`, Checklist A4, `online_orders.items[].lokasi`, dan fallback `reopenRemainingPickingSJSupabase`).
- **Invarian Wajib**:
  - **DILARANG** mengurutkan kandidat lokasi picking / `primaryLokasi` dengan `a.priority - b.priority || b.qty - a.qty`.
  - Seluruh pembangun `primaryLokasi` & `locations` WAJIB memakai **`sortLocationsByChannelStrategy(locs, channelId)`** dari `src/utils/pickingAllocationEngine.ts` (urutan: **Building Rank aktif per kanal → Area Priority → `rackSortOrder`**).
  - Untuk patch cache umum `productCatalog` (`supabase.ts` `fetchStockForSkus` & `App.tsx` `handleSkuPatched`), urutkan memakai `sortLocationsByChannelStrategy(rawLocs, 'online')` lalu **tempelkan sisa lokasi gudang valid yang tidak ikut `primaryLocs`** di bagian belakang agar `InventoryView` tidak pernah menyembunyikan stok bila ada gedung yang dinonaktifkan pada strategi `online`.
  - Di `src/services/supabase.ts`, gunakan `await import('../utils/pickingAllocationEngine')` (bukan import statis) untuk mencegah circular dependency.
  - **Fallback Bawaan `Warehouse 2`**: `getAreaFromLokasi` (`F/G/H/I`) dan `getPickingPriority` (`Warehouse 2` -> `1`) di `src/services/supabase.ts` kini juga memiliki fallback bawaan (di bawah override/zona kustom `0A`/`0B` & `dynRule`) agar tidak pernah jatuh ke `Anomali` / priority `5` sebelum config dinamis termuat.

---

## 15. Sinkronisasi Penuh 4 Jalur Multi-Gedung, Katalog & Live Event Reactivity (`v4.8.0`)

- **Hierarki 2-Lapis yang Wajib Dijaga**:
  1. **Lapis 1 (Per Jalur — Tab `Prioritas Picking`)**: Urutan **Gedung** (`Warehouse 1`, `Warehouse 2`, `Head Office`) & status aktif/nonaktif per jalur (`online`, `sj_store`, `peminjaman`, `manual_retur`).
  2. **Lapis 2 (Di Dalam Tiap Gedung — Tab `Area`)**: Prioritas **`P1 → P2 → P3 → P4`** (`WAREHOUSE` dan `WAREHOUSE 2` sama-sama `P1` di gedung masing-masing secara sengaja!).
- **Cakupan Wajib Semua Modul & Cache**:
  - **SJ Store & Refill**: `DistribusiPickingModal.tsx` (saat `source_area` tidak spesifik) & `FulfillmentRefillModal.tsx` (`'sj_store'`).
  - **Manual Shipment & Retur**: `ManualShipmentTab.tsx` & `gasManualShipment.ts` (`'manual_retur'`).
  - **Peminjaman / Display Live / Studio**: `PeminjamanView.tsx`, `LiveDisplayTab.tsx`, & `StudioMixMatchTab.tsx` (`'peminjaman'`).
  - **Tugas Picking**: `PickingTasksView.tsx` (`inferPickingChannelFromCode(no_sj, tujuan)`).
  - **Katalog Cache Global**: `localDb.ts` & `supabase.ts` (`fetchMasterProducts`) **WAJIB** memakai **`sortLocationsWithChannelPrimaryFirst(locs, 'online')`** agar tetap mengurutkan gedung utama terlebih dulu tanpa menghapus stok gedung yang dinonaktifkan.
  - **Default Fallback Building (`rackCapacityService.ts`)**: `getDefaultWarehouseIdForZone` memetakan `Warehouse 2` / `WH 2` / `WH2` ke `'gudang_3_wh_new'`.
  - **Live Event Reactivity**: Keep-alive view/modal (`DistribusiPickingModal`, `FulfillmentRefillModal`, `PeminjamanView`, `PickingTasksView`) mendengarkan `wms_rack_capacity_config_updated` sehingga perubahan urutan gedung di Setup langsung berlaku tanpa reload.

---

## 16. Override Prioritas Gudang Per-Sesi di Picking Surat Jalan (`WH1_FIRST` / `WH2_FIRST`, `v4.22.0`)

- **Helper Murni di `src/utils/pickingAllocationEngine.ts` (0 Byte Egress)**:
  - `WarehousePickingPriorityMode = 'WH1_FIRST' | 'WH2_FIRST'` dan `PrioritizedLocationTier = 'PRIMARY_ONLY' | 'PRIMARY_PLUS_FALLBACK' | 'FALLBACK_ONLY' | 'EMPTY'`.
  - `applyWarehousePriorityToStrategy(strategy, warehousePriority, config)`: menempatkan `gudang_1` & `gudang_3_wh_new` di indeks `0` & `1` dengan **`enabled: true`** agar primary + fallback tetap berjalan walaupun pengaturan global menonaktifkan salah satunya.
  - `selectPrioritizedLocationsForQty(sortedLocs, qtyReq, warehousePriority, config)`: mengembalikan `tier1` saja jika `primaryTotalQty >= qtyReq`, `tier1 + tier2` (+ `tier3` bila aktif & masih kurang) jika `0 < primaryTotalQty < qtyReq`, dan fallback `tier2` (lalu `tier3`) jika `tier1` kosong.
  - `getWarehousePrioritySortRank(lokasi, warehousePriority, config)`: mengurutkan item di Preview, WA Grup, dan Cetak A4 agar rak gudang prioritas selalu di atas fallback.
- **Propagasi Ke Reservasi & Pembuatan Tugas Picking**:
  - `options.warehousePriority` diteruskan melalui `DistribusiPickingModal` → `ensurePickingInvoiceForSjSupabase` / `createPickingSuratJalanSupabase` (`src/services/supabase.ts`) → `buildCandidateLocationsForPickingItems` & `resolveLocationsWithLevel1ReservationFallback` (`src/services/stockReservationService.ts`).
  - Tetap menjaga **1 Tugas Picking & 1 lembar SJ** (tidak dipecah menjadi 2 tugas).
