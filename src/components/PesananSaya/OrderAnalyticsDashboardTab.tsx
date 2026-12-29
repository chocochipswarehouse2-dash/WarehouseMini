import React, { useState, useEffect, useMemo, useDeferredValue, useCallback, useRef } from 'react';
import {
  Download,
  RefreshCw,
  Search,
  AlertCircle,
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  ChevronDown,
  Filter,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../types';
import {
  ALL_SERVICE_TIERS,
  ANALYTICS_CHANNEL_LABELS,
  AnalyticsChannel,
  AnalyticsDatasetResult,
  AnalyticsGranularity,
  AnalyticsOrderRecord,
  AnalyticsPresetRange,
  CancelResponsibility,
  categorizeCancelReason,
  computeChannelTrendSeries,
  computeManualPicStoreAnalytics,
  computeOrderAnalytics,
  doesFilterRequireFullHistory,
  exportOrderAnalyticsToExcel,
  fetchOrderAnalyticsDataset,
  getTodayWibDateKey,
  invalidateOrderAnalyticsCache,
  ManualPicSortBy,
  OrderAnalyticsFilter,
  rebuildAndUploadOrderAnalyticsSnapshot,
  resolveAllowedAnalyticsChannels,
  resolveFetchWindowForFilter,
  SERVICE_TIER_LABELS,
  ShippingServiceTierKey,
  TrendBucketPoint,
  YoYMonthRow,
} from '../../services/orderAnalyticsService';
import { ResponsiveSelect } from '../common/ResponsiveSelect';
import { AllRegionsModal, OrderDrilldownModal } from './OrderAnalyticsDrilldownModals';

interface OrderAnalyticsDashboardTabProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  isTabActive?: boolean;
}

type AnalyticsSectionView =
  | 'overview_trend'
  | 'shipping_courier'
  | 'cancellations'
  | 'products_size'
  | 'channels_ops'
  | 'manual_pic';

type TrendMetricMode = 'orders' | 'qty';
type TrendAllDisplayMode = 'combined' | 'split_lines';

// Pure local literals (TDZ-safe across Vite manualChunks)
const TREND_CHANNEL_SHORT_LABELS: Record<AnalyticsChannel, string> = {
  shopee: 'Shopee',
  tiktok: 'TikTok',
  website: 'Website',
  woocommerce: 'WooCommerce',
  manual: 'Manual',
  alter: 'Alter',
  iglive: 'IG Live',
};

const TREND_CHANNEL_COLORS: Record<AnalyticsChannel, string> = {
  shopee: '#ea580c',
  tiktok: '#0ea5e9',
  manual: '#4f46e5',
  website: '#0d9488',
  woocommerce: '#7c3aed',
  alter: '#d97706',
  iglive: '#db2777',
};

const PRESET_OPTIONS: Array<{ id: AnalyticsPresetRange; label: string }> = [
  { id: '7d', label: '7 Hari' },
  { id: '30d', label: '30 Hari' },
  { id: '90d', label: '90 Hari' },
  { id: 'mtd', label: 'Bulan Ini' },
  { id: 'ytd', label: 'Tahun Ini' },
  { id: 'all_yoy', label: 'Semua Tahun' },
  { id: 'custom', label: 'Custom' },
];

const GRANULARITY_OPTIONS: Array<{ id: AnalyticsGranularity; label: string }> = [
  { id: 'daily', label: 'Harian' },
  { id: 'weekly', label: 'Mingguan' },
  { id: 'monthly', label: 'Bulanan' },
];

const SECTION_VIEWS: Array<{ id: AnalyticsSectionView; label: string }> = [
  { id: 'overview_trend', label: 'Tren & YoY' },
  { id: 'shipping_courier', label: 'Layanan & Kurir' },
  { id: 'cancellations', label: 'Pembatalan & Retur' },
  { id: 'products_size', label: 'Produk & Size Mix' },
  { id: 'channels_ops', label: 'Kanal & Jam Puncak' },
  { id: 'manual_pic', label: 'PIC Store' },
];

const PIC_SORT_OPTIONS: Array<{ value: ManualPicSortBy; label: string }> = [
  { value: 'orders', label: 'Input Terbanyak' },
  { value: 'net_orders', label: 'Pesanan Bersih' },
  { value: 'qty', label: 'Qty Terbanyak' },
  { value: 'cancel_rate', label: 'Batal Tertinggi' },
];

const YOY_STROKE_COLORS = ['#94a3b8', '#0ea5e9', '#4f46e5', '#0f766e', '#d97706'];

function fmtInt(n: number): string {
  return Math.round(n || 0).toLocaleString('id-ID');
}

function fmtDec(n: number, digits = 1): string {
  return (n || 0).toLocaleString('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatDateIdShort(dateKey: string): string {
  const m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1] || m[2]} ${m[1]}`;
}

const DeltaText: React.FC<{
  deltaPct: number | null;
  invertGood?: boolean;
  suffix?: string;
}> = ({ deltaPct, invertGood = false, suffix = 'vs periode lalu' }) => {
  if (deltaPct === null || !Number.isFinite(deltaPct)) {
    return (
      <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
        Pembanding belum tersedia
      </span>
    );
  }
  const isUp = deltaPct > 0.05;
  const isDown = deltaPct < -0.05;
  const isPositiveOutcome = invertGood ? isDown : isUp;
  const isNegativeOutcome = invertGood ? isUp : isDown;

  const toneClass = isPositiveOutcome
    ? 'text-emerald-700 dark:text-emerald-400'
    : isNegativeOutcome
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-slate-500 dark:text-slate-400';

  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums ${toneClass}`}>
      {isUp && <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />}
      {isDown && <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />}
      <span>
        {deltaPct > 0 ? '+' : ''}
        {fmtDec(deltaPct, 1)}%
      </span>
      <span className="font-normal text-slate-400 dark:text-slate-500 ml-0.5">{suffix}</span>
    </span>
  );
};

// ── Interactive SVG Trend Chart (Harian w/ 7D MA, Mingguan, Bulanan) ──────────

