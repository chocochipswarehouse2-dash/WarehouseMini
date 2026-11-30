import React, { useState } from 'react';
import {
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  FileText,
  MapPin,
  MoreHorizontal,
  Package,
  Printer,
  Truck,
} from 'lucide-react';
import { ProductItem } from '../../types';
import {
  IGLiveOrder,
  IGLiveOrderStatus,
  IGLiveCourierGroup,
  IGLIVE_COURIER_GROUP_LABELS,
  IGLivePickingProgressResult,
  SkuAvailabilityInfo,
  classifyIgLiveCourierGroup,
} from '../../services/igLiveService';
import { lookupProductBySku } from '../../utils/productLookup';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';

const COURIER_BADGE_CLASSES: Record<IGLiveCourierGroup, string> = {
  INSTAN:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  SAMEDAY:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  JNE: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  LAINNYA:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const COURIER_LEFT_BORDER_CLASSES: Record<IGLiveCourierGroup, string> = {
  INSTAN: 'border-l-4 border-l-rose-500',
  SAMEDAY: 'border-l-4 border-l-amber-500',
  JNE: 'border-l-4 border-l-sky-500',
  LAINNYA: 'border-l-4 border-l-slate-400',
};

function formatShortSeqDate(ymd?: string): string {
  if (!ymd || ymd.length < 10) return '';
  const parts = ymd.slice(0, 10).split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

export function getIgLiveStatusMeta(status: IGLiveOrderStatus): { label: string; badgeClass: string } {
  switch (status) {
    case 'menunggu_pembayaran':
      return {
        label: 'Belum Bayar',
        badgeClass:
          'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      };
    case 'siap_diproses':
      return {
        label: 'Siap Diproses',
        badgeClass:
          'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
      };
    case 'diproses':
      return {
        label: 'Sedang Diproses',
        badgeClass:
          'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
      };
    case 'dikirim':
      return {
        label: 'Terkirim',
        badgeClass:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      };
    case 'selesai':
      return {
        label: 'Selesai',
        badgeClass:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      };
    case 'batal':
      return {
        label: 'Batal',
        badgeClass:
          'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      };
    default:
      return {
        label: String(status || '-'),
        badgeClass:
          'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
  }
}

export function isIgLiveFinishedOrCancelled(order: IGLiveOrder): boolean {
  return order.status === 'dikirim' || order.status === 'selesai' || order.status === 'batal';
}

export interface IGLiveOrderViewsProps {
  viewMode: 'table' | 'card';
  filteredOrders: IGLiveOrder[];
  totalOrdersCount: number;
  stageTab: 'baru' | 'diproses' | 'selesai' | 'batal' | 'semua';
  searchTerm: string;
  sortBy: string;
  onChangeSortBy: (updater: (prev: any) => any) => void;
  onShowAllStages: () => void;
  selectedOrderIds: Set<string>;
  isAllFilteredSelected: boolean;
  isSomeFilteredSelected: boolean;
  onToggleSelectAllFiltered: () => void;
  onToggleSelectOrder: (id: string) => void;
  productCatalog: ProductItem[];
  copiedResiOrderId: string | null;
  onCopyResi: (orderId: string, resi: string) => void;
  seqEstimateMap: Map<string, number>;
  stockMap: Map<string, SkuAvailabilityInfo>;
  pickingProgress: IGLivePickingProgressResult;
  getCourierKey: (ekspedisi?: string, layanan?: string) => string;
  onUpdateCourier: (orderId: string, courierKey: string) => void;
  onOpenDetail: (order: IGLiveOrder) => void;
  onOpenActionSheet: (order: IGLiveOrder) => void;
  onProcessSingleOrderBatch: (order: IGLiveOrder) => void;
  onPrintSingleLabelA6: (order: IGLiveOrder) => void;
  onOpenInputResi: (order: IGLiveOrder) => void;
  onMarkOrderSelesai: (order: IGLiveOrder) => void;
}

interface PrimaryActionMeta {
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  variant: 'primary' | 'secondary' | 'success';
  onClick: () => void;
}

export const IGLiveOrderViews: React.FC<IGLiveOrderViewsProps> = ({
  viewMode,
  filteredOrders,
  totalOrdersCount,
  stageTab,
  searchTerm,
  onChangeSortBy,
  onShowAllStages,
  selectedOrderIds,
  isAllFilteredSelected,
  isSomeFilteredSelected,
  onToggleSelectAllFiltered,
  onToggleSelectOrder,
  productCatalog,
  copiedResiOrderId,
  onCopyResi,
  seqEstimateMap,
  stockMap,
  pickingProgress,
  getCourierKey,
  onUpdateCourier,
  onOpenDetail,
  onOpenActionSheet,
  onProcessSingleOrderBatch,
  onPrintSingleLabelA6,
  onOpenInputResi,
  onMarkOrderSelesai,
}) => {
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());
  const showLokasiColumn = stageTab !== 'selesai' && stageTab !== 'batal';

  const toggleExpandItems = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resolveItemDisplay = (sku: string, fallbackName: string, fallbackSize: string) => {
    const cleanSku = String(sku || '').trim().toUpperCase();
    const master = cleanSku ? lookupProductBySku(cleanSku, productCatalog, fallbackName, fallbackSize) : null;
    const effectiveName = master && master.found ? master.nama_produk : fallbackName || sku || '-';
    const effectiveSize = master && master.found ? master.size || '' : fallbackSize || '';
    return { effectiveName, effectiveSize };
  };

  const hasValidResi = (resi?: string) => Boolean(resi && resi.trim() && resi.trim() !== '-');

  const getPrimaryAction = (order: IGLiveOrder): PrimaryActionMeta => {
    const hasBatch = Boolean(order.batch_id || order.daily_seq_no || order.is_picking_printed);
    if (order.status === 'siap_diproses' || order.status === 'menunggu_pembayaran') {
      return {
        label: 'Proses Batch',
        shortLabel: 'Proses Batch',
        icon: <FileText className="w-3.5 h-3.5 shrink-0" />,
        variant: 'primary',
        onClick: () => onProcessSingleOrderBatch(order),
      };
    }
    if (order.status === 'diproses') {
      if (!hasBatch) {
        return {
          label: 'Proses Batch',
          shortLabel: 'Proses Batch',
          icon: <FileText className="w-3.5 h-3.5 shrink-0" />,
          variant: 'primary',
          onClick: () => onProcessSingleOrderBatch(order),
        };
      }
      if (!order.is_label_printed) {
        return {
          label: 'Cetak Label A6',
          shortLabel: 'Label A6',
          icon: <Printer className="w-3.5 h-3.5 shrink-0" />,
          variant: 'primary',
          onClick: () => onPrintSingleLabelA6(order),
        };
      }
      if (!hasValidResi(order.no_resi)) {
        return {
          label: 'Input Resi',
          shortLabel: 'Input Resi',
          icon: <Truck className="w-3.5 h-3.5 shrink-0" />,
          variant: 'primary',
          onClick: () => onOpenInputResi(order),
        };
      }
      return {
        label: 'Tandai Terkirim',
        shortLabel: 'Terkirim',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
        variant: 'success',
        onClick: () => onMarkOrderSelesai(order),
      };
    }
    return {
      label: 'Lihat Detail',
      shortLabel: 'Detail',
      icon: <Eye className="w-3.5 h-3.5 shrink-0" />,
      variant: 'secondary',
      onClick: () => onOpenDetail(order),
    };
  };

  const getPrimaryBtnClass = (variant: PrimaryActionMeta['variant']) => {
    if (variant === 'primary') {
      return 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white border border-indigo-600 shadow-2xs';
    }
    if (variant === 'success') {
      return 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white border border-emerald-600 shadow-2xs';
    }
    return 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700';
  };

  const renderOrderPickingBadge = (order: IGLiveOrder) => {
    if (order.status === 'batal') return null;
    const key = String(order.no_pesanan || order.id || '').trim();
    const prog = pickingProgress.orderStatusMap.get(key);
    if (!prog || prog.status === 'untracked') return null;

    if (prog.status === 'picked') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700 inline-block">
          ✓ Picked Lengkap
        </span>
      );
    }
    if (prog.status === 'short') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-600 text-white border border-rose-600 inline-block">
          Short Pick (Kurang {prog.shortQty})
        </span>
      );
    }
    if (prog.status === 'picking') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700 inline-block">
          Dipick ({prog.pickedQty}/{prog.requiredQty})
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 inline-block">
        Picking: Menunggu
      </span>
    );
  };

  const renderEmptyState = () => (
    <div className="px-4 py-12 text-center bg-white dark:bg-slate-900">
      <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3 text-slate-400">
        <Package className="w-5 h-5" />
      </div>
      {searchTerm ? (
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Tidak ada pesanan IG Live yang cocok dengan pencarian &ldquo;{searchTerm}&rdquo;.
        </p>
      ) : totalOrdersCount > 0 && stageTab !== 'semua' ? (
        <div className="space-y-2.5 max-w-sm mx-auto">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Tidak ada pesanan pada tahap{' '}
            <strong className="text-slate-800 dark:text-white">
              {stageTab === 'baru'
                ? 'Pesanan Baru'
                : stageTab === 'diproses'
                  ? 'Sedang Diproses'
                  : stageTab === 'batal'
                    ? 'Dibatalkan'
                    : 'Selesai'}
            </strong>
            . Tersedia <strong>{totalOrdersCount} pesanan</strong> di tahap lainnya.
          </p>
          <button
            type="button"
            onClick={onShowAllStages}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Tampilkan Semua ({totalOrdersCount})
          </button>
        </div>
      ) : (
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Belum ada data pesanan IG Live. Klik &ldquo;Sinkron GAS&rdquo; atau &ldquo;+ Pesanan&rdquo; untuk memulai.
        </p>
      )}
    </div>
  );

  // =========================================================================
  // VIEW MODE 1: TABEL (12-Column Marketplace Style Desktop + Mobile Compact)
  // =========================================================================
  if (viewMode === 'table') {
    if (filteredOrders.length === 0) {
      return renderEmptyState();
    }

    return (
      <div className="bg-white dark:bg-slate-900">
        {/* MOBILE NATIVE COMPACT LIST-TABLE (< 768px) — ZERO HORIZONTAL SCROLL */}
        <div className="md:hidden divide-y divide-slate-200/80 dark:divide-slate-800">
          <div className="px-2.5 py-2 bg-slate-50/90 dark:bg-slate-800/50 flex items-center justify-between text-[11px]">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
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

          {filteredOrders.map((order) => {
            const key = order.id;
            const badgeInfo = getIgLiveStatusMeta(order.status);
            const totalPcs = (order.items || []).reduce((acc, it) => acc + (Number(it.qty) || 1), 0);
            const firstItem = (order.items || [])[0];
            const firstItemName = firstItem
              ? resolveItemDisplay(firstItem.sku, firstItem.nama_produk, firstItem.size).effectiveName
              : '-';
            const extraItemsCount = Math.max(0, (order.items || []).length - 1);
            const seqNo = order.daily_seq_no || seqEstimateMap.get(key);
            const courierGroup = classifyIgLiveCourierGroup(order);
            const isSelected = selectedOrderIds.has(key);

            return (
              <div
                key={key}
                onClick={() => onOpenDetail(order)}
                className={`px-2.5 py-2.5 flex items-start gap-2 transition-colors active:bg-slate-100/80 dark:active:bg-slate-800/70 cursor-pointer ${
                  COURIER_LEFT_BORDER_CLASSES[courierGroup]
                } ${isSelected ? 'bg-indigo-50/50 dark:bg-indigo-950/25' : ''}`}
              >
                <div className="pt-0.5 pr-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelectOrder(key)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  {/* Line 1: Seq No + Customer Name + Status */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {seqNo && (
                        <span
                          className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-extrabold shrink-0 ${
                            order.daily_seq_no
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          #{seqNo}
                        </span>
                      )}
                      <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                        {order.nama_pembeli || '-'}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 text-[9.5px] font-bold rounded-md border shrink-0 ${badgeInfo.badgeClass}`}
                    >
                      {badgeInfo.label}
                    </span>
                  </div>

                  {/* Line 2: Order ID · IG · Batch · Pcs · Kurir */}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap leading-tight">
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      #{order.no_pesanan}
                    </span>
                    {order.username_ig && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-pink-600 dark:text-pink-400 truncate max-w-[110px]">
                          {order.username_ig}
                        </span>
                      </>
                    )}
                    {order.batch_id && (
                      <>
                        <span>·</span>
                        <span className="font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                          {order.batch_id}
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                      {totalPcs} pcs
                    </span>
                    <span>·</span>
                    <span className="truncate max-w-[90px]">
                      {[order.ekspedisi, order.layanan].filter(Boolean).join(' ')}
                    </span>
                  </div>

                  {/* Line 3: First item + status chips */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                      {firstItemName}
                      {extraItemsCount > 0 ? ` +${extraItemsCount} item` : ''}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {renderOrderPickingBadge(order)}
                      {hasValidResi(order.no_resi) && (
                        <span className="text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded">
                          Resi ✓
                        </span>
                      )}
                      {order.is_label_printed && (
                        <span className="text-[9.5px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          Label ✓
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right 40x40px Touch Action Trigger */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenActionSheet(order);
                  }}
                  className="w-10 h-10 -mr-1 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 shrink-0 cursor-pointer"
                  aria-label={`Menu aksi pesanan ${order.no_pesanan}`}
                >
                  <MoreHorizontal className="w-5 h-5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* DESKTOP 12-COLUMN MARKETPLACE-STYLE FLUID TABLE (>= 768px) */}
        <StickyTableScrollContainer className="hidden md:block" bottomReserve={24}>
          <table className="w-full min-w-[980px] lg:table-fixed text-left border-collapse [&_th]:overflow-hidden [&_td]:overflow-hidden">
            <thead className="bg-slate-100 dark:bg-slate-800 [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800 [&_th]:shadow-[inset_0_-2px_0_0_rgba(203,213,225,1)] dark:[&_th]:shadow-[inset_0_-2px_0_0_rgba(71,85,105,1)]">
              <tr className="border-b-2 border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <th className="wms-sticky-corner py-2.5 px-2 w-[5%] bg-slate-100 dark:bg-slate-800 border-r border-slate-200/80 dark:border-slate-700">
                  <div className="flex items-center gap-1 min-w-0">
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
                    <span className="truncate">No</span>
                  </div>
                </th>
                <th
                  onClick={() => onChangeSortBy((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
                  className="py-2.5 px-2 w-[11%] border-r border-slate-200/80 dark:border-slate-800 cursor-pointer hover:text-indigo-600 select-none"
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="truncate">No. Pesanan &amp; IG</span>
                    <ArrowUpDown className="w-3 h-3 shrink-0 opacity-60" />
                  </div>
                </th>
                <th
                  onClick={() => onChangeSortBy((prev) => (prev === 'courier' ? 'newest' : 'courier'))}
                  className="py-2.5 px-2 w-[9%] border-r border-slate-200/80 dark:border-slate-800 cursor-pointer hover:text-indigo-600 select-none"
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="truncate">Pengiriman</span>
                    <ArrowUpDown className="w-3 h-3 shrink-0 opacity-60" />
                  </div>
                </th>
                <th className="py-2.5 px-2 w-[7%] border-r border-slate-200/80 dark:border-slate-800">
                  <span className="block truncate">Waktu</span>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) => (prev === 'seq_asc' ? 'newest' : 'seq_asc'))
                  }
                  className={`py-2.5 px-2 ${showLokasiColumn ? 'w-[12%]' : 'w-[15%]'} border-r border-slate-200/80 dark:border-slate-800 cursor-pointer hover:text-indigo-600 select-none`}
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="truncate">Status &amp; Resi</span>
                    <ArrowUpDown className="w-3 h-3 shrink-0 opacity-60" />
                  </div>
                </th>
                <th className="py-2.5 px-2 w-[8%] border-r border-slate-200/80 dark:border-slate-800">
                  <span className="block truncate">Nama Cust</span>
                </th>
                <th className="py-2.5 px-2 w-[7%] border-r border-slate-200/80 dark:border-slate-800">
                  <span className="block truncate">No HP</span>
                </th>
                <th className="py-2.5 px-2 w-[8.5%] border-r border-slate-200/80 dark:border-slate-800">
                  <span className="block truncate">SKU</span>
                </th>
                <th
                  className={`py-2.5 px-2 ${showLokasiColumn ? 'w-[12%]' : 'w-[17%]'} border-r border-slate-200/80 dark:border-slate-800`}
                >
                  <span className="block truncate">Nama Produk</span>
                </th>
                <th
                  onClick={() => onChangeSortBy((prev) => (prev === 'qty_desc' ? 'seq_asc' : 'qty_desc'))}
                  className="py-2.5 px-1 w-[3.5%] text-center border-r border-slate-200/80 dark:border-slate-800 cursor-pointer hover:text-indigo-600 select-none"
                >
                  Qty
                </th>
                {showLokasiColumn && (
                  <th className="py-2.5 px-2 w-[8%] border-r border-slate-200/80 dark:border-slate-800">
                    <span className="block truncate">Lokasi</span>
                  </th>
                )}
                <th className="py-2.5 px-2 w-[9%] text-right">Aksi</th>
              </tr>
            </thead>

            <tbody className="text-xs">
              {filteredOrders.map((order, orderIdx) => {
                const key = order.id;
                const checked = selectedOrderIds.has(key);
                const seqNo = order.daily_seq_no || seqEstimateMap.get(key);
                const courierGroup = classifyIgLiveCourierGroup(order);
                const courierLabel = IGLIVE_COURIER_GROUP_LABELS[courierGroup] || 'Lainnya';
                const badgeInfo = getIgLiveStatusMeta(order.status);
                const primaryAction = getPrimaryAction(order);
                const finishedOrCancelled = isIgLiveFinishedOrCancelled(order);
                const totalPcs = (order.items || []).reduce((acc, it) => acc + (Number(it.qty) || 1), 0);

                const rawItems = Array.isArray(order.items) && order.items.length > 0 ? order.items : [];
                const isExpanded = expandedOrderIds.has(key);
                const visibleItems = (isExpanded ? rawItems : rawItems.slice(0, 3)).map((it, idx) => ({
                  it,
                  idx,
                }));
                const hiddenCount = Math.max(0, rawItems.length - visibleItems.length);
                const rowSpanCount = Math.max(1, visibleItems.length);

                const isEvenOrder = orderIdx % 2 === 1;
                const orderStripeBg = checked
                  ? 'bg-indigo-50/50 dark:bg-indigo-950/30'
                  : isEvenOrder
                    ? 'bg-slate-50/70 dark:bg-slate-800/25'
                    : 'bg-white dark:bg-slate-900';
                const stickyNoBg = checked
                  ? 'bg-indigo-50 dark:bg-indigo-950'
                  : isEvenOrder
                    ? 'bg-slate-50 dark:bg-slate-800'
                    : 'bg-white dark:bg-slate-900';

                const orderKeyForPicking = String(order.no_pesanan || order.id || '').trim();
                const rowsToRender =
                  visibleItems.length > 0
                    ? visibleItems
                    : [{ it: { sku: '-', nama_produk: '-', size: '-', qty: 1 }, idx: 0 }];

                return rowsToRender.map(({ it, idx }, rowIdx) => {
                  const isFirstRow = rowIdx === 0;
                  const isLastRow = rowIdx === rowSpanCount - 1;
                  const { effectiveName, effectiveSize } = resolveItemDisplay(it.sku, it.nama_produk, it.size);
                  const cleanSku = String(it.sku || '').trim().toUpperCase();
                  const avail = cleanSku ? stockMap.get(cleanSku) : undefined;
                  const lokasiLabel =
                    avail?.primaryLokasi && avail.primaryLokasi !== '-'
                      ? avail.primaryLokasi
                      : it.lokasi || '-';
                  const whQty = avail?.warehouseTotalQty;
                  const pickKey = `${orderKeyForPicking}::${idx}::${it.sku}`;
                  const pickProg = pickingProgress.itemStatusMap.get(pickKey);

                  const rowBorderClass = isFirstRow
                    ? 'border-t-2 border-t-slate-300 dark:border-t-slate-700'
                    : 'border-t border-t-slate-100 dark:border-t-slate-800/80';

                  return (
                    <tr
                      key={`${key}-item-${idx}`}
                      className={`align-top transition-colors hover:bg-indigo-50/30 dark:hover:bg-slate-800/50 ${rowBorderClass} ${orderStripeBg}`}
                    >
                      {isFirstRow && (
                        <>
                          {/* 1. No (Sticky Left + Courier Accent + #SeqNo) */}
                          <td
                            rowSpan={rowSpanCount}
                            className={`py-2.5 px-2 sticky left-0 z-10 border-r border-slate-200/80 dark:border-slate-800 ${COURIER_LEFT_BORDER_CLASSES[courierGroup]} ${stickyNoBg}`}
                          >
                            <div className="flex flex-col items-start gap-1">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => onToggleSelectOrder(key)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                              {seqNo ? (
                                <span
                                  title={
                                    order.daily_seq_no
                                      ? `Nomor urut harian #${seqNo} (${order.daily_seq_date || ''})`
                                      : `Estimasi nomor urut #${seqNo} bila diproses sekarang`
                                  }
                                  className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-extrabold ${
                                    order.daily_seq_no
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-slate-200/90 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  #{seqNo}
                                </span>
                              ) : (
                                <span className="font-mono text-[10.5px] font-semibold text-slate-400">
                                  {orderIdx + 1}
                                </span>
                              )}
                              {order.daily_seq_date && (
                                <span className="font-mono text-[9.5px] text-slate-400 dark:text-slate-500">
                                  {formatShortSeqDate(order.daily_seq_date)}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 2. No. Pesanan & IG */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1">
                              <button
                                type="button"
                                onClick={() => onOpenDetail(order)}
                                className="font-mono text-[11.5px] font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline text-left break-all cursor-pointer block"
                              >
                                #{order.no_pesanan}
                              </button>
                              {order.username_ig && (
                                <div className="text-[11px] font-bold text-pink-600 dark:text-pink-400 break-all">
                                  {order.username_ig}
                                </div>
                              )}
                              {order.batch_id && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 font-mono text-[9.5px] font-bold text-indigo-700 dark:text-indigo-300 break-all">
                                  {order.batch_id}
                                </span>
                              )}
                              {order.catatan && (
                                <div className="text-[10px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-1.5 py-0.5 rounded leading-tight break-words">
                                  {order.catatan}
                                </div>
                              )}
                              {order.status === 'batal' && order.alasan_batal && (
                                <div className="text-[10px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 px-1.5 py-0.5 rounded leading-tight break-words">
                                  Batal: {order.alasan_batal}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 3. Opsi Pengiriman */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1.5">
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${COURIER_BADGE_CLASSES[courierGroup]}`}
                              >
                                {courierLabel}
                              </span>
                              <select
                                value={getCourierKey(order.ekspedisi, order.layanan)}
                                onChange={(e) => onUpdateCourier(order.id, e.target.value)}
                                disabled={finishedOrCancelled}
                                className="w-full text-[10.5px] font-semibold py-1 px-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-70 disabled:cursor-default focus:outline-none focus:border-indigo-500"
                              >
                                <option value="JNE_REG">JNE - REG</option>
                                <option value="JNE_YES">JNE - YES</option>
                                <option value="INSTAN">Instan</option>
                                <option value="SAMEDAY">Same Day</option>
                                <option value="JT">J&amp;T Express</option>
                                <option value="SICEPAT">SiCepat</option>
                              </select>
                            </div>
                          </td>

                          {/* 4. Waktu Order */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1 text-[10.5px]">
                              <div className="text-slate-700 dark:text-slate-200 font-medium tabular-nums leading-snug">
                                {order.tanggal || '-'}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                Total: <b className="text-slate-800 dark:text-slate-200">{totalPcs} pcs</b>
                              </div>
                            </div>
                          </td>

                          {/* 5. Status & Resi */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1">
                                <span
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border inline-block ${badgeInfo.badgeClass}`}
                                >
                                  {badgeInfo.label}
                                </span>
                                {renderOrderPickingBadge(order)}
                              </div>

                              {/* Resi */}
                              <div className="text-[10.5px]">
                                {hasValidResi(order.no_resi) ? (
                                  <div className="flex items-center gap-1 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => onCopyResi(order.id, order.no_resi)}
                                      className="inline-flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer break-all text-left"
                                      title="Klik untuk salin No. Resi"
                                    >
                                      <span>{order.no_resi}</span>
                                      {copiedResiOrderId === order.id ? (
                                        <Check className="w-3 h-3 shrink-0" />
                                      ) : (
                                        <Copy className="w-2.5 h-2.5 shrink-0 opacity-60" />
                                      )}
                                    </button>
                                    {order.status !== 'batal' && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenInputResi(order)}
                                        className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                      >
                                        Ubah
                                      </button>
                                    )}
                                  </div>
                                ) : order.status !== 'batal' ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenInputResi(order)}
                                    className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                  >
                                    + Input Resi
                                  </button>
                                ) : (
                                  <span className="text-slate-400 text-[10px]">-</span>
                                )}
                              </div>

                              {/* Status Cetak Mikro */}
                              {(order.is_picking_printed || order.is_label_printed) && (
                                <div className="flex flex-wrap gap-1 text-[9.5px]">
                                  {order.is_picking_printed && (
                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                                      Pick ✓
                                    </span>
                                  )}
                                  {order.is_label_printed && (
                                    <span className="px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold">
                                      Label ✓
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 6. Nama Cust */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenDetail(order)}
                              className="font-semibold text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 text-left break-words cursor-pointer"
                            >
                              {order.nama_pembeli || '-'}
                            </button>
                            {order.kota_kabupaten && (
                              <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                                {order.kota_kabupaten}
                              </div>
                            )}
                          </td>

                          {/* 7. No HP */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 font-mono text-[10.5px] text-slate-600 dark:text-slate-400 border-r border-slate-200/80 dark:border-slate-800 break-all"
                          >
                            {order.no_telp || '-'}
                          </td>
                        </>
                      )}

                      {/* 8. SKU (Per Item Row) */}
                      <td className="py-2 px-2 font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200/80 dark:border-slate-800 break-all">
                        <div>{it.sku || '-'}</div>
                        <div className="flex flex-wrap gap-1 mt-0.5 font-sans">
                          {pickProg?.status === 'picked' && (
                            <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700">
                              ✓ Picked
                            </span>
                          )}
                          {pickProg?.status === 'picking' && (
                            <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                              Dipick ({pickProg.pickedQty}/{pickProg.requiredQty})
                            </span>
                          )}
                          {pickProg?.status === 'short' && (
                            <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-rose-600 text-white">
                              Kurang {pickProg.shortQty}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 9. Nama Produk (Per Item Row) */}
                      <td className="py-2 px-2 text-slate-800 dark:text-slate-100 border-r border-slate-200/80 dark:border-slate-800">
                        <div className="font-medium leading-snug break-words">
                          <span>{effectiveName}</span>
                          {effectiveSize && effectiveSize !== 'ALL' && effectiveSize !== '-' && (
                            <span className="text-slate-500 dark:text-slate-400"> ({effectiveSize})</span>
                          )}
                        </div>

                        {isLastRow && rawItems.length > 3 && (
                          <button
                            type="button"
                            onClick={(e) => toggleExpandItems(key, e)}
                            className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer block"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3 h-3" /> Sembunyikan item
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3 h-3" /> +{hiddenCount} produk lainnya
                              </>
                            )}
                          </button>
                        )}
                      </td>

                      {/* 10. Qty (Per Item Row) */}
                      <td className="py-2 px-1.5 text-center font-extrabold text-slate-900 dark:text-white tabular-nums border-r border-slate-200/80 dark:border-slate-800">
                        ×{it.qty}
                      </td>

                      {/* 11. Lokasi Rak (Otomatis disembunyikan pada tab Selesai/Batal & pesanan selesai/batal) */}
                      {showLokasiColumn && (
                        <td className="py-2 px-2 border-r border-slate-200/80 dark:border-slate-800 overflow-hidden">
                          {!finishedOrCancelled ? (
                            <div className="space-y-1 min-w-0 max-w-full">
                              <span
                                title={`Rak ${lokasiLabel}${typeof whQty === 'number' ? ` (Stok ${whQty})` : ''}`}
                                className={`inline-flex max-w-full min-w-0 items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                  whQty === 0
                                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                                    : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <MapPin className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate min-w-0">
                                  {lokasiLabel}
                                  {typeof whQty === 'number' ? ` [${whQty}]` : ''}
                                </span>
                              </span>
                              {(pickProg?.status === 'short' || whQty === 0) &&
                                avail?.storeStocks &&
                                avail.storeStocks.length > 0 && (
                                  <div className="text-[9.5px] font-semibold text-amber-700 dark:text-amber-300 break-words leading-tight">
                                    Store: {avail.storeStocks.map((s) => `${s.store}[${s.qty}]`).join(' · ')}
                                  </div>
                                )}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[10px]">-</span>
                          )}
                        </td>
                      )}

                      {/* 12. Aksi (Merged per Order — Strict Container-Bound Buttons) */}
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

                            <button
                              type="button"
                              onClick={() => onOpenActionSheet(order)}
                              className="w-7 h-7 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                              title="Semua aksi (Detail, Label A6, Resi, Edit, Status, Batal, Hapus)"
                              aria-label={`Menu aksi pesanan ${order.no_pesanan}`}
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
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
  // VIEW MODE 2: KARTU (Single-Elevation Native App Cards)
  // =========================================================================
  if (filteredOrders.length === 0) {
    return renderEmptyState();
  }

  return (
    <div className="p-1.5 sm:p-4 bg-slate-50/70 dark:bg-slate-950/30">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-4">
        {filteredOrders.map((order) => {
          const key = order.id;
          const badgeInfo = getIgLiveStatusMeta(order.status);
          const seqNo = order.daily_seq_no || seqEstimateMap.get(key);
          const courierGroup = classifyIgLiveCourierGroup(order);
          const courierLabel = IGLIVE_COURIER_GROUP_LABELS[courierGroup] || 'Lainnya';
          const totalPcs = (order.items || []).reduce((acc, it) => acc + (Number(it.qty) || 1), 0);
          const primaryAction = getPrimaryAction(order);
          const isSelected = selectedOrderIds.has(key);
          const finishedOrCancelled = isIgLiveFinishedOrCancelled(order);

          return (
            <div
              key={key}
              className={`bg-white dark:bg-slate-900 rounded-2xl border transition-colors flex flex-col overflow-hidden ${
                COURIER_LEFT_BORDER_CLASSES[courierGroup]
              } ${
                isSelected
                  ? 'border-indigo-400 dark:border-indigo-600 ring-1 ring-indigo-500/20'
                  : 'border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {/* 1. Card Header */}
              <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelectOrder(key)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                  />
                  {seqNo && (
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-xs font-extrabold shrink-0 ${
                        order.daily_seq_no
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      #{seqNo}
                    </span>
                  )}
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenDetail(order)}
                      className="font-mono text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer block truncate"
                    >
                      #{order.no_pesanan}
                    </button>
                    <div className="flex items-center gap-1 text-[10.5px] text-slate-400 dark:text-slate-500 tabular-nums">
                      <span className="truncate">{order.tanggal || '-'}</span>
                      {order.batch_id && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-indigo-600 dark:text-indigo-400 font-semibold truncate">
                            {order.batch_id}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-md border shrink-0 ${badgeInfo.badgeClass}`}
                >
                  {badgeInfo.label}
                </span>
              </div>

              {/* 2. Customer & IG Handle */}
              <div
                onClick={() => onOpenDetail(order)}
                className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                      {order.nama_pembeli || '-'}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px] flex-wrap">
                      {order.username_ig && (
                        <span className="font-semibold text-pink-600 dark:text-pink-400 truncate">
                          {order.username_ig}
                        </span>
                      )}
                      {order.no_telp && (
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {order.no_telp}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${COURIER_BADGE_CLASSES[courierGroup]}`}
                    >
                      {courierLabel}
                    </span>
                    <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300 max-w-[120px] truncate">
                      {[order.ekspedisi, order.layanan].filter(Boolean).join(' ')}
                    </span>
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="truncate">{order.kota_kabupaten || order.alamat_lengkap || '-'}</span>
                  {renderOrderPickingBadge(order)}
                </div>
              </div>

              {/* 3. Product Items */}
              <div className="px-3.5 py-2.5 flex-1 divide-y divide-slate-100 dark:divide-slate-800">
                {(order.items || []).map((it, idx) => {
                  const { effectiveName, effectiveSize } = resolveItemDisplay(it.sku, it.nama_produk, it.size);
                  const cleanSku = String(it.sku || '').trim().toUpperCase();
                  const avail = cleanSku ? stockMap.get(cleanSku) : undefined;
                  const lokasiLabel =
                    avail?.primaryLokasi && avail.primaryLokasi !== '-'
                      ? avail.primaryLokasi
                      : it.lokasi || '-';
                  const whQty = avail?.warehouseTotalQty;

                  return (
                    <div key={`${order.id}-${idx}`} className="py-2 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold leading-snug text-slate-800 dark:text-slate-100">
                          {effectiveName}
                          {effectiveSize && effectiveSize !== 'ALL' && effectiveSize !== '-'
                            ? ` · ${effectiveSize}`
                            : ''}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0 tabular-nums">
                          ×{it.qty}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]">
                        <span className="font-mono text-indigo-600/90 dark:text-indigo-400 truncate">
                          {it.sku}
                        </span>
                        {showLokasiColumn && !finishedOrCancelled && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-mono font-bold border bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            <span>Rak {lokasiLabel}</span>
                            {typeof whQty === 'number' ? ` [${whQty}]` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 4. Compact 2-Column Document Strip (Ekspedisi | Resi) */}
              <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px]">
                <div className="px-3 py-2 min-w-0">
                  <div className="text-[9.5px] uppercase tracking-wide font-semibold text-slate-400 mb-0.5">
                    Ekspedisi
                  </div>
                  <select
                    value={getCourierKey(order.ekspedisi, order.layanan)}
                    onChange={(e) => onUpdateCourier(order.id, e.target.value)}
                    disabled={finishedOrCancelled}
                    className="w-full text-[11px] font-bold bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer disabled:cursor-default"
                  >
                    <option value="JNE_REG">JNE - REG</option>
                    <option value="JNE_YES">JNE - YES</option>
                    <option value="INSTAN">Instan</option>
                    <option value="SAMEDAY">Same Day</option>
                    <option value="JT">J&amp;T Express</option>
                    <option value="SICEPAT">SiCepat</option>
                  </select>
                </div>

                <div className="px-3 py-2 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9.5px] uppercase tracking-wide font-semibold text-slate-400">
                      Resi · {totalPcs} pcs
                    </span>
                    {order.status !== 'batal' && (
                      <button
                        type="button"
                        onClick={() => onOpenInputResi(order)}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {hasValidResi(order.no_resi) ? 'Ubah' : '+ Input'}
                      </button>
                    )}
                  </div>
                  {hasValidResi(order.no_resi) ? (
                    <button
                      type="button"
                      onClick={() => onCopyResi(order.id, order.no_resi)}
                      className="flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400 max-w-full cursor-pointer"
                      title="Ketuk untuk salin No. Resi"
                    >
                      <span className="truncate">{order.no_resi}</span>
                      {copiedResiOrderId === order.id ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </button>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">Menunggu Resi</span>
                  )}
                </div>
              </div>

              {/* 5. Native App Footer */}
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
                  onClick={() => onOpenActionSheet(order)}
                  className="h-10 sm:h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 active:bg-slate-100 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  aria-label={`Aksi lainnya untuk pesanan ${order.no_pesanan}`}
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
