/**
 * SOP & Alur Kerja Service — Penyimpanan Utama Supabase B + Fallback wms_system_docs (Supabase A)
 *
 * Kepatuhan Zero-Tolerance Egress (`GEMINI.md` §2):
 *  - Primary: Supabase B (`wms_sop_workflows`, `wms_sop_settings`, `wms_sop_acknowledgements`)
 *  - Fallback aman: `wms_system_docs` (`wms_sop_workflows_v1`, `wms_sop_settings_v1`, `wms_sop_acks_v1`)
 *    dengan deteksi missing-table di-cache per sesi agar tidak spam HTTP 404.
 *  - Watermark Gate ~150B (`updated_at` + `count=exact`) + IndexedDB cache + SWR 5 menit + in-flight dedup.
 *  - Incremental delta sync `updated_at=gte.<wm>` per modul SOP (1 baris per modul).
 *  - Foto langkah dikompres client-side & diunggah ke Google Drive (`SOP Workflow`). STRICT NO-BASE64 di DB.
 *  - Edit/Save/Delete/Upload/Atur Akses di-gate keras oleh `canEditSopWorkflow(session)` (khusus akun Warehouse).
 */

import { UserSession } from '../types';
import {
  fulfilmentSupabaseFetch,
  fetchFulfilmentWatermark,
} from './onlineFulfilmentService';
import {
  getSystemDocs,
  saveSystemDoc,
  supabaseFetch,
} from './supabase';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import { uploadImageToGdrive } from './gdriveUpload';
import {
  SOP_ACCESS_CONFIG_LS_KEY,
  canEditSopWorkflow,
  canViewSopWorkflow,
} from './permissions';
import { recordActivity } from './activityLogService';
import {
  SopAccessConfig,
  SopReadAckRecord,
  SopWorkflowModule,
  cloneDefaultSopWorkflows,
  sanitizeWorkflowNoBase64,
} from '../data/defaultSopWorkflows';

// =========================================================================
// CONSTANTS & KEYS
// =========================================================================

const TABLE_WORKFLOWS = 'wms_sop_workflows';
const TABLE_SETTINGS = 'wms_sop_settings';
const TABLE_ACKS = 'wms_sop_acknowledgements';

const DOC_WORKFLOWS = 'wms_sop_workflows_v1';
const DOC_SETTINGS = 'wms_sop_settings_v1';
const DOC_ACKS = 'wms_sop_acks_v1';
const SETTINGS_ROW_ID = 'sop_access_v1';

const IDB_WORKFLOWS_KEY = 'wms_sop_workflows_idb_v1';
const IDB_WORKFLOWS_META_KEY = 'wms_sop_workflows_meta_v1';
const LS_ACCESS_WM_KEY = 'wms_sop_access_wm_v1';
const LS_ACCESS_FETCHED_AT_KEY = 'wms_sop_access_fetched_at_v1';
const LS_CHECKLIST_PREFIX = 'wms_sop_local_checklist_v1_';

const SWR_TTL_MS = 5 * 60 * 1000;
const ACK_TEAM_SWR_MS = 60 * 1000;

export interface SopWorkflowsFetchResult {
  workflows: SopWorkflowModule[];
  source: 'supabase_b' | 'system_docs' | 'default_local' | 'cache';
  isCloudSeeded: boolean;
  lastSyncedAt: string;
}

interface SopWorkflowsCacheMeta {
  watermark: string;
  totalCount: number;
  source: 'supabase_b' | 'system_docs';
  isCloudSeeded: boolean;
  syncedAt: string;
  archivedIds?: string[];
}

// Session-scoped missing-table cache (prevents repeated 404 requests)
const missingTableCache: Record<string, boolean> = {};

// In-memory SWR & in-flight deduplication
let memWorkflows: SopWorkflowModule[] | null = null;
let memWorkflowsMeta: SopWorkflowsCacheMeta | null = null;
let memWorkflowsFetchedAt = 0;
let inflightWorkflows: Promise<SopWorkflowsFetchResult> | null = null;

let memAccessConfig: SopAccessConfig | null = null;
let memAccessFetchedAt = 0;
let inflightAccessConfig: Promise<SopAccessConfig> | null = null;

let memMyAcksUser = '';
let memMyAcks: SopReadAckRecord[] = [];
let memMyAcksFetchedAt = 0;

let memTeamAcks: SopReadAckRecord[] | null = null;
let memTeamAcksWatermark = '';
let memTeamAcksFetchedAt = 0;

// =========================================================================
// HELPERS
// =========================================================================

function isMissingTableError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('404') ||
    msg.includes('42p01') ||
    msg.includes('pgrst205') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function normalizeUserList(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const clean = String(item || '').trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.sort();
}

function normalizeAccessConfig(raw: any): SopAccessConfig {
  return {
    id: SETTINGS_ROW_ID,
    allow_all_employees: raw?.allow_all_employees !== false,
    allowed_usernames: normalizeUserList(raw?.allowed_usernames),
    excluded_usernames: normalizeUserList(raw?.excluded_usernames),
    custom_pic_options: Array.isArray(raw?.custom_pic_options)
      ? raw.custom_pic_options.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [],
    custom_zone_suggestions: Array.isArray(raw?.custom_zone_suggestions)
      ? raw.custom_zone_suggestions.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [],
    updated_by: raw?.updated_by ? String(raw.updated_by) : '',
    updated_at: raw?.updated_at ? String(raw.updated_at) : '',
  };
}

