import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Search,
  Calendar,
  Loader2,
  Check,
  PackageCheck,
} from 'lucide-react';
import { UserSession } from '../../../types';
import {
  ALL_ONLINE_REPORT_MARKETPLACES,
  fetchDailyProcessedCutoffOrders,
  getMarketplaceLabel,
  getTodayWibDateString,
  OnlineMarketplace,
  OnlineOrder,
} from '../../../services/onlineFulfilmentService';
import {
  DailyCutoffReportItem,
  exportDailyCutoffReportExcel,
  exportDailyCutoffReportPdf,
  formatCutoffDateId,
  formatProductDisplaySize,
  formatWmsStatusLabel,
  getDisplayChannelLabel,
  getReportableItems,
  prepareDailyCutoffReportData,
} from '../../../services/onlineCutoffReportExport';
import { partialSearchMatch } from '../../../utils/sortUtils';

interface OnlineDailyCutoffReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: UserSession | null;
  allowedMarketplaces: OnlineMarketplace[];
  initialMarketplaces?: OnlineMarketplace[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function getYesterdayWibDateString(): string {
  const today = getTodayWibDateString();
  const base = new Date(`${today}T12:00:00+07:00`);
  base.setDate(base.getDate() - 1);
  return getTodayWibDateString(base);
}

const STATUS_BADGE_CLS: Record<string, string> = {
  handed_over: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  ready_pickup: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  packed: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  processing: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  pending: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  hold: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  check: 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  returned: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
};

export const OnlineDailyCutoffReportModal: React.FC<OnlineDailyCutoffReportModalProps> = ({
  isOpen,
  onClose,
  session,
  allowedMarketplaces,
  initialMarketplaces,
  onShowToast,
}) => {
  const effectiveAllowed = useMemo(
    () =>
      allowedMarketplaces.length > 0
        ? allowedMarketplaces
        : [...ALL_ONLINE_REPORT_MARKETPLACES],
    [allowedMarketplaces]
  );

  const [reportDate, setReportDate] = useState<string>(getTodayWibDateString);
  const [selectedMarketplaces, setSelectedMarketplaces] = useState<OnlineMarketplace[]>(effectiveAllowed);
  const [includeCancelledOrReturned, setIncludeCancelledOrReturned] = useState<boolean>(true);
  const [cutoffNote, setCutoffNote] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [rawOrders, setRawOrders] = useState<OnlineOrder[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [exportingType, setExportingType] = useState<'excel' | 'pdf' | null>(null);
  const [fetchedAtLabel, setFetchedAtLabel] = useState<string>('');
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const todayWib = getTodayWibDateString();
  const yesterdayWib = useMemo(() => getYesterdayWibDateString(), []);

  useEffect(() => {
    if (!isOpen) return;
    if (initialMarketplaces && initialMarketplaces.length > 0) {
      const valid = initialMarketplaces.filter((m) => effectiveAllowed.includes(m));
      setSelectedMarketplaces(valid.length > 0 ? valid : effectiveAllowed);
    } else {
      setSelectedMarketplaces(effectiveAllowed);
    }
  }, [isOpen, initialMarketplaces, effectiveAllowed]);

  // On-demand single query untuk semua kanal yang diizinkan pada tanggal terpilih;
  // pergantian chip kanal setelahnya berjalan 100% di memori (0 byte egress).
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    fetchDailyProcessedCutoffOrders({
      date: reportDate,
      marketplaces: effectiveAllowed,
      includeCancelledOrReturned,
    })
      .then((res) => {
        if (cancelled) return;
        setRawOrders(res.orders);
        setFetchedAtLabel(
          new Date(res.fetchedAtIso).toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.error('[CutoffReport] Gagal memuat data cut-off:', err);
        onShowToast(err?.message || 'Gagal memuat data laporan cut-off harian.', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, reportDate, effectiveAllowed, includeCancelledOrReturned, reloadNonce]);

  const countByMarketplace = useMemo(() => {
    const map = new Map<string, number>();
    effectiveAllowed.forEach((m) => map.set(m, 0));
    for (const o of rawOrders) {
      const k = String(o.marketplace || 'shopee').trim().toLowerCase();
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [rawOrders, effectiveAllowed]);

  const summary = useMemo(
    () =>
      prepareDailyCutoffReportData(rawOrders, {
        reportDate,
        selectedMarketplaces,
        includeCancelledOrReturned,
      }),
    [rawOrders, reportDate, selectedMarketplaces, includeCancelledOrReturned]
  );

  const visibleOrders = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return summary.orders;
    return summary.orders.filter((ord) => {
      const hay = [
        ord.order_no,
        ord.tracking_no,
        ord.batch_id,
        ord.courier_name,
        ord.recipient_name,
        ord.buyer_username,
        ord.city,
        getDisplayChannelLabel(ord),
        ...(ord.items || []).map((it) => `${it.sku} ${it.nama_produk}`),
      ]
        .filter(Boolean)
        .join(' ');
      return partialSearchMatch(hay, q);
    });
  }, [summary.orders, searchQuery]);

  if (!isOpen) return null;

  const isAllSelected = selectedMarketplaces.length === effectiveAllowed.length;
  const preparedBy = session?.name || session?.username || 'Admin Operasional';

  const toggleMarketplace = (mp: OnlineMarketplace) => {
    setSelectedMarketplaces((prev) => {
      if (prev.includes(mp)) {
        if (prev.length === 1) return prev; // Minimal 1 kanal aktif
        return prev.filter((item) => item !== mp);
      }
      return [...prev, mp];
    });
  };

  const handleExport = async (type: 'excel' | 'pdf') => {
    if (summary.totalOrders === 0 || exportingType) return;
    setExportingType(type);
    try {
      const exportOpts = {
        preparedBy,
        cutoffNote: cutoffNote.trim(),
        printedAt: new Date(),
      };
      const filename =
        type === 'excel'
          ? await exportDailyCutoffReportExcel(summary, exportOpts)
          : await exportDailyCutoffReportPdf(summary, exportOpts);
      onShowToast(`Laporan ${type.toUpperCase()} berhasil diunduh: ${filename}`, 'success');
    } catch (err: any) {
      console.error(`[CutoffReport] Gagal export ${type}:`, err);
      onShowToast(err?.message || `Gagal membuat file ${type.toUpperCase()}.`, 'error');
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-6xl xl:max-w-7xl bg-white dark:bg-slate-900 sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <PackageCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              Rekap Laporan Cut-Off Harian Pesanan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Seluruh pesanan yang diproses oleh tim operasional pada tanggal cut-off terpilih (termasuk Batal / Retur bila dicentang, tanpa kolom lokasi picking).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Tutup modal laporan cut-off"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Controls */}
        <div className="px-4 py-3 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Date Picker + Quick Chips */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Tanggal:
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value || todayWib)}
                  className="h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-100"
                />
              </label>
              <button
                type="button"
                onClick={() => setReportDate(todayWib)}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  reportDate === todayWib
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => setReportDate(yesterdayWib)}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  reportDate === yesterdayWib
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
              >
                Kemarin
              </button>
            </div>

            <div className="flex items-center gap-2">
              {fetchedAtLabel && !loading && (
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Update {fetchedAtLabel}
                </span>
              )}
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                disabled={loading}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Muat Ulang
              </button>
            </div>
          </div>

          {/* Multi-select Kanal Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedMarketplaces(effectiveAllowed)}
              className={`h-8 px-2.5 rounded-lg text-xs font-semibold border shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isAllSelected
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
              }`}
            >
              Semua Kanal ({rawOrders.length})
            </button>
            {effectiveAllowed.map((mp) => {
              const active = selectedMarketplaces.includes(mp);
              const cnt = countByMarketplace.get(mp) || 0;
              return (
                <button
                  key={mp}
                  type="button"
                  onClick={() => toggleMarketplace(mp)}
                  className={`h-8 px-2.5 rounded-lg text-xs font-semibold border shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                  }`}
                >
                  {active && <Check className="w-3 h-3 shrink-0" />}
                  <span>{getMarketplaceLabel(mp)}</span>
                  <span className="font-mono text-[11px] opacity-80">({cnt})</span>
                </button>
              );
            })}
          </div>

          {/* Extra options + search */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            <div className="sm:col-span-5 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari No. Pesanan, Resi, Batch, SKU, Penerima..."
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-4">
              <input
                type="text"
                value={cutoffNote}
                onChange={(e) => setCutoffNote(e.target.value)}
                placeholder="Catatan laporan (mis. Cut-off sore 16:00 WIB)"
                className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100"
              />
            </div>
            <label className="sm:col-span-3 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCancelledOrReturned}
                onChange={(e) => setIncludeCancelledOrReturned(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Sertakan Batal / Retur
            </label>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Total Pesanan ({formatCutoffDateId(reportDate)})
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white font-mono mt-0.5">
                {summary.totalOrders.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Total Qty Produk
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white font-mono mt-0.5">
                {summary.totalProductQty.toLocaleString('id-ID')} <span className="text-xs font-semibold text-slate-500">pcs</span>
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Batch Terbentuk
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white font-mono mt-0.5">
                {summary.totalBatches.toLocaleString('id-ID')} <span className="text-xs font-semibold text-slate-500">batch</span>
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Selesai / Pickup / Diproses
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 font-mono mt-1 tabular-nums">
                {summary.byStatus.handed_over} · {summary.byStatus.ready_pickup} · {summary.byStatus.processing + summary.byStatus.packed}
              </div>
              {(summary.byStatus.cancelled + summary.byStatus.returned + summary.byStatus.pending + summary.byStatus.hold + summary.byStatus.check) > 0 && (
                <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  Batal/Retur: <span className="font-bold text-slate-700 dark:text-slate-200">{summary.byStatus.cancelled + summary.byStatus.returned}</span>
                  {(summary.byStatus.pending + summary.byStatus.hold + summary.byStatus.check) > 0 && (
                    <> · Kendala: <span className="font-bold text-amber-700 dark:text-amber-300">{summary.byStatus.pending + summary.byStatus.hold + summary.byStatus.check}</span></>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Mini Rekap Per Kanal */}
          <div className="flex flex-wrap gap-2">
            {summary.byMarketplace.map((m) => (
              <div
                key={m.marketplace}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs flex items-center gap-2"
              >
                <span className="font-bold text-slate-800 dark:text-slate-100">{m.label}</span>
                <span className="font-mono text-slate-600 dark:text-slate-300">
                  {m.orderCount} pes · {m.qtyCount} pcs
                </span>
              </div>
            ))}
          </div>

          {loading ? (
            <div className="py-14 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              <span className="text-xs font-medium">Memuat data pesanan diproses untuk cut-off...</span>
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="py-12 px-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center">
              <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Belum ada pesanan yang keluar dari Siap Diproses pada {formatCutoffDateId(reportDate)}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Coba ubah pilihan tanggal, aktifkan semua kanal, atau pastikan batch pesanan sudah diproses hari ini.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table (SKU, Nama Produk, Size, Qty Terpisah — Tanpa Kolom Lokasi Picking) */}
              <div className="hidden md:block border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="max-h-[44vh] overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-800/95 text-slate-700 dark:text-slate-200 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2 px-2 font-bold w-9 text-center">No</th>
                        <th className="py-2 px-2 font-bold whitespace-nowrap">Kanal</th>
                        <th className="py-2 px-2 font-bold whitespace-nowrap">Urut / Batch</th>
                        <th className="py-2 px-2 font-bold whitespace-nowrap">No. Pesanan</th>
                        <th className="py-2 px-2 font-bold whitespace-nowrap">Ekspedisi & Resi</th>
                        <th className="py-2 px-2 font-bold whitespace-nowrap">Penerima</th>
                        <th className="py-2 px-2 font-bold whitespace-nowrap border-l border-slate-200 dark:border-slate-700">SKU</th>
                        <th className="py-2 px-2 font-bold">Nama Produk</th>
                        <th className="py-2 px-2 font-bold text-center w-14 whitespace-nowrap">Size</th>
                        <th className="py-2 px-2 font-bold text-center w-12 whitespace-nowrap">Qty</th>
                        <th className="py-2 px-2 font-bold whitespace-nowrap border-l border-slate-200 dark:border-slate-700">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleOrders.map((ord, idx) => {
                        const rawItems = getReportableItems(ord);
                        const items: DailyCutoffReportItem[] =
                          rawItems.length > 0
                            ? rawItems
                            : [{ sku: '-', nama_produk: '-', size: '', qty: 0, item_type: 'sale' }];
                        const badgeCls =
                          STATUS_BADGE_CLS[ord.wms_status] ||
                          'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200';
                        const rowBg =
                          idx % 2 === 1
                            ? 'bg-slate-50/70 dark:bg-slate-800/30'
                            : 'bg-white dark:bg-slate-900';

                        return items.map((it, itemIdx) => {
                          const isFirstItem = itemIdx === 0;
                          const rowBorderCls = isFirstItem
                            ? idx === 0
                              ? ''
                              : 'border-t border-slate-200 dark:border-slate-700'
                            : 'border-t border-slate-100 dark:border-slate-800/80';

                          return (
                            <tr
                              key={`${ord.id}-${it.sku}-${itemIdx}`}
                              className={`${rowBg} ${rowBorderCls} hover:bg-indigo-50/35 dark:hover:bg-indigo-950/20 align-top transition-colors`}
                            >
                              {isFirstItem && (
                                <>
                                  <td
                                    rowSpan={items.length}
                                    className="py-2 px-2 text-center font-mono font-bold text-slate-500 tabular-nums"
                                  >
                                    {idx + 1}
                                  </td>
                                  <td
                                    rowSpan={items.length}
                                    className="py-2 px-2 font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
                                  >
                                    {getDisplayChannelLabel(ord)}
                                  </td>
                                  <td rowSpan={items.length} className="py-2 px-2 whitespace-nowrap">
                                    <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
                                      {typeof ord.daily_seq_no === 'number' ? `#${ord.daily_seq_no}` : '-'}
                                    </div>
                                    <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                                      {ord.batch_id || '-'}
                                    </div>
                                  </td>
                                  <td
                                    rowSpan={items.length}
                                    className="py-2 px-2 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
                                  >
                                    {ord.order_no}
                                  </td>
                                  <td rowSpan={items.length} className="py-2 px-2">
                                    <div className="font-semibold text-slate-700 dark:text-slate-200">
                                      {ord.courier_name || ord.courier_group || '-'}
                                    </div>
                                    <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                                      {ord.tracking_no || '-'}
                                    </div>
                                  </td>
                                  <td rowSpan={items.length} className="py-2 px-2">
                                    <div className="font-medium text-slate-800 dark:text-slate-100">
                                      {ord.recipient_name || ord.buyer_username || '-'}
                                    </div>
                                    {ord.city && (
                                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                        {ord.city}
                                      </div>
                                    )}
                                  </td>
                                </>
                              )}

                              <td className="py-2 px-2 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap border-l border-slate-100 dark:border-slate-800">
                                {it.sku || '-'}
                              </td>
                              <td className="py-2 px-2 text-[11.5px] text-slate-800 dark:text-slate-100 min-w-[170px]">
                                {it.nama_produk || '-'}
                              </td>
                              <td className="py-2 px-2 text-center font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {formatProductDisplaySize(it.size)}
                              </td>
                              <td className="py-2 px-2 text-center font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                                {it.item_type === 'packaging' ? 0 : it.qty}
                              </td>

                              {isFirstItem && (
                                <td
                                  rowSpan={items.length}
                                  className="py-2 px-2 whitespace-nowrap border-l border-slate-100 dark:border-slate-800"
                                >
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeCls}`}
                                  >
                                    {formatWmsStatusLabel(ord.wms_status)}
                                  </span>
                                </td>
                              )}
                            </tr>
                          );
                        });
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Compact Cards (Kolom SKU, Produk & Size, Qty Terpisah — Tanpa Lokasi Picking) */}
              <div className="md:hidden space-y-2">
                {visibleOrders.map((ord, idx) => {
                  const items = getReportableItems(ord);
                  const qtySum = items.reduce(
                    (s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty),
                    0
                  );
                  const badgeCls =
                    STATUS_BADGE_CLS[ord.wms_status] ||
                    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200';
                  return (
                    <div
                      key={ord.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {idx + 1}. {getDisplayChannelLabel(ord)}{' '}
                            {typeof ord.daily_seq_no === 'number' ? `#${ord.daily_seq_no}` : ''}
                          </div>
                          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                            {ord.order_no} {ord.batch_id ? `· ${ord.batch_id}` : ''}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${badgeCls}`}>
                          {formatWmsStatusLabel(ord.wms_status)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        {ord.recipient_name || ord.buyer_username || '-'} · {ord.courier_name || '-'}
                        {ord.tracking_no ? ` (${ord.tracking_no})` : ''}
                      </div>
                      <div className="rounded-lg border border-slate-100 dark:border-slate-800 overflow-hidden">
                        <div className="grid grid-cols-12 gap-1 px-2 py-1 bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <span className="col-span-4">SKU</span>
                          <span className="col-span-5">Produk</span>
                          <span className="col-span-2 text-center">Size</span>
                          <span className="col-span-1 text-right">Qty</span>
                        </div>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {items.map((it, i) => (
                            <div
                              key={`${it.sku}-${i}`}
                              className="grid grid-cols-12 gap-1 px-2 py-1.5 text-[11px] items-start"
                            >
                              <span className="col-span-4 font-mono text-[10.5px] text-slate-600 dark:text-slate-300 break-all">
                                {it.sku || '-'}
                              </span>
                              <span className="col-span-5 text-slate-800 dark:text-slate-100 leading-snug">
                                {it.nama_produk || '-'}
                              </span>
                              <span className="col-span-2 text-center font-mono text-[10.5px] text-slate-600 dark:text-slate-300">
                                {formatProductDisplaySize(it.size)}
                              </span>
                              <span className="col-span-1 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                {it.item_type === 'packaging' ? 0 : it.qty}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="px-2 py-1 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold text-slate-900 dark:text-white">
                          <span>Total Qty</span>
                          <span className="font-mono tabular-nums">{qtySum} pcs</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 sm:px-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Menampilkan <strong className="text-slate-800 dark:text-slate-200">{visibleOrders.length}</strong> dari{' '}
            <strong className="text-slate-800 dark:text-slate-200">{summary.totalOrders}</strong> pesanan diproses
            ({summary.totalProductQty.toLocaleString('id-ID')} pcs)
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={() => handleExport('excel')}
              disabled={loading || summary.totalOrders === 0 || exportingType !== null}
              className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exportingType === 'excel' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
              Unduh Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              disabled={loading || summary.totalOrders === 0 || exportingType !== null}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {exportingType === 'pdf' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              Unduh PDF (.pdf)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
