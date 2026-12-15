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
  const lowerName = String(productName || '').toLowerCase();
  const rawCat = String(masterCategory || '').trim().toUpperCase();
  const effectiveCat =
    rawCat && rawCat !== 'CLOTHING' && rawCat !== '-'
      ? rawCat
      : inferCategoryFromProductName(productName).toUpperCase();

  // Prioritaskan produk Set / One Set terlebih dahulu agar tidak tertelan kategori Bawahan/Atasan bawaan DealPOS
  if (
    /\b(one\s*set|oneset|set|suit)\b/.test(lowerName) ||
    /\b(ONE\s*SET|ONESET|SET|SUIT)\b/.test(effectiveCat)
  ) {
    return 'Set';
  }

  if (/\b(BOTTOM|PANTS|SKIRT|SHORTS|CELANA|ROK|KULOT|CULLOTE|SKORT|JEANS|DENIM)\b/.test(effectiveCat)) {
    return 'Bawahan';
  }
  if (/\b(DRESS|JUMPSUIT|ROMPER|GAMIS|MAXI|MIDI)\b/.test(effectiveCat)) {
    return 'Dress';
  }
  if (/\b(OUTER|JACKET|BLAZER|VEST|COAT|CARDIGAN|BOLERO|HOODIE)\b/.test(effectiveCat)) {
    return 'Outer';
  }
  if (/\b(ACCESSOR|BELT|BAG|SCARF|HIJAB|PASHMINA|HAT|SHOES|SANDAL|JEWEL|BROOCH)\b/.test(effectiveCat)) {
    return 'Aksesoris';
  }
  if (/\b(TOP|BLOUSE|SHIRT|KNIT|TEE|TANK|CAMISOLE|SWEATER|TUNIK)\b/.test(effectiveCat)) {
    return 'Atasan';
  }

  if (/\b(bawahan|pants|celana|skirt|rok|kulot|cullote|shorts|skort|jeans|denim|trouser|trousers)\b/.test(lowerName)) {
    return 'Bawahan';
  }
  if (/\b(dress|maxi|midi|jumpsuit|romper|overall|gamis)\b/.test(lowerName)) {
    return 'Dress';
  }
  if (/\b(outer|jacket|blazer|vest|coat|cardigan|hoodie|bolero)\b/.test(lowerName)) {
    return 'Outer';
  }
  if (/\b(belt|bag|tas|scarf|hijab|pashmina|hat|topi|shoes|sandal|brooch|pin)\b/.test(lowerName)) {
    return 'Aksesoris';
  }
  if (/\b(atasan|top|blouse|shirt|kemeja|kaos|tee|t-shirt|tank|camisole|knit|sweater|tunik)\b/.test(lowerName)) {
    return 'Atasan';
  }

  return 'Lainnya';
}

export interface LiveDisplayColorLimits {
  gantung: number | null;
  stock: number | null;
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
  colorLimits?: LiveDisplayColorLimits;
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

export function normalizeColorLimits(raw: any): LiveDisplayColorLimits {
  const parseLim = (v: any): number | null => {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 1 && n <= 10) return Math.floor(n);
    return null;
  };
  return {
    gantung: parseLim(raw?.gantung),
    stock: parseLim(raw?.stock),
  };
}

