import { getSystemDocs, saveSystemDoc, supabaseFetch } from './supabase';
import { uploadImageToGdrive } from './gdriveUpload';
import { compressImageDataUri } from '../components/katalog/katalogStorage';
import { cleanProductName } from '../utils/sortUtils';
import {
  LIVE_DISPLAY_CATEGORY_ORDER,
  LiveDisplayCategoryGroup,
  normalizeDisplayProductKey,
} from './liveDisplayService';

export type StudioMixMatchSlot = LiveDisplayCategoryGroup;

export const STUDIO_MIXMATCH_SLOT_ORDER: StudioMixMatchSlot[] = LIVE_DISPLAY_CATEGORY_ORDER;

export interface StudioStylingLookItem {
  id: string;
  source: 'catalog' | 'custom';
  slot: StudioMixMatchSlot;
  productName: string;
  normalizedKey: string;
  baseStyle?: string;
  colorLabel?: string;
  sku?: string;
  productionCode?: string;
  imageUrl?: string;
  catalogBatchName?: string;
  preferredSize?: string;
  notes?: string;
  canvasX?: number;
  canvasY?: number;
  canvasWidth?: number;
  canvasZ?: number;
  addedAt: string;
  addedBy?: string;
}

export interface StudioStylingLook {
  id: string;
  title: string;
  notes?: string;
  layoutMode?: 'grid' | 'freestyle';
  canvasBg?: 'white' | 'dots' | 'cream';
  items: StudioStylingLookItem[];
  createdAt: string;
}

