import React, { useMemo, useState } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import {
  DistributionDailyPoint,
  DistributionDowPoint,
  DistributionMonthlyPoint,
  DistributionReturnCauses,
  DistributionRollingMonthlyPoint,
  DistributionStoreRankingRow,
  DistributionWeeklyPoint,
  DistributionYearlyPoint,
} from '../../utils/balancingAnalyticsEngine';

const formatNum = (v: number) => Math.round(v || 0).toLocaleString('id-ID');

function formatQtyAxis(val: number): string {
  if (val === 0) return '0';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1).replace('.0', '')}rb`;
  return `${sign}${Math.round(abs)}`;
}

function formatQtyBarTop(val: number): string {
  if (val <= 0) return '';
  if (val >= 1_000) return `${(val / 1_000).toFixed(1).replace('.0', '')}rb`;
  return String(Math.round(val));
}

function niceCeilQty(rawMax: number): number {
  if (rawMax <= 0) return 1_000;
  const step = rawMax >= 15_000 ? 2_500 : rawMax >= 4_000 ? 1_000 : rawMax >= 800 ? 250 : 50;
  return Math.ceil((rawMax * 1.15) / step) * step;
}

// =============================================================================
// 1. MULTI-PERIOD DISTRIBUTION CHART (Harian / Mingguan / 2-Mingguan / Bulanan / Tahunan)
// =============================================================================
type DistGranularity = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';

interface UnifiedDistPoint {
  key: string;
  label: string;
  detailLabel: string;
  is_partial: boolean;
  supply_qty: number;
  supply_wh_qty: number;
  supply_mp_qty: number;
  return_qty: number;
  net_supply_qty: number;
  store_sales_qty: number;
}

export const WeeklyDistributionChart: React.FC<{
  weeklySeries: DistributionWeeklyPoint[];
  dailySeries?: DistributionDailyPoint[];
  rollingMonthlySeries?: DistributionRollingMonthlyPoint[];
  yearlySeries?: DistributionYearlyPoint[];
  monthlySeries?: DistributionMonthlyPoint[];
  referenceDate?: string;
  prevYear?: number;
  currentYear?: number;
}> = ({
  weeklySeries = [],
  dailySeries = [],
  rollingMonthlySeries = [],
  yearlySeries = [],
  monthlySeries = [],
  referenceDate = '',
  prevYear,
  currentYear,
}) => {
  const [granularity, setGranularity] = useState<DistGranularity>('weekly');
  const [subRange, setSubRange] = useState<string>('12w');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const curYr = currentYear || (Number(referenceDate.slice(0, 4)) || new Date().getFullYear());
  const prvYr = prevYear || curYr - 1;

  const handleGranularityChange = (next: DistGranularity) => {
    setGranularity(next);
    setHoverIdx(null);
    if (next === 'daily') setSubRange('30d');
    else if (next === 'weekly') setSubRange('12w');
    else if (next === 'biweekly') setSubRange('13p');
    else if (next === 'monthly') setSubRange('12m');
    else setSubRange('all');
  };

  const subOptions = useMemo(() => {
    if (granularity === 'daily') {
      return [
        { id: '7d', label: '7 Hr' },
        { id: '14d', label: '14 Hr' },
        { id: '30d', label: '30 Hr' },
        { id: '60d', label: '60 Hr' },
        { id: '90d', label: '90 Hr' },
      ];
    }
    if (granularity === 'weekly') {
      return [
        { id: '4w', label: '4 Mgg' },
        { id: '12w', label: '12 Mgg' },
        { id: '26w', label: '26 Mgg' },
        { id: '52w', label: '52 Mgg' },
      ];
    }
    if (granularity === 'biweekly') {
      return [
        { id: '6p', label: '6×2 Mgg' },
        { id: '13p', label: '13×2 Mgg' },
        { id: '26p', label: '26×2 Mgg' },
      ];
    }
    if (granularity === 'monthly') {
      return [
        { id: '12m', label: '12 Bln' },
        { id: '24m', label: '24 Bln' },
      ];
    }
    return [];
  }, [granularity]);

  const sliced = useMemo<UnifiedDistPoint[]>(() => {
    if (granularity === 'daily') {
      const n = Number(subRange.replace('d', '')) || 30;
      return dailySeries.slice(-n).map((d) => ({
        key: d.date,
        label: d.label,
        detailLabel: `${d.label} (${d.date})`,
        is_partial: false,
        supply_qty: d.supply_qty,
        supply_wh_qty: d.supply_wh_qty,
        supply_mp_qty: d.supply_mp_qty,
        return_qty: d.return_qty,
        net_supply_qty: d.supply_qty - d.return_qty,
        store_sales_qty: d.store_sales_qty,
      }));
    }
    if (granularity === 'biweekly') {
      const count = Number(subRange.replace('p', '')) || 13;
      const ws = weeklySeries.slice();
      const pairs: UnifiedDistPoint[] = [];
      for (let i = ws.length; i > 0; i -= 2) {
        const chunk = ws.slice(Math.max(0, i - 2), i);
        if (chunk.length === 0) continue;
        const first = chunk[0];
        const last = chunk[chunk.length - 1];
        const sup = chunk.reduce((s, x) => s + x.supply_qty, 0);
        const supWh = chunk.reduce((s, x) => s + x.supply_wh_qty, 0);
        const supMp = chunk.reduce((s, x) => s + x.supply_mp_qty, 0);
        const ret = chunk.reduce((s, x) => s + x.return_qty, 0);
        const sls = chunk.reduce((s, x) => s + x.store_sales_qty, 0);
        pairs.unshift({
          key: `${first.week_start}_${last.week_end}`,
          label: first.label,
          detailLabel: `2 Mgg ${first.week_start.slice(5)} s/d ${last.week_end.slice(5)}${last.is_partial ? ' (Parsial)' : ''}`,
          is_partial: last.is_partial,
          supply_qty: sup,
          supply_wh_qty: supWh,
          supply_mp_qty: supMp,
          return_qty: ret,
          net_supply_qty: sup - ret,
          store_sales_qty: sls,
        });
      }
      return pairs.slice(-count);
    }
    if (granularity === 'monthly') {
      const n = Number(subRange.replace('m', '')) || 12;
      if (rollingMonthlySeries.length > 0) {
        return rollingMonthlySeries.slice(-n).map((m) => ({
          key: m.month_key,
          label: m.label,
          detailLabel: `${m.label}${m.is_partial ? ' (Berjalan)' : ''}`,
          is_partial: m.is_partial,
          supply_qty: m.supply_qty,
          supply_wh_qty: m.supply_wh_qty,
          supply_mp_qty: m.supply_mp_qty,
          return_qty: m.return_qty,
          net_supply_qty: m.net_supply_qty,
          store_sales_qty: m.store_sales_qty,
        }));
      }
      return monthlySeries.slice(-n).map((m) => ({
        key: `${curYr}-${m.month}`,
        label: m.month_name,
        detailLabel: `${m.month_name} ${curYr}${m.is_partial ? ' (Berjalan)' : ''}`,
        is_partial: m.is_partial,
        supply_qty: m.supply_2026,
        supply_wh_qty: m.supply_wh_2026,
        supply_mp_qty: m.supply_mp_2026,
        return_qty: m.return_2026,
        net_supply_qty: m.net_2026,
        store_sales_qty: m.store_sales_2026,
      }));
    }
    if (granularity === 'yearly') {
      if (yearlySeries.length > 0) {
        return yearlySeries.map((y) => ({
          key: String(y.year),
          label: y.label,
          detailLabel: `Tahun ${y.year}${y.is_partial ? ' (YTD Berjalan)' : ' (Penuh)'}`,
          is_partial: y.is_partial,
          supply_qty: y.supply_qty,
          supply_wh_qty: y.supply_wh_qty,
          supply_mp_qty: y.supply_mp_qty,
          return_qty: y.return_qty,
          net_supply_qty: y.net_supply_qty,
          store_sales_qty: y.store_sales_qty,
        }));
      }
      const supPrev = monthlySeries.reduce((s, m) => s + m.supply_2025, 0);
      const retPrev = monthlySeries.reduce((s, m) => s + m.return_2025, 0);
      const slsPrev = monthlySeries.reduce((s, m) => s + m.store_sales_2025, 0);
      const supCurr = monthlySeries.reduce((s, m) => s + m.supply_2026, 0);
      const supWhCurr = monthlySeries.reduce((s, m) => s + m.supply_wh_2026, 0);
      const supMpCurr = monthlySeries.reduce((s, m) => s + m.supply_mp_2026, 0);
      const retCurr = monthlySeries.reduce((s, m) => s + m.return_2026, 0);
      const slsCurr = monthlySeries.reduce((s, m) => s + m.store_sales_2026, 0);
      return [
        {
          key: String(prvYr),
          label: String(prvYr),
          detailLabel: `Tahun ${prvYr} (Penuh)`,
          is_partial: false,
          supply_qty: supPrev,
          supply_wh_qty: 0,
          supply_mp_qty: 0,
          return_qty: retPrev,
          net_supply_qty: supPrev - retPrev,
          store_sales_qty: slsPrev,
        },
        {
          key: String(curYr),
          label: String(curYr),
          detailLabel: `Tahun ${curYr} (YTD Berjalan)`,
          is_partial: true,
          supply_qty: supCurr,
          supply_wh_qty: supWhCurr,
          supply_mp_qty: supMpCurr,
          return_qty: retCurr,
          net_supply_qty: supCurr - retCurr,
          store_sales_qty: slsCurr,
        },
      ];
    }
    const n = Number(subRange.replace('w', '')) || 12;
    return weeklySeries.slice(-n).map((w) => ({
      key: w.week_key,
      label: w.label,
      detailLabel: `Mgg ${w.week_start.slice(5)} s/d ${w.week_end.slice(5)}${w.is_partial ? ' (Parsial)' : ''}`,
      is_partial: w.is_partial,
      supply_qty: w.supply_qty,
      supply_wh_qty: w.supply_wh_qty,
      supply_mp_qty: w.supply_mp_qty,
      return_qty: w.return_qty,
      net_supply_qty: w.net_supply_qty,
      store_sales_qty: w.store_sales_qty,
    }));
  }, [granularity, subRange, dailySeries, weeklySeries, rollingMonthlySeries, yearlySeries, monthlySeries, curYr, prvYr]);

  const stats = useMemo(() => {
    let maxVal = 0;
    let totalSup = 0;
    let totalRet = 0;
    let totalSales = 0;
    let fullCount = 0;
    let fullSup = 0;
    for (const p of sliced) {
      if (p.supply_qty > maxVal) maxVal = p.supply_qty;
      if (p.return_qty > maxVal) maxVal = p.return_qty;
      if (p.store_sales_qty > maxVal) maxVal = p.store_sales_qty;
      totalSup += p.supply_qty;
      totalRet += p.return_qty;
      totalSales += p.store_sales_qty;
      if (!p.is_partial) {
        fullCount++;
        fullSup += p.supply_qty;
      }
    }
    const yMax = niceCeilQty(maxVal);
    const avgSup = fullCount > 0 ? Math.round(fullSup / fullCount) : Math.round(totalSup / Math.max(1, sliced.length));
    const retRate = totalSup > 0 ? Math.round((totalRet / totalSup) * 1000) / 10 : 0;
    return { yMax, totalSup, totalRet, totalSales, avgSup, retRate };
  }, [sliced]);

  const periodUnit =
    granularity === 'daily'
      ? 'hr'
      : granularity === 'weekly'
        ? 'mgg'
        : granularity === 'biweekly'
          ? '2-mgg'
          : granularity === 'monthly'
            ? 'bln'
            : 'thn';

  const chartTitle =
    granularity === 'daily'
      ? 'Tren Distribusi Harian: Supply Gudang vs Retur & Jual Store'
      : granularity === 'biweekly'
        ? 'Tren Distribusi 2-Mingguan: Supply Gudang vs Retur & Jual Store'
        : granularity === 'monthly'
          ? 'Tren Distribusi Bulanan: Supply Gudang vs Retur & Jual Store'
          : granularity === 'yearly'
            ? 'Tren Distribusi Tahunan: Supply Gudang vs Retur & Jual Store'
            : 'Tren Distribusi Mingguan: Supply Gudang vs Retur & Jual Store';

  const W = 940;
  const H = 268;
  const padL = 52;
  const padR = 16;
  const padT = 24;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / Math.max(1, sliced.length);
  const barW = Math.min(granularity === 'yearly' ? 42 : 20, Math.max(3, slotW * 0.34));
  const barGap = Math.min(5, Math.max(1, slotW * 0.08));
  const yPos = (v: number) => padT + plotH - Math.min(1, Math.max(0, v / stats.yMax)) * plotH;

  const salesPts = useMemo(() => {
    return sliced
      .map((w, idx) => {
        const cx = padL + idx * slotW + slotW / 2;
        return `${cx.toFixed(1)},${yPos(w.store_sales_qty).toFixed(1)}`;
      })
      .join(' ');
  }, [sliced, slotW, stats.yMax]);

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = sliced.length > 48 ? 6 : sliced.length > 36 ? 4 : sliced.length > 18 ? 2 : 1;
  const active = hoverIdx !== null ? sliced[hoverIdx] : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{chartTitle}</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Total kiriman (Warehouse + Marketplace → Store) dibanding pengembalian ke pusat dan realisasi penjualan toko (pcs/{periodUnit}).
            </p>
          </div>
          <div className="hidden md:flex items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300 pt-0.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 inline-block" />
              Supply
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
              Retur
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-emerald-600 inline-block" />
              Jual Store
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold overflow-x-auto no-scrollbar max-w-full">
            {([
              { id: 'daily', label: 'Harian' },
              { id: 'weekly', label: 'Mingguan' },
              { id: 'biweekly', label: '2 Mingguan' },
              { id: 'monthly', label: 'Bulanan' },
              { id: 'yearly', label: 'Tahunan' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleGranularityChange(opt.id)}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors shrink-0 ${
                  granularity === opt.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {subOptions.length > 0 && (
            <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold overflow-x-auto no-scrollbar max-w-full">
              {subOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSubRange(opt.id);
                    setHoverIdx(null);
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors shrink-0 ${
                    subRange === opt.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="px-3 pt-3 pb-2">
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[640px] h-auto select-none" role="img" aria-label={chartTitle}>
            {ticks.map((t) => {
              const val = stats.yMax * t;
              const y = yPos(val);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={W - padR}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeDasharray={t === 0 ? undefined : '3 4'}
                    className={t === 0 ? 'text-slate-300 dark:text-slate-700' : 'text-slate-200 dark:text-slate-800'}
                    strokeWidth={1}
                  />
                  <text x={padL - 7} y={y + 3.5} textAnchor="end" className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono">
                    {formatQtyAxis(val)}
                  </text>
                </g>
              );
            })}

            {sliced.map((w, idx) => {
              const slotX = padL + idx * slotW;
              const cx = slotX + slotW / 2;
              const xSup = cx - barW - barGap / 2;
              const xRet = cx + barGap / 2;
              const ySup = yPos(w.supply_qty);
              const yRet = yPos(w.return_qty);
              const hSup = Math.max(w.supply_qty > 0 ? 2 : 0, padT + plotH - ySup);
              const hRet = Math.max(w.return_qty > 0 ? 2 : 0, padT + plotH - yRet);
              const isHov = hoverIdx === idx;
              const showLabel = idx % labelEvery === 0 || idx === sliced.length - 1;

              return (
                <g
                  key={w.key}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => setHoverIdx((prev) => (prev === idx ? null : idx))}
                  className="cursor-pointer"
                >
                  <rect
                    x={slotX + 1}
                    y={padT}
                    width={Math.max(2, slotW - 2)}
                    height={plotH}
                    rx={4}
                    className={isHov ? 'fill-slate-100/90 dark:fill-slate-800/70' : 'fill-transparent'}
                  />
                  <rect
                    x={xSup}
                    y={ySup}
                    width={barW}
                    height={hSup}
                    rx={2.5}
                    fillOpacity={w.is_partial ? 0.6 : 1}
                    className={isHov ? 'fill-indigo-700 dark:fill-indigo-400' : 'fill-indigo-600 dark:fill-indigo-500'}
                  />
                  <rect
                    x={xRet}
                    y={yRet}
                    width={barW}
                    height={hRet}
                    rx={2.5}
                    fillOpacity={w.is_partial ? 0.6 : 1}
                    className={isHov ? 'fill-amber-600 dark:fill-amber-400' : 'fill-amber-500 dark:fill-amber-500'}
                  />
                  {sliced.length <= 16 && w.supply_qty > 0 && (
                    <text x={xSup + barW / 2} y={ySup - 5} textAnchor="middle" className="text-[9px] font-mono font-bold fill-slate-600 dark:fill-slate-300">
                      {formatQtyBarTop(w.supply_qty)}
                    </text>
                  )}
                  {showLabel && (
                    <text
                      x={cx}
                      y={H - 12}
                      textAnchor="middle"
                      className={`text-[10px] font-semibold ${isHov ? 'fill-indigo-600 dark:fill-indigo-400' : 'fill-slate-500 dark:fill-slate-400'}`}
                    >
                      {w.label}
                      {w.is_partial ? '*' : ''}
                    </text>
                  )}
                </g>
              );
            })}

            {sliced.length >= 2 && (
              <polyline
                fill="none"
                stroke="#059669"
                strokeWidth={2}
                strokeOpacity={0.85}
                points={salesPts}
                className="pointer-events-none dark:stroke-emerald-400"
              />
            )}
            {sliced.map((w, idx) => {
              const cx = padL + idx * slotW + slotW / 2;
              return (
                <circle
                  key={`pt-${w.key}`}
                  cx={cx}
                  cy={yPos(w.store_sales_qty)}
                  r={hoverIdx === idx ? 4 : sliced.length <= 26 ? 2.5 : 1.75}
                  className="fill-white stroke-emerald-600 dark:stroke-emerald-400 pointer-events-none"
                  strokeWidth={1.75}
                />
              );
            })}
          </svg>
        </div>

        <div className="mt-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {active ? (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-extrabold text-slate-900 dark:text-white">{active.detailLabel}</span>
                <span>
                  Supply: <b className="font-mono text-indigo-600 dark:text-indigo-400">{formatNum(active.supply_qty)} pcs</b>{' '}
                  {(active.supply_wh_qty > 0 || active.supply_mp_qty > 0) && (
                    <span className="text-slate-500 font-mono">(WH {formatNum(active.supply_wh_qty)} + MP {formatNum(active.supply_mp_qty)})</span>
                  )}
                </span>
                <span>
                  Retur: <b className="font-mono text-amber-600 dark:text-amber-400">{formatNum(active.return_qty)} pcs</b>
                </span>
                <span>
                  Jual Store: <b className="font-mono text-emerald-600 dark:text-emerald-400">{formatNum(active.store_sales_qty)} pcs</b>
                </span>
              </div>
              <div className="font-mono font-bold text-slate-700 dark:text-slate-200">
                Net Supply: {active.net_supply_qty >= 0 ? '+' : ''}{formatNum(active.net_supply_qty)} pcs · SSR{' '}
                {active.store_sales_qty > 0 ? (active.supply_qty / active.store_sales_qty).toFixed(2) : '—'}x
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full">
              <div>
                <span className="text-slate-500">Supply Periode ({sliced.length} {periodUnit}): </span>
                <b className="font-mono text-slate-900 dark:text-white">{formatNum(stats.totalSup)} pcs</b>
                <span className="text-slate-500 ml-1">(rata-rata {formatNum(stats.avgSup)}/{periodUnit})</span>
              </div>
              <div>
                <span className="text-slate-500">Retur Periode: </span>
                <b className="font-mono text-amber-600 dark:text-amber-400">{formatNum(stats.totalRet)} pcs</b>
                <span className="text-slate-500 ml-1">({stats.retRate}% dari supply)</span>
              </div>
              <div>
                <span className="text-slate-500">Jual Store Periode: </span>
                <b className="font-mono text-emerald-600 dark:text-emerald-400">{formatNum(stats.totalSales)} pcs</b>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// 2. MONTHLY DISTRIBUTION CHART (prevYear vs currentYear)
// =============================================================================
export const MonthlyDistributionChart: React.FC<{
  monthlySeries: DistributionMonthlyPoint[];
  referenceDate?: string;
  prevYear?: number;
  currentYear?: number;
}> = ({ monthlySeries = [], referenceDate = '', prevYear, currentYear }) => {
  const [mode, setMode] = useState<'supply' | 'return' | 'net' | 'vs_sales'>('supply');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const refDay = Number(referenceDate.slice(8, 10)) || 31;
  const curYr = currentYear || Number(referenceDate.slice(0, 4)) || 2026;
  const prvYr = prevYear || curYr - 1;

  const stats = useMemo(() => {
    const pairVals = (r: DistributionMonthlyPoint): [number, number] => {
      if (mode === 'return') return [r.return_2025, r.return_2026];
      if (mode === 'net') return [Math.max(0, r.net_2025), Math.max(0, r.net_2026)];
      if (mode === 'vs_sales') return [r.store_sales_2026, r.supply_2026];
      return [r.supply_2025, r.supply_2026];
    };

    let rawMax = 0;
    let totalA = 0;
    let totalB = 0;
    let fullA = 0;
    let fullB = 0;
    let fullMonths = 0;

    for (const r of monthlySeries) {
      const [a, b] = pairVals(r);
      if (a > rawMax) rawMax = a;
      if (b > rawMax) rawMax = b;
      if (b > 0 || a > 0) {
        totalA += a;
        totalB += b;
        if (!r.is_partial && b > 0) {
          fullMonths++;
          fullA += a;
          fullB += b;
        }
      }
    }

    const yMax = niceCeilQty(rawMax);
    const diffPct = fullA > 0 ? Math.round(((fullB - fullA) / fullA) * 1000) / 10 : 0;
    const avgFullB = fullMonths > 0 ? Math.round(fullB / fullMonths) : 0;
    return { pairVals, yMax, totalA, totalB, diffPct, avgFullB, fullMonths };
  }, [monthlySeries, mode]);

  const W = 920;
  const H = 256;
  const padL = 52;
  const padR = 16;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / Math.max(1, monthlySeries.length);
  const barW = Math.min(20, slotW * 0.31);
  const barGap = 4;
  const yPos = (v: number) => padT + plotH - Math.min(1, Math.max(0, v / stats.yMax)) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const active = hoverIdx !== null ? monthlySeries[hoverIdx] : null;

  const legendLeft = mode === 'vs_sales' ? `Jual Store ${curYr}` : String(prvYr);
  const legendRight = mode === 'return' ? `Retur ${curYr}` : mode === 'net' ? `Net Supply ${curYr}` : `Supply ${curYr}`;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Tren Distribusi Bulan ke Bulan
            </h3>
            {mode !== 'vs_sales' && stats.diffPct !== 0 && (
              <span
                className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  stats.diffPct >= 0
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                }`}
              >
                {stats.diffPct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                {stats.diffPct > 0 ? `+${stats.diffPct}%` : `${stats.diffPct}%`} YoY ({stats.fullMonths} bln penuh)
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Perbandingan distribusi barang antar bulan (pcs). {monthlySeries.some((m) => m.is_partial) ? `(* bulan berjalan s/d tgl ${refDay})` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden sm:flex items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-xs inline-block ${mode === 'vs_sales' ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
              {legendLeft}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-xs inline-block ${mode === 'return' ? 'bg-amber-500' : 'bg-indigo-600'}`} />
              {legendRight}
            </span>
          </div>

          <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold">
            {([
              { id: 'supply', label: 'Supply' },
              { id: 'return', label: 'Retur' },
              { id: 'net', label: 'Net Supply' },
              { id: 'vs_sales', label: 'Supply vs Jual' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
                  mode === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="px-3 pt-3 pb-2">
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[620px] h-auto select-none" role="img" aria-label="Grafik Distribusi Bulanan">
            {ticks.map((t) => {
              const val = stats.yMax * t;
              const y = yPos(val);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={W - padR}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeDasharray={t === 0 ? undefined : '3 4'}
                    className={t === 0 ? 'text-slate-300 dark:text-slate-700' : 'text-slate-200 dark:text-slate-800'}
                    strokeWidth={1}
                  />
                  <text x={padL - 8} y={y + 3.5} textAnchor="end" className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono">
                    {formatQtyAxis(val)}
                  </text>
                </g>
              );
            })}

            {monthlySeries.map((r, idx) => {
              const [va, vb] = stats.pairVals(r);
              const slotX = padL + idx * slotW;
              const cx = slotX + slotW / 2;
              const xA = cx - barW - barGap / 2;
              const xB = cx + barGap / 2;
              const yA = yPos(va);
              const yB = yPos(vb);
              const hA = Math.max(va > 0 ? 2 : 0, padT + plotH - yA);
              const hB = Math.max(vb > 0 ? 2 : 0, padT + plotH - yB);
              const isHov = hoverIdx === idx;

              return (
                <g
                  key={r.month}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => setHoverIdx((prev) => (prev === idx ? null : idx))}
                  className="cursor-pointer"
                >
                  <rect
                    x={slotX + 2}
                    y={padT}
                    width={slotW - 4}
                    height={plotH}
                    rx={6}
                    className={isHov ? 'fill-slate-100/90 dark:fill-slate-800/70' : 'fill-transparent'}
                  />
                  <rect
                    x={xA}
                    y={yA}
                    width={barW}
                    height={hA}
                    rx={3}
                    fillOpacity={mode === 'vs_sales' && r.is_partial ? 0.55 : 1}
                    className={
                      mode === 'vs_sales'
                        ? isHov
                          ? 'fill-emerald-600 dark:fill-emerald-400'
                          : 'fill-emerald-500 dark:fill-emerald-500'
                        : isHov
                          ? 'fill-slate-400 dark:fill-slate-500'
                          : 'fill-slate-300 dark:fill-slate-700'
                    }
                  />
                  <rect
                    x={xB}
                    y={yB}
                    width={barW}
                    height={hB}
                    rx={3}
                    fillOpacity={r.is_partial ? 0.55 : 1}
                    className={
                      mode === 'return'
                        ? isHov
                          ? 'fill-amber-600 dark:fill-amber-400'
                          : 'fill-amber-500 dark:fill-amber-500'
                        : isHov
                          ? 'fill-indigo-700 dark:fill-indigo-400'
                          : 'fill-indigo-600 dark:fill-indigo-500'
                    }
                  />
                  {vb > 0 && (
                    <text
                      x={xB + barW / 2}
                      y={yB - 6}
                      textAnchor="middle"
                      className={`text-[9.5px] font-mono font-bold ${
                        isHov ? 'fill-indigo-700 dark:fill-indigo-300' : 'fill-slate-600 dark:fill-slate-300'
                      }`}
                    >
                      {formatQtyBarTop(vb)}
                    </text>
                  )}
                  <text
                    x={cx}
                    y={H - 12}
                    textAnchor="middle"
                    className={`text-[11px] font-bold ${isHov ? 'fill-indigo-600 dark:fill-indigo-400' : 'fill-slate-600 dark:fill-slate-400'}`}
                  >
                    {r.month_name}
                    {r.is_partial ? '*' : ''}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {active ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-extrabold text-slate-900 dark:text-white">
                {active.month_name}{active.is_partial ? ` (s/d tgl ${refDay})` : ''}
              </span>
              <span>
                Supply {curYr}: <b className="font-mono text-indigo-600 dark:text-indigo-400">{formatNum(active.supply_2026)} pcs</b>{' '}
                <span className="text-slate-500 font-mono">({prvYr}: {formatNum(active.supply_2025)} pcs)</span>
              </span>
              <span>
                Retur {curYr}: <b className="font-mono text-amber-600 dark:text-amber-400">{formatNum(active.return_2026)} pcs</b>{' '}
                <span className="text-slate-500 font-mono">({prvYr}: {formatNum(active.return_2025)} pcs)</span>
              </span>
              <span>
                Jual Store {curYr}: <b className="font-mono text-emerald-600 dark:text-emerald-400">{formatNum(active.store_sales_2026)} pcs</b>
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full">
              <div>
                <span className="text-slate-500">{legendRight} YTD: </span>
                <b className="font-mono text-slate-900 dark:text-white">{formatNum(stats.totalB)} pcs</b>
              </div>
              <div>
                <span className="text-slate-500">Rata-rata / Bulan Penuh: </span>
                <b className="font-mono text-slate-900 dark:text-white">{formatNum(stats.avgFullB)} pcs</b>
              </div>
              <div>
                <span className="text-slate-500">{legendLeft}: </span>
                <b className="font-mono text-slate-900 dark:text-white">{formatNum(stats.totalA)} pcs</b>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// 3. DAILY DISTRIBUTION CHART + DAY-OF-WEEK PROFILE
// =============================================================================
export const DailyDistributionChart: React.FC<{
  dailySeries: DistributionDailyPoint[];
  dayOfWeekProfile: DistributionDowPoint[];
}> = ({ dailySeries = [], dayOfWeekProfile = [] }) => {
  const [daysRange, setDaysRange] = useState<14 | 30 | 60 | 90>(30);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sliced = useMemo(() => dailySeries.slice(-daysRange), [dailySeries, daysRange]);
  const stats = useMemo(() => {
    let maxVal = 0;
    let totSup = 0;
    let totRet = 0;
    for (const d of sliced) {
      if (d.supply_qty > maxVal) maxVal = d.supply_qty;
      if (d.return_qty > maxVal) maxVal = d.return_qty;
      totSup += d.supply_qty;
      totRet += d.return_qty;
    }
    return {
      yMax: niceCeilQty(maxVal),
      totSup,
      totRet,
      avgSup: Math.round(totSup / Math.max(1, sliced.length)),
      avgRet: Math.round(totRet / Math.max(1, sliced.length)),
    };
  }, [sliced]);

  const W = 720;
  const H = 228;
  const padL = 46;
  const padR = 12;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / Math.max(1, sliced.length);
  const barW = Math.min(14, Math.max(2.5, slotW * 0.36));
  const barGap = Math.max(1, slotW * 0.08);
  const yPos = (v: number) => padT + plotH - Math.min(1, Math.max(0, v / stats.yMax)) * plotH;
  const labelEvery = daysRange === 14 ? 2 : daysRange === 30 ? 5 : daysRange === 60 ? 10 : 15;
  const active = hoverIdx !== null ? sliced[hoverIdx] : null;
  const dowMax = Math.max(1, ...dayOfWeekProfile.map((d) => Math.max(d.avg_supply_qty, d.avg_return_qty)));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      {/* Daily Bars */}
      <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Grafik Distribusi Hari ke Hari
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Aktivitas kirim &amp; retur harian selama {daysRange} hari kalender terakhir (pcs/hari).
            </p>
          </div>
          <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold">
            {([14, 30, 60, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDaysRange(d);
                  setHoverIdx(null);
                }}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  daysRange === d ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                }`}
              >
                {d} Hr
              </button>
            ))}
          </div>
        </div>

        <div className="px-3 pt-3 pb-2">
          <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[520px] h-auto select-none" role="img" aria-label="Grafik Distribusi Harian">
              {[0, 0.5, 1].map((t) => {
                const val = stats.yMax * t;
                const y = yPos(val);
                return (
                  <g key={t}>
                    <line
                      x1={padL}
                      x2={W - padR}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      strokeDasharray={t === 0 ? undefined : '3 4'}
                      className={t === 0 ? 'text-slate-300 dark:text-slate-700' : 'text-slate-200 dark:text-slate-800'}
                      strokeWidth={1}
                    />
                    <text x={padL - 6} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                      {formatQtyAxis(val)}
                    </text>
                  </g>
                );
              })}

              {sliced.map((d, idx) => {
                const slotX = padL + idx * slotW;
                const cx = slotX + slotW / 2;
                const yS = yPos(d.supply_qty);
                const yR = yPos(d.return_qty);
                const hS = Math.max(d.supply_qty > 0 ? 2 : 0, padT + plotH - yS);
                const hR = Math.max(d.return_qty > 0 ? 2 : 0, padT + plotH - yR);
                const isHov = hoverIdx === idx;
                const showTick = idx % labelEvery === 0 || idx === sliced.length - 1;
                return (
                  <g
                    key={d.date}
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => setHoverIdx((p) => (p === idx ? null : idx))}
                    className="cursor-pointer"
                  >
                    <rect
                      x={slotX}
                      y={padT}
                      width={slotW}
                      height={plotH}
                      className={isHov ? 'fill-slate-100/80 dark:fill-slate-800/60' : 'fill-transparent'}
                    />
                    <rect
                      x={cx - barW - barGap / 2}
                      y={yS}
                      width={barW}
                      height={hS}
                      rx={1.5}
                      className={isHov ? 'fill-indigo-700 dark:fill-indigo-400' : 'fill-indigo-600 dark:fill-indigo-500'}
                    />
                    <rect
                      x={cx + barGap / 2}
                      y={yR}
                      width={barW}
                      height={hR}
                      rx={1.5}
                      className={isHov ? 'fill-amber-600 dark:fill-amber-400' : 'fill-amber-500 dark:fill-amber-500'}
                    />
                    {showTick && (
                      <text x={cx} y={H - 10} textAnchor="middle" className="fill-slate-500 text-[9.5px] font-semibold">
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {active ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-extrabold text-slate-900 dark:text-white">{active.label} ({active.date})</span>
                <span>
                  Supply: <b className="font-mono text-indigo-600">{formatNum(active.supply_qty)} pcs</b>{' '}
                  <span className="text-slate-500">(WH {formatNum(active.supply_wh_qty)} + MP {formatNum(active.supply_mp_qty)})</span>
                </span>
                <span>Retur: <b className="font-mono text-amber-600">{formatNum(active.return_qty)} pcs</b></span>
                <span>Jual Store: <b className="font-mono text-emerald-600">{formatNum(active.store_sales_qty)} pcs</b></span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between w-full gap-2">
                <span>
                  Rata-rata Supply: <b className="font-mono text-indigo-600">{formatNum(stats.avgSup)} pcs/hr</b> (total {formatNum(stats.totSup)} pcs)
                </span>
                <span>
                  Rata-rata Retur: <b className="font-mono text-amber-600">{formatNum(stats.avgRet)} pcs/hr</b> (total {formatNum(stats.totRet)} pcs)
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Day of Week Dispatch/Return Cadence */}
      <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Pola Hari Pengiriman (Sen–Min)</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Rata-rata qty Supply vs Retur per hari untuk penjadwalan logistik &amp; QC.
          </p>
          <div className="mt-3 space-y-2.5">
            {dayOfWeekProfile.map((d) => {
              const supPct = Math.round((d.avg_supply_qty / dowMax) * 100);
              const retPct = Math.round((d.avg_return_qty / dowMax) * 100);
              return (
                <div key={d.dow} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-700 dark:text-slate-200 w-14">{d.label}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      Sup <b className="text-indigo-600 dark:text-indigo-400">{formatNum(d.avg_supply_qty)}</b> · Ret{' '}
                      <b className="text-amber-600 dark:text-amber-400">{formatNum(d.avg_return_qty)}</b>
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-indigo-600" style={{ width: `${Math.max(2, supPct)}%` }} />
                    </div>
                    <div className="h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.max(1, retPct)}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[10.5px] text-slate-500">
          Dihitung dari rata-rata 90 hari terakhir agar tetap akurat di awal tahun dan bebas bias libur tanggal tertentu.
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// 4. STORE SHARE COMPARISON (Top 10 Active: % Supply vs % Sales vs % Stock)
// =============================================================================
export const StoreShareComparisonChart: React.FC<{
  storeRanking: DistributionStoreRankingRow[];
}> = ({ storeRanking = [] }) => {
  const top10 = useMemo(() => {
    return storeRanking.filter((r) => r.status === 'ACTIVE').slice(0, 10);
  }, [storeRanking]);

  if (top10.length === 0) return null;
  const maxPct = Math.max(
    1,
    ...top10.map((r) => Math.max(r.supply_share_pct, r.sales_share_pct, r.stock_share_pct))
  );

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Peringkat 10 Toko Penerima Supply vs Kontribusi Sales &amp; Stok
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Bandingkan porsi kiriman yang diterima toko terhadap kontribusi penjualannya — mendeteksi alokasi berlebih atau kurang.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 inline-block" />% Supply
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />% Sales
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 inline-block" />% Stok
          </span>
        </div>
      </div>

      <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3.5">
        {top10.map((r, idx) => {
          const gapSign = r.share_gap_pct > 0 ? `+${r.share_gap_pct}%` : `${r.share_gap_pct}%`;
          const gapColor =
            r.share_gap_pct <= -1.5
              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
              : r.share_gap_pct >= 1.5
                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';

          return (
            <div key={r.outlet} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 text-[11px] font-mono font-bold text-slate-400">#{idx + 1}</span>
                  <span className="font-bold text-slate-900 dark:text-white truncate">{r.outlet}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono">
                  <span className="text-slate-600 dark:text-slate-300 font-bold">{formatNum(r.supply_ytd)} pcs</span>
                  <span className={`px-1.5 py-0.5 rounded font-bold ${gapColor}`}>Gap {gapSign}</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-2 text-[10px] font-mono">
                  <span className="w-11 text-slate-500">Supply</span>
                  <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-indigo-600" style={{ width: `${Math.max(2, (r.supply_share_pct / maxPct) * 100)}%` }} />
                  </div>
                  <span className="w-10 text-right font-bold text-indigo-600 dark:text-indigo-400">{r.supply_share_pct}%</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono">
                  <span className="w-11 text-slate-500">Sales</span>
                  <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(2, (r.sales_share_pct / maxPct) * 100)}%` }} />
                  </div>
                  <span className="w-10 text-right font-bold text-emerald-600 dark:text-emerald-400">{r.sales_share_pct}%</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono">
                  <span className="w-11 text-slate-500">Stok</span>
                  <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-slate-400 dark:bg-slate-500" style={{ width: `${Math.max(2, (r.stock_share_pct / maxPct) * 100)}%` }} />
                  </div>
                  <span className="w-10 text-right font-bold text-slate-600 dark:text-slate-300">{r.stock_share_pct}%</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// =============================================================================
// 5. WEEKLY RETURN CAUSE STACKED CHART (Store -> Hub)
// =============================================================================
const CAUSE_SERIES: Array<{ key: keyof DistributionReturnCauses; label: string; colorClass: string; dotClass: string }> = [
  { key: 'winwin', label: 'Slow + Butuh Online', colorClass: 'fill-indigo-600 dark:fill-indigo-500', dotClass: 'bg-indigo-600' },
  { key: 'slow_only', label: 'Murni Slow Toko', colorClass: 'fill-amber-500 dark:fill-amber-500', dotClass: 'bg-amber-500' },
  { key: 'online_only', label: 'Butuh Online', colorClass: 'fill-emerald-500 dark:fill-emerald-500', dotClass: 'bg-emerald-500' },
  { key: 'closed_bazaar', label: 'Tutup / Bazaar', colorClass: 'fill-slate-400 dark:fill-slate-600', dotClass: 'bg-slate-400' },
  { key: 'reject_defect', label: 'Reject / Defect', colorClass: 'fill-rose-500 dark:fill-rose-500', dotClass: 'bg-rose-500' },
  { key: 'other', label: 'Mutasi Reguler', colorClass: 'fill-sky-400 dark:fill-sky-500', dotClass: 'bg-sky-400' },
];

export const WeeklyReturnCauseChart: React.FC<{
  weeklySeries: DistributionWeeklyPoint[];
}> = ({ weeklySeries = [] }) => {
  const [range, setRange] = useState<'12w' | '26w' | '52w'>('26w');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sliced = useMemo(() => {
    if (range === '12w') return weeklySeries.slice(-12);
    if (range === '26w') return weeklySeries.slice(-26);
    return weeklySeries.slice(-52);
  }, [weeklySeries, range]);

  const yMax = useMemo(() => {
    const m = Math.max(0, ...sliced.map((w) => w.return_qty));
    return niceCeilQty(m);
  }, [sliced]);

  const W = 940;
  const H = 250;
  const padL = 50;
  const padR = 16;
  const padT = 20;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / Math.max(1, sliced.length);
  const barW = Math.min(24, Math.max(5, slotW * 0.62));
  const yPos = (v: number) => padT + plotH - Math.min(1, Math.max(0, v / yMax)) * plotH;
  const labelEvery = sliced.length > 36 ? 4 : sliced.length > 18 ? 2 : 1;
  const active = hoverIdx !== null ? sliced[hoverIdx] : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Tren Mingguan Pengembalian Barang Store → Gudang &amp; Komposisi Penyebab
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Distribusi qty barang kembali setiap minggu (pcs) menurut penyebab utamanya.
          </p>
        </div>

        <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold">
          {([
            { id: '12w', label: '12 Mgg' },
            { id: '26w', label: '26 Mgg' },
            { id: '52w', label: '52 Mgg' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setRange(opt.id);
                setHoverIdx(null);
              }}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                range === opt.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 pt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
        {CAUSE_SERIES.map((c) => (
          <span key={c.key} className="inline-flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-xs inline-block ${c.dotClass}`} />
            {c.label}
          </span>
        ))}
      </div>

      <div className="px-3 pt-2 pb-2">
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[640px] h-auto select-none" role="img" aria-label="Grafik Retur Mingguan">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const val = yMax * t;
              const y = yPos(val);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={W - padR}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeDasharray={t === 0 ? undefined : '3 4'}
                    className={t === 0 ? 'text-slate-300 dark:text-slate-700' : 'text-slate-200 dark:text-slate-800'}
                    strokeWidth={1}
                  />
                  <text x={padL - 7} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
                    {formatQtyAxis(val)}
                  </text>
                </g>
              );
            })}

            {sliced.map((w, idx) => {
              const slotX = padL + idx * slotW;
              const cx = slotX + slotW / 2;
              const x = cx - barW / 2;
              let acc = 0;
              const isHov = hoverIdx === idx;
              const showLabel = idx % labelEvery === 0 || idx === sliced.length - 1;

              return (
                <g
                  key={w.week_key}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => setHoverIdx((p) => (p === idx ? null : idx))}
                  className="cursor-pointer"
                >
                  <rect
                    x={slotX + 1}
                    y={padT}
                    width={Math.max(2, slotW - 2)}
                    height={plotH}
                    rx={4}
                    className={isHov ? 'fill-slate-100/80 dark:fill-slate-800/70' : 'fill-transparent'}
                  />
                  {CAUSE_SERIES.map((cs) => {
                    const q = w.return_causes?.[cs.key] || 0;
                    if (q <= 0) return null;
                    const yTop = yPos(acc + q);
                    const yBot = yPos(acc);
                    const h = Math.max(1.5, yBot - yTop);
                    acc += q;
                    return (
                      <rect
                        key={cs.key}
                        x={x}
                        y={yTop}
                        width={barW}
                        height={h}
                        fillOpacity={isHov ? 1 : 0.88}
                        className={cs.colorClass}
                      />
                    );
                  })}
                  {showLabel && (
                    <text x={cx} y={H - 12} textAnchor="middle" className="fill-slate-500 text-[10px] font-semibold">
                      {w.label}
                      {w.is_partial ? '*' : ''}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 text-[11px]">
          {active ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-extrabold text-slate-900 dark:text-white">
                Mgg {active.week_start.slice(5)} ({formatNum(active.return_qty)} pcs)
              </span>
              {CAUSE_SERIES.map((cs) => {
                const q = active.return_causes?.[cs.key] || 0;
                if (q <= 0) return null;
                return (
                  <span key={cs.key}>
                    {cs.label}: <b className="font-mono">{formatNum(q)}</b>
                  </span>
                );
              })}
            </div>
          ) : (
            <span className="text-slate-500">
              Arahkan kursor atau ketuk batang minggu untuk melihat rincian pcs tiap penyebab pengembalian.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
