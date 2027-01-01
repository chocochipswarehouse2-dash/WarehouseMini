import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import {
  BalancingCoreSnapshot,
  BalancingHeavySnapshot,
  BalancingSkuHistoryMap,
  BalancingFullData,
  AnalyticsStoreConfigEntry,
  CompactOutboundPack,
  CompactTransferPack,
  CompactInventoryPack,
  DEFAULT_ANALYTICS_STORE_CONFIG,
  DEFAULT_PAPERBAG_LEAD_TIMES,
  parseCsvRows,
  detectDealposCsvKind,
  aggregateOutboundCsvs,
  aggregateTransferCsvs,
  mergeOutboundPacks,
  mergeTransferPacks,
  parseInventoryCsvs,
  computeBalancingAnalytics,
  splitBalancingSnapshot,
  inferLeadTimeForCluster,
} from '../utils/balancingAnalyticsEngine';

const DEFAULT_ANALYTICS_SUPABASE_URL = 'https://atdedxyiielpmzjlnriv.supabase.co';
const DEFAULT_ANALYTICS_SUPABASE_KEY = 'sb_publishable_ZoVorqMTbLr9Fj3jif5M3Q_lnuzi0bb';
const ANALYTICS_BUCKET = 'analytics-blobs';

export const ANALYTICS_SUPABASE_C_SQL = `-- Jalankan di SQL Editor Supabase C (https://atdedxyiielpmzjlnriv.supabase.co)
CREATE TABLE IF NOT EXISTS public.analytics_snapshots (
  id TEXT PRIMARY KEY,
  version_tag TEXT NOT NULL,
  reference_date TEXT DEFAULT '',
  generated_at TEXT DEFAULT '',
  generated_by TEXT DEFAULT '',
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  core_path TEXT DEFAULT '',
  heavy_path TEXT DEFAULT '',
  history_path TEXT DEFAULT '',
  core_bytes INTEGER NOT NULL DEFAULT 0,
  heavy_bytes INTEGER NOT NULL DEFAULT 0,
  history_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.analytics_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access analytics_snapshots" ON public.analytics_snapshots;
CREATE POLICY "Allow public all access analytics_snapshots" ON public.analytics_snapshots FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.analytics_source_packs (
  id TEXT PRIMARY KEY,
  pack_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  file_name TEXT DEFAULT '',
  storage_path TEXT NOT NULL,
  raw_bytes INTEGER NOT NULL DEFAULT 0,
  compressed_bytes INTEGER NOT NULL DEFAULT 0,
  row_count INTEGER NOT NULL DEFAULT 0,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  uploaded_by TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.analytics_source_packs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access analytics_source_packs" ON public.analytics_source_packs;
CREATE POLICY "Allow public all access analytics_source_packs" ON public.analytics_source_packs FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.analytics_store_config (
  id TEXT PRIMARY KEY,
  store_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  paperbag_lead_times JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.analytics_store_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access analytics_store_config" ON public.analytics_store_config;
CREATE POLICY "Allow public all access analytics_store_config" ON public.analytics_store_config FOR ALL USING (true) WITH CHECK (true);

INSERT INTO storage.buckets (id, name, public)
VALUES ('analytics-blobs', 'analytics-blobs', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Allow public select analytics-blobs" ON storage.objects;
CREATE POLICY "Allow public select analytics-blobs" ON storage.objects FOR SELECT USING (bucket_id = 'analytics-blobs');
DROP POLICY IF EXISTS "Allow public insert analytics-blobs" ON storage.objects;
CREATE POLICY "Allow public insert analytics-blobs" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'analytics-blobs');
DROP POLICY IF EXISTS "Allow public update analytics-blobs" ON storage.objects;
CREATE POLICY "Allow public update analytics-blobs" ON storage.objects FOR UPDATE USING (bucket_id = 'analytics-blobs') WITH CHECK (bucket_id = 'analytics-blobs');
DROP POLICY IF EXISTS "Allow public delete analytics-blobs" ON storage.objects;
CREATE POLICY "Allow public delete analytics-blobs" ON storage.objects FOR DELETE USING (bucket_id = 'analytics-blobs');`;

export function getAnalyticsSupabaseConfig(): { url: string; key: string } {
  const envUrl = String((import.meta as any)?.env?.VITE_ANALYTICS_SUPABASE_URL || '').trim();
  const envKey = String((import.meta as any)?.env?.VITE_ANALYTICS_SUPABASE_ANON_KEY || '').trim();
  return {
    url: (envUrl || DEFAULT_ANALYTICS_SUPABASE_URL).replace(/\/+$/, ''),
    key: envKey || DEFAULT_ANALYTICS_SUPABASE_KEY,
  };
}

export interface AnalyticsSnapshotMeta {
  id: string;
  version_tag: string;
  reference_date: string;
  generated_at: string;
  generated_by: string;
  summary_json?: Record<string, any>;
  core_path: string;
  heavy_path: string;
  history_path: string;
  core_bytes: number;
  heavy_bytes: number;
  history_bytes: number;
  updated_at: string;
}

export interface AnalyticsSourcePackRow {
  id: string;
  pack_type: 'outbound' | 'transfer' | 'inventory';
  period_key: string;
  file_name: string;
  storage_path: string;
  raw_bytes: number;
  compressed_bytes: number;
  row_count: number;
  summary_json?: Record<string, any>;
  uploaded_by: string;
  updated_at: string;
}

