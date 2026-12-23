import { getSystemDocs, saveSystemDoc, supabaseFetch } from './supabase';
import {
  registerWaOperatorAliases,
  type WaOperatorAliasRule,
} from '../utils/userResolver';

export type { WaOperatorAliasRule };

export const WA_OPERATOR_ALIASES_DOC_ID = 'wa_operator_aliases_v1';
const LS_ALIASES_KEY = 'wms_wa_operator_aliases_v1';
const LS_ALIASES_WM_KEY = 'wms_wa_operator_aliases_wm_v1';
const ALIASES_SWR_MS = 60 * 1000;

let memoryAliasesCache: WaOperatorAliasRule[] | null = null;
let memoryAliasesLastFetch = 0;
let inflightAliasesPromise: Promise<WaOperatorAliasRule[]> | null = null;

function normalizeRules(raw: unknown): WaOperatorAliasRule[] {
  if (!Array.isArray(raw)) return [];
  const out: WaOperatorAliasRule[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const matchKey = String((item as any).matchKey || '').trim();
    const targetUsername = String((item as any).targetUsername || '').trim().toLowerCase();
    if (!matchKey || !targetUsername) continue;
    const dedup = matchKey.toLowerCase();
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    out.push({
      id: String((item as any).id || `wa_alias_${dedup}`),
      matchKey,
      targetUsername,
      targetName: (item as any).targetName ? String((item as any).targetName).trim() : undefined,
      note: (item as any).note ? String((item as any).note).trim() : undefined,
      updatedAt: String((item as any).updatedAt || new Date().toISOString()),
    });
  }
  return out;
}

function emitAliasesUpdated(rules: WaOperatorAliasRule[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('wms_wa_operator_aliases_updated', { detail: rules }));
  } catch {
    // Ignore event dispatch errors
  }
}

function persistLocalAliases(rules: WaOperatorAliasRule[], serverUpdatedAt?: string): void {
  memoryAliasesCache = rules;
  memoryAliasesLastFetch = Date.now();
  registerWaOperatorAliases(rules);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LS_ALIASES_KEY, JSON.stringify(rules));
      if (serverUpdatedAt) {
        localStorage.setItem(LS_ALIASES_WM_KEY, serverUpdatedAt);
      }
    } catch {
      // Ignore storage errors
    }
  }
}

export function loadLocalWaOperatorAliases(): WaOperatorAliasRule[] {
  if (memoryAliasesCache) return memoryAliasesCache;
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_ALIASES_KEY);
    if (raw) {
      const parsed = normalizeRules(JSON.parse(raw));
      memoryAliasesCache = parsed;
      registerWaOperatorAliases(parsed);
      return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return [];
}

/**
 * Watermark-gated fetch (~150B when unchanged) with 60s SWR and in-flight deduplication.
 */
export async function fetchWaOperatorAliases(forceRefresh = false): Promise<WaOperatorAliasRule[]> {
  if (!forceRefresh && memoryAliasesCache && Date.now() - memoryAliasesLastFetch < ALIASES_SWR_MS) {
    return memoryAliasesCache;
  }
  if (!forceRefresh && inflightAliasesPromise) {
    return inflightAliasesPromise;
  }

  const run = async (): Promise<WaOperatorAliasRule[]> => {
    const localRules = loadLocalWaOperatorAliases();
    try {
      const localWm =
        typeof window !== 'undefined' ? localStorage.getItem(LS_ALIASES_WM_KEY) || '' : '';

      if (!forceRefresh && localWm) {
        const probe = await supabaseFetch<Array<{ updated_at?: string }>>(
          'wms_system_docs',
          'GET',
          null,
          `section_id=eq.${WA_OPERATOR_ALIASES_DOC_ID}&select=updated_at&limit=1`
        ).catch(() => null);

        if (Array.isArray(probe)) {
          const remoteWm = probe[0]?.updated_at ? String(probe[0].updated_at) : '';
          if (!remoteWm) {
            // Doc does not exist yet on server
            persistLocalAliases(localRules, '');
            return localRules;
          }
          if (remoteWm === localWm) {
            memoryAliasesLastFetch = Date.now();
            return localRules;
          }
        }
      }

      const docs = await getSystemDocs(WA_OPERATOR_ALIASES_DOC_ID, true);
      const doc = Array.isArray(docs) ? docs[0] : undefined;
      if (doc?.content) {
        const parsed = normalizeRules(JSON.parse(doc.content));
        persistLocalAliases(parsed, doc.updated_at ? String(doc.updated_at) : '');
        emitAliasesUpdated(parsed);
        return parsed;
      }

      persistLocalAliases([], doc?.updated_at ? String(doc.updated_at) : '');
      return [];
    } catch (err) {
      console.warn('[WaOperatorAlias] Gagal memuat mapping operator WA:', err);
      return localRules;
    } finally {
      inflightAliasesPromise = null;
    }
  };

  inflightAliasesPromise = run();
  return inflightAliasesPromise;
}

export async function saveWaOperatorAliases(
  rules: WaOperatorAliasRule[],
  updatedBy = 'Admin WMS'
): Promise<{ success: boolean; rules: WaOperatorAliasRule[]; error?: string }> {
  const normalized = normalizeRules(rules);
  try {
    const nowIso = new Date().toISOString();
    try {
      await saveSystemDoc({
        section_id: WA_OPERATOR_ALIASES_DOC_ID,
        content: JSON.stringify(normalized),
        updated_by: updatedBy,
        updated_at: nowIso,
      });
    } catch (postErr) {
      // Explicit PATCH fallback if POST on_conflict=section_id fails on an existing doc
      try {
        await supabaseFetch(
          'wms_system_docs',
          'PATCH',
          {
            content: JSON.stringify(normalized),
            updated_by: updatedBy,
            updated_at: nowIso,
          },
          `section_id=eq.${encodeURIComponent(WA_OPERATOR_ALIASES_DOC_ID)}`
        );
      } catch {
        throw postErr;
      }
    }

    // Sync exact server updated_at watermark (~120B) so other refreshes see zero diff
    let serverWm = '';
    try {
      const probe = await supabaseFetch<Array<{ updated_at?: string }>>(
        'wms_system_docs',
        'GET',
        null,
        `section_id=eq.${WA_OPERATOR_ALIASES_DOC_ID}&select=updated_at&limit=1`
      );
      if (Array.isArray(probe) && probe[0]?.updated_at) {
        serverWm = String(probe[0].updated_at);
      }
    } catch {
      // Non-fatal
    }

    persistLocalAliases(normalized, serverWm || nowIso);
    emitAliasesUpdated(normalized);
    return { success: true, rules: normalized };
  } catch (err: any) {
    return {
      success: false,
      rules: normalized,
      error: err?.message || 'Gagal menyimpan mapping operator WA.',
    };
  }
}
