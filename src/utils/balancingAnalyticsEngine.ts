// =============================================================================
// BALANCING STOCK & ANALYTICS ENGINE (TypeScript Port of Tools Engine)
// Pure browser + Node module: zero external dependencies beyond browser APIs.
// Aggregates huge raw DealPOS Outbound & Transfer CSVs into compact packs.
// =============================================================================

export const COLOR_GROUPS: Record<string, string[]> = {
  'Monokrom (Black & White)': ['black', 'white', 'grey', 'gray', 'charcoal', 'silver', 'ash', 'bw'],
  'Earth Tone': [
    'cream', 'khaki', 'beige', 'brown', 'choco', 'oat', 'latte', 'taupe',
    'nude', 'caramel', 'sand', 'camel', 'mocca', 'coffee', 'tan', 'espresso', 'almond',
  ],
  'Pastel / Soft': [
    'pink', 'lilac', 'lavender', 'baby blue', 'mint', 'sage', 'butter', 'peach',
    'sky', 'mauve', 'powder', 'rose', 'blush', 'vanilla', 'light blue',
  ],
  'Bold & Warm': [
    'red', 'maroon', 'wine', 'cherry', 'brick', 'rust', 'terracotta', 'coral',
    'magenta', 'fuchsia', 'orange', 'mustard', 'marigold', 'yellow', 'ruby',
  ],
  'Cool (Navy & Green)': [
    'navy', 'blue', 'denim', 'indigo', 'forest', 'emerald', 'olive', 'green',
    'matcha', 'army', 'teal', 'pine', 'cyan', 'cobalt', 'electric blue',
  ],
};

export const SKU_COLOR_MAP: Record<string, string> = {
  PI: 'Pastel / Soft',
  PK: 'Pastel / Soft',
  NV: 'Cool (Navy & Green)',
  BL: 'Cool (Navy & Green)',
  DD: 'Cool (Navy & Green)',
  LD: 'Cool (Navy & Green)',
  MD: 'Cool (Navy & Green)',
  BK: 'Monokrom (Black & White)',
  BA: 'Monokrom (Black & White)',
  BW: 'Monokrom (Black & White)',
  WH: 'Monokrom (Black & White)',
  GY: 'Monokrom (Black & White)',
  GR: 'Cool (Navy & Green)',
  OL: 'Cool (Navy & Green)',
  SA: 'Pastel / Soft',
  BN: 'Earth Tone',
  BR: 'Earth Tone',
  BG: 'Earth Tone',
  CR: 'Earth Tone',
  KH: 'Earth Tone',
  LA: 'Earth Tone',
  CH: 'Earth Tone',
  RD: 'Bold & Warm',
  MR: 'Bold & Warm',
  YE: 'Bold & Warm',
  OR: 'Bold & Warm',
  MA: 'Bold & Warm',
  FU: 'Bold & Warm',
  LI: 'Pastel / Soft',
  PU: 'Pastel / Soft',
};

export interface StoreMetaEntry {
  type: 'Fisik' | 'Online' | 'Gudang';
  cluster: string;
}

export const STORE_METADATA: Record<string, StoreMetaEntry> = {
  'Central Park Jakarta': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Gading Serpong Tangerang': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Lippo Mall Puri': { type: 'Fisik', cluster: 'Jabodetabek' },
  'By The Sea PIK': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Mall Kelapa Gading': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Living World Tangerang': { type: 'Fisik', cluster: 'Jabodetabek' },
  'La Vela Tangerang': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Puri Indah Mall': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Neo Soho Jakarta': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Bazaar Central Park': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Bazaar Lippo Mall Puri': { type: 'Fisik', cluster: 'Jabodetabek' },
  'Ciputra World Surabaya': { type: 'Fisik', cluster: 'Surabaya' },
  'Pakuwon Mall Surabaya': { type: 'Fisik', cluster: 'Surabaya' },
  'Paskal Hyper Square Bandung': { type: 'Fisik', cluster: 'Bandung' },
  'Deli Park Medan': { type: 'Fisik', cluster: 'Medan' },
  'Sun Plaza Medan': { type: 'Fisik', cluster: 'Medan' },
  'Gaia Pontianak': { type: 'Fisik', cluster: 'Pontianak' },

  Marketplace: { type: 'Online', cluster: 'Online Hub' },
  Shopee: { type: 'Online', cluster: 'Online MP' },
  'Shopee - Deli Park Medan': { type: 'Online', cluster: 'Online MP' },
  'Shopee - Ciputra World Surabaya': { type: 'Online', cluster: 'Online MP' },
  TikTok: { type: 'Online', cluster: 'Online Live' },
  Tokopedia: { type: 'Online', cluster: 'Online MP' },
  Lazada: { type: 'Online', cluster: 'Online MP' },
  ChicShopee: { type: 'Online', cluster: 'Online MP' },
  Website: { type: 'Online', cluster: 'Online Web' },
  Woocommerce: { type: 'Online', cluster: 'Online Web' },

  'Gudang Logistik': { type: 'Gudang', cluster: 'Warehouse Pusat' },
  'Gudang Retur': { type: 'Gudang', cluster: 'Warehouse Retur' },
  'Gudang QC': { type: 'Gudang', cluster: 'Warehouse QC' },
  'Gudang Permak': { type: 'Gudang', cluster: 'Warehouse Permak' },
  'Gudang Awal': { type: 'Gudang', cluster: 'Warehouse Awal' },
  Warehouse: { type: 'Gudang', cluster: 'Warehouse' },
  KYTE: { type: 'Gudang', cluster: 'Operasional' },
  'Buying Staff': { type: 'Gudang', cluster: 'Internal' },
  Endorsement: { type: 'Gudang', cluster: 'Marketing' },
  'Sample Live': { type: 'Gudang', cluster: 'Marketing' },
  'Sample Studio': { type: 'Gudang', cluster: 'Marketing' },
  'Diskon Defect': { type: 'Gudang', cluster: 'Clearance' },
  'Loss/Damage': { type: 'Gudang', cluster: 'Adjustment' },
};

export interface AnalyticsStoreConfigEntry {
  name: string;
  cluster: string;
  type: 'Fisik' | 'Online' | 'Gudang';
  status: 'ACTIVE' | 'CLOSED';
}

export const DEFAULT_ANALYTICS_STORE_CONFIG: Record<string, AnalyticsStoreConfigEntry> = {
  'Central Park Jakarta': { name: 'Central Park Jakarta', cluster: 'Jabodetabek', type: 'Fisik', status: 'ACTIVE' },
  'Gading Serpong Tangerang': { name: 'Gading Serpong Tangerang', cluster: 'Jabodetabek', type: 'Fisik', status: 'ACTIVE' },
  'Lippo Mall Puri': { name: 'Lippo Mall Puri', cluster: 'Jabodetabek', type: 'Fisik', status: 'ACTIVE' },
  'By The Sea PIK': { name: 'By The Sea PIK', cluster: 'Jabodetabek', type: 'Fisik', status: 'ACTIVE' },
  'Mall Kelapa Gading': { name: 'Mall Kelapa Gading', cluster: 'Jabodetabek', type: 'Fisik', status: 'ACTIVE' },
  'Living World Tangerang': { name: 'Living World Tangerang', cluster: 'Jabodetabek', type: 'Fisik', status: 'ACTIVE' },
  'La Vela Tangerang': { name: 'La Vela Tangerang', cluster: 'Jabodetabek', type: 'Fisik', status: 'ACTIVE' },
  'Puri Indah Mall': { name: 'Puri Indah Mall', cluster: 'Jabodetabek', type: 'Fisik', status: 'CLOSED' },
  'Neo Soho Jakarta': { name: 'Neo Soho Jakarta', cluster: 'Jabodetabek', type: 'Fisik', status: 'CLOSED' },
  'Bazaar Central Park': { name: 'Bazaar Central Park', cluster: 'Jabodetabek', type: 'Fisik', status: 'CLOSED' },
  'Bazaar Lippo Mall Puri': { name: 'Bazaar Lippo Mall Puri', cluster: 'Jabodetabek', type: 'Fisik', status: 'CLOSED' },
  'Ciputra World Surabaya': { name: 'Ciputra World Surabaya', cluster: 'Surabaya', type: 'Fisik', status: 'ACTIVE' },
  'Pakuwon Mall Surabaya': { name: 'Pakuwon Mall Surabaya', cluster: 'Surabaya', type: 'Fisik', status: 'ACTIVE' },
  'Paskal Hyper Square Bandung': { name: 'Paskal Hyper Square Bandung', cluster: 'Bandung', type: 'Fisik', status: 'ACTIVE' },
  'Deli Park Medan': { name: 'Deli Park Medan', cluster: 'Medan', type: 'Fisik', status: 'ACTIVE' },
  'Sun Plaza Medan': { name: 'Sun Plaza Medan', cluster: 'Medan', type: 'Fisik', status: 'ACTIVE' },
  'Gaia Pontianak': { name: 'Gaia Pontianak', cluster: 'Pontianak', type: 'Fisik', status: 'ACTIVE' },
  Marketplace: { name: 'Marketplace', cluster: 'Online Hub', type: 'Online', status: 'ACTIVE' },
  Shopee: { name: 'Shopee', cluster: 'Online MP', type: 'Online', status: 'CLOSED' },
  'Shopee - Deli Park Medan': { name: 'Shopee - Deli Park Medan', cluster: 'Online MP', type: 'Online', status: 'CLOSED' },
  'Shopee - Ciputra World Surabaya': { name: 'Shopee - Ciputra World Surabaya', cluster: 'Online MP', type: 'Online', status: 'CLOSED' },
  TikTok: { name: 'TikTok', cluster: 'Online Live', type: 'Online', status: 'CLOSED' },
  Tokopedia: { name: 'Tokopedia', cluster: 'Online MP', type: 'Online', status: 'CLOSED' },
  Lazada: { name: 'Lazada', cluster: 'Online MP', type: 'Online', status: 'CLOSED' },
  ChicShopee: { name: 'ChicShopee', cluster: 'Online MP', type: 'Online', status: 'CLOSED' },
  Website: { name: 'Website', cluster: 'Online Web', type: 'Online', status: 'ACTIVE' },
  Woocommerce: { name: 'Woocommerce', cluster: 'Online Web', type: 'Online', status: 'CLOSED' },
  'Gudang Logistik': { name: 'Gudang Logistik', cluster: 'Warehouse Pusat', type: 'Gudang', status: 'CLOSED' },
  'Gudang Retur': { name: 'Gudang Retur', cluster: 'Warehouse Retur', type: 'Gudang', status: 'CLOSED' },
  'Gudang QC': { name: 'Gudang QC', cluster: 'Warehouse QC', type: 'Gudang', status: 'CLOSED' },
  'Gudang Permak': { name: 'Gudang Permak', cluster: 'Warehouse Permak', type: 'Gudang', status: 'CLOSED' },
  'Gudang Awal': { name: 'Gudang Awal', cluster: 'Warehouse Awal', type: 'Gudang', status: 'CLOSED' },
  Warehouse: { name: 'Warehouse', cluster: 'Warehouse', type: 'Gudang', status: 'ACTIVE' },
  KYTE: { name: 'KYTE', cluster: 'Operasional', type: 'Gudang', status: 'CLOSED' },
  'Buying Staff': { name: 'Buying Staff', cluster: 'Internal', type: 'Gudang', status: 'CLOSED' },
  Endorsement: { name: 'Endorsement', cluster: 'Marketing', type: 'Gudang', status: 'CLOSED' },
  'Sample Live': { name: 'Sample Live', cluster: 'Marketing', type: 'Gudang', status: 'CLOSED' },
  'Sample Studio': { name: 'Sample Studio', cluster: 'Marketing', type: 'Gudang', status: 'CLOSED' },
  'Diskon Defect': { name: 'Diskon Defect', cluster: 'Clearance', type: 'Gudang', status: 'CLOSED' },
  'Loss/Damage': { name: 'Loss/Damage', cluster: 'Adjustment', type: 'Gudang', status: 'CLOSED' },
};

