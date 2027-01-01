/**
 * =============================================================================
 * ACTIVITY LOG SERVICE — SISTEM LOG AKTIVITAS TERPADU LINTAS MODUL WMS
 * =============================================================================
 * Kepatuhan Zero-Tolerance Egress & Log Ingestion (`GEMINI.md` §2):
 *  - Isolasi Utama: Supabase B (`wms_activity_logs`) via `fulfilmentSupabaseFetch`.
 *  - Fallback Otomatis: `wms_system_docs` (`wms_activity_logs_fallback_v1`, cap 500)
 *    bila tabel SQL Supabase B belum dijalankan (missing-table di-cache per sesi).
 *  - Write-Mostly (Buffered Batch Queue):
 *      debounce 2.500ms (450ms untuk critical / detail_snapshot),
 *      maks 15 item per POST, auto-flush `visibilitychange`/`pagehide` keepalive.
 *  - Diff-Only Payload (`computeActivityDiff`):
 *      hanya menyimpan field yang berubah, redaksi otomatis field sensitif
 *      (password/pin/token/secret), potong teks > 160 karakter.
 *  - Detail Snapshot (`detail_snapshot`):
 *      menyimpan daftar produk saat Purge Lokasi / Hapus Massal / Approve SO
 *      (inline maks 100 baris; > 100 baris diarsipkan `.json.gz` ke Supabase C
 *      bucket `analytics-blobs/activity-snapshots/<id>.json.gz`).
 *  - Strict Read-On-Demand:
 *      NOL auto-fetch saat boot, NOL polling, NOL realtime.
 *      Query daftar mengecualikan kolom `detail_snapshot` & memakai keyset pagination.
 *  - Append-Only: tidak ada fungsi UPDATE atau DELETE untuk baris log.
 */

import { ActivePage, UserSession } from '../types';
import {
  fulfilmentSupabaseFetch,
  getFulfilmentSupabaseConfig,
  isFulfilmentMissingTableError,
} from './onlineFulfilmentService';
import { getSystemDocs, saveSystemDoc } from './supabase';
import {
  compressJsonToGzipBlob,
  downloadJsonFromAnalyticsStorage,
  uploadBlobToAnalyticsStorage,
} from './balancingAnalyticsService';
import { canViewHrActivityLog } from './permissions';

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

export type ActivityModuleKey =
  | 'pesanan'
  | 'resolusi'
  | 'inventory'
  | 'pengiriman'
  | 'produksi'
  | 'peminjaman'
  | 'hr'
  | 'sistem';

export type ActivityActionType =
  | 'create'
  | 'update'
  | 'status'
  | 'approve'
  | 'delete'
  | 'bulk'
  | 'print';

export type ActivitySeverity = 'info' | 'warning' | 'critical';
export type ActivityVisibilityScope = 'global' | 'store_own' | 'hr_sensitive';

export type ActivityDiffEntry = [string, string];

export interface ActivitySnapshotItem {
  lokasi?: string;
  sku?: string;
  nama_produk?: string;
  size?: string;
  qty_before?: number;
  qty_after?: number;
  selisih?: number;
  keterangan?: string;
  [key: string]: unknown;
}

export interface ActivitySnapshotColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  mono?: boolean;
}

export interface ActivityDetailSnapshot {
  kind: 'purge_lokasi' | 'delete_items' | 'so_adjustment' | 'batch_summary' | 'custom';
  title: string;
  columns: ActivitySnapshotColumn[];
  rows: ActivitySnapshotItem[];
  total_rows: number;
  total_qty?: number;
  truncated?: boolean;
}

export interface ActivityLogRecord {
  id: string;
  created_at: string;
  actor_username: string;
  actor_name: string;
  actor_role: string;
  module: ActivityModuleKey;
  sub_module?: string | null;
  action: ActivityActionType;
  severity: ActivitySeverity;
  visibility_scope: ActivityVisibilityScope;
  store_code?: string | null;
  entity_type: string;
  entity_id: string;
  entity_label?: string | null;
  stage_from?: string | null;
  stage_to?: string | null;
  summary: string;
  changes: Record<string, ActivityDiffEntry>;
  meta: Record<string, unknown>;
  has_detail_snapshot: boolean;
  detail_snapshot?: ActivityDetailSnapshot | null;
  archive_snapshot_path?: string | null;
}

export interface RecordActivityInput {
  module: ActivityModuleKey;
  subModule?: string;
  action: ActivityActionType;
  severity?: ActivitySeverity;
  visibilityScope?: ActivityVisibilityScope;
  storeCode?: string | null;
  entityType: string;
  entityId: string;
  entityLabel?: string;
  stageFrom?: string;
  stageTo?: string;
  summary: string;
  changes?: Record<string, ActivityDiffEntry>;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  fieldLabels?: Record<string, string>;
  meta?: Record<string, unknown>;
  itemsSnapshot?: ActivitySnapshotItem[];
  snapshotKind?: ActivityDetailSnapshot['kind'];
  snapshotTitle?: string;
  snapshotColumns?: ActivitySnapshotColumn[];
  actorOverride?: { username?: string; name?: string; role?: string };
}

