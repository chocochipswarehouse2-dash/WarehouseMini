import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { NumberInput } from '../common/NumberInput';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';
import {
  Search,
  Filter,
  Plus,
  Edit2,
  Trash2,
  XCircle,
  Printer,
  RefreshCw,
  CheckCircle2,
  Truck,
  Package,
  Layers,
  ChevronDown,
  FileSpreadsheet,
  MapPin,
  Copy,
  ShoppingBag,
  X,
  MoreHorizontal,
  Table2,
  LayoutGrid,
  FileText,
  Send,
  SlidersHorizontal,
  Eye,
  RotateCcw,
  Upload,
  Store,
  Settings,
} from 'lucide-react';
import { UserSession, ProductItem, PickingListItem } from '../../types';
import {
  IGLiveOrder,
  IGLiveItem,
  IGLiveOrderStatus,
  IGLiveCourierGroup,
  IGLIVE_COURIER_GROUP_ORDER,
  IGLIVE_COURIER_GROUP_LABELS,
  IGLivePlannedCourierBlock,
  IGLivePlannedOrderWithSeq,
  SkuAvailabilityInfo,
  getStoredIgLiveOrders,
  saveStoredIgLiveOrders,
  DEFAULT_IG_LIVE_GAS_URL,
  DEFAULT_IG_LIVE_SHEET_NAME,
  fetchOrdersFromGas,
  lookupMasterProduct,
  postUpdateResiToGas,
  postBulkUpdateResiToGas,
  postUpdateStatusToGas,
  postUpdateCourierToGas,
  postEditOrderToGas,
  fetchIgLiveOrdersFromSupabase,
  syncIgLiveOrdersToSupabase,
  generateUUID,
  classifyIgLiveCourierGroup,
  getIgLiveDefaultSeqDate,
  getNextIgLiveSeqStart,
  sortIgLiveOrdersForProcessing,
  buildIgLivePlannedCourierBlocks,
  computeIgLivePickingProgress,
  fetchLiveWarehouseAndStoreAvailability,
  fetchPickingRowsForOnlineBatches,
  sortPickingItemsByLocationPriority,
} from '../../services/igLiveService';
import {
  DEFAULT_ONLINE_FULFILMENT_SETUP,
  fetchOnlineFulfilmentSetup,
  hydrateStockMapStoreStocks,
  resolveDisplayStoreStocksForItem,
  OnlineFulfilmentSetup,
  saveOnlineFulfilmentSetup,
} from '../../services/onlineFulfilmentService';
import { recordChannelStockSyncTimestamp } from '../../services/pickingZoneAndAuditService';
import { getFormalStoreBrandName } from '../../services/emailService';
import { canAccessPickingObstacles, isSuperadmin } from '../../services/permissions';
import { OnlineFulfilmentSetupModal } from './OnlineFulfilment/OnlineFulfilmentSetupModal';
import { OnlineStorePullModal } from './OnlineFulfilment/OnlineStorePullModal';
import {
  adaptIgLiveOrdersForStorePull,
  getOrderStorePullStatus,
  OrderStorePullStatus,
  StorePullFilterMode,
} from '../../utils/storePullRequestUtils';
import { BulkUpdateResiIgLiveModal } from './BulkUpdateResiIgLiveModal';
import { ImportPesananIgLiveModal } from './ImportPesananIgLiveModal';
import { IGLiveOrderViews, getIgLiveStatusMeta, isIgLiveFinishedOrCancelled } from './IGLiveOrderViews';
import { IgLiveProcessBatchModal } from './IgLiveProcessBatchModal';
import { IgLiveReprintBatchModal, IgLiveReprintDocType } from './IgLiveReprintBatchModal';
import { lookupProductBySku } from '../../utils/productLookup';
import { createPickingSuratJalanSupabase } from '../../services/supabase';
import {
  buildLockedAvailabilityMapFromPickingRows,
  fetchLockedPickingLocationsForSjs,
  type ReprintLocationMode,
} from '../../services/stockReservationService';
import { partialSearchMatch, rankProductPartialMatches } from '../../utils/sortUtils';
import QRCode from 'qrcode';

import {
  claimPrintSession,
  getCourierPrintColorStyle,
  subscribePrintSessionClaim,
} from '../../utils/printSessionGuard';

export type IGLiveWorkflowTab = 'baru' | 'diproses' | 'selesai' | 'batal' | 'semua';

type SortOption = 'seq_asc' | 'newest' | 'oldest' | 'courier' | 'qty_desc';

interface PrintPayload {
  mode: 'labelA6' | 'checklistA4' | 'pickingSjA4';
  orders: IGLiveOrder[];
  plannedOrders?: IGLivePlannedOrderWithSeq[];
  seqDate?: string;
  blocks?: IGLivePlannedCourierBlock[];
  invoiceMap?: Map<string, string>;
  stockMapOverride?: Map<string, SkuAvailabilityInfo>;
  stockMapByBatch?: Map<string, Map<string, SkuAvailabilityInfo>>;
  qrMap: Record<string, string>;
  timestamp: number;
}

interface IGLiveTabProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  isTabActive?: boolean;
}

const getInitialViewMode = (): 'table' | 'card' => {
  if (typeof window === 'undefined') return 'table';
  const saved = sessionStorage.getItem('iglive_view_mode');
  if (saved === 'table' || saved === 'card') return saved;
  return window.innerWidth < 768 ? 'card' : 'table';
};