function areAccessConfigsEqual(a: SopAccessConfig | null, b: SopAccessConfig): boolean {
  if (!a) return false;
  if (a.allow_all_employees !== b.allow_all_employees) return false;
  if (a.allowed_usernames.join('|') !== b.allowed_usernames.join('|')) return false;
  if (a.excluded_usernames.join('|') !== b.excluded_usernames.join('|')) return false;
  return true;
}

function persistAccessConfigLocal(cfg: SopAccessConfig, notifyIfChanged: boolean) {
  let prev: SopAccessConfig | null = memAccessConfig;
  if (!prev) {
    try {
      const raw = window.localStorage.getItem(SOP_ACCESS_CONFIG_LS_KEY);
      if (raw) prev = normalizeAccessConfig(JSON.parse(raw));
    } catch {}
  }

  memAccessConfig = cfg;
  try {
    window.localStorage.setItem(SOP_ACCESS_CONFIG_LS_KEY, JSON.stringify(cfg));
    if (cfg.updated_at) {
      window.localStorage.setItem(LS_ACCESS_WM_KEY, cfg.updated_at);
    }
    window.localStorage.setItem(LS_ACCESS_FETCHED_AT_KEY, String(Date.now()));
  } catch {}

  if (notifyIfChanged && !areAccessConfigsEqual(prev, cfg) && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('wms_sop_access_changed', { detail: cfg }));
  }
}

function mapDbRowToModule(row: any): SopWorkflowModule {
  return {
    id: String(row.id),
    docCode: String(row.doc_code || row.docCode || 'SOP-WH-01'),
    title: String(row.title || 'Modul SOP'),
    version: String(row.version || 'Rev 1.0'),
    phase: String(row.phase || 'Improvement Design'),
    owner: String(row.owner || 'Warehouse / Kepala Gudang'),
    effectiveDate: String(row.effective_date || row.effectiveDate || ''),
    scope: String(row.scope || ''),
    category: String(row.category || 'Operasional'),
    isRecommendedGap: Boolean(row.is_recommended_gap ?? row.isRecommendedGap),
    sortOrder: Number.isFinite(Number(row.sort_order ?? row.sortOrder))
      ? Number(row.sort_order ?? row.sortOrder)
      : 99,
    nodes: Array.isArray(row.nodes) ? row.nodes : [],
    revisionLogs: Array.isArray(row.revision_logs ?? row.revisionLogs)
      ? (row.revision_logs ?? row.revisionLogs).slice(0, 15)
      : [],
    isArchived: Boolean(row.is_archived ?? row.isArchived),
    updatedBy: String(row.updated_by || row.updatedBy || ''),
    updatedAt: String(row.updated_at || row.updatedAt || ''),
    createdAt: String(row.created_at || row.createdAt || ''),
  };
}

function mapModuleToDbRow(wf: SopWorkflowModule, updatedBy: string, nowIso: string) {
  const clean = sanitizeWorkflowNoBase64(wf);
  return {
    id: clean.id,
    doc_code: clean.docCode || 'SOP-WH-01',
    title: clean.title || 'Modul SOP',
    version: clean.version || 'Rev 1.0',
    phase: clean.phase || 'Improvement Design',
    owner: clean.owner || 'Warehouse / Kepala Gudang',
    effective_date: clean.effectiveDate || '',
    scope: clean.scope || '',
    category: clean.category || 'Operasional',
    is_recommended_gap: Boolean(clean.isRecommendedGap),
    sort_order: Number.isFinite(Number(clean.sortOrder)) ? Number(clean.sortOrder) : 99,
    nodes: clean.nodes || [],
    revision_logs: (clean.revisionLogs || []).slice(0, 15),
    is_archived: Boolean(clean.isArchived),
    updated_by: updatedBy,
    updated_at: nowIso,
  };
}

async function fetchSystemDocWatermark(sectionId: string): Promise<string> {
  try {
    const rows = await supabaseFetch<Array<{ updated_at?: string }>>(
      'wms_system_docs',
      'GET',
      null,
      `section_id=eq.${encodeURIComponent(sectionId)}&select=updated_at&limit=1`
    );
    return Array.isArray(rows) && rows[0]?.updated_at ? String(rows[0].updated_at) : '';
  } catch {
    return '';
  }
}

function sortModules(list: SopWorkflowModule[]): SopWorkflowModule[] {
  return [...list].sort((a, b) => {
    const oa = Number.isFinite(Number(a.sortOrder)) ? Number(a.sortOrder) : 99;
    const ob = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 99;
    if (oa !== ob) return oa - ob;
    return a.docCode.localeCompare(b.docCode);
  });
}

/**
 * Menggabungkan template bawaan baru (mis. SOP-QC-01 Fashion Wanita) ke daftar cloud eksisting
 * TANPA menimpa modul yang sudah diedit pengguna dan TANPA membangkitkan kembali modul yang sengaja di-archive.
 */