export interface ActivityFetchOptions {
  module?: ActivityModuleKey | 'all';
  action?: ActivityActionType | 'all';
  criticalOnly?: boolean;
  entityId?: string;
  entityType?: string;
  search?: string;
  dateFrom?: string; // ISO date YYYY-MM-DD
  dateTo?: string; // ISO date YYYY-MM-DD
  cursorCreatedAt?: string;
  limit?: number;
  forceRefresh?: boolean;
}

export interface ActivityFetchResult {
  items: ActivityLogRecord[];
  hasMore: boolean;
  nextCursor: string | null;
  source: 'supabase_b' | 'fallback';
  fetchedAt: string;
}

export interface ActivityModuleMeta {
  key: ActivityModuleKey;
  label: string;
  shortLabel: string;
}

export interface ActivityActionMeta {
  key: ActivityActionType;
  label: string;
  tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
}

// =============================================================================
// CONSTANTS & METADATA GETTERS (TDZ-SAFE FUNCTIONS)
// =============================================================================

const TABLE_NAME = 'wms_activity_logs';
const FALLBACK_DOC_KEY = 'wms_activity_logs_fallback_v1';
const FALLBACK_MAX_ROWS = 500;
const MAX_INLINE_SNAPSHOT_ROWS = 100;
const MAX_TEXT_VALUE_LEN = 160;
const FLUSH_DEBOUNCE_NORMAL_MS = 2500;
const FLUSH_DEBOUNCE_URGENT_MS = 450;
const FLUSH_MAX_BATCH = 15;
const READ_SWR_MS = 30 * 1000;
const DEFAULT_PAGE_LIMIT = 35;

export const ACTIVITY_LIST_SELECT_COLS = [
  'id',
  'created_at',
  'actor_username',
  'actor_name',
  'actor_role',
  'module',
  'sub_module',
  'action',
  'severity',
  'visibility_scope',
  'store_code',
  'entity_type',
  'entity_id',
  'entity_label',
  'stage_from',
  'stage_to',
  'summary',
  'changes',
  'meta',
  'has_detail_snapshot',
  'archive_snapshot_path',
].join(',');

export const ACTIVITY_LOGS_SQL_SETUP_HINT = 'tools/sql/wms_activity_logs.sql';

const SENSITIVE_FIELD_REGEX = /password|passwd|pin|token|secret|api_?key|auth_?code|salt|hash/i;

export function getAllActivityModules(): ActivityModuleMeta[] {
  return [
    { key: 'pesanan', label: 'Pesanan & Fulfilment', shortLabel: 'Pesanan' },
    { key: 'resolusi', label: 'Pusat Resolusi & Store', shortLabel: 'Resolusi' },
    { key: 'inventory', label: 'Inventory & Stock Opname', shortLabel: 'Inventory' },
    { key: 'pengiriman', label: 'Pengiriman & Penerimaan', shortLabel: 'Pengiriman' },
    { key: 'produksi', label: 'Produksi, QC & Trello', shortLabel: 'Produksi' },
    { key: 'peminjaman', label: 'Peminjaman & Display Live', shortLabel: 'Peminjaman' },
    { key: 'hr', label: 'HR, Presensi & Payroll', shortLabel: 'HR & Gaji' },
    { key: 'sistem', label: 'Administrasi & Sistem', shortLabel: 'Sistem' },
  ];
}

export function getActivityModuleMeta(key: string | null | undefined): ActivityModuleMeta {
  const all = getAllActivityModules();
  return all.find((m) => m.key === key) || { key: 'sistem', label: 'Administrasi & Sistem', shortLabel: 'Sistem' };
}

export function getAllActivityActions(): ActivityActionMeta[] {
  return [
    { key: 'create', label: 'Tambah', tone: 'info' },
    { key: 'update', label: 'Edit Data', tone: 'warning' },
    { key: 'status', label: 'Ubah Status', tone: 'info' },
    { key: 'approve', label: 'Setujui / Undo', tone: 'warning' },
    { key: 'bulk', label: 'Ringkasan Batch', tone: 'neutral' },
    { key: 'print', label: 'Cetak / Export', tone: 'neutral' },
    { key: 'delete', label: 'Hapus', tone: 'danger' },
  ];
}

export function getActivityActionMeta(action: string | null | undefined): ActivityActionMeta {
  const all = getAllActivityActions();
  return all.find((a) => a.key === action) || { key: 'update', label: String(action || 'Aksi'), tone: 'neutral' };
}

