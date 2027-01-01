import React, { useMemo, useState } from 'react';
import {
  Truck,
  Search,
  Download,
  RotateCcw,
  Loader2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Info,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ResponsiveSelect } from '../common/ResponsiveSelect';
import {
  ACTIVE_DISPATCHED_WINDOW_DAYS,
  DEALPOS_WH1_ONLINE,
  DEALPOS_WH2_BUFFER,
  DispatchedDestinationSummary,
  DispatchedInventorySummary,
  DispatchedItemRow,
  MACRO_CATS,
  exportDispatchedItemsCsv,
} from '../../utils/balancingAnalyticsEngine';
import { partialSearchMatch } from '../../utils/sortUtils';

interface DispatchedInventoryTabProps {
  summary?: DispatchedInventorySummary | null;
  items: DispatchedItemRow[];
  loadingItems?: boolean;
  viewMode: 'table' | 'card';
  onRequestRecompute?: () => void;
}

type SortDir = 'asc' | 'desc';
type WindowFilter = 'active' | 'overdue' | 'all';

const PAGE_SIZE = 50;
const formatNum = (v: unknown) => Math.round(Number(v) || 0).toLocaleString('id-ID');

function formatNodeLabel(name: string): { main: string; tag?: string } {
  if (name === DEALPOS_WH2_BUFFER) return { main: 'Warehouse', tag: 'WH 2 · Buffer' };
  if (name === DEALPOS_WH1_ONLINE) return { main: 'Marketplace', tag: 'WH 1 · Online' };
  return { main: name };
}

