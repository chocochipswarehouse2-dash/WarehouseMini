import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Ban,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  MessageCircle,
  MoreHorizontal,
  Package,
  PackageCheck,
  Printer,
  RotateCcw,
  Scissors,
  Store,
  Truck,
  AlertOctagon,
  BellRing,
  Loader2,
  MapPin,
  ChevronDown,
  ChevronUp,
  X,
  ArrowRight,
  Columns2,
  Table as TableIcon,
} from 'lucide-react';
import { ManualShipmentItem, ManualShipmentOrder, ManualCourierGroup, ProductItem } from '../../types';
import {
  OutletContactInfo,
  getValidPersonPicName,
  MANUAL_COURIER_GROUP_LABELS,
  classifyManualCourierGroup,
  ManualSkuAvailabilityInfo,
  ManualPickingProgressResult,
  isMarketplaceFulfillmentItem,
} from '../../services/gasManualShipment';
import {
  hasRealAlterItems,
  hasValidArData,
  isRealAlterItem,
  getItemAlterationSummary,
  getOrderAlterationPhotos,
  isOrderDeliveryFulfilled,
  orderNeedsResi,
} from '../../utils/alterationUtils';
import { lookupProductBySku } from '../../utils/productLookup';
import { isCorruptedColorCodeSize } from '../../utils/sortUtils';
import { StickyTableScrollContainer } from './StickyTableScrollContainer';
import { useWorkspacePane } from '../../contexts/WorkspacePaneContext';
import type { SplitSearchPesananPayload } from '../../utils/splitPaneBridge';

const COURIER_BADGE_CLASSES: Record<ManualCourierGroup, string> = {
  INSTAN:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  SAMEDAY:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  JNE: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  STORE:
    'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  LAINNYA:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const COURIER_LEFT_BORDER_CLASSES: Record<ManualCourierGroup, string> = {
  INSTAN: 'border-l-4 border-l-rose-500',
  SAMEDAY: 'border-l-4 border-l-amber-500',
  JNE: 'border-l-4 border-l-sky-500',
  STORE: 'border-l-4 border-l-purple-500',
  LAINNYA: 'border-l-4 border-l-slate-400',
};

