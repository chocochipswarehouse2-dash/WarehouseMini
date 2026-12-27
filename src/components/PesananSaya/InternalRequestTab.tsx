import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Plus,
  Search,
  MoreHorizontal,
  Download,
  RefreshCw,
  FileSpreadsheet,
  LayoutGrid,
  Table2,
  Layers,
  Package,
  PackageCheck,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  Truck,
  Ban,
  FileText,
  Boxes,
  Loader2,
  X,
  FileEdit,
  Send,
  Trash2,
  MessageSquareWarning,
  UserPlus,
  Sparkles,
  Printer,
  Store,
  SlidersHorizontal,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../types';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';
import { ResponsiveSelect } from '../common/ResponsiveSelect';
import { PageInfoButton } from '../common/PageInfoButton';
import {
  INTERNAL_COURIER_GROUP_LABELS,
  INTERNAL_REQUEST_CATEGORIES,
  INTERNAL_REQUEST_STATUS_META,
  InternalCourierGroup,
  InternalPickingProgressResult,
  InternalPlannedCourierBlock,
  InternalPlannedShipmentWithSeq,
  InternalRequestCategory,
  InternalRequestHeader,
  InternalRequestShipment,
  InternalRequestStockInfo,
  InternalRequestWmsStatus,
  buildInternalPlannedCourierBlocks,
  bulkUpdateInternalShipmentStatus,
  classifyInternalCourierGroup,
  deleteDraftShipments,
  fetchInternalRequestLiveStockForAdmin,
  fetchInternalRequestPickingProgress,
  fetchInternalRequestsData,
  flagShipmentOutOfStockToMarketing,
  markInternalShipmentsLabelPrinted,
  submitDraftShipmentsToWarehouse,
  updateInternalShipmentResiAndCourier,
} from '../../services/internalRequestService';
import { canProcessInternalRequestWarehouse } from '../../services/permissions';
import { downloadInternalRequestExcelTemplate } from '../../utils/internalRequestExcel';
import {
  PickingObstacleResolutionsMap,
  partitionPickingObstaclesForBanner,
} from '../../services/pickingZoneAndAuditService';
import {
  fetchLockedPickingLocationsForSjs,
  type ReprintLocationMode,
} from '../../services/stockReservationService';
import {
  StorePullFilterMode,
  StorePullOrderInput,
} from '../../utils/storePullRequestUtils';
import {
  claimPrintSession,
  subscribePrintSessionClaim,
} from '../../utils/printSessionGuard';
import { InternalRequestCreateModal } from './InternalRequestCreateModal';
import {
  InternalRequestBulkApplyItemModal,
  InternalRequestDetailModal,
  InternalRequestReturnNoticeModal,
  InternalRequestSjDealposModal,
} from './InternalRequestModals';
import { InternalRequestOrderViews } from './InternalRequestOrderViews';
import { InternalRequestProcessBatchModal } from './InternalRequestProcessBatchModal';
import {
  InternalReprintDocType,
  InternalRequestReprintBatchModal,
} from './InternalRequestReprintBatchModal';
import {
  InternalChecklistA4PrintView,
  InternalLabelA6PrintArea,
  InternalPickingSjA4PrintView,
} from './InternalRequestPrintViews';
import { PickingObstaclesCompactBar } from './OnlineFulfilment/PickingObstaclesCompactBar';
import {
  NormalizedShortPickAlert,
  OnlinePickingObstaclesModal,
} from './OnlineFulfilment/OnlinePickingObstaclesModal';
import { OnlineStorePullModal } from './OnlineFulfilment/OnlineStorePullModal';

interface InternalRequestTabProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  isTabActive?: boolean;
}

type StatusFilter =
  | 'draft'
  | 'all'
  | 'siap_diproses'
  | 'sedang_diproses'
  | 'menunggu_pickup'
  | 'dalam_pengiriman'
  | 'selesai'
  | 'return_flagged'
  | 'cancelled';

type ResiFilter = 'ALL' | 'WITH_RESI' | 'NO_RESI';
type SortOption = 'newest' | 'oldest' | 'seq_asc' | 'target_asc' | 'courier_asc';

type PrintPayload =
  | {
      type: 'checklist';
      plannedShipments: InternalPlannedShipmentWithSeq[];
      seqDate: string;
      stockMap: Map<string, InternalRequestStockInfo>;
    }
  | {
      type: 'picking_sj';
      blocks: InternalPlannedCourierBlock[];
      invoiceMap: Map<string, string>;
      qrMap: Record<string, string>;
      stockMap: Map<string, InternalRequestStockInfo>;
    }
  | {
      type: 'label_a6';
      shipments: InternalRequestShipment[];
      qrMap: Record<string, string>;
    }
  | null;

const EMPTY_PICKING_PROGRESS: InternalPickingProgressResult = {
  itemStatusMap: new Map(),
  orderStatusMap: new Map(),
  batchMetaMap: new Map(),
  blokFBatchMetaMap: new Map(),
  shortPickAlerts: [],
  overPickAlerts: [],
  wrongSkuAlerts: [],
  obstacleResolutions: {},
};