export const CLUSTERS: Record<string, string> = Object.fromEntries(
  Object.entries(STORE_METADATA).map(([k, v]) => [k, v.cluster])
);
export const RETAIL_OUTLETS = Object.keys(STORE_METADATA).filter((k) => STORE_METADATA[k].type === 'Fisik');
export const ONLINE_CHANNELS = Object.keys(STORE_METADATA).filter((k) => STORE_METADATA[k].type === 'Online');
export const MACRO_CATS = ['TOP', 'BOTTOM', 'DRESS', 'ONE SET', 'OUTER', 'SALE', 'BELT'];
export const COLOR_KEYS = [...Object.keys(COLOR_GROUPS), 'One Colour / Solid'];

export const DEFAULT_PAPERBAG_LEAD_TIMES: Record<string, number> = {
  Jabodetabek: 2,
  Bandung: 2,
  Surabaya: 5,
  Medan: 7,
  Pontianak: 10,
};

// =============================================================================
// COMPACT SOURCE PACK TYPES (99%+ SMALLER THAN RAW CSV)
// =============================================================================

// [dateYYYYMMDD, outlet, sku, qty, amt, macroCategory, colorGroup]
export type CompactOutboundDailyTuple = [string, string, string, number, number, string, string];

export interface CompactOutboundPack {
  periodKey: string; // YYYY-MM
  year: number;
  daily: CompactOutboundDailyTuple[];
  monthlyTotals: Record<string, { qty: number; amt: number }>;
  outletTotals: Record<string, { qty: number; amt: number }>;
  paperbagTx: Record<string, { txCount: number; salesQty: number }>;
  activeDays: number;
}

// [eventDateYYYYMMDD, src, dest, sku, qty, logType, status, effectiveInboundDateYYYYMMDD]
export type CompactTransferEventTuple = [string, string, string, string, number, string, string, string];

export interface CompactTransferPack {
  periodKey: string; // YYYY-MM
  year: number;
  events: CompactTransferEventTuple[];
}

export interface CompactInventoryItem {
  product: string;
  category: string;
  macroCategory: string;
  colorGroup: string;
  variant: string;
  price: number;
  stocks: Record<string, number>;
  totalStock: number;
}

export interface CompactInventoryPack {
  updatedAt: string;
  items: Record<string, CompactInventoryItem>;
  paperbagStock: {
    kecil: Record<string, number>;
    besar: Record<string, number>;
    total: Record<string, number>;
  };
}

// =============================================================================
// SNAPSHOT DATA TYPES (MATCHES TOOLS SCHEMA)
// =============================================================================

export interface BalancingRecommendation {
  sku: string;
  product_name: string;
  variant: string;
  category: string;
  macro_category: string;
  color_group: string;
  price: number;
  donor_outlet: string;
  donor_cluster: string;
  donor_days_on_shelf: number;
  donor_inbound_date: string;
  donor_inbound_iso?: string;
  receiver_outlet: string;
  receiver_cluster: string;
  receiver_days_on_shelf?: number;
  receiver_inbound_iso?: string;
  quantity: number;
  priority: string;
  reason: string;
  route_type?: string;
  basis?: any;
}

export interface ActiveCatalogEntry {
  sku: string;
  product_name: string;
  variant: string;
  category: string;
  macro_category: string;
  color_group: string;
  price: number;
  stocks: Record<string, number>;
  sales_2026: Record<string, number>;
  sales_tw: Record<string, number>;
  sales_lw: Record<string, number>;
  sales_l30: Record<string, number>;
  sales_l60: Record<string, number>;
  sales_mtd: Record<string, number>;
  sales_ytd: Record<string, number>;
  tot_stock: number;
  tot_sales: number;
  tot_sales_tw: number;
  tot_sales_lw: number;
  tot_sales_l30: number;
  tot_sales_l60: number;
  tot_sales_mtd: number;
  tot_sales_ytd: number;
  total_stock: number;
  total_sales: number;
}

export type BalancingSkuHistoryMap = Record<string, { t: any[][]; s: any[][] }>;

export interface BalancingCoreSnapshot {
  metadata: {
    generated_at: string;
    reference_date: string;
    total_sales_2025: { qty: number; amount: number };
    total_sales_2026: { qty: number; amount: number };
    balancing_summary: {
      interstore_lines: number;
      interstore_qty: number;
      interstore_value: number;
      pull_lines: number;
      pull_qty: number;
      pull_value: number;
      replenish_mp_lines: number;
      replenish_mp_qty: number;
      replenish_mp_value: number;
    };
  };
  cluster_summary: Record<string, number>;
  monthly_trend: Array<{
    month: string;
    month_name: string;
    qty_2025: number;
    amt_2025: number;
    qty_2026: number;
    amt_2026: number;
  }>;
  color_groups_reference: Record<string, string[]>;
  interstore_recommendations: BalancingRecommendation[];
  pull_recommendations: BalancingRecommendation[];
  paperbag_analysis: {
    gudang_ready_stock: { kecil: number; besar: number; total: number };
    gudang_production_alert: any;
    critical_stores_count: number;
    total_allocation_needed: number;
    total_allocation_kecil: number;
    total_allocation_besar: number;
    outlet_analysis: any[];
  };
  category_mapping: any[];
  color_mapping: any[];
  store_mappings: Record<string, any>;
  store_metadata: Record<string, StoreMetaEntry>;
  outlet_performance: any[];
  composition_date_meta: {
    reference_date: string;
    reference_date_str: string;
    this_week_range: string;
    last_week_range: string;
    mtd_range: string;
    ytd_range: string;
  };
  store_inventory_composition: Record<string, any>;
  last_updated: string;
  closed_stores: string[];
  store_config: Record<string, AnalyticsStoreConfigEntry>;
  online_channels: string[];
}

export interface BalancingHeavySnapshot {
  replenish_mp_recommendations: BalancingRecommendation[];
  active_catalog: ActiveCatalogEntry[];
}

export type BalancingFullData = BalancingCoreSnapshot &
  BalancingHeavySnapshot & {
    sku_history: BalancingSkuHistoryMap;
  };

// =============================================================================
// CLASSIFICATION & CSV PARSING HELPERS
// =============================================================================

export function getColorGroup(
  prodName: string,
  variantName: string,
  skuStr = '',
  catStr = ''
): string {
  const text = `${prodName} ${variantName} ${catStr}`.toLowerCase();
  for (const [grp, keywords] of Object.entries(COLOR_GROUPS)) {
    for (const kw of keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'i');
      if (regex.test(text)) {
        return grp;
      }
    }
  }
  const s = skuStr.trim().toUpperCase();
  const tail = s.slice(-5);
  for (const [code, grp] of Object.entries(SKU_COLOR_MAP)) {
    if (tail.includes(code)) {
      return grp;
    }
  }
  return 'One Colour / Solid';
}

export function getMacroCategory(catStr: string, prodStr: string): string {
  const c = String(catStr || '').toUpperCase();
  const p = String(prodStr || '').toUpperCase();
  if (p.includes('BELT') || c.includes('BELT')) return 'BELT';
  if (c.startsWith('SALE')) return 'SALE';
  if (c.includes('ONE SET') || c.includes('SET') || c.includes('ROMPER') || c.includes('JUMPSUIT')) return 'ONE SET';
  if (c.includes('DRESS')) return 'DRESS';
  if (c.includes('TOP') || c.includes('BLOUSE') || c.includes('SHIRT') || c.includes('KNIT') || c.includes('INNERWEAR')) {
    return 'TOP';
  }
  if (c.includes('BOTTOM') || c.includes('PANTS') || c.includes('SKIRT') || c.includes('SHORT') || c.includes('CULOTTE') || c.includes('SKORT')) {
    return 'BOTTOM';
  }
  if (c.includes('OUTER') || c.includes('BLAZER') || c.includes('CARDIGAN') || c.includes('JACKET') || c.includes('VEST')) {
    return 'OUTER';
  }
  return 'LAINNYA';
}

export function isSellingProduct(
  catStr: string,
  prodStr: string,
  skuStr: string
): { isSelling: boolean; macroCategory: string } {
  const c = String(catStr || '').toUpperCase().trim();
  const p = String(prodStr || '').toUpperCase().trim();
  const s = String(skuStr || '').toUpperCase().trim();

  if (p.includes('BELT') || c.includes('BELT')) {
    return { isSelling: true, macroCategory: 'BELT' };
  }
  if (c.startsWith('NON CLOTHING') || c.startsWith('NON-CLOTHING')) {
    return { isSelling: false, macroCategory: 'Non-Jualan' };
  }

  const nonMerch = [
    'VIP CARD', 'VIPCARD', 'ANGPAO', 'GREETING CARD', 'PAPERBAG', 'PAPER BAG',
    'HANGER', 'PLASTIK', 'POLYMAILER', 'BUBBLE', 'SERAGAM', 'UNIFORM', 'SHIPPING',
    'BOX PACKAGING', 'LAKBAN', 'PITA', 'TAG',
  ];
  for (const kw of nonMerch) {
    if (p.includes(kw) || s.includes(kw) || c.includes(kw)) {
      return { isSelling: false, macroCategory: 'Non-Jualan' };
    }
  }

  if (c.startsWith('CLOTHING') || c.startsWith('SALE')) {
    return { isSelling: true, macroCategory: getMacroCategory(catStr, prodStr) };
  }
  return { isSelling: false, macroCategory: 'Non-Jualan' };
}

