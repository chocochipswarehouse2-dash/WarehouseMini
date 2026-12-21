import * as XLSX from 'xlsx';
import type { ProductItem } from '../types';
import { lookupProductBySku } from './productLookup';
import type {
  OnlineFulfilmentSetup,
  OnlineMarketplace,
  OnlineOrder,
  OnlineOrderItem,
  ParsedShopeeOrder,
  PromoFreegiftChannel,
  PromoFreegiftRule,
} from '../services/onlineFulfilmentService';

export interface PromoGiftAssignedItem {
  sku: string;
  qty: number;
  nama_produk: string;
}

export interface PromoGiftPreviewEntry {
  order_no: string;
  promo_id: string;
  promo_name: string;
  eligible_subtotal: number;
  target_qty: number;
  assigned: PromoGiftAssignedItem[];
  shortage_qty: number;
  out_of_stock: boolean;
}

export interface PromoGiftStockRow {
  sku?: string;
  lokasi?: string;
  area?: string;
  sisa_stok?: number;
}

const PROMO_ALLOWED_CHANNELS = new Set<string>(['website', 'woocommerce']);

export function isPromoFreegiftSupportedChannel(marketplace?: OnlineMarketplace | string): boolean {
  return Boolean(marketplace && PROMO_ALLOWED_CHANNELS.has(String(marketplace).toLowerCase()));
}

export function formatPromoIdr(amount: number): string {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  return `Rp${safe.toLocaleString('id-ID')}`;
}

/**
 * Mengonversi tanggal order (Excel serial, YYYY-MM-DD, DD/MM/YYYY, ISO UTC) ke 'YYYY-MM-DD' WIB (UTC+7).
 */
