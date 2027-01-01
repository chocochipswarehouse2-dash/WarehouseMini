---
name: wms-activity-log-guardrails
description: Arsitektur, invarian akses ketat Warehouse & Admin Warehouse, Detail Snapshot (Purge/Hapus/SO + Supabase C Gzip > 100 baris), buffered batch write, 0-egress idle, dan checklist regresi untuk Sistem Log Aktivitas Terpadu WMS (activityLogService.ts, ActivityLogView, ActivityHistoryDrawer, EntityLifecycleTimeline, ActivityDiffViewer, tools/sql/wms_activity_logs.sql).
---

# WMS Activity Log Guardrails

**WAJIB DIBACA & DIPERBARUI** setiap kali menambah, mengubah, atau mengaudit pencatatan riwayat perubahan lintas modul WMS.

---

## 1. Arsitektur & Isolasi Egress (Zero-Tolerance Egress)

- **Database Utama**: **Supabase B** (`vxongwtxmhjixhzeoidp`, tabel `public.wms_activity_logs`, DDL: `tools/sql/wms_activity_logs.sql`) via `fulfilmentSupabaseFetch` agar tidak membebani kuota maupun performa Supabase A.
- **Fallback Zero-Downtime**: Jika tabel SQL Supabase B belum dijalankan (`isFulfilmentMissingTableError` / HTTP 404), `missingTableInSession` di-cache per sesi agar tidak spam 404, dan log otomatis disimpan sementara di `wms_system_docs` (`wms_activity_logs_fallback_v1`, cap 500 baris terbaru).
- **Buffered Batch Write Queue (`activityLogService.ts`)**:
  - Event dikumpulkan di antrean memori client: debounce **`2.500ms`** (`450ms` untuk `severity: 'critical'` / `has_detail_snapshot`), flush paksa saat **`>= 15`** item, dan auto-flush saat `visibilitychange` (`hidden`) / `pagehide` memakai `fetch(..., { keepalive: true })`.
  - 100% *fire-and-forget* — error pencatatan log **tidak boleh** memperlambat atau menggagalkan transaksi utama pengguna.
- **Strict Read-On-Demand (0 Byte Idle)**:
  - **DILARANG** menambah auto-fetch saat boot, polling interval, atau Realtime subscription untuk `wms_activity_logs`.
  - Query daftar (`fetchActivityLogs`) **WAJIB** memakai `ACTIVITY_LIST_SELECT_COLS` (tanpa kolom `detail_snapshot`), keyset pagination (`created_at=lt.<cursor>&limit=35`), SWR memori `30s`, dan *in-flight deduplication*.
- **Tanpa Duplikasi Ledger Fisik (`log_produk`)**:
  - Scan barcode `#IN`/`#OUT`/`#SO` per-SKU tetap menjadi domain `log_produk`.
  - `wms_activity_logs` hanya mencatat perubahan bisnis, status/tahap, persetujuan, edit/hapus, purge, serta 1 baris ringkasan batch.

---

## 2. Detail Snapshot (`Purge Lokasi`, `Hapus`, `Approve/Undo SO`)

- Kolom `detail_snapshot` (JSONB) **tidak** di-`SELECT` saat load daftar log.
- Baru ditarik **1 baris** on-demand via `fetchActivityLogDetailSnapshot(row)` saat pengguna membuka rincian kejadian.
- **Batas Inline**: `MAX_INLINE_SNAPSHOT_ROWS = 100`.
  - `<= 100` baris: tersimpan penuh di `detail_snapshot`.
  - `> 100` baris: 100 baris teratas (qty terbesar) tampil inline, dan **100% daftar utuh** diunggah terkompresi `.json.gz` ke **Supabase C** (`analytics-blobs/activity-snapshots/<id>.json.gz`).
- Tersedia tombol **`Export CSV`** / **`Unduh Lengkap (CSV)`** lewat `downloadActivitySnapshotCsv`.

---

## 3. Akses Default Ketat (`Warehouse` & `Admin Warehouse`)

- Tiga izin baru di `PERMISSION_GROUPS` (`g_ops_audit`) **WAJIB** tetap berada di `OPT_IN_ONLY_PERMISSION_KEYS` (`src/services/permissions.ts`) agar **TIDAK** otomatis ikut ter-spread ke role preset lain (termasuk `Superadmin`/`All`/`Manager`/`Operator`/`Store`/`CS`/`Packing`/`HR`):
  - `menu_ops_activity_log`
  - `action_view_module_activity_drawer`
  - `action_view_hr_activity_log`
- `canAccessPage(session, 'log_aktivitas')` **WAJIB** diperiksa **sebelum** `if (isSuperadmin(session)) return true;` (pola `sop_workflow`).
- Default aktif (`isWarehouseOrAdminWarehouseDefault`) hanya untuk akun **Warehouse** (`warehouse`, `chocochips.warehouse2@gmail.com`, `nik === 'wh0001'`) dan **Admin Warehouse** (`chocoadm`, `admin`, `admin2`, `adminwarehouse`, `admin_warehouse`, atau role `admin warehouse`/`head warehouse`/`spv warehouse`).
- Akun lain tertutup sampai diaktifkan manual oleh pengelola melalui Menu Pengaturan Pengguna.

---

## 4. Redaksi Data Sensitif & Anti-TDZ

- `computeActivityDiff` & `sanitizeChangesMap` **WAJIB** menyamarkan field sensitif (`/password|passwd|pin|token|secret|api_?key|auth_?code|salt|hash/i`) menjadi `['[DISEMBUNYIKAN]', '[DIPERBARUI]']`.
- Metadata modul/aksi di `src/components/activity/*` harus selalu dibaca lewat fungsi getter (`getActivityModuleMeta`, `getActivityActionMeta`, `getAllActivityModules`) di dalam komponen/`useMemo` — **DILARANG** membuat `new Map(...)` di level atas modul komponen agar aman dari *circular-chunk TDZ*.
- Seluruh halaman utama di `App.tsx` di-import statis (Zero-Chunk-Error policy).

---

## 5. Checklist Regresi

- [ ] Tidak ada query `GET` ke `wms_activity_logs` saat login/idle/pindah halaman biasa.
- [ ] `ACTIVITY_LIST_SELECT_COLS` tidak pernah memuat `detail_snapshot`.
- [ ] Tiga permission `g_ops_audit` tetap berada di `OPT_IN_ONLY_PERMISSION_KEYS`.
- [ ] Field password/PIN/token tidak pernah tersimpan di `changes`/`meta`/`summary`.
- [ ] Aksi **Purge Lokasi** menyimpan daftar `Lokasi | SKU | Nama Produk | Size | Qty Dihapus → 0` (`sisa_stok`).
- [ ] Build (`npm run build`), lint (`npm run lint`), UI audit, dan perf audit lulus dengan `0 HIGH/CRITICAL`.
