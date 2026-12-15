import { ProductItem } from '../types';
import { getSystemDocs, saveSystemDoc, supabaseFetch } from './supabase';
import { buildProductLookupMap, lookupProductBySku } from '../utils/productLookup';
import { cleanProductName, inferCategoryFromProductName } from '../utils/sortUtils';

export type LiveDisplayStudio = 'SHOPEE' | 'TIKTOK' | 'IGLIVE' | 'STUDIO';
export type LiveDisplayType = 'gantung' | 'stock';
export type LiveDisplayCategoryGroup =
  | 'Atasan'
  | 'Bawahan'
  | 'Dress'
  | 'Outer'
  | 'Set'
  | 'Aksesoris'
  | 'Lainnya';

export const LIVE_DISPLAY_STUDIOS: {
  id: LiveDisplayStudio;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'SHOPEE', label: 'Shopee', shortLabel: 'Shopee' },
  { id: 'TIKTOK', label: 'TikTok', shortLabel: 'TikTok' },
  { id: 'IGLIVE', label: 'IG Live', shortLabel: 'IG Live' },
  { id: 'STUDIO', label: 'Studio', shortLabel: 'Studio' },
];

export const LIVE_DISPLAY_TYPES: {
  id: LiveDisplayType;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'gantung', label: 'Display Gantung', shortLabel: 'Gantung' },
  { id: 'stock', label: 'Display Stock', shortLabel: 'Stock' },
];

export function studioSupportsDisplayStock(studioId: LiveDisplayStudio): boolean {
  return studioId !== 'STUDIO';
}

export const LIVE_DISPLAY_CATEGORY_ORDER: LiveDisplayCategoryGroup[] = [
  'Atasan',
  'Bawahan',
  'Dress',
  'Outer',
  'Set',
  'Aksesoris',
  'Lainnya',
];

/**
 * Mengelompokkan produk Display LIVE ke kategori operasional (Atasan, Bawahan, Dress, Outer, Set, Aksesoris, Lainnya)
 * dengan prioritas kategori resmi DealPOS dari Master Produk, lalu fallback kata kunci nama produk.
 */
export function resolveDisplayCategoryGroup(
  productName: string,
  masterCategory?: string
): LiveDisplayCategoryGroup {
  const rawCat = String(masterCategory || '').trim().toUpperCase();
  const effectiveCat =
    rawCat && rawCat !== 'CLOTHING' && rawCat !== '-'
      ? rawCat
      : inferCategoryFromProductName(productName).toUpperCase();

  if (/\b(BOTTOM|PANTS|SKIRT|SHORTS|CELANA|ROK|KULOT|CULLOTE|SKORT|JEANS|DENIM)\b/.test(effectiveCat)) {
    return 'Bawahan';
  }
  if (/\b(DRESS|JUMPSUIT|ROMPER|GAMIS|MAXI|MIDI)\b/.test(effectiveCat)) {
    return 'Dress';
  }
  if (/\b(OUTER|JACKET|BLAZER|VEST|COAT|CARDIGAN|BOLERO|HOODIE)\b/.test(effectiveCat)) {
    return 'Outer';
  }
  if (/\b(ONE SET|ONESET|SET|SUIT)\b/.test(effectiveCat)) {
    return 'Set';
  }
  if (/\b(ACCESSOR|BELT|BAG|SCARF|HIJAB|PASHMINA|HAT|SHOES|SANDAL|JEWEL|BROOCH)\b/.test(effectiveCat)) {
    return 'Aksesoris';
  }
  if (/\b(TOP|BLOUSE|SHIRT|KNIT|TEE|TANK|CAMISOLE|SWEATER|TUNIK)\b/.test(effectiveCat)) {
    return 'Atasan';
  }

  const lowerName = String(productName || '').toLowerCase();
  if (/\b(bawahan|pants|celana|skirt|rok|kulot|cullote|shorts|skort|jeans|denim|trouser|trousers)\b/.test(lowerName)) {
    return 'Bawahan';
  }
  if (/\b(dress|maxi|midi|jumpsuit|romper|overall|gamis)\b/.test(lowerName)) {
    return 'Dress';
  }
  if (/\b(outer|jacket|blazer|vest|coat|cardigan|hoodie|bolero)\b/.test(lowerName)) {
    return 'Outer';
  }
  if (/\b(oneset|one set|set|suit)\b/.test(lowerName)) {
    return 'Set';
  }
  if (/\b(belt|bag|tas|scarf|hijab|pashmina|hat|topi|shoes|sandal|brooch|pin)\b/.test(lowerName)) {
    return 'Aksesoris';
  }
  if (/\b(atasan|top|blouse|shirt|kemeja|kaos|tee|t-shirt|tank|camisole|knit|sweater|tunik)\b/.test(lowerName)) {
    return 'Atasan';
  }

  return 'Lainnya';
}