export const InternalRequestTab: React.FC<InternalRequestTabProps> = React.memo(({
  session,
  productCatalog,
  onShowToast,
  isTabActive = true,
}) => {
  // Anti-TDZ: inisialisasi map kategori di dalam useMemo (bukan module top-level)
  const categoryMap = useMemo(
    () => new Map(INTERNAL_REQUEST_CATEGORIES.map((c) => [c.value, c])),
    []
  );
  const isAdmin = canProcessInternalRequestWarehouse(session);
  const actorName = session?.name || session?.username || 'Admin';
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const [requests, setRequests] = useState<InternalRequestHeader[]>([]);
  const [shipments, setShipments] = useState<InternalRequestShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const hasLoadedRef = useRef(false);

  // Refs untuk mencegah array mentah masuk ke dependency useEffect fetch Supabase (Egress Guardrail §2)
  const shipmentsRef = useRef<InternalRequestShipment[]>([]);
  shipmentsRef.current = shipments;
  const catalogRef = useRef<ProductItem[]>(productCatalog);
  catalogRef.current = productCatalog;
  const lastFetchedStockSigRef = useRef('');
  const lastFetchedPickSigRef = useRef('');

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InternalRequestCategory>('all');
  const [courierFilter, setCourierFilter] = useState<'ALL' | InternalCourierGroup>('ALL');
  const [resiFilter, setResiFilter] = useState<ResiFilter>('ALL');
  const [storePullFilter, setStorePullFilter] = useState<StorePullFilterMode>('ALL');
  const [sortOption, setSortOption] = useState<SortOption>('newest');
  const [groupMode, setGroupMode] = useState<'shipment' | 'campaign'>('shipment');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'card' : 'table'
  );
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Admin-only live stock & picking progress (NEVER populated for Marketing)
  const [stockMap, setStockMap] = useState<Map<string, InternalRequestStockInfo>>(new Map());
  const [checkingStock, setCheckingStock] = useState(false);
  const [pickingProgress, setPickingProgress] = useState<InternalPickingProgressResult>(
    EMPTY_PICKING_PROGRESS
  );
  const [obstacleResolutions, setObstacleResolutions] = useState<PickingObstacleResolutionsMap>({});
  const [busyAction, setBusyAction] = useState(false);

  // Modals & print payload
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [appendTargetHeader, setAppendTargetHeader] = useState<InternalRequestHeader | null>(null);
  const [detailShipment, setDetailShipment] = useState<InternalRequestShipment | null>(null);
  const [returnShipment, setReturnShipment] = useState<InternalRequestShipment | null>(null);
  const [showSjModal, setShowSjModal] = useState(false);
  const [sjTargetOverride, setSjTargetOverride] = useState<InternalRequestShipment[] | null>(null);
  const [showBulkApplyModal, setShowBulkApplyModal] = useState(false);
  const [batchModalTargets, setBatchModalTargets] = useState<InternalRequestShipment[] | null>(null);
  const [reprintMode, setReprintMode] = useState<InternalReprintDocType | null>(null);
  const [showObstaclesModal, setShowObstaclesModal] = useState(false);
  const [showStorePullModal, setShowStorePullModal] = useState(false);
  const [printPayload, setPrintPayload] = useState<PrintPayload>(null);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      try {
        const ds = await fetchInternalRequestsData(forceRefresh);
        setRequests(ds.requests);
        setShipments(ds.shipments);
        setTableMissing(ds.tableMissing);
        if (forceRefresh) {
          lastFetchedStockSigRef.current = '';
          lastFetchedPickSigRef.current = '';
        }
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal memuat data Internal Request.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [onShowToast]
  );

  useEffect(() => {
    if (!isTabActive) return;
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;
      void loadData(false);
    }
  }, [isTabActive, loadData]);

  useEffect(() => {
    const onUpdated = () => {
      void loadData(false);
    };
    window.addEventListener('wms_internal_requests_updated', onUpdated);
    return () => window.removeEventListener('wms_internal_requests_updated', onUpdated);
  }, [loadData]);

  // Isolasi sesi cetak agar tab keep-alive lain tidak membajak @page A6 vs A4
  useEffect(() => {
    return subscribePrintSessionClaim('internal_request', () => {
      setPrintPayload(null);
    });
  }, []);

  // Support deep-link Order ID (IRQ-... / REQ-...) dari Live Chat
  useEffect(() => {
    const applyTarget = (detail: any) => {
      if (!detail || detail.tab !== 'internal_request' || !detail.orderId) return;
      const cleanId = String(detail.orderId).replace(/^#/, '').trim();
      if (!cleanId) return;
      setStatusFilter('all');
      setCategoryFilter('all');
      setCourierFilter('ALL');
      setResiFilter('ALL');
      setStorePullFilter('ALL');
      setSearchQuery(cleanId);
      if (typeof window !== 'undefined') {
        delete (window as any).__wms_pending_pesanan_target;
      }
    };
    if (typeof window !== 'undefined' && (window as any).__wms_pending_pesanan_target) {
      applyTarget((window as any).__wms_pending_pesanan_target);
    }
    const handler = (e: Event) => applyTarget((e as CustomEvent)?.detail);
    window.addEventListener('wms_open_pesanan_target', handler);
    return () => window.removeEventListener('wms_open_pesanan_target', handler);
  }, []);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [statusFilter]);

  const isDraftTab = statusFilter === 'draft';
  const showCheckboxes = isDraftTab || isAdmin;

  // Signature aktif untuk auto-load stok & picking (0 byte egress untuk Marketing & arsip/draft!)
  const activeStockSkuSig = useMemo(() => {
    if (!isAdmin) return '';
    const skuSet = new Set<string>();
    for (const s of shipments) {
      if (!['submitted', 'ready', 'processing', 'on_hold'].includes(s.wms_status)) continue;
      for (const it of s.items || []) {
        if (
          it.item_type === 'catalog' &&
          it.sku &&
          it.sku !== 'NON-CATALOG' &&
          it.item_status !== 'cancelled' &&
          it.item_status !== 'sold_out'
        ) {
          skuSet.add(it.sku.trim().toUpperCase());
        }
      }
    }
    return Array.from(skuSet).sort().join('|');
  }, [shipments, isAdmin]);

  const activePickingBatchSig = useMemo(() => {
    if (!isAdmin) return '';
    const bSet = new Set<string>();
    for (const s of shipments) {
      if (['draft', 'cancelled', 'delivered', 'shipped', 'ready_pickup'].includes(s.wms_status)) continue;
      if (s.print_flags?.is_packed) continue;
      if (s.batch_id) bSet.add(`${s.batch_id}:${s.wms_status}`);
    }
    return Array.from(bSet).sort().join('|');
  }, [shipments, isAdmin]);

  const refreshAdminLiveStock = useCallback(
    async (targets?: InternalRequestShipment[], silent = false) => {
      if (!isAdmin) return;
      const scope = targets && targets.length > 0 ? targets : shipmentsRef.current;
      if (scope.length === 0) return;
      setCheckingStock(true);
      try {
        const nextMap = await fetchInternalRequestLiveStockForAdmin(
          scope,
          catalogRef.current,
          session
        );
        setStockMap(nextMap);
        if (!silent) {
          onShowToast(`Stok live diperiksa untuk ${nextMap.size} SKU jualan aktif.`, 'success');
        }
      } catch (err: any) {
        if (!silent) onShowToast(err?.message || 'Gagal memeriksa stok live.', 'error');
      } finally {
        setCheckingStock(false);
      }
    },
    [isAdmin, session, onShowToast]
  );

  const refreshAdminPickingProgress = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetchInternalRequestPickingProgress(shipmentsRef.current, session);
      setPickingProgress(res);
      setObstacleResolutions(res.obstacleResolutions || {});
    } catch {}
  }, [isAdmin, session]);

  useEffect(() => {
    if (!isTabActive || !isAdmin || isDraftTab || !activeStockSkuSig) return;
    if (lastFetchedStockSigRef.current === activeStockSkuSig) return;
    lastFetchedStockSigRef.current = activeStockSkuSig;
    void refreshAdminLiveStock(undefined, true);
  }, [isTabActive, isAdmin, isDraftTab, activeStockSkuSig, refreshAdminLiveStock]);

  useEffect(() => {
    if (!isTabActive || !isAdmin || isDraftTab || !activePickingBatchSig) return;
    if (lastFetchedPickSigRef.current === activePickingBatchSig) return;
    lastFetchedPickSigRef.current = activePickingBatchSig;
    void refreshAdminPickingProgress();
  }, [isTabActive, isAdmin, isDraftTab, activePickingBatchSig, refreshAdminPickingProgress]);

  const requestByIdMap = useMemo(
    () => new Map(requests.map((r) => [r.id, r])),
    [requests]
  );

  // Hitungan badge — `all` HANYA menghitung yang sudah dikirim ke Warehouse (bukan Draft!)
  const counts = useMemo(() => {
    let draft = 0;
    let allActive = 0;
    let siap_diproses = 0;
    let sedang_diproses = 0;
    let menunggu_pickup = 0;
    let dalam_pengiriman = 0;
    let selesai = 0;
    let return_flagged = 0;
    let cancelled = 0;
    let pending_changes = 0;
    let pending_returns = 0;
    let on_hold_count = 0;
    for (const s of shipments) {
      if (s.wms_status === 'draft') {
        draft += 1;
        continue;
      }
      allActive += 1;
      if (s.wms_status === 'submitted' || s.wms_status === 'ready') siap_diproses += 1;
      else if (s.wms_status === 'processing' || s.wms_status === 'on_hold') {
        sedang_diproses += 1;
        if (s.wms_status === 'on_hold') on_hold_count += 1;
      } else if (s.wms_status === 'ready_pickup') menunggu_pickup += 1;
      else if (s.wms_status === 'shipped') dalam_pengiriman += 1;
      else if (s.wms_status === 'delivered') selesai += 1;
      else if (s.wms_status === 'cancelled') cancelled += 1;

      if (s.return_notice?.flagged && s.return_notice.status !== 'cancelled') {
        return_flagged += 1;
        if (s.return_notice.status === 'pending_receive') pending_returns += 1;
      }
      if (s.pending_change_request?.status === 'pending') pending_changes += 1;
    }
    return {
      draft,
      all: allActive,
      siap_diproses,
      sedang_diproses,
      menunggu_pickup,
      dalam_pengiriman,
      selesai,
      return_flagged,
      cancelled,
      pending_changes,
      pending_returns,
      on_hold_count,
    };
  }, [shipments]);

  const getStorePullStatusForShipment = useCallback(
    (s: InternalRequestShipment) => {
      let hasZeroWh = false;
      let needsStorePull = false;
      let isOutOfStockAll = false;
      for (const it of s.items || []) {
        if (it.item_type !== 'catalog' || it.item_status === 'cancelled' || it.item_status === 'sold_out') continue;
        const info = stockMap.get(String(it.sku || '').trim().toUpperCase());
        if (!info) continue;
        if (info.warehouseTotalQty < it.qty) {
          hasZeroWh = true;
          if (info.storeStocks.length > 0) needsStorePull = true;
          else isOutOfStockAll = true;
        }
      }
      return { hasZeroWh, needsStorePull, isOutOfStockAll };
    },
    [stockMap]
  );

  const filteredShipments = useMemo(() => {
    const tokens = deferredSearch
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = shipments.filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (courierFilter !== 'ALL' && classifyInternalCourierGroup(s) !== courierFilter) return false;
      if (resiFilter === 'WITH_RESI' && !s.tracking_no) return false;
      if (resiFilter === 'NO_RESI' && Boolean(s.tracking_no)) return false;

      if (statusFilter === 'draft') {
        if (s.wms_status !== 'draft') return false;
      } else {
        if (s.wms_status === 'draft') return false;
        if (statusFilter === 'siap_diproses' && s.wms_status !== 'ready' && s.wms_status !== 'submitted') return false;
        if (statusFilter === 'sedang_diproses' && s.wms_status !== 'processing' && s.wms_status !== 'on_hold') return false;
        if (statusFilter === 'menunggu_pickup' && s.wms_status !== 'ready_pickup') return false;
        if (statusFilter === 'dalam_pengiriman' && s.wms_status !== 'shipped') return false;
        if (statusFilter === 'selesai' && s.wms_status !== 'delivered') return false;
        if (statusFilter === 'return_flagged' && !(s.return_notice?.flagged && s.return_notice.status !== 'cancelled')) return false;
        if (statusFilter === 'cancelled' && s.wms_status !== 'cancelled') return false;
      }

      if (isAdmin && !isDraftTab && storePullFilter !== 'ALL') {
        const sp = getStorePullStatusForShipment(s);
        if (storePullFilter === 'ZERO_WH_ANY' && !sp.hasZeroWh) return false;
        if (storePullFilter === 'NEEDS_STORE_PULL' && !sp.needsStorePull) return false;
        if (storePullFilter === 'OUT_OF_STOCK_ALL' && !sp.isOutOfStockAll) return false;
      }

      if (tokens.length > 0) {
        const hdr = requestByIdMap.get(s.request_id);
        const hay = [
          s.shipment_no,
          s.request_no,
          s.batch_id || '',
          hdr?.title || '',
          s.recipient_name,
          s.social_handle,
          s.recipient_phone,
          s.recipient_city,
          s.courier_name,
          s.tracking_no,
          s.package_notes || '',
          ...(s.items || []).flatMap((it) => [it.sku, it.nama_produk, it.no_sj_dealpos || '']),
        ]
          .join(' ')
          .toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortOption === 'oldest') return (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0);
      if (sortOption === 'seq_asc') {
        return (a.daily_seq_no ?? 999999) - (b.daily_seq_no ?? 999999);
      }
      if (sortOption === 'target_asc') {
        const ta = requestByIdMap.get(a.request_id)?.target_ship_date || '9999-12-31';
        const tb = requestByIdMap.get(b.request_id)?.target_ship_date || '9999-12-31';
        return ta.localeCompare(tb);
      }
      if (sortOption === 'courier_asc') {
        return classifyInternalCourierGroup(a).localeCompare(classifyInternalCourierGroup(b));
      }
      return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
    });
    return list;
  }, [
    shipments,
    statusFilter,
    categoryFilter,
    courierFilter,
    resiFilter,
    storePullFilter,
    sortOption,
    deferredSearch,
    requestByIdMap,
    isAdmin,
    isDraftTab,
    getStorePullStatusForShipment,
  ]);

  const campaignGroups = useMemo(() => {
    const map = new Map<string, { header?: InternalRequestHeader; shipments: InternalRequestShipment[] }>();
    for (const s of filteredShipments) {
      const existing = map.get(s.request_id);
      if (existing) existing.shipments.push(s);
      else map.set(s.request_id, { header: requestByIdMap.get(s.request_id), shipments: [s] });
    }
    return Array.from(map.entries()).map(([id, v]) => ({ id, ...v }));
  }, [filteredShipments, requestByIdMap]);

  const selectedShipments = useMemo(
    () => shipments.filter((s) => selectedIds.has(s.id)),
    [shipments, selectedIds]
  );

  const selectedReadyDrafts = useMemo(
    () => selectedShipments.filter((s) => s.wms_status === 'draft' && (s.items?.length || 0) > 0),
    [selectedShipments]
  );

  // Adapter untuk OnlinePickingObstaclesModal & PickingObstaclesCompactBar (Admin only)
  const normalizedShortAlerts = useMemo<NormalizedShortPickAlert[]>(() => {
    if (!isAdmin) return [];
    return pickingProgress.shortPickAlerts.map((al) => ({
      sku: al.item.sku,
      nama_produk: al.item.nama_produk,
      size: al.item.size,
      shortQty: al.shortQty,
      batchNoSj: al.batchNoSj,
      invoicePicking: al.invoicePicking,
      initialLokasi: al.item.lokasi,
      orderNo: al.shipment.shipment_no,
      orderSeqNo: al.shipment.daily_seq_no ?? undefined,
      recipientName: al.shipment.recipient_name,
      orderId: al.shipment.id,
    }));
  }, [isAdmin, pickingProgress.shortPickAlerts]);

  const obstaclePartition = useMemo(
    () =>
      partitionPickingObstaclesForBanner(
        pickingProgress.shortPickAlerts,
        pickingProgress.overPickAlerts,
        pickingProgress.wrongSkuAlerts,
        obstacleResolutions
      ),
    [pickingProgress.shortPickAlerts, pickingProgress.overPickAlerts, pickingProgress.wrongSkuAlerts, obstacleResolutions]
  );

  // Adapter untuk OnlineStorePullModal
  const storePullOrders = useMemo<StorePullOrderInput[]>(() => {
    if (!isAdmin || !showStorePullModal) return [];
    const scope = selectedShipments.length > 0 ? selectedShipments : filteredShipments;
    return scope
      .filter((s) => s.wms_status !== 'draft' && s.wms_status !== 'cancelled')
      .map((s) => ({
        id: s.id,
        orderNo: s.shipment_no,
        dailySeqNo: s.daily_seq_no ?? null,
        courierName: s.courier_name,
        recipientName: s.recipient_name,
        courierGroup: classifyInternalCourierGroup(s),
        shipByDeadline: requestByIdMap.get(s.request_id)?.target_ship_date || '',
        items: (s.items || [])
          .filter((it) => it.item_type === 'catalog' && it.item_status !== 'cancelled' && it.item_status !== 'sold_out')
          .map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty: Math.max(1, Number(it.qty) || 1),
          })),
      }));
  }, [isAdmin, showStorePullModal, selectedShipments, filteredShipments, requestByIdMap]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    if (selectedIds.size > 0 && filteredShipments.every((s) => selectedIds.has(s.id))) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredShipments.map((s) => s.id)));
    }
  };

  // Trigger Print Helpers
  const triggerPrintWithDelay = () => {
    setTimeout(() => {
      try {
        window.print();
      } catch (err) {
        console.error('Print error:', err);
      }
    }, 350);
  };

  const handlePrintChecklist = useCallback(
    (
      plannedShipments: InternalPlannedShipmentWithSeq[],
      seqDate: string,
      stockMapOverride?: Map<string, InternalRequestStockInfo>
    ) => {
      claimPrintSession('internal_request');
      setPrintPayload({
        type: 'checklist',
        plannedShipments,
        seqDate,
        stockMap: stockMapOverride || stockMap,
      });
      triggerPrintWithDelay();
    },
    [stockMap]
  );

  const handlePrintPickingSj = useCallback(
    async (
      blocks: InternalPlannedCourierBlock[],
      invoiceMap?: Map<string, string>,
      stockMapOverride?: Map<string, InternalRequestStockInfo>
    ) => {
      claimPrintSession('internal_request');
      const qrMap: Record<string, string> = {};
      for (const b of blocks) {
        const inv = invoiceMap?.get(b.batchNoSj) || b.existingInvoicePicking || '';
        const text = inv ? `#OUT ${inv}` : b.batchNoSj;
        try {
          const url = await QRCode.toDataURL(text, { width: 160, margin: 1 });
          qrMap[b.batchNoSj] = url;
          if (inv) qrMap[inv] = url;
        } catch {}
      }
      setPrintPayload({
        type: 'picking_sj',
        blocks,
        invoiceMap: invoiceMap || new Map(),
        qrMap,
        stockMap: stockMapOverride || stockMap,
      });
      triggerPrintWithDelay();
    },
    [stockMap]
  );

  const handlePrintLabelA6 = useCallback(
    async (targets: InternalRequestShipment[]) => {
      if (!isAdmin || targets.length === 0) return;
      claimPrintSession('internal_request');
      const qrMap: Record<string, string> = {};
      for (const s of targets) {
        try {
          const url = await QRCode.toDataURL(s.shipment_no, { width: 180, margin: 1 });
          qrMap[s.id] = url;
          qrMap[s.shipment_no] = url;
        } catch {}
      }
      setPrintPayload({ type: 'label_a6', shipments: targets, qrMap });
      triggerPrintWithDelay();
      await markInternalShipmentsLabelPrinted(targets.map((s) => s.id), session).catch(() => {});
      void loadData(false);
    },
    [isAdmin, session, loadData]
  );

  const handleConfirmReprint = useCallback(
    async (
      targets: InternalRequestShipment[],
      mode: InternalReprintDocType,
      locationMode?: ReprintLocationMode
    ) => {
      setReprintMode(null);
      if (targets.length === 0) return;
      const plan = buildInternalPlannedCourierBlocks(
        targets,
        shipmentsRef.current,
        targets[0]?.daily_seq_date || new Date().toISOString().slice(0, 10),
        catalogRef.current
      );
      let effectiveStockMap = new Map(stockMap);
      if (locationMode === 'locked') {
        const sjs = Array.from(new Set(plan.blocks.map((b) => b.batchNoSj)));
        const lockedMap = await fetchLockedPickingLocationsForSjs(sjs).catch(() => new Map());
        lockedMap.forEach((summary) => {
          summary.bySku.forEach((locRows, sku) => {
            const first = locRows[0];
            const existing = effectiveStockMap.get(sku);
            if (first) {
              effectiveStockMap.set(sku, {
                sku,
                warehouseTotalQty: existing?.warehouseTotalQty ?? first.qty_req ?? 0,
                primaryLokasi: first.lokasi,
                primaryArea: existing?.primaryArea || '',
                locations: existing?.locations || [],
                storeStocks: existing?.storeStocks || [],
              });
            }
          });
        });
      } else {
        effectiveStockMap = await fetchInternalRequestLiveStockForAdmin(
          targets,
          catalogRef.current,
          session
        );
      }

      if (mode === 'checklist') {
        handlePrintChecklist(plan.plannedShipments, targets[0]?.daily_seq_date || '', effectiveStockMap);
      } else {
        const invMap = new Map<string, string>();
        for (const b of plan.blocks) {
          if (b.existingInvoicePicking) invMap.set(b.batchNoSj, b.existingInvoicePicking);
        }
        await handlePrintPickingSj(plan.blocks.filter((b) => b.pickingItems.length > 0), invMap, effectiveStockMap);
      }
    },
    [stockMap, session, handlePrintChecklist, handlePrintPickingSj]
  );

  // Actions
  const handleBulkStatus = async (status: InternalRequestWmsStatus, label: string) => {
    if (!isAdmin || selectedIds.size === 0) return;
    setBusyAction(true);
    try {
      await bulkUpdateInternalShipmentStatus(Array.from(selectedIds), status, session);
      onShowToast(`${selectedIds.size} paket dipindahkan ke ${label}.`, 'success');
      setSelectedIds(new Set());
      await loadData(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengubah status.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleMarkSingleStatus = async (
    s: InternalRequestShipment,
    status: InternalRequestWmsStatus,
    label: string
  ) => {
    if (!isAdmin) return;
    setBusyAction(true);
    try {
      await bulkUpdateInternalShipmentStatus([s.id], status, session);
      onShowToast(`${s.shipment_no} dipindahkan ke ${label}.`, 'success');
      await loadData(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengubah status.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveInlineResi = async (s: InternalRequestShipment, resi: string): Promise<boolean> => {
    if (!isAdmin) return false;
    try {
      await updateInternalShipmentResiAndCourier(
        s.id,
        {
          tracking_no: resi,
          markShipped: Boolean(resi) && ['ready', 'submitted', 'processing', 'ready_pickup'].includes(s.wms_status),
        },
        session
      );
      onShowToast(
        resi ? `Resi ${s.shipment_no} disimpan: ${resi}` : `Resi ${s.shipment_no} dikosongkan.`,
        'success'
      );
      await loadData(false);
      return true;
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan resi.', 'error');
      return false;
    }
  };

  const handleSubmitDraftIds = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBusyAction(true);
    try {
      const sent = await submitDraftShipmentsToWarehouse(ids, session);
      setSelectedIds(new Set());
      onShowToast(`${sent} paket dikirim ke Siap Diproses Warehouse.`, 'success');
      await loadData(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim Draft ke Warehouse.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteDraftIds = async (ids: string[]) => {
    if (ids.length === 0) return;
    if (!window.confirm(`Hapus permanen ${ids.length} data Draft terpilih?`)) return;
    setBusyAction(true);
    try {
      const delCount = await deleteDraftShipments(ids, session);
      setSelectedIds(new Set());
      onShowToast(`${delCount} Draft berhasil dihapus.`, 'success');
      await loadData(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menghapus Draft.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'No Paket',
      'No Urut',
      'Batch',
      'No Permintaan',
      'Judul',
      'Kategori',
      'Target Kirim',
      'Penerima',
      'Sosmed',
      'No HP',
      'Alamat',
      'Pengirim',
      'Catatan Paket',
      'Kurir',
      'Resi',
      'Status',
      'Items',
      'No SJ DealPOS',
    ];
    const rows = filteredShipments.map((s) => {
      const hdr = requestByIdMap.get(s.request_id);
      const itemsStr = (s.items || [])
        .map((it) => `${it.qty}x ${it.item_type === 'catalog' ? it.sku : it.nama_produk}`)
        .join('; ');
      const sjs = Array.from(
        new Set((s.items || []).map((it) => it.no_sj_dealpos).filter(Boolean))
      ).join(', ');
      return [
        s.shipment_no,
        s.daily_seq_no ?? '',
        s.batch_id || '',
        s.request_no,
        hdr?.title || '',
        categoryMap.get(s.category)?.label || s.category,
        hdr?.target_ship_date || '',
        s.recipient_name,
        s.social_handle,
        s.recipient_phone,
        s.recipient_address,
        s.sender_name || '',
        s.package_notes || '',
        s.courier_name,
        s.tracking_no,
        INTERNAL_REQUEST_STATUS_META[s.wms_status]?.label || s.wms_status,
        itemsStr,
        sjs,
      ]
        .map((v) => `"${String(v || '').replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Internal_Request_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Rekap CSV berhasil diunduh.', 'success');
  };

  const sjModalShipments = sjTargetOverride || selectedShipments;

  return (
    <div className="space-y-3">
      {/* Header Anti-Slop + PageInfoButton */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 print:hidden">
        <div className="min-w-[200px] flex-1 flex items-center gap-2">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
            Internal Request
          </h2>
          <PageInfoButton title="Panduan Internal Request">
            {isAdmin
              ? 'Kelola permintaan Endorsement, Affiliate, KOL, Hamper & Event dengan alur gudang standar: Proses Batch Picking (QR #OUT), Ceklis A4, Label A6 (QR IRQ-...), Scan Packing/Serah Kurir Universal, input SJ DealPOS, & bantu tarik stok Store.'
              : 'Siapkan penerima di tab Draft, lengkapi produk jualan/non-jualan, lalu kirim ke Warehouse. Setelah diproses gudang, perubahan dilakukan lewat tombol Ajukan Perubahan/Batal.'}
          </PageInfoButton>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            ref={moreBtnRef}
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
            <span>Lainnya</span>
          </button>

          <ResponsiveMenuPopover
            isOpen={moreOpen}
            onClose={() => setMoreOpen(false)}
            triggerRef={moreBtnRef}
            title="Aksi Internal Request"
          >
            <div className="p-1.5 space-y-1">
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setReprintMode('checklist');
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-slate-600" />
                    Cetak Ulang Ceklis Admin A4
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setReprintMode('picking_sj');
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-indigo-600" />
                    Cetak Ulang SJ Picking A4
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setShowStorePullModal(true);
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Store className="w-4 h-4 text-amber-600" />
                    Permintaan Tarik Stok Store
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      void refreshAdminLiveStock(undefined, false);
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Boxes className="w-4 h-4 text-amber-600" />
                    Cek Ulang Stok Live
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  downloadInternalRequestExcelTemplate();
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                Unduh Template Excel Penerima
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void loadData(true);
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-slate-500" />
                Muat Ulang Data
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  handleExportCsv();
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 text-indigo-600" />
                Export Rekap CSV
              </button>
            </div>
          </ResponsiveMenuPopover>

          <button
            type="button"
            onClick={() => {
              setAppendTargetHeader(null);
              setShowCreateModal(true);
            }}
            className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Permintaan</span>
          </button>
        </div>
      </div>

      {/* Warning DDL Supabase B */}
      {tableMissing && isAdmin && (
        <div className="px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 print:hidden">
          Tabel Supabase B belum aktif — data sementara tersimpan aman di cadangan. Jalankan{' '}
          <code className="font-mono font-bold">tools/sql/internal_request_supabase_b.sql</code> di SQL Editor Supabase B.
        </div>
      )}

      {/* Banner Hambatan Picking (ADMIN ONLY) */}
      {isAdmin && !isDraftTab && (
        <div className="print:hidden">
          <PickingObstaclesCompactBar
            title="Hambatan Picking Internal Request"
            activeShortCount={obstaclePartition.activeShortAlerts.length}
            activeOverCount={obstaclePartition.activeOverAlerts.length}
            activeWrongCount={obstaclePartition.activeWrongAlerts.length}
            resolvedCount={obstaclePartition.resolvedCount}
            onOpenModal={() => setShowObstaclesModal(true)}
          />
        </div>
      )}

      {/* Strip Notifikasi 2-Arah */}
      {(counts.on_hold_count > 0 || (isAdmin && (counts.pending_changes > 0 || counts.pending_returns > 0))) && (
        <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/25 text-xs print:hidden">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          {counts.on_hold_count > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('sedang_diproses')}
              className="font-semibold text-orange-800 dark:text-orange-200 underline inline-flex items-center gap-1 cursor-pointer"
            >
              <MessageSquareWarning className="w-3.5 h-3.5" />
              {counts.on_hold_count} paket perlu ganti produk/size
            </button>
          )}
          {isAdmin && counts.pending_changes > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('sedang_diproses')}
              className="font-semibold text-amber-800 dark:text-amber-200 underline cursor-pointer"
            >
              {counts.pending_changes} Pengajuan Perubahan Marketing
            </button>
          )}
          {isAdmin && counts.pending_returns > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('return_flagged')}
              className="font-semibold text-rose-700 dark:text-rose-300 underline cursor-pointer"
            >
              {counts.pending_returns} Notif Barang Akan Diretur
            </button>
          )}
        </div>
      )}

      {/* 9 Status Sub-Tabs Seragam Alur 5 Tahap Pesanan WMS */}
      <div className="print:hidden">
        <MobileExpandingTabs
          ariaLabel="Filter Status Internal Request"
          variant="pill"
          activeId={statusFilter}
          onChange={(id) => setStatusFilter(id as StatusFilter)}
          items={[
            { id: 'draft', label: 'Draft', shortLabel: 'Draft', icon: FileEdit, badge: counts.draft || null },
            { id: 'all', label: 'Semua', shortLabel: 'Semua', icon: Layers, badge: counts.all || null },
            { id: 'siap_diproses', label: 'Siap Diproses', shortLabel: 'Siap', icon: CheckCircle2, badge: counts.siap_diproses || null },
            { id: 'sedang_diproses', label: 'Sedang Diproses', shortLabel: 'Proses', icon: Package, badge: counts.sedang_diproses || null },
            { id: 'menunggu_pickup', label: 'Menunggu Pickup/Drop', shortLabel: 'Pickup', icon: PackageCheck, badge: counts.menunggu_pickup || null },
            { id: 'dalam_pengiriman', label: 'Dalam Pengiriman', shortLabel: 'Dikirim', icon: Truck, badge: counts.dalam_pengiriman || null },
            { id: 'selesai', label: 'Selesai', shortLabel: 'Selesai', icon: CheckCircle2, badge: counts.selesai || null },
            { id: 'return_flagged', label: 'Retur / Kembali', shortLabel: 'Retur', icon: RotateCcw, badge: counts.return_flagged || null },
            { id: 'cancelled', label: 'Batal', shortLabel: 'Batal', icon: Ban, badge: counts.cancelled || null },
          ]}
        />
      </div>

      {isDraftTab && (
        <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5 print:hidden">
          <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span>
            Data di tab <strong>Draft</strong> belum masuk antrean Warehouse. Centang penerima untuk <strong>Terapkan Produk</strong> massal, lalu klik <strong>Kirim ke Warehouse</strong>.
          </span>
        </div>
      )}

      {/* Toolbar Search + Filter Desktop Inline + Mobile Bottom Sheet */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari no. paket, batch, penerima, @sosmed, SKU, resi, SJ..."
            className="w-full h-9 pl-8 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Desktop Inline Filters */}
        <div className="hidden md:flex flex-wrap items-center gap-1.5">
          <ResponsiveSelect
            ariaLabel="Filter kategori"
            title="Filter Kategori"
            value={categoryFilter}
            defaultValue="all"
            onChange={(val) => setCategoryFilter(val as 'all' | InternalRequestCategory)}
            options={[
              { value: 'all', label: 'Semua Kategori' },
              ...INTERNAL_REQUEST_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
            ]}
            desktopWidth={210}
          />

          <ResponsiveSelect
            ariaLabel="Filter kurir"
            title="Filter Grup Kurir"
            value={courierFilter}
            defaultValue="ALL"
            onChange={(val) => setCourierFilter(val as 'ALL' | InternalCourierGroup)}
            options={[
              { value: 'ALL', label: 'Semua Kurir' },
              ...(Object.entries(INTERNAL_COURIER_GROUP_LABELS) as Array<[InternalCourierGroup, string]>).map(
                ([k, lbl]) => ({ value: k, label: lbl })
              ),
            ]}
            desktopWidth={210}
          />

          {!isDraftTab && (
            <ResponsiveSelect
              ariaLabel="Filter status resi"
              title="Status Resi"
              searchable={false}
              value={resiFilter}
              defaultValue="ALL"
              onChange={(val) => setResiFilter(val as ResiFilter)}
              options={[
                { value: 'ALL', label: 'Semua Resi' },
                { value: 'NO_RESI', label: 'Belum Ada Resi' },
                { value: 'WITH_RESI', label: 'Sudah Ada Resi' },
              ]}
              desktopWidth={190}
            />
          )}

          {isAdmin && !isDraftTab && (
            <ResponsiveSelect
              ariaLabel="Filter stok"
              title="Filter Stok"
              searchable={false}
              value={storePullFilter}
              defaultValue="ALL"
              onChange={(val) => setStorePullFilter(val as StorePullFilterMode)}
              options={[
                { value: 'ALL', label: 'Semua Stok' },
                { value: 'ZERO_WH_ANY', label: 'WH Kosong / Kurang' },
                { value: 'NEEDS_STORE_PULL', label: 'Bisa Tarik Store' },
                { value: 'OUT_OF_STOCK_ALL', label: 'Habis Total' },
              ]}
              desktopWidth={210}
            />
          )}

          <ResponsiveSelect
            ariaLabel="Urutkan permintaan"
            title="Urutkan"
            searchable={false}
            value={sortOption}
            defaultValue="newest"
            onChange={(val) => setSortOption(val as SortOption)}
            options={[
              { value: 'newest', label: 'Terbaru' },
              { value: 'oldest', label: 'Terlama' },
              { value: 'seq_asc', label: 'No. Urut (#)' },
              { value: 'target_asc', label: 'Target Kirim' },
              { value: 'courier_asc', label: 'Grup Kurir' },
            ]}
            desktopWidth={185}
          />
        </div>

        {/* Mobile Filter Trigger */}
        <button
          type="button"
          onClick={() => setMobileFilterOpen(true)}
          className="md:hidden h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Filter
        </button>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => setGroupMode('shipment')}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
              groupMode === 'shipment'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Per Penerima
          </button>
          <button
            type="button"
            onClick={() => setGroupMode('campaign')}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
              groupMode === 'campaign'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Per Kampanye
          </button>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
              viewMode === 'table'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-500'
            }`}
            title="Mode Tabel"
          >
            <Table2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('card')}
            className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
              viewMode === 'card'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-500'
            }`}
            title="Mode Kartu"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Draft Batch Toolbar */}
      {isDraftTab && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 print:hidden">
          <span className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
            {selectedIds.size} Draft dipilih ({selectedReadyDrafts.length} siap kirim)
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowBulkApplyModal(true)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Package className="w-3.5 h-3.5 text-indigo-600" />
              Terapkan Produk
            </button>
            <button
              type="button"
              disabled={busyAction || selectedReadyDrafts.length === 0}
              onClick={() => void handleSubmitDraftIds(selectedReadyDrafts.map((s) => s.id))}
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Kirim ke Warehouse ({selectedReadyDrafts.length})
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() =>
                void handleDeleteDraftIds(
                  selectedShipments.filter((s) => s.wms_status === 'draft').map((s) => s.id)
                )
              }
              className="h-8 px-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-600 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
          </div>
        </div>
      )}

      {/* Admin Batch Toolbar (Anti-Pelangi: 1 Primary Solid + Secondary Outline Netral) */}
      {isAdmin && !isDraftTab && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 print:hidden">
          <span className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
            {selectedIds.size} paket dipilih
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setBatchModalTargets(selectedShipments.filter((s) => s.wms_status !== 'cancelled'))
              }
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              Proses Batch (Picking)
            </button>
            <button
              type="button"
              onClick={() => void handlePrintLabelA6(selectedShipments)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              Cetak Label A6
            </button>
            <button
              type="button"
              onClick={() => {
                setSjTargetOverride(null);
                setShowSjModal(true);
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-slate-600" />
              Input SJ DealPOS
            </button>
            <button
              type="button"
              disabled={checkingStock}
              onClick={() => void refreshAdminLiveStock(selectedShipments, false)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {checkingStock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Boxes className="w-3.5 h-3.5 text-slate-600" />}
              Cek Stok
            </button>
            <button
              type="button"
              onClick={() => setShowStorePullModal(true)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Store className="w-3.5 h-3.5 text-slate-600" />
              Tarik Store
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleBulkStatus('delivered', 'Selesai')}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
            >
              Tandai Selesai
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="h-8 px-2 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="print:hidden">
        {loading && shipments.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center text-slate-500 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
            <p className="text-xs">Memuat data Internal Request...</p>
          </div>
        ) : groupMode === 'campaign' ? (
          campaignGroups.length === 0 ? (
            <div className="py-14 px-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center space-y-2">
              <Package className="w-10 h-10 text-slate-400 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                Belum ada kampanye pada filter ini
              </h3>
            </div>
          ) : (
            <div className="space-y-2.5">
              {campaignGroups.map(({ id, header, shipments: list }) => {
                const cat = categoryMap.get(header?.category || list[0]?.category || 'endorsement');
                return (
                  <div
                    key={id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">
                      <div className="min-w-[200px] flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                            {header?.request_no || list[0]?.request_no}
                          </span>
                          {cat && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cat.badgeClass}`}>
                              {cat.label}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {header?.title || 'Permintaan Pengiriman'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Pengaju: {header?.requester_name || '-'} · {list.length} penerima
                          {header?.target_ship_date ? ` · Target: ${header.target_ship_date}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {header && (
                          <button
                            type="button"
                            onClick={() => {
                              setAppendTargetHeader(header);
                              setShowCreateModal(true);
                            }}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-indigo-600" />
                            Tambah Penerima
                          </button>
                        )}
                        {isAdmin && !isDraftTab && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setBatchModalTargets(list.filter((x) => x.wms_status !== 'cancelled'))
                              }
                              className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Layers className="w-3.5 h-3.5" />
                              Proses Batch
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSjTargetOverride(list);
                                setShowSjModal(true);
                              }}
                              className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                            >
                              Input SJ Batch
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {list.map((s) => {
                        const st = INTERNAL_REQUEST_STATUS_META[s.wms_status] || INTERNAL_REQUEST_STATUS_META.ready;
                        return (
                          <div
                            key={s.id}
                            onClick={() => setDetailShipment(s)}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                {s.daily_seq_no && (
                                  <span className="px-1.5 py-0.2 rounded bg-indigo-600 text-white font-mono text-[10px] font-bold">
                                    #{s.daily_seq_no}
                                  </span>
                                )}
                                <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                                  {s.shipment_no}
                                </span>
                                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                  {s.recipient_name}
                                </span>
                                {s.social_handle && (
                                  <span className="text-[11px] text-slate-500">{s.social_handle}</span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500">
                                {s.courier_name} {s.tracking_no ? `· ${s.tracking_no}` : ''} ·{' '}
                                {s.items.reduce((a, b) => a + b.qty, 0)} pcs
                              </p>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.badgeClass}`}>
                              {s.wms_status === 'draft' && s.items.length === 0
                                ? 'Belum Pilih Produk'
                                : st.shortLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <InternalRequestOrderViews
            viewMode={viewMode}
            shipments={filteredShipments}
            requestByIdMap={requestByIdMap}
            isAdmin={isAdmin}
            isDraftTab={isDraftTab}
            showCheckboxes={showCheckboxes}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAllFiltered}
            productCatalog={productCatalog}
            stockMap={stockMap}
            pickingProgress={pickingProgress}
            onOpenDetail={(s) => setDetailShipment(s)}
            onProcessSingleBatch={(s) => setBatchModalTargets([s])}
            onPrintSingleLabel={(s) => void handlePrintLabelA6([s])}
            onOpenSjSingle={(s) => {
              setSjTargetOverride([s]);
              setShowSjModal(true);
            }}
            onOpenReturn={(s) => setReturnShipment(s)}
            onMarkStatus={(s, st, lbl) => void handleMarkSingleStatus(s, st, lbl)}
            onSubmitDraftSingle={(s) => void handleSubmitDraftIds([s.id])}
            onDeleteDraftSingle={(s) => void handleDeleteDraftIds([s.id])}
            onSaveInlineResi={handleSaveInlineResi}
            onShowToast={onShowToast}
          />
        )}
      </div>

      {/* Mobile Filter Bottom Sheet */}
      {mobileFilterOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex items-end bg-slate-950/50 backdrop-blur-xs print:hidden"
          onClick={() => setMobileFilterOpen(false)}
        >
          <div
            className="w-full bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-4 space-y-3 pb-[calc(1rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Filter &amp; Urutan</h3>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 text-xs">
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Kategori</span>
                <ResponsiveSelect
                  ariaLabel="Filter kategori"
                  title="Kategori"
                  value={categoryFilter}
                  defaultValue="all"
                  onChange={(val) => setCategoryFilter(val as 'all' | InternalRequestCategory)}
                  options={[
                    { value: 'all', label: 'Semua Kategori' },
                    ...INTERNAL_REQUEST_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
                  ]}
                  className="w-full h-10"
                />
              </div>
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Grup Kurir</span>
                <ResponsiveSelect
                  ariaLabel="Filter grup kurir"
                  title="Grup Kurir"
                  value={courierFilter}
                  defaultValue="ALL"
                  onChange={(val) => setCourierFilter(val as 'ALL' | InternalCourierGroup)}
                  options={[
                    { value: 'ALL', label: 'Semua Kurir' },
                    ...(Object.entries(INTERNAL_COURIER_GROUP_LABELS) as Array<[InternalCourierGroup, string]>).map(
                      ([k, lbl]) => ({ value: k, label: lbl })
                    ),
                  ]}
                  className="w-full h-10"
                />
              </div>
              {!isDraftTab && (
                <div className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Status Resi</span>
                  <ResponsiveSelect
                    ariaLabel="Filter status resi"
                    title="Status Resi"
                    searchable={false}
                    value={resiFilter}
                    defaultValue="ALL"
                    onChange={(val) => setResiFilter(val as ResiFilter)}
                    options={[
                      { value: 'ALL', label: 'Semua Resi' },
                      { value: 'NO_RESI', label: 'Belum Ada Resi' },
                      { value: 'WITH_RESI', label: 'Sudah Ada Resi' },
                    ]}
                    className="w-full h-10"
                  />
                </div>
              )}
              {isAdmin && !isDraftTab && (
                <div className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Filter Stok</span>
                  <ResponsiveSelect
                    ariaLabel="Filter stok"
                    title="Filter Stok"
                    searchable={false}
                    value={storePullFilter}
                    defaultValue="ALL"
                    onChange={(val) => setStorePullFilter(val as StorePullFilterMode)}
                    options={[
                      { value: 'ALL', label: 'Semua Stok' },
                      { value: 'ZERO_WH_ANY', label: 'WH Kosong / Kurang' },
                      { value: 'NEEDS_STORE_PULL', label: 'Bisa Tarik Store' },
                      { value: 'OUT_OF_STOCK_ALL', label: 'Habis Total' },
                    ]}
                    className="w-full h-10"
                  />
                </div>
              )}
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Urutkan</span>
                <ResponsiveSelect
                  ariaLabel="Urutkan permintaan"
                  title="Urutkan"
                  searchable={false}
                  value={sortOption}
                  defaultValue="newest"
                  onChange={(val) => setSortOption(val as SortOption)}
                  options={[
                    { value: 'newest', label: 'Terbaru' },
                    { value: 'oldest', label: 'Terlama' },
                    { value: 'seq_asc', label: 'No. Urut (#)' },
                    { value: 'target_asc', label: 'Target Kirim' },
                    { value: 'courier_asc', label: 'Grup Kurir' },
                  ]}
                  className="w-full h-10"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setCourierFilter('ALL');
                  setResiFilter('ALL');
                  setStorePullFilter('ALL');
                  setSortOption('newest');
                }}
                className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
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

      {/* Modals */}
      <InternalRequestCreateModal
        isOpen={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          setAppendTargetHeader(null);
        }}
        session={session}
        productCatalog={productCatalog}
        appendToRequest={appendTargetHeader}
        onCreated={(msg, savedAsDraft) => {
          onShowToast(msg, 'success');
          if (savedAsDraft) setStatusFilter('draft');
          else setStatusFilter('siap_diproses');
          void loadData(false);
        }}
        onShowToast={onShowToast}
      />

      <InternalRequestDetailModal
        isOpen={Boolean(detailShipment)}
        onClose={() => setDetailShipment(null)}
        shipment={detailShipment}
        session={session}
        productCatalog={productCatalog}
        stockMap={stockMap}
        onUpdated={(msg) => {
          onShowToast(msg, 'success');
          void loadData(false);
        }}
        onOpenReturnModal={(s) => setReturnShipment(s)}
        onShowToast={onShowToast}
      />

      <InternalRequestBulkApplyItemModal
        isOpen={showBulkApplyModal}
        onClose={() => setShowBulkApplyModal(false)}
        shipments={selectedShipments.filter((s) => s.wms_status === 'draft')}
        productCatalog={productCatalog}
        session={session}
        onApplied={(msg) => {
          onShowToast(msg, 'success');
          void loadData(false);
        }}
        onShowToast={onShowToast}
      />

      <InternalRequestSjDealposModal
        isOpen={showSjModal}
        onClose={() => {
          setShowSjModal(false);
          setSjTargetOverride(null);
        }}
        shipments={sjModalShipments}
        session={session}
        onUpdated={(msg) => {
          onShowToast(msg, 'success');
          setSelectedIds(new Set());
          setSjTargetOverride(null);
          void loadData(false);
        }}
        onShowToast={onShowToast}
      />

      <InternalRequestReturnNoticeModal
        isOpen={Boolean(returnShipment)}
        onClose={() => setReturnShipment(null)}
        shipment={returnShipment}
        session={session}
        onUpdated={(msg) => {
          onShowToast(msg, 'success');
          void loadData(false);
        }}
        onShowToast={onShowToast}
      />

      {batchModalTargets && batchModalTargets.length > 0 && (
        <InternalRequestProcessBatchModal
          selectedShipments={batchModalTargets}
          allShipments={shipments}
          requestMap={requestByIdMap}
          stockMap={stockMap}
          productCatalog={productCatalog}
          session={session}
          actor={actorName}
          onClose={() => setBatchModalTargets(null)}
          onPrintChecklist={handlePrintChecklist}
          onPrintPickingSj={(blocks, invMap, smOverride) => {
            void handlePrintPickingSj(blocks, invMap, smOverride);
          }}
          onStockMapUpdated={(nextSm) => setStockMap(nextSm)}
          onCommitted={() => {
            setSelectedIds(new Set());
            lastFetchedPickSigRef.current = '';
            void loadData(false);
            void refreshAdminPickingProgress();
          }}
          onShowToast={onShowToast}
        />
      )}

      {reprintMode && (
        <InternalRequestReprintBatchModal
          mode={reprintMode}
          shipments={shipments}
          onClose={() => setReprintMode(null)}
          onConfirmPrint={(targets, mode, locMode) => {
            void handleConfirmReprint(targets, mode, locMode);
          }}
        />
      )}

      {showObstaclesModal && isAdmin && (
        <OnlinePickingObstaclesModal
          marketplaceLabel="Internal Request"
          shortPickAlerts={normalizedShortAlerts}
          overPickAlerts={pickingProgress.overPickAlerts}
          wrongSkuAlerts={pickingProgress.wrongSkuAlerts}
          storePriority={[]}
          productCatalog={productCatalog}
          actorName={actorName}
          obstacleResolutions={obstacleResolutions}
          onResolutionsChange={(next) => setObstacleResolutions(next)}
          onClose={() => setShowObstaclesModal(false)}
          onMoveOrdersToPending={(orderNos, suggestedReason) => {
            const matched = shipments.filter((s) => orderNos.includes(s.shipment_no));
            if (matched.length === 0) return;
            void Promise.all(
              matched.map((s) =>
                flagShipmentOutOfStockToMarketing(s.id, suggestedReason, session).catch(() => null)
              )
            ).then(() => {
              onShowToast(
                `${matched.length} paket ditandai Perlu Konfirmasi ke Marketing.`,
                'info'
              );
              setShowObstaclesModal(false);
              void loadData(false);
            });
          }}
          onAfterPickingAction={() => {
            lastFetchedPickSigRef.current = '';
            void refreshAdminPickingProgress();
          }}
          onShowToast={onShowToast}
        />
      )}

      {showStorePullModal && isAdmin && (
        <OnlineStorePullModal
          isOpen={showStorePullModal}
          onClose={() => setShowStorePullModal(false)}
          channelLabel="Internal Request"
          orders={storePullOrders}
          selectedOrderIds={selectedIds.size > 0 ? selectedIds : undefined}
          stockMap={stockMap}
          productCatalog={productCatalog}
          onShowToast={(msg, type) => onShowToast(msg, type || 'info')}
        />
      )}

      {/* Print Views */}
      {printPayload?.type === 'checklist' && (
        <InternalChecklistA4PrintView
          plannedShipments={printPayload.plannedShipments}
          requestMap={requestByIdMap}
          seqDate={printPayload.seqDate}
          stockMap={printPayload.stockMap}
          productCatalog={productCatalog}
          onClose={() => setPrintPayload(null)}
        />
      )}
      {printPayload?.type === 'picking_sj' && (
        <InternalPickingSjA4PrintView
          blocks={printPayload.blocks}
          invoiceMap={printPayload.invoiceMap}
          qrMap={printPayload.qrMap}
          stockMap={printPayload.stockMap}
          onClose={() => setPrintPayload(null)}
        />
      )}
      {printPayload?.type === 'label_a6' && (
        <InternalLabelA6PrintArea
          shipments={printPayload.shipments}
          qrMap={printPayload.qrMap}
          productCatalog={productCatalog}
          onClose={() => setPrintPayload(null)}
        />
      )}
    </div>
  );
});
