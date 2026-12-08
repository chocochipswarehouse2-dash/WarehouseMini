/**
 * Physical stock store + loader hook for the Inventory page.
 *
 * - Data lives in a module-level Map<sku, rows[]> so leaving/re-entering the tab is instant (0ms).
 * - A realtime `log_produk` event only marks the SKU dirty. Dirty SKUs are re-fetched in ONE batched
 *   request (max latency ~800ms) and only those SKUs are replaced. No full-list copy, no per-event render.
 * - Bulk operations (CSV import, SO approve) that touch many SKUs fall back to one full reload.
 * - IndexedDB snapshot is written at most once every few seconds, never inside a React state updater.
 * - NEVER mutates stock on its own: this is a read-only mirror of stok_real_fisik (derived from log_produk).
 */
import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import type { StockRealtimeItem } from '../../types';
import {
  fetchSupabaseStokFisikDirect,
  getMemoryStokFisikCache,
  syncSmartLowEgressCache,
} from '../../services/supabase';
import { getAllInventoryStocksFromLocalDb } from '../../services/localDb';
import { globalRealtimeStore } from '../../services/store';

const CATCHUP_STALE_MS = 45 * 1000;

// ----------------------------------------------------------------
// Module-level store
// ----------------------------------------------------------------
const stockBySku = new Map<string, StockRealtimeItem[]>();
let loadedAt = 0;
let lastSyncedAtTs = 0;
let lastAppliedMemRef: StockRealtimeItem[] | null = null;

const skuKey = (s: unknown): string => String(s || '').trim().toUpperCase();
const locKey = (l: unknown): string => String(l || '').trim().toUpperCase();

function pushNormalizedRow(bucket: StockRealtimeItem[], row: StockRealtimeItem): void {
  const cleanSku = skuKey(row.sku);
  const cleanLoc = locKey(row.lokasi);
  if (!cleanSku || !cleanLoc || cleanLoc === '-') return;
  const qty = Number(row.sisa_stok) || 0;
  if (qty === 0) return;

  const canonicalId = `${cleanSku}_${cleanLoc}`;
  const rawId = String(row.id || '');
  const isLegacyIndexedId = rawId !== canonicalId && rawId.startsWith(`${canonicalId}_`);

  const existingIdx = bucket.findIndex((b) => locKey(b.lokasi) === cleanLoc);
  if (existingIdx === -1) {
    bucket.push({
      ...row,
      id: canonicalId,
      sku: cleanSku,
      lokasi: cleanLoc,
      sisa_stok: qty,
    });
  } else {
    const existing = bucket[existingIdx];
    const existingRawArea = String(existing.area || '').trim().toUpperCase();
    const rowRawArea = String(row.area || '').trim().toUpperCase();
    // Only sum if the two rows originate from genuinely different area groups in stok_real_fisik;
    // otherwise treat as duplicate cache entry and keep the canonical/latest value
    if (existingRawArea && rowRawArea && existingRawArea !== rowRawArea) {
      existing.sisa_stok = (Number(existing.sisa_stok) || 0) + qty;
    } else if (!isLegacyIndexedId && row.updated_at && (!existing.updated_at || row.updated_at >= existing.updated_at)) {
      existing.sisa_stok = qty;
      existing.updated_at = row.updated_at;
    }
  }
}

function replaceAll(list: StockRealtimeItem[]): void {
  stockBySku.clear();
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const key = skuKey(row.sku);
    if (!key) continue;
    let bucket = stockBySku.get(key);
    if (!bucket) {
      bucket = [];
      stockBySku.set(key, bucket);
    }
    pushNormalizedRow(bucket, row);
  }
  loadedAt = Date.now();
}

export function applyDelta(skus: string[], rows: StockRealtimeItem[]): void {
  for (let i = 0; i < skus.length; i++) stockBySku.delete(skus[i]);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const key = skuKey(row.sku);
    if (!key) continue;
    let bucket = stockBySku.get(key);
    if (!bucket) {
      bucket = [];
      stockBySku.set(key, bucket);
    }
    pushNormalizedRow(bucket, row);
  }
}

export function getStockBySku(): Map<string, StockRealtimeItem[]> {
  return stockBySku;
}

export function flattenStock(): StockRealtimeItem[] {
  const out: StockRealtimeItem[] = [];
  stockBySku.forEach((rows) => {
    for (let i = 0; i < rows.length; i++) out.push(rows[i]);
  });
  return out;
}

const isStoreEmpty = (): boolean => stockBySku.size === 0;

// ----------------------------------------------------------------
// Hook
// ----------------------------------------------------------------
export type InventoryLoadPhase = 'loading' | 'ready' | 'syncing' | 'error';

export interface UseInventoryStock {
  /** Bumps whenever the underlying store changed. Use as a memo dependency. */
  version: number;
  phase: InventoryLoadPhase;
  error: string | null;
  isEmpty: boolean;
  lastSyncedAt: number;
  reload: (manual?: boolean) => Promise<void>;
}

