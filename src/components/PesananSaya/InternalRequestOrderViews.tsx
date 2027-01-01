import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  FileText,
  Layers,
  Loader2,
  MessageSquareWarning,
  MoreHorizontal,
  Package,
  Printer,
  RotateCcw,
  Send,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { ProductItem } from '../../types';
import {
  INTERNAL_COURIER_GROUP_LABELS,
  INTERNAL_REQUEST_CATEGORIES,
  INTERNAL_REQUEST_STATUS_META,
  InternalCourierGroup,
  InternalPickingProgressResult,
  InternalRequestHeader,
  InternalRequestItem,
  InternalRequestShipment,
  InternalRequestStockInfo,
  InternalRequestWmsStatus,
  classifyInternalCourierGroup,
} from '../../services/internalRequestService';
import { lookupProductBySku } from '../../utils/productLookup';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';

const COURIER_BADGE_CLASSES: Record<InternalCourierGroup, string> = {
  INSTAN:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  SAMEDAY:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  INTERNAL:
    'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  JNE: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  LAINNYA:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const COURIER_LEFT_BORDER_CLASSES: Record<InternalCourierGroup, string> = {
  INSTAN: 'border-l-4 border-l-rose-500',
  SAMEDAY: 'border-l-4 border-l-amber-500',
  INTERNAL: 'border-l-4 border-l-purple-500',
  JNE: 'border-l-4 border-l-sky-500',
  LAINNYA: 'border-l-4 border-l-slate-400',
};

