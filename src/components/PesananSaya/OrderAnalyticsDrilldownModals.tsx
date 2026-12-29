import React, { useEffect, useMemo, useState } from 'react';
import { Download, Search, X } from 'lucide-react';
import { ProductItem } from '../../types';
import { buildProductLookupMap, lookupProductBySku } from '../../utils/productLookup';
import {
  ANALYTICS_CHANNEL_LABELS,
  AnalyticsOrderRecord,
  CancelResponsibility,
  categorizeCancelReason,
  classifyCancelResponsibility,
  exportDrilldownOrdersCsv,
  RegionMixRow,
  SERVICE_TIER_LABELS,
} from '../../services/orderAnalyticsService';

const PAGE_SIZE = 50;

function fmtInt(n: number): string {
  return Math.round(n || 0).toLocaleString('id-ID');
}

function fmtDec(n: number, digits = 1): string {
  return (n || 0).toLocaleString('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function getResponsibilityLabel(resp: CancelResponsibility): string {
  if (resp === 'internal') return 'Internal / Tim';
  if (resp === 'buyer_payment') return 'Pembeli & Bayar';
  return 'Kurir / Lainnya';
}

function getResponsibilityTone(resp: CancelResponsibility): string {
  if (resp === 'internal') return 'text-rose-700 dark:text-rose-400';
  if (resp === 'buyer_payment') return 'text-slate-600 dark:text-slate-300';
  return 'text-amber-700 dark:text-amber-400';
}

export interface OrderDrilldownModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  records: AnalyticsOrderRecord[];
  productCatalog: ProductItem[];
  mode: 'cancel' | 'return' | 'cancel_and_return' | 'orders';
  initialResponsibility?: 'all' | CancelResponsibility;
  onClose: () => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const OrderDrilldownModal: React.FC<OrderDrilldownModalProps> = ({
  open,
  title,
  subtitle,
  records,
  productCatalog,
  mode,
  initialResponsibility = 'all',
  onClose,
  onShowToast,
}) => {
  const [search, setSearch] = useState('');
  const [respFilter, setRespFilter] = useState<'all' | CancelResponsibility>(initialResponsibility);
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'net' | 'cancelled'>('all');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setRespFilter(initialResponsibility);
    setOutcomeFilter('all');
    setCatFilter('ALL');
    setPage(1);
  }, [open, title, initialResponsibility]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const catalogMap = useMemo(() => buildProductLookupMap(productCatalog), [productCatalog]);

  const enriched = useMemo(() => {
    return records.map((r) => {
      const cat =
        mode === 'orders'
          ? r.outcome === 'completed'
            ? 'Selesai'
            : r.outcome === 'cancelled'
              ? 'Batal'
              : r.outcome === 'returned'
                ? 'Retur'
                : 'Aktif'
          : r.outcome === 'cancelled'
            ? r.cancelReasonRaw
              ? categorizeCancelReason(r.cancelReasonRaw)
              : r.cancelCategory || 'Tanpa Keterangan / Sistem'
            : 'Pengembalian / Retur';
      const resp: CancelResponsibility =
        r.outcome === 'cancelled'
          ? classifyCancelResponsibility(cat, r.cancelReasonRaw)
          : 'courier_other';
      const resolvedItems = r.items
        .filter((it) => it.item_type === 'sale')
        .map((it) => {
          const lk =
            it.sku && it.sku !== '-'
              ? lookupProductBySku(it.sku, catalogMap, it.nama_produk, it.size)
              : null;
          const nama =
            (lk?.found && lk.nama_produk ? lk.nama_produk : '') || it.nama_produk || it.sku;
          const size =
            (lk?.found && lk.size && lk.size !== '-' ? lk.size : '') ||
            (it.size && it.size !== '-' ? it.size : '');
          return { sku: it.sku, nama, size, qty: it.qty };
        });
      const itemSearchText = resolvedItems
        .map((it) => `${it.sku} ${it.nama} ${it.size}`)
        .join(' ')
        .toLowerCase();
      return { r, cat, resp, resolvedItems, itemSearchText };
    });
  }, [records, catalogMap]);

  const summary = useMemo(() => {
    let internal = 0;
    let buyerPayment = 0;
    let other = 0;
    let cancelled = 0;
    let returned = 0;
    let netOrders = 0;
    let totalQty = 0;
    const catMap = new Map<string, { resp: CancelResponsibility; count: number }>();

    for (const row of enriched) {
      if (row.r.outcome === 'returned') {
        returned += 1;
        continue;
      }
      if (row.r.outcome !== 'cancelled') {
        netOrders += 1;
        totalQty += row.r.totalQty;
        if (mode === 'orders') continue;
      }
      cancelled += 1;
      if (row.resp === 'internal') internal += 1;
      else if (row.resp === 'buyer_payment') buyerPayment += 1;
      else other += 1;
      const cur = catMap.get(row.cat) || { resp: row.resp, count: 0 };
      cur.count += 1;
      catMap.set(row.cat, cur);
    }

    const categories = Array.from(catMap.entries())
      .map(([category, v]) => ({
        category,
        resp: v.resp,
        count: v.count,
        pct: cancelled > 0 ? (v.count / cancelled) * 100 : 0,
      }))
      .sort((a, b) => b.count - a.count);

    return { internal, buyerPayment, other, cancelled, returned, netOrders, totalQty, categories };
  }, [enriched, mode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((row) => {
      if (mode === 'orders') {
        if (outcomeFilter === 'net' && (row.r.outcome === 'cancelled' || row.r.outcome === 'returned')) {
          return false;
        }
        if (outcomeFilter === 'cancelled' && row.r.outcome !== 'cancelled') {
          return false;
        }
      } else if (mode !== 'return' && respFilter !== 'all') {
        if (row.r.outcome !== 'cancelled' || row.resp !== respFilter) return false;
      }
      if (mode !== 'orders' && catFilter !== 'ALL' && row.cat !== catFilter) return false;
      if (!q) return true;
      return (
        row.r.orderNo.toLowerCase().includes(q) ||
        row.r.cancelReasonRaw.toLowerCase().includes(q) ||
        row.cat.toLowerCase().includes(q) ||
        row.itemSearchText.includes(q) ||
        row.r.courierNormalized.toLowerCase().includes(q) ||
        (row.r.picStoreName || '').toLowerCase().includes(q) ||
        (row.r.storeOrigin || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, mode, respFilter, outcomeFilter, catFilter, search]);

  if (!open) return null;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExport = () => {
    if (filtered.length === 0) return;
    const file = exportDrilldownOrdersCsv(
      title,
      filtered.map((x) => x.r),
      productCatalog
    );
    onShowToast?.(`CSV rincian berhasil diunduh: ${file}`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {subtitle ? `${subtitle} · ` : ''}
              {fmtInt(filtered.length)} pesanan ditampilkan
              {mode === 'cancel_and_return'
                ? ` (${fmtInt(summary.cancelled)} batal · ${fmtInt(summary.returned)} retur)`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Tutup popup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary & Breakdown */}
        {mode === 'orders' ? (
          <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs tabular-nums">
            <span>
              Total: <strong className="text-slate-900 dark:text-white">{fmtInt(enriched.length)}</strong>
            </span>
            <span>
              Bersih: <strong className="text-emerald-700 dark:text-emerald-400">{fmtInt(summary.netOrders)}</strong>
            </span>
            <span>
              Batal: <strong className="text-rose-700 dark:text-rose-400">{fmtInt(summary.cancelled)}</strong>
            </span>
            <span>
              Qty Bersih: <strong className="text-slate-900 dark:text-white">{fmtInt(summary.totalQty)} pcs</strong>
            </span>
          </div>
        ) : (
          mode !== 'return' &&
          summary.cancelled > 0 && (
            <div className="px-4 sm:px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs tabular-nums">
                <span>
                  Internal / Tim:{' '}
                  <strong className="text-rose-700 dark:text-rose-400">
                    {fmtInt(summary.internal)} ({fmtDec((summary.internal / summary.cancelled) * 100, 1)}%)
                  </strong>
                </span>
                <span>
                  Pembeli &amp; Bayar:{' '}
                  <strong className="text-slate-800 dark:text-slate-100">
                    {fmtInt(summary.buyerPayment)} ({fmtDec((summary.buyerPayment / summary.cancelled) * 100, 1)}%)
                  </strong>
                </span>
                <span>
                  Kurir / Lainnya:{' '}
                  <strong className="text-amber-700 dark:text-amber-400">
                    {fmtInt(summary.other)} ({fmtDec((summary.other / summary.cancelled) * 100, 1)}%)
                  </strong>
                </span>
              </div>

              {summary.categories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCatFilter('ALL');
                      setPage(1);
                    }}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                      catFilter === 'ALL'
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Semua Kategori ({fmtInt(summary.cancelled)})
                  </button>
                  {summary.categories.map((c) => (
                    <button
                      key={c.category}
                      type="button"
                      onClick={() => {
                        setCatFilter(catFilter === c.category ? 'ALL' : c.category);
                        setPage(1);
                      }}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer tabular-nums ${
                        catFilter === c.category
                          ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                          : c.resp === 'internal'
                            ? 'border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {c.category}: {fmtInt(c.count)} ({fmtDec(c.pct, 0)}%)
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        )}

        {/* Toolbar */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={mode === 'orders' ? 'Cari no. pesanan, SKU, store...' : 'Cari no. pesanan, SKU, alasan...'}
                className="w-full h-8 pl-8 pr-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              />
            </div>

            {mode === 'orders' ? (
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'net', label: 'Bersih' },
                    { id: 'cancelled', label: 'Batal' },
                  ] as Array<{ id: 'all' | 'net' | 'cancelled'; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setOutcomeFilter(opt.id);
                      setPage(1);
                    }}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      outcomeFilter === opt.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : (
              mode !== 'return' && (
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'internal', label: 'Internal' },
                      { id: 'buyer_payment', label: 'Pembeli/Bayar' },
                      { id: 'courier_other', label: 'Kurir/Lain' },
                    ] as Array<{ id: 'all' | CancelResponsibility; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setRespFilter(opt.id);
                        setPage(1);
                      }}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                        respFilter === opt.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )
            )}
          </div>

          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto px-4 sm:px-5 py-2">
          <table className="w-full text-xs text-left border-collapse min-w-[720px]">
            <thead className="sticky top-0 bg-white dark:bg-slate-900 z-10">
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-2 font-semibold whitespace-nowrap">Tanggal</th>
                <th className="py-2 px-2 font-semibold whitespace-nowrap">No. Pesanan</th>
                <th className="py-2 px-2 font-semibold">Kanal &amp; Kurir</th>
                <th className="py-2 px-2 font-semibold text-right">Qty</th>
                <th className="py-2 px-2 font-semibold">Produk, Size &amp; SKU</th>
                <th className="py-2 px-2 font-semibold">{mode === 'orders' ? 'Status' : 'Kategori / Pihak'}</th>
                <th className="py-2 pl-2 font-semibold">{mode === 'orders' ? 'Store / Keterangan' : 'Alasan Lengkap'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {slice.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Tidak ada pesanan yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                slice.map(({ r, cat, resp, resolvedItems }) => (
                  <tr
                    key={`${r.uid}-${r.outcome}`}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                  >
                    <td className="py-2.5 pr-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {r.dateKeyWib}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {r.orderNo}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {ANALYTICS_CHANNEL_LABELS[r.channel]}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {r.courierNormalized} · {SERVICE_TIER_LABELS[r.serviceTier]}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                      {fmtInt(r.totalQty)}
                    </td>
                    <td className="py-2.5 px-2 max-w-[240px]">
                      {resolvedItems.length === 0 ? (
                        <span className="text-slate-400">-</span>
                      ) : (
                        <div className="space-y-1">
                          {resolvedItems.map((it, idx) => (
                            <div key={`${it.sku}-${idx}`} className="leading-snug">
                              <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 line-clamp-1">
                                {it.nama}
                              </div>
                              <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                {it.sku}
                                {it.size ? ` · Size ${it.size}` : ''}
                                {` · ×${it.qty}`}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <div
                        className={`font-medium ${
                          mode === 'orders' && r.outcome === 'cancelled'
                            ? 'text-rose-700 dark:text-rose-400'
                            : mode === 'orders' && r.outcome === 'completed'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {cat}
                      </div>
                      {mode !== 'orders' && r.outcome === 'cancelled' && (
                        <div className={`text-[10.5px] font-semibold ${getResponsibilityTone(resp)}`}>
                          {getResponsibilityLabel(resp)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pl-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-[260px]">
                      {mode === 'orders'
                        ? r.storeOrigin
                          ? `${r.storeOrigin}${r.picStoreName ? ` · ${r.picStoreName}` : ''}${r.cancelReasonRaw ? ` — ${r.cancelReasonRaw}` : ''}`
                          : r.cancelReasonRaw || '-'
                        : r.cancelReasonRaw || (r.outcome === 'returned' ? 'Pengembalian / Retur' : '-')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums">
          <span>
            Halaman {safePage} / {totalPages} · {fmtInt(filtered.length)} pesanan
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface AllRegionsModalProps {
  open: boolean;
  regions: RegionMixRow[];
  ordersWithCityCount: number;
  ordersWithoutCityCount: number;
  onClose: () => void;
}

export const AllRegionsModal: React.FC<AllRegionsModalProps> = ({
  open,
  regions,
  ordersWithCityCount,
  ordersWithoutCityCount,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'orders' | 'qty' | 'city'>('orders');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setProvinceFilter('ALL');
    setSortBy('orders');
    setPage(1);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const provinces = useMemo(() => {
    const s = new Set<string>();
    for (const r of regions) {
      if (r.province) s.add(r.province);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'id'));
  }, [regions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = regions.filter((r) => {
      if (provinceFilter !== 'ALL' && r.province !== provinceFilter) return false;
      if (!q) return true;
      return r.city.toLowerCase().includes(q) || r.province.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'qty') return b.qty - a.qty;
      if (sortBy === 'city') return a.city.localeCompare(b.city, 'id');
      return b.orders - a.orders;
    });
  }, [regions, search, provinceFilter, sortBy]);

  if (!open) return null;

  const totalNet = ordersWithCityCount + ordersWithoutCityCount;
  const coveragePct = totalNet > 0 ? (ordersWithCityCount / totalNet) * 100 : 0;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Semua Kota Tujuan"
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Semua Kota Tujuan ({fmtInt(regions.length)} Kota)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Cakupan alamat kota: {fmtInt(ordersWithCityCount)} / {fmtInt(totalNet)} pesanan bersih ({fmtDec(coveragePct, 1)}%)
              {ordersWithoutCityCount > 0 ? ` · ${fmtInt(ordersWithoutCityCount)} tanpa kota` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Tutup popup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari kota atau provinsi..."
              className="w-full h-8 pl-8 pr-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
            />
          </div>
          <select
            value={provinceFilter}
            onChange={(e) => {
              setProvinceFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Semua Provinsi</option>
            {provinces.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as 'orders' | 'qty' | 'city');
              setPage(1);
            }}
            className="h-8 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="orders">Urut: Pesanan Terbanyak</option>
            <option value="qty">Urut: Qty Terbanyak</option>
            <option value="city">Urut: Nama Kota A–Z</option>
          </select>
        </div>

        <div className="flex-1 overflow-auto px-4 sm:px-5 py-2">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="sticky top-0 bg-white dark:bg-slate-900 z-10">
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-2 font-semibold w-10">#</th>
                <th className="py-2 px-2 font-semibold">Kota / Kabupaten</th>
                <th className="py-2 px-2 font-semibold">Provinsi</th>
                <th className="py-2 px-2 font-semibold text-right">Pesanan</th>
                <th className="py-2 px-2 font-semibold text-right">Qty (pcs)</th>
                <th className="py-2 pl-2 font-semibold text-right">Pangsa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {slice.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Tidak ada kota yang cocok.
                  </td>
                </tr>
              ) : (
                slice.map((row, idx) => (
                  <tr
                    key={`${row.city}-${row.province}`}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-2 pr-2 font-mono text-[11px] text-slate-400 tabular-nums">
                      {(safePage - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    <td className="py-2 px-2 font-semibold text-slate-800 dark:text-slate-100">
                      {row.city}
                    </td>
                    <td className="py-2 px-2 text-slate-500 dark:text-slate-400">
                      {row.province || '-'}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {fmtInt(row.orders)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {fmtInt(row.qty)}
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {fmtDec(row.sharePct, 1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums">
          <span>
            Halaman {safePage} / {totalPages} · {fmtInt(filtered.length)} kota
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
