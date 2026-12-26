import React, { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import { lookupProductBySku } from '../../../utils/productLookup';
import {
  ImportProcessingOverlay,
  ImportProcessingState,
  yieldForPaint,
} from '../../common/ImportProcessingOverlay';
import {
  Upload,
  RefreshCw,
  Search,
  SlidersHorizontal,
  MoreHorizontal,
  Table2,
  LayoutGrid,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Package,
  Printer,
  History,
  Settings,
  X,
  ArrowRight,
  RotateCcw,
  Tag,
  Truck,
  User,
  MapPin,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  ScanBarcode,
  Pencil,
  Trash2,
  Store,
  FileSpreadsheet,
  Gift,
} from 'lucide-react';
import QRCode from 'qrcode';
import { UserSession, ProductItem } from '../../../types';
import { StickyTableScrollContainer } from '../StickyTableScrollContainer';
import { OnlineOrderPackingStatus } from '../OnlineOrderPackingStatus';
import {
  fetchOnlinePackingIndex,
  lookupOnlinePackingInfo,
  type ManualAlterPackingInfo,
} from '../../../services/universalFulfilmentScanService';
import { ResponsiveMenuPopover } from '../../common/ResponsiveMenuPopover';
import { canAccessPickingObstacles, isSuperadmin } from '../../../services/permissions';
import { playSuccessBeep, playErrorBeep } from '../../../services/audio';
import {
  OnlineOrder,
  OnlineImportJob,
  OnlineFulfilmentSetup,
  OnlineImportPreview,
  OnlineArchiveCounts,
  ParsedShopeeWorkbookResult,
  OrderFinancialSummary,
  CourierGroup,
  SkuAvailabilityInfo,
  PlannedOrderWithSeq,
  PlannedCourierBlock,
  OnlinePickingProgressResult,
  COURIER_GROUP_LABELS,
  DEFAULT_ONLINE_FULFILMENT_SETUP,
  parseWebsiteArrayBuffer,
  parseWooCommerceArrayBuffer,
  mergeParsedOnlineWorkbooks,
  WebsiteAddressEntry,
  isWebsiteAddressHtml,
  parseWebsiteAddressArrayBuffer,
  mergeWebsiteAddressesIntoParsedOrders,
  enrichWebsiteOrdersWithAddresses,
  buildOnlineImportPreview,
  evaluatePromoFreegiftForImport,
  buildCachedHandedOverResiSet,
  commitOnlineImportPreview,
  fetchOnlineOrders,
  fetchOnlineArchivePage,
  fetchOnlineImportJobs,
  fetchOnlineFulfilmentSetup,
  saveOnlineFulfilmentSetup,
  releasePreorderToNew,
  resolveCheckOrder,
  confirmHoldPackagePulled,
  moveOrdersToPending,
  restoreOrderFromPending,
  handoverOrdersToReadyPickup,
  sortOnlineOrdersForProcessing,
  sortOnlineOrdersByOption,
  sortPickingItemsByLocationPriority,
  matchesOnlineOrderSearch,
  type OnlineOrderSortOption,
  getDefaultSeqDate,
  getNextDailySeqStart,
  fetchLiveWarehouseAndStoreAvailability,
  hydrateStockMapStoreStocks,
  fetchMissingActiveSkusAvailability,
  computeDisplayStoreStocksForSku,
  resolveDisplayStoreStocksForItem,
  fetchOnlinePickingProgressWithAudit,
  buildPlannedCourierBlocks,
  resolveOnlineReprintPickingBlocks,
  generateOnlinePickingWaMessage,
  resendOnlineBatchPickingWa,
  getOrderFinancialSummary,
  getLatestResiChange,
  updateOnlineOrderTrackingNo,
  bulkUpdateOnlineOrderTrackingNos,
  forceMoveOnlineOrdersStatus,
  ForceMoveTargetStatus,
  syncLatestOrdersBeforeImport,
  canDeleteOnlineOrder,
  deleteUnprocessedOnlineOrders,
} from '../../../services/onlineFulfilmentService';
import { OnlineImportPreviewModal } from './OnlineImportPreviewModal';
import { OnlineFulfilmentSetupModal, type SetupTab } from './OnlineFulfilmentSetupModal';
import { OnlineImportHistoryModal } from './OnlineImportHistoryModal';
import { OnlineProcessBatchModal } from './OnlineProcessBatchModal';
import { OnlineHandoverScanModal } from './OnlineHandoverScanModal';
import { OnlineReprintBatchModal } from './OnlineReprintBatchModal';
import type { ReprintLocationMode } from '../../../services/stockReservationService';
import { OnlineLabelA6PrintArea } from './OnlineLabelA6PrintArea';
import { ORDER_IMPORT_ACCEPT, expandImportFilesWithArchives } from '../../../utils/archiveFileExtractor';
import { OnlineDeleteOrderConfirmModal } from './OnlineDeleteOrderConfirmModal';
import { OnlinePickingObstaclesModal } from './OnlinePickingObstaclesModal';
import { OnlineStorePullModal } from './OnlineStorePullModal';
import { OnlineChecklistA4PrintView } from './OnlineChecklistA4PrintView';
import { OnlineSortPopoverButton } from './OnlineSortPopoverButton';
import {
  isPromoFreegiftSupportedChannel,
  type PromoGiftPreviewEntry,
} from '../../../utils/promoFreegiftUtils';
import { PickingObstaclesCompactBar } from './PickingObstaclesCompactBar';
import {
  OnlineDeadlineCountdown,
  parseOnlineDeadlineMs,
} from './OnlineDeadlineCountdown';
import {
  adaptOnlineOrdersForStorePull,
  getOrderStorePullStatus,
  resolveStoreFullName,
  OrderStorePullStatus,
  StorePullFilterMode,
} from '../../../utils/storePullRequestUtils';
import {
  isBlokFSjCode,
  isKosongOrEmptyLocation,
  partitionPickingObstaclesForBanner,
} from '../../../services/pickingZoneAndAuditService';
import { useOnlineOrdersSmartSync } from '../../../hooks/useOnlineOrdersSmartSync';
import {
  A4_PRINT_PAGE_STYLE,
  claimPrintSession,
  subscribePrintSessionClaim,
} from '../../../utils/printSessionGuard';

export interface OnlineMarketplaceTabProps {
  marketplace: 'website' | 'woocommerce';
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  isTabActive?: boolean;
}

const MARKETPLACE_META: Record<
  'website' | 'woocommerce',
  {
    label: string;
    title: string;
    upperTitle: string;
    acceptFiles: string;
    emptyHint: string;
    handoverEvent: string;
  }
> = {
  website: {
    label: 'Website',
    title: 'Fulfilment Website',
    upperTitle: 'WEBSITE',
    acceptFiles: '.xls,.xlsx,.csv,.html,.htm',
    emptyHint: 'Semua pesanan sudah diproses atau silakan unggah file ekspor Website (.xls / .xlsx / .csv) terbaru.',
    handoverEvent: 'wms_open_website_handover_scan',
  },
  woocommerce: {
    label: 'WooCommerce',
    title: 'Fulfilment WooCommerce',
    upperTitle: 'WOOCOMMERCE',
    acceptFiles: '.csv,.xlsx,.xls',
    emptyHint: 'Semua pesanan sudah diproses atau silakan unggah file ekspor WooCommerce (.csv / .xlsx) terbaru.',
    handoverEvent: 'wms_open_woocommerce_handover_scan',
  },
};

type StatusTabKey =
  | 'semua'
  | 'siap_diproses'
  | 'preorder'
  | 'sedang_diproses'
  | 'menunggu_pickup'
  | 'pending'
  | 'tahan'
  | 'perlu_dicek'
  | 'selesai'
  | 'batal'
  | 'pengembalian';

type ViewMode = 'table' | 'card';
type ResiFilter = 'ALL' | 'WITH_RESI' | 'NO_RESI';
type DeadlineFilter = 'ALL' | 'OVERDUE' | 'URGENT_6H' | 'TODAY' | 'TOMORROW' | 'GT_24H';
const DELIVERY_OPTIONS: Array<{ key: Exclude<CourierGroup, 'SPX_STANDARD'>; label: string }> = [
  { key: 'INSTAN', label: 'Instan' },
  { key: 'SAMEDAY', label: 'Same Day' },
  { key: 'JNE', label: 'JNE' },
  { key: 'LAINNYA', label: 'Lainnya' },
];

function formatRupiah(n?: number | null): string {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return 'Rp 0';
  return 'Rp ' + Math.round(num).toLocaleString('id-ID');
}

type PrintPayload =
  | { type: 'checklist'; orders: PlannedOrderWithSeq[]; seqDate: string }
  | { type: 'picking_sj'; blocks: PlannedCourierBlock[]; invoiceMap?: Map<string, string> }
  | { type: 'handover_sj'; orders: OnlineOrder[]; handoverNo: string; handoverAt: string; actor: string }
  | { type: 'label_a6'; orders: OnlineOrder[] }
  | { type: 'summary'; orders: OnlineOrder[] }
  | null;

const COURIER_ACCENT: Record<
  CourierGroup,
  { borderLeft: string; badgeCls: string }
> = {
  INSTAN: {
    borderLeft: 'border-l-4 border-l-rose-500',
    badgeCls:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  SAMEDAY: {
    borderLeft: 'border-l-4 border-l-amber-500',
    badgeCls:
      'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  },
  JNE: {
    borderLeft: 'border-l-4 border-l-blue-500',
    badgeCls:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  SPX_STANDARD: {
    borderLeft: 'border-l-4 border-l-orange-500',
    badgeCls:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  },
  LAINNYA: {
    borderLeft: 'border-l-4 border-l-slate-400',
    badgeCls:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

const STATUS_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  new: {
    label: 'Siap Diproses',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  preorder: {
    label: 'Pre-order',
    cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  },
  processing: {
    label: 'Sedang Diproses',
    cls: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  packed: {
    label: 'Sudah Packing',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
  },
  ready_pickup: {
    label: 'Menunggu Pickup/Drop',
    cls: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  },
  pending: {
    label: 'Pending',
    cls: 'bg-orange-50 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700',
  },
  handed_over: {
    label: 'Selesai / Diserahkan',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
  },
  hold: {
    label: 'On Hold',
    cls: 'bg-rose-600 text-white border-rose-600',
  },
  check: {
    label: 'Perlu Dicek',
    cls: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  },
  cancelled: {
    label: 'Batal',
    cls: 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  returned: {
    label: 'Retur',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};

function formatSeqDateShort(ymd: string): string {
  if (!ymd) return '';
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
}

function formatShortTimestamp(raw?: string): string {
  if (!raw) return '-';
  const ms = parseOnlineDeadlineMs(raw);
  if (ms === null) return raw;
  return new Date(ms).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getOrderPickingBadge(
  order: OnlineOrder,
  pickingProgress: OnlinePickingProgressResult
): { label: string; cls: string } | null {
  if (
    order.wms_status !== 'processing' &&
    order.wms_status !== 'packed' &&
    order.wms_status !== 'ready_pickup' &&
    order.wms_status !== 'pending'
  ) {
    return null;
  }
  if (order.wms_status === 'packed' || order.wms_status === 'ready_pickup') {
    return {
      label: '✓ Picked Lengkap',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
    };
  }
  let tracked = 0;
  let picked = 0;
  let waiting = 0;
  let waitingBlokF = 0;
  let picking = 0;
  let shortCount = 0;

  order.items.forEach((it, idx) => {
    if (it.item_type === 'packaging' || (it.item_type === 'gift' && it.check_mode === 'manual_check')) return;
    const prog = pickingProgress.itemStatusMap.get(`${order.id}::${idx}::${it.sku}`);
    if (!prog || prog.status === 'untracked' || prog.status === 'manual') return;
    tracked++;
    if (prog.status === 'picked') picked++;
    else if (prog.status === 'short') shortCount++;
    else if (prog.status === 'waiting_blok_f') waitingBlokF++;
    else if (prog.status === 'waiting') waiting++;
    else if (prog.status === 'picking') picking++;
  });

  if (tracked === 0) {
    return order.batch_id
      ? {
          label: 'Picking: Menunggu',
          cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        }
      : null;
  }
  if (shortCount > 0) {
    return {
      label: `Short Pick (${shortCount})`,
      cls: 'bg-rose-600 text-white border-rose-600',
    };
  }
  if (picked === tracked) {
    return {
      label: '✓ Picked Lengkap',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
    };
  }
  if (waitingBlokF > 0) {
    return {
      label: `Menunggu Blok F (${picked}/${tracked})`,
      cls: 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700',
    };
  }
  if (waiting === tracked && picking === 0 && picked === 0) {
    return {
      label: 'Picking: Menunggu',
      cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  }
  return {
    label: `Dipick (${picked}/${tracked})`,
    cls: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  };
}

export const OnlineMarketplaceTab: React.FC<OnlineMarketplaceTabProps> = ({
  marketplace,
  session,
  productCatalog = [],
  onShowToast,
  isTabActive = true,
}) => {
  const meta = MARKETPLACE_META[marketplace];
  const actorName = session?.name || session?.username || 'Admin';
  const userIsAdmin = isSuperadmin(session);
  const canViewPickingObstacles = useMemo(
    () => canAccessPickingObstacles(session, 'marketplace'),
    [session]
  );

  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [archiveCounts, setArchiveCounts] = useState<OnlineArchiveCounts>({
    selesai: 0,
    batal: 0,
    pengembalian: 0,
  });
  const [importJobs, setImportJobs] = useState<OnlineImportJob[]>([]);
  const [setup, setSetup] = useState<OnlineFulfilmentSetup>(DEFAULT_ONLINE_FULFILMENT_SETUP);
  const [storageMode, setStorageMode] = useState<'table' | 'system_docs'>('table');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [rawStockMap, setStockMap] = useState<Map<string, SkuAvailabilityInfo>>(new Map());
  const stockMap = useMemo(
    () => hydrateStockMapStoreStocks(rawStockMap, setup, productCatalog),
    [rawStockMap, setup.storePriority, setup.maxStoresShown, setup.minStoreStock, productCatalog]
  );
  const [loadingStock, setLoadingStock] = useState(false);
  const [pickingProgress, setPickingProgress] = useState<OnlinePickingProgressResult>({
    itemStatusMap: new Map(),
    batchMetaMap: new Map(),
    blokFBatchMetaMap: new Map(),
    shortPickAlerts: [],
    overPickAlerts: [],
    wrongSkuAlerts: [],
  });
  const [showObstaclesModal, setShowObstaclesModal] = useState(false);
  const [storePullFilter, setStorePullFilter] = useState<StorePullFilterMode>('ALL');
  const [showStorePullModal, setShowStorePullModal] = useState(false);
  const [clockTickMs, setClockTickMs] = useState<number>(() => Date.now());

  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );
  const [activeTab, setActiveTab] = useState<StatusTabKey>('siap_diproses');
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [courierGroupFilter, setCourierGroupFilter] = useState<'ALL' | CourierGroup>('ALL');
  const [resiFilter, setResiFilter] = useState<ResiFilter>('ALL');
  const [deadlineFilter, setDeadlineFilter] = useState<DeadlineFilter>('ALL');
  const [seqDateFilter, setSeqDateFilter] = useState<string>('ALL');
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [onlyUnmappedSku, setOnlyUnmappedSku] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [sortBy, setSortBy] = useState<OnlineOrderSortOption>('default');
  const [isUtilityMenuOpen, setIsUtilityMenuOpen] = useState(false);
  const utilityBtnRef = useRef<HTMLButtonElement>(null);

  const [archiveRows, setArchiveRows] = useState<OnlineOrder[]>([]);
  const [archiveTotal, setArchiveTotal] = useState<number>(0);
  const [archivePage, setArchivePage] = useState<number>(1);
  const [archiveLoading, setArchiveLoading] = useState<boolean>(false);
  const [archiveDateFrom, setArchiveDateFrom] = useState<string>('');
  const [archiveDateTo, setArchiveDateTo] = useState<string>('');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());
  const [lastParsedFile, setLastParsedFile] = useState<{
    fileName: string;
    parsed: ParsedShopeeWorkbookResult;
    promoGiftApplied?: PromoGiftPreviewEntry[];
  } | null>(null);
  const [archiveDaysLimit, setArchiveDaysLimit] = useState<number | null>(null);
  const [pendingPreview, setPendingPreview] = useState<OnlineImportPreview | null>(null);
  const [savingImport, setSavingImport] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProcessingState | null>(null);
  const isImportingFileRef = useRef(false);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [setupModalInitialTab, setSetupModalInitialTab] = useState<SetupTab>('umum');
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [processModalOrders, setProcessModalOrders] = useState<OnlineOrder[] | null>(null);
  const [reprintModalMode, setReprintModalMode] = useState<'checklist' | 'picking_sj' | 'label_a6' | null>(null);
  const [showHandoverModal, setShowHandoverModal] = useState(false);
  const [detailOrder, setDetailOrder] = useState<OnlineOrder | null>(null);
  const [onlinePackingIndex, setOnlinePackingIndex] = useState<Map<string, ManualAlterPackingInfo>>(
    () => new Map()
  );
  const [copiedOrderNo, setCopiedOrderNo] = useState<string | null>(null);

  const handleCopyOrderNo = useCallback((orderNo: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!orderNo) return;
    try {
      navigator.clipboard.writeText(orderNo);
      setCopiedOrderNo(orderNo);
      setTimeout(() => setCopiedOrderNo((prev) => (prev === orderNo ? null : prev)), 1800);
      onShowToast(`No. pesanan ${orderNo} disalin`, 'info');
    } catch {
      onShowToast('Gagal menyalin nomor pesanan', 'warning');
    }
  }, [onShowToast]);
  const [actionOrder, setActionOrder] = useState<OnlineOrder | null>(null);
  const [deleteConfirmOrders, setDeleteConfirmOrders] = useState<OnlineOrder[] | null>(null);
  const [deletingOrders, setDeletingOrders] = useState(false);
  const [processingAction, setProcessingAction] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintPayload>(null);
  const printSourceId = `online_${marketplace}`;

  useEffect(() => {
    if (!isTabActive) {
      setPrintPayload(null);
    }
  }, [isTabActive]);

  useEffect(() => {
    return subscribePrintSessionClaim(printSourceId, () => {
      setPrintPayload(null);
    });
  }, [printSourceId]);
  const [printQrMap, setPrintQrMap] = useState<Record<string, string>>({});
  const [pendingModalOrders, setPendingModalOrders] = useState<OnlineOrder[] | null>(null);
  const [pendingReasonInput, setPendingReasonInput] = useState('');
  const [resiEditOrder, setResiEditOrder] = useState<OnlineOrder | null>(null);
  const [resiInputDraft, setResiInputDraft] = useState('');
  const [savingResi, setSavingResi] = useState(false);
  const [showBulkResiModal, setShowBulkResiModal] = useState(false);
  const [bulkResiText, setBulkResiText] = useState('');
  const [savingBulkResi, setSavingBulkResi] = useState(false);
  const [forceMoveModalOrders, setForceMoveModalOrders] = useState<OnlineOrder[] | null>(null);
  const [forceMoveTarget, setForceMoveTarget] = useState<ForceMoveTargetStatus>('handed_over');
  const [forceMoveReason, setForceMoveReason] = useState('');
  const [savingForceMove, setSavingForceMove] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const addressFileInputRef = useRef<HTMLInputElement>(null);
  const pendingWebsiteAddressesRef = useRef<Map<string, WebsiteAddressEntry>>(new Map());

  const isWebsiteAddressIncomplete = (order: OnlineOrder): boolean => {
    if (marketplace !== 'website') return false;
    const addr = String(order.shipping_address || '').trim().toLowerCase();
    const city = String(order.city || '').trim().toLowerCase();
    return !addr || (Boolean(city) && addr === city);
  };

  // Tangkap shortcut dari Dashboard Alat Bantu Kerja -> Scan Serah Terima Kurir
  useEffect(() => {
    const checkPendingHandover = () => {
      if (typeof window === 'undefined') return;
      const pending = (window as any).__wms_pending_pesanan_target;
      if (pending?.openHandoverScan) {
        (window as any).__wms_pending_pesanan_target = { ...pending, openHandoverScan: false };
        setActiveTab('sedang_diproses');
        setShowHandoverModal(true);
      }
    };
    checkPendingHandover();
    const onOpenHandover = () => {
      setActiveTab('sedang_diproses');
      setShowHandoverModal(true);
    };
    window.addEventListener('meta.handoverEvent', onOpenHandover);
    window.addEventListener('wms_open_pesanan_target', checkPendingHandover);
    return () => {
      window.removeEventListener('meta.handoverEvent', onOpenHandover);
      window.removeEventListener('wms_open_pesanan_target', checkPendingHandover);
    };
  }, []);

  // Coarse 60s clock hanya untuk jeda impor & filter batas kirim; countdown baris diisolasi di <OnlineDeadlineCountdown />
  const isArchiveTab =
    activeTab === 'semua' || activeTab === 'selesai' || activeTab === 'batal' || activeTab === 'pengembalian';
  const isPostWarehouseTab =
    activeTab === 'semua' ||
    activeTab === 'menunggu_pickup' ||
    activeTab === 'selesai' ||
    activeTab === 'batal' ||
    activeTab === 'pengembalian';
  const showDeadlineCol = !isPostWarehouseTab;
  const showLokasiCol = !isPostWarehouseTab;
  const hasLastImportJob = importJobs.length > 0;

  useEffect(() => {
    if (!isTabActive || showObstaclesModal) return;
    if (deadlineFilter === 'ALL' && !hasLastImportJob) return;
    const syncClock = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      setClockTickMs(Date.now());
    };
    syncClock();
    const id = setInterval(syncClock, 60000);
    return () => clearInterval(id);
  }, [isTabActive, showObstaclesModal, deadlineFilter, hasLastImportJob]);

  const normalizedShortPickAlertsForModal = useMemo(
    () =>
      (pickingProgress.shortPickAlerts || []).map((al) => ({
        sku: al.item.sku,
        nama_produk: al.item.nama_produk,
        size: al.item.size,
        shortQty: al.shortQty,
        batchNoSj: al.batchNoSj,
        invoicePicking: al.invoicePicking,
        orderNo: al.order.order_no,
        orderSeqNo: al.order.daily_seq_no,
        recipientName: al.order.recipient_name,
        orderId: al.order.id,
        initialLokasi: al.item.lokasi,
      })),
    [pickingProgress.shortPickAlerts]
  );

  const stableOverPickAlertsForModal = useMemo(
    () => pickingProgress.overPickAlerts || [],
    [pickingProgress.overPickAlerts]
  );

  const stableWrongSkuAlertsForModal = useMemo(
    () => pickingProgress.wrongSkuAlerts || [],
    [pickingProgress.wrongSkuAlerts]
  );

  const handleObstacleResolutionsChange = useCallback(
    (nextMap: NonNullable<OnlinePickingProgressResult['obstacleResolutions']>) => {
      setPickingProgress((prev) =>
        prev.obstacleResolutions === nextMap ? prev : { ...prev, obstacleResolutions: nextMap }
      );
    },
    []
  );

  const handleCloseObstaclesModal = useCallback(() => {
    setShowObstaclesModal(false);
  }, []);

  const hasFetchedInitialStockRef = useRef(false);

  const refreshLiveAvailabilityAndPicking = async (
    currentOrders: OnlineOrder[],
    currentSetup: OnlineFulfilmentSetup,
    options?: { forceStock?: boolean; forceRefreshStock?: boolean }
  ) => {
    const shouldFetchStock = Boolean(options?.forceStock);
    const activeForStock = shouldFetchStock
      ? currentOrders.filter(
          (o) =>
            o.wms_status === 'new' ||
            o.wms_status === 'processing' ||
            o.wms_status === 'packed' ||
            o.wms_status === 'ready_pickup' ||
            o.wms_status === 'pending'
        )
      : [];
    const processingOrders = currentOrders.filter(
      (o) =>
        o.wms_status === 'processing' ||
        o.wms_status === 'packed' ||
        o.wms_status === 'ready_pickup' ||
        o.wms_status === 'pending'
    );
    const batchIds = processingOrders.map((o) => o.batch_id).filter(Boolean);

    if (shouldFetchStock) setLoadingStock(true);
    try {
      const [availMap, progressRes] = await Promise.all([
        shouldFetchStock && activeForStock.length > 0
          ? fetchLiveWarehouseAndStoreAvailability(activeForStock, currentSetup, productCatalogRef.current, {
              forceRefresh: Boolean(options?.forceRefreshStock),
            })
          : Promise.resolve(null),
        canViewPickingObstacles && batchIds.length > 0
          ? fetchOnlinePickingProgressWithAudit(processingOrders)
          : Promise.resolve<OnlinePickingProgressResult>({
              itemStatusMap: new Map(),
              batchMetaMap: new Map(),
              blokFBatchMetaMap: new Map(),
              shortPickAlerts: [],
              overPickAlerts: [],
              wrongSkuAlerts: [],
            }),
      ]);
      if (availMap) setStockMap(availMap);
      setPickingProgress(progressRes);
    } finally {
      if (shouldFetchStock) setLoadingStock(false);
    }
  };

  const syncArchiveCountsFromOrders = (list: OnlineOrder[], serverCounts?: OnlineArchiveCounts) => {
    if (serverCounts) {
      setArchiveCounts(serverCounts);
      return;
    }
    setArchiveCounts({
      selesai: list.filter((o) => o.wms_status === 'handed_over').length,
      batal: list.filter((o) => o.wms_status === 'cancelled').length,
      pengembalian: list.filter((o) => o.wms_status === 'returned').length,
    });
  };

  const loadAll = async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    try {
      const [ordersRes, jobsRes, setupRes] = await Promise.all([
        fetchOnlineOrders(force, marketplace),
        fetchOnlineImportJobs(force, marketplace),
        fetchOnlineFulfilmentSetup(force),
      ]);
      const tiktokOrders = ordersRes.orders.filter((o) => o.marketplace === marketplace);
      setOrders(tiktokOrders);
      syncArchiveCountsFromOrders(tiktokOrders, ordersRes.archiveCounts);
      setStorageMode(ordersRes.storageMode);
      setImportJobs(jobsRes);
      setSetup(setupRes);
      const shouldFetchStock = force || !hasFetchedInitialStockRef.current;
      hasFetchedInitialStockRef.current = true;
      refreshLiveAvailabilityAndPicking(tiktokOrders, setupRes, {
        forceStock: shouldFetchStock,
        forceRefreshStock: force,
      });
      if (force) {
        fetchOnlinePackingIndex(true, marketplace)
          .then((m) => setOnlinePackingIndex(m))
          .catch(() => {});
      }
    } catch (err: any) {
      console.error('[OnlineMarketplaceTab] Gagal memuat data:', err);
      onShowToast(err?.message || `Gagal memuat data pesanan ${meta.label}`, 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAll(false);
    fetchOnlinePackingIndex(false, marketplace)
      .then((m) => setOnlinePackingIndex(m))
      .catch(() => {});

    const onPackUpdated = () => {
      fetchOnlinePackingIndex(false, marketplace)
        .then((m) => setOnlinePackingIndex(m))
        .catch(() => {});
    };
    window.addEventListener('wms_universal_packing_updated', onPackUpdated);
    return () => {
      window.removeEventListener('wms_universal_packing_updated', onPackUpdated);
    };
  }, [marketplace]);

  const loadAllRef = useRef(loadAll);
  loadAllRef.current = loadAll;

  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const productCatalogRef = useRef(productCatalog);
  productCatalogRef.current = productCatalog;
  const stockMapRef = useRef(stockMap);
  stockMapRef.current = stockMap;
  const refreshPickingOnlyRef = useRef(refreshLiveAvailabilityAndPicking);
  refreshPickingOnlyRef.current = refreshLiveAvailabilityAndPicking;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onMutated = (e: Event) => {
      const marketplaces: string[] = (e as CustomEvent)?.detail?.marketplaces || [];
      if (marketplaces.length > 0 && !marketplaces.includes(marketplace)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadAllRef.current(false);
      }, 500);
    };
    window.addEventListener('wms_online_orders_mutated', onMutated);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('wms_online_orders_mutated', onMutated);
    };
  }, [marketplace]);

  // Sinkron status picking live saat operator menyelesaikan tugas di PickingTasksView / WA #OUT (debounced, 0 stock refetch)
  useEffect(() => {
    if (!canViewPickingObstacles) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onPickingUpdated = () => {
      if (!canViewPickingObstacles || !isTabActive || (typeof document !== 'undefined' && document.hidden)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        refreshPickingOnlyRef.current(ordersRef.current, setupRef.current, { forceStock: false });
      }, 750);
    };
    window.addEventListener('wms_picking_list_updated', onPickingUpdated);
    window.addEventListener('picking_list_updated', onPickingUpdated);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('wms_picking_list_updated', onPickingUpdated);
      window.removeEventListener('picking_list_updated', onPickingUpdated);
    };
  }, [isTabActive, canViewPickingObstacles]);

  useOnlineOrdersSmartSync({
    marketplace,
    isTabActive,
    onDeltaSynced: (res) => {
      setOrders(res.orders);
      syncArchiveCountsFromOrders(res.orders, res.archiveCounts);
      setStorageMode(res.storageMode);
      refreshLiveAvailabilityAndPicking(res.orders, setupRef.current, { forceStock: false });
      fetchMissingActiveSkusAvailability(
        res.orders,
        stockMapRef.current,
        setupRef.current,
        productCatalogRef.current,
        marketplace
      )
        .then((freshMap) => {
          if (freshMap && freshMap.size > 0) {
            setStockMap((prev) => {
              const next = new Map(prev);
              freshMap.forEach((val, key) => next.set(key, val));
              return next;
            });
          }
        })
        .catch(() => {});
    },
  });

  useEffect(() => {
    if (!isArchiveTab || storageMode !== 'table') return;
    const statusMap: Record<'semua' | 'selesai' | 'batal' | 'pengembalian', 'all' | 'handed_over' | 'cancelled' | 'returned'> = {
      semua: 'all',
      selesai: 'handed_over',
      batal: 'cancelled',
      pengembalian: 'returned',
    };
    const statusVal = statusMap[activeTab as 'semua' | 'selesai' | 'batal' | 'pengembalian'];
    let cancelled = false;
    const timer = setTimeout(async () => {
      setArchiveLoading(true);
      try {
        const serverCourierGroup =
          courierGroupFilter === 'ALL'
            ? 'ALL'
            : courierGroupFilter === 'INSTAN' ||
                courierGroupFilter === 'SAMEDAY' ||
                courierGroupFilter === 'JNE'
              ? courierGroupFilter
              : 'LAINNYA';
        const res = await fetchOnlineArchivePage({
          status: statusVal,
          marketplace,
          courierGroup: serverCourierGroup,
          seqDate: seqDateFilter,
          batchId: batchFilter,
          resiFilter,
          sortBy,
          dateFrom: archiveDateFrom || undefined,
          dateTo: archiveDateTo || undefined,
          search: searchTerm,
          page: archivePage,
          pageSize: 50,
        });
        if (!cancelled) {
          setArchiveRows(res.rows);
          setArchiveTotal(res.totalCount);
        }
      } catch (err: any) {
        if (!cancelled) {
          console.warn('[OnlineMarketplaceTab] Gagal memuat halaman arsip:', err);
        }
      } finally {
        if (!cancelled) setArchiveLoading(false);
      }
    }, searchTerm.trim() ? 300 : 160);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isArchiveTab,
    activeTab,
    storageMode,
    courierGroupFilter,
    seqDateFilter,
    batchFilter,
    resiFilter,
    sortBy,
    archiveDateFrom,
    archiveDateTo,
    searchTerm,
    archivePage,
    orders,
  ]);

  const lastJob = importJobs[0] || null;
  const minutesSinceLastImport = useMemo(() => {
    if (!lastJob?.created_at) return null;
    const ms = clockTickMs - new Date(lastJob.created_at).getTime();
    return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 60000)) : null;
  }, [lastJob, clockTickMs]);

  const tabCounts = useMemo(() => {
    const counts: Record<StatusTabKey, number> = {
      semua: 0,
      siap_diproses: 0,
      preorder: 0,
      sedang_diproses: 0,
      menunggu_pickup: 0,
      pending: 0,
      tahan: 0,
      perlu_dicek: 0,
      selesai: archiveCounts.selesai,
      batal: archiveCounts.batal,
      pengembalian: archiveCounts.pengembalian,
    };
    let unmappedOrderCount = 0;

    for (const o of orders) {
      if (o.wms_status === 'new') counts.siap_diproses++;
      else if (o.wms_status === 'preorder') counts.preorder++;
      else if (o.wms_status === 'processing' || o.wms_status === 'packed') {
        counts.sedang_diproses++;
      } else if (o.wms_status === 'ready_pickup') counts.menunggu_pickup++;
      else if (o.wms_status === 'pending') counts.pending++;
      else if (o.wms_status === 'hold') counts.tahan++;
      else if (o.wms_status === 'check') counts.perlu_dicek++;

      if (
        (o.wms_status === 'new' || o.wms_status === 'preorder') &&
        o.items.some((it) => it.item_type === 'sale' && !it.is_master_mapped)
      ) {
        unmappedOrderCount++;
      }
    }
    counts.semua =
      counts.siap_diproses +
      counts.preorder +
      counts.sedang_diproses +
      counts.menunggu_pickup +
      counts.pending +
      counts.tahan +
      counts.perlu_dicek +
      counts.selesai +
      counts.batal +
      counts.pengembalian;
    return { counts, unmappedOrderCount };
  }, [orders, archiveCounts]);

  const uniqueSeqDates = useMemo(() => {
    const s = new Set<string>();
    for (const o of orders) {
      if (o.daily_seq_date) s.add(o.daily_seq_date);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [orders]);

  const uniqueBatches = useMemo(() => {
    const s = new Set<string>();
    for (const o of orders) {
      if (o.batch_id) s.add(o.batch_id);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [orders]);

  // Estimasi nomor urut otomatis pada tab Siap Diproses (melanjutkan nomor urut hari/tanggal rekomendasi)
  const seqEstimateMap = useMemo(() => {
    const newOrders = sortOnlineOrdersForProcessing(
      orders.filter((o) => o.wms_status === 'new'),
      setup,
      { bySubService: true }
    );
    const { recommendedDate } = getDefaultSeqDate(setup.closingHour);
    const startNo = getNextDailySeqStart(orders, recommendedDate);
    const map = new Map<string, number>();
    newOrders.forEach((o, idx) => {
      map.set(o.id, startNo + idx);
    });
    return { map, recommendedDate, startNo };
  }, [orders, setup]);

  const orderStorePullStatusMap = useMemo(() => {
    const map = new Map<string, OrderStorePullStatus>();
    if (!canViewPickingObstacles || stockMap.size === 0) return map;
    for (const o of orders) {
      if (o.wms_status === 'handed_over' || o.wms_status === 'cancelled' || o.wms_status === 'returned') {
        continue;
      }
      const adapted = adaptOnlineOrdersForStorePull([o])[0];
      map.set(
        o.id,
        getOrderStorePullStatus(adapted, stockMap, productCatalog, setup.storePriority)
      );
    }
    return map;
  }, [canViewPickingObstacles, orders, stockMap, productCatalog, setup.storePriority]);

  const deadlineFilterClockMs = showDeadlineCol && deadlineFilter !== 'ALL' ? clockTickMs : 0;

  const filteredOrdersBeforeStorePull = useMemo(() => {
    const q = deferredSearchTerm.trim().toLowerCase();

    const list = orders.filter((o) => {
      if (activeTab === 'siap_diproses' && o.wms_status !== 'new') return false;
      if (activeTab === 'preorder' && o.wms_status !== 'preorder') return false;
      if (
        activeTab === 'sedang_diproses' &&
        o.wms_status !== 'processing' &&
        o.wms_status !== 'packed'
      ) {
        return false;
      }
      if (activeTab === 'menunggu_pickup' && o.wms_status !== 'ready_pickup') return false;
      if (activeTab === 'pending' && o.wms_status !== 'pending') return false;
      if (activeTab === 'tahan' && o.wms_status !== 'hold') return false;
      if (activeTab === 'perlu_dicek' && o.wms_status !== 'check') return false;
      if (activeTab === 'selesai' && o.wms_status !== 'handed_over') return false;
      if (activeTab === 'batal' && o.wms_status !== 'cancelled') return false;
      if (activeTab === 'pengembalian' && o.wms_status !== 'returned') return false;

      if (courierGroupFilter !== 'ALL' && o.courier_group !== courierGroupFilter) {
        return false;
      }
      if (resiFilter === 'WITH_RESI' && !o.tracking_no) return false;
      if (resiFilter === 'NO_RESI' && Boolean(o.tracking_no)) return false;
      if (showDeadlineCol && deadlineFilter !== 'ALL') {
        const dlMs = parseOnlineDeadlineMs(o.ship_by_deadline);
        if (dlMs === null) return false;
        const refNow = deadlineFilterClockMs || Date.now();
        const diffMs = dlMs - refNow;
        const nowD = new Date(refNow);
        const startToday = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate()).getTime();
        const startTomorrow = startToday + 86400 * 1000;
        const startDayAfter = startTomorrow + 86400 * 1000;
        if (deadlineFilter === 'OVERDUE' && diffMs > 0) return false;
        if (deadlineFilter === 'URGENT_6H' && (diffMs <= 0 || diffMs > 6 * 3600 * 1000)) return false;
        if (deadlineFilter === 'TODAY' && (dlMs < startToday || dlMs >= startTomorrow)) return false;
        if (deadlineFilter === 'TOMORROW' && (dlMs < startTomorrow || dlMs >= startDayAfter)) return false;
        if (deadlineFilter === 'GT_24H' && diffMs <= 24 * 3600 * 1000) return false;
      }
      if (seqDateFilter !== 'ALL' && o.daily_seq_date !== seqDateFilter) return false;
      if (batchFilter !== 'ALL' && o.batch_id !== batchFilter) return false;
      if (
        onlyUnmappedSku &&
        !o.items.some((it) => it.item_type === 'sale' && !it.is_master_mapped)
      ) {
        return false;
      }

      if (q && !matchesOnlineOrderSearch(o, deferredSearchTerm)) {
        return false;
      }
      return true;
    });

    const defaultSorted =
      activeTab === 'siap_diproses'
        ? sortOnlineOrdersForProcessing(list, setup, { bySubService: true })
        : [...list].sort((a, b) => {
            if (a.daily_seq_no && b.daily_seq_no) {
              if (a.daily_seq_date !== b.daily_seq_date) {
                return String(b.daily_seq_date || '').localeCompare(String(a.daily_seq_date || ''));
              }
              return a.daily_seq_no - b.daily_seq_no;
            }
            if (a.daily_seq_no) return -1;
            if (b.daily_seq_no) return 1;
            return sortOnlineOrdersForProcessing([a, b], setup, { bySubService: true })[0].id === a.id ? -1 : 1;
          });

    return sortOnlineOrdersByOption(list, sortBy, defaultSorted, seqEstimateMap.map);
  }, [
    orders,
    activeTab,
    courierGroupFilter,
    resiFilter,
    deadlineFilter,
    seqDateFilter,
    batchFilter,
    onlyUnmappedSku,
    deferredSearchTerm,
    setup,
    showDeadlineCol,
    deadlineFilterClockMs,
    sortBy,
    seqEstimateMap.map,
  ]);

  const tabStorePullCounts = useMemo(() => {
    let needsStorePull = 0;
    let zeroWhAny = 0;
    let outOfStockAll = 0;
    if (!canViewPickingObstacles || activeTab === 'selesai' || activeTab === 'batal' || activeTab === 'pengembalian') {
      return { needsStorePull, zeroWhAny, outOfStockAll };
    }
    for (const o of filteredOrdersBeforeStorePull) {
      const st = orderStorePullStatusMap.get(o.id);
      if (!st) continue;
      if (st.hasZeroWh) zeroWhAny++;
      if (st.needsStorePull) needsStorePull++;
      if (st.isOutOfStockAll) outOfStockAll++;
    }
    return { needsStorePull, zeroWhAny, outOfStockAll };
  }, [canViewPickingObstacles, activeTab, filteredOrdersBeforeStorePull, orderStorePullStatusMap]);

  const filteredOrders = useMemo(() => {
    if (
      !canViewPickingObstacles ||
      storePullFilter === 'ALL' ||
      activeTab === 'selesai' ||
      activeTab === 'batal' ||
      activeTab === 'pengembalian'
    ) {
      return filteredOrdersBeforeStorePull;
    }
    return filteredOrdersBeforeStorePull.filter((o) => {
      const st = orderStorePullStatusMap.get(o.id);
      if (!st) return false;
      if (storePullFilter === 'NEEDS_STORE_PULL') return st.needsStorePull;
      if (storePullFilter === 'ZERO_WH_ANY') return st.hasZeroWh;
      if (storePullFilter === 'OUT_OF_STOCK_ALL') return st.isOutOfStockAll;
      return true;
    });
  }, [
    canViewPickingObstacles,
    storePullFilter,
    activeTab,
    filteredOrdersBeforeStorePull,
    orderStorePullStatusMap,
  ]);

  const adaptedOrdersForStorePull = useMemo(
    () => (showStorePullModal ? adaptOnlineOrdersForStorePull(filteredOrders) : []),
    [showStorePullModal, filteredOrders]
  );

  const displayedOrders =
    isArchiveTab && storageMode === 'table'
      ? archiveRows
      : isArchiveTab
        ? filteredOrders.slice((archivePage - 1) * 50, archivePage * 50)
        : filteredOrders;
  const archiveTotalPages = Math.max(
    1,
    Math.ceil((storageMode === 'table' ? archiveTotal : filteredOrders.length) / 50)
  );

  const activeFilterCount =
    (courierGroupFilter !== 'ALL' ? 1 : 0) +
    (resiFilter !== 'ALL' ? 1 : 0) +
    (showDeadlineCol && deadlineFilter !== 'ALL' ? 1 : 0) +
    (seqDateFilter !== 'ALL' ? 1 : 0) +
    (batchFilter !== 'ALL' ? 1 : 0) +
    (archiveDateFrom ? 1 : 0) +
    (archiveDateTo ? 1 : 0) +
    (onlyUnmappedSku ? 1 : 0) +
    (canViewPickingObstacles && !isArchiveTab && storePullFilter !== 'ALL' ? 1 : 0);

  const applyAddressEnrichmentFile = async (files: FileList | File[]) => {
    const fileArr = Array.from(files || []);
    if (fileArr.length === 0) return;
    try {
      const mergedMap = new Map<string, WebsiteAddressEntry>(pendingWebsiteAddressesRef.current);
      let loadedEntries = 0;
      for (const file of fileArr) {
        const buf = await file.arrayBuffer();
        const addrMap = parseWebsiteAddressArrayBuffer(buf, file.name);
        for (const [k, v] of addrMap.entries()) {
          mergedMap.set(k, v);
          loadedEntries += 1;
        }
      }
      if (loadedEntries === 0) {
        playErrorBeep();
        onShowToast('Tidak ditemukan data alamat Website valid pada file yang dipilih.', 'warning');
        return;
      }
      pendingWebsiteAddressesRef.current = mergedMap;
      const res = await enrichWebsiteOrdersWithAddresses(mergedMap, actorName || 'Admin');
      if (res.updatedCount > 0) {
        const updatedById = new Map(res.updatedOrders.map((o) => [o.id, o]));
        const nextList = orders.map((o) => updatedById.get(o.id) || o);
        setOrders(nextList);
        if (detailOrder && updatedById.has(detailOrder.id)) {
          setDetailOrder(updatedById.get(detailOrder.id) || detailOrder);
        }
        playSuccessBeep();
        onShowToast(
          `${res.updatedCount} alamat & no. HP pesanan Website berhasil dilengkapi (siap cetak Label Paket A6).${res.notFoundCount > 0 ? ` ${res.notFoundCount} order belum diimpor akan otomatis terisi saat file Order diimpor.` : ''}`,
          'success'
        );
      } else {
        playSuccessBeep();
        onShowToast(
          `${mergedMap.size} data alamat tersimpan sementara — otomatis digabung saat Anda mengimpor file Order Website.`,
          'info'
        );
      }
    } catch (err: any) {
      playErrorBeep();
      onShowToast(err?.message || 'Gagal membaca file alamat Website', 'error');
    }
  };

  const handleAddressFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (rawFiles.length === 0 || isImportingFileRef.current) return;
    isImportingFileRef.current = true;
    setImportProgress({
      title: 'Mengimpor Alamat Website',
      stage: 'Membaca & menggabungkan alamat pengiriman...',
      fileName: rawFiles.length === 1 ? rawFiles[0].name : `${rawFiles.length} file dipilih`,
      step: 1,
      totalSteps: 2,
    });
    await yieldForPaint();
    try {
      const expanded = await expandImportFilesWithArchives(rawFiles);
      setImportProgress({
        title: 'Mengimpor Alamat Website',
        stage: 'Melengkapi alamat & no. HP pesanan...',
        fileName: expanded.displayFileName,
        step: 2,
        totalSteps: 2,
      });
      await applyAddressEnrichmentFile(expanded.files);
    } catch (err: any) {
      playErrorBeep();
      onShowToast(err?.message || 'Gagal membaca file alamat Website', 'error');
    } finally {
      isImportingFileRef.current = false;
      setImportProgress(null);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (rawFiles.length === 0 || isImportingFileRef.current) return;

    const initialLabel =
      rawFiles.length === 1 ? rawFiles[0].name : `${rawFiles.length} file dipilih`;
    isImportingFileRef.current = true;
    setImportProgress({
      title: `Mengimpor Pesanan ${meta.label}`,
      stage: 'Menyiapkan & membaca file...',
      fileName: initialLabel,
      step: 1,
      totalSteps: 5,
    });
    await yieldForPaint();

    try {
      const expanded = await expandImportFilesWithArchives(rawFiles);
      const files = expanded.files;
      const orderFiles: Array<{ file: File; buf: ArrayBuffer }> = [];
      const addressOnlyFiles: File[] = [];

      for (const f of files) {
        const buf = await f.arrayBuffer();
        if (marketplace === 'website') {
          const textHead = new TextDecoder('utf-8')
            .decode(new Uint8Array(buf).slice(0, Math.min(buf.byteLength, 32768)))
            .replace(/^\uFEFF/, '');
          if (isWebsiteAddressHtml(textHead)) {
            const fullHtml = new TextDecoder('utf-8').decode(buf).replace(/^\uFEFF/, '');
            if (isWebsiteAddressHtml(fullHtml)) {
              const addrMap = parseWebsiteAddressArrayBuffer(buf, f.name);
              for (const [k, v] of addrMap.entries()) {
                pendingWebsiteAddressesRef.current.set(k, v);
              }
              addressOnlyFiles.push(f);
              continue;
            }
          }
        }
        orderFiles.push({ file: f, buf });
      }

      if (orderFiles.length === 0 && addressOnlyFiles.length > 0) {
        await applyAddressEnrichmentFile(addressOnlyFiles);
        return;
      }

      if (orderFiles.length === 0) return;

      setImportProgress({
        title: `Mengimpor Pesanan ${meta.label}`,
        stage:
          orderFiles.length > 1
            ? `Membaca ${orderFiles.length} spreadsheet pesanan...`
            : 'Membaca & memvalidasi isi spreadsheet...',
        fileName: expanded.displayFileName,
        step: 2,
        totalSteps: 5,
      });
      await yieldForPaint();

      const parsedList = orderFiles.map((item) =>
        marketplace === 'website'
          ? parseWebsiteArrayBuffer(item.buf, setup, productCatalog, item.file.name)
          : parseWooCommerceArrayBuffer(item.buf, setup, productCatalog, item.file.name)
      );
      let parsed =
        parsedList.length === 1 ? parsedList[0] : mergeParsedOnlineWorkbooks(parsedList);

      if (expanded.extractedCount > 0) {
        onShowToast(
          `Berhasil mengekstrak ${expanded.extractedCount} file spreadsheet dari arsip ${expanded.sourceArchiveNames.join(', ')}.`,
          'info'
        );
      }

      if (marketplace === 'website' && pendingWebsiteAddressesRef.current.size > 0) {
        const mergedRes = mergeWebsiteAddressesIntoParsedOrders(
          parsed,
          pendingWebsiteAddressesRef.current
        );
        parsed = mergedRes.parsed;
        if (mergedRes.matchedCount > 0) {
          onShowToast(
            `${mergedRes.matchedCount}/${mergedRes.totalOrders} alamat pengiriman lengkap & no. HP digabungkan dari file Alamat Website.`,
            'info'
          );
        }
      }

      setImportProgress({
        title: `Mengimpor Pesanan ${meta.label}`,
        stage: 'Menyinkronkan data terbaru dari server...',
        fileName: expanded.displayFileName,
        step: 3,
        totalSteps: 5,
      });
      // Pre-import server delta sync (~150B jika tak ada perubahan) agar data admin lain tidak tertimpa
      const synced = await syncLatestOrdersBeforeImport(
        parsed.orders.map((o) => o.order_no),
        orders,
        marketplace
      );
      const latestOrders = synced.orders;
      if (synced.serverSynced) {
        setOrders(latestOrders);
        syncArchiveCountsFromOrders(latestOrders, synced.archiveCounts);
        setStorageMode(synced.storageMode);
      }

      setImportProgress({
        title: `Mengimpor Pesanan ${meta.label}`,
        stage: 'Memeriksa aturan promo & freegift...',
        fileName: expanded.displayFileName,
        step: 4,
        totalSteps: 5,
      });
      // Evaluasi promo freegift khusus Website & WooCommerce (0-egress bila tidak ada promo aktif / tidak ada pesanan syarat)
      const promoRes = await evaluatePromoFreegiftForImport(
        parsed,
        latestOrders,
        setup,
        productCatalog
      );
      parsed = promoRes.parsed;
      const promoGiftApplied = promoRes.promoGiftApplied;

      setImportProgress({
        title: `Mengimpor Pesanan ${meta.label}`,
        stage: 'Menyusun ringkasan & deteksi perubahan...',
        fileName: expanded.displayFileName,
        step: 5,
        totalSteps: 5,
      });
      await yieldForPaint();

      setLastParsedFile({ fileName: expanded.displayFileName, parsed, promoGiftApplied });
      const preview = buildOnlineImportPreview(parsed, latestOrders, {
        fileName: expanded.displayFileName,
        actor: actorName,
        archiveDaysLimit,
        handedOverResiSet: buildCachedHandedOverResiSet(),
        promoGiftApplied,
      });
      setPendingPreview(preview);
    } catch (err: any) {
      playErrorBeep();
      onShowToast(err?.message || `Gagal membaca file ekspor ${meta.label}`, 'error');
    } finally {
      isImportingFileRef.current = false;
      setImportProgress(null);
    }
  };

  const handleChangeArchiveDaysLimit = (days: number | null) => {
    setArchiveDaysLimit(days);
    if (!lastParsedFile) return;
    const preview = buildOnlineImportPreview(lastParsedFile.parsed, orders, {
      fileName: lastParsedFile.fileName,
      actor: actorName,
      archiveDaysLimit: days,
      handedOverResiSet: buildCachedHandedOverResiSet(),
      promoGiftApplied: lastParsedFile.promoGiftApplied,
    });
    setPendingPreview(preview);
  };

  const handleConfirmImport = async () => {
    if (!pendingPreview) return;
    setSavingImport(true);
    try {
      const res = await commitOnlineImportPreview(pendingPreview, orders, actorName);
      const tiktokOrders = res.orders.filter((o) => o.marketplace === marketplace);
      setOrders(tiktokOrders);
      syncArchiveCountsFromOrders(tiktokOrders, res.archiveCounts);
      setImportJobs((prev) => [res.job, ...prev].slice(0, 40));
      setStorageMode(res.storageMode);
      setPendingPreview(null);
      setLastParsedFile(null);
      playSuccessBeep();
      refreshLiveAvailabilityAndPicking(tiktokOrders, setup, { forceStock: false });

      const { summary } = res.job;
      if (summary.holdFromCancel > 0) {
        setActiveTab('tahan');
        onShowToast(
          `Impor selesai · ${summary.holdFromCancel} pesanan dibatalkan masuk On Hold!`,
          'warning'
        );
      } else {
        const promoMsg =
          (summary.promoGiftOrders || 0) > 0
            ? `, ${summary.promoGiftOrders} dapat freegift`
            : '';
        const promoOosMsg =
          (summary.promoGiftOutOfStock || 0) > 0
            ? ` (${summary.promoGiftOutOfStock} stok freegift habis/kurang)`
            : '';
        onShowToast(
          `Impor selesai: ${summary.newOrders} Siap Diproses, ${summary.resiUpdated} resi dilengkapi, ${summary.statusProgressed} Selesai, ${summary.flaggedCheck} perlu dicek${promoMsg}${promoOosMsg}`,
          (summary.promoGiftOutOfStock || 0) > 0 ? 'warning' : 'success'
        );
      }
    } catch (err: any) {
      playErrorBeep();
      onShowToast(err?.message || 'Gagal menyimpan hasil impor ke WMS', 'error');
    } finally {
      setSavingImport(false);
    }
  };

  const handleConfirmDeleteOrders = async () => {
    if (!deleteConfirmOrders || deleteConfirmOrders.length === 0 || !userIsAdmin) return;
    setDeletingOrders(true);
    try {
      const res = await deleteUnprocessedOnlineOrders({
        orderIds: deleteConfirmOrders.map((o) => o.id),
        allOrders: orders,
        marketplace,
        actor: actorName,
      });
      const nextOrders = res.updatedOrders.filter((o) => o.marketplace === marketplace);
      setOrders(nextOrders);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of res.deletedIds) next.delete(id);
        return next;
      });
      if (detailOrder && res.deletedIds.includes(detailOrder.id)) {
        setDetailOrder(null);
      }
      setDeleteConfirmOrders(null);
      if (res.deletedIds.length > 0 && res.blockedOrders.length === 0) {
        playSuccessBeep();
        onShowToast(`${res.deletedIds.length} pesanan ${meta.label} berhasil dihapus.`, 'success');
      } else if (res.deletedIds.length > 0 && res.blockedOrders.length > 0) {
        onShowToast(
          `${res.deletedIds.length} pesanan dihapus · ${res.blockedOrders.length} pesanan ditolak karena sudah diproses.`,
          'warning'
        );
      } else {
        playErrorBeep();
        onShowToast(
          res.blockedOrders[0]?.reason || 'Pesanan tidak dapat dihapus karena sudah diproses.',
          'error'
        );
      }
    } catch (err: any) {
      playErrorBeep();
      onShowToast(err?.message || `Gagal menghapus pesanan ${meta.label}`, 'error');
    } finally {
      setDeletingOrders(false);
    }
  };

  const handleConfirmHandoverScan = async (scannedOrders: OnlineOrder[]) => {
    if (!scannedOrders.length) return;
    setProcessingAction(true);
    try {
      const next = await handoverOrdersToReadyPickup(
        scannedOrders.map((o) => o.id),
        orders,
        actorName
      );
      const tiktokOrders = next.filter((o) => o.marketplace === marketplace);
      setOrders(tiktokOrders);
      setShowHandoverModal(false);
      setSelectedIds(new Set());
      setActiveTab('selesai');
      playSuccessBeep();
      refreshLiveAvailabilityAndPicking(tiktokOrders, setup, { forceStock: false });
      loadAll(false);
      const handoverNo = `SJ-KRR-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(Math.floor(Math.random() * 900) + 100)}`;
      triggerPrint({
        type: 'handover_sj',
        orders: scannedOrders,
        handoverNo,
        handoverAt: new Date().toLocaleString('id-ID'),
        actor: actorName,
      });
      onShowToast(
        `${scannedOrders.length} paket dipindahkan ke Selesai & mencetak Tanda Terima`,
        'success'
      );
    } catch (err: any) {
      playErrorBeep();
      onShowToast(err?.message || 'Gagal menyimpan serah terima paket', 'error');
    } finally {
      setProcessingAction(false);
    }
  };

  const handleSaveSetup = async (next: OnlineFulfilmentSetup) => {
    try {
      const saved = await saveOnlineFulfilmentSetup(next, actorName);
      setSetup(saved);
      onShowToast('Pengaturan fulfilment berhasil disimpan', 'success');
      refreshLiveAvailabilityAndPicking(orders, saved, { forceStock: false });
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan pengaturan', 'error');
      throw err;
    }
  };

  const triggerPrint = async (payload: PrintPayload) => {
    if (payload?.type === 'picking_sj') {
      const targetOrderMap = new Map<string, OnlineOrder>();
      payload.blocks.forEach((b) => {
        b.plannedOrders.forEach((po) => {
          if (po?.order?.id) targetOrderMap.set(po.order.id, po.order);
        });
      });
      const targetOrders = Array.from(targetOrderMap.values());
      if (targetOrders.length > 0) {
        try {
          const freshStockMap = await fetchLiveWarehouseAndStoreAvailability(
            targetOrders,
            setup,
            productCatalog,
            { forceRefresh: true }
          );
          if (freshStockMap.size > 0) {
            setStockMap((prev) => {
              const next = new Map(prev);
              freshStockMap.forEach((val, key) => next.set(key, val));
              return next;
            });
          }
        } catch (err) {
          console.warn('[OnlineMarketplaceTab] Gagal refresh stok live sebelum cetak SJ Picking:', err);
        }
      }
      const nextQrMap: Record<string, string> = {};
      await Promise.all(
        payload.blocks.map(async (b) => {
          const invoiceCode = payload.invoiceMap?.get(b.batchNoSj) || b.batchNoSj;
          try {
            nextQrMap[b.batchNoSj] = await QRCode.toDataURL(`#OUT ${invoiceCode}`, {
              margin: 1,
              width: 96,
              errorCorrectionLevel: 'M',
            });
          } catch {}
        })
      );
      setPrintQrMap(nextQrMap);
    } else if (payload?.type === 'label_a6') {
      const nextQrMap: Record<string, string> = {};
      await Promise.all(
        payload.orders.map(async (ord) => {
          const code = ord.tracking_no || ord.order_no;
          if (!code) return;
          try {
            const url = await QRCode.toDataURL(code, {
              margin: 1,
              width: 120,
              errorCorrectionLevel: 'M',
            });
            if (ord.id) nextQrMap[ord.id] = url;
            if (ord.order_no) nextQrMap[ord.order_no] = url;
          } catch {}
        })
      );
      setPrintQrMap(nextQrMap);
    } else {
      setPrintQrMap({});
    }
    claimPrintSession(printSourceId);
    setPrintPayload(payload);
    setTimeout(() => {
      window.print();
    }, 250);
  };

  const handleOpenPendingModal = (targetOrders: OnlineOrder[]) => {
    if (!targetOrders.length) return;
    setPendingReasonInput('');
    setPendingModalOrders(targetOrders);
  };

  const handleConfirmMoveToPending = async () => {
    if (!pendingModalOrders || !pendingModalOrders.length) return;
    if (!pendingReasonInput.trim()) {
      onShowToast('Isi keterangan kendala terlebih dahulu', 'warning');
      return;
    }
    setProcessingAction(true);
    try {
      const next = await moveOrdersToPending(
        pendingModalOrders.map((o) => o.id),
        pendingReasonInput.trim(),
        orders,
        actorName
      );
      setOrders(next.filter((o) => o.marketplace === marketplace));
      setSelectedIds(new Set());
      setPendingModalOrders(null);
      setActionOrder(null);
      setDetailOrder(null);
      playSuccessBeep();
      onShowToast(`${pendingModalOrders.length} pesanan dipindahkan ke tab Pending`, 'info');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memindahkan ke tab Pending', 'error');
    } finally {
      setProcessingAction(false);
    }
  };

  const handleRestoreFromPending = async (order: OnlineOrder) => {
    setProcessingAction(true);
    try {
      const next = await restoreOrderFromPending(order.id, orders, actorName);
      setOrders(next.filter((o) => o.marketplace === marketplace));
      setActionOrder(null);
      setDetailOrder(null);
      playSuccessBeep();
      onShowToast(`Pesanan ${order.order_no} dikembalikan ke antrean aktif`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengembalikan pesanan dari Pending', 'error');
    } finally {
      setProcessingAction(false);
    }
  };

  const openProcessModalForOrders = (targets: OnlineOrder[]) => {
    if (targets.length === 0) return;
    setProcessModalOrders(targets);
    setLoadingStock(true);
    fetchLiveWarehouseAndStoreAvailability(targets, setup, productCatalog, { forceRefresh: true })
      .then((freshMap) => {
        if (freshMap.size > 0) {
          setStockMap((prev) => {
            const next = new Map(prev);
            freshMap.forEach((val, key) => next.set(key, val));
            return next;
          });
        }
      })
      .catch((err) => {
        console.warn('[OnlineMarketplaceTab] Gagal refresh stok live saat buka Proses Batch:', err);
      })
      .finally(() => {
        setLoadingStock(false);
      });
  };

  const handleOpenProcessModal = () => {
    const targets =
      selectedIds.size > 0
        ? filteredOrders.filter((o) => selectedIds.has(o.id))
        : filteredOrders;
    if (targets.length === 0) {
      onShowToast('Tidak ada pesanan di Siap Diproses untuk diproses', 'warning');
      return;
    }
    openProcessModalForOrders(targets);
  };

  const handleReleasePreorder = async (order: OnlineOrder) => {
    setProcessingAction(true);
    try {
      const next = await releasePreorderToNew(order.id, orders, actorName);
      setOrders(next);
      setActionOrder(null);
      setDetailOrder(null);
      playSuccessBeep();
      onShowToast(`Pre-order ${order.order_no} dilepas ke Siap Diproses`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal melepas pre-order', 'error');
    } finally {
      setProcessingAction(false);
    }
  };

  const handleResolveCheck = async (
    order: OnlineOrder,
    resolution: 'return_active' | 'mark_handed_over' | 'mark_hold' | 'mark_cancelled'
  ) => {
    setProcessingAction(true);
    try {
      const next = await resolveCheckOrder(order.id, resolution, orders, actorName);
      setOrders(next);
      setActionOrder(null);
      setDetailOrder(null);
      playSuccessBeep();
      onShowToast(`Pesanan ${order.order_no} berhasil diperbarui`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memperbarui pesanan', 'error');
    } finally {
      setProcessingAction(false);
    }
  };

  const handleConfirmHoldPulled = async (order: OnlineOrder) => {
    setProcessingAction(true);
    try {
      const next = await confirmHoldPackagePulled(order.id, orders, actorName);
      setOrders(next);
      setActionOrder(null);
      setDetailOrder(null);
      playSuccessBeep();
      onShowToast(`Paket ${order.order_no} dikonfirmasi sudah ditarik`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengonfirmasi penarikan paket', 'error');
    } finally {
      setProcessingAction(false);
    }
  };

  const openResiEditModal = (order: OnlineOrder) => {
    setResiEditOrder(order);
    setResiInputDraft(order.tracking_no || '');
  };

  const handleSaveResiEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!resiEditOrder) return;
    setSavingResi(true);
    try {
      const prevStatus = resiEditOrder.wms_status;
      const next = await updateOnlineOrderTrackingNo(
        resiEditOrder.id,
        resiInputDraft,
        orders,
        actorName
      );
      setOrders(next);
      const updated = next.find((o) => o.id === resiEditOrder.id) || null;
      const movedToSelesai = Boolean(
        updated && prevStatus !== 'handed_over' && updated.wms_status === 'handed_over'
      );
      if (movedToSelesai) {
        setArchiveCounts((prev) => ({ ...prev, selesai: prev.selesai + 1 }));
      }
      if (updated) {
        setArchiveRows((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      }
      if (detailOrder && detailOrder.id === resiEditOrder.id) {
        setDetailOrder(updated);
      }
      playSuccessBeep();
      onShowToast(
        resiInputDraft.trim()
          ? movedToSelesai
            ? `No. Resi ${resiEditOrder.order_no} tersimpan · otomatis pindah ke Selesai`
            : `No. Resi ${resiEditOrder.order_no} tersimpan`
          : `No. Resi ${resiEditOrder.order_no} dikosongkan`,
        'success'
      );
      setResiEditOrder(null);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan No. Resi', 'error');
    } finally {
      setSavingResi(false);
    }
  };

  const handleSaveBulkResi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const lines = bulkResiText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const entries: Array<{ orderNo: string; trackingNo: string }> = [];
    for (const line of lines) {
      const parts = line.split(/[\t,;]+|\s{2,}/).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        entries.push({ orderNo: parts[0], trackingNo: parts[1] });
      }
    }
    if (entries.length === 0) {
      onShowToast('Format tidak valid. Masukkan pasangan "No. Pesanan [Tab/Koma] No. Resi" per baris.', 'warning');
      return;
    }
    setSavingBulkResi(true);
    try {
      const res = await bulkUpdateOnlineOrderTrackingNos(entries, orders, marketplace, actorName);
      setOrders(res.updatedOrders);
      if (res.movedToSelesaiCount > 0) {
        setArchiveCounts((prev) => ({ ...prev, selesai: prev.selesai + res.movedToSelesaiCount }));
      }
      playSuccessBeep();
      const movedNote =
        res.movedToSelesaiCount > 0 ? ` · ${res.movedToSelesaiCount} pindah ke Selesai` : '';
      const notFoundNote =
        res.notFoundOrderNos.length > 0
          ? ` (${res.notFoundOrderNos.length} tidak ditemukan: ${res.notFoundOrderNos.slice(0, 3).join(', ')})`
          : '';
      onShowToast(
        `${res.matchedCount} resi diperbarui${movedNote}${notFoundNote}`,
        res.matchedCount > 0 ? 'success' : 'warning'
      );
      if (res.matchedCount > 0) {
        setShowBulkResiModal(false);
        setBulkResiText('');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memperbarui resi massal', 'error');
    } finally {
      setSavingBulkResi(false);
    }
  };

  const openForceMoveModal = (
    targetOrders: OnlineOrder[],
    defaultStatus: ForceMoveTargetStatus = 'handed_over'
  ) => {
    const allUnprocessedArchived =
      targetOrders.length > 0 &&
      targetOrders.every(
        (o) =>
          (o.wms_status === 'handed_over' || o.wms_status === 'check') &&
          !o.batch_id &&
          o.daily_seq_no == null
      );
    setForceMoveModalOrders(targetOrders);
    setForceMoveTarget(allUnprocessedArchived ? 'new' : defaultStatus);
    setForceMoveReason('');
  };

  const handleConfirmForceMove = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!forceMoveModalOrders || forceMoveModalOrders.length === 0) return;
    const unprocessedTargets = forceMoveModalOrders.filter(
      (o) => !o.batch_id && o.daily_seq_no == null
    );
    if (
      forceMoveTarget === 'handed_over' &&
      unprocessedTargets.length > 0 &&
      !forceMoveReason.trim()
    ) {
      onShowToast(
        `${unprocessedTargets.length} pesanan belum memiliki nomor urut / batch picking. Isi catatan alasan terlebih dahulu bila memang sudah dikirim di luar prosedur.`,
        'warning'
      );
      return;
    }
    setSavingForceMove(true);
    try {
      const ids = forceMoveModalOrders.map((o) => o.id);
      const existingIdSet = new Set(orders.map((o) => o.id));
      const mergedOrdersForMove = [
        ...orders,
        ...forceMoveModalOrders.filter((o) => !existingIdSet.has(o.id)),
      ];
      const next = await forceMoveOnlineOrdersStatus(
        ids,
        forceMoveTarget,
        forceMoveReason,
        mergedOrdersForMove,
        actorName
      );
      setOrders(next);
      syncArchiveCountsFromOrders(next);
      if (isArchiveTab && activeTab !== 'semua') {
        const movedIdSet = new Set(ids);
        setArchiveRows((prev) => prev.filter((o) => !movedIdSet.has(o.id)));
      }
      setSelectedIds(new Set());
      setDetailOrder(null);
      setActionOrder(null);
      setForceMoveModalOrders(null);
      playSuccessBeep();
      const targetLabelMap: Record<ForceMoveTargetStatus, string> = {
        new: 'Siap Diproses',
        pending: 'Pending',
        ready_pickup: 'Menunggu Pickup/Drop',
        hold: 'On Hold',
        handed_over: 'Selesai',
        cancelled: 'Batal',
      };
      onShowToast(
        `${ids.length} pesanan dipindahkan ke ${targetLabelMap[forceMoveTarget]}`,
        'success'
      );
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memindahkan status pesanan', 'error');
    } finally {
      setSavingForceMove(false);
    }
  };

  const toggleSelectOrder = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (selectedIds.size === filteredOrders.length && filteredOrders.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredOrders.map((o) => o.id)));
    }
  };

  const toggleExpandItems = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyText = (txt: string, label: string) => {
    if (!txt) return;
    navigator.clipboard.writeText(txt);
    onShowToast(`${label} disalin`, 'info');
  };

  const handleReprintChecklistFromProcessing = (targetOrders: OnlineOrder[]) => {
    if (targetOrders.length === 0) return;
    const planned: PlannedOrderWithSeq[] = targetOrders.map((o, idx) => ({
      order: o,
      seqNo: o.daily_seq_no || idx + 1,
      seqDate: o.daily_seq_date || getDefaultSeqDate(setup.closingHour).todayStr,
    }));
    triggerPrint({
      type: 'checklist',
      orders: planned,
      seqDate: planned[0].seqDate,
    });
  };

  const handleReprintPickingFromProcessing = async (
    targetOrders: OnlineOrder[],
    locationMode: ReprintLocationMode = 'locked'
  ) => {
    if (targetOrders.length === 0) return;
    const byBatch = new Map<string, OnlineOrder[]>();
    for (const o of targetOrders) {
      const key = o.batch_id || `BATCH-${o.courier_group}`;
      if (!byBatch.has(key)) byBatch.set(key, []);
      byBatch.get(key)!.push(o);
    }
    const blocks: PlannedCourierBlock[] = [];
    const invMap = new Map<string, string>();
    for (const [batchNoSj, list] of byBatch.entries()) {
      const sorted = [...list].sort((a, b) => (a.daily_seq_no || 0) - (b.daily_seq_no || 0));
      const group = sorted[0].courier_group;
      const seqDate = sorted[0].daily_seq_date || getDefaultSeqDate(setup.closingHour).todayStr;
      const itemMap = new Map<string, any>();
      for (const ord of sorted) {
        const seqNo = ord.daily_seq_no || 0;
        for (const it of ord.items) {
          if (it.item_type === 'packaging') continue;
          if (it.item_type === 'gift' && it.check_mode === 'manual_check') continue;
          const cleanSku = String(it.sku || '').trim().toUpperCase();
          const prev = itemMap.get(cleanSku);
          if (prev) {
            prev.qty_req += it.qty;
            if (seqNo && !prev.orderSeqNos.includes(seqNo)) prev.orderSeqNos.push(seqNo);
          } else {
            itemMap.set(cleanSku, {
              sku: cleanSku,
              nama_produk: it.nama_produk,
              size: it.size || '-',
              qty_req: it.qty,
              orderSeqNos: seqNo ? [seqNo] : [],
              orderNos: [ord.order_no],
            });
          }
        }
      }
      const meta = pickingProgress.batchMetaMap.get(batchNoSj.toUpperCase());
      if (meta?.invoicePicking) invMap.set(batchNoSj, meta.invoicePicking);
      const pickingItems = Array.from(itemMap.values());
      blocks.push({
        courierGroup: group,
        label: COURIER_GROUP_LABELS[sorted[0].courier_group] || sorted[0].courier_name,
        batchNoSj,
        seqDate,
        seqStart: sorted[0].daily_seq_no || 1,
        seqEnd: sorted[sorted.length - 1].daily_seq_no || sorted.length,
        plannedOrders: sorted.map((order, i) => ({
          order,
          seqNo: order.daily_seq_no || i + 1,
          seqDate,
        })),
        pickingItems,
        totalOrders: sorted.length,
        totalPickQty: pickingItems.reduce((s, it) => s + it.qty_req, 0),
      });
    }

    try {
      const resolved = await resolveOnlineReprintPickingBlocks({
        blocks,
        stockMap,
        setup,
        productCatalog,
        marketplace,
        locationMode,
        existingInvoiceMap: invMap,
      });
      triggerPrint({ type: 'picking_sj', blocks: resolved.blocks, invoiceMap: resolved.invoiceMap });
    } catch (err: any) {
      console.warn('[OnlineMarketplaceTab] Fallback cetak ulang tanpa sinkron picking_list:', err);
      triggerPrint({ type: 'picking_sj', blocks, invoiceMap: invMap });
    }
  };

  const handlePrintLabelA6Orders = (targetOrders: OnlineOrder[]) => {
    if (!targetOrders || targetOrders.length === 0) {
      onShowToast('Tidak ada pesanan untuk dicetak Label A6', 'warning');
      return;
    }
    const sorted = [...targetOrders].sort(
      (a, b) => (a.daily_seq_no || 999999) - (b.daily_seq_no || 999999)
    );
    triggerPrint({ type: 'label_a6', orders: sorted });
  };

  const renderItemRows = (order: OnlineOrder, hideLokasi = false) => {
    const isExpanded = expandedOrderIds.has(order.id);
    const visibleItems = isExpanded ? order.items : order.items.slice(0, 3);
    const hiddenCount = order.items.length - visibleItems.length;

    return (
      <div className="space-y-1.5">
        {visibleItems.map((it, idx) => {
          const cleanSku = String(it.sku || '').trim().toUpperCase();
          const avail = stockMap.get(cleanSku);
          const lokasiLabel = avail?.primaryLokasi && avail.primaryLokasi !== '-' ? avail.primaryLokasi : it.lokasi || '-';
          const whQty = avail?.warehouseTotalQty;

          const pickKey = `${order.id}::${idx}::${it.sku}`;
          const pickProg =
            order.wms_status === 'processing' || order.wms_status === 'packed' || order.wms_status === 'ready_pickup'
              ? pickingProgress.itemStatusMap.get(pickKey)
              : undefined;

          return (
            <div key={`${it.sku}-${idx}`} className="text-xs leading-snug">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {it.nama_produk}
                  </span>
                  {it.size && it.size !== '-' && (
                    <span className="text-slate-500 dark:text-slate-400"> ({it.size})</span>
                  )}
                </div>
                <span className="font-extrabold text-slate-900 dark:text-white tabular-nums shrink-0">
                  ×{it.qty}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {it.sku}
                </span>

                {!hideLokasi && it.item_type !== 'packaging' && (
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-mono font-bold border ${
                      whQty === 0
                        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                        : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <MapPin className="w-2.5 h-2.5 shrink-0" />
                    {lokasiLabel}
                    {typeof whQty === 'number' ? ` [${whQty}]` : ''}
                  </span>
                )}

                {it.item_type === 'gift' && (
                  <span
                    title={it.promo_gift_name ? `Promo Freegift: ${it.promo_gift_name}` : 'Item Hadiah'}
                    className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800"
                  >
                    Hadiah
                  </span>
                )}
                {it.item_type === 'packaging' && (
                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                    Kemasan
                  </span>
                )}
                {it.item_type === 'sale' && !it.is_master_mapped && (
                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                    SKU Baru
                  </span>
                )}

                {pickProg?.status === 'picked' && (
                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700">
                    ✓ Picked
                  </span>
                )}
                {pickProg?.status === 'picking' && (
                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                    Sedang Dipick{pickProg.pickedQty > 0 ? ` (${pickProg.pickedQty}/${pickProg.requiredQty})` : ''}
                  </span>
                )}
                {pickProg?.status === 'waiting_blok_f' && (
                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700">
                    Menunggu Blok F
                  </span>
                )}
                {pickProg?.status === 'waiting' && (
                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                    Menunggu Pick
                  </span>
                )}
                {pickProg?.status === 'short' && (
                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-rose-600 text-white border border-rose-600">
                    Kurang {pickProg.shortQty}
                  </span>
                )}
              </div>

              {!hideLokasi &&
                (pickProg?.status === 'short' || (whQty === 0 && it.item_type !== 'packaging')) &&
                avail?.storeStocks &&
                avail.storeStocks.length > 0 && (
                  <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                    Store: {avail.storeStocks.map((s) => `${s.store} [${s.qty}]`).join(' · ')}
                  </div>
                )}
            </div>
          );
        })}

        {order.items.length > 3 && (
          <button
            type="button"
            onClick={(e) => toggleExpandItems(order.id, e)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline pt-0.5"
          >
            {isExpanded ? (
              <>
                <ChevronUp className="w-3 h-3" /> Sembunyikan item
              </>
            ) : (
              <>
                <ChevronDown className="w-3 h-3" /> Tampilkan semua (+{hiddenCount} item lagi)
              </>
            )}
          </button>
        )}
      </div>
    );
  };

  const renderPrimaryCta = (order: OnlineOrder, compact = false) => {
    const cls = compact
      ? 'w-full max-w-full py-1 px-1.5 rounded-lg text-[10.5px] leading-tight font-bold text-center whitespace-normal break-words'
      : 'flex-1 h-10 sm:h-9 px-3 rounded-xl text-xs font-bold';

    if (order.wms_status === 'hold') {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleConfirmHoldPulled(order);
          }}
          disabled={processingAction}
          title="Konfirmasi Paket Sudah Ditarik"
          className={`${cls} bg-rose-600 hover:bg-rose-700 text-white`}
        >
          {compact ? 'Tarik Paket' : 'Konfirmasi Ditarik'}
        </button>
      );
    }
    if (order.wms_status === 'preorder') {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleReleasePreorder(order);
          }}
          disabled={processingAction}
          title="Lepas Pre-order ke Siap Diproses"
          className={`${cls} bg-indigo-600 hover:bg-indigo-700 text-white`}
        >
          {compact ? 'Lepas PO' : 'Lepas ke Siap Proses'}
        </button>
      );
    }
    if (order.wms_status === 'check') {
      const hasBeenProcessed = Boolean(order.batch_id || order.daily_seq_no != null);
      if (!hasBeenProcessed) {
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleResolveCheck(order, 'return_active');
            }}
            disabled={processingAction}
            title="Kembalikan ke Siap Diproses (belum pernah diproses batch)"
            className={`${cls} bg-indigo-600 hover:bg-indigo-700 text-white`}
          >
            {compact ? 'Kembalikan' : 'Kembalikan ke Siap Diproses'}
          </button>
        );
      }
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleResolveCheck(order, 'mark_handed_over');
          }}
          disabled={processingAction}
          title="Tandai Sudah Dikirim ke Kurir"
          className={`${cls} bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50`}
        >
          {compact ? 'Terkirim' : 'Tandai Terkirim'}
        </button>
      );
    }
    if (order.wms_status === 'pending') {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleRestoreFromPending(order);
          }}
          disabled={processingAction}
          title="Selesai Pending / Aktifkan Kembali"
          className={`${cls} bg-indigo-600 hover:bg-indigo-700 text-white`}
        >
          {compact ? 'Aktifkan' : 'Aktifkan Kembali'}
        </button>
      );
    }
    return null;
  };

  const statusTabs: Array<{ key: StatusTabKey; label: string; count: number; urgent?: boolean }> = [
    { key: 'semua', label: 'Semua', count: tabCounts.counts.semua },
    { key: 'siap_diproses', label: 'Siap Diproses', count: tabCounts.counts.siap_diproses },
    { key: 'preorder', label: 'Pre-order', count: tabCounts.counts.preorder },
    { key: 'sedang_diproses', label: 'Sedang Diproses', count: tabCounts.counts.sedang_diproses },
    { key: 'menunggu_pickup', label: 'Menunggu Pickup/Drop', count: tabCounts.counts.menunggu_pickup },
    { key: 'pending', label: 'Pending', count: tabCounts.counts.pending },
    { key: 'tahan', label: 'On Hold', count: tabCounts.counts.tahan, urgent: tabCounts.counts.tahan > 0 },
    { key: 'perlu_dicek', label: 'Perlu Dicek', count: tabCounts.counts.perlu_dicek },
    { key: 'selesai', label: 'Selesai', count: tabCounts.counts.selesai },
    { key: 'batal', label: 'Batal', count: tabCounts.counts.batal },
    { key: 'pengembalian', label: 'Pengembalian', count: tabCounts.counts.pengembalian },
  ];

  return (
    <div className="w-full max-w-full mx-auto px-0 sm:px-1 space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ORDER_IMPORT_ACCEPT}
        onChange={handleFileSelected}
        className="hidden"
      />
      {marketplace === 'website' && (
        <input
          ref={addressFileInputRef}
          type="file"
          multiple
          accept={ORDER_IMPORT_ACCEPT}
          onChange={handleAddressFileSelected}
          className="hidden"
        />
      )}

      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 shadow-2xs space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="min-w-[240px] flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                {meta.title}
              </h2>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {(orders.filter((o) => !['handed_over', 'cancelled', 'returned'].includes(o.wms_status)).length +
                  archiveCounts.selesai +
                  archiveCounts.batal +
                  archiveCounts.pengembalian).toLocaleString('id-ID')}{' '}
                pesanan
              </span>
            </div>
            <div className={`${lastJob ? 'flex' : 'hidden sm:flex'} flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5`}>
              {lastJob ? (
                <>
                  <span>
                    Impor terakhir:{' '}
                    <b>
                      {new Date(lastJob.created_at).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </b>
                  </span>
                  <span>·</span>
                  <span>
                    {lastJob.import_mode === 'semua_audit' ? 'Tab Semua (Audit)' : 'Tab Perlu Dikirim'}
                  </span>
                  {minutesSinceLastImport !== null &&
                    minutesSinceLastImport > setup.importStaleness.regulerWarnMin && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-bold border ${
                          minutesSinceLastImport > setup.importStaleness.regulerBlockMin
                            ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                            : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                        }`}
                      >
                        Jeda {minutesSinceLastImport} mnt
                      </span>
                    )}
                </>
              ) : (
                <span>Impor file Tab Perlu Dikirim untuk proses cepat, atau Tab Semua untuk audit batal.</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <button
                type="button"
                disabled={Boolean(importProgress) || savingImport}
                onClick={() => fileInputRef.current?.click()}
                className="py-1.5 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 disabled:cursor-not-allowed text-white shadow-xs flex items-center gap-1.5 h-9 whitespace-nowrap cursor-pointer transition-colors"
              >
                {importProgress || savingImport ? (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{importProgress ? 'Memproses...' : savingImport ? 'Menyimpan...' : 'Impor Excel/CSV'}</span>
              </button>

              <button
                type="button"
                onClick={() => loadAll(true)}
                disabled={refreshing}
                title="Sinkronkan data cloud & status picking"
                aria-label="Sinkronkan data"
                className="p-2 h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loadingStock ? 'animate-spin' : ''}`} />
              </button>

              <div className="relative">
                <button
                  ref={utilityBtnRef}
                  type="button"
                  onClick={() => setIsUtilityMenuOpen((v) => !v)}
                  className="p-2 h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Menu utilitas"
                  aria-expanded={isUtilityMenuOpen}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                <ResponsiveMenuPopover
                  isOpen={isUtilityMenuOpen}
                  onClose={() => setIsUtilityMenuOpen(false)}
                  triggerRef={utilityBtnRef}
                  title={`Utilitas ${meta.label}`}
                  subtitle="Resi massal, riwayat impor & cetak dokumen"
                  desktopWidth={240}
                >
                  {marketplace === 'website' && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityMenuOpen(false);
                        addressFileInputRef.current?.click();
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-indigo-50 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 font-semibold cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" /> Impor File Alamat Website
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      setBulkResiText('');
                      setShowBulkResiModal(true);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" /> Input / Ubah Resi Massal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      setShowHistoryModal(true);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 shrink-0" /> Riwayat Impor ({importJobs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      setSetupModalInitialTab('umum');
                      setShowSetupModal(true);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 shrink-0" /> Pengaturan Fulfilment
                  </button>
                  {isPromoFreegiftSupportedChannel(marketplace) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityMenuOpen(false);
                        setSetupModalInitialTab('promo_freegift');
                        setShowSetupModal(true);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Gift className="w-3.5 h-3.5 shrink-0 text-purple-600 dark:text-purple-400" /> Promo Freegift
                    </button>
                  )}
                  {canViewPickingObstacles && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityMenuOpen(false);
                        setSetupModalInitialTab('store_alert');
                        setShowSetupModal(true);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Store className="w-3.5 h-3.5 shrink-0" /> Urutan Prioritas Store
                    </button>
                  )}
                  {canViewPickingObstacles && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityMenuOpen(false);
                        window.dispatchEvent(
                          new CustomEvent('wms_open_online_cutoff_report', {
                            detail: { marketplace },
                          })
                        );
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" /> Rekap Laporan Cut-Off (PDF/Excel)
                    </button>
                  )}
                  {(activeTab === 'sedang_diproses' || activeTab === 'menunggu_pickup') && uniqueBatches.length > 0 && (
                    <>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                      <button
                        type="button"
                        onClick={() => {
                          setIsUtilityMenuOpen(false);
                          setReprintModalMode('checklist');
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 shrink-0" /> Cetak Ulang Ceklis A4
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsUtilityMenuOpen(false);
                          setReprintModalMode('picking_sj');
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 shrink-0" /> Cetak Ulang SJ Picking A4
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsUtilityMenuOpen(false);
                          setReprintModalMode('label_a6');
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Tag className="w-3.5 h-3.5 shrink-0" /> Cetak Label A6 (Pilih Batch)
                      </button>
                    </>
                  )}
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      const targets =
                        selectedIds.size > 0
                          ? filteredOrders.filter((o) => selectedIds.has(o.id))
                          : filteredOrders;
                      handlePrintLabelA6Orders(targets);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Tag className="w-3.5 h-3.5 shrink-0" />{' '}
                    {selectedIds.size > 0
                      ? `Cetak Label A6 (${selectedIds.size} Dipilih)`
                      : 'Cetak Label A6 (Tab Ini)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      if (filteredOrders.length === 0) {
                        onShowToast('Tidak ada pesanan tampil untuk dicetak', 'warning');
                        return;
                      }
                      triggerPrint({ type: 'summary', orders: filteredOrders });
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" /> Cetak Ringkasan Tab Ini
                  </button>
                </ResponsiveMenuPopover>
              </div>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 h-9 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('card')}
                className={`px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                  viewMode === 'card'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kartu</span>
              </button>
            </div>
          </div>
        </div>

        {/* Alert Banners */}
        {tabCounts.counts.tahan > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('tahan')}
            className="w-full text-left flex items-center justify-between gap-2 p-2.5 rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-xs"
          >
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>
                <b>{tabCounts.counts.tahan} pesanan berstatus On Hold</b> (dibatalkan pembeli setelah diproses). Segera tarik & periksa paketnya!
              </span>
            </div>
            <span className="font-bold underline shrink-0">Lihat</span>
          </button>
        )}

        {(tabCounts.counts.perlu_dicek > 0 || tabCounts.unmappedOrderCount > 0) && (
          <div className="flex flex-wrap gap-2">
            {tabCounts.counts.perlu_dicek > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('perlu_dicek')}
                className="flex-1 min-w-[240px] text-left flex items-center justify-between gap-2 p-2.5 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    <b>{tabCounts.counts.perlu_dicek} pesanan Perlu Dicek</b> (hilang dari Tab Perlu Dikirim — cek apakah batal atau sudah dikirim)
                  </span>
                </div>
                <span className="font-bold underline shrink-0">Cek</span>
              </button>
            )}
            {tabCounts.unmappedOrderCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('siap_diproses');
                  setOnlyUnmappedSku(true);
                }}
                className="flex-1 min-w-[240px] text-left flex items-center justify-between gap-2 p-2.5 rounded-xl border border-amber-200 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <b>{tabCounts.unmappedOrderCount} pesanan</b> memiliki SKU belum terdaftar di Master Produk
                  </span>
                </div>
                <span className="font-bold underline shrink-0">Filter</span>
              </button>
            )}
          </div>
        )}

        {/* Banner Hambatan Picking Ringkas (Kurang / Lebih Ambil / Salah Ambil SKU — Admin/Warehouse & CS Marketplace) */}
        {canViewPickingObstacles && (activeTab === 'sedang_diproses' || activeTab === 'menunggu_pickup') && (() => {
          const { activeShortAlerts, activeOverAlerts, activeWrongAlerts, resolvedCount } =
            partitionPickingObstaclesForBanner(
              pickingProgress.shortPickAlerts,
              pickingProgress.overPickAlerts,
              pickingProgress.wrongSkuAlerts,
              pickingProgress.obstacleResolutions
            );
          return (
            <PickingObstaclesCompactBar
              activeShortCount={activeShortAlerts.length}
              activeOverCount={activeOverAlerts.length}
              activeWrongCount={activeWrongAlerts.length}
              resolvedCount={resolvedCount}
              shortAlertsPreview={activeShortAlerts}
              stockMap={stockMap}
              productCatalog={productCatalog}
              onOpenModal={() => setShowObstaclesModal(true)}
            />
          );
        })()}

        {/* 7 Tab Status Horizontal Swipe */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {statusTabs.map((t) => {
            const isActive = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setActiveTab(t.key);
                  setSelectedIds(new Set());
                  setArchivePage(1);
                  if (
                    t.key === 'menunggu_pickup' ||
                    t.key === 'selesai' ||
                    t.key === 'batal' ||
                    t.key === 'pengembalian'
                  ) {
                    setDeadlineFilter('ALL');
                  }
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 border transition-colors flex items-center gap-1.5 ${
                  isActive
                    ? t.urgent
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                    : t.urgent
                      ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{t.label}</span>
                <span className="tabular-nums opacity-80">({t.count})</span>
              </button>
            );
          })}
        </div>

        {/* Search & Collapsible Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setArchivePage(1);
              }}
              placeholder="Cari Nama Produk, SKU, #Urut, No. Pesanan, Resi, Batch, atau Penerima..."
              className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setArchivePage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsFilterOpen((v) => !v)}
            className={`py-1.5 px-3 rounded-lg text-xs font-semibold border flex items-center gap-1.5 shrink-0 ${
              activeFilterCount > 0 || isFilterOpen
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 rounded-full bg-indigo-600 text-white text-[10px] tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          <OnlineSortPopoverButton
            value={sortBy}
            onChange={(next) => {
              setSortBy(next);
              setArchivePage(1);
            }}
          />

            {canViewPickingObstacles && !isArchiveTab && (tabStorePullCounts.zeroWhAny > 0 || storePullFilter !== 'ALL') && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setStorePullFilter((prev) =>
                      prev === 'NEEDS_STORE_PULL' || prev === 'ZERO_WH_ANY'
                        ? 'ALL'
                        : tabStorePullCounts.needsStorePull > 0
                        ? 'NEEDS_STORE_PULL'
                        : 'ZERO_WH_ANY'
                    )
                  }
                  className={`py-1.5 px-3 rounded-lg text-xs font-semibold border flex items-center gap-1.5 shrink-0 ${
                    storePullFilter !== 'ALL'
                      ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                  title="Tampilkan pesanan yang stok Gudang-nya 0 dan perlu ambil barang dari Store"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>Tarik Store</span>
                  <span className="px-1.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200 text-[10px] tabular-nums">
                    {tabStorePullCounts.needsStorePull || tabStorePullCounts.zeroWhAny}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowStorePullModal(true)}
                  className="py-1.5 px-3 rounded-lg text-xs font-semibold border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 shrink-0"
                  title="Buat wording permintaan ambil stok ke Store per No. Pesanan"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Wording Store</span>
                </button>
              </>
            )}

          {(activeFilterCount > 0 || searchTerm || sortBy !== 'default') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setCourierGroupFilter('ALL');
                setResiFilter('ALL');
                setDeadlineFilter('ALL');
                setSeqDateFilter('ALL');
                setBatchFilter('ALL');
                setSortBy('default');
                setArchiveDateFrom('');
                setArchiveDateTo('');
                setArchivePage(1);
                setOnlyUnmappedSku(false);
                setStorePullFilter('ALL');
              }}
              className="py-1.5 px-2.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 flex items-center gap-1 shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>

        {/* Collapsible Filter Panel */}
        {isFilterOpen && (
          <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Opsi Pengiriman:</span>
              <button
                type="button"
                onClick={() => {
                  setCourierGroupFilter('ALL');
                  setArchivePage(1);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  courierGroupFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                Semua
              </button>
              {DELIVERY_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setCourierGroupFilter(opt.key);
                    setArchivePage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                    courierGroupFilter === opt.key
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Resi:</span>
              <select
                value={resiFilter}
                onChange={(e) => setResiFilter(e.target.value as ResiFilter)}
                className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="ALL">Semua</option>
                <option value="WITH_RESI">Ada Resi</option>
                <option value="NO_RESI">Belum Ada Resi</option>
              </select>
            </div>

            {showDeadlineCol && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Batas Kirim:</span>
                <select
                  value={deadlineFilter}
                  onChange={(e) => setDeadlineFilter(e.target.value as DeadlineFilter)}
                  className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="ALL">Semua</option>
                  <option value="OVERDUE">Lewat Batas</option>
                  <option value="URGENT_6H">Mendesak (&lt; 6 Jam)</option>
                  <option value="TODAY">Hari Ini</option>
                  <option value="TOMORROW">Besok</option>
                  <option value="GT_24H">&gt; 24 Jam</option>
                </select>
              </div>
            )}

            {uniqueSeqDates.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Tgl Proses:</span>
                <select
                  value={seqDateFilter}
                  onChange={(e) => {
                    setSeqDateFilter(e.target.value);
                    setArchivePage(1);
                  }}
                  className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                >
                  <option value="ALL">Semua Tanggal</option>
                  {uniqueSeqDates.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {uniqueBatches.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Batch:</span>
                <select
                  value={batchFilter}
                  onChange={(e) => setBatchFilter(e.target.value)}
                  className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                >
                  <option value="ALL">Semua Batch</option>
                  {uniqueBatches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isArchiveTab && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Rentang Update:</span>
                <input
                  type="date"
                  value={archiveDateFrom}
                  onChange={(e) => {
                    setArchiveDateFrom(e.target.value);
                    setArchivePage(1);
                  }}
                  className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
                <span className="text-slate-400">–</span>
                <input
                  type="date"
                  value={archiveDateTo}
                  onChange={(e) => {
                    setArchiveDateTo(e.target.value);
                    setArchivePage(1);
                  }}
                  className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
            )}

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyUnmappedSku}
                onChange={(e) => setOnlyUnmappedSku(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Hanya SKU Belum Terdaftar
              </span>
            </label>

            {canViewPickingObstacles && !isArchiveTab && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Stok WH &amp; Store:</span>
                <select
                  value={storePullFilter}
                  onChange={(e) => setStorePullFilter(e.target.value as StorePullFilterMode)}
                  className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="ALL">Semua Stok</option>
                  <option value="NEEDS_STORE_PULL">
                    WH 0 · Ada di Store ({tabStorePullCounts.needsStorePull})
                  </option>
                  <option value="ZERO_WH_ANY">
                    Semua WH 0 ({tabStorePullCounts.zeroWhAny})
                  </option>
                  <option value="OUT_OF_STOCK_ALL">
                    Kosong Total WH &amp; Store ({tabStorePullCounts.outOfStockAll})
                  </option>
                </select>
              </div>
            )}
          </div>
        )}

        {/* Bar Proses Batch & Picking di tab Siap Diproses */}
        {activeTab === 'siap_diproses' && filteredOrders.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSelectAllVisible}
                className="py-1 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200"
              >
                {selectedIds.size === filteredOrders.length ? 'Batal Pilih Semua' : 'Pilih Semua'}
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Urutan: Ekspedisi → Waktu Bayar → No. Pesanan (mulai <b className="font-mono">#{seqEstimateMap.startNo}</b>)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  handlePrintLabelA6Orders(
                    selectedIds.size > 0
                      ? filteredOrders.filter((o) => selectedIds.has(o.id))
                      : filteredOrders
                  )
                }
                className="py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
              >
                <Tag className="w-3.5 h-3.5" />
                <span>
                  Label A6 ({selectedIds.size > 0 ? selectedIds.size : filteredOrders.length})
                </span>
              </button>
              {userIsAdmin &&
                selectedIds.size > 0 &&
                (() => {
                  const deletable = filteredOrders.filter(
                    (o) => selectedIds.has(o.id) && canDeleteOnlineOrder(o).allowed
                  );
                  if (deletable.length === 0) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmOrders(deletable)}
                      className="py-1.5 px-2.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-slate-800 dark:hover:bg-rose-950/50 dark:text-rose-300 font-semibold flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus ({deletable.length})
                    </button>
                  );
                })()}
              <button
                type="button"
                onClick={handleOpenProcessModal}
                className="py-1.5 px-3.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>
                  {selectedIds.size > 0
                    ? `Cetak Ceklis & Kirim Picking (${selectedIds.size})`
                    : `Proses Semua, Ceklis & Kirim Picking (${filteredOrders.length})`}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Bar Cetak Ulang, Scan Serah Terima & Pending di tab Sedang Diproses / Menunggu Pickup */}
        {(activeTab === 'sedang_diproses' || activeTab === 'menunggu_pickup') && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {filteredOrders.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllVisible}
                  className="py-1 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200"
                >
                  {selectedIds.size === filteredOrders.length ? 'Batal Pilih Semua' : 'Pilih Semua'}
                </button>
              )}
              {uniqueBatches.length > 0 && (
                <select
                  value={batchFilter}
                  onChange={(e) => setBatchFilter(e.target.value)}
                  className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono"
                >
                  <option value="ALL">Semua Batch</option>
                  {uniqueBatches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {uniqueBatches.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setReprintModalMode('checklist')}
                    className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 font-semibold flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak Ulang Ceklis
                  </button>
                  <button
                    type="button"
                    onClick={() => setReprintModalMode('picking_sj')}
                    className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 font-semibold flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak Ulang SJ Picking
                  </button>
                  <button
                    type="button"
                    onClick={() => setReprintModalMode('label_a6')}
                    className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 font-semibold flex items-center gap-1"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    Cetak Label A6
                  </button>
                </>
              )}

              {selectedIds.size > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      handlePrintLabelA6Orders(filteredOrders.filter((o) => selectedIds.has(o.id)))
                    }
                    className="py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    Label A6 ({selectedIds.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenPendingModal(filteredOrders.filter((o) => selectedIds.has(o.id)))}
                    className="py-1.5 px-2.5 rounded-lg border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-800 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200 font-bold"
                  >
                    Pindahkan ke Pending ({selectedIds.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => openForceMoveModal(filteredOrders.filter((o) => selectedIds.has(o.id)))}
                    className="py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
                  >
                    Pindah Status ({selectedIds.size})
                  </button>
                </>
              )}

              {(activeTab === 'menunggu_pickup' || activeTab === 'sedang_diproses') && (
                <button
                  type="button"
                  onClick={() => setShowHandoverModal(true)}
                  className={
                    activeTab === 'menunggu_pickup'
                      ? 'py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs flex items-center gap-1.5'
                      : 'py-1.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1.5'
                  }
                >
                  <ScanBarcode className="w-3.5 h-3.5" />
                  Scan Serah Terima Kurir
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="print:hidden space-y-2.5">
        {loading || (isArchiveTab && archiveLoading && displayedOrders.length === 0) ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center text-xs text-slate-500 dark:text-slate-400">
            Memuat data pesanan {meta.label}...
          </div>
        ) : displayedOrders.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
            <Package className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Belum ada pesanan di tab ini
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {activeTab === 'siap_diproses'
                ? meta.emptyHint
                : 'Pesanan pada tahap ini akan muncul otomatis di sini.'}
            </p>
          </div>
        ) : viewMode === 'table' ? (
          <>
            {/* Desktop 11-Column Fluid Auto-Scale Table (Border Tegas & Fit-to-Screen) */}
            <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 overflow-x-clip shadow-2xs">
              <StickyTableScrollContainer bottomReserve={isArchiveTab ? 76 : 24}>
                <table className="w-full min-w-[1040px] lg:table-fixed text-left border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800 [&_th]:shadow-[inset_0_-2px_0_0_rgba(203,213,225,1)] dark:[&_th]:shadow-[inset_0_-2px_0_0_rgba(71,85,105,1)]">
                    {!isPostWarehouseTab ? (
                      <tr className="bg-slate-100 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-600 text-[10px] font-extrabold uppercase tracking-wider leading-tight text-slate-600 dark:text-slate-300">
                        <th className="wms-sticky-corner py-2.5 px-2.5 w-[13%] bg-slate-100 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-600">
                          No
                        </th>
                        <th className="py-2.5 px-2 w-[8.5%] border-r border-slate-200 dark:border-slate-700">Opsi Pengiriman</th>
                        <th className="py-2.5 px-2 w-[9.5%] border-r border-slate-200 dark:border-slate-700">Batas Kirim</th>
                        <th className="py-2.5 px-2 w-[11%] border-r border-slate-200 dark:border-slate-700">Status &amp; Resi</th>
                        <th className="py-2.5 px-2 w-[8%] border-r border-slate-200 dark:border-slate-700">Nama Cust</th>
                        <th className="py-2.5 px-2 w-[8%] border-r border-slate-200 dark:border-slate-700">No HP</th>
                        <th className="py-2.5 px-2 w-[9.5%] border-r border-slate-200 dark:border-slate-700">SKU</th>
                        <th className="py-2.5 px-2 w-[13%] border-r border-slate-200 dark:border-slate-700">Nama Produk</th>
                        <th className="py-2.5 px-1.5 w-[3.5%] text-center border-r border-slate-200 dark:border-slate-700">Qty</th>
                        <th className="py-2.5 px-2 w-[7.5%] border-r border-slate-200 dark:border-slate-700">Lokasi</th>
                        <th className="py-2.5 pl-2 pr-3 w-[8.5%] text-right">Aksi</th>
                      </tr>
                    ) : (
                      <tr className="bg-slate-100 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-600 text-[10px] font-extrabold uppercase tracking-wider leading-tight text-slate-600 dark:text-slate-300">
                        <th className="wms-sticky-corner py-2.5 px-2.5 w-[13.5%] bg-slate-100 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-600">
                          No
                        </th>
                        <th className="py-2.5 px-2 w-[9%] border-r border-slate-200 dark:border-slate-700">Opsi Pengiriman</th>
                        <th className="py-2.5 px-2 w-[13%] border-r border-slate-200 dark:border-slate-700">Status &amp; Resi</th>
                        <th className="py-2.5 px-2 w-[9.5%] border-r border-slate-200 dark:border-slate-700">Nama Cust</th>
                        <th className="py-2.5 px-2 w-[9%] border-r border-slate-200 dark:border-slate-700">No HP</th>
                        <th className="py-2.5 px-2 w-[10.5%] border-r border-slate-200 dark:border-slate-700">SKU</th>
                        <th className="py-2.5 px-2 w-[15%] border-r border-slate-200 dark:border-slate-700">Nama Produk</th>
                        <th className="py-2.5 px-1.5 w-[4%] text-center border-r border-slate-200 dark:border-slate-700">Qty</th>
                        <th className="py-2.5 px-2 w-[11%] border-r border-slate-200 dark:border-slate-700">
                          {activeTab === 'menunggu_pickup'
                            ? 'Waktu Siap'
                            : activeTab === 'selesai' || activeTab === 'semua'
                              ? 'Waktu Update'
                              : activeTab === 'batal'
                                ? 'Alasan Batal'
                                : 'Info Pengembalian'}
                        </th>
                        <th className="py-2.5 pl-2 pr-3 w-[5.5%] text-right">Aksi</th>
                      </tr>
                    )}
                  </thead>
                  <tbody className="text-[11.5px]">
                    {displayedOrders.map((order, orderIdx) => {
                      const badge = STATUS_BADGE_MAP[order.wms_status] || STATUS_BADGE_MAP.new;
                      const accent = COURIER_ACCENT[order.courier_group] || COURIER_ACCENT.LAINNYA;
                      const displaySeq =
                        order.daily_seq_no ||
                        (activeTab === 'siap_diproses' ? seqEstimateMap.map.get(order.id) : undefined);
                      const isEstimatedSeq = !order.daily_seq_no && Boolean(displaySeq);
                      const pickSummaryBadge = getOrderPickingBadge(order, pickingProgress);
                      const resiChange = getLatestResiChange(order);
                      const isExpanded = expandedOrderIds.has(order.id);
                      const visibleItems =
                        order.items.length === 0
                          ? [
                              {
                                sku: '-',
                                sku_raw: '-',
                                nama_produk: 'Tidak ada item',
                                size: '-',
                                variation_raw: '',
                                qty: 0,
                                item_type: 'sale' as const,
                                check_mode: 'scan' as const,
                                is_master_mapped: false,
                                lokasi: '-',
                              },
                            ]
                          : isExpanded
                            ? order.items
                            : order.items.slice(0, 3);
                      const hasExpandRow = order.items.length > 3;
                      const hiddenCount = order.items.length - visibleItems.length;
                      const rowSpanCount = visibleItems.length + (hasExpandRow ? 1 : 0);
                      const isFirstRowGroupBorder =
                        orderIdx > 0 ? 'border-t-2 border-slate-300 dark:border-slate-600' : '';
                      const zebraBg =
                        orderIdx % 2 === 1
                          ? 'bg-slate-50/70 dark:bg-slate-800/30'
                          : 'bg-white dark:bg-slate-900';
                      const stickyZebraBg =
                        orderIdx % 2 === 1
                          ? 'bg-slate-50 dark:bg-slate-800'
                          : 'bg-white dark:bg-slate-900';

                      return (
                        <React.Fragment key={order.id}>
                          {visibleItems.map((it, itemIdx) => {
                            const cleanSku = String(it.sku || '').trim().toUpperCase();
                            const avail = stockMap.get(cleanSku);
                            const lokasiLabel =
                              it.item_type === 'packaging'
                                ? '-'
                                : avail?.primaryLokasi && avail.primaryLokasi !== '-'
                                  ? avail.primaryLokasi
                                  : it.lokasi || '-';
                            const whQty = avail?.warehouseTotalQty;
                            const pickKey = `${order.id}::${itemIdx}::${it.sku}`;
                            const itemPickProg =
                              order.wms_status === 'processing' ||
                              order.wms_status === 'packed' ||
                              order.wms_status === 'ready_pickup' ||
                              order.wms_status === 'pending'
                                ? pickingProgress.itemStatusMap.get(pickKey)
                                : undefined;

                            return (
                              <tr
                                key={`${order.id}-item-${itemIdx}`}
                                className={`${zebraBg} hover:bg-indigo-50/40 dark:hover:bg-slate-800/70 transition-colors ${
                                  itemIdx === 0 ? isFirstRowGroupBorder : 'border-t border-slate-200 dark:border-slate-800'
                                }`}
                              >
                                {itemIdx === 0 && (
                                  <>
                                    {/* 1. No + Tgl Proses + No. Pesanan (Sticky Left — Seragam Shopee & TikTok) */}
                                    <td
                                      rowSpan={rowSpanCount}
                                      className={`py-2.5 px-2.5 align-top sticky left-0 z-10 ${stickyZebraBg} border-r border-slate-300 dark:border-slate-700 ${accent.borderLeft}`}
                                    >
                                      <div className="flex items-start gap-1.5">
                                        {(activeTab === 'siap_diproses' ||
                                          activeTab === 'sedang_diproses' ||
                                          activeTab === 'menunggu_pickup') && (
                                          <input
                                            type="checkbox"
                                            checked={selectedIds.has(order.id)}
                                            onClick={(e) => e.stopPropagation()}
                                            onChange={() => toggleSelectOrder(order.id)}
                                            className="mt-0.5 rounded border-slate-300 text-indigo-600 shrink-0"
                                          />
                                        )}
                                        <div className="min-w-0 flex-1">
                                          {(displaySeq || order.daily_seq_date) && (
                                            <div className="flex flex-wrap items-center gap-1 mb-1">
                                              {displaySeq && (
                                                <span
                                                  title={
                                                    isEstimatedSeq
                                                      ? 'Estimasi nomor urut (dikunci saat proses)'
                                                      : `No. Urut permanen (${order.daily_seq_date || '-'})`
                                                  }
                                                  className={`px-1.5 py-0.5 rounded font-mono text-[10.5px] font-extrabold tabular-nums ${
                                                    isEstimatedSeq
                                                      ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                                      : 'bg-indigo-600 text-white'
                                                  }`}
                                                >
                                                  #{displaySeq}
                                                </span>
                                              )}
                                              {order.daily_seq_date && (
                                                <span className="px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                                  {formatSeqDateShort(order.daily_seq_date)}
                                                </span>
                                              )}
                                            </div>
                                          )}
                                          <div className="flex items-start gap-1 min-w-0">
                                            <button
                                              type="button"
                                              onClick={() => setDetailOrder(order)}
                                              className="font-mono font-bold text-[11px] text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline text-left break-all cursor-pointer"
                                              title="Klik untuk melihat detail pesanan"
                                            >
                                              {order.order_no}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={(e) => handleCopyOrderNo(order.order_no, e)}
                                              className="p-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded cursor-pointer shrink-0 transition-colors"
                                              title="Salin nomor pesanan"
                                              aria-label={`Salin ${order.order_no}`}
                                            >
                                              {copiedOrderNo === order.order_no ? (
                                                <Check className="w-3 h-3 text-emerald-500" />
                                              ) : (
                                                <Copy className="w-3 h-3" />
                                              )}
                                            </button>
                                          </div>
                                          {order.batch_id && (
                                            <div className="font-mono text-[9px] text-indigo-600 dark:text-indigo-400 break-all mt-0.5">
                                              {order.batch_id}
                                            </div>
                                          )}
                                          {order.urgent_resi_alert && (
                                            <span className="inline-block mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-bold border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                                              Resi Mendesak
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </td>

                                    {/* 2. Opsi Pengiriman */}
                                    <td rowSpan={rowSpanCount} className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                      <span
                                        className={`inline-block px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${accent.badgeCls}`}
                                      >
                                        {order.courier_name || COURIER_GROUP_LABELS[order.courier_group]}
                                      </span>
                                      {order.courier_raw &&
                                        order.courier_raw.toLowerCase() !== (order.courier_name || '').toLowerCase() && (
                                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 break-words">
                                            {order.courier_raw}
                                          </div>
                                        )}
                                    </td>

                                    {/* 3. Batas Kirim / Waktu Order (Hanya tab kerja gudang) */}
                                    {showDeadlineCol && (
                                      <td rowSpan={rowSpanCount} className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                        {order.ship_by_deadline ? (
                                          <OnlineDeadlineCountdown
                                            deadlineStr={order.ship_by_deadline}
                                            serviceTier={order.service_tier}
                                            variant="table"
                                            isActive={isTabActive}
                                          />
                                        ) : (
                                          <div className="space-y-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                                            <div className="text-[9px] font-sans uppercase tracking-wide text-slate-400">
                                              {order.paid_at ? 'Waktu Bayar' : 'Waktu Order'}
                                            </div>
                                            <div>{order.paid_at || order.order_created_at || '-'}</div>
                                          </div>
                                        )}
                                      </td>
                                    )}

                                    {/* 4. Status, Status Picking & Resi */}
                                    <td rowSpan={rowSpanCount} className="py-2.5 px-2 align-top space-y-1 border-r border-slate-200 dark:border-slate-700/80">
                                      <span
                                        className={`inline-block px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${badge.cls}`}
                                      >
                                        {badge.label}
                                      </span>
                                      {pickSummaryBadge && (
                                        <div>
                                          <span
                                            className={`inline-block px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${pickSummaryBadge.cls}`}
                                          >
                                            {pickSummaryBadge.label}
                                          </span>
                                        </div>
                                      )}
                                      <OnlineOrderPackingStatus
                                        order={order}
                                        packInfo={lookupOnlinePackingInfo(onlinePackingIndex, order)}
                                        pickSummaryLabel={pickSummaryBadge?.label}
                                      />
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span
                                          className="font-mono text-[10px] text-slate-700 dark:text-slate-200 break-all"
                                          title={order.tracking_no}
                                        >
                                          {order.tracking_no || 'Belum ada resi'}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openResiEditModal(order);
                                          }}
                                          className="px-1.5 py-0.5 rounded text-[9px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-0.5"
                                          title={order.tracking_no ? 'Ubah No. Resi' : 'Input No. Resi manual'}
                                        >
                                          <Pencil className="w-2.5 h-2.5" />
                                          {order.tracking_no ? 'Ubah' : 'Input Resi'}
                                        </button>
                                      </div>
                                      {resiChange && (
                                        <div
                                          className="text-[9px] font-mono text-amber-700 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded px-1 py-0.5 break-all"
                                          title={`Resi lama: ${resiChange.oldValue} → Baru: ${resiChange.newValue}`}
                                        >
                                          Resi baru (lama: {resiChange.oldValue})
                                        </div>
                                      )}
                                      {(order.hold_reason ||
                                        order.check_reason ||
                                        (activeTab !== 'batal' && activeTab !== 'pengembalian' ? order.cancel_reason : '') ||
                                        order.pending_reason) && (
                                        <div
                                          className="text-[9.5px] text-rose-600 dark:text-rose-400 line-clamp-2"
                                          title={
                                            order.hold_reason ||
                                            order.check_reason ||
                                            (activeTab !== 'batal' && activeTab !== 'pengembalian' ? order.cancel_reason : '') ||
                                            order.pending_reason
                                          }
                                        >
                                          {order.hold_reason ||
                                            order.check_reason ||
                                            (activeTab !== 'batal' && activeTab !== 'pengembalian' ? order.cancel_reason : '') ||
                                            order.pending_reason}
                                        </div>
                                      )}
                                    </td>

                                    {/* 5. Nama Cust */}
                                    <td rowSpan={rowSpanCount} className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                      <div
                                        className="font-semibold text-[11px] text-slate-900 dark:text-white line-clamp-2 break-words"
                                        title={order.recipient_name}
                                      >
                                        {order.recipient_name || '-'}
                                      </div>
                                      {order.buyer_username && (
                                        <div className="text-[9.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                          @{order.buyer_username}
                                        </div>
                                      )}
                                    </td>

                                    {/* 6. No HP (Hanya No HP — alamat lengkap ada di halaman Detail) */}
                                    <td rowSpan={rowSpanCount} className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                      <div className="font-mono text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 break-all">
                                        {order.recipient_phone || '-'}
                                      </div>
                                    </td>
                                  </>
                                )}

                                {/* 7. SKU (Kolom Terpisah) */}
                                <td className="py-2 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                  <div className="font-mono text-[10.5px] font-bold text-slate-800 dark:text-slate-100 break-all">
                                    {it.sku}
                                  </div>
                                  <div className="flex flex-wrap gap-1 mt-0.5">
                                    {it.item_type === 'gift' && (
                                      <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800">
                                        Hadiah
                                      </span>
                                    )}
                                    {it.item_type === 'packaging' && (
                                      <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                                        Kemasan
                                      </span>
                                    )}
                                    {it.item_type === 'sale' && !it.is_master_mapped && (
                                      <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                                        SKU Baru
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* 8. Nama Produk (Kolom Terpisah) */}
                                <td className="py-2 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                  <div className="font-semibold text-[11px] text-slate-800 dark:text-slate-100 leading-snug break-words">
                                    {it.nama_produk}
                                    {it.size && it.size !== '-' && (
                                      <span className="text-slate-500 dark:text-slate-400"> ({it.size})</span>
                                    )}
                                  </div>
                                  {itemPickProg && itemPickProg.status !== 'manual' && itemPickProg.status !== 'untracked' && (
                                    <div className="mt-0.5">
                                      {itemPickProg.status === 'picked' && (
                                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700">
                                          ✓ Picked
                                        </span>
                                      )}
                                      {itemPickProg.status === 'picking' && (
                                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                                          Dipick ({itemPickProg.pickedQty}/{itemPickProg.requiredQty})
                                        </span>
                                      )}
                                      {itemPickProg.status === 'waiting' && (
                                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                                          Menunggu Pick
                                        </span>
                                      )}
                                      {itemPickProg.status === 'short' && (
                                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-rose-600 text-white border border-rose-600">
                                          Kurang {itemPickProg.shortQty}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>

                                {/* 9. Qty (Kolom Terpisah) */}
                                <td className="py-2 px-1.5 align-top text-center font-extrabold text-slate-900 dark:text-white tabular-nums border-r border-slate-200 dark:border-slate-700/80">
                                  {it.qty}
                                </td>

                                {/* 10. Lokasi (Hanya tab kerja gudang) */}
                                {showLokasiCol && (
                                  <td className="py-2 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                    {it.item_type === 'packaging' ? (
                                      <span className="font-mono text-slate-400">-</span>
                                    ) : (
                                      <span
                                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                          whQty === 0 || isKosongOrEmptyLocation(lokasiLabel)
                                            ? 'bg-rose-50 text-rose-600 border-rose-300 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                                            : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                                        }`}
                                      >
                                        {whQty === 0 && isKosongOrEmptyLocation(lokasiLabel) ? 'Kosong' : lokasiLabel}
                                        {typeof whQty === 'number' ? ` [${whQty}]` : ''}
                                      </span>
                                    )}
                                    {(() => {
                                      const displayStoreStocks = resolveDisplayStoreStocksForItem({
                                        sku: cleanSku,
                                        itemType: it.item_type,
                                        reqQty: Number(it.qty) || 1,
                                        avail,
                                        lokasiLabel,
                                        isShort: itemPickProg?.status === 'short',
                                        setup,
                                        productCatalog,
                                      });
                                      if (displayStoreStocks.length === 0) return null;
                                      return (
                                        <div className="flex flex-wrap gap-1 mt-1">
                                          {displayStoreStocks.map((s) => (
                                            <span
                                              key={s.store}
                                              title={`${resolveStoreFullName(s.store)} (${s.qty} pcs)`}
                                              className="inline-flex items-center max-w-full truncate px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold border bg-rose-50 text-rose-600 border-rose-300 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800"
                                            >
                                              {s.store} [{s.qty}]
                                            </span>
                                          ))}
                                        </div>
                                      );
                                    })()}
                                  </td>
                                )}

                                {/* Kolom Kontekstual Post-Gudang (Waktu Siap / Waktu Update / Alasan Batal / Info Pengembalian) */}
                                {isPostWarehouseTab && itemIdx === 0 && (
                                  <td rowSpan={rowSpanCount} className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                    {activeTab === 'menunggu_pickup' && (
                                      <div className="space-y-0.5">
                                        <div className="font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                                          {formatShortTimestamp(order.shipping_arranged_at || order.updated_at)}
                                        </div>
                                        <div className="text-[9.5px] text-slate-500 dark:text-slate-400">
                                          Siap serah kurir
                                        </div>
                                      </div>
                                    )}
                                    {activeTab === 'semua' && (
                                      <div className="space-y-0.5">
                                        <div className="font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                                          {formatShortTimestamp(order.updated_at)}
                                        </div>
                                        <div
                                          className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-snug break-words line-clamp-2"
                                          title={order.cancel_reason || order.hold_reason || order.marketplace_status || badge.label}
                                        >
                                          {order.cancel_reason || order.hold_reason || order.marketplace_status || badge.label}
                                        </div>
                                      </div>
                                    )}
                                    {activeTab === 'selesai' && (
                                      <div className="space-y-0.5">
                                        <div className="font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                                          {formatShortTimestamp(order.updated_at)}
                                        </div>
                                        <div
                                          className="text-[9.5px] text-emerald-700 dark:text-emerald-400 leading-snug break-words line-clamp-3"
                                          title={order.marketplace_status || 'Selesai'}
                                        >
                                          {order.marketplace_status || 'Selesai'}
                                        </div>
                                      </div>
                                    )}
                                    {activeTab === 'batal' && (
                                      <div
                                        className="text-[10.5px] text-rose-700 dark:text-rose-300 leading-snug break-words line-clamp-3"
                                        title={order.cancel_reason || order.hold_reason || `Dibatalkan di ${meta.label}`}
                                      >
                                        {order.cancel_reason || order.hold_reason || `Dibatalkan di ${meta.label}`}
                                      </div>
                                    )}
                                    {activeTab === 'pengembalian' && (
                                      <div
                                        className="text-[10.5px] text-amber-800 dark:text-amber-300 leading-snug break-words line-clamp-3"
                                        title={order.cancel_reason || order.marketplace_status || 'Pengembalian barang'}
                                      >
                                        {order.cancel_reason || order.marketplace_status || 'Pengembalian barang'}
                                      </div>
                                    )}
                                  </td>
                                )}

                                {/* 11. Aksi (Tanpa tombol Lihat Detail — klik baris membuka detail) */}
                                {itemIdx === 0 && (
                                  <td rowSpan={rowSpanCount} className="py-2.5 px-1.5 align-top text-right">
                                    <div className="flex flex-col items-end gap-1 w-full min-w-0">
                                      {renderPrimaryCta(order, true)}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActionOrder(order);
                                        }}
                                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50"
                                        aria-label="Menu aksi"
                                      >
                                        <MoreHorizontal className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            );
                          })}

                          {hasExpandRow && (
                            <tr
                              className={`${zebraBg} border-t border-slate-200 dark:border-slate-800`}
                            >
                              <td colSpan={showLokasiCol ? 4 : 3} className="py-1 px-2 border-r border-slate-200 dark:border-slate-700/80">
                                <button
                                  type="button"
                                  onClick={(e) => toggleExpandItems(order.id, e)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                                >
                                  {isExpanded ? (
                                    <>
                                      <ChevronUp className="w-3 h-3" /> Sembunyikan item
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDown className="w-3 h-3" /> Tampilkan semua (+{hiddenCount} item lagi)
                                    </>
                                  )}
                                </button>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </StickyTableScrollContainer>
            </div>

            {/* Mobile Compact List-Table (Zero Horizontal Scroll) */}
            <div className="md:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {displayedOrders.map((order) => {
                const badge = STATUS_BADGE_MAP[order.wms_status] || STATUS_BADGE_MAP.new;
                const accent = COURIER_ACCENT[order.courier_group] || COURIER_ACCENT.LAINNYA;
                const displaySeq =
                  order.daily_seq_no ||
                  (activeTab === 'siap_diproses' ? seqEstimateMap.map.get(order.id) : undefined);
                const pickSummaryBadge = getOrderPickingBadge(order, pickingProgress);
                const resiChange = getLatestResiChange(order);

                return (
                  <div
                    key={order.id}
                    className={`p-3 flex items-start justify-between gap-2.5 ${accent.borderLeft}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {displaySeq && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white font-mono text-[10px] font-extrabold shrink-0">
                              #{displaySeq}
                            </span>
                          )}
                          {order.daily_seq_date && (
                            <span className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[9.5px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                              {formatSeqDateShort(order.daily_seq_date)}
                            </span>
                          )}
                          <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                            {order.recipient_name || order.buyer_username || order.order_no}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold border shrink-0 ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                        
                        <span className={`px-1.5 py-0.2 rounded-full font-bold border ${accent.badgeCls}`}>
                          {order.courier_name || COURIER_GROUP_LABELS[order.courier_group]}
                        </span>
                        {pickSummaryBadge && (
                          <span className={`px-1.5 py-0.2 rounded-full font-bold border ${pickSummaryBadge.cls}`}>
                            {pickSummaryBadge.label}
                          </span>
                        )}
                        <div className="inline-flex items-center gap-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(order)}
                            className="font-mono text-slate-700 dark:text-slate-200 font-semibold hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline cursor-pointer"
                            title="Klik untuk melihat detail pesanan"
                          >
                            {order.order_no}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleCopyOrderNo(order.order_no, e)}
                            className="p-0.5 text-slate-400 hover:text-indigo-600 rounded cursor-pointer shrink-0"
                            title="Salin nomor pesanan"
                          >
                            {copiedOrderNo === order.order_no ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                        <OnlineOrderPackingStatus
                          order={order}
                          packInfo={lookupOnlinePackingInfo(onlinePackingIndex, order)}
                          pickSummaryLabel={pickSummaryBadge?.label}
                          compact
                        />
                        {showDeadlineCol && order.ship_by_deadline && (
                          <OnlineDeadlineCountdown
                            deadlineStr={order.ship_by_deadline}
                            serviceTier={order.service_tier}
                            variant="compact"
                            isActive={isTabActive}
                          />
                        )}
                        {resiChange && (
                          <span className="px-1.5 py-0.2 rounded font-mono text-[9.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                            Resi diperbarui
                          </span>
                        )}
                      </div>

                      {(order.hold_reason ||
                        order.check_reason ||
                        order.pending_reason ||
                        ((activeTab === 'batal' || activeTab === 'pengembalian') && order.cancel_reason)) && (
                        <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                          {order.hold_reason || order.check_reason || order.pending_reason || order.cancel_reason}
                        </div>
                      )}

                      {renderItemRows(order, isPostWarehouseTab)}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActionOrder(order);
                      }}
                      className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 text-slate-600 dark:text-slate-300"
                      aria-label="Menu aksi"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* Single-Elevation App Cards */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-4">
            {displayedOrders.map((order) => {
              const badge = STATUS_BADGE_MAP[order.wms_status] || STATUS_BADGE_MAP.new;
              const accent = COURIER_ACCENT[order.courier_group] || COURIER_ACCENT.LAINNYA;
              const displaySeq =
                order.daily_seq_no ||
                (activeTab === 'siap_diproses' ? seqEstimateMap.map.get(order.id) : undefined);
              const pickSummaryBadge = getOrderPickingBadge(order, pickingProgress);

              return (
                <div
                  key={order.id}
                  className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs flex flex-col divide-y divide-slate-100 dark:divide-slate-800 transition-colors ${accent.borderLeft}`}
                >
                  {/* 1. Header */}
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {(activeTab === 'siap_diproses' ||
                        activeTab === 'sedang_diproses' ||
                        activeTab === 'menunggu_pickup') && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(order.id)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleSelectOrder(order.id)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                      )}
                      {displaySeq && (
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-extrabold shrink-0 ${
                            order.daily_seq_no
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                          }`}
                        >
                          #{displaySeq}
                        </span>
                      )}
                      {order.daily_seq_date && (
                        <span className="px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 shrink-0">
                          {formatSeqDateShort(order.daily_seq_date)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(order)}
                            className="font-mono text-xs font-bold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline truncate cursor-pointer text-left"
                            title="Klik untuk melihat detail pesanan"
                          >
                            {order.order_no}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleCopyOrderNo(order.order_no, e)}
                            className="p-0.5 text-slate-400 hover:text-indigo-600 rounded cursor-pointer shrink-0"
                            title="Salin nomor pesanan"
                          >
                            {copiedOrderNo === order.order_no ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Bayar: {order.paid_at || order.order_created_at || '-'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {pickSummaryBadge && (
                        <span className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${pickSummaryBadge.cls}`}>
                          {pickSummaryBadge.label}
                        </span>
                      )}
                      <OnlineOrderPackingStatus
                        order={order}
                        packInfo={lookupOnlinePackingInfo(onlinePackingIndex, order)}
                        pickSummaryLabel={pickSummaryBadge?.label}
                        compact
                      />
                    </div>
                  </div>

                  {/* 2. Subjek & Kurir */}
                  <div className="px-3.5 py-2.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {order.recipient_name || order.buyer_username || '-'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${accent.badgeCls}`}>
                        {order.courier_name || COURIER_GROUP_LABELS[order.courier_group]}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {[order.courier_name, order.recipient_phone, order.city].filter(Boolean).join(' · ')}
                    </div>
                    {(order.hold_reason || order.check_reason || order.pending_reason || order.urgent_resi_alert) && (
                      <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {order.hold_reason ||
                          order.check_reason ||
                          order.pending_reason ||
                          'Mendesak: Resi sudah terbit saat impor pertama'}
                      </div>
                    )}
                  </div>

                  {/* 3. Daftar Barang Lengkap */}
                  <div className="px-3.5 py-2.5 flex-1">{renderItemRows(order, isPostWarehouseTab)}</div>

                  {/* 4. Strip Dokumen 2 Kolom */}
                  <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800 text-[11px]">
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        if (order.tracking_no) copyText(order.tracking_no, 'No. Resi');
                        else openResiEditModal(order);
                      }}
                      className="px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] text-slate-400">No. Resi</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openResiEditModal(order);
                          }}
                          className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          {order.tracking_no ? 'Ubah' : 'Input'}
                        </button>
                      </div>
                      <div className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {order.tracking_no || 'Belum ada'}
                      </div>
                      {(() => {
                        const rc = getLatestResiChange(order);
                        return rc ? (
                          <div className="text-[9px] font-mono text-amber-700 dark:text-amber-300 truncate">
                            Lama: {rc.oldValue}
                          </div>
                        ) : null;
                      })()}
                    </div>
                    <div className="px-3.5 py-2">
                      {showDeadlineCol ? (
                        <>
                          <div className="text-[10px] text-slate-400">Batas Kirim</div>
                          <OnlineDeadlineCountdown
                            deadlineStr={order.ship_by_deadline}
                            serviceTier={order.service_tier}
                            variant="card"
                            isActive={isTabActive}
                          />
                        </>
                      ) : activeTab === 'menunggu_pickup' ? (
                        <>
                          <div className="text-[10px] text-slate-400">Waktu Siap</div>
                          <div className="font-mono text-[10.5px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {formatShortTimestamp(order.shipping_arranged_at || order.updated_at)}
                          </div>
                        </>
                      ) : activeTab === 'selesai' || activeTab === 'semua' ? (
                        <>
                          <div className="text-[10px] text-slate-400">Waktu Update</div>
                          <div className="font-mono text-[10.5px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {formatShortTimestamp(order.updated_at)}
                          </div>
                        </>
                      ) : activeTab === 'batal' ? (
                        <>
                          <div className="text-[10px] text-slate-400">Alasan Batal</div>
                          <div className="text-[10.5px] text-rose-700 dark:text-rose-300 truncate" title={order.cancel_reason || order.hold_reason || ''}>
                            {order.cancel_reason || order.hold_reason || 'Dibatalkan'}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-[10px] text-slate-400">Info Pengembalian</div>
                          <div className="text-[10.5px] text-amber-800 dark:text-amber-300 truncate" title={order.cancel_reason || order.marketplace_status || ''}>
                            {order.cancel_reason || order.marketplace_status || 'Pengembalian'}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 5. Footer Aksi */}
                  <div className="px-3.5 py-2.5 flex items-center justify-end gap-2">
                    {renderPrimaryCta(order, false)}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActionOrder(order);
                      }}
                      className="h-10 sm:h-9 w-10 sm:w-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0"
                      aria-label="Menu aksi"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Paginasi Tab Arsip (Selesai / Batal / Pengembalian) */}
        {isArchiveTab && archiveTotalPages > 1 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              Halaman <b>{archivePage}</b> dari <b>{archiveTotalPages}</b> (Total{' '}
              {(storageMode === 'table' ? archiveTotal : filteredOrders.length).toLocaleString('id-ID')} pesanan)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={archivePage <= 1 || archiveLoading}
                onClick={() => setArchivePage((p) => Math.max(1, p - 1))}
                className="py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={archivePage >= archiveTotalPages || archiveLoading}
                onClick={() => setArchivePage((p) => Math.min(archiveTotalPages, p + 1))}
                className="py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Proses Batch (Ceklis + Kirim Tugas Picking) */}
      {processModalOrders && (
        <OnlineProcessBatchModal
          selectedOrders={processModalOrders}
          allOrders={orders}
          setup={setup}
          stockMap={stockMap}
          onStockMapUpdated={setStockMap}
          loadingStock={loadingStock}
          actor={actorName}
          marketplace={marketplace}
          onClose={() => setProcessModalOrders(null)}
          onPrintChecklist={(plannedOrders, seqDate) =>
            triggerPrint({ type: 'checklist', orders: plannedOrders, seqDate })
          }
          onPrintLabelA6={(plannedOrders) =>
            handlePrintLabelA6Orders(plannedOrders.map((p) => p.order))
          }
          onPrintPickingSj={(blocks, _sMap, invoiceMap) =>
            triggerPrint({ type: 'picking_sj', blocks, invoiceMap })
          }
          onCompleted={(res) => {
            const tiktokOrders = res.updatedOrders.filter((o) => o.marketplace === marketplace);
            setOrders(tiktokOrders);
            setSelectedIds(new Set());
            setProcessModalOrders(null);
            setActiveTab('sedang_diproses');
            playSuccessBeep();
            refreshLiveAvailabilityAndPicking(tiktokOrders, setup, { forceStock: false });

            const waWarnings = res.createdBatches.filter((b) => b.waError).map((b) => b.waError);
            const waSentCount = res.createdBatches.filter((b) => b.waSent).length;
            if (waWarnings.length > 0) {
              onShowToast(
                `${res.createdBatches.length} batch diproses & masuk Tugas Picking App. Gagal kirim WA: ${waWarnings[0]}`,
                'warning'
              );
            } else {
              onShowToast(
                `${res.createdBatches.length} blok tugas picking dikirim ke App${waSentCount > 0 ? ` · ${waSentCount} pesan WA terkirim ke Grup` : ''}`,
                'success'
              );
            }
          }}
          onShowToast={onShowToast}
        />
      )}

      {/* Modal Scan Serah Terima Kurir (Universal) */}
      {showHandoverModal && (
        <OnlineHandoverScanModal
          allOrders={orders}
          saving={processingAction}
          marketplaceLabel={meta.label}
          session={session}
          productCatalog={productCatalog}
          onShowToast={onShowToast}
          onUniversalCommitted={(saved) => {
            setShowHandoverModal(false);
            setSelectedIds(new Set());
            loadAll(false);
            if (saved.items.some((it) => it.source_type === marketplace)) {
              setActiveTab('selesai');
            }
          }}
          onClose={() => !processingAction && setShowHandoverModal(false)}
          onConfirmHandover={handleConfirmHandoverScan}
        />
      )}

      {/* Modal Cetak Ulang Ceklis / SJ Picking / Label A6 (Multi-Batch + Filter Tanggal) */}
      {reprintModalMode && (
        <OnlineReprintBatchModal
          mode={reprintModalMode}
          orders={orders}
          onClose={() => setReprintModalMode(null)}
          onConfirmPrint={(selectedOrders, locationMode) => {
            const mode = reprintModalMode;
            setReprintModalMode(null);
            if (mode === 'checklist') handleReprintChecklistFromProcessing(selectedOrders);
            else if (mode === 'label_a6') handlePrintLabelA6Orders(selectedOrders);
            else void handleReprintPickingFromProcessing(selectedOrders, locationMode || 'locked');
          }}
        />
      )}

      {/* Modal Hambatan Picking & Kroscek Stok */}
      {canViewPickingObstacles && showStorePullModal && (
        <OnlineStorePullModal
          isOpen={showStorePullModal}
          onClose={() => setShowStorePullModal(false)}
          channelLabel={meta.label}
          orders={adaptedOrdersForStorePull}
          selectedOrderIds={selectedIds}
          stockMap={stockMap}
          productCatalog={productCatalog}
          storePriority={setup.storePriority}
          onShowToast={onShowToast}
        />
      )}

      {canViewPickingObstacles && showObstaclesModal && (
        <OnlinePickingObstaclesModal
          marketplaceLabel={meta.label}
          shortPickAlerts={normalizedShortPickAlertsForModal}
          overPickAlerts={stableOverPickAlertsForModal}
          wrongSkuAlerts={stableWrongSkuAlertsForModal}
          storePriority={setup.storePriority}
          productCatalog={productCatalog}
          blokFWaGroupTarget={setup.blokFWaGroupTarget}
          actorName={actorName}
          obstacleResolutions={pickingProgress.obstacleResolutions}
          onResolutionsChange={handleObstacleResolutionsChange}
          onClose={handleCloseObstaclesModal}
          onMoveOrdersToPending={async (orderNos, suggestedReason) => {
            const targetIds = orders
              .filter((o) => orderNos.includes(o.order_no) && o.wms_status !== 'pending')
              .map((o) => o.id);
            if (targetIds.length === 0) {
              onShowToast('Pesanan terdampak sudah berada di tab Pending.', 'info');
              return;
            }
            try {
              const next = await moveOrdersToPending(targetIds, suggestedReason, orders, actorName);
              const filtered = next.filter((o) => o.marketplace === marketplace);
              setOrders(filtered);
              onShowToast(`${targetIds.length} pesanan dipindahkan ke Pending.`, 'success');
              refreshLiveAvailabilityAndPicking(filtered, setup, { forceStock: false });
            } catch (err: any) {
              onShowToast(err?.message || 'Gagal memindahkan ke Pending', 'error');
            }
          }}
          onAfterPickingAction={() => {
            refreshLiveAvailabilityAndPicking(orders, setup, { forceStock: false });
          }}
          onShowToast={onShowToast}
        />
      )}

      {/* Modal Pratinjau Impor */}
      {pendingPreview && (
        <OnlineImportPreviewModal
          preview={pendingPreview}
          saving={savingImport}
          marketplaceLabel={meta.label}
          archiveDaysLimit={archiveDaysLimit}
          onChangeArchiveDaysLimit={handleChangeArchiveDaysLimit}
          onClose={() => {
            if (!savingImport) {
              setPendingPreview(null);
              setLastParsedFile(null);
            }
          }}
          onConfirm={handleConfirmImport}
        />
      )}

      {/* Modal Pengaturan */}
      {showSetupModal && (
        <OnlineFulfilmentSetupModal
          setup={setup}
          storageMode={storageMode}
          isAdmin={userIsAdmin}
          initialTab={setupModalInitialTab}
          marketplace={marketplace}
          productCatalog={productCatalog}
          onClose={() => setShowSetupModal(false)}
          onSave={handleSaveSetup}
          onShowToast={onShowToast}
        />
      )}

      {/* Modal Riwayat Impor */}
      {showHistoryModal && (
        <OnlineImportHistoryModal
          jobs={importJobs}
          marketplaceLabel={meta.label}
          onClose={() => setShowHistoryModal(false)}
        />
      )}

      {/* Modal Detail Pesanan */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
          <div className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[92vh]">
            <div className="sm:hidden flex justify-center pt-2 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {detailOrder.daily_seq_no && (
                    <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-mono text-xs font-extrabold">
                      #{detailOrder.daily_seq_no}
                    </span>
                  )}
                  <span className="font-mono text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    {detailOrder.order_no}
                  </span>
                  
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      (STATUS_BADGE_MAP[detailOrder.wms_status] || STATUS_BADGE_MAP.new).cls
                    }`}
                  >
                    {(STATUS_BADGE_MAP[detailOrder.wms_status] || STATUS_BADGE_MAP.new).label}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Bayar: {detailOrder.paid_at || detailOrder.order_created_at || '-'} · Batas Kirim: {detailOrder.ship_by_deadline || '-'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400" /> Penerima & Pengiriman
                  </div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {detailOrder.recipient_name || '-'} ({detailOrder.buyer_username || '-'})
                  </div>
                  {detailOrder.recipient_phone && (
                    <div className="font-mono text-slate-600 dark:text-slate-300">
                      {detailOrder.recipient_phone}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span className="whitespace-pre-line">{detailOrder.shipping_address || '-'}</span>
                  </div>
                  {isWebsiteAddressIncomplete(detailOrder) && (
                    <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[10.5px] text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <span>
                        Alamat jalan belum lengkap (hanya kota). Gunakan <b>Impor File Alamat Website</b> di menu utilitas agar Label Paket A6 mencetak alamat lengkap.
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-slate-400" /> Kurir, Batch & Resi
                  </div>
                  <div>
                    Grup: <b>{COURIER_GROUP_LABELS[detailOrder.courier_group]}</b> · {detailOrder.courier_name}
                  </div>
                  {detailOrder.batch_id && (
                    <div className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                      Batch: {detailOrder.batch_id}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold">
                      {detailOrder.tracking_no || 'Belum ada resi'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openResiEditModal(detailOrder)}
                        className="px-2 py-1 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <Pencil className="w-3 h-3" /> {detailOrder.tracking_no ? 'Ubah Resi' : 'Input Resi'}
                      </button>
                      {detailOrder.tracking_no && (
                        <button
                          type="button"
                          onClick={() => copyText(detailOrder.tracking_no, 'No. Resi')}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                        >
                          <Copy className="w-3 h-3" /> Salin
                        </button>
                      )}
                    </div>
                  </div>
                  {(() => {
                    const rc = getLatestResiChange(detailOrder);
                    if (!rc) return null;
                    return (
                      <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-2 py-1 break-all">
                        Riwayat resi: diperbarui dari {rc.oldValue} → {rc.newValue}
                      </div>
                    );
                  })()}
                  {detailOrder.buyer_note && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-300">
                      Catatan Pembeli: {detailOrder.buyer_note}
                    </div>
                  )}
                </div>

                {(() => {
                  const fin: OrderFinancialSummary | null = getOrderFinancialSummary(detailOrder);
                  if (!fin) return null;
                  return (
                    <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                        <span>Rincian Keuangan & Pembayaran</span>
                        {fin.payment_method && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {fin.payment_method}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 text-[11px] pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Subtotal Produk</span>
                          <span className="font-mono font-semibold">{formatRupiah(fin.subtotal_products)}</span>
                        </div>
                        {fin.total_discount > 0 && (
                          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                            <span>Total Diskon (Penjual {formatRupiah(fin.seller_discount)} / Platform {formatRupiah(fin.shopee_discount)})</span>
                            <span className="font-mono font-semibold">-{formatRupiah(fin.total_discount)}</span>
                          </div>
                        )}
                        {fin.voucher_seller > 0 && (
                          <div className="flex justify-between text-amber-700 dark:text-amber-300">
                            <span>Voucher Penjual</span>
                            <span className="font-mono">-{formatRupiah(fin.voucher_seller)}</span>
                          </div>
                        )}
                        {fin.voucher_shopee > 0 && (
                          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                            <span>Diskon Platform Bayar</span>
                            <span className="font-mono">-{formatRupiah(fin.voucher_shopee)}</span>
                          </div>
                        )}
                        {(fin.coin_discount > 0 || fin.credit_card_discount > 0) && (
                          <div className="flex justify-between text-slate-600 dark:text-slate-300">
                            <span>Koin / Diskon Kartu</span>
                            <span className="font-mono">-{formatRupiah(fin.coin_discount + fin.credit_card_discount)}</span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-slate-500">Ongkir Dibayar Pembeli</span>
                          <span className="font-mono">{formatRupiah(fin.shipping_paid_by_buyer)}</span>
                        </div>
                        {fin.shipping_discount_est > 0 && (
                          <div className="flex justify-between text-slate-500">
                            <span>Subsidi Ongkir</span>
                            <span className="font-mono">-{formatRupiah(fin.shipping_discount_est)}</span>
                          </div>
                        )}
                        <div className="flex justify-between pt-1.5 mt-1 border-t border-slate-200 dark:border-slate-700 font-extrabold text-slate-900 dark:text-white text-xs">
                          <span>Total Pembayaran</span>
                          <span className="font-mono">{formatRupiah(fin.total_payment)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {(detailOrder.hold_reason || detailOrder.check_reason || detailOrder.cancel_reason || detailOrder.pending_reason) && (
                  <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 space-y-1">
                    <div className="font-bold">Catatan Status Khusus</div>
                    <div>
                      {detailOrder.hold_reason ||
                        detailOrder.check_reason ||
                        detailOrder.cancel_reason ||
                        detailOrder.pending_reason}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-bold text-slate-900 dark:text-white">
                  Rincian Barang ({detailOrder.items.length} item)
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {detailOrder.items.map((it, idx) => {
                    const cleanSku = String(it.sku || '').trim().toUpperCase();
                    const avail = stockMap.get(cleanSku);
                    const lok = avail?.primaryLokasi && avail.primaryLokasi !== '-' ? avail.primaryLokasi : it.lokasi || '-';
                    return (
                      <div key={`${it.sku}-${idx}`} className="p-2.5 bg-white dark:bg-slate-900 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">
                            {it.nama_produk}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                            <span className="font-mono font-bold">{it.sku}</span>
                            {it.size && it.size !== '-' && <span>· Size {it.size}</span>}
                            {it.item_type !== 'packaging' && <span>· Rak {lok}</span>}
                            <span>· {it.check_mode === 'manual_check' ? 'Centang Manual' : 'Scan Barcode'}</span>
                          </div>
                          {(typeof it.discounted_price === 'number' && it.discounted_price > 0) ||
                          (typeof it.subtotal === 'number' && it.subtotal > 0) ? (
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[10.5px] font-mono">
                              {typeof it.original_price === 'number' &&
                                typeof it.discounted_price === 'number' &&
                                it.original_price > it.discounted_price && (
                                  <span className="line-through text-slate-400">
                                    {formatRupiah(it.original_price)}
                                  </span>
                                )}
                              {typeof it.discounted_price === 'number' && it.discounted_price > 0 && (
                                <span className="font-bold text-slate-700 dark:text-slate-200">
                                  {formatRupiah(it.discounted_price)}
                                </span>
                              )}
                              {typeof it.subtotal === 'number' && it.subtotal > 0 && (
                                <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                                  Subtotal: {formatRupiah(it.subtotal)}
                                </span>
                              )}
                            </div>
                          ) : null}
                        </div>
                        <span className="font-extrabold text-sm tabular-nums shrink-0">×{it.qty}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
              {renderPrimaryCta(detailOrder, false)}
              <button
                type="button"
                onClick={() => handlePrintLabelA6Orders([detailOrder])}
                className="h-10 sm:h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 flex items-center gap-1"
              >
                <Tag className="w-3.5 h-3.5" /> Label A6
              </button>
              <button
                type="button"
                onClick={() => openForceMoveModal([detailOrder])}
                className="h-10 sm:h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                Pindah Status
              </button>
              <button
                type="button"
                onClick={() => copyText(detailOrder.order_no, 'No. Pesanan')}
                className="h-10 sm:h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" /> Salin No.
              </button>
              {userIsAdmin && canDeleteOnlineOrder(detailOrder).allowed && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOrders([detailOrder])}
                  className="h-10 sm:h-9 px-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold text-rose-700 dark:text-rose-300 shrink-0 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </button>
              )}
              <button
                type="button"
                onClick={() => setActionOrder(detailOrder)}
                className="h-10 sm:h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold shrink-0 flex items-center gap-1"
              >
                Aksi <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Action Sheet */}
      {actionOrder && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="sm:hidden flex justify-center pt-2 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                  {actionOrder.daily_seq_no ? `#${actionOrder.daily_seq_no} · ` : ''}
                  {actionOrder.order_no}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {actionOrder.recipient_name || '-'} · {actionOrder.courier_name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActionOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 space-y-2 text-xs max-h-[70vh] overflow-y-auto pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => {
                  const target = actionOrder;
                  setActionOrder(null);
                  handlePrintLabelA6Orders([target]);
                }}
                className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
              >
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Cetak Label Paket A6 (100×150mm)
                </div>
                <div className="text-[11px] text-slate-500">Cetak stiker label pengiriman untuk pesanan ini.</div>
              </button>
              {actionOrder.wms_status === 'new' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = actionOrder;
                    setActionOrder(null);
                    openProcessModalForOrders([target]);
                  }}
                  className="w-full text-left p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/40 min-h-[48px]"
                >
                  <div className="font-bold text-indigo-700 dark:text-indigo-300">Proses Ceklis & Kirim Picking</div>
                  <div className="text-[11px] text-indigo-600/90 dark:text-indigo-300/80">Beri nomor urut, cetak ceklis, dan kirim tugas picking.</div>
                </button>
              )}

              {(actionOrder.wms_status === 'processing' ||
                actionOrder.wms_status === 'packed' ||
                actionOrder.wms_status === 'ready_pickup') && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const batchOrders = actionOrder.batch_id
                        ? orders.filter((o) => o.batch_id === actionOrder.batch_id)
                        : [actionOrder];
                      setActionOrder(null);
                      handleReprintChecklistFromProcessing(batchOrders);
                    }}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">Cetak Ulang Lembar Ceklis Batch Ini</div>
                    <div className="text-[11px] text-slate-500">Disusun per nomor urut pesanan.</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const batchOrders = actionOrder.batch_id
                        ? orders.filter((o) => o.batch_id === actionOrder.batch_id)
                        : [actionOrder];
                      setActionOrder(null);
                      handleReprintPickingFromProcessing(batchOrders);
                    }}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">Cetak Ulang SJ Picking Batch Ini</div>
                    <div className="text-[11px] text-slate-500">Disusun per lokasi rak gudang.</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const batchOrders = actionOrder.batch_id
                        ? orders.filter((o) => o.batch_id === actionOrder.batch_id)
                        : [actionOrder];
                      const built = buildPlannedCourierBlocks(
                        batchOrders,
                        [],
                        batchOrders[0]?.daily_seq_date || getDefaultSeqDate(setup.closingHour).todayStr,
                        setup
                      );
                      if (built.blocks[0]) {
                        const meta = actionOrder.batch_id
                          ? pickingProgress.batchMetaMap.get(actionOrder.batch_id.toUpperCase())
                          : undefined;
                        copyText(
                          generateOnlinePickingWaMessage(
                            { ...built.blocks[0], batchNoSj: actionOrder.batch_id || built.blocks[0].batchNoSj },
                            stockMap,
                            meta?.invoicePicking,
                            marketplace
                          ),
                          'Teks WA Picking'
                        );
                      }
                      setActionOrder(null);
                    }}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">Salin Teks WA Picking Batch Ini</div>
                    <div className="text-[11px] text-slate-500">Untuk dikirim ulang ke grup WA picker.</div>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const batchOrders = actionOrder.batch_id
                        ? orders.filter((o) => o.batch_id === actionOrder.batch_id)
                        : [actionOrder];
                      const built = buildPlannedCourierBlocks(
                        batchOrders,
                        [],
                        batchOrders[0]?.daily_seq_date || getDefaultSeqDate(setup.closingHour).todayStr,
                        setup,
                        marketplace
                      );
                      const batchId = actionOrder.batch_id || built.blocks[0]?.batchNoSj;
                      setActionOrder(null);
                      if (!built.blocks[0] || !batchId) return;
                      const meta = pickingProgress.batchMetaMap.get(batchId.toUpperCase());
                      const bfMeta = pickingProgress.blokFBatchMetaMap?.get(batchId.toUpperCase());
                      try {
                        const res = await resendOnlineBatchPickingWa({
                          block: { ...built.blocks[0], batchNoSj: batchId },
                          stockMap,
                          setup,
                          marketplace,
                          whInvoicePicking: meta?.invoicePicking,
                          bfInvoicePicking: bfMeta?.invoicePicking,
                        });
                        const errs = res.details.filter((d) => !d.success && d.error).map((d) => d.error);
                        if (res.sentCount > 0 && errs.length === 0) {
                          onShowToast(`Tugas Picking WA (${res.details.map((d) => d.target).join(', ')}) berhasil dikirim.`, 'success');
                        } else {
                          onShowToast(`Info WA: ${errs[0] || 'Sebagian gagal dikirim ke grup WA.'}`, 'warning');
                        }
                      } catch (err: any) {
                        onShowToast(err?.message || 'Gagal mengirim ke Grup WA Picking', 'error');
                      }
                    }}
                    className="w-full text-left p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 min-h-[48px]"
                  >
                    <div className="font-bold text-emerald-700 dark:text-emerald-300">Kirim ke Grup WA Picking (Fonnte)</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Otomatis routing ke Grup Picking Online &amp; Blok F (-BF).</div>
                  </button>
                </>
              )}

              {(actionOrder.wms_status === 'new' ||
                actionOrder.wms_status === 'processing' ||
                actionOrder.wms_status === 'packed' ||
                actionOrder.wms_status === 'ready_pickup') && (
                <button
                  type="button"
                  onClick={() => {
                    const target = actionOrder;
                    setActionOrder(null);
                    handleOpenPendingModal([target]);
                  }}
                  className="w-full text-left p-3 rounded-xl border border-orange-200 bg-orange-50/70 dark:border-orange-800 dark:bg-orange-950/30 min-h-[48px]"
                >
                  <div className="font-bold text-orange-800 dark:text-orange-300">Pindahkan ke Tab Pending</div>
                  <div className="text-[11px] text-orange-700/90 dark:text-orange-300/80">
                    Untuk barang reject/kosong, tunggu konfirmasi pembeli, atau tunggu barang store.
                  </div>
                </button>
              )}

              {actionOrder.wms_status === 'pending' && (
                <button
                  type="button"
                  onClick={() => handleRestoreFromPending(actionOrder)}
                  className="w-full text-left p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/40 min-h-[48px]"
                >
                  <div className="font-bold text-indigo-700 dark:text-indigo-300">Selesai Pending / Aktifkan Kembali</div>
                  <div className="text-[11px] text-indigo-600/90 dark:text-indigo-300/80">
                    Kembalikan pesanan ke antrean aktif sesuai tahapnya.
                  </div>
                </button>
              )}

              {actionOrder.wms_status === 'preorder' && (
                <button
                  type="button"
                  onClick={() => handleReleasePreorder(actionOrder)}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
                >
                  <div className="font-bold text-slate-900 dark:text-white">Lepas Pre-order ke Siap Diproses</div>
                  <div className="text-[11px] text-slate-500">Barang sudah ready dan siap ikut giliran proses gudang.</div>
                </button>
              )}

              {actionOrder.wms_status === 'hold' && (
                <button
                  type="button"
                  onClick={() => handleConfirmHoldPulled(actionOrder)}
                  className="w-full text-left p-3 rounded-xl border border-rose-200 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/40 min-h-[48px]"
                >
                  <div className="font-bold text-rose-700 dark:text-rose-300">Konfirmasi Paket Sudah Ditarik</div>
                  <div className="text-[11px] text-rose-600/90 dark:text-rose-300/80">Tandai paket batal sudah diamankan agar pindah ke tab Batal.</div>
                </button>
              )}

              {actionOrder.wms_status === 'check' && (() => {
                const hasBeenProcessed = Boolean(actionOrder.batch_id || actionOrder.daily_seq_no != null);
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => handleResolveCheck(actionOrder, 'return_active')}
                      className="w-full text-left p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 min-h-[48px]"
                    >
                      <div className="font-bold text-indigo-700 dark:text-indigo-300">
                        {hasBeenProcessed ? 'Kembalikan ke Antrean Aktif' : 'Kembalikan ke Siap Diproses'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Hapus tanda Perlu Dicek dan lanjutkan prosedur normal gudang.
                      </div>
                    </button>
                    {hasBeenProcessed && (
                      <button
                        type="button"
                        onClick={() => handleResolveCheck(actionOrder, 'mark_handed_over')}
                        className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
                      >
                        <div className="font-bold text-emerald-700 dark:text-emerald-400">Tandai Sudah Dikirim ke Kurir</div>
                        <div className="text-[11px] text-slate-500">Pindahkan pesanan yang sudah diproses ke tab Selesai.</div>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleResolveCheck(actionOrder, hasBeenProcessed ? 'mark_hold' : 'mark_cancelled')}
                      className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
                    >
                      <div className="font-bold text-rose-700 dark:text-rose-400">
                        {hasBeenProcessed ? 'Tandai On Hold (Paket Dibatalkan)' : 'Tandai Dibatalkan'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {hasBeenProcessed
                          ? 'Kunci pesanan di tab On Hold supaya paket ditarik.'
                          : 'Pindahkan pesanan yang batal sebelum diproses ke tab Batal.'}
                      </div>
                    </button>
                  </>
                );
              })()}

              <button
                type="button"
                onClick={() => {
                  copyText(actionOrder.order_no, 'No. Pesanan');
                  setActionOrder(null);
                }}
                className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
              >
                <div className="font-bold text-slate-900 dark:text-white">Salin No. Pesanan</div>
                <div className="text-[11px] text-slate-500 font-mono">{actionOrder.order_no}</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = actionOrder;
                  setActionOrder(null);
                  openForceMoveModal([target]);
                }}
                className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
              >
                <div className="font-bold text-slate-900 dark:text-white">Pindah Status (Manual)</div>
                <div className="text-[11px] text-slate-500">
                  Pindahkan ke Pending, Menunggu Pickup, On Hold, Selesai, atau Batal
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = actionOrder;
                  setActionOrder(null);
                  openResiEditModal(target);
                }}
                className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
              >
                <div className="font-bold text-indigo-600 dark:text-indigo-400">
                  {actionOrder.tracking_no ? 'Ubah No. Resi' : 'Input No. Resi Manual'}
                </div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {actionOrder.tracking_no || 'Belum ada resi'}
                </div>
              </button>

              {actionOrder.tracking_no && (
                <button
                  type="button"
                  onClick={() => {
                    copyText(actionOrder.tracking_no, 'No. Resi');
                    setActionOrder(null);
                  }}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
                >
                  <div className="font-bold text-slate-900 dark:text-white">Salin No. Resi</div>
                  <div className="text-[11px] text-slate-500 font-mono">{actionOrder.tracking_no}</div>
                </button>
              )}

              {userIsAdmin && canDeleteOnlineOrder(actionOrder).allowed && (
                <button
                  type="button"
                  onClick={() => {
                    const target = actionOrder;
                    setActionOrder(null);
                    setDeleteConfirmOrders([target]);
                  }}
                  className="w-full text-left p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/30 hover:bg-rose-50 dark:hover:bg-rose-950/50 min-h-[48px]"
                >
                  <div className="font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Pesanan (Belum Diproses)
                  </div>
                  <div className="text-[11px] text-rose-600/90 dark:text-rose-300/80">
                    Khusus Superadmin · Hapus permanen pesanan yang belum masuk batch picking.
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {deleteConfirmOrders && (
        <OnlineDeleteOrderConfirmModal
          ordersToDelete={deleteConfirmOrders}
          marketplaceLabel={meta.label}
          deleting={deletingOrders}
          onClose={() => setDeleteConfirmOrders(null)}
          onConfirm={handleConfirmDeleteOrders}
        />
      )}

      {/* ================================================================= */}
      {/* PRINT TEMPLATES A4: (1) LEMBAR CEKLIS ADMIN & (2) SJ PICKING RAK  */}
      {/* ================================================================= */}
      {isTabActive && printPayload && printPayload.type !== 'label_a6' && (
        <style>{A4_PRINT_PAGE_STYLE}</style>
      )}
      {isTabActive && printPayload?.type === 'checklist' && (() => {
        const groupedByOption = new Map<
          string,
          { label: string; rank: number; list: PlannedOrderWithSeq[] }
        >();
        for (const entry of printPayload.orders) {
          const g = entry.order.courier_group || 'LAINNYA';
          const rank = g === 'INSTAN' ? 1 : g === 'SAMEDAY' ? 2 : g === 'JNE' ? 3 : 4;
          if (!groupedByOption.has(g)) {
            groupedByOption.set(g, {
              label: COURIER_GROUP_LABELS[g] || g,
              rank,
              list: [],
            });
          }
          groupedByOption.get(g)!.list.push(entry);
        }
        const blocksToPrint = Array.from(groupedByOption.entries())
          .sort((a, b) => a[1].rank - b[1].rank)
          .map(([key, val]) => ({
            key,
            label: val.label,
            courierGroup: key as CourierGroup,
            list: [...val.list].sort((a, b) => a.seqNo - b.seqNo),
          }));

        return (
          <OnlineChecklistA4PrintView
            platformTitle={meta.upperTitle}
            blocks={blocksToPrint}
            seqDate={printPayload.seqDate}
            stockMap={stockMap}
            setup={setup}
            productCatalog={productCatalog}
          />
        );
      })()}

      {printPayload?.type === 'picking_sj' && (
        <div className="hidden print:block bg-white text-black wms-a4-print-root">
          {printPayload.blocks.map((block, bIdx) => {
            const invoiceCode = printPayload.invoiceMap?.get(block.batchNoSj) || block.batchNoSj;
            const qrSrc = printQrMap[block.batchNoSj];
            const isBlokFBlock = block.zone === 'BLOK_F' || isBlokFSjCode(block.batchNoSj);
            const hasAllocated = Array.isArray(block.allocatedItems) && block.allocatedItems.length > 0;
            const printRows = hasAllocated
              ? sortPickingItemsByLocationPriority(block.allocatedItems!, (it) => it.lokasi || '-').map((it) => {
                  const isKosong = it.isKosong || isKosongOrEmptyLocation(it.lokasi);
                  const resolvedStores =
                    it.storeStocks && it.storeStocks.length > 0
                      ? it.storeStocks
                      : isKosong
                        ? computeDisplayStoreStocksForSku(it.sku, setup, productCatalog)
                        : [];
                  return {
                    key: `${it.sku}-${it.lokasi}-${it.isKosong ? 'k' : 'a'}`,
                    sku: it.sku,
                    nama_produk: it.nama_produk,
                    size: it.size,
                    qty_req: it.qty_req,
                    orderSeqNos: it.orderSeqNos,
                    lok: it.isKosong
                      ? it.kosongReason === 'TERPAKAI_BATCH_LAIN'
                        ? 'KOSONG (TERPAKAI BATCH)'
                        : 'KOSONG'
                      : it.locationDetail || it.lokasi || '-',
                    isKosong,
                    storeStocks: resolvedStores,
                  };
                })
              : sortPickingItemsByLocationPriority(
                  block.pickingItems,
                  (it) => stockMap.get(it.sku)?.primaryLokasi || '-'
                ).map((it) => {
                  const avail = stockMap.get(it.sku);
                  const rawLok = avail?.primaryLokasi || '-';
                  const isEmpty = isKosongOrEmptyLocation(rawLok) || (avail ? avail.warehouseTotalQty === 0 : false);
                  return {
                    key: it.sku,
                    sku: it.sku,
                    nama_produk: it.nama_produk,
                    size: it.size,
                    qty_req: it.qty_req,
                    orderSeqNos: it.orderSeqNos,
                    lok: isEmpty ? 'KOSONG' : rawLok,
                    isKosong: isEmpty,
                    storeStocks: resolveDisplayStoreStocksForItem({
                      sku: it.sku,
                      reqQty: Number(it.qty_req) || 1,
                      avail,
                      lokasiLabel: rawLok,
                      setup,
                      productCatalog,
                    }),
                  };
                });

            return (
              <div key={block.batchNoSj} className={bIdx > 0 ? 'wms-print-page-break' : ''}>
                <table className="w-full border-collapse text-[10px]">
                  <thead>
                    <tr>
                      <th
                        colSpan={6}
                        style={{
                          border: 'none',
                          padding: '0 0 8px 0',
                          backgroundColor: '#ffffff',
                          textAlign: 'left',
                          fontWeight: 'normal',
                        }}
                      >
                        <div className="flex justify-between items-center border-b-2 border-black pb-2 gap-3">
                          <div>
                            {isBlokFBlock && (
                              <div
                                className="inline-block px-2 py-0.5 mb-1 text-[10px] font-black uppercase tracking-wider border-2 border-black"
                                style={{ backgroundColor: '#eef2ff', color: '#3730a3', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                              >
                                ZONA BLOK F — KHUSUS PIC BLOK F (SHOPEE / TIKTOK / IGLIVE / STUDIO)
                              </div>
                            )}
                            <h1 className="text-base font-black uppercase">
                              SURAT JALAN PICKING {isBlokFBlock ? 'BLOK F ' : ''}{meta.upperTitle} — {block.label.toUpperCase()}
                            </h1>
                            <div className="text-[10px] mt-0.5">
                              Batch: <b>{block.batchNoSj}</b> · No: <b>#{block.seqStart} – #{block.seqEnd}</b> ({block.totalOrders} pesanan · {block.totalPickQty} pcs)
                            </div>
                          </div>
                          <div className="flex items-center gap-2 border border-black px-2 py-1 shrink-0">
                            {qrSrc && (
                              <img src={qrSrc} alt={`QR #OUT ${invoiceCode}`} className="w-14 h-14 block" />
                            )}
                            <div className="text-right font-mono text-[9.5px]">
                              <div className="font-bold">Scan WA:</div>
                              <div className="font-black">#OUT {invoiceCode}</div>
                            </div>
                          </div>
                        </div>
                      </th>
                    </tr>
                    <tr
                      className="bg-gray-200"
                      style={{ backgroundColor: '#e5e7eb', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                    >
                      <th className="border border-black p-1.5 w-[14%]">No</th>
                      <th className="border border-black p-1.5 w-[20%]">SKU</th>
                      <th className="border border-black p-1.5 w-[15%]">Lokasi</th>
                      <th className="border border-black p-1.5 w-[35%]">Nama Produk</th>
                      <th className="border border-black p-1.5 w-[8%]">Qty</th>
                      <th className="border border-black p-1.5 w-[8%]">Ceklis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {printRows.map((row) => {
                      const storeFallback =
                        row.storeStocks && row.storeStocks.length > 0
                          ? row.storeStocks.map((s) => `${s.store} [${s.qty}]`).join(', ')
                          : '';
                      return (
                        <tr key={row.key}>
                          <td className="border border-black p-1.5 font-mono font-bold text-[9.5px]">
                            {row.orderSeqNos.map((n) => `#${n}`).join(', ')}
                          </td>
                          <td className="border border-black p-1.5 font-mono font-bold">{row.sku}</td>
                          <td className="border border-black p-1.5 text-center font-mono font-black text-xs bg-gray-100">
                            <div
                              style={
                                row.isKosong
                                  ? { color: '#dc2626', fontWeight: 700, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }
                                  : undefined
                              }
                            >
                              {row.lok}
                            </div>
                            {storeFallback && (
                              <div
                                className="text-[8px] font-bold leading-tight mt-0.5 border-t border-dashed border-gray-500 pt-0.5"
                                style={{ color: '#dc2626', fontWeight: 700, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                              >
                                Store: {storeFallback}
                              </div>
                            )}
                          </td>
                          <td className="border border-black p-1.5">
                            {row.nama_produk} {row.size && row.size !== '-' ? `(${row.size})` : ''}
                          </td>
                          <td className="border border-black p-1.5 text-center font-black text-xs">{row.qty_req}</td>
                          <td className="border border-black p-1.5 text-center">☐</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}

      {/* (3) SURAT JALAN / TANDA TERIMA SERAH TERIMA PAKET KURIR */}
      {printPayload?.type === 'handover_sj' && (() => {
        const byGroup = new Map<string, OnlineOrder[]>();
        for (const o of printPayload.orders) {
          const label = `${COURIER_GROUP_LABELS[o.courier_group]} · ${o.courier_name}`;
          if (!byGroup.has(label)) byGroup.set(label, []);
          byGroup.get(label)!.push(o);
        }
        const totalPcsAll = printPayload.orders.reduce(
          (sum, o) => sum + o.items.reduce((s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty), 0),
          0
        );
        return (
          <div className="hidden print:block bg-white text-black wms-a4-print-root">
            <div className="flex justify-between items-start border-b-2 border-black pb-2 mb-3">
              <div>
                <h1 className="text-base font-black uppercase">
                  SURAT JALAN / TANDA TERIMA PAKET KURIR ({meta.upperTitle})
                </h1>
                <div className="text-[10px]">
                  No. Dokumen: <b>{printPayload.handoverNo}</b> · Diserahkan: {printPayload.handoverAt} · Petugas: {printPayload.actor}
                </div>
              </div>
              <div className="text-right text-[10px] font-mono">
                <div>Total Paket: <b>{printPayload.orders.length}</b></div>
                <div>Total Barang: <b>{totalPcsAll} pcs</b></div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-3 text-[9.5px]">
              {Array.from(byGroup.entries()).map(([label, list]) => (
                <div key={label} className="border border-black px-2 py-1">
                  <b>{label}</b>: {list.length} paket
                </div>
              ))}
            </div>

            <table className="w-full border-collapse text-[9.5px] mb-6">
              <thead>
                <tr className="bg-gray-200">
                  <th className="border border-black p-1 w-[5%]">No</th>
                  <th className="border border-black p-1 w-[9%]">No. Urut</th>
                  <th className="border border-black p-1 w-[17%]">No. Pesanan</th>
                  <th className="border border-black p-1 w-[19%]">No. Resi</th>
                  <th className="border border-black p-1 w-[16%]">Ekspedisi</th>
                  <th className="border border-black p-1 w-[19%]">Penerima</th>
                  <th className="border border-black p-1 w-[6%]">Pcs</th>
                  <th className="border border-black p-1 w-[9%]">Cek</th>
                </tr>
              </thead>
              <tbody>
                {printPayload.orders.map((ord, idx) => {
                  const pcs = ord.items.reduce(
                    (s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty),
                    0
                  );
                  return (
                    <tr key={ord.id}>
                      <td className="border border-black p-1 text-center">{idx + 1}</td>
                      <td className="border border-black p-1 text-center font-mono font-bold">
                        {ord.daily_seq_no ? `#${ord.daily_seq_no}` : '-'}
                      </td>
                      <td className="border border-black p-1 font-mono font-bold">{ord.order_no}</td>
                      <td className="border border-black p-1 font-mono">{ord.tracking_no || '-'}</td>
                      <td className="border border-black p-1">{ord.courier_name}</td>
                      <td className="border border-black p-1">{ord.recipient_name || '-'}</td>
                      <td className="border border-black p-1 text-center font-bold">{pcs}</td>
                      <td className="border border-black p-1 text-center">☐</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="grid grid-cols-2 gap-8 text-[10px] pt-2">
              <div className="text-center">
                <div className="font-bold mb-12">Diserahkan Oleh (Gudang / Admin)</div>
                <div className="border-t border-black pt-1 font-mono">{printPayload.actor}</div>
              </div>
              <div className="text-center">
                <div className="font-bold mb-12">Diterima Oleh (Kurir / Ekspedisi)</div>
                <div className="border-t border-black pt-1 font-mono">(Nama & Tanda Tangan Kurir)</div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Pindahkan ke Tab Pending */}
      {pendingModalOrders && (
        <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="sm:hidden flex justify-center pt-2 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Pindahkan ke Tab Pending ({pendingModalOrders.length})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pesanan tetap dipantau jika ada update terkirim atau batal dari {meta.label}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingModalOrders(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Stok rak kosong / short pick',
                  'Produk reject / defect',
                  'Menunggu barang dari store',
                  'Menunggu konfirmasi customer',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPendingReasonInput(preset)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                      pendingReasonInput === preset
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div>
                <label className="block font-bold text-slate-800 dark:text-slate-100 mb-1">
                  Keterangan Kendala (Wajib)
                </label>
                <textarea
                  rows={3}
                  value={pendingReasonInput}
                  onChange={(e) => setPendingReasonInput(e.target.value)}
                  placeholder="Contoh: Menunggu stok dari Store BTS, atau menunggu konfirmasi ganti warna..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
              <button
                type="button"
                onClick={() => setPendingModalOrders(null)}
                className="py-2 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmMoveToPending}
                disabled={processingAction || !pendingReasonInput.trim()}
                className="py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                Simpan ke Pending
              </button>
            </div>
          </div>
        </div>
      )}

      {printPayload?.type === 'summary' && (
        <div className="hidden print:block p-4 bg-white text-black">
          <div className="flex justify-between items-start border-b-2 border-black pb-2 mb-3">
            <div>
              <h1 className="text-base font-black uppercase">RINGKASAN PESANAN {meta.upperTitle} (JALUR C)</h1>
              <div className="text-[10px]">
                Dicetak: {new Date().toLocaleString('id-ID')} · Total: {printPayload.orders.length} pesanan
              </div>
            </div>
            <div className="text-right text-[10px] font-mono">
              Ekspedisi: {courierGroupFilter === 'ALL' ? 'Semua' : COURIER_GROUP_LABELS[courierGroupFilter]}
            </div>
          </div>
          <table className="w-full border-collapse text-[9.5px]">
            <thead>
              <tr className="bg-gray-200">
                <th className="border border-black p-1 w-[6%]">Urut</th>
                <th className="border border-black p-1 w-[18%]">No. Pesanan & Resi</th>
                <th className="border border-black p-1 w-[14%]">Ekspedisi</th>
                <th className="border border-black p-1 w-[15%]">Penerima</th>
                <th className="border border-black p-1 w-[39%]">SKU & Nama Produk</th>
                <th className="border border-black p-1 w-[8%]">Qty</th>
              </tr>
            </thead>
            <tbody>
              {printPayload.orders.map((order, idx) =>
                order.items.map((it, itemIdx) => (
                  <tr key={`${order.id}-${itemIdx}`}>
                    {itemIdx === 0 && (
                      <>
                        <td rowSpan={order.items.length} className="border border-black p-1 text-center font-bold">
                          #{order.daily_seq_no || idx + 1}
                        </td>
                        <td rowSpan={order.items.length} className="border border-black p-1 font-mono">
                          <div className="font-bold">{order.order_no}</div>
                          {order.tracking_no && <div className="text-[8.5px]">{order.tracking_no}</div>}
                        </td>
                        <td rowSpan={order.items.length} className="border border-black p-1">
                          {order.courier_name || COURIER_GROUP_LABELS[order.courier_group]}
                        </td>
                        <td rowSpan={order.items.length} className="border border-black p-1">
                          {order.recipient_name}
                        </td>
                      </>
                    )}
                    <td className="border border-black p-1">
                      <span className="font-mono font-bold">{it.sku}</span> — {it.nama_produk}
                      {it.size && it.size !== '-' ? ` (${it.size})` : ''}
                    </td>
                    <td className="border border-black p-1 text-center font-bold">{it.qty}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {isTabActive && printPayload?.type === 'label_a6' && (
        <OnlineLabelA6PrintArea
          orders={printPayload.orders}
          qrMap={printQrMap}
          productCatalog={productCatalog}
          marketplace={marketplace}
          onClose={() => setPrintPayload(null)}
        />
      )}

      {/* Modal Input / Ubah No. Resi Manual */}
      {resiEditOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
          <form
            onSubmit={handleSaveResiEdit}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {resiEditOrder.tracking_no ? 'Ubah No. Resi' : 'Input No. Resi Manual'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  {resiEditOrder.daily_seq_no ? `#${resiEditOrder.daily_seq_no} · ` : ''}
                  {resiEditOrder.order_no} · {resiEditOrder.recipient_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResiEditOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                No. Resi ({resiEditOrder.courier_name})
              </label>
              <input
                type="text"
                autoFocus
                value={resiInputDraft}
                onChange={(e) => setResiInputDraft(e.target.value)}
                placeholder="Scan barcode atau ketik No. Resi..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {marketplace === 'woocommerce' &&
                !['handed_over', 'cancelled', 'returned', 'hold'].includes(resiEditOrder.wms_status) && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Menyimpan No. Resi akan memindahkan pesanan WooCommerce ini otomatis ke tab Selesai.
                  </p>
                )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResiEditOrder(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingResi}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {savingResi ? 'Menyimpan...' : 'Simpan Resi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Input / Ubah Resi Massal */}
      {showBulkResiModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
          <form
            onSubmit={handleSaveBulkResi}
            className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Input / Ubah Resi Massal ({meta.label})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Tempel 2 kolom dari Excel/CSV: <span className="font-mono font-semibold">No. Pesanan</span> dan{' '}
                  <span className="font-mono font-semibold">No. Resi</span> (satu pesanan per baris).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkResiModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={7}
              autoFocus
              value={bulkResiText}
              onChange={(e) => setBulkResiText(e.target.value)}
              placeholder={"Contoh:\n41884\t0191260023772206\nEDRG3MXM\t0191260023772207"}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowBulkResiModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingBulkResi}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {savingBulkResi ? 'Memperbarui...' : 'Simpan Semua Resi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Pindah Status Manual (Force) */}
      {forceMoveModalOrders && forceMoveModalOrders.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
          <form
            onSubmit={handleConfirmForceMove}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pindah Status Manual ({forceMoveModalOrders.length} pesanan)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {forceMoveModalOrders.length === 1
                    ? `${forceMoveModalOrders[0].daily_seq_no ? `#${forceMoveModalOrders[0].daily_seq_no} · ` : ''}${forceMoveModalOrders[0].order_no} — ${forceMoveModalOrders[0].recipient_name}`
                    : 'Gunakan untuk melewati tahapan yang ter-skip di lapangan atau merapikan pesanan lama.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForceMoveModalOrders(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Status Tujuan
              </label>
              <select
                value={forceMoveTarget}
                onChange={(e) => setForceMoveTarget(e.target.value as ForceMoveTargetStatus)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="new">Siap Diproses</option>
                <option value="pending">Pending</option>
                <option value="ready_pickup">Menunggu Pickup/Drop</option>
                <option value="hold">On Hold</option>
                <option value="handed_over">Selesai</option>
                <option value="cancelled">Batal</option>
              </select>
            </div>

            {forceMoveTarget === 'handed_over' &&
              forceMoveModalOrders.some((o) => !o.batch_id && o.daily_seq_no == null) && (
                <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/50 text-[11px] text-amber-800 dark:text-amber-200">
                  <b>Perhatian:</b>{' '}
                  {forceMoveModalOrders.filter((o) => !o.batch_id && o.daily_seq_no == null).length}{' '}
                  pesanan belum memiliki nomor urut / batch picking. Wajib isi catatan alasan bila memang sudah dikirim di luar prosedur gudang.
                </div>
              )}

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Catatan / Alasan{' '}
                {forceMoveTarget === 'handed_over' &&
                forceMoveModalOrders.some((o) => !o.batch_id && o.daily_seq_no == null)
                  ? '(wajib diisi)'
                  : '(opsional)'}
              </label>
              <input
                type="text"
                value={forceMoveReason}
                onChange={(e) => setForceMoveReason(e.target.value)}
                placeholder="Misal: Paket sudah diserahkan manual / kembalikan ke antrean"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setForceMoveModalOrders(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingForceMove}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {savingForceMove ? 'Memindahkan...' : 'Terapkan Pindah Status'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ImportProcessingOverlay
        state={
          importProgress ||
          (savingImport
            ? {
                title: `Menyimpan Pesanan ${meta.label}`,
                stage: 'Menyimpan hasil impor ke WMS...',
                fileName: pendingPreview?.fileName,
              }
            : null)
        }
      />
    </div>
  );
};