function getWibTodayKey(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function getDeadlineBadge(
  targetDate: string | undefined,
  status: InternalRequestWmsStatus
): { label: string; className: string } | null {
  if (!targetDate) return null;
  if (!['submitted', 'ready', 'processing', 'on_hold'].includes(status)) return null;
  const today = getWibTodayKey();
  const diffDays = Math.round(
    (Date.parse(`${targetDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000
  );
  if (!Number.isFinite(diffDays)) return null;
  if (diffDays < 0) {
    return {
      label: 'Lewat Target',
      className: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
    };
  }
  if (diffDays === 0) {
    return {
      label: 'Target Hari Ini',
      className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    };
  }
  if (diffDays === 1) {
    return {
      label: 'Target Besok',
      className: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
    };
  }
  return null;
}

function formatShortDate(raw?: string): string {
  if (!raw) return '-';
  try {
    return new Date(raw).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return raw.slice(0, 10);
  }
}

export interface InternalRequestOrderViewsProps {
  viewMode: 'table' | 'card';
  shipments: InternalRequestShipment[];
  requestByIdMap: Map<string, InternalRequestHeader>;
  isAdmin: boolean;
  isDraftTab: boolean;
  showCheckboxes: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  productCatalog: ProductItem[];
  stockMap: Map<string, InternalRequestStockInfo>;
  pickingProgress: InternalPickingProgressResult;
  onOpenDetail: (s: InternalRequestShipment) => void;
  onProcessSingleBatch: (s: InternalRequestShipment) => void;
  onPrintSingleLabel: (s: InternalRequestShipment) => void;
  onOpenSjSingle: (s: InternalRequestShipment) => void;
  onOpenReturn: (s: InternalRequestShipment) => void;
  onMarkStatus: (s: InternalRequestShipment, status: InternalRequestWmsStatus, label: string) => void;
  onSubmitDraftSingle: (s: InternalRequestShipment) => void;
  onDeleteDraftSingle: (s: InternalRequestShipment) => void;
  onSaveInlineResi: (s: InternalRequestShipment, resi: string) => Promise<boolean>;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const InternalRequestOrderViews: React.FC<InternalRequestOrderViewsProps> = ({
  viewMode,
  shipments,
  requestByIdMap,
  isAdmin,
  isDraftTab,
  showCheckboxes,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  productCatalog,
  stockMap,
  pickingProgress,
  onOpenDetail,
  onProcessSingleBatch,
  onPrintSingleLabel,
  onOpenSjSingle,
  onOpenReturn,
  onMarkStatus,
  onSubmitDraftSingle,
  onDeleteDraftSingle,
  onSaveInlineResi,
  onShowToast,
}) => {
  // Anti-TDZ: map kategori dibuat di dalam useMemo
  const categoryMap = useMemo(
    () => new Map(INTERNAL_REQUEST_CATEGORIES.map((c) => [c.value, c])),
    []
  );

  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [actionSheetShipment, setActionSheetShipment] = useState<InternalRequestShipment | null>(null);
  const [editingResiId, setEditingResiId] = useState<string | null>(null);
  const [inlineResiVal, setInlineResiVal] = useState('');
  const [savingResiIds, setSavingResiIds] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const inlineResiRef = useRef<HTMLInputElement | null>(null);

  const showStockCol = isAdmin && !isDraftTab;
  const isAllSelected = shipments.length > 0 && shipments.every((s) => selectedIds.has(s.id));
  const isSomeSelected = !isAllSelected && shipments.some((s) => selectedIds.has(s.id));

  useEffect(() => {
    if (!editingResiId) return;
    const raf = requestAnimationFrame(() => {
      inlineResiRef.current?.focus();
      inlineResiRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [editingResiId]);

  const handleCopy = (key: string, val: string, label: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!val) return;
    try {
      void navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1500);
      onShowToast(`${label} disalin: ${val}`, 'info');
    } catch {}
  };

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startInlineResi = (s: InternalRequestShipment) => {
    setEditingResiId(s.id);
    setInlineResiVal(s.tracking_no || '');
  };

  const commitInlineResi = async (s: InternalRequestShipment, advanceNext = false) => {
    const trimmed = inlineResiVal.trim();
    const prev = (s.tracking_no || '').trim();
    let nextTarget: InternalRequestShipment | null = null;
    if (advanceNext) {
      const idx = shipments.findIndex((x) => x.id === s.id);
      if (idx >= 0) {
        for (let i = idx + 1; i < shipments.length; i++) {
          if (shipments[i].wms_status !== 'cancelled' && shipments[i].wms_status !== 'draft') {
            nextTarget = shipments[i];
            break;
          }
        }
      }
    }
    if (nextTarget) {
      setEditingResiId(nextTarget.id);
      setInlineResiVal(nextTarget.tracking_no || '');
    } else {
      setEditingResiId(null);
    }
    if (trimmed === prev) return;
    setSavingResiIds((p) => new Set(p).add(s.id));
    try {
      await onSaveInlineResi(s, trimmed);
    } finally {
      setSavingResiIds((p) => {
        const n = new Set(p);
        n.delete(s.id);
        return n;
      });
    }
  };

  const resolveItem = (it: InternalRequestItem) => {
    const isCatalog = it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG';
    if (!isCatalog) {
      return {
        isCatalog: false,
        sku: 'NON-JUALAN',
        name: it.nama_produk || 'Item Non-Jualan',
        size: it.size && it.size !== '-' ? it.size : '',
      };
    }
    const master = lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size);
    return {
      isCatalog: true,
      sku: master.found ? master.sku : it.sku,
      name: master.found ? master.nama_produk : it.nama_produk || it.sku,
      size: master.found ? master.size || '' : it.size && it.size !== '-' ? it.size : '',
    };
  };

  const renderOrderPickingBadge = (s: InternalRequestShipment) => {
    if (!showStockCol || s.wms_status === 'cancelled') return null;
    if (s.print_flags?.is_packed || s.wms_status === 'ready_pickup' || s.wms_status === 'shipped' || s.wms_status === 'delivered') {
      return (
        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700 inline-block">
          ✓ Picked / Packed
        </span>
      );
    }
    const prog = pickingProgress.orderStatusMap.get(s.shipment_no);
    if (!prog || prog.status === 'non_catalog_only' || prog.status === 'untracked') return null;
    if (prog.status === 'picked') {
      return (
        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700 inline-block">
          ✓ Picked Lengkap
        </span>
      );
    }
    if (prog.status === 'short') {
      return (
        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-600 text-white inline-block">
          Short Pick (-{prog.shortQty})
        </span>
      );
    }
    if (prog.status === 'waiting_blok_f') {
      return (
        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 inline-block">
          Menunggu Blok F ({prog.pickedQty}/{prog.requiredQty})
        </span>
      );
    }
    if (prog.status === 'picking') {
      return (
        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 inline-block">
          Dipick ({prog.pickedQty}/{prog.requiredQty})
        </span>
      );
    }
    return (
      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 inline-block">
        Picking: Menunggu
      </span>
    );
  };

  const getPrimaryAction = (
    s: InternalRequestShipment
  ): {
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    primary: boolean;
    onClick: () => void;
  } => {
    if (s.wms_status === 'draft') {
      if ((s.items?.length || 0) > 0) {
        return {
          label: 'Kirim ke WH',
          shortLabel: 'Kirim',
          icon: <Send className="w-3.5 h-3.5 shrink-0" />,
          primary: true,
          onClick: () => onSubmitDraftSingle(s),
        };
      }
      return {
        label: 'Lengkapi',
        shortLabel: 'Lengkapi',
        icon: <Package className="w-3.5 h-3.5 shrink-0" />,
        primary: false,
        onClick: () => onOpenDetail(s),
      };
    }

    if (isAdmin && s.wms_status !== 'cancelled') {
      if (s.wms_status === 'ready' || s.wms_status === 'submitted') {
        return {
          label: 'Proses Batch',
          shortLabel: 'Proses',
          icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
          primary: true,
          onClick: () => onProcessSingleBatch(s),
        };
      }
      if (s.wms_status === 'processing' && !s.print_flags?.label_printed_at) {
        return {
          label: 'Label A6',
          shortLabel: 'Label A6',
          icon: <Printer className="w-3.5 h-3.5 shrink-0" />,
          primary: true,
          onClick: () => onPrintSingleLabel(s),
        };
      }
      if (
        (s.wms_status === 'processing' || s.wms_status === 'ready_pickup') &&
        !s.tracking_no &&
        s.courier_type !== 'internal_courier' &&
        s.courier_type !== 'self_pickup'
      ) {
        return {
          label: 'Input Resi',
          shortLabel: 'Resi',
          icon: <Truck className="w-3.5 h-3.5 shrink-0" />,
          primary: true,
          onClick: () => startInlineResi(s),
        };
      }
      if (s.wms_status === 'shipped') {
        return {
          label: 'Selesai',
          shortLabel: 'Selesai',
          icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
          primary: false,
          onClick: () => onMarkStatus(s, 'delivered', 'Selesai'),
        };
      }
    }

    return {
      label: 'Detail',
      shortLabel: 'Detail',
      icon: <Eye className="w-3.5 h-3.5 shrink-0" />,
      primary: false,
      onClick: () => onOpenDetail(s),
    };
  };

  if (shipments.length === 0) {
    return (
      <div className="py-14 px-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center space-y-2">
        <Package className="w-10 h-10 text-slate-400 mx-auto" />
        <h3 className="text-sm font-bold text-slate-800 dark:text-white">
          {isDraftTab ? 'Belum ada Draft permintaan' : 'Belum ada paket pada filter ini'}
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          {isDraftTab
            ? 'Klik Buat Permintaan untuk menambahkan penerima secara manual atau mengimpor Excel sebagai Draft.'
            : 'Coba ubah filter status/kurir/pencarian atau kirim Draft baru ke Warehouse.'}
        </p>
      </div>
    );
  }

  return (
    <>
      {viewMode === 'table' ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-clip">
          {/* MOBILE COMPACT LIST (< 768px) — ZERO HORIZONTAL SCROLL */}
          <div className="md:hidden divide-y divide-slate-200/80 dark:divide-slate-800">
            {showCheckboxes && (
              <div className="px-2.5 py-2 bg-slate-50/90 dark:bg-slate-800/50 flex items-center justify-between text-[11px]">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    ref={(el) => {
                      if (el) el.indeterminate = isSomeSelected;
                    }}
                    checked={isAllSelected}
                    onChange={onToggleSelectAll}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                  />
                  <span>Pilih Semua ({shipments.length})</span>
                </label>
                <span className="text-[10.5px] text-slate-400">Ketuk baris untuk detail</span>
              </div>
            )}
            {shipments.map((s) => {
              const courierGrp = classifyInternalCourierGroup(s);
              const st = INTERNAL_REQUEST_STATUS_META[s.wms_status] || INTERNAL_REQUEST_STATUS_META.ready;
              const cat = categoryMap.get(s.category);
              const firstItem = s.items?.[0];
              const firstName = firstItem ? resolveItem(firstItem).name : 'Belum pilih produk';
              const extraCount = Math.max(0, (s.items?.length || 0) - 1);
              const isSelected = selectedIds.has(s.id);
              const totalPcs = (s.items || []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
              return (
                <div
                  key={s.id}
                  onClick={() => onOpenDetail(s)}
                  className={`px-2.5 py-2.5 flex items-start gap-2 cursor-pointer active:bg-slate-100/80 dark:active:bg-slate-800/70 ${
                    COURIER_LEFT_BORDER_CLASSES[courierGrp]
                  } ${isSelected ? 'bg-indigo-50/50 dark:bg-indigo-950/25' : ''}`}
                >
                  {showCheckboxes && (
                    <div className="pt-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(s.id)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {s.daily_seq_no && (
                          <span className="px-1.5 py-0.2 rounded font-mono text-[10px] font-extrabold bg-indigo-600 text-white shrink-0">
                            #{s.daily_seq_no}
                          </span>
                        )}
                        <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                          {s.recipient_name}
                        </span>
                      </div>
                      <span className={`px-1.5 py-0.5 text-[9.5px] font-bold rounded-full shrink-0 ${st.badgeClass}`}>
                        {s.wms_status === 'draft' && (s.items?.length || 0) === 0 ? 'Kosong' : st.shortLabel}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 flex-wrap">
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {s.shipment_no}
                      </span>
                      {cat && (
                        <span className={`px-1.5 rounded-full text-[9.5px] font-bold ${cat.badgeClass}`}>
                          {cat.shortLabel}
                        </span>
                      )}
                      <span>·</span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {totalPcs} pcs
                      </span>
                      <span>·</span>
                      <span className="truncate max-w-[90px]">{s.courier_name}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        {firstName}
                        {extraCount > 0 ? ` +${extraCount} item` : ''}
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        {renderOrderPickingBadge(s)}
                        {s.tracking_no && (
                          <span className="text-[9.5px] font-bold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300 px-1.5 py-0.5 rounded">
                            Resi ✓
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActionSheetShipment(s);
                    }}
                    className="w-10 h-10 -mr-1 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                    aria-label={`Aksi ${s.shipment_no}`}
                  >
                    <MoreHorizontal className="w-5 h-5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* DESKTOP 11-COLUMN FLUID TABLE (>= 768px) */}
          <StickyTableScrollContainer className="hidden md:block" bottomReserve={24}>
            <table className="w-full min-w-[980px] lg:table-fixed text-left border-collapse [&_th]:overflow-hidden [&_td]:overflow-hidden">
              <thead className="bg-slate-100 dark:bg-slate-800 [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800 [&_th]:shadow-[inset_0_-2px_0_0_rgba(203,213,225,1)] dark:[&_th]:shadow-[inset_0_-2px_0_0_rgba(71,85,105,1)]">
                <tr className="border-b-2 border-slate-300 dark:border-slate-600 text-[10px] font-extrabold uppercase tracking-wider leading-tight text-slate-600 dark:text-slate-300">
                  <th className="wms-sticky-corner py-2.5 px-2 w-[5%] border-r border-slate-300 dark:border-slate-600">
                    <div className="flex items-center gap-1.5">
                      {showCheckboxes && (
                        <input
                          type="checkbox"
                          ref={(el) => {
                            if (el) el.indeterminate = isSomeSelected;
                          }}
                          checked={isAllSelected}
                          onChange={onToggleSelectAll}
                          className="rounded border-slate-300 text-indigo-600 cursor-pointer"
                        />
                      )}
                      <span>No</span>
                    </div>
                  </th>
                  <th className={`py-2.5 px-2 ${showStockCol ? 'w-[12%]' : 'w-[14%]'} border-r border-slate-200 dark:border-slate-700`}>
                    No. Paket &amp; Kampanye
                  </th>
                  <th className="py-2.5 px-2 w-[10%] border-r border-slate-200 dark:border-slate-700">
                    Pengiriman
                  </th>
                  <th className="py-2.5 px-2 w-[7%] border-r border-slate-200 dark:border-slate-700">
                    Waktu
                  </th>
                  <th className={`py-2.5 px-2 ${showStockCol ? 'w-[12.5%]' : 'w-[14%]'} border-r border-slate-200 dark:border-slate-700`}>
                    Status &amp; Dokumen
                  </th>
                  <th className="py-2.5 px-2 w-[11%] border-r border-slate-200 dark:border-slate-700">
                    Penerima
                  </th>
                  <th className="py-2.5 px-2 w-[8.5%] border-r border-slate-200 dark:border-slate-700">
                    SKU
                  </th>
                  <th className={`py-2.5 px-2 ${showStockCol ? 'w-[11%]' : 'w-[18.5%]'} border-r border-slate-200 dark:border-slate-700`}>
                    Nama Produk
                  </th>
                  <th className="py-2.5 px-1.5 w-[3.5%] text-center border-r border-slate-200 dark:border-slate-700">
                    Qty
                  </th>
                  {showStockCol && (
                    <th className="py-2.5 px-2 w-[10%] border-r border-slate-200 dark:border-slate-700">
                      Lokasi &amp; Stok
                    </th>
                  )}
                  <th className="py-2.5 pl-2 pr-3 w-[9.5%] text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="text-xs">
                {shipments.map((s, orderIdx) => {
                  const checked = selectedIds.has(s.id);
                  const courierGrp = classifyInternalCourierGroup(s);
                  const courierLabel = INTERNAL_COURIER_GROUP_LABELS[courierGrp] || 'Lainnya';
                  const st = INTERNAL_REQUEST_STATUS_META[s.wms_status] || INTERNAL_REQUEST_STATUS_META.ready;
                  const cat = categoryMap.get(s.category);
                  const hdr = requestByIdMap.get(s.request_id);
                  const deadline = getDeadlineBadge(hdr?.target_ship_date, s.wms_status);
                  const primaryAction = getPrimaryAction(s);
                  const sjList = Array.from(
                    new Set((s.items || []).map((it) => it.no_sj_dealpos).filter(Boolean))
                  );
                  const hasCatalog = (s.items || []).some(
                    (it) => it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG'
                  );

                  const rawItems = Array.isArray(s.items) ? s.items : [];
                  const isExpanded = expandedIds.has(s.id);
                  const visibleItems = (isExpanded ? rawItems : rawItems.slice(0, 3)).map((it, idx) => ({
                    it,
                    idx,
                  }));
                  const hiddenCount = Math.max(0, rawItems.length - visibleItems.length);
                  const rowsToRender =
                    visibleItems.length > 0
                      ? visibleItems
                      : [
                          {
                            it: {
                              id: 'empty',
                              item_type: 'non_catalog' as const,
                              sku: '',
                              nama_produk: 'Belum Pilih Produk',
                              size: '-',
                              qty: 0,
                              item_status: 'ready' as const,
                            },
                            idx: 0,
                          },
                        ];
                  const rowSpanCount = rowsToRender.length;
                  const isEven = orderIdx % 2 === 1;
                  const stripeBg = checked
                    ? 'bg-indigo-50/50 dark:bg-indigo-950/30'
                    : isEven
                    ? 'bg-slate-50/70 dark:bg-slate-800/25'
                    : 'bg-white dark:bg-slate-900';
                  const stickyNoBg = checked
                    ? 'bg-indigo-50 dark:bg-indigo-950'
                    : isEven
                    ? 'bg-slate-50 dark:bg-slate-800'
                    : 'bg-white dark:bg-slate-900';

                  return rowsToRender.map(({ it, idx }, rowIdx) => {
                    const isFirst = rowIdx === 0;
                    const isLast = rowIdx === rowSpanCount - 1;
                    const info = resolveItem(it);
                    const cleanSku = info.isCatalog ? String(info.sku).trim().toUpperCase() : '';
                    const avail = showStockCol && cleanSku ? stockMap.get(cleanSku) : undefined;
                    const whQty = avail?.warehouseTotalQty;
                    const locLabel =
                      avail?.primaryLokasi && avail.primaryLokasi !== '-'
                        ? avail.primaryLokasi
                        : it.lokasi || '-';
                    const pickProg =
                      showStockCol && info.isCatalog
                        ? pickingProgress.itemStatusMap.get(`${s.shipment_no}::${idx}::${it.sku}`)
                        : undefined;
                    const isEmptyRow = rawItems.length === 0;

                    return (
                      <tr
                        key={`${s.id}-${it.id}-${idx}`}
                        className={`align-top transition-colors hover:bg-indigo-50/30 dark:hover:bg-slate-800/50 ${
                          isFirst
                            ? 'border-t-2 border-t-slate-300 dark:border-t-slate-700'
                            : 'border-t border-t-slate-100 dark:border-t-slate-800/80'
                        } ${stripeBg}`}
                      >
                        {isFirst && (
                          <>
                            {/* 1. No */}
                            <td
                              rowSpan={rowSpanCount}
                              className={`py-2.5 px-2 sticky left-0 z-10 border-r border-slate-200/80 dark:border-slate-800 ${COURIER_LEFT_BORDER_CLASSES[courierGrp]} ${stickyNoBg}`}
                            >
                              <div className="flex flex-col items-start gap-1">
                                {showCheckboxes && (
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => onToggleSelect(s.id)}
                                    className="rounded border-slate-300 text-indigo-600 cursor-pointer"
                                  />
                                )}
                                {s.daily_seq_no ? (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white font-mono text-[10px] font-extrabold leading-none">
                                    #{s.daily_seq_no}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {orderIdx + 1}
                                  </span>
                                )}
                                {s.daily_seq_date && (
                                  <span className="text-[9.5px] font-mono text-slate-400 leading-none">
                                    {s.daily_seq_date.slice(5)}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 2. No. Paket & Kampanye */}
                            <td
                              rowSpan={rowSpanCount}
                              className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => onOpenDetail(s)}
                                    className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline truncate cursor-pointer"
                                  >
                                    {s.shipment_no}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => handleCopy(`no-${s.id}`, s.shipment_no, 'No. Paket', e)}
                                    className="text-slate-400 hover:text-indigo-600 shrink-0 cursor-pointer"
                                    title="Salin No. Paket"
                                  >
                                    {copiedKey === `no-${s.id}` ? (
                                      <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                </div>
                                <div className="font-mono text-[10px] text-slate-500">{s.request_no}</div>
                                {hdr?.title && (
                                  <div className="text-[10.5px] text-slate-600 dark:text-slate-400 line-clamp-1">
                                    {hdr.title}
                                  </div>
                                )}
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {cat && (
                                    <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-bold ${cat.badgeClass}`}>
                                      {cat.shortLabel}
                                    </span>
                                  )}
                                  {s.batch_id && (
                                    <span className="px-1.5 py-0.2 rounded font-mono text-[9.5px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 truncate max-w-full">
                                      {s.batch_id}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* 3. Pengiriman & Inline Resi */}
                            <td
                              rowSpan={rowSpanCount}
                              className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                            >
                              <div className="space-y-1">
                                <span
                                  className={`inline-block px-1.5 py-0.2 rounded border text-[9.5px] font-bold ${COURIER_BADGE_CLASSES[courierGrp]}`}
                                >
                                  {courierLabel}
                                </span>
                                <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                                  {s.courier_name}
                                </div>
                                {editingResiId === s.id ? (
                                  <div className="space-y-1">
                                    <input
                                      ref={inlineResiRef}
                                      type="text"
                                      value={inlineResiVal}
                                      onChange={(e) => setInlineResiVal(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          void commitInlineResi(s, true);
                                        } else if (e.key === 'Escape') {
                                          setEditingResiId(null);
                                        }
                                      }}
                                      placeholder="Scan / ketik resi..."
                                      className="w-full h-7 px-2 rounded-md border-2 border-indigo-500 bg-white dark:bg-slate-900 font-mono text-[10.5px] font-bold text-slate-900 dark:text-white focus:outline-none"
                                    />
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => void commitInlineResi(s, false)}
                                        className="flex-1 h-6 px-2 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <Check className="w-3 h-3 shrink-0" />
                                        <span>Simpan</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingResiId(null)}
                                        className="h-6 px-2 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold cursor-pointer shrink-0"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  </div>
                                ) : savingResiIds.has(s.id) ? (
                                  <div className="inline-flex items-center gap-1 text-[10px] text-indigo-600">
                                    <Loader2 className="w-3 h-3 animate-spin" /> Simpan...
                                  </div>
                                ) : s.tracking_no ? (
                                  <div className="flex items-center gap-1 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => (isAdmin && !isDraftTab ? startInlineResi(s) : undefined)}
                                      className={`font-mono text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400 truncate ${
                                        isAdmin && !isDraftTab ? 'hover:underline cursor-pointer' : ''
                                      }`}
                                      title={isAdmin ? 'Klik untuk ubah resi' : s.tracking_no}
                                    >
                                      {s.tracking_no}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleCopy(`resi-${s.id}`, s.tracking_no, 'Resi', e)}
                                      className="text-slate-400 hover:text-emerald-600 shrink-0 cursor-pointer"
                                    >
                                      {copiedKey === `resi-${s.id}` ? (
                                        <Check className="w-3 h-3 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  </div>
                                ) : isAdmin && !isDraftTab ? (
                                  <button
                                    type="button"
                                    onClick={() => startInlineResi(s)}
                                    className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                  >
                                    + Isi resi
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-400">Belum ada resi</span>
                                )}
                              </div>
                            </td>

                            {/* 4. Waktu */}
                            <td
                              rowSpan={rowSpanCount}
                              className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800 text-[10.5px] text-slate-600 dark:text-slate-400 space-y-1"
                            >
                              <div>{formatShortDate(s.created_at)}</div>
                              {hdr?.target_ship_date && (
                                <div className="font-mono text-[10px] text-slate-500">
                                  Tgt: {hdr.target_ship_date.slice(5)}
                                </div>
                              )}
                              {deadline && (
                                <span
                                  className={`inline-block px-1 py-0.5 rounded text-[9.5px] font-bold leading-tight ${deadline.className}`}
                                >
                                  {deadline.label}
                                </span>
                              )}
                            </td>

                            {/* 5. Status & Dokumen */}
                            <td
                              rowSpan={rowSpanCount}
                              className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800 space-y-1"
                            >
                              <div>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-block ${st.badgeClass}`}>
                                  {s.wms_status === 'draft'
                                    ? rawItems.length > 0
                                      ? 'Siap Kirim'
                                      : 'Belum Lengkap'
                                    : st.label}
                                </span>
                              </div>
                              {renderOrderPickingBadge(s)}
                              {!isDraftTab && (
                                <div className="flex flex-wrap gap-1">
                                  {s.print_flags?.picking_printed_at && (
                                    <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                      Pick ✓
                                    </span>
                                  )}
                                  {s.print_flags?.label_printed_at && (
                                    <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                      A6 ✓
                                    </span>
                                  )}
                                  {s.print_flags?.is_packed && (
                                    <span
                                      title={s.print_flags.packing_no || 'Sudah Packing'}
                                      className="px-1 py-0.2 rounded text-[9px] font-bold bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
                                    >
                                      Packed ✓
                                    </span>
                                  )}
                                </div>
                              )}
                              {!isDraftTab && (
                                <div className="text-[10px]">
                                  {sjList.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={(e) => handleCopy(`sj-${s.id}`, sjList[0] || '', 'SJ DealPOS', e)}
                                      className="font-mono font-semibold text-slate-700 dark:text-slate-300 hover:underline truncate max-w-full cursor-pointer"
                                      title={`SJ DealPOS: ${sjList.join(', ')}`}
                                    >
                                      SJ: {sjList.join(', ')}
                                    </button>
                                  ) : hasCatalog ? (
                                    <button
                                      type="button"
                                      onClick={() => (isAdmin ? onOpenSjSingle(s) : onOpenDetail(s))}
                                      className={`font-semibold text-amber-600 dark:text-amber-400 ${
                                        isAdmin ? 'hover:underline cursor-pointer' : ''
                                      }`}
                                    >
                                      SJ belum diisi
                                    </button>
                                  ) : null}
                                </div>
                              )}
                              {s.wms_status === 'on_hold' && s.stock_issue_note && (
                                <div className="text-[9.5px] font-semibold text-orange-700 dark:text-orange-300 line-clamp-2 flex items-start gap-0.5">
                                  <MessageSquareWarning className="w-3 h-3 shrink-0 mt-0.5" />
                                  <span>{s.stock_issue_note}</span>
                                </div>
                              )}
                              {s.pending_change_request?.status === 'pending' && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[9.5px] font-bold inline-block">
                                  Ada Revisi
                                </span>
                              )}
                              {s.return_notice?.flagged && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 text-[9.5px] font-bold inline-block">
                                  {s.return_notice.status === 'received' ? 'Retur Diterima' : 'Notif Retur'}
                                </span>
                              )}
                            </td>

                            {/* 6. Penerima */}
                            <td
                              rowSpan={rowSpanCount}
                              className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                            >
                              <div className="font-semibold text-slate-900 dark:text-white leading-tight">
                                {s.recipient_name}
                              </div>
                              {s.social_handle && (
                                <div className="text-[10.5px] text-slate-500 truncate">
                                  {s.social_handle}
                                </div>
                              )}
                              <div className="font-mono text-[10.5px] text-slate-500">
                                {s.recipient_phone || '-'}
                              </div>
                              <div className="text-[10px] text-slate-500 line-clamp-2 leading-tight mt-0.5">
                                {s.recipient_address || '-'}
                              </div>
                              {s.package_notes && (
                                <div className="mt-0.5 text-[9.5px] text-pink-700 dark:text-pink-300 line-clamp-1">
                                  Note: {s.package_notes}
                                </div>
                              )}
                            </td>
                          </>
                        )}

                        {/* 7. SKU */}
                        <td className="py-2 px-2 border-r border-slate-200/80 dark:border-slate-800 align-top">
                          {isEmptyRow ? (
                            <span className="text-[10px] text-amber-600 font-semibold">—</span>
                          ) : info.isCatalog ? (
                            <span className="font-mono text-[10.5px] font-bold text-slate-800 dark:text-slate-200 break-all">
                              {info.sku}
                            </span>
                          ) : (
                            <span className="px-1 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[9px] font-bold">
                              NON-JUALAN
                            </span>
                          )}
                        </td>

                        {/* 8. Nama Produk */}
                        <td className="py-2 px-2 border-r border-slate-200/80 dark:border-slate-800 align-top">
                          {isEmptyRow ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 text-[10px] font-bold">
                              Belum Pilih Produk
                            </span>
                          ) : (
                            <div className="space-y-0.5">
                              <div className="text-[11px] font-medium text-slate-900 dark:text-slate-100 leading-tight">
                                {info.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-1">
                                {info.size && (
                                  <span className="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[9.5px] font-bold text-slate-700 dark:text-slate-200">
                                    {info.size}
                                  </span>
                                )}
                                {it.no_sj_dealpos && !isDraftTab && (
                                  <span className="font-mono text-[9px] text-slate-500">
                                    SJ:{it.no_sj_dealpos}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                          {isLast && hiddenCount > 0 && (
                            <button
                              type="button"
                              onClick={(e) => toggleExpand(s.id, e)}
                              className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                              <ChevronDown className="w-3 h-3" /> +{hiddenCount} item lainnya
                            </button>
                          )}
                          {isLast && isExpanded && rawItems.length > 3 && (
                            <button
                              type="button"
                              onClick={(e) => toggleExpand(s.id, e)}
                              className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-500 hover:underline cursor-pointer"
                            >
                              <ChevronUp className="w-3 h-3" /> Ringkas
                            </button>
                          )}
                        </td>

                        {/* 9. Qty */}
                        <td className="py-2 px-1.5 text-center font-mono font-bold text-slate-900 dark:text-white border-r border-slate-200/80 dark:border-slate-800 tabular-nums align-top">
                          {isEmptyRow ? '-' : it.qty}
                        </td>

                        {/* 10. Lokasi & Stok (ADMIN ONLY, 0 BYTE FOR MARKETING) */}
                        {showStockCol && (
                          <td className="py-2 px-2 border-r border-slate-200/80 dark:border-slate-800 align-top">
                            {isEmptyRow || !info.isCatalog ? (
                              <span className="text-[10px] text-slate-400">Non-stok</span>
                            ) : (
                              <div className="space-y-0.5">
                                {avail ? (
                                  <span
                                    className={`inline-block font-mono text-[10px] font-bold px-1.5 py-0.2 rounded border ${
                                      (whQty ?? 0) <= 0 || locLabel === '-'
                                        ? 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                                        : 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {(whQty ?? 0) <= 0 || locLabel === '-'
                                      ? 'Kosong [0]'
                                      : `${locLabel} [${whQty}]`}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-400 font-mono">
                                    {locLabel !== '-' ? locLabel : 'Belum dicek'}
                                  </span>
                                )}
                                {avail && (whQty ?? 0) < it.qty && avail.storeStocks.length > 0 && (
                                  <div className="font-mono text-[9.5px] font-bold text-rose-600 dark:text-rose-400 leading-tight">
                                    {avail.storeStocks
                                      .slice(0, 2)
                                      .map((stInfo) => `${stInfo.store}[${stInfo.qty}]`)
                                      .join(' ')}
                                  </div>
                                )}
                                {pickProg && pickProg.status !== 'untracked' && pickProg.status !== 'non_catalog' && (
                                  <div
                                    className={`text-[9.5px] font-bold ${
                                      pickProg.status === 'picked'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : pickProg.status === 'short'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }`}
                                  >
                                    {pickProg.status === 'picked'
                                      ? '✓ Picked'
                                      : pickProg.status === 'short'
                                      ? `Kurang ${pickProg.shortQty}`
                                      : `${pickProg.pickedQty}/${pickProg.requiredQty}`}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        )}

                        {/* 11. Aksi */}
                        {isFirst && (
                          <td rowSpan={rowSpanCount} className="py-2.5 pl-2 pr-2.5 text-right align-top">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={primaryAction.onClick}
                                className={`h-7 px-2 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                                  primaryAction.primary
                                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs'
                                    : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                                }`}
                              >
                                {primaryAction.icon}
                                <span>{primaryAction.shortLabel}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setActionSheetShipment(s)}
                                className="h-7 w-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                                title="Menu aksi lainnya"
                              >
                                <MoreHorizontal className="w-3.5 h-3.5" />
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
      ) : (
        /* CARD VIEW (SINGLE-ELEVATION NATIVE APP CARDS) */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {shipments.map((s) => {
            const courierGrp = classifyInternalCourierGroup(s);
            const st = INTERNAL_REQUEST_STATUS_META[s.wms_status] || INTERNAL_REQUEST_STATUS_META.ready;
            const cat = categoryMap.get(s.category);
            const hdr = requestByIdMap.get(s.request_id);
            const deadline = getDeadlineBadge(hdr?.target_ship_date, s.wms_status);
            const primaryAction = getPrimaryAction(s);
            const totalPcs = (s.items || []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);

            return (
              <div
                key={s.id}
                className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 ${COURIER_LEFT_BORDER_CLASSES[courierGrp]}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {showCheckboxes && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(s.id)}
                          onChange={() => onToggleSelect(s.id)}
                          className="rounded border-slate-300 text-indigo-600 cursor-pointer"
                        />
                      )}
                      {s.daily_seq_no && (
                        <span className="px-1.5 py-0.2 rounded bg-indigo-600 text-white font-mono text-[10px] font-extrabold">
                          #{s.daily_seq_no}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenDetail(s)}
                        className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {s.shipment_no}
                      </button>
                      {cat && (
                        <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${cat.badgeClass}`}>
                          {cat.shortLabel}
                        </span>
                      )}
                      {deadline && (
                        <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${deadline.className}`}>
                          {deadline.label}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                      {s.recipient_name}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {s.social_handle ? `${s.social_handle} · ` : ''}
                      {s.recipient_phone || '-'}
                    </p>
                  </div>
                  <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${st.badgeClass}`}>
                    {s.wms_status === 'draft' && (s.items?.length || 0) === 0 ? 'Kosong' : st.shortLabel}
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {s.recipient_address || 'Alamat belum diisi'}
                </p>

                <div className="space-y-1 text-[11px] border-t border-slate-100 dark:border-slate-800 pt-2">
                  {(s.items || []).slice(0, 3).map((it, idx) => {
                    const info = resolveItem(it);
                    const avail =
                      showStockCol && info.isCatalog ? stockMap.get(info.sku.toUpperCase()) : undefined;
                    return (
                      <div key={`${s.id}-c-${it.id}-${idx}`} className="flex items-center justify-between gap-2">
                        <span className="truncate text-slate-800 dark:text-slate-200">
                          <b className="font-mono">{it.qty}x</b> {info.name}{' '}
                          {info.size ? <span className="text-slate-500">({info.size})</span> : ''}
                        </span>
                        {showStockCol && avail && (
                          <span
                            className={`font-mono text-[10px] font-bold shrink-0 ${
                              avail.warehouseTotalQty <= 0 ? 'text-rose-600' : 'text-slate-500'
                            }`}
                          >
                            {avail.warehouseTotalQty <= 0
                              ? 'Kosong'
                              : `${avail.primaryLokasi}[${avail.warehouseTotalQty}]`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {(s.items?.length || 0) > 3 && (
                    <div className="text-[10px] text-slate-400">+{(s.items?.length || 0) - 3} item lain</div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-300">
                    {s.courier_name} · <b>{totalPcs} pcs</b>
                    {s.tracking_no ? ` · ${s.tracking_no}` : ''}
                  </span>
                  {renderOrderPickingBadge(s)}
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={primaryAction.onClick}
                    className={`flex-1 h-10 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      primaryAction.primary
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {primaryAction.icon}
                    {primaryAction.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionSheetShipment(s)}
                    className="h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label={`Menu aksi ${s.shipment_no}`}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Action Sheet Terkelompok (Slide-up Mobile / Centered Modal Desktop) */}
      {actionSheetShipment && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setActionSheetShipment(null)}
        >
          <div
            className="w-full sm:max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="min-w-0">
                <div className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                  {actionSheetShipment.shipment_no}
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {actionSheetShipment.recipient_name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActionSheetShipment(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2 space-y-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  const target = actionSheetShipment;
                  setActionSheetShipment(null);
                  onOpenDetail(target);
                }}
                className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
              >
                <Eye className="w-4 h-4 text-slate-500" />
                {actionSheetShipment.wms_status === 'draft' ? 'Lengkapi & Edit Draft' : 'Lihat Detail / Edit'}
              </button>

              {actionSheetShipment.wms_status === 'draft' && (
                <>
                  {(actionSheetShipment.items?.length || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = actionSheetShipment;
                        setActionSheetShipment(null);
                        onSubmitDraftSingle(target);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      Kirim ke Warehouse
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = actionSheetShipment;
                      setActionSheetShipment(null);
                      onDeleteDraftSingle(target);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Hapus Draft
                  </button>
                </>
              )}

              {isAdmin && actionSheetShipment.wms_status !== 'draft' && (
                <>
                  <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Proses Gudang &amp; Dokumen
                  </div>
                  {actionSheetShipment.wms_status !== 'cancelled' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const target = actionSheetShipment;
                          setActionSheetShipment(null);
                          onProcessSingleBatch(target);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Layers className="w-4 h-4 text-indigo-600" />
                        Proses Batch (Picking)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = actionSheetShipment;
                          setActionSheetShipment(null);
                          onPrintSingleLabel(target);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Printer className="w-4 h-4 text-slate-600" />
                        Cetak Label Thermal A6
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = actionSheetShipment;
                          setActionSheetShipment(null);
                          onOpenSjSingle(target);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-amber-600" />
                        Input No. SJ DealPOS
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = actionSheetShipment;
                          setActionSheetShipment(null);
                          startInlineResi(target);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Truck className="w-4 h-4 text-emerald-600" />
                        {actionSheetShipment.tracking_no ? 'Ubah Resi' : 'Input Resi'}
                      </button>
                    </>
                  )}
                  <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Ubah Status
                  </div>
                  {actionSheetShipment.wms_status !== 'delivered' &&
                    actionSheetShipment.wms_status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = actionSheetShipment;
                          setActionSheetShipment(null);
                          onMarkStatus(target, 'delivered', 'Selesai');
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center gap-2.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Tandai Selesai
                      </button>
                    )}
                  {actionSheetShipment.wms_status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = actionSheetShipment;
                        setActionSheetShipment(null);
                        onMarkStatus(target, 'cancelled', 'Batal');
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Ban className="w-4 h-4" />
                      Batalkan Paket
                    </button>
                  )}
                </>
              )}

              {['ready_pickup', 'shipped', 'delivered'].includes(actionSheetShipment.wms_status) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = actionSheetShipment;
                    setActionSheetShipment(null);
                    onOpenReturn(target);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Tandai Akan Diretur / Kembali
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