function mergeMissingBuiltInDefaults(
  activeList: SopWorkflowModule[],
  knownOrArchivedIds: Set<string>
): SopWorkflowModule[] {
  const existingIds = new Set(activeList.map((w) => w.id));
  const defaults = cloneDefaultSopWorkflows();
  let changed = false;
  const legacyQcTitle =
    '6. SOP Quality Control (QC) Fashion Wanita — Step-by-Step, Sortir & Penanganan Bahan';
  const merged = activeList.map((w) => {
    if (w.id === 'wf-qc-fashion-wanita' && w.title === legacyQcTitle) {
      changed = true;
      return { ...w, title: 'SOP Quality Control (QC)' };
    }
    return w;
  });
  for (const def of defaults) {
    if (!existingIds.has(def.id) && !knownOrArchivedIds.has(def.id)) {
      merged.push(def);
      changed = true;
    }
  }
  return changed ? sortModules(merged) : activeList;
}

// =========================================================================
// 1. ACCESS SETTINGS (WATERMARK GATE ~150B)
// =========================================================================

export async function fetchSopAccessConfig(forceRefresh = false): Promise<SopAccessConfig> {
  const now = Date.now();
  if (!forceRefresh && memAccessConfig && now - memAccessFetchedAt < SWR_TTL_MS) {
    return memAccessConfig;
  }
  if (!forceRefresh && !memAccessConfig) {
    try {
      const lastTs = Number(window.localStorage.getItem(LS_ACCESS_FETCHED_AT_KEY) || 0);
      const raw = window.localStorage.getItem(SOP_ACCESS_CONFIG_LS_KEY);
      if (raw && now - lastTs < SWR_TTL_MS) {
        memAccessConfig = normalizeAccessConfig(JSON.parse(raw));
        memAccessFetchedAt = lastTs;
        return memAccessConfig;
      }
    } catch {}
  }
  if (inflightAccessConfig && !forceRefresh) return inflightAccessConfig;

  const task = (async (): Promise<SopAccessConfig> => {
    try {
      const localWm = (() => {
        try { return window.localStorage.getItem(LS_ACCESS_WM_KEY) || ''; } catch { return ''; }
      })();
      const localCfg = (() => {
        try {
          const raw = window.localStorage.getItem(SOP_ACCESS_CONFIG_LS_KEY);
          return raw ? normalizeAccessConfig(JSON.parse(raw)) : null;
        } catch { return null; }
      })();

      // Primary: Supabase B wms_sop_settings
      if (!missingTableCache[TABLE_SETTINGS]) {
        try {
          if (!forceRefresh && localWm && localCfg) {
            const wm = await fetchFulfilmentWatermark(TABLE_SETTINGS, 'updated_at', `id=eq.${SETTINGS_ROW_ID}`);
            if (wm && wm.latestMarker && wm.latestMarker === localWm) {
              memAccessConfig = localCfg;
              memAccessFetchedAt = Date.now();
              try { window.localStorage.setItem(LS_ACCESS_FETCHED_AT_KEY, String(memAccessFetchedAt)); } catch {}
              return localCfg;
            }
          }
          const rows = await fulfilmentSupabaseFetch<any[]>(
            TABLE_SETTINGS,
            'GET',
            null,
            `id=eq.${SETTINGS_ROW_ID}&select=id,allow_all_employees,allowed_usernames,excluded_usernames,custom_pic_options,custom_zone_suggestions,updated_by,updated_at&limit=1`
          );
          const cfg = rows && rows[0]
            ? normalizeAccessConfig(rows[0])
            : normalizeAccessConfig({ id: SETTINGS_ROW_ID, allow_all_employees: true });
          memAccessFetchedAt = Date.now();
          persistAccessConfigLocal(cfg, true);
          return cfg;
        } catch (err) {
          if (isMissingTableError(err)) {
            missingTableCache[TABLE_SETTINGS] = true;
          } else {
            throw err;
          }
        }
      }

      // Fallback: wms_system_docs (Supabase A)
      if (!forceRefresh && localWm && localCfg) {
        const remoteWm = await fetchSystemDocWatermark(DOC_SETTINGS);
        if (remoteWm && remoteWm === localWm) {
          memAccessConfig = localCfg;
          memAccessFetchedAt = Date.now();
          try { window.localStorage.setItem(LS_ACCESS_FETCHED_AT_KEY, String(memAccessFetchedAt)); } catch {}
          return localCfg;
        }
      }
      const docs = await getSystemDocs(DOC_SETTINGS, forceRefresh);
      let cfg = normalizeAccessConfig({ id: SETTINGS_ROW_ID, allow_all_employees: true });
      if (docs && docs[0]?.content) {
        try {
          const parsed = JSON.parse(docs[0].content);
          cfg = normalizeAccessConfig({ ...parsed, updated_at: docs[0].updated_at || parsed.updated_at });
        } catch {}
      }
      memAccessFetchedAt = Date.now();
      persistAccessConfigLocal(cfg, true);
      return cfg;
    } catch (err) {
      console.warn('[SOP] Fallback lokal saat mengambil pengaturan akses:', (err as any)?.message || err);
      const fallback = (() => {
        try {
          const raw = window.localStorage.getItem(SOP_ACCESS_CONFIG_LS_KEY);
          return raw ? normalizeAccessConfig(JSON.parse(raw)) : null;
        } catch { return null; }
      })();
      return fallback || memAccessConfig || normalizeAccessConfig({ allow_all_employees: true });
    } finally {
      inflightAccessConfig = null;
    }
  })();

  inflightAccessConfig = task;
  return task;
}