export function useInventoryStock(): UseInventoryStock {
  const [version, setVersion] = useState(0);
  const [phase, setPhase] = useState<InventoryLoadPhase>(() => (isStoreEmpty() ? 'loading' : 'ready'));
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number>(() => lastSyncedAtTs);
  const loadingRef = useRef(false);
  const bump = useCallback(() => {
    startTransition(() => {
      setVersion((v) => v + 1);
    });
  }, []);

  const markSyncedNow = useCallback((ts = Date.now(), forceUi = false) => {
    loadedAt = ts;
    if (forceUi || lastSyncedAtTs === 0 || Math.abs(ts - lastSyncedAtTs) >= 60_000) {
      lastSyncedAtTs = ts;
      setLastSyncedAt(ts);
    }
  }, []);

  const reload = useCallback(
    async (manual = false): Promise<void> => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      try {
        // 1. Instant paint from cache when the store is cold
        if (isStoreEmpty()) {
          const mem = getMemoryStokFisikCache();
          if (mem && mem.length > 0) {
            lastAppliedMemRef = mem;
            replaceAll(mem);
            loadedAt = 0; // cache hydrate is not yet verified against server
            bump();
          } else {
            try {
              const local = await getAllInventoryStocksFromLocalDb();
              if (local && local.length > 0) {
                replaceAll(local);
                loadedAt = 0;
                bump();
              }
            } catch {
              /* IndexedDB unavailable: continue to network */
            }
          }
        }

        // 2. Non-manual enter / re-enter: run lightweight ~250B delta catch-up instead of 1.2 MB full download
        if (!manual && !isStoreEmpty()) {
          if (Date.now() - loadedAt < CATCHUP_STALE_MS) {
            setPhase('ready');
            return;
          }
          setPhase('syncing');
          setError(null);
          await syncSmartLowEgressCache().catch(() => {});
          markSyncedNow(Date.now(), false);
          setPhase('ready');
          return;
        }

        setPhase(isStoreEmpty() ? 'loading' : 'syncing');
        setError(null);

        const list = await fetchSupabaseStokFisikDirect(manual);
        if (list && list.length > 0) {
          lastAppliedMemRef = getMemoryStokFisikCache() || list;
          replaceAll(list);
          markSyncedNow(Date.now(), true);
          bump();
          setPhase('ready');
        } else if (isStoreEmpty()) {
          setError('Data stok fisik tidak dapat dimuat dari Supabase. Silakan klik Muat Ulang.');
          setPhase('error');
        } else {
          markSyncedNow(Date.now(), false);
          setPhase('ready');
        }
      } catch (e: any) {
        if (isStoreEmpty()) {
          setError(e?.message || 'Gagal memuat data stok fisik');
          setPhase('error');
        } else {
          setPhase('ready');
        }
      } finally {
        loadingRef.current = false;
      }
    },
    [bump, markSyncedNow]
  );

  // Initial load
  useEffect(() => {
    reload(false);
  }, [reload]);

  // Listen for delta SKU patches, catalog refreshes, and manual hard updates
  useEffect(() => {
    let softTimer: ReturnType<typeof setTimeout> | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;

    const handleSkuLocationsPatched = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      const rawSkus = Array.isArray(detail?.skus) ? detail.skus : [];
      const cleanSkus = rawSkus.map((s: unknown) => skuKey(s)).filter(Boolean);
      if (cleanSkus.length === 0) return;
      const stocks: StockRealtimeItem[] = Array.isArray(detail?.stocks) ? detail.stocks : [];

      applyDelta(cleanSkus, stocks);
      lastAppliedMemRef = getMemoryStokFisikCache();
      markSyncedNow(Date.now(), true);
      bump();
      setPhase('ready');
    };

    const handleSmartSyncCompleted = (ev: Event) => {
      const ts = Number((ev as CustomEvent)?.detail?.timestamp) || Date.now();
      markSyncedNow(ts, false);
    };

    const handleCatalogOrLocationSoftUpdate = () => {
      if (softTimer) clearTimeout(softTimer);
      softTimer = setTimeout(() => {
        const mem = getMemoryStokFisikCache();
        if (mem && mem.length > 0) {
          if (mem === lastAppliedMemRef) {
            setPhase('ready');
            return;
          }
          lastAppliedMemRef = mem;
          replaceAll(mem);
          markSyncedNow(Date.now(), true);
          bump();
          setPhase('ready');
        } else {
          reload(false);
        }
      }, 300);
    };

    const handleInventoryHardUpdate = () => {
      if (hardTimer) clearTimeout(hardTimer);
      hardTimer = setTimeout(() => {
        reload(true);
      }, 300);
    };

    window.addEventListener('wms_sku_locations_patched', handleSkuLocationsPatched);
    window.addEventListener('wms_smart_sync_completed', handleSmartSyncCompleted);
    window.addEventListener('wms_full_locations_refreshed', handleCatalogOrLocationSoftUpdate);
    window.addEventListener('wms_catalog_updated', handleCatalogOrLocationSoftUpdate);
    window.addEventListener('wms_inventory_updated', handleInventoryHardUpdate);
    window.addEventListener('wms_stock_updated', handleInventoryHardUpdate);
    return () => {
      if (softTimer) clearTimeout(softTimer);
      if (hardTimer) clearTimeout(hardTimer);
      window.removeEventListener('wms_sku_locations_patched', handleSkuLocationsPatched);
      window.removeEventListener('wms_smart_sync_completed', handleSmartSyncCompleted);
      window.removeEventListener('wms_full_locations_refreshed', handleCatalogOrLocationSoftUpdate);
      window.removeEventListener('wms_catalog_updated', handleCatalogOrLocationSoftUpdate);
      window.removeEventListener('wms_inventory_updated', handleInventoryHardUpdate);
      window.removeEventListener('wms_stock_updated', handleInventoryHardUpdate);
    };
  }, [bump, markSyncedNow, reload]);

  // Fallback for bulk log_produk events without an individual SKU (per-SKU deltas flow via App.tsx -> wms_sku_locations_patched)
  useEffect(() => {
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const onLog = (payload: any) => {
      const sku = skuKey(payload?.new?.sku || payload?.old?.sku);
      if (!sku) {
        if (fallbackTimer) clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(() => {
          reload(true);
        }, 1200);
      }
    };

    const unsub = globalRealtimeStore.subscribe('log_produk', onLog);
    return () => {
      unsub();
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [reload]);

  return { version, phase, error, isEmpty: isStoreEmpty(), lastSyncedAt, reload };
}
