import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Gift,
  Loader2,
  RotateCcw,
  Scale,
  ShoppingBag,
} from 'lucide-react';
import { UserSession } from '../../types';
import {
  fetchOnlineOrders,
  getMarketplaceLabel,
  OnlineMarketplace,
} from '../../services/onlineFulfilmentService';
import { fetchInternalRequestsData } from '../../services/internalRequestService';
import {
  computeReturEffectiveStatus,
  fetchReturOrders,
  ReturBarangOrder,
} from '../../services/returBarangService';
import {
  AnalyticsOrderRecord,
  fetchOrderAnalyticsSnapshotMeta,
  loadOrderAnalyticsSnapshotFromCacheOrStorage,
} from '../../services/orderAnalyticsService';
import { fetchBalancingCore } from '../../services/balancingAnalyticsService';
import { hasPermission, isSuperadmin } from '../../services/permissions';
import type { BalancingCoreSnapshot } from '../../utils/balancingAnalyticsEngine';

interface WidgetCommonProps {
  session?: UserSession | null;
  onNavigate?: (page: any, subTab?: string) => void;
  refreshToken?: number;
}

function openPesananChannelTab(onNavigate: WidgetCommonProps['onNavigate'], tab: string) {
  if (typeof window !== 'undefined') {
    const target = { tab, subTab: tab };
    (window as any).__wms_pending_pesanan_target = target;
    window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: target }));
  }
  onNavigate?.('pesanan_saya', tab);
}

// =========================================================================
// 1. WIDGET: PESANAN MARKETPLACE (Shopee, TikTok, Website, WooCommerce)
// =========================================================================