export function getActivityModuleForPage(page: ActivePage | string | null | undefined): ActivityModuleKey | 'all' {
  switch (page) {
    case 'pesanan_saya':
    case 'manual_shipment':
    case 'packing':
    case 'loading_dock':
    case 'picking_tasks':
      return 'pesanan';
    case 'pusat_resolusi':
      return 'resolusi';
    case 'inventory':
    case 'stock_opname':
    case 'operasi_stok':
    case 'scanner':
    case 'mutasi_log':
    case 'balancing_analytics':
      return 'inventory';
    case 'pengiriman':
    case 'csv_distribusi':
    case 'penerimaan_barang':
      return 'pengiriman';
    case 'produksi':
    case 'penerimaan':
    case 'perbaikan':
    case 'trello_up':
      return 'produksi';
    case 'peminjaman':
      return 'peminjaman';
    case 'karyawan':
    case 'presensi':
    case 'roster_shift':
    case 'lembur_cuti':
    case 'hr_approval':
    case 'hr_rekap':
      return 'hr';
    case 'rekap_tagihan_jne':
    case 'katalog_produk':
    case 'cetak_label':
    case 'cetak_barcode':
    case 'csv_barcode':
    case 'agenda':
    case 'roadmap':
    case 'sop_workflow':
    case 'pengaturan_sistem':
    case 'supabase_migration':
    case 'live_chat':
      return 'sistem';
    default:
      return 'all';
  }
}

export function getActivityFieldLabel(fieldKey: string): string {
  const labels: Record<string, string> = {
    status: 'Status',
    wms_status: 'Status Pesanan',
    no_resi: 'No. Resi',
    tracking_no: 'No. Resi',
    alamat_tujuan: 'Alamat Tujuan',
    nama_penerima: 'Penerima',
    no_hp: 'No. HP',
    ekspedisi: 'Ekspedisi',
    kurir: 'Kurir',
    catatan: 'Catatan',
    notes: 'Catatan',
    notes_paket: 'Catatan Paket',
    no_sj_dealpos: 'No. SJ DealPOS',
    no_sj: 'No. SJ',
    batch_id: 'Batch',
    qty: 'Qty',
    qty_req: 'Qty Diminta',
    qty_picked: 'Qty Diambil',
    qty_diterima: 'Qty Diterima',
    qty_nota: 'Qty Nota',
    lokasi: 'Lokasi',
    area: 'Area',
    sku: 'SKU',
    total_qty: 'Total Qty',
    total_sku: 'Total SKU',
    total_koli: 'Total Koli',
    dikirim_oleh: 'Driver / Pengirim',
    no_polisi: 'No. Polisi',
    tanggal_kirim: 'Tanggal Kirim',
    jadwal_kirim: 'Jadwal Kirim',
    role: 'Peran',
    divisi: 'Divisi',
    is_active: 'Status Aktif',
    gaji_pokok: 'Gaji Pokok',
    rate_lembur: 'Rate Lembur',
    durasi_jam: 'Durasi (Jam)',
    total_lembur: 'Total Lembur',
    alasan: 'Alasan',
    tgl_mulai: 'Tanggal Mulai',
    tgl_selesai: 'Tanggal Selesai',
    produk_pengganti: 'Produk Pengganti',
    password: 'Password',
    pin: 'PIN',
  };
  const clean = String(fieldKey || '').trim();
  if (labels[clean]) return labels[clean];
  return clean
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// =============================================================================
// SESSION ACTOR REGISTRY
// =============================================================================

let activeSessionRef: UserSession | null = null;

export function setActivityLogActor(session: UserSession | null): void {
  activeSessionRef = session;
}

export function getActiveActivitySession(): UserSession | null {
  return activeSessionRef;
}

function resolveCurrentActor(override?: { username?: string; name?: string; role?: string }): {
  username: string;
  name: string;
  role: string;
} {
  if (override?.username) {
    return {
      username: String(override.username).trim(),
      name: String(override.name || override.username).trim(),
      role: String(override.role || 'User').trim(),
    };
  }
  if (activeSessionRef) {
    return {
      username: String(activeSessionRef.username || 'system').trim(),
      name: String(activeSessionRef.name || activeSessionRef.username || 'Sistem').trim(),
      role: String(activeSessionRef.role || 'User').trim(),
    };
  }
  try {
    const lsU = localStorage.getItem('wms_user_username') || '';
    const lsN = localStorage.getItem('wms_user_name') || lsU;
    const lsR = localStorage.getItem('wms_user_role') || 'User';
    if (lsU) return { username: lsU, name: lsN, role: lsR };
  } catch {}
  return { username: 'system', name: 'Sistem', role: 'System' };
}

// =============================================================================
// SAFE DIFF & SANITIZATION HELPERS
// =============================================================================

function generateUuidV4(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatDiffValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '(kosong)';
  if (typeof val === 'boolean') return val ? 'Ya' : 'Tidak';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0';
  let str = '';
  if (typeof val === 'string') {
    str = val.trim();
  } else {
    try {
      str = JSON.stringify(val);
    } catch {
      str = String(val);
    }
  }
  if (!str) return '(kosong)';
  if (str.length > MAX_TEXT_VALUE_LEN) {
    return `${str.slice(0, MAX_TEXT_VALUE_LEN)}…`;
  }
  return str;
}

export function sanitizeChangesMap(
  raw: Record<string, ActivityDiffEntry> | undefined | null
): Record<string, ActivityDiffEntry> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, ActivityDiffEntry> = {};
  let count = 0;
  for (const [k, pair] of Object.entries(raw)) {
    if (count >= 25) break;
    if (SENSITIVE_FIELD_REGEX.test(k)) {
      out[k] = ['[DISEMBUNYIKAN]', '[DIPERBARUI]'];
      count++;
      continue;
    }
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const beforeStr = formatDiffValue(pair[0]);
    const afterStr = formatDiffValue(pair[1]);
    if (beforeStr === afterStr) continue;
    out[k] = [beforeStr, afterStr];
    count++;
  }
  return out;
}

