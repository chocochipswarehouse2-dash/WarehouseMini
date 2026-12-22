---
name: wms-app-release-update
description: >-
  Standard blueprint and CLI workflow for WMS Application Versioning, Release
  Notes (Changelog), FAQ Synchronization check, and Multi-User Safe OTA Updates
  across active logged-in sessions (Store, Gudang, Packing, Produksi, HR,
  Superadmin). Activate whenever deploying frontend changes or modifying
  PWA/Service Worker/Update components.
---

# WMS Application Release, Versioning & Multi-User Safe Update Skill

## Overview

This skill governs how the WMS Inventory application manages version numbers (`v4.x.y`), release notes (`VERSION_HISTORY`), role-aware FAQ synchronization (`initialStoreFaq.ts`), Service Worker lifecycle, and non-disruptive OTA updates for dozens of concurrently logged-in users across Store, Gudang, Packing, Produksi, HR, and Superadmin roles.

## Dependencies

- **`pre-task-sync`** ([`.agents/skills/pre-task-sync/SKILL.md`](file:///d:/Antigravity/WMS%20Inventory/.agents/skills/pre-task-sync/SKILL.md)): Must be executed before starting any code or release workflow (`git pull --rebase` and `node tools/gas_status.cjs`).
- **`auto-deploy`** ([`.agents/skills/auto-deploy/SKILL.md`](file:///d:/Antigravity/WMS%20Inventory/.agents/skills/auto-deploy/SKILL.md)): Coordinates the full build, GAS check, Git push, and `### 🚀 Deployment Status` reporting table.
- **`wms-performance-anti-freeze`** ([`.agents/skills/wms-performance-anti-freeze/SKILL.md`](file:///d:/Antigravity/WMS%20Inventory/.agents/skills/wms-performance-anti-freeze/SKILL.md)): Ensures modified views are audited for main-thread freeze hazards prior to bumping a release.
- **`wms-ui-ux-design-system`** ([`.agents/skills/wms-ui-ux-design-system/SKILL.md`](file:///d:/Antigravity/WMS%20Inventory/.agents/skills/wms-ui-ux-design-system/SKILL.md)): Enforces `font-mono` badges, semantic colors, and role-aware perspectives in `AppUpdateModal` and `initialStoreFaq.ts`.
- **`wms-responsive-desktop-mobile`** ([`.agents/skills/wms-responsive-desktop-mobile/SKILL.md`](file:///d:/Antigravity/WMS%20Inventory/.agents/skills/wms-responsive-desktop-mobile/SKILL.md)): Ensures update banners and modals remain touch-friendly on handheld scanners/phones and clean on desktop.

## Quick Start

Before running `npm run build` and pushing frontend changes in `src/` to `origin/main`, bump the version and verify multi-user release safety:

```bash
node tools/bump_version.cjs bump --type patch --title "WMS v4.0.x — Ringkasan Perbaikan" --notes "Poin 1|Poin 2" --output C:/Users/Chocochips\ Warehouse/.gemini/antigravity/brain/release_bump.json
node tools/bump_version.cjs verify-release --output C:/Users/Chocochips\ Warehouse/.gemini/antigravity/brain/release_verify.json
```

## Utility Scripts

### `tools/bump_version.cjs`

1. **`bump` Subcommand** — Atomically increments `package.json`, `src/config/appVersion.ts` (including `VERSION_HISTORY`), and `public/version.json`:
   ```bash
   node tools/bump_version.cjs bump \
     --type patch \
     --title "WMS v4.0.x — <Judul Singkat Rilis>" \
     --notes "<Catatan Rilis 1>|<Catatan Rilis 2>|<Catatan Rilis 3>" \
     --output <path/to/release_bump.json>
   ```
   - Optional flags: `--type <patch|minor|major>`, `--minor`, `--major`, `--patch`, `--reason "<alasan singkat>"`, `--version v4.1.0`, `--allow-same-notes` (darurat saja), `--sync-only`.
   - **Monotonic `versionCode`**: dihitung dengan rumus `major * 10000 + minor * 100 + patch` (contoh: `v4.0.0` → `40000`, `v4.1.2` → `40102`) sehingga tidak pernah regresi saat naik major.
   - **Anti-Stale Release Notes Guard**: `bump` **wajib** menyertakan `--notes` baru yang tidak identik dengan versi sebelumnya; `verify-release` menolak rilis dengan `releaseNotes` kosong atau duplikat dari `VERSION_HISTORY[0]`.

2. **`verify-release` Subcommand** — Validates version parity across all 3 files, checks Multi-User Safe SW rules (`skipWaiting: false`, no forced `window.location.reload()` in `onNeedRefresh`), and checks whether Order/Resolusi workflow changes require an FAQ update in `src/data/initialStoreFaq.ts`:
   ```bash
   node tools/bump_version.cjs verify-release --output <path/to/release_verify.json>
   ```

## Workflow

### 1. Check Role-Aware FAQ Synchronization
- If any feature, button, modal, or workflow changed in `ManualShipmentTab.tsx`, `AlterationRepairTab.tsx`, or `ReturBarangTab.tsx`, review and update [`src/data/initialStoreFaq.ts`](file:///d:/Antigravity/WMS%20Inventory/src/data/initialStoreFaq.ts) first.
- Strictly maintain **Store vs. Admin perspective** (never instruct Store PICs to click Admin-only buttons).

### 2. WMS Standard SemVer Decision Matrix (`tools/bump_version.cjs bump`)
Semua agen coding (**Antigravity & AI Studio**) WAJIB menentukan level bump secara objektif menggunakan standar **SemVer 2.0.0 + Conventional Commits + Product Architecture Gates** berikut (bukan menebak):

| Level Bump | Tag Commit / CLI | Kriteria Wajib (Minimal 1 Terpenuhi) | Contoh Nyata WMS |
| :--- | :--- | :--- | :--- |
| **`PATCH`** (`vX.Y.Z+1`) | `fix`, `perf`, `style`, `refactor`, `chore`, `docs`, `hotfix` (`--type patch`, default) | Bug fix, perbaikan rumus/klasifikasi/sinkronisasi, optimasi performa/egress/timeout, penambahan index SQL, polish UI/copywriting minor, atau update docs/skill — **tanpa** menambah kemampuan baru bagi pengguna. | Fix `57014` timeout scan packing, fix klasifikasi alasan batal, relabel area `log_produk`, tweak spacing tombol. |
| **`MINOR`** (`vX.Y+1.0`) | `feat` (`--type minor` / `--minor`) | Menambah **≥ 1 kemampuan baru yang langsung terasa pengguna** (modul, halaman, tab, modal aksi, mode tampilan, filter, ekspor, format cetak, otomasi WA/Email/AI tool) **ATAU** menambah tabel/kolom/konfigurasi DB secara *additive* (*backwards-compatible*). Mereset `patch` ke `0`. | Tambah tab `Analisa` YoY, shortcut Copas/CSV massal, export Excel baru, kolom `GEDUNG` & filter qty ala Excel. |
| **`MAJOR`** (`vX+1.0.0`) | `feat!`, `arch!`, `BREAKING CHANGE` (`--type major` / `--major`) | Memenuhi **≥ 1 dari 4 Trigger Arsitektur**: (1) **Core Schema / Auth / RBAC Overhaul** pada tabel inti (`karyawan`/`users`, `log_produk`, `picking_list`, `online_orders`) atau isolasi hak akses lintas modul; (2) **Infrastructure / Domain Topology Shift** (tambah database Supabase baru, migrasi single→multi-gedung, atau menaikkan `minSupportedVersion`); (3) **Global UI / Navigation Paradigm Redesign** di mayoritas modul; (4) **Product Generation Milestone / Minor Roll-up** (penyelesaian 1 PRD besar lintas modul atau angka `minor` melampaui `.50` yang menandai generasi produk baru). | Migrasi Multi-Supabase (B/C), Multi-Gedung 2D/3D + ATP/Staging, perombakan UI Tampilan global, atau Plan #8 Enterprise RBAC & 3-Gedung. |

- **Aturan Eksekusi Agen (Governance Rule)**:
  - **`PATCH` & `MINOR`**: dieksekusi otomatis oleh agen sesuai matriks di atas.
  - **`MAJOR`**: setiap kali task/PRD memenuhi salah satu dari 4 Trigger Arsitektur, agen **WAJIB proaktif menandai dan mengusulkan `--major` ke user** sebelum push (atau langsung mengeksekusi bila user sudah menyetujui).
- **Release Notes Segar & Monotonic `versionCode`**:
  - Setiap pemanggilan `tools/bump_version.cjs bump` wajib menyertakan `--title` dan `--notes` baru yang spesifik (unik dari rilis sebelumnya).
  - `versionCode` selalu `major * 10000 + minor * 100 + patch`.
- **WMS Architectural Generation Ledger**:
  - **V1** (`pra-v2.0`): Prototipe awal berbasis Google Sheets / GAS & scan WA dasar.
  - **V2** (`v2.0`–`v2.40`): WMS inti berbasis Supabase (`log_produk` ledger, PWA Scanner, SO, Putaway, Pengecekan SJ, Manual Shipment, Retur, HR/Payroll dasar, Live Chat, Asisten AI).
  - **V3** (`v2.42`–`v2.63`): Era Omnichannel & Multi-Database (**Supabase B** `online_orders`, Universal Packing & Handover, Zero-Tolerance Egress).
  - **V4** (`v4.0.0` — aktif): Era Multi-Gedung 2D/3D, ATP/Staging & Atomic Hard-Lock RPC, **Supabase C** BI Analytics & Balancing Stok + YoY, SemVer Decision Matrix, serta Minimalist Appearance Engine.
  - **V5** *(roadmap — Plan #8)*: Enterprise RBAC End-to-End, struktur data karyawan & isolasi scope (`self`/`warehouse`/`all`), roster multi-gedung & GPS dinamis.
- Confirm that `package.json`, `src/config/appVersion.ts`, and `public/version.json` all share the exact new `version`, `versionCode`, and `buildHash`.

### 3. Enforce Multi-User Safe OTA Rules (`tools/bump_version.cjs verify-release`)
- **Zero Forced-Reload Mid-Work & Background Update Preparation**:
  - Mengklik tombol **"Perbarui"** pada widget atau modal WAJIB memanggil `prepareUpdateInBackground()`, BUKAN `window.location.reload()`.
  - Widget langsung berganti status hijau (`✅ Tersimpan`) dan bundel baru di-cache di background tanpa me-reload layar aktif pengguna.
  - [`vite.config.ts`](file:///d:/Antigravity/WMS%20Inventory/vite.config.ts) MUST maintain `registerType: 'prompt'`, `workbox.skipWaiting: false`, and `workbox.clientsClaim: false`.
  - [`src/main.tsx`](file:///d:/Antigravity/WMS%20Inventory/src/main.tsx) (`onNeedRefresh`) and [`src/services/appUpdateService.ts`](file:///d:/Antigravity/WMS%20Inventory/src/services/appUpdateService.ts) (`controllerchange`) MUST NEVER trigger an unprompted `window.location.reload()` while a user is typing in a form or scanning barcodes.
- **Automatic Seamless Update on Safe Main-Menu Navigation & Full Workspace Restoration**:
  - In [`src/App.tsx`](file:///d:/Antigravity/WMS%20Inventory/src/App.tsx) (`handleSelectPage`), when a user switches top-level menus via the Sidebar and `appUpdateManager.hasPendingUpdate()` is `true` (with no unsaved staging barcode scans in `wms_active_staging_scans`), the target page + full Desktop layout are saved and `appUpdateManager.applyUpdate()` reloads directly into the new menu on the latest version.
  - **No Reload Between Already-Open Desktop Tabs**: On Desktop (`>= 1024px`), switching between tabs that are already open in `openDesktopTabs` does NOT trigger `applyUpdate()` reload so multitasking stays uninterrupted.
  - **Seamless Workspace State Preservation (`src/utils/workspaceState.ts`)**: `wms_workspace_state_v1` in `localStorage` (0-byte egress, isolated per `username`, cleared on logout) saves and restores `activePage` (even on root `/` PWA launch), Desktop `openDesktopTabs`, Desktop Split `companionPage`, and active sub-tabs across 8 multi-tab views (`PeminjamanView`, `PesananSayaView`, `InventoryView`, `LoadingDockView`, `PusatResolusiView`, `HrRekapView`, `PresensiView`, `LemburCutiView`). A short-lived `sessionStorage` marker (`wms_post_update_restored_v1`) displays a post-reload confirmation toast without violating `clearCacheAndReload()`.
  - **Mobile Isolation (`< 1024px`)**: Restore ONLY the single active page + its saved sub-tab; NEVER restore multiple background Desktop tabs or `companionPage` on mobile viewports.
- **1-Click Manual Update & 100% Login Session Preservation**:
  - Never use multi-step simulated download progress bars (`setInterval`).
  - Applying an update or clearing cache (`clearCacheAndReload`) MUST preserve `localStorage` session tokens (`wms_session_token`, `wms_user_role`, `wms_user_permissions`, `wms_user_store_code`, `wms_active_staging_scans`).

- **Owner-Only Release Notes Visibility (`isWarehouseAccountOnly`)**:
  - Bagian **Catatan Rilis Terbaru** (`releaseTitle`, `releaseNotes`) dan **Riwayat Pembaruan Sebelumnya** (`VERSION_HISTORY`) di `src/components/common/AppUpdateModal.tsx` **HANYA boleh ditampilkan** jika `isWarehouseAccountOnly(session)` bernilai `true` (akun owner `@warehouse`).
  - Seluruh akun non-owner (Admin lain, Staff Gudang, Picker, Packing, Produksi, HR, Store) tetap dapat melihat versi aktif/terbaru, tombol Perbarui/Background/Reset PWA, & Kelola Cache tanpa melihat isi catatan rilis. Tooltip di `AppUpdateFloatingWidget.tsx` juga wajib menyesuaikan peran.

### 4. Auto-Heal & Deploy
- If `verify-release` reports any version drift or `skipWaiting: true` hazard, auto-heal it immediately, run `npm run build`, commit all 3 version files with the code changes, and push to `origin/main`.

## Rate Limiting

- Local CLI commands (`bump` and `verify-release`) operate purely on local workspace files with zero external network calls.
- Client-side update checks (`/version.json?t=...` in [`src/services/appUpdateService.ts`](file:///d:/Antigravity/WMS%20Inventory/src/services/appUpdateService.ts)) enforce a minimum **60-second throttle** (`lastAutoCheckMs`) on automatic checks (`visibilitychange` / boot) and a **10-minute background interval** to prevent server/CDN request spikes across dozens of active devices.

## Common Mistakes

1. **Modifying only `package.json` or `src/config/appVersion.ts` manually**: Always use `node tools/bump_version.cjs` so `package.json`, `src/config/appVersion.ts` (including `VERSION_HISTORY`), and `public/version.json` never drift out of sync.
2. **Enabling `skipWaiting: true` or calling `window.location.reload()` in `onNeedRefresh`**: This causes active Store and Warehouse users to lose unsaved form inputs mid-work whenever a new deployment finishes on Vercel.
3. **Clearing `localStorage` during cache reset**: `clearCacheAndReload()` must only clear Service Worker registrations, `caches` (CacheStorage), and `sessionStorage`—never `localStorage`, which holds the user's active login session and offline staging scans.
