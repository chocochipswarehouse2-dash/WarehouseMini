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
} from 'lucide-react';
import { UserSession } from '../../types';
import { getUserPersonName } from '../../utils/userResolver';
import { isSuperadmin } from '../../services/permissions';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import {
  AnalyticsStoreConfigEntry,
  BalancingCoreSnapshot,
  BalancingHeavySnapshot,
  BalancingRecommendation,
  CLUSTERS,
  DEFAULT_ANALYTICS_STORE_CONFIG,
  DEFAULT_PAPERBAG_LEAD_TIMES,
  MACRO_CATS,
  ONLINE_CHANNELS,
  RETAIL_OUTLETS,
  exportPaperbagAllocationCsv,
  exportRecommendationsToDealposCsv,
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
  | 'pull'
  | 'mapping'
  | 'paperbag'
  | 'analytics'
  | 'stores';

type CompPeriod = 'tw' | 'lw' | 'l30' | 'l60' | 'mtd' | 'ytd';

const PAGE_SIZE = 50;
const formatIdr = (v: unknown) => `Rp ${Math.round(Number(v) || 0).toLocaleString('id-ID')}`;
const formatNum = (v: unknown) => Math.round(Number(v) || 0).toLocaleString('id-ID');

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
  const [balPage, setBalPage] = useState(1);

  const [repSearch, setRepSearch] = useState('');
  const [repCluster, setRepCluster] = useState('ALL');
  const [repReceiver, setRepReceiver] = useState('ALL');
  const [repCategory, setRepCategory] = useState('ALL');
  const [repPage, setRepPage] = useState(1);

  const [pullSearch, setPullSearch] = useState('');
  const [pullCluster, setPullCluster] = useState('ALL');
  const [pullDonor, setPullDonor] = useState('ALL');
  const [pullPriority, setPullPriority] = useState('ALL');
  const [pullPage, setPullPage] = useState(1);

  const [matrixStore, setMatrixStore] = useState('NASIONAL');
  const [catSearch, setCatSearch] = useState('');
  const [catPage, setCatPage] = useState(1);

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

  // Lazy load Tier 2 Heavy (Replenish MP + 6,897 SKU Catalog) only when user opens those tabs
  useEffect(() => {
    if ((subTab === 'replenish_mp' || subTab === 'mapping') && meta && !heavy && !loadingHeavy) {
      setLoadingHeavy(true);
      fetchBalancingHeavy(meta, false)
        .then((res) => setHeavy(res))
        .catch((err: any) => onShowToast(err?.message || 'Gagal memuat katalog analisa', 'error'))
        .finally(() => setLoadingHeavy(false));
    }
  }, [subTab, meta, heavy, loadingHeavy, onShowToast]);

  // Filtered Inter-Store Recommendations
  const filteredBal = useMemo(() => {
    const list = core?.interstore_recommendations || [];
    const q = balSearch.trim().toLowerCase();
    return list.filter((r) => {
      if (balCluster !== 'ALL' && r.donor_cluster !== balCluster && r.receiver_cluster !== balCluster) return false;
      if (balDonor !== 'ALL' && r.donor_outlet !== balDonor) return false;
      if (balReceiver !== 'ALL' && r.receiver_outlet !== balReceiver) return false;
      if (balCategory !== 'ALL' && r.macro_category !== balCategory) return false;
      if (!q) return true;
      return (
        r.sku.toLowerCase().includes(q) ||
        r.product_name.toLowerCase().includes(q) ||
        r.donor_outlet.toLowerCase().includes(q) ||
        r.receiver_outlet.toLowerCase().includes(q)
      );
    });
  }, [core, balSearch, balCluster, balDonor, balReceiver, balCategory]);

  // Filtered Replenish MP Recommendations
  const filteredRep = useMemo(() => {
    const list = heavy?.replenish_mp_recommendations || [];
    const q = repSearch.trim().toLowerCase();
    return list.filter((r) => {
      if (repCluster !== 'ALL' && r.receiver_cluster !== repCluster) return false;
      if (repReceiver !== 'ALL' && r.receiver_outlet !== repReceiver) return false;
      if (repCategory !== 'ALL' && r.macro_category !== repCategory) return false;
      if (!q) return true;
      return (
        r.sku.toLowerCase().includes(q) ||
        r.product_name.toLowerCase().includes(q) ||
        r.receiver_outlet.toLowerCase().includes(q)
      );
    });
  }, [heavy, repSearch, repCluster, repReceiver, repCategory]);

  // Filtered Pull to Online Recommendations
  const filteredPull = useMemo(() => {
    const list = core?.pull_recommendations || [];
    const q = pullSearch.trim().toLowerCase();
    return list.filter((r) => {
      if (pullCluster !== 'ALL' && r.donor_cluster !== pullCluster) return false;
      if (pullDonor !== 'ALL' && r.donor_outlet !== pullDonor) return false;
      if (pullPriority !== 'ALL' && !r.priority.toLowerCase().includes(pullPriority.toLowerCase())) return false;
      if (!q) return true;
      return (
        r.sku.toLowerCase().includes(q) ||
        r.product_name.toLowerCase().includes(q) ||
        r.donor_outlet.toLowerCase().includes(q)
      );
    });
  }, [core, pullSearch, pullCluster, pullDonor, pullPriority]);

  // Filtered Active Catalog (Tier 2 Heavy)
  const filteredCatalog = useMemo(() => {
    const list = heavy?.active_catalog || [];
    const q = catSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.sku.toLowerCase().includes(q) ||
        c.product_name.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [heavy, catSearch]);

  const handleSaveConfigAndRecompute = async () => {
    setSavingConfig(true);
    try {
      const res = await recomputeBalancingWithCurrentConfig(storeConfig, leadTimes, actorName, (msg) =>
        onShowToast(msg, 'info')
      );
      if (res) {
        setMeta(res.meta);
        setCore(res.core);
        setHeavy(res.heavy);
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
  const clusterList = useMemo(
    () => Array.from(new Set(Object.values(CLUSTERS).filter((c) => ['Jabodetabek', 'Surabaya', 'Bandung', 'Medan', 'Pontianak'].includes(c)))),
    []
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
            Balancing Stock & Analisa Intelligence
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {core ? (
              <>
                Referensi data: <b>{core.metadata.reference_date || '-'}</b> · Diperbarui:{' '}
                <b>{core.last_updated}</b> · Storage Terkompres:{' '}
                <span className="font-mono font-bold">
                  {(((meta?.core_bytes || 0) + (meta?.heavy_bytes || 0) + (meta?.history_bytes || 0)) / 1024).toFixed(0)} KB
                </span>
              </>
            ) : (
              'Belum ada snapshot analisa di Supabase C. Unggah file CSV DealPOS atau JSON snapshot dari Tools.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-md cursor-pointer ${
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
              className={`p-1.5 rounded-md cursor-pointer ${
                viewMode === 'card'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-500'
              }`}
              title="Mode Kartu"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadAllCore(true)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan</span>
          </button>

          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload / Update Data</span>
          </button>
        </div>
      </div>

      {!core ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <Database className="w-10 h-10 text-indigo-600 mx-auto" />
          <div className="text-sm font-extrabold text-slate-900 dark:text-white">
            Supabase C Siap — Data Analisa Belum Diisi
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Klik <b>Upload / Update Data</b> untuk mengunggah CSV DealPOS (Inventory, Outbound, Transfer) atau mengimpor <code>balancing_analytics_data.json</code> dari Tools.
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
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[11px] font-bold text-slate-500">Mutasi Antar Toko</div>
              <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatNum(summary?.interstore_qty)} pcs{' '}
                <span className="text-xs font-semibold text-slate-400">({formatNum(summary?.interstore_lines)} brs)</span>
              </div>
              <div className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400">
                {formatIdr(summary?.interstore_value)}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[11px] font-bold text-slate-500">Replenish MP → Toko</div>
              <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatNum(summary?.replenish_mp_qty)} pcs{' '}
                <span className="text-xs font-semibold text-slate-400">({formatNum(summary?.replenish_mp_lines)} brs)</span>
              </div>
              <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                {formatIdr(summary?.replenish_mp_value)}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[11px] font-bold text-slate-500">Tarik ke Online</div>
              <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatNum(summary?.pull_qty)} pcs{' '}
                <span className="text-xs font-semibold text-slate-400">({formatNum(summary?.pull_lines)} brs)</span>
              </div>
              <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                {formatIdr(summary?.pull_value)}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[11px] font-bold text-slate-500">Omzet Jualan Tahun Ini</div>
              <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatNum(core.metadata.total_sales_2026?.qty)} pcs
              </div>
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                {formatIdr(core.metadata.total_sales_2026?.amount)}
              </div>
            </div>
          </div>

          {/* 8 Sub-Tabs */}
          <MobileExpandingTabs<BalancingSubTab>
            ariaLabel="Navigasi Modul Balancing & Analisa"
            activeId={subTab}
            onChange={setSubTab}
            expandOnMobile={false}
            items={[
              { id: 'balancing', label: 'Mutasi Antar Toko', shortLabel: 'Mutasi', icon: ArrowRightLeft, badge: core.interstore_recommendations.length },
              { id: 'replenish_mp', label: 'Replenish MP', shortLabel: 'Replenish', icon: PackagePlus, badge: summary?.replenish_mp_lines ?? 0 },
              { id: 'pull', label: 'Tarik ke Online', shortLabel: 'Tarik Online', icon: SendToBack, badge: core.pull_recommendations.length },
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
              onInspect={setBasisItem}
              onExport={() =>
                exportRecommendationsToDealposCsv(
                  `DealPOS_InterStore_Balancing_${new Date().toISOString().slice(0, 10)}.csv`,
                  filteredBal
                )
              }
              filters={
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={balSearch}
                      onChange={(e) => { setBalSearch(e.target.value); setBalPage(1); }}
                      placeholder="Cari SKU / produk / toko..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <select value={balCluster} onChange={(e) => { setBalCluster(e.target.value); setBalPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="ALL">Semua Cluster</option>
                    {clusterList.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={balDonor} onChange={(e) => { setBalDonor(e.target.value); setBalPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="ALL">Semua Donor</option>
                    {RETAIL_OUTLETS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select value={balReceiver} onChange={(e) => { setBalReceiver(e.target.value); setBalPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="ALL">Semua Tujuan</option>
                    {RETAIL_OUTLETS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select value={balCategory} onChange={(e) => { setBalCategory(e.target.value); setBalPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="ALL">Semua Kategori</option>
                    {MACRO_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              }
            />
          )}

          {/* 2. REPLENISH MP */}
          {subTab === 'replenish_mp' && (
            loadingHeavy && !heavy ? (
              <div className="py-12 flex items-center justify-center gap-2 text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                <span>Mengunduh tier data Replenish MP (~180 KB Gzip)...</span>
              </div>
            ) : (
              <RecommendationSection
                title="Replenish Stok dari Marketplace ke Toko Fisik"
                rows={filteredRep}
                page={repPage}
                setPage={setRepPage}
                viewMode={viewMode}
                onInspect={setBasisItem}
                onExport={() =>
                  exportRecommendationsToDealposCsv(
                    `DealPOS_Replenish_from_Marketplace_${new Date().toISOString().slice(0, 10)}.csv`,
                    filteredRep
                  )
                }
                filters={
                  <div className="flex flex-wrap items-center gap-2 flex-1">
                    <div className="relative flex-1 min-w-[180px] max-w-xs">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={repSearch}
                        onChange={(e) => { setRepSearch(e.target.value); setRepPage(1); }}
                        placeholder="Cari SKU / produk / toko tujuan..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <select value={repCluster} onChange={(e) => { setRepCluster(e.target.value); setRepPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                      <option value="ALL">Semua Cluster</option>
                      {clusterList.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select value={repReceiver} onChange={(e) => { setRepReceiver(e.target.value); setRepPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                      <option value="ALL">Semua Toko Tujuan</option>
                      {RETAIL_OUTLETS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                    <select value={repCategory} onChange={(e) => { setRepCategory(e.target.value); setRepPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                      <option value="ALL">Semua Kategori</option>
                      {MACRO_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                }
              />
            )
          )}

          {/* 3. TARIK KE ONLINE */}
          {subTab === 'pull' && (
            <RecommendationSection
              title="Tarik Stok ke Marketplace (Online Hub)"
              rows={filteredPull}
              page={pullPage}
              setPage={setPullPage}
              viewMode={viewMode}
              onInspect={setBasisItem}
              onExport={() =>
                exportRecommendationsToDealposCsv(
                  `DealPOS_Pull_to_Marketplace_${new Date().toISOString().slice(0, 10)}.csv`,
                  filteredPull
                )
              }
              filters={
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pullSearch}
                      onChange={(e) => { setPullSearch(e.target.value); setPullPage(1); }}
                      placeholder="Cari SKU / produk / toko asal..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <select value={pullCluster} onChange={(e) => { setPullCluster(e.target.value); setPullPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="ALL">Semua Cluster</option>
                    {clusterList.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={pullDonor} onChange={(e) => { setPullDonor(e.target.value); setPullPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="ALL">Semua Outlet Asal</option>
                    {RETAIL_OUTLETS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <select value={pullPriority} onChange={(e) => { setPullPriority(e.target.value); setPullPage(1); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="ALL">Semua Prioritas</option>
                    <option value="Urgent">Urgent Online Restock</option>
                    <option value="Toko Tutup">Toko Tutup</option>
                    <option value="Broken">Broken Size</option>
                    <option value="Dead Stock">Dead Stock</option>
                  </select>
                </div>
              }
            />
          )}

          {/* 4. KOMPOSISI STORE */}
          {subTab === 'inventory_intelligence' && (() => {
            const storeComp = core.store_inventory_composition?.[compStore];
            const salesField = `sales_${compPeriod}`;
            const totSalesField = `total_sales_${compPeriod}`;
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={compStore}
                      onChange={(e) => setCompStore(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                    >
                      {[...RETAIL_OUTLETS, ...ONLINE_CHANNELS].map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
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
                  </div>
                  {storeComp && (
                    <div className="flex flex-wrap gap-3 font-bold">
                      <span>Total Stok: <b className="font-mono text-indigo-600">{formatNum(storeComp.total_stock)} pcs</b></span>
                      <span>Nilai Stok: <b className="font-mono">{formatIdr(storeComp.total_value)}</b></span>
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
                            <th className="p-2.5">Kategori</th>
                            <th className="p-2.5 text-right">Stok</th>
                            <th className="p-2.5 text-right">% Stok</th>
                            <th className="p-2.5 text-right">Jual</th>
                            <th className="p-2.5 text-right">WoW</th>
                            <th className="p-2.5 text-right">WOS</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {Object.values<any>(storeComp.categories || {}).map((c) => (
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
                            <th className="p-2.5">Grup Warna</th>
                            <th className="p-2.5 text-right">Stok</th>
                            <th className="p-2.5 text-right">% Stok</th>
                            <th className="p-2.5 text-right">Jual</th>
                            <th className="p-2.5 text-right">WoW</th>
                            <th className="p-2.5 text-right">WOS</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {Object.values<any>(storeComp.colors || {}).map((c) => (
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
                  <div className="font-extrabold">Rasio Porsi Stok vs Kontribusi Penjualan</div>
                  <select
                    value={matrixStore}
                    onChange={(e) => setMatrixStore(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    <option value="NASIONAL">Nasional (Semua Outlet)</option>
                    {Object.keys(core.store_mappings || {}).map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <RatioTable title="Matriks Kategori" rows={catRows} />
                  <RatioTable title="Matriks Grup Warna" rows={colRows} />
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-extrabold">Katalog Produk Jualan ({formatNum(filteredCatalog.length)} SKU)</div>
                    <input
                      type="text"
                      value={catSearch}
                      onChange={(e) => { setCatSearch(e.target.value); setCatPage(1); }}
                      placeholder="Cari SKU / nama produk..."
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 w-60"
                    />
                  </div>
                  {loadingHeavy && !heavy ? (
                    <div className="p-8 text-center text-slate-500">Memuat katalog analisa...</div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[720px] text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                              <th className="p-2.5">SKU</th>
                              <th className="p-2.5">Produk & Varian</th>
                              <th className="p-2.5">Kategori / Warna</th>
                              <th className="p-2.5 text-right">Harga</th>
                              <th className="p-2.5 text-right">Total Stok</th>
                              <th className="p-2.5 text-right">Jual 30 Hr</th>
                              <th className="p-2.5 text-right">Jual YTD</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {catSlice.map((c) => (
                              <tr key={c.sku} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="p-2.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">{c.sku}</td>
                                <td className="p-2.5 font-semibold">{c.product_name} <span className="text-slate-400">({c.variant})</span></td>
                                <td className="p-2.5 text-[11px] text-slate-500">{c.macro_category} · {c.color_group}</td>
                                <td className="p-2.5 text-right font-mono">{formatIdr(c.price)}</td>
                                <td className="p-2.5 text-right font-mono font-bold">{formatNum(c.tot_stock)}</td>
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
            return (
              <div className="space-y-3">
                <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${alert.is_production_needed ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30' : 'border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30'}`}>
                  <div>
                    <div className="font-extrabold text-sm">
                      Gudang Logistik: {formatNum(pb.gudang_ready_stock.total)} pcs (Kecil {formatNum(pb.gudang_ready_stock.kecil)} · Besar {formatNum(pb.gudang_ready_stock.besar)})
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Pemakaian nasional ~<b>{alert.total_daily_usage}/hari</b> · Ketahanan stok gudang: <b>{alert.gudang_doc_days} hari</b> · Rekomendasi produksi buffer 60 hari: <b>{formatNum(alert.rec_prod_total)} pcs</b> ({formatNum(alert.rec_prod_kecil)} Kecil + {formatNum(alert.rec_prod_besar)} Besar)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => exportPaperbagAllocationCsv(pb.outlet_analysis || [])}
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

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                        <th className="p-2.5">Outlet & Cluster</th>
                        <th className="p-2.5 text-right">Kecil</th>
                        <th className="p-2.5 text-right">Besar</th>
                        <th className="p-2.5 text-right">Total</th>
                        <th className="p-2.5 text-right">Pakai/Hr</th>
                        <th className="p-2.5 text-right">Coverage</th>
                        <th className="p-2.5">Status</th>
                        <th className="p-2.5 text-right">Rekomendasi Kirim</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(pb.outlet_analysis || []).map((row: any) => (
                        <tr key={row.outlet}>
                          <td className="p-2.5">
                            <div className="font-bold">{row.outlet}</div>
                            <div className="text-[10px] text-slate-500">{row.cluster} · LT {row.lead_time} hr</div>
                          </td>
                          <td className="p-2.5 text-right font-mono">{formatNum(row.stock_kecil)}</td>
                          <td className="p-2.5 text-right font-mono">{formatNum(row.stock_besar)}</td>
                          <td className="p-2.5 text-right font-mono font-bold">{formatNum(row.total_stock)}</td>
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
            const maxTrendAmt = Math.max(
              1,
              ...(core.monthly_trend || []).flatMap((m) => [m.amt_2025, m.amt_2026])
            );
            return (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="font-extrabold text-sm">Tren Penjualan Bulanan (Tahun Ini vs Tahun Lalu)</div>
                    <div className="flex items-center gap-3 text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 inline-block" /> 2026</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600 inline-block" /> 2025</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-2 pt-2">
                    {(core.monthly_trend || []).map((m) => {
                      const h26 = Math.max(3, Math.round((m.amt_2026 / maxTrendAmt) * 100));
                      const h25 = Math.max(3, Math.round((m.amt_2025 / maxTrendAmt) * 100));
                      return (
                        <div key={m.month} className="flex flex-col items-center gap-1">
                          <div className="h-28 w-full flex items-end justify-center gap-1">
                            <div
                              className="w-2.5 rounded-t bg-slate-300 dark:bg-slate-600"
                              style={{ height: `${h25}%` }}
                              title={`2025: ${formatNum(m.qty_2025)} pcs (${formatIdr(m.amt_2025)})`}
                            />
                            <div
                              className="w-2.5 rounded-t bg-indigo-600"
                              style={{ height: `${h26}%` }}
                              title={`2026: ${formatNum(m.qty_2026)} pcs (${formatIdr(m.amt_2026)})`}
                            />
                          </div>
                          <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300">{m.month_name}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                  <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 font-extrabold border-b border-slate-200 dark:border-slate-800">
                    Performa Outlet & Kesehatan SKU
                  </div>
                  <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                        <th className="p-2.5">Outlet</th>
                        <th className="p-2.5 text-right">2025 Qty</th>
                        <th className="p-2.5 text-right">2026 Qty</th>
                        <th className="p-2.5 text-right">2026 Omzet</th>
                        <th className="p-2.5 text-right">Growth</th>
                        <th className="p-2.5 text-center">Healthy / Fresh</th>
                        <th className="p-2.5 text-center">Overstock / Dead</th>
                        <th className="p-2.5 text-center">Stockout</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(core.outlet_performance || []).map((o: any) => (
                        <tr key={o.outlet}>
                          <td className="p-2.5">
                            <div className="font-bold">{o.outlet}</div>
                            <div className="text-[10px] text-slate-500">{o.cluster}</div>
                          </td>
                          <td className="p-2.5 text-right font-mono">{formatNum(o.qty_2025)}</td>
                          <td className="p-2.5 text-right font-mono font-bold">{formatNum(o.qty_2026)}</td>
                          <td className="p-2.5 text-right font-mono">{formatIdr(o.amt_2026)}</td>
                          <td className={`p-2.5 text-right font-mono font-bold ${o.growth_amt >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {o.growth_amt > 0 ? `+${o.growth_amt}%` : `${o.growth_amt}%`}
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
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* 8. SETUP TOKO & DATA */}
          {subTab === 'stores' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold">Status Outlet Toko (Aktif vs Tutup)</div>
                    <div className="text-[11px] text-slate-500">
                      Toko berstatus Tutup tidak menerima kiriman baru & stok sisanya otomatis direkomendasikan ditarik ke Online Hub.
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

                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {Object.values(storeConfig).map((cfg) => {
                    const isClosed = cfg.status === 'CLOSED';
                    return (
                      <div
                        key={cfg.name}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">{cfg.name}</div>
                          <div className="text-[10px] text-slate-500">{cfg.type} · {cfg.cluster}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setStoreConfig((prev) => ({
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
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 font-extrabold">
                  Arsip Paket Bulanan Terkompres di Supabase C ({sourcePacks.length} paket)
                </div>
                {sourcePacks.length === 0 ? (
                  <div className="p-4 text-center text-slate-400">
                    Belum ada paket bulanan diunggah (snapshot seeded langsung atau siap menerima CSV bulanan).
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-80">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                          <th className="p-2.5">ID Paket</th>
                          <th className="p-2.5">Tipe</th>
                          <th className="p-2.5">Periode</th>
                          <th className="p-2.5 text-right">Baris Agregasi</th>
                          <th className="p-2.5 text-right">CSV Mentah</th>
                          <th className="p-2.5 text-right">Gzip Cloud</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {sourcePacks.map((p) => (
                          <tr key={p.id}>
                            <td className="p-2.5 font-mono font-bold">{p.id}</td>
                            <td className="p-2.5 uppercase font-bold">{p.pack_type}</td>
                            <td className="p-2.5 font-mono">{p.period_key}</td>
                            <td className="p-2.5 text-right font-mono">{formatNum(p.row_count)}</td>
                            <td className="p-2.5 text-right font-mono">{(p.raw_bytes / 1024 / 1024).toFixed(2)} MB</td>
                            <td className="p-2.5 text-right font-mono font-bold text-emerald-600">{(p.compressed_bytes / 1024).toFixed(1)} KB</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {basisItem && (
        <BalancingSkuBasisModal
          item={basisItem}
          snapshotMeta={meta}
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

const RatioTable: React.FC<{ title: string; rows: any[] }> = ({ title, rows }) => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
    <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 font-extrabold border-b border-slate-200 dark:border-slate-800">
      {title}
    </div>
    <table className="w-full text-left border-collapse text-xs">
      <thead>
        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
          <th className="p-2.5">Grup</th>
          <th className="p-2.5 text-right">Stok</th>
          <th className="p-2.5 text-right">% Stok</th>
          <th className="p-2.5 text-right">Jual</th>
          <th className="p-2.5 text-right">% Jual</th>
          <th className="p-2.5 text-right">Rasio</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => (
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

const RecommendationSection: React.FC<{
  title: string;
  rows: BalancingRecommendation[];
  page: number;
  setPage: (p: number) => void;
  viewMode: 'table' | 'card';
  filters: React.ReactNode;
  onInspect: (item: BalancingRecommendation) => void;
  onExport: () => void;
}> = ({ title, rows, page, setPage, viewMode, filters, onInspect, onExport }) => {
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const slice = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalQty = useMemo(() => rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0), [rows]);

  return (
    <div className="space-y-2.5">
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
        {filters}
        <button
          type="button"
          onClick={onExport}
          disabled={rows.length === 0}
          className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>CSV DealPOS ({formatNum(totalQty)} pcs)</span>
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold">
          <span>{title}</span>
          <span className="font-mono text-slate-500">{formatNum(rows.length)} baris</span>
        </div>

        {slice.length === 0 ? (
          <div className="py-10 text-center text-slate-400">Tidak ada rekomendasi untuk filter saat ini.</div>
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="p-2.5">SKU & Produk</th>
                  <th className="p-2.5">Sumber (Donor)</th>
                  <th className="p-2.5">Tujuan (Receiver)</th>
                  <th className="p-2.5 text-center">Qty</th>
                  <th className="p-2.5">Prioritas & Alasan</th>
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
                      <div className="text-[10px] text-slate-500">{r.macro_category} · {formatIdr(r.price)}</div>
                    </td>
                    <td className="p-2.5">
                      <div className="font-bold">{r.donor_outlet}</div>
                      <div className="text-[10px] text-slate-500">{r.donor_cluster} · {r.donor_days_on_shelf} hr</div>
                    </td>
                    <td className="p-2.5">
                      <div className="font-bold">{r.receiver_outlet}</div>
                      <div className="text-[10px] text-slate-500">{r.receiver_cluster}</div>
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
                <div className="text-[11px] font-semibold">{r.donor_outlet} → {r.receiver_outlet}</div>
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
