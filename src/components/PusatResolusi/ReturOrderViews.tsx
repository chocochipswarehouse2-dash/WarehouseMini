import React, { useState, useMemo } from 'react';
import {
  RefreshCcw,
  Plus,
  Search,
  Printer,
  FileText,
  CheckCircle2,
  Clock,
  Edit,
  XCircle,
  Mail,
  ExternalLink,
  Copy,
  Check,
  Package,
  Truck,
  MessageSquare,
  Eye,
  Trash2,
  ArrowUpDown,
  MapPin,
  Store,
  MoreHorizontal,
  Banknote,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ProductItem } from '../../types';
import { StickyTableScrollContainer } from '../PesananSaya/StickyTableScrollContainer';
import { lookupProductBySku } from '../../utils/productLookup';
import { isCorruptedColorCodeSize } from '../../utils/sortUtils';
import {
  ReturBarangOrder,
  ReturOriginalItem,
  ReturReplacementItem,
  computeReturEffectiveStatus,
  getReturHandoverInfo,
  getReturPackingInfo,
  isReturMenungguPickup,
} from '../../services/returBarangService';
import { StockRealtimeItem } from '../../services/supabase';

export type ReturStageTab = 'baru' | 'diproses' | 'menunggu_pickup' | 'selesai' | 'batal' | 'semua';
export type ReturSortBy =
  | 'newest'
  | 'oldest'
  | 'outlet_asc'
  | 'outlet_desc'
  | 'customer_asc'
  | 'customer_desc'
  | 'courier_asc'
  | 'qty_desc'
  | 'alasan_asc'
  | 'unprinted_first';

export interface CachedSkuLocationInfo {
  primaryLokasi: string;
  warehouseTotalQty?: number;
}

export interface ReturOrderViewsProps {
  viewMode: 'table' | 'card';
  filteredOrders: ReturBarangOrder[];
  totalOrdersCount: number;
  selectedReturIds: Set<string>;
  isAllFilteredSelected: boolean;
  isSomeFilteredSelected: boolean;
  onToggleSelectOrder: (noRetur: string) => void;
  onToggleSelectAllFiltered: () => void;
  sortBy: ReturSortBy;
  onChangeSortBy: React.Dispatch<React.SetStateAction<ReturSortBy>>;
  productCatalog: ProductItem[];
  cachedStockRows: StockRealtimeItem[] | null;
  copiedValue: string | null;
  onCopyText: (value: string, label?: string) => void;
  onOpenDetail: (order: ReturBarangOrder) => void;
  onOpenActionSheet: (order: ReturBarangOrder) => void;
  onOpenSjModal: (order: ReturBarangOrder) => void;
  onOpenInvoiceReturnModal: (order: ReturBarangOrder) => void;
  onOpenResiModal: (order: ReturBarangOrder) => void;
  onOpenPaymentModal: (order: ReturBarangOrder) => void;
  onCycleInboundStatus: (order: ReturBarangOrder) => void;
  onPrintLabelA6: (order: ReturBarangOrder) => void;
  onPrintPickingList: (order: ReturBarangOrder) => void;
  onRequestPickingWaGroup: (order: ReturBarangOrder) => void;
  onEditOrder: (order: ReturBarangOrder) => void;
  onOpenCancelModal: (order: ReturBarangOrder) => void;
  onDeleteOrder: (order: ReturBarangOrder) => void;
  onCreateNewOrder: () => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
}

function getStageStripeBorder(order: ReturBarangOrder): string {
  if (order.status === 'batal') return 'border-l-4 border-l-rose-500';
  const eff = computeReturEffectiveStatus(order);
  if (eff === 'dikirim') return 'border-l-4 border-l-emerald-500';
  if (isReturMenungguPickup(order)) return 'border-l-4 border-l-sky-500';
  if (eff === 'diproses') return 'border-l-4 border-l-amber-500';
  return 'border-l-4 border-l-indigo-500';
}

