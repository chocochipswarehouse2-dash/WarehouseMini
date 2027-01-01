import React, { useMemo, useState } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';

export interface MonthlyTrendRow {
  month: string;
  month_name: string;
  qty_2025: number;
  amt_2025: number;
  qty_2026: number;
  amt_2026: number;
}

interface MonthlyTrendChartProps {
  monthlyTrend: MonthlyTrendRow[];
  referenceDate?: string;
  showValue?: boolean;
  prevYear?: number;
  currentYear?: number;
}

type ChartMetric = 'amt' | 'qty';

const formatIdr = (v: number) => `Rp ${Math.round(v || 0).toLocaleString('id-ID')}`;
const formatNum = (v: number) => Math.round(v || 0).toLocaleString('id-ID');

function formatCompactAxis(val: number, metric: ChartMetric): string {
  if (val <= 0) return metric === 'amt' ? 'Rp 0' : '0';
  if (metric === 'amt') {
    if (val >= 1_000_000_000) return `Rp ${(val / 1_000_000_000).toFixed(1).replace('.0', '')}M`;
    if (val >= 1_000_000) return `Rp ${Math.round(val / 1_000_000)}jt`;
    return `Rp ${Math.round(val / 1_000)}rb`;
  }
  if (val >= 1_000) return `${(val / 1_000).toFixed(1).replace('.0', '')}rb`;
  return String(Math.round(val));
}

function formatBarTop(val: number, metric: ChartMetric): string {
  if (val <= 0) return '';
  if (metric === 'amt') {
    if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}M`;
    if (val >= 1_000_000) return `${Math.round(val / 1_000_000)}jt`;
    return `${Math.round(val / 1_000)}k`;
  }
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}rb`;
  return String(Math.round(val));
}

function niceCeilMax(rawMax: number, metric: ChartMetric): number {
  if (rawMax <= 0) return metric === 'amt' ? 1_000_000_000 : 1_000;
  const step = metric === 'amt' ? 1_000_000_000 : 2_500;
  return Math.ceil((rawMax * 1.14) / step) * step;
}