export interface LiveDisplayProductEntry {
  id: string;
  productName: string;
  normalizedKey: string;
  displayType: LiveDisplayType;
  sampleSku?: string;
  notes?: string;
  addedAt: string;
  addedBy?: string;
}

export interface LiveDisplayCampaign {
  id: string;
  name: string;
  isActive: boolean;
  studios: Record<LiveDisplayStudio, LiveDisplayProductEntry[]>;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface ParsedDisplayCsvItem {
  productName: string;
  normalizedKey: string;
  sampleSku?: string;
  matchedBy?: 'sku' | 'name' | 'custom';
  unmatchedInMaster: boolean;
}

export interface ParsedDisplayCsvResult {
  items: ParsedDisplayCsvItem[];
  duplicateSkipped: number;
  emptyRowsSkipped: number;
}

export const LIVE_DISPLAY_DOC_ID = 'live_display_campaigns_v1';
export const LIVE_DISPLAY_UPDATED_EVENT = 'wms_live_display_updated';

const LS_CAMPAIGNS_KEY = 'wms_live_display_campaigns_v1';
const LS_WATERMARK_KEY = 'wms_live_display_watermark_v1';
const MEMORY_SWR_TTL_MS = 60_000;

let memoryCampaignsCache: LiveDisplayCampaign[] | null = null;
let memoryLastFetchedAt = 0;
let inflightCampaignsFetch: Promise<LiveDisplayCampaign[]> | null = null;

/**
 * Menormalkan nama produk untuk pencocokan Display LIVE tanpa memotong prefix resmi DealPOS
 * (mis. `SC - `, `EOS - ` tetap dipertahankan sesuai aturan Master Produk Integrity).
 */
export function normalizeDisplayProductKey(name: string): string {
  return cleanProductName(String(name || ''))
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function createEmptyStudioEntries(): Record<LiveDisplayStudio, LiveDisplayProductEntry[]> {
  return {
    SHOPEE: [],
    TIKTOK: [],
    IGLIVE: [],
    STUDIO: [],
  };
}

export function createDefaultLiveDisplayCampaign(updatedBy = 'Sistem'): LiveDisplayCampaign {
  const now = new Date().toISOString();
  return {
    id: 'camp-utama',
    name: 'Display Aktif Utama',
    isActive: true,
    studios: createEmptyStudioEntries(),
    createdAt: now,
    updatedAt: now,
    updatedBy,
  };
}

function sanitizeCampaignList(raw: unknown): LiveDisplayCampaign[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [createDefaultLiveDisplayCampaign()];
  }

  const now = new Date().toISOString();
  const normalized: LiveDisplayCampaign[] = [];
  const seenCampIds = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const c = raw[i] as any;
    if (!c || typeof c !== 'object') continue;
    const rawId = String(c.id || `camp-${i + 1}`).trim();
    const id = seenCampIds.has(rawId) ? `${rawId}-${i + 1}` : rawId;
    seenCampIds.add(id);

    const name = String(c.name || `Daftar Display ${i + 1}`).trim() || `Daftar Display ${i + 1}`;
    const studios = createEmptyStudioEntries();
    const rawStudios = c.studios && typeof c.studios === 'object' ? c.studios : {};

    LIVE_DISPLAY_STUDIOS.forEach(({ id: studioId }) => {
      const list = Array.isArray(rawStudios[studioId]) ? rawStudios[studioId] : [];
      const seenProdKeys = new Set<string>();
      const cleanedList: LiveDisplayProductEntry[] = [];

      for (let j = 0; j < list.length; j++) {
        const entry = list[j];
        if (!entry || typeof entry !== 'object') continue;
        const productName = cleanProductName(String(entry.productName || entry.nama_produk || '').trim());
        if (!productName) continue;
        const normalizedKey = normalizeDisplayProductKey(entry.normalizedKey || productName);
        if (!normalizedKey) continue;

        const rawType = String(entry.displayType || 'gantung').trim().toLowerCase();
        const displayType: LiveDisplayType =
          studioSupportsDisplayStock(studioId) && rawType === 'stock' ? 'stock' : 'gantung';
        const dedupKey = `${displayType}::${normalizedKey}`;
        if (seenProdKeys.has(dedupKey)) continue;
        seenProdKeys.add(dedupKey);

        cleanedList.push({
          id: String(entry.id || `disp-${studioId.toLowerCase()}-${displayType}-${j}-${Date.now()}`),
          productName,
          normalizedKey,
          displayType,
          sampleSku: entry.sampleSku ? String(entry.sampleSku).trim().toUpperCase() : undefined,
          notes: entry.notes ? String(entry.notes).trim() : undefined,
          addedAt: String(entry.addedAt || c.updatedAt || now),
          addedBy: entry.addedBy ? String(entry.addedBy).trim() : undefined,
        });
      }

      studios[studioId] = cleanedList;
    });

    normalized.push({
      id,
      name,
      isActive: Boolean(c.isActive),
      studios,
      createdAt: String(c.createdAt || now),
      updatedAt: String(c.updatedAt || now),
      updatedBy: c.updatedBy ? String(c.updatedBy).trim() : undefined,
    });
  }