export interface AnalyticsStoreConfigState {
  storeConfig: Record<string, AnalyticsStoreConfigEntry>;
  paperbagLeadTimes: Record<string, number>;
  updatedAt?: string;
  updatedBy?: string;
}

const IDB_CORE_KEY = 'wms_balancing_core_v1';
const IDB_HEAVY_KEY = 'wms_balancing_heavy_v1';
const IDB_HISTORY_KEY = 'wms_balancing_history_v1';
const IDB_PACK_PREFIX = 'wms_balancing_pack_v1_';

const SWR_TTL_MS = 60 * 1000;

let memCore: { versionTag: string; meta: AnalyticsSnapshotMeta; data: BalancingCoreSnapshot; ts: number } | null = null;
let memHeavy: { versionTag: string; data: BalancingHeavySnapshot; ts: number } | null = null;
let memHistory: { versionTag: string; data: BalancingSkuHistoryMap; ts: number } | null = null;

async function analyticsRestFetch<T = unknown>(
  table: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  payload?: unknown,
  queryParams = ''
): Promise<T> {
  const { url, key } = getAnalyticsSupabaseConfig();
  const endpoint = `${url}/rest/v1/${table}${queryParams ? '?' + queryParams : ''}`;
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  if (method === 'POST' && queryParams.includes('on_conflict')) {
    headers['Prefer'] = 'return=minimal,resolution=merge-duplicates';
  } else if (method !== 'GET') {
    headers['Prefer'] = 'return=minimal';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(endpoint, {
      method,
      headers,
      body: payload !== undefined && payload !== null ? JSON.stringify(payload) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Supabase C (${res.status}) ${table}: ${txt || res.statusText}`);
    }
    if (res.status === 204) return [] as unknown as T;
    const text = await res.text();
    return text ? (JSON.parse(text) as T) : ([] as unknown as T);
  } finally {
    clearTimeout(timer);
  }
}

export function isAnalyticsSetupMissingError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('42p01') ||
    msg.includes('pgrst205') ||
    msg.includes('does not exist') ||
    msg.includes('bucket not found') ||
    (msg.includes('(404)') && (msg.includes('analytics_') || msg.includes('analytics-blobs')))
  );
}

/**
 * Browser-native Gzip compression (zero external npm library).
 */
export async function compressJsonToGzipBlob(data: unknown): Promise<{
  blob: Blob;
  rawBytes: number;
  compressedBytes: number;
  isGzip: boolean;
}> {
  const jsonStr = JSON.stringify(data);
  const rawBytes = new TextEncoder().encode(jsonStr).byteLength;

  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([jsonStr], { type: 'application/json' })
        .stream()
        .pipeThrough(new CompressionStream('gzip'));
      const gzBuf = await new Response(stream).arrayBuffer();
      const blob = new Blob([gzBuf], { type: 'application/gzip' });
      return { blob, rawBytes, compressedBytes: blob.size, isGzip: true };
    } catch {}
  }

  const fallbackBlob = new Blob([jsonStr], { type: 'application/json' });
  return { blob: fallbackBlob, rawBytes, compressedBytes: fallbackBlob.size, isGzip: false };
}

/**
 * Browser-native Gzip decompression (auto-detects GZIP magic header 0x1F 0x8B).
 */
export async function decompressGzipJson<T>(buf: ArrayBuffer): Promise<T> {
  const bytes = new Uint8Array(buf);
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

  if (isGzip && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(stream).text();
    return JSON.parse(text) as T;
  }

  const text = new TextDecoder('utf-8').decode(bytes);
  return JSON.parse(text) as T;
}

export async function uploadBlobToAnalyticsStorage(path: string, blob: Blob, isGzip: boolean): Promise<void> {
  const { url, key } = getAnalyticsSupabaseConfig();
  const cleanPath = path.replace(/^\/+/, '');
  const endpoint = `${url}/storage/v1/object/${ANALYTICS_BUCKET}/${cleanPath}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': isGzip ? 'application/gzip' : 'application/json',
      'x-upsert': 'true',
      'cache-control': 'public, max-age=300',
    },
    body: blob,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Upload blob (${res.status}) ${cleanPath}: ${txt || res.statusText}`);
  }
}

export async function downloadJsonFromAnalyticsStorage<T>(path: string, versionTag?: string): Promise<T> {
  const { url, key } = getAnalyticsSupabaseConfig();
  const cleanPath = path.replace(/^\/+/, '');
  const bust = versionTag ? `?v=${encodeURIComponent(versionTag)}` : '';
  const endpoint = `${url}/storage/v1/object/public/${ANALYTICS_BUCKET}/${cleanPath}${bust}`;
  const res = await fetch(endpoint, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Download blob (${res.status}) ${cleanPath}: ${txt || res.statusText}`);
  }
  const buf = await res.arrayBuffer();
  return decompressGzipJson<T>(buf);
}