export function createDefaultLiveDisplayCampaign(updatedBy = 'Sistem'): LiveDisplayCampaign {
  const now = new Date().toISOString();
  return {
    id: 'camp-utama',
    name: 'Display Aktif Utama',
    isActive: true,
    studios: createEmptyStudioEntries(),
    colorLimits: { gantung: null, stock: null },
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
      colorLimits: normalizeColorLimits(c.colorLimits),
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

export interface DisplayParentSkuEntry {
  productName: string;
  normalizedKey: string;
  sampleSku: string;
  isAmbiguous: boolean;
}

const EXPLICIT_SIZE_SUFFIX_RE = /^(.{5,}?)[-_/.](XS|S|M|L|XL|XXL|2XL|3XL|ALL|DEFAULT)$/i;

/**
 * Membangun peta Kode Induk SKU (Parent SKU tanpa huruf size) ke Nama Produk Master secara O(N).
 * Strictly unambiguous: jika 1 kode induk merujuk ke lebih dari 1 nama/warna produk berbeda,
 * entri ditandai `isAmbiguous: true` dan tidak pernah dipakai sebagai tebakan otomatis.
 */
export function buildDisplayParentSkuMap(
  masterCatalog: ProductItem[]
): Map<string, DisplayParentSkuEntry> {
  const map = new Map<string, DisplayParentSkuEntry>();

  for (let i = 0; i < masterCatalog.length; i++) {
    const p = masterCatalog[i];
    if (!p) continue;
    const sku = String(p.k || (p as any).sku || '').trim().toUpperCase();
    const rawName = cleanProductName(String(p.p || (p as any).nama_produk || p.n || '').trim());
    if (!sku || !rawName) continue;
    const normKey = normalizeDisplayProductKey(rawName);
    if (!normKey) continue;

    const registerCandidate = (candidate: string) => {
      const existing = map.get(candidate);
      if (!existing) {
        map.set(candidate, {
          productName: rawName,
          normalizedKey: normKey,
          sampleSku: sku,
          isAmbiguous: false,
        });
      } else if (!existing.isAmbiguous && existing.normalizedKey !== normKey) {
        existing.isAmbiguous = true;
      }
    };

    // 1. SKU 1-huruf size di akhir (contoh: CF26LTN58MRC -> CF26LTN58MR)
    if (sku.length >= 6) {
      registerCandidate(sku.slice(0, -1));
    }

    // 2. SKU dengan pemisah size eksplisit (contoh: ABCD-M -> ABCD)
    const sepMatch = sku.match(EXPLICIT_SIZE_SUFFIX_RE);
    if (sepMatch && sepMatch[1]) {
      registerCandidate(sepMatch[1].toUpperCase());
    }
  }

  return map;
}

/**
 * Mencocokkan Kode Induk SKU (tanpa size) hanya jika merujuk secara unik ke tepat 1 produk Master.
 */
export function resolveDisplayParentSku(
  code: string,
  parentSkuMap: Map<string, DisplayParentSkuEntry>
): { productName: string; normalizedKey: string; sampleSku: string } | null {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean || clean.length < 5 || clean.includes(' ')) return null;
  const hit = parentSkuMap.get(clean);
  if (!hit || hit.isAmbiguous) return null;
  return {
    productName: hit.productName,
    normalizedKey: hit.normalizedKey,
    sampleSku: hit.sampleSku,
  };
}

/**
 * Membaca daftar produk dari file CSV / tempel teks untuk Tab Display LIVE.
 * Produk tidak terikat size: mendukung Nama Produk Master, SKU Lengkap, maupun Kode Induk SKU tanpa size.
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
  const parentSkuMap = buildDisplayParentSkuMap(masterCatalog);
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

    // 1. Coba cocokkan salah satu sel sebagai SKU Lengkap atau Kode Induk SKU (tanpa size) di Master Produk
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
      const parentHit = resolveDisplayParentSku(upper, parentSkuMap);
      if (parentHit) {
        resolvedName = parentHit.productName;
        resolvedSku = parentHit.sampleSku;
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

const MULTI_WORD_COLOR_SUFFIXES = [
  'broken white',
  'off white',
  'warm white',
  'dusty pink',
  'soft pink',
  'baby pink',
  'blush pink',
  'rose pink',
  'hot pink',
  'magenta pink',
  'baby blue',
  'sky blue',
  'powder blue',
  'light blue',
  'dark blue',
  'navy blue',
  'royal blue',
  'ice blue',
  'steel blue',
  'cobalt blue',
  'denim blue',
  'light grey',
  'dark grey',
  'light gray',
  'dark gray',
  'ash grey',
  'charcoal grey',
  'army green',
  'sage green',
  'mint green',
  'olive green',
  'emerald green',
  'forest green',
  'lime green',
  'moss green',
  'dark brown',
  'light brown',
  'choco brown',
  'coffee brown',
  'light denim',
  'dark denim',
  'rose gold',
  'red wine',
  'burnt orange',
  'pale yellow',
  'butter yellow',
  'soft yellow',
  'deep purple',
  'dusty purple',
  'cream white',
  'sand beige',
];

const SINGLE_WORD_COLOR_TOKENS = new Set<string>([
  'black', 'white', 'cream', 'ivory', 'beige', 'khaki', 'milo', 'mocca', 'mocha',
  'cappuccino', 'caramel', 'camel', 'latte', 'espresso', 'choco', 'brown', 'taupe',
  'grey', 'gray', 'charcoal', 'silver', 'gold', 'nude', 'oat', 'oatmeal', 'sand',
  'pink', 'fuchsia', 'magenta', 'rose', 'blush', 'peach', 'coral', 'salmon', 'red',
  'maroon', 'burgundy', 'wine', 'terracotta', 'brick', 'rust', 'cherry', 'crimson',
  'blue', 'navy', 'denim', 'jeans', 'cobalt', 'royal', 'teal', 'turquoise', 'cyan', 'aqua', 'ice',
  'green', 'sage', 'olive', 'mint', 'emerald', 'army', 'lime', 'matcha', 'pistachio', 'moss',
  'yellow', 'mustard', 'lemon', 'butter', 'amber', 'orange', 'apricot', 'marigold',
  'purple', 'lilac', 'lavender', 'violet', 'plum', 'mauve',
  'bw', 'hitam', 'putih', 'biru', 'merah', 'kuning', 'hijau', 'ungu', 'coklat', 'cokelat', 'abu', 'krem',
  'salur', 'stripe', 'stripes', 'plaid', 'floral', 'checkered', 'polka',
]);

/**
 * Memecah nama produk menjadi Model Induk + Label Warna di bagian akhir nama produk
 * agar fitur Pembatasan Variasi Warna dapat mengelompokkan warna dari model yang sama.
 */
export function extractBaseStyleAndColor(productName: string): {
  baseStyle: string;
  baseStyleKey: string;
  colorLabel: string;
} {
  const cleaned = cleanProductName(String(productName || '')).trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { baseStyle: '', baseStyleKey: '', colorLabel: 'Default' };
  }

  const lower = cleaned.toLowerCase();

  // 1. Cek sufiks warna 2 kata terlebih dahulu
  for (const suffix of MULTI_WORD_COLOR_SUFFIXES) {
    const escaped = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\s+${escaped}$`, 'i');
    if (re.test(lower)) {
      const cutIdx = cleaned.length - suffix.length;
      const base = cleaned.slice(0, cutIdx).trim();
      const color = cleaned.slice(cutIdx).trim();
      if (base.length >= 2) {
        return {
          baseStyle: base,
          baseStyleKey: normalizeDisplayProductKey(base),
          colorLabel: color || 'Default',
        };
      }
    }
  }

  // 2. Cek sufiks warna 1 kata di akhir nama
  const parts = cleaned.split(' ');
  if (parts.length >= 2) {
    const lastTokenRaw = parts[parts.length - 1];
    const lastTokenLower = lastTokenRaw.toLowerCase().replace(/[^a-z]/g, '');
    if (lastTokenLower && SINGLE_WORD_COLOR_TOKENS.has(lastTokenLower)) {
      const base = parts.slice(0, parts.length - 1).join(' ').trim();
      if (base.length >= 2) {
        return {
          baseStyle: base,
          baseStyleKey: normalizeDisplayProductKey(base),
          colorLabel: lastTokenRaw,
        };
      }
    }
  }

  return {
    baseStyle: cleaned,
    baseStyleKey: normalizeDisplayProductKey(cleaned),
    colorLabel: 'Default',
  };
}

export interface ColorLimitCandidateMeta {
  entry: LiveDisplayProductEntry;
  studioQty: number;
  whTotalQty: number;
}

export interface ColorLimitDecision {
  colorExcluded: boolean;
  colorGroupSize: number;
  colorRank: number;
  baseStyle: string;
  baseStyleKey: string;
  colorLabel: string;
}

/**
 * Menerapkan batas variasi warna per model induk pada satu grup (studio + tipe display).
 * Prioritas warna yang dipilih:
 * 1) Warna yang sudah tersedia di studio (`studioQty > 0`),
 * 2) Warna dengan stok Gudang Utama (`whTotalQty`) terbanyak untuk dipinjam,
 * 3) Urutan input lebih awal (`addedAt`).
 */
export function applyColorLimitToRows<T extends ColorLimitCandidateMeta>(
  rows: T[],
  maxColors: number | null | undefined
): Array<T & ColorLimitDecision> {
  const limit = Number(maxColors);
  const hasLimit = Number.isFinite(limit) && limit >= 1;

  if (!hasLimit) {
    return rows.map((r) => {
      const parsed = extractBaseStyleAndColor(r.entry.productName);
      return {
        ...r,
        colorExcluded: false,
        colorGroupSize: 1,
        colorRank: 1,
        baseStyle: parsed.baseStyle,
        baseStyleKey: parsed.baseStyleKey,
        colorLabel: parsed.colorLabel,
      };
    });
  }

  const parsedById = new Map<string, ReturnType<typeof extractBaseStyleAndColor>>();
  const groups = new Map<string, T[]>();

  rows.forEach((r) => {
    const parsed = extractBaseStyleAndColor(r.entry.productName);
    parsedById.set(r.entry.id, parsed);
    const groupKey = parsed.baseStyleKey || r.entry.normalizedKey;
    let bucket = groups.get(groupKey);
    if (!bucket) {
      bucket = [];
      groups.set(groupKey, bucket);
    }
    bucket.push(r);
  });

  const decisionById = new Map<string, ColorLimitDecision>();

  groups.forEach((groupRows) => {
    const sorted = [...groupRows].sort((a, b) => {
      const aInStudio = a.studioQty > 0 ? 1 : 0;
      const bInStudio = b.studioQty > 0 ? 1 : 0;
      if (aInStudio !== bInStudio) return bInStudio - aInStudio;
      if (a.studioQty !== b.studioQty) return b.studioQty - a.studioQty;
      if (a.whTotalQty !== b.whTotalQty) return b.whTotalQty - a.whTotalQty;
      return String(a.entry.addedAt || '').localeCompare(String(b.entry.addedAt || ''));
    });

    const groupSize = sorted.length;
    sorted.forEach((item, idx) => {
      const parsed = parsedById.get(item.entry.id)!;
      const rank = idx + 1;
      decisionById.set(item.entry.id, {
        colorExcluded: rank > limit,
        colorGroupSize: groupSize,
        colorRank: rank,
        baseStyle: parsed.baseStyle,
        baseStyleKey: parsed.baseStyleKey,
        colorLabel: parsed.colorLabel,
      });
    });
  });

  return rows.map((r) => {
    const decision = decisionById.get(r.entry.id);
    if (decision) {
      return { ...r, ...decision };
    }
    const parsed = extractBaseStyleAndColor(r.entry.productName);
    return {
      ...r,
      colorExcluded: false,
      colorGroupSize: 1,
      colorRank: 1,
      baseStyle: parsed.baseStyle,
      baseStyleKey: parsed.baseStyleKey,
      colorLabel: parsed.colorLabel,
    };
  });
}

export interface StudioTakeoutItem {
  normalizedKey: string;
  productName: string;
  studio: LiveDisplayStudio;
  qty: number;
  sizes: { size: string; qty: number }[];
  categoryGroup: LiveDisplayCategoryGroup;
  neededByOtherStudios: LiveDisplayStudio[];
}

export interface StudioChannelStockAggregation {
  normalizedKey: string;
  productName: string;
  studios: Record<LiveDisplayStudio, { qty: number; sizes: { size: string; qty: number }[] }>;
}

/**
 * Menghitung daftar barang yang fisiknya sedang ada di suatu studio (`qty > 0`),
 * tetapi TIDAK ada di daftar Display Gantung maupun Display Stock pada campaign aktif
 * -> direkomendasikan untuk Takeout / Retur ke Gudang (atau pindah ke studio lain yang membutuhkan).
 */
export function computeStudioTakeoutItems(
  studio: LiveDisplayStudio,
  campaign: LiveDisplayCampaign | null,
  channelStockEntries: StudioChannelStockAggregation[],
  categoryByKeyMap: Map<string, LiveDisplayCategoryGroup>
): StudioTakeoutItem[] {
  if (!campaign) return [];

  // Gabungan Display Gantung + Display Stock di studio terkait
  const activeKeysInStudio = new Set<string>(
    (campaign.studios[studio] || []).map((e) => e.normalizedKey)
  );
  // Jika studio ini belum memiliki daftar Display sama sekali, jangan tandai seluruh stok studio sebagai Takeout
  if (activeKeysInStudio.size === 0) return [];

  // Hitung kebutuhan aktif di studio lain (jika studio lain butuh & belum punya stok)
  const neededOtherMap = new Map<string, LiveDisplayStudio[]>();
  LIVE_DISPLAY_STUDIOS.forEach(({ id: otherStudio }) => {
    if (otherStudio === studio) return;
    const otherEntries = campaign.studios[otherStudio] || [];
    const seenOther = new Set<string>();
    otherEntries.forEach((e) => {
      if (seenOther.has(e.normalizedKey)) return;
      seenOther.add(e.normalizedKey);
      let list = neededOtherMap.get(e.normalizedKey);
      if (!list) {
        list = [];
        neededOtherMap.set(e.normalizedKey, list);
      }
      list.push(otherStudio);
    });
  });

  // Peta cepat stok per normalizedKey across studios
  const stockByKey = new Map<string, StudioChannelStockAggregation>();
  channelStockEntries.forEach((agg) => stockByKey.set(agg.normalizedKey, agg));

  const takeout: StudioTakeoutItem[] = [];

  for (let i = 0; i < channelStockEntries.length; i++) {
    const agg = channelStockEntries[i];
    const stBucket = agg.studios[studio];
    if (!stBucket || stBucket.qty <= 0) continue;
    if (activeKeysInStudio.has(agg.normalizedKey)) continue;

    const categoryGroup =
      categoryByKeyMap.get(agg.normalizedKey) || resolveDisplayCategoryGroup(agg.productName);
    const otherNeedCandidates = neededOtherMap.get(agg.normalizedKey) || [];
    const neededByOtherStudios = otherNeedCandidates.filter((otherStudio) => {
      const otherQty = stockByKey.get(agg.normalizedKey)?.studios[otherStudio]?.qty || 0;
      return otherQty <= 0;
    });

    takeout.push({
      normalizedKey: agg.normalizedKey,
      productName: agg.productName,
      studio,
      qty: stBucket.qty,
      sizes: stBucket.sizes,
      categoryGroup,
      neededByOtherStudios,
    });
  }

  return takeout.sort((a, b) => {
    const aMove = a.neededByOtherStudios.length > 0 ? 1 : 0;
    const bMove = b.neededByOtherStudios.length > 0 ? 1 : 0;
    if (aMove !== bMove) return bMove - aMove;
    if (a.qty !== b.qty) return b.qty - a.qty;
    return a.productName.localeCompare(b.productName, undefined, { numeric: true });
  });
}

export interface DisplayCsvReplaceDiffSummary {
  addedNames: string[];
  keptCount: number;
  removedNames: string[];
}

export function computeDisplayCsvReplaceDiff(
  existingEntries: LiveDisplayProductEntry[],
  parsedItems: ParsedDisplayCsvItem[]
): DisplayCsvReplaceDiffSummary {
  const existingMap = new Map<string, string>();
  existingEntries.forEach((e) => existingMap.set(e.normalizedKey, e.productName));

  const parsedMap = new Map<string, string>();
  parsedItems.forEach((p) => parsedMap.set(p.normalizedKey, p.productName));

  const addedNames: string[] = [];
  let keptCount = 0;
  parsedMap.forEach((name, key) => {
    if (existingMap.has(key)) {
      keptCount += 1;
    } else {
      addedNames.push(name);
    }
  });

  const removedNames: string[] = [];
  existingMap.forEach((name, key) => {
    if (!parsedMap.has(key)) {
      removedNames.push(name);
    }
  });

  return {
    addedNames,
    keptCount,
    removedNames,
  };
}