function getBadgeForRetur(order: ReturBarangOrder): { label: string; badgeClass: string } {
  if (order.status === 'batal') {
    return {
      label: 'Dibatalkan',
      badgeClass:
        'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    };
  }
  const eff = computeReturEffectiveStatus(order);
  if (eff === 'dikirim') {
    const handover = getReturHandoverInfo(order);
    const hasResi = Boolean(order.no_resi && order.no_resi.trim());
    return {
      label: handover.isHandedOver && !hasResi ? 'Selesai (Kurir)' : 'Selesai',
      badgeClass:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (isReturMenungguPickup(order)) {
    const pack = getReturPackingInfo(order);
    return {
      label: pack.packingNo ? `Siap Pickup · ${pack.packingNo}` : 'Menunggu Pickup/Drop',
      badgeClass:
        'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    };
  }
  if (eff === 'diproses') {
    return {
      label: 'Diproses',
      badgeClass:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    label: 'Baru',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  };
}

function getInboundBadgeMeta(status?: ReturBarangOrder['status_barang_retur']) {
  if (status === 'diterima_gudang_qc') {
    return {
      label: 'Fisik: Diterima QC',
      shortLabel: 'QC ✓',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (status === 'dikirim_customer') {
    return {
      label: 'Fisik: Dikirim Cust',
      shortLabel: 'Dikirim Cust',
      cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
    };
  }
  return {
    label: 'Fisik: Belum Diterima',
    shortLabel: 'Belum Terima',
    cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}

function isMktFulfillmentItem(it: ReturReplacementItem): boolean {
  const f = (it.fulfillment || '').toLowerCase().trim();
  return !f || f.includes('marketplace') || f.includes('gudang');
}

function getPrimaryBtnClass(variant: 'indigo' | 'emerald' | 'slate') {
  if (variant === 'emerald') {
    return 'bg-emerald-600 hover:bg-emerald-700 text-white';
  }
  if (variant === 'slate') {
    return 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white';
  }
  return 'bg-indigo-600 hover:bg-indigo-700 text-white';
}

function getCategoryLabel(cat?: ReturBarangOrder['kategori_alasan']): string {
  if (cat === 'defect_reject') return 'Defect / Reject';
  if (cat === 'salah_kirim') return 'Salah Kirim';
  if (cat === 'tukar_size_model') return 'Tukar Size / Model';
  return 'Lainnya';
}

function formatShortDate(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ReturOrderViews: React.FC<ReturOrderViewsProps> = ({
  viewMode,
  filteredOrders,
  totalOrdersCount,
  selectedReturIds,
  isAllFilteredSelected,
  isSomeFilteredSelected,
  onToggleSelectOrder,
  onToggleSelectAllFiltered,
  sortBy,
  onChangeSortBy,
  productCatalog,
  cachedStockRows,
  copiedValue,
  onCopyText,
  onOpenDetail,
  onOpenActionSheet,
  onOpenSjModal,
  onOpenInvoiceReturnModal,
  onOpenResiModal,
  onOpenPaymentModal,
  onCycleInboundStatus,
  onPrintLabelA6,
  onPrintPickingList,
  onRequestPickingWaGroup,
  onEditOrder,
  onOpenCancelModal,
  onDeleteOrder,
  onCreateNewOrder,
  onResetFilters,
  hasActiveFilters,
}) => {
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());

  const toggleExpandOrder = (noRetur: string) => {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(noRetur)) next.delete(noRetur);
      else next.add(noRetur);
      return next;
    });
  };

  // Cache-only stock map (ZERO Supabase egress on render)
  const stockMap = useMemo(() => {
    const map = new Map<string, CachedSkuLocationInfo>();
    if (!cachedStockRows || cachedStockRows.length === 0) return map;

    const grouped = new Map<string, StockRealtimeItem[]>();
    for (const r of cachedStockRows) {
      const cleanSku = String(r.sku || '').trim().toUpperCase();
      if (!cleanSku) continue;
      const arr = grouped.get(cleanSku);
      if (arr) arr.push(r);
      else grouped.set(cleanSku, [r]);
    }

    grouped.forEach((rows, sku) => {
      const valid = rows.filter(
        (x) => x.lokasi && x.lokasi !== '-' && x.lokasi !== 'KOSONG' && (x.sisa_stok ?? 0) > 0
      );
      const totalQty = rows.reduce((acc, x) => acc + Math.max(0, Number(x.sisa_stok ?? 0)), 0);
      valid.sort((a, b) => (b.sisa_stok ?? 0) - (a.sisa_stok ?? 0));
      const uniqueLocs = Array.from(new Set(valid.map((v) => v.lokasi)));
      map.set(sku, {
        primaryLokasi: uniqueLocs.length > 0 ? uniqueLocs[0] : '-',
        warehouseTotalQty: totalQty,
      });
    });

    return map;
  }, [cachedStockRows]);

  const resolveItemDisplay = (it: ReturOriginalItem | ReturReplacementItem) => {
    const cleanSku = String(it.sku || '').trim().toUpperCase();
    const lookup = cleanSku
      ? lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size)
      : null;
    const effectiveName = lookup && lookup.found ? lookup.nama_produk : it.nama_produk || '-';
    let effectiveSize = lookup && lookup.found ? lookup.size || '' : it.size || '';
    if (isCorruptedColorCodeSize(cleanSku, effectiveSize)) effectiveSize = '';
    const masterLokasi = lookup && lookup.found ? lookup.masterItem?.lokasi || '' : '';
    return { effectiveName, effectiveSize, cleanSku, masterLokasi };
  };

  const getPrimaryAction = (order: ReturBarangOrder) => {
    const eff = computeReturEffectiveStatus(order);
    if (order.status === 'batal' || eff === 'dikirim') {
      return {
        label: 'Lihat Detail',
        shortLabel: 'Detail',
        variant: 'slate' as const,
        icon: <Eye className="w-3 h-3 shrink-0" />,
        onClick: () => onOpenDetail(order),
      };
    }
    if (eff === 'diterima' && !order.is_label_printed) {
      return {
        label: 'Cetak Label A6',
        shortLabel: 'Label A6',
        variant: 'indigo' as const,
        icon: <Printer className="w-3 h-3 shrink-0" />,
        onClick: () => onPrintLabelA6(order),
      };
    }
    if (!order.no_sj_gudang_retur || !order.no_sj_gudang_retur.trim()) {
      return {
        label: 'Isi SJ Gudang Retur',
        shortLabel: 'Isi SJ Retur',
        variant: 'indigo' as const,
        icon: <FileText className="w-3 h-3 shrink-0" />,
        onClick: () => onOpenSjModal(order),
      };
    }
    return {
      label: 'Input Resi Pengiriman',
      shortLabel: 'Input Resi',
      variant: 'emerald' as const,
      icon: <Truck className="w-3 h-3 shrink-0" />,
      onClick: () => onOpenResiModal(order),
    };
  };

  const renderEmptyState = () => (
    <div className="py-12 px-4 text-center bg-white dark:bg-slate-900">
      <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3 text-slate-400">
        {hasActiveFilters ? <Search className="w-6 h-6" /> : <RefreshCcw className="w-6 h-6" />}
      </div>
      <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
        {totalOrdersCount === 0
          ? 'Belum ada tiket Retur Barang'
          : 'Tidak ada tiket retur yang cocok pada tab / filter ini'}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
        {hasActiveFilters
          ? 'Coba ubah kata kunci pencarian atau reset filter untuk menampilkan semua tiket retur.'
          : 'Klik "+ Input Retur Baru (CS)" untuk mencatat pengajuan retur barang dari customer.'}
      </p>
      <div className="mt-4 flex items-center justify-center gap-2">
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onResetFilters}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Reset Filter
          </button>
        ) : (
          <button
            type="button"
            onClick={onCreateNewOrder}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Input Retur Baru (CS)</span>
          </button>
        )}
      </div>
    </div>
  );

  // =========================================================================
  // VIEW MODE 1: TABEL (Mobile Compact List < 768px | Desktop Fluid Table >= 768px)
  // =========================================================================
  if (viewMode === 'table') {
    if (filteredOrders.length === 0) {
      return renderEmptyState();
    }

    return (
      <div className="w-full">
        {/* MOBILE COMPACT NATIVE LIST (< 768px — Zero horizontal scroll) */}
        <div className="md:hidden divide-y divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-slate-900">
          <div className="px-3 py-2 bg-slate-50/90 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                ref={(el) => {
                  if (el) el.indeterminate = isSomeFilteredSelected;
                }}
                checked={isAllFilteredSelected}
                onChange={onToggleSelectAllFiltered}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <span>Pilih Semua ({filteredOrders.length})</span>
            </label>
            <span className="text-[10.5px] text-slate-400 dark:text-slate-500">
              Ketuk baris untuk detail
            </span>
          </div>

          {filteredOrders.map((order, idx) => {
            const isSelected = selectedReturIds.has(order.no_retur);
            const badge = getBadgeForRetur(order);
            const inbound = getInboundBadgeMeta(order.status_barang_retur);
            const firstRep = (order.produk_pengganti || [])[0];
            const firstRepDisplay = firstRep ? resolveItemDisplay(firstRep) : null;
            const totalRepQty = (order.produk_pengganti || []).reduce(
              (acc, it) => acc + (Number(it.qty) || 0),
              0
            );
            const extraRepCount = Math.max(0, (order.produk_pengganti || []).length - 1);

            return (
              <div
                key={order.no_retur}
                onClick={() => onOpenDetail(order)}
                className={`px-2.5 py-2.5 flex items-start gap-2 transition-colors active:bg-slate-100/80 dark:active:bg-slate-800/70 cursor-pointer ${getStageStripeBorder(
                  order
                )} ${isSelected ? 'bg-indigo-50/50 dark:bg-indigo-950/25' : ''}`}
              >
                <div className="pt-0.5 pr-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelectOrder(order.no_retur)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  {/* Line 1: #Idx + Customer + Status */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="px-1.5 py-0.2 rounded font-mono text-[10px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                        #{idx + 1}
                      </span>
                      <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                        {order.nama_customer || '-'}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 text-[9.5px] font-bold rounded-md border shrink-0 ${badge.badgeClass}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {/* Line 2: #OrderAsal · Outlet · Qty · Ekspedisi */}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap leading-tight">
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      #{order.no_pesanan_asal}
                    </span>
                    <span>·</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300 truncate max-w-[100px]">
                      {order.outlet_order}
                    </span>
                    <span>·</span>
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                      {totalRepQty} pcs
                    </span>
                    {order.opsi_pengiriman && (
                      <>
                        <span>·</span>
                        <span className="truncate max-w-[95px]">{order.opsi_pengiriman}</span>
                      </>
                    )}
                  </div>

                  {/* Line 3: Replacement Item + Status Chips */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                      {firstRepDisplay ? firstRepDisplay.effectiveName : '-'}
                      {extraRepCount > 0 ? ` +${extraRepCount} item` : ''}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${inbound.cls}`}>
                        {inbound.shortLabel}
                      </span>
                      {order.no_resi ? (
                        <span className="text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded">
                          Resi ✓
                        </span>
                      ) : order.no_sj_gudang_retur ? (
                        <span className="text-[9.5px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          SJ ✓
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Right 40x40 Touch Action Trigger */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenActionSheet(order);
                  }}
                  className="w-10 h-10 -mr-1 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 shrink-0 cursor-pointer"
                  aria-label={`Menu aksi tiket ${order.no_retur}`}
                >
                  <MoreHorizontal className="w-5 h-5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* DESKTOP MARKETPLACE-THEMED FLUID TABLE (>= 768px — 100% Proportional Columns) */}
        <StickyTableScrollContainer className="hidden md:block" bottomReserve={24}>
          <table className="w-full min-w-[980px] lg:table-fixed text-left border-collapse [&_th]:overflow-hidden [&_td]:overflow-hidden">
            <thead className="bg-slate-100 dark:bg-slate-800 [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800 [&_th]:shadow-[inset_0_-2px_0_0_rgba(203,213,225,1)] dark:[&_th]:shadow-[inset_0_-2px_0_0_rgba(71,85,105,1)]">
              <tr className="border-b-2 border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-[10px] font-extrabold uppercase tracking-wider leading-tight text-slate-600 dark:text-slate-300">
                <th className="wms-sticky-corner py-2.5 px-2 w-[5%] bg-slate-100 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-600">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      ref={(el) => {
                        if (el) el.indeterminate = isSomeFilteredSelected;
                      }}
                      checked={isAllFilteredSelected}
                      onChange={onToggleSelectAllFiltered}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                      title={isAllFilteredSelected ? 'Batalkan semua pilihan' : 'Pilih semua'}
                    />
                    <span>No</span>
                  </div>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) =>
                      prev === 'newest'
                        ? 'oldest'
                        : prev === 'oldest'
                        ? 'outlet_asc'
                        : prev === 'outlet_asc'
                        ? 'outlet_desc'
                        : 'newest'
                    )
                  }
                  className="py-2.5 px-2 w-[11.5%] border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none"
                  title="Klik untuk urutkan berdasarkan Waktu atau Outlet"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>No. Retur &amp; Outlet</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) => (prev === 'courier_asc' ? 'newest' : 'courier_asc'))
                  }
                  className="py-2.5 px-2 w-[8.5%] border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none"
                  title="Klik untuk urutkan berdasarkan Ekspedisi"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Kirim &amp; Biaya</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th className="py-2.5 px-2 w-[6%] border-r border-slate-200 dark:border-slate-700">
                  Waktu
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) =>
                      prev === 'unprinted_first' ? 'newest' : 'unprinted_first'
                    )
                  }
                  className="py-2.5 px-2 w-[13%] border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none"
                  title="Klik untuk memprioritaskan tiket belum cetak"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Status &amp; Dokumen</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) =>
                      prev === 'customer_asc' ? 'customer_desc' : 'customer_asc'
                    )
                  }
                  className="py-2.5 px-2 w-[9.5%] border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none"
                  title="Klik untuk urutkan Nama Customer"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Customer &amp; HP</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) => (prev === 'alasan_asc' ? 'newest' : 'alasan_asc'))
                  }
                  className="py-2.5 px-2 w-[10%] border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none"
                  title="Klik untuk urutkan berdasarkan Alasan Retur"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Diretur Cust</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th className="py-2.5 px-2 w-[7%] border-r border-slate-200 dark:border-slate-700">
                  SKU
                </th>
                <th className="py-2.5 px-2 w-[10%] border-r border-slate-200 dark:border-slate-700">
                  Produk Pengganti
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) => (prev === 'qty_desc' ? 'newest' : 'qty_desc'))
                  }
                  className="py-2.5 px-1.5 w-[3.5%] text-center border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none"
                >
                  Qty
                </th>
                <th className="py-2.5 px-2 w-[8%] border-r border-slate-200 dark:border-slate-700">
                  Sumber &amp; Rak
                </th>
                <th className="py-2.5 pl-2 pr-3 w-[8%] text-right">Aksi</th>
              </tr>
            </thead>

            <tbody className="text-xs">
              {filteredOrders.map((order, orderIdx) => {
                const isSelected = selectedReturIds.has(order.no_retur);
                const badge = getBadgeForRetur(order);
                const inbound = getInboundBadgeMeta(order.status_barang_retur);
                const primaryAction = getPrimaryAction(order);
                const repItems = Array.isArray(order.produk_pengganti)
                  ? order.produk_pengganti
                  : [];
                const isExpanded = expandedOrderIds.has(order.no_retur);
                const visibleRepItems = (isExpanded ? repItems : repItems.slice(0, 3)).map(
                  (it, idx) => ({ it, idx })
                );
                const hiddenRepCount = Math.max(0, repItems.length - visibleRepItems.length);
                const rowsToRender =
                  visibleRepItems.length > 0
                    ? visibleRepItems
                    : [
                        {
                          it: {
                            id: 'empty',
                            sku: '-',
                            nama_produk: '-',
                            size: '-',
                            qty: 1,
                            fulfillment: 'Marketplace',
                          } as ReturReplacementItem,
                          idx: 0,
                        },
                      ];
                const rowSpanCount = Math.max(1, rowsToRender.length);

                const mktCount = repItems.filter(isMktFulfillmentItem).length;
                const storeCount = repItems.length - mktCount;

                const isEven = orderIdx % 2 === 1;
                const orderStripeBg = isSelected
                  ? 'bg-indigo-50/50 dark:bg-indigo-950/30'
                  : order.status === 'batal'
                  ? 'bg-rose-50/20 dark:bg-rose-950/10 opacity-70'
                  : isEven
                  ? 'bg-slate-50/70 dark:bg-slate-800/25'
                  : 'bg-white dark:bg-slate-900';
                const stickyNoBg = isSelected
                  ? 'bg-indigo-50 dark:bg-indigo-950'
                  : isEven
                  ? 'bg-slate-50 dark:bg-slate-800'
                  : 'bg-white dark:bg-slate-900';

                return rowsToRender.map(({ it, idx }, rowIdx) => {
                  const isFirstRow = rowIdx === 0;
                  const isLastRow = rowIdx === rowSpanCount - 1;
                  const repDisp = resolveItemDisplay(it);
                  const isStoreItem = !isMktFulfillmentItem(it);
                  const cachedAvail = !isStoreItem && repDisp.cleanSku ? stockMap.get(repDisp.cleanSku) : undefined;
                  const lokasiLabel =
                    cachedAvail?.primaryLokasi && cachedAvail.primaryLokasi !== '-'
                      ? cachedAvail.primaryLokasi
                      : it.lokasi && it.lokasi !== '-'
                      ? it.lokasi
                      : repDisp.masterLokasi || '-';
                  const whQty = cachedAvail?.warehouseTotalQty;

                  const rowBorderClass = isFirstRow
                    ? 'border-t-2 border-t-slate-300 dark:border-t-slate-700'
                    : 'border-t border-t-slate-100 dark:border-t-slate-800/80';

                  return (
                    <tr
                      key={`${order.no_retur}-rep-${idx}`}
                      className={`align-top transition-colors hover:bg-indigo-50/30 dark:hover:bg-slate-800/50 ${rowBorderClass} ${orderStripeBg}`}
                    >
                      {isFirstRow && (
                        <>
                          {/* 1. No (Sticky Left) */}
                          <td
                            rowSpan={rowSpanCount}
                            className={`py-2.5 px-2 sticky left-0 z-10 border-r border-slate-200/80 dark:border-slate-800 ${getStageStripeBorder(
                              order
                            )} ${stickyNoBg}`}
                          >
                            <div className="flex flex-col items-start gap-1">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => onToggleSelectOrder(order.no_retur)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                              <span className="px-1.5 py-0.5 rounded font-mono text-[11px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700">
                                #{orderIdx + 1}
                              </span>
                              <span className="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-mono text-[9.5px] font-semibold">
                                {formatShortDate(order.created_at)}
                              </span>
                            </div>
                          </td>

                          {/* 2. No. Retur & Outlet */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenDetail(order)}
                                className="font-mono font-bold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 text-left break-all cursor-pointer block"
                                title="Ketuk untuk detail lengkap & riwayat"
                              >
                                #{order.no_pesanan_asal}
                              </button>
                              <div
                                className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400 truncate"
                                title={order.no_retur}
                              >
                                {order.no_retur}
                              </div>
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold truncate max-w-full">
                                  {order.outlet_order}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                CS:{' '}
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  {order.submitted_by}
                                </span>
                              </div>
                              <div className="min-w-0 max-w-full">
                                {mktCount > 0 && storeCount > 0 ? (
                                  <span className="inline-flex max-w-full items-center px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 truncate">
                                    Split: {mktCount} WH + {storeCount} Store
                                  </span>
                                ) : storeCount > 0 ? (
                                  <span className="inline-flex max-w-full items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800 truncate">
                                    <Store className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">Store ({storeCount})</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex max-w-full items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800 truncate">
                                    <Package className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">Gudang/MKT ({mktCount || repItems.length})</span>
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => onCycleInboundStatus(order)}
                                className={`inline-flex max-w-full items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold border cursor-pointer transition-colors hover:opacity-85 ${inbound.cls}`}
                                title="Klik untuk ubah status penerimaan fisik barang retur dari customer"
                              >
                                <span className="truncate">{inbound.label}</span>
                              </button>
                            </div>
                          </td>

                          {/* 3. Pengiriman & Biaya */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 leading-tight break-words">
                                {order.opsi_pengiriman || '-'}
                              </div>
                              <div className="pt-1 border-t border-slate-100 dark:border-slate-800/80 space-y-0.5 text-[10px]">
                                {order.penanggung_biaya === 'toko_free' ? (
                                  <span className="inline-block px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold">
                                    Free Toko
                                  </span>
                                ) : (
                                  <>
                                    <div className="truncate">
                                      <span className="text-slate-400">Selisih:</span>{' '}
                                      <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                                        {order.selisih_harga != null
                                          ? `Rp${Number(order.selisih_harga).toLocaleString('id-ID')}`
                                          : '-'}
                                      </span>
                                    </div>
                                    <div className="truncate">
                                      <span className="text-slate-400">Ongkir:</span>{' '}
                                      <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                                        {order.ongkir_dibayar != null
                                          ? `Rp${Number(order.ongkir_dibayar).toLocaleString('id-ID')}`
                                          : '-'}
                                      </span>
                                    </div>
                                  </>
                                )}
                                {order.bukti_pembayaran_urls && order.bukti_pembayaran_urls.length > 0 && (
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {order.bukti_pembayaran_urls.slice(0, 2).map((u, bIdx) => (
                                      <a
                                        key={bIdx}
                                        href={u}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-0.5 text-[9.5px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                                      >
                                        <ExternalLink className="w-2.5 h-2.5" />
                                        <span>Bukti#{bIdx + 1}</span>
                                      </a>
                                    ))}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onOpenPaymentModal(order)}
                                  className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer block pt-0.5"
                                >
                                  + Biaya/Bukti
                                </button>
                              </div>
                            </div>
                          </td>

                          {/* 4. Waktu */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 font-mono text-[10px] text-slate-600 dark:text-slate-300 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1">
                              <div className="leading-snug">{formatDateTime(order.created_at)}</div>
                              {order.tgl_terima_gudang && (
                                <div className="px-1 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[9px] font-sans font-bold">
                                  QC: {formatShortDate(order.tgl_terima_gudang)}
                                </div>
                              )}
                              {order.tanggal_kirim_resi && (
                                <div className="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] font-sans font-semibold">
                                  Kirim: {formatShortDate(order.tanggal_kirim_resi)}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 5. Status & Dokumen (Resi Pengganti, SJ Retur, Invoice Return, Print Marks) */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1.5 min-w-0">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold border ${badge.badgeClass}`}
                              >
                                {badge.label}
                              </span>

                              {/* Resi Pengiriman Pengganti */}
                              <div className="text-[10.5px]">
                                {order.no_resi ? (
                                  <div className="flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                    <span className="truncate" title={order.no_resi}>
                                      {order.no_resi}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onCopyText(order.no_resi, 'No. Resi')}
                                      className="text-slate-400 hover:text-emerald-600 p-0.5 cursor-pointer shrink-0"
                                      title="Salin Resi"
                                    >
                                      {copiedValue === order.no_resi ? (
                                        <Check className="w-3 h-3 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onOpenResiModal(order)}
                                      className="text-[9.5px] font-sans font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer shrink-0"
                                    >
                                      Ubah
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-slate-400 text-[10px]">Belum ada resi</span>
                                    <button
                                      type="button"
                                      onClick={() => onOpenResiModal(order)}
                                      className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer shrink-0"
                                    >
                                      + Resi
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* SJ Gudang Retur & Invoice Return */}
                              <div className="pt-1 border-t border-slate-100 dark:border-slate-800/80 space-y-1 text-[10px]">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[9px] uppercase font-semibold text-slate-400">
                                    SJ Retur
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onOpenSjModal(order)}
                                    className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                  >
                                    {order.no_sj_gudang_retur ? 'Edit' : '+ Isi'}
                                  </button>
                                </div>
                                {order.no_sj_gudang_retur ? (
                                  <div className="flex items-center gap-1 font-mono font-bold text-slate-700 dark:text-slate-200">
                                    <span className="truncate" title={order.no_sj_gudang_retur}>
                                      {order.no_sj_gudang_retur}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onCopyText(order.no_sj_gudang_retur, 'SJ Retur')}
                                      className="text-slate-400 hover:text-indigo-600 p-0.5 cursor-pointer shrink-0"
                                    >
                                      {copiedValue === order.no_sj_gudang_retur ? (
                                        <Check className="w-2.5 h-2.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-2.5 h-2.5" />
                                      )}
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold block">
                                    Belum diisi
                                  </span>
                                )}

                                <div className="flex items-center justify-between gap-1 pt-0.5">
                                  <span className="text-[9px] uppercase font-semibold text-slate-400">
                                    Inv. Return
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onOpenInvoiceReturnModal(order)}
                                    className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                  >
                                    {order.no_invoice_return ? 'Edit' : '+ Isi'}
                                  </button>
                                </div>
                                {order.no_invoice_return ? (
                                  <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 truncate" title={order.no_invoice_return}>
                                    {order.no_invoice_return}
                                  </div>
                                ) : (
                                  <span className="text-slate-400 block">Menunggu selesai</span>
                                )}
                              </div>

                              {/* Compact Print Marks */}
                              <div className="flex items-center gap-1.5 text-[9.5px] font-semibold text-slate-400 pt-0.5">
                                <span
                                  className={
                                    order.is_picking_printed
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : ''
                                  }
                                >
                                  Pick {order.is_picking_printed ? '✓' : '–'}
                                </span>
                                <span>·</span>
                                <span
                                  className={
                                    order.is_label_printed
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : ''
                                  }
                                >
                                  Label {order.is_label_printed ? '✓' : '–'}
                                </span>
                                {order.is_wa_picking_sent && (
                                  <>
                                    <span>·</span>
                                    <span className="text-indigo-600 dark:text-indigo-400">WA ✓</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 6. Customer & No HP */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="font-semibold text-slate-800 dark:text-slate-100 leading-snug break-words">
                                {order.nama_customer || '-'}
                              </div>
                              <div className="font-mono text-[10.5px] text-slate-600 dark:text-slate-300 tabular-nums truncate">
                                {order.no_hp || '-'}
                              </div>
                              <div
                                className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-tight"
                                title={order.alamat_lengkap}
                              >
                                {order.alamat_lengkap || '-'}
                              </div>
                            </div>
                          </td>

                          {/* 7. Produk Diretur Customer & Alasan */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1.5 min-w-0">
                              {(order.produk_pesanan || []).map((orig, oIdx) => {
                                const origDisp = resolveItemDisplay(orig);
                                return (
                                  <div
                                    key={orig.id || oIdx}
                                    className="p-1.5 rounded-lg bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/40 text-[10.5px] leading-tight space-y-0.5"
                                  >
                                    <div className="font-mono font-bold text-rose-700 dark:text-rose-300 break-all">
                                      {origDisp.cleanSku || '-'}
                                    </div>
                                    <div className="text-slate-700 dark:text-slate-200 font-medium break-words">
                                      {origDisp.effectiveName}
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                                      {origDisp.effectiveSize ? `${origDisp.effectiveSize} · ` : ''}
                                      ×{orig.qty || 1}
                                    </div>
                                  </div>
                                );
                              })}
                              <div
                                className="text-[10px] text-slate-500 dark:text-slate-400 italic line-clamp-2 leading-tight"
                                title={`[${getCategoryLabel(order.kategori_alasan)}] ${order.alasan_retur}`}
                              >
                                &ldquo;{order.alasan_retur || '-'}&rdquo;
                              </div>
                            </div>
                          </td>
                        </>
                      )}

                      {/* 8. SKU Pengganti (Per Item Row) */}
                      <td className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800 font-mono text-[10.5px] font-bold text-slate-700 dark:text-slate-200 break-all">
                        {repDisp.cleanSku || '-'}
                      </td>

                      {/* 9. Nama Produk Pengganti (Per Item Row via lookupProductBySku) */}
                      <td className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800">
                        <div className="space-y-1 min-w-0">
                          <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100 leading-snug break-words">
                            {repDisp.effectiveName}
                            {repDisp.effectiveSize &&
                            repDisp.effectiveSize !== 'ALL' &&
                            repDisp.effectiveSize !== '-'
                              ? ` · ${repDisp.effectiveSize}`
                              : ''}
                          </div>
                          {isLastRow && hiddenRepCount > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleExpandOrder(order.no_retur)}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                              <ChevronDown className="w-3 h-3" />
                              <span>+{hiddenRepCount} item lainnya</span>
                            </button>
                          )}
                          {isLastRow && isExpanded && repItems.length > 3 && (
                            <button
                              type="button"
                              onClick={() => toggleExpandOrder(order.no_retur)}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-500 hover:underline cursor-pointer"
                            >
                              <ChevronUp className="w-3 h-3" />
                              <span>Ringkas item</span>
                            </button>
                          )}
                        </div>
                      </td>

                      {/* 10. Qty Pengganti */}
                      <td className="py-2.5 px-1.5 border-r border-slate-200/80 dark:border-slate-800 text-center font-mono font-extrabold text-slate-800 dark:text-slate-100 tabular-nums">
                        {it.qty || 1}
                      </td>

                      {/* 11. Sumber & Rak Pengganti (Zero-Egress Cached Stock) */}
                      <td className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800">
                        <div className="space-y-1 min-w-0 max-w-full">
                          {isStoreItem ? (
                            <span className="inline-flex max-w-full min-w-0 items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-bold border bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800">
                              <Store className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{it.fulfillment}</span>
                            </span>
                          ) : (
                            <>
                              <span className="inline-flex max-w-full min-w-0 items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-bold border bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800">
                                <Package className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">GUDANG/MKT</span>
                              </span>
                              <div className="min-w-0 max-w-full">
                                <span
                                  title={
                                    !lokasiLabel || lokasiLabel === '-'
                                      ? 'Klik Picking List untuk cek rak live'
                                      : `Rak ${lokasiLabel}${typeof whQty === 'number' ? ` (Stok ${whQty})` : ''}`
                                  }
                                  className={`inline-flex max-w-full min-w-0 items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold border ${
                                    whQty === 0
                                      ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                                      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <MapPin className="w-2.5 h-2.5 shrink-0" />
                                  <span className="truncate">
                                    {!lokasiLabel || lokasiLabel === '-'
                                      ? 'Cek Picking'
                                      : `Rak ${lokasiLabel}`}
                                    {typeof whQty === 'number' ? ` [${whQty}]` : ''}
                                  </span>
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </td>

                      {/* 12. Aksi (Merged per Order: 1 Primary CTA + More Action Sheet) */}
                      {isFirstRow && (
                        <td rowSpan={rowSpanCount} className="py-2.5 px-2 text-right overflow-hidden">
                          <div className="flex flex-col items-end gap-1 w-full max-w-full min-w-0">
                            <button
                              type="button"
                              onClick={primaryAction.onClick}
                              title={primaryAction.label}
                              className={`w-full max-w-full min-w-0 py-1.5 px-1.5 rounded-lg text-[10.5px] leading-tight font-bold text-center inline-flex items-center justify-center gap-1 overflow-hidden transition-colors cursor-pointer ${getPrimaryBtnClass(
                                primaryAction.variant
                              )}`}
                            >
                              {primaryAction.icon}
                              <span className="truncate min-w-0">{primaryAction.shortLabel}</span>
                            </button>

                            <div className="flex items-center justify-end gap-1 w-full max-w-full min-w-0">
                              <button
                                type="button"
                                onClick={() => onPrintPickingList(order)}
                                className="flex-1 min-w-0 h-7 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold inline-flex items-center justify-center gap-0.5 overflow-hidden transition-colors cursor-pointer"
                                title="Cetak Picking List Produk Pengganti"
                              >
                                <FileText className="w-3 h-3 shrink-0" />
                                <span className="truncate">Pick</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => onOpenActionSheet(order)}
                                className="w-7 h-7 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                                title="Semua aksi (WA Picking, SJ, Invoice, Biaya, Detail, Edit, Batal, Hapus)"
                                aria-label={`Menu aksi tiket ${order.no_retur}`}
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                });
              })}
            </tbody>
          </table>
        </StickyTableScrollContainer>
      </div>
    );
  }

  // =========================================================================
  // VIEW MODE 2: KARTU (Single-Elevation Card Grid Matching Pesanan Saya)
  // =========================================================================
  if (filteredOrders.length === 0) {
    return renderEmptyState();
  }

  return (
    <div className="p-1.5 sm:p-4 bg-slate-50/70 dark:bg-slate-950/30">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-4">
        {filteredOrders.map((order, idx) => {
          const isSelected = selectedReturIds.has(order.no_retur);
          const badge = getBadgeForRetur(order);
          const inbound = getInboundBadgeMeta(order.status_barang_retur);
          const primaryAction = getPrimaryAction(order);
          const totalRepQty = (order.produk_pengganti || []).reduce(
            (acc, it) => acc + (Number(it.qty) || 0),
            0
          );

          return (
            <div
              key={order.no_retur}
              className={`bg-white dark:bg-slate-900 rounded-2xl border transition-colors flex flex-col overflow-hidden ${getStageStripeBorder(
                order
              )} ${
                isSelected
                  ? 'border-indigo-400 dark:border-indigo-600 ring-1 ring-indigo-500/20'
                  : 'border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {/* 1. Card Header */}
              <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <label className="p-1.5 -m-1.5 flex items-center justify-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelectOrder(order.no_retur)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </label>
                  <span className="px-1.5 py-0.5 rounded font-mono text-xs font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenDetail(order)}
                      className="font-mono text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer block truncate"
                    >
                      #{order.no_pesanan_asal}
                    </button>
                    <div className="flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500 font-mono truncate">
                      <span>{order.no_retur}</span>
                      <span>·</span>
                      <span>{formatShortDate(order.created_at)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[9.5px] font-bold">
                    {order.outlet_order}
                  </span>
                  <span className={`px-2 py-0.5 text-[10px] font-bold rounded-md border ${badge.badgeClass}`}>
                    {badge.label}
                  </span>
                </div>
              </div>

              {/* 2. Customer, Courier & Inbound Status */}
              <div
                onClick={() => onOpenDetail(order)}
                className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                      {order.nama_customer || '-'}
                    </h3>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {order.no_hp || '-'}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 max-w-[130px] truncate">
                      {order.opsi_pengiriman || '-'}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCycleInboundStatus(order);
                      }}
                      className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border cursor-pointer ${inbound.cls}`}
                      title="Ketuk untuk ubah status barang retur customer"
                    >
                      {inbound.label}
                    </button>
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    CS: <strong className="text-slate-700 dark:text-slate-300">{order.submitted_by}</strong>
                  </span>
                  <span className="truncate italic max-w-[180px]" title={order.alasan_retur}>
                    &ldquo;{order.alasan_retur || '-'}&rdquo;
                  </span>
                </div>
              </div>

              {/* 3. Items (Diretur vs Pengganti) */}
              <div className="px-3.5 py-2.5 flex-1 space-y-2">
                <div className="p-2 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/40 space-y-0.5">
                  <div className="text-[9.5px] font-extrabold uppercase text-rose-700 dark:text-rose-300">
                    Barang Diretur Customer
                  </div>
                  {(order.produk_pesanan || []).map((orig, oIdx) => {
                    const disp = resolveItemDisplay(orig);
                    return (
                      <div key={orig.id || oIdx} className="text-[11px] text-slate-800 dark:text-slate-200 leading-snug">
                        <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                          {disp.cleanSku || '-'}
                        </span>{' '}
                        — {disp.effectiveName}
                        <span className="font-bold">
                          {disp.effectiveSize ? ` · ${disp.effectiveSize}` : ''} ×{orig.qty || 1}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  <div className="text-[9.5px] font-extrabold uppercase text-slate-400 pb-1">
                    Produk Pengganti ({totalRepQty} pcs)
                  </div>
                  {(order.produk_pengganti || []).map((rep, rIdx) => {
                    const disp = resolveItemDisplay(rep);
                    const isStore = !isMktFulfillmentItem(rep);
                    const avail = !isStore && disp.cleanSku ? stockMap.get(disp.cleanSku) : undefined;
                    const lok =
                      avail?.primaryLokasi && avail.primaryLokasi !== '-'
                        ? avail.primaryLokasi
                        : rep.lokasi && rep.lokasi !== '-'
                        ? rep.lokasi
                        : disp.masterLokasi || '-';
                    return (
                      <div key={rep.id || rIdx} className="py-1.5 space-y-0.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                            {disp.effectiveName}
                            {disp.effectiveSize && disp.effectiveSize !== 'ALL' && disp.effectiveSize !== '-'
                              ? ` · ${disp.effectiveSize}`
                              : ''}
                          </span>
                          <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0 tabular-nums">
                            ×{rep.qty || 1}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                          <span className="font-mono text-indigo-600 dark:text-indigo-400">
                            {disp.cleanSku || '-'}
                          </span>
                          {isStore ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded font-bold border bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800">
                              <Store className="w-2.5 h-2.5 shrink-0" />
                              <span>{rep.fulfillment}</span>
                            </span>
                          ) : (
                            <>
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded font-bold border bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800">
                                <Package className="w-2.5 h-2.5 shrink-0" />
                                <span>GUDANG/MKT</span>
                              </span>
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded font-mono font-bold border bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
                                <MapPin className="w-2.5 h-2.5 shrink-0" />
                                <span>
                                  {!lok || lok === '-' ? 'Cek Picking' : `Rak ${lok}`}
                                  {typeof avail?.warehouseTotalQty === 'number'
                                    ? ` [${avail.warehouseTotalQty}]`
                                    : ''}
                                </span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 4. Compact 2-Column Document & Biaya Strip */}
              <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px]">
                <div className="px-3 py-2 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9.5px] uppercase tracking-wide font-semibold text-slate-400">
                      SJ &amp; Inv Return
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenSjModal(order)}
                      className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      {order.no_sj_gudang_retur ? 'Edit' : '+ SJ'}
                    </button>
                  </div>
                  {order.no_sj_gudang_retur ? (
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200 truncate block">
                      {order.no_sj_gudang_retur}
                    </span>
                  ) : (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold block">
                      Butuh SJ Retur
                    </span>
                  )}
                  <div className="flex items-center justify-between gap-1 mt-0.5 text-[10px]">
                    <span className="font-mono text-slate-500 truncate">
                      {order.no_invoice_return || 'Inv: -'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenInvoiceReturnModal(order)}
                      className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer shrink-0"
                    >
                      {order.no_invoice_return ? 'Ubah' : '+ Inv'}
                    </button>
                  </div>
                </div>

                <div className="px-3 py-2 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9.5px] uppercase tracking-wide font-semibold text-slate-400">
                      Resi &amp; Biaya
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenResiModal(order)}
                      className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      {order.no_resi ? 'Ubah' : '+ Resi'}
                    </button>
                  </div>
                  {order.no_resi ? (
                    <button
                      type="button"
                      onClick={() => onCopyText(order.no_resi, 'No. Resi')}
                      className="flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400 max-w-full cursor-pointer"
                    >
                      <span className="truncate">{order.no_resi}</span>
                      {copiedValue === order.no_resi ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </button>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500 block">Menunggu Resi</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenPaymentModal(order)}
                    className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 cursor-pointer truncate block mt-0.5"
                  >
                    {order.penanggung_biaya === 'toko_free'
                      ? 'Biaya: Free Toko'
                      : `Biaya: Rp${Number((order.selisih_harga || 0) + (order.ongkir_dibayar || 0)).toLocaleString('id-ID')}`}
                  </button>
                </div>
              </div>

              {/* 5. Native App Card Footer */}
              <div className="px-3 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2">
                <button
                  type="button"
                  onClick={primaryAction.onClick}
                  className={`flex-1 h-10 sm:h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${getPrimaryBtnClass(
                    primaryAction.variant
                  )}`}
                >
                  {primaryAction.icon}
                  <span className="truncate">{primaryAction.label}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPrintPickingList(order)}
                  className="h-10 sm:h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                  title="Cetak Picking List Produk Pengganti"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Pick</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenActionSheet(order)}
                  className="h-10 sm:h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  aria-label={`Menu aksi tiket ${order.no_retur}`}
                >
                  <MoreHorizontal className="w-4 h-4" />
                  <span>Aksi</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// =========================================================================
// CLEAN ROW ACTION SHEET MODAL (FOR DESKTOP & MOBILE `⋯` MENU)
// =========================================================================
export interface ReturActionSheetModalProps {
  order: ReturBarangOrder | null;
  onClose: () => void;
  onPrintLabelA6: (order: ReturBarangOrder) => void;
  onPrintPickingList: (order: ReturBarangOrder) => void;
  onRequestPickingWaGroup: (order: ReturBarangOrder) => void;
  onOpenSjModal: (order: ReturBarangOrder) => void;
  onOpenInvoiceReturnModal: (order: ReturBarangOrder) => void;
  onOpenResiModal: (order: ReturBarangOrder) => void;
  onOpenPaymentModal: (order: ReturBarangOrder) => void;
  onOpenDetail: (order: ReturBarangOrder) => void;
  onEditOrder: (order: ReturBarangOrder) => void;
  onOpenCancelModal: (order: ReturBarangOrder) => void;
  onDeleteOrder: (order: ReturBarangOrder) => void;
}

export const ReturActionSheetModal: React.FC<ReturActionSheetModalProps> = ({
  order,
  onClose,
  onPrintLabelA6,
  onPrintPickingList,
  onRequestPickingWaGroup,
  onOpenSjModal,
  onOpenInvoiceReturnModal,
  onOpenResiModal,
  onOpenPaymentModal,
  onOpenDetail,
  onEditOrder,
  onOpenCancelModal,
  onDeleteOrder,
}) => {
  if (!order) return null;
  const hasMkt = (order.produk_pengganti || []).some(isMktFulfillmentItem);

  const actionItems: Array<{
    label: string;
    desc?: string;
    icon: React.ReactNode;
    onClick: () => void;
    tone?: 'default' | 'danger';
    hidden?: boolean;
  }> = [
    {
      label: 'Cetak Label A6 Pengiriman',
      desc: 'Label paket 100×150mm (Produk Pengganti)',
      icon: <Printer className="w-4 h-4 text-indigo-600" />,
      onClick: () => {
        onClose();
        onPrintLabelA6(order);
      },
    },
    {
      label: 'Cetak Picking List (A4)',
      desc: 'Daftar barang pengganti + QR #OUT Tugas Picking',
      icon: <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      onClick: () => {
        onClose();
        onPrintPickingList(order);
      },
    },
    {
      label: 'Kirim WA Grup Picking',
      desc: 'Kirim request picking produk pengganti ke Fonnte',
      icon: <MessageSquare className="w-4 h-4 text-emerald-600" />,
      hidden: !hasMkt,
      onClick: () => {
        onClose();
        onRequestPickingWaGroup(order);
      },
    },
    {
      label: order.no_sj_gudang_retur ? 'Edit SJ DealPOS (to Gudang Retur)' : 'Isi SJ DealPOS (to Gudang Retur)',
      icon: <FileText className="w-4 h-4 text-slate-500" />,
      onClick: () => {
        onClose();
        onOpenSjModal(order);
      },
    },
    {
      label: order.no_invoice_return ? 'Edit Invoice Return DealPOS' : 'Isi Invoice Return DealPOS',
      icon: <CheckCircle2 className="w-4 h-4 text-slate-500" />,
      onClick: () => {
        onClose();
        onOpenInvoiceReturnModal(order);
      },
    },
    {
      label: order.no_resi ? 'Ubah No. Resi Pengiriman' : 'Input No. Resi (Tandai Selesai)',
      icon: <Truck className="w-4 h-4 text-emerald-600" />,
      onClick: () => {
        onClose();
        onOpenResiModal(order);
      },
    },
    {
      label: 'Update Selisih Harga, Ongkir & Bukti Bayar',
      icon: <Banknote className="w-4 h-4 text-amber-600" />,
      onClick: () => {
        onClose();
        onOpenPaymentModal(order);
      },
    },
    {
      label: 'Lihat Detail, Riwayat & Kirim Ulang Email',
      icon: <Mail className="w-4 h-4 text-indigo-600" />,
      onClick: () => {
        onClose();
        onOpenDetail(order);
      },
    },
    {
      label: 'Edit Data Tiket Retur',
      icon: <Edit className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      onClick: () => {
        onClose();
        onEditOrder(order);
      },
    },
    {
      label: 'Batalkan Tiket Retur',
      icon: <XCircle className="w-4 h-4 text-amber-600" />,
      hidden: order.status === 'batal',
      onClick: () => {
        onClose();
        onOpenCancelModal(order);
      },
    },
    {
      label: 'Hapus Tiket Retur',
      icon: <Trash2 className="w-4 h-4 text-rose-600" />,
      tone: 'danger',
      onClick: () => {
        onClose();
        onDeleteOrder(order);
      },
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
              Aksi Tiket #{order.no_pesanan_asal}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {order.nama_customer} · <span className="font-mono">{order.no_retur}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            Tutup
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {actionItems
            .filter((item) => !item.hidden)
            .map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={item.onClick}
                className={`w-full px-3 py-2.5 rounded-xl text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  item.tone === 'danger'
                    ? 'hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                }`}
              >
                <div className="shrink-0">{item.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold leading-snug">{item.label}</div>
                  {item.desc && (
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                      {item.desc}
                    </div>
                  )}
                </div>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
};