export function computeActivityDiff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
  fieldLabels?: Record<string, string>
): Record<string, ActivityDiffEntry> {
  const b = before && typeof before === 'object' ? before : {};
  const a = after && typeof after === 'object' ? after : {};
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]));
  const diff: Record<string, ActivityDiffEntry> = {};
  let count = 0;

  for (const key of keys) {
    if (count >= 25) break;
    if (key === 'updated_at' || key === 'created_at' || key === 'id') continue;
    const oldVal = b[key];
    const newVal = a[key];

    if (SENSITIVE_FIELD_REGEX.test(key)) {
      if (String(oldVal ?? '') !== String(newVal ?? '')) {
        const label = fieldLabels?.[key] || key;
        diff[label] = ['[DISEMBUNYIKAN]', '[DIPERBARUI]'];
        count++;
      }
      continue;
    }

    const oldStr = formatDiffValue(oldVal);
    const newStr = formatDiffValue(newVal);
    if (oldStr !== newStr) {
      const label = fieldLabels?.[key] || key;
      diff[label] = [oldStr, newStr];
      count++;
    }
  }
  return diff;
}

function defaultColumnsForKind(kind: ActivityDetailSnapshot['kind']): ActivitySnapshotColumn[] {
  if (kind === 'so_adjustment') {
    return [
      { key: 'lokasi', label: 'Lokasi', mono: true },
      { key: 'sku', label: 'SKU', mono: true },
      { key: 'nama_produk', label: 'Nama Produk' },
      { key: 'size', label: 'Size', mono: true },
      { key: 'qty_before', label: 'Stok Sistem', align: 'right', mono: true },
      { key: 'qty_after', label: 'Scan Fisik', align: 'right', mono: true },
      { key: 'selisih', label: 'Selisih', align: 'right', mono: true },
    ];
  }
  if (kind === 'purge_lokasi') {
    return [
      { key: 'lokasi', label: 'Lokasi', mono: true },
      { key: 'sku', label: 'SKU', mono: true },
      { key: 'nama_produk', label: 'Nama Produk' },
      { key: 'size', label: 'Size', mono: true },
      { key: 'qty_before', label: 'Qty Dihapus', align: 'right', mono: true },
      { key: 'qty_after', label: 'Qty Akhir', align: 'right', mono: true },
    ];
  }
  return [
    { key: 'sku', label: 'Kode / SKU', mono: true },
    { key: 'nama_produk', label: 'Nama / Ringkasan' },
    { key: 'size', label: 'Size', mono: true },
    { key: 'qty_before', label: 'Qty Sebelum', align: 'right', mono: true },
    { key: 'keterangan', label: 'Keterangan' },
  ];
}

// =============================================================================
// INTERNAL STATE: MISSING-TABLE CACHE, BUFFERED WRITE QUEUE, SWR READ CACHE
// =============================================================================

let missingTableInSession = false;
let lastObservedSource: 'supabase_b' | 'fallback' = 'supabase_b';

const pendingQueue: ActivityLogRecord[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let isFlushing = false;
let lifecycleListenersRegistered = false;

interface SwrCacheEntry {
  result: ActivityFetchResult;
  fetchedAt: number;
}
const readSwrCache = new Map<string, SwrCacheEntry>();
const inflightReadMap = new Map<string, Promise<ActivityFetchResult>>();
const detailSnapshotCache = new Map<string, { detail: ActivityDetailSnapshot | null; archivePath: string | null }>();

function invalidateReadCache(): void {
  readSwrCache.clear();
}

function registerLifecycleFlushListeners(): void {
  if (lifecycleListenersRegistered || typeof window === 'undefined') return;
  lifecycleListenersRegistered = true;

  const flushKeepalive = () => {
    if (pendingQueue.length === 0) return;
    const batch = pendingQueue.splice(0, FLUSH_MAX_BATCH);
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (missingTableInSession) {
      void writeBatchToFallback(batch);
      return;
    }
    try {
      const { url, key } = getFulfilmentSupabaseConfig();
      if (!url || !key) return;
      void fetch(`${url}/rest/v1/${TABLE_NAME}`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(batch),
        keepalive: true,
      }).catch(() => {});
    } catch {}
  };

  window.addEventListener('pagehide', flushKeepalive);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushKeepalive();
  });
}

