---
name: wms-performance-anti-freeze
description: >-
  Proactive and reactive React/TypeScript performance audit and anti-freeze
  workflow for WMS Inventory. Detects and auto-heals main-thread freezes caused
  by unguarded useMemo hooks in closed modals, O(N*M) localStorage/JSON.parse
  or array.find() loops over the 28,000-item productCatalog, uncached lookup
  maps, and heavy Date allocations inside sort comparators. Activate whenever a
  page lags/freezes or before deploying heavy data views.
---

# WMS Frontend Performance & Anti-Freeze Audit Skill

## Overview

This skill provides a systematic CLI audit and auto-remediation workflow to prevent and eliminate UI freezes, main-thread blocking, and slow tab switching across the WMS Inventory application (where `productCatalog` exceeds 28,000 SKUs and operational tables hold thousands of rows).

## Dependencies

- **`wms-table-card-split-views`** ([`.agents/skills/wms-table-card-split-views/SKILL.md`](file:///d:/Antigravity/WMS%20Inventory/.agents/skills/wms-table-card-split-views/SKILL.md)): Defines pagination standards and $O(1)$ `Map` lookup rules for Table, Card, and Split views.
- **`wms-app-release-update`** ([`.agents/skills/wms-app-release-update/SKILL.md`](file:///d:/Antigravity/WMS%20Inventory/.agents/skills/wms-app-release-update/SKILL.md)): Bumps version and documents performance improvements in release notes before deployment.
- **`auto-deploy`** ([`.agents/skills/auto-deploy/SKILL.md`](file:///d:/Antigravity/WMS%20Inventory/.agents/skills/auto-deploy/SKILL.md)): Verifies production build (`npm run build`) and pushes validated fixes to `origin/main`.

## Quick Start

Run the static anti-freeze auditor across `src/` (or a specific view directory) and write findings to a JSON report file:

```bash
node tools/wms_perf_audit.cjs scan --target src --limit 50 --output C:/Users/Chocochips\ Warehouse/.gemini/antigravity/brain/perf_audit.json
```

## Utility Scripts

### `tools/wms_perf_audit.cjs`

- **`scan` Subcommand**:
  ```bash
  node tools/wms_perf_audit.cjs scan \
    --target <dir_or_file_path> \
    --limit <max_findings_required> \
    --output <path/to/perf_audit.json>
  ```
  - `--target`: Relative path from workspace root (e.g. `src` or `src/components/penerimaan`).
  - `--limit`: **Required** integer specifying the maximum number of findings to output (no silent default).
  - `--output`: **Required** file path where the structured JSON report (`findings`, `highOrCriticalCount`, `passed`) is written.

### Rules Checked by `wms_perf_audit.cjs`:
1. **`SYNC_STORAGE_IN_LOOP` (`CRITICAL`)**: Detects synchronous `JSON.parse(localStorage.getItem(...))` inside `.map()`, `.filter()`, or `.forEach()` loops.
2. **`UNGUARDED_MODAL_MEMO` (`HIGH`)**: Detects `*Modal.tsx` components that execute heavy `useMemo` computations before `if (!isOpen) return null;` without an internal `if (!isOpen)` early return.
3. **`LINEAR_CATALOG_FIND` (`HIGH`)**: Detects `productCatalog.find(...)` ($O(N)$ over 28,000 SKUs) instead of $O(1)$ `buildProductLookupMap(productCatalog).get(sku)`.
4. **`DATE_ALLOC_IN_SORT` (`MEDIUM`)**: Detects `new Date(...)` allocations inside `.sort((a, b) => ...)` comparators.

## Workflow

### 1. Run `wms_perf_audit.cjs scan`
- Execute `node tools/wms_perf_audit.cjs scan --target src --limit 50 --output <report.json>` and inspect the JSON output file.

### 2. Auto-Heal Identified Main-Thread Bottlenecks
For every finding reported (or when diagnosing a lagging page):
1. **Closed Modals Running Heavy Hooks (`UNGUARDED_MODAL_MEMO`)**:
   - Inside every `*Modal.tsx`, add `if (!isOpen) return [];` (or `new Map()`) as the very first line inside every `useMemo` that iterates over `dataList`, `items`, or `productCatalog`.
   - In the parent view, conditionally mount the modal (`{isModalOpen && <MyModal ... />}`) so closed modals consume zero CPU and memory on initial page mount.
2. **28,000-SKU Catalog Lookups (`LINEAR_CATALOG_FIND`)**:
   - Replace `productCatalog.find(...)` with [`buildProductLookupMap(productCatalog)`](file:///d:/Antigravity/WMS%20Inventory/src/utils/productLookup.ts#L28-L55), which caches the 28,000-item `Map` inside a module-level `WeakMap<ProductItem[], Map<string, ProductItem>>` (`0 ms` cost on re-renders and tab mounts).
3. **Synchronous `localStorage` Parsing (`SYNC_STORAGE_IN_LOOP`)**:
   - Never call `localStorage.getItem` + `JSON.parse` inside a per-row helper or component render loop. Cache parsed data in a module-level variable (e.g. [`getCachedPenerimaanProduksiSync()`](file:///d:/Antigravity/WMS%20Inventory/src/services/supabase.ts#L2028-L2045) or `memoryQcJobsCache`) and strip oversized `data:` base64 strings before persisting to `localStorage`.
4. **Active View-Mode Computation Isolation**:
   - When a view supports multiple modes (e.g. `matrix`, `card`, `table`), short-circuit inactive view-mode `useMemo` hooks (e.g. `if (viewMode !== 'card') return [];`) so mounting the page only computes data for the active view.
5. **Fast String Comparison in `.sort()` (`DATE_ALLOC_IN_SORT`)**:
   - For ISO dates (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm:ss`), compare strings directly (`bDate > aDate ? 1 : -1`) instead of allocating `new Date(a).getTime()` tens of thousands of times inside `.sort()`.
6. **Zero 1-Second Full-Component Re-Render Timers (`OnlineDeadlineCountdown.tsx`)**:
   - **DILARANG** memasang `setInterval(() => setNowMs(Date.now()), 1000)` atau menaruh `nowMs` di dependency `filteredOrders` `useMemo` pada komponen besar (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, dll.). Isolasikan countdown ke komponen leaf `React.memo` memakai 1 shared module clock (`useSharedSecondClock` di `src/components/PesananSaya/OnlineFulfilment/OnlineDeadlineCountdown.tsx`) yang otomatis jeda saat `!isActive || document.visibilityState !== 'visible'`. Untuk estimasi jeda/filter di komponen induk, cukup clock 60 detik yang hanya aktif bila filter deadline / job aktif.
7. **Deferred Search Filtering (`useDeferredValue`)**:
   - Pada tabel operasional ribuan pesanan (`ShopeeTab`, `TikTokTab`, `OnlineMarketplaceTab`, `ManualShipmentTab`), ikat `<input value={searchTerm} />` langsung agar ketikan responsif 60fps, lalu pakai `const deferredSearchTerm = useDeferredValue(searchTerm)` di dalam `useMemo` penyaring daftar.
8. **Mobile `< 1024px` Single-Active-Tab & `startTransition` + Root Polling Value-Equality**:
   - `PesananSayaView.tsx` WAJIB membongkar (*unmount*) tab kanal tidak aktif saat `!isDesktopViewport` (`< 1024px`), membungkus pindah tab di `startTransition`, dan meneruskan `isTabActive={isPageVisible && isVisible}`.
   - `MinimizedWorkspacesDock.tsx` & `OfflineProtectionBar.tsx` wajib membandingkan nilai objek draft (`isSameDraftSummary`) sebelum `setState`, melewati tick saat `document.visibilityState !== 'visible'`, dan memakai interval cadangan 15–20 detik karena semua event lokal sudah instan.
9. **Mobile PWA GPU Relief (`src/index.css`)**:
   - Pada `@media (max-width: 767px)`, nonaktifkan `backdrop-filter: blur(...)` pada `.wms-liquid-glass-bar` / `.wms-liquid-glass-orb` serta matikan `.wms-page-enter` keyframe transform agar GPU seluler tidak melakukan re-blur seluruh layar saat scroll atau pindah menu.
10. **Pre-Sort Sekali & Zero-Clone Filter Pipeline pada Tabel Besar (`InventoryView.tsx`, `inventoryModel.ts`, `InventoryList.tsx`)**:
   - Pada katalog `28.000+` SKU (`InventoryAreaRow[]`), **DILARANG** menjalankan `filterAreaRows()` (dengan `recalculateRowSpans`) diikuti `sortAreaRows()` (yang memanggil `groupRowsBySku` + `recalculateRowSpans` ulang) di setiap ketikan search.
   - **Pola Wajib**: (a) **pre-sort sekali** via `useMemo(() => sortAreaRows(allAreaRows, sortOption), [allAreaRows, sortOption])`; (b) filter linear $O(N)$ dari hasil pre-sort dengan `skipRowSpanRecalc: true` (karena `InventoryList` sudah memanggil `groupRowsBySku`); (c) **debounce `120ms`** pada `searchQuery` & `locationExpr` (input tetap controlled langsung agar ketikan responsif); (d) bungkus `InventoryList` dengan `React.memo`; dan (e) evaluasi keyword filter **sebelum** alokasi/cloning array lokasi.

### 3. Re-Run Audit & Verify Build
- Re-run `node tools/wms_perf_audit.cjs scan` to verify the fixes, then run `npm run build` and proceed with `wms-app-release-update`.

## Rate Limiting

- This skill and `tools/wms_perf_audit.cjs` perform 100% local static AST/regex analysis on workspace files and have no external API rate limits.

## Common Mistakes

1. **Placing `if (!isOpen) return null;` after heavy `useMemo` hooks without guarding the hooks**: In React, hooks before `return null` still execute on every parent render when `<Modal isOpen={false} />` is mounted. Always guard the `useMemo` body with `if (!isOpen)` AND conditionally render `{isOpen && <Modal />}` in the parent.
2. **Rebuilding a `new Map()` from `productCatalog` inside `useMemo` on every component mount**: Even building a Map of 28,000 items takes 15–30ms per component instance. Always use `WeakMap<ProductItem[], Map<...>>` at module scope (as in [`src/utils/productLookup.ts`](file:///d:/Antigravity/WMS%20Inventory/src/utils/productLookup.ts)) so the Map is built once per catalog reference across the entire app session.
3. **Falling back to `localStorage.getItem('wms_master_products_v2')` when a short code misses in `catalogMap`**: If an item uses a short production code (e.g. `"833"`) that isn't a full SKU, falling back to `JSON.parse(localStorage)` per row freezes the browser for 10+ seconds on 1,000 rows. Only consult the fallback cache when no in-memory catalog was passed (`!hasProvidedCatalog`), and cache the fallback Map in memory.
4. **Mounting Keep-Alive Multitasking Tabs on Mobile (`< 1024px`) or Exceeding 4 Tabs on Desktop**: Never keep background pages or heavy marketplace sub-tabs mounted on Mobile devices (`< 1024px`, e.g. `App.tsx` & `PesananSayaView.tsx`) as phone RAM is limited and camera barcode scanning requires dedicated memory. On Desktop (`>= 1024px`), strictly enforce a maximum of 4 Keep-Alive tabs (`MAX_KEEP_ALIVE_TABS = 4`).
5. **Running 1-Second `setNowMs` Inside Monolithic Views or Unstable Root Callbacks**: Putting a 1-second state tick in a 5,000-line view triggers full table re-renders every second across all kept-alive tabs and stalls typing. Similarly, passing fresh `productDatabase.map(...)` or inline callbacks from `App.tsx` defeats memoization across every open page. Always isolate ticking badges and memoize large root prop arrays/handlers.


