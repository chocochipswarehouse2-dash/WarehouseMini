// =============================================================================
// BALANCING STOCK & ANALYTICS ENGINE (TypeScript Port of Tools Engine)
// Pure browser + Node module: zero external dependencies beyond browser APIs.
// Aggregates huge raw DealPOS Outbound & Transfer CSVs into compact packs.
// =============================================================================

export const DEALPOS_WH1_ONLINE = 'Marketplace';
export const DEALPOS_WH2_BUFFER = 'Warehouse';
export const ACTIVE_DISPATCHED_WINDOW_DAYS = 21;
export const OVERDUE_DISPATCHED_MAX_DAYS = 30;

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
  isAutoDetected?: boolean;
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

export const KNOWN_CLUSTERS = [
  'Jabodetabek',
  'Bandung',
  'Surabaya',
  'Medan',
  'Pontianak',
  'Makassar',
  'Bali',
  'Semarang',
  'Yogyakarta',
  'Palembang',
  'Balikpapan',
  'Online Hub',
  'Online MP',
  'Online Web',
  'Warehouse',
];

export const DEFAULT_PAPERBAG_LEAD_TIMES: Record<string, number> = {
  Jabodetabek: 2,
  Bandung: 2,
  Surabaya: 5,
  Medan: 7,
  Pontianak: 10,
  Makassar: 7,
};

export function inferClusterFromOutletName(name: string): string {
  const low = String(name || '').toLowerCase();
  if (low.includes('makassar') || low.includes('panakkukang')) return 'Makassar';
  if (low.includes('surabaya') || low.includes('ciputra') || low.includes('pakuwon')) return 'Surabaya';
  if (low.includes('medan') || low.includes('deli park') || low.includes('sun plaza')) return 'Medan';
  if (low.includes('bandung') || low.includes('paskal')) return 'Bandung';
  if (low.includes('pontianak') || low.includes('gaia')) return 'Pontianak';
  if (low.includes('bali') || low.includes('denpasar')) return 'Bali';
  if (low.includes('semarang')) return 'Semarang';
  if (low.includes('jogja') || low.includes('yogyakarta')) return 'Yogyakarta';
  if (low.includes('palembang')) return 'Palembang';
  if (low.includes('balikpapan')) return 'Balikpapan';
  return 'Jabodetabek';
}

export function inferLeadTimeForCluster(cluster: string): number {
  if (DEFAULT_PAPERBAG_LEAD_TIMES[cluster] != null) return DEFAULT_PAPERBAG_LEAD_TIMES[cluster];
  const low = String(cluster || '').toLowerCase();
  if (low.includes('pontianak') || low.includes('papua')) return 10;
  if (low.includes('makassar') || low.includes('medan') || low.includes('balikpapan') || low.includes('bali')) return 7;
  if (low.includes('surabaya') || low.includes('semarang') || low.includes('yogyakarta')) return 5;
  return 2;
}

export function inferOutletMeta(name: string): AnalyticsStoreConfigEntry {
  const known = DEFAULT_ANALYTICS_STORE_CONFIG[name];
  if (known) return { ...known };
  const meta = STORE_METADATA[name];
  if (meta) return { name, ...meta, status: 'ACTIVE' };

  const low = String(name || '').toLowerCase().trim();
  if (
    low.includes('gudang') ||
    low.includes('warehouse') ||
    low.includes('sample') ||
    low.includes('defect') ||
    low.includes('loss') ||
    low.includes('endorse') ||
    low.includes('buying') ||
    low.includes('kyte') ||
    low.includes('retur') ||
    low.includes('permak') ||
    low.includes('qc')
  ) {
    return { name, cluster: 'Warehouse', type: 'Gudang', status: 'CLOSED', isAutoDetected: true };
  }
  if (
    low.includes('shopee') ||
    low.includes('tiktok') ||
    low.includes('tokopedia') ||
    low.includes('lazada') ||
    low.includes('website') ||
    low.includes('woocommerce') ||
    low.includes('marketplace') ||
    low.includes('online')
  ) {
    return { name, cluster: 'Online MP', type: 'Online', status: 'CLOSED', isAutoDetected: true };
  }
  const cluster = inferClusterFromOutletName(name);
  if (low.includes('bazaar')) {
    return { name, cluster, type: 'Fisik', status: 'CLOSED', isAutoDetected: true };
  }
  return { name, cluster, type: 'Fisik', status: 'ACTIVE', isAutoDetected: true };
}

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
  paperbagDaily?: Record<string, Record<string, { txCount: number; salesQty: number }>>;
  activeDays: number;
  minDate?: string;
  maxDate?: string;
}

// [eventDateYYYYMMDD, src, dest, sku, qty, logType, status, effectiveInboundDateYYYYMMDD, transferNumber?, orderDateYYYYMMDD?]
export type CompactTransferEventTuple = [string, string, string, string, number, string, string, string, string?, string?];

export interface CompactTransferPack {
  periodKey: string; // YYYY-MM
  year: number;
  events: CompactTransferEventTuple[];
  minDate?: string;
  maxDate?: string;
  minOrderDate?: string;
  maxOrderDate?: string;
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
  donor_age_estimated?: boolean;
  donor_age_capped_by_release?: boolean;
  donor_age_basis?: string;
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
  dispatched_in?: Record<string, number>;
  tot_dispatched_in?: number;
}

export interface DispatchedItemRow {
  dispatch_date: string;
  estimated_arrival: string;
  age_days: number;
  is_active_window: boolean;
  source: string;
  destination: string;
  destination_type: 'Fisik' | 'WH1_Online' | 'WH2_Buffer' | 'Lainnya';
  destination_cluster: string;
  sku: string;
  product_name: string;
  variant: string;
  macro_category: string;
  qty: number;
  log_type: string;
  item_group?: 'merch' | 'paperbag';
  paperbag_kind?: 'kecil' | 'besar' | 'other';
}

export interface DispatchedDestinationSummary {
  destination: string;
  destination_type: 'Fisik' | 'WH1_Online' | 'WH2_Buffer' | 'Lainnya';
  cluster: string;
  active_qty: number;
  active_skus: number;
  from_wh2_qty: number;
  from_wh1_qty: number;
  from_store_qty: number;
  from_other_qty: number;
  overdue_qty: number;
  oldest_dispatch_date: string;
}

export interface DispatchedInventorySummary {
  reference_date: string;
  active_window_days: number;
  overdue_max_days: number;
  active_total_qty: number;
  active_total_skus: number;
  active_to_store_qty: number;
  active_to_wh1_qty: number;
  active_to_wh2_qty: number;
  overdue_total_qty: number;
  overdue_total_skus: number;
  ghosts_filtered_count: number;
  ghosts_filtered_qty: number;
  paperbag_active_qty?: number;
  paperbag_active_lines?: number;
  paperbag_overdue_qty?: number;
  by_destination: DispatchedDestinationSummary[];
  items?: DispatchedItemRow[];
}

export type GlobalStockGroupKey = 'wh2_buffer' | 'wh1_online' | 'store_active' | 'bazaar_closed' | 'internal_wh';

export interface GlobalStockLocationRow {
  outlet: string;
  group: GlobalStockGroupKey;
  group_label: string;
  cluster: string;
  type: 'Fisik' | 'Online' | 'Gudang';
  status: 'ACTIVE' | 'CLOSED';
  static_stock: number;
  dispatched_in: number;
  effective_stock: number;
  share_of_global_pct: number;
  sku_count: number;
  negative_stock?: number;
  top_categories: Array<{ name: string; qty: number; pct: number }>;
}

export interface GlobalStockClusterRow {
  cluster: string;
  outlet_count: number;
  static_stock: number;
  dispatched_in: number;
  effective_stock: number;
  share_of_store_pct: number;
}

export interface GlobalStockOverview {
  reference_date: string;
  total_static_positive_qty: number;
  total_static_net_qty: number;
  total_negative_adjustment_qty: number;
  total_negative_sku_pairs?: number;
  total_dispatched_active_qty: number;
  total_global_effective_qty: number;
  total_unique_skus_in_stock: number;
  groups: Array<{
    key: GlobalStockGroupKey | 'dispatched_otw';
    label: string;
    qty: number;
    dispatched_in: number;
    effective_qty: number;
    share_pct: number;
    outlet_count: number;
  }>;
  clusters: GlobalStockClusterRow[];
  locations: GlobalStockLocationRow[];
}

export type BalancingSkuHistoryMap = Record<string, { t: any[][]; s: any[][] }>;

export interface BalancingDataFreshness {
  inventory_updated_at?: string;
  inventory_skus?: number;
  outbound_min_date?: string;
  outbound_max_date?: string;
  outbound_updated_at?: string;
  transfer_min_date?: string;
  transfer_max_date?: string;
  transfer_updated_at?: string;
  newly_detected_outlets?: string[];
}

export interface DistributionReturnCauses {
  winwin: number;        // Slow di toko (<=1 pcs/45hr) & dibutuhkan online
  slow_only: number;     // Murni slow moving di toko
  online_only: number;   // Murni tarikan kebutuhan online (toko masih laku)
  closed_bazaar: number; // Toko tutup / bazaar selesai
  reject_defect: number; // Reject / defect / rusak
  other: number;         // Mutasi / balancing reguler lainnya
}

export interface DistributionWeeklyPoint {
  week_key: string;
  week_start: string;
  week_end: string;
  label: string;
  year?: number;
  is_partial: boolean;
  supply_qty: number;
  supply_wh_qty: number;
  supply_mp_qty: number;
  return_qty: number;
  net_supply_qty: number;
  store_sales_qty: number;
  return_causes: DistributionReturnCauses;
}

export interface DistributionRollingMonthlyPoint {
  month_key: string; // YYYY-MM
  label: string; // e.g. Des 26
  year: number;
  month: string;
  supply_qty: number;
  supply_wh_qty: number;
  supply_mp_qty: number;
  return_qty: number;
  net_supply_qty: number;
  store_sales_qty: number;
  is_partial: boolean;
}

export interface DistributionYearlyPoint {
  year: number;
  label: string;
  is_partial: boolean;
  supply_qty: number;
  supply_wh_qty: number;
  supply_mp_qty: number;
  return_qty: number;
  net_supply_qty: number;
  return_rate_pct: number;
  store_sales_qty: number;
}

export interface DistributionMonthlyPoint {
  month: string;
  month_name: string;
  supply_2025: number;
  supply_2026: number;
  supply_wh_2026: number;
  supply_mp_2026: number;
  return_2025: number;
  return_2026: number;
  net_2025: number;
  net_2026: number;
  store_sales_2025: number;
  store_sales_2026: number;
  is_partial: boolean;
}

export interface DistributionDailyPoint {
  date: string;
  label: string;
  dow: number; // 0=Sen..6=Min
  supply_qty: number;
  supply_wh_qty: number;
  supply_mp_qty: number;
  return_qty: number;
  store_sales_qty: number;
}

export interface DistributionDowPoint {
  dow: number; // 0=Sen..6=Min
  label: string;
  total_supply_qty: number;
  avg_supply_qty: number;
  total_return_qty: number;
  avg_return_qty: number;
  active_days: number;
}

export interface DistributionLogTypeRow {
  log_type: string;
  supply_qty: number;
  return_qty: number;
}

export interface DistributionReturnCauseBucket {
  key: keyof DistributionReturnCauses;
  label: string;
  description: string;
  qty: number;
  pct: number;
}

export interface DistributionReturnedSkuRow {
  sku: string;
  product_name: string;
  macro_category: string;
  return_qty: number;
  primary_cause: keyof DistributionReturnCauses;
  primary_cause_label: string;
  stores_count: number;
  online_sales_60d: number;
  store_stock: number;
  hub_stock: number;
  causes: DistributionReturnCauses;
}

export interface DistributionStoreRankingRow {
  outlet: string;
  cluster: string;
  status: 'ACTIVE' | 'CLOSED';
  // Supply (Hub -> Store)
  supply_ytd: number;
  supply_wh_ytd: number;
  supply_mp_ytd: number;
  supply_90d: number;
  supply_wh_90d?: number;
  supply_mp_90d?: number;
  supply_30d: number;
  supply_tw: number;
  supply_lw: number;
  avg_weekly_supply: number;
  supply_share_pct: number;
  // Sales & Stock side-by-side
  sales_ytd: number;
  sales_90d: number;
  sales_30d: number;
  sales_14d: number;
  sales_tw: number;
  sales_lw: number;
  sales_share_pct: number;
  current_stock: number;
  stock_share_pct: number;
  in_transit_qty: number;
  effective_stock: number;
  share_gap_pct: number; // supply_share_pct - sales_share_pct
  // Return (Store -> Hub)
  return_ytd: number;
  return_90d: number;
  return_30d: number;
  return_tw: number;
  avg_weekly_return: number;
  net_supply_ytd: number;
  return_rate_pct: number;
  return_causes: DistributionReturnCauses;
  top_return_category: string;
  // Advanced supply & near-term demand forecast
  sell_through_30d_pct: number;
  supply_sales_ratio_30d: number;
  woc_weeks: number;
  momentum_factor: number;
  forecast_sales_7d: number;
  forecast_sales_14d: number;
  forecast_sales_30d: number;
  forecast_supply_7d: number;
  forecast_supply_14d: number;
  forecast_supply_30d: number;
  sku_deficit_now: number;
  allocation_status: 'Under-Supplied' | 'Seimbang' | 'Over-Supplied' | 'Retur Tinggi' | 'Tutup';
}

export interface DistributionCategoryRow {
  category: string;
  supply_qty: number;
  supply_wh_qty: number;
  supply_mp_qty: number;
  return_qty: number;
  net_supply_qty: number;
  return_rate_pct: number;
  store_sales_ytd: number;
  store_stock: number;
}

export interface DistributionAnalytics {
  summary: {
    reference_date: string;
    elapsed_weeks: number;
    supply_ytd_qty: number;
    supply_wh_ytd_qty: number;
    supply_mp_ytd_qty: number;
    supply_90d_qty?: number;
    supply_wh_90d_qty?: number;
    supply_mp_90d_qty?: number;
    supply_2025_qty: number;
    avg_weekly_supply_qty: number;
    supply_30d_qty: number;
    supply_tw_qty: number;
    supply_lw_qty: number;
    supply_wow_pct: number;
    return_ytd_qty: number;
    return_90d_qty?: number;
    return_2025_qty: number;
    avg_weekly_return_qty: number;
    return_30d_qty: number;
    return_tw_qty: number;
    net_supply_ytd_qty: number;
    return_rate_pct: number;
    store_sales_ytd_qty: number;
    store_sales_90d_qty?: number;
    store_sales_30d_qty: number;
    total_store_stock_qty: number;
    total_hub_stock_qty: number;
    wh_stock_qty: number;
    mp_stock_qty: number;
    in_transit_active_qty: number;
    in_transit_window_days: number;
    in_transit_to_stores_qty: number;
    in_transit_to_wh1_qty: number;
    in_transit_to_wh2_qty: number;
    sell_through_30d_pct: number;
    supply_sales_ratio_30d: number;
    forecast_sales_7d_total: number;
    forecast_sales_14d_total: number;
    forecast_sales_30d_total: number;
    forecast_supply_7d_total: number;
    forecast_supply_14d_total: number;
    forecast_supply_30d_total: number;
    sku_deficit_total: number;
    current_year?: number;
    prev_year?: number;
    rolling_window_days?: number;
    ranking_basis?: 'ytd' | 'rolling_90d';
    ranking_basis_label?: string;
  };
  weekly_series: DistributionWeeklyPoint[];
  monthly_series: DistributionMonthlyPoint[];
  rolling_monthly_series?: DistributionRollingMonthlyPoint[];
  yearly_series?: DistributionYearlyPoint[];
  daily_series: DistributionDailyPoint[];
  day_of_week_profile: DistributionDowPoint[];
  supply_by_log_type: DistributionLogTypeRow[];
  return_causes: {
    total_return_qty: number;
    buckets: DistributionReturnCauseBucket[];
    conclusion_headline: string;
    conclusion_detail: string;
  };
  top_returned_skus: DistributionReturnedSkuRow[];
  store_ranking: DistributionStoreRankingRow[];
  category_distribution: DistributionCategoryRow[];
}

