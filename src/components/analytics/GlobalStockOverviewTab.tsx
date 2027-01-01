import React, { useMemo, useState } from 'react';
import {
  Boxes,
  Search,
  Download,
  RotateCcw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Truck,
  Info,
} from 'lucide-react';
import {
  GlobalStockGroupKey,
  GlobalStockOverview,
  exportGlobalStockCsv,
} from '../../utils/balancingAnalyticsEngine';
import { partialSearchMatch } from '../../utils/sortUtils';
import { ResponsiveSelect } from '../common/ResponsiveSelect';

interface GlobalStockOverviewTabProps {
  data?: GlobalStockOverview | null;
  categoryMapping?: Array<{ name: string; stock_qty: number; stock_pct: number; sales_qty: number; sales_pct: number; ratio: number }>;
  colorMapping?: Array<{ name: string; stock_qty: number; stock_pct: number; sales_qty: number; sales_pct: number; ratio: number }>;
  viewMode: 'table' | 'card';
  onOpenDispatched?: () => void;
  onRequestRecompute?: () => void;
}

type SortDir = 'asc' | 'desc';

const formatNum = (v: unknown) => Math.round(Number(v) || 0).toLocaleString('id-ID');

function groupBarClass(key: GlobalStockGroupKey | 'dispatched_otw'): string {
  switch (key) {
    case 'wh2_buffer':
      return 'bg-indigo-600';
    case 'wh1_online':
      return 'bg-sky-500';
    case 'store_active':
      return 'bg-emerald-500';
    case 'bazaar_closed':
      return 'bg-amber-500';
    case 'internal_wh':
      return 'bg-slate-400 dark:bg-slate-500';
    case 'dispatched_otw':
      return 'bg-violet-500';
    default:
      return 'bg-slate-400';
  }
}