export function parseOrderDateYmdWib(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  let ms: number | null = null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const utcDays = Math.floor(raw - 25569);
    const fractional = raw - Math.floor(raw);
    ms = utcDays * 86400 * 1000 + Math.round(fractional * 86400 * 1000);
  } else {
    const s = String(raw).trim();
    if (!s) return '';
    // Jika string lokal tanpa timezone eksplisit (YYYY-MM-DD HH:mm / DD/MM/YYYY HH:mm), baca tanggalnya langsung
    const isoLocal = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?(?!.*[Zz]|[+-]\d{2}:?\d{2})/);
    if (isoLocal && !/[Zz]$|[+-]\d{2}:?\d{2}$/.test(s)) {
      return `${isoLocal[1]}-${isoLocal[2]}-${isoLocal[3]}`;
    }
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dmy) {
      const dd = dmy[1].padStart(2, '0');
      const mm = dmy[2].padStart(2, '0');
      return `${dmy[3]}-${mm}-${dd}`;
    }
    const parsed = Date.parse(s);
    ms = Number.isNaN(parsed) ? null : parsed;
  }
  if (ms === null || Number.isNaN(ms)) return '';
  const wib = new Date(ms + 7 * 3600 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayWibYmd(nowMs = Date.now()): string {
  const wib = new Date(nowMs + 7 * 3600 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPromoScheduleStatus(
  rule: PromoFreegiftRule,
  todayYmd = getTodayWibYmd()
): 'disabled' | 'upcoming' | 'active' | 'ended' {
  if (!rule.enabled) return 'disabled';
  const start = String(rule.startDate || '').trim();
  const end = String(rule.endDate || '').trim();
  if (start && todayYmd < start) return 'upcoming';
  if (end && todayYmd > end) return 'ended';
  return 'active';
}

export function isOrderDateWithinPromo(
  orderDateRaw: unknown,
  startDate?: string,
  endDate?: string
): boolean {
  const start = String(startDate || '').trim();
  const end = String(endDate || '').trim();
  const ymd = parseOrderDateYmdWib(orderDateRaw);
  if (!ymd) return false;
  if (start && ymd < start) return false;
  if (end && ymd > end) return false;
  return true;
}

const IGNORED_BULK_HEADERS = new Set<string>([
  'SKU',
  'KODE',
  'KODE SKU',
  'KODE BARANG',
  'NOMOR REFERENSI SKU',
  'REFERENCE SKU',
  'VARIANT SKU',
  'SKU INDUK',
  'PRODUCT SKU',
  'NAMA PRODUK',
  'PRODUCT NAME',
  'NAMA BARANG',
  'PRODUK',
  'PRODUCT',
  'NO',
  'NO.',
  'QTY',
  'JUMLAH',
]);

export function parsePromoSkuTokenList(raw: string): string[] {
  if (!raw) return [];
  const cleaned = raw.replace(/^\uFEFF/, '');
  const parts = cleaned
    .split(/[\r\n,;|\t]+/)
    .map((s) => s.replace(/^["']+|["']+$/g, '').trim())
    .filter(Boolean);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const upper = p.toUpperCase();
    if (IGNORED_BULK_HEADERS.has(upper)) continue;
    const normalized = upper.startsWith('NAME:')
      ? `NAME:${upper.slice(5).trim()}`
      : upper;
    if (!normalized || normalized === 'NAME:' || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

export interface BulkPromoResolveResult {
  skus: string[];
  matchedSkuCount: number;
  expandedNameCount: number;
  unmappedTokens: string[];
}

/**
 * Mengurai daftar token SKU / Nama Produk hasil copas massal atau impor CSV/Excel.
 * - Jika cocok SKU eksak di Master Produk -> langsung ditambahkan.
 * - Jika cocok Nama Produk eksak di Master Produk -> otomatis diperluas ke seluruh SKU size-nya.
 * - Jika tidak ditemukan di Master Produk -> tetap ditambahkan apa adanya agar SKU baru/masa depan tetap didukung,
 *   sambil dilaporkan di unmappedTokens agar user mendapat transparansi penuh.
 */
export function resolveBulkPromoTokens(
  rawTokens: string[],
  productCatalog: ProductItem[] = []
): BulkPromoResolveResult {
  const skus: string[] = [];
  const seen = new Set<string>();
  const unmappedTokens: string[] = [];
  let matchedSkuCount = 0;
  let expandedNameCount = 0;

  let nameToSkus: Map<string, string[]> | null = null;
  const getNameMap = (): Map<string, string[]> => {
    if (nameToSkus) return nameToSkus;
    nameToSkus = new Map<string, string[]>();
    for (let i = 0; i < productCatalog.length; i++) {
      const row = productCatalog[i];
      if (!row) continue;
      const sku = String(row.k || '').trim().toUpperCase();
      const name = String(row.p || '').trim().toUpperCase();
      if (!sku || !name) continue;
      const list = nameToSkus.get(name);
      if (list) {
        if (!list.includes(sku)) list.push(sku);
      } else {
        nameToSkus.set(name, [sku]);
      }
    }
    return nameToSkus;
  };

  for (const raw of rawTokens) {
    const cleaned = String(raw || '').replace(/^["']+|["']+$/g, '').trim();
    if (!cleaned) continue;
    const upper = cleaned.toUpperCase();
    if (IGNORED_BULK_HEADERS.has(upper)) continue;

    if (upper.startsWith('NAME:')) {
      const nm = upper.slice(5).trim();
      const matches = nm ? getNameMap().get(nm) : undefined;
      if (matches && matches.length > 0) {
        expandedNameCount++;
        for (const s of matches) {
          if (!seen.has(s)) {
            seen.add(s);
            skus.push(s);
          }
        }
      } else if (nm && !seen.has(`NAME:${nm}`)) {
        seen.add(`NAME:${nm}`);
        skus.push(`NAME:${nm}`);
        unmappedTokens.push(nm);
      }
      continue;
    }

    const look = lookupProductBySku(upper, productCatalog);
    if (look.found) {
      if (!seen.has(upper)) {
        seen.add(upper);
        skus.push(upper);
        matchedSkuCount++;
      }
      continue;
    }

    const byName = productCatalog.length > 0 ? getNameMap().get(upper) : undefined;
    if (byName && byName.length > 0) {
      expandedNameCount++;
      for (const s of byName) {
        if (!seen.has(s)) {
          seen.add(s);
          skus.push(s);
        }
      }
      continue;
    }

    if (!seen.has(upper)) {
      seen.add(upper);
      skus.push(upper);
      unmappedTokens.push(upper);
    }
  }

  return { skus, matchedSkuCount, expandedNameCount, unmappedTokens };
}

/**
 * Membaca daftar SKU / Nama Produk dari file CSV, TXT, atau Excel (.xlsx/.xls) secara lokal (0 byte egress).
 * Mendukung deteksi otomatis kolom header ('SKU', 'Kode', 'Nomor Referensi SKU', 'Nama Produk', dll.),
 * maupun file 1 kolom tanpa header.
 */
export function parsePromoSkuSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName = ''
): { tokens: string[]; detectedColumn: string; totalRows: number } {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const lowerName = fileName.toLowerCase();
  const isTextFile = lowerName.endsWith('.csv') || lowerName.endsWith('.txt') || lowerName.endsWith('.tsv');

  let wb: XLSX.WorkBook;
  if (isTextFile) {
    const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
    if (!text.trim()) return { tokens: [], detectedColumn: '-', totalRows: 0 };
    // Untuk .txt polos tanpa koma/tab/semicolon, langsung pecah per baris
    if (lowerName.endsWith('.txt') && !/[,;\t]/.test(text)) {
      const tokens = parsePromoSkuTokenList(text);
      return { tokens, detectedColumn: 'Daftar Baris', totalRows: tokens.length };
    }
    wb = XLSX.read(text, { type: 'string', raw: true });
  } else {
    wb = XLSX.read(bytes, { type: 'array', raw: true });
  }

  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { tokens: [], detectedColumn: '-', totalRows: 0 };
  const sheet = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<Array<unknown>>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return { tokens: [], detectedColumn: '-', totalRows: 0 };
  }

  const firstRow = (matrix[0] || []).map((c) => String(c ?? '').trim());
  const SKU_HEADER_MATCHERS = [
    /^nomor referensi sku$/i,
    /^variant\s*sku$/i,
    /^kode\s*sku$/i,
    /^sku$/i,
    /^kode\s*barang$/i,
    /^sku\s*code$/i,
    /^kode$/i,
    /^product\s*sku$/i,
  ];
  const NAME_HEADER_MATCHERS = [
    /^nama\s*produk$/i,
    /^product\s*name$/i,
    /^nama\s*barang$/i,
    /^nama$/i,
    /^produk$/i,
  ];

  let colIdx = -1;
  let hasHeaderRow = false;
  let detectedColumn = 'Kolom Pertama';

  for (const re of SKU_HEADER_MATCHERS) {
    const found = firstRow.findIndex((h) => re.test(h));
    if (found >= 0) {
      colIdx = found;
      hasHeaderRow = true;
      detectedColumn = firstRow[found];
      break;
    }
  }
  if (colIdx < 0) {
    for (const re of NAME_HEADER_MATCHERS) {
      const found = firstRow.findIndex((h) => re.test(h));
      if (found >= 0) {
        colIdx = found;
        hasHeaderRow = true;
        detectedColumn = firstRow[found];
        break;
      }
    }
  }
  if (colIdx < 0) {
    // Jika baris pertama berisi header generik yang tidak cocok, tetap baca kolom pertama
    colIdx = 0;
    const cell0Upper = (firstRow[0] || '').toUpperCase();
    hasHeaderRow = IGNORED_BULK_HEADERS.has(cell0Upper);
    detectedColumn = hasHeaderRow ? firstRow[0] : 'Kolom Pertama';
  }

  const startRow = hasHeaderRow ? 1 : 0;
  const rawTokens: string[] = [];
  for (let r = startRow; r < matrix.length; r++) {
    const val = String((matrix[r] || [])[colIdx] ?? '').trim();
    if (!val) continue;
    rawTokens.push(val);
  }
  const tokens = parsePromoSkuTokenList(rawTokens.join('\n'));
  return {
    tokens,
    detectedColumn,
    totalRows: rawTokens.length,
  };
}

export function getActivePromoRulesForChannel(
  setup: Partial<OnlineFulfilmentSetup> | null | undefined,
  marketplace: OnlineMarketplace | string
): PromoFreegiftRule[] {
  const mp = String(marketplace || '').toLowerCase();
  if (!isPromoFreegiftSupportedChannel(mp)) return [];
  const rules = Array.isArray(setup?.promoFreegiftRules) ? setup!.promoFreegiftRules : [];
  return rules.filter((r) => {
    if (!r || !r.enabled) return false;
    if (!Array.isArray(r.channels) || !r.channels.includes(mp as PromoFreegiftChannel)) return false;
    if (!(Number(r.minPurchaseAmount) > 0)) return false;
    if (!r.applyToAllProducts && (!Array.isArray(r.eligibleSkus) || r.eligibleSkus.length === 0)) {
      return false;
    }
    if (!Array.isArray(r.giftSkus) || r.giftSkus.length === 0) return false;
    if (r.startDate && r.endDate && r.startDate > r.endDate) return false;
    return true;
  });
}

export function itemMatchesEligiblePromoList(
  item: OnlineOrderItem,
  eligibleSet: Set<string>,
  eligibleNameSet: Set<string>
): boolean {
  if (item.item_type !== 'sale') return false;
  const sku = String(item.sku || '').trim().toUpperCase();
  const skuRaw = String(item.sku_raw || '').trim().toUpperCase();
  if (sku && eligibleSet.has(sku)) return true;
  if (skuRaw && eligibleSet.has(skuRaw)) return true;
  if (eligibleNameSet.size > 0) {
    const nameUpper = String(item.nama_produk || '').trim().toUpperCase();
    if (nameUpper && eligibleNameSet.has(nameUpper)) return true;
  }
  return false;
}

function splitEligibleTokens(tokens: string[]): { skuSet: Set<string>; nameSet: Set<string> } {
  const skuSet = new Set<string>();
  const nameSet = new Set<string>();
  for (const raw of tokens) {
    const t = String(raw || '').trim().toUpperCase();
    if (!t) continue;
    if (t.startsWith('NAME:')) {
      const nm = t.slice(5).trim();
      if (nm) nameSet.add(nm);
    } else {
      skuSet.add(t);
    }
  }
  return { skuSet, nameSet };
}

export function computeEligiblePromoSubtotal(
  order: Pick<ParsedShopeeOrder, 'items'>,
  rule: PromoFreegiftRule
): number {
  const applyAll = Boolean(rule.applyToAllProducts);
  const { skuSet, nameSet } = applyAll
    ? { skuSet: new Set<string>(), nameSet: new Set<string>() }
    : splitEligibleTokens(rule.eligibleSkus);
  let total = 0;
  for (const it of order.items || []) {
    if (applyAll) {
      if (it.item_type !== 'sale') continue;
    } else if (!itemMatchesEligiblePromoList(it, skuSet, nameSet)) {
      continue;
    }
    const lineSub = Number(it.subtotal);
    if (Number.isFinite(lineSub) && lineSub > 0) {
      total += lineSub;
    } else {
      const unit = Number(it.discounted_price ?? it.original_price ?? 0) || 0;
      const qty = Math.max(0, Number(it.qty) || 0);
      total += unit * qty;
    }
  }
  return Math.round(total);
}

export function orderAlreadyHasPromoGift(
  order: Pick<ParsedShopeeOrder, 'items'>,
  rule: PromoFreegiftRule
): boolean {
  const giftSet = new Set(
    (rule.giftSkus || []).map((g) => String(g || '').trim().toUpperCase()).filter(Boolean)
  );
  for (const it of order.items || []) {
    if (it.promo_gift_id && it.promo_gift_id === rule.id) return true;
    const sku = String(it.sku || '').trim().toUpperCase();
    if (sku && giftSet.has(sku)) return true;
  }
  return false;
}

export function allocatePromoGiftSkusFromStock(
  targetQty: number,
  giftSkus: string[],
  virtualStockMap: Map<string, number>
): { assigned: Array<{ sku: string; qty: number }>; remaining: number } {
  let remaining = Math.max(0, Math.floor(Number(targetQty) || 0));
  const assigned: Array<{ sku: string; qty: number }> = [];
  for (const rawSku of giftSkus) {
    if (remaining <= 0) break;
    const sku = String(rawSku || '').trim().toUpperCase();
    if (!sku) continue;
    const avail = Math.max(0, Math.floor(virtualStockMap.get(sku) || 0));
    if (avail <= 0) continue;
    const take = Math.min(remaining, avail);
    virtualStockMap.set(sku, avail - take);
    assigned.push({ sku, qty: take });
    remaining -= take;
  }
  return { assigned, remaining };
}

export function buildPromoFreegiftItem(
  sku: string,
  qty: number,
  rule: PromoFreegiftRule,
  productCatalog: ProductItem[] = []
): OnlineOrderItem {
  const cleanSku = String(sku || '').trim().toUpperCase();
  const lookup = lookupProductBySku(cleanSku, productCatalog);
  return {
    sku: cleanSku,
    sku_raw: cleanSku,
    nama_produk: lookup.found ? lookup.nama_produk : cleanSku,
    size: lookup.found ? lookup.size || '-' : '-',
    variation_raw: `Promo: ${rule.name}`,
    qty: Math.max(1, Math.floor(qty)),
    item_type: 'gift',
    check_mode: 'scan', // Wajib ikut Tugas Picking & wajib scan saat packing
    is_master_mapped: lookup.found,
    lokasi: lookup.masterItem?.lokasi || '',
    original_price: 0,
    discounted_price: 0,
    subtotal: 0,
    promo_gift_id: rule.id,
    promo_gift_name: rule.name,
  };
}

function appendSellerNoteTag(existingNote: string, tag: string): string {
  const cleanExisting = String(existingNote || '').trim();
  if (!tag || cleanExisting.includes(tag)) return cleanExisting;
  return cleanExisting ? `${cleanExisting} | ${tag}` : tag;
}

export interface ApplyPromoFreegiftParams {
  marketplace: OnlineMarketplace | string;
  parsedOrders: ParsedShopeeOrder[];
  existingOrders: OnlineOrder[];
  setup: Partial<OnlineFulfilmentSetup> | null | undefined;
  productCatalog: ProductItem[];
  fetchStockRows: (skus: string[]) => Promise<PromoGiftStockRow[]>;
  fetchReservedQtyBySku?: (skus: string[]) => Promise<Map<string, number>>;
  getPriority: (lokasi: string, area?: string) => number;
  getArea: (lokasi: string, area?: string) => string;
}

export interface ApplyPromoFreegiftResult {
  orders: ParsedShopeeOrder[];
  promoGiftApplied: PromoGiftPreviewEntry[];
  queriedSkus: string[];
}

/**
 * Mengevaluasi promo freegift khusus Website & WooCommerce pada pesanan baru `perlu_dikirim`.
 * Zero-egress: tidak melakukan query Supabase jika kanal bukan Website/WooCommerce,
 * tidak ada promo aktif, atau tidak ada pesanan baru yang memenuhi syarat.
 */
export async function applyPromoFreegiftRulesToOrders(
  params: ApplyPromoFreegiftParams
): Promise<ApplyPromoFreegiftResult> {
  const mp = String(params.marketplace || '').toLowerCase();
  const activeRules = getActivePromoRulesForChannel(params.setup, mp);
  if (activeRules.length === 0 || params.parsedOrders.length === 0) {
    return { orders: params.parsedOrders, promoGiftApplied: [], queriedSkus: [] };
  }

  const existingOrderNos = new Set<string>();
  for (const ord of params.existingOrders || []) {
    if (String(ord.marketplace || '').toLowerCase() === mp) {
      existingOrderNos.add(ord.order_no);
    }
  }

  // Tahap 1: Cari kandidat pesanan baru yang memenuhi tanggal, produk syarat, & minimal pembelian (0 byte egress)
  interface CandidateMatch {
    orderIndex: number;
    sortKey: string;
    rule: PromoFreegiftRule;
    eligibleSubtotal: number;
    targetQty: number;
  }

  const candidates: CandidateMatch[] = [];
  const giftSkusToFetch = new Set<string>();

  for (let i = 0; i < params.parsedOrders.length; i++) {
    const p = params.parsedOrders[i];
    if (p.normalized_status !== 'perlu_dikirim') continue;
    // Hanya evaluasi pesanan baru yang belum pernah masuk WMS agar re-impor tidak mengubah pesanan eksisting
    if (existingOrderNos.has(p.order_no)) continue;

    const orderDate = p.order_created_at || p.paid_at;
    for (const rule of activeRules) {
      if (!isOrderDateWithinPromo(orderDate, rule.startDate, rule.endDate)) continue;
      if (orderAlreadyHasPromoGift(p, rule)) continue;
      const eligibleSubtotal = computeEligiblePromoSubtotal(p, rule);
      if (eligibleSubtotal < rule.minPurchaseAmount) continue;
      const targetQty = rule.isMultiple
        ? Math.floor(eligibleSubtotal / rule.minPurchaseAmount)
        : 1;
      if (targetQty <= 0) continue;

      candidates.push({
        orderIndex: i,
        sortKey: `${parseOrderDateYmdWib(orderDate) || '9999-99-99'}_${p.order_created_at || ''}_${p.order_no}`,
        rule,
        eligibleSubtotal,
        targetQty,
      });
      for (const gSku of rule.giftSkus) {
        const clean = String(gSku || '').trim().toUpperCase();
        if (clean) giftSkusToFetch.add(clean);
      }
    }
  }

  if (candidates.length === 0 || giftSkusToFetch.size === 0) {
    return { orders: params.parsedOrders, promoGiftApplied: [], queriedSkus: [] };
  }

  // Tahap 2: Tarik stok gudang fisik live (Priority 1-3) + reservasi picking aktif khusus SKU gift yang relevan saja
  const uniqueGiftSkus = Array.from(giftSkusToFetch);
  let stockRows: PromoGiftStockRow[] = [];
  let reservedMap = new Map<string, number>();

  try {
    const [sRows, rMap] = await Promise.all([
      params.fetchStockRows(uniqueGiftSkus),
      params.fetchReservedQtyBySku
        ? params.fetchReservedQtyBySku(uniqueGiftSkus).catch(() => new Map<string, number>())
        : Promise.resolve(new Map<string, number>()),
    ]);
    stockRows = Array.isArray(sRows) ? sRows : [];
    reservedMap = rMap instanceof Map ? rMap : new Map<string, number>();
  } catch (err) {
    console.warn('[PromoFreegift] Gagal memuat stok live SKU freegift:', err);
  }

  const virtualStockMap = new Map<string, number>();
  for (const row of stockRows) {
    const sku = String(row.sku || '').trim().toUpperCase();
    const lok = String(row.lokasi || '').trim().toUpperCase();
    const qty = Number(row.sisa_stok) || 0;
    if (!sku || !lok || qty <= 0) continue;
    const priority = params.getPriority(lok, row.area);
    const area = params.getArea(lok, row.area);
    // Hanya stok fisik siap pick (Priority 1-3: Warehouse, Aksesoris, Transit, Koli, Blok F);
    // kecualikan OnProgress (virtual), Perbaikan, Sortir, dan Anomali.
    if (priority > 3 || area === 'Perbaikan' || area === 'Anomali' || area === 'Sortir' || area === 'OnProgress') {
      continue;
    }
    virtualStockMap.set(sku, (virtualStockMap.get(sku) || 0) + qty);
  }
  for (const sku of uniqueGiftSkus) {
    const raw = virtualStockMap.get(sku) || 0;
    const reserved = Math.max(0, Math.floor(reservedMap.get(sku) || 0));
    virtualStockMap.set(sku, Math.max(0, raw - reserved));
  }

  // Tahap 3: Urutkan pesanan kronologis & alokasikan SKU freegift sesuai prioritas & stok tersedia
  candidates.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const nextOrders = params.parsedOrders.map((o) => ({
    ...o,
    items: [...o.items],
  }));
  const promoGiftApplied: PromoGiftPreviewEntry[] = [];

  for (const cand of candidates) {
    const ord = nextOrders[cand.orderIndex];
    const { assigned, remaining } = allocatePromoGiftSkusFromStock(
      cand.targetQty,
      cand.rule.giftSkus,
      virtualStockMap
    );

    const assignedDetailed: PromoGiftAssignedItem[] = [];
    for (const pick of assigned) {
      const giftItem = buildPromoFreegiftItem(pick.sku, pick.qty, cand.rule, params.productCatalog);
      const existingGiftIdx = ord.items.findIndex(
        (it) =>
          it.sku === giftItem.sku &&
          it.item_type === 'gift' &&
          it.promo_gift_id === giftItem.promo_gift_id
      );
      if (existingGiftIdx >= 0) {
        ord.items[existingGiftIdx] = {
          ...ord.items[existingGiftIdx],
          qty: ord.items[existingGiftIdx].qty + giftItem.qty,
        };
      } else {
        ord.items.push(giftItem);
      }
      assignedDetailed.push({
        sku: giftItem.sku,
        qty: giftItem.qty,
        nama_produk: giftItem.nama_produk,
      });
    }

    if (remaining > 0) {
      const tag =
        assignedDetailed.length === 0
          ? `[FREEGIFT HABIS: ${cand.rule.name}]`
          : `[FREEGIFT KURANG ${remaining}: ${cand.rule.name}]`;
      ord.seller_note = appendSellerNoteTag(ord.seller_note, tag);
    }

    promoGiftApplied.push({
      order_no: ord.order_no,
      promo_id: cand.rule.id,
      promo_name: cand.rule.name,
      eligible_subtotal: cand.eligibleSubtotal,
      target_qty: cand.targetQty,
      assigned: assignedDetailed,
      shortage_qty: remaining,
      out_of_stock: remaining > 0,
    });
  }

  return {
    orders: nextOrders,
    promoGiftApplied,
    queriedSkus: uniqueGiftSkus,
  };
}
