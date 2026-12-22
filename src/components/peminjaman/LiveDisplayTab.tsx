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
  ArrowUpDown,
  FolderTree,
  Printer,
  ClipboardCheck,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { ChannelStockItem, ProductItem, StockRealtimeItem, UserSession } from '../../types';
import {
  ColorLimitDecision,
  LIVE_DISPLAY_CATEGORY_ORDER,
  LIVE_DISPLAY_STUDIOS,
  LIVE_DISPLAY_TYPES,
  LiveDisplayCampaign,
  LiveDisplayCategoryGroup,
  LiveDisplayProductEntry,
  LiveDisplayStudio,
  LiveDisplayType,
  StudioChannelStockAggregation,
  StudioTakeoutItem,
  applyColorLimitToRows,
  buildDisplayLiveCsvTemplate,
  buildDisplayParentSkuMap,
  computeDisplayCsvReplaceDiff,
  computeStudioTakeoutItems,
  createDefaultLiveDisplayCampaign,
  createEmptyStudioEntries,
  fetchLiveDisplayCampaigns,
  normalizeColorLimits,
  normalizeDisplayProductKey,
  parseDisplayLiveCsvText,
  resolveDisplayCategoryGroup,
  resolveDisplayParentSku,
  saveLiveDisplayCampaigns,
  studioSupportsDisplayStock,
} from '../../services/liveDisplayService';
import { fetchStockForSkus, getMemoryStokFisikCache, getPickingPriority } from '../../services/supabase';
import { canAccessDisplayLiveChecklistSo } from '../../services/permissions';
import { getAllInventoryStocksFromLocalDb } from '../../services/localDb';
import { buildProductLookupMap, lookupProductBySku } from '../../utils/productLookup';
import { cleanProductName, getSizeWeight, resolveProductDisplaySize, resolveProductName } from '../../utils/sortUtils';
import { isCorruptedSku } from '../../utils/anomalyUtils';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';
import { LiveDisplayChecklistSoModal, printLiveDisplayChecklist } from './LiveDisplayChecklistSoModal';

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
  categoryGroup: LiveDisplayCategoryGroup;
  searchBlob: string;
}

type StatusFilter = 'all' | 'missing' | 'available' | 'wh_ready';
type DisplayTypeFilter = 'all' | LiveDisplayType;
type DisplaySortOption =
  | 'added_desc'
  | 'name_asc'
  | 'name_desc'
  | 'category_asc'
  | 'missing_first'
  | 'studio_qty_desc'
  | 'studio_qty_asc'
  | 'wh_qty_desc';

const STUDIO_LABEL_MAP: Record<LiveDisplayStudio, string> = {
  SHOPEE: 'Shopee',
  TIKTOK: 'TikTok',
  IGLIVE: 'IG Live',
  STUDIO: 'Studio',
};

const DISPLAY_TYPE_LABEL_MAP: Record<LiveDisplayType, string> = {
  gantung: 'Display Gantung',
  stock: 'Display Stock',
};

const CATEGORY_ORDER_INDEX = new Map<LiveDisplayCategoryGroup, number>(
  LIVE_DISPLAY_CATEGORY_ORDER.map((cat, idx) => [cat, idx])
);

const SORT_OPTIONS: Array<{ id: DisplaySortOption; label: string; whOnly?: boolean }> = [
  { id: 'added_desc', label: 'Terbaru Ditambahkan' },
  { id: 'name_asc', label: 'Nama Produk (A → Z)' },
  { id: 'name_desc', label: 'Nama Produk (Z → A)' },
  { id: 'category_asc', label: 'Kategori (Atasan, Bawahan, Dress...)' },
  { id: 'missing_first', label: 'Perlu Dilengkapi Dulu' },
  { id: 'studio_qty_desc', label: 'Stok Studio Terbanyak' },
  { id: 'studio_qty_asc', label: 'Stok Studio Paling Sedikit' },
  { id: 'wh_qty_desc', label: 'Stok Gudang Terbanyak', whOnly: true },
];

function formatSizeBreakdown(sizes: Array<{ size: string; qty: number }>): string {
  if (!sizes || sizes.length === 0) return '';
  return (
    sizes
      .slice(0, 5)
      .map((s) => `${s.size}: ${s.qty}`)
      .join(', ') + (sizes.length > 5 ? ` +${sizes.length - 5}` : '')
  );
}

function buildSectionKey(studioId: LiveDisplayStudio, displayType: LiveDisplayType): string {
  return `${studioId}::${displayType}`;
}

