import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Store,
  ArrowRightLeft,
  PackagePlus,
  SendToBack,
  LayoutGrid,
  ShoppingBag,
  BarChart3,
  Settings2,
  Upload,
  RefreshCw,
  Download,
  Search,
  Copy,
  Database,
  Loader2,
  AlertTriangle,
  Table2,
  CheckCircle2,
  Eye,
  EyeOff,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Truck,
} from 'lucide-react';
import { MonthlyTrendChart, TopOutletsBarCard } from './MonthlyTrendChart';
import { DistributionAnalyticsTab } from './DistributionAnalyticsTab';
import { DispatchedInventoryTab } from './DispatchedInventoryTab';
import { GlobalStockOverviewTab } from './GlobalStockOverviewTab';
import { UserSession } from '../../types';
import { getUserPersonName } from '../../utils/userResolver';
import { isSuperadmin } from '../../services/permissions';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import { partialSearchMatch } from '../../utils/sortUtils';
import {
  AnalyticsStoreConfigEntry,
  BalancingCoreSnapshot,
  BalancingHeavySnapshot,
  BalancingRecommendation,
  COLOR_KEYS,
  DEALPOS_WH1_ONLINE,
  DEALPOS_WH2_BUFFER,
  DEFAULT_ANALYTICS_STORE_CONFIG,
  DEFAULT_PAPERBAG_LEAD_TIMES,
  KNOWN_CLUSTERS,
  MACRO_CATS,
  RETAIL_OUTLETS,
  exportPaperbagAllocationCsv,
  exportRecommendationsToDealposCsv,
  inferLeadTimeForCluster,
} from '../../utils/balancingAnalyticsEngine';
import {
  ANALYTICS_SUPABASE_C_SQL,
  AnalyticsSnapshotMeta,
  AnalyticsSourcePackRow,
  fetchAnalyticsSourcePacks,
  fetchAnalyticsStoreConfig,
  fetchBalancingCore,
  fetchBalancingHeavy,
  recomputeBalancingWithCurrentConfig,
} from '../../services/balancingAnalyticsService';
import { BalancingSkuBasisModal } from './BalancingSkuBasisModal';
import { BalancingUploadModal } from './BalancingUploadModal';