export async function saveSopAccessConfig(
  config: Partial<SopAccessConfig>,
  session: UserSession | null
): Promise<SopAccessConfig> {
  if (!canEditSopWorkflow(session)) {
    throw new Error('Hanya akun Warehouse yang berwenang mengubah pengaturan akses SOP.');
  }
  const nowIso = new Date().toISOString();
  const updatedBy = session?.name || session?.username || 'warehouse';
  recordActivity({
    module: 'sistem',
    subModule: 'sop_workflow',
    action: 'update',
    severity: 'warning',
    entityType: 'sop_settings',
    entityId: 'sop_access_v1',
    summary: 'Perbarui pengaturan akses SOP & Alur Kerja',
    actorOverride: session ? { username: session.username, name: session.name, role: session.role } : undefined,
  });
  const normalized = normalizeAccessConfig({
    ...config,
    id: SETTINGS_ROW_ID,
    updated_by: updatedBy,
    updated_at: nowIso,
  });

  let savedToSupabaseB = false;
  if (!missingTableCache[TABLE_SETTINGS]) {
    try {
      await fulfilmentSupabaseFetch(
        TABLE_SETTINGS,
        'POST',
        [normalized],
        'on_conflict=id',
        false
      );
      savedToSupabaseB = true;
    } catch (err) {
      if (isMissingTableError(err)) {
        missingTableCache[TABLE_SETTINGS] = true;
      } else {
        throw err;
      }
    }
  }

  if (!savedToSupabaseB) {
    await saveSystemDoc({
      section_id: DOC_SETTINGS,
      content: JSON.stringify(normalized),
      updated_by: updatedBy,
      updated_at: nowIso,
    });
  }

  memAccessFetchedAt = Date.now();
  persistAccessConfigLocal(normalized, true);
  return normalized;
}

// =========================================================================
// 2. WORKFLOW MODULES (INDEXEDDB + WATERMARK GATE + DELTA SYNC)
// =========================================================================

async function persistWorkflowsLocal(list: SopWorkflowModule[], meta: SopWorkflowsCacheMeta) {
  const sorted = sortModules(list.filter((w) => !w.isArchived));
  memWorkflows = sorted;
  memWorkflowsMeta = meta;
  memWorkflowsFetchedAt = Date.now();
  try {
    await Promise.all([
      setLocalDbMeta(IDB_WORKFLOWS_KEY, sorted),
      setLocalDbMeta(IDB_WORKFLOWS_META_KEY, meta),
    ]);
  } catch {}
}

async function readWorkflowsLocal(): Promise<{
  workflows: SopWorkflowModule[] | null;
  meta: SopWorkflowsCacheMeta | null;
}> {
  if (memWorkflows && memWorkflowsMeta) {
    return { workflows: memWorkflows, meta: memWorkflowsMeta };
  }
  try {
    const [wfRaw, metaRaw] = await Promise.all([
      getLocalDbMeta(IDB_WORKFLOWS_KEY),
      getLocalDbMeta(IDB_WORKFLOWS_META_KEY),
    ]);
    const workflows = Array.isArray(wfRaw) ? (wfRaw as SopWorkflowModule[]) : null;
    const meta = metaRaw && typeof metaRaw === 'object' ? (metaRaw as SopWorkflowsCacheMeta) : null;
    if (workflows && meta) {
      memWorkflows = workflows;
      memWorkflowsMeta = meta;
    }
    return { workflows, meta };
  } catch {
    return { workflows: null, meta: null };
  }
}