export const MarketplaceOrdersWidget: React.FC<WidgetCommonProps> = React.memo(({
  session,
  onNavigate,
  refreshToken = 0,
}) => {
  const allowedChannels = useMemo<OnlineMarketplace[]>(() => {
    const all: OnlineMarketplace[] = ['shopee', 'tiktok', 'website', 'woocommerce'];
    const admin = isSuperadmin(session);
    return all.filter((mp) => admin || hasPermission(session, `tab_ops_pesanan_${mp}`));
  }, [session]);

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<
    Array<{ mp: OnlineMarketplace; siap: number; proses: number; pickup: number }>
  >([]);
  const lastTokenRef = useRef(-1);

  useEffect(() => {
    if (allowedChannels.length === 0) {
      setLoading(false);
      return;
    }
    const force = lastTokenRef.current !== -1 && lastTokenRef.current !== refreshToken;
    lastTokenRef.current = refreshToken;
    let cancelled = false;
    setLoading(true);
    Promise.all(
      allowedChannels.map(async (mp) => {
        try {
          const res = await fetchOnlineOrders(force, mp);
          const orders = Array.isArray(res?.orders) ? res.orders : [];
          let siap = 0;
          let proses = 0;
          let pickup = 0;
          for (const o of orders || []) {
            if (o.wms_status === 'new') siap += 1;
            else if (o.wms_status === 'processing' || o.wms_status === 'packed') proses += 1;
            else if (o.wms_status === 'ready_pickup') pickup += 1;
          }
          return { mp, siap, proses, pickup };
        } catch {
          return { mp, siap: 0, proses: 0, pickup: 0 };
        }
      })
    ).then((res) => {
      if (!cancelled) {
        setRows(res);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [allowedChannels, refreshToken]);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 h-full flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            Pesanan Marketplace
          </h3>
        </div>
        <button
          type="button"
          onClick={() => openPesananChannelTab(onNavigate, 'all_orders')}
          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          Buka <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {loading && rows.length === 0 ? (
        <div className="py-6 flex items-center justify-center text-slate-400 gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat...
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-2 gap-2">
          {rows.map((r) => (
            <button
              key={r.mp}
              type="button"
              onClick={() => openPesananChannelTab(onNavigate, r.mp)}
              className="p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-indigo-300 dark:hover:border-indigo-700 text-left transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  {getMarketplaceLabel(r.mp)}
                </span>
                <span className="text-xs font-mono font-black text-slate-900 dark:text-white">
                  {r.siap + r.proses + r.pickup}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-400">
                <span>Siap: <strong className="text-amber-700 dark:text-amber-400">{r.siap}</strong></span>
                <span>Proses: <strong className="text-sky-700 dark:text-sky-400">{r.proses}</strong></span>
                <span>Pickup: <strong className="text-emerald-700 dark:text-emerald-400">{r.pickup}</strong></span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

// =========================================================================
// 2. WIDGET: INTERNAL REQUEST (Endorsement / KOL / Hamper / Event)
// =========================================================================

export const InternalRequestWidget: React.FC<WidgetCommonProps> = React.memo(({
  onNavigate,
  refreshToken = 0,
}) => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ draft: 0, siap: 0, proses: 0, kirim: 0, retur: 0 });
  const lastTokenRef = useRef(-1);

  useEffect(() => {
    const force = lastTokenRef.current !== -1 && lastTokenRef.current !== refreshToken;
    lastTokenRef.current = refreshToken;
    let cancelled = false;
    setLoading(true);
    fetchInternalRequestsData(force)
      .then((ds) => {
        if (cancelled) return;
        let draft = 0;
        let siap = 0;
        let proses = 0;
        let kirim = 0;
        let retur = 0;
        for (const s of ds.shipments || []) {
          if (s.wms_status === 'draft') draft += 1;
          else if (s.wms_status === 'ready' || s.wms_status === 'submitted') siap += 1;
          else if (s.wms_status === 'processing' || s.wms_status === 'on_hold') proses += 1;
          else if (s.wms_status === 'ready_pickup' || s.wms_status === 'shipped') kirim += 1;
          if (s.return_notice?.flagged && s.return_notice.status !== 'cancelled') retur += 1;
        }
        setStats({ draft, siap, proses, kirim, retur });
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const cards = [
    { label: 'Draft', val: stats.draft, cls: 'text-slate-700 dark:text-slate-200' },
    { label: 'Siap Diproses', val: stats.siap, cls: 'text-sky-700 dark:text-sky-300' },
    { label: 'Dalam Pengiriman', val: stats.kirim, cls: 'text-emerald-700 dark:text-emerald-300' },
    { label: 'Retur / Kembali', val: stats.retur, cls: 'text-rose-600 dark:text-rose-400' },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 h-full flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
            <Gift className="w-4 h-4" />
          </div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            Internal Request
          </h3>
        </div>
        <button
          type="button"
          onClick={() => openPesananChannelTab(onNavigate, 'internal_request')}
          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          Buka <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {loading ? (
        <div className="py-6 flex items-center justify-center text-slate-400 gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat...
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {cards.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => openPesananChannelTab(onNavigate, 'internal_request')}
              className="p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-indigo-300 dark:hover:border-indigo-700 text-left cursor-pointer"
            >
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 line-clamp-1">
                {c.label}
              </p>
              <p className={`text-lg font-mono font-black mt-0.5 ${c.cls}`}>{c.val}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

// =========================================================================
// 3. WIDGET: PUSAT RESOLUSI & RETUR
// =========================================================================

export const ResolusiReturWidget: React.FC<WidgetCommonProps> = React.memo(({
  onNavigate,
  refreshToken = 0,
}) => {
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({ diterima: 0, diproses: 0, dikirim: 0 });
  const [recent, setRecent] = useState<ReturBarangOrder[]>([]);
  const lastTokenRef = useRef(-1);

  useEffect(() => {
    const force = lastTokenRef.current !== -1 && lastTokenRef.current !== refreshToken;
    lastTokenRef.current = refreshToken;
    let cancelled = false;
    setLoading(true);
    fetchReturOrders(force)
      .then((rows) => {
        if (cancelled) return;
        let diterima = 0;
        let diproses = 0;
        let dikirim = 0;
        const active: ReturBarangOrder[] = [];
        for (const r of rows || []) {
          const st = computeReturEffectiveStatus(r);
          if (st === 'batal' || st === 'DELETED') continue;
          if (st === 'diterima') {
            diterima += 1;
            active.push(r);
          } else if (st === 'diproses') {
            diproses += 1;
            active.push(r);
          } else if (st === 'dikirim') {
            dikirim += 1;
          }
        }
        setCounts({ diterima, diproses, dikirim });
        setRecent(active.slice(0, 3));
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 h-full flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
            <RotateCcw className="w-4 h-4" />
          </div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            Pusat Resolusi &amp; Retur
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onNavigate?.('pusat_resolusi')}
          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          Buka <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {loading ? (
        <div className="py-6 flex items-center justify-center text-slate-400 gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60">
              <p className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">Diterima</p>
              <p className="text-lg font-mono font-black text-amber-900 dark:text-amber-200">{counts.diterima}</p>
            </div>
            <div className="p-2 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/60">
              <p className="text-[10px] font-semibold text-sky-800 dark:text-sky-300">Diproses</p>
              <p className="text-lg font-mono font-black text-sky-900 dark:text-sky-200">{counts.diproses}</p>
            </div>
            <div className="p-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60">
              <p className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">Dikirim</p>
              <p className="text-lg font-mono font-black text-emerald-900 dark:text-emerald-200">{counts.dikirim}</p>
            </div>
          </div>
          {recent.length > 0 && (
            <div className="space-y-1.5">
              {recent.map((r) => (
                <button
                  key={r.no_retur}
                  type="button"
                  onClick={() => onNavigate?.('pusat_resolusi')}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2 text-left hover:border-indigo-300 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                      {r.no_retur}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">{r.nama_customer || '-'}</p>
                  </div>
                  <span className="shrink-0 text-[10px] font-semibold text-slate-500">{r.outlet_order}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
});

// =========================================================================
// 4. WIDGET: MINI ANALISA PESANAN (7 Hari Terakhir — Supabase C Snapshot)
// =========================================================================

// =========================================================================
// 4. WIDGET: MINI ANALISA PESANAN (Pilih Periode + Komparasi — Supabase C)
// =========================================================================

type MiniAnalyticsPeriod = '7d' | '14d' | '30d' | 'mtd';
const MINI_ANALYTICS_PREF_KEY = 'wms_dash_order_analytics_pref_v1';

interface MiniAnalyticsPref {
  period: MiniAnalyticsPeriod;
  comparePrev: boolean;
}

function readMiniAnalyticsPref(): MiniAnalyticsPref {
  try {
    const raw = localStorage.getItem(MINI_ANALYTICS_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const validPeriods: MiniAnalyticsPeriod[] = ['7d', '14d', '30d', 'mtd'];
      return {
        period: validPeriods.includes(parsed?.period) ? parsed.period : '7d',
        comparePrev: typeof parsed?.comparePrev === 'boolean' ? parsed.comparePrev : true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { period: '7d', comparePrev: true };
}

function parseDateKeyUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n));
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function formatUtcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function formatShortDayMonth(dateKey: string): string {
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
}

function buildMiniAnalyticsDateWindows(anchorKey: string, period: MiniAnalyticsPeriod): {
  currentKeys: string[];
  prevKeys: string[];
  currentRangeLabel: string;
  prevRangeLabel: string;
  compareShortLabel: string;
} {
  const anchorMs = parseDateKeyUtcMs(anchorKey);
  if (period === 'mtd') {
    const dObj = new Date(anchorMs);
    const y = dObj.getUTCFullYear();
    const m = dObj.getUTCMonth();
    const dayOfMonth = dObj.getUTCDate();

    const currentKeys: string[] = [];
    for (let day = 1; day <= dayOfMonth; day++) {
      currentKeys.push(formatUtcDateKey(Date.UTC(y, m, day)));
    }

    const prevYear = m === 0 ? y - 1 : y;
    const prevMonth = m === 0 ? 11 : m - 1;
    const daysInPrevMonth = new Date(Date.UTC(prevYear, prevMonth + 1, 0)).getUTCDate();
    const prevKeys: string[] = [];
    for (let day = 1; day <= dayOfMonth; day++) {
      prevKeys.push(
        day <= daysInPrevMonth ? formatUtcDateKey(Date.UTC(prevYear, prevMonth, day)) : ''
      );
    }

    const validPrev = prevKeys.filter(Boolean);
    return {
      currentKeys,
      prevKeys,
      currentRangeLabel: `${formatShortDayMonth(currentKeys[0])}–${formatShortDayMonth(currentKeys[currentKeys.length - 1])}`,
      prevRangeLabel:
        validPrev.length > 0
          ? `${formatShortDayMonth(validPrev[0])}–${formatShortDayMonth(validPrev[validPrev.length - 1])}`
          : '-',
      compareShortLabel: 'bulan lalu',
    };
  }

  const len = period === '30d' ? 30 : period === '14d' ? 14 : 7;
  const currentKeys: string[] = [];
  const prevKeys: string[] = [];
  for (let i = len - 1; i >= 0; i--) {
    currentKeys.push(formatUtcDateKey(anchorMs - i * 86400000));
    prevKeys.push(formatUtcDateKey(anchorMs - (i + len) * 86400000));
  }
  return {
    currentKeys,
    prevKeys,
    currentRangeLabel: `${formatShortDayMonth(currentKeys[0])}–${formatShortDayMonth(currentKeys[currentKeys.length - 1])}`,
    prevRangeLabel: `${formatShortDayMonth(prevKeys[0])}–${formatShortDayMonth(prevKeys[prevKeys.length - 1])}`,
    compareShortLabel: period === '7d' ? 'minggu lalu' : 'periode lalu',
  };
}

export const OrderAnalyticsMiniWidget: React.FC<WidgetCommonProps> = React.memo(({
  onNavigate,
  refreshToken = 0,
}) => {
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<AnalyticsOrderRecord[]>([]);
  const [anchorDateKey, setAnchorDateKey] = useState<string>('');
  const [pref, setPref] = useState<MiniAnalyticsPref>(() => readMiniAnalyticsPref());

  const updatePref = (patch: Partial<MiniAnalyticsPref>) => {
    setPref((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(MINI_ANALYTICS_PREF_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const meta = await fetchOrderAnalyticsSnapshotMeta();
        if (!meta) {
          if (!cancelled) setLoading(false);
          return;
        }
        const loaded = await loadOrderAnalyticsSnapshotFromCacheOrStorage(meta);
        if (cancelled) return;
        const recs: AnalyticsOrderRecord[] = loaded?.records || [];

        let maxKey = '';
        for (const r of recs) {
          if (r.dateKeyWib && r.dateKeyWib > maxKey) {
            maxKey = r.dateKeyWib;
          }
        }
        const metaRef =
          meta.reference_date && /^\d{4}-\d{2}-\d{2}$/.test(meta.reference_date)
            ? meta.reference_date
            : '';
        const wibToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        setRecords(recs);
        setAnchorDateKey(metaRef || maxKey || wibToday);
      } catch {
        // biarkan kosong tanpa error toast mengganggu dashboard
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const computed = useMemo(() => {
    if (!anchorDateKey || records.length === 0) return null;
    const windows = buildMiniAnalyticsDateWindows(anchorDateKey, pref.period);
    const curCounts = new Map<string, number>();
    const prevCounts = new Map<string, number>();
    windows.currentKeys.forEach((k) => curCounts.set(k, 0));
    windows.prevKeys.forEach((k) => {
      if (k) prevCounts.set(k, 0);
    });

    const curCh = new Map<string, number>();
    const prevCh = new Map<string, number>();
    let currentTotal = 0;
    let prevTotal = 0;

    for (const r of records) {
      if (r.outcome === 'cancelled') continue;
      const dk = r.dateKeyWib;
      if (curCounts.has(dk)) {
        curCounts.set(dk, (curCounts.get(dk) || 0) + 1);
        curCh.set(r.channel, (curCh.get(r.channel) || 0) + 1);
        currentTotal += 1;
      } else if (prevCounts.has(dk)) {
        prevCounts.set(dk, (prevCounts.get(dk) || 0) + 1);
        prevCh.set(r.channel, (prevCh.get(r.channel) || 0) + 1);
        prevTotal += 1;
      }
    }

    const dailyPairs = windows.currentKeys.map((key, idx) => {
      const prevKey = windows.prevKeys[idx] || '';
      return {
        key,
        label: formatShortDayMonth(key),
        count: curCounts.get(key) || 0,
        prevKey,
        prevLabel: prevKey ? formatShortDayMonth(prevKey) : '-',
        prevCount: prevKey ? prevCounts.get(prevKey) || 0 : 0,
      };
    });

    const deltaAbs = currentTotal - prevTotal;
    const deltaPct = prevTotal > 0 ? ((currentTotal - prevTotal) / prevTotal) * 100 : null;

    const topChannels = Array.from(curCh.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name, count]) => {
        const pCount = prevCh.get(name) || 0;
        const chDeltaPct = pCount > 0 ? ((count - pCount) / pCount) * 100 : null;
        return { name, count, prevCount: pCount, deltaPct: chDeltaPct };
      });

    const maxBar = Math.max(
      1,
      ...dailyPairs.map((d) => (pref.comparePrev ? Math.max(d.count, d.prevCount) : d.count))
    );

    return {
      ...windows,
      dailyPairs,
      currentTotal,
      prevTotal,
      deltaAbs,
      deltaPct,
      topChannels,
      maxBar,
    };
  }, [records, anchorDateKey, pref.period, pref.comparePrev]);

  const periodOptions: Array<{ value: MiniAnalyticsPeriod; label: string; title: string }> = [
    { value: '7d', label: '7H', title: '7 hari terakhir (Minggu ini)' },
    { value: '14d', label: '14H', title: '14 hari terakhir' },
    { value: '30d', label: '30H', title: '30 hari terakhir' },
    { value: 'mtd', label: 'Bln Ini', title: 'Bulan berjalan s/d tanggal acuan' },
  ];

  const labelStep =
    !computed || computed.dailyPairs.length <= 7
      ? 1
      : computed.dailyPairs.length <= 14
      ? 2
      : 5;

  const isDense = Boolean(computed && computed.dailyPairs.length > 14);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 h-full flex flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 min-w-0">
        <div className="flex items-center gap-2 min-w-[140px]">
          <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            Analisa Pesanan
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <div
            className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200/70 dark:border-slate-700/70"
            role="tablist"
            aria-label="Pilih periode analisa"
          >
            {periodOptions.map((opt) => {
              const active = pref.period === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={opt.title}
                  onClick={() => updatePref({ period: opt.value })}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => updatePref({ comparePrev: !pref.comparePrev })}
            aria-pressed={pref.comparePrev}
            title="Tampilkan komparasi dengan periode sebelumnya"
            className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              pref.comparePrev
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/80'
                : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            vs Lalu
          </button>

          <button
            type="button"
            onClick={() => openPesananChannelTab(onNavigate, 'analisa')}
            className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer pl-0.5 whitespace-nowrap"
          >
            Buka <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-8 flex items-center justify-center text-slate-400 gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat snapshot...
        </div>
      ) : !computed ? (
        <p className="py-6 text-center text-xs text-slate-500">
          Snapshot analisa belum tersedia. Buka halaman Analisa untuk memuat.
        </p>
      ) : (
        <>
          {/* KPI Summary Row */}
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-2 min-w-0">
              <span className="text-2xl font-mono font-black tracking-tight text-slate-900 dark:text-white tabular-nums">
                {computed.currentTotal.toLocaleString('id-ID')}
              </span>
              {pref.comparePrev && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {computed.deltaPct !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold tabular-nums border ${
                        computed.deltaAbs > 0
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                          : computed.deltaAbs < 0
                          ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                          : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {computed.deltaAbs > 0 ? '+' : ''}
                      {computed.deltaPct.toFixed(1).replace('.', ',')}%
                    </span>
                  )}
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    vs {computed.prevTotal.toLocaleString('id-ID')} {computed.compareShortLabel}
                  </span>
                </div>
              )}
            </div>

            <div className="text-right text-[10px] text-slate-500 dark:text-slate-400 font-mono leading-tight">
              <div>Data s/d {formatShortDayMonth(anchorDateKey)}</div>
              <div>
                {computed.currentRangeLabel}
                {pref.comparePrev ? ` vs ${computed.prevRangeLabel}` : ''}
              </div>
            </div>
          </div>

          {/* Bar Chart (Single or Paired Comparison) */}
          <div className={`w-full h-28 flex items-end pt-3 ${isDense ? 'gap-[2px]' : 'gap-1.5'}`}>
            {computed.dailyPairs.map((d, idx) => {
              const curPct = d.count > 0 ? Math.max(4, Math.round((d.count / computed.maxBar) * 100)) : 2;
              const prevPct =
                d.prevCount > 0 ? Math.max(4, Math.round((d.prevCount / computed.maxBar) * 100)) : 2;
              const showLabel = idx % labelStep === 0 || idx === computed.dailyPairs.length - 1;
              const diff = d.count - d.prevCount;
              const pctDay =
                d.prevCount > 0 ? `${diff > 0 ? '+' : ''}${(((diff) / d.prevCount) * 100).toFixed(0)}%` : '';
              const tooltip = pref.comparePrev
                ? `${d.label}: ${d.count.toLocaleString('id-ID')} pesanan | ${d.prevLabel}: ${d.prevCount.toLocaleString('id-ID')} pesanan${pctDay ? ` (${pctDay})` : ''}`
                : `${d.label}: ${d.count.toLocaleString('id-ID')} pesanan`;

              return (
                <div
                  key={d.key}
                  className="flex-1 flex flex-col items-center gap-1 h-full justify-end min-w-0"
                  title={tooltip}
                >
                  {!isDense && (
                    <span className="text-[9px] font-mono text-slate-500 dark:text-slate-400 tabular-nums leading-none">
                      {d.count > 0 ? d.count : ''}
                    </span>
                  )}
                  <div className={`w-full flex items-end justify-center flex-1 min-h-0 ${isDense ? 'gap-[1px]' : 'gap-0.5'}`}>
                    {pref.comparePrev && (
                      <div
                        className="flex-1 max-w-[14px] rounded-t-xs bg-slate-300/80 dark:bg-slate-700 transition-all"
                        style={{ height: `${prevPct}%` }}
                      />
                    )}
                    <div
                      className={`flex-1 ${pref.comparePrev ? 'max-w-[18px]' : 'max-w-[28px]'} rounded-t-xs transition-all`}
                      style={{
                        height: `${curPct}%`,
                        backgroundColor: 'var(--wms-chart-1, #4f46e5)',
                      }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-slate-400 leading-none h-2.5">
                    {showLabel ? d.label : ''}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Footer: Channels & Comparison Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap gap-1.5 min-w-0">
              {computed.topChannels.map((ch) => (
                <span
                  key={ch.name}
                  className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-300 capitalize inline-flex items-center gap-1"
                  title={
                    pref.comparePrev
                      ? `${ch.name}: ${ch.count.toLocaleString('id-ID')} vs ${ch.prevCount.toLocaleString('id-ID')} ${computed.compareShortLabel}`
                      : undefined
                  }
                >
                  <span>{ch.name}:</span>
                  <span className="font-mono font-bold tabular-nums">{ch.count.toLocaleString('id-ID')}</span>
                  {pref.comparePrev && ch.deltaPct !== null && (
                    <span
                      className={`font-mono text-[9px] font-bold tabular-nums ${
                        ch.deltaPct > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ch.deltaPct < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {ch.deltaPct > 0 ? '+' : ''}
                      {ch.deltaPct.toFixed(0)}%
                    </span>
                  )}
                </span>
              ))}
            </div>

            {pref.comparePrev && (
              <div className="flex items-center gap-2.5 text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="w-2 h-2 rounded-[2px] inline-block"
                    style={{ backgroundColor: 'var(--wms-chart-1, #4f46e5)' }}
                  />
                  Ini
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[2px] bg-slate-300 dark:bg-slate-700 inline-block" />
                  Lalu
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
});

// =========================================================================
// 5. WIDGET: MINI BALANCING STOK (100% Qty-Only — Supabase C Snapshot)
// =========================================================================

export const BalancingStockMiniWidget: React.FC<WidgetCommonProps> = React.memo(({
  onNavigate,
  refreshToken = 0,
}) => {
  const [loading, setLoading] = useState(true);
  const [core, setCore] = useState<BalancingCoreSnapshot | null>(null);
  const lastTokenRef = useRef(-1);

  useEffect(() => {
    const force = lastTokenRef.current !== -1 && lastTokenRef.current !== refreshToken;
    lastTokenRef.current = refreshToken;
    let cancelled = false;
    setLoading(true);
    fetchBalancingCore(force)
      .then((res) => {
        if (!cancelled) {
          setCore(res?.core || null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const bal = core?.metadata?.balancing_summary;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 h-full flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
            <Scale className="w-4 h-4" />
          </div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            Balancing Stok
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onNavigate?.('balancing_analytics')}
          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          Buka <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {loading ? (
        <div className="py-6 flex items-center justify-center text-slate-400 gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat snapshot...
        </div>
      ) : !core || !bal ? (
        <p className="py-6 text-center text-xs text-slate-500">
          Snapshot Balancing Stok belum tersedia.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 line-clamp-1">Supply Store</p>
              <p className="text-lg font-mono font-black text-indigo-700 dark:text-indigo-300">
                {Number(bal.replenish_mp_qty || 0).toLocaleString('id-ID')}
              </p>
              <p className="text-[9.5px] text-slate-400 font-mono">
                {bal.supply_store_from_wh2_qty != null ? `WH2 ${bal.supply_store_from_wh2_qty}` : 'pcs'}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 line-clamp-1">Replenish WH 1</p>
              <p className="text-lg font-mono font-black text-sky-700 dark:text-sky-300">
                {Number(bal.replenish_wh1_qty || 0).toLocaleString('id-ID')}
              </p>
              <p className="text-[9.5px] text-slate-400 font-mono">pcs</p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 line-clamp-1">Mutasi Toko</p>
              <p className="text-lg font-mono font-black text-slate-900 dark:text-white">
                {Number(bal.interstore_qty || 0).toLocaleString('id-ID')}
              </p>
              <p className="text-[9.5px] text-slate-400 font-mono">pcs</p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 line-clamp-1">Tarik WH 2</p>
              <p className="text-lg font-mono font-black text-emerald-700 dark:text-emerald-300">
                {Number(bal.pull_qty || 0).toLocaleString('id-ID')}
              </p>
              <p className="text-[9.5px] text-slate-400 font-mono">pcs</p>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 font-mono">
            Acuan: {core.metadata?.reference_date || '-'}
            {core.dispatched_inventory?.active_total_qty != null
              ? ` · Dispatched OTW: ${Number(core.dispatched_inventory.active_total_qty).toLocaleString('id-ID')} pcs`
              : ''}
            {' · '}Jual 2026: {Number(core.metadata?.total_sales_2026?.qty || 0).toLocaleString('id-ID')} pcs
          </p>
        </>
      )}
    </div>
  );
});