export const IGLiveTab: React.FC<IGLiveTabProps> = ({
  session,
  productCatalog,
  onShowToast,
  isTabActive = true,
}) => {
  // Core Data
  const [orders, setOrders] = useState<IGLiveOrder[]>([]);
  const gasUrl = DEFAULT_IG_LIVE_GAS_URL;
  const sheetName = DEFAULT_IG_LIVE_SHEET_NAME;
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const userIsAdmin = isSuperadmin(session);
  const canViewStorePull = useMemo(
    () => canAccessPickingObstacles(session, 'marketplace'),
    [session]
  );
  const actorName = session?.name || session?.username || 'Admin IG Live';

  // View Mode & Stage Tab (5-Tab Marketplace/Manual Standard)
  const [viewMode, setViewMode] = useState<'table' | 'card'>(getInitialViewMode);
  const [stageTab, setStageTab] = useState<IGLiveWorkflowTab>('baru');

  useEffect(() => {
    try {
      sessionStorage.setItem('iglive_view_mode', viewMode);
    } catch {}
  }, [viewMode]);

  // Marketplace-Style Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterCourierGroup, setFilterCourierGroup] = useState<'ALL' | IGLiveCourierGroup>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [ekspedisiFilter, setEkspedisiFilter] = useState<string>('ALL');
  const [filterResi, setFilterResi] = useState<'all' | 'HAS_RESI' | 'NO_RESI'>('all');
  const [filterSeqDate, setFilterSeqDate] = useState<string>('ALL');
  const [filterBatchId, setFilterBatchId] = useState<string>('ALL');
  const [filterPrintStatus, setFilterPrintStatus] = useState<
    'all' | 'unprinted_label' | 'printed_label' | 'unprinted_picking' | 'printed_picking'
  >('all');
  const [sortBy, setSortBy] = useState<SortOption>('seq_asc');
  const [isFilterExpanded, setIsFilterExpanded] = useState<boolean>(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState<boolean>(false);
  const [isUtilsMenuOpen, setIsUtilsMenuOpen] = useState<boolean>(false);
  const [focusedFormItemIdx, setFocusedFormItemIdx] = useState<number | null>(null);
  const utilsBtnRef = useRef<HTMLButtonElement>(null);

  // Selection
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [copiedResiOrderId, setCopiedResiOrderId] = useState<string | null>(null);

  // Live Warehouse Stock & Picking Progress (Minimal Egress)
  const [rawStockMap, setStockMap] = useState<Map<string, SkuAvailabilityInfo>>(new Map());
  const [pickingRows, setPickingRows] = useState<PickingListItem[]>([]);
  const [isRefreshingLive, setIsRefreshingLive] = useState<boolean>(false);
  const hasFetchedInitialStockRef = useRef<boolean>(false);
  const lastFetchedSkuSigRef = useRef<string>('');
  const lastFetchedBatchSigRef = useRef<string>('');

  // Modals
  const [processBatchOrders, setProcessBatchOrders] = useState<IGLiveOrder[] | null>(null);
  const [reprintModalMode, setReprintModalMode] = useState<IgLiveReprintDocType | null>(null);
  const [detailOrder, setDetailOrder] = useState<IGLiveOrder | null>(null);
  const [actionSheetOrder, setActionSheetOrder] = useState<IGLiveOrder | null>(null);
  const [resiModalOrder, setResiModalOrder] = useState<IGLiveOrder | null>(null);
  const [resiModalValue, setResiModalValue] = useState<string>('');
  const [resiModalMarkDikirim, setResiModalMarkDikirim] = useState<boolean>(true);
  const [isSavingResi, setIsSavingResi] = useState<boolean>(false);

  const [isBulkUpdateResiModalOpen, setIsBulkUpdateResiModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState<boolean>(false);
  const [editingOrder, setEditingOrder] = useState<IGLiveOrder | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [orderToDelete, setOrderToDelete] = useState<IGLiveOrder | null>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState<boolean>(false);
  const [orderToCancel, setOrderToCancel] = useState<IGLiveOrder | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [storePullFilter, setStorePullFilter] = useState<StorePullFilterMode>('ALL');
  const [showStorePullModal, setShowStorePullModal] = useState<boolean>(false);
  const [fulfilmentSetup, setFulfilmentSetup] = useState<OnlineFulfilmentSetup>(
    DEFAULT_ONLINE_FULFILMENT_SETUP
  );
  const stockMap = useMemo(
    () => hydrateStockMapStoreStocks(rawStockMap, fulfilmentSetup, productCatalog),
    [
      rawStockMap,
      fulfilmentSetup.storePriority,
      fulfilmentSetup.maxStoresShown,
      fulfilmentSetup.minStoreStock,
      productCatalog,
    ]
  );
  const [showSetupModal, setShowSetupModal] = useState<boolean>(false);

  useEffect(() => {
    if (!canViewStorePull) return;
    fetchOnlineFulfilmentSetup(false)
      .then((res) => {
        if (res) setFulfilmentSetup(res);
      })
      .catch(() => {});
  }, [canViewStorePull]);

  // Print State (Label A6, Checklist A4, Picking SJ A4 ber-QR #OUT)
  const [printPayload, setPrintPayload] = useState<PrintPayload | null>(null);

  // Add/Edit Form State
  const [formNoPesanan, setFormNoPesanan] = useState<string>('');
  const [formUsernameIg, setFormUsernameIg] = useState<string>('');
  const [formNamaPembeli, setFormNamaPembeli] = useState<string>('');
  const [formNoTelp, setFormNoTelp] = useState<string>('');
  const [formAlamat, setFormAlamat] = useState<string>('');
  const [formKota, setFormKota] = useState<string>('');
  const [formEkspedisi, setFormEkspedisi] = useState<string>('JNE');
  const [formLayanan, setFormLayanan] = useState<string>('REG');
  const [formNoResi, setFormNoResi] = useState<string>('');
  const [formStatus, setFormStatus] = useState<IGLiveOrderStatus>('siap_diproses');
  const [formCatatan, setFormCatatan] = useState<string>('');
  const [formItems, setFormItems] = useState<
    { sku: string; nama_produk: string; size: string; qty: number; lokasi: string; harga: number }[]
  >([]);

  const saveAndSetOrders = useCallback((updatedOrders: IGLiveOrder[]) => {
    setOrders(updatedOrders);
    saveStoredIgLiveOrders(updatedOrders);
  }, []);

  // ResponsiveMenuPopover handles outside clicks and Escape key automatically

  // Lepas printPayload saat pindah tab atau tab lain memulai sesi cetak
  useEffect(() => {
    if (!isTabActive) {
      setPrintPayload(null);
    }
  }, [isTabActive]);

  useEffect(() => {
    return subscribePrintSessionClaim('online_iglive', () => {
      setPrintPayload(null);
    });
  }, []);

  // Auto-trigger window.print when print payload ready
  useEffect(() => {
    if (!printPayload || !printPayload.timestamp || !isTabActive) return;
    claimPrintSession('online_iglive');
    const timer = setTimeout(() => {
      try {
        window.print();
      } catch (err) {
        console.warn('[IGLIVE] Window print error:', err);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [printPayload?.timestamp, isTabActive]);

  // Initial Data Load from Cache / Supabase + GAS Sync
  const hasInitialFetchedRef = useRef<boolean>(false);
  useEffect(() => {
    if (!hasInitialFetchedRef.current) {
      hasInitialFetchedRef.current = true;

      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem('chocochips_iglive_orders_v1');
          localStorage.removeItem('wms_iglive_rls_needed');
          localStorage.setItem('chocochips_iglive_gas_url_v1', DEFAULT_IG_LIVE_GAS_URL);
          localStorage.setItem('chocochips_iglive_sheet_name_v1', DEFAULT_IG_LIVE_SHEET_NAME);
        } catch {}
      }

      const local = getStoredIgLiveOrders(productCatalog);
      if (local && local.length > 0) {
        setOrders(local);
      } else {
        fetchIgLiveOrdersFromSupabase().then((sbOrders) => {
          if (sbOrders && sbOrders.length > 0) {
            setOrders((prev) => (prev.length === 0 ? sbOrders : prev));
          }
        });
      }

      setIsSyncing(true);
      fetchOrdersFromGas(DEFAULT_IG_LIVE_GAS_URL, productCatalog, DEFAULT_IG_LIVE_SHEET_NAME)
        .then((gasRes) => {
          setIsSyncing(false);
          if (gasRes.success && gasRes.orders && gasRes.orders.length > 0) {
            setOrders(gasRes.orders);
            saveStoredIgLiveOrders(gasRes.orders, { skipSupabaseSync: true });
          }
        })
        .catch((err) => {
          setIsSyncing(false);
          console.warn('[IGLIVE] Error fetch dari GAS, fallback ke cache lokal:', err);
        });
    } else if (productCatalog && productCatalog.length > 0) {
      setOrders((prevOrders) =>
        prevOrders.map((o) => ({
          ...o,
          items: (o.items || []).map((it) => {
            const master = lookupMasterProduct(it.sku, productCatalog);
            return {
              ...it,
              sku: master.sku || it.sku,
              nama_produk: master.nama_produk || it.nama_produk,
              size: master.size !== '-' ? master.size : it.size,
              lokasi: master.lokasi !== '-' ? master.lokasi : it.lokasi,
              area: master.area,
              priority: master.priority,
            };
          }),
        }))
      );
    }
  }, [productCatalog]);

  // Minimal-Egress Live Stock & Picking Progress Fetch
  const activeSkusSignature = useMemo(() => {
    const skuSet = new Set<string>();
    for (const o of orders) {
      if (isIgLiveFinishedOrCancelled(o)) continue;
      for (const it of o.items || []) {
        const clean = (it.sku || '').trim().toUpperCase();
        if (clean) skuSet.add(clean);
      }
    }
    return Array.from(skuSet).sort().join('|');
  }, [orders]);

  const productCatalogRef = useRef(productCatalog);
  useEffect(() => {
    productCatalogRef.current = productCatalog;
  }, [productCatalog]);
  const fulfilmentSetupRef = useRef(fulfilmentSetup);
  fulfilmentSetupRef.current = fulfilmentSetup;

  const batchIdsSignature = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      if (isIgLiveFinishedOrCancelled(o)) continue;
      if (o.batch_id) set.add(o.batch_id);
      if (o.picking_invoice) set.add(o.picking_invoice);
    }
    return Array.from(set).sort().join('|');
  }, [orders]);

  const refreshLiveStockAndPicking = useCallback(
    async (force = false) => {
      const skus = activeSkusSignature ? activeSkusSignature.split('|') : [];
      const batchIds = batchIdsSignature ? batchIdsSignature.split('|') : [];

      const shouldFetchStock = force
        ? skus.length > 0
        : !hasFetchedInitialStockRef.current && skus.length > 0;
      const shouldFetchPicking =
        force || (batchIds.length > 0 && batchIdsSignature !== lastFetchedBatchSigRef.current);

      if (!shouldFetchStock && !shouldFetchPicking) return;

      setIsRefreshingLive(true);
      try {
        const tasks: Promise<void>[] = [];
        if (shouldFetchStock && skus.length > 0) {
          hasFetchedInitialStockRef.current = true;
          lastFetchedSkuSigRef.current = activeSkusSignature;
          tasks.push(
            fetchLiveWarehouseAndStoreAvailability(
              [{ items: skus.map((sku) => ({ sku })) } as any],
              fulfilmentSetupRef.current,
              productCatalogRef.current,
              { forceRefresh: force }
            ).then((map) => {
              recordChannelStockSyncTimestamp('iglive');
              setStockMap(map);
            })
          );
        }
        if (shouldFetchPicking && batchIds.length > 0) {
          lastFetchedBatchSigRef.current = batchIdsSignature;
          tasks.push(
            fetchPickingRowsForOnlineBatches(batchIds).then((rows) => {
              setPickingRows(rows);
            })
          );
        }
        await Promise.all(tasks);
      } catch (err) {
        console.warn('[IGLIVE] Live stock/picking fetch error:', err);
      } finally {
        setIsRefreshingLive(false);
      }
    },
    [activeSkusSignature, batchIdsSignature]
  );

  const openProcessBatchForOrders = useCallback((targets: IGLiveOrder[]) => {
    if (targets.length === 0) return;
    setProcessBatchOrders(targets);
    setIsRefreshingLive(true);
    fetchLiveWarehouseAndStoreAvailability(
      targets as any,
      fulfilmentSetupRef.current,
      productCatalogRef.current,
      { forceRefresh: true }
    )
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
        console.warn('[IGLIVE] Gagal refresh stok live saat buka Proses Batch:', err);
      })
      .finally(() => {
        setIsRefreshingLive(false);
      });
  }, []);

  useEffect(() => {
    refreshLiveStockAndPicking(false);
  }, [refreshLiveStockAndPicking]);

  // Computed Picking Progress Map
  const pickingProgress = useMemo(
    () => computeIgLivePickingProgress(orders, pickingRows),
    [orders, pickingRows]
  );

  // Estimated Daily Sequence Map for Baru Orders (Preview #1, #2, ...)
  const defaultSeqDate = useMemo(() => getIgLiveDefaultSeqDate('19:00'), []);
  const seqEstimateMap = useMemo(() => {
    const map = new Map<string, number>();
    const baruUnassigned = orders.filter(
      (o) => (o.status === 'siap_diproses' || o.status === 'menunggu_pembayaran') && !o.daily_seq_no
    );
    const sorted = sortIgLiveOrdersForProcessing(baruUnassigned);
    let nextNo = getNextIgLiveSeqStart(orders, defaultSeqDate.recommendedDate);
    for (const o of sorted) {
      map.set(o.id, nextNo);
      nextNo += 1;
    }
    return map;
  }, [orders, defaultSeqDate.recommendedDate]);

  // Stage Classification Helper
  const matchesStageTab = useCallback((order: IGLiveOrder, tab: IGLiveWorkflowTab): boolean => {
    if (tab === 'semua') return true;
    if (tab === 'baru') return order.status === 'siap_diproses' || order.status === 'menunggu_pembayaran';
    if (tab === 'diproses') return order.status === 'diproses';
    if (tab === 'selesai') return order.status === 'dikirim' || order.status === 'selesai';
    if (tab === 'batal') return order.status === 'batal';
    return true;
  }, []);

  // Stage Counts
  const stageCounts = useMemo(() => {
    const counts = { baru: 0, diproses: 0, selesai: 0, batal: 0, semua: orders.length };
    for (const o of orders) {
      if (o.status === 'siap_diproses' || o.status === 'menunggu_pembayaran') counts.baru++;
      else if (o.status === 'diproses') counts.diproses++;
      else if (o.status === 'dikirim' || o.status === 'selesai') counts.selesai++;
      else if (o.status === 'batal') counts.batal++;
    }
    return counts;
  }, [orders]);

  // Stage Orders (for Courier Pill Counts)
  const stageOrders = useMemo(
    () => orders.filter((o) => matchesStageTab(o, stageTab)),
    [orders, stageTab, matchesStageTab]
  );

  const courierGroupCounts = useMemo(() => {
    const counts: Record<'ALL' | IGLiveCourierGroup, number> = {
      ALL: stageOrders.length,
      INSTAN: 0,
      SAMEDAY: 0,
      JNE: 0,
      LAINNYA: 0,
    };
    for (const o of stageOrders) {
      counts[classifyIgLiveCourierGroup(o)] += 1;
    }
    return counts;
  }, [stageOrders]);

  // Dynamic Filter Options
  const uniqueEkspedisiList = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      if (o.ekspedisi) set.add(o.ekspedisi);
    }
    return Array.from(set).sort();
  }, [orders]);

  const uniqueSeqDates = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      if (o.daily_seq_date) set.add(o.daily_seq_date);
    }
    return Array.from(set).sort().reverse();
  }, [orders]);

  const uniqueBatchIds = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      if (o.batch_id) set.add(o.batch_id);
    }
    return Array.from(set).sort().reverse();
  }, [orders]);

  const isIgLiveArchiveTab = stageTab === 'selesai' || stageTab === 'batal';

  const activeAdvancedFilterCount = useMemo(() => {
    let n = 0;
    if (statusFilter !== 'ALL') n++;
    if (ekspedisiFilter !== 'ALL') n++;
    if (filterResi !== 'all') n++;
    if (filterSeqDate !== 'ALL') n++;
    if (filterBatchId !== 'ALL') n++;
    if (filterPrintStatus !== 'all') n++;
    if (sortBy !== 'seq_asc') n++;
    if (canViewStorePull && !isIgLiveArchiveTab && storePullFilter !== 'ALL') n++;
    return n;
  }, [
    statusFilter,
    ekspedisiFilter,
    filterResi,
    filterSeqDate,
    filterBatchId,
    filterPrintStatus,
    sortBy,
    canViewStorePull,
    isIgLiveArchiveTab,
    storePullFilter,
  ]);

  const resetAllFilters = () => {
    setSearchQuery('');
    setFilterCourierGroup('ALL');
    setStatusFilter('ALL');
    setEkspedisiFilter('ALL');
    setFilterResi('all');
    setFilterSeqDate('ALL');
    setFilterBatchId('ALL');
    setFilterPrintStatus('all');
    setSortBy('seq_asc');
    setStorePullFilter('ALL');
  };

  const orderStorePullStatusMap = useMemo(() => {
    const map = new Map<string, OrderStorePullStatus>();
    if (!canViewStorePull || stockMap.size === 0) return map;
    for (const o of orders) {
      if (isIgLiveFinishedOrCancelled(o)) continue;
      const adapted = adaptIgLiveOrdersForStorePull([o])[0];
      map.set(
        o.id,
        getOrderStorePullStatus(
          adapted,
          stockMap,
          productCatalog,
          fulfilmentSetup.storePriority
        )
      );
    }
    return map;
  }, [canViewStorePull, orders, stockMap, productCatalog, fulfilmentSetup.storePriority]);

  // Filtered & Sorted Orders (sebelum filter Tarik Store)
  const filteredOrdersBeforeStorePull = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = stageOrders.filter((o) => {
      if (filterCourierGroup !== 'ALL' && classifyIgLiveCourierGroup(o) !== filterCourierGroup) {
        return false;
      }
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (ekspedisiFilter !== 'ALL' && (o.ekspedisi || '') !== ekspedisiFilter) return false;

      const hasResi = Boolean(o.no_resi && o.no_resi.trim() && o.no_resi.trim() !== '-');
      if (filterResi === 'HAS_RESI' && !hasResi) return false;
      if (filterResi === 'NO_RESI' && hasResi) return false;

      if (filterSeqDate !== 'ALL' && (o.daily_seq_date || '') !== filterSeqDate) return false;
      if (filterBatchId !== 'ALL' && (o.batch_id || '') !== filterBatchId) return false;

      if (filterPrintStatus === 'unprinted_label' && o.is_label_printed) return false;
      if (filterPrintStatus === 'printed_label' && !o.is_label_printed) return false;
      if (filterPrintStatus === 'unprinted_picking' && o.is_picking_printed) return false;
      if (filterPrintStatus === 'printed_picking' && !o.is_picking_printed) return false;

      if (q) {
        const hit = partialSearchMatch(
          q,
          o.no_pesanan,
          o.username_ig,
          o.username_ig ? `@${o.username_ig.replace(/^@/, '')}` : '',
          o.nama_pembeli,
          o.no_telp,
          o.no_resi,
          o.ekspedisi,
          o.layanan,
          o.batch_id,
          o.picking_invoice,
          o.catatan,
          o.daily_seq_no ? `#${o.daily_seq_no}` : '',
          ...(o.items || []).flatMap((it) => [it.sku, it.nama_produk, it.size, it.lokasi])
        );
        if (!hit) return false;
      }
      return true;
    });

    // Sort
    const sorted = [...list];
    if (sortBy === 'seq_asc') {
      sorted.sort((a, b) => {
        const sa = a.daily_seq_no || seqEstimateMap.get(a.id) || 999999;
        const sb = b.daily_seq_no || seqEstimateMap.get(b.id) || 999999;
        if (sa !== sb) return sa - sb;
        return (b.tanggal || b.created_at || '').localeCompare(a.tanggal || a.created_at || '');
      });
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => (b.tanggal || b.created_at || '').localeCompare(a.tanggal || a.created_at || ''));
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => (a.tanggal || a.created_at || '').localeCompare(b.tanggal || b.created_at || ''));
    } else if (sortBy === 'courier') {
      const rank = (o: IGLiveOrder) => IGLIVE_COURIER_GROUP_ORDER.indexOf(classifyIgLiveCourierGroup(o));
      sorted.sort((a, b) => {
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        return (a.daily_seq_no || 999999) - (b.daily_seq_no || 999999);
      });
    } else if (sortBy === 'qty_desc') {
      const qtyOf = (o: IGLiveOrder) => (o.items || []).reduce((s, it) => s + (Number(it.qty) || 1), 0);
      sorted.sort((a, b) => qtyOf(b) - qtyOf(a));
    }
    return sorted;
  }, [
    stageOrders,
    filterCourierGroup,
    statusFilter,
    ekspedisiFilter,
    filterResi,
    filterSeqDate,
    filterBatchId,
    filterPrintStatus,
    searchQuery,
    sortBy,
    seqEstimateMap,
  ]);

  const tabStorePullCounts = useMemo(() => {
    let needsStorePull = 0;
    let zeroWhAny = 0;
    let outOfStockAll = 0;
    if (!canViewStorePull || isIgLiveArchiveTab) {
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
  }, [canViewStorePull, isIgLiveArchiveTab, filteredOrdersBeforeStorePull, orderStorePullStatusMap]);

  const filteredOrders = useMemo(() => {
    if (!canViewStorePull || isIgLiveArchiveTab || storePullFilter === 'ALL') {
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
    canViewStorePull,
    isIgLiveArchiveTab,
    storePullFilter,
    filteredOrdersBeforeStorePull,
    orderStorePullStatusMap,
  ]);

  // Selection Helpers
  const isAllFilteredSelected = useMemo(
    () => filteredOrders.length > 0 && filteredOrders.every((o) => selectedOrderIds.has(o.id)),
    [filteredOrders, selectedOrderIds]
  );

  const isSomeFilteredSelected = useMemo(
    () => filteredOrders.some((o) => selectedOrderIds.has(o.id)) && !isAllFilteredSelected,
    [filteredOrders, selectedOrderIds, isAllFilteredSelected]
  );

  const handleToggleSelectAllFiltered = () => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (isAllFilteredSelected) {
        filteredOrders.forEach((o) => next.delete(o.id));
      } else {
        filteredOrders.forEach((o) => next.add(o.id));
      }
      return next;
    });
  };

  const handleToggleSelectOrder = (id: string) => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedOrdersList = useMemo(
    () => orders.filter((o) => selectedOrderIds.has(o.id)),
    [orders, selectedOrderIds]
  );

  // Sync from GAS / Google Sheets
  const handleSyncGas = async () => {
    setIsSyncing(true);
    onShowToast('Menyinkronkan pesanan IG Live dari Google Sheets...', 'info');
    const result = await fetchOrdersFromGas(DEFAULT_IG_LIVE_GAS_URL, productCatalog, DEFAULT_IG_LIVE_SHEET_NAME);
    setIsSyncing(false);

    if (result.success && result.orders) {
      setOrders(result.orders);
      saveStoredIgLiveOrders(result.orders, { skipSupabaseSync: true });
      onShowToast(result.message || `Berhasil menyinkronkan ${result.orders.length} pesanan IG Live.`, 'success');
      refreshLiveStockAndPicking(true);
    } else {
      onShowToast(result.message || 'Gagal menyinkronkan data pesanan IG Live.', 'error');
    }
  };

  // Courier Key Helper & Quick Update
  const getCourierKey = (ekspedisi?: string, layanan?: string) => {
    const e = (ekspedisi || '').toUpperCase();
    const l = (layanan || '').toUpperCase();
    if (l.includes('YES') || e.includes('YES')) return 'JNE_YES';
    if (e.includes('INSTAN') || l.includes('INSTAN') || e.includes('GOSEND') || e.includes('GRAB')) return 'INSTAN';
    if (e.includes('SAMEDAY') || l.includes('SAMEDAY') || e.includes('PAXEL')) return 'SAMEDAY';
    if (e.includes('J&T') || e.includes('JNT')) return 'JT';
    if (e.includes('SICEPAT')) return 'SICEPAT';
    return 'JNE_REG';
  };

  const handleUpdateCourier = async (orderId: string, courierKey: string) => {
    let newExp = 'JNE';
    let newLay = 'REG';
    if (courierKey === 'JNE_YES') {
      newExp = 'JNE';
      newLay = 'YES';
    } else if (courierKey === 'INSTAN') {
      newExp = 'Instan';
      newLay = 'Instant';
    } else if (courierKey === 'SAMEDAY') {
      newExp = 'Sameday';
      newLay = 'Sameday';
    } else if (courierKey === 'JT') {
      newExp = 'J&T Express';
      newLay = 'Reguler';
    } else if (courierKey === 'SICEPAT') {
      newExp = 'SiCepat';
      newLay = 'Reguler';
    }

    const target = orders.find((o) => o.id === orderId);
    const updated = orders.map((o) =>
      o.id === orderId ? { ...o, ekspedisi: newExp, layanan: newLay, updated_at: new Date().toISOString() } : o
    );
    saveAndSetOrders(updated);

    if (gasUrl && target) {
      try {
        const res = await postUpdateCourierToGas(gasUrl, target.no_pesanan || orderId, newExp, newLay);
        if (res.success) {
          onShowToast(`Ekspedisi diubah ke ${newExp} ${newLay} & tersinkron.`, 'success');
        } else {
          onShowToast(`Ekspedisi diperbarui secara lokal (${newExp} ${newLay}).`, 'info');
        }
      } catch (err) {
        console.warn('[IGLIVE] Gagal sync kurir ke GAS:', err);
      }
    }
  };

  // Copy Resi
  const handleCopyResi = (orderId: string, resi: string) => {
    if (!resi || resi === '-') return;
    navigator.clipboard?.writeText(resi).catch(() => {});
    setCopiedResiOrderId(orderId);
    onShowToast(`No. Resi ${resi} disalin`, 'info');
    setTimeout(() => setCopiedResiOrderId((cur) => (cur === orderId ? null : cur)), 2000);
  };

  // Update Status
  const handleUpdateStatus = (orderId: string, newStatus: IGLiveOrderStatus) => {
    const target = orders.find((o) => o.id === orderId || o.no_pesanan === orderId);
    const updated = orders.map((o) =>
      o.id === orderId || o.no_pesanan === orderId
        ? { ...o, status: newStatus, updated_at: new Date().toISOString() }
        : o
    );
    saveAndSetOrders(updated);
    onShowToast(`Status pesanan diubah menjadi ${getIgLiveStatusMeta(newStatus).label}.`, 'success');

    if (gasUrl && target) {
      const gsheetStatus =
        newStatus === 'diproses'
          ? 'Diproses'
          : newStatus === 'dikirim'
          ? 'Dikirim'
          : newStatus === 'selesai'
          ? 'Selesai'
          : newStatus === 'batal'
          ? 'Batal'
          : 'Siap Diproses';
      postUpdateStatusToGas(gasUrl, target.no_pesanan || orderId, gsheetStatus).catch(() => {});
    }
  };

  // Inline Input Resi Modal Save
  const handleOpenInputResi = (order: IGLiveOrder) => {
    setResiModalOrder(order);
    setResiModalValue(order.no_resi && order.no_resi !== '-' ? order.no_resi : '');
    setResiModalMarkDikirim(order.status === 'siap_diproses' || order.status === 'diproses');
  };

  const handleSaveResiModal = async () => {
    if (!resiModalOrder) return;
    const cleanResi = resiModalValue.trim().toUpperCase();
    if (!cleanResi) {
      onShowToast('Masukkan nomor resi terlebih dahulu.', 'warning');
      return;
    }

    setIsSavingResi(true);
    const nextStatus: IGLiveOrderStatus =
      resiModalMarkDikirim &&
      (resiModalOrder.status === 'siap_diproses' || resiModalOrder.status === 'diproses')
        ? 'dikirim'
        : resiModalOrder.status;

    const updated = orders.map((o) =>
      o.id === resiModalOrder.id
        ? { ...o, no_resi: cleanResi, status: nextStatus, updated_at: new Date().toISOString() }
        : o
    );
    saveAndSetOrders(updated);

    if (gasUrl) {
      try {
        const gsheetStatus =
          nextStatus === 'dikirim'
            ? 'Dikirim'
            : nextStatus === 'selesai'
            ? 'Selesai'
            : nextStatus === 'diproses'
            ? 'Diproses'
            : 'Siap Diproses';
        const res = await postUpdateResiToGas(
          gasUrl,
          resiModalOrder.no_pesanan || resiModalOrder.id,
          cleanResi,
          gsheetStatus,
          resiModalOrder.ekspedisi,
          resiModalOrder.layanan
        );
        if (res.success) {
          onShowToast(`No. Resi ${cleanResi} tersimpan & tersinkron.`, 'success');
        } else {
          onShowToast(`No. Resi ${cleanResi} tersimpan di WMS (sync sheet: ${res.message}).`, 'info');
        }
      } catch {
        onShowToast(`No. Resi ${cleanResi} tersimpan di WMS.`, 'info');
      }
    } else {
      onShowToast(`No. Resi ${cleanResi} tersimpan.`, 'success');
    }

    setIsSavingResi(false);
    setResiModalOrder(null);
  };

  // Bulk Update Resi
  const handleBulkUpdateResiSuccess = (updates: { id: string; newResi: string }[]) => {
    const updated = orders.map((o) => {
      const update = updates.find((u) => u.id === o.id || u.id === o.no_pesanan);
      if (update) {
        return {
          ...o,
          no_resi: update.newResi,
          status: 'dikirim' as IGLiveOrderStatus,
          updated_at: new Date().toISOString(),
        };
      }
      return o;
    });
    saveAndSetOrders(updated);

    if (gasUrl && updates.length > 0) {
      const bulkPayload = updates.map((u) => {
        const matchedOrd = orders.find((o) => o.id === u.id || o.no_pesanan === u.id);
        return {
          order_id: matchedOrd?.no_pesanan || u.id,
          no_resi: u.newResi,
          status: 'Dikirim',
          ekspedisi: matchedOrd?.ekspedisi,
          layanan: matchedOrd?.layanan,
        };
      });
      postBulkUpdateResiToGas(gasUrl, bulkPayload).then((res) => {
        if (res.success) {
          onShowToast(`${updates.length} no. resi berhasil disinkronkan.`, 'success');
        }
      });
    }
  };

  const handleImportOrders = (newOrders: IGLiveOrder[]) => {
    const combined = [...newOrders, ...orders];
    saveAndSetOrders(combined);
  };

  // Print Handlers
  const handlePrintLabelA6 = async (targetOrders: IGLiveOrder[]) => {
    if (targetOrders.length === 0) {
      onShowToast('Pilih minimal 1 pesanan untuk cetak Label A6.', 'warning');
      return;
    }

    const qrMap: Record<string, string> = {};
    for (const o of targetOrders) {
      const key = o.no_pesanan || o.id;
      try {
        qrMap[key] = await QRCode.toDataURL(key, { width: 140, margin: 1 });
      } catch {
        qrMap[key] = '';
      }
    }

    // Tandai is_label_printed = true (sinkron delta khusus order yang baru berubah saja)
    const printedIdSet = new Set(targetOrders.map((o) => o.id));
    const newlyPrintedLabels: IGLiveOrder[] = [];
    const updated = orders.map((o) => {
      if (!printedIdSet.has(o.id)) return o;
      const next = { ...o, is_label_printed: true };
      if (!o.is_label_printed) newlyPrintedLabels.push(next);
      return next;
    });
    setOrders(updated);
    saveStoredIgLiveOrders(updated, { skipSupabaseSync: true });
    if (newlyPrintedLabels.length > 0) {
      void syncIgLiveOrdersToSupabase(newlyPrintedLabels);
    }

    setPrintPayload({
      mode: 'labelA6',
      orders: targetOrders,
      qrMap,
      timestamp: Date.now(),
    });
    onShowToast(`Menyiapkan Label Thermal A6 untuk ${targetOrders.length} paket...`, 'info');
  };

  const handlePrintChecklistA4 = (
    plannedOrders: IGLivePlannedOrderWithSeq[],
    seqDate: string
  ) => {
    if (plannedOrders.length === 0) {
      onShowToast('Tidak ada pesanan untuk dicetak di Lembar Ceklis Admin A4.', 'warning');
      return;
    }

    setPrintPayload({
      mode: 'checklistA4',
      orders: plannedOrders.map((p) => p.order),
      plannedOrders,
      seqDate,
      qrMap: {},
      timestamp: Date.now(),
    });
    onShowToast(`Menyiapkan Lembar Ceklis Admin A4 (${plannedOrders.length} pesanan)...`, 'info');
  };

  const handlePrintPickingSjA4 = async (
    blocks: IGLivePlannedCourierBlock[],
    invoiceMap?: Map<string, string>,
    skipStockRefetch = false,
    stockMapOverride?: Map<string, SkuAvailabilityInfo>,
    stockMapByBatchOverride?: Map<string, Map<string, SkuAvailabilityInfo>>
  ) => {
    if (blocks.length === 0) {
      onShowToast('Tidak ada blok kurir untuk dicetak di SJ Picking A4.', 'warning');
      return;
    }

    const allBlockOrders = blocks.flatMap((b) => b.plannedOrders.map((p) => p.order));
    if (!skipStockRefetch && !stockMapOverride && !stockMapByBatchOverride && allBlockOrders.length > 0) {
      try {
        const freshMap = await fetchLiveWarehouseAndStoreAvailability(
          allBlockOrders as any,
          fulfilmentSetupRef.current,
          productCatalogRef.current,
          { forceRefresh: true }
        );
        if (freshMap.size > 0) {
          setStockMap((prev) => {
            const next = new Map(prev);
            freshMap.forEach((val, key) => next.set(key, val));
            return next;
          });
        }
      } catch (err) {
        console.warn('[IGLIVE] Gagal refresh stok live sebelum cetak SJ Picking A4:', err);
      }
    }

    const qrMap: Record<string, string> = {};
    for (const block of blocks) {
      const invCode =
        invoiceMap?.get(block.courierGroup) ||
        invoiceMap?.get(block.batchNoSj) ||
        block.plannedOrders.find((p) => p.order.picking_invoice)?.order.picking_invoice ||
        block.batchNoSj;
      try {
        qrMap[block.courierGroup] = await QRCode.toDataURL(`#OUT ${invCode}`, {
          width: 180,
          margin: 1,
        });
      } catch {
        qrMap[block.courierGroup] = '';
      }
    }

    // Tandai is_picking_printed = true pada order terkait (sync delta hanya untuk yang baru dicetak)
    const printedIdSet = new Set(allBlockOrders.map((o) => o.id));
    let newlyPrintedPicking: IGLiveOrder[] = [];
    setOrders((prev) => {
      const updated = prev.map((o) => {
        if (!printedIdSet.has(o.id)) return o;
        const next = { ...o, is_picking_printed: true };
        if (!o.is_picking_printed) newlyPrintedPicking.push(next);
        return next;
      });
      saveStoredIgLiveOrders(updated, { skipSupabaseSync: true });
      return updated;
    });
    if (newlyPrintedPicking.length > 0) {
      void syncIgLiveOrdersToSupabase(newlyPrintedPicking);
    }

    setPrintPayload({
      mode: 'pickingSjA4',
      orders: allBlockOrders,
      blocks,
      invoiceMap,
      stockMapOverride,
      stockMapByBatch: stockMapByBatchOverride,
      qrMap,
      timestamp: Date.now(),
    });
    onShowToast(`Menyiapkan SJ Picking A4 ber-QR #OUT (${blocks.length} kurir)...`, 'info');
  };

  const handleReprintFromModal = async (
    selectedOrders: IGLiveOrder[],
    mode: IgLiveReprintDocType,
    locationMode: ReprintLocationMode = 'locked'
  ) => {
    if (selectedOrders.length === 0) return;
    setReprintModalMode(null);

    if (mode === 'checklist') {
      const sorted = [...selectedOrders].sort(
        (a, b) => (a.daily_seq_no || 0) - (b.daily_seq_no || 0)
      );
      const dateStr = sorted[0]?.daily_seq_date || defaultSeqDate.todayStr;
      const planned: IGLivePlannedOrderWithSeq[] = sorted.map((o, idx) => ({
        order: o,
        seqNo: o.daily_seq_no || idx + 1,
        seqDate: o.daily_seq_date || dateStr,
        courierGroup: classifyIgLiveCourierGroup(o),
      }));
      handlePrintChecklistA4(planned, dateStr);
    } else {
      const seqDateStr = selectedOrders[0]?.daily_seq_date || defaultSeqDate.todayStr;
      const plan = buildIgLivePlannedCourierBlocks(
        selectedOrders,
        orders,
        seqDateStr,
        productCatalog
      );
      const invoiceMap = new Map<string, string>();
      for (const block of plan.blocks) {
        const existingInv = block.plannedOrders.find((p) => p.order.picking_invoice)?.order.picking_invoice;
        const existingBatch = block.plannedOrders.find((p) => p.order.batch_id)?.order.batch_id;
        if (existingBatch) {
          block.batchNoSj = existingBatch;
        }
        if (existingInv) {
          invoiceMap.set(block.batchNoSj, existingInv);
          invoiceMap.set(block.courierGroup, existingInv);
        }
      }

      const lockedMap = await fetchLockedPickingLocationsForSjs(
        plan.blocks.map((b) => b.batchNoSj)
      ).catch(() => new Map());

      const stockMapByBatch = new Map<string, Map<string, SkuAvailabilityInfo>>();
      let freshRegenStock: Map<string, SkuAvailabilityInfo> | null = null;
      if (locationMode === 'regenerate') {
        const regenOrders = plan.blocks
          .filter((b) => {
            const l = lockedMap.get(b.batchNoSj.toUpperCase());
            return !l || l.canRegenerate;
          })
          .flatMap((b) => b.plannedOrders.map((p) => p.order));
        if (regenOrders.length > 0) {
          try {
            freshRegenStock = await fetchLiveWarehouseAndStoreAvailability(
              regenOrders as any,
              fulfilmentSetupRef.current,
              productCatalogRef.current,
              { forceRefresh: true }
            );
          } catch (err) {
            console.warn('[IGLiveReprint] Gagal refresh stok live saat regenerate:', err);
          }
        }
      }

      const baseAvail = freshRegenStock && freshRegenStock.size > 0 ? freshRegenStock : stockMap;
      for (const block of plan.blocks) {
        const locked = lockedMap.get(block.batchNoSj.toUpperCase());
        if (locked?.invoicePicking) {
          invoiceMap.set(block.batchNoSj, locked.invoicePicking);
          invoiceMap.set(block.courierGroup, locked.invoicePicking);
        }

        if (locationMode === 'regenerate' && (!locked || locked.canRegenerate) && block.pickingItems.length > 0) {
          try {
            const payload = sortPickingItemsByLocationPriority(
              block.pickingItems.map((it) => ({
                sku: it.sku,
                nama_produk: it.nama_produk,
                size: it.size || '-',
                lokasi: baseAvail.get(it.sku)?.primaryLokasi || '-',
                qty_req: it.qty_req,
              })),
              (it) => it.lokasi
            );
            const regenRes = await createPickingSuratJalanSupabase(
              block.batchNoSj,
              `IG Live - ${IGLIVE_COURIER_GROUP_LABELS[block.courierGroup]} (No #${block.seqStart}-#${block.seqEnd})`,
              payload
            );
            if (regenRes.invoice_picking) {
              invoiceMap.set(block.batchNoSj, regenRes.invoice_picking);
              invoiceMap.set(block.courierGroup, regenRes.invoice_picking);
            }
            if (Array.isArray(regenRes.createdItems) && regenRes.createdItems.length > 0) {
              stockMapByBatch.set(
                block.batchNoSj,
                buildLockedAvailabilityMapFromPickingRows(regenRes.createdItems, baseAvail) as Map<
                  string,
                  SkuAvailabilityInfo
                >
              );
              continue;
            }
          } catch (err) {
            console.warn('[IGLiveReprint] Gagal regenerate lokasi PENDING:', err);
          }
        }

        if (locked && locked.rows.length > 0) {
          stockMapByBatch.set(
            block.batchNoSj,
            buildLockedAvailabilityMapFromPickingRows(locked.rows, stockMap) as Map<
              string,
              SkuAvailabilityInfo
            >
          );
        }
      }

      void handlePrintPickingSjA4(plan.blocks, invoiceMap, true, stockMap, stockMapByBatch);
    }
  };

  // Add / Edit / Cancel / Delete Modals
  const handleOpenAddModal = () => {
    setEditingOrder(null);
    const now = new Date();
    const newNo = `IGL-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}-${String(orders.length + 1).padStart(3, '0')}`;
    setFormNoPesanan(newNo);
    setFormUsernameIg('');
    setFormNamaPembeli('');
    setFormNoTelp('');
    setFormAlamat('');
    setFormKota('');
    setFormEkspedisi('JNE');
    setFormLayanan('REG');
    setFormNoResi('');
    setFormStatus('siap_diproses');
    setFormCatatan('');

    const defaultMaster =
      productCatalog && productCatalog.length > 0
        ? lookupMasterProduct(productCatalog[0].k, productCatalog)
        : { sku: '', nama_produk: '', size: '-', lokasi: '-', harga: 0 };

    setFormItems([
      {
        sku: defaultMaster.sku,
        nama_produk: defaultMaster.nama_produk,
        size: defaultMaster.size,
        qty: 1,
        lokasi: defaultMaster.lokasi,
        harga: defaultMaster.harga || 0,
      },
    ]);
    setIsAddEditModalOpen(true);
  };

  const handleOpenEditModal = (order: IGLiveOrder) => {
    setEditingOrder(order);
    setFormNoPesanan(order.no_pesanan);
    setFormUsernameIg(order.username_ig);
    setFormNamaPembeli(order.nama_pembeli);
    setFormNoTelp(order.no_telp);
    setFormAlamat(order.alamat_lengkap);
    setFormKota(order.kota_kabupaten || '');
    setFormEkspedisi(order.ekspedisi || 'JNE');
    setFormLayanan(order.layanan || 'REG');
    setFormNoResi(order.no_resi);
    setFormStatus(order.status);
    setFormCatatan(order.catatan || '');
    setFormItems(
      (order.items || []).map((it) => ({
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size,
        qty: it.qty,
        lokasi: it.lokasi || '-',
        harga: it.harga || 0,
      }))
    );
    setIsAddEditModalOpen(true);
  };

  const handleItemSkuChange = (idx: number, inputSku: string) => {
    const updated = [...formItems];
    const master = lookupMasterProduct(inputSku, productCatalog);
    updated[idx] = {
      ...updated[idx],
      sku: inputSku,
      nama_produk: master.nama_produk,
      size: master.size,
      lokasi: master.lokasi,
      harga: master.harga || updated[idx].harga || 0,
    };
    setFormItems(updated);
  };

  const handleSaveOrder = () => {
    if (!formNoPesanan.trim() || !formNamaPembeli.trim()) {
      onShowToast('Nomor pesanan dan nama pembeli wajib diisi.', 'error');
      return;
    }
    if (formItems.length === 0) {
      onShowToast('Pesanan harus memiliki minimal 1 produk.', 'error');
      return;
    }

    const cleanedItems: IGLiveItem[] = formItems.map((it) => {
      const master = lookupMasterProduct(it.sku, productCatalog);
      return {
        sku: it.sku.trim().toUpperCase(),
        nama_produk: master.nama_produk || it.nama_produk,
        size: master.size !== '-' ? master.size : it.size,
        qty: Number(it.qty) || 1,
        harga: Number(it.harga) || 0,
        lokasi: master.lokasi !== '-' ? master.lokasi : it.lokasi,
        area: master.area,
        priority: master.priority,
        picked: false,
      };
    });

    if (editingOrder) {
      const updated = orders.map((o) =>
        o.id === editingOrder.id
          ? {
              ...o,
              no_pesanan: formNoPesanan.trim(),
              username_ig: formUsernameIg.trim(),
              nama_pembeli: formNamaPembeli.trim(),
              no_telp: formNoTelp.trim(),
              alamat_lengkap: formAlamat.trim(),
              kota_kabupaten: formKota.trim(),
              ekspedisi: formEkspedisi,
              layanan: formLayanan,
              no_resi: formNoResi.trim() || '-',
              status: formStatus,
              catatan: formCatatan.trim(),
              items: cleanedItems,
              updated_at: new Date().toISOString(),
            }
          : o
      );
      saveAndSetOrders(updated);
      onShowToast('Pesanan berhasil diperbarui.', 'success');

      if (gasUrl) {
        postEditOrderToGas(gasUrl, {
          order_id: formNoPesanan.trim(),
          nama_pembeli: formNamaPembeli.trim(),
          no_telp: formNoTelp.trim(),
          alamat_lengkap: formAlamat.trim(),
          catatan: formCatatan.trim(),
          no_resi: formNoResi.trim() || '-',
          ekspedisi: formEkspedisi,
          layanan: formLayanan,
        });
        if (formEkspedisi) {
          postUpdateCourierToGas(gasUrl, formNoPesanan.trim(), formEkspedisi, formLayanan);
        }
        if (formNoResi.trim() && formNoResi.trim() !== '-') {
          postUpdateResiToGas(gasUrl, formNoPesanan.trim(), formNoResi.trim(), 'Dikirim');
        }
      }
    } else {
      const newOrder: IGLiveOrder = {
        id: generateUUID(),
        no_pesanan: formNoPesanan.trim(),
        tanggal: new Date().toISOString().substring(0, 19).replace('T', ' '),
        session_live: 'IG Live Session',
        username_ig: formUsernameIg.trim() || '@customer',
        nama_pembeli: formNamaPembeli.trim(),
        no_telp: formNoTelp.trim(),
        alamat_lengkap: formAlamat.trim(),
        kota_kabupaten: formKota.trim(),
        ekspedisi: formEkspedisi,
        layanan: formLayanan,
        no_resi: formNoResi.trim() || '-',
        status: formStatus,
        catatan: formCatatan.trim(),
        items: cleanedItems,
        created_at: new Date().toISOString(),
      };
      saveAndSetOrders([newOrder, ...orders]);
      onShowToast('Pesanan IG Live baru berhasil ditambahkan.', 'success');
    }
    setIsAddEditModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!orderToDelete) return;
    const updated = orders.filter((o) => o.id !== orderToDelete.id);
    saveAndSetOrders(updated);
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      next.delete(orderToDelete.id);
      return next;
    });
    setIsDeleteModalOpen(false);
    setOrderToDelete(null);
    onShowToast(`Pesanan ${orderToDelete.no_pesanan} dihapus.`, 'success');
  };

  const handleConfirmCancel = () => {
    if (!orderToCancel) return;
    const reasonText = cancelReason.trim() || 'Dibatalkan oleh admin';
    const targetOrderNo = orderToCancel.no_pesanan || orderToCancel.id;
    const updated = orders.map((o) =>
      o.id === orderToCancel.id
        ? {
            ...o,
            status: 'batal' as IGLiveOrderStatus,
            alasan_batal: reasonText,
            updated_at: new Date().toISOString(),
          }
        : o
    );
    saveAndSetOrders(updated);
    if (gasUrl) {
      postUpdateStatusToGas(gasUrl, targetOrderNo, 'Batal', reasonText);
    }
    setIsCancelModalOpen(false);
    setOrderToCancel(null);
    setCancelReason('');
    onShowToast(`Pesanan ${targetOrderNo} dibatalkan.`, 'info');
  };

  // Primary Toolbar CTA Logic (Max 1 Solid Primary Button per Toolbar)
  const baruCandidateOrders = useMemo(() => {
    const selectedBaru = selectedOrdersList.filter(
      (o) => o.status === 'siap_diproses' || o.status === 'menunggu_pembayaran'
    );
    if (selectedBaru.length > 0) return selectedBaru;
    return filteredOrders.filter(
      (o) => o.status === 'siap_diproses' || o.status === 'menunggu_pembayaran'
    );
  }, [selectedOrdersList, filteredOrders]);

  const diprosesCandidateOrders = useMemo(() => {
    if (selectedOrdersList.length > 0) return selectedOrdersList;
    return filteredOrders;
  }, [selectedOrdersList, filteredOrders]);

  // Filter Fields JSX (shared between desktop collapsible panel and mobile bottom sheet)
  const renderAdvancedFilterControls = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
          Status Pesanan
        </label>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
        >
          <option value="ALL">Semua Status</option>
          <option value="siap_diproses">Siap Diproses</option>
          <option value="menunggu_pembayaran">Belum Bayar</option>
          <option value="diproses">Sedang Diproses</option>
          <option value="dikirim">Terkirim</option>
          <option value="selesai">Selesai</option>
          <option value="batal">Batal</option>
        </select>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
          Ekspedisi
        </label>
        <select
          value={ekspedisiFilter}
          onChange={(e) => setEkspedisiFilter(e.target.value)}
          className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
        >
          <option value="ALL">Semua Ekspedisi</option>
          {uniqueEkspedisiList.map((exp) => (
            <option key={exp} value={exp}>
              {exp}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
          No. Resi
        </label>
        <select
          value={filterResi}
          onChange={(e) => setFilterResi(e.target.value as any)}
          className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
        >
          <option value="all">Semua Resi</option>
          <option value="NO_RESI">Belum Ada Resi</option>
          <option value="HAS_RESI">Sudah Ada Resi</option>
        </select>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
          Tanggal #Urut
        </label>
        <select
          value={filterSeqDate}
          onChange={(e) => setFilterSeqDate(e.target.value)}
          className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-mono"
        >
          <option value="ALL">Semua Tanggal</option>
          {uniqueSeqDates.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
          Batch Picking
        </label>
        <select
          value={filterBatchId}
          onChange={(e) => setFilterBatchId(e.target.value)}
          className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-mono"
        >
          <option value="ALL">Semua Batch</option>
          {uniqueBatchIds.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
          Status Cetak
        </label>
        <select
          value={filterPrintStatus}
          onChange={(e) => setFilterPrintStatus(e.target.value as any)}
          className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
        >
          <option value="all">Semua Status Cetak</option>
          <option value="unprinted_label">Belum Cetak Label A6</option>
          <option value="printed_label">Sudah Cetak Label A6</option>
          <option value="unprinted_picking">Belum Cetak SJ Picking</option>
          <option value="printed_picking">Sudah Cetak SJ Picking</option>
        </select>
      </div>

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
          Urutkan
        </label>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
        >
          <option value="seq_asc">No. Urut (#1 &rarr; #N)</option>
          <option value="newest">Terbaru Masuk</option>
          <option value="oldest">Terlama Masuk</option>
          <option value="courier">Prioritas Kurir</option>
          <option value="qty_desc">Qty Terbanyak</option>
        </select>
      </div>

      {canViewStorePull && !isIgLiveArchiveTab && (
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Stok WH &amp; Store
          </label>
          <select
            value={storePullFilter}
            onChange={(e) => setStorePullFilter(e.target.value as StorePullFilterMode)}
            className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">Semua Stok</option>
            <option value="NEEDS_STORE_PULL">
              WH 0 · Ada di Store ({tabStorePullCounts.needsStorePull})
            </option>
            <option value="ZERO_WH_ANY">
              Semua WH 0 ({tabStorePullCounts.zeroWhAny})
            </option>
            <option value="OUT_OF_STOCK_ALL">
              Kosong Total ({tabStorePullCounts.outOfStockAll})
            </option>
          </select>
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full max-w-full">
      <div className="print:hidden space-y-3">
        {/* Main Single-Elevation Workspace Container (Marketplace / Manual Shipment Standard) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-x-clip">
          {/* 1. Stage Tabs Strip (5 Uniform Workflow Tabs — Horizontal Scrollable on Mobile) */}
          <div className="border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 pt-2.5 pb-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 min-w-0">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar -mx-1 px-1 min-w-[240px] flex-1">
              {(
                [
                  { id: 'baru', label: 'Baru', count: stageCounts.baru },
                  { id: 'diproses', label: 'Diproses', count: stageCounts.diproses },
                  { id: 'selesai', label: 'Selesai', count: stageCounts.selesai },
                  { id: 'batal', label: 'Batal', count: stageCounts.batal },
                  { id: 'semua', label: 'Semua', count: stageCounts.semua },
                ] as { id: IGLiveWorkflowTab; label: string; count: number }[]
              ).map((tab) => {
                const isActive = stageTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setStageTab(tab.id);
                      setSelectedOrderIds(new Set());
                    }}
                    className={`relative shrink-0 px-3.5 py-2.5 text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer border-b-2 ${
                      isActive
                        ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        isActive
                          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right Toolbar Actions (Max 1 Solid Primary Button + Neutral Outlines) */}
            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 pb-2.5 lg:pb-2 min-w-0">
              {/* 2-Mode Switcher: Tabel | Kartu */}
              <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Tabel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('card')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    viewMode === 'card'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Kartu</span>
                </button>
              </div>

              {/* Sync Sheet Button (Neutral Outline) */}
              <button
                type="button"
                onClick={handleSyncGas}
                disabled={isSyncing}
                className="h-8.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                title="Sinkronkan data pesanan terbaru dari Google Sheets"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-indigo-600' : ''}`} />
                <span className="hidden sm:inline">{isSyncing ? 'Menyinkronkan...' : 'Sync Sheet'}</span>
              </button>

              {/* Cetak Ulang A4 Quick Button (Neutral Outline) */}
              <button
                type="button"
                onClick={() => setReprintModalMode('checklist')}
                className="hidden sm:inline-flex h-8.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer"
                title="Cetak ulang Lembar Ceklis Admin A4 atau SJ Picking A4 ber-QR"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Cetak Ulang A4</span>
              </button>

              {/* Single Solid Primary CTA per Stage */}
              {stageTab === 'baru' ? (
                <button
                  type="button"
                  onClick={() => {
                    if (baruCandidateOrders.length === 0) {
                      onShowToast('Tidak ada pesanan baru untuk diproses.', 'info');
                      return;
                    }
                    openProcessBatchForOrders(baruCandidateOrders);
                  }}
                  disabled={baruCandidateOrders.length === 0}
                  className="h-8.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    Proses Batch ({baruCandidateOrders.length})
                  </span>
                </button>
              ) : stageTab === 'diproses' ? (
                <button
                  type="button"
                  onClick={() => handlePrintLabelA6(diprosesCandidateOrders)}
                  disabled={diprosesCandidateOrders.length === 0}
                  className="h-8.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Label A6 ({diprosesCandidateOrders.length})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenAddModal}
                  className="h-8.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Pesanan</span>
                </button>
              )}

              {/* Overflow Utility Dropdown (⋯) — Native Bottom Sheet on Mobile, Viewport-Clamped Popover on Desktop */}
              <div className="relative">
                <button
                  ref={utilsBtnRef}
                  type="button"
                  onClick={() => setIsUtilsMenuOpen((v) => !v)}
                  className="h-8.5 w-8.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
                  title="Menu Lainnya"
                  aria-label="Menu utilitas IG Live"
                  aria-expanded={isUtilsMenuOpen}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                <ResponsiveMenuPopover
                  isOpen={isUtilsMenuOpen}
                  onClose={() => setIsUtilsMenuOpen(false)}
                  triggerRef={utilsBtnRef}
                  title="Utilitas IG Live"
                  subtitle="Tambah pesanan, import, resi & cetak ulang"
                  desktopWidth={248}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilsMenuOpen(false);
                      handleOpenAddModal();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Tambah Pesanan Manual</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilsMenuOpen(false);
                      setIsImportModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Import Pesanan dari Sheet</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilsMenuOpen(false);
                      setIsBulkUpdateResiModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Update No. Resi Massal</span>
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilsMenuOpen(false);
                      setReprintModalMode('checklist');
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Cetak Ulang Ceklis Admin A4</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilsMenuOpen(false);
                      setReprintModalMode('picking_sj');
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Cetak Ulang SJ Picking ber-QR</span>
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilsMenuOpen(false);
                      refreshLiveStockAndPicking(true);
                      onShowToast('Memperbarui stok rak & progres picking terbaru...', 'info');
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-slate-500 shrink-0 ${isRefreshingLive ? 'animate-spin' : ''}`} />
                    <span>Segarkan Stok &amp; Progres Picking</span>
                  </button>
                  {canViewStorePull && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilsMenuOpen(false);
                        setShowSetupModal(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Urutan Prioritas Store</span>
                    </button>
                  )}
                </ResponsiveMenuPopover>
              </div>
            </div>
          </div>

          {/* 2. Search + Quick Courier Filter Pills + Collapsible Filter Trigger */}
          <div className="px-3 sm:px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-2.5">
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              {/* Search Box */}
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari no. pesanan, @IG, penerima, SKU, resi, batch, atau #urut..."
                  className="w-full h-9 pl-9 pr-8 text-xs rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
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

              {/* Quick Courier Pills (Horizontal Scrollable on Mobile) */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: 'ALL', label: 'Semua Kurir' },
                    ...IGLIVE_COURIER_GROUP_ORDER.map((g) => ({
                      id: g,
                      label: IGLIVE_COURIER_GROUP_LABELS[g],
                    })),
                  ] as { id: 'ALL' | IGLiveCourierGroup; label: string }[]
                ).map((pill) => {
                  const active = filterCourierGroup === pill.id;
                  const count = courierGroupCounts[pill.id] || 0;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setFilterCourierGroup(pill.id)}
                      className={`shrink-0 h-8 px-2.5 rounded-lg text-[11px] font-bold border transition-colors flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          active ? 'opacity-80' : 'text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}

                {/* Tarik Store & Wording Generator (Role Guarded: Admin/WH/CS) */}
                {canViewStorePull && !isIgLiveArchiveTab && (tabStorePullCounts.zeroWhAny > 0 || storePullFilter !== 'ALL') && (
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
                      className={`shrink-0 h-8 px-2.5 rounded-lg text-[11px] font-bold border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                        storePullFilter !== 'ALL'
                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                      }`}
                      title="Tampilkan pesanan yang stok Gudang-nya 0 dan perlu ambil barang dari Store"
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>Tarik Store</span>
                      <span className="px-1.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200 text-[10px] font-mono tabular-nums">
                        {tabStorePullCounts.needsStorePull || tabStorePullCounts.zeroWhAny}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowStorePullModal(true)}
                      className="shrink-0 h-8 px-2.5 rounded-lg text-[11px] font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1.5 cursor-pointer"
                      title="Buat wording permintaan ambil stok ke Store per No. Pesanan"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Wording Store</span>
                    </button>
                  </>
                )}

                {/* Desktop Filter Toggle */}
                <button
                  type="button"
                  onClick={() => setIsFilterExpanded((v) => !v)}
                  className={`hidden md:inline-flex shrink-0 h-8 px-2.5 rounded-lg text-[11px] font-bold border transition-colors items-center gap-1.5 cursor-pointer ${
                    isFilterExpanded || activeAdvancedFilterCount > 0
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filter</span>
                  {activeAdvancedFilterCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[9px] font-mono">
                      {activeAdvancedFilterCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${isFilterExpanded ? 'rotate-180' : ''}`}
                  />
                </button>

                {/* Mobile Filter Sheet Trigger */}
                <button
                  type="button"
                  onClick={() => setIsMobileFilterOpen(true)}
                  className={`md:hidden shrink-0 h-8 px-2.5 rounded-lg text-[11px] font-bold border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                    activeAdvancedFilterCount > 0
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>Filter</span>
                  {activeAdvancedFilterCount > 0 && (
                    <span className="px-1.5 rounded-full bg-indigo-600 text-white text-[9px] font-mono">
                      {activeAdvancedFilterCount}
                    </span>
                  )}
                </button>

                {(activeAdvancedFilterCount > 0 || filterCourierGroup !== 'ALL' || searchQuery) && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="shrink-0 h-8 px-2 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-1 cursor-pointer"
                    title="Reset semua filter"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span className="hidden sm:inline">Reset</span>
                  </button>
                )}
              </div>
            </div>

            {/* Desktop Collapsible Advanced Filters */}
            {isFilterExpanded && (
              <div className="hidden md:block pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                {renderAdvancedFilterControls()}
              </div>
            )}
          </div>

          {/* 3. Contextual Selection Bar */}
          {selectedOrderIds.size > 0 && (
            <div className="px-3 sm:px-4 py-2.5 bg-indigo-50/80 dark:bg-indigo-950/30 border-b border-indigo-200 dark:border-indigo-800/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-900 dark:text-indigo-200">
                <span>{selectedOrderIds.size} pesanan dipilih</span>
                <button
                  type="button"
                  onClick={() => setSelectedOrderIds(new Set())}
                  className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Batal pilih
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedOrdersList.some(
                  (o) => o.status === 'siap_diproses' || o.status === 'menunggu_pembayaran'
                ) && (
                  <button
                    type="button"
                    onClick={() =>
                      openProcessBatchForOrders(
                        selectedOrdersList.filter(
                          (o) => o.status === 'siap_diproses' || o.status === 'menunggu_pembayaran'
                        )
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Proses Batch &amp; Picking</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handlePrintLabelA6(selectedOrdersList)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Label A6</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sorted = [...selectedOrdersList].sort(
                      (a, b) =>
                        (a.daily_seq_no || seqEstimateMap.get(a.id) || 0) -
                        (b.daily_seq_no || seqEstimateMap.get(b.id) || 0)
                    );
                    const dateStr = sorted[0]?.daily_seq_date || defaultSeqDate.todayStr;
                    const planned: IGLivePlannedOrderWithSeq[] = sorted.map((o, idx) => ({
                      order: o,
                      seqNo: o.daily_seq_no || seqEstimateMap.get(o.id) || idx + 1,
                      seqDate: o.daily_seq_date || dateStr,
                      courierGroup: classifyIgLiveCourierGroup(o),
                    }));
                    handlePrintChecklistA4(planned, dateStr);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Ceklis Admin A4</span>
                </button>
                {selectedOrdersList.some((o) => o.status === 'diproses' || o.status === 'dikirim') && (
                  <button
                    type="button"
                    onClick={() => {
                      const targets = selectedOrdersList.filter(
                        (o) => o.status === 'diproses' || o.status === 'dikirim'
                      );
                      const idSet = new Set(targets.map((t) => t.id));
                      const updated = orders.map((o) =>
                        idSet.has(o.id)
                          ? { ...o, status: 'selesai' as IGLiveOrderStatus, updated_at: new Date().toISOString() }
                          : o
                      );
                      saveAndSetOrders(updated);
                      targets.forEach((t) => {
                        if (gasUrl) postUpdateStatusToGas(gasUrl, t.no_pesanan || t.id, 'Selesai').catch(() => {});
                      });
                      setSelectedOrderIds(new Set());
                      onShowToast(`${targets.length} pesanan ditandai Selesai.`, 'success');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Tandai Selesai</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 4. 2-Mode Views (Tabel 12-Kolom Desktop + Mobile Compact List | Kartu) */}
          <IGLiveOrderViews
            viewMode={viewMode}
            filteredOrders={filteredOrders}
            totalOrdersCount={orders.length}
            stageTab={stageTab}
            searchTerm={searchQuery}
            sortBy={sortBy}
            onChangeSortBy={setSortBy}
            onShowAllStages={() => {
              setStageTab('semua');
              resetAllFilters();
            }}
            selectedOrderIds={selectedOrderIds}
            isAllFilteredSelected={isAllFilteredSelected}
            isSomeFilteredSelected={isSomeFilteredSelected}
            onToggleSelectAllFiltered={handleToggleSelectAllFiltered}
            onToggleSelectOrder={handleToggleSelectOrder}
            productCatalog={productCatalog}
            copiedResiOrderId={copiedResiOrderId}
            onCopyResi={handleCopyResi}
            seqEstimateMap={seqEstimateMap}
            stockMap={stockMap}
            pickingProgress={pickingProgress}
            getCourierKey={getCourierKey}
            onUpdateCourier={handleUpdateCourier}
            onOpenDetail={(order) => setDetailOrder(order)}
            onOpenActionSheet={(order) => setActionSheetOrder(order)}
            onProcessSingleOrderBatch={(order) => openProcessBatchForOrders([order])}
            onPrintSingleLabelA6={(order) => handlePrintLabelA6([order])}
            onOpenInputResi={handleOpenInputResi}
            onMarkOrderSelesai={(order) => handleUpdateStatus(order.id, 'selesai')}
          />
        </div>

        {/* ========================================================================= */}
        {/* MODALS & SHEETS SECTION */}
        {/* ========================================================================= */}

        {/* Mobile Slide-Up Bottom Sheet Filter */}
        {isMobileFilterOpen && (
          <div
            className="fixed inset-0 z-50 md:hidden flex items-end bg-black/50 backdrop-blur-2xs"
            onClick={() => setIsMobileFilterOpen(false)}
          >
            <div
              className="w-full bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-4 pb-6 max-h-[82vh] overflow-y-auto space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" />
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                  Filter Pesanan IG Live
                </h3>
                <button
                  type="button"
                  onClick={() => setIsMobileFilterOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderAdvancedFilterControls()}
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    resetAllFilters();
                    setIsMobileFilterOpen(false);
                  }}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setIsMobileFilterOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                >
                  Terapkan ({filteredOrders.length})
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Permintaan Stok Store Siap Kopas */}
        {canViewStorePull && showStorePullModal && (
          <OnlineStorePullModal
            isOpen={showStorePullModal}
            onClose={() => setShowStorePullModal(false)}
            channelLabel="IG Live"
            orders={adaptIgLiveOrdersForStorePull(filteredOrders)}
            selectedOrderIds={selectedOrderIds}
            stockMap={stockMap}
            productCatalog={productCatalog}
            storePriority={fulfilmentSetup.storePriority}
            onShowToast={onShowToast}
          />
        )}

        {canViewStorePull && showSetupModal && (
          <OnlineFulfilmentSetupModal
            setup={fulfilmentSetup}
            storageMode="table"
            isAdmin={userIsAdmin}
            initialTab="store_alert"
            onClose={() => setShowSetupModal(false)}
            onSave={async (nextSetup) => {
              const saved = await saveOnlineFulfilmentSetup(nextSetup, actorName);
              setFulfilmentSetup(saved);
              onShowToast('Pengaturan prioritas Store berhasil disimpan.', 'success');
            }}
            onShowToast={onShowToast}
          />
        )}

        {/* Modal Proses Batch, Kunci #Urut & Kirim Tugas Picking */}
        {processBatchOrders && (
          <IgLiveProcessBatchModal
            selectedOrders={processBatchOrders}
            allOrders={orders}
            stockMap={stockMap}
            onStockMapUpdated={setStockMap}
            productCatalog={productCatalog}
            actor={actorName}
            gasUrl={gasUrl}
            onClose={() => setProcessBatchOrders(null)}
            onPrintChecklist={handlePrintChecklistA4}
            onPrintPickingSj={(blocks, invoiceMap) => handlePrintPickingSjA4(blocks, invoiceMap, true)}
            onCommitted={(updatedOrders) => {
              setOrders(updatedOrders);
              setSelectedOrderIds(new Set());
              setProcessBatchOrders(null);
              setStageTab('diproses');
              const batchIdSet = new Set<string>();
              updatedOrders.forEach((o) => {
                if (!isIgLiveFinishedOrCancelled(o)) {
                  if (o.batch_id) batchIdSet.add(o.batch_id);
                  if (o.picking_invoice) batchIdSet.add(o.picking_invoice);
                }
              });
              const batchIds = Array.from(batchIdSet);
              if (batchIds.length > 0) {
                lastFetchedBatchSigRef.current = batchIds.sort().join('|');
                fetchPickingRowsForOnlineBatches(batchIds)
                  .then((rows) => setPickingRows(rows))
                  .catch(() => {});
              }
            }}
            onShowToast={onShowToast}
          />
        )}

        {/* Modal Cetak Ulang Multi-Batch A4 (Ceklis Admin & SJ Picking ber-QR #OUT) */}
        {reprintModalMode && (
          <IgLiveReprintBatchModal
            mode={reprintModalMode}
            orders={orders}
            onClose={() => setReprintModalMode(null)}
            onConfirmPrint={handleReprintFromModal}
          />
        )}

        {/* Modal Detail Pesanan IG Live */}
        {detailOrder && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs overflow-y-auto"
            onClick={() => setDetailOrder(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {detailOrder.daily_seq_no && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-mono font-black text-xs">
                        #{detailOrder.daily_seq_no}
                      </span>
                    )}
                    <h3 className="text-sm font-black font-mono text-slate-900 dark:text-white truncate">
                      {detailOrder.no_pesanan}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        getIgLiveStatusMeta(detailOrder.status).badgeClass
                      }`}
                    >
                      {getIgLiveStatusMeta(detailOrder.status).label}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {detailOrder.username_ig} &bull; {detailOrder.tanggal || detailOrder.created_at || '-'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailOrder(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Penerima &amp; Alamat
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white">{detailOrder.nama_pembeli}</div>
                    {detailOrder.no_telp && (
                      <div className="font-mono text-slate-600 dark:text-slate-300">{detailOrder.no_telp}</div>
                    )}
                    <div className="text-slate-600 dark:text-slate-300 leading-snug">
                      {detailOrder.alamat_lengkap || '-'}
                      {detailOrder.kota_kabupaten ? `, ${detailOrder.kota_kabupaten}` : ''}
                    </div>
                    {detailOrder.catatan && (
                      <div className="pt-1.5 mt-1.5 border-t border-slate-200 dark:border-slate-700 text-amber-800 dark:text-amber-300 font-semibold">
                        Catatan: {detailOrder.catatan}
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Pengiriman &amp; Batch Picking
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {detailOrder.ekspedisi} {detailOrder.layanan}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">Resi:</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {detailOrder.no_resi && detailOrder.no_resi !== '-' ? detailOrder.no_resi : 'Belum ada'}
                      </span>
                    </div>
                    {detailOrder.batch_id && (
                      <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                        Batch: <b>{detailOrder.batch_id}</b>
                      </div>
                    )}
                    {detailOrder.picking_invoice && (
                      <div className="text-[11px] font-mono text-indigo-700 dark:text-indigo-300">
                        SJ Picking: <b>{detailOrder.picking_invoice}</b>
                      </div>
                    )}
                    {detailOrder.alasan_batal && (
                      <div className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                        Alasan Batal: {detailOrder.alasan_batal}
                      </div>
                    )}
                  </div>
                </div>

                {/* Items List */}
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <th className="p-2.5">SKU</th>
                        <th className="p-2.5">Produk &amp; Size</th>
                        <th className="p-2.5 text-center">Qty</th>
                        {!isIgLiveFinishedOrCancelled(detailOrder) && <th className="p-2.5">Lokasi Rak</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(detailOrder.items || []).map((it, idx) => {
                        const cleanSku = (it.sku || '').trim().toUpperCase();
                        const master = lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size);
                        const avail = stockMap.get(cleanSku);
                        return (
                          <tr key={idx}>
                            <td className="p-2.5 font-mono font-bold text-slate-900 dark:text-white">
                              {cleanSku || '-'}
                            </td>
                            <td className="p-2.5">
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {master.found ? master.nama_produk : it.nama_produk || '-'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Size: {master.found ? master.size || '-' : it.size || '-'}
                              </div>
                            </td>
                            <td className="p-2.5 text-center font-mono font-black text-slate-900 dark:text-white">
                              {it.qty || 1}
                            </td>
                            {!isIgLiveFinishedOrCancelled(detailOrder) && (
                              <td className="p-2.5 font-mono text-[11px]">
                                {avail && avail.locations.length > 0 ? (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold">
                                    <MapPin className="w-3 h-3" />
                                    {avail.locations.map((l) => `${l.lokasi}[${l.qty}]`).join(', ')}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">{it.lokasi || '-'}</span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2 bg-slate-50/70 dark:bg-slate-800/40">
                <button
                  type="button"
                  onClick={() => {
                    const ord = detailOrder;
                    setDetailOrder(null);
                    handlePrintLabelA6([ord]);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Label A6</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ord = detailOrder;
                    setDetailOrder(null);
                    handleOpenEditModal(ord);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Pesanan</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Grouped Action Sheet Modal (⋯) */}
        {actionSheetOrder && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-2xs p-0 sm:p-4"
            onClick={() => setActionSheetOrder(null)}
          >
            <div
              className="w-full sm:max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div className="min-w-0">
                  <div className="font-mono font-black text-xs text-slate-900 dark:text-white truncate">
                    {actionSheetOrder.no_pesanan}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {actionSheetOrder.nama_pembeli} ({actionSheetOrder.username_ig})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActionSheetOrder(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-2 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    const o = actionSheetOrder;
                    setActionSheetOrder(null);
                    setDetailOrder(o);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-slate-500" />
                  <span>Lihat Detail Lengkap</span>
                </button>

                {(actionSheetOrder.status === 'siap_diproses' ||
                  actionSheetOrder.status === 'menunggu_pembayaran') && (
                  <button
                    type="button"
                    onClick={() => {
                      const o = actionSheetOrder;
                      setActionSheetOrder(null);
                      openProcessBatchForOrders([o]);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Send className="w-4 h-4 text-indigo-600" />
                    <span>Proses Batch &amp; Kunci #Urut</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const o = actionSheetOrder;
                    setActionSheetOrder(null);
                    handlePrintLabelA6([o]);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-slate-500" />
                  <span>Cetak Label Thermal A6</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const o = actionSheetOrder;
                    setActionSheetOrder(null);
                    handleOpenInputResi(o);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <Truck className="w-4 h-4 text-slate-500" />
                  <span>Input / Ubah No. Resi</span>
                </button>

                {actionSheetOrder.status !== 'selesai' && actionSheetOrder.status !== 'batal' && (
                  <button
                    type="button"
                    onClick={() => {
                      const o = actionSheetOrder;
                      setActionSheetOrder(null);
                      handleUpdateStatus(o.id, 'selesai');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-2.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Tandai Selesai</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const o = actionSheetOrder;
                    setActionSheetOrder(null);
                    handleOpenEditModal(o);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <Edit2 className="w-4 h-4 text-slate-500" />
                  <span>Edit Pesanan</span>
                </button>

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                {actionSheetOrder.status !== 'batal' && (
                  <button
                    type="button"
                    onClick={() => {
                      const o = actionSheetOrder;
                      setActionSheetOrder(null);
                      setOrderToCancel(o);
                      setCancelReason('');
                      setIsCancelModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2.5 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4 text-amber-600" />
                    <span>Batalkan Pesanan</span>
                  </button>
                )}

                {userIsAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      const o = actionSheetOrder;
                      setActionSheetOrder(null);
                      setOrderToDelete(o);
                      setIsDeleteModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    <span>Hapus Permanen</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Modal Input / Update No. Resi */}
        {resiModalOrder && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs"
            onClick={() => setResiModalOrder(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Truck className="w-4 h-4 text-indigo-600" />
                  Input No. Resi — {resiModalOrder.no_pesanan}
                </h3>
                <button
                  type="button"
                  onClick={() => setResiModalOrder(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Penerima: <b>{resiModalOrder.nama_pembeli}</b> ({resiModalOrder.ekspedisi}{' '}
                {resiModalOrder.layanan})
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nomor Resi Pengiriman
                </label>
                <input
                  type="text"
                  autoFocus
                  value={resiModalValue}
                  onChange={(e) => setResiModalValue(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveResiModal();
                  }}
                  placeholder="Scan atau ketik nomor resi..."
                  className="w-full px-3 py-2.5 text-sm font-mono font-bold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white uppercase"
                />
              </div>
              {(resiModalOrder.status === 'siap_diproses' || resiModalOrder.status === 'diproses') && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resiModalMarkDikirim}
                    onChange={(e) => setResiModalMarkDikirim(e.target.checked)}
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>Otomatis ubah status menjadi Terkirim setelah resi disimpan</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResiModalOrder(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isSavingResi}
                  onClick={handleSaveResiModal}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {isSavingResi ? 'Menyimpan...' : 'Simpan Resi'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Tambah / Edit Pesanan */}
        {isAddEditModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 w-full max-w-2xl rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xl my-6">
              <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-indigo-600" />
                  {editingOrder ? 'Edit Pesanan IG Live' : 'Tambah Pesanan IG Live'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddEditModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      No. Pesanan
                    </label>
                    <input
                      type="text"
                      value={formNoPesanan}
                      onChange={(e) => setFormNoPesanan(e.target.value)}
                      className="w-full p-2 text-xs font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Username Instagram
                    </label>
                    <input
                      type="text"
                      placeholder="@username"
                      value={formUsernameIg}
                      onChange={(e) => setFormUsernameIg(e.target.value)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Penerima
                    </label>
                    <input
                      type="text"
                      value={formNamaPembeli}
                      onChange={(e) => setFormNamaPembeli(e.target.value)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      No. WhatsApp / Telp
                    </label>
                    <input
                      type="text"
                      placeholder="08xxxxxxxxxx"
                      value={formNoTelp}
                      onChange={(e) => setFormNoTelp(e.target.value)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Alamat Lengkap Pengiriman
                    </label>
                    <textarea
                      rows={2}
                      value={formAlamat}
                      onChange={(e) => setFormAlamat(e.target.value)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Kota / Kabupaten
                    </label>
                    <input
                      type="text"
                      placeholder="Kota..."
                      value={formKota}
                      onChange={(e) => setFormKota(e.target.value)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Ekspedisi
                    </label>
                    <select
                      value={formEkspedisi}
                      onChange={(e) => setFormEkspedisi(e.target.value)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-bold"
                    >
                      <option value="JNE">JNE</option>
                      <option value="Instan">Instan (GoSend / Grab)</option>
                      <option value="Sameday">Sameday</option>
                      <option value="J&T Express">J&amp;T Express</option>
                      <option value="SiCepat">SiCepat</option>
                      <option value="SPX Express">SPX Express</option>
                      <option value="Lainnya">Lainnya</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Layanan
                    </label>
                    <input
                      type="text"
                      value={formLayanan}
                      onChange={(e) => setFormLayanan(e.target.value)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                    <div className="flex gap-1 mt-1">
                      {['REG', 'YES', 'Instant', 'Sameday'].map((lay) => (
                        <button
                          key={lay}
                          type="button"
                          onClick={() => {
                            setFormLayanan(lay);
                            if (lay === 'Instant') setFormEkspedisi('Instan');
                            if (lay === 'Sameday') setFormEkspedisi('Sameday');
                            if (lay === 'YES' || lay === 'REG') setFormEkspedisi('JNE');
                          }}
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                            formLayanan === lay
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {lay}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      No. Resi
                    </label>
                    <input
                      type="text"
                      placeholder="Resi kurir..."
                      value={formNoResi}
                      onChange={(e) => setFormNoResi(e.target.value)}
                      className="w-full p-2 text-xs font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Status Pesanan
                    </label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as IGLiveOrderStatus)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-bold"
                    >
                      <option value="siap_diproses">Siap Diproses</option>
                      <option value="diproses">Sedang Diproses</option>
                      <option value="dikirim">Terkirim</option>
                      <option value="menunggu_pembayaran">Belum Bayar</option>
                      <option value="selesai">Selesai</option>
                      <option value="batal">Batal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Catatan Pesanan
                    </label>
                    <input
                      type="text"
                      placeholder="Catatan pembeli..."
                      value={formCatatan}
                      onChange={(e) => setFormCatatan(e.target.value)}
                      className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-white uppercase tracking-wider">
                      Daftar Produk (Master SKU)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormItems([
                          ...formItems,
                          { sku: '', nama_produk: '', size: '-', qty: 1, lokasi: '-', harga: 0 },
                        ])
                      }
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Item
                    </button>
                  </div>

                  <div className="space-y-2">
                    {formItems.map((it, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-12 gap-2 items-center"
                      >
                        <div className="col-span-4 relative">
                          <label className="text-[10px] text-slate-500 font-bold block mb-0.5">SKU / Cari Produk</label>
                          <input
                            type="text"
                            placeholder="Ketik SKU atau nama/size produk..."
                            value={it.sku}
                            onFocus={() => setFocusedFormItemIdx(idx)}
                            onBlur={() => setTimeout(() => setFocusedFormItemIdx((prev) => (prev === idx ? null : prev)), 180)}
                            onChange={(e) => {
                              setFocusedFormItemIdx(idx);
                              handleItemSkuChange(idx, e.target.value);
                            }}
                            className="w-full p-1.5 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                          />
                          {focusedFormItemIdx === idx &&
                            it.sku.trim().length >= 2 &&
                            (() => {
                              const suggestions = rankProductPartialMatches(
                                it.sku,
                                productCatalog,
                                (p) => ({
                                  sku: p.k || (p as any).sku || '',
                                  name: p.p || (p as any).nama_produk || p.n || '',
                                  size: p.s || (p as any).size || '',
                                  color: (p as any).warna || (p as any).color || '',
                                  category: p.category || (p as any).kategori || '',
                                  location: p.lokasi || '',
                                }),
                                10
                              );
                              if (suggestions.length === 0) return null;
                              const exactMatch =
                                suggestions.length === 1 &&
                                String(suggestions[0].k || '').toUpperCase() === it.sku.trim().toUpperCase();
                              if (exactMatch) return null;
                              return (
                                <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-48 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
                                  {suggestions.map((prod) => {
                                    const pSku = String(prod.k || (prod as any).sku || '').trim().toUpperCase();
                                    const pName = String(prod.p || (prod as any).nama_produk || prod.n || pSku);
                                    const pSize = String(prod.s || (prod as any).size || '');
                                    return (
                                      <button
                                        key={pSku}
                                        type="button"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          handleItemSkuChange(idx, pSku);
                                          setFocusedFormItemIdx(null);
                                        }}
                                        className="w-full px-2.5 py-1.5 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer flex items-center justify-between gap-2"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400 truncate">
                                            {pSku}
                                          </div>
                                          <div className="text-[11px] text-slate-700 dark:text-slate-200 truncate">
                                            {pName}
                                          </div>
                                        </div>
                                        {pSize && pSize !== '-' && (
                                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                            {pSize}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                        </div>
                        <div className="col-span-4">
                          <label className="text-[10px] text-slate-500 font-bold block mb-0.5">
                            Nama Produk Master
                          </label>
                          <input
                            type="text"
                            value={it.nama_produk}
                            onChange={(e) => {
                              const updated = [...formItems];
                              updated[idx].nama_produk = e.target.value;
                              setFormItems(updated);
                            }}
                            className="w-full p-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="text-[10px] text-slate-500 font-bold block mb-0.5">
                            Size &amp; Rak
                          </label>
                          <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                            {it.size} | {it.lokasi}
                          </div>
                        </div>
                        <div className="col-span-1">
                          <label className="text-[10px] text-slate-500 font-bold block mb-0.5">Qty</label>
                          <NumberInput
                            min={1}
                            value={it.qty}
                            selectOnFocus
                            onValueChange={(val) => {
                              const updated = [...formItems];
                              updated[idx].qty = Math.max(1, val);
                              setFormItems(updated);
                            }}
                            className="w-full p-1.5 text-xs text-center font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                          />
                        </div>
                        <div className="col-span-1 text-center">
                          <button
                            type="button"
                            onClick={() => setFormItems(formItems.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddEditModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveOrder}
                  className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer"
                >
                  {editingOrder ? 'Simpan Perubahan' : 'Buat Pesanan'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Batal Pesanan */}
        {isCancelModalOpen && orderToCancel && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs">
            <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xl">
              <h3 className="text-base font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2 mb-2">
                <XCircle className="w-5 h-5" />
                Batalkan Pesanan {orderToCancel.no_pesanan}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mb-3">
                Masukkan alasan pembatalan pesanan untuk <strong>{orderToCancel.nama_pembeli}</strong> (
                {orderToCancel.username_ig}).
              </p>
              <textarea
                rows={3}
                placeholder="Contoh: Pembeli membatalkan / transfer belum masuk / ganti size..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full p-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCancelModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Kembali
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCancel}
                  className="px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-xs cursor-pointer"
                >
                  Konfirmasi Batal
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Hapus Permanen */}
        {isDeleteModalOpen && orderToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs">
            <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xl">
              <h3 className="text-base font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2 mb-2">
                <Trash2 className="w-5 h-5" />
                Hapus Pesanan Permanen
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
                Hapus pesanan <strong>{orderToDelete.no_pesanan}</strong> ({orderToDelete.nama_pembeli}) secara
                permanen dari sistem?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-xs cursor-pointer"
                >
                  Hapus Sekarang
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Bulk Update Resi */}
        <BulkUpdateResiIgLiveModal
          isOpen={isBulkUpdateResiModalOpen}
          onClose={() => setIsBulkUpdateResiModalOpen(false)}
          orders={orders}
          onSaveBatch={handleBulkUpdateResiSuccess}
          onShowToast={onShowToast}
        />

        {/* Modal Import Pesanan dari Sheet */}
        <ImportPesananIgLiveModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onSaveBatch={handleImportOrders}
          onShowToast={onShowToast}
        />
      </div>

      {/* Floating Print Bar (Mobile-friendly trigger & dismiss) */}
      {printPayload && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 bg-slate-900 text-white p-3.5 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-slate-700 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">
                {printPayload.mode === 'labelA6'
                  ? `Siap Cetak Label A6 IG Live (${printPayload.orders.length} Paket)`
                  : printPayload.mode === 'checklistA4'
                  ? `Siap Cetak Lembar Ceklis Admin A4 (${printPayload.plannedOrders?.length || printPayload.orders.length} Pesanan)`
                  : `Siap Cetak SJ Picking A4 ber-QR #OUT (${printPayload.blocks?.length || 1} Kurir)`}
              </div>
              <div className="text-[10px] text-slate-300 truncate">
                Tekan Cetak jika dialog belum muncul otomatis
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>
            <button
              type="button"
              onClick={() => setPrintPayload(null)}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl cursor-pointer"
              title="Tutup mode cetak"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PRINT AREA (Hidden on Screen, Visible in @media print) */}
      {/* ========================================================================= */}
      {isTabActive && printPayload && (
        <style>{`
          @media print {
            html, body {
              background: #ffffff !important;
              margin: 0 !important;
              padding: 0 !important;
              height: auto !important;
              overflow: visible !important;
            }
            body * {
              visibility: hidden;
            }
            #iglive-print-area,
            #iglive-print-area * {
              visibility: visible !important;
            }
            #iglive-print-area {
              display: block !important;
              position: absolute !important;
              left: 0 !important;
              top: 0 !important;
              width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              color: #000000 !important;
              z-index: 9999999 !important;
            }
            .fixed, [class*="fixed"], .overflow-y-auto, .overflow-hidden, [class*="overflow-"] {
              position: static !important;
              overflow: visible !important;
              max-height: none !important;
              height: auto !important;
              inset: auto !important;
              transform: none !important;
              box-shadow: none !important;
              border: none !important;
              background: transparent !important;
            }
            header, nav, aside, footer, [role="navigation"], .no-print, .print\\:hidden, [class*="print:hidden"], button {
              display: none !important;
              height: 0 !important;
              margin: 0 !important;
              padding: 0 !important;
              overflow: hidden !important;
            }
            @page {
              size: ${printPayload.mode === 'labelA6' ? '100mm 150mm' : 'A4 portrait'};
              margin: ${printPayload.mode === 'labelA6' ? '0mm' : '10mm 8mm'};
            }
            @page wms-a4-page {
              size: A4 portrait;
              margin: 10mm 8mm;
            }
            .wms-a4-print-root {
              page: wms-a4-page;
              width: 100% !important;
              max-width: none !important;
              margin: 0 !important;
              padding: 0 !important;
            }
            .wms-a4-print-root table {
              border-collapse: collapse !important;
              width: 100% !important;
            }
            .wms-a4-print-root thead {
              display: table-header-group !important;
            }
            .wms-a4-print-root tr {
              break-inside: avoid !important;
              page-break-inside: avoid !important;
            }
            .wms-a4-print-root tbody.wms-order-keep-together {
              break-inside: avoid !important;
              page-break-inside: avoid !important;
            }
            .wms-a4-print-root .wms-print-page-break {
              break-before: page !important;
              page-break-before: always !important;
            }
          }
        `}</style>
      )}

      {/* A. Print Label Pengiriman Thermal A6 (100mm x 150mm) */}
      {printPayload?.mode === 'labelA6' && (
        <div id="iglive-print-area" className="hidden print:block bg-white w-full text-black p-0 m-0">
          {printPayload.orders.map((order, oIdx) => {
            const storeBrand = getFormalStoreBrandName('Store IG Live');
            const qrKey = order.no_pesanan || order.id;
            const qrDataUrl = printPayload.qrMap[qrKey] || '';
            const totalQty = (order.items || []).reduce((acc, it) => acc + (Number(it.qty) || 1), 0);
            const courierLabel = [order.ekspedisi, order.layanan].filter(Boolean).join(' ') || 'JNE REG';

            return (
              <div
                key={order.id || oIdx}
                className="page-break w-full h-[148mm] max-h-[148mm] box-border bg-white relative flex flex-col justify-between overflow-hidden"
                style={{
                  pageBreakAfter: oIdx < printPayload.orders.length - 1 ? 'always' : 'auto',
                  breakAfter: oIdx < printPayload.orders.length - 1 ? 'page' : 'auto',
                  pageBreakInside: 'avoid',
                  breakInside: 'avoid',
                }}
              >
                <div className="w-full h-full border-[2px] border-black flex flex-col bg-white box-border text-black overflow-hidden">
                  <div className="flex flex-col shrink-0">
                    {/* Header Label */}
                    <div className="border-b-[2px] border-black px-3 py-2 bg-gray-50 flex justify-between items-center break-inside-avoid">
                      <div className="text-xl font-black tracking-widest uppercase leading-none text-black flex items-center gap-2">
                        <img
                          src="/logo.svg"
                          alt="CHOCOCHIPS"
                          referrerPolicy="no-referrer"
                          className="h-7 object-contain block"
                          onError={(e) => (e.currentTarget.style.display = 'none')}
                        />
                        {order.daily_seq_no && (
                          <span className="border-[2px] border-black px-1.5 py-0.5 text-sm font-mono font-black">
                            #{order.daily_seq_no}
                          </span>
                        )}
                      </div>
                      <div className="text-lg font-black tracking-wider uppercase leading-none text-black">
                        {courierLabel}
                      </div>
                    </div>

                    {/* Penerima & Pengirim + QR */}
                    <div className="flex border-b-[2px] border-black bg-white break-inside-avoid">
                      <div className="flex-1 flex flex-col border-r-[2px] border-black min-w-0">
                        <div className="p-3 border-b-[2px] border-black flex-1">
                          <div className="text-[11px] font-black uppercase text-gray-600 mb-1">
                            Kepada / Penerima:
                          </div>
                          <div className="text-[18px] font-black uppercase mb-1 leading-tight text-black">
                            {order.nama_pembeli || '-'}
                          </div>
                          {order.no_telp && (
                            <div className="text-[14px] font-black font-mono text-black mb-1.5 leading-none">
                              {order.no_telp}
                            </div>
                          )}
                          <div className="text-[13px] font-bold leading-snug whitespace-pre-wrap text-black">
                            {order.alamat_lengkap || '-'}
                            {order.kota_kabupaten
                              ? `\n${order.kota_kabupaten}${order.kode_pos ? ` (${order.kode_pos})` : ''}`
                              : ''}
                          </div>
                          {order.catatan && (
                            <div className="mt-2 pt-1.5 border-t border-dashed border-gray-300">
                              <span className="text-[10px] font-black uppercase text-gray-500 mr-1">
                                NOTE:
                              </span>
                              <span className="text-[12px] font-bold text-black whitespace-pre-wrap">
                                {order.catatan}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="p-2.5 flex items-center justify-between gap-2 shrink-0 bg-white">
                          <div className="flex-1">
                            <div className="text-[9px] font-black uppercase text-gray-600 mb-0.5">
                              Dari / Pengirim:
                            </div>
                            <div className="text-[12px] font-black uppercase text-black leading-tight">
                              {storeBrand || 'CHOCOCHIPS — STORE IG LIVE'}
                            </div>
                          </div>
                          {order.username_ig && (
                            <div className="px-2 border-l border-gray-300">
                              <div className="text-[9px] font-black uppercase text-gray-600 mb-0.5">
                                Akun IG:
                              </div>
                              <div className="text-[11px] font-bold text-gray-800 leading-tight">
                                {order.username_ig}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="w-[110px] p-2 flex flex-col items-center justify-center shrink-0">
                        {qrDataUrl && (
                          <img
                            src={qrDataUrl}
                            alt="QR Code"
                            className="w-[75px] h-[75px] block object-contain mb-1.5"
                          />
                        )}
                        <div className="text-[10px] font-black text-center break-all mb-0.5 text-black leading-tight font-mono">
                          {order.no_pesanan}
                        </div>
                        {order.no_resi && order.no_resi !== '-' && (
                          <div className="text-[9px] font-bold text-center break-all text-neutral-600 leading-tight mt-0.5 font-mono">
                            Resi: {order.no_resi}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Warning Box */}
                    <div className="border-b-[2px] border-black py-1.5 px-2 bg-gray-100 flex items-center justify-center text-center break-inside-avoid">
                      <div className="text-[8.5px] font-black text-black tracking-wide uppercase leading-tight">
                        PERHATIAN: JANGAN DITERIMA JIKA KONDISI PAKET RUSAK ATAU SEGEL TERBUKA &bull; MOHON DOKUMENTASIKAN UNBOXING PAKET UNTUK KLAIM KOMPLAIN
                      </div>
                    </div>
                  </div>

                  {/* Items Table */}
                  <div className="p-3 bg-white flex-1 flex flex-col">
                    <div className="text-[12px] font-black uppercase text-gray-600 border-b border-black pb-1 mb-1.5">
                      ISI PRODUK PESANAN
                    </div>
                    <div className="flex-1">
                      <table className="w-full border-collapse text-[12px]">
                        <thead>
                          <tr className="border-b border-dashed border-black">
                            <th className="text-left py-1 w-[5%] font-bold">No.</th>
                            <th className="text-left py-1 w-[50%] font-bold">Nama Produk</th>
                            <th className="text-left py-1 w-[15%] font-bold">Size</th>
                            <th className="text-left py-1 w-[20%] font-bold">SKU</th>
                            <th className="text-center py-1 w-[10%] font-bold">Qty</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(order.items || []).map((it, itIdx) => {
                            const lookup = lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size);
                            const cleanName = lookup.found ? lookup.nama_produk : it.nama_produk || '-';
                            const size = lookup.found
                              ? lookup.size || '-'
                              : it.size && it.size !== '-' && it.size.toLowerCase() !== 'default'
                              ? it.size
                              : '-';
                            return (
                              <tr key={itIdx} className="border-b border-dashed border-black">
                                <td className="py-1 align-top">{itIdx + 1}.</td>
                                <td className="py-1 align-top leading-snug line-clamp-2 pr-1">{cleanName}</td>
                                <td className="py-1 align-top">{size}</td>
                                <td className="py-1 align-top font-mono">{it.sku || ''}</td>
                                <td className="py-1 align-top text-center font-bold">{it.qty || 1}</td>
                              </tr>
                            );
                          })}
                          <tr>
                            <td colSpan={4} className="text-right py-1 pr-2 font-bold uppercase">
                              Total Item
                            </td>
                            <td className="text-center py-1 font-bold text-[14px]">{totalQty}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* B. Format A4 #1: Lembar Ceklis Admin & QC Packing IG Live */}
      {printPayload?.mode === 'checklistA4' && (
        <div id="iglive-print-area" className="hidden print:block bg-white w-full text-black wms-a4-print-root text-[9.5px]">
          {(() => {
            const plannedList = printPayload.plannedOrders || [];
            const seqDateStr = printPayload.seqDate || defaultSeqDate.todayStr;
            const todayStr = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
            const totalOrders = plannedList.length;
            const totalPcs = plannedList.reduce(
              (acc, p) => acc + (p.order.items || []).reduce((s, it) => s + (Number(it.qty) || 1), 0),
              0
            );

            const grouped = new Map<IGLiveCourierGroup, IGLivePlannedOrderWithSeq[]>();
            for (const g of IGLIVE_COURIER_GROUP_ORDER) {
              const subset = plannedList
                .filter((p) => p.courierGroup === g)
                .sort((a, b) => a.seqNo - b.seqNo);
              if (subset.length > 0) grouped.set(g, subset);
            }

            return (
              <>
                {Array.from(grouped.entries()).map(([group, groupOrders], gIdx) => {
                  const batchIds = Array.from(
                    new Set(groupOrders.map((p) => p.order.batch_id).filter(Boolean))
                  ).join(', ');
                  const headerCourierStyle = getCourierPrintColorStyle(group, IGLIVE_COURIER_GROUP_LABELS[group]);
                  return (
                    <div key={group} className={gIdx > 0 ? 'wms-print-page-break' : ''}>
                      <table className="w-full border-collapse text-[9px]">
                        <thead>
                          <tr>
                            <th
                              colSpan={10}
                              style={{
                                border: 'none',
                                padding: '0 0 6px 0',
                                backgroundColor: '#ffffff',
                                textAlign: 'left',
                                fontWeight: 'normal',
                              }}
                            >
                              <div className="border-b-2 border-black pb-1.5 mb-1.5 flex justify-between items-start">
                                <div>
                                  <h1 className="text-base font-black tracking-tight uppercase leading-tight">
                                    LEMBAR CEKLIS PESANAN IG LIVE —{' '}
                                    <span style={headerCourierStyle}>
                                      {IGLIVE_COURIER_GROUP_LABELS[group].toUpperCase()}
                                    </span>
                                  </h1>
                                  <div className="text-[9.5px] text-black mt-0.5">
                                    Tanggal Urutan: <b>{seqDateStr}</b> · Total Semua Kurir: <b>{totalOrders} pesanan ({totalPcs} pcs)</b> · Dicetak: {todayStr} · Operator: {actorName}
                                  </div>
                                </div>
                                <div className="text-right text-[9.5px] font-mono font-semibold shrink-0">
                                  <div>Paraf Admin QC: _______________</div>
                                </div>
                              </div>
                              <div
                                className="px-2 py-1 text-[9.5px] font-black uppercase flex justify-between items-center border border-black"
                                style={{
                                  backgroundColor: '#f1f5f9',
                                  WebkitPrintColorAdjust: 'exact',
                                  printColorAdjust: 'exact',
                                }}
                              >
                                <span style={headerCourierStyle}>
                                  KELOMPOK KURIR: {IGLIVE_COURIER_GROUP_LABELS[group]} ({groupOrders.length} PESANAN)
                                </span>
                                <span className="font-mono text-[9px] text-black">
                                  BATCH: {batchIds || '-'} &bull; #{groupOrders[0]?.seqNo}&ndash;#
                                  {groupOrders[groupOrders.length - 1]?.seqNo}
                                </span>
                              </div>
                            </th>
                          </tr>
                          <tr
                            style={{
                              backgroundColor: '#e5e7eb',
                              WebkitPrintColorAdjust: 'exact',
                              printColorAdjust: 'exact',
                            }}
                          >
                            <th className="border border-black p-1 text-center font-black w-[5%]">#Urut</th>
                            <th className="border border-black p-1 text-left font-black w-[10%]">Ekspedisi</th>
                            <th className="border border-black p-1 text-left font-black w-[14%]">
                              No. Pesanan &amp; Resi
                            </th>
                            <th className="border border-black p-1 text-left font-black w-[12%]">Customer</th>
                            <th className="border border-black p-1 text-left font-black w-[12%]">SKU</th>
                            <th className="border border-black p-1 text-left font-black w-[21%]">
                              Nama Produk &amp; Size
                            </th>
                            <th className="border border-black p-1 text-center font-black w-[4%]">Qty</th>
                            <th className="border border-black p-1 text-center font-black w-[9%]">Rak</th>
                            <th className="border border-black p-1 text-center font-black w-[4%]">Cek</th>
                            <th className="border border-black p-1 text-left font-black w-[9%]">Catatan</th>
                          </tr>
                        </thead>
                        {groupOrders.map((planned, orderIdx) => {
                          const order = planned.order;
                          const items = order.items && order.items.length > 0 ? order.items : [];
                          const rowCount = Math.max(1, items.length);
                          const hideLoc = isIgLiveFinishedOrCancelled(order);
                          const courierText = [order.ekspedisi, order.layanan].filter(Boolean).join(' ') || IGLIVE_COURIER_GROUP_LABELS[group];
                          const courierStyle = getCourierPrintColorStyle(group, courierText);
                          const hasMoreOrders = orderIdx < groupOrders.length - 1;

                          return (
                            <tbody
                              key={`${order.no_pesanan}-${orderIdx}`}
                              className={rowCount <= 8 ? 'wms-order-keep-together' : undefined}
                            >
                              {items.map((item, itemIdx) => {
                                const cleanSku = (item.sku || '').trim().toUpperCase();
                                const lookup = lookupProductBySku(
                                  cleanSku,
                                  productCatalog,
                                  item.nama_produk,
                                  item.size
                                );
                                const cleanName = lookup.found ? lookup.nama_produk : item.nama_produk || cleanSku;
                                const cleanSize = lookup.found ? lookup.size || '-' : item.size || '-';
                                const avail = stockMap.get(cleanSku);
                                const innerTopBorder =
                                  itemIdx > 0 ? 'border-t border-t-slate-400' : 'border-t border-t-black';
                                const innerBottomBorder =
                                  itemIdx < rowCount - 1 ? 'border-b border-b-slate-400' : 'border-b border-b-black';

                                return (
                                  <tr key={`${order.no_pesanan}-${itemIdx}`}>
                                    {itemIdx === 0 && (
                                      <>
                                        <td
                                          rowSpan={rowCount}
                                          className="border border-black p-1 text-center align-top font-mono font-black text-[10.5px] bg-gray-50"
                                        >
                                          #{planned.seqNo}
                                        </td>
                                        <td rowSpan={rowCount} className="border border-black p-1 align-top text-[8.5px] leading-snug break-words">
                                          <span style={courierStyle}>{courierText}</span>
                                        </td>
                                        <td rowSpan={rowCount} className="border border-black p-1 align-top font-mono">
                                          <div className="font-black text-[9px] break-all">{order.no_pesanan}</div>
                                          {order.no_resi && order.no_resi !== '-' && (
                                            <div className="text-[8px] text-slate-700 break-all">{order.no_resi}</div>
                                          )}
                                          {order.username_ig && (
                                            <div className="font-sans font-semibold text-[8px] text-gray-700">
                                              {order.username_ig}
                                            </div>
                                          )}
                                        </td>
                                        <td rowSpan={rowCount} className="border border-black p-1 align-top">
                                          <div className="font-bold text-[8.5px]">{order.nama_pembeli}</div>
                                          {order.no_telp && (
                                            <div className="font-mono text-[8px] text-gray-700">{order.no_telp}</div>
                                          )}
                                        </td>
                                      </>
                                    )}
                                    <td className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 align-top font-mono font-bold text-[8.5px]`}>
                                      {cleanSku || '-'}
                                    </td>
                                    <td className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 align-top`}>
                                      <div className="font-semibold text-[8.5px] leading-snug">
                                        {cleanName} {cleanSize && cleanSize !== '-' ? `(${cleanSize})` : ''}
                                      </div>
                                    </td>
                                    <td className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 text-center align-top font-mono font-black text-[9.5px]`}>
                                      {item.qty || 1}
                                    </td>
                                    <td className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 text-center align-top font-mono text-[8.5px]`}>
                                      {hideLoc ? (
                                        '-'
                                      ) : (() => {
                                        const reqQty = Number(item.qty) || 1;
                                        const fallbackLocText =
                                          avail && avail.locations.length > 0
                                            ? avail.locations.map((l) => `${l.lokasi}[${l.qty}]`).join(', ')
                                            : item.lokasi || '-';
                                        const isEmptyLoc =
                                          avail
                                            ? avail.warehouseTotalQty === 0 || avail.locations.length === 0
                                            : !item.lokasi ||
                                              item.lokasi === '-' ||
                                              item.lokasi.trim().toUpperCase() === 'KOSONG';
                                        const resolvedStores = resolveDisplayStoreStocksForItem({
                                          sku: cleanSku,
                                          reqQty,
                                          avail,
                                          lokasiLabel: item.lokasi || '-',
                                          setup: fulfilmentSetup,
                                          productCatalog,
                                        });
                                        const storeFallback =
                                          resolvedStores.length > 0
                                            ? `Store: ${resolvedStores.map((s) => `${s.store} [${s.qty}]`).join(', ')}`
                                            : '';
                                        return (
                                          <>
                                            {avail && avail.locations.length > 0 ? (
                                              <span className="font-black">{fallbackLocText}</span>
                                            ) : (
                                              <span
                                                style={
                                                  isEmptyLoc
                                                    ? {
                                                        color: '#dc2626',
                                                        fontWeight: 700,
                                                        WebkitPrintColorAdjust: 'exact',
                                                        printColorAdjust: 'exact',
                                                      }
                                                    : undefined
                                                }
                                              >
                                                {isEmptyLoc ? 'KOSONG' : fallbackLocText}
                                              </span>
                                            )}
                                            {storeFallback && (
                                              <div
                                                className="text-[7.5px] font-bold mt-0.5 leading-tight"
                                                style={{
                                                  color: '#dc2626',
                                                  fontWeight: 700,
                                                  WebkitPrintColorAdjust: 'exact',
                                                  printColorAdjust: 'exact',
                                                }}
                                              >
                                                {storeFallback}
                                              </div>
                                            )}
                                          </>
                                        );
                                      })()}
                                    </td>
                                    <td className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 text-center align-middle`}>
                                      <div className="w-3.5 h-3.5 border border-black mx-auto" />
                                    </td>
                                    {itemIdx === 0 && (
                                      <td rowSpan={rowCount} className="border border-black p-1 align-top text-[7.5px] text-gray-700">
                                        {order.catatan || '-'}
                                      </td>
                                    )}
                                  </tr>
                                );
                              })}
                              {hasMoreOrders && (
                                <tr>
                                  <td
                                    colSpan={10}
                                    style={{
                                      height: '5px',
                                      padding: 0,
                                      backgroundColor: '#e2e8f0',
                                      borderTop: '1px solid #000000',
                                      borderBottom: '1px solid #000000',
                                      borderLeft: '1px solid #000000',
                                      borderRight: '1px solid #000000',
                                      WebkitPrintColorAdjust: 'exact',
                                      printColorAdjust: 'exact',
                                    }}
                                  />
                                </tr>
                              )}
                            </tbody>
                          );
                        })}
                      </table>
                    </div>
                  );
                })}
              </>
            );
          })()}
        </div>
      )}

      {/* C. Format A4 #2 (Opsional): SURAT JALAN (SJ) PICKING GUDANG ber-QR #OUT [invoice_picking] */}
      {printPayload?.mode === 'pickingSjA4' && (
        <div id="iglive-print-area" className="hidden print:block bg-white w-full text-black p-0 m-0">
          {(printPayload.blocks || []).map((block, bIdx) => {
            const printStockMap =
              printPayload.stockMapByBatch?.get(block.batchNoSj) || printPayload.stockMapOverride || stockMap;
            const invCode =
              printPayload.invoiceMap?.get(block.courierGroup) ||
              printPayload.invoiceMap?.get(block.batchNoSj) ||
              block.plannedOrders.find((p) => p.order.picking_invoice)?.order.picking_invoice ||
              block.batchNoSj;
            const qrDataUrl = printPayload.qrMap[block.courierGroup] || '';
            const todayStr = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
            const sortedItems = sortPickingItemsByLocationPriority(
              block.pickingItems,
              (it) => printStockMap.get(it.sku)?.primaryLokasi || '-'
            );
            const totalPcs = sortedItems.reduce((s, it) => s + it.qty_req, 0);

            return (
              <div
                key={`${block.batchNoSj}-${bIdx}`}
                className="page-break bg-white w-full text-black p-2 max-w-[850px] mx-auto text-[9.5px]"
                style={{
                  pageBreakAfter: bIdx < (printPayload.blocks?.length || 1) - 1 ? 'always' : 'auto',
                  breakAfter: bIdx < (printPayload.blocks?.length || 1) - 1 ? 'page' : 'auto',
                }}
              >
                {/* Header SJ Picking dengan QR #OUT [invoice_picking] */}
                <div className="border-b-2 border-black pb-2 mb-3 flex justify-between items-start gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="bg-black text-white px-2 py-0.5 text-[10px] font-black uppercase">
                        SURAT JALAN (SJ) PICKING IG LIVE
                      </span>
                      <span className="font-mono font-black text-xs border border-black px-2 py-0.5">
                        {IGLIVE_COURIER_GROUP_LABELS[block.courierGroup]}
                      </span>
                    </div>
                    <h1 className="text-base font-black tracking-tight uppercase mt-1 font-mono">
                      INVOICE PICKING: {invCode}
                    </h1>
                    <div className="text-[9.5px] text-gray-700 mt-0.5">
                      Batch: <b className="font-mono">{block.batchNoSj}</b> &bull; No. Urut Pesanan:{' '}
                      <b className="font-mono">
                        #{block.seqStart}
                        {block.seqEnd !== block.seqStart ? `–#${block.seqEnd}` : ''}
                      </b>{' '}
                      &bull; Tgl Cetak: {todayStr}
                    </div>
                    <div className="text-[9px] text-gray-600 mt-0.5">
                      Diurutkan berdasarkan jalur prioritas rak gudang (P1 Warehouse &rarr; P2 Kolian &rarr; P3 Blok F). Scan QR kanan atas untuk korelasi <b>#OUT {invCode}</b>.
                    </div>
                  </div>

                  {/* QR Box #OUT [invoice_picking] */}
                  <div className="border-2 border-black p-1.5 flex flex-col items-center justify-center shrink-0 bg-white w-[125px]">
                    {qrDataUrl && (
                      <img
                        src={qrDataUrl}
                        alt={`#OUT ${invCode}`}
                        className="w-[84px] h-[84px] object-contain block"
                      />
                    )}
                    <div className="text-[8.5px] font-mono font-black text-center mt-1 leading-tight break-all">
                      #OUT {invCode}
                    </div>
                  </div>
                </div>

                {/* Summary Strip */}
                <div className="flex justify-between items-center text-[10px] mb-2.5 bg-gray-100 p-2 border border-gray-300 rounded font-mono">
                  <div>
                    <b>Pesanan:</b> {block.plannedOrders.length} Order
                  </div>
                  <div>
                    <b>SKU Unik:</b> {sortedItems.length} SKU
                  </div>
                  <div>
                    <b>Total Picking:</b> {totalPcs} Pcs
                  </div>
                  <div>
                    <b>Admin:</b> {actorName}
                  </div>
                  <div>
                    <b>Picker:</b> ________________
                  </div>
                </div>

                {/* Aggregated Picking Table sorted by Rack Priority */}
                <table className="w-full border-collapse text-[9.5px]">
                  <thead>
                    <tr className="bg-gray-200">
                      <th className="border border-black p-1.5 text-center font-black w-[5%]">No</th>
                      <th className="border border-black p-1.5 text-left font-black w-[20%]">
                        Lokasi Rak (Stok)
                      </th>
                      <th className="border border-black p-1.5 text-left font-black w-[16%]">SKU</th>
                      <th className="border border-black p-1.5 text-left font-black w-[28%]">
                        Nama Produk &amp; Size
                      </th>
                      <th className="border border-black p-1.5 text-center font-black w-[7%]">Qty</th>
                      <th className="border border-black p-1.5 text-left font-black w-[18%]">
                        Ref #Urut &amp; Order
                      </th>
                      <th className="border border-black p-1.5 text-center font-black w-[6%]">Pick</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedItems.map((it, idx) => {
                      const avail = printStockMap.get(it.sku);
                      const lokasiString =
                        avail && avail.locations.length > 0
                          ? avail.locations.map((l) => `${l.lokasi}[${l.qty}]`).join(', ')
                          : '-';
                      const storeFallback =
                        avail && avail.warehouseTotalQty < it.qty_req && avail.storeStocks.length > 0
                          ? `Stok Toko: ${avail.storeStocks.map((s) => `${s.store}[${s.qty}]`).join(', ')}`
                          : '';
                      return (
                        <tr key={`${it.sku}-${idx}`}>
                          <td className="border border-black p-1.5 text-center font-mono font-bold">
                            {idx + 1}
                          </td>
                          <td className="border border-black p-1.5 font-mono font-black text-[10px] bg-gray-50">
                            <div>{lokasiString}</div>
                            {storeFallback && (
                              <div className="text-[8px] font-bold text-gray-600 mt-0.5">{storeFallback}</div>
                            )}
                          </td>
                          <td className="border border-black p-1.5 font-mono font-bold">{it.sku}</td>
                          <td className="border border-black p-1.5">
                            <div className="font-semibold">
                              {it.nama_produk} {it.size && it.size !== '-' ? `(${it.size})` : ''}
                            </div>
                          </td>
                          <td className="border border-black p-1.5 text-center font-mono font-black text-xs">
                            {it.qty_req}
                          </td>
                          <td className="border border-black p-1.5 font-mono text-[8.5px]">
                            {it.orderSeqNos.map((n) => `#${n}`).join(', ')}
                          </td>
                          <td className="border border-black p-1.5 text-center align-middle">
                            <div className="w-4 h-4 border border-black mx-auto" />
                          </td>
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
    </div>
  );
};