export async function fetchSopWorkflows(
  session: UserSession | null,
  forceRefresh = false
): Promise<SopWorkflowsFetchResult> {
  if (!canViewSopWorkflow(session)) {
    return {
      workflows: [],
      source: 'cache',
      isCloudSeeded: false,
      lastSyncedAt: '',
    };
  }

  const now = Date.now();
  if (!forceRefresh && memWorkflows && memWorkflowsMeta && now - memWorkflowsFetchedAt < SWR_TTL_MS) {
    return {
      workflows: memWorkflows,
      source: 'cache',
      isCloudSeeded: memWorkflowsMeta.isCloudSeeded,
      lastSyncedAt: memWorkflowsMeta.syncedAt,
    };
  }

  if (inflightWorkflows && !forceRefresh) return inflightWorkflows;

  const task = (async (): Promise<SopWorkflowsFetchResult> => {
    const { workflows: localWfs, meta: localMeta } = await readWorkflowsLocal();

    try {
      // Primary: Supabase B wms_sop_workflows (1 row per module, delta sync)
      if (!missingTableCache[TABLE_WORKFLOWS]) {
        try {
          const wm = await fetchFulfilmentWatermark(TABLE_WORKFLOWS, 'updated_at');

          // Unchanged watermark gate (~150B)
          if (
            !forceRefresh &&
            wm &&
            localMeta &&
            localMeta.source === 'supabase_b' &&
            localWfs &&
            localWfs.length > 0 &&
            wm.totalCount >= 0 &&
            wm.totalCount === localMeta.totalCount &&
            wm.latestMarker === localMeta.watermark
          ) {
            const knownArchived = new Set(localMeta.archivedIds || []);
            const withDefaults = mergeMissingBuiltInDefaults(localWfs, knownArchived);
            memWorkflows = withDefaults;
            memWorkflowsFetchedAt = Date.now();
            return {
              workflows: withDefaults,
              source: 'cache',
              isCloudSeeded: localMeta.isCloudSeeded,
              lastSyncedAt: localMeta.syncedAt,
            };
          }

          // Incremental delta sync when local cache exists and table only got updates
          if (
            !forceRefresh &&
            wm &&
            localMeta &&
            localMeta.source === 'supabase_b' &&
            localMeta.watermark &&
            localWfs &&
            localWfs.length > 0 &&
            wm.latestMarker > localMeta.watermark &&
            wm.totalCount >= localMeta.totalCount
          ) {
            const deltaRows = await fulfilmentSupabaseFetch<any[]>(
              TABLE_WORKFLOWS,
              'GET',
              null,
              `updated_at=gte.${encodeURIComponent(localMeta.watermark)}&select=id,doc_code,title,version,phase,owner,effective_date,scope,category,is_recommended_gap,sort_order,nodes,revision_logs,is_archived,updated_by,updated_at,created_at&order=updated_at.asc&limit=50`
            );
            const map = new Map(localWfs.map((w) => [w.id, w]));
            const archivedSet = new Set(localMeta.archivedIds || []);
            for (const row of deltaRows || []) {
              const mod = mapDbRowToModule(row);
              if (mod.isArchived) {
                map.delete(mod.id);
                archivedSet.add(mod.id);
              } else {
                map.set(mod.id, mod);
                archivedSet.delete(mod.id);
              }
            }
            const merged = mergeMissingBuiltInDefaults(
              sortModules(Array.from(map.values())),
              archivedSet
            );
            const syncedAt = new Date().toISOString();
            const newMeta: SopWorkflowsCacheMeta = {
              watermark: wm.latestMarker,
              totalCount: wm.totalCount >= 0 ? wm.totalCount : merged.length,
              source: 'supabase_b',
              isCloudSeeded: merged.length > 0,
              syncedAt,
              archivedIds: Array.from(archivedSet),
            };
            await persistWorkflowsLocal(merged, newMeta);
            return {
              workflows: merged,
              source: 'supabase_b',
              isCloudSeeded: newMeta.isCloudSeeded,
              lastSyncedAt: syncedAt,
            };
          }

          // Full fetch (table is small: ~10-25 SOP modules; include archived IDs in single pass)
          const rows = await fulfilmentSupabaseFetch<any[]>(
            TABLE_WORKFLOWS,
            'GET',
            null,
            'select=id,doc_code,title,version,phase,owner,effective_date,scope,category,is_recommended_gap,sort_order,nodes,revision_logs,is_archived,updated_by,updated_at,created_at&order=sort_order.asc&limit=100'
          );

          if (!Array.isArray(rows) || rows.length === 0) {
            const defaults = cloneDefaultSopWorkflows();
            const syncedAt = new Date().toISOString();
            memWorkflows = defaults;
            memWorkflowsMeta = {
              watermark: wm?.latestMarker || '',
              totalCount: wm?.totalCount || 0,
              source: 'supabase_b',
              isCloudSeeded: false,
              syncedAt,
              archivedIds: [],
            };
            memWorkflowsFetchedAt = Date.now();
            return {
              workflows: defaults,
              source: 'default_local',
              isCloudSeeded: false,
              lastSyncedAt: syncedAt,
            };
          }

          const allMapped = rows.map(mapDbRowToModule);
          const archivedIds = allMapped.filter((w) => w.isArchived).map((w) => w.id);
          const activeOnly = sortModules(allMapped.filter((w) => !w.isArchived));
          const loaded = mergeMissingBuiltInDefaults(activeOnly, new Set(archivedIds));
          let maxWm = wm?.latestMarker || '';
          for (const w of allMapped) {
            if (w.updatedAt && (!maxWm || w.updatedAt > maxWm)) maxWm = w.updatedAt;
          }
          const syncedAt = new Date().toISOString();
          const newMeta: SopWorkflowsCacheMeta = {
            watermark: maxWm,
            totalCount: wm && wm.totalCount >= 0 ? wm.totalCount : allMapped.length,
            source: 'supabase_b',
            isCloudSeeded: true,
            syncedAt,
            archivedIds,
          };
          await persistWorkflowsLocal(loaded, newMeta);
          return {
            workflows: loaded,
            source: 'supabase_b',
            isCloudSeeded: true,
            lastSyncedAt: syncedAt,
          };
        } catch (err) {
          if (isMissingTableError(err)) {
            missingTableCache[TABLE_WORKFLOWS] = true;
          } else {
            throw err;
          }
        }
      }

      // Fallback: wms_system_docs (Supabase A)
      if (!forceRefresh && localMeta?.source === 'system_docs' && localMeta.watermark && localWfs?.length) {
        const remoteWm = await fetchSystemDocWatermark(DOC_WORKFLOWS);
        if (remoteWm && remoteWm === localMeta.watermark) {
          const withDefaults = mergeMissingBuiltInDefaults(localWfs, new Set(localMeta.archivedIds || []));
          memWorkflows = withDefaults;
          memWorkflowsFetchedAt = Date.now();
          return {
            workflows: withDefaults,
            source: 'cache',
            isCloudSeeded: localMeta.isCloudSeeded,
            lastSyncedAt: localMeta.syncedAt,
          };
        }
      }

      const docs = await getSystemDocs(DOC_WORKFLOWS, forceRefresh);
      if (docs && docs[0]?.content) {
        const parsed = JSON.parse(docs[0].content);
        const rawList = Array.isArray(parsed?.workflows) ? parsed.workflows : [];
        if (rawList.length > 0) {
          const allMapped = rawList.map(mapDbRowToModule);
          const archivedIds = allMapped.filter((w) => w.isArchived).map((w) => w.id);
          const loaded = mergeMissingBuiltInDefaults(
            sortModules(allMapped.filter((w) => !w.isArchived)),
            new Set(archivedIds)
          );
          const syncedAt = new Date().toISOString();
          const newMeta: SopWorkflowsCacheMeta = {
            watermark: docs[0].updated_at || syncedAt,
            totalCount: allMapped.length,
            source: 'system_docs',
            isCloudSeeded: true,
            syncedAt,
            archivedIds,
          };
          await persistWorkflowsLocal(loaded, newMeta);
          return {
            workflows: loaded,
            source: 'system_docs',
            isCloudSeeded: true,
            lastSyncedAt: syncedAt,
          };
        }
      }

      const defaults = cloneDefaultSopWorkflows();
      const syncedAt = new Date().toISOString();
      memWorkflows = defaults;
      memWorkflowsMeta = {
        watermark: '',
        totalCount: 0,
        source: 'system_docs',
        isCloudSeeded: false,
        syncedAt,
      };
      memWorkflowsFetchedAt = Date.now();
      return {
        workflows: defaults,
        source: 'default_local',
        isCloudSeeded: false,
        lastSyncedAt: syncedAt,
      };
    } catch (err) {
      console.warn('[SOP] Gagal sinkron cloud, pakai cache lokal:', (err as any)?.message || err);
      const fallbackList = localWfs && localWfs.length > 0 ? localWfs : cloneDefaultSopWorkflows();
      return {
        workflows: fallbackList,
        source: localWfs?.length ? 'cache' : 'default_local',
        isCloudSeeded: Boolean(localMeta?.isCloudSeeded),
        lastSyncedAt: localMeta?.syncedAt || '',
      };
    } finally {
      inflightWorkflows = null;
    }
  })();

  inflightWorkflows = task;
  return task;
}