function formatShortSeqDate(ymd?: string): string {
  if (!ymd || ymd.length < 10) return '';
  const parts = ymd.slice(0, 10).split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

export interface RekapOrderViewsProps {
  viewMode: 'table' | 'card';
  filteredOrders: ManualShipmentOrder[];
  directionScopedOrdersCount: number;
  stageTab: string;
  searchTerm: string;
  sortBy: string;
  onChangeSortBy: (updater: (prev: any) => any) => void;
  onShowAllStages: () => void;
  canAction: boolean;
  userIsAdmin: boolean;
  isStoreUser: boolean;
  canViewPickingObstacles?: boolean;
  selectedOrders: Set<string>;
  isAllFilteredSelected: boolean;
  isSomeFilteredSelected: boolean;
  onToggleSelectAllFiltered: () => void;
  onToggleSelectOrder: (key: string) => void;
  getOrderKey: (o: ManualShipmentOrder) => string;
  productCatalog: ProductItem[];
  outlets: Array<{ id?: string; nama: string; kode?: string; no_wa?: string }>;
  copiedSj: string | null;
  copiedResi: string | null;
  copiedOrderNo?: string | null;
  onCopySj: (sj: string) => void;
  onCopyResi: (orderNo: string, resi: string) => void;
  onCopyOrderNo?: (orderNo: string) => void;
  onSaveInlineResi?: (order: ManualShipmentOrder, newResi: string) => Promise<boolean>;
  // Batch sequence & live stock/picking maps
  seqEstimateMap: Map<string, number>;
  stockMap: Map<string, ManualSkuAvailabilityInfo>;
  pickingProgress: ManualPickingProgressResult;
  // Predicates & metadata helpers
  getOrderStatusBadgeInfo: (o: ManualShipmentOrder) => { label: string; badgeClass: string };
  isOrderIncomingFulfillment: (o: ManualShipmentOrder) => boolean;
  isStoreFulfilledItem: (o: ManualShipmentOrder, it: ManualShipmentItem) => boolean;
  isStoreItemReceived: (o: ManualShipmentOrder, it: ManualShipmentItem) => boolean;
  isOrderMenungguPickup?: (o: ManualShipmentOrder) => boolean;
  getOrderPackingInfo?: (o: ManualShipmentOrder) => {
    packing_no?: string;
    packed_at?: string;
    packed_by?: string;
    packing_station?: string;
  } | null;
  isOrderSelesai: (o: ManualShipmentOrder) => boolean;
  isKirimKeStore: (o: ManualShipmentOrder) => boolean;
  isOrderSentToWarehouse: (o: ManualShipmentOrder) => boolean;
  isOrderEligibleKirimKeGudang: (o: ManualShipmentOrder) => boolean;
  hasPendingStoreFulfillment?: (o: ManualShipmentOrder) => boolean;
  sendingReminderOrderKey?: string | null;
  isEligibleForSjStruk: (o: ManualShipmentOrder) => boolean;
  getValidItemSjDealpos: (o: ManualShipmentOrder, it: any) => string;
  // Action callbacks
  onOpenDetail: (o: ManualShipmentOrder) => void;
  onOpenActionSheet: (o: ManualShipmentOrder) => void;
  onKirimKeGudang: (o: ManualShipmentOrder) => void;
  onReceiveAllStoreItems?: (o: ManualShipmentOrder) => void;
  onSendStoreReminder?: (o: ManualShipmentOrder) => void;
  onProcessSingleOrderBatch?: (o: ManualShipmentOrder) => void;
  onProcessSingleOrder?: (o: ManualShipmentOrder) => void;
  onPrintLabel: (o: ManualShipmentOrder) => void;
  onPrintPicking: (o: ManualShipmentOrder) => void;
  onPrintSjStruk: (o: ManualShipmentOrder) => void;
  onInputResi: (o: ManualShipmentOrder) => void;
  onWaCustomer: (o: ManualShipmentOrder) => void;
  onInputSjDealpos: (o: ManualShipmentOrder, existingSj: string) => void;
  onOpenJadwal: (o: ManualShipmentOrder) => void;
  onToggleStoreItemReceived: (o: ManualShipmentOrder, it: ManualShipmentItem, idx: number, received: boolean) => void;
  onMarkItemSold: (o: ManualShipmentOrder, it: ManualShipmentItem) => void;
  onRestoreSoldItem: (o: ManualShipmentOrder, it: ManualShipmentItem) => void;
  onRestoreCancelledOrder?: (o: ManualShipmentOrder) => void;
  onPreviewPhoto?: (url: string, photos?: string[]) => void;
  splitJneContext?: SplitSearchPesananPayload | null;
  onSendOrderNoToJne?: (orderNo: string) => void;
}

interface PrimaryActionMeta {
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  variant: 'primary' | 'secondary' | 'success';
  disabled?: boolean;
  onClick: () => void;
}

export const RekapOrderViews: React.FC<RekapOrderViewsProps> = ({
  viewMode,
  filteredOrders,
  directionScopedOrdersCount,
  stageTab,
  searchTerm,
  sortBy,
  onChangeSortBy,
  onShowAllStages,
  canAction,
  userIsAdmin,
  isStoreUser,
  canViewPickingObstacles = !isStoreUser && userIsAdmin,
  selectedOrders,
  isAllFilteredSelected,
  isSomeFilteredSelected,
  onToggleSelectAllFiltered,
  onToggleSelectOrder,
  getOrderKey,
  productCatalog,
  outlets,
  copiedSj,
  copiedResi,
  copiedOrderNo,
  onCopySj,
  onCopyResi,
  onCopyOrderNo,
  onSaveInlineResi,
  seqEstimateMap,
  stockMap,
  pickingProgress,
  getOrderStatusBadgeInfo,
  isOrderIncomingFulfillment,
  isStoreFulfilledItem,
  isStoreItemReceived,
  isOrderMenungguPickup,
  getOrderPackingInfo,
  isOrderSelesai,
  isKirimKeStore,
  isOrderSentToWarehouse,
  isOrderEligibleKirimKeGudang,
  hasPendingStoreFulfillment,
  sendingReminderOrderKey,
  isEligibleForSjStruk,
  getValidItemSjDealpos,
  onOpenDetail,
  onOpenActionSheet,
  onKirimKeGudang,
  onReceiveAllStoreItems,
  onSendStoreReminder,
  onPrintLabel,
  onPrintPicking,
  onPrintSjStruk,
  onInputResi,
  onWaCustomer,
  onInputSjDealpos,
  onOpenJadwal,
  onToggleStoreItemReceived,
  onMarkItemSold,
  onRestoreSoldItem,
  onRestoreCancelledOrder,
  onPreviewPhoto,
  splitJneContext,
  onSendOrderNoToJne,
}) => {
  const { isCompactPane, isUltraCompactPane } = useWorkspacePane();
  const [forceWideTableInSplit, setForceWideTableInSplit] = useState<boolean>(false);
  const [expandedOrderKeys, setExpandedOrderKeys] = useState<Set<string>>(new Set());
  const [editingResiKey, setEditingResiKey] = useState<string | null>(null);
  const [inlineResiValue, setInlineResiValue] = useState<string>('');
  const [savingResiKeys, setSavingResiKeys] = useState<Set<string>>(new Set());
  const [savedFlashResiKeys, setSavedFlashResiKeys] = useState<Set<string>>(new Set());
  const inlineResiInputRef = useRef<HTMLInputElement | null>(null);
  const showLokasiColumn = stageTab !== 'selesai' && stageTab !== 'batal';

  useEffect(() => {
    if (!editingResiKey) return;
    const rafId = requestAnimationFrame(() => {
      inlineResiInputRef.current?.focus();
      inlineResiInputRef.current?.select();
    });
    return () => cancelAnimationFrame(rafId);
  }, [editingResiKey]);

  const startInlineEditResi = (order: ManualShipmentOrder, prefillValue?: string) => {
    setEditingResiKey(getOrderKey(order));
    setInlineResiValue(prefillValue !== undefined ? prefillValue : order.no_resi || '');
  };

  const commitInlineResi = async (order: ManualShipmentOrder, advanceNext: boolean = false) => {
    const key = getOrderKey(order);
    const trimmed = inlineResiValue.trim();
    const prevResi = (order.no_resi || '').trim();

    let nextOrderToEdit: ManualShipmentOrder | null = null;
    if (advanceNext) {
      const currIdx = filteredOrders.findIndex((o) => getOrderKey(o) === key);
      if (currIdx !== -1) {
        for (let i = currIdx + 1; i < filteredOrders.length; i++) {
          const candidate = filteredOrders[i];
          if (!isKirimKeStore(candidate) && candidate.status !== 'batal') {
            nextOrderToEdit = candidate;
            break;
          }
        }
      }
    }

    if (nextOrderToEdit) {
      setEditingResiKey(getOrderKey(nextOrderToEdit));
      setInlineResiValue(nextOrderToEdit.no_resi || '');
    } else {
      setEditingResiKey(null);
    }

    if (!trimmed || trimmed === prevResi || !onSaveInlineResi) {
      return;
    }

    setSavingResiKeys((prev) => new Set(prev).add(key));
    try {
      const ok = await onSaveInlineResi(order, trimmed);
      if (ok) {
        setSavedFlashResiKeys((prev) => new Set(prev).add(key));
        setTimeout(() => {
          setSavedFlashResiKeys((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }, 2200);
      }
    } finally {
      setSavingResiKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const toggleExpandItems = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedOrderKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const resolveItemDisplay = (it: ManualShipmentItem) => {
    const cleanSku = String(it.sku || '').trim().toUpperCase();
    const isPlaceholderSku =
      !cleanSku ||
      cleanSku === '-' ||
      cleanSku === 'ALTER-REPAIR' ||
      cleanSku === 'NON-SKU' ||
      cleanSku === 'PRODUK-LAMA';
    const candidateFromName =
      isPlaceholderSku && /^[A-Z0-9_-]{5,24}$/i.test(String(it.nama_produk || '').trim())
        ? String(it.nama_produk || '').trim().toUpperCase()
        : '';
    const master = !isPlaceholderSku
      ? lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size)
      : candidateFromName
      ? lookupProductBySku(candidateFromName, productCatalog)
      : null;
    const effectiveSku = master && master.found ? master.sku : it.sku || '-';
    const effectiveName = master && master.found ? master.nama_produk : it.nama_produk || it.sku || '-';
    const effectiveSize =
      master && master.found
        ? master.size || ''
        : !isCorruptedColorCodeSize(cleanSku, it.size) && it.size
        ? it.size
        : '';
    return { effectiveSku, effectiveName, effectiveSize };
  };

  const getOrderMktSjMeta = (order: ManualShipmentOrder) => {
    const mktItems = (order.items || []).filter((it) => isMarketplaceFulfillmentItem(it));
    const sjList = Array.from(new Set(mktItems.map((it) => getValidItemSjDealpos(order, it)).filter(Boolean)));
    const missingCount = mktItems.filter((it) => !getValidItemSjDealpos(order, it)).length;
    return { mktItems, sjList, missingCount };
  };

  const isOrderAllItemsSoldOut = (order: ManualShipmentOrder): boolean => {
    const items = order.items || [];
    return (
      order.status !== 'batal' &&
      !isOrderSelesai(order) &&
      items.length > 0 &&
      items.some((it) => it.item_status === 'sold_out') &&
      items.every((it) => it.item_status === 'sold_out' || it.item_status === 'cancelled')
    );
  };

  // Single clear contextual primary CTA per order
  const getPrimaryAction = (order: ManualShipmentOrder): PrimaryActionMeta => {
    const orderKey = getOrderKey(order);
    const isSendingReminder = sendingReminderOrderKey === orderKey;
    const hasPendingStore = Boolean(hasPendingStoreFulfillment?.(order));
    const sentToWh = isOrderSentToWarehouse(order);
    const allSoldOut = isOrderAllItemsSoldOut(order);

    if (order.status === 'batal') {
      if (!isStoreUser && userIsAdmin && onRestoreCancelledOrder) {
        return {
          label: 'Pulihkan Pesanan',
          shortLabel: 'Pulihkan',
          icon: <RotateCcw className="w-3.5 h-3.5 shrink-0" />,
          variant: 'secondary',
          onClick: () => onRestoreCancelledOrder(order),
        };
      }
      return {
        label: 'Lihat Detail',
        shortLabel: 'Detail',
        icon: <Eye className="w-3.5 h-3.5 shrink-0" />,
        variant: 'secondary',
        onClick: () => onOpenDetail(order),
      };
    }

    if (!isStoreUser && allSoldOut) {
      return {
        label: 'Lihat Detail',
        shortLabel: 'Detail',
        icon: <Eye className="w-3.5 h-3.5 shrink-0" />,
        variant: 'secondary',
        onClick: () => onOpenDetail(order),
      };
    }
      // STRICT ROLE: "Kirim ke Gudang" HANYA untuk Store (bukan Admin)
      if (isStoreUser && isOrderEligibleKirimKeGudang(order) && !sentToWh) {
        return {
          label: 'Kirim ke Gudang',
          shortLabel: 'Kirim WH',
          icon: <Truck className="w-3.5 h-3.5 shrink-0" />,
          variant: 'primary',
          onClick: () => onKirimKeGudang(order),
        };
      }
      // STRICT ROLE: Admin Gudang melihat tombol Terima Barang Store (jika store sudah kirim) atau Reminder Store (jika belum kirim)
      if (!isStoreUser && userIsAdmin && hasPendingStore) {
        if (sentToWh && onReceiveAllStoreItems) {
          return {
            label: 'Terima Barang',
            shortLabel: 'Terima WH',
            icon: <PackageCheck className="w-3.5 h-3.5 shrink-0" />,
            variant: 'primary',
            onClick: () => onReceiveAllStoreItems(order),
          };
        }
        if (!sentToWh && onSendStoreReminder) {
          return {
            label: isSendingReminder ? 'Mengirim...' : 'Reminder Store',
            shortLabel: isSendingReminder ? 'Kirim...' : 'Reminder',
            icon: isSendingReminder ? (
              <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
            ) : (
              <BellRing className="w-3.5 h-3.5 shrink-0" />
            ),
            variant: 'primary',
            disabled: isSendingReminder,
            onClick: () => onSendStoreReminder(order),
          };
        }
      }
      if (!isStoreUser) {
        const isPackedReady = Boolean(isOrderMenungguPickup?.(order));
        const needsResi = orderNeedsResi(order);
        const deliveryFulfilled = isOrderDeliveryFulfilled(order);
        if (isPackedReady && userIsAdmin && needsResi && !deliveryFulfilled) {
          return {
            label: 'Input Resi',
            shortLabel: 'Input Resi',
            icon: <Truck className="w-3.5 h-3.5 shrink-0" />,
            variant: 'primary',
            onClick: () => (onSaveInlineResi ? startInlineEditResi(order) : onInputResi(order)),
          };
        }
        if (isPackedReady && userIsAdmin && !needsResi && !deliveryFulfilled) {
          return {
            label: 'Atur Jadwal',
            shortLabel: 'Jadwal',
            icon: <Calendar className="w-3.5 h-3.5 shrink-0" />,
            variant: 'primary',
            onClick: () => onOpenJadwal(order),
          };
        }
        if (!order.is_picking_printed) {
          return {
            label: 'Cetak Picking A4',
            shortLabel: 'Picking A4',
            icon: <Printer className="w-3.5 h-3.5 shrink-0" />,
            variant: 'primary',
            onClick: () => onPrintPicking(order),
          };
        }
        if (!order.is_label_printed) {
          return {
            label: 'Cetak Label A6',
            shortLabel: 'Label A6',
            icon: <Printer className="w-3.5 h-3.5 shrink-0" />,
            variant: 'primary',
            onClick: () => onPrintLabel(order),
          };
        }
        if (userIsAdmin && !deliveryFulfilled && (!isKirimKeStore(order) || needsResi)) {
          return {
            label: 'Input Resi',
            shortLabel: 'Input Resi',
            icon: <Truck className="w-3.5 h-3.5 shrink-0" />,
            variant: 'primary',
            onClick: () => (onSaveInlineResi ? startInlineEditResi(order) : onInputResi(order)),
          };
        }
        if (userIsAdmin && isKirimKeStore(order) && !needsResi && !deliveryFulfilled) {
          return {
            label: 'Atur Jadwal',
            shortLabel: 'Jadwal',
            icon: <Calendar className="w-3.5 h-3.5 shrink-0" />,
            variant: 'primary',
            onClick: () => onOpenJadwal(order),
          };
        }
      }
      if (order.no_resi) {
        return {
          label: 'WA Customer',
          shortLabel: 'WA Resi',
          icon: <MessageCircle className="w-3.5 h-3.5 shrink-0" />,
          variant: 'success',
          onClick: () => onWaCustomer(order),
        };
      }
      if (isStoreUser && isEligibleForSjStruk(order)) {
        return {
          label: 'Cetak SJ Struk',
          shortLabel: 'SJ Struk',
          icon: <Printer className="w-3.5 h-3.5 shrink-0" />,
          variant: 'secondary',
          onClick: () => onPrintSjStruk(order),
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

  const renderOrderPickingBadge = (order: ManualShipmentOrder) => {
    if (!canViewPickingObstacles || isStoreUser || order.status === 'batal') return null;
    const key = String(order.no_pesanan || order.id || '').trim();
    const prog = pickingProgress.orderStatusMap.get(key);
    const isPackedReady = Boolean(isOrderMenungguPickup?.(order));

    if (prog?.status === 'picked') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700 inline-block">
          ✓ Picked Lengkap
        </span>
      );
    }

    if (isPackedReady) {
      const hasActiveWarehouseItems = (order.items || []).some(
        (it) =>
          isMarketplaceFulfillmentItem(it) &&
          it.item_status !== 'sold_out' &&
          it.item_status !== 'cancelled'
      );
      if (hasActiveWarehouseItems) {
        return (
          <span
            title="Seluruh item sudah diverifikasi pada Scan Packing Universal"
            className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700 inline-block"
          >
            ✓ Picked (Sudah Packing)
          </span>
        );
      }
      return null;
    }

    if (!prog || prog.status === 'store_only' || prog.status === 'untracked') return null;
    if (prog.status === 'short') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-600 text-white border border-rose-600 inline-block">
          Short Pick (Kurang {prog.shortQty})
        </span>
      );
    }
    if (prog.status === 'waiting_blok_f') {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700 inline-block">
          Menunggu Blok F ({prog.pickedQty}/{prog.requiredQty})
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
          Tidak ada pesanan yang cocok dengan pencarian &ldquo;{searchTerm}&rdquo;.
        </p>
      ) : directionScopedOrdersCount > 0 && stageTab !== 'semua' ? (
        <div className="space-y-2.5 max-w-sm mx-auto">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Tidak ada pesanan pada tahap{' '}
            <strong className="text-slate-800 dark:text-white">
              {stageTab === 'baru'
                ? 'Pesanan Baru'
                : stageTab === 'diproses'
                ? 'Sedang Diproses'
                : stageTab === 'menunggu_pickup'
                ? 'Menunggu Pickup/Drop'
                : stageTab === 'batal'
                ? 'Dibatalkan'
                : 'Selesai'}
            </strong>
            . Tersedia <strong>{directionScopedOrdersCount} pesanan</strong> di tahap lainnya.
          </p>
          <button
            type="button"
            onClick={onShowAllStages}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Tampilkan Semua ({directionScopedOrdersCount})
          </button>
        </div>
      ) : (
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Belum ada data pesanan pada tampilan ini.
        </p>
      )}
    </div>
  );

  // =========================================================================
  // VIEW MODE 1: TABEL (12-Column Marketplace Style on Desktop + Mobile Compact)
  // =========================================================================
  if (viewMode === 'table') {
    if (filteredOrders.length === 0) {
      return renderEmptyState();
    }

    return (
      <div className="bg-white dark:bg-slate-900">
        {/* MOBILE NATIVE COMPACT LIST-TABLE (< 768px) — ZERO HORIZONTAL SCROLL */}
        <div className="md:hidden divide-y divide-slate-200/80 dark:divide-slate-800">
          {canAction && (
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
          )}

          {filteredOrders.map((order) => {
            const key = getOrderKey(order);
            const badgeInfo = getOrderStatusBadgeInfo(order);
            const totalPcs = (order.items || []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
            const firstItem = (order.items || [])[0];
            const firstItemName = firstItem ? resolveItemDisplay(firstItem).effectiveName : '-';
            const extraItemsCount = Math.max(0, (order.items || []).length - 1);
            const hasAlter = hasRealAlterItems(order);
            const seqNo = order.daily_seq_no || seqEstimateMap.get(key);
            const courierGroup = classifyManualCourierGroup(order);
            const needKirimWh =
              isStoreUser &&
              order.status !== 'batal' &&
              isOrderEligibleKirimKeGudang(order) &&
              !isOrderSentToWarehouse(order);
            const adminPendingStore =
              !isStoreUser &&
              userIsAdmin &&
              order.status !== 'batal' &&
              Boolean(hasPendingStoreFulfillment?.(order));
            const adminStoreSent = adminPendingStore && isOrderSentToWarehouse(order);
            const { mktItems, sjList } = getOrderMktSjMeta(order);
            const isSelected = selectedOrders.has(key);

            return (
              <div
                key={key}
                onClick={() => onOpenDetail(order)}
                className={`px-2.5 py-2.5 flex items-start gap-2 transition-colors active:bg-slate-100/80 dark:active:bg-slate-800/70 cursor-pointer ${
                  COURIER_LEFT_BORDER_CLASSES[courierGroup]
                } ${isSelected ? 'bg-indigo-50/50 dark:bg-indigo-950/25' : ''}`}
              >
                {canAction && (
                  <div
                    className="pt-0.5 pr-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelectOrder(key)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </div>
                )}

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
                        {order.nama_tujuan || '-'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isOrderAllItemsSoldOut(order) && (
                        <span
                          title="Semua item Sold Out — menunggu konfirmasi ganti produk atau pengajuan batal"
                          className="px-1.5 py-0.5 text-[9.5px] font-bold rounded-md border bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 shrink-0"
                        >
                          Semua Sold
                        </span>
                      )}
                      <span
                        className={`px-1.5 py-0.5 text-[9.5px] font-bold rounded-md border shrink-0 ${badgeInfo.badgeClass}`}
                      >
                        {badgeInfo.label}
                      </span>
                    </div>
                  </div>

                  {/* Line 2: Order ID · Batch · Store · Pcs · Kurir */}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap leading-tight">
                    <span className="inline-flex items-center gap-0.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      <span>#{order.no_pesanan}</span>
                      {onCopyOrderNo && order.no_pesanan && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopyOrderNo(order.no_pesanan!);
                          }}
                          title="Salin No. Pesanan"
                          className="p-0.5 rounded text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer shrink-0"
                        >
                          {copiedOrderNo === order.no_pesanan ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </span>
                    {order.batch_id && (
                      <>
                        <span>·</span>
                        <span className="font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                          {order.batch_id}
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span className="truncate max-w-[115px] font-medium text-slate-700 dark:text-slate-300">
                      {order.nama_pengirim || '-'}
                    </span>
                    <span>·</span>
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                      {totalPcs} pcs
                    </span>
                    {order.jasa_kirim && (
                      <>
                        <span>·</span>
                        <span className="truncate max-w-[95px]">{order.jasa_kirim}</span>
                      </>
                    )}
                  </div>

                  {/* Line 3: First item + compact status chips */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                      {firstItemName}
                      {extraItemsCount > 0 ? ` +${extraItemsCount} item` : ''}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {renderOrderPickingBadge(order)}
                      {hasAlter && (
                        <span className="text-[9.5px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 px-1.5 py-0.5 rounded">
                          Alter
                        </span>
                      )}
                      {needKirimWh && (
                        <span className="text-[9.5px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded">
                          Kirim WH
                        </span>
                      )}
                      {adminPendingStore && (
                        <span
                          className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                            adminStoreSent
                              ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60'
                              : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60'
                          }`}
                        >
                          {adminStoreSent ? 'Terima WH' : 'Tunggu Store'}
                        </span>
                      )}
                      {order.no_resi ? (
                        <span className="text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded">
                          Resi ✓
                        </span>
                      ) : mktItems.length > 0 && sjList.length > 0 ? (
                        <span className="text-[9.5px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          SJ ✓
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Line 4 (Alteration/Repair preview + clickable photo badge on mobile) */}
                  {hasAlter && (() => {
                    const firstAlterSummary = getItemAlterationSummary(order, order.items?.[0]);
                    const mobilePhotos = getOrderAlterationPhotos(order);
                    if (!firstAlterSummary.combinedInstruction && mobilePhotos.length === 0) return null;
                    return (
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[10.5px]">
                        <div className="flex items-center gap-1 min-w-0 text-rose-700 dark:text-rose-300 font-medium">
                          <Scissors className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {firstAlterSummary.combinedInstruction || 'Perlu Alterasi / Repair'}
                          </span>
                        </div>
                        {mobilePhotos.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onPreviewPhoto) onPreviewPhoto(mobilePhotos[0], mobilePhotos);
                              else onOpenDetail(order);
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70 font-semibold text-[10px] shrink-0 cursor-pointer"
                          >
                            <Camera className="w-3 h-3" />
                            <span>{mobilePhotos.length} Foto</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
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

        {/* DESKTOP SPLIT-PANE OPERATIONAL LIST (Default when Split Pane width < 1040px) */}
        {isCompactPane && !forceWideTableInSplit && (
          <div className="hidden md:block">
            <div className="px-3 py-1.5 bg-slate-50/95 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] sticky top-0 z-10">
              <div className="flex items-center gap-2.5 min-w-0">
                {canAction && (
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      ref={(el) => {
                        if (el) el.indeterminate = isSomeFilteredSelected;
                      }}
                      checked={isAllFilteredSelected}
                      onChange={onToggleSelectAllFiltered}
                      className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <span>Pilih Semua ({filteredOrders.length})</span>
                  </label>
                )}
              </div>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setForceWideTableInSplit(false)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-2xs cursor-pointer"
                >
                  <Columns2 className="w-3 h-3 shrink-0" />
                  <span>Ringkas Split</span>
                </button>
                <button
                  type="button"
                  onClick={() => setForceWideTableInSplit(true)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <TableIcon className="w-3 h-3 shrink-0" />
                  <span>Tabel 12-Kolom</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredOrders.map((order) => {
                const key = getOrderKey(order);
                const checked = selectedOrders.has(key);
                const seqNo = order.daily_seq_no || seqEstimateMap.get(key);
                const courierGroup = classifyManualCourierGroup(order);
                const courierLabel = MANUAL_COURIER_GROUP_LABELS[courierGroup] || 'Lainnya';
                const badgeInfo = getOrderStatusBadgeInfo(order);
                const primaryAction = getPrimaryAction(order);
                const pic = getValidPersonPicName(
                  order.pic_store ||
                    order.alteration_repair_data?.pic_pemohon ||
                    order.alteration_repair_data?.pic_kirim_store,
                  order.nama_pengirim,
                  outlets
                );
                const { mktItems, sjList, missingCount } = getOrderMktSjMeta(order);
                const rawItems = Array.isArray(order.items) && order.items.length > 0 ? order.items : [];
                const isExpanded = expandedOrderKeys.has(key);
                const visibleItems = isExpanded ? rawItems : rawItems.slice(0, 3);
                const hiddenCount = Math.max(0, rawItems.length - visibleItems.length);
                const packInfo = getOrderPackingInfo?.(order);
                const packTime = packInfo?.packed_at
                  ? new Date(packInfo.packed_at).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '';
                const orderCreatedStr = order.created_at
                  ? new Date(order.created_at).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '-';
                const orderKeyForPicking = String(order.no_pesanan || order.id || '').trim();
                const isEditingThisResi = editingResiKey === key;
                const isSavingThisResi = savingResiKeys.has(key);
                const isSavedFlashThisResi = savedFlashResiKeys.has(key);
                const isJadwalStoreRow = Boolean(
                  order.tgl_jadwal_kirim_store ||
                    (isKirimKeStore(order) && !orderNeedsResi(order) && !order.no_resi)
                );

                return (
                  <div
                    key={key}
                    className={`px-3 py-2.5 space-y-2 transition-colors ${COURIER_LEFT_BORDER_CLASSES[courierGroup]} ${
                      checked
                        ? 'bg-indigo-50/45 dark:bg-indigo-950/25'
                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/35'
                    }`}
                  >
                    {/* Top Strip: Seq + Full Order No + Store + Courier + Stage + Picking */}
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {canAction && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleSelectOrder(key)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                          />
                        )}
                        {seqNo && (
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[10.5px] font-extrabold leading-none shrink-0 ${
                              order.daily_seq_no
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            #{seqNo}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenDetail(order)}
                          className="font-mono text-xs font-extrabold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer whitespace-nowrap"
                        >
                          #{order.no_pesanan}
                        </button>
                        {onCopyOrderNo && order.no_pesanan && (
                          <button
                            type="button"
                            onClick={() => onCopyOrderNo(order.no_pesanan!)}
                            title="Salin No. Pesanan"
                            className="p-0.5 rounded text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                          >
                            {copiedOrderNo === order.no_pesanan ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        )}
                        {order.batch_id && (
                          <span className="font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                            {order.batch_id}
                          </span>
                        )}
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[160px]">
                          {order.nama_pengirim || '-'}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border whitespace-nowrap ${COURIER_BADGE_CLASSES[courierGroup]}`}>
                          {courierLabel}
                        </span>
                        <span className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                          {order.jasa_kirim || ''}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${badgeInfo.badgeClass}`}>
                          {badgeInfo.label}
                        </span>
                        {renderOrderPickingBadge(order)}
                        {packInfo && order.status !== 'batal' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70 whitespace-nowrap">
                            <PackageCheck className="w-2.5 h-2.5 shrink-0" />
                            <span>Packing{packTime ? ` ${packTime}` : ''}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Middle Strip: Customer & Items */}
                    <div className="grid grid-cols-1 @[520px]:grid-cols-12 gap-2 text-xs">
                      <div className="@[520px]:col-span-5 min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(order)}
                            className="font-bold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 text-left cursor-pointer"
                          >
                            {order.nama_tujuan || '-'}
                          </button>
                          {order.no_telp_tujuan && (
                            <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                              {order.no_telp_tujuan}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-slate-500 dark:text-slate-400">
                          <span>{orderCreatedStr}</span>
                          <span>·</span>
                          <span>PIC: {pic || 'Belum diisi'}</span>
                          {order.no_transaksi_pengirim && order.no_transaksi_pengirim.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="font-mono">DPOS: {order.no_transaksi_pengirim.join(', ')}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="@[520px]:col-span-7 min-w-0 space-y-1">
                        {visibleItems.map((it, idx) => {
                          const { effectiveSku, effectiveName, effectiveSize } = resolveItemDisplay(it);
                          const cleanSku = String(effectiveSku || it.sku || '').trim().toUpperCase();
                          const isStoreItem = isStoreFulfilledItem(order, it);
                          const isReceived = isStoreItemReceived(order, it);
                          const avail = !isStoreItem && cleanSku ? stockMap.get(cleanSku) : undefined;
                          const lokasiLabel =
                            avail?.primaryLokasi && avail.primaryLokasi !== '-'
                              ? avail.primaryLokasi
                              : it.lokasi || '-';
                          const pickKey = `${orderKeyForPicking}::${idx}::${it.sku}`;
                          const pickProg = !isStoreItem ? pickingProgress.itemStatusMap.get(pickKey) : undefined;
                          const itemAlter = getItemAlterationSummary(order, it);

                          return (
                            <div
                              key={`${key}-split-item-${idx}`}
                              className="flex items-start justify-between gap-2 text-[11px] bg-slate-50/80 dark:bg-slate-800/50 rounded-lg px-2 py-1 border border-slate-100 dark:border-slate-800"
                            >
                              <div className="min-w-0 flex-1 leading-snug">
                                <div className="flex items-baseline gap-1.5 flex-wrap">
                                  <span className="font-mono text-[10.5px] font-bold text-slate-700 dark:text-slate-200">
                                    {effectiveSku || '-'}
                                  </span>
                                  <span className={it.item_status === 'sold_out' ? 'line-through text-slate-400' : 'font-medium text-slate-800 dark:text-slate-100'}>
                                    {effectiveName}
                                    {effectiveSize && effectiveSize !== 'ALL' && effectiveSize !== '-' ? ` (${effectiveSize})` : ''}
                                  </span>
                                  <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                                    ×{it.qty}
                                  </span>
                                </div>
                                {(itemAlter.isAlter || itemAlter.combinedInstruction) && (
                                  <div className="text-[10px] text-rose-600 dark:text-rose-400 flex items-center gap-1 mt-0.5">
                                    <Scissors className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{itemAlter.combinedInstruction || 'Perlu Alterasi'}</span>
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {isStoreItem ? (
                                  <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800 whitespace-nowrap">
                                    {isReceived ? 'Store ✓ WH' : `Store: ${it.fulfillment || 'Toko'}`}
                                  </span>
                                ) : showLokasiColumn && order.status !== 'batal' && !isOrderSelesai(order) ? (
                                  pickProg?.status === 'picked' ? (
                                    <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 whitespace-nowrap">
                                      ✓ Picked
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 whitespace-nowrap">
                                      {lokasiLabel && lokasiLabel !== '-' ? `Rak ${lokasiLabel}` : 'GUDANG'}
                                    </span>
                                  )
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                        {rawItems.length > 3 && (
                          <button
                            type="button"
                            onClick={(e) => toggleExpandItems(key, e)}
                            className="inline-flex items-center gap-1 text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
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
                      </div>
                    </div>

                    {/* Bottom FULL-WIDTH Document (Resi + SJ) & Action Strip — ZERO Crushing */}
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      {/* Resi / Jadwal Zone */}
                      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                        {isJadwalStoreRow ? (
                          <div className="inline-flex items-center gap-1.5 text-[11px]">
                            <span className="text-[10px] font-semibold uppercase text-slate-400">Jadwal Store:</span>
                            <span className={order.tgl_jadwal_kirim_store ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'font-medium text-amber-600 dark:text-amber-400'}>
                              {order.tgl_jadwal_kirim_store || 'Belum diatur'}
                            </span>
                            {userIsAdmin && (
                              <button
                                type="button"
                                onClick={() => onOpenJadwal(order)}
                                className="text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                {order.tgl_jadwal_kirim_store ? 'Ubah' : '+ Atur'}
                              </button>
                            )}
                          </div>
                        ) : userIsAdmin && isEditingThisResi ? (
                          <div className="flex flex-wrap items-center gap-1.5 w-full max-w-[440px]">
                            <input
                              ref={inlineResiInputRef}
                              type="text"
                              value={inlineResiValue}
                              onChange={(e) => setInlineResiValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void commitInlineResi(order, !e.shiftKey);
                                } else if (e.key === 'Escape') {
                                  setEditingResiKey(null);
                                }
                              }}
                              placeholder="Ketik / scan nomor resi lengkap..."
                              className="flex-1 min-w-[190px] h-8 px-2.5 rounded-lg text-xs font-mono font-bold bg-white dark:bg-slate-900 border-2 border-indigo-500 text-slate-900 dark:text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void commitInlineResi(order, false)}
                              className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Simpan</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingResiKey(null)}
                              className="h-8 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold shrink-0 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : order.no_resi ? (
                          <div className="inline-flex items-center gap-1.5 text-[11px]">
                            <span className="text-[10px] font-semibold uppercase text-slate-400">Resi:</span>
                            {userIsAdmin && onSaveInlineResi ? (
                              <button
                                type="button"
                                onClick={() => startInlineEditResi(order)}
                                className="font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                title="Klik untuk ubah nomor resi"
                              >
                                {order.no_resi}
                              </button>
                            ) : (
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                {order.no_resi}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onCopyResi(order.no_pesanan || '', order.no_resi || '')}
                              className="text-slate-400 hover:text-emerald-600 cursor-pointer shrink-0"
                              title="Salin No. Resi"
                            >
                              {copiedResi === order.no_pesanan ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                            {userIsAdmin && (
                              <button
                                type="button"
                                onClick={() => (onSaveInlineResi ? startInlineEditResi(order) : onInputResi(order))}
                                className="text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                Ubah
                              </button>
                            )}
                            {isSavingThisResi && <Loader2 className="w-3 h-3 animate-spin text-indigo-600" />}
                            {!isSavingThisResi && isSavedFlashThisResi && (
                              <span className="text-[10px] font-bold text-emerald-600">Tersimpan</span>
                            )}
                          </div>
                        ) : userIsAdmin && onSaveInlineResi ? (
                          <div className="inline-flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startInlineEditResi(order)}
                              className="h-7 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/35 dark:hover:bg-amber-950/55 border border-dashed border-amber-300 dark:border-amber-700 text-[11px] font-bold text-amber-700 dark:text-amber-300 cursor-pointer whitespace-nowrap"
                            >
                              + Isi Resi
                            </button>
                            {splitJneContext?.sourceResi && (
                              <button
                                type="button"
                                onClick={() => startInlineEditResi(order, splitJneContext.sourceResi)}
                                title={`Pratinjau isi resi ${splitJneContext.sourceResi} (tekan Enter untuk simpan)`}
                                className="h-7 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer whitespace-nowrap"
                              >
                                Tempel Resi JNE
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Belum ada resi</span>
                        )}

                        {/* SJ DealPOS inline summary */}
                        {mktItems.length > 0 && (
                          <div className="inline-flex items-center gap-1 text-[10.5px] text-slate-600 dark:text-slate-300">
                            <span className="text-slate-300 dark:text-slate-700">|</span>
                            <span className="text-[9.5px] font-semibold uppercase text-slate-400">SJ:</span>
                            {sjList.length > 0 ? (
                              <span className="font-mono font-bold">{sjList[0]}</span>
                            ) : (
                              <span className="font-semibold text-amber-600 dark:text-amber-400">
                                Butuh ({missingCount})
                              </span>
                            )}
                            {userIsAdmin && (
                              <button
                                type="button"
                                onClick={() => onInputSjDealpos(order, sjList[0] || '')}
                                className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                {sjList.length > 0 ? 'Edit' : '+ Input'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Right Actions: Optional Split Bridge + Full Primary CTA + ⋯ */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {splitJneContext && onSendOrderNoToJne && order.no_pesanan && (
                          <button
                            type="button"
                            onClick={() => onSendOrderNoToJne(order.no_pesanan!)}
                            title={`Kirim ${order.no_pesanan} ke kolom Deskripsi Tagihan JNE`}
                            className="h-7 px-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <ArrowRight className="w-3 h-3 shrink-0" />
                            <span>Isi Deskripsi JNE</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={primaryAction.disabled}
                          onClick={primaryAction.onClick}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-60 ${getPrimaryBtnClass(
                            primaryAction.variant
                          )}`}
                        >
                          {primaryAction.icon}
                          <span>{primaryAction.shortLabel}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenActionSheet(order)}
                          className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                          title="Semua aksi pesanan"
                          aria-label={`Menu aksi pesanan ${order.no_pesanan}`}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* DESKTOP 12-COLUMN MARKETPLACE-STYLE FLUID TABLE (>= 768px) */}
        {isCompactPane && forceWideTableInSplit && (
          <div className="hidden md:flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">
              Mode Tabel 12-Kolom aktif (geser horizontal bila layar sempit)
            </span>
            <button
              type="button"
              onClick={() => setForceWideTableInSplit(false)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 font-bold cursor-pointer"
            >
              <Columns2 className="w-3 h-3" />
              <span>Kembali ke Ringkas Split</span>
            </button>
          </div>
        )}
        <StickyTableScrollContainer
          className={isCompactPane && !forceWideTableInSplit ? 'hidden' : 'hidden md:block'}
          bottomReserve={24}
        >
          <table className="w-full min-w-[1040px] lg:table-fixed text-left border-collapse [&_th]:overflow-hidden [&_td]:overflow-hidden">
            <thead className="bg-slate-100 dark:bg-slate-800 [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800 [&_th]:shadow-[inset_0_-2px_0_0_rgba(203,213,225,1)] dark:[&_th]:shadow-[inset_0_-2px_0_0_rgba(71,85,105,1)]">
              <tr className="border-b-2 border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-[10px] font-extrabold uppercase tracking-wider leading-tight text-slate-600 dark:text-slate-300">
                <th className="wms-sticky-corner py-2.5 px-2 w-[4.5%] bg-slate-100 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-600">
                  <div className="flex items-center gap-1.5">
                    {canAction && (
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
                    )}
                    <span>No</span>
                  </div>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) =>
                      prev === 'newest'
                        ? 'oldest'
                        : prev === 'oldest'
                        ? 'store_asc'
                        : prev === 'store_asc'
                        ? 'store_desc'
                        : 'newest'
                    )
                  }
                  className={`py-2.5 px-2 ${showLokasiColumn ? 'w-[11%]' : 'w-[12.5%]'} border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>No. Pesanan &amp; Store</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th
                  onClick={() => onChangeSortBy((prev) => (prev === 'courier_asc' ? 'newest' : 'courier_asc'))}
                  className="py-2.5 px-2 w-[7.5%] border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Pengiriman</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) => (prev === 'target_alter_asc' ? 'newest' : 'target_alter_asc'))
                  }
                  className={`py-2.5 px-2 ${showLokasiColumn ? 'w-[6.5%]' : 'w-[7%]'} border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Waktu</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) => (prev === 'unprinted_first' ? 'newest' : 'unprinted_first'))
                  }
                  className={`py-2.5 px-2 ${showLokasiColumn ? 'w-[13.5%]' : 'w-[16.5%]'} border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Status &amp; Dokumen</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th
                  onClick={() =>
                    onChangeSortBy((prev) => (prev === 'customer_asc' ? 'customer_desc' : 'customer_asc'))
                  }
                  className={`py-2.5 px-2 ${showLokasiColumn ? 'w-[7.5%]' : 'w-[8%]'} border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Nama Cust</span>
                    <ArrowUpDown className="w-2.5 h-2.5 shrink-0 opacity-45" />
                  </div>
                </th>
                <th className={`py-2.5 px-2 ${showLokasiColumn ? 'w-[6.5%]' : 'w-[7%]'} border-r border-slate-200 dark:border-slate-700`}>
                  No HP
                </th>
                <th className="py-2.5 px-2 w-[8%] border-r border-slate-200 dark:border-slate-700">
                  SKU
                </th>
                <th className={`py-2.5 px-2 ${showLokasiColumn ? 'w-[12%]' : 'w-[16%]'} border-r border-slate-200 dark:border-slate-700`}>
                  Nama Produk
                </th>
                <th
                  onClick={() => onChangeSortBy((prev) => (prev === 'qty_desc' ? 'qty_asc' : 'qty_desc'))}
                  className="py-2.5 px-1.5 w-[3.5%] text-center border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:text-indigo-600 select-none"
                >
                  Qty
                </th>
                {showLokasiColumn && (
                  <th className="py-2.5 px-2 w-[10%] border-r border-slate-200 dark:border-slate-700">
                    Sumber &amp; Lokasi
                  </th>
                )}
                <th className="py-2.5 pl-2 pr-3 w-[9.5%] text-right">Aksi</th>
              </tr>
            </thead>

            <tbody className="text-xs">
              {filteredOrders.map((order, orderIdx) => {
                const key = getOrderKey(order);
                const checked = selectedOrders.has(key);
                const seqNo = order.daily_seq_no || seqEstimateMap.get(key);
                const courierGroup = classifyManualCourierGroup(order);
                const courierLabel = MANUAL_COURIER_GROUP_LABELS[courierGroup] || 'Lainnya';
                const badgeInfo = getOrderStatusBadgeInfo(order);
                const pic = getValidPersonPicName(
                  order.pic_store ||
                    order.alteration_repair_data?.pic_pemohon ||
                    order.alteration_repair_data?.pic_kirim_store,
                  order.nama_pengirim,
                  outlets
                );
                const showRef =
                  order.no_transaksi_customer &&
                  order.no_transaksi_customer !== order.no_pesanan &&
                  !/^MS[A-Z0-9]*-[A-Z0-9]{4,6}$/i.test(order.no_transaksi_customer);
                const { mktItems, sjList, missingCount } = getOrderMktSjMeta(order);
                const activeOrderItems = (order.items || []).filter(
                  (it) => it.item_status !== 'sold_out' && it.item_status !== 'cancelled'
                );
                const storeItemsCount = activeOrderItems.filter((it) => isStoreFulfilledItem(order, it)).length;
                const mktItemsCount = mktItems.length;
                const primaryAction = getPrimaryAction(order);
                const hasAlter = hasRealAlterItems(order);
                const orderAlterPhotos = getOrderAlterationPhotos(order);
                const alterPhotoCount = orderAlterPhotos.length;

                const rawItems = Array.isArray(order.items) && order.items.length > 0 ? order.items : [];
                const isExpanded = expandedOrderKeys.has(key);
                const visibleItems: Array<{ it: ManualShipmentItem; idx: number }> = (
                  isExpanded ? rawItems : rawItems.slice(0, 3)
                ).map((it, idx) => ({ it, idx }));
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
                const orderCreatedStr = order.created_at
                  ? new Date(order.created_at).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '-';
                const targetAlterDate = order.alteration_repair_data?.perkiraan_selesai || order.perkiraan_selesai || '';

                const rowsToRender =
                  visibleItems.length > 0
                    ? visibleItems
                    : [{ it: { sku: '-', nama_produk: '-', size: '-', qty: 1 } as ManualShipmentItem, idx: 0 }];

                return rowsToRender.map(({ it, idx }, rowIdx) => {
                  const isFirstRow = rowIdx === 0;
                  const isLastRow = rowIdx === rowSpanCount - 1;
                  const { effectiveSku, effectiveName, effectiveSize } = resolveItemDisplay(it);
                  const cleanSku = String(effectiveSku || it.sku || '').trim().toUpperCase();
                  const isStoreItem = isStoreFulfilledItem(order, it);
                  const isReceived = isStoreItemReceived(order, it);
                  const avail = !isStoreItem && cleanSku ? stockMap.get(cleanSku) : undefined;
                  const lokasiLabel =
                    avail?.primaryLokasi && avail.primaryLokasi !== '-'
                      ? avail.primaryLokasi
                      : it.lokasi || '-';
                  const whQty = avail?.warehouseTotalQty;

                  const pickKey = `${orderKeyForPicking}::${idx}::${it.sku}`;
                  const pickProg = !isStoreItem ? pickingProgress.itemStatusMap.get(pickKey) : undefined;

                  const itemAlter = getItemAlterationSummary(order, it);
                  const alterText = itemAlter.combinedInstruction;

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
                          {/* 1. No (Sticky left + Courier accent border + #SeqNo + Date) */}
                          <td
                            rowSpan={rowSpanCount}
                            className={`py-2.5 px-2 sticky left-0 z-10 border-r border-slate-200/80 dark:border-slate-800 ${COURIER_LEFT_BORDER_CLASSES[courierGroup]} ${stickyNoBg}`}
                          >
                            <div className="flex flex-col items-start gap-1">
                              {canAction && (
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => onToggleSelectOrder(key)}
                                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                />
                              )}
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
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700'
                                  }`}
                                >
                                  #{seqNo}
                                </span>
                              ) : (
                                <span className="font-mono text-[11px] text-slate-400">#{orderIdx + 1}</span>
                              )}
                              {order.daily_seq_date && (
                                <span
                                  title={`Tanggal proses urutan: ${order.daily_seq_date}`}
                                  className="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[9.5px] font-semibold"
                                >
                                  {formatShortSeqDate(order.daily_seq_date)}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 2. No. Pesanan & Store */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1">
                              <div className="flex items-start gap-1">
                                <button
                                  type="button"
                                  onClick={() => onOpenDetail(order)}
                                  className="font-mono font-bold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 text-left break-all cursor-pointer"
                                >
                                  #{order.no_pesanan}
                                </button>
                                {onCopyOrderNo && order.no_pesanan && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onCopyOrderNo(order.no_pesanan!);
                                    }}
                                    title="Salin No. Pesanan"
                                    className="p-0.5 mt-0.5 rounded text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer shrink-0"
                                  >
                                    {copiedOrderNo === order.no_pesanan ? (
                                      <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                              </div>

                              {order.batch_id && (
                                <div className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold break-all">
                                  {order.batch_id}
                                </div>
                              )}

                              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                                {order.nama_pengirim || '-'}
                              </div>

                              {/* Indikator Sumber Barang Pesanan (Full Gudang/MKT vs Full Store vs Split Campuran) */}
                              <div className="min-w-0 max-w-full">
                                {mktItemsCount > 0 && storeItemsCount > 0 ? (
                                  <span
                                    title={`Pesanan Campuran: ${mktItemsCount} SKU diambil dari Rak Gudang/Marketplace + ${storeItemsCount} SKU dikirim fisik dari Store`}
                                    className="inline-flex max-w-full min-w-0 items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700"
                                  >
                                    <span className="truncate">Split: {mktItemsCount} MKT + {storeItemsCount} Store</span>
                                  </span>
                                ) : storeItemsCount > 0 ? (
                                  <span
                                    title="Semua produk pesanan ini dikirim fisik dari Store Cabang ke Gudang"
                                    className="inline-flex max-w-full min-w-0 items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800"
                                  >
                                    <Store className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">Fulfil Store ({storeItemsCount})</span>
                                  </span>
                                ) : (
                                  <span
                                    title="Semua produk pesanan ini diambil langsung dari Rak Gudang / Marketplace"
                                    className="inline-flex max-w-full min-w-0 items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800"
                                  >
                                    <Package className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">Fulfil Gudang/MKT ({mktItemsCount || rawItems.length})</span>
                                  </span>
                                )}
                              </div>

                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                PIC:{' '}
                                <span
                                  className={
                                    pic
                                      ? 'font-medium text-slate-700 dark:text-slate-300'
                                      : 'italic text-amber-600 dark:text-amber-400'
                                  }
                                >
                                  {pic || 'Belum diisi'}
                                </span>
                              </div>

                              {showRef && (
                                <div
                                  className="font-mono text-[9.5px] text-slate-500 truncate"
                                  title={order.no_transaksi_customer}
                                >
                                  Ref: {order.no_transaksi_customer}
                                </div>
                              )}

                              {order.no_transaksi_pengirim && order.no_transaksi_pengirim.length > 0 && (
                                <div
                                  className="font-mono text-[9.5px] text-slate-500 truncate"
                                  title={order.no_transaksi_pengirim.join(', ')}
                                >
                                  DPOS: {order.no_transaksi_pengirim.join(', ')}
                                </div>
                              )}

                              {isOrderIncomingFulfillment(order) && (
                                <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/50 px-1.5 py-0.5 rounded border border-orange-200 dark:border-orange-800">
                                  <Truck className="w-2.5 h-2.5" />
                                  <span>Fulfillment Anda</span>
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 3. Opsi Pengiriman */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold border ${COURIER_BADGE_CLASSES[courierGroup]}`}
                              >
                                {courierLabel}
                              </span>
                              <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200 leading-tight break-words">
                                {order.jasa_kirim || '-'}
                              </div>
                            </div>
                          </td>

                          {/* 4. Waktu & Target */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 font-mono text-[10.5px] text-slate-700 dark:text-slate-300 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1">
                              <div>{orderCreatedStr}</div>
                              {targetAlterDate && (
                                <div className="inline-block px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800 text-[9.5px] font-sans font-bold">
                                  Target Alter: {targetAlterDate}
                                </div>
                              )}
                              {order.tgl_jadwal_kirim_store && (
                                <div className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 text-[9.5px] font-sans font-bold">
                                  Jadwal Store: {order.tgl_jadwal_kirim_store}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 5. Status, Picking & Dokumen (Resi / SJ DealPOS) */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 border-r border-slate-200/80 dark:border-slate-800"
                          >
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeInfo.badgeClass}`}
                                >
                                  {badgeInfo.label}
                                </span>
                                {isOrderAllItemsSoldOut(order) && (
                                  <span
                                    title="Semua item Sold Out — menunggu konfirmasi ganti produk atau pengajuan batal"
                                    className="px-1.5 py-0.5 rounded-md text-[10px] font-bold border bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                                  >
                                    Semua Sold
                                  </span>
                                )}
                                {renderOrderPickingBadge(order)}
                              </div>

                              {(() => {
                                const packInfo = getOrderPackingInfo?.(order);
                                if (!packInfo || order.status === 'batal') return null;
                                const packTime = packInfo.packed_at
                                  ? new Date(packInfo.packed_at).toLocaleTimeString('id-ID', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })
                                  : '';
                                return (
                                  <div
                                    className="text-[10px] text-amber-700 dark:text-amber-300 space-y-0.5 min-w-0"
                                    title={`Sudah Packing${packInfo.packing_no ? ` (${packInfo.packing_no})` : ''}${packInfo.packed_by ? ` oleh ${packInfo.packed_by}` : ''}`}
                                  >
                                    <div className="flex items-center gap-1 font-semibold">
                                      <PackageCheck className="w-3 h-3 shrink-0" />
                                      <span>
                                        Sudah Packing{packTime ? ` · ${packTime}` : ''}
                                      </span>
                                    </div>
                                    {packInfo.packing_no && (
                                      <div className="font-mono text-[9.5px] opacity-85 truncate tabular-nums">
                                        {packInfo.packing_no}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* Resi or Jadwal Kirim Store */}
                              {order.tgl_jadwal_kirim_store || (isKirimKeStore(order) && !orderNeedsResi(order) && !order.no_resi) ? (
                                <div className="text-[10.5px]">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[9.5px] font-semibold uppercase text-slate-400">
                                      Jadwal Store
                                    </span>
                                    {userIsAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenJadwal(order)}
                                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                      >
                                        {order.tgl_jadwal_kirim_store ? 'Ubah' : '+ Atur'}
                                      </button>
                                    )}
                                  </div>
                                  {order.tgl_jadwal_kirim_store ? (
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                      {order.tgl_jadwal_kirim_store}
                                    </span>
                                  ) : (
                                    <span className="text-amber-600 dark:text-amber-400">Belum diatur</span>
                                  )}
                                </div>
                              ) : (
                                <div className="text-[10.5px]">
                                  {(() => {
                                    const isEditingThisResi = editingResiKey === key;
                                    const isSavingThisResi = savingResiKeys.has(key);
                                    const isSavedFlashThisResi = savedFlashResiKeys.has(key);

                                    if (userIsAdmin && isEditingThisResi) {
                                      return (
                                        <div className="space-y-1.5">
                                          <input
                                            ref={inlineResiInputRef}
                                            type="text"
                                            value={inlineResiValue}
                                            onChange={(e) => setInlineResiValue(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                void commitInlineResi(order, !e.shiftKey);
                                              } else if (e.key === 'Escape') {
                                                setEditingResiKey(null);
                                              }
                                            }}
                                            placeholder="Scan / tempel resi..."
                                            className="w-full px-2 py-1.5 rounded-lg text-[11px] font-mono font-bold bg-white dark:bg-slate-900 border-2 border-indigo-500 text-slate-900 dark:text-white focus:outline-none"
                                          />
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => void commitInlineResi(order, false)}
                                              title="Simpan resi"
                                              className="flex-1 h-6 px-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                            >
                                              <Check className="w-3 h-3 shrink-0" />
                                              <span>Simpan</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setEditingResiKey(null)}
                                              title="Batal"
                                              className="h-6 px-2 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold shrink-0 cursor-pointer"
                                            >
                                              Batal
                                            </button>
                                          </div>
                                          <div className="text-[9.5px] text-slate-400 leading-tight">
                                            Enter simpan &amp; lanjut · Esc batal
                                          </div>
                                        </div>
                                      );
                                    }

                                    if (order.no_resi) {
                                      return (
                                        <div className="space-y-0.5">
                                          <div className="flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                            {userIsAdmin && onSaveInlineResi ? (
                                              <button
                                                type="button"
                                                onClick={() => startInlineEditResi(order)}
                                                title={`Klik untuk ubah resi (${order.no_resi})`}
                                                className="truncate hover:underline cursor-pointer text-left"
                                              >
                                                {order.no_resi}
                                              </button>
                                            ) : (
                                              <span className="truncate" title={order.no_resi}>
                                                {order.no_resi}
                                              </span>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => onCopyResi(order.no_pesanan || '', order.no_resi || '')}
                                              className="text-slate-400 hover:text-emerald-600 p-0.5 cursor-pointer shrink-0"
                                              title="Salin No. Resi"
                                            >
                                              {copiedResi === order.no_pesanan ? (
                                                <Check className="w-3 h-3 text-emerald-600" />
                                              ) : (
                                                <Copy className="w-3 h-3" />
                                              )}
                                            </button>
                                            {userIsAdmin && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onSaveInlineResi ? startInlineEditResi(order) : onInputResi(order)
                                                }
                                                className="text-[9.5px] font-sans font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer ml-0.5 shrink-0"
                                              >
                                                Ubah
                                              </button>
                                            )}
                                          </div>
                                          {isSavingThisResi && (
                                            <div className="inline-flex items-center gap-1 text-[9.5px] text-indigo-600 dark:text-indigo-400 font-semibold">
                                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                              <span>Menyimpan...</span>
                                            </div>
                                          )}
                                          {!isSavingThisResi && isSavedFlashThisResi && (
                                            <div className="inline-flex items-center gap-1 text-[9.5px] text-emerald-600 dark:text-emerald-400 font-semibold">
                                              <Check className="w-2.5 h-2.5" />
                                              <span>Tersimpan</span>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    }

                                    if (userIsAdmin && onSaveInlineResi) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => startInlineEditResi(order)}
                                          title="Klik untuk isi nomor resi langsung di baris ini"
                                          className="w-full text-left rounded-lg px-2 py-1 bg-amber-50/70 hover:bg-amber-100/70 dark:bg-amber-950/30 dark:hover:bg-amber-950/50 border border-dashed border-amber-300 dark:border-amber-800 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 transition-colors cursor-pointer"
                                        >
                                          + Isi Resi
                                        </button>
                                      );
                                    }

                                    return (
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-slate-400">Belum ada resi</span>
                                        {userIsAdmin && (
                                          <button
                                            type="button"
                                            onClick={() => onInputResi(order)}
                                            className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                          >
                                            + Input Resi
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>
                              )}

                              {/* SJ DealPOS */}
                              <div className="pt-1 border-t border-slate-100 dark:border-slate-800/80 text-[10.5px]">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[9.5px] font-semibold uppercase text-slate-400">
                                    SJ DealPOS
                                  </span>
                                  {userIsAdmin && mktItems.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => onInputSjDealpos(order, sjList[0] || '')}
                                      className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                    >
                                      {sjList.length > 0 ? 'Edit' : '+ Input'}
                                    </button>
                                  )}
                                </div>
                                {mktItems.length === 0 ? (
                                  <span className="text-[10px] text-slate-500">Fulfillment Store</span>
                                ) : sjList.length > 0 ? (
                                  <div className="space-y-0.5">
                                    {sjList.map((sj) => (
                                      <div
                                        key={sj}
                                        className="flex items-center gap-1 font-mono text-[10.5px] font-bold text-slate-700 dark:text-slate-200"
                                      >
                                        <span className="truncate" title={sj}>
                                          {sj}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => onCopySj(sj)}
                                          className="text-slate-400 hover:text-indigo-600 p-0.5 cursor-pointer shrink-0"
                                          title="Salin No. SJ DealPOS"
                                        >
                                          {copiedSj === sj ? (
                                            <Check className="w-3 h-3 text-emerald-600" />
                                          ) : (
                                            <Copy className="w-3 h-3" />
                                          )}
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                    Butuh SJ ({missingCount})
                                  </span>
                                )}
                              </div>

                              {/* Print & Packing progress indicator */}
                              {!isStoreUser && (() => {
                                const isPacked = Boolean(getOrderPackingInfo?.(order));
                                return (
                                  <div className="flex items-center gap-1.5 flex-wrap text-[9.5px] font-semibold text-slate-400">
                                    <span className={order.is_picking_printed ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                                      Pick {order.is_picking_printed ? '✓' : '–'}
                                    </span>
                                    <span>·</span>
                                    <span className={order.is_label_printed ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                                      Label {order.is_label_printed ? '✓' : '–'}
                                    </span>
                                    <span>·</span>
                                    <span className={isPacked ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                                      Pack {isPacked ? '✓' : '–'}
                                    </span>
                                  </div>
                                );
                              })()}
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
                              {order.nama_tujuan || '-'}
                            </button>
                          </td>

                          {/* 7. No HP */}
                          <td
                            rowSpan={rowSpanCount}
                            className="py-2.5 px-2 font-mono text-[10.5px] text-slate-600 dark:text-slate-400 border-r border-slate-200/80 dark:border-slate-800 break-all"
                          >
                            {order.no_telp_tujuan || '-'}
                          </td>
                        </>
                      )}

                      {/* 8. SKU (Per Item Row) */}
                      <td className="py-2 px-2 font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 border-r border-slate-200/80 dark:border-slate-800 break-all">
                        <div>{effectiveSku || '-'}</div>
                        {canViewPickingObstacles && !isStoreUser && (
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
                            {pickProg?.status === 'waiting_blok_f' && (
                              <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700">
                                Menunggu Blok F
                              </span>
                            )}
                            {pickProg?.status === 'short' && (
                              <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-rose-600 text-white">
                                Kurang {pickProg.shortQty}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* 9. Nama Produk (Per Item Row) */}
                      <td className="py-2 px-2 text-slate-800 dark:text-slate-100 border-r border-slate-200/80 dark:border-slate-800">
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="font-medium leading-snug break-words">
                            <span className={it.item_status === 'sold_out' ? 'line-through text-slate-400' : ''}>
                              {effectiveName}
                            </span>
                            {effectiveSize && effectiveSize !== 'ALL' && effectiveSize !== '-' && (
                              <span className="text-slate-500 dark:text-slate-400"> ({effectiveSize})</span>
                            )}
                          </div>

                          {/* Sold Out badge / action */}
                          {it.item_status === 'sold_out' ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[9.5px] font-bold text-rose-600 dark:text-rose-400">
                                Sold Out
                              </span>
                              {userIsAdmin && (
                                <button
                                  type="button"
                                  onClick={() => onRestoreSoldItem(order, it)}
                                  className="text-[9.5px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                >
                                  Pulihkan
                                </button>
                              )}
                            </div>
                          ) : (
                            userIsAdmin &&
                            !isStoreItem &&
                            order.status !== 'batal' &&
                            !isOrderSelesai(order) && (
                              <button
                                type="button"
                                onClick={() => onMarkItemSold(order, it)}
                                className="text-[9.5px] font-medium text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0 cursor-pointer"
                                title="Tandai stok item ini kosong / sold"
                              >
                                Sold
                              </button>
                            )
                          )}
                        </div>

                        {(itemAlter.isAlter || alterText) && (
                          <div
                            className="mt-1 px-1.5 py-1 rounded-md bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800/50 flex items-start gap-1 text-[10px] text-rose-700 dark:text-rose-300 font-medium leading-snug"
                            title={alterText || 'Perlu Alterasi / Repair'}
                          >
                            <Scissors className="w-2.5 h-2.5 shrink-0 mt-0.5" />
                            <span className="line-clamp-2 break-words">
                              {alterText || 'Perlu Alterasi / Repair'}
                            </span>
                          </div>
                        )}

                        {isLastRow && alterPhotoCount > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onPreviewPhoto) {
                                onPreviewPhoto(orderAlterPhotos[0], orderAlterPhotos);
                              } else {
                                onOpenDetail(order);
                              }
                            }}
                            className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                            title="Klik untuk membuka lampiran foto alterasi resolusi penuh"
                          >
                            <Camera className="w-2.5 h-2.5" />
                            <span>Lihat {alterPhotoCount} foto</span>
                          </button>
                        )}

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

                      {/* 11. Sumber & Lokasi Rak / Store Fulfillment (Disembunyikan di tab Selesai/Terkirim & Batal) */}
                      {showLokasiColumn && (
                        <td className="py-2 px-2 border-r border-slate-200/80 dark:border-slate-800 overflow-hidden">
                          {isStoreItem ? (
                            <div className="space-y-1 min-w-0 max-w-full">
                              <span
                                title={`Produk ini dikirim fisik dari toko: ${it.fulfillment || order.nama_pengirim || 'Store'}`}
                                className="inline-flex max-w-full min-w-0 items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold border bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800"
                              >
                                <Store className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate min-w-0">STORE: {it.fulfillment || 'Toko'}</span>
                              </span>
                              {order.status !== 'batal' && (
                                <div className="min-w-0 max-w-full">
                                  {isReceived ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (userIsAdmin && !isOrderSelesai(order) && !isOrderMenungguPickup?.(order)) {
                                          onToggleStoreItemReceived(order, it, idx, false);
                                        }
                                      }}
                                      className={`max-w-full min-w-0 text-[9.5px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5 ${
                                        userIsAdmin && !isOrderSelesai(order) && !isOrderMenungguPickup?.(order)
                                          ? 'cursor-pointer hover:underline'
                                          : 'cursor-default'
                                      }`}
                                    >
                                      <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                      <span className="truncate">Diterima WH ✓</span>
                                    </button>
                                  ) : userIsAdmin ? (
                                    <button
                                      type="button"
                                      onClick={() => onToggleStoreItemReceived(order, it, idx, true)}
                                      className="max-w-full min-w-0 text-[9.5px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                                    >
                                      <PackageCheck className="w-2.5 h-2.5 shrink-0" />
                                      <span className="truncate">Klik Terima WH</span>
                                    </button>
                                  ) : (
                                    <span className="block truncate text-[9.5px] font-medium text-amber-600 dark:text-amber-400">
                                      Kirim dari Toko
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1 min-w-0 max-w-full">
                              <span
                                title="Produk ini diambil dari stok Rak Gudang / Marketplace (masuk Tugas Picking & SJ Picking)"
                                className="inline-flex max-w-full min-w-0 items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold border bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800"
                              >
                                <Package className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate min-w-0">GUDANG / MKT</span>
                              </span>
                              {order.status !== 'batal' && !isOrderSelesai(order) && (() => {
                                const showAdminPickingInfo = canViewPickingObstacles && !isStoreUser;
                                const isStockEmptyOrNoRack =
                                  whQty === 0 ||
                                  !lokasiLabel ||
                                  lokasiLabel === '-' ||
                                  lokasiLabel.toLowerCase().includes('belum ada rak');
                                const isProcessedPrintedZero =
                                  showAdminPickingInfo &&
                                  order.status === 'diproses' &&
                                  Boolean(order.is_picking_printed) &&
                                  isStockEmptyOrNoRack;
                                const isPickedDone = showAdminPickingInfo && pickProg?.status === 'picked';
                                const isPackedItemDone =
                                  Boolean(isOrderMenungguPickup?.(order)) &&
                                  it.item_status !== 'sold_out' &&
                                  it.item_status !== 'cancelled';
                                const isPartialPicked =
                                  showAdminPickingInfo &&
                                  Boolean(pickProg && pickProg.pickedQty > 0 && pickProg.status !== 'picked');

                                if (isPickedDone && pickProg) {
                                  return (
                                    <>
                                      <div className="min-w-0 max-w-full">
                                        <span
                                          title={`Sudah di-picking (${pickProg.pickedQty}/${pickProg.requiredQty}). Sisa stok rak saat ini: ${
                                            isStockEmptyOrNoRack ? 'Kosong' : `Rak ${lokasiLabel}`
                                          }${typeof whQty === 'number' ? ` [${whQty}]` : ''}`}
                                          className="inline-flex max-w-full min-w-0 items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                                        >
                                          <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                          <span className="truncate min-w-0">
                                            ✓ Diambil ({pickProg.pickedQty}/{pickProg.requiredQty})
                                          </span>
                                        </span>
                                      </div>
                                      {typeof whQty === 'number' && whQty > 0 && !isStockEmptyOrNoRack && (
                                        <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                          Sisa: Rak {lokasiLabel} [{whQty}]
                                        </div>
                                      )}
                                    </>
                                  );
                                }

                                if (isPackedItemDone) {
                                  return (
                                    <div className="min-w-0 max-w-full">
                                      <span
                                        title="Produk sudah diverifikasi pada Scan Packing Universal"
                                        className="inline-flex max-w-full min-w-0 items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                                      >
                                        <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                        <span className="truncate min-w-0">✓ Picked (Packing)</span>
                                      </span>
                                    </div>
                                  );
                                }

                                return (
                                  <>
                                    {isPartialPicked && pickProg && (
                                      <div className="min-w-0 max-w-full">
                                        <span className="inline-flex max-w-full min-w-0 items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-bold border bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                                          <span className="truncate min-w-0">
                                            Diambil {pickProg.pickedQty}/{pickProg.requiredQty}
                                          </span>
                                        </span>
                                      </div>
                                    )}
                                    <div className="min-w-0 max-w-full">
                                      <span
                                        title={
                                          isProcessedPrintedZero
                                            ? 'Sisa stok rak saat ini 0. Jika barang sudah diambil/#OUT oleh picker, status ini normal.'
                                            : !lokasiLabel || lokasiLabel === '-' || lokasiLabel.toLowerCase().includes('belum ada rak')
                                              ? `Belum Ada Rak${typeof whQty === 'number' ? ` (Stok ${whQty})` : ''}`
                                              : `Rak ${lokasiLabel}${typeof whQty === 'number' ? ` (Stok ${whQty})` : ''}`
                                        }
                                        className={`inline-flex max-w-full min-w-0 items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                          isProcessedPrintedZero
                                            ? 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                                            : isStockEmptyOrNoRack
                                              ? 'bg-rose-50 text-rose-600 border-rose-300 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                                              : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                                        }`}
                                      >
                                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                                        <span className="truncate min-w-0">
                                          {isProcessedPrintedZero ? (
                                            'Stok 0 · Cek Pick'
                                          ) : (
                                            <>
                                              {!lokasiLabel || lokasiLabel === '-' || lokasiLabel.toLowerCase().includes('belum ada rak')
                                                ? 'Kosong'
                                                : `Rak ${lokasiLabel}`}
                                              {typeof whQty === 'number' ? ` [${whQty}]` : ''}
                                            </>
                                          )}
                                        </span>
                                      </span>
                                    </div>
                                    {(pickProg?.status === 'short' || whQty === 0) &&
                                      avail?.storeStocks &&
                                      avail.storeStocks.length > 0 && (
                                        <div className="text-[9.5px] font-bold text-rose-600 dark:text-rose-400 mt-0.5 break-words leading-tight">
                                          Store: {avail.storeStocks.map((s) => `${s.store}[${s.qty}]`).join(' · ')}
                                        </div>
                                      )}
                                  </>
                                );
                              })()}
                            </div>
                          )}
                        </td>
                      )}

                      {/* 12. Aksi (Merged per Order — Strict Container-Bound Buttons) */}
                      {isFirstRow && (
                        <td rowSpan={rowSpanCount} className="py-2.5 px-2 text-right overflow-hidden">
                          <div className="flex flex-col items-end gap-1 w-full max-w-full min-w-0">
                            <button
                              type="button"
                              disabled={primaryAction.disabled}
                              onClick={primaryAction.onClick}
                              title={primaryAction.label}
                              className={`w-full max-w-full min-w-0 py-1.5 px-1.5 rounded-lg text-[10.5px] leading-tight font-bold text-center inline-flex items-center justify-center gap-1 overflow-hidden transition-colors cursor-pointer disabled:opacity-60 ${getPrimaryBtnClass(
                                primaryAction.variant
                              )}`}
                            >
                              {primaryAction.icon}
                              <span className="truncate min-w-0">{primaryAction.shortLabel}</span>
                            </button>

                            <div className="flex items-center justify-end gap-1 w-full max-w-full min-w-0">
                              {!isStoreUser &&
                                userIsAdmin &&
                                order.status !== 'batal' &&
                                Boolean(hasPendingStoreFulfillment?.(order)) &&
                                !isOrderSentToWarehouse(order) &&
                                onReceiveAllStoreItems && (
                                  <button
                                    type="button"
                                    onClick={() => onReceiveAllStoreItems(order)}
                                    className="flex-1 min-w-0 h-7 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold inline-flex items-center justify-center gap-0.5 overflow-hidden transition-colors cursor-pointer"
                                    title="Tandai seluruh item fulfillment store sudah diterima fisik di Gudang"
                                  >
                                    <PackageCheck className="w-3 h-3 shrink-0" />
                                    <span className="truncate">Terima</span>
                                  </button>
                                )}

                              <button
                                type="button"
                                onClick={() => onOpenActionSheet(order)}
                                className="w-7 h-7 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                                title="Semua aksi (Cetak, Resi, Chat, Edit, Batal)"
                                aria-label={`Menu aksi pesanan ${order.no_pesanan}`}
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            </div>

                            {isOrderSentToWarehouse(order) && (
                              <div className="max-w-full min-w-0 text-[9.5px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center justify-end gap-0.5">
                                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">Terkirim WH</span>
                              </div>
                            )}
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
  // VIEW MODE 2: KARTU (Native App Cards on Mobile + Clean Grid on Desktop)
  // =========================================================================
  if (filteredOrders.length === 0) {
    return renderEmptyState();
  }

  return (
    <div className={`${isCompactPane ? 'p-2' : 'p-1.5 sm:p-4'} bg-slate-50/70 dark:bg-slate-950/30`}>
      <div
        className={`grid gap-2.5 ${
          isUltraCompactPane
            ? 'grid-cols-1'
            : isCompactPane
            ? 'grid-cols-1 sm:grid-cols-2'
            : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 sm:gap-4'
        }`}
      >
        {filteredOrders.map((order) => {
          const key = getOrderKey(order);
          const badgeInfo = getOrderStatusBadgeInfo(order);
          const seqNo = order.daily_seq_no || seqEstimateMap.get(key);
          const courierGroup = classifyManualCourierGroup(order);
          const courierLabel = MANUAL_COURIER_GROUP_LABELS[courierGroup] || 'Lainnya';
          const totalPcs = (order.items || []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
          const { mktItems, sjList, missingCount } = getOrderMktSjMeta(order);
          const primaryAction = getPrimaryAction(order);
          const isSelected = selectedOrders.has(key);
          const pic = getValidPersonPicName(
            order.pic_store ||
              order.alteration_repair_data?.pic_pemohon ||
              order.alteration_repair_data?.pic_kirim_store,
            order.nama_pengirim,
            outlets
          );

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
              {/* 1. Card Header: Seq No + Order ID + Date | Status */}
              <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {canAction && (
                    <label className="p-1.5 -m-1.5 flex items-center justify-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelectOrder(key)}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                    </label>
                  )}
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
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(order)}
                        className="font-mono text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer block truncate"
                      >
                        #{order.no_pesanan}
                      </button>
                      {onCopyOrderNo && order.no_pesanan && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopyOrderNo(order.no_pesanan!);
                          }}
                          title="Salin No. Pesanan"
                          className="p-0.5 rounded text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer shrink-0"
                        >
                          {copiedOrderNo === order.no_pesanan ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[10.5px] text-slate-400 dark:text-slate-500 tabular-nums">
                      <span>
                        {new Date(order.created_at || '').toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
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

                <div className="flex flex-col items-end gap-0.5 shrink-0">
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    {isOrderIncomingFulfillment(order) && (
                      <span className="px-1.5 py-0.5 rounded-md bg-orange-50 dark:bg-orange-950/60 border border-orange-200 dark:border-orange-800 text-orange-700 dark:text-orange-300 text-[9.5px] font-bold">
                        Ambil Toko
                      </span>
                    )}
                    {isOrderAllItemsSoldOut(order) && (
                      <span
                        title="Semua item Sold Out — menunggu konfirmasi ganti produk atau pengajuan batal"
                        className="px-1.5 py-0.5 text-[9.5px] font-bold rounded-md border bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                      >
                        Semua Sold
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md border ${badgeInfo.badgeClass}`}
                    >
                      {badgeInfo.label}
                    </span>
                  </div>
                  {(() => {
                    const packInfo = getOrderPackingInfo?.(order);
                    if (!packInfo || order.status === 'batal') return null;
                    const packTime = packInfo.packed_at
                      ? new Date(packInfo.packed_at).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';
                    return (
                      <span
                        className="text-[9.5px] font-mono text-amber-700 dark:text-amber-300 tabular-nums"
                        title={`Sudah Packing${packInfo.packed_by ? ` oleh ${packInfo.packed_by}` : ''}`}
                      >
                        Pack ✓ {packInfo.packing_no || ''}{packTime ? ` · ${packTime}` : ''}
                      </span>
                    );
                  })()}
                </div>
              </div>

              {/* 2. Customer & Store Route */}
              <div
                onClick={() => onOpenDetail(order)}
                className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                      {order.nama_tujuan || '-'}
                    </h3>
                    {order.no_telp_tujuan && (
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {order.no_telp_tujuan}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${COURIER_BADGE_CLASSES[courierGroup]}`}
                    >
                      {courierLabel}
                    </span>
                    <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300 max-w-[130px] truncate">
                      {order.jasa_kirim || '-'}
                    </span>
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    <Store className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                      {order.nama_pengirim || '-'}
                    </span>
                    {pic && (
                      <>
                        <span>·</span>
                        <span className="truncate">PIC: {pic}</span>
                      </>
                    )}
                  </div>
                  {renderOrderPickingBadge(order)}
                </div>
              </div>

              {/* 3. Product Items */}
              <div className="px-3.5 py-2.5 flex-1 divide-y divide-slate-100 dark:divide-slate-800">
                {(order.items || []).map((it, idx) => {
                  const { effectiveSku, effectiveName, effectiveSize } = resolveItemDisplay(it);
                  const cleanSku = String(effectiveSku || it.sku || '').trim().toUpperCase();
                  const isStoreItem = isStoreFulfilledItem(order, it);
                  const isReceived = isStoreItemReceived(order, it);
                  const avail = !isStoreItem && cleanSku ? stockMap.get(cleanSku) : undefined;
                  const lokasiLabel =
                    avail?.primaryLokasi && avail.primaryLokasi !== '-'
                      ? avail.primaryLokasi
                      : it.lokasi || '-';
                  const whQty = avail?.warehouseTotalQty;
                  const showAdminPickingInfo = canViewPickingObstacles && !isStoreUser;
                  const orderKeyForPicking = String(order.no_pesanan || order.id || '').trim();
                  const pickKey = `${orderKeyForPicking}::${idx}::${it.sku}`;
                  const pickProg = !isStoreItem && showAdminPickingInfo ? pickingProgress.itemStatusMap.get(pickKey) : undefined;
                  const isStockEmptyOrNoRack =
                    whQty === 0 ||
                    !lokasiLabel ||
                    lokasiLabel === '-' ||
                    lokasiLabel.toLowerCase().includes('belum ada rak');
                  const isProcessedPrintedZero =
                    showAdminPickingInfo &&
                    order.status === 'diproses' &&
                    Boolean(order.is_picking_printed) &&
                    isStockEmptyOrNoRack;
                  const itemAlter = getItemAlterationSummary(order, it);
                  const alterText = itemAlter.combinedInstruction;
                  const cardItemPhotos =
                    itemAlter.itemPhotos.length > 0
                      ? itemAlter.itemPhotos
                      : idx === 0
                        ? getOrderAlterationPhotos(order)
                        : [];

                  return (
                    <div key={it.id || idx} className="py-2 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-xs font-semibold leading-snug ${
                            it.item_status === 'sold_out'
                              ? 'line-through text-slate-400'
                              : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {effectiveName}
                          {effectiveSize && effectiveSize !== 'ALL' && effectiveSize !== '-'
                            ? ` · ${effectiveSize}`
                            : ''}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0 tabular-nums">
                          ×{it.qty}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap text-slate-500 dark:text-slate-400">
                          <span className="font-mono text-indigo-600/90 dark:text-indigo-400 truncate">
                            {effectiveSku}
                          </span>
                          {!isStoreItem && (
                            <>
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-bold border bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800">
                                <Package className="w-2.5 h-2.5 shrink-0" />
                                <span>GUDANG/MKT</span>
                              </span>
                              {showLokasiColumn && order.status !== 'batal' && !isOrderSelesai(order) && (
                                showAdminPickingInfo && pickProg?.status === 'picked' && pickProg ? (
                                  <span
                                    title={`Sudah di-picking (${pickProg.pickedQty}/${pickProg.requiredQty}). Sisa stok rak saat ini: ${
                                      isStockEmptyOrNoRack ? 'Kosong' : `Rak ${lokasiLabel}`
                                    }${typeof whQty === 'number' ? ` [${whQty}]` : ''}`}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                                  >
                                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                    <span>✓ Diambil ({pickProg.pickedQty}/{pickProg.requiredQty})</span>
                                  </span>
                                ) : Boolean(isOrderMenungguPickup?.(order)) &&
                                  it.item_status !== 'sold_out' &&
                                  it.item_status !== 'cancelled' ? (
                                  <span
                                    title="Produk sudah diverifikasi pada Scan Packing Universal"
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                                  >
                                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                    <span>✓ Picked (Packing)</span>
                                  </span>
                                ) : (
                                  <>
                                    {showAdminPickingInfo && pickProg && pickProg.pickedQty > 0 && pickProg.status !== 'picked' && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-bold border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                                        <span>Diambil {pickProg.pickedQty}/{pickProg.requiredQty}</span>
                                      </span>
                                    )}
                                    <span
                                      title={
                                        isProcessedPrintedZero
                                          ? 'Sisa stok rak saat ini 0. Jika barang sudah diambil/#OUT oleh picker, status ini normal.'
                                          : undefined
                                      }
                                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-mono font-bold border ${
                                        isProcessedPrintedZero
                                          ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                                          : isStockEmptyOrNoRack
                                            ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                                            : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                                      }`}
                                    >
                                      <MapPin className="w-2.5 h-2.5 shrink-0" />
                                      {isProcessedPrintedZero ? (
                                        <span>Stok 0 · Cek Pick</span>
                                      ) : (
                                        <>
                                          <span>
                                            {!lokasiLabel || lokasiLabel === '-' || lokasiLabel.toLowerCase().includes('belum ada rak')
                                              ? 'Belum Ada Rak'
                                              : `Rak ${lokasiLabel}`}
                                          </span>
                                          {typeof whQty === 'number' ? ` [${whQty}]` : ''}
                                        </>
                                      )}
                                    </span>
                                  </>
                                )
                              )}
                            </>
                          )}
                          {isStoreItem && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-bold border bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800">
                              <Store className="w-2.5 h-2.5 shrink-0" />
                              <span>STORE: {it.fulfillment || 'Toko'}</span>
                            </span>
                          )}
                        </div>

                        {it.item_status === 'sold_out' ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-bold text-rose-600 dark:text-rose-400 inline-flex items-center gap-0.5">
                              <Ban className="w-3 h-3" />
                              <span>Sold</span>
                            </span>
                            {userIsAdmin && (
                              <button
                                type="button"
                                onClick={() => onRestoreSoldItem(order, it)}
                                className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                Pulihkan
                              </button>
                            )}
                          </div>
                        ) : order.status !== 'batal' && isStoreItem ? (
                          isReceived ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (userIsAdmin && !isOrderSelesai(order)) {
                                  onToggleStoreItemReceived(order, it, idx, false);
                                }
                              }}
                              className={`font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5 shrink-0 ${
                                userIsAdmin && !isOrderSelesai(order)
                                  ? 'cursor-pointer hover:underline'
                                  : 'cursor-default'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Diterima WH</span>
                            </button>
                          ) : userIsAdmin ? (
                            <button
                              type="button"
                              onClick={() => onToggleStoreItemReceived(order, it, idx, true)}
                              className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                            >
                              <PackageCheck className="w-3 h-3" />
                              <span>Terima WH</span>
                            </button>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400 shrink-0 inline-flex items-center gap-0.5">
                              <Clock className="w-3 h-3" />
                              <span>Menunggu WH</span>
                            </span>
                          )
                        ) : userIsAdmin && order.status !== 'batal' && !isOrderSelesai(order) ? (
                          <button
                            type="button"
                            onClick={() => onMarkItemSold(order, it)}
                            className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                          >
                            <AlertOctagon className="w-3 h-3" />
                            <span>Sold</span>
                          </button>
                        ) : null}
                      </div>

                      {(itemAlter.isAlter || alterText) && (
                        <div className="mt-1 p-2 rounded-lg bg-rose-50/75 dark:bg-rose-950/35 border border-rose-200/70 dark:border-rose-800/50 space-y-1.5">
                          <div className="flex items-start gap-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300 leading-snug">
                            <Scissors className="w-3 h-3 shrink-0 mt-0.5" />
                            <span className="whitespace-pre-wrap line-clamp-3 break-words">
                              {alterText || 'Perlu Alterasi / Repair'}
                            </span>
                          </div>
                          {cardItemPhotos.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-rose-200/60 dark:border-rose-900/50">
                              {cardItemPhotos.slice(0, 4).map((fUrl, fIdx) => (
                                <button
                                  key={`${fUrl}-${fIdx}`}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const allPhotos = getOrderAlterationPhotos(order);
                                    if (onPreviewPhoto) onPreviewPhoto(fUrl, allPhotos.length > 0 ? allPhotos : cardItemPhotos);
                                    else onOpenDetail(order);
                                  }}
                                  className="relative w-10 h-10 rounded-md overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 cursor-pointer shrink-0"
                                  title="Buka foto lampiran"
                                >
                                  <img src={fUrl} alt={`Foto ${fIdx + 1}`} className="w-full h-full object-cover" />
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const allPhotos = getOrderAlterationPhotos(order);
                                  if (onPreviewPhoto) onPreviewPhoto(cardItemPhotos[0], allPhotos.length > 0 ? allPhotos : cardItemPhotos);
                                  else onOpenDetail(order);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                              >
                                <Camera className="w-3 h-3" />
                                <span>{cardItemPhotos.length} Foto</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 4. Compact 2-Column Document Strip (SJ DealPOS | Resi or Jadwal) */}
              <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px]">
                <div className="px-3 py-2 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9.5px] uppercase tracking-wide font-semibold text-slate-400">
                      SJ DealPOS
                    </span>
                    {userIsAdmin && mktItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onInputSjDealpos(order, sjList[0] || '')}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {sjList.length > 0 ? 'Edit' : '+ Input'}
                      </button>
                    )}
                  </div>
                  {mktItems.length === 0 ? (
                    <span className="text-slate-500 dark:text-slate-400 font-medium truncate block">
                      Dari Store
                    </span>
                  ) : sjList.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => onCopySj(sjList[0])}
                      className="flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400 max-w-full cursor-pointer"
                      title="Ketuk untuk salin No. SJ"
                    >
                      <span className="truncate">{sjList[0]}</span>
                      {copiedSj === sjList[0] ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </button>
                  ) : (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                      Butuh SJ ({missingCount})
                    </span>
                  )}
                </div>

                <div className="px-3 py-2 min-w-0">
                  {isKirimKeStore(order) ? (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9.5px] uppercase tracking-wide font-semibold text-slate-400">
                          Jadwal Store
                        </span>
                        {userIsAdmin && (
                          <button
                            type="button"
                            onClick={() => onOpenJadwal(order)}
                            className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            {order.tgl_jadwal_kirim_store ? 'Ubah' : '+ Atur'}
                          </button>
                        )}
                      </div>
                      {order.tgl_jadwal_kirim_store ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400 truncate block">
                          {new Date(order.tgl_jadwal_kirim_store).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          Belum diatur
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9.5px] uppercase tracking-wide font-semibold text-slate-400">
                          Resi · {totalPcs} pcs
                        </span>
                        {userIsAdmin && editingResiKey !== key && (
                          <button
                            type="button"
                            onClick={() =>
                              onSaveInlineResi ? startInlineEditResi(order) : onInputResi(order)
                            }
                            className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            {order.no_resi ? 'Ubah' : '+ Input'}
                          </button>
                        )}
                      </div>
                      {(() => {
                        const isEditingThisResi = editingResiKey === key;
                        const isSavingThisResi = savingResiKeys.has(key);
                        const isSavedFlashThisResi = savedFlashResiKeys.has(key);

                        if (userIsAdmin && isEditingThisResi) {
                          return (
                            <div className="space-y-1.5 mt-1">
                              <input
                                ref={inlineResiInputRef}
                                type="text"
                                value={inlineResiValue}
                                onChange={(e) => setInlineResiValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void commitInlineResi(order, false);
                                  } else if (e.key === 'Escape') {
                                    setEditingResiKey(null);
                                  }
                                }}
                                placeholder="Ketik / scan resi..."
                                className="w-full px-2 py-1.5 rounded-lg text-[11px] font-mono font-bold bg-white dark:bg-slate-900 border-2 border-indigo-500 text-slate-900 dark:text-white focus:outline-none"
                              />
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void commitInlineResi(order, false)}
                                  title="Simpan resi"
                                  className="flex-1 h-6 px-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>Simpan</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingResiKey(null)}
                                  title="Batal"
                                  className="h-6 px-2 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold shrink-0 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                          );
                        }

                        if (order.no_resi) {
                          return (
                            <div className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => onCopyResi(order.no_pesanan || '', order.no_resi || '')}
                                className="flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400 max-w-full cursor-pointer"
                                title="Ketuk untuk salin No. Resi"
                              >
                                <span className="truncate">{order.no_resi}</span>
                                {copiedResi === order.no_pesanan ? (
                                  <Check className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                                )}
                              </button>
                              {isSavingThisResi && (
                                <div className="inline-flex items-center gap-1 text-[9.5px] text-indigo-600 dark:text-indigo-400 font-semibold">
                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                  <span>Menyimpan...</span>
                                </div>
                              )}
                              {!isSavingThisResi && isSavedFlashThisResi && (
                                <div className="inline-flex items-center gap-1 text-[9.5px] text-emerald-600 dark:text-emerald-400 font-semibold">
                                  <Check className="w-2.5 h-2.5" />
                                  <span>Tersimpan</span>
                                </div>
                              )}
                            </div>
                          );
                        }

                        if (userIsAdmin && onSaveInlineResi) {
                          return (
                            <button
                              type="button"
                              onClick={() => startInlineEditResi(order)}
                              className="w-full mt-0.5 text-left rounded-lg px-2 py-1 bg-amber-50/70 hover:bg-amber-100/70 dark:bg-amber-950/30 dark:hover:bg-amber-950/50 border border-dashed border-amber-300 dark:border-amber-800 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                            >
                              + Isi Resi
                            </button>
                          );
                        }

                        return <span className="text-slate-400 dark:text-slate-500">Menunggu Resi</span>;
                      })()}
                    </>
                  )}
                </div>
              </div>

              {/* 5. Native App Footer */}
              <div className="px-3 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2">
                <button
                  type="button"
                  disabled={primaryAction.disabled}
                  onClick={primaryAction.onClick}
                  className={`flex-1 h-10 sm:h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${getPrimaryBtnClass(
                    primaryAction.variant
                  )}`}
                >
                  {primaryAction.icon}
                  <span className="truncate">{primaryAction.label}</span>
                </button>
                {!isStoreUser &&
                  userIsAdmin &&
                  order.status !== 'batal' &&
                  Boolean(hasPendingStoreFulfillment?.(order)) &&
                  !isOrderSentToWarehouse(order) &&
                  onReceiveAllStoreItems && (
                    <button
                      type="button"
                      onClick={() => onReceiveAllStoreItems(order)}
                      className="h-10 sm:h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                      title="Tandai seluruh item fulfillment store sudah diterima fisik di Gudang"
                    >
                      <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Terima</span>
                    </button>
                  )}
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