async function readFallbackDocRows(): Promise<ActivityLogRecord[]> {
  try {
    const docs = await getSystemDocs(FALLBACK_DOC_KEY, true);
    const content = Array.isArray(docs) && docs[0]?.content ? docs[0].content : '';
    if (!content) return [];
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? (parsed as ActivityLogRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeBatchToFallback(batch: ActivityLogRecord[]): Promise<void> {
  if (!batch.length) return;
  try {
    const existing = await readFallbackDocRows();
    const merged = [...batch, ...existing]
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, FALLBACK_MAX_ROWS);
    await saveSystemDoc({
      section_id: FALLBACK_DOC_KEY,
      content: JSON.stringify(merged),
      updated_by: batch[0]?.actor_username || 'system',
      updated_at: new Date().toISOString(),
    });
    lastObservedSource = 'fallback';
  } catch {}
}

async function uploadLargeSnapshotToSupabaseC(
  logId: string,
  snapshot: ActivityDetailSnapshot,
  fullRows: ActivitySnapshotItem[]
): Promise<string | null> {
  try {
    const payload = { ...snapshot, rows: fullRows, truncated: false, total_rows: fullRows.length };
    const { blob, isGzip } = await compressJsonToGzipBlob(payload);
    const ext = isGzip ? 'json.gz' : 'json';
    const path = `activity-snapshots/${logId}.${ext}`;
    await uploadBlobToAnalyticsStorage(path, blob, isGzip);
    return path;
  } catch {
    return null;
  }
}

async function flushQueueNow(): Promise<void> {
  if (isFlushing || pendingQueue.length === 0) return;
  isFlushing = true;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  try {
    while (pendingQueue.length > 0) {
      const batch = pendingQueue.splice(0, FLUSH_MAX_BATCH);
      if (missingTableInSession) {
        await writeBatchToFallback(batch);
        continue;
      }

      try {
        await fulfilmentSupabaseFetch(TABLE_NAME, 'POST', batch, '', false);
        lastObservedSource = 'supabase_b';
      } catch (err) {
        if (isFulfilmentMissingTableError(err) || String((err as any)?.message || '').includes('404')) {
          missingTableInSession = true;
          await writeBatchToFallback(batch);
        } else {
          // Silently drop after 1 fallback attempt so operational flow never stalls
          await writeBatchToFallback(batch).catch(() => {});
        }
      }
    }
    invalidateReadCache();
  } finally {
    isFlushing = false;
  }
}

function scheduleFlush(urgent: boolean): void {
  registerLifecycleFlushListeners();
  if (pendingQueue.length >= FLUSH_MAX_BATCH) {
    void flushQueueNow();
    return;
  }
  const delay = urgent ? FLUSH_DEBOUNCE_URGENT_MS : FLUSH_DEBOUNCE_NORMAL_MS;
  if (flushTimer) {
    if (!urgent) return;
    clearTimeout(flushTimer);
  }
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushQueueNow();
  }, delay);
}

// =============================================================================
// PUBLIC WRITE API (NON-BLOCKING, FIRE-AND-FORGET)
// =============================================================================