function destTypeBadge(t: DispatchedDestinationSummary['destination_type']): { label: string; cls: string } {
  if (t === 'WH1_Online') {
    return {
      label: 'WH 1 · Online',
      cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    };
  }
  if (t === 'WH2_Buffer') {
    return {
      label: 'WH 2 · Buffer',
      cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    };
  }
  return {
    label: 'Store Fisik',
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}

export const DispatchedInventoryTab: React.FC<DispatchedInventoryTabProps> = ({
  summary,
  items,
  loadingItems = false,
  viewMode,
  onRequestRecompute,
}) => {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<'merch' | 'paperbag' | 'all'>('merch');
  const [windowFilter, setWindowFilter] = useState<WindowFilter>('active');
  const [destTypeFilter, setDestTypeFilter] = useState('ALL');
  const [destFilter, setDestFilter] = useState('ALL');
  const [srcFilter, setSrcFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [sortState, setSortState] = useState<{ key: string; dir: SortDir }>({ key: 'age_days', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const activeFilterCount =
    (groupFilter !== 'merch' ? 1 : 0) +
    (windowFilter !== 'active' ? 1 : 0) +
    (destTypeFilter !== 'ALL' ? 1 : 0) +
    (destFilter !== 'ALL' ? 1 : 0) +
    (srcFilter !== 'ALL' ? 1 : 0) +
    (catFilter !== 'ALL' ? 1 : 0);

  const destinationOptions = useMemo(() => {
    const s = new Set<string>();
    for (const d of summary?.by_destination || []) s.add(d.destination);
    for (const it of items) s.add(it.destination);
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'id'));
  }, [summary?.by_destination, items]);

  const sourceOptions = useMemo(() => {
    const s = new Set<string>();
    for (const it of items) s.add(it.source);
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'id'));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim();
    const list = items.filter((r) => {
      const rGroup = r.item_group === 'paperbag' ? 'paperbag' : 'merch';
      if (groupFilter !== 'all' && rGroup !== groupFilter) return false;
      if (windowFilter === 'active' && !r.is_active_window) return false;
      if (windowFilter === 'overdue' && r.is_active_window) return false;
      if (destTypeFilter === 'HUB_ALL') {
        if (r.destination_type !== 'WH1_Online' && r.destination_type !== 'WH2_Buffer') return false;
      } else if (destTypeFilter !== 'ALL' && r.destination_type !== destTypeFilter) {
        return false;
      }
      if (destFilter !== 'ALL' && r.destination !== destFilter) return false;
      if (srcFilter !== 'ALL' && r.source !== srcFilter) return false;
      if (catFilter !== 'ALL' && r.macro_category !== catFilter) return false;
      if (q && !partialSearchMatch(q, r.sku, r.product_name, r.destination, r.source, r.log_type, r.macro_category)) {
        return false;
      }
      return true;
    });
    const mult = sortState.dir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      switch (sortState.key) {
        case 'dispatch_date':
          return a.dispatch_date.localeCompare(b.dispatch_date) * mult;
        case 'age_days':
          return (a.age_days - b.age_days) * mult || b.qty - a.qty;
        case 'qty':
          return (a.qty - b.qty) * mult || b.age_days - a.age_days;
        case 'sku':
          return `${a.sku} ${a.product_name}`.localeCompare(`${b.sku} ${b.product_name}`, 'id') * mult;
        case 'destination':
          return a.destination.localeCompare(b.destination, 'id') * mult || b.qty - a.qty;
        default:
          return (a.age_days - b.age_days) * mult;
      }
    });
  }, [items, search, groupFilter, windowFilter, destTypeFilter, destFilter, srcFilter, catFilter, sortState]);

  const totalFilteredQty = useMemo(
    () => filteredItems.reduce((s, r) => s + (Number(r.qty) || 0), 0),
    [filteredItems]
  );
  const totalFilteredSkus = useMemo(() => new Set(filteredItems.map((r) => r.sku)).size, [filteredItems]);
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const slice = filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleSort = (key: string, defaultDir: SortDir = 'desc') => {
    setSortState((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: defaultDir }
    );
    setPage(1);
  };

  const renderSortIcon = (key: string) => {
    if (sortState.key !== key) return <ArrowUpDown className="w-3 h-3 opacity-35 shrink-0" />;
    return sortState.dir === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-indigo-600 shrink-0" />
    ) : (
      <ArrowUp className="w-3 h-3 text-indigo-600 shrink-0" />
    );
  };

  if (!summary) {
    return (
      <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
        <Truck className="w-8 h-8 text-indigo-600 mx-auto" />
        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
          Data Produk Dispatched (OTW) Belum Tersedia
        </div>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Hitung ulang snapshot agar sistem membaca seluruh transfer Dispatched yang belum diterima DealPOS dan menghitung dampaknya terhadap Stok Efektif tujuan.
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

  const winDays = summary.active_window_days || ACTIVE_DISPATCHED_WINDOW_DAYS;
  const hasActiveFilter = Boolean(
    search ||
      groupFilter !== 'merch' ||
      windowFilter !== 'active' ||
      destTypeFilter !== 'ALL' ||
      destFilter !== 'ALL' ||
      srcFilter !== 'ALL' ||
      catFilter !== 'ALL'
  );

  return (
    <div className="space-y-3">
      {/* Info Banner */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
        <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          Produk berstatus <b className="text-slate-900 dark:text-white">Dispatched &le; {winDays} hari</b> (belum tercatat <span className="font-mono">Received</span> di DealPOS) otomatis dihitung ke{' '}
          <b className="text-slate-900 dark:text-white">Stok Efektif tujuan</b> (<span className="font-mono">Stok Fisik + OTW</span>) sehingga tidak memicu rekomendasi kirim ganda. Kiriman{' '}
          <b className="text-amber-700 dark:text-amber-400">22–30 hari</b> ditampilkan terpisah untuk cek penerimaan di DealPOS.
          {summary.ghosts_filtered_count > 0 && (
            <span className="ml-1 text-slate-500">
              ({formatNum(summary.ghosts_filtered_count)} baris / {formatNum(summary.ghosts_filtered_qty)} pcs yang sudah diterima otomatis disaring keluar.)
            </span>
          )}
          {(summary.paperbag_active_qty || 0) > 0 && (
            <button
              type="button"
              onClick={() => { setGroupFilter(groupFilter === 'paperbag' ? 'merch' : 'paperbag'); setPage(1); }}
              className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-mono font-bold text-[10px] cursor-pointer hover:underline"
            >
              {groupFilter === 'paperbag' ? 'Kembali ke Produk Jualan' : `Lihat Paperbag OTW: ${formatNum(summary.paperbag_active_qty)} pcs`}
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Interactive Filter KPI Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <button
            type="button"
            aria-pressed={windowFilter === 'active' && destTypeFilter === 'ALL' && destFilter === 'ALL' && groupFilter === 'merch'}
            onClick={() => {
              setGroupFilter('merch');
              setWindowFilter('active');
              setDestTypeFilter('ALL');
              setDestFilter('ALL');
              setPage(1);
            }}
            className={`p-3.5 text-left transition-colors cursor-pointer ${
              windowFilter === 'active' && destTypeFilter === 'ALL' && destFilter === 'ALL' && groupFilter === 'merch'
                ? 'ring-2 ring-inset ring-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between gap-1">
              <span>Dispatched Aktif (&le; {winDays} hr)</span>
              {windowFilter === 'active' && destTypeFilter === 'ALL' && destFilter === 'ALL' && groupFilter === 'merch' && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-600 text-white shrink-0">Aktif</span>
              )}
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums font-mono">
              {formatNum(summary.active_total_qty)} pcs{' '}
              <span className="text-xs font-semibold text-slate-400 font-sans">/ {formatNum(summary.active_total_skus)} SKU</span>
            </div>
            <div className="text-[11px] text-slate-500">Klik tampilkan semua aktif</div>
          </button>
          <button
            type="button"
            aria-pressed={windowFilter === 'active' && destTypeFilter === 'Fisik'}
            onClick={() => {
              if (windowFilter === 'active' && destTypeFilter === 'Fisik') {
                setDestTypeFilter('ALL');
              } else {
                setGroupFilter('merch');
                setWindowFilter('active');
                setDestTypeFilter('Fisik');
                setDestFilter('ALL');
              }
              setPage(1);
            }}
            className={`p-3.5 text-left transition-colors cursor-pointer ${
              windowFilter === 'active' && destTypeFilter === 'Fisik'
                ? 'ring-2 ring-inset ring-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between gap-1">
              <span>Menuju Store Fisik</span>
              {windowFilter === 'active' && destTypeFilter === 'Fisik' && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-600 text-white shrink-0">Filter</span>
              )}
            </div>
            <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 mt-0.5 tabular-nums font-mono">
              {formatNum(summary.active_to_store_qty)} pcs
            </div>
            <div className="text-[11px] text-slate-500">Klik untuk filter tujuan toko</div>
          </button>
          <button
            type="button"
            aria-pressed={windowFilter === 'active' && destTypeFilter === 'HUB_ALL'}
            onClick={() => {
              if (windowFilter === 'active' && destTypeFilter === 'HUB_ALL') {
                setDestTypeFilter('ALL');
              } else {
                setGroupFilter('merch');
                setWindowFilter('active');
                setDestTypeFilter('HUB_ALL');
                setDestFilter('ALL');
              }
              setPage(1);
            }}
            className={`p-3.5 text-left transition-colors cursor-pointer ${
              windowFilter === 'active' && destTypeFilter === 'HUB_ALL'
                ? 'ring-2 ring-inset ring-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between gap-1">
              <span>Menuju Gudang Pusat</span>
              {windowFilter === 'active' && destTypeFilter === 'HUB_ALL' && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-600 text-white shrink-0">Filter</span>
              )}
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums font-mono">
              {formatNum(summary.active_to_wh1_qty + summary.active_to_wh2_qty)} pcs
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              WH 2: {formatNum(summary.active_to_wh2_qty)} · WH 1: {formatNum(summary.active_to_wh1_qty)} · Klik filter
            </div>
          </button>
          <button
            type="button"
            aria-pressed={windowFilter === 'overdue'}
            onClick={() => {
              if (windowFilter === 'overdue') {
                setWindowFilter('active');
              } else {
                setGroupFilter('merch');
                setWindowFilter('overdue');
                setDestTypeFilter('ALL');
                setDestFilter('ALL');
              }
              setPage(1);
            }}
            className={`p-3.5 text-left transition-colors cursor-pointer ${
              windowFilter === 'overdue'
                ? 'ring-2 ring-inset ring-amber-500 bg-amber-50/70 dark:bg-amber-950/40'
                : 'hover:bg-amber-50/50 dark:hover:bg-amber-950/20'
            }`}
          >
            <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 flex items-center justify-between gap-1">
              <span>Tertunda 22–30 Hr</span>
              <span className="inline-flex items-center gap-1 shrink-0">
                {windowFilter === 'overdue' && (
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-600 text-white">Filter</span>
                )}
                <AlertTriangle className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="text-lg font-black text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums font-mono">
              {formatNum(summary.overdue_total_qty)} pcs{' '}
              <span className="text-xs font-semibold text-amber-600/70 font-sans">/ {formatNum(summary.overdue_total_skus)} SKU</span>
            </div>
            <div className="text-[11px] text-slate-500">Klik untuk cek terima DealPOS</div>
          </button>
        </div>
      </div>

      {/* Ringkasan per Tujuan (Clickable Filter) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-extrabold text-xs text-slate-900 dark:text-white">
              Ringkasan Dispatched per Tujuan ({summary.by_destination.length})
            </div>
            <div className="text-[11px] text-slate-500">Klik salah satu tujuan untuk menyaring daftar produk di bawah.</div>
          </div>
          {destFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => { setDestFilter('ALL'); setPage(1); }}
              className="h-7 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
            >
              Semua Tujuan (Reset)
            </button>
          )}
        </div>

        {/* Mobile List (< md) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
          {summary.by_destination.map((d) => {
            const lbl = formatNodeLabel(d.destination);
            const active = destFilter === d.destination;
            const badge = destTypeBadge(d.destination_type);
            return (
              <button
                key={`m-dest-${d.destination}`}
                type="button"
                onClick={() => { setDestFilter(active ? 'ALL' : d.destination); setPage(1); }}
                className={`w-full text-left px-3.5 py-2.5 space-y-1 cursor-pointer ${
                  active ? 'bg-indigo-50/70 dark:bg-indigo-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="font-bold text-xs text-slate-900 dark:text-white truncate">{lbl.main}</span>
                    {lbl.tag && (
                      <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${badge.cls}`}>
                        {lbl.tag}
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-black text-xs text-indigo-600 dark:text-indigo-400 shrink-0">
                    {formatNum(d.active_qty)} pcs
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono text-slate-500">
                  <span>{d.active_skus} SKU · WH2 {d.from_wh2_qty} · WH1 {d.from_wh1_qty} · Toko {d.from_store_qty}</span>
                  {d.overdue_qty > 0 && <span className="text-amber-600 font-bold">+{d.overdue_qty} tunda</span>}
                </div>
              </button>
            );
          })}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full min-w-[760px] text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/95 text-[11px] text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-2.5 font-bold">Tujuan</th>
                <th className="p-2.5 font-bold">Tipe / Cluster</th>
                <th className="p-2.5 text-right font-bold">OTW Aktif</th>
                <th className="p-2.5 text-right font-bold">Jml SKU</th>
                <th className="p-2.5 text-right font-bold">Dari WH 2</th>
                <th className="p-2.5 text-right font-bold">Dari WH 1</th>
                <th className="p-2.5 text-right font-bold">Dari Store</th>
                <th className="p-2.5 text-right font-bold">22–30 Hr</th>
                <th className="p-2.5 text-right font-bold">Kirim Tertua</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.by_destination.map((d) => {
                const lbl = formatNodeLabel(d.destination);
                const badge = destTypeBadge(d.destination_type);
                const active = destFilter === d.destination;
                return (
                  <tr
                    key={d.destination}
                    onClick={() => { setDestFilter(active ? 'ALL' : d.destination); setPage(1); }}
                    className={`cursor-pointer transition-colors ${
                      active
                        ? 'bg-indigo-50/80 dark:bg-indigo-950/50'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="p-2.5 font-bold text-slate-900 dark:text-white">
                      {lbl.main}
                      {lbl.tag && (
                        <span className={`ml-1.5 px-1.5 py-0.5 rounded border text-[9px] font-bold ${badge.cls}`}>
                          {lbl.tag}
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 text-[11px] text-slate-500">{d.cluster}</td>
                    <td className="p-2.5 text-right font-mono font-black text-indigo-600 dark:text-indigo-400">
                      {formatNum(d.active_qty)}
                    </td>
                    <td className="p-2.5 text-right font-mono">{formatNum(d.active_skus)}</td>
                    <td className="p-2.5 text-right font-mono text-slate-600 dark:text-slate-300">{formatNum(d.from_wh2_qty)}</td>
                    <td className="p-2.5 text-right font-mono text-slate-600 dark:text-slate-300">{formatNum(d.from_wh1_qty)}</td>
                    <td className="p-2.5 text-right font-mono text-slate-600 dark:text-slate-300">{formatNum(d.from_store_qty)}</td>
                    <td className={`p-2.5 text-right font-mono font-bold ${d.overdue_qty > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                      {d.overdue_qty > 0 ? formatNum(d.overdue_qty) : '-'}
                    </td>
                    <td className="p-2.5 text-right font-mono text-[11px] text-slate-500">{d.oldest_dispatch_date || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Toolbar Detail Produk Dispatched */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="relative flex-1 min-w-[200px] md:max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Cari SKU, nama produk, sumber, atau tujuan..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <ResponsiveSelect
              ariaLabel="Urutkan produk dispatched"
              title="Urutkan Data"
              searchable={false}
              value={`${sortState.key}:${sortState.dir}`}
              onChange={(val) => {
                const [k, d] = val.split(':');
                setSortState({ key: k || 'age_days', dir: (d as SortDir) || 'desc' });
                setPage(1);
              }}
              options={[
                { value: 'age_days:desc', label: 'Umur Terlama', shortLabel: 'Umur Terlama' },
                { value: 'dispatch_date:desc', label: 'Tgl Kirim Terbaru', shortLabel: 'Terbaru' },
                { value: 'qty:desc', label: 'Qty Terbanyak', shortLabel: 'Qty Terbanyak' },
                { value: 'sku:asc', label: 'SKU A–Z', shortLabel: 'SKU A–Z' },
                { value: 'destination:asc', label: 'Tujuan A–Z', shortLabel: 'Tujuan A–Z' },
              ]}
              desktopWidth={210}
              desktopAlign="right"
            />
            <button
              type="button"
              onClick={() => setMobileFilterOpen(true)}
              className={`md:hidden h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                activeFilterCount > 0
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setGroupFilter('merch');
                  setWindowFilter('active');
                  setDestTypeFilter('ALL');
                  setDestFilter('ALL');
                  setSrcFilter('ALL');
                  setCatFilter('ALL');
                  setPage(1);
                }}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                exportDispatchedItemsCsv(
                  `DealPOS_Dispatched_OTW_${summary.reference_date || new Date().toISOString().slice(0, 10)}.csv`,
                  filteredItems
                )
              }
              disabled={filteredItems.length === 0}
              className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV ({formatNum(totalFilteredQty)} pcs)</span>
            </button>
          </div>
        </div>

        {/* Desktop 6-Column Inline Filters */}
        <div className="hidden md:grid md:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <ResponsiveSelect
            ariaLabel="Filter grup item"
            title="Grup Item"
            searchable={false}
            value={groupFilter}
            defaultValue="merch"
            onChange={(val) => { setGroupFilter(val as 'merch' | 'paperbag' | 'all'); setPage(1); }}
            options={[
              { value: 'merch', label: 'Produk Jualan' },
              { value: 'paperbag', label: 'Paperbag' },
              { value: 'all', label: 'Semua Item' },
            ]}
            className="w-full"
          />
          <ResponsiveSelect
            ariaLabel="Filter jendela waktu"
            title="Jendela Waktu"
            searchable={false}
            value={windowFilter}
            defaultValue="active"
            onChange={(val) => { setWindowFilter(val as WindowFilter); setPage(1); }}
            options={[
              { value: 'active', label: `Aktif ≤ ${winDays} Hr (Efektif)` },
              { value: 'overdue', label: 'Tertunda 22–30 Hr' },
              { value: 'all', label: 'Semua (≤ 30 Hr)' },
            ]}
            className="w-full"
          />
          <ResponsiveSelect
            ariaLabel="Filter tipe tujuan"
            title="Tipe Tujuan"
            searchable={false}
            value={destTypeFilter}
            defaultValue="ALL"
            onChange={(val) => { setDestTypeFilter(val); setPage(1); }}
            options={[
              { value: 'ALL', label: 'Semua Tipe Tujuan' },
              { value: 'Fisik', label: 'Store Fisik' },
              { value: 'HUB_ALL', label: 'Gudang Pusat (WH 1 + WH 2)' },
              { value: 'WH1_Online', label: 'WH 1 · Marketplace' },
              { value: 'WH2_Buffer', label: 'WH 2 · Warehouse' },
            ]}
            className="w-full"
          />
          <ResponsiveSelect
            ariaLabel="Filter tujuan"
            title="Tujuan Pengiriman"
            value={destFilter}
            defaultValue="ALL"
            onChange={(val) => { setDestFilter(val); setPage(1); }}
            options={[
              { value: 'ALL', label: 'Semua Tujuan' },
              ...destinationOptions.map((d) => ({
                value: d,
                label: `${formatNodeLabel(d).main}${formatNodeLabel(d).tag ? ` (${formatNodeLabel(d).tag})` : ''}`,
              })),
            ]}
            className="w-full"
          />
          <ResponsiveSelect
            ariaLabel="Filter sumber"
            title="Sumber Pengiriman"
            value={srcFilter}
            defaultValue="ALL"
            onChange={(val) => { setSrcFilter(val); setPage(1); }}
            options={[
              { value: 'ALL', label: 'Semua Sumber' },
              ...sourceOptions.map((s) => ({
                value: s,
                label: `${formatNodeLabel(s).main}${formatNodeLabel(s).tag ? ` (${formatNodeLabel(s).tag})` : ''}`,
              })),
            ]}
            className="w-full"
          />
          <ResponsiveSelect
            ariaLabel="Filter kategori"
            title="Kategori Produk"
            value={catFilter}
            defaultValue="ALL"
            onChange={(val) => { setCatFilter(val); setPage(1); }}
            options={[
              { value: 'ALL', label: 'Semua Kategori' },
              ...MACRO_CATS.map((c) => ({ value: c, label: c })),
              { value: 'PAPERBAG', label: 'PAPERBAG' },
            ]}
            className="w-full"
          />
        </div>
      </div>

      {/* Mobile Filter Bottom Sheet */}
      {mobileFilterOpen && (
        <div
          className="fixed inset-0 z-[130] md:hidden flex items-end bg-slate-950/55 backdrop-blur-[2px] print:hidden"
          onClick={() => setMobileFilterOpen(false)}
        >
          <div
            className="w-full bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 max-h-[84dvh] flex flex-col overflow-hidden pb-[calc(1rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-center justify-between px-4 pb-2.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Filter Dispatched</h3>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-4 py-3 space-y-3 text-xs">
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Grup Item</span>
                <ResponsiveSelect
                  ariaLabel="Filter grup item"
                  title="Grup Item"
                  searchable={false}
                  value={groupFilter}
                  defaultValue="merch"
                  onChange={(val) => { setGroupFilter(val as 'merch' | 'paperbag' | 'all'); setPage(1); }}
                  options={[
                    { value: 'merch', label: 'Produk Jualan' },
                    { value: 'paperbag', label: 'Paperbag' },
                    { value: 'all', label: 'Semua Item' },
                  ]}
                  className="w-full h-10"
                />
              </div>
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Jendela Waktu</span>
                <ResponsiveSelect
                  ariaLabel="Filter jendela waktu"
                  title="Jendela Waktu"
                  searchable={false}
                  value={windowFilter}
                  defaultValue="active"
                  onChange={(val) => { setWindowFilter(val as WindowFilter); setPage(1); }}
                  options={[
                    { value: 'active', label: `Aktif ≤ ${winDays} Hr (Efektif)` },
                    { value: 'overdue', label: 'Tertunda 22–30 Hr' },
                    { value: 'all', label: 'Semua (≤ 30 Hr)' },
                  ]}
                  className="w-full h-10"
                />
              </div>
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Tipe Tujuan</span>
                <ResponsiveSelect
                  ariaLabel="Filter tipe tujuan"
                  title="Tipe Tujuan"
                  searchable={false}
                  value={destTypeFilter}
                  defaultValue="ALL"
                  onChange={(val) => { setDestTypeFilter(val); setPage(1); }}
                  options={[
                    { value: 'ALL', label: 'Semua Tipe Tujuan' },
                    { value: 'Fisik', label: 'Store Fisik' },
                    { value: 'WH1_Online', label: 'WH 1 · Marketplace' },
                    { value: 'WH2_Buffer', label: 'WH 2 · Warehouse' },
                  ]}
                  className="w-full h-10"
                />
              </div>
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Tujuan</span>
                <ResponsiveSelect
                  ariaLabel="Filter tujuan"
                  title="Tujuan Pengiriman"
                  value={destFilter}
                  defaultValue="ALL"
                  onChange={(val) => { setDestFilter(val); setPage(1); }}
                  options={[
                    { value: 'ALL', label: 'Semua Tujuan' },
                    ...destinationOptions.map((d) => ({
                      value: d,
                      label: `${formatNodeLabel(d).main}${formatNodeLabel(d).tag ? ` (${formatNodeLabel(d).tag})` : ''}`,
                    })),
                  ]}
                  className="w-full h-10"
                />
              </div>
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Sumber</span>
                <ResponsiveSelect
                  ariaLabel="Filter sumber"
                  title="Sumber Pengiriman"
                  value={srcFilter}
                  defaultValue="ALL"
                  onChange={(val) => { setSrcFilter(val); setPage(1); }}
                  options={[
                    { value: 'ALL', label: 'Semua Sumber' },
                    ...sourceOptions.map((s) => ({
                      value: s,
                      label: `${formatNodeLabel(s).main}${formatNodeLabel(s).tag ? ` (${formatNodeLabel(s).tag})` : ''}`,
                    })),
                  ]}
                  className="w-full h-10"
                />
              </div>
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Kategori</span>
                <ResponsiveSelect
                  ariaLabel="Filter kategori"
                  title="Kategori Produk"
                  value={catFilter}
                  defaultValue="ALL"
                  onChange={(val) => { setCatFilter(val); setPage(1); }}
                  options={[
                    { value: 'ALL', label: 'Semua Kategori' },
                    ...MACRO_CATS.map((c) => ({ value: c, label: c })),
                    { value: 'PAPERBAG', label: 'PAPERBAG' },
                  ]}
                  className="w-full h-10"
                />
              </div>
            </div>
            <div className="flex gap-2 px-4 pt-2 border-t border-slate-100 dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setGroupFilter('merch');
                  setWindowFilter('active');
                  setDestTypeFilter('ALL');
                  setDestFilter('ALL');
                  setSrcFilter('ALL');
                  setCatFilter('ALL');
                  setPage(1);
                }}
                className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="flex-1 h-10 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Terapkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail List Produk Dispatched */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold text-xs">
          <span>Daftar Produk Masih Dispatched (Belum Received)</span>
          <span className="font-mono text-slate-500">
            {formatNum(filteredItems.length)} baris · {formatNum(totalFilteredSkus)} SKU · {formatNum(totalFilteredQty)} pcs
          </span>
        </div>

        {loadingItems && items.length === 0 ? (
          <div className="py-12 flex items-center justify-center gap-2 text-slate-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            <span>Memuat daftar produk Dispatched...</span>
          </div>
        ) : slice.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-xs">
            Tidak ada produk Dispatched yang cocok dengan filter saat ini.
          </div>
        ) : viewMode === 'table' ? (
          <div>
            {/* Mobile Native List (< md) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {slice.map((r, idx) => {
                const destLbl = formatNodeLabel(r.destination);
                const srcLbl = formatNodeLabel(r.source);
                return (
                  <div key={`m-disp-${r.dispatch_date}_${r.sku}_${r.source}_${r.destination}_${idx}`} className="px-3.5 py-3 space-y-2">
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
                          <span> · {r.macro_category} · {r.log_type}</span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono tabular-nums font-black text-xs shrink-0">
                        {r.qty} pcs
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[11px]">
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400">Asal</div>
                        <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{srcLbl.main}</div>
                        {srcLbl.tag && <div className="text-[9.5px] text-slate-500">{srcLbl.tag}</div>}
                      </div>
                      <div className="min-w-0 text-right">
                        <div className="text-[10px] text-slate-400">Tujuan</div>
                        <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{destLbl.main}</div>
                        {destLbl.tag && <div className="text-[9.5px] text-slate-500">{destLbl.tag}</div>}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-500">
                      <span>Kirim: {r.dispatch_date} · Est: {r.estimated_arrival}</span>
                      <span className={`font-bold ${r.is_active_window ? 'text-indigo-600 dark:text-indigo-400' : 'text-amber-600'}`}>
                        {r.age_days} hr {r.is_active_window ? '(Aktif)' : '(Tertunda)'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[880px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="p-2.5">
                      <button type="button" onClick={() => toggleSort('dispatch_date', 'desc')} className="inline-flex items-center gap-1 font-bold cursor-pointer">
                        Tgl Kirim {renderSortIcon('dispatch_date')}
                      </button>
                    </th>
                    <th className="p-2.5">
                      <button type="button" onClick={() => toggleSort('sku', 'asc')} className="inline-flex items-center gap-1 font-bold cursor-pointer">
                        SKU &amp; Produk {renderSortIcon('sku')}
                      </button>
                    </th>
                    <th className="p-2.5 font-bold">Sumber</th>
                    <th className="p-2.5">
                      <button type="button" onClick={() => toggleSort('destination', 'asc')} className="inline-flex items-center gap-1 font-bold cursor-pointer">
                        Store / Hub Tujuan {renderSortIcon('destination')}
                      </button>
                    </th>
                    <th className="p-2.5 text-center">
                      <button type="button" onClick={() => toggleSort('qty', 'desc')} className="inline-flex items-center gap-1 font-bold cursor-pointer">
                        Qty {renderSortIcon('qty')}
                      </button>
                    </th>
                    <th className="p-2.5 font-bold">Jenis</th>
                    <th className="p-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('age_days', 'desc')} className="inline-flex items-center gap-1 font-bold ml-auto cursor-pointer">
                        Umur {renderSortIcon('age_days')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {slice.map((r, idx) => {
                    const destLbl = formatNodeLabel(r.destination);
                    const srcLbl = formatNodeLabel(r.source);
                    const dBadge = destTypeBadge(r.destination_type);
                    return (
                      <tr key={`${r.dispatch_date}_${r.sku}_${r.source}_${r.destination}_${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="p-2.5 font-mono text-[11px]">
                          <div className="font-bold text-slate-900 dark:text-white">{r.dispatch_date}</div>
                          <div className="text-[10px] text-slate-400">Est {r.estimated_arrival}</div>
                        </td>
                        <td className="p-2.5">
                          <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                            <span>{r.sku}</span>
                            {r.item_group === 'paperbag' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-sans text-[9px] font-bold">
                                Paperbag
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {r.product_name} {r.variant && r.variant !== 'Default' ? <span className="text-slate-400">({r.variant})</span> : null}
                          </div>
                          <div className="text-[10px] text-slate-500">{r.macro_category}</div>
                        </td>
                        <td className="p-2.5">
                          <div className="font-bold">{srcLbl.main}</div>
                          {srcLbl.tag && <div className="text-[10px] text-slate-500">{srcLbl.tag}</div>}
                        </td>
                        <td className="p-2.5">
                          <div className="font-bold">{destLbl.main}</div>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${dBadge.cls}`}>
                              {dBadge.label}
                            </span>
                            {r.destination_type === 'Fisik' && (
                              <span className="text-[10px] text-slate-400">{r.destination_cluster}</span>
                            )}
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono font-black">
                            {r.qty}
                          </span>
                        </td>
                        <td className="p-2.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">{r.log_type}</td>
                        <td className="p-2.5 text-right font-mono">
                          <div className={`font-bold ${r.is_active_window ? 'text-indigo-600 dark:text-indigo-400' : 'text-amber-600'}`}>
                            {r.age_days} hr
                          </div>
                          <div className="text-[10px] text-slate-400">{r.is_active_window ? 'Efektif' : 'Cek Terima'}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {slice.map((r, idx) => (
              <div key={`c-disp-${r.dispatch_date}_${r.sku}_${r.source}_${r.destination}_${idx}`} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{r.sku}</span>
                  <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-mono font-bold">{r.qty} pcs</span>
                </div>
                <div className="font-bold text-slate-900 dark:text-white">{r.product_name} {r.variant && r.variant !== 'Default' ? `(${r.variant})` : ''}</div>
                <div className="text-[11px] font-semibold">
                  {formatNodeLabel(r.source).main} → {formatNodeLabel(r.destination).main}
                </div>
                <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-500">
                  <span>{r.dispatch_date} · {r.log_type}</span>
                  <span className={r.is_active_window ? 'text-indigo-600 font-bold' : 'text-amber-600 font-bold'}>
                    {r.age_days} hr ({r.is_active_window ? 'Aktif' : 'Tertunda'})
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500">Halaman {safePage} / {totalPages}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage(Math.max(1, safePage - 1))}
                disabled={safePage <= 1}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                disabled={safePage >= totalPages}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