function buildEntryRowKey(studioId: LiveDisplayStudio, displayType: LiveDisplayType, normalizedKey: string): string {
  return `${studioId}::${displayType}::${normalizedKey}`;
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

  // Studio, Display Type, Category, Sort & Search Filters
  const [displaySubView, setDisplaySubView] = useState<'list' | 'takeout'>('list');
  const [selectedStudio, setSelectedStudio] = useState<'ALL' | LiveDisplayStudio>('SHOPEE');
  const [displayTypeFilter, setDisplayTypeFilter] = useState<DisplayTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | LiveDisplayCategoryGroup>('ALL');
  const [groupByCategory, setGroupByCategory] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<DisplaySortOption>('added_desc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );
  const [showUtilityMenu, setShowUtilityMenu] = useState<boolean>(false);
  const [showSortMenu, setShowSortMenu] = useState<boolean>(false);
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState<boolean>(false);
  const [showColorExcluded, setShowColorExcluded] = useState<boolean>(false);
  const utilityTriggerRef = useRef<HTMLButtonElement>(null);
  const sortTriggerRef = useRef<HTMLButtonElement>(null);
  const [checklistModalOpen, setChecklistModalOpen] = useState<boolean>(false);
  const [checklistModalMode, setChecklistModalMode] = useState<'checklist' | 'so'>('checklist');
  const canChecklistSo = useMemo(() => canAccessDisplayLiveChecklistSo(session), [session]);

  // Selected rows for bulk delete / batch borrow (key = `${studio}::${displayType}::${normalizedKey}`)
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<string>>(new Set());

  // Quick Add Product input
  const [addStudioTarget, setAddStudioTarget] = useState<LiveDisplayStudio>('SHOPEE');
  const [addDisplayTypeTarget, setAddDisplayTypeTarget] = useState<LiveDisplayType>('gantung');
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
  const [csvTargetDisplayType, setCsvTargetDisplayType] = useState<LiveDisplayType>('gantung');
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

  // Keep addStudioTarget & addDisplayTypeTarget synced with selected studio/filter
  useEffect(() => {
    if (selectedStudio !== 'ALL') {
      setAddStudioTarget(selectedStudio);
      if (!studioSupportsDisplayStock(selectedStudio)) {
        setAddDisplayTypeTarget('gantung');
        if (displayTypeFilter === 'stock') {
          setDisplayTypeFilter('all');
        }
      }
    }
  }, [selectedStudio, displayTypeFilter]);

  useEffect(() => {
    if (!studioSupportsDisplayStock(addStudioTarget)) {
      setAddDisplayTypeTarget('gantung');
    }
  }, [addStudioTarget]);

  useEffect(() => {
    if (displayTypeFilter !== 'all' && studioSupportsDisplayStock(addStudioTarget)) {
      setAddDisplayTypeTarget(displayTypeFilter);
    }
  }, [displayTypeFilter, addStudioTarget]);

  useEffect(() => {
    if (!studioSupportsDisplayStock(csvTargetStudio)) {
      setCsvTargetDisplayType('gantung');
    }
  }, [csvTargetStudio]);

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

  // O(1) SKU -> Master Product map & unambiguous Parent-SKU -> Master Product map (tanpa size)
  const catalogSkuMap = useMemo(() => buildProductLookupMap(mergedCatalog), [mergedCatalog]);
  const parentSkuMap = useMemo(() => buildDisplayParentSkuMap(mergedCatalog), [mergedCatalog]);

  const resolveCodeToMasterEntry = useCallback(
    (rawCode: string): { productName: string; normalizedKey: string; sampleSku: string } | null => {
      const upper = String(rawCode || '').trim().toUpperCase();
      if (!upper || upper.length < 3 || upper.includes(' ')) return null;
      const exact = lookupProductBySku(upper, catalogSkuMap);
      if (exact.found && exact.nama_produk) {
        const cleanName = cleanProductName(exact.nama_produk).trim();
        const normKey = normalizeDisplayProductKey(cleanName);
        if (cleanName && normKey) {
          return { productName: cleanName, normalizedKey: normKey, sampleSku: exact.sku };
        }
      }
      return resolveDisplayParentSku(upper, parentSkuMap);
    },
    [catalogSkuMap, parentSkuMap]
  );

  // O(1) Normalized Product Name -> Master Product variants (all sizes), category, + unique autocomplete list
  const { productNameToMasterSkusMap, productNameToCategoryMap, uniqueMasterProducts } = useMemo(() => {
    const byName = new Map<string, ProductItem[]>();
    const catByName = new Map<string, LiveDisplayCategoryGroup>();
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

      const kat = String(p.kategori || p.category || p.c || '').trim();
      const existingCat = catByName.get(key);
      if (!existingCat || existingCat === 'Lainnya') {
        catByName.set(key, resolveDisplayCategoryGroup(rawName, kat));
      }

      const existingOpt = optionsMap.get(key);
      if (!existingOpt) {
        const categoryGroup = catByName.get(key) || resolveDisplayCategoryGroup(rawName, kat);
        optionsMap.set(key, {
          normalizedKey: key,
          productName: rawName,
          sampleSku: sku,
          variantCount: 1,
          kategori: kat,
          categoryGroup,
          searchBlob: `${rawName} ${sku} ${kat} ${categoryGroup}`.toLowerCase(),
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
      productNameToCategoryMap: catByName,
      uniqueMasterProducts: Array.from(optionsMap.values()),
    };
  }, [mergedCatalog]);

  // O(1) Channel stock grouped by normalized product name (NO size constraint)
  const { channelStockByProductMap, channelStockAggregations } = useMemo(() => {
    const map = new Map<string, Record<LiveDisplayStudio, StudioStockSummary>>();
    const nameMap = new Map<string, string>();

    const addQty = (key: string, displayName: string, studio: LiveDisplayStudio, qty: number, size: string) => {
      if (qty <= 0) return;
      if (!nameMap.has(key) && displayName) {
        nameMap.set(key, displayName);
      }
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

      addQty(key, resolvedName, 'SHOPEE', Math.max(0, Number(cs.shpQty) || 0), resolvedSize);
      addQty(key, resolvedName, 'TIKTOK', Math.max(0, Number(cs.ttkQty) || 0), resolvedSize);
      addQty(key, resolvedName, 'IGLIVE', Math.max(0, Number(cs.igQty) || 0), resolvedSize);
      addQty(key, resolvedName, 'STUDIO', Math.max(0, Number(cs.studioQty) || 0), resolvedSize);
    }

    const aggregations: StudioChannelStockAggregation[] = [];
    map.forEach((rec, key) => {
      LIVE_DISPLAY_STUDIOS.forEach(({ id }) => {
        rec[id].sizes.sort((a, b) => getSizeWeight(a.size) - getSizeWeight(b.size));
      });
      aggregations.push({
        normalizedKey: key,
        productName: nameMap.get(key) || key,
        studios: rec,
      });
    });

    return {
      channelStockByProductMap: map,
      channelStockAggregations: aggregations,
    };
  }, [channelStocks, catalogSkuMap]);

  // Set of normalized product keys needed by each studio (both Gantung & Stock) in currentCampaign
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

  // Set of `${displayType}::${normalizedKey}` needed in each studio to avoid duplicates in Quick Add
  const neededTypeKeysByStudio = useMemo(() => {
    const out: Record<LiveDisplayStudio, Set<string>> = {
      SHOPEE: new Set(),
      TIKTOK: new Set(),
      IGLIVE: new Set(),
      STUDIO: new Set(),
    };
    if (!currentCampaign) return out;
    LIVE_DISPLAY_STUDIOS.forEach(({ id }) => {
      (currentCampaign.studios[id] || []).forEach((entry) => {
        const dt: LiveDisplayType = studioSupportsDisplayStock(id) && entry.displayType === 'stock' ? 'stock' : 'gantung';
        out[id].add(`${dt}::${entry.normalizedKey}`);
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
  // Local-first (getMemoryStokFisikCache / IndexedDB) = 0 byte egress when local cache exists.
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
      const displayType: LiveDisplayType =
        studioSupportsDisplayStock(studioId) && entry.displayType === 'stock' ? 'stock' : 'gantung';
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
      const categoryGroup =
        productNameToCategoryMap.get(entry.normalizedKey) || resolveDisplayCategoryGroup(entry.productName);

      return {
        entry,
        studioId,
        displayType,
        rowKey: buildEntryRowKey(studioId, displayType, entry.normalizedKey),
        studioSummary,
        isAvailable,
        transferableFrom,
        whAvail,
        whReady,
        bestWhVariant,
        isKnownInMaster,
        categoryGroup,
      };
    },
    [
      channelStockByProductMap,
      neededKeysByStudio,
      canViewWarehouseStock,
      whAvailabilityByProductMap,
      productNameToMasterSkusMap,
      productNameToCategoryMap,
    ]
  );

  type EvaluatedDisplayRow = ReturnType<typeof evaluateEntry> & ColorLimitDecision;

  const activeColorLimits = useMemo(
    () => normalizeColorLimits(currentCampaign?.colorLimits),
    [currentCampaign]
  );

  // Takeout / Retur ke Gudang: stok fisik yang ada di studio tapi TIDAK ada di Display Gantung maupun Display Stock
  const takeoutByStudio = useMemo<Record<LiveDisplayStudio, StudioTakeoutItem[]>>(() => {
    return {
      SHOPEE: computeStudioTakeoutItems('SHOPEE', currentCampaign, channelStockAggregations, productNameToCategoryMap),
      TIKTOK: computeStudioTakeoutItems('TIKTOK', currentCampaign, channelStockAggregations, productNameToCategoryMap),
      IGLIVE: computeStudioTakeoutItems('IGLIVE', currentCampaign, channelStockAggregations, productNameToCategoryMap),
      STUDIO: computeStudioTakeoutItems('STUDIO', currentCampaign, channelStockAggregations, productNameToCategoryMap),
    };
  }, [currentCampaign, channelStockAggregations, productNameToCategoryMap]);

  const visibleTakeoutCount = useMemo(() => {
    const scopeStudios =
      selectedStudio === 'ALL'
        ? LIVE_DISPLAY_STUDIOS.map((s) => s.id)
        : [selectedStudio];
    return scopeStudios.reduce((acc, id) => acc + takeoutByStudio[id].length, 0);
  }, [takeoutByStudio, selectedStudio]);

  // Studio summary metrics for sub-tab badges (mengikuti batas warna aktif agar angka konsisten dengan isi tabel)
  const studioStats = useMemo(() => {
    const stats: Record<
      LiveDisplayStudio,
      { total: number; rawTotal: number; available: number; missing: number; whReady: number }
    > = {
      SHOPEE: { total: 0, rawTotal: 0, available: 0, missing: 0, whReady: 0 },
      TIKTOK: { total: 0, rawTotal: 0, available: 0, missing: 0, whReady: 0 },
      IGLIVE: { total: 0, rawTotal: 0, available: 0, missing: 0, whReady: 0 },
      STUDIO: { total: 0, rawTotal: 0, available: 0, missing: 0, whReady: 0 },
    };
    if (!currentCampaign) return stats;

    LIVE_DISPLAY_STUDIOS.forEach(({ id }) => {
      const list = currentCampaign.studios[id] || [];
      stats[id].rawTotal = list.length;

      const buildCandidate = (entry: LiveDisplayProductEntry) => {
        const studioQty = channelStockByProductMap.get(entry.normalizedKey)?.[id]?.qty || 0;
        const wh = whAvailabilityByProductMap.get(entry.normalizedKey);
        const whTotalQty = wh?.totalQty || 0;
        return { entry, studioQty, whTotalQty };
      };

      const gantungCandidates: Array<{ entry: LiveDisplayProductEntry; studioQty: number; whTotalQty: number }> = [];
      const stockCandidates: Array<{ entry: LiveDisplayProductEntry; studioQty: number; whTotalQty: number }> = [];

      list.forEach((entry) => {
        const dt: LiveDisplayType =
          studioSupportsDisplayStock(id) && entry.displayType === 'stock' ? 'stock' : 'gantung';
        const c = buildCandidate(entry);
        if (dt === 'stock') stockCandidates.push(c);
        else gantungCandidates.push(c);
      });

      const evaluated = [
        ...applyColorLimitToRows(gantungCandidates, activeColorLimits.gantung),
        ...applyColorLimitToRows(stockCandidates, activeColorLimits.stock),
      ];

      evaluated.forEach((r) => {
        if (r.colorExcluded) return;
        stats[id].total += 1;
        if (r.studioQty > 0) {
          stats[id].available += 1;
        } else {
          stats[id].missing += 1;
          if (canViewWarehouseStock && r.whTotalQty > 0) {
            stats[id].whReady += 1;
          }
        }
      });
    });

    return stats;
  }, [currentCampaign, activeColorLimits, channelStockByProductMap, canViewWarehouseStock, whAvailabilityByProductMap]);

  const grandTotals = useMemo(() => {
    return LIVE_DISPLAY_STUDIOS.reduce(
      (acc, { id }) => {
        acc.total += studioStats[id].total;
        acc.rawTotal += studioStats[id].rawTotal;
        acc.available += studioStats[id].available;
        acc.missing += studioStats[id].missing;
        acc.whReady += studioStats[id].whReady;
        return acc;
      },
      { total: 0, rawTotal: 0, available: 0, missing: 0, whReady: 0 }
    );
  }, [studioStats]);

  // Visible studios based on sub-tab selection
  const visibleStudios = useMemo<LiveDisplayStudio[]>(() => {
    if (selectedStudio === 'ALL') {
      return LIVE_DISPLAY_STUDIOS.map((s) => s.id);
    }
    return [selectedStudio];
  }, [selectedStudio]);

  // Visible sections (Studio x Display Type)
  const visibleSections = useMemo<Array<{ studioId: LiveDisplayStudio; displayType: LiveDisplayType; sectionKey: string }>>(() => {
    const sections: Array<{ studioId: LiveDisplayStudio; displayType: LiveDisplayType; sectionKey: string }> = [];
    visibleStudios.forEach((studioId) => {
      if (!studioSupportsDisplayStock(studioId)) {
        sections.push({
          studioId,
          displayType: 'gantung',
          sectionKey: buildSectionKey(studioId, 'gantung'),
        });
        return;
      }
      if (displayTypeFilter === 'all' || displayTypeFilter === 'gantung') {
        sections.push({
          studioId,
          displayType: 'gantung',
          sectionKey: buildSectionKey(studioId, 'gantung'),
        });
      }
      if (displayTypeFilter === 'all' || displayTypeFilter === 'stock') {
        sections.push({
          studioId,
          displayType: 'stock',
          sectionKey: buildSectionKey(studioId, 'stock'),
        });
      }
    });
    return sections;
  }, [visibleStudios, displayTypeFilter]);

  // Category counts across visible sections (ignoring categoryFilter so user sees all available groups)
  const categoryCounts = useMemo(() => {
    const counts: Record<LiveDisplayCategoryGroup, number> = {
      Atasan: 0,
      Bawahan: 0,
      Dress: 0,
      Outer: 0,
      Set: 0,
      Aksesoris: 0,
      Lainnya: 0,
    };
    if (!currentCampaign) return counts;

    visibleSections.forEach(({ studioId, displayType }) => {
      const entries = currentCampaign.studios[studioId] || [];
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const dt: LiveDisplayType =
          studioSupportsDisplayStock(studioId) && e.displayType === 'stock' ? 'stock' : 'gantung';
        if (dt !== displayType) continue;
        const cat = productNameToCategoryMap.get(e.normalizedKey) || resolveDisplayCategoryGroup(e.productName);
        counts[cat] += 1;
      }
    });

    return counts;
  }, [currentCampaign, visibleSections, productNameToCategoryMap]);

  // Evaluated, filtered, & sorted rows per section key (`${studioId}::${displayType}`)
  const sectionDataMap = useMemo(() => {
    const out = new Map<
      string,
      {
        totalInSection: number;
        rawTotalInSection: number;
        availableInSection: number;
        missingInSection: number;
        excludedInSection: number;
        rows: EvaluatedDisplayRow[];
      }
    >();

    const q = searchQuery.trim().toLowerCase();

    const compareRows = (a: EvaluatedDisplayRow, b: EvaluatedDisplayRow): number => {
      switch (sortBy) {
        case 'name_asc':
          return a.entry.productName.localeCompare(b.entry.productName);
        case 'name_desc':
          return b.entry.productName.localeCompare(a.entry.productName);
        case 'category_asc': {
          const ca = CATEGORY_ORDER_INDEX.get(a.categoryGroup) ?? 99;
          const cb = CATEGORY_ORDER_INDEX.get(b.categoryGroup) ?? 99;
          if (ca !== cb) return ca - cb;
          return a.entry.productName.localeCompare(b.entry.productName);
        }
        case 'missing_first': {
          if (a.isAvailable !== b.isAvailable) return a.isAvailable ? 1 : -1;
          return a.entry.productName.localeCompare(b.entry.productName);
        }
        case 'studio_qty_desc': {
          if (b.studioSummary.qty !== a.studioSummary.qty) return b.studioSummary.qty - a.studioSummary.qty;
          return a.entry.productName.localeCompare(b.entry.productName);
        }
        case 'studio_qty_asc': {
          if (a.studioSummary.qty !== b.studioSummary.qty) return a.studioSummary.qty - b.studioSummary.qty;
          return a.entry.productName.localeCompare(b.entry.productName);
        }
        case 'wh_qty_desc': {
          const qa = a.whAvail?.totalQty || 0;
          const qb = b.whAvail?.totalQty || 0;
          if (qb !== qa) return qb - qa;
          return a.entry.productName.localeCompare(b.entry.productName);
        }
        case 'added_desc':
        default: {
          const ta = Date.parse(a.entry.addedAt || '') || 0;
          const tb = Date.parse(b.entry.addedAt || '') || 0;
          if (tb !== ta) return tb - ta;
          return 0;
        }
      }
    };

    visibleSections.forEach(({ studioId, displayType, sectionKey }) => {
      const rawEntries = currentCampaign?.studios[studioId] || [];
      const matchingEntries = rawEntries.filter((entry) => {
        const dt: LiveDisplayType =
          studioSupportsDisplayStock(studioId) && entry.displayType === 'stock' ? 'stock' : 'gantung';
        return dt === displayType;
      });

      const evaluatedBase = matchingEntries.map((entry) => {
        const base = evaluateEntry(studioId, entry);
        return {
          ...base,
          studioQty: base.studioSummary.qty,
          whTotalQty: base.whAvail?.totalQty || 0,
        };
      });
      const limitForType = displayType === 'stock' ? activeColorLimits.stock : activeColorLimits.gantung;
      const evaluatedAll: EvaluatedDisplayRow[] = applyColorLimitToRows(evaluatedBase, limitForType);

      let availableInSection = 0;
      let missingInSection = 0;
      let excludedInSection = 0;
      evaluatedAll.forEach((r) => {
        if (r.colorExcluded) {
          excludedInSection += 1;
        } else if (r.isAvailable) {
          availableInSection += 1;
        } else {
          missingInSection += 1;
        }
      });
      const activeTotalInSection = availableInSection + missingInSection;

      const filtered = evaluatedAll.filter((r) => {
        if (!showColorExcluded && r.colorExcluded) {
          return false;
        }
        if (q && !r.entry.productName.toLowerCase().includes(q) && !(r.entry.notes || '').toLowerCase().includes(q)) {
          return false;
        }
        if (categoryFilter !== 'ALL' && r.categoryGroup !== categoryFilter) {
          return false;
        }
        if (statusFilter === 'missing') return !r.isAvailable && !r.colorExcluded;
        if (statusFilter === 'available') return r.isAvailable;
        if (statusFilter === 'wh_ready') return !r.isAvailable && !r.colorExcluded && r.whReady;
        return true;
      });

      filtered.sort(compareRows);

      out.set(sectionKey, {
        totalInSection: activeTotalInSection,
        rawTotalInSection: evaluatedAll.length,
        availableInSection,
        missingInSection,
        excludedInSection,
        rows: filtered,
      });
    });

    return out;
  }, [currentCampaign, visibleSections, evaluateEntry, activeColorLimits, showColorExcluded, searchQuery, categoryFilter, statusFilter, sortBy]);

  // Autocomplete suggestions for Quick Add Product (grouped by product name, no size)
  const addSuggestions = useMemo(() => {
    const q = addInputText.trim().toLowerCase();
    if (!q || !addDropdownOpen) return [] as UniqueMasterProductOption[];
    const tokens = q.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];

    const effectiveAddType: LiveDisplayType = studioSupportsDisplayStock(addStudioTarget)
      ? addDisplayTypeTarget
      : 'gantung';
    const existingSet = neededTypeKeysByStudio[addStudioTarget];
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
      if (existingSet.has(`${effectiveAddType}::${opt.normalizedKey}`)) score -= 50;
      results.push({ opt, score });
      if (results.length >= 120) break;
    }

    results.sort((a, b) => b.score - a.score || a.opt.productName.localeCompare(b.opt.productName));
    return results.slice(0, 20).map((r) => r.opt);
  }, [addInputText, addDropdownOpen, uniqueMasterProducts, neededTypeKeysByStudio, addStudioTarget, addDisplayTypeTarget]);

  // Add single product to target studio & display type (auto-resolves SKU / Parent SKU codes)
  const handleAddProductToStudio = async (productName: string, sampleSku?: string) => {
    if (!currentCampaign) return;
    let cleanName = cleanProductName(productName).trim();
    if (!cleanName) return;
    let resolvedSampleSku = sampleSku;
    if (!resolvedSampleSku) {
      const codeHit = resolveCodeToMasterEntry(cleanName);
      if (codeHit) {
        cleanName = codeHit.productName;
        resolvedSampleSku = codeHit.sampleSku;
      }
    }
    const normKey = normalizeDisplayProductKey(cleanName);
    if (!normKey) return;

    const effectiveType: LiveDisplayType = studioSupportsDisplayStock(addStudioTarget)
      ? addDisplayTypeTarget
      : 'gantung';

    const currentList = currentCampaign.studios[addStudioTarget] || [];
    const alreadyExists = currentList.some((it) => {
      const itType: LiveDisplayType =
        studioSupportsDisplayStock(addStudioTarget) && it.displayType === 'stock' ? 'stock' : 'gantung';
      return itType === effectiveType && it.normalizedKey === normKey;
    });

    if (alreadyExists) {
      onShowToast(
        `"${cleanName}" sudah ada di ${DISPLAY_TYPE_LABEL_MAP[effectiveType]} ${STUDIO_LABEL_MAP[addStudioTarget]}`,
        'info'
      );
      setAddInputText('');
      setAddDropdownOpen(false);
      return;
    }

    const now = new Date().toISOString();
    const newEntry: LiveDisplayProductEntry = {
      id: `disp-${addStudioTarget.toLowerCase()}-${effectiveType}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productName: cleanName,
      normalizedKey: normKey,
      displayType: effectiveType,
      sampleSku: resolvedSampleSku || productNameToMasterSkusMap.get(normKey)?.[0]?.k,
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
    await persistCampaigns(
      nextCampaigns,
      `Ditambahkan ke ${DISPLAY_TYPE_LABEL_MAP[effectiveType]} ${STUDIO_LABEL_MAP[addStudioTarget]}`
    );
  };

  // Remove single product from studio & displayType
  const handleRemoveProductFromStudio = async (
    studioId: LiveDisplayStudio,
    displayType: LiveDisplayType,
    entry: LiveDisplayProductEntry
  ) => {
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
              [studioId]: (c.studios[studioId] || []).filter((it) => {
                const itType: LiveDisplayType =
                  studioSupportsDisplayStock(studioId) && it.displayType === 'stock' ? 'stock' : 'gantung';
                return !(itType === displayType && it.normalizedKey === entry.normalizedKey);
              }),
            },
          }
        : c
    );
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      next.delete(buildEntryRowKey(studioId, displayType, entry.normalizedKey));
      return next;
    });
    await persistCampaigns(
      nextCampaigns,
      `Dihapus dari ${DISPLAY_TYPE_LABEL_MAP[displayType]} ${STUDIO_LABEL_MAP[studioId]}`
    );
  };

  // Bulk delete selected items in a specific (studioId, displayType) section
  const handleDeleteSelectedInSection = async (studioId: LiveDisplayStudio, displayType: LiveDisplayType) => {
    if (!currentCampaign) return;
    const prefix = `${studioId}::${displayType}::`;
    const selectedNormKeys = new Set<string>();
    selectedRowKeys.forEach((key) => {
      if (key.startsWith(prefix)) selectedNormKeys.add(key.slice(prefix.length));
    });
    if (selectedNormKeys.size === 0) return;

    if (
      !window.confirm(
        `Hapus ${selectedNormKeys.size} produk terpilih dari ${DISPLAY_TYPE_LABEL_MAP[displayType]} ${STUDIO_LABEL_MAP[studioId]}?`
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
              [studioId]: (c.studios[studioId] || []).filter((it) => {
                const itType: LiveDisplayType =
                  studioSupportsDisplayStock(studioId) && it.displayType === 'stock' ? 'stock' : 'gantung';
                return !(itType === displayType && selectedNormKeys.has(it.normalizedKey));
              }),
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
      `${selectedNormKeys.size} produk dihapus dari ${DISPLAY_TYPE_LABEL_MAP[displayType]} ${STUDIO_LABEL_MAP[studioId]}`
    );
  };

  // Clear entire (studioId, displayType) table in 1 click
  const handleClearSection = async (studioId: LiveDisplayStudio, displayType: LiveDisplayType) => {
    if (!currentCampaign) return;
    const existingList = currentCampaign.studios[studioId] || [];
    const targetCount = existingList.filter((it) => {
      const itType: LiveDisplayType =
        studioSupportsDisplayStock(studioId) && it.displayType === 'stock' ? 'stock' : 'gantung';
      return itType === displayType;
    }).length;
    if (targetCount === 0) return;

    if (
      !window.confirm(
        `Kosongkan seluruh ${targetCount} produk dari ${DISPLAY_TYPE_LABEL_MAP[displayType]} ${STUDIO_LABEL_MAP[studioId]}?`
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
              [studioId]: (c.studios[studioId] || []).filter((it) => {
                const itType: LiveDisplayType =
                  studioSupportsDisplayStock(studioId) && it.displayType === 'stock' ? 'stock' : 'gantung';
                return itType !== displayType;
              }),
            },
          }
        : c
    );

    const prefix = `${studioId}::${displayType}::`;
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      Array.from(next).forEach((k) => {
        if (k.startsWith(prefix)) next.delete(k);
      });
      return next;
    });

    await persistCampaigns(
      nextCampaigns,
      `${DISPLAY_TYPE_LABEL_MAP[displayType]} ${STUDIO_LABEL_MAP[studioId]} dikosongkan`
    );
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

  const csvPreviewStats = useMemo(() => {
    if (!csvPreview) return { matchedCount: 0, unmatchedCount: 0 };
    let matchedCount = 0;
    let unmatchedCount = 0;
    csvPreview.items.forEach((it) => {
      if (it.unmatchedInMaster) unmatchedCount += 1;
      else matchedCount += 1;
    });
    return { matchedCount, unmatchedCount };
  }, [csvPreview]);

  const csvReplaceDiff = useMemo(() => {
    if (!csvModalOpen || csvImportMode !== 'replace' || !csvPreview || !currentCampaign) return null;
    const effectiveType: LiveDisplayType = studioSupportsDisplayStock(csvTargetStudio)
      ? csvTargetDisplayType
      : 'gantung';
    const existingEntries = (currentCampaign.studios[csvTargetStudio] || []).filter((it) => {
      const itType: LiveDisplayType =
        studioSupportsDisplayStock(csvTargetStudio) && it.displayType === 'stock' ? 'stock' : 'gantung';
      return itType === effectiveType;
    });
    return computeDisplayCsvReplaceDiff(existingEntries, csvPreview.items);
  }, [csvModalOpen, csvImportMode, csvPreview, currentCampaign, csvTargetStudio, csvTargetDisplayType]);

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

    const effectiveType: LiveDisplayType = studioSupportsDisplayStock(csvTargetStudio)
      ? csvTargetDisplayType
      : 'gantung';
    const now = new Date().toISOString();

    const allInStudio = currentCampaign.studios[csvTargetStudio] || [];
    const otherTypeItems = allInStudio.filter((it) => {
      const itType: LiveDisplayType =
        studioSupportsDisplayStock(csvTargetStudio) && it.displayType === 'stock' ? 'stock' : 'gantung';
      return itType !== effectiveType;
    });
    const sameTypeExisting =
      csvImportMode === 'replace'
        ? []
        : allInStudio.filter((it) => {
            const itType: LiveDisplayType =
              studioSupportsDisplayStock(csvTargetStudio) && it.displayType === 'stock' ? 'stock' : 'gantung';
            return itType === effectiveType;
          });

    const existingKeys = new Set(sameTypeExisting.map((it) => it.normalizedKey));
    const toInsert: LiveDisplayProductEntry[] = [];

    csvPreview.items.forEach((item, idx) => {
      if (existingKeys.has(item.normalizedKey)) return;
      existingKeys.add(item.normalizedKey);
      toInsert.push({
        id: `disp-${csvTargetStudio.toLowerCase()}-${effectiveType}-${Date.now()}-${idx}`,
        productName: item.productName,
        normalizedKey: item.normalizedKey,
        displayType: effectiveType,
        sampleSku: item.sampleSku,
        addedAt: now,
        addedBy: actorName,
      });
    });

    const nextSameType = csvImportMode === 'replace' ? toInsert : [...toInsert, ...sameTypeExisting];
    const nextStudioList = [...nextSameType, ...otherTypeItems];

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
    if (studioSupportsDisplayStock(csvTargetStudio) && displayTypeFilter !== 'all' && displayTypeFilter !== effectiveType) {
      setDisplayTypeFilter(effectiveType);
    }

    await persistCampaigns(
      nextCampaigns,
      csvImportMode === 'replace'
        ? `${DISPLAY_TYPE_LABEL_MAP[effectiveType]} ${STUDIO_LABEL_MAP[csvTargetStudio]} diganti (${toInsert.length} produk)`
        : `${toInsert.length} produk ditambahkan ke ${DISPLAY_TYPE_LABEL_MAP[effectiveType]} ${STUDIO_LABEL_MAP[csvTargetStudio]}`
    );
  };

    const handleUpdateColorLimit = async (type: LiveDisplayType, value: number | null) => {
      if (!currentCampaign) return;
      const nextLimits = {
        ...normalizeColorLimits(currentCampaign.colorLimits),
        [type]: value,
      };
      const now = new Date().toISOString();
      const nextCampaigns = campaigns.map((c) =>
        c.id === currentCampaign.id ? { ...c, colorLimits: nextLimits, updatedAt: now } : c
      );
      await persistCampaigns(
        nextCampaigns,
        value
          ? `Batas warna ${DISPLAY_TYPE_LABEL_MAP[type]} diatur maksimal ${value} warna per model`
          : `Batas warna ${DISPLAY_TYPE_LABEL_MAP[type]} diatur ke Full Warna`
      );
    };

    const handleCopyTakeoutList = async () => {
      const blocks: string[] = [];
      visibleStudios.forEach((stId) => {
        const items = takeoutByStudio[stId] || [];
        if (items.length === 0) return;
        const lines = items.map((t, idx) => {
          const hint =
            t.neededByOtherStudios.length > 0
              ? `Pindah ke ${t.neededByOtherStudios.map((s) => STUDIO_LABEL_MAP[s]).join(', ')}`
              : 'Retur ke Gudang';
          const sizes = t.sizes.map((s) => `${s.size}:${s.qty}`).join(', ');
          return `${idx + 1}. [${t.categoryGroup}] ${t.productName} (${t.qty} pcs${sizes ? ` - ${sizes}` : ''}) → ${hint}`;
        });
        blocks.push(`*TAKEOUT ${STUDIO_LABEL_MAP[stId].toUpperCase()} (${items.length})*\n${lines.join('\n')}`);
      });

      if (blocks.length === 0) {
        onShowToast('Tidak ada produk takeout di lokasi yang dipilih.', 'info');
        return;
      }
      try {
        await navigator.clipboard.writeText(`Daftar Takeout / Retur Gudang LIVE (${currentCampaign?.name || 'Aktif'})\n\n${blocks.join('\n\n')}`);
        onShowToast('Daftar takeout berhasil disalin ke clipboard.', 'success');
      } catch {
        onShowToast('Gagal menyalin daftar takeout.', 'error');
      }
    };

    const handleExportTakeoutCsv = () => {
      const rowsCsv: string[][] = [['Lokasi', 'Kategori', 'Nama Produk', 'Total Qty', 'Rincian Size', 'Rekomendasi Aksi']];
      visibleStudios.forEach((stId) => {
        (takeoutByStudio[stId] || []).forEach((t) => {
          const hint =
            t.neededByOtherStudios.length > 0
              ? `Pindah ke ${t.neededByOtherStudios.map((s) => STUDIO_LABEL_MAP[s]).join(', ')}`
              : 'Retur ke Gudang Utama';
          rowsCsv.push([
            STUDIO_LABEL_MAP[stId],
            t.categoryGroup,
            t.productName,
            String(t.qty),
            t.sizes.map((s) => `${s.size}:${s.qty}`).join('; '),
            hint,
          ]);
        });
      });
      if (rowsCsv.length <= 1) {
        onShowToast('Tidak ada produk takeout untuk diexport.', 'info');
        return;
      }
      const csvStr = rowsCsv
        .map((cols) => cols.map((c) => `"${String(c || '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob(['\uFEFF' + csvStr], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `takeout_display_live_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    };

    const handleQuickPrintChecklist = (mode: 'display' | 'takeout') => {
      const targetStudio: LiveDisplayStudio = selectedStudio === 'ALL' ? 'SHOPEE' : selectedStudio;
      if (mode === 'takeout') {
        const tItems = takeoutByStudio[targetStudio] || [];
        if (tItems.length === 0) {
          onShowToast(`Tidak ada produk takeout di ${STUDIO_LABEL_MAP[targetStudio]}.`, 'info');
          return;
        }
        const ok = printLiveDisplayChecklist({
          mode: 'takeout',
          format: 'a4',
          studio: targetStudio,
          campaignName: currentCampaign?.name || 'Display Aktif',
          subtitle: 'Daftar Takeout / Retur ke Gudang',
          rows: tItems.map((t) => ({
            productName: t.productName,
            normalizedKey: t.normalizedKey,
            displayTypeLabel: 'Takeout',
            categoryGroup: t.categoryGroup,
            systemQty: t.qty,
            sizesSummary: t.sizes.map((s) => `${s.size}:${s.qty}`).join(', '),
            actionHint:
              t.neededByOtherStudios.length > 0
                ? `Pindah ke ${t.neededByOtherStudios.map((s) => STUDIO_LABEL_MAP[s]).join(', ')}`
                : 'Retur ke Gudang Utama',
          })),
        });
        if (!ok) onShowToast('Pop-up cetak diblokir browser.', 'warning');
        return;
      }

      const targetRows: Array<{
        productName: string;
        normalizedKey: string;
        displayTypeLabel?: string;
        categoryGroup: LiveDisplayCategoryGroup;
        systemQty: number;
        sizesSummary?: string;
      }> = [];
      visibleSections
        .filter((s) => s.studioId === targetStudio)
        .forEach((sec) => {
          (sectionDataMap.get(sec.sectionKey)?.rows || [])
            .filter((r) => !r.colorExcluded)
            .forEach((r) => {
              targetRows.push({
                productName: r.entry.productName,
                normalizedKey: r.entry.normalizedKey,
                displayTypeLabel: sec.displayType === 'stock' ? 'Stock' : 'Gantung',
                categoryGroup: r.categoryGroup,
                systemQty: r.studioSummary.qty,
                sizesSummary: r.studioSummary.sizes.map((s) => `${s.size}:${s.qty}`).join(', '),
              });
            });
        });

      if (targetRows.length === 0) {
        onShowToast(`Belum ada daftar display di ${STUDIO_LABEL_MAP[targetStudio]} untuk dicetak.`, 'warning');
        return;
      }
      const ok = printLiveDisplayChecklist({
        mode: 'display',
        format: 'a4',
        studio: targetStudio,
        campaignName: currentCampaign?.name || 'Display Aktif',
        subtitle:
          displayTypeFilter === 'stock'
            ? 'Display Stock'
            : displayTypeFilter === 'gantung'
              ? 'Display Gantung'
              : 'Display Gantung & Stock',
        rows: targetRows,
      });
      if (!ok) onShowToast('Pop-up cetak diblokir browser.', 'warning');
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
  const handleBorrowSingle = (
    studioId: LiveDisplayStudio,
    displayType: LiveDisplayType,
    evalRow: EvaluatedDisplayRow
  ) => {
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
      `${DISPLAY_TYPE_LABEL_MAP[displayType]} ${STUDIO_LABEL_MAP[studioId]}`
    );
  };

  // Batch send ready missing items (either checked rows or all ready missing items in target section/view)
  const handleBorrowBatchForSection = (targetSection?: { studioId: LiveDisplayStudio; displayType: LiveDisplayType }) => {
    const scopeSections: Array<{ studioId: LiveDisplayStudio; displayType: LiveDisplayType; sectionKey: string }> =
      targetSection
        ? [
            {
              studioId: targetSection.studioId,
              displayType: targetSection.displayType,
              sectionKey: buildSectionKey(targetSection.studioId, targetSection.displayType),
            },
          ]
        : visibleSections;

    const candidateEntries: Array<{
      studioId: LiveDisplayStudio;
      displayType: LiveDisplayType;
      row: EvaluatedDisplayRow;
    }> = [];
    scopeSections.forEach((s) => {
      const rows = sectionDataMap.get(s.sectionKey)?.rows || [];
      rows.forEach((row) => {
        candidateEntries.push({ studioId: s.studioId, displayType: s.displayType, row });
      });
    });

    const checkedInScope = candidateEntries.filter(
      (x) =>
        selectedRowKeys.has(x.row.rowKey) &&
        !x.row.isAvailable &&
        !x.row.colorExcluded &&
        x.row.whReady &&
        x.row.bestWhVariant
    );
    const chosenEntries =
      checkedInScope.length > 0
        ? checkedInScope
        : candidateEntries.filter(
            (x) => !x.row.isAvailable && !x.row.colorExcluded && x.row.whReady && x.row.bestWhVariant
          );

    if (chosenEntries.length === 0) {
      onShowToast('Tidak ada produk kurang yang stoknya tersedia di Gudang Utama', 'info');
      return;
    }

    // Deduplicate SKU payload across Gantung & Stock if needed
    const payloadMap = new Map<string, DisplayBorrowCartItem>();
    const chosenTypes = new Set<LiveDisplayType>();
    const chosenStudios = new Set<LiveDisplayStudio>();
    chosenEntries.forEach(({ studioId, displayType, row }) => {
      chosenTypes.add(displayType);
      chosenStudios.add(studioId);
      const v = row.bestWhVariant!;
      const existing = payloadMap.get(v.sku);
      if (existing) {
        existing.qty += 1;
      } else {
        payloadMap.set(v.sku, {
          sku: v.sku,
          nama_produk: v.nama_produk,
          size: v.size,
          lokasi: v.bestLocation,
          qty: 1,
        });
      }
    });

    const typeLabel =
      chosenTypes.size === 1
        ? chosenTypes.has('stock')
          ? 'Display Stock'
          : 'Display Gantung'
        : displayTypeFilter === 'stock'
          ? 'Display Stock'
          : displayTypeFilter === 'gantung'
            ? 'Display Gantung'
            : 'Display Gantung & Stock';

    const studioLabel = targetSection
      ? STUDIO_LABEL_MAP[targetSection.studioId]
      : selectedStudio !== 'ALL'
        ? STUDIO_LABEL_MAP[selectedStudio]
        : chosenStudios.size === 1
          ? STUDIO_LABEL_MAP[Array.from(chosenStudios)[0]]
          : 'LIVE';

    const targetLabel = `${typeLabel} ${studioLabel}`;

    setSelectedRowKeys(new Set());
    onAddProductsToBorrowCart(Array.from(payloadMap.values()), targetLabel);
  };

  // Export CSV current view
  const handleExportCsv = () => {
    setShowUtilityMenu(false);
    const headers = canViewWarehouseStock
      ? ['Lokasi Studio', 'Jenis Display', 'Kategori', 'Nama Produk', 'Status Display', 'Stok Studio', 'Rincian Size Studio', 'Info Studio Lain', 'Stok Gudang Utama']
      : ['Lokasi Studio', 'Jenis Display', 'Kategori', 'Nama Produk', 'Status Display', 'Stok Studio', 'Rincian Size Studio', 'Info Studio Lain'];

    const lines: string[] = [headers.join(',')];
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    visibleSections.forEach(({ studioId, displayType, sectionKey }) => {
      const rows = sectionDataMap.get(sectionKey)?.rows || [];
      rows.forEach((r) => {
        const otherInfo =
          r.transferableFrom.length > 0
            ? r.transferableFrom.map((t) => `${t.label} (${t.qty} pcs)`).join('; ')
            : '-';
        const baseCols = [
          STUDIO_LABEL_MAP[studioId],
          DISPLAY_TYPE_LABEL_MAP[displayType],
          r.categoryGroup,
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
    visibleSections.forEach(({ studioId, displayType, sectionKey }) => {
      const missing = (sectionDataMap.get(sectionKey)?.rows || []).filter((r) => !r.isAvailable);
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
        return `${idx + 1}. [${r.categoryGroup}] ${r.entry.productName}${otherHint}${whHint}`;
      });
      blocks.push(
        `*${DISPLAY_TYPE_LABEL_MAP[displayType]} ${STUDIO_LABEL_MAP[studioId]} — Perlu Dilengkapi (${missing.length})*\n${lines.join('\n')}`
      );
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

  // Reconcile existing SKU / Parent-SKU codes already saved in a section to official Master names
  const handleReconcileSectionCodes = async (studioId: LiveDisplayStudio, displayType: LiveDisplayType) => {
    if (!currentCampaign) return;
    const allInStudio = currentCampaign.studios[studioId] || [];
    const seenTypeKeys = new Set<string>();
    let convertedCount = 0;
    const nextList: LiveDisplayProductEntry[] = [];

    allInStudio.forEach((it) => {
      const itType: LiveDisplayType =
        studioSupportsDisplayStock(studioId) && it.displayType === 'stock' ? 'stock' : 'gantung';
      if (itType === displayType && !productNameToMasterSkusMap.has(it.normalizedKey)) {
        const hit =
          resolveCodeToMasterEntry(it.productName) ||
          (it.sampleSku ? resolveCodeToMasterEntry(it.sampleSku) : null);
        if (hit) {
          const dedup = `${itType}::${hit.normalizedKey}`;
          convertedCount += 1;
          if (!seenTypeKeys.has(dedup)) {
            seenTypeKeys.add(dedup);
            nextList.push({
              ...it,
              productName: hit.productName,
              normalizedKey: hit.normalizedKey,
              sampleSku: hit.sampleSku,
            });
          }
          return;
        }
      }
      const dedup = `${itType}::${it.normalizedKey}`;
      if (!seenTypeKeys.has(dedup)) {
        seenTypeKeys.add(dedup);
        nextList.push(it);
      }
    });

    if (convertedCount === 0) {
      onShowToast('Tidak ada kode SKU yang perlu dicocokkan di daftar ini', 'info');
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
              [studioId]: nextList,
            },
          }
        : c
    );

    await persistCampaigns(
      nextCampaigns,
      `${convertedCount} kode produk berhasil dicocokkan ke Master Produk`
    );
  };

  const toggleRowSelection = (rowKey: string) => {
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const toggleSelectAllInRows = (rows: EvaluatedDisplayRow[]) => {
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
    visibleSections.forEach(({ sectionKey }) => {
      (sectionDataMap.get(sectionKey)?.rows || []).forEach((r) => {
        if (!r.isAvailable && !r.colorExcluded && r.whReady) {
          ready += 1;
          if (selectedRowKeys.has(r.rowKey)) checkedReady += 1;
        }
      });
    });
    return { totalVisibleWhReady: ready, checkedWhReadyCount: checkedReady };
  }, [canViewWarehouseStock, visibleSections, sectionDataMap, selectedRowKeys]);

  // Group rows helper by LIVE_DISPLAY_CATEGORY_ORDER when groupByCategory is enabled
  const buildCategoryGroups = (rows: EvaluatedDisplayRow[]) => {
    if (!groupByCategory) {
      return [{ category: null as LiveDisplayCategoryGroup | null, items: rows, available: 0, missing: 0 }];
    }
    const groupedMap = new Map<LiveDisplayCategoryGroup, EvaluatedDisplayRow[]>();
    LIVE_DISPLAY_CATEGORY_ORDER.forEach((cat) => groupedMap.set(cat, []));
    rows.forEach((r) => {
      const bucket = groupedMap.get(r.categoryGroup) || groupedMap.get('Lainnya')!;
      bucket.push(r);
    });

    const groups: Array<{
      category: LiveDisplayCategoryGroup | null;
      items: EvaluatedDisplayRow[];
      available: number;
      missing: number;
    }> = [];
    LIVE_DISPLAY_CATEGORY_ORDER.forEach((cat) => {
      const items = groupedMap.get(cat) || [];
      if (items.length === 0) return;
      let available = 0;
      let missing = 0;
      items.forEach((it) => {
        if (it.isAvailable) available += 1;
        else missing += 1;
      });
      groups.push({ category: cat, items, available, missing });
    });
    return groups;
  };

  // Render 1 Section (Studio x DisplayType)
  const renderSection = (studioId: LiveDisplayStudio, displayType: LiveDisplayType, sectionKey: string) => {
    const data = sectionDataMap.get(sectionKey) || {
      totalInSection: 0,
      rawTotalInSection: 0,
      availableInSection: 0,
      missingInSection: 0,
      excludedInSection: 0,
      rows: [],
    };
    const { totalInSection, rawTotalInSection, availableInSection, missingInSection, excludedInSection, rows } = data;
    const matchableCodeCount = rows.reduce((acc, r) => {
      if (r.isKnownInMaster) return acc;
      const hit =
        resolveCodeToMasterEntry(r.entry.productName) ||
        (r.entry.sampleSku ? resolveCodeToMasterEntry(r.entry.sampleSku) : null);
      return hit ? acc + 1 : acc;
    }, 0);
    const studioLabel = STUDIO_LABEL_MAP[studioId];
    const typeLabel = DISPLAY_TYPE_LABEL_MAP[displayType];
    const sectionReadyMissing = rows.filter((r) => !r.isAvailable && !r.colorExcluded && r.whReady);
    const selectedInSection = rows.filter((r) => selectedRowKeys.has(r.rowKey));
    const selectedReadyInSection = selectedInSection.filter((r) => !r.isAvailable && !r.colorExcluded && r.whReady);
    const allInSectionSelected = rows.length > 0 && selectedInSection.length === rows.length;
    const groupedRows = buildCategoryGroups(rows);
    const colCount = canViewWarehouseStock ? 7 : 6;

    const renderDesktopRow = (r: EvaluatedDisplayRow, idx: number) => {
      const isChecked = selectedRowKeys.has(r.rowKey);
      return (
        <tr
          key={r.rowKey}
          className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors ${
            isChecked ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
          } ${r.colorExcluded ? 'opacity-65 bg-slate-50/60 dark:bg-slate-900/40' : ''}`}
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
            <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug truncate" title={r.entry.productName}>
              {r.entry.productName}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
              <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                {r.categoryGroup}
              </span>
              {r.colorExcluded && (
                <span
                  className="inline-block px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60 text-[10px] font-semibold"
                  title={`Model "${r.baseStyle}" dibatasi warnanya; warna ini tidak ikut diajukan pinjam`}
                >
                  Diluar Batas Warna ({r.colorRank}/{r.colorGroupSize})
                </span>
              )}
              {!r.isKnownInMaster && (
                <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  Belum cocok di Master Produk
                </span>
              )}
            </div>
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
            ) : r.colorExcluded ? (
              <span className="inline-flex max-w-full min-w-0 items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">
                <span className="truncate">Diluar Batas</span>
              </span>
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
              {canViewWarehouseStock && !r.isAvailable && !r.colorExcluded && r.whReady && (
                <button
                  type="button"
                  onClick={() => handleBorrowSingle(studioId, displayType, r)}
                  className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  title={`Masukkan ${r.bestWhVariant?.sku} (${r.bestWhVariant?.size}) ke Form Pinjam`}
                >
                  <ShoppingBag className="w-3 h-3 shrink-0" />
                  <span>Pinjam</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleRemoveProductFromStudio(studioId, displayType, r.entry)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                title="Hapus dari daftar display"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </td>
        </tr>
      );
    };

    const renderMobileRow = (r: EvaluatedDisplayRow) => {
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
              <div className="min-w-0">
                <div className="font-semibold text-xs text-slate-900 dark:text-white leading-snug">
                  {r.entry.productName}
                </div>
                <div className="flex flex-wrap items-center gap-1 mt-0.5">
                  <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {r.categoryGroup}
                  </span>
                  {r.colorExcluded && (
                    <span className="inline-block px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 text-[10px] font-semibold">
                      Diluar Batas Warna ({r.colorRank}/{r.colorGroupSize})
                    </span>
                  )}
                </div>
              </div>
              {r.isAvailable ? (
                <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                  {r.studioSummary.qty} pcs
                </span>
              ) : r.colorExcluded ? (
                <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">
                  Diluar Batas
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
            {canViewWarehouseStock && !r.isAvailable && !r.colorExcluded && r.whReady && (
              <button
                type="button"
                onClick={() => handleBorrowSingle(studioId, displayType, r)}
                className="h-9 px-2.5 rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Pinjam</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleRemoveProductFromStudio(studioId, displayType, r.entry)}
              className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              aria-label="Hapus produk"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      );
    };

    const renderCard = (r: EvaluatedDisplayRow) => {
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
                <div className="min-w-0">
                  <div className="font-bold text-xs sm:text-[13px] text-slate-900 dark:text-white leading-snug">
                    {r.entry.productName}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {r.categoryGroup}
                    </span>
                    {r.colorExcluded && (
                      <span className="inline-block px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 text-[10px] font-semibold">
                        Diluar Batas Warna ({r.colorRank}/{r.colorGroupSize})
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {r.isAvailable ? (
                <span className="shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300">
                  Tersedia
                </span>
              ) : r.colorExcluded ? (
                <span className="shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400">
                  Diluar Batas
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
            {canViewWarehouseStock && !r.isAvailable && !r.colorExcluded && r.whReady ? (
              <button
                type="button"
                onClick={() => handleBorrowSingle(studioId, displayType, r)}
                className="flex-1 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Ajukan Pinjam</span>
              </button>
            ) : (
              <div className="flex-1 text-[11px] text-slate-400">
                {r.isAvailable
                  ? 'Sudah tersedia di studio'
                  : r.colorExcluded
                  ? 'Tidak ikut dipinjam (batas warna)'
                  : canViewWarehouseStock
                  ? 'Stok gudang kosong'
                  : 'Menunggu tim Gudang'}
              </div>
            )}
            <button
              type="button"
              onClick={() => handleRemoveProductFromStudio(studioId, displayType, r.entry)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              title="Hapus dari daftar"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      );
    };

    return (
      <div
        key={sectionKey}
        className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
      >
        {/* Section Header (Anti-Collision Flexbox) */}
        <div className="px-3 sm:px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-slate-50/60 dark:bg-slate-900/40 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-[200px] flex-1">
            <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap">
              {typeLabel} {studioLabel}
            </h4>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${
                displayType === 'stock'
                  ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60'
                  : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
              }`}
            >
              {displayType === 'stock' ? 'Stock' : 'Gantung'}
            </span>
            <span className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {availableInSection}/{totalInSection} tersedia
            </span>
            {missingInSection > 0 && (
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60 tabular-nums whitespace-nowrap">
                {missingInSection} kurang
              </span>
            )}
            {excludedInSection > 0 && (
              <button
                type="button"
                onClick={() => setShowColorExcluded((v) => !v)}
                className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full border transition-colors cursor-pointer whitespace-nowrap ${
                  showColorExcluded
                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                }`}
                title="Tampilkan atau sembunyikan variasi warna di luar batas warna aktif"
              >
                {showColorExcluded
                  ? `Sembunyikan ${excludedInSection} diluar batas`
                  : `+${excludedInSection} warna lain disembunyikan`}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {matchableCodeCount > 0 && (
              <button
                type="button"
                onClick={() => handleReconcileSectionCodes(studioId, displayType)}
                className="h-8 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title="Ubah kode SKU induk di daftar ini menjadi nama resmi Master Produk"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Cocokkan {matchableCodeCount} Kode SKU</span>
              </button>
            )}
            {rawTotalInSection > 0 && (
              <button
                type="button"
                onClick={() => handleClearSection(studioId, displayType)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-200 hover:text-rose-700 dark:hover:text-rose-300 text-slate-600 dark:text-slate-300 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title={`Kosongkan ${typeLabel} ${studioLabel}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Kosongkan</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCsvTargetStudio(studioId);
                setCsvTargetDisplayType(displayType);
                setCsvModalOpen(true);
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Import CSV</span>
            </button>

            {canViewWarehouseStock && sectionReadyMissing.length > 0 && visibleSections.length > 1 && (
              <button
                type="button"
                onClick={() => handleBorrowBatchForSection({ studioId, displayType })}
                className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Pinjam ({sectionReadyMissing.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Contextual Batch Action Bar */}
        {selectedInSection.length > 0 && (
          <div className="px-3 sm:px-4 py-2 bg-indigo-50/80 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/60 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-800 dark:text-indigo-200">
              <span>{selectedInSection.length} produk dipilih</span>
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
              {canViewWarehouseStock && selectedReadyInSection.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleBorrowBatchForSection({ studioId, displayType })}
                  className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Ajukan Pinjam ({selectedReadyInSection.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeleteSelectedInSection(studioId, displayType)}
                className="h-8 px-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Terpilih ({selectedInSection.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {rows.length === 0 ? (
          <div className="py-8 px-4 text-center">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {totalInSection === 0
                ? `Belum ada produk di daftar ${typeLabel} ${studioLabel}`
                : 'Tidak ada produk yang cocok dengan filter saat ini'}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              {totalInSection === 0
                ? 'Tambahkan produk melalui kolom pencarian di atas atau klik Import CSV.'
                : 'Coba ubah filter status, kategori, atau kata kunci pencarian.'}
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
                        checked={allInSectionSelected}
                        onChange={() => toggleSelectAllInRows(rows)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        aria-label={`Pilih semua di ${typeLabel} ${studioLabel}`}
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
                  {(() => {
                    let runningIdx = 0;
                    return groupedRows.map((grp) => (
                      <React.Fragment key={grp.category || 'all'}>
                        {grp.category && (
                          <tr className="bg-slate-100/70 dark:bg-slate-800/60 border-y border-slate-200/70 dark:border-slate-700/70">
                            <td colSpan={colCount} className="px-4 py-2">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                                  <FolderTree className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                  <span>{grp.category}</span>
                                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    ({grp.items.length} produk)
                                  </span>
                                </span>
                                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                                  {grp.available} tersedia · {grp.missing} kurang
                                </span>
                              </div>
                            </td>
                          </tr>
                        )}
                        {grp.items.map((r) => {
                          const currentIdx = runningIdx++;
                          return renderDesktopRow(r, currentIdx);
                        })}
                      </React.Fragment>
                    ));
                  })()}
                </tbody>
              </table>
            </div>

            {/* MOBILE COMPACT LIST-TABLE (Zero Horizontal Scroll) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {groupedRows.map((grp) => (
                <React.Fragment key={grp.category || 'all'}>
                  {grp.category && (
                    <div className="px-3 py-2 bg-slate-100/80 dark:bg-slate-800/70 flex items-center justify-between text-[11px] font-bold text-slate-800 dark:text-slate-100">
                      <span>
                        {grp.category} ({grp.items.length})
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-semibold tabular-nums">
                        {grp.available} ada · {grp.missing} kurang
                      </span>
                    </div>
                  )}
                  {grp.items.map((r) => renderMobileRow(r))}
                </React.Fragment>
              ))}
            </div>
          </>
        ) : (
          /* CARD MODE (Single-Elevation Native App Cards) */
          <div className="p-2.5 sm:p-4 space-y-4">
            {groupedRows.map((grp) => (
              <div key={grp.category || 'all'} className="space-y-2.5">
                {grp.category && (
                  <div className="px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100">
                    <span className="flex items-center gap-1.5">
                      <FolderTree className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>{grp.category}</span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        ({grp.items.length})
                      </span>
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {grp.available} tersedia · {grp.missing} kurang
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                  {grp.items.map((r) => renderCard(r))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const activeSortLabel = SORT_OPTIONS.find((s) => s.id === sortBy)?.label || 'Urutkan';
  const showDisplayTypeControls = selectedStudio === 'ALL' || studioSupportsDisplayStock(selectedStudio);
  const addSupportsStock = studioSupportsDisplayStock(addStudioTarget);
  const csvSupportsStock = studioSupportsDisplayStock(csvTargetStudio);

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
              Daftar kebutuhan Display Gantung &amp; Display Stock per lokasi tanpa terikat size.
            </p>
          </div>

          {/* Right: Max 4 structured toolbar controls (NO shrink-0 on container) */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            {canViewWarehouseStock && totalVisibleWhReady > 0 ? (
              <button
                type="button"
                onClick={() => handleBorrowBatchForSection()}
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
                  const defaultStudio = selectedStudio === 'ALL' ? 'SHOPEE' : selectedStudio;
                  setCsvTargetStudio(defaultStudio);
                  setCsvTargetDisplayType(
                    studioSupportsDisplayStock(defaultStudio) && displayTypeFilter === 'stock' ? 'stock' : 'gantung'
                  );
                  setCsvModalOpen(true);
                }}
                className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import CSV</span>
              </button>
            )}

            {canChecklistSo && (
              <button
                type="button"
                onClick={() => {
                  setChecklistModalMode('checklist');
                  setChecklistModalOpen(true);
                }}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title="Cetak lembar ceklis, scan ceklis rak, atau Stock Opname LIVE"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Ceklis / SO</span>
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
                    const defaultStudio = selectedStudio === 'ALL' ? 'SHOPEE' : selectedStudio;
                    setCsvTargetStudio(defaultStudio);
                    setCsvTargetDisplayType(
                      studioSupportsDisplayStock(defaultStudio) && displayTypeFilter === 'stock' ? 'stock' : 'gantung'
                    );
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
                {canChecklistSo && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-700" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowUtilityMenu(false);
                        handleQuickPrintChecklist('display');
                      }}
                      className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Cetak Ceklis Display A4</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowUtilityMenu(false);
                        handleQuickPrintChecklist('takeout');
                      }}
                      className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>Cetak Daftar Takeout A4</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowUtilityMenu(false);
                        setChecklistModalMode('so');
                        setChecklistModalOpen(true);
                      }}
                      className="w-full px-3 py-2.5 sm:py-2 text-left rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Scan Stock Opname (SO) LIVE</span>
                    </button>
                  </>
                )}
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
                {grandTotals.rawTotal > 0 && (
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
          <div className="flex items-center gap-2 flex-1 min-w-[160px]">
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
            className="hidden sm:flex h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Daftar / Campaign Baru</span>
          </button>

          {/* Color Limit Selectors + Sub-View Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={activeColorLimits.gantung ?? ''}
              onChange={(e) => {
                const v = e.target.value ? Number(e.target.value) : null;
                void handleUpdateColorLimit('gantung', v);
              }}
              className="hidden sm:block h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer"
              title="Batasi jumlah warna per model untuk Display Gantung (otomatis pertahankan warna di studio + stok gudang terbanyak)"
              aria-label="Batas warna Display Gantung"
            >
              <option value="">Warna Gantung: Full</option>
              <option value="1">Warna Gantung: Maks. 1</option>
              <option value="2">Warna Gantung: Maks. 2</option>
              <option value="3">Warna Gantung: Maks. 3</option>
            </select>

            <select
              value={activeColorLimits.stock ?? ''}
              onChange={(e) => {
                const v = e.target.value ? Number(e.target.value) : null;
                void handleUpdateColorLimit('stock', v);
              }}
              className="hidden sm:block h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer"
              title="Batasi jumlah warna per model untuk Display Stock"
              aria-label="Batas warna Display Stock"
            >
              <option value="">Warna Stock: Full</option>
              <option value="1">Warna Stock: Maks. 1</option>
              <option value="2">Warna Stock: Maks. 2</option>
              <option value="3">Warna Stock: Maks. 3</option>
            </select>

            {/* Sub-View Switcher: Daftar Display vs Takeout */}
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setDisplaySubView('list')}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  displaySubView === 'list'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Daftar Display
              </button>
              <button
                type="button"
                onClick={() => setDisplaySubView('takeout')}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  displaySubView === 'takeout'
                    ? 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
                title="Produk stok di lokasi aktif yang tidak ada di Daftar Display"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>Takeout ({visibleTakeoutCount})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Studio Sub-Tabs + Desktop Display Type Sub-Filter */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-0.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap">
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

          {showDisplayTypeControls && (
            <div className="hidden sm:flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap">
              {(
                [
                  { id: 'all', label: 'Semua Tipe' },
                  { id: 'gantung', label: 'Display Gantung' },
                  { id: 'stock', label: 'Display Stock' },
                ] as Array<{ id: DisplayTypeFilter; label: string }>
              ).map((dt) => (
                <button
                  key={dt.id}
                  type="button"
                  onClick={() => setDisplayTypeFilter(dt.id)}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    displayTypeFilter === dt.id
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {dt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Quick Add Product + Search, Category Filter, Group Toggle & Sort */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {/* Row 1: Quick Add Product + Search */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
            <div className="lg:col-span-7 relative" ref={addContainerRef}>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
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

                {addSupportsStock && (
                  <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 h-10 shrink-0">
                    {LIVE_DISPLAY_TYPES.map((dt) => (
                      <button
                        key={dt.id}
                        type="button"
                        onClick={() => setAddDisplayTypeTarget(dt.id)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          addDisplayTypeTarget === dt.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {dt.shortLabel}
                      </button>
                    ))}
                  </div>
                )}

                <div className="relative flex-1 min-w-[200px]">
                  <Plus className="w-4 h-4 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={addInputText}
                    onChange={(e) => {
                      setAddInputText(e.target.value);
                      setAddDropdownOpen(true);
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text') || '';
                      if (!pasted || !/[\r\n\t]/.test(pasted)) return;
                      e.preventDefault();
                      setAddDropdownOpen(false);
                      setCsvTargetStudio(addStudioTarget);
                      setCsvTargetDisplayType(addSupportsStock ? addDisplayTypeTarget : 'gantung');
                      setCsvImportMode('merge');
                      setCsvRawText(pasted);
                      setCsvModalOpen(true);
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
                    placeholder={`Tambah ke ${DISPLAY_TYPE_LABEL_MAP[addSupportsStock ? addDisplayTypeTarget : 'gantung']} ${STUDIO_LABEL_MAP[addStudioTarget]} (tanpa size)...`}
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setAddDropdownOpen(false);
                    setCsvTargetStudio(addStudioTarget);
                    setCsvTargetDisplayType(addSupportsStock ? addDisplayTypeTarget : 'gantung');
                    setCsvImportMode('merge');
                    setCsvModalOpen(true);
                  }}
                  title="Tambah massal lewat copas daftar atau import CSV"
                  className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Copas / CSV</span>
                </button>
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
                      const effectiveType: LiveDisplayType = addSupportsStock ? addDisplayTypeTarget : 'gantung';
                      const alreadyAdded = neededTypeKeysByStudio[addStudioTarget].has(
                        `${effectiveType}::${opt.normalizedKey}`
                      );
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
                              {opt.categoryGroup} · {opt.variantCount} varian size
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

            {/* Search Input + Mobile Filter Sheet Trigger */}
            <div className="lg:col-span-5 flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari produk di daftar..."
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

              {(() => {
                const mobileFilterCount =
                  (showDisplayTypeControls && displayTypeFilter !== 'all' ? 1 : 0) +
                  (statusFilter !== 'all' ? 1 : 0) +
                  (categoryFilter !== 'ALL' ? 1 : 0) +
                  (groupByCategory ? 1 : 0) +
                  (sortBy !== 'added_desc' ? 1 : 0) +
                  (activeColorLimits.gantung !== null ? 1 : 0) +
                  (activeColorLimits.stock !== null ? 1 : 0);
                return (
                  <button
                    type="button"
                    onClick={() => setShowMobileFilterSheet(true)}
                    className={`sm:hidden h-10 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                      mobileFilterCount > 0
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                    aria-label="Buka filter dan pengaturan daftar"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Filter</span>
                    {mobileFilterCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold tabular-nums">
                        {mobileFilterCount}
                      </span>
                    )}
                  </button>
                );
              })()}
            </div>
          </div>

          {/* Mobile Active Filter Summary Bar (Compact 1-row indicator when filters are non-default) */}
          {(() => {
            const chips: string[] = [];
            if (showDisplayTypeControls && displayTypeFilter !== 'all') {
              chips.push(DISPLAY_TYPE_LABEL_MAP[displayTypeFilter]);
            }
            if (statusFilter !== 'all') {
              chips.push(
                statusFilter === 'missing'
                  ? 'Perlu Dilengkapi'
                  : statusFilter === 'available'
                    ? 'Sudah Tersedia'
                    : 'Siap di Gudang'
              );
            }
            if (categoryFilter !== 'ALL') chips.push(categoryFilter);
            if (groupByCategory) chips.push('Grup Kategori');
            if (sortBy !== 'added_desc') chips.push(activeSortLabel);
            if (chips.length === 0) return null;
            return (
              <div className="sm:hidden flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/60 text-[11px]">
                <span className="text-indigo-800 dark:text-indigo-200 font-semibold truncate">
                  Filter: {chips.join(' · ')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDisplayTypeFilter('all');
                    setStatusFilter('all');
                    setCategoryFilter('ALL');
                    setGroupByCategory(false);
                    setSortBy('added_desc');
                  }}
                  className="text-indigo-600 dark:text-indigo-300 font-bold shrink-0 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            );
          })()}

          {/* Row 2 (Desktop): Status Filter Pills + Category Filter + Group Toggle + Sort */}
          <div className="hidden sm:flex flex-wrap items-center justify-between gap-2">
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

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Category Filter Dropdown */}
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | LiveDisplayCategoryGroup)}
                className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer"
                aria-label="Filter kategori produk"
              >
                <option value="ALL">Semua Kategori</option>
                {LIVE_DISPLAY_CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat} ({categoryCounts[cat]})
                  </option>
                ))}
              </select>

              {/* Group By Category Toggle */}
              <button
                type="button"
                onClick={() => setGroupByCategory((v) => !v)}
                className={`h-9 px-2.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  groupByCategory
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                }`}
                title="Kelompokkan baris per kategori (Atasan, Bawahan, Dress, dll.)"
              >
                <FolderTree className="w-3.5 h-3.5 shrink-0" />
                <span>Grup Kategori</span>
              </button>

              {/* Sort Popover Trigger */}
              <button
                ref={sortTriggerRef}
                type="button"
                onClick={() => setShowSortMenu((v) => !v)}
                className={`h-9 px-2.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  sortBy !== 'added_desc'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                }`}
                title={`Urutan aktif: ${activeSortLabel}`}
              >
                <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                <span>{sortBy === 'added_desc' ? 'Urutkan' : activeSortLabel}</span>
              </button>

              <ResponsiveMenuPopover
                isOpen={showSortMenu}
                onClose={() => setShowSortMenu(false)}
                triggerRef={sortTriggerRef}
                title="Urutkan Daftar"
                subtitle="Pilih urutan tampilan produk"
                desktopWidth={260}
              >
                <div className="py-1 text-xs space-y-0.5">
                  {SORT_OPTIONS.filter((opt) => !opt.whOnly || canViewWarehouseStock).map((opt) => {
                    const active = sortBy === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSortBy(opt.id);
                          setShowSortMenu(false);
                        }}
                        className={`w-full px-3 py-2.5 sm:py-2 text-left rounded-lg flex items-center justify-between gap-2 cursor-pointer ${
                          active
                            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 font-bold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </ResponsiveMenuPopover>
            </div>
          </div>
        </div>
      </div>

      {/* Studio x Display Type Tables OR Takeout / Retur Gudang View */}
      {displaySubView === 'takeout' ? (
        <div className="space-y-3">
          <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200">
                Rekomendasi Takeout Display / Retur ke Gudang
              </h4>
              <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                Produk di bawah sedang memiliki stok fisik di lokasi LIVE/Studio, namun tidak tercantum di Display Gantung maupun Display Stock aktif.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyTakeoutList}
                className="h-9 px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin WA</span>
              </button>
              <button
                type="button"
                onClick={handleExportTakeoutCsv}
                className="h-9 px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              {canChecklistSo && (
                <button
                  type="button"
                  onClick={() => handleQuickPrintChecklist('takeout')}
                  className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Takeout A4</span>
                </button>
              )}
            </div>
          </div>

          {visibleStudios.map((studioId) => {
            const qLow = searchQuery.trim().toLowerCase();
            const studioHasDisplayList = (currentCampaign?.studios[studioId] || []).length > 0;
            const items = (takeoutByStudio[studioId] || []).filter((t) => {
              if (qLow && !t.productName.toLowerCase().includes(qLow)) return false;
              if (categoryFilter !== 'ALL' && t.categoryGroup !== categoryFilter) return false;
              return true;
            });
            const totalTakeoutPcs = items.reduce((s, t) => s + t.qty, 0);
            return (
              <div
                key={`takeout-${studioId}`}
                className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
              >
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-900/40">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      Takeout {STUDIO_LABEL_MAP[studioId]}
                    </h4>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 tabular-nums">
                      {items.length} produk{totalTakeoutPcs > 0 ? ` · ${totalTakeoutPcs} pcs` : ''}
                    </span>
                  </div>
                </div>
                {items.length === 0 ? (
                  <div className="py-6 px-4 text-center text-xs text-slate-500">
                    {studioHasDisplayList
                      ? `Tidak ada stok takeout yang perlu ditarik dari ${STUDIO_LABEL_MAP[studioId]}.`
                      : `Daftar Display ${STUDIO_LABEL_MAP[studioId]} belum diatur. Tambahkan daftar Display terlebih dahulu agar sistem bisa mendeteksi barang Takeout.`}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((t, idx) => (
                      <div key={`${studioId}-${t.normalizedKey}`} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {idx + 1}. {t.productName}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold text-slate-600 dark:text-slate-300">
                              {t.categoryGroup}
                            </span>
                            {t.sizes.length > 0 && (
                              <span className="font-mono">{formatSizeBreakdown(t.sizes)}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {t.qty} pcs
                          </span>
                          {t.neededByOtherStudios.length > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300">
                              <ArrowRightLeft className="w-3 h-3" />
                              Pindah ke {t.neededByOtherStudios.map((s) => STUDIO_LABEL_MAP[s]).join(', ')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300">
                              <RotateCcw className="w-3 h-3" />
                              Retur ke Gudang
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleSections.map(({ studioId, displayType, sectionKey }) =>
            renderSection(studioId, displayType, sectionKey)
          )}
        </div>
      )}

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
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Tambah Massal — Copas / Import CSV
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                aria-label="Tutup"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto min-h-0 flex-1">
              <div className={`grid grid-cols-1 ${csvSupportsStock ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3 items-end`}>
                <div>
                  <div className="h-5 mb-1 flex items-center">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase whitespace-nowrap">
                      Lokasi Tujuan
                    </label>
                  </div>
                  <select
                    value={csvTargetStudio}
                    onChange={(e) => setCsvTargetStudio(e.target.value as LiveDisplayStudio)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {LIVE_DISPLAY_STUDIOS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                {csvSupportsStock && (
                  <div>
                    <div className="h-5 mb-1 flex items-center">
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase whitespace-nowrap">
                        Jenis Display
                      </label>
                    </div>
                    <select
                      value={csvTargetDisplayType}
                      onChange={(e) => setCsvTargetDisplayType(e.target.value as LiveDisplayType)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      {LIVE_DISPLAY_TYPES.map((dt) => (
                        <option key={dt.id} value={dt.id}>
                          {dt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <div className="h-5 mb-1 flex items-center">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase whitespace-nowrap">
                      Cara Simpan
                    </label>
                  </div>
                  <select
                    value={csvImportMode}
                    onChange={(e) => setCsvImportMode(e.target.value as 'merge' | 'replace')}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    <option value="merge">Tambahkan ke daftar</option>
                    <option value="replace">Ganti seluruh daftar ini</option>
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
                  Isi Nama Produk, SKU, atau Kode Induk (1 per baris)
                </span>
              </div>

              <textarea
                rows={6}
                value={csvRawText}
                onChange={(e) => setCsvRawText(e.target.value)}
                placeholder={'Tempel daftar nama produk, SKU, atau kode induk (1 per baris)...\nContoh:\nCF26LTN58MR\nSC - Biondy Skirt Navy'}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-mono text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30"
              />

              {/* Live Preview */}
              {csvPreview && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      Hasil Baca Data: {csvPreview.items.length} produk siap disimpan
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {csvPreviewStats.matchedCount > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {csvPreviewStats.matchedCount} cocok Master
                        </span>
                      )}
                      {csvPreviewStats.unmatchedCount > 0 && (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          {csvPreviewStats.unmatchedCount} belum cocok
                        </span>
                      )}
                      {csvPreview.duplicateSkipped > 0 && (
                        <span className="text-slate-500">
                          {csvPreview.duplicateSkipped} duplikat dilewati
                        </span>
                      )}
                    </div>
                  </div>
                  {csvReplaceDiff && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold pt-0.5">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300">
                        +{csvReplaceDiff.addedNames.length} Baru
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300">
                        {csvReplaceDiff.keptCount} Tetap
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300">
                        -{csvReplaceDiff.removedNames.length} Keluar (Potensi Takeout)
                      </span>
                    </div>
                  )}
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

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/50 dark:bg-slate-900/30 shrink-0">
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
                Simpan ke {DISPLAY_TYPE_LABEL_MAP[csvSupportsStock ? csvTargetDisplayType : 'gantung']} {STUDIO_LABEL_MAP[csvTargetStudio]}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Slide-Up Bottom Sheet: Konsolidasi Filter, Batas Warna & Campaign */}
      {showMobileFilterSheet && (
        <div
          className="fixed inset-0 z-50 sm:hidden bg-slate-900/50 backdrop-blur-[2px] flex items-end justify-center"
          onClick={() => setShowMobileFilterSheet(false)}
        >
          <div
            className="w-full max-h-[85vh] bg-white dark:bg-[#0E1420] rounded-t-3xl border-t border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Filter &amp; Pengaturan Display
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih tampilan tipe display, status stok, kategori, urutan &amp; batas warna
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileFilterSheet(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
                aria-label="Tutup filter"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto text-xs">
              {showDisplayTypeControls && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Tipe Display
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'Semua' },
                        { id: 'gantung', label: 'Gantung' },
                        { id: 'stock', label: 'Stock' },
                      ] as Array<{ id: DisplayTypeFilter; label: string }>
                    ).map((dt) => (
                      <button
                        key={dt.id}
                        type="button"
                        onClick={() => setDisplayTypeFilter(dt.id)}
                        className={`h-10 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          displayTypeFilter === dt.id
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {dt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Status Ketersediaan
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'missing', label: 'Perlu Dilengkapi' },
                      { id: 'available', label: 'Sudah Tersedia' },
                      ...(canViewWarehouseStock ? [{ id: 'wh_ready', label: 'Siap di Gudang' }] : []),
                    ] as Array<{ id: StatusFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`h-10 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        statusFilter === f.id
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Kategori Produk
                  </label>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | LiveDisplayCategoryGroup)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    <option value="ALL">Semua Kategori</option>
                    {LIVE_DISPLAY_CATEGORY_ORDER.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat} ({categoryCounts[cat]})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Urutkan Daftar
                  </label>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as DisplaySortOption)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    {SORT_OPTIONS.filter((opt) => !opt.whOnly || canViewWarehouseStock).map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setGroupByCategory((v) => !v)}
                className={`w-full h-10 px-3 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer ${
                  groupByCategory
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                <span className="flex items-center gap-2">
                  <FolderTree className="w-4 h-4" />
                  <span>Kelompokkan per Kategori</span>
                </span>
                <span>{groupByCategory ? 'Aktif' : 'Nonaktif'}</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Warna Display Gantung
                  </label>
                  <select
                    value={activeColorLimits.gantung ?? ''}
                    onChange={(e) => {
                      const v = e.target.value ? Number(e.target.value) : null;
                      void handleUpdateColorLimit('gantung', v);
                    }}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    <option value="">Full Warna</option>
                    <option value="1">Maks. 1 Warna</option>
                    <option value="2">Maks. 2 Warna</option>
                    <option value="3">Maks. 3 Warna</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Warna Display Stock
                  </label>
                  <select
                    value={activeColorLimits.stock ?? ''}
                    onChange={(e) => {
                      const v = e.target.value ? Number(e.target.value) : null;
                      void handleUpdateColorLimit('stock', v);
                    }}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    <option value="">Full Warna</option>
                    <option value="1">Maks. 1 Warna</option>
                    <option value="2">Maks. 2 Warna</option>
                    <option value="3">Maks. 3 Warna</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowMobileFilterSheet(false);
                  handleOpenCreateCampaign();
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
              >
                <FolderPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Daftar / Campaign Baru</span>
              </button>
            </div>

            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDisplayTypeFilter('all');
                  setStatusFilter('all');
                  setCategoryFilter('ALL');
                  setGroupByCategory(false);
                  setSortBy('added_desc');
                }}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setShowMobileFilterSheet(false)}
                className="flex-1 h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                Terapkan Filter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checklist Print & Scan / Stock Opname Helper LIVE Modal */}
      {canChecklistSo && (
        <LiveDisplayChecklistSoModal
          isOpen={checklistModalOpen}
          onClose={() => setChecklistModalOpen(false)}
          initialStudio={selectedStudio === 'ALL' ? 'SHOPEE' : selectedStudio}
          initialMode={checklistModalMode}
          campaign={currentCampaign}
          channelStocks={channelStocks}
          productCatalog={mergedCatalog}
          takeoutByStudio={takeoutByStudio}
          productNameToCategoryMap={productNameToCategoryMap}
          channelStockByProductMap={channelStockByProductMap}
          session={session}
          onShowToast={onShowToast}
          onSoSubmitted={() => {
            onRefreshChannelStock().catch(() => {});
          }}
        />
      )}
    </div>
  );
});

LiveDisplayTab.displayName = 'LiveDisplayTab';
