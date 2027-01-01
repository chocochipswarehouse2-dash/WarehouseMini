import React, { useMemo, useState } from 'react';
import {
  Truck,
  Undo2,
  TrendingUp,
  BarChart3,
  Calculator,
  ChevronDown,
  ChevronUp,
  Download,
  Search,
  RotateCcw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Info,
} from 'lucide-react';
import {
  DistributionAnalytics,
  DistributionReturnCauses,
  DistributionStoreRankingRow,
  exportDistributionRankingCsv,
} from '../../utils/balancingAnalyticsEngine';
import {
  DailyDistributionChart,
  MonthlyDistributionChart,
  StoreShareComparisonChart,
  WeeklyDistributionChart,
  WeeklyReturnCauseChart,
} from './DistributionCharts';
import { partialSearchMatch } from '../../utils/sortUtils';

interface DistributionAnalyticsTabProps {
  data?: DistributionAnalytics | null;
  viewMode: 'table' | 'card';
  onRequestRecompute?: () => void;
  onOpenDispatched?: () => void;
}

type DistSubView = 'trends' | 'ranking' | 'returns';
type SortDir = 'asc' | 'desc';

const formatNum = (v: unknown) => Math.round(Number(v) || 0).toLocaleString('id-ID');

function statusBadgeClass(status: DistributionStoreRankingRow['allocation_status']): string {
  switch (status) {
    case 'Under-Supplied':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
    case 'Over-Supplied':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'Retur Tinggi':
      return 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800';
    case 'Tutup':
      return 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700';
    default:
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
  }
}