  if (normalized.length === 0) {
    return [createDefaultLiveDisplayCampaign()];
  }

  // Pastikan tepat 1 daftar bertanda aktif
  const activeIdx = normalized.findIndex((c) => c.isActive);
  if (activeIdx === -1) {
    normalized[0].isActive = true;
  } else {
    normalized.forEach((c, idx) => {
      c.isActive = idx === activeIdx;
    });
  }

  return normalized;
}

function readLocalCampaignsCache(): LiveDisplayCampaign[] | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = localStorage.getItem(LS_CAMPAIGNS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return sanitizeCampaignList(parsed);
  } catch {
    return null;
  }
}

function writeLocalCampaignsCache(campaigns: LiveDisplayCampaign[], watermark?: string): void {
  memoryCampaignsCache = campaigns;
  memoryLastFetchedAt = Date.now();
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(LS_CAMPAIGNS_KEY, JSON.stringify(campaigns));
    if (watermark) {
      localStorage.setItem(LS_WATERMARK_KEY, watermark);
    }
  } catch {
    // Abaikan kuota storage penuh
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
 * Mengambil daftar campaign & produk kebutuhan Display LIVE dari Supabase (`wms_system_docs`).
 * Dilindungi SWR 60s, in-flight dedup, dan watermark gate `updated_at` (~150 byte)
 * agar 0 byte pemborosan egress saat data cloud belum berubah.
 */
export async function fetchLiveDisplayCampaigns(forceRefresh = false): Promise<LiveDisplayCampaign[]> {
  if (!forceRefresh && memoryCampaignsCache && Date.now() - memoryLastFetchedAt < MEMORY_SWR_TTL_MS) {
    return memoryCampaignsCache;
  }

  if (!forceRefresh && inflightCampaignsFetch) {
    return inflightCampaignsFetch;
  }

  const run = async (): Promise<LiveDisplayCampaign[]> => {
    const localCached = memoryCampaignsCache || readLocalCampaignsCache();
    const localWm = readLocalWatermark();

    try {
      if (!forceRefresh && localCached && localWm) {
        const probe = await supabaseFetch<Array<{ updated_at?: string }>>(
          'wms_system_docs',
          'GET',
          null,
          `section_id=eq.${encodeURIComponent(LIVE_DISPLAY_DOC_ID)}&select=updated_at&limit=1`
        );
        const cloudWm = Array.isArray(probe) && probe[0]?.updated_at ? String(probe[0].updated_at) : '';
        if (cloudWm && cloudWm === localWm) {
          writeLocalCampaignsCache(localCached, cloudWm);
          return localCached;
        }
      }

      const docs = await getSystemDocs(LIVE_DISPLAY_DOC_ID, true);
      const doc = Array.isArray(docs) && docs.length > 0 ? docs[0] : null;
      if (doc && doc.content) {
        const parsed = JSON.parse(doc.content);
        const cleaned = sanitizeCampaignList(parsed);
        writeLocalCampaignsCache(cleaned, doc.updated_at ? String(doc.updated_at) : undefined);
        return cleaned;
      }

      const fallback = localCached || [createDefaultLiveDisplayCampaign()];
      writeLocalCampaignsCache(fallback);
      return fallback;
    } catch (err) {
      console.warn('[LiveDisplay] Gagal memuat daftar display dari cloud, memakai cache lokal:', err);
      const fallback = localCached || [createDefaultLiveDisplayCampaign()];
      memoryCampaignsCache = fallback;
      memoryLastFetchedAt = Date.now();
      return fallback;
    } finally {
      inflightCampaignsFetch = null;
    }
  };

  inflightCampaignsFetch = run();
  return inflightCampaignsFetch;
}

/**
 * Menyimpan perubahan daftar campaign & kebutuhan Display LIVE ke Supabase (`wms_system_docs`)
 * dan menyinkronkan watermark server aktual agar cache lintas-tab tetap akurat.
 */
export async function saveLiveDisplayCampaigns(
  campaigns: LiveDisplayCampaign[],
  updatedBy = 'User'
): Promise<LiveDisplayCampaign[]> {
  const cleaned = sanitizeCampaignList(campaigns);
  const nowIso = new Date().toISOString();

  await saveSystemDoc({
    section_id: LIVE_DISPLAY_DOC_ID,
    content: JSON.stringify(cleaned),
    updated_by: updatedBy,
    updated_at: nowIso,
  });

  // Baca watermark updated_at aktual (~150B) agar cocok dengan timestamp server
  let serverWm = nowIso;
  try {
    const probe = await supabaseFetch<Array<{ updated_at?: string }>>(
      'wms_system_docs',
      'GET',
      null,
      `section_id=eq.${encodeURIComponent(LIVE_DISPLAY_DOC_ID)}&select=updated_at&limit=1`
    );
    if (Array.isArray(probe) && probe[0]?.updated_at) {
      serverWm = String(probe[0].updated_at);
    }
  } catch {
    // Gunakan fallback timestamp lokal jika probe gagal
  }

  writeLocalCampaignsCache(cleaned, serverWm);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIVE_DISPLAY_UPDATED_EVENT, { detail: { campaigns: cleaned } }));
  }

  return cleaned;
}