export interface BalancingAnalyticsViewProps {
  session?: UserSession | null;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

type BalancingSubTab =
  | 'inventory_intelligence'
  | 'balancing'
  | 'replenish_mp'
  | 'replenish_wh1'
  | 'pull'
  | 'dispatched'
  | 'global_stock'
  | 'distribution'
  | 'mapping'
  | 'paperbag'
  | 'analytics'
  | 'stores';

function formatOutletDisplay(name: string): { main: string; tag?: string; tagCls?: string } {
  if (name === DEALPOS_WH2_BUFFER) {
    return {
      main: 'Warehouse',
      tag: 'WH 2 · Buffer',
      tagCls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    };
  }
  if (name === DEALPOS_WH1_ONLINE) {
    return {
      main: 'Marketplace',
      tag: 'WH 1 · Online',
      tagCls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    };
  }
  return { main: name };
}

type CompPeriod = 'tw' | 'lw' | 'l30' | 'l60' | 'mtd' | 'ytd';
type SortDir = 'asc' | 'desc';
type RecSortKey = 'default' | 'qty' | 'value' | 'days' | 'sku' | 'donor' | 'receiver';

const PAGE_SIZE = 50;
const formatNum = (v: unknown) => Math.round(Number(v) || 0).toLocaleString('id-ID');

const formatIsoDateTime = (iso?: string): string => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatIsoDateShort = (iso?: string): string => {
  if (!iso) return '-';
  const clean = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return iso;
  const d = new Date(`${clean}T00:00:00Z`);
  if (isNaN(d.getTime())) return clean;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

function sortByKey<T>(
  list: T[],
  key: string,
  dir: SortDir,
  getter: (row: T, key: string) => string | number
): T[] {
  const mult = dir === 'asc' ? 1 : -1;
  return list.slice().sort((a, b) => {
    const va = getter(a, key);
    const vb = getter(b, key);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mult;
    return String(va ?? '').localeCompare(String(vb ?? ''), 'id') * mult;
  });
}

function toggleSort(
  currentKey: string,
  currentDir: SortDir,
  nextKey: string,
  defaultDir: SortDir = 'desc'
): { key: string; dir: SortDir } {
  if (currentKey === nextKey) return { key: nextKey, dir: currentDir === 'desc' ? 'asc' : 'desc' };
  return { key: nextKey, dir: defaultDir };
}

function sortRecommendationsList(list: BalancingRecommendation[], sortKey: RecSortKey, sortDir: SortDir): BalancingRecommendation[] {
  if (sortKey === 'default') return list;
  return sortByKey(list, sortKey, sortDir, (r, k) => {
    switch (k) {
      case 'qty': return Number(r.quantity) || 0;
      case 'value': return (Number(r.quantity) || 0) * (Number(r.price) || 0);
      case 'days': return Number(r.donor_days_on_shelf) || 0;
      case 'sku': return `${r.sku} ${r.product_name}`;
      case 'donor': return r.donor_outlet || '';
      case 'receiver': return r.receiver_outlet || '';
      default: return 0;
    }
  });
}

export const BalancingAnalyticsView: React.FC<BalancingAnalyticsViewProps> = ({
  session = null,
  onShowToast = () => {},
}) => {
  const actorName = getUserPersonName(
    session?.username || session?.name,
    session?.name || session?.username || 'Admin'
  );
  const userIsAdmin = isSuperadmin(session);

  const [subTab, setSubTab] = useState<BalancingSubTab>('balancing');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'card' : 'table'
  );
  const [hideSummary, setHideSummary] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('wms_balancing_hide_summary_v1') === '1';
    } catch {
      return false;
    }
  });
  const toggleHideSummary = () => {
    setHideSummary((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('wms_balancing_hide_summary_v1', next ? '1' : '0');
      } catch {
        // ignore storage error
      }
      return next;
    });
  };
  // Aturan permanen: Analisa & Balancing fokus murni Qty produk (tanpa analisa value / Rp)
  const showValue = false;

  // Supabase C data state
  const [loadingCore, setLoadingCore] = useState(true);
  const [loadingHeavy, setLoadingHeavy] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [meta, setMeta] = useState<AnalyticsSnapshotMeta | null>(null);
  const [core, setCore] = useState<BalancingCoreSnapshot | null>(null);
  const [heavy, setHeavy] = useState<BalancingHeavySnapshot | null>(null);
  const [sourcePacks, setSourcePacks] = useState<AnalyticsSourcePackRow[]>([]);

  const [storeConfig, setStoreConfig] = useState<Record<string, AnalyticsStoreConfigEntry>>(
    DEFAULT_ANALYTICS_STORE_CONFIG
  );
  const [leadTimes, setLeadTimes] = useState<Record<string, number>>(DEFAULT_PAPERBAG_LEAD_TIMES);
  const [savingConfig, setSavingConfig] = useState(false);

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [basisItem, setBasisItem] = useState<BalancingRecommendation | null>(null);

  // Tab filters
  const [compStore, setCompStore] = useState<string>(RETAIL_OUTLETS[0] || 'Central Park Jakarta');
  const [compPeriod, setCompPeriod] = useState<CompPeriod>('l30');

  const [balSearch, setBalSearch] = useState('');
  const [balCluster, setBalCluster] = useState('ALL');
  const [balDonor, setBalDonor] = useState('ALL');
  const [balReceiver, setBalReceiver] = useState('ALL');
  const [balCategory, setBalCategory] = useState('ALL');
  const [balPriority, setBalPriority] = useState('ALL');
  const [balSort, setBalSort] = useState<{ key: RecSortKey; dir: SortDir }>({ key: 'default', dir: 'desc' });
  const [balPage, setBalPage] = useState(1);

  const [repSearch, setRepSearch] = useState('');
  const [repSourceHub, setRepSourceHub] = useState('ALL');
  const [repCluster, setRepCluster] = useState('ALL');
  const [repReceiver, setRepReceiver] = useState('ALL');
  const [repCategory, setRepCategory] = useState('ALL');
  const [repPriority, setRepPriority] = useState('ALL');
  const [repSort, setRepSort] = useState<{ key: RecSortKey; dir: SortDir }>({ key: 'default', dir: 'desc' });
  const [repPage, setRepPage] = useState(1);

  const [wh1Search, setWh1Search] = useState('');
  const [wh1Source, setWh1Source] = useState('ALL');
  const [wh1Cluster, setWh1Cluster] = useState('ALL');
  const [wh1Donor, setWh1Donor] = useState('ALL');
  const [wh1Category, setWh1Category] = useState('ALL');
  const [wh1Priority, setWh1Priority] = useState('ALL');
  const [wh1Sort, setWh1Sort] = useState<{ key: RecSortKey; dir: SortDir }>({ key: 'default', dir: 'desc' });
  const [wh1Page, setWh1Page] = useState(1);

  const [pullSearch, setPullSearch] = useState('');
  const [pullSource, setPullSource] = useState('ALL');
  const [pullCluster, setPullCluster] = useState('ALL');
  const [pullDonor, setPullDonor] = useState('ALL');
  const [pullCategory, setPullCategory] = useState('ALL');
  const [pullPriority, setPullPriority] = useState('ALL');
  const [pullSort, setPullSort] = useState<{ key: RecSortKey; dir: SortDir }>({ key: 'default', dir: 'desc' });
  const [pullPage, setPullPage] = useState(1);

  const [compHideClosed, setCompHideClosed] = useState(false);
  const [compCatSort, setCompCatSort] = useState<{ key: string; dir: SortDir }>({ key: 'stock', dir: 'desc' });
  const [compColSort, setCompColSort] = useState<{ key: string; dir: SortDir }>({ key: 'stock', dir: 'desc' });

  const [matrixStore, setMatrixStore] = useState('NASIONAL');
  const [catSearch, setCatSearch] = useState('');
  const [catMacro, setCatMacro] = useState('ALL');
  const [catColor, setCatColor] = useState('ALL');
  const [catInStockOnly, setCatInStockOnly] = useState(false);
  const [catSort, setCatSort] = useState<{ key: string; dir: SortDir }>({ key: 'tot_sales_l30', dir: 'desc' });
  const [catPage, setCatPage] = useState(1);

  const [pbSearch, setPbSearch] = useState('');
  const [pbCluster, setPbCluster] = useState('ALL');
  const [pbStatus, setPbStatus] = useState('ALL');
  const [pbHideClosed, setPbHideClosed] = useState(true);
  const [pbSort, setPbSort] = useState<{ key: string; dir: SortDir }>({ key: 'days_of_coverage', dir: 'asc' });

  const [perfSearch, setPerfSearch] = useState('');
  const [perfType, setPerfType] = useState('ALL');
  const [perfCluster, setPerfCluster] = useState('ALL');
  const [perfSort, setPerfSort] = useState<{ key: string; dir: SortDir }>({ key: 'qty_2026', dir: 'desc' });

  const [storeSearch, setStoreSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [packTypeFilter, setPackTypeFilter] = useState('ALL');
  const [packSearch, setPackSearch] = useState('');
  const [packSort, setPackSort] = useState<{ key: string; dir: SortDir }>({ key: 'period_key', dir: 'desc' });

  const loadAllCore = useCallback(
    async (forceRefresh = false) => {
      setLoadingCore(true);
      try {
        const res = await fetchBalancingCore(forceRefresh);
        setSetupRequired(res.setupRequired);
        setMeta(res.meta);
        setCore(res.core);
        if (!res.setupRequired) {
          const [packs, cfg] = await Promise.all([
            fetchAnalyticsSourcePacks(),
            fetchAnalyticsStoreConfig(),
          ]);
          setSourcePacks(packs);
          setStoreConfig(res.core?.store_config || cfg.storeConfig);
          setLeadTimes(cfg.paperbagLeadTimes);
        }
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal memuat data Analisa & Balancing', 'error');
      } finally {
        setLoadingCore(false);
      }
    },
    [onShowToast]
  );

  useEffect(() => {
    loadAllCore(false);
  }, [loadAllCore]);

  // Lazy load Tier 2 Heavy (Supply Store + Dispatched Detail + SKU Catalog) only when user opens those tabs
  useEffect(() => {
    if ((subTab === 'replenish_mp' || subTab === 'mapping' || subTab === 'dispatched') && meta && !heavy && !loadingHeavy) {
      setLoadingHeavy(true);
      fetchBalancingHeavy(meta, false)
        .then((res) => setHeavy(res))
        .catch((err: any) => onShowToast(err?.message || 'Gagal memuat katalog analisa', 'error'))
        .finally(() => setLoadingHeavy(false));
    }
  }, [subTab, meta, heavy, loadingHeavy, onShowToast]);

  const effectiveStoreConfig = useMemo<Record<string, AnalyticsStoreConfigEntry>>(() => {
    return {
      ...DEFAULT_ANALYTICS_STORE_CONFIG,
      ...(core?.store_config || {}),
      ...storeConfig,
    };
  }, [core?.store_config, storeConfig]);

  const dynamicRetailOutlets = useMemo(() => {
    return Object.values(effectiveStoreConfig)
      .filter((c) => c.type === 'Fisik')
      .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name, 'id') : a.status === 'ACTIVE' ? -1 : 1))
      .map((c) => c.name);
  }, [effectiveStoreConfig]);

  const dynamicOnlineChannels = useMemo(() => {
    return Object.values(effectiveStoreConfig)
      .filter((c) => c.type === 'Online')
      .sort((a, b) => a.name.localeCompare(b.name, 'id'))
      .map((c) => c.name);
  }, [effectiveStoreConfig]);

  const dynamicCompOutlets = useMemo(() => {
    const base = compHideClosed
      ? Object.values(effectiveStoreConfig).filter((c) => c.status !== 'CLOSED' && c.type !== 'Gudang')
      : Object.values(effectiveStoreConfig).filter((c) => c.type !== 'Gudang');
    return base
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'Fisik' ? -1 : 1;
        if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
        return a.name.localeCompare(b.name, 'id');
      })
      .map((c) => c.name);
  }, [effectiveStoreConfig, compHideClosed]);

  useEffect(() => {
    if (dynamicCompOutlets.length > 0 && !dynamicCompOutlets.includes(compStore)) {
      setCompStore(dynamicCompOutlets[0]);
    }
  }, [dynamicCompOutlets, compStore]);

  const clusterList = useMemo(() => {
    const s = new Set<string>();
    for (const c of Object.values(effectiveStoreConfig)) {
      if (c.type === 'Fisik' && c.cluster) s.add(c.cluster);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'id'));
  }, [effectiveStoreConfig]);

  const freshnessInfo = useMemo(() => {
    const df = core?.metadata?.data_freshness;
    let invUpdated = df?.inventory_updated_at || '';
    let invSkus = df?.inventory_skus || 0;
    let outMin = df?.outbound_min_date || '';
    let outMax = df?.outbound_max_date || core?.metadata?.reference_date || '';
    let outUpdated = df?.outbound_updated_at || '';
    let trMin = df?.transfer_min_date || '';
    let trMax = df?.transfer_max_date || '';
    let trUpdated = df?.transfer_updated_at || '';

    for (const p of sourcePacks) {
      const s = p.summary_json || {};
      if (p.pack_type === 'inventory') {
        if (p.updated_at && (!invUpdated || p.updated_at > invUpdated)) invUpdated = p.updated_at;
        if (!invSkus && p.row_count) invSkus = p.row_count;
      } else if (p.pack_type === 'outbound') {
        if (p.updated_at && (!outUpdated || p.updated_at > outUpdated)) outUpdated = p.updated_at;
        if (s.minDate && (!outMin || s.minDate < outMin)) outMin = s.minDate;
        if (s.maxDate && (!outMax || s.maxDate > outMax)) outMax = s.maxDate;
      } else if (p.pack_type === 'transfer') {
        if (p.updated_at && (!trUpdated || p.updated_at > trUpdated)) trUpdated = p.updated_at;
        if (s.minDate && (!trMin || s.minDate < trMin)) trMin = s.minDate;
        if (s.maxDate && (!trMax || s.maxDate > trMax)) trMax = s.maxDate;
      }
    }

    const autoOutlets = Object.values(effectiveStoreConfig)
      .filter((c) => c.isAutoDetected)
      .map((c) => c.name);

    // Check if Inventory snapshot lags behind latest Outbound / Transfer date or timestamp (> 8h)
    let invBehind = false;
    if (invUpdated) {
      const invMs = Date.parse(invUpdated);
      const outMs = outUpdated ? Date.parse(outUpdated) : NaN;
      const trMs = trUpdated ? Date.parse(trUpdated) : NaN;
      const latestActivityMs = Math.max(
        isNaN(outMs) ? 0 : outMs,
        isNaN(trMs) ? 0 : trMs
      );
      if (!isNaN(invMs) && latestActivityMs > 0 && latestActivityMs - invMs > 8 * 3600 * 1000) {
        invBehind = true;
      }
      const invWibDate = !isNaN(invMs)
        ? new Date(invMs + 7 * 3600 * 1000).toISOString().slice(0, 10)
        : '';
      if (invWibDate && outMax && invWibDate < outMax.slice(0, 10)) {
        invBehind = true;
      }
    }

    return {
      invUpdated,
      invSkus,
      outMin,
      outMax,
      outUpdated,
      trMin,
      trMax,
      trUpdated,
      autoOutlets,
      invBehind,
    };
  }, [core, sourcePacks, effectiveStoreConfig]);

  const balPriorities = useMemo(
    () => Array.from(new Set((core?.interstore_recommendations || []).map((r) => r.priority).filter(Boolean))).sort(),
    [core]
  );
  const repPriorities = useMemo(
    () => Array.from(new Set((heavy?.replenish_mp_recommendations || []).map((r) => r.priority).filter(Boolean))).sort(),
    [heavy]
  );
  const wh1Priorities = useMemo(
    () => Array.from(new Set((core?.replenish_wh1_recommendations || []).map((r) => r.priority).filter(Boolean))).sort(),
    [core]
  );

  // Filtered + Sorted Inter-Store Recommendations
  const filteredBal = useMemo(() => {
    const list = core?.interstore_recommendations || [];
    const q = balSearch.trim().toLowerCase();
    const filtered = list.filter((r) => {
      if (balCluster !== 'ALL' && r.donor_cluster !== balCluster && r.receiver_cluster !== balCluster) return false;
      if (balDonor !== 'ALL' && r.donor_outlet !== balDonor) return false;
      if (balReceiver !== 'ALL' && r.receiver_outlet !== balReceiver) return false;
      if (balCategory !== 'ALL' && r.macro_category !== balCategory) return false;
      if (balPriority !== 'ALL' && r.priority !== balPriority) return false;
      if (!q) return true;
      return partialSearchMatch(
        balSearch,
        r.sku,
        r.product_name,
        r.donor_outlet,
        r.receiver_outlet,
        r.macro_category
      );
    });
    return sortRecommendationsList(filtered, balSort.key, balSort.dir);
  }, [core, balSearch, balCluster, balDonor, balReceiver, balCategory, balPriority, balSort]);

  // Filtered + Sorted Supply Store Recommendations (WH 2 Buffer -> Fallback WH 1 Surplus)
  const filteredRep = useMemo(() => {
    const list = heavy?.replenish_mp_recommendations || [];
    const q = repSearch.trim().toLowerCase();
    const filtered = list.filter((r) => {
      if (repSourceHub === 'WH2' && r.donor_outlet !== DEALPOS_WH2_BUFFER) return false;
      if (repSourceHub === 'WH1' && r.donor_outlet !== DEALPOS_WH1_ONLINE) return false;
      if (repCluster !== 'ALL' && r.receiver_cluster !== repCluster) return false;
      if (repReceiver !== 'ALL' && r.receiver_outlet !== repReceiver) return false;
      if (repCategory !== 'ALL' && r.macro_category !== repCategory) return false;
      if (repPriority !== 'ALL' && r.priority !== repPriority) return false;
      if (!q) return true;
      return partialSearchMatch(
        repSearch,
        r.sku,
        r.product_name,
        r.donor_outlet,
        r.receiver_outlet,
        r.macro_category
      );
    });
    return sortRecommendationsList(filtered, repSort.key, repSort.dir);
  }, [heavy, repSearch, repSourceHub, repCluster, repReceiver, repCategory, repPriority, repSort]);

  // Filtered + Sorted Replenish WH 1 (Marketplace Online Fast-Moving) Recommendations
  const filteredRepWh1 = useMemo(() => {
    const list = core?.replenish_wh1_recommendations || [];
    const q = wh1Search.trim().toLowerCase();
    const filtered = list.filter((r) => {
      if (wh1Source === 'WH2' && r.donor_outlet !== DEALPOS_WH2_BUFFER) return false;
      if (wh1Source === 'STORE' && r.donor_outlet === DEALPOS_WH2_BUFFER) return false;
      if (wh1Cluster !== 'ALL' && r.donor_cluster !== wh1Cluster) return false;
      if (wh1Donor !== 'ALL' && r.donor_outlet !== wh1Donor) return false;
      if (wh1Category !== 'ALL' && r.macro_category !== wh1Category) return false;
      if (wh1Priority !== 'ALL' && r.priority !== wh1Priority) return false;
      if (!q) return true;
      return partialSearchMatch(
        wh1Search,
        r.sku,
        r.product_name,
        r.donor_outlet,
        r.macro_category
      );
    });
    return sortRecommendationsList(filtered, wh1Sort.key, wh1Sort.dir);
  }, [core, wh1Search, wh1Source, wh1Cluster, wh1Donor, wh1Category, wh1Priority, wh1Sort]);

  // Filtered + Sorted Pull to WH 2 (Warehouse Buffer) Recommendations
  const filteredPull = useMemo(() => {
    const list = core?.pull_recommendations || [];
    const q = pullSearch.trim().toLowerCase();
    const filtered = list.filter((r) => {
      if (pullSource === 'WH1' && r.donor_outlet !== DEALPOS_WH1_ONLINE) return false;
      if (pullSource === 'STORE' && r.donor_outlet === DEALPOS_WH1_ONLINE) return false;
      if (pullCluster !== 'ALL' && r.donor_cluster !== pullCluster) return false;
      if (pullDonor !== 'ALL' && r.donor_outlet !== pullDonor) return false;
      if (pullCategory !== 'ALL' && r.macro_category !== pullCategory) return false;
      if (pullPriority !== 'ALL' && !r.priority.toLowerCase().includes(pullPriority.toLowerCase())) return false;
      if (!q) return true;
      return partialSearchMatch(
        pullSearch,
        r.sku,
        r.product_name,
        r.donor_outlet,
        r.macro_category
      );
    });
    return sortRecommendationsList(filtered, pullSort.key, pullSort.dir);
  }, [core, pullSearch, pullSource, pullCluster, pullDonor, pullCategory, pullPriority, pullSort]);

  // Filtered + Sorted Active Catalog (Tier 2 Heavy)
  const filteredCatalog = useMemo(() => {
    const list = heavy?.active_catalog || [];
    const q = catSearch.trim().toLowerCase();
    const filtered = list.filter((c) => {
      if (catMacro !== 'ALL' && c.macro_category !== catMacro) return false;
      if (catColor !== 'ALL' && c.color_group !== catColor) return false;
      if (catInStockOnly && (Number(c.tot_stock) || 0) <= 0) return false;
      if (!q) return true;
      return partialSearchMatch(
        catSearch,
        c.sku,
        c.product_name,
        c.category,
        c.variant,
        c.macro_category,
        c.color_group
      );
    });
    return sortByKey(filtered, catSort.key, catSort.dir, (c, k) => {
      switch (k) {
        case 'sku': return c.sku || '';
        case 'product_name': return c.product_name || '';
        case 'price': return Number(c.price) || 0;
        case 'tot_stock': return Number(c.tot_stock) || 0;
        case 'tot_sales_l30': return Number(c.tot_sales_l30) || 0;
        case 'tot_sales_ytd': return Number(c.tot_sales_ytd) || 0;
        default: return Number(c.tot_sales_ytd) || 0;
      }
    });
  }, [heavy, catSearch, catMacro, catColor, catInStockOnly, catSort]);

  const handleSaveConfigAndRecompute = async () => {
    setSavingConfig(true);
    try {
      const nextLeads = { ...leadTimes };
      for (const cfg of Object.values(effectiveStoreConfig)) {
        if (cfg.type === 'Fisik' && cfg.status === 'ACTIVE' && cfg.cluster && nextLeads[cfg.cluster] == null) {
          nextLeads[cfg.cluster] = inferLeadTimeForCluster(cfg.cluster);
        }
      }
      const res = await recomputeBalancingWithCurrentConfig(effectiveStoreConfig, nextLeads, actorName, (msg) =>
        onShowToast(msg, 'info')
      );
      if (res) {
        setMeta(res.meta);
        setCore(res.core);
        setHeavy(res.heavy);
        setStoreConfig(res.core.store_config || effectiveStoreConfig);
        setLeadTimes(nextLeads);
        onShowToast('Pengaturan & kalkulasi ulang Balancing berhasil disimpan ke Supabase C!', 'success');
      } else {
        onShowToast('Pengaturan tersimpan ke Supabase C (belum ada CSV sumber untuk dihitung ulang).', 'success');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan pengaturan analisa', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const summary = core?.metadata?.balancing_summary;
  const interstoreSkus = useMemo(
    () =>
      summary?.interstore_skus ??
      (core ? new Set(core.interstore_recommendations.map((r) => r.sku)).size : 0),
    [summary?.interstore_skus, core]
  );
  const pullSkus = useMemo(
    () =>
      summary?.pull_skus ??
      (core ? new Set(core.pull_recommendations.map((r) => r.sku)).size : 0),
    [summary?.pull_skus, core]
  );
  const replenishSkus = useMemo(
    () =>
      summary?.replenish_mp_skus ??
      (heavy ? new Set(heavy.replenish_mp_recommendations.map((r) => r.sku)).size : null),
    [summary?.replenish_mp_skus, heavy]
  );
  const replenishWh1Skus = useMemo(
    () =>
      summary?.replenish_wh1_skus ??
      (core?.replenish_wh1_recommendations
        ? new Set(core.replenish_wh1_recommendations.map((r) => r.sku)).size
        : 0),
    [summary?.replenish_wh1_skus, core?.replenish_wh1_recommendations]
  );
  const dispatchedItemsList = useMemo(
    () => heavy?.dispatched_items ?? core?.dispatched_inventory?.items ?? [],
    [heavy?.dispatched_items, core?.dispatched_inventory?.items]
  );

  if (loadingCore) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[50vh] gap-3 text-xs text-slate-500">
        <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        <span>Memuat Dashboard Balancing & Analisa dari Supabase C...</span>
      </div>
    );
  }

  if (setupRequired) {
    return (
      <div className="p-3 sm:p-6 max-w-3xl mx-auto space-y-4">
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-5 space-y-3 text-xs text-amber-950 dark:text-amber-100">
          <div className="flex items-start gap-3">
            <Database className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-black">Setup Awal Supabase C (Khusus Analisa)</h2>
              <p className="text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                Tabel & bucket Storage <span className="font-mono font-bold">analytics-blobs</span> di Supabase C belum dibuat. Jalankan skrip SQL 1× saja di SQL Editor project{' '}
                <span className="font-mono font-bold">atdedxyiielpmzjlnriv</span> lalu klik Cek Ulang.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(ANALYTICS_SUPABASE_C_SQL);
                onShowToast('SQL Setup Supabase C berhasil disalin ke clipboard', 'success');
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Salin SQL Setup Supabase C</span>
            </button>
            <button
              type="button"
              onClick={() => loadAllCore(true)}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Cek Ulang Koneksi</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-2.5 sm:p-4 space-y-4 w-full max-w-full pb-24 text-xs">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
            Analisa &amp; Balancing Stok
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {core ? (
              <>
                Data penjualan s/d <b>{formatIsoDateShort(freshnessInfo.outMax)}</b> · Diperbarui{' '}
                <b>{core.last_updated}</b>
              </>
            ) : (
              'Unggah data DealPOS untuk mulai menghitung distribusi & performa stok.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 h-9 items-center">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`h-7 px-2 rounded-md cursor-pointer inline-flex items-center justify-center ${
                viewMode === 'table'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-500'
              }`}
              title="Mode Tabel"
            >
              <Table2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`h-7 px-2 rounded-md cursor-pointer inline-flex items-center justify-center ${
                viewMode === 'card'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-500'
              }`}
              title="Mode Kartu"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>

          {core && (
            <button
              type="button"
              onClick={toggleHideSummary}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold flex items-center gap-1.5 cursor-pointer"
              title={hideSummary ? 'Tampilkan ringkasan' : 'Sembunyikan ringkasan agar tabel lebih luas'}
            >
              {hideSummary ? <Eye className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" /> : <EyeOff className="w-3.5 h-3.5 text-slate-500" />}
              <span className="hidden sm:inline">{hideSummary ? 'Tampilkan Ringkasan' : 'Sembunyikan Ringkasan'}</span>
              {hideSummary ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => loadAllCore(true)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan</span>
          </button>

          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Data</span>
          </button>
        </div>
      </div>

      {!core ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <Database className="w-10 h-10 text-indigo-600 mx-auto" />
          <div className="text-sm font-extrabold text-slate-900 dark:text-white">
            Data Analisa Belum Tersedia
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Klik <b>Upload Data</b> untuk mengunggah CSV DealPOS (Inventory, Outbound, Transfer) ke penyimpanan analisa.
          </p>
          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload Data Sekarang
          </button>
        </div>
      ) : (
        <>
          {hideSummary ? (
            <div className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                <span>Periode s/d <b className="text-slate-900 dark:text-white">{formatIsoDateShort(freshnessInfo.outMax)}</b></span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span>Supply Store: <b className="font-mono text-slate-900 dark:text-white">{formatNum(summary?.replenish_mp_qty)} pcs</b></span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span>Replenish WH 1: <b className="font-mono text-slate-900 dark:text-white">{formatNum(summary?.replenish_wh1_qty)} pcs</b></span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span>Mutasi: <b className="font-mono text-slate-900 dark:text-white">{formatNum(summary?.interstore_qty)} pcs</b></span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span>Tarik WH 2: <b className="font-mono text-slate-900 dark:text-white">{formatNum(summary?.pull_qty)} pcs</b></span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span>OTW: <b className="font-mono text-indigo-600 dark:text-indigo-400">{formatNum(core.dispatched_inventory?.active_total_qty)} pcs</b></span>
              </div>
              <button
                type="button"
                onClick={toggleHideSummary}
                className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Tampilkan Ringkasan</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {/* Top Source Freshness & Dual-Hub Strip */}
              <div className="px-4 py-2 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                  <span>
                    Stok: <b className="text-slate-900 dark:text-white">{formatIsoDateTime(freshnessInfo.invUpdated)}</b>{' '}
                    <span className="font-mono text-slate-400">({formatNum(freshnessInfo.invSkus)} SKU)</span>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    Jual s/d <b className="text-slate-900 dark:text-white">{formatIsoDateShort(freshnessInfo.outMax)}</b>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    Transfer s/d <b className="text-slate-900 dark:text-white">{freshnessInfo.trMax ? formatIsoDateShort(freshnessInfo.trMax) : '-'}</b>
                  </span>
                  {core.distribution_analytics && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono">
                        WH 2 Buffer: <b className="text-indigo-700 dark:text-indigo-300">{formatNum(core.distribution_analytics.summary.wh_stock_qty)}</b>
                        {' · '}
                        WH 1 Online: <b className="text-sky-700 dark:text-sky-300">{formatNum(core.distribution_analytics.summary.mp_stock_qty)}</b>
                      </span>
                    </>
                  )}
                  {freshnessInfo.invBehind && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[10px]">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      Stok tertinggal dari data jual/transfer terbaru — upload ulang Export Inventory agar sinkron
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {core.dispatched_inventory && (
                    <button
                      type="button"
                      onClick={() => setSubTab('dispatched')}
                      className="px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold font-mono cursor-pointer"
                    >
                      OTW Aktif (&le;{core.dispatched_inventory.active_window_days} hr): {formatNum(core.dispatched_inventory.active_total_qty)} pcs
                    </button>
                  )}
                  {core.global_stock_overview && (
                    <button
                      type="button"
                      onClick={() => setSubTab('global_stock')}
                      className="px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold font-mono cursor-pointer"
                    >
                      Stok Global: {formatNum(core.global_stock_overview.total_global_effective_qty)} pcs
                    </button>
                  )}
                  {freshnessInfo.autoOutlets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => { setSubTab('stores'); setStoreFilter('AUTO_DETECTED'); }}
                      className="px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-bold cursor-pointer"
                    >
                      {freshnessInfo.autoOutlets.length} Outlet Baru
                    </button>
                  )}
                </div>
              </div>

              {/* Unified 5-Column KPI Grid (100% Qty-Only) */}
              <div className="grid grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
                <button
                  type="button"
                  onClick={() => setSubTab('replenish_mp')}
                  className="p-3.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-slate-500">Supply → Store</div>
                  <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {formatNum(summary?.replenish_mp_qty)} pcs{' '}
                    <span className="text-xs font-semibold text-slate-400">
                      / {replenishSkus !== null ? `${formatNum(replenishSkus)} SKU` : `${formatNum(summary?.replenish_mp_lines)} rute`}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {summary?.supply_store_from_wh2_qty != null
                      ? `WH 2: ${formatNum(summary.supply_store_from_wh2_qty)} · WH 1: ${formatNum(summary.supply_store_from_wh1_qty)}`
                      : `${formatNum(summary?.replenish_mp_lines)} rute supply`}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSubTab('replenish_wh1')}
                  className="p-3.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-slate-500">Replenish → WH 1</div>
                  <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {formatNum(summary?.replenish_wh1_qty)} pcs{' '}
                    <span className="text-xs font-semibold text-slate-400">/ {formatNum(replenishWh1Skus)} SKU</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {summary?.replenish_wh1_from_wh2_qty != null
                      ? `WH 2: ${formatNum(summary.replenish_wh1_from_wh2_qty)} · Store: ${formatNum(summary.replenish_wh1_from_store_qty)}`
                      : 'Stok online fast-moving'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSubTab('balancing')}
                  className="p-3.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-slate-500">Mutasi Antar Toko</div>
                  <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {formatNum(summary?.interstore_qty)} pcs{' '}
                    <span className="text-xs font-semibold text-slate-400">/ {formatNum(interstoreSkus)} SKU</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {`${formatNum(summary?.interstore_lines)} rute mutasi`}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSubTab('pull')}
                  className="p-3.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-slate-500">Tarik → WH 2 Buffer</div>
                  <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {formatNum(summary?.pull_qty)} pcs{' '}
                    <span className="text-xs font-semibold text-slate-400">/ {formatNum(pullSkus)} SKU</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {summary?.pull_to_wh2_from_store_qty != null
                      ? `Store: ${formatNum(summary.pull_to_wh2_from_store_qty)} · WH 1: ${formatNum(summary.pull_to_wh2_from_wh1_qty)}`
                      : `${formatNum(summary?.pull_lines)} rute penarikan`}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSubTab('dispatched')}
                  className="p-3.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer col-span-2 lg:col-span-1"
                >
                  <div className="text-[11px] font-semibold text-slate-500">Dispatched (OTW)</div>
                  <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 mt-0.5 tabular-nums">
                    {formatNum(core.dispatched_inventory?.active_total_qty)} pcs{' '}
                    <span className="text-xs font-semibold text-slate-400">
                      / {formatNum(core.dispatched_inventory?.active_total_skus)} SKU
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {core.dispatched_inventory
                      ? `Store: ${formatNum(core.dispatched_inventory.active_to_store_qty)} · Hub: ${formatNum(core.dispatched_inventory.active_to_wh1_qty + core.dispatched_inventory.active_to_wh2_qty)}`
                      : 'Aktif <= 21 hr'}
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* 11 Sub-Tabs */}
          <MobileExpandingTabs<BalancingSubTab>
            ariaLabel="Navigasi Modul Balancing & Analisa"
            activeId={subTab}
            onChange={setSubTab}
            expandOnMobile={false}
            items={[
              { id: 'replenish_mp', label: 'Supply Store', shortLabel: 'Supply', icon: PackagePlus, badge: summary?.replenish_mp_lines ?? 0 },
              { id: 'replenish_wh1', label: 'Replenish WH 1', shortLabel: 'WH 1', icon: Database, badge: summary?.replenish_wh1_lines ?? core.replenish_wh1_recommendations?.length ?? 0 },
              { id: 'balancing', label: 'Mutasi Toko', shortLabel: 'Mutasi', icon: ArrowRightLeft, badge: core.interstore_recommendations.length },
              { id: 'pull', label: 'Tarik ke WH 2', shortLabel: 'Tarik WH 2', icon: SendToBack, badge: core.pull_recommendations.length },
              { id: 'dispatched', label: 'Dispatched (OTW)', shortLabel: 'OTW', icon: Truck, badge: core.dispatched_inventory?.active_total_qty || null },
              { id: 'global_stock', label: 'Stok Global', shortLabel: 'Global', icon: Database },
              { id: 'distribution', label: 'Distribusi Gudang', shortLabel: 'Distribusi', icon: BarChart3 },
              { id: 'inventory_intelligence', label: 'Komposisi Store', shortLabel: 'Komposisi', icon: Store },
              { id: 'mapping', label: 'Matriks & Katalog', shortLabel: 'Matriks', icon: LayoutGrid },
              { id: 'paperbag', label: 'Paperbag', shortLabel: 'Paperbag', icon: ShoppingBag, badge: core.paperbag_analysis.critical_stores_count || null },
              { id: 'analytics', label: 'Tren & Performa', shortLabel: 'Performa', icon: BarChart3 },
              { id: 'stores', label: 'Setup Toko & Data', shortLabel: 'Setup', icon: Settings2 },
            ]}
          />

          {/* 1. MUTASI ANTAR TOKO */}
          {subTab === 'balancing' && (
            <RecommendationSection
              title="Rekomendasi Mutasi Antar Toko (DealPOS Transfer)"
              rows={filteredBal}
              page={balPage}
              setPage={setBalPage}
              viewMode={viewMode}
              showValue={showValue}
              searchValue={balSearch}
              onSearchChange={(v) => { setBalSearch(v); setBalPage(1); }}
              searchPlaceholder="Cari SKU, nama produk, atau outlet..."
              sortState={balSort}
              onSortSelectChange={(next) => { setBalSort(next); setBalPage(1); }}
              onSortChange={(nextKey) => {
                const toggled = toggleSort(balSort.key, balSort.dir, nextKey, ['sku', 'donor', 'receiver'].includes(nextKey) ? 'asc' : 'desc');
                setBalSort({ key: toggled.key as RecSortKey, dir: toggled.dir });
                setBalPage(1);
              }}
              hasActiveFilters={Boolean(balSearch || balCluster !== 'ALL' || balDonor !== 'ALL' || balReceiver !== 'ALL' || balCategory !== 'ALL' || balPriority !== 'ALL' || balSort.key !== 'default')}
              onResetFilters={() => {
                setBalSearch(''); setBalCluster('ALL'); setBalDonor('ALL'); setBalReceiver('ALL');
                setBalCategory('ALL'); setBalPriority('ALL'); setBalSort({ key: 'default', dir: 'desc' }); setBalPage(1);
              }}
              filterColsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
              onInspect={setBasisItem}
              onExport={() =>
                exportRecommendationsToDealposCsv(
                  `DealPOS_InterStore_Balancing_${new Date().toISOString().slice(0, 10)}.csv`,
                  filteredBal
                )
              }
              filterGrid={
                <>
                  <select value={balCluster} onChange={(e) => { setBalCluster(e.target.value); setBalPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Cluster</option>
                    {clusterList.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={balDonor} onChange={(e) => { setBalDonor(e.target.value); setBalPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Sumber (Donor)</option>
                    {dynamicRetailOutlets.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select value={balReceiver} onChange={(e) => { setBalReceiver(e.target.value); setBalPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Tujuan</option>
                    {dynamicRetailOutlets.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select value={balCategory} onChange={(e) => { setBalCategory(e.target.value); setBalPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Kategori</option>
                    {MACRO_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={balPriority} onChange={(e) => { setBalPriority(e.target.value); setBalPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs col-span-2 sm:col-span-1">
                    <option value="ALL">Semua Prioritas</option>
                    {balPriorities.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </>
              }
            />
          )}

          {/* 2. SUPPLY STORE (Prioritas #1 WH 2 Buffer -> Fallback WH 1 Surplus) */}
          {subTab === 'replenish_mp' && (
            loadingHeavy && !heavy ? (
              <div className="py-12 flex items-center justify-center gap-2 text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                <span>Memuat daftar Supply Store...</span>
              </div>
            ) : (
              <RecommendationSection
                title="Supply Stok ke Store (Prioritas #1 WH 2 Buffer → Fallback WH 1 Surplus)"
                rows={filteredRep}
                page={repPage}
                setPage={setRepPage}
                viewMode={viewMode}
                showValue={showValue}
                searchValue={repSearch}
                onSearchChange={(v) => { setRepSearch(v); setRepPage(1); }}
                searchPlaceholder="Cari SKU, produk, sumber, atau toko tujuan..."
                sortState={repSort}
                onSortSelectChange={(next) => { setRepSort(next); setRepPage(1); }}
                onSortChange={(nextKey) => {
                  const toggled = toggleSort(repSort.key, repSort.dir, nextKey, ['sku', 'donor', 'receiver'].includes(nextKey) ? 'asc' : 'desc');
                  setRepSort({ key: toggled.key as RecSortKey, dir: toggled.dir });
                  setRepPage(1);
                }}
                hasActiveFilters={Boolean(repSearch || repSourceHub !== 'ALL' || repCluster !== 'ALL' || repReceiver !== 'ALL' || repCategory !== 'ALL' || repPriority !== 'ALL' || repSort.key !== 'default')}
                onResetFilters={() => {
                  setRepSearch(''); setRepSourceHub('ALL'); setRepCluster('ALL'); setRepReceiver('ALL');
                  setRepCategory('ALL'); setRepPriority('ALL'); setRepSort({ key: 'default', dir: 'desc' }); setRepPage(1);
                }}
                filterColsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
                onInspect={setBasisItem}
                onExport={() =>
                  exportRecommendationsToDealposCsv(
                    `DealPOS_Supply_to_Store_${new Date().toISOString().slice(0, 10)}.csv`,
                    filteredRep
                  )
                }
                filterGrid={
                  <>
                    <select value={repSourceHub} onChange={(e) => { setRepSourceHub(e.target.value); setRepPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                      <option value="ALL">Semua Sumber Hub</option>
                      <option value="WH2">WH 2 · Warehouse (Buffer)</option>
                      <option value="WH1">WH 1 · Marketplace (Surplus)</option>
                    </select>
                    <select value={repCluster} onChange={(e) => { setRepCluster(e.target.value); setRepPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                      <option value="ALL">Semua Cluster</option>
                      {clusterList.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select value={repReceiver} onChange={(e) => { setRepReceiver(e.target.value); setRepPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                      <option value="ALL">Semua Toko Tujuan</option>
                      {dynamicRetailOutlets.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                    <select value={repCategory} onChange={(e) => { setRepCategory(e.target.value); setRepPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                      <option value="ALL">Semua Kategori</option>
                      {MACRO_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select value={repPriority} onChange={(e) => { setRepPriority(e.target.value); setRepPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs col-span-2 sm:col-span-1">
                      <option value="ALL">Semua Prioritas</option>
                      {repPriorities.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </>
                }
              />
            )
          )}

          {/* 2B. REPLENISH WH 1 (Marketplace Online Fast-Moving) */}
          {subTab === 'replenish_wh1' && (
            <RecommendationSection
              title="Replenish WH 1 · Marketplace (Stok Online Fast-Moving: #1 WH 2 Buffer → #2 Store)"
              rows={filteredRepWh1}
              page={wh1Page}
              setPage={setWh1Page}
              viewMode={viewMode}
              showValue={showValue}
              searchValue={wh1Search}
              onSearchChange={(v) => { setWh1Search(v); setWh1Page(1); }}
              searchPlaceholder="Cari SKU, nama produk, atau sumber..."
              sortState={wh1Sort}
              onSortSelectChange={(next) => { setWh1Sort(next); setWh1Page(1); }}
              onSortChange={(nextKey) => {
                const toggled = toggleSort(wh1Sort.key, wh1Sort.dir, nextKey, ['sku', 'donor', 'receiver'].includes(nextKey) ? 'asc' : 'desc');
                setWh1Sort({ key: toggled.key as RecSortKey, dir: toggled.dir });
                setWh1Page(1);
              }}
              hasActiveFilters={Boolean(wh1Search || wh1Source !== 'ALL' || wh1Cluster !== 'ALL' || wh1Donor !== 'ALL' || wh1Category !== 'ALL' || wh1Priority !== 'ALL' || wh1Sort.key !== 'default')}
              onResetFilters={() => {
                setWh1Search(''); setWh1Source('ALL'); setWh1Cluster('ALL'); setWh1Donor('ALL');
                setWh1Category('ALL'); setWh1Priority('ALL'); setWh1Sort({ key: 'default', dir: 'desc' }); setWh1Page(1);
              }}
              filterColsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
              onInspect={setBasisItem}
              onExport={() =>
                exportRecommendationsToDealposCsv(
                  `DealPOS_Replenish_WH1_Marketplace_${new Date().toISOString().slice(0, 10)}.csv`,
                  filteredRepWh1
                )
              }
              filterGrid={
                <>
                  <select value={wh1Source} onChange={(e) => { setWh1Source(e.target.value); setWh1Page(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Sumber</option>
                    <option value="WH2">WH 2 · Warehouse (Buffer)</option>
                    <option value="STORE">Store Fisik</option>
                  </select>
                  <select value={wh1Cluster} onChange={(e) => { setWh1Cluster(e.target.value); setWh1Page(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Cluster Sumber</option>
                    <option value="WH 2 · Buffer">WH 2 · Buffer</option>
                    {clusterList.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={wh1Donor} onChange={(e) => { setWh1Donor(e.target.value); setWh1Page(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Outlet Asal</option>
                    <option value={DEALPOS_WH2_BUFFER}>Warehouse (WH 2 · Buffer)</option>
                    {dynamicRetailOutlets.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select value={wh1Category} onChange={(e) => { setWh1Category(e.target.value); setWh1Page(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Kategori</option>
                    {MACRO_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={wh1Priority} onChange={(e) => { setWh1Priority(e.target.value); setWh1Page(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs col-span-2 sm:col-span-1">
                    <option value="ALL">Semua Prioritas</option>
                    {wh1Priorities.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </>
              }
            />
          )}

          {/* 3. TARIK KE WH 2 (Gudang Buffer) */}
          {subTab === 'pull' && (
            <RecommendationSection
              title="Tarik Stok Slow/Dead ke Warehouse (WH 2 · Gudang Buffer)"
              rows={filteredPull}
              page={pullPage}
              setPage={setPullPage}
              viewMode={viewMode}
              showValue={showValue}
              searchValue={pullSearch}
              onSearchChange={(v) => { setPullSearch(v); setPullPage(1); }}
              searchPlaceholder="Cari SKU, produk, atau outlet asal..."
              sortState={pullSort}
              onSortSelectChange={(next) => { setPullSort(next); setPullPage(1); }}
              onSortChange={(nextKey) => {
                const toggled = toggleSort(pullSort.key, pullSort.dir, nextKey, ['sku', 'donor', 'receiver'].includes(nextKey) ? 'asc' : 'desc');
                setPullSort({ key: toggled.key as RecSortKey, dir: toggled.dir });
                setPullPage(1);
              }}
              hasActiveFilters={Boolean(pullSearch || pullSource !== 'ALL' || pullCluster !== 'ALL' || pullDonor !== 'ALL' || pullCategory !== 'ALL' || pullPriority !== 'ALL' || pullSort.key !== 'default')}
              onResetFilters={() => {
                setPullSearch(''); setPullSource('ALL'); setPullCluster('ALL'); setPullDonor('ALL');
                setPullCategory('ALL'); setPullPriority('ALL'); setPullSort({ key: 'default', dir: 'desc' }); setPullPage(1);
              }}
              filterColsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
              onInspect={setBasisItem}
              onExport={() =>
                exportRecommendationsToDealposCsv(
                  `DealPOS_Pull_to_WH2_Buffer_${new Date().toISOString().slice(0, 10)}.csv`,
                  filteredPull
                )
              }
              filterGrid={
                <>
                  <select value={pullSource} onChange={(e) => { setPullSource(e.target.value); setPullPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Asal</option>
                    <option value="STORE">Store Fisik</option>
                    <option value="WH1">WH 1 · Marketplace</option>
                  </select>
                  <select value={pullCluster} onChange={(e) => { setPullCluster(e.target.value); setPullPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Cluster</option>
                    <option value="WH 1 · Online">WH 1 · Online</option>
                    {clusterList.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={pullDonor} onChange={(e) => { setPullDonor(e.target.value); setPullPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Outlet Asal</option>
                    <option value={DEALPOS_WH1_ONLINE}>Marketplace (WH 1 · Online)</option>
                    {dynamicRetailOutlets.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select value={pullCategory} onChange={(e) => { setPullCategory(e.target.value); setPullPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Kategori</option>
                    {MACRO_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={pullPriority} onChange={(e) => { setPullPriority(e.target.value); setPullPage(1); }} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs col-span-2 sm:col-span-1">
                    <option value="ALL">Semua Prioritas</option>
                    <option value="Toko Tutup">Toko Tutup</option>
                    <option value="Broken Size">Broken Size</option>
                    <option value="Slow/Dead Stock">Slow/Dead Store</option>
                    <option value="Slow/Dead WH 1">Slow/Dead WH 1</option>
                  </select>
                </>
              }
            />
          )}

          {/* 3A. DISPATCHED (OTW) */}
          {subTab === 'dispatched' && (
            <DispatchedInventoryTab
              summary={core.dispatched_inventory}
              items={dispatchedItemsList}
              loadingItems={loadingHeavy && !heavy}
              viewMode={viewMode}
              onRequestRecompute={handleSaveConfigAndRecompute}
            />
          )}

          {/* 3A-2. TOTAL STOK GLOBAL & PEMETAAN */}
          {subTab === 'global_stock' && (
            <GlobalStockOverviewTab
              data={core.global_stock_overview}
              categoryMapping={core.category_mapping}
              colorMapping={core.color_mapping}
              viewMode={viewMode}
              onOpenDispatched={() => setSubTab('dispatched')}
              onRequestRecompute={handleSaveConfigAndRecompute}
            />
          )}

          {/* 3B. DISTRIBUSI GUDANG <-> STORE */}
          {subTab === 'distribution' && (
            <DistributionAnalyticsTab
              data={core.distribution_analytics}
              viewMode={viewMode}
              onRequestRecompute={handleSaveConfigAndRecompute}
              onOpenDispatched={() => setSubTab('dispatched')}
            />
          )}

          {/* 4. KOMPOSISI STORE */}
          {subTab === 'inventory_intelligence' && (() => {
            const storeComp = core.store_inventory_composition?.[compStore];
            const salesField = `sales_${compPeriod}`;
            const totSalesField = `total_sales_${compPeriod}`;
            const sortCompRows = (rows: any[], s: { key: string; dir: SortDir }) =>
              sortByKey(rows, s.key, s.dir, (c, k) => {
                if (k === 'name') return c.name || '';
                if (k === 'sales') return Number(c[salesField]) || 0;
                return Number(c[k]) || 0;
              });
            const catRowsSorted = sortCompRows(Object.values<any>(storeComp?.categories || {}), compCatSort);
            const colRowsSorted = sortCompRows(Object.values<any>(storeComp?.colors || {}), compColSort);
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={compStore}
                      onChange={(e) => setCompStore(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                    >
                      {dynamicCompOutlets.map((o) => {
                        const cfg = effectiveStoreConfig[o];
                        const tag = cfg?.status === 'CLOSED' ? ' (Tutup)' : cfg?.isAutoDetected ? ' (BARU)' : '';
                        return <option key={o} value={o}>{o}{tag}</option>;
                      })}
                    </select>
                    <select
                      value={compPeriod}
                      onChange={(e) => setCompPeriod(e.target.value as CompPeriod)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                    >
                      <option value="tw">Minggu Ini ({core.composition_date_meta?.this_week_range})</option>
                      <option value="lw">Minggu Lalu ({core.composition_date_meta?.last_week_range})</option>
                      <option value="l30">30 Hari Terakhir</option>
                      <option value="l60">60 Hari Terakhir</option>
                      <option value="mtd">Bulan Berjalan (MTD)</option>
                      <option value="ytd">Sepanjang Tahun (YTD)</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer select-none font-semibold">
                      <input
                        type="checkbox"
                        checked={compHideClosed}
                        onChange={(e) => setCompHideClosed(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Sembunyikan Tutup</span>
                    </label>
                  </div>
                  {storeComp && (
                    <div className="flex flex-wrap gap-3 font-bold">
                      <span>Total Stok: <b className="font-mono text-indigo-600">{formatNum(storeComp.total_stock)} pcs</b></span>
                      <span>Penjualan Periode: <b className="font-mono text-emerald-600">{formatNum(storeComp[totSalesField])} pcs</b></span>
                    </div>
                  )}
                </div>

                {!storeComp ? (
                  <div className="p-8 text-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500">
                    Tidak ada data komposisi untuk outlet {compStore}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                      <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 font-extrabold border-b border-slate-200 dark:border-slate-800">
                        Komposisi per Kategori Makro
                      </div>
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                            <SortableTh label="Kategori" colKey="name" sortState={compCatSort} defaultDir="asc" onSort={(k, d) => setCompCatSort(toggleSort(compCatSort.key, compCatSort.dir, k, d))} />
                            <SortableTh label="Stok" colKey="stock" align="right" sortState={compCatSort} onSort={(k, d) => setCompCatSort(toggleSort(compCatSort.key, compCatSort.dir, k, d))} />
                            <SortableTh label="% Stok" colKey="share_pct" align="right" sortState={compCatSort} onSort={(k, d) => setCompCatSort(toggleSort(compCatSort.key, compCatSort.dir, k, d))} />
                            <SortableTh label="Jual" colKey="sales" align="right" sortState={compCatSort} onSort={(k, d) => setCompCatSort(toggleSort(compCatSort.key, compCatSort.dir, k, d))} />
                            <SortableTh label="WoW" colKey="wow_growth_pct" align="right" sortState={compCatSort} onSort={(k, d) => setCompCatSort(toggleSort(compCatSort.key, compCatSort.dir, k, d))} />
                            <SortableTh label="WOS" colKey="weeks_of_supply" align="right" sortState={compCatSort} onSort={(k, d) => setCompCatSort(toggleSort(compCatSort.key, compCatSort.dir, k, d))} />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {catRowsSorted.map((c) => (
                            <tr key={c.name}>
                              <td className="p-2.5 font-bold">{c.name}</td>
                              <td className="p-2.5 text-right font-mono">{formatNum(c.stock)}</td>
                              <td className="p-2.5 text-right font-mono">{c.share_pct}%</td>
                              <td className="p-2.5 text-right font-mono font-bold text-emerald-600">{formatNum(c[salesField])}</td>
                              <td className={`p-2.5 text-right font-mono font-bold ${c.wow_growth_pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                {c.wow_growth_pct > 0 ? `+${c.wow_growth_pct}%` : `${c.wow_growth_pct}%`}
                              </td>
                              <td className="p-2.5 text-right font-mono">{c.weeks_of_supply >= 99 ? '99+' : `${c.weeks_of_supply} mgg`}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                      <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 font-extrabold border-b border-slate-200 dark:border-slate-800">
                        Komposisi per Grup Warna
                      </div>
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                            <SortableTh label="Grup Warna" colKey="name" sortState={compColSort} defaultDir="asc" onSort={(k, d) => setCompColSort(toggleSort(compColSort.key, compColSort.dir, k, d))} />
                            <SortableTh label="Stok" colKey="stock" align="right" sortState={compColSort} onSort={(k, d) => setCompColSort(toggleSort(compColSort.key, compColSort.dir, k, d))} />
                            <SortableTh label="% Stok" colKey="share_pct" align="right" sortState={compColSort} onSort={(k, d) => setCompColSort(toggleSort(compColSort.key, compColSort.dir, k, d))} />
                            <SortableTh label="Jual" colKey="sales" align="right" sortState={compColSort} onSort={(k, d) => setCompColSort(toggleSort(compColSort.key, compColSort.dir, k, d))} />
                            <SortableTh label="WoW" colKey="wow_growth_pct" align="right" sortState={compColSort} onSort={(k, d) => setCompColSort(toggleSort(compColSort.key, compColSort.dir, k, d))} />
                            <SortableTh label="WOS" colKey="weeks_of_supply" align="right" sortState={compColSort} onSort={(k, d) => setCompColSort(toggleSort(compColSort.key, compColSort.dir, k, d))} />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {colRowsSorted.map((c) => (
                            <tr key={c.name}>
                              <td className="p-2.5 font-bold">{c.name}</td>
                              <td className="p-2.5 text-right font-mono">{formatNum(c.stock)}</td>
                              <td className="p-2.5 text-right font-mono">{c.share_pct}%</td>
                              <td className="p-2.5 text-right font-mono font-bold text-emerald-600">{formatNum(c[salesField])}</td>
                              <td className={`p-2.5 text-right font-mono font-bold ${c.wow_growth_pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                {c.wow_growth_pct > 0 ? `+${c.wow_growth_pct}%` : `${c.wow_growth_pct}%`}
                              </td>
                              <td className="p-2.5 text-right font-mono">{c.weeks_of_supply >= 99 ? '99+' : `${c.weeks_of_supply} mgg`}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 5. MATRIKS & KATALOG */}
          {subTab === 'mapping' && (() => {
            const catRows = matrixStore === 'NASIONAL' ? core.category_mapping : core.store_mappings?.[matrixStore]?.categories || [];
            const colRows = matrixStore === 'NASIONAL' ? core.color_mapping : core.store_mappings?.[matrixStore]?.colors || [];
            const catTotalPages = Math.max(1, Math.ceil(filteredCatalog.length / PAGE_SIZE));
            const catSlice = filteredCatalog.slice((catPage - 1) * PAGE_SIZE, catPage * PAGE_SIZE);
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-extrabold">Rasio Porsi Stok vs Kontribusi Penjualan</div>
                    <div className="text-[11px] text-slate-500">
                      Basis penjualan: <b>{core.metadata?.matrix_sales_window_label || `YTD ${core.metadata?.current_year || 2026}`}</b>
                    </div>
                  </div>
                  <select
                    value={matrixStore}
                    onChange={(e) => setMatrixStore(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    <option value="NASIONAL">Nasional (Semua Outlet)</option>
                    {Object.keys(core.store_mappings || {}).sort((a, b) => a.localeCompare(b, 'id')).map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <RatioTable title="Matriks Kategori" rows={catRows} />
                  <RatioTable title="Matriks Grup Warna" rows={colRows} />
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-extrabold">Katalog Produk Jualan ({formatNum(filteredCatalog.length)} SKU)</div>
                      <div className="flex items-center gap-2 flex-1 sm:flex-none justify-end">
                        <div className="relative w-full sm:w-64">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={catSearch}
                            onChange={(e) => { setCatSearch(e.target.value); setCatPage(1); }}
                            placeholder="Cari SKU / produk / varian..."
                            className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          />
                        </div>
                        {(catSearch || catMacro !== 'ALL' || catColor !== 'ALL' || catInStockOnly) && (
                          <button
                            type="button"
                            onClick={() => { setCatSearch(''); setCatMacro('ALL'); setCatColor('ALL'); setCatInStockOnly(false); setCatPage(1); }}
                            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" /> Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={catMacro}
                        onChange={(e) => { setCatMacro(e.target.value); setCatPage(1); }}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        <option value="ALL">Semua Kategori</option>
                        {MACRO_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <select
                        value={catColor}
                        onChange={(e) => { setCatColor(e.target.value); setCatPage(1); }}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        <option value="ALL">Semua Warna</option>
                        {COLOR_KEYS.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <label className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center gap-2 cursor-pointer font-semibold text-xs">
                        <input
                          type="checkbox"
                          checked={catInStockOnly}
                          onChange={(e) => { setCatInStockOnly(e.target.checked); setCatPage(1); }}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>Hanya Stok Tersedia (&gt; 0)</span>
                      </label>
                    </div>
                  </div>
                  {loadingHeavy && !heavy ? (
                    <div className="p-8 text-center text-slate-500">Memuat katalog analisa...</div>
                  ) : (
                    <>
                      {/* NATIVE MOBILE APP LIST (< md) */}
                      <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                        {catSlice.map((c) => (
                          <div key={`m-cat-${c.sku}`} className="px-3.5 py-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-xs text-slate-900 dark:text-white leading-snug">
                                  {c.product_name}{' '}
                                  {c.variant && c.variant !== 'Default' && (
                                    <span className="font-mono text-[11px] text-slate-500">({c.variant})</span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{c.sku}</span>
                                  <span> · {c.macro_category} · {c.color_group}</span>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-[10px] text-slate-400">Stok</div>
                                <div className="font-mono tabular-nums font-extrabold text-xs text-slate-900 dark:text-white">
                                  {formatNum(c.tot_stock)}
                                </div>
                                {(c.tot_dispatched_in || 0) > 0 && (
                                  <div className="font-mono text-[9.5px] font-bold text-indigo-600 dark:text-indigo-400">
                                    +{formatNum(c.tot_dispatched_in)} OTW
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[11px]">
                              <div className="flex items-center justify-between">
                                <span className="text-slate-400">Jual 30 Hr</span>
                                <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-200">{formatNum(c.tot_sales_l30)}</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-slate-400">Jual YTD</span>
                                <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">{formatNum(c.tot_sales_ytd)}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* DESKTOP TABLE (>= md) */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full min-w-[720px] text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                              <SortableTh label="SKU" colKey="sku" sortState={catSort} defaultDir="asc" onSort={(k, d) => { setCatSort(toggleSort(catSort.key, catSort.dir, k, d)); setCatPage(1); }} />
                              <SortableTh label="Produk & Varian" colKey="product_name" sortState={catSort} defaultDir="asc" onSort={(k, d) => { setCatSort(toggleSort(catSort.key, catSort.dir, k, d)); setCatPage(1); }} />
                              <th className="p-2.5">Kategori / Warna</th>
                              <SortableTh label="Total Stok" colKey="tot_stock" align="right" sortState={catSort} onSort={(k, d) => { setCatSort(toggleSort(catSort.key, catSort.dir, k, d)); setCatPage(1); }} />
                              <SortableTh label="Jual 30 Hr" colKey="tot_sales_l30" align="right" sortState={catSort} onSort={(k, d) => { setCatSort(toggleSort(catSort.key, catSort.dir, k, d)); setCatPage(1); }} />
                              <SortableTh label="Jual YTD" colKey="tot_sales_ytd" align="right" sortState={catSort} onSort={(k, d) => { setCatSort(toggleSort(catSort.key, catSort.dir, k, d)); setCatPage(1); }} />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {catSlice.map((c) => (
                              <tr key={c.sku} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="p-2.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">{c.sku}</td>
                                <td className="p-2.5 font-semibold">{c.product_name} <span className="text-slate-400">({c.variant})</span></td>
                                <td className="p-2.5 text-[11px] text-slate-500">{c.macro_category} · {c.color_group}</td>
                                <td className="p-2.5 text-right font-mono font-bold">
                                  <div>{formatNum(c.tot_stock)}</div>
                                  {(c.tot_dispatched_in || 0) > 0 && (
                                    <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                                      +{formatNum(c.tot_dispatched_in)} OTW
                                    </div>
                                  )}
                                </td>
                                <td className="p-2.5 text-right font-mono">{formatNum(c.tot_sales_l30)}</td>
                                <td className="p-2.5 text-right font-mono font-bold text-emerald-600">{formatNum(c.tot_sales_ytd)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <PaginationBar page={catPage} totalPages={catTotalPages} onChange={setCatPage} />
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 6. PAPERBAG */}
          {subTab === 'paperbag' && (() => {
            const pb = core.paperbag_analysis;
            const alert = pb.gudang_production_alert;
            const qPb = pbSearch.trim().toLowerCase();
            const pbRowsFiltered = (pb.outlet_analysis || []).filter((r: any) => {
              if (pbHideClosed && r.is_closed) return false;
              if (pbCluster !== 'ALL' && r.cluster !== pbCluster) return false;
              if (pbStatus === 'CRITICAL_WARN' && !r.status.includes('Kritis') && !r.status.includes('Waspada')) return false;
              if (pbStatus === 'NEED_SEND' && !(Number(r.recommended_allocation) > 0)) return false;
              if (pbStatus === 'SAFE' && !r.status.includes('Aman')) return false;
              if (qPb && !String(r.outlet || '').toLowerCase().includes(qPb) && !String(r.cluster || '').toLowerCase().includes(qPb)) return false;
              return true;
            });
            const pbRowsSorted = sortByKey(pbRowsFiltered, pbSort.key, pbSort.dir, (r: any, k) => {
              if (k === 'outlet') return r.outlet || '';
              if (k === 'status') return r.status || '';
              return Number(r[k]) || 0;
            });
            return (
              <div className="space-y-3">
                <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${alert.is_production_needed ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30' : 'border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30'}`}>
                  <div>
                    <div className="font-extrabold text-sm">
                      Gudang Logistik: {formatNum(pb.gudang_ready_stock.total)} pcs (Kecil {formatNum(pb.gudang_ready_stock.kecil)} · Besar {formatNum(pb.gudang_ready_stock.besar)})
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Pemakaian nasional ~<b>{alert.total_daily_usage}/hari</b> · Ketahanan stok gudang: <b>{alert.gudang_doc_days} hari</b> · Rekomendasi produksi buffer 60 hari: <b>{formatNum(alert.rec_prod_total)} pcs</b> ({formatNum(alert.rec_prod_kecil)} Kecil + {formatNum(alert.rec_prod_besar)} Besar)
                      {(pb.paperbag_dispatched_active_qty || 0) > 0 && (
                        <>
                          {' '}· Paperbag OTW Aktif (&le;21 hr):{' '}
                          <button
                            type="button"
                            onClick={() => setSubTab('dispatched')}
                            className="font-mono font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            +{formatNum(pb.paperbag_dispatched_active_qty)} pcs
                          </button>{' '}
                          (sudah dihitung ke stok efektif)
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => exportPaperbagAllocationCsv(pbRowsSorted)}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Ekspor CSV Paperbag
                  </button>
                </div>

                {/* Lead Time Editor */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-600 dark:text-slate-300">Lead Time Kirim (Hari):</span>
                    {Object.entries(leadTimes).map(([cl, days]) => (
                      <label key={cl} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                        <span className="font-semibold">{cl}</span>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={days}
                          onChange={(e) => setLeadTimes((prev) => ({ ...prev, [cl]: Math.max(1, Number(e.target.value) || 1) }))}
                          className="w-12 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono text-center"
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveConfigAndRecompute}
                    disabled={savingConfig}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {savingConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Simpan & Hitung Ulang
                  </button>
                </div>

                {/* Paperbag Filter Bar */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-center">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pbSearch}
                      onChange={(e) => setPbSearch(e.target.value)}
                      placeholder="Cari outlet / kota..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    />
                  </div>
                  <select value={pbCluster} onChange={(e) => setPbCluster(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Cluster</option>
                    {clusterList.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={pbStatus} onChange={(e) => setPbStatus(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                    <option value="ALL">Semua Status</option>
                    <option value="CRITICAL_WARN">Kritis &amp; Waspada</option>
                    <option value="NEED_SEND">Perlu Kirim (&gt; 0)</option>
                    <option value="SAFE">Aman</option>
                  </select>
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center gap-2 cursor-pointer font-semibold text-xs">
                      <input
                        type="checkbox"
                        checked={pbHideClosed}
                        onChange={(e) => setPbHideClosed(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Sembunyikan Tutup</span>
                    </label>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">{pbRowsSorted.length} outlet</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden md:overflow-x-auto">
                  {/* NATIVE MOBILE APP LIST (< md) */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {pbRowsSorted.map((row: any) => (
                      <div key={`m-pb-${row.outlet}`} className="px-3.5 py-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-slate-900 dark:text-white truncate">{row.outlet}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {row.cluster} · LT {row.lead_time} hr · Pakai {row.daily_usage}/hr
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{row.status}</div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-500">
                              Cov: <strong className="text-slate-900 dark:text-white">{row.days_of_coverage >= 999 ? '∞' : `${row.days_of_coverage} hr`}</strong>
                            </div>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[11px]">
                          <div>
                            <div className="text-[10px] text-slate-400">Kecil</div>
                            <div className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">{formatNum(row.stock_kecil)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">Besar</div>
                            <div className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">{formatNum(row.stock_besar)}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-slate-400">Total{(row.otw_total || 0) > 0 ? ' / Eff' : ''}</div>
                            <div className="font-mono tabular-nums font-extrabold text-slate-900 dark:text-white">
                              {formatNum(row.total_stock)}
                            </div>
                            {(row.otw_total || 0) > 0 && (
                              <div className="font-mono text-[9.5px] font-bold text-indigo-600 dark:text-indigo-400">
                                +{formatNum(row.otw_total)} OTW ({formatNum(row.effective_total)})
                              </div>
                            )}
                          </div>
                        </div>
                        {row.recommended_allocation > 0 && (
                          <div className="flex items-center justify-between text-[11px] pt-0.5">
                            <span className="text-slate-500 font-semibold">Rekomendasi Kirim</span>
                            <span className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                              {formatNum(row.recommended_allocation)} (K:{row.recommended_kecil} / B:{row.recommended_besar})
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <table className="hidden md:table w-full min-w-[820px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                        <SortableTh label="Outlet & Cluster" colKey="outlet" sortState={pbSort} defaultDir="asc" onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                        <SortableTh label="Kecil" colKey="stock_kecil" align="right" sortState={pbSort} onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                        <SortableTh label="Besar" colKey="stock_besar" align="right" sortState={pbSort} onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                        <SortableTh label="Total" colKey="total_stock" align="right" sortState={pbSort} onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                        <SortableTh label="OTW / Efektif" colKey="effective_total" align="right" sortState={pbSort} onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                        <SortableTh label="Pakai/Hr" colKey="daily_usage" align="right" sortState={pbSort} onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                        <SortableTh label="Coverage" colKey="days_of_coverage" align="right" sortState={pbSort} defaultDir="asc" onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                        <SortableTh label="Status" colKey="status" sortState={pbSort} defaultDir="asc" onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                        <SortableTh label="Rekomendasi Kirim" colKey="recommended_allocation" align="right" sortState={pbSort} onSort={(k, d) => setPbSort(toggleSort(pbSort.key, pbSort.dir, k, d))} />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pbRowsSorted.map((row: any) => (
                        <tr key={row.outlet}>
                          <td className="p-2.5">
                            <div className="font-bold">{row.outlet}</div>
                            <div className="text-[10px] text-slate-500">{row.cluster} · LT {row.lead_time} hr</div>
                          </td>
                          <td className="p-2.5 text-right font-mono">{formatNum(row.stock_kecil)}</td>
                          <td className="p-2.5 text-right font-mono">{formatNum(row.stock_besar)}</td>
                          <td className="p-2.5 text-right font-mono font-bold">{formatNum(row.total_stock)}</td>
                          <td className="p-2.5 text-right font-mono">
                            {(row.otw_total || 0) > 0 ? (
                              <div>
                                <div className="font-bold text-indigo-600 dark:text-indigo-400">+{formatNum(row.otw_total)} OTW</div>
                                <div className="text-[10px] text-slate-500">Eff {formatNum(row.effective_total)}</div>
                              </div>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono">{row.daily_usage}</td>
                          <td className="p-2.5 text-right font-mono font-bold">{row.days_of_coverage >= 999 ? '∞' : `${row.days_of_coverage} hr`}</td>
                          <td className="p-2.5 font-semibold">{row.status}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {row.recommended_allocation > 0 ? `${formatNum(row.recommended_allocation)} (K:${row.recommended_kecil} / B:${row.recommended_besar})` : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* 7. TREN & PERFORMA */}
          {subTab === 'analytics' && (() => {
            const qPerf = perfSearch.trim().toLowerCase();
            const perfFiltered = (core.outlet_performance || []).filter((o: any) => {
              const cfg = effectiveStoreConfig[o.outlet];
              if (perfType === 'FISIK_AKTIF' && !(cfg?.type === 'Fisik' && cfg?.status !== 'CLOSED')) return false;
              if (perfType === 'ONLINE' && cfg?.type !== 'Online') return false;
              if (perfType === 'TUTUP' && cfg?.status !== 'CLOSED') return false;
              if (perfCluster !== 'ALL' && o.cluster !== perfCluster) return false;
              if (qPerf && !String(o.outlet || '').toLowerCase().includes(qPerf) && !String(o.cluster || '').toLowerCase().includes(qPerf)) return false;
              return true;
            });
            const perfSorted = sortByKey(perfFiltered, perfSort.key, perfSort.dir, (o: any, k) => {
              if (k === 'outlet') return o.outlet || '';
              if (k === 'healthy') return o.health?.healthy || 0;
              if (k === 'overstock_dead') return (o.health?.overstock || 0) + (o.health?.dead || 0);
              if (k === 'stockout') return o.health?.stockout || 0;
              return Number(o[k]) || 0;
            });
            const perfClusters = Array.from(new Set((core.outlet_performance || []).map((o: any) => o.cluster).filter(Boolean))).sort();
            const curYr = core.metadata.current_year || Number((core.metadata.reference_date || '').slice(0, 4)) || 2026;
            const prvYr = core.metadata.prev_year || curYr - 1;
            const useRolling90 = core.distribution_analytics?.summary?.ranking_basis === 'rolling_90d';
            return (
              <div className="space-y-4">
                <MonthlyTrendChart
                  monthlyTrend={core.monthly_trend || []}
                  referenceDate={freshnessInfo.outMax || core.metadata.reference_date}
                  showValue={showValue}
                  prevYear={prvYr}
                  currentYear={curYr}
                />

                <TopOutletsBarCard
                  outletPerformance={core.outlet_performance || []}
                  showValue={showValue}
                  prevYear={prvYr}
                  currentYear={curYr}
                  useRolling90d={useRolling90}
                />

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-3.5 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                    <div>
                      <div className="font-extrabold">Performa Penjualan Outlet &amp; Kesehatan SKU ({perfSorted.length})</div>
                      <div className="text-[11px] text-slate-500">
                        {curYr} YTD berjalan s/d {formatIsoDateShort(freshnessInfo.outMax)}. Growth YoY membandingkan <b>periode sama tahun lalu (SPLY)</b> — bukan 12 bulan penuh {prvYr}.
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full lg:w-auto">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={perfSearch}
                          onChange={(e) => setPerfSearch(e.target.value)}
                          placeholder="Cari outlet..."
                          className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                      <select value={perfType} onChange={(e) => setPerfType(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                        <option value="ALL">Semua Outlet</option>
                        <option value="FISIK_AKTIF">Toko Fisik Aktif</option>
                        <option value="ONLINE">Channel Online</option>
                        <option value="TUTUP">Tutup / Non-Aktif</option>
                      </select>
                      <select value={perfCluster} onChange={(e) => setPerfCluster(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                        <option value="ALL">Semua Cluster</option>
                        {perfClusters.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                  </div>
                  {/* NATIVE MOBILE APP LIST (< md) */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {perfSorted.map((o: any) => {
                      const growthVal = Number(o.growth_qty) || 0;
                      return (
                        <div key={`m-perf-${o.outlet}`} className="px-3.5 py-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                                <span className="truncate">{o.outlet}</span>
                                {effectiveStoreConfig[o.outlet]?.isAutoDetected && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-[9px] font-extrabold shrink-0">BARU</span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">{o.cluster}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className={`font-mono tabular-nums font-extrabold text-xs ${growthVal >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                {growthVal > 0 ? `+${growthVal}%` : `${growthVal}%`}
                              </div>
                              <div className="text-[10px] text-slate-400">Growth Qty</div>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[11px]">
                            <div className="text-center">
                              <div className="text-[10px] text-slate-400">30 Hr / 90 Hr</div>
                              <div className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">{formatNum(o.qty_30d)} / {formatNum(o.qty_90d)}</div>
                            </div>
                            <div className="text-center">
                              <div className="text-[10px] text-slate-400">{prvYr} (12 Bln)</div>
                              <div className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">{formatNum(o.qty_2025)}</div>
                            </div>
                            <div className="text-center">
                              <div className="text-[10px] text-slate-400">{curYr} YTD</div>
                              <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatNum(o.qty_2026)}</div>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-0.5">
                            <span className="text-emerald-700 dark:text-emerald-400">
                              OK/Fresh: <strong>{o.health?.healthy || 0}/{o.health?.fresh || 0}</strong>
                            </span>
                            <span className="text-amber-700 dark:text-amber-400">
                              Over/Dead: <strong>{o.health?.overstock || 0}/{o.health?.dead || 0}</strong>
                            </span>
                            <span className="text-rose-600 font-bold">
                              SO: {o.health?.stockout || 0}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* DESKTOP TABLE (>= md) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                          <SortableTh label="Outlet" colKey="outlet" sortState={perfSort} defaultDir="asc" onSort={(k, d) => setPerfSort(toggleSort(perfSort.key, perfSort.dir, k, d))} />
                          <SortableTh label={`Jual ${prvYr} (12 Bln)`} colKey="qty_2025" align="right" sortState={perfSort} onSort={(k, d) => setPerfSort(toggleSort(perfSort.key, perfSort.dir, k, d))} />
                          <SortableTh label="30 Hr / 90 Hr" colKey="qty_90d" align="right" sortState={perfSort} onSort={(k, d) => setPerfSort(toggleSort(perfSort.key, perfSort.dir, k, d))} />
                          <SortableTh label={`Jual ${curYr} (YTD)`} colKey="qty_2026" align="right" sortState={perfSort} onSort={(k, d) => setPerfSort(toggleSort(perfSort.key, perfSort.dir, k, d))} />
                          <SortableTh label="Growth YoY (SPLY)" colKey="growth_qty" align="right" sortState={perfSort} onSort={(k, d) => setPerfSort(toggleSort(perfSort.key, perfSort.dir, k, d))} />
                          <SortableTh label="Healthy (incl. Fresh)" colKey="healthy" align="center" sortState={perfSort} onSort={(k, d) => setPerfSort(toggleSort(perfSort.key, perfSort.dir, k, d))} />
                          <SortableTh label="Overstock / Dead" colKey="overstock_dead" align="center" sortState={perfSort} onSort={(k, d) => setPerfSort(toggleSort(perfSort.key, perfSort.dir, k, d))} />
                          <SortableTh label="Stockout" colKey="stockout" align="center" sortState={perfSort} onSort={(k, d) => setPerfSort(toggleSort(perfSort.key, perfSort.dir, k, d))} />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {perfSorted.map((o: any) => {
                          const growthVal = Number(o.growth_qty) || 0;
                          return (
                            <tr key={o.outlet}>
                              <td className="p-2.5">
                                <div className="font-bold flex items-center gap-1.5">
                                  <span>{o.outlet}</span>
                                  {effectiveStoreConfig[o.outlet]?.isAutoDetected && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-[9px] font-extrabold">BARU</span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500">{o.cluster}</div>
                              </td>
                              <td className="p-2.5 text-right font-mono">{formatNum(o.qty_2025)}</td>
                              <td className="p-2.5 text-right font-mono text-indigo-600 dark:text-indigo-400">
                                {formatNum(o.qty_30d)} <span className="text-slate-400">/</span> {formatNum(o.qty_90d)}
                              </td>
                              <td className="p-2.5 text-right font-mono font-bold">{formatNum(o.qty_2026)}</td>
                              <td className="p-2.5 text-right font-mono" title={o.qty_prev_sply != null ? `Periode sama ${prvYr}: ${formatNum(o.qty_prev_sply)} pcs` : undefined}>
                                <div className={`font-bold ${growthVal >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                  {growthVal > 0 ? `+${growthVal}%` : `${growthVal}%`}
                                </div>
                                {o.qty_prev_sply != null && (
                                  <div className="text-[10px] text-slate-400">SPLY: {formatNum(o.qty_prev_sply)}</div>
                                )}
                              </td>
                            <td className="p-2.5 text-center font-mono text-emerald-700 dark:text-emerald-400">
                              {o.health?.healthy || 0} / {o.health?.fresh || 0}
                            </td>
                            <td className="p-2.5 text-center font-mono text-amber-700 dark:text-amber-400">
                              {o.health?.overstock || 0} / {o.health?.dead || 0}
                            </td>
                            <td className="p-2.5 text-center font-mono font-bold text-rose-600">
                              {o.health?.stockout || 0}
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 8. SETUP TOKO & DATA */}
          {subTab === 'stores' && (() => {
            const qSt = storeSearch.trim().toLowerCase();
            const storeEntries = Object.values(effectiveStoreConfig)
              .filter((cfg) => {
                if (storeFilter === 'AUTO_DETECTED' && !cfg.isAutoDetected) return false;
                if (storeFilter === 'ACTIVE' && cfg.status !== 'ACTIVE') return false;
                if (storeFilter === 'CLOSED' && cfg.status !== 'CLOSED') return false;
                if (['Fisik', 'Online', 'Gudang'].includes(storeFilter) && cfg.type !== storeFilter) return false;
                if (qSt && !cfg.name.toLowerCase().includes(qSt) && !cfg.cluster.toLowerCase().includes(qSt)) return false;
                return true;
              })
              .sort((a, b) => {
                if (Boolean(a.isAutoDetected) !== Boolean(b.isAutoDetected)) return a.isAutoDetected ? -1 : 1;
                if (a.type !== b.type) return a.type === 'Fisik' ? -1 : a.type === 'Online' ? 0 : 1;
                if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
                return a.name.localeCompare(b.name, 'id');
              });

            const qPk = packSearch.trim().toLowerCase();
            const packFiltered = sourcePacks.filter((p) => {
              if (packTypeFilter !== 'ALL' && p.pack_type !== packTypeFilter) return false;
              if (qPk && !p.id.toLowerCase().includes(qPk) && !String(p.file_name || '').toLowerCase().includes(qPk) && !p.period_key.toLowerCase().includes(qPk)) return false;
              return true;
            });
            const packSorted = sortByKey(packFiltered, packSort.key, packSort.dir, (p, k) => {
              if (k === 'row_count' || k === 'compressed_bytes' || k === 'raw_bytes') return Number(p[k]) || 0;
              return String((p as any)[k] || '');
            });

            return (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-extrabold">Status, Cluster & Tipe Outlet ({storeEntries.length})</div>
                      <div className="text-[11px] text-slate-500">
                        Outlet baru dari CSV DealPOS terdeteksi otomatis (<span className="font-bold text-indigo-600">BARU</span>). Anda bebas mengubah tipe, cluster kota, atau status Aktif/Tutup lalu klik <b>Simpan &amp; Hitung Ulang</b>.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {userIsAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(ANALYTICS_SUPABASE_C_SQL);
                            onShowToast('Skrip SQL Supabase C disalin', 'success');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Salin SQL
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleSaveConfigAndRecompute}
                        disabled={savingConfig}
                        className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {savingConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        Simpan & Hitung Ulang
                      </button>
                    </div>
                  </div>

                  <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={storeSearch}
                      onChange={(e) => setStoreSearch(e.target.value)}
                      placeholder="Cari nama outlet / kota..."
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 w-52"
                    />
                    <select value={storeFilter} onChange={(e) => setStoreFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                      <option value="ALL">Semua Outlet</option>
                      <option value="AUTO_DETECTED">Baru Terdeteksi Otomatis</option>
                      <option value="ACTIVE">Status: AKTIF</option>
                      <option value="CLOSED">Status: TUTUP</option>
                      <option value="Fisik">Tipe: Toko Fisik</option>
                      <option value="Online">Tipe: Online</option>
                      <option value="Gudang">Tipe: Gudang / Internal</option>
                    </select>
                  </div>

                  <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                    {storeEntries.map((cfg) => {
                      const isClosed = cfg.status === 'CLOSED';
                      const clusterOptions = Array.from(new Set([...KNOWN_CLUSTERS, cfg.cluster].filter(Boolean)));
                      return (
                        <div
                          key={cfg.name}
                          className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold truncate flex items-center gap-1.5">
                                <span className="truncate">{cfg.name}</span>
                                {cfg.isAutoDetected && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-[9px] font-extrabold shrink-0">BARU</span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setStoreConfig((prev) => ({
                                  ...effectiveStoreConfig,
                                  ...prev,
                                  [cfg.name]: { ...cfg, status: isClosed ? 'ACTIVE' : 'CLOSED' },
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold shrink-0 cursor-pointer ${
                                isClosed
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              }`}
                            >
                              {isClosed ? 'TUTUP' : 'AKTIF'}
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                            <select
                              value={cfg.type}
                              onChange={(e) =>
                                setStoreConfig((prev) => ({
                                  ...effectiveStoreConfig,
                                  ...prev,
                                  [cfg.name]: { ...cfg, type: e.target.value as 'Fisik' | 'Online' | 'Gudang' },
                                }))
                              }
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                            >
                              <option value="Fisik">Fisik</option>
                              <option value="Online">Online</option>
                              <option value="Gudang">Gudang</option>
                            </select>
                            <select
                              value={cfg.cluster}
                              onChange={(e) =>
                                setStoreConfig((prev) => ({
                                  ...effectiveStoreConfig,
                                  ...prev,
                                  [cfg.name]: { ...cfg, cluster: e.target.value },
                                }))
                              }
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                            >
                              {clusterOptions.map((cl) => (
                                <option key={cl} value={cl}>{cl}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-extrabold">
                      Arsip Paket Bulanan Terkompres di Supabase C ({packSorted.length} / {sourcePacks.length} paket)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={packSearch}
                        onChange={(e) => setPackSearch(e.target.value)}
                        placeholder="Cari periode / file..."
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 w-44"
                      />
                      <select value={packTypeFilter} onChange={(e) => setPackTypeFilter(e.target.value)} className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                        <option value="ALL">Semua Tipe</option>
                        <option value="inventory">Inventory</option>
                        <option value="outbound">Outbound</option>
                        <option value="transfer">Transfer</option>
                      </select>
                    </div>
                  </div>
                  {packSorted.length === 0 ? (
                    <div className="p-4 text-center text-slate-400">
                      Tidak ada paket bulanan yang cocok dengan filter.
                    </div>
                  ) : (
                    <div className="max-h-96 overflow-y-auto md:overflow-x-auto">
                      {/* NATIVE MOBILE APP LIST (< md) */}
                      <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                        {packSorted.map((p) => {
                          const s = p.summary_json || {};
                          const rangeStr =
                            p.pack_type === 'inventory'
                              ? 'Snapshot Stok Saat Ini'
                              : s.minDate && s.maxDate
                                ? `${formatIsoDateShort(s.minDate)} – ${formatIsoDateShort(s.maxDate)}`
                                : '-';
                          return (
                            <div key={`m-pack-${p.id}`} className="px-3.5 py-3 space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-mono font-bold text-xs text-slate-900 dark:text-white truncate">{p.id}</div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    <span className="uppercase font-bold text-slate-700 dark:text-slate-300">{p.pack_type}</span>
                                    <span> · </span>
                                    <span className="font-mono">{p.period_key}</span>
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="font-mono tabular-nums font-bold text-xs text-emerald-600">
                                    {(p.compressed_bytes / 1024).toFixed(1)} KB
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-400">
                                    {(p.raw_bytes / 1024 / 1024).toFixed(2)} MB
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                <span className="font-mono truncate">{rangeStr}</span>
                                <span className="font-mono tabular-nums shrink-0">{formatNum(p.row_count)} baris</span>
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Update: {formatIsoDateTime(p.updated_at)}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <table className="hidden md:table w-full min-w-[780px] text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                            <SortableTh label="ID Paket" colKey="id" sortState={packSort} defaultDir="asc" onSort={(k, d) => setPackSort(toggleSort(packSort.key, packSort.dir, k, d))} />
                            <SortableTh label="Tipe" colKey="pack_type" sortState={packSort} defaultDir="asc" onSort={(k, d) => setPackSort(toggleSort(packSort.key, packSort.dir, k, d))} />
                            <SortableTh label="Periode" colKey="period_key" sortState={packSort} onSort={(k, d) => setPackSort(toggleSort(packSort.key, packSort.dir, k, d))} />
                            <th className="p-2.5">Rentang Data</th>
                            <SortableTh label="Terakhir Diupdate" colKey="updated_at" sortState={packSort} onSort={(k, d) => setPackSort(toggleSort(packSort.key, packSort.dir, k, d))} />
                            <SortableTh label="Baris" colKey="row_count" align="right" sortState={packSort} onSort={(k, d) => setPackSort(toggleSort(packSort.key, packSort.dir, k, d))} />
                            <SortableTh label="CSV Mentah" colKey="raw_bytes" align="right" sortState={packSort} onSort={(k, d) => setPackSort(toggleSort(packSort.key, packSort.dir, k, d))} />
                            <SortableTh label="Gzip Cloud" colKey="compressed_bytes" align="right" sortState={packSort} onSort={(k, d) => setPackSort(toggleSort(packSort.key, packSort.dir, k, d))} />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {packSorted.map((p) => {
                            const s = p.summary_json || {};
                            const rangeStr =
                              p.pack_type === 'inventory'
                                ? 'Snapshot Stok Saat Ini'
                                : s.minDate && s.maxDate
                                  ? `${formatIsoDateShort(s.minDate)} – ${formatIsoDateShort(s.maxDate)}`
                                  : '-';
                            return (
                              <tr key={p.id}>
                                <td className="p-2.5 font-mono font-bold">{p.id}</td>
                                <td className="p-2.5 uppercase font-bold">{p.pack_type}</td>
                                <td className="p-2.5 font-mono">{p.period_key}</td>
                                <td className="p-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">{rangeStr}</td>
                                <td className="p-2.5 text-[11px] text-slate-500">{formatIsoDateTime(p.updated_at)}</td>
                                <td className="p-2.5 text-right font-mono">{formatNum(p.row_count)}</td>
                                <td className="p-2.5 text-right font-mono">{(p.raw_bytes / 1024 / 1024).toFixed(2)} MB</td>
                                <td className="p-2.5 text-right font-mono font-bold text-emerald-600">{(p.compressed_bytes / 1024).toFixed(1)} KB</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </>
      )}

      {basisItem && (
        <BalancingSkuBasisModal
          item={basisItem}
          snapshotMeta={meta}
          showValue={showValue}
          onClose={() => setBasisItem(null)}
        />
      )}

      {showUploadModal && (
        <BalancingUploadModal
          actorName={actorName}
          sourcePacks={sourcePacks}
          onClose={() => setShowUploadModal(false)}
          onSuccess={(payload) => {
            setShowUploadModal(false);
            setMeta(payload.meta);
            setCore(payload.core);
            setHeavy(payload.heavy);
            fetchAnalyticsSourcePacks().then(setSourcePacks).catch(() => {});
            onShowToast(payload.summaryMsg, 'success');
          }}
        />
      )}
    </div>
  );
};

const PaginationBar: React.FC<{
  page: number;
  totalPages: number;
  onChange: (next: number) => void;
}> = ({ page, totalPages, onChange }) => {
  if (totalPages <= 1) return null;
  return (
    <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
      <span className="text-slate-500">Halaman {page} / {totalPages}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
        >
          Sebelumnya
        </button>
        <button
          type="button"
          onClick={() => onChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
};

const SortableTh: React.FC<{
  label: string;
  colKey: string;
  sortState: { key: string; dir: SortDir };
  onSort: (key: string, defaultDir: SortDir) => void;
  defaultDir?: SortDir;
  align?: 'left' | 'right' | 'center';
}> = ({ label, colKey, sortState, onSort, defaultDir = 'desc', align = 'left' }) => {
  const active = sortState.key === colKey;
  const Icon = !active ? ArrowUpDown : sortState.dir === 'asc' ? ArrowUp : ArrowDown;
  const alignCls = align === 'right' ? 'text-right justify-end' : align === 'center' ? 'text-center justify-center' : 'text-left justify-start';
  return (
    <th className={`p-2.5 ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : ''}`}>
      <button
        type="button"
        onClick={() => onSort(colKey, defaultDir)}
        className={`inline-flex items-center gap-1 font-bold hover:text-slate-900 dark:hover:text-white cursor-pointer select-none ${active ? 'text-indigo-600 dark:text-indigo-400' : ''} ${alignCls}`}
      >
        <span>{label}</span>
        <Icon className="w-3 h-3 shrink-0" />
      </button>
    </th>
  );
};

const RecSortSelect: React.FC<{
  value: { key: RecSortKey; dir: SortDir };
  showValue?: boolean;
  onChange: (next: { key: RecSortKey; dir: SortDir }) => void;
}> = ({ value, showValue = false, onChange }) => {
  const encoded = `${value.key}:${value.dir}`;
  return (
    <select
      value={encoded}
      onChange={(e) => {
        const [k, d] = e.target.value.split(':');
        onChange({ key: (k as RecSortKey) || 'default', dir: (d as SortDir) || 'desc' });
      }}
      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
      title="Urutkan hasil"
    >
      <option value="default:desc">Urut: Prioritas Sistem</option>
      <option value="qty:desc">Urut: Qty Terbanyak</option>
      <option value="qty:asc">Urut: Qty Terkecil</option>
      <option value="days:desc">Urut: Umur Stok Terlama</option>
      <option value="days:asc">Urut: Umur Stok Terbaru</option>
      <option value="sku:asc">Urut: SKU A–Z</option>
      <option value="donor:asc">Urut: Sumber A–Z</option>
      <option value="receiver:asc">Urut: Tujuan A–Z</option>
    </select>
  );
};

const RatioTable: React.FC<{ title: string; rows: any[] }> = ({ title, rows }) => {
  const [sortState, setSortState] = useState<{ key: string; dir: SortDir }>({ key: 'stock_qty', dir: 'desc' });
  const sortedRows = useMemo(
    () =>
      sortByKey(rows, sortState.key, sortState.dir, (r: any, k) =>
        k === 'name' ? String(r.name || '') : Number(r[k]) || 0
      ),
    [rows, sortState]
  );
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden md:overflow-x-auto">
      <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 font-extrabold border-b border-slate-200 dark:border-slate-800">
        {title}
      </div>
      {/* NATIVE MOBILE APP LIST (< md) */}
      <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {sortedRows.map((r) => (
          <div key={`m-ratio-${r.name}`} className="px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-xs text-slate-900 dark:text-white truncate">{r.name}</span>
              <span className={`font-mono tabular-nums font-extrabold text-xs shrink-0 ${r.ratio > 1.3 ? 'text-rose-600' : r.ratio < 0.7 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {r.ratio}x
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Stok</span>
                <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                  {formatNum(r.stock_qty)} <span className="text-slate-400">({r.stock_pct}%)</span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Jual</span>
                <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                  {formatNum(r.sales_qty)} <span className="text-slate-400">({r.sales_pct}%)</span>
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <table className="hidden md:table w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
            <SortableTh label="Grup" colKey="name" sortState={sortState} defaultDir="asc" onSort={(k, d) => setSortState(toggleSort(sortState.key, sortState.dir, k, d))} />
            <SortableTh label="Stok" colKey="stock_qty" align="right" sortState={sortState} onSort={(k, d) => setSortState(toggleSort(sortState.key, sortState.dir, k, d))} />
            <SortableTh label="% Stok" colKey="stock_pct" align="right" sortState={sortState} onSort={(k, d) => setSortState(toggleSort(sortState.key, sortState.dir, k, d))} />
            <SortableTh label="Jual" colKey="sales_qty" align="right" sortState={sortState} onSort={(k, d) => setSortState(toggleSort(sortState.key, sortState.dir, k, d))} />
            <SortableTh label="% Jual" colKey="sales_pct" align="right" sortState={sortState} onSort={(k, d) => setSortState(toggleSort(sortState.key, sortState.dir, k, d))} />
            <SortableTh label="Rasio" colKey="ratio" align="right" sortState={sortState} onSort={(k, d) => setSortState(toggleSort(sortState.key, sortState.dir, k, d))} />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {sortedRows.map((r) => (
            <tr key={r.name}>
              <td className="p-2.5 font-bold">{r.name}</td>
              <td className="p-2.5 text-right font-mono">{formatNum(r.stock_qty)}</td>
              <td className="p-2.5 text-right font-mono">{r.stock_pct}%</td>
              <td className="p-2.5 text-right font-mono">{formatNum(r.sales_qty)}</td>
              <td className="p-2.5 text-right font-mono">{r.sales_pct}%</td>
              <td className={`p-2.5 text-right font-mono font-bold ${r.ratio > 1.3 ? 'text-rose-600' : r.ratio < 0.7 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {r.ratio}x
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const RecommendationSection: React.FC<{
  title: string;
  rows: BalancingRecommendation[];
  page: number;
  setPage: (p: number) => void;
  viewMode: 'table' | 'card';
  showValue?: boolean;
  searchValue: string;
  onSearchChange: (v: string) => void;
  searchPlaceholder: string;
  sortState: { key: RecSortKey; dir: SortDir };
  onSortSelectChange: (next: { key: RecSortKey; dir: SortDir }) => void;
  onSortChange: (key: RecSortKey) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  filterGrid: React.ReactNode;
  filterColsClass: string;
  onInspect: (item: BalancingRecommendation) => void;
  onExport: () => void;
}> = ({
  title,
  rows,
  page,
  setPage,
  viewMode,
  showValue = false,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  sortState,
  onSortSelectChange,
  onSortChange,
  hasActiveFilters,
  onResetFilters,
  filterGrid,
  filterColsClass,
  onInspect,
  onExport,
}) => {
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const slice = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalQty = useMemo(() => rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0), [rows]);
  const uniqueSkus = useMemo(() => new Set(rows.map((r) => r.sku)).size, [rows]);

  return (
    <div className="space-y-2.5">
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
        {/* Row 1: Search + Sort + Reset + Export */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="relative flex-1 min-w-[200px] md:max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="h-9 flex items-stretch">
              <RecSortSelect value={sortState} showValue={showValue} onChange={onSortSelectChange} />
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExport}
              disabled={rows.length === 0}
              className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV DealPOS ({formatNum(totalQty)} pcs)</span>
            </button>
          </div>
        </div>

        {/* Row 2: Precision Equal-Height Filter Grid */}
        <div className={`grid ${filterColsClass} gap-2 pt-2 border-t border-slate-100 dark:border-slate-800`}>
          {filterGrid}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold">
          <span>{title}</span>
          <span className="font-mono text-slate-500">{formatNum(rows.length)} rute · {formatNum(uniqueSkus)} SKU</span>
        </div>

        {slice.length === 0 ? (
          <div className="py-10 text-center text-slate-400">Tidak ada rekomendasi untuk filter saat ini.</div>
        ) : viewMode === 'table' ? (
          <div>
            {/* NATIVE MOBILE APP LIST (< md) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {slice.map((r, idx) => (
                <div
                  key={`m-rec-${r.sku}_${r.donor_outlet}_${r.receiver_outlet}_${idx}`}
                  onClick={() => onInspect(r)}
                  className="px-3.5 py-3 space-y-2 active:bg-slate-50 dark:active:bg-slate-800/50 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-slate-900 dark:text-white leading-snug">
                        {r.product_name}{' '}
                        {r.variant && r.variant !== 'Default' && (
                          <span className="font-mono text-[11px] text-slate-500">({r.variant})</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{r.sku}</span>
                        {r.macro_category && <span> · {r.macro_category}</span>}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono tabular-nums font-black text-xs shrink-0">
                      {r.quantity} pcs
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-400">Sumber (Donor)</div>
                      <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{formatOutletDisplay(r.donor_outlet).main}</div>
                      <div className="text-[10px] text-slate-500 truncate">{formatOutletDisplay(r.donor_outlet).tag || r.donor_cluster} · {r.donor_age_estimated ? `${r.donor_age_capped_by_release ? '≤' : '>'} ${r.donor_days_on_shelf}` : r.donor_days_on_shelf} hr</div>
                    </div>
                    <div className="min-w-0 text-right">
                      <div className="text-[10px] text-slate-400">Tujuan (Receiver)</div>
                      <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{formatOutletDisplay(r.receiver_outlet).main}</div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {formatOutletDisplay(r.receiver_outlet).tag || r.receiver_cluster}
                        {(r.basis?.receiver?.dispatched_in || 0) > 0 && (
                          <span className="ml-1 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            +{r.basis.receiver.dispatched_in} OTW
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-0.5">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{r.priority}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-2">{r.reason}</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onInspect(r); }}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Basis</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* DESKTOP TABLE (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[860px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <SortableTh label="SKU & Produk" colKey="sku" sortState={sortState} defaultDir="asc" onSort={(k) => onSortChange(k as RecSortKey)} />
                    <SortableTh label="Sumber (Donor)" colKey="donor" sortState={sortState} defaultDir="asc" onSort={(k) => onSortChange(k as RecSortKey)} />
                    <SortableTh label="Tujuan (Receiver)" colKey="receiver" sortState={sortState} defaultDir="asc" onSort={(k) => onSortChange(k as RecSortKey)} />
                    <SortableTh label="Qty" colKey="qty" align="center" sortState={sortState} onSort={(k) => onSortChange(k as RecSortKey)} />
                    <SortableTh label="Prioritas & Umur Stok" colKey="days" sortState={sortState} onSort={(k) => onSortChange(k as RecSortKey)} />
                    <th className="p-2.5 text-right">Analisa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {slice.map((r, idx) => (
                    <tr
                      key={`${r.sku}_${r.donor_outlet}_${r.receiver_outlet}_${idx}`}
                      onClick={() => onInspect(r)}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="p-2.5">
                        <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{r.sku}</div>
                        <div className="font-semibold text-slate-900 dark:text-white">{r.product_name} ({r.variant})</div>
                        <div className="text-[10px] text-slate-500">
                          {r.macro_category}
                        </div>
                      </td>
                      <td className="p-2.5">
                        {(() => {
                          const dDisp = formatOutletDisplay(r.donor_outlet);
                          return (
                            <>
                              <div className="font-bold">{dDisp.main}</div>
                              <div className="flex flex-wrap items-center gap-1 mt-0.5 text-[10px] text-slate-500">
                                {dDisp.tag ? (
                                  <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${dDisp.tagCls}`}>{dDisp.tag}</span>
                                ) : (
                                  <span>{r.donor_cluster}</span>
                                )}
                                <span title={r.donor_age_basis || undefined}>· {r.donor_age_estimated ? `${r.donor_age_capped_by_release ? '≤' : '>'} ${r.donor_days_on_shelf}` : r.donor_days_on_shelf} hr</span>
                              </div>
                            </>
                          );
                        })()}
                      </td>
                      <td className="p-2.5">
                        {(() => {
                          const rDisp = formatOutletDisplay(r.receiver_outlet);
                          const otw = r.basis?.receiver?.dispatched_in || 0;
                          return (
                            <>
                              <div className="font-bold">{rDisp.main}</div>
                              <div className="flex flex-wrap items-center gap-1 mt-0.5 text-[10px] text-slate-500">
                                {rDisp.tag ? (
                                  <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${rDisp.tagCls}`}>{rDisp.tag}</span>
                                ) : (
                                  <span>{r.receiver_cluster}</span>
                                )}
                                {otw > 0 && (
                                  <span className="px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-[9px]">
                                    +{otw} OTW
                                  </span>
                                )}
                              </div>
                            </>
                          );
                        })()}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono font-black">
                          {r.quantity}
                        </span>
                      </td>
                      <td className="p-2.5 max-w-xs">
                        <div className="font-bold text-[11px]">{r.priority}</div>
                        <div className="text-[11px] text-slate-500 line-clamp-2">{r.reason}</div>
                      </td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onInspect(r); }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Basis
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {slice.map((r, idx) => (
              <div
                key={`${r.sku}_${r.donor_outlet}_${r.receiver_outlet}_${idx}`}
                onClick={() => onInspect(r)}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{r.sku}</span>
                  <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-mono font-bold">{r.quantity} pcs</span>
                </div>
                <div className="font-bold text-slate-900 dark:text-white">{r.product_name} ({r.variant})</div>
                <div className="text-[11px] font-semibold flex flex-wrap items-center gap-1">
                  <span>{formatOutletDisplay(r.donor_outlet).main}</span>
                  {formatOutletDisplay(r.donor_outlet).tag && (
                    <span className={`px-1 py-0.2 rounded border text-[9px] font-bold ${formatOutletDisplay(r.donor_outlet).tagCls}`}>
                      {formatOutletDisplay(r.donor_outlet).tag}
                    </span>
                  )}
                  <span className="text-slate-400">→</span>
                  <span>{formatOutletDisplay(r.receiver_outlet).main}</span>
                  {formatOutletDisplay(r.receiver_outlet).tag && (
                    <span className={`px-1 py-0.2 rounded border text-[9px] font-bold ${formatOutletDisplay(r.receiver_outlet).tagCls}`}>
                      {formatOutletDisplay(r.receiver_outlet).tag}
                    </span>
                  )}
                  {(r.basis?.receiver?.dispatched_in || 0) > 0 && (
                    <span className="px-1 py-0.2 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-[9px]">
                      +{r.basis.receiver.dispatched_in} OTW
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 line-clamp-2">{r.reason}</div>
              </div>
            ))}
          </div>
        )}
        <PaginationBar page={page} totalPages={totalPages} onChange={setPage} />
      </div>
    </div>
  );
};