function causeColorClass(key: keyof DistributionReturnCauses): { bar: string; badge: string } {
  switch (key) {
    case 'winwin':
      return { bar: 'bg-indigo-600', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800' };
    case 'slow_only':
      return { bar: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800' };
    case 'online_only':
      return { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800' };
    case 'closed_bazaar':
      return { bar: 'bg-slate-400', badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' };
    case 'reject_defect':
      return { bar: 'bg-rose-500', badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800' };
    default:
      return { bar: 'bg-sky-400', badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800' };
  }
}

export const DistributionAnalyticsTab: React.FC<DistributionAnalyticsTabProps> = ({
  data,
  viewMode,
  onRequestRecompute,
  onOpenDispatched,
}) => {
  const [subView, setSubView] = useState<DistSubView>('trends');
  const [showFormula, setShowFormula] = useState(false);

  // Store Ranking Filters
  const [rankSearch, setRankSearch] = useState('');
  const [rankCluster, setRankCluster] = useState('ALL');
  const [rankStatus, setRankStatus] = useState('ALL');
  const [rankHideClosed, setRankHideClosed] = useState(true);
  const [rankSort, setRankSort] = useState<{ key: string; dir: SortDir }>({ key: 'supply_ytd', dir: 'desc' });

  // Return Store & SKU Filters
  const [retSearch, setRetSearch] = useState('');
  const [retSkuSearch, setRetSkuSearch] = useState('');
  const [retCauseFilter, setRetCauseFilter] = useState('ALL');

  if (!data) {
    return (
      <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
        <Truck className="w-8 h-8 text-indigo-600 mx-auto" />
        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
          Analisa Distribusi Gudang Belum Tersedia di Snapshot Lama
        </div>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Jalankan hitung ulang sekali untuk membangun statistik distribusi mingguan, bulanan, harian, ranking toko, penyebab retur, dan proyeksi kebutuhan.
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

  const s = data.summary;
  const isRolling90 = s.ranking_basis === 'rolling_90d';
  const periodShortLabel = isRolling90 ? '90 Hr Terakhir' : 'YTD';
  const supplyDisplayTotal = isRolling90 ? (s.supply_90d_qty ?? s.supply_ytd_qty) : s.supply_ytd_qty;
  const supplyDisplayWh = isRolling90 ? (s.supply_wh_90d_qty ?? s.supply_wh_ytd_qty) : s.supply_wh_ytd_qty;
  const supplyDisplayMp = isRolling90 ? (s.supply_mp_90d_qty ?? s.supply_mp_ytd_qty) : s.supply_mp_ytd_qty;
  const returnDisplayTotal = isRolling90 ? (s.return_90d_qty ?? s.return_ytd_qty) : s.return_ytd_qty;
  const netDisplayTotal = supplyDisplayTotal - returnDisplayTotal;
  const whSharePct = supplyDisplayTotal > 0 ? Math.round((supplyDisplayWh / supplyDisplayTotal) * 100) : 0;
  const mpSharePct = Math.max(0, 100 - whSharePct);

  const getRowSupply = (r: DistributionStoreRankingRow) => (isRolling90 ? r.supply_90d : r.supply_ytd);
  const getRowSupplyWh = (r: DistributionStoreRankingRow) => (isRolling90 ? (r.supply_wh_90d ?? r.supply_wh_ytd) : r.supply_wh_ytd);
  const getRowSupplyMp = (r: DistributionStoreRankingRow) => (isRolling90 ? (r.supply_mp_90d ?? r.supply_mp_ytd) : r.supply_mp_ytd);
  const getRowSales = (r: DistributionStoreRankingRow) => (isRolling90 ? r.sales_90d : r.sales_ytd);
  const getRowReturn = (r: DistributionStoreRankingRow) => (isRolling90 ? r.return_90d : r.return_ytd);

  const clusterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of data.store_ranking) if (r.cluster) set.add(r.cluster);
    return Array.from(set).sort();
  }, [data.store_ranking]);

  const filteredRanking = useMemo(() => {
    const q = rankSearch.trim().toLowerCase();
    const list = data.store_ranking.filter((r) => {
      if (rankHideClosed && r.status === 'CLOSED') return false;
      if (rankCluster !== 'ALL' && r.cluster !== rankCluster) return false;
      if (rankStatus !== 'ALL' && r.allocation_status !== rankStatus) return false;
      if (q && !r.outlet.toLowerCase().includes(q) && !r.cluster.toLowerCase().includes(q)) return false;
      return true;
    });
    const mult = rankSort.dir === 'asc' ? 1 : -1;
    const resolveSortVal = (r: DistributionStoreRankingRow, key: string) => {
      if (key === 'supply_ytd') return getRowSupply(r);
      if (key === 'sales_ytd') return getRowSales(r);
      if (key === 'return_ytd') return getRowReturn(r);
      return (r as any)[key];
    };
    return list.slice().sort((a, b) => {
      const va = resolveSortVal(a, rankSort.key);
      const vb = resolveSortVal(b, rankSort.key);
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mult;
      return String(va ?? '').localeCompare(String(vb ?? ''), 'id') * mult;
    });
  }, [data.store_ranking, rankSearch, rankCluster, rankStatus, rankHideClosed, rankSort, isRolling90]);

  const rankingTotals = useMemo(() => {
    return filteredRanking.reduce(
      (acc, r) => {
        acc.supply += getRowSupply(r);
        acc.sales += getRowSales(r);
        acc.stock += r.current_stock;
        acc.ret += getRowReturn(r);
        acc.f7 += r.forecast_supply_7d;
        acc.f14 += r.forecast_supply_14d;
        acc.f30 += r.forecast_supply_30d;
        acc.deficit += r.sku_deficit_now;
        return acc;
      },
      { supply: 0, sales: 0, stock: 0, ret: 0, f7: 0, f14: 0, f30: 0, deficit: 0 }
    );
  }, [filteredRanking, isRolling90]);

  const topReturnStores = useMemo(() => {
    const q = retSearch.trim().toLowerCase();
    return data.store_ranking
      .filter((r) => getRowReturn(r) > 0 && (!q || r.outlet.toLowerCase().includes(q) || r.cluster.toLowerCase().includes(q)))
      .slice()
      .sort((a, b) => getRowReturn(b) - getRowReturn(a));
  }, [data.store_ranking, retSearch, isRolling90]);

  const filteredReturnSkus = useMemo(() => {
    const q = retSkuSearch.trim();
    return data.top_returned_skus.filter((row) => {
      if (retCauseFilter !== 'ALL' && row.primary_cause !== retCauseFilter) return false;
      if (q && !partialSearchMatch(q, row.sku, row.product_name, row.macro_category)) {
        return false;
      }
      return true;
    });
  }, [data.top_returned_skus, retSkuSearch, retCauseFilter]);

  const toggleRankSort = (key: string, defaultDir: SortDir = 'desc') => {
    setRankSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: defaultDir }
    );
  };

  const renderSortIcon = (key: string) => {
    if (rankSort.key !== key) return <ArrowUpDown className="w-3 h-3 opacity-35" />;
    return rankSort.dir === 'desc' ? <ArrowDown className="w-3 h-3 text-indigo-600" /> : <ArrowUp className="w-3 h-3 text-indigo-600" />;
  };

  return (
    <div className="space-y-3">
      {/* 1. Executive 4-Col Qty-Only KPI Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-2 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Cakupan Qty murni (Warehouse + Marketplace ↔ Store Fisik) · Acuan s/d{' '}
              <b className="font-mono text-slate-800 dark:text-slate-100">{s.reference_date}</b>
              {isRolling90 ? (
                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-bold text-[10px]">
                  Mode Awal Tahun · Basis 90 Hr Terakhir (YTD {s.current_year}: Supply {formatNum(s.supply_ytd_qty)}, Retur {formatNum(s.return_ytd_qty)}, Jual {formatNum(s.store_sales_ytd_qty)} pcs)
                </span>
              ) : (
                <span> ({s.elapsed_weeks} minggu YTD)</span>
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
            <span>Stok Hub: <b>{formatNum(s.total_hub_stock_qty)}</b> pcs (WH 2 Buffer {formatNum(s.wh_stock_qty)} · WH 1 Online {formatNum(s.mp_stock_qty)})</span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            {onOpenDispatched ? (
              <button
                type="button"
                onClick={onOpenDispatched}
                className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold cursor-pointer"
              >
                OTW Aktif (&le;{s.in_transit_window_days || 21} hr): {formatNum(s.in_transit_active_qty)} pcs
              </button>
            ) : (
              <span>OTW Aktif (&le;{s.in_transit_window_days || 21} hr): <b>{formatNum(s.in_transit_active_qty)}</b> pcs</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Supply Gudang → Store ({periodShortLabel})</span>
              <span className={`font-mono font-bold ${s.supply_wow_pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {s.supply_wow_pct >= 0 ? `+${s.supply_wow_pct}%` : `${s.supply_wow_pct}%`} WoW
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold font-mono text-slate-900 dark:text-white">{formatNum(supplyDisplayTotal)} pcs</span>
              <span className="text-xs font-mono text-slate-500">· {formatNum(s.avg_weekly_supply_qty)}/mgg</span>
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              WH {formatNum(supplyDisplayWh)} ({whSharePct}%) · MP {formatNum(supplyDisplayMp)} ({mpSharePct}%)
              {isRolling90 ? ` · YTD ${s.current_year}: ${formatNum(s.supply_ytd_qty)}` : ''}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Retur Store → Gudang ({periodShortLabel})</span>
              <span className="font-mono font-bold text-amber-600">{s.return_rate_pct}% dari supply</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold font-mono text-slate-900 dark:text-white">{formatNum(returnDisplayTotal)} pcs</span>
              <span className="text-xs font-mono text-slate-500">· {formatNum(s.avg_weekly_return_qty)}/mgg</span>
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              30 hr: {formatNum(s.return_30d_qty)} pcs · 7 hr: {formatNum(s.return_tw_qty)} pcs
              {isRolling90 ? ` · YTD: ${formatNum(s.return_ytd_qty)}` : ''}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Net Supply ({periodShortLabel}) vs Penjualan</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold font-mono text-slate-900 dark:text-white">{formatNum(netDisplayTotal)} pcs</span>
              <span className="text-xs font-mono text-slate-500">net</span>
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              SSR 30 hr: <b>{s.supply_sales_ratio_30d.toFixed(2)}x</b> · Sell-Through <b>{s.sell_through_30d_pct}%</b>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSubView('ranking')}
            className="p-3.5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Potensi Kebutuhan Supply (14 Hr)</span>
              <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">Lihat Ranking →</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
                {formatNum(s.forecast_supply_14d_total)} pcs
              </span>
              <span className="text-xs font-mono text-slate-500">· 7 hr {formatNum(s.forecast_supply_7d_total)}</span>
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              30 hr: {formatNum(s.forecast_supply_30d_total)} pcs · Defisit SKU: {formatNum(s.sku_deficit_total)} pcs
            </div>
          </button>
        </div>
      </div>

      {/* 2. Sub-View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 gap-1 overflow-x-auto no-scrollbar max-w-full">
          {([
            { id: 'trends', label: 'Tren & Grafik Distribusi', icon: <BarChart3 className="w-3.5 h-3.5" /> },
            { id: 'ranking', label: 'Ranking Toko & Proyeksi Kebutuhan', icon: <TrendingUp className="w-3.5 h-3.5" /> },
            { id: 'returns', label: 'Retur Store → Gudang & Penyebab', icon: <Undo2 className="w-3.5 h-3.5" /> },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubView(item.id)}
              className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                subView === item.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUBVIEW 1: TRENDS & CHARTS                                            */}
      {/* ===================================================================== */}
      {subView === 'trends' && (
        <div className="space-y-3">
          <WeeklyDistributionChart
            weeklySeries={data.weekly_series}
            dailySeries={data.daily_series}
            rollingMonthlySeries={data.rolling_monthly_series}
            yearlySeries={data.yearly_series}
            monthlySeries={data.monthly_series}
            referenceDate={s.reference_date}
            prevYear={s.prev_year}
            currentYear={s.current_year}
          />
          <MonthlyDistributionChart
            monthlySeries={data.monthly_series}
            referenceDate={s.reference_date}
            prevYear={s.prev_year}
            currentYear={s.current_year}
          />
          <DailyDistributionChart dailySeries={data.daily_series} dayOfWeekProfile={data.day_of_week_profile} />

          {/* Source & Category Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Supply by Source & Log Type */}
            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Sumber &amp; Jenis Pengiriman ({periodShortLabel})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Komposisi kirim dari Warehouse vs Marketplace serta jenis mutasi DealPOS (tidak termasuk paperbag/hanger).
                </p>
              </div>
              <div className="p-4 space-y-3">
                {/* Split bar WH vs MP */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>WH 2 Buffer: <b className="font-mono text-indigo-600">{formatNum(supplyDisplayWh)} pcs</b> ({whSharePct}%)</span>
                    <span>WH 1 Online: <b className="font-mono text-sky-600">{formatNum(supplyDisplayMp)} pcs</b> ({mpSharePct}%)</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                    <div className="h-full bg-indigo-600" style={{ width: `${whSharePct}%` }} />
                    <div className="h-full bg-sky-500" style={{ width: `${mpSharePct}%` }} />
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                  {data.supply_by_log_type.slice(0, 8).map((lt) => (
                    <div key={lt.log_type} className="py-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{lt.log_type}</span>
                      <div className="font-mono flex items-center gap-3 text-[11px]">
                        <span>Supply <b className="text-indigo-600">{formatNum(lt.supply_qty)}</b></span>
                        <span className="text-slate-300 dark:text-slate-700">|</span>
                        <span>Retur <b className="text-amber-600">{formatNum(lt.return_qty)}</b></span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Category Distribution & Return Rate */}
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Distribusi &amp; Return Rate per Kategori ({periodShortLabel})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Menunjukkan kategori mana yang paling banyak disupply, mana yang paling sering diretur, serta serapannya di toko.
                </p>
              </div>
              {/* MOBILE APP LIST (< md) */}
              <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {data.category_distribution.map((c) => (
                  <div key={`m_cat_${c.category}`} className="px-3.5 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-extrabold text-slate-900 dark:text-white">{c.category}</span>
                      <span className={`font-mono text-xs font-bold ${c.return_rate_pct >= 35 ? 'text-rose-600' : 'text-slate-600 dark:text-slate-300'}`}>
                        Retur {c.return_rate_pct}%
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 text-center font-mono text-[10.5px] tabular-nums">
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Supply</div>
                        <div className="font-bold text-indigo-600 dark:text-indigo-400">{formatNum(c.supply_qty)}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Retur</div>
                        <div className="text-amber-600">{formatNum(c.return_qty)}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Net</div>
                        <div className="font-bold text-slate-800 dark:text-slate-100">{formatNum(c.net_supply_qty)}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Jual</div>
                        <div className="text-emerald-600 dark:text-emerald-400">{formatNum(c.store_sales_ytd)}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Stok</div>
                        <div className="text-slate-600 dark:text-slate-300">{formatNum(c.store_stock)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* DESKTOP TABLE (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500">
                    <tr>
                      <th className="p-2.5 text-left font-bold">Kategori</th>
                      <th className="p-2.5 text-right font-bold">Supply</th>
                      <th className="p-2.5 text-right font-bold">Retur</th>
                      <th className="p-2.5 text-right font-bold">Net Supply</th>
                      <th className="p-2.5 text-right font-bold">Retur %</th>
                      <th className="p-2.5 text-right font-bold">Jual Store</th>
                      <th className="p-2.5 text-right font-bold">Stok Store</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.category_distribution.map((c) => (
                      <tr key={c.category} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="p-2.5 font-extrabold text-slate-900 dark:text-white">{c.category}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          {formatNum(c.supply_qty)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-amber-600">{formatNum(c.return_qty)}</td>
                        <td className="p-2.5 text-right font-mono font-bold">{formatNum(c.net_supply_qty)}</td>
                        <td className="p-2.5 text-right font-mono">
                          <span className={c.return_rate_pct >= 35 ? 'font-bold text-rose-600' : 'text-slate-600 dark:text-slate-300'}>
                            {c.return_rate_pct}%
                          </span>
                        </td>
                        <td className="p-2.5 text-right font-mono text-emerald-600 dark:text-emerald-400">{formatNum(c.store_sales_ytd)}</td>
                        <td className="p-2.5 text-right font-mono text-slate-600 dark:text-slate-300">{formatNum(c.store_stock)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUBVIEW 2: STORE RANKING & NEAR-TERM FORECAST                         */}
      {/* ===================================================================== */}
      {subView === 'ranking' && (
        <div className="space-y-3">
          {/* Forecast Banner + Transparent Calculation Formula */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Proyeksi Kebutuhan Supply Toko Aktif (7 · 14 · 30 Hari ke Depan)
                  </h3>
                </div>
                <p className="text-xs text-slate-500">
                  Dihitung dari kecepatan jual 14 &amp; 30 hari, tren mingguan (momentum), dan faktor cakupan stok (WOC); disandingkan dengan OTW &amp; defisit SKU.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFormula((v) => !v)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Info className="w-3.5 h-3.5 text-indigo-600" />
                <span>{showFormula ? 'Tutup Rumus' : 'Lihat Rumus Kalkulasi'}</span>
                {showFormula ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
              <div className="p-3">
                <div className="text-[11px] font-semibold text-slate-500">Estimasi Kirim 7 Hari</div>
                <div className="text-base font-extrabold font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                  {formatNum(s.forecast_supply_7d_total)} pcs
                </div>
                <div className="text-[10.5px] font-mono text-slate-500">Proyeksi jual: {formatNum(s.forecast_sales_7d_total)} pcs</div>
              </div>
              <div className="p-3">
                <div className="text-[11px] font-semibold text-slate-500">Estimasi Kirim 14 Hari</div>
                <div className="text-base font-extrabold font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                  {formatNum(s.forecast_supply_14d_total)} pcs
                </div>
                <div className="text-[10.5px] font-mono text-slate-500">Proyeksi jual: {formatNum(s.forecast_sales_14d_total)} pcs</div>
              </div>
              <div className="p-3">
                <div className="text-[11px] font-semibold text-slate-500">Estimasi Kirim 30 Hari</div>
                <div className="text-base font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">
                  {formatNum(s.forecast_supply_30d_total)} pcs
                </div>
                <div className="text-[10.5px] font-mono text-slate-500">Proyeksi jual: {formatNum(s.forecast_sales_30d_total)} pcs</div>
              </div>
              <div className="p-3">
                <div className="text-[11px] font-semibold text-slate-500">Kesiapan Stok Hub Saat Ini</div>
                <div className="text-base font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">
                  {formatNum(s.total_hub_stock_qty)} pcs
                </div>
                <div className="text-[10.5px] font-mono text-slate-500">
                  WH 2 {formatNum(s.wh_stock_qty)} + WH 1 {formatNum(s.mp_stock_qty)}
                </div>
              </div>
            </div>

            {showFormula && (
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs space-y-2 text-slate-700 dark:text-slate-300">
                <div className="font-extrabold text-slate-900 dark:text-white">Cara Sistem Menghitung Potensi Kebutuhan Supply:</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>
                    <b>Kecepatan Jual Berbobot (Weighted Velocity):</b>{' '}
                    <code className="font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                      60% × (Jual 14 hr ÷ 14) + 40% × (Jual 30 hr ÷ 30)
                    </code>{' '}
                    agar lebih peka terhadap tren penjualan 2 minggu terbaru.
                  </li>
                  <li>
                    <b>Momentum Mingguan:</b> Rasio penjualan 7 hari terakhir vs 7 hari sebelumnya (dibatasi 0,75× s/d 1,35× agar tidak ekstrem karena promo sesaat).
                  </li>
                  <li>
                    <b>Faktor Cakupan Stok (WOC — Weeks of Cover):</b> Dihitung memakai <b>Stok Efektif = Stok Fisik + Dispatched Aktif (&le; {s.in_transit_window_days || 21} hari)</b>. Jika stok efektif menipis (WOC &lt; 5 minggu) alokasi dinaikkan +15% (<span className="font-mono">1,15×</span>); jika stok padat (WOC &gt; 12 minggu) ditahan 0,80×.
                  </li>
                  <li>
                    <b>Defisit SKU Saat Ini:</b> Akumulasi kekurangan riil di tingkat SKU (target 21 hari jual per SKU minus stok saat ini) — berguna untuk memprioritaskan SKU yang langsung habis meski total stok toko terlihat aman.
                  </li>
                </ol>
              </div>
            )}
          </div>

          <StoreShareComparisonChart storeRanking={data.store_ranking} />

          {/* Precision 2-Row Toolbar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div className="relative flex-1 max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={rankSearch}
                  onChange={(e) => setRankSearch(e.target.value)}
                  placeholder="Cari nama toko atau cluster..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 md:justify-end">
                <select
                  value={`${rankSort.key}:${rankSort.dir}`}
                  onChange={(e) => {
                    const [key, dir] = e.target.value.split(':');
                    setRankSort({ key, dir: (dir as SortDir) || 'desc' });
                  }}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value="supply_ytd:desc">Urut: Supply Terbanyak</option>
                  <option value="sales_ytd:desc">Urut: Sales Terbanyak</option>
                  <option value="current_stock:desc">Urut: Stok Terbanyak</option>
                  <option value="forecast_supply_14d:desc">Urut: Kebutuhan 14 Hr Terbesar</option>
                  <option value="sku_deficit_now:desc">Urut: Defisit SKU Terbesar</option>
                  <option value="share_gap_pct:asc">Urut: Paling Under-Supplied</option>
                  <option value="share_gap_pct:desc">Urut: Paling Over-Supplied</option>
                  <option value="return_ytd:desc">Urut: Retur Terbanyak</option>
                  <option value="woc_weeks:asc">Urut: WOC Tersingkat</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setRankSearch('');
                    setRankCluster('ALL');
                    setRankStatus('ALL');
                    setRankHideClosed(true);
                    setRankSort({ key: 'supply_ytd', dir: 'desc' });
                  }}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportDistributionRankingCsv(
                      `Distribusi_Gudang_Store_${s.reference_date || 'latest'}.csv`,
                      filteredRanking
                    )
                  }
                  className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV ({filteredRanking.length} Toko)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 items-center">
              <select
                value={rankCluster}
                onChange={(e) => setRankCluster(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="ALL">Semua Cluster</option>
                {clusterOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={rankStatus}
                onChange={(e) => setRankStatus(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="ALL">Semua Status Alokasi</option>
                <option value="Under-Supplied">Under-Supplied</option>
                <option value="Seimbang">Seimbang</option>
                <option value="Over-Supplied">Over-Supplied</option>
                <option value="Retur Tinggi">Retur Tinggi</option>
                <option value="Tutup">Tutup</option>
              </select>
              <label className="col-span-2 sm:col-span-1 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={rankHideClosed}
                  onChange={(e) => setRankHideClosed(e.target.checked)}
                />
                Sembunyikan Toko Tutup
              </label>
            </div>
          </div>

          {/* 2-Mode Store Ranking Table vs Cards */}
          {viewMode === 'table' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              {/* MOBILE APP LIST (< md) */}
              <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRanking.map((r, idx) => (
                  <div key={`m_rk_${r.outlet}`} className="px-3.5 py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-extrabold text-slate-900 dark:text-white truncate">
                          <span className="font-mono text-xs text-slate-400 mr-1.5">#{idx + 1}</span>
                          {r.outlet}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.cluster}
                          {r.in_transit_qty > 0 ? ` · +${formatNum(r.in_transit_qty)} OTW (${formatNum(r.effective_stock ?? r.current_stock + r.in_transit_qty)} eff)` : ''}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${statusBadgeClass(r.allocation_status)}`}>
                        {r.allocation_status}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 text-center font-mono text-[10.5px] tabular-nums">
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Supply</div>
                        <div className="font-bold text-indigo-600 dark:text-indigo-400">{formatNum(getRowSupply(r))}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Jual</div>
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">{formatNum(getRowSales(r))}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Stok</div>
                        <div className="font-bold text-slate-800 dark:text-slate-100">{formatNum(r.current_stock)}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">WOC</div>
                        <div className={`font-bold ${r.woc_weeks < 5 ? 'text-rose-600' : 'text-slate-700 dark:text-slate-200'}`}>
                          {r.woc_weeks >= 99 ? '∞' : `${r.woc_weeks}m`}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                      <span>
                        Butuh 7/14/30h:{' '}
                        <b className="text-indigo-600 dark:text-indigo-400">
                          {formatNum(r.forecast_supply_7d)}/{formatNum(r.forecast_supply_14d)}/{formatNum(r.forecast_supply_30d)}
                        </b>
                      </span>
                      <span>
                        Retur <b className="text-amber-600">{formatNum(getRowReturn(r))}</b> ({r.return_rate_pct}%)
                      </span>
                    </div>
                  </div>
                ))}
                {filteredRanking.length > 0 && (
                  <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2">
                    <span>Total ({filteredRanking.length} toko)</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      Sup {formatNum(rankingTotals.supply)} · Jual {formatNum(rankingTotals.sales)} · Stok {formatNum(rankingTotals.stock)}
                    </span>
                  </div>
                )}
              </div>

              {/* DESKTOP TABLE (>= md) */}
              <table className="hidden md:table w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500">
                  <tr>
                    <th className="p-2.5 text-left font-bold">#</th>
                    <th className="p-2.5 text-left font-bold">
                      <button type="button" onClick={() => toggleRankSort('outlet', 'asc')} className="inline-flex items-center gap-1 cursor-pointer">
                        Toko {renderSortIcon('outlet')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right font-bold">
                      <button type="button" onClick={() => toggleRankSort('supply_ytd')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                        Supply {isRolling90 ? '90 Hr' : 'YTD'} {renderSortIcon('supply_ytd')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right font-bold">Avg/Mgg</th>
                    <th className="p-2.5 text-right font-bold">% Sup vs % Sls</th>
                    <th className="p-2.5 text-right font-bold">
                      <button type="button" onClick={() => toggleRankSort('sales_ytd')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                        Jual {isRolling90 ? '90 Hr' : 'YTD'} {renderSortIcon('sales_ytd')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right font-bold">
                      <button type="button" onClick={() => toggleRankSort('current_stock')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                        Stok Kini {renderSortIcon('current_stock')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right font-bold">
                      <button type="button" onClick={() => toggleRankSort('woc_weeks', 'asc')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                        WOC / STR {renderSortIcon('woc_weeks')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right font-bold">
                      <button type="button" onClick={() => toggleRankSort('return_ytd')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                        Retur {renderSortIcon('return_ytd')}
                      </button>
                    </th>
                    <th className="p-2.5 text-right font-bold">
                      <button type="button" onClick={() => toggleRankSort('forecast_supply_14d')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                        Butuh 7/14/30 Hr {renderSortIcon('forecast_supply_14d')}
                      </button>
                    </th>
                    <th className="p-2.5 text-left font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRanking.map((r, idx) => (
                    <tr key={r.outlet} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-2.5 font-mono text-slate-400 font-bold">{idx + 1}</td>
                      <td className="p-2.5">
                        <div className="font-bold text-slate-900 dark:text-white">{r.outlet}</div>
                        <div className="text-[10.5px] text-slate-500">
                          {r.cluster}
                          {r.in_transit_qty > 0 ? ` · OTW ${formatNum(r.in_transit_qty)} pcs` : ''}
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        <div className="font-bold text-indigo-600 dark:text-indigo-400">{formatNum(getRowSupply(r))}</div>
                        <div className="text-[10px] text-slate-400">WH {formatNum(getRowSupplyWh(r))} · MP {formatNum(getRowSupplyMp(r))}</div>
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold">{formatNum(r.avg_weekly_supply)}</td>
                      <td className="p-2.5 text-right font-mono">
                        <div>{r.supply_share_pct}% vs {r.sales_share_pct}%</div>
                        <div
                          className={`text-[10px] font-bold ${
                            r.share_gap_pct <= -1.5 ? 'text-rose-600' : r.share_gap_pct >= 1.5 ? 'text-amber-600' : 'text-emerald-600'
                          }`}
                        >
                          Gap {r.share_gap_pct > 0 ? `+${r.share_gap_pct}%` : `${r.share_gap_pct}%`}
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">{formatNum(getRowSales(r))}</div>
                        <div className="text-[10px] text-slate-400">30 hr: {formatNum(r.sales_30d)}</div>
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        <div className="font-bold">{formatNum(r.current_stock)}</div>
                        <div className="text-[10px] text-slate-400">
                          {r.in_transit_qty > 0
                            ? `+${formatNum(r.in_transit_qty)} OTW = ${formatNum(r.effective_stock ?? r.current_stock + r.in_transit_qty)}`
                            : `${r.stock_share_pct}% share`}
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        <div className={`font-bold ${r.woc_weeks < 5 ? 'text-rose-600' : ''}`}>
                          {r.woc_weeks >= 99 ? '∞' : `${r.woc_weeks} mgg`}
                        </div>
                        <div className="text-[10px] text-slate-400">STR {r.sell_through_30d_pct}%</div>
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        <div className="font-bold text-amber-600">{formatNum(getRowReturn(r))}</div>
                        <div className="text-[10px] text-slate-400">{r.return_rate_pct}%</div>
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        <div className="font-bold text-indigo-600 dark:text-indigo-400">
                          {formatNum(r.forecast_supply_7d)} / {formatNum(r.forecast_supply_14d)} / {formatNum(r.forecast_supply_30d)}
                        </div>
                        <div className="text-[10px] text-slate-400">Defisit SKU: {formatNum(r.sku_deficit_now)}</div>
                      </td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${statusBadgeClass(r.allocation_status)}`}>
                          {r.allocation_status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredRanking.length > 0 && (
                    <tr className="bg-slate-50 dark:bg-slate-800/60 font-extrabold border-t-2 border-slate-200 dark:border-slate-700">
                      <td colSpan={2} className="p-2.5">Total ({filteredRanking.length} toko)</td>
                      <td className="p-2.5 text-right font-mono text-indigo-600">{formatNum(rankingTotals.supply)}</td>
                      <td className="p-2.5 text-right font-mono">-</td>
                      <td className="p-2.5 text-right font-mono">-</td>
                      <td className="p-2.5 text-right font-mono text-emerald-600">{formatNum(rankingTotals.sales)}</td>
                      <td className="p-2.5 text-right font-mono">{formatNum(rankingTotals.stock)}</td>
                      <td className="p-2.5 text-right font-mono">-</td>
                      <td className="p-2.5 text-right font-mono text-amber-600">{formatNum(rankingTotals.ret)}</td>
                      <td className="p-2.5 text-right font-mono text-indigo-600">
                        {formatNum(rankingTotals.f7)} / {formatNum(rankingTotals.f14)} / {formatNum(rankingTotals.f30)}
                      </td>
                      <td className="p-2.5" />
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredRanking.map((r, idx) => (
                <div key={r.outlet} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-slate-400">#{idx + 1}</span>
                        <span className="font-extrabold text-sm text-slate-900 dark:text-white truncate">{r.outlet}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {r.cluster} · Gap Supply–Sales: <b className="font-mono">{r.share_gap_pct > 0 ? `+${r.share_gap_pct}%` : `${r.share_gap_pct}%`}</b>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${statusBadgeClass(r.allocation_status)}`}>
                      {r.allocation_status}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="text-slate-400">Supply {isRolling90 ? '90 Hr' : 'YTD'}</div>
                      <div className="font-mono font-bold text-indigo-600">{formatNum(getRowSupply(r))} pcs</div>
                      <div className="text-[10px] font-mono text-slate-500">{formatNum(r.avg_weekly_supply)}/mgg ({r.supply_share_pct}%)</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Jual {isRolling90 ? '90 Hr' : 'YTD'}</div>
                      <div className="font-mono font-bold text-emerald-600">{formatNum(getRowSales(r))} pcs</div>
                      <div className="text-[10px] font-mono text-slate-500">30 hr {formatNum(r.sales_30d)} ({r.sales_share_pct}%)</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Stok &amp; Retur</div>
                      <div className="font-mono font-bold">{formatNum(r.current_stock)} pcs</div>
                      <div className="text-[10px] font-mono text-amber-600">Retur {formatNum(getRowReturn(r))} ({r.return_rate_pct}%)</div>
                    </div>
                  </div>
                  <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 font-semibold">Proyeksi Kirim 7 / 14 / 30 Hr</span>
                    <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400">
                      {formatNum(r.forecast_supply_7d)} / {formatNum(r.forecast_supply_14d)} / {formatNum(r.forecast_supply_30d)} pcs
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUBVIEW 3: STORE -> HUB RETURNS & CAUSE ATTRIBUTION                   */}
      {/* ===================================================================== */}
      {subView === 'returns' && (
        <div className="space-y-3">
          {/* Diagnosis Narrative & Cause Breakdown */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {data.return_causes.conclusion_headline}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                {data.return_causes.conclusion_detail}
              </p>
            </div>

            {/* 100% Proportion Bar */}
            <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              {data.return_causes.buckets.map((b) =>
                b.pct > 0 ? (
                  <div
                    key={b.key}
                    title={`${b.label}: ${formatNum(b.qty)} pcs (${b.pct}%)`}
                    className={`h-full ${causeColorClass(b.key).bar}`}
                    style={{ width: `${b.pct}%` }}
                  />
                ) : null
              )}
            </div>

            {/* 6 Cause Breakdown Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {data.return_causes.buckets.map((b) => (
                <div key={b.key} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${causeColorClass(b.key).badge}`}>
                      {b.label}
                    </span>
                    <span className="font-mono font-extrabold text-xs text-slate-900 dark:text-white">{b.pct}%</span>
                  </div>
                  <div className="text-base font-extrabold font-mono text-slate-900 dark:text-white">
                    {formatNum(b.qty)} pcs
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">{b.description}</p>
                </div>
              ))}
            </div>
          </div>

          <WeeklyReturnCauseChart weeklySeries={data.weekly_series} />

          {/* Store Return Ranking */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Toko Pengirim Retur ke Gudang Terbanyak
                </h3>
                <p className="text-[11px] text-slate-500">
                  Proporsi penyebab retur per toko untuk melihat mana toko dengan stok lambat berputar vs penarikan online.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={retSearch}
                  onChange={(e) => setRetSearch(e.target.value)}
                  placeholder="Cari toko pengirim retur..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            {/* MOBILE APP LIST (< md) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {topReturnStores.map((r, idx) => {
                const retQtyVal = getRowReturn(r);
                const tot = Math.max(1, retQtyVal);
                const slowPct = Math.round(((r.return_causes.winwin + r.return_causes.slow_only) / tot) * 100);
                const onlinePct = Math.round(((r.return_causes.winwin + r.return_causes.online_only) / tot) * 100);
                const rejPct = Math.round((r.return_causes.reject_defect / tot) * 100);
                return (
                  <div key={`m_retst_${r.outlet}`} className="px-3.5 py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                          <span className="font-mono text-xs text-slate-400 mr-1.5">#{idx + 1}</span>
                          {r.outlet}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.cluster} {r.status === 'CLOSED' ? '· TUTUP' : ''} · {r.top_return_category}
                        </div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div className="text-xs font-extrabold text-amber-600">{formatNum(retQtyVal)} pcs</div>
                        <div className="text-[10px] text-slate-400">Rate {r.return_rate_pct}%</div>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 text-center font-mono text-[10.5px] tabular-nums">
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Avg/Mgg</div>
                        <div className="font-bold text-slate-700 dark:text-slate-200">{formatNum(r.avg_weekly_return)}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Slow</div>
                        <div className="font-bold">{slowPct}%</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-indigo-500">Online</div>
                        <div className="font-bold text-indigo-600 dark:text-indigo-400">{onlinePct}%</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-rose-500">Reject</div>
                        <div className="font-bold text-rose-600">{rejPct}%</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* DESKTOP TABLE (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500">
                  <tr>
                    <th className="p-2.5 text-left font-bold">#</th>
                    <th className="p-2.5 text-left font-bold">Toko</th>
                    <th className="p-2.5 text-right font-bold">Total Retur</th>
                    <th className="p-2.5 text-right font-bold">Avg/Mgg</th>
                    <th className="p-2.5 text-right font-bold">Return Rate</th>
                    <th className="p-2.5 text-right font-bold">% Slow Moving</th>
                    <th className="p-2.5 text-right font-bold">% Butuh Online</th>
                    <th className="p-2.5 text-right font-bold">% Reject</th>
                    <th className="p-2.5 text-left font-bold">Kategori Utama</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {topReturnStores.map((r, idx) => {
                    const retQtyVal = getRowReturn(r);
                    const tot = Math.max(1, retQtyVal);
                    const slowPct = Math.round(((r.return_causes.winwin + r.return_causes.slow_only) / tot) * 100);
                    const onlinePct = Math.round(((r.return_causes.winwin + r.return_causes.online_only) / tot) * 100);
                    const rejPct = Math.round((r.return_causes.reject_defect / tot) * 100);
                    return (
                      <tr key={r.outlet} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="p-2.5 font-mono text-slate-400 font-bold">{idx + 1}</td>
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900 dark:text-white">{r.outlet}</div>
                          <div className="text-[10.5px] text-slate-500">
                            {r.cluster} {r.status === 'CLOSED' ? '· TUTUP' : ''}
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-amber-600">{formatNum(retQtyVal)} pcs</td>
                        <td className="p-2.5 text-right font-mono">{formatNum(r.avg_weekly_return)}</td>
                        <td className="p-2.5 text-right font-mono font-bold">{r.return_rate_pct}%</td>
                        <td className="p-2.5 text-right font-mono">{slowPct}%</td>
                        <td className="p-2.5 text-right font-mono text-indigo-600 dark:text-indigo-400">{onlinePct}%</td>
                        <td className="p-2.5 text-right font-mono text-rose-600">{rejPct}%</td>
                        <td className="p-2.5 font-bold text-slate-700 dark:text-slate-200">{r.top_return_category}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top 30 Returned SKUs */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Top 30 SKU Paling Sering Kembali ke Gudang
                </h3>
                <p className="text-[11px] text-slate-500">
                  Membandingkan qty retur dari toko terhadap penjualan online 60 hari serta posisi stok saat ini.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={retSkuSearch}
                    onChange={(e) => setRetSkuSearch(e.target.value)}
                    placeholder="Cari SKU / produk..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <select
                  value={retCauseFilter}
                  onChange={(e) => setRetCauseFilter(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  <option value="ALL">Semua Penyebab</option>
                  <option value="winwin">Slow + Butuh Online</option>
                  <option value="slow_only">Murni Slow Toko</option>
                  <option value="online_only">Butuh Online</option>
                  <option value="closed_bazaar">Tutup / Bazaar</option>
                  <option value="reject_defect">Reject / Defect</option>
                </select>
              </div>
            </div>

            {/* MOBILE APP LIST (< md) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredReturnSkus.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">Tidak ada SKU retur yang cocok dengan filter.</div>
              ) : (
                filteredReturnSkus.map((skuRow) => (
                  <div key={`m_retsku_${skuRow.sku}`} className="px-3.5 py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug break-words">
                          {skuRow.product_name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{skuRow.sku}</span>
                          <span>·</span>
                          <span>{skuRow.macro_category}</span>
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${causeColorClass(skuRow.primary_cause).badge}`}>
                        {skuRow.primary_cause_label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 text-center font-mono text-[10.5px] tabular-nums">
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-amber-600">Retur</div>
                        <div className="font-bold text-amber-600">{formatNum(skuRow.return_qty)}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Toko</div>
                        <div className="font-bold text-slate-700 dark:text-slate-200">{skuRow.stores_count}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-emerald-600">Online 60h</div>
                        <div className="font-bold text-emerald-600">{formatNum(skuRow.online_sales_60d)}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-sans font-bold text-slate-400">Toko/Hub</div>
                        <div className="font-bold text-slate-700 dark:text-slate-200">
                          {formatNum(skuRow.store_stock)}/{formatNum(skuRow.hub_stock)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* DESKTOP TABLE (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500">
                  <tr>
                    <th className="p-2.5 text-left font-bold">SKU / Produk</th>
                    <th className="p-2.5 text-left font-bold">Kategori</th>
                    <th className="p-2.5 text-left font-bold">Penyebab Dominan</th>
                    <th className="p-2.5 text-right font-bold">Qty Retur</th>
                    <th className="p-2.5 text-right font-bold">Jml Toko</th>
                    <th className="p-2.5 text-right font-bold">Jual Online 60 Hr</th>
                    <th className="p-2.5 text-right font-bold">Stok Toko / Hub</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredReturnSkus.map((skuRow) => (
                    <tr key={skuRow.sku} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-2.5">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{skuRow.sku}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[260px]">{skuRow.product_name}</div>
                      </td>
                      <td className="p-2.5 font-semibold">{skuRow.macro_category}</td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${causeColorClass(skuRow.primary_cause).badge}`}>
                          {skuRow.primary_cause_label}
                        </span>
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-amber-600">{formatNum(skuRow.return_qty)} pcs</td>
                      <td className="p-2.5 text-right font-mono">{skuRow.stores_count}</td>
                      <td className="p-2.5 text-right font-mono font-bold text-emerald-600">{formatNum(skuRow.online_sales_60d)} pcs</td>
                      <td className="p-2.5 text-right font-mono">
                        {formatNum(skuRow.store_stock)} / {formatNum(skuRow.hub_stock)}
                      </td>
                    </tr>
                  ))}
                  {filteredReturnSkus.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">Tidak ada SKU retur yang cocok dengan filter.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
