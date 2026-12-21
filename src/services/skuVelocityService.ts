import {
  fetchAnalyticsWatermark,
  fetchBalancingHeavy,
} from './balancingAnalyticsService';

export type SlowMovingWindowDays = 14 | 30 | 60;

export const SLOW_MOVING_WINDOW_OPTIONS: Array<{
  days: SlowMovingWindowDays;
  label: string;
  shortLabel: string;
}> = [
  { days: 14, label: '14 Hari', shortLabel: '14h' },
  { days: 30, label: '30 Hari', shortLabel: '30h' },
  { days: 60, label: '60 Hari', shortLabel: '60h' },
];

export interface SkuVelocityInfo {
  sku: string;
  /** Gabungan penjualan ~14 hari terakhir (minggu ini + minggu lalu, Online + Store) */
  sales14d: number;
  /** Gabungan penjualan 30 hari terakhir (Online + Store) */
  sales30d: number;
  /** Gabungan penjualan 60 hari terakhir (Online + Store) */
  sales60d: number;
  /** Gabungan penjualan sepanjang tahun berjalan (Online + Store). 0 = produk baru/belum launch. */
  salesYtd: number;
}

export interface SkuVelocityBundle {
  map: Map<string, SkuVelocityInfo>;
  referenceDate: string;
  versionTag: string;
  coveredSkus: number;
  fetchedAt: number;
}

const VELOCITY_SWR_MS = 10 * 60_000;
let cachedBundle: SkuVelocityBundle | null = null;
let inflightPromise: Promise<SkuVelocityBundle | null> | null = null;

export function normalizeSlowMovingWindowDays(val: unknown): SlowMovingWindowDays {
  const n = Number(val);
  if (n === 14 || n === 30 || n === 60) return n;
  return 60;
}

export function getCachedSkuVelocityBundle(): SkuVelocityBundle | null {
  return cachedBundle;
}

/**
 * Watermark-gated loader for combined Online + Store SKU sales velocity from Supabase C.
 * Zero egress against Supabase A. Reuses the IndexedDB cache written by BalancingAnalyticsView.
 */
export async function fetchSkuVelocityBundle(
  forceRefresh = false
): Promise<SkuVelocityBundle | null> {
  if (!forceRefresh && cachedBundle && Date.now() - cachedBundle.fetchedAt < VELOCITY_SWR_MS) {
    return cachedBundle;
  }
  if (!forceRefresh && inflightPromise) {
    return inflightPromise;
  }

  const run = async (): Promise<SkuVelocityBundle | null> => {
    try {
      const wm = await fetchAnalyticsWatermark();
      if (!wm || !wm.heavy_path) return cachedBundle;

      if (
        !forceRefresh &&
        cachedBundle &&
        cachedBundle.versionTag === wm.version_tag &&
        cachedBundle.map.size > 0
      ) {
        cachedBundle = { ...cachedBundle, fetchedAt: Date.now() };
        return cachedBundle;
      }

      const heavy = await fetchBalancingHeavy(wm, forceRefresh);
      if (!heavy || !Array.isArray(heavy.active_catalog)) return cachedBundle;

      const map = new Map<string, SkuVelocityInfo>();
      for (let i = 0; i < heavy.active_catalog.length; i++) {
        const entry = heavy.active_catalog[i];
        const sku = String(entry?.sku || '').trim().toUpperCase();
        if (!sku) continue;
        map.set(sku, {
          sku,
          sales14d: Math.max(0, (Number(entry.tot_sales_tw) || 0) + (Number(entry.tot_sales_lw) || 0)),
          sales30d: Math.max(0, Number(entry.tot_sales_l30) || 0),
          sales60d: Math.max(0, Number(entry.tot_sales_l60) || 0),
          salesYtd: Math.max(0, Number(entry.tot_sales_ytd) || 0),
        });
      }

      const bundle: SkuVelocityBundle = {
        map,
        referenceDate: wm.reference_date || '',
        versionTag: wm.version_tag || '',
        coveredSkus: map.size,
        fetchedAt: Date.now(),
      };
      cachedBundle = bundle;
      return bundle;
    } catch (err) {
      console.warn('[SkuVelocity] Gagal memuat snapshot kecepatan jual (mode aman tanpa slow-moving):', err);
      return cachedBundle;
    } finally {
      inflightPromise = null;
    }
  };

  inflightPromise = run();
  return inflightPromise;
}

/**
 * Checks whether a SKU qualifies as Slow Moving under the configured window (14 / 30 / 60 days).
 * STRICT INVARIANT: Products with `salesYtd <= 0` (new arrivals / unlaunched stock) and
 * SKUs absent from the analytics snapshot always return `false` so fresh stock is never sent to Rack E/I.
 */
export function isSkuSlowMoving(
  sku: string,
  velocityMap?: Map<string, SkuVelocityInfo> | null,
  windowDays: SlowMovingWindowDays = 60
): boolean {
  if (!velocityMap || velocityMap.size === 0) return false;
  const info = velocityMap.get(String(sku || '').trim().toUpperCase());
  if (!info || info.salesYtd <= 0) return false;
  if (windowDays === 14) return info.sales14d <= 0;
  if (windowDays === 30) return info.sales30d <= 0;
  return info.sales60d <= 0;
}

/**
 * Priority rank for filling Rack E / I: longest-idle SKUs first (`0` = 60+ days idle).
 */
export function getSkuSlowMovingRank(
  sku: string,
  velocityMap?: Map<string, SkuVelocityInfo> | null
): number {
  if (!velocityMap || velocityMap.size === 0) return 3;
  const info = velocityMap.get(String(sku || '').trim().toUpperCase());
  if (!info || info.salesYtd <= 0) return 3;
  if (info.sales60d <= 0) return 0;
  if (info.sales30d <= 0) return 1;
  if (info.sales14d <= 0) return 2;
  return 3;
}

export function getSlowMovingIdleLabel(
  sku: string,
  velocityMap?: Map<string, SkuVelocityInfo> | null,
  windowDays: SlowMovingWindowDays = 60
): string | null {
  if (!isSkuSlowMoving(sku, velocityMap, windowDays)) return null;
  const info = velocityMap!.get(String(sku || '').trim().toUpperCase())!;
  if (info.sales60d <= 0) return 'Slow Moving · 0 terjual 60+ hr';
  if (info.sales30d <= 0) return 'Slow Moving · 0 terjual 30+ hr';
  return 'Slow Moving · 0 terjual ~14 hr';
}