export function recordActivity(input: RecordActivityInput): void {
  try {
    const actor = resolveCurrentActor(input.actorOverride);
    const id = generateUuidV4();
    const createdAt = new Date().toISOString();

    const changes = input.changes
      ? sanitizeChangesMap(input.changes)
      : computeActivityDiff(input.before, input.after, input.fieldLabels);

    const hasSnapshot = Array.isArray(input.itemsSnapshot) && input.itemsSnapshot.length > 0;
    let detailSnapshot: ActivityDetailSnapshot | null = null;
    let archivePath: string | null = null;

    if (hasSnapshot && input.itemsSnapshot) {
      const fullRows = [...input.itemsSnapshot];
      // Prioritize highest qty_before when truncated
      fullRows.sort((a, b) => Number(b.qty_before || 0) - Number(a.qty_before || 0));
      const totalQty = fullRows.reduce((acc, r) => acc + Math.max(0, Number(r.qty_before || 0)), 0);
      const kind = input.snapshotKind || (input.action === 'delete' ? 'delete_items' : 'custom');
      const truncated = fullRows.length > MAX_INLINE_SNAPSHOT_ROWS;
      detailSnapshot = {
        kind,
        title: input.snapshotTitle || input.summary,
        columns: input.snapshotColumns || defaultColumnsForKind(kind),
        rows: truncated ? fullRows.slice(0, MAX_INLINE_SNAPSHOT_ROWS) : fullRows,
        total_rows: fullRows.length,
        total_qty: totalQty > 0 ? totalQty : undefined,
        truncated,
      };

      if (truncated) {
        // Upload full snapshot compressed to Supabase C asynchronously before flushing row
        const rowDraft: ActivityLogRecord = {
          id,
          created_at: createdAt,
          actor_username: actor.username,
          actor_name: actor.name,
          actor_role: actor.role,
          module: input.module,
          sub_module: input.subModule || null,
          action: input.action,
          severity: input.severity || (input.action === 'delete' ? 'critical' : 'info'),
          visibility_scope: input.visibilityScope || (input.module === 'hr' ? 'hr_sensitive' : 'global'),
          store_code: input.storeCode || null,
          entity_type: input.entityType,
          entity_id: String(input.entityId || '-').slice(0, 120),
          entity_label: input.entityLabel ? String(input.entityLabel).slice(0, 120) : null,
          stage_from: input.stageFrom || null,
          stage_to: input.stageTo || null,
          summary: String(input.summary || '').slice(0, 260),
          changes,
          meta: input.meta || {},
          has_detail_snapshot: true,
          detail_snapshot: detailSnapshot,
          archive_snapshot_path: null,
        };
        void uploadLargeSnapshotToSupabaseC(id, detailSnapshot, fullRows)
          .then((uploadedPath) => {
            rowDraft.archive_snapshot_path = uploadedPath;
          })
          .finally(() => {
            pendingQueue.push(rowDraft);
            scheduleFlush(true);
          });
        return;
      }
    }

    const row: ActivityLogRecord = {
      id,
      created_at: createdAt,
      actor_username: actor.username,
      actor_name: actor.name,
      actor_role: actor.role,
      module: input.module,
      sub_module: input.subModule || null,
      action: input.action,
      severity: input.severity || (input.action === 'delete' ? 'critical' : 'info'),
      visibility_scope: input.visibilityScope || (input.module === 'hr' ? 'hr_sensitive' : 'global'),
      store_code: input.storeCode || null,
      entity_type: input.entityType,
      entity_id: String(input.entityId || '-').slice(0, 120),
      entity_label: input.entityLabel ? String(input.entityLabel).slice(0, 120) : null,
      stage_from: input.stageFrom || null,
      stage_to: input.stageTo || null,
      summary: String(input.summary || '').slice(0, 260),
      changes,
      meta: input.meta || {},
      has_detail_snapshot: Boolean(detailSnapshot),
      detail_snapshot: detailSnapshot,
      archive_snapshot_path: archivePath,
    };

    pendingQueue.push(row);
    const urgent = row.severity === 'critical' || row.has_detail_snapshot;
    scheduleFlush(urgent);
  } catch {
    // Non-blocking audit logger must never break main workflow
  }
}

export async function flushPendingActivityLogs(): Promise<void> {
  await flushQueueNow();
}

// =============================================================================
// PUBLIC READ API (STRICT ON-DEMAND, KEYSET PAGINATION, NO detail_snapshot IN LIST)
// =============================================================================

function normalizeDateBoundIso(dateStr: string, endOfDay: boolean): string {
  const clean = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  // Convert WIB date boundary to UTC ISO string
  return endOfDay ? `${clean}T23:59:59.999+07:00` : `${clean}T00:00:00.000+07:00`;
}

function buildQueryParams(options: ActivityFetchOptions, session: UserSession | null): string {
  const limit = Math.min(Math.max(1, options.limit || DEFAULT_PAGE_LIMIT), 100);
  const parts: string[] = [
    `select=${ACTIVITY_LIST_SELECT_COLS}`,
    'order=created_at.desc',
    `limit=${limit + 1}`,
  ];

  if (options.module && options.module !== 'all') {
    parts.push(`module=eq.${encodeURIComponent(options.module)}`);
  }
  if (options.action && options.action !== 'all') {
    parts.push(`action=eq.${encodeURIComponent(options.action)}`);
  }
  if (options.criticalOnly) {
    parts.push('or=(action.eq.delete,severity.eq.critical)');
  }
  if (options.entityId) {
    parts.push(`entity_id=eq.${encodeURIComponent(options.entityId)}`);
  }
  if (options.entityType) {
    parts.push(`entity_type=eq.${encodeURIComponent(options.entityType)}`);
  }
  if (options.cursorCreatedAt) {
    parts.push(`created_at=lt.${encodeURIComponent(options.cursorCreatedAt)}`);
  }
  if (options.dateFrom) {
    parts.push(`created_at=gte.${encodeURIComponent(normalizeDateBoundIso(options.dateFrom, false))}`);
  }
  if (options.dateTo) {
    parts.push(`created_at=lte.${encodeURIComponent(normalizeDateBoundIso(options.dateTo, true))}`);
  }
  if (!canViewHrActivityLog(session)) {
    parts.push('visibility_scope=neq.hr_sensitive');
  }
  if (options.search && options.search.trim()) {
    const q = options.search.trim().replace(/[(),*]/g, ' ');
    const enc = encodeURIComponent(`*${q}*`);
    if (options.criticalOnly) {
      // Combine with existing or() via and()
      parts.pop(); // remove plain criticalOnly or()
      parts.push(
        `and=(or(action.eq.delete,severity.eq.critical),or(entity_id.ilike.${enc},summary.ilike.${enc},actor_name.ilike.${enc},actor_username.ilike.${enc}))`
      );
    } else {
      parts.push(
        `or=(entity_id.ilike.${enc},summary.ilike.${enc},actor_name.ilike.${enc},actor_username.ilike.${enc})`
      );
    }
  }

  return parts.join('&');
}