/**
 * Quote-aware RFC-4180 CSV parser (fast single-pass over large DealPOS exports).
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function detectDealposCsvKind(
  fileName: string,
  headerRow: string[]
): 'inventory' | 'outbound' | 'transfer' | 'unknown' {
  const fn = String(fileName || '').toLowerCase();
  const hdrLower = headerRow.map((h) => String(h || '').trim().toLowerCase());
  if (hdrLower.includes('product') && hdrLower.some((h) => h.startsWith('inventory_'))) {
    return 'inventory';
  }
  if (fn.includes('inventory') || (hdrLower.includes('code') && hdrLower.includes('unitprice'))) {
    return 'inventory';
  }
  if (
    fn.includes('transfer') ||
    (hdrLower.length >= 16 && (hdrLower[0].includes('source') || hdrLower[1].includes('dest') || hdrLower[2].includes('transfer')))
  ) {
    return 'transfer';
  }
  if (
    fn.includes('outgoing') ||
    fn.includes('outbound') ||
    (hdrLower.length >= 11 && (hdrLower.includes('outlet') || hdrLower.includes('qty') || hdrLower.includes('invoice')))
  ) {
    return 'outbound';
  }
  return 'unknown';
}

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate.slice(0, 10);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return dt.toISOString().slice(0, 10);
}

function diffDaysIso(laterIso: string, earlierIso: string): number {
  const d1 = Date.parse(laterIso.slice(0, 10) + 'T00:00:00Z');
  const d2 = Date.parse(earlierIso.slice(0, 10) + 'T00:00:00Z');
  if (isNaN(d1) || isNaN(d2)) return 0;
  return Math.round((d1 - d2) / 86400000);
}

function formatDateDisplayShort(isoDate: string): string {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
  return `${String(parts[2]).padStart(2, '0')} ${MONTHS[parts[1] - 1] || 'Jan'} ${parts[0]}`;
}

function formatDayMonthShort(isoDate: string): string {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
  return `${String(parts[2]).padStart(2, '0')} ${MONTHS[parts[1] - 1] || 'Jan'}`;
}

/**
 * Aggregates raw DealPOS Outbound CSV text into monthly compact packs (zero data loss for analytics).
 */
export function aggregateOutboundCsv(rawCsvText: string): Map<string, CompactOutboundPack> {
  const rows = parseCsvRows(rawCsvText);
  const packs = new Map<string, CompactOutboundPack>();
  const seenKeys = new Set<string>();

  const dailyBuckets = new Map<string, Map<string, [string, string, string, number, number, string, string]>>();
  const pbInvoicesByPeriodOutlet = new Map<string, Map<string, Set<string>>>();
  const pbUsageByPeriodOutlet = new Map<string, Map<string, { txCount: number; salesQty: number }>>();
  const daysByPeriod = new Map<string, Set<string>>();

  const ensurePack = (periodKey: string): CompactOutboundPack => {
    let p = packs.get(periodKey);
    if (!p) {
      const year = Number(periodKey.slice(0, 4)) || new Date().getFullYear();
      p = {
        periodKey,
        year,
        daily: [],
        monthlyTotals: {},
        outletTotals: {},
        paperbagTx: {},
        activeDays: 0,
      };
      packs.set(periodKey, p);
      dailyBuckets.set(periodKey, new Map());
      pbInvoicesByPeriodOutlet.set(periodKey, new Map());
      pbUsageByPeriodOutlet.set(periodKey, new Map());
      daysByPeriod.set(periodKey, new Set());
    }
    return p;
  };

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length <= 10) continue;
    const out = (r[0] || '').trim();
    const invNo = (r[1] || '').trim();
    const dtStr = (r[2] || '').trim();
    const cat = (r[5] || '').trim();
    const prod = (r[6] || '').trim();
    const sku = (r[7] || '').trim();
    const qty = parseFloat((r[8] || '').trim()) || 0;
    const amt = parseFloat((r[10] || '').trim()) || 0;

    const dateIso = dtStr.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;

    const dedupKey = `${invNo}|${sku}|${out}|${dateIso}|${qty}`;
    if (invNo && seenKeys.has(dedupKey)) continue;
    if (invNo) seenKeys.add(dedupKey);

    const periodKey = dateIso.slice(0, 7);
    const monthStr = dateIso.slice(5, 7);
    const pack = ensurePack(periodKey);
    daysByPeriod.get(periodKey)!.add(dateIso);

    const pbUsageMap = pbUsageByPeriodOutlet.get(periodKey)!;
    const prevPb = pbUsageMap.get(out) || { txCount: 0, salesQty: 0 };
    prevPb.txCount += 1;
    prevPb.salesQty += qty;
    pbUsageMap.set(out, prevPb);

    if (invNo) {
      const pbInvMap = pbInvoicesByPeriodOutlet.get(periodKey)!;
      let invSet = pbInvMap.get(out);
      if (!invSet) {
        invSet = new Set();
        pbInvMap.set(out, invSet);
      }
      invSet.add(invNo);
    }

    const { isSelling, macroCategory } = isSellingProduct(cat, prod, sku);
    if (!isSelling) continue;

    const colorGroup = getColorGroup(prod, '', sku, cat);
    const mt = pack.monthlyTotals[monthStr] || { qty: 0, amt: 0 };
    mt.qty += qty;
    mt.amt += amt;
    pack.monthlyTotals[monthStr] = mt;

    const ot = pack.outletTotals[out] || { qty: 0, amt: 0 };
    ot.qty += qty;
    ot.amt += amt;
    pack.outletTotals[out] = ot;

    const dMap = dailyBuckets.get(periodKey)!;
    const dailyKey = `${dateIso}|${out}|${sku}`;
    const existing = dMap.get(dailyKey);
    if (existing) {
      existing[3] += qty;
      existing[4] += amt;
    } else {
      dMap.set(dailyKey, [dateIso, out, sku, qty, amt, macroCategory, colorGroup]);
    }
  }

  for (const [periodKey, pack] of packs.entries()) {
    pack.daily = Array.from(dailyBuckets.get(periodKey)!.values());
    pack.activeDays = daysByPeriod.get(periodKey)?.size || 0;
    const pbUsage = pbUsageByPeriodOutlet.get(periodKey)!;
    const pbInv = pbInvoicesByPeriodOutlet.get(periodKey)!;
    for (const [out, usage] of pbUsage.entries()) {
      const invCount = pbInv.get(out)?.size || 0;
      pack.paperbagTx[out] = {
        txCount: invCount > 0 ? invCount : usage.txCount,
        salesQty: usage.salesQty,
      };
    }
  }

  return packs;
}

/**
 * Aggregates raw DealPOS Transfer Order CSV into deduplicated monthly compact transfer packs.
 */
export function aggregateTransferCsv(rawCsvText: string): Map<string, CompactTransferPack> {
  const rows = parseCsvRows(rawCsvText);
  const packs = new Map<string, CompactTransferPack>();
  const seenTransfers = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 17) continue;
    const src = (r[0] || '').trim();
    const dest = (r[1] || '').trim();
    const trNum = (r[2] || '').trim();
    const logType = (r[4] || '').trim();
    const sku = (r[9] || '').trim();
    const qty = parseFloat((r[11] || '').trim()) || 0;
    const dispDateStr = (r[15] || '').trim() || (r[5] || '').trim();
    const recDateStr = (r[16] || '').trim();

    if (!sku || !dest || (!recDateStr && !dispDateStr)) continue;

    const uniqueKey = `${trNum}|${sku}|${src}|${dest}|${qty}|${dispDateStr}|${recDateStr}`;
    if (trNum && seenTransfers.has(uniqueKey)) continue;
    if (trNum) seenTransfers.add(uniqueKey);

    let eventDate = '';
    let effectiveDate = '';
    let status = 'Received';
    if (recDateStr && /^\d{4}-\d{2}-\d{2}/.test(recDateStr)) {
      eventDate = recDateStr.slice(0, 10);
      effectiveDate = eventDate;
      status = 'Received';
    } else if (dispDateStr && /^\d{4}-\d{2}-\d{2}/.test(dispDateStr)) {
      eventDate = dispDateStr.slice(0, 10);
      const destCluster = CLUSTERS[dest] || 'Jabodetabek';
      const lead = destCluster === 'Pontianak' || destCluster === 'Medan' ? 14 : destCluster === 'Bandung' || destCluster === 'Surabaya' ? 4 : 2;
      effectiveDate = addDaysIso(eventDate, lead);
      status = `Dispatched (Estimasi Tiba: ${formatDayMonthShort(effectiveDate)})`;
    } else {
      continue;
    }

    const periodKey = eventDate.slice(0, 7);
    let pack = packs.get(periodKey);
    if (!pack) {
      pack = {
        periodKey,
        year: Number(periodKey.slice(0, 4)) || new Date().getFullYear(),
        events: [],
      };
      packs.set(periodKey, pack);
    }
    pack.events.push([eventDate, src, dest, sku, qty, logType, status, effectiveDate]);
  }

  return packs;
}

/**
 * Merges DealPOS Inventory CSV(s) (Page 1 & Page 2) into a compact snapshot pack.
 */
export function parseInventoryCsvs(csvTexts: string[]): CompactInventoryPack {
  const items: Record<string, CompactInventoryItem> = {};
  const kecil: Record<string, number> = {};
  const besar: Record<string, number> = {};
  const totalPb: Record<string, number> = {};

  for (const text of csvTexts) {
    const rows = parseCsvRows(text);
    if (rows.length < 2) continue;
    const hdr = rows[0].map((h) => h.trim());
    const prodIdx = hdr.indexOf('Product');
    const catIdx = hdr.indexOf('Category');
    const skuIdx = hdr.indexOf('Code');
    const varIdx = hdr.indexOf('Variant');
    const priceIdx = hdr.indexOf('UnitPrice');
    if (prodIdx < 0 || catIdx < 0 || skuIdx < 0 || varIdx < 0 || priceIdx < 0) continue;

    const invCols: Array<{ idx: number; outlet: string }> = [];
    hdr.forEach((h, idx) => {
      if (h.startsWith('Inventory_')) {
        invCols.push({ idx, outlet: h.slice('Inventory_'.length) });
      }
    });

    const maxIdx = Math.max(prodIdx, catIdx, skuIdx, varIdx, priceIdx);

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length <= maxIdx) continue;
      const product = (r[prodIdx] || '').trim();
      const cat = (r[catIdx] || '').trim();
      const sku = (r[skuIdx] || '').trim();
      const variant = (r[varIdx] || '').trim();
      const price = parseFloat((r[priceIdx] || '').trim()) || 0;
      if (!sku) continue;

      const pLow = product.toLowerCase();
      const sLow = sku.toLowerCase();
      if (pLow.includes('paperbag') || pLow.includes('paper bag') || sLow.includes('bagkecil') || sLow.includes('bagbesar')) {
        const isKecil = pLow.includes('kecil') || sLow.includes('kecil');
        const isBesar = pLow.includes('besar') || sLow.includes('besar');
        for (const { idx, outlet } of invCols) {
          const val = parseFloat((r[idx] || '').trim()) || 0;
          if (val !== 0) {
            if (isKecil) kecil[outlet] = (kecil[outlet] || 0) + val;
            else if (isBesar) besar[outlet] = (besar[outlet] || 0) + val;
            totalPb[outlet] = (totalPb[outlet] || 0) + val;
          }
        }
      }

      const { isSelling, macroCategory } = isSellingProduct(cat, product, sku);
      if (!isSelling) continue;

      const colorGroup = getColorGroup(product, variant, sku, cat);
      const stks: Record<string, number> = {};
      let totStk = 0;
      for (const { idx, outlet } of invCols) {
        const val = parseFloat((r[idx] || '').trim()) || 0;
        if (val !== 0) {
          stks[outlet] = val;
          totStk += val;
        }
      }

      if (items[sku]) {
        for (const [o, q] of Object.entries(stks)) {
          items[sku].stocks[o] = (items[sku].stocks[o] || 0) + q;
        }
        items[sku].totalStock += totStk;
      } else {
        items[sku] = {
          product,
          category: cat,
          macroCategory,
          colorGroup,
          variant,
          price,
          stocks: stks,
          totalStock: totStk,
        };
      }
    }
  }

  return {
    updatedAt: new Date().toISOString(),
    items,
    paperbagStock: { kecil, besar, total: totalPb },
  };
}