function splitCsvRow(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 5).join('\n');
  const semicolons = (sample.match(/;/g) || []).length;
  const tabs = (sample.match(/\t/g) || []).length;
  const commas = (sample.match(/,/g) || []).length;
  if (tabs >= semicolons && tabs >= commas && tabs > 0) return '\t';
  if (semicolons >= commas && semicolons > 0) return ';';
  return ',';
}

const HEADER_EXACT_TOKENS = new Set([
  'no',
  'no.',
  'nomor',
  'sku',
  'kode',
  'kode produk',
  'produk',
  'nama',
  'nama produk',
  'product',
  'product name',
  'item',
  'item name',
  'nama barang',
  'barang',
  'studio',
  'lokasi',
  'size',
  'ukuran',
  'catatan',
  'notes',
  'keterangan',
]);

/**
 * Membaca daftar produk dari file CSV / tempel teks untuk Tab Display LIVE.
 * Produk tidak terikat size: jika input berupa SKU, otomatis dikonversi menjadi Nama Produk resmi
 * di Master Produk; jika berupa Nama Produk, dicocokkan ke Master Produk secara presisi.
 */
export function parseDisplayLiveCsvText(
  rawText: string,
  masterCatalog: ProductItem[]
): ParsedDisplayCsvResult {
  const lines = String(rawText || '')
    .replace(/\uFEFF/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim());

  const nonEmptyLines = lines.filter(Boolean);
  if (nonEmptyLines.length === 0) {
    return { items: [], duplicateSkipped: 0, emptyRowsSkipped: lines.length };
  }

  const delimiter = detectDelimiter(nonEmptyLines);
  const skuMap = buildProductLookupMap(masterCatalog);
  const nameToCanonicalMap = new Map<string, { name: string; sampleSku: string }>();

  for (let i = 0; i < masterCatalog.length; i++) {
    const p = masterCatalog[i];
    if (!p) continue;
    const rawName = cleanProductName(String(p.p || (p as any).nama_produk || p.n || '').trim());
    const sku = String(p.k || (p as any).sku || '').trim().toUpperCase();
    if (!rawName) continue;
    const key = normalizeDisplayProductKey(rawName);
    if (key && !nameToCanonicalMap.has(key)) {
      nameToCanonicalMap.set(key, { name: rawName, sampleSku: sku });
    }
  }

  const items: ParsedDisplayCsvItem[] = [];
  const seenKeys = new Set<string>();
  let duplicateSkipped = 0;
  let emptyRowsSkipped = lines.length - nonEmptyLines.length;

  // Cek header pada baris pertama
  let startIdx = 0;
  const firstCells = splitCsvRow(nonEmptyLines[0], delimiter).map((c) => c.toLowerCase().trim());
  if (
    firstCells.length > 0 &&
    firstCells.some((c) => HEADER_EXACT_TOKENS.has(c)) &&
    firstCells.every((c) => !c || HEADER_EXACT_TOKENS.has(c) || c.includes('produk') || c.includes('product') || c.includes('sku'))
  ) {
    startIdx = 1;
  }

  for (let i = startIdx; i < nonEmptyLines.length; i++) {
    const cells = splitCsvRow(nonEmptyLines[i], delimiter).filter((c) => c !== '');
    if (cells.length === 0) {
      emptyRowsSkipped++;
      continue;
    }

    // Lewati nomor urut di kolom pertama (misal "1, Taylor Pants Denim Blue")
    let candidates = cells;
    if (cells.length > 1 && /^\d{1,4}\.?$/.test(cells[0])) {
      candidates = cells.slice(1);
    }

    let resolvedName = '';
    let resolvedSku: string | undefined = undefined;
    let matchedBy: 'sku' | 'name' | 'custom' = 'custom';
    let unmatchedInMaster = true;

    // 1. Coba cocokkan salah satu sel sebagai SKU Master Produk
    for (const cell of candidates) {
      const upper = cell.trim().toUpperCase();
      if (!upper || upper.length < 3 || upper.includes(' ')) continue;
      const lookup = lookupProductBySku(upper, skuMap);
      if (lookup.found && lookup.nama_produk) {
        resolvedName = lookup.nama_produk;
        resolvedSku = lookup.sku;
        matchedBy = 'sku';
        unmatchedInMaster = false;
        break;
      }
    }

    // 2. Jika belum cocok SKU, coba cocokkan sebagai Nama Produk Master Produk
    if (!resolvedName) {
      for (const cell of candidates) {
        const cleaned = cleanProductName(cell);
        const key = normalizeDisplayProductKey(cleaned);
        if (!key) continue;
        const foundByName = nameToCanonicalMap.get(key);
        if (foundByName) {
          resolvedName = foundByName.name;
          resolvedSku = foundByName.sampleSku || undefined;
          matchedBy = 'name';
          unmatchedInMaster = false;
          break;
        }
      }
    }

    // 3. Fallback: gunakan teks pertama yang valid apa adanya
    if (!resolvedName) {
      const fallbackRaw = cleanProductName(candidates[0] || '');
      if (!fallbackRaw) {
        emptyRowsSkipped++;
        continue;
      }
      resolvedName = fallbackRaw;
      matchedBy = 'custom';
      unmatchedInMaster = true;
    }

    const normalizedKey = normalizeDisplayProductKey(resolvedName);
    if (!normalizedKey) {
      emptyRowsSkipped++;
      continue;
    }

    if (seenKeys.has(normalizedKey)) {
      duplicateSkipped++;
      continue;
    }

    seenKeys.add(normalizedKey);
    items.push({
      productName: resolvedName,
      normalizedKey,
      sampleSku: resolvedSku,
      matchedBy,
      unmatchedInMaster,
    });
  }

  return {
    items,
    duplicateSkipped,
    emptyRowsSkipped,
  };
}

export function buildDisplayLiveCsvTemplate(): string {
  return [
    'Nama Produk atau SKU',
    'SC - Biondy Skirt Navy',
    'EOS - Ursula Top Marigold',
    'DF26KBF03DDC',
  ].join('\n');
}
