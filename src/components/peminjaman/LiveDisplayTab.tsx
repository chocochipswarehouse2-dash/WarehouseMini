import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Plus,
  Trash2,
  RefreshCw,
  Upload,
  Download,
  Copy,
  Check,
  Search,
  MoreHorizontal,
  Table,
  LayoutGrid,
  ShoppingBag,
  AlertCircle,
  CheckCircle2,
  X,
  Edit2,
  FolderPlus,
  Layers,
  ArrowRightLeft,
  PackageCheck,
  PackageX,
  Loader2,
  FileSpreadsheet,
  Star,
} from 'lucide-react';
import { ChannelStockItem, ProductItem, StockRealtimeItem, UserSession } from '../../types';
import {
  LIVE_DISPLAY_STUDIOS,
  LiveDisplayCampaign,
  LiveDisplayProductEntry,
  LiveDisplayStudio,
  buildDisplayLiveCsvTemplate,
  createDefaultLiveDisplayCampaign,
  createEmptyStudioEntries,
  fetchLiveDisplayCampaigns,
  normalizeDisplayProductKey,
  parseDisplayLiveCsvText,
  saveLiveDisplayCampaigns,
} from '../../services/liveDisplayService';
import { fetchStockForSkus, getMemoryStokFisikCache, getPickingPriority } from '../../services/supabase';
import { getAllInventoryStocksFromLocalDb } from '../../services/localDb';
import { buildProductLookupMap } from '../../utils/productLookup';
import { cleanProductName, getSizeWeight, resolveProductDisplaySize, resolveProductName } from '../../utils/sortUtils';
import { isCorruptedSku } from '../../utils/anomalyUtils';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';

export interface DisplayBorrowCartItem {
  sku: string;
  nama_produk: string;
  size: string;
  lokasi: string;
  qty: number;
}