// =============================================================================
// FULL 3-PASS BALANCING & ANALYTICS COMPUTATION ENGINE
// =============================================================================

export function computeBalancingAnalytics(params: {
  inventoryPack: CompactInventoryPack;
  outboundPacks: CompactOutboundPack[];
  transferPacks: CompactTransferPack[];
  storeConfig?: Record<string, AnalyticsStoreConfigEntry>;
  paperbagLeadTimes?: Record<string, number>;
}): BalancingFullData {
  const storeConfigMap = params.storeConfig && Object.keys(params.storeConfig).length > 0
    ? params.storeConfig
    : DEFAULT_ANALYTICS_STORE_CONFIG;
  const closedStores = new Set<string>(
    Object.entries(storeConfigMap)
      .filter(([, cfg]) => cfg?.status === 'CLOSED')
      .map(([name]) => name)
  );
  const leadTimes = { ...DEFAULT_PAPERBAG_LEAD_TIMES, ...(params.paperbagLeadTimes || {}) };

  const currentYear = Math.max(
    2026,
    ...params.outboundPacks.map((p) => p.year || 0),
    new Date().getFullYear()
  );
  const prevYear = currentYear - 1;

  // 1. Rebuild transfers map
  const lastInbound = new Map<string, string>();
  const skuTransferEvents = new Map<string, any[][]>();
  for (const tp of params.transferPacks) {
    if (tp.year !== currentYear) continue;
    for (const [evDate, src, dest, sku, qty, logType, status, effDate] of tp.events) {
      const k = `${sku}::${dest}`;
      const prev = lastInbound.get(k);
      if (!prev || effDate > prev) lastInbound.set(k, effDate);
      let list = skuTransferEvents.get(sku);
      if (!list) {
        list = [];
        skuTransferEvents.set(sku, list);
      }
      list.push([evDate, src, dest, qty, logType, status]);
    }
  }

  // 2. Aggregate Outbound metrics
  const skuSalesHistory = new Map<string, Map<string, Array<[string, number]>>>();
  const skuSalesByOutlet = new Map<string, Map<string, number>>();
  const skuLastSale = new Map<string, string>();
  const salesMonthlyPrev: Record<string, { qty: number; amt: number }> = {};
  const salesMonthlyCurr: Record<string, { qty: number; amt: number }> = {};
  const outletSales: Record<string, { qty_2025: number; amt_2025: number; qty_2026: number; amt_2026: number }> = {};
  const categorySalesCurr: Record<string, Record<string, number>> = {};
  const colorSalesCurr: Record<string, Record<string, number>> = {};
  const allCatSalesCurr: Record<string, number> = {};
  const allColorSalesCurr: Record<string, number> = {};
  const paperbagUsageCurr: Record<string, { tx_count: number; sales_qty: number }> = {};
  let totalPbDaysCurr = 0;

  let maxSalesDate = '';
  for (const op of params.outboundPacks) {
    if (op.year === prevYear) {
      for (const [m, tot] of Object.entries(op.monthlyTotals || {})) {
        const prev = salesMonthlyPrev[m] || { qty: 0, amt: 0 };
        prev.qty += tot.qty;
        prev.amt += tot.amt;
        salesMonthlyPrev[m] = prev;
      }
      for (const [out, tot] of Object.entries(op.outletTotals || {})) {
        const os = outletSales[out] || { qty_2025: 0, amt_2025: 0, qty_2026: 0, amt_2026: 0 };
        os.qty_2025 += tot.qty;
        os.amt_2025 += tot.amt;
        outletSales[out] = os;
      }
    } else if (op.year === currentYear) {
      totalPbDaysCurr += Math.max(op.activeDays || 0, 1);
      for (const [m, tot] of Object.entries(op.monthlyTotals || {})) {
        const prev = salesMonthlyCurr[m] || { qty: 0, amt: 0 };
        prev.qty += tot.qty;
        prev.amt += tot.amt;
        salesMonthlyCurr[m] = prev;
      }
      for (const [out, tot] of Object.entries(op.outletTotals || {})) {
        const os = outletSales[out] || { qty_2025: 0, amt_2025: 0, qty_2026: 0, amt_2026: 0 };
        os.qty_2026 += tot.qty;
        os.amt_2026 += tot.amt;
        outletSales[out] = os;
      }
      for (const [out, pb] of Object.entries(op.paperbagTx || {})) {
        const cur = paperbagUsageCurr[out] || { tx_count: 0, sales_qty: 0 };
        cur.tx_count += pb.txCount;
        cur.sales_qty += pb.salesQty;
        paperbagUsageCurr[out] = cur;
      }
      for (const [dt, out, sku, qty, _amt, macroCat, colorGrp] of op.daily) {
        if (!maxSalesDate || dt > maxSalesDate) maxSalesDate = dt;
        categorySalesCurr[out] = categorySalesCurr[out] || {};
        categorySalesCurr[out][macroCat] = (categorySalesCurr[out][macroCat] || 0) + qty;
        colorSalesCurr[out] = colorSalesCurr[out] || {};
        colorSalesCurr[out][colorGrp] = (colorSalesCurr[out][colorGrp] || 0) + qty;
        allCatSalesCurr[macroCat] = (allCatSalesCurr[macroCat] || 0) + qty;
        allColorSalesCurr[colorGrp] = (allColorSalesCurr[colorGrp] || 0) + qty;

        let byOut = skuSalesHistory.get(sku);
        if (!byOut) {
          byOut = new Map();
          skuSalesHistory.set(sku, byOut);
        }
        let recList = byOut.get(out);
        if (!recList) {
          recList = [];
          byOut.set(out, recList);
        }
        recList.push([dt, qty]);

        let byOutSum = skuSalesByOutlet.get(sku);
        if (!byOutSum) {
          byOutSum = new Map();
          skuSalesByOutlet.set(sku, byOutSum);
        }
        byOutSum.set(out, (byOutSum.get(out) || 0) + qty);

        const lastK = `${sku}::${out}`;
        const prevDt = skuLastSale.get(lastK);
        if (!prevDt || dt > prevDt) skuLastSale.set(lastK, dt);
      }
    }
  }

  const refDate = maxSalesDate || new Date().toISOString().slice(0, 10);
  const twStart = addDaysIso(refDate, -6);
  const lwStart = addDaysIso(refDate, -13);
  const lwEnd = addDaysIso(refDate, -7);
  const mtdStart = `${refDate.slice(0, 7)}-01`;
  const effectivePbDays = Math.max(totalPbDaysCurr, 30);

  // 3. Inventory aggregation
  const allCatStock: Record<string, number> = {};
  const allColorStock: Record<string, number> = {};
  const categoryStock: Record<string, Record<string, number>> = {};
  const colorStock: Record<string, Record<string, number>> = {};
  const productVariantsMap = new Map<string, string[]>();

  for (const [sku, item] of Object.entries(params.inventoryPack.items)) {
    const pv = productVariantsMap.get(item.product) || [];
    pv.push(sku);
    productVariantsMap.set(item.product, pv);

    for (const [out, val] of Object.entries(item.stocks)) {
      categoryStock[out] = categoryStock[out] || {};
      categoryStock[out][item.macroCategory] = (categoryStock[out][item.macroCategory] || 0) + val;
      colorStock[out] = colorStock[out] || {};
      colorStock[out][item.colorGroup] = (colorStock[out][item.colorGroup] || 0) + val;
      allCatStock[item.macroCategory] = (allCatStock[item.macroCategory] || 0) + val;
      allColorStock[item.colorGroup] = (allColorStock[item.colorGroup] || 0) + val;
    }
  }

  // 4. Build Active Catalog & Store Inventory Composition
  const activeCatalog: ActiveCatalogEntry[] = [];
  const storeCompositionAcc: Record<string, any> = {};

  const ensureCompStore = (out: string) => {
    if (!storeCompositionAcc[out]) {
      storeCompositionAcc[out] = {
        total_stock: 0,
        total_value: 0,
        total_sales_tw: 0,
        total_sales_lw: 0,
        total_sales_l30: 0,
        total_sales_l60: 0,
        total_sales_mtd: 0,
        total_sales_ytd: 0,
        categories: {},
        colors: {},
      };
    }
    return storeCompositionAcc[out];
  };

  for (const [sku, inv] of Object.entries(params.inventoryPack.items)) {
    const stks = inv.stocks;
    const totStk = inv.totalStock;
    const price = inv.price;
    const salesTw: Record<string, number> = {};
    const salesLw: Record<string, number> = {};
    const salesL30: Record<string, number> = {};
    const salesL60: Record<string, number> = {};
    const salesMtd: Record<string, number> = {};
    const salesYtd: Record<string, number> = {};

    const histOutlets = skuSalesHistory.get(sku);
    if (histOutlets) {
      for (const [out, recs] of histOutlets.entries()) {
        for (const [dt, q] of recs) {
          salesYtd[out] = (salesYtd[out] || 0) + q;
          if (dt >= twStart && dt <= refDate) salesTw[out] = (salesTw[out] || 0) + q;
          else if (dt >= lwStart && dt <= lwEnd) salesLw[out] = (salesLw[out] || 0) + q;
          const age = diffDaysIso(refDate, dt);
          if (age < 30) salesL30[out] = (salesL30[out] || 0) + q;
          if (age < 60) salesL60[out] = (salesL60[out] || 0) + q;
          if (dt >= mtdStart && dt <= refDate) salesMtd[out] = (salesMtd[out] || 0) + q;
        }
      }
    }

    const sumVals = (rec: Record<string, number>) => Object.values(rec).reduce((a, b) => a + b, 0);
    const totSls = sumVals(salesYtd);
    const totTw = sumVals(salesTw);
    const totLw = sumVals(salesLw);
    const totL30 = sumVals(salesL30);
    const totL60 = sumVals(salesL60);
    const totMtd = sumVals(salesMtd);

    const relevantOutlets = new Set([...Object.keys(stks), ...Object.keys(salesYtd)]);
    for (const out of relevantOutlets) {
      const outStk = stks[out] || 0;
      const outVal = outStk * price;
      const outTw = salesTw[out] || 0;
      const outLw = salesLw[out] || 0;
      const outL30 = salesL30[out] || 0;
      const outL60 = salesL60[out] || 0;
      const outMtd = salesMtd[out] || 0;
      const outYtd = salesYtd[out] || 0;

      const sEnt = ensureCompStore(out);
      sEnt.total_stock += outStk;
      sEnt.total_value += outVal;
      sEnt.total_sales_tw += outTw;
      sEnt.total_sales_lw += outLw;
      sEnt.total_sales_l30 += outL30;
      sEnt.total_sales_l60 += outL60;
      sEnt.total_sales_mtd += outMtd;
      sEnt.total_sales_ytd += outYtd;

      if (!sEnt.categories[inv.macroCategory]) {
        sEnt.categories[inv.macroCategory] = {
          stock: 0, value: 0, sales_tw: 0, sales_lw: 0, sales_l30: 0, sales_l60: 0, sales_mtd: 0, sales_ytd: 0, colors: {},
        };
      }
      const cEnt = sEnt.categories[inv.macroCategory];
      cEnt.stock += outStk; cEnt.value += outVal; cEnt.sales_tw += outTw; cEnt.sales_lw += outLw;
      cEnt.sales_l30 += outL30; cEnt.sales_l60 += outL60; cEnt.sales_mtd += outMtd; cEnt.sales_ytd += outYtd;

      if (!cEnt.colors[inv.colorGroup]) {
        cEnt.colors[inv.colorGroup] = { stock: 0, value: 0, sales_tw: 0, sales_lw: 0, sales_l30: 0, sales_l60: 0, sales_mtd: 0, sales_ytd: 0 };
      }
      const colInC = cEnt.colors[inv.colorGroup];
      colInC.stock += outStk; colInC.value += outVal; colInC.sales_tw += outTw; colInC.sales_lw += outLw;
      colInC.sales_l30 += outL30; colInC.sales_l60 += outL60; colInC.sales_mtd += outMtd; colInC.sales_ytd += outYtd;

      if (!sEnt.colors[inv.colorGroup]) {
        sEnt.colors[inv.colorGroup] = {
          stock: 0, value: 0, sales_tw: 0, sales_lw: 0, sales_l30: 0, sales_l60: 0, sales_mtd: 0, sales_ytd: 0, categories: {},
        };
      }
      const colEnt = sEnt.colors[inv.colorGroup];
      colEnt.stock += outStk; colEnt.value += outVal; colEnt.sales_tw += outTw; colEnt.sales_lw += outLw;
      colEnt.sales_l30 += outL30; colEnt.sales_l60 += outL60; colEnt.sales_mtd += outMtd; colEnt.sales_ytd += outYtd;

      if (!colEnt.categories[inv.macroCategory]) {
        colEnt.categories[inv.macroCategory] = { stock: 0, value: 0, sales_tw: 0, sales_lw: 0, sales_ytd: 0 };
      }
      const cInCol = colEnt.categories[inv.macroCategory];
      cInCol.stock += outStk; cInCol.value += outVal; cInCol.sales_tw += outTw; cInCol.sales_lw += outLw; cInCol.sales_ytd += outYtd;
    }

    if (totStk > 0 || totSls > 0) {
      activeCatalog.push({
        sku,
        product_name: inv.product,
        variant: inv.variant,
        category: inv.category,
        macro_category: inv.macroCategory,
        color_group: inv.colorGroup,
        price,
        stocks: stks,
        sales_2026: salesYtd,
        sales_tw: salesTw,
        sales_lw: salesLw,
        sales_l30: salesL30,
        sales_l60: salesL60,
        sales_mtd: salesMtd,
        sales_ytd: salesYtd,
        tot_stock: totStk,
        tot_sales: totSls,
        tot_sales_tw: totTw,
        tot_sales_lw: totLw,
        tot_sales_l30: totL30,
        tot_sales_l60: totL60,
        tot_sales_mtd: totMtd,
        tot_sales_ytd: totSls,
        total_stock: totStk,
        total_sales: totSls,
      });
    }
  }

  const serializableComposition: Record<string, any> = {};
  for (const [sname, sdata] of Object.entries(storeCompositionAcc)) {
    const totStk = sdata.total_stock;
    const categoriesDict: Record<string, any> = {};
    for (const [cname, cdata] of Object.entries<any>(sdata.categories)) {
      const cShare = totStk > 0 ? Math.round((cdata.stock / totStk) * 1000) / 10 : 0;
      const cWow = cdata.sales_lw > 0 ? Math.round(((cdata.sales_tw - cdata.sales_lw) / cdata.sales_lw) * 1000) / 10 : cdata.sales_tw > 0 ? 100 : 0;
      const cWos = cdata.sales_tw > 0 ? Math.round((cdata.stock / cdata.sales_tw) * 10) / 10 : cdata.sales_lw > 0 ? Math.round((cdata.stock / cdata.sales_lw) * 10) / 10 : 99;
      const colorsDict: Record<string, any> = {};
      for (const [colName, colData] of Object.entries<any>(cdata.colors)) {
        const colShare = cdata.stock > 0 ? Math.round((colData.stock / cdata.stock) * 1000) / 10 : 0;
        const colWow = colData.sales_lw > 0 ? Math.round(((colData.sales_tw - colData.sales_lw) / colData.sales_lw) * 1000) / 10 : colData.sales_tw > 0 ? 100 : 0;
        colorsDict[colName] = { name: colName, ...colData, share_pct: colShare, wow_growth_pct: colWow };
      }
      categoriesDict[cname] = {
        name: cname,
        stock: cdata.stock,
        value: cdata.value,
        share_pct: cShare,
        sales_tw: cdata.sales_tw,
        sales_lw: cdata.sales_lw,
        sales_l30: cdata.sales_l30,
        sales_l60: cdata.sales_l60,
        sales_mtd: cdata.sales_mtd,
        sales_ytd: cdata.sales_ytd,
        wow_growth_pct: cWow,
        weeks_of_supply: cWos,
        colors: colorsDict,
      };
    }

    const colorsSummary: Record<string, any> = {};
    for (const [colName, colData] of Object.entries<any>(sdata.colors)) {
      const colShare = totStk > 0 ? Math.round((colData.stock / totStk) * 1000) / 10 : 0;
      const colWow = colData.sales_lw > 0 ? Math.round(((colData.sales_tw - colData.sales_lw) / colData.sales_lw) * 1000) / 10 : colData.sales_tw > 0 ? 100 : 0;
      const colWos = colData.sales_tw > 0 ? Math.round((colData.stock / colData.sales_tw) * 10) / 10 : colData.sales_lw > 0 ? Math.round((colData.stock / colData.sales_lw) * 10) / 10 : 99;
      const colCats: Record<string, any> = {};
      for (const [cname, cdata] of Object.entries<any>(colData.categories)) {
        const catShare = colData.stock > 0 ? Math.round((cdata.stock / colData.stock) * 1000) / 10 : 0;
        colCats[cname] = { name: cname, ...cdata, share_pct: catShare };
      }
      colorsSummary[colName] = {
        name: colName,
        stock: colData.stock,
        value: colData.value,
        share_pct: colShare,
        sales_tw: colData.sales_tw,
        sales_lw: colData.sales_lw,
        sales_l30: colData.sales_l30,
        sales_l60: colData.sales_l60,
        sales_mtd: colData.sales_mtd,
        sales_ytd: colData.sales_ytd,
        wow_growth_pct: colWow,
        weeks_of_supply: colWos,
        categories: colCats,
      };
    }

    const sWow = sdata.total_sales_lw > 0
      ? Math.round(((sdata.total_sales_tw - sdata.total_sales_lw) / sdata.total_sales_lw) * 1000) / 10
      : sdata.total_sales_tw > 0
        ? 100
        : 0;
    serializableComposition[sname] = {
      outlet: sname,
      cluster: CLUSTERS[sname] || 'Other',
      ...sdata,
      wow_growth_pct: sWow,
      categories: categoriesDict,
      colors: colorsSummary,
    };
  }

  // 5. Three-Pass Balancing & Pull Engine
  const TARGET_DAYS = 21;
  const rebalancingRecs: BalancingRecommendation[] = [];
  const pullRecs: BalancingRecommendation[] = [];
  const replenishMpRecs: BalancingRecommendation[] = [];
  const skuHealthStats: Record<string, { healthy: number; overstock: number; stockout: number; dead: number; fresh: number }> = {};
  for (const o of RETAIL_OUTLETS) {
    skuHealthStats[o] = { healthy: 0, overstock: 0, stockout: 0, dead: 0, fresh: 0 };
  }

  const buildOutletBasis = (sku: string, out: string, m: any) => {
    const recs = skuSalesHistory.get(sku)?.get(out) || [];
    const s60 = recs.reduce((sum, [dt, q]) => (diffDaysIso(refDate, dt) <= 60 ? sum + q : sum), 0);
    return {
      outlet: out,
      cluster: CLUSTERS[out] || 'Other',
      stock: m.stock_initial,
      sales_30: m.sales_recent,
      sales_60: s60,
      sales_total: skuSalesByOutlet.get(sku)?.get(out) || 0,
      daily_velocity: Math.round(m.daily_velocity * 1000) / 1000,
      doi: m.doi < 999 ? Math.round(m.doi * 10) / 10 : 999,
      target_stock: m.target_stock,
      net_need: m.target_stock - m.stock_initial,
      last_inbound: lastInbound.get(`${sku}::${out}`) || '',
      last_sale: skuLastSale.get(`${sku}::${out}`) || '',
      days_since_movement: m.days_since_movement,
    };
  };

  for (const [sku, invData] of Object.entries(params.inventoryPack.items)) {
    const { product: productName, category, stocks, variant, macroCategory: macroCat, colorGroup: colorGrp, price } = invData;
    const retailStocks: Record<string, number> = {};
    let totalRetailStock = 0;
    for (const out of RETAIL_OUTLETS) {
      const q = stocks[out] || 0;
      retailStocks[out] = q;
      totalRetailStock += q;
    }
    const onlineStock = (stocks['Marketplace'] || 0) + (stocks['Gudang Logistik'] || 0);
    const outSalesMap = skuSalesByOutlet.get(sku);
    let totalCompanySales = 0;
    if (outSalesMap) {
      for (const q of outSalesMap.values()) totalCompanySales += q;
    }
    if (totalRetailStock === 0 && onlineStock === 0 && totalCompanySales === 0) continue;

    const siblingSkus = productVariantsMap.get(productName) || [sku];
    const varUpper = variant.toUpperCase().trim();
    const isFreeSize = ['DEFAULT', 'ALL SIZE', 'ONE SIZE', 'FREE SIZE', ''].includes(varUpper);

    const onlineByChannel60: Record<string, number> = {};
    let onlineSales30 = 0;
    let onlineSalesRecent = 0;
    let onlineSalesTotal = 0;
    let onlineLastSale = '';
    for (const ch of ONLINE_CHANNELS) {
      const chRecs = skuSalesHistory.get(sku)?.get(ch) || [];
      let c60 = 0;
      for (const [dt, q] of chRecs) {
        const age = diffDaysIso(refDate, dt);
        if (age <= 60) c60 += q;
        if (age <= 30) onlineSales30 += q;
        onlineSalesTotal += q;
      }
      onlineSalesRecent += c60;
      if (c60 > 0) onlineByChannel60[ch] = c60;
      const ls = skuLastSale.get(`${sku}::${ch}`) || '';
      if (ls && (!onlineLastSale || ls > onlineLastSale)) onlineLastSale = ls;
    }
    const onlineDailyVelocity = onlineSalesRecent / 60;
    const targetOnline = onlineSalesRecent > 0 ? Math.max(5, Math.ceil(onlineDailyVelocity * 21)) : 0;
    let onlineDeficit = Math.max(0, targetOnline - onlineStock);
    const onlineBasis = {
      outlet: 'Online Hub',
      marketplace_stock: stocks['Marketplace'] || 0,
      gudang_stock: stocks['Gudang Logistik'] || 0,
      stock: onlineStock,
      sales_30: onlineSales30,
      sales_60: onlineSalesRecent,
      sales_total: onlineSalesTotal,
      daily_velocity: Math.round(onlineDailyVelocity * 1000) / 1000,
      doi: onlineDailyVelocity > 0 ? Math.round((onlineStock / onlineDailyVelocity) * 10) / 10 : 999,
      target_stock: targetOnline,
      net_need: onlineDeficit,
      last_inbound: lastInbound.get(`${sku}::Marketplace`) || '',
      last_sale: onlineLastSale,
      days_since_movement: null,
      by_channel: onlineByChannel60,
    };

    const outletMetrics: Record<string, any> = {};
    for (const out of RETAIL_OUTLETS) {
      const stk = retailStocks[out];
      const inDt = lastInbound.get(`${sku}::${out}`) || '';
      const saleDt = skuLastSale.get(`${sku}::${out}`) || '';
      const activeAnchor = inDt && saleDt ? (inDt > saleDt ? inDt : saleDt) : inDt || saleDt;
      const daysSince = activeAnchor ? Math.max(1, diffDaysIso(refDate, activeAnchor)) : 285;
      const inboundDateStr = inDt ? formatDateDisplayShort(inDt) : `Stok Awal ${currentYear}`;

      const recs = skuSalesHistory.get(sku)?.get(out) || [];
      const salesRecent = recs.reduce((s, [dt, q]) => (diffDaysIso(refDate, dt) <= 30 ? s + q : s), 0);
      const dailyVel = salesRecent / 30;

      let isBroken = false;
      if (!isFreeSize && stk === 1 && daysSince >= 30) {
        const siblingSum = siblingSkus.reduce(
          (acc, s) => (s === sku ? acc : acc + (params.inventoryPack.items[s]?.stocks[out] || 0)),
          0
        );
        if (siblingSum === 0) isBroken = true;
      }

      const doi = dailyVel > 0 ? stk / dailyVel : stk > 0 ? 999 : 0;
      let targetStock = Math.round(dailyVel * TARGET_DAYS);
      if (dailyVel > 0 && targetStock < 1) targetStock = 1;
      const netNeed = targetStock - stk;

      outletMetrics[out] = {
        stock: stk,
        stock_initial: stk,
        days_since_movement: daysSince,
        inbound_date_str: inboundDateStr,
        daily_velocity: dailyVel,
        sales_recent: salesRecent,
        doi,
        target_stock: targetStock,
        net_need: netNeed,
        is_broken: isBroken,
        cluster: CLUSTERS[out] || 'Other',
      };

      const stHealth = skuHealthStats[out];
      if (stk > 0 && daysSince <= 21) {
        stHealth.fresh += 1;
        stHealth.healthy += 1;
      } else if (stk === 0 && (dailyVel > 0.03 || totalCompanySales >= 5)) {
        stHealth.stockout += 1;
      } else if (stk > 0 && daysSince >= 60 && salesRecent === 0) {
        stHealth.dead += 1;
      } else if (doi > 60) {
        stHealth.overstock += 1;
      } else if (stk > 0) {
        stHealth.healthy += 1;
      }
    }

    const pullCountBefore = pullRecs.length;

    // PASS 1: Inter-Store
    const receivers = RETAIL_OUTLETS
      .filter((out) => outletMetrics[out].net_need > 0 && !closedStores.has(out))
      .map((out) => ({ out, need: outletMetrics[out].net_need }))
      .sort((a, b) => outletMetrics[b.out].daily_velocity - outletMetrics[a.out].daily_velocity || b.need - a.need);

    const donors: Array<{ out: string; surplus: number; doi: number }> = [];
    for (const out of RETAIL_OUTLETS) {
      const m = outletMetrics[out];
      if (m.days_since_movement <= 30) continue;
      if (closedStores.has(out)) {
        if (m.stock > 0) donors.push({ out, surplus: m.stock, doi: 9999 });
      } else {
        const surplus = m.stock - m.target_stock;
        if (surplus > 0 && m.stock > 2) {
          const safeSurplus = Math.min(surplus, m.stock - 2);
          if (safeSurplus > 0) donors.push({ out, surplus: safeSurplus, doi: m.doi });
        }
      }
    }
    donors.sort((a, b) => b.doi - a.doi);

    for (const recObj of receivers) {
      let needQty = recObj.need;
      if (needQty <= 0) continue;
      const recOut = recObj.out;
      const recCluster = CLUSTERS[recOut];
      const recMetrics = outletMetrics[recOut];

      for (const crossPass of [false, true]) {
        if (crossPass && (needQty <= 0 || recMetrics.sales_recent < 3)) break;
        for (const don of donors) {
          if (don.out === recOut || don.surplus <= 0) continue;
          const sameCluster = CLUSTERS[don.out] === recCluster;
          if (sameCluster === crossPass) continue;
          const donMetrics = outletMetrics[don.out];
          if (crossPass && donMetrics.days_since_movement < 60) continue;

          const transferQty = Math.min(needQty, don.surplus, 3);
          if (transferQty <= 0) continue;

          rebalancingRecs.push({
            sku,
            product_name: productName,
            variant,
            category,
            macro_category: macroCat,
            color_group: colorGrp,
            price,
            donor_outlet: don.out,
            donor_cluster: CLUSTERS[don.out],
            donor_days_on_shelf: donMetrics.days_since_movement,
            donor_inbound_date: donMetrics.inbound_date_str,
            donor_inbound_iso: lastInbound.get(`${sku}::${don.out}`) || '',
            basis: {
              kind: 'balancing',
              donor: buildOutletBasis(sku, don.out, donMetrics),
              receiver: buildOutletBasis(sku, recOut, recMetrics),
              target_days: TARGET_DAYS,
              donor_surplus: don.surplus,
              receiver_need: needQty,
            },
            receiver_outlet: recOut,
            receiver_cluster: recCluster,
            receiver_days_on_shelf: recMetrics.days_since_movement,
            quantity: transferQty,
            priority: sameCluster ? 'High (Intra-Cluster)' : 'High (Cross-Cluster, Potensi Jual Tinggi)',
            reason: sameCluster
              ? `Stok di ${recOut} menipis (+${needQty}, jual ${recMetrics.sales_recent} pcs/30 hr), sementara di ${don.out} surplus ${don.surplus} pcs (${donMetrics.days_since_movement} hr di rak).`
              : `${recOut} berpotensi jual tinggi (${recMetrics.sales_recent} pcs/30 hr, stok ${recMetrics.stock_initial} pcs, butuh +${needQty}). ${don.out} tidak bergerak ${donMetrics.days_since_movement} hr. Dikirim langsung ke outlet laku.`,
            route_type: sameCluster ? 'Inter-Store (Same Cluster)' : 'Inter-Store (Cross-Cluster)',
          });

          needQty -= transferQty;
          don.surplus -= transferQty;
          donMetrics.stock -= transferQty;
          recMetrics.stock += transferQty;
          recMetrics.net_need -= transferQty;
          if (needQty <= 0) break;
        }
      }
    }

    // PASS 2: Pull to Online Hub
    for (const out of RETAIL_OUTLETS) {
      const m = outletMetrics[out];
      const stk = m.stock;
      const outCluster = CLUSTERS[out] || 'Jabodetabek';
      if (stk <= 0 || m.days_since_movement <= 30) continue;

      let pullQty = 0;
      let pullReason = '';
      let priority = '';

      if (onlineDeficit > 0 && outCluster === 'Jabodetabek' && m.daily_velocity <= 0.05 && stk >= 4) {
        const canPull = Math.min(onlineDeficit, stk - 2);
        if (canPull > 0) {
          pullQty = canPull;
          onlineDeficit -= pullQty;
          m.stock -= pullQty;
          priority = onlineStock <= 2 && onlineSalesRecent >= 3 ? 'Urgent: Online High-Demand Restock' : 'Medium: Online Allocation';
          pullReason = `Alokasi online: penjualan online ${onlineSalesRecent} pcs/60 hari, stok online ${onlineStock} pcs (target ${targetOnline}). Tarik dari surplus ${out}.`;
        }
      } else if (m.is_broken && stk === 1 && m.days_since_movement >= 45 && outCluster === 'Jabodetabek') {
        pullQty = 1;
        m.stock = 0;
        priority = 'Medium: Broken Size Liquidation';
        pullReason = `Broken size (sisa 1 pcs varian ${variant} di ${out} selama ${m.days_since_movement} hari), gabungkan ke Marketplace.`;
      } else if (m.sales_recent === 0 && stk >= 2) {
        const minDeadDays = ['Pontianak', 'Medan', 'Surabaya', 'Bandung'].includes(outCluster) ? 90 : 60;
        if (m.days_since_movement >= minDeadDays) {
          pullQty = Math.min(stk, 3);
          m.stock -= pullQty;
          priority = 'Low: Dead Stock Centralization';
          pullReason = `Dead stock di ${out}: tidak ada penjualan selama ${m.days_since_movement} hari (min. ${minDeadDays} hr). Tarik ke online untuk live/clearance.`;
        }
      }

      if (closedStores.has(out) && m.stock > 0) {
        pullRecs.push({
          sku,
          product_name: productName,
          variant,
          category,
          macro_category: macroCat,
          color_group: colorGrp,
          price,
          donor_outlet: out,
          donor_cluster: outCluster,
          donor_days_on_shelf: m.days_since_movement,
          donor_inbound_date: m.inbound_date_str,
          donor_inbound_iso: lastInbound.get(`${sku}::${out}`) || '',
          basis: { kind: 'pull', donor: buildOutletBasis(sku, out, m), online: onlineBasis },
          receiver_outlet: 'Marketplace (Online Hub)',
          receiver_cluster: 'Online Hub',
          quantity: Math.round(m.stock),
          priority: '🚨 Toko Tutup: Pengosongan Stok',
          reason: `Outlet ${out} berstatus TUTUP. Tarik seluruh sisa stok (${Math.round(m.stock)} pcs) ke Marketplace.`,
        });
        m.stock = 0;
      }

      if (pullQty > 0) {
        pullRecs.push({
          sku,
          product_name: productName,
          variant,
          category,
          macro_category: macroCat,
          color_group: colorGrp,
          price,
          donor_outlet: out,
          donor_cluster: outCluster,
          donor_days_on_shelf: m.days_since_movement,
          donor_inbound_date: m.inbound_date_str,
          donor_inbound_iso: lastInbound.get(`${sku}::${out}`) || '',
          basis: { kind: 'pull', donor: buildOutletBasis(sku, out, m), online: onlineBasis },
          receiver_outlet: 'Marketplace (Online Hub)',
          receiver_cluster: 'Online Hub',
          quantity: pullQty,
          priority,
          reason: pullReason,
        });
      }
    }

    // PASS 3: Replenish from Marketplace to Stores (anti-roundtrip guard)
    const mpActualStock = stocks['Marketplace'] || 0;
    const mpSafety = Math.max(3, Math.ceil(onlineDailyVelocity * 14));
    let mpSurplus = pullRecs.length > pullCountBefore ? 0 : Math.max(0, mpActualStock - mpSafety);

    if (mpSurplus > 0) {
      const recCandidates = RETAIL_OUTLETS
        .filter((out) => !closedStores.has(out))
        .map((out) => {
          const m = outletMetrics[out];
          const storeSales = skuSalesByOutlet.get(sku)?.get(out) || 0;
          return {
            out,
            need: m.net_need,
            stk: m.stock,
            storeSales,
            isJabo: CLUSTERS[out] === 'Jabodetabek' ? 1 : 0,
          };
        })
        .filter((c) => c.need > 0 || (c.stk <= 1 && c.storeSales >= 1))
        .sort((a, b) => b.isJabo - a.isJabo || b.need - a.need || b.storeSales - a.storeSales);

      for (const c of recCandidates) {
        if (mpSurplus <= 0) break;
        const allocQty = Math.min(mpSurplus, Math.max(1, c.need), 2);
        if (allocQty <= 0) continue;
        const m = outletMetrics[c.out];
        replenishMpRecs.push({
          sku,
          product_name: productName,
          variant,
          category,
          macro_category: macroCat,
          color_group: colorGrp,
          price,
          donor_outlet: 'Marketplace',
          donor_cluster: 'Online Hub',
          donor_days_on_shelf: 14,
          donor_inbound_date: 'Stok Online Ready',
          receiver_inbound_iso: lastInbound.get(`${sku}::${c.out}`) || '',
          basis: {
            kind: 'replenish',
            online: onlineBasis,
            receiver: buildOutletBasis(sku, c.out, m),
            mp_stock: mpActualStock,
            mp_safety: mpSafety,
            receiver_need: c.need,
            receiver_sales_total: c.storeSales,
          },
          receiver_outlet: c.out,
          receiver_cluster: CLUSTERS[c.out] || 'Lainnya',
          receiver_days_on_shelf: m.days_since_movement,
          quantity: allocQty,
          priority: c.stk === 0 ? '🚨 High: Stockout Replenish' : 'Medium: Fast-Moving Restock',
          reason: `Marketplace surplus (${mpActualStock} pcs, aman sisa ${mpActualStock - allocQty} pcs). Toko ${c.out} stok ${c.stk} pcs (butuh +${c.need}) & sales ${c.storeSales} pcs.`,
          route_type: 'Replenish (Marketplace to Store)',
        });
        mpSurplus -= allocQty;
        m.net_need -= allocQty;
        m.stock += allocQty;
      }
    }
  }

  // 6. Store Matrix (Category & Color Ratios)
  const storeMappings: Record<string, any> = {};
  for (const st of Object.keys(STORE_METADATA).sort()) {
    const sCatStk = categoryStock[st] || {};
    const sColStk = colorStock[st] || {};
    const sCatSls = categorySalesCurr[st] || {};
    const sColSls = colorSalesCurr[st] || {};
    const totStk = Object.values(sCatStk).reduce((a, b) => a + b, 0);
    const totSls = Object.values(sCatSls).reduce((a, b) => a + b, 0);

    storeMappings[st] = {
      total_stock: totStk,
      total_sales: totSls,
      categories: MACRO_CATS.map((c) => {
        const stk = sCatStk[c] || 0;
        const sls = sCatSls[c] || 0;
        const stkPct = totStk ? (stk / totStk) * 100 : 0;
        const slsPct = totSls ? (sls / totSls) * 100 : 0;
        return {
          name: c,
          stock_qty: stk,
          stock_pct: Math.round(stkPct * 10) / 10,
          sales_qty: sls,
          sales_pct: Math.round(slsPct * 10) / 10,
          ratio: slsPct ? Math.round((stkPct / slsPct) * 100) / 100 : stkPct ? 2.0 : 1.0,
        };
      }),
      colors: COLOR_KEYS.map((col) => {
        const stk = sColStk[col] || 0;
        const sls = sColSls[col] || 0;
        const stkPct = totStk ? (stk / totStk) * 100 : 0;
        const slsPct = totSls ? (sls / totSls) * 100 : 0;
        return {
          name: col,
          stock_qty: stk,
          stock_pct: Math.round(stkPct * 10) / 10,
          sales_qty: sls,
          sales_pct: Math.round(slsPct * 10) / 10,
          ratio: slsPct ? Math.round((stkPct / slsPct) * 100) / 100 : stkPct ? 2.0 : 1.0,
        };
      }),
    };
  }

  const totalAllStock = Object.values(allCatStock).reduce((a, b) => a + b, 0);
  const totalAllSales = Object.values(allCatSalesCurr).reduce((a, b) => a + b, 0);
  const categoryMappingAll = MACRO_CATS.map((c) => {
    const stk = allCatStock[c] || 0;
    const sls = allCatSalesCurr[c] || 0;
    const stkPct = totalAllStock ? (stk / totalAllStock) * 100 : 0;
    const slsPct = totalAllSales ? (sls / totalAllSales) * 100 : 0;
    return {
      name: c,
      stock_qty: stk,
      stock_pct: Math.round(stkPct * 10) / 10,
      sales_qty: sls,
      sales_pct: Math.round(slsPct * 10) / 10,
      ratio: slsPct ? Math.round((stkPct / slsPct) * 100) / 100 : 1.0,
    };
  });
  const colorMappingAll = COLOR_KEYS.map((col) => {
    const stk = allColorStock[col] || 0;
    const sls = allColorSalesCurr[col] || 0;
    const stkPct = totalAllStock ? (stk / totalAllStock) * 100 : 0;
    const slsPct = totalAllSales ? (sls / totalAllSales) * 100 : 0;
    return {
      name: col,
      stock_qty: stk,
      stock_pct: Math.round(stkPct * 10) / 10,
      sales_qty: sls,
      sales_pct: Math.round(slsPct * 10) / 10,
      ratio: slsPct ? Math.round((stkPct / slsPct) * 100) / 100 : 1.0,
    };
  });

  // 7. Outlet Performance & Monthly Trend
  const sellingOutlets = Object.keys(STORE_METADATA)
    .filter((k) => STORE_METADATA[k].type !== 'Gudang' || (outletSales[k]?.qty_2026 || 0) > 0)
    .sort((a, b) => (outletSales[b]?.qty_2026 || 0) - (outletSales[a]?.qty_2026 || 0));

  const outletPerf = sellingOutlets.map((out) => {
    const o = outletSales[out] || { qty_2025: 0, amt_2025: 0, qty_2026: 0, amt_2026: 0 };
    return {
      outlet: out,
      cluster: CLUSTERS[out] || 'Other',
      qty_2025: o.qty_2025,
      amt_2025: o.amt_2025,
      qty_2026: o.qty_2026,
      amt_2026: o.amt_2026,
      growth_qty: o.qty_2025 > 0 ? Math.round(((o.qty_2026 - o.qty_2025) / o.qty_2025) * 1000) / 10 : 0,
      growth_amt: o.amt_2025 > 0 ? Math.round(((o.amt_2026 - o.amt_2025) / o.amt_2025) * 1000) / 10 : 0,
      health: skuHealthStats[out] || { healthy: 0, overstock: 0, stockout: 0, dead: 0, fresh: 0 },
    };
  });

  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
  const monthlyTrendList = MONTH_NAMES.map((name, idx) => {
    const mStr = String(idx + 1).padStart(2, '0');
    const p = salesMonthlyPrev[mStr] || { qty: 0, amt: 0 };
    const c = salesMonthlyCurr[mStr] || { qty: 0, amt: 0 };
    return {
      month: mStr,
      month_name: name,
      qty_2025: p.qty,
      amt_2025: p.amt,
      qty_2026: c.qty,
      amt_2026: c.amt,
    };
  });

  // 8. Paperbag Analysis
  const gudangPb = {
    kecil: Math.round(params.inventoryPack.paperbagStock.kecil['Gudang Logistik'] || 0),
    besar: Math.round(params.inventoryPack.paperbagStock.besar['Gudang Logistik'] || 0),
    total: Math.round(params.inventoryPack.paperbagStock.total['Gudang Logistik'] || 0),
  };

  const paperbagOutletAnalysis = RETAIL_OUTLETS.map((out) => {
    const isClosed = closedStores.has(out);
    const stkTot = Math.round(params.inventoryPack.paperbagStock.total[out] || 0);
    const stkKecil = Math.round(params.inventoryPack.paperbagStock.kecil[out] || 0);
    const stkBesar = Math.round(params.inventoryPack.paperbagStock.besar[out] || 0);
    const usage = paperbagUsageCurr[out] || { tx_count: 0, sales_qty: 0 };
    let dailyEst = usage.tx_count > 0 ? usage.tx_count / effectivePbDays : (usage.sales_qty / effectivePbDays) * 0.5;
    if (dailyEst < 0.5 && usage.tx_count > 0) dailyEst = 0.5;

    const clust = CLUSTERS[out] || 'Other';
    const isDalamKota = clust === 'Jabodetabek';
    const lt = leadTimes[clust] ?? (isDalamKota ? 2 : 5);
    const maxDays = isDalamKota ? 14 : 28;
    const minDays = isDalamKota ? 4 : lt + 3;
    const maxStockPcs = Math.round(dailyEst * maxDays);
    const minStockPcs = Math.round(dailyEst * minDays);

    let status = '✅ Aman (> Min Stock)';
    let doc = 999;
    let recKecil = 0;
    let recBesar = 0;
    let alloc = 0;

    if (isClosed) {
      status = 'Tutup (Non-Aktif)';
    } else if (dailyEst <= 0) {
      status = 'Non-Aktif / 0 Sales';
    } else {
      doc = stkTot / dailyEst;
      const targetKecil = Math.round(maxStockPcs * 0.7);
      const targetBesar = Math.round(maxStockPcs * 0.3);
      const needKecil = Math.max(0, targetKecil - stkKecil);
      const needBesar = Math.max(0, targetBesar - stkBesar);
      recKecil = needKecil > 0 ? Math.ceil(needKecil / 100) * 100 : 0;
      recBesar = needBesar > 0 ? Math.ceil(needBesar / 50) * 50 : 0;
      alloc = recKecil + recBesar;
      if (stkTot <= minStockPcs) status = '🚨 Kritis (≤ Min Stock)';
      else if (stkTot <= Math.round(minStockPcs * 1.5)) status = '⚠️ Waspada (Mendekati Min)';
    }

    return {
      outlet: out,
      cluster: clust,
      is_dalam_kota: isDalamKota,
      zone_label: isDalamKota ? 'Dalam Kota' : 'Luar Kota',
      lead_time: lt,
      min_stock_days: minDays,
      min_stock_pcs: minStockPcs,
      max_stock_days: maxDays,
      max_stock_pcs: maxStockPcs,
      total_sales_pieces: Math.round(usage.sales_qty),
      total_transactions: Math.round(usage.tx_count),
      current_stock: stkTot,
      total_stock: stkTot,
      stock_kecil: stkKecil,
      stock_besar: stkBesar,
      daily_usage: Math.round(dailyEst * 10) / 10,
      daily_usage_rate: Math.round(dailyEst * 10) / 10,
      coverage_days: Math.round(doc * 10) / 10,
      days_of_coverage: Math.round(doc * 10) / 10,
      status,
      is_closed: isClosed,
      target_stock: maxStockPcs,
      recommended_kecil: recKecil,
      recommended_besar: recBesar,
      recommended_allocation: alloc,
      recommended_send: alloc,
      dealpos_note: alloc > 0 ? `Kirim ${alloc} pcs (Kecil: ${recKecil}, Besar: ${recBesar}) dari Gudang Logistik` : 'Stok Cukup / Toko Non-Aktif',
    };
  });

  paperbagOutletAnalysis.sort((a, b) => {
    const aOff = a.is_closed || a.status.includes('Non-Aktif') ? 1 : 0;
    const bOff = b.is_closed || b.status.includes('Non-Aktif') ? 1 : 0;
    return aOff - bOff || a.days_of_coverage - b.days_of_coverage;
  });

  const totActiveDaily = paperbagOutletAnalysis.reduce((s, r) => (r.is_closed ? s : s + r.daily_usage), 0);
  const gudangDocDays = totActiveDaily > 0 ? Math.round((gudangPb.total / totActiveDaily) * 10) / 10 : 999;
  const target2MoTotal = Math.round(totActiveDaily * 60);
  const target2MoKecil = Math.round(target2MoTotal * 0.7);
  const target2MoBesar = Math.round(target2MoTotal * 0.3);
  const defProdKecil = Math.max(0, target2MoKecil - gudangPb.kecil);
  const defProdBesar = Math.max(0, target2MoBesar - gudangPb.besar);
  const recProdKecil = Math.ceil(defProdKecil / 100) * 100;
  const recProdBesar = Math.ceil(defProdBesar / 50) * 50;

  // 9. SKU History map (only recommended SKUs to stay compact)
  const recSkus = new Set<string>([
    ...rebalancingRecs.map((r) => r.sku),
    ...pullRecs.map((r) => r.sku),
    ...replenishMpRecs.map((r) => r.sku),
  ]);
  const skuHistory: BalancingSkuHistoryMap = {};
  for (const s of recSkus) {
    const aggSales = new Map<string, number>();
    const outMap = skuSalesHistory.get(s);
    if (outMap) {
      for (const [o, recs] of outMap.entries()) {
        for (const [dt, q] of recs) {
          const k = `${dt}|${o}`;
          aggSales.set(k, (aggSales.get(k) || 0) + q);
        }
      }
    }
    const tList = (skuTransferEvents.get(s) || []).slice().sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    const sList = Array.from(aggSales.entries())
      .map(([k, q]) => {
        const [dt, o] = k.split('|');
        return [dt, o, q];
      })
      .sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    skuHistory[s] = { t: tList, s: sList };
  }

  const tot25Qty = Object.values(outletSales).reduce((s, v) => s + v.qty_2025, 0);
  const tot25Amt = Object.values(outletSales).reduce((s, v) => s + v.amt_2025, 0);
  const tot26Qty = Object.values(outletSales).reduce((s, v) => s + v.qty_2026, 0);
  const tot26Amt = Object.values(outletSales).reduce((s, v) => s + v.amt_2026, 0);

  const clusterSum: Record<string, number> = {};
  for (const r of rebalancingRecs) {
    clusterSum[r.donor_cluster] = (clusterSum[r.donor_cluster] || 0) + r.quantity;
  }

  const nowDisplay = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return {
    metadata: {
      generated_at: new Date().toISOString(),
      reference_date: refDate,
      total_sales_2025: { qty: tot25Qty, amount: tot25Amt },
      total_sales_2026: { qty: tot26Qty, amount: tot26Amt },
      balancing_summary: {
        interstore_lines: rebalancingRecs.length,
        interstore_qty: rebalancingRecs.reduce((s, r) => s + r.quantity, 0),
        interstore_value: rebalancingRecs.reduce((s, r) => s + r.quantity * r.price, 0),
        pull_lines: pullRecs.length,
        pull_qty: pullRecs.reduce((s, r) => s + r.quantity, 0),
        pull_value: pullRecs.reduce((s, r) => s + r.quantity * r.price, 0),
        replenish_mp_lines: replenishMpRecs.length,
        replenish_mp_qty: replenishMpRecs.reduce((s, r) => s + r.quantity, 0),
        replenish_mp_value: replenishMpRecs.reduce((s, r) => s + r.quantity * r.price, 0),
      },
    },
    cluster_summary: clusterSum,
    monthly_trend: monthlyTrendList,
    color_groups_reference: COLOR_GROUPS,
    interstore_recommendations: rebalancingRecs,
    pull_recommendations: pullRecs,
    replenish_mp_recommendations: replenishMpRecs,
    paperbag_analysis: {
      gudang_ready_stock: gudangPb,
      gudang_production_alert: {
        total_daily_usage: Math.round(totActiveDaily * 10) / 10,
        gudang_doc_days: gudangDocDays,
        prod_buffer_days: 60,
        target_2mo_total: target2MoTotal,
        target_2mo_kecil: target2MoKecil,
        target_2mo_besar: target2MoBesar,
        def_prod_kecil: defProdKecil,
        def_prod_besar: defProdBesar,
        rec_prod_kecil: recProdKecil,
        rec_prod_besar: recProdBesar,
        rec_prod_total: recProdKecil + recProdBesar,
        is_production_needed: gudangDocDays < 60,
        alert_level: gudangDocDays <= 7 ? 'CRITICAL' : gudangDocDays <= 21 ? 'WARNING' : 'SAFE',
      },
      critical_stores_count: paperbagOutletAnalysis.filter((r) => r.status.includes('Kritis')).length,
      total_allocation_needed: paperbagOutletAnalysis.reduce((s, r) => s + r.recommended_allocation, 0),
      total_allocation_kecil: paperbagOutletAnalysis.reduce((s, r) => s + r.recommended_kecil, 0),
      total_allocation_besar: paperbagOutletAnalysis.reduce((s, r) => s + r.recommended_besar, 0),
      outlet_analysis: paperbagOutletAnalysis,
    },
    category_mapping: categoryMappingAll,
    color_mapping: colorMappingAll,
    store_mappings: storeMappings,
    store_metadata: STORE_METADATA,
    outlet_performance: outletPerf,
    active_catalog: activeCatalog,
    composition_date_meta: {
      reference_date: refDate,
      reference_date_str: formatDateDisplayShort(refDate),
      this_week_range: `${formatDayMonthShort(twStart)} - ${formatDateDisplayShort(refDate)}`,
      last_week_range: `${formatDayMonthShort(lwStart)} - ${formatDateDisplayShort(lwEnd)}`,
      mtd_range: `${formatDayMonthShort(mtdStart)} - ${formatDateDisplayShort(refDate)}`,
      ytd_range: `01 Jan - ${formatDateDisplayShort(refDate)}`,
    },
    store_inventory_composition: serializableComposition,
    last_updated: nowDisplay,
    closed_stores: Array.from(closedStores),
    store_config: storeConfigMap,
    online_channels: ONLINE_CHANNELS,
    sku_history: skuHistory,
  };
}