const TrendChartSvg: React.FC<{
  series: TrendBucketPoint[];
  metric: TrendMetricMode;
  includeCancelled: boolean;
  granularity: AnalyticsGranularity;
  selectedIdx: number | null;
  onSelectIdx: (idx: number | null) => void;
  showPrevYear?: boolean;
}> = ({ series, metric, includeCancelled, granularity, selectedIdx, onSelectIdx, showPrevYear = false }) => {
  const width = 880;
  const height = 248;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const getValue = (pt: TrendBucketPoint) => {
    if (metric === 'qty') return pt.netQty;
    return includeCancelled ? pt.totalOrders : pt.netOrders;
  };

  const getPrevValue = (pt: TrendBucketPoint) => {
    if (metric === 'qty') return pt.prevYearNetQty || 0;
    return includeCancelled ? pt.prevYearTotalOrders || 0 : pt.prevYearNetOrders || 0;
  };

  const maxVal = useMemo(() => {
    let m = 0;
    for (const pt of series) {
      const v = getValue(pt);
      if (v > m) m = v;
      if (metric === 'orders' && pt.movingAvg7Orders && pt.movingAvg7Orders > m) {
        m = pt.movingAvg7Orders;
      }
      if (showPrevYear) {
        const pv = getPrevValue(pt);
        if (pv > m) m = pv;
      }
    }
    return m > 0 ? m * 1.12 : 10;
  }, [series, metric, includeCancelled, showPrevYear]);

  if (series.length === 0) {
    return (
      <div className="h-[220px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Belum ada data pesanan pada rentang dan filter yang dipilih.
      </div>
    );
  }

  const slotW = innerW / Math.max(1, series.length);
  const barW = Math.max(3, Math.min(28, slotW * 0.64));
  const yOf = (val: number) => padTop + innerH - (Math.max(0, val) / maxVal) * innerH;

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = Math.max(1, Math.ceil(series.length / 10));

  const maPath =
    metric === 'orders' && granularity === 'daily'
      ? series
          .map((pt, idx) => {
            if (pt.movingAvg7Orders === null) return '';
            const cx = padLeft + idx * slotW + slotW / 2;
            const cy = yOf(pt.movingAvg7Orders);
            return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
          })
          .filter(Boolean)
          .join(' ')
      : '';

  const prevYearPath = showPrevYear
    ? series
        .map((pt, idx) => {
          const pv = getPrevValue(pt);
          const cx = padLeft + idx * slotW + slotW / 2;
          const cy = yOf(pv);
          return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
        })
        .join(' ')
    : '';

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[540px] h-[240px] select-none"
        role="img"
        aria-label="Grafik tren pesanan"
      >
        {gridTicks.map((t) => {
          const y = padTop + innerH - t * innerH;
          const val = maxVal * t;
          const tickText = fmtInt(val);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray={t === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
              >
                {tickText}
              </text>
            </g>
          );
        })}

        {series.map((pt, idx) => {
          const val = getValue(pt);
          const xCenter = padLeft + idx * slotW + slotW / 2;
          const barX = xCenter - barW / 2;
          const barTop = yOf(val);
          const barH = Math.max(val > 0 ? 2 : 0, padTop + innerH - barTop);
          const isSelected = selectedIdx === idx;

          // Stack cancel portion visually when viewing total orders
          const showCancelSlice = metric === 'orders' && includeCancelled && pt.cancelledOrders > 0;
          const cancelH = showCancelSlice
            ? Math.min(barH, (pt.cancelledOrders / maxVal) * innerH)
            : 0;

          return (
            <g
              key={pt.key}
              className="cursor-pointer"
              onMouseEnter={() => onSelectIdx(idx)}
              onClick={() => onSelectIdx(isSelected ? null : idx)}
            >
              <rect
                x={padLeft + idx * slotW}
                y={padTop}
                width={slotW}
                height={innerH}
                fill={isSelected ? 'rgba(99, 102, 241, 0.08)' : 'transparent'}
              />
              <rect
                x={barX}
                y={barTop}
                width={barW}
                height={barH}
                rx={Math.min(3, barW / 2)}
                className={
                  isSelected
                    ? 'fill-indigo-600 dark:fill-indigo-400'
                    : pt.isPartial
                      ? 'fill-indigo-300 dark:fill-indigo-700'
                      : 'fill-indigo-500/85 dark:fill-indigo-500/80'
                }
              />
              {showCancelSlice && cancelH > 0 && (
                <rect
                  x={barX}
                  y={barTop}
                  width={barW}
                  height={Math.max(2, cancelH)}
                  rx={Math.min(2, barW / 2)}
                  className="fill-rose-500/85 dark:fill-rose-400/85"
                />
              )}
              {(idx % labelEvery === 0 || idx === series.length - 1) && (
                <text
                  x={xCenter}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                >
                  {pt.shortLabel}
                  {pt.isPartial ? '*' : ''}
                </text>
              )}
            </g>
          );
        })}

        {prevYearPath && (
          <path
            d={prevYearPath}
            fill="none"
            stroke="#0ea5e9"
            strokeWidth="2"
            strokeDasharray="5 4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {showPrevYear &&
          selectedIdx !== null &&
          series[selectedIdx] && (
            <circle
              cx={padLeft + selectedIdx * slotW + slotW / 2}
              cy={yOf(getPrevValue(series[selectedIdx]))}
              r="4"
              className="fill-sky-500 stroke-white dark:stroke-slate-900"
              strokeWidth="1.5"
            />
          )}

        {maPath && (
          <path
            d={maPath}
            fill="none"
            stroke="#0f172a"
            className="dark:stroke-amber-400"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
};

// ── Interactive Multi-Platform SVG Line Chart (Perbandingan Pisah Platform) ──

const MultiChannelTrendChartSvg: React.FC<{
  series: TrendBucketPoint[];
  channels: AnalyticsChannel[];
  metric: TrendMetricMode;
  includeCancelled: boolean;
  selectedIdx: number | null;
  onSelectIdx: (idx: number | null) => void;
}> = ({ series, channels, metric, includeCancelled, selectedIdx, onSelectIdx }) => {
  const width = 880;
  const height = 248;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const getChannelValue = (pt: TrendBucketPoint, ch: AnalyticsChannel) => {
    const m = pt.byChannel?.[ch];
    if (!m) return 0;
    if (metric === 'qty') return m.netQty;
    return includeCancelled ? m.totalOrders : m.netOrders;
  };

  const maxVal = useMemo(() => {
    let m = 0;
    for (const pt of series) {
      for (const ch of channels) {
        const v = getChannelValue(pt, ch);
        if (v > m) m = v;
      }
    }
    return m > 0 ? m * 1.12 : 10;
  }, [series, channels, metric, includeCancelled]);

  if (series.length === 0 || channels.length === 0) {
    return (
      <div className="h-[220px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Belum ada data pesanan pada rentang dan filter yang dipilih.
      </div>
    );
  }

  const slotW = innerW / Math.max(1, series.length);
  const yOf = (val: number) => padTop + innerH - (Math.max(0, val) / maxVal) * innerH;
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = Math.max(1, Math.ceil(series.length / 10));
  const showAllDots = series.length <= 16;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[540px] h-[240px] select-none"
        role="img"
        aria-label="Grafik perbandingan tren pesanan per platform"
      >
        {gridTicks.map((t) => {
          const y = padTop + innerH - t * innerH;
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray={t === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
              >
                {fmtInt(maxVal * t)}
              </text>
            </g>
          );
        })}

        {series.map((pt, idx) => {
          const xCenter = padLeft + idx * slotW + slotW / 2;
          const isSelected = selectedIdx === idx;
          return (
            <g
              key={pt.key}
              className="cursor-pointer"
              onMouseEnter={() => onSelectIdx(idx)}
              onClick={() => onSelectIdx(isSelected ? null : idx)}
            >
              <rect
                x={padLeft + idx * slotW}
                y={padTop}
                width={slotW}
                height={innerH}
                fill={isSelected ? 'rgba(99, 102, 241, 0.08)' : 'transparent'}
              />
              {isSelected && (
                <line
                  x1={xCenter}
                  x2={xCenter}
                  y1={padTop}
                  y2={padTop + innerH}
                  className="stroke-indigo-400/70 dark:stroke-indigo-500/70"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              )}
              {(idx % labelEvery === 0 || idx === series.length - 1) && (
                <text
                  x={xCenter}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                >
                  {pt.shortLabel}
                  {pt.isPartial ? '*' : ''}
                </text>
              )}
            </g>
          );
        })}

        {channels.map((ch) => {
          const color = TREND_CHANNEL_COLORS[ch];
          const pathD = series
            .map((pt, idx) => {
              const cx = padLeft + idx * slotW + slotW / 2;
              const cy = yOf(getChannelValue(pt, ch));
              return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
            })
            .join(' ');
          return (
            <g key={ch} className="pointer-events-none">
              <path
                d={pathD}
                fill="none"
                stroke={color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {showAllDots &&
                series.map((pt, idx) => {
                  const cx = padLeft + idx * slotW + slotW / 2;
                  const cy = yOf(getChannelValue(pt, ch));
                  return (
                    <circle
                      key={`${ch}-${pt.key}`}
                      cx={cx}
                      cy={cy}
                      r="2.5"
                      fill={color}
                      className="stroke-white dark:stroke-slate-900"
                      strokeWidth="1"
                    />
                  );
                })}
            </g>
          );
        })}

        {selectedIdx !== null &&
          series[selectedIdx] &&
          channels.map((ch) => {
            const color = TREND_CHANNEL_COLORS[ch];
            const cx = padLeft + selectedIdx * slotW + slotW / 2;
            const cy = yOf(getChannelValue(series[selectedIdx], ch));
            return (
              <circle
                key={`sel-${ch}`}
                cx={cx}
                cy={cy}
                r="4"
                fill={color}
                className="stroke-white dark:stroke-slate-900 pointer-events-none"
                strokeWidth="1.5"
              />
            );
          })}
      </svg>
    </div>
  );
};

// ── Multi-Year YoY Comparison SVG Chart (Jan–Des) ────────────────────────────

const YoYLineChartSvg: React.FC<{
  years: number[];
  rows: YoYMonthRow[];
  metric: 'orders' | 'qty';
}> = ({ years, rows, metric }) => {
  const width = 880;
  const height = 220;
  const padLeft = 52;
  const padRight = 20;
  const padTop = 16;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const displayYears = years.slice(-4);

  const maxVal = useMemo(() => {
    let m = 0;
    for (const row of rows) {
      for (const yr of displayYears) {
        const v = metric === 'qty' ? row.byYearQty[yr] || 0 : row.byYearOrders[yr] || 0;
        if (v > m) m = v;
      }
    }
    return m > 0 ? m * 1.12 : 10;
  }, [rows, displayYears, metric]);

  if (displayYears.length === 0) {
    return (
      <div className="h-[180px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Belum ada data histori tahunan.
      </div>
    );
  }

  const stepX = innerW / 11;
  const yOf = (val: number) => padTop + innerH - (Math.max(0, val) / maxVal) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[540px] h-[215px] select-none"
        role="img"
        aria-label="Grafik perbandingan tahun ke tahun Januari sampai Desember"
      >
        {ticks.map((t) => {
          const y = padTop + innerH - t * innerH;
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray={t === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
              >
                {fmtInt(maxVal * t)}
              </text>
            </g>
          );
        })}

        {rows.map((row, idx) => (
          <text
            key={row.monthIndex}
            x={padLeft + idx * stepX}
            y={height - 8}
            textAnchor="middle"
            className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
          >
            {row.monthLabel}
          </text>
        ))}

        {displayYears.map((yr, yIdx) => {
          const isLatest = yIdx === displayYears.length - 1;
          const color = isLatest
            ? '#4f46e5'
            : YOY_STROKE_COLORS[yIdx % (YOY_STROKE_COLORS.length - 1)];

          const points = rows.map((row, mIdx) => {
            const val = metric === 'qty' ? row.byYearQty[yr] || 0 : row.byYearOrders[yr] || 0;
            return { x: padLeft + mIdx * stepX, y: yOf(val), val };
          });

          const pathD = points
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(' ');

          return (
            <g key={yr}>
              <path
                d={pathD}
                fill="none"
                stroke={color}
                strokeWidth={isLatest ? 2.5 : 1.75}
                strokeDasharray={isLatest ? undefined : '4 3'}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {points.map((p, mIdx) => (
                <circle
                  key={`${yr}-${mIdx}`}
                  cx={p.x}
                  cy={p.y}
                  r={isLatest ? 3.2 : 2.2}
                  fill={color}
                />
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const OrderAnalyticsDashboardTab: React.FC<OrderAnalyticsDashboardTabProps> = React.memo(
  ({ session, productCatalog, onShowToast, isTabActive = true }) => {
    const allowedChannels = useMemo(
      () => resolveAllowedAnalyticsChannels(session),
      [session]
    );
    const allowedChannelsSig = allowedChannels.join(',');

    const todayKey = useMemo(() => getTodayWibDateKey(), []);
    const [sectionView, setSectionView] = useState<AnalyticsSectionView>('overview_trend');
    const [preset, setPreset] = useState<AnalyticsPresetRange>('30d');
    const [customStartDate, setCustomStartDate] = useState<string>(() => {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      return d.toISOString().slice(0, 10);
    });
    const [customEndDate, setCustomEndDate] = useState<string>(todayKey);
    const [granularity, setGranularity] = useState<AnalyticsGranularity>('daily');
    const [selectedChannels, setSelectedChannels] = useState<AnalyticsChannel[]>([]);
    const [selectedTiers, setSelectedTiers] = useState<ShippingServiceTierKey[]>([]);
    const [selectedStore, setSelectedStore] = useState<string>('ALL');
    const [picTabStoreFilter, setPicTabStoreFilter] = useState<string>('ALL');
    const [picIncludeAlter, setPicIncludeAlter] = useState<boolean>(false);
    const [picSortBy, setPicSortBy] = useState<ManualPicSortBy>('orders');
    const [picSearch, setPicSearch] = useState<string>('');
    const deferredPicSearch = useDeferredValue(picSearch);
    const [includeCancelledInTrend, setIncludeCancelledInTrend] = useState<boolean>(true);
    const [comparePrevYearTrend, setComparePrevYearTrend] = useState<boolean>(true);
    const [hideMissingMonthsBanner, setHideMissingMonthsBanner] = useState<boolean>(() => {
      try {
        return localStorage.getItem('wms_order_analytics_hide_missing_months_v1') === '1';
      } catch {
        return false;
      }
    });
    const toggleMissingMonthsBanner = (hide: boolean) => {
      setHideMissingMonthsBanner(hide);
      try {
        localStorage.setItem('wms_order_analytics_hide_missing_months_v1', hide ? '1' : '0');
      } catch {}
    };
    const [trendMetric, setTrendMetric] = useState<TrendMetricMode>('orders');
    const [trendChannelScope, setTrendChannelScope] = useState<'all' | AnalyticsChannel>('all');
    const [trendAllMode, setTrendAllMode] = useState<TrendAllDisplayMode>('combined');
    const [yoyMetric, setYoyMetric] = useState<'orders' | 'qty'>('orders');
    const [selectedTrendIdx, setSelectedTrendIdx] = useState<number | null>(null);
    const [showFilterBar, setShowFilterBar] = useState<boolean>(false);
    const [productSearch, setProductSearch] = useState<string>('');
    const deferredProductSearch = useDeferredValue(productSearch);
    const [abcFilter, setAbcFilter] = useState<'ALL' | 'A' | 'B' | 'C'>('ALL');
    const [requestFullHistory, setRequestFullHistory] = useState<boolean>(false);

    const [dataset, setDataset] = useState<AnalyticsDatasetResult | null>(null);
    const [loading, setLoading] = useState<boolean>(false);
    const [isRebuildingSnapshot, setIsRebuildingSnapshot] = useState<boolean>(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [isExporting, setIsExporting] = useState<boolean>(false);
    const [expandedCancelCat, setExpandedCancelCat] = useState<string | null>(null);
    const [showAllRegionsModal, setShowAllRegionsModal] = useState<boolean>(false);
    const [drilldownModal, setDrilldownModal] = useState<{
      open: boolean;
      title: string;
      subtitle?: string;
      records: AnalyticsOrderRecord[];
      mode: 'cancel' | 'return' | 'cancel_and_return' | 'orders';
      initialResponsibility?: 'all' | CancelResponsibility;
    }>({ open: false, title: '', records: [], mode: 'cancel' });

    const loadedCoverageRef = useRef<{
      channelSig: string;
      mode: 'recent_190d' | 'full_history';
      startKey: string;
      endKey: string;
    } | null>(null);
    const lastWatermarkCheckRef = useRef<number>(0);
    const needsDeltaSyncRef = useRef<boolean>(false);
    const prevTabActiveRef = useRef<boolean>(Boolean(isTabActive));
    const eventDebounceTimerRef = useRef<number | null>(null);

    const canViewManualPicTab =
      allowedChannels.includes('manual') || allowedChannels.includes('alter');

    const visibleSectionViews = useMemo(
      () =>
        SECTION_VIEWS.filter((v) => v.id !== 'manual_pic' || canViewManualPicTab),
      [canViewManualPicTab]
    );

    const activeFilter = useMemo<OrderAnalyticsFilter>(
      () => ({
        preset,
        customStartDate,
        customEndDate,
        granularity,
        channels: selectedChannels.length > 0 ? selectedChannels : allowedChannels,
        serviceTiers: selectedTiers,
        includeCancelledInTrend,
        storeOrigins: selectedStore !== 'ALL' ? [selectedStore] : [],
      }),
      [
        preset,
        customStartDate,
        customEndDate,
        granularity,
        selectedChannels,
        allowedChannels,
        selectedTiers,
        includeCancelledInTrend,
        selectedStore,
      ]
    );

    const fetchWindow = useMemo(
      () => resolveFetchWindowForFilter(activeFilter),
      [activeFilter]
    );

    const requiredMode = useMemo<'recent_190d' | 'full_history'>(() => {
      if (requestFullHistory || fetchWindow.isFullHistory || doesFilterRequireFullHistory(activeFilter)) {
        return 'full_history';
      }
      return 'recent_190d';
    }, [requestFullHistory, fetchWindow.isFullHistory, activeFilter]);

    const loadDataset = useCallback(
      async (
        mode: 'recent_190d' | 'full_history',
        startKey: string,
        endKey: string,
        forceRefresh = false,
        checkWatermark = false
      ) => {
        if (!allowedChannelsSig) return;
        const channelsList = allowedChannelsSig.split(',').filter(Boolean) as AnalyticsChannel[];
        if (channelsList.length === 0) return;

        if (checkWatermark) {
          lastWatermarkCheckRef.current = Date.now();
        }
        setLoading(true);
        setErrorMsg(null);
        try {
          const res = await fetchOrderAnalyticsDataset({
            allowedChannels: channelsList,
            mode,
            startKey: mode === 'full_history' ? '' : startKey,
            endKey: mode === 'full_history' ? '' : endKey,
            forceRefresh,
            checkWatermark,
          });
          loadedCoverageRef.current = {
            channelSig: allowedChannelsSig,
            mode: res.loadedMode,
            startKey: res.loadedStartKey,
            endKey: res.loadedEndKey,
          };
          needsDeltaSyncRef.current = false;
          setDataset(res);
        } catch (err: any) {
          const msg = err?.message || 'Gagal memuat data analisa pesanan.';
          setErrorMsg(msg);
          onShowToast(msg, 'error');
        } finally {
          setLoading(false);
        }
      },
      [allowedChannelsSig, onShowToast]
    );

    // Refs agar listener event tidak re-register berulang
    const latestQueryRef = useRef({ requiredMode, startKey: fetchWindow.startKey, endKey: fetchWindow.endKey, isTabActive });
    latestQueryRef.current = { requiredMode, startKey: fetchWindow.startKey, endKey: fetchWindow.endKey, isTabActive };

    // Dengarkan event pembaruan pesanan lintas tab -> tandai delta & auto-sync debounced (0 egress saat tab tertutup)
    useEffect(() => {
      if (!allowedChannelsSig) return;
      const onOrdersChanged = () => {
        needsDeltaSyncRef.current = true;
        invalidateOrderAnalyticsCache();
        if (!latestQueryRef.current.isTabActive) return;
        if (eventDebounceTimerRef.current !== null) {
          window.clearTimeout(eventDebounceTimerRef.current);
        }
        eventDebounceTimerRef.current = window.setTimeout(() => {
          eventDebounceTimerRef.current = null;
          if (!latestQueryRef.current.isTabActive) return;
          loadDataset(
            latestQueryRef.current.requiredMode,
            latestQueryRef.current.startKey,
            latestQueryRef.current.endKey,
            false,
            true
          );
        }, 800);
      };

      const events = [
        'wms_online_orders_updated',
        'wms_manual_shipment_updated',
        'wms_ig_live_orders_updated',
      ];
      events.forEach((ev) => window.addEventListener(ev, onOrdersChanged));
      return () => {
        events.forEach((ev) => window.removeEventListener(ev, onOrdersChanged));
        if (eventDebounceTimerRef.current !== null) {
          window.clearTimeout(eventDebounceTimerRef.current);
          eventDebounceTimerRef.current = null;
        }
      };
    }, [allowedChannelsSig, loadDataset]);

    // Lazy fetch & watermark check ~350B saat tab Analisa aktif (TANPA dataset/productCatalog di dependency!)
    useEffect(() => {
      const wasActive = prevTabActiveRef.current;
      prevTabActiveRef.current = Boolean(isTabActive);
      if (!isTabActive || !allowedChannelsSig) return;

      const cov = loadedCoverageRef.current;
      const covered =
        cov &&
        cov.channelSig === allowedChannelsSig &&
        (cov.mode === 'full_history' ||
          (requiredMode !== 'full_history' &&
            cov.startKey &&
            cov.endKey &&
            cov.startKey <= fetchWindow.startKey &&
            cov.endKey >= fetchWindow.endKey));

      if (!covered) {
        loadDataset(requiredMode, fetchWindow.startKey, fetchWindow.endKey, false, false);
        return;
      }

      // Saat user berpindah kembali ke tab Analisa (Keep-Alive), cek watermark ringan jika ada event / lewat cooldown 20 dtk
      if (!wasActive) {
        const cooldownElapsed = Date.now() - lastWatermarkCheckRef.current > 20_000;
        if (needsDeltaSyncRef.current || cooldownElapsed) {
          loadDataset(requiredMode, fetchWindow.startKey, fetchWindow.endKey, false, true);
        }
      }
    }, [isTabActive, allowedChannelsSig, requiredMode, fetchWindow.startKey, fetchWindow.endKey, loadDataset]);

    // Auto-sesuaikan granularitas yang paling masuk akal saat berpindah preset
    const handleSelectPreset = (next: AnalyticsPresetRange) => {
      setPreset(next);
      setSelectedTrendIdx(null);
      if (next === '7d' || next === '30d' || next === 'mtd') {
        setGranularity('daily');
      } else if (next === '90d') {
        setGranularity('weekly');
      } else if (next === 'ytd' || next === 'all_yoy') {
        setGranularity('monthly');
      }
    };

    const toggleChannelFilter = (ch: AnalyticsChannel) => {
      setSelectedChannels((prev) =>
        prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]
      );
      setSelectedTrendIdx(null);
    };

    const toggleTierFilter = (tier: ShippingServiceTierKey) => {
      setSelectedTiers((prev) =>
        prev.includes(tier) ? prev.filter((t) => t !== tier) : [...prev, tier]
      );
      setSelectedTrendIdx(null);
    };

    const analytics = useMemo(() => {
      return computeOrderAnalytics(dataset?.records || [], activeFilter, productCatalog);
    }, [dataset?.records, activeFilter, productCatalog]);

    const availableManualStores = useMemo(() => {
      const counts = new Map<string, number>();
      const recs = dataset?.records || [];
      for (const r of recs) {
        if ((r.channel === 'manual' || r.channel === 'alter') && r.storeOrigin) {
          counts.set(r.storeOrigin, (counts.get(r.storeOrigin) || 0) + 1);
        }
      }
      return Array.from(counts.entries())
        .map(([store, count]) => ({ store, count }))
        .sort((a, b) => b.count - a.count || a.store.localeCompare(b.store));
    }, [dataset?.records]);

    const globalStoreSelectOptions = useMemo(
      () => [
        { value: 'ALL', label: 'Semua Store (Semua Kanal)' },
        ...availableManualStores.map((s) => ({
          value: s.store,
          label: s.store,
          meta: `${fmtInt(s.count)} ord`,
        })),
      ],
      [availableManualStores]
    );

    const effectivePicStore = selectedStore !== 'ALL' ? selectedStore : picTabStoreFilter;

    const picAnalytics = useMemo(() => {
      return computeManualPicStoreAnalytics(dataset?.records || [], {
        startKey: analytics.kpi.periodStartKey,
        endKey: analytics.kpi.periodEndKey,
        storeFilter: effectivePicStore,
        includeAlter: picIncludeAlter,
        sortBy: picSortBy,
      });
    }, [
      dataset?.records,
      analytics.kpi.periodStartKey,
      analytics.kpi.periodEndKey,
      effectivePicStore,
      picIncludeAlter,
      picSortBy,
    ]);

    const picTabStoreSelectOptions = useMemo(
      () => [
        {
          value: 'ALL',
          label: 'Semua Store',
          meta: `${fmtInt(picAnalytics.stores.reduce((s, x) => s + x.totalOrders, 0))} ord`,
        },
        ...picAnalytics.stores.map((s) => ({
          value: s.store,
          label: s.store,
          meta: `${fmtInt(s.totalOrders)} ord`,
        })),
      ],
      [picAnalytics.stores]
    );

    const filteredPicRankings = useMemo(() => {
      const q = deferredPicSearch.trim().toLowerCase();
      if (!q) return picAnalytics.picRankings;
      return picAnalytics.picRankings.filter(
        (row) =>
          row.picName.toLowerCase().includes(q) ||
          row.store.toLowerCase().includes(q)
      );
    }, [picAnalytics.picRankings, deferredPicSearch]);

    const filteredTopProducts = useMemo(() => {
      const q = deferredProductSearch.trim().toLowerCase();
      return analytics.topProducts.filter((p) => {
        if (abcFilter !== 'ALL' && p.abcClass !== abcFilter) return false;
        if (!q) return true;
        return (
          p.sku.toLowerCase().includes(q) ||
          p.nama_produk.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.size.toLowerCase().includes(q)
        );
      });
    }, [analytics.topProducts, deferredProductSearch, abcFilter]);

    const effectiveTrendChannel: 'all' | AnalyticsChannel =
      trendChannelScope !== 'all' && activeFilter.channels.includes(trendChannelScope)
        ? trendChannelScope
        : 'all';

    const channelPeriodSummaryMap = useMemo(() => {
      const map = new Map<AnalyticsChannel, { totalOrders: number; netOrders: number; netQty: number }>();
      for (const ch of analytics.channels) {
        map.set(ch.channel, {
          totalOrders: ch.totalOrders,
          netOrders: ch.netOrders,
          netQty: ch.netQty,
        });
      }
      return map;
    }, [analytics.channels]);

    const splitPlotChannels = useMemo(
      () => activeFilter.channels.filter((ch) => (channelPeriodSummaryMap.get(ch)?.totalOrders || 0) > 0),
      [activeFilter.channels, channelPeriodSummaryMap]
    );

    const effectiveTrendAllMode: TrendAllDisplayMode =
      effectiveTrendChannel === 'all' && splitPlotChannels.length >= 2 ? trendAllMode : 'combined';

    const activeTrendSeries = useMemo(() => {
      if (effectiveTrendChannel === 'all') return analytics.trendSeries;
      return computeChannelTrendSeries(
        dataset?.records || [],
        analytics.trendSeries,
        effectiveTrendChannel,
        activeFilter
      );
    }, [effectiveTrendChannel, analytics.trendSeries, dataset?.records, activeFilter]);

    const inspectedIdx = useMemo(() => {
      if (activeTrendSeries.length === 0) return -1;
      if (selectedTrendIdx !== null && activeTrendSeries[selectedTrendIdx]) {
        return selectedTrendIdx;
      }
      return activeTrendSeries.length - 1;
    }, [activeTrendSeries, selectedTrendIdx]);

    const inspectedPoint = inspectedIdx >= 0 ? activeTrendSeries[inspectedIdx] : null;
    const inspectedCombinedPoint =
      inspectedIdx >= 0 ? analytics.trendSeries[inspectedIdx] || null : null;

    const handleRefresh = () => {
      invalidateOrderAnalyticsCache();
      loadDataset(requiredMode, fetchWindow.startKey, fetchWindow.endKey, true, false);
    };

    const handleRebuildSnapshot = async () => {
      if (!dataset || isRebuildingSnapshot || loading) return;
      setIsRebuildingSnapshot(true);
      try {
        const actorName = session?.name || session?.username || 'Admin';
        const meta = await rebuildAndUploadOrderAnalyticsSnapshot({
          records: dataset.records,
          maxOnlineUpdatedAt: dataset.latestOnlineUpdatedAt || dataset.snapshotMaxUpdatedAt || new Date().toISOString(),
          actorName,
        });
        const kb = Math.round((meta.core_bytes || 0) / 1024);
        onShowToast(
          `Snapshot terkompresi diperbarui (${fmtInt(meta.summary_json?.online_rows || 0)} pesanan · ${fmtInt(kb)} KB).`,
          'success'
        );
        await loadDataset(requiredMode, fetchWindow.startKey, fetchWindow.endKey, false, false);
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal memperbarui snapshot terkompresi.', 'error');
      } finally {
        setIsRebuildingSnapshot(false);
      }
    };

    const handleExportExcel = async () => {
      if (analytics.totalRecordsAnalyzed === 0) {
        onShowToast('Tidak ada data pesanan untuk diekspor pada periode ini.', 'warning');
        return;
      }
      setIsExporting(true);
      try {
        const fileName = await exportOrderAnalyticsToExcel(analytics, activeFilter);
        onShowToast(`Laporan Excel berhasil diunduh: ${fileName}`, 'success');
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal membuat file Excel analisa pesanan.', 'error');
      } finally {
        setIsExporting(false);
      }
    };

    const activeFilterCount =
      selectedChannels.length + selectedTiers.length + (selectedStore !== 'ALL' ? 1 : 0);
    const { kpi } = analytics;
    const maxDowOrders = Math.max(1, ...analytics.dayOfWeek.map((d) => d.totalOrders));
    const maxHourOrders = Math.max(1, ...analytics.hourOfDay.map((h) => h.totalOrders));

    return (
      <div className="w-full max-w-full space-y-4 pb-6">
        {/* Top Toolbar (Flat L1 Surface, Anti-SLOP, Flex-Wrap Anti-Potong) */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="min-w-[240px] flex-1">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Analisa Pesanan Lintas Kanal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                <span>
                  {formatDateIdShort(kpi.periodStartKey)} – {formatDateIdShort(kpi.periodEndKey)}
                </span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{fmtInt(analytics.totalRecordsAnalyzed)} pesanan dianalisa</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>
                  {dataset?.sourceMode === 'snapshot_delta'
                    ? `Snapshot terkompresi (${fmtInt(Math.round((dataset.snapshotCompressedBytes || 0) / 1024))} KB)`
                    : dataset?.loadedMode === 'full_history'
                      ? 'Histori penuh multi-tahun aktif'
                      : 'Mode Qty & Volume (berdasarkan tgl pesanan)'}
                </span>
                {dataset && dataset.sourceMode === 'snapshot_delta' && dataset.deltaRowsMerged > 0 && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                      +{fmtInt(dataset.deltaRowsMerged)} update baru
                    </span>
                  </>
                )}
                {dataset && dataset.duplicateRowsSkipped > 0 && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-slate-500">
                      {fmtInt(dataset.duplicateRowsSkipped)} duplikat disaring
                    </span>
                  </>
                )}
                {selectedStore !== 'ALL' && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                      Store: {selectedStore}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStore('ALL');
                        setSelectedTrendIdx(null);
                      }}
                      className="ml-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Hapus
                    </button>
                  </>
                )}
                {dataset?.truncatedOnlineCap && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-400">
                      Batas penarikan online tercapai
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {dataset &&
                ((dataset.sourceMode === 'snapshot_delta' && dataset.deltaRowsMerged > 0) ||
                  (dataset.sourceMode === 'direct_query' && dataset.loadedMode === 'full_history')) && (
                  <button
                    type="button"
                    onClick={handleRebuildSnapshot}
                    disabled={loading || isRebuildingSnapshot}
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isRebuildingSnapshot ? 'Mengompresi...' : 'Kompresi Snapshot'}
                  </button>
                )}
              {dataset?.loadedMode !== 'full_history' && (
                <button
                  type="button"
                  onClick={() => setRequestFullHistory(true)}
                  disabled={loading}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Muat Semua Tahun (YoY)
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowFilterBar((v) => !v)}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showFilterBar || activeFilterCount > 0
                    ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>
                  Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={loading}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={loading || isExporting || analytics.totalRecordsAnalyzed === 0}
                className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExporting ? 'Menyiapkan...' : 'Export Excel'}</span>
              </button>
            </div>
          </div>

          {/* Preset Rentang Waktu + Custom Date Picker */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg overflow-x-auto max-w-full">
              {PRESET_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectPreset(opt.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    preset === opt.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="date"
                  value={customStartDate}
                  max={todayKey}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-mono text-xs"
                />
                <span className="text-slate-400">s/d</span>
                <input
                  type="date"
                  value={customEndDate}
                  max={todayKey}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-mono text-xs"
                />
              </div>
            )}
          </div>

          {/* Filter Kanal & Tier Layanan (Collapsible) */}
          {showFilterBar && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 w-24 shrink-0">
                  Kanal:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {allowedChannels.map((ch) => {
                    const active = selectedChannels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannelFilter(ch)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {ANALYTICS_CHANNEL_LABELS[ch]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 w-24 shrink-0">
                  Layanan Kirim:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ALL_SERVICE_TIERS.map((tier) => {
                    const active = selectedTiers.includes(tier);
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => toggleTierFilter(tier)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {SERVICE_TIER_LABELS[tier]}
                      </button>
                    );
                  })}
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChannels([]);
                        setSelectedTiers([]);
                        setSelectedStore('ALL');
                        setSelectedTrendIdx(null);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              </div>

              {canViewManualPicTab && availableManualStores.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 w-24 shrink-0">
                    Store (Manual):
                  </span>
                  <div className="w-full sm:w-72">
                    <ResponsiveSelect
                      options={globalStoreSelectOptions}
                      value={selectedStore}
                      defaultValue="ALL"
                      onChange={(val) => {
                        setSelectedStore(val);
                        setSelectedTrendIdx(null);
                      }}
                      ariaLabel="Filter Store Manual Shipment"
                      title="Filter Store (Manual Shipment)"
                      subtitle="Membatasi analisa ke pesanan Manual/Alter milik store terpilih"
                      searchPlaceholder="Cari nama store..."
                      size="sm"
                      desktopWidth={300}
                    />
                  </div>
                  {selectedStore !== 'ALL' && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Menampilkan pesanan Manual/Alter dari <strong className="text-slate-800 dark:text-slate-200">{selectedStore}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Error State */}
        {errorMsg && (
          <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Loading Skeleton (Geometry-Matched Single L1 Surface) */}
        {loading && !dataset ? (
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-2 lg:grid-cols-6 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="p-4 space-y-2">
                  <div className="h-3 w-20 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-6 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800/60 rounded" />
                </div>
              ))}
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 h-[300px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              Menyiapkan data analisa lintas kanal...
            </div>
          </div>
        ) : (
          <>
            {/* Executive 6-Metric KPI Strip (1 Unified L1 Flat Surface with Hairline Dividers) */}
            <section
              aria-label="Ringkasan Metrik Utama"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800 overflow-hidden"
            >
              <div className="p-4 space-y-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Total Pesanan
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {fmtInt(kpi.totalOrders.current)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Bersih {fmtInt(kpi.netOrders.current)} · Selesai {fmtDec(kpi.fulfilmentCompletionPct, 0)}%
                </div>
                <DeltaText deltaPct={kpi.totalOrders.deltaPct} />
              </div>

              <div className="p-4 space-y-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Qty Bersih Terjual
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {fmtInt(kpi.netQty.current)}{' '}
                  <span className="text-xs font-normal text-slate-400">pcs</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  UPT {fmtDec(kpi.upt, 2)} pcs/pesanan
                </div>
                <DeltaText deltaPct={kpi.netQty.deltaPct} />
              </div>

              <div className="p-4 space-y-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Rata-rata / Hari
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {fmtDec(kpi.avgDailyOrders, 1)}{' '}
                  <span className="text-xs font-normal text-slate-400">ord</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {fmtDec(kpi.avgDailyNetQty, 1)} pcs/hari · {kpi.periodDays} hari
                </div>
                <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                  Basis murni qty produk
                </div>
              </div>

              <div className="p-4 space-y-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Rasio Pembatalan
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {fmtDec(kpi.cancelRatePct, 1)}%
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {fmtInt(kpi.cancelledOrders.current)} batal · {fmtInt(kpi.returnedOrders.current)} retur
                </div>
                <DeltaText deltaPct={kpi.cancelledOrders.deltaPct} invertGood suffix="jml batal" />
              </div>

              <div className="p-4 space-y-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Instan &amp; Same Day
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {fmtDec(kpi.instantSamedaySharePct, 1)}%
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {fmtInt(
                    (analytics.serviceTiers.find((t) => t.tier === 'instant')?.totalOrders || 0) +
                      (analytics.serviceTiers.find((t) => t.tier === 'sameday')?.totalOrders || 0)
                  )}{' '}
                  pesanan kilat
                </div>
                <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                  Puncak: {analytics.peakHourLabel}
                </div>
              </div>

              <div className="p-4 space-y-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Keranjang &amp; Retensi
                </div>
                <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {fmtDec(kpi.multiItemOrderPct, 1)}%
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Multi-item (&ge;2 pcs) · PO {fmtDec(kpi.preorderSharePct, 1)}%
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Repeat buyer {fmtDec(kpi.repeatBuyerPct, 1)}% ({fmtInt(kpi.uniqueBuyers)})
                </div>
              </div>
            </section>

            {/* Sub-View Segmented Switcher */}
            <nav
              aria-label="Bagian Analisa Pesanan"
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-xl overflow-x-auto max-w-full"
            >
              {visibleSectionViews.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => setSectionView(view.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                    sectionView === view.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {view.label}
                </button>
              ))}
            </nav>

            {/* ── VIEW 1: TREN & YEAR-OVER-YEAR (YoY) ───────────────────────────── */}
            {sectionView === 'overview_trend' && (
              <div className="space-y-4">
                {/* Grafik Pergerakan Tren Harian / Mingguan / Bulanan */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-[240px] flex-1">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        Pergerakan Tren Pesanan
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {effectiveTrendChannel !== 'all'
                          ? `${ANALYTICS_CHANNEL_LABELS[effectiveTrendChannel]} saja`
                          : effectiveTrendAllMode === 'split_lines'
                            ? 'Perbandingan garis per platform'
                            : selectedChannels.length > 0
                              ? 'Kanal terpilih (gabungan)'
                              : 'Semua platform (gabungan)'}
                        {' · '}
                        {effectiveTrendAllMode === 'split_lines'
                          ? granularity === 'daily'
                            ? 'Tren harian · Tanda * menandakan hari berjalan'
                            : granularity === 'weekly'
                              ? 'Agregasi mingguan (mulai Senin) · Tanda * menandakan minggu parsial / berjalan'
                              : 'Agregasi bulanan · Tanda * menandakan bulan parsial / berjalan'
                          : granularity === 'daily'
                            ? 'Bar harian disertai garis rata-rata bergerak 7 hari · Tanda * menandakan hari berjalan'
                            : granularity === 'weekly'
                              ? 'Agregasi mingguan (mulai Senin) · Tanda * menandakan minggu parsial / berjalan'
                              : 'Agregasi bulanan · Tanda * menandakan bulan parsial / berjalan'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                        {GRANULARITY_OPTIONS.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => {
                              setGranularity(g.id);
                              setSelectedTrendIdx(null);
                            }}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                              granularity === g.id
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {g.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                        {(
                          [
                            { id: 'orders', label: 'Pesanan' },
                            { id: 'qty', label: 'Qty' },
                          ] as Array<{ id: TrendMetricMode; label: string }>
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setTrendMetric(m.id)}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                              trendMetric === m.id
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      {trendMetric === 'orders' && (
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none pl-1">
                          <input
                            type="checkbox"
                            checked={includeCancelledInTrend}
                            onChange={(e) => setIncludeCancelledInTrend(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>Sertakan batal</span>
                        </label>
                      )}

                      {effectiveTrendAllMode !== 'split_lines' &&
                        activeTrendSeries.some((pt) => (pt.prevYearTotalOrders || 0) > 0) && (
                          <label className="inline-flex items-center gap-1.5 text-xs text-sky-700 dark:text-sky-300 font-semibold cursor-pointer select-none pl-1">
                            <input
                              type="checkbox"
                              checked={comparePrevYearTrend}
                              onChange={(e) => setComparePrevYearTrend(e.target.checked)}
                              className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                            />
                            <span>Bandingkan Tahun Lalu (YoY)</span>
                          </label>
                        )}
                    </div>
                  </div>

                  {/* Pemilih Platform: Semua Platform (Gabungan / Pisah Platform) atau 1 Platform */}
                  {activeFilter.channels.length > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg overflow-x-auto no-scrollbar max-w-full">
                        <button
                          type="button"
                          onClick={() => setTrendChannelScope('all')}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                            effectiveTrendChannel === 'all'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {selectedChannels.length > 0 ? 'Semua Terpilih' : 'Semua Platform'}
                        </button>
                        {activeFilter.channels.map((ch) => {
                          const isActive = effectiveTrendChannel === ch;
                          const summary = channelPeriodSummaryMap.get(ch);
                          const count =
                            trendMetric === 'qty'
                              ? summary?.netQty || 0
                              : includeCancelledInTrend
                                ? summary?.totalOrders || 0
                                : summary?.netOrders || 0;
                          const showDot = isActive || effectiveTrendAllMode === 'split_lines';
                          return (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => setTrendChannelScope(ch)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                              } ${count === 0 ? 'opacity-60' : ''}`}
                            >
                              {showDot && (
                                <span
                                  className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: TREND_CHANNEL_COLORS[ch] }}
                                  aria-hidden="true"
                                />
                              )}
                              <span>{TREND_CHANNEL_SHORT_LABELS[ch]}</span>
                              {count > 0 && (
                                <span className="text-[10.5px] font-normal text-slate-400 dark:text-slate-500 tabular-nums">
                                  {fmtInt(count)}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {effectiveTrendChannel === 'all' && splitPlotChannels.length >= 2 && (
                        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                          {(
                            [
                              { id: 'combined', label: 'Gabungan' },
                              { id: 'split_lines', label: 'Pisah Platform' },
                            ] as Array<{ id: TrendAllDisplayMode; label: string }>
                          ).map((mode) => (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => setTrendAllMode(mode.id)}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                                effectiveTrendAllMode === mode.id
                                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                              }`}
                            >
                              {mode.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {(() => {
                    if (effectiveTrendAllMode === 'split_lines') {
                      return (
                        <>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {splitPlotChannels.map((ch) => {
                              const summary = channelPeriodSummaryMap.get(ch);
                              const total =
                                trendMetric === 'qty'
                                  ? summary?.netQty || 0
                                  : includeCancelledInTrend
                                    ? summary?.totalOrders || 0
                                    : summary?.netOrders || 0;
                              return (
                                <button
                                  key={ch}
                                  type="button"
                                  onClick={() => setTrendChannelScope(ch)}
                                  title={`Klik untuk fokus ke grafik ${ANALYTICS_CHANNEL_LABELS[ch]}`}
                                  className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                                >
                                  <span
                                    className="inline-block w-3.5 h-0.5 rounded-full shrink-0"
                                    style={{ backgroundColor: TREND_CHANNEL_COLORS[ch] }}
                                    aria-hidden="true"
                                  />
                                  <span className="font-semibold">{TREND_CHANNEL_SHORT_LABELS[ch]}</span>
                                  <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                                    {fmtInt(total)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          <MultiChannelTrendChartSvg
                            series={activeTrendSeries}
                            channels={splitPlotChannels}
                            metric={trendMetric}
                            includeCancelled={includeCancelledInTrend}
                            selectedIdx={selectedTrendIdx}
                            onSelectIdx={setSelectedTrendIdx}
                          />
                        </>
                      );
                    }

                    const hasPrevData = activeTrendSeries.some(
                      (pt) => (pt.prevYearTotalOrders || 0) > 0
                    );
                    const showOverlay = comparePrevYearTrend && hasPrevData;
                    return (
                      <>
                        {showOverlay && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="inline-block w-2.5 h-2.5 rounded-xs bg-indigo-500/85" />
                              Periode ini
                            </span>
                            {trendMetric === 'orders' && granularity === 'daily' && (
                              <span className="inline-flex items-center gap-1.5">
                                <span className="inline-block w-4 h-0.5 bg-slate-900 dark:bg-amber-400" />
                                Rata-rata 7 hari
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-300 font-semibold">
                              <span className="inline-block w-4 h-0 border-t-2 border-dashed border-sky-500" />
                              Tahun lalu (tanggal sama)
                            </span>
                          </div>
                        )}
                        <TrendChartSvg
                          series={activeTrendSeries}
                          metric={trendMetric}
                          includeCancelled={includeCancelledInTrend}
                          granularity={granularity}
                          selectedIdx={selectedTrendIdx}
                          onSelectIdx={setSelectedTrendIdx}
                          showPrevYear={showOverlay}
                        />
                      </>
                    );
                  })()}

                  {/* Inspection Strip (Unboxed Flat Divider, Zero Nested Card) */}
                  {inspectedPoint && (() => {
                    const currVal =
                      trendMetric === 'qty'
                        ? inspectedPoint.netQty
                        : includeCancelledInTrend
                          ? inspectedPoint.totalOrders
                          : inspectedPoint.netOrders;
                    const prevVal =
                      trendMetric === 'qty'
                        ? inspectedPoint.prevYearNetQty || 0
                        : includeCancelledInTrend
                          ? inspectedPoint.prevYearTotalOrders || 0
                          : inspectedPoint.prevYearNetOrders || 0;
                    const showPrevDetail =
                      effectiveTrendAllMode !== 'split_lines' &&
                      comparePrevYearTrend &&
                      activeTrendSeries.some((pt) => (pt.prevYearTotalOrders || 0) > 0);
                    const deltaPct = prevVal > 0 ? ((currVal - prevVal) / prevVal) * 100 : null;
                    const combinedValForShare = inspectedCombinedPoint
                      ? trendMetric === 'qty'
                        ? inspectedCombinedPoint.netQty
                        : includeCancelledInTrend
                          ? inspectedCombinedPoint.totalOrders
                          : inspectedCombinedPoint.netOrders
                      : 0;
                    const shareOfCombinedPct =
                      effectiveTrendChannel !== 'all' && combinedValForShare > 0
                        ? (currVal / combinedValForShare) * 100
                        : null;
                    const channelBreakdown =
                      effectiveTrendChannel === 'all' && inspectedPoint.byChannel
                        ? activeFilter.channels
                            .map((ch) => {
                              const m = inspectedPoint.byChannel?.[ch];
                              const val = !m
                                ? 0
                                : trendMetric === 'qty'
                                  ? m.netQty
                                  : includeCancelledInTrend
                                    ? m.totalOrders
                                    : m.netOrders;
                              return { ch, val };
                            })
                            .filter((x) => x.val > 0)
                            .sort((a, b) => b.val - a.val)
                        : [];

                    return (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            Detail Titik
                            {effectiveTrendChannel !== 'all'
                              ? ` · ${TREND_CHANNEL_SHORT_LABELS[effectiveTrendChannel]}`
                              : ''}
                            : {inspectedPoint.label}
                            {inspectedPoint.isPartial
                              ? inspectedPoint.partialNote
                                ? ` (Parsial: ${inspectedPoint.partialNote} *)`
                                : ' (Periode berjalan *)'
                              : ''}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300 tabular-nums">
                            <span>Total: <strong>{fmtInt(inspectedPoint.totalOrders)}</strong></span>
                            <span>Bersih: <strong>{fmtInt(inspectedPoint.netOrders)}</strong></span>
                            <span className="text-rose-700 dark:text-rose-400">
                              Batal: <strong>{fmtInt(inspectedPoint.cancelledOrders)}</strong>
                            </span>
                            <span>Qty: <strong>{fmtInt(inspectedPoint.netQty)} pcs</strong></span>
                            <span>Kilat: <strong>{fmtInt(inspectedPoint.instantSamedayOrders)}</strong></span>
                            {shareOfCombinedPct !== null && (
                              <span>
                                Porsi: <strong>{fmtDec(shareOfCombinedPct, 1)}%</strong>
                              </span>
                            )}
                            {showPrevDetail && (
                              <span className="text-sky-700 dark:text-sky-300">
                                {inspectedPoint.prevYearLabel || 'Tahun lalu'}:{' '}
                                <strong>
                                  {fmtInt(prevVal)} {trendMetric === 'qty' ? 'pcs' : 'pesanan'}
                                </strong>
                                {deltaPct !== null && (
                                  <strong
                                    className={
                                      deltaPct >= 0
                                        ? ' text-emerald-700 dark:text-emerald-400 ml-1'
                                        : ' text-rose-700 dark:text-rose-400 ml-1'
                                    }
                                  >
                                    ({deltaPct >= 0 ? '+' : ''}
                                    {fmtDec(deltaPct, 1)}%)
                                  </strong>
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        {channelBreakdown.length > 0 && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {channelBreakdown.map(({ ch, val }) => (
                              <button
                                key={ch}
                                type="button"
                                onClick={() => setTrendChannelScope(ch)}
                                title={`Klik untuk melihat tren ${ANALYTICS_CHANNEL_LABELS[ch]} saja`}
                                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                              >
                                <span
                                  className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: TREND_CHANNEL_COLORS[ch] }}
                                  aria-hidden="true"
                                />
                                <span>{TREND_CHANNEL_SHORT_LABELS[ch]}</span>
                                <strong className="text-slate-700 dark:text-slate-200">
                                  {fmtInt(val)}
                                  {trendMetric === 'qty' ? ' pcs' : ''}
                                </strong>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </section>

                {/* Perbandingan Tahun-ke-Tahun (Year-over-Year / YoY) */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-[240px] flex-1">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        Perbandingan Tahun-ke-Tahun (YoY)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Membandingkan pola musiman Januari–Desember lintas tahun · Pertumbuhan tahun berjalan dihitung setara YTD (tanggal sama)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {dataset?.loadedMode !== 'full_history' && (
                        <button
                          type="button"
                          onClick={() => setRequestFullHistory(true)}
                          className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Tarik Histori Tahun Sebelumnya
                        </button>
                      )}
                      <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setYoyMetric('orders')}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                            yoyMetric === 'orders'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Pesanan
                        </button>
                        <button
                          type="button"
                          onClick={() => setYoyMetric('qty')}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                            yoyMetric === 'qty'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Qty (pcs)
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Ringkasan Tahunan */}
                  {analytics.missingMonthsByChannel.length > 0 && (
                    hideMissingMonthsBanner ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => toggleMissingMonthsBanner(false)}
                          className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                        >
                          Tampilkan info cakupan arsip ({analytics.missingMonthsByChannel.length} kanal)
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 leading-relaxed flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <strong>Cakupan arsip belum penuh:</strong>{' '}
                          {analytics.missingMonthsByChannel.map((g, i) => (
                            <span key={g.channel}>
                              {i > 0 ? ' · ' : ''}
                              {g.label} belum memiliki data bulan{' '}
                              <span className="font-mono">
                                {g.months.length > 4
                                  ? `${g.months[0]} s/d ${g.months[g.months.length - 1]} (${g.months.length} bln)`
                                  : g.months.join(', ')}
                              </span>
                            </span>
                          ))}
                          . Perbandingan YoY perlu dibaca dengan mempertimbangkan bulan yang belum diimpor.
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleMissingMonthsBanner(true)}
                          className="text-[11px] font-semibold text-amber-800/80 dark:text-amber-200/80 hover:text-amber-950 dark:hover:text-white whitespace-nowrap shrink-0 px-1.5 py-0.5 rounded hover:bg-amber-100/80 dark:hover:bg-amber-900/40 cursor-pointer"
                        >
                          Sembunyikan
                        </button>
                      </div>
                    )
                  )}

                  {analytics.yoyYearTotals.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pb-3 border-b border-slate-100 dark:border-slate-800 text-xs tabular-nums">
                      {analytics.yoyYearTotals.slice(-4).map((yt, idx, arr) => {
                        const isLatest = idx === arr.length - 1;
                        const strokeColor = isLatest
                          ? '#4f46e5'
                          : YOY_STROKE_COLORS[idx % (YOY_STROKE_COLORS.length - 1)];
                        return (
                          <div key={yt.year} className="flex items-center gap-2">
                            <span
                              className="inline-block w-3 h-0.5 rounded"
                              style={{ backgroundColor: strokeColor }}
                              aria-hidden="true"
                            />
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {yt.year}
                              {yt.isCurrentYear ? '*' : ''}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">
                              {fmtInt(yt.totalOrders)} pesanan · {fmtInt(yt.netQty)} pcs
                            </span>
                            {yt.fairYtdDeltaPct !== null && (
                              <span
                                className={
                                  yt.fairYtdDeltaPct >= 0
                                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                    : 'text-rose-700 dark:text-rose-400 font-semibold'
                                }
                              >
                                ({yt.fairYtdDeltaPct >= 0 ? '+' : ''}
                                {fmtDec(yt.fairYtdDeltaPct, 1)}% YoY
                                {yt.isCurrentYear ? ' YTD' : ''})
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <YoYLineChartSvg
                    years={analytics.yoyYears}
                    rows={analytics.yoyMonthlyRows}
                    metric={yoyMetric}
                  />

                  {/* MOBILE APP LIST (< md) — YoY Bulanan */}
                  <div className="block md:hidden border-t border-slate-100 dark:border-slate-800 pt-2 divide-y divide-slate-100 dark:divide-slate-800/70">
                    {analytics.yoyMonthlyRows.map((row) => {
                      const delta = yoyMetric === 'qty' ? row.yoyQtyDeltaPct : row.yoyOrdersDeltaPct;
                      const recentYears = analytics.yoyYears.slice(-4);
                      return (
                        <div key={`m_yoy_${row.monthIndex}`} className="py-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              {row.monthLabel}{row.isLatestPartial ? ' *' : ''}
                            </span>
                            <span className="font-mono text-xs tabular-nums">
                              {delta === null ? (
                                <span className="text-slate-400">–</span>
                              ) : (
                                <span className={delta >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-rose-700 dark:text-rose-400 font-bold'}>
                                  {delta >= 0 ? '+' : ''}{fmtDec(delta, 1)}% YoY
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-1.5 text-center font-mono text-[10.5px] tabular-nums">
                            {recentYears.map((yr) => {
                              const val = yoyMetric === 'qty' ? row.byYearQty[yr] || 0 : row.byYearOrders[yr] || 0;
                              return (
                                <div key={yr}>
                                  <div className="text-[9px] text-slate-400 font-bold">{yr}</div>
                                  <div className="font-bold text-slate-800 dark:text-slate-100">{val > 0 ? fmtInt(val) : '–'}</div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Tabel Bulanan Jan–Des YoY (DESKTOP >= md) */}
                  <div className="hidden md:block overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 font-semibold">Bulan</th>
                          {analytics.yoyYears.slice(-4).map((yr) => (
                            <th key={yr} className="py-2 px-3 font-semibold text-right tabular-nums">
                              {yr}
                            </th>
                          ))}
                          <th className="py-2 pl-3 font-semibold text-right">Delta YoY</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {analytics.yoyMonthlyRows.map((row) => {
                          const delta =
                            yoyMetric === 'qty' ? row.yoyQtyDeltaPct : row.yoyOrdersDeltaPct;
                          return (
                            <tr
                              key={row.monthIndex}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-200">
                                {row.monthLabel}
                                {row.isLatestPartial ? ' *' : ''}
                              </td>
                              {analytics.yoyYears.slice(-4).map((yr) => {
                                const val =
                                  yoyMetric === 'qty'
                                    ? row.byYearQty[yr] || 0
                                    : row.byYearOrders[yr] || 0;
                                return (
                                  <td
                                    key={yr}
                                    className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300"
                                  >
                                    {val > 0 ? fmtInt(val) : '–'}
                                  </td>
                                );
                              })}
                              <td className="py-2 pl-3 text-right font-mono tabular-nums">
                                {delta === null ? (
                                  <span className="text-slate-400">–</span>
                                ) : (
                                  <span
                                    className={
                                      delta >= 0
                                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                        : 'text-rose-700 dark:text-rose-400 font-semibold'
                                    }
                                  >
                                    {delta >= 0 ? '+' : ''}
                                    {fmtDec(delta, 1)}%
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Ringkasan Cepat ke 4 Pilar Mendalam (Flat L1 Grid dengan Hairline Divider) */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
                  <button
                    type="button"
                    onClick={() => setSectionView('shipping_courier')}
                    className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>Layanan Pengiriman Teratas</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {analytics.serviceTiers[0]?.label || '-'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {fmtInt(analytics.serviceTiers[0]?.totalOrders || 0)} pesanan (
                      {fmtDec(analytics.serviceTiers[0]?.sharePct || 0, 1)}%) · Instan+SameDay{' '}
                      {fmtDec(kpi.instantSamedaySharePct, 1)}%
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSectionView('cancellations')}
                    className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>Penyebab Batal Terbesar</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {analytics.cancelReasons[0]?.category || 'Tidak ada pembatalan'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {analytics.cancelReasons[0]
                        ? `${fmtInt(analytics.cancelReasons[0].orders)} pesanan (${fmtDec(analytics.cancelReasons[0].sharePct, 1)}% dari total batal)`
                        : '0 pesanan batal pada periode ini'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSectionView('products_size')}
                    className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>Produk Terlaris &amp; ABC</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {analytics.topProducts[0]?.nama_produk || '-'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {analytics.topProducts[0]
                        ? `${fmtInt(analytics.topProducts[0].netQty)} pcs · Kelas A = ${fmtInt(analytics.abcSummary[0]?.skuCount || 0)} SKU`
                        : 'Belum ada penjualan SKU'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSectionView('channels_ops')}
                    className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>Kanal Utama &amp; Beban Puncak</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {analytics.channels[0]?.label || '-'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {fmtDec(analytics.channels[0]?.sharePct || 0, 1)}% total · Ramai {analytics.peakDayLabel}, {analytics.peakHourLabel}
                    </div>
                  </button>
                </section>
              </div>
            )}

            {/* ── VIEW 2: LAYANAN PENGIRIMAN (7 TIER) & KURIR ───────────────────── */}
            {sectionView === 'shipping_courier' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Distribusi Layanan Pengiriman (7 Tier)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Perbandingan porsi Instan, Same Day, Next Day, Reguler, Hemat, Kargo, dan Ambil Toko beserta rasio batalnya
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {analytics.serviceTiers.map((row) => (
                      <div key={row.tier} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {row.label}
                          </span>
                          <div className="flex items-center gap-3 tabular-nums">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {fmtInt(row.totalOrders)} pesanan
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 w-12 text-right">
                              {fmtDec(row.sharePct, 1)}%
                            </span>
                          </div>
                        </div>
                        <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              row.tier === 'instant' || row.tier === 'sameday'
                                ? 'bg-indigo-600 dark:bg-indigo-400'
                                : 'bg-slate-500 dark:bg-slate-400'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(row.totalOrders > 0 ? 1.5 : 0, row.sharePct))}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>Qty bersih: {fmtInt(row.netQty)} pcs</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={
                                row.cancelRatePct >= 10
                                  ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                  : ''
                              }
                            >
                              Batal: {fmtInt(row.cancelledOrders)} ({fmtDec(row.cancelRatePct, 1)}%)
                              {row.cancelledOrders > 0 && (
                                <span className="font-normal text-slate-500 dark:text-slate-400">
                                  {' '}· Internal {fmtInt(row.internalCancelledOrders)} ({fmtDec(row.internalCancelRatePct, 1)}%)
                                </span>
                              )}
                            </span>
                            {row.cancelledOrders > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDrilldownModal({
                                    open: true,
                                    title: `Rincian Pembatalan · Layanan ${row.label}`,
                                    subtitle: `${formatDateIdShort(kpi.periodStartKey)} – ${formatDateIdShort(kpi.periodEndKey)}`,
                                    records: analytics.scopedPeriodRecords.filter(
                                      (rec) =>
                                        rec.serviceTier === row.tier &&
                                        rec.outcome === 'cancelled'
                                    ),
                                    mode: 'cancel',
                                    initialResponsibility: 'all',
                                  })
                                }
                                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                              >
                                Rincian Batal
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Peringkat Ekspedisi / Kurir
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Volume pesanan, layanan dominan, dan rasio pembatalan per jasa kirim
                    </p>
                  </div>

                  {/* MOBILE APP LIST (< md) — Kurir */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {analytics.couriers.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">Belum ada data kurir pada periode ini.</div>
                    ) : (
                      analytics.couriers.slice(0, 15).map((c) => (
                        <div key={`m_cur_${c.courier}`} className="py-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[13px] font-bold text-slate-900 dark:text-white truncate">{c.courier}</div>
                              <div className="text-[11px] text-slate-500">{c.dominantTierLabel}</div>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div className="text-xs font-extrabold text-slate-900 dark:text-white">{fmtInt(c.totalOrders)} ord</div>
                              <div className="text-[10.5px] text-slate-400">{fmtDec(c.sharePct, 1)}% pangsa</div>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                            <span className="text-slate-600 dark:text-slate-300">
                              Qty <b>{fmtInt(c.netQty)}</b> · Batal{' '}
                              <b className={c.cancelRatePct >= 10 ? 'text-rose-600' : ''}>{fmtDec(c.cancelRatePct, 1)}%</b>
                              {c.internalCancelledOrders > 0 && (
                                <span className="text-rose-600 font-bold"> · Int {fmtInt(c.internalCancelledOrders)}</span>
                              )}
                            </span>
                            {c.cancelledOrders > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDrilldownModal({
                                    open: true,
                                    title: `Rincian Pembatalan · Kurir ${c.courier}`,
                                    subtitle: `${formatDateIdShort(kpi.periodStartKey)} – ${formatDateIdShort(kpi.periodEndKey)}`,
                                    records: analytics.scopedPeriodRecords.filter(
                                      (rec) => rec.courierNormalized === c.courier && rec.outcome === 'cancelled'
                                    ),
                                    mode: 'cancel',
                                    initialResponsibility: 'all',
                                  })
                                }
                                className="font-sans text-[11px] font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer shrink-0"
                              >
                                Rincian ({fmtInt(c.cancelledOrders)})
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* DESKTOP TABLE (>= md) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 font-semibold">Kurir</th>
                          <th className="py-2 px-2 font-semibold">Layanan Utama</th>
                          <th className="py-2 px-2 font-semibold text-right">Pesanan</th>
                          <th className="py-2 px-2 font-semibold text-right">Pangsa</th>
                          <th className="py-2 px-2 font-semibold text-right">Qty</th>
                          <th className="py-2 px-2 font-semibold text-right">Batal %</th>
                          <th className="py-2 pl-2 font-semibold text-right">Internal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {analytics.couriers.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              Belum ada data kurir pada periode ini.
                            </td>
                          </tr>
                        ) : (
                          analytics.couriers.slice(0, 15).map((c) => (
                            <tr
                              key={c.courier}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-2.5 pr-3 font-semibold text-slate-800 dark:text-slate-100">
                                <div>{c.courier}</div>
                                {c.cancelledOrders > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDrilldownModal({
                                        open: true,
                                        title: `Rincian Pembatalan · Kurir ${c.courier}`,
                                        subtitle: `${formatDateIdShort(kpi.periodStartKey)} – ${formatDateIdShort(kpi.periodEndKey)}`,
                                        records: analytics.scopedPeriodRecords.filter(
                                          (rec) =>
                                            rec.courierNormalized === c.courier &&
                                            rec.outcome === 'cancelled'
                                        ),
                                        mode: 'cancel',
                                        initialResponsibility: 'all',
                                      })
                                    }
                                    className="text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                  >
                                    Rincian Batal ({fmtInt(c.cancelledOrders)})
                                  </button>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-slate-500 dark:text-slate-400">
                                {c.dominantTierLabel}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                                {fmtInt(c.totalOrders)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {fmtDec(c.sharePct, 1)}%
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {fmtInt(c.netQty)}
                              </td>
                              <td
                                className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                                  c.cancelRatePct >= 10
                                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {fmtDec(c.cancelRatePct, 1)}%
                              </td>
                              <td
                                className={`py-2.5 pl-2 text-right font-mono tabular-nums ${
                                  c.internalCancelledOrders > 0
                                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                    : 'text-slate-400'
                                }`}
                              >
                                {fmtInt(c.internalCancelledOrders)}
                                {c.internalCancelledOrders > 0
                                  ? ` (${fmtDec(c.internalCancelRatePct, 1)}%)`
                                  : ''}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* ── VIEW 3: FORENSIK PEMBATALAN & RETUR ───────────────────────────── */}
            {sectionView === 'cancellations' && (
              <div className="space-y-4">
                {/* Ringkasan Tanggung Jawab Pembatalan & Retur (4 Kolom Datar Klik-Drilldown) */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setDrilldownModal({
                        open: true,
                        title: 'Pembatalan Faktor Internal / Tim',
                        subtitle: 'Stok habis, keterlambatan/SLA penjual, & pembatalan penjual/CS',
                        records: analytics.scopedPeriodRecords.filter((rec) => rec.outcome === 'cancelled'),
                        mode: 'cancel',
                        initialResponsibility: 'internal',
                      })
                    }
                    className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Faktor Internal / Tim
                    </div>
                    <div className="text-xl font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                      {fmtInt(analytics.internalCancelTotalOrders)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {kpi.cancelledOrders.current > 0
                        ? `${fmtDec((analytics.internalCancelTotalOrders / kpi.cancelledOrders.current) * 100, 1)}% dari total batal · Klik rincian`
                        : '0 pembatalan internal'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDrilldownModal({
                        open: true,
                        title: 'Pembatalan Pembeli & Pembayaran',
                        subtitle: 'Belum bayar, kadaluarsa sistem, atau diubah/dibatalkan pembeli',
                        records: analytics.scopedPeriodRecords.filter((rec) => rec.outcome === 'cancelled'),
                        mode: 'cancel',
                        initialResponsibility: 'buyer_payment',
                      })
                    }
                    className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Pembeli &amp; Pembayaran
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {fmtInt(analytics.buyerPaymentCancelTotalOrders)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {kpi.cancelledOrders.current > 0
                        ? `${fmtDec((analytics.buyerPaymentCancelTotalOrders / kpi.cancelledOrders.current) * 100, 1)}% dari total batal · Klik rincian`
                        : '0 pembatalan'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDrilldownModal({
                        open: true,
                        title: 'Pembatalan Kendala Kurir / Lainnya',
                        subtitle: 'Kendala pickup/alamat, alasan lainnya, atau tanpa keterangan',
                        records: analytics.scopedPeriodRecords.filter((rec) => rec.outcome === 'cancelled'),
                        mode: 'cancel',
                        initialResponsibility: 'courier_other',
                      })
                    }
                    className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Kurir / Lainnya
                    </div>
                    <div className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                      {fmtInt(analytics.otherCancelTotalOrders)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {kpi.cancelledOrders.current > 0
                        ? `${fmtDec((analytics.otherCancelTotalOrders / kpi.cancelledOrders.current) * 100, 1)}% dari total batal · Klik rincian`
                        : '0 pembatalan'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDrilldownModal({
                        open: true,
                        title: 'Daftar Pengembalian / Retur',
                        subtitle: `${formatDateIdShort(kpi.periodStartKey)} – ${formatDateIdShort(kpi.periodEndKey)}`,
                        records: analytics.scopedPeriodRecords.filter((rec) => rec.outcome === 'returned'),
                        mode: 'return',
                      })
                    }
                    className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Pengembalian / Retur
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {fmtInt(kpi.returnedOrders.current)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {fmtDec(kpi.returnRatePct, 1)}% dari total pesanan · Klik rincian
                    </div>
                  </button>
                </section>

                {/* Tren Pembatalan & Retur per Hari / Minggu / Bulan */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        Breakdown Pembatalan &amp; Retur per {granularity === 'daily' ? 'Hari' : granularity === 'weekly' ? 'Minggu' : 'Bulan'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Klik baris tanggal/periode untuk melihat daftar lengkap nomor pesanan, SKU, dan alasan batalnya
                      </p>
                    </div>
                    <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      {GRANULARITY_OPTIONS.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setGranularity(g.id);
                            setSelectedTrendIdx(null);
                          }}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                            granularity === g.id
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* MOBILE APP LIST (< md) — Breakdown Batal/Retur */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[360px] overflow-y-auto">
                    {analytics.cancelReturnTrend.filter((pt) => pt.cancelledOrders > 0 || pt.returnedOrders > 0).length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">Tidak ada pembatalan atau retur pada periode ini.</div>
                    ) : (
                      analytics.cancelReturnTrend
                        .filter((pt) => pt.cancelledOrders > 0 || pt.returnedOrders > 0)
                        .slice(0, 60)
                        .map((pt) => (
                          <div key={`m_cr_${pt.key}`} className="py-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {pt.label}{pt.isPartial ? ' *' : ''}
                                </span>
                                {pt.isPartial && pt.partialNote && (
                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    Parsial: {pt.partialNote}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const matching = analytics.scopedPeriodRecords.filter((rec) => {
                                    if (rec.outcome !== 'cancelled' && rec.outcome !== 'returned') return false;
                                    if (granularity === 'monthly') return rec.monthKeyWib === pt.key;
                                    if (granularity === 'daily') return rec.dateKeyWib === pt.key;
                                    return rec.dateKeyWib >= pt.key && rec.dateKeyWib <= (() => {
                                      const d = new Date(`${pt.key}T00:00:00Z`);
                                      d.setUTCDate(d.getUTCDate() + 6);
                                      return d.toISOString().slice(0, 10);
                                    })();
                                  });
                                  setDrilldownModal({
                                    open: true,
                                    title: `Rincian Batal & Retur · ${pt.label}`,
                                    subtitle: `${fmtInt(pt.cancelledOrders)} batal · ${fmtInt(pt.returnedOrders)} retur`,
                                    records: matching,
                                    mode: 'cancel_and_return',
                                    initialResponsibility: 'all',
                                  });
                                }}
                                className="h-7 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                              >
                                Lihat
                              </button>
                            </div>
                            <div className="grid grid-cols-5 gap-1 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-1.5 text-center font-mono text-[10.5px] tabular-nums">
                              <div>
                                <div className="text-[8.5px] font-sans text-slate-400">Total</div>
                                <div className="font-bold">{fmtInt(pt.totalOrders)}</div>
                              </div>
                              <div>
                                <div className="text-[8.5px] font-sans text-slate-400">Batal</div>
                                <div className="font-bold text-slate-900 dark:text-white">{fmtInt(pt.cancelledOrders)}</div>
                              </div>
                              <div>
                                <div className="text-[8.5px] font-sans text-rose-500">Internal</div>
                                <div className={pt.cancelledInternalOrders > 0 ? 'font-bold text-rose-600' : 'text-slate-400'}>
                                  {fmtInt(pt.cancelledInternalOrders)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[8.5px] font-sans text-amber-600">Retur</div>
                                <div className="font-bold text-amber-600">{fmtInt(pt.returnedOrders)}</div>
                              </div>
                              <div>
                                <div className="text-[8.5px] font-sans text-slate-400">Rasio</div>
                                <div className={pt.cancelRatePct >= 25 ? 'font-bold text-rose-600' : 'font-bold'}>
                                  {fmtDec(pt.cancelRatePct, 1)}%
                                </div>
                              </div>
                            </div>
                          </div>
                        ))
                    )}
                  </div>

                  {/* DESKTOP TABLE (>= md) */}
                  <div className="hidden md:block overflow-x-auto max-h-[340px]">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="sticky top-0 bg-white dark:bg-slate-900 z-10">
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 font-semibold">Periode</th>
                          <th className="py-2 px-2 font-semibold text-right">Total</th>
                          <th className="py-2 px-2 font-semibold text-right">Batal</th>
                          <th className="py-2 px-2 font-semibold text-right">Internal</th>
                          <th className="py-2 px-2 font-semibold text-right">Pembeli/Bayar</th>
                          <th className="py-2 px-2 font-semibold text-right">Retur</th>
                          <th className="py-2 px-2 font-semibold text-right">Rasio Batal</th>
                          <th className="py-2 pl-2 font-semibold text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {analytics.cancelReturnTrend.filter((pt) => pt.cancelledOrders > 0 || pt.returnedOrders > 0).length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              Tidak ada pembatalan atau retur pada periode ini.
                            </td>
                          </tr>
                        ) : (
                          analytics.cancelReturnTrend
                            .filter((pt) => pt.cancelledOrders > 0 || pt.returnedOrders > 0)
                            .slice(0, 60)
                            .map((pt) => (
                              <tr
                                key={pt.key}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                              >
                                <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                  <div>
                                    {pt.label}
                                    {pt.isPartial ? ' *' : ''}
                                  </div>
                                  {pt.isPartial && pt.partialNote && (
                                    <div className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                                      {pt.partialNote}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {fmtInt(pt.totalOrders)}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                  {fmtInt(pt.cancelledOrders)}
                                </td>
                                <td className={`py-2 px-2 text-right font-mono tabular-nums ${pt.cancelledInternalOrders > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-slate-400'}`}>
                                  {fmtInt(pt.cancelledInternalOrders)}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {fmtInt(pt.cancelledBuyerPaymentOrders)}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                  {fmtInt(pt.returnedOrders)}
                                </td>
                                <td className={`py-2 px-2 text-right font-mono tabular-nums ${pt.cancelRatePct >= 25 ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-slate-600 dark:text-slate-300'}`}>
                                  {fmtDec(pt.cancelRatePct, 1)}%
                                </td>
                                <td className="py-2 pl-2 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const matching = analytics.scopedPeriodRecords.filter((rec) => {
                                        if (rec.outcome !== 'cancelled' && rec.outcome !== 'returned') return false;
                                        if (granularity === 'monthly') return rec.monthKeyWib === pt.key;
                                        if (granularity === 'daily') return rec.dateKeyWib === pt.key;
                                        // weekly bucket: compare within [pt.key .. pt.key + 6d]
                                        return rec.dateKeyWib >= pt.key && rec.dateKeyWib <= (() => {
                                          const d = new Date(`${pt.key}T00:00:00Z`);
                                          d.setUTCDate(d.getUTCDate() + 6);
                                          return d.toISOString().slice(0, 10);
                                        })();
                                      });
                                      setDrilldownModal({
                                        open: true,
                                        title: `Rincian Batal & Retur · ${pt.label}`,
                                        subtitle: `${fmtInt(pt.cancelledOrders)} batal · ${fmtInt(pt.returnedOrders)} retur`,
                                        records: matching,
                                        mode: 'cancel_and_return',
                                        initialResponsibility: 'all',
                                      });
                                    }}
                                    className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                                  >
                                    Lihat
                                  </button>
                                </td>
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Klaster Alasan Pembatalan
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      Total {fmtInt(kpi.cancelledOrders.current)} pesanan batal ({fmtDec(kpi.cancelRatePct, 1)}%) ·{' '}
                      {fmtInt(kpi.returnedOrders.current)} pengembalian ({fmtDec(kpi.returnRatePct, 1)}%)
                    </p>
                  </div>

                  {analytics.cancelReasons.length === 0 ? (
                    <div className="py-10 text-center text-sm text-slate-400">
                      Tidak ada pesanan batal pada periode dan filter ini.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {analytics.cancelReasons.map((r) => {
                        const isExpanded = expandedCancelCat === r.category;
                        return (
                          <div key={r.category} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                            <div className="flex items-start justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                  {r.category}
                                </span>
                                <span
                                  className={`ml-2 text-[10.5px] font-semibold ${
                                    r.responsibility === 'internal'
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : r.responsibility === 'courier_other'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  · {r.responsibility === 'internal' ? 'Internal' : r.responsibility === 'buyer_payment' ? 'Pembeli/Bayar' : 'Kurir/Lain'}
                                </span>
                              </div>
                              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                                {fmtInt(r.orders)} ({fmtDec(r.sharePct, 1)}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  r.responsibility === 'internal'
                                    ? 'bg-rose-600 dark:bg-rose-400'
                                    : r.responsibility === 'courier_other'
                                      ? 'bg-amber-500 dark:bg-amber-400'
                                      : 'bg-slate-500 dark:bg-slate-400'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(2, r.sharePct))}%` }}
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setExpandedCancelCat(isExpanded ? null : r.category)}
                                className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                <span>{isExpanded ? 'Sembunyikan alasan' : `${r.topRawReasons.length} variasi alasan`}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDrilldownModal({
                                    open: true,
                                    title: `Pesanan Batal · ${r.category}`,
                                    subtitle: `${fmtInt(r.orders)} pesanan (${fmtDec(r.sharePct, 1)}% dari total batal)`,
                                    records: analytics.scopedPeriodRecords.filter((rec) => {
                                      if (rec.outcome !== 'cancelled') return false;
                                      const cat = rec.cancelReasonRaw
                                        ? categorizeCancelReason(rec.cancelReasonRaw)
                                        : rec.cancelCategory || 'Tanpa Keterangan / Sistem';
                                      return cat === r.category;
                                    }),
                                    mode: 'cancel',
                                    initialResponsibility: 'all',
                                  })
                                }
                                className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                Lihat Pesanan ({fmtInt(r.orders)})
                              </button>
                            </div>
                            {isExpanded && r.topRawReasons.length > 0 && (
                              <ul className="mt-1.5 pl-2 border-l border-slate-200 dark:border-slate-700 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                                {r.topRawReasons.map((tr) => (
                                  <li key={tr.text} className="flex items-start justify-between gap-2">
                                    <span className="leading-snug">{tr.text}</span>
                                    <span className="font-mono tabular-nums font-semibold shrink-0">
                                      {fmtInt(tr.count)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Daftar Pantau SKU Batal Tinggi
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Produk dengan frekuensi pembatalan terbanyak beserta rincian alasan — klik Lihat untuk daftar pesanan lengkap.
                    </p>
                  </div>

                  {/* MOBILE APP LIST (< md) — SKU Batal Tinggi */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {analytics.highCancelSkus.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">Tidak ada SKU dengan pembatalan pada periode ini.</div>
                    ) : (
                      analytics.highCancelSkus.map((s) => {
                        const openSkuCancelDetail = () => {
                          const matching = analytics.scopedPeriodRecords.filter(
                            (rec) =>
                              rec.outcome === 'cancelled' &&
                              rec.items.some(
                                (it) =>
                                  it.item_type === 'sale' &&
                                  (it.sku && it.sku !== '-' ? it.sku : '-') === s.sku &&
                                  (s.sku !== '-' || it.nama_produk === s.nama_produk)
                              )
                          );
                          setDrilldownModal({
                            open: true,
                            title: `Rincian Batal · ${s.nama_produk} (${s.size})`,
                            subtitle: `${s.sku} · ${fmtInt(s.cancelledOrders)} pesanan batal (${fmtDec(s.cancelRatePct, 1)}%)`,
                            records: matching,
                            mode: 'cancel',
                            initialResponsibility: 'all',
                          });
                        };
                        const topReasons = s.cancelBreakdown.slice(0, 2);
                        return (
                          <div
                            key={`m_hc_${s.sku}-${s.size}`}
                            onClick={openSkuCancelDetail}
                            className="py-3 space-y-1.5 cursor-pointer active:bg-slate-50 dark:active:bg-slate-800/40"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug break-words">
                                  {s.nama_produk}
                                  {s.size && s.size !== '-' && s.size !== 'Default' && (
                                    <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded font-mono text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                                      {s.size}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 mt-0.5">{s.sku} · {s.category}</div>
                              </div>
                              <div className="text-right font-mono tabular-nums shrink-0">
                                <div className="text-xs font-black text-rose-600 dark:text-rose-400">
                                  {fmtInt(s.cancelledOrders)}/{fmtInt(s.totalOrders)}
                                </div>
                                <div className="text-[10.5px] font-bold text-rose-600">{fmtDec(s.cancelRatePct, 1)}%</div>
                              </div>
                            </div>
                            {topReasons.length > 0 && (
                              <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                                {topReasons.map((br) => (
                                  <span
                                    key={br.category}
                                    className={br.responsibility === 'internal' ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}
                                  >
                                    {br.category} ({fmtInt(br.orders)})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* DESKTOP TABLE (>= md) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 font-semibold">SKU &amp; Produk</th>
                          <th className="py-2 px-2 font-semibold">Size</th>
                          <th className="py-2 px-2 font-semibold text-right">Batal</th>
                          <th className="py-2 px-2 font-semibold text-right">Total Ord</th>
                          <th className="py-2 px-2 font-semibold text-right">Qty Batal</th>
                          <th className="py-2 px-2 font-semibold text-right">Rasio Batal</th>
                          <th className="py-2 px-2 font-semibold min-w-[180px]">Alasan Utama</th>
                          <th className="py-2 pl-2 font-semibold text-right">Rincian</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {analytics.highCancelSkus.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              Tidak ada SKU dengan pembatalan pada periode ini.
                            </td>
                          </tr>
                        ) : (
                          analytics.highCancelSkus.map((s) => {
                            const openSkuCancelDetail = () => {
                              const matching = analytics.scopedPeriodRecords.filter(
                                (rec) =>
                                  rec.outcome === 'cancelled' &&
                                  rec.items.some(
                                    (it) =>
                                      it.item_type === 'sale' &&
                                      (it.sku && it.sku !== '-' ? it.sku : '-') === s.sku &&
                                      (s.sku !== '-' || it.nama_produk === s.nama_produk)
                                  )
                              );
                              setDrilldownModal({
                                open: true,
                                title: `Rincian Batal · ${s.nama_produk} (${s.size})`,
                                subtitle: `${s.sku} · ${fmtInt(s.cancelledOrders)} pesanan batal (${fmtDec(s.cancelRatePct, 1)}%)`,
                                records: matching,
                                mode: 'cancel',
                                initialResponsibility: 'all',
                              });
                            };
                            const topReasons = s.cancelBreakdown.slice(0, 2);
                            const remainingCount = Math.max(0, s.cancelBreakdown.length - topReasons.length);
                            return (
                              <tr
                                key={`${s.sku}-${s.size}`}
                                onClick={openSkuCancelDetail}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                              >
                                <td className="py-2.5 pr-3">
                                  <div className="font-semibold text-slate-800 dark:text-slate-100 line-clamp-1">
                                    {s.nama_produk}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                    {s.sku} · {s.category}
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300 font-medium">
                                  {s.size}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
                                  {fmtInt(s.cancelledOrders)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {fmtInt(s.totalOrders)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {fmtInt(s.cancelledQty)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                                  {fmtDec(s.cancelRatePct, 1)}%
                                </td>
                                <td className="py-2.5 px-2 text-[11px] leading-snug">
                                  {topReasons.length === 0 ? (
                                    <span className="text-slate-400">-</span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      {topReasons.map((br) => (
                                        <div
                                          key={br.category}
                                          className={
                                            br.responsibility === 'internal'
                                              ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                              : 'text-slate-600 dark:text-slate-300'
                                          }
                                        >
                                          {br.category}{' '}
                                          <span className="font-mono tabular-nums">({fmtInt(br.orders)})</span>
                                        </div>
                                      ))}
                                      {remainingCount > 0 && (
                                        <div className="text-slate-400">+{remainingCount} lainnya</div>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 pl-2 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openSkuCancelDetail();
                                    }}
                                    className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                                  >
                                    Lihat
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
              </div>
            )}

            {/* ── VIEW 4: PRODUK, ABC PARETO, SIZE MIX, KATEGORI & WILAYAH ──────── */}
            {sectionView === 'products_size' && (
              <div className="space-y-4">
                {/* Ringkasan ABC Pareto (Unified Flat Strip) */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
                  {analytics.abcSummary.map((abc) => (
                    <button
                      key={abc.abcClass}
                      type="button"
                      onClick={() =>
                        setAbcFilter((prev) => (prev === abc.abcClass ? 'ALL' : abc.abcClass))
                      }
                      className={`p-4 text-left transition-colors cursor-pointer space-y-1 ${
                        abcFilter === abc.abcClass
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {abc.label}
                      </div>
                      <div className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                        {fmtInt(abc.skuCount)} SKU{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({fmtDec(abc.skuSharePct, 1)}% katalog laku)
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        Menyumbang {fmtInt(abc.qty)} pcs ({fmtDec(abc.qtySharePct, 1)}% volume bersih)
                      </div>
                    </button>
                  ))}
                </section>

                {/* Top Produk & Tabel ABC Pareto */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-[240px] flex-1">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        Peringkat Produk Terlaris &amp; Klasifikasi ABC
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Nama, size, dan kategori diselaraskan dengan Master Produk · Menampilkan hingga 50 SKU teratas
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Cari SKU / nama / kategori..."
                          className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 w-56 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                        />
                      </div>
                      {abcFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setAbcFilter('ALL')}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Semua Kelas
                        </button>
                      )}
                    </div>
                  </div>

                  {/* MOBILE APP LIST (< md) — Top Produk ABC */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredTopProducts.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">Tidak ada produk yang cocok dengan pencarian.</div>
                    ) : (
                      filteredTopProducts.slice(0, 50).map((p) => (
                        <div key={`m_tp_${p.sku}-${p.size}-${p.nama_produk}`} className="py-3 flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-[11px] font-black text-slate-700 dark:text-slate-200 inline-flex items-center justify-center shrink-0 mt-0.5">
                              {p.abcClass}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug break-words">
                                {p.nama_produk}
                                {p.size && p.size !== '-' && p.size !== 'Default' && (
                                  <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded font-mono text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                                    {p.size}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                {p.sku} · <span className="font-sans">{p.category}</span>
                              </div>
                              <div className="text-[10.5px] font-mono text-slate-500 mt-0.5">
                                {fmtInt(p.netOrders)} ord · {fmtDec(p.qtySharePct, 1)}% pangsa · Batal{' '}
                                <span className={p.cancelRatePct >= 15 ? 'text-rose-600 font-bold' : ''}>
                                  {fmtDec(p.cancelRatePct, 1)}%
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-sm font-black text-slate-900 dark:text-white">{fmtInt(p.netQty)}</div>
                            <div className="text-[9.5px] font-sans text-slate-400">pcs</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* DESKTOP TABLE (>= md) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-2 font-semibold w-10">ABC</th>
                          <th className="py-2 px-2 font-semibold">SKU &amp; Nama Produk</th>
                          <th className="py-2 px-2 font-semibold">Size</th>
                          <th className="py-2 px-2 font-semibold text-right">Qty Bersih</th>
                          <th className="py-2 px-2 font-semibold text-right">Pesanan</th>
                          <th className="py-2 px-2 font-semibold text-right">Pangsa</th>
                          <th className="py-2 pl-2 font-semibold text-right">Batal %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {filteredTopProducts.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              Tidak ada produk yang cocok dengan pencarian.
                            </td>
                          </tr>
                        ) : (
                          filteredTopProducts.slice(0, 50).map((p) => (
                            <tr
                              key={`${p.sku}-${p.size}-${p.nama_produk}`}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-2.5 pr-2 font-mono font-bold text-slate-700 dark:text-slate-200">
                                {p.abcClass}
                              </td>
                              <td className="py-2.5 px-2">
                                <div className="font-semibold text-slate-800 dark:text-slate-100">
                                  {p.nama_produk}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {p.sku} · {p.category}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300 font-medium">
                                {p.size}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                {fmtInt(p.netQty)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {fmtInt(p.netOrders)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {fmtDec(p.qtySharePct, 1)}%
                              </td>
                              <td
                                className={`py-2.5 pl-2 text-right font-mono tabular-nums ${
                                  p.cancelRatePct >= 15
                                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {fmtDec(p.cancelRatePct, 1)}%
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Kurva Size Mix, Kategori & Wilayah */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Kurva Ukuran (Size Mix)
                    </h3>
                    <div className="space-y-2.5">
                      {analytics.sizeMix.length === 0 ? (
                        <div className="text-xs text-slate-400 py-4">Belum ada data ukuran.</div>
                      ) : (
                        analytics.sizeMix.map((sz) => (
                          <div key={sz.label} className="space-y-1">
                            <div className="flex justify-between text-xs tabular-nums">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {sz.label}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300 font-mono">
                                {fmtInt(sz.qty)} pcs · {fmtDec(sz.sharePct, 1)}%
                              </span>
                            </div>
                            <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-indigo-500 dark:bg-indigo-400 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(2, sz.sharePct))}%` }}
                              />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </section>

                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Komposisi Kategori Produk
                    </h3>
                    <div className="space-y-2.5">
                      {analytics.categoryMix.length === 0 ? (
                        <div className="text-xs text-slate-400 py-4">Belum ada data kategori.</div>
                      ) : (
                        analytics.categoryMix.map((cat) => (
                          <div key={cat.label} className="space-y-1">
                            <div className="flex justify-between gap-2 text-xs tabular-nums">
                              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {cat.label}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300 font-mono shrink-0">
                                {fmtInt(cat.qty)} pcs · {fmtDec(cat.sharePct, 1)}%
                              </span>
                            </div>
                            <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-slate-600 dark:bg-slate-400 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(2, cat.sharePct))}%` }}
                              />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </section>

                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          Kota Tujuan Teratas
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Menampilkan {Math.min(10, analytics.allRegions.length)} dari {fmtInt(analytics.allRegions.length)} kota
                        </p>
                      </div>
                      {analytics.allRegions.length > 10 && (
                        <button
                          type="button"
                          onClick={() => setShowAllRegionsModal(true)}
                          className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Lihat Semua ({fmtInt(analytics.allRegions.length)})
                        </button>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      {analytics.regionMix.length === 0 ? (
                        <div className="text-xs text-slate-400 py-4">
                          Data kota belum tersedia pada periode ini.
                        </div>
                      ) : (
                        analytics.regionMix.map((reg) => (
                          <div key={reg.label} className="space-y-1">
                            <div className="flex justify-between gap-2 text-xs tabular-nums">
                              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {reg.label}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300 font-mono shrink-0">
                                {fmtInt(reg.orders)} ord · {fmtDec(reg.sharePct, 1)}%
                              </span>
                            </div>
                            <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-teal-600 dark:bg-teal-400 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(2, reg.sharePct))}%` }}
                              />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                </div>
              </div>
            )}

            {/* ── VIEW 5: PERBANDINGAN KANAL & POLA HARI/JAM PUNCAK ─────────────── */}
            {sectionView === 'channels_ops' && (
              <div className="space-y-4">
                {/* Perbandingan Kanal */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Perbandingan Kinerja Antar Kanal
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Volume pesanan, pangsa, qty bersih, UPT, porsi pengiriman kilat, dan rasio batal lintas kanal penjualan
                    </p>
                  </div>

                  {/* MOBILE APP LIST (< md) — Perbandingan Kanal */}
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {analytics.channels.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">Belum ada data kanal pada periode ini.</div>
                    ) : (
                      analytics.channels.map((ch) => (
                        <div key={`m_ch_${ch.channel}`} className="py-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-bold text-slate-900 dark:text-white">{ch.label}</span>
                            <span className="font-mono text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {fmtInt(ch.totalOrders)} ord ({fmtDec(ch.sharePct, 1)}%)
                            </span>
                          </div>
                          <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 text-center font-mono text-[10.5px] tabular-nums">
                            <div>
                              <div className="text-[8.5px] font-sans text-slate-400">Qty</div>
                              <div className="font-bold">{fmtInt(ch.netQty)}</div>
                            </div>
                            <div>
                              <div className="text-[8.5px] font-sans text-slate-400">UPT</div>
                              <div className="font-bold">{fmtDec(ch.upt, 2)}</div>
                            </div>
                            <div>
                              <div className="text-[8.5px] font-sans text-slate-400">Kilat</div>
                              <div className="font-bold">{fmtDec(ch.instantSamedayPct, 1)}%</div>
                            </div>
                            <div>
                              <div className="text-[8.5px] font-sans text-slate-400">Batal</div>
                              <div className={ch.cancelRatePct >= 10 ? 'font-bold text-rose-600' : 'font-bold'}>
                                {fmtDec(ch.cancelRatePct, 1)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[8.5px] font-sans text-slate-400">Retur</div>
                              <div className="font-bold">{fmtDec(ch.returnRatePct, 1)}%</div>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* DESKTOP TABLE (>= md) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 font-semibold">Kanal</th>
                          <th className="py-2 px-2 font-semibold text-right">Pesanan</th>
                          <th className="py-2 px-2 font-semibold text-right">Pangsa</th>
                          <th className="py-2 px-2 font-semibold text-right">Qty Bersih</th>
                          <th className="py-2 px-2 font-semibold text-right">UPT</th>
                          <th className="py-2 px-2 font-semibold text-right">Instan+SD</th>
                          <th className="py-2 px-2 font-semibold text-right">Batal %</th>
                          <th className="py-2 pl-2 font-semibold text-right">Retur %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {analytics.channels.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              Belum ada data kanal pada periode ini.
                            </td>
                          </tr>
                        ) : (
                          analytics.channels.map((ch) => (
                            <tr
                              key={ch.channel}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-2.5 pr-3 font-semibold text-slate-800 dark:text-slate-100">
                                {ch.label}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                {fmtInt(ch.totalOrders)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {fmtDec(ch.sharePct, 1)}%
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                                {fmtInt(ch.netQty)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {fmtDec(ch.upt, 2)}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {fmtDec(ch.instantSamedayPct, 1)}%
                              </td>
                              <td
                                className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                                  ch.cancelRatePct >= 10
                                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {fmtDec(ch.cancelRatePct, 1)}%
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {fmtDec(ch.returnRatePct, 1)}%
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Beban Hari dalam Minggu & Jam Puncak 24 Jam WIB */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Pola Beban Hari dalam Minggu
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Hari tersibuk: <strong className="text-slate-800 dark:text-slate-200">{analytics.peakDayLabel}</strong>
                      </p>
                    </div>
                    <div className="space-y-2.5">
                      {analytics.dayOfWeek.map((d) => {
                        const pctW = (d.totalOrders / maxDowOrders) * 100;
                        return (
                          <div key={d.dayIndex} className="flex items-center gap-3 text-xs">
                            <span className="w-14 font-medium text-slate-700 dark:text-slate-300">
                              {d.label}
                            </span>
                            <div className="flex-1 h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-indigo-500 dark:bg-indigo-400 rounded-full"
                                style={{ width: `${Math.max(d.totalOrders > 0 ? 2 : 0, pctW)}%` }}
                              />
                            </div>
                            <span className="w-24 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {fmtInt(d.totalOrders)} ({fmtDec(d.sharePct, 0)}%)
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Distribusi Jam Masuk Pesanan (00:00–23:00 WIB)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Jam puncak: <strong className="text-slate-800 dark:text-slate-200">{analytics.peakHourLabel}</strong> · Bagian gelap menunjukkan porsi Instan &amp; Same Day
                      </p>
                    </div>
                    <div className="grid grid-cols-12 sm:grid-cols-24 gap-1 items-end h-40 pt-4">
                      {analytics.hourOfDay.map((h) => {
                        const totalH = (h.totalOrders / maxHourOrders) * 100;
                        const fastH =
                          h.totalOrders > 0 ? (h.instantSamedayOrders / h.totalOrders) * 100 : 0;
                        return (
                          <div
                            key={h.hour}
                            className="flex flex-col items-center justify-end h-full gap-1"
                            title={`${h.label} WIB · ${fmtInt(h.totalOrders)} pesanan (${fmtInt(h.instantSamedayOrders)} Instan/Same Day)`}
                          >
                            <div className="w-full flex-1 flex items-end">
                              <div
                                className="w-full bg-indigo-200 dark:bg-indigo-900/70 rounded-t-sm overflow-hidden flex flex-col justify-end"
                                style={{ height: `${Math.max(h.totalOrders > 0 ? 4 : 1, totalH)}%` }}
                              >
                                {fastH > 0 && (
                                  <div
                                    className="w-full bg-indigo-600 dark:bg-indigo-400"
                                    style={{ height: `${Math.min(100, fastH)}%` }}
                                  />
                                )}
                              </div>
                            </div>
                            <span className="text-[9px] font-mono text-slate-400 dark:text-slate-500">
                              {h.hour % 3 === 0 ? String(h.hour).padStart(2, '0') : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>
              </div>
            )}
            {/* ── VIEW 6: RANKING PIC STORE & RINGKASAN STORE (MANUAL SHIPMENT) ── */}
            {sectionView === 'manual_pic' && canViewManualPicTab && (
              <div className="space-y-4">
                {/* 4-Metric Flat Summary Strip */}
                <section
                  aria-label="Ringkasan Input PIC Store"
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 overflow-hidden"
                >
                  <div className="p-4 space-y-1">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Total Input {picIncludeAlter ? 'Manual & Alter' : 'Manual'}
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {fmtInt(picAnalytics.totalOrders)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Bersih {fmtInt(picAnalytics.netOrders)} · Batal {fmtInt(picAnalytics.cancelledOrders)}
                    </div>
                  </div>

                  <div className="p-4 space-y-1">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Qty Bersih
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {fmtInt(picAnalytics.netQty)}{' '}
                      <span className="text-xs font-normal text-slate-400">pcs</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Rata-rata {fmtDec(picAnalytics.netOrders > 0 ? picAnalytics.netQty / picAnalytics.netOrders : 0, 2)} pcs/input
                    </div>
                  </div>

                  <div className="p-4 space-y-1">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      PIC &amp; Store Aktif
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {fmtInt(picAnalytics.activePicCount)}{' '}
                      <span className="text-xs font-normal text-slate-400">PIC</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {fmtInt(picAnalytics.activeStoreCount)} store aktif
                      {picAnalytics.unnamedOrders > 0 ? ` · ${fmtInt(picAnalytics.unnamedOrders)} tanpa nama PIC` : ''}
                    </div>
                  </div>

                  <div className="p-4 space-y-1">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      PIC Teratas (#1)
                    </div>
                    <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                      {picAnalytics.topPic ? picAnalytics.topPic.picName : '-'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                      {picAnalytics.topPic
                        ? `${picAnalytics.topPic.store} · ${fmtInt(picAnalytics.topPic.totalOrders)} input`
                        : 'Belum ada input pada periode ini'}
                    </div>
                  </div>
                </section>

                {/* 2-Column Layout: Ringkasan Store + Ranking PIC Store */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Left: Ringkasan per Store (clickable filter) */}
                  <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          Ringkasan per Store
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Klik store untuk menyaring ranking PIC di samping
                        </p>
                      </div>
                      {effectivePicStore !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedStore !== 'ALL') setSelectedStore('ALL');
                            setPicTabStoreFilter('ALL');
                          }}
                          className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Semua
                        </button>
                      )}
                    </div>

                    <div className="space-y-2 max-h-[520px] overflow-y-auto pr-0.5">
                      {picAnalytics.stores.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">
                          Belum ada data Manual Shipment pada periode ini.
                        </div>
                      ) : (
                        picAnalytics.stores.map((st, idx) => {
                          const isActive = effectivePicStore === st.store;
                          return (
                            <button
                              key={st.store}
                              type="button"
                              onClick={() => {
                                if (selectedStore !== 'ALL') {
                                  setSelectedStore(isActive ? 'ALL' : st.store);
                                } else {
                                  setPicTabStoreFilter(isActive ? 'ALL' : st.store);
                                }
                              }}
                              className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                                isActive
                                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                                  : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                  <span className="font-mono text-slate-400 mr-1.5">{idx + 1}.</span>
                                  {st.store}
                                </span>
                                <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0 tabular-nums">
                                  {fmtInt(st.totalOrders)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                <span className="truncate">
                                  {fmtInt(st.activePicCount)} PIC · Top: {st.topPicName}
                                </span>
                                <span className="font-mono shrink-0">
                                  {fmtInt(st.netQty)} pcs · {fmtDec(st.sharePct, 1)}%
                                </span>
                              </div>
                              <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-indigo-500 dark:bg-indigo-400 rounded-full"
                                  style={{ width: `${Math.min(100, Math.max(2, st.sharePct))}%` }}
                                />
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </section>

                  {/* Right: Ranking PIC Store */}
                  <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-[200px] flex-1">
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                          Ranking PIC Store Input Manual Shipment
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {effectivePicStore !== 'ALL' ? `${effectivePicStore} · ` : 'Semua store · '}
                          {fmtInt(filteredPicRankings.length)} baris · Dikelompokkan per nama PIC &amp; store (huruf besar/kecil disatukan)
                        </p>
                      </div>

                      <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
                        <button
                          type="button"
                          onClick={() => setPicIncludeAlter(false)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                            !picIncludeAlter
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Manual Saja
                        </button>
                        <button
                          type="button"
                          onClick={() => setPicIncludeAlter(true)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                            picIncludeAlter
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Manual + Alter
                        </button>
                      </div>
                    </div>

                    {/* Controls Bar (Zero Raw <select>) */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-5 relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={picSearch}
                          onChange={(e) => setPicSearch(e.target.value)}
                          placeholder="Cari nama PIC atau store..."
                          className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <ResponsiveSelect
                          options={picTabStoreSelectOptions}
                          value={effectivePicStore}
                          defaultValue="ALL"
                          onChange={(val) => {
                            if (selectedStore !== 'ALL') setSelectedStore(val);
                            else setPicTabStoreFilter(val);
                          }}
                          ariaLabel="Filter Store pada Ranking PIC"
                          title="Pilih Store"
                          subtitle={
                            selectedStore !== 'ALL'
                              ? 'Mengikuti Filter Store global di toolbar atas'
                              : 'Hanya menyaring tabel PIC Store ini'
                          }
                          searchPlaceholder="Cari nama store..."
                          size="sm"
                          desktopWidth={280}
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <ResponsiveSelect
                          options={PIC_SORT_OPTIONS}
                          value={picSortBy}
                          defaultValue="orders"
                          onChange={(val) => setPicSortBy(val as ManualPicSortBy)}
                          ariaLabel="Urutkan Ranking PIC Store"
                          title="Urutkan Ranking"
                          searchable={false}
                          size="sm"
                          desktopWidth={210}
                          desktopAlign="right"
                        />
                      </div>
                    </div>

                    {selectedStore !== 'ALL' && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>Filter Store global aktif: <strong className="text-slate-800 dark:text-slate-200">{selectedStore}</strong></span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStore('ALL');
                            setPicTabStoreFilter('ALL');
                          }}
                          className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          Lepas filter global
                        </button>
                      </div>
                    )}

                    {/* MOBILE APP LIST (< md) */}
                    <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[520px] overflow-y-auto">
                      {filteredPicRankings.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-400">
                          Tidak ada PIC Store yang cocok pada periode ini.
                        </div>
                      ) : (
                        filteredPicRankings.map((row) => (
                          <div key={`m_pic_${row.picKey}_${row.store}`} className="py-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                                  <span className="font-mono text-slate-400 mr-1.5">
                                    {row.rank > 0 ? `#${row.rank}` : '—'}
                                  </span>
                                  <span className={row.isUnnamedPic ? 'italic text-slate-500 dark:text-slate-400 font-medium' : ''}>
                                    {row.picName}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {row.store} · Terakhir {row.lastInputDateWib}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setDrilldownModal({
                                    open: true,
                                    title: `Input ${row.picName} · ${row.store}`,
                                    subtitle: `${fmtInt(row.totalOrders)} input · ${fmtInt(row.netQty)} pcs bersih`,
                                    records: row.records,
                                    mode: 'orders',
                                  })
                                }
                                className="h-7 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0 cursor-pointer"
                              >
                                Rincian
                              </button>
                            </div>
                            <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 text-center font-mono text-[10.5px] tabular-nums">
                              <div>
                                <div className="text-[8.5px] font-sans text-slate-400">Input</div>
                                <div className="font-bold text-slate-900 dark:text-white">{fmtInt(row.totalOrders)}</div>
                              </div>
                              <div>
                                <div className="text-[8.5px] font-sans text-slate-400">Bersih</div>
                                <div className="font-bold text-emerald-700 dark:text-emerald-400">{fmtInt(row.netOrders)}</div>
                              </div>
                              <div>
                                <div className="text-[8.5px] font-sans text-slate-400">Batal</div>
                                <div className={row.cancelledOrders > 0 ? 'font-bold text-rose-600 dark:text-rose-400' : 'font-bold text-slate-400'}>
                                  {fmtInt(row.cancelledOrders)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[8.5px] font-sans text-slate-400">Qty</div>
                                <div className="font-bold">{fmtInt(row.netQty)}</div>
                              </div>
                              <div>
                                <div className="text-[8.5px] font-sans text-slate-400">Porsi</div>
                                <div className="font-bold">{fmtDec(row.sharePct, 1)}%</div>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* DESKTOP TABLE (>= md) */}
                    <div className="hidden md:block overflow-x-auto max-h-[540px] overflow-y-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="sticky top-0 bg-white dark:bg-slate-900 z-10">
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <th className="py-2 pr-2 font-semibold w-10">#</th>
                            <th className="py-2 px-2 font-semibold">Nama PIC Store</th>
                            <th className="py-2 px-2 font-semibold">Store</th>
                            <th className="py-2 px-2 font-semibold text-right">Input</th>
                            <th className="py-2 px-2 font-semibold text-right">Bersih</th>
                            <th className="py-2 px-2 font-semibold text-right">Batal</th>
                            <th className="py-2 px-2 font-semibold text-right">Qty</th>
                            <th className="py-2 px-2 font-semibold text-right">UPT</th>
                            <th className="py-2 px-2 font-semibold text-right">Porsi</th>
                            <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Terakhir</th>
                            <th className="py-2 pl-2 font-semibold text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                          {filteredPicRankings.length === 0 ? (
                            <tr>
                              <td colSpan={11} className="py-8 text-center text-slate-400">
                                Tidak ada PIC Store yang cocok pada periode ini.
                              </td>
                            </tr>
                          ) : (
                            filteredPicRankings.map((row) => (
                              <tr
                                key={`${row.picKey}_${row.store}`}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                              >
                                <td className="py-2.5 pr-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {row.rank > 0 ? row.rank : '—'}
                                </td>
                                <td className="py-2.5 px-2 font-semibold text-slate-900 dark:text-white">
                                  <span className={row.isUnnamedPic ? 'italic text-slate-500 dark:text-slate-400 font-normal' : ''}>
                                    {row.picName}
                                  </span>
                                  {picIncludeAlter && row.alterOrders > 0 && (
                                    <span className="ml-1.5 text-[10px] font-normal text-amber-700 dark:text-amber-400">
                                      ({fmtInt(row.alterOrders)} alter)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300">
                                  {row.store}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                  {fmtInt(row.totalOrders)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                  {fmtInt(row.netOrders)}
                                </td>
                                <td
                                  className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                                    row.cancelledOrders > 0
                                      ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {fmtInt(row.cancelledOrders)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                                  {fmtInt(row.netQty)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {fmtDec(row.upt, 2)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {fmtDec(row.sharePct, 1)}%
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {row.lastInputDateWib}
                                </td>
                                <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDrilldownModal({
                                        open: true,
                                        title: `Input ${row.picName} · ${row.store}`,
                                        subtitle: `${fmtInt(row.totalOrders)} input · ${fmtInt(row.netQty)} pcs bersih`,
                                        records: row.records,
                                        mode: 'orders',
                                      })
                                    }
                                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                  >
                                    Rincian
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              </div>
            )}
          </>
        )}

        <OrderDrilldownModal
          open={drilldownModal.open}
          title={drilldownModal.title}
          subtitle={drilldownModal.subtitle}
          records={drilldownModal.records}
          productCatalog={productCatalog}
          mode={drilldownModal.mode}
          initialResponsibility={drilldownModal.initialResponsibility}
          onClose={() => setDrilldownModal((prev) => ({ ...prev, open: false }))}
          onShowToast={onShowToast}
        />

        <AllRegionsModal
          open={showAllRegionsModal}
          regions={analytics.allRegions}
          ordersWithCityCount={analytics.ordersWithCityCount}
          ordersWithoutCityCount={analytics.ordersWithoutCityCount}
          onClose={() => setShowAllRegionsModal(false)}
        />
      </div>
    );
  }
);