function filterFallbackRows(
  rows: ActivityLogRecord[],
  options: ActivityFetchOptions,
  session: UserSession | null
): ActivityFetchResult {
  const allowHr = canViewHrActivityLog(session);
  const limit = Math.min(Math.max(1, options.limit || DEFAULT_PAGE_LIMIT), 100);
  const q = (options.search || '').trim().toLowerCase();
  const fromMs = options.dateFrom ? new Date(normalizeDateBoundIso(options.dateFrom, false)).getTime() : 0;
  const toMs = options.dateTo ? new Date(normalizeDateBoundIso(options.dateTo, true)).getTime() : Infinity;
  const cursorMs = options.cursorCreatedAt ? new Date(options.cursorCreatedAt).getTime() : Infinity;

  const filtered = rows
    .filter((r) => {
      if (!allowHr && r.visibility_scope === 'hr_sensitive') return false;
      if (options.module && options.module !== 'all' && r.module !== options.module) return false;
      if (options.action && options.action !== 'all' && r.action !== options.action) return false;
      if (options.criticalOnly && !(r.action === 'delete' || r.severity === 'critical')) return false;
      if (options.entityId && r.entity_id !== options.entityId) return false;
      if (options.entityType && r.entity_type !== options.entityType) return false;
      const ts = new Date(r.created_at).getTime();
      if (ts < fromMs || ts > toMs || ts >= cursorMs) return false;
      if (q) {
        const hay = `${r.entity_id} ${r.entity_label || ''} ${r.summary} ${r.actor_name} ${r.actor_username} ${r.module}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  const hasMore = filtered.length > limit;
  const slice = filtered.slice(0, limit).map((r) => {
    if (r.detail_snapshot) {
      detailSnapshotCache.set(r.id, {
        detail: r.detail_snapshot,
        archivePath: r.archive_snapshot_path || null,
      });
    }
    const { detail_snapshot: _drop, ...lean } = r;
    return lean;
  });

  return {
    items: slice,
    hasMore,
    nextCursor: hasMore && slice.length > 0 ? slice[slice.length - 1].created_at : null,
    source: 'fallback',
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchActivityLogs(
  options: ActivityFetchOptions,
  session: UserSession | null
): Promise<ActivityFetchResult> {
  // Flush pending local queue first so the user sees actions they just executed
  if (pendingQueue.length > 0) {
    await flushQueueNow();
  }

  const limit = Math.min(Math.max(1, options.limit || DEFAULT_PAGE_LIMIT), 100);
  const cacheKey = JSON.stringify({
    ...options,
    hr: canViewHrActivityLog(session),
    user: session?.username || '',
  });

  if (!options.forceRefresh) {
    const cached = readSwrCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < READ_SWR_MS) {
      return cached.result;
    }
    const inflight = inflightReadMap.get(cacheKey);
    if (inflight) return inflight;
  }

  const job = (async (): Promise<ActivityFetchResult> => {
    if (missingTableInSession) {
      const rows = await readFallbackDocRows();
      const res = filterFallbackRows(rows, options, session);
      readSwrCache.set(cacheKey, { result: res, fetchedAt: Date.now() });
      return res;
    }

    try {
      const qs = buildQueryParams(options, session);
      const data = await fulfilmentSupabaseFetch<ActivityLogRecord[]>(TABLE_NAME, 'GET', undefined, qs);
      const rows = Array.isArray(data) ? data : [];
      const hasMore = rows.length > limit;
      const items = rows.slice(0, limit);
      lastObservedSource = 'supabase_b';
      const result: ActivityFetchResult = {
        items,
        hasMore,
        nextCursor: hasMore && items.length > 0 ? items[items.length - 1].created_at : null,
        source: 'supabase_b',
        fetchedAt: new Date().toISOString(),
      };
      readSwrCache.set(cacheKey, { result, fetchedAt: Date.now() });
      return result;
    } catch (err) {
      if (isFulfilmentMissingTableError(err) || String((err as any)?.message || '').includes('404')) {
        missingTableInSession = true;
      }
      const rows = await readFallbackDocRows();
      const res = filterFallbackRows(rows, options, session);
      readSwrCache.set(cacheKey, { result: res, fetchedAt: Date.now() });
      return res;
    } finally {
      inflightReadMap.delete(cacheKey);
    }
  })();

  inflightReadMap.set(cacheKey, job);
  return job;
}

export async function fetchEntityActivityLogs(
  entityId: string,
  session: UserSession | null,
  entityType?: string
): Promise<ActivityFetchResult> {
  return fetchActivityLogs(
    {
      entityId,
      entityType,
      limit: 80,
      forceRefresh: true,
    },
    session
  );
}

/**
 * Mengambil detail_snapshot (daftar produk Purge/Hapus/SO) secara on-demand untuk 1 baris log saja.
 */
export async function fetchActivityLogDetailSnapshot(
  row: Pick<ActivityLogRecord, 'id' | 'has_detail_snapshot' | 'archive_snapshot_path'>
): Promise<{ detail: ActivityDetailSnapshot | null; archivePath: string | null }> {
  const cached = detailSnapshotCache.get(row.id);
  if (cached) return cached;

  if (!row.has_detail_snapshot && !row.archive_snapshot_path) {
    return { detail: null, archivePath: null };
  }

  if (missingTableInSession) {
    const rows = await readFallbackDocRows();
    const match = rows.find((r) => r.id === row.id);
    const out = {
      detail: match?.detail_snapshot || null,
      archivePath: match?.archive_snapshot_path || row.archive_snapshot_path || null,
    };
    detailSnapshotCache.set(row.id, out);
    return out;
  }

  try {
    const res = await fulfilmentSupabaseFetch<
      Array<{ id: string; detail_snapshot?: ActivityDetailSnapshot | null; archive_snapshot_path?: string | null }>
    >(
      TABLE_NAME,
      'GET',
      undefined,
      `select=id,detail_snapshot,archive_snapshot_path&id=eq.${encodeURIComponent(row.id)}&limit=1`
    );
    const found = Array.isArray(res) && res[0] ? res[0] : null;
    const out = {
      detail: found?.detail_snapshot || null,
      archivePath: found?.archive_snapshot_path || row.archive_snapshot_path || null,
    };
    detailSnapshotCache.set(row.id, out);
    return out;
  } catch {
    return { detail: null, archivePath: row.archive_snapshot_path || null };
  }
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function downloadActivitySnapshotCsv(
  row: ActivityLogRecord,
  inlineDetail?: ActivityDetailSnapshot | null
): Promise<{ success: boolean; count: number; message: string }> {
  try {
    let snapshot: ActivityDetailSnapshot | null = inlineDetail || null;
    if (row.archive_snapshot_path) {
      try {
        snapshot = await downloadJsonFromAnalyticsStorage<ActivityDetailSnapshot>(row.archive_snapshot_path);
      } catch {
        // Fallback to inline detail if archive download fails
      }
    }
    if (!snapshot) {
      const fetched = await fetchActivityLogDetailSnapshot(row);
      snapshot = fetched.detail;
    }
    if (!snapshot || !Array.isArray(snapshot.rows) || snapshot.rows.length === 0) {
      return { success: false, count: 0, message: 'Tidak ada daftar detail untuk diekspor.' };
    }

    const cols = snapshot.columns && snapshot.columns.length > 0
      ? snapshot.columns
      : defaultColumnsForKind(snapshot.kind);

    const header = cols.map((c) => escapeCsvCell(c.label)).join(',');
    const body = snapshot.rows.map((item) =>
      cols.map((c) => escapeCsvCell(item[c.key])).join(',')
    );
    const csv = `\uFEFF${[header, ...body].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeRef = String(row.entity_id || 'detail').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
    a.href = url;
    a.download = `log_detail_${safeRef}_${row.created_at.slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return {
      success: true,
      count: snapshot.rows.length,
      message: `Berhasil mengunduh ${snapshot.rows.length} baris detail.`,
    };
  } catch {
    return { success: false, count: 0, message: 'Gagal mengunduh file CSV detail.' };
  }
}

export function exportActivityLogsSummaryCsv(rows: ActivityLogRecord[]): void {
  const header = ['Waktu', 'Pelaku', 'Username', 'Role', 'Modul', 'Aksi', 'Tingkat', 'Kode Dokumen', 'Dari Tahap', 'Ke Tahap', 'Ringkasan', 'Perubahan'].join(',');
  const body = rows.map((r) => {
    const diffStr = Object.entries(r.changes || {})
      .map(([k, [b, a]]) => `${getActivityFieldLabel(k)}: ${b} -> ${a}`)
      .join(' | ');
    return [
      escapeCsvCell(r.created_at),
      escapeCsvCell(r.actor_name),
      escapeCsvCell(r.actor_username),
      escapeCsvCell(r.actor_role),
      escapeCsvCell(getActivityModuleMeta(r.module).shortLabel),
      escapeCsvCell(getActivityActionMeta(r.action).label),
      escapeCsvCell(r.severity),
      escapeCsvCell(r.entity_id),
      escapeCsvCell(r.stage_from || ''),
      escapeCsvCell(r.stage_to || ''),
      escapeCsvCell(r.summary),
      escapeCsvCell(diffStr),
    ].join(',');
  });
  const csv = `\uFEFF${[header, ...body].join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `log_aktivitas_wms_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function getLastActivitySource(): 'supabase_b' | 'fallback' {
  return lastObservedSource;
}