/**
 * Splits full snapshot into 3 egress-optimal gzip tiers:
 * - core (~60 KB gz): instant dashboard & Inter-Store / Pull / Composition / Paperbag / Trends
 * - heavy (~510 KB gz): lazy-loaded Replenish MP + 6,897 SKU Catalog
 * - history (~420 KB gz): on-demand SKU transfer & sales timelines
 */
export function splitBalancingSnapshot(full: BalancingFullData): {
  core: BalancingCoreSnapshot;
  heavy: BalancingHeavySnapshot;
  history: BalancingSkuHistoryMap;
} {
  const { replenish_mp_recommendations, active_catalog, sku_history, ...core } = full;
  return {
    core,
    heavy: {
      replenish_mp_recommendations: replenish_mp_recommendations || [],
      active_catalog: active_catalog || [],
    },
    history: sku_history || {},
  };
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  if (typeof document === 'undefined') return;
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportRecommendationsToDealposCsv(
  filename: string,
  recs: BalancingRecommendation[]
): void {
  const headers = ['Source', 'Destination', 'Code', 'Product', 'Variant', 'Quantity', 'UnitPrice', 'Priority', 'Reason'];
  const rows = recs.map((r) => [
    r.donor_outlet || '',
    r.receiver_outlet || '',
    r.sku || '',
    r.product_name || '',
    r.variant || '',
    r.quantity || 0,
    r.price || 0,
    r.priority || '',
    r.reason || '',
  ]);
  downloadCsvFile(filename, headers, rows);
}

export function exportPaperbagAllocationCsv(rows: any[]): void {
  const headers = [
    'Outlet', 'Cluster', 'Zona', 'Lead Time (Hr)', 'Stok Kecil', 'Stok Besar',
    'Total Stok', 'Pakai/Hari', 'Coverage (Hr)', 'Status', 'Rekomendasi Kecil', 'Rekomendasi Besar', 'Total Kirim', 'Keterangan',
  ];
  const bodyRows = rows.map((r) => [
    r.outlet, r.cluster, r.zone_label, r.lead_time, r.stock_kecil, r.stock_besar,
    r.total_stock, r.daily_usage, r.days_of_coverage, r.status, r.recommended_kecil,
    r.recommended_besar, r.recommended_allocation, r.dealpos_note,
  ]);
  downloadCsvFile(`DealPOS_Paperbag_Allocation_${new Date().toISOString().slice(0, 10)}.csv`, headers, bodyRows);
}
