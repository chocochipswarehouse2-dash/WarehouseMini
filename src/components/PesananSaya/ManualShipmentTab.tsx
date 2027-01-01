import React, { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import { NumberInput } from '../common/NumberInput';
import { PageInfoButton } from '../common/PageInfoButton';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import { FormSegmentedControl } from '../common/FormSegmentedControl';
import { ResponsiveSelect, type ResponsiveSelectOption } from '../common/ResponsiveSelect';
import {
  Package, PackageCheck, Search, Plus, Trash2, Send, RefreshCw, Printer, AlertTriangle, AlertCircle, Check, CheckCircle2, FileText, ChevronDown, QrCode, ShoppingBag, X, MapPin, Truck, History, Calendar, User, ArrowLeft, Copy, Clock, MessageCircle, MessageSquare, ExternalLink, Store, FileCheck, Layers, AlertOctagon, RotateCcw, Ban, SendHorizonal, Scissors, Sparkles, Camera, Image as ImageIcon, Upload, Eye, Loader2, Mail, Filter, Cog, Play, CheckSquare, Building2, LayoutGrid, Table, GitFork, ShieldAlert, HelpCircle, ArrowUpDown, MoreHorizontal
} from 'lucide-react';
import { AlterationCameraModal } from './AlterationCameraModal';
import { PhotoLightboxModal } from './PhotoLightboxModal';
import { CancelOrderModal } from './CancelOrderModal';
import { OrderActionSheet } from './OrderActionSheet';
import { OrderDetailModal } from './OrderDetailModal';
import { RekapOrderViews } from './RekapOrderViews';
import { RekapToolbar } from './RekapToolbar';
import { useWorkspacePane } from '../../contexts/WorkspacePaneContext';
import {
  WMS_SPLIT_SEARCH_PESANAN_EVENT,
  SplitSearchPesananPayload,
  dispatchSplitFillJneDesc,
} from '../../utils/splitPaneBridge';
import { ManualProcessBatchModal } from './ManualProcessBatchModal';
import { ManualReprintBatchModal, ManualReprintDocType } from './ManualReprintBatchModal';
import { compressImage } from '../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import { triggerOrderEmailNotifications } from '../../services/emailService';
import { ProductItem, UserSession, ManualShipmentOrder, ManualShipmentItem, ManualCourierGroup } from '../../types';
import { canAccessPickingObstacles, hasPermission, isNonStoreChocoAccount, isStoreAccountSession, isSuperadmin } from '../../services/permissions';
import { PhysicalScanInput } from '../PhysicalScanInput';
import { AlterationRepairTab } from './AlterationRepairTab';
import { StoreServicesHubTab, StoreServiceSubTab } from './StoreServices/StoreServicesHubTab';
import { AlterationRepairReceiptModal } from './AlterationRepairReceiptModal';
import { SuratJalanAlterReceiptModal } from './SuratJalanAlterReceiptModal';
import { WaStoreNoticeModal } from './WaStoreNoticeModal';
import { AlterationActionModal, AlterationActionType } from './AlterationActionModal';
import { BulkUpdateResiModal } from './BulkUpdateResiModal';
import { BulkUpdateSjModal } from './BulkUpdateSjModal';
import { SopPresentationModal } from './SopPresentationModal';
import { StoreHelpModal } from './StoreHelpModal';
import { SuperadminKnowledgeHubModal } from './SuperadminKnowledgeHubModal';
import { fetchStoreHelpTickets } from '../../services/storeHelpService';
import { isRealAlterItem, hasRealAlterItems, getRealAlterItems, hasValidArData, isStandaloneArOrder, isOrderDeliveryFulfilled, orderNeedsResi, isKirimKeStoreOrder, isExternalCourier, getItemAlterationSummary, getOrderAlterationPhotos, getHighResPhotoUrl } from '../../utils/alterationUtils';
import {
  fetchOutlets,
  fetchManualShipments,
  fetchManualShipmentByOrderId,
  invalidateManualShipmentsCache,
  submitManualShipment,
  updateShipmentStatus,
  updateShipmentResi,
  deleteManualShipment,
  fetchJasaKirimList,
  editManualShipment,
  updateItemSjDealpos,
  bulkUpdateOrderSjDealpos,
  markItemSoldAndProcess,
  restoreSoldItem,
  restoreCancelledOrder,
  updateJadwalKirimStore,
  updateOrderPrintStatus,
  getFullStoreName,
  isSameStore,
  isStoreOrOutletName,
  resolveAssignedStoreForSession,
  getValidPersonPicName,
  DEFAULT_OUTLETS,
  OutletItem,
  getStoreContact,
  resolveOrderFulfillmentStores,
  isMarketplaceFulfillmentItem,
  syncAutoPickingTaskForManualOrder,
  removePendingAutoPickingTask,
  MANUAL_COURIER_GROUP_LABELS,
  classifyManualCourierGroup,
  getManualDefaultSeqDate,
  sortManualOrdersForProcessing,
  getNextManualDailySeqStart,
  buildManualPlannedCourierBlocks,
  assignOrReuseManualBatchMetadata,
  ensureManualBatchPickingTaskOnce,
  fetchManualLiveAvailability,
  fetchManualPickingProgress,
  sortManualPickingItemsByLocation,
  ManualSkuAvailabilityInfo,
  ManualPickingProgressResult,
  ManualPlannedOrderWithSeq,
  ManualPlannedCourierBlock,
} from '../../services/gasManualShipment';
import { clearDeltaSyncCache } from '../../services/gasSync';
import { sendFonnteMessage, getFonnteConfig } from '../../services/whatsapp';
import { supabaseFetch, fetchStockForSkus, isWarehouseLocation, StockRealtimeItem, searchActiveProductsLive, syncSmartLowEgressCache, createPickingSuratJalanSupabase } from '../../services/supabase';
import { sortLocationsByChannelStrategy } from '../../utils/pickingAllocationEngine';
import {
  buildLockedAvailabilityMapFromPickingRows,
  fetchLockedPickingLocationsForSjs,
  type ReprintLocationMode,
} from '../../services/stockReservationService';
import {
  fetchManualAlterPackingIndex,
  lookupManualAlterPackingInfo,
  type ManualAlterPackingInfo,
} from '../../services/universalFulfilmentScanService';
import { OnlinePickingObstaclesModal } from './OnlineFulfilment/OnlinePickingObstaclesModal';
import { PickingObstaclesCompactBar } from './OnlineFulfilment/PickingObstaclesCompactBar';
import { isKosongOrEmptyLocation, partitionPickingObstaclesForBanner } from '../../services/pickingZoneAndAuditService';
import QRCode from 'qrcode';
import {
  generateCustomerTransactionNumber,
  generateManualShipmentOrderId,
  isTransactionNumberUnique,
  getStoreCode,
  generateShortOrderId,
} from '../../utils/transactionGenerator';
import { getUserPersonName, formatOperatorWithPersonName } from '../../utils/userResolver';
import { buildProductLookupMap, lookupProductBySku } from '../../utils/productLookup';
import { isCorruptedColorCodeSize, partialSearchMatch } from '../../utils/sortUtils';
import { globalRealtimeStore } from '../../services/store';
import { liveChatManager } from '../../services/liveChatService';
import {
  notifyOrderSubmittedToChat,
  notifyAlterSpkToChat,
  notifyOrderResiUpdatedToChat,
  notifyBulkResiUpdatedToChat,
  notifyOrderCancelledToChat,
  notifySjMarketplaceUpdatedToChat,
  notifyBulkSjMarketplaceUpdatedToChat,
  notifyWarehouseReceivedStoreItemToChat,
  notifyOrderSoldOutToChat,
  notifySoldItemRestoredToChat,
  notifyStoreScheduleToChat,
  notifyStoreWarehouseReminderToChat,
} from '../../services/orderChatNotificationService';

import {
  claimPrintSession,
  subscribePrintSessionClaim,
} from '../../utils/printSessionGuard';

interface ManualShipmentViewProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  onRefreshCatalog?: () => Promise<void> | void;
  isTabActive?: boolean;
}

export function ensureOrderItems(o: ManualShipmentOrder): ManualShipmentItem[] {
  if (!o) return [];
  let rawItems: any = o.items;
  if (typeof rawItems === 'string' && rawItems.trim()) {
    try {
      rawItems = JSON.parse(rawItems);
    } catch {}
  }

  if (Array.isArray(rawItems) && rawItems.length > 0) {
    return rawItems;
  }

  if ((o as any).sku || (o as any).nama_produk) {
    return [{
      id: o.id || `${o.no_pesanan || 'item'}-1`,
      sku: (o as any).sku || '',
      nama_produk: (o as any).nama_produk || '',
      size: (o as any).size || 'Default',
      qty: Number((o as any).qty) || 1,
      fulfillment: o.nama_pengirim || '',
    }];
  }

  return [];
}

export const ManualShipmentTab: React.FC<ManualShipmentViewProps> = ({
  session,
  productCatalog,
  onShowToast,
  onRefreshCatalog,
  isTabActive = true,
}) => {
  const userIsAdmin = isSuperadmin(session);
  const canViewPickingObstacles = useMemo(
    () => canAccessPickingObstacles(session, 'manual_shipment'),
    [session]
  );
  const canAction = true; // Selalu aktifkan pemilihan & multi-choice untuk semua pengguna

  const [isSyncingCatalog, setIsSyncingCatalog] = useState(false);

  const handleSyncCatalog = async () => {
    if (isSyncingCatalog) return;
    setIsSyncingCatalog(true);
    try {
      if (onRefreshCatalog) {
        await onRefreshCatalog();
      } else {
        await syncSmartLowEgressCache();
      }
      onShowToast('Katalog produk berhasil disinkronkan!', 'success');
    } catch (err) {
      console.warn('Sync catalog error:', err);
      onShowToast('Gagal menyinkronkan katalog.', 'error');
    } finally {
      setIsSyncingCatalog(false);
    }
  };

  const [activeTab, setActiveTab] = useState<'form' | 'alteration_repair' | 'rekap' | 'store_services'>(() => {
    if (typeof window !== 'undefined') {
      const pending = (window as any).__wms_pending_pesanan_target;
      if (
        pending?.manualSubTab === 'rekap' ||
        pending?.manualSubTab === 'form' ||
        pending?.manualSubTab === 'alteration_repair' ||
        pending?.manualSubTab === 'store_services'
      ) {
        return pending.manualSubTab;
      }
    }
    return userIsAdmin ? 'rekap' : 'form';
  });
  const [hasVisitedStoreServices, setHasVisitedStoreServices] = useState<boolean>(
    () => activeTab === 'store_services'
  );
  const [storeServicesInitialSubTab, setStoreServicesInitialSubTab] =
    useState<StoreServiceSubTab>('barcode');
  const [filterOrderType, setFilterOrderType] = useState<'all' | 'manual_shipment' | 'manual_pure' | 'manual_with_alter' | 'alteration_repair'>('all');
  const [filterAlterStatus, setFilterAlterStatus] = useState<'all' | 'manual_with_alter' | 'all_alter' | 'no_alter'>('all');
  const [isBulkResiModalOpen, setIsBulkResiModalOpen] = useState(false);
  const [isBulkSjModalOpen, setIsBulkSjModalOpen] = useState(false);
  const [arReceiptOrder, setArReceiptOrder] = useState<ManualShipmentOrder | null>(null);
  const [sjAlterModalOrders, setSjAlterModalOrders] = useState<ManualShipmentOrder[] | null>(null);
  const [waNoticeModalOrder, setWaNoticeModalOrder] = useState<ManualShipmentOrder | null>(null);
  const [isSopPresentationOpen, setIsSopPresentationOpen] = useState(false);
  const [filterStoreDirection, setFilterStoreDirection] = useState<'all' | 'outgoing' | 'incoming'>('all');
  const [alterActionData, setAlterActionData] = useState<{
    order: ManualShipmentOrder;
    actionType: AlterationActionType;
    targetItems?: ManualShipmentItem[];
  } | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem('manual_shipment_view_mode_v2');
      if (saved === 'table' || saved === 'card') return saved;
      return window.innerWidth < 768 ? 'card' : 'table';
    }
    return 'table';
  });
  const [actionSheetOrder, setActionSheetOrder] = useState<ManualShipmentOrder | null>(null);
  const [sendingReminderOrderKey, setSendingReminderOrderKey] = useState<string | null>(null);
  const [isRekapUtilsMenuOpen, setIsRekapUtilsMenuOpen] = useState(false);
  const { isSplitView } = useWorkspacePane();
  const [splitJneContext, setSplitJneContext] = useState<SplitSearchPesananPayload | null>(null);

  useEffect(() => {
    if (!isSplitView && splitJneContext) {
      setSplitJneContext(null);
    }
  }, [isSplitView, splitJneContext]);

  useEffect(() => {
    const handleSplitSearch = (ev: Event) => {
      const payload = (ev as CustomEvent<SplitSearchPesananPayload>).detail;
      if (!payload || !payload.query) return;
      setActiveTab('rekap');
      setStageTab('semua');
      setSearchTerm(payload.query);
      setSplitJneContext(payload);
    };
    window.addEventListener(WMS_SPLIT_SEARCH_PESANAN_EVENT, handleSplitSearch);
    return () => window.removeEventListener(WMS_SPLIT_SEARCH_PESANAN_EVENT, handleSplitSearch);
  }, []);

  const handleSetViewMode = (mode: 'table' | 'card') => {
    setViewMode(mode);
    try {
      sessionStorage.setItem('manual_shipment_view_mode_v2', mode);
    } catch {}
  };

  // Help & Q&A Knowledge Hub
  const [isStoreHelpOpen, setIsStoreHelpOpen] = useState(false);
  const [isSuperadminHubOpen, setIsSuperadminHubOpen] = useState(false);
  const [unansweredTicketsCount, setUnansweredTicketsCount] = useState(0);

  const refreshUnansweredCount = () => {
    if (userIsAdmin) {
      fetchStoreHelpTickets().then(tickets => {
        const count = (tickets || []).filter(t => t.status === 'unanswered').length;
        setUnansweredTicketsCount(count);
      }).catch(() => {});
    }
  };

  useEffect(() => {
    refreshUnansweredCount();
  }, [userIsAdmin]);

  const [loading, setLoading] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const isSubmittingOrderRef = useRef(false);
  const [duplicateConfirmData, setDuplicateConfirmData] = useState<{
    orderData: ManualShipmentOrder;
    matches: ManualShipmentOrder[];
  } | null>(null);
  const [outlets, setOutlets] = useState<OutletItem[]>([]);

  // Deteksi Store pengguna berdasarkan session login (Central Park, Living World, Bazaar, dll.)
  const userAssignedStore = useMemo(() => {
    if (!session || userIsAdmin) return '';
    if (isNonStoreChocoAccount(session)) {
      const lowerU = String(session.username || '').toLowerCase().trim();
      const lowerR = String(session.role || '').toLowerCase().trim();
      if (lowerU.startsWith('chococs') || lowerR.includes('customer service') || lowerR === 'cs') {
        return '';
      }
    }
    return resolveAssignedStoreForSession(session, outlets);
  }, [session, outlets, userIsAdmin]);

  const isStoreUser = useMemo(() => {
    if (userIsAdmin) return false;
    if (isNonStoreChocoAccount(session)) return false;
    if (userAssignedStore || isStoreAccountSession(session ?? null)) return true;
    const uname = (session?.username || '').toLowerCase();
    const role = (session?.role || '').toLowerCase();
    const div = (session?.divisi || '').toLowerCase();
    return (uname.startsWith('choco') && uname !== 'chocoadm') || div === 'store' || div === 'outlet' || role === 'store' || role === 'outlet';
  }, [userIsAdmin, userAssignedStore, session]);
  const [jasaKirimList, setJasaKirimList] = useState<string[]>([]);
  const jasaKirimSelectOptions = useMemo<ResponsiveSelectOption[]>(() => {
    const base = jasaKirimList
      .filter((jk) => !jk.toLowerCase().includes('drop ke store'))
      .map((jk) => ({ value: jk, label: jk }));
    return [
      ...base,
      {
        value: '__custom__',
        label: '+ Ketik Jasa Kirim Lainnya (Manual)',
        description: 'Gunakan jika ekspedisi belum ada di daftar',
      },
    ];
  }, [jasaKirimList]);
  const outletsSelectOptions = useMemo<ResponsiveSelectOption[]>(
    () => outlets.map((o) => ({ value: o.nama, label: o.nama })),
    [outlets]
  );
  const fulfillmentSelectOptions = useMemo<ResponsiveSelectOption[]>(
    () => [
      { value: 'Marketplace', label: 'Marketplace', description: 'Dikirim dari gudang pusat' },
      ...outlets.map((o) => ({ value: o.nama, label: o.nama, group: 'Outlet Store' })),
    ],
    [outlets]
  );
  const alterLayananOptions = useMemo<ResponsiveSelectOption[]>(
    () => [
      { value: 'alteration', label: 'Alteration Only', description: 'Potong atau kecilkan ukuran' },
      { value: 'repair', label: 'Repair Only', description: 'Permak, resleting, atau kancing' },
      { value: 'both', label: 'Alter & Repair', description: 'Gabungan potong dan perbaikan' },
    ],
    []
  );
  const [orders, setOrders] = useState<ManualShipmentOrder[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  
  // Tahap Utama Rekap Pesanan: 'baru' | 'diproses' | 'selesai' | 'batal' | 'semua'
  const [stageTab, setStageTab] = useState<'baru' | 'diproses' | 'menunggu_pickup' | 'selesai' | 'batal' | 'semua'>('semua');
  const [manualPackingMap, setManualPackingMap] = useState<Map<string, ManualAlterPackingInfo>>(() => new Map());
  const hasFetchedManualPackingRef = useRef(false);

  // Modal Input Jadwal Kirim ke Store
  const [jadwalModalOrder, setJadwalModalOrder] = useState<ManualShipmentOrder | null>(null);
  const [inputJadwalDate, setInputJadwalDate] = useState<string>('');
  const [inputJadwalCatatan, setInputJadwalCatatan] = useState<string>('');
  const [isSavingJadwal, setIsSavingJadwal] = useState<boolean>(false);

  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterStore, setFilterStore] = useState<string>('all');
  const [filterDealposSj, setFilterDealposSj] = useState<'all' | 'need_sj' | 'has_sj'>('all');
  const [filterPrintStatus, setFilterPrintStatus] = useState<'all' | 'unprinted_label' | 'printed_label' | 'unprinted_picking' | 'printed_picking' | 'incomplete_print' | 'complete_print'>('all');
  // Modal Quick Input No SJ DealPOS
  const [sjModalData, setSjModalData] = useState<{
    order: ManualShipmentOrder;
    item?: ManualShipmentItem;
    noSj: string;
    applyToAllMarketplace: boolean;
  } | null>(null);
  const [copiedSj, setCopiedSj] = useState<string | null>(null);

  // Modal Update Resi
  const [resiModalOrder, setResiModalOrder] = useState<ManualShipmentOrder | null>(null);
  const [inputResiValue, setInputResiValue] = useState<string>('');
  const [isSavingResi, setIsSavingResi] = useState<boolean>(false);

  // Modal Khusus Penanganan Barang Sold Out (Marketplace)
  const [soldModalData, setSoldModalData] = useState<{
    order: ManualShipmentOrder;
    item: ManualShipmentItem;
    resolution: 'mark_only' | 'partial_fulfill' | 'cancel_order';
    note: string;
    sendWaToStore: boolean;
  } | null>(null);

  const [isFilterExpanded, setIsFilterExpanded] = useState<boolean>(false);
  const [filterSoldStatus, setFilterSoldStatus] = useState<'all' | 'has_sold'>('all');
  const [filterJasaKirim, setFilterJasaKirim] = useState<string>('all');
  const [filterCourierGroup, setFilterCourierGroup] = useState<'ALL' | ManualCourierGroup>('ALL');
  const [filterResi, setFilterResi] = useState<'all' | 'HAS_RESI' | 'NO_RESI'>('all');
  const [filterSeqDate, setFilterSeqDate] = useState<string>('ALL');
  const [filterBatchId, setFilterBatchId] = useState<string>('ALL');
  const [stockMap, setStockMap] = useState<Map<string, ManualSkuAvailabilityInfo>>(new Map());
  const [pickingProgress, setPickingProgress] = useState<ManualPickingProgressResult>({
    itemStatusMap: new Map(),
    orderStatusMap: new Map(),
    batchMetaMap: new Map(),
    shortPickAlerts: [],
    overPickAlerts: [],
    wrongSkuAlerts: [],
  });
  const [showObstaclesModal, setShowObstaclesModal] = useState(false);
  const [processBatchOrders, setProcessBatchOrders] = useState<ManualShipmentOrder[] | null>(null);
  const [reprintModalMode, setReprintModalMode] = useState<ManualReprintDocType | null>(null);
  const [filterStartDate, setFilterStartDate] = useState<string>('');
  const [filterEndDate, setFilterEndDate] = useState<string>('');
  const [sortBy, setSortBy] = useState<
    | 'newest'
    | 'oldest'
    | 'store_asc'
    | 'store_desc'
    | 'customer_asc'
    | 'customer_desc'
    | 'courier_asc'
    | 'qty_desc'
    | 'qty_asc'
    | 'unprinted_first'
    | 'target_alter_asc'
  >('newest');

  const [selectedOrderDetails, setSelectedOrderDetails] = useState<ManualShipmentOrder | null>(null);
  const [editingOrder, setEditingOrder] = useState<ManualShipmentOrder | null>(null);

  // Modal WhatsApp Template untuk PIC Store kirim ke Customer
  const [waModalOrder, setWaModalOrder] = useState<ManualShipmentOrder | null>(null);
  const [copiedResi, setCopiedResi] = useState<string | null>(null);
  const [copiedOrderNo, setCopiedOrderNo] = useState<string | null>(null);
  const [copiedUpdateMsg, setCopiedUpdateMsg] = useState<boolean>(false);

  // Modal Konfirmasi & Salin Pesan Pembaruan (Diff Log)
  const [updateSuccessModal, setUpdateSuccessModal] = useState<{
    order: ManualShipmentOrder;
    message: string;
    changes: string[];
  } | null>(null);

  // Camera & Photo State untuk Alterasi Store (Disimpan di Google Drive)
  const [cameraModalItem, setCameraModalItem] = useState<{ id: string; nama_produk: string; id_form_alter?: string } | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [previewPhotoGallery, setPreviewPhotoGallery] = useState<string[]>([]);
  const handleOpenPhotoPreview = (url: string, photos?: string[]) => {
    setPreviewPhotoUrl(url);
    setPreviewPhotoGallery(Array.isArray(photos) && photos.length > 0 ? photos : [url]);
  };
  const [uploadingItemIds, setUploadingItemIds] = useState<Record<string, boolean>>({});
  const [uploadProgressText, setUploadProgressText] = useState<Record<string, string>>({});
  const [isSendingAlterWa, setIsSendingAlterWa] = useState<boolean>(false);

  // Modal Pembatalan Pesanan (Simpan Histori & Alasan)
  const [cancelModalOrder, setCancelModalOrder] = useState<ManualShipmentOrder | null>(null);
  const [isSubmittingCancel, setIsSubmittingCancel] = useState<boolean>(false);

  // Helper Clipboard dengan fallback aman
  const copyToClipboard = async (text: string, successMsg: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        onShowToast(successMsg, 'success');
        return true;
      }
    } catch (err) {
      console.warn('Clipboard writeText failed, fallback to textarea:', err);
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-999999px';
      textarea.style.top = '-999999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const successful = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (successful) {
        onShowToast(successMsg, 'success');
        return true;
      }
    } catch (e) {
      console.warn('Fallback copy failed:', e);
    }
    onShowToast('Gagal menyalin teks.', 'error');
    return false;
  };

  // Shopee-Style "Chat ke Gudang / Store" dari pesanan
  const handleChatWarehouse = (order: ManualShipmentOrder) => {
    const anyOrder = order as any;
    const itemsSummary = Array.isArray(order.items)
      ? order.items.map((i) => `${i.nama_produk || i.sku} (${i.qty}x)`).join(', ')
      : anyOrder.rincian_produk || '';
    const totalPcs =
      anyOrder.total_qty ||
      (Array.isArray(order.items)
        ? order.items.reduce((s, x) => s + (Number(x.qty) || 0), 0)
        : undefined);
    const resolvedStoreName = order.nama_pengirim || anyOrder.nama_toko || anyOrder.store_name;
    const resolvedCustomerName = order.nama_tujuan || anyOrder.nama_pembeli;

    void liveChatManager.openOrderChat({
      order_id: anyOrder.no_pesanan || anyOrder.no_sj || String(order.id),
      store_name: resolvedStoreName,
      customer_name: resolvedCustomerName,
      items_summary: itemsSummary,
      total_pcs: totalPcs,
      status: order.status,
      no_resi: order.no_resi,
    });
    onShowToast?.(
      `Membuka percakapan untuk pesanan #${anyOrder.no_pesanan || anyOrder.no_sj}...`,
      'info'
    );
  };

  const getCleanCustomerPhone = (phone?: string): string => {
    if (!phone) return '';
    let clean = phone.replace(/[^0-9]/g, '');
    if (clean.startsWith('0')) {
      clean = '62' + clean.slice(1);
    } else if (clean.startsWith('8')) {
      clean = '62' + clean;
    }
    return clean;
  };

  const generateCustomerWaTemplate = (order: ManualShipmentOrder): string => {
    const storeName = order.nama_pengirim || 'Chocochips Store';
    const customerName = order.nama_tujuan || 'Kakak';
    const jasaKirim = order.jasa_kirim || 'Ekspedisi';
    const noResi = order.no_resi || '(Menunggu Update Resi Gudang)';
    const dealposArr = Array.isArray(order.no_transaksi_pengirim)
      ? order.no_transaksi_pengirim.filter(Boolean)
      : (order.no_transaksi_pengirim ? [order.no_transaksi_pengirim] : []);
    const noTrans = dealposArr.length > 0
      ? dealposArr.join(', ')
      : (order.no_pesanan || order.no_transaksi_customer || '-');

    const alterItems = (order.items || []).filter(isRealAlterItem);

    let itemsList = '';
    if (order.items && order.items.length > 0) {
      itemsList = order.items.map((it, idx) => {
        const sizeStr = it.size && it.size !== 'ALL' && it.size !== '-' ? ` (${it.size})` : '';
        const alterInfo = getItemAlterationSummary(order, it);
        const alterText = alterInfo.isAlter
          ? `\n     ✂️ _Permintaan ${alterInfo.layananLabel}: ${alterInfo.combinedInstruction || 'Sesuai catatan'}_`
          : '';
        return `  ${idx + 1}. *${it.nama_produk}*${sizeStr} - ${it.qty || 1} pcs${alterText}`;
      }).join('\n');
    }

    const hasResi = !!(order.no_resi && order.no_resi.trim());
    const statusNote = hasResi
      ? `Paket pesanan Kakak telah selesai disiapkan dan diserahkan ke kurir *${jasaKirim}* dengan No. Resi: *${noResi}*.`
      : `Pesanan Kakak saat ini sedang dalam proses penyiapan & pengerjaan teliti oleh tim workshop kami.`;

    const contactNote = order.no_telp_store ? `\n\n💬 *Kontak Follow Up Toko:*\nStore: *${storeName}*\nNo. Telp / WA: *${order.no_telp_store}*` : '';

    return `Halo Kak *${customerName}*! ✨
Terima kasih banyak telah berbelanja di *${storeName}*.

${statusNote}

📋 *Rincian Pesanan:*
• *No. Pesanan / Transaksi:* ${noTrans}
• *Store Pengirim:* ${storeName}
• *Ekspedisi:* ${jasaKirim}
${hasResi ? `• 🔖 *No. Resi:* *${noResi}*\n` : ''}• *Alamat Pengiriman:* ${order.alamat_tujuan || '-'}

📦 *Daftar Produk:*
${itemsList || '  - (Rincian produk terlampir)'}
${order.notes_paket ? `\n📝 *Catatan Paket:* ${order.notes_paket}` : ''}${contactNote}

Jika Kakak memiliki pertanyaan atau membutuhkan bantuan seputar pesanan maupun alterasi, silakan langsung menghubungi tim store kami. Terima kasih banyak atas kepercayaan Kakak! 🙏🌸`;
  };

  /**
   * Helper: Format Pesan Surat Perintah Kerja (SPK) Alterasi untuk WhatsApp (Store & Tim Penjahit Gudang)
   */
  const formatAlterationWorkOrderWaMessage = (order: ManualShipmentOrder): string => {
    const alterItems = (order.items || []).filter(isRealAlterItem);
    if (alterItems.length === 0) return '';

    const dealposStr = Array.isArray(order.no_transaksi_pengirim)
      ? order.no_transaksi_pengirim.join(', ')
      : (order.no_transaksi_pengirim || '-');

    const orderPhotos = getOrderAlterationPhotos(order);
    const itemsList = alterItems.map((it, idx) => {
      const summary = getItemAlterationSummary(order, it);
      const alterId = summary.idFormAlter || 'ALT-AUTO';
      const photos = summary.itemPhotos.length > 0 ? summary.itemPhotos : (alterItems.length === 1 ? orderPhotos : summary.allPhotos);
      const photoText = photos.length > 0
        ? `\n     📸 *Foto Panduan (Google Drive):*\n` + photos.map((u, i) => `       ${i + 1}. ${u}`).join('\n')
        : '';

      return `*${idx + 1}. [ID ALTER: ${alterId}]*
   • Produk: *${it.nama_produk}* (SKU: \`${it.sku || '-'}\`, Size: *${it.size || '-'}*)
   • Qty: *${it.qty || 1} pcs* | Fulfilment: *${it.fulfillment || 'Store'}*
   • Layanan: *${summary.layananLabel}*
   • ✂️ *Instruksi Penjahit:*
     _${summary.combinedInstruction || 'Sesuai instruksi store'}_${photoText}`;
    }).join('\n\n');

    return `✂️ *SURAT PERINTAH KERJA (SPK) ALTERASI PAKAIAN*
--------------------------------------------------
Halo Tim Gudang & Penjahit, terdapat permintaan alterasi pakaian dari store:

📋 *Informasi Pesanan:*
• *Order ID / No. Pesanan:* ${order.no_pesanan || order.no_transaksi_customer}
• *Store Pengirim:* ${order.nama_pengirim} (PIC: ${order.pic_store || '-'})
• *No. HP Store:* ${order.no_telp_store || '-'}
• *No. DealPOS:* ${dealposStr}
• *Penerima / Customer:* ${order.nama_tujuan || '-'}
• *Waktu Registrasi:* ${new Date().toLocaleString('id-ID')}

✂️ *Rincian Item Alterasi (${alterItems.length} Item):*
${itemsList}

📝 *Catatan Paket:* ${order.notes_paket || '-'}

Mohon tim penjahit segera memeriksa detail instruksi & foto panduan terlampir.
Terima kasih!
_WMS Warehouse & Tailor Management System_`;
  };

  /**
   * Helper: Ambil No. SJ DealPOS (MKT ➔ Store) yang valid dari Admin WH.
   * Mencegah No. Transaksi DealPOS penjualan Store (no_transaksi_pengirim) tampil sebagai SJ DealPOS Admin WH.
   */
  const getValidItemSjDealpos = (order: ManualShipmentOrder | null | undefined, it: any): string => {
    const rawSj = String(it?.no_sj_dealpos || '').trim();
    if (!rawSj) return '';
    const txList: string[] = Array.isArray(order?.no_transaksi_pengirim)
      ? order!.no_transaksi_pengirim.map(t => String(t || '').trim().toLowerCase()).filter(Boolean)
      : order?.no_transaksi_pengirim
        ? String(order.no_transaksi_pengirim).split(',').map(t => t.trim().toLowerCase()).filter(Boolean)
        : [];
    if (txList.includes(rawSj.toLowerCase()) && !it?.sj_updated_by) {
      return '';
    }
    return rawSj;
  };

  /**
   * Action Handler: Kirim SPK Alterasi ke Grup Live Chat WMS Store
   */
  const handleSendAlterWaFonnte = async (order: ManualShipmentOrder) => {
    const alterItems = (order.items || []).filter(isRealAlterItem);
    if (alterItems.length === 0) {
      onShowToast('Tidak ada item alterasi pada pesanan ini', 'info');
      return;
    }

    setIsSendingAlterWa(true);
    try {
      const actorName = session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang';
      const sent = await notifyAlterSpkToChat(order, actorName);
      if (sent) {
        onShowToast(`SPK Alterasi berhasil dikirim ke Grup Live Chat WMS (${order.nama_pengirim || 'Store'})!`, 'success');
      } else {
        onShowToast('Gagal mengirim SPK Alterasi ke Grup Live Chat WMS (pastikan nama Store pengirim valid).', 'error');
      }
    } catch (err: any) {
      onShowToast(`Error kirim Live Chat: ${err?.message || 'Koneksi gagal'}`, 'error');
    } finally {
      setIsSendingAlterWa(false);
    }
  };

  /**
   * Helper Cerdas: Deteksi seluruh poin perubahan data (Diff Summary)
   * Mendeteksi: Ganti produk, ganti qty, ganti fulfilment, ganti alamat, ekspedisi, dll.
   */
  const generateOrderUpdateDiff = (oldOrder: ManualShipmentOrder, newOrder: ManualShipmentOrder): string[] => {
    const changes: string[] = [];

    // 1. Data Penerima & Alamat
    if ((oldOrder.alamat_tujuan || '').trim() !== (newOrder.alamat_tujuan || '').trim()) {
      changes.push(
        `*Alamat Pengiriman:*\n   Semula: ${oldOrder.alamat_tujuan || '(Kosong)'}\n   Menjadi: *${newOrder.alamat_tujuan || '(Kosong)'}*`
      );
    }

    if ((oldOrder.nama_tujuan || '').trim() !== (newOrder.nama_tujuan || '').trim()) {
      changes.push(`*Nama Penerima:* ${oldOrder.nama_tujuan || '-'} → *${newOrder.nama_tujuan || '-'}*`);
    }

    if ((oldOrder.no_telp_tujuan || '').trim() !== (newOrder.no_telp_tujuan || '').trim()) {
      changes.push(`*No. Telp Penerima:* ${oldOrder.no_telp_tujuan || '-'} → *${newOrder.no_telp_tujuan || '-'}*`);
    }

    // 2. Ekspedisi / Jasa Kirim & DealPOS
    if ((oldOrder.jasa_kirim || '').trim() !== (newOrder.jasa_kirim || '').trim()) {
      changes.push(`*Kurir:* ${oldOrder.jasa_kirim || '-'} → *${newOrder.jasa_kirim || '-'}*`);
    }

    const oldDealpos = Array.isArray(oldOrder.no_transaksi_pengirim)
      ? oldOrder.no_transaksi_pengirim.join(', ')
      : (oldOrder.no_transaksi_pengirim || '');
    const newDealpos = Array.isArray(newOrder.no_transaksi_pengirim)
      ? newOrder.no_transaksi_pengirim.join(', ')
      : (newOrder.no_transaksi_pengirim || '');
    if (oldDealpos.trim() !== newDealpos.trim()) {
      changes.push(`*No. DealPOS:* ${oldDealpos || '-'} → *${newDealpos || '-'}*`);
    }

    if ((oldOrder.notes_paket || '').trim() !== (newOrder.notes_paket || '').trim()) {
      changes.push(`*Catatan:* ${oldOrder.notes_paket || '(Kosong)'} → *${newOrder.notes_paket || '(Kosong)'}*`);
    }

    if ((oldOrder.pic_store || '').trim() !== (newOrder.pic_store || '').trim()) {
      changes.push(`*PIC Store:* ${oldOrder.pic_store || '-'} → *${newOrder.pic_store || '-'}*`);
    }

    if (oldOrder.status !== newOrder.status) {
      changes.push(`*Status:* ${oldOrder.status} → *${newOrder.status}*`);
    }

    if ((oldOrder.no_resi || '').trim() !== (newOrder.no_resi || '').trim()) {
      changes.push(`*No. Resi:* ${oldOrder.no_resi || '(Belum ada)'} → *${newOrder.no_resi || '(Belum ada)'}*`);
    }

    // 3. Perubahan Produk, Qty, dan Sumber
    const oldItems = oldOrder.items || [];
    const newItems = newOrder.items || [];
    const fmtSrc = (f?: string) => (!f || f.toLowerCase() === 'marketplace' ? 'Gudang Pusat' : f);

    const matchedOldIdx = new Set<number>();
    const matchedNewIdx = new Set<number>();

    // Step A: Match by id
    oldItems.forEach((oldIt, oIdx) => {
      if (!oldIt.id) return;
      const nIdx = newItems.findIndex((newIt, idx) => !matchedNewIdx.has(idx) && newIt.id === oldIt.id);
      if (nIdx !== -1) {
        matchedOldIdx.add(oIdx);
        matchedNewIdx.add(nIdx);
        const newIt = newItems[nIdx];

        const oldSku = (oldIt.sku || '').trim().toUpperCase();
        const newSku = (newIt.sku || '').trim().toUpperCase();
        const oldName = (oldIt.nama_produk || '').trim();
        const newName = (newIt.nama_produk || '').trim();

        if (oldSku !== newSku || oldName !== newName) {
          changes.push(
            `*Produk Diganti:*\n   Semula: ${oldIt.nama_produk} (${oldIt.sku || '-'}) × ${oldIt.qty} pcs · ${fmtSrc(oldIt.fulfillment)}\n   Menjadi: *${newIt.nama_produk} (${newIt.sku || '-'}) × ${newIt.qty} pcs* · ${fmtSrc(newIt.fulfillment)}`
          );
        } else {
          if (Number(oldIt.qty) !== Number(newIt.qty)) {
            changes.push(`*Qty ${newIt.sku || newIt.nama_produk}:* ${oldIt.qty} pcs → *${newIt.qty} pcs*`);
          }
          if ((oldIt.fulfillment || '').trim().toLowerCase() !== (newIt.fulfillment || '').trim().toLowerCase()) {
            changes.push(`*Sumber ${newIt.sku || newIt.nama_produk}:* ${fmtSrc(oldIt.fulfillment)} → *${fmtSrc(newIt.fulfillment)}*`);
          }
          if ((oldIt.size || '').trim() !== (newIt.size || '').trim()) {
            changes.push(`*Size ${newIt.sku || newIt.nama_produk}:* ${oldIt.size || '-'} → *${newIt.size || '-'}*`);
          }
        }
      }
    });

    // Step B: Match remaining by SKU
    oldItems.forEach((oldIt, oIdx) => {
      if (matchedOldIdx.has(oIdx)) return;
      const nIdx = newItems.findIndex((newIt, idx) =>
        !matchedNewIdx.has(idx) &&
        oldIt.sku &&
        newIt.sku &&
        oldIt.sku.trim().toUpperCase() === newIt.sku.trim().toUpperCase()
      );
      if (nIdx !== -1) {
        matchedOldIdx.add(oIdx);
        matchedNewIdx.add(nIdx);
        const newIt = newItems[nIdx];
        if (Number(oldIt.qty) !== Number(newIt.qty)) {
          changes.push(`*Qty ${newIt.sku}:* ${oldIt.qty} pcs → *${newIt.qty} pcs*`);
        }
        if ((oldIt.fulfillment || '').trim().toLowerCase() !== (newIt.fulfillment || '').trim().toLowerCase()) {
          changes.push(`*Sumber ${newIt.sku}:* ${fmtSrc(oldIt.fulfillment)} → *${fmtSrc(newIt.fulfillment)}*`);
        }
        if ((oldIt.size || '').trim() !== (newIt.size || '').trim()) {
          changes.push(`*Size ${newIt.sku}:* ${oldIt.size || '-'} → *${newIt.size || '-'}*`);
        }
      }
    });

    // Step C: If equal unmatched count 1-on-1, detect as swap
    const unmatchedOld = oldItems.filter((_, idx) => !matchedOldIdx.has(idx));
    const unmatchedNew = newItems.filter((_, idx) => !matchedNewIdx.has(idx));

    if (unmatchedOld.length === 1 && unmatchedNew.length === 1) {
      const oldIt = unmatchedOld[0];
      const newIt = unmatchedNew[0];
      changes.push(
        `*Produk Diganti:*\n   Semula: ${oldIt.nama_produk} (${oldIt.sku || '-'}) × ${oldIt.qty} pcs · ${fmtSrc(oldIt.fulfillment)}\n   Menjadi: *${newIt.nama_produk} (${newIt.sku || '-'}) × ${newIt.qty} pcs* · ${fmtSrc(newIt.fulfillment)}`
      );
    } else {
      unmatchedOld.forEach((oldIt) => {
        changes.push(`*Hapus Produk:* ${oldIt.nama_produk} (${oldIt.sku || '-'}) × ${oldIt.qty} pcs · ${fmtSrc(oldIt.fulfillment)}`);
      });
      unmatchedNew.forEach((newIt) => {
        changes.push(`*Tambah Produk:* ${newIt.nama_produk} (${newIt.sku || '-'}) × *${newIt.qty} pcs* · ${fmtSrc(newIt.fulfillment)}`);
      });
    }

    if (changes.length === 0) {
      changes.push(`Data pesanan disimpan ulang tanpa perubahan nilai utama.`);
    }

    return changes;
  };

  /**
   * Format Pesan Pembaruan Pesanan (Rapi, Terstruktur, Mudah Dipindai di WA & Live Chat)
   */
  const formatOrderUpdateMessage = (
    _oldOrder: ManualShipmentOrder,
    newOrder: ManualShipmentOrder,
    changes: string[],
    editorName: string
  ): string => {
    const dealposStr = Array.isArray(newOrder.no_transaksi_pengirim)
      ? newOrder.no_transaksi_pengirim.filter(Boolean).join(', ')
      : (newOrder.no_transaksi_pengirim || '');

    const items = newOrder.items || [];
    const totalQty = items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    const orderId = newOrder.no_pesanan || newOrder.no_transaksi_customer || '-';
    const fmtSrc = (f?: string) => (!f || f.toLowerCase() === 'marketplace' ? 'Gudang Pusat' : f);

    const itemsListStr = items
      .map((it, idx) => {
        const hasSize = it.size && it.size !== 'ALL' && it.size !== '-' && it.size.toLowerCase() !== 'default';
        const sizeStr = hasSize ? ` — Size ${it.size}` : '';
        return (
          `${idx + 1}. ${it.nama_produk || it.sku || 'Produk'}${sizeStr} × *${it.qty || 1} pcs*\n` +
          `   SKU: ${it.sku || '-'} · Sumber: ${fmtSrc(it.fulfillment)}`
        );
      })
      .join('\n');

    const changesText = changes.map((c) => `• ${c}`).join('\n');

    return (
      `*PEMBARUAN DATA PESANAN*\n` +
      `No. Pesanan : #${orderId}\n` +
      `Store : ${newOrder.nama_pengirim || '-'} (PIC: ${newOrder.pic_store || '-'})\n` +
      (dealposStr ? `No. DealPOS : ${dealposStr}\n` : '') +
      `Diubah Oleh : ${editorName}\n\n` +
      `*Rincian Perubahan:*\n` +
      `${changesText}\n\n` +
      `*Data Penerima Terkini:*\n` +
      `Penerima : ${newOrder.nama_tujuan || '-'}${newOrder.no_telp_tujuan ? ` (${newOrder.no_telp_tujuan})` : ''}\n` +
      `Kurir : ${newOrder.jasa_kirim || '-'}${newOrder.no_resi ? ` · Resi: *${newOrder.no_resi}*` : ''}\n` +
      (newOrder.alamat_tujuan ? `Alamat : ${newOrder.alamat_tujuan}\n` : '') +
      `\n*Daftar Produk Akhir (${items.length} item · ${totalQty} pcs):*\n` +
      `${itemsListStr}` +
      (newOrder.notes_paket ? `\n\n*Catatan:* ${newOrder.notes_paket}` : '')
    );
  };

  /**
   * Format Rincian Lengkap Pesanan (Full Summary WA)
   */
  const formatOrderFullSummary = (order: ManualShipmentOrder): string => {
    const dealposStr = Array.isArray(order.no_transaksi_pengirim)
      ? order.no_transaksi_pengirim.join(', ')
      : (order.no_transaksi_pengirim || '-');

    const totalQty = (order.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    const orderId = order.no_pesanan || order.no_transaksi_customer || '-';

    const itemsListStr = (order.items || [])
      .map((it, idx) => {
        const sizeStr = it.size && it.size !== 'ALL' && it.size !== '-' ? ` | Size: ${it.size}` : '';
        const fulStr = it.fulfillment ? ` | Fulfilment: *${it.fulfillment}*` : '';
        return `  ${idx + 1}. *${it.sku || '-'}* - ${it.nama_produk} (Qty: *${it.qty} pcs*${sizeStr}${fulStr})`;
      })
      .join('\n');

    return `📦 *RINCIAN PESANAN MANUAL SHIPMENT*
--------------------------------------------
• *Order ID / No. Pesanan:* ${orderId}
• *Store Pengirim:* ${order.nama_pengirim} (PIC: ${order.pic_store || '-'})
• *No. DealPOS:* ${dealposStr}
• *Jasa Kirim:* ${order.jasa_kirim || '-'}
• *No. Resi:* ${order.no_resi || 'Menunggu Resi'}
• *Status:* ${order.status || 'diterima'}

👤 *Data Penerima (Customer):*
• *Nama Tujuan:* ${order.nama_tujuan}
• *No. Telp:* ${order.no_telp_tujuan || '-'}
• *Alamat:* ${order.alamat_tujuan || '-'}

📦 *Daftar Produk (${totalQty} Pcs):*
${itemsListStr}
${order.notes_paket ? `\n📝 *Catatan Paket:* ${order.notes_paket}` : ''}

_WMS Warehouse System_`;
  };
  const [spkPaperSize, setSpkPaperSize] = useState<'100x150' | 'A4'>('100x150');
  const [printPayload, setPrintPayload] = useState<{
    mode: 'LABEL' | 'PICKING' | 'ALTER_WORK_ORDER' | 'CHECKLIST_A4' | 'PICKING_SJ_A4';
    orders: ManualShipmentOrder[];
    qrMap: Record<string, string>;
    timestamp: number;
    spkPaperSize?: '100x150' | 'A4';
    plannedOrders?: ManualPlannedOrderWithSeq[];
    seqDate?: string;
    blocks?: ManualPlannedCourierBlock[];
    invoiceMap?: Map<string, string>;
    stockMapOverride?: Map<string, ManualSkuAvailabilityInfo>;
    stockMapByBatch?: Map<string, Map<string, ManualSkuAvailabilityInfo>>;
    pickingInvoice?: string;
    pickingQrDataUrl?: string;
    pickingBatchGroups?: Array<{
      batchNoSj: string;
      courierLabel: string;
      seqStart: number;
      seqEnd: number;
      invoicePicking?: string;
      qrDataUrl?: string;
      orders: ManualShipmentOrder[];
    }>;
  } | null>(null);

  // Lepas printPayload saat pindah tab atau tab lain memulai sesi cetak (mencegah kebocoran @page 100x150mm)
  useEffect(() => {
    if (!isTabActive) {
      setPrintPayload(null);
    }
  }, [isTabActive]);

  useEffect(() => {
    return subscribePrintSessionClaim('manual_shipment', () => {
      setPrintPayload(null);
    });
  }, []);

  // Auto-trigger window.print saat payload cetak siap
  useEffect(() => {
    if (!printPayload || !isTabActive) return;
    claimPrintSession('manual_shipment');
    const timer = setTimeout(() => {
      try {
        window.print();
      } catch (err) {
        console.warn('Window print direct error:', err);
        alert('Gagal memunculkan dialog cetak. Jika Anda menggunakan iframe preview, silakan buka aplikasi ini di tab baru (Open in New Tab).');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [printPayload?.timestamp, isTabActive]);

  // Keep latest orders & productCatalog in refs so live stock/picking fetches NEVER loop on catalog patches
  const ordersRef = useRef<ManualShipmentOrder[]>(orders);
  const productCatalogRef = useRef<ProductItem[]>(productCatalog);
  const hasFetchedInitialStockRef = useRef<boolean>(false);
  const fetchedStockSkusRef = useRef<Set<string>>(new Set());
  const lastFetchedStockSigRef = useRef<string>('');
  const lastFetchedPickingSigRef = useRef<string>('');

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    productCatalogRef.current = productCatalog;
  }, [productCatalog]);

  // Memoized active-only signatures (kecualikan pesanan dikirim/selesai/batal)
  const activeStockSkuSig = useMemo(() => {
    const skuSet = new Set<string>();
    for (const ord of orders) {
      if (ord.status === 'dikirim' || ord.status === 'selesai' || ord.status === 'batal') continue;
      for (const it of ord.items || []) {
        if (!isMarketplaceFulfillmentItem(it)) continue;
        const clean = String(it.sku || '').trim().toUpperCase();
        if (clean && clean !== 'NON-SKU' && clean !== 'ALTER-REPAIR') skuSet.add(clean);
      }
    }
    return Array.from(skuSet).sort().join('|');
  }, [orders]);

  const activePickingSjSig = useMemo(() => {
    const sjSet = new Set<string>();
    for (const ord of orders) {
      if (ord.status === 'dikirim' || ord.status === 'selesai' || ord.status === 'batal') continue;
      if (ord.batch_id) sjSet.add(String(ord.batch_id).trim().toUpperCase());
      if (ord.no_pesanan) sjSet.add(String(ord.no_pesanan).trim().toUpperCase());
    }
    return Array.from(sjSet).sort().join('|');
  }, [orders]);

  // Tahap A: Tarik lokasi rak stok live saat awal, lalu delta-fetch HANYA untuk SKU baru yang belum pernah ditarik.
  // Perubahan pesanan yang tidak menambah SKU baru memakai 0 byte egress tambahan.
  useEffect(() => {
    if (!activeStockSkuSig) {
      if (!hasFetchedInitialStockRef.current) {
        lastFetchedStockSigRef.current = '';
        fetchedStockSkusRef.current.clear();
        setStockMap(new Map());
      }
      return;
    }

    const currentSkus = activeStockSkuSig.split('|').filter(Boolean);
    if (!hasFetchedInitialStockRef.current) {
      hasFetchedInitialStockRef.current = true;
      lastFetchedStockSigRef.current = activeStockSkuSig;
      currentSkus.forEach((sku) => fetchedStockSkusRef.current.add(sku));

      let isMounted = true;
      fetchManualLiveAvailability(ordersRef.current, productCatalogRef.current)
        .then((m) => {
          if (isMounted) setStockMap(m);
        })
        .catch(() => {});
      return () => {
        isMounted = false;
      };
    }

    const missingSkus = currentSkus.filter((sku) => !fetchedStockSkusRef.current.has(sku));
    if (missingSkus.length === 0) return;

    lastFetchedStockSigRef.current = activeStockSkuSig;
    const missingSet = new Set(missingSkus);
    missingSkus.forEach((sku) => fetchedStockSkusRef.current.add(sku));

    const missingOnlyOrders: ManualShipmentOrder[] = [];
    for (const ord of ordersRef.current) {
      if (ord.status === 'dikirim' || ord.status === 'selesai' || ord.status === 'batal') continue;
      const matchingItems = (ord.items || []).filter((it) => {
        if (!isMarketplaceFulfillmentItem(it)) return false;
        const clean = String(it.sku || '').trim().toUpperCase();
        return Boolean(clean && missingSet.has(clean));
      });
      if (matchingItems.length > 0) {
        missingOnlyOrders.push({ ...ord, items: matchingItems });
      }
    }
    if (missingOnlyOrders.length === 0) return;

    let isMounted = true;
    fetchManualLiveAvailability(missingOnlyOrders, productCatalogRef.current, { forceRefresh: true })
      .then((m) => {
        if (!isMounted || m.size === 0) return;
        setStockMap((prev) => {
          const next = new Map(prev);
          m.forEach((val, key) => next.set(key, val));
          return next;
        });
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [activeStockSkuSig]);

  // Refresh live picking progress ONLY when active order/batch SJ list actually changes (khusus Admin/Warehouse)
  useEffect(() => {
    if (!canViewPickingObstacles) {
      lastFetchedPickingSigRef.current = '';
      return;
    }
    if (!activePickingSjSig) {
      lastFetchedPickingSigRef.current = '';
      return;
    }
    if (activePickingSjSig === lastFetchedPickingSigRef.current) return;
    lastFetchedPickingSigRef.current = activePickingSjSig;

    let isMounted = true;
    fetchManualPickingProgress(ordersRef.current)
      .then((p) => {
        if (isMounted) setPickingProgress(p);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [activePickingSjSig, canViewPickingObstacles]);

  const manualObstacleStorePriority = useMemo(
    () => ['MKG', 'PIM', 'PIK', 'GC', 'SBY', 'BDG', 'MDN', 'BALI'],
    []
  );

  const stockMapForObstacleRef = useRef(stockMap);
  stockMapForObstacleRef.current = stockMap;

  const normalizedManualShortPickAlertsForModal = useMemo(
    () =>
      (pickingProgress.shortPickAlerts || []).map((a) => ({
        sku: String(a.item?.sku || '').trim().toUpperCase(),
        nama_produk: String(a.item?.nama_produk || a.item?.sku || ''),
        size: a.item?.size || '',
        shortQty: a.shortQty,
        batchNoSj: a.batchNoSj,
        invoicePicking: a.invoicePicking,
        orderNo: a.order?.no_pesanan || a.order?.no_transaksi_customer || '-',
        orderSeqNo: a.order?.daily_seq_no,
        recipientName: a.order?.nama_tujuan || '',
        initialLokasi:
          (a.item as any)?.lokasi ||
          stockMapForObstacleRef.current.get(String(a.item?.sku || '').trim().toUpperCase())?.primaryLokasi,
      })),
    [pickingProgress.shortPickAlerts]
  );

  const stableManualOverPickAlertsForModal = useMemo(
    () => pickingProgress.overPickAlerts || [],
    [pickingProgress.overPickAlerts]
  );

  const stableManualWrongSkuAlertsForModal = useMemo(
    () => pickingProgress.wrongSkuAlerts || [],
    [pickingProgress.wrongSkuAlerts]
  );

  const handleManualObstacleResolutionsChange = useCallback(
    (nextMap: NonNullable<ManualPickingProgressResult['obstacleResolutions']>) => {
      setPickingProgress((prev) =>
        prev.obstacleResolutions === nextMap ? prev : { ...prev, obstacleResolutions: nextMap }
      );
    },
    []
  );

  const handleCloseManualObstaclesModal = useCallback(() => {
    setShowObstaclesModal(false);
  }, []);

  const handleAfterManualObstaclePickingAction = useCallback(() => {
    fetchManualPickingProgress(ordersRef.current)
      .then((p) => setPickingProgress(p))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!canViewPickingObstacles) return;
    let pickDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshPickingOnly = () => {
      if (!canViewPickingObstacles || ordersRef.current.length === 0) return;
      if (pickDebounceTimer) clearTimeout(pickDebounceTimer);
      pickDebounceTimer = setTimeout(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        fetchManualPickingProgress(ordersRef.current)
          .then((p) => setPickingProgress(p))
          .catch(() => {});
      }, 600);
    };
    window.addEventListener('picking_list_updated', refreshPickingOnly);
    window.addEventListener('wms_picking_list_updated', refreshPickingOnly);
    return () => {
      if (pickDebounceTimer) clearTimeout(pickDebounceTimer);
      window.removeEventListener('picking_list_updated', refreshPickingOnly);
      window.removeEventListener('wms_picking_list_updated', refreshPickingOnly);
    };
  }, [canViewPickingObstacles]);

  // Form State - langsung terisi Order ID Manual Shipment unik anti-collision
  const [pengirim, setPengirim] = useState('');
  const [picStore, setPicStore] = useState('');
  const [telpPengirim, setTelpPengirim] = useState('');
  const [emailStore, setEmailStore] = useState('');
  const [transPengirim, setTransPengirim] = useState('');
  
  // Pilihan Jasa Kirim & Mode Penyerahan (Database outlet)
  const [deliveryMethod, setDeliveryMethod] = useState<'expedition' | 'drop_store'>('expedition');
  const [dropStoreTarget, setDropStoreTarget] = useState<string>('');
  const [jasaKirim, setJasaKirim] = useState('');
  const [customJasaKirim, setCustomJasaKirim] = useState('');
  const [isCustomJasaKirim, setIsCustomJasaKirim] = useState(false);
  const [loadingJasaKirim, setLoadingJasaKirim] = useState(false);

  const [tujuan, setTujuan] = useState('');
  const [telpTujuan, setTelpTujuan] = useState('');
  const [emailCustomer, setEmailCustomer] = useState('');
  const [alamatTujuan, setAlamatTujuan] = useState('');
  const [notesPaket, setNotesPaket] = useState('');
  const [transCustomer, setTransCustomer] = useState<string>(() => generateManualShipmentOrderId([], ''));
  
  const [items, setItems] = useState<ManualShipmentItem[]>([]);

  // Auto-resolve Store & Phone Number from user login session & database
  useEffect(() => {
    let isMounted = true;

    const resolveAccountData = async () => {
      if (!session || editingOrder) return;

      // 1. Resolve Store from session (Kunci mutlak ke userAssignedStore jika bukan Admin)
      let targetStore = userAssignedStore;
      if (userAssignedStore) {
        if (isMounted && pengirim !== userAssignedStore) {
          setPengirim(userAssignedStore);
          setTransCustomer(generateManualShipmentOrderId(orders, userAssignedStore));
        }
      } else if (!pengirim) {
        const matchedStore = resolveAssignedStoreForSession(session, outlets);
        if (matchedStore) {
          targetStore = matchedStore;
          if (isMounted) {
            setPengirim(matchedStore);
            setTransCustomer(generateManualShipmentOrderId(orders, matchedStore));
          }
        }
      }

      // 2. Resolve Phone Number: Default ke nomor WhatsApp resmi store
      const storeContact = getStoreContact(targetStore);
      if (storeContact && storeContact.no_wa && storeContact.no_wa.trim()) {
        if (isMounted) setTelpPengirim(storeContact.no_wa.trim());
      } else if (!telpPengirim) {
        if (session.no_hp && session.no_hp.trim()) {
          if (isMounted) setTelpPengirim(session.no_hp.trim());
        } else {
          try {
            if (session.username) {
              const users = await supabaseFetch<any[]>(
                'wms_users',
                'GET',
                null,
                `username=eq.${encodeURIComponent(session.username)}&limit=1`
              );
              if (isMounted && users && users.length > 0 && users[0].no_hp) {
                setTelpPengirim(users[0].no_hp.trim());
                return;
              }
            }
            if (session.nik) {
              const emps = await supabaseFetch<any[]>(
                'karyawan',
                'GET',
                null,
                `nik=eq.${encodeURIComponent(session.nik)}&limit=1`
              );
              if (isMounted && emps && emps.length > 0 && emps[0].no_hp) {
                setTelpPengirim(emps[0].no_hp.trim());
                return;
              }
            }
          } catch (e) {
            console.warn('Could not auto-fetch user phone number', e);
          }
        }
      }

      // 3. PENTING: Kolom PIC Store WAJIB KOSONG dari awal agar staf/orang yang menginput wajib mengetik nama pribadinya sendiri (BUKAN nama toko dari session.name!)
    };

    resolveAccountData();

    return () => {
      isMounted = false;
    };
  }, [session, outlets, editingOrder]);

  useEffect(() => {
    loadOutlets();
    loadOrders();
    loadJasaKirim();

    let debounceTimer: any = null;
    const unsubscribe = globalRealtimeStore.subscribe('manual_shipment', () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        invalidateManualShipmentsCache();
        loadOrders(false);
      }, 1500);
    });

    const applyManualShipmentDraft = (draft: any) => {
      if (!draft || typeof draft !== 'object') return;
      setEditingOrder(null);
      setActiveTab('form');
      if (draft.nama_pengirim && userIsAdmin) {
        setPengirim(String(draft.nama_pengirim));
      } else if (draft.nama_pengirim && !userAssignedStore) {
        setPengirim(String(draft.nama_pengirim));
      }
      if (draft.delivery_method === 'drop_store') {
        setDeliveryMethod('drop_store');
        if (draft.drop_store_target) setDropStoreTarget(String(draft.drop_store_target));
      } else {
        setDeliveryMethod('expedition');
      }
      if (draft.jasa_kirim) {
        setIsCustomJasaKirim(false);
        setJasaKirim(String(draft.jasa_kirim));
      }
      if (draft.nama_tujuan) setTujuan(String(draft.nama_tujuan));
      if (draft.no_telp_tujuan) setTelpTujuan(String(draft.no_telp_tujuan));
      if (draft.email_customer) setEmailCustomer(String(draft.email_customer));
      if (draft.alamat_tujuan) setAlamatTujuan(String(draft.alamat_tujuan));
      if (draft.notes_paket) setNotesPaket(String(draft.notes_paket));
      if (Array.isArray(draft.items) && draft.items.length > 0) {
        setItems(
          draft.items.map((it: any, idx: number) => ({
            id: `ai-ms-${Date.now()}-${idx}`,
            sku: String(it.sku || '').toUpperCase().trim(),
            nama_produk: String(it.nama_produk || '').trim(),
            size: String(it.size || '-').trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            fulfillment: String(it.fulfillment || 'Gudang').trim(),
            lokasi: String(it.lokasi || '').trim(),
          }))
        );
      }
      onShowToast('✨ Draft Manual Shipment dari AI berhasil diisikan ke formulir. Silakan cek lalu Submit.', 'info');
    };

    const applyPesananTarget = (target: any) => {
      if (!target) return;
      const targetSubTab = target.manualSubTab || 'rekap';
      if (
        targetSubTab === 'rekap' ||
        targetSubTab === 'form' ||
        targetSubTab === 'alteration_repair' ||
        targetSubTab === 'store_services'
      ) {
        setActiveTab(targetSubTab);
        if (targetSubTab === 'store_services') {
          setHasVisitedStoreServices(true);
          if (
            target.storeServiceSubTab === 'barcode' ||
            target.storeServiceSubTab === 'cek_sj' ||
            target.storeServiceSubTab === 'buying_staff' ||
            target.storeServiceSubTab === 'request_produk' ||
            target.storeServiceSubTab === 'label_paket'
          ) {
            setStoreServicesInitialSubTab(target.storeServiceSubTab);
          }
        }
      }
      if (targetSubTab === 'form' && target.draft) {
        applyManualShipmentDraft(target.draft);
      }
      if (targetSubTab === 'rekap') {
        const validStages = ['baru', 'diproses', 'menunggu_pickup', 'selesai', 'batal', 'semua'];
        const validOrderTypes = ['all', 'manual_shipment', 'manual_with_alter', 'alteration_repair'];
        setStageTab(validStages.includes(target.stageTab) ? target.stageTab : 'semua');
        setFilterOrderType(validOrderTypes.includes(target.filterOrderType) ? target.filterOrderType : 'all');
        setFilterAlterStatus('all');
        setFilterStatus('all');
        setFilterStore('all');
        setFilterStoreDirection('all');
        if (target.orderId) {
          const cleanOrderId = String(target.orderId).replace(/^#/, '').trim();
          if (cleanOrderId) setSearchTerm(cleanOrderId);
        }
        loadOrders();
      }
      if (typeof window !== 'undefined') {
        delete (window as any).__wms_pending_pesanan_target;
      }
    };

    if (typeof window !== 'undefined' && (window as any).__wms_pending_pesanan_target) {
      applyPesananTarget((window as any).__wms_pending_pesanan_target);
    }

    const handleOpenPesananTarget = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      applyPesananTarget(detail);
    };

    const handlePrefillManualDraft = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) {
        applyManualShipmentDraft(detail);
        if (typeof window !== 'undefined') {
          delete (window as any).__wms_pending_pesanan_target;
        }
      }
    };

    const handleExternalOrderUpdated = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const updatedOrder: ManualShipmentOrder | undefined = detail?.order;
      if (updatedOrder) {
        const updatedKey = updatedOrder.no_pesanan || (updatedOrder as any).id;
        setOrders((prev) =>
          prev.map((o) => (o.no_pesanan === updatedKey || (o as any).id === updatedKey ? updatedOrder : o))
        );
        setSelectedOrderDetails((prev) =>
          prev && (prev.no_pesanan === updatedKey || (prev as any).id === updatedKey) ? updatedOrder : prev
        );
        setActionSheetOrder((prev) =>
          prev && (prev.no_pesanan === updatedKey || (prev as any).id === updatedKey) ? updatedOrder : prev
        );
      } else {
        void loadOrders();
      }
    };

    window.addEventListener('wms_open_pesanan_target', handleOpenPesananTarget);
    window.addEventListener('wms_prefill_manual_shipment_form', handlePrefillManualDraft);
    window.addEventListener('wms_manual_shipment_updated', handleExternalOrderUpdated);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsubscribe();
      window.removeEventListener('wms_open_pesanan_target', handleOpenPesananTarget);
      window.removeEventListener('wms_prefill_manual_shipment_form', handlePrefillManualDraft);
      window.removeEventListener('wms_manual_shipment_updated', handleExternalOrderUpdated);
    };
  }, []);

  const loadJasaKirim = async () => {
    setLoadingJasaKirim(true);
    try {
      const list = await fetchJasaKirimList();
      setJasaKirimList(list);
    } catch (e) {
      console.warn('Error loading jasa kirim:', e);
    } finally {
      setLoadingJasaKirim(false);
    }
  };

  const loadOutlets = async () => {
    const data = await fetchOutlets();
    setOutlets(data);
  };

  // Sinkronkan indeks ringan data Scan Packing Universal (Manual/Alter) dengan SWR+watermark (~150B),
  // hanya untuk akun Admin/Gudang saat di tab Rekap (0 egress ekstra untuk akun Store).
  useEffect(() => {
    if (isStoreUser || activeTab !== 'rekap') return;
    if (!hasFetchedManualPackingRef.current) {
      hasFetchedManualPackingRef.current = true;
      fetchManualAlterPackingIndex(false)
        .then((m) => setManualPackingMap(m))
        .catch(() => {});
    }

    const handlePackingUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      const src = String(detail?.source_type || detail?.record?.source_type || '');
      if (src && src !== 'manual_shipment' && src !== 'alteration_repair') return;
      fetchManualAlterPackingIndex(false)
        .then((m) => setManualPackingMap(m))
        .catch(() => {});
    };

    window.addEventListener('wms_universal_packing_updated', handlePackingUpdated);
    return () => {
      window.removeEventListener('wms_universal_packing_updated', handlePackingUpdated);
    };
  }, [isStoreUser, activeTab]);

  const loadOrders = async (forceRefresh = false, refreshLiveStock = false) => {
    setLoading(true);
    try {
      const data = await fetchManualShipments(forceRefresh);
      // Sanitize jika ada sisa data lama di mana string JSON masuk ke kolom no_transaksi_customer
      const cleaned = data.map(o => {
        const cleanOrder = { ...o };
        if (cleanOrder.no_transaksi_customer && (cleanOrder.no_transaksi_customer.startsWith('[') || cleanOrder.no_transaksi_customer.startsWith('{'))) {
          if (!cleanOrder.items || cleanOrder.items.length === 0) {
            try {
              const parsed = JSON.parse(cleanOrder.no_transaksi_customer);
              if (Array.isArray(parsed)) cleanOrder.items = parsed;
            } catch {}
          }
          cleanOrder.no_transaksi_customer = cleanOrder.no_pesanan || '';
        }
        return cleanOrder;
      });
      const reversed = [...cleaned].reverse();
      if (forceRefresh) {
        lastFetchedPickingSigRef.current = '';
      }
      setOrders(reversed);

      if (refreshLiveStock) {
        hasFetchedInitialStockRef.current = true;
        fetchManualLiveAvailability(reversed, productCatalogRef.current, { forceRefresh: true })
          .then((m) => {
            m.forEach((_, k) => fetchedStockSkusRef.current.add(k));
            setStockMap(m);
          })
          .catch(() => {});
        if (canViewPickingObstacles) {
          fetchManualPickingProgress(reversed)
            .then((p) => setPickingProgress(p))
            .catch(() => {});
        }
        if (!isStoreUser) {
          fetchManualAlterPackingIndex(forceRefresh)
            .then((m) => setManualPackingMap(m))
            .catch(() => {});
        }
      }

      // Pastikan nomor transaksi customer di form tidak bentrok dengan order yang baru di-load dari server
      // JANGAN mengganti Order ID saat proses submit sedang berjalan agar tidak memicu duplikasi pesanan baru
      if (!isSubmittingOrderRef.current) {
        setTransCustomer(current => {
          if (!current || reversed.some(o => o.no_transaksi_customer && o.no_transaksi_customer.trim().toUpperCase() === current.trim().toUpperCase())) {
            return generateCustomerTransactionNumber(reversed, pengirim);
          }
          return current;
        });
      }
    } catch (e) {
      console.warn('Error in loadOrders:', e);
    } finally {
      setLoading(false);
    }
  };

  /**
   * Force full reload: reset IndexedDB & delta sync cache so ALL data is fetched fresh
   */
  const forceReloadOrders = async () => {
    setLoading(true);
    try {
      await clearDeltaSyncCache('Manual Shipment');
      invalidateManualShipmentsCache(true);
      localStorage.removeItem('wms_cached_manual_shipments'); // Also clear localStorage cache
      await loadOrders(true, true);
      if (onShowToast) onShowToast('Muat ulang penuh selesai.', 'success');
    } catch (e) {
      console.warn('Error in forceReloadOrders:', e);
      if (onShowToast) onShowToast('Gagal muat ulang penuh.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const generateAutoMarketplaceAlterId = () => {
    const today = new Date();
    const y = String(today.getFullYear()).slice(-2);
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `ALT-MS-${y}${m}${d}-${randomHex}`;
  };

  const handleAddItem = () => {
    setItems(prev => [...prev, {
      id: `item-${Date.now()}`, nama_produk: '', sku: '', qty: 1, fulfillment: '', size: ''
    }]);
  };

  const handleSplitItem = (id: string) => {
    setItems(prev => {
      const targetIndex = prev.findIndex(i => i.id === id);
      if (targetIndex === -1) return prev;
      const target = prev[targetIndex];
      const currentQty = Number(target.qty) || 1;
      if (currentQty <= 1) return prev;

      // Kurangi qty target sebanyak 1
      const updatedTarget: ManualShipmentItem = {
        ...target,
        qty: currentQty - 1,
      };

      // Buat baris baru untuk 1 pc yang dipisah dengan fulfillment kosong agar bisa dipilih beda
      const newItem: ManualShipmentItem = {
        ...target,
        id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        qty: 1,
        fulfillment: '',
        no_sj_dealpos: '',
        id_form_alter: '', // Kosongkan agar PIC Store dapat menginput ID Form Alter manual jika berbeda
      };

      const next = [...prev];
      next[targetIndex] = updatedTarget;
      next.splice(targetIndex + 1, 0, newItem);
      return next;
    });
    onShowToast('1 pcs produk berhasil dipisahkan ke baris baru. Silakan tentukan fulfillment yang berbeda.', 'info');
  };

  const handleRemoveItem = (id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
  };

  const handleToggleItemAlteration = (id: string, checked: boolean) => {
    setItems(prev => prev.map(item => {
      if (item.id === id) {
        return {
          ...item,
          needs_alteration: checked,
          id_form_alter: checked ? (item.id_form_alter || '') : undefined,
          layanan_type: checked ? (item.layanan_type || 'alteration') : undefined,
          alteration_status: checked ? (item.alteration_status || 'antrian') : undefined,
          kondisi: checked ? (item.kondisi || 'Kondisi baru / baik') : undefined,
          alteration_detail: checked ? (item.alteration_detail || '') : undefined,
        };
      }
      return item;
    }));
  };

  const handleItemChange = (id: string, field: keyof ManualShipmentItem, value: any) => {
    setItems(prev => prev.map(item => {
      if (item.id === id) {
        return { ...item, [field]: value };
      }
      return item;
    }));
  };

  // Upload Foto Alterasi Store langsung ke Google Drive via GAS Web App
  const handleUploadItemFiles = async (itemId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;

    setUploadingItemIds((prev) => ({ ...prev, [itemId]: true }));
    setUploadProgressText((prev) => ({ ...prev, [itemId]: `Mengompresi 0/${files.length} foto...` }));

    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadProgressText((prev) => ({ ...prev, [itemId]: `Mengunggah foto ${i + 1}/${files.length} ke Google Drive...` }));

        // 1. Kompresi gambar HD via HTML5 Canvas (Google Drive, 0 egress Supabase)
        const compressed = await compressImage(file, 1920, 0.85);

        // 2. Upload langsung ke Google Drive
        const cleanName = `Alter_Store_${itemId.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}_${i + 1}.jpg`;
        const res = await uploadImageToGdrive(compressed.dataUrl, cleanName);

        if (res.success && res.url) {
          uploadedUrls.push(res.url);
        } else {
          console.warn('Gagal upload 1 foto ke GDrive:', res.error);
        }
      }

      if (uploadedUrls.length > 0) {
        setItems((prev) =>
          prev.map((it) => {
            if (it.id === itemId) {
              return {
                ...it,
                foto_urls: [...(it.foto_urls || []), ...uploadedUrls],
              };
            }
            return it;
          })
        );
        onShowToast(`${uploadedUrls.length} foto berhasil diunggah ke Google Drive!`, 'success');
      } else {
        onShowToast('Gagal mengupload foto ke Google Drive. Cek koneksi.', 'error');
      }
    } catch (err: any) {
      console.error('Error uploading photos to Drive:', err);
      onShowToast(err?.message || 'Gagal memproses foto', 'error');
    } finally {
      setUploadingItemIds((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      setUploadProgressText((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
    }
  };

  const handleCameraPhotoUploaded = (itemId: string, gdriveUrl: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id === itemId) {
          return {
            ...it,
            foto_urls: [...(it.foto_urls || []), gdriveUrl],
          };
        }
        return it;
      })
    );
    onShowToast('Foto kamera berhasil disimpan ke Google Drive!', 'success');
  };

  const handleRemoveItemPhoto = (itemId: string, photoIdx: number) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id === itemId) {
          const updatedPhotos = (it.foto_urls || []).filter((_, idx) => idx !== photoIdx);
          return {
            ...it,
            foto_urls: updatedPhotos,
          };
        }
        return it;
      })
    );
    onShowToast('Foto dihapus dari item', 'info');
  };

  const buildOrderItemsSignature = (list?: ManualShipmentOrder['items']): string => {
    if (!Array.isArray(list) || list.length === 0) return '';
    return list
      .map((it) => `${String(it.sku || it.nama_produk || '').trim().toUpperCase()}:${Math.max(1, Number(it.qty) || 1)}`)
      .sort()
      .join('|');
  };

  const normalizeDigits = (val?: string): string => String(val || '').replace(/\D+/g, '');

  const normalizeDealposSet = (val?: string | string[]): string[] => {
    const arr = Array.isArray(val) ? val : String(val || '').split(',');
    return arr.map((s) => s.trim().toUpperCase()).filter(Boolean).sort();
  };

  const findPotentialDuplicateOrders = (
    candidate: ManualShipmentOrder,
    existingOrders: ManualShipmentOrder[]
  ): ManualShipmentOrder[] => {
    const candStore = String(candidate.nama_pengirim || '').trim().toLowerCase();
    const candPhone = normalizeDigits(candidate.no_telp_tujuan);
    const candName = String(candidate.nama_tujuan || '').trim().toLowerCase();
    const candItemsSig = buildOrderItemsSignature(candidate.items);
    const candDealpos = normalizeDealposSet(candidate.no_transaksi_pengirim);
    const windowMs = 72 * 60 * 60 * 1000;
    const nowMs = Date.now();

    return existingOrders.filter((ord) => {
      const statusLower = String(ord.status || '').trim().toLowerCase();
      if (statusLower === 'batal' || statusLower === 'deleted') return false;
      const ordId = String(ord.no_pesanan || '').trim().toUpperCase();
      if (ordId.startsWith('AR-') || ordId.startsWith('ALT-') || ordId.startsWith('RTR-')) return false;
      if (ord.order_type === 'alteration_repair') return false;

      if (ord.created_at) {
        const createdMs = Date.parse(ord.created_at);
        if (Number.isFinite(createdMs) && nowMs - createdMs > windowMs) return false;
      }

      const ordStore = String(ord.nama_pengirim || '').trim().toLowerCase();
      if (candStore && ordStore && candStore !== ordStore) return false;

      const ordItemsSig = buildOrderItemsSignature(ord.items);
      const ordPhone = normalizeDigits(ord.no_telp_tujuan);
      const ordName = String(ord.nama_tujuan || '').trim().toLowerCase();
      const ordDealpos = normalizeDealposSet(ord.no_transaksi_pengirim);

      const sameItems = !!candItemsSig && candItemsSig === ordItemsSig;
      const samePhone = !!candPhone && candPhone.length >= 7 && candPhone === ordPhone;
      const sameName = !!candName && candName === ordName;
      const hasSharedDealpos =
        candDealpos.length > 0 &&
        ordDealpos.length > 0 &&
        candDealpos.some((d) => ordDealpos.includes(d));

      if (sameItems && (samePhone || sameName)) return true;
      if (hasSharedDealpos && (samePhone || sameName || sameItems)) return true;
      return false;
    }).slice(0, 5);
  };

  const executeOrderSubmit = async (orderData: ManualShipmentOrder, isEdit: boolean) => {
    // Kunci sinkron anti double-click / double-tap sebelum React re-render
    if (isSubmittingOrderRef.current) return;
    isSubmittingOrderRef.current = true;
    setIsSubmittingOrder(true);

    try {
      let finalPayload = orderData;
      if (!isEdit) {
        const existingMatch = orders.some(
          (o) =>
            (o.no_pesanan && o.no_pesanan.trim().toUpperCase() === String(orderData.no_pesanan || '').trim().toUpperCase()) ||
            (o.no_transaksi_customer && o.no_transaksi_customer.trim().toUpperCase() === String(orderData.no_transaksi_customer || '').trim().toUpperCase())
        );
        if (existingMatch) {
          const freshId = generateCustomerTransactionNumber(orders, orderData.nama_pengirim);
          finalPayload = {
            ...orderData,
            no_pesanan: freshId,
            no_transaksi_customer: freshId,
          };
        }
      }

      const result = isEdit
        ? await editManualShipment(finalPayload)
        : await submitManualShipment(finalPayload);

      if (!result.success) {
        onShowToast(result.message || (isEdit ? 'Gagal update pesanan' : 'Gagal submit pesanan'), 'error');
        return;
      }

      onShowToast(isEdit ? 'Pesanan berhasil diupdate' : 'Pesanan berhasil disubmit', 'success');

      const savedKey = finalPayload.no_pesanan || (finalPayload as any).id;
      const nextOrdersForReset = isEdit
        ? orders.map((o) =>
            o.no_pesanan === savedKey || (o as any).id === savedKey ? { ...o, ...finalPayload } : o
          )
        : [finalPayload, ...orders.filter((o) => (o.no_pesanan || (o as any).id) !== savedKey)];

      if (isEdit) {
        setOrders((prev) =>
          prev.map((o) =>
            o.no_pesanan === savedKey || (o as any).id === savedKey ? { ...o, ...finalPayload } : o
          )
        );
        setSelectedOrderDetails((prev) =>
          prev && (prev.no_pesanan === savedKey || (prev as any).id === savedKey)
            ? { ...prev, ...finalPayload }
            : prev
        );
        setActionSheetOrder((prev) =>
          prev && (prev.no_pesanan === savedKey || (prev as any).id === savedKey)
            ? { ...prev, ...finalPayload }
            : prev
        );
        setPrintPayload((prev) =>
          prev && prev.orders.some((o) => (o.no_pesanan || (o as any).id) === savedKey) ? null : prev
        );
      } else {
        setOrders((prev) => {
          if (prev.some((o) => (o.no_pesanan || (o as any).id) === savedKey)) return prev;
          return [finalPayload, ...prev];
        });
      }

      const actorName = session?.name || getUserPersonName(session?.username) || session?.username || 'Tim WMS';
      const editChanges = isEdit && editingOrder ? generateOrderUpdateDiff(editingOrder, finalPayload) : [];
      const editMessage = isEdit && editingOrder
        ? formatOrderUpdateMessage(editingOrder, finalPayload, editChanges, actorName)
        : '';

      if (isEdit) {
        setUpdateSuccessModal({
          order: finalPayload,
          message: editMessage,
          changes: editChanges,
        });
      }

      // Reset form & pindah ke Rekap SEGERA tanpa menunggu notifikasi Live Chat (mencegah submit ulang!)
      setDuplicateConfirmData(null);
      resetForm(nextOrdersForReset);
      setActiveTab('rekap');

      // Efek samping berjalan di background agar tidak memblokir / menahan form tetap terbuka
      if (isEdit) {
        syncAutoPickingTaskForManualOrder(finalPayload, {
          isEdit: true,
          productCatalog,
        }).then((pickRes) => {
          if (pickRes.status === 'updated') {
            onShowToast(
              `📋 Tugas Picking ${finalPayload.no_pesanan} ikut diperbarui (${pickRes.itemCount} SKU Marketplace)`,
              'info'
            );
          } else if (pickRes.status === 'removed') {
            onShowToast(
              `📋 Tugas Picking PENDING ${finalPayload.no_pesanan} dihapus (tidak ada item Marketplace)`,
              'info'
            );
          } else if (pickRes.status === 'error') {
            onShowToast(
              `⚠️ Pesanan tersimpan, namun Tugas Picking gagal disinkronkan: ${pickRes.message || 'Cek koneksi'}`,
              'warning'
            );
          }
        }).catch((pickErr) => {
          console.warn('Auto picking sync error:', pickErr);
        });
      }

      triggerOrderEmailNotifications(
        finalPayload,
        isEdit ? 'status_diproses' : 'submit'
      ).then((res) => {
        if (res.storeSent || res.customerSent) {
          const targets = [res.storeSent && 'Store PIC', res.customerSent && 'Customer'].filter(Boolean).join(' & ');
          onShowToast(`✉️ Email resmi Chocochips terkirim ke ${targets}!`, 'success');
        }
      }).catch((err) => console.warn('Email notification error:', err));

      notifyOrderSubmittedToChat(finalPayload, {
        isEdit,
        diffChanges: isEdit ? editChanges : undefined,
        actorName,
      }).then((res) => {
        if (res.requesterSent || res.interStoreSentCount > 0) {
          onShowToast(
            isEdit
              ? 'Pembaruan pesanan dikirim ke Grup Live Chat WMS!'
              : `Notifikasi pesanan dikirim ke Grup Live Chat WMS (${finalPayload.nama_pengirim})`,
            'info'
          );
        }
      }).catch((err) => console.warn('Chat notification error:', err));

      void loadOrders(true);
    } catch (err: any) {
      onShowToast(err?.message || (isEdit ? 'Gagal update pesanan' : 'Gagal submit pesanan'), 'error');
    } finally {
      isSubmittingOrderRef.current = false;
      setIsSubmittingOrder(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Kunci sinkron anti double-click / double-tap sebelum validasi & sebelum React re-render
    if (isSubmittingOrderRef.current || isSubmittingOrder) return;

    // Validasi otorisasi: Store tidak boleh mengedit pesanan yang sudah ada
    if (editingOrder && !userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang memiliki izin mengedit pesanan.', 'error');
      return;
    }

    // Validasi Kelengkapan Data Pengirim & PIC
    if (!pengirim || !pengirim.trim()) {
      onShowToast('Store / Cabang Pengirim wajib dipilih/diisi', 'warning');
      return;
    }
    if (!picStore || !picStore.trim()) {
      onShowToast('Nama PIC Store (Nama Orang yang menginput pesanan) wajib diisi secara manual!', 'warning');
      return;
    }
    if (isStoreOrOutletName(picStore, pengirim, outlets)) {
      onShowToast('Kolom PIC Store wajib diisi dengan NAMA ORANG (staf yang menginput pesanan), BUKAN nama toko/cabang!', 'error');
      return;
    }
    if (!telpPengirim || !telpPengirim.trim()) {
      onShowToast('No. Telp Store wajib diisi agar notifikasi konfirmasi WhatsApp dapat terkirim', 'warning');
      return;
    }
    if (!transPengirim || !transPengirim.trim()) {
      onShowToast('No. Transaksi DealPOS wajib diisi', 'warning');
      return;
    }
    if (deliveryMethod === 'expedition') {
      const finalCourierCheck = (isCustomJasaKirim ? customJasaKirim : jasaKirim).trim();
      if (!finalCourierCheck) {
        onShowToast('Jasa kirim / ekspedisi wajib dipilih', 'warning');
        return;
      }
    } else {
      const effectiveDropStore =
        userAssignedStore ||
        (pengirim && !pengirim.toLowerCase().includes('gudang') ? pengirim : '') ||
        dropStoreTarget;
      if (!effectiveDropStore || !effectiveDropStore.trim()) {
        onShowToast('Outlet / Store tujuan Drop Off wajib dipilih', 'warning');
        return;
      }
    }
    if (!tujuan || !tujuan.trim() || !telpTujuan || !telpTujuan.trim() || !alamatTujuan || !alamatTujuan.trim()) {
      onShowToast('Harap lengkapi Data Customer (Nama Tujuan, No. Telp, Alamat)', 'warning');
      return;
    }
    if (items.length === 0 || items.some(i => !i.nama_produk || !i.fulfillment)) {
      onShowToast('Harap lengkapi item produk dan pilihan fulfillment toko', 'warning');
      return;
    }

    // Validasi Item yang membutuhkan Alteration
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.needs_alteration) {
        if (!it.id_form_alter || !it.id_form_alter.trim()) {
          onShowToast(`Item #${i + 1} (${it.nama_produk || it.sku}): No. ID Form Alter wajib diisi manual oleh Store (baik fulfillment Store maupun Marketplace)`, 'warning');
          return;
        }
        if (!it.alteration_detail || !it.alteration_detail.trim()) {
          onShowToast(`Item #${i + 1} (${it.nama_produk || it.sku}): Rincian instruksi alteration/permak wajib diisi`, 'warning');
          return;
        }
      }
    }

    // 1. Satu Order ID Tunggal yang 100% Konsisten di seluruh sistem (Form, Rekap, Input Resi, Label, WA)
    let finalOrderId = editingOrder
      ? (editingOrder.no_pesanan || editingOrder.no_transaksi_customer || '').trim()
      : transCustomer.trim();
    const expectedPrefix = pengirim ? `MS${getStoreCode(pengirim)}-` : 'MS-';

    if (!editingOrder) {
      if (!finalOrderId || !finalOrderId.startsWith(expectedPrefix) || !isTransactionNumberUnique(finalOrderId, orders)) {
        finalOrderId = generateCustomerTransactionNumber(orders, pengirim);
        setTransCustomer(finalOrderId);
      }
    }

    // 2. Ambil nilai jasa kirim
    const finalJasaKirim = (isCustomJasaKirim ? customJasaKirim : jasaKirim).trim();

    // 3. Gunakan Order ID tunggal yang sama persis untuk no_pesanan & no_transaksi_customer
    const uniquePesananId = finalOrderId;
    const finalTransCustomer = finalOrderId;

    const orderData: ManualShipmentOrder = {
      ...(editingOrder || {}),
      no_pesanan: uniquePesananId,
      nama_pengirim: pengirim.trim(),
      pic_store: picStore.trim(),
      no_telp_store: telpPengirim.trim(),
      email_store: emailStore.trim(),
      no_transaksi_pengirim: transPengirim.split(',').map(s => s.trim()).filter(Boolean),
      nama_tujuan: tujuan.trim(),
      no_telp_tujuan: telpTujuan.trim(),
      email_customer: emailCustomer.trim(),
      alamat_tujuan: alamatTujuan.trim(),
      notes_paket: notesPaket.trim(),
      no_transaksi_customer: finalTransCustomer,
      jasa_kirim: finalJasaKirim,
      items: items.map((it) => {
        const cleanSku = String(it.sku || '').trim().toUpperCase();
        const master = cleanSku ? lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size) : null;
        const officialName = (master && master.found) ? master.nama_produk : (it.nama_produk || cleanSku);
        const officialSize = (master && master.found)
          ? (master.size ? master.size : 'Default')
          : (!isCorruptedColorCodeSize(cleanSku, it.size) && it.size ? it.size : 'Default');
        return {
          ...it,
          nama_produk: officialName,
          size: officialSize,
          qty: Math.max(1, Number(it.qty) || 1),
          no_sj_dealpos: editingOrder ? (it.no_sj_dealpos || '') : '',
        };
      }),
      status: editingOrder ? editingOrder.status : 'diterima',
      no_resi: editingOrder ? (editingOrder.no_resi || '') : '',
      created_at: editingOrder ? editingOrder.created_at : new Date().toISOString(),
      submitted_by: editingOrder
        ? editingOrder.submitted_by
        : `${picStore.trim()} (${pengirim.trim()})`
    };

    // Deteksi duplikat 0-egress (hanya memeriksa daftar orders di memori lokal)
    if (!editingOrder) {
      const potentialDuplicates = findPotentialDuplicateOrders(orderData, orders);
      if (potentialDuplicates.length > 0) {
        setDuplicateConfirmData({ orderData, matches: potentialDuplicates });
        return;
      }
    }

    await executeOrderSubmit(orderData, Boolean(editingOrder));
  };

  const resetForm = (referenceOrders?: ManualShipmentOrder[]) => {
    const baseOrders = referenceOrders || orders;
    setEditingOrder(null);
    setPicStore('');
    setEmailStore('');
    setTransPengirim('');
    setDeliveryMethod('expedition');
    setDropStoreTarget('');
    setJasaKirim('');
    setCustomJasaKirim('');
    setIsCustomJasaKirim(false);
    setTujuan('');
    setTelpTujuan('');
    setEmailCustomer('');
    setAlamatTujuan('');
    setNotesPaket('');
    setTransCustomer(generateManualShipmentOrderId(baseOrders, pengirim));
    setItems([]);
  };

  const handleScanProduct = async (sku: string) => {
    const cleanSku = (sku || '').trim().toUpperCase();
    if (!cleanSku) return;

    let product = buildProductLookupMap(productCatalog).get(cleanSku);
    if (!product) {
      // Live fallback lookup in Supabase if not present in local cache
      try {
        const liveItems = await searchActiveProductsLive(cleanSku);
        if (liveItems && liveItems.length > 0) {
          product = liveItems.find(p => (p.k || (p as any).sku || '').toUpperCase() === cleanSku) || liveItems[0];
        }
      } catch (err) {
        console.warn('Live lookup error for SKU:', cleanSku, err);
      }
    }

    if (!product) {
      onShowToast(`SKU ${cleanSku} tidak terdaftar di database!`, 'error');
      return;
    }

    setItems(prev => {
      const existing = prev.find(i => i.sku.toUpperCase() === product!.k.toUpperCase());
      if (existing) {
        // Increment qty hanya pada baris pertama yang cocok
        return prev.map(i => i.id === existing.id ? { ...i, qty: (Number(i.qty) || 0) + 1 } : i);
      }
      
      const master = lookupProductBySku(product!.k, productCatalog, product!.p || (product as any).nama_produk, product!.s);
      const displayNama = master.found ? master.nama_produk : (product!.p || (product as any).nama_produk || product!.n || 'Unknown Product');
      const cleanSize = master.found
        ? (master.size || '')
        : (!isCorruptedColorCodeSize(product!.k, product!.s) && product!.s ? product!.s : '');
      return [...prev, {
        id: `item-${Date.now()}`,
        nama_produk: displayNama,
        sku: product!.k,
        qty: 1,
        fulfillment: '',
        size: cleanSize
      }];
    });
    onShowToast(`Berhasil menambahkan ${product.p || (product as any).nama_produk || product.n || product.k}`, 'success');
  };

  const renderForm = () => (
    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200/90 dark:border-slate-800 overflow-hidden transition-colors">
      <div className="p-4 sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-3.5 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <Package className="w-5 h-5" />
            </div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                {editingOrder ? 'Edit Pesanan Manual Shipment' : 'Form Pengiriman Manual Shipment'}
              </h2>
              <PageInfoButton title="Form Manual Shipment">
                <p>Input data pesanan store untuk pengiriman ke customer.</p>
              </PageInfoButton>
            </div>
          </div>
          {pengirim && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              {pengirim}
            </span>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Top Row: Order ID, Metode Penyerahan & Jasa Kirim (Balanced 3-Column Layout) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5 items-start p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
            {/* Kolom 1: Order ID Otomatis (Read-Only Chip + Salin 1-Klik) */}
            <div className="md:col-span-2 lg:col-span-4 min-w-0">
              <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                  Order ID Manual Shipment
                </span>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  Otomatis
                </span>
              </div>
              <div className="h-10 px-3 rounded-lg border border-dashed border-slate-300/90 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900/60 flex items-center justify-between gap-2">
                <span
                  className={`font-mono font-bold text-xs sm:text-sm tracking-wide truncate select-all ${
                    transCustomer
                      ? 'text-slate-700 dark:text-slate-200'
                      : 'text-slate-400 dark:text-slate-500 font-normal'
                  }`}
                  title={transCustomer || 'Pilih store pengirim terlebih dahulu'}
                >
                  {transCustomer || 'Pilih store pengirim...'}
                </span>
                <button
                  type="button"
                  disabled={!transCustomer}
                  onClick={async () => {
                    if (!transCustomer) return;
                    try {
                      await navigator.clipboard.writeText(transCustomer);
                      onShowToast(`Order ID ${transCustomer} disalin`, 'success');
                    } catch {
                      onShowToast('Gagal menyalin Order ID', 'warning');
                    }
                  }}
                  title="Salin Order ID"
                  aria-label="Salin Order ID"
                  className="p-1.5 -mr-1 rounded-md text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Kolom 2: Metode Penyerahan (In-Form Segmented Control) */}
            <div className="lg:col-span-4 min-w-0">
              <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                  Metode Penyerahan <span className="text-red-500">*</span>
                </span>
              </div>
              <FormSegmentedControl<'expedition' | 'drop_store'>
                ariaLabel="Metode Penyerahan Pesanan"
                size="md"
                fullWidth
                value={deliveryMethod}
                onChange={(nextMethod) => {
                  setDeliveryMethod(nextMethod);
                  if (nextMethod === 'expedition') {
                    setIsCustomJasaKirim(false);
                    if (jasaKirim.toLowerCase().includes('drop ke store')) {
                      setJasaKirim('');
                    }
                    if (alamatTujuan.trim().startsWith('[DROP OFF STORE]')) {
                      setAlamatTujuan('');
                    }
                  } else {
                    setIsCustomJasaKirim(false);
                    setJasaKirim('Drop ke Store');
                    const target =
                      userAssignedStore ||
                      (pengirim && !pengirim.toLowerCase().includes('gudang') ? pengirim : '') ||
                      dropStoreTarget;
                    if (target) {
                      setDropStoreTarget(target);
                      const contact = getStoreContact(target);
                      setAlamatTujuan(
                        `[DROP OFF STORE]: ${target} - ${contact.alamat_store || 'Outlet Store Chocochips'}`
                      );
                      if (contact.no_wa && !telpTujuan) {
                        setTelpTujuan(contact.no_wa);
                      }
                    }
                  }
                }}
                options={[
                  { id: 'expedition', label: 'Kirim via Ekspedisi', shortLabel: 'Ekspedisi', icon: Truck },
                  { id: 'drop_store', label: 'Drop ke Store', shortLabel: 'Drop Store', icon: Building2 },
                ]}
              />
            </div>

            {/* Kolom 3: Jasa Kirim / Ekspedisi atau Outlet Tujuan Drop Off */}
            <div className="lg:col-span-4 min-w-0">
              {deliveryMethod === 'expedition' ? (
                <>
                  <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                      Jasa Kirim / Ekspedisi <span className="text-red-500">*</span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await loadJasaKirim();
                        onShowToast('Daftar jasa kirim berhasil dimuat ulang', 'info');
                      }}
                      disabled={loadingJasaKirim}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      title="Muat ulang daftar jasa kirim dari database"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingJasaKirim ? 'animate-spin' : ''}`} />
                      <span>Muat Ulang</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    <ResponsiveSelect
                      options={jasaKirimSelectOptions}
                      value={isCustomJasaKirim ? '__custom__' : jasaKirim}
                      onChange={(val) => {
                        if (val === '__custom__') {
                          setIsCustomJasaKirim(true);
                          setJasaKirim(customJasaKirim);
                        } else {
                          setIsCustomJasaKirim(false);
                          setJasaKirim(val);
                        }
                      }}
                      ariaLabel="Pilih Jasa Kirim / Ekspedisi"
                      title="Pilih Jasa Kirim / Ekspedisi"
                      placeholder="Pilih jasa kirim / ekspedisi"
                      size="md"
                      className="w-full !rounded-lg text-xs sm:text-sm"
                    />
                    {isCustomJasaKirim && (
                      <input
                        type="text"
                        value={customJasaKirim}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomJasaKirim(val);
                          setJasaKirim(val);
                        }}
                        placeholder="Ketik nama ekspedisi manual..."
                        className="w-full h-9 rounded-lg border border-indigo-300 dark:border-indigo-700 shadow-2xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs px-3 bg-indigo-50/40 dark:bg-indigo-950/40 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500"
                        autoFocus
                        required
                      />
                    )}
                  </div>
                </>
              ) : (
                (() => {
                  const effectiveStore =
                    userAssignedStore ||
                    (pengirim && !pengirim.toLowerCase().includes('gudang') ? pengirim : '');
                  return (
                    <>
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                          Outlet Tujuan Drop Off <span className="text-red-500">*</span>
                        </span>
                      </div>
                      {effectiveStore ? (
                        <div>
                          <div className="min-h-10 px-3 py-1.5 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span className="text-xs font-bold text-amber-950 dark:text-amber-100 truncate" title={effectiveStore}>
                              Drop Off: {effectiveStore}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                            Alamat toko terisi otomatis
                          </p>
                        </div>
                      ) : (
                        <ResponsiveSelect
                          options={outletsSelectOptions}
                          value={dropStoreTarget}
                          onChange={(targetStore) => {
                            setDropStoreTarget(targetStore);
                            if (targetStore) {
                              const contact = getStoreContact(targetStore);
                              setAlamatTujuan(
                                `[DROP OFF STORE]: ${targetStore} - ${contact.alamat_store || 'Outlet Store Chocochips'}`
                              );
                              if (contact.no_wa && !telpTujuan) {
                                setTelpTujuan(contact.no_wa);
                              }
                              setJasaKirim('Drop ke Store');
                            }
                          }}
                          ariaLabel="Pilih Outlet Tujuan Drop Off"
                          title="Pilih Outlet Tujuan Drop Off"
                          placeholder="Pilih outlet tujuan drop off"
                          size="md"
                          className="w-full !rounded-lg text-xs sm:text-sm border-amber-300 dark:border-amber-700/80"
                        />
                      )}
                    </>
                  );
                })()
              )}
            </div>
          </div>

          {/* Section 1: Data Pengirim */}
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-slate-200 dark:border-slate-700/80 pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Data Pengirim (Store)
              </h3>
              {pengirim && (
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  {pengirim}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-start">
              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    Store / Cabang Pengirim <span className="text-red-500">*</span>
                  </span>
                </div>
                <ResponsiveSelect
                  options={outletsSelectOptions}
                  value={pengirim}
                  disabled={!userIsAdmin && !!userAssignedStore}
                  onChange={(newStore) => {
                    setPengirim(newStore);
                    setTransCustomer(generateManualShipmentOrderId(orders, newStore));
                    const contact = getStoreContact(newStore);
                    if (contact && contact.no_wa) {
                      setTelpPengirim(contact.no_wa);
                    }
                  }}
                  ariaLabel="Store / Cabang Pengirim"
                  title="Pilih Store / Cabang Pengirim"
                  placeholder="Pilih store pengirim"
                  size="md"
                  className={`w-full !rounded-lg text-xs sm:text-sm ${
                    !userIsAdmin && !!userAssignedStore
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      : ''
                  }`}
                />
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                  {!userIsAdmin && !!userAssignedStore
                    ? 'Nama cabang toko terkunci otomatis sesuai login Store'
                    : 'Nama cabang toko pengirim'}
                </p>
              </div>
              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    PIC Store <span className="text-red-500 font-bold">*</span>
                  </label>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 shrink-0 whitespace-nowrap">Wajib manual</span>
                </div>
                <input
                  type="text"
                  value={picStore}
                  onChange={(e) => setPicStore(e.target.value)}
                  className={`w-full h-10 rounded-lg border shadow-xs focus:ring-1 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 px-3 font-semibold ${
                    picStore.trim() && isStoreOrOutletName(picStore, pengirim, outlets)
                      ? 'border-red-500 focus:border-red-500 focus:ring-red-500'
                      : 'border-slate-300 dark:border-slate-700 focus:border-indigo-500 focus:ring-indigo-500'
                  }`}
                  placeholder="Nama PIC Store yang menginput..."
                  required
                />
                {picStore.trim() && isStoreOrOutletName(picStore, pengirim, outlets) ? (
                  <p className="text-[10px] text-red-600 dark:text-red-400 font-bold mt-1">
                    Jangan diisi nama toko — ketik nama PIC yang menginput pesanan.
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                    Wajib diisi manual oleh PIC yang menginput pesanan
                  </p>
                )}
              </div>
              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    No. Telp Store (WhatsApp) <span className="text-red-500 font-bold">*</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={telpPengirim}
                  onChange={(e) => setTelpPengirim(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 px-3 font-mono font-semibold"
                  placeholder="08..."
                  required
                />
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Notifikasi konfirmasi & resi dikirim ke nomor ini</p>
              </div>
              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    Email Store / PIC (Opsional)
                  </label>
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold shrink-0 whitespace-nowrap">Notif Submit & WH</span>
                </div>
                <input
                  type="email"
                  value={emailStore}
                  onChange={(e) => setEmailStore(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 px-3 font-sans"
                  placeholder="store@chocochips.co.id (opsional)"
                />
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Notifikasi update progress & resi dikirim ke email ini jika diisi</p>
              </div>
              <div className="md:col-span-2">
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    No. Transaksi DealPOS <span className="text-red-500 font-bold">*</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={transPengirim}
                  onChange={(e) => setTransPengirim(e.target.value)}
                  placeholder="Contoh: 26.09.00023 (bisa lebih dari 1, pisahkan koma)"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 px-3 font-mono"
                  required
                />
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                  Format DealPOS: <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">26.09.00023</span> (bisa lebih dari 1 transaksi jika digabung, pisahkan tanda koma)
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Data Customer & Alamat Tujuan */}
          <div>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700/80 pb-2 mb-3 flex-wrap gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Data Customer &amp; Alamat Tujuan</span>
              </h3>
              {deliveryMethod === 'drop_store' && (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-2.5 py-0.5 rounded-full">
                  <Building2 className="w-3 h-3" />
                  <span>Drop ke Store{dropStoreTarget ? `: ${dropStoreTarget}` : ''}</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-start">
              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    Nama Tujuan / Customer <span className="text-red-500">*</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={tujuan}
                  onChange={(e) => setTujuan(e.target.value)}
                  placeholder="Nama lengkap customer"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 px-3"
                  required
                />
              </div>
              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    No. Telp Tujuan (WhatsApp) <span className="text-red-500">*</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={telpTujuan}
                  onChange={(e) => setTelpTujuan(e.target.value)}
                  placeholder="08..."
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 px-3 font-mono"
                  required
                />
              </div>
              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    Email Customer (Opsional)
                  </label>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold shrink-0 whitespace-nowrap">KOP Chocochips</span>
                </div>
                <input
                  type="email"
                  value={emailCustomer}
                  onChange={(e) => setEmailCustomer(e.target.value)}
                  placeholder="customer@email.com (opsional)"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 px-3 font-sans"
                />
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Email formal &amp; tabel rincian ber-kop Chocochips</p>
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Alamat Lengkap Tujuan <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={alamatTujuan}
                  onChange={(e) => setAlamatTujuan(e.target.value)}
                  placeholder="Jalan, No. Rumah, RT/RW, Kelurahan, Kecamatan, Kota/Kabupaten, Kode Pos"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 py-2 px-3"
                  rows={2}
                  required
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notes Tambahan Paket (Opsional)
                </label>
                <input
                  type="text"
                  value={notesPaket}
                  onChange={(e) => setNotesPaket(e.target.value)}
                  placeholder="Contoh: Jangan dibanting, titip di satpam, dll."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 py-2 px-3"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Item Pesanan */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-3 border-b border-slate-200 dark:border-slate-700/80 pb-2 flex justify-between items-center">
              <span className="flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Item Pesanan
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncCatalog}
                  disabled={isSyncingCatalog}
                  className="flex items-center gap-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 px-2 py-0.5 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer shadow-2xs"
                  title="Sinkronkan katalog produk terbaru dari database"
                >
                  <RefreshCw className={`w-3 h-3 ${isSyncingCatalog ? 'animate-spin' : ''}`} />
                  <span>{isSyncingCatalog ? 'Sinkronisasi...' : `${productCatalog.length} Produk`}</span>
                </button>
                <span className="text-[11px] font-semibold text-slate-500">
                  {items.length} Baris Produk
                </span>
              </div>
            </h3>

            {/* Scan / Add Product */}
            <div className="mb-4">
              <PhysicalScanInput 
                onScan={handleScanProduct}
                products={productCatalog}
                placeholder="KETIK SKU ATAU SCAN BARCODE..."
              />
            </div>

            <div className="space-y-3">
              {items.length === 0 && (
                <div className="text-center py-8 text-slate-400 dark:text-slate-500 bg-slate-50/60 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                  <ShoppingBag className="w-10 h-10 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  <div className="font-semibold text-slate-600 dark:text-slate-400 text-xs">Belum ada item pesanan</div>
                  <div className="text-[11px]">Ketik SKU produk atau scan barcode untuk menambahkan ke pesanan</div>
                </div>
              )}
              {items.map((item) => (
                  <div key={item.id} className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 relative transition-colors">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      {/* Product Name */}
                      <div className="md:col-span-5 flex flex-col justify-center">
                        <label className="block text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500 mb-0.5">Nama Produk</label>
                        <div className="font-semibold text-slate-800 dark:text-white text-xs truncate" title={item.nama_produk}>
                          {item.nama_produk}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                          SKU: {item.sku}
                        </div>
                      </div>

                      {/* QTY */}
                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500 mb-0.5">Qty</label>
                        <NumberInput
                          min={1}
                          value={item.qty ?? 1}
                          selectOnFocus
                          onValueChange={(val) => handleItemChange(item.id, 'qty', Math.max(1, val))}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 text-xs focus:ring-indigo-500 focus:border-indigo-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white py-1 px-2.5 font-bold"
                          required
                        />
                        {Number(item.qty) > 1 && (
                          <button
                            type="button"
                            onClick={() => handleSplitItem(item.id)}
                            className="mt-1.5 w-full flex items-center justify-center gap-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/70 dark:hover:bg-indigo-900/80 px-1.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer shadow-2xs"
                            title="Pisahkan 1 pcs ke baris baru agar bisa memilih fulfillment yang berbeda (contoh: 1 Marketplace, 1 Store)"
                          >
                            <GitFork className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                            <span>Split Fulfil</span>
                          </button>
                        )}
                      </div>

                      {/* Fulfillment */}
                      <div className="md:col-span-4">
                        <label className="block text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500 mb-0.5">Fulfillment</label>
                        <ResponsiveSelect
                          options={fulfillmentSelectOptions}
                          value={item.fulfillment}
                          onChange={(val) => handleItemChange(item.id, 'fulfillment', val)}
                          ariaLabel="Pilih Sumber Fulfillment"
                          title="Pilih Sumber Fulfillment"
                          placeholder="Pilih fulfillment"
                          size="sm"
                          className="w-full !rounded-lg"
                        />

                        {/* Input No SJ DealPOS (MKT -> Store) khusus Admin WH saat Edit, Store/Form Baru hanya View */}
                        {(item.fulfillment || '').toLowerCase().includes('marketplace') && (
                          editingOrder && userIsAdmin && !isStoreUser ? (
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 shrink-0">No SJ Delivery (MKT➔Store):</span>
                              <input
                                type="text"
                                value={item.no_sj_dealpos || ''}
                                onChange={(e) => handleItemChange(item.id, 'no_sj_dealpos', e.target.value)}
                                placeholder="Diisi Admin WH (Cth: Transfer Order #26.10.00195)"
                                className="w-full rounded border border-amber-300 dark:border-amber-700/80 bg-amber-50/50 dark:bg-amber-950/40 text-[11px] font-mono py-0.5 px-1.5 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                              />
                            </div>
                          ) : (
                            <div className="mt-1.5 text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50/60 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded px-2 py-1 flex items-center justify-between">
                              <span>No. SJ Delivery (MKT ➔ Store):</span>
                              <span className="font-mono font-bold">{(editingOrder && item.no_sj_dealpos) ? item.no_sj_dealpos : 'Diinput oleh Admin WH'}</span>
                            </div>
                          )
                        )}
                      </div>

                      {/* Remove */}
                      <div className="md:col-span-1 flex items-center md:items-end justify-end md:justify-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="p-1.5 rounded-lg transition-colors text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-1 text-xs font-semibold cursor-pointer"
                          title="Hapus item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="md:hidden">Hapus</span>
                        </button>
                      </div>
                    </div>

                    {/* Alteration Feature per Item */}
                    <div className="mt-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={!!item.needs_alteration}
                            onChange={(e) => handleToggleItemAlteration(item.id, e.target.checked)}
                            className="w-4 h-4 text-rose-600 rounded border-slate-300 focus:ring-rose-500 cursor-pointer"
                          />
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <Scissors className="w-3.5 h-3.5 text-rose-600" />
                            <span>Butuh Alteration / Permak Pakaian</span>
                          </span>
                        </label>
                        {item.needs_alteration && (
                          <span className="text-[10px] bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 px-2 py-0.5 rounded-full font-bold">
                            No. ID Alter Wajib Diisi
                          </span>
                        )}
                      </div>

                      {item.needs_alteration && (
                        <div className="mt-2.5 p-3 bg-rose-50/60 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900/60 space-y-2.5 animate-in fade-in">
                          {/* ID Form Alter & Jenis Layanan */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-start">
                            {/* ID Form Alter: Selalu Diisi Manual oleh Store untuk semua fulfillment */}
                            <div>
                              <div className="h-5 mb-1 flex items-center justify-between gap-2">
                                <label className="text-[10px] font-bold text-rose-900 dark:text-rose-200 truncate">
                                  No. ID Form Alter Store *
                                </label>
                                <span className="text-[9.5px] font-semibold text-rose-600 dark:text-rose-400 shrink-0 whitespace-nowrap">
                                  Wajib manual
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  required
                                  value={item.id_form_alter || ''}
                                  onChange={(e) => handleItemChange(item.id, 'id_form_alter', e.target.value)}
                                  placeholder="Ketik No. ID Form Alter Store (Contoh: ALT-2610-001)..."
                                  className="w-full h-9 px-2.5 rounded-lg text-xs font-mono font-bold shadow-2xs border bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-rose-300 dark:border-rose-700 focus:outline-none focus:ring-1 focus:ring-rose-500"
                                />
                              </div>
                            </div>

                            {/* Jenis Layanan */}
                            <div>
                              <div className="h-5 mb-1 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold text-rose-900 dark:text-rose-200 truncate">
                                  Jenis Layanan
                                </span>
                              </div>
                              <ResponsiveSelect
                                options={alterLayananOptions}
                                value={item.layanan_type || 'alteration'}
                                onChange={(val) => handleItemChange(item.id, 'layanan_type', val)}
                                ariaLabel="Pilih Jenis Layanan Alter"
                                title="Jenis Layanan Alteration"
                                placeholder="Pilih jenis layanan"
                                searchable={false}
                                size="sm"
                                className="w-full !rounded-lg border-rose-300 dark:border-rose-700"
                              />
                            </div>
                          </div>

                          {/* Detail Instruksi Alteration / Permak */}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-[10px] font-bold text-rose-900 dark:text-rose-200">
                                Rincian Instruksi Alteration / Permak *
                              </label>
                              <div className="flex flex-wrap gap-1">
                                {['Potong keliman 5cm', 'Kecilkan pinggang 2cm', 'Ganti resleting', 'Pasang kancing'].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => {
                                      const cur = item.alteration_detail ? `${item.alteration_detail}, ${preset}` : preset;
                                      handleItemChange(item.id, 'alteration_detail', cur);
                                    }}
                                    className="text-[9px] bg-white dark:bg-slate-800 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 rounded border border-rose-200 hover:bg-rose-100 cursor-pointer"
                                  >
                                    + {preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <textarea
                              rows={2}
                              required
                              value={item.alteration_detail || ''}
                              onChange={(e) => handleItemChange(item.id, 'alteration_detail', e.target.value)}
                              placeholder="Misal: Potong keliman bawah 4cm dijahit rapi dengan benang senada..."
                              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 rounded-lg text-slate-900 dark:text-white text-xs resize-none shadow-2xs"
                            />
                          </div>

                          {/* Lampiran Foto Fisik / Kamera saat Fulfil dari Store */}
                          {!((item.fulfillment || '').toLowerCase().includes('marketplace')) && (
                            <div className="pt-2.5 mt-2.5 border-t border-rose-200/80 dark:border-rose-900/60">
                              <div className="flex items-center justify-between mb-2 flex-wrap gap-1">
                                <span className="text-[10px] font-bold text-rose-950 dark:text-rose-200 flex items-center gap-1.5">
                                  <ImageIcon className="w-3.5 h-3.5 text-rose-600" />
                                  <span>Dokumentasi Foto Fisik Alterasi (Store)</span>
                                </span>
                                <span className="text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                                  <span>☁️ Simpan ke Google Drive</span>
                                </span>
                              </div>

                              {/* Tombol Opsi: 1 Tombol Buka Kamera & 1 Tombol Upload File */}
                              <div className="flex items-center gap-2 flex-wrap mb-2">
                                {/* Tombol Buka Kamera */}
                                <button
                                  type="button"
                                  disabled={!!uploadingItemIds[item.id]}
                                  onClick={() => setCameraModalItem({
                                    id: item.id,
                                    nama_produk: item.nama_produk || item.sku || 'Item Alterasi',
                                    id_form_alter: item.id_form_alter
                                  })}
                                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                                  title="Buka kamera perangkat untuk mengambil foto"
                                >
                                  <Camera className="w-3.5 h-3.5" />
                                  <span>Buka Kamera</span>
                                </button>

                                {/* Tombol Upload dari Galeri / File */}
                                <label className="px-3 py-1.5 bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold border border-rose-300 dark:border-rose-800 flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors">
                                  <Upload className="w-3.5 h-3.5 text-rose-600" />
                                  <span>Upload Galeri / File</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    multiple
                                    disabled={!!uploadingItemIds[item.id]}
                                    onChange={(e) => handleUploadItemFiles(item.id, e.target.files)}
                                    className="hidden"
                                  />
                                </label>

                                {item.foto_urls && item.foto_urls.length > 0 && (
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold ml-auto">
                                    {item.foto_urls.length} Foto Terlampir
                                  </span>
                                )}
                              </div>

                              {/* Indikator Sedang Mengupload ke Google Drive */}
                              {uploadingItemIds[item.id] && (
                                <div className="p-2 mb-2 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 animate-pulse">
                                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  <span className="font-semibold">{uploadProgressText[item.id] || 'Mengunggah ke Google Drive...'}</span>
                                </div>
                              )}

                              {/* Grid / List Foto yang Sudah Diunggah */}
                              {item.foto_urls && item.foto_urls.length > 0 && (
                                <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5">
                                  {item.foto_urls.map((photoUrl, pIdx) => (
                                    <div key={pIdx} className="relative group shrink-0 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs">
                                      <img
                                        src={photoUrl}
                                        alt={`Foto ${pIdx + 1}`}
                                        className="w-14 h-14 object-cover cursor-pointer hover:scale-105 transition-transform"
                                        onClick={() => setPreviewPhotoUrl(photoUrl)}
                                      />
                                      {/* Overlay View & Delete */}
                                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1 transition-opacity">
                                        <button
                                          type="button"
                                          onClick={() => setPreviewPhotoUrl(photoUrl)}
                                          title="Lihat Foto"
                                          className="p-1 bg-white/90 text-slate-900 rounded-full hover:bg-white cursor-pointer"
                                        >
                                          <Eye className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveItemPhoto(item.id, pIdx)}
                                          title="Hapus Foto"
                                          className="p-1 bg-rose-600 text-white rounded-full hover:bg-rose-500 cursor-pointer"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                      {/* Badge Google Drive */}
                                      <div className="absolute bottom-0 inset-x-0 bg-slate-900/80 text-[8px] text-emerald-300 font-mono text-center py-0.2">
                                        GDrive
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              }
            </div>
          </div>

          {items.some(isMarketplaceFulfillmentItem) && (
            <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-indigo-800 dark:text-indigo-200">
              <PackageCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-bold">Tugas Picking Otomatis Aktif:</span>{' '}
                <span>
                  {items.filter(isMarketplaceFulfillmentItem).length} baris produk ({items.filter(isMarketplaceFulfillmentItem).reduce((s, it) => s + (Number(it.qty) || 1), 0)} pcs) dengan fulfillment <strong className="font-semibold">Marketplace</strong> akan otomatis memunculkan Tugas Picking di kategori <strong className="font-semibold">Manual shipment/alter</strong> begitu pesanan disubmit.
                </span>
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2.5">
            {editingOrder && (
              <button
                type="button"
                disabled={isSubmittingOrder}
                onClick={() => resetForm()}
                className="px-4 py-2 rounded-xl text-slate-700 dark:text-slate-300 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal Edit
              </button>
            )}
            <button
              type="submit"
              disabled={isSubmittingOrder}
              className={`px-5 py-2.5 sm:py-2 rounded-xl text-white text-xs font-bold flex items-center shadow-xs transition-colors ${
                isSubmittingOrder ? 'bg-indigo-400 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 cursor-pointer'
              }`}
            >
              {isSubmittingOrder ? (
                <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5 mr-1.5" />
              )}
              {isSubmittingOrder ? 'Menyimpan...' : editingOrder ? 'Update Pesanan' : 'Submit Pesanan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());

  // Bersihkan pilihan pesanan jika berganti login/user, sub-tab, stage tab, atau filter arah store
  useEffect(() => {
    setSelectedOrders(new Set());
  }, [session?.username, activeTab, stageTab, filterStoreDirection, filterOrderType, filterStatus, filterPrintStatus]);

  const getOrderKey = (o: ManualShipmentOrder) => o.no_pesanan || (o as any).id || '';

  const toggleSelectOrder = (no_pesanan: string) => {
    if (!no_pesanan) return;
    const newSet = new Set(selectedOrders);
    if (newSet.has(no_pesanan)) newSet.delete(no_pesanan);
    else newSet.add(no_pesanan);
    setSelectedOrders(newSet);
  };

  /**
   * Helper to fetch and attach real-time rack locations from Supabase stok_real_fisik & catalog
   * for all items in the given list of ManualShipmentOrder
   */
  const enrichOrdersWithLocations = async (targetOrders: ManualShipmentOrder[]): Promise<ManualShipmentOrder[]> => {
    if (!targetOrders || targetOrders.length === 0) return targetOrders;

    const allSkus: string[] = [];
    targetOrders.forEach(o => {
      const items = ensureOrderItems(o);
      items.forEach(it => {
        if (!isMarketplaceFulfillmentItem(it)) return;
        if (it.sku) {
          const cleanSku = it.sku.trim().toUpperCase();
          if (cleanSku && cleanSku !== 'NON-SKU' && cleanSku !== 'ALTER-REPAIR') allSkus.push(cleanSku);
        }
      });
    });

    if (allSkus.length === 0) {
      return targetOrders.map(o => ({
        ...o,
        items: ensureOrderItems(o),
      }));
    }

    try {
      const stockItems = await fetchStockForSkus(allSkus, { forceRefresh: true });
      
      const skuLocationMap = new Map<string, string>();
      const skuStocksMap = new Map<string, StockRealtimeItem[]>();

      stockItems.forEach(stk => {
        const cleanSku = (stk.sku || '').trim().toUpperCase();
        if (!cleanSku) return;
        if (!skuStocksMap.has(cleanSku)) {
          skuStocksMap.set(cleanSku, []);
        }
        skuStocksMap.get(cleanSku)!.push(stk);
      });

      // 1. Authoritative check: live Supabase stok_real_fisik data
      // Strictly enforce Rule 7: Priority 1 (Warehouse A-D, Aksesoris, Transit) -> Priority 2 (Kolian R/V/Z) -> Priority 3 (Blok F).
      // Strictly exclude Perbaikan (Cuci, Permak, Defect) and Anomali from automated picking recommendations!
      allSkus.forEach(cleanSku => {
        const stocks = skuStocksMap.get(cleanSku) || [];
        const validLocStocks = stocks.filter(s => s.lokasi && s.lokasi !== '-' && s.lokasi !== 'KOSONG');
        const activeWarehouse = validLocStocks.filter(s => (s.sisa_stok ?? 0) > 0 && isWarehouseLocation(s.lokasi || '', s.area || ''));

        if (activeWarehouse.length > 0) {
          const sortedPool = sortLocationsByChannelStrategy(
            activeWarehouse.map((s) => ({
              lokasi: String(s.lokasi || '').trim().toUpperCase(),
              qty: Number(s.sisa_stok) || 0,
              area: s.area || '',
            })),
            'manual_retur'
          ).primaryLocs;
          const formattedLoc = Array.from(new Set(sortedPool.map(l => `${l.lokasi} (${l.qty} pcs)`).filter(Boolean))).join(', ');
          skuLocationMap.set(cleanSku, formattedLoc || sortedPool[0]?.lokasi || '- (Belum Ada Rak/Habis)');
        } else {
          // HAPUS FALLBACK CACHE LOKAL:
          // Jika di database Supabase stok fisik habis / 0 / belum ditaruh di rak picking valid,
          // tampilkan '- (Belum Ada Rak/Habis)' agar picker tidak tersesat atau disesatkan ke rak kosong!
          skuLocationMap.set(cleanSku, '- (Belum Ada Rak/Habis)');
        }
      });

      // 2. Map enriched locations back onto order items
      return targetOrders.map(o => {
        const items = ensureOrderItems(o);
        return {
          ...o,
          items: items.map(it => {
            const cleanSku = (it.sku || '').trim().toUpperCase();
            const ful = (it.fulfillment || (it as any).toko_asal || (it as any).store_name || '').trim();
            const fulLower = ful.toLowerCase();

            // Jika fulfillment dari Store (bukan Marketplace / Gudang / Warehouse)
            const isStoreFulfillment = ful && 
              !fulLower.includes('marketplace') && 
              !fulLower.includes('gudang') && 
              !fulLower.includes('warehouse');

            if (isStoreFulfillment) {
              const storeCode = getStoreCode(ful) || ful;
              return {
                ...it,
                lokasi: storeCode,
              };
            }

            // Jika fulfillment Marketplace / Gudang, gunakan hasil live query stok fisik Supabase
            const foundLoc = skuLocationMap.get(cleanSku);
            return {
              ...it,
              lokasi: foundLoc || '- (Belum Ada Rak/Habis)',
            };
          }),
        };
      });
    } catch (err) {
      console.warn('Gagal memuat lokasi rak untuk picking list:', err);
      return targetOrders.map(o => ({
        ...o,
        items: ensureOrderItems(o).map(it => {
          const ful = (it.fulfillment || (it as any).toko_asal || (it as any).store_name || '').trim();
          const fulLower = ful.toLowerCase();
          const isStoreFulfillment = ful && 
            !fulLower.includes('marketplace') && 
            !fulLower.includes('gudang') && 
            !fulLower.includes('warehouse');
          return {
            ...it,
            lokasi: isStoreFulfillment ? (getStoreCode(ful) || ful) : '- (Gagal Memuat Lokasi)',
          };
        }),
      }));
    }
  };

  const refreshOrdersLiveBeforePrint = async (targets: ManualShipmentOrder[]): Promise<ManualShipmentOrder[]> => {
    if (!Array.isArray(targets) || targets.length === 0 || targets.length > 25) {
      return targets;
    }
    try {
      const refreshedByKey = new Map<string, ManualShipmentOrder>();
      const chunkSize = 5;
      for (let i = 0; i < targets.length; i += chunkSize) {
        const chunk = targets.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(async (ord) => {
            const lookupKey = ord.no_pesanan || (ord as any).id;
            if (!lookupKey) return;
            try {
              const liveRow = await fetchManualShipmentByOrderId(lookupKey);
              if (liveRow) {
                refreshedByKey.set(String(liveRow.no_pesanan || ''), liveRow);
                if (liveRow.id) refreshedByKey.set(String(liveRow.id), liveRow);
              }
            } catch {}
          })
        );
      }

      if (refreshedByKey.size === 0) return targets;

      const merged = targets.map((ord) => {
        const k1 = ord.no_pesanan ? refreshedByKey.get(String(ord.no_pesanan)) : undefined;
        const k2 = (ord as any).id ? refreshedByKey.get(String((ord as any).id)) : undefined;
        return k1 || k2 || ord;
      });

      setOrders((prev) =>
        prev.map((o) => {
          const hit =
            (o.no_pesanan && refreshedByKey.get(String(o.no_pesanan))) ||
            ((o as any).id && refreshedByKey.get(String((o as any).id)));
          return hit ? { ...o, ...hit } : o;
        })
      );
      setSelectedOrderDetails((prev) => {
        if (!prev) return null;
        const hit =
          (prev.no_pesanan && refreshedByKey.get(String(prev.no_pesanan))) ||
          ((prev as any).id && refreshedByKey.get(String((prev as any).id)));
        return hit ? { ...prev, ...hit } : prev;
      });

      return merged;
    } catch {
      return targets;
    }
  };

  const handlePrintPickingList = async (singleOrBatchOrder?: ManualShipmentOrder | ManualShipmentOrder[] | any) => {
    const isOrderArray = Array.isArray(singleOrBatchOrder);
    // Robust check: Pastikan singleOrder benar-benar objek ManualShipmentOrder dan bukan MouseEvent dari onClick
    const isRealOrder = Boolean(
      !isOrderArray &&
      singleOrBatchOrder &&
      typeof singleOrBatchOrder === 'object' &&
      !('nativeEvent' in singleOrBatchOrder) &&
      !('bubbles' in singleOrBatchOrder) &&
      (singleOrBatchOrder.no_pesanan || singleOrBatchOrder.id || (Array.isArray(singleOrBatchOrder.items) && singleOrBatchOrder.items.length > 0))
    );

    const itemsToPrint = isOrderArray
      ? (singleOrBatchOrder as ManualShipmentOrder[])
      : isRealOrder
      ? [singleOrBatchOrder as ManualShipmentOrder]
      : scopedOrders.filter(o => {
          const k = getOrderKey(o);
          return k && selectedOrders.has(k);
        });

    if (itemsToPrint.length === 0) {
      onShowToast('Pilih setidaknya satu pesanan yang tampil untuk mencetak Picking A4', 'info');
      return;
    }

    // Validasi pesanan aktif, memiliki rincian item & minimal 1 item ready sebelum diproses cetak
    const activeItemsToPrint = itemsToPrint.filter(o => o.status !== 'batal');
    const validOrdersToPrint = activeItemsToPrint.filter(o => {
      const items = ensureOrderItems(o);
      return items.length > 0 && items.some(it => it.item_status !== 'sold_out' && it.item_status !== 'cancelled');
    });
    if (validOrdersToPrint.length === 0) {
      onShowToast('Pesanan yang dipilih berstatus Batal, semua itemnya Sold Out, atau tidak memiliki rincian produk', 'warning');
      return;
    }

    setLoading(true);
    try {
      const liveOrdersToPrint = await refreshOrdersLiveBeforePrint(validOrdersToPrint);
      const enrichedOrders = await enrichOrdersWithLocations(liveOrdersToPrint);

      // Sematkan atau gunakan kembali penanda Batch (batch_id, #daily_seq_no, courier_group)
      const { ordersWithBatch, blocks, metadataMap } = assignOrReuseManualBatchMetadata({
        targetOrders: enrichedOrders,
        allOrders: orders,
        productCatalog: productCatalogRef.current,
        forPicking: true,
      });

      const nowIso = new Date().toISOString();
      let createdTaskCount = 0;
      let reusedTaskCount = 0;
      let pickingSyncErrorMsg = '';
      const pickingBatchGroups: Array<{
        batchNoSj: string;
        courierLabel: string;
        seqStart: number;
        seqEnd: number;
        invoicePicking?: string;
        qrDataUrl?: string;
        orders: ManualShipmentOrder[];
      }> = [];

      const invoiceByBatch = new Map<string, string>();

      for (const block of blocks) {
        const blockOrders = block.plannedOrders.map((p) => p.order);
        let batchInv = block.plannedInvoice || '';
        let qrDataUrl = '';

        if (block.pickingItems.length > 0) {
          try {
            const ensureRes = await ensureManualBatchPickingTaskOnce({
              batchNoSj: block.batchNoSj,
              tujuan: `Manual Shipment - ${block.label} (No #${block.seqStart}-#${block.seqEnd})`,
              orders: blockOrders,
              stockMap,
              productCatalog: productCatalogRef.current,
            });
            if (ensureRes.invoicePicking) {
              batchInv = ensureRes.invoicePicking;
              invoiceByBatch.set(block.batchNoSj, batchInv);
            }
            if (ensureRes.created) createdTaskCount++;
            else if (ensureRes.alreadyExists) reusedTaskCount++;
          } catch (syncErr: any) {
            console.warn('Idempotent Tugas Picking sync error:', syncErr);
            pickingSyncErrorMsg = syncErr?.message || 'Gagal verifikasi Tugas Picking App';
          }
        }

        if (batchInv) {
          try {
            qrDataUrl = await QRCode.toDataURL(`#OUT ${batchInv}`, {
              width: 140,
              margin: 1,
              errorCorrectionLevel: 'M',
            });
          } catch (qrErr) {
            console.warn('Gagal generate QR #OUT batch:', qrErr);
          }
        }

        // Propagasi invoice_picking ke order & metadataMap di batch ini
        const finalizedBlockOrders = blockOrders.map((ord) => {
          const resolvedInv = batchInv || ord.picking_invoice || undefined;
          const k1 = ord.no_pesanan ? String(ord.no_pesanan).trim() : '';
          const k2 = (ord as any).id ? String((ord as any).id).trim() : '';
          if (resolvedInv) {
            if (k1 && metadataMap.has(k1)) metadataMap.get(k1)!.picking_invoice = resolvedInv;
            if (k2 && metadataMap.has(k2)) metadataMap.get(k2)!.picking_invoice = resolvedInv;
          }
          return {
            ...ord,
            picking_invoice: resolvedInv,
          };
        });

        pickingBatchGroups.push({
          batchNoSj: block.batchNoSj,
          courierLabel: block.label,
          seqStart: block.seqStart,
          seqEnd: block.seqEnd,
          invoicePicking: batchInv || undefined,
          qrDataUrl: qrDataUrl || undefined,
          orders: finalizedBlockOrders,
        });
      }

      const finalOrdersToPrint = ordersWithBatch.map((ord) => {
        const bKey = String(ord.batch_id || '').trim().toUpperCase();
        const inv = (bKey && invoiceByBatch.get(bKey)) || ord.picking_invoice || undefined;
        return { ...ord, picking_invoice: inv };
      });
      const orderIds = finalOrdersToPrint.map(o => o.no_pesanan || (o as any).id).filter(Boolean);
      let movedToDiprosesCount = 0;

      // Update local state dengan penanda Batch + status cetak; pindah ke 'diproses' otomatis saat Picking & Label keduanya selesai
      setOrders(prev => prev.map(o => {
        const k1 = o.no_pesanan ? String(o.no_pesanan).trim() : '';
        const k2 = (o as any).id ? String((o as any).id).trim() : '';
        const meta = (k1 && metadataMap.get(k1)) || (k2 && metadataMap.get(k2));
        if (meta || orderIds.includes(k2) || (k1 && orderIds.includes(k1))) {
          const bothDone = !!o.is_label_printed;
          const flowStr = (o.alteration_repair_data?.status_flow || '').toLowerCase();
          const isFlowAktif = ['dalam_pengerjaan', 'selesai_qc', 'diterima_warehouse', 'siap_dikirim'].includes(flowStr);
          const isWhRec = Boolean(o.alteration_repair_data?.tgl_terima_warehouse);
          const canTransition = o.status !== 'batal' && !isOrderSelesai(o);
          if (bothDone && canTransition && o.status !== 'diproses') movedToDiprosesCount++;
          const nextStatus = canTransition
            ? ((bothDone || o.status === 'diproses' || isFlowAktif || isWhRec) ? 'diproses' : 'diterima')
            : o.status;
          return {
            ...o,
            status: nextStatus,
            is_picking_printed: true,
            tgl_cetak_picking: o.tgl_cetak_picking || nowIso,
            batch_id: meta?.batch_id || o.batch_id,
            daily_seq_no: meta?.daily_seq_no || o.daily_seq_no,
            daily_seq_date: meta?.daily_seq_date || o.daily_seq_date,
            courier_group: meta?.courier_group || o.courier_group,
            picking_invoice: meta?.picking_invoice || o.picking_invoice,
          };
        }
        return o;
      }));

      if (selectedOrderDetails) {
        const d1 = selectedOrderDetails.no_pesanan ? String(selectedOrderDetails.no_pesanan).trim() : '';
        const d2 = (selectedOrderDetails as any).id ? String((selectedOrderDetails as any).id).trim() : '';
        const dMeta = (d1 && metadataMap.get(d1)) || (d2 && metadataMap.get(d2));
        if (dMeta || orderIds.includes(d2) || (d1 && orderIds.includes(d1))) {
          setSelectedOrderDetails(prev => {
            if (!prev) return null;
            const bothDone = !!prev.is_label_printed;
            const flowStr = (prev.alteration_repair_data?.status_flow || '').toLowerCase();
            const isFlowAktif = ['dalam_pengerjaan', 'selesai_qc', 'diterima_warehouse', 'siap_dikirim'].includes(flowStr);
            const isWhRec = Boolean(prev.alteration_repair_data?.tgl_terima_warehouse);
            const canTransition = prev.status !== 'batal' && !isOrderSelesai(prev);
            return {
              ...prev,
              status: canTransition
                ? ((bothDone || prev.status === 'diproses' || isFlowAktif || isWhRec) ? 'diproses' : 'diterima')
                : prev.status,
              is_picking_printed: true,
              tgl_cetak_picking: prev.tgl_cetak_picking || nowIso,
              batch_id: dMeta?.batch_id || prev.batch_id,
              daily_seq_no: dMeta?.daily_seq_no || prev.daily_seq_no,
              daily_seq_date: dMeta?.daily_seq_date || prev.daily_seq_date,
              courier_group: dMeta?.courier_group || prev.courier_group,
              picking_invoice: dMeta?.picking_invoice || prev.picking_invoice,
            };
          });
        }
      }

      // Persist penanda Batch + status cetak ke Supabase secara atomik
      await updateOrderPrintStatus(orderIds, 'picking', metadataMap).catch(err =>
        console.warn('Async print status error:', err)
      );

      const primaryBatch = pickingBatchGroups.find(g => g.invoicePicking) || pickingBatchGroups[0];
      setPrintPayload({
        mode: 'PICKING',
        orders: finalOrdersToPrint,
        qrMap: {},
        pickingInvoice: primaryBatch?.invoicePicking || undefined,
        pickingQrDataUrl: primaryBatch?.qrDataUrl || undefined,
        pickingBatchGroups,
        timestamp: Date.now(),
      });

      if (!isRealOrder && !isOrderArray) {
        setSelectedOrders(new Set());
      }

      const batchSummary = blocks.map(b => b.batchNoSj).join(', ');
      const taskNote = pickingSyncErrorMsg
        ? ` ⚠️ (${pickingSyncErrorMsg})`
        : createdTaskCount > 0 && reusedTaskCount > 0
        ? ` · ${createdTaskCount} tugas App baru + ${reusedTaskCount} cetak ulang aman (anti-duplikat)`
        : createdTaskCount > 0
        ? ` · Tugas Picking App terkirim (${primaryBatch?.invoicePicking || batchSummary})`
        : reusedTaskCount > 0
        ? ` · Cetak ulang aman: Tugas Picking sudah ada di App (tidak dikirim 2x)`
        : '';

      if (movedToDiprosesCount > 0) {
        onShowToast(
          `Siap cetak ${finalOrdersToPrint.length} Picking A4 [${batchSummary}] (${movedToDiprosesCount} pesanan pindah ke Diproses)${taskNote}`,
          'success'
        );
      } else {
        onShowToast(
          `Siap cetak ${finalOrdersToPrint.length} Picking A4 [${batchSummary}] — cetak Label A6 untuk pindah ke Diproses${taskNote}`,
          pickingSyncErrorMsg ? 'warning' : 'info'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const [isSendingPickingWa, setIsSendingPickingWa] = useState(false);

  const handleSendPickingWaGroup = async (singleOrBatchOrder?: ManualShipmentOrder | ManualShipmentOrder[] | any) => {
    if (!userIsAdmin || isStoreUser) {
      onShowToast('Akses ditolak: Fitur Picking WA Grup hanya tersedia untuk Admin Gudang / Superadmin.', 'error');
      return;
    }

    const isOrderArray = Array.isArray(singleOrBatchOrder);
    const isRealOrder = Boolean(
      !isOrderArray &&
      singleOrBatchOrder &&
      typeof singleOrBatchOrder === 'object' &&
      !('nativeEvent' in singleOrBatchOrder) &&
      !('bubbles' in singleOrBatchOrder) &&
      (singleOrBatchOrder.no_pesanan || singleOrBatchOrder.id || (Array.isArray(singleOrBatchOrder.items) && singleOrBatchOrder.items.length > 0))
    );

    const itemsToSend = isOrderArray
      ? (singleOrBatchOrder as ManualShipmentOrder[])
      : isRealOrder
      ? [singleOrBatchOrder as ManualShipmentOrder]
      : scopedOrders.filter(o => {
          const k = getOrderKey(o);
          return k && selectedOrders.has(k);
        });

    if (itemsToSend.length === 0) {
      onShowToast('Pilih setidaknya satu pesanan untuk dikirim daftar picking-nya ke Grup WA', 'info');
      return;
    }

    const isMarketplacePickingItem = (it: ManualShipmentItem): boolean => {
      if (it.item_status === 'sold_out' || it.item_status === 'cancelled') return false;
      const ful = (it.fulfillment || (it as any).toko_asal || (it as any).store_name || '').trim().toLowerCase();
      return !ful || ful.includes('marketplace') || ful.includes('gudang') || ful.includes('warehouse');
    };

    const validOrdersToSend = itemsToSend.filter(
      o => o.status !== 'batal' && ensureOrderItems(o).some(isMarketplacePickingItem)
    );
    if (validOrdersToSend.length === 0) {
      onShowToast(
        'Tidak ada item fulfillment Marketplace / Gudang untuk dikirim ke Picking WA Grup Picker (item Store dikirim lewat Live Chat WMS).',
        'info'
      );
      return;
    }

    const cfg = getFonnteConfig();
    if (!cfg.token || !cfg.groupTarget) {
      onShowToast('Token Fonnte atau ID Grup WhatsApp belum diatur di menu Pengaturan > Integrasi WhatsApp.', 'warning');
      return;
    }

    setIsSendingPickingWa(true);
    try {
      const enrichedOrders = await enrichOrdersWithLocations(validOrdersToSend);

      let totalItems = 0;
      let totalPcs = 0;
      enrichedOrders.forEach(ord => {
        const activeItems = ensureOrderItems(ord).filter(isMarketplacePickingItem);
        totalItems += activeItems.length;
        totalPcs += activeItems.reduce((s, it) => s + (Number(it.qty) || 1), 0);
      });

      const formatOrderItemsList = (ord: ManualShipmentOrder): string => {
        const activeItems = ensureOrderItems(ord).filter(isMarketplacePickingItem);
        return activeItems
          .map((it, idx) => {
            const itemNum = idx + 1;
            const cleanSku = (it.sku || '-').trim();
            const lookup = lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size);
            const cleanName = (lookup && lookup.found) ? lookup.nama_produk : (it.nama_produk || cleanSku);
            const cleanSize = (lookup && lookup.found)
              ? (lookup.size ? lookup.size : '-')
              : (!isCorruptedColorCodeSize(cleanSku, it.size) && it.size && it.size !== '-' && it.size.toLowerCase() !== 'default' ? it.size : '-');

            const cleanLoc = it.lokasi && it.lokasi !== '-' && it.lokasi !== 'KOSONG'
              ? it.lokasi
              : '-';

            return (
              `${itemNum}. 📦 *${cleanName}*\n` +
              `   ├ Size    : *${cleanSize}*\n` +
              `   ├ SKU     : \`${cleanSku}\`\n` +
              `   ├ QTY     : *${Number(it.qty) || 1} pcs*\n` +
              `   └ 📍 Lokasi: *${cleanLoc}*`
            );
          })
          .join('\n\n');
      };

      const msgLines: string[] = [];

      if (enrichedOrders.length === 1) {
        const ord = enrichedOrders[0];
        msgLines.push(
          `*🚨 PICKING LIST MARKETPLACE / GUDANG*`,
          `*No. Pesanan:* \`${ord.no_pesanan || '-'}\``,
          ``,
          `📋 *DAFTAR ITEM PICKING GUDANG (${totalItems} Item / ${totalPcs} Pcs):*`,
          formatOrderItemsList(ord)
        );
      } else {
        msgLines.push(
          `*🚨 PICKING LIST MARKETPLACE / GUDANG*`,
          `📋 *DAFTAR ITEM PICKING GUDANG (${enrichedOrders.length} Pesanan / ${totalItems} Item / ${totalPcs} Pcs):*`,
          ``
        );
        enrichedOrders.forEach((ord, oIdx) => {
          msgLines.push(`*${oIdx + 1}) No. Pesanan:* \`${ord.no_pesanan || '-'}\``);
          msgLines.push(formatOrderItemsList(ord));
          if (oIdx < enrichedOrders.length - 1) {
            msgLines.push(``);
          }
        });
      }

      const res = await sendFonnteMessage(cfg.groupTarget, msgLines.join('\n'), cfg.token);
      if (!res.success) {
        onShowToast(`Gagal mengirim Picking List ke Grup WA: ${res.message || 'Error Fonnte'}`, 'error');
        return;
      }

      // Catatan Sesuai Aturan: Picking WA Grup hanya fitur pembantu (khusus item Marketplace/Gudang).
      // Syarat pindah dari Pesanan Baru ke Sedang Diproses tetap wajib: Cetak Picking List (A4) & Cetak Label Paket (A6).
      if (!isRealOrder && !isOrderArray) {
        setSelectedOrders(new Set());
      }

      onShowToast(
        `Daftar Picking Marketplace (${enrichedOrders.length} pesanan, ${totalItems} item) terkirim ke Grup WA Picker via Fonnte!`,
        'success'
      );
    } catch (err: any) {
      onShowToast(`Gagal memproses pengiriman WA Grup: ${err?.message || 'Unknown error'}`, 'error');
    } finally {
      setIsSendingPickingWa(false);
    }
  };

  const handlePrintAlterWorkOrder = async (target: ManualShipmentOrder | ManualShipmentOrder[]) => {
    const targetList = Array.isArray(target) ? target : [target];
    if (targetList.length === 0) {
      onShowToast('Pilih setidaknya satu pesanan dengan kebutuhan alteration', 'warning');
      return;
    }

    setLoading(true);
    const enrichedTargetList = await enrichOrdersWithLocations(targetList);

    // Catatan: Cetak SPK / Struk tidak boleh mengubah status pesanan dari diterima (baru) ke diproses
    const orderIds = enrichedTargetList.map(o => o.no_pesanan || (o as any).id).filter(Boolean);
    updateOrderPrintStatus(orderIds, 'spk').catch(err => console.warn('Async print status error:', err));

    // Generate QR Map for fast scanning on physical ticket
    const qrMap: Record<string, string> = {};
    for (const o of enrichedTargetList) {
      if (o.no_pesanan) {
        try {
          qrMap[o.no_pesanan] = await QRCode.toDataURL(o.no_pesanan, {
            width: 150,
            margin: 1,
            color: { dark: '#000000', light: '#ffffff' },
          });
        } catch (err) {
          console.warn('QR code gen error:', err);
        }
      }
    }

    setPrintPayload({
      mode: 'ALTER_WORK_ORDER',
      orders: enrichedTargetList,
      qrMap,
      timestamp: Date.now(),
      spkPaperSize,
    });

    setLoading(false);
    onShowToast(`Menyiapkan cetak SPK Penjahit (${enrichedTargetList.length} pesanan)`, 'success');
  };

  
  // Handler simpan No SJ DealPOS (Khusus Admin WH)
  const handleSaveSjDealpos = async () => {
    if (!sjModalData) return;
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin WH yang dapat mengisi atau mengubah No. SJ Delivery DealPOS.', 'error');
      return;
    }
    const { order, item, noSj, applyToAllMarketplace } = sjModalData;
    const cleanSj = noSj.trim();

    if (cleanSj) {
      const storeTxList = Array.isArray(order.no_transaksi_pengirim)
        ? order.no_transaksi_pengirim.map(t => String(t || '').trim().toLowerCase()).filter(Boolean)
        : order.no_transaksi_pengirim
          ? String(order.no_transaksi_pengirim).split(',').map(t => t.trim().toLowerCase()).filter(Boolean)
          : [];
      if (storeTxList.includes(cleanSj.toLowerCase())) {
        onShowToast('No. SJ DealPOS (MKT ➔ Store) tidak boleh sama dengan No. Transaksi DealPOS Penjualan Store! Masukkan nomor Transfer Order dari Admin WH.', 'error');
        return;
      }
    }

    setLoading(true);
    try {
      let success = false;
      const operatorName = session?.name || getUserPersonName(session?.username) || session?.role || 'Admin';

      if (applyToAllMarketplace || !item) {
        // Bulk update semua item marketplace dalam pesanan ini
        const res = await bulkUpdateOrderSjDealpos(order.no_pesanan || (order as any).id, cleanSj, operatorName);
        success = res.success;
      } else {
        // Update item spesifik
        const res = await updateItemSjDealpos(order.no_pesanan || (order as any).id, item.id, cleanSj, operatorName);
        success = res.success;
      }

      if (success) {
        onShowToast(`No. Surat Jalan DealPOS berhasil ${cleanSj ? 'disimpan' : 'dihapus'}!`, 'success');
        const nowIso = new Date().toISOString();
        const mapOrderItems = (o: ManualShipmentOrder): ManualShipmentOrder => {
          const updatedItems = (o.items || []).map(it => {
            if (applyToAllMarketplace || !item || item.id === 'ALL_MKT') {
              if (isMarketplaceFulfillmentItem(it)) {
                return { ...it, no_sj_dealpos: cleanSj, sj_updated_at: nowIso, sj_updated_by: operatorName };
              }
            } else if (item && it.id === item.id) {
              return { ...it, no_sj_dealpos: cleanSj, sj_updated_at: nowIso, sj_updated_by: operatorName };
            }
            return it;
          });
          return { ...o, items: updatedItems };
        };

        // Update local state orders agar instan
        setOrders(prev => prev.map(o => o.no_pesanan === order.no_pesanan ? mapOrderItems(o) : o));
        if (selectedOrderDetails?.no_pesanan === order.no_pesanan) {
          setSelectedOrderDetails(prev => prev ? mapOrderItems(prev) : null);
        }

        // Kirim update SJ Marketplace ke Grup Live Chat WMS Store
        const targetLabel =
          applyToAllMarketplace || !item || item.id === 'ALL_MKT'
            ? 'Semua item Marketplace / Gudang'
            : `[${item.sku || '-'}] ${item.nama_produk}`;
        void notifySjMarketplaceUpdatedToChat(order, cleanSj, targetLabel, operatorName);

        setSjModalData(null);
      } else {
        onShowToast('Gagal menyimpan No. Surat Jalan DealPOS', 'error');
      }
    } catch (err: any) {
      onShowToast(err.message || 'Terjadi kesalahan sistem', 'error');
    } finally {
      setLoading(false);
    }
  };


  // Handler Memproses Barang Sold Out
  const handleConfirmSoldProcess = async () => {
    if (!soldModalData) return;
    const { order, item, resolution, note, sendWaToStore } = soldModalData;
    const cleanNote = note.trim() || 'Stok di Marketplace DealPOS kosong / sold out.';
    const operatorName = session?.name || getUserPersonName(session?.username) || session?.role || 'Admin Gudang';

    setLoading(true);
    try {
      const res = await markItemSoldAndProcess(
        order.no_pesanan || (order as any).id,
        item.id,
        resolution,
        cleanNote,
        operatorName
      );

      if (res.success && res.updatedOrder) {
        const updated = res.updatedOrder;
        onShowToast('Status barang sold berhasil diproses!', 'success');

        // Update list orders di memori
        setOrders(prev => prev.map(o => o.no_pesanan === order.no_pesanan ? updated : o));
        if (selectedOrderDetails?.no_pesanan === order.no_pesanan) {
          setSelectedOrderDetails(updated);
        }

        // Kirim notifikasi ke Grup Live Chat WMS Store jika dicentang
        if (sendWaToStore) {
          const remainingReadyCount = (updated.items || []).filter(
            it => it.item_status !== 'sold_out' && it.item_status !== 'cancelled'
          ).length;

          void notifyOrderSoldOutToChat(
            order,
            item,
            resolution,
            cleanNote,
            remainingReadyCount,
            operatorName
          ).then((ok) => {
            if (ok) {
              onShowToast(`Notifikasi barang sold out dikirim ke Grup Live Chat WMS (${order.nama_pengirim || 'Store'})`, 'info');
            }
          });
        }

        setSoldModalData(null);
      } else {
        onShowToast(res.message || 'Gagal memproses barang sold', 'error');
      }
    } catch (err: any) {
      onShowToast(err.message || 'Terjadi kesalahan sistem', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Handler Pulihkan Barang Sold Out
  const handleRestoreSoldItem = async (order: ManualShipmentOrder, item: ManualShipmentItem) => {
    if (!window.confirm(`Pulihkan status item [${item.sku}] ${item.nama_produk} menjadi Ready?`)) return;
    const operatorName = session?.name || getUserPersonName(session?.username) || session?.role || 'Admin Gudang';

    setLoading(true);
    try {
      const res = await restoreSoldItem(order.no_pesanan || (order as any).id, item.id, operatorName);
      if (res.success && res.updatedOrder) {
        const updated = res.updatedOrder;
        setOrders(prev => prev.map(o => o.no_pesanan === order.no_pesanan ? updated : o));
        if (selectedOrderDetails?.no_pesanan === order.no_pesanan) {
          setSelectedOrderDetails(updated);
        }
        try {
          const cleanRestoredSku = String(item.sku || '').trim().toUpperCase();
          if (cleanRestoredSku) fetchedStockSkusRef.current.add(cleanRestoredSku);
          const freshSingleMap = await fetchManualLiveAvailability([updated], productCatalogRef.current, {
            forceRefresh: true,
          });
          if (freshSingleMap.size > 0) {
            freshSingleMap.forEach((_, k) => fetchedStockSkusRef.current.add(k));
            setStockMap((prev) => {
              const next = new Map(prev);
              freshSingleMap.forEach((val, key) => next.set(key, val));
              return next;
            });
          }
        } catch (stockErr) {
          console.warn('[ManualShipment] Gagal refresh stok live saat pulihkan item:', stockErr);
        }
        if (updated.batch_id) {
          onShowToast(
            `Status item dipulihkan ke Ready. Karena pesanan sudah masuk batch ${updated.batch_id}, cetak ulang Lembar Picking / pastikan picker mengambil barang ini.`,
            'info'
          );
        } else {
          onShowToast('Status item berhasil dikembalikan ke Ready', 'success');
        }
        void notifySoldItemRestoredToChat(updated, item, operatorName);
      } else {
        onShowToast(res.message || 'Gagal memulihkan status item', 'error');
      }
    } catch (err: any) {
      onShowToast(err.message || 'Terjadi kesalahan sistem', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Handler Pulihkan Pesanan Batal -> kembali ke tab Sedang Diproses
  const handleRestoreCancelledOrder = async (order: ManualShipmentOrder) => {
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang berhak memulihkan pesanan batal.', 'error');
      return;
    }
    const orderNo = order.no_pesanan || (order as any).id;
    const soldOutCount = (order.items || []).filter((it) => it.item_status === 'sold_out').length;
    const confirmMsg =
      soldOutCount > 0
        ? `Pulihkan pesanan #${orderNo} dari Batal ke Sedang Diproses?\n\n• Item yang berstatus Sold Out (${soldOutCount} item) tetap ditandai Sold Out agar bisa ditindaklanjuti.\n• Item yang berstatus Dibatalkan dikembalikan menjadi Ready.`
        : `Pulihkan pesanan #${orderNo} dari Batal ke Sedang Diproses?\n\nSeluruh item yang dibatalkan akan dikembalikan menjadi Ready.`;
    if (!window.confirm(confirmMsg)) return;

    const operatorName = session?.name || getUserPersonName(session?.username) || session?.role || 'Admin Gudang';
    setLoading(true);
    try {
      const res = await restoreCancelledOrder(orderNo, operatorName);
      if (res.success && res.updatedOrder) {
        const updated = res.updatedOrder;
        setOrders((prev) => prev.map((o) => (o.no_pesanan === order.no_pesanan ? updated : o)));
        if (selectedOrderDetails?.no_pesanan === order.no_pesanan) {
          setSelectedOrderDetails(updated);
        }
        if (soldOutCount > 0) {
          onShowToast(
            `Pesanan #${orderNo} dipulihkan ke Sedang Diproses (${soldOutCount} item masih Sold Out menunggu tindak lanjut).`,
            'info'
          );
        } else {
          onShowToast(`Pesanan #${orderNo} berhasil dipulihkan ke Sedang Diproses.`, 'success');
        }
      } else {
        onShowToast(res.message || 'Gagal memulihkan pesanan batal', 'error');
      }
    } catch (err: any) {
      onShowToast(err.message || 'Terjadi kesalahan sistem', 'error');
    } finally {
      setLoading(false);
    }
  };

  
  // Modal Penanganan Produk Sold Out
  const renderSoldOutModal = () => {
    if (!soldModalData) return null;
    const { order, item, resolution, note, sendWaToStore } = soldModalData;
    const otherReadyCount = (order.items || []).filter(
      (it) => it.id !== item.id && it.item_status !== 'sold_out' && it.item_status !== 'cancelled'
    ).length;
    const hasOtherReadyItems = otherReadyCount > 0;

    return (
      <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-red-500/10">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-red-600 text-white shadow-xs">
                <AlertOctagon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Tandai Produk Sold Out (Marketplace)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Stok kosong pada sistem DealPOS Marketplace
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSoldModalData(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
            {/* Box Rincian Produk yang Sold */}
            <div className="p-3.5 bg-red-50/70 dark:bg-red-950/40 rounded-xl border border-red-200 dark:border-red-800/60 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-red-700 dark:text-red-400">
                  Produk Bermasalah:
                </span>
                <span className="text-xs font-bold text-red-800 dark:text-red-300">
                  Qty: {item.qty} pcs
                </span>
              </div>
              <div className="font-bold text-slate-900 dark:text-white text-sm">
                {item.nama_produk}
              </div>
              <div className="text-xs font-mono text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <span>SKU: {item.sku}</span>
                {item.size && item.size !== '-' && <span>• Size: {item.size}</span>}
              </div>
            </div>

            {/* Opsi Tindakan Lanjutan */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                Pilih Tindakan Lanjutan:
              </label>
              <div className="space-y-2">
                {/* Opsi 1 (Default Aman): Tandai Sold & Tetap di Sedang Diproses */}
                <label className={`block p-3 rounded-xl border cursor-pointer transition-all ${
                  resolution === 'mark_only'
                    ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/40 ring-1 ring-indigo-500'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}>
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="resolution"
                      value="mark_only"
                      checked={resolution === 'mark_only'}
                      onChange={() => setSoldModalData(prev => prev ? { ...prev, resolution: 'mark_only' } : null)}
                      className="mt-1 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <div className="font-bold text-xs text-slate-800 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                        <span>Tandai Sold · Tetap di Sedang Diproses</span>
                        <span className="text-[10px] bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300 px-1.5 py-0.5 rounded font-semibold">
                          Disarankan
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {hasOtherReadyItems
                          ? <>Beri label Sold Out pada item ini. Pesanan tetap berada di tab <b>Sedang Diproses</b> menunggu konfirmasi Store (ganti produk, alih stok, atau kirim sebagian).</>
                          : <>Seluruh item pada pesanan ini akan berstatus Sold Out. Pesanan <b>tidak otomatis dibatalkan</b> dan tetap tampil di tab <b>Sedang Diproses</b> sampai ada konfirmasi ganti produk atau pengajuan batal.</>}
                      </div>
                    </div>
                  </div>
                </label>

                {/* Opsi 2: Kirim Sebagian (Hanya jika masih ada >= 1 item ready lainnya) */}
                {hasOtherReadyItems && (
                  <label className={`block p-3 rounded-xl border cursor-pointer transition-all ${
                    resolution === 'partial_fulfill'
                      ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/40 ring-1 ring-amber-500'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}>
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="resolution"
                        value="partial_fulfill"
                        checked={resolution === 'partial_fulfill'}
                        onChange={() => setSoldModalData(prev => prev ? { ...prev, resolution: 'partial_fulfill' } : null)}
                        className="mt-1 text-amber-600 focus:ring-amber-500"
                      />
                      <div>
                        <div className="font-bold text-xs text-slate-800 dark:text-slate-100">
                          Kirim Sebagian (Partial Fulfillment)
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Keluarkan item yang sold ini dari paket dan lanjutkan pengiriman untuk <b>{otherReadyCount} item ready lainnya</b> ke customer.
                        </div>
                      </div>
                    </div>
                  </label>
                )}

                {/* Opsi 3: Batalkan Seluruh Pesanan (Eksplisit) */}
                <label className={`block p-3 rounded-xl border cursor-pointer transition-all ${
                  resolution === 'cancel_order'
                    ? 'border-red-500 bg-red-50/50 dark:bg-red-950/40 ring-1 ring-red-500'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}>
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="resolution"
                      value="cancel_order"
                      checked={resolution === 'cancel_order'}
                      onChange={() => setSoldModalData(prev => prev ? { ...prev, resolution: 'cancel_order' } : null)}
                      className="mt-1 text-red-600 focus:ring-red-500"
                    />
                    <div>
                      <div className="font-bold text-xs text-red-700 dark:text-red-400">
                        Batalkan Seluruh Pesanan (Konfirmasi Batal)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Pilih hanya jika sudah ada pengajuan atau konfirmasi batal dari Store/Customer. Status pesanan #{order.no_pesanan} akan diubah menjadi <b>BATAL</b>.
                      </div>
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Input Alasan / Catatan Admin */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Catatan / Alasan Stok Kosong:
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setSoldModalData(prev => prev ? { ...prev, note: e.target.value } : null)}
                placeholder="Contoh: Stok di alokasi DealPOS Marketplace habis / fisik rusak."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white"
              />
            </div>

            {/* Opsi Notifikasi Grup Live Chat WMS ke Store */}
            <div className="p-3 bg-indigo-50/80 dark:bg-indigo-950/40 rounded-xl border border-indigo-200 dark:border-indigo-800/60">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendWaToStore}
                  onChange={(e) => setSoldModalData(prev => prev ? { ...prev, sendWaToStore: e.target.checked } : null)}
                  className="w-4 h-4 mt-0.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <div className="text-xs">
                  <div className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Kirim Notifikasi ke Grup Live Chat WMS Store</span>
                  </div>
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-400 mt-0.5">
                    Pesan rincian barang kosong & tindakan dikirim otomatis ke Grup Live Chat {order.nama_pengirim || 'Store'} (@warehouse · @chocoadm · Store).
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Footer Modal */}
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSoldModalData(null)}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleConfirmSoldProcess}
              className={`px-4 py-1.5 text-xs font-bold rounded-xl text-white shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50 ${
                resolution === 'cancel_order'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>{resolution === 'cancel_order' ? 'Konfirmasi Batalkan Pesanan' : 'Konfirmasi & Simpan'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

    const renderSjDealposModal = () => {
    if (!sjModalData) return null;
    const { order, item, noSj, applyToAllMarketplace } = sjModalData;
    const mktItems = (order.items || []).filter((it) => isMarketplaceFulfillmentItem(it));

    return (
      <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-amber-500/10">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500 text-white shadow-xs">
                <FileCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Input No. Surat Jalan DealPOS
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Transfer MKT / Warehouse ➡️ {order.nama_pengirim}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSjModalData(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/80 space-y-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-white">
                Pesanan: <span className="font-mono text-indigo-600 dark:text-indigo-400">{order.no_pesanan}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Tujuan Toko: <span className="font-medium text-slate-700 dark:text-slate-300">{order.nama_pengirim}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Customer: <span className="font-medium text-slate-700 dark:text-slate-300">{order.nama_tujuan}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Nomor Surat Jalan DealPOS (Copas dari DealPOS):
              </label>
              <div className="relative">
                <input
                  type="text"
                  autoFocus
                  value={noSj}
                  onChange={(e) => setSjModalData(prev => prev ? { ...prev, noSj: e.target.value } : null)}
                  placeholder="Contoh: TR-202609-0042 atau SJ-MKT-089"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border-2 border-amber-400 dark:border-amber-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveSjDealpos();
                    }
                  }}
                />
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                *Salin nomor transfer/surat jalan dari sistem DealPOS lalu tempel di sini.
              </p>
            </div>

            {mktItems.length > 1 && (
              <div className="p-3 bg-amber-50/70 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-800/60">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyToAllMarketplace}
                    onChange={(e) => setSjModalData(prev => prev ? { ...prev, applyToAllMarketplace: e.target.checked } : null)}
                    className="w-4 h-4 mt-0.5 rounded border-amber-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-amber-900 dark:text-amber-200">
                      Terapkan ke semua item Marketplace ({mktItems.length} produk)
                    </span>
                    <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
                      Cocok jika produk-produk marketplace untuk order ini dikirim dalam satu surat jalan yang sama dari DealPOS.
                    </p>
                  </div>
                </label>
              </div>
            )}

            <div className="text-xs border-t border-slate-100 dark:border-slate-800 pt-3">
              <span className="font-semibold text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider block mb-1.5">
                Daftar Produk Fulfilment Marketplace:
              </span>
              <div className="max-h-36 overflow-y-auto space-y-1">
                {mktItems.map((it, idx) => {
                  const rawSku = String(it.sku || '').trim().toUpperCase();
                  const isPlaceholderSku = !rawSku || rawSku === '-' || rawSku === 'ALTER-REPAIR' || rawSku === 'NON-SKU' || rawSku === 'PRODUK-LAMA';
                  const candidateFromName = isPlaceholderSku && /^[A-Z0-9_-]{5,24}$/i.test(String(it.nama_produk || '').trim())
                    ? String(it.nama_produk || '').trim().toUpperCase()
                    : '';
                  const master = !isPlaceholderSku
                    ? lookupProductBySku(rawSku, productCatalog, it.nama_produk, it.size)
                    : candidateFromName
                    ? lookupProductBySku(candidateFromName, productCatalog)
                    : null;
                  const displaySku = master && master.found ? master.sku : it.sku || '-';
                  const displayName = master && master.found ? master.nama_produk : it.nama_produk || '-';
                  const displaySize = master && master.found
                    ? master.size || ''
                    : !isCorruptedColorCodeSize(displaySku, it.size) && it.size
                    ? it.size
                    : '';
                  return (
                    <div key={it.id || idx} className="flex justify-between items-center gap-2 text-[11px] p-1.5 rounded bg-slate-50 dark:bg-slate-800/50">
                      <div className="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold font-mono text-indigo-600 dark:text-indigo-400 shrink-0">{displaySku}</span>
                        <span className="text-slate-700 dark:text-slate-200 truncate">{displayName}</span>
                        {displaySize && displaySize !== '-' && (
                          <span className="px-1.5 py-0.2 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-mono font-bold shrink-0">
                            {displaySize}
                          </span>
                        )}
                      </div>
                      <span className="font-bold text-slate-700 dark:text-slate-300 shrink-0 tabular-nums">{it.qty} pcs</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSjModalData(null)}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleSaveSjDealpos}
              className="px-4 py-1.5 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-600 text-white shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Simpan No. SJ DealPOS</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderJadwalKirimStoreModal = () => {
    if (!jadwalModalOrder) return null;
    const order = jadwalModalOrder;

    return (
      <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col">
          <div className="flex justify-between items-center px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 rounded-xl">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 dark:text-white text-base">Atur Jadwal Kirim ke Store</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Order ID: #{order.no_pesanan}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setJadwalModalOrder(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            {/* Info Pesanan */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Store / Tujuan:</span>
                <span className="font-bold text-slate-800 dark:text-white">{order.nama_tujuan || order.nama_pengirim}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Produk:</span>
                <span className="font-semibold text-slate-800 dark:text-white">{order.items?.length || 0} item</span>
              </div>
              {order.jasa_kirim && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Jasa Kirim / Kurir:</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{order.jasa_kirim}</span>
                </div>
              )}
            </div>

            {/* Input Tanggal Jadwal Kirim */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Tanggal Jadwal Kirim ke Store: <span className="text-red-500">*</span></span>
              </label>
              <input
                type="date"
                value={inputJadwalDate}
                onChange={(e) => setInputJadwalDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border-2 border-indigo-300 dark:border-indigo-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-900 dark:text-white"
              />
            </div>

            {/* Input Catatan / Keterangan Kirim */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Catatan Pengiriman (Opsional):
              </label>
              <textarea
                value={inputJadwalCatatan}
                onChange={(e) => setInputJadwalCatatan(e.target.value)}
                placeholder="Contoh: Dibawa kurir internal rute sore / titip delivery toko"
                rows={2}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white resize-none"
              />
            </div>

            {/* Info Status Otomatis Selesai */}
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
                Menyimpan jadwal kirim ini akan otomatis memperbarui status pesanan menjadi <strong>Selesai</strong> dalam rekap pesanan.
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
            <button
              type="button"
              disabled={isSavingJadwal}
              onClick={() => setJadwalModalOrder(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isSavingJadwal || !inputJadwalDate}
              onClick={handleSaveJadwalKirimStore}
              className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSavingJadwal ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Simpan Jadwal Store</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderResiModal = () => {
    if (!resiModalOrder) return null;

    return (
      <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
          <div className="flex justify-between items-center px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-indigo-50/80 dark:bg-indigo-950/40">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-600 text-white">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">Input / Update Nomor Resi</h3>
                <p className="text-[10px] text-slate-500 font-mono">{resiModalOrder.no_pesanan}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setResiModalOrder(null)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>

          <div className="p-5 flex flex-col gap-3.5">
            <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 text-[11px] text-slate-600 dark:text-slate-300 space-y-1 border border-slate-200/80 dark:border-slate-800">
              <p><span className="font-semibold text-slate-400">Penerima:</span> <strong className="text-slate-800 dark:text-slate-200">{resiModalOrder.nama_tujuan || '-'}</strong> ({resiModalOrder.no_telp_tujuan || '-'})</p>
              <p><span className="font-semibold text-slate-400">Jasa Kirim:</span> {resiModalOrder.jasa_kirim || '-'}</p>
              <p><span className="font-semibold text-slate-400">Alamat:</span> <span className="line-clamp-2">{resiModalOrder.alamat_tujuan || '-'}</span></p>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Nomor Resi Pengiriman:
              </label>
              <input
                type="text"
                value={inputResiValue}
                onChange={(e) => setInputResiValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && inputResiValue.trim() && !isSavingResi) {
                    handleSaveResiModal();
                  }
                }}
                placeholder="Contoh: JNE1234567890 / SPX012345"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                autoFocus
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
            <button
              type="button"
              onClick={() => setResiModalOrder(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isSavingResi || !inputResiValue.trim()}
              onClick={handleSaveResiModal}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-600/20 disabled:opacity-50 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              {isSavingResi ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Simpan & Kirim Notif</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderOrderDetailsModal = () => {
    if (!selectedOrderDetails) return null;
    const badgeInfo = getOrderStatusBadgeInfo(selectedOrderDetails);
    return (
      <OrderDetailModal
        order={selectedOrderDetails}
        onClose={() => setSelectedOrderDetails(null)}
        userIsAdmin={userIsAdmin}
        isStoreUser={isStoreUser}
        userAssignedStore={userAssignedStore}
        productCatalog={productCatalog}
        outlets={outlets}
        copiedSj={copiedSj}
        copiedResi={copiedResi}
        statusLabel={badgeInfo.label}
        statusBadgeClass={badgeInfo.badgeClass}
        isIncomingFulfillment={isOrderIncomingFulfillment(selectedOrderDetails)}
        isKirimKeStore={isKirimKeStore(selectedOrderDetails)}
        isSentToWarehouse={isOrderSentToWarehouse(selectedOrderDetails)}
        isEligibleKirimKeGudang={isOrderEligibleKirimKeGudang(selectedOrderDetails)}
        hasPendingStoreFulfillment={hasPendingStoreFulfillment(selectedOrderDetails)}
        isSendingStoreReminder={
          sendingReminderOrderKey === (selectedOrderDetails.no_pesanan || (selectedOrderDetails as any).id)
        }
        isEligibleSjStruk={isEligibleForSjStruk(selectedOrderDetails)}
        isOrderSelesai={isOrderSelesai(selectedOrderDetails)}
        isStoreFulfilledItem={isStoreFulfilledItem}
        isStoreItemReceived={isStoreItemReceived}
        getValidItemSjDealpos={getValidItemSjDealpos}
        generateCustomerWaTemplate={generateCustomerWaTemplate}
        getCleanCustomerPhone={getCleanCustomerPhone}
        onOpenActionSheet={(o) => setActionSheetOrder(o)}
        onCopySj={(sj) => {
          copyToClipboard(sj, `No. SJ DealPOS ${sj} disalin!`);
          setCopiedSj(sj);
          setTimeout(() => setCopiedSj((prev) => (prev === sj ? null : prev)), 2000);
        }}
        onCopyResi={(orderNo, resi) => {
          copyToClipboard(resi, `Nomor Resi ${resi} disalin!`);
          setCopiedResi(orderNo);
          setTimeout(() => setCopiedResi((prev) => (prev === orderNo ? null : prev)), 2000);
        }}
        onCopyWaTemplate={(text) =>
          copyToClipboard(text, "Format pesan WA Customer berhasil disalin!")
        }
        onCopyFullSummary={(o) =>
          copyToClipboard(
            formatOrderFullSummary(o),
            "Rincian lengkap pesanan (format WA) berhasil disalin!"
          )
        }
        onOpenWaModal={(o) => setWaModalOrder(o)}
        onOpenJadwal={(o) => handleOpenJadwalModal(o)}
        onUpdateResi={(o) => {
          if (!userIsAdmin) {
            onShowToast("Akses ditolak: Hanya Admin yang dapat memperbarui nomor resi.", "error");
            return;
          }
          handleUpdateResi(o.no_pesanan!);
        }}
        onKirimKeGudang={(o) => {
          if (!isStoreUser) return;
          const storeItems = (o.items || []).filter(
            (it) =>
              it.fulfillment &&
              !it.fulfillment.toLowerCase().includes("marketplace") &&
              !it.fulfillment.toLowerCase().includes("gudang")
          );
          const myStoreItems = userAssignedStore
            ? storeItems.filter((it) => isSameStore(it.fulfillment, userAssignedStore))
            : storeItems;
          setAlterActionData({
            order: o,
            targetItems: myStoreItems.length > 0 ? myStoreItems : o.items || [],
            actionType: "mark_sent_store",
          });
        }}
        onReceiveAllStoreItems={(o) => void handleReceiveAllStoreItems(o)}
        onSendStoreReminder={(o) => void handleSendStoreReminder(o)}
        onPrintPicking={(o) => handlePrintPickingList(o)}
        onPrintLabel={(o) => handlePrintLabel(o)}
        onPrintSjStruk={(o) => setSjAlterModalOrders([o])}
        onToggleStoreItemReceived={(o, it, idx, received) =>
          handleMarkStoreItemReceived(o, it, idx, received)
        }
        onPreviewPhoto={handleOpenPhotoPreview}
      />
    );
  };

  const handlePrintLabel = async (singleOrBatchOrder?: ManualShipmentOrder | ManualShipmentOrder[] | any) => {
    if (isStoreUser) {
      onShowToast('Akun Store hanya memiliki akses cetak Struk Surat Jalan (Rangkap 2), bukan Label Pengiriman A6.', 'warning');
      return;
    }

    const isOrderArray = Array.isArray(singleOrBatchOrder);
    const isRealOrder = Boolean(
      !isOrderArray &&
      singleOrBatchOrder &&
      typeof singleOrBatchOrder === 'object' &&
      !('nativeEvent' in singleOrBatchOrder) &&
      !('bubbles' in singleOrBatchOrder) &&
      (singleOrBatchOrder.no_pesanan || singleOrBatchOrder.id || (Array.isArray(singleOrBatchOrder.items) && singleOrBatchOrder.items.length > 0))
    );

    const itemsToPrint = isOrderArray
      ? (singleOrBatchOrder as ManualShipmentOrder[])
      : isRealOrder
      ? [singleOrBatchOrder as ManualShipmentOrder]
      : scopedOrders.filter(o => {
          const k = getOrderKey(o);
          return k && selectedOrders.has(k);
        });

    if (itemsToPrint.length === 0) {
      onShowToast('Pilih setidaknya satu pesanan untuk dicetak labelnya', 'info');
      return;
    }

    const activeItemsToPrint = itemsToPrint.filter(o => {
      if (o.status === 'batal') return false;
      const items = ensureOrderItems(o);
      return items.length > 0 && items.some(it => it.item_status !== 'sold_out' && it.item_status !== 'cancelled');
    });
    if (activeItemsToPrint.length === 0) {
      onShowToast('Pesanan yang dipilih berstatus Batal atau semua itemnya Sold Out', 'warning');
      return;
    }

    setLoading(true);
    try {
      const liveItemsToPrint = await refreshOrdersLiveBeforePrint(activeItemsToPrint);
      const enrichedOrders = await enrichOrdersWithLocations(liveItemsToPrint);

      // Tetap gunakan batch pesanan sebagai penanda (#Urut + Batch ID) meski Label A6 dicetak terlebih dahulu
      const { ordersWithBatch, metadataMap } = assignOrReuseManualBatchMetadata({
        targetOrders: enrichedOrders,
        allOrders: orders,
        productCatalog: productCatalogRef.current,
        forPicking: false,
      });

      const orderIds = ordersWithBatch.map(o => o.no_pesanan || (o as any).id).filter(Boolean);
      const nowIso = new Date().toISOString();
      let movedToDiprosesCount = 0;

      // Tandai label sudah dicetak; pindah ke 'diproses' otomatis apabila Picking List A4 JUGA sudah dicetak
      setOrders(prev => prev.map(o => {
        const k1 = o.no_pesanan ? String(o.no_pesanan).trim() : '';
        const k2 = (o as any).id ? String((o as any).id).trim() : '';
        const meta = (k1 && metadataMap.get(k1)) || (k2 && metadataMap.get(k2));
        if (meta || orderIds.includes(k2) || (k1 && orderIds.includes(k1))) {
          const bothDone = !!o.is_picking_printed;
          const flowStr = (o.alteration_repair_data?.status_flow || '').toLowerCase();
          const isFlowAktif = ['dalam_pengerjaan', 'selesai_qc', 'diterima_warehouse', 'siap_dikirim'].includes(flowStr);
          const isWhRec = Boolean(o.alteration_repair_data?.tgl_terima_warehouse);
          const canTransition = o.status !== 'batal' && !isOrderSelesai(o);
          if (bothDone && canTransition && o.status !== 'diproses') movedToDiprosesCount++;
          return {
            ...o,
            status: canTransition
              ? ((bothDone || o.status === 'diproses' || isFlowAktif || isWhRec) ? 'diproses' : 'diterima')
              : o.status,
            is_label_printed: true,
            tgl_cetak_label: o.tgl_cetak_label || nowIso,
            batch_id: meta?.batch_id || o.batch_id,
            daily_seq_no: meta?.daily_seq_no || o.daily_seq_no,
            daily_seq_date: meta?.daily_seq_date || o.daily_seq_date,
            courier_group: meta?.courier_group || o.courier_group,
          };
        }
        return o;
      }));

      if (selectedOrderDetails) {
        const d1 = selectedOrderDetails.no_pesanan ? String(selectedOrderDetails.no_pesanan).trim() : '';
        const d2 = (selectedOrderDetails as any).id ? String((selectedOrderDetails as any).id).trim() : '';
        const dMeta = (d1 && metadataMap.get(d1)) || (d2 && metadataMap.get(d2));
        if (dMeta || orderIds.includes(d2) || (d1 && orderIds.includes(d1))) {
          setSelectedOrderDetails(prev => {
            if (!prev) return null;
            const bothDone = !!prev.is_picking_printed;
            const flowStr = (prev.alteration_repair_data?.status_flow || '').toLowerCase();
            const isFlowAktif = ['dalam_pengerjaan', 'selesai_qc', 'diterima_warehouse', 'siap_dikirim'].includes(flowStr);
            const isWhRec = Boolean(prev.alteration_repair_data?.tgl_terima_warehouse);
            const canTransition = prev.status !== 'batal' && !isOrderSelesai(prev);
            return {
              ...prev,
              status: canTransition
                ? ((bothDone || prev.status === 'diproses' || isFlowAktif || isWhRec) ? 'diproses' : 'diterima')
                : prev.status,
              is_label_printed: true,
              tgl_cetak_label: prev.tgl_cetak_label || nowIso,
              batch_id: dMeta?.batch_id || prev.batch_id,
              daily_seq_no: dMeta?.daily_seq_no || prev.daily_seq_no,
              daily_seq_date: dMeta?.daily_seq_date || prev.daily_seq_date,
              courier_group: dMeta?.courier_group || prev.courier_group,
            };
          });
        }
      }

      await updateOrderPrintStatus(orderIds, 'label', metadataMap).catch(err =>
        console.warn('Async print status error:', err)
      );

      const qrMap: Record<string, string> = {};
      for (const order of ordersWithBatch) {
        try {
          const qrDataUrl = await QRCode.toDataURL(order.no_pesanan || 'UNKNOWN', {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 180
          });
          qrMap[order.no_pesanan || ''] = qrDataUrl;
        } catch (err) {
          console.error('QR generation error:', err);
        }
      }

      setPrintPayload({
        mode: 'LABEL',
        orders: ordersWithBatch,
        qrMap,
        timestamp: Date.now(),
      });

      if (!isRealOrder && !isOrderArray) {
        setSelectedOrders(new Set());
      }
      if (movedToDiprosesCount > 0) {
        onShowToast(`Menyiapkan cetak Label A6 ${ordersWithBatch.length} paket (2/2 tahap selesai — pesanan pindah ke Diproses)`, 'success');
      } else {
        onShowToast(`Menyiapkan cetak Label A6 ${ordersWithBatch.length} paket (Tahap 1/2 — cetak Picking A4 juga agar pindah ke Diproses)`, 'info');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateResi = (no_pesanan: string) => {
    const targetOrder = orders.find(o => o.no_pesanan === no_pesanan || (o as any).id === no_pesanan);
    if (!targetOrder) {
      onShowToast('Pesanan tidak ditemukan', 'error');
      return;
    }
    setResiModalOrder(targetOrder);
    setInputResiValue(targetOrder.no_resi || '');
  };

  const saveSingleOrderResi = async (
    targetOrder: ManualShipmentOrder,
    rawResi: string
  ): Promise<boolean> => {
    const cleanResi = rawResi.trim();
    if (!cleanResi) {
      onShowToast('Silakan masukkan nomor resi', 'warning');
      return false;
    }

    const no_pesanan = targetOrder.no_pesanan || (targetOrder as any).id;
    try {
      const success = await updateShipmentResi(no_pesanan, cleanResi);
      if (success) {
        const nowIso = new Date().toISOString();
        const autoReceiveItems = (itemsList?: ManualShipmentItem[]) =>
          (itemsList || []).map((it) => {
            if (isStoreFulfilledItem(targetOrder, it) && it.item_status !== 'sold_out' && it.item_status !== 'cancelled' && !it.received_at_warehouse) {
              return {
                ...it,
                received_at_warehouse: true,
                received_at: nowIso,
                received_by: 'Otomatis (Pesanan Terkirim)',
              };
            }
            return it;
          });

        const updatedItemsForDb = autoReceiveItems(targetOrder.items);
        const hadUnreceivedStoreItems = (targetOrder.items || []).some(
          (it) => isStoreFulfilledItem(targetOrder, it) && it.item_status !== 'sold_out' && it.item_status !== 'cancelled' && !it.received_at_warehouse
        );
        if (hadUnreceivedStoreItems) {
          editManualShipment({
            ...targetOrder,
            no_resi: cleanResi,
            status: 'dikirim',
            items: updatedItemsForDb,
          }).catch((err) => console.warn('Auto-receive store items on resi update warning:', err));
        }

        setOrders(prev => prev.map(o => (o.no_pesanan === no_pesanan || (o as any).id === no_pesanan) ? { ...o, no_resi: cleanResi, status: 'dikirim', items: autoReceiveItems(o.items) } : o));
        if (selectedOrderDetails && (selectedOrderDetails.no_pesanan === no_pesanan || (selectedOrderDetails as any).id === no_pesanan)) {
          setSelectedOrderDetails(prev => prev ? { ...prev, no_resi: cleanResi, status: 'dikirim', items: autoReceiveItems(prev.items) } : null);
        }
        onShowToast('Resi berhasil diupdate & status otomatis berubah menjadi Dikirim (Item Store otomatis Sudah Terima)', 'success');

        // OTOMATIS LIVE CHAT WMS: Kirim notifikasi update resi ke Grup Store
        const resiActor = session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang';
        void notifyOrderResiUpdatedToChat(targetOrder, cleanResi, resiActor);

        // NOTIFIKASI EMAIL RESI (Chocochips Official) ke Store & Customer jika dilampirkan
        triggerOrderEmailNotifications(
          { ...targetOrder, no_resi: cleanResi, status: 'dikirim' },
          'status_dikirim'
        ).catch((err) => console.warn('Resi email trigger error:', err));

        return true;
      } else {
        onShowToast('Gagal memperbarui nomor resi di database', 'error');
        return false;
      }
    } catch (err: any) {
      onShowToast(`Error: ${err?.message || 'Gagal menyimpan resi'}`, 'error');
      return false;
    }
  };

  const handleSaveResiModal = async () => {
    if (!resiModalOrder) return;
    setIsSavingResi(true);
    try {
      const ok = await saveSingleOrderResi(resiModalOrder, inputResiValue);
      if (ok) {
        setResiModalOrder(null);
      }
    } finally {
      setIsSavingResi(false);
    }
  };

  const handleEdit = (order: ManualShipmentOrder) => {
    // Validasi otorisasi: Hanya Admin Gudang / Superadmin yang memiliki izin mengedit pesanan
    if (!userIsAdmin) {
      onShowToast('Akses dibatasi: Hanya Admin Gudang / Superadmin yang berhak mengedit pesanan. Jika ada kesalahan data, silakan ajukan ke Admin via Pusat Bantuan.', 'error');
      return;
    }
    setEditingOrder(order);
    setPengirim(order.nama_pengirim || '');
    setPicStore(
      getValidPersonPicName(
        order.pic_store || order.alteration_repair_data?.pic_pemohon,
        order.nama_pengirim,
        outlets
      )
    );
    setTelpPengirim(order.no_telp_store || '');
    setEmailStore(order.email_store || (order.alteration_repair_data?.pic_store_email) || '');
    setTransPengirim((order.no_transaksi_pengirim || []).join(', '));
    
    const rawJasa = (order.jasa_kirim || '').trim();
    const rawAlamat = (order.alamat_tujuan || '').trim();
    const isDropStoreOrder =
      rawJasa.toLowerCase().includes('drop ke store') ||
      rawAlamat.startsWith('[DROP OFF STORE]');

    if (isDropStoreOrder) {
      setDeliveryMethod('drop_store');
      setJasaKirim('Drop ke Store');
      setIsCustomJasaKirim(false);
      setCustomJasaKirim('');
      const dropMatch = rawAlamat.match(/\[DROP OFF STORE\]:\s*([^-\n]+)/i);
      setDropStoreTarget(dropMatch ? dropMatch[1].trim() : (order.nama_pengirim || ''));
    } else {
      setDeliveryMethod('expedition');
      setDropStoreTarget('');
      const expeditionOptions = jasaKirimList.filter((jk) => !jk.toLowerCase().includes('drop ke store'));
      if (!rawJasa || expeditionOptions.includes(rawJasa)) {
        setJasaKirim(rawJasa);
        setIsCustomJasaKirim(false);
        setCustomJasaKirim('');
      } else {
        setJasaKirim(rawJasa);
        setCustomJasaKirim(rawJasa);
        setIsCustomJasaKirim(true);
      }
    }
    
    setTujuan(order.nama_tujuan || '');
    setTelpTujuan(order.no_telp_tujuan || '');
    setEmailCustomer(order.email_customer || '');
    setAlamatTujuan(order.alamat_tujuan || '');
    setNotesPaket(order.notes_paket || '');
    setTransCustomer(order.no_pesanan || order.no_transaksi_customer || '');
    const hydratedEditItems = (order.items || []).map((it) => {
      const summary = getItemAlterationSummary(order, it);
      if (!summary.isAlter) return it;
      return {
        ...it,
        needs_alteration: true,
        id_form_alter: it.id_form_alter || summary.idFormAlter || undefined,
        alteration_detail: it.alteration_detail || summary.alterationDetail || undefined,
        repair_detail: it.repair_detail || summary.repairDetail || undefined,
        foto_urls: summary.allPhotos.length > 0 ? summary.allPhotos : it.foto_urls,
      };
    });
    setItems(hydratedEditItems);
    
    setActiveTab('form');
  };

  const handleDelete = async (no_pesanan: string) => {
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang memiliki izin menghapus pesanan.', 'error');
      return;
    }
    if (!confirm(`Yakin ingin menghapus pesanan ${no_pesanan}?`)) return;
    setLoading(true);
    const success = await deleteManualShipment(no_pesanan);
    if (success) {
      void removePendingAutoPickingTask(no_pesanan).catch(() => {});
      onShowToast('Pesanan berhasil dihapus', 'success');
      loadOrders(true);
    } else {
      onShowToast('Gagal hapus pesanan', 'error');
    }
    setLoading(false);
  };

  /**
   * Action Handler: Batalkan Pesanan Manual Shipment
   * Status diubah menjadi 'batal', alasan pembatalan dicatat ke audit trail history_logs,
   * histori tetap tersimpan permanen di sistem, dan notifikasi WA dikirim via Fonnte jika dipilih.
   */
  const handleConfirmCancelOrder = async (
    order: ManualShipmentOrder,
    reason: string,
    notes: string,
    sendWa: boolean
  ) => {
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang berhak membatalkan pesanan. Store silakan ajukan permohonan pembatalan ke Admin.', 'error');
      return;
    }
    setIsSubmittingCancel(true);
    try {
      const actor = session?.name || getUserPersonName(session?.username) || 'Admin';
      const nowStr = new Date().toISOString();
      const reasonText = reason === 'Lainnya (Tuliskan alasan spesifik)' && notes
        ? notes
        : `${reason}${notes ? ` - ${notes}` : ''}`;

      const cancelLog = {
        id: `hist_cancel_${Date.now()}`,
        timestamp: nowStr,
        actor,
        action: 'cancelled_all' as const,
        note: `Pesanan dibatalkan. Alasan: ${reasonText}`,
      };

      const existingLogs = Array.isArray(order.history_logs) ? order.history_logs : [];
      const updatedLogs = [...existingLogs, cancelLog];

      // Tandai status items juga agar konsisten
      const updatedItems = (order.items || []).map((it) => ({
        ...it,
        item_status: 'cancelled' as const,
      }));

      const dateIdStr = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const updatedOrder: ManualShipmentOrder = {
        ...order,
        status: 'batal',
        items: updatedItems,
        history_logs: updatedLogs,
        notes_paket: `${order.notes_paket || ''}\n[BATAL]: Alasan: ${reasonText} (oleh ${actor} pada ${dateIdStr})`.trim(),
      };

      const res = await editManualShipment(updatedOrder);
      if (res.success) {
        void removePendingAutoPickingTask(order.no_pesanan).catch(() => {});
        onShowToast(`Pesanan ${order.no_pesanan} berhasil dibatalkan. Histori tersimpan.`, 'success');

        // Kirim notifikasi pembatalan ke Grup Live Chat WMS jika diminta
        if (sendWa) {
          void notifyOrderCancelledToChat(updatedOrder, reasonText, actor).then(() => {
            onShowToast('Notifikasi pembatalan dikirim ke Grup Live Chat WMS!', 'info');
          });
        }

        // NOTIFIKASI EMAIL PEMBATALAN (Chocochips Official) ke Store & Customer jika dilampirkan
        triggerOrderEmailNotifications(updatedOrder, 'status_batal', reasonText)
          .catch((err) => console.warn('Cancel email error:', err));

        setCancelModalOrder(null);
        if (selectedOrderDetails?.no_pesanan === order.no_pesanan) {
          setSelectedOrderDetails(updatedOrder);
        }
        await loadOrders(true);
      } else {
        onShowToast(`Gagal membatalkan pesanan: ${res.message}`, 'error');
      }
    } catch (err: any) {
      console.error('Error saat batalkan pesanan:', err);
      onShowToast(`Error: ${err?.message || 'Gagal membatalkan pesanan'}`, 'error');
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  // Helper: Deteksi apakah pesanan ditujukan kirim ke Store atau ke Customer
  const isKirimKeStore = (order: ManualShipmentOrder): boolean => {
    return isKirimKeStoreOrder(order);
  };

  // Helper: Tahap Selesai
  // Selesai jika salah satu bukti pengiriman sudah terisi (No. Resi ATAU Jadwal Kirim Store),
  // sehingga perubahan jasa kirim di tengah proses (mis. JNE -> Kurir Internal / GoSend) tetap dianggap selesai.
  const isOrderSelesai = (order: ManualShipmentOrder): boolean => {
    return isOrderDeliveryFulfilled(order);
  };

  // Helper: Resolve info packing dari metadata [STORE_METADATA] manual_shipment atau indeks Scan Packing Universal
  const getOrderPackingInfo = (order: ManualShipmentOrder): {
    packing_no?: string;
    packed_at?: string;
    packed_by?: string;
    packing_station?: string;
  } | null => {
    if (order.is_packed || order.packed_at || order.packing_no) {
      return {
        packing_no: order.packing_no,
        packed_at: order.packed_at,
        packed_by: order.packed_by,
        packing_station: order.packing_station,
      };
    }
    const idxHit = lookupManualAlterPackingInfo(manualPackingMap, order);
    if (idxHit) {
      return {
        packing_no: idxHit.packing_no,
        packed_at: idxHit.completed_at,
        packed_by: idxHit.operator_name,
        packing_station: idxHit.station_name,
      };
    }
    return null;
  };

  // Helper: Tahap Menunggu Pickup/Drop
  // Pesanan Manual/Alter yang sudah memiliki data Scan Packing (sesuai) namun belum masuk tahap Selesai/Batal
  const isOrderMenungguPickup = (order: ManualShipmentOrder): boolean => {
    if (order.status === 'batal') return false;
    if (isOrderSelesai(order)) return false;
    return Boolean(getOrderPackingInfo(order));
  };

  // Helper: Tahap Sedang Diproses (Prinsip Manual/Alter tetap dipertahankan)
  // Pindah dari Pesanan Baru ke Sedang Diproses saat:
  // 1. Cetak Picking List A4 & Cetak Label Paket A6 keduanya sudah dicetak (batch_id/daily_seq_no tetap jadi penanda batch)
  // 2. Atau status eksplisit sudah 'diproses' / flow pengerjaan alterasi sudah aktif di Warehouse
  const isOrderSedangDiproses = (order: ManualShipmentOrder): boolean => {
    if (order.status === 'batal') return false;
    if (isOrderSelesai(order)) return false;
    if (isOrderMenungguPickup(order)) return false;

    const hasExplicitDiproses = order.status === 'diproses';
    const hasBothPrinted = !!(order.is_picking_printed && order.is_label_printed);
    const flowStr = (order.alteration_repair_data?.status_flow || '').toLowerCase();
    const isFlowAktif = ['dalam_pengerjaan', 'selesai_qc', 'diterima_warehouse', 'siap_dikirim'].includes(flowStr);
    const isWhReceived = Boolean(order.alteration_repair_data?.tgl_terima_warehouse);

    return hasExplicitDiproses || hasBothPrinted || isFlowAktif || isWhReceived;
  };

  // Helper: Tahap Pesanan Baru
  // Pesanan baru = baru disubmit belum pernah di proses atau dikerjakan oleh admin
  const isOrderPesananBaru = (order: ManualShipmentOrder): boolean => {
    if (order.status === 'batal') return false;
    if (isOrderSelesai(order)) return false;
    if (isOrderMenungguPickup(order)) return false;
    if (isOrderSedangDiproses(order)) return false;
    return true;
  };

  // Helper: Status efektif & konfigurasi badge yang selalu sinkron dengan 4 Tahap Proses (Baru -> Diproses -> Menunggu Pickup/Drop -> Selesai)
  const getOrderStatusBadgeInfo = (order: ManualShipmentOrder): {
    effectiveStatus: 'batal' | 'dikirim' | 'menunggu_pickup' | 'diproses' | 'diterima';
    label: string;
    badgeClass: string;
  } => {
    if (order.status === 'batal') {
      return {
        effectiveStatus: 'batal',
        label: 'Batal',
        badgeClass: 'border-red-400 dark:border-red-600/70 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40',
      };
    }
    if (isOrderSelesai(order)) {
      return {
        effectiveStatus: 'dikirim',
        label: order.status === 'selesai' ? 'Selesai' : 'Dikirim',
        badgeClass: 'border-emerald-400 dark:border-emerald-600/70 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40',
      };
    }
    if (isOrderMenungguPickup(order)) {
      return {
        effectiveStatus: 'menunggu_pickup',
        label: 'Menunggu Pickup/Drop',
        badgeClass: 'border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60',
      };
    }
    if (isOrderSedangDiproses(order)) {
      return {
        effectiveStatus: 'diproses',
        label: 'Diproses',
        badgeClass: 'border-yellow-400 dark:border-yellow-600/70 text-yellow-800 dark:text-yellow-300 bg-yellow-50 dark:bg-yellow-950/40',
      };
    }
    return {
      effectiveStatus: 'diterima',
      label: 'Diterima',
      badgeClass: 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800',
    };
  };

  /**
   * Helper: Standar Kelayakan Cetak SJ Struk (Rangkap 2)
   * Hanya berlaku untuk kepentingan:
   * 1. Pesanan alter/repair produk diambil dari store
   * 2. Pesanan manual shipment yang menyertakan fitur alter dan produk diambil dari store
   * 3. Pesanan manual shipment produk diambil dari store sebagai lampiran kirim dari store to warehouse
   *    (fitur ini memunculkan notif ke store terkait untuk mengirimkan produk dari store tersebut ke warehouse)
   */
  const isEligibleForSjStruk = (order: ManualShipmentOrder): boolean => {
    if (!order) return false;
    const isAr = hasRealAlterItems(order);
    const hasAlter = (order.items || []).some(isRealAlterItem);

    const sender = (order.nama_pengirim || '').toLowerCase().trim();
    const arOrigin = (order.alteration_repair_data?.nama_asal || '').toLowerCase().trim();
    const sumberBarang = order.alteration_repair_data?.sumber_barang;
    
    // Apakah produk diambil dari store (bukan dari internal gudang murni)
    const isFromStore = 
      sumberBarang === 'store' ||
      (sender !== '' && !sender.includes('gudang') && !sender.includes('warehouse')) ||
      (arOrigin !== '' && !arOrigin.includes('gudang') && !arOrigin.includes('warehouse')) ||
      (order.items || []).some(it => {
        const ful = (it.fulfillment || '').toLowerCase().trim();
        return ful !== '' && !ful.includes('gudang') && !ful.includes('warehouse');
      });

    // 1. Pesanan alter/repair produk diambil dari store
    if (isAr && isFromStore) return true;

    // 2. Pesanan manual shipment yang menyertakan fitur alter dan produk diambil dari store
    if (hasAlter && isFromStore) return true;

    // 3. Pesanan manual shipment produk diambil dari store sebagai lampiran kirim store to warehouse
    if (isFromStore) return true;

    return false;
  };

  /**
   * Mengirimkan notifikasi WhatsApp ke Store penyedia produk terkait
   * agar store mengirimkan fisik produk pesanan ke gudang pusat / penjahit
   */
  const handleSendWaStoreNoticeDirect = (targetOrder: ManualShipmentOrder) => {
    setWaNoticeModalOrder(targetOrder);
  };

  // Scope pesanan berdasarkan otorisasi Store pengguna atau Filter Store yang dipilih
  const scopedOrders = useMemo(() => {
    let result = orders;
    // Proteksi Keamanan: Akun Store hanya boleh melihat pesanan tokonya sendiri
    if (!userIsAdmin && userAssignedStore) {
      result = result.filter(o => {
        const isFromThisStore = isSameStore(o.nama_pengirim, userAssignedStore) ||
                                isSameStore(o.alteration_repair_data?.nama_asal, userAssignedStore);
        const hasStoreItem = (o.items || []).some(it => isSameStore(it.fulfillment, userAssignedStore));
        return isFromThisStore || hasStoreItem;
      });
    } else if (filterStore && filterStore !== 'all') {
      result = result.filter(o => {
        const isFromFilterStore = isSameStore(o.nama_pengirim, filterStore) ||
                                  isSameStore(o.alteration_repair_data?.nama_asal, filterStore);
        const hasStoreItem = (o.items || []).some(it => isSameStore(it.fulfillment, filterStore));
        return isFromFilterStore || hasStoreItem;
      });
    }
    return result;
  }, [orders, userIsAdmin, userAssignedStore, filterStore]);

  // Helper: Deteksi apakah pesanan dibuat sendiri oleh store yang sedang login
  const isOrderOutgoingStore = (order: ManualShipmentOrder): boolean => {
    if (!userAssignedStore) return true;
    return isSameStore(order.nama_pengirim, userAssignedStore);
  };

  // Helper: Deteksi apakah pesanan diminta oleh toko lain dan barang difulfill dari store yang sedang login
  const isOrderIncomingFulfillment = (order: ManualShipmentOrder): boolean => {
    if (!userAssignedStore) return false;
    // Jika pesanan dibuat sendiri oleh toko ini, bukan pesanan masuk
    if (isSameStore(order.nama_pengirim, userAssignedStore)) return false;
    
    // Jika toko asal alterasi adalah toko ini
    if (isSameStore(order.alteration_repair_data?.nama_asal, userAssignedStore)) return true;
    
    // Jika salah satu item difulfill dari toko ini
    const itemsList = Array.isArray(order.items) ? order.items : [];
    return itemsList.some(it => isSameStore(it.fulfillment, userAssignedStore));
  };

  // Helper: Cek apakah suatu item dipenuhi dari Store Cabang (bukan Marketplace / Gudang / Warehouse)
  const isStoreFulfilledItem = (order: ManualShipmentOrder, it: ManualShipmentItem): boolean => {
    const ful = (it?.fulfillment || (it as any)?.toko_asal || (it as any)?.store_name || '').trim();
    if (!ful) return false;
    const fulLower = ful.toLowerCase();
    return (
      !fulLower.includes('marketplace') &&
      !fulLower.includes('gudang') &&
      !fulLower.includes('warehouse')
    );
  };

  // Helper: Cek apakah item yang difulfill dari Store sudah diterima fisik di Gudang (otomatis dianggap Sudah Terima saat sudah Packing / Terkirim / Selesai)
  const isStoreItemReceived = (order: ManualShipmentOrder, it: ManualShipmentItem): boolean => {
    if (!isStoreFulfilledItem(order, it)) return false;
    if (it.received_at_warehouse) return true;
    // AUTO-RECEIVE RULE: Sekalipun Admin belum klik Tandai Terima, begitu pesanan sudah dipacking (Menunggu Pickup/Drop) atau Terkirim / Selesai, otomatis dianggap Sudah Terima
    if (isOrderSelesai(order) || isOrderMenungguPickup(order)) return true;
    const ar = order?.alteration_repair_data;
    if (ar?.tgl_terima_warehouse) return true;
    const flowStr = (ar?.status_flow || '').toLowerCase();
    if (['diterima_warehouse', 'dalam_pengerjaan', 'selesai_qc', 'siap_dikirim', 'dikirim_kembali', 'selesai'].includes(flowStr)) {
      return true;
    }
    return false;
  };

  // Helper: Cek apakah seluruh item fulfillment store pada pesanan ini sudah diterima di Gudang
  const areAllStoreItemsReceived = (order: ManualShipmentOrder): boolean => {
    const storeItems = (order.items || []).filter(
      (it) => isStoreFulfilledItem(order, it) && it.item_status !== 'sold_out' && it.item_status !== 'cancelled'
    );
    if (storeItems.length === 0) return false;
    return storeItems.every((it) => isStoreItemReceived(order, it));
  };

  // Handler: Tandai item fulfillment Store sudah diterima fisik di Gudang Pusat (1-Click Admin Action)
  const handleMarkStoreItemReceived = async (
    order: ManualShipmentOrder,
    targetItem: ManualShipmentItem,
    targetIdx?: number,
    markAsReceived = true
  ) => {
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang dapat menandai penerimaan barang dari Store.', 'error');
      return;
    }
    if (!markAsReceived && (isOrderSelesai(order) || isOrderMenungguPickup(order))) {
      onShowToast('Pesanan yang sudah dipacking atau Terkirim / Selesai otomatis tercatat Sudah Terima di Gudang.', 'info');
      return;
    }

    const actor = session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang';
    const nowIso = new Date().toISOString();

    const updatedItems = (order.items || []).map((it, idx) => {
      const isMatch =
        (it.id && targetItem.id && it.id === targetItem.id) ||
        (targetIdx !== undefined && idx === targetIdx) ||
        (!it.id && !targetItem.id && it.sku === targetItem.sku && it.fulfillment === targetItem.fulfillment);
      if (!isMatch) return it;
      return {
        ...it,
        received_at_warehouse: markAsReceived,
        received_at: markAsReceived ? nowIso : undefined,
        received_by: markAsReceived ? actor : undefined,
      };
    });

    const storeItemsAfter = updatedItems.filter(
      (it) => isStoreFulfilledItem(order, it) && it.item_status !== 'sold_out' && it.item_status !== 'cancelled'
    );
    const allStoreReceivedNow = storeItemsAfter.length > 0 && storeItemsAfter.every((it) => Boolean(it.received_at_warehouse));

    let updatedArData = order.alteration_repair_data ? { ...order.alteration_repair_data } : undefined;
    if (allStoreReceivedNow && updatedArData) {
      updatedArData.tgl_terima_warehouse = updatedArData.tgl_terima_warehouse || nowIso.slice(0, 10);
      updatedArData.pic_terima_warehouse = updatedArData.pic_terima_warehouse || actor;
      if (!updatedArData.status_flow || updatedArData.status_flow === 'diajukan' || updatedArData.status_flow === 'dikirim_store') {
        updatedArData.status_flow = 'diterima_warehouse';
      }
    } else if (!markAsReceived && updatedArData && updatedArData.status_flow === 'diterima_warehouse' && !allStoreReceivedNow) {
      updatedArData.tgl_terima_warehouse = undefined;
      updatedArData.status_flow = updatedArData.tgl_kirim_store ? 'dikirim_store' : 'diajukan';
    }

    const newLog = {
      id: `log-recv-${Date.now()}`,
      timestamp: nowIso,
      actor,
      action: 'edited' as const,
      note: markAsReceived
        ? `Produk fulfillment store [${targetItem.sku}] ${targetItem.nama_produk} (${targetItem.fulfillment}) ditandai SUDAH TERIMA di Gudang.`
        : `Status terima gudang untuk [${targetItem.sku}] ${targetItem.nama_produk} (${targetItem.fulfillment}) dibatalkan.`,
      affected_sku: targetItem.sku,
      affected_item_name: targetItem.nama_produk,
    };

    const existingLogs = Array.isArray(order.history_logs) ? order.history_logs : [];
    const updatedOrder: ManualShipmentOrder = {
      ...order,
      items: updatedItems,
      ...(updatedArData ? { alteration_repair_data: updatedArData } : {}),
      history_logs: [newLog, ...existingLogs],
    };

    const orderKey = order.no_pesanan || (order as any).id;
    setOrders((prev) =>
      prev.map((o) => (o.no_pesanan === orderKey || (o as any).id === orderKey ? updatedOrder : o))
    );
    if (selectedOrderDetails && (selectedOrderDetails.no_pesanan === orderKey || (selectedOrderDetails as any).id === orderKey)) {
      setSelectedOrderDetails(updatedOrder);
    }

    const res = await editManualShipment(updatedOrder);
    if (res.success) {
      onShowToast(
        markAsReceived
          ? `✅ [${targetItem.sku}] dari ${targetItem.fulfillment} ditandai Sudah Terima di Gudang!`
          : `Status terima [${targetItem.sku}] dibatalkan`,
        markAsReceived ? 'success' : 'info'
      );
      void notifyWarehouseReceivedStoreItemToChat(updatedOrder, targetItem, markAsReceived, actor);
    } else {
      onShowToast(`Gagal menyimpan status terima: ${res.message}`, 'error');
      loadOrders();
    }
  };

  // Helper: Cek apakah produk fisik sudah diatur kirim dari store ke warehouse
  const isOrderSentToWarehouse = (order: ManualShipmentOrder): boolean => {
    if (areAllStoreItemsReceived(order)) return true;
    const ar = order?.alteration_repair_data;
    if (!ar) return false;
    if (['dikirim_store', 'diterima_warehouse', 'dalam_pengerjaan', 'selesai_qc', 'dikirim_kembali', 'selesai'].includes(ar.status_flow || '')) {
      return true;
    }
    if (ar.tgl_kirim_store || ar.kurir_kirim_store) {
      return true;
    }
    return false;
  };

  // Helper: Cek apakah pesanan memenuhi kriteria "Kirim ke Gudang" — KHUSUS AKUN STORE (bukan Admin)
  // Berlaku untuk:
  // 1. Cross-store fulfillment (incoming request ke store ini)
  // 2. Produk yang difulfill dari store yang sedang login (myStoreItems)
  // 3. Pesanan Alteration/Repair yang fisiknya berada di store dan perlu dikirim ke gudang/penjahit pusat
  const isOrderEligibleKirimKeGudang = (order: ManualShipmentOrder): boolean => {
    if (!isStoreUser) return false;
    if (!order || order.status === 'batal' || isOrderSelesai(order) || areAllStoreItemsReceived(order)) return false;

    // 1. Incoming cross-store fulfillment
    if (isOrderIncomingFulfillment(order)) return true;

    // 2. Jika ada item yang difulfill dari store user yang sedang login
    const storeItems = (order.items || []).filter(it => {
      const ful = (it.fulfillment || '').toLowerCase().trim();
      return ful && !ful.includes('marketplace') && !ful.includes('gudang') && !ful.includes('warehouse');
    });

    if (userAssignedStore) {
      const hasMyStoreItem = storeItems.some(it => isSameStore(it.fulfillment, userAssignedStore));
      if (hasMyStoreItem) return true;

      // 3. Alter/Repair yang diajukan oleh store user atau barang fisiknya dari store
      const isMyStoreOrder = isSameStore(order.nama_pengirim, userAssignedStore) || isSameStore(order.alteration_repair_data?.nama_asal, userAssignedStore);
      const isArOrder = order.order_type === 'alteration_repair' || (order.no_pesanan || '').toUpperCase().startsWith('AR-') || hasRealAlterItems(order);
      const isFisikStore = order.alteration_repair_data?.sumber_barang !== 'warehouse';
      if (isMyStoreOrder && isArOrder && isFisikStore) return true;
    }

    return false;
  };

  // Helper (Admin): Cek apakah pesanan memiliki item fulfillment Store / AR fisik Store yang BELUM diterima di Gudang
  const hasPendingStoreFulfillment = (order: ManualShipmentOrder): boolean => {
    if (!order || order.status === 'batal' || isOrderSelesai(order) || isOrderMenungguPickup(order)) return false;
    const activeStoreItems = (order.items || []).filter(
      (it) =>
        isStoreFulfilledItem(order, it) &&
        it.item_status !== 'sold_out' &&
        it.item_status !== 'cancelled'
    );
    if (activeStoreItems.length > 0) {
      return activeStoreItems.some((it) => !isStoreItemReceived(order, it));
    }
    const isArFromStore =
      (order.order_type === 'alteration_repair' ||
        (order.no_pesanan || '').toUpperCase().startsWith('AR-') ||
        hasRealAlterItems(order)) &&
      order.alteration_repair_data?.sumber_barang !== 'warehouse';
    if (isArFromStore) {
      const ar = order.alteration_repair_data;
      const flowStr = (ar?.status_flow || '').toLowerCase();
      const receivedAr =
        Boolean(ar?.tgl_terima_warehouse) ||
        ['diterima_warehouse', 'dalam_pengerjaan', 'selesai_qc', 'siap_dikirim', 'dikirim_kembali', 'selesai'].includes(flowStr);
      return !receivedAr;
    }
    return false;
  };

  // Handler (Admin): Tandai SELURUH item fulfillment Store pada pesanan ini sudah diterima fisik di Gudang
  const handleReceiveAllStoreItems = async (order: ManualShipmentOrder) => {
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang dapat menandai penerimaan barang dari Store.', 'error');
      return;
    }
    const pendingItems = (order.items || []).filter(
      (it) =>
        isStoreFulfilledItem(order, it) &&
        it.item_status !== 'sold_out' &&
        it.item_status !== 'cancelled' &&
        !isStoreItemReceived(order, it)
    );
    const isArFromStorePending =
      pendingItems.length === 0 && hasPendingStoreFulfillment(order);

    if (pendingItems.length === 0 && !isArFromStorePending) {
      onShowToast('Seluruh item fulfillment Store pada pesanan ini sudah ditandai diterima di Gudang.', 'info');
      return;
    }

    const actor = session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang';
    const nowIso = new Date().toISOString();

    const updatedItems = (order.items || []).map((it) => {
      if (
        isStoreFulfilledItem(order, it) &&
        it.item_status !== 'sold_out' &&
        it.item_status !== 'cancelled' &&
        !isStoreItemReceived(order, it)
      ) {
        return {
          ...it,
          received_at_warehouse: true,
          received_at: nowIso,
          received_by: actor,
        };
      }
      return it;
    });

    const updatedArData: any = order.alteration_repair_data
      ? { ...order.alteration_repair_data }
      : isArFromStorePending
      ? {}
      : undefined;

    if (updatedArData) {
      updatedArData.tgl_terima_warehouse = updatedArData.tgl_terima_warehouse || nowIso.slice(0, 10);
      updatedArData.pic_terima_warehouse = updatedArData.pic_terima_warehouse || actor;
      if (
        !updatedArData.status_flow ||
        updatedArData.status_flow === 'diajukan' ||
        updatedArData.status_flow === 'dikirim_store'
      ) {
        updatedArData.status_flow = 'diterima_warehouse';
      }
    }

    const skuSummary =
      pendingItems.length > 0
        ? pendingItems.map((it) => `${it.sku} (${it.fulfillment})`).join(', ')
        : 'Item Alter/Repair Store';

    const newLog = {
      id: `log-recv-all-${Date.now()}`,
      timestamp: nowIso,
      actor,
      action: 'edited' as const,
      note: `Seluruh barang fulfillment Store (${skuSummary}) ditandai SUDAH TERIMA fisik di Gudang Pusat.`,
    };

    const existingLogs = Array.isArray(order.history_logs) ? order.history_logs : [];
    const updatedOrder: ManualShipmentOrder = {
      ...order,
      items: updatedItems,
      ...(updatedArData ? { alteration_repair_data: updatedArData } : {}),
      history_logs: [newLog, ...existingLogs],
    };

    const orderKey = order.no_pesanan || (order as any).id;
    setOrders((prev) =>
      prev.map((o) => (o.no_pesanan === orderKey || (o as any).id === orderKey ? updatedOrder : o))
    );
    if (selectedOrderDetails && (selectedOrderDetails.no_pesanan === orderKey || (selectedOrderDetails as any).id === orderKey)) {
      setSelectedOrderDetails(updatedOrder);
    }

    const res = await editManualShipment(updatedOrder);
    if (res.success) {
      onShowToast(
        `✅ Barang dari Store untuk #${order.no_pesanan} ditandai Sudah Terima di Gudang!`,
        'success'
      );
      if (pendingItems.length > 0) {
        for (const it of pendingItems) {
          void notifyWarehouseReceivedStoreItemToChat(updatedOrder, it, true, actor);
        }
      } else if (updatedItems[0]) {
        void notifyWarehouseReceivedStoreItemToChat(updatedOrder, updatedItems[0], true, actor);
      }
    } else {
      onShowToast(`Gagal menyimpan status terima: ${res.message}`, 'error');
      loadOrders();
    }
  };

  // Handler (Admin): Kirim chat reminder ke Store penyedia barang lengkap dengan tombol "Konfirmasi Sudah Kirim"
  const handleSendStoreReminder = async (order: ManualShipmentOrder) => {
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin Gudang yang dapat mengirim reminder ke Store.', 'error');
      return;
    }
    const orderKey = order.no_pesanan || (order as any).id || '';
    if (!orderKey || sendingReminderOrderKey === orderKey) return;

    setSendingReminderOrderKey(orderKey);
    try {
      const actor = session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang';
      const res = await notifyStoreWarehouseReminderToChat(order, {
        actorName: actor,
        productCatalog,
      });
      if (res.success) {
        onShowToast(
          `🔔 Chat reminder terkirim ke ${res.sentStores.join(', ')} (lengkap dengan tombol Konfirmasi Sudah Kirim di Live Chat).`,
          'success'
        );
      } else {
        onShowToast(res.error || 'Gagal mengirim reminder ke Live Chat Store.', 'warning');
      }
    } catch (err: any) {
      onShowToast(`Gagal mengirim reminder: ${err?.message || 'Error tidak diketahui'}`, 'error');
    } finally {
      setSendingReminderOrderKey((prev) => (prev === orderKey ? null : prev));
    }
  };

  const directionScopedOrders = useMemo(() => {
    if (filterStoreDirection === 'outgoing') {
      return scopedOrders.filter(o => isOrderOutgoingStore(o));
    }
    if (filterStoreDirection === 'incoming') {
      return scopedOrders.filter(o => isOrderIncomingFulfillment(o));
    }
    return scopedOrders;
  }, [scopedOrders, filterStoreDirection, userAssignedStore]);

  // Hitung jumlah pesanan per tahap untuk badges pada Tab Rekap (konsisten dengan directionScopedOrders)
  const { countBaru, countDiproses, countMenungguPickup, countSelesai, countBatal } = useMemo(() => {
    let baru = 0;
    let diproses = 0;
    let menungguPickup = 0;
    let selesai = 0;
    let batal = 0;

    directionScopedOrders.forEach(o => {
      if (o.status === 'batal') {
        batal++;
        return;
      }
      if (isOrderSelesai(o)) selesai++;
      else if (isOrderMenungguPickup(o)) menungguPickup++;
      else if (isOrderSedangDiproses(o)) diproses++;
      else if (isOrderPesananBaru(o)) baru++;
    });

    return {
      countBaru: baru,
      countDiproses: diproses,
      countMenungguPickup: menungguPickup,
      countSelesai: selesai,
      countBatal: batal,
    };
  }, [directionScopedOrders, manualPackingMap]);

  // Switch filter arah toko sekaligus set stageTab ke 'semua' agar semua pesanan arah tersebut langsung tampil
  const handleSelectStoreDirection = (dir: 'all' | 'outgoing' | 'incoming') => {
    setFilterStoreDirection(dir);
    setStageTab('semua');
  };

  // Hitung jumlah pesanan toko sendiri vs permintaan dari toko lain
  const { countOutgoing, countIncoming } = useMemo(() => {
    let outCount = 0;
    let inCount = 0;
    scopedOrders.forEach(o => {
      if (isOrderIncomingFulfillment(o)) inCount++;
      else outCount++;
    });
    return { countOutgoing: outCount, countIncoming: inCount };
  }, [scopedOrders, userAssignedStore]);

  const handleOpenJadwalModal = (order: ManualShipmentOrder) => {
    setJadwalModalOrder(order);
    setInputJadwalDate(order.tgl_jadwal_kirim_store || new Date().toISOString().split('T')[0]);
    setInputJadwalCatatan(order.catatan_jadwal_store || '');
  };

  const handleSaveJadwalKirimStore = async () => {
    if (!jadwalModalOrder) return;
    if (!inputJadwalDate) {
      onShowToast('Silakan pilih tanggal jadwal kirim ke store', 'warning');
      return;
    }

    setIsSavingJadwal(true);
    try {
      const orderId = jadwalModalOrder.no_pesanan || (jadwalModalOrder as any).id;
      const actorName = session?.name || getUserPersonName(session?.username) || session?.role || 'Admin';
      const res = await updateJadwalKirimStore(orderId, inputJadwalDate, inputJadwalCatatan, actorName);

      if (res.success) {
        const nowIso = new Date().toISOString();
        const autoReceiveItems = (itemsList?: ManualShipmentItem[]) =>
          (itemsList || []).map((it) => {
            if (isStoreFulfilledItem(jadwalModalOrder, it) && it.item_status !== 'sold_out' && it.item_status !== 'cancelled' && !it.received_at_warehouse) {
              return {
                ...it,
                received_at_warehouse: true,
                received_at: nowIso,
                received_by: 'Otomatis (Pesanan Terkirim)',
              };
            }
            return it;
          });

        onShowToast('Tanggal jadwal kirim ke store berhasil disimpan & status pesanan ditandai Selesai!', 'success');
        void notifyStoreScheduleToChat(jadwalModalOrder, inputJadwalDate, inputJadwalCatatan, actorName);
        setOrders(prev => prev.map(o => {
          if (o.no_pesanan === jadwalModalOrder.no_pesanan || (o as any).id === orderId) {
            return {
              ...o,
              tgl_jadwal_kirim_store: inputJadwalDate,
              catatan_jadwal_store: inputJadwalCatatan,
              status: 'dikirim',
              items: autoReceiveItems(o.items),
            };
          }
          return o;
        }));
        if (selectedOrderDetails && (selectedOrderDetails.no_pesanan === jadwalModalOrder.no_pesanan || (selectedOrderDetails as any).id === orderId)) {
          setSelectedOrderDetails(prev => prev ? {
            ...prev,
            tgl_jadwal_kirim_store: inputJadwalDate,
            catatan_jadwal_store: inputJadwalCatatan,
            status: 'dikirim',
            items: autoReceiveItems(prev.items),
          } : null);
        }
        setJadwalModalOrder(null);
      } else {
        onShowToast(`Gagal menyimpan jadwal: ${res.message}`, 'error');
      }
    } catch (err: any) {
      onShowToast(`Error: ${err?.message || 'Gagal menyimpan jadwal'}`, 'error');
    } finally {
      setIsSavingJadwal(false);
    }
  };

  /**
   * Helper Component: Render Badges Penanda
   * Badge 1: Reminder SJ DealPOS (Marketplace / Ambil dari Gudang ke Store)
   * Badge 2: Penanda Perlu Alter / Repair
   * Jika keduanya terpenuhi, kedua badge akan dirender berdampingan!
   */
  /**
   * Helper Component: Render Badges Penanda (1 Row Baris, Ringkas, Rapi)
   */
  const renderOrderBadges = (order: ManualShipmentOrder, isCompactTable = false) => {
    const mktOrGudangItems = (order.items || []).filter(isMarketplaceFulfillmentItem);
    const hasMarketplaceOrWarehouse = mktOrGudangItems.length > 0;

    const findItemSj = (it: any) => {
      return getValidItemSjDealpos(order, it);
    };

    const missingSj = mktOrGudangItems.some(it => !findItemSj(it));
    const existingSj = mktOrGudangItems.map(findItemSj).find(Boolean) || '';

    const hasAlterFeature = hasRealAlterItems(order);
    const isSentToWh = isOrderSentToWarehouse(order);
    const showPrintBadges = order.status !== 'batal';

    if (!hasMarketplaceOrWarehouse && !hasAlterFeature && !isSentToWh && !showPrintBadges) return null;

    return (
      <div className="flex flex-wrap items-center gap-1 mt-0.5">
        {/* BADGE 0: Indikator Cetak Label Paket */}
        {showPrintBadges && (
          order.is_label_printed ? (
            <span
              className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 shadow-2xs whitespace-nowrap"
              title={`Label Paket A6 sudah dicetak${order.tgl_cetak_label ? ` pada ${new Date(order.tgl_cetak_label).toLocaleString('id-ID')}` : ''}`}
            >
              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
              <span>Label OK</span>
            </span>
          ) : !isStoreUser ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePrintLabel(order);
              }}
              className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/60 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              title="Label Paket A6 belum dicetak. Klik untuk langsung cetak Label Paket"
            >
              <Printer className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Belum Label</span>
            </button>
          ) : (
            <span
              className="inline-flex items-center gap-0.5 text-[8.5px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700 whitespace-nowrap"
              title="Menunggu Admin Gudang mencetak Label Paket"
            >
              <Clock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
              <span>Belum Label</span>
            </span>
          )
        )}

        {/* BADGE 1: Indikator Cetak Picking List */}
        {showPrintBadges && (
          order.is_picking_printed ? (
            <span
              className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 shadow-2xs whitespace-nowrap"
              title={`Picking List sudah dicetak${order.tgl_cetak_picking ? ` pada ${new Date(order.tgl_cetak_picking).toLocaleString('id-ID')}` : ''}`}
            >
              <CheckCircle2 className="w-2.5 h-2.5 text-indigo-600 shrink-0" />
              <span>Picking OK</span>
            </span>
          ) : !isStoreUser ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePrintPickingList(order);
              }}
              className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-300 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              title="Picking List belum dicetak. Klik untuk langsung cetak Picking List"
            >
              <FileText className="w-2.5 h-2.5 text-slate-500 shrink-0" />
              <span>Belum Picking</span>
            </button>
          ) : null
        )}

        {/* BADGE 2: Reminder SJ DealPOS (Marketplace/Gudang to Store) */}
        {hasMarketplaceOrWarehouse && (
          missingSj ? (
            userIsAdmin ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSjModalData({
                    order,
                    noSj: '',
                    applyToAllMarketplace: true,
                  });
                }}
                className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/60 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                title="Perlu Buat Dokumen SJ DealPOS (Marketplace / Gudang to Store). Klik untuk input No. SJ"
              >
                <AlertTriangle className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0 animate-bounce" />
                <span>Butuh SJ</span>
              </button>
            ) : (
              <span
                className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 shadow-2xs whitespace-nowrap"
                title="Menunggu Admin WH menginput No. SJ Delivery DealPOS"
              >
                <Clock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Menunggu SJ</span>
              </span>
            )
          ) : !isCompactTable ? (
            <span 
              className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 shadow-2xs whitespace-nowrap"
              title={`Dokumen SJ DealPOS: ${existingSj || 'Lengkap'}`}
            >
              <FileCheck className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
              <span>SJ: {existingSj || 'Lengkap'}</span>
            </span>
          ) : null
        )}

        {/* BADGE 3: Penanda Perlu Alter / Repair */}
        {hasAlterFeature && (
          <span 
            className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700 shadow-2xs whitespace-nowrap"
            title="Pesanan ini menyertakan fitur alter / perbaikan pakaian"
          >
            <Scissors className="w-2.5 h-2.5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>Alter</span>
          </span>
        )}

        {/* BADGE 4: Penanda Sudah Atur Kirim ke Warehouse */}
        {isSentToWh && (
          <span 
            className="inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/80 text-blue-800 dark:text-blue-200 border border-blue-300 dark:border-blue-700 shadow-2xs whitespace-nowrap"
            title={`Barang telah diatur dikirim dari Store ke Warehouse via ${order.alteration_repair_data?.kurir_kirim_store || 'Kurir'}${order.alteration_repair_data?.tgl_kirim_store ? ` (Tgl: ${order.alteration_repair_data.tgl_kirim_store})` : ''}`}
          >
            <Truck className="w-2.5 h-2.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Kirim WH</span>
          </span>
        )}
      </div>
    );
  };

  // Daftar unik tanggal proses (daily_seq_date) & batch_id untuk dropdown filter Marketplace-style
  const uniqueSeqDates = useMemo(() => {
    const s = new Set<string>();
    scopedOrders.forEach((o) => {
      if (o.daily_seq_date) s.add(o.daily_seq_date);
    });
    return Array.from(s).sort().reverse();
  }, [scopedOrders]);

  const uniqueBatches = useMemo(() => {
    const s = new Set<string>();
    scopedOrders.forEach((o) => {
      if (!o.batch_id) return;
      if (filterSeqDate !== 'ALL' && o.daily_seq_date !== filterSeqDate) return;
      s.add(o.batch_id);
    });
    return Array.from(s).sort().reverse();
  }, [scopedOrders, filterSeqDate]);

  const filteredOrders = useMemo(() => {
    let result = scopedOrders;

    // Tahap Utama Rekap Pesanan: 'baru' | 'diproses' | 'menunggu_pickup' | 'selesai' | 'batal' | 'semua'
    if (stageTab === 'baru') {
      result = result.filter(o => isOrderPesananBaru(o));
    } else if (stageTab === 'diproses') {
      result = result.filter(o => isOrderSedangDiproses(o));
    } else if (stageTab === 'menunggu_pickup') {
      result = result.filter(o => isOrderMenungguPickup(o));
    } else if (stageTab === 'selesai') {
      result = result.filter(o => isOrderSelesai(o));
    } else if (stageTab === 'batal') {
      result = result.filter(o => o.status === 'batal');
    }

    // Filter Arah Pesanan Toko (Semua vs Dibuat Toko Ini vs Permintaan Toko Lain)
    if (filterStoreDirection === 'outgoing') {
      result = result.filter(o => isOrderOutgoingStore(o));
    } else if (filterStoreDirection === 'incoming') {
      result = result.filter(o => isOrderIncomingFulfillment(o));
    }

    // Filter Kelompok Opsi Pengiriman (INSTAN, SAMEDAY, JNE, STORE, LAINNYA)
    if (filterCourierGroup !== 'ALL') {
      result = result.filter(o => (o.courier_group || classifyManualCourierGroup(o)) === filterCourierGroup);
    }

    // Filter Resi (HAS_RESI / NO_RESI)
    if (filterResi === 'HAS_RESI') {
      result = result.filter(o => Boolean((o.no_resi || '').trim()));
    } else if (filterResi === 'NO_RESI') {
      result = result.filter(o => o.status !== 'batal' && !((o.no_resi || '').trim()));
    }

    // Filter Tanggal Urut Proses (daily_seq_date)
    if (filterSeqDate !== 'ALL') {
      result = result.filter(o => o.daily_seq_date === filterSeqDate);
    }

    // Filter Batch ID (batch_id)
    if (filterBatchId !== 'ALL') {
      result = result.filter(o => o.batch_id === filterBatchId);
    }

    // Filter Jenis Pesanan (Manual Shipment vs Alteration & Repair vs Manual With Alter)
    if (filterOrderType !== 'all') {
      result = result.filter(o => {
        const isAr = isStandaloneArOrder(o);
        const hasAlterItem = (o.items || []).some(isRealAlterItem) || hasValidArData(o.alteration_repair_data);
        if (filterOrderType === 'alteration_repair') return isAr;
        if (filterOrderType === 'manual_with_alter') return !isAr && hasAlterItem;
        if (filterOrderType === 'manual_shipment') return !isAr && !hasAlterItem;
        return true;
      });
    }

    // Filter Status Alteration Dropdown
    if (filterAlterStatus !== 'all') {
      result = result.filter(o => {
        const isAr = isStandaloneArOrder(o);
        const hasAlterItem = (o.items || []).some(isRealAlterItem) || hasValidArData(o.alteration_repair_data);
        if (filterAlterStatus === 'manual_with_alter') return !isAr && hasAlterItem;
        if (filterAlterStatus === 'all_alter') return isAr || hasAlterItem;
        if (filterAlterStatus === 'no_alter') return !isAr && !hasAlterItem;
        return true;
      });
    }
    
    // Status filter (diselaraskan dengan status efektif tahapan pesanan)
    if (filterStatus !== 'all') {
      const targetStatus = filterStatus.toLowerCase().trim();
      result = result.filter(o => {
        if (targetStatus === 'batal') {
          return o.status === 'batal';
        }
        if (targetStatus === 'dikirim') {
          return isOrderSelesai(o);
        }
        if (targetStatus === 'menunggu_pickup') {
          return isOrderMenungguPickup(o);
        }
        if (targetStatus === 'diproses') {
          return isOrderSedangDiproses(o);
        }
        if (targetStatus === 'pending' || targetStatus === 'diterima') {
          return isOrderPesananBaru(o);
        }
        const s = (o.status || '').toLowerCase().trim();
        return s === targetStatus;
      });
    }

    // Jasa Kirim filter
    if (filterJasaKirim !== 'all') {
      const targetJk = filterJasaKirim.toLowerCase().trim();
      result = result.filter(o => (o.jasa_kirim || '').toLowerCase().trim() === targetJk);
    }
    
    // Date filter
    if (filterStartDate) {
      const start = new Date(filterStartDate);
      start.setHours(0, 0, 0, 0);
      result = result.filter(o => {
        const rawDate = o.created_at || (o as any).tanggal;
        if (!rawDate) return false;
        const d = new Date(rawDate);
        return !isNaN(d.getTime()) && d >= start;
      });
    }
    if (filterEndDate) {
      const end = new Date(filterEndDate);
      end.setHours(23, 59, 59, 999);
      result = result.filter(o => {
        const rawDate = o.created_at || (o as any).tanggal;
        if (!rawDate) return false;
        const d = new Date(rawDate);
        return !isNaN(d.getTime()) && d <= end;
      });
    }

    // Filter DealPOS Surat Jalan (Khusus produk fulfilment Marketplace / Gudang aktif)
    if (filterDealposSj === 'need_sj') {
      result = result.filter(o =>
        o.status !== 'batal' &&
        (o.items || []).some(it =>
          isMarketplaceFulfillmentItem(it) && !getValidItemSjDealpos(o, it)
        )
      );
    } else if (filterDealposSj === 'has_sj') {
      result = result.filter(o =>
        (o.items || []).some(it =>
          isMarketplaceFulfillmentItem(it) && !!getValidItemSjDealpos(o, it)
        )
      );
    }

    // Filter Khusus Pesanan yang Mengalami Sold Out
    if (filterSoldStatus === 'has_sold') {
      result = result.filter(o => 
        (o.items || []).some(it => it.item_status === 'sold_out')
      );
    }

    // Filter Status Cetak Label Paket & Picking List
    if (filterPrintStatus === 'unprinted_label') {
      result = result.filter(o => o.status !== 'batal' && !o.is_label_printed);
    } else if (filterPrintStatus === 'printed_label') {
      result = result.filter(o => !!o.is_label_printed);
    } else if (filterPrintStatus === 'unprinted_picking') {
      result = result.filter(o => o.status !== 'batal' && !o.is_picking_printed);
    } else if (filterPrintStatus === 'printed_picking') {
      result = result.filter(o => !!o.is_picking_printed);
    } else if (filterPrintStatus === 'incomplete_print') {
      result = result.filter(o => o.status !== 'batal' && (!o.is_picking_printed || !o.is_label_printed));
    } else if (filterPrintStatus === 'complete_print') {
      result = result.filter(o => !!(o.is_picking_printed && o.is_label_printed));
    }

    // Search filter (multi-token partial search + #NoUrut exact match)
    if (deferredSearchTerm.trim()) {
      const q = deferredSearchTerm.toLowerCase().trim();
      const seqNumQuery = q.startsWith('#') ? Number(q.slice(1)) : NaN;
      result = result.filter(o =>
        (!isNaN(seqNumQuery) && seqNumQuery > 0 && Number(o.daily_seq_no) === seqNumQuery) ||
        partialSearchMatch(
          deferredSearchTerm,
          o.batch_id,
          o.picking_invoice,
          o.no_pesanan,
          o.no_transaksi_customer,
          o.jasa_kirim,
          o.nama_tujuan,
          o.nama_pengirim,
          o.no_resi,
          o.no_telp_tujuan,
          ...(o.no_transaksi_pengirim || []),
          ...(o.items || []).flatMap((i) => [i.nama_produk, i.sku, i.size, i.no_sj_dealpos])
        )
      );
    }

    // Custom Sorting (Terbaru, Terlama/FIFO, Per Toko, Customer, Ekspedisi, Qty, Prioritas Cetak, Target Alter)
    // Di tab 'baru' dengan sort default 'newest', urutkan sesuai prioritas kurir + FIFO seperti Marketplace agar estimasi #1, #2, #3 berurutan rapi!
    if (stageTab === 'baru' && sortBy === 'newest') {
      return sortManualOrdersForProcessing(result);
    }

    const getOrderTimestamp = (o: ManualShipmentOrder): number => {
      const raw = o.created_at || (o as any).tanggal || '';
      if (!raw) return 0;
      const t = new Date(raw).getTime();
      return isNaN(t) ? 0 : t;
    };

    const getOrderTotalQty = (o: ManualShipmentOrder): number => {
      return (o.items || []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
    };

    const getAlterTargetTime = (o: ManualShipmentOrder): number => {
      const raw = o.alteration_repair_data?.perkiraan_selesai || '';
      if (!raw) return Number.MAX_SAFE_INTEGER;
      const t = new Date(raw).getTime();
      return isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
    };

    const sorted = [...result];
    sorted.sort((a, b) => {
      const timeA = getOrderTimestamp(a);
      const timeB = getOrderTimestamp(b);

      switch (sortBy) {
        case 'oldest':
          return timeA - timeB;
        case 'store_asc': {
          const storeA = (a.nama_pengirim || '').trim().toLowerCase();
          const storeB = (b.nama_pengirim || '').trim().toLowerCase();
          const cmp = storeA.localeCompare(storeB, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'store_desc': {
          const storeA = (a.nama_pengirim || '').trim().toLowerCase();
          const storeB = (b.nama_pengirim || '').trim().toLowerCase();
          const cmp = storeB.localeCompare(storeA, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'customer_asc': {
          const custA = (a.nama_tujuan || '').trim().toLowerCase();
          const custB = (b.nama_tujuan || '').trim().toLowerCase();
          const cmp = custA.localeCompare(custB, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'customer_desc': {
          const custA = (a.nama_tujuan || '').trim().toLowerCase();
          const custB = (b.nama_tujuan || '').trim().toLowerCase();
          const cmp = custB.localeCompare(custA, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'courier_asc': {
          const jkA = (a.jasa_kirim || 'ZZZ').trim().toLowerCase();
          const jkB = (b.jasa_kirim || 'ZZZ').trim().toLowerCase();
          const cmp = jkA.localeCompare(jkB, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'qty_desc': {
          const diff = getOrderTotalQty(b) - getOrderTotalQty(a);
          return diff !== 0 ? diff : timeB - timeA;
        }
        case 'qty_asc': {
          const diff = getOrderTotalQty(a) - getOrderTotalQty(b);
          return diff !== 0 ? diff : timeB - timeA;
        }
        case 'unprinted_first': {
          const scoreA = (a.status === 'batal' ? 3 : 0) + (a.is_label_printed ? 1 : 0) + (a.is_picking_printed ? 1 : 0);
          const scoreB = (b.status === 'batal' ? 3 : 0) + (b.is_label_printed ? 1 : 0) + (b.is_picking_printed ? 1 : 0);
          return scoreA !== scoreB ? scoreA - scoreB : timeA - timeB;
        }
        case 'target_alter_asc': {
          const targetA = getAlterTargetTime(a);
          const targetB = getAlterTargetTime(b);
          return targetA !== targetB ? targetA - targetB : timeA - timeB;
        }
        case 'newest':
        default: {
          // Jika di tab Diproses / Menunggu Pickup/Drop dan tanggal urut sama, tampilkan berdasarkan #SeqNo jika ada
          if (
            (stageTab === 'diproses' || stageTab === 'menunggu_pickup') &&
            a.daily_seq_date &&
            a.daily_seq_date === b.daily_seq_date &&
            a.daily_seq_no &&
            b.daily_seq_no
          ) {
            return Number(a.daily_seq_no) - Number(b.daily_seq_no);
          }
          return timeB - timeA;
        }
      }
    });

    return sorted;
  }, [
    scopedOrders,
    manualPackingMap,
    stageTab,
    deferredSearchTerm,
    filterCourierGroup,
    filterResi,
    filterSeqDate,
    filterBatchId,
    filterJasaKirim,
    filterStatus,
    filterStartDate,
    filterEndDate,
    filterDealposSj,
    filterSoldStatus,
    filterPrintStatus,
    filterOrderType,
    filterAlterStatus,
    filterStoreDirection,
    sortBy,
  ]);

  // Estimasi Nomor Urut Harian (#1, #2, ...) untuk pesanan di tab Baru (seperti Marketplace)
  const seqEstimateMap = useMemo(() => {
    const map = new Map<string, number>();
    if (stageTab !== 'baru') return map;
    const todayDate = getManualDefaultSeqDate().recommendedDate;
    const startSeq = getNextManualDailySeqStart(orders, todayDate);
    const orderedBaru = sortManualOrdersForProcessing(filteredOrders);
    orderedBaru.forEach((o, idx) => {
      const k = getOrderKey(o);
      if (k) {
        map.set(k, o.daily_seq_no && o.daily_seq_no > 0 ? o.daily_seq_no : startSeq + idx);
      }
    });
    return map;
  }, [stageTab, filteredOrders, orders]);

  // Multi-choice Helper: Hitung pesanan terpilih dalam filter saat ini
  const selectedInFilteredCount = useMemo(() => {
    return filteredOrders.filter(o => {
      const k = getOrderKey(o);
      return k && selectedOrders.has(k);
    }).length;
  }, [filteredOrders, selectedOrders]);

  const isAllFilteredSelected = filteredOrders.length > 0 && selectedInFilteredCount === filteredOrders.length;
  const isSomeFilteredSelected = selectedInFilteredCount > 0 && !isAllFilteredSelected;

  const handleSelectAllFiltered = () => {
    if (filteredOrders.length === 0) return;
    const newSet = new Set(selectedOrders);
    filteredOrders.forEach((o) => {
      const k = getOrderKey(o);
      if (k) newSet.add(k);
    });
    setSelectedOrders(newSet);
    onShowToast(`${filteredOrders.length} pesanan berhasil dipilih`, 'info');
  };

  const handleUnselectAll = () => {
    setSelectedOrders(new Set());
    onShowToast('Semua pilihan pesanan dibatalkan', 'info');
  };

  const handleToggleSelectAllFiltered = () => {
    if (filteredOrders.length === 0) return;
    const newSet = new Set(selectedOrders);
    if (isAllFilteredSelected) {
      filteredOrders.forEach((o) => {
        const k = getOrderKey(o);
        if (k) newSet.delete(k);
      });
      onShowToast('Pilihan pesanan di halaman ini dibatalkan', 'info');
    } else {
      filteredOrders.forEach((o) => {
        const k = getOrderKey(o);
        if (k) newSet.add(k);
      });
      onShowToast(`${filteredOrders.length} pesanan berhasil dipilih`, 'info');
    }
    setSelectedOrders(newSet);
  };

  // Handler Buka Modal Proses Batch Marketplace-Style (+ 1x tarik lokasi rak live khusus target batch)
  const openProcessBatchWithFreshStock = (targets: ManualShipmentOrder[]) => {
    if (targets.length === 0) return;
    setProcessBatchOrders(targets);
    fetchManualLiveAvailability(targets, productCatalogRef.current, { forceRefresh: true })
      .then((freshMap) => {
        if (freshMap.size > 0) {
          setStockMap((prev) => {
            const next = new Map(prev);
            freshMap.forEach((val, key) => next.set(key, val));
            return next;
          });
        }
      })
      .catch(() => {});
  };

  const handleOpenProcessBatchModal = (singleOrder?: ManualShipmentOrder) => {
    if (!userIsAdmin || isStoreUser) {
      onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang dapat memproses batch pesanan.', 'error');
      return;
    }
    if (singleOrder) {
      openProcessBatchWithFreshStock([singleOrder]);
      return;
    }
    const selectedList = filteredOrders.filter((o) => {
      const k = getOrderKey(o);
      return k && selectedOrders.has(k);
    });
    const targetList = selectedList.length > 0 ? selectedList : filteredOrders.filter((o) => o.status !== 'batal');
    if (targetList.length === 0) {
      onShowToast('Tidak ada pesanan aktif untuk diproses batch.', 'warning');
      return;
    }
    openProcessBatchWithFreshStock(targetList);
  };

  // Format Cetak A4 #1: Lembar Ceklis Admin A4 (Urut #1..#N per Kurir, mencakup Item Gudang + Item Store + Alterasi)
  const handlePrintChecklistA4 = async (
    plannedOrders: ManualPlannedOrderWithSeq[],
    seqDate: string,
    stockMapOverride?: Map<string, ManualSkuAvailabilityInfo>
  ) => {
    if (!plannedOrders || plannedOrders.length === 0) {
      onShowToast('Tidak ada pesanan untuk dicetak di Lembar Ceklis Admin A4.', 'warning');
      return;
    }

    const effectiveStockMap = new Map<string, ManualSkuAvailabilityInfo>(stockMapOverride || stockMap);
    if (!stockMapOverride) {
      try {
        const freshMap = await fetchManualLiveAvailability(
          plannedOrders.map((p) => p.order),
          productCatalogRef.current,
          { forceRefresh: true }
        );
        if (freshMap.size > 0) {
          freshMap.forEach((val, key) => {
            effectiveStockMap.set(key, val);
            fetchedStockSkusRef.current.add(key);
          });
          setStockMap((prev) => {
            const next = new Map(prev);
            freshMap.forEach((val, key) => next.set(key, val));
            return next;
          });
        }
      } catch (err) {
        console.warn('[ManualShipmentTab] Gagal refresh lokasi live sebelum cetak Ceklis A4:', err);
      }
    }

    setPrintPayload({
      mode: 'CHECKLIST_A4',
      orders: plannedOrders.map((p) => p.order),
      plannedOrders,
      seqDate,
      qrMap: {},
      stockMapOverride: effectiveStockMap,
      timestamp: Date.now(),
    });
    onShowToast(`Menyiapkan cetak Lembar Ceklis Admin A4 (${plannedOrders.length} pesanan)...`, 'info');
  };

  // Format Cetak A4 #2 (Opsional): Surat Jalan (SJ) Picking List A4 ber-QR #OUT [invoice_picking]
  const handlePrintPickingSjA4 = async (
    blocks: ManualPlannedCourierBlock[],
    invoiceMap?: Map<string, string>,
    skipStockRefetch = false,
    stockMapOverride?: Map<string, ManualSkuAvailabilityInfo>,
    stockMapByBatchOverride?: Map<string, Map<string, ManualSkuAvailabilityInfo>>
  ) => {
    const validBlocks = (blocks || []).filter((b) => b.pickingItems.length > 0);
    if (validBlocks.length === 0) {
      onShowToast('Tidak ada item fulfillment Gudang/Marketplace untuk dicetak pada SJ Picking A4.', 'info');
      return;
    }

    const allOrdersInBlocks: ManualShipmentOrder[] = [];
    validBlocks.forEach((b) => {
      b.plannedOrders.forEach((p) => allOrdersInBlocks.push(p.order));
    });
    const effectiveStockMap = new Map<string, ManualSkuAvailabilityInfo>(stockMapOverride || stockMap);
    if (!skipStockRefetch && !stockMapOverride && allOrdersInBlocks.length > 0) {
      try {
        const freshMap = await fetchManualLiveAvailability(allOrdersInBlocks, productCatalogRef.current, {
          forceRefresh: true,
        });
        if (freshMap.size > 0) {
          freshMap.forEach((val, key) => {
            effectiveStockMap.set(key, val);
            fetchedStockSkusRef.current.add(key);
          });
          setStockMap((prev) => {
            const next = new Map(prev);
            freshMap.forEach((val, key) => next.set(key, val));
            return next;
          });
        }
      } catch (err) {
        console.warn('[ManualShipmentTab] Gagal refresh lokasi live sebelum cetak SJ Picking A4:', err);
      }
    }

    const qrMap: Record<string, string> = {};
    for (const block of validBlocks) {
      const invCode =
        invoiceMap?.get(block.courierGroup) ||
        invoiceMap?.get(block.batchNoSj) ||
        block.plannedInvoice ||
        block.batchNoSj;
      const qrText = `#OUT ${invCode}`;
      try {
        qrMap[block.courierGroup] = await QRCode.toDataURL(qrText, {
          width: 160,
          margin: 1,
          color: { dark: '#000000', light: '#ffffff' },
        });
      } catch (err) {
        console.warn('Gagal membuat QR SJ Picking:', err);
      }
    }

    setPrintPayload({
      mode: 'PICKING_SJ_A4',
      orders: allOrdersInBlocks,
      blocks: validBlocks,
      invoiceMap,
      qrMap,
      stockMapOverride: effectiveStockMap,
      stockMapByBatch: stockMapByBatchOverride,
      timestamp: Date.now(),
    });
    onShowToast(`Menyiapkan cetak SJ Picking A4 ber-QR #OUT (${validBlocks.length} blok kurir)...`, 'success');
  };

  // Handler Cetak Ulang Multi-Batch dari ManualReprintBatchModal
  const handleReprintFromModal = async (
    targetOrders: ManualShipmentOrder[],
    mode: ManualReprintDocType,
    locationMode: ReprintLocationMode = 'locked'
  ) => {
    if (!targetOrders || targetOrders.length === 0) {
      onShowToast('Pilih minimal 1 batch untuk dicetak ulang.', 'warning');
      return;
    }
    const seqDate =
      targetOrders.find((o) => o.daily_seq_date)?.daily_seq_date ||
      getManualDefaultSeqDate().recommendedDate;

    const sorted = sortManualOrdersForProcessing(targetOrders);
    sorted.sort((a, b) => (Number(a.daily_seq_no) || 9999) - (Number(b.daily_seq_no) || 9999));

    const plannedOrders: ManualPlannedOrderWithSeq[] = sorted.map((order, idx) => ({
      order,
      seqNo: order.daily_seq_no && order.daily_seq_no > 0 ? order.daily_seq_no : idx + 1,
      seqDate: order.daily_seq_date || seqDate,
      courierGroup: order.courier_group || classifyManualCourierGroup(order),
      batchId: order.batch_id || 'MS-REPRINT',
    }));

    if (mode === 'checklist') {
      await handlePrintChecklistA4(plannedOrders, seqDate);
      return;
    }

    // Mode picking_sj: bangun blok per batch_id lengkap dengan invoice_picking asli & lokasi terkunci `Dipesan`
    const plan = buildManualPlannedCourierBlocks(
      sorted,
      orders,
      seqDate,
      productCatalog
    );
    const resolvedBlocks = await Promise.all(
      plan.blocks.map(async (b) => {
        const existingBatchId =
          b.plannedOrders.find((p) => p.order.batch_id)?.order.batch_id || b.batchNoSj;
        let existingInvoice =
          b.plannedOrders.find((p) => p.order.picking_invoice)?.order.picking_invoice ||
          pickingProgress.batchMetaMap.get(existingBatchId.toUpperCase())?.invoicePicking ||
          '';

        if (!existingInvoice && b.pickingItems.length > 0) {
          try {
            const ensureRes = await ensureManualBatchPickingTaskOnce({
              batchNoSj: existingBatchId,
              tujuan: `Manual Shipment - ${b.label} (No #${b.seqStart}-#${b.seqEnd})`,
              orders: b.plannedOrders.map((p) => p.order),
              stockMap,
              productCatalog: productCatalogRef.current,
            });
            if (ensureRes.invoicePicking) {
              existingInvoice = ensureRes.invoicePicking;
            }
          } catch (err) {
            console.warn('[ReprintSJ] Gagal lookup invoice picking batch:', err);
          }
        }

        return {
          ...b,
          batchNoSj: existingBatchId,
          plannedInvoice: existingInvoice || existingBatchId,
        };
      })
    );

    const lockedMap = await fetchLockedPickingLocationsForSjs(
      resolvedBlocks.map((b) => b.batchNoSj)
    ).catch(() => new Map());

    const invMap = new Map<string, string>();
    const stockMapByBatch = new Map<string, Map<string, ManualSkuAvailabilityInfo>>();
    let freshRegenStock: Map<string, ManualSkuAvailabilityInfo> | null = null;

    if (locationMode === 'regenerate') {
      const regenOrders = resolvedBlocks
        .filter((b) => {
          const l = lockedMap.get(b.batchNoSj.toUpperCase());
          return !l || l.canRegenerate;
        })
        .flatMap((b) => b.plannedOrders.map((p) => p.order));
      if (regenOrders.length > 0) {
        try {
          freshRegenStock = await fetchManualLiveAvailability(regenOrders, productCatalogRef.current, {
            forceRefresh: true,
          });
        } catch (err) {
          console.warn('[ManualReprint] Gagal refresh stok live saat regenerate:', err);
        }
      }
    }

    const baseAvail = freshRegenStock && freshRegenStock.size > 0 ? freshRegenStock : stockMap;
    for (const b of resolvedBlocks) {
      const locked = lockedMap.get(b.batchNoSj.toUpperCase());
      if (locked?.invoicePicking) {
        b.plannedInvoice = locked.invoicePicking;
        invMap.set(b.batchNoSj, locked.invoicePicking);
      }

      if (locationMode === 'regenerate' && (!locked || locked.canRegenerate) && b.pickingItems.length > 0) {
        try {
          const payload = sortManualPickingItemsByLocation(
            b.pickingItems.map((it) => ({
              sku: it.sku,
              nama_produk: it.nama_produk,
              size: it.size || '-',
              lokasi: baseAvail.get(it.sku)?.primaryLokasi || '-',
              qty_req: it.qty_req,
            })),
            (it) => it.lokasi
          );
          const regenRes = await createPickingSuratJalanSupabase(
            b.batchNoSj,
            `Manual Shipment - ${b.label} (No #${b.seqStart}-#${b.seqEnd})`,
            payload
          );
          if (regenRes.invoice_picking) {
            b.plannedInvoice = regenRes.invoice_picking;
            invMap.set(b.batchNoSj, regenRes.invoice_picking);
          }
          if (Array.isArray(regenRes.createdItems) && regenRes.createdItems.length > 0) {
            stockMapByBatch.set(
              b.batchNoSj,
              buildLockedAvailabilityMapFromPickingRows(regenRes.createdItems, baseAvail) as Map<
                string,
                ManualSkuAvailabilityInfo
              >
            );
            continue;
          }
        } catch (err) {
          console.warn('[ManualReprint] Gagal regenerate lokasi PENDING:', err);
        }
      }

      if (locked && locked.rows.length > 0) {
        stockMapByBatch.set(
          b.batchNoSj,
          buildLockedAvailabilityMapFromPickingRows(locked.rows, stockMap) as Map<
            string,
            ManualSkuAvailabilityInfo
          >
        );
      }
    }

    await handlePrintPickingSjA4(resolvedBlocks, invMap, true, stockMap, stockMapByBatch);
  };

  const handlePrintBatchSjStruk = (targetOrder?: ManualShipmentOrder) => {
    if (targetOrder) {
      setSjAlterModalOrders([targetOrder]);
      return;
    }
    const selectedList = scopedOrders.filter(o => {
      const k = getOrderKey(o);
      return k && selectedOrders.has(k);
    });
    if (selectedList.length === 0) {
      onShowToast('Pilih setidaknya satu pesanan untuk dicetak Surat Jalan Struk', 'info');
      return;
    }
    setSjAlterModalOrders(selectedList);
    onShowToast(`Membuka Surat Jalan Struk Rangkap 2 untuk ${selectedList.length} pesanan`, 'success');
  };

  // Hitung jumlah order aktif yang memiliki produk Marketplace / Gudang yang belum punya No SJ DealPOS
  const pendingSjCount = useMemo(() => {
    return scopedOrders.filter(o =>
      o.status !== 'batal' &&
      (o.items || []).some(it =>
        isMarketplaceFulfillmentItem(it) && !getValidItemSjDealpos(o, it)
      )
    ).length;
  }, [scopedOrders]);

  const handleExportCSV = () => {
    if (filteredOrders.length === 0) {
      onShowToast('Tidak ada data untuk diexport', 'warning');
      return;
    }
    
    // Standar format database seperti yang diterapkan di sheet:
    // Setiap baris merepresentasikan 1 item produk dengan kolom terpisah:
    // SKU | Nama produk | size | qty
    const headers = [
      'Order ID',
      'No Urut Harian',
      'Tgl Proses',
      'Batch ID',
      'Tanggal Order',
      'Pengirim',
      'PIC Store',
      'No Telp Pengirim',
      'No Transaksi DealPOS',
      'Nama Tujuan',
      'No Telp Tujuan',
      'Alamat Tujuan',
      'Jasa Kirim',
      'No Resi',
      'Status',
      'Notes Paket',
      'Submitted By',
      'SKU',
      'Nama Produk',
      'Size',
      'Qty',
      'Fulfillment',
      'No SJ DealPOS',
    ];

    const escapeCsv = (val: any): string => {
      if (val === null || val === undefined) return '""';
      const str = String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const rows: string[] = [];

    filteredOrders.forEach((o) => {
      const orderDate = o.created_at ? new Date(o.created_at).toLocaleDateString('id-ID', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }) : '';

      const dealposStr = Array.isArray(o.no_transaksi_pengirim)
        ? o.no_transaksi_pengirim.join('; ')
        : (o.no_transaksi_pengirim || '');

      const baseOrderCols = [
        o.no_pesanan || '',
        o.daily_seq_no ? `#${o.daily_seq_no}` : '',
        o.daily_seq_date || '',
        o.batch_id || '',
        orderDate,
        o.nama_pengirim || '',
        o.pic_store || '',
        o.no_telp_store || '',
        dealposStr,
        o.nama_tujuan || '',
        o.no_telp_tujuan || '',
        o.alamat_tujuan || '',
        o.jasa_kirim || '',
        o.no_resi || '',
        o.status || '',
        o.notes_paket || '',
        o.submitted_by || '',
      ];

      if (o.items && o.items.length > 0) {
        o.items.forEach((it) => {
          const lookup = lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size);
          const cleanName = (lookup && lookup.found) ? lookup.nama_produk : (it.nama_produk || '');
          const size = (lookup && lookup.found)
            ? (lookup.size ? lookup.size : '')
            : (!isCorruptedColorCodeSize(it.sku, it.size) && it.size && it.size !== '-' && it.size.toLowerCase() !== 'default' ? it.size : '');

          const rowCols = [
            ...baseOrderCols,
            it.sku || '',
            cleanName,
            size,
            it.qty || 1,
            it.fulfillment || '',
            it.no_sj_dealpos || '',
          ];

          rows.push(rowCols.map(escapeCsv).join(','));
        });
      } else {
        const rowCols = [
          ...baseOrderCols,
          '',
          '',
          '',
          '',
          '',
          '',
        ];
        rows.push(rowCols.map(escapeCsv).join(','));
      }
    });

    // Tambahkan UTF-8 BOM (\uFEFF) agar terbaca sempurna di Microsoft Excel dan Google Databases
    const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    const dateStr = new Date().toISOString().split('T')[0];
    link.setAttribute('download', `manual_shipment_database_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast(`Berhasil mengekspor ${rows.length} baris data ke format database`, 'success');
  };

  const renderRekap = () => {
    const stageScopedOrders = directionScopedOrders.filter(o => {
      if (stageTab === 'baru') return isOrderPesananBaru(o);
      if (stageTab === 'diproses') return isOrderSedangDiproses(o);
      if (stageTab === 'menunggu_pickup') return isOrderMenungguPickup(o);
      if (stageTab === 'selesai') return isOrderSelesai(o);
      if (stageTab === 'batal') return o.status === 'batal';
      return true;
    });
    const totalArCount = stageScopedOrders.filter(o => isStandaloneArOrder(o)).length;
    const totalManualWithAlterCount = stageScopedOrders.filter(o => {
      const isAr = isStandaloneArOrder(o);
      const hasAlter = (o.items || []).some(isRealAlterItem) || hasValidArData(o.alteration_repair_data);
      return !isAr && hasAlter;
    }).length;
    const totalManualPureCount = stageScopedOrders.filter(o => {
      const isAr = isStandaloneArOrder(o);
      const hasAlter = (o.items || []).some(isRealAlterItem) || hasValidArData(o.alteration_repair_data);
      return !isAr && !hasAlter;
    }).length;
    const unassignedResiCount = scopedOrders.filter(o => o.status !== 'batal' && orderNeedsResi(o) && !(o.no_resi || '').trim()).length;
    const unprintedLabelCount = stageScopedOrders.filter(o => o.status !== 'batal' && !o.is_label_printed).length;
    const unprintedPickingCount = stageScopedOrders.filter(o => o.status !== 'batal' && !o.is_picking_printed).length;
    const printedLabelCount = stageScopedOrders.filter(o => o.status !== 'batal' && !!o.is_label_printed).length;

    const selectedAlterOrders = scopedOrders.filter(o => {
      const k = getOrderKey(o);
      if (!selectedOrders.has(k)) return false;
      const isAr = isStandaloneArOrder(o);
      return isAr || (o.items || []).some(isRealAlterItem) || hasValidArData(o.alteration_repair_data);
    });

    const unprintedPickingFilteredCount =
      filterPrintStatus === "unprinted_picking"
        ? filteredOrders.length
        : filteredOrders.filter((o) => !o.is_picking_printed).length || filteredOrders.length;

    const nextSeqEstimate = getNextManualDailySeqStart(orders, getManualDefaultSeqDate().recommendedDate);

    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-clip flex flex-col min-h-[320px] transition-colors">
        <RekapToolbar
          viewMode={viewMode}
          onSetViewMode={handleSetViewMode}
          filteredOrdersCount={filteredOrders.length}
          directionScopedOrdersCount={directionScopedOrders.length}
          scopedOrdersCount={scopedOrders.length}
          loading={loading}
          userIsAdmin={userIsAdmin}
          isStoreUser={isStoreUser}
          userAssignedStore={userAssignedStore}
          countBaru={countBaru}
          countDiproses={countDiproses}
          countMenungguPickup={countMenungguPickup}
          countSelesai={countSelesai}
          countBatal={countBatal}
          countOutgoing={countOutgoing}
          countIncoming={countIncoming}
          totalManualPureCount={totalManualPureCount}
          totalManualWithAlterCount={totalManualWithAlterCount}
          totalArCount={totalArCount}
          unassignedResiCount={unassignedResiCount}
          unprintedLabelCount={unprintedLabelCount}
          unprintedPickingCount={unprintedPickingCount}
          printedLabelCount={printedLabelCount}
          pendingSjCount={pendingSjCount}
          unprintedPickingFilteredCount={unprintedPickingFilteredCount}
          stageTab={stageTab}
          onSetStageTab={setStageTab}
          filterStoreDirection={filterStoreDirection}
          onSelectStoreDirection={handleSelectStoreDirection}
          filterOrderType={filterOrderType}
          onSetFilterOrderType={setFilterOrderType}
          filterPrintStatus={filterPrintStatus}
          onSetFilterPrintStatus={setFilterPrintStatus}
          filterCourierGroup={filterCourierGroup}
          onSetFilterCourierGroup={setFilterCourierGroup}
          filterResi={filterResi}
          onSetFilterResi={setFilterResi}
          filterSeqDate={filterSeqDate}
          onSetFilterSeqDate={(val) => {
            setFilterSeqDate(val);
            setFilterBatchId("ALL");
          }}
          filterBatchId={filterBatchId}
          onSetFilterBatchId={setFilterBatchId}
          uniqueSeqDates={uniqueSeqDates}
          uniqueBatches={uniqueBatches}
          nextSeqEstimate={nextSeqEstimate}
          searchTerm={searchTerm}
          onSetSearchTerm={setSearchTerm}
          sortBy={sortBy}
          onSetSortBy={setSortBy}
          isFilterExpanded={isFilterExpanded}
          onToggleFilterExpanded={() => setIsFilterExpanded(!isFilterExpanded)}
          filterStore={filterStore}
          onSetFilterStore={setFilterStore}
          filterJasaKirim={filterJasaKirim}
          onSetFilterJasaKirim={setFilterJasaKirim}
          filterStatus={filterStatus}
          onSetFilterStatus={setFilterStatus}
          filterAlterStatus={filterAlterStatus}
          onSetFilterAlterStatus={(val) => setFilterAlterStatus(val as any)}
          filterDealposSj={filterDealposSj}
          onSetFilterDealposSj={setFilterDealposSj}
          filterSoldStatus={filterSoldStatus}
          onSetFilterSoldStatus={setFilterSoldStatus}
          filterStartDate={filterStartDate}
          onSetFilterStartDate={setFilterStartDate}
          filterEndDate={filterEndDate}
          onSetFilterEndDate={setFilterEndDate}
          onResetAllFilters={() => {
            setSearchTerm("");
            setSortBy("newest");
            setFilterStore("all");
            setFilterCourierGroup("ALL");
            setFilterResi("all");
            setFilterSeqDate("ALL");
            setFilterBatchId("ALL");
            setFilterJasaKirim("all");
            setFilterStatus("all");
            setFilterAlterStatus("all");
            setFilterOrderType("all");
            setFilterDealposSj("all");
            setFilterSoldStatus("all");
            setFilterPrintStatus("all");
            setFilterStartDate("");
            setFilterEndDate("");
          }}
          outlets={outlets}
          jasaKirimList={jasaKirimList}
          isUtilsMenuOpen={isRekapUtilsMenuOpen}
          onSetUtilsMenuOpen={setIsRekapUtilsMenuOpen}
          onOpenBulkResi={() => setIsBulkResiModalOpen(true)}
          onOpenBulkSj={() => setIsBulkSjModalOpen(true)}
          onOpenSopPresentation={() => setIsSopPresentationOpen(true)}
          onExportCsv={handleExportCSV}
          onRefreshDelta={() => void loadOrders(true, true)}
          onForceReload={forceReloadOrders}
          isSendingPickingWa={isSendingPickingWa}
          onQuickPrintMassLabel={() => handlePrintLabel(filteredOrders)}
          onQuickPrintMassPicking={() => handlePrintPickingList(filteredOrders)}
          onQuickSendPickingWaGroup={() => {
            const targetList =
              filterPrintStatus === "unprinted_picking"
                ? filteredOrders
                : filteredOrders.filter((o) => !o.is_picking_printed);
            handleSendPickingWaGroup(targetList.length > 0 ? targetList : filteredOrders);
          }}
          onOpenProcessBatchModal={() => handleOpenProcessBatchModal()}
          onOpenReprintChecklistModal={() => setReprintModalMode("checklist")}
          onOpenReprintPickingSjModal={() => setReprintModalMode("picking_sj")}
          selectedCount={selectedOrders.size}
          selectedAlterCount={selectedAlterOrders.length}
          isAllFilteredSelected={isAllFilteredSelected}
          isSomeFilteredSelected={isSomeFilteredSelected}
          onToggleSelectAllFiltered={handleToggleSelectAllFiltered}
          onUnselectAll={handleUnselectAll}
          onBatchPrintSjStruk={() => handlePrintBatchSjStruk()}
          onBatchPrintPicking={() => handlePrintPickingList()}
          onBatchSendPickingWaGroup={() => handleSendPickingWaGroup()}
          onBatchPrintLabel={() => handlePrintLabel()}
          onBatchPrintAlterSpk={() => handlePrintAlterWorkOrder(selectedAlterOrders)}
        />

        <div className="flex-1 min-w-0 bg-slate-50/50 dark:bg-slate-900/50">
          {canViewPickingObstacles && (() => {
            const { activeShortAlerts, activeOverAlerts, activeWrongAlerts, resolvedCount } =
              partitionPickingObstaclesForBanner(
                pickingProgress.shortPickAlerts,
                pickingProgress.overPickAlerts,
                pickingProgress.wrongSkuAlerts,
                pickingProgress.obstacleResolutions
              );
            return (
              <PickingObstaclesCompactBar
                title="Hambatan Picking"
                activeShortCount={activeShortAlerts.length}
                activeOverCount={activeOverAlerts.length}
                activeWrongCount={activeWrongAlerts.length}
                resolvedCount={resolvedCount}
                onOpenModal={() => setShowObstaclesModal(true)}
                className="mx-3 mt-2 mb-1"
              />
            );
          })()}
          {splitJneContext && (
            <div className="mx-2 mt-2 mb-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Search className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="font-semibold text-indigo-900 dark:text-indigo-200 truncate">
                  Dari Tagihan JNE: <b>{splitJneContext.sourceReceiver || '-'}</b>
                </span>
                <span className="font-mono text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                  {splitJneContext.sourceResi}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setSplitJneContext(null);
                  }}
                  className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-100/60 cursor-pointer"
                >
                  Reset Cari
                </button>
                <button
                  type="button"
                  onClick={() => setSplitJneContext(null)}
                  title="Tutup konteks Tagihan JNE"
                  aria-label="Tutup konteks Tagihan JNE"
                  className="p-0.5 rounded text-indigo-500 hover:text-indigo-800 dark:hover:text-indigo-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <RekapOrderViews
            viewMode={viewMode}
            filteredOrders={filteredOrders}
            splitJneContext={splitJneContext}
            onSendOrderNoToJne={(orderNo) => {
              if (!splitJneContext || !orderNo) return;
              dispatchSplitFillJneDesc({
                targetResi: splitJneContext.sourceResi,
                deskripsi: orderNo,
                sourceOrderNo: orderNo,
              });
              onShowToast(
                `No. Pesanan ${orderNo} dikirim ke Deskripsi Tagihan JNE — periksa lalu tekan Enter untuk simpan.`,
                'info'
              );
            }}
            directionScopedOrdersCount={directionScopedOrders.length}
            stageTab={stageTab}
            searchTerm={searchTerm}
            sortBy={sortBy}
            onChangeSortBy={setSortBy}
            onShowAllStages={() => setStageTab("semua")}
            canAction={canAction}
            userIsAdmin={userIsAdmin}
            isStoreUser={isStoreUser}
            canViewPickingObstacles={canViewPickingObstacles}
            selectedOrders={selectedOrders}
            isAllFilteredSelected={isAllFilteredSelected}
            isSomeFilteredSelected={isSomeFilteredSelected}
            onToggleSelectAllFiltered={handleToggleSelectAllFiltered}
            onToggleSelectOrder={toggleSelectOrder}
            getOrderKey={getOrderKey}
            productCatalog={productCatalog}
            outlets={outlets}
            stockMap={stockMap}
            pickingProgress={pickingProgress}
            seqEstimateMap={seqEstimateMap}
            onProcessSingleOrderBatch={(o) => handleOpenProcessBatchModal(o)}
            copiedSj={copiedSj}
            copiedResi={copiedResi}
            copiedOrderNo={copiedOrderNo}
            onCopyOrderNo={(orderNo) => {
              copyToClipboard(orderNo, `No. Pesanan ${orderNo} disalin!`);
              setCopiedOrderNo(orderNo);
              setTimeout(() => setCopiedOrderNo((prev) => (prev === orderNo ? null : prev)), 2000);
            }}
            onCopySj={(sj) => {
              copyToClipboard(sj, `No. SJ ${sj} disalin!`);
              setCopiedSj(sj);
              setTimeout(() => setCopiedSj(null), 2000);
            }}
            onCopyResi={(orderNo, resi) => {
              copyToClipboard(resi, `No. Resi ${resi} berhasil disalin!`);
              setCopiedResi(orderNo);
              setTimeout(() => setCopiedResi(null), 2000);
            }}
            onSaveInlineResi={(order, newResi) => saveSingleOrderResi(order, newResi)}
            getOrderStatusBadgeInfo={getOrderStatusBadgeInfo}
            isOrderIncomingFulfillment={isOrderIncomingFulfillment}
            isStoreFulfilledItem={isStoreFulfilledItem}
            isStoreItemReceived={isStoreItemReceived}
            isOrderMenungguPickup={isOrderMenungguPickup}
            getOrderPackingInfo={getOrderPackingInfo}
            isOrderSelesai={isOrderSelesai}
            isKirimKeStore={isKirimKeStore}
            isOrderSentToWarehouse={isOrderSentToWarehouse}
            isOrderEligibleKirimKeGudang={isOrderEligibleKirimKeGudang}
            hasPendingStoreFulfillment={hasPendingStoreFulfillment}
            sendingReminderOrderKey={sendingReminderOrderKey}
            isEligibleForSjStruk={isEligibleForSjStruk}
            getValidItemSjDealpos={getValidItemSjDealpos}
            onOpenDetail={(o) => setSelectedOrderDetails(o)}
            onOpenActionSheet={(o) => setActionSheetOrder(o)}
            onKirimKeGudang={(o) => {
              if (!isStoreUser) return;
              const storeItems = (o.items || []).filter(
                (it) =>
                  it.fulfillment &&
                  !it.fulfillment.toLowerCase().includes("marketplace") &&
                  !it.fulfillment.toLowerCase().includes("gudang")
              );
              const myStoreItems = userAssignedStore
                ? storeItems.filter((it) => isSameStore(it.fulfillment, userAssignedStore))
                : storeItems;
              setAlterActionData({
                order: o,
                targetItems: myStoreItems.length > 0 ? myStoreItems : o.items || [],
                actionType: "mark_sent_store",
              });
            }}
            onReceiveAllStoreItems={(o) => void handleReceiveAllStoreItems(o)}
            onSendStoreReminder={(o) => void handleSendStoreReminder(o)}
            onPrintLabel={(o) => handlePrintLabel(o)}
            onPrintPicking={(o) => handlePrintPickingList(o)}
            onPrintSjStruk={(o) => setSjAlterModalOrders([o])}
            onInputResi={(o) => handleUpdateResi(o.no_pesanan!)}
            onWaCustomer={(o) => setWaModalOrder(o)}
            onInputSjDealpos={(o, existingSj) =>
              setSjModalData({
                order: o,
                noSj: existingSj,
                applyToAllMarketplace: true,
              })
            }
            onOpenJadwal={(o) => handleOpenJadwalModal(o)}
            onToggleStoreItemReceived={(o, it, idx, received) =>
              handleMarkStoreItemReceived(o, it, idx, received)
            }
            onMarkItemSold={(o, it) => {
              setSoldModalData({
                order: o,
                item: it,
                resolution: "mark_only",
                note: "Stok kosong di alokasi DealPOS Marketplace.",
                sendWaToStore: true,
              });
            }}
            onRestoreSoldItem={(o, it) => handleRestoreSoldItem(o, it)}
            onRestoreCancelledOrder={(o) => handleRestoreCancelledOrder(o)}
            onPreviewPhoto={handleOpenPhotoPreview}
          />
        </div>
      </div>
    );
  };

  return (
    <>
    <div className="w-full max-w-full p-0 animate-in fade-in duration-300 print:hidden">
      {/* Tab Navigation — Unified Capsule MobileExpandingTabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5 sm:mb-3.5">
        <MobileExpandingTabs<'form' | 'alteration_repair' | 'rekap' | 'store_services'>
          ariaLabel="Sub-menu Manual Shipment & Layanan Store"
          activeId={activeTab}
          expandOnMobile={false}
          onChange={(nextTab) => {
            if (nextTab === 'form') {
              if (editingOrder) resetForm();
              setActiveTab('form');
            } else if (nextTab === 'rekap') {
              setActiveTab('rekap');
              loadOrders();
            } else if (nextTab === 'store_services') {
              setHasVisitedStoreServices(true);
              setActiveTab('store_services');
            } else {
              setActiveTab(nextTab);
            }
          }}
          items={[
            {
              id: 'form',
              label: editingOrder ? 'Edit Pesanan' : 'Manual Shipment',
              shortLabel: editingOrder ? 'Edit' : 'Form',
              icon: Package,
              buttonId: 'tab-manual-form',
            },
            {
              id: 'alteration_repair',
              label: 'Alteration & Repair',
              shortLabel: 'Alterasi',
              icon: Scissors,
              buttonId: 'tab-manual-alteration',
            },
            {
              id: 'rekap',
              label: 'Rekap Pesanan',
              shortLabel: 'Rekap',
              icon: History,
              badge: scopedOrders.length,
              buttonId: 'tab-manual-rekap',
            },
            {
              id: 'store_services',
              label: 'Layanan Store',
              shortLabel: 'Layanan',
              icon: Layers,
              badge: 'Uji Coba',
              buttonId: 'tab-manual-store-services',
            },
          ]}
        />

        <div className="flex items-center justify-end sm:justify-start gap-1.5 sm:gap-2 flex-wrap">
          {pengirim && !(activeTab === 'store_services' && !isStoreUser) && (
            <div className="hidden md:flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <Store className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="font-semibold text-slate-900 dark:text-white">{pengirim}</span>
              {picStore && <span className="text-slate-400 text-[11px]">· {picStore}</span>}
            </div>
          )}

          {/* Tombol Bantuan Flow untuk Store & Admin (Neutral outline) */}
          <button
            type="button"
            id="btn-store-help-flow"
            onClick={() => setIsStoreHelpOpen(true)}
            className="h-8 sm:h-auto px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Pusat Bantuan Flow & FAQ Pesanan Store (Tanya Jawab & Panduan Solusi)"
          >
            <HelpCircle className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Bantuan</span>
          </button>

          {/* Tombol Hub Superadmin (Khusus Superadmin/Admin - Neutral outline) */}
          {userIsAdmin && (
            <button
              type="button"
              id="btn-superadmin-hub"
              onClick={() => setIsSuperadminHubOpen(true)}
              className="h-8 sm:h-auto px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Hub Superadmin: Kelola Pertanyaan Store, Salin Prompt ke AI Developer & Kelola FAQ"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Hub Admin</span>
              {unansweredTicketsCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-rose-600 text-white tabular-nums">
                  {unansweredTicketsCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="w-full">
        <div className={activeTab === 'form' ? 'block' : 'hidden'}>
          {renderForm()}
        </div>

        <div className={activeTab === 'alteration_repair' ? 'block' : 'hidden'}>
          <AlterationRepairTab
            session={session}
            productCatalog={productCatalog}
            onShowToast={onShowToast}
            onRefreshCatalog={handleSyncCatalog}
            orders={orders}
            onOrdersUpdated={loadOrders}
            onOrderSaved={() => {
              loadOrders();
            }}
            onGoToRekap={() => {
              setActiveTab('rekap');
              loadOrders();
            }}
          />
        </div>
        
        <div className={activeTab === 'rekap' ? 'block' : 'hidden'}>
          {renderRekap()}
        </div>

        {hasVisitedStoreServices && (
          <div className={activeTab === 'store_services' ? 'block' : 'hidden'}>
            <StoreServicesHubTab
              session={session}
              productCatalog={productCatalog}
              isStoreUser={isStoreUser}
              userAssignedStore={userAssignedStore}
              userIsAdmin={userIsAdmin}
              initialSubTab={storeServicesInitialSubTab}
              onShowToast={onShowToast}
            />
          </div>
        )}
      </div>

      {arReceiptOrder && (
        <AlterationRepairReceiptModal
          order={arReceiptOrder}
          onClose={() => setArReceiptOrder(null)}
          onShowToast={onShowToast}
        />
      )}
      {sjAlterModalOrders && sjAlterModalOrders.length > 0 && (
        <SuratJalanAlterReceiptModal
          orders={sjAlterModalOrders}
          order={sjAlterModalOrders[0]}
          onClose={() => setSjAlterModalOrders(null)}
          onShowToast={onShowToast}
        />
      )}
      {waNoticeModalOrder && (
        <SuratJalanAlterReceiptModal
          orders={[waNoticeModalOrder]}
          order={waNoticeModalOrder}
          initialTab="wa"
          onClose={() => setWaNoticeModalOrder(null)}
          onShowToast={onShowToast}
        />
      )}
      {alterActionData && (
        <AlterationActionModal
          order={alterActionData.order}
          actionType={alterActionData.actionType}
          targetItems={alterActionData.targetItems}
          session={session}
          onClose={() => setAlterActionData(null)}
          onSuccess={(updatedOrder?: ManualShipmentOrder) => {
            const wasMarkSentStore = alterActionData?.actionType === 'mark_sent_store';
            const orderToOpen = updatedOrder || alterActionData?.order;
            setAlterActionData(null);
            loadOrders();
            if (wasMarkSentStore && orderToOpen) {
              setSjAlterModalOrders([orderToOpen]);
              onShowToast('🚚 Berhasil atur Kirim ke Gudang! Membuka Surat Jalan Struk Rangkap 2...', 'success');
            }
          }}
          onShowToast={onShowToast}
        />
      )}
      {renderSjDealposModal()}
      {renderSoldOutModal()}
      {renderOrderDetailsModal()}
      {renderJadwalKirimStoreModal()}
      {renderResiModal()}

      {/* Modal WhatsApp Template Customer */}
      {waModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="flex justify-between items-center px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/80 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-600 text-white">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                    Template Pesan WhatsApp Customer
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Disalin atau dikirim langsung oleh PIC Store ke customer
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaModalOrder(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200/80 dark:border-slate-700/80">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">Customer</span>
                  <span className="font-bold text-slate-800 dark:text-white truncate block">{waModalOrder.nama_tujuan || '-'}</span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{waModalOrder.no_telp_tujuan || '-'}</span>
                </div>
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200/80 dark:border-slate-700/80">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">Ekspedisi</span>
                  <span className="font-bold text-slate-800 dark:text-white truncate block">{waModalOrder.jasa_kirim || '-'}</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Store: {waModalOrder.nama_pengirim}</span>
                </div>
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg border border-emerald-200 dark:border-emerald-800/60 col-span-2 sm:col-span-1">
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase font-bold block">No. Resi</span>
                  <span className="font-bold font-mono text-emerald-900 dark:text-emerald-200 truncate block text-sm">
                    {waModalOrder.no_resi || 'Belum Ada'}
                  </span>
                  {waModalOrder.no_resi && (
                    <button
                      type="button"
                      onClick={() => copyToClipboard(waModalOrder.no_resi || '', `No. Resi disalin: ${waModalOrder.no_resi}`)}
                      className="text-[10px] text-emerald-700 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
                    >
                      Salin Resi Saja
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>Format Pesan WhatsApp (Siap Kirim):</span>
                  <span className="text-[10px] font-normal text-slate-400">Dapat diedit sebelum disalin</span>
                </label>
                <textarea
                  defaultValue={generateCustomerWaTemplate(waModalOrder)}
                  id="wa-template-textarea"
                  rows={9}
                  className="w-full text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-slate-800 dark:text-slate-100 font-sans focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 leading-relaxed select-all"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const ta = document.getElementById('wa-template-textarea') as HTMLTextAreaElement | null;
                  const textToCopy = ta ? ta.value : generateCustomerWaTemplate(waModalOrder);
                  copyToClipboard(textToCopy, 'Template pesan WhatsApp Customer berhasil disalin!');
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>Salin Pesan WA</span>
              </button>

              <div className="flex items-center gap-2">
                {waModalOrder.no_telp_tujuan && (
                  <button
                    type="button"
                    onClick={() => {
                      const ta = document.getElementById('wa-template-textarea') as HTMLTextAreaElement | null;
                      const textToSend = ta ? ta.value : generateCustomerWaTemplate(waModalOrder);
                      const cleanPhone = getCleanCustomerPhone(waModalOrder.no_telp_tujuan);
                      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(textToSend)}`, '_blank');
                    }}
                    className="px-4 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Buka WhatsApp Customer</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWaModalOrder(null)}
                  className="px-3.5 py-2 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview & Salin Pesan Pembaruan Data (Diff Log) */}
      {updateSuccessModal && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col shadow-2xl">
            {/* Modal Header */}
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-indigo-50/80 dark:bg-indigo-950/40">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-600 text-white shadow-xs">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-white">
                    Pembaruan Pesanan Berhasil Disimpan
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pesan notifikasi pembaruan lengkap &amp; siap dikirim / disalin ke WhatsApp
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUpdateSuccessModal(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 flex-1 overflow-y-auto space-y-4">
              {/* Highlight Poin-Poin Perubahan */}
              <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-2">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                  🔍 Ringkasan Perubahan Terdeteksi ({updateSuccessModal.changes.length} Poin):
                </span>
                <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {updateSuccessModal.changes.map((ch, idx) => (
                    <div key={idx} className="flex items-start gap-2 bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                      <span className="text-indigo-600 font-bold shrink-0">•</span>
                      <span className="leading-relaxed whitespace-pre-wrap">{ch}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Textarea Template WA */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>Format Pesan WhatsApp Pembaruan (Siap Kirim):</span>
                  <span className="text-[10px] font-normal text-slate-400">Dapat diedit sebelum disalin</span>
                </label>
                <textarea
                  id="update-msg-textarea"
                  defaultValue={updateSuccessModal.message}
                  rows={10}
                  className="w-full text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-slate-800 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500 leading-relaxed select-all"
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const ta = document.getElementById('update-msg-textarea') as HTMLTextAreaElement | null;
                  const textToCopy = ta ? ta.value : updateSuccessModal.message;
                  copyToClipboard(textToCopy, 'Pesan pembaruan pesanan berhasil disalin!');
                  setCopiedUpdateMsg(true);
                  setTimeout(() => setCopiedUpdateMsg(false), 2500);
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                {copiedUpdateMsg ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedUpdateMsg ? 'Tersalin ke Clipboard!' : 'Salin Pesan Pembaruan'}</span>
              </button>

              <div className="flex items-center gap-2">
                {updateSuccessModal.order.no_telp_store && (
                  <button
                    type="button"
                    onClick={() => {
                      const ta = document.getElementById('update-msg-textarea') as HTMLTextAreaElement | null;
                      const textToSend = ta ? ta.value : updateSuccessModal.message;
                      const cleanPhone = getCleanCustomerPhone(updateSuccessModal.order.no_telp_store);
                      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(textToSend)}`, '_blank');
                    }}
                    className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Kirim WA Store</span>
                  </button>
                )}
                {updateSuccessModal.order.no_telp_tujuan && (
                  <button
                    type="button"
                    onClick={() => {
                      const ta = document.getElementById('update-msg-textarea') as HTMLTextAreaElement | null;
                      const textToSend = ta ? ta.value : updateSuccessModal.message;
                      const cleanPhone = getCleanCustomerPhone(updateSuccessModal.order.no_telp_tujuan);
                      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(textToSend)}`, '_blank');
                    }}
                    className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Kirim WA Customer</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setUpdateSuccessModal(null)}
                  className="px-3.5 py-2 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Slide Presentasi SOP - Khusus Superadmin */}
      {isSopPresentationOpen && (
        <SopPresentationModal
          session={session}
          onClose={() => setIsSopPresentationOpen(false)}
          onShowToast={onShowToast}
        />
      )}

    </div>


      {/* Floating Action Bar jika dialog cetak perlu dipicu manual di HP */}
      {printPayload && (
        <div className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto sm:w-full sm:max-w-lg lg:left-1/2 lg:-translate-x-1/2 lg:right-auto lg:bottom-5 z-50 bg-slate-900 text-white p-3 sm:p-4 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-slate-700 print:hidden animate-in slide-in-from-bottom duration-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">
                {printPayload.mode === 'LABEL'
                  ? `Siap Cetak Label A6 (${printPayload.orders.length} Paket)`
                  : printPayload.mode === 'ALTER_WORK_ORDER'
                  ? `Siap Cetak SPK Penjahit (${printPayload.orders.length} Pesanan)`
                  : printPayload.mode === 'CHECKLIST_A4'
                  ? `Siap Cetak Lembar Ceklis Admin A4 (${printPayload.plannedOrders?.length || printPayload.orders.length} Pesanan)`
                  : printPayload.mode === 'PICKING_SJ_A4'
                  ? `Siap Cetak SJ Picking A4 ber-QR #OUT (${printPayload.blocks?.length || 1} Blok Kurir)`
                  : `Siap Cetak Picking List (${printPayload.orders.length} Pesanan)`}
              </div>
              <div className="text-[10px] text-slate-300 truncate">
                Tekan Cetak jika dialog belum muncul di HP
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/* Toggle Ukuran Kertas SPK Penjahit: 100x150 Thermal vs A4 */}
            {printPayload.mode === 'ALTER_WORK_ORDER' && (
              <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    setSpkPaperSize('100x150');
                    setPrintPayload(prev => prev ? { ...prev, spkPaperSize: '100x150' } : null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    (printPayload.spkPaperSize ?? spkPaperSize) === '100x150'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="Format Thermal Sticker 100 x 150 mm"
                >
                  100x150 (Thermal)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSpkPaperSize('A4');
                    setPrintPayload(prev => prev ? { ...prev, spkPaperSize: 'A4' } : null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    (printPayload.spkPaperSize ?? spkPaperSize) === 'A4'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                  title="Format Kertas HVS A4 Standar"
                >
                  A4 (HVS)
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                try {
                  window.print();
                } catch (err) {
                  console.error('Print error:', err);
                  alert('Gagal memunculkan dialog cetak. Silakan buka aplikasi di Tab Baru (Open in New Tab).');
                }
              }}
              className="px-3.5 py-1.5 bg-indigo-500 hover:bg-indigo-600 active:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
            <button
              type="button"
              onClick={() => setPrintPayload(null)}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl transition-colors cursor-pointer"
              title="Tutup banner cetak"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Hidden In-Page Print Area dengan Isolasi Total (Anti Bocor Tab / Navigasi) */}
      {isTabActive && printPayload && (
        <>
          <style>{`
            @media print {
              html, body {
                background: #ffffff !important;
                margin: 0 !important;
                padding: 0 !important;
                height: auto !important;
                overflow: visible !important;
              }
              .fixed, [class*="fixed"] {
                position: static !important;
                overflow: visible !important;
                max-height: none !important;
                height: auto !important;
                inset: auto !important;
                transform: none !important;
                backdrop-filter: none !important;
                box-shadow: none !important;
                border: none !important;
                background: transparent !important;
              }
              #manual-shipment-print-area,
              #manual-shipment-print-area * {
                visibility: visible !important;
              }
              #manual-shipment-print-area {
                display: block !important;
                position: relative !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                max-width: none !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                color: #000000 !important;
                z-index: 999999 !important;
              }
              header, nav, aside, footer, [role="navigation"], .no-print, .print\\:hidden, [class*="print:hidden"], button {
                display: none !important;
                height: 0 !important;
                margin: 0 !important;
                padding: 0 !important;
                overflow: hidden !important;
              }
              @page {
                size: ${
                  printPayload.mode === 'LABEL' ||
                  (printPayload.mode === 'ALTER_WORK_ORDER' && (printPayload.spkPaperSize ?? spkPaperSize) === '100x150')
                    ? '100mm 150mm'
                    : 'A4 portrait'
                };
                margin: ${
                  printPayload.mode === 'LABEL' ||
                  (printPayload.mode === 'ALTER_WORK_ORDER' && (printPayload.spkPaperSize ?? spkPaperSize) === '100x150')
                    ? '0mm'
                    : '4mm 6mm'
                };
              }
            }
          `}</style>
          <div id="manual-shipment-print-area" className="hidden print:block bg-white w-full text-black">
          {printPayload.mode === 'LABEL' ? (
            printPayload.orders.map((order, orderIdx) => {
              const qrDataUrl = printPayload.qrMap[order.no_pesanan || ''] || '';
              // Hitung total QTY hanya untuk produk yang siap dikirim (tidak sold out)
              const activeItems = (order.items || []).filter(it => it.item_status !== 'sold_out' && it.item_status !== 'cancelled');
              const totalQty = activeItems.reduce((acc, it) => acc + (Number(it.qty) || 0), 0) || 0;

              const itemRows = order.items || [];
              const compactLabelTable = itemRows.length > 4;

              return (
                <div
                  key={order.no_pesanan || orderIdx}
                  className="wms-a6-label-sheet page-break w-full h-[148mm] max-h-[148mm] box-border bg-white relative flex flex-col justify-between overflow-hidden"
                  style={{
                    pageBreakAfter: orderIdx < printPayload.orders.length - 1 ? 'always' : 'auto',
                    breakAfter: orderIdx < printPayload.orders.length - 1 ? 'page' : 'auto',
                    pageBreakInside: 'avoid',
                    breakInside: 'avoid',
                  }}
                >
                  <div className="wms-a6-label-frame w-full h-full border-[2px] border-black flex flex-col bg-white box-border text-black overflow-hidden">
                    {/* TOP FIXED AREA */}
                    <div className="flex flex-col shrink-0">
                       {/* 1. Header Label */}
                       <div className="border-b-[2px] border-black px-2.5 py-1.5 bg-gray-50 flex justify-between items-center gap-2 break-inside-avoid">
                         <div className="flex items-center shrink-0">
                           <img src="/logo.svg" alt="CHOCOCHIPS" referrerPolicy="no-referrer" className="h-6 object-contain block" onError={(e) => e.currentTarget.style.display = 'none'} />
                         </div>
                         <div className="text-[14px] font-black tracking-wide uppercase leading-tight text-black text-right truncate max-w-[48%]">
                           {order.jasa_kirim || 'PENGIRIMAN PAKET'}
                         </div>
                       </div>
                  
                       {/* 2. Sender / Receiver + QR Code block */}
                       <div className="flex border-b-[2px] border-black bg-white break-inside-avoid">
                          {/* Main Left Column (Penerima & Pengirim Stacked) */}
                          <div className="flex-1 flex flex-col border-r-[2px] border-black min-w-0">
                            
                            {/* PENERIMA (Top, Gets Maximum Space) */}
                            <div className="p-2 border-b-[2px] border-black flex-1 min-w-0">
                              <div className="text-[9.5px] font-black uppercase text-gray-600 mb-0.5">Kepada / Penerima:</div>
                              <div className="text-[15px] font-black uppercase mb-0.5 leading-tight text-black break-words">{order.nama_tujuan || '-'}</div>
                              {order.no_telp_tujuan && (
                                <div className="text-[12.5px] font-black font-mono text-black mb-1 leading-none">{order.no_telp_tujuan}</div>
                              )}
                              <div className="text-[11.5px] font-bold leading-snug whitespace-pre-wrap text-black break-words">{order.alamat_tujuan || '-'}</div>
                              {order.notes_paket && (
                                <div className="mt-1.5 pt-1 border-t border-dashed border-gray-300">
                                  <span className="text-[9px] font-black uppercase text-gray-500 mr-1">NOTE:</span>
                                  <span className="text-[10.5px] font-bold text-black whitespace-pre-wrap break-words leading-snug">{order.notes_paket}</span>
                                </div>
                              )}
                            </div>

                            {/* PENGIRIM (Bottom - 2 baris ringkas agar tidak menabrak garis QR) */}
                            <div className="px-2 py-1.5 shrink-0 bg-white min-w-0">
                              <div className="min-w-0">
                                <div className="text-[8.5px] font-black uppercase text-gray-600 leading-none mb-0.5">Dari / Pengirim:</div>
                                <div className="text-[11px] font-black uppercase text-black leading-tight break-words">{order.nama_pengirim || 'CHOCOCHIPS'}</div>
                              </div>
                              {(() => {
                                const p = order.pic_store || order.alteration_repair_data?.pic_pemohon || order.submitted_by;
                                const hasPhone = Boolean(order.no_telp_store);
                                if (!p && !hasPhone) return null;
                                return (
                                  <div className="mt-1 pt-1 border-t border-gray-200 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[9.5px] leading-tight min-w-0">
                                    {p && (
                                      <span className="text-gray-800 break-words min-w-0">
                                        <strong className="font-black text-gray-600 uppercase">PIC:</strong> {p}
                                      </span>
                                    )}
                                    {hasPhone && (
                                      <span className="font-mono font-bold text-gray-800 whitespace-nowrap">
                                        <strong className="font-sans font-black text-gray-600 uppercase">Telp:</strong> {order.no_telp_store}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                  
                          {/* QR Code and ID + Penanda Batch */}
                          <div className="w-[104px] p-1.5 flex flex-col items-center justify-center shrink-0">
                            {qrDataUrl && (
                              <img
                                src={qrDataUrl}
                                alt="QR Code"
                                className="w-[68px] h-[68px] block object-contain mb-1"
                              />
                            )}
                            <div className="text-[9px] font-mono font-black text-center break-all text-black leading-tight">
                              ID: {order.no_pesanan || order.no_transaksi_customer || ''}
                            </div>
                            {(order.daily_seq_no || order.batch_id) && (
                              <div className="mt-1 px-1 py-0.5 border border-black bg-gray-100 w-full flex flex-col items-center gap-0.5 text-center">
                                {order.daily_seq_no && (
                                  <span className="text-[9px] font-mono font-black leading-none">
                                    #{order.daily_seq_no}
                                  </span>
                                )}
                                {order.batch_id && (
                                  <span className="text-[7.5px] font-mono font-bold leading-tight whitespace-nowrap">
                                    {order.batch_id}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                       </div>
                  
                       {/* 3. Warning Box */}
                       <div className="border-b-[2px] border-black py-1 px-2 bg-gray-100 flex items-center justify-center text-center break-inside-avoid">
                         <div className="text-[7.5px] font-black text-black tracking-wide uppercase leading-tight">
                           ⚠️ PERHATIAN: JANGAN DITERIMA JIKA KONDISI PAKET RUSAK ATAU SEGEL TERBUKA &bull; MOHON DOKUMENTASIKAN PENERIMAAN DAN UNBOXING PAKET UNTUK KLAIM KOMPLAIN PAKET YANG DITERIMA
                         </div>
                       </div>
                    </div>
                  
                    {/* BOTTOM DYNAMIC AREA: Table for Manual Shipment */}
                    <div className="p-2 bg-white flex-1 flex flex-col min-h-0 overflow-hidden wms-a6-clip">
                      <div className="text-[10.5px] font-black uppercase text-gray-700 border-b border-black pb-0.5 mb-1 flex justify-between items-center shrink-0">
                        <span>ISI PRODUK PESANAN</span>
                        <span className="font-mono text-[9.5px]">{itemRows.length} baris</span>
                      </div>
                      <div className="flex-1 min-h-0 overflow-hidden wms-a6-clip">
                        <table className={`w-full border-collapse table-fixed ${compactLabelTable ? 'text-[9.5px]' : 'text-[10.5px]'}`}>
                          <thead>
                            <tr className="border-b border-dashed border-black">
                              <th className="text-left py-0.5 pr-1 w-[7%] font-bold">No.</th>
                              <th className="text-left py-0.5 pr-1.5 w-[43%] font-bold">Nama Produk</th>
                              <th className="text-left py-0.5 pr-1.5 w-[12%] font-bold">Size</th>
                              <th className="text-left py-0.5 pr-1 w-[28%] font-bold">SKU</th>
                              <th className="text-center py-0.5 w-[10%] font-bold">Qty</th>
                            </tr>
                          </thead>
                          <tbody>
                            {itemRows.length > 0 ? (
                              itemRows.map((it, idx) => {
                                const lookup = lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size);
                                const cleanName = (lookup && lookup.found) ? lookup.nama_produk : (it.nama_produk || it.sku);
                                const rawSize = lookup && lookup.found
                                  ? lookup.size
                                  : (!isCorruptedColorCodeSize(it.sku, it.size) ? it.size : '');
                                const cleanSizeStr = String(rawSize || '').trim();
                                const size = cleanSizeStr && cleanSizeStr !== '-' && cleanSizeStr.toLowerCase() !== 'default'
                                  ? cleanSizeStr
                                  : '-';
                                const isSold = it.item_status === 'sold_out' || it.item_status === 'cancelled';
                                return (
                                  <tr key={idx} className={`border-b border-dashed border-black ${isSold ? 'opacity-50 line-through' : ''}`}>
                                    <td className="py-0.5 pr-1 align-top">{idx + 1}.</td>
                                    <td className="py-0.5 pr-1.5 align-top leading-tight break-words">
                                      {cleanName}
                                      {isSold && <span className="no-underline font-black text-red-600 ml-1">[SOLD OUT - DIBATALKAN]</span>}
                                    </td>
                                    <td className="py-0.5 pr-1.5 align-top break-words">{size}</td>
                                    <td className="py-0.5 pr-1 align-top font-mono text-[9.5px] break-all leading-tight">{it.sku || ''}</td>
                                    <td className="py-0.5 align-top text-center font-bold">{isSold ? '0' : (it.qty || 1)}</td>
                                  </tr>
                                );
                              })
                            ) : (
                              <tr>
                                <td colSpan={5} className="py-2 text-center border-b border-dashed border-black text-gray-500">
                                  Tidak ada detail produk
                                </td>
                              </tr>
                            )}
                            <tr className="border-t border-black">
                              <td colSpan={4} className="text-right py-1 pr-2 font-bold uppercase">Total Item</td>
                              <td className="text-center py-1 font-black text-[12.5px]">{totalQty}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          ) : printPayload.mode === 'ALTER_WORK_ORDER' ? (
            // Work Order / SPK Penjahit Mode
            printPayload.orders.map((order, oIdx) => {
              const isAr = hasRealAlterItems(order);
              const arData = order.alteration_repair_data;
              const alterItems = isAr ? (order.items || []) : (order.items || []).filter(isRealAlterItem);
              const qrDataUrl = printPayload.qrMap[order.no_pesanan || ''] || '';
              const todayStr = new Date().toLocaleDateString('id-ID', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              });

              const isThermal = (printPayload.spkPaperSize ?? spkPaperSize) === '100x150';

              if (isThermal) {
                return (
                  <div
                    key={order.no_pesanan || oIdx}
                    className="wms-a6-label-sheet wms-a6-label-frame page-break w-[100mm] h-[148mm] max-h-[148mm] box-border bg-white text-black p-2.5 flex flex-col justify-between overflow-hidden relative border-[2px] border-black"
                    style={{
                      pageBreakAfter: oIdx < printPayload.orders.length - 1 ? 'always' : 'auto',
                      breakAfter: oIdx < printPayload.orders.length - 1 ? 'page' : 'auto',
                      pageBreakInside: 'avoid',
                      breakInside: 'avoid',
                    }}
                  >
                    {/* TOP SECTION: KOP, ORDER ID & QR */}
                    <div className="flex flex-col shrink-0">
                      <div className="flex justify-between items-center border-b-[2px] border-black pb-1 mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-black tracking-wider uppercase text-black">CHOCOCHIPS</span>
                          <span className="text-[9px] font-black uppercase bg-black text-white px-1.5 py-0.5 rounded-xs">
                            SPK PENJAHIT
                          </span>
                        </div>
                        <div className="text-[8px] font-bold text-gray-700 font-mono">
                          100x150 THERMAL
                        </div>
                      </div>

                      {/* No. Pesanan / Tiket & QR Code */}
                      <div className="flex justify-between items-center bg-gray-50 border border-black p-1.5 rounded-xs mb-1.5">
                        <div className="min-w-0 flex-1">
                          <div className="text-[8px] font-bold text-gray-600 uppercase">NO. PESANAN / TIKET</div>
                          <div className="text-base font-black font-mono tracking-tight text-black truncate">
                            {order.no_pesanan}
                          </div>
                          <div className="text-[8.5px] text-gray-800 mt-0.5 font-medium truncate">
                            Store: <b>{order.nama_pengirim}</b> {order.pic_store ? `(PIC: ${order.pic_store})` : ''}
                          </div>
                          <div className="text-[7.5px] text-gray-600 font-mono">
                            Tgl Cetak: {todayStr}
                          </div>
                        </div>
                        {qrDataUrl && (
                          <img
                            src={qrDataUrl}
                            alt="QR"
                            className="w-13 h-13 object-contain shrink-0 ml-1 border border-black/40"
                          />
                        )}
                      </div>

                      {/* Customer & Destination Info */}
                      <div className="border border-black p-1.5 rounded-xs text-[8.5px] mb-1.5 bg-white space-y-0.5">
                        <div className="flex justify-between">
                          <span className="text-gray-600">Customer:</span>
                          <span className="font-black text-black truncate max-w-[180px]">{order.nama_tujuan || '-'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-600">No. HP:</span>
                          <span className="font-bold font-mono text-black">{order.no_telp_tujuan || '-'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-600">Kirim / Tujuan:</span>
                          <span className="font-bold text-black">{order.jasa_kirim || '-'}</span>
                        </div>
                        {order.notes_paket && (
                          <div className="pt-0.5 border-t border-dashed border-gray-300 text-[8px] text-gray-800 truncate">
                            <b>Catatan:</b> {order.notes_paket}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* MIDDLE SECTION: INSTRUKSI ALTERASI PENJAHIT */}
                    <div className="flex-1 overflow-hidden flex flex-col justify-start my-0.5">
                      <div className="text-[8.5px] font-black uppercase tracking-wider bg-black text-white px-1.5 py-0.5 mb-1 flex justify-between items-center">
                        <span>✂️ INSTRUKSI PENJAHIT</span>
                        <span className="text-[7.5px] font-normal">{alterItems.length} Produk</span>
                      </div>

                      <div className="space-y-1 overflow-hidden">
                        {alterItems.slice(0, 3).map((item, itIdx) => {
                          const summary = getItemAlterationSummary(order, item);
                          const alterId = summary.idFormAlter || (isAr ? order.no_pesanan : 'ALT-AUTO');
                          const instruction = summary.combinedInstruction || '-';

                          return (
                            <div key={itIdx} className="border border-black p-1 rounded-xs bg-white text-[8.5px]">
                              <div className="flex justify-between items-start gap-1">
                                <div className="font-black text-[9px] text-black truncate flex-1">
                                  {item.nama_produk}
                                </div>
                                <div className="font-mono font-black text-[8px] bg-gray-100 px-1 border border-black/40 shrink-0">
                                  {alterId}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 text-[8px] text-gray-700 mt-0.5 font-medium">
                                <span>SKU: <b>{item.sku || '-'}</b></span>
                                <span>Size: <b>{item.size || '-'}</b></span>
                                <span>Qty: <b>{item.qty || 1} Pcs</b></span>
                                <span className="uppercase font-bold text-black">[{summary.layananLabel}]</span>
                              </div>
                              <div className="mt-0.5 p-1 bg-gray-50 border border-black font-black text-[8.5px] leading-tight text-black whitespace-pre-wrap">
                                👉 {instruction}
                              </div>
                            </div>
                          );
                        })}
                        {alterItems.length > 3 && (
                          <div className="text-[7.5px] italic text-center font-bold text-gray-600">
                            + {alterItems.length - 3} produk lainnya
                          </div>
                        )}
                      </div>
                    </div>

                    {/* BOTTOM SECTION: TANDA TANGAN / QC */}
                    <div className="shrink-0 border-t-[2px] border-black pt-1">
                      <div className="grid grid-cols-3 gap-1 text-center text-[7.5px]">
                        <div className="border border-black p-0.5 rounded-xs">
                          <div className="font-bold text-gray-800">1. PENJAHIT</div>
                          <div className="h-4"></div>
                          <div className="border-t border-dotted border-gray-400 font-mono text-[7px] pt-0.5">
                            Tgl: ___/___
                          </div>
                        </div>
                        <div className="border border-black p-0.5 rounded-xs">
                          <div className="font-bold text-gray-800">2. SELESAI</div>
                          <div className="h-4"></div>
                          <div className="border-t border-dotted border-gray-400 font-mono text-[7px] pt-0.5">
                            Paraf: ( &nbsp; )
                          </div>
                        </div>
                        <div className="border border-black p-0.5 rounded-xs">
                          <div className="font-bold text-gray-800">3. QC FITTING</div>
                          <div className="h-4"></div>
                          <div className="border-t border-dotted border-gray-400 font-mono text-[7px] pt-0.5">
                            Pass [ &nbsp; ]
                          </div>
                        </div>
                      </div>
                      <div className="text-[7px] text-center text-gray-600 mt-0.5 font-mono">
                        WMS Chocochips • Tempelkan label ini pada fisik pakaian
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={order.no_pesanan || oIdx}
                  className="page-break p-6 max-w-[820px] mx-auto text-slate-900 bg-white"
                  style={{ pageBreakAfter: 'always', breakAfter: 'page' }}
                >
                  {/* Header SPK Penjahit */}
                  <div className="flex justify-between items-start border-b-2 border-slate-900 pb-3 mb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xl font-black text-rose-600 font-mono tracking-wider">✂️ CHOCOCHIPS WMS</span>
                        <span className="text-[10px] font-bold uppercase bg-slate-900 text-white px-2 py-0.5 rounded">
                          SPK PENJAHIT
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 mt-1">
                        SURAT PERINTAH KERJA (SPK) & TIKET ALTERATION
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Tgl Cetak: <b>{todayStr}</b> • Operator: <b>{session?.name || getUserPersonName(session?.username) || 'Admin WMS'}</b>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {qrDataUrl && (
                        <img
                          src={qrDataUrl}
                          alt="QR"
                          className="w-16 h-16 object-contain border border-slate-300 rounded-sm"
                        />
                      )}
                      <div className="text-right">
                        <div className="text-sm font-black font-mono border-2 border-rose-600 text-rose-700 px-2.5 py-1 rounded-md inline-block">
                          {order.no_pesanan}
                        </div>
                        <div className="text-xs font-bold text-slate-700 mt-1">
                          Store: <span className="text-indigo-600">{order.nama_pengirim}</span>
                        </div>
                        {order.pic_store && (
                          <div className="text-[11px] text-slate-500">PIC Store: {order.pic_store}</div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Customer & Return Destination Info */}
                  <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200 mb-4 text-xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Informasi Pemilik / Customer</div>
                      <div className="font-bold text-slate-900 text-sm mt-0.5">{order.nama_tujuan}</div>
                      <div className="text-slate-600 mt-0.5">No. Telp / WA: <strong>{order.no_telp_tujuan || '-'}</strong></div>
                      <div className="text-slate-500 text-[11px] mt-0.5">{order.alamat_tujuan || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Tujuan Pengiriman & Ekspedisi</div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        Jasa Kirim: <span className="text-indigo-600 font-extrabold">{order.jasa_kirim || '-'}</span>
                      </div>
                      <div className="text-slate-600 mt-0.5">
                        Order ID: <strong>{order.no_pesanan || order.no_transaksi_customer}</strong>
                      </div>
                      {order.notes_paket && (
                        <div className="text-slate-700 text-[11px] mt-1 bg-white p-1.5 rounded border border-slate-200">
                          <strong>Catatan Paket:</strong> {order.notes_paket}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Warning Banner */}
                  <div className="mb-4 p-2.5 bg-rose-50 border-2 border-rose-500 rounded-xl text-rose-950 text-xs flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">✂️</span>
                      <div>
                        <div className="font-black">INSTRUKSI WAJIB BAGI PENJAHIT & CHECKER QC:</div>
                        <div className="text-[10px] text-rose-800">
                          Kerjakan sesuai rincian ukuran & instruksi di bawah. Setelah selesai, lakukan QC kelim/fitting dan serahkan kembali ke meja packing.
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 bg-rose-600 text-white rounded-lg text-[10px] font-black uppercase tracking-wider">
                      Prioritas Alter
                    </span>
                  </div>

                  {/* Table of Alteration Items */}
                  <div className="border border-slate-300 rounded-xl overflow-hidden mb-5">
                    <table className="w-full border-collapse text-xs">
                      <thead className="bg-slate-100 border-b border-slate-300 text-slate-700 uppercase font-black text-[10px]">
                        <tr>
                          <th className="p-2.5 text-center w-8">No</th>
                          <th className="p-2.5 text-left w-36">ID Form Alter</th>
                          <th className="p-2.5 text-left">SKU & Nama Produk Pakaian</th>
                          <th className="p-2.5 text-center w-16">Size</th>
                          <th className="p-2.5 text-center w-12">Qty</th>
                          <th className="p-2.5 text-left min-w-[220px]">Instruksi Pengerjaan Penjahit</th>
                          <th className="p-2.5 text-center w-14">Paraf</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {alterItems.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="p-4 text-center text-slate-400">
                              Tidak ada item yang memerlukan alterasi pada pesanan ini.
                            </td>
                          </tr>
                        ) : (
                          alterItems.map((item, itIdx) => {
                            const summary = getItemAlterationSummary(order, item);
                            const alterId = summary.idFormAlter || (isAr ? order.no_pesanan : 'ALT-AUTO');
                            const instruction = summary.combinedInstruction || '-';
                            const itemPhotos =
                              summary.itemPhotos.length > 0
                                ? summary.itemPhotos
                                : alterItems.length === 1
                                ? getOrderAlterationPhotos(order)
                                : summary.allPhotos;

                            return (
                              <tr key={itIdx} className="bg-white">
                                <td className="p-2.5 text-center font-bold text-slate-500 align-top">
                                  {itIdx + 1}
                                </td>
                                <td className="p-2.5 font-mono font-black text-rose-700 align-top">
                                  <div className="bg-rose-50 px-2 py-1 rounded border border-rose-200 inline-block text-[11px]">
                                    {alterId}
                                  </div>
                                  <div className="text-[9px] font-sans font-bold uppercase text-slate-600 mt-1">
                                    {summary.layananLabel}
                                  </div>
                                </td>
                                <td className="p-2.5 align-top">
                                  <div className="font-bold text-slate-900">{item.nama_produk}</div>
                                  <div className="font-mono text-[10px] text-slate-500 mt-0.5">SKU: {item.sku || '-'}</div>
                                </td>
                                <td className="p-2.5 text-center font-bold text-slate-800 align-top">
                                  <span className="bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                    {item.size || '-'}
                                  </span>
                                </td>
                                <td className="p-2.5 text-center font-extrabold text-slate-900 text-sm align-top">
                                  {item.qty || 1}
                                </td>
                                <td className="p-2.5 align-top">
                                  <div className="p-2 rounded-lg bg-amber-50/90 border border-amber-300 text-amber-950 font-bold text-xs leading-relaxed whitespace-pre-wrap">
                                    ✂️ {instruction}
                                  </div>
                                  {itemPhotos.length > 0 && (
                                    <div className="mt-2 pt-2 border-t border-slate-200">
                                      <div className="text-[10px] font-bold text-slate-600 mb-1">
                                        Foto Panduan Store ({itemPhotos.length} Foto):
                                      </div>
                                      <div className="flex items-center gap-2 flex-wrap">
                                        {itemPhotos.map((fUrl, fIdx) => (
                                          <img
                                            key={fIdx}
                                            src={getHighResPhotoUrl(fUrl)}
                                            alt="Panduan Alterasi"
                                            className="w-20 h-20 object-cover rounded border border-slate-300 shadow-2xs"
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </td>
                                <td className="p-2.5 text-center align-top">
                                  <div className="w-8 h-8 border-2 border-slate-400 rounded-md mx-auto" />
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Verification Signatures */}
                  <div className="grid grid-cols-4 gap-4 pt-4 border-t-2 border-slate-300 text-center text-xs">
                    <div>
                      <div className="text-[10px] font-bold text-slate-500 uppercase">1. Diajukan Oleh</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">Store / Admin</div>
                      <div className="h-14"></div>
                      <div className="border-t border-slate-400 font-bold text-slate-800 pt-1">
                        ({order.pic_store || session?.name || 'PIC Store'})
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold text-slate-500 uppercase">2. Diterima Penjahit</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">Tgl Masuk: ___/___</div>
                      <div className="h-14"></div>
                      <div className="border-t border-slate-400 font-bold text-slate-800 pt-1">
                        (&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold text-slate-500 uppercase">3. Selesai Dijahit</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">Tgl Selesai: ___/___</div>
                      <div className="h-14"></div>
                      <div className="border-t border-slate-400 font-bold text-slate-800 pt-1">
                        (&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold text-slate-500 uppercase">4. QC & Siap Packing</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">Checker QC</div>
                      <div className="h-14"></div>
                      <div className="border-t border-slate-400 font-bold text-slate-800 pt-1">
                        (&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          ) : printPayload.mode === 'CHECKLIST_A4' ? (
            // Format A4 #1: LEMBAR CEKLIS PESANAN ADMIN (Urut #1..#N per Kurir, mencakup Item Gudang + Item Store + Alterasi)
            (() => {
              const printStockMap = printPayload.stockMapOverride || stockMap;
              const plannedList = printPayload.plannedOrders || [];
              const seqDateStr = printPayload.seqDate || getManualDefaultSeqDate().recommendedDate;
              const todayStr = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
              const operatorName = session?.name || getUserPersonName(session?.username) || 'Admin Gudang';

              // Kelompokkan per courierGroup agar rapi seperti Marketplace
              const grouped = new Map<ManualCourierGroup, ManualPlannedOrderWithSeq[]>();
              plannedList.forEach((p) => {
                const g = p.courierGroup || classifyManualCourierGroup(p.order);
                if (!grouped.has(g)) grouped.set(g, []);
                grouped.get(g)!.push(p);
              });

              const totalOrders = plannedList.length;
              const totalPcs = plannedList.reduce((acc, p) => {
                const items = ensureOrderItems(p.order).filter(
                  (it) => it.item_status !== 'sold_out' && it.item_status !== 'cancelled'
                );
                return acc + items.reduce((s, it) => s + (Number(it.qty) || 1), 0);
              }, 0);

              return (
                <div className="bg-white w-full text-black p-2 max-w-[850px] mx-auto text-[9.5px]">
                  {/* Header Lembar Ceklis Admin A4 */}
                  <div className="border-b-2 border-black pb-2 mb-3 flex justify-between items-start">
                    <div>
                      <h1 className="text-base font-black tracking-tight uppercase">
                        LEMBAR CEKLIS PESANAN MANUAL SHIPMENT (ADMIN &amp; QC PACKING)
                      </h1>
                      <div className="text-[10px] text-gray-700 mt-0.5">
                        Format A4 #1 • Urut berdasarkan <b>#No. Urut Harian ({seqDateStr})</b> • Mencakup Item Gudang &amp; Item Store
                      </div>
                    </div>
                    <div className="text-right text-[9.5px] font-mono">
                      <div><b>Tgl Urut:</b> {seqDateStr}</div>
                      <div><b>Tgl Cetak:</b> {todayStr}</div>
                      <div><b>Operator:</b> {operatorName}</div>
                    </div>
                  </div>

                  {/* Ringkasan */}
                  <div className="flex justify-between items-center text-[10px] mb-3 bg-gray-100 p-2 border border-gray-300 rounded font-mono">
                    <div><b>Total Pesanan:</b> {totalOrders} Pesanan</div>
                    <div><b>Total Fisik:</b> {totalPcs} Pcs</div>
                    <div><b>Rentang #Urut:</b> #{plannedList[0]?.seqNo || 1} – #{plannedList[plannedList.length - 1]?.seqNo || totalOrders}</div>
                    <div><b>Paraf Admin QC:</b> ________________</div>
                  </div>

                  {Array.from(grouped.entries()).map(([group, groupOrders], gIdx) => {
                    const batchIds = Array.from(
                      new Set(groupOrders.map((p) => p.batchId || p.order.batch_id).filter(Boolean))
                    ).join(', ');
                    return (
                      <div key={group} className={gIdx > 0 ? 'mt-4' : ''}>
                        <div className="bg-black text-white px-2.5 py-1 text-[10px] font-black uppercase flex justify-between items-center">
                          <span>
                            KELOMPOK PENGIRIMAN: {MANUAL_COURIER_GROUP_LABELS[group]} ({groupOrders.length} PESANAN)
                          </span>
                          <span className="font-mono text-[9.5px]">
                            BATCH: {batchIds || '-'} • #{groupOrders[0]?.seqNo}–#{groupOrders[groupOrders.length - 1]?.seqNo}
                          </span>
                        </div>

                        <table className="w-full border-collapse text-[9px]">
                          <thead>
                            <tr className="bg-gray-200">
                              <th className="border border-black p-1 text-center font-black w-[6%]">#Urut</th>
                              <th className="border border-black p-1 text-left font-black w-[16%]">No. Pesanan &amp; Store</th>
                              <th className="border border-black p-1 text-left font-black w-[13%]">Kurir / Resi / SJ</th>
                              <th className="border border-black p-1 text-left font-black w-[14%]">Customer</th>
                              <th className="border border-black p-1 text-left font-black w-[13%]">SKU</th>
                              <th className="border border-black p-1 text-left font-black w-[22%]">Nama Produk &amp; Size</th>
                              <th className="border border-black p-1 text-center font-black w-[4%]">Qty</th>
                              <th className="border border-black p-1 text-center font-black w-[8%]">Sumber / Rak</th>
                              <th className="border border-black p-1 text-center font-black w-[4%]">Cek</th>
                            </tr>
                          </thead>
                          <tbody>
                            {groupOrders.map((planned) => {
                              const order = planned.order;
                              const items = ensureOrderItems(order);
                              const rowCount = Math.max(1, items.length);
                              const existingSj = items.map((it) => getValidItemSjDealpos(order, it)).find(Boolean) || '';

                              return items.map((item, itemIdx) => {
                                const cleanSku = (item.sku || '').trim().toUpperCase();
                                const lookup = lookupProductBySku(cleanSku, productCatalog, item.nama_produk, item.size);
                                const cleanName = lookup && lookup.found ? lookup.nama_produk : item.nama_produk || cleanSku;
                                const cleanSize =
                                  lookup && lookup.found
                                    ? lookup.size || '-'
                                    : !isCorruptedColorCodeSize(cleanSku, item.size) && item.size && item.size !== 'Default'
                                    ? item.size
                                    : '-';
                                const isSold = item.item_status === 'sold_out' || item.item_status === 'cancelled';
                                const isStore = isStoreFulfilledItem(order, item);
                                const avail = printStockMap.get(cleanSku);

                                return (
                                  <tr key={`${order.no_pesanan}-${itemIdx}`} className={isSold ? 'opacity-50 line-through' : ''}>
                                    {itemIdx === 0 && (
                                      <>
                                        <td rowSpan={rowCount} className="border border-black p-1 text-center align-top font-mono font-black text-[11px] bg-gray-50">
                                          #{planned.seqNo}
                                        </td>
                                        <td rowSpan={rowCount} className="border border-black p-1 align-top">
                                          <div className="font-mono font-black text-[9.5px]">{order.no_pesanan}</div>
                                          <div className="font-bold text-[8.5px] text-gray-800">{order.nama_pengirim}</div>
                                          {order.pic_store && <div className="text-[8px] text-gray-600">PIC: {order.pic_store}</div>}
                                        </td>
                                        <td rowSpan={rowCount} className="border border-black p-1 align-top">
                                          <div className="font-bold text-[8.5px]">{order.jasa_kirim || '-'}</div>
                                          {order.no_resi && <div className="font-mono text-[8px]">Resi: {order.no_resi}</div>}
                                          {existingSj && <div className="font-mono text-[8px]">SJ: {existingSj}</div>}
                                        </td>
                                        <td rowSpan={rowCount} className="border border-black p-1 align-top">
                                          <div className="font-bold text-[9px]">{order.nama_tujuan}</div>
                                          {order.no_telp_tujuan && <div className="font-mono text-[8px] text-gray-700">{order.no_telp_tujuan}</div>}
                                        </td>
                                      </>
                                    )}
                                    <td className="border border-black p-1 align-top font-mono font-bold text-[8.5px]">
                                      {cleanSku || '-'}
                                    </td>
                                    <td className="border border-black p-1 align-top">
                                      <div className="font-semibold text-[8.5px] leading-snug">
                                        {cleanName} {cleanSize && cleanSize !== '-' ? `(${cleanSize})` : ''}
                                      </div>
                                      {(() => {
                                        const summary = getItemAlterationSummary(order, item);
                                        if (!summary.isAlter) return null;
                                        return (
                                          <div className="text-[8px] font-bold text-rose-900 bg-rose-50 border border-rose-300 rounded px-1 py-0.5 mt-0.5 leading-snug whitespace-pre-wrap">
                                            ✂️ {summary.layananLabel} [{summary.idFormAlter || 'ALT'}]: {summary.combinedInstruction || 'Sesuai form alter'}
                                          </div>
                                        );
                                      })()}
                                      {isSold && <div className="text-[8px] font-black text-red-700">[SOLD OUT]</div>}
                                    </td>
                                    <td className="border border-black p-1 text-center align-top font-mono font-black text-[10px]">
                                      {isSold ? 0 : item.qty || 1}
                                    </td>
                                    <td className="border border-black p-1 text-center align-top font-mono text-[8.5px]">
                                      {isStore ? (
                                        <div>
                                          <div className="font-black text-blue-900 uppercase">
                                            STORE: {getStoreCode(item.fulfillment || '') || item.fulfillment}
                                          </div>
                                          <div className="text-[7.5px]">
                                            {isStoreItemReceived(order, item) ? '✓ Terima WH' : '⏳ Kirim WH'}
                                          </div>
                                        </div>
                                      ) : (() => {
                                        const reqQty = isSold ? 0 : (Number(item.qty) || 1);
                                        const storeFallback =
                                          !isSold && avail && avail.warehouseTotalQty < reqQty && avail.storeStocks.length > 0
                                            ? `Store: ${avail.storeStocks.map((s) => `${s.store} [${s.qty}]`).join(', ')}`
                                            : '';
                                        return (
                                          <>
                                            {avail && avail.locations.length > 0 ? (
                                              <div className="font-black">
                                                {avail.locations.map((l) => `${l.lokasi}[${l.qty}]`).join(', ')}
                                              </div>
                                            ) : (
                                              <div
                                                style={
                                                  isKosongOrEmptyLocation(item.lokasi)
                                                    ? { color: '#dc2626', fontWeight: 700, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }
                                                    : undefined
                                                }
                                              >
                                                {isKosongOrEmptyLocation(item.lokasi) ? 'KOSONG' : item.lokasi}
                                              </div>
                                            )}
                                            {storeFallback && (
                                              <div
                                                className="text-[7.5px] font-bold mt-0.5 leading-tight"
                                                style={{ color: '#dc2626', fontWeight: 700, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                                              >
                                                {storeFallback}
                                              </div>
                                            )}
                                          </>
                                        );
                                      })()}
                                    </td>
                                    <td className="border border-black p-1 text-center align-middle">
                                      <div className="w-3.5 h-3.5 border border-black mx-auto" />
                                    </td>
                                  </tr>
                                );
                              });
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })}
                </div>
              );
            })()
          ) : printPayload.mode === 'PICKING_SJ_A4' ? (
            // Format A4 #2 (Opsional): SURAT JALAN (SJ) PICKING LIST GUDANG ber-QR #OUT [invoice_picking]
            // Hanya memuat item fulfillment Gudang/Marketplace yang diurutkan per Lokasi Rak Prioritas (A001 -> D100 -> Kolian -> Blok F)
            (printPayload.blocks || []).map((block, bIdx) => {
              const printStockMap =
                printPayload.stockMapByBatch?.get(block.batchNoSj) || printPayload.stockMapOverride || stockMap;
              const invCode =
                printPayload.invoiceMap?.get(block.courierGroup) ||
                printPayload.invoiceMap?.get(block.batchNoSj) ||
                block.plannedInvoice ||
                block.batchNoSj;
              const qrDataUrl = printPayload.qrMap[block.courierGroup] || '';
              const todayStr = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
              const operatorName = session?.name || getUserPersonName(session?.username) || 'Admin Gudang';
              const sortedItems = sortManualPickingItemsByLocation(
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
                          SURAT JALAN (SJ) PICKING GUDANG
                        </span>
                        <span className="font-mono font-black text-xs border border-black px-2 py-0.5">
                          {MANUAL_COURIER_GROUP_LABELS[block.courierGroup]}
                        </span>
                      </div>
                      <h1 className="text-base font-black tracking-tight uppercase mt-1 font-mono">
                        INVOICE PICKING: {invCode}
                      </h1>
                      <div className="text-[9.5px] text-gray-700 mt-0.5">
                        Batch: <b className="font-mono">{block.batchNoSj}</b> • No. Urut Pesanan:{' '}
                        <b className="font-mono">
                          #{block.seqStart}
                          {block.seqEnd !== block.seqStart ? `–#${block.seqEnd}` : ''}
                        </b>{' '}
                        • Tgl Cetak: {todayStr}
                      </div>
                      <div className="text-[9px] text-gray-600 mt-0.5">
                        *Hanya mencantumkan item fulfillment <b>Gudang / Marketplace</b> (diurutkan per Lokasi Rak Prioritas). Scan QR di kanan atas untuk korelasi <b>#OUT {invCode}</b>.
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

                  {/* Summary Info */}
                  <div className="flex justify-between items-center text-[10px] mb-2.5 bg-gray-100 p-2 border border-gray-300 rounded font-mono">
                    <div><b>Pesanan Gudang:</b> {block.plannedOrders.length} Order</div>
                    <div><b>Total SKU Unik:</b> {sortedItems.length} SKU</div>
                    <div><b>Total Picking:</b> {totalPcs} Pcs</div>
                    <div><b>Admin:</b> {operatorName}</div>
                    <div><b>Picker:</b> ________________</div>
                  </div>

                  {/* Tabel Picking Teragregasi per Lokasi Rak */}
                  <table className="w-full border-collapse text-[9.5px]">
                    <thead>
                      <tr className="bg-gray-200">
                        <th className="border border-black p-1.5 text-center font-black w-[5%]">No</th>
                        <th className="border border-black p-1.5 text-left font-black w-[20%]">Lokasi Rak (Stok)</th>
                        <th className="border border-black p-1.5 text-left font-black w-[16%]">SKU</th>
                        <th className="border border-black p-1.5 text-left font-black w-[28%]">Nama Produk &amp; Size</th>
                        <th className="border border-black p-1.5 text-center font-black w-[7%]">Qty</th>
                        <th className="border border-black p-1.5 text-left font-black w-[18%]">Ref #Urut &amp; Order</th>
                        <th className="border border-black p-1.5 text-center font-black w-[6%]">Pick</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedItems.map((it, idx) => {
                        const avail = printStockMap.get(it.sku);
                        const lokasiString =
                          avail && avail.locations.length > 0
                            ? avail.locations.map((l) => `${l.lokasi} [${l.qty}]`).join(', ')
                            : avail?.primaryLokasi || 'KOSONG';
                        const storeFallback =
                          avail && avail.warehouseTotalQty < it.qty_req && avail.storeStocks.length > 0
                            ? `Store: ${avail.storeStocks.map((s) => `${s.store} [${s.qty}]`).join(', ')}`
                            : '';
                        return (
                          <tr key={`${it.sku}-${idx}`}>
                            <td className="border border-black p-1.5 text-center font-mono font-bold">
                              {idx + 1}
                            </td>
                            <td className="border border-black p-1.5 font-mono font-black text-[10px] bg-gray-50">
                              <div
                                style={
                                  isKosongOrEmptyLocation(lokasiString)
                                    ? { color: '#dc2626', fontWeight: 700, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }
                                    : undefined
                                }
                              >
                                {isKosongOrEmptyLocation(lokasiString) ? 'KOSONG' : lokasiString}
                              </div>
                              {storeFallback && (
                                <div
                                  className="text-[8px] font-bold mt-0.5 leading-tight"
                                  style={{ color: '#dc2626', fontWeight: 700, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                                >
                                  {storeFallback}
                                </div>
                              )}
                            </td>
                            <td className="border border-black p-1.5 font-mono font-black text-[10px]">
                              {it.sku}
                            </td>
                            <td className="border border-black p-1.5">
                              <div className="font-bold text-[9.5px] leading-snug">{it.nama_produk}</div>
                              {it.size && it.size !== '-' && (
                                <div className="text-[8.5px] text-gray-700 font-mono">Size: <b>{it.size}</b></div>
                              )}
                              {it.alterNotes && it.alterNotes.length > 0 && (
                                <div className="mt-1 space-y-0.5">
                                  {it.alterNotes.map((an, anIdx) => (
                                    <div
                                      key={anIdx}
                                      className="text-[8px] font-bold text-rose-900 bg-rose-50 border border-rose-400 rounded px-1.5 py-0.5 leading-snug whitespace-pre-wrap"
                                    >
                                      ✂️ WAJIB {an.layananLabel.toUpperCase()} (#{an.seqNo} · {an.qty} pcs → Meja Penjahit)
                                      {an.idFormAlter ? ` [${an.idFormAlter}]` : ''}: {an.instruction}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="border border-black p-1.5 text-center font-mono font-black text-xs">
                              {it.qty_req}
                            </td>
                            <td className="border border-black p-1.5 font-mono text-[8.5px]">
                              <div className="font-black">
                                {it.orderSeqNos.map((n) => `#${n}`).join(', ')}
                              </div>
                              {it.orderNos.length > 0 && (
                                <div className="text-[8px] text-gray-600 truncate">
                                  {it.orderNos.join(', ')}
                                </div>
                              )}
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
            })
          ) : (
            // Massal Multi-Order / Multi-Batch Picking List A4 (Prinsip Manual/Alter + Penanda Batch + QR #OUT per Batch)
            (() => {
              const todayStr = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
              const operatorName = session?.name || getUserPersonName(session?.username) || 'Petugas Gudang';
              const batchGroupsToRender =
                printPayload.pickingBatchGroups && printPayload.pickingBatchGroups.length > 0
                  ? printPayload.pickingBatchGroups
                  : [
                      {
                        batchNoSj: printPayload.orders[0]?.batch_id || 'MANUAL-BATCH',
                        courierLabel: MANUAL_COURIER_GROUP_LABELS[classifyManualCourierGroup(printPayload.orders[0])],
                        seqStart: printPayload.orders[0]?.daily_seq_no || 1,
                        seqEnd: printPayload.orders[printPayload.orders.length - 1]?.daily_seq_no || printPayload.orders.length,
                        invoicePicking: printPayload.pickingInvoice,
                        qrDataUrl: printPayload.pickingQrDataUrl,
                        orders: printPayload.orders,
                      },
                    ];

              return batchGroupsToRender.map((grp, gIdx) => {
                const totalOrders = grp.orders.length;
                const totalAllQty = grp.orders.reduce((acc, o) => {
                  const items = ensureOrderItems(o);
                  return acc + items.reduce((q, it) => q + (Number(it.qty) || 0), 0);
                }, 0);

                return (
                  <div
                    key={`${grp.batchNoSj}-${gIdx}`}
                    className="page-break bg-white w-full text-black p-2 max-w-[850px] mx-auto text-[9.5px]"
                    style={{
                      pageBreakAfter: gIdx < batchGroupsToRender.length - 1 ? 'always' : 'auto',
                      breakAfter: gIdx < batchGroupsToRender.length - 1 ? 'page' : 'auto',
                    }}
                  >
                    {/* Print Header dengan Batch Penanda & QR #OUT [invoice_picking] */}
                    <div className="border-b-2 border-black pb-2 mb-3">
                      <div className="flex justify-between items-start gap-4">
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h1 className="text-base font-black tracking-tight uppercase">
                              SURAT JALAN &amp; PICKING LIST MANUAL SHIPMENT
                            </h1>
                            <span className="font-mono font-black text-[10px] border border-black px-1.5 py-0.5 bg-gray-100">
                              {grp.courierLabel}
                            </span>
                          </div>
                          <div className="text-[11px] font-black font-mono mt-0.5 flex flex-wrap items-center gap-3">
                            <span>BATCH: {grp.batchNoSj}</span>
                            <span>
                              URUT: #{grp.seqStart}
                              {grp.seqEnd !== grp.seqStart ? `–#${grp.seqEnd}` : ''}
                            </span>
                            {grp.invoicePicking && <span>INVOICE PICKING: {grp.invoicePicking}</span>}
                          </div>
                          <div className="text-[10px] text-gray-700 mt-0.5">
                            WMS Warehouse Management System • Format A4 Portrait • Tgl Cetak: {todayStr}
                          </div>
                          {grp.invoicePicking && (
                            <div className="text-[8.5px] text-gray-600 mt-0.5">
                              Scan QR di kanan atas saat input scan keluar via WA (<b>#OUT {grp.invoicePicking}</b>) agar Tugas Picking App otomatis selesai.
                            </div>
                          )}
                        </div>
                        {grp.qrDataUrl && grp.invoicePicking ? (
                          <div className="border-2 border-black p-1.5 flex flex-col items-center justify-center shrink-0 bg-white w-[125px]">
                            <img
                              src={grp.qrDataUrl}
                              alt={`#OUT ${grp.invoicePicking}`}
                              className="w-[84px] h-[84px] object-contain block"
                            />
                            <div className="text-[7.5px] font-bold uppercase text-gray-600 mt-0.5">Scan WA:</div>
                            <div className="text-[8.5px] font-mono font-black text-center leading-tight break-all">
                              #OUT {grp.invoicePicking}
                            </div>
                          </div>
                        ) : (
                          <div className="text-right text-[10px] font-mono">
                            <div><b>Tgl Cetak:</b> {todayStr}</div>
                            <div><b>Batch:</b> {grp.batchNoSj}</div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Summary Info */}
                    <div className="flex justify-between items-center text-[10px] mb-3 bg-gray-100 p-2 border border-gray-300 rounded">
                      <div><b>Total Pesanan:</b> {totalOrders} Pesanan</div>
                      <div><b>Total Barang:</b> {totalAllQty} Pcs</div>
                      <div><b>Petugas Picking:</b> {operatorName}</div>
                      <div><b>Petugas QC / Packing:</b> ____________________</div>
                    </div>

                    {/* Orders Table */}
                    <table className="w-full border-collapse text-[9.5px]">
                      <thead>
                        <tr className="bg-gray-200">
                          <th className="border border-black p-1 text-center font-black w-[5%]">No / Urut</th>
                          <th className="border border-black p-1 text-center font-black w-[15%]">No. Pesanan &amp; Resi</th>
                          <th className="border border-black p-1 text-center font-black w-[12%]">Opsi Pengiriman</th>
                          <th className="border border-black p-1 text-center font-black w-[15%]">Nama Penerima &amp; HP</th>
                          <th className="border border-black p-1 text-center font-black w-[10%]">Lokasi Rak</th>
                          <th className="border border-black p-1 text-left font-black w-[24%]">SKU &amp; Nama Barang</th>
                          <th className="border border-black p-1 text-center font-black w-[5%]">Qty</th>
                          <th className="border border-black p-1 text-center font-black w-[4%]">Pick</th>
                          <th className="border border-black p-1 text-left font-black w-[10%]">Catatan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grp.orders.map((order, orderIdx) => {
                          const items = ensureOrderItems(order);
                          const rowCount = items.length || 1;

                          return items.map((item, itemIdx) => (
                            <tr key={`${order.no_pesanan}-${itemIdx}`}>
                              {/* Order-level merged columns */}
                              {itemIdx === 0 && (
                                <>
                                  <td rowSpan={rowCount} className="border border-black p-1 text-center align-middle font-mono">
                                    <div className="font-black text-[10.5px]">
                                      {order.daily_seq_no ? `#${order.daily_seq_no}` : orderIdx + 1}
                                    </div>
                                    {order.daily_seq_no && (
                                      <div className="text-[7.5px] text-gray-600">({orderIdx + 1})</div>
                                    )}
                                  </td>
                                  <td rowSpan={rowCount} className="border border-black p-1 text-center align-middle font-mono">
                                    <div className="font-black text-[10px]">{order.no_pesanan}</div>
                                    {order.batch_id && (
                                      <div className="text-[7.5px] font-bold text-gray-700 mt-0.5">{order.batch_id}</div>
                                    )}
                                    {order.no_resi && <div className="text-[8.5px] text-gray-700 mt-0.5">{order.no_resi}</div>}
                                  </td>
                                  <td rowSpan={rowCount} className="border border-black p-1 text-center align-middle font-bold text-[9px]">
                                    {order.jasa_kirim || '-'}
                                    {order.no_transaksi_pengirim && order.no_transaksi_pengirim.length > 0 && (
                                      <div className="text-[8px] text-gray-600 mt-0.5">
                                        DealPOS: {order.no_transaksi_pengirim.join(', ')}
                                      </div>
                                    )}
                                  </td>
                                  <td rowSpan={rowCount} className="border border-black p-1 align-middle">
                                    <div className="font-bold">{order.nama_tujuan}</div>
                                    {order.no_telp_tujuan && <div className="font-mono text-[8.5px] text-gray-700">{order.no_telp_tujuan}</div>}
                                  </td>
                                </>
                              )}

                              {/* Item-level Lokasi Rak */}
                              <td className="border border-black p-1 text-center align-middle font-black text-[10px] bg-gray-50">
                                {(() => {
                                  const ful = (item.fulfillment || (item as any).toko_asal || (item as any).store_name || '').trim();
                                  const fulLower = ful.toLowerCase();
                                  const isStoreFulfillment = ful &&
                                    !fulLower.includes('marketplace') &&
                                    !fulLower.includes('gudang') &&
                                    !fulLower.includes('warehouse');

                                  if (isStoreFulfillment) {
                                    const code = getStoreCode(ful) || ful;
                                    return (
                                      <span className="text-blue-900 font-black uppercase text-[10px]">
                                        {code}
                                      </span>
                                    );
                                  }
                                  const cleanSku = String(item.sku || '').trim().toUpperCase();
                                  const avail = stockMap.get(cleanSku);
                                  const reqQty = Number(item.qty) || 1;
                                  const storeFallback =
                                    avail && avail.warehouseTotalQty < reqQty && avail.storeStocks.length > 0
                                      ? `Store: ${avail.storeStocks.map((s) => `${s.store} [${s.qty}]`).join(', ')}`
                                      : '';
                                  const locDisplay =
                                    item.lokasi ||
                                    (avail && avail.locations.length > 0
                                      ? avail.locations.map((l) => `${l.lokasi}[${l.qty}]`).join(', ')
                                      : '-');
                                  const isLocKosong = isKosongOrEmptyLocation(locDisplay);
                                  return (
                                    <>
                                      <div
                                        style={
                                          isLocKosong
                                            ? { color: '#dc2626', fontWeight: 700, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }
                                            : undefined
                                        }
                                      >
                                        {isLocKosong ? 'KOSONG' : locDisplay}
                                      </div>
                                      {storeFallback && (
                                        <div
                                          className="text-[7.5px] font-bold mt-0.5 leading-tight"
                                          style={{ color: '#dc2626', fontWeight: 700, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
                                        >
                                          {storeFallback}
                                        </div>
                                      )}
                                    </>
                                  );
                                })()}
                              </td>

                              {/* Item SKU & Nama */}
                              <td className="border border-black p-1 align-middle">
                                <div className="font-black text-[9.5px]">{item.sku}</div>
                                <div className="text-gray-800 text-[8.5px]">{item.nama_produk}</div>
                                {item.size && (
                                  <div className="text-gray-600 italic text-[8px]">Var: {item.size}</div>
                                )}
                                {(() => {
                                  const ful = (item.fulfillment || '').trim();
                                  const isStore = ful && !ful.toLowerCase().includes('marketplace') && !ful.toLowerCase().includes('gudang') && !ful.toLowerCase().includes('warehouse');
                                  if (isStore) {
                                    return (
                                      <div className="text-blue-700 font-bold text-[8px] mt-0.5">
                                        Fulfill: {ful}
                                      </div>
                                    );
                                  }
                                  return null;
                                })()}
                                {(() => {
                                  const summary = getItemAlterationSummary(order, item);
                                  if (!summary.isAlter) return null;
                                  return (
                                    <div className="mt-1 p-1 rounded border border-rose-500 bg-rose-50 text-rose-950 text-[8px] leading-snug">
                                      <div className="font-black uppercase">
                                        ✂️ WAJIB {summary.layananLabel} {summary.idFormAlter ? `[${summary.idFormAlter}]` : ''} → MEJA PENJAHIT
                                      </div>
                                      {summary.combinedInstruction && (
                                        <div className="font-semibold text-black mt-0.5 whitespace-pre-wrap">
                                          {summary.combinedInstruction}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>

                              {/* Qty */}
                              <td className="border border-black p-1 text-center align-middle font-black text-[11px]">
                                {item.qty}
                              </td>

                              {/* Checkbox */}
                              <td className="border border-black p-1 align-middle text-center">
                                <div className="w-3.5 h-3.5 border border-black mx-auto"></div>
                              </td>

                              {/* Catatan / Keterangan */}
                              <td className="border border-black p-1 text-[8px] align-middle">
                                {(() => {
                                  const summary = getItemAlterationSummary(order, item);
                                  const parts: string[] = [];
                                  if (itemIdx === 0 && order.notes_paket) parts.push(order.notes_paket);
                                  if (summary.isAlter && summary.combinedInstruction) {
                                    parts.push(`[${summary.layananLabel}] ${summary.combinedInstruction}`);
                                  }
                                  return parts.length > 0 ? (
                                    <div className="whitespace-pre-wrap leading-snug">{parts.join('\n')}</div>
                                  ) : (
                                    ''
                                  );
                                })()}
                              </td>
                            </tr>
                          ));
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              });
            })()
          )}
        </div>
        </>
      )}

      {/* Modal Proses Batch, Lembar Ceklis Admin A4 & Kirim Tugas Picking (Marketplace-Style) */}
      {processBatchOrders && (
        <ManualProcessBatchModal
          onClose={() => setProcessBatchOrders(null)}
          selectedOrders={processBatchOrders}
          allOrders={orders}
          stockMap={stockMap}
          onStockMapUpdated={setStockMap}
          productCatalog={productCatalog}
          actor={session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang'}
          onShowToast={onShowToast}
          onPrintChecklist={(plannedOrders, seqDate, freshMap) => {
            void handlePrintChecklistA4(plannedOrders, seqDate, freshMap);
          }}
          onPrintPickingSj={(blocks, invoiceMap, freshMap) => {
            void handlePrintPickingSjA4(blocks, invoiceMap, Boolean(freshMap), freshMap);
          }}
          onCommitted={async (committedOrders) => {
            setSelectedOrders(new Set());
            await loadOrders(true);
            const allMovedToDiproses =
              Array.isArray(committedOrders) &&
              committedOrders.length > 0 &&
              committedOrders.every((o) => o.status === 'diproses' || o.status === 'dikirim' || o.status === 'selesai');
            if (allMovedToDiproses) {
              setStageTab('diproses');
            }
          }}
        />
      )}

      {/* Modal Cetak Ulang Multi-Batch (Lembar Ceklis Admin A4 & SJ Picking A4 ber-QR #OUT) */}
      {reprintModalMode && (
        <ManualReprintBatchModal
          mode={reprintModalMode}
          orders={scopedOrders}
          onClose={() => setReprintModalMode(null)}
          onConfirmPrint={(targetOrders, _mode, locationMode) => {
            const modeToRun = reprintModalMode;
            setReprintModalMode(null);
            void handleReprintFromModal(targetOrders, modeToRun, locationMode || 'locked');
          }}
        />
      )}


      {/* Modal Update Resi Massal */}
      <BulkUpdateResiModal
        isOpen={isBulkResiModalOpen}
        onClose={() => setIsBulkResiModalOpen(false)}
        orders={orders}
        onSuccess={(_, updatedEntries) => {
          if (updatedEntries && updatedEntries.length > 0) {
            const actorName = session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang';
            void notifyBulkResiUpdatedToChat(updatedEntries, actorName);
          }
          loadOrders();
        }}
        onShowToast={onShowToast}
      />

      {/* Modal Input No. SJ DealPOS Massal (Produk Fulfillment Marketplace / Gudang) */}
      <BulkUpdateSjModal
        isOpen={isBulkSjModalOpen}
        onClose={() => setIsBulkSjModalOpen(false)}
        orders={orders}
        productCatalog={productCatalog}
        operatorName={session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang'}
        getValidItemSjDealpos={getValidItemSjDealpos}
        onSuccess={(_, updatedEntries) => {
          if (updatedEntries && updatedEntries.length > 0) {
            const actorName = session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang';
            void notifyBulkSjMarketplaceUpdatedToChat(updatedEntries, actorName);
          }
          loadOrders();
        }}
        onShowToast={onShowToast}
      />

      {/* Modal Kamera Alterasi Store */}
      <AlterationCameraModal
        isOpen={!!cameraModalItem}
        onClose={() => setCameraModalItem(null)}
        itemTitle={cameraModalItem?.nama_produk}
        idFormAlter={cameraModalItem?.id_form_alter}
        onPhotoUploaded={(gdriveUrl) => {
          if (cameraModalItem) {
            handleCameraPhotoUploaded(cameraModalItem.id, gdriveUrl);
          }
        }}
      />

      {/* Modal Lightbox Foto Full Resolution */}
      <PhotoLightboxModal
        photoUrl={previewPhotoUrl}
        photos={previewPhotoGallery}
        onClose={() => {
          setPreviewPhotoUrl(null);
          setPreviewPhotoGallery([]);
        }}
        title="Dokumentasi Foto Fisik Alterasi & Repair"
      />

      {/* Modal Pembatalan Pesanan (Simpan Histori & Alasan) */}
      <CancelOrderModal
        isOpen={!!cancelModalOrder}
        order={cancelModalOrder}
        onClose={() => setCancelModalOrder(null)}
        onConfirmCancel={handleConfirmCancelOrder}
        isSubmitting={isSubmittingCancel}
      />

      {/* Modal Pusat Bantuan Store (FAQ & Tanya Jawab Alur) */}
      <StoreHelpModal
        isOpen={isStoreHelpOpen}
        onClose={() => setIsStoreHelpOpen(false)}
        session={session}
        onShowToast={onShowToast}
      />

      {/* Modal Hub Superadmin (Eskalasi, Salin Prompt Developer, FAQ Sync) */}
      {userIsAdmin && (
        <SuperadminKnowledgeHubModal
          isOpen={isSuperadminHubOpen}
          onClose={() => setIsSuperadminHubOpen(false)}
          session={session}
          onShowToast={onShowToast}
          onTicketsUpdated={refreshUnansweredCount}
        />
      )}

      {/* Unified Order Action Sheet (Native Bottom Sheet on Mobile, Clean Modal on Desktop) */}
      {(() => {
        if (!actionSheetOrder) return null;
        const badgeInfo = getOrderStatusBadgeInfo(actionSheetOrder);
        const mktItems = (actionSheetOrder.items || []).filter(isMarketplaceFulfillmentItem);
        const existingSj = mktItems.map((it) => getValidItemSjDealpos(actionSheetOrder, it)).find(Boolean) || '';
        return (
          <OrderActionSheet
            order={actionSheetOrder}
            onClose={() => setActionSheetOrder(null)}
            userIsAdmin={userIsAdmin}
            isStoreUser={isStoreUser}
            isSendingPickingWa={isSendingPickingWa}
            statusLabel={badgeInfo.label}
            statusBadgeClass={badgeInfo.badgeClass}
            hasAlterItems={hasRealAlterItems(actionSheetOrder)}
            eligibleSjStruk={isEligibleForSjStruk(actionSheetOrder)}
            sentToWarehouse={isOrderSentToWarehouse(actionSheetOrder)}
            eligibleKirimKeGudang={isOrderEligibleKirimKeGudang(actionSheetOrder)}
            hasPendingStoreFulfillment={hasPendingStoreFulfillment(actionSheetOrder)}
            isSendingStoreReminder={
              sendingReminderOrderKey === (actionSheetOrder.no_pesanan || (actionSheetOrder as any).id)
            }
            kirimKeStore={isKirimKeStore(actionSheetOrder)}
            hasMarketplaceItems={mktItems.length > 0}
            orderIsSelesai={isOrderSelesai(actionSheetOrder)}
            existingSjDealpos={existingSj}
            isStoreFulfilledItem={isStoreFulfilledItem}
            isStoreItemReceived={isStoreItemReceived}
            onViewDetail={(o) => setSelectedOrderDetails(o)}
            onPrintLabel={(o) => {
              setSelectedOrderDetails(null);
              handlePrintLabel(o);
            }}
            onPrintPicking={(o) => {
              setSelectedOrderDetails(null);
              handlePrintPickingList(o);
            }}
            onSendPickingWaGroup={(o) => handleSendPickingWaGroup(o)}
            onPrintSjStruk={(o) => {
              setSelectedOrderDetails(null);
              setSjAlterModalOrders([o]);
            }}
            onPrintAlterSpkPenjahit={(o) => {
              setSelectedOrderDetails(null);
              handlePrintAlterWorkOrder(o);
            }}
            onPrintAlterSpkGudang={(o) => {
              setSelectedOrderDetails(null);
              setArReceiptOrder(o);
            }}
            onKirimKeGudang={(o) => {
              if (!isStoreUser) return;
              setSelectedOrderDetails(null);
              const storeItems = (o.items || []).filter(
                (it) =>
                  it.fulfillment &&
                  !it.fulfillment.toLowerCase().includes('marketplace') &&
                  !it.fulfillment.toLowerCase().includes('gudang')
              );
              const myStoreItems = userAssignedStore
                ? storeItems.filter((it) => isSameStore(it.fulfillment, userAssignedStore))
                : storeItems;
              setAlterActionData({
                order: o,
                targetItems: myStoreItems.length > 0 ? myStoreItems : o.items || [],
                actionType: 'mark_sent_store',
              });
            }}
            onReceiveAllStoreItems={(o) => void handleReceiveAllStoreItems(o)}
            onSendStoreReminder={(o) => void handleSendStoreReminder(o)}
            onInputSjDealpos={(o) => {
              if (!userIsAdmin) {
                onShowToast('Akses ditolak: Hanya Admin Gudang yang berhak menginput SJ DealPOS.', 'error');
                return;
              }
              setSjModalData({
                order: o,
                noSj: (o.items || []).map((it) => getValidItemSjDealpos(o, it)).find(Boolean) || '',
                applyToAllMarketplace: true,
              });
            }}
            onAturJadwalStore={(o) => {
              if (!userIsAdmin) {
                onShowToast('Akses ditolak: Hanya Admin yang dapat mengatur jadwal kirim ke store.', 'error');
                return;
              }
              handleOpenJadwalModal(o);
            }}
            onUpdateResi={(o) => {
              if (!userIsAdmin) {
                onShowToast('Akses ditolak: Hanya Admin yang dapat memperbarui nomor resi.', 'error');
                return;
              }
              handleUpdateResi(o.no_pesanan!);
            }}
            onMarkDiproses={(o) => {
              if (!userIsAdmin) {
                onShowToast('Akses ditolak: Hanya Admin Gudang yang berhak memproses pesanan.', 'error');
                return;
              }
              updateShipmentStatus(o.no_pesanan!, 'diproses').then((ok) => {
                if (ok) {
                  onShowToast('Status pesanan diubah ke Sedang Diproses', 'success');
                  loadOrders();
                }
              });
            }}
            onWaCustomer={(o) => setWaModalOrder(o)}
            onChatWarehouse={(o) => handleChatWarehouse(o)}
            onNotifLiveChatStore={(o) => handleSendWaStoreNoticeDirect(o)}
            onSendAlterSpkChat={(o) => handleSendAlterWaFonnte(o)}
            onCopyFullSummary={(o) =>
              copyToClipboard(
                formatOrderFullSummary(o),
                'Rincian lengkap pesanan (format WA) berhasil disalin!'
              )
            }
            onEditOrder={(o) => {
              if (!userIsAdmin) {
                onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang memiliki izin mengedit pesanan.', 'error');
                return;
              }
              setSelectedOrderDetails(null);
              handleEdit(o);
              setActiveTab('form');
            }}
            onCancelOrder={(o) => {
              if (!userIsAdmin) {
                onShowToast('Akses ditolak: Pembatalan pesanan hanya dapat dilakukan oleh Admin Gudang / Superadmin.', 'error');
                return;
              }
              setSelectedOrderDetails(null);
              setCancelModalOrder(o);
            }}
            onRestoreCancelledOrder={(o) => {
              if (!userIsAdmin) {
                onShowToast('Akses ditolak: Hanya Admin Gudang / Superadmin yang berhak memulihkan pesanan batal.', 'error');
                return;
              }
              setSelectedOrderDetails(null);
              void handleRestoreCancelledOrder(o);
            }}
            onDeleteOrder={(o) => {
              if (!userIsAdmin) {
                onShowToast('Akses ditolak: Hanya Admin yang dapat menghapus pesanan.', 'error');
                return;
              }
              setSelectedOrderDetails(null);
              handleDelete(o.no_pesanan!);
            }}
            onRequestCancelHelp={() => {
              setSelectedOrderDetails(null);
              setIsStoreHelpOpen(true);
            }}
            onCopyText={(text, label) => copyToClipboard(text, label)}
            onToggleStoreItemReceived={(o, it, idx, received) =>
              handleMarkStoreItemReceived(o, it, idx, received)
            }
            onMarkItemSold={(o, it) => {
              setSoldModalData({
                order: o,
                item: it,
                resolution: 'mark_only',
                note: 'Stok kosong di alokasi DealPOS Marketplace.',
                sendWaToStore: true,
              });
            }}
            onRestoreSoldItem={(o, it) => handleRestoreSoldItem(o, it)}
          />
        );
      })()}
      {canViewPickingObstacles && showObstaclesModal && (
        <OnlinePickingObstaclesModal
          marketplaceLabel="Manual Shipment"
          shortPickAlerts={normalizedManualShortPickAlertsForModal}
          overPickAlerts={stableManualOverPickAlertsForModal}
          wrongSkuAlerts={stableManualWrongSkuAlertsForModal}
          storePriority={manualObstacleStorePriority}
          productCatalog={productCatalog}
          actorName={session?.name || getUserPersonName(session?.username) || session?.username || 'Admin Gudang'}
          obstacleResolutions={pickingProgress.obstacleResolutions}
          onResolutionsChange={handleManualObstacleResolutionsChange}
          onClose={handleCloseManualObstaclesModal}
          onAfterPickingAction={handleAfterManualObstaclePickingAction}
          onShowToast={onShowToast}
        />
      )}
      {duplicateConfirmData && (
        <div
          className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="duplicate-order-modal-title"
        >
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="duplicate-order-modal-title" className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Pesanan Serupa Sudah Ada
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Ditemukan {duplicateConfirmData.matches.length} pesanan aktif dengan customer, produk, atau nomor DealPOS yang sama dalam 3 hari terakhir.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingOrder}
                onClick={() => setDuplicateConfirmData(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto px-4 sm:px-5 py-3 space-y-2.5">
              {duplicateConfirmData.matches.map((match) => {
                const dealposStr = Array.isArray(match.no_transaksi_pengirim)
                  ? match.no_transaksi_pengirim.filter(Boolean).join(', ')
                  : String(match.no_transaksi_pengirim || '').trim();
                const itemsSummary = (match.items || [])
                  .map((it) => `${it.nama_produk || it.sku}${it.size ? ` · ${it.size}` : ''} (x${it.qty || 1})`)
                  .join(', ');
                return (
                  <div
                    key={match.no_pesanan || (match as any).id}
                    className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 px-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        #{match.no_pesanan || '-'}
                      </span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                        {match.status || 'diterima'}
                      </span>
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 mt-1">
                      {match.nama_tujuan || '-'} · {match.no_telp_tujuan || '-'}
                    </div>
                    {dealposStr && (
                      <div className="text-slate-500 dark:text-slate-400 font-mono text-[11px] mt-0.5">
                        DealPOS: {dealposStr}
                      </div>
                    )}
                    {itemsSummary && (
                      <div className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 line-clamp-2">
                        {itemsSummary}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={isSubmittingOrder}
                onClick={() => {
                  setDuplicateConfirmData(null);
                  setActiveTab('rekap');
                }}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Batal &amp; Cek Rekap
              </button>
              <button
                type="button"
                disabled={isSubmittingOrder}
                onClick={() => {
                  const pendingOrder = duplicateConfirmData.orderData;
                  setDuplicateConfirmData(null);
                  void executeOrderSubmit(pendingOrder, false);
                }}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmittingOrder ? 'Menyimpan...' : 'Tetap Buat Pesanan Baru'}
              </button>
            </div>
          </div>
        </div>
      )}
      {duplicateConfirmData && (
        <div
          className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="duplicate-order-modal-title"
        >
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="duplicate-order-modal-title" className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Pesanan Serupa Sudah Ada
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Ditemukan {duplicateConfirmData.matches.length} pesanan aktif dengan customer, produk, atau nomor DealPOS yang sama dalam 3 hari terakhir.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingOrder}
                onClick={() => setDuplicateConfirmData(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto px-4 sm:px-5 py-3 space-y-2.5">
              {duplicateConfirmData.matches.map((match) => {
                const dealposStr = Array.isArray(match.no_transaksi_pengirim)
                  ? match.no_transaksi_pengirim.filter(Boolean).join(', ')
                  : String(match.no_transaksi_pengirim || '').trim();
                const itemsSummary = (match.items || [])
                  .map((it) => `${it.nama_produk || it.sku}${it.size ? ` · ${it.size}` : ''} (x${it.qty || 1})`)
                  .join(', ');
                return (
                  <div
                    key={match.no_pesanan || (match as any).id}
                    className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 px-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        #{match.no_pesanan || '-'}
                      </span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                        {match.status || 'diterima'}
                      </span>
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 mt-1">
                      {match.nama_tujuan || '-'} · {match.no_telp_tujuan || '-'}
                    </div>
                    {dealposStr && (
                      <div className="text-slate-500 dark:text-slate-400 font-mono text-[11px] mt-0.5">
                        DealPOS: {dealposStr}
                      </div>
                    )}
                    {itemsSummary && (
                      <div className="text-slate-600 dark:text-slate-400 text-[11px] mt-1 line-clamp-2">
                        {itemsSummary}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={isSubmittingOrder}
                onClick={() => {
                  setDuplicateConfirmData(null);
                  setActiveTab('rekap');
                }}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Batal &amp; Cek Rekap
              </button>
              <button
                type="button"
                disabled={isSubmittingOrder}
                onClick={() => {
                  const pendingOrder = duplicateConfirmData.orderData;
                  setDuplicateConfirmData(null);
                  void executeOrderSubmit(pendingOrder, false);
                }}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmittingOrder ? 'Menyimpan...' : 'Tetap Buat Pesanan Baru'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