function groupBadgeClass(key: GlobalStockGroupKey): string {
  switch (key) {
    case 'wh2_buffer':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800';
    case 'wh1_online':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
    case 'store_active':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'bazaar_closed':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export const GlobalStockOverviewTab: React.FC<GlobalStockOverviewTabProps> = ({
  data,
  categoryMapping = [],
  colorMapping = [],
  viewMode,
  onOpenDispatched,
  onRequestRecompute,
}) => {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [clusterFilter, setClusterFilter] = useState<string>('ALL');
  const [sortState, setSortState] = useState<{ key: string; dir: SortDir }>({ key: 'effective_stock', dir: 'desc' });

  const clusterOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of data?.locations || []) if (r.cluster) s.add(r.cluster);
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'id'));
  }, [data?.locations]);

  const filteredLocations = useMemo(() => {
    const list = data?.locations || [];
    const q = search.trim();
    const filtered = list.filter((r) => {
      if (groupFilter !== 'ALL' && r.group !== groupFilter) return false;
      if (clusterFilter !== 'ALL' && r.cluster !== clusterFilter) return false;
      if (q && !partialSearchMatch(q, r.outlet, r.cluster, r.group_label)) return false;
      return true;
    });
    const mult = sortState.dir === 'asc' ? 1 : -1;
    return filtered.slice().sort((a, b) => {
      switch (sortState.key) {
        case 'outlet':
          return a.outlet.localeCompare(b.outlet, 'id') * mult;
        case 'static_stock':
          return (a.static_stock - b.static_stock) * mult;
        case 'dispatched_in':
          return (a.dispatched_in - b.dispatched_in) * mult;
        case 'sku_count':
          return (a.sku_count - b.sku_count) * mult;
        case 'share_of_global_pct':
          return (a.share_of_global_pct - b.share_of_global_pct) * mult;
        case 'effective_stock':
        default:
          return (a.effective_stock - b.effective_stock) * mult;
      }
    });
  }, [data?.locations, search, groupFilter, clusterFilter, sortState]);

  const toggleSort = (key: string, defaultDir: SortDir = 'desc') => {
    setSortState((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: defaultDir }
    );
  };

  const renderSortIcon = (key: string) => {
    if (sortState.key !== key) return <ArrowUpDown className="w-3 h-3 opacity-35 shrink-0" />;
    return sortState.dir === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-indigo-600 shrink-0" />
    ) : (
      <ArrowUp className="w-3 h-3 text-indigo-600 shrink-0" />
    );
  };

  if (!data) {
    return (
      <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
        <Boxes className="w-8 h-8 text-indigo-600 mx-auto" />
        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
          Ringkasan Total Stok Global Belum Tersedia
        </div>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Jalankan hitung ulang snapshot untuk menampilkan total stok global beserta pemetaan stok per hub, cluster kota, store, bazaar, dan gudang internal.
        </p>
        {onRequestRecompute && (
          <button
            type="button"
            onClick={onRequestRecompute}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
          >
            Hitung Ulang Data Sekarang
          </button>
        )}
      </div>
    );
  }

  const wh2Grp = data.groups.find((g) => g.key === 'wh2_buffer');
  const wh1Grp = data.groups.find((g) => g.key === 'wh1_online');
  const storeGrp = data.groups.find((g) => g.key === 'store_active');
  const hubTotal = (wh2Grp?.qty || 0) + (wh1Grp?.qty || 0);
  const totalCatQty = Math.max(1, categoryMapping.reduce((s, c) => s + (Number(c.stock_qty) || 0), 0));
  const totalColQty = Math.max(1, colorMapping.reduce((s, c) => s + (Number(c.stock_qty) || 0), 0));
  const hasActiveFilter = Boolean(search || groupFilter !== 'ALL' || clusterFilter !== 'ALL');

  return (
    <div className="space-y-3">
      {/* 1. Executive 4-Col KPI Strip (100% Qty-Only) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Total Stok Global Efektif</div>
            <div className="text-lg font-black font-mono text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {formatNum(data.total_global_effective_qty)} pcs
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              Fisik {formatNum(data.total_static_positive_qty)} + OTW {formatNum(data.total_dispatched_active_qty)} · {formatNum(data.total_unique_skus_in_stock)} SKU
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Gudang Pusat (Hub Ready)</div>
            <div className="text-lg font-black font-mono text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {formatNum(hubTotal)} pcs
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              WH 2: {formatNum(wh2Grp?.qty)} · WH 1: {formatNum(wh1Grp?.qty)}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Store Fisik Aktif ({storeGrp?.outlet_count || 0})</div>
            <div className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
              {formatNum(storeGrp?.qty)} pcs
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              +{formatNum(storeGrp?.dispatched_in)} OTW = {formatNum(storeGrp?.effective_qty)} eff
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenDispatched}
            className="p-3.5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-semibold text-violet-700 dark:text-violet-400 flex items-center justify-between gap-1">
              <span>Dispatched (OTW &le; 21 Hr)</span>
              <Truck className="w-3.5 h-3.5 shrink-0" />
            </div>
            <div className="text-lg font-black font-mono text-violet-700 dark:text-violet-300 mt-0.5 tabular-nums">
              {formatNum(data.total_dispatched_active_qty)} pcs
            </div>
            <div className="text-[11px] text-slate-500">Klik untuk lihat detail produk OTW</div>
          </button>
        </div>
      </div>

      {/* 2. Peta Proporsi 100% (Stacked Bar + 6 Clickable Group Tiles) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Pemetaan Proporsi Stok Global (100% Efektif)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Seluruh produk jualan (tidak termasuk paperbag/non-jualan). Klik grup untuk memfilter tabel lokasi di bawah.
            </p>
          </div>
          {groupFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setGroupFilter('ALL')}
              className="h-7 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
            >
              Tampilkan Semua Grup
            </button>
          )}
        </div>

        <div className="h-3.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
          {data.groups.map((g) =>
            g.share_pct > 0 ? (
              <div
                key={g.key}
                title={`${g.label}: ${formatNum(g.qty)} pcs (${g.share_pct}%)`}
                className={`h-full ${groupBarClass(g.key)}`}
                style={{ width: `${g.share_pct}%` }}
              />
            ) : null
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {data.groups.map((g) => {
            const isOtw = g.key === 'dispatched_otw';
            const isSelected = !isOtw && groupFilter === g.key;
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => {
                  if (isOtw) onOpenDispatched?.();
                  else setGroupFilter(isSelected ? 'ALL' : g.key);
                }}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-xs shrink-0 ${groupBarClass(g.key)}`} />
                  <span className="font-mono font-extrabold text-xs text-slate-900 dark:text-white">{g.share_pct}%</span>
                </div>
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mt-1.5 line-clamp-1" title={g.label}>
                  {g.label}
                </div>
                <div className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                  {formatNum(g.qty)} pcs
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  {isOtw ? `${g.outlet_count} tujuan` : `${g.outlet_count} lokasi${g.dispatched_in > 0 ? ` · +${formatNum(g.dispatched_in)} OTW` : ''}`}
                </div>
              </button>
            );
          })}
        </div>

        {data.total_negative_adjustment_qty < 0 && (
          <div className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-lg px-3 py-2">
            <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Terdapat penyesuaian stok minus total <b className="font-mono text-amber-700 dark:text-amber-300">{formatNum(data.total_negative_adjustment_qty)} pcs</b>
              {data.total_negative_sku_pairs ? ` di ${formatNum(data.total_negative_sku_pairs)} SKU-lokasi` : ''} (mis. Gudang QC, Gudang Awal, atau selisih opname belum rekonsiliasi). Stok fisik positif = <b className="font-mono">{formatNum(data.total_static_positive_qty)} pcs</b>, stok fisik <b>net</b> DealPOS = <b className="font-mono">{formatNum(data.total_static_net_qty)} pcs</b>.
            </span>
          </div>
        )}
      </div>

      {/* 3. Pemetaan Store Aktif per Cluster Kota */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Sebaran Store Fisik Aktif per Cluster Kota
            </h3>
            <p className="text-[11px] text-slate-500">Klik cluster untuk memfilter rincian lokasi di bawah.</p>
          </div>
          {clusterFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setClusterFilter('ALL')}
              className="h-7 px-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer"
            >
              Semua Cluster
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {data.clusters.map((cl) => {
            const active = clusterFilter === cl.cluster;
            return (
              <button
                key={cl.cluster}
                type="button"
                onClick={() => setClusterFilter(active ? 'ALL' : cl.cluster)}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate">{cl.cluster}</span>
                  <span className="font-mono text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400">{cl.share_of_store_pct}%</span>
                </div>
                <div className="text-sm font-black font-mono text-slate-900 dark:text-white mt-1 tabular-nums">
                  {formatNum(cl.effective_stock)} pcs
                </div>
                <div className="text-[10px] font-mono text-slate-500">
                  {cl.outlet_count} toko{cl.dispatched_in > 0 ? ` · +${formatNum(cl.dispatched_in)} OTW` : ''}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Toolbar & Tabel Rincian Pemetaan Stok per Lokasi */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px] md:max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama toko, gudang, atau cluster..."
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <ResponsiveSelect
            ariaLabel="Filter grup lokasi"
            title="Filter Grup Lokasi"
            searchable={false}
            value={groupFilter}
            defaultValue="ALL"
            onChange={(val) => setGroupFilter(val)}
            options={[
              { value: 'ALL', label: 'Semua Grup' },
              { value: 'wh2_buffer', label: 'WH 2 · Buffer' },
              { value: 'wh1_online', label: 'WH 1 · Online' },
              { value: 'store_active', label: 'Store Fisik Aktif' },
              { value: 'bazaar_closed', label: 'Bazaar / Tutup' },
              { value: 'internal_wh', label: 'Gudang Internal' },
            ]}
            desktopWidth={210}
          />
          <ResponsiveSelect
            ariaLabel="Filter cluster"
            title="Filter Cluster Toko"
            value={clusterFilter}
            defaultValue="ALL"
            onChange={(val) => setClusterFilter(val)}
            options={[
              { value: 'ALL', label: 'Semua Cluster' },
              ...clusterOptions.map((c) => ({ value: c, label: c })),
            ]}
            desktopWidth={220}
          />
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => { setSearch(''); setGroupFilter('ALL'); setClusterFilter('ALL'); }}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportGlobalStockCsv(
                `Pemetaan_Stok_Global_${data.reference_date || new Date().toISOString().slice(0, 10)}.csv`,
                filteredLocations
              )
            }
            disabled={filteredLocations.length === 0}
            className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV ({filteredLocations.length})
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold text-xs">
          <span>Rincian Pemetaan Stok per Lokasi</span>
          <span className="font-mono text-slate-500">{filteredLocations.length} lokasi</span>
        </div>

        {viewMode === 'table' ? (
          <>
            {/* Mobile List (< md) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLocations.map((r) => (
                <div key={`m-gs-${r.outlet}`} className="px-3.5 py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-slate-900 dark:text-white truncate">{r.outlet}</div>
                      <div className="flex flex-wrap items-center gap-1 mt-0.5">
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${groupBadgeClass(r.group)}`}>
                          {r.group_label}
                        </span>
                        <span className="text-[10.5px] text-slate-500">{r.cluster}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono">
                      <div className="text-xs font-black text-slate-900 dark:text-white">{formatNum(r.effective_stock)} pcs</div>
                      <div className="text-[10px] text-slate-500">{r.share_of_global_pct}% global</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[10.5px] font-mono">
                    <div>
                      <div className="text-[9px] font-sans text-slate-400">Fisik</div>
                      <div className={`font-bold ${r.static_stock < 0 ? 'text-rose-600' : 'text-slate-800 dark:text-slate-100'}`}>{formatNum(r.static_stock)}</div>
                    </div>
                    <div>
                      <div className="text-[9px] font-sans text-slate-400">OTW</div>
                      <div className={`font-bold ${r.dispatched_in > 0 ? 'text-violet-600 dark:text-violet-400' : 'text-slate-400'}`}>
                        {r.dispatched_in > 0 ? `+${formatNum(r.dispatched_in)}` : '-'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] font-sans text-slate-400">SKU</div>
                      <div className="font-bold text-slate-700 dark:text-slate-200">{formatNum(r.sku_count)}</div>
                    </div>
                  </div>
                  {r.top_categories.length > 0 && (
                    <div className="text-[10.5px] text-slate-500 truncate">
                      Dominan: {r.top_categories.map((c) => `${c.name} ${c.pct}%`).join(' · ')}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[860px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="p-2.5">
                      <button type="button" onClick={() => toggleSort('outlet', 'asc')} className="inline-flex items-center gap-1 font-bold cursor-pointer">
                        Lokasi / Outlet {renderSortIcon('outlet')}
                      </button>
                    </th>
                    <th className="p-2.5 font-bold">Grup &amp; Cluster</th>
                    <th className="p-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('static_stock', 'desc')} className="inline-flex items-center gap-1 font-bold ml-auto cursor-pointer">
                        Stok Fisik {renderSortIcon('static_stock')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('dispatched_in', 'desc')} className="inline-flex items-center gap-1 font-bold ml-auto cursor-pointer">
                        OTW (&le;21 hr) {renderSortIcon('dispatched_in')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('effective_stock', 'desc')} className="inline-flex items-center gap-1 font-bold ml-auto cursor-pointer">
                        Stok Efektif {renderSortIcon('effective_stock')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('share_of_global_pct', 'desc')} className="inline-flex items-center gap-1 font-bold ml-auto cursor-pointer">
                        % Global {renderSortIcon('share_of_global_pct')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('sku_count', 'desc')} className="inline-flex items-center gap-1 font-bold ml-auto cursor-pointer">
                        Jml SKU {renderSortIcon('sku_count')}
                      </button>
                    </th>
                    <th className="p-2.5 font-bold">Top Kategori</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredLocations.map((r) => (
                    <tr key={r.outlet} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-2.5 font-bold text-slate-900 dark:text-white">{r.outlet}</td>
                      <td className="p-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${groupBadgeClass(r.group)}`}>
                            {r.group_label}
                          </span>
                          <span className="text-[11px] text-slate-500">{r.cluster}</span>
                        </div>
                      </td>
                      <td className={`p-2.5 text-right font-mono font-semibold ${r.static_stock < 0 ? 'text-rose-600' : ''}`}>
                        {formatNum(r.static_stock)}
                      </td>
                      <td className={`p-2.5 text-right font-mono font-bold ${r.dispatched_in > 0 ? 'text-violet-600 dark:text-violet-400' : 'text-slate-400'}`}>
                        {r.dispatched_in > 0 ? `+${formatNum(r.dispatched_in)}` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-mono font-black text-slate-900 dark:text-white">
                        {formatNum(r.effective_stock)}
                      </td>
                      <td className="p-2.5 text-right font-mono">{r.share_of_global_pct}%</td>
                      <td className="p-2.5 text-right font-mono">{formatNum(r.sku_count)}</td>
                      <td className="p-2.5 text-[11px] text-slate-500">
                        {r.top_categories.length > 0
                          ? r.top_categories.map((c) => `${c.name} ${c.pct}%`).join(' · ')
                          : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredLocations.map((r) => (
              <div key={`c-gs-${r.outlet}`} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{r.outlet}</div>
                    <span className={`inline-block mt-1 px-1.5 py-0.5 rounded border text-[9px] font-bold ${groupBadgeClass(r.group)}`}>
                      {r.group_label}
                    </span>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="font-black text-sm">{formatNum(r.effective_stock)} pcs</div>
                    <div className="text-[10px] text-slate-500">{r.share_of_global_pct}% global</div>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-500 flex items-center justify-between">
                  <span>Fisik {formatNum(r.static_stock)}{r.dispatched_in > 0 ? ` · +${formatNum(r.dispatched_in)} OTW` : ''}</span>
                  <span>{formatNum(r.sku_count)} SKU</span>
                </div>
                {r.top_categories.length > 0 && (
                  <div className="text-[10.5px] text-slate-500 truncate">
                    {r.top_categories.map((c) => `${c.name} ${c.pct}%`).join(' · ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Pemetaan Global per Kategori Makro & Grup Warna */}
      {(categoryMapping.length > 0 || colorMapping.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="font-extrabold text-sm text-slate-900 dark:text-white">Pemetaan Global per Kategori Makro</div>
            <div className="space-y-2">
              {categoryMapping.map((c) => {
                const pct = Math.round(((Number(c.stock_qty) || 0) / totalCatQty) * 1000) / 10;
                return (
                  <div key={c.name} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span>{c.name}</span>
                      <span className="font-mono">{formatNum(c.stock_qty)} pcs ({pct}%)</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="font-extrabold text-sm text-slate-900 dark:text-white">Pemetaan Global per Grup Warna</div>
            <div className="space-y-2">
              {colorMapping.map((c) => {
                const pct = Math.round(((Number(c.stock_qty) || 0) / totalColQty) * 1000) / 10;
                return (
                  <div key={c.name} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span>{c.name}</span>
                      <span className="font-mono">{formatNum(c.stock_qty)} pcs ({pct}%)</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