export const MonthlyTrendChart: React.FC<MonthlyTrendChartProps> = ({
  monthlyTrend = [],
  referenceDate = '',
  showValue = false,
  prevYear,
  currentYear,
}) => {
  const [metric, setMetric] = useState<ChartMetric>('qty');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const activeMetric: ChartMetric = showValue ? metric : 'qty';

  const curYr = currentYear || Number(referenceDate.slice(0, 4)) || 2026;
  const prvYr = prevYear || curYr - 1;
  const refYear = referenceDate.slice(0, 4);
  const refMonth = referenceDate.slice(5, 7);
  const refDay = Number(referenceDate.slice(8, 10)) || 31;
  const isPartialCurrentMonth = Boolean(refYear === String(curYr) && refMonth && refDay < 28);

  const stats = useMemo(() => {
    const getVal = (row: MonthlyTrendRow, yr: '2025' | '2026') =>
      activeMetric === 'amt' ? (yr === '2026' ? row.amt_2026 : row.amt_2025) : yr === '2026' ? row.qty_2026 : row.qty_2025;

    let rawMax = 0;
    let total2026 = 0;
    let total2025SameMonths = 0;
    let fullMonthsCount = 0;
    let fullMonthsTotal = 0;
    let peakRow: MonthlyTrendRow | null = null;
    let peakVal = -1;

    for (const r of monthlyTrend) {
      const v25 = getVal(r, '2025');
      const v26 = getVal(r, '2026');
      if (v25 > rawMax) rawMax = v25;
      if (v26 > rawMax) rawMax = v26;
      if (v26 > 0) {
        total2026 += v26;
        const isPartial = isPartialCurrentMonth && r.month === refMonth;
        if (!isPartial) {
          total2025SameMonths += v25;
          fullMonthsCount++;
          fullMonthsTotal += v26;
        }
        if (v26 > peakVal) {
          peakVal = v26;
          peakRow = r;
        }
      }
    }

    const yMax = niceCeilMax(rawMax, activeMetric);
    const avgFull = fullMonthsCount > 0 ? fullMonthsTotal / fullMonthsCount : 0;
    const yoyFullMonthsPct =
      total2025SameMonths > 0
        ? Math.round(((fullMonthsTotal - total2025SameMonths) / total2025SameMonths) * 1000) / 10
        : 0;

    return { yMax, total2026, avgFull, peakRow, peakVal, yoyFullMonthsPct, fullMonthsCount };
  }, [monthlyTrend, activeMetric, isPartialCurrentMonth, refMonth]);

  // SVG layout coordinates
  const W = 920;
  const H = 264;
  const padL = 62;
  const padR = 16;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / Math.max(1, monthlyTrend.length);
  const barW = Math.min(20, slotW * 0.31);
  const barGap = 4;

  const yPos = (val: number) => padT + plotH - Math.min(1, Math.max(0, val / stats.yMax)) * plotH;

  const active2026Points = useMemo(() => {
    const pts: Array<{ x: number; y: number; idx: number }> = [];
    monthlyTrend.forEach((r, idx) => {
      const v26 = activeMetric === 'amt' ? r.amt_2026 : r.qty_2026;
      if (v26 > 0) {
        const cx = padL + idx * slotW + slotW / 2 + (barW + barGap) / 2;
        pts.push({ x: cx, y: yPos(v26), idx });
      }
    });
    return pts;
  }, [monthlyTrend, activeMetric, slotW, barW, stats.yMax]);

  const polylineStr = active2026Points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const activeRow = hoverIdx !== null ? monthlyTrend[hoverIdx] : null;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Tren Penjualan Bulanan ({prvYr} vs {curYr})
            </h3>
            {stats.yoyFullMonthsPct !== 0 && (
              <span
                className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  stats.yoyFullMonthsPct >= 0
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                }`}
              >
                {stats.yoyFullMonthsPct >= 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                {stats.yoyFullMonthsPct > 0 ? `+${stats.yoyFullMonthsPct}%` : `${stats.yoyFullMonthsPct}%`} YoY ({stats.fullMonthsCount} bln penuh)
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Arahkan kursor atau ketuk batang bulan untuk melihat rincian {showValue ? 'nominal, qty, dan selisih YoY.' : 'qty terjual (pcs) dan selisih YoY.'}
            {isPartialCurrentMonth ? ` (* ${monthlyTrend[Number(refMonth) - 1]?.month_name || refMonth} berjalan s/d tgl ${refDay})` : ''}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600 inline-block" />
              {prvYr}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 dark:bg-indigo-500 inline-block" />
              {curYr}
            </span>
          </div>

          {showValue && (
            <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setMetric('qty')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  activeMetric === 'qty'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Qty (pcs)
              </button>
              <button
                type="button"
                onClick={() => setMetric('amt')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  activeMetric === 'amt'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Omzet (Rp)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SVG Plot Area + Fixed Tooltip Strip */}
      <div className="px-3 pt-3 pb-2 relative">
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full min-w-[620px] h-auto select-none"
            role="img"
            aria-label={`Grafik Penjualan Bulanan ${prvYr} vs ${curYr}`}
          >
            {/* Horizontal Gridlines & Y-Axis Labels */}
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
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                  >
                    {formatCompactAxis(val, activeMetric)}
                  </text>
                </g>
              );
            })}

            {/* Columns */}
            {monthlyTrend.map((r, idx) => {
              const v25 = activeMetric === 'amt' ? r.amt_2025 : r.qty_2025;
              const v26 = activeMetric === 'amt' ? r.amt_2026 : r.qty_2026;
              const slotX = padL + idx * slotW;
              const centerX = slotX + slotW / 2;
              const x25 = centerX - barW - barGap / 2;
              const x26 = centerX + barGap / 2;
              const y25 = yPos(v25);
              const y26 = yPos(v26);
              const h25 = Math.max(v25 > 0 ? 2 : 0, padT + plotH - y25);
              const h26 = Math.max(v26 > 0 ? 2 : 0, padT + plotH - y26);
              const isHovered = hoverIdx === idx;
              const isPartial = isPartialCurrentMonth && r.month === refMonth;

              return (
                <g
                  key={r.month}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => setHoverIdx((prev) => (prev === idx ? null : idx))}
                  className="cursor-pointer"
                >
                  {/* Hover Backdrop */}
                  <rect
                    x={slotX + 2}
                    y={padT}
                    width={slotW - 4}
                    height={plotH}
                    rx={6}
                    className={
                      isHovered
                        ? 'fill-slate-100/90 dark:fill-slate-800/70'
                        : 'fill-transparent'
                    }
                  />

                  {/* 2025 Bar */}
                  <rect
                    x={x25}
                    y={y25}
                    width={barW}
                    height={h25}
                    rx={3}
                    className={
                      isHovered
                        ? 'fill-slate-400 dark:fill-slate-500 transition-colors'
                        : 'fill-slate-300 dark:fill-slate-700 transition-colors'
                    }
                  />

                  {/* 2026 Bar */}
                  <rect
                    x={x26}
                    y={y26}
                    width={barW}
                    height={h26}
                    rx={3}
                    fillOpacity={isPartial ? 0.55 : 1}
                    className={
                      isHovered
                        ? 'fill-indigo-700 dark:fill-indigo-400 transition-colors'
                        : 'fill-indigo-600 dark:fill-indigo-500 transition-colors'
                    }
                  />

                  {/* Top Value Label for 2026 */}
                  {v26 > 0 && (
                    <text
                      x={x26 + barW / 2}
                      y={y26 - 6}
                      textAnchor="middle"
                      className={`text-[9.5px] font-mono font-bold ${
                        isHovered
                          ? 'fill-indigo-700 dark:fill-indigo-300'
                          : 'fill-slate-600 dark:fill-slate-300'
                      }`}
                    >
                      {formatBarTop(v26, activeMetric)}
                    </text>
                  )}

                  {/* X-Axis Month Label */}
                  <text
                    x={centerX}
                    y={H - 12}
                    textAnchor="middle"
                    className={`text-[11px] font-bold ${
                      isHovered
                        ? 'fill-indigo-600 dark:fill-indigo-400'
                        : 'fill-slate-600 dark:fill-slate-400'
                    }`}
                  >
                    {r.month_name}
                    {isPartial ? '*' : ''}
                  </text>
                </g>
              );
            })}

            {/* Subtle Trend Polyline connecting 2026 active months */}
            {active2026Points.length >= 2 && (
              <polyline
                fill="none"
                stroke="#4338ca"
                strokeWidth={1.75}
                strokeOpacity={0.35}
                strokeDasharray="4 3"
                points={polylineStr}
                className="pointer-events-none dark:stroke-indigo-300"
              />
            )}
            {active2026Points.map((p) => (
              <circle
                key={p.idx}
                cx={p.x}
                cy={p.y}
                r={hoverIdx === p.idx ? 4 : 2.5}
                className="fill-white stroke-indigo-600 dark:stroke-indigo-400 pointer-events-none"
                strokeWidth={1.75}
              />
            ))}
          </svg>
        </div>

        {/* Active Inspection Strip (shows live breakdown for hovered/tapped month or default instruction) */}
        <div className="mt-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {activeRow ? (() => {
            const amtDiff = activeRow.amt_2025 > 0 ? ((activeRow.amt_2026 - activeRow.amt_2025) / activeRow.amt_2025) * 100 : 0;
            const qtyDiff = activeRow.qty_2025 > 0 ? ((activeRow.qty_2026 - activeRow.qty_2025) / activeRow.qty_2025) * 100 : 0;
            return (
              <>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-extrabold text-slate-900 dark:text-white">
                    {activeRow.month_name}
                    {isPartialCurrentMonth && activeRow.month === refMonth ? ` (s/d tgl ${refDay})` : ''}
                  </span>
                  {showValue ? (
                    <>
                      <span>
                        {curYr}: <b className="font-mono text-indigo-600 dark:text-indigo-400">{formatIdr(activeRow.amt_2026)}</b>{' '}
                        <span className="text-slate-500 font-mono">({formatNum(activeRow.qty_2026)} pcs)</span>
                      </span>
                      <span>
                        {prvYr}: <b className="font-mono text-slate-700 dark:text-slate-200">{formatIdr(activeRow.amt_2025)}</b>{' '}
                        <span className="text-slate-500 font-mono">({formatNum(activeRow.qty_2025)} pcs)</span>
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {curYr}: <b className="font-mono text-indigo-600 dark:text-indigo-400">{formatNum(activeRow.qty_2026)} pcs</b>
                      </span>
                      <span>
                        {prvYr}: <b className="font-mono text-slate-700 dark:text-slate-200">{formatNum(activeRow.qty_2025)} pcs</b>
                      </span>
                    </>
                  )}
                </div>
                {activeRow.qty_2026 > 0 && activeRow.qty_2025 > 0 && (
                  <div className="font-mono font-bold flex items-center gap-2">
                    {showValue && (
                      <>
                        <span className={amtDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                          Omzet {amtDiff >= 0 ? '+' : ''}{amtDiff.toFixed(1)}%
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">|</span>
                      </>
                    )}
                    <span className={qtyDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                      Qty {qtyDiff >= 0 ? '+' : ''}{qtyDiff.toFixed(1)}%
                    </span>
                  </div>
                )}
              </>
            );
          })() : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full">
              <div>
                <span className="text-slate-500">Total {curYr}: </span>
                <b className="font-mono text-slate-900 dark:text-white">
                  {activeMetric === 'amt' ? formatIdr(stats.total2026) : `${formatNum(stats.total2026)} pcs`}
                </b>
              </div>
              <div>
                <span className="text-slate-500">Rata-rata / Bulan Penuh: </span>
                <b className="font-mono text-slate-900 dark:text-white">
                  {activeMetric === 'amt' ? formatIdr(stats.avgFull) : `${formatNum(stats.avgFull)} pcs`}
                </b>
              </div>
              <div>
                <span className="text-slate-500">Puncak {curYr}: </span>
                <b className="font-mono text-indigo-600 dark:text-indigo-400">
                  {stats.peakRow
                    ? `${stats.peakRow.month_name} (${activeMetric === 'amt' ? formatIdr(stats.peakVal) : `${formatNum(stats.peakVal)} pcs`})`
                    : '-'}
                </b>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const TopOutletsBarCard: React.FC<{
  outletPerformance: any[];
  showValue?: boolean;
  prevYear?: number;
  currentYear?: number;
  useRolling90d?: boolean;
}> = ({ outletPerformance = [], showValue = false, prevYear, currentYear, useRolling90d = false }) => {
  const [sortBy, setSortBy] = useState<'amt' | 'qty'>('qty');
  const activeSort: 'amt' | 'qty' = showValue && !useRolling90d ? sortBy : 'qty';
  const curYr = currentYear || 2026;
  const prvYr = prevYear || curYr - 1;

  const getQtyVal = (o: any) =>
    useRolling90d ? Number(o.qty_90d ?? o.qty_2026) || 0 : Number(o.qty_2026) || 0;

  const topRows = useMemo(() => {
    return outletPerformance
      .filter((o) => (useRolling90d ? Number(o.qty_90d ?? o.qty_2026) || 0 : Number(o.qty_2026) || 0) > 0 || (showValue && !useRolling90d && (Number(o.amt_2026) || 0) > 0))
      .slice()
      .sort((a, b) => (activeSort === 'amt' ? (b.amt_2026 || 0) - (a.amt_2026 || 0) : getQtyVal(b) - getQtyVal(a)))
      .slice(0, 8);
  }, [outletPerformance, activeSort, showValue, useRolling90d]);

  const maxVal = Math.max(
    1,
    ...topRows.map((o) => (activeSort === 'amt' ? Number(o.amt_2026) || 0 : getQtyVal(o)))
  );

  if (topRows.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Kontribusi Penjualan Outlet Teratas ({useRolling90d ? '90 Hr Terakhir' : curYr})
          </h3>
          <p className="text-[11px] text-slate-500">
            Peringkat 8 outlet &amp; channel penjualan terbesar ({useRolling90d ? 'rolling 90 hari' : 'YTD'}) beserta pertumbuhan YoY periode sama vs {prvYr}.
          </p>
        </div>
        {showValue && !useRolling90d && (
          <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setSortBy('qty')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                activeSort === 'qty'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Urut Qty
            </button>
            <button
              type="button"
              onClick={() => setSortBy('amt')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                activeSort === 'amt'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Urut Omzet
            </button>
          </div>
        )}
      </div>

      <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
        {topRows.map((o, idx) => {
          const val = activeSort === 'amt' ? Number(o.amt_2026) || 0 : getQtyVal(o);
          const pct = Math.max(4, Math.round((val / maxVal) * 100));
          const growth = activeSort === 'amt' ? Number(o.growth_amt) || 0 : Number(o.growth_qty) || 0;
          return (
            <div key={o.outlet} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 text-[11px] font-mono font-bold text-slate-400">#{idx + 1}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100 truncate">{o.outlet}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {activeSort === 'amt' ? formatIdr(val) : `${formatNum(val)} pcs`}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                      growth >= 0
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    }`}
                  >
                    {growth > 0 ? `+${growth}%` : `${growth}%`}
                  </span>
                </div>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