interface LiveDisplayTabProps {
  session: UserSession | null;
  mergedCatalog: ProductItem[];
  channelStocks: ChannelStockItem[];
  loadingChannelStock: boolean;
  canViewWarehouseStock: boolean;
  onRefreshChannelStock: () => Promise<void>;
  onAddProductsToBorrowCart: (items: DisplayBorrowCartItem[], targetStudioLabel: string) => void;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

interface StudioStockSummary {
  qty: number;
  sizes: Array<{ size: string; qty: number }>;
}

interface WhProductAvailability {
  totalQty: number;
  variants: Array<{
    sku: string;
    nama_produk: string;
    size: string;
    qty: number;
    bestLocation: string;
    bestPriority: number;
  }>;
}

interface UniqueMasterProductOption {
  normalizedKey: string;
  productName: string;
  sampleSku: string;
  variantCount: number;
  kategori: string;
  searchBlob: string;
}

type StatusFilter = 'all' | 'missing' | 'available' | 'wh_ready';

const STUDIO_LABEL_MAP: Record<LiveDisplayStudio, string> = {
  SHOPEE: 'Shopee',
  TIKTOK: 'TikTok',
  IGLIVE: 'IG Live',
  STUDIO: 'Studio',
};

function formatSizeBreakdown(sizes: Array<{ size: string; qty: number }>): string {
  if (!sizes || sizes.length === 0) return '';
  return (
    sizes
      .slice(0, 5)
      .map((s) => `${s.size}: ${s.qty}`)
      .join(', ') + (sizes.length > 5 ? ` +${sizes.length - 5}` : '')
  );
}

export const LiveDisplayTab: React.FC<LiveDisplayTabProps> = React.memo(({
  session,
  mergedCatalog,
  channelStocks,
  loadingChannelStock,
  canViewWarehouseStock,
  onRefreshChannelStock,
  onAddProductsToBorrowCart,
  onShowToast,
}) => {
  const actorName = session?.name || session?.username || 'Tim Live';

  // Campaign state
  const [campaigns, setCampaigns] = useState<LiveDisplayCampaign[]>(() => [createDefaultLiveDisplayCampaign()]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('camp-utama');
  const [loadingCampaigns, setLoadingCampaigns] = useState<boolean>(true);
  const [savingCampaigns, setSavingCampaigns] = useState<boolean>(false);

  // Studio & Filters
  const [selectedStudio, setSelectedStudio] = useState<'ALL' | LiveDisplayStudio>('SHOPEE');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );
  const [showUtilityMenu, setShowUtilityMenu] = useState<boolean>(false);
  const utilityTriggerRef = useRef<HTMLButtonElement>(null);

  // Selected rows for bulk delete / batch borrow (key = `${studio}::${normalizedKey}`)
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<string>>(new Set());

  // Quick Add Product input
  const [addStudioTarget, setAddStudioTarget] = useState<LiveDisplayStudio>('SHOPEE');
  const [addInputText, setAddInputText] = useState<string>('');
  const [addDropdownOpen, setAddDropdownOpen] = useState<boolean>(false);
  const addContainerRef = useRef<HTMLDivElement>(null);

  // Campaign Modal (create / rename)
  const [campaignModalMode, setCampaignModalMode] = useState<'create' | 'rename' | null>(null);
  const [campaignNameDraft, setCampaignNameDraft] = useState<string>('');
  const [copyFromCurrentOnCreate, setCopyFromCurrentOnCreate] = useState<boolean>(false);

  // CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState<boolean>(false);
  const [csvTargetStudio, setCsvTargetStudio] = useState<LiveDisplayStudio>('SHOPEE');
  const [csvImportMode, setCsvImportMode] = useState<'merge' | 'replace'>('merge');
  const [csvRawText, setCsvRawText] = useState<string>('');
  const csvFileInputRef = useRef<HTMLInputElement>(null);

  // Warehouse stock state (STRICTLY only populated when canViewWarehouseStock === true)
  const [whStockBySku, setWhStockBySku] = useState<Record<string, StockRealtimeItem[]>>({});
  const [loadingWhStock, setLoadingWhStock] = useState<boolean>(false);
  const [whRefreshNonce, setWhRefreshNonce] = useState<number>(0);
  const lastFetchedWhSigRef = useRef<string>('');
  const lastForcedNonceRef = useRef<number>(0);

  // Keep latest catalog in ref to prevent any effect loops
  const mergedCatalogRef = useRef<ProductItem[]>(mergedCatalog);
  mergedCatalogRef.current = mergedCatalog;

  // Close add dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (addContainerRef.current && !addContainerRef.current.contains(e.target as Node)) {
        setAddDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keep addStudioTarget synced when user switches to a specific studio tab
  useEffect(() => {
    if (selectedStudio !== 'ALL') {
      setAddStudioTarget(selectedStudio);
    }
  }, [selectedStudio]);

  // Initial load campaigns from Supabase (watermark-gated SWR)
  useEffect(() => {
    let active = true;
    setLoadingCampaigns(true);
    fetchLiveDisplayCampaigns(false)
      .then((list) => {
        if (!active) return;
        setCampaigns(list);
        const activeCamp = list.find((c) => c.isActive) || list[0];
        if (activeCamp) setSelectedCampaignId(activeCamp.id);
      })
      .finally(() => {
        if (active) setLoadingCampaigns(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentCampaign = useMemo(() => {
    return campaigns.find((c) => c.id === selectedCampaignId) || campaigns.find((c) => c.isActive) || campaigns[0];
  }, [campaigns, selectedCampaignId]);

  const persistCampaigns = useCallback(
    async (nextCampaigns: LiveDisplayCampaign[], successMsg?: string) => {
      setCampaigns(nextCampaigns);
      setSavingCampaigns(true);
      try {
        const saved = await saveLiveDisplayCampaigns(nextCampaigns, actorName);
        setCampaigns(saved);
        if (successMsg) onShowToast(successMsg, 'success');
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal menyimpan daftar Display LIVE ke server', 'error');
      } finally {
        setSavingCampaigns(false);
      }
    },
    [actorName, onShowToast]
  );

  // O(1) SKU -> Master Product map
  const catalogSkuMap = useMemo(() => buildProductLookupMap(mergedCatalog), [mergedCatalog]);

  // O(1) Normalized Product Name -> Master Product variants (all sizes) + unique autocomplete list
  const { productNameToMasterSkusMap, uniqueMasterProducts } = useMemo(() => {
    const byName = new Map<string, ProductItem[]>();
    const optionsMap = new Map<string, UniqueMasterProductOption>();

    for (let i = 0; i < mergedCatalog.length; i++) {
      const p = mergedCatalog[i];
      if (!p) continue;
      const sku = String(p.k || (p as any).sku || '').trim().toUpperCase();
      if (!sku || isCorruptedSku(sku)) continue;
      const rawName = cleanProductName(String(p.p || (p as any).nama_produk || p.n || '').trim());
      if (!rawName) continue;
      const key = normalizeDisplayProductKey(rawName);
      if (!key) continue;

      let list = byName.get(key);
      if (!list) {
        list = [];
        byName.set(key, list);
      }
      list.push(p);

      const existingOpt = optionsMap.get(key);
      if (!existingOpt) {
        const kat = String(p.kategori || p.category || p.c || '').trim();
        optionsMap.set(key, {
          normalizedKey: key,
          productName: rawName,
          sampleSku: sku,
          variantCount: 1,
          kategori: kat,
          searchBlob: `${rawName} ${sku} ${kat}`.toLowerCase(),
        });
      } else {
        existingOpt.variantCount += 1;
        if (existingOpt.searchBlob.length < 220) {
          existingOpt.searchBlob += ` ${sku.toLowerCase()}`;
        }
      }
    }

    return {
      productNameToMasterSkusMap: byName,
      uniqueMasterProducts: Array.from(optionsMap.values()),
    };
  }, [mergedCatalog]);

  // O(1) Channel stock grouped by normalized product name (NO size constraint)
  const channelStockByProductMap = useMemo(() => {
    const map = new Map<string, Record<LiveDisplayStudio, StudioStockSummary>>();

    const addQty = (key: string, studio: LiveDisplayStudio, qty: number, size: string) => {
      if (qty <= 0) return;
      let rec = map.get(key);
      if (!rec) {
        rec = {
          SHOPEE: { qty: 0, sizes: [] },
          TIKTOK: { qty: 0, sizes: [] },
          IGLIVE: { qty: 0, sizes: [] },
          STUDIO: { qty: 0, sizes: [] },
        };
        map.set(key, rec);
      }
      const bucket = rec[studio];
      bucket.qty += qty;
      const cleanSize = size && size !== '-' ? size : 'Default';
      const existingSize = bucket.sizes.find((s) => s.size === cleanSize);
      if (existingSize) {
        existingSize.qty += qty;
      } else {
        bucket.sizes.push({ size: cleanSize, qty });
      }
    };

    for (let i = 0; i < channelStocks.length; i++) {
      const cs = channelStocks[i];
      if (!cs) continue;
      const sku = String(cs.sku || '').trim().toUpperCase();
      const master = sku ? catalogSkuMap.get(sku) : undefined;
      const resolvedName = resolveProductName(sku, cs.produk || cs.nama_produk || '', master);
      const key = normalizeDisplayProductKey(resolvedName);
      if (!key) continue;
      const resolvedSize =
        resolveProductDisplaySize(sku, cs.size, master?.s || (master?.size as string | undefined)) || 'Default';

      addQty(key, 'SHOPEE', Math.max(0, Number(cs.shpQty) || 0), resolvedSize);
      addQty(key, 'TIKTOK', Math.max(0, Number(cs.ttkQty) || 0), resolvedSize);
      addQty(key, 'IGLIVE', Math.max(0, Number(cs.igQty) || 0), resolvedSize);
      addQty(key, 'STUDIO', Math.max(0, Number(cs.studioQty) || 0), resolvedSize);
    }

    map.forEach((rec) => {
      LIVE_DISPLAY_STUDIOS.forEach(({ id }) => {
        rec[id].sizes.sort((a, b) => getSizeWeight(a.size) - getSizeWeight(b.size));
      });
    });

    return map;
  }, [channelStocks, catalogSkuMap]);

  // Set of normalized product keys needed by each studio in currentCampaign
  const neededKeysByStudio = useMemo(() => {
    const out: Record<LiveDisplayStudio, Set<string>> = {
      SHOPEE: new Set(),
      TIKTOK: new Set(),
      IGLIVE: new Set(),
      STUDIO: new Set(),
    };
    if (!currentCampaign) return out;
    LIVE_DISPLAY_STUDIOS.forEach(({ id }) => {
      (currentCampaign.studios[id] || []).forEach((entry) => {
        out[id].add(entry.normalizedKey);
      });
    });
    return out;
  }, [currentCampaign]);

  // Signature of SKUs for products that are "Perlu Dilengkapi" in currentCampaign
  // STRICTLY only for Warehouse/Admin users (0 byte egress for chocolive!)
  const missingProductSkus = useMemo(() => {
    if (!canViewWarehouseStock || !currentCampaign) return [] as string[];
    const skuSet = new Set<string>();
    LIVE_DISPLAY_STUDIOS.forEach(({ id: studioId }) => {
      const entries = currentCampaign.studios[studioId] || [];
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const studioQty = channelStockByProductMap.get(entry.normalizedKey)?.[studioId]?.qty || 0;
        if (studioQty > 0) continue;
        const masterVariants = productNameToMasterSkusMap.get(entry.normalizedKey);
        if (masterVariants && masterVariants.length > 0) {
          for (let j = 0; j < masterVariants.length; j++) {
            const sku = String(masterVariants[j].k || (masterVariants[j] as any).sku || '').trim().toUpperCase();
            if (sku) skuSet.add(sku);
          }
        } else if (entry.sampleSku) {
          skuSet.add(entry.sampleSku.toUpperCase());
        }
      }
    });
    return Array.from(skuSet).sort();
  }, [canViewWarehouseStock, currentCampaign, channelStockByProductMap, productNameToMasterSkusMap]);

  const missingSkusSignature = useMemo(() => missingProductSkus.join('|'), [missingProductSkus]);

  // Keep latest missingProductSkus in ref for effect without extra triggers
  const missingProductSkusRef = useRef<string[]>(missingProductSkus);
  missingProductSkusRef.current = missingProductSkus;

  // Fetch Gudang Utama (WH) stock ONLY for missing products & ONLY for Warehouse/Admin.
  // Local-first (getMemoryStokFisikCache / IndexedDB) = 0 byte egress when local cache exists;
  // falls back to fetchStockForSkus only when local cache is empty or user clicks Refresh.
  useEffect(() => {
    if (!canViewWarehouseStock) return;
    const skus = missingProductSkusRef.current;
    if (skus.length === 0) return;

    const isForced = whRefreshNonce !== lastForcedNonceRef.current;
    if (!isForced && missingSkusSignature === lastFetchedWhSigRef.current) {
      return;
    }

    let cancelled = false;
    lastFetchedWhSigRef.current = missingSkusSignature;
    lastForcedNonceRef.current = whRefreshNonce;

    const populateFromRows = (rows: StockRealtimeItem[]) => {
      const grouped: Record<string, StockRealtimeItem[]> = {};
      skus.forEach((s) => {
        grouped[s] = [];
      });
      const skuSet = new Set(skus);
      rows.forEach((r) => {
        const k = String(r.sku || '').trim().toUpperCase();
        if (!k || !skuSet.has(k)) return;
        grouped[k].push(r);
      });
      setWhStockBySku((prev) => ({ ...prev, ...grouped }));
    };

    const resolveWhStocks = async () => {
      if (!isForced) {
        const memCache = getMemoryStokFisikCache();
        if (Array.isArray(memCache) && memCache.length > 0) {
          populateFromRows(memCache);
          return;
        }
        try {
          const idbStocks = await getAllInventoryStocksFromLocalDb();
          if (!cancelled && Array.isArray(idbStocks) && idbStocks.length > 0) {
            populateFromRows(idbStocks);
            return;
          }
        } catch {
          // Fall back to targeted network lookup below
        }
      }

      if (cancelled) return;
      setLoadingWhStock(true);
      try {
        const rows = await fetchStockForSkus(skus, { forceRefresh: isForced, emitStockDelta: false });
        if (!cancelled) populateFromRows(rows);
      } catch (err) {
        console.warn('[LiveDisplay] Gagal memuat stok Gudang Utama:', err);
      } finally {
        if (!cancelled) setLoadingWhStock(false);
      }
    };

    resolveWhStocks();

    return () => {
      cancelled = true;
    };
  }, [canViewWarehouseStock, missingSkusSignature, whRefreshNonce]);

  // Compute WH availability per normalized product key (Priority <= 2 ONLY: Warehouse, Aksesoris, Transit, Kolian)
  const whAvailabilityByProductMap = useMemo(() => {
    const out = new Map<string, WhProductAvailability>();
    if (!canViewWarehouseStock || !currentCampaign) return out;

    const allKeys = new Set<string>();
    LIVE_DISPLAY_STUDIOS.forEach(({ id }) => {
      (currentCampaign.studios[id] || []).forEach((e) => allKeys.add(e.normalizedKey));
    });

    allKeys.forEach((normKey) => {
      const masterVariants = productNameToMasterSkusMap.get(normKey) || [];
      const variants: WhProductAvailability['variants'] = [];
      let totalQty = 0;

      for (let i = 0; i < masterVariants.length; i++) {
        const m = masterVariants[i];
        const sku = String(m.k || (m as any).sku || '').trim().toUpperCase();
        if (!sku) continue;
        const rows = whStockBySku[sku];
        if (!rows || rows.length === 0) continue;

        let skuWhQty = 0;
        let bestLoc = '';
        let bestPriority = 99;
        let bestLocQty = -1;

        for (let j = 0; j < rows.length; j++) {
          const r = rows[j];
          const qty = Number(r.sisa_stok) || 0;
          if (qty <= 0) continue;
          const lok = String(r.lokasi || '').trim().toUpperCase();
          if (!lok || lok === '-' || lok === 'KOSONG') continue;
          const priority = getPickingPriority(lok, r.area);
          if (priority > 2) continue;

          skuWhQty += qty;
          if (priority < bestPriority || (priority === bestPriority && qty > bestLocQty)) {
            bestPriority = priority;
            bestLocQty = qty;
            bestLoc = lok;
          }
        }

        if (skuWhQty > 0) {
          const resolvedName = resolveProductName(sku, m.p || (m as any).nama_produk || '', m);
          const resolvedSize =
            resolveProductDisplaySize(sku, undefined, m.s || (m.size as string | undefined)) || 'Default';
          totalQty += skuWhQty;
          variants.push({
            sku,
            nama_produk: resolvedName,
            size: resolvedSize,
            qty: skuWhQty,
            bestLocation: bestLoc || 'Warehouse',
            bestPriority,
          });
        }
      }

      variants.sort((a, b) => {
        if (a.bestPriority !== b.bestPriority) return a.bestPriority - b.bestPriority;
        if (b.qty !== a.qty) return b.qty - a.qty;
        return getSizeWeight(a.size) - getSizeWeight(b.size);
      });

      out.set(normKey, { totalQty, variants });
    });

    return out;
  }, [canViewWarehouseStock, currentCampaign, productNameToMasterSkusMap, whStockBySku]);

  // Evaluate one product entry for a given studio
  const evaluateEntry = useCallback(
    (studioId: LiveDisplayStudio, entry: LiveDisplayProductEntry) => {
      const stockRec = channelStockByProductMap.get(entry.normalizedKey);
      const studioSummary = stockRec?.[studioId] || { qty: 0, sizes: [] };
      const isAvailable = studioSummary.qty > 0;

      // Info tambahan antar-studio: hanya jika belum tersedia di studio ini,
      // tersedia di studio lain, DAN studio lain tidak membutuhkan barang yang sama di daftar display-nya.
      const transferableFrom: Array<{ studio: LiveDisplayStudio; label: string; qty: number }> = [];
      if (!isAvailable && stockRec) {
        LIVE_DISPLAY_STUDIOS.forEach(({ id: otherStudio, label }) => {
          if (otherStudio === studioId) return;
          const otherQty = stockRec[otherStudio]?.qty || 0;
          if (otherQty <= 0) return;
          const otherNeedsSameProduct = neededKeysByStudio[otherStudio].has(entry.normalizedKey);
          if (!otherNeedsSameProduct) {
            transferableFrom.push({ studio: otherStudio, label, qty: otherQty });
          }
        });
      }

      const whAvail = canViewWarehouseStock ? whAvailabilityByProductMap.get(entry.normalizedKey) : undefined;
      const whReady = Boolean(whAvail && whAvail.totalQty > 0 && whAvail.variants.length > 0);
      const bestWhVariant = whAvail?.variants[0] || null;
      const isKnownInMaster = productNameToMasterSkusMap.has(entry.normalizedKey);

      return {
        entry,
        studioId,
        rowKey: `${studioId}::${entry.normalizedKey}`,
        studioSummary,
        isAvailable,
        transferableFrom,
        whAvail,
        whReady,
        bestWhVariant,
        isKnownInMaster,
      };
    },
    [channelStockByProductMap, neededKeysByStudio, canViewWarehouseStock, whAvailabilityByProductMap, productNameToMasterSkusMap]
  );

  // Studio summary metrics for sub-tab badges
  const studioStats = useMemo(() => {
    const stats: Record<LiveDisplayStudio, { total: number; available: number; missing: number; whReady: number }> = {
      SHOPEE: { total: 0, available: 0, missing: 0, whReady: 0 },
      TIKTOK: { total: 0, available: 0, missing: 0, whReady: 0 },
      IGLIVE: { total: 0, available: 0, missing: 0, whReady: 0 },
      STUDIO: { total: 0, available: 0, missing: 0, whReady: 0 },
    };
    if (!currentCampaign) return stats;

    LIVE_DISPLAY_STUDIOS.forEach(({ id }) => {
      const list = currentCampaign.studios[id] || [];
      list.forEach((entry) => {
        stats[id].total += 1;
        const qty = channelStockByProductMap.get(entry.normalizedKey)?.[id]?.qty || 0;
        if (qty > 0) {
          stats[id].available += 1;
        } else {
          stats[id].missing += 1;
          if (canViewWarehouseStock) {
            const wh = whAvailabilityByProductMap.get(entry.normalizedKey);
            if (wh && wh.totalQty > 0) stats[id].whReady += 1;
          }
        }
      });
    });

    return stats;
  }, [currentCampaign, channelStockByProductMap, canViewWarehouseStock, whAvailabilityByProductMap]);

  const grandTotals = useMemo(() => {
    return LIVE_DISPLAY_STUDIOS.reduce(
      (acc, { id }) => {
        acc.total += studioStats[id].total;
        acc.available += studioStats[id].available;
        acc.missing += studioStats[id].missing;
        acc.whReady += studioStats[id].whReady;
        return acc;
      },
      { total: 0, available: 0, missing: 0, whReady: 0 }
    );
  }, [studioStats]);

  // Visible studios based on sub-tab selection
  const visibleStudios = useMemo<LiveDisplayStudio[]>(() => {
    if (selectedStudio === 'ALL') {
      return LIVE_DISPLAY_STUDIOS.map((s) => s.id);
    }
    return [selectedStudio];
  }, [selectedStudio]);

  // Evaluated & filtered rows per visible studio
  const evaluatedByStudio = useMemo(() => {
    const out: Record<LiveDisplayStudio, ReturnType<typeof evaluateEntry>[]> = {
      SHOPEE: [],
      TIKTOK: [],
      IGLIVE: [],
      STUDIO: [],
    };
    if (!currentCampaign) return out;

    const q = searchQuery.trim().toLowerCase();

    visibleStudios.forEach((studioId) => {
      const rawEntries = currentCampaign.studios[studioId] || [];
      const rows = rawEntries
        .map((entry) => evaluateEntry(studioId, entry))
        .filter((r) => {
          if (q && !r.entry.productName.toLowerCase().includes(q) && !(r.entry.notes || '').toLowerCase().includes(q)) {
            return false;
          }
          if (statusFilter === 'missing') return !r.isAvailable;
          if (statusFilter === 'available') return r.isAvailable;
          if (statusFilter === 'wh_ready') return !r.isAvailable && r.whReady;
          return true;
        });
      out[studioId] = rows;
    });

    return out;
  }, [currentCampaign, visibleStudios, evaluateEntry, searchQuery, statusFilter]);

  // Autocomplete suggestions for Quick Add Product (grouped by product name, no size)
  const addSuggestions = useMemo(() => {
    const q = addInputText.trim().toLowerCase();
    if (!q || !addDropdownOpen) return [] as UniqueMasterProductOption[];
    const tokens = q.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];

    const existingSet = neededKeysByStudio[addStudioTarget];
    const results: Array<{ opt: UniqueMasterProductOption; score: number }> = [];

    for (let i = 0; i < uniqueMasterProducts.length; i++) {
      const opt = uniqueMasterProducts[i];
      let matched = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!opt.searchBlob.includes(tokens[t])) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;
      let score = 100;
      const nameLower = opt.productName.toLowerCase();
      if (nameLower === q) score += 1000;
      else if (nameLower.startsWith(q)) score += 600;
      else if (nameLower.includes(q)) score += 300;
      if (existingSet.has(opt.normalizedKey)) score -= 50;
      results.push({ opt, score });
      if (results.length >= 120) break;
    }

    results.sort((a, b) => b.score - a.score || a.opt.productName.localeCompare(b.opt.productName));
    return results.slice(0, 20).map((r) => r.opt);
  }, [addInputText, addDropdownOpen, uniqueMasterProducts, neededKeysByStudio, addStudioTarget]);

  // Add single product to target studio
  const handleAddProductToStudio = async (productName: string, sampleSku?: string) => {
    if (!currentCampaign) return;
    const cleanName = cleanProductName(productName).trim();
    if (!cleanName) return;
    const normKey = normalizeDisplayProductKey(cleanName);
    if (!normKey) return;

    const currentList = currentCampaign.studios[addStudioTarget] || [];
    if (currentList.some((it) => it.normalizedKey === normKey)) {
      onShowToast(`"${cleanName}" sudah ada di daftar ${STUDIO_LABEL_MAP[addStudioTarget]}`, 'info');
      setAddInputText('');
      setAddDropdownOpen(false);
      return;
    }

    const now = new Date().toISOString();
    const newEntry: LiveDisplayProductEntry = {
      id: `disp-${addStudioTarget.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productName: cleanName,
      normalizedKey: normKey,
      sampleSku: sampleSku || productNameToMasterSkusMap.get(normKey)?.[0]?.k,
      addedAt: now,
      addedBy: actorName,
    };

    const nextCampaigns = campaigns.map((c) =>
      c.id === currentCampaign.id
        ? {
            ...c,
            updatedAt: now,
            updatedBy: actorName,
            studios: {
              ...c.studios,
              [addStudioTarget]: [newEntry, ...(c.studios[addStudioTarget] || [])],
            },
          }
        : c
    );

    setAddInputText('');
    setAddDropdownOpen(false);
    await persistCampaigns(nextCampaigns, `Ditambahkan ke Display ${STUDIO_LABEL_MAP[addStudioTarget]}`);
  };

  // Remove single product from studio
  const handleRemoveProductFromStudio = async (studioId: LiveDisplayStudio, entry: LiveDisplayProductEntry) => {
    if (!currentCampaign) return;
    const now = new Date().toISOString();
    const nextCampaigns = campaigns.map((c) =>
      c.id === currentCampaign.id
        ? {
            ...c,
            updatedAt: now,
            updatedBy: actorName,
            studios: {
              ...c.studios,
              [studioId]: (c.studios[studioId] || []).filter((it) => it.normalizedKey !== entry.normalizedKey),
            },
          }
        : c
    );
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      next.delete(`${studioId}::${entry.normalizedKey}`);
      return next;
    });
    await persistCampaigns(nextCampaigns, `Dihapus dari Display ${STUDIO_LABEL_MAP[studioId]}`);
  };

  // Bulk delete selected items in a studio
  const handleDeleteSelectedInStudio = async (studioId: LiveDisplayStudio) => {
    if (!currentCampaign) return;
    const prefix = `${studioId}::`;
    const selectedNormKeys = new Set<string>();
    selectedRowKeys.forEach((key) => {
      if (key.startsWith(prefix)) selectedNormKeys.add(key.slice(prefix.length));
    });
    if (selectedNormKeys.size === 0) return;

    if (
      !window.confirm(
        `Hapus ${selectedNormKeys.size} produk terpilih dari daftar Display ${STUDIO_LABEL_MAP[studioId]}?`
      )
    ) {
      return;
    }

    const now = new Date().toISOString();
    const nextCampaigns = campaigns.map((c) =>
      c.id === currentCampaign.id
        ? {
            ...c,
            updatedAt: now,
            updatedBy: actorName,
            studios: {
              ...c.studios,
              [studioId]: (c.studios[studioId] || []).filter((it) => !selectedNormKeys.has(it.normalizedKey)),
            },
          }
        : c
    );

    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      selectedNormKeys.forEach((nk) => next.delete(`${prefix}${nk}`));
      return next;
    });

    await persistCampaigns(
      nextCampaigns,
      `${selectedNormKeys.size} produk dihapus dari Display ${STUDIO_LABEL_MAP[studioId]}`
    );
  };

  // Clear entire studio list in 1 click
  const handleClearStudio = async (studioId: LiveDisplayStudio) => {
    if (!currentCampaign) return;
    const count = (currentCampaign.studios[studioId] || []).length;
    if (count === 0) return;
    if (!window.confirm(`Kosongkan seluruh ${count} produk dari Display ${STUDIO_LABEL_MAP[studioId]}?`)) return;

    const now = new Date().toISOString();
    const nextCampaigns = campaigns.map((c) =>
      c.id === currentCampaign.id
        ? {
            ...c,
            updatedAt: now,
            updatedBy: actorName,
            studios: {
              ...c.studios,
              [studioId]: [],
            },
          }
        : c
    );

    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      const prefix = `${studioId}::`;
      Array.from(next).forEach((k) => {
        if (k.startsWith(prefix)) next.delete(k);
      });
      return next;
    });

    await persistCampaigns(nextCampaigns, `Daftar Display ${STUDIO_LABEL_MAP[studioId]} dikosongkan`);
  };

  // Clear all 4 studio lists in current campaign
  const handleClearAllStudios = async () => {
    setShowUtilityMenu(false);
    if (!currentCampaign || grandTotals.total === 0) {
      onShowToast('Daftar display saat ini sudah kosong', 'info');
      return;
    }
    if (
      !window.confirm(
        `Kosongkan seluruh ${grandTotals.total} produk di semua studio pada "${currentCampaign.name}"?`
      )
    ) {
      return;
    }

    const now = new Date().toISOString();
    const nextCampaigns = campaigns.map((c) =>
      c.id === currentCampaign.id
        ? {
            ...c,
            updatedAt: now,
            updatedBy: actorName,
            studios: createEmptyStudioEntries(),
          }
        : c
    );

    setSelectedRowKeys(new Set());
    await persistCampaigns(nextCampaigns, `Seluruh daftar display pada "${currentCampaign.name}" dikosongkan`);
  };

  // Campaign management handlers
  const handleOpenCreateCampaign = () => {
    setCampaignNameDraft('');
    setCopyFromCurrentOnCreate(false);
    setCampaignModalMode('create');
  };

  const handleOpenRenameCampaign = () => {
    if (!currentCampaign) return;
    setCampaignNameDraft(currentCampaign.name);
    setCampaignModalMode('rename');
  };

  const handleSubmitCampaignModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = campaignNameDraft.trim();
    if (!trimmed) {
      onShowToast('Nama daftar display wajib diisi', 'warning');
      return;
    }

    const now = new Date().toISOString();
    if (campaignModalMode === 'create') {
      const newId = `camp-${Date.now()}`;
      const studios =
        copyFromCurrentOnCreate && currentCampaign
          ? {
              SHOPEE: [...(currentCampaign.studios.SHOPEE || [])],
              TIKTOK: [...(currentCampaign.studios.TIKTOK || [])],
              IGLIVE: [...(currentCampaign.studios.IGLIVE || [])],
              STUDIO: [...(currentCampaign.studios.STUDIO || [])],
            }
          : createEmptyStudioEntries();

      const newCamp: LiveDisplayCampaign = {
        id: newId,
        name: trimmed,
        isActive: false,
        studios,
        createdAt: now,
        updatedAt: now,
        updatedBy: actorName,
      };
      setSelectedCampaignId(newId);
      setCampaignModalMode(null);
      await persistCampaigns([...campaigns, newCamp], `Daftar "${trimmed}" berhasil dibuat`);
    } else if (campaignModalMode === 'rename' && currentCampaign) {
      const nextCampaigns = campaigns.map((c) =>
        c.id === currentCampaign.id ? { ...c, name: trimmed, updatedAt: now, updatedBy: actorName } : c
      );
      setCampaignModalMode(null);
      await persistCampaigns(nextCampaigns, `Nama daftar diperbarui menjadi "${trimmed}"`);
    }
  };

  const handleSetActiveCampaign = async () => {
    if (!currentCampaign || currentCampaign.isActive) return;
    const now = new Date().toISOString();
    const nextCampaigns = campaigns.map((c) => ({
      ...c,
      isActive: c.id === currentCampaign.id,
      updatedAt: c.id === currentCampaign.id ? now : c.updatedAt,
    }));
    await persistCampaigns(nextCampaigns, `"${currentCampaign.name}" dijadikan daftar aktif utama`);
  };

  const handleDeleteCampaign = async () => {
    if (!currentCampaign || campaigns.length <= 1) {
      onShowToast('Minimal harus ada 1 daftar display', 'warning');
      return;
    }
    if (!window.confirm(`Hapus daftar "${currentCampaign.name}" beserta seluruh produknya?`)) return;
    const remaining = campaigns.filter((c) => c.id !== currentCampaign.id);
    if (!remaining.some((c) => c.isActive) && remaining[0]) {
      remaining[0] = { ...remaining[0], isActive: true };
    }
    setSelectedCampaignId(remaining[0].id);
    await persistCampaigns(remaining, `Daftar "${currentCampaign.name}" dihapus`);
  };

  // CSV Import parsing preview
  const csvPreview = useMemo(() => {
    if (!csvModalOpen || !csvRawText.trim()) return null;
    return parseDisplayLiveCsvText(csvRawText, mergedCatalogRef.current);
  }, [csvModalOpen, csvRawText]);

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvRawText(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadCsvTemplate = () => {
    const blob = new Blob([buildDisplayLiveCsvTemplate()], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'contoh_daftar_display_live.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmCsvImport = async () => {
    if (!currentCampaign || !csvPreview || csvPreview.items.length === 0) {
      onShowToast('Belum ada produk valid untuk diimport', 'warning');
      return;
    }

    const now = new Date().toISOString();
    const existingList = csvImportMode === 'replace' ? [] : [...(currentCampaign.studios[csvTargetStudio] || [])];
    const existingKeys = new Set(existingList.map((it) => it.normalizedKey));

    const toInsert: LiveDisplayProductEntry[] = [];
    csvPreview.items.forEach((item, idx) => {
      if (existingKeys.has(item.normalizedKey)) return;
      existingKeys.add(item.normalizedKey);
      toInsert.push({
        id: `disp-${csvTargetStudio.toLowerCase()}-${Date.now()}-${idx}`,
        productName: item.productName,
        normalizedKey: item.normalizedKey,
        sampleSku: item.sampleSku,
        addedAt: now,
        addedBy: actorName,
      });
    });

    const nextStudioList = csvImportMode === 'replace' ? toInsert : [...toInsert, ...existingList];
    const nextCampaigns = campaigns.map((c) =>
      c.id === currentCampaign.id
        ? {
            ...c,
            updatedAt: now,
            updatedBy: actorName,
            studios: {
              ...c.studios,
              [csvTargetStudio]: nextStudioList,
            },
          }
        : c
    );

    setCsvModalOpen(false);
    setCsvRawText('');
    setSelectedStudio(csvTargetStudio);
    await persistCampaigns(
      nextCampaigns,
      csvImportMode === 'replace'
        ? `Daftar ${STUDIO_LABEL_MAP[csvTargetStudio]} diganti (${toInsert.length} produk)`
        : `${toInsert.length} produk ditambahkan ke ${STUDIO_LABEL_MAP[csvTargetStudio]}`
    );
  };

  // Refresh all data (Campaigns + Channel Stocks + WH stock if Warehouse)
  const handleRefreshAll = async () => {
    setLoadingCampaigns(true);
    try {
      const [freshCampaigns] = await Promise.all([
        fetchLiveDisplayCampaigns(true),
        onRefreshChannelStock(),
      ]);
      setCampaigns(freshCampaigns);
      if (canViewWarehouseStock) {
        setWhRefreshNonce((n) => n + 1);
      }
      onShowToast('Data Display LIVE dan stok berhasil disegarkan', 'success');
    } finally {
      setLoadingCampaigns(false);
    }
  };

  // Send single missing item to Borrow Cart (Warehouse auto-picks ready SKU from Gudang Utama)
  const handleBorrowSingle = (studioId: LiveDisplayStudio, evalRow: ReturnType<typeof evaluateEntry>) => {
    if (!evalRow.bestWhVariant) {
      onShowToast(`Stok "${evalRow.entry.productName}" sedang kosong di Gudang Utama`, 'warning');
      return;
    }
    onAddProductsToBorrowCart(
      [
        {
          sku: evalRow.bestWhVariant.sku,
          nama_produk: evalRow.bestWhVariant.nama_produk,
          size: evalRow.bestWhVariant.size,
          lokasi: evalRow.bestWhVariant.bestLocation,
          qty: 1,
        },
      ],
      STUDIO_LABEL_MAP[studioId]
    );
  };

  // Batch send ready missing items (either checked rows or all ready missing items in target studio/view)
  const handleBorrowBatchForStudio = (studioId?: LiveDisplayStudio) => {
    const targetStudios = studioId ? [studioId] : visibleStudios;
    const candidateRows = targetStudios.flatMap((st) => evaluatedByStudio[st] || []);

    const checkedInScope = candidateRows.filter(
      (r) => selectedRowKeys.has(r.rowKey) && !r.isAvailable && r.whReady && r.bestWhVariant
    );
    const chosenRows =
      checkedInScope.length > 0
        ? checkedInScope
        : candidateRows.filter((r) => !r.isAvailable && r.whReady && r.bestWhVariant);

    if (chosenRows.length === 0) {
      onShowToast('Tidak ada produk kurang yang stoknya tersedia di Gudang Utama', 'info');
      return;
    }

    const cartPayload: DisplayBorrowCartItem[] = chosenRows.map((r) => ({
      sku: r.bestWhVariant!.sku,
      nama_produk: r.bestWhVariant!.nama_produk,
      size: r.bestWhVariant!.size,
      lokasi: r.bestWhVariant!.bestLocation,
      qty: 1,
    }));

    const studioLabel = studioId
      ? STUDIO_LABEL_MAP[studioId]
      : selectedStudio === 'ALL'
      ? 'Display LIVE'
      : STUDIO_LABEL_MAP[selectedStudio];

    setSelectedRowKeys(new Set());
    onAddProductsToBorrowCart(cartPayload, studioLabel);
  };

  // Export CSV current view
  const handleExportCsv = () => {
    setShowUtilityMenu(false);
    const headers = canViewWarehouseStock
      ? ['Lokasi Studio', 'Nama Produk', 'Status Display', 'Stok Studio', 'Rincian Size Studio', 'Info Studio Lain', 'Stok Gudang Utama']
      : ['Lokasi Studio', 'Nama Produk', 'Status Display', 'Stok Studio', 'Rincian Size Studio', 'Info Studio Lain'];

    const lines: string[] = [headers.join(',')];
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    visibleStudios.forEach((studioId) => {
      (evaluatedByStudio[studioId] || []).forEach((r) => {
        const otherInfo =
          r.transferableFrom.length > 0
            ? r.transferableFrom.map((t) => `${t.label} (${t.qty} pcs)`).join('; ')
            : '-';
        const baseCols = [
          STUDIO_LABEL_MAP[studioId],
          r.entry.productName,
          r.isAvailable ? 'Tersedia' : 'Perlu Dilengkapi',
          r.studioSummary.qty,
          formatSizeBreakdown(r.studioSummary.sizes) || '-',
          otherInfo,
        ];
        if (canViewWarehouseStock) {
          baseCols.push(r.whReady ? `Ready (${r.whAvail?.totalQty || 0} pcs)` : 'Kosong di Gudang');
        }
        lines.push(baseCols.map(esc).join(','));
      });
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `display_live_${(currentCampaign?.name || 'utama').toLowerCase().replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('File CSV berhasil diunduh', 'success');
  };

  // Copy list of missing items
  const handleCopyMissingList = async () => {
    setShowUtilityMenu(false);
    const blocks: string[] = [];
    visibleStudios.forEach((studioId) => {
      const missing = (evaluatedByStudio[studioId] || []).filter((r) => !r.isAvailable);
      if (missing.length === 0) return;
      const lines = missing.map((r, idx) => {
        const otherHint =
          r.transferableFrom.length > 0
            ? ` [Ada di ${r.transferableFrom.map((t) => `${t.label} ${t.qty}`).join(', ')}]`
            : '';
        const whHint = canViewWarehouseStock
          ? r.whReady
            ? ` (Gudang Ready ${r.whAvail?.totalQty} pcs)`
            : ' (Gudang Kosong)'
          : '';
        return `${idx + 1}. ${r.entry.productName}${otherHint}${whHint}`;
      });
      blocks.push(`*Display ${STUDIO_LABEL_MAP[studioId]} — Perlu Dilengkapi (${missing.length})*\n${lines.join('\n')}`);
    });

    if (blocks.length === 0) {
      onShowToast('Semua produk di tampilan ini sudah tersedia', 'info');
      return;
    }

    const fullText = `Daftar Kebutuhan Display LIVE (${currentCampaign?.name || 'Utama'})\n\n${blocks.join('\n\n')}`;
    try {
      await navigator.clipboard.writeText(fullText);
      onShowToast('Daftar produk perlu dilengkapi disalin ke clipboard', 'success');
    } catch {
      onShowToast('Gagal menyalin teks ke clipboard', 'error');
    }
  };

  const toggleRowSelection = (rowKey: string) => {
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const toggleSelectAllInStudio = (rows: ReturnType<typeof evaluateEntry>[]) => {
    if (rows.length === 0) return;
    const allSelected = rows.every((r) => selectedRowKeys.has(r.rowKey));
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        rows.forEach((r) => next.delete(r.rowKey));
      } else {
        rows.forEach((r) => next.add(r.rowKey));
      }
      return next;
    });
  };

  // Count how many ready-to-borrow rows are in current view (or checked)
  const { totalVisibleWhReady, checkedWhReadyCount } = useMemo(() => {
    if (!canViewWarehouseStock) return { totalVisibleWhReady: 0, checkedWhReadyCount: 0 };
    let ready = 0;
    let checkedReady = 0;
    visibleStudios.forEach((st) => {
      (evaluatedByStudio[st] || []).forEach((r) => {
        if (!r.isAvailable && r.whReady) {
          ready += 1;
          if (selectedRowKeys.has(r.rowKey)) checkedReady += 1;
        }
      });
    });
    return { totalVisibleWhReady: ready, checkedWhReadyCount: checkedReady };
  }, [canViewWarehouseStock, visibleStudios, evaluatedByStudio, selectedRowKeys]);

  // Render 1 Studio Section (Table or Card mode)
  const renderStudioSection = (studioId: LiveDisplayStudio) => {
    const rows = evaluatedByStudio[studioId] || [];
    const stat = studioStats[studioId];
    const studioLabel = STUDIO_LABEL_MAP[studioId];
    const studioReadyMissing = rows.filter((r) => !r.isAvailable && r.whReady);
    const selectedInStudio = rows.filter((r) => selectedRowKeys.has(r.rowKey));
    const selectedReadyInStudio = selectedInStudio.filter((r) => !r.isAvailable && r.whReady);
    const allInStudioSelected = rows.length > 0 && selectedInStudio.length === rows.length;

    return (
      <div
        key={studioId}
        className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
      >
        {/* Studio Section Header (Anti-Collision Flexbox) */}
        <div className="px-3 sm:px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-slate-50/60 dark:bg-slate-900/40 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-[200px] flex-1">
            <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap">
              Display Gantung {studioLabel}
            </h4>
            <span className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {stat.available}/{stat.total} tersedia
            </span>
            {stat.missing > 0 && (
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60 tabular-nums whitespace-nowrap">
                {stat.missing} kurang
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {stat.total > 0 && (
              <button
                type="button"
                onClick={() => handleClearStudio(studioId)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-200 hover:text-rose-700 dark:hover:text-rose-300 text-slate-600 dark:text-slate-300 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title={`Kosongkan daftar ${studioLabel}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Kosongkan</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCsvTargetStudio(studioId);
                setCsvModalOpen(true);
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Import CSV</span>
            </button>

            {canViewWarehouseStock && studioReadyMissing.length > 0 && selectedStudio === 'ALL' && (
              <button
                type="button"
                onClick={() => handleBorrowBatchForStudio(studioId)}
                className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Pinjam ({studioReadyMissing.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Contextual Batch Action Bar */}
        {selectedInStudio.length > 0 && (
          <div className="px-3 sm:px-4 py-2 bg-indigo-50/80 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/60 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-800 dark:text-indigo-200">
              <span>{selectedInStudio.length} produk dipilih</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedRowKeys((prev) => {
                    const next = new Set(prev);
                    rows.forEach((r) => next.delete(r.rowKey));
                    return next;
                  });
                }}
                className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
              >
                Batal Pilih
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {canViewWarehouseStock && selectedReadyInStudio.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleBorrowBatchForStudio(studioId)}
                  className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Ajukan Pinjam ({selectedReadyInStudio.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeleteSelectedInStudio(studioId)}
                className="h-8 px-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Terpilih ({selectedInStudio.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {rows.length === 0 ? (
          <div className="py-8 px-4 text-center">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {stat.total === 0
                ? `Belum ada produk di daftar display ${studioLabel}`
                : 'Tidak ada produk yang cocok dengan filter saat ini'}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              {stat.total === 0
                ? 'Tambahkan produk melalui kolom pencarian di atas atau klik Import CSV.'
                : 'Coba ubah filter status atau kata kunci pencarian.'}
            </p>
          </div>
        ) : viewMode === 'table' ? (
          <>
            {/* DESKTOP TABLE (lg:table-fixed with exact 100% column sum & overflow guard) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full lg:table-fixed [&_th]:overflow-hidden [&_td]:overflow-hidden text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/40 dark:bg-slate-900/20">
                    <th className="py-2.5 pl-4 pr-1 w-[4%]">
                      <input
                        type="checkbox"
                        checked={allInStudioSelected}
                        onChange={() => toggleSelectAllInStudio(rows)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        aria-label={`Pilih semua di ${studioLabel}`}
                        title="Pilih semua baris"
                      />
                    </th>
                    <th className={`py-2.5 px-2 ${canViewWarehouseStock ? 'w-[4%]' : 'w-[5%]'}`}>#</th>
                    <th className={`py-2.5 px-3 ${canViewWarehouseStock ? 'w-[30%]' : 'w-[37%]'}`}>
                      Produk Display (Semua Size)
                    </th>
                    <th className={`py-2.5 px-3 ${canViewWarehouseStock ? 'w-[17%]' : 'w-[22%]'}`}>
                      Stok {studioLabel}
                    </th>
                    <th className={`py-2.5 px-3 ${canViewWarehouseStock ? 'w-[17%]' : 'w-[24%]'}`}>
                      Info Studio Lain
                    </th>
                    {canViewWarehouseStock && <th className="py-2.5 px-3 w-[18%]">Stok Gudang Utama</th>}
                    <th className={`py-2.5 pl-2 pr-4 text-right ${canViewWarehouseStock ? 'w-[10%]' : 'w-[8%]'}`}>
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {rows.map((r, idx) => {
                    const isChecked = selectedRowKeys.has(r.rowKey);
                    return (
                      <tr
                        key={r.rowKey}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors ${
                          isChecked ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                        }`}
                      >
                        <td className="py-2.5 pl-4 pr-1 align-middle">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRowSelection(r.rowKey)}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            aria-label={`Pilih ${r.entry.productName}`}
                          />
                        </td>
                        <td className="py-2.5 px-2 text-[11px] font-mono text-slate-400 tabular-nums align-middle">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 align-middle">
                          <div
                            className="font-semibold text-slate-900 dark:text-slate-100 leading-snug truncate"
                            title={r.entry.productName}
                          >
                            {r.entry.productName}
                          </div>
                          {!r.isKnownInMaster && (
                            <span className="inline-block mt-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                              Belum cocok di Master Produk
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-middle">
                          {r.isAvailable ? (
                            <div className="min-w-0">
                              <span className="inline-flex max-w-full min-w-0 items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span className="truncate">Tersedia · {r.studioSummary.qty} pcs</span>
                              </span>
                              {r.studioSummary.sizes.length > 0 && (
                                <div
                                  className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 mt-1 truncate"
                                  title={formatSizeBreakdown(r.studioSummary.sizes)}
                                >
                                  {formatSizeBreakdown(r.studioSummary.sizes)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex max-w-full min-w-0 items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span className="truncate">Perlu Dilengkapi</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-middle">
                          {r.transferableFrom.length > 0 ? (
                            <div className="flex flex-wrap gap-1 min-w-0">
                              {r.transferableFrom.map((t) => (
                                <span
                                  key={t.studio}
                                  className="inline-flex max-w-full min-w-0 items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60"
                                  title={`${t.label} memiliki stok dan tidak membutuhkan produk ini di daftar display-nya`}
                                >
                                  <ArrowRightLeft className="w-3 h-3 shrink-0" />
                                  <span className="truncate">Ada di {t.label} ({t.qty})</span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-600">—</span>
                          )}
                        </td>
                        {canViewWarehouseStock && (
                          <td className="py-2.5 px-3 align-middle">
                            {r.isAvailable ? (
                              <span className="text-[11px] text-slate-400 dark:text-slate-500">Sudah di studio</span>
                            ) : loadingWhStock && !r.whAvail ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Mengecek...</span>
                              </span>
                            ) : r.whReady && r.whAvail ? (
                              <div className="min-w-0">
                                <span className="inline-flex max-w-full min-w-0 items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60">
                                  <PackageCheck className="w-3 h-3 shrink-0" />
                                  <span className="truncate">Ready · {r.whAvail.totalQty} pcs</span>
                                </span>
                                <div
                                  className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 mt-1 truncate"
                                  title={formatSizeBreakdown(r.whAvail.variants.map((v) => ({ size: v.size, qty: v.qty })))}
                                >
                                  {formatSizeBreakdown(r.whAvail.variants.map((v) => ({ size: v.size, qty: v.qty })))}
                                </div>
                              </div>
                            ) : (
                              <span className="inline-flex max-w-full min-w-0 items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">
                                <PackageX className="w-3 h-3 shrink-0" />
                                <span className="truncate">Kosong di Gudang</span>
                              </span>
                            )}
                          </td>
                        )}
                        <td className="py-2.5 pl-2 pr-4 align-middle text-right">
                          <div className="inline-flex items-center justify-end gap-1 max-w-full">
                            {canViewWarehouseStock && !r.isAvailable && r.whReady && (
                              <button
                                type="button"
                                onClick={() => handleBorrowSingle(studioId, r)}
                                className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                title={`Masukkan ${r.bestWhVariant?.sku} (${r.bestWhVariant?.size}) ke Form Pinjam`}
                              >
                                <ShoppingBag className="w-3 h-3 shrink-0" />
                                <span>Pinjam</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveProductFromStudio(studioId, r.entry)}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                              title="Hapus dari daftar display"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* MOBILE COMPACT LIST-TABLE (Zero Horizontal Scroll) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => {
                const isChecked = selectedRowKeys.has(r.rowKey);
                return (
                  <div
                    key={r.rowKey}
                    className={`px-3 py-3 flex items-start justify-between gap-2.5 ${
                      isChecked ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleRowSelection(r.rowKey)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                      aria-label={`Pilih ${r.entry.productName}`}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-xs text-slate-900 dark:text-white leading-snug">
                          {r.entry.productName}
                        </div>
                        {r.isAvailable ? (
                          <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                            {r.studioSummary.qty} pcs
                          </span>
                        ) : (
                          <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60">
                            Kurang
                          </span>
                        )}
                      </div>

                      {r.isAvailable && r.studioSummary.sizes.length > 0 && (
                        <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                          Size: {formatSizeBreakdown(r.studioSummary.sizes)}
                        </div>
                      )}

                      {r.transferableFrom.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {r.transferableFrom.map((t) => (
                            <span
                              key={t.studio}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300"
                            >
                              Ada di {t.label} ({t.qty})
                            </span>
                          ))}
                        </div>
                      )}

                      {canViewWarehouseStock && !r.isAvailable && (
                        <div className="pt-0.5">
                          {r.whReady && r.whAvail ? (
                            <span className="text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400">
                              Gudang Ready: {r.whAvail.totalQty} pcs ({formatSizeBreakdown(r.whAvail.variants.map((v) => ({ size: v.size, qty: v.qty })))})
                            </span>
                          ) : (
                            <span className="text-[10.5px] text-slate-400">Kosong di Gudang Utama</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {canViewWarehouseStock && !r.isAvailable && r.whReady && (
                        <button
                          type="button"
                          onClick={() => handleBorrowSingle(studioId, r)}
                          className="h-9 px-2.5 rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>Pinjam</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveProductFromStudio(studioId, r.entry)}
                        className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        aria-label="Hapus produk"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* CARD MODE (Single-Elevation Native App Cards) */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3 p-2.5 sm:p-4">
            {rows.map((r) => {
              const isChecked = selectedRowKeys.has(r.rowKey);
              return (
                <div
                  key={r.rowKey}
                  className={`rounded-2xl border bg-white dark:bg-slate-900/70 flex flex-col justify-between overflow-hidden ${
                    isChecked
                      ? 'border-indigo-300 dark:border-indigo-700 ring-1 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleRowSelection(r.rowKey)}
                          className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                          aria-label={`Pilih ${r.entry.productName}`}
                        />
                        <div className="font-bold text-xs sm:text-[13px] text-slate-900 dark:text-white leading-snug">
                          {r.entry.productName}
                        </div>
                      </div>
                      {r.isAvailable ? (
                        <span className="shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300">
                          Tersedia
                        </span>
                      ) : (
                        <span className="shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300">
                          Perlu Dilengkapi
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                      <span>Stok {studioLabel}</span>
                      <span className="font-mono font-bold">
                        {r.studioSummary.qty} pcs
                        {r.studioSummary.sizes.length > 0 ? ` (${formatSizeBreakdown(r.studioSummary.sizes)})` : ''}
                      </span>
                    </div>

                    {r.transferableFrom.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {r.transferableFrom.map((t) => (
                          <span
                            key={t.studio}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            <span>Ada di {t.label} ({t.qty} pcs)</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {canViewWarehouseStock && !r.isAvailable && (
                      <div className="text-[11px] flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-slate-500">Gudang Utama</span>
                        {r.whReady && r.whAvail ? (
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            Ready · {r.whAvail.totalQty} pcs
                          </span>
                        ) : (
                          <span className="font-semibold text-slate-400">Kosong</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex items-center gap-2">
                    {canViewWarehouseStock && !r.isAvailable && r.whReady ? (
                      <button
                        type="button"
                        onClick={() => handleBorrowSingle(studioId, r)}
                        className="flex-1 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Ajukan Pinjam</span>
                      </button>
                    ) : (
                      <div className="flex-1 text-[11px] text-slate-400">
                        {r.isAvailable
                          ? 'Sudah tersedia di studio'
                          : canViewWarehouseStock
                          ? 'Stok gudang kosong'
                          : 'Menunggu tim Gudang'}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveProductFromStudio(studioId, r.entry)}
                      className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      title="Hapus dari daftar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Top Toolbar: Campaign & Global Controls (Anti-Collision Flexbox) */}
      <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          {/* Left: Title */}
          <div className="min-w-[240px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">
                Display LIVE
              </h3>
              <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {grandTotals.available}/{grandTotals.total} tersedia
              </span>
              {savingCampaigns && (
                <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 font-medium whitespace-nowrap">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Menyimpan...</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Daftar produk display gantung per studio tanpa terikat size.
            </p>
          </div>

          {/* Right: Max 4 structured toolbar controls (NO shrink-0 on container) */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            {canViewWarehouseStock && totalVisibleWhReady > 0 ? (
              <button
                type="button"
                onClick={() => handleBorrowBatchForStudio()}
                className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>
                  {checkedWhReadyCount > 0
                    ? `Ajukan Pinjam (${checkedWhReadyCount})`
                    : `Ajukan Pinjam (${totalVisibleWhReady})`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCsvTargetStudio(selectedStudio === 'ALL' ? 'SHOPEE' : selectedStudio);
                  setCsvModalOpen(true);
                }}
                className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import CSV</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={loadingCampaigns || loadingChannelStock || loadingWhStock}
              className="h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
              title="Segarkan data stok & daftar display"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingCampaigns || loadingChannelStock || loadingWhStock ? 'animate-spin' : ''}`}
              />
            </button>

            {/* Utility Menu (⋯) via ResponsiveMenuPopover */}
            <button
              ref={utilityTriggerRef}
              type="button"
              onClick={() => setShowUtilityMenu((v) => !v)}
              className="h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
              title="Menu lainnya"
              aria-label="Menu lainnya"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            <ResponsiveMenuPopover
              isOpen={showUtilityMenu}
              onClose={() => setShowUtilityMenu(false)}
              triggerRef={utilityTriggerRef}
              title="Menu Display LIVE"
              subtitle={currentCampaign?.name}
              desktopWidth={240}
            >
              <div className="py-1 text-xs space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowUtilityMenu(false);
                    setCsvTargetStudio(selectedStudio === 'ALL' ? 'SHOPEE' : selectedStudio);
                    setCsvModalOpen(true);
                  }}
                  className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Import Produk dari CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyMissingList}
                  className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Salin Daftar Kurang</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Export Laporan CSV</span>
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-slate-700" />
                <button
                  type="button"
                  onClick={() => {
                    setShowUtilityMenu(false);
                    handleOpenRenameCampaign();
                  }}
                  className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Ubah Nama Daftar</span>
                </button>
                {currentCampaign && !currentCampaign.isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUtilityMenu(false);
                      handleSetActiveCampaign();
                    }}
                    className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Star className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>Jadikan Daftar Utama</span>
                  </button>
                )}
                {grandTotals.total > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllStudios}
                    className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 text-rose-600 dark:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Kosongkan Semua Lokasi</span>
                  </button>
                )}
                {campaigns.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUtilityMenu(false);
                      handleDeleteCampaign();
                    }}
                    className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 text-rose-600 dark:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Hapus Daftar Ini</span>
                  </button>
                )}
              </div>
            </ResponsiveMenuPopover>

            {/* 2-Mode Switcher (Tabel | Kartu) */}
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('card')}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                  viewMode === 'card'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kartu</span>
              </button>
            </div>
          </div>
        </div>

        {/* Campaign Selector Row */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Layers className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={currentCampaign?.id || ''}
              onChange={(e) => {
                setSelectedCampaignId(e.target.value);
                setSelectedRowKeys(new Set());
              }}
              className="flex-1 sm:flex-none sm:min-w-[240px] h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30"
              aria-label="Pilih daftar campaign display"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.isActive ? '(Aktif Utama)' : ''}
                </option>
              ))}
            </select>
            {currentCampaign?.isActive && (
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap">
                Aktif
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenCreateCampaign}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Daftar / Campaign Baru</span>
          </button>
        </div>

        {/* Studio Sub-Tabs (Horizontal Swipeable on Mobile) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedStudio('ALL')}
            className={`h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors shrink-0 cursor-pointer ${
              selectedStudio === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
            }`}
          >
            <span>Semua Lokasi</span>
            <span className="text-[10.5px] opacity-80 tabular-nums">
              {grandTotals.available}/{grandTotals.total}
            </span>
          </button>

          {LIVE_DISPLAY_STUDIOS.map(({ id, label }) => {
            const st = studioStats[id];
            const isSelected = selectedStudio === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedStudio(id)}
                className={`h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                    : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{label}</span>
                <span className="text-[10.5px] opacity-80 tabular-nums">
                  {st.available}/{st.total}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quick Add Product + Filter & Search Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 items-center">
          {/* Quick Add Product (Product Name without size) */}
          <div className="lg:col-span-6 relative" ref={addContainerRef}>
            <div className="flex items-center gap-1.5">
              {selectedStudio === 'ALL' && (
                <select
                  value={addStudioTarget}
                  onChange={(e) => setAddStudioTarget(e.target.value as LiveDisplayStudio)}
                  className="h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none shrink-0"
                  aria-label="Pilih lokasi tujuan tambah produk"
                >
                  {LIVE_DISPLAY_STUDIOS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative flex-1">
                <Plus className="w-4 h-4 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={addInputText}
                  onChange={(e) => {
                    setAddInputText(e.target.value);
                    setAddDropdownOpen(true);
                  }}
                  onFocus={() => setAddDropdownOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (addSuggestions.length > 0) {
                        handleAddProductToStudio(addSuggestions[0].productName, addSuggestions[0].sampleSku);
                      } else if (addInputText.trim()) {
                        handleAddProductToStudio(addInputText.trim());
                      }
                    } else if (e.key === 'Escape') {
                      setAddDropdownOpen(false);
                    }
                  }}
                  placeholder={`Tambah produk ke Display ${STUDIO_LABEL_MAP[addStudioTarget]} (tanpa size)...`}
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Product Name Suggestions Dropdown */}
            {addDropdownOpen && addInputText.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl z-40 max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {addSuggestions.length === 0 ? (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleAddProductToStudio(addInputText.trim());
                    }}
                    className="w-full px-3.5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 flex items-center justify-between cursor-pointer"
                  >
                    <span>
                      Tambahkan manual: <b>{addInputText.trim()}</b>
                    </span>
                    <span className="text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400">Enter ↵</span>
                  </button>
                ) : (
                  addSuggestions.map((opt) => {
                    const alreadyAdded = neededKeysByStudio[addStudioTarget].has(opt.normalizedKey);
                    return (
                      <button
                        key={opt.normalizedKey}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleAddProductToStudio(opt.productName, opt.sampleSku);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {opt.productName}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                            {opt.variantCount} varian size {opt.kategori ? `· ${opt.kategori}` : ''}
                          </div>
                        </div>
                        {alreadyAdded ? (
                          <span className="shrink-0 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> Sudah ada
                          </span>
                        ) : (
                          <span className="shrink-0 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                            + Tambah
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Search & Status Filters */}
          <div className="lg:col-span-6 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari di daftar..."
                className="w-full h-10 pl-8 pr-7 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'missing', label: 'Perlu Dilengkapi' },
                  { id: 'available', label: 'Sudah Tersedia' },
                  ...(canViewWarehouseStock ? [{ id: 'wh_ready', label: 'Siap di Gudang' }] : []),
                ] as { id: StatusFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`h-9 px-2.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === f.id
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Studio Tables */}
      <div className="space-y-3">{visibleStudios.map((studioId) => renderStudioSection(studioId))}</div>

      {/* Campaign Create / Rename Modal */}
      {campaignModalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {campaignModalMode === 'create' ? 'Buat Daftar / Campaign Baru' : 'Ubah Nama Daftar'}
              </h3>
              <button
                type="button"
                onClick={() => setCampaignModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitCampaignModal} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nama Daftar / Campaign
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={campaignNameDraft}
                  onChange={(e) => setCampaignNameDraft(e.target.value)}
                  placeholder="Contoh: Payday Sale, Koleksi Baru, Live Weekend"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs sm:text-sm font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              {campaignModalMode === 'create' && (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={copyFromCurrentOnCreate}
                    onChange={(e) => setCopyFromCurrentOnCreate(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Salin daftar produk dari &ldquo;{currentCampaign?.name}&rdquo;</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCampaignModalMode(null)}
                  className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  {campaignModalMode === 'create' ? 'Buat Daftar' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-xl bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Import Produk Display (CSV)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                    Lokasi Studio Tujuan
                  </label>
                  <select
                    value={csvTargetStudio}
                    onChange={(e) => setCsvTargetStudio(e.target.value as LiveDisplayStudio)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {LIVE_DISPLAY_STUDIOS.map((s) => (
                      <option key={s.id} value={s.id}>
                        Display Gantung {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                    Cara Simpan
                  </label>
                  <select
                    value={csvImportMode}
                    onChange={(e) => setCsvImportMode(e.target.value as 'merge' | 'replace')}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    <option value="merge">Tambahkan ke daftar yang ada</option>
                    <option value="replace">Ganti seluruh daftar studio ini</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    ref={csvFileInputRef}
                    type="file"
                    accept=".csv,.txt"
                    onChange={handleCsvFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => csvFileInputRef.current?.click()}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Pilih File CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCsvTemplate}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Contoh CSV</span>
                  </button>
                </div>
                <span className="text-[11px] text-slate-400">
                  Isi Nama Produk atau SKU (1 per baris)
                </span>
              </div>

              <textarea
                rows={6}
                value={csvRawText}
                onChange={(e) => setCsvRawText(e.target.value)}
                placeholder={'Tempel daftar nama produk atau SKU di sini (1 per baris)...\nContoh:\nSC - Biondy Skirt Navy\nDF26KBF03DDC'}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-mono text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30"
              />

              {/* Live Preview */}
              {csvPreview && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      Hasil Baca Data: {csvPreview.items.length} produk siap disimpan
                    </span>
                    {csvPreview.duplicateSkipped > 0 && (
                      <span className="text-[11px] text-slate-500">
                        {csvPreview.duplicateSkipped} duplikat dilewati
                      </span>
                    )}
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                    {csvPreview.items.slice(0, 30).map((it) => (
                      <div key={it.normalizedKey} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {it.productName}
                        </span>
                        <span
                          className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            it.unmatchedInMaster
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          }`}
                        >
                          {it.matchedBy === 'sku'
                            ? 'Dari SKU'
                            : it.matchedBy === 'name'
                            ? 'Cocok Master'
                            : 'Input Manual'}
                        </span>
                      </div>
                    ))}
                    {csvPreview.items.length > 30 && (
                      <div className="py-1.5 text-[11px] text-slate-400 text-center">
                        +{csvPreview.items.length - 30} produk lainnya
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/50 dark:bg-slate-900/30">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!csvPreview || csvPreview.items.length === 0}
                onClick={handleConfirmCsvImport}
                className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                Simpan ke {STUDIO_LABEL_MAP[csvTargetStudio]}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

LiveDisplayTab.displayName = 'LiveDisplayTab';
