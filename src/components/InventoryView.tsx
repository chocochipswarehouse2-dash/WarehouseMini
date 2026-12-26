import React, { useState, useMemo, useDeferredValue, useRef, useEffect, useCallback } from 'react';
import { getSavedModuleSubTab, saveModuleSubTab } from '../utils/workspaceState';
import { createPortal } from 'react-dom';
import {
  Search,
  RefreshCw,
  Download,
  MapPin,
  Printer,
  AlertCircle,
  AlertTriangle,
  X,
  Box,
  Boxes,
  LayoutGrid,
  ClipboardList,
  ScanBarcode,
  FileSpreadsheet,
  Columns2,
  Table2,
  LayoutList,
  ShoppingCart,
  ArrowRight,
  Maximize2,
  Sparkles,
  ArrowUpDown,
  RotateCcw,
  MoreHorizontal,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import {
  InventoryPickingCartDrawer,
  type InventoryCartItem,
  type InventoryOrderPickingDetails,
} from './inventory/InventoryPickingCartDrawer';
import { DistribusiPickingModal } from './PesananSaya/DistribusiPickingModal';
import type { PengecekanSJDraft } from '../types';
import type { ProductItem, UserSession } from '../types';
import type { ScannerLayoutMode } from './OperasiStokView';
import { hasPermission, isSuperadmin, isStoreAccountSession } from '../services/permissions';
import { InventoryLokasiExportModal } from './InventoryLokasiExportModal';
import { MobileExpandingTabs, type ExpandingTabItem } from './common/MobileExpandingTabs';
import { ResponsiveMenuPopover } from './common/ResponsiveMenuPopover';
import {
  buildCatalogBases,
  composeAreaRows,
  filterAreaRows,
  sortAreaRows,
  computeAreaStats,
  buildAreaInventoryCsv,
  buildLocationDetailCsv,
  composeRows,
  filterAreaRowsByQty,
  formatQtyFilterBadge,
  getSizeOrder,
  hasAnyActiveQtyFilter,
  isQtyFilterActive,
  ALL_AREAS,
  type InventoryQtyFilters,
  type InventorySortOption,
  type InventoryStockStatusFilter,
  type QtyColumnFilter,
} from './inventory/inventoryModel';
import {
  buildDynamicLocationBlockOptions,
  compileLocationFilter,
  buildSafeLocationFileSlug,
} from '../utils/locationFilterUtils';
import {
  DEFAULT_CUSTOM_AREAS,
  fetchRackCapacityConfig,
  loadLocalRackCapacityConfig,
  resolveBuildingShortLabelForLocation,
  type RackCapacityConfig,
} from '../services/rackCapacityService';
import {
  fetchActiveBinReservations,
  releaseBinReservationLock,
  releaseFullSjReservationLock,
  type BinReservationSummary,
} from '../services/stockReservationService';
import { isCorruptedColorCodeSize } from '../utils/sortUtils';
import {
  useInventoryStock,
  getStockBySku,
  flattenStock,
} from './inventory/useInventoryStock';
import { InventoryList } from './inventory/InventoryList';
import { InventoryDetailDrawer } from './inventory/InventoryDetailDrawer';
import { RackCapacityDashboard } from './inventory/RackCapacityDashboard';
import { StockTakeRecommendationModal } from './inventory/StockTakeRecommendationModal';
import { InventoryAnomalyModal } from './InventoryAnomalyModal';
import { Warehouse3DVisualTab } from './inventory/Warehouse3DVisualTab';
import { InventoryAreaLocationSetupTab } from './inventory/InventoryAreaLocationSetupTab';
import { MutasiLogView } from './MutasiLogView';

export type InventoryPageTab = 'capacity' | 'visual_3d' | 'inventory' | 'setup' | 'scanner' | 'logs';

export interface InventoryViewProps {
  session?: UserSession | null;
  currentLocations?: string[];
  productCatalog?: ProductItem[];
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  onRefreshCatalog?: (forceRefresh?: boolean) => Promise<void> | void;
  scannerComponent?: React.ReactNode | ((layoutMode: ScannerLayoutMode) => React.ReactNode);
  scannedCount?: number;
  onOpenImportModal?: () => void;
  onOpenScannerPopup?: () => void;
  initialTab?: InventoryPageTab;
}

const SORT_OPTIONS: Array<{ value: InventorySortOption; label: string; shortLabel: string }> = [
  { value: 'NAME_ASC', label: 'Nama Produk A–Z', shortLabel: 'Nama A–Z' },
  { value: 'NAME_DESC', label: 'Nama Produk Z–A', shortLabel: 'Nama Z–A' },
  { value: 'FISIK_DESC', label: 'Fisik Terbanyak', shortLabel: 'Fisik ↓' },
  { value: 'FISIK_ASC', label: 'Fisik Tersedikit', shortLabel: 'Fisik ↑' },
  { value: 'DP_DESC', label: 'DealPOS Terbanyak', shortLabel: 'DP ↓' },
  { value: 'DP_ASC', label: 'DealPOS Tersedikit', shortLabel: 'DP ↑' },
  { value: 'SKU_ASC', label: 'Kode SKU A–Z', shortLabel: 'SKU A–Z' },
  { value: 'SIZE_ASC', label: 'Size Kecil → Besar', shortLabel: 'Size ↑' },
  { value: 'AREA_ASC', label: 'Area A–Z', shortLabel: 'Area A–Z' },
  { value: 'LOC_ASC', label: 'Lokasi A–Z', shortLabel: 'Lokasi ↑' },
  { value: 'LOC_DESC', label: 'Lokasi Z–A', shortLabel: 'Lokasi ↓' },
  { value: 'GEDUNG_ASC', label: 'Gedung A–Z', shortLabel: 'Gedung ↑' },
  { value: 'GEDUNG_DESC', label: 'Gedung Z–A', shortLabel: 'Gedung ↓' },
  { value: 'DIPESAN_DESC', label: 'Dipesan Terbanyak', shortLabel: 'Dipesan ↓' },
  { value: 'TERSEDIA_DESC', label: 'Tersedia Terbanyak', shortLabel: 'Tersedia ↓' },
];

const STOCK_STATUS_OPTIONS: Array<{ value: InventoryStockStatusFilter; label: string; shortLabel: string }> = [
  { value: 'ADA_STOK', label: 'Ada Stok (Aktif)', shortLabel: 'Ada Stok' },
  { value: 'FISIK_ONLY', label: 'Fisik di Rak > 0', shortLabel: 'Fisik > 0' },
  { value: 'DP_ONLY', label: 'Ada di DP, Fisik 0', shortLabel: 'DP > 0, Fisik 0' },
  { value: 'STOK_MINUS', label: 'Stok Minus / Anomali', shortLabel: 'Stok Minus' },
  { value: 'TANPA_MASTER', label: 'Anomali Master (Tanpa Master)', shortLabel: 'Tanpa Master' },
  { value: 'ALL', label: 'Semua Master Produk', shortLabel: 'Semua Master' },
];

export const InventoryView: React.FC<InventoryViewProps> = React.memo(({
  session,
  currentLocations = [],
  productCatalog = [],
  onNotify,
  onRefreshCatalog,
  scannerComponent,
  scannedCount = 0,
  onOpenImportModal,
  onOpenScannerPopup,
  initialTab,
}) => {
  const userIsAdmin = isSuperadmin(session ?? null);
  const canViewInventory = userIsAdmin || hasPermission(session ?? null, 'menu_ops_inventory');
  const canUsePutaway =
    !isStoreAccountSession(session ?? null) &&
    (userIsAdmin ||
      hasPermission(session ?? null, 'menu_ops_putaway') ||
      hasPermission(session ?? null, 'menu_ops_picking'));
  const canViewCapacity = canViewInventory || canUsePutaway;
  const canUseScanner =
    userIsAdmin ||
    hasPermission(session ?? null, 'tab_ops_mutasi_scanner') ||
    hasPermission(session ?? null, 'menu_ops_mutasi') ||
    hasPermission(session ?? null, 'menu_ops_inventory');
  const canViewLogs =
    userIsAdmin ||
    hasPermission(session ?? null, 'tab_ops_mutasi_log') ||
    hasPermission(session ?? null, 'menu_ops_mutasi') ||
    hasPermission(session ?? null, 'menu_ops_inventory');
  const canManageAreaSetup =
    !isStoreAccountSession(session ?? null) &&
    (userIsAdmin ||
      hasPermission(session ?? null, 'action_edit_data') ||
      hasPermission(session ?? null, 'menu_ops_inventory'));

  // Konfigurasi dinamis Area, Prefix, Lokasi Spesifik & Komparasi DealPOS (Watermark-Gated ~150B)
  const [rackConfig, setRackConfig] = useState<RackCapacityConfig>(() => loadLocalRackCapacityConfig());
  const [binReservations, setBinReservations] = useState<BinReservationSummary | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    fetchRackCapacityConfig(false)
      .then((remote) => {
        if (alive) setRackConfig(remote);
      })
      .catch(() => {});

    const onConfigUpdated = (e: Event) => {
      const next = (e as CustomEvent<RackCapacityConfig>)?.detail;
      if (next) setRackConfig(next);
      else setRackConfig(loadLocalRackCapacityConfig());
    };
    window.addEventListener('wms_rack_capacity_config_updated', onConfigUpdated);
    return () => {
      alive = false;
      window.removeEventListener('wms_rack_capacity_config_updated', onConfigUpdated);
    };
  }, []);

  const dynamicAreaOptions = useMemo(() => {
    const areas =
      rackConfig.customAreas && rackConfig.customAreas.length > 0
        ? rackConfig.customAreas
        : DEFAULT_CUSTOM_AREAS;
    const out: Array<{ id: string; label: string; mobileLabel: string }> = [
      { id: 'ALL', label: 'Semua Area', mobileLabel: 'Semua' },
    ];
    const seen = new Set<string>(['ALL']);
    for (const a of areas) {
      const displayId = a.name === 'Kolian' ? 'Koli' : a.name;
      const key = displayId.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: displayId,
        label: a.shortLabel || displayId,
        mobileLabel: a.shortLabel || displayId,
      });
    }
    return out;
  }, [rackConfig.customAreas]);

  const dynamicBlockOptions = useMemo(
    () => buildDynamicLocationBlockOptions(rackConfig.zones || []),
    [rackConfig.zones]
  );

  // 0. Top-level Inventory Sub-Tab (4 Tabs: Dashboard Interaktif Kapasitas | Data Inventory Produk | Scanner Barcode | Log Produk)
  const [activeTab, setActiveTab] = useState<InventoryPageTab>(() => {
    if (initialTab) return initialTab;
    const allowed: InventoryPageTab[] = [];
    if (canViewCapacity) allowed.push('capacity');
    if (canViewInventory) allowed.push('inventory', 'visual_3d');
    if (canUseScanner) allowed.push('scanner');
    if (canViewLogs) allowed.push('logs');
    const saved = getSavedModuleSubTab('inventory', allowed, session?.username);
    if (saved) return saved;
    if (canViewCapacity) return 'capacity';
    if (!canViewInventory && canUseScanner) return 'scanner';
    if (!canViewInventory && canViewLogs) return 'logs';
    return 'capacity';
  });

  useEffect(() => {
    saveModuleSubTab('inventory', activeTab, session?.username);
  }, [activeTab, session?.username]);

  // Load ATP Bin Reservations (`Dipesan`) on Inventory tab active & debounced picking updates (SWR 30s)
  useEffect(() => {
    if (!canViewInventory || activeTab !== 'inventory') return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const loadRes = (force = false) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchActiveBinReservations(rackConfig.reservationTtlHours, { forceRefresh: force })
        .then((res) => {
          if (alive) setBinReservations(res);
        })
        .catch(() => {});
    };

    loadRes(false);

    const onPickingUpdated = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadRes(true);
      }, 1000);
    };

    window.addEventListener('wms_picking_list_updated', onPickingUpdated);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      window.removeEventListener('wms_picking_list_updated', onPickingUpdated);
    };
  }, [canViewInventory, activeTab, rackConfig.reservationTtlHours]);

  const handleReleaseReservationLock = useCallback(
    async (params: { noSj: string; sku: string; lokasi?: string }) => {
      const actor = session?.name || session?.username || 'Admin';
      const ok = await releaseBinReservationLock({ ...params, actor });
      if (ok) {
        onNotify?.(`Kunci Dipesan ${params.noSj} (${params.sku}) berhasil dilepas.`, 'success');
        const next = await fetchActiveBinReservations(rackConfig.reservationTtlHours, {
          forceRefresh: true,
        }).catch(() => undefined);
        if (next) setBinReservations(next);
      } else {
        onNotify?.('Gagal melepas kunci Dipesan. Coba muat ulang halaman.', 'error');
      }
      return ok;
    },
    [session?.name, session?.username, rackConfig.reservationTtlHours, onNotify]
  );

  const handleReleaseFullSjLock = useCallback(
    async (params: { noSj: string }) => {
      const cleanSj = String(params.noSj || '').trim().toUpperCase();
      if (!cleanSj) return false;
      const confirmed = window.confirm(
        `Lepas semua kunci Dipesan untuk 1 SJ penuh (${cleanSj})? Stok rak yang masih dipesan oleh SJ ini akan kembali tersedia untuk order lain.`
      );
      if (!confirmed) return false;
      const actor = session?.name || session?.username || 'Admin';
      const ok = await releaseFullSjReservationLock({ noSj: cleanSj, actor });
      if (ok) {
        onNotify?.(`Seluruh kunci Dipesan pada ${cleanSj} berhasil dilepas.`, 'success');
        const next = await fetchActiveBinReservations(rackConfig.reservationTtlHours, {
          forceRefresh: true,
        }).catch(() => undefined);
        if (next) setBinReservations(next);
      } else {
        onNotify?.(`Gagal melepas kunci SJ ${cleanSj}. Coba lagi.`, 'error');
      }
      return ok;
    },
    [session?.name, session?.username, rackConfig.reservationTtlHours, onNotify]
  );

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    const handleOpenInventoryTab = (e: Event) => {
      const targetTab = (e as CustomEvent)?.detail?.tab as InventoryPageTab | undefined;
      if (targetTab) {
        setActiveTab(targetTab);
      }
    };
    window.addEventListener('wms_open_inventory_tab', handleOpenInventoryTab);
    return () => window.removeEventListener('wms_open_inventory_tab', handleOpenInventoryTab);
  }, []);

  // Scanner Layout Mode ('split' | 'table' | 'compact')
  const [scannerLayoutMode, setScannerLayoutMode] = useState<ScannerLayoutMode>(() => {
    try {
      const saved = localStorage.getItem('wms_scanner_layout_mode') as ScannerLayoutMode | null;
      if (saved === 'split' || saved === 'table' || saved === 'compact') return saved;
    } catch {}
    return 'split';
  });

  useEffect(() => {
    try {
      localStorage.setItem('wms_scanner_layout_mode', scannerLayoutMode);
    } catch {}
  }, [scannerLayoutMode]);

  // 1. Stock store & realtime sync
  const { version: stockVersion, phase, error: stockError, isEmpty, lastSyncedAt, reload } = useInventoryStock();

  // 2. Search, filters, and sort states (120ms debounce prevents full 29k-row scans mid-keystroke)
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    if (searchQuery === '') {
      setDebouncedSearch('');
      return;
    }
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery), 120);
    return () => window.clearTimeout(t);
  }, [searchQuery]);
  const deferredSearch = useDeferredValue(debouncedSearch);

  const [selectedArea, setSelectedArea] = useState<string>('ALL');
  const [selectedBlocks, setSelectedBlocks] = useState<string[]>([]);
  const [locationExpr, setLocationExpr] = useState<string>('');
  const [debouncedLocationExpr, setDebouncedLocationExpr] = useState<string>('');
  useEffect(() => {
    if (locationExpr === '') {
      setDebouncedLocationExpr('');
      return;
    }
    const t = window.setTimeout(() => setDebouncedLocationExpr(locationExpr), 120);
    return () => window.clearTimeout(t);
  }, [locationExpr]);
  const deferredLocationExpr = useDeferredValue(debouncedLocationExpr);
  const [stockStatus, setStockStatus] = useState<InventoryStockStatusFilter>('ADA_STOK');
  const [selectedSize, setSelectedSize] = useState<string>('ALL');
  const [sortOption, setSortOption] = useState<InventorySortOption>('NAME_ASC');
  const [qtyFilters, setQtyFilters] = useState<InventoryQtyFilters>({});
  const handleChangeQtyFilter = useCallback(
    (col: keyof InventoryQtyFilters, next?: QtyColumnFilter) => {
      setQtyFilters((prev) => {
        const copy = { ...prev };
        if (!next || !isQtyFilterActive(next)) delete copy[col];
        else copy[col] = next;
        return copy;
      });
    },
    []
  );
  const resolveBuildingFn = useCallback(
    (lokasi: string, area: string) => resolveBuildingShortLabelForLocation(lokasi, area, rackConfig),
    [rackConfig]
  );
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const actionsMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const [isMobileLocSheetOpen, setIsMobileLocSheetOpen] = useState(false);
  const [visual3DInitialView, setVisual3DInitialView] = useState<'2d' | '3d'>('3d');
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!isDesktopViewport && activeTab === 'visual_3d') {
      setActiveTab(canViewCapacity ? 'capacity' : 'inventory');
    }
  }, [isDesktopViewport, activeTab, canViewCapacity]);

  const activeLocationMatcher = useMemo(
    () => compileLocationFilter(deferredLocationExpr, selectedBlocks, dynamicBlockOptions),
    [deferredLocationExpr, selectedBlocks, dynamicBlockOptions]
  );

  const handleToggleBlock = useCallback((blockId: string) => {
    setSelectedBlocks((prev) =>
      prev.includes(blockId) ? prev.filter((id) => id !== blockId) : [...prev, blockId]
    );
  }, []);

  const hasCustomFilters =
    searchQuery.trim() !== '' ||
    selectedArea !== 'ALL' ||
    selectedBlocks.length > 0 ||
    locationExpr.trim() !== '' ||
    stockStatus !== 'ADA_STOK' ||
    selectedSize !== 'ALL' ||
    sortOption !== 'NAME_ASC' ||
    hasAnyActiveQtyFilter(qtyFilters);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedArea('ALL');
    setSelectedBlocks([]);
    setLocationExpr('');
    setStockStatus('ADA_STOK');
    setSelectedSize('ALL');
    setSortOption('NAME_ASC');
    setQtyFilters({});
  }, []);

  // 3. Selected SKU for Detail Drawer
  const [selectedSku, setSelectedSku] = useState<string | null>(null);

  // 4. Modal Lokasi Export & Print PDF + Stock Take Recommendation
  const [isLokasiExportModalOpen, setIsLokasiExportModalOpen] = useState(false);
  const [selectedExportLocation, setSelectedExportLocation] = useState('CC001');
  const [selectedExportLocations, setSelectedExportLocations] = useState<string[] | undefined>(undefined);
  const [isStockTakeRecOpen, setIsStockTakeRecOpen] = useState(false);
  const [isAnomalyModalOpen, setIsAnomalyModalOpen] = useState(false);

  useEffect(() => {
    const handleOpenStockTakeRec = () => setIsStockTakeRecOpen(true);
    window.addEventListener('wms_open_stock_take_recommendations', handleOpenStockTakeRec);
    return () => window.removeEventListener('wms_open_stock_take_recommendations', handleOpenStockTakeRec);
  }, []);

  const matchedActiveLocationNamesRef = useRef<string[]>([]);

  const handleOpenLokasiExport = useCallback((locName?: string, multiLocations?: string[]) => {
    if (Array.isArray(multiLocations) && multiLocations.length > 0) {
      setSelectedExportLocations(multiLocations);
      setSelectedExportLocation(multiLocations[0]);
    } else if (locName) {
      setSelectedExportLocations(undefined);
      setSelectedExportLocation(locName);
    } else if (matchedActiveLocationNamesRef.current.length > 0) {
      setSelectedExportLocations(matchedActiveLocationNamesRef.current);
      setSelectedExportLocation(matchedActiveLocationNamesRef.current[0]);
    } else {
      setSelectedExportLocations(undefined);
    }
    setIsLokasiExportModalOpen(true);
  }, []);

  useEffect(() => {
    const consumePending = () => {
      const pending = (window as any).__wms_pending_lokasi_export;
      if (pending) {
        delete (window as any).__wms_pending_lokasi_export;
        handleOpenLokasiExport(typeof pending === 'string' ? pending : undefined);
      }
    };
    consumePending();
    const handleEvent = (e: Event) => {
      const loc = (e as CustomEvent<{ lokasi?: string }>)?.detail?.lokasi;
      handleOpenLokasiExport(loc);
    };
    window.addEventListener('wms_open_lokasi_export_modal', handleEvent);
    return () => window.removeEventListener('wms_open_lokasi_export_modal', handleEvent);
  }, [handleOpenLokasiExport]);

  // Auto-heal: verify if productCatalog has dealpos_channels, if not, trigger fresh sync from Supabase (at most once per mount)
  const hasAutoHealedDealposRef = useRef(false);
  useEffect(() => {
    if (hasAutoHealedDealposRef.current) return;
    if (productCatalog && productCatalog.length > 0 && onRefreshCatalog) {
      const hasDp = productCatalog.some((it) => it.dealpos_channels && Object.keys(it.dealpos_channels).length > 0);
      if (!hasDp) {
        hasAutoHealedDealposRef.current = true;
        onRefreshCatalog(true);
      }
    }
  }, [productCatalog, onRefreshCatalog]);

  // 5. Data composition (Memoized O(N) pipeline)
  // Step A: Catalog parsing (cached via WeakMap per item)
  const catalogBases = useMemo(() => {
    return buildCatalogBases(productCatalog);
  }, [productCatalog]);

  // Step B: Compose Product per Area Rows (dinamis sesuai Setup Area & Komparasi DealPOS)
  const allAreaRows = useMemo(() => {
    void stockVersion;
    const map = getStockBySku();
    return composeAreaRows(catalogBases, map, rackConfig.dealposComparisonGroups);
  }, [catalogBases, stockVersion, rackConfig]);

  // Available clean master sizes for quick size filtering
  const availableSizes = useMemo(() => {
    const sizeCounts = new Map<string, number>();
    for (let i = 0; i < allAreaRows.length; i++) {
      const r = allAreaRows[i];
      if (!r.isFirstOfSku) continue;
      const raw = String(r.size || '').trim().toUpperCase();
      if (!raw || raw === '-' || isCorruptedColorCodeSize(raw)) continue;
      sizeCounts.set(raw, (sizeCounts.get(raw) || 0) + 1);
    }
    return Array.from(sizeCounts.keys()).sort((a, b) => {
      const oa = getSizeOrder(a);
      const ob = getSizeOrder(b);
      if (oa !== ob) return oa - ob;
      return a.localeCompare(b);
    });
  }, [allAreaRows]);

  // Step C: Pre-sort ONCE per (allAreaRows, sortOption) so typing never re-sorts or re-clones ~29k rows!
  const presortedAreaRows = useMemo(() => {
    return sortAreaRows(allAreaRows, sortOption, {
      binReservations,
      resolveBuilding: resolveBuildingFn,
    });
  }, [allAreaRows, sortOption, binReservations, resolveBuildingFn]);

  // Step D: Single linear O(N) structured filter pass + optional Excel-style column qty filter
  const sortedAreaRows = useMemo(() => {
    const baseFiltered = filterAreaRows(presortedAreaRows, {
      query: deferredSearch,
      selectedArea,
      stockStatus,
      selectedSize,
      locationExpr: deferredLocationExpr,
      selectedBlocks,
      extraLocationBlocks: dynamicBlockOptions,
      skipRowSpanRecalc: true,
    });
    return filterAreaRowsByQty(baseFiltered, qtyFilters, binReservations);
  }, [presortedAreaRows, deferredSearch, selectedArea, stockStatus, selectedSize, deferredLocationExpr, selectedBlocks, dynamicBlockOptions, qtyFilters, binReservations]);
  const filteredAreaRows = sortedAreaRows;

  // Step E: KPI Stats (calculated strictly on filtered physical rows)
  const stats = useMemo(() => {
    return computeAreaStats(filteredAreaRows);
  }, [filteredAreaRows]);

  const missingMasterSkuCount = useMemo(() => {
    const seen = new Set<string>();
    for (let i = 0; i < allAreaRows.length; i++) {
      const r = allAreaRows[i];
      if ((r.isMissingMaster || r.isCorruptedSkuFlag) && r.qty !== 0) {
        seen.add(r.sku);
      }
    }
    return seen.size;
  }, [allAreaRows]);

  // Unique rack locations currently matching active location/block filter (for 1-click Lokasi & Print handoff)
  const matchedActiveLocationNames = useMemo(() => {
    if (!activeLocationMatcher.isActive) return [];
    const set = new Set<string>();
    for (let i = 0; i < filteredAreaRows.length; i++) {
      const locs = filteredAreaRows[i].locations;
      for (let j = 0; j < locs.length; j++) {
        const loc = String(locs[j].lokasi || '').trim().toUpperCase();
        if (loc && loc !== '-') set.add(loc);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [activeLocationMatcher.isActive, filteredAreaRows]);

  matchedActiveLocationNamesRef.current = matchedActiveLocationNames;

  // For Detail Drawer (only compute 28k SKU composition when a SKU drawer is actually opened)
  const allSkuRows = useMemo(() => {
    if (!selectedSku) return [];
    void stockVersion;
    const map = getStockBySku();
    return composeRows(catalogBases, map);
  }, [selectedSku, catalogBases, stockVersion]);

  const selectedRow = useMemo(() => {
    if (!selectedSku) return null;
    return allSkuRows.find((r) => r.sku === selectedSku) || null;
  }, [allSkuRows, selectedSku]);

  // 6. Manual Refresh handler
  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (onNotify) onNotify('Menyinkronkan inventori & katalog dari Supabase...', 'info');
      await Promise.all([
        reload(true),
        onRefreshCatalog ? onRefreshCatalog(true) : Promise.resolve(),
      ]);
      if (onNotify) onNotify('Data inventori berhasil diperbarui!', 'success');
    } catch (e: any) {
      if (onNotify) onNotify(e?.message || 'Gagal memperbarui inventori', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  // 7. CSV Export (Product per Area & Scoped Per-Rack Detail — 0 Byte Egress)
  const canExportData = hasPermission(session ?? null, 'action_export_data');
  const handleExportCsv = () => {
    if (!sortedAreaRows.length) {
      if (onNotify) onNotify('Tidak ada data yang bisa diekspor.', 'warning');
      return;
    }
    const csv = buildAreaInventoryCsv(sortedAreaRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const scopeSlug = activeLocationMatcher.isActive
      ? buildSafeLocationFileSlug(matchedActiveLocationNames, activeLocationMatcher.summaryLabel)
      : selectedArea.toLowerCase();
    link.download = `WMS_INVENTORY_${scopeSlug}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    if (onNotify) onNotify(`File CSV berhasil diunduh (${sortedAreaRows.length} baris)!`, 'success');
  };

  const handleExportLocationDetailCsv = () => {
    if (!sortedAreaRows.length) {
      if (onNotify) onNotify('Tidak ada data rincian lokasi yang bisa diekspor.', 'warning');
      return;
    }
    const csv = buildLocationDetailCsv(sortedAreaRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const scopeSlug = activeLocationMatcher.isActive
      ? buildSafeLocationFileSlug(matchedActiveLocationNames, activeLocationMatcher.summaryLabel)
      : selectedArea.toLowerCase();
    link.download = `WMS_STOK_PER_RAK_${scopeSlug}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    if (onNotify) {
      onNotify(
        `CSV rincian per rak berhasil diunduh (${matchedActiveLocationNames.length || stats.activeLocationsCount} rak)!`,
        'success'
      );
    }
  };

  // ==========================================
  // INVENTORY PICKING CART STATE & HANDLERS
  // ==========================================
  const [cartItems, setCartItems] = useState<InventoryCartItem[]>(() => {
    try {
      const saved = localStorage.getItem('wms_inventory_picking_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('wms_inventory_picking_cart', JSON.stringify(cartItems));
    } catch {}
  }, [cartItems]);

  // Sinkronisasi otomatis saat AI atau sesi lain mengupdate keranjang picking
  useEffect(() => {
    const handleCartSync = () => {
      try {
        const saved = localStorage.getItem('wms_inventory_picking_cart');
        if (saved) setCartItems(JSON.parse(saved));
        else setCartItems([]);
      } catch {}
    };

    window.addEventListener('wms_inventory_cart_updated', handleCartSync);
    window.addEventListener('storage', handleCartSync);

    // Cek jika ada sinyal buka keranjang dari Asisten AI
    if (typeof window !== 'undefined' && (window as any).__wms_open_inventory_cart) {
      delete (window as any).__wms_open_inventory_cart;
      setIsCartDrawerOpen(true);
    }

    return () => {
      window.removeEventListener('wms_inventory_cart_updated', handleCartSync);
      window.removeEventListener('storage', handleCartSync);
    };
  }, []);

  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [isPickingModalOpen, setIsPickingModalOpen] = useState(false);
  const [pickingModalDraft, setPickingModalDraft] = useState<PengecekanSJDraft | null>(null);

  const handleAddToCart = useCallback((item: Omit<InventoryCartItem, 'qty'>, addQty: number = 1) => {
    const avail = Number(item.available_stock) || 0;
    if (avail <= 0) {
      if (onNotify) {
        onNotify(`Stok fisik ${item.nama_produk || item.sku} kosong (0 pcs), tidak dapat ditambahkan ke keranjang picking!`, 'warning');
      }
      return;
    }

    const cleanLocations = Array.isArray(item.locations)
      ? item.locations.filter(l => l && l.lokasi && l.lokasi !== '-')
      : [];

    setCartItems(prev => {
      const existingIdx = prev.findIndex(it => it.sku.toUpperCase() === item.sku.toUpperCase());
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          qty: next[existingIdx].qty + addQty,
          available_stock: avail,
          locations: cleanLocations.length > 0 ? cleanLocations : next[existingIdx].locations,
        };
        return next;
      }
      return [...prev, {
        ...item,
        available_stock: avail,
        locations: cleanLocations,
        qty: Math.max(1, addQty)
      }];
    });
    if (onNotify) {
      onNotify(`Ditambahkan ke keranjang: ${item.nama_produk || item.sku} (+${addQty} pcs)`, 'success');
    }
  }, [onNotify]);

  const handleBulkAddToCart = useCallback((itemsToAdd: Array<{ item: Omit<InventoryCartItem, 'qty'>; qty: number }>) => {
    if (!itemsToAdd || itemsToAdd.length === 0) return;
    setCartItems(prev => {
      const map = new Map<string, InventoryCartItem>();
      for (const it of prev) {
        map.set(it.sku.toUpperCase(), { ...it });
      }
      let addedCount = 0;
      for (const entry of itemsToAdd) {
        const it = entry.item;
        const q = Math.max(1, Number(entry.qty) || 1);
        const avail = Number(it.available_stock) || 0;
        if (avail <= 0) continue;
        const key = it.sku.toUpperCase();
        const cleanLocations = Array.isArray(it.locations)
          ? it.locations.filter(l => l && l.lokasi && l.lokasi !== '-')
          : [];
        const existing = map.get(key);
        if (existing) {
          existing.qty += q;
          existing.available_stock = avail;
          if (cleanLocations.length > 0) existing.locations = cleanLocations;
        } else {
          map.set(key, {
            ...it,
            available_stock: avail,
            locations: cleanLocations,
            qty: q,
          });
        }
        addedCount++;
      }
      return Array.from(map.values());
    });
    if (onNotify) {
      onNotify(`Berhasil menambahkan ${itemsToAdd.length} SKU ke keranjang picking!`, 'success');
    }
  }, [onNotify]);

  const handleUpdateCartQty = useCallback((sku: string, newQty: number) => {
    setCartItems(prev => prev.map(it => it.sku === sku ? { ...it, qty: Math.max(1, newQty) } : it));
  }, []);

  const handleRemoveFromCart = useCallback((sku: string) => {
    setCartItems(prev => prev.filter(it => it.sku !== sku));
    if (onNotify) onNotify('Item dihapus dari keranjang picking', 'info');
  }, [onNotify]);

  const handleClearCart = useCallback(() => {
    setCartItems([]);
    if (onNotify) onNotify('Keranjang picking telah dikosongkan', 'info');
  }, [onNotify]);

  // Derived available rows for Quick Search in Cart (only built when cart drawer is open)
  // Menyertakan seluruh area (Warehouse, Blok F, Kolian, Aksesoris, Transit, Perbaikan, Anomali)
  // agar user dapat memfilter sumber picking per area tertentu di dalam Keranjang Order.
  const availableRowsForCart = useMemo(() => {
    if (!isCartDrawerOpen) return [];
    const map = new Map<string, {
      sku: string;
      produk: string;
      size: string;
      qty: number;
      locations: Array<{ lokasi: string; qty: number; area?: string }>;
    }>();

    for (const r of allAreaRows) {
      const normalizedRowArea = r.area === 'Koli' ? 'Kolian' : r.area;
      const taggedLocations = (r.locations || [])
        .filter((l) => l && l.lokasi && l.lokasi !== '-')
        .map((l) => ({
          lokasi: l.lokasi,
          qty: Number(l.qty) || 0,
          area: normalizedRowArea,
        }));

      const existing = map.get(r.sku);
      if (!existing) {
        map.set(r.sku, {
          sku: r.sku,
          produk: r.produk,
          size: r.size,
          qty: Number(r.qty) || 0,
          locations: taggedLocations,
        });
      } else {
        existing.qty += Number(r.qty) || 0;
        existing.locations.push(...taggedLocations);
      }
    }
    return Array.from(map.values());
  }, [isCartDrawerOpen, allAreaRows]);

  const handleProceedToPicking = useCallback((details: InventoryOrderPickingDetails) => {
    if (cartItems.length === 0) return;

    const rawSourceArea = String(details.source_area || 'ALL').trim();
    const activeSourceArea = rawSourceArea === 'ALL' ? 'ALL_NORMAL' : rawSourceArea;
    const sourceAreaLabelMap: Record<string, string> = {
      ALL_NORMAL: 'Semua Area (WH 1, WH 2 & Blok F)',
      ALL_INCLUDING_PERBAIKAN: 'Semua Area + Perbaikan',
      WH_1: 'Gedung WH 1 (Warehouse 1)',
      WH_2: 'Gedung WH 2 (Warehouse 2)',
      Warehouse: 'Rak WH 1 (A–E)',
      'Warehouse 2': 'Rak WH 2 (F–I)',
      OnProgress: 'OnProgress (Virtual)',
      STUDIO: 'Studio (Blok F)',
      SHOPEE: 'Shopee (Blok F)',
      TIKTOK: 'TikTok (Blok F)',
      IGLIVE: 'IG Live (Blok F)',
      'Blok F': 'Blok F',
      Perbaikan: 'Perbaikan',
      Kolian: 'Kolian',
      Aksesoris: 'Aksesoris',
      Transit: 'Transit',
      Anomali: 'Anomali',
    };
    const readableAreaLabel = sourceAreaLabelMap[activeSourceArea] || activeSourceArea;
    const isSpecificArea = activeSourceArea !== 'ALL_NORMAL';
    const areaNotePrefix = isSpecificArea ? `Area ${readableAreaLabel} · ` : '';

    const draft: PengecekanSJDraft = {
      id: `PICK_CART_${Date.now()}`,
      no_sj: details.no_dokumen,
      source: isSpecificArea ? `Gudang Pusat (${readableAreaLabel})` : 'Gudang Pusat',
      destination: details.destinasi || details.tujuan,
      tanggal_sj: new Date().toISOString().slice(0, 10),
      tipe_import: 'Pengiriman',
      items: cartItems.map(c => ({
        sku: c.sku,
        nama_produk: c.nama_produk,
        size: c.size,
        qty_sj: c.qty,
      })),
      scanQty: {},
      unexpected: {},
      catatan: `[Order Picking Inventory - ${areaNotePrefix}${details.tujuan}] ${details.catatan || ''}`.trim(),
      source_area: activeSourceArea,
      status: 'draft',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setPickingModalDraft(draft);
    setIsCartDrawerOpen(false);
    setIsPickingModalOpen(true);
  }, [cartItems]);

  const handlePickingSuccessSentToApp = useCallback((_draftId: string, invoicePicking?: string) => {
    setCartItems([]);
    setIsPickingModalOpen(false);
    setPickingModalDraft(null);
    if (onNotify) {
      onNotify(`Order picking ${invoicePicking ? `(${invoicePicking})` : ''} berhasil didaftarkan ke antrean Tugas Picking!`, 'success');
    }
  }, [onNotify]);

  // Stock list snapshot for Capacity Dashboard & Lokasi Export Modal
  const flatStockSnapshot = useMemo(() => {
    void stockVersion;
    return flattenStock();
  }, [stockVersion]);

  const exportStockSnapshot = useMemo(() => {
    if (!isLokasiExportModalOpen) return [];
    return flatStockSnapshot;
  }, [isLokasiExportModalOpen, flatStockSnapshot]);

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-clip px-1 sm:px-3 lg:px-4 py-2 sm:py-4 space-y-4 animate-in fade-in duration-150">
      {/* ========================================================
          0. NAVIGATION TABS (4 TABS):
          1. Dashboard Interaktif Kapasitas
          2. Data Inventory Produk
          3. Scanner Barcode
          4. Log Produk
          ======================================================== */}
      <div
        className={`bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl p-1.5 sm:p-2 flex flex-col ${
          activeTab === 'scanner' ? 'min-[1720px]:flex-row min-[1720px]:items-center' : '2xl:flex-row 2xl:items-center'
        } justify-between gap-2 shadow-xs`}
      >
        <div
          className={`w-full min-w-0 ${
            activeTab === 'scanner' ? 'min-[1720px]:w-auto' : '2xl:w-auto'
          }`}
        >
          {(() => {
            const inventoryTabItems: ExpandingTabItem<InventoryPageTab>[] = [];
            if (canViewCapacity) {
              inventoryTabItems.push({
                id: 'capacity',
                label: 'Dashboard Interaktif Kapasitas',
                shortLabel: 'Kapasitas',
                desktopLabel: 'Kapasitas Rak',
                xlLabel: 'Dashboard Interaktif Kapasitas',
                icon: LayoutGrid,
              });
            }
            if (canViewInventory) {
              if (isDesktopViewport) {
                inventoryTabItems.push({
                  id: 'visual_3d',
                  label: '3D Visual Kapasitas',
                  shortLabel: 'Denah 3D',
                  desktopLabel: '3D Visual',
                  xlLabel: '3D Visual Kapasitas',
                  icon: Box,
                  buttonId: 'tab-inventory-3d-visual',
                });
              }
              inventoryTabItems.push({
                id: 'inventory',
                label: 'Data Inventory Produk',
                shortLabel: 'Stok Produk',
                desktopLabel: 'Data Inventory',
                xlLabel: 'Data Inventory Produk',
                icon: Boxes,
              });
            }
            if (canManageAreaSetup) {
              inventoryTabItems.push({
                id: 'setup',
                label: 'Setup Area & Lokasi',
                shortLabel: 'Setup',
                desktopLabel: 'Setup Area',
                xlLabel: 'Setup Area & Lokasi',
                icon: SlidersHorizontal,
                buttonId: 'tab-inventory-setup',
              });
            }
            if (canUseScanner && scannerComponent) {
              inventoryTabItems.push({
                id: 'scanner',
                label: 'Scanner Barcode',
                shortLabel: 'Scanner',
                desktopLabel: 'Scanner Barcode',
                icon: ScanBarcode,
                badge: scannedCount > 0 ? scannedCount : null,
                buttonId: 'tab-inventory-scanner',
              });
            }
            if (canViewLogs) {
              inventoryTabItems.push({
                id: 'logs',
                label: 'Log Produk',
                shortLabel: 'Log',
                desktopLabel: 'Log Produk',
                icon: ClipboardList,
                buttonId: 'tab-inventory-logs',
              });
            }

            return (
              <MobileExpandingTabs
                ariaLabel="Tab Inventory"
                variant="pill"
                activeId={activeTab}
                onChange={(id) => setActiveTab(id)}
                items={inventoryTabItems}
              />
            );
          })()}
        </div>

        {/* Right Side: Scanner Layout Switcher + Import Button (when on Scanner tab) OR Inventory Summary */}
        {activeTab === 'scanner' ? (
          <div className="flex flex-wrap items-center justify-between min-[1720px]:justify-end gap-2 w-full min-[1720px]:w-auto min-[1720px]:ml-auto shrink-0 pt-2 border-t border-slate-100 dark:border-slate-800/80 min-[1720px]:pt-0 min-[1720px]:border-t-0">
            <span className="hidden sm:inline min-[1720px]:hidden text-[11px] font-semibold text-slate-400 dark:text-slate-500 pl-1">
              Tampilan &amp; Aksi Scanner
            </span>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 ml-auto">
              <div
                className="inline-flex items-center bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/80"
                title="Pilih tampilan halaman Scanner"
              >
                <button
                  type="button"
                  onClick={() => setScannerLayoutMode('split')}
                  className={`py-1 px-2.5 text-[11px] font-bold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                    scannerLayoutMode === 'split'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs border border-slate-200/80 dark:border-slate-700'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                  title="Tampilan Panel Rapi 2 Kolom (Input di Kiri, Antrean di Kanan)"
                >
                  <Columns2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Panel Rapi</span>
                </button>

                <button
                  type="button"
                  onClick={() => setScannerLayoutMode('table')}
                  className={`py-1 px-2.5 text-[11px] font-bold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                    scannerLayoutMode === 'table'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs border border-slate-200/80 dark:border-slate-700'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                  title="Tampilan Spreadsheet Tabel Lebar Penuh"
                >
                  <Table2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Tabel</span>
                </button>

                <button
                  type="button"
                  onClick={() => setScannerLayoutMode('compact')}
                  className={`py-1 px-2.5 text-[11px] font-bold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                    scannerLayoutMode === 'compact'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs border border-slate-200/80 dark:border-slate-700'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                  title="Tampilan Fokus 1 Kolom Ringkas"
                >
                  <LayoutList className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Ringkas</span>
                </button>
              </div>

              {onOpenImportModal && (
                <button
                  type="button"
                  onClick={onOpenImportModal}
                  className="py-1.5 px-3 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 rounded-lg transition-all cursor-pointer shadow-2xs shrink-0"
                  title="Impor Data Excel / CSV (IN / OUT / SO)"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="hidden sm:inline">Impor Excel</span>
                  <span className="sm:hidden">Impor</span>
                </button>
              )}

              {onOpenScannerPopup && (
                <button
                  type="button"
                  onClick={onOpenScannerPopup}
                  className="py-1.5 px-3 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center gap-1.5 rounded-lg transition-all cursor-pointer shadow-2xs shrink-0"
                  title="Buka di Popup Scanner Luas (Bisa Diminimize Sambil Buka Halaman Lain)"
                >
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Popup Luas</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="hidden 2xl:flex items-center gap-2 text-[11px] text-slate-400 px-2 font-mono tabular-nums shrink-0">
            <span>{stats.skuCount.toLocaleString('id-ID')} SKU</span>
            <span aria-hidden="true">·</span>
            <span>{stats.totalFisik.toLocaleString('id-ID')} pcs fisik</span>
            <span aria-hidden="true">·</span>
            <span>{stats.activeLocationsCount.toLocaleString('id-ID')} titik rak aktif</span>
          </div>
        )}
      </div>

      {activeTab === 'capacity' && canViewCapacity && (
        <RackCapacityDashboard
          stockRows={flatStockSnapshot}
          productCatalog={productCatalog}
          session={session}
          onNotify={onNotify}
          onOpenPrintModal={handleOpenLokasiExport}
          onOpenFloorplan2D={
            isDesktopViewport
              ? () => {
                  setVisual3DInitialView('2d');
                  setActiveTab('visual_3d');
                }
              : undefined
          }
          onRefreshStock={handleManualRefresh}
          onRelocationSuccess={() => reload(true)}
          isRefreshingStock={isRefreshing || phase === 'syncing'}
          lastSyncedAt={lastSyncedAt}
        />
      )}

      {activeTab === 'visual_3d' && isDesktopViewport && (
        <Warehouse3DVisualTab
          stockRows={flatStockSnapshot}
          productCatalog={productCatalog}
          session={session}
          onNotify={onNotify}
          onOpenPrintModal={handleOpenLokasiExport}
          onOpenSetupModal={(initialSetupTab) => {
            const toolName =
              initialSetupTab === 'BUILDINGS'
                ? 'setup_buildings'
                : initialSetupTab === 'ZONES'
                ? 'setup_zones'
                : 'setup';
            (window as any).__wms_pending_rack_tool = toolName;
            setActiveTab('capacity');
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('wms_rack_capacity_tool', {
                  detail: { tool: toolName },
                })
              );
            }, 60);
          }}
          onRefreshStock={handleManualRefresh}
          isRefreshingStock={isRefreshing || phase === 'syncing'}
          initialViewMode={visual3DInitialView}
        />
      )}

      {activeTab === 'setup' && canManageAreaSetup && (
        <InventoryAreaLocationSetupTab
          session={session}
          productCatalog={productCatalog}
          stockRows={flatStockSnapshot}
          onNotify={onNotify}
          onConfigSaved={(cfg) => setRackConfig(cfg)}
          onJumpToCapacity={canViewCapacity ? () => setActiveTab('capacity') : undefined}
        />
      )}

      {scannerComponent && (
        <div className={activeTab === 'scanner' ? 'block pb-20' : 'hidden'}>
          {typeof scannerComponent === 'function'
            ? scannerComponent(scannerLayoutMode)
            : scannerComponent}
        </div>
      )}

      {activeTab === 'logs' && (
        <MutasiLogView
          session={session}
          productCatalog={productCatalog}
          onNotify={onNotify}
          onRefreshCatalog={() => {
            reload(true);
            if (onRefreshCatalog) onRefreshCatalog(true);
          }}
        />
      )}

      {activeTab === 'inventory' && (
        <>
          {/* ========================================================
              1. OPTIMIZED COMPACT TOOLBAR (Mobile App-Like & Desktop Spreadsheet)
              Kartu Ringkasan KPI ditiadakan (tersedia di tab Kapasitas) agar
              tabel stok produk & kontrol filter/sort langsung tampil optimal.
              ======================================================== */}
          <div className="bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-2.5 sm:p-3 shadow-xs space-y-2">
            {/* ROW 1: Search + Responsive Filters + Compact Actions (Anti-Overflow flex-wrap + ResponsiveMenuPopover) */}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {/* Search Input */}
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="inputSearchInventory"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari produk, SKU, rak..."
                  className="w-full h-9 pl-9 pr-8 text-xs bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/60 focus:border-indigo-500 font-medium transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Bersihkan pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* DESKTOP INLINE SELECTORS (Status Stok, Size, Sort) */}
              <div className="hidden lg:flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Filter Status Stok"
                  value={stockStatus}
                  onChange={(e) => setStockStatus(e.target.value as InventoryStockStatusFilter)}
                  className={`h-9 px-2.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/50 ${
                    stockStatus !== 'ADA_STOK'
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {STOCK_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {availableSizes.length > 0 && (
                  <select
                    aria-label="Filter Size"
                    value={selectedSize}
                    onChange={(e) => setSelectedSize(e.target.value)}
                    className={`h-9 px-2.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/50 ${
                      selectedSize !== 'ALL'
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <option value="ALL">Semua Size</option>
                    {availableSizes.map((sz) => (
                      <option key={sz} value={sz}>
                        Size {sz}
                      </option>
                    ))}
                  </select>
                )}

                <div className="relative flex items-center">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <select
                    aria-label="Urutkan Stok Produk"
                    value={sortOption}
                    onChange={(e) => setSortOption(e.target.value as InventorySortOption)}
                    className={`h-9 pl-8 pr-2.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/50 ${
                      sortOption !== 'NAME_ASC'
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* UNIFIED COMPACT ACTIONS (Keranjang + Refresh + ResponsiveMenuPopover Lainnya) */}
              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                <button
                  type="button"
                  id="btn-inventory-picking-cart"
                  onClick={() => setIsCartDrawerOpen(true)}
                  aria-label="Keranjang Order Picking"
                  className={`relative h-9 px-2.5 sm:px-3 text-xs font-semibold rounded-xl border transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 ${
                    cartItems.length > 0
                      ? 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-600 ring-2 ring-indigo-500/20'
                      : 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                  title="Buka Keranjang Order Picking"
                >
                  <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Keranjang</span>
                  {cartItems.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black font-mono bg-white text-indigo-700">
                      {cartItems.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isRefreshing || phase === 'syncing'}
                  onClick={handleManualRefresh}
                  aria-label="Sinkronkan Data Inventori"
                  className="h-9 w-9 sm:w-auto sm:px-2.5 text-xs font-semibold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-2xs active:scale-95"
                  title="Sinkronkan data terbaru dari database"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isRefreshing || phase === 'syncing' ? 'animate-spin text-indigo-500' : ''}`} />
                  <span className="hidden 2xl:inline">
                    {isRefreshing || phase === 'syncing' ? 'Sync...' : 'Refresh'}
                  </span>
                </button>

                <button
                  ref={actionsMenuTriggerRef}
                  type="button"
                  onClick={() => setIsActionsMenuOpen((prev) => !prev)}
                  aria-label="Menu Aksi Inventori"
                  aria-expanded={isActionsMenuOpen}
                  className={`h-9 w-9 sm:w-auto sm:px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs active:scale-95 ${
                    isActionsMenuOpen
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                  title="Aksi Inventori (Lokasi & Print, Rekomendasi SO, Ekspor CSV)"
                >
                  <MoreHorizontal className="w-4 h-4 shrink-0" />
                  <span className="hidden xl:inline">Lainnya</span>
                </button>

                <ResponsiveMenuPopover
                  isOpen={isActionsMenuOpen}
                  onClose={() => setIsActionsMenuOpen(false)}
                  triggerRef={actionsMenuTriggerRef}
                  title="Aksi Inventori"
                  subtitle="Cetak lokasi, rekomendasi SO, & ekspor data"
                  desktopWidth={256}
                  desktopAlign="right"
                >
                  <div className="py-1 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsActionsMenuOpen(false);
                        handleOpenLokasiExport();
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Printer className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <div>Lokasi &amp; Print</div>
                        <div className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                          Ekspor &amp; cetak PDF per lokasi rak
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsActionsMenuOpen(false);
                        setIsStockTakeRecOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <div className="min-w-0">
                        <div>Rekomendasi SO</div>
                        <div className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                          Prioritas stock opname ulang rak
                        </div>
                      </div>
                    </button>

                    {canManageAreaSetup && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsActionsMenuOpen(false);
                          setActiveTab('setup');
                        }}
                        className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <div className="min-w-0">
                          <div>Setup Area, Lokasi &amp; DealPOS</div>
                          <div className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                            Atur area kustom, prefix &amp; komparasi stok
                          </div>
                        </div>
                      </button>
                    )}

                    {canExportData && (
                      <>
                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsMenuOpen(false);
                            handleExportCsv();
                          }}
                          className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <div>Unduh CSV Ringkasan</div>
                            <div className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                              Rekap inventori per area &amp; SKU
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsMenuOpen(false);
                            handleExportLocationDetailCsv();
                          }}
                          className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <FileSpreadsheet className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <div className="min-w-0">
                            <div>Unduh CSV Per Rak</div>
                            <div className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                              Detail stok per titik lokasi rak
                            </div>
                          </div>
                        </button>
                      </>
                    )}
                  </div>
                </ResponsiveMenuPopover>
              </div>
            </div>

            {/* ROW 2: Horizontal Area Filter Pills + Desktop Reset & Count */}
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap flex-1 min-w-0">
                {dynamicAreaOptions.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedArea(a.id)}
                    className={`px-2.5 py-1 text-[11.5px] sm:text-xs rounded-lg font-bold transition-all cursor-pointer shrink-0 active:scale-95 ${
                      selectedArea === a.id
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                        : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#0E1420] dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="sm:hidden">{a.mobileLabel}</span>
                    <span className="hidden sm:inline">{a.label}</span>
                  </button>
                ))}
              </div>

              {/* Desktop inline reset & filtered count */}
              <div className="hidden lg:flex items-center gap-2 shrink-0">
                {hasCustomFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <strong className="text-slate-800 dark:text-slate-200">
                    {stats.skuCount.toLocaleString('id-ID')}
                  </strong>{' '}
                  SKU ·{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {sortedAreaRows.length.toLocaleString('id-ID')}
                  </strong>{' '}
                  baris
                </span>
              </div>
            </div>

            {/* ROW 2.5 (DESKTOP ONLY >= lg): Smart Location Range & Multi-Block Filter + Scoped Per-Rack Export */}
            <div className="hidden lg:flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <div className="relative w-52 xl:w-64 shrink-0">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={locationExpr}
                    onChange={(e) => setLocationExpr(e.target.value.toUpperCase())}
                    placeholder="Lokasi: A001-005, B, C"
                    title="Filter rentang atau blok spesifik (mis. A001-005, C, B & C) tanpa tarik ulang server"
                    className={`w-full h-8 pl-8 pr-7 text-[11.5px] font-mono font-bold rounded-lg border transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/50 ${
                      locationExpr.trim()
                        ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200'
                        : 'bg-slate-50 dark:bg-[#0E1420] border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 placeholder:font-sans placeholder:font-medium'
                    }`}
                  />
                  {locationExpr && (
                    <button
                      type="button"
                      onClick={() => setLocationExpr('')}
                      aria-label="Bersihkan filter lokasi"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Multi-select Block Quick Chips (Standar + Prefix Kustom) */}
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap min-w-0">
                  {dynamicBlockOptions.map((blk) => {
                    const isAct = selectedBlocks.includes(blk.id);
                    return (
                      <button
                        key={blk.id}
                        type="button"
                        onClick={() => handleToggleBlock(blk.id)}
                        title={`${blk.label} (${blk.description}) — klik untuk pilih/gabung beberapa blok`}
                        className={`h-7 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer shrink-0 border ${
                          isAct
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white shadow-2xs'
                            : 'bg-white dark:bg-[#0E1420] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {blk.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scoped Location Export & Summary */}
              {activeLocationMatcher.isActive && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[11px] font-mono font-bold text-indigo-700 dark:text-indigo-300">
                    {matchedActiveLocationNames.length} rak · {stats.totalFisik.toLocaleString('id-ID')} pcs
                  </span>
                  {canExportData && (
                    <button
                      type="button"
                      onClick={handleExportLocationDetailCsv}
                      className="h-7 px-2.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1 cursor-pointer shadow-2xs"
                      title="Ekspor rincian 1 baris per (Lokasi Rak + SKU) sesuai filter lokasi aktif"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>CSV Per Rak</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* ROW 3 (MOBILE ONLY < lg): Horizontal Swipeable Lokasi + Sort + Status Stok + Size + Reset Chips */}
            <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap pt-1.5 pr-1 border-t border-slate-100 dark:border-slate-800/80">
              <button
                type="button"
                onClick={() => setIsMobileLocSheetOpen(true)}
                className={`h-8 px-2.5 text-[11px] font-bold rounded-lg border inline-flex items-center gap-1 shrink-0 active:scale-95 cursor-pointer ${
                  activeLocationMatcher.isActive
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-slate-50 dark:bg-[#0E1420] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3 shrink-0" />
                <span>
                  {activeLocationMatcher.isActive
                    ? `Rak: ${activeLocationMatcher.summaryLabel}`
                    : 'Lokasi'}
                </span>
              </button>

              <div className="relative inline-flex items-center shrink-0">
                <ArrowUpDown className="w-3 h-3 text-slate-500 dark:text-slate-400 absolute left-2 pointer-events-none" />
                <select
                  aria-label="Urutkan"
                  value={sortOption}
                  onChange={(e) => setSortOption(e.target.value as InventorySortOption)}
                  className={`h-8 pl-6 pr-2 text-[11px] font-bold rounded-lg border appearance-none cursor-pointer focus:outline-none ${
                    sortOption !== 'NAME_ASC'
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                      : 'bg-slate-50 dark:bg-[#0E1420] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <select
                aria-label="Status Stok"
                value={stockStatus}
                onChange={(e) => setStockStatus(e.target.value as InventoryStockStatusFilter)}
                className={`h-8 px-2 text-[11px] font-bold rounded-lg border shrink-0 cursor-pointer focus:outline-none ${
                  stockStatus !== 'ADA_STOK'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                    : 'bg-slate-50 dark:bg-[#0E1420] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {STOCK_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.shortLabel}
                  </option>
                ))}
              </select>

              {availableSizes.length > 0 && (
                <select
                  aria-label="Filter Size"
                  value={selectedSize}
                  onChange={(e) => setSelectedSize(e.target.value)}
                  className={`h-8 px-2 text-[11px] font-bold rounded-lg border shrink-0 cursor-pointer focus:outline-none ${
                    selectedSize !== 'ALL'
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                      : 'bg-slate-50 dark:bg-[#0E1420] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <option value="ALL">Size</option>
                  {availableSizes.map((sz) => (
                    <option key={sz} value={sz}>
                      Size: {sz}
                    </option>
                  ))}
                </select>
              )}

              {hasCustomFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="h-8 px-2.5 rounded-lg text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 inline-flex items-center gap-1 shrink-0 active:scale-95 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {/* ========================================================
              2. WARNING / ERROR BANNER
              ======================================================== */}
          {stockError && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
                <p className="font-medium">{stockError}</p>
              </div>
              <button
                type="button"
                onClick={handleManualRefresh}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-extrabold rounded-xl transition-all text-xs cursor-pointer shrink-0"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {isEmpty && phase === 'ready' && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
                <div>
                  <p className="font-bold">Stok Fisik Kosong / Belum Termuat</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Katalog master siap, namun belum ada baris stok fisik rak gudang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleManualRefresh}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-black font-extrabold rounded-xl transition-all text-xs cursor-pointer shrink-0"
              >
                Muat Sekarang
              </button>
            </div>
          )}

          {(missingMasterSkuCount > 0 || hasAnyActiveQtyFilter(qtyFilters)) && (
            <div className="flex flex-wrap items-center gap-1.5 px-1">
              {missingMasterSkuCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIsAnomalyModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer"
                  title="Lihat & audit SKU yang tidak terdaftar di Master Produk"
                >
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>Anomali Master ({missingMasterSkuCount})</span>
                </button>
              )}
              {hasAnyActiveQtyFilter(qtyFilters) && (
                <>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Filter Qty Aktif:
                  </span>
                  {(
                    [
                      { col: 'dp', label: 'DP' },
                      { col: 'fisik', label: 'Fisik' },
                      { col: 'dipesan', label: 'Dipesan' },
                      { col: 'tersedia', label: 'Tersedia' },
                    ] as const
                  ).map(({ col, label }) => {
                    const f = qtyFilters[col];
                    if (!isQtyFilterActive(f)) return null;
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => handleChangeQtyFilter(col, undefined)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-mono font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
                      >
                        <span>{formatQtyFilterBadge(label, f)}</span>
                        <X className="w-3 h-3" />
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setQtyFilters({})}
                    className="text-[11px] font-bold text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 ml-1 cursor-pointer"
                  >
                    Reset Filter Qty
                  </button>
                </>
              )}
            </div>
          )}

          {/* ========================================================
              3. VIRTUALIZED INVENTORY LIST
              ======================================================== */}
          {phase === 'loading' && isEmpty ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl">
              <RefreshCw className="w-8 h-8 text-indigo-500 animate-spin" />
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                Memuat data inventori dari Supabase &amp; IndexedDB...
              </span>
            </div>
          ) : sortedAreaRows.length === 0 ? (
            <div className="py-14 px-4 text-center space-y-2.5 bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl">
              <Boxes className="w-11 h-11 text-slate-300 dark:text-slate-700 mx-auto" />
              <div className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Tidak Ada Produk yang Sesuai Filter
              </div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Coba ubah kata kunci pencarian, status stok, size, atau filter area yang aktif.
              </p>
              {hasCustomFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Semua Filter</span>
                </button>
              )}
            </div>
          ) : (
            <InventoryList
              rows={sortedAreaRows}
              sort={sortOption}
              onSort={setSortOption}
              onOpen={setSelectedSku}
              onLoc={handleOpenLokasiExport}
              onAddToCart={handleAddToCart}
              onNotify={onNotify}
              binReservations={binReservations}
              canReleaseReservation={canManageAreaSetup}
              onReleaseReservationLock={handleReleaseReservationLock}
              onReleaseFullSjLock={handleReleaseFullSjLock}
              qtyFilters={qtyFilters}
              onChangeQtyFilter={handleChangeQtyFilter}
              resolveBuilding={resolveBuildingFn}
              resetKey={`${selectedArea}_${deferredSearch}_${deferredLocationExpr}_${selectedBlocks.join(',')}_${stockStatus}_${selectedSize}_${sortOption}_${JSON.stringify(qtyFilters)}`}
            />
          )}

          {/* Subtle Desktop Micro-Caption (Mobile uses InventoryList header bar) */}
          <div className="hidden md:flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span>
              Menampilkan{' '}
              <strong className="text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                {stats.skuCount.toLocaleString('id-ID')}
              </strong>{' '}
              SKU (
              <strong className="text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                {sortedAreaRows.length.toLocaleString('id-ID')}
              </strong>{' '}
              baris area) · Klik nama produk untuk detail &amp; riwayat mutasi.
            </span>
            <span className="text-[10.5px] text-slate-500 dark:text-slate-400 font-semibold">
              Side-by-Side DP &amp; Fisik
            </span>
          </div>
        </>
      )}

      {/* ========================================================
          5. DETAIL DRAWER (Per-SKU Audit & Mutasi History)
          ======================================================== */}
      <InventoryDetailDrawer
        row={selectedRow}
        areas={[...ALL_AREAS]}
        onClose={() => setSelectedSku(null)}
        onLoc={(loc) => {
          setSelectedSku(null);
          handleOpenLokasiExport(loc);
        }}
        onReloadStock={handleManualRefresh}
        onAddToCart={handleAddToCart}
      />

      {/* ========================================================
          6. MODAL EKSPOR & PRINT LOKASI
          ======================================================== */}
      {isLokasiExportModalOpen && (
        <InventoryLokasiExportModal
          isOpen={isLokasiExportModalOpen}
          onClose={() => {
            setIsLokasiExportModalOpen(false);
            setSelectedExportLocations(undefined);
          }}
          initialLocation={selectedExportLocation}
          initialLocations={selectedExportLocations}
          stockList={exportStockSnapshot}
          productCatalog={productCatalog}
          currentLocations={currentLocations}
          session={session}
          onNotify={onNotify}
        />
      )}

      {/* ========================================================
          6B. MOBILE SLIDE-UP BOTTOM SHEET: FILTER LOKASI & BLOK RAK
          ======================================================== */}
      {isMobileLocSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[130] lg:hidden flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] animate-in fade-in duration-150">
            <div
              className="flex-1"
              onClick={() => setIsMobileLocSheetOpen(false)}
              aria-hidden="true"
            />
            <div className="bg-white dark:bg-[#131d31] rounded-t-3xl border-t border-slate-200 dark:border-slate-800 shadow-2xl max-h-[86vh] flex flex-col animate-in slide-in-from-bottom-6 duration-200 pb-[env(safe-area-inset-bottom)]">
              <div className="pt-3 pb-2 flex justify-center">
                <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
              </div>

              <div className="px-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Filter Lokasi &amp; Blok Rak</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pilih 1 atau gabungkan beberapa blok/rentang rak sekaligus
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileLocSheetOpen(false)}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 cursor-pointer"
                  aria-label="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 overflow-y-auto space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
                    Ketik Rentang atau Kode Rak
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={locationExpr}
                      onChange={(e) => setLocationExpr(e.target.value.toUpperCase())}
                      placeholder="Contoh: A001-005 atau B, C"
                      className="w-full h-11 pl-9 pr-9 text-xs font-mono font-bold rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    {locationExpr && (
                      <button
                        type="button"
                        onClick={() => setLocationExpr('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Pilih Blok Cepat (Bisa Pilih Lebih dari Satu)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {dynamicBlockOptions.map((blk) => {
                      const isAct = selectedBlocks.includes(blk.id);
                      return (
                        <button
                          key={blk.id}
                          type="button"
                          onClick={() => handleToggleBlock(blk.id)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-all active:scale-95 cursor-pointer ${
                            isAct
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 dark:bg-[#0E1420] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold truncate">{blk.label}</div>
                            <div
                              className={`text-[10px] truncate ${
                                isAct ? 'text-indigo-100' : 'text-slate-400'
                              }`}
                            >
                              {blk.description}
                            </div>
                          </div>
                          {isAct && <Check className="w-4 h-4 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">
                    Hasil filter saat ini
                  </span>
                  <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                    {stats.skuCount.toLocaleString('id-ID')} SKU ·{' '}
                    {stats.totalFisik.toLocaleString('id-ID')} pcs
                  </span>
                </div>
              </div>

              <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-[#131d31]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBlocks([]);
                    setLocationExpr('');
                  }}
                  className="h-11 px-4 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Reset
                </button>
                {canExportData && activeLocationMatcher.isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileLocSheetOpen(false);
                      handleExportLocationDetailCsv();
                    }}
                    className="h-11 px-3 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>CSV Rak</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsMobileLocSheetOpen(false)}
                  className="flex-1 h-11 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm cursor-pointer"
                >
                  Terapkan Filter
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ========================================================
          7. FLOATING ACTION BUTTON (FAB) ORDER PICKING
          ======================================================== */}
      {cartItems.length > 0 && (
        <div className="fixed bottom-[144px] right-3 sm:right-5 lg:bottom-5 lg:left-1/2 lg:-translate-x-1/2 lg:right-auto z-40 animate-in slide-in-from-bottom-4 duration-200 print:hidden">
          <button
            type="button"
            onClick={() => setIsCartDrawerOpen(true)}
            className="px-4 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl hover:shadow-2xl flex items-center gap-2.5 text-xs font-black transition-all cursor-pointer ring-4 ring-indigo-500/20 active:scale-95"
          >
            <div className="relative">
              <ShoppingCart className="w-4 h-4" />
              <span className="absolute -top-2 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center shadow-xs">
                {cartItems.length}
              </span>
            </div>
            <span>Order Picking ({cartItems.reduce((s, it) => s + (Number(it.qty) || 0), 0)} pcs)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ========================================================
          8. INVENTORY PICKING CART DRAWER
          ======================================================== */}
      <InventoryPickingCartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        cartItems={cartItems}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveFromCart}
        onClearCart={handleClearCart}
        onAddToCart={handleAddToCart}
        onBulkAddToCart={handleBulkAddToCart}
        onNotify={onNotify}
        productCatalog={productCatalog}
        availableRows={availableRowsForCart}
        initialSourceArea={selectedArea === 'Koli' ? 'Kolian' : selectedArea}
        onProceedToPicking={handleProceedToPicking}
      />

      {/* ========================================================
          9. DISTRIBUSI PICKING MODAL (WA / TUGAS APP / CETAK A4)
          ======================================================== */}
      {isPickingModalOpen && (
        <DistribusiPickingModal
          isOpen={isPickingModalOpen}
          onClose={() => setIsPickingModalOpen(false)}
          draft={pickingModalDraft}
          productCatalog={productCatalog}
          session={session}
          onNotify={onNotify || (() => {})}
          onSuccessSentToApp={handlePickingSuccessSentToApp}
        />
      )}

      {/* ========================================================
          10. REKOMENDASI STOCK TAKE ULANG & RESET SCAN DATA MODAL
          ======================================================== */}
      <StockTakeRecommendationModal
        isOpen={isStockTakeRecOpen}
        onClose={() => setIsStockTakeRecOpen(false)}
        productCatalog={productCatalog}
        stockRows={flatStockSnapshot}
        session={session}
        onNotify={onNotify}
        onOpenScanner={() => setActiveTab('scanner')}
      />

      {isAnomalyModalOpen && (
        <InventoryAnomalyModal
          isOpen={isAnomalyModalOpen}
          onClose={() => setIsAnomalyModalOpen(false)}
          productCatalog={productCatalog}
          stockList={flatStockSnapshot}
          userSession={session}
          onDataFixed={handleManualRefresh}
        />
      )}
    </div>
  );
});

export default InventoryView;