export interface StudioStylingSession {
  id: string;
  name: string;
  shootDate?: string;
  notes?: string;
  isActive: boolean;
  looks: StudioStylingLook[];
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export const STUDIO_MIXMATCH_DOC_ID = 'studio_mixmatch_sessions_v1';
export const STUDIO_MIXMATCH_UPDATED_EVENT = 'wms_studio_mixmatch_updated';

const LS_SESSIONS_KEY = 'wms_studio_mixmatch_sessions_v1';
const LS_WATERMARK_KEY = 'wms_studio_mixmatch_watermark_v1';
const MEMORY_SWR_TTL_MS = 60_000;

let memorySessionsCache: StudioStylingSession[] | null = null;
let memoryLastFetchedAt = 0;
let inflightSessionsFetch: Promise<StudioStylingSession[]> | null = null;

function sanitizeImageUrl(url: unknown): string | undefined {
  const s = String(url || '').trim();
  if (!s) return undefined;
  // Jangan simpan raw base64 data:image ke Supabase agar payload & egress tetap super hemat
  if (s.startsWith('data:image')) return undefined;
  return s;
}

export function createDefaultStudioLook(index = 1): StudioStylingLook {
  return {
    id: `look-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `Look ${index}`,
    notes: '',
    items: [],
    createdAt: new Date().toISOString(),
  };
}

export function createDefaultStudioStylingSession(updatedBy = 'Sistem'): StudioStylingSession {
  const now = new Date().toISOString();
  return {
    id: 'styling-utama',
    name: 'Sesi Styling Utama',
    shootDate: now.slice(0, 10),
    notes: '',
    isActive: true,
    looks: [
      {
        id: 'look-1',
        title: 'Look 1',
        notes: '',
        items: [],
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
    updatedBy,
  };
}

function sanitizeSessionsList(raw: unknown): StudioStylingSession[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [createDefaultStudioStylingSession()];
  }

  const now = new Date().toISOString();
  const normalized: StudioStylingSession[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const s = raw[i] as any;
    if (!s || typeof s !== 'object') continue;
    const rawId = String(s.id || `styling-${i + 1}`).trim();
    const id = seenIds.has(rawId) ? `${rawId}-${i + 1}` : rawId;
    seenIds.add(id);

    const rawLooks = Array.isArray(s.looks) ? s.looks : [];
    const looks: StudioStylingLook[] = [];
    const seenLookIds = new Set<string>();

    for (let j = 0; j < rawLooks.length; j++) {
      const l = rawLooks[j];
      if (!l || typeof l !== 'object') continue;
      const rawLid = String(l.id || `look-${j + 1}`).trim();
      const lid = seenLookIds.has(rawLid) ? `${rawLid}-${j + 1}` : rawLid;
      seenLookIds.add(lid);

      const rawItems = Array.isArray(l.items) ? l.items : [];
      const items: StudioStylingLookItem[] = [];

      for (let k = 0; k < rawItems.length; k++) {
        const it = rawItems[k];
        if (!it || typeof it !== 'object') continue;
        const productName = cleanProductName(String(it.productName || '').trim());
        if (!productName) continue;
        const slotValid = STUDIO_MIXMATCH_SLOT_ORDER.includes(it.slot) ? (it.slot as StudioMixMatchSlot) : 'Lainnya';

        const toFiniteNum = (v: unknown): number | undefined => {
          const n = Number(v);
          return Number.isFinite(n) ? n : undefined;
        };

        items.push({
          id: String(it.id || `item-${lid}-${k}-${Date.now()}`),
          source: it.source === 'custom' ? 'custom' : 'catalog',
          slot: slotValid,
          productName,
          normalizedKey: normalizeDisplayProductKey(it.normalizedKey || productName),
          baseStyle: it.baseStyle ? cleanProductName(String(it.baseStyle).trim()) : undefined,
          colorLabel: it.colorLabel ? String(it.colorLabel).trim() : undefined,
          sku: it.sku ? String(it.sku).trim().toUpperCase() : undefined,
          productionCode: it.productionCode ? String(it.productionCode).trim().toUpperCase() : undefined,
          imageUrl: sanitizeImageUrl(it.imageUrl),
          catalogBatchName: it.catalogBatchName ? String(it.catalogBatchName).trim() : undefined,
          preferredSize: it.preferredSize ? String(it.preferredSize).trim() : undefined,
          notes: it.notes ? String(it.notes).trim() : undefined,
          canvasX: toFiniteNum(it.canvasX),
          canvasY: toFiniteNum(it.canvasY),
          canvasWidth: toFiniteNum(it.canvasWidth),
          canvasZ: toFiniteNum(it.canvasZ),
          addedAt: String(it.addedAt || now),
          addedBy: it.addedBy ? String(it.addedBy).trim() : undefined,
        });
      }

      looks.push({
        id: lid,
        title: String(l.title || `Look ${j + 1}`).trim() || `Look ${j + 1}`,
        notes: l.notes ? String(l.notes).trim() : '',
        layoutMode: l.layoutMode === 'freestyle' ? 'freestyle' : 'grid',
        canvasBg: l.canvasBg === 'dots' || l.canvasBg === 'cream' ? l.canvasBg : 'white',
        items,
        createdAt: String(l.createdAt || now),
      });
    }

    if (looks.length === 0) {
      looks.push(createDefaultStudioLook(1));
    }

    normalized.push({
      id,
      name: String(s.name || `Sesi Styling ${i + 1}`).trim() || `Sesi Styling ${i + 1}`,
      shootDate: s.shootDate ? String(s.shootDate).slice(0, 10) : undefined,
      notes: s.notes ? String(s.notes).trim() : '',
      isActive: Boolean(s.isActive),
      looks,
      createdAt: String(s.createdAt || now),
      updatedAt: String(s.updatedAt || now),
      updatedBy: s.updatedBy ? String(s.updatedBy).trim() : undefined,
    });
  }

  if (normalized.length === 0) {
    return [createDefaultStudioStylingSession()];
  }

  const activeIdx = normalized.findIndex((s) => s.isActive);
  if (activeIdx === -1) {
    normalized[0].isActive = true;
  } else {
    normalized.forEach((s, idx) => {
      s.isActive = idx === activeIdx;
    });
  }

  return normalized;
}

function readLocalSessionsCache(): StudioStylingSession[] | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = localStorage.getItem(LS_SESSIONS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return sanitizeSessionsList(parsed);
  } catch {
    return null;
  }
}

function writeLocalSessionsCache(sessions: StudioStylingSession[], watermark?: string): void {
  memorySessionsCache = sessions;
  memoryLastFetchedAt = Date.now();
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(LS_SESSIONS_KEY, JSON.stringify(sessions));
    if (watermark) {
      localStorage.setItem(LS_WATERMARK_KEY, watermark);
    }
  } catch {
    // Abaikan kuota penuh
  }
}

function readLocalWatermark(): string {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  try {
    return localStorage.getItem(LS_WATERMARK_KEY) || '';
  } catch {
    return '';
  }
}

/**
 * Mengambil daftar sesi Studio Mix & Match dari Supabase A (`wms_system_docs`).
 * Dilindungi SWR 60s, in-flight dedup, dan watermark gate `updated_at` (~150 byte).
 */
export async function fetchStudioStylingSessions(forceRefresh = false): Promise<StudioStylingSession[]> {
  if (!forceRefresh && memorySessionsCache && Date.now() - memoryLastFetchedAt < MEMORY_SWR_TTL_MS) {
    return memorySessionsCache;
  }

  if (!forceRefresh && inflightSessionsFetch) {
    return inflightSessionsFetch;
  }

  const run = async (): Promise<StudioStylingSession[]> => {
    const localCached = memorySessionsCache || readLocalSessionsCache();
    const localWm = readLocalWatermark();

    try {
      if (!forceRefresh && localCached && localWm) {
        const probe = await supabaseFetch<Array<{ updated_at?: string }>>(
          'wms_system_docs',
          'GET',
          null,
          `section_id=eq.${encodeURIComponent(STUDIO_MIXMATCH_DOC_ID)}&select=updated_at&limit=1`
        );
        const cloudWm = Array.isArray(probe) && probe[0]?.updated_at ? String(probe[0].updated_at) : '';
        if (cloudWm && cloudWm === localWm) {
          writeLocalSessionsCache(localCached, cloudWm);
          return localCached;
        }
      }

      const docs = await getSystemDocs(STUDIO_MIXMATCH_DOC_ID, true);
      const doc = Array.isArray(docs) && docs.length > 0 ? docs[0] : null;
      if (doc && doc.content) {
        const parsed = JSON.parse(doc.content);
        const cleaned = sanitizeSessionsList(parsed);
        writeLocalSessionsCache(cleaned, doc.updated_at ? String(doc.updated_at) : undefined);
        return cleaned;
      }

      const fallback = localCached || [createDefaultStudioStylingSession()];
      writeLocalSessionsCache(fallback);
      return fallback;
    } catch (err) {
      console.warn('[StudioMixMatch] Gagal memuat sesi dari cloud, memakai cache lokal:', err);
      const fallback = localCached || [createDefaultStudioStylingSession()];
      memorySessionsCache = fallback;
      memoryLastFetchedAt = Date.now();
      return fallback;
    } finally {
      inflightSessionsFetch = null;
    }
  };

  inflightSessionsFetch = run();
  return inflightSessionsFetch;
}

/**
 * Menyimpan daftar sesi Studio Mix & Match ke Supabase A (`wms_system_docs`)
 * dan menyinkronkan watermark `updated_at` aktual (~150B).
 */
export async function saveStudioStylingSessions(
  sessions: StudioStylingSession[],
  updatedBy = 'User'
): Promise<StudioStylingSession[]> {
  const cleaned = sanitizeSessionsList(sessions);
  const nowIso = new Date().toISOString();

  await saveSystemDoc({
    section_id: STUDIO_MIXMATCH_DOC_ID,
    content: JSON.stringify(cleaned),
    updated_by: updatedBy,
    updated_at: nowIso,
  });

  let serverWm = nowIso;
  try {
    const probe = await supabaseFetch<Array<{ updated_at?: string }>>(
      'wms_system_docs',
      'GET',
      null,
      `section_id=eq.${encodeURIComponent(STUDIO_MIXMATCH_DOC_ID)}&select=updated_at&limit=1`
    );
    if (Array.isArray(probe) && probe[0]?.updated_at) {
      serverWm = String(probe[0].updated_at);
    }
  } catch {
    // Fallback timestamp lokal
  }

  writeLocalSessionsCache(cleaned, serverWm);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STUDIO_MIXMATCH_UPDATED_EVENT, { detail: { sessions: cleaned } }));
  }

  return cleaned;
}

/**
 * Mengompres foto produk non-SKU / kode produksi dan menguploadnya ke Google Drive (via GAS)
 * sehingga Supabase A hanya menyimpan URL ringan Google Drive (0 byte egress gambar).
 */
export async function uploadStylingCustomImageToGdrive(
  imageDataUrl: string,
  productLabel: string,
  sessionName = 'StudioStyling'
): Promise<{ success: boolean; url: string; error?: string }> {
  if (!imageDataUrl) {
    return { success: true, url: '' };
  }
  if (!imageDataUrl.startsWith('data:image')) {
    return { success: true, url: imageDataUrl };
  }

  try {
    const compressed = await compressImageDataUri(imageDataUrl, 800, 0.8);
    const safeProd = (productLabel || 'custom')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 28);
    const safeSession = (sessionName || 'studio')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 16);
    const filename = `STYLING_${safeSession}_${safeProd}_${Date.now()}.jpg`;

    const res = await uploadImageToGdrive(compressed, filename, 'Studio_MixMatch');
    if (res.success && res.url && !res.url.startsWith('data:')) {
      return { success: true, url: res.url };
    }
    return {
      success: false,
      url: '',
      error: res.error || 'Gagal mengupload gambar ke Google Drive.',
    };
  } catch (err: any) {
    return {
      success: false,
      url: '',
      error: err?.message || 'Koneksi ke Google Drive gagal.',
    };
  }
}