export interface BalancingCoreSnapshot {
  metadata: {
    generated_at: string;
    reference_date: string;
    current_year?: number;
    prev_year?: number;
    history_window_start?: string;
    matrix_sales_window_label?: string;
    total_sales_2025: { qty: number; amount: number };
    total_sales_2026: { qty: number; amount: number };
    balancing_summary: {
      interstore_lines: number;
      interstore_skus?: number;
      interstore_qty: number;
      interstore_value: number;
      pull_lines: number;
      pull_skus?: number;
      pull_qty: number;
      pull_value: number;
      replenish_mp_lines: number;
      replenish_mp_skus?: number;
      replenish_mp_qty: number;
      replenish_mp_value: number;
      supply_store_from_wh2_qty?: number;
      supply_store_from_wh1_qty?: number;
      replenish_wh1_lines?: number;
      replenish_wh1_skus?: number;
      replenish_wh1_qty?: number;
      replenish_wh1_from_wh2_qty?: number;
      replenish_wh1_from_store_qty?: number;
      pull_to_wh2_from_store_qty?: number;
      pull_to_wh2_from_wh1_qty?: number;
      dispatched_active_qty?: number;
      dispatched_active_skus?: number;
      dispatched_to_store_qty?: number;
      dispatched_ghosts_filtered?: number;
    };
    data_freshness?: BalancingDataFreshness;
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
  replenish_wh1_recommendations?: BalancingRecommendation[];
  dispatched_inventory?: DispatchedInventorySummary;
  global_stock_overview?: GlobalStockOverview;
  paperbag_analysis: {
    gudang_ready_stock: { kecil: number; besar: number; total: number };
    gudang_production_alert: any;
    critical_stores_count: number;
    total_allocation_needed: number;
    total_allocation_kecil: number;
    total_allocation_besar: number;
    paperbag_dispatched_active_qty?: number;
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
  distribution_analytics?: DistributionAnalytics;
}

export interface BalancingHeavySnapshot {
  replenish_mp_recommendations: BalancingRecommendation[];
  active_catalog: ActiveCatalogEntry[];
  dispatched_items?: DispatchedItemRow[];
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

function getIsoMondayStart(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate.slice(0, 10);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const day = dt.getUTCDay();
  const offset = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

function getIsoDow(isoDate: string): number {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return 0;
  const day = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  return day === 0 ? 6 : day - 1;
}

function normalizeTransferLogType(raw: string): string {
  const t = String(raw || '').trim();
  if (!t) return 'Lainnya';
  if (t.toLowerCase() === 're stock' || t.toLowerCase() === 're-stock') return 'Re-Stock';
  return t;
}

function classifyPaperbagTransfer(sku: string, logType: string): 'kecil' | 'besar' | 'other' | null {
  const ltLow = String(logType || '').trim().toLowerCase();
  const sLow = String(sku || '').trim().toLowerCase();
  if (ltLow !== 'paperbag' && !/(bagkecil|bagbesar|paperbag|paper bag)/i.test(sLow)) return null;
  if (sLow.includes('kecil')) return 'kecil';
  if (sLow.includes('besar')) return 'besar';
  return 'other';
}

function isNonMerchTransferItem(sku: string, logType: string): boolean {
  const ltLow = String(logType || '').trim().toLowerCase();
  if (ltLow === 'paperbag' || ltLow === 'hanger' || ltLow === 'complementary') return true;
  return /(bagkecil|bagbesar|paperbag|paper bag|hanger|plastik|polymailer|bubble|vipcard|vip card|angpao|lakban|pita|seragam)/i.test(
    sku
  );
}

function emptyReturnCauses(): DistributionReturnCauses {
  return { winwin: 0, slow_only: 0, online_only: 0, closed_bazaar: 0, reject_defect: 0, other: 0 };
}

/**
 * Aggregates one or more raw DealPOS Outbound CSV files into deduplicated monthly compact packs
 * (zero data loss & zero cross-file duplicate counting).
 */
export function aggregateOutboundCsvs(rawCsvTexts: string[]): Map<string, CompactOutboundPack> {
  const packs = new Map<string, CompactOutboundPack>();
  const seenKeys = new Set<string>();

  const dailyBuckets = new Map<string, Map<string, CompactOutboundDailyTuple>>();
  const pbInvoicesByPeriodDateOutlet = new Map<string, Map<string, Map<string, Set<string>>>>();
  const pbUsageByPeriodDateOutlet = new Map<string, Map<string, Map<string, { txCount: number; salesQty: number }>>>();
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
        paperbagDaily: {},
        activeDays: 0,
        minDate: '',
        maxDate: '',
      };
      packs.set(periodKey, p);
      dailyBuckets.set(periodKey, new Map());
      pbInvoicesByPeriodDateOutlet.set(periodKey, new Map());
      pbUsageByPeriodDateOutlet.set(periodKey, new Map());
      daysByPeriod.set(periodKey, new Set());
    }
    return p;
  };

  for (const rawCsvText of rawCsvTexts) {
    const rows = parseCsvRows(rawCsvText);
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
      const pack = ensurePack(periodKey);
      daysByPeriod.get(periodKey)!.add(dateIso);
      if (!pack.minDate || dateIso < pack.minDate) pack.minDate = dateIso;
      if (!pack.maxDate || dateIso > pack.maxDate) pack.maxDate = dateIso;

      const pbDateMap = pbUsageByPeriodDateOutlet.get(periodKey)!;
      let pbOutMap = pbDateMap.get(dateIso);
      if (!pbOutMap) {
        pbOutMap = new Map();
        pbDateMap.set(dateIso, pbOutMap);
      }
      const prevPb = pbOutMap.get(out) || { txCount: 0, salesQty: 0 };
      prevPb.txCount += 1;
      prevPb.salesQty += qty;
      pbOutMap.set(out, prevPb);

      if (invNo) {
        const invDateMap = pbInvoicesByPeriodDateOutlet.get(periodKey)!;
        let invOutMap = invDateMap.get(dateIso);
        if (!invOutMap) {
          invOutMap = new Map();
          invDateMap.set(dateIso, invOutMap);
        }
        let invSet = invOutMap.get(out);
        if (!invSet) {
          invSet = new Set();
          invOutMap.set(out, invSet);
        }
        invSet.add(invNo);
      }

      const { isSelling, macroCategory } = isSellingProduct(cat, prod, sku);
      if (!isSelling) continue;

      const colorGroup = getColorGroup(prod, '', sku, cat);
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
  }

  for (const [periodKey, pack] of packs.entries()) {
    const dailyList = Array.from(dailyBuckets.get(periodKey)!.values());
    const paperbagDaily: Record<string, Record<string, { txCount: number; salesQty: number }>> = {};
    const pbDateMap = pbUsageByPeriodDateOutlet.get(periodKey)!;
    const invDateMap = pbInvoicesByPeriodDateOutlet.get(periodKey)!;
    for (const [dt, outMap] of pbDateMap.entries()) {
      paperbagDaily[dt] = {};
      const invOutMap = invDateMap.get(dt);
      for (const [out, usage] of outMap.entries()) {
        const invCount = invOutMap?.get(out)?.size || 0;
        paperbagDaily[dt][out] = {
          txCount: invCount > 0 ? invCount : usage.txCount,
          salesQty: usage.salesQty,
        };
      }
    }
    packs.set(periodKey, rebuildOutboundPackAggregates(pack.periodKey, pack.year, dailyList, paperbagDaily));
  }

  return packs;
}

export function aggregateOutboundCsv(rawCsvText: string): Map<string, CompactOutboundPack> {
  return aggregateOutboundCsvs([rawCsvText]);
}

function rebuildOutboundPackAggregates(
  periodKey: string,
  year: number,
  daily: CompactOutboundDailyTuple[],
  paperbagDaily: Record<string, Record<string, { txCount: number; salesQty: number }>>,
  fallbackPaperbagTx?: Record<string, { txCount: number; salesQty: number }>
): CompactOutboundPack {
  const monthlyTotals: Record<string, { qty: number; amt: number }> = {};
  const outletTotals: Record<string, { qty: number; amt: number }> = {};
  const paperbagTx: Record<string, { txCount: number; salesQty: number }> = {};
  const activeDates = new Set<string>();
  let minDate = '';
  let maxDate = '';

  const dedupDaily = new Map<string, CompactOutboundDailyTuple>();
  for (const row of daily) {
    const [dt, out, sku, qty, amt, macroCat, colorGrp] = row;
    if (!dt) continue;
    activeDates.add(dt);
    if (!minDate || dt < minDate) minDate = dt;
    if (!maxDate || dt > maxDate) maxDate = dt;
    const key = `${dt}|${out}|${sku}`;
    if (!dedupDaily.has(key)) {
      dedupDaily.set(key, [dt, out, sku, qty, amt, macroCat, colorGrp]);
    }
    const mStr = dt.slice(5, 7);
    const mt = monthlyTotals[mStr] || { qty: 0, amt: 0 };
    mt.qty += qty;
    mt.amt += amt;
    monthlyTotals[mStr] = mt;

    const ot = outletTotals[out] || { qty: 0, amt: 0 };
    ot.qty += qty;
    ot.amt += amt;
    outletTotals[out] = ot;
  }

  for (const [dt, outMap] of Object.entries(paperbagDaily || {})) {
    activeDates.add(dt);
    if (!minDate || dt < minDate) minDate = dt;
    if (!maxDate || dt > maxDate) maxDate = dt;
    for (const [out, usage] of Object.entries(outMap || {})) {
      const cur = paperbagTx[out] || { txCount: 0, salesQty: 0 };
      cur.txCount += usage.txCount || 0;
      cur.salesQty += usage.salesQty || 0;
      paperbagTx[out] = cur;
    }
  }

  if (Object.keys(paperbagTx).length === 0 && fallbackPaperbagTx) {
    for (const [out, usage] of Object.entries(fallbackPaperbagTx)) {
      paperbagTx[out] = { txCount: usage.txCount || 0, salesQty: usage.salesQty || 0 };
    }
  }

  return {
    periodKey,
    year,
    daily: Array.from(dedupDaily.values()),
    monthlyTotals,
    outletTotals,
    paperbagTx,
    paperbagDaily,
    activeDays: activeDates.size,
    minDate,
    maxDate,
  };
}

/**
 * Date-partitioned incremental merge for an Outbound monthly pack:
 * - Preserves existing dates NOT present in `incoming`.
 * - Replaces overlapping dates cleanly with `incoming` (zero duplicate counting!).
 * - Adds new dates.
 */
export function mergeOutboundPacks(
  existing: CompactOutboundPack | null | undefined,
  incoming: CompactOutboundPack
): {
  merged: CompactOutboundPack;
  replacedDates: number;
  addedDates: number;
  keptExistingDates: number;
} {
  if (!existing) {
    const pbDates = Object.keys(incoming.paperbagDaily || {});
    const allDates = new Set<string>([...incoming.daily.map((d) => d[0]), ...pbDates]);
    return {
      merged: rebuildOutboundPackAggregates(
        incoming.periodKey,
        incoming.year,
        incoming.daily,
        incoming.paperbagDaily || {},
        incoming.paperbagTx
      ),
      replacedDates: 0,
      addedDates: allDates.size,
      keptExistingDates: 0,
    };
  }

  const incomingDates = new Set<string>([
    ...incoming.daily.map((d) => d[0]),
    ...Object.keys(incoming.paperbagDaily || {}),
  ]);
  const existingDates = new Set<string>([
    ...existing.daily.map((d) => d[0]),
    ...Object.keys(existing.paperbagDaily || {}),
  ]);

  let replacedDates = 0;
  let addedDates = 0;
  for (const dt of incomingDates) {
    if (existingDates.has(dt)) replacedDates++;
    else addedDates++;
  }
  let keptExistingDates = 0;
  for (const dt of existingDates) {
    if (!incomingDates.has(dt)) keptExistingDates++;
  }

  const combinedDaily: CompactOutboundDailyTuple[] = [
    ...existing.daily.filter((d) => !incomingDates.has(d[0])),
    ...incoming.daily,
  ];

  const mergedPbDaily: Record<string, Record<string, { txCount: number; salesQty: number }>> = {};
  for (const [dt, outMap] of Object.entries(existing.paperbagDaily || {})) {
    if (!incomingDates.has(dt)) mergedPbDaily[dt] = outMap;
  }
  for (const [dt, outMap] of Object.entries(incoming.paperbagDaily || {})) {
    mergedPbDaily[dt] = outMap;
  }

  let fallbackPb: Record<string, { txCount: number; salesQty: number }> | undefined;
  if (Object.keys(mergedPbDaily).length === 0) {
    fallbackPb = incoming.paperbagTx;
  } else if (!existing.paperbagDaily && keptExistingDates > 0) {
    mergedPbDaily['legacy'] = {};
    for (const [out, usage] of Object.entries(existing.paperbagTx || {})) {
      mergedPbDaily['legacy'][out] = {
        txCount: Math.round((usage.txCount * keptExistingDates) / Math.max(1, existingDates.size)),
        salesQty: Math.round((usage.salesQty * keptExistingDates) / Math.max(1, existingDates.size)),
      };
    }
  }

  return {
    merged: rebuildOutboundPackAggregates(
      incoming.periodKey,
      incoming.year,
      combinedDaily,
      mergedPbDaily,
      fallbackPb
    ),
    replacedDates,
    addedDates,
    keptExistingDates,
  };
}

/**
 * Aggregates one or more raw DealPOS Transfer Order CSV files into deduplicated monthly compact transfer packs.
 */
export function aggregateTransferCsvs(rawCsvTexts: string[]): Map<string, CompactTransferPack> {
  const packs = new Map<string, CompactTransferPack>();
  const seenTransfers = new Set<string>();

  for (const rawCsvText of rawCsvTexts) {
    const rows = parseCsvRows(rawCsvText);
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 17) continue;
      const src = (r[0] || '').trim();
      const dest = (r[1] || '').trim();
      const trNum = (r[2] || '').trim();
      const rawStatus = (r[3] || '').trim().toLowerCase();
      if (/cancel|void|batal|draft|delete|hapus/.test(rawStatus)) continue;
      const logType = (r[4] || '').trim();
      const sku = (r[9] || '').trim();
      const qty = parseFloat((r[11] || '').trim()) || 0;
      const orderDateRaw = ((r[5] || '').trim() || (r[15] || '').trim()).slice(0, 10);
      const orderDate = /^\d{4}-\d{2}-\d{2}$/.test(orderDateRaw) ? orderDateRaw : '';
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
        const destCluster = inferOutletMeta(dest).cluster || 'Jabodetabek';
        const lead =
          destCluster === 'Pontianak' || destCluster === 'Medan' || destCluster === 'Makassar'
            ? 14
            : destCluster === 'Bandung' || destCluster === 'Surabaya'
              ? 4
              : 2;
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
          minDate: eventDate,
          maxDate: eventDate,
          minOrderDate: orderDate || '',
          maxOrderDate: orderDate || '',
        };
        packs.set(periodKey, pack);
      }
      if (!pack.minDate || eventDate < pack.minDate) pack.minDate = eventDate;
      if (!pack.maxDate || eventDate > pack.maxDate) pack.maxDate = eventDate;
      if (orderDate) {
        if (!pack.minOrderDate || orderDate < pack.minOrderDate) pack.minOrderDate = orderDate;
        if (!pack.maxOrderDate || orderDate > pack.maxOrderDate) pack.maxOrderDate = orderDate;
      }
      if (trNum || orderDate) {
        pack.events.push([eventDate, src, dest, sku, qty, logType, status, effectiveDate, trNum || '', orderDate]);
      } else {
        pack.events.push([eventDate, src, dest, sku, qty, logType, status, effectiveDate]);
      }
    }
  }

  return packs;
}

export function aggregateTransferCsv(rawCsvText: string): Map<string, CompactTransferPack> {
  return aggregateTransferCsvs([rawCsvText]);
}

function extractOrderYmFromTrNum(tr?: string): string {
  const m = String(tr || '').match(/\.(\d{2})\.(\d{2})\./);
  return m ? `20${m[1]}-${m[2]}` : '';
}

/**
 * Cross-month-safe incremental merge for a Transfer monthly pack:
 * - DealPOS exports Transfer Order Report filtered by Order Date (`Date`), NOT Received Date.
 * - Therefore we NEVER delete existing rows solely because their `recDate` overlaps incoming rows.
 * - Existing rows are only replaced when their `trNum` matches, their `orderDate` falls inside
 *   `incomingOrderWindow`, their TO month falls fully inside `incomingOrderWindow`, or (for legacy
 *   no-trNum rows) they are cleanly upgraded by an incoming event with identical signature.
 */
export function mergeTransferPacks(
  existing: CompactTransferPack | null | undefined,
  incoming: CompactTransferPack,
  incomingOrderWindow?: { min?: string; max?: string }
): {
  merged: CompactTransferPack;
  replacedDates: number;
  addedDates: number;
  keptExistingDates: number;
} {
  const dedupEvents = (evts: CompactTransferEventTuple[]) => {
    const seen = new Set<string>();
    const out: CompactTransferEventTuple[] = [];
    for (const e of evts) {
      const k = e.join('|');
      if (!seen.has(k)) {
        seen.add(k);
        out.push(e);
      }
    }
    return out;
  };

  const computeBounds = (evts: CompactTransferEventTuple[]) => {
    let minDate = '';
    let maxDate = '';
    let minOrderDate = '';
    let maxOrderDate = '';
    for (const e of evts) {
      if (e[0]) {
        if (!minDate || e[0] < minDate) minDate = e[0];
        if (!maxDate || e[0] > maxDate) maxDate = e[0];
      }
      if (e[9]) {
        if (!minOrderDate || e[9] < minOrderDate) minOrderDate = e[9];
        if (!maxOrderDate || e[9] > maxOrderDate) maxOrderDate = e[9];
      }
    }
    return { minDate, maxDate, minOrderDate, maxOrderDate };
  };

  if (!existing) {
    const clean = dedupEvents(incoming.events);
    const bounds = computeBounds(clean);
    const dates = new Set(clean.map((e) => e[0]).filter(Boolean));
    return {
      merged: { periodKey: incoming.periodKey, year: incoming.year, events: clean, ...bounds },
      replacedDates: 0,
      addedDates: dates.size,
      keptExistingDates: 0,
    };
  }

  const incomingDates = new Set(incoming.events.map((e) => e[0]));
  const existingDates = new Set(existing.events.map((e) => e[0]));
  let replacedDates = 0;
  let addedDates = 0;
  for (const dt of incomingDates) {
    if (existingDates.has(dt)) replacedDates++;
    else addedDates++;
  }
  let keptExistingDates = 0;
  for (const dt of existingDates) {
    if (!incomingDates.has(dt)) keptExistingDates++;
  }

  const winMin = incomingOrderWindow?.min || incoming.minOrderDate || '';
  const winMax = incomingOrderWindow?.max || incoming.maxOrderDate || '';
  const winMinYm = winMin ? winMin.slice(0, 7) : '';
  const winMaxYm = winMax ? winMax.slice(0, 7) : '';

  const incomingTrNums = new Set<string>();
  const incomingLegacyCounts = new Map<string, number>();
  for (const e of incoming.events) {
    if (e[8]) incomingTrNums.add(e[8]);
    const sig = `${e[0]}|${e[1]}|${e[2]}|${e[3]}|${e[4]}|${e[5]}|${e[6]}`;
    incomingLegacyCounts.set(sig, (incomingLegacyCounts.get(sig) || 0) + 1);
  }

  const keptExisting = existing.events.filter((e) => {
    const tr = e[8] || '';
    const orderDt = e[9] || '';
    if (tr && incomingTrNums.has(tr)) return false;
    if (orderDt && winMin && winMax) {
      return orderDt < winMin || orderDt > winMax;
    }
    const ym = tr ? extractOrderYmFromTrNum(tr) : '';
    if (ym && winMin && winMax) {
      if (ym < winMinYm || ym > winMaxYm) return true;
      const coversStart = ym > winMinYm || winMin.endsWith('-01');
      const coversEnd = ym < winMaxYm || Number(winMax.slice(8, 10)) >= 28;
      if (coversStart && coversEnd) return false;
      const sig = `${e[0]}|${e[1]}|${e[2]}|${e[3]}|${e[4]}|${e[5]}|${e[6]}`;
      const rem = incomingLegacyCounts.get(sig) || 0;
      if (rem > 0) {
        incomingLegacyCounts.set(sig, rem - 1);
        return false;
      }
      return true;
    }
    // Legacy row without trNum & without orderDate: upgrade only if matched by incoming signature
    const sig = `${e[0]}|${e[1]}|${e[2]}|${e[3]}|${e[4]}|${e[5]}|${e[6]}`;
    const rem = incomingLegacyCounts.get(sig) || 0;
    if (rem > 0) {
      incomingLegacyCounts.set(sig, rem - 1);
      return false;
    }
    return true;
  });

  const combinedRaw = dedupEvents([...keptExisting, ...incoming.events]);
  // Strip stale Dispatched rows from existing/combined when a matching Received exists
  const recTrNums = new Set<string>();
  const recDatesByKey = new Map<string, string[]>();
  for (const e of combinedRaw) {
    if (e[6] === 'Received') {
      if (e[8]) recTrNums.add(e[8]);
      const rk = `${e[1]}|${e[2]}|${e[3]}|${e[4]}`;
      let list = recDatesByKey.get(rk);
      if (!list) {
        list = [];
        recDatesByKey.set(rk, list);
      }
      list.push(e[0]);
    }
  }
  const usedRecIdx = new Map<string, Set<number>>();
  const combined = combinedRaw.filter((e) => {
    if (!String(e[6] || '').startsWith('Dispatched')) return true;
    if (e[8] && recTrNums.has(e[8])) return false;
    const rk = `${e[1]}|${e[2]}|${e[3]}|${e[4]}`;
    const rDates = recDatesByKey.get(rk);
    if (!rDates) return true;
    let used = usedRecIdx.get(rk);
    if (!used) {
      used = new Set();
      usedRecIdx.set(rk, used);
    }
    for (let idx = 0; idx < rDates.length; idx++) {
      if (used.has(idx)) continue;
      const diff = diffDaysIso(rDates[idx], e[0]);
      if (diff >= 0 && diff <= ACTIVE_DISPATCHED_WINDOW_DAYS) {
        used.add(idx);
        return false;
      }
    }
    return true;
  });
  const bounds = computeBounds(combined);

  return {
    merged: {
      periodKey: incoming.periodKey,
      year: incoming.year,
      events: combined,
      ...bounds,
    },
    replacedDates,
    addedDates,
    keptExistingDates,
  };
}

/**
 * Merges DealPOS Inventory CSV(s) (Page 1 & Page 2) into a compact snapshot pack.
 * Safely deduplicates repeated SKU drops by overwriting per SKU instead of summing twice.
 */