export async function fetchAnalyticsWatermark(): Promise<AnalyticsSnapshotMeta | null> {
  const rows = await analyticsRestFetch<AnalyticsSnapshotMeta[]>(
    'analytics_snapshots',
    'GET',
    null,
    'select=id,version_tag,reference_date,generated_at,generated_by,summary_json,core_path,heavy_path,history_path,core_bytes,heavy_bytes,history_bytes,updated_at&id=eq.latest&limit=1'
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

export async function fetchBalancingCore(forceRefresh = false): Promise<{
  meta: AnalyticsSnapshotMeta | null;
  core: BalancingCoreSnapshot | null;
  setupRequired: boolean;
}> {
  if (!forceRefresh && memCore && Date.now() - memCore.ts < SWR_TTL_MS) {
    return { meta: memCore.meta, core: memCore.data, setupRequired: false };
  }

  try {
    const wm = await fetchAnalyticsWatermark();
    if (!wm) {
      return { meta: null, core: null, setupRequired: false };
    }

    if (!forceRefresh) {
      const idb = await getLocalDbMeta<{ versionTag: string; meta: AnalyticsSnapshotMeta; data: BalancingCoreSnapshot }>(
        IDB_CORE_KEY
      ).catch(() => null);
      if (idb && idb.versionTag === wm.version_tag && idb.data) {
        memCore = { versionTag: wm.version_tag, meta: wm, data: idb.data, ts: Date.now() };
        return { meta: wm, core: idb.data, setupRequired: false };
      }
    }

    const corePath = wm.core_path || 'snapshots/latest_core.json.gz';
    const data = await downloadJsonFromAnalyticsStorage<BalancingCoreSnapshot>(corePath, wm.version_tag);
    memCore = { versionTag: wm.version_tag, meta: wm, data, ts: Date.now() };
    setLocalDbMeta(IDB_CORE_KEY, { versionTag: wm.version_tag, meta: wm, data }).catch(() => {});
    return { meta: wm, core: data, setupRequired: false };
  } catch (err) {
    if (isAnalyticsSetupMissingError(err)) {
      return { meta: null, core: null, setupRequired: true };
    }
    throw err;
  }
}

export async function fetchBalancingHeavy(
  meta: AnalyticsSnapshotMeta | null,
  forceRefresh = false
): Promise<BalancingHeavySnapshot | null> {
  if (!meta?.heavy_path) return null;
  if (!forceRefresh && memHeavy && memHeavy.versionTag === meta.version_tag && Date.now() - memHeavy.ts < SWR_TTL_MS * 10) {
    return memHeavy.data;
  }

  if (!forceRefresh) {
    const idb = await getLocalDbMeta<{ versionTag: string; data: BalancingHeavySnapshot }>(IDB_HEAVY_KEY).catch(() => null);
    if (idb && idb.versionTag === meta.version_tag && idb.data) {
      memHeavy = { versionTag: meta.version_tag, data: idb.data, ts: Date.now() };
      return idb.data;
    }
  }

  const data = await downloadJsonFromAnalyticsStorage<BalancingHeavySnapshot>(meta.heavy_path, meta.version_tag);
  memHeavy = { versionTag: meta.version_tag, data, ts: Date.now() };
  setLocalDbMeta(IDB_HEAVY_KEY, { versionTag: meta.version_tag, data }).catch(() => {});
  return data;
}

export async function fetchBalancingSkuHistory(
  meta: AnalyticsSnapshotMeta | null,
  forceRefresh = false
): Promise<BalancingSkuHistoryMap> {
  if (!meta?.history_path) return {};
  if (!forceRefresh && memHistory && memHistory.versionTag === meta.version_tag) {
    return memHistory.data;
  }

  if (!forceRefresh) {
    const idb = await getLocalDbMeta<{ versionTag: string; data: BalancingSkuHistoryMap }>(IDB_HISTORY_KEY).catch(() => null);
    if (idb && idb.versionTag === meta.version_tag && idb.data) {
      memHistory = { versionTag: meta.version_tag, data: idb.data, ts: Date.now() };
      return idb.data;
    }
  }

  const data = await downloadJsonFromAnalyticsStorage<BalancingSkuHistoryMap>(meta.history_path, meta.version_tag);
  memHistory = { versionTag: meta.version_tag, data, ts: Date.now() };
  setLocalDbMeta(IDB_HISTORY_KEY, { versionTag: meta.version_tag, data }).catch(() => {});
  return data;
}

export async function fetchAnalyticsSourcePacks(): Promise<AnalyticsSourcePackRow[]> {
  try {
    const rows = await analyticsRestFetch<AnalyticsSourcePackRow[]>(
      'analytics_source_packs',
      'GET',
      null,
      'select=id,pack_type,period_key,file_name,storage_path,raw_bytes,compressed_bytes,row_count,summary_json,uploaded_by,updated_at&order=pack_type.asc,period_key.desc&limit=500'
    );
    return Array.isArray(rows) ? rows : [];
  } catch (err) {
    if (isAnalyticsSetupMissingError(err)) return [];
    throw err;
  }
}

export async function fetchAnalyticsStoreConfig(): Promise<AnalyticsStoreConfigState> {
  try {
    const rows = await analyticsRestFetch<any[]>(
      'analytics_store_config',
      'GET',
      null,
      'select=id,store_config,paperbag_lead_times,updated_by,updated_at&id=eq.default&limit=1'
    );
    if (Array.isArray(rows) && rows[0]) {
      return {
        storeConfig:
          rows[0].store_config && Object.keys(rows[0].store_config).length > 0
            ? rows[0].store_config
            : DEFAULT_ANALYTICS_STORE_CONFIG,
        paperbagLeadTimes:
          rows[0].paperbag_lead_times && Object.keys(rows[0].paperbag_lead_times).length > 0
            ? rows[0].paperbag_lead_times
            : DEFAULT_PAPERBAG_LEAD_TIMES,
        updatedAt: rows[0].updated_at,
        updatedBy: rows[0].updated_by,
      };
    }
  } catch (err) {
    if (!isAnalyticsSetupMissingError(err)) console.warn('[Analytics] store_config fetch:', err);
  }
  return {
    storeConfig: DEFAULT_ANALYTICS_STORE_CONFIG,
    paperbagLeadTimes: DEFAULT_PAPERBAG_LEAD_TIMES,
  };
}

export async function saveAnalyticsStoreConfig(
  storeConfig: Record<string, AnalyticsStoreConfigEntry>,
  paperbagLeadTimes: Record<string, number>,
  actor: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  await analyticsRestFetch(
    'analytics_store_config',
    'POST',
    [
      {
        id: 'default',
        store_config: storeConfig,
        paperbag_lead_times: paperbagLeadTimes,
        updated_by: actor || 'Admin',
        updated_at: nowIso,
      },
    ],
    'on_conflict=id'
  );
}

async function publishFullSnapshotToSupabaseC(
  full: BalancingFullData,
  actor: string,
  onProgress?: (msg: string) => void
): Promise<{
  meta: AnalyticsSnapshotMeta;
  core: BalancingCoreSnapshot;
  heavy: BalancingHeavySnapshot;
  history: BalancingSkuHistoryMap;
}> {
  const { core, heavy, history } = splitBalancingSnapshot(full);
  const nowIso = new Date().toISOString();
  const versionTag = `v-${Date.now()}`;

  onProgress?.('Mengompres 3 tier snapshot ke Gzip...');
  const [gzCore, gzHeavy, gzHistory] = await Promise.all([
    compressJsonToGzipBlob(core),
    compressJsonToGzipBlob(heavy),
    compressJsonToGzipBlob(history),
  ]);

  const corePath = 'snapshots/latest_core.json.gz';
  const heavyPath = 'snapshots/latest_heavy.json.gz';
  const historyPath = 'snapshots/latest_sku_history.json.gz';

  onProgress?.(
    `Mengunggah ke Supabase C (Core ${(gzCore.compressedBytes / 1024).toFixed(0)} KB, Heavy ${(
      gzHeavy.compressedBytes / 1024
    ).toFixed(0)} KB)...`
  );
  await Promise.all([
    uploadBlobToAnalyticsStorage(corePath, gzCore.blob, gzCore.isGzip),
    uploadBlobToAnalyticsStorage(heavyPath, gzHeavy.blob, gzHeavy.isGzip),
    uploadBlobToAnalyticsStorage(historyPath, gzHistory.blob, gzHistory.isGzip),
  ]);

  const meta: AnalyticsSnapshotMeta = {
    id: 'latest',
    version_tag: versionTag,
    reference_date: full.metadata?.reference_date || '',
    generated_at: nowIso,
    generated_by: actor || 'Admin',
    summary_json: full.metadata?.balancing_summary || {},
    core_path: corePath,
    heavy_path: heavyPath,
    history_path: historyPath,
    core_bytes: gzCore.compressedBytes,
    heavy_bytes: gzHeavy.compressedBytes,
    history_bytes: gzHistory.compressedBytes,
    updated_at: nowIso,
  };

  await analyticsRestFetch('analytics_snapshots', 'POST', [meta], 'on_conflict=id');

  memCore = { versionTag, meta, data: core, ts: Date.now() };
  memHeavy = { versionTag, data: heavy, ts: Date.now() };
  memHistory = { versionTag, data: history, ts: Date.now() };
  await Promise.all([
    setLocalDbMeta(IDB_CORE_KEY, { versionTag, meta, data: core }).catch(() => {}),
    setLocalDbMeta(IDB_HEAVY_KEY, { versionTag, data: heavy }).catch(() => {}),
    setLocalDbMeta(IDB_HISTORY_KEY, { versionTag, data: history }).catch(() => {}),
  ]);

  return { meta, core, heavy, history };
}

export async function uploadPrecomputedBalancingJson(
  jsonFileText: string,
  actor: string,
  onProgress?: (msg: string) => void
): Promise<{
  meta: AnalyticsSnapshotMeta;
  core: BalancingCoreSnapshot;
  heavy: BalancingHeavySnapshot;
  history: BalancingSkuHistoryMap;
}> {
  onProgress?.('Membaca file JSON Analisa & Balancing...');
  const parsed = JSON.parse(jsonFileText) as BalancingFullData;
  if (!parsed || !parsed.metadata || !Array.isArray(parsed.interstore_recommendations)) {
    throw new Error('Format file JSON tidak valid. Gunakan balancing_analytics_data.json dari Tools.');
  }
  return publishFullSnapshotToSupabaseC(parsed, actor, onProgress);
}

async function fetchOrReadCachedSourcePack<T>(row: AnalyticsSourcePackRow): Promise<T> {
  const idbKey = `${IDB_PACK_PREFIX}${row.id}`;
  const cached = await getLocalDbMeta<{ updatedAt: string; data: T }>(idbKey).catch(() => null);
  if (cached && cached.updatedAt === row.updated_at && cached.data) {
    return cached.data;
  }
  const fresh = await downloadJsonFromAnalyticsStorage<T>(row.storage_path, row.updated_at);
  setLocalDbMeta(idbKey, { updatedAt: row.updated_at, data: fresh }).catch(() => {});
  return fresh;
}

function filterActiveYearPackRows(rows: AnalyticsSourcePackRow[]): AnalyticsSourcePackRow[] {
  const years = rows
    .map((r) => Number(String(r.period_key || '').slice(0, 4)))
    .filter((y) => Number.isFinite(y) && y > 2000);
  if (years.length === 0) return rows;
  const maxYear = Math.max(...years);
  return rows.filter((r) => {
    const y = Number(String(r.period_key || '').slice(0, 4));
    return !y || y >= maxYear - 2;
  });
}

function buildFreshnessHints(
  invRow: AnalyticsSourcePackRow | undefined,
  outboundRows: AnalyticsSourcePackRow[],
  transferRows: AnalyticsSourcePackRow[]
): { inventoryUpdatedAt?: string; outboundUpdatedAt?: string; transferUpdatedAt?: string } {
  const maxTimestamp = (rows: AnalyticsSourcePackRow[]) => {
    let best = '';
    for (const r of rows) {
      if (r.updated_at && (!best || r.updated_at > best)) best = r.updated_at;
    }
    return best;
  };
  return {
    inventoryUpdatedAt: invRow?.updated_at || '',
    outboundUpdatedAt: maxTimestamp(outboundRows),
    transferUpdatedAt: maxTimestamp(transferRows),
  };
}

async function persistDiscoveredStoreConfigIfNeeded(
  full: BalancingFullData,
  existingConfigState: AnalyticsStoreConfigState,
  actor: string
): Promise<void> {
  const detected = full.metadata?.data_freshness?.newly_detected_outlets || [];
  if (detected.length === 0) return;
  const nextLeadTimes = { ...existingConfigState.paperbagLeadTimes };
  for (const name of detected) {
    const cfg = full.store_config?.[name];
    if (cfg && cfg.type === 'Fisik' && cfg.status === 'ACTIVE' && cfg.cluster && nextLeadTimes[cfg.cluster] == null) {
      nextLeadTimes[cfg.cluster] = inferLeadTimeForCluster(cfg.cluster);
    }
  }
  await saveAnalyticsStoreConfig(full.store_config, nextLeadTimes, actor || 'Auto-Detect').catch(() => {});
}

/**
 * Full anti-duplicate incremental pipeline from DealPOS CSV files:
 * 1) Classifies Inventory, Outbound Sales, & Transfer Order CSVs.
 * 2) Deduplicates across all files in the batch, then merges date-by-date with existing cloud monthly packs
 *    so re-uploading overlapping date ranges updates existing dates cleanly without double-counting.
 * 3) Auto-detects new outlets (including Panakkukang Mall Makassar, new bazaars, or future branches).
 * 4) Recomputes Balancing + Analytics & publishes 3 Gzip snapshot tiers to Supabase C.
 */
export async function uploadDealposCsvsAndRecalculate(
  files: File[],
  actor: string,
  onProgress?: (msg: string) => void
): Promise<{
  meta: AnalyticsSnapshotMeta;
  core: BalancingCoreSnapshot;
  heavy: BalancingHeavySnapshot;
  history: BalancingSkuHistoryMap;
  uploadedSummary: string;
}> {
  if (!files.length) {
    throw new Error('Pilih minimal 1 file CSV DealPOS (Inventory / Outbound / Transfer).');
  }

  const invTexts: string[] = [];
  const invNames: string[] = [];
  const invRawBytesAcc: number[] = [];
  const outboundTexts: string[] = [];
  const outboundNames: string[] = [];
  let outboundRawBytesTotal = 0;
  const transferTexts: string[] = [];
  const transferNames: string[] = [];
  let transferRawBytesTotal = 0;

  for (const file of files) {
    onProgress?.(`Membaca ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)...`);
    const text = await file.text();
    const firstNewline = text.indexOf('\n');
    const firstLine = firstNewline >= 0 ? text.slice(0, firstNewline) : text;
    const headerRow = parseCsvRows(firstLine)[0] || [];
    const kind = detectDealposCsvKind(file.name, headerRow);

    if (kind === 'inventory') {
      invTexts.push(text);
      invNames.push(file.name);
      invRawBytesAcc.push(file.size);
    } else if (kind === 'outbound') {
      outboundTexts.push(text);
      outboundNames.push(file.name);
      outboundRawBytesTotal += file.size;
    } else if (kind === 'transfer') {
      transferTexts.push(text);
      transferNames.push(file.name);
      transferRawBytesTotal += file.size;
    } else {
      throw new Error(`Format CSV "${file.name}" tidak dikenali sebagai Inventory, Outbound, atau Transfer DealPOS.`);
    }
  }

  onProgress?.('Memeriksa paket bulanan eksisting di Supabase C (anti-duplikat)...');
  const [existingPackRows, configState] = await Promise.all([
    fetchAnalyticsSourcePacks(),
    fetchAnalyticsStoreConfig(),
  ]);
  const existingById = new Map(existingPackRows.map((r) => [r.id, r]));

  const outboundByPeriod = outboundTexts.length > 0 ? aggregateOutboundCsvs(outboundTexts) : new Map();
  const transferByPeriod = transferTexts.length > 0 ? aggregateTransferCsvs(transferTexts) : new Map();

  const nowIso = new Date().toISOString();
  const packMetaToUpsert: AnalyticsSourcePackRow[] = [];
  const overrides = new Map<string, { meta: AnalyticsSourcePackRow; data: any }>();
  let totalReplacedDates = 0;
  let totalAddedDates = 0;

  if (invTexts.length > 0) {
    onProgress?.('Mengompres data Inventory terbaru...');
    const invPack = parseInventoryCsvs(invTexts);
    const gz = await compressJsonToGzipBlob(invPack);
    const storagePath = 'monthly/inventory_latest.json.gz';
    await uploadBlobToAnalyticsStorage(storagePath, gz.blob, gz.isGzip);
    await setLocalDbMeta(`${IDB_PACK_PREFIX}inventory_latest`, { updatedAt: nowIso, data: invPack }).catch(() => {});
    const invRowMeta: AnalyticsSourcePackRow = {
      id: 'inventory_latest',
      pack_type: 'inventory',
      period_key: 'latest',
      file_name: invNames.join(', '),
      storage_path: storagePath,
      raw_bytes: invRawBytesAcc.reduce((a, b) => a + b, 0),
      compressed_bytes: gz.compressedBytes,
      row_count: Object.keys(invPack.items).length,
      summary_json: { skus: Object.keys(invPack.items).length, updatedDate: nowIso.slice(0, 10) },
      uploaded_by: actor || 'Admin',
      updated_at: nowIso,
    };
    packMetaToUpsert.push(invRowMeta);
    overrides.set('inventory_latest', { meta: invRowMeta, data: invPack });
  }

  for (const [period, incomingPack] of outboundByPeriod.entries()) {
    const id = `outbound_${period}`;
    const existingRow = existingById.get(id);
    const existingPack = existingRow
      ? await fetchOrReadCachedSourcePack<CompactOutboundPack>(existingRow).catch(() => null)
      : null;
    const { merged, replacedDates, addedDates, keptExistingDates } = mergeOutboundPacks(existingPack, incomingPack);
    totalReplacedDates += replacedDates;
    totalAddedDates += addedDates;

    onProgress?.(
      `Mengompres Outbound ${period} (${addedDates} tgl baru${replacedDates > 0 ? `, ${replacedDates} tgl diperbarui` : ''}${keptExistingDates > 0 ? `, ${keptExistingDates} tgl lama dijaga` : ''})...`
    );
    const gz = await compressJsonToGzipBlob(merged);
    const storagePath = `monthly/${id}.json.gz`;
    await uploadBlobToAnalyticsStorage(storagePath, gz.blob, gz.isGzip);
    await setLocalDbMeta(`${IDB_PACK_PREFIX}${id}`, { updatedAt: nowIso, data: merged }).catch(() => {});
    const rowMeta: AnalyticsSourcePackRow = {
      id,
      pack_type: 'outbound',
      period_key: period,
      file_name: outboundNames.join(', '),
      storage_path: storagePath,
      raw_bytes: Math.round(outboundRawBytesTotal / Math.max(1, outboundByPeriod.size)),
      compressed_bytes: gz.compressedBytes,
      row_count: merged.daily.length,
      summary_json: {
        activeDays: merged.activeDays,
        minDate: merged.minDate || '',
        maxDate: merged.maxDate || '',
        replacedDates,
        addedDates,
      },
      uploaded_by: actor || 'Admin',
      updated_at: nowIso,
    };
    packMetaToUpsert.push(rowMeta);
    overrides.set(id, { meta: rowMeta, data: merged });
  }

  let batchMinOrderDate = '';
  let batchMaxOrderDate = '';
  for (const tp of transferByPeriod.values()) {
    if (tp.minOrderDate && (!batchMinOrderDate || tp.minOrderDate < batchMinOrderDate)) batchMinOrderDate = tp.minOrderDate;
    if (tp.maxOrderDate && (!batchMaxOrderDate || tp.maxOrderDate > batchMaxOrderDate)) batchMaxOrderDate = tp.maxOrderDate;
  }
  const incomingOrderWindow =
    batchMinOrderDate && batchMaxOrderDate
      ? { min: batchMinOrderDate, max: batchMaxOrderDate }
      : undefined;

  for (const [period, incomingPack] of transferByPeriod.entries()) {
    const id = `transfer_${period}`;
    const existingRow = existingById.get(id);
    const existingPack = existingRow
      ? await fetchOrReadCachedSourcePack<CompactTransferPack>(existingRow).catch(() => null)
      : null;
    const { merged, replacedDates, addedDates } = mergeTransferPacks(existingPack, incomingPack, incomingOrderWindow);
    totalReplacedDates += replacedDates;
    totalAddedDates += addedDates;

    onProgress?.(`Mengompres Transfer ${period} (${merged.events.length} mutasi terdedup)...`);
    const gz = await compressJsonToGzipBlob(merged);
    const storagePath = `monthly/${id}.json.gz`;
    await uploadBlobToAnalyticsStorage(storagePath, gz.blob, gz.isGzip);
    await setLocalDbMeta(`${IDB_PACK_PREFIX}${id}`, { updatedAt: nowIso, data: merged }).catch(() => {});
    const rowMeta: AnalyticsSourcePackRow = {
      id,
      pack_type: 'transfer',
      period_key: period,
      file_name: transferNames.join(', '),
      storage_path: storagePath,
      raw_bytes: Math.round(transferRawBytesTotal / Math.max(1, transferByPeriod.size)),
      compressed_bytes: gz.compressedBytes,
      row_count: merged.events.length,
      summary_json: {
        minDate: merged.minDate || '',
        maxDate: merged.maxDate || '',
        minOrderDate: merged.minOrderDate || '',
        maxOrderDate: merged.maxOrderDate || '',
        replacedDates,
        addedDates,
      },
      uploaded_by: actor || 'Admin',
      updated_at: nowIso,
    };
    packMetaToUpsert.push(rowMeta);
    overrides.set(id, { meta: rowMeta, data: merged });
  }

  if (packMetaToUpsert.length > 0) {
    await analyticsRestFetch('analytics_source_packs', 'POST', packMetaToUpsert, 'on_conflict=id');
  }

  onProgress?.('Menggabungkan seluruh bulan tersimpan di Supabase C...');
  const mergedRowMap = new Map(existingById);
  for (const row of packMetaToUpsert) mergedRowMap.set(row.id, row);
  const allPackRows = Array.from(mergedRowMap.values());

  const invRow = allPackRows.find((r) => r.pack_type === 'inventory');
  if (!invRow) {
    throw new Error('Data Inventory belum tersedia. Sertakan file CSV Inventory DealPOS minimal sekali.');
  }

  const outboundRowsAll = allPackRows.filter((r) => r.pack_type === 'outbound');
  const transferRowsAll = allPackRows.filter((r) => r.pack_type === 'transfer');
  const outboundRows = filterActiveYearPackRows(outboundRowsAll);
  const transferRows = filterActiveYearPackRows(transferRowsAll);

  const readPack = async <T>(r: AnalyticsSourcePackRow): Promise<T> => {
    const ov = overrides.get(r.id);
    if (ov) return ov.data as T;
    return fetchOrReadCachedSourcePack<T>(r);
  };

  const [inventoryPack, outboundPacks, transferPacks] = await Promise.all([
    readPack<CompactInventoryPack>(invRow),
    Promise.all(outboundRows.map((r) => readPack<CompactOutboundPack>(r))),
    Promise.all(transferRows.map((r) => readPack<CompactTransferPack>(r))),
  ]);

  onProgress?.('Menghitung rekomendasi Mutasi Antar Toko, Pull, Replenish & Paperbag...');
  const full = computeBalancingAnalytics({
    inventoryPack,
    outboundPacks,
    transferPacks,
    storeConfig: configState.storeConfig,
    paperbagLeadTimes: configState.paperbagLeadTimes,
    freshnessHints: buildFreshnessHints(invRow, outboundRowsAll, transferRowsAll),
  });

  await persistDiscoveredStoreConfigIfNeeded(full, configState, actor);
  const published = await publishFullSnapshotToSupabaseC(full, actor, onProgress);

  const detectedOutlets = full.metadata?.data_freshness?.newly_detected_outlets || [];
  const outletNote = detectedOutlets.length > 0 ? ` · ${detectedOutlets.length} outlet baru terdeteksi (${detectedOutlets.join(', ')})` : '';
  const mergeNote =
    outboundByPeriod.size > 0 || transferByPeriod.size > 0
      ? ` · ${totalAddedDates} tgl baru, ${totalReplacedDates} tgl diperbarui (anti-duplikat)`
      : '';
  const uploadedSummary = `${packMetaToUpsert.length} paket disimpan (${outboundByPeriod.size} bln Outbound, ${transferByPeriod.size} bln Transfer, ${invTexts.length} file Inventory)${mergeNote}${outletNote}`;

  return { ...published, uploadedSummary };
}

export async function recomputeBalancingWithCurrentConfig(
  storeConfig: Record<string, AnalyticsStoreConfigEntry>,
  paperbagLeadTimes: Record<string, number>,
  actor: string,
  onProgress?: (msg: string) => void
): Promise<{
  meta: AnalyticsSnapshotMeta;
  core: BalancingCoreSnapshot;
  heavy: BalancingHeavySnapshot;
  history: BalancingSkuHistoryMap;
} | null> {
  await saveAnalyticsStoreConfig(storeConfig, paperbagLeadTimes, actor);
  const allPackRows = await fetchAnalyticsSourcePacks();
  const invRow = allPackRows.find((r) => r.pack_type === 'inventory');
  if (!invRow) {
    return null;
  }

  onProgress?.('Memuat paket data tersimpan untuk hitung ulang...');
  const outboundRowsAll = allPackRows.filter((r) => r.pack_type === 'outbound');
  const transferRowsAll = allPackRows.filter((r) => r.pack_type === 'transfer');
  const outboundRows = filterActiveYearPackRows(outboundRowsAll);
  const transferRows = filterActiveYearPackRows(transferRowsAll);
  const [inventoryPack, outboundPacks, transferPacks] = await Promise.all([
    fetchOrReadCachedSourcePack<CompactInventoryPack>(invRow),
    Promise.all(outboundRows.map((r) => fetchOrReadCachedSourcePack<CompactOutboundPack>(r))),
    Promise.all(transferRows.map((r) => fetchOrReadCachedSourcePack<CompactTransferPack>(r))),
  ]);

  onProgress?.('Menjalankan ulang kalkulasi balancing...');
  const full = computeBalancingAnalytics({
    inventoryPack,
    outboundPacks,
    transferPacks,
    storeConfig,
    paperbagLeadTimes,
    freshnessHints: buildFreshnessHints(invRow, outboundRowsAll, transferRowsAll),
  });

  await persistDiscoveredStoreConfigIfNeeded(
    full,
    { storeConfig, paperbagLeadTimes },
    actor
  );
  return publishFullSnapshotToSupabaseC(full, actor, onProgress);
}

/**
 * Auto dual-sync called optionally by UpdateDatabaseModal when importing DealPOS Inventory CSVs:
 * 1) Parses Inventory_* columns into compact `inventory_latest.json.gz` on Supabase C.
 * 2) If Outbound packs already exist on Supabase C, recomputes Balancing & Analytics immediately.
 */
export async function syncInventoryCsvFilesToAnalytics(
  files: File[],
  actor: string,
  onProgress?: (msg: string) => void
): Promise<{
  synced: boolean;
  recalculated: boolean;
  skuCount: number;
  message: string;
}> {
  if (!files || files.length === 0) {
    return { synced: false, recalculated: false, skuCount: 0, message: 'Tidak ada file CSV.' };
  }

  try {
    onProgress?.('Menyinkronkan Inventory DealPOS ke Supabase C (Analisa)...');
    const csvTexts: string[] = [];
    const fileNames: string[] = [];
    let rawBytes = 0;

    for (const f of files) {
      const text = await f.text();
      const firstLine = text.slice(0, Math.max(0, text.indexOf('\n')) || 500);
      const header = parseCsvRows(firstLine)[0] || [];
      if (detectDealposCsvKind(f.name, header) === 'inventory') {
        csvTexts.push(text);
        fileNames.push(f.name);
        rawBytes += f.size;
      }
    }

    if (csvTexts.length === 0) {
      return {
        synced: false,
        recalculated: false,
        skuCount: 0,
        message: 'File tidak memiliki kolom Inventory_* DealPOS.',
      };
    }

    const invPack = parseInventoryCsvs(csvTexts);
    const skuCount = Object.keys(invPack.items).length;
    if (skuCount === 0) {
      return { synced: false, recalculated: false, skuCount: 0, message: 'Tidak ada SKU jualan di kolom Inventory.' };
    }

    const nowIso = new Date().toISOString();
    const gz = await compressJsonToGzipBlob(invPack);
    const storagePath = 'monthly/inventory_latest.json.gz';
    await uploadBlobToAnalyticsStorage(storagePath, gz.blob, gz.isGzip);
    await setLocalDbMeta(`${IDB_PACK_PREFIX}inventory_latest`, { updatedAt: nowIso, data: invPack }).catch(() => {});

    await analyticsRestFetch(
      'analytics_source_packs',
      'POST',
      [
        {
          id: 'inventory_latest',
          pack_type: 'inventory',
          period_key: 'latest',
          file_name: fileNames.join(', '),
          storage_path: storagePath,
          raw_bytes: rawBytes,
          compressed_bytes: gz.compressedBytes,
          row_count: skuCount,
          summary_json: { skus: skuCount, updatedDate: nowIso.slice(0, 10) },
          uploaded_by: actor || 'Admin',
          updated_at: nowIso,
        },
      ],
      'on_conflict=id'
    );

    const [allPackRows, configState] = await Promise.all([
      fetchAnalyticsSourcePacks(),
      fetchAnalyticsStoreConfig(),
    ]);
    const outboundRowsAll = allPackRows.filter((r) => r.pack_type === 'outbound');
    const outboundRows = filterActiveYearPackRows(outboundRowsAll);
    if (outboundRows.length === 0) {
      return {
        synced: true,
        recalculated: false,
        skuCount,
        message: `Inventory Analisa tersimpan (${skuCount.toLocaleString('id-ID')} SKU). Upload Detail Outbound untuk mulai hitung balancing.`,
      };
    }

    onProgress?.('Menghitung ulang Balancing & Analisa dari Inventory terbaru...');
    const transferRowsAll = allPackRows.filter((r) => r.pack_type === 'transfer');
    const transferRows = filterActiveYearPackRows(transferRowsAll);
    const invRowNow = allPackRows.find((r) => r.pack_type === 'inventory');
    const [outboundPacks, transferPacks] = await Promise.all([
      Promise.all(outboundRows.map((r) => fetchOrReadCachedSourcePack<CompactOutboundPack>(r))),
      Promise.all(transferRows.map((r) => fetchOrReadCachedSourcePack<CompactTransferPack>(r))),
    ]);

    const full = computeBalancingAnalytics({
      inventoryPack: invPack,
      outboundPacks,
      transferPacks,
      storeConfig: configState.storeConfig,
      paperbagLeadTimes: configState.paperbagLeadTimes,
      freshnessHints: buildFreshnessHints(invRowNow || { updated_at: nowIso } as any, outboundRowsAll, transferRowsAll),
    });
    await persistDiscoveredStoreConfigIfNeeded(full, configState, actor);
    await publishFullSnapshotToSupabaseC(full, actor, onProgress);

    return {
      synced: true,
      recalculated: true,
      skuCount,
      message: `Inventory Analisa (${skuCount.toLocaleString('id-ID')} SKU) & rekomendasi Balancing ikut diperbarui!`,
    };
  } catch (err: any) {
    if (isAnalyticsSetupMissingError(err)) {
      return {
        synced: false,
        recalculated: false,
        skuCount: 0,
        message: 'Supabase C belum di-setup (Master Produk Supabase A tetap berhasil).',
      };
    }
    return {
      synced: false,
      recalculated: false,
      skuCount: 0,
      message: `Sinkronisasi Analisa tertunda: ${err?.message || 'cek koneksi'}`,
    };
  }
}