export async function saveSopWorkflowModules(
  allCurrentWorkflows: SopWorkflowModule[],
  changedIds: string[],
  archivedIds: string[],
  session: UserSession | null,
  revisionNote?: string
): Promise<SopWorkflowsFetchResult> {
  if (!canEditSopWorkflow(session)) {
    throw new Error('Hanya akun Warehouse yang dapat menyimpan perubahan SOP.');
  }

  const nowIso = new Date().toISOString();
  const updatedBy = session?.name || session?.username || 'warehouse';
  recordActivity({
    module: 'sistem',
    subModule: 'sop_workflow',
    action: 'bulk',
    severity: 'warning',
    entityType: 'sop_workflow',
    entityId: changedIds.slice(0, 2).join(',') || 'SOP',
    summary: `Simpan perubahan SOP (${changedIds.length} modul diubah, ${archivedIds.length} diarsipkan)${revisionNote ? ` · ${revisionNote}` : ''}`,
    actorOverride: session ? { username: session.username, name: session.name, role: session.role } : undefined,
  });
  const changedSet = new Set(changedIds);
  const archivedSet = new Set(archivedIds);

  const enrichedAll = sortModules(
    allCurrentWorkflows.map((wf, idx) => {
      const sanitized = sanitizeWorkflowNoBase64({ ...wf, sortOrder: wf.sortOrder ?? idx + 1 });
      if (!changedSet.has(wf.id)) return sanitized;
      const existingLogs = Array.isArray(sanitized.revisionLogs) ? sanitized.revisionLogs : [];
      const nextLogs = revisionNote
        ? [
            { at: nowIso, by: updatedBy, version: sanitized.version, note: revisionNote },
            ...existingLogs,
          ].slice(0, 15)
        : existingLogs.slice(0, 15);
      return {
        ...sanitized,
        revisionLogs: nextLogs,
        updatedBy,
        updatedAt: nowIso,
      };
    })
  );

  let savedSource: 'supabase_b' | 'system_docs' = 'system_docs';

  if (!missingTableCache[TABLE_WORKFLOWS]) {
    try {
      const rowsToUpsert: any[] = [];
      for (const wf of enrichedAll) {
        if (changedSet.has(wf.id) || !memWorkflowsMeta?.isCloudSeeded) {
          rowsToUpsert.push(mapModuleToDbRow(wf, updatedBy, nowIso));
        }
      }
      for (const delId of archivedSet) {
        rowsToUpsert.push({
          id: delId,
          doc_code: 'ARCHIVED',
          title: 'Archived SOP',
          is_archived: true,
          updated_by: updatedBy,
          updated_at: nowIso,
        });
      }

      if (rowsToUpsert.length > 0) {
        await fulfilmentSupabaseFetch(
          TABLE_WORKFLOWS,
          'POST',
          rowsToUpsert,
          'on_conflict=id',
          false
        );
      }
      savedSource = 'supabase_b';
    } catch (err) {
      if (isMissingTableError(err)) {
        missingTableCache[TABLE_WORKFLOWS] = true;
      } else {
        throw err;
      }
    }
  }

  if (savedSource === 'system_docs') {
    await saveSystemDoc({
      section_id: DOC_WORKFLOWS,
      content: JSON.stringify({
        workflows: enrichedAll.map((wf) => ({
          ...wf,
          isArchived: false,
        })),
        updatedAt: nowIso,
      }),
      updated_by: updatedBy,
      updated_at: nowIso,
    });
  }

  const finalList = enrichedAll.filter((w) => !archivedSet.has(w.id));
  const mergedArchivedIds = Array.from(new Set([...(memWorkflowsMeta?.archivedIds || []), ...archivedSet]));
  const newMeta: SopWorkflowsCacheMeta = {
    watermark: nowIso,
    totalCount: finalList.length + mergedArchivedIds.length,
    source: savedSource,
    isCloudSeeded: true,
    syncedAt: nowIso,
    archivedIds: mergedArchivedIds,
  };
  await persistWorkflowsLocal(finalList, newMeta);

  return {
    workflows: finalList,
    source: savedSource,
    isCloudSeeded: true,
    lastSyncedAt: nowIso,
  };
}