export function parseInventoryCsvs(csvTexts: string[]): CompactInventoryPack {
  const items: Record<string, CompactInventoryItem> = {};
  const pbBySku = new Map<string, { kind: 'kecil' | 'besar' | 'other'; stocks: Record<string, number> }>();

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
        const stksPb: Record<string, number> = {};
        for (const { idx, outlet } of invCols) {
          const val = parseFloat((r[idx] || '').trim()) || 0;
          if (val !== 0) stksPb[outlet] = val;
        }
        pbBySku.set(sku, {
          kind: isKecil ? 'kecil' : isBesar ? 'besar' : 'other',
          stocks: stksPb,
        });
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

  const kecil: Record<string, number> = {};
  const besar: Record<string, number> = {};
  const totalPb: Record<string, number> = {};
  for (const entry of pbBySku.values()) {
    for (const [outlet, val] of Object.entries(entry.stocks)) {
      if (entry.kind === 'kecil') kecil[outlet] = (kecil[outlet] || 0) + val;
      else if (entry.kind === 'besar') besar[outlet] = (besar[outlet] || 0) + val;
      totalPb[outlet] = (totalPb[outlet] || 0) + val;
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
  freshnessHints?: {
    inventoryUpdatedAt?: string;
    outboundUpdatedAt?: string;
    transferUpdatedAt?: string;
  };
}): BalancingFullData {
  const storeConfigMap: Record<string, AnalyticsStoreConfigEntry> = {};
  for (const [k, v] of Object.entries(DEFAULT_ANALYTICS_STORE_CONFIG)) {
    storeConfigMap[k] = { ...v };
  }
  if (params.storeConfig) {
    for (const [k, v] of Object.entries(params.storeConfig)) {
      if (v && k) storeConfigMap[k] = { ...v, name: v.name || k };
    }
  }

  // Dynamic outlet discovery across Inventory CSV, Outbound & Transfer packs
  const newlyDetectedOutlets: string[] = [];
  const registerDiscoveredOutlet = (rawName: string) => {
    const outName = String(rawName || '').trim();
    if (!outName || storeConfigMap[outName]) return;
    storeConfigMap[outName] = inferOutletMeta(outName);
    newlyDetectedOutlets.push(outName);
  };

  for (const item of Object.values(params.inventoryPack.items || {})) {
    for (const out of Object.keys(item.stocks || {})) registerDiscoveredOutlet(out);
  }
  for (const out of Object.keys(params.inventoryPack.paperbagStock?.total || {})) registerDiscoveredOutlet(out);
  for (const op of params.outboundPacks) {
    for (const out of Object.keys(op.outletTotals || {})) registerDiscoveredOutlet(out);
    for (const out of Object.keys(op.paperbagTx || {})) registerDiscoveredOutlet(out);
  }
  for (const tp of params.transferPacks) {
    for (const ev of tp.events) {
      registerDiscoveredOutlet(ev[1]);
      registerDiscoveredOutlet(ev[2]);
    }
  }

  const effectiveStoreMetadata: Record<string, StoreMetaEntry> = Object.fromEntries(
    Object.values(storeConfigMap).map((cfg) => [cfg.name, { type: cfg.type, cluster: cfg.cluster }])
  );
  const effectiveClusters: Record<string, string> = Object.fromEntries(
    Object.values(storeConfigMap).map((cfg) => [cfg.name, cfg.cluster])
  );
  const effectiveRetailOutlets = Object.values(storeConfigMap)
    .filter((cfg) => cfg.type === 'Fisik')
    .map((cfg) => cfg.name);
  const effectiveOnlineChannels = Object.values(storeConfigMap)
    .filter((cfg) => cfg.type === 'Online')
    .map((cfg) => cfg.name);

  const closedStores = new Set<string>(
    Object.entries(storeConfigMap)
      .filter(([, cfg]) => cfg?.status === 'CLOSED')
      .map(([name]) => name)
  );
  const leadTimes: Record<string, number> = { ...DEFAULT_PAPERBAG_LEAD_TIMES, ...(params.paperbagLeadTimes || {}) };
  for (const cfg of Object.values(storeConfigMap)) {
    if (cfg.type === 'Fisik' && cfg.status === 'ACTIVE' && cfg.cluster && leadTimes[cfg.cluster] == null) {
      leadTimes[cfg.cluster] = inferLeadTimeForCluster(cfg.cluster);
    }
  }

  const currentYear = Math.max(
    2026,
    ...params.outboundPacks.map((p) => p.year || 0),
    ...params.transferPacks.map((p) => p.year || 0),
    new Date().getFullYear()
  );
  const prevYear = currentYear - 1;

  // Determine refDate early so cross-year rolling windows stay consistent on Jan 1
  let preMaxSalesDate = '';
  let preMinSalesDate = '';
  for (const op of params.outboundPacks) {
    if (op.minDate && (!preMinSalesDate || op.minDate < preMinSalesDate)) preMinSalesDate = op.minDate;
    if (op.maxDate && (!preMaxSalesDate || op.maxDate > preMaxSalesDate)) preMaxSalesDate = op.maxDate;
    if (!op.maxDate && op.daily?.length) {
      for (const [dt] of op.daily) {
        if (dt && (!preMaxSalesDate || dt > preMaxSalesDate)) preMaxSalesDate = dt;
        if (dt && (!preMinSalesDate || dt < preMinSalesDate)) preMinSalesDate = dt;
      }
    }
  }
  const refDate = preMaxSalesDate || new Date().toISOString().slice(0, 10);
  const yearStartIsoEarly = `${currentYear}-01-01`;
  const elapsedDaysEarly = Math.max(1, diffDaysIso(refDate, yearStartIsoEarly) + 1);
  const useRollingEarlyYear = elapsedDaysEarly < 45;
  const rolling90StartIso = addDaysIso(refDate, -89);
  const matrixSalesWindowLabel = useRollingEarlyYear
    ? `90 Hari Terakhir (${formatDateDisplayShort(rolling90StartIso)} – ${formatDateDisplayShort(refDate)})`
    : `YTD ${currentYear}`;
  const refMonthDay = refDate.slice(5, 10);

  // 0. Pre-aggregation global Ghost-Dispatched Guard & Same-Day WH <-> MP reconcile index
  const recTrNumsGlobalPre = new Set<string>();
  const recDatesGlobalPre = new Map<string, string[]>();
  const dispatchedPreCandidates: Array<{ ev: CompactTransferEventTuple; evDate: string; src: string; dest: string; sku: string; qty: number; trNum: string }> = [];
  for (const tp of params.transferPacks) {
    for (const ev of tp.events) {
      const [evDate, src, dest, sku, qty, , status, , trNum] = ev;
      if (!evDate || qty <= 0) continue;
      if (status === 'Received') {
        if (trNum) recTrNumsGlobalPre.add(trNum);
        const rk = `${src}|${dest}|${sku}|${qty}`;
        let list = recDatesGlobalPre.get(rk);
        if (!list) {
          list = [];
          recDatesGlobalPre.set(rk, list);
        }
        list.push(evDate);
      } else if (String(status || '').startsWith('Dispatched')) {
        dispatchedPreCandidates.push({ ev, evDate, src, dest, sku, qty, trNum: trNum || '' });
      }
    }
  }
  for (const list of recDatesGlobalPre.values()) list.sort();
  const usedRecPre = new Map<string, Set<number>>();
  const ghostTransferEventSet = new Set<CompactTransferEventTuple>();
  dispatchedPreCandidates.sort((a, b) => a.evDate.localeCompare(b.evDate));
  for (const cand of dispatchedPreCandidates) {
    let isGhost = false;
    if (cand.trNum && recTrNumsGlobalPre.has(cand.trNum)) {
      isGhost = true;
    } else {
      const rk = `${cand.src}|${cand.dest}|${cand.sku}|${cand.qty}`;
      const rDates = recDatesGlobalPre.get(rk);
      if (rDates) {
        let used = usedRecPre.get(rk);
        if (!used) {
          used = new Set();
          usedRecPre.set(rk, used);
        }
        for (let idx = 0; idx < rDates.length; idx++) {
          if (used.has(idx)) continue;
          const gap = diffDaysIso(rDates[idx], cand.evDate);
          if (gap >= 0 && gap <= ACTIVE_DISPATCHED_WINDOW_DAYS) {
            used.add(idx);
            isGhost = true;
            break;
          }
        }
      }
    }
    if (isGhost) ghostTransferEventSet.add(cand.ev);
  }

  // Detect same-day bidirectional Warehouse <-> Marketplace reconciliation transfers (e.g. 22 Des 2026 SO)
  const whToMpDaySku = new Set<string>();
  const mpToWhDaySku = new Set<string>();
  for (const tp of params.transferPacks) {
    for (const ev of tp.events) {
      if (ghostTransferEventSet.has(ev)) continue;
      const [evDate, src, dest, sku, qty, , status] = ev;
      if (!evDate || qty <= 0 || status !== 'Received') continue;
      if (src === DEALPOS_WH2_BUFFER && dest === DEALPOS_WH1_ONLINE) {
        whToMpDaySku.add(`${evDate}|${sku}`);
      } else if (src === DEALPOS_WH1_ONLINE && dest === DEALPOS_WH2_BUFFER) {
        mpToWhDaySku.add(`${evDate}|${sku}`);
      }
    }
  }
  const isSameDayHubReconcile = (evDate: string, src: string, dest: string, sku: string) =>
    ((src === DEALPOS_WH2_BUFFER && dest === DEALPOS_WH1_ONLINE) ||
      (src === DEALPOS_WH1_ONLINE && dest === DEALPOS_WH2_BUFFER)) &&
    whToMpDaySku.has(`${evDate}|${sku}`) &&
    mpToWhDaySku.has(`${evDate}|${sku}`);

  // 1. Rebuild transfers map across ALL loaded packs (3-year rolling window safe)
  const retailOutletSet = new Set(effectiveRetailOutlets);
  const onlineChannelSet = new Set(effectiveOnlineChannels);
  const isHubSupplyNode = (name: string) => name === 'Warehouse' || name === 'Marketplace';

  const lastInbound = new Map<string, string>();
  const skuFirstSeenDate = new Map<string, string>();
  const skuTransferEvents = new Map<string, any[][]>();
  const whToMpBySku = new Map<string, string[]>();
  const supplyEventsPrev: Array<[string, string, string, string, number, string, string]> = [];
  const supplyEventsCurr: Array<[string, string, string, string, number, string, string]> = [];
  const allSupplyEvents: Array<[string, string, string, string, number, string, string]> = [];
  const returnEventsPrev: Array<[string, string, string, string, number, string]> = [];
  const returnEventsCurr: Array<[string, string, string, string, number, string]> = [];
  const allReturnEvents: Array<[string, string, string, string, number, string]> = [];

  let transferMinDate = '';
  let transferMaxDate = '';
  let earliestLoadedTransferDate = '';
  for (const tp of params.transferPacks) {
    if (tp.minDate && (!transferMinDate || tp.minDate < transferMinDate)) transferMinDate = tp.minDate;
    if (tp.maxDate && (!transferMaxDate || tp.maxDate > transferMaxDate)) transferMaxDate = tp.maxDate;
    if (tp.minDate && (!earliestLoadedTransferDate || tp.minDate < earliestLoadedTransferDate)) {
      earliestLoadedTransferDate = tp.minDate;
    }
    for (const ev of tp.events) {
      if (ghostTransferEventSet.has(ev)) continue;
      const [evDate, src, dest, sku, qty, logType, status, effDate] = ev;
      if (evDate) {
        if (!transferMinDate || evDate < transferMinDate) transferMinDate = evDate;
        if (!transferMaxDate || evDate > transferMaxDate) transferMaxDate = evDate;
        if (!earliestLoadedTransferDate || evDate < earliestLoadedTransferDate) {
          earliestLoadedTransferDate = evDate;
        }
        if (qty > 0 && sku) {
          const prevBorn = skuFirstSeenDate.get(sku);
          if (!prevBorn || evDate < prevBorn) skuFirstSeenDate.set(sku, evDate);
        }
      }

      const ageDays = evDate ? diffDaysIso(refDate, evDate) : 9999;
      if (
        qty > 0 &&
        status === 'Received' &&
        effDate &&
        effDate <= refDate &&
        !isSameDayHubReconcile(evDate, src, dest, sku)
      ) {
        const k = `${sku}::${dest}`;
        const prev = lastInbound.get(k);
        if (!prev || effDate > prev) lastInbound.set(k, effDate);
      }
      if (ageDays >= 0 && ageDays <= 400) {
        let list = skuTransferEvents.get(sku);
        if (!list) {
          list = [];
          skuTransferEvents.set(sku, list);
        }
        list.push([evDate, src, dest, qty, logType, status]);

        if (src === 'Warehouse' && dest === 'Marketplace' && !isNonMerchTransferItem(sku, logType)) {
          let mpList = whToMpBySku.get(sku);
          if (!mpList) {
            mpList = [];
            whToMpBySku.set(sku, mpList);
          }
          mpList.push(evDate);
        }
      }

      if (qty > 0 && !isNonMerchTransferItem(sku, logType)) {
        const normLt = normalizeTransferLogType(logType);
        const evYear = evDate ? Number(evDate.slice(0, 4)) : tp.year;
        if (isHubSupplyNode(src) && retailOutletSet.has(dest)) {
          allSupplyEvents.push([evDate, src, dest, sku, qty, normLt, status || 'Received']);
          if (evYear === currentYear) {
            supplyEventsCurr.push([evDate, src, dest, sku, qty, normLt, status || 'Received']);
          } else if (evYear === prevYear) {
            supplyEventsPrev.push([evDate, src, dest, sku, qty, normLt, status || 'Received']);
          }
        } else if (retailOutletSet.has(src) && isHubSupplyNode(dest)) {
          allReturnEvents.push([evDate, src, dest, sku, qty, normLt]);
          if (evYear === currentYear) {
            returnEventsCurr.push([evDate, src, dest, sku, qty, normLt]);
          } else if (evYear === prevYear) {
            returnEventsPrev.push([evDate, src, dest, sku, qty, normLt]);
          }
        }
      }
    }
  }

  // 2. Aggregate Outbound metrics across ALL loaded packs (cross-year rolling safe)
  const skuSalesHistory = new Map<string, Map<string, Array<[string, number]>>>();
  const skuSalesByOutlet = new Map<string, Map<string, number>>();
  const skuLastSale = new Map<string, string>();
  const onlineSalesBySku = new Map<string, Array<[string, number]>>();
  const storeSalesByDateCurr = new Map<string, number>();
  const storeSalesByDateAll = new Map<string, number>();
  const storeSalesByOutletDateAll = new Map<string, Map<string, number>>();
  const storeSalesMonthlyAll: Record<string, number> = {};
  const storeSalesByYear: Record<number, number> = {};
  const storeSalesMonthlyPrev: Record<string, number> = {};
  const storeSalesMonthlyCurr: Record<string, number> = {};
  const salesMonthlyPrev: Record<string, { qty: number; amt: number }> = {};
  const salesMonthlyCurr: Record<string, { qty: number; amt: number }> = {};
  const outletSales: Record<string, { qty_2025: number; amt_2025: number; qty_2026: number; amt_2026: number }> = {};
  const outletSalesSply: Record<string, { qty: number; amt: number }> = {};
  const outletSalesRolling: Record<string, { qty_30d: number; qty_90d: number; qty_12m: number; amt_30d: number; amt_90d: number }> = {};
  const categorySalesCurr: Record<string, Record<string, number>> = {};
  const colorSalesCurr: Record<string, Record<string, number>> = {};
  const allCatSalesCurr: Record<string, number> = {};
  const allColorSalesCurr: Record<string, number> = {};
  const storeCatSalesYtd: Record<string, number> = {};
  const storeCatSales90d: Record<string, number> = {};
  const paperbagUsageRolling: Record<string, { tx_count: number; sales_qty: number }> = {};
  const pbStart90 = addDaysIso(refDate, -89);
  const pbActiveDates = new Set<string>();
  let pbFallbackDays = 0;

  let minSalesDate = preMinSalesDate;
  let maxSalesDate = preMaxSalesDate;
  for (const op of params.outboundPacks) {
    if (op.minDate && (!minSalesDate || op.minDate < minSalesDate)) minSalesDate = op.minDate;
    if (op.maxDate && (!maxSalesDate || op.maxDate > maxSalesDate)) maxSalesDate = op.maxDate;

    // Rolling 90-day paperbag usage (uses paperbagDaily when available)
    if (op.paperbagDaily && Object.keys(op.paperbagDaily).length > 0) {
      for (const [dt, outMap] of Object.entries(op.paperbagDaily)) {
        if (!dt || dt < pbStart90 || dt > refDate) continue;
        pbActiveDates.add(dt);
        for (const [out, pb] of Object.entries(outMap || {})) {
          const cur = paperbagUsageRolling[out] || { tx_count: 0, sales_qty: 0 };
          cur.tx_count += pb.txCount || 0;
          cur.sales_qty += pb.salesQty || 0;
          paperbagUsageRolling[out] = cur;
        }
      }
    } else if (!op.maxDate || op.maxDate >= pbStart90) {
      pbFallbackDays += Math.max(op.activeDays || 0, 1);
      for (const [out, pb] of Object.entries(op.paperbagTx || {})) {
        const cur = paperbagUsageRolling[out] || { tx_count: 0, sales_qty: 0 };
        cur.tx_count += pb.txCount || 0;
        cur.sales_qty += pb.salesQty || 0;
        paperbagUsageRolling[out] = cur;
      }
    }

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
    }

    for (const [dt, out, sku, qty, _amt, macroCat, colorGrp] of op.daily || []) {
      if (!dt || dt > refDate) continue;
      if (!minSalesDate || dt < minSalesDate) minSalesDate = dt;
      if (!maxSalesDate || dt > maxSalesDate) maxSalesDate = dt;
      if (qty > 0 && sku) {
        const prevBorn = skuFirstSeenDate.get(sku);
        if (!prevBorn || dt < prevBorn) skuFirstSeenDate.set(sku, dt);
      }
      const dtYear = Number(dt.slice(0, 4)) || op.year;
      const mStr = dt.slice(5, 7);
      const mKey = dt.slice(0, 7);
      const age = diffDaysIso(refDate, dt);

      if (dtYear === prevYear && dt.slice(5, 10) <= refMonthDay) {
        const sp = outletSalesSply[out] || { qty: 0, amt: 0 };
        sp.qty += qty;
        sp.amt += _amt;
        outletSalesSply[out] = sp;
      }
      if (age >= 0 && age < 365) {
        const rl = outletSalesRolling[out] || { qty_30d: 0, qty_90d: 0, qty_12m: 0, amt_30d: 0, amt_90d: 0 };
        rl.qty_12m += qty;
        if (age < 90) { rl.qty_90d += qty; rl.amt_90d += _amt; }
        if (age < 30) { rl.qty_30d += qty; rl.amt_30d += _amt; }
        outletSalesRolling[out] = rl;
      }

      const includeInMatrix = useRollingEarlyYear ? age >= 0 && age < 90 : dtYear === currentYear;
      if (includeInMatrix) {
        categorySalesCurr[out] = categorySalesCurr[out] || {};
        categorySalesCurr[out][macroCat] = (categorySalesCurr[out][macroCat] || 0) + qty;
        colorSalesCurr[out] = colorSalesCurr[out] || {};
        colorSalesCurr[out][colorGrp] = (colorSalesCurr[out][colorGrp] || 0) + qty;
        allCatSalesCurr[macroCat] = (allCatSalesCurr[macroCat] || 0) + qty;
        allColorSalesCurr[colorGrp] = (allColorSalesCurr[colorGrp] || 0) + qty;
      }

      if (retailOutletSet.has(out)) {
        storeSalesByDateAll.set(dt, (storeSalesByDateAll.get(dt) || 0) + qty);
        storeSalesMonthlyAll[mKey] = (storeSalesMonthlyAll[mKey] || 0) + qty;
        storeSalesByYear[dtYear] = (storeSalesByYear[dtYear] || 0) + qty;
        let odMap = storeSalesByOutletDateAll.get(out);
        if (!odMap) {
          odMap = new Map();
          storeSalesByOutletDateAll.set(out, odMap);
        }
        odMap.set(dt, (odMap.get(dt) || 0) + qty);
        if (age >= 0 && age < 90) {
          storeCatSales90d[macroCat] = (storeCatSales90d[macroCat] || 0) + qty;
        }
        if (dtYear === prevYear) {
          storeSalesMonthlyPrev[mStr] = (storeSalesMonthlyPrev[mStr] || 0) + qty;
        } else if (dtYear === currentYear) {
          storeSalesMonthlyCurr[mStr] = (storeSalesMonthlyCurr[mStr] || 0) + qty;
          storeSalesByDateCurr.set(dt, (storeSalesByDateCurr.get(dt) || 0) + qty);
          storeCatSalesYtd[macroCat] = (storeCatSalesYtd[macroCat] || 0) + qty;
        }
      } else if (onlineChannelSet.has(out) && age <= 400) {
        let onArr = onlineSalesBySku.get(sku);
        if (!onArr) {
          onArr = [];
          onlineSalesBySku.set(sku, onArr);
        }
        onArr.push([dt, qty]);
      }

      if (age <= 400) {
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
      }

      if (age <= 365) {
        let byOutSum = skuSalesByOutlet.get(sku);
        if (!byOutSum) {
          byOutSum = new Map();
          skuSalesByOutlet.set(sku, byOutSum);
        }
        byOutSum.set(out, (byOutSum.get(out) || 0) + qty);
      }

      const lastK = `${sku}::${out}`;
      const prevDt = skuLastSale.get(lastK);
      if (!prevDt || dt > prevDt) skuLastSale.set(lastK, dt);
    }
  }

  const historyStartDate = earliestLoadedTransferDate || minSalesDate || `${Math.max(2020, prevYear - 1)}-01-01`;
  const historySpanDays = Math.max(90, diffDaysIso(refDate, historyStartDate));
  const yearStartIso = `${currentYear}-01-01`;
  const twStart = addDaysIso(refDate, -6);
  const lwStart = addDaysIso(refDate, -13);
  const lwEnd = addDaysIso(refDate, -7);
  const mtdStart = `${refDate.slice(0, 7)}-01`;
  const effectivePbDays = Math.max(pbActiveDates.size + pbFallbackDays, 1);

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
          if (dt >= yearStartIso && dt <= refDate) {
            salesYtd[out] = (salesYtd[out] || 0) + q;
          }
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

    const relevantOutlets = new Set([...Object.keys(stks), ...Object.keys(salesYtd), ...Object.keys(salesL60)]);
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

    if (totStk > 0 || totL60 > 0 || totSls > 0) {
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
      cluster: effectiveClusters[sname] || 'Other',
      ...sdata,
      wow_growth_pct: sWow,
      categories: categoriesDict,
      colors: colorsSummary,
    };
  }

  // 5. Dispatched (OTW) Active Detection + Ghost-Dispatched Guard (cross-year safe)
  const getDestType = (name: string): DispatchedItemRow['destination_type'] => {
    if (name === DEALPOS_WH1_ONLINE) return 'WH1_Online';
    if (name === DEALPOS_WH2_BUFFER) return 'WH2_Buffer';
    if (retailOutletSet.has(name)) return 'Fisik';
    return 'Lainnya';
  };

  const recTrNumsGlobal = new Set<string>();
  const recDatesGlobal = new Map<string, string[]>();
  const rawDispatchedCandidates: Array<[string, string, string, string, number, string, string, string]> = [];
  const rawPaperbagDispatchedCandidates: Array<[string, string, string, string, number, string, string, string, 'kecil' | 'besar' | 'other']> = [];

  for (const tp of params.transferPacks) {
    if (tp.year !== currentYear && tp.year !== prevYear) continue;
    for (const ev of tp.events) {
      const [evDate, src, dest, sku, qty, logType, status, effDate, trNum] = ev;
      if (!evDate || qty <= 0) continue;
      if (status === 'Received') {
        if (trNum) recTrNumsGlobal.add(trNum);
        const rk = `${src}|${dest}|${sku}|${qty}`;
        let list = recDatesGlobal.get(rk);
        if (!list) {
          list = [];
          recDatesGlobal.set(rk, list);
        }
        list.push(evDate);
      } else if (String(status || '').startsWith('Dispatched')) {
        const age = diffDaysIso(refDate, evDate);
        if (age < 0 || age > OVERDUE_DISPATCHED_MAX_DAYS) continue;
        const pbKind = classifyPaperbagTransfer(sku, logType);
        if (pbKind) {
          rawPaperbagDispatchedCandidates.push([evDate, src, dest, sku, qty, normalizeTransferLogType(logType), effDate || evDate, trNum || '', pbKind]);
        } else if (!isNonMerchTransferItem(sku, logType)) {
          rawDispatchedCandidates.push([evDate, src, dest, sku, qty, normalizeTransferLogType(logType), effDate || evDate, trNum || '']);
        }
      }
    }
  }

  // Sort received dates ascending for deterministic matching
  for (const list of recDatesGlobal.values()) {
    list.sort();
  }
  const usedRecGlobal = new Map<string, Set<number>>();
  let dispatchedGhostsCount = 0;
  let dispatchedGhostsQty = 0;

  const dispatchedInBySkuDest = new Map<string, number>();
  const dispatchedInByOutlet: Record<string, number> = {};
  const dispatchedInBySku = new Map<string, Record<string, number>>();
  const dispatchedAggMap = new Map<string, DispatchedItemRow>();
  const dispatchedDestAcc = new Map<
    string,
    {
      destType: DispatchedItemRow['destination_type'];
      cluster: string;
      activeQty: number;
      activeSkuSet: Set<string>;
      fromWh2: number;
      fromWh1: number;
      fromStore: number;
      fromOther: number;
      overdueQty: number;
      oldestDate: string;
    }
  >();

  const activeDispSkusAll = new Set<string>();
  const overdueDispSkusAll = new Set<string>();
  let activeDispTotalQty = 0;
  let activeDispToStoreQty = 0;
  let activeDispToWh1Qty = 0;
  let activeDispToWh2Qty = 0;
  let overdueDispTotalQty = 0;

  rawDispatchedCandidates.sort((a, b) => a[0].localeCompare(b[0]));
  for (const [evDate, src, dest, sku, qty, normLt, effDate, trNum] of rawDispatchedCandidates) {
    let isGhost = false;
    if (trNum && recTrNumsGlobal.has(trNum)) {
      isGhost = true;
    } else {
      const rk = `${src}|${dest}|${sku}|${qty}`;
      const rDates = recDatesGlobal.get(rk);
      if (rDates) {
        let used = usedRecGlobal.get(rk);
        if (!used) {
          used = new Set();
          usedRecGlobal.set(rk, used);
        }
        for (let idx = 0; idx < rDates.length; idx++) {
          if (used.has(idx)) continue;
          const gap = diffDaysIso(rDates[idx], evDate);
          if (gap >= 0 && gap <= ACTIVE_DISPATCHED_WINDOW_DAYS) {
            used.add(idx);
            isGhost = true;
            break;
          }
        }
      }
    }
    if (isGhost) {
      dispatchedGhostsCount += 1;
      dispatchedGhostsQty += qty;
      continue;
    }

    const age = diffDaysIso(refDate, evDate);
    const isActiveWindow = age <= ACTIVE_DISPATCHED_WINDOW_DAYS;
    const destType = getDestType(dest);
    const destCluster =
      destType === 'WH1_Online'
        ? 'WH 1 · Online'
        : destType === 'WH2_Buffer'
          ? 'WH 2 · Buffer'
          : effectiveClusters[dest] || 'Other';

    const invMeta = params.inventoryPack.items[sku];
    const aggKey = `${evDate}|${src}|${dest}|${sku}|${normLt}`;
    const existingRow = dispatchedAggMap.get(aggKey);
    if (existingRow) {
      existingRow.qty += qty;
    } else {
      dispatchedAggMap.set(aggKey, {
        dispatch_date: evDate,
        estimated_arrival: effDate,
        age_days: age,
        is_active_window: isActiveWindow,
        source: src,
        destination: dest,
        destination_type: destType,
        destination_cluster: destCluster,
        sku,
        product_name: invMeta?.product || sku,
        variant: invMeta?.variant || '',
        macro_category: invMeta?.macroCategory || 'LAINNYA',
        qty,
        log_type: normLt,
        item_group: 'merch',
      });
    }

    let dAcc = dispatchedDestAcc.get(dest);
    if (!dAcc) {
      dAcc = {
        destType,
        cluster: destCluster,
        activeQty: 0,
        activeSkuSet: new Set(),
        fromWh2: 0,
        fromWh1: 0,
        fromStore: 0,
        fromOther: 0,
        overdueQty: 0,
        oldestDate: '',
      };
      dispatchedDestAcc.set(dest, dAcc);
    }

    if (isActiveWindow) {
      activeDispTotalQty += qty;
      activeDispSkusAll.add(sku);
      if (destType === 'Fisik') activeDispToStoreQty += qty;
      else if (destType === 'WH1_Online') activeDispToWh1Qty += qty;
      else if (destType === 'WH2_Buffer') activeDispToWh2Qty += qty;

      const skDestKey = `${sku}::${dest}`;
      dispatchedInBySkuDest.set(skDestKey, (dispatchedInBySkuDest.get(skDestKey) || 0) + qty);
      dispatchedInByOutlet[dest] = (dispatchedInByOutlet[dest] || 0) + qty;
      let perSkuDest = dispatchedInBySku.get(sku);
      if (!perSkuDest) {
        perSkuDest = {};
        dispatchedInBySku.set(sku, perSkuDest);
      }
      perSkuDest[dest] = (perSkuDest[dest] || 0) + qty;

      dAcc.activeQty += qty;
      dAcc.activeSkuSet.add(sku);
      if (src === DEALPOS_WH2_BUFFER) dAcc.fromWh2 += qty;
      else if (src === DEALPOS_WH1_ONLINE) dAcc.fromWh1 += qty;
      else if (retailOutletSet.has(src)) dAcc.fromStore += qty;
      else dAcc.fromOther += qty;
      if (!dAcc.oldestDate || evDate < dAcc.oldestDate) dAcc.oldestDate = evDate;
    } else {
      overdueDispTotalQty += qty;
      overdueDispSkusAll.add(sku);
      dAcc.overdueQty += qty;
    }
  }

  // Process Paperbag Dispatched separately (Ghost-Dispatched Guard; does NOT pollute merchandise totals)
  const pbDispatchedKecil: Record<string, number> = {};
  const pbDispatchedBesar: Record<string, number> = {};
  const pbDispatchedTotal: Record<string, number> = {};
  let paperbagActiveQty = 0;
  let paperbagActiveLines = 0;
  let paperbagOverdueQty = 0;

  rawPaperbagDispatchedCandidates.sort((a, b) => a[0].localeCompare(b[0]));
  for (const [evDate, src, dest, sku, qty, normLt, effDate, trNum, pbKind] of rawPaperbagDispatchedCandidates) {
    let isGhost = false;
    if (trNum && recTrNumsGlobal.has(trNum)) {
      isGhost = true;
    } else {
      const rk = `${src}|${dest}|${sku}|${qty}`;
      const rDates = recDatesGlobal.get(rk);
      if (rDates) {
        let used = usedRecGlobal.get(rk);
        if (!used) {
          used = new Set();
          usedRecGlobal.set(rk, used);
        }
        for (let idx = 0; idx < rDates.length; idx++) {
          if (used.has(idx)) continue;
          const gap = diffDaysIso(rDates[idx], evDate);
          if (gap >= 0 && gap <= ACTIVE_DISPATCHED_WINDOW_DAYS) {
            used.add(idx);
            isGhost = true;
            break;
          }
        }
      }
    }
    if (isGhost) {
      dispatchedGhostsCount += 1;
      dispatchedGhostsQty += qty;
      continue;
    }

    const age = diffDaysIso(refDate, evDate);
    const isActiveWindow = age <= ACTIVE_DISPATCHED_WINDOW_DAYS;
    const destType = getDestType(dest);
    const destCluster =
      destType === 'WH1_Online'
        ? 'WH 1 · Online'
        : destType === 'WH2_Buffer'
          ? 'WH 2 · Buffer'
          : effectiveClusters[dest] || 'Other';

    const aggKey = `PB|${evDate}|${src}|${dest}|${sku}|${normLt}`;
    const existingRow = dispatchedAggMap.get(aggKey);
    if (existingRow) {
      existingRow.qty += qty;
    } else {
      dispatchedAggMap.set(aggKey, {
        dispatch_date: evDate,
        estimated_arrival: effDate,
        age_days: age,
        is_active_window: isActiveWindow,
        source: src,
        destination: dest,
        destination_type: destType,
        destination_cluster: destCluster,
        sku,
        product_name: pbKind === 'kecil' ? 'Paperbag Kecil' : pbKind === 'besar' ? 'Paperbag Besar' : 'Paperbag',
        variant: pbKind === 'kecil' ? 'Kecil' : pbKind === 'besar' ? 'Besar' : '',
        macro_category: 'PAPERBAG',
        qty,
        log_type: normLt,
        item_group: 'paperbag',
        paperbag_kind: pbKind,
      });
    }

    if (isActiveWindow) {
      paperbagActiveQty += qty;
      paperbagActiveLines += 1;
      if (pbKind === 'kecil') pbDispatchedKecil[dest] = (pbDispatchedKecil[dest] || 0) + qty;
      else if (pbKind === 'besar') pbDispatchedBesar[dest] = (pbDispatchedBesar[dest] || 0) + qty;
      pbDispatchedTotal[dest] = (pbDispatchedTotal[dest] || 0) + qty;
    } else {
      paperbagOverdueQty += qty;
    }
  }

  const dispatchedItems: DispatchedItemRow[] = Array.from(dispatchedAggMap.values()).sort(
    (a, b) => b.age_days - a.age_days || b.qty - a.qty || a.sku.localeCompare(b.sku)
  );
  const dispatchedByDestination: DispatchedDestinationSummary[] = Array.from(dispatchedDestAcc.entries())
    .map(([destination, a]) => ({
      destination,
      destination_type: a.destType,
      cluster: a.cluster,
      active_qty: a.activeQty,
      active_skus: a.activeSkuSet.size,
      from_wh2_qty: a.fromWh2,
      from_wh1_qty: a.fromWh1,
      from_store_qty: a.fromStore,
      from_other_qty: a.fromOther,
      overdue_qty: a.overdueQty,
      oldest_dispatch_date: a.oldestDate,
    }))
    .sort((a, b) => b.active_qty - a.active_qty || b.overdue_qty - a.overdue_qty);

  const dispatchedInventory: DispatchedInventorySummary = {
    reference_date: refDate,
    active_window_days: ACTIVE_DISPATCHED_WINDOW_DAYS,
    overdue_max_days: OVERDUE_DISPATCHED_MAX_DAYS,
    active_total_qty: activeDispTotalQty,
    active_total_skus: activeDispSkusAll.size,
    active_to_store_qty: activeDispToStoreQty,
    active_to_wh1_qty: activeDispToWh1Qty,
    active_to_wh2_qty: activeDispToWh2Qty,
    overdue_total_qty: overdueDispTotalQty,
    overdue_total_skus: overdueDispSkusAll.size,
    ghosts_filtered_count: dispatchedGhostsCount,
    ghosts_filtered_qty: dispatchedGhostsQty,
    paperbag_active_qty: paperbagActiveQty,
    paperbag_active_lines: paperbagActiveLines,
    paperbag_overdue_qty: paperbagOverdueQty,
    by_destination: dispatchedByDestination,
    items: dispatchedItems,
  };

  // Attach dispatched_in maps onto activeCatalog entries
  for (const entry of activeCatalog) {
    const perDest = dispatchedInBySku.get(entry.sku);
    if (perDest) {
      entry.dispatched_in = perDest;
      entry.tot_dispatched_in = Object.values(perDest).reduce((a, b) => a + b, 0);
    }
  }

  // 5B. Four-Pass Dual-Warehouse Balancing & Pull Engine
  // Pass 1: Replenish WH 1 (Marketplace / Online Fast-Moving) <- #1 WH 2 Buffer, #2 Store Fisik
  // Pass 2: Supply Store Fisik <- #1 WH 2 Buffer, #2 Fallback WH 1 Surplus (anti-roundtrip)
  // Pass 3: Inter-Store Balancing (sisa net_need)
  // Pass 4: Pull Slow/Dead Stock -> WH 2 (Warehouse / Buffer) dari Store Fisik & WH 1
  const TARGET_DAYS = 21;
  const rebalancingRecs: BalancingRecommendation[] = [];
  const pullRecs: BalancingRecommendation[] = [];
  const replenishMpRecs: BalancingRecommendation[] = [];
  const replenishWh1Recs: BalancingRecommendation[] = [];
  const storeSkuDeficitNow: Record<string, number> = {};
  const skuHealthStats: Record<string, { healthy: number; overstock: number; stockout: number; dead: number; fresh: number }> = {};
  for (const o of effectiveRetailOutlets) {
    skuHealthStats[o] = { healthy: 0, overstock: 0, stockout: 0, dead: 0, fresh: 0 };
    storeSkuDeficitNow[o] = 0;
  }

  let supplyStoreFromWh2Qty = 0;
  let supplyStoreFromWh1Qty = 0;
  let replenishWh1FromWh2Qty = 0;
  let replenishWh1FromStoreQty = 0;
  let pullToWh2FromStoreQty = 0;
  let pullToWh2FromWh1Qty = 0;

  const buildOutletBasis = (sku: string, out: string, m: any) => {
    const recs = skuSalesHistory.get(sku)?.get(out) || [];
    const s60 = recs.reduce((sum, [dt, q]) => {
      const a = diffDaysIso(refDate, dt);
      return a >= 0 && a < 60 ? sum + q : sum;
    }, 0);
    return {
      outlet: out,
      cluster: effectiveClusters[out] || 'Other',
      stock: m.stock_initial,
      static_stock: m.stock_initial,
      dispatched_in: m.dispatched_in || 0,
      effective_stock: m.effective_stock_initial ?? m.stock_initial,
      sales_30: m.sales_recent,
      sales_60: s60,
      sales_total: skuSalesByOutlet.get(sku)?.get(out) || 0,
      daily_velocity: Math.round(m.daily_velocity * 1000) / 1000,
      doi: m.doi < 999 ? Math.round(m.doi * 10) / 10 : 999,
      target_stock: m.target_stock,
      net_need: m.target_stock - (m.effective_stock_initial ?? m.stock_initial),
      last_inbound: lastInbound.get(`${sku}::${out}`) || '',
      last_sale: skuLastSale.get(`${sku}::${out}`) || '',
      days_since_movement: m.days_since_movement,
      age_estimated: Boolean(m.age_estimated),
      age_capped_by_release: Boolean(m.age_capped_by_release),
      age_anchor_type: m.age_anchor_type || 'no_history',
      age_anchor_date: m.age_anchor_date || '',
      age_basis_text: m.age_basis_text || '',
      history_window_start: historyStartDate,
    };
  };

  for (const [sku, invData] of Object.entries(params.inventoryPack.items)) {
    const { product: productName, category, stocks, variant, macroCategory: macroCat, colorGroup: colorGrp, price } = invData;
    const retailStocks: Record<string, number> = {};
    let totalRetailStock = 0;
    let totalRetailDispatched = 0;
    for (const out of effectiveRetailOutlets) {
      const q = Math.max(0, stocks[out] || 0);
      const d = dispatchedInBySkuDest.get(`${sku}::${out}`) || 0;
      retailStocks[out] = q;
      totalRetailStock += q;
      totalRetailDispatched += d;
    }

    const wh2Static = Math.max(0, stocks[DEALPOS_WH2_BUFFER] || 0);
    const wh2DispatchedIn = dispatchedInBySkuDest.get(`${sku}::${DEALPOS_WH2_BUFFER}`) || 0;
    const wh1Static = Math.max(0, stocks[DEALPOS_WH1_ONLINE] || 0);
    const wh1DispatchedIn = dispatchedInBySkuDest.get(`${sku}::${DEALPOS_WH1_ONLINE}`) || 0;
    const wh1Effective = wh1Static + wh1DispatchedIn;

    const outSalesMap = skuSalesByOutlet.get(sku);
    let totalCompanySales = 0;
    if (outSalesMap) {
      for (const q of outSalesMap.values()) totalCompanySales += q;
    }
    let recentCompanySales60 = 0;
    const skuHistMap = skuSalesHistory.get(sku);
    if (skuHistMap) {
      for (const recs of skuHistMap.values()) {
        for (const [dt, q] of recs) {
          const a = diffDaysIso(refDate, dt);
          if (a >= 0 && a < 60) recentCompanySales60 += q;
        }
      }
    }
    const skuBorn = skuFirstSeenDate.get(sku) || '';
    const skuFallbackStart = skuBorn && skuBorn > historyStartDate ? skuBorn : historyStartDate;
    if (
      totalRetailStock === 0 &&
      totalRetailDispatched === 0 &&
      wh1Static === 0 &&
      wh1DispatchedIn === 0 &&
      wh2Static === 0 &&
      wh2DispatchedIn === 0 &&
      totalCompanySales === 0
    ) {
      continue;
    }

    const siblingSkus = productVariantsMap.get(productName) || [sku];
    const varUpper = variant.toUpperCase().trim();
    const isFreeSize = ['DEFAULT', 'ALL SIZE', 'ONE SIZE', 'FREE SIZE', ''].includes(varUpper);

    const onlineByChannel60: Record<string, number> = {};
    let onlineSales30 = 0;
    let onlineSalesRecent = 0;
    let onlineSalesTotal = 0;
    let onlineLastSale = '';
    for (const ch of effectiveOnlineChannels) {
      const chRecs = skuSalesHistory.get(sku)?.get(ch) || [];
      let c60 = 0;
      for (const [dt, q] of chRecs) {
        const age = diffDaysIso(refDate, dt);
        if (age >= 0 && age < 60) c60 += q;
        if (age >= 0 && age < 30) onlineSales30 += q;
        onlineSalesTotal += q;
      }
      onlineSalesRecent += c60;
      if (c60 > 0) onlineByChannel60[ch] = c60;
      const ls = skuLastSale.get(`${sku}::${ch}`) || '';
      if (ls && (!onlineLastSale || ls > onlineLastSale)) onlineLastSale = ls;
    }

    const wh1LastIn = lastInbound.get(`${sku}::${DEALPOS_WH1_ONLINE}`) || '';
    const wh1Anchor = wh1LastIn && onlineLastSale ? (wh1LastIn > onlineLastSale ? wh1LastIn : onlineLastSale) : wh1LastIn || onlineLastSale;
    const wh1AgeEstimated = !wh1Anchor;
    const wh1AgeCappedByRelease = Boolean(wh1AgeEstimated && skuBorn && skuBorn > historyStartDate);
    const wh1AgeAnchorType = wh1LastIn && (!onlineLastSale || wh1LastIn >= onlineLastSale)
      ? 'inbound'
      : onlineLastSale
        ? 'sale'
        : 'no_history';
    const wh1DaysSince = wh1Anchor
      ? Math.max(1, diffDaysIso(refDate, wh1Anchor))
      : Math.max(1, diffDaysIso(refDate, skuFallbackStart));
    const wh1AgeBasisText = wh1AgeEstimated
      ? wh1AgeCappedByRelease
        ? `Belum ada data masuk WH 1 · SKU rilis ${formatDateDisplayShort(skuBorn)}`
        : `Tanpa transfer/jual sejak ${formatDateDisplayShort(historyStartDate)}`
      : wh1AgeAnchorType === 'inbound'
        ? `Masuk ${formatDateDisplayShort(wh1LastIn)}`
        : `Terjual ${formatDateDisplayShort(onlineLastSale)}`;
    const wh1InboundDateStr = wh1LastIn
      ? formatDateDisplayShort(wh1LastIn)
      : `Arsip ${formatDateDisplayShort(skuFallbackStart)}`;

    const wh2LastIn = lastInbound.get(`${sku}::${DEALPOS_WH2_BUFFER}`) || '';
    const wh2InboundDateStr = wh2LastIn
      ? formatDateDisplayShort(wh2LastIn)
      : `Arsip ${formatDateDisplayShort(skuFallbackStart)}`;

    const onlineDailyVelocity = 0.6 * (onlineSales30 / 30) + 0.4 * (onlineSalesRecent / 60);
    const targetWh1 = onlineSalesRecent > 0 ? Math.max(5, Math.ceil(onlineDailyVelocity * TARGET_DAYS)) : 0;
    let wh1Deficit = Math.max(0, targetWh1 - wh1Effective);
    const wh1Safety = onlineSalesRecent > 0 ? Math.max(3, Math.ceil(onlineDailyVelocity * 14)) : wh1DaysSince <= 30 ? 3 : 0;

    const wh1Basis = {
      outlet: DEALPOS_WH1_ONLINE,
      label: 'WH 1 · Online',
      stock: wh1Static,
      static_stock: wh1Static,
      dispatched_in: wh1DispatchedIn,
      effective_stock: wh1Effective,
      marketplace_stock: wh1Static,
      gudang_stock: wh2Static,
      sales_30: onlineSales30,
      sales_60: onlineSalesRecent,
      sales_total: onlineSalesTotal,
      daily_velocity: Math.round(onlineDailyVelocity * 1000) / 1000,
      doi: onlineDailyVelocity > 0 ? Math.round((wh1Effective / onlineDailyVelocity) * 10) / 10 : 999,
      target_stock: targetWh1,
      safety_stock: wh1Safety,
      net_need: wh1Deficit,
      last_inbound: wh1LastIn,
      last_sale: onlineLastSale,
      days_since_movement: wh1DaysSince,
      age_estimated: wh1AgeEstimated,
      age_capped_by_release: wh1AgeCappedByRelease,
      age_anchor_type: wh1AgeAnchorType,
      age_anchor_date: wh1Anchor || '',
      age_basis_text: wh1AgeBasisText,
      history_window_start: historyStartDate,
      by_channel: onlineByChannel60,
    };

    const wh2Basis = {
      outlet: DEALPOS_WH2_BUFFER,
      label: 'WH 2 · Buffer',
      stock: wh2Static,
      static_stock: wh2Static,
      dispatched_in: wh2DispatchedIn,
      effective_stock: wh2Static + wh2DispatchedIn,
      last_inbound: wh2LastIn,
    };

    const outletMetrics: Record<string, any> = {};
    let totalActiveStoreNeed = 0;
    for (const out of effectiveRetailOutlets) {
      const staticStk = retailStocks[out];
      const dispIn = dispatchedInBySkuDest.get(`${sku}::${out}`) || 0;
      const effStk = staticStk + dispIn;
      const inDt = lastInbound.get(`${sku}::${out}`) || '';
      const saleDt = skuLastSale.get(`${sku}::${out}`) || '';
      const activeAnchor = inDt && saleDt ? (inDt > saleDt ? inDt : saleDt) : inDt || saleDt;
      const ageEstimated = !activeAnchor;
      const ageCappedByRelease = Boolean(ageEstimated && skuBorn && skuBorn > historyStartDate);
      const ageAnchorType = inDt && (!saleDt || inDt >= saleDt)
        ? 'inbound'
        : saleDt
          ? 'sale'
          : 'no_history';
      const daysSince = activeAnchor
        ? Math.max(1, diffDaysIso(refDate, activeAnchor))
        : Math.max(1, diffDaysIso(refDate, skuFallbackStart));
      const ageBasisText = ageEstimated
        ? ageCappedByRelease
          ? `Belum ada data masuk toko · SKU rilis ${formatDateDisplayShort(skuBorn)}`
          : `Tanpa transfer/jual sejak ${formatDateDisplayShort(historyStartDate)}`
        : ageAnchorType === 'inbound'
          ? `Masuk ${formatDateDisplayShort(inDt)}`
          : `Terjual ${formatDateDisplayShort(saleDt)}`;
      const inboundDateStr = inDt
        ? formatDateDisplayShort(inDt)
        : `Arsip ${formatDateDisplayShort(skuFallbackStart)}`;

      const recs = skuSalesHistory.get(sku)?.get(out) || [];
      let salesRecent = 0;
      let sales60 = 0;
      for (const [dt, q] of recs) {
        const age = diffDaysIso(refDate, dt);
        if (age >= 0 && age < 30) salesRecent += q;
        if (age >= 0 && age < 60) sales60 += q;
      }
      const dailyVel = salesRecent / 30;

      let isBroken = false;
      if (!isFreeSize && staticStk === 1 && dispIn === 0 && daysSince >= 30) {
        const siblingSum = siblingSkus.reduce(
          (acc, s) => (s === sku ? acc : acc + Math.max(0, params.inventoryPack.items[s]?.stocks[out] || 0)),
          0
        );
        if (siblingSum === 0) isBroken = true;
      }

      const doi = dailyVel > 0 ? effStk / dailyVel : effStk > 0 ? 999 : 0;
      let targetStock = Math.round(dailyVel * TARGET_DAYS);
      if (dailyVel > 0 && targetStock < 1) targetStock = 1;
      const netNeed = targetStock - effStk;

      outletMetrics[out] = {
        stock: staticStk,
        stock_initial: staticStk,
        dispatched_in: dispIn,
        effective_stock: effStk,
        effective_stock_initial: effStk,
        received_alloc: 0,
        days_since_movement: daysSince,
        age_estimated: ageEstimated,
        age_capped_by_release: ageCappedByRelease,
        age_anchor_type: ageAnchorType,
        age_anchor_date: activeAnchor || '',
        age_basis_text: ageBasisText,
        inbound_date_str: inboundDateStr,
        daily_velocity: dailyVel,
        sales_recent: salesRecent,
        sales_60: sales60,
        doi,
        target_stock: targetStock,
        net_need: netNeed,
        is_broken: isBroken,
        cluster: effectiveClusters[out] || 'Other',
      };

      const stHealth = skuHealthStats[out];
      if (!closedStores.has(out) && netNeed > 0) {
        storeSkuDeficitNow[out] = (storeSkuDeficitNow[out] || 0) + netNeed;
        totalActiveStoreNeed += netNeed;
      }
      const daysSinceInbound = inDt ? Math.max(1, diffDaysIso(refDate, inDt)) : 9999;
      if ((staticStk === 0 && dispIn > 0) || (effStk > 0 && daysSinceInbound <= 21)) {
        stHealth.fresh += 1;
        stHealth.healthy += 1;
      } else if (effStk === 0 && (sales60 > 0 || (wh2Static + wh1Static > 0 && recentCompanySales60 >= 5))) {
        stHealth.stockout += 1;
      } else if (effStk > 0 && daysSince >= 60 && salesRecent === 0) {
        stHealth.dead += 1;
      } else if (effStk > 0 && doi > 60) {
        stHealth.overstock += 1;
      } else if (effStk > 0) {
        stHealth.healthy += 1;
      }
    }

    let wh2Available = wh2Static;
    let wh1ReplenishedQty = 0;
    let wh1AllocatedToStoreQty = 0;

    // -------------------------------------------------------------------------
    // PASS 1: Replenish WH 1 (Marketplace / Online Fast-Moving)
    // -------------------------------------------------------------------------
    if (wh1Deficit > 0) {
      // 1A: Prioritas #1 — WH 2 (Warehouse Buffer) -> WH 1 (Marketplace Online)
      if (wh2Available > 0) {
        let allocWh1FromWh2 = 0;
        if (wh2Available >= wh1Deficit + totalActiveStoreNeed) {
          allocWh1FromWh2 = wh1Deficit;
        } else {
          const totalReq = wh1Deficit + totalActiveStoreNeed;
          let share = Math.round((wh2Available * wh1Deficit) / Math.max(1, totalReq));
          if (wh1Effective <= 2) share = Math.max(1, share);
          allocWh1FromWh2 = Math.min(wh1Deficit, wh2Available, share);
        }
        if (allocWh1FromWh2 > 0) {
          const otwNote = wh1DispatchedIn > 0 ? ` (termasuk +${wh1DispatchedIn} OTW)` : '';
          replenishWh1Recs.push({
            sku,
            product_name: productName,
            variant,
            category,
            macro_category: macroCat,
            color_group: colorGrp,
            price,
            donor_outlet: DEALPOS_WH2_BUFFER,
            donor_cluster: 'WH 2 · Buffer',
            donor_days_on_shelf: 0,
            donor_inbound_date: wh2InboundDateStr,
            donor_inbound_iso: wh2LastIn,
            receiver_outlet: DEALPOS_WH1_ONLINE,
            receiver_cluster: 'WH 1 · Online',
            receiver_days_on_shelf: wh1DaysSince,
            receiver_inbound_iso: wh1LastIn,
            quantity: allocWh1FromWh2,
            priority: wh1Effective <= 2 && onlineSalesRecent >= 3 ? '🚨 High: Stockout WH 1 (dari WH 2)' : 'Medium: Replenish WH 1 (dari WH 2)',
            reason: `Stok efektif WH 1 (Marketplace) ${wh1Effective} pcs${otwNote} di bawah target 21 hr (${targetWh1} pcs, jual ${onlineSalesRecent} pcs/60 hr). Diisi dari WH 2 Buffer (ready ${wh2Static} pcs).`,
            route_type: 'Replenish WH 2 → WH 1 (Online)',
            basis: {
              kind: 'replenish_wh1',
              source_hub: 'WH2',
              donor: { outlet: DEALPOS_WH2_BUFFER, cluster: 'WH 2 · Buffer', stock: wh2Static, static_stock: wh2Static, dispatched_in: wh2DispatchedIn, effective_stock: wh2Static + wh2DispatchedIn },
              receiver: { ...wh1Basis },
              online: wh1Basis,
              wh1: wh1Basis,
              wh2: wh2Basis,
              target_days: TARGET_DAYS,
            },
          });
          wh2Available -= allocWh1FromWh2;
          wh1Deficit -= allocWh1FromWh2;
          wh1ReplenishedQty += allocWh1FromWh2;
          replenishWh1FromWh2Qty += allocWh1FromWh2;
        }
      }

      // 1B: Prioritas #2 — Fallback Store Fisik -> WH 1 (Marketplace Online)
      if (wh1Deficit > 0) {
        const pullStoreCandidates = effectiveRetailOutlets
          .filter((out) => !closedStores.has(out))
          .map((out) => ({ out, m: outletMetrics[out], cluster: effectiveClusters[out] || 'Jabodetabek' }))
          .filter(({ m, cluster }) => {
            if (m.dispatched_in > 0) return false;
            if (cluster === 'Jabodetabek') {
              return m.days_since_movement > 30 && m.daily_velocity <= 0.05 && m.stock >= 4;
            }
            return wh1Effective <= 2 && onlineSalesRecent >= 5 && m.days_since_movement >= 45 && m.sales_recent === 0 && m.stock >= 3;
          })
          .sort((a, b) => {
            const aJabo = a.cluster === 'Jabodetabek' ? 0 : 1;
            const bJabo = b.cluster === 'Jabodetabek' ? 0 : 1;
            return aJabo - bJabo || b.m.days_since_movement - a.m.days_since_movement || b.m.stock - a.m.stock;
          });

        for (const cand of pullStoreCandidates) {
          if (wh1Deficit <= 0) break;
          const canPull = Math.min(wh1Deficit, cand.m.stock - 2);
          if (canPull <= 0) continue;
          const isJabo = cand.cluster === 'Jabodetabek';
          const otwNote = wh1DispatchedIn > 0 ? ` (+${wh1DispatchedIn} OTW)` : '';
          replenishWh1Recs.push({
            sku,
            product_name: productName,
            variant,
            category,
            macro_category: macroCat,
            color_group: colorGrp,
            price,
            donor_outlet: cand.out,
            donor_cluster: cand.cluster,
            donor_days_on_shelf: cand.m.days_since_movement,
            donor_inbound_date: cand.m.inbound_date_str,
            donor_inbound_iso: lastInbound.get(`${sku}::${cand.out}`) || '',
            receiver_outlet: DEALPOS_WH1_ONLINE,
            receiver_cluster: 'WH 1 · Online',
            receiver_days_on_shelf: wh1DaysSince,
            receiver_inbound_iso: wh1LastIn,
            quantity: canPull,
            priority: wh1Effective <= 2 && onlineSalesRecent >= 3 ? 'Urgent: Tarik Store → WH 1' : 'Medium: Tarik Store → WH 1',
            reason: `Fallback setelah WH 2: WH 1 efektif ${wh1Effective} pcs${otwNote} (target ${targetWh1}, jual online ${onlineSalesRecent}/60 hr). Tarik surplus ${isJabo ? 'Jabodetabek' : 'cross-cluster'} dari ${cand.out} (${cand.m.stock} pcs, ${cand.m.days_since_movement} hr di rak).`,
            route_type: isJabo ? 'Replenish Store → WH 1 (Intra)' : 'Replenish Store → WH 1 (Cross)',
            basis: {
              kind: 'replenish_wh1',
              source_hub: 'STORE',
              donor: buildOutletBasis(sku, cand.out, cand.m),
              receiver: { ...wh1Basis },
              online: wh1Basis,
              wh1: wh1Basis,
              wh2: wh2Basis,
              target_days: TARGET_DAYS,
            },
          });
          wh1Deficit -= canPull;
          cand.m.stock -= canPull;
          wh1ReplenishedQty += canPull;
          replenishWh1FromStoreQty += canPull;
        }
      }
    }

    // -------------------------------------------------------------------------
    // PASS 2: Supply ke Store Fisik (#1 WH 2 Buffer -> #2 Fallback WH 1 Surplus)
    // -------------------------------------------------------------------------
    const storeSupplyCandidates = effectiveRetailOutlets
      .filter((out) => !closedStores.has(out))
      .map((out) => {
        const m = outletMetrics[out];
        return {
          out,
          m,
          need: m.net_need,
          eff: m.effective_stock,
          dailyVel: m.daily_velocity,
          storeSales60: m.sales_60,
          isJabo: effectiveClusters[out] === 'Jabodetabek' ? 1 : 0,
        };
      })
      .filter((c) => c.need > 0 || (c.eff === 0 && c.storeSales60 >= 1))
      .sort((a, b) => {
        const aOut = a.eff === 0 ? 0 : 1;
        const bOut = b.eff === 0 ? 0 : 1;
        return aOut - bOut || b.dailyVel - a.dailyVel || b.need - a.need || b.isJabo - a.isJabo || b.storeSales60 - a.storeSales60;
      });

    // 2A: Prioritas #1 — WH 2 (Warehouse Buffer) -> Store Fisik
    if (wh2Available > 0 && storeSupplyCandidates.length > 0) {
      for (const c of storeSupplyCandidates) {
        if (wh2Available <= 0) break;
        const curNeed = Math.max(0, c.m.net_need);
        if (curNeed <= 0 && !(c.m.effective_stock === 0 && c.storeSales60 >= 1)) continue;
        const allocQty = Math.min(wh2Available, Math.max(1, curNeed), 6);
        if (allocQty <= 0) continue;
        const isStockout = c.m.effective_stock === 0;
        const otwNote = c.m.dispatched_in > 0 ? ` (+${c.m.dispatched_in} OTW)` : '';
        replenishMpRecs.push({
          sku,
          product_name: productName,
          variant,
          category,
          macro_category: macroCat,
          color_group: colorGrp,
          price,
          donor_outlet: DEALPOS_WH2_BUFFER,
          donor_cluster: 'WH 2 · Buffer',
          donor_days_on_shelf: 0,
          donor_inbound_date: wh2InboundDateStr,
          donor_inbound_iso: wh2LastIn,
          receiver_outlet: c.out,
          receiver_cluster: effectiveClusters[c.out] || 'Lainnya',
          receiver_days_on_shelf: c.m.days_since_movement,
          receiver_inbound_iso: lastInbound.get(`${sku}::${c.out}`) || '',
          quantity: allocQty,
          priority: isStockout ? '🚨 High: Stockout Supply (WH 2)' : 'Medium: Supply Buffer (WH 2)',
          reason: `Prioritas #1 dari WH 2 Buffer (ready ${wh2Available} pcs). Toko ${c.out} stok fisik ${c.m.stock_initial}${otwNote} = efektif ${c.m.effective_stock_initial} pcs (target ${c.m.target_stock}, butuh +${Math.max(1, curNeed)}).`,
          route_type: 'Supply WH 2 (Buffer) → Store',
          basis: {
            kind: 'replenish',
            source_hub: 'WH2',
            donor: { outlet: DEALPOS_WH2_BUFFER, cluster: 'WH 2 · Buffer', stock: wh2Static, static_stock: wh2Static, dispatched_in: wh2DispatchedIn, effective_stock: wh2Static + wh2DispatchedIn },
            online: wh1Basis,
            wh1: wh1Basis,
            wh2: wh2Basis,
            receiver: buildOutletBasis(sku, c.out, c.m),
            mp_stock: wh1Static,
            wh2_stock: wh2Static,
            mp_safety: wh1Safety,
            receiver_need: Math.max(1, curNeed),
            receiver_sales_total: skuSalesByOutlet.get(sku)?.get(c.out) || 0,
          },
        });
        wh2Available -= allocQty;
        supplyStoreFromWh2Qty += allocQty;
        c.m.net_need = Math.max(0, c.m.net_need - allocQty);
        c.m.effective_stock += allocQty;
        c.m.received_alloc += allocQty;
      }
    }

    // 2B: Prioritas #2 — Fallback Surplus WH 1 (Marketplace) -> Store Fisik (anti-roundtrip)
    let wh1Surplus = wh1ReplenishedQty > 0 ? 0 : Math.max(0, wh1Static - wh1Safety);
    if (wh1Surplus > 0 && storeSupplyCandidates.length > 0) {
      for (const c of storeSupplyCandidates) {
        if (wh1Surplus <= 0) break;
        const curNeed = Math.max(0, c.m.net_need);
        if (curNeed <= 0 && !(c.m.effective_stock === 0 && c.storeSales60 >= 1)) continue;
        const allocQty = Math.min(wh1Surplus, Math.max(1, curNeed), 3);
        if (allocQty <= 0) continue;
        const isStockout = c.m.effective_stock === 0;
        const otwNote = c.m.dispatched_in > 0 ? ` (+${c.m.dispatched_in} OTW)` : '';
        replenishMpRecs.push({
          sku,
          product_name: productName,
          variant,
          category,
          macro_category: macroCat,
          color_group: colorGrp,
          price,
          donor_outlet: DEALPOS_WH1_ONLINE,
          donor_cluster: 'WH 1 · Online',
          donor_days_on_shelf: wh1DaysSince,
          donor_inbound_date: 'Stok Online Ready',
          donor_inbound_iso: wh1LastIn,
          receiver_outlet: c.out,
          receiver_cluster: effectiveClusters[c.out] || 'Lainnya',
          receiver_days_on_shelf: c.m.days_since_movement,
          receiver_inbound_iso: lastInbound.get(`${sku}::${c.out}`) || '',
          quantity: allocQty,
          priority: isStockout ? '🚨 High: Stockout Fallback (WH 1)' : 'Medium: Surplus Fallback (WH 1)',
          reason: `Fallback setelah WH 2: WH 1 surplus (${wh1Static} pcs, batas aman ${wh1Safety} pcs). Toko ${c.out} fisik ${c.m.stock_initial}${otwNote} (butuh +${Math.max(1, curNeed)}).`,
          route_type: 'Fallback Surplus WH 1 → Store',
          basis: {
            kind: 'replenish',
            source_hub: 'WH1',
            donor: { ...wh1Basis },
            online: wh1Basis,
            wh1: wh1Basis,
            wh2: wh2Basis,
            receiver: buildOutletBasis(sku, c.out, c.m),
            mp_stock: wh1Static,
            wh2_stock: wh2Static,
            mp_safety: wh1Safety,
            receiver_need: Math.max(1, curNeed),
            receiver_sales_total: skuSalesByOutlet.get(sku)?.get(c.out) || 0,
          },
        });
        wh1Surplus -= allocQty;
        wh1AllocatedToStoreQty += allocQty;
        supplyStoreFromWh1Qty += allocQty;
        c.m.net_need = Math.max(0, c.m.net_need - allocQty);
        c.m.effective_stock += allocQty;
        c.m.received_alloc += allocQty;
      }
    }

    // -------------------------------------------------------------------------
    // PASS 3: Inter-Store Balancing (sisa net_need setelah Pass 2)
    // -------------------------------------------------------------------------
    const receivers = effectiveRetailOutlets
      .filter((out) => outletMetrics[out].net_need > 0 && !closedStores.has(out))
      .map((out) => ({ out, need: outletMetrics[out].net_need }))
      .sort((a, b) => outletMetrics[b.out].daily_velocity - outletMetrics[a.out].daily_velocity || b.need - a.need);

    const donors: Array<{ out: string; surplus: number; doi: number }> = [];
    for (const out of effectiveRetailOutlets) {
      const m = outletMetrics[out];
      if (m.days_since_movement <= 30 || m.dispatched_in > 0 || m.received_alloc > 0) continue;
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
      const recCluster = effectiveClusters[recOut] || 'Jabodetabek';
      const recMetrics = outletMetrics[recOut];

      for (const crossPass of [false, true]) {
        if (crossPass && (needQty <= 0 || recMetrics.sales_recent < 3)) break;
        for (const don of donors) {
          if (don.out === recOut || don.surplus <= 0) continue;
          const sameCluster = (effectiveClusters[don.out] || 'Jabodetabek') === recCluster;
          if (sameCluster === crossPass) continue;
          const donMetrics = outletMetrics[don.out];
          if (crossPass && donMetrics.days_since_movement < 60) continue;

          const transferQty = Math.min(needQty, don.surplus, 3);
          if (transferQty <= 0) continue;

          const recOtwNote = recMetrics.dispatched_in > 0 ? ` (+${recMetrics.dispatched_in} OTW)` : '';
          rebalancingRecs.push({
            sku,
            product_name: productName,
            variant,
            category,
            macro_category: macroCat,
            color_group: colorGrp,
            price,
            donor_outlet: don.out,
            donor_cluster: effectiveClusters[don.out] || 'Jabodetabek',
            donor_days_on_shelf: donMetrics.days_since_movement,
            donor_inbound_date: donMetrics.inbound_date_str,
            donor_inbound_iso: lastInbound.get(`${sku}::${don.out}`) || '',
            basis: {
              kind: 'balancing',
              donor: buildOutletBasis(sku, don.out, donMetrics),
              receiver: buildOutletBasis(sku, recOut, recMetrics),
              wh1: wh1Basis,
              wh2: wh2Basis,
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
              ? `Stok ${recOut} fisik ${recMetrics.stock_initial}${recOtwNote} menipis (+${needQty}, jual ${recMetrics.sales_recent} pcs/30 hr), sementara di ${don.out} surplus ${don.surplus} pcs (${donMetrics.days_since_movement} hr di rak).`
              : `${recOut} berpotensi jual tinggi (${recMetrics.sales_recent} pcs/30 hr, fisik ${recMetrics.stock_initial}${recOtwNote}, butuh +${needQty}). ${don.out} tidak bergerak ${donMetrics.days_since_movement} hr.`,
            route_type: sameCluster ? 'Inter-Store (Same Cluster)' : 'Inter-Store (Cross-Cluster)',
          });

          needQty -= transferQty;
          don.surplus -= transferQty;
          donMetrics.stock -= transferQty;
          recMetrics.effective_stock += transferQty;
          recMetrics.net_need = Math.max(0, recMetrics.net_need - transferQty);
          recMetrics.received_alloc += transferQty;
          if (needQty <= 0) break;
        }
      }
    }

    // -------------------------------------------------------------------------
    // PASS 4: Tarik Slow / Dead Stock -> WH 2 (Warehouse / Gudang Buffer)
    // -------------------------------------------------------------------------
    // 4A: Store Fisik -> WH 2 Buffer
    for (const out of effectiveRetailOutlets) {
      const m = outletMetrics[out];
      const outCluster = effectiveClusters[out] || 'Jabodetabek';
      if (m.stock <= 0) continue;

      if (closedStores.has(out)) {
        const pullAll = Math.round(m.stock);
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
          basis: { kind: 'pull', source_hub: 'STORE', donor: buildOutletBasis(sku, out, m), online: wh1Basis, wh1: wh1Basis, wh2: wh2Basis },
          receiver_outlet: DEALPOS_WH2_BUFFER,
          receiver_cluster: 'WH 2 · Buffer',
          quantity: pullAll,
          priority: '🚨 Toko Tutup: Tarik ke WH 2',
          reason: `Outlet ${out} berstatus TUTUP. Tarik seluruh sisa stok fisik (${pullAll} pcs) ke WH 2 (Gudang Buffer).`,
          route_type: 'Pull Toko Tutup → WH 2',
        });
        pullToWh2FromStoreQty += pullAll;
        m.stock = 0;
        continue;
      }

      if (m.days_since_movement <= 30 || m.dispatched_in > 0 || m.received_alloc > 0) continue;

      let pullQty = 0;
      let pullReason = '';
      let priority = '';
      let routeType = 'Pull Slow/Dead Store → WH 2';

      if (m.is_broken && m.stock === 1 && m.days_since_movement >= 45 && outCluster === 'Jabodetabek') {
        pullQty = 1;
        priority = 'Medium: Broken Size → WH 2 Buffer';
        pullReason = m.age_estimated
          ? m.age_capped_by_release
            ? `Broken size (sisa 1 pcs varian ${variant} di ${out}, ≤ ${m.days_since_movement} hr — ${m.age_basis_text}). Tarik ke WH 2 (Gudang Buffer) untuk konsolidasi.`
            : `Broken size (sisa 1 pcs varian ${variant} di ${out}, tanpa riwayat mutasi/jual sejak ${formatDateDisplayShort(historyStartDate)}). Tarik ke WH 2 (Gudang Buffer) untuk konsolidasi.`
          : `Broken size (sisa 1 pcs varian ${variant} di ${out}, tidak bergerak ${m.days_since_movement} hr sejak ${m.age_basis_text}). Tarik ke WH 2 (Gudang Buffer) untuk konsolidasi.`;
        routeType = 'Pull Broken Size → WH 2';
      } else if (m.sales_recent === 0 && m.stock >= 2) {
        const minDeadDays = outCluster !== 'Jabodetabek' ? 90 : 60;
        if (m.days_since_movement >= minDeadDays) {
          pullQty = Math.min(m.stock, 4);
          priority = 'Low: Slow/Dead Stock → WH 2 Buffer';
          pullReason = m.age_estimated
            ? m.age_capped_by_release
              ? `Slow/dead stock di ${out}: 0 penjualan 30 hr, ≤ ${m.days_since_movement} hr (${m.age_basis_text}, batas ${minDeadDays} hr). Tarik ${pullQty} pcs ke WH 2 (Gudang Buffer).`
              : `Slow/dead stock di ${out}: 0 penjualan 30 hr & tanpa riwayat mutasi/jual sejak ${formatDateDisplayShort(historyStartDate)} (> ${m.days_since_movement} hr, batas ${minDeadDays} hr). Tarik ${pullQty} pcs ke WH 2 (Gudang Buffer).`
            : `Slow/dead stock di ${out}: 0 penjualan 30 hr, tidak bergerak ${m.days_since_movement} hr sejak ${m.age_basis_text} (batas ${minDeadDays} hr). Tarik ${pullQty} pcs ke WH 2 (Gudang Buffer).`;
        }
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
          donor_age_estimated: Boolean(m.age_estimated),
          donor_age_capped_by_release: Boolean(m.age_capped_by_release),
          donor_age_basis: m.age_basis_text || '',
          donor_inbound_date: m.inbound_date_str,
          donor_inbound_iso: lastInbound.get(`${sku}::${out}`) || '',
          basis: { kind: 'pull', source_hub: 'STORE', donor: buildOutletBasis(sku, out, m), online: wh1Basis, wh1: wh1Basis, wh2: wh2Basis },
          receiver_outlet: DEALPOS_WH2_BUFFER,
          receiver_cluster: 'WH 2 · Buffer',
          quantity: pullQty,
          priority,
          reason: pullReason,
          route_type: routeType,
        });
        pullToWh2FromStoreQty += pullQty;
        m.stock -= pullQty;
      }
    }

    // 4B: WH 1 (Marketplace Online) Slow/Dead -> WH 2 (Warehouse Buffer)
    const wh1RemainingStatic = Math.max(0, wh1Static - wh1AllocatedToStoreQty);
    if (wh1ReplenishedQty === 0 && onlineSalesRecent === 0 && wh1RemainingStatic >= 3 && wh1DispatchedIn === 0 && wh1DaysSince >= 60) {
      const pullWh1Qty = Math.min(wh1RemainingStatic, 6);
      pullRecs.push({
        sku,
        product_name: productName,
        variant,
        category,
        macro_category: macroCat,
        color_group: colorGrp,
        price,
        donor_outlet: DEALPOS_WH1_ONLINE,
        donor_cluster: 'WH 1 · Online',
        donor_days_on_shelf: wh1DaysSince,
        donor_age_estimated: wh1AgeEstimated,
        donor_age_capped_by_release: wh1AgeCappedByRelease,
        donor_age_basis: wh1AgeBasisText,
        donor_inbound_date: wh1InboundDateStr,
        donor_inbound_iso: wh1LastIn,
        basis: { kind: 'pull', source_hub: 'WH1', donor: { ...wh1Basis }, online: wh1Basis, wh1: wh1Basis, wh2: wh2Basis },
        receiver_outlet: DEALPOS_WH2_BUFFER,
        receiver_cluster: 'WH 2 · Buffer',
        quantity: pullWh1Qty,
        priority: 'Low: Slow/Dead WH 1 → WH 2 Buffer',
        reason: wh1AgeEstimated
          ? wh1AgeCappedByRelease
            ? `Slow/dead stock di WH 1 (Marketplace): 0 penjualan online 60 hr terakhir & ≤ ${wh1DaysSince} hr (${wh1AgeBasisText}, stok fisik ${wh1RemainingStatic} pcs). Tarik ke WH 2 agar rak fast-moving WH 1 tetap lega.`
            : `Slow/dead stock di WH 1 (Marketplace): 0 penjualan online 60 hr terakhir & tanpa riwayat mutasi/jual sejak ${formatDateDisplayShort(historyStartDate)} (> ${wh1DaysSince} hr, stok fisik ${wh1RemainingStatic} pcs). Tarik ke WH 2 agar rak fast-moving WH 1 tetap lega.`
          : `Slow/dead stock di WH 1 (Marketplace): 0 penjualan online 60 hr terakhir, tidak bergerak ${wh1DaysSince} hr sejak ${wh1AgeBasisText} (stok fisik ${wh1RemainingStatic} pcs). Tarik ke WH 2 agar rak fast-moving WH 1 tetap lega.`,
        route_type: 'Pull Slow/Dead WH 1 → WH 2',
      });
      pullToWh2FromWh1Qty += pullWh1Qty;
    }
  }

  // 6. Store Matrix (Category & Color Ratios)
  const storeMappings: Record<string, any> = {};
  for (const st of Object.keys(effectiveStoreMetadata).sort()) {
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
  const sellingOutlets = Object.keys(effectiveStoreMetadata)
    .filter((k) => effectiveStoreMetadata[k].type !== 'Gudang' || (outletSales[k]?.qty_2026 || 0) > 0)
    .sort((a, b) =>
      useRollingEarlyYear
        ? (outletSalesRolling[b]?.qty_90d || 0) - (outletSalesRolling[a]?.qty_90d || 0)
        : (outletSales[b]?.qty_2026 || 0) - (outletSales[a]?.qty_2026 || 0)
    );

  const outletPerf = sellingOutlets.map((out) => {
    const o = outletSales[out] || { qty_2025: 0, amt_2025: 0, qty_2026: 0, amt_2026: 0 };
    const sply = outletSalesSply[out] || { qty: 0, amt: 0 };
    const roll = outletSalesRolling[out] || { qty_30d: 0, qty_90d: 0, qty_12m: 0, amt_30d: 0, amt_90d: 0 };
    return {
      outlet: out,
      cluster: effectiveClusters[out] || 'Other',
      qty_2025: o.qty_2025,
      amt_2025: o.amt_2025,
      qty_2026: o.qty_2026,
      amt_2026: o.amt_2026,
      qty_prev_sply: sply.qty,
      amt_prev_sply: sply.amt,
      qty_30d: roll.qty_30d,
      qty_90d: roll.qty_90d,
      qty_12m: roll.qty_12m,
      growth_basis: 'sply',
      growth_qty: sply.qty > 0 ? Math.round(((o.qty_2026 - sply.qty) / sply.qty) * 1000) / 10 : 0,
      growth_amt: sply.amt > 0 ? Math.round(((o.amt_2026 - sply.amt) / sply.amt) * 1000) / 10 : 0,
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

  const paperbagOutletAnalysis = effectiveRetailOutlets.map((out) => {
    const isClosed = closedStores.has(out);
    const stkTot = Math.round(params.inventoryPack.paperbagStock.total[out] || 0);
    const stkKecil = Math.round(params.inventoryPack.paperbagStock.kecil[out] || 0);
    const stkBesar = Math.round(params.inventoryPack.paperbagStock.besar[out] || 0);
    const otwKecil = Math.round(pbDispatchedKecil[out] || 0);
    const otwBesar = Math.round(pbDispatchedBesar[out] || 0);
    const otwTotal = Math.round(pbDispatchedTotal[out] || 0);
    const effKecil = stkKecil + otwKecil;
    const effBesar = stkBesar + otwBesar;
    const effTotal = stkTot + otwTotal;
    const usage = paperbagUsageRolling[out] || { tx_count: 0, sales_qty: 0 };
    let dailyEst = usage.tx_count > 0 ? usage.tx_count / effectivePbDays : (usage.sales_qty / effectivePbDays) * 0.5;
    if (dailyEst < 0.5 && usage.tx_count > 0) dailyEst = 0.5;

    const clust = effectiveClusters[out] || 'Other';
    const isDalamKota = clust === 'Jabodetabek';
    const lt = leadTimes[clust] ?? inferLeadTimeForCluster(clust);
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
      doc = effTotal / dailyEst;
      const targetKecil = Math.round(maxStockPcs * 0.7);
      const targetBesar = Math.round(maxStockPcs * 0.3);
      const needKecil = Math.max(0, targetKecil - effKecil);
      const needBesar = Math.max(0, targetBesar - effBesar);
      recKecil = needKecil > 0 ? Math.ceil(needKecil / 100) * 100 : 0;
      recBesar = needBesar > 0 ? Math.ceil(needBesar / 50) * 50 : 0;
      alloc = recKecil + recBesar;
      if (effTotal <= minStockPcs) status = '🚨 Kritis (≤ Min Stock)';
      else if (effTotal <= Math.round(minStockPcs * 1.5)) status = '⚠️ Waspada (Mendekati Min)';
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
      otw_kecil: otwKecil,
      otw_besar: otwBesar,
      otw_total: otwTotal,
      effective_kecil: effKecil,
      effective_besar: effBesar,
      effective_total: effTotal,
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
      dealpos_note:
        alloc > 0
          ? `Kirim ${alloc} pcs (Kecil: ${recKecil}, Besar: ${recBesar}) dari Gudang Logistik${otwTotal > 0 ? ` [sudah hitung OTW ${otwTotal} pcs]` : ''}`
          : otwTotal > 0
            ? `Cukup setelah OTW masuk (+${otwTotal} pcs)`
            : 'Stok Cukup / Toko Non-Aktif',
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
    ...replenishWh1Recs.map((r) => r.sku),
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
    const tList = (skuTransferEvents.get(s) || [])
      .slice()
      .sort((a, b) => String(b[0]).localeCompare(String(a[0])))
      .slice(0, 120);
    const sList = Array.from(aggSales.entries())
      .map(([k, q]) => {
        const [dt, o] = k.split('|');
        return [dt, o, q];
      })
      .sort((a, b) => String(b[0]).localeCompare(String(a[0])))
      .slice(0, 120);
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

  // 10. Warehouse <-> Store Distribution & Return-Cause Analytics (Qty-first)
  const elapsedDays = elapsedDaysEarly;
  const elapsedWeeks = Math.max(0.14, Math.round((elapsedDays / 7) * 100) / 100);
  const rankingBasis: 'ytd' | 'rolling_90d' = useRollingEarlyYear ? 'rolling_90d' : 'ytd';
  const rankingBasisLabel = useRollingEarlyYear
    ? `90 Hari Terakhir (${formatDateDisplayShort(rolling90StartIso)} – ${formatDateDisplayShort(refDate)})`
    : `YTD ${currentYear}`;
  const rankingWeeks = useRollingEarlyYear ? 90 / 7 : elapsedWeeks;

  let whStockQty = 0;
  let mpStockQty = 0;
  const storeCurrentStock: Record<string, number> = {};
  const storeCatStock: Record<string, number> = {};
  for (const inv of Object.values(params.inventoryPack.items || {})) {
    const whQ = inv.stocks['Warehouse'] || 0;
    const mpQ = inv.stocks['Marketplace'] || 0;
    if (whQ > 0) whStockQty += whQ;
    if (mpQ > 0) mpStockQty += mpQ;
    let invStoreTotal = 0;
    for (const out of effectiveRetailOutlets) {
      const q = inv.stocks[out] || 0;
      if (q > 0) {
        storeCurrentStock[out] = (storeCurrentStock[out] || 0) + q;
        invStoreTotal += q;
      }
    }
    if (invStoreTotal > 0) {
      storeCatStock[inv.macroCategory] = (storeCatStock[inv.macroCategory] || 0) + invStoreTotal;
    }
  }
  const totalHubStockQty = whStockQty + mpStockQty;
  const totalStoreStockQty = Object.values(storeCurrentStock).reduce((a, b) => a + b, 0);

  // Supply & Return accumulators
  const supplyMonthlyPrev: Record<string, number> = {};
  const returnMonthlyPrev: Record<string, number> = {};
  let supply2025Qty = 0;
  let return2025Qty = 0;
  for (const [evDate, , , , qty] of supplyEventsPrev) {
    if (!evDate) continue;
    supply2025Qty += qty;
    const mStr = evDate.slice(5, 7);
    supplyMonthlyPrev[mStr] = (supplyMonthlyPrev[mStr] || 0) + qty;
  }
  for (const [evDate, , , , qty] of returnEventsPrev) {
    if (!evDate) continue;
    return2025Qty += qty;
    const mStr = evDate.slice(5, 7);
    returnMonthlyPrev[mStr] = (returnMonthlyPrev[mStr] || 0) + qty;
  }

  const weeklySupplyMap = new Map<string, { tot: number; wh: number; mp: number }>();
  const weeklyReturnMap = new Map<string, { tot: number; causes: DistributionReturnCauses }>();
  const monthlySupplyCurr: Record<string, { tot: number; wh: number; mp: number }> = {};
  const monthlyReturnCurr: Record<string, number> = {};
  const rollingMonthlySupply = new Map<string, { tot: number; wh: number; mp: number }>();
  const rollingMonthlyReturn = new Map<string, number>();
  const yearlySupplyMap = new Map<number, { tot: number; wh: number; mp: number }>();
  const yearlyReturnMap = new Map<number, number>();
  const dailyFlowMap = new Map<string, { sup: number; supWh: number; supMp: number; ret: number }>();
  const dowTotals = Array.from({ length: 7 }, () => ({ sup: 0, ret: 0 }));
  const useRollingDow = elapsedDays < 90;
  const dowStartIso = useRollingDow ? addDaysIso(refDate, -89) : yearStartIso;
  const logTypeAcc: Record<string, { supply: number; returnQty: number }> = {};
  const logTypeAcc90d: Record<string, { supply: number; returnQty: number }> = {};
  const catDistAcc: Record<string, { sup: number; supWh: number; supMp: number; ret: number }> = {};
  const catDistAcc90d: Record<string, { sup: number; supWh: number; supMp: number; ret: number }> = {};

  interface StoreDistAcc {
    supply_ytd: number;
    supply_wh_ytd: number;
    supply_mp_ytd: number;
    supply_90d: number;
    supply_wh_90d: number;
    supply_mp_90d: number;
    supply_30d: number;
    supply_tw: number;
    supply_lw: number;
    in_transit_qty: number;
    return_ytd: number;
    return_90d: number;
    return_30d: number;
    return_tw: number;
    return_causes: DistributionReturnCauses;
    return_causes_90d: DistributionReturnCauses;
    return_by_cat: Record<string, number>;
    return_by_cat_90d: Record<string, number>;
  }
  const storeDistAcc: Record<string, StoreDistAcc> = {};
  const ensureStoreDist = (out: string): StoreDistAcc => {
    if (!storeDistAcc[out]) {
      storeDistAcc[out] = {
        supply_ytd: 0,
        supply_wh_ytd: 0,
        supply_mp_ytd: 0,
        supply_90d: 0,
        supply_wh_90d: 0,
        supply_mp_90d: 0,
        supply_30d: 0,
        supply_tw: 0,
        supply_lw: 0,
        in_transit_qty: 0,
        return_ytd: 0,
        return_90d: 0,
        return_30d: 0,
        return_tw: 0,
        return_causes: emptyReturnCauses(),
        return_causes_90d: emptyReturnCauses(),
        return_by_cat: {},
        return_by_cat_90d: {},
      };
    }
    return storeDistAcc[out];
  };
  for (const out of effectiveRetailOutlets) ensureStoreDist(out);

  const classifyReturnCause = (evDate: string, src: string, sku: string, logType: string): keyof DistributionReturnCauses => {
    if (logType === 'Reject') return 'reject_defect';
    if (closedStores.has(src) || /bazaar/i.test(src)) return 'closed_bazaar';
    const storeRecs = skuSalesHistory.get(sku)?.get(src) || [];
    let storeBefore45 = 0;
    for (const [sdt, sq] of storeRecs) {
      const d = diffDaysIso(evDate, sdt);
      if (d >= 0 && d <= 45) storeBefore45 += sq;
    }
    const onlineRecs = onlineSalesBySku.get(sku) || [];
    let onlineWindow60 = 0;
    let onlineAfter30 = 0;
    for (const [odt, oq] of onlineRecs) {
      const d = diffDaysIso(odt, evDate);
      if (d >= -30 && d <= 30) onlineWindow60 += oq;
      if (d >= 0 && d <= 30) onlineAfter30 += oq;
    }
    const mpFwdDates = whToMpBySku.get(sku) || [];
    let forwardedToMp = false;
    for (const mdt of mpFwdDates) {
      const d = diffDaysIso(mdt, evDate);
      if (d >= 0 && d <= 14) {
        forwardedToMp = true;
        break;
      }
    }
    const isSlowStore = storeBefore45 <= 1;
    const isOnlineNeeded =
      logType === 'Request' || onlineWindow60 >= 3 || (forwardedToMp && onlineAfter30 >= 1);
    if (isSlowStore && isOnlineNeeded) return 'winwin';
    if (isSlowStore) return 'slow_only';
    if (isOnlineNeeded) return 'online_only';
    return 'other';
  };

  let supplyYtdQty = 0;
  let supplyWhYtdQty = 0;
  let supplyMpYtdQty = 0;
  let supply90dQty = 0;
  let supplyWh90dQty = 0;
  let supplyMp90dQty = 0;
  let supply30dQty = 0;
  let supplyTwQty = 0;
  let supplyLwQty = 0;
  // Sync in_transit_qty from deduplicated active Dispatched (<= 21d, non-ghost, merch-only, all sources)
  for (const out of effectiveRetailOutlets) {
    ensureStoreDist(out).in_transit_qty = dispatchedInByOutlet[out] || 0;
  }
  const inTransitActiveQty = activeDispToStoreQty;

  // Cross-year rolling supply aggregation (daily 90d, weekly 52w, monthly 24m, yearly, store rolling)
  for (const [evDate, src, dest, sku, qty, logType] of allSupplyEvents) {
    if (!evDate || evDate > refDate) continue;
    const isWh = src === 'Warehouse';
    const age = diffDaysIso(refDate, evDate);
    const evYear = Number(evDate.slice(0, 4)) || currentYear;
    const mKey = evDate.slice(0, 7);

    const ys = yearlySupplyMap.get(evYear) || { tot: 0, wh: 0, mp: 0 };
    ys.tot += qty;
    if (isWh) ys.wh += qty;
    else ys.mp += qty;
    yearlySupplyMap.set(evYear, ys);

    const rm = rollingMonthlySupply.get(mKey) || { tot: 0, wh: 0, mp: 0 };
    rm.tot += qty;
    if (isWh) rm.wh += qty;
    else rm.mp += qty;
    rollingMonthlySupply.set(mKey, rm);

    if (age <= 375) {
      const wKey = getIsoMondayStart(evDate);
      const wk = weeklySupplyMap.get(wKey) || { tot: 0, wh: 0, mp: 0 };
      wk.tot += qty;
      if (isWh) wk.wh += qty;
      else wk.mp += qty;
      weeklySupplyMap.set(wKey, wk);
    }
    if (age >= 0 && age < 90) {
      const df = dailyFlowMap.get(evDate) || { sup: 0, supWh: 0, supMp: 0, ret: 0 };
      df.sup += qty;
      if (isWh) df.supWh += qty;
      else df.supMp += qty;
      dailyFlowMap.set(evDate, df);

      supply90dQty += qty;
      if (isWh) supplyWh90dQty += qty;
      else supplyMp90dQty += qty;

      const lt90 = logTypeAcc90d[logType] || { supply: 0, returnQty: 0 };
      lt90.supply += qty;
      logTypeAcc90d[logType] = lt90;

      const macroCat90 = params.inventoryPack.items[sku]?.macroCategory || 'LAINNYA';
      const cd90 = catDistAcc90d[macroCat90] || { sup: 0, supWh: 0, supMp: 0, ret: 0 };
      cd90.sup += qty;
      if (isWh) cd90.supWh += qty;
      else cd90.supMp += qty;
      catDistAcc90d[macroCat90] = cd90;
    }
    if (evDate >= dowStartIso && evDate <= refDate) {
      dowTotals[getIsoDow(evDate)].sup += qty;
    }

    if (age >= 0 && age < 30) supply30dQty += qty;
    if (evDate >= twStart && evDate <= refDate) supplyTwQty += qty;
    else if (evDate >= lwStart && evDate <= lwEnd) supplyLwQty += qty;

    const sd = ensureStoreDist(dest);
    if (age >= 0 && age < 90) {
      sd.supply_90d += qty;
      if (isWh) sd.supply_wh_90d += qty;
      else sd.supply_mp_90d += qty;
    }
    if (age >= 0 && age < 30) sd.supply_30d += qty;
    if (evDate >= twStart && evDate <= refDate) sd.supply_tw += qty;
    else if (evDate >= lwStart && evDate <= lwEnd) sd.supply_lw += qty;
  }

  for (const [evDate, src, dest, sku, qty, logType] of supplyEventsCurr) {
    if (!evDate || evDate > refDate) continue;
    const isWh = src === 'Warehouse';
    supplyYtdQty += qty;
    if (isWh) supplyWhYtdQty += qty;
    else supplyMpYtdQty += qty;

    const mStr = evDate.slice(5, 7);
    const ms = monthlySupplyCurr[mStr] || { tot: 0, wh: 0, mp: 0 };
    ms.tot += qty;
    if (isWh) ms.wh += qty;
    else ms.mp += qty;
    monthlySupplyCurr[mStr] = ms;

    const ltEntry = logTypeAcc[logType] || { supply: 0, returnQty: 0 };
    ltEntry.supply += qty;
    logTypeAcc[logType] = ltEntry;

    const macroCat = params.inventoryPack.items[sku]?.macroCategory || 'LAINNYA';
    const cd = catDistAcc[macroCat] || { sup: 0, supWh: 0, supMp: 0, ret: 0 };
    cd.sup += qty;
    if (isWh) cd.supWh += qty;
    else cd.supMp += qty;
    catDistAcc[macroCat] = cd;

    const sd = ensureStoreDist(dest);
    sd.supply_ytd += qty;
    if (isWh) sd.supply_wh_ytd += qty;
    else sd.supply_mp_ytd += qty;
  }

  let returnYtdQty = 0;
  let return90dQty = 0;
  let return30dQty = 0;
  let returnTwQty = 0;
  const totalCauses = emptyReturnCauses();
  const totalCauses90d = emptyReturnCauses();
  const skuReturnAcc = new Map<
    string,
    { qty: number; causes: DistributionReturnCauses; stores: Set<string> }
  >();
  const skuReturnAcc90d = new Map<
    string,
    { qty: number; causes: DistributionReturnCauses; stores: Set<string> }
  >();

  // Cross-year rolling return aggregation
  for (const [evDate, src, _dest, sku, qty, logType] of allReturnEvents) {
    if (!evDate || evDate > refDate) continue;
    const age = diffDaysIso(refDate, evDate);
    const evYear = Number(evDate.slice(0, 4)) || currentYear;
    const mKey = evDate.slice(0, 7);

    yearlyReturnMap.set(evYear, (yearlyReturnMap.get(evYear) || 0) + qty);
    rollingMonthlyReturn.set(mKey, (rollingMonthlyReturn.get(mKey) || 0) + qty);

    const causeNeeded = age <= 375 || (age >= 0 && age < 90);
    const causeKeyAll = causeNeeded ? classifyReturnCause(evDate, src, sku, logType) : 'other';

    if (age <= 375) {
      const wKey = getIsoMondayStart(evDate);
      const wr = weeklyReturnMap.get(wKey) || { tot: 0, causes: emptyReturnCauses() };
      wr.tot += qty;
      wr.causes[causeKeyAll] += qty;
      weeklyReturnMap.set(wKey, wr);
    }
    if (age >= 0 && age < 90) {
      const df = dailyFlowMap.get(evDate) || { sup: 0, supWh: 0, supMp: 0, ret: 0 };
      df.ret += qty;
      dailyFlowMap.set(evDate, df);

      return90dQty += qty;
      totalCauses90d[causeKeyAll] += qty;

      const lt90 = logTypeAcc90d[logType] || { supply: 0, returnQty: 0 };
      lt90.returnQty += qty;
      logTypeAcc90d[logType] = lt90;

      const macroCat90 = params.inventoryPack.items[sku]?.macroCategory || 'LAINNYA';
      const cd90 = catDistAcc90d[macroCat90] || { sup: 0, supWh: 0, supMp: 0, ret: 0 };
      cd90.ret += qty;
      catDistAcc90d[macroCat90] = cd90;

      const sd90 = ensureStoreDist(src);
      sd90.return_causes_90d[causeKeyAll] += qty;
      sd90.return_by_cat_90d[macroCat90] = (sd90.return_by_cat_90d[macroCat90] || 0) + qty;

      let sr90 = skuReturnAcc90d.get(sku);
      if (!sr90) {
        sr90 = { qty: 0, causes: emptyReturnCauses(), stores: new Set() };
        skuReturnAcc90d.set(sku, sr90);
      }
      sr90.qty += qty;
      sr90.causes[causeKeyAll] += qty;
      sr90.stores.add(src);
    }
    if (evDate >= dowStartIso && evDate <= refDate) {
      dowTotals[getIsoDow(evDate)].ret += qty;
    }

    if (age >= 0 && age < 30) return30dQty += qty;
    if (evDate >= twStart && evDate <= refDate) returnTwQty += qty;

    const sd = ensureStoreDist(src);
    if (age >= 0 && age < 90) sd.return_90d += qty;
    if (age >= 0 && age < 30) sd.return_30d += qty;
    if (evDate >= twStart && evDate <= refDate) sd.return_tw += qty;
  }

  // YTD current-year return causes (invariant: SUM(totalCauses) === returnYtdQty)
  for (const [evDate, src, _dest, sku, qty, logType] of returnEventsCurr) {
    if (!evDate || evDate > refDate) continue;
    returnYtdQty += qty;
    const causeKey = classifyReturnCause(evDate, src, sku, logType);
    totalCauses[causeKey] += qty;

    const mStr = evDate.slice(5, 7);
    monthlyReturnCurr[mStr] = (monthlyReturnCurr[mStr] || 0) + qty;

    const ltEntry = logTypeAcc[logType] || { supply: 0, returnQty: 0 };
    ltEntry.returnQty += qty;
    logTypeAcc[logType] = ltEntry;

    const macroCat = params.inventoryPack.items[sku]?.macroCategory || 'LAINNYA';
    const cd = catDistAcc[macroCat] || { sup: 0, supWh: 0, supMp: 0, ret: 0 };
    cd.ret += qty;
    catDistAcc[macroCat] = cd;

    const sd = ensureStoreDist(src);
    sd.return_ytd += qty;
    sd.return_causes[causeKey] += qty;
    sd.return_by_cat[macroCat] = (sd.return_by_cat[macroCat] || 0) + qty;

    let sr = skuReturnAcc.get(sku);
    if (!sr) {
      sr = { qty: 0, causes: emptyReturnCauses(), stores: new Set() };
      skuReturnAcc.set(sku, sr);
    }
    sr.qty += qty;
    sr.causes[causeKey] += qty;
    sr.stores.add(src);
  }

  // Weekly series: 52 rolling weeks ending at refDate (cross-year safe!)
  const weeklySeries: DistributionWeeklyPoint[] = [];
  const lastMon = getIsoMondayStart(refDate);
  let cursorMon = addDaysIso(lastMon, -51 * 7);
  while (cursorMon <= lastMon) {
    const rawEnd = addDaysIso(cursorMon, 6);
    const dispStart = cursorMon;
    const dispEnd = rawEnd > refDate ? refDate : rawEnd;
    const isPartial = rawEnd > refDate;

    const ws = weeklySupplyMap.get(cursorMon) || { tot: 0, wh: 0, mp: 0 };
    const wr = weeklyReturnMap.get(cursorMon) || { tot: 0, causes: emptyReturnCauses() };
    let wkSales = 0;
    for (let dOff = 0; dOff < 7; dOff++) {
      const dt = addDaysIso(cursorMon, dOff);
      if (dt <= refDate) {
        wkSales += storeSalesByDateAll.get(dt) || 0;
      }
    }

    weeklySeries.push({
      week_key: cursorMon,
      week_start: dispStart,
      week_end: dispEnd,
      label: formatDayMonthShort(dispStart),
      year: Number(dispStart.slice(0, 4)),
      is_partial: isPartial,
      supply_qty: ws.tot,
      supply_wh_qty: ws.wh,
      supply_mp_qty: ws.mp,
      return_qty: wr.tot,
      net_supply_qty: ws.tot - wr.tot,
      store_sales_qty: wkSales,
      return_causes: wr.causes,
    });
    cursorMon = addDaysIso(cursorMon, 7);
  }

  // Monthly series (prevYear vs currentYear)
  const refMonthStr = refDate.slice(5, 7);
  const refMonthKey = refDate.slice(0, 7);
  const refDayNum = Number(refDate.slice(8, 10)) || 31;
  const distMonthlySeries: DistributionMonthlyPoint[] = MONTH_NAMES.map((mName, idx) => {
    const mStr = String(idx + 1).padStart(2, '0');
    const sup25 = supplyMonthlyPrev[mStr] || 0;
    const ret25 = returnMonthlyPrev[mStr] || 0;
    const sc = monthlySupplyCurr[mStr] || { tot: 0, wh: 0, mp: 0 };
    const ret26 = monthlyReturnCurr[mStr] || 0;
    return {
      month: mStr,
      month_name: mName,
      supply_2025: sup25,
      supply_2026: sc.tot,
      supply_wh_2026: sc.wh,
      supply_mp_2026: sc.mp,
      return_2025: ret25,
      return_2026: ret26,
      net_2025: sup25 - ret25,
      net_2026: sc.tot - ret26,
      store_sales_2025: storeSalesMonthlyPrev[mStr] || 0,
      store_sales_2026: storeSalesMonthlyCurr[mStr] || 0,
      is_partial: mStr === refMonthStr && refDayNum < 28,
    };
  });

  // Rolling 24-month series (cross-year safe!)
  const rollingMonthlySeries: DistributionRollingMonthlyPoint[] = [];
  const refYearNum = Number(refDate.slice(0, 4)) || currentYear;
  const refMonthNum = Number(refDate.slice(5, 7)) || 1;
  for (let back = 23; back >= 0; back--) {
    const totalM = refYearNum * 12 + (refMonthNum - 1) - back;
    const y = Math.floor(totalM / 12);
    const mIdx = totalM % 12;
    const mStr = String(mIdx + 1).padStart(2, '0');
    const mKey = `${y}-${mStr}`;
    const sup = rollingMonthlySupply.get(mKey) || { tot: 0, wh: 0, mp: 0 };
    const ret = rollingMonthlyReturn.get(mKey) || 0;
    rollingMonthlySeries.push({
      month_key: mKey,
      label: `${MONTH_NAMES[mIdx]} ${String(y).slice(-2)}`,
      year: y,
      month: mStr,
      supply_qty: sup.tot,
      supply_wh_qty: sup.wh,
      supply_mp_qty: sup.mp,
      return_qty: ret,
      net_supply_qty: sup.tot - ret,
      store_sales_qty: storeSalesMonthlyAll[mKey] || 0,
      is_partial: mKey === refMonthKey && refDayNum < 28,
    });
  }

  // Yearly series (all loaded years, e.g. 2025, 2026, 2027*)
  const yearSet = new Set<number>([
    ...Array.from(yearlySupplyMap.keys()),
    ...Array.from(yearlyReturnMap.keys()),
    ...Object.keys(storeSalesByYear).map(Number),
  ]);
  const yearlySeries: DistributionYearlyPoint[] = Array.from(yearSet)
    .filter((y) => Number.isFinite(y) && y > 2000)
    .sort((a, b) => a - b)
    .map((y) => {
      const sup = yearlySupplyMap.get(y) || { tot: 0, wh: 0, mp: 0 };
      const ret = yearlyReturnMap.get(y) || 0;
      const isPart = y === currentYear && refDate.slice(5) < '12-28';
      return {
        year: y,
        label: String(y),
        is_partial: isPart,
        supply_qty: sup.tot,
        supply_wh_qty: sup.wh,
        supply_mp_qty: sup.mp,
        return_qty: ret,
        net_supply_qty: sup.tot - ret,
        return_rate_pct: sup.tot > 0 ? Math.round((ret / sup.tot) * 1000) / 10 : 0,
        store_sales_qty: storeSalesByYear[y] || 0,
      };
    });

  // Daily series (last 90 days ending at refDate, cross-year safe!)
  const dailySeries: DistributionDailyPoint[] = [];
  for (let back = 89; back >= 0; back--) {
    const dt = addDaysIso(refDate, -back);
    const df = dailyFlowMap.get(dt) || { sup: 0, supWh: 0, supMp: 0, ret: 0 };
    dailySeries.push({
      date: dt,
      label: formatDayMonthShort(dt),
      dow: getIsoDow(dt),
      supply_qty: df.sup,
      supply_wh_qty: df.supWh,
      supply_mp_qty: df.supMp,
      return_qty: df.ret,
      store_sales_qty: storeSalesByDateAll.get(dt) || 0,
    });
  }

  // Day-of-week profile (rolling 90d when YTD < 90d so early Jan stays meaningful)
  const DOW_LABELS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const dowActiveDays = [0, 0, 0, 0, 0, 0, 0];
  const dowSpan = Math.max(1, diffDaysIso(refDate, dowStartIso) + 1);
  for (let dOff = 0; dOff < dowSpan; dOff++) {
    const dt = addDaysIso(dowStartIso, dOff);
    dowActiveDays[getIsoDow(dt)] += 1;
  }
  const dayOfWeekProfile: DistributionDowPoint[] = DOW_LABELS.map((label, dow) => {
    const activeDays = Math.max(1, dowActiveDays[dow]);
    return {
      dow,
      label,
      total_supply_qty: dowTotals[dow].sup,
      avg_supply_qty: Math.round(dowTotals[dow].sup / activeDays),
      total_return_qty: dowTotals[dow].ret,
      avg_return_qty: Math.round(dowTotals[dow].ret / activeDays),
      active_days: activeDays,
    };
  });

  const activeLogTypeAcc = useRollingEarlyYear ? logTypeAcc90d : logTypeAcc;
  const supplyByLogType: DistributionLogTypeRow[] = Object.entries(activeLogTypeAcc)
    .map(([log_type, v]) => ({ log_type, supply_qty: v.supply, return_qty: v.returnQty }))
    .sort((a, b) => b.supply_qty + b.return_qty - (a.supply_qty + a.return_qty));

  // Return cause summary & automated narrative diagnosis
  const activeTotalCauses = useRollingEarlyYear ? totalCauses90d : totalCauses;
  const activeReturnTotal = useRollingEarlyYear ? return90dQty : returnYtdQty;
  const activeSkuReturnAcc = useRollingEarlyYear ? skuReturnAcc90d : skuReturnAcc;
  const CAUSE_META: Array<{ key: keyof DistributionReturnCauses; label: string; description: string }> = [
    {
      key: 'winwin',
      label: 'Slow di Toko & Dibutuhkan Online',
      description: 'Tidak laku di toko asal (<=1 pcs/45 hr) sekaligus ada permintaan di Online (>=3 pcs atau di-request/diteruskan ke Marketplace).',
    },
    {
      key: 'slow_only',
      label: 'Murni Slow Moving Toko',
      description: 'Tidak bergerak di toko (<=1 pcs/45 hr) dan permintaan online belum signifikan; ditarik agar stok tidak menumpuk di outlet.',
    },
    {
      key: 'online_only',
      label: 'Murni Tarikan Kebutuhan Online',
      description: 'Di toko masih terjual (>=2 pcs/45 hr) tetapi ditarik ke Warehouse/Online untuk memenuhi order/live.',
    },
    {
      key: 'closed_bazaar',
      label: 'Toko Tutup / Bazaar Selesai',
      description: 'Pengosongan seluruh sisa barang dari outlet non-aktif atau event bazaar.',
    },
    {
      key: 'reject_defect',
      label: 'Reject / Cacat Produksi',
      description: 'Barang dikembalikan ke pusat dengan status Reject / Defect untuk QC & perbaikan.',
    },
    {
      key: 'other',
      label: 'Mutasi / Rebalancing Reguler',
      description: 'Mutasi internal antar cabang via gudang pusat dengan kondisi toko asal masih reguler.',
    },
  ];
  const causeDenominator = Math.max(1, activeReturnTotal);
  const causeBuckets: DistributionReturnCauseBucket[] = CAUSE_META.map((m) => ({
    key: m.key,
    label: m.label,
    description: m.description,
    qty: activeTotalCauses[m.key],
    pct: Math.round((activeTotalCauses[m.key] / causeDenominator) * 1000) / 10,
  }));

  const slowTotalPct = Math.round(((activeTotalCauses.winwin + activeTotalCauses.slow_only) / causeDenominator) * 1000) / 10;
  const onlineTotalPct = Math.round(((activeTotalCauses.winwin + activeTotalCauses.online_only) / causeDenominator) * 1000) / 10;
  let conclusionHeadline = 'Mayoritas Retur berasal dari Slow Moving Toko yang juga dibutuhkan Online';
  if (activeTotalCauses.winwin + activeTotalCauses.slow_only >= (activeTotalCauses.winwin + activeTotalCauses.online_only) * 1.15) {
    conclusionHeadline = 'Mayoritas karena Slow Moving di Toko (sekaligus terserap Online)';
  } else if (activeTotalCauses.online_only + activeTotalCauses.winwin > activeTotalCauses.slow_only * 2) {
    conclusionHeadline = 'Dominan Tarikan Kebutuhan Online sekaligus Konsolidasi Slow Moving';
  }
  const causePeriodPhrase = useRollingEarlyYear
    ? `dalam 90 hari terakhir (s/d ${formatDateDisplayShort(refDate)})`
    : `sepanjang ${currentYear}`;
  const conclusionDetail =
    `Dari ${activeReturnTotal.toLocaleString('id-ID')} pcs barang kembali ke Warehouse/MP ${causePeriodPhrase}, ` +
    `${slowTotalPct}% adalah stok slow moving di toko (${activeTotalCauses.winwin.toLocaleString('id-ID')} pcs sekaligus dibutuhkan Online, ` +
    `${activeTotalCauses.slow_only.toLocaleString('id-ID')} pcs murni slow moving), sedangkan ${activeTotalCauses.online_only.toLocaleString('id-ID')} pcs ` +
    `(${Math.round((activeTotalCauses.online_only / causeDenominator) * 1000) / 10}%) ditarik dari stok toko yang masih laku untuk kebutuhan Online ` +
    `(total irisan kebutuhan Online mencapai ${onlineTotalPct}%). Sisanya berasal dari penutupan toko/bazaar (${activeTotalCauses.closed_bazaar.toLocaleString('id-ID')} pcs) ` +
    `dan Reject (${activeTotalCauses.reject_defect.toLocaleString('id-ID')} pcs).`;

  const causeLabelLookup: Record<keyof DistributionReturnCauses, string> = {
    winwin: 'Slow + Butuh Online',
    slow_only: 'Murni Slow Toko',
    online_only: 'Butuh Online',
    closed_bazaar: 'Tutup / Bazaar',
    reject_defect: 'Reject / Defect',
    other: 'Mutasi Reguler',
  };

  const topReturnedSkus: DistributionReturnedSkuRow[] = Array.from(activeSkuReturnAcc.entries())
    .sort((a, b) => b[1].qty - a[1].qty)
    .slice(0, 30)
    .map(([sku, info]) => {
      const inv = params.inventoryPack.items[sku];
      let primaryCause: keyof DistributionReturnCauses = 'slow_only';
      let bestCauseQty = -1;
      (Object.keys(info.causes) as Array<keyof DistributionReturnCauses>).forEach((k) => {
        if (info.causes[k] > bestCauseQty) {
          bestCauseQty = info.causes[k];
          primaryCause = k;
        }
      });
      const onSales60 = (onlineSalesBySku.get(sku) || []).reduce(
        (sum, [dt, q]) => {
          const a = diffDaysIso(refDate, dt);
          return a >= 0 && a < 60 ? sum + q : sum;
        },
        0
      );
      let storeStk = 0;
      let hubStk = 0;
      if (inv?.stocks) {
        hubStk = Math.max(0, inv.stocks['Warehouse'] || 0) + Math.max(0, inv.stocks['Marketplace'] || 0);
        for (const out of effectiveRetailOutlets) storeStk += Math.max(0, inv.stocks[out] || 0);
      }
      return {
        sku,
        product_name: inv?.product || sku,
        macro_category: inv?.macroCategory || 'LAINNYA',
        return_qty: info.qty,
        primary_cause: primaryCause,
        primary_cause_label: causeLabelLookup[primaryCause],
        stores_count: info.stores.size,
        online_sales_60d: onSales60,
        store_stock: storeStk,
        hub_stock: hubStk,
        causes: info.causes,
      };
    });

  // Store Ranking (Supply vs Sales vs Stock + Near-Term Forecast)
  let totalRetailSalesYtd = 0;
  let totalRetailSales90d = 0;
  let totalRetailSales30d = 0;
  const storeSalesAgg: Record<
    string,
    { ytd: number; d90: number; d30: number; d14: number; tw: number; lw: number }
  > = {};
  for (const out of effectiveRetailOutlets) {
    const odMap = storeSalesByOutletDateAll.get(out);
    let d90 = 0;
    let d30 = 0;
    let d14 = 0;
    let tw = 0;
    let lw = 0;
    let ytd = 0;
    if (odMap) {
      for (const [dt, q] of odMap.entries()) {
        if (dt > refDate) continue;
        if (dt >= yearStartIso) ytd += q;
        const age = diffDaysIso(refDate, dt);
        if (age >= 0 && age < 90) d90 += q;
        if (age >= 0 && age < 30) d30 += q;
        if (age >= 0 && age < 14) d14 += q;
        if (dt >= twStart && dt <= refDate) tw += q;
        else if (dt >= lwStart && dt <= lwEnd) lw += q;
      }
    }
    const ytdEffective = ytd > 0 ? ytd : outletSales[out]?.qty_2026 || 0;
    storeSalesAgg[out] = { ytd: ytdEffective, d90, d30, d14, tw, lw };
    totalRetailSalesYtd += ytdEffective;
    totalRetailSales90d += d90;
    totalRetailSales30d += d30;
  }

  let forecastSales7dTotal = 0;
  let forecastSales14dTotal = 0;
  let forecastSales30dTotal = 0;
  let forecastSupply7dTotal = 0;
  let forecastSupply14dTotal = 0;
  let forecastSupply30dTotal = 0;
  let skuDeficitTotal = 0;

  const activeSupplyDenom = useRollingEarlyYear ? supply90dQty : supplyYtdQty;
  const activeSalesDenom = useRollingEarlyYear ? totalRetailSales90d : totalRetailSalesYtd;

  const storeRanking: DistributionStoreRankingRow[] = effectiveRetailOutlets
    .map((out) => {
      const cfg = storeConfigMap[out];
      const status: 'ACTIVE' | 'CLOSED' = cfg?.status === 'CLOSED' ? 'CLOSED' : 'ACTIVE';
      const sd = ensureStoreDist(out);
      const sl = storeSalesAgg[out] || { ytd: 0, d90: 0, d30: 0, d14: 0, tw: 0, lw: 0 };
      const stk = storeCurrentStock[out] || 0;

      const supMetric = useRollingEarlyYear ? sd.supply_90d : sd.supply_ytd;
      const salesMetric = useRollingEarlyYear ? sl.d90 : sl.ytd;
      const retMetric = useRollingEarlyYear ? sd.return_90d : sd.return_ytd;
      const retCausesMetric = useRollingEarlyYear ? sd.return_causes_90d : sd.return_causes;
      const retByCatMetric = useRollingEarlyYear ? sd.return_by_cat_90d : sd.return_by_cat;

      const supShare = activeSupplyDenom > 0 ? Math.round((supMetric / activeSupplyDenom) * 1000) / 10 : 0;
      const salesShare = activeSalesDenom > 0 ? Math.round((salesMetric / activeSalesDenom) * 1000) / 10 : 0;
      const stockShare = totalStoreStockQty > 0 ? Math.round((stk / totalStoreStockQty) * 1000) / 10 : 0;
      const shareGap = Math.round((supShare - salesShare) * 10) / 10;

      const retRate = supMetric > 0 ? Math.round((retMetric / supMetric) * 1000) / 10 : 0;
      const str30 = stk + sl.d30 > 0 ? Math.round((sl.d30 / (stk + sl.d30)) * 1000) / 10 : 0;
      const ssr30 = sl.d30 > 0 ? Math.round((sd.supply_30d / sl.d30) * 100) / 100 : sd.supply_30d > 0 ? 9.9 : 0;

      const vel14 = sl.d14 / 14;
      const vel30 = sl.d30 / 30;
      const weightedVel = 0.6 * vel14 + 0.4 * vel30;
      const rawMomentum = sl.lw > 0 ? sl.tw / sl.lw : sl.tw > 0 ? 1.15 : 1.0;
      const momentumFactor = Math.round(Math.min(1.35, Math.max(0.75, rawMomentum)) * 100) / 100;
      const effDailyDemand = status === 'CLOSED' ? 0 : weightedVel * momentumFactor;
      const effStk = stk + sd.in_transit_qty;
      const wocWeeks =
        effDailyDemand > 0 ? Math.round((effStk / (effDailyDemand * 7)) * 10) / 10 : effStk > 0 ? 99 : 0;
      const wocFactor = wocWeeks < 5 ? 1.15 : wocWeeks > 12 ? 0.8 : 1.0;

      const fSales7 = status === 'CLOSED' ? 0 : Math.round(effDailyDemand * 7);
      const fSales14 = status === 'CLOSED' ? 0 : Math.round(effDailyDemand * 14);
      const fSales30 = status === 'CLOSED' ? 0 : Math.round(effDailyDemand * 30);

      const fSup7 = status === 'CLOSED' ? 0 : Math.max(0, Math.round(fSales7 * wocFactor));
      const fSup14 = status === 'CLOSED' ? 0 : Math.max(0, Math.round(fSales14 * wocFactor));
      const fSup30 = status === 'CLOSED' ? 0 : Math.max(0, Math.round(fSales30 * wocFactor));
      const skuDef = status === 'CLOSED' ? 0 : storeSkuDeficitNow[out] || 0;

      forecastSales7dTotal += fSales7;
      forecastSales14dTotal += fSales14;
      forecastSales30dTotal += fSales30;
      forecastSupply7dTotal += fSup7;
      forecastSupply14dTotal += fSup14;
      forecastSupply30dTotal += fSup30;
      skuDeficitTotal += skuDef;

      let topRetCat = '-';
      let bestRetCatQty = 0;
      for (const [catName, cq] of Object.entries(retByCatMetric)) {
        if (cq > bestRetCatQty) {
          bestRetCatQty = cq;
          topRetCat = catName;
        }
      }

      let allocStatus: DistributionStoreRankingRow['allocation_status'] = 'Seimbang';
      if (status === 'CLOSED') allocStatus = 'Tutup';
      else if (retRate >= 35 && supMetric >= 200) allocStatus = 'Retur Tinggi';
      else if (shareGap <= -1.2 || (wocWeeks > 0 && wocWeeks < 6)) allocStatus = 'Under-Supplied';
      else if (shareGap >= 1.2 || wocWeeks > 13) allocStatus = 'Over-Supplied';

      return {
        outlet: out,
        cluster: effectiveClusters[out] || 'Other',
        status,
        supply_ytd: sd.supply_ytd,
        supply_wh_ytd: sd.supply_wh_ytd,
        supply_mp_ytd: sd.supply_mp_ytd,
        supply_90d: sd.supply_90d,
        supply_wh_90d: sd.supply_wh_90d,
        supply_mp_90d: sd.supply_mp_90d,
        supply_30d: sd.supply_30d,
        supply_tw: sd.supply_tw,
        supply_lw: sd.supply_lw,
        avg_weekly_supply: Math.round((supMetric / rankingWeeks) * 10) / 10,
        supply_share_pct: supShare,
        sales_ytd: sl.ytd,
        sales_90d: sl.d90,
        sales_30d: sl.d30,
        sales_14d: sl.d14,
        sales_tw: sl.tw,
        sales_lw: sl.lw,
        sales_share_pct: salesShare,
        current_stock: stk,
        stock_share_pct: stockShare,
        in_transit_qty: sd.in_transit_qty,
        effective_stock: effStk,
        share_gap_pct: shareGap,
        return_ytd: sd.return_ytd,
        return_90d: sd.return_90d,
        return_30d: sd.return_30d,
        return_tw: sd.return_tw,
        avg_weekly_return: Math.round((retMetric / rankingWeeks) * 10) / 10,
        net_supply_ytd: sd.supply_ytd - sd.return_ytd,
        return_rate_pct: retRate,
        return_causes: retCausesMetric,
        top_return_category: topRetCat,
        sell_through_30d_pct: str30,
        supply_sales_ratio_30d: ssr30,
        woc_weeks: wocWeeks,
        momentum_factor: momentumFactor,
        forecast_sales_7d: fSales7,
        forecast_sales_14d: fSales14,
        forecast_sales_30d: fSales30,
        forecast_supply_7d: fSup7,
        forecast_supply_14d: fSup14,
        forecast_supply_30d: fSup30,
        sku_deficit_now: skuDef,
        allocation_status: allocStatus,
      };
    })
    .filter((r) => r.supply_ytd > 0 || r.supply_90d > 0 || r.return_ytd > 0 || r.return_90d > 0 || r.sales_ytd > 0 || r.sales_90d > 0 || r.current_stock > 0)
    .sort((a, b) => (useRollingEarlyYear ? b.supply_90d - a.supply_90d : b.supply_ytd - a.supply_ytd));

  const activeCatDistAcc = useRollingEarlyYear ? catDistAcc90d : catDistAcc;
  const activeStoreCatSales = useRollingEarlyYear ? storeCatSales90d : storeCatSalesYtd;
  const catKeysSet = new Set<string>([...MACRO_CATS, ...Object.keys(activeCatDistAcc)]);
  const categoryDistribution: DistributionCategoryRow[] = Array.from(catKeysSet)
    .map((category) => {
      const cd = activeCatDistAcc[category] || { sup: 0, supWh: 0, supMp: 0, ret: 0 };
      return {
        category,
        supply_qty: cd.sup,
        supply_wh_qty: cd.supWh,
        supply_mp_qty: cd.supMp,
        return_qty: cd.ret,
        net_supply_qty: cd.sup - cd.ret,
        return_rate_pct: cd.sup > 0 ? Math.round((cd.ret / cd.sup) * 1000) / 10 : 0,
        store_sales_ytd: activeStoreCatSales[category] || 0,
        store_stock: storeCatStock[category] || 0,
      };
    })
    .filter((c) => c.supply_qty > 0 || c.return_qty > 0 || c.store_sales_ytd > 0 || c.store_stock > 0)
    .sort((a, b) => b.supply_qty - a.supply_qty);

  const supplyWowPct =
    supplyLwQty > 0 ? Math.round(((supplyTwQty - supplyLwQty) / supplyLwQty) * 1000) / 10 : supplyTwQty > 0 ? 100 : 0;

  const distributionAnalytics: DistributionAnalytics = {
    summary: {
      reference_date: refDate,
      elapsed_weeks: elapsedWeeks,
      supply_ytd_qty: supplyYtdQty,
      supply_wh_ytd_qty: supplyWhYtdQty,
      supply_mp_ytd_qty: supplyMpYtdQty,
      supply_90d_qty: supply90dQty,
      supply_wh_90d_qty: supplyWh90dQty,
      supply_mp_90d_qty: supplyMp90dQty,
      supply_2025_qty: supply2025Qty,
      avg_weekly_supply_qty: Math.round((useRollingEarlyYear ? supply90dQty : supplyYtdQty) / rankingWeeks),
      supply_30d_qty: supply30dQty,
      supply_tw_qty: supplyTwQty,
      supply_lw_qty: supplyLwQty,
      supply_wow_pct: supplyWowPct,
      return_ytd_qty: returnYtdQty,
      return_90d_qty: return90dQty,
      return_2025_qty: return2025Qty,
      avg_weekly_return_qty: Math.round((useRollingEarlyYear ? return90dQty : returnYtdQty) / rankingWeeks),
      return_30d_qty: return30dQty,
      return_tw_qty: returnTwQty,
      net_supply_ytd_qty: supplyYtdQty - returnYtdQty,
      return_rate_pct:
        activeSupplyDenom > 0 ? Math.round((activeReturnTotal / activeSupplyDenom) * 1000) / 10 : 0,
      store_sales_ytd_qty: totalRetailSalesYtd,
      store_sales_90d_qty: totalRetailSales90d,
      store_sales_30d_qty: totalRetailSales30d,
      total_store_stock_qty: totalStoreStockQty,
      total_hub_stock_qty: totalHubStockQty,
      wh_stock_qty: whStockQty,
      mp_stock_qty: mpStockQty,
      in_transit_active_qty: inTransitActiveQty,
      in_transit_window_days: ACTIVE_DISPATCHED_WINDOW_DAYS,
      in_transit_to_stores_qty: activeDispToStoreQty,
      in_transit_to_wh1_qty: activeDispToWh1Qty,
      in_transit_to_wh2_qty: activeDispToWh2Qty,
      sell_through_30d_pct:
        totalStoreStockQty + totalRetailSales30d > 0
          ? Math.round((totalRetailSales30d / (totalStoreStockQty + totalRetailSales30d)) * 1000) / 10
          : 0,
      supply_sales_ratio_30d:
        totalRetailSales30d > 0 ? Math.round((supply30dQty / totalRetailSales30d) * 100) / 100 : 0,
      forecast_sales_7d_total: forecastSales7dTotal,
      forecast_sales_14d_total: forecastSales14dTotal,
      forecast_sales_30d_total: forecastSales30dTotal,
      forecast_supply_7d_total: forecastSupply7dTotal,
      forecast_supply_14d_total: forecastSupply14dTotal,
      forecast_supply_30d_total: forecastSupply30dTotal,
      sku_deficit_total: skuDeficitTotal,
      current_year: currentYear,
      prev_year: prevYear,
      rolling_window_days: 90,
      ranking_basis: rankingBasis,
      ranking_basis_label: rankingBasisLabel,
    },
    weekly_series: weeklySeries,
    monthly_series: distMonthlySeries,
    rolling_monthly_series: rollingMonthlySeries,
    yearly_series: yearlySeries,
    daily_series: dailySeries,
    day_of_week_profile: dayOfWeekProfile,
    supply_by_log_type: supplyByLogType,
    return_causes: {
      total_return_qty: activeReturnTotal,
      buckets: causeBuckets,
      conclusion_headline: conclusionHeadline,
      conclusion_detail: conclusionDetail,
    },
    top_returned_skus: topReturnedSkus,
    store_ranking: storeRanking,
    category_distribution: categoryDistribution,
  };

  // 11. Global Stock Overview & Location Mapping (merchandise only)
  const GLOBAL_GROUP_LABELS: Record<GlobalStockGroupKey, string> = {
    wh2_buffer: 'WH 2 · Warehouse (Buffer)',
    wh1_online: 'WH 1 · Marketplace (Online)',
    store_active: 'Store Fisik Aktif',
    bazaar_closed: 'Bazaar / Outlet Tutup',
    internal_wh: 'Gudang Internal / Operasional',
  };
  const globalLocAcc = new Map<
    string,
    { positiveStock: number; negativeStock: number; netStock: number; skuCount: number; catMap: Record<string, number> }
  >();
  const uniqueSkusInStock = new Set<string>();
  let totalStaticPos = 0;
  let totalStaticNet = 0;
  let totalNegAdj = 0;
  let totalNegSkuPairs = 0;
  for (const [sku, inv] of Object.entries(params.inventoryPack.items || {})) {
    let anyPositive = false;
    for (const [out, rawQty] of Object.entries(inv.stocks || {})) {
      const q = Number(rawQty) || 0;
      if (q === 0) continue;
      let acc = globalLocAcc.get(out);
      if (!acc) {
        acc = { positiveStock: 0, negativeStock: 0, netStock: 0, skuCount: 0, catMap: {} };
        globalLocAcc.set(out, acc);
      }
      acc.netStock += q;
      totalStaticNet += q;
      if (q > 0) {
        acc.positiveStock += q;
        acc.skuCount += 1;
        acc.catMap[inv.macroCategory] = (acc.catMap[inv.macroCategory] || 0) + q;
        totalStaticPos += q;
        anyPositive = true;
      } else {
        acc.negativeStock += q;
        totalNegAdj += q;
        totalNegSkuPairs += 1;
      }
    }
    if (anyPositive) uniqueSkusInStock.add(sku);
  }
  for (const [out, dQty] of Object.entries(dispatchedInByOutlet)) {
    if (dQty > 0 && !globalLocAcc.has(out)) {
      globalLocAcc.set(out, { positiveStock: 0, negativeStock: 0, netStock: 0, skuCount: 0, catMap: {} });
    }
  }

  const totalGlobalEffective = Math.max(1, totalStaticPos + activeDispTotalQty);

  const groupAcc: Record<
    GlobalStockGroupKey,
    { qty: number; dispatched: number; count: number }
  > = {
    wh2_buffer: { qty: 0, dispatched: 0, count: 0 },
    wh1_online: { qty: 0, dispatched: 0, count: 0 },
    store_active: { qty: 0, dispatched: 0, count: 0 },
    bazaar_closed: { qty: 0, dispatched: 0, count: 0 },
    internal_wh: { qty: 0, dispatched: 0, count: 0 },
  };
  const clusterAcc = new Map<
    string,
    { count: number; staticStock: number; dispatched: number }
  >();

  const globalLocations: GlobalStockLocationRow[] = Array.from(globalLocAcc.entries())
    .map(([outlet, acc]) => {
      const cfg = storeConfigMap[outlet] || inferOutletMeta(outlet);
      const dispIn = dispatchedInByOutlet[outlet] || 0;
      let group: GlobalStockGroupKey;
      if (outlet === DEALPOS_WH2_BUFFER) group = 'wh2_buffer';
      else if (outlet === DEALPOS_WH1_ONLINE) group = 'wh1_online';
      else if (cfg.type === 'Fisik' && cfg.status !== 'CLOSED') group = 'store_active';
      else if (cfg.type === 'Fisik' && cfg.status === 'CLOSED') group = 'bazaar_closed';
      else group = 'internal_wh';

      const posQty = acc.positiveStock;
      const g = groupAcc[group];
      g.qty += posQty;
      g.dispatched += dispIn;
      g.count += 1;

      if (group === 'store_active') {
        const cl = cfg.cluster || 'Other';
        const ca = clusterAcc.get(cl) || { count: 0, staticStock: 0, dispatched: 0 };
        ca.count += 1;
        ca.staticStock += posQty;
        ca.dispatched += dispIn;
        clusterAcc.set(cl, ca);
      }

      const catTot = Math.max(1, Object.values(acc.catMap).reduce((a, b) => a + b, 0));
      const topCats = Object.entries(acc.catMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, qty]) => ({
          name,
          qty: Math.round(qty),
          pct: Math.round((qty / catTot) * 1000) / 10,
        }));

      const displayStatic = posQty > 0 || dispIn > 0 ? posQty : acc.netStock;
      const effStk = posQty > 0 || dispIn > 0 ? posQty + dispIn : acc.netStock;
      return {
        outlet,
        group,
        group_label: GLOBAL_GROUP_LABELS[group],
        cluster: cfg.cluster || 'Other',
        type: cfg.type,
        status: cfg.status,
        static_stock: Math.round(displayStatic),
        negative_stock: acc.negativeStock < 0 ? Math.round(acc.negativeStock) : undefined,
        dispatched_in: Math.round(dispIn),
        effective_stock: Math.round(effStk),
        share_of_global_pct:
          effStk > 0 ? Math.round((effStk / totalGlobalEffective) * 1000) / 10 : 0,
        sku_count: acc.skuCount,
        top_categories: topCats,
      };
    })
    .sort((a, b) => b.effective_stock - a.effective_stock);

  const storeTotalPosPlusOtw = Math.max(
    1,
    groupAcc.store_active.qty + groupAcc.store_active.dispatched
  );
  const globalClusters: GlobalStockClusterRow[] = Array.from(clusterAcc.entries())
    .map(([cluster, ca]) => ({
      cluster,
      outlet_count: ca.count,
      static_stock: Math.round(ca.staticStock),
      dispatched_in: Math.round(ca.dispatched),
      effective_stock: Math.round(ca.staticStock + ca.dispatched),
      share_of_store_pct:
        Math.round(((ca.staticStock + ca.dispatched) / storeTotalPosPlusOtw) * 1000) / 10,
    }))
    .sort((a, b) => b.effective_stock - a.effective_stock);

  const globalStockOverview: GlobalStockOverview = {
    reference_date: refDate,
    total_static_positive_qty: Math.round(totalStaticPos),
    total_static_net_qty: Math.round(totalStaticNet),
    total_negative_adjustment_qty: Math.round(totalNegAdj),
    total_negative_sku_pairs: totalNegSkuPairs,
    total_dispatched_active_qty: Math.round(activeDispTotalQty),
    total_global_effective_qty: Math.round(totalStaticPos + activeDispTotalQty),
    total_unique_skus_in_stock: uniqueSkusInStock.size,
    groups: [
      ...(['wh2_buffer', 'wh1_online', 'store_active', 'bazaar_closed', 'internal_wh'] as GlobalStockGroupKey[]).map(
        (key) => {
          const g = groupAcc[key];
          return {
            key,
            label: GLOBAL_GROUP_LABELS[key],
            qty: Math.round(g.qty),
            dispatched_in: Math.round(g.dispatched),
            effective_qty: Math.round(g.qty + g.dispatched),
            share_pct: Math.round((g.qty / totalGlobalEffective) * 1000) / 10,
            outlet_count: g.count,
          };
        }
      ),
      {
        key: 'dispatched_otw',
        label: `Dispatched (OTW ≤ ${ACTIVE_DISPATCHED_WINDOW_DAYS} hr)`,
        qty: Math.round(activeDispTotalQty),
        dispatched_in: Math.round(activeDispTotalQty),
        effective_qty: Math.round(activeDispTotalQty),
        share_pct: Math.round((activeDispTotalQty / totalGlobalEffective) * 1000) / 10,
        outlet_count: dispatchedByDestination.filter((d) => d.active_qty > 0).length,
      },
    ],
    clusters: globalClusters,
    locations: globalLocations,
  };

  return {
    metadata: {
      generated_at: new Date().toISOString(),
      reference_date: refDate,
      current_year: currentYear,
      prev_year: prevYear,
      history_window_start: historyStartDate,
      matrix_sales_window_label: matrixSalesWindowLabel,
      total_sales_2025: { qty: tot25Qty, amount: tot25Amt },
      total_sales_2026: { qty: tot26Qty, amount: tot26Amt },
      balancing_summary: {
        interstore_lines: rebalancingRecs.length,
        interstore_skus: new Set(rebalancingRecs.map((r) => r.sku)).size,
        interstore_qty: rebalancingRecs.reduce((s, r) => s + r.quantity, 0),
        interstore_value: rebalancingRecs.reduce((s, r) => s + r.quantity * r.price, 0),
        pull_lines: pullRecs.length,
        pull_skus: new Set(pullRecs.map((r) => r.sku)).size,
        pull_qty: pullRecs.reduce((s, r) => s + r.quantity, 0),
        pull_value: pullRecs.reduce((s, r) => s + r.quantity * r.price, 0),
        replenish_mp_lines: replenishMpRecs.length,
        replenish_mp_skus: new Set(replenishMpRecs.map((r) => r.sku)).size,
        replenish_mp_qty: replenishMpRecs.reduce((s, r) => s + r.quantity, 0),
        replenish_mp_value: replenishMpRecs.reduce((s, r) => s + r.quantity * r.price, 0),
        supply_store_from_wh2_qty: supplyStoreFromWh2Qty,
        supply_store_from_wh1_qty: supplyStoreFromWh1Qty,
        replenish_wh1_lines: replenishWh1Recs.length,
        replenish_wh1_skus: new Set(replenishWh1Recs.map((r) => r.sku)).size,
        replenish_wh1_qty: replenishWh1Recs.reduce((s, r) => s + r.quantity, 0),
        replenish_wh1_from_wh2_qty: replenishWh1FromWh2Qty,
        replenish_wh1_from_store_qty: replenishWh1FromStoreQty,
        pull_to_wh2_from_store_qty: pullToWh2FromStoreQty,
        pull_to_wh2_from_wh1_qty: pullToWh2FromWh1Qty,
        dispatched_active_qty: activeDispTotalQty,
        dispatched_active_skus: activeDispSkusAll.size,
        dispatched_to_store_qty: activeDispToStoreQty,
        dispatched_ghosts_filtered: dispatchedGhostsCount,
      },
      data_freshness: {
        inventory_updated_at: params.freshnessHints?.inventoryUpdatedAt || params.inventoryPack.updatedAt,
        inventory_skus: Object.keys(params.inventoryPack.items || {}).length,
        outbound_min_date: minSalesDate,
        outbound_max_date: maxSalesDate || refDate,
        outbound_updated_at: params.freshnessHints?.outboundUpdatedAt || '',
        transfer_min_date: transferMinDate,
        transfer_max_date: transferMaxDate,
        transfer_updated_at: params.freshnessHints?.transferUpdatedAt || '',
        newly_detected_outlets: newlyDetectedOutlets,
      },
    },
    cluster_summary: clusterSum,
    monthly_trend: monthlyTrendList,
    color_groups_reference: COLOR_GROUPS,
    interstore_recommendations: rebalancingRecs,
    pull_recommendations: pullRecs,
    replenish_wh1_recommendations: replenishWh1Recs,
    replenish_mp_recommendations: replenishMpRecs,
    dispatched_inventory: dispatchedInventory,
    global_stock_overview: globalStockOverview,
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
      paperbag_dispatched_active_qty: paperbagActiveQty,
      outlet_analysis: paperbagOutletAnalysis,
    },
    category_mapping: categoryMappingAll,
    color_mapping: colorMappingAll,
    store_mappings: storeMappings,
    store_metadata: effectiveStoreMetadata,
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
    online_channels: effectiveOnlineChannels,
    distribution_analytics: distributionAnalytics,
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
  const { replenish_mp_recommendations, active_catalog, sku_history, dispatched_inventory, ...restCore } = full;
  const dispatchedItems = dispatched_inventory?.items || [];
  const coreDispatched: DispatchedInventorySummary | undefined = dispatched_inventory
    ? {
        ...dispatched_inventory,
        items: undefined,
      }
    : undefined;
  return {
    core: {
      ...restCore,
      dispatched_inventory: coreDispatched,
    },
    heavy: {
      replenish_mp_recommendations: replenish_mp_recommendations || [],
      active_catalog: active_catalog || [],
      dispatched_items: dispatchedItems,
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
    'Total Stok', 'OTW Kecil', 'OTW Besar', 'Stok Efektif (+OTW)',
    'Pakai/Hari', 'Coverage (Hr)', 'Status', 'Rekomendasi Kecil', 'Rekomendasi Besar', 'Total Kirim', 'Keterangan',
  ];
  const bodyRows = rows.map((r) => [
    r.outlet, r.cluster, r.zone_label, r.lead_time, r.stock_kecil, r.stock_besar,
    r.total_stock, r.otw_kecil || 0, r.otw_besar || 0, r.effective_total ?? r.total_stock,
    r.daily_usage, r.days_of_coverage, r.status, r.recommended_kecil,
    r.recommended_besar, r.recommended_allocation, r.dealpos_note,
  ]);
  downloadCsvFile(`DealPOS_Paperbag_Allocation_${new Date().toISOString().slice(0, 10)}.csv`, headers, bodyRows);
}

export function exportDistributionRankingCsv(
  filename: string,
  rows: DistributionStoreRankingRow[]
): void {
  const headers = [
    'Ranking', 'Outlet', 'Cluster', 'Status',
    'Supply YTD (pcs)', 'Supply WH (pcs)', 'Supply MP (pcs)', 'Avg Supply/Mgg', '% Share Supply',
    'Jual Store YTD (pcs)', 'Jual 30 Hr (pcs)', '% Share Sales', 'Gap Supply vs Sales (%)',
    'Stok Saat Ini (pcs)', '% Share Stok', 'In-Transit Aktif (<=21 hr)', 'Stok Efektif (+OTW)', 'WOC (Minggu)', 'Sell-Through 30 Hr (%)',
    'Retur ke Gudang YTD (pcs)', 'Avg Retur/Mgg', 'Return Rate (%)', 'Net Supply (pcs)',
    'Proyeksi Kirim 7 Hr', 'Proyeksi Kirim 14 Hr', 'Proyeksi Kirim 30 Hr', 'Defisit SKU Sekarang', 'Status Alokasi',
  ];
  const bodyRows = rows.map((r, i) => [
    i + 1,
    r.outlet,
    r.cluster,
    r.status,
    r.supply_ytd,
    r.supply_wh_ytd,
    r.supply_mp_ytd,
    r.avg_weekly_supply,
    r.supply_share_pct,
    r.sales_ytd,
    r.sales_30d,
    r.sales_share_pct,
    r.share_gap_pct,
    r.current_stock,
    r.stock_share_pct,
    r.in_transit_qty,
    r.effective_stock ?? r.current_stock + r.in_transit_qty,
    r.woc_weeks,
    r.sell_through_30d_pct,
    r.return_ytd,
    r.avg_weekly_return,
    r.return_rate_pct,
    r.net_supply_ytd,
    r.forecast_supply_7d,
    r.forecast_supply_14d,
    r.forecast_supply_30d,
    r.sku_deficit_now,
    r.allocation_status,
  ]);
  downloadCsvFile(filename, headers, bodyRows);
}

export function exportDispatchedItemsCsv(
  filename: string,
  rows: DispatchedItemRow[]
): void {
  const headers = [
    'Grup Item', 'Tgl Kirim (Dispatch)', 'Estimasi Tiba', 'Umur (Hari)', 'Status Window',
    'Sumber', 'Tujuan', 'Tipe Tujuan', 'Cluster Tujuan',
    'SKU', 'Produk', 'Varian', 'Kategori', 'Qty', 'Jenis Mutasi',
  ];
  const bodyRows = rows.map((r) => [
    r.item_group === 'paperbag' ? 'Paperbag' : 'Produk Jualan',
    r.dispatch_date,
    r.estimated_arrival,
    r.age_days,
    r.is_active_window ? `Aktif <= ${ACTIVE_DISPATCHED_WINDOW_DAYS} hr` : 'Tertunda 22-30 hr',
    r.source,
    r.destination,
    r.destination_type === 'WH1_Online' ? 'WH 1 (Online)' : r.destination_type === 'WH2_Buffer' ? 'WH 2 (Buffer)' : r.destination_type,
    r.destination_cluster,
    r.sku,
    r.product_name,
    r.variant,
    r.macro_category,
    r.qty,
    r.log_type,
  ]);
  downloadCsvFile(filename, headers, bodyRows);
}

export function exportGlobalStockCsv(
  filename: string,
  rows: GlobalStockLocationRow[]
): void {
  const headers = [
    'Lokasi / Outlet', 'Grup Stok', 'Cluster', 'Tipe', 'Status',
    'Stok Fisik', 'Dispatched OTW (<=21 hr)', 'Stok Efektif (+OTW)',
    '% Global Efektif', 'Jml SKU (>0)', 'Top Kategori',
  ];
  const bodyRows = rows.map((r) => [
    r.outlet,
    r.group_label,
    r.cluster,
    r.type,
    r.status,
    r.static_stock,
    r.dispatched_in,
    r.effective_stock,
    r.share_of_global_pct,
    r.sku_count,
    r.top_categories.map((c) => `${c.name} ${c.pct}%`).join(', '),
  ]);
  downloadCsvFile(filename, headers, bodyRows);
}
