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

export const OrderAnalyticsMiniWidget: React.FC<WidgetCommonProps> = React.memo(({
  onNavigate,
  refreshToken = 0,
}) => {
  const [loading, setLoading] = useState(true);
  const [daily, setDaily] = useState<Array<{ key: string; label: string; count: number }>>([]);
  const [topChannels, setTopChannels] = useState<Array<{ name: string; count: number }>>([]);
  const [total7d, setTotal7d] = useState(0);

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
        const records: AnalyticsOrderRecord[] = loaded?.records || [];

        const dayKeys: Array<{ key: string; label: string }> = [];
        const wibNow = Date.now() + 7 * 60 * 60 * 1000;
        for (let i = 6; i >= 0; i--) {
          const d = new Date(wibNow - i * 86400000);
          const key = d.toISOString().slice(0, 10);
          dayKeys.push({ key, label: `${key.slice(8, 10)}/${key.slice(5, 7)}` });
        }
        const daySet = new Map<string, number>();
        dayKeys.forEach((d) => daySet.set(d.key, 0));
        const chMap = new Map<string, number>();
        let sum7 = 0;

        for (const r of records) {
          if (r.outcome === 'cancelled') continue;
          if (daySet.has(r.dateKeyWib)) {
            daySet.set(r.dateKeyWib, (daySet.get(r.dateKeyWib) || 0) + 1);
            chMap.set(r.channel, (chMap.get(r.channel) || 0) + 1);
            sum7 += 1;
          }
        }

        setDaily(dayKeys.map((d) => ({ ...d, count: daySet.get(d.key) || 0 })));
        setTopChannels(
          Array.from(chMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([name, count]) => ({ name, count }))
        );
        setTotal7d(sum7);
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

  const maxBar = Math.max(1, ...daily.map((d) => d.count));

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 h-full flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            Analisa Pesanan (7 Hari)
          </h3>
        </div>
        <button
          type="button"
          onClick={() => openPesananChannelTab(onNavigate, 'analisa')}
          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          Buka <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {loading ? (
        <div className="py-8 flex items-center justify-center text-slate-400 gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat snapshot...
        </div>
      ) : daily.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500">
          Snapshot analisa belum tersedia. Buka halaman Analisa untuk memuat.
        </p>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-mono font-black text-slate-900 dark:text-white">
              {total7d.toLocaleString('id-ID')}
            </span>
            <span className="text-[11px] text-slate-500">pesanan aktif 7 hari terakhir</span>
          </div>

          <div className="w-full h-24 flex items-end gap-1.5 pt-2">
            {daily.map((d) => {
              const pct = Math.max(4, Math.round((d.count / maxBar) * 100));
              return (
                <div key={d.key} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[9px] font-mono text-slate-500">{d.count > 0 ? d.count : ''}</span>
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${pct}%`,
                      backgroundColor: 'var(--wms-chart-1, #4f46e5)',
                    }}
                    title={`${d.label}: ${d.count} pesanan`}
                  />
                  <span className="text-[9px] font-mono text-slate-400">{d.label}</span>
                </div>
              );
            })}
          </div>

          {topChannels.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
              {topChannels.map((ch) => (
                <span
                  key={ch.name}
                  className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-300 capitalize"
                >
                  {ch.name}: <span className="font-mono font-bold">{ch.count}</span>
                </span>
              ))}
            </div>
          )}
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
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 line-clamp-1">Mutasi Toko</p>
              <p className="text-lg font-mono font-black text-slate-900 dark:text-white">
                {Number(bal.interstore_qty || 0).toLocaleString('id-ID')}
              </p>
              <p className="text-[9.5px] text-slate-400 font-mono">pcs</p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 line-clamp-1">Replenish MP</p>
              <p className="text-lg font-mono font-black text-indigo-700 dark:text-indigo-300">
                {Number(bal.replenish_mp_qty || 0).toLocaleString('id-ID')}
              </p>
              <p className="text-[9.5px] text-slate-400 font-mono">pcs</p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[10px] font-semibold text-slate-500 line-clamp-1">Tarik Online</p>
              <p className="text-lg font-mono font-black text-emerald-700 dark:text-emerald-300">
                {Number(bal.pull_qty || 0).toLocaleString('id-ID')}
              </p>
              <p className="text-[9.5px] text-slate-400 font-mono">pcs</p>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 font-mono">
            Data acuan: {core.metadata?.reference_date || '-'} · Penjualan 2026: {Number(core.metadata?.total_sales_2026?.qty || 0).toLocaleString('id-ID')} pcs
          </p>
        </>
      )}
    </div>
  );
});