export async function seedDefaultSopWorkflowsToCloud(
  defaults: SopWorkflowModule[],
  session: UserSession | null
): Promise<SopWorkflowsFetchResult> {
  return saveSopWorkflowModules(
    defaults,
    defaults.map((w) => w.id),
    [],
    session,
    `Reset & sinkron ${defaults.length} template awal SOP`
  );
}

// =========================================================================
// 3. UPLOAD FOTO LANGKAH KE GOOGLE DRIVE (CLIENT COMPRESSION, NO BASE64 DB)
// =========================================================================

function compressImageFileToDataUrl(file: File, maxDimension = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung kompresi gambar.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadSopStepPhotoToGdrive(
  file: File,
  docCode: string,
  stepCode: string,
  session: UserSession | null
): Promise<{ url: string; fileId?: string }> {
  if (!canEditSopWorkflow(session)) {
    throw new Error('Hanya akun Warehouse yang dapat mengunggah foto SOP.');
  }
  const compressedDataUrl = await compressImageFileToDataUrl(file, 1280, 0.82);
  const safeDoc = docCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeStep = stepCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `SOP_${safeDoc}_${safeStep}_${Date.now()}.jpg`;

  const result = await uploadImageToGdrive(compressedDataUrl, fileName, 'SOP Workflow');
  if (!result.success || !result.url || !result.url.startsWith('http')) {
    throw new Error(result.error || 'Gagal mengunggah foto ke Google Drive. Coba ulang beberapa saat lagi.');
  }
  return { url: result.url, fileId: result.fileId };
}

// =========================================================================
// 4. KONFIRMASI BACA / PAHAM SOP (READ ACKNOWLEDGEMENTS)
// =========================================================================

export async function fetchMySopAcknowledgements(
  username: string,
  forceRefresh = false
): Promise<SopReadAckRecord[]> {
  const uname = String(username || '').trim().toLowerCase();
  if (!uname) return [];

  if (!forceRefresh && memMyAcksUser === uname && Date.now() - memMyAcksFetchedAt < SWR_TTL_MS) {
    return memMyAcks;
  }

  try {
    if (!missingTableCache[TABLE_ACKS]) {
      try {
        const rows = await fulfilmentSupabaseFetch<SopReadAckRecord[]>(
          TABLE_ACKS,
          'GET',
          null,
          `username=eq.${encodeURIComponent(uname)}&select=id,workflow_id,doc_code,version,username,employee_name,nik,divisi,acknowledged_at&limit=100`
        );
        memMyAcksUser = uname;
        memMyAcks = Array.isArray(rows) ? rows : [];
        memMyAcksFetchedAt = Date.now();
        return memMyAcks;
      } catch (err) {
        if (isMissingTableError(err)) {
          missingTableCache[TABLE_ACKS] = true;
        } else {
          throw err;
        }
      }
    }

    const docs = await getSystemDocs(DOC_ACKS, forceRefresh);
    let all: SopReadAckRecord[] = [];
    if (docs && docs[0]?.content) {
      try {
        const parsed = JSON.parse(docs[0].content);
        all = Array.isArray(parsed?.records) ? parsed.records : [];
      } catch {}
    }
    memMyAcksUser = uname;
    memMyAcks = all.filter((r) => String(r.username || '').toLowerCase() === uname);
    memMyAcksFetchedAt = Date.now();
    return memMyAcks;
  } catch {
    return memMyAcksUser === uname ? memMyAcks : [];
  }
}

export async function confirmSopReadAcknowledgement(
  wf: SopWorkflowModule,
  session: UserSession | null
): Promise<SopReadAckRecord> {
  if (!session || !canViewSopWorkflow(session)) {
    throw new Error('Tidak memiliki izin mengakses SOP ini.');
  }
  const uname = String(session.username || '').trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const record: SopReadAckRecord = {
    id: `${wf.id}__${uname}`,
    workflow_id: wf.id,
    doc_code: wf.docCode,
    version: wf.version,
    username: uname,
    employee_name: session.name || session.username,
    nik: session.nik || '',
    divisi: session.divisi || session.role || '',
    acknowledged_at: nowIso,
    updated_at: nowIso,
  };

  let savedToSupabaseB = false;
  if (!missingTableCache[TABLE_ACKS]) {
    try {
      await fulfilmentSupabaseFetch(TABLE_ACKS, 'POST', [record], 'on_conflict=id', false);
      savedToSupabaseB = true;
    } catch (err) {
      if (isMissingTableError(err)) {
        missingTableCache[TABLE_ACKS] = true;
      } else {
        throw err;
      }
    }
  }

  if (!savedToSupabaseB) {
    const docs = await getSystemDocs(DOC_ACKS, true);
    let all: SopReadAckRecord[] = [];
    if (docs && docs[0]?.content) {
      try {
        const parsed = JSON.parse(docs[0].content);
        all = Array.isArray(parsed?.records) ? parsed.records : [];
      } catch {}
    }
    const filtered = all.filter((r) => r.id !== record.id);
    filtered.unshift(record);
    await saveSystemDoc({
      section_id: DOC_ACKS,
      content: JSON.stringify({ records: filtered.slice(0, 1500) }),
      updated_by: uname,
      updated_at: nowIso,
    });
  }

  // Update in-memory user acks & invalidate team cache
  const nextMy = memMyAcks.filter((r) => r.id !== record.id);
  nextMy.unshift(record);
  memMyAcksUser = uname;
  memMyAcks = nextMy;
  memMyAcksFetchedAt = Date.now();
  memTeamAcksFetchedAt = 0;

  return record;
}

export async function fetchAllSopAcknowledgements(
  session: UserSession | null,
  forceRefresh = false
): Promise<SopReadAckRecord[]> {
  if (!canEditSopWorkflow(session)) return [];

  if (!forceRefresh && memTeamAcks && Date.now() - memTeamAcksFetchedAt < ACK_TEAM_SWR_MS) {
    return memTeamAcks;
  }

  if (!missingTableCache[TABLE_ACKS]) {
    try {
      if (!forceRefresh && memTeamAcks && memTeamAcksWatermark) {
        const wm = await fetchFulfilmentWatermark(TABLE_ACKS, 'updated_at');
        if (wm && wm.latestMarker === memTeamAcksWatermark) {
          memTeamAcksFetchedAt = Date.now();
          return memTeamAcks;
        }
      }
      const rows = await fulfilmentSupabaseFetch<SopReadAckRecord[]>(
        TABLE_ACKS,
        'GET',
        null,
        'select=id,workflow_id,doc_code,version,username,employee_name,nik,divisi,acknowledged_at,updated_at&order=acknowledged_at.desc&limit=1000'
      );
      memTeamAcks = Array.isArray(rows) ? rows : [];
      memTeamAcksWatermark = memTeamAcks[0]?.updated_at || memTeamAcks[0]?.acknowledged_at || '';
      memTeamAcksFetchedAt = Date.now();
      return memTeamAcks;
    } catch (err) {
      if (isMissingTableError(err)) {
        missingTableCache[TABLE_ACKS] = true;
      } else {
        throw err;
      }
    }
  }

  const docs = await getSystemDocs(DOC_ACKS, forceRefresh);
  let all: SopReadAckRecord[] = [];
  if (docs && docs[0]?.content) {
    try {
      const parsed = JSON.parse(docs[0].content);
      all = Array.isArray(parsed?.records) ? parsed.records : [];
    } catch {}
  }
  memTeamAcks = all;
  memTeamAcksFetchedAt = Date.now();
  return all;
}

// =========================================================================
// 5. LOCAL CHECKLIST PROGRESS (100% LOCALSTORAGE, 0 BYTE EGRESS)
// =========================================================================

export function loadLocalSopChecklist(workflowId: string): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(`${LS_CHECKLIST_PREFIX}${workflowId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalSopChecklist(workflowId: string, checks: Record<string, boolean>): void {
  try {
    window.localStorage.setItem(`${LS_CHECKLIST_PREFIX}${workflowId}`, JSON.stringify(checks));
  } catch {}
}

export function clearLocalSopChecklist(workflowId: string): void {
  try {
    window.localStorage.removeItem(`${LS_CHECKLIST_PREFIX}${workflowId}`);
  } catch {}
}
